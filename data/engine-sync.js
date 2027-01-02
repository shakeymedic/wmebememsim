(() => {
    // THE SIMULATION ENGINE: LIVE SESSION SYNC. Learner device presses, publishing the patient to
    // sessions/<CODE>/live, the room monitor's listener, presence, the defib mirror and the resume
    // snapshot in this browser.
    // Called by useSimulation (data/engine.js) at a fixed point on every render, so its hooks keep
    // their order. It receives what it uses from the rest of the engine and returns what the rest
    // of the engine uses (both lists generated from a scope analysis of the original code).
    const { useState, useEffect, useRef } = React;
    const RG = window.RHYTHMS;
    const {
        DEFAULT_VITALS, getObstruction, getSensors, sanitizeForRealtimeDatabase
    } = window.__EngineModel;

    const useSessionSync = (ctx) => {
        const {
            addLogEntry, analyseRhythm, deliverShock, dispatch, initCharge, isAudioLive, isMonitorMode,
            lastPayloadRef, openedRunRef, postToChannel, resumeExtras, sessionID, setDefibEnergy, setDefibMode, simChannel, start, state,
            stateRef, toggleCPR
        } = ctx;

        // Defib Sim: the clock starts itself at the learner's first action, so a forgotten START
        // does not leave every event in the log at 00:00. Not after a deliberate facilitator pause
        // (pausedAt is set only by PAUSE_SIM), and not for display-only presses.
        // The ventilator's log lines are reports, not presses on the defib.
        const DEVICE_MODES = ['off', 'monitor', 'defib', 'pacer', 'aed'];
        const PASSIVE_DEVICE_EVENTS = ['LEAD_CHANGE', 'SIZE_CHANGE', 'ALARM_SILENCE', 'REQUEST_SYNC', 'VENT_LOG', 'CHARGE_CANCEL', 'INVESTIGATION'];
        const autoStartClock = (type, p) => {
            const cur = stateRef.current;
            if (!cur || !cur.scenario || !cur.scenario.defibSim) return;
            if (cur.isRunning || cur.isFinished) return;
            if (cur.pausedAt !== null && cur.pausedAt !== undefined) return;
            if (PASSIVE_DEVICE_EVENTS.indexOf(type) !== -1) return;
            if (type === 'DEVICE_MODE' && p && p.mode === 'off') return;
            // The defib page resets its pacer to 0 mA on load and when it closes: not a learner action.
            if (type === 'PACER_UPDATE' && p && !(Number(p.output) > 0)) return;
            addLogEntry('Clock started automatically at the learner\'s first action on the defibrillator.', 'system');
            start();
        };

        // ONE handler for every press on a learner's defibrillator, however it arrived: over the
        // live session (a tablet anywhere) or the same-browser channel (a defib in another tab).
        // Presses are acted on whether or not the clock is running, so a forgotten START never
        // silently drops a learner's shock (outside Defib Sim, a shock before START is recorded and
        // reaches the patient when START is pressed).
        const handleDeviceEvent = (type, p, where) => {
            const cur = stateRef.current;
            // After Finish the debrief is frozen: a press on a tablet (or a tablet closing) no
            // longer changes the shocks, rhythm or log.
            if (cur.isFinished) return;
            // A press arrives from a device that joined with only the session code, so nothing in it
            // is trusted: the payload must be a plain object, the mode one the device has, and an
            // energy or pacer setting a number the device can show. (An object as the mode used to
            // reach the Defib Sim panel, which cannot draw it; an absurd energy reached the debrief.)
            p = (p && typeof p === 'object' && !Array.isArray(p)) ? p : {};
            if (typeof type !== 'string') return;
            const src = `student (${where})`;
            if (type === 'DEVICE_MODE' && DEVICE_MODES.indexOf(p.mode) === -1) return;
            if (p.energy !== undefined) {
                const j = Number(p.energy);
                p = { ...p, energy: Number.isFinite(j) ? Math.max(1, Math.min(360, Math.round(j))) : undefined };
            }
            autoStartClock(type, p);
            switch (type) {
                case 'DEVICE_MODE': setDefibMode(p.mode, src); break;
                case 'ENERGY_SELECT': if (p.energy !== undefined) setDefibEnergy(p.energy, src); break;
                case 'SYNC_TOGGLE': dispatch({ type: 'SET_DEFIB_STATE', payload: { syncMode: !!p.sync } });
                    addLogEntry(`SYNC ${p.sync ? 'ON' : 'OFF'} (${src})${p.sync && RG.isPulseless(cur.rhythm) ? ' — armed in a pulseless rhythm; the device will not discharge. Flagged.' : ''}`,
                        p.sync && RG.isPulseless(cur.rhythm) ? 'warning' : 'action', !!(p.sync && RG.isPulseless(cur.rhythm)));
                    break;
                case 'CHARGE_INIT': initCharge(p.energy); break;
                // The tablet dumped or cancelled its charge: the room monitor and the controller stop showing CHARGED.
                case 'CHARGE_CANCEL': if (cur.defib && cur.defib.charged) dispatch({ type: 'SET_DEFIB_STATE', payload: { charged: false, chargeEnergy: null } }); break;
                case 'SHOCK_DELIVERED': deliverShock(p.energy, src, { sync: !!p.sync }); break;
                case 'ANALYSE':
                case 'ANALYSIS_RESULT': analyseRhythm(src); break;       // judged here, from the controller's rhythm
                case 'PACER_UPDATE': dispatch({ type: 'UPDATE_PACER_STATE', payload: { rate: Math.max(0, Math.min(250, Number(p.rate) || 0)), output: Math.max(0, Math.min(250, Number(p.output) || 0)), demand: p.demand !== false } }); break;
                case 'CHECK_PULSE': addLogEntry(`Student checked pulse (${where})`, 'action'); break;
                // The defib's NIBP key. It measures with the session's one cuff, so in a full scenario
                // the cuff must be attached (Monitoring & access); Defib Sim has no sensor panel, so
                // there the defib's own cuff is always on.
                case 'NIBP_START':
                    if (!nibpCuffOn(cur)) { addLogEntry(`Student pressed NIBP on the defib (${where}) — no cuff attached`, 'info'); break; }
                    if (!cur.nibp.inflating) { dispatch({ type: 'START_NIBP' }); addLogEntry(`NIBP started by student (${where})`, 'action'); }
                    break;
                case 'CPR_TOGGLE': toggleCPR(!!p.on, src); break;
                case 'MARKER_EVENT': addLogEntry(`Student marked event (${where})`, 'manual', true); break;
                case 'ALARM_SILENCE': addLogEntry(`Alarm silenced by student (${where})`, 'info'); break;
                case 'REQUEST_12LEAD': addLogEntry(`Student requested 12-lead (${where})`, 'action'); break;
                case 'INVESTIGATION': {
                    const inv = String((p && p.type) || '?').slice(0, 12);
                    addLogEntry(`Team opened the ${inv === 'X-ray' ? 'chest X-ray' : inv} result on the patient screen`, 'action');
                    break;
                }
                case 'LEAD_CHANGE': addLogEntry(`Monitoring lead changed to ${String(p.lead || '?').slice(0, 8)} (${where})`, 'action'); break;
                case 'SIZE_CHANGE': addLogEntry(`ECG size x${Math.max(0.1, Math.min(10, Number(p.gain) || 1))} (${where})`, 'info'); break;
                // The transport ventilator (vent/index.html): every setting, mode change, test and alarm it
                // records in its own event log is reported here too, as text. Alarms by priority.
                case 'VENT_LOG': {
                    const text = String(p.text || '').slice(0, 160);
                    if (!text) break;
                    const pri = { hi: 'high', med: 'medium', low: 'low' }[p.p];
                    if (p.alarm && pri) addLogEntry(`Ventilator alarm (${pri} priority): ${text} (${where})`, pri === 'low' ? 'info' : 'warning');
                    // A change the facilitator made remotely is the facilitator's, not the candidate's.
                    else if (p.by === 'facilitator') addLogEntry(`Ventilator (facilitator): ${text} (${where})`, 'system');
                    else addLogEntry(`Ventilator: ${text} (${where})`, pri ? 'warning' : 'action');
                    break;
                }
                default: addLogEntry(`Unhandled student device event: ${String(type).slice(0, 40)}`, 'system'); break;
            }
        };

        // The same-browser channel: registered once; everything is read live through stateRef.
        useEffect(() => {
            if (isMonitorMode || !simChannel.current) return;
            simChannel.current.onmessage = (event) => {
                const data = event.data || {};
                // A defib opened mid-scenario asks for the patient straight away.
                if (data.type === 'REQUEST_SYNC') {
                    postToChannel({ type: 'SYNC_VITALS', payload: buildDefibSyncPayloadRef.current() });
                    return;
                }
                if (data.type === 'SYNC_VITALS' || typeof data.type !== 'string') return;
                handleDeviceEvent(data.type, data.payload, 'standalone defib');
            };
            return () => { if (simChannel.current) simChannel.current.onmessage = null; };
        }, [isMonitorMode]);

        // The standalone defib page previously received rhythm + 5 numbers and NOTHING
        // else — no weight, no age, no recommended energy, no session-ended flag — which is why it
        // hardcoded 120 J for a 3.5 kg neonate and kept showing a live-looking trace after the end
        // of the session. One builder, used by both the periodic broadcast and REQUEST_SYNC.
        // What the learner's defib is allowed to show. Pulse-check results and RCUK hints are an
        // Education-mode aid in Defib Sim only (a real defibrillator tells you neither).
        const defibViewFor = (cur) => {
            const ds = cur.scenario && cur.scenario.defibSim;
            const edu = !!(ds && ds.mode !== 'assessment');
            return { defibSim: !!ds, pulseFeedback: edu, hints: edu, metronome: !!cur.metronomeOn };
        };
        // The lungs the ventilator uses (the facilitator's choice, else picked from the scenario),
        // whether the patient breathes for themselves (a paralysed or arrested patient does not,
        // unless the facilitator says so) and what the circuit connects to: a face mask for an awake
        // patient with no airway, else a tube or SGA (recorded, or assumed when unconscious). See
        // data/engine-vent.js (airwayCode).
        const ventConfigFor = (cur) => {
            const VE = window.VENT_ENGINE;
            if (!VE) return { profile: 'normal', breathing: null, airway: 'tube' };
            return { ...VE.configFor(cur), airway: VE.airwayCode(cur) };
        };
        // The anaesthetic monitor's share of the payload: its settings, the gas now (g), the lungs the
        // loops are drawn from (m), whether the gas module sees breaths (meas) and the patient's age for MAC.
        const anaesPayloadFor = (cur) => {
            const a = cur.anaes;
            if (!a || !a.on || !window.ANAES) return false;
            const out = { on: true, src: a.src, agent: a.agent, vap: a.vap, fgf: a.fgf, fgo2: a.fgo2, carrier: a.carrier, conn: !!a.conn,
                vent: { ...a.vent }, lung: a.lung, lim: { ...a.lim }, g: { ...a.g }, meas: !!a.meas, age: Number(a.age) || 40 };
            if (a.ov && Object.keys(a.ov).length) out.ov = { ...a.ov };
            if (a.m) { out.m = {}; Object.keys(a.m).forEach(k => { const v = a.m[k]; out.m[k] = typeof v === 'number' ? Math.round(v * 100) / 100 : v; }); }
            return out;
        };
        const DEVICE_WHERE = { 'standalone-defib': 'standalone defib', 'monitor-defib': 'monitor defib', 'monitor-vent': 'ventilator on the monitor', 'standalone-vent': 'ventilator tablet' };
        const nibpCuffOn = (cur) => !!((cur.scenario && cur.scenario.defibSim) || getSensors(cur).nibp);
        const buildDefibSyncPayload = () => {
            const cur = stateRef.current;
            const weight = Number(cur.scenario?.wetflag?.weight);
            const age = cur.scenario?.patientAge;
            return {
                linked: true,
                sessionID: sessionID || null,
                rhythm: cur.rhythm, hr: cur.vitals.hr, spO2: cur.vitals.spO2,
                etco2: cur.vitals.etco2, bpSys: cur.vitals.bpSys, bpDia: cur.vitals.bpDia,
                gain: cur.waveformGain, interference: cur.noise.interference,
                cpr: cur.cprInProgress, captureThreshold: cur.pacingThreshold,
                audioOutput: cur.audioOutput,
                isRunning: !!cur.isRunning, isFinished: !!cur.isFinished,
                patientName: cur.scenario?.patientName || null,
                ageRange: cur.scenario?.ageRange || null,
                patientAge: Number.isFinite(Number(age)) ? Number(age) : null,
                weight: Number.isFinite(weight) && weight > 0 ? weight : null,
                wetflag: cur.scenario?.wetflag || null,
                recommendedEnergy: RG.recommendedEnergy(Number.isFinite(weight) && weight > 0 ? weight : null, age),
                energyLevels: RG.energySteps(Number.isFinite(weight) && weight > 0 ? weight : null, age),
                defib: { ...(cur.defib || {}), runId: cur.runId || null },
                noise: cur.noise || {},
                pacing: { electrical: !!(cur.pacing && cur.pacing.electrical), mechanical: !!(cur.pacing && cur.pacing.mechanical) },
                defibView: defibViewFor(cur),
                // The last CUFF reading (not the live BP): the defib's NIBP only changes when it measures.
                nibp: { sys: cur.nibp.sys, dia: cur.nibp.dia, lastTaken: cur.nibp.lastTaken, inflating: !!cur.nibp.inflating, cuff: nibpCuffOn(cur) },
                // Capnography for the tablet's CO2 trace: attached or not, whether gas is moving,
                // the breath rate and the same shape (pattern + obstruction severity) the monitor draws.
                capno: (() => {
                    const obstruction = cur.scenario ? getObstruction(cur, cur.vitals, cur.scenario) : null;
                    return {
                        on: !!cur.etco2Enabled,
                        ventilating: RG.capnoVentilating(cur.activeInterventions, cur.vitals.rr, !!cur.cprInProgress),
                        rr: Number(cur.vitals.rr) || 0,
                        pattern: cur.etco2Pathology || 'normal',
                        severity: obstruction && Number.isFinite(obstruction.severity) ? obstruction.severity : 0
                    };
                })()
            };
        };
        const buildDefibSyncPayloadRef = useRef(buildDefibSyncPayload);
        buildDefibSyncPayloadRef.current = buildDefibSyncPayload;

        useEffect(() => {
            if (!isMonitorMode) {
                postToChannel({ type: 'SYNC_VITALS', payload: buildDefibSyncPayload() });
            }
        }, [state.vitals, state.rhythm, state.waveformGain, state.noise, state.pacingThreshold, state.audioOutput,
            state.cprInProgress, state.isRunning, state.isFinished, state.scenario, state.defib, state.pacing, state.metronomeOn,
            state.etco2Enabled, state.etco2Pathology, state.activeInterventions, state.nibp.sys, state.nibp.dia, state.nibp.inflating]);

        useEffect(() => {
            const db = window.db;
            if (!db) {
                const bootstrap = window.firebaseSyncBootstrap || {};
                dispatch({
                    type: 'SET_SYNC_STATUS',
                    payload: {
                        state: bootstrap.state === 'unavailable' ? 'unavailable' : 'error',
                        message: bootstrap.message || 'Firebase Realtime Database is unavailable.'
                    }
                });
                return;
            }

            dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'connecting', message: 'Connecting to live session…' } });
            const connectionRef = db.ref('.info/connected');
            const onConnection = (snap) => {
                if (snap.val() === true) {
                    // After a reconnect, send the whole patient again rather than a diff against what
                    // the server held before the drop (it may have been deleted meanwhile).
                    lastPayloadRef.current = {};
                    dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'connected', message: null } });
                } else {
                    dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'disconnected', message: 'Realtime Database connection is unavailable.' } });
                }
            };
            const onConnectionError = (error) => {
                console.error('Firebase connection-state listener failed:', error);
                dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'error', message: `Firebase connection error: ${error.message || 'unknown error'}` } });
            };
            connectionRef.on('value', onConnection, onConnectionError);
            return () => connectionRef.off('value', onConnection);
        }, []);

        // Firebase sync — throttled to 500ms; reads live state from stateRef so we don't depend on
        // the whole `state` object identity (which changes every render).
        const syncTimerRef = useRef(null);
        useEffect(() => {
            const db = window.db;
            if (!db || !sessionID || isMonitorMode || !state.scenario) return;
            // The patient lives under sessions/<CODE>/live, apart from the device channels
            // (presence, deviceEvents, deviceState, command), so a device's heartbeat or a defib
            // screen update does not re-deliver the whole patient to every monitor.
            const sessionRef = db.ref(`sessions/${sessionID}/live`);
            lastPayloadRef.liveSession = sessionID;

            const flush = () => {
                syncTimerRef.current = null;
                const cur = stateRef.current;
                if (!cur.scenario) return;
                const co2Pathology = cur.etco2Pathology || 'normal';
                // The obstruction severity behind the shark fin is computed HERE,
                // from the authoritative controller state, and published as a plain number so the
                // student monitor draws exactly the same capnogram shape the facilitator sees. Never
                // undefined, never NaN: sanitizeForRealtimeDatabase passes a finite number through.
                const obstruction = getObstruction(cur, cur.vitals, cur.scenario);
                const co2Severity = Number.isFinite(obstruction.severity) ? obstruction.severity : 0;
                const payload = {
                    vitals: cur.vitals, rhythm: cur.rhythm, cprInProgress: cur.cprInProgress,
                    etco2Enabled: cur.etco2Enabled, flash: cur.flash, cycleTimer: cur.cycleTimer,
                    monitorTimer: cur.monitorTimer,
                    scenarioTitle: cur.scenario.title || '', patientName: cur.scenario.patientName || '',
                    patientAge: cur.scenario.patientAge, sex: cur.scenario.sex,
                    ageRange: cur.scenario.ageRange, wetflag: cur.scenario.wetflag || null,
                    pathology: cur.scenario.deterioration?.type || 'normal',
                    // Investigations: enrichScenario writes generated CXR/CT/urine/POCUS reports to
                    // scenario.investigations.*, but this payload previously read only the top-level
                    // fields — so students saw generic default text in essentially every scenario
                    // (CT and POCUS lost in 254/254). Read the generated block and let any top-level
                    // override (e.g. the "lung re-expanded" CXR rewrite) win.
                    // investigations.ecg deliberately carries the ORIGINAL, un-normalised ecg (STEMI
                    // stays STEMI) so the monitor's 12-lead draws ST elevation, while the monitoring
                    // trace keeps using the separately-synced normalised `rhythm`.
                    investigations: (() => {
                        const gen = cur.scenario.investigations || {};
                        return {
                            vbg: cur.scenario.vbg || gen.vbg || null,
                            ecg: gen.ecg || cur.scenario.ecg || null,
                            chestXray: cur.scenario.chestXray || gen.chestXray || null,
                            urine: cur.scenario.urine || gen.urine || null,
                            ct: cur.scenario.ct || gen.ct || null,
                            pocus: cur.scenario.pocus || gen.pocus || null,
                            // The patient notes (data/notes.js): the few facts the patient screens need to
                            // make the same notes, and whether the facilitator lets the team open them.
                            // Rides in `investigations` (free-form in the rules) so no rules change is needed.
                            notesLink: (window.PatientNotes && window.PatientNotes.available(cur.scenario))
                                ? { ...window.PatientNotes.inputFor(cur.scenario), shown: cur.scenario.notesShown !== false }
                                : null
                        };
                    })(),
                    activeInterventions: Array.from(cur.activeInterventions),
                    nibp: cur.nibp, speech: cur.speech, soundEffect: cur.soundEffect,
                    audioOutput: cur.audioOutput, trends: cur.trends,
                    arrestPanelOpen: cur.arrestPanelOpen, isFinished: cur.isFinished,
                    // The assessor's Defib open/close toggle, and the defib device state the
                    // student's monitor-hosted defibrillator renders (mode, selected energy, charge
                    // state, SYNC, running shock tally).
                    //
                    // B4 LEAK BARRIER — DO NOT ADD `rhythmEvent`, `lastConversion` OR ANY
                    // CONVERSION ANNOUNCEMENT TO THIS PAYLOAD. `notification` below is rendered on
                    // the STUDENT monitor; conversion announcements are assessor-only by design and
                    // The rules test (tests/specs/rules.spec.js) lists every key this object may carry.
                    defibPanelOpen: !!cur.defibPanelOpen,
                    // runId rides inside `defib` (a free-form key in the rules) so a ventilator or
                    // defib tablet can tell a re-run of the same scenario from the run before it
                    // without a database-rules change.
                    // screenFront (what the facilitator wants in front on the patient screens) rides
                    // in here too, for the same reason: no database-rules change.
                    // volume and `started` (false only before the first START) ride inside defib, like runId:
                    // live's key list is closed in the database rules and defib is free-form, so the patient
                    // screens get them with no rules change. The screens stay blank while the facilitator sets up.
                    // ventSimple (the ventilators show big mode buttons instead of the machine) rides here for the same reason.
                    // sidePicture (the patient picture beside the monitor) rides here too: the injuries, sex
                    // and age it is drawn from, or null when the facilitator has it off.
                    defib: { ...(cur.defib || {}), runId: cur.runId || null, screenFront: cur.screenFront || null,
                             sidePicture: cur.sidePicture && window.PatientStatus && window.PatientStatus.pictureOf ? window.PatientStatus.pictureOf(cur) : false,
                             // The facilitator's own WETFLAG card (any scenario); false, not null, so Firebase clears it.
                             wetflagCard: cur.wetflagCard || false,
                             volume: Number.isFinite(cur.volume) ? cur.volume : 1,
                             ventSimple: !!(cur.vent && cur.vent.simple),
                             // Decision 6 (start-up review 2 Jan 2027, draft; agreed with the full-check thread): a run
                             // restored after a reload has a clock above zero, so the screens keep the patient.
                             // Decision 9 (draft): a Defib Sim patient screen shows the defib before START, so the
                             // learner's first press can start the clock as the controller says it will.
                             defibSim: !!(cur.scenario && cur.scenario.defibSim),
                             started: !!(cur.isRunning || cur.isFinished || (cur.pausedAt !== null && cur.pausedAt !== undefined) || Number(cur.time) > 0) },
                    // The ventilator on the room monitor, and the lungs it ventilates (the
                    // facilitator's choice, else one picked from the scenario).
                    ventPanelOpen: !!cur.ventPanelOpen,
                    vent: ventConfigFor(cur),
                    // The anaesthetic monitor (data/anaes.js): false, not null, when off, so the database clears it.
                    anaes: anaesPayloadFor(cur),
                    // The defib tablet's pulse-check result (Education) and pacing capture state.
                    pacing: { electrical: !!(cur.pacing && cur.pacing.electrical), mechanical: !!(cur.pacing && cur.pacing.mechanical) },
                    defibView: defibViewFor(cur),
                    monitorPopup: cur.monitorPopup, waveformGain: cur.waveformGain,
                    noise: cur.noise, notification: cur.notification,
                    remotePacerState: cur.remotePacerState, pacingThreshold: cur.pacingThreshold,
                    showWetflag: cur.showWetflag, co2Pathology, co2Severity,
                    // Top-level keys only — the write diff is shallow and per-key. Never undefined.
                    isRunning: !!cur.isRunning, audioLive: isAudioLive(cur), isMuted: !!cur.isMuted,
                    activeLoops: cur.activeLoops || {}, isParalysed: !!cur.isParalysed,
                    // BM / Temp / pH ride inside `vitals` (verified by the sync payload test);
                    // activeDrugs and deteriorationMode are top-level, primitives only, never undefined,
                    // so sanitizeForRealtimeDatabase passes them through untouched.
                    activeDrugs: Array.isArray(cur.activeDrugs) ? cur.activeDrugs : [],
                    deteriorationMode: cur.deteriorationMode || 'manual',
                    // K+ rides inside `vitals` like temp/bm/ph AND is published as its
                    // own TOP-LEVEL key, because the write diff is shallow and per-key: a lab value
                    // the student monitor renders must never be undefined or NaN on the wire.
                    potassium: (cur.vitals && Number.isFinite(cur.vitals.k)) ? cur.vitals.k : DEFAULT_VITALS.k,
                    // Which sensors are attached already rides on the wire inside
                    // `activeInterventions` (the monitor derives them with getSensors), so nothing new
                    // is needed for those. Point-of-care readings DO need their own top-level key:
                    // primitives only, never undefined, so sanitizeForRealtimeDatabase passes it
                    // through untouched. Assessor-only conversion announcements are still absent.
                    pocReadings: cur.pocReadings || {},
                    // SESSION HYGIENE: when this session last carried live data, rounded to the minute
                    // so it adds at most one tiny write a minute. RTDB cannot expire data on its own;
                    // a scheduled cleanup job (see README) deletes sessions whose updatedAt is old.
                    updatedAt: Math.floor(Date.now() / 60000) * 60000
                };
                const sanitised = sanitizeForRealtimeDatabase(payload);
                const safePayload = sanitised.value || {};
                if (sanitised.dropped.length) {
                    const dropped = sanitised.dropped.join(', ');
                    console.error(`Firebase sync omitted invalid value(s): ${dropped}`);
                    dispatch({
                        type: 'SET_SYNC_STATUS',
                        payload: { state: 'degraded', message: `Invalid data omitted from sync: ${dropped}` }
                    });
                }
                // The diff base is the last payload the server accepted FOR THIS CODE. After "New code"
                // (or the daily clean-up deleting the session under an open tab) a diff against the
                // old code's payload sent only the changed keys, so the new session never received
                // vitals and every screen waited forever. A new minute (updatedAt rolls over) also
                // sends the whole patient once, which repairs a server copy deleted underneath us.
                const last = lastPayloadRef.current || {};
                const base = (lastPayloadRef.session === sessionID && last.updatedAt === safePayload.updatedAt) ? last : {};
                const diff = {};
                for (const key in safePayload) {
                    if (JSON.stringify(safePayload[key]) !== JSON.stringify(base[key])) {
                        diff[key] = safePayload[key];
                    }
                }
                if (Object.keys(diff).length > 0) {
                    // Only advance the acknowledged snapshot after RTDB accepts the write. Advancing it
                    // before the promise resolves made a permission-denied write look successful forever.
                    const sentFor = sessionID;
                    sessionRef.update(diff).then(() => {
                        // A late acknowledgement from a previous code must not become this code's base.
                        if (lastPayloadRef.liveSession !== sentFor) return;
                        lastPayloadRef.current = safePayload;
                        lastPayloadRef.session = sentFor;
                        dispatch({
                            type: 'SET_SYNC_STATUS',
                            payload: {
                                state: sanitised.dropped.length ? 'degraded' : 'connected',
                                message: sanitised.dropped.length ? 'Some invalid data was omitted from sync.' : null,
                                lastWriteAt: Date.now()
                            }
                        });
                    }).catch(e => {
                        console.error("Sync Write Error:", e);
                        dispatch({
                            type: 'SET_SYNC_STATUS',
                            payload: { state: 'error', message: `Live session write failed: ${e.message || 'unknown error'}` }
                        });
                    });
                }
            };

            // A throttle, not a debounce: the write goes at most 500 ms after the FIRST unsent change.
            // Resetting a fresh 500 ms timer on every change meant that anything changing more often
            // than twice a second (quick presses, a held slider) sent nothing at all, and every
            // patient screen froze until the facilitator stopped (load test, 6 Nov 2026).
            if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
            const now = Date.now();
            if (!syncTimerRef.firstAt) syncTimerRef.firstAt = now;
            const wait = Math.max(0, 500 - (now - syncTimerRef.firstAt));
            syncTimerRef.current = setTimeout(() => { syncTimerRef.firstAt = 0; flush(); }, wait);
            return () => { if (syncTimerRef.current) { clearTimeout(syncTimerRef.current); syncTimerRef.current = null; } };
        }, [
            state.vitals, state.rhythm, state.cprInProgress, state.etco2Enabled, state.flash,
            state.cycleTimer, state.monitorTimer, state.scenario, state.activeInterventions,
            state.nibp, state.speech, state.soundEffect, state.audioOutput, state.trends,
            state.arrestPanelOpen, state.isFinished, state.monitorPopup, state.waveformGain,
            state.noise, state.notification, state.remotePacerState, state.pacingThreshold,
            state.showWetflag, state.etco2Pathology, isMonitorMode, sessionID,
            state.isRunning, state.isMuted, state.volume, state.activeLoops, state.isParalysed,
            state.activeDrugs, state.deteriorationMode,
            state.defibPanelOpen, state.defib, state.pacing, state.metronomeOn,
            state.ventPanelOpen, state.vent, state.screenFront, state.sidePicture, state.wetflagCard, state.anaes
        ]);

        useEffect(() => {
            const db = window.db; 
            if (!db || !sessionID || !isMonitorMode) return; 
            const sessionRef = db.ref(`sessions/${sessionID}/live`);
            const handleUpdate = (snapshot) => { 
                const data = snapshot.val(); 
                // A session holding only presence (a monitor or defib that joined before the
                // controller published anything) has no patient yet: keep waiting rather than
                // applying an empty patient, which crashed the monitor.
                if (data && data.vitals) { 
                    try {
                        dispatch({ type: 'SYNC_FROM_MASTER', payload: data });
                        dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'connected', message: null } });
                    }
                    catch (err) { console.error("Sync Error", err); } 
                } else {
                    // The controller took the patient off (no scenario loaded): back to waiting.
                    dispatch({ type: 'LIVE_CLEARED' });
                }
            };
            const handleReadError = (error) => {
                console.error('Firebase monitor read failed:', error);
                dispatch({
                    type: 'SET_SYNC_STATUS',
                    payload: { state: 'error', message: `Live session read failed: ${error.message || 'unknown error'}` }
                });
            };
            sessionRef.on('value', handleUpdate, handleReadError);
            return () => sessionRef.off('value', handleUpdate);
        }, [isMonitorMode, sessionID]);

        // =====================================================================================
        // PRESENCE / CONNECTION INDICATOR.
        // Modelled on the existing syncStatus state machine: the monitor writes a presence child
        // under sessions/<CODE>/presence/<clientId> with an onDisconnect() removal and a 10s
        // heartbeat; the controller reduces the children into state.remotePresence and shows a
        // badge next to the existing sync badge saying WHAT each remote device is displaying.
        // =====================================================================================
        const presenceIdRef = useRef(null);
        if (!presenceIdRef.current) presenceIdRef.current = Math.random().toString(36).slice(2, 10);

        // --- monitor side: announce ourselves and what we are showing. A patient screen reports under
        // its own screen id (kept across reloads, data/simscreens.js) as "screen:<role>", which is how
        // the controller numbers it and lists it in Screens; it says nothing until it has that id.
        const SHOWS = { defib: 'defib', vent: 'ventilator' };
        const localScreen = state.localScreen || null;
        const presenceKey = isMonitorMode && localScreen && localScreen.id ? localScreen.id : null;
        const presenceRole = 'screen:' + ((localScreen && localScreen.role) || 'all');
        const presenceDisplay = isMonitorMode
            ? (localScreen && SHOWS[localScreen.shows]) || (state.arrestPanelOpen ? 'arrest view' : 'patient monitor')
            : null;
        // What it shows is read through a ref, so a change is one update, not a remove and re-add
        // (which made the screen blink out of the controller's list).
        const presenceNowRef = useRef(null);
        presenceNowRef.current = { role: presenceRole, display: presenceDisplay };
        const presenceWriteRef = useRef(null);
        useEffect(() => {
            const db = window.db;
            if (!db || !sessionID || !isMonitorMode || !presenceKey) return;
            const ref = db.ref(`sessions/${sessionID}/presence/${presenceKey}`);
            const write = () => {
                ref.update({
                    role: presenceNowRef.current.role,
                    display: presenceNowRef.current.display,
                    ua: ((u) => /iPad/.test(u) ? 'iPad' : /iPhone|iPod/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Macintosh|Mac OS/.test(u) ? 'Mac' : /CrOS/.test(u) ? 'Chromebook' : /Linux/.test(u) ? 'Linux' : 'Other')(navigator.userAgent || ''),
                    ts: Date.now()
                }).catch(e => console.warn('Presence write failed', e));
            };
            presenceWriteRef.current = write;
            // onDisconnect() is what makes a closed tab / dead tablet disappear promptly; the
            // heartbeat is what makes a WIFI dropout (where onDisconnect never fires) detectable.
            // onDisconnect() is one-shot and the SDK does not re-arm it after a reconnect.
            const connRef = db.ref('.info/connected');
            const onConn = (snap) => { if (snap.val() === true) ref.onDisconnect().remove().catch(() => {}); };
            connRef.on('value', onConn);
            write();
            const hb = setInterval(write, 10000);
            return () => { presenceWriteRef.current = null; clearInterval(hb); connRef.off('value', onConn); ref.remove().catch(() => {}); };
        }, [isMonitorMode, sessionID, presenceKey]);
        useEffect(() => { if (presenceWriteRef.current) presenceWriteRef.current(); }, [presenceDisplay, presenceRole]);

        // One clock for "is this device still there?" (full check, 2 Jan 2027). Each device stamps its own
        // heartbeat with its own clock; comparing that with this controller's clock made a tablet whose clock
        // was a minute out look disconnected (its ventilator then never drove the patient). A heartbeat is now
        // timed by when its stamp last CHANGED, on this controller's clock. Only what is already in the
        // database when the controller first reads it is still judged by the device's own stamp (nothing has
        // been seen to change yet), and a stamp from the future is not trusted there.
        const localStamps = (seen) => (latest, now) => {
            const out = {};
            const first = !seen.ready; seen.ready = true;
            Object.keys(seen).forEach(k => { if (k !== 'ready' && !(latest && latest[k])) delete seen[k]; });
            Object.keys(latest || {}).forEach(k => {
                const v = latest[k]; if (!v || typeof v !== 'object') return;
                const ts = Number(v.ts);
                const rec = seen[k];
                if (!rec) seen[k] = { ts, at: first ? (Number.isFinite(ts) && ts <= now + 5000 ? ts : 0) : now };
                else if (rec.ts !== ts) { rec.ts = ts; rec.at = now; }
                out[k] = seen[k].at;
            });
            return out;
        };

        // --- controller side: reduce the presence children, expiring stale heartbeats.
        useEffect(() => {
            const db = window.db;
            if (!db || !sessionID || isMonitorMode) return;
            const ref = db.ref(`sessions/${sessionID}/presence`);
            const STALE_MS = 30000;
            let latest = {};
            const stamp = localStamps({});
            const push = () => {
                const now = Date.now();
                const at = stamp(latest, now);
                const clients = Object.keys(latest)
                    .map(k => ({ id: k, ...(latest[k] || {}) }))
                    .filter(c => Number.isFinite(Number(c.ts)) && (now - Number(at[c.id] || 0)) < STALE_MS);
                dispatch({ type: 'SET_REMOTE_PRESENCE', payload: clients });
            };
            const onVal = (snap) => { latest = snap.val() || {}; push(); };
            const onErr = (e) => {
                console.error('Presence read failed:', e);
                dispatch({ type: 'SET_REMOTE_PRESENCE', payload: [] });
            };
            ref.on('value', onVal, onErr);
            const sweep = setInterval(push, 5000);
            return () => { ref.off('value', onVal); clearInterval(sweep); };
        }, [isMonitorMode, sessionID]);

        // =====================================================================================
        // STUDENT DEVICE EVENTS.
        // sessions/<CODE>/command is a single set() slot already owned by the monitor's NIBP
        // control, so reusing it for defib events would clobber an in-flight NIBP command (and
        // vice versa). Device events therefore get their OWN node with PUSH semantics.
        // Every event converges on the same shared outcome helpers the facilitator uses
        // (initCharge / deliverShock / applyShockOutcome / applyCardioversion).
        // =====================================================================================
        const sendDeviceEvent = (type, payload = {}) => {
            if (!isMonitorMode || !sessionID || !window.db) return false;
            const safe = sanitizeForRealtimeDatabase({ type, payload, ts: Date.now(), from: presenceIdRef.current });
            if (!safe.value || safe.dropped.length) {
                console.error('Invalid device event not sent:', safe.dropped.join(', '));
                return false;
            }
            try {
                window.db.ref(`sessions/${sessionID}/deviceEvents`).push(safe.value).catch(e => {
                    console.error('Device event send failed:', e);
                    dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'error', message: `Defib event write failed: ${e.message || 'unknown error'}` } });
                });
                return true;
            } catch (e) {
                console.error('Device event send failed:', e);
                return false;
            }
        };

        useEffect(() => {
            const db = window.db;
            if (!db || !sessionID || isMonitorMode) return;
            const ref = db.ref(`sessions/${sessionID}/deviceEvents`);
            // Only ever act on events newer than this listener, so a re-mount cannot replay a
            // whole arrest's worth of shocks. "Newer" is decided by the push key, not by comparing
            // the tablet's clock with this device's: a tablet whose clock ran a few minutes slow
            // used to have every press silently discarded until the clocks crossed.
            const stale = new Set();
            let primed = false;
            const onChild = (snap) => {
                const ev = snap.val();
                if (!ev || !ev.type) return;
                if (!primed || stale.has(snap.key)) { snap.ref.remove().catch(() => {}); return; }
                handleDeviceEvent(ev.type, ev.payload, DEVICE_WHERE[ev.device] || 'monitor defib');
                // Consume the event so the queue cannot grow without bound across a long session.
                snap.ref.remove().catch(() => {});
            };
            // Everything already queued when this listener attaches is left over from before
            // (a reload, a re-mount): note its keys and throw it away.
            let primeTimer = setTimeout(() => { primed = true; }, 3000);   // offline: never stay deaf
            ref.once('value').then((all) => { all.forEach((c) => { stale.add(c.key); return false; }); }).catch(() => {}).then(() => { primed = true; clearTimeout(primeTimer); });
            const onErr = (e) => {
                console.error('Device event listener failed:', e);
                dispatch({ type: 'SET_SYNC_STATUS', payload: { state: 'error', message: `Defib event read failed: ${e.message || 'unknown error'}` } });
            };
            ref.limitToLast(25).on('child_added', onChild, onErr);
            return () => { clearTimeout(primeTimer); ref.off('child_added', onChild); };
        }, [isMonitorMode, sessionID]);

        // THE VENTILATOR BREATHING FOR THE PATIENT (phase 2). While the clock runs, TICK_TIME does
        // the ventilator's second; while it is stopped (before START, a pause) this does, because a
        // ventilated patient's oxygen and CO2 do not wait for START. The log says when the
        // ventilator takes over the obs and when it lets go.
        const ventDriving = !isMonitorMode && !!(window.VENT_ENGINE && window.VENT_ENGINE.driverFor(state));
        const ventActive = ventDriving || !!(state.ventPhys && state.ventPhys.active);
        useEffect(() => {
            // Not after Finish: the debrief's obs and ventilator record are frozen at the end.
            if (isMonitorMode || state.isRunning || state.isFinished || !ventActive) return;
            // A PAUSE holds the patient still, as the controller's banner says (full check, 2 Jan 2027): before,
            // the oxygen, CO2 and any event went on, so a lost-airway patient was at 50% after a paused discussion.
            // Before the first START the ventilator still breathes for the patient.
            if (state.pausedAt !== null && state.pausedAt !== undefined) return;
            // The same after a reload and Resume (manual sims review, 2 Jan 2027): the saved session does not keep
            // pausedAt, so a run that had started (its clock is past zero) and is not running is held too. Before,
            // the screen said "paused after reload" while the ventilated patient went on changing.
            if (Number(state.time) > 0) return;
            const id = setInterval(() => dispatch({ type: 'TICK_VENT' }), 1000);
            return () => clearInterval(id);
        }, [isMonitorMode, state.isRunning, state.isFinished, ventActive, state.pausedAt, Number(state.time) > 0]);
        // The debrief's ventilator record: what the ventilator breathing for the patient measured and
        // was set to, every 15 s of real time (data/ventsim.js reads it).
        useEffect(() => {
            if (isMonitorMode || !ventDriving || state.isFinished) return;
            const take = () => {
                const cur = stateRef.current;
                if (cur.isFinished) return;
                const d = window.VENT_ENGINE && window.VENT_ENGINE.driverFor(cur);
                if (!d) return;
                const mon = d.mon || {};
                let set = {};
                try { (JSON.parse(d.sv || '[]') || []).forEach(r => { if (Array.isArray(r)) set[r[0]] = Number(r[2]); }); } catch (e) { set = {}; }
                const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
                const niv = ['NIV', 'NIV-ST', 'HiFlowO2'].indexOf(d.mode) !== -1;
                const drive = num(set.pinsp) !== null ? set.pinsp : num(set.ps);
                const t = Number.isFinite(cur.sessionTime) ? cur.sessionTime : (Number(cur.time) || 0);
                dispatch({ type: 'ADD_VENT_SAMPLE', payload: {
                    time: t, mode: String(d.mode || ''), niv,
                    vte: num(mon.vte), ibw: num(d.ibw), ppeak: num(mon.ppeak), pplat: num(mon.pplat), peep: num(mon.peep), autopeep: num(mon.autopeep),
                    mv: num(mon.mv), ftot: num(mon.ftot), o2: num(d.o2), setPeep: num(set.peep),
                    ipap: niv && num(set.peep) !== null && drive !== null ? set.peep + drive : null
                } });
            };
            take();
            const id = setInterval(take, 15000);
            return () => clearInterval(id);
        }, [isMonitorMode, ventDriving, state.isFinished]);
        const ventDrivingRef = useRef(false);
        useEffect(() => {
            if (isMonitorMode || ventDrivingRef.current === ventDriving) return;
            ventDrivingRef.current = ventDriving;
            if (stateRef.current.isFinished) return;
            if (ventDriving) {
                const held = ['spO2', 'rr', 'etco2'].filter(k => state.manualHold && state.manualHold[k]);
                addLogEntry(`Ventilator is breathing for the patient: SpO2, RR and ETCO2 now follow it${held.length ? ` (except ${held.join(', ')}, which you set by hand)` : ''}.`, 'system');
                const cur = stateRef.current;
                // Ventilator Sim: the clock starts itself when the ventilator first breathes for the
                // patient, as Defib Sim's does at the learner's first press, so a forgotten START
                // does not leave every log time at 00:00. Not after a deliberate pause.
                if (cur.scenario && cur.scenario.ventSim && !cur.isRunning && !cur.isFinished && (cur.pausedAt === null || cur.pausedAt === undefined)) {
                    addLogEntry('Clock started automatically when the ventilator started.', 'system');
                    start();
                }
                const f = window.VENT_ENGINE.interfaceFor(cur);
                if (f.source === 'assumed') {
                    addLogEntry(`No airway recorded: the patient is unconscious, so the ventilator assumes a tube or SGA is in place.`, 'info');
                }
            } else {
                addLogEntry('Ventilator is no longer breathing for the patient (standby, switched off, or the link was turned off). The obs follow the usual model again.', 'system');
            }
        }, [isMonitorMode, ventDriving]);

        // An awake patient with no airway is on a face mask: the log says when the ventilator is put
        // on a mode that needs a tube or SGA (they fight it and the mask leaks), and when that stops.
        const maskWrongRef = useRef(false);
        useEffect(() => {
            if (isMonitorMode) return;
            const cur = stateRef.current;
            const d = window.VENT_ENGINE && window.VENT_ENGINE.driverFor(cur);
            const wrong = !!(d && d.phys && Number(d.phys.mw) > 0);
            if (wrong === maskWrongRef.current || cur.isFinished) { maskWrongRef.current = wrong; return; }
            maskWrongRef.current = wrong;
            const VP = window.VENT_PROFILES;
            const ok = window.VENT_ENGINE.maskModes(cur.vent && cur.vent.model).map(m => {
                const row = VP ? VP.modesFor(VP.modelOf(cur.vent && cur.vent.model)).find(r => r[0] === m) : null;
                return row ? row[1] : m;
            }).join(', ');
            if (wrong) addLogEntry(`Awake patient with no airway, on a face mask, but the ventilator is in ${d.label || d.mode}: they fight it and the mask leaks. A mask suits ${ok}; other modes need a tube or SGA.`, 'warning', true);
            else if (d) addLogEntry(`Ventilator now in ${d.label || d.mode}: a mode the masked patient tolerates, or their airway has changed.`, 'system');
        }, [isMonitorMode, state.ventMirror]);

        // What each ventilator is showing (mode, settings, measured values, alarms), for the
        // facilitator's Ventilator section. Stale after 60 s, like the defib mirror.
        useEffect(() => {
            const db = window.db;
            if (!db || !sessionID || isMonitorMode) return;
            const ref = db.ref(`sessions/${sessionID}/ventState`);
            // Re-filtered every 10 s as well as on each change: a tablet that vanished without its
            // onDisconnect firing sends no further value, and must still drop out after 60 s.
            let latest = {};
            let lastKeys = '';
            const stamp = localStamps({});
            // A new patient was loaded: forget each ventilator that was ventilating (it reports every second while
            // it is) until it reports again (engine.js, LOAD_SCENARIO). Judged on what was held BEFORE a new value.
            const forgetOld = () => { if (push.forget !== (Number(window.__ventForget) || 0)) { push.forget = Number(window.__ventForget) || 0; push.old = {}; Object.keys(latest).forEach(k => { if ((latest[k] || {}).state === 'ventilating') push.old[k] = Number(latest[k].ts); }); } };
            const push = () => {
                const now = Date.now();
                const fresh = {};
                const at = stamp(latest, now);
                // passed on with the time on THIS clock, so later "newest" and "still fresh" tests agree with it
                forgetOld();
                Object.keys(latest).forEach(k => { if (latest[k] && !(push.old && push.old[k] === Number(latest[k].ts)) && Number(at[k] || 0) > now - 60000) fresh[k] = Object.assign({}, latest[k], { ts: at[k] }); });
                const keys = Object.keys(fresh).sort().join(',');
                if (push.fromValue || keys !== lastKeys) dispatch({ type: 'SET_VENT_MIRROR', payload: fresh });
                lastKeys = keys;
            };
            push.forget = Number(window.__ventForget) || 0;
            const onVal = (snap) => { forgetOld(); latest = snap.val() || {}; push.fromValue = true; push(); push.fromValue = false; };
            ref.on('value', onVal, () => {});
            const sweep = setInterval(push, 10000);
            return () => { clearInterval(sweep); ref.off('value', onVal); };
        }, [isMonitorMode, sessionID]);

        // What each defib tablet is displaying, so a remote facilitator sees the device.
        useEffect(() => {
            const db = window.db;
            if (!db || !sessionID || isMonitorMode) return;
            const ref = db.ref(`sessions/${sessionID}/deviceState`);
            // Re-filtered every 10 s as well as on each change: a tablet that vanished without its
            // onDisconnect firing sends no further value, and must still drop out after 60 s.
            let latest = {};
            let lastKeys = '';
            const stamp = localStamps({});
            const push = () => {
                const now = Date.now();
                const fresh = {};
                const at = stamp(latest, now);
                // passed on with the time on THIS clock, so later "newest" and "still fresh" tests agree with it
                Object.keys(latest).forEach(k => { if (latest[k] && Number(at[k] || 0) > now - 60000) fresh[k] = Object.assign({}, latest[k], { ts: at[k] }); });
                const keys = Object.keys(fresh).sort().join(',');
                if (push.fromValue || keys !== lastKeys) dispatch({ type: 'SET_DEVICE_MIRROR', payload: fresh });
                lastKeys = keys;
            };
            const onVal = (snap) => { latest = snap.val() || {}; push.fromValue = true; push(); push.fromValue = false; };
            ref.on('value', onVal, () => {});
            const sweep = setInterval(push, 10000);
            return () => { clearInterval(sweep); ref.off('value', onVal); };
        }, [isMonitorMode, sessionID]);

        // Persist a slim snapshot (window.SimSnapshot) every 5s, and as the page is left or hidden, so a
        // reload between two saves keeps the latest notes. This is a single interval keyed only on the
        // session: the previous effect re-ran on every vitals tick, and its cleanup cleared the
        // pending timeout each time, so at 1Hz the 5s write never actually fired and resume was dead.
        useEffect(() => {
            if (isMonitorMode) return;
            const persist = () => {
                try {
                    const cur = stateRef.current;
                    if (!cur.scenario || cur.log.length === 0 || cur.isFinished) return;
                    // Only a run whose controller has been opened: a scenario being read on its briefing must
                    // not replace the run waiting to be resumed.
                    if (openedRunRef.current !== cur.runId) return;
                    const slim = {
                        // The whole scenario, not just an identifier: every screen dereferences fields
                        // like patientProfileTemplate, and a stub makes them throw on resume.
                        scenario: cur.scenario,
                        vitals: cur.vitals, baseVitals: cur.baseVitals, prevVitals: cur.prevVitals, trends: cur.trends, hypoxiaTimer: cur.hypoxiaTimer,
                        activeDrugs: cur.activeDrugs, deteriorationMode: cur.deteriorationMode,
                        // The per-run id travels with the snapshot so a resumed session reopens
                        // the same instructor notes instead of a blank set.
                        runId: cur.runId || null,
                        rhythm: cur.rhythm, time: cur.time, sessionTime: cur.sessionTime, cycleTimer: cur.cycleTimer,
                        activeInterventions: Array.from(cur.activeInterventions),
                        interventionCounts: cur.interventionCounts, activeDurations: cur.activeDurations,
                        completedObjectives: Array.from(cur.completedObjectives),
                        log: cur.log.slice(-1500), // a ventilator session logs every setting change; 200 lost its start
                        // The debrief's obs graph (one sample per 5 s; about 2.8 h kept).
                        history: (cur.history || []).slice(-2000),
                        nibp: cur.nibp, etco2Enabled: cur.etco2Enabled, isParalysed: cur.isParalysed, paralysis: cur.paralysis,
                        showWetflag: cur.showWetflag, wetflagCard: cur.wetflagCard || null, icp: cur.icp,
                        // Obs the facilitator set by hand, and point-of-care readings, must survive a
                        // resume: without them a held HR went back under AUTO and the BM vanished.
                        manualHold: cur.manualHold || {}, pocReadings: cur.pocReadings || {},
                        cprInProgress: !!cur.cprInProgress,
                        // The ventilator record behind the debrief's ventilator feedback.
                        ventSamples: (cur.ventSamples || []).slice(-800), ventPhys: cur.ventPhys || null,
                        // Shock count / cumulative energy must survive a resume.
                        defib: cur.defib, lastConversion: cur.lastConversion, defibSettings: cur.defibSettings,
                        arrest: cur.arrest, defibStep: cur.defibStep, queuedRhythm: cur.queuedRhythm || null,
                        // What is waiting for START, what each treatment changed, and gases on the analyser.
                        ...resumeExtras(),
                        vent: cur.vent || null,
                        anaes: cur.anaes || null,
                        // What the room monitor shows and sounds like: without these, a resumed session
                        // took the ventilator and defib off the monitor and reset the capnography shape.
                        ventPanelOpen: !!cur.ventPanelOpen, defibPanelOpen: !!cur.defibPanelOpen,
                        etco2Pathology: cur.etco2Pathology || 'normal', audioOutput: cur.audioOutput, isMuted: !!cur.isMuted,
                        waveformGain: cur.waveformGain, noise: cur.noise, metronomeOn: !!cur.metronomeOn,
                        hypoxiaDeficit: cur.hypoxiaDeficit || 0, investigationsRevealed: cur.investigationsRevealed || {},
                        // A paced patient, the pacer, its capture threshold, the ventilator link and the
                        // skills checklist: without them a resumed paced patient stayed 'Paced' with the
                        // pacer off, and the checklist ticks were lost.
                        pacing: cur.pacing || null, remotePacerState: cur.remotePacerState || null, pacingThreshold: cur.pacingThreshold,
                        ventLink: cur.ventLink !== false, assessments: cur.assessments || {}
                    };
                    window.SimSnapshot.save(sessionID, slim);
                } catch (e) {
                    console.warn('localStorage persist failed', e);
                }
            };
            const onHidden = () => { if (document.visibilityState === 'hidden') persist(); };
            const id = setInterval(persist, 5000);
            window.addEventListener('pagehide', persist);
            document.addEventListener('visibilitychange', onHidden);
            return () => { clearInterval(id); window.removeEventListener('pagehide', persist); document.removeEventListener('visibilitychange', onHidden); };
        }, [isMonitorMode, sessionID]);

        // THE FACILITATOR'S REMOTE CONTROL OF ONE VENTILATOR (phase 3): sessions/<CODE>/ventCmd, read
        // and removed by the ventilator it is addressed to. The ventilator logs what it did.
        const sendVentCommand = (to, type, key, val) => {
            if (isMonitorMode || !sessionID || !window.db || !to || !type) return false;
            const cmd = { type: String(type).slice(0, 12), to: String(to).slice(0, 40), ts: Date.now() };
            if (key !== undefined && key !== null) cmd.key = String(key).slice(0, 16);
            if (Number.isFinite(Number(val)) && val !== null && val !== undefined) cmd.val = Number(val);
            try {
                const ref = window.db.ref(`sessions/${sessionID}/ventCmd`);
                ref.push(cmd).catch(e => console.error('Ventilator command failed:', e));
                // Commands nobody picked up (a ventilator that went away) are cleared after 2 minutes.
                ref.once('value').then(snap => {
                    const v = snap.val() || {};
                    Object.keys(v).forEach(k => { if (v[k] && Number(v[k].ts) < Date.now() - 120000) ref.child(k).remove().catch(() => {}); });
                }).catch(() => {});
                return true;
            } catch (e) { console.error('Ventilator command failed:', e); return false; }
        };

        return {
            sendDeviceEvent, sendVentCommand
        };
    };

    // THE RESUME SNAPSHOT. localStorage holds the last run saved on this device, for when the tab was
    // closed; every controller tab in the browser writes it. So each tab also keeps its own run in
    // sessionStorage: with two controllers open, a reload must offer that tab's run, not the other's.
    const SNAPSHOT_KEY = 'wmebem_sim_state', SIGNED_OUT_KEY = 'wmebem_signed_out_at';
    const readSnapshot = (store) => {
        try {
            const s = JSON.parse(window[store].getItem(SNAPSHOT_KEY) || 'null');
            return s && s.scenario ? s : null;
        } catch (e) { console.warn('Session recovery unavailable (storage blocked or unreadable)', e); return null; }
    };
    const dropSnapshot = (store) => { try { window[store].removeItem(SNAPSHOT_KEY); } catch (e) {} };
    // Another open controller tab is using this code (its claim, refreshed every 2 s: see App in index.html).
    const usedByAnotherTab = (code, mine) => {
        if (!code || code === mine) return false;
        try {
            const hb = JSON.parse(localStorage.getItem('wmebem_ctrl_tab_' + code) || 'null');
            return !!hb && Date.now() - Number(hb.ts) < 6000;
        } catch (e) { return false; }
    };
    window.SimSnapshot = {
        save(code, slim) {
            const text = JSON.stringify({ ...slim, sessionCode: code || null, savedAt: Date.now() });
            try { sessionStorage.setItem(SNAPSHOT_KEY, text); } catch (e) { dropSnapshot('sessionStorage'); }   // full: no copy rather than an old one
            localStorage.setItem(SNAPSHOT_KEY, text);
        },
        // The run to offer in this tab, or null.
        load(code) {
            const last = readSnapshot('localStorage');
            if (last && last.sessionCode && last.sessionCode === code) return last;
            const own = readSnapshot('sessionStorage');
            if (own && !window.SimSnapshot.beforeSignOut(own.savedAt)) return own;
            return last && !usedByAnotherTab(last.sessionCode, code) ? last : null;
        },
        // This tab's run is over: another open tab's is left alone.
        clear(code) {
            dropSnapshot('sessionStorage');
            const last = readSnapshot('localStorage');
            if (!last || !usedByAnotherTab(last.sessionCode, code)) dropSnapshot('localStorage');
        },
        // Signing out drops the runs of every tab: another tab's own copy cannot be reached from here,
        // so it is ignored from now on instead.
        signedOut() {
            dropSnapshot('sessionStorage'); dropSnapshot('localStorage');
            try { localStorage.setItem(SIGNED_OUT_KEY, String(Date.now())); } catch (e) {}
        },
        beforeSignOut(ts) {
            try { return (Number(ts) || 0) <= Number(localStorage.getItem(SIGNED_OUT_KEY) || -1); } catch (e) { return false; }
        }
    };

    window.__EngineSync = { useSessionSync };
})();
