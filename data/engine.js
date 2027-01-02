(() => {
    // THE SIMULATION ENGINE, PART 3 OF 3: useSimulation, the hook every screen runs. The model
    // (engine-model.js) and reducers (engine-reducers.js) load first.
    const { useState, useEffect, useRef, useReducer } = React;
    const { INTERVENTIONS, calculateDynamicVbg, getRandomInt, clamp } = window;

    // The single shared rhythm registry. Every shockability, pulseless and
    // "is this an arrest?" decision in this file now goes through RG. The previous hardcoded
    // arrays (two shockability lists, seven arrest lists) are gone.
    const RG = window.RHYTHMS;
    // The registry's rate bands are adult. A child's sinus rhythm, sinus tachycardia or sinus
    // bradycardia takes the APLS band for their age (data/generators.js sinusRateBand), as Quick
    // Sim already does; every other rhythm keeps the registry band.
    const hrBandFor = (rhythm, age) => {
        const band = RG.defaultHrRange(rhythm);
        const a = Number(age);
        if (!(Number.isFinite(a) && a <= 12) || typeof window.sinusRateBand !== 'function') return band;
        const kid = window.sinusRateBand(a);
        if (rhythm === 'Sinus Rhythm') return [kid.low, kid.high];
        if (rhythm === 'Sinus Tachycardia') return [kid.high + 10, kid.high + 30];
        if (rhythm === 'Sinus Bradycardia') return [Math.max(30, kid.low - 30), kid.low - 10];
        return band;
    };
    // A scenario may state its own post-ROSC obs (scenario.roscVitals, e.g. the ALS course sheets:
    // "P 80 min-1, BP 100/60 mmHg"). Each one given replaces the generic post-ROSC value.
    const roscOwnVitals = (scenario) => {
        const authored = (scenario && scenario.roscVitals && typeof scenario.roscVitals === 'object') ? scenario.roscVitals : {};
        const own = {};
        ['hr', 'bpSys', 'bpDia', 'spO2', 'rr', 'gcs', 'etco2'].forEach(k => {
            const v = Number(authored[k]);
            if (authored[k] !== undefined && authored[k] !== null && authored[k] !== '' && Number.isFinite(v) && v >= 0) own[k] = v;
        });
        return own;
    };
    if (!RG) throw new Error('data/rhythms.js must load before data/engine.js');
    const {
        DEFAULT_VITALS, INVASIVE_SENSOR_KEYS, SENSOR_DEFS, STANDARD_SENSOR_KEYS,
        VENTILATOR_RATE, VOLUME_KEYS, ageBandOf, applyRhythmHrBand, buildDrugEntry, clampVital,
        fluidResponsiveness, getObstruction, getSensors, getUnmetExpectations, initialCoreState,
        initialLogState, initialScenarioState, initialVitalsState, isDrugSpent, isVentilated, keywordObjectivesFor,
        normaliseDeteriorationType, isAnaphylaxisScenario, paediatricAdenosineDose, paediatricDoseNotes, paediatricFieldScale, pkFactor, pkPhase, pkRemaining,
        newRunId, sanitizeForRealtimeDatabase, scenarioText, tickActionFor
    } = window.__EngineModel;
    const { coreReducer, logReducer, scenarioReducer, vitalsReducer } = window.__EngineReducers;

    // The shared output stage for one AudioContext, built once and cached on it. Every sound is
    // boosted x4 (+12 dB) and then soft-limited: anything above 0.7 of full scale is rounded off
    // towards 1.0 instead of clipping harshly, so the quiet tones (a pulse beep peaked at 0.1) come
    // up a lot while the loud ones (shock, cuff, two at once) do not distort. A curve is used rather
    // than a DynamicsCompressor because Chrome's compressor barely raised the short beeps.
    // The defib (defib/index.html) and ventilator (vent/index.html) pages carry their own copy.
    const simSoundOut = (ctx) => {
        if (ctx.__simOut) return ctx.__simOut;
        try {
            const BOOST = 4;
            const N = 2049, c = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x) * BOOST; c[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); }
            const shaper = ctx.createWaveShaper(); shaper.curve = c; shaper.oversample = 'none';
            shaper.connect(ctx.destination);
            // The controller's volume (setSimVolume) sits in front of the limiter, so above 100% the
            // quieter sounds keep getting louder while the loud ones stay just under clipping.
            const volume = ctx.createGain(); volume.gain.value = ctx.__simVolume ?? 1;
            volume.connect(shaper);
            ctx.__simVol = volume;
            ctx.__simOut = volume;
        } catch (e) { ctx.__simOut = ctx.destination; }
        return ctx.__simOut;
    };
    window.simSoundOut = simSoundOut;
    const setSimVolume = (ctx, v) => {
        if (!ctx) return;
        ctx.__simVolume = v;
        if (ctx.__simVol) { try { ctx.__simVol.gain.setTargetAtTime(v, ctx.currentTime, 0.05); } catch (e) { ctx.__simVol.gain.value = v; } }
    };

    const useSimulation = (initialScenario, isMonitorMode = false, sessionID = null) => {
        const [vitalsState, rawDispatchVitals] = useReducer(vitalsReducer, initialVitalsState);
        const [logState, rawDispatchLog] = useReducer(logReducer, initialLogState);
        const [scenarioState, rawDispatchScenario] = useReducer(scenarioReducer, initialScenarioState);
        const [coreState, rawDispatchCore] = useReducer(coreReducer, initialCoreState);

        const state = { ...vitalsState, ...logState, ...scenarioState, ...coreState };

        // ---- stateRef IS ALWAYS CURRENT ------------------------------------------------------------
        // Engine functions read the latest state through stateRef, but React only re-renders after an
        // event handler or timer has finished, so two dispatches in the same moment used to see the
        // state from BEFORE the first one (three quick doses all counted as dose 1; a rhythm change
        // followed by an obs write could undo itself). Every dispatch therefore also runs the same
        // pure reducer on a shadow copy and updates stateRef at once. React's own result replaces
        // the shadow at the next render, so the two can differ at most by a timestamp.
        const REDUCERS = { vitals: vitalsReducer, log: logReducer, scenario: scenarioReducer, core: coreReducer };
        const renderedRef = useRef(null);
        const shadowRef = useRef(null);
        renderedRef.current = { vitals: vitalsState, log: logState, scenario: scenarioState, core: coreState };
        shadowRef.current = null;
        const applyShadow = (key, action) => {
            const base = shadowRef.current || renderedRef.current;
            let next = base[key];
            try { next = REDUCERS[key](base[key], action); } catch (e) { /* React will surface it */ }
            const s = { ...base, [key]: next };
            shadowRef.current = s;
            stateRef.current = { ...s.vitals, ...s.log, ...s.scenario, ...s.core };
        };
        const dispatchVitals = (a) => { applyShadow('vitals', a); rawDispatchVitals(a); };
        const dispatchLog = (a) => { applyShadow('log', a); rawDispatchLog(a); };
        const dispatchScenario = (a) => { applyShadow('scenario', a); rawDispatchScenario(a); };
        const dispatchCore = (a) => { applyShadow('core', a); rawDispatchCore(a); };
        const timerRef = useRef(null);
        const tickRef = useRef(null);
        const audioCtxRef = useRef(null);
        const loopNodesRef = useRef({}); 
        const stateRef = useRef(state);
        const lastCmdRef = useRef(0);
        const lastPayloadRef = useRef({});
        
        // The local defib bridge is optional — everything clinical goes over Firebase. Older iOS
        // Safari and locked-down MDM profiles have no BroadcastChannel, and throwing here would
        // blank the whole controller before the ErrorBoundary could render a fallback.
        const simChannel = useRef(null);
        const channelReady = useRef(false);
        if (!channelReady.current) {
            channelReady.current = true;
            try { simChannel.current = ('BroadcastChannel' in window) ? new BroadcastChannel('sim_channel') : null; }
            catch (e) { console.warn('BroadcastChannel unavailable — defib bridge disabled', e); simChannel.current = null; }
        }
        const postToChannel = (msg) => { if (simChannel.current) { try { simChannel.current.postMessage(msg); } catch (e) { console.warn('Channel post failed', e); } } };

        // Only when nothing was dispatched since this render: a dispatch landing between React's
        // commit and this effect has already moved stateRef on (applyShadow), and overwriting it
        // with the rendered state would roll that dispatch back for the engine (an arrest that the
        // next drug did not see, so the drug put a BP back on a pulseless patient).
        useEffect(() => { if (!shadowRef.current) stateRef.current = state; }, [state]);

        // ---- ONE RULE FOR WHEN THE PATIENT GOES LIVE ------------------------------------------------
        // Every launch mode (Quick Sim, a library scenario, Defib Sim, Ventilator Sim, a resumed
        // session) waits for START. Until then nothing physiological moves: no trends, no
        // deterioration, no drug effects and no timed drug events. Drugs and interventions given
        // before START are still recorded (log, interventionCounts, activeInterventions); their
        // pk entries cannot act because the sim clock (state.time) does not move, and their instant
        // effects wait in pendingEffectsRef and are applied when START is pressed. "Not started" is
        // told apart from a deliberate pause by pausedAt, which only PAUSE_SIM sets.
        const notStarted = (s) => !!s && !s.isRunning && !s.isFinished && (s.pausedAt === null || s.pausedAt === undefined);
        const pendingEffectsRef = useRef([]);   // [{ key, label (null: nothing to announce), fn(now) }]
        // shock ({ energy, sync, source }): a shock rather than an intervention, so a resume can queue it again.
        const deferUntilStart = (key, label, fn, shock = null) => { pendingEffectsRef.current.push({ key, label, fn, shock }); };
        const dropPendingEffects = (key) => { pendingEffectsRef.current = pendingEffectsRef.current.filter(p => p.key !== key); };
        // Undo of one dose: only the latest one waiting, not an earlier dose of the same drug.
        const dropLastPending = (key) => {
            const at = pendingEffectsRef.current.map(p => p.key).lastIndexOf(key);
            if (at !== -1) pendingEffectsRef.current = pendingEffectsRef.current.filter((p, i) => i !== at);
        };
        // The runs whose live controller has been opened (index.html): only these are kept for resuming.
        const openedRunRef = useRef(null);
        // True only while a resume queues again what was waiting for START (restoreExtras): the giving
        // was logged and counted before the reload, so nothing is dispatched a second time.
        const replayingRef = useRef(false);

        // ---- SIM-CLOCK TIMERS ------------------------------------------------------------------------
        // Delayed consequences (sugammadex reversal, VF recurring after ROSC, a drug's rhythm effect)
        // used to be wall-clock setTimeouts: they kept counting while the scenario was paused and
        // fired into whatever scenario had been loaded since. These count down only while the
        // clock runs (not before START, not while paused), and die with the run that scheduled
        // them (runId) or when the session finishes.
        // The instant (no-pk) change each running continuous intervention made to the base vitals
        // ({ [key]: { runId, arrest, deltas } }), so removing BVM, pacing, CPR, the LUCAS or an
        // airway adjunct takes its effect off again instead of leaving it in the base for good.
        const instantDeltasRef = useRef({});
        const REVERSIBLE_INSTANT = ['Bagging', 'Pacing', 'CPR', 'Lucas', 'OPA', 'NPA'];
        const simTimersRef = useRef(new Set());
        // Each dose given has its own number, and its delayed effects carry it, so Undo cancels what
        // that dose would still have done and leaves the other doses alone.
        const doseSeqRef = useRef(0);
        const dosesRef = useRef([]);                // [{ id, key, time }] this run, newest last
        const timerDoseRef = useRef(new Map());     // timer id -> dose id
        const clearSimTimer = (id) => { if (id === null || id === undefined) return; clearInterval(id); simTimersRef.current.delete(id); timerDoseRef.current.delete(id); };
        const clearSimTimers = () => { simTimersRef.current.forEach(id => clearInterval(id)); simTimersRef.current.clear(); timerDoseRef.current.clear(); };
        const cancelDose = (key, since) => {
            const at = dosesRef.current.map(d => d.key === key && d.time >= since).lastIndexOf(true);
            if (at === -1) return;
            const { id } = dosesRef.current.splice(at, 1)[0];
            Array.from(timerDoseRef.current).forEach(([timer, dose]) => { if (dose === id) clearSimTimer(timer); });
        };
        // Counts the sim clock (state.time), not wall-clock seconds, so "+2:00 fast forward" also
        // brings forward anything due in those two minutes (a drug wearing off, a delayed effect).
        const simTimeout = (fn, seconds, dose = null) => {
            const runId = stateRef.current ? stateRef.current.runId : null;
            const wait = Math.max(0, Math.round(Number(seconds) || 0));
            const startTime = Number(stateRef.current && stateRef.current.time);
            const dueAt = Number.isFinite(startTime) ? startTime + wait : null;
            let left = wait;   // used only if the sim clock cannot be read
            const id = setInterval(() => {
                const now = stateRef.current;
                if (!now || now.runId !== runId || now.isFinished) { clearSimTimer(id); return; }
                if (!now.isRunning) return;
                const t = Number(now.time);
                if (dueAt !== null && Number.isFinite(t)) { if (t < dueAt) return; }
                else { left -= 1; if (left > 0) return; }
                clearSimTimer(id);
                fn();
            }, 1000);
            simTimersRef.current.add(id);
            if (dose !== null) timerDoseRef.current.set(id, dose);
            return id;
        };
        useEffect(() => () => clearSimTimers(), []);

        const dispatch = (action) => {
            if (replayingRef.current) return;
            // A new run's id is decided here, once, so the shadow copy and React agree on it.
            if ((action.type === 'LOAD_SCENARIO' || action.type === 'RESTORE_SESSION') && !action.runId) action = { ...action, runId: newRunId() };
            // Nothing scheduled by the previous run may fire into the new one.
            // A new patient with no ventilator of their own: what the last patient's ventilator reported is ignored
            // until that ventilator reports again (a closed page never does; a real one still linked does within seconds).
            if (action.type === 'LOAD_SCENARIO' && !(action.payload && action.payload.ventSim)) window.__ventForget = (Number(window.__ventForget) || 0) + 1;
            if (action.type === 'LOAD_SCENARIO' || action.type === 'RESTORE_SESSION' || action.type === 'CLEAR_SESSION') { clearSimTimers(); pendingEffectsRef.current = []; dosesRef.current = []; }
            let enhancedAction = { ...action, currentState: stateRef.current };

            // A pulseless patient has no BP or saturation to trend: Better/Worse (or a stabilising
            // drug) during an arrest used to ramp BP and SpO2 up from 0 on a patient in VF or
            // asystole. The trend waits for ROSC; the flash still shows the button registered.
            if ((action.type === 'TRIGGER_IMPROVE' || action.type === 'TRIGGER_DETERIORATE') && RG.inArrest(stateRef.current.rhythm)) {
                dispatch({ type: 'SET_FLASH', payload: action.type === 'TRIGGER_IMPROVE' ? 'green' : 'red' });
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: 'In cardiac arrest: the obs stay at zero until ROSC.', type: 'info', id: Date.now() } });
                return;
            }

            // Better/Worse move the scenario's gas; the gas's pH and K+ are the patient's own
            // (window.liveVbg), so the same change goes into the trend for pH and K+.
            const gasTargets = (targets, from, to) => {
                const b = stateRef.current.baseVitals || {};
                [['ph', 'pH'], ['k', 'K']].forEach(([vk, gk]) => {
                    const d = Number(to[gk]) - Number(from[gk]);
                    if (targets[vk] === undefined && Number.isFinite(b[vk]) && Number.isFinite(d) && d !== 0) targets[vk] = b[vk] + d;
                });
            };
            if (action.type === 'TRIGGER_IMPROVE') {
                let impTargets = {}; 
                const scen = stateRef.current.scenario;
                const vits = stateRef.current.vitals;
                if (scen && scen.evolution && scen.evolution.improved && scen.evolution.improved.vitals) { impTargets = { ...scen.evolution.improved.vitals }; } 
                else {
                    // No authored "improved" obs: move each obs TOWARDS normal for the patient's age,
                    // never past it. (The old fixed adult targets took a systolic of 240 to 120 and
                    // slowed a child's normal heart rate.)
                    const nb = (window.getBaseVitals && scen) ? window.getBaseVitals(Number.isFinite(Number(scen.patientAge)) ? Number(scen.patientAge) : 40) : { hr: 75, bpSys: 120 };
                    impTargets.hr = vits.hr > nb.hr + 10 ? Math.max(nb.hr, vits.hr - 15) : (vits.hr < nb.hr - 15 ? Math.min(nb.hr, vits.hr + 10) : vits.hr);
                    impTargets.bpSys = vits.bpSys < nb.bpSys - 10 ? Math.min(nb.bpSys, vits.bpSys + 15) : (vits.bpSys > 160 ? Math.round(vits.bpSys * 0.85) : vits.bpSys);
                    impTargets.spO2 = Math.max(vits.spO2, Math.min(99, vits.spO2 + 5));
                    const nRrI = Number(nb.rr) || 16, rrI = Number(vits.rr);
                    if (rrI > 0) impTargets.rr = rrI > nRrI + 4 ? Math.max(nRrI, rrI - 5) : (rrI < nRrI - 4 ? Math.min(nRrI, rrI + 3) : rrI);
                }
                // Trends operate in BASE space (see the precedence comment): snapshot the base, not
                // the displayed vitals, or the trend would swallow whatever the drugs are contributing.
                if (!action.slow && scen?.vbg && window.calculateDynamicVbg) {
                    const nextVbg = window.calculateDynamicVbg(scen.vbg, vits, stateRef.current.activeInterventions, 0, 'improve');
                    gasTargets(impTargets, scen.vbg, nextVbg);
                    dispatchScenario({ type: 'UPDATE_SCENARIO', payload: { ...scen, vbg: nextVbg }, currentState: stateRef.current });
                }
                enhancedAction = { ...enhancedAction, payload: { trends: { active: true, targets: impTargets, duration: action.slow ? 150 : 30, elapsed: 0, startVitals: { ...stateRef.current.baseVitals } } } };
                dispatchCore({ type: 'SET_FLASH', payload: 'green', currentState: stateRef.current });
            }
            if (action.type === 'TRIGGER_DETERIORATE') {
                 let detTargets = {};
                 const scen = stateRef.current.scenario;
                 const vits = stateRef.current.vitals;
                 if (scen && scen.evolution && scen.evolution.deteriorated && scen.evolution.deteriorated.vitals) { detTargets = { ...scen.evolution.deteriorated.vitals }; } 
                 else {
                     // "Worse" must never make an obs better: a saturation already below 80, a
                     // systolic already below 60 and a heart rate already above the cap stay where
                     // they are or fall further, and a bradycardic patient gets slower, not faster.
                     const age = scen && Number.isFinite(Number(scen.patientAge)) ? Number(scen.patientAge) : 40;
                     const nb = window.getBaseVitals ? window.getBaseVitals(age) : { hr: 75 };
                     const hrCap = age < 1 ? 220 : (age < 12 ? 200 : 170);
                     detTargets.hr = vits.hr < nb.hr * 0.75 ? Math.max(20, vits.hr - 10) : Math.max(vits.hr, Math.min(hrCap, vits.hr + 20));
                     detTargets.bpSys = Math.min(vits.bpSys, Math.max(40, vits.bpSys - 20));
                     detTargets.spO2 = Math.min(vits.spO2, Math.max(60, vits.spO2 - 10));
                     // Breathing moves too (start-up review, 2 Jan 2027: a "worse" patient kept a normal rate): faster,
                     // unless it is already slow for age, when it slows further. Not in arrest or with no rate.
                     const nRr = Number(nb.rr) || 16, rrNow = Number(vits.rr);
                     if (rrNow > 0) detTargets.rr = rrNow < nRr * 0.75 ? Math.max(4, rrNow - 2) : Math.max(rrNow, Math.min(Math.round(nRr * 2.5), rrNow + 6));
                 }
                 if (scen?.vbg && window.calculateDynamicVbg) {
                     const nextVbg = window.calculateDynamicVbg(scen.vbg, vits, stateRef.current.activeInterventions, 0, 'deteriorate');
                     gasTargets(detTargets, scen.vbg, nextVbg);
                     dispatchScenario({ type: 'UPDATE_SCENARIO', payload: { ...scen, vbg: nextVbg }, currentState: stateRef.current });
                 }
                 enhancedAction = { ...enhancedAction, payload: { trends: { active: true, targets: detTargets, duration: 30, elapsed: 0, startVitals: { ...stateRef.current.baseVitals } } } };
                 dispatchCore({ type: 'SET_FLASH', payload: 'red', currentState: stateRef.current });
            }

            if (action.type === 'UPDATE_RHYTHM') {
                const newRhythm = RG.canonical(action.payload);
                // ONE definition. `pulseless` and `isArrest` are the SAME registry predicate —
                // the pre-Wave-3 code had two different lists here that disagreed about VT, so
                // VT-with-a-pulse got arrest physiology while also being excluded from zeroing.
                const isArrest = RG.inArrest(newRhythm);
                const cur = stateRef.current;
                // Rhythm-driven vitals are a facilitator-level write: they target the BASE.
                let rhythmVitals = { ...cur.baseVitals };

                // Does the facilitator hold HR? A pulseless/organised transition
                // releases the hold (it defines a new baseline); an organised -> organised rhythm
                // change respects it.
                let releaseManual = [];
                // Crossing into or out of arrest sets a new baseline, so earlier instant effects are
                // no longer there to be taken off.
                if (RG.isPulseless(newRhythm) !== RG.isPulseless(cur.rhythm)) instantDeltasRef.current = {};

                if (RG.isPulseless(newRhythm)) {
                    // A shockable/pulseless rhythm showing a pre-arrest BP and SpO2 is clinically
                    // contradictory; the numeric panel must agree with the trace.
                    // Also when the caller has already zeroed the obs (refibrillation, R-on-T, a queued
                    // rhythm): a trend still running would otherwise ramp BP and SpO2 back up in VF.
                    if (rhythmVitals.hr > 0 || rhythmVitals.bpSys > 0 || !RG.isPulseless(cur.rhythm)) {
                        dispatchVitals({ type: 'STOP_TREND', currentState: cur });
                        rhythmVitals = { ...rhythmVitals, hr: 0, bpSys: 0, bpDia: 0, spO2: 0, rr: 0, gcs: 3, pupils: 'Dilated', etco2: 1.5 };
                        releaseManual = ['hr', 'bpSys', 'bpDia', 'spO2', 'rr', 'gcs', 'pupils', 'etco2'];
                    }
                } else if (RG.isPulseless(cur.rhythm)) {
                    // Coming out of a pulseless rhythm into an organised one — an organised rhythm must
                    // never be left displaying HR 0.
                    const age = cur.scenario?.patientAge ?? 40;
                    const base = (window.getBaseVitals ? window.getBaseVitals(age) : { hr: 80, rr: 16, bpSys: 110, bpDia: 70 });
                    dispatchVitals({ type: 'STOP_TREND', currentState: cur });
                    rhythmVitals = { ...rhythmVitals, hr: base.hr, bpSys: base.bpSys, bpDia: base.bpDia, spO2: 94, rr: base.rr, gcs: 8, pupils: 3, etco2: Math.round((5.0 + Math.random() * 1.5) * 10) / 10, ...roscOwnVitals(cur.scenario) };
                    releaseManual = ['hr', 'bpSys', 'bpDia', 'spO2', 'rr', 'gcs', 'pupils', 'etco2'];
                }
                // The scenario's own post-ROSC heart rate is kept, not re-rolled from the rhythm's band.
                const ownRoscHr = RG.isPulseless(cur.rhythm) && !isArrest && roscOwnVitals(cur.scenario).hr !== undefined;

                // Registry-supplied rate band for the new rhythm, so every organised rhythm
                // (including the ones previously missing: Atrial Flutter, VT, 1st/2nd degree block,
                // Junctional, STEMI) lands on a clinically sensible heart rate.
                //
                // FACILITATOR SUPREMACY. The band is applied only when the
                // facilitator has NOT typed an HR of their own (or has just had the hold released by
                // an arrest/ROSC transition above). If they have, their number stands and the rhythm
                // change says so in the log, rather than silently replacing 130 with 140.
                //
                // Whether the Defib or arrest panel happens to be open no longer matters (a cardioverted
                // SVT used to read "Sinus Rhythm" at 195 because the panel was open). An "unchanged"
                // transition (a failed shock or cardioversion) keeps the current rate rather than
                // re-rolling it.
                if (!isArrest && newRhythm !== RG.canonical(cur.rhythm) && !ownRoscHr) {
                    const band = hrBandFor(newRhythm, cur.scenario?.patientAge);
                    const stillHeld = !applyRhythmHrBand(cur, releaseManual);
                    if (band && !stillHeld) {
                        rhythmVitals.hr = getRandomInt(band[0], band[1]);
                    } else if (band && stillHeld) {
                        const shown = Math.round(cur.vitals.hr);
                        dispatchLog({ type: 'ADD_LOG', currentState: cur, payload: {
                            msg: `HR left at your manual value of ${shown} for ${RG.labelFor(newRhythm)} (typical ${band[0]}-${band[1]}/min). Manual values always win — set HR again from the HR tile to change it.`,
                            type: 'info', flagged: false, deviation: null
                        } });
                    }
                }
                dispatchVitals({ type: 'UPDATE_VITALS', payload: rhythmVitals, releaseManual, forceArrest: isArrest, currentState: stateRef.current });
            }

            // Taking a continuous intervention off undoes the instant change it made to the base
            // (see instantDeltasRef), whichever screen removed it.
            let reversal = null;
            if (action.type === 'REMOVE_INTERVENTION') {
                const rec = instantDeltasRef.current[action.payload];
                delete instantDeltasRef.current[action.payload];
                const cur = stateRef.current;
                // Not across an arrest or ROSC (that transition wrote new obs of its own), not into a
                // different run, and never over a value the facilitator has typed since.
                if (rec && cur.activeInterventions.has(action.payload) && rec.runId === cur.runId && !RG.inArrest(cur.rhythm) && !rec.arrest) {
                    const hold = cur.manualHold || {};
                    reversal = {};
                    Object.keys(rec.deltas).forEach(f => {
                        const bv = Number(cur.baseVitals[f]);
                        if ((!hold[f] || rec.held[f]) && Number.isFinite(bv)) reversal[f] = clampVital(f, bv - rec.deltas[f]);
                    });
                }
            }
            if (action.type === 'LOAD_SCENARIO' || action.type === 'RESTORE_SESSION' || action.type === 'CLEAR_SESSION') instantDeltasRef.current = {};

            dispatchVitals(enhancedAction);
            dispatchLog(enhancedAction);
            dispatchScenario(enhancedAction);
            dispatchCore(enhancedAction);
            if (reversal && Object.keys(reversal).length) dispatchVitals({ type: 'UPDATE_VITALS', payload: reversal, currentState: stateRef.current });
            if (action.type === 'RESTORE_SESSION') restoreExtras(action.payload || {});
        };
        // WHAT A RESUME NEEDS BESIDES THE STATE (data/engine-sync.js saves it with the snapshot): what is
        // waiting for START, the change each treatment made (to take off again with it), and the blood
        // gases on the analyser.
        const resumeExtras = () => ({
            pendingEffects: pendingEffectsRef.current.map(p => ({ key: p.key, shock: p.shock || null })),
            instantDeltas: instantDeltasRef.current,
            waitingGases: Object.keys(gasTimersRef.current).map(type => {
                const g = gasTimersRef.current[type];
                return { type, due: g.due, result: g.result, opts: g.opts || {} };
            })
        });
        const restoreExtras = (saved) => {
            const real = stateRef.current;
            const deltas = saved.instantDeltas && typeof saved.instantDeltas === 'object' ? saved.instantDeltas : {};
            REVERSIBLE_INSTANT.forEach(k => {
                const d = deltas[k];
                if (d && d.deltas && d.runId === real.runId && real.activeInterventions.has(k)) instantDeltasRef.current[k] = { ...d, held: d.held || {} };
            });
            // Given before START: worked out again from the state just before each was given, with every
            // dispatch off (replayingRef), so only the waiting effect is queued.
            const waiting = (Array.isArray(saved.pendingEffects) ? saved.pendingEffects : [])
                .filter(p => p && (p.shock || (INTERVENTIONS[p.key] && !/^Check/.test(p.key))));
            const active = new Set(real.activeInterventions), counts = { ...real.interventionCounts };
            const isOn = (k) => INTERVENTIONS[k].type === 'continuous';
            waiting.filter(p => !p.shock).forEach(({ key }) => { if (isOn(key)) active.delete(key); else counts[key] = Math.max(0, (counts[key] || 0) - 1); });
            replayingRef.current = true;
            try {
                waiting.forEach(({ key, shock }) => {
                    stateRef.current = { ...real, activeInterventions: new Set(active), interventionCounts: { ...counts } };
                    if (shock) { deliverShock(shock.energy, shock.source, { sync: !!shock.sync }); return; }
                    applyIntervention(key);
                    if (isOn(key)) active.add(key); else counts[key] = (counts[key] || 0) + 1;
                });
            } finally { stateRef.current = real; replayingRef.current = false; }
            // A gas still on the analyser arrives when it was due, or now if that has passed.
            Object.keys(gasTimersRef.current).forEach(k => clearTimeout(gasTimersRef.current[k].timer));
            gasTimersRef.current = {};
            (Array.isArray(saved.waitingGases) ? saved.waitingGases : [])
                .filter(g => g && GAS_TYPES.indexOf(g.type) !== -1 && Number.isFinite(g.due))
                .forEach(g => holdGas(g.type, g.result || null, g.opts || {}, g.due));
        };
        // THE SIMULATION ENGINE: LIVE SESSION SYNC (data/engine-sync.js).
        const {
            sendDeviceEvent, sendVentCommand
        } = window.__EngineSync.useSessionSync({
            addLogEntry: (...a) => addLogEntry(...a), analyseRhythm: (...a) => analyseRhythm(...a),
            deliverShock: (...a) => deliverShock(...a), dispatch, initCharge: (...a) => initCharge(...a),
            isAudioLive: (...a) => isAudioLive(...a), isMonitorMode,
            lastPayloadRef, openedRunRef, postToChannel, resumeExtras, sessionID, setDefibEnergy: (...a) => setDefibEnergy(...a),
            setDefibMode: (...a) => setDefibMode(...a), simChannel, start: (...a) => start(...a), state, stateRef,
            toggleCPR: (...a) => toggleCPR(...a)
        });
        // The context is created at mount (before any gesture) so it is born 'suspended' under the
        // autoplay policy. The "Tap to Enable Sound" overlay resumes THIS ref, which is correct; what
        // was missing was recovery when iOS/tab-backgrounding re-suspends it, so watch statechange.
        const [audioCtxState, setAudioCtxState] = useState('unknown');
        // Safari has a third state, 'interrupted' (screen lock, a call, Siri, another app's audio):
        // it needs the same resume as 'suspended', and checking only 'suspended' left iPads silent.
        const audioBlocked = (ctx) => !!ctx && ctx.state !== 'running' && ctx.state !== 'closed';
        // Every sound goes through simSoundOut (above): the tones were written quietly, so even at full
        // device volume a room monitor was hard to hear.
        const soundOut = simSoundOut;
        useEffect(() => {
            if (!audioCtxRef.current) {
                const AudioContext = window.AudioContext || window.webkitAudioContext;
                if (!AudioContext) return;
                try { audioCtxRef.current = new AudioContext(); } catch (e) { console.warn('AudioContext unavailable', e); return; }
            }
            const ctx = audioCtxRef.current;
            setAudioCtxState(ctx.state);
            // Also before any tap, for a Safari that is set to allow sound on this site (see unmuteIos).
            try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
            const onStateChange = () => {
                setAudioCtxState(ctx.state);
                // Re-suspension is common on iOS and when a tab is backgrounded. Try to recover
                // immediately; if the browser refuses without a gesture the overlay can be re-shown.
                if (audioBlocked(ctx)) { try { ctx.resume().catch(() => {}); } catch (e) {} }
            };
            ctx.addEventListener('statechange', onStateChange);
            // iOS only lets a context resume inside a user gesture, so any tap or key press on the
            // page is used to wake a context that has been (re-)suspended; otherwise the cuff,
            // charge and alarm sounds stay silent until someone finds the "enable sound" button.
            // enableAudio (below) also unlocks speech on iOS, as the monitor's button does, now that the button
            // hides itself once sound is on.
            // On an iPad a finger's pointerdown/touchstart does not count as a gesture for audio; only the
            // touchend/click that follow do, so listen for those too.
            const onGesture = () => { if (audioBlocked(ctx)) enableAudio(); };
            const GESTURES = ['pointerdown', 'keydown', 'touchend', 'click'];
            GESTURES.forEach(t => document.addEventListener(t, onGesture, true));
            return () => {
                ctx.removeEventListener('statechange', onStateChange);
                GESTURES.forEach(t => document.removeEventListener(t, onGesture, true));
            };
        }, []);

        // Resume + prime. Some iOS builds only truly unlock output once a buffer has been *played*
        // inside the user gesture, so push a one-sample silent buffer through as well.
        const resumeAudio = (prime = false) => {
            const ctx = audioCtxRef.current;
            if (!ctx) return Promise.resolve(false);
            const primeSilence = () => {
                if (!prime) return;
                try {
                    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
                    const source = ctx.createBufferSource();
                    source.buffer = buffer;
                    source.connect(ctx.destination);
                    source.start(0);
                } catch (e) { /* priming is best-effort */ }
            };
            // Prime first, synchronously: iOS only counts what happens inside the gesture itself, and a
            // buffer started after the resume promise settles is already outside it.
            primeSilence();
            if (audioBlocked(ctx)) {
                try {
                    const p = ctx.resume();
                    if (p && typeof p.then === 'function') {
                        return p.then(() => { setAudioCtxState(ctx.state); return ctx.state === 'running'; }).catch(e => { console.warn('AudioContext resume failed', e); setAudioCtxState(ctx.state); return false; });
                    }
                } catch (e) { console.warn('AudioContext resume threw', e); return Promise.resolve(false); }
                return Promise.resolve(ctx.state === 'running');
            }
            return Promise.resolve(ctx.state === 'running');
        };

        // Is this device the one that should be making noise right now?
        // Should the pulse tone and physiological alarms sound at all? Only while the clock runs, in
        // every launch mode: before START the patient is not live yet (Quick Sim used to be audible
        // from launch because it never pressed START). The controller publishes the answer as
        // `audioLive` for the team monitor.
        const isAudioLive = (current) => {
            if (isMonitorMode && current.audioLive !== undefined) return !!current.audioLive;
            return !!current.isRunning;
        };
        // ONE patient screen makes the monitor's sounds. Several screens can join a session (one computer
        // opens a window per screen), and each runs its own clock: two of them beeping the pulse gave the
        // room two trains of beeps drifting in and out of step (Jake, 15 Oct 2026). Each screen reads the
        // same presence list (data/engine-sync.js), so they all pick the same one, without a rules change:
        // the connected screen showing the monitor with the lowest id. A screen showing only the defib or
        // the ventilator never makes them; the device pages keep their own sounds.
        const [soundScreen, setSoundScreen] = useState(true);
        const soundScreenRef = useRef(true);
        const localScreen = state.localScreen;
        useEffect(() => {
            const S = window.SimScreens, db = window.db;
            const set = (v) => { soundScreenRef.current = v; setSoundScreen(v); };
            if (!isMonitorMode || !sessionID || !db || !S) { set(true); return; }
            const showsMonitor = (role) => S.partsOf(role).includes('monitor');
            const me = localScreen;
            let latest = {};
            const decide = () => {
                if (!me || !me.id) { set(true); return; }          // not yet a screen: nothing to share with
                if (!showsMonitor(me.role)) { set(false); return; }
                const now = Date.now();
                const ids = Object.keys(latest).filter(k => {
                    const c = latest[k] || {};
                    return typeof c.role === 'string' && c.role.startsWith('screen:') && showsMonitor(c.role.slice(7))
                        && Number.isFinite(Number(c.ts)) && Math.abs(now - Number(c.ts)) < 30000;
                });
                if (!ids.includes(me.id)) ids.push(me.id);
                ids.sort();
                set(ids[0] === me.id);
            };
            const ref = db.ref(`sessions/${sessionID}/presence`);
            const onVal = (snap) => { latest = (snap && snap.val()) || {}; decide(); };
            ref.on('value', onVal, () => { latest = {}; decide(); });
            const sweep = setInterval(decide, 5000);
            decide();
            return () => { ref.off('value', onVal); clearInterval(sweep); };
        }, [isMonitorMode, sessionID, localScreen && localScreen.id, localScreen && localScreen.role]);
        const isAudioRouted = (current) => (isMonitorMode && soundScreenRef.current && (current.audioOutput === 'monitor' || current.audioOutput === 'both'))
            || (!isMonitorMode && (current.audioOutput === 'controller' || current.audioOutput === 'both'));

        // Pulse-oximeter beep. Every early exit now RESCHEDULES: previously a manual rhythm change to
        // pVT/VF with a non-zero HR exited the loop permanently (and `rhythm` was not a dependency),
        // killing audio for the rest of the session with no way back.
        useEffect(() => {
            let timerId;
            let cancelled = false;
            // No pulse means no beep. Registry-derived, so it cannot drift from the
            // physiology the way the old private list did.
            const SILENT_RHYTHMS = RG.PULSELESS;
            const scheduleBeep = () => {
                if (cancelled) return;
                const current = stateRef.current;
                const ctx = audioCtxRef.current;
                const retry = (ms) => { timerId = setTimeout(scheduleBeep, ms); };

                if (!isAudioLive(current)) { retry(1000); return; }
                if (current.vitals.hr <= 0 || SILENT_RHYTHMS.includes(current.rhythm)) { retry(1000); return; }
                // Follows the INDIVIDUAL sensors, not the 'Obs' shorthand: detaching one standard
                // sensor expands 'Obs' into its individual keys, so keying on 'Obs' silenced the beep
                // as soon as anything was removed, and a lone SpO2 probe never beeped at all.
                // The pulse tone comes from the SpO2 probe or, with no probe on, the ECG (QRS tone).
                const beepSensors = getSensors(current);
                if (!beepSensors.spo2 && !beepSensors.ecg) { retry(1000); return; }

                if (!current.isMuted && ctx && isAudioRouted(current)) {
                    if (audioBlocked(ctx)) { resumeAudio(); retry(500); return; }
                    try {
                        const osc = ctx.createOscillator(); const gain = ctx.createGain();
                        osc.type = 'sine';
                        const spO2 = current.vitals.spO2;
                        // Real oximeters keep dropping in pitch well below 85%. The old mapping clamped
                        // at 400 Hz from 85% downwards — exactly where the cue matters most. Now the
                        // tone continues to fall to a floor of 180 Hz at 50%, and stays recognisable.
                        let freq = 800;
                        // Pitch tracks saturation only when a probe is actually measuring it.
                        if (!beepSensors.spo2) freq = 800;
                        else if (spO2 >= 85) freq = 400 + ((spO2 - 85) * (400 / 15));
                        else freq = Math.max(180, 400 - ((85 - spO2) * (220 / 35)));
                        osc.frequency.value = Math.max(120, Math.min(900, freq));
                        osc.connect(gain); gain.connect(soundOut(ctx));
                        const now = ctx.currentTime; gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.1, now + 0.01); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
                        osc.start(now); osc.stop(now + 0.2);
                    } catch (e) { console.warn('Beep failed', e); }
                }
                retry(60000 / (Math.max(20, current.vitals.hr) || 60));
            };

            resumeAudio();
            scheduleBeep();
            return () => { cancelled = true; clearTimeout(timerId); };
        }, [isMonitorMode, audioCtxState]);

        // PHYSIOLOGICAL ALARMS. These used to exist only on the facilitator's laptop (livesim.js had
        // its own separate AudioContext), so trainees could never hear a desat or brady alarm on the
        // device that in real life screams. They now live in shared engine code, run on whichever
        // device `audioOutput` routes to, and are driven by the synced vitals.
        const lastAlarmRef = useRef({});
        const playAlertTone = (type) => {
            const ctx = audioCtxRef.current;
            if (!ctx) return;
            try {
                if (audioBlocked(ctx)) { resumeAudio(); return; }
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.connect(gain); gain.connect(soundOut(ctx));
                osc.frequency.value = type === 'critical' ? 880 : 660;
                osc.type = 'sine';
                gain.gain.setValueAtTime(0.3, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
                osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.5);
            } catch (e) { /* never let an alarm take down the sim */ }
        };

        useEffect(() => {
            const current = state;
            if (!isAudioLive(current) || current.isMuted) return;
            if (!isAudioRouted(current)) return;
            // Each alarm is watched only by the sensor that measures it — same rule as the beep.
            // (This used to key on the 'Obs' shorthand, which disappears as soon as any single
            // standard sensor is detached, so removing one probe silenced every alarm.)
            const alarmSensors = getSensors(current);
            const pulseWatched = alarmSensors.ecg || alarmSensors.spo2;
            if (!pulseWatched) return;
            const age = current.scenario?.patientAge ?? 40;
            const th = (window.getAlarmThresholds && window.getAlarmThresholds(age)) || { hr: { low: 40, high: 130 }, rr: { low: 8, high: 30 }, spO2: 90 };
            const v = current.vitals || {};
            const now = Date.now();
            const fire = (key, tone) => {
                if (now - (lastAlarmRef.current[key] || 0) > 10000) { playAlertTone(tone); lastAlarmRef.current[key] = now; }
            };
            const pulseless = RG.isPulseless(current.rhythm);   // Registry
            if (pulseless) { fire('arrest', 'critical'); return; }
            if (v.hr > th.hr.high || v.hr < th.hr.low) fire('hr', 'critical');
            if (alarmSensors.spo2 && v.spO2 < th.spO2) fire('spO2', 'critical');
            // Respiratory rate is chest-wall impedance off the ECG electrodes.
            if (alarmSensors.ecg && (v.rr < th.rr.low || v.rr > th.rr.high)) fire('rr', 'alert');
        }, [state.vitals.hr, state.vitals.spO2, state.vitals.rr, state.rhythm, state.isRunning, state.isMuted, state.audioOutput, isMonitorMode, state.activeInterventions, state.audioLive, state.pausedAt, soundScreen]);
        
        // The gas clock: note every second of the run which causes of a changing gas are present, so a gas
        // reflects how long the patient has been shocked or under-breathing, not how long since the last gas.
        useEffect(() => {
            if (isMonitorMode || !state.isRunning || !state.scenario || !window.trackGasCauses) return;
            window.trackGasCauses(state.scenario, state.vitals, state.activeInterventions, state.time);
        }, [state.time, state.isRunning]);

        // Auto mode only measures while a cuff is actually on (it resumes when the cuff goes back on).
        // The countdown rides the sim clock (TICK_TIME), so it waits for START like everything else;
        // a reading can still be taken by hand before then.
        useEffect(() => {
            if (state.nibp.mode === 'auto' && state.nibp.timer <= 0 && state.isRunning && !state.nibp.inflating && getSensors(state).nibp) { dispatch({ type: 'START_NIBP' }); }
        }, [state.nibp.timer, state.nibp.mode, state.isRunning, state.nibp.inflating, state.activeInterventions]);
        // The measurement itself: ~5 s of inflation, then the reading is committed. This is its OWN
        // effect, keyed only on `inflating`. It used to share the auto-trigger effect above, whose
        // dependencies include the auto-mode countdown — which changes every second while the sim
        // runs — so each tick cancelled the commit and restarted the inflation sound, and an
        // auto-mode reading never completed.
        useEffect(() => {
            if (!state.nibp.inflating) return;
            // The cuff noise comes from whichever device is set to make the sound ("Sound plays on").
            if (isAudioRouted(stateRef.current)) playInflationSound();
            const timeout = setTimeout(() => { dispatch({ type: 'COMMIT_NIBP' }); }, 5000);
            return () => clearTimeout(timeout);
        }, [state.nibp.inflating]);
        
        // Facilitator sounds and the patient's voice play whether or not the clock is running
        // (gating them on isRunning once silenced charge, shock and speech before START). The only thing to avoid is replaying a stale one when a screen first loads
        // the session (the first value it sees may be minutes old); after that, every new one
        // plays, whatever the two devices' clocks say.
        const seenSoundRef = useRef(false);
        const seenSpeechRef = useRef(false);
        const lastSoundRef = useRef(0);
        useEffect(() => { 
            if (state.soundEffect && state.soundEffect.timestamp > lastSoundRef.current) { 
                lastSoundRef.current = state.soundEffect.timestamp; 
                const first = !seenSoundRef.current; seenSoundRef.current = true;
                if (first && Date.now() - state.soundEffect.timestamp > 8000) return;
                if (isAudioRouted(state) && audioCtxRef.current) { playMedicalSound(state.soundEffect.type); } 
            } 
        }, [state.soundEffect, isMonitorMode, state.audioOutput]);
        
        // The device's built-in voice, for typed words and any phrase without a recorded clip. Its
        // loudness is the device's own: the page cannot raise it.
        const speakAloud = (text) => {
            if (!text || !('speechSynthesis' in window)) return;
            stopVoiceClip();
            window.speechSynthesis.cancel(); 
            if (window.speechSynthesis.paused) window.speechSynthesis.resume(); 
            const utterance = new SpeechSynthesisUtterance(text); 
            utterance.volume = Math.min(1, volumeOf(stateRef.current));
            if (utterance.volume <= 0) return;
            const voices = window.speechSynthesis.getVoices();
            if (voices.length > 0) {
                const enVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en-gb')) || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en'));
                utterance.voice = enVoice || voices[0];
            }
            window.speechSynthesis.speak(utterance); 
        };
        // Recorded voice clips (voices/<voice>/<phrase>.mp3) play through the same boosted output as
        // the alarms, so they are much louder than the built-in voice. Each is fetched the first time
        // it is used and kept decoded for the rest of the session. A new phrase cuts off the last one.
        const voiceBuffersRef = useRef({});
        const voiceSourceRef = useRef(null);
        const stopVoiceClip = () => { try { if (voiceSourceRef.current) voiceSourceRef.current.stop(); } catch (e) {} voiceSourceRef.current = null; };
        const playVoiceClip = async (clip) => {
            const ctx = audioCtxRef.current;
            if (audioBlocked(ctx)) await resumeAudio();
            let buffer = voiceBuffersRef.current[clip];
            if (!buffer) {
                const res = await fetch(`voices/${clip}.mp3`);
                if (!res.ok) throw new Error(`voice clip ${clip}: ${res.status}`);
                const bytes = await res.arrayBuffer();
                buffer = await new Promise((ok, fail) => { const p = ctx.decodeAudioData(bytes, ok, fail); if (p && p.catch) p.catch(fail); });
                voiceBuffersRef.current[clip] = buffer;
            }
            stopVoiceClip();
            try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
            const src = ctx.createBufferSource();
            src.buffer = buffer; src.connect(soundOut(ctx)); src.start();
            voiceSourceRef.current = src;
            src.onended = () => { if (voiceSourceRef.current === src) voiceSourceRef.current = null; };
        };
        // Volume: set on the controller (state.volume); the patient screens get it inside the synced
        // defib object (see engine-sync.js). 0 is silent, 1 normal, 1.5 the most.
        const volumeOf = (st) => {
            const v = isMonitorMode ? (st.defib && st.defib.volume) : st.volume;
            return Number.isFinite(v) ? Math.max(0, Math.min(1.5, v)) : 1;
        };
        const currentVolume = volumeOf(state);
        useEffect(() => { setSimVolume(audioCtxRef.current, currentVolume); }, [currentVolume, audioCtxState]);
        const lastSpeechRef = useRef(0);
        useEffect(() => { 
            if (state.speech && state.speech.timestamp > lastSpeechRef.current) { 
                lastSpeechRef.current = state.speech.timestamp; 
                const first = !seenSpeechRef.current; seenSpeechRef.current = true;
                if (first && Date.now() - state.speech.timestamp > 8000) return;
                if (!isAudioRouted(state)) return;
                const clip = state.speech.clip;
                if (clip && window.VOICE_CLIPS && window.VOICE_CLIPS.includes(clip) && audioCtxRef.current) {
                    playVoiceClip(clip).catch(() => speakAloud(state.speech.text));
                } else speakAloud(state.speech.text);
            } 
        }, [state.speech, isMonitorMode, state.audioOutput]);

        const addLogEntry = (msg, type = 'info', flagged = false, deviation = null) => dispatch({ type: 'ADD_LOG', payload: { msg, type, flagged, deviation } });
        
        const applyIntervention = (key) => {
            // Always read live state — this function is invoked from async paths (Firebase command listener)
            // where the closed-over `state` would be stale.
            const cur = stateRef.current;
            const scenario = cur.scenario;
            // Declared here, before its first use: the overdose and adenosine branches below read it,
            // and as a later `const` (compiled to `var` by Babel) it was undefined there, so 1 mg IV
            // adrenaline in cardiac arrest was flagged as an overdose in a patient with a pulse.
            const isArrest = RG.inArrest(cur.rhythm);   // Registry. The old literal also required bpSys<10 AND wrongly included VT-with-a-pulse.
            // These two used to be silent no-ops, so a mistyped key or a not-yet-loaded scenario made
            // the button look broken with no explanation anywhere.
            if (!scenario) {
                console.warn(`applyIntervention('${key}') ignored: no scenario is loaded.`);
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: 'No scenario loaded — load a scenario first.', type: 'danger', id: Date.now() } });
                return;
            }

            // A point-of-care gas still waiting on the analyser: pressing it again releases the result
            // to the monitor now, rather than taking a second sample (requestGas, below).
            const POC_GAS = { CheckVBG: 'VBG', CheckCBG: 'CBG' };
            if (POC_GAS[key] && isGasWaiting(POC_GAS[key])) { requestGas(POC_GAS[key]); return; }

            if (key === 'ToggleETCO2') { dispatch({ type: 'TOGGLE_ETCO2' }); addLogEntry(cur.etco2Enabled ? 'ETCO2 Disconnected' : 'ETCO2 Connected', 'action'); return; }

            let action = INTERVENTIONS[key];
            // A one-off procedure works once, and only on the problem it treats: a needle in the chest
            // of an asthmatic, or a second needle, changes nothing. Library scenarios only (a quick
            // or custom scenario is the facilitator's to run).
            // Naloxone reverses opioids; it does not wake a head injury.
            const scenText = () => [scenario.title, scenario.patientProfileTemplate, scenario.patientProfile, JSON.stringify(scenario.instructorBrief || {})].join(' ');
            const inLibrary = !!(action && scenario && window.SCENARIO_OBJECTIVE_ACTIONS && window.SCENARIO_OBJECTIVE_ACTIONS[scenario.id]);
            const ONE_OFF = { Needle: /pneumothora|tension/i, FingerThoracostomy: /pneumothora|tension|haemothora|traumatic arrest/i, Pericardiocentesis: /tamponade|pericardial/i, Thoracotomy: /tamponade|penetrating|stab|traumatic arrest|thoracotomy/i };
            if (action && ONE_OFF[key]) {
                const before = (cur.interventionCounts || {})[key] || 0;
                const fits = !inLibrary || ONE_OFF[key].test(scenText());
                if (before > 0 || !fits) {
                    action = { ...action, effect: {}, log: action.log + (before > 0 ? ' Already done: no further change.' : ' No clinical change.') };
                }
            }
            if (action && /^Naloxone/.test(key) && inLibrary) {
                // Naloxone reverses opioids only. The word "overdose" used to count, so it woke the
                // benzodiazepine, GHB, tricyclic and six other non-opioid overdoses.
                const opioidGiven = ['Analgesia', 'Fentanyl', 'Alfentanil', 'MorphineIM', 'MorphineOral'].some(k => ((cur.interventionCounts || {})[k] || 0) > 0);
                if (!opioidGiven && !/opioid|opiate|morphine|heroin|fentanyl|methadone|oxycodone|codeine|tramadol|buprenorphine|\bPCA\b|pinpoint/i.test(scenText())) {
                    action = { ...action, effect: {}, log: action.log + ' No response.' };
                }
            }
            if (action && key === 'Flumazenil' && inLibrary) {
                const benzoGiven = ['Midazolam', 'MidazolamBuccal', 'MidazolamIN', 'MidazolamIM', 'Lorazepam', 'LorazepamIM', 'DiazepamIV', 'DiazepamPR'].some(k => ((cur.interventionCounts || {})[k] || 0) > 0);
                if (!benzoGiven && !/benzodiazepine|diazepam|lorazepam|midazolam|temazepam|zopiclone/i.test(scenText())) {
                    action = { ...action, effect: {}, log: action.log + ' No response.' };
                }
            }
            if (action && key === 'HypertonicSaline' && inLibrary && action.effect && action.effect.gcs
                && !(scenario.deterioration && /neuro/i.test(String(scenario.deterioration.type || ''))) && !/hyponatr|raised icp|intracranial|cerebral oedema|head injur|extradural|subdural|coning|shunt/i.test(scenText())) {
                const { gcs: _noGcs, ...restEffect } = action.effect;
                action = { ...action, effect: restEffect };
            }
            if (!action) {
                console.warn(`Unknown intervention key '${key}' — no definition in INTERVENTIONS.`);
                addLogEntry(`Unknown intervention '${key}' requested — nothing applied (check scenario data).`, 'warning', true);
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: `Unknown intervention: ${key}`, type: 'danger', id: Date.now() } });
                return;
            }

            // PERMISSIVE GATING. Nothing is ever blocked. Unmet expectations are recorded as a flagged
            // deviation (amber log row, toolbar chip, debrief card) plus a brief non-blocking toast.
            // Performing RSI without pre-oxygenation is assessable behaviour worth RECORDING, not
            // preventing. Follows the existing non-blocking precedents (pacing without capture, shock
            // into a non-shockable rhythm).
            const missingLabels = getUnmetExpectations(action, cur);
            if (missingLabels.length > 0) {
                const missingText = missingLabels.join(', ');
                addLogEntry(`${action.label} performed WITHOUT: ${missingText}`, 'warning', true, { action: key, label: action.label, missing: missingLabels });
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: `${action.label} — missing ${missingText} (proceeding)`, type: 'warning', id: Date.now() } });
            }

            // POINT-OF-CARE CHECKS. These are INTERMITTENT: they publish the value
            // as it is right now, timestamped, and then stop tracking. Repeating the check takes a
            // fresh sample. (A continuous sensor, by contrast, keeps updating.) Fully permissive: a
            // VBG with no IV access has already raised its amber flag above and still proceeds.
            if (key === 'CheckGlucose' || key === 'CheckVBG' || key === 'CheckCBG') {
                const v = cur.vitals || {};
                const clock = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                if (key === 'CheckGlucose') {
                    dispatch({ type: 'RECORD_POC', payload: { key: 'bm', value: Number.isFinite(v.bm) ? v.bm : null, at: cur.time, clock } });
                    addLogEntry(`Capillary glucose ${Number.isFinite(v.bm) ? v.bm.toFixed(1) : '--'} mmol/L (POC, ${clock}).`, 'action');
                } else if (key === 'CheckVBG') {
                    // The VBG reports pH and potassium at the moment the sample was taken: the same
                    // gas the monitor's VBG button gives (window.liveVbg).
                    const gas = window.liveVbg ? window.liveVbg(cur.scenario, v, cur.activeInterventions, cur.time) : { pH: v.ph, K: v.k };
                    dispatch({ type: 'RECORD_POC', payload: { key: 'vbg', value: Number.isFinite(gas.pH) ? gas.pH : null, value2: Number.isFinite(gas.K) ? gas.K : null, at: cur.time, clock } });
                    addLogEntry(`VBG: pH ${Number.isFinite(gas.pH) ? gas.pH.toFixed(2) : '--'}, K+ ${Number.isFinite(gas.K) ? gas.K.toFixed(1) : '--'} mmol/L (POC, ${clock}).`, 'action');
                } else {
                    // The capillary gas: pH and pCO2 are what it is used for (window.liveCbg).
                    const gas = buildGas('CBG') || {};
                    dispatch({ type: 'RECORD_POC', payload: { key: 'cbg', value: Number.isFinite(gas.pH) ? gas.pH : null, value2: Number.isFinite(gas.pCO2) ? gas.pCO2 : null, at: cur.time, clock } });
                    addLogEntry(`Capillary gas: pH ${Number.isFinite(gas.pH) ? gas.pH.toFixed(2) : '--'}, pCO2 ${Number.isFinite(gas.pCO2) ? gas.pCO2.toFixed(1) : '--'} kPa (POC, ${clock}).`, 'action');
                }
                // The full printout goes to the patient monitor once the analyser has run (requestGas).
                if (key !== 'CheckGlucose') requestGas(key === 'CheckVBG' ? 'VBG' : 'CBG');
                // Execution deliberately CONTINUES into the normal intervention path below, so the
                // check is counted and logged by exactly the same machinery as everything else.
            }

            const isActive = cur.activeInterventions.has(key);
            if (action.type === 'continuous' && isActive) {
                 // Deliberate toggle-off. The button shows an explicit ACTIVE state and a tooltip saying
                 // a second press stops it, so removal cannot be mistaken for a repeat dose.
                 // Monitoring keys take the sensor-aware removal, which expands the
                 // 'Obs' shorthand. Without this the PROCEDURES card and the chip could disagree about
                 // what is attached; both now resolve through getSensors() over the same set.
                 if (key === 'Obs' || STANDARD_SENSOR_KEYS.indexOf(key) !== -1) dispatch({ type: 'DETACH_SENSOR', payload: key });
                 else dispatch({ type: 'REMOVE_INTERVENTION', payload: key });
                 // A scenario that started on the face mask: with the airway device out again, the circuit is back on the mask.
                 if ((key === 'RSI' || key === 'FONA' || key === 'i-gel') && cur.vent && cur.vent.airway === null
                     && cur.scenario && cur.scenario.ventSim && cur.scenario.ventSim.airway === 'none' && Number((cur.scenario.ventSim.lung || {}).run) === 2) dispatch({ type: 'SET_VENT_CONFIG', payload: { airway: 'mask' } });
                 // Stopping compressions clears the flag as well as starting the drug's offset tail.
                 if (action.effect && action.effect.cpr === true && cur.cprInProgress) dispatch({ type: 'TOGGLE_CPR', payload: false });
                 // Taken off before START: its effect never reaches the patient.
                 dropPendingEffects(key);
                 addLogEntry(`${action.label} removed.`, 'action');
                 dispatch({ type: 'SET_NOTIFICATION', payload: { msg: `${action.label} STOPPED (second press toggles off)`, type: 'info', id: Date.now() } });
                 return;
            }

            const isPaedsWf = scenario.ageRange === 'Paediatric' && scenario.wetflag;
            let logMsg = action.log;
            if (key === 'Fluids') {
                // Adults with suspected sepsis (not pregnancy, which keeps 500 ml under NICE NG255):
                // NICE NG253 (2025) gives 250 ml boluses, to a maximum of 1000 ml before review.
                const adultSepsis = !isPaedsWf && scenario.ageRange !== 'Paediatric' && ageBandOf(scenario) === 'adult'
                    && !/obstet/i.test(scenario.category || '')
                    && (scenario.vbgClinicalState === 'septic_shock' || /seps|septic/i.test(scenario.title || ''));
                logMsg = isPaedsWf ? `Fluid Bolus (${scenario.wetflag.fluids}ml) administered.`
                    : adultSepsis ? `Fluid Bolus (250ml, NICE NG253 sepsis) administered.` : `Fluid Bolus (500ml) administered.`;
            }
            // Isolated head injury: NICE NG232 1.3.17 gives its own tranexamic acid dose (read 2 Jan 2027), not the
            // bleeding-trauma dose on the button.
            if (key === 'TXA' && scenario && ['AT003', 'PT002'].indexOf(scenario.id) !== -1) {
                logMsg = 'IV Tranexamic Acid administered. Isolated head injury with GCS 12 or less, within 2 hours of injury (NICE NG232): 2 g IV bolus from age 16; under 16, 15 to 30 mg/kg IV bolus (maximum 2 g).';
            }
            if (isPaedsWf) {
                if (key === 'AdrenalineIV') {
                    // A newborn at birth gets 20 micrograms/kg (RCUK Newborn Life Support), as the
                    // tile and the "adrenaline due" prompt already say; the WETFLAG figure is 10.
                    const nb = window.__pkInternals.isNeonate(scenario) && /newborn/i.test(scenario.title || '') && Number(scenario.weight || (scenario.wetflag && scenario.wetflag.weight)) > 0;
                    const nbW = Number(scenario.weight || (scenario.wetflag && scenario.wetflag.weight));
                    logMsg = nb ? `IV Adrenaline ${Math.round(nbW * 20)} micrograms (20 micrograms/kg, newborn) administered.` : `IV Adrenaline (${scenario.wetflag.adrenaline}mcg) administered.`;
                }
                if (key === 'Lorazepam') logMsg = `IV Lorazepam (${scenario.wetflag.lorazepam}mg) administered.`;
                if (key === 'InsulinDextrose') {
                    // RCUK hyperkalaemia shift dose for a child: soluble insulin 0.1 units/kg (max 10 units) with
                    // glucose 10% 5 ml/kg (max 250 ml). This was logged as the WETFLAG glucose alone.
                    const w = Number(scenario.wetflag.weight);
                    logMsg = Number.isFinite(w) && w > 0
                        ? `Insulin ${+Math.min(w * 0.1, 10).toFixed(1)} units (0.1 units/kg, max 10) with glucose 10% ${Math.round(Math.min(w * 5, 250))} ml (5 ml/kg, max 250 ml) given for hyperkalaemia.`
                        : 'Insulin 0.1 units/kg (max 10 units) with glucose 10% 5 ml/kg (max 250 ml) given for hyperkalaemia.';
                }
            }
            // PART 5 — PAEDIATRIC DOSING NOTES (RCUK 2025). These are COACHING LINES, never blocks:
            // the facilitator always gets to give the drug. The dose actually logged is the
            // paediatric one where the weight or age is known.
            if (scenario.ageRange === 'Paediatric' || ageBandOf(scenario) !== 'adult') {
                const wt = scenario.wetflag && scenario.wetflag.weight;
                const paeds = paediatricDoseNotes(key, scenario, { count: ((cur.interventionCounts || {})[key] || 0) + 1, inArrest: RG.inArrest(cur.rhythm) });
                if (paeds.log) logMsg = paeds.log;
                paeds.notes.forEach(n => addLogEntry(n, 'info'));
                if (key === 'KetamineIM') addLogEntry(`Paediatric IM ketamine for procedural sedation: 4 mg/kg${wt ? ` = ${Math.round(4 * wt)} mg` : ''}. Peak dissociation ~5 min, 15-30 min of usable sedation — do NOT stack doses while waiting.`, 'info');
                if (key === 'Sux') addLogEntry('Suxamethonium in a child: bradycardia is common (and marked with a second dose) — have atropine drawn up.', 'warning');
            }
            // Anaesthetic scenarios log the handbook's dose (data/ventprofiles.js ANAES_DOSE); adults only.
            if (ageBandOf(scenario) === 'adult' && scenario.ageRange !== 'Paediatric' && window.VENT_PROFILES && window.VENT_PROFILES.anaesDose) {
                // The wording follows the event that is running, not only the scenario (manual sims review, 2 Jan 2027:
                // an anaphylaxis started in the Anaesthetic Quick Sim lost the QRH 3-1 adrenaline line).
                const vNow = (stateRef.current || {}).vent;
                const anaphNow = !!(vNow && (vNow.probs || []).indexOf('anaph') !== -1);
                const anaesLog = (anaphNow && window.VENT_PROFILES.anaesDose(scenario.id, key) && window.VENT_PROFILES.anaesDose('VENT_an-anaph_', key)) || window.VENT_PROFILES.anaesDose(scenario.id, key);
                if (anaesLog) logMsg = anaesLog;
            }
            // RCUK anaphylaxis (adults and children): no improvement in breathing or circulation
            // despite TWO doses of IM adrenaline is refractory anaphylaxis.
            if (key === 'AdrenalineIM' && ((cur.interventionCounts || {})[key] || 0) + 1 === 2) {
                addLogEntry('Second IM adrenaline dose. If breathing or circulation problems persist, this is REFRACTORY anaphylaxis (RCUK): seek expert help early, give a rapid IV fluid bolus and start a low-dose IV adrenaline infusion; give IM adrenaline every 5 min until the infusion is running.', 'warning');
            }
            // Instant (no-pk) effects are applied to the BASE physiology, exactly as before. Anything
            // carrying a `pk` envelope is instead pushed onto activeDrugs and composed every tick.
            // BEFORE START (see notStarted): the intervention is recorded exactly as usual, but every
            // effect on the patient goes through fx(), which holds it until START and then runs it on
            // the state as it is then. While the clock runs (or is paused) fx() runs it at once, on
            // the same `cur` as before, so nothing changes for a running scenario. A pk drug needs no
            // holding: its envelope is timed on state.time, which does not move before START.
            const defer = notStarted(cur);
            let announce = false;
            const heldEffects = [];
            const fx = (fn) => { if (defer) heldEffects.push(fn); else fn(cur); };
            let newActive = new Set(cur.activeInterventions);
            let newCounts = { ...cur.interventionCounts };
            const count = (newCounts[key] || 0) + 1;
            const dose = ++doseSeqRef.current;
            if (action.type !== 'continuous') dosesRef.current.push({ id: dose, key, time: Number(cur.time) || 0 });
            if (action.duration && !cur.activeDurations[key]) dispatch({ type: 'START_INTERVENTION_TIMER', payload: { key, duration: action.duration } });

            // --- PK ENVELOPE (A1) ------------------------------------------------------------------
            // Push an entry instead of mutating vitals. Repeat dosing pushes another entry, which is
            // naturally cumulative, but each drug's total contribution is capped at pk.maxDoses.
            //
            // WAVE 4a adds three things to the entry:
            //   * PART 2B volume responsiveness  -> `dose` multiplier for fluid/blood/albumin
            //   * PART 5  paediatric scaling      -> per-field magnitude scale by age band
            //   * PART 2C cumulative-dose ceiling -> an explicit, VISIBLE max-dose warning
            const entryOpts = {};
            let volumeNote = null;
            if (VOLUME_KEYS.indexOf(key) !== -1) {
                const vr = fluidResponsiveness(scenario);
                entryOpts.dose = vr.factor;
                volumeNote = vr;
            }
            const pScale = paediatricFieldScale(scenario);
            if (pScale) entryOpts.fieldScale = pScale;
            // A scenario can say that a drug acts differently in this patient (lorazepam wakes a
            // catatonic patient).
            if (scenario.effectOverride && scenario.effectOverride[key]) entryOpts.effect = { ...scenario.effectOverride[key] };
            // A heart-rate drug works differently in different rhythms: atropine barely moves a
            // broad escape rhythm, isoprenaline does (RHYTHMS.drugHrResponse).
            const hrResponse = RG.drugHrResponse(key, cur.rhythm);
            if (hrResponse !== 1) {
                entryOpts.fieldScale = { ...(entryOpts.fieldScale || {}), HR: ((entryOpts.fieldScale && entryOpts.fieldScale.HR) || 1) * hrResponse };
                if (hrResponse < 0.5) addLogEntry(`${action.label} in ${RG.labelFor(cur.rhythm)}: ${hrResponse === 0 ? 'no' : 'little'} rate response expected — the block/escape is below the level this drug acts on. Consider isoprenaline or adrenaline infusion as a bridge, and pacing.`, 'info');
            }
            // Paediatric note: suxamethonium bradycardia is common in children, and marked with a
            // second dose. The adult entry has no haemodynamic effect at all.
            if (key === 'Sux' && pScale) {
                entryOpts.effect = { ...(action.effect || {}), HR: -20 };
            }
            const drugEntry = buildDrugEntry(key, action, cur.time, entryOpts.dose === undefined ? 1 : entryOpts.dose, entryOpts);
            if (drugEntry) {
                dispatch({ type: 'ADD_ACTIVE_DRUG', payload: drugEntry });
                // PART 2C: the ceiling used to be reached SILENTLY. It is counted from every dose
                // given (interventionCounts), not only from the entries that happen to still be
                // pharmacologically live, and it is announced in the log (flagged, so it reaches the
                // debrief) AND as a toast. Nothing is ever blocked.
                const givenBefore = (cur.interventionCounts || {})[key] || 0;
                const cum = action.cumulative || null;
                const capDoses = cum ? Math.max(1, Math.round(Number(cum.max) / Number(cum.perDose))) : drugEntry.maxDoses;
                const effectiveCap = Math.min(drugEntry.maxDoses, capDoses);
                // A scenario can lift the ceiling for a drug (atropine in organophosphate poisoning is
                // titrated to dry secretions, far past the 3 mg used for bradycardia).
                const uncapped = Array.isArray(cur.scenario && cur.scenario.noDoseCap) && cur.scenario.noDoseCap.indexOf(key) !== -1;
                if (!uncapped && givenBefore + 1 >= effectiveCap) {
                    const totalText = (cum && !pScale) ? ` (cumulative ${((givenBefore + 1) * Number(cum.perDose)).toLocaleString('en-GB')} ${cum.unit} of a ${Number(cum.max).toLocaleString('en-GB')} ${cum.unit} maximum)` : '';
                    // Reaching the maximum is correct practice and is only noted; going PAST it is the
                    // deviation that is flagged (and reaches the debrief).
                    const pastCap = givenBefore + 1 > effectiveCap;
                    if (pastCap) {
                        addLogEntry(`${action.label}: MAXIMUM MODELLED DOSE ALREADY REACHED${totalText} — this dose adds NO further response.${cum ? ' ' + cum.message : ''}`, 'warning', true, { action: key, label: action.label, missing: ['within maximum cumulative dose'] });
                        dispatch({ type: 'SET_NOTIFICATION', payload: { msg: `${action.label} — MAX DOSE reached (no further effect)`, type: 'warning', id: Date.now() } });
                    } else {
                        addLogEntry(`${action.label}: maximum modelled dose reached${totalText}.${cum ? ' ' + cum.message : ' Further doses will add no further response.'}`, 'info');
                    }
                } else if (!drugEntry.sustained && drugEntry.onset > 15) {
                    addLogEntry(`${action.label}: onset ~${drugEntry.onset}s, peak ~${Math.round(drugEntry.peak / 60 * 10) / 10} min${drugEntry.offset > drugEntry.peak ? `, wears off by ~${Math.round(drugEntry.offset / 60)} min` : ''}.`, 'info');
                }
                if (volumeNote) {
                    // The facilitator is told WHY the bolus did or did not work, because that is the
                    // teaching point the sim was previously unable to make.
                    if (volumeNote.factor >= 1) addLogEntry(`${action.label}: this patient is FLUID RESPONSIVE (${volumeNote.source}) — expect a meaningful rise in blood pressure over the next few minutes.`, 'info');
                    else if (volumeNote.factor <= 0.35) addLogEntry(`${action.label}: this patient is NOT fluid responsive (${volumeNote.source}) — the pressure will barely move. Reassess: does this shock need a pressor, an inotrope, blood or the operating theatre?`, 'warning', true, { action: key, label: action.label, missing: ['fluid responsiveness'] });
                    else addLogEntry(`${action.label}: partial fluid responsiveness (${volumeNote.source}) — reassess after the bolus.`, 'info');
                    if (volumeNote.overload) {
                        // Fluid into a wet patient worsens gas exchange. Time-limited via the envelope.
                        const oedema = buildDrugEntry(key + 'Overload', action, cur.time, 1, {
                            effect: { SpO2: -5, RR: 3 },
                            pk: { onset: 60, peak: 600, offset: 3600, maxDoses: 3 }
                        });
                        if (oedema) dispatch({ type: 'ADD_ACTIVE_DRUG', payload: oedema });
                        addLogEntry(`${action.label} given to a fluid-overloaded patient — oxygenation is WORSENING. Consider stopping fluid, sitting them up, CPAP/NIV, GTN and diuresis.`, 'danger', true, { action: key, label: action.label, missing: ['fluid responsiveness'] });
                    }
                }
                // A declared REBOUND phase is pushed as a second, delayed entry (late
                // hypoglycaemia after insulin/dextrose being the archetype). pkFactor already
                // returns 0 for an entry whose startTime is in the future, so nothing else changes.
                if (action.rebound) {
                    const rb = buildDrugEntry(key + 'Rebound', action, cur.time + (Number(action.rebound.delay) || 0), 1,
                        { effect: action.rebound.effect, pk: action.rebound.pk || action.pk });
                    if (rb) {
                        dispatch({ type: 'ADD_ACTIVE_DRUG', payload: rb });
                        if (action.rebound.log) addLogEntry(action.rebound.log, 'info');
                    }
                }
            }
            // Put on by the team after set-up kit came off: it is theirs now (scenario.setupKit, setUpIntervention).
            if (action.type === 'continuous' && Array.isArray(scenario.setupKit) && scenario.setupKit.indexOf(key) !== -1) dispatch({ type: 'UPDATE_SCENARIO', payload: { ...scenario, setupKit: scenario.setupKit.filter(k => k !== key) } });
            if (action.type === 'continuous') { newActive.add(key); addLogEntry(logMsg, 'action'); } else { newCounts[key] = count; dispatch({ type: 'ADD_LOG', payload: { msg: logMsg, type: 'action', dose: key } }); }
            // WAVE 9 / ROOT FIX: a DELTA, not the whole set/counts object. Two interventions applied
            // in the same tick (two clicks in one batch, a batch helper, or the Firebase command
            // listener firing twice) used to lose everything but the last one, because both payloads
            // were built from the same pre-commit `stateRef.current`.
            if (action.type === 'continuous') dispatch({ type: 'UPDATE_INTERVENTION_STATE', payload: { add: [key], inc: [] } });
            else dispatch({ type: 'UPDATE_INTERVENTION_STATE', payload: { add: [], inc: [key] } });

            // A point-of-care test is taken, not given.
            const isPocCheck = SENSOR_DEFS.some(d => d.kind === 'poc' && d.key === key);
            dispatch({ type: 'SET_NOTIFICATION', payload: { msg: action.label + (isPocCheck ? " checked" : " Administered"), type: 'success', id: Date.now() } });

            // Keyword credit (OBJECTIVE_TRIGGERS) only for objectives with no authored components:
            // an authored objective is scored from its components or by the facilitator, so a keyword
            // in its wording ("...from anaphylaxis") can no longer tick it for the wrong drug.
            keywordObjectivesFor(scenario, key).forEach(obj => dispatch({ type: 'COMPLETE_OBJECTIVE', payload: obj }));

            // The definitive treatment stops the decline at once (deteriorationTreatmentFactor). The
            // visible improvement follows over two to three minutes, and only for a treatment that
            // acts quickly: an antibiotic or heparin stops the slide but does not lift the obs in
            // seconds. The gas is not moved (that is the facilitator's Better button).
            if (scenario.stabilisers && scenario.stabilisers.includes(key)) {
                announce = true;
                const quick = (action.effect && Object.keys(action.effect).length > 0) || ['Procedures', 'Airway', 'Breathing'].indexOf(action.category) !== -1;
                // A quick stabiliser with a slow onset of its own (hydrocortisone, insulin-dextrose,
                // a benzodiazepine) lifts the obs only once it acts: pk.onset seconds of sim time.
                const onset = action.pk ? Math.max(0, Number(action.pk.onset) || 0) : 0;
                fx(() => {
                    if (quick && onset > 60) {
                        addLogEntry(`${action.label}: the patient should start to improve once it acts (about ${Math.round(onset / 60)} min).`, 'success');
                        simTimeout(() => {
                            const now = stateRef.current;
                            if (!now || now.isFinished || RG.inArrest(now.rhythm)) return;
                            dispatch({ type: 'TRIGGER_IMPROVE', slow: true });
                            addLogEntry(`Patient condition IMPROVING (${action.label} acting)`, 'success');
                        }, onset, dose);
                        return;
                    }
                    if (RG.inArrest((stateRef.current || {}).rhythm)) { addLogEntry(`${action.label} given during the arrest: any effect shows after ROSC.`, 'info'); return; }
                    if (quick) dispatch({ type: 'TRIGGER_IMPROVE', slow: true });
                    addLogEntry(quick ? "Patient condition IMPROVING" : "Patient condition STABILISING: the decline has stopped", "success");
                });
            }
            // ---- E10: THE DEAD KEY. This test used to be `key === 'Adrenaline' && count >= 2`, and
            // there is NO intervention called 'Adrenaline' in INTERVENTIONS — the key is
            // 'AdrenalineIM' (or AdrenalineIV/AdrenalinePush/AdrenalineInfusion). Anaphylaxis
            // scenarios therefore NEVER improved, no matter how correctly they were treated.
            // It also only matched scenarios whose TITLE contained "Anaphylaxis", so an
            // anaphylaxis presenting as "Peanut reaction" was excluded.
            const ANAPHYLAXIS_ADRENALINE = ['AdrenalineIM', 'AdrenalineIV', 'AdrenalineIVSmall', 'AdrenalinePush', 'AdrenalineInfusion'];
            const looksAnaphylactic = isAnaphylaxisScenario(scenario);
            // 1 mg IV adrenaline in a patient WITH a pulse is an overdose (handled below), never an improvement:
            // RCUK 2021, IV adrenaline in anaphylaxis is for experienced specialists, in small titrated doses.
            // Not on the anaesthetic machines: there the event model decides the response (a second bolus or an infusion
            // ends the anaphylaxis), and "repeat IM adrenaline" is the emergency department's line, which appeared
            // after every small bolus even with no anaphylaxis running (manual sims review, 2 Jan 2027).
            const onAnaesMachine = !!(window.VENT_PROFILES && window.VENT_PROFILES.isAnaes && (stateRef.current || {}).vent && window.VENT_PROFILES.isAnaes(stateRef.current.vent.model));
            if (looksAnaphylactic && !onAnaesMachine && ANAPHYLAXIS_ADRENALINE.indexOf(key) !== -1 && !(key === 'AdrenalineIV' && !isArrest)) {
                // RCUK: improvement after the FIRST correct dose of IM adrenaline is the expected
                // clinical course, and the 5-minute repeat is the next step if it does not come.
                announce = true;
                fx(() => {
                    if (RG.inArrest((stateRef.current || {}).rhythm)) { addLogEntry(`${action.label} given during the arrest: any effect shows after ROSC.`, 'info'); return; }
                    dispatch({ type: 'TRIGGER_IMPROVE' });
                    addLogEntry(`${action.label} in anaphylaxis — patient condition IMPROVING. Reassess at 5 minutes and repeat IM adrenaline if the improvement is incomplete.`, 'success');
                });
                if (key === 'AdrenalineIM' && count === 1) addLogEntry('After initial treatment (RCUK 2021): mast cell tryptase, first sample as soon as feasible without delaying treatment, second 1-2 h (no later than 4 h) after onset. Observation: fast-track discharge after 2 h only if one dose worked within 5-10 min, symptoms fully resolved and the patient has auto-injectors and supervision; at least 6 h after resolution if 2 doses were needed; at least 12 h for more than 2 doses, severe asthma or respiratory compromise, or a previous biphasic reaction.', 'info');
                if (key === 'AdrenalineInfusion') addLogEntry('RCUK peripheral low-dose adrenaline infusion (refractory anaphylaxis): 1 mg in 100 ml 0.9% sodium chloride via a dedicated line, start at 0.5-1 ml/kg/h and titrate to response; continuous ECG and SpO2, BP at least every 5 min. Not on the same side as a BP cuff.', 'info');
            }
            // RCUK Emergency treatment of anaphylaxis (2021): steroids are not advised routinely;
            // antihistamines are third-line and have no role in A, B or C problems.
            if (looksAnaphylactic && (key === 'Hydrocortisone' || key === 'Dexamethasone' || key === 'Chlorphenamine')) {
                const adrenalineGiven = ANAPHYLAXIS_ADRENALINE.some(k => ((cur.interventionCounts || {})[k] || 0) > 0 || (cur.activeInterventions && cur.activeInterventions.has(k)));
                if (!adrenalineGiven) addLogEntry(`${action.label} given before any adrenaline in anaphylaxis. Adrenaline is the first-line treatment; ${key === 'Chlorphenamine' ? 'antihistamines' : 'steroids'} must never be given in preference to it (RCUK 2021).`, 'warning', true,
                    { action: 'AdrenalineIM', label: 'IM Adrenaline', missing: ['adrenaline before other drugs'] });
                addLogEntry(key === 'Chlorphenamine'
                    ? 'Antihistamines are third-line in anaphylaxis (RCUK 2021) and do not treat airway, breathing or circulation problems. After stabilisation, for skin symptoms, a non-sedating oral antihistamine (e.g. cetirizine) is preferred to chlorphenamine; IV chlorphenamine can cause hypotension if given rapidly.'
                    : 'Corticosteroids are no longer advised for the routine emergency treatment of anaphylaxis (RCUK 2021). Consider them only after initial resuscitation, for refractory reactions or ongoing asthma or shock, and never in preference to adrenaline or fluids.', 'info');
            }
            // --- PARALYSIS (roc vs sux genuinely differ) ---
            // Folded into the pk envelope. The blockade window is derived from the SAME
            // activeDrugs entry pushed above (onset = pk.onset, end = pk.offset or paralysis.duration),
            // so there is exactly one timer. SET_PARALYSIS is only used here as an immediate mirror for
            // the UI/sync before the next tick recomputes it from activeDrugs.
            if (action.paralysis || action.effect.paralysed) {
                const pz = action.paralysis || { onset: (action.pk && action.pk.onset) || 60, duration: ((action.pk && action.pk.offset) || 2760) - ((action.pk && action.pk.onset) || 60) };
                fx((now) => dispatch({ type: 'SET_PARALYSIS', payload: { active: true, agent: key, startTime: now.time, onset: pz.onset, duration: pz.duration } }));
                if (key === 'Sux') addLogEntry('Fasciculations observed after suxamethonium.', 'info');
                const ventilated = isVentilated(cur.activeInterventions);
                addLogEntry(`${action.label}: paralysis in ~${pz.onset}s, lasting ~${Math.round(pz.duration / 60)} min.${ventilated ? '' : ' Patient is NOT being ventilated — expect apnoea and desaturation.'}`, ventilated ? 'info' : 'warning', !ventilated);
            }
            // Sugammadex binds rocuronium (and vecuronium); it does nothing to suxamethonium.
            const suxOnly = action.effect.reverseParalysis && (cur.activeDrugs || []).some(d => d.paralytic && !d.reversed) && !(cur.activeDrugs || []).some(d => d.paralytic && !d.reversed && d.key !== 'Sux');
            if (suxOnly) addLogEntry(`${action.label}: NO EFFECT on suxamethonium. It reverses rocuronium only; the block wears off on its own. Keep ventilating.`, 'warning', true, { action: key, label: action.label, missing: ['a rocuronium block to reverse'] });
            const blockToReverse = (cur.activeDrugs || []).some(d => d.paralytic && !d.reversed && d.key !== 'Sux');
            if (action.effect.reverseParalysis && !suxOnly && !blockToReverse) addLogEntry(`${action.label}: no neuromuscular block to reverse. No effect.`, 'info');
            if (action.effect.reverseParalysis && !suxOnly && blockToReverse) {
                // REVERSAL IS NOT INSTANT. Sugammadex restores a train-of-four ratio > 0.9 in
                // roughly 1.5-3 min (longer for a deep block), and the whole teaching point is that
                // you keep ventilating while you wait. Previously the blockade vanished on the
                // administering tick, which taught the opposite.
                const rev = action.reversalOver || { onset: (action.pk && action.pk.onset) || 60, full: (action.pk && action.pk.peak) || 180 };
                const onsetS = Math.max(0, Number(rev.onset) || 0);
                const fullS = Math.max(onsetS + 1, Number(rev.full) || onsetS + 120);
                addLogEntry(`${action.label}: reversal is NOT instant — first twitches at ~${onsetS}s, full reversal by ~${Math.round(fullS / 60 * 10) / 10} min. KEEP VENTILATING until spontaneous effort is adequate.`, 'warning', true, { action: key, label: action.label, missing: ['continued ventilation during reversal'] });
                const finishReversal = () => {
                    const now = stateRef.current;
                    if (!now || now.isFinished) return;
                    dispatch({ type: 'REVERSE_PARALYSIS_DRUGS' });
                    dispatch({ type: 'SET_PARALYSIS', payload: { active: false } });
                    if (!isVentilated(now.activeInterventions)) {
                        dispatch({ type: 'UPDATE_VITALS', payload: { ...now.baseVitals, rr: Math.max(now.baseVitals.rr || 0, 10) } });
                    }
                    addLogEntry(`${action.label}: neuromuscular blockade now fully reversed — spontaneous ventilation returning.`, 'success');
                };
                // Partial reversal first (weak, inadequate effort), then full reversal. Both on the
                // sim clock, so a pause holds them and a newly loaded scenario cancels them.
                simTimeout(() => {
                    const now = stateRef.current;
                    if (!now || now.isFinished) return;
                    addLogEntry(`${action.label}: first twitches returning — respiratory effort is present but INADEQUATE. Continue to support ventilation.`, 'info');
                }, onsetS, dose);
                simTimeout(finishReversal, fullS, dose);
            }

            // --- B3: effect.cpr. Wave 3 owns the full CPR/cprInProgress/defib work; this is the safe,
            // non-overlapping part: an intervention that declares itself to be chest compressions sets
            // the flag, and removing it clears the flag (see REMOVE_INTERVENTION above for the drug
            // tail). That immediately activates the already-written arrest ETCO2 physiology, the CPR
            // waveform artefact and the ROSC bonus, all of which were dead code. Wave 3 should extend
            // this (compression quality, pauses, metronome) rather than re-adding the flag.
            if (action.effect.cpr === true && !cur.cprInProgress) {
                // C5 (Wave 3): route through the shared helper so the cycle timer resets, the
                // assessor gets the CPR indicator and the coaching line is consistent wherever
                // compressions are started from.
                toggleCPR(true, action.label || 'intervention');
            }

            // --- AIRWAY / RSI: clinically honest oxygenation instead of a jump to SpO2 99 ---
            // The facilitator keeps full control of the outcome: a successful RSI secures the airway
            // (RSI counts as ventilation), while FailedIntubation/CICO hand the airway back and let the
            // existing hypoxia model desaturate the paralysed patient. Nothing here is random.
            let rsiDesaturates = false;
            if (key === 'RSI') {
                const preoxKeys = ['Preoxygenation', 'ApnoeicOxygenation', 'Oxygen', 'HFNO', 'Bagging', 'NIV', 'CPAP'];
                const preoxed = preoxKeys.some(k => cur.activeInterventions.has(k));
                if (preoxed) {
                    addLogEntry('Apnoeic period begins — pre-oxygenated, so saturations are protected for now.', 'info');
                } else {
                    // No reservoir: desaturation starts immediately. The tick-level hypoxia model carries
                    // it on from here if the airway is not secured promptly.
                    rsiDesaturates = true;
                    // Flagged only: the permissive gating above has already recorded the missing
                    // pre-oxygenation as this RSI's one sequence deviation.
                    addLogEntry('Apnoeic period begins with NO pre-oxygenation — desaturating.', 'warning', true);
                }
                if (!cur.activeInterventions.has('ApnoeicOxygenation')) {
                    addLogEntry('No apnoeic oxygenation in place — safe apnoea time is shorter.', 'info');
                }
                addLogEntry('Confirm the tube: ETCO2 waveform, chest rise, bilateral air entry. Declare failed intubation early if the view is poor.', 'info');
            }
            if (key === 'TubeConfirm' && !cur.etco2Enabled) {
                dispatch({ type: 'TOGGLE_ETCO2' });
                addLogEntry('ETCO2 connected for tube confirmation.', 'action');
            }
            if (key === 'FailedIntubation' || key === 'CICO') {
                // The airway is NOT secured: stop treating RSI as ventilation so a paralysed patient
                // desaturates until the facilitator rescues with SGA, BVM or FONA.
                if (cur.activeInterventions.has('RSI')) dispatch({ type: 'REMOVE_INTERVENTION', payload: 'RSI' });
                addLogEntry(key === 'CICO' ? 'CICO: airway NOT secured. Oxygenate by any means, then front-of-neck access.' : 'Airway NOT secured after failed attempt. Oxygenate between attempts.', 'danger', true);
            }

            // =====================================================================================
            // PART 2A — 1 mg IV ADRENALINE IN A PERFUSING PATIENT: "yes, and model the consequence".
            // Never blocked. A prominent FLAGGED DEVIATION is raised, and the realistic consequence
            // (marked hypertension and tachycardia, occasionally arrhythmia) is simulated through
            // the pk envelope so it is time-limited and wears off, exactly like the real thing.
            // =====================================================================================
            if (key === 'AdrenalineIV' && !isArrest) {
                const childOd = scenario.ageRange === 'Paediatric' || ageBandOf(scenario) !== 'adult';
                addLogEntry(childOd
                    ? `⚠ ARREST-DOSE IV ADRENALINE (10 mcg/kg) GIVEN TO A CHILD WITH A PULSE (${RG.labelFor(cur.rhythm)}). This is a cardiac arrest dose; in anaphylaxis a child with a pulse needs IM adrenaline (10 mcg/kg, max 500 mcg) and IV adrenaline only from a specialist in small titrated doses. Expect a hypertensive, tachycardic response; watch for arrhythmia, pulmonary oedema and myocardial ischaemia.`
                    : `⚠ 1 mg IV ADRENALINE GIVEN TO A PATIENT WITH A PULSE (${RG.labelFor(cur.rhythm)}). This is a TEN-FOLD to TWENTY-FOLD overdose for a perfusing patient — the peri-arrest / anaphylaxis doses are 50-100 mcg IV (push-dose) or 500 mcg IM. Expect a hypertensive, tachycardic response; watch for arrhythmia, pulmonary oedema and myocardial ischaemia.`, 'danger', true, { action: key, label: action.label, missing: ['a pulseless rhythm (1 mg IV is an ARREST dose)'] });
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: '1mg IV adrenaline in a PERFUSING patient — flagged. Modelling the consequence.', type: 'danger', id: Date.now() } });
                // The consequence rides on its own entry so it is additive to the drug's normal
                // effect, independently capped, and fully gone within ~10 min.
                const overdose = buildDrugEntry('AdrenalineIVOverdose', action, cur.time, 1, {
                    effect: { HR: 35, BP: 55 },
                    pk: { onset: 15, peak: 75, plateau: 180, offset: 600, maxDoses: 3 }
                });
                if (overdose) dispatch({ type: 'ADD_ACTIVE_DRUG', payload: overdose });
                // Only a patient who is awake and old enough to say it (not a baby or young child, not GCS 12 or below)
                const canTalk = ageBandOf(scenario) !== 'infant' && ageBandOf(scenario) !== 'toddler' && !(Number(cur.vitals && cur.vitals.gcs) <= 12);
                if (canTalk) dispatch({ type: 'TRIGGER_SPEAK', payload: childOd ? 'My heart is going really fast and my chest hurts.' : 'My heart is pounding — my chest feels tight and my head is thumping.' });
            }

            // =====================================================================================
            // ADENOSINE: a SCRIPTED, TRANSIENT sequence, not a jump to HR 80.
            // Half-life is under 10 s. What the team must see is: flush → a few seconds of AV block
            // or sinus pause (the frightening bit) → either conversion to sinus at ~15 s or the SVT
            // simply carrying on, in which case you escalate 6 → 12 → 18 mg (RCUK). Everything is resolved
            // inside ~45 s, and nothing lingers (pk offset 40 s).
            // =====================================================================================
            if (action.avBlock && !isArrest) {
                const ab = action.avBlock;
                const doseNo = count;                    // RCUK: 6 mg, then 12 mg, then 18 mg
                // A child's dose is weight-based (RCUK 2025): 0.1-0.2 mg/kg, then 0.3 mg/kg (max
                // 12-18 mg); a neonate's 150 mcg/kg rising to 300 mcg/kg.
                const paedsDose = paediatricAdenosineDose(scenario, doseNo);
                const doseMg = doseNo === 1 ? 6 : (doseNo === 2 ? 12 : 18);
                const doseText = paedsDose || `${doseMg} mg`;
                addLogEntry(`Adenosine ${doseText} given as a RAPID push into a large proximal vein with an immediate saline flush. Warn the patient: flushing, chest tightness and a feeling of doom are expected and last seconds.`, 'action');
                dispatch({ type: 'TRIGGER_SPEAK', payload: 'Oh — that feels horrible. My chest is tight. I feel like something awful is happening.' });
                addLogEntry(`Transient AV block / sinus pause for ~${ab.pause || 8}s — run a rhythm strip NOW: this is the diagnostic window.`, 'warning');
                const chances = Array.isArray(ab.chanceByDose) ? ab.chanceByDose : [0.55, 0.75, 0.8];
                const chance = chances[Math.min(doseNo, chances.length) - 1];
                simTimeout(() => {
                    const now = stateRef.current;
                    if (!now || now.isFinished) return;
                    if (RG.inArrest(now.rhythm)) return;
                    applyDrugConversion(now, 'Adenosine', `Adenosine ${doseText}`, { chance });
                }, Math.max(1, Number(ab.convertAt) || 12), dose);
            }

            // Everything below changes the patient, so before START it waits for START (fx).
            // `now` is the state it runs on: `cur` while the clock runs, the state at START otherwise.
            fx((now) => {
                const isArrest = RG.inArrest(now.rhythm);
                const newVitals = { ...now.baseVitals };
                if (rsiDesaturates) newVitals.spO2 = clamp(newVitals.spO2 - 6, 0, 100);
                // All three changeRhythm modes are handled now. 'sync' and 'chance' were silently
                // ignored before Wave 3, which is why the Cardioversion intervention did nothing and
                // Adrenaline IV / Amiodarone changed no rhythm in any scenario.
                if (action.avBlock) {
                    // handled above as a timed sequence — do NOT convert on the administering tick.
                } else if (action.effect.changeRhythm === 'defib') {
                    applyShockOutcome(now, { energy: (now.defib && now.defib.energy) || undefined, sync: false, source: 'facilitator' });
                } else if (action.effect.changeRhythm === 'sync') {
                    applyCardioversion(now, { energy: (now.defib && now.defib.energy) || undefined, source: 'facilitator' });
                } else if (action.effect.changeRhythm === 'chance') {
                    // A drug cannot change the rhythm before it has reached the heart: the roll (and any
                    // shock bonus) happens at the drug's onset on the sim clock, and only if the rhythm
                    // it was given for is still the rhythm then.
                    const onsetS = drugEntry && Number(drugEntry.onset) > 0 ? Number(drugEntry.onset) : 0;
                    if (onsetS > 0) {
                        const givenIn = RG.canonical(now.rhythm);
                        simTimeout(() => {
                            const now = stateRef.current;
                            if (!now || now.isFinished || RG.canonical(now.rhythm) !== givenIn) return;
                            applyDrugConversion(now, key, action.label || key);
                        }, onsetS, dose);
                    } else applyDrugConversion(now, key, action.label || key);
                } else if (typeof action.effect.changeRhythm === 'string' && RG.isKnown(action.effect.changeRhythm)) {
                    // A scenario/intervention may name a specific target rhythm outright.
                    changeRhythm(action.effect.changeRhythm, 'intervention', { agent: action.label || key });
                }

                // ARREST PHYSIOLOGY. During a pulseless rhythm there is no cardiac output, so drugs cannot
                // drive HR/BP — and, critically, SpO2 must NOT imply perfusion that does not exist (BVM in
                // asystole used to display SpO2 25%). Previously HR/BP/RR were silently discarded while
                // SpO2/GCS were still applied; now the suppression is total and it is LOGGED.
                if (isArrest) {
                    const e = action.effect || {};
                    const suppressed = ['HR', 'BP', 'RR', 'SpO2'].filter(f => e[f] !== undefined && e[f] !== null);
                    if (suppressed.length) {
                        addLogEntry(`${action.label} given during arrest (${now.rhythm}) — ${suppressed.join('/')} unchanged: a pulseless patient has no perfusion to measure. ETCO2 is the marker to watch.`, 'warning');
                    }
                }
                // Any numeric field the pk envelope owns is deliberately NOT applied here — otherwise the
                // drug would land twice (once instantly, once through the envelope). `pkOwned` is what
                // preserves today's instant behaviour for everything WITHOUT a pk block.
                const pkOwned = (field) => !!(drugEntry && drugEntry.effect && drugEntry.effect[field] !== undefined);
                let paceCaptured = false;
                if (!isArrest) {
                    if (action.effect.HR) {
                        // 'reset' is retained for backwards compatibility with saved/custom interventions.
                        // Adenosine no longer uses it: an instant jump to HR 80 in one tick was exactly
                        // the behaviour that hid the pause-then-conversion teaching point (see the
                        // adenosine sequence below).
                        if (action.effect.HR === 'reset') newVitals.hr = 80;
                        else if (action.effect.HR === 'pace') {
                            // Pacing only captures if output exceeds threshold
                            const pacer = now.remotePacerState || { rate: 0, output: 0 };
                            if (pacer.output >= now.pacingThreshold && pacer.rate > 0) {
                                newVitals.hr = pacer.rate;
                                paceCaptured = true;
                                // Electrical capture without mechanical capture is worthless, and a
                                // rate number alone taught trainees not to feel for a pulse.
                                addLogEntry(`Pacing: ELECTRICAL capture at ${pacer.output}mA, rate ${pacer.rate}. Now CONFIRM MECHANICAL CAPTURE — feel a central pulse / check the SpO2 trace. Give analgesia and sedation: pacing hurts.`, 'success');
                            } else {
                                addLogEntry(`Pacing: no capture (output ${pacer.output}mA < threshold ${now.pacingThreshold}mA) — increase the output until every pacing spike is followed by a QRS AND a pulse.`, 'warning');
                            }
                        }
                        else if (!pkOwned('HR')) newVitals.hr = clampVital('hr', newVitals.hr + action.effect.HR);
                    }
                    // Perfusion only improves if the pacer actually captured.
                    if (key === 'Pacing' && !paceCaptured) { /* no haemodynamic benefit without capture */ }
                    else if (action.effect.BP && !pkOwned('BP')) {
                        newVitals.bpSys = clampVital('bpSys', newVitals.bpSys + action.effect.BP);
                        newVitals.bpDia = clampVital('bpDia', newVitals.bpDia + action.effect.BP * 0.6);
                    }
                    if (action.effect.RR) {
                        if (action.effect.RR === 'vent') { newVitals.rr = VENTILATOR_RATE; }
                        else if (typeof action.effect.RR === 'number' && !pkOwned('RR')) { newVitals.rr = clampVital('rr', newVitals.rr + action.effect.RR); }
                    }
                }
                // SpO2 is inside the arrest guard too: a pulse oximeter cannot read a saturation without
                // a pulse, so BVM in asystole must not display 25%.
                if (!isArrest && action.effect.SpO2 && !pkOwned('SpO2')) newVitals.spO2 = clampVital('spO2', newVitals.spO2 + action.effect.SpO2);

                if (action.effect.gcs) {
                    if (typeof action.effect.gcs === 'string') { if (action.effect.gcs === 'sedated') newVitals.gcs = 3; }
                    else if (!pkOwned('gcs')) { newVitals.gcs = clampVital('gcs', newVitals.gcs + action.effect.gcs); }
                }

                // --- GROUP B: BM / Temp / pH were authored on 12 interventions and read by NOTHING, so
                // Dextrose could not change the glucose reading, Warming/Cooling could not change the
                // temperature and SodiumBicarb's pH was dropped on the floor. They are now first-class
                // modelled vitals. Anything with a pk block ramps through the envelope; anything without
                // one still lands instantly, which keeps the schema backwards compatible.
                if (action.effect.BM !== undefined && action.effect.BM !== null && !pkOwned('BM')) newVitals.bm = clampVital('bm', newVitals.bm + Number(action.effect.BM));
                if (action.effect.Temp !== undefined && action.effect.Temp !== null && !pkOwned('Temp')) newVitals.temp = clampVital('temp', newVitals.temp + Number(action.effect.Temp));
                if (action.effect.pH !== undefined && action.effect.pH !== null && !pkOwned('pH')) newVitals.ph = clampVital('ph', (Number.isFinite(newVitals.ph) ? newVitals.ph : 7.4) + Number(action.effect.pH));

                const updatedScenario = { ...now.scenario }; let updateNeeded = false;
                // A new object, never an edit: chestXray is shared with the scenario library, so editing it in
                // place would start the next run of this scenario with the lung already re-expanded. The
                // report and image can be on the scenario or in its generated investigations, so clear both.
                if (key === 'Needle' || key === 'FingerThoracostomy') {
                    const inv = updatedScenario.investigations || {};
                    const ptx = (c) => !!(c && /pneumothorax/i.test(String(c.findings || '')) && !/\bno (evidence of )?pneumothorax/i.test(String(c.findings || '')));
                    if (ptx(updatedScenario.chestXray) || ptx(inv.chestXray)) {
                        const clear = { findings: 'Lung re-expanded after decompression.', image: null, findingId: null };
                        updatedScenario.chestXray = { ...(updatedScenario.chestXray || {}), ...clear };
                        if (inv.chestXray) updatedScenario.investigations = { ...inv, chestXray: { ...inv.chestXray, ...clear } };
                        // A pneumothorax the facilitator chose is decompressed the same way, and is
                        // then no longer "their" result (data/investigations.js setResult).
                        if (updatedScenario.invChanged && updatedScenario.invChanged['X-ray']) {
                            updatedScenario.invChanged = Object.assign({}, updatedScenario.invChanged);
                            updatedScenario.invDefaults = Object.assign({}, updatedScenario.invDefaults || {});
                            delete updatedScenario.invChanged['X-ray'];
                            delete updatedScenario.invDefaults['X-ray'];
                        }
                        updateNeeded = true;
                    }
                }
                if (updateNeeded) dispatch({ type: 'UPDATE_SCENARIO', payload: updatedScenario });
                // Decompressing the chest fixes the ventilator's injected tension pneumothorax.
                if (['Needle', 'FingerThoracostomy', 'SeldingerDrain', 'SurgicalDrain'].indexOf(key) !== -1 && now.vent && (now.vent.probs || []).indexOf('ptx') !== -1) {
                    dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: now.vent.probs.filter(id => id !== 'ptx') } });
                    addLogEntry('Ventilator problem fixed: tension pneumothorax decompressed.', 'system');
                }
                // Bronchoscopy clears the ventilator's injected mucus plug.
                if (key === 'Bronchoscopy' && now.vent && (now.vent.probs || []).indexOf('plug') !== -1) {
                    dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: now.vent.probs.filter(id => id !== 'plug') } });
                    addLogEntry('Ventilator problem fixed: mucus plug cleared by bronchoscopy.', 'system');
                }
                // Pulling the tube back corrects the ventilator's injected endobronchial tube.
                if (key === 'TubeWithdraw' && now.vent && (now.vent.probs || []).indexOf('endo') !== -1) {
                    dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: now.vent.probs.filter(id => id !== 'endo') } });
                    addLogEntry('Ventilator problem fixed: endobronchial tube pulled back.', 'system');
                }
                // An anaesthetic event (the machine panel's one-press events) ends when its first-line
                // treatment is given: dantrolene for malignant hyperthermia, a relaxant when it has worn off,
                // and so on (data/ventprofiles.js ANAES_TREAT).
                if (now.vent && window.VENT_PROFILES && window.VENT_PROFILES.ANAES_TREAT) {
                    const VPT = window.VENT_PROFILES;
                    // Anaphylaxis is not over after one small bolus (QRH 3-1: "repeat as necessary ... consider starting
                    // an adrenaline infusion after three boluses"): it ends with the second bolus or an infusion
                    // (full check, 2 Jan 2027; the number is the simulator's own).
                    // Boluses are counted from the start of THIS event (manual sims review, 2 Jan 2027: a bolus given earlier
                    // in the run, for hypotension say, made the first bolus of a later anaphylaxis end it).
                    const anAll = Number((stateRef.current.interventionCounts || {}).AdrenalineIVSmall || 0) + Number((stateRef.current.interventionCounts || {}).AdrenalinePush || 0);
                    const anBoluses = anAll - Math.min(anAll, Number(anaphBaseRef.current) || 0);
                    const ended = (now.vent.probs || []).filter(id => id === 'anaph'
                        ? (key === 'AdrenalineInfusion' || ((VPT.ANAES_TREAT.anaph || []).indexOf(key) !== -1 && anBoluses >= 2))
                        : (VPT.ANAES_TREAT[id] || []).indexOf(key) !== -1);
                    if (!ended.length && key !== 'AdrenalineInfusion' && (now.vent.probs || []).indexOf('anaph') !== -1 && (VPT.ANAES_TREAT.anaph || []).indexOf(key) !== -1) addLogEntry('Anaphylaxis: partial response to the first adrenaline bolus. Repeat; consider an infusion.', 'system');
                    if (ended.length) {
                        dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: now.vent.probs.filter(id => ended.indexOf(id) === -1) } });
                        const nameOf = (id) => VPT.ANAES_LABEL[id] || (VPT.PROBLEMS.filter(x => x.id === id)[0] || {}).label || id;
                        addLogEntry('Anaesthetic event ended by treatment: ' + ended.map(nameOf).join(', ') + '.', 'system');
                    }
                }
                // A scenario that started on the face mask with no tube in (lung.run = 2): once the airway is
                // secured (intubation, front-of-neck access, a supraglottic airway) the circuit follows it.
                if ((key === 'RSI' || key === 'FONA' || key === 'i-gel') && now.vent && now.vent.airway === 'mask'
                    && now.scenario && now.scenario.ventSim && now.scenario.ventSim.airway === 'none' && Number((now.scenario.ventSim.lung || {}).run) === 2) {
                    dispatch({ type: 'SET_VENT_CONFIG', payload: { airway: null } });
                    addLogEntry('Ventilator airway: now follows the airway just placed.', 'system');
                }
                // Dantrolene in a malignant hyperthermia crisis (CO2 production raised on the ventilator's
                // lungs): CO2 production returns to normal, so the ETCO2 falls over the next few minutes.
                if (key === 'Dantrolene' && now.vent && now.vent.lung && Number(now.vent.lung.m) > 100) {
                    dispatch({ type: 'SET_VENT_CONFIG', payload: { lung: { m: null } } });
                    addLogEntry('Ventilator lungs: CO2 production back to normal after dantrolene.', 'system');
                }
                // WAVE 9 / ROOT FIX (same class): send only the fields this intervention actually
                // CHANGED. The payload is merged onto the LIVE baseVitals by the reducer, so a whole
                // snapshot-derived object here meant two instant-effect interventions in one tick
                // overwrote each other's vitals. A field-level diff composes instead.
                const vitalsDelta = {};
                Object.keys(newVitals).forEach(f => { if (newVitals[f] !== now.baseVitals[f]) vitalsDelta[f] = newVitals[f]; });
                // Still dispatched unconditionally (an empty delta simply recomposes the displayed
                // vitals from the live base + the drug envelope, exactly as before).
                dispatch({ type: 'UPDATE_VITALS', payload: vitalsDelta });
                if (action.type === 'continuous' && REVERSIBLE_INSTANT.indexOf(key) !== -1) {
                    const deltas = {};
                    Object.keys(vitalsDelta).forEach(f => {
                        const d = Number(vitalsDelta[f]) - Number(now.baseVitals[f]);
                        if (Number.isFinite(d) && d !== 0) deltas[f] = d;
                    });
                    // `held`: vitals already typed by hand BEFORE this intervention went on (its effect
                    // overrode them, so removal may take it off); a value typed afterwards is left alone.
                    const held = {};
                    Object.keys(deltas).forEach(f => { if (now.manualHold && now.manualHold[f]) held[f] = true; });
                    instantDeltasRef.current[key] = { runId: now.runId, arrest: isArrest, deltas, held };
                }
            });
            if (!defer) return;
            // Held until START, in order. Said so once, when it would have changed the patient
            // (attaching a monitor or recording IV access has nothing to wait for).
            const e0 = action.effect || {};
            const acts = announce || !!drugEntry || rsiDesaturates || Object.keys(e0).some(k => k !== 'cpr' && e0[k] !== undefined && e0[k] !== null && e0[k] !== 0 && e0[k] !== false);
            deferUntilStart(key, acts ? (action.label || key) : null, (now) => heldEffects.forEach(fn => fn(now)));
            if (acts) addLogEntry(`${action.label} recorded before START: the patient is not live yet, so it starts acting when START is pressed.`, 'info');
        };

        const applyInterventionRef = useRef(applyIntervention);
        useEffect(() => { applyInterventionRef.current = applyIntervention; }, [applyIntervention]);

        useEffect(() => {
            const db = window.db; 
            if (!db || !sessionID || isMonitorMode) return; 
            
            const cmdRef = db.ref(`sessions/${sessionID}/command`);
            // The command slot is never emptied, so what it holds when this listener attaches is the
            // LAST press from before (a reload, a resumed session): note it and do not act on it again.
            // (It used to be replayed on every reload of the controller: a cuff cycle started, or
            // auto NIBP flipped, by a press made before the reload.) After that, any command that
            // differs from the last one is new. Not "has a later time": two patient screens whose
            // clocks disagree would have the slower one's presses ignored.
            let primed = false;
            const handleCmd = (snap) => {
                const val = snap.val();
                if (!primed) { primed = true; lastCmdRef.current = val && val.ts !== undefined ? val.ts : null; return; }
                if (val && typeof val.type === 'string' && val.ts !== lastCmdRef.current) {
                    lastCmdRef.current = val.ts;
                    if (val.type === 'START_NIBP') dispatch({ type: 'START_NIBP' });
                    if (val.type === 'STOP_NIBP') dispatch({ type: 'STOP_NIBP' });
                    if (val.type === 'TOGGLE_NIBP_MODE') dispatch({ type: 'TOGGLE_NIBP_MODE' });
                    // The room monitor's own buttons send an intervention key. It comes from a screen that
                    // joined with only the session code, so anything that is not a known key is ignored
                    // (it used to be written into the event log and shown on every screen, whatever it was).
                    if (val.type === 'TRIGGER_ACTION') {
                        const k = val.payload;
                        const known = typeof k === 'string' && (k === 'ToggleETCO2' || Object.prototype.hasOwnProperty.call(INTERVENTIONS, k));
                        if (known && applyInterventionRef.current) applyInterventionRef.current(k);
                    }
                }
            };
            const handleCommandReadError = (error) => {
                console.error('Firebase command listener failed:', error);
                dispatch({
                    type: 'SET_SYNC_STATUS',
                    payload: { state: 'error', message: `Live-session command read failed: ${error.message || 'unknown error'}` }
                });
            };
            cmdRef.on('value', handleCmd, handleCommandReadError);
            return () => cmdRef.off('value', handleCmd);
        }, [isMonitorMode, sessionID]);

        // Facilitator obs changes are logged in words, with the value before and after, because
        // the debrief's obs graph lists them as "what changed". BP is one entry (120/75 → 90/52).
        const OBS_LABELS = { hr: 'HR', spO2: 'SpO2', rr: 'RR', temp: 'Temp', bm: 'Glucose', etco2: 'ETCO2', gcs: 'GCS', ph: 'pH', k: 'K+', pupils: 'Pupils', bpSys: 'BP systolic', bpDia: 'BP diastolic' };
        const obsText = (key, v) => {
            const n = Number(v);
            if (!Number.isFinite(n)) return String(v);
            return (key === 'ph') ? n.toFixed(2) : (key === 'temp' || key === 'bm' || key === 'etco2' || key === 'k') ? n.toFixed(1) : String(Math.round(n));
        };
        const describeObs = (targets, from) => {
            const parts = [];
            const t = { ...targets };
            if (t.bpSys !== undefined && t.bpDia !== undefined) {
                parts.push(`BP ${obsText('bpSys', from.bpSys)}/${obsText('bpDia', from.bpDia)} \u2192 ${obsText('bpSys', t.bpSys)}/${obsText('bpDia', t.bpDia)}`);
                delete t.bpSys; delete t.bpDia;
            }
            Object.keys(t).forEach(k => parts.push(`${OBS_LABELS[k] || k} ${obsText(k, from[k])} \u2192 ${obsText(k, t[k])}`));
            return parts.join(', ');
        };
        const fmtDuration = (s) => s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`;
        // AN RR TYPED WITH A VENTILATOR IN THE ROOM. The ventilator measures the rate the patient
        // breathes, and while it breathes for the patient the monitor shows that measured rate. A typed
        // RR used to stop at the monitor (held there), so the ventilator and the monitor disagreed. Now,
        // when the patient breathes for themselves, it also becomes the patient's own rate on the
        // ventilator (the Spontaneous rate lung adjustment), and the monitor hands RR back to the
        // ventilator once the ventilator measures about that rate (or after 30 s of ventilating, when a
        // mandatory rate above it wins). A sedated or paralysed patient has no own rate: the typed RR
        // just holds, as before ("Release to ventilator" hands it back).
        const rrHandoffRef = useRef(null);
        const ventOwnRate = (cur, rr) => {
            const VE = window.VENT_ENGINE, VP = window.VENT_PROFILES;
            const n = Number(rr);
            if (!VE || !VP || !Number.isFinite(n) || cur.ventLink === false) return null;
            const d = VP.LUNG_ADJ.e;
            if (n < d.min || n > d.max) return null;
            // A ventilator taken away stays in the mirror for a minute: it is not the patient's any more.
            // (A ventilator on the patient screens closes with the panel; a separate tablet stays.)
            const recent = Object.values(cur.ventMirror || {}).some(m => m && !m.embedded && Number(m.ts) > Date.now() - 25000);
            if (!VE.driverFor(cur) && !(cur.ventPanelOpen && Object.keys(cur.ventMirror || {}).length) && !recent) return null;
            const cfg = VE.configFor(cur);
            if (cfg.breathing === false || VP.lungFor(cfg).sedated) return null;
            return Math.round(n);
        };
        const manualUpdateVitals = (targets) => {
            const cur = stateRef.current;
            const from = { ...cur.vitals };
            Object.keys(targets).forEach(key => dispatch({ type: 'MANUAL_VITAL_UPDATE', payload: { key, value: targets[key] } }));
            addLogEntry(`Obs changed: ${describeObs(targets, from)}`, 'manual');
            const own = targets.rr !== undefined ? ventOwnRate(cur, targets.rr) : null;
            if (own !== null) {
                dispatch({ type: 'SET_VENT_CONFIG', payload: { lung: { e: own } } });
                rrHandoffRef.current = { value: own, at: Date.now() };
                addLogEntry(`Ventilator: the patient now breathes at ${own}/min. The monitor's RR follows the ventilator again once it measures it.`, 'system');
            } else if (targets.rr !== undefined) rrHandoffRef.current = null;
        };
        useEffect(() => {
            const h = rrHandoffRef.current;
            if (isMonitorMode || !h) return;
            const cur = stateRef.current;
            if (!(cur.manualHold && cur.manualHold.rr)) { rrHandoffRef.current = null; return; }
            const d = window.VENT_ENGINE && window.VENT_ENGINE.driverFor(cur);
            if (!d || !d.phys) return;
            if (!h.driving) h.driving = Date.now();
            if (Math.abs(Number(d.phys.rr) - h.value) <= 2 || Date.now() - Math.max(h.at, h.driving) > 30000) {
                rrHandoffRef.current = null;
                dispatch({ type: 'RELEASE_MANUAL_HOLD', payload: ['rr'] });
            }
        }, [isMonitorMode, state.ventMirror]);
        // THE ANAESTHETIC MONITOR'S GAS (data/anaes.js). The controller is the only place the gas
        // moves: every 2 s it steps the facilitator-set model, or copies a linked anaesthetic
        // machine's readings, and the result reaches the patient screens in the sync payload. It runs
        // whether or not the scenario clock does, so pre-oxygenation can be practised before START.
        const anaesOn = !!(state.anaes && state.anaes.on);
        useEffect(() => {
            if (isMonitorMode || !anaesOn) return;
            let last = Date.now();
            const tick = () => {
                const cur = stateRef.current, now = Date.now();
                const dt = Math.min(30, (now - last) / 1000); last = now;
                const w = Number(cur.scenario?.wetflag?.weight);
                dispatch({ type: 'ANAES_TICK', payload: { dt, now, rr: Number(cur.vitals?.rr) || 0,
                    weight: Number.isFinite(w) && w > 0 ? w : 70, age: cur.scenario?.patientAge ?? 40 } });
            };
            tick();
            const id = setInterval(tick, 2000);
            return () => clearInterval(id);
        }, [isMonitorMode, anaesOn]);
        const manualUpdateVital = (key, value) => manualUpdateVitals({ [key]: value });
        
        // =====================================================================================
        // THE SINGLE CHOKE POINT FOR EVERY RHYTHM TRANSITION.
        // Before Wave 3 the rhythm could change from FIVE places (manual grid, ARREST menu, ROSC
        // menu, shock outcome, nextCycle) with three of them logging nothing, and UPDATE_RHYTHM
        // itself logging nothing at all. Nothing may dispatch UPDATE_RHYTHM directly any more.
        //
        // `cause` is a short machine-ish token ('defibrillation', 'manual selection', 'arrest',
        // 'ROSC', 'drug', 'cardioversion', 'deterioration', 'rhythm check', 'refibrillation').
        // `meta` carries the clinical detail the assessor needs: energy, synchronised, drug label.
        //
        // B4 LEAK BARRIER: the announcement is written to state.rhythmEvent / state.lastConversion,
        // which are ASSESSOR-LOCAL and deliberately excluded from the Firebase payload. It is NOT
        // written to `notification`, because `notification` is synced and rendered on the student
        // monitor — announcing "VF → Sinus (defibrillation)" there would hand the team the answer.
        // =====================================================================================
        const conversionSeqRef = useRef(0);
        const changeRhythm = (next, cause = 'unspecified', meta = {}) => {
            const cur = stateRef.current;
            const from = RG.canonical(cur.rhythm);
            const to = RG.canonical(next);
            if (!RG.isKnown(next)) {
                addLogEntry(`Rhythm "${next}" is not in the rhythm registry — showing ${RG.labelFor(to)} instead. This is a content bug, please report it.`, 'warning', true);
            }

            // Human-readable detail: energy + synchronisation for shocks, agent for drugs.
            const bits = [];
            if (cause) bits.push(cause);
            if (Number.isFinite(Number(meta.energy))) bits.push(`${Math.round(Number(meta.energy))}J`);
            if (meta.sync === true) bits.push('synchronised');
            if (meta.sync === false && meta.energy) bits.push('unsynchronised');
            if (meta.agent) bits.push(meta.agent);
            if (meta.note) bits.push(meta.note);
            const detail = bits.join(', ');

            conversionSeqRef.current += 1;
            const eventId = `${Date.now()}-${conversionSeqRef.current}`;

            // One consistent, assessor-readable line for EVERY transition, converted or not.
            if (from === to) {
                addLogEntry(`Rhythm: ${RG.labelFor(from)} unchanged (${detail || cause})`, 'info');
            } else {
                addLogEntry(`Rhythm: ${RG.labelFor(from)} \u2192 ${RG.labelFor(to)} (${detail || cause})`, 'action', false);
            }

            // A queued "next shock converts to" belongs to the rhythm it was set in (manual sims review, 2 Jan 2027:
            // two reviewers got an unplanned ROSC from a queue left over from earlier). When the facilitator changes
            // the rhythm by hand, starts an arrest or gives ROSC, the queue is cleared. Shocks, drugs and the
            // simulator's own changes leave it alone (a shock that uses the queue clears it itself).
            if (cur.queuedRhythm && from !== to && !/defibrillation|cardioversion|rhythm check|drug|intervention/i.test(String(cause))) {
                dispatch({ type: 'SET_QUEUED_RHYTHM', payload: null });
                addLogEntry(`"Next shock converts to ${RG.labelFor(cur.queuedRhythm)}" cleared: the rhythm was changed.`, 'info');
            }
            dispatch({ type: 'UPDATE_RHYTHM', payload: to, cause, detail, eventId });
            return to;
        };

        // Cosmetic: auto-expire the assessor toast so it behaves like the existing notification toast.
        useEffect(() => {
            if (!coreState.rhythmEvent) return;
            const id = setTimeout(() => dispatchCore({ type: 'CLEAR_RHYTHM_EVENT', currentState: stateRef.current }), 6000);
            return () => clearTimeout(id);
        }, [coreState.rhythmEvent && coreState.rhythmEvent.id]);

        // A flash is a momentary cue. 'red' after Worse or an arrest used to stay set, and the
        // monitor's .flash-red animates for as long as it is set (and reads it as SHOCK DELIVERED),
        // so the room pulsed red indefinitely. Whatever set it, it clears itself after 1.5 s, unless
        // it has changed or a new scenario has loaded meanwhile.
        useEffect(() => {
            if (isMonitorMode || !state.flash) return;
            const f = state.flash, run = state.runId;
            const id = setTimeout(() => {
                const now = stateRef.current;
                if (now && now.flash === f && now.runId === run) dispatch({ type: 'SET_FLASH', payload: null });
            }, 1500);
            return () => clearTimeout(id);
        }, [state.flash, isMonitorMode]);

        const arrestVitals = (base) => ({ ...base, hr: 0, bpSys: 0, bpDia: 0, spO2: 0, rr: 0, gcs: 3, pupils: 'Dilated', etco2: 1.5 });
        // The vitals an arrest / ROSC write owns outright. Writing them releases the
        // facilitator's manual hold, because the transition itself establishes a new baseline.
        const RESET_HOLD_KEYS = ['hr', 'bpSys', 'bpDia', 'spO2', 'rr', 'gcs', 'pupils', 'etco2'];

        const triggerArrest = (type = 'VF', cause = 'arrest') => {
            const cur = stateRef.current;
            dispatch({ type: 'STOP_TREND' });
            dispatch({ type: 'UPDATE_VITALS', payload: arrestVitals(cur.baseVitals), releaseManual: RESET_HOLD_KEYS });
            changeRhythm(type, cause);
            addLogEntry(`CARDIAC ARREST - ${RG.labelFor(type)}`, 'manual', true);
            dispatch({ type: 'SET_FLASH', payload: 'red' });
        };

        const triggerROSC = (rhythm = 'Sinus Rhythm', cause = 'ROSC', meta = {}) => {
            const cur = stateRef.current;
            // ---- WAVE 5 / ITEM 7: ROSC IS NEVER A SILENT NO-OP -----------------------------------
            // "Return of spontaneous circulation" only means something if there was no spontaneous
            // circulation to start with. Clicking a ROSC rhythm when the patient already has an
            // organised rhythm with output used to overwrite the obs with post-ROSC values (GCS 8,
            // SpO2 94, a rhythm-band HR) on a patient who was never pulseless — and when the chosen
            // rhythm equalled the current one it produced no visible change at all, so the
            // facilitator could not tell whether the click had registered.
            // Permissive philosophy: nothing is blocked. The rhythm change is still performed, the
            // post-arrest obs are NOT forced onto a patient who never arrested, and the reason is
            // both logged and shown as a toast.
            if (!RG.isPulseless(cur.rhythm)) {
                const target0 = RG.canonical(rhythm);
                const same = target0 === RG.canonical(cur.rhythm);
                addLogEntry(
                    same
                        ? `ROSC selected (${RG.labelFor(target0)}) but the patient is not in a pulseless rhythm and is already in ${RG.labelFor(target0)} \u2014 nothing to restore, so the obs were left exactly as they are. Use ARREST first, or the rhythm grid / vitals tiles to change anything.`
                        : `ROSC selected (${RG.labelFor(target0)}) but the patient is not in a pulseless rhythm (currently ${RG.labelFor(cur.rhythm)}) \u2014 treated as a plain rhythm change. Post-arrest obs were NOT applied, because there was no arrest to recover from.`,
                    'warning', true);
                dispatch({ type: 'SET_NOTIFICATION', payload: {
                    msg: same ? `Already in ${RG.labelFor(target0)} \u2014 no change made` : `Not in arrest \u2014 rhythm changed to ${RG.labelFor(target0)} only`,
                    type: 'warning', id: Date.now() } });
                if (!same) changeRhythm(target0, `${cause} (patient not in arrest \u2014 rhythm change only)`, meta);
                return;
            }
            const age = cur.scenario?.patientAge ?? 40;
            const base = (window.getBaseVitals ? window.getBaseVitals(age) : { hr: 80, rr: 16, bpSys: 110, bpDia: 70 });
            const newEtco2 = Math.round((5.0 + (Math.random() * 1.5)) * 10) / 10;
            // ROSC is no longer always exactly Sinus Rhythm. Honour the rhythm we were given,
            // and let the registry supply its rate band so a ROSC into AF is not shown at 80/min.
            const target = RG.canonical(rhythm);
            const band = hrBandFor(target, age);
            const hr = band ? getRandomInt(band[0], band[1]) : base.hr;
            const roscOwn = roscOwnVitals(cur.scenario);
            dispatch({ type: 'STOP_TREND' });
            dispatch({ type: 'UPDATE_VITALS', payload: { ...cur.baseVitals, hr, bpSys: base.bpSys, bpDia: base.bpDia, spO2: 94, rr: base.rr, gcs: 8, pupils: 3, etco2: newEtco2, ...roscOwn }, releaseManual: RESET_HOLD_KEYS });
            changeRhythm(target, cause, meta);
            if (cur.scenario) {
                const updatedScenario = { ...cur.scenario, deterioration: { ...(cur.scenario.deterioration || {}), active: false } };
                dispatch({ type: 'UPDATE_SCENARIO', payload: updatedScenario });
            }
            addLogEntry(`ROSC achieved (${RG.labelFor(target)}). Post-ROSC care: 12-lead, targeted oxygenation, treat the cause.`, 'success', true);
            dispatch({ type: 'SET_FLASH', payload: 'green' });
        };
        // THE SIMULATION ENGINE: DEFIBRILLATION AND PACING (data/engine-defib.js).
        const {
            analyseRhythm, applyCardioversion, applyDrugConversion, applyShockOutcome, defibWeight,
            deliverShock, drugOnBoard, goToDefibStep, initCharge, recommendedShockEnergy, refibTimerRef,
            setDefibEnergy, setDefibMode, setQueuedRhythm, shockPolicy, stepsRunning, toggleCPR,
            toggleDefibSync
        } = window.__EngineDefib.useDefib({
            RESET_HOLD_KEYS, addLogEntry, arrestVitals, changeRhythm, clearSimTimer, deferUntilStart, dispatch, isMonitorMode,
            notStarted, simTimeout, state, stateRef, triggerArrest, triggerROSC
        });

        // The three blood gases. Each is worked out from the patient as they are at the moment the
        // sample is taken (buildGas), so a gas released later still shows the values it was taken at.
        const GAS_TYPES = ['VBG', 'ABG', 'CBG'];
        const buildGas = (type, opts = {}) => {
            const cur = stateRef.current;
            if (!(cur.scenario && window.calculateDynamicVbg)) return null;
            // window.liveVbg (data/generators.js) does exactly that, then reports the
            // patient's own modelled pH and K+ in the gas (they are not shown as obs). The ABG
            // is derived from the same gas (window.liveAbg).
            // Pass the structured object — monitor.js will detect and render the printout,
            // with what the analyser prints at the top: the sample type, when it was run, and
            // the inspired oxygen (the ventilator's setting when one is breathing for the
            // patient; room air when no oxygen is on; otherwise not entered).
            const vd = window.VENT_ENGINE && window.VENT_ENGINE.driverFor ? window.VENT_ENGINE.driverFor(cur) : null;
            const ventO2 = vd ? (Number(vd.phys && vd.phys.fio2) || (Number(vd.o2) > 0 ? Number(vd.o2) / 100 : null)) : null;
            const OXYGEN = ['Oxygen', 'HFNO', 'Venturi', 'NasalO2', 'Preoxygenation', 'ApnoeicOxygenation', 'Bagging', 'NIV', 'CPAP', 'RSI', 'i-gel'];
            const onOxygen = OXYGEN.some(k => cur.activeInterventions && cur.activeInterventions.has && cur.activeInterventions.has(k));
            const sid = String((cur.scenario && (cur.scenario.id || cur.scenario.title || cur.scenario.patientName)) || 'SIM');
            let h = 0; for (let i = 0; i < sid.length; i++) h = (h * 31 + sid.charCodeAt(i)) % 9000;
            const fio2 = ventO2 ? Math.min(1, Math.max(0.21, ventO2)) : (onOxygen ? null : 0.21);
            // The ABG's pO2 needs an FiO2 even when none is printed: on oxygen without a
            // ventilator, take about 0.6 (a high-flow mask; NIV, CPAP and a bag are similar).
            // opts.normal (the controller's Normal button): a normal gas for this patient, with
            // the live oxygenation but none of the scenario's derangement.
            const normal = !!(opts && opts.normal);
            const gScen = normal ? Object.assign({}, cur.scenario, { vbg: window.generateVbg ? window.generateVbg('normal') : null }) : cur.scenario;
            const gVitals = normal ? Object.assign({}, cur.vitals, { ph: 7.4, k: 4.2, bm: cur.scenario.quickSim ? cur.vitals.bm : null }) : cur.vitals;
            const gAi = normal ? new Set() : cur.activeInterventions;
            // CBG (capillary): window.liveCbg, arterialised values (see data/generators.js).
            const dynamic = type === 'ABG'
                ? window.liveAbg(gScen, gVitals, gAi, normal ? 0 : cur.time, fio2 || (onOxygen ? 0.6 : 0.21))
                : type === 'CBG'
                    ? window.liveCbg(gScen, gVitals, gAi, normal ? 0 : cur.time, fio2 || (onOxygen ? 0.6 : 0.21))
                    : window.liveVbg(gScen, gVitals, gAi, normal ? 0 : cur.time);
            return { __vbg: true, ...dynamic, sample: type === 'ABG' ? 'Arterial' : type === 'CBG' ? 'Capillary' : 'Venous', takenAt: Date.now(),
                temp: 37.0,   // run at 37 °C, as an ED gas is unless the patient's temperature is entered
                fio2,
                patientId: 'SIM-' + String(1000 + h) };
        };

        // `opts.image` is an image key from data/investigations.js; `opts.hideReport` shows the image
        // without its written report (the team interprets it). With no custom text, the monitor
        // shows the scenario's own result and its image.
        const revealInvestigation = (type, customText = null, opts = {}) => {
            dispatch({ type: 'SET_LOADING_INVESTIGATION', payload: type });
            setTimeout(() => {
                const cur = stateRef.current;
                let finalCustomText = customText;

                // VBG: if no manual override supplied, derive from current state
                // The AUTHORED VBG is authoritative for the baseline. It used to be bypassed
                // whenever scenario.vbg was null (113/254 scenarios, because enrichScenario wrote
                // the resolved default block to scenario.investigations.vbg but left the top-level
                // scenario.vbg null), so generateVbg('normal') supplied its VENOUS default of
                // pO2 5.0 over an authored arterial pO2 of 12.
                // PRECEDENCE, deliberately: authored scenario.vbg  >  enriched
                // scenario.investigations.vbg  >  generateVbg('normal'). calculateDynamicVbg then
                // applies TIME/TREATMENT DELTAS on top of that baseline; every key it does not
                // model (pO2, Na, Ca) is carried through from the authored block untouched.
                if (GAS_TYPES.indexOf(type) !== -1 && !customText) {
                    const g = buildGas(type, opts);
                    if (g) finalCustomText = g;
                }

                dispatch({ type: 'REVEAL_INVESTIGATION', payload: type });
                dispatch({ type: 'TRIGGER_POPUP', payload: { type, customText: finalCustomText, image: (opts && opts.image) || null, hideReport: !!(opts && opts.hideReport), normal: !!(opts && opts.normal) } });
                addLogEntry(`${type === 'CBG' ? 'Capillary gas' : type} Result Available`, 'success');
            }, 100);
        };
        const clearInvestigation = () => { dispatch({ type: 'CLEAR_POPUP' }); };

        // TIMED GAS RESULTS (Jake, 10 Dec 2026: "make it show up on the monitor after 2 minutes, but
        // let me make it appear immediately if I click again"). A gas the facilitator sends is
        // worked out now, from the patient as they are when the sample is taken, and reaches the
        // patient screens when the analyser would have finished: GAS_DELAY_KEY in this browser's
        // storage, 120 s unless the facilitator chose otherwise (0 = at once). Pressing the same gas
        // again while it is waiting releases it at once. The wait is on the wall clock, not the
        // scenario clock, so a gas still arrives while the scenario is paused or before START.
        const GAS_DELAY_KEY = 'emsim_gas_delay_s';
        const GAS_NAMES = { VBG: 'Venous gas', ABG: 'Arterial gas', CBG: 'Capillary gas' };
        const gasDelaySeconds = () => {
            try { const v = Number(localStorage.getItem(GAS_DELAY_KEY)); if (localStorage.getItem(GAS_DELAY_KEY) !== null && Number.isFinite(v) && v >= 0) return v; } catch (e) {}
            return 120;
        };
        const setGasDelaySeconds = (s) => { try { localStorage.setItem(GAS_DELAY_KEY, String(Math.max(0, Number(s) || 0))); } catch (e) {} };
        const gasTimersRef = useRef({});
        const releaseGas = (type) => {
            const t = gasTimersRef.current[type];
            delete gasTimersRef.current[type];
            dispatch({ type: 'SET_PENDING_GAS', payload: { type, due: null } });
            if (!t) return false;
            clearTimeout(t.timer);
            revealInvestigation(type, t.result, t.opts);
            return true;
        };
        // Returns 'released' (it was waiting and is now shown), 'waiting' or 'sent' (no delay).
        const holdGas = (type, result, opts, due) => {
            gasTimersRef.current[type] = { timer: setTimeout(() => releaseGas(type), Math.max(0, due - Date.now())), result, opts, due, runId: stateRef.current.runId };
            dispatch({ type: 'SET_PENDING_GAS', payload: { type, due } });
        };
        const requestGas = (type, customText = null, opts = {}) => {
            if (gasTimersRef.current[type]) {
                releaseGas(type);
                addLogEntry(`${GAS_NAMES[type] || type} result released to the monitor early (facilitator)`, 'system');
                return 'released';
            }
            const result = customText || buildGas(type, opts);
            const delay = gasDelaySeconds();
            if (!(delay > 0) || isMonitorMode) { revealInvestigation(type, result, opts); return 'sent'; }
            const due = Date.now() + delay * 1000;
            holdGas(type, result, opts, due);
            const mins = delay % 60 === 0 ? `${delay / 60} min` : `${delay} s`;
            addLogEntry(`${GAS_NAMES[type] || type} sample sent; the result reaches the monitor in ${mins} (press it again to show it now)`, 'system');
            return 'waiting';
        };
        const isGasWaiting = (type) => !!gasTimersRef.current[type];
        const cancelGases = () => {
            Object.keys(gasTimersRef.current).forEach(k => clearTimeout(gasTimersRef.current[k].timer));
            gasTimersRef.current = {};
            dispatch({ type: 'SET_PENDING_GAS', payload: { all: true } });
        };
        // A new scenario (or a re-run) drops any gas still waiting from the last one. (A resumed run's
        // own gases are kept: restoreExtras.)
        useEffect(() => { if (Object.keys(gasTimersRef.current).some(k => gasTimersRef.current[k].runId !== state.runId)) cancelGases(); }, [state.runId]);
        // A reload loses the timers, so nothing can be left showing as waiting until Resume restores it.
        useEffect(() => { dispatch({ type: 'SET_PENDING_GAS', payload: { all: true } }); return () => { Object.keys(gasTimersRef.current).forEach(k => clearTimeout(gasTimersRef.current[k].timer)); }; }, []);
        // 2-minute ALS cycle. Wired to a real button on the assessor's defib panel in Wave 3
        // (it previously existed but nothing could reach it).
        // How many adrenaline boluses had been given when the anaphylaxis event began (see applyIntervention).
        const anaphBaseRef = useRef(0);
        const anaphOn = !!(state.vent && (state.vent.probs || []).indexOf('anaph') !== -1);
        useEffect(() => {
            if (!anaphOn) return;
            const c = stateRef.current.interventionCounts || {};
            anaphBaseRef.current = Number(c.AdrenalineIVSmall || 0) + Number(c.AdrenalinePush || 0);
        }, [anaphOn, state.runId]);
        const nextCycle = () => {
            const cur = stateRef.current;
            dispatch({ type: 'FAST_FORWARD', payload: 120 });
            dispatch({ type: 'RESET_CYCLE_TIMER' });
            addLogEntry('Rhythm check at 2 minutes (+2:00 fast forward)', 'system');
            if (cur.queuedRhythm) {
                const q = RG.canonical(cur.queuedRhythm);
                dispatch({ type: 'SET_QUEUED_RHYTHM', payload: null });
                if (RG.isPulseless(q)) {
                    dispatch({ type: 'UPDATE_VITALS', payload: arrestVitals(cur.baseVitals) });
                    changeRhythm(q, 'rhythm check (facilitator override)');
                } else {
                    triggerROSC(q, 'rhythm check (facilitator override)');
                }
                return;
            }
            // A custom sequence decides the rhythm itself.
            if (!stepsRunning(cur)) nonShockableRhythmCheck(cur);
        };

        // PEA and asystole have no shock to convert them: ROSC comes from good CPR, adrenaline and
        // treating the cause, and it is found at a RHYTHM CHECK.
        //   'model': a chance at each check — small on its own, better with CPR running, and much
        //            better with adrenaline on board (given in the last few minutes).
        //   'auto':  deterministic — ROSC at the SECOND rhythm check after adrenaline, provided
        //            compressions are running. Without adrenaline it does not happen.
        //   fixed shock numbers and 'never': the facilitator decides (ROSC button / override).
        // RCUK PLS: a child's arrest dose is 10 micrograms/kg (max 1 mg); NLS: a newborn's 20 micrograms/kg.
        const adrenalineDueText = (cur) => {
            const sc = (cur && cur.scenario) || {};
            const band = ageBandOf(sc);
            const child = sc.ageRange === 'Paediatric' || sc.ageRange === 'Neonate' || band !== 'adult';
            if (!child) return 'Adrenaline 1 mg';
            const w = Number(sc.wetflag && sc.wetflag.weight);
            const newborn = sc.ageRange === 'Neonate' || /neonat|newborn/i.test(sc.title || '');
            const per = newborn ? 20 : 10;
            const mcg = Number.isFinite(w) && w > 0 ? Math.min(Math.round(w * per), 1000) : null;
            return `Adrenaline ${per} micrograms/kg${newborn ? '' : ' (max 1 mg)'}${mcg ? ` = ${mcg} micrograms` : ''}`;
        };
        const nonShockableRhythmCheck = (cur) => {
            const rid = RG.canonical(cur.rhythm);
            if (!RG.isPulseless(rid) || RG.isShockable(rid)) return;
            const pol = shockPolicy(cur);
            const adrenaline = drugOnBoard(cur, 'AdrenalineIV');
            if (pol === 'auto') {
                if (!adrenaline) {
                    addLogEntry(`Rhythm check: still ${RG.labelFor(rid)}. ${adrenalineDueText(cur)} is due as soon as possible in a non-shockable rhythm.`, 'warning');
                    return;
                }
                const checks = ((cur.defib && cur.defib.adrChecks) || 0) + 1;
                dispatch({ type: 'SET_DEFIB_STATE', payload: { adrChecks: checks } });
                if (checks >= 2 && cur.cprInProgress) {
                    triggerROSC(rid === 'PEA' ? 'Sinus Tachycardia' : 'Sinus Bradycardia', 'rhythm check', { agent: 'adrenaline and CPR' });
                } else {
                    addLogEntry(`Rhythm check: still ${RG.labelFor(rid)}${cur.cprInProgress ? '' : ' — and compressions are not running'}. Continue CPR, repeat adrenaline every 3-5 minutes, treat reversible causes.`, 'info');
                }
                return;
            }
            if (pol !== 'model') return;
            let chance = 0.03 + (cur.cprInProgress ? 0.04 : 0) + (adrenaline ? 0.14 : 0);
            if (rid === 'PEA') chance *= 1.5;
            if (rid === 'Asystole') chance *= 0.5;
            if (Math.random() < chance) {
                triggerROSC(rid === 'PEA' ? 'Sinus Tachycardia' : 'Sinus Bradycardia', 'rhythm check', { agent: adrenaline ? 'adrenaline and CPR' : 'CPR' });
            } else {
                addLogEntry(`Rhythm check: still ${RG.labelFor(rid)}.${adrenaline ? '' : ' Adrenaline improves the chance of ROSC at the next check.'}`, 'info');
            }
        };
        // `clip` ('voice/phrase') names a recorded clip from the voice library (data/voices.js); the screen
        // that plays it falls back to the device's built-in voice if it has no such clip.
        const speak = (text, clip = null) => { dispatch({ type: 'TRIGGER_SPEAK', payload: text, clip }); addLogEntry(`Patient: "${text}"`, 'manual'); }; 
        const playSound = (type) => { dispatch({ type: 'TRIGGER_SOUND', payload: type }); addLogEntry(`Sound: ${type}`, 'manual'); };
        const startTrend = (targets, durationSecs) => {
            const from = { ...stateRef.current.vitals };
            dispatch({ type: 'START_TREND', payload: { targets, duration: durationSecs } });
            addLogEntry(`Obs trend started: ${describeObs(targets, from)} over ${fmtDuration(durationSecs)}`, 'manual');
        };
        // Firebase may never have loaded (offline tablet, blocked CDN). Without this guard the student
        // monitor throws on every NIBP/action press instead of falling back to acting locally.
        const sendCommand = (payload) => {
            if (!isMonitorMode || !sessionID || !window.db) return false;
            const safe = sanitizeForRealtimeDatabase({ ...payload, ts: Date.now() });
            if (!safe.value || safe.dropped.length) {
                const message = `Invalid monitor command was not sent: ${safe.dropped.join(', ') || 'unknown field'}`;
                console.error(message);
                dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'error', message } });
                return false;
            }
            try {
                window.db.ref(`sessions/${sessionID}/command`).set(safe.value).then(() => {
                    dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'connected', message: null, lastWriteAt: Date.now() } });
                }).catch(e => {
                    console.error('Command send failed:', e);
                    dispatch({
                        type: 'SET_SYNC_STATUS',
                        payload: { state: 'error', message: `Live-session command write failed: ${e.message || 'unknown error'}` }
                    });
                });
                return true;
            } catch (e) {
                console.error('Command send failed:', e);
                dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'error', message: `Live-session command write failed: ${e.message || 'unknown error'}` } });
                return false;
            }
        };
        const triggerNIBP = () => { if (!sendCommand({ type: 'START_NIBP' })) dispatch({ type: 'START_NIBP' }); };
        const stopNIBP = () => { if (!sendCommand({ type: 'STOP_NIBP' })) dispatch({ type: 'STOP_NIBP' }); };
        const toggleNIBPMode = () => { if (!sendCommand({ type: 'TOGGLE_NIBP_MODE' })) dispatch({ type: 'TOGGLE_NIBP_MODE' }); };
        const triggerAction = (action) => { if (!sendCommand({ type: 'TRIGGER_ACTION', payload: action })) applyIntervention(action); };
        
        // If the context is (re-)suspended when the cuff starts, play once it has resumed rather
        // than dropping the sound (resume() is asynchronous).
        const playInflationSound = () => { const ctx0 = audioCtxRef.current; if (!ctx0) return; if (ctx0.state !== 'running') { resumeAudio().then(() => { if (ctx0.state === 'running' && stateRef.current.nibp.inflating) playInflationTone(ctx0); }); return; } playInflationTone(ctx0); };
        const playInflationTone = (ctx) => { { const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(60, ctx.currentTime); osc.frequency.linearRampToValueAtTime(50, ctx.currentTime + 5); const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 150; osc.connect(filter); filter.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(0.3, ctx.currentTime); gain.gain.linearRampToValueAtTime(0.3, ctx.currentTime + 4.5); gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 5); osc.start(); osc.stop(ctx.currentTime + 5); } };
        
        const playMedicalSound = (type) => {
            if (!audioCtxRef.current) return; const ctx = audioCtxRef.current; if (audioBlocked(ctx)) resumeAudio(); const t = ctx.currentTime;

            // Volume check from the controller: the critical alarm tone, twice.
            if (type === 'VolumeTest') {
                [0, 0.35].forEach(d => { const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.frequency.value = 880; osc.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(0.3, t + d); gain.gain.exponentialRampToValueAtTime(0.001, t + d + 0.3); osc.start(t + d); osc.stop(t + d + 0.3); });
                return;
            }
            if (type === 'charge') {
                const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.type = 'sine'; osc.frequency.setValueAtTime(400, t); osc.frequency.exponentialRampToValueAtTime(1200, t + 2.0);
                osc.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.3, t + 0.1); gain.gain.setValueAtTime(0.3, t + 1.8); gain.gain.linearRampToValueAtTime(0, t + 2.0);
                osc.start(t); osc.stop(t + 2.0);
            }
            else if (type === 'shock') {
                const osc = ctx.createOscillator(); const gain = ctx.createGain(); const filter = ctx.createBiquadFilter(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(100, t); osc.frequency.exponentialRampToValueAtTime(50, t + 0.2);
                filter.type = 'lowpass'; filter.frequency.setValueAtTime(3000, t); filter.frequency.exponentialRampToValueAtTime(100, t + 0.2);
                osc.connect(filter); filter.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(1.0, t); gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
                osc.start(t); osc.stop(t + 0.2);
            }
            else if (type === 'Wheeze') { const osc = ctx.createOscillator(); const gain = ctx.createGain(); const lfo = ctx.createOscillator(); const lfoGain = ctx.createGain(); osc.type = 'triangle'; osc.frequency.value = 400; lfo.frequency.value = 0.4; lfoGain.gain.value = 150; lfo.connect(lfoGain); lfoGain.connect(osc.frequency); osc.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.1, t + 1); gain.gain.linearRampToValueAtTime(0, t + 3); osc.start(t); lfo.start(t); osc.stop(t+3); lfo.stop(t+3); }
            else if (type === 'Stridor') { const osc1 = ctx.createOscillator(); const osc2 = ctx.createOscillator(); const gain = ctx.createGain(); osc1.frequency.value = 600; osc2.frequency.value = 620; osc1.type = 'sawtooth'; osc2.type = 'sawtooth'; osc1.connect(gain); osc2.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.1, t + 0.5); gain.gain.linearRampToValueAtTime(0, t + 2); osc1.start(t); osc2.start(t); osc1.stop(t+2); osc2.stop(t+2); }
            else if (type === 'Vomit') { const bufferSize = ctx.sampleRate * 2; const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate); const data = buffer.getChannelData(0); for (let i = 0; i < bufferSize; i++) { data[i] = Math.random() * 2 - 1; } const bufferSource = ctx.createBufferSource(); bufferSource.buffer = buffer; const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 300; const gain = ctx.createGain(); bufferSource.connect(filter); filter.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.3, t + 0.2); gain.gain.exponentialRampToValueAtTime(0.01, t + 1.5); bufferSource.start(t); bufferSource.stop(t+1.5); }
            else if (type === 'Snoring') { const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.type = 'sawtooth'; osc.frequency.value = 40; osc.connect(gain); gain.connect(soundOut(ctx)); gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.2, t + 0.5); gain.gain.linearRampToValueAtTime(0, t + 1.5); osc.start(t); osc.stop(t+1.5); }
        };
        
        // Loop synthesis split out from the toggle so the STUDENT MONITOR can start/stop the same
        // continuous wheeze/stridor purely from the synced `activeLoops` map (it previously never
        // reached students at all, because activeLoops was not in the payload).
        const startAudioLoop = (type) => {
            const ctx = audioCtxRef.current;
            if (!ctx || loopNodesRef.current[type]) return;
            if (audioBlocked(ctx)) resumeAudio();
            try {
                const osc = ctx.createOscillator(); const gain = ctx.createGain(); const lfo = ctx.createOscillator(); const lfoGain = ctx.createGain();
                if (type === 'Wheeze') { osc.type = 'triangle'; osc.frequency.value = 400; lfo.frequency.value = 0.25; lfoGain.gain.value = 200; }
                else if (type === 'Stridor') { osc.type = 'sawtooth'; osc.frequency.value = 600; lfo.frequency.value = 0.3; lfoGain.gain.value = 100; }
                else { osc.type = 'triangle'; osc.frequency.value = 400; lfo.frequency.value = 0.25; lfoGain.gain.value = 150; }
                lfo.connect(lfoGain); lfoGain.connect(osc.frequency); osc.connect(gain); gain.connect(soundOut(ctx));
                const now = ctx.currentTime; gain.gain.setValueAtTime(0, now); gain.gain.value = 0.05;
                osc.start(); lfo.start();
                loopNodesRef.current[type] = { stop: () => { try { gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5); } catch (e) {} setTimeout(() => { try { osc.stop(); lfo.stop(); } catch (e) {} }, 500); } };
            } catch (e) { console.warn('Audio loop failed to start', e); }
        };
        const stopAudioLoop = (type) => {
            if (!loopNodesRef.current[type]) return;
            loopNodesRef.current[type].stop();
            delete loopNodesRef.current[type];
        };

        const toggleAudioLoop = (type) => {
            // WAVE 5 / ITEM 7 (same class of defect as the ROSC no-op): with no audio context yet
            // — the "Tap to Enable Sound" gesture not having happened — this returned silently, so the
            // button looked broken. Say why instead.
            // Only when switching ON a sound that would play on this device: turning a sound off, or
            // switching one on that plays on the monitor, needs no audio here.
            const playsHere = stateRef.current && !stateRef.current.isMuted && isAudioRouted(stateRef.current);
            const isOn = !!(stateRef.current && stateRef.current.activeLoops && stateRef.current.activeLoops[type]);
            if (!audioCtxRef.current && playsHere && !isOn) {
                addLogEntry(`Continuous sound "${type}" was not started: audio has not been enabled on this device yet. Tap the sound prompt on the monitor (or any control on this page) first.`, 'warning');
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: 'Audio not enabled yet — tap to enable sound first', type: 'warning', id: Date.now() } });
                return;
            }
            // On/off follows the synced list, not what happens to be playing on this device: with sound
            // sent to the monitor (or muted) nothing plays here, so the old check could never switch a
            // sound off. The reconciling effect below starts and stops the actual sound on each device.
            const loops = (stateRef.current && stateRef.current.activeLoops) || {};
            if (loops[type]) {
                const newLoops = {...loops}; delete newLoops[type];
                dispatch({type: 'UPDATE_AUDIO_LOOPS', payload: newLoops});
                addLogEntry(`Audio Loop Stopped: ${type}`, 'manual');
            } else {
                dispatch({type: 'UPDATE_AUDIO_LOOPS', payload: {...loops, [type]: true}});
                addLogEntry(`Audio Loop Started: ${type}`, 'manual');
            }
        };

        // Reconcile the locally-playing loops with the synced state. Runs on both devices, so the
        // facilitator's mute and audio routing apply to continuous sounds as well.
        useEffect(() => {
            const current = state;
            const wanted = (current.isMuted || !isAudioRouted(current)) ? {} : (current.activeLoops || {});
            Object.keys(loopNodesRef.current).forEach(type => { if (!wanted[type]) stopAudioLoop(type); });
            Object.keys(wanted).forEach(type => { if (wanted[type] && !loopNodesRef.current[type]) startAudioLoop(type); });
        }, [state.activeLoops, state.isMuted, state.audioOutput, isMonitorMode, audioCtxState, soundScreen]);

        // --- GROUP C: the AUTO / MANUAL deterioration toggle -------------------------------------
        // C3 is the critical requirement: "if switching from one to the other the obs should remain
        // the same at the point of switching." That is guaranteed structurally rather than by fixing
        // up numbers here — deterioration INTEGRATES into baseVitals, so the mode flag only gates
        // whether the integration runs. No vital is recomputed, re-snapshotted or reset by either
        // direction of the switch, so the displayed obs at second N are identical either way.
        const describeDeterioration = () => {
            const cur = stateRef.current;
            const det = cur.scenario && cur.scenario.deterioration ? cur.scenario.deterioration : null;
            const type = det ? normaliseDeteriorationType(det.type) : null;
            const rate = det ? Number(det.rate) : 0;
            return { type, rate: Number.isFinite(rate) ? rate : 0, declared: !!(det && det.active !== false && type && rate > 0) };
        };
        const setDeteriorationMode = (mode) => {
            const next = mode === 'auto' ? 'auto' : 'manual';
            const cur = stateRef.current;
            if (cur.deteriorationMode === next) return;
            const d = describeDeterioration();
            dispatch({ type: 'SET_DETERIORATION_MODE', payload: next });
            if (next === 'auto') {
                addLogEntry(d.declared
                    ? `Deterioration mode: AUTO — resuming ${d.type} decline at rate ${d.rate} FROM THE CURRENT OBS (HR ${cur.vitals.hr}, BP ${cur.vitals.bpSys}, SpO2 ${cur.vitals.spO2}%, RR ${cur.vitals.rr}, GCS ${cur.vitals.gcs}).`
                    : 'Deterioration mode: AUTO — but this scenario declares no deterioration type/rate, so nothing will change on its own.', 'system');
            } else {
                addLogEntry(`Deterioration mode: MANUAL — autonomous change stopped at HR ${cur.vitals.hr}, BP ${cur.vitals.bpSys}, SpO2 ${cur.vitals.spO2}%, RR ${cur.vitals.rr}, GCS ${cur.vitals.gcs}. Obs unchanged; full manual control.`, 'system');
            }
            dispatch({ type: 'SET_NOTIFICATION', payload: { msg: next === 'auto' ? 'AUTO: scenario deterioration active' : 'MANUAL: obs only change when you change them', type: 'info', id: Date.now() } });
        };
        const toggleDeteriorationMode = () => setDeteriorationMode(stateRef.current.deteriorationMode === 'auto' ? 'manual' : 'auto');

        // What the facilitator needs to see — which drugs are live, the phase they are in and how
        // long is left, so "why are the obs still moving?" always has a visible answer.
        // ---- WAVE 5 / ITEM 10: A LONG-ONSET DRUG MUST LOOK LIKE IT IS WORKING ------------------
        // IV paracetamol is correctly modelled (onset ~900 s, peak ~90 min, Temp -0.5), and correct
        // pharmacology means NOTHING moves inside a 4-minute sim segment. That is right and must not
        // be falsified — but the facilitator had no way to tell "working as intended, 12 minutes to
        // go" from "did nothing". The panel row now carries the countdown to onset, the countdown to
        // peak, and a plain-English summary of the effect that is coming.
        const EFFECT_WORDS = {
            HR: (v) => `HR ${v > 0 ? '+' : ''}${v}`,
            BP: (v) => `BP ${v > 0 ? '+' : ''}${v} mmHg`,
            RR: (v) => `RR ${v > 0 ? '+' : ''}${v}`,
            SpO2: (v) => `SpO2 ${v > 0 ? '+' : ''}${v}%`,
            gcs: (v) => `GCS ${v > 0 ? '+' : ''}${v}`,
            BM: (v) => `glucose ${v > 0 ? '+' : ''}${v} mmol/L`,
            Temp: (v) => `${v < 0 ? '\u2212' : '+'}${Math.abs(v)} \u00b0C`,
            pH: (v) => `pH ${v > 0 ? '+' : ''}${v}`,
            K: (v) => `K+ ${v > 0 ? '+' : ''}${v} mmol/L`,
            ETCO2: (v) => `ETCO2 ${v > 0 ? '+' : ''}${v} kPa`
        };
        const describeDrugEffect = (d) => {
            const bits = [];
            const defn = (window.INTERVENTIONS || {})[d.key] || {};
            if (defn.antipyretic) bits.push('antipyretic');
            Object.keys(d.effect || {}).forEach(f => {
                const fn = EFFECT_WORDS[f];
                if (fn) bits.push(fn(d.effect[f]));
            });
            (d.drives || []).forEach(dr => {
                const per = Number(dr.ratePerHour);
                if (!Number.isFinite(per) || !per) return;
                const unit = dr.vital === 'temp' ? '\u00b0C/h' : dr.vital === 'bm' ? 'mmol/L/h' : '/h';
                bits.push(`${dr.vital === 'temp' ? 'temperature' : dr.vital} ${per > 0 ? '+' : '\u2212'}${Math.abs(per)} ${unit}${dr.target !== null && dr.target !== undefined ? ` towards ${dr.target}` : ''}`);
            });
            if (d.paralytic) bits.push('neuromuscular blockade');
            // ITEM 10: an agent whose modelled action is clinical rather than haemodynamic (the
            // anticonvulsants) must still say something, or its row looks broken.
            if (!bits.length) bits.push('clinical effect only \u2014 no modelled change to the obs');
            return bits.join(', ');
        };

        const getActiveDrugStatus = () => {
            const cur = stateRef.current;
            const t = cur.time;
            const rows = (cur.activeDrugs || []).map(d => {
                const factor = pkFactor(d, t);
                const remaining = pkRemaining(d, t);
                const el = t - d.startTime;
                // Live drive telemetry: current value, rate, target and an honest ETA, so a slow but
                // correct 2 degC/h of cooling is visibly in progress even between two 0.1 degC display
                // steps. `baseVitals` is the unrounded physiology, which is why sub-display-step
                // movement is real here and never lost (ITEM 9).
                const drives = (d.drives || []).map(dr => {
                    const nowVal = cur.baseVitals ? cur.baseVitals[dr.vital] : undefined;
                    const perHour = Number(dr.ratePerHour);
                    let etaSeconds = null;
                    if (Number.isFinite(nowVal) && Number.isFinite(perHour) && perHour !== 0 && dr.target !== null && dr.target !== undefined) {
                        const gap = dr.target - nowVal;
                        if ((gap > 0) === (perHour > 0) && Math.abs(gap) > 0.001) etaSeconds = Math.round(Math.abs(gap / perHour) * 3600);
                        else etaSeconds = 0;
                    }
                    return { vital: dr.vital, ratePerHour: perHour, target: dr.target, current: Number.isFinite(nowVal) ? Math.round(nowVal * 100) / 100 : null, etaSeconds, active: el >= d.onset };
                });
                return {
                    key: d.key, label: d.label, phase: pkPhase(d, t),
                    intensity: Math.round(Math.min(1, factor) * 100),
                    remaining, elapsed: el, sustained: !!d.sustained,
                    stopped: d.sustained && d.stopTime >= 0, paralytic: !!d.paralytic, reversed: !!d.reversed,
                    effect: d.effect || {},
                    // ITEM 10: countdowns and the plain-English expectation.
                    onsetIn: Math.max(0, d.onset - el),
                    peakIn: Math.max(0, d.peak - el),
                    onsetSeconds: d.onset, peakSeconds: d.peak,
                    expected: describeDrugEffect(d),
                    drives,
                    route: d.route || null
                };
            }).filter(r => r.phase !== 'gone');
            // Collapse repeat doses of the same drug into one row showing the dose count.
            const merged = {};
            rows.forEach(r => {
                const m = merged[r.key];
                if (!m) { merged[r.key] = { ...r, doses: 1 }; return; }
                m.doses += 1;
                m.intensity = Math.min(100, m.intensity + r.intensity);
                if (r.remaining === null || (m.remaining !== null && r.remaining > m.remaining)) m.remaining = r.remaining;
                // Show the phase of the most recent dose, which is what is actually changing the obs.
                if (r.elapsed < m.elapsed) { m.phase = r.phase; m.elapsed = r.elapsed; m.onsetIn = r.onsetIn; m.peakIn = r.peakIn; }
            });
            return Object.values(merged);
        };

        const start = () => {
            resumeAudio(true);
            // State the mode explicitly at scenario start so an untouched toggle is never a surprise.
            const d = describeDeterioration();
            const mode = stateRef.current.deteriorationMode;
            // After a pause this is a resume: the mode was stated at the first START and is not repeated
            // (manual sims review, 2 Jan 2027; the log reducer writes "Simulation Resumed").
            const resumed = (stateRef.current.log || []).some(l => l && l.msg === 'Simulation Started');
            if (!resumed) addLogEntry(mode === 'auto' && d.declared
                ? `Deterioration mode: AUTO (scenario declares ${d.type}, rate ${d.rate}) — the patient will deteriorate on their own unless treated. Switch to MANUAL for full manual control.`
                : 'Deterioration mode: MANUAL — the obs will only change when you change them, or when a drug/trend you start changes them.', 'system');
            dispatch({ type: 'START_SIM' });
            // The patient goes live now: whatever was given before START starts acting from this
            // moment (pk drugs because state.time starts moving; instant effects and shocks here).
            // Only ever queued while not started, so a resume after a pause finds the queue empty.
            const pending = pendingEffectsRef.current;
            pendingEffectsRef.current = [];
            if (pending.length) {
                const labels = pending.map(p => p.label).filter((l, i, a) => l && a.indexOf(l) === i);
                if (labels.length) addLogEntry(`Given before START, acting from now: ${labels.join(', ')}.`, 'system');
                pending.forEach(p => { try { p.fn(stateRef.current); } catch (e) { console.error(`Deferred effect of ${p.key} failed:`, e); } });
            }
        };
        const pause = () => { dispatch({ type: 'PAUSE_SIM' }); };
        const stop = () => { cancelGases(); dispatch({ type: 'STOP_SIM' }); };
        const reset = () => { cancelGases(); clearSimTimers(); refibTimerRef.current = null; dispatch({ type: 'CLEAR_SESSION' }); };
        // The controller has no scenario loaded (a fresh start, a reload before Resume, or after
        // Finish): take the last patient off the session so every patient screen goes back to
        // WAITING FOR CONTROLLER instead of showing a stale or default patient. The diff base is
        // dropped too, so the next scenario is sent whole. Controller only; never with a scenario.
        const clearLivePatient = () => {
            const db = window.db;
            if (isMonitorMode || !db || !sessionID || stateRef.current.scenario) return;
            lastPayloadRef.current = {};
            db.ref(`sessions/${sessionID}/live`).remove().catch(e => console.error('Could not clear the live patient:', e));
        };
        // iPads and iPhones put web audio in the "ambient" category, which the Silent Mode switch (or
        // Control Centre's silent bell) mutes even though the context is running. Asking for the
        // "playback" category, as a media player does, lets it sound (Safari 16.4 and later). Older
        // Safari switches category when an <audio> element plays, so a moment of silence is played
        // inside the same gesture. Neither changes anything on other browsers.
        const silentAudioRef = useRef(null);
        const unmuteIos = () => {
            try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
            if (navigator.audioSession) return;
            const isIos = /iP(ad|hone|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
            if (!isIos) return;
            try {
                if (!silentAudioRef.current) {
                    // 0.1 s of 8 kHz 8-bit mono silence as a WAV
                    const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
                    const str = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
                    str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true);
                    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
                    v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
                    let bin = ''; b.forEach(x => { bin += String.fromCharCode(x); });
                    const el = document.createElement('audio');
                    el.setAttribute('playsinline', ''); el.setAttribute('x-webkit-airplay', 'deny'); el.preload = 'auto';
                    el.src = 'data:audio/wav;base64,' + btoa(bin);
                    silentAudioRef.current = el;
                }
                const pr = silentAudioRef.current.play();
                if (pr && pr.catch) pr.catch(() => {});
            } catch (e) {}
        };
        // Called from the monitor's "Tap to Enable Sound" overlay, i.e. inside a real user gesture:
        // resume properly (awaiting the promise) and prime with a silent buffer for iOS.
        const enableAudio = () => {
            unmuteIos();
            const p = resumeAudio(true);
            if (window.speechSynthesis) {
                try {
                    if (window.speechSynthesis.paused) window.speechSynthesis.resume();
                    // Speaking an empty utterance inside the gesture unlocks TTS on iOS Safari.
                    const warm = new SpeechSynthesisUtterance(' ');
                    warm.volume = 0;
                    window.speechSynthesis.speak(warm);
                } catch (e) {}
            }
            return p;
        };

        useEffect(() => {
            // Physiology is owned by the controller. isRunning is now synced so the monitor can make
            // sound, but the monitor must NOT run its own 1 Hz physiology tick or it would fight the
            // authoritative vitals arriving over Firebase.
            // The decision of WHAT to tick is tickActionFor's, not this effect's: nothing before
            // START, the full pipeline while running, and a ramp alone while paused.
            const action = tickActionFor(state, isMonitorMode);
            if (action) {
                timerRef.current = setInterval(() => {
                    tickRef.current = Date.now();
                    dispatch({ type: action });
                }, 1000);
            } else {
                if (timerRef.current) clearInterval(timerRef.current);
            }
            return () => { if (timerRef.current) clearInterval(timerRef.current); };
        }, [state.isRunning, isMonitorMode, !!(state.trends && state.trends.active), state.pausedAt, state.isFinished]);

        // =====================================================================================
        // EVERY MONITORING CHIP IS A TRUE TWO-WAY TOGGLE.
        // One press attaches, the next press DETACHES, and the chip's own state is what decides
        // which. The whole class of confusion came from the chip reading its state through
        // getSensors() (so 'Obs' made it look attached) while pressing it applied its INDIVIDUAL
        // key: the press was a no-op to look at. Attachment and detachment are both logged, so both
        // appear in the timeline and the debrief.
        //
        // Not a toggle, deliberately: a point-of-care check. Repeating a glucose or a VBG takes a
        // FRESH, newly-timestamped sample, which is the clinically important behaviour and is what
        // a facilitator pressing it again means.
        // =====================================================================================
        // =====================================================================================
        // EVERY BATCH ATTACH/DETACH IS ONE REDUCER ACTION.
        //
        // ROOT CAUSE of the "+ INVASIVE attaches the art line but not IV" bug: these helpers used
        // to make SEQUENTIAL applyIntervention() calls. React 18 batches everything a click handler
        // dispatches into ONE commit, and `stateRef.current` is only refreshed by an effect AFTER a
        // commit — so every call in the batch read the SAME pre-press snapshot and sent a
        // whole-replacement `activeInterventions` Set built from it. The last dispatch won and the
        // earlier attachment vanished, while BOTH log lines were still written (which is exactly
        // what the live event log showed at 00:39).
        //
        // Both halves are fixed: UPDATE_INTERVENTION_STATE is now a delta (so even sequential
        // dispatches compose), and every batch path below resolves to a SINGLE ATTACH_SENSORS /
        // DETACH_SENSORS action, decided from one snapshot and applied atomically in the reducer.
        // Each sensor is logged exactly once, only when it genuinely changed.
        // =====================================================================================
        const sensorDefFor = (idOrKey) => SENSOR_DEFS.filter(d => d.id === idOrKey || d.key === idOrKey)[0] || null;
        // 'Obs' is the long-standing SHORTHAND for the standard four (all 254 scenarios, saved
        // sessions and sync payloads use it), so it stays a first-class batch member.
        const sensorKeyOf = (idOrKey) => (idOrKey === 'Obs' ? 'Obs' : (sensorDefFor(idOrKey) || {}).key || null);
        const isSensorAttached = (s, key) => {
            if (key === 'Obs') return s.standard;
            const def = sensorDefFor(key);
            return def ? !!s[def.id] : false;
        };
        // The objective/stabiliser credit an intervention earns, factored out of applyIntervention so
        // a batched attach credits exactly what an individual press would.
        const creditIntervention = (key, scenario) => {
            keywordObjectivesFor(scenario, key).forEach(obj => dispatch({ type: 'COMPLETE_OBJECTIVE', payload: obj }));
            if (scenario.stabilisers && scenario.stabilisers.includes(key)) { dispatch({ type: 'TRIGGER_IMPROVE' }); addLogEntry("Patient condition IMPROVING", "success"); }
        };
        // PATIENT SET-UP (before START): kit already on the patient when the team arrives, such as
        // tourniquets, a cannula or an oxygen mask. It is shown on the picture and counts as on
        // (the team can take it off), but it is not the team's action: no effect on the obs (the
        // obs set for the scenario are the obs with this kit on), no objective credit, no
        // countdown. A second press takes it off again.
        const setUpIntervention = (key) => {
            const cur = stateRef.current;
            const action = INTERVENTIONS[key];
            if (!cur.scenario || !action) return;
            const sensor = key === 'Obs' || STANDARD_SENSOR_KEYS.indexOf(key) !== -1;
            const on = sensor ? isSensorAttached(getSensors(cur), key) : cur.activeInterventions.has(key);
            // Remembered on the scenario (scenario.setupKit) so the debrief does not count it as the team's.
            const kitList = (Array.isArray(cur.scenario.setupKit) ? cur.scenario.setupKit : []).filter(k => k !== key);
            dispatch({ type: 'UPDATE_SCENARIO', payload: { ...cur.scenario, setupKit: on ? kitList : kitList.concat([key]) } });
            if (on) {
                dispatch(sensor ? { type: 'DETACH_SENSOR', payload: key } : { type: 'REMOVE_INTERVENTION', payload: key });
                dropPendingEffects(key);
                addLogEntry(`Set-up: ${action.label} taken off again.`, 'system');
                return;
            }
            dispatch({ type: 'UPDATE_INTERVENTION_STATE', payload: { add: [key], inc: [] } });
            addLogEntry(`Set-up: ${action.label} already in place when the team arrives.`, 'system');
        };
        // Undo of a mis-tapped dose (controller Undo button, 8 seconds): the count, the drug's effect
        // on the patient, any effect still queued before START and anything the dose would have done
        // later (a rhythm conversion, a reversal, an improvement) are all taken back.
        const undoIntervention = (key, since) => {
            const from = Number(since) || 0;
            dispatch({ type: 'DECREMENT_INTERVENTION', payload: key, since: from });
            dispatch({ type: 'UNDO_ACTIVE_DRUG', payload: { key, since: from } });
            dropLastPending(key);
            cancelDose(key, from);
        };
        const attachSensors = (keys) => {
            const cur = stateRef.current;
            if (!cur.scenario) {
                console.warn('attachSensors ignored: no scenario is loaded.');
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: 'No scenario loaded — load a scenario first.', type: 'danger', id: Date.now() } });
                return;
            }
            const list = (Array.isArray(keys) ? keys : [keys]).map(sensorKeyOf).filter(k => !!k);
            const s0 = getSensors(cur);
            const add = [], logs = [];
            let etco2 = null;
            list.forEach(key => {
                if (isSensorAttached(s0, key)) return;                  // already on: never logged twice
                if (add.indexOf(key) !== -1) return;                     // de-duplicated within the batch
                if (key === 'ToggleETCO2') { etco2 = true; logs.push('ETCO2 Connected'); return; }
                add.push(key);
                const def = INTERVENTIONS[key];
                logs.push((def && def.log) || `${key} attached.`);
            });
            if (!add.length && etco2 === null) {
                dispatch({ type: 'SET_NOTIFICATION', payload: { msg: 'Already attached — nothing to add.', type: 'info', id: Date.now() } });
                return;
            }
            // ONE action for the whole batch: sensor set, durations and capnography together.
            dispatch({ type: 'ATTACH_SENSORS', payload: { keys: add, etco2: etco2 === null ? undefined : etco2 } });
            logs.forEach(msg => addLogEntry(msg, 'action'));
            // Permissive as ever: an unmet expectation is FLAGGED, never blocking.
            add.forEach(key => {
                const def = INTERVENTIONS[key];
                if (!def) return;
                const missing = getUnmetExpectations(def, cur);
                if (missing.length) addLogEntry(`${def.label} performed WITHOUT: ${missing.join(', ')}`, 'warning', true, { action: key, label: def.label, missing });
                creditIntervention(key, cur.scenario);
            });
            const labels = add.map(k => (INTERVENTIONS[k] && INTERVENTIONS[k].label) || k).concat(etco2 ? ['Capnography'] : []);
            dispatch({ type: 'SET_NOTIFICATION', payload: { msg: `${labels.join(' + ')} attached`, type: 'success', id: Date.now() } });
        };
        const detachSensors = (keys) => {
            const cur = stateRef.current;
            const list = (Array.isArray(keys) ? keys : [keys]).map(sensorKeyOf).filter(k => !!k);
            const s0 = getSensors(cur);
            const remove = [];
            list.forEach(key => {
                if (!isSensorAttached(s0, key)) return;                  // already off: no phantom log
                if (remove.indexOf(key) === -1) remove.push(key);
            });
            if (!remove.length) return;
            dispatch({ type: 'DETACH_SENSORS', payload: { keys: remove } });
            remove.forEach(key => {
                const def = sensorDefFor(key);
                if (def) addLogEntry(`${def.label} removed \u2014 ${def.reveals} no longer visible to the team.`, 'action');
                else addLogEntry(`${(INTERVENTIONS[key] && INTERVENTIONS[key].label) || key} removed.`, 'action');
            });
            const labels = remove.map(k => (sensorDefFor(k) || INTERVENTIONS[k] || {}).label || k);
            dispatch({ type: 'SET_NOTIFICATION', payload: { msg: `${labels.join(' + ')} DETACHED (press again to re-attach)`, type: 'info', id: Date.now() } });
        };
        const toggleSensor = (id) => {
            const cur = stateRef.current;
            const def = SENSOR_DEFS.filter(d => d.id === id)[0];
            if (!def) { console.warn(`toggleSensor('${id}') ignored: no such sensor.`); return; }
            if (def.kind === 'poc') { applyIntervention(def.key); return; }
            const on = !!getSensors(cur)[def.id];
            if (on) detachSensors([def.key]); else attachSensors([def.key]);
        };
        // The fast path attaches the STANDARD four and says so. The invasive
        // action is separate and explicitly labelled, because an arterial line, IV access and
        // capnography are deliberate clinical acts, not a default.
        // Both are single atomic actions.
        const attachStandardMonitoring = () => attachSensors(['Obs']);
        const attachInvasiveMonitoring = () => attachSensors(INVASIVE_SENSOR_KEYS);

        return { state, dispatch, markOpened: (runId) => { openedRunRef.current = runId || null; }, start, pause, stop, reset, clearLivePatient, notStarted: () => notStarted(stateRef.current), applyIntervention, undoIntervention, setUpIntervention, addLogEntry, manualUpdateVital, manualUpdateVitals, triggerArrest, triggerROSC, revealInvestigation, clearInvestigation, requestGas, releaseGas, isGasWaiting, cancelGases, gasDelaySeconds, setGasDelaySeconds, nextCycle, enableAudio, speak, playSound, toggleAudioLoop, startTrend, triggerNIBP, stopNIBP, toggleNIBPMode, triggerAction, initCharge, deliverShock, playAlertTone,
        // Wave 3 surface
        changeRhythm, applyCardioversion: (o) => applyCardioversion(stateRef.current, o || {}),
        setDefibMode, setDefibEnergy, toggleDefibSync, analyseRhythm, setQueuedRhythm, toggleCPR,
        // Defib Sim controller
        goToDefibStep,
        setMetronome: (on) => { dispatch({ type: 'SET_METRONOME', payload: !!on }); addLogEntry(`CPR metronome ${on ? 'ON' : 'OFF'} (on the defib)`, 'system'); },
        // The anaesthetic monitor (data/anaes.js). patch = null switches it off; logMsg is what the
        // facilitator did, in words, for the event log and debrief.
        setAnaes: (patch, logMsg) => {
            dispatch({ type: 'SET_ANAES', payload: patch });
            if (logMsg) addLogEntry(logMsg, 'system');
        },
        setNoise: (patch) => {
            dispatch({ type: 'SET_NOISE', payload: patch });
            const names = { interference: 'mains interference', movement: 'movement artefact', leadoff: 'lead off', tremor: 'shivering / tremor' };
            const styles = { normal: 'normal', poor: 'poor peripheral perfusion', motion: 'motion artefact', swing: 'respiratory swing', overdamped: 'overdamped', underdamped: 'underdamped' };
            Object.keys(patch || {}).forEach(k => {
                if (names[k]) addLogEntry(`Artefact: ${names[k]} ${patch[k] ? 'ON' : 'OFF'}`, 'system');
                if (k === 'pleth' && styles[patch[k]]) addLogEntry(`Pleth trace: ${styles[patch[k]]}`, 'system');
                if (k === 'art' && styles[patch[k]]) addLogEntry(`Arterial trace: ${styles[patch[k]]}`, 'system');
                if (k === 'artFlush' && patch[k]) addLogEntry('Arterial line flush test', 'system');
            });
        },
        setDefibSettings: (patch) => {
            dispatch({ type: 'SET_DEFIB_SETTINGS', payload: patch });
            const say = (k, v) => k === 'cvEnergy' ? `cardioversion succeeds at ${v === 'default' ? 'the default energy' : `${v} J or more`}` : `${k} = ${v}`;
            addLogEntry(`Shock response settings: ${Object.keys(patch || {}).map(k => say(k, patch[k])).join(', ')}`, 'system');
        },
        sendDeviceEvent, sendVentCommand, recommendedShockEnergy,
        defibEnergySteps: () => RG.energySteps(defibWeight(), stateRef.current.scenario?.patientAge), audioContextState: audioCtxState, getUnmetExpectations: (action) => getUnmetExpectations(action, stateRef.current), setDeteriorationMode, toggleDeteriorationMode, describeDeterioration, getActiveDrugStatus,
        // Wave 8 surface: two-way sensor toggles, the honest fast paths and the derived obstruction.
        toggleSensor, attachStandardMonitoring, attachInvasiveMonitoring,
        // Wave 9 surface: the atomic batch primitives themselves, so any future multi-sensor button
        // is one action by construction rather than a sequence of presses.
        attachSensors, detachSensors,
        getObstruction: () => getObstruction(stateRef.current, stateRef.current.vitals, stateRef.current.scenario) };
    };
    window.useSimulation = useSimulation;
})();
