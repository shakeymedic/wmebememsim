// =================================================================================================
// SCENARIO STAGES WITH TRIGGERS (December 2026)
//
// A scenario may carry `stages`: named states of the patient, each with the obs it moves to and the
// triggers that move it on. The controller runs them: when a trigger is met the patient moves to the
// next stage (the obs trend there, a rhythm or arrest if the stage has one, a line the patient says),
// and the log records it ("Stage: Apnoea (03:00 in the stage)"). The facilitator sees the current
// stage, what will move it on next, and can go to any stage at once or hold the automatic moves.
//
//   stages: [
//     { id: 'arrival', name: 'Arrival', note: 'Facilitator only', next: [
//         { to: 'better', given: ['CPAP'] },                    // any of these given (at any time)
//         { to: 'apnoea', after: 180 } ] },                     // seconds in this stage
//     { id: 'apnoea', name: 'Apnoea', vitals: { hr: 110, rr: 5, spO2: 78 }, over: 20, says: '...',
//       next: [ { to: 'recovering', given: ['Bagging'] } ] },
//     { id: 'better', name: 'Improving on CPAP', vitals: {...}, stable: true, end: true },
//   ]
//
// A trigger's conditions must ALL hold: after (seconds in the stage), runAfter (seconds into the
// run), given (any of, at any time in the run), givenHere (any of, since entering this stage),
// givenAll (all of), givenFor (seconds since the first of them was given, counted from no earlier
// than entering this stage, so a drug given before the stage still takes that long), active
// (any of these continuous treatments is on now), activeAll (all of them on now), obs ({ spO2: { below: 85 } }), inArrest (true/false),
// rhythmIs (the monitor shows any of these rhythms: use it to follow the simulator's own drug and
// shock conversion rather than forcing a rhythm). A trigger with none is a manual-only path.
// Triggers are checked in order and the first that holds wins.
// Stage entry: rhythm (a pulseless rhythm starts an arrest), vitals (trended over `over` seconds,
// default 60; not during an arrest), says (the patient's voice), stable (AUTO deterioration off).
//
// stagesFigures: 'proposed' marks a scenario whose stage obs and timings were written for the
// simulator (no source gives them); the panel and the run sheet say so.
//
// The run's stage state is kept on this device (localStorage, per run), not in the scenario, so it
// never races the engine's own scenario updates and never reaches the patient's screens.
// =================================================================================================
(() => {
    const { useState, useEffect, useRef } = React;
    const RG = () => window.RHYTHMS;
    const KEY = (runId) => `emsim.stage.${runId || 'run'}`;
    const load = (runId) => { try { const v = JSON.parse(localStorage.getItem(KEY(runId))); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };
    const save = (runId, st) => { try { localStorage.setItem(KEY(runId), JSON.stringify(st)); } catch (e) {} };
    const clock = (t) => { t = Math.max(0, Math.round(Number(t) || 0)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    const simClock = (state) => {
        const s = state.scenario || {};
        return s.quickSim && !s.ventSim ? (Number(state.sessionTime) || 0) : (Number(state.time) || 0);
    };
    const list = (v) => Array.isArray(v) ? v : (v ? [v] : []);
    const label = (key) => { const I = window.INTERVENTIONS || {}; return (I[key] && I[key].label) || key; };
    const OBS_NAMES = { hr: 'HR', bpSys: 'systolic BP', bpDia: 'diastolic BP', spO2: 'SpO2', rr: 'RR', temp: 'temperature', gcs: 'GCS', etco2: 'ETCO2', bm: 'glucose' };

    const stagesOf = (scenario) => (scenario && Array.isArray(scenario.stages) ? scenario.stages.filter(s => s && s.id) : []);
    const stageById = (scenario, id) => stagesOf(scenario).find(s => s.id === id) || null;

    // Everything about the patient a trigger may look at, at this moment.
    const activeList = (a) => (a instanceof Set ? Array.from(a) : Array.isArray(a) ? a : []);
    // CPR started from the arrest bar is a state flag, not an active intervention: count it as one.
    const activeNow = (state) => {
        const a = activeList(state.activeInterventions);
        return state.cprInProgress && a.indexOf('CPR') === -1 ? a.concat(['CPR']) : a;
    };
    const contextOf = (state, st, now) => ({
        now, enteredAt: Number(st.enteredAt) || 0, enteredSeq: st.enteredSeq, inStage: now - (Number(st.enteredAt) || 0), events: st.events || [],
        active: activeNow(state),
        rhythm: RG() && RG().canonical ? RG().canonical(state.rhythm) : state.rhythm,
        vitals: state.vitals || {}, inArrest: !!(RG() && RG().inArrest && RG().inArrest(state.rhythm))
    });
    const hasCondition = (t) => ['after', 'runAfter', 'given', 'givenHere', 'givenAll', 'givenFor', 'active', 'activeAll', 'obs', 'inArrest', 'rhythmIs'].some(k => t[k] !== undefined);
    // "Here" means given after this stage was entered. Events carry a running number (i), so the dose
    // that moved the patient into this stage, noted in the same tick, does not also count as given here.
    const sinceEntry = (e, c) => (c.enteredSeq !== undefined && e.i !== undefined ? e.i > c.enteredSeq : e.at >= c.enteredAt);
    const timesOf = (c, keys, here) => c.events.filter(e => keys.indexOf(e.k) !== -1 && (!here || sinceEntry(e, c))).map(e => e.at);
    const met = (t, c) => {
        if (!t || !hasCondition(t)) return false;
        if (t.after !== undefined && !(c.inStage >= Number(t.after))) return false;
        if (t.runAfter !== undefined && !(c.now >= Number(t.runAfter))) return false;
        if (t.given !== undefined && !timesOf(c, list(t.given), false).length) return false;
        if (t.givenHere !== undefined && !timesOf(c, list(t.givenHere), true).length) return false;
        if (t.givenAll !== undefined && !list(t.givenAll).every(k => timesOf(c, [k], false).length)) return false;
        if (t.active !== undefined && !list(t.active).some(k => c.active.indexOf(k) !== -1)) return false;
        if (t.activeAll !== undefined && !list(t.activeAll).every(k => c.active.indexOf(k) !== -1)) return false;
        if (t.givenFor !== undefined) {
            const times = t.givenHere !== undefined ? timesOf(c, list(t.givenHere), true) : timesOf(c, list(t.given || t.givenAll), false);
            if (!times.length || !(c.now - Math.max(c.enteredAt, Math.min.apply(null, times)) >= Number(t.givenFor))) return false;
        }
        if (t.obs !== undefined) {
            const ok = Object.keys(t.obs).every(k => {
                const v = Number(c.vitals[k]), rule = t.obs[k] || {};
                if (!Number.isFinite(v)) return false;
                if (rule.below !== undefined && !(v < Number(rule.below))) return false;
                if (rule.above !== undefined && !(v > Number(rule.above))) return false;
                return true;
            });
            if (!ok) return false;
        }
        if (t.inArrest !== undefined && !!t.inArrest !== c.inArrest) return false;
        if (t.rhythmIs !== undefined && !list(t.rhythmIs).some(r => (RG() && RG().canonical ? RG().canonical(r) : r) === c.rhythm)) return false;
        return true;
    };

    // Plain words for a trigger, with time left where there is a clock.
    const describe = (t, c) => {
        if (!hasCondition(t)) return 'only when you choose it';
        const bits = [];
        if (t.given !== undefined) bits.push(`${list(t.given).map(label).join(' or ')} given`);
        if (t.givenHere !== undefined) bits.push(`${list(t.givenHere).map(label).join(' or ')} given in this stage`);
        if (t.active !== undefined) bits.push(`${list(t.active).map(label).join(' or ')} on`);
        if (t.activeAll !== undefined) bits.push(`${list(t.activeAll).map(label).join(' and ')} on`);
        if (t.givenAll !== undefined) bits.push(`${list(t.givenAll).map(label).join(' and ')} all given`);
        if (t.givenFor !== undefined) bits.push(`${Math.round(Number(t.givenFor) / 60 * 10) / 10} min after it`);
        if (t.after !== undefined) bits.push(`${clock(t.after)} in this stage${c ? ` (${c.inStage >= t.after ? 'now' : clock(t.after - c.inStage) + ' left'})` : ''}`);
        if (t.runAfter !== undefined) bits.push(`from ${clock(t.runAfter)} into the run${c && c.now < t.runAfter ? ` (${clock(t.runAfter - c.now)} left)` : ''}`);
        if (t.obs !== undefined) Object.keys(t.obs).forEach(k => { const r = t.obs[k] || {}; bits.push(`${OBS_NAMES[k] || k}${r.below !== undefined ? ' below ' + r.below : ''}${r.above !== undefined ? ' above ' + r.above : ''}`); });
        if (t.inArrest !== undefined) bits.push(t.inArrest ? 'in cardiac arrest' : 'not in cardiac arrest');
        if (t.rhythmIs !== undefined) bits.push(`monitor shows ${list(t.rhythmIs).join(' or ')}`);
        return bits.join(', ');
    };

    // Checks a scenario's stages, for authors and the tests. Returns a list of problems (empty = fine).
    const validate = (scenario) => {
        const st = stagesOf(scenario), ids = new Set(), out = [];
        if (!Array.isArray(scenario && scenario.stages)) return out;
        st.forEach(s => { if (ids.has(s.id)) out.push(`duplicate stage id ${s.id}`); ids.add(s.id); });
        const I = window.INTERVENTIONS || {};
        st.forEach(s => {
            if (!s.name) out.push(`stage ${s.id} has no name`);
            if (s.vitals && typeof s.vitals !== 'object') out.push(`stage ${s.id}: vitals must be an object`);
            if (s.rhythm && RG() && RG().isKnown && !RG().isKnown(s.rhythm)) out.push(`stage ${s.id}: unknown rhythm ${s.rhythm}`);
            list(s.next).forEach((t, i) => list(t.rhythmIs).forEach(r => { if (RG() && RG().isKnown && !RG().isKnown(r)) out.push(`stage ${s.id} trigger ${i + 1}: unknown rhythm ${r}`); }));
            list(s.next).forEach((t, i) => {
                if (!ids.has(t.to)) out.push(`stage ${s.id} trigger ${i + 1}: no stage ${t.to}`);
                list(t.given).concat(list(t.givenAll), list(t.givenHere), list(t.active), list(t.activeAll)).forEach(k => { if (!I[k]) out.push(`stage ${s.id} trigger ${i + 1}: no intervention ${k}`); });
                if (t.givenFor !== undefined && t.given === undefined && t.givenAll === undefined && t.givenHere === undefined) out.push(`stage ${s.id} trigger ${i + 1}: givenFor needs given`);
            });
        });
        return out;
    };

    // ---------------------------------------------------------------------------------------------
    // The runner and the facilitator's panel (controller only).
    // ---------------------------------------------------------------------------------------------
    const StagePanel = ({ sim }) => {
        const { Lucide } = window;
        const state = sim.state;
        const scenario = state.scenario;
        const stages = stagesOf(scenario);
        const runId = state.runId;
        const [st, setSt] = useState(() => load(runId));
        const stRef = useRef(st);
        const [pick, setPick] = useState('');
        const [openInArrest, setOpenInArrest] = useState(false);
        useEffect(() => { const v = load(runId); stRef.current = v; setSt(v); }, [runId]);
        const commit = (next) => { stRef.current = next; setSt(next); save(runId, next); };

        const now = simClock(state);
        const started = state.isRunning || (state.pausedAt !== null && state.pausedAt !== undefined) || now > 0;

        const enter = (stage, why, base) => {
            const cur = base || stRef.current || {};
            if (!stage) return;
            const RGx = RG();
            sim.addLogEntry(`Stage: ${stage.name}${why ? ` (${why})` : ''}`, 'system');
            let arrest = RGx && RGx.inArrest && RGx.inArrest(state.rhythm);
            if (stage.rhythm) {
                const pulseless = RGx && RGx.isPulseless && RGx.isPulseless(stage.rhythm);
                if (pulseless && !arrest) { sim.triggerArrest(stage.rhythm, 'stage'); arrest = true; }
                else if (!pulseless && arrest && sim.triggerROSC) { sim.triggerROSC(stage.rhythm, 'stage'); arrest = false; }
                else if (sim.changeRhythm) sim.changeRhythm(stage.rhythm, 'stage');
            }
            if (stage.vitals && Object.keys(stage.vitals).length && !arrest) sim.startTrend({ ...stage.vitals }, Number(stage.over) > 0 ? Number(stage.over) : 60);
            if (stage.says && sim.speak) sim.speak(stage.says);
            if (stage.stable && state.deteriorationMode === 'auto' && sim.setDeteriorationMode) sim.setDeteriorationMode('manual');
            commit({ ...cur, current: stage.id, enteredAt: simClock(state), enteredSeq: Number(cur.seq) || 0, history: (cur.history || []).concat([{ id: stage.id, at: simClock(state), why: why || '' }]).slice(-50) });
        };

        // Each tick: note what has been given, then move on if a trigger holds.
        const counts = state.interventionCounts || {};
        const countsKey = JSON.stringify(counts);
        useEffect(() => {
            if (!stages.length || !started || state.isFinished) return;
            let cur = stRef.current;
            if (!cur || !cur.current || !stageById(scenario, cur.current)) {
                cur = { current: stages[0].id, enteredAt: now, events: [], prevCounts: {}, hold: false, history: [{ id: stages[0].id, at: now, why: 'start' }] };
            }
            const events = (cur.events || []).slice(), prev = cur.prevCounts || {};
            let seq = Number(cur.seq) || 0;
            const note = (k) => { seq += 1; events.push({ k, at: now, i: seq }); };
            let changed = cur !== stRef.current;
            // A bolus counts up in interventionCounts; a continuous treatment (CPAP, bag-mask, an
            // infusion) only joins activeInterventions. Either is "given" at this second.
            Object.keys(counts).forEach(k => { if ((Number(counts[k]) || 0) > (Number(prev[k]) || 0)) { note(k); changed = true; } });
            // A dose taken back (Undo, or the tile's minus) was never given: its event goes too, before any
            // trigger is checked, so it cannot move the patient on later. A stage already reached stays.
            Object.keys(prev).forEach(k => {
                for (let n = (Number(prev[k]) || 0) - (Number(counts[k]) || 0); n > 0; n--) {
                    const last = events.map(e => e.k).lastIndexOf(k);
                    if (last === -1) break;
                    events.splice(last, 1); changed = true;
                }
            });
            // A shock from the defib (controller panel, defib tablet or phone) goes through the engine's
            // deliverShock, which counts it in defib.shockCount but does not add the 'Defib' or
            // 'Cardioversion' intervention. Count each new shock here, as the debrief does from the log, so
            // a "Defib given" trigger fires however the team shocked. Played on the live site 27 Dec 2026:
            // a VF arrest reached ROSC from real shocks and its stage stayed on "Shockable arrest".
            const shocks = Number(state.defib && state.defib.shockCount) || 0;
            if (cur.prevShocks === undefined) cur = { ...cur, prevShocks: shocks };
            for (let n = shocks - (Number(cur.prevShocks) || 0); n > 0; n--) { note(state.defib && state.defib.syncMode ? 'Cardioversion' : 'Defib'); changed = true; }
            const act = activeNow(state), prevAct = cur.prevActive || [];
            act.forEach(k => { if (prevAct.indexOf(k) === -1) { note(k); changed = true; } });
            if (countsKey !== JSON.stringify(prev) || act.join(',') !== prevAct.join(',')) changed = true;
            cur = { ...cur, events: events.slice(-300), seq, prevCounts: { ...counts }, prevActive: act, prevShocks: shocks };
            if (state.isRunning && !cur.hold) {
                const stage = stageById(scenario, cur.current);
                const c = contextOf(state, cur, now);
                const hit = list(stage && stage.next).find(t => stageById(scenario, t.to) && met(t, c));
                if (hit) { enter(stageById(scenario, hit.to), hit.why || describe(hit), cur); return; }
            }
            if (changed) commit(cur);
        }, [now, countsKey, activeNow(state).join(','), state.defib && state.defib.shockCount, state.isRunning, state.isFinished, started, state.rhythm, state.vitals && state.vitals.spO2, state.vitals && state.vitals.hr]);

        if (!stages.length) return null;
        const cur = st && stageById(scenario, st.current);
        const shown = cur || stages[0];
        const c = st ? contextOf(state, st, now) : null;
        const idx = stages.indexOf(shown);
        const hold = !!(st && st.hold);
        const setHold = (h) => commit({ ...(stRef.current || { current: stages[0].id, enteredAt: now, events: [], prevCounts: {}, history: [] }), hold: h });
        const go = (id, why) => { const s = stageById(scenario, id); if (s) enter(s, why || 'facilitator', stRef.current || { events: [], prevCounts: {}, history: [] }); };
        // In a cardiac arrest the arrest controls need the room (ARREST, CPR and the defib must stay on a
        // laptop screen without scrolling): the panel folds to its one header line until opened.
        const arrestNow = !!(RG() && RG().inArrest && RG().inArrest(state.rhythm));
        const folded = arrestNow && !openInArrest;
        return (
            <div className="flex-none mt-1 bg-slate-950/70 border border-violet-700/70 rounded p-2 text-xs" data-testid="stage-panel" data-section="stages" data-folded={folded ? 'true' : 'false'}>
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="uppercase tracking-wide text-[10px] font-bold text-violet-300 flex items-center gap-1"><Lucide icon="list" className="w-3 h-3"/> Stage {idx + 1} of {stages.length}</span>
                    <span className="font-bold text-white text-sm" data-testid="stage-current">{shown.name}</span>
                    {cur && c && <span className="font-mono text-slate-400" title="Time in this stage">{clock(c.inStage)}</span>}
                    {!started && <span className="text-slate-400">starts with START</span>}
                    <button type="button" onClick={() => setHold(!hold)} data-testid="stage-hold" aria-pressed={hold}
                        title={hold ? 'Automatic stage changes are held: tap to let them run' : 'Stages move on automatically: tap to hold them'}
                        className={`ml-auto min-h-[32px] px-2 rounded border font-bold ${hold ? 'bg-amber-700 border-amber-400 text-white' : 'border-slate-600 text-slate-300'}`}>{hold ? 'Held' : 'Auto-move'}</button>
                    {arrestNow && <button type="button" onClick={() => setOpenInArrest(!openInArrest)} data-testid="stage-unfold" aria-expanded={!folded}
                        className="min-h-[32px] px-2 rounded border border-slate-600 text-slate-300">{folded ? 'Details ▾' : 'Hide ▴'}</button>}
                </div>
                {!folded && <>
                {shown.note && <p className="text-slate-300 mt-1" data-testid="stage-note">{shown.note}</p>}
                {scenario.stagesFigures === 'proposed' && <p className="text-amber-300/90 mt-1 text-[11px]" data-testid="stage-proposed">Stage obs and timings are the simulator's own teaching figures, not taken from a guideline.</p>}
                {list(shown.next).length > 0 && (
                    <ul className="mt-1 space-y-1">
                        {list(shown.next).map((t, i) => {
                            const to = stageById(scenario, t.to);
                            if (!to) return null;
                            return (
                                <li key={i} className="flex items-center gap-2" data-testid="stage-next">
                                    <span className="text-slate-400">&rarr;</span>
                                    <span className="flex-1 min-w-0"><b className="text-slate-100">{to.name}</b> <span className="text-slate-400">when {describe(t, c && started ? c : null)}</span></span>
                                    <button type="button" onClick={() => go(to.id)} disabled={!started} data-testid="stage-go"
                                        className="min-h-[32px] px-2 rounded border border-violet-600 text-violet-200 disabled:opacity-40 flex-none">Go now</button>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {shown.end && <p className="text-emerald-300 mt-1">Last stage.</p>}
                {stages.length > 2 && (
                    <div className="flex items-center gap-1 mt-1">
                        <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Go to any stage" data-testid="stage-pick" className="bg-slate-800 border border-slate-600 rounded h-8 text-white text-xs flex-1 min-w-0">
                            <option value="">Any stage…</option>
                            {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                        <button type="button" disabled={!pick || !started} onClick={() => { go(pick); setPick(''); }} data-testid="stage-pick-go" className="min-h-[32px] px-2 rounded border border-slate-500 text-slate-200 disabled:opacity-40">Go</button>
                    </div>
                )}
                </>}
            </div>
        );
    };

    // For the run sheet and the briefing: the stages in plain words.
    const stagesText = (scenario) => stagesOf(scenario).map((s, i) => ({
        n: i + 1, name: s.name, note: s.note || '', says: s.says || '', rhythm: s.rhythm || '',
        vitals: s.vitals ? Object.keys(s.vitals).map(k => `${OBS_NAMES[k] || k} ${s.vitals[k]}`).join(', ') : '',
        next: list(s.next).filter(t => stageById(scenario, t.to)).map(t => `${stageById(scenario, t.to).name} when ${describe(t)}`)
    }));

    window.SimStages = { stagesOf, stageById, met, describe, validate, activeNow, StagePanel, stagesText, load, KEY };
})();
