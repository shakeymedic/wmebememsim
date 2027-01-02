(() => {
    // THE SIMULATION ENGINE, PART 2 OF 3: the reducers (vitals, log, scenario, core state).
    const { useState, useEffect, useRef, useReducer } = React;
    const { INTERVENTIONS, calculateDynamicVbg, getRandomInt, clamp } = window;

    // The single shared rhythm registry. Every shockability, pulseless and
    // "is this an arrest?" decision in this file now goes through RG. The previous hardcoded
    // arrays (two shockability lists, seven arrest lists) are gone.
    const RG = window.RHYTHMS;

    // RAISED ICP THERAPY. In a neuro scenario the modelled ICP answers to what the team does:
    // osmotherapy (hypertonic saline, mannitol) while its pk envelope is active; a tube with
    // normocapnia (ETCO2 4.0-5.0 kPa) stops the rise and brings a high ICP down slowly;
    // hypoventilation (ETCO2 above 6.0) makes it climb faster. Shared by the core tick and the
    // Cushing response so the two never disagree about whether the patient is being treated.
    const icpTherapy = (cs, t) => {
        if (!cs) return { osmo: 0, normocapnic: false, hypercapnic: false, treated: false };
        const osmo = (cs.activeDrugs || []).reduce((m, d) => (d && (d.key === 'HypertonicSaline' || d.key === 'Mannitol')) ? Math.max(m, pkFactor(d, t)) : m, 0);
        const act = cs.activeInterventions;
        const tube = !!(act && typeof act.has === 'function' && act.has('RSI'));
        const et = cs.vitals ? Number(cs.vitals.etco2) : NaN;
        const normocapnic = tube && Number.isFinite(et) && et >= 4.0 && et <= 5.0;
        const hypercapnic = Number.isFinite(et) && et > 6.0 && !RG.inArrest(cs.rhythm);
        return { osmo, normocapnic, hypercapnic, treated: osmo > 0 || normocapnic };
    };
    if (!RG) throw new Error('data/rhythms.js must load before data/engine.js');
    const {
        ARREST_SUPPRESSED, PULSELESS_RHYTHMS, STANDARD_SENSOR_KEYS, SYNC_OFFLINE_STATES, VENTILATOR_RATE,
        advanceTrendsOneSecond, applyDeteriorationTick, applyDriveTick, baseForDisplayed, clampVital,
        cleanDefibSettings, composeVitals, deteriorationTreatmentFactor, drivenVitals, drugCeilings,
        drugOffsets, hasHighO2Consumption, inferPotassium, initialCoreState, initialLogState,
        initialScenarioState, initialVitalsState, isCategoricalVital, isDrugSpent, isVentilated,
        isVitalValueSafe, newRunId, normaliseDeteriorationType, normalisePupils, paralysisFromDrugs,
        paralysisPhase, pkFactor, safeApnoeaSeconds, sanitizeForRealtimeDatabase, muteDrugsFor
    } = window.__EngineModel;

    // ONE SECOND OF VENTILATOR PHYSIOLOGY (data/engine-vent.js), written into `base`.
    // SpO2, RR and ETCO2 are set to what the ventilator produces (in displayed space: the drug and
    // intervention envelope is taken off, so NIV/CPAP/BVM bonuses are not counted twice); HR and BP
    // get additive nudges that are removed again when the ventilator stops. A vital the facilitator
    // typed by hand (manualHold) is never touched. Mutates `base`; returns the new ventPhys.
    const VE = window.VENT_ENGINE;
    const ventTick = (state, cs, base, t) => {
        const prev = state.ventPhys;
        const driver = VE && cs ? VE.driverFor(cs) : null;
        const hold = state.manualHold || {};
        if (!driver) {
            if (!(prev && prev.active)) return { ventPhys: prev || null, changed: false, driving: false };
            // Stopped: take the HR/BP nudges off again (not in an arrest, which set new obs).
            const inArrest = cs ? RG.inArrest(cs.rhythm || 'Sinus Rhythm') : false;
            // In an arrest only the temperature nudge comes off (HR and BP were rewritten by the
            // arrest); a value the facilitator typed is never moved.
            VE.NUDGED.forEach(k => {
                if ((inArrest && k !== 'temp') || hold[k]) return;
                const a = (prev.applied && prev.applied[k]) || 0;
                if (a && Number.isFinite(base[k])) base[k] = clampVital(k, base[k] - a);
            });
            return { ventPhys: null, changed: true, driving: false };
        }
        const res = VE.step(prev, driver, cs, state.vitals);
        const offs = drugOffsets(cs.activeDrugs || [], t);
        VE.DRIVEN.forEach(k => { if (!hold[k]) base[k] = clampVital(k, res.targets[k] - (offs[k] || 0)); });
        const applied = { ...(res.ventPhys.applied || {}) };
        VE.NUDGED.forEach(k => {
            // A typed value becomes the new baseline: nothing of the nudge is left to take off later.
            if (hold[k]) { applied[k] = 0; return; }
            if (!Number.isFinite(base[k])) return;
            // Record what was really applied (a clamp can swallow part of it), so the baseline comes
            // back exactly. A beating heart is never shown as HR 0.
            const before = base[k];
            let next = clampVital(k, before + (res.offsets[k] - (applied[k] || 0)));
            if (k === 'hr' && before > 0) next = Math.max(next, Math.min(before, 25));
            base[k] = next;
            applied[k] = (applied[k] || 0) + (next - before);
        });
        return { ventPhys: { ...res.ventPhys, applied }, changed: true, driving: true };
    };

    // A Ventilator Sim scenario's starting lung adjustments (live.vent.lung), kept within the
    // facilitator's own slider ranges (e.g. CO2 production raised for malignant hyperthermia).
    const ventSimLung = (l) => {
        const VP = window.VENT_PROFILES, out = {};
        if (l && VP) Object.keys(l).forEach(k => { const d = VP.LUNG_ADJ[k], n = Number(l[k]); if (d && Number.isFinite(n)) out[k] = Math.min(d.max, Math.max(d.min, n)); });
        return out;
    };
    const dropKey = (obj, key) => { const o = { ...(obj || {}) }; delete o[key]; return o; };
    // Adds a ramp for `newTargets` (each from its value in `fromVitals`, over `duration` s) to the ramps
    // already running. Those keep their own start, target, length and progress; an obs named again
    // starts afresh. Older single-period trends (no `durations`) are carried over key by key.
    const mergeTrend = (prev, newTargets, fromVitals, duration) => {
        const dur = Number(duration);
        const targets = {}, startVitals = {}, durations = {}, elapsedBy = {};
        if (prev && prev.active && prev.targets) {
            const legacy = !prev.durations;
            Object.keys(prev.targets).forEach(k => {
                if (Object.prototype.hasOwnProperty.call(newTargets, k)) return;
                targets[k] = prev.targets[k];
                startVitals[k] = (prev.startVitals || {})[k];
                durations[k] = legacy ? Number(prev.duration) : Number(prev.durations[k]);
                elapsedBy[k] = legacy ? (Number(prev.elapsed) || 0) : (Number((prev.elapsedBy || {})[k]) || 0);
            });
        }
        Object.keys(newTargets).forEach(k => {
            targets[k] = newTargets[k]; startVitals[k] = (fromVitals || {})[k];
            durations[k] = dur; elapsedBy[k] = 0;
        });
        return { active: true, targets, startVitals, durations, elapsedBy, duration: dur, elapsed: 0 };
    };
    const vitalsReducer = (state, action) => {
        const cs = action.currentState;
        switch (action.type) {
            case 'CLEAR_SESSION': return { ...initialVitalsState };
            case 'LOAD_SCENARIO': 
                if(!action.payload) return { ...initialVitalsState };
                const initialVitals = { ...initialVitalsState.vitals, ...action.payload.vitals };
                // Give the scenario a clinically coherent starting K+ if it never declared one,
                // so hyperkalaemia scenarios actually start hyperkalaemic and the treatment has a
                // measurable endpoint. An explicit scenario/vitalsMod value always wins.
                // pH and K+ are what the VBG reports (window.liveVbg), so a patient whose scenario does
                // not state them starts with its own gas's pH, and its gas's K+ when that is abnormal
                // (otherwise the K+ inferred from the scenario, then the gas's).
                const sv = action.payload.vitals || {};
                const gas = action.payload.vbg || (action.payload.investigations && action.payload.investigations.vbg) || null;
                const gasPh = gas ? Number(gas.pH) : NaN, gasK = gas ? Number(gas.K) : NaN;
                if (sv.ph === undefined && Number.isFinite(gasPh)) initialVitals.ph = clampVital('ph', gasPh);
                if (sv.k === undefined) {
                    const inferredK = inferPotassium(action.payload);
                    const gasAbnormal = Number.isFinite(gasK) && (gasK < 3.5 || gasK > 5.3);
                    // An authored gas states the potassium on purpose, in range or not, and wins over the
                    // value inferred from the scenario's words.
                    if (action.payload.vbgAuthored && Number.isFinite(gasK)) initialVitals.k = clampVital('k', gasK);
                    else if (gasAbnormal) initialVitals.k = clampVital('k', gasK);
                    else if (inferredK !== null) initialVitals.k = inferredK;
                    else if (Number.isFinite(gasK)) initialVitals.k = clampVital('k', gasK);
                }
                // A scenario that STARTS in cardiac arrest starts with arrest observations. The
                // built-in arrest scenarios only set hr/bp/SpO2/GCS, so the defaults filled in a
                // respiratory rate of 16 and normal pupils on a pulseless patient. Anything the
                // scenario states explicitly (its vitalsMod) still wins.
                const startRhythm = (action.payload.ecg && action.payload.ecg.type) || 'Sinus Rhythm';
                if (RG.isPulseless(startRhythm)) {
                    const stated = action.payload.vitalsMod || {};
                    const arrestObs = { bpSys: 0, bpDia: 0, spO2: 0, rr: 0, gcs: 3, pupils: 'Dilated', etco2: 1.5 };
                    Object.keys(arrestObs).forEach(k => { if (stated[k] === undefined) initialVitals[k] = arrestObs[k]; });
                }
                return { ...initialVitalsState, vitals: initialVitals, baseVitals: { ...initialVitals }, prevVitals: { ...initialVitals } };
            case 'RESTORE_SESSION': {
                const restoredVitals = { ...initialVitalsState.vitals, ...(action.payload.vitals || {}) };
                return { ...state, vitals: restoredVitals, baseVitals: { ...restoredVitals, ...(action.payload.baseVitals || {}) }, prevVitals: { ...restoredVitals, ...(action.payload.prevVitals || {}) }, trends: action.payload.trends || state.trends, hypoxiaTimer: action.payload.hypoxiaTimer || 0, hypoxiaDeficit: Number(action.payload.hypoxiaDeficit) || 0, manualHold: action.payload.manualHold || {},
                    ventPhys: (action.payload.ventPhys && typeof action.payload.ventPhys === 'object' && Number.isFinite(Number(action.payload.ventPhys.spo2)) && Number.isFinite(Number(action.payload.ventPhys.paco2))) ? action.payload.ventPhys : null };
            }
            // The monitor does not run physiology; the authoritative composed vitals arrive over the
            // wire, so base == displayed there.
            case 'SYNC_FROM_MASTER': return { ...state, vitals: action.payload.vitals || state.vitals, baseVitals: { ...initialVitalsState.vitals, ...(action.payload.vitals || {}) }, trends: action.payload.trends || state.trends };
            // UPDATE_VITALS writes the BASE (precedence step 1). Displayed vitals are recomposed with
            // the drug envelope so a facilitator/arrest/ROSC write can never silently delete an
            // in-flight drug effect, and a drug effect can never fight an explicit write.
            case 'UPDATE_VITALS': {
                const base = { ...state.baseVitals, ...action.payload };
                const t = cs ? cs.time : 0;
                // A rhythm change writes its obs BEFORE the rhythm itself lands, so it says which
                // side of the arrest the new obs belong to (`forceArrest`); otherwise drug offsets
                // were composed onto arrest obs (HR 15, BP 40 in VF) until the next tick.
                const inArrest = typeof action.forceArrest === 'boolean' ? action.forceArrest : (cs ? PULSELESS_RHYTHMS.indexOf(cs.rhythm) !== -1 : false);
                // Arrest, ROSC and pulseless<->organised transitions define a NEW
                // baseline, so they explicitly release the manual hold on the vitals they rewrite.
                let hold = state.manualHold || {};
                if (Array.isArray(action.releaseManual) && action.releaseManual.length) {
                    hold = { ...hold };
                    action.releaseManual.forEach(k => { delete hold[k]; });
                }
                // A transition that rewrites SpO2 sets a new baseline, so any apnoea deficit is spent.
                const resetDeficit = Array.isArray(action.releaseManual) && action.releaseManual.indexOf('spO2') !== -1;
                return { ...state, baseVitals: base, vitals: composeVitals(base, cs ? cs.activeDrugs : [], t, inArrest), manualHold: hold,
                    hypoxiaDeficit: resetDeficit ? 0 : state.hypoxiaDeficit };
            }
            case 'MANUAL_VITAL_UPDATE': {
                // Boundary guard: a NaN here propagates into the Firebase payload, which RTDB rejects,
                // and the rejected diff is then retried forever — freezing the student monitor.
                const { key, value } = action.payload;
                if (!isVitalValueSafe(key, value)) return state;
                // A manual pupil write is normalised at the boundary, so nothing downstream ever
                // sees a raw '' / NaN / '4' ambiguity.
                if (isCategoricalVital(key)) {
                    const pv = normalisePupils(value);
                    const pbase = { ...state.baseVitals, [key]: pv };
                    return { ...state, baseVitals: pbase, vitals: { ...state.vitals, [key]: pv }, prevVitals: { ...state.vitals }, manualHold: { ...(state.manualHold || {}), [key]: true } };
                }
                const t = cs ? cs.time : 0;
                // Everything already given stops acting on this obs (muteDrugsFor; the core reducer
                // stores the same change), so the typed number is the number shown, and stays.
                const drugs = muteDrugsFor(cs ? cs.activeDrugs : [], key);
                const inArrest = cs ? PULSELESS_RHYTHMS.indexOf(cs.rhythm) !== -1 : false;
                // The facilitator types the number they want to SEE. Store it in base space by
                // removing whatever the drugs are currently contributing, so the displayed value is
                // exactly what was asked for and any later wear-off still unwinds correctly.
                let baseValue = value;
                if (typeof value === 'number') {
                    const offs = drugOffsets(drugs, t);
                    const ceils = drugCeilings(drugs, t);
                    const off = (inArrest && ARREST_SUPPRESSED.indexOf(key) !== -1) ? 0 : (offs[key] || 0);
                    baseValue = clampVital(key, baseForDisplayed(key, value, off, ceils[key]));
                }
                const base = { ...state.baseVitals, [key]: baseValue };
                // A typed value wins over a running trend (Better, Worse, a drug's stabilising trend):
                // the trend stops steering this obs, and stops altogether if nothing else is left.
                let trends = state.trends;
                if (trends && trends.active && trends.targets && Object.prototype.hasOwnProperty.call(trends.targets, key)) {
                    const targets = { ...trends.targets }; delete targets[key];
                    const startVitals = { ...(trends.startVitals || {}) }; delete startVitals[key];
                    const keyed = trends.durations ? { durations: dropKey(trends.durations, key), elapsedBy: dropKey(trends.elapsedBy, key) } : {};
                    trends = Object.keys(targets).length ? { ...trends, targets, startVitals, ...keyed } : { ...trends, active: false, targets: {}, startVitals: {}, ...(trends.durations ? { durations: {}, elapsedBy: {} } : {}) };
                }
                // Record that the facilitator typed this one. See `manualHold`.
                // A typed SpO2 is the new baseline: any earlier apnoea deficit no longer applies.
                return { ...state, baseVitals: base, vitals: composeVitals(base, drugs, t, inArrest), prevVitals: { ...state.vitals }, manualHold: { ...(state.manualHold || {}), [key]: true },
                    trends, hypoxiaDeficit: key === 'spO2' ? 0 : state.hypoxiaDeficit };
            }
            case 'START_TREND': {
                const safeTargets = {};
                const t0 = cs ? cs.time : 0;
                const offs = drugOffsets(cs ? cs.activeDrugs : [], t0);
                const ceils = drugCeilings(cs ? cs.activeDrugs : [], t0);
                Object.keys(action.payload.targets || {}).forEach(k => {
                    if (!isVitalValueSafe(k, action.payload.targets[k])) return;
                    const raw = action.payload.targets[k];
                    // Targets are given in DISPLAYED space ("take the BP to 90"); convert to base space
                    // by removing the drug contribution present at the moment the trend starts, so the
                    // trend and the envelope add up to the number the facilitator asked for.
                    safeTargets[k] = (typeof raw === 'number' && offs[k]) ? clampVital(k, baseForDisplayed(k, raw, offs[k], ceils[k])) : raw;
                });
                if (Object.keys(safeTargets).length === 0) return state;
                // Each obs keeps its OWN time period (Jake: "if I change multiple obs over different time
                // periods they all change over the appropriate time"). A new change no longer replaces the
                // ramps already running: those carry on with their own start, target, length and progress,
                // and only an obs named again starts afresh from where it is now.
                return { ...state, trends: mergeTrend(state.trends, safeTargets, state.baseVitals, action.payload.duration) };
            }
            case 'STOP_TREND': return { ...state, trends: { ...state.trends, active: false, elapsed: 0 } };
            // The facilitator hands typed vitals back to the ventilator ("Release to ventilator").
            case 'RELEASE_MANUAL_HOLD': {
                const keys = Array.isArray(action.payload) ? action.payload : [];
                if (!keys.length) return state;
                const hold = { ...(state.manualHold || {}) };
                keys.forEach(k => { delete hold[k]; });
                return { ...state, manualHold: hold };
            }
            // The ventilator's second while the session clock is stopped (before START, or paused):
            // breathing for the patient is not a property of scenario time.
            case 'TICK_VENT': {
                const base = { ...state.baseVitals };
                const t = cs ? cs.time : 0;
                const vt = ventTick(state, cs, base, t);
                if (!vt.changed) return state;
                const inArrest = cs ? RG.inArrest(cs.rhythm || 'Sinus Rhythm') : false;
                return { ...state, baseVitals: base, vitals: composeVitals(base, cs ? (cs.activeDrugs || []) : [], t, inArrest),
                    ventPhys: vt.ventPhys, hypoxiaTimer: vt.driving ? 0 : state.hypoxiaTimer };
            }
            case 'TRIGGER_IMPROVE':
            case 'TRIGGER_DETERIORATE': {
                // Trend Better / Worse steers the obs it names over its own 30 s; any other obs already
                // changing over its own period carries on. Targets are displayed-space numbers ("SpO2
                // to 99"), converted to base space exactly as START_TREND does, so a drug's offset is
                // not added on top of the number the facilitator saw.
                const t = action.payload.trends || {};
                const t0 = cs ? cs.time : 0;
                const offs = drugOffsets(cs ? cs.activeDrugs : [], t0);
                const ceils = drugCeilings(cs ? cs.activeDrugs : [], t0);
                const targets = {};
                Object.keys(t.targets || {}).forEach(k => {
                    const raw = t.targets[k];
                    targets[k] = (typeof raw === 'number' && offs[k]) ? clampVital(k, baseForDisplayed(k, raw, offs[k], ceils[k])) : raw;
                });
                return { ...state, trends: mergeTrend(state.trends, targets, t.startVitals || state.baseVitals, t.duration) };
            }
            // ======================= WAVE 6 / QUICK SIM RAMPS ==========================================
            // A ramp ("take the HR to 130 over 120 s") is the facilitator's own instruction and must
            // progress as soon as it is given. Before Wave 6 the ONLY thing that advanced a trend was
            // TICK_TIME, and the 1 Hz interval that dispatches it is gated on isRunning — so a ramp
            // started before START silently did nothing. Quick Sim skips the briefing screen and
            // therefore never calls engine.start(), which is why the bug showed up there first: in
            // Quick Sim the controller normally sits at 00:00 for the whole teaching session.
            //
            // TICK_TRENDS advances ONLY the trend layer. It does not touch the session clock, the
            // drug pk clock, autonomous deterioration, the airway model, the hypoxia timer or the
            // debrief history — all of those are properties of elapsed scenario time and must stay
            // gated on the clock. The precedence order is unchanged: this is step 2 running on its
            // own, with the drug envelope still applied last by composeVitals().
            case 'TICK_TRENDS': {
                if (!state.trends || !state.trends.active) return state;
                const base = { ...state.baseVitals };
                const newTrends = { ...state.trends };
                const step = advanceTrendsOneSecond(base, newTrends);
                if (!step.ran) return state;
                const t = cs ? cs.time : 0;
                const inArrest = cs ? RG.inArrest(cs.rhythm || 'Sinus Rhythm') : false;
                const composed = composeVitals(base, cs ? (cs.activeDrugs || []) : [], t, inArrest);
                return { ...state, baseVitals: base, vitals: composed, prevVitals: state.prevVitals, trends: newTrends };
            }
            case 'TICK_TIME': {
                // ===== THE COMPOSITION PIPELINE (precedence order documented at the top of this file).
                // Everything from here to step 5 operates on `base` (unrounded underlying physiology).
                // The drug envelope is added at the very end and is never written into `base`.
                let base = { ...state.baseVitals };
                let vitalsChanged = false;
                let newTrends = { ...state.trends };
                let currentHypoxiaTimer = state.hypoxiaTimer;
                let hypoxiaDeficit = Math.max(0, Number(state.hypoxiaDeficit) || 0);
                let preParaRr = Number.isFinite(state.preParaRr) ? state.preParaRr : null;
                const isRunning = cs ? cs.isRunning : false;
                const activeInt = cs ? cs.activeInterventions : new Set();
                const icp = cs ? cs.icp : 10;
                const scen = cs ? cs.scenario : null;
                const rhythm = cs ? cs.rhythm : 'Sinus Rhythm';
                const cprActive = cs ? cs.cprInProgress : false;
                const inArrest = RG.inArrest(rhythm);   // Registry, not a seventh private list
                const isBagging = isVentilated(activeInt);
                const time0 = cs ? cs.time : 0;
                // coreReducer increments `time` in the same dispatch, so the authoritative clock for
                // this tick is time0 + 1. Every pk/deterioration calculation uses tNow.
                const tNow = time0 + 1;
                const activeDrugs = cs ? (cs.activeDrugs || []) : [];
                // A ventilating transport ventilator breathes for the patient: the hypoxia model below stands down.
                const ventDriver = VE && cs ? VE.driverFor(cs) : null;

                // ----- STEP 2: TRENDS. A trend interpolates the BASE from a base-space snapshot
                // towards base-space targets. Because it no longer touches the displayed vitals, the
                // Wave 1 defect where a trend erased a drug effect within one second is structurally
                // impossible: the drug lives in a separate additive layer.
                // The interpolation itself now lives in advanceTrendsOneSecond() so the
                // clock-independent trend tick (TICK_TRENDS) runs the IDENTICAL maths — a ramp must
                // behave the same whether or not the session clock is running.
                const trendStep = advanceTrendsOneSecond(base, newTrends);
                const trendOwned = trendStep.owned;
                if (trendStep.ran) vitalsChanged = true;

                // ----- STEP 3: AUTONOMOUS DETERIORATION (Group C).
                // Gated on deteriorationMode === 'auto'. Integrating into `base` is what guarantees C3:
                // switching modes only starts/stops the integration, so there is no discontinuity in
                // either direction — the current obs ARE the baseline.
                const detMode = cs ? (cs.deteriorationMode || 'manual') : 'manual';
                const det = scen && scen.deterioration ? scen.deterioration : null;
                const detType = det ? normaliseDeteriorationType(det.type) : null;
                const detRate = det ? Number(det.rate) : 0;
                // A RATE-DRIVEN vital (active warming/cooling, fixed-rate insulin)
                // is owned by its drive for exactly as long as the drive runs, in the same way a
                // running trend owns its targets. Without this, autonomous deterioration and the drive
                // both integrate into the same base value in the same tick and the net movement no
                // longer matches either declared rate. No current deterioration type touches `temp`,
                // so this is defensive today and correct by construction tomorrow.
                const driveOwned = drivenVitals(activeDrugs, tNow);
                const ownedBySomething = { ...trendOwned, ...driveOwned };
                if (isRunning && detMode === 'auto' && det && det.active !== false && detType && Number.isFinite(detRate) && detRate > 0 && !inArrest) {
                    const factor = deteriorationTreatmentFactor(detType, cs);
                    if (factor !== 0 && applyDeteriorationTick(base, detType, detRate, factor, ownedBySomething, window.__pkInternals.ageBandOf(cs && cs.scenario), cs ? cs.time : undefined)) vitalsChanged = true;
                }

                // ----- STEP 3b: RATE-DRIVEN VITALS (Wave 4a, PART 2D).
                // Active warming/cooling and a fixed-rate insulin infusion move a vital at a RATE
                // towards a TARGET. They integrate into the BASE (like deterioration) rather than
                // sitting in the additive envelope, which is what lets a 30.0 degC patient actually
                // reach 36.8 and a pyrexial one actually come down. drugOffsets() excludes these
                // vitals from the envelope for exactly as long as the drive is running, so no
                // effect is ever applied twice.
                if (isRunning && applyDriveTick(base, activeDrugs, tNow)) vitalsChanged = true;

                // ----- STEP 4: AIRWAY / PARALYSIS / HYPOXIA / ETCO2.
                // PARALYSIS is now derived from the SAME activeDrugs entry as the drug's numeric
                // envelope (Wave 1 left a bespoke parallel timer with a note asking for this). Once the
                // blocker's onset has passed, respiration is the ventilator rate if the patient is
                // being ventilated and ZERO if not, which feeds the hypoxia model below.
                const paraFromDrugs = paralysisFromDrugs(activeDrugs, tNow);
                const paraPhase = paraFromDrugs ? 'active' : paralysisPhase(cs ? cs.paralysis : null, tNow);
                if (!inArrest && paraPhase === 'active') {
                    // Ventilated: the DISPLAYED rate is the ventilation rate, so the drug envelope's RR
                    // offset (opioids, sedatives) is taken off the base, as ventTick does; otherwise
                    // a ventilated, paralysed patient showed fewer breaths than were being given.
                    const targetRr = isBagging ? clampVital('rr', VENTILATOR_RATE - (drugOffsets(activeDrugs, tNow).rr || 0)) : 0;
                    // Remember the patient's own rate from before the block, for when it wears off.
                    if (preParaRr === null && base.rr > 0) preParaRr = base.rr;
                    if (base.rr !== targetRr) { base.rr = targetRr; vitalsChanged = true; }
                } else if (preParaRr !== null) {
                    // The block has worn off by itself (suxamethonium after about 8 minutes). An
                    // unventilated patient starts to breathe again: the rate used to stay at 0 for
                    // good, which removed the "wake the patient" option from a failed airway.
                    const typedRr = !!((cs && cs.manualHold) || {}).rr;
                    if (!inArrest && !isBagging && !ventDriver && !typedRr && base.rr === 0) { base.rr = preParaRr; vitalsChanged = true; }
                    preParaRr = null;
                }

                // Hypoxia: SpO2 falls if hypoventilating or apnoeic without ventilatory support.
                // NOTE this reads the DISPLAYED spO2/rr of the previous tick (state.vitals), because a
                // drug that is currently supporting respiration or oxygenation genuinely should stop
                // the patient desaturating — the model must see what the monitor sees.
                const seenSpO2 = Number.isFinite(state.vitals.spO2) ? state.vitals.spO2 : base.spO2;
                const seenRr = (!inArrest && paraPhase === 'active') ? base.rr : (Number.isFinite(state.vitals.rr) ? state.vitals.rr : base.rr);
                const breathLim = window.__pkInternals.breathingLimits(window.__pkInternals.ageBandOf(scen));
                const oxygenSource = activeInt.has('Oxygen') || activeInt.has('HFNO') || activeInt.has('Venturi') || activeInt.has('NasalO2') || activeInt.has('Preoxygenation') || activeInt.has('ApnoeicOxygenation') || isBagging;
                if (!inArrest && seenSpO2 > 0 && seenRr > 0 && seenRr < breathLim.slow && !isBagging && !ventDriver) {
                    // HYPOVENTILATION (breathing, but too slowly) is not apnoea. The saturation
                    // settles towards a level set by the rate and by whether oxygen is on, instead
                    // of falling to 20% within two minutes: slow breathing on high-flow oxygen
                    // gives a high CO2, not a saturation of 30%. (Simulator's own figures.)
                    currentHypoxiaTimer = 0;
                    const frac = Math.max(0, Math.min(1, seenRr / breathLim.slow));
                    const floor = oxygenSource ? Math.min(98, 90 + 8 * frac) : 70 + 24 * frac;
                    if (seenSpO2 > floor + 0.05) {
                        const step = Math.min(0.1, seenSpO2 - floor, Math.max(0, base.spO2 - 20));
                        if (step > 0) { base.spO2 -= step; hypoxiaDeficit += step; vitalsChanged = true; }
                    } else if (seenSpO2 < floor - 0.5 && hypoxiaDeficit > 0 && base.spO2 < 98) {
                        const step = Math.min(0.1, hypoxiaDeficit, 98 - base.spO2);
                        base.spO2 += step; hypoxiaDeficit -= step; vitalsChanged = true;
                    }
                } else if (!inArrest && seenSpO2 > 0 && seenRr <= 0 && !isBagging && !ventDriver) {
                    currentHypoxiaTimer++;
                    // E4 / WAVE 4a: SAFE APNOEA TIME, age- and physiology-appropriate.
                    // Was: 40 s with pre-oxygenation, 10 s without, for every patient of every age.
                    // Three minutes of good pre-oxygenation buys a healthy adult 6-10 minutes; an
                    // infant gets 90-120 s; a septic/pregnant/obese patient far less. Teaching that
                    // pre-oxygenation buys 30 extra seconds is dangerous in RSI and in paediatrics.
                    const preoxygenated = activeInt.has('Preoxygenation') || activeInt.has('Bagging') || activeInt.has('NIV') || activeInt.has('CPAP');
                    const apnoeicO2 = activeInt.has('ApnoeicOxygenation');
                    const preoxDur = (cs && cs.activeDurations && cs.activeDurations['Preoxygenation'])
                        ? Math.max(0, tNow - cs.activeDurations['Preoxygenation'].startTime) : (preoxygenated ? 180 : 0);
                    const graceSeconds = safeApnoeaSeconds(scen, {
                        preoxygenated, apnoeicO2, preoxSeconds: preoxDur,
                        startingSpO2: seenSpO2, highConsumption: hasHighO2Consumption(scen)
                    });
                    if (currentHypoxiaTimer > graceSeconds) {
                        // Steeper drop below 88 (Severinghaus curve)
                        let dropRate = seenSpO2 < 88 ? 1.5 : 0.5;
                        if (apnoeicO2) dropRate = dropRate / 2;
                        const before = base.spO2;
                        base.spO2 = Math.max(20, base.spO2 - dropRate);
                        hypoxiaDeficit += Math.max(0, before - base.spO2);
                        vitalsChanged = true;
                    }
                } else {
                    currentHypoxiaTimer = 0;
                    // Recovery. Wave 1 had to step a whole point every 3 s because SpO2 was stored as
                    // an integer and +0.2/s rounded straight back. `base` is now unrounded, so a smooth
                    // +0.35/s is both correct and visible. Count any positive-pressure or high-flow
                    // source, not just the 'Oxygen' key.
                    //
                    // Only the DEFICIT the apnoea model above created is recovered here. The oxygen
                    // sources' own pk envelopes already add their SpO2 benefit, so recovering the
                    // underlying disease towards 98 as well counted oxygen twice and took every
                    // hypoxic patient (pneumonia, PJP, AUTO deterioration running) to 100% within a
                    // minute. No recovery at all in a pulseless rhythm: there is no circulation.
                    // A patient who is breathing adequately again recovers on air too, more slowly
                    // (after naloxone the saturation used to stay at 20% until an oxygen key was pressed).
                    if (!inArrest && hypoxiaDeficit > 0 && base.spO2 < 98) {
                        const step = Math.min(oxygenSource ? 0.35 : 0.15, hypoxiaDeficit, 98 - base.spO2);
                        base.spO2 += step;
                        hypoxiaDeficit -= step;
                        vitalsChanged = true;
                    }
                }

                // The Cushing response and the ETCO2 drift below are autonomous physiology, so they
                // belong to AUTO mode only (README: in MANUAL nothing changes unless the facilitator
                // changes it), and never move an obs the facilitator has typed or a trend/drive owns.
                const hold0 = (cs && cs.manualHold) || {};
                const autoMay = (k) => detMode === 'auto' && !hold0[k] && !ownedBySomething[k];
                if (scen && scen.deterioration && detType === 'neuro' && isRunning && !inArrest && detMode === 'auto') {
                    if (icp > 25) {
                        if (autoMay('bpSys')) base.bpSys = Math.min(220, base.bpSys + 0.2);
                        if (autoMay('bpDia')) base.bpDia = Math.min(180, base.bpDia + 0.12);
                        if (autoMay('hr')) base.hr = Math.max(30, base.hr - 0.1);
                        vitalsChanged = true;
                    } else if (icpTherapy(cs, tNow).treated && scen.vitals) {
                        // The ICP has been brought down by treatment: the Cushing response eases back
                        // towards the scenario's own starting obs, at the rate it came on.
                        const sv = scen.vitals;
                        const toward = (k, step) => {
                            const target = Number(sv[k]);
                            if (!Number.isFinite(target) || !autoMay(k) || !Number.isFinite(base[k])) return;
                            if (base[k] > target + 0.01) { base[k] = Math.max(target, base[k] - step); vitalsChanged = true; }
                            else if (base[k] < target - 0.01) { base[k] = Math.min(target, base[k] + step); vitalsChanged = true; }
                        };
                        toward('bpSys', 0.2); toward('bpDia', 0.12); toward('hr', 0.1);
                    }
                }

                // ETCO2 dynamics — non-arrest hyperventilation/hypoventilation
                if (!inArrest) {
                    if (autoMay('etco2') && base.rr > breathLim.fast) { base.etco2 = Math.max(2.5, base.etco2 - 0.01); vitalsChanged = true; }
                    if (autoMay('etco2') && base.rr < Math.max(10, breathLim.slow) && base.rr > 0) { base.etco2 = Math.min(8.0, base.etco2 + 0.01); vitalsChanged = true; }
                } else {
                    // Arrest ETCO2 — responds to CPR quality and bagging (key clinical marker)
                    let targetEtco2 = 0.8; // poor/no perfusion baseline
                    if (cprActive) targetEtco2 += 1.2;
                    if (isBagging) targetEtco2 += 1.0;
                    if (cprActive && isBagging) targetEtco2 += 0.5; // synergy
                    const delta = targetEtco2 - base.etco2;
                    // A typed ETCO2 (the facilitator signalling ROSC) is left alone.
                    if (!hold0.etco2 && Math.abs(delta) > 0.02) {
                        base.etco2 = base.etco2 + delta * 0.15;
                        vitalsChanged = true;
                    }
                }

                // ----- STEP 4b: THE VENTILATOR (data/engine-vent.js), after everything above, so
                // what it produces is what the monitor shows (manual holds aside).
                const vt = ventTick(state, cs, base, tNow);
                if (vt.changed) vitalsChanged = true;
                if (vt.driving) { currentHypoxiaTimer = 0; hypoxiaDeficit = 0; }

                // ----- STEPS 5 + 6: add the drug envelope, clamp, round. Recomposed EVERY tick from
                // `base` so offsets can never accumulate rounding error, and so a drug wearing off
                // unwinds exactly back onto the underlying trajectory.
                Object.keys(base).forEach(k => {
                    if (typeof base[k] === 'number') {
                        if (!Number.isFinite(base[k])) base[k] = state.baseVitals[k];
                        else base[k] = clampVital(k, base[k]);
                    }
                });
                const composed = composeVitals(base, activeDrugs, tNow, inArrest);
                // A live drug envelope changes the numbers even on a tick where nothing else moved.
                if (!vitalsChanged) {
                    for (const k in composed) { if (composed[k] !== state.vitals[k]) { vitalsChanged = true; break; } }
                }

                // Snapshot prevVitals every 15 seconds so trend arrows reflect recent direction.
                const time = cs ? cs.time : 0;
                let nextPrev = state.prevVitals;
                if (time > 0 && time % 15 === 0) {
                    nextPrev = { ...state.vitals };
                }

                return { ...state, baseVitals: base, vitals: vitalsChanged ? composed : state.vitals, prevVitals: nextPrev, trends: newTrends, hypoxiaTimer: currentHypoxiaTimer, hypoxiaDeficit, preParaRr, ventPhys: vt.ventPhys };
            }
            default: return state;
        }
    };

    // The debrief timeline (see sessionTime in engine-model.js). Older states carry only `time`.
    const sessionSeconds = (cs) => cs ? (Number.isFinite(cs.sessionTime) ? cs.sessionTime : (Number(cs.time) || 0)) : 0;
    const clockText = (t) => `${Math.floor(t / 60).toString().padStart(2, '0')}:${(t % 60).toString().padStart(2, '0')}`;

    const logReducer = (state, action) => {
        const cs = action.currentState;
        switch (action.type) {
            case 'CLEAR_SESSION': return { ...initialLogState };
            case 'LOAD_SCENARIO': return { ...initialLogState };
            case 'RESTORE_SESSION': return { log: action.payload.log || [], history: action.payload.history || [] };
            case 'START_SIM': return { ...state, log: [...state.log, { time: new Date().toLocaleTimeString('en-GB'), simTime: clockText(sessionSeconds(cs)), msg: state.log.some(l => l && (l.msg === "Simulation Started")) ? "Simulation Resumed" : "Simulation Started", type: 'system', timeSeconds: sessionSeconds(cs) }] };
            case 'PAUSE_SIM': return { ...state, log: [...state.log, { time: new Date().toLocaleTimeString('en-GB'), simTime: clockText(sessionSeconds(cs)), msg: "Simulation Paused", type: 'system', timeSeconds: sessionSeconds(cs) }] };
            case 'ADD_LOG': 
                const timestamp = new Date().toLocaleTimeString('en-GB'); 
                const tLog = sessionSeconds(cs);
                // `deviation` carries the structured "performed WITHOUT" record so the debrief can
                // render a Sequence deviations card rather than re-parsing log text.
                return { ...state, log: [...state.log, { time: timestamp, simTime: clockText(tLog), msg: action.payload.msg, type: action.payload.type, flagged: action.payload.flagged || false, deviation: action.payload.deviation || null, timeSeconds: tLog,
                    ...(action.payload.dose ? { dose: action.payload.dose } : {}) }] };
            // A dose taken back stays in the log, marked, and is no longer counted (data/cprmetrics.js).
            case 'DECREMENT_INTERVENTION': {
                if (!(cs && cs.interventionCounts && cs.interventionCounts[action.payload] > 0)) return state;
                for (let i = state.log.length - 1; i >= 0; i--) {
                    const l = state.log[i];
                    if (l.dose !== action.payload || l.withdrawn) continue;
                    const marked = state.log.slice();
                    marked[i] = { ...l, msg: `${l.msg} (taken back)`, withdrawn: true };
                    // The warnings logged with that dose (given WITHOUT..., a dose or sequence deviation) go with it,
                    // so a mis-tap leaves no flagged deviation in the debrief (manual sims review, 2 Jan 2027).
                    // They are the entries for the same action written in the same second as the dose.
                    for (let j = Math.max(0, i - 4); j < Math.min(marked.length, i + 5); j++) {
                        const w = marked[j];
                        if (j === i || !w || w.withdrawn || w.dose || !w.deviation || w.deviation.action !== action.payload) continue;
                        if (Math.abs(Number(w.timeSeconds) - Number(l.timeSeconds)) > 1) continue;
                        marked[j] = { ...w, msg: `${w.msg} (taken back)`, withdrawn: true, flagged: false, deviation: null };
                    }
                    return { ...state, log: marked };
                }
                return state;
            }
            case 'TOGGLE_FLAG':
                const newLog = [...state.log];
                if(newLog[action.payload]) { newLog[action.payload] = { ...newLog[action.payload], flagged: !newLog[action.payload].flagged }; }
                return { ...state, log: newLog };
            // The debrief's obs record: one sample every 5 s of session time, whichever clock is
            // running it (TICK_TIME, or Quick Sim's record-only TICK_RECORD).
            // Finish, and every rhythm change, add a sample at that second too, so the graph's last
            // point and its rhythm bar show what the patient was actually in (a ROSC seconds before
            // Finish used to be missing from the graph entirely).
            // Compressions starting or stopping, and every shock, add a sample at that second too, so
            // the debrief can measure hands-off time, CPR fraction and pauses (data/cprmetrics.js) to
            // the second rather than to the nearest 5 s sample. `cpr` is 1 while compressions run.
            case 'TOGGLE_CPR':
            case 'SET_DEFIB_STATE':
            case 'STOP_SIM':
            case 'UPDATE_RHYTHM':
            case 'TICK_TIME':
            case 'TICK_RECORD': {
                const t = sessionSeconds(cs);
                if (!cs) return state;
                let shock = 0;
                if (action.type === 'SET_DEFIB_STATE') {
                    const p = action.payload || {};
                    const prevAt = (cs.defib && cs.defib.lastShockAt) || null;
                    if (!p.lastShockAt || p.lastShockAt === prevAt) return state;   // not a shock (charge, mode, settings)
                    shock = 1;
                }
                // A rhythm change is sampled under the NEW rhythm (the vitals follow a tick later).
                const rhythm = action.type === 'UPDATE_RHYTHM' ? RG.canonical(action.payload) : cs.rhythm;
                const cpr = action.type === 'TOGGLE_CPR' ? (action.payload ? 1 : 0) : (cs.cprInProgress ? 1 : 0);
                const last = state.history.length ? state.history[state.history.length - 1] : null;
                if (action.type === 'TICK_TIME' || action.type === 'TICK_RECORD') { if (t % 5 !== 0) return state; }
                else if (!shock && last && last.time === t && last.rhythm === rhythm && (last.cpr || 0) === cpr) return state;
                const v = cs.vitals || {};
                const sample = { time: t, hr: v.hr, bp: v.bpSys, bpDia: v.bpDia, spo2: v.spO2, rr: v.rr, etco2: v.etco2,
                    co2: cs.etco2Enabled ? 1 : 0, temp: v.temp, bm: v.bm, ph: v.ph, gcs: v.gcs, rhythm, cpr };
                if (shock) sample.shock = 1;
                return { ...state, history: [...state.history, sample] };
            }
            default: return state;
        }
    };

    const scenarioReducer = (state, action) => {
        switch (action.type) {
            case 'CLEAR_SESSION': return { ...initialScenarioState };
            case 'LOAD_SCENARIO': {
                // The patient notes count their times back from notesAt (data/notes.js); a scenario made
                // some other way (Builder, a resumed copy) gets it now so every screen shows the same times.
                const sc = action.payload;
                const stamped = (sc && typeof sc === 'object' && !Number.isFinite(Number(sc.notesAt))) ? { ...sc, notesAt: Date.now() } : sc;
                return { ...initialScenarioState, scenario: stamped };
            }
            case 'RESTORE_SESSION': {
                // A session saved before the patient notes existed has no notesAt: stamp one so the
                // notes (numbers and times) stay the same from minute to minute.
                const rs = window.rehydrateScenario(action.payload.scenario);
                const rsStamped = (rs && typeof rs === 'object' && !Number.isFinite(Number(rs.notesAt))) ? { ...rs, notesAt: Date.now() } : rs;
                return { scenario: rsStamped, investigationsRevealed: action.payload.investigationsRevealed || {}, loadingInvestigations: action.payload.loadingInvestigations || {} };
            }
            case 'SYNC_FROM_MASTER': 
                const syncedScenario = { 
                    ...state.scenario, 
                    title: action.payload.scenarioTitle, patientName: action.payload.patientName,
                    patientAge: action.payload.patientAge, sex: action.payload.sex, ageRange: action.payload.ageRange,
                    wetflag: action.payload.wetflag, deterioration: { type: action.payload.pathology },
                    ...action.payload.investigations 
                };
                // A result the controller no longer has (the database drops nulls) must not linger
                // here from an earlier sync: e.g. an X-ray the facilitator chose and then undid.
                if (action.payload.investigations && typeof action.payload.investigations === 'object') {
                    ['vbg', 'ecg', 'chestXray', 'urine', 'ct', 'pocus', 'notesLink'].forEach(k => {
                        if (action.payload.investigations[k] === undefined) syncedScenario[k] = null;
                    });
                }
                return { ...state, scenario: syncedScenario };
            case 'UPDATE_SCENARIO': return { ...state, scenario: action.payload };
            case 'REVEAL_INVESTIGATION': return { ...state, investigationsRevealed: { ...state.investigationsRevealed, [action.payload]: true }, loadingInvestigations: { ...state.loadingInvestigations, [action.payload]: false } };
            case 'SET_LOADING_INVESTIGATION': return { ...state, loadingInvestigations: { ...state.loadingInvestigations, [action.payload]: true } };
            default: return state;
        }
    };

    // Which list of the arrest record a drug's doses go in.
    const arrestDoseKey = (key) => key === 'AdrenalineIV' ? 'adrenaline' : (key === 'Amiodarone' ? 'amiodarone' : null);

    const coreReducer = (state, action) => {
        const cs = action.currentState;
        switch (action.type) {
            // A typed obs: the drugs already given stop acting on it (see the vitals reducer).
            case 'MANUAL_VITAL_UPDATE': {
                const key = action.payload && action.payload.key;
                if (!key || isCategoricalVital(key) || !isVitalValueSafe(key, action.payload.value) || !(state.activeDrugs || []).length) return state;
                return { ...state, activeDrugs: muteDrugsFor(state.activeDrugs, key) };
            }
            case 'CLEAR_SESSION': return { ...initialCoreState, runId: null, activeInterventions: new Set(), interventionCounts: {}, isOffline: state.isOffline, syncStatus: state.syncStatus, remotePresence: state.remotePresence };
            case 'LOAD_SCENARIO': 
                if(!action.payload) return { ...initialCoreState, runId: null, activeInterventions: new Set(), interventionCounts: {}, isOffline: state.isOffline, syncStatus: state.syncStatus, remotePresence: state.remotePresence };
                const initialRhythm = (action.payload.ecg && action.payload.ecg.type) ? action.payload.ecg.type : "Sinus Rhythm";
                let startICP = 10;
                if(action.payload.category === 'Trauma' && (action.payload.title || '').includes('Head')) startICP = 25;
                // Default to AUTO for any scenario that declares deterioration, MANUAL otherwise.
                // The mode is logged at scenario start and on every change so a facilitator who never
                // touches the toggle is never surprised by moving numbers.
                const det0 = action.payload.deterioration || null;
                // A fully scripted pack tells the facilitator to set each stage by hand: it starts in manual.
                const detMode0 = (det0 && det0.active && action.payload.scripted !== true && normaliseDeteriorationType(det0.type) && Number(det0.rate) > 0) ? 'auto' : 'manual';
                // WAVE 4b / A2 + A6: QUICK SIM. The synthetic blank patient carries no `deterioration`
                // block, so detMode0 resolves to 'manual' with no special case — requirement A6 — while
                // the AUTO/MANUAL toggle stays available because it is state-driven, not scenario-driven.
                //
                // Monitoring is NOT seeded, in Quick Sim or anywhere else: every launch mode starts
                // with nothing attached ("NO SENSOR DETECTED"), and the facilitator attaches the
                // standard set or individual sensors from the controller's Monitoring & access panel.
                // (Quick Sim used to seed 'Obs' here; it no longer does, by request.)
                return { ...initialCoreState, runId: action.runId || newRunId(), rhythm: initialRhythm, icp: startICP, isOffline: state.isOffline, syncStatus: state.syncStatus, sidePicture: !!state.sidePicture,
                    // The joined screens are still joined: keep them, or the badge says "no screens linked" until the next heartbeat.
                    remotePresence: state.remotePresence,
                    // The anaesthetic monitor stays set up from one scenario to the next (a suite that runs
                    // anaesthetic sessions all day), but a new patient starts on room air.
                    anaes: state.anaes && window.ANAES ? { ...window.ANAES.clean(state.anaes), g: { ...window.ANAES.ROOM_AIR }, meas: false } : null,
                    showWetflag: action.payload.showWetflag === true, deteriorationMode: detMode0,
                    defibSettings: cleanDefibSettings(initialCoreState.defibSettings, action.payload.defibSettings),
                    pacingThreshold: Number(action.payload.pacingThreshold) > 0 ? Number(action.payload.pacingThreshold) : initialCoreState.pacingThreshold,
                    arrest: { since: RG.isPulseless(initialRhythm) ? 0 : null, shocks: 0, adrenaline: [], amiodarone: [] },
                    defibStep: (action.payload.defibSim && Array.isArray(action.payload.defibSim.steps) && action.payload.defibSim.steps.length)
                        ? { index: 0, since: 0, done: false } : null,
                    // Ventilator Sim: the scenario's lungs (and any problem it starts with), and the ventilator
                    // shown on the room monitor (the candidate's tablet), which the facilitator can take off again.
                    ...(action.payload.ventSim && window.VENT_PROFILES ? {
                        vent: { profile: window.VENT_PROFILES.profiles[action.payload.ventSim.profile] ? action.payload.ventSim.profile : 'normal',
                            breathing: action.payload.ventSim.breathing === true || action.payload.ventSim.breathing === false ? action.payload.ventSim.breathing : null,
                            lung: ventSimLung(action.payload.ventSim.lung), probs: window.VENT_PROFILES.probList(action.payload.ventSim.startProblems || []), assess: action.payload.ventSim.mode === 'assessment',
                            model: window.VENT_PROFILES.modelOf(action.payload.ventSim.device),
                            // A case that starts under way with no tube in (lung.run = 2: just extubated, a failed
                            // intubation) is on the face mask even though the patient is unconscious; without this an
                            // unconscious patient is assumed to have a tube. A tube placed later takes over (engine.js).
                            ...(action.payload.ventSim.airway === 'none' && Number((action.payload.ventSim.lung || {}).run) === 2 ? { airway: 'mask' } : {}) },
                        ventPanelOpen: true,
                        // A case already under way on an anaesthetic machine has its cuff cycling (every 3 minutes here):
                        // before, the pressure stayed "--/--" through an anaphylaxis unless someone pressed the button.
                        ...([1, 2].indexOf(Number((action.payload.ventSim.lung || {}).run)) !== -1 ? { nibp: { ...initialCoreState.nibp, history: [], mode: 'auto', timer: 0 } } : {})
                    } : {}),
                    // Always a FRESH Set: initialCoreState holds one shared instance, so spreading it
                    // would hand every session the same object. It starts with the kit the scenario says
                    // is already on from the scene (scenario.setupKit, data/prehospital.js): on the picture
                    // and removable, but with no effect on the obs and not the team's.
                    activeInterventions: new Set(window.cleanSetupKit ? window.cleanSetupKit(action.payload.setupKit) : []),
                    interventionCounts: {} };
            case 'RESTORE_SESSION': {
                // Whitelist, never spread. coreState is merged LAST in useSimulation, so any `vitals`,
                // `log` or `scenario` key carried in from the snapshot would shadow the live values
                // owned by the other three reducers for the rest of the session.
                const p = action.payload || {};
                return { ...state,
                    // Resuming reopens the SAME run, and therefore the same instructor notes.
                    // Pre-Wave-4b snapshots carry no runId, so mint one rather than leaving it null.
                    runId: p.runId || state.runId || action.runId || newRunId(),
                    time: p.time || 0, sessionTime: Number.isFinite(p.sessionTime) ? p.sessionTime : (p.time || 0),
                    cycleTimer: p.cycleTimer || 0, rhythm: p.rhythm || state.rhythm,
                    interventionCounts: p.interventionCounts || {}, activeDurations: p.activeDurations || {},
                    nibp: p.nibp || state.nibp, etco2Enabled: !!p.etco2Enabled,
                    isParalysed: !!p.isParalysed, paralysis: p.paralysis || { active: !!p.isParalysed, agent: null, startTime: 0, onset: 0, duration: 0 },
                    showWetflag: p.showWetflag === true, wetflagCard: p.wetflagCard || null,
                    icp: p.icp === undefined || p.icp === null ? 10 : p.icp,
                    activeDrugs: Array.isArray(p.activeDrugs) ? p.activeDrugs : [],
                    deteriorationMode: p.deteriorationMode === 'auto' ? 'auto' : 'manual',
                    // Shock count / cumulative energy survive a resume now that they live in
                    // state rather than in a useRef that reset to zero.
                    defib: { ...initialCoreState.defib, ...(p.defib || {}) },
                    defibSettings: cleanDefibSettings(initialCoreState.defibSettings, p.defibSettings),
                    arrest: (p.arrest && typeof p.arrest === 'object')
                        ? { since: Number.isFinite(p.arrest.since) ? p.arrest.since : null, shocks: Number(p.arrest.shocks) || 0,
                            ...(Number.isFinite(p.arrest.lastShock) ? { lastShock: p.arrest.lastShock } : {}),
                            adrenaline: Array.isArray(p.arrest.adrenaline) ? p.arrest.adrenaline : [], amiodarone: Array.isArray(p.arrest.amiodarone) ? p.arrest.amiodarone : [] }
                        : initialCoreState.arrest,
                    defibStep: (p.defibStep && Number.isFinite(p.defibStep.index)) ? { index: p.defibStep.index, since: Number(p.defibStep.since) || 0, done: !!p.defibStep.done } : null,
                    lastConversion: p.lastConversion || null,
                    // The facilitator's "next shock converts to", still waiting for that shock.
                    queuedRhythm: RG.isKnown(p.queuedRhythm) ? RG.canonical(p.queuedRhythm) : null,
                    vent: (p.vent && typeof p.vent === 'object' && window.VENT_PROFILES && window.VENT_PROFILES.profiles[p.vent.profile])
                        ? { profile: p.vent.profile, breathing: p.vent.breathing === true || p.vent.breathing === false ? p.vent.breathing : null,
                            lung: (p.vent.lung && typeof p.vent.lung === 'object') ? { ...p.vent.lung } : {},
                            probs: window.VENT_PROFILES.probList(p.vent.probs), assess: p.vent.assess === true, model: window.VENT_PROFILES.modelOf(p.vent.model),
                            // the facilitator's (or the scenario's) airway and Simple mode survive a reload too
                            simple: p.vent.simple === true, airway: ['mask', 'sga', 'tube'].indexOf(p.vent.airway) !== -1 ? p.vent.airway : null } : null,
                    activeInterventions: new Set(p.activeInterventions || []),
                    completedObjectives: new Set(p.completedObjectives || []),
                    // Point-of-care results and compressions in progress, when the snapshot carries them.
                    pocReadings: (p.pocReadings && typeof p.pocReadings === 'object') ? { ...p.pocReadings } : {},
                    ventSamples: Array.isArray(p.ventSamples) ? p.ventSamples.slice(-480) : [],
                    cprInProgress: p.cprInProgress === undefined ? state.cprInProgress : !!p.cprInProgress,
                    // The room monitor's devices, capnography shape and sound (older snapshots lack them).
                    ventPanelOpen: p.ventPanelOpen === undefined ? state.ventPanelOpen : !!p.ventPanelOpen,
                    anaes: (p.anaes && typeof p.anaes === 'object' && window.ANAES) ? window.ANAES.clean(p.anaes) : null,
                    defibPanelOpen: p.defibPanelOpen === undefined ? state.defibPanelOpen : !!p.defibPanelOpen,
                    etco2Pathology: typeof p.etco2Pathology === 'string' ? p.etco2Pathology : state.etco2Pathology,
                    audioOutput: typeof p.audioOutput === 'string' ? p.audioOutput : state.audioOutput,
                    isMuted: p.isMuted === undefined ? state.isMuted : !!p.isMuted,
                    waveformGain: Number.isFinite(p.waveformGain) && p.waveformGain > 0 ? p.waveformGain : state.waveformGain,
                    noise: (p.noise && typeof p.noise === 'object') ? { ...state.noise, ...p.noise } : state.noise,
                    metronomeOn: p.metronomeOn === undefined ? state.metronomeOn : !!p.metronomeOn,
                    pacing: (p.pacing && typeof p.pacing === 'object') ? { ...state.pacing, ...p.pacing } : state.pacing,
                    remotePacerState: (p.remotePacerState && typeof p.remotePacerState === 'object') ? { rate: Number(p.remotePacerState.rate) || 0, output: Number(p.remotePacerState.output) || 0 } : state.remotePacerState,
                    pacingThreshold: Number(p.pacingThreshold) > 0 ? Number(p.pacingThreshold)
                        : (p.scenario && Number(p.scenario.pacingThreshold) > 0 ? Number(p.scenario.pacingThreshold) : state.pacingThreshold),
                    ventLink: p.ventLink !== false,
                    assessments: (p.assessments && typeof p.assessments === 'object') ? { ...p.assessments } : {},
                    // A resumed session is NOT a paused session. Its clock is
                    // non-zero and it is not running, which Wave 6 read as "deliberately paused" and
                    // therefore froze the controller's waveform strip until START was pressed. The
                    // pause marker is deliberately NOT restored from the snapshot: a page reload can
                    // only ever produce "restored, not yet started".
                    pausedAt: null,
                    isRunning: false };
            }
            case 'START_SIM': return { ...state, isRunning: true, isFinished: false, pausedAt: null };
            // A deliberate facilitator pause — and the ONLY thing that sets the pause marker. The
            // marker is the sim-clock second it happened at, so it is a primitive and survives sync.
            case 'PAUSE_SIM': return { ...state, isRunning: false, pausedAt: Number.isFinite(state.time) ? state.time : 0 };
            case 'STOP_SIM': return { ...state, isRunning: false, isFinished: true };
            // Finish pressed by mistake: back into the same run, paused, with everything as it was.
            // The run comes back PAUSED (pausedAt set), not "not started": Finish pressed while running
            // left pausedAt null, so the controller showed the set-up banner and the patient screens
            // went blank until START.
            case 'UNDO_FINISH': return { ...state, isRunning: false, isFinished: false, pausedAt: (state.pausedAt !== null && state.pausedAt !== undefined) ? state.pausedAt : (Number.isFinite(state.time) ? state.time : 0) };
            case 'SET_OFFLINE': return { ...state, isOffline: action.payload };
            case 'SET_SYNC_STATUS': {
                const syncStatus = {
                    state: action.payload?.state || 'error',
                    message: action.payload?.message || null,
                    lastWriteAt: action.payload?.lastWriteAt || state.syncStatus?.lastWriteAt || null
                };
                return { ...state, syncStatus, isOffline: SYNC_OFFLINE_STATES.has(syncStatus.state) };
            }
            case 'TICK_TIME':
                const newDurations = { ...state.activeDurations }; 
                let durChanged = false;
                Object.keys(newDurations).forEach(key => { 
                    const elapsed = state.time + 1 - newDurations[key].startTime; 
                    if (elapsed >= newDurations[key].duration) { delete newDurations[key]; durChanged = true; } 
                });
                let newNibp = { ...state.nibp }; 
                if (newNibp.mode === 'auto') { newNibp.timer -= 1; }
                let currentICP = state.icp;
                // Raised ICP climbs on its own only in AUTO mode (the Cushing response it drives is
                // AUTO-only too); treatment lowers it in either mode, because treatment is something
                // the team did, not autonomous physiology.
                if (cs && cs.scenario && cs.scenario.deterioration && normaliseDeteriorationType(cs.scenario.deterioration.type) === 'neuro' && state.isRunning && state.time % 10 === 0) {
                    const th = icpTherapy(cs, state.time + 1);
                    let delta = 0;
                    if ((cs.deteriorationMode || 'manual') === 'auto') delta += th.hypercapnic ? 0.2 : (th.normocapnic ? 0 : 0.1);
                    if (th.osmo > 0) delta -= 0.4 * th.osmo;                    // osmotherapy at its peak: ~2.4 mmHg/min
                    if (th.normocapnic && currentICP > 15) delta -= 0.1;         // controlled ventilation, slowly
                    currentICP = Math.max(8, Math.min(80, (Number(currentICP) || 10) + delta));
                }
                
                let newMonitorTimer = { ...state.monitorTimer };
                if (newMonitorTimer.active) { newMonitorTimer.time += 1; }

                const tNext = state.time + 1;

                // Retire spent drug entries so activeDrugs cannot grow without bound over a long
                // session. A spent entry contributes exactly zero, so pruning is observationally free.
                let nextDrugs = state.activeDrugs || [];
                const kept = nextDrugs.filter(d => !isDrugSpent(d, tNext) && !(d.reversed && pkFactor(d, tNext) <= 0));
                if (kept.length !== nextDrugs.length) nextDrugs = kept;

                // Neuromuscular blockade wears off. Sux (~8 min) and roc (~45 min) therefore diverge,
                // and the patient is no longer permanently paralysed after a single dose. Derived from
                // the activeDrugs entry — ONE timer, per the Wave 1 note.
                const para = paralysisFromDrugs(nextDrugs, tNext);
                let nextParalysis = state.paralysis;
                let nextIsParalysed = state.isParalysed;
                if (para) {
                    if (!state.paralysis.active || state.paralysis.agent !== para.agent || state.paralysis.startTime !== para.startTime) {
                        nextParalysis = { active: true, agent: para.agent, startTime: para.startTime, onset: para.onset, duration: para.duration };
                    }
                    nextIsParalysed = true;
                } else if (state.paralysis.active || state.isParalysed) {
                    // Either the blockade expired or there never was an activeDrugs entry (legacy
                    // restored session). Keep honouring an explicit legacy timer until it expires.
                    const legacy = !state.activeDrugs.some(d => d.paralytic) && paralysisPhase(state.paralysis, tNext) === 'active';
                    if (!legacy) {
                        nextParalysis = { active: false, agent: null, startTime: 0, onset: 0, duration: 0 };
                        nextIsParalysed = false;
                    }
                }

                return { ...state, time: tNext, sessionTime: (Number(state.sessionTime) || 0) + 1, cycleTimer: state.cycleTimer + 1, activeDurations: durChanged ? newDurations : state.activeDurations, nibp: newNibp, icp: currentICP, monitorTimer: newMonitorTimer, activeDrugs: nextDrugs, paralysis: nextParalysis, isParalysed: nextIsParalysed };
            
            case 'TOGGLE_MONITOR_TIMER': return { ...state, monitorTimer: { ...state.monitorTimer, visible: !state.monitorTimer.visible } };
            case 'START_MONITOR_TIMER': return { ...state, monitorTimer: { ...state.monitorTimer, active: true } };
            case 'PAUSE_MONITOR_TIMER': return { ...state, monitorTimer: { ...state.monitorTimer, active: false } };
            case 'RESET_MONITOR_TIMER': return { ...state, monitorTimer: { ...state.monitorTimer, time: 0 } };
            
            case 'RESET_CYCLE_TIMER': return { ...state, cycleTimer: 0 };
            case 'UPDATE_RHYTHM': {
                // UPDATE_RHYTHM used to log NOTHING; logging was scattered across five
                // call sites with five different formats and three of them logged nothing at all.
                // Every transition now arrives here carrying `cause`/`detail` (see changeRhythm()),
                // and the reducer records the assessor-local announcement state.
                const to = RG.canonical(action.payload);
                const from = state.rhythm;
                const ev = {
                    id: (action.eventId || Date.now()),
                    from, to,
                    cause: action.cause || 'unspecified',
                    detail: action.detail || null,
                    converted: from !== to,
                    at: Date.now()
                };
                // A new rhythm starts a new episode for the fixed-count shock and rhythm-check rules.
                const defibAfter = ev.converted ? { ...state.defib, episodeShocks: 0, adrChecks: 0 } : state.defib;
                // Arrest bookkeeping: entering a pulseless rhythm from one with a pulse starts a new
                // arrest; leaving it ends the arrest (the record stays for the debrief until the next).
                const arrest0 = state.arrest || initialCoreState.arrest;
                let arrestAfter = arrest0;
                if (RG.isPulseless(to) && arrest0.since === null) arrestAfter = { since: Number(state.time) || 0, shocks: 0, adrenaline: [], amiodarone: [] };
                else if (!RG.isPulseless(to) && arrest0.since !== null) arrestAfter = { ...arrest0, since: null };
                return { ...state, rhythm: to, rhythmEvent: ev, lastConversion: ev.converted ? ev : state.lastConversion, defib: defibAfter, arrest: arrestAfter };
            }
            case 'CLEAR_RHYTHM_EVENT': return { ...state, rhythmEvent: null };
            // B5 / A: defibrillator device state + metrics. Merge semantics so a charge does not
            // clobber the running shock tally.
            case 'SET_DEFIB_STATE': {
                const nextDefib = { ...state.defib, ...(action.payload || {}) };
                const a = state.arrest || initialCoreState.arrest;
                const shocked = (Number(nextDefib.shockCount) || 0) > (Number(state.defib && state.defib.shockCount) || 0);
                return { ...state, defib: nextDefib, arrest: shocked && a.since !== null ? { ...a, shocks: a.shocks + 1, lastShock: Number(state.time) || 0 } : a };
            }
            case 'SET_DEFIB_STEP': return { ...state, defibStep: action.payload ? { ...(state.defibStep || {}), ...action.payload } : null };
            // Trace artefacts and variations shown on the learner's monitor and defib: only these
            // keys. ECG artefacts are booleans; pleth and art are one of a fixed set of styles;
            // artFlush counts fast-flush tests (each increase draws one on every screen).
            // `noise` is free-form in the database rules, so none of this needs a rules change.
            case 'SET_NOISE': {
                const n = { ...(state.noise || {}) };
                const p = action.payload || {};
                ['interference', 'movement', 'leadoff', 'tremor'].forEach(k => { if (p[k] !== undefined) n[k] = !!p[k]; });
                const STYLES = { pleth: ['normal', 'poor', 'motion', 'swing'], art: ['normal', 'overdamped', 'underdamped', 'swing'] };
                Object.keys(STYLES).forEach(k => { if (p[k] !== undefined) n[k] = STYLES[k].indexOf(p[k]) !== -1 ? p[k] : 'normal'; });
                if (p.artFlush) n.artFlush = (Number(n.artFlush) || 0) + 1;
                return { ...state, noise: n };
            }
            // The defib and the ventilator share the room monitor's screen: opening one closes the other.
            // The defib and the ventilator are brought into the room independently; each patient
            // screen decides what it shows (data/simscreens.js).
            // Bringing a device in also puts it in front (the patient screens already do that), so
            // the controller's "Patient screens show" switch reflects it.
            case 'SET_DEFIB_PANEL': return { ...state, defibPanelOpen: !!action.payload,
                ...(action.payload && !state.defibPanelOpen ? { screenFront: { view: 'defib', at: Date.now() } } : {}) };
            case 'SET_VENT_PANEL': return { ...state, ventPanelOpen: !!action.payload,
                ...(action.payload && !state.ventPanelOpen ? { screenFront: { view: 'vent', at: Date.now() } } : {}) };
            // Put the monitor, the defib or the ventilator in front on every patient screen that has it.
            case 'SET_SCREEN_FRONT': return ['monitor', 'defib', 'vent'].includes(action.payload)
                ? { ...state, screenFront: { view: action.payload, at: Date.now() } } : state;
            // A patient screen's own role and what it is showing (never synced; read by presence).
            case 'SET_LOCAL_SCREEN': return { ...state, localScreen: action.payload || null };
            // The ventilator's lungs: a known profile, whether the patient breathes for themselves
            // (true / false; null = as the profile says), the facilitator's lung adjustments
            // (lung: {c, r, m, o, e}; a key set to null goes back to the profile's value; lung: null
            // resets them all), the injected problems (probs: a list of ids) and the Assessment switch.
            // Anything else is ignored. Until the facilitator picks a profile it is the scenario's.
            case 'SET_VENT_CONFIG': {
                const p = action.payload || {};
                const VP = window.VENT_PROFILES;
                const cur = state.vent || {};
                const scen = action.currentState && action.currentState.scenario;
                const fallback = VP ? VP.profileForScenario(scen) : 'normal';
                const profile = (p.profile !== undefined ? p.profile : (cur.profile || fallback));
                const breathing = (p.breathing !== undefined ? p.breathing : cur.breathing);
                // The two values that ride with the lung but are not sliders (the case already under way, the weight)
                // stay when the lungs are reset or a new profile is chosen.
                const keepStart = () => { const o = {}; ['run', 'wt'].forEach(k => { if (cur.lung && cur.lung[k] !== undefined) o[k] = cur.lung[k]; }); return o; };
                let lung = p.lung === null ? keepStart() : { ...(cur.lung || {}) };
                if (p.lung && VP) Object.keys(p.lung).forEach(k => {
                    const d = VP.LUNG_ADJ[k]; if (!d) return;
                    const v = p.lung[k];
                    if (v === null || v === undefined) { delete lung[k]; return; }
                    const n = Number(v);
                    if (Number.isFinite(n)) lung[k] = Math.min(d.max, Math.max(d.min, n));
                });
                // A new profile starts from its own lung.
                if (p.profile !== undefined && p.profile !== cur.profile && p.lung === undefined) lung = keepStart();
                const probs = p.probs !== undefined ? (VP ? VP.probList(p.probs) : []) : (cur.probs || []);
                const assess = p.assess !== undefined ? p.assess === true : !!cur.assess;
                // Which machine the candidate has: the Transport ventilator, the ICU ventilator or the
                // Anaesthetic machine.
                const model = VP ? VP.modelOf(p.model !== undefined ? p.model : cur.model) : 't1';
                // What the circuit connects to, when the facilitator says so ('mask', 'sga' or 'tube');
                // null = worked out from the patient (data/engine-vent.js interfaceFor).
                const airway = p.airway !== undefined ? p.airway : cur.airway;
                // Simple mode: the ventilator screens show big buttons for the common modes instead of the machine.
                const simple = p.simple !== undefined ? p.simple === true : !!cur.simple;
                return { ...state, vent: {
                    profile: VP && VP.profiles[profile] ? profile : 'normal',
                    breathing: breathing === true || breathing === false ? breathing : null,
                    lung, probs, assess, model, simple,
                    airway: ['mask', 'sga', 'tube'].indexOf(airway) !== -1 ? airway : null
                } };
            }
            case 'SET_VENT_MIRROR': return { ...state, ventMirror: action.payload || {} };
            // THE ANAESTHETIC MONITOR (data/anaes.js). SET_ANAES merges the facilitator's change into
            // the configuration (null switches it off and forgets it); ANAES_TICK moves the gas on.
            case 'SET_ANAES': {
                const AN = window.ANAES;
                if (!AN) return state;
                const p = action.payload;
                if (p === null) return { ...state, anaes: null };
                // Switched on for the first time with an anaesthetic machine linked: follow the machine, or the
                // monitor shows room air and no agent beside a machine giving sevoflurane (start-up review, 2 Jan 2027).
                const anMachine = !!(AN.machineOf && AN.machineOf(state.ventMirror, Date.now())) || !!(state.vent && window.VENT_PROFILES && window.VENT_PROFILES.isAnaes && window.VENT_PROFILES.isAnaes(window.VENT_PROFILES.modelOf(state.vent.model)));
                const cur = state.anaes || { ...AN.defaults(), src: anMachine && p.src === undefined ? 'machine' : 'manual' };
                const ov = p.ov === null ? {} : { ...(cur.ov || {}), ...(p.ov || {}) };
                Object.keys(ov).forEach(k => { if (ov[k] === null || ov[k] === '' || !Number.isFinite(Number(ov[k]))) delete ov[k]; });
                const next = AN.clean({ ...cur, ...p, vent: { ...(cur.vent || {}), ...(p.vent || {}) }, lim: { ...(cur.lim || {}), ...(p.lim || {}) }, ov,
                    g: p.g || cur.g, m: cur.m });
                // A different agent in the vaporiser: what the patient has breathed of the old one is not modelled.
                if (next.agent !== cur.agent) { next.g.fiag = 0; next.g.etag = 0; }
                return { ...state, anaes: next };
            }
            case 'ANAES_TICK': {
                const AN = window.ANAES;
                const a = state.anaes;
                if (!AN || !a || !a.on) return state;
                const p = action.payload || {};
                let g, m, meas, agent = a.agent;
                if (a.src === 'machine') {
                    const mirror = AN.machineOf(state.ventMirror, p.now);
                    if (mirror) { const r = AN.fromMachine(mirror); g = AN.round(r.g); m = r.m; meas = r.measuring; if (r.agent && AN.AGENTS[r.agent]) agent = r.agent; }
                    else { g = a.g; m = null; meas = false; }
                } else {
                    const rr = Number(p.rr) || 0;
                    m = AN.mechOf(a, rr, p.weight);
                    const b = AN.breath(m);
                    meas = !!(a.conn && rr > 0);
                    g = AN.round(AN.step(a, Number(p.dt) || 0, b ? b.mv : 0, meas));
                }
                const age = Number.isFinite(Number(p.age)) ? Math.round(Number(p.age) * 10) / 10 : 40;
                const same = JSON.stringify([g, m, meas, age, agent]) === JSON.stringify([a.g, a.m, !!a.meas, a.age, a.agent]);
                return same ? state : { ...state, anaes: { ...a, agent, g, m, meas, age } };
            }
            case 'ADD_VENT_SAMPLE': return action.payload ? { ...state, ventSamples: [...(state.ventSamples || []), action.payload].slice(-480) } : state;
            case 'SET_VENT_LINK': return { ...state, ventLink: action.payload !== false };
            case 'SET_DEFIB_SETTINGS': return { ...state, defibSettings: cleanDefibSettings(state.defibSettings, action.payload) };
            case 'SET_PACING_THRESHOLD': return { ...state, pacingThreshold: Math.max(10, Math.min(140, Math.round(Number(action.payload) || state.pacingThreshold))) };
            case 'SET_PACING': return { ...state, pacing: { ...state.pacing, ...(action.payload || {}) } };
            case 'SET_METRONOME': return { ...state, metronomeOn: !!action.payload };
            case 'SET_DEVICE_MIRROR': return { ...state, deviceMirror: action.payload || {} };
            case 'SET_REMOTE_PRESENCE': return { ...state, remotePresence: { clients: action.payload || [], updatedAt: Date.now() } };
            case 'START_NIBP': return { ...state, nibp: { ...state.nibp, inflating: true } };
            // Quick Sim's own auto-cycle countdown (TICK_TIME does this while the clock runs).
            // Quick Sim before START: the record-only clock. It advances the debrief timeline and
            // the auto-NIBP countdown, and nothing else (no physiology, drugs or deterioration).
            case 'TICK_RECORD': return { ...state, sessionTime: (Number(state.sessionTime) || 0) + 1,
                nibp: state.nibp.mode === 'auto' ? { ...state.nibp, timer: Math.max(0, state.nibp.timer - 1) } : state.nibp };
            // Abandons a measurement in progress: no reading is committed (the commit timer is
            // cleared by the effect that owns it as soon as `inflating` goes false).
            case 'STOP_NIBP': return { ...state, nibp: { ...state.nibp, inflating: false, timer: state.nibp.mode === 'auto' ? Math.max(Number(state.nibp.timer) || 0, Number(state.nibp.interval) || 0) : state.nibp.timer } };
            case 'COMMIT_NIBP': 
                const safeSys = cs && cs.vitals.bpSys ? cs.vitals.bpSys : 0;
                const safeDia = cs && cs.vitals.bpDia ? cs.vitals.bpDia : 0;
                const now = new Date();
                const timeStr = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
                const newEntry = { sys: safeSys, dia: safeDia, time: timeStr };
                const newHistoryArr = [newEntry, ...(state.nibp.history || [])].slice(0, 3);
                return { ...state, nibp: { ...state.nibp, sys: safeSys, dia: safeDia, lastTaken: Date.now(), timer: state.nibp.interval, inflating: false, history: newHistoryArr } };
            case 'TOGGLE_NIBP_MODE': const newMode = state.nibp.mode === 'manual' ? 'auto' : 'manual'; return { ...state, nibp: { ...state.nibp, mode: newMode, timer: newMode === 'auto' ? state.nibp.interval : 0 } };
            case 'SET_NIBP': return { ...state, nibp: { ...state.nibp, sys: action.payload.sys, dia: action.payload.dia, lastTaken: Date.now(), inflating: false } };
            case 'TRIGGER_SPEAK': return { ...state, speech: { text: action.payload, clip: action.clip || null, timestamp: Date.now(), source: 'controller' } };
            case 'TRIGGER_SOUND': return { ...state, soundEffect: { type: action.payload, timestamp: Date.now() } };
            case 'SET_AUDIO_OUTPUT': return { ...state, audioOutput: action.payload };
            case 'LIVE_CLEARED': return state.liveSeen ? { ...state, liveSeen: false } : state;
            case 'SYNC_FROM_MASTER': return { ...state, liveSeen: true,
                // isRunning / isMuted / activeLoops are what make the STUDENT MONITOR audible: every
                // audio path in this file is gated on isRunning, which the monitor can only learn
                // about over the wire because it never calls start() itself.
                isRunning: !!action.payload.isRunning,
                // Whether the pulse tone and alarms should sound, decided once on the controller
                // (see isAudioLive). Older controllers do not send it; isAudioLive falls back.
                audioLive: action.payload.audioLive === undefined ? undefined : !!action.payload.audioLive,
                isMuted: !!action.payload.isMuted,
                activeLoops: action.payload.activeLoops || {},
                isParalysed: !!action.payload.isParalysed,
                // The anaesthetic monitor: the configuration, the gas now and the lungs, or off.
                anaes: (action.payload.anaes && typeof action.payload.anaes === 'object' && window.ANAES)
                    ? window.ANAES.clean(action.payload.anaes) : null,
                potassium: Number.isFinite(action.payload.potassium) ? action.payload.potassium : state.potassium,
                activeDrugs: Array.isArray(action.payload.activeDrugs) ? action.payload.activeDrugs : [],
                deteriorationMode: action.payload.deteriorationMode === 'auto' ? 'auto' : 'manual',
                rhythm: action.payload.rhythm, cprInProgress: action.payload.cprInProgress, etco2Enabled: action.payload.etco2Enabled, etco2Pathology: action.payload.co2Pathology || 'normal', co2Severity: Number.isFinite(action.payload.co2Severity) ? action.payload.co2Severity : 0, flash: action.payload.flash, cycleTimer: action.payload.cycleTimer, activeInterventions: new Set(action.payload.activeInterventions || []), nibp: action.payload.nibp || state.nibp, speech: action.payload.speech || state.speech, soundEffect: action.payload.soundEffect || state.soundEffect, audioOutput: action.payload.audioOutput || 'monitor', arrestPanelOpen: action.payload.arrestPanelOpen !== undefined ? action.payload.arrestPanelOpen : state.arrestPanelOpen, defibPanelOpen: !!action.payload.defibPanelOpen, ventPanelOpen: !!action.payload.ventPanelOpen, defib: { ...state.defib, ...(action.payload.defib || {}),
                    // The database drops a null, so a new run's "no request" never arrived and an old
                    // Monitor/Defib/Ventilator request was applied again after the screen remounted.
                    screenFront: (action.payload.defib && action.payload.defib.screenFront) || null }, isFinished: action.payload.isFinished || false, monitorPopup: action.payload.monitorPopup || state.monitorPopup, waveformGain: action.payload.waveformGain || 1.0, noise: action.payload.noise || { interference: false }, notification: action.payload.notification || null, remotePacerState: action.payload.remotePacerState || {rate: 0, output: 0}, pacingThreshold: action.payload.pacingThreshold || 70, lastUpdate: Date.now(), showWetflag: action.payload.showWetflag === true, monitorTimer: action.payload.monitorTimer || state.monitorTimer, pocReadings: action.payload.pocReadings || state.pocReadings || {} };
            case 'UPDATE_ASSESSMENT': return { ...state, assessments: action.payload };
            case 'SET_FLASH': return { ...state, flash: action.payload };
            case 'START_INTERVENTION_TIMER': return { ...state, activeDurations: { ...state.activeDurations, [action.payload.key]: { startTime: state.time, duration: action.payload.duration } } };
            // --- PK envelope bookkeeping -------------------------------------------------------
            case 'ADD_ACTIVE_DRUG': {
                if (!action.payload) return state;
                // Re-starting a continuous infusion that is still decaying: revive that entry rather
                // than stacking a second one, so stopping and restarting a pressor is not a dose.
                const existing = (state.activeDrugs || []).findIndex(d => d.key === action.payload.key && d.sustained && d.stopTime >= 0);
                if (existing !== -1 && action.payload.sustained) {
                    const revived = state.activeDrugs.slice();
                    revived[existing] = { ...revived[existing], stopTime: -1 };
                    return { ...state, activeDrugs: revived };
                }
                const a = state.arrest || initialCoreState.arrest;
                const arrestKey = arrestDoseKey(action.payload.key);
                const arrestAfter = arrestKey && a.since !== null ? { ...a, [arrestKey]: [...a[arrestKey], Number(state.time) || 0] } : a;
                return { ...state, activeDrugs: [...(state.activeDrugs || []), action.payload], arrest: arrestAfter };
            }
            // TITRATABLE INFUSIONS. A running infusion was locked to the magnitude it
            // was started at, so noradrenaline, GTN, adrenaline, labetalol and insulin could only be
            // ON or OFF - titration to effect, the whole teaching point of a vasoactive infusion, was
            // impossible. `dose` is already the multiplier the envelope is scaled by, so the rate
            // change is a single field edit and the next tick composes it (no new entry, no reset of
            // the pk clock, nothing double-counted). Bounded 0.25x - 3x; permissive, never blocking.
            case 'SET_DRUG_DOSE': {
                const { key, dose } = action.payload || {};
                if (!key || !Number.isFinite(Number(dose))) return state;
                const next = Math.max(0.25, Math.min(3, Number(dose)));
                let changed = false;
                const drugs = (state.activeDrugs || []).map(d => {
                    if (d.key !== key || !d.sustained || d.stopTime >= 0) return d;
                    changed = true;
                    return { ...d, dose: next };
                });
                return changed ? { ...state, activeDrugs: drugs } : state;
            }
            case 'STOP_ACTIVE_DRUG': {
                // A continuous intervention was switched off: start its offset tail from now.
                let changed = false;
                const next = (state.activeDrugs || []).map(d => {
                    if (d.key === action.payload && d.sustained && d.stopTime < 0) { changed = true; return { ...d, stopTime: state.time }; }
                    return d;
                });
                return changed ? { ...state, activeDrugs: next } : state;
            }
            case 'REVERSE_PARALYSIS_DRUGS': {
                let changed = false;
                const next = (state.activeDrugs || []).map(d => {
                    if (d.paralytic && !d.reversed && d.key !== 'Sux') { changed = true; return { ...d, reversed: true, paralysisEnd: Math.max(1, state.time - d.startTime) }; }
                    return d;
                });
                if (!changed) return state;
                return { ...state, activeDrugs: next, isParalysed: false, paralysis: { active: false, agent: null, startTime: 0, onset: 0, duration: 0 } };
            }
            case 'SET_DETERIORATION_MODE':
                return { ...state, deteriorationMode: action.payload === 'auto' ? 'auto' : 'manual' };
            // =================================================================================
            // WAVE 9 / ROOT FIX — THIS ACTION IS A DELTA, NOT A WHOLE-SET REPLACEMENT.
            //
            // It used to carry `{ active: <a whole new Set>, counts: <a whole new object> }`, both
            // built by applyIntervention from `stateRef.current`. stateRef only catches up in an
            // effect AFTER a commit, so TWO applyIntervention calls in the SAME tick (React 18
            // batches them into one commit) each computed their replacement set from the same
            // pre-batch snapshot, and the second dispatch silently threw away the first one's
            // addition. That is exactly how "+ INVASIVE" attached the arterial line and lost IV
            // access while still logging both. It also lost interventionCounts for every drug but
            // the last when two drugs were given in one tick.
            //
            // A delta is immune: every dispatch in the batch is folded through the reducer in
            // order, each one seeing the accumulated `state`, so nothing can be overwritten.
            // The legacy whole-set payload is still honoured for any external/older caller.
            // =================================================================================
            case 'UPDATE_INTERVENTION_STATE': {
                const p = action.payload || {};
                const isDelta = Array.isArray(p.add) || Array.isArray(p.remove) || Array.isArray(p.inc);
                if (!isDelta) return { ...state, activeInterventions: p.active, interventionCounts: p.counts };
                const nextActive = new Set(state.activeInterventions);
                (p.add || []).forEach(k => nextActive.add(k));
                (p.remove || []).forEach(k => nextActive.delete(k));
                const nextCounts = { ...state.interventionCounts };
                (p.inc || []).forEach(k => { nextCounts[k] = (nextCounts[k] || 0) + 1; });
                return { ...state, activeInterventions: nextActive, interventionCounts: nextCounts };
            }
            // =================================================================================
            // ATOMIC BATCH ATTACH. One press = ONE reducer action, however many sensors
            // it puts on. The controller's "+ Invasive" and "Attach standard" buttons, the
            // PROCEDURES monitoring cards and the individual chips all come through here, so no
            // attach path can ever again lose a sensor to batching.
            //
            // Capnography is part of the same action rather than a separate TOGGLE_ETCO2 dispatch,
            // and it is SET rather than toggled — pressing "+ Invasive" twice in one tick can no
            // longer turn the capnograph back off.
            // =================================================================================
            case 'ATTACH_SENSORS': {
                const p = (action.payload && typeof action.payload === 'object' && !Array.isArray(action.payload)) ? action.payload : { keys: action.payload };
                const keys = (Array.isArray(p.keys) ? p.keys : (p.keys ? [p.keys] : [])).filter(k => k && k !== 'ToggleETCO2');
                const next = new Set(state.activeInterventions);
                keys.forEach(k => next.add(k));
                // Durations are started in the same action, so the PROCEDURES card countdown cannot
                // disagree with the chip either.
                const durs = { ...state.activeDurations };
                keys.forEach(k => {
                    const d = INTERVENTIONS[k] && INTERVENTIONS[k].duration;
                    if (d && !durs[k]) durs[k] = { startTime: state.time, duration: d };
                });
                const etco2 = p.etco2 === undefined ? state.etco2Enabled : !!p.etco2;
                return { ...state, activeInterventions: next, activeDurations: durs, etco2Enabled: etco2 };
            }
            case 'REMOVE_INTERVENTION': {
                const removedActive = new Set(state.activeInterventions); removedActive.delete(action.payload);
                const removedDurations = { ...state.activeDurations }; delete removedDurations[action.payload];
                // Stopping an infusion/device starts its offset tail rather than deleting the effect.
                const stopped = (state.activeDrugs || []).map(d => (d.key === action.payload && d.sustained && d.stopTime < 0) ? { ...d, stopTime: state.time } : d);
                return { ...state, activeInterventions: removedActive, activeDurations: removedDurations, activeDrugs: stopped };
            }
            // DETACHING ONE SENSOR.
            // 'Obs' is a SHORTHAND for the four standard sensors, which is why a second press on an
            // "attached" chip previously appeared to do nothing: the chip read as on (via 'Obs') but
            // its own key was not in the set, so the press ATTACHED the individual key and changed
            // nothing visible. Detaching therefore has to expand the shorthand first: 'Obs' is
            // replaced by the individual keys for the sensors that STAY, and only the requested one
            // comes off. The chips and the PROCEDURES cards both read getSensors(), so they cannot
            // get out of sync, and exactly one channel goes dark on the student monitor.
            // ONE implementation, taking a LIST. 'DETACH_SENSOR' (one key) is now literally
            // 'DETACH_SENSORS' with a single-element list, so a batch detach expands the 'Obs'
            // shorthand exactly once for the whole batch and cannot lose a removal to batching
            // either — the previous code path was only safe because it happened to be dispatched
            // one key at a time.
            case 'DETACH_SENSOR':
            case 'DETACH_SENSORS': {
                const p = (action.payload && typeof action.payload === 'object' && !Array.isArray(action.payload)) ? action.payload : { keys: action.payload };
                const raw = Array.isArray(p.keys) ? p.keys : (p.keys ? [p.keys] : []);
                const dkeys = raw.filter(k => !!k);
                const next = new Set(state.activeInterventions);
                const dDurations = { ...state.activeDurations };
                const wantsEtco2Off = dkeys.indexOf('ToggleETCO2') !== -1;
                // Expand the 'Obs' shorthand ONCE, for the whole batch: every standard sensor that
                // is NOT being detached is re-added as its own key, then every requested key goes.
                const detachingObs = dkeys.indexOf('Obs') !== -1;
                const touchesStandard = detachingObs || dkeys.some(k => STANDARD_SENSOR_KEYS.indexOf(k) !== -1);
                if (touchesStandard && next.has('Obs')) {
                    next.delete('Obs');
                    delete dDurations['Obs'];
                    if (!detachingObs) STANDARD_SENSOR_KEYS.forEach(k => { if (dkeys.indexOf(k) === -1) next.add(k); });
                }
                dkeys.forEach(dkey => {
                    if (dkey === 'Obs') {
                        next.delete('Obs');
                        STANDARD_SENSOR_KEYS.forEach(k => { next.delete(k); delete dDurations[k]; });
                    } else {
                        next.delete(dkey);
                    }
                    delete dDurations[dkey];
                });
                const dStopped = (state.activeDrugs || []).map(d => (dkeys.indexOf(d.key) !== -1 && d.sustained && d.stopTime < 0) ? { ...d, stopTime: state.time } : d);
                return { ...state, activeInterventions: next, activeDurations: dDurations, activeDrugs: dStopped,
                         etco2Enabled: wantsEtco2Off ? false : state.etco2Enabled };
            }
            case 'UNDO_ACTIVE_DRUG': {
                // Undo of a mis-tapped dose: take away the newest entry for that key given since the tap.
                const u = action.payload || {};
                let list = (state.activeDrugs || []).slice();
                let changed = false;
                // The dose itself and any rebound, fluid-overload or overdose entry it queued.
                [u.key, u.key + 'Rebound', u.key + 'Overload', u.key + 'Overdose'].forEach(k => {
                    for (let i = list.length - 1; i >= 0; i--) {
                        if (list[i] && list[i].key === k && !(Number(list[i].startTime) < Number(u.since))) { list.splice(i, 1); changed = true; break; }
                    }
                });
                return changed ? { ...state, activeDrugs: list } : state;
            }
            // One dose taken back: from the count, and from the current arrest's record of doses, which the
            // arrest bar shows. Undo says when the dose was given (since); the tile's minus does not, so
            // there the record is only cut back when it would show more doses than the count.
            case 'DECREMENT_INTERVENTION': {
                const decKey = action.payload; const decCounts = { ...state.interventionCounts };
                if (!(decCounts[decKey] > 0)) return { ...state, interventionCounts: decCounts };
                decCounts[decKey]--;
                const a = state.arrest || initialCoreState.arrest;
                const recKey = arrestDoseKey(decKey);
                const given = (recKey && a[recKey]) || [];
                const back = given.length && (Number.isFinite(action.since) ? given[given.length - 1] >= action.since : given.length > decCounts[decKey]);
                return { ...state, interventionCounts: decCounts, arrest: back ? { ...a, [recKey]: given.slice(0, -1) } : a };
            }
            case 'SET_PARALYSIS': {
                // Accepts either a bare boolean (legacy) or { active, agent, onset, duration }.
                const p = action.payload;
                if (typeof p === 'boolean') {
                    return { ...state, isParalysed: p, paralysis: p ? { ...state.paralysis, active: true } : { active: false, agent: null, startTime: 0, onset: 0, duration: 0 } };
                }
                if (!p || p.active === false) {
                    return { ...state, isParalysed: false, paralysis: { active: false, agent: null, startTime: 0, onset: 0, duration: 0 } };
                }
                return { ...state, isParalysed: true, paralysis: { active: true, agent: p.agent || null, startTime: p.startTime !== undefined ? p.startTime : state.time, onset: p.onset || 0, duration: p.duration || 0 } };
            }
            case 'TRIGGER_POPUP': {
                const p = (action.payload && typeof action.payload === 'object') ? action.payload : { type: action.payload, customText: action.customText || null };
                return { ...state, monitorPopup: { type: p.type, timestamp: Date.now(), customText: p.customText !== undefined ? p.customText : null,
                    image: typeof p.image === 'string' ? p.image : null, hideReport: !!p.hideReport,
                    // The controller's Normal button: the monitor shows a normal result with its picture
                    normal: !!p.normal,
                    // The patient picture shown on the monitor (data/screens/patientstatus.js showPicture)
                    picture: p.picture && typeof p.picture === 'object' ? p.picture : null,
                    // The end-of-run feedback board (data/screens/debrief.js, shown on the monitor after Finish)
                    feedback: p.feedback && typeof p.feedback === 'object' ? p.feedback : null } };
            }
            // A gas waiting on the analyser (data/engine.js requestGas): due is a wall-clock time, or
            // null when it has been released or cancelled. { all: true } clears every one.
            case 'SET_PENDING_GAS': {
                const p = action.payload || {};
                if (p.all) return { ...state, pendingGases: {} };
                const next = { ...(state.pendingGases || {}) };
                if (Number.isFinite(p.due)) next[p.type] = p.due; else delete next[p.type];
                return { ...state, pendingGases: next };
            }
            case 'SET_SIDE_PICTURE': return { ...state, sidePicture: !!action.payload };
            case 'SET_WETFLAG_CARD': return { ...state, wetflagCard: action.payload || null };
            case 'CLEAR_POPUP': return { ...state, monitorPopup: { type: null, timestamp: Date.now(), customText: null } };
            case 'SET_MUTED': return { ...state, isMuted: action.payload };
            case 'SET_VOLUME': { const v = Number(action.payload); return Number.isFinite(v) ? { ...state, volume: Math.max(0, Math.min(1.5, v)) } : state; }
            case 'TOGGLE_ETCO2': return { ...state, etco2Enabled: !state.etco2Enabled };
            case 'SET_ETCO2_PATHOLOGY': return { ...state, etco2Pathology: action.payload };
            // A point-of-care check. Records the value AT THIS MOMENT with both a
            // sim-clock offset and a wall-clock stamp, so the monitor can render it as a reading
            // ("GLUCOSE 4.1 @ 09:47") rather than a live channel.
            case 'RECORD_POC': {
                const p = action.payload || {};
                if (!p.key) return state;
                const entry = { at: Number.isFinite(p.at) ? p.at : state.time,
                                clock: p.clock || new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
                                value: Number.isFinite(p.value) ? p.value : null,
                                value2: Number.isFinite(p.value2) ? p.value2 : null };
                return { ...state, pocReadings: { ...(state.pocReadings || {}), [p.key]: entry } };
            }
            case 'TOGGLE_CPR': return { ...state, cprInProgress: action.payload };
            case 'SET_QUEUED_RHYTHM': return { ...state, queuedRhythm: action.payload };
            case 'FAST_FORWARD': return { ...state, time: state.time + action.payload, sessionTime: (Number(state.sessionTime) || 0) + action.payload };
            // The `processedEvents` / MARK_EVENT_PROCESSED machinery is GONE. It existed
            // to de-duplicate timed scenario events, but no scenario in the library has ever carried
            // an `events` or `timeline` array, nothing ever dispatched MARK_EVENT_PROCESSED, and the
            // Set was being serialised into every localStorage snapshot for nothing. Autonomous
            // progression is handled by the Wave 3/4a deterioration model instead. If timed scripted
            // events are ever wanted, build them on `scenario.deterioration`'s rate model rather than
            // resurrecting this.
            case 'SET_ARREST_PANEL': return { ...state, arrestPanelOpen: action.payload };
            case 'SET_GAIN': return { ...state, waveformGain: action.payload };
            case 'TOGGLE_INTERFERENCE': return { ...state, noise: { ...state.noise, interference: !state.noise.interference } };
            case 'UPDATE_PACER_STATE': return { ...state, remotePacerState: action.payload };
            case 'SET_NOTIFICATION': return { ...state, notification: action.payload };
            case 'UPDATE_AUDIO_LOOPS': return { ...state, activeLoops: action.payload };
            case 'COMPLETE_OBJECTIVE': const newObjs = new Set(state.completedObjectives); newObjs.add(action.payload); return { ...state, completedObjectives: newObjs };
            // The facilitator's own tick in the debrief, for an objective that cannot be scored from
            // what was given (recognition, judgement, communication). Pressing it again removes it.
            case 'TOGGLE_OBJECTIVE': { const objs = new Set(state.completedObjectives); if (objs.has(action.payload)) objs.delete(action.payload); else objs.add(action.payload); return { ...state, completedObjectives: objs }; }
            case 'SET_WETFLAG_VISIBILITY': return { ...state, showWetflag: action.payload };
            default: return state;
        }
    };

    // Test hook. The reducers are the physiology, so the Node verification harness reduces the REAL
    // ones rather than a reimplementation — that is the only way the composition and no-discontinuity
    // guarantees are actually proven rather than asserted about a copy.
    window.__pkInternals.reducers = { vitalsReducer, coreReducer, logReducer, scenarioReducer, initialVitalsState, initialCoreState, initialLogState, initialScenarioState };
    // The Firebase payload contract is verified too, so the sanitiser has to be reachable.
    window.__pkInternals.sanitizeForRealtimeDatabase = sanitizeForRealtimeDatabase;

    window.__EngineReducers = { coreReducer, logReducer, scenarioReducer, vitalsReducer };
})();
