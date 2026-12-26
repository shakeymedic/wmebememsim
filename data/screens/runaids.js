// =================================================================================================
// RUNNING A SESSION (December 2026): tools for the facilitator around the scenario itself.
//
//   - Timed prompts ("cue cards"): what the scenario's facilitator pack or guide says should happen at
//     a given minute, plus the facilitator's own prompts. A prompt pops up on the controller when it
//     is due, with Done and +1 min. Done is written to the log ("Prompt: ...").
//   - System issues: a quick way to note a latent safety threat during an in situ simulation (kit
//     missing, a process that did not work). They go in the log as type 'issue' and the debrief lists
//     them, ready to copy or print for the department. Nothing is sent anywhere.
//   - Run sheet: a printable page for any scenario (briefing screen, Full scenario window, library).
//   - Session plan: pick scenarios for a teaching session, set the times, print the plan and the
//     run sheets together. Kept on this device (localStorage).
//   - Network check: can this device reach the live database, and how quickly.
//
// None of this changes the patient, the engine or the database rules.
// =================================================================================================
(() => {
    const { useState, useEffect, useMemo, useRef } = React;

    const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const list = (v) => Array.isArray(v) ? v.filter(x => x !== null && x !== undefined && x !== '') : (v ? [v] : []);
    const clock = (t) => { t = Math.max(0, Math.round(Number(t) || 0)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    const parseClock = (txt) => {
        const m = String(txt || '').trim().match(/^(\d{1,3})(?::(\d{1,2}))?$/);
        if (!m) return null;
        const sec = m[2] === undefined ? Number(m[1]) * 60 : Number(m[1]) * 60 + Number(m[2]);
        return (Number.isFinite(sec) && sec >= 0 && sec <= 4 * 3600) ? sec : null;
    };
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

    // ---- Anonymous usage counts ------------------------------------------------------------------
    // One number per day per named counter at stats/usage/<day>/<name>: no identifier, no session
    // code, no scenario text. Each counter counts once per run (or once per tab for counters with no
    // run). Not sent when the browser asks not to be tracked, or after "Don't count my use" (privacy
    // page). Until the rule for it is published the write is refused and nothing happens.
    const USAGE = ['run_started', 'debrief_opened', 'runsheet_printed', 'plan_printed', 'issue_logged', 'prompt_done', 'team_rated',
        'feedback_asked', 'feedback_given', 'team_shared', 'age_child', 'age_adult',
        'cat_medical', 'cat_trauma', 'cat_toxicology', 'cat_cardiac_arrest', 'cat_obstetrics_gynae', 'cat_ward', 'cat_psychiatric', 'cat_other'];
    const countsOff = () => {
        try { if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true) return true; } catch (e) {}
        try { return localStorage.getItem('emsim.noCounts') === '1'; } catch (e) { return false; }
    };
    const countUsage = (name, once) => {
        try {
            if (USAGE.indexOf(name) === -1 || countsOff()) return null;
            const key = `emsim.counted.${name}.${once || 'tab'}`;
            if (sessionStorage.getItem(key)) return null;
            const SV = window.firebase && window.firebase.database && window.firebase.database.ServerValue;
            if (!SV || typeof SV.increment !== 'function' || !window.firebase.apps || !window.firebase.apps.length) return null;
            sessionStorage.setItem(key, '1');
            const ref = `stats/usage/${new Date().toISOString().slice(0, 10)}/${name}`;
            const w = window.firebase.database().ref(ref).set(SV.increment(1));
            if (w && w.catch) w.catch(() => {});
            return ref;
        } catch (e) { return null; }
    };
    const catCounter = (c) => {
        const slug = String(c || '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        return USAGE.indexOf('cat_' + slug) !== -1 ? 'cat_' + slug : 'cat_other';
    };
    const countRunStart = (scenario, runId) => {
        const once = runId || 'run';
        countUsage('run_started', once);
        if (!scenario) return;
        countUsage(catCounter(scenario.category), once);
        const age = Number(scenario.patientAge !== undefined ? scenario.patientAge : scenario.age);
        if (Number.isFinite(age)) countUsage(age < 16 ? 'age_child' : 'age_adult', once);
    };
    const ssGet = (k, d) => { try { const v = JSON.parse(sessionStorage.getItem(k)); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
    const ssSet = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

    // =============================================================================================
    // TIMED PROMPTS
    // =============================================================================================
    const MAX_CUE_SECONDS = 90 * 60;
    const ABOUT_MIN = /\babout (\d+(?:\.\d+)?)\s*min/i;
    const GUIDE_MIN = /\b(?:at|by|after|within|until) (?:about |around |roughly |approximately )?(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\b/i;
    const cueKey = (s) => `emsim.cues.${(s && (s.id || s.title)) || 'none'}`;
    const firstLine = (t) => String(t || '').split('\n').map(x => x.trim()).filter(Boolean)[0] || '';

    const fromScenario = (s) => list(s && s.cues).map((c, i) => {
        const at = Number.isFinite(Number(c.at)) ? Number(c.at) : (Number.isFinite(Number(c.atMin)) ? Number(c.atMin) * 60 : null);
        if (at === null || !c.text) return null;
        return { id: `sc${i}`, at, text: String(c.text), who: c.who ? String(c.who) : '', source: 'scenario' };
    }).filter(Boolean);

    // A facilitator pack's pathway: "1. About 3 minutes: apnoea (press DETERIORATE)".
    const fromPack = (s) => {
        const ms = s && s.markScheme;
        return list(ms && ms.pathway).map((st, i) => {
            const m = String(st.role || '').match(ABOUT_MIN);
            if (!m) return null;
            const at = Math.round(Number(m[1]) * 60);
            if (!(at > 0) || at > MAX_CUE_SECONDS) return null;
            const head = String(st.role).replace(/^\s*\d+\.\s*/, '');
            const detail = firstLine(st.findings);
            return { id: `pk${i}`, at, text: head + (detail ? `. ${detail}` : ''), who: '', source: 'pack' };
        }).filter(Boolean);
    };

    // The guide's own words: a sentence that names a minute ("Press DETERIORATE at about 3 minutes").
    const fromGuide = (s) => {
        const text = String((s && s.instructorBrief && s.instructorBrief.progression) || '');
        if (!text) return [];
        const sentences = text.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
        const out = [];
        sentences.forEach((sen, i) => {
            const m = sen.match(GUIDE_MIN);
            if (!m) return;
            const at = Math.round(Number(m[1]) * 60);
            if (!(at > 0) || at > MAX_CUE_SECONDS) return;
            out.push({ id: `gd${i}`, at, text: sen, who: '', source: 'guide' });
        });
        return out;
    };

    const mineFor = (s) => list(lsGet(cueKey(s), [])).filter(c => c && Number.isFinite(Number(c.at)) && c.text)
        .map(c => ({ id: String(c.id), at: Number(c.at), text: String(c.text).slice(0, 300), who: c.who ? String(c.who).slice(0, 40) : '', source: 'mine' }));

    const cuesFor = (s) => {
        if (!s) return [];
        const own = fromScenario(s);
        const pack = fromPack(s);
        const built = own.length ? own : (pack.length ? pack : fromGuide(s));
        return built.concat(mineFor(s)).sort((a, b) => a.at - b.at);
    };
    const SOURCE_LABEL = { scenario: 'Scenario', pack: 'Facilitator pack', guide: "Scenario guide", mine: 'Yours' };

    const addMine = (s, at, text, who) => {
        const cur = list(lsGet(cueKey(s), []));
        cur.push({ id: `my${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, at, text: String(text).slice(0, 300), who: String(who || '').slice(0, 40) });
        lsSet(cueKey(s), cur.slice(-40));
    };
    const removeMine = (s, id) => lsSet(cueKey(s), list(lsGet(cueKey(s), [])).filter(c => c && c.id !== id));

    const simClock = (state) => {
        const s = state.scenario || {};
        return s.quickSim && !s.ventSim ? (Number(state.sessionTime) || 0) : (Number(state.time) || 0);
    };

    // The toolbar buttons (Prompts, Issue), their windows and the pop-up for a due prompt.
    const ToolbarTools = ({ sim, addLogEntry }) => {
        const { Button, Lucide } = window;
        const state = sim.state;
        const scenario = state.scenario;
        const [rev, setRev] = useState(0);              // bumps when the facilitator's own prompts change
        const [showCues, setShowCues] = useState(false);
        const [showIssue, setShowIssue] = useState(false);
        const runKey = `emsim.cueState.${state.runId || 'run'}`;
        const [cueState, setCueState] = useState(() => ssGet(runKey, {}));
        useEffect(() => { setCueState(ssGet(runKey, {})); }, [runKey]);
        const saveCueState = (next) => { setCueState(next); ssSet(runKey, next); };
        const cues = useMemo(() => cuesFor(scenario), [scenario, rev]);
        const now = simClock(state);
        const started = state.isRunning || (state.pausedAt !== null && state.pausedAt !== undefined) || now > 0;
        const dueAt = (c) => c.at + ((cueState[c.id] && cueState[c.id].snooze) || 0);
        const isDone = (c) => !!(cueState[c.id] && cueState[c.id].done);
        const due = started ? cues.filter(c => !isDone(c) && now >= dueAt(c)) : [];
        const next = cues.find(c => !isDone(c) && now < dueAt(c));
        const issues = issuesFrom(state.log);

        useEffect(() => { if (started && scenario) countRunStart(scenario, state.runId); }, [started, state.runId]);
        const markDone = (c) => {
            saveCueState({ ...cueState, [c.id]: { ...(cueState[c.id] || {}), done: true } });
            addLogEntry(`Prompt: ${c.who ? c.who + ': ' : ''}${c.text}`, 'system');
            countUsage('prompt_done', state.runId);
        };
        const snooze = (c) => saveCueState({ ...cueState, [c.id]: { ...(cueState[c.id] || {}), snooze: ((cueState[c.id] && cueState[c.id].snooze) || 0) + 60 } });
        const undo = (c) => { const n = { ...cueState }; delete n[c.id]; saveCueState(n); };

        if (!scenario) return null;
        const top = due[0];
        return (
            <>
                <Button variant="outline" onClick={() => setShowCues(true)} data-testid="open-prompts" ariaLabel="Timed prompts"
                        title={next ? `Timed prompts. Next at ${clock(dueAt(next))}: ${next.text}` : 'Timed prompts for faculty and actors: from the scenario, and your own'}
                        className={`h-8 !px-2 whitespace-nowrap ${due.length ? 'text-amber-200 border-amber-500' : 'text-slate-200 border-slate-600'}`}>
                    <Lucide icon="bell"/><span className="ml-1 max-xl:hidden">Prompts</span>
                    {cues.length > 0 && <span className={`ml-1 text-[10px] font-mono px-1 rounded ${due.length ? 'bg-amber-500 text-slate-900' : 'bg-slate-700 text-slate-300'}`} data-testid="prompts-count">{due.length || cues.filter(c => !isDone(c)).length}</span>}
                </Button>
                <Button variant="outline" onClick={() => setShowIssue(true)} data-testid="open-issue" ariaLabel="Note a system issue"
                        title="Note a system issue (latent safety threat): kit missing or not working, a process that did not work. Listed in the debrief for the department."
                        className="h-8 !px-2 whitespace-nowrap text-orange-200 border-orange-700/70">
                    <Lucide icon="flag"/><span className="ml-1 max-xl:hidden">Issue</span>
                    {issues.length > 0 && <span className="ml-1 text-[10px] font-mono px-1 rounded bg-orange-600 text-white" data-testid="issues-count">{issues.length}</span>}
                </Button>

                {top && !showCues && (
                    <div role="status" data-testid="prompt-due" className="fixed top-2 right-2 z-[55] w-[min(24rem,92vw)] bg-amber-950 border-2 border-amber-400 rounded-lg shadow-2xl p-3 animate-fadeIn">
                        <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10px] uppercase tracking-widest font-bold text-amber-300">Prompt due · {clock(top.at)}{due.length > 1 ? ` · ${due.length - 1} more` : ''}</span>
                            <span className="text-[10px] text-amber-200/70">{SOURCE_LABEL[top.source]}</span>
                        </div>
                        <div className="text-sm text-white leading-snug" data-testid="prompt-due-text">{top.who && <b>{top.who}: </b>}{top.text}</div>
                        <div className="flex gap-2 mt-2 justify-end">
                            <button type="button" onClick={() => snooze(top)} data-testid="prompt-snooze" className="min-h-[40px] px-3 rounded border border-amber-500 text-amber-200 text-xs font-bold">+1 min</button>
                            <button type="button" onClick={() => markDone(top)} data-testid="prompt-done" className="min-h-[40px] px-4 rounded bg-amber-400 text-slate-900 text-xs font-bold">Done</button>
                        </div>
                    </div>
                )}

                {showCues && (
                    <CueWindow scenario={scenario} cues={cues} now={now} started={started} dueAt={dueAt} isDone={isDone}
                               onDone={markDone} onUndo={undo} onClose={() => setShowCues(false)} onChanged={() => setRev(r => r + 1)} />
                )}
                {showIssue && <IssueWindow issues={issues} now={now} onSave={(cat, text) => { addLogEntry(`System issue (${cat}): ${text}`, 'issue'); countUsage('issue_logged', state.runId); }} onClose={() => setShowIssue(false)} />}
            </>
        );
    };

    const CueWindow = ({ scenario, cues, now, started, dueAt, isDone, onDone, onUndo, onClose, onChanged }) => {
        const { Modal, Button, Lucide } = window;
        const [at, setAt] = useState('');
        const [who, setWho] = useState('');
        const [text, setText] = useState('');
        const sec = parseClock(at);
        const canAdd = sec !== null && text.trim().length > 0;
        const add = () => { if (!canAdd) return; addMine(scenario, sec, text.trim(), who.trim()); setAt(''); setText(''); setWho(''); onChanged(); };
        return (
            <Modal fixed label="Timed prompts" onClose={onClose}>
                <div className="bg-slate-800 p-4 rounded-lg border border-slate-600 w-full max-w-2xl shadow-2xl max-h-[88vh] flex flex-col" data-testid="prompts-window">
                    <div className="flex justify-between items-start gap-3 mb-2">
                        <div>
                            <h3 className="text-lg font-bold text-white">Timed prompts</h3>
                            <p className="text-xs text-slate-400">Each prompt pops up on this controller when the scenario clock reaches its time{started ? '' : ' (after START)'}. Clock now {clock(now)}.</p>
                        </div>
                        <button aria-label="Close timed prompts" onClick={onClose} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                    </div>
                    <div className="overflow-y-auto space-y-1 pr-1" data-testid="prompts-list">
                        {cues.length === 0 && <div className="text-sm text-slate-400 py-3">This scenario has no timed prompts. Add your own below, for example "4:00 · Nurse · The blood pressure is 80 over 40".</div>}
                        {cues.map(c => {
                            const done = isDone(c), isDue = started && !done && now >= dueAt(c);
                            return (
                                <div key={c.id} className={`flex items-start gap-2 p-2 rounded border ${done ? 'border-slate-700 bg-slate-900/40 opacity-60' : isDue ? 'border-amber-500 bg-amber-950/50' : 'border-slate-700 bg-slate-900/60'}`} data-testid="prompt-row">
                                    <span className="font-mono text-sm text-white w-12 flex-none">{clock(c.at)}</span>
                                    <div className="flex-1 min-w-0">
                                        <div className="text-sm text-slate-100">{c.who && <b>{c.who}: </b>}{c.text}</div>
                                        <div className="text-[10px] text-slate-400">{SOURCE_LABEL[c.source]}{done ? ' · done' : isDue ? ' · due now' : ''}</div>
                                    </div>
                                    <div className="flex gap-1 flex-none">
                                        {done ? <button type="button" onClick={() => onUndo(c)} className="min-h-[36px] px-2 text-xs rounded border border-slate-600 text-slate-300">Not done</button>
                                              : <button type="button" onClick={() => onDone(c)} className="min-h-[36px] px-2 text-xs rounded border border-amber-500 text-amber-200">Done</button>}
                                        {c.source === 'mine' && <button type="button" aria-label="Delete this prompt" onClick={() => { removeMine(scenario, c.id); onChanged(); }} className="min-h-[36px] px-2 text-xs rounded border border-slate-600 text-slate-300"><Lucide icon="x" className="w-3 h-3"/></button>}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    <div className="border-t border-slate-700 mt-3 pt-3">
                        <div className="text-xs font-bold text-slate-300 uppercase mb-1">Add your own prompt</div>
                        <div className="text-[11px] text-slate-400 mb-2">Kept on this device for this scenario, so it is there next time too.</div>
                        <div className="flex flex-wrap gap-2 items-end">
                            <label className="text-[10px] text-slate-400 uppercase font-bold">Time (m:ss)<input value={at} onChange={e => setAt(e.target.value)} placeholder="4:00" data-testid="prompt-new-time" aria-label="Time, minutes and seconds" className={`block w-20 mt-0.5 bg-slate-900 border rounded px-2 py-2 text-sm text-white ${at && sec === null ? 'border-red-500' : 'border-slate-600'}`}/></label>
                            <label className="text-[10px] text-slate-400 uppercase font-bold">Who (optional)<input value={who} onChange={e => setWho(e.target.value)} placeholder="Nurse" maxLength={40} aria-label="Who says it" className="block w-28 mt-0.5 bg-slate-900 border border-slate-600 rounded px-2 py-2 text-sm text-white"/></label>
                            <label className="text-[10px] text-slate-400 uppercase font-bold flex-1 min-w-[12rem]">Prompt<input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} placeholder="The blood pressure is 80 over 40" maxLength={300} data-testid="prompt-new-text" aria-label="Prompt text" className="block w-full mt-0.5 bg-slate-900 border border-slate-600 rounded px-2 py-2 text-sm text-white"/></label>
                            <Button onClick={add} disabled={!canAdd} data-testid="prompt-add" className="h-10 px-4">Add</Button>
                        </div>
                    </div>
                </div>
            </Modal>
        );
    };

    // =============================================================================================
    // SYSTEM ISSUES (latent safety threats)
    // =============================================================================================
    const ISSUE_TYPES = ['Equipment missing', 'Equipment not working', 'Could not find something', 'Process or guideline', 'Communication or escalation', 'Environment or space', 'Other'];
    const ISSUE_RE = /^System issue \(([^)]*)\): ([\s\S]*)$/;
    const issuesFrom = (log) => list(log).filter(l => l && l.type === 'issue').map(l => {
        const m = String(l.msg || '').match(ISSUE_RE);
        return { simTime: l.simTime || clock(l.timeSeconds), category: m ? m[1] : 'Other', text: m ? m[2] : String(l.msg || '') };
    });

    const IssueWindow = ({ issues, onSave, onClose }) => {
        const { Modal, Button, Lucide } = window;
        const [cat, setCat] = useState('');
        const [text, setText] = useState('');
        const canSave = cat && text.trim().length > 0;
        const save = () => { if (!canSave) return; onSave(cat, text.trim().slice(0, 500)); setText(''); setCat(''); onClose(); };
        return (
            <Modal fixed label="Note a system issue" onClose={onClose}>
                <div className="bg-slate-800 p-4 rounded-lg border border-orange-700/70 w-full max-w-xl shadow-2xl max-h-[88vh] flex flex-col" data-testid="issue-window">
                    <div className="flex justify-between items-start gap-3 mb-2">
                        <div>
                            <h3 className="text-lg font-bold text-white">Note a system issue</h3>
                            <p className="text-xs text-slate-400">Something about the place, kit or process that could harm a real patient: a latent safety threat. Not about the team's performance. Listed in the debrief to pass on; nothing is sent anywhere.</p>
                        </div>
                        <button aria-label="Close" onClick={onClose} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Type of issue">
                        {ISSUE_TYPES.map(t => (
                            <button key={t} type="button" onClick={() => setCat(t)} aria-pressed={cat === t} data-testid="issue-type"
                                    className={`min-h-[40px] px-3 rounded-full text-xs font-bold border ${cat === t ? 'bg-orange-500 border-orange-400 text-slate-900' : 'border-slate-600 text-slate-200 bg-slate-900/60'}`}>{t}</button>
                        ))}
                    </div>
                    <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={500} data-testid="issue-text" aria-label="What happened"
                              placeholder="For example: no paediatric bag-valve-mask on the resus trolley; took 4 minutes to find one"
                              className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-sm text-white placeholder-slate-500"/>
                    <div className="flex justify-end gap-2 mt-2">
                        <Button variant="secondary" onClick={onClose} className="h-10 px-4">Cancel</Button>
                        <Button onClick={save} disabled={!canSave} data-testid="issue-save" className="h-10 px-4">Save</Button>
                    </div>
                    {issues.length > 0 && (
                        <div className="border-t border-slate-700 mt-3 pt-2 overflow-y-auto">
                            <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Noted so far</div>
                            {issues.map((x, i) => <div key={i} className="text-xs text-slate-300"><span className="font-mono text-slate-400">{x.simTime}</span> · <b>{x.category}</b>: {x.text}</div>)}
                        </div>
                    )}
                </div>
            </Modal>
        );
    };

    const issuesText = (issues, title) => [`System issues found in simulation${title ? ': ' + title : ''} (${new Date().toLocaleDateString('en-GB')})`, '']
        .concat(issues.map((x, i) => `${i + 1}. [${x.simTime}] ${x.category}: ${x.text}`)).join('\n');

    const DebriefIssues = ({ log, title }) => {
        const issues = issuesFrom(log);
        const [copied, setCopied] = useState(false);
        if (!issues.length) return null;
        const copy = () => {
            const t = issuesText(issues, title);
            const done = () => { setCopied(true); setTimeout(() => setCopied(false), 2500); };
            try { navigator.clipboard.writeText(t).then(done, () => window.prompt('Copy the list:', t)); } catch (e) { window.prompt('Copy the list:', t); }
        };
        return (
            <div className="mb-4 bg-slate-900 border border-orange-700/70 rounded p-3" data-testid="debrief-issues">
                <div className="flex items-center justify-between gap-2 mb-1">
                    <h4 className="text-xs font-bold text-orange-300 uppercase flex items-center gap-1"><window.Lucide icon="flag" className="w-3 h-3"/> System issues to pass on ({issues.length})</h4>
                    <button type="button" onClick={copy} data-testid="issues-copy" className="min-h-[36px] px-3 text-xs rounded border border-orange-600 text-orange-200">{copied ? 'Copied' : 'Copy list'}</button>
                </div>
                <p className="text-[10px] text-slate-400 mb-2">Latent safety threats noted during the run. They are about the place, kit and processes, not the team. Pass them to whoever looks after the area.</p>
                <ol className="list-decimal pl-5 space-y-0.5">
                    {issues.map((x, i) => <li key={i} className="text-sm text-slate-200"><span className="font-mono text-slate-400 text-xs">{x.simTime}</span> <b>{x.category}:</b> {x.text}</li>)}
                </ol>
            </div>
        );
    };
    const issuesReportHtml = (log) => {
        const issues = issuesFrom(log);
        if (!issues.length) return '';
        return `<div class="card"><h3 style="margin-top:0;color:#c2410c;">System issues to pass on</h3><p class="muted" style="margin-top:0;">Latent safety threats noted during the run: about the place, kit and processes, not the team.</p><table><thead><tr><th>Time</th><th>Type</th><th>Issue</th></tr></thead><tbody>${issues.map(x => `<tr><td>${esc(x.simTime)}</td><td>${esc(x.category)}</td><td>${esc(x.text)}</td></tr>`).join('')}</tbody></table></div>`;
    };

    // =============================================================================================
    // TEAM SKILLS AND DEBRIEF GUIDE
    // The simulator's own wording. It is NOT the TEAM, ANTS or NOTSS forms or the PEARLS script, which
    // are copyright and need their authors' permission to reproduce. Ratings stay on this device.
    // =============================================================================================
    const TEAM_ELEMENTS = [
        { k: 'lead', name: 'Leadership and roles', hint: 'A clear leader; jobs given out; the leader steps back to see the whole picture.' },
        { k: 'comm', name: 'Communication', hint: 'Closed-loop requests; names used; speaking up was heard; summaries shared.' },
        { k: 'aware', name: 'Situation awareness', hint: 'Noticed changes in the patient and the room; thought ahead about what could come next.' },
        { k: 'decide', name: 'Decision making', hint: 'Options weighed; plan said out loud; plan changed when the patient changed.' },
        { k: 'task', name: 'Task management', hint: 'Priorities in the right order; help called early; kit and people used well.' }
    ];
    const RATINGS = [[4, 'Good'], [3, 'Acceptable'], [2, 'Needs work'], [1, 'Poor'], [0, 'Not seen']];
    const teamKey = (runId) => `emsim.team.${runId || 'current'}`;
    const getTeam = (runId) => { const v = lsGet(teamKey(runId), {}); return (v && typeof v === 'object') ? v : {}; };
    const ratingName = (n) => (RATINGS.find(r => r[0] === n) || [null, ''])[1];

    const DEBRIEF_STEPS = [
        ['Feelings first', 'How was that? Let everyone say a word or two before anything else.'],
        ['What happened', 'Ask one person to sum up the case and the main events, so everyone starts from the same story.'],
        ['Explore', 'Pick two or three moments. Say what you saw, why it mattered, and ask what they were thinking. Use the log, the CPR numbers and the team ratings.'],
        ['Take home', 'Each person names one thing they will keep doing and one they will change. Mention any system issues being passed on.']
    ];

    const TeamSkills = ({ runId }) => {
        const [data, setData] = useState(() => getTeam(runId));
        const [open, setOpen] = useState(false);
        useEffect(() => { setData(getTeam(runId)); }, [runId]);
        const save = (next) => { setData(next); lsSet(teamKey(runId), next); countUsage('team_rated', runId); };
        const rated = TEAM_ELEMENTS.filter(e => data[e.k] !== undefined).length;
        return (
            <div className="mb-4 bg-slate-900 border border-violet-800/70 rounded p-3" data-testid="debrief-team">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                    <h4 className="text-xs font-bold text-violet-300 uppercase flex items-center gap-1"><window.Lucide icon="user" className="w-3 h-3"/> Team skills{rated ? ` (${rated}/${TEAM_ELEMENTS.length} rated)` : ''}</h4>
                    <button type="button" onClick={() => setOpen(o => !o)} data-testid="debrief-guide-toggle" className="min-h-[36px] px-3 text-xs rounded border border-violet-600 text-violet-200">{open ? 'Hide debrief guide' : 'Debrief guide'}</button>
                </div>
                {open && (
                    <ol className="mb-3 space-y-1 bg-slate-800/60 rounded p-2" data-testid="debrief-guide">
                        {DEBRIEF_STEPS.map(([h, t], i) => <li key={h} className="text-sm text-slate-200"><b className="text-violet-200">{i + 1}. {h}.</b> {t}</li>)}
                    </ol>
                )}
                <p className="text-[10px] text-slate-400 mb-2">Rate the team, not one person. Saved on this device and added to the report. A teaching prompt, not a validated score.</p>
                <div className="space-y-2">
                    {TEAM_ELEMENTS.map(e => (
                        <div key={e.k} data-testid={`team-${e.k}`}>
                            <div className="text-sm text-slate-100 font-semibold">{e.name}</div>
                            <div className="text-[11px] text-slate-400 mb-1">{e.hint}</div>
                            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={e.name}>
                                {RATINGS.map(([n, label]) => {
                                    const on = data[e.k] === n;
                                    return <button key={n} type="button" role="radio" aria-checked={on} data-testid={`team-${e.k}-${n}`}
                                        onClick={() => { const next = { ...data }; if (on) delete next[e.k]; else next[e.k] = n; save(next); }}
                                        className={`min-h-[36px] px-2 text-xs rounded border ${on ? 'bg-violet-600 border-violet-400 text-white' : 'border-slate-600 text-slate-300'}`}>{label}</button>;
                                })}
                            </div>
                        </div>
                    ))}
                    <textarea value={data.note || ''} onChange={ev => save({ ...data, note: ev.target.value.slice(0, 2000) })} placeholder="What went well, what to try next time" data-testid="team-note"
                        className="w-full bg-slate-800 border border-slate-600 rounded p-2 text-sm text-white" rows={2} aria-label="Team skills notes" />
                </div>
            </div>
        );
    };
    const teamReportHtml = (runId) => {
        const d = getTeam(runId);
        const rows = TEAM_ELEMENTS.filter(e => d[e.k] !== undefined);
        if (!rows.length && !d.note) return '';
        return `<div class="card"><h3 style="margin-top:0;color:#7c3aed;">Team skills</h3><p class="muted" style="margin-top:0;">The facilitator's rating of the team (a teaching prompt, not a validated score).</p>${rows.length ? `<table class="compact"><thead><tr><th>Area</th><th>Rating</th></tr></thead><tbody>${rows.map(e => `<tr><td>${esc(e.name)}</td><td>${esc(ratingName(d[e.k]))}</td></tr>`).join('')}</tbody></table>` : ''}${d.note ? `<div style="white-space:pre-wrap;margin-top:8px;">${esc(d.note)}</div>` : ''}</div>`;
    };

    // =============================================================================================
    // LEARNER FEEDBACK (off until the facilitator asks for it)
    // A QR code on the debrief opens a three-question form on the learner's phone. Answers go to
    // sessions/<code>/feedback, so they are deleted with the session by the nightly clean-up, and only
    // someone with the session code can see them. No names are asked for.
    // =============================================================================================
    const feedbackUrl = (code) => `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}?feedback=${encodeURIComponent(code)}`;
    const cleanFeedback = (raw) => Object.keys(raw || {}).map(k => raw[k]).filter(x => x && typeof x === 'object' && Number.isInteger(x.r) && x.r >= 1 && x.r <= 5)
        .sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));

    const FeedbackForm = ({ code }) => {
        const ok = !!code && window.isCurrentSessionCode && window.isCurrentSessionCode(code);
        const sentKey = `emsim.feedbackSent.${code}`;
        const [r, setR] = useState(0);
        const [good, setGood] = useState('');
        const [better, setBetter] = useState('');
        const [phase, setPhase] = useState(() => (lsGet(sentKey, false) ? 'sent' : 'form'));
        const send = () => {
            if (!r || !window.db) return;
            setPhase('sending');
            const SV = window.firebase && window.firebase.database && window.firebase.database.ServerValue;
            const entry = { r, at: SV ? SV.TIMESTAMP : Date.now() };
            if (good.trim()) entry.good = good.trim().slice(0, 500);
            if (better.trim()) entry.better = better.trim().slice(0, 500);
            let w;
            try { w = window.db.ref(`sessions/${code}/feedback`).push(entry); } catch (e) { setPhase('error'); return; }
            Promise.resolve(w).then(() => { lsSet(sentKey, true); setPhase('sent'); countUsage('feedback_given', code); }, () => setPhase('error'));
        };
        return (
            <div className="min-h-full flex items-center justify-center bg-slate-900 text-white p-4" data-testid="feedback-form">
                <div className="w-full max-w-md space-y-4">
                    <div className="flex justify-center"><img src="images/emevidence-logo.png" alt="EM Evidence" className="h-14 object-contain" /></div>
                    <h1 className="text-2xl font-bold text-sky-400 text-center">Simulation feedback</h1>
                    {!ok ? <p className="text-amber-300 text-center">This feedback link is not complete. Scan the QR code again.</p>
                    : phase === 'sent' ? <p className="text-emerald-300 text-center text-lg" data-testid="feedback-sent">Thank you. Your feedback has been sent.</p>
                    : <>
                        <p className="text-sm text-slate-300 text-center">Anonymous: no names. Your facilitator sees the answers, and so can anyone else who has this session's code.</p>
                        <div>
                            <div className="font-semibold mb-2">How useful was this simulation?</div>
                            <div className="flex gap-2 justify-center" role="radiogroup" aria-label="How useful was this simulation?">
                                {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={r === n} aria-label={`${n} out of 5`} data-testid={`feedback-r${n}`} onClick={() => setR(n)}
                                    className={`w-12 h-12 rounded-full text-lg font-bold border-2 ${r === n ? 'bg-sky-500 border-sky-300 text-slate-900' : 'border-slate-500 text-slate-200'}`}>{n}</button>)}
                            </div>
                            <div className="flex justify-between text-[11px] text-slate-400 mt-1 px-1"><span>Not useful</span><span>Very useful</span></div>
                        </div>
                        <label className="block"><span className="font-semibold">What went well?</span>
                            <textarea value={good} onChange={e => setGood(e.target.value)} maxLength={500} rows={3} data-testid="feedback-good" className="mt-1 w-full bg-slate-800 border border-slate-600 rounded p-2 text-white" /></label>
                        <label className="block"><span className="font-semibold">What could be better?</span>
                            <textarea value={better} onChange={e => setBetter(e.target.value)} maxLength={500} rows={3} data-testid="feedback-better" className="mt-1 w-full bg-slate-800 border border-slate-600 rounded p-2 text-white" /></label>
                        <p className="text-[11px] text-slate-400">Please don't write names or any patient details.</p>
                        {phase === 'error' && <p className="text-red-300 text-sm">It could not be sent. Check the connection and try again.</p>}
                        <button type="button" onClick={send} disabled={!r || phase === 'sending'} data-testid="feedback-send"
                            className="w-full py-3 rounded-lg bg-sky-600 disabled:opacity-40 text-white font-bold text-lg">{phase === 'sending' ? 'Sending…' : 'Send'}</button>
                    </>}
                    <p className="text-[11px] text-slate-500 text-center"><a className="underline" href="privacy.html">Privacy</a></p>
                </div>
            </div>
        );
    };

    const DebriefFeedback = ({ sessionID }) => {
        const [on, setOn] = useState(false);
        const [list, setList] = useState([]);
        const device = !!(window.SimLink && window.SimLink.isDevice());
        useEffect(() => {
            if (!on || !sessionID || !window.db) return undefined;
            const ref = window.db.ref(`sessions/${sessionID}/feedback`);
            const h = ref.on('value', snap => setList(cleanFeedback(snap.val())), () => {});
            return () => { try { ref.off('value', h); } catch (e) {} };
        }, [on, sessionID]);
        if (!sessionID) return null;
        const url = feedbackUrl(sessionID);
        let svg = null;
        if (on) { try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }).replace('<svg ', '<svg style="width:100%;height:100%;display:block" role="img" aria-label="QR code for learner feedback" '); } catch (e) { svg = null; } }
        const avg = list.length ? (list.reduce((a, x) => a + x.r, 0) / list.length) : null;
        return (
            <div className="mb-4 bg-slate-900 border border-sky-800/70 rounded p-3" data-testid="debrief-feedback">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-xs font-bold text-sky-300 uppercase flex items-center gap-1"><window.Lucide icon="qr-code" className="w-3 h-3"/> Learner feedback{on && list.length ? ` (${list.length})` : ''}</h4>
                    <button type="button" onClick={() => { if (!on) countUsage('feedback_asked', sessionID); setOn(o => !o); }} data-testid="feedback-toggle" className="min-h-[36px] px-3 text-xs rounded border border-sky-600 text-sky-200">{on ? 'Hide' : 'Ask for feedback (QR code)'}</button>
                </div>
                {!on && <p className="text-[10px] text-slate-400 mt-1">Optional. Learners scan a QR code and answer three anonymous questions on their phone.</p>}
                {on && (
                    <div className="mt-2 flex flex-wrap gap-4 items-start">
                        <div className="w-40 h-40 bg-white rounded p-1 flex-none" data-testid="feedback-qr" dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}>{svg ? null : <span className="text-slate-900 text-xs p-2 block">QR code unavailable</span>}</div>
                        <div className="flex-1 min-w-[12rem] space-y-2">
                            <p className="text-[11px] text-slate-400 break-all">Or open: <span className="text-slate-200 font-mono">{url}</span></p>
                            {device && <p className="text-[11px] text-amber-300">This session is linked on this device only, so phones cannot send feedback to it.</p>}
                            {avg !== null ? <p className="text-sm text-slate-200" data-testid="feedback-summary"><b>{list.length}</b> response{list.length === 1 ? '' : 's'}, average usefulness <b>{avg.toFixed(1)}</b> out of 5</p>
                                : <p className="text-sm text-slate-400 italic">No responses yet. They appear here as they arrive.</p>}
                            {list.some(x => x.good || x.better) && (
                                <ul className="space-y-1 max-h-48 overflow-y-auto" data-testid="feedback-comments">
                                    {list.filter(x => x.good || x.better).map((x, i) => <li key={i} className="text-xs text-slate-300 border-l-2 border-slate-600 pl-2">
                                        {x.good && <div><span className="text-emerald-300">Went well:</span> {String(x.good)}</div>}
                                        {x.better && <div><span className="text-amber-300">Could be better:</span> {String(x.better)}</div>}
                                    </li>)}
                                </ul>
                            )}
                            <p className="text-[10px] text-slate-500">Deleted with the session (about a day after it was last used). Copy anything you want to keep.</p>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    // =============================================================================================
    // RUN SHEET
    // =============================================================================================
    const OBS = [['hr', 'HR'], ['bpSys', 'BP'], ['spO2', 'SpO2'], ['rr', 'RR'], ['temp', 'Temp'], ['gcs', 'GCS'], ['bm', 'Glucose'], ['etco2', 'ETCO2']];
    const obsText = (v) => {
        if (!v) return '';
        return OBS.filter(([k]) => v[k] !== undefined && v[k] !== null && v[k] !== '').map(([k, l]) =>
            k === 'bpSys' ? `BP ${v.bpSys}${v.bpDia !== undefined ? '/' + v.bpDia : ''}` : `${l} ${v[k]}${k === 'spO2' ? '%' : ''}`).join(' · ');
    };
    const label = (k) => (window.INTERVENTIONS && window.INTERVENTIONS[k] && window.INTERVENTIONS[k].label) || k;
    const profileOf = (s) => s.profile || (window.formatProfileTemplate ? window.formatProfileTemplate(s.patientProfileTemplate || '', s.patientAge, s.sex) : (s.patientProfileTemplate || ''));
    const ageText = (s) => (s.patientAge !== undefined && s.patientAge !== null && s.patientAge !== '') ? (window.shortAge ? window.shortAge(s.patientAge) : `${s.patientAge}`) : '';

    const SHEET_CSS = 'body{font-family:Arial,sans-serif;color:#0f172a;margin:0;padding:18px;max-width:1000px}h1{color:#0369a1;margin:0 0 2px;font-size:1.5rem}h2{font-size:1.05rem;margin:0 0 6px;color:#334155}h3{margin:0 0 4px;font-size:.95rem;color:#0f172a}.tags span{display:inline-block;border:1px solid #cbd5e1;border-radius:4px;padding:1px 6px;margin-right:4px;font-size:.75rem;color:#334155}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.card{border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;margin-bottom:8px;break-inside:avoid}table{width:100%;border-collapse:collapse;font-size:.82rem}th,td{text-align:left;vertical-align:top;padding:3px 6px;border-bottom:1px solid #e2e8f0}th{color:#475569;font-size:.68rem;text-transform:uppercase}ul{margin:0;padding-left:18px}li{margin:1px 0}p{margin:2px 0}.muted{color:#64748b;font-size:.72rem}.lines div{border-bottom:1px solid #cbd5e1;height:22px}.page{page-break-after:always}.page:last-child{page-break-after:auto}.restricted{color:#92400e;font-size:.75rem}.red{color:#b91c1c;font-weight:bold}@media print{body{padding:0}}';

    const card = (title, inner) => inner ? `<div class="card"><h3>${esc(title)}</h3>${inner}</div>` : '';
    const ul = (items) => { const a = list(items); return a.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''; };

    const runSheetHtml = (s, opts) => {
        const o = opts || {};
        const brief = s.instructorBrief || {};
        const N = (s.id && window.PATIENT_NOTES && window.PATIENT_NOTES[s.id]) || null;
        const fill = (t) => (window.PatientNotes && window.PatientNotes.fillText) ? window.PatientNotes.fillText(t, s) : String(t);
        const evo = s.evolution || {};
        const cues = cuesFor(s);
        const ms = s.markScheme || null;
        const who = [s.patientName, [ageText(s), s.sex].filter(Boolean).join(' ')].filter(Boolean).join(', ');
        const wf = s.wetflag;
        const invs = Object.keys(s.investigations || {}).concat(s.ecg ? ['ecg'] : [], s.vbg ? ['blood gas'] : []);
        const INV_NAMES = { chestXray: 'chest X-ray', ct: 'CT', pocus: 'POCUS', urine: 'urine', ecg: 'ECG' };
        const objectives = list(brief.debriefPoints || brief.learningObjectives || s.learningObjectives);
        const startObs = obsText(s.vitals || s.vitalsMod);
        const left = [
            card('Patient', `<p><b>${esc(who || 'Patient')}</b>${wf && wf.weight ? `, ${esc(wf.weight)} kg` : ''}</p>${s.presentingComplaint ? `<p>Presenting: ${esc(s.presentingComplaint)}</p>` : ''}<p>${esc(profileOf(s))}</p><p><b>PMH:</b> ${esc(list(s.pmh).join(', ') || 'Nil')} · <b>Medicines:</b> ${esc(list(s.dhx).join(', ') || 'Nil')} · <b>Allergies:</b> <span class="red">${esc(list(s.allergies).join(', ') || 'NKDA')}</span></p>`),
            card('Obs', `${startObs ? `<p><b>Start:</b> ${esc(startObs)}</p>` : ''}${evo.improved && obsText(evo.improved.vitals) ? `<p><b>Better:</b> ${esc(obsText(evo.improved.vitals))}</p>` : ''}${evo.deteriorated && obsText(evo.deteriorated.vitals) ? `<p><b>Worse:</b> ${esc(obsText(evo.deteriorated.vitals))}</p>` : ''}${s.deterioration && s.deterioration.active ? `<p class="muted">Drifts worse by itself (${esc(s.deterioration.type || 'general')}) until steadied${list(s.stabilisers).length ? ' by: ' + esc(list(s.stabilisers).map(label).join(', ')) : ''}.</p>` : ''}`),
            wf ? card('WETFLAG', `<p>Weight ${esc(wf.weight)} kg · Energy ${esc(wf.energy)} J · Tube ${esc(wf.tube)} · Fluids ${esc(wf.fluids)} ml · Lorazepam ${esc(wf.lorazepam)} mg · Adrenaline ${esc(wf.adrenaline)} mcg · Glucose 10% ${esc(wf.glucose)} ml</p>`) : '',
            card('Timed prompts', cues.length ? `<table><tbody>${cues.map(c => `<tr><td style="width:52px;font-family:monospace;">${esc(clock(c.at))}</td><td>${c.who ? `<b>${esc(c.who)}:</b> ` : ''}${esc(c.text)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">None set. Add your own from Prompts on the controller.</p>'),
            card('Kit and set-up', `${list(s.equipment).length ? `<p>${esc(list(s.equipment).join(', '))}</p>` : ''}${list(s.setupKit).length ? `<p><b>Already on the patient:</b> ${esc(list(s.setupKit).map(label).join(', '))}</p>` : ''}${invs.length ? `<p><b>Results ready to show:</b> ${esc(invs.map(k => INV_NAMES[k] || k).join(', '))}</p>` : ''}`)
        ].join('');
        const right = [
            card('How it runs', `${brief.progression ? `<p>${esc(brief.progression)}</p>` : ''}${N && list(N.timeline).length ? ul(list(N.timeline).map(fill)) : ''}`),
            N && (N.says || N.exam) ? card('If asked / examination', `${list(N.says).length ? ul(list(N.says).map(fill)) : ''}${list(N.exam).length ? ul(list(N.exam).map(fill)) : ''}`) : '',
            card('Expected actions', `${ul(brief.interventions)}${list(s.recommendedActions).length ? `<p class="muted">Marked on: ${esc(list(s.recommendedActions).map(label).join(', '))}</p>` : ''}`),
            card('Learning objectives', ul(objectives)),
            ms && list(ms.debriefPoints).length ? card('Debrief points', ul(ms.debriefPoints)) : ''
        ].join('');
        const stageRows = window.SimStages ? window.SimStages.stagesText(s) : [];
        const stagesCard = stageRows.length ? card('Stages (the simulator moves through these by itself)', `${s.stagesFigures === 'proposed' ? '<p class="muted">Stage obs and timings are the simulator\'s own teaching figures, not taken from a guideline.</p>' : ''}<table><thead><tr><th>Stage</th><th>Obs it moves to</th><th>Moves on to</th></tr></thead><tbody>${stageRows.map(r => `<tr><td><b>${r.n}. ${esc(r.name)}</b>${r.note ? `<br>${esc(r.note)}` : ''}${r.says ? `<br>Says: "${esc(r.says)}"` : ''}</td><td>${esc([r.rhythm, r.vitals].filter(Boolean).join('; ')) || 'as before'}</td><td>${r.next.length ? r.next.map(x => esc(x)).join('<br>') : 'Only if you choose it, or last stage'}</td></tr>`).join('')}</tbody></table>`) : '';
        const pathway = ms && list(ms.pathway).length ? card('Facilitator pack: stages', `<table><thead><tr><th>${esc((ms.pathwayHeadings && ms.pathwayHeadings.role) || 'Stage')}</th><th>${esc((ms.pathwayHeadings && ms.pathwayHeadings.findings) || 'Findings')}</th><th>${esc((ms.pathwayHeadings && ms.pathwayHeadings.actions) || 'Actions')}</th></tr></thead><tbody>${list(ms.pathway).map(p => `<tr><td>${esc(p.role)}</td><td>${esc(p.findings).replace(/\n/g, '<br>')}</td><td>${esc(p.actions).replace(/\n/g, '<br>')}</td></tr>`).join('')}</tbody></table>`) : '';
        const notes = `<div class="card"><h3>Faculty notes and system issues</h3><div class="lines"><div></div><div></div><div></div><div></div></div></div>`;
        return `<div class="page"><h1>${esc(s.title || 'Scenario')}</h1><div class="tags">${[s.category, s.ageRange, s.acuity].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('')}<span>Facilitator run sheet</span></div>${s.course ? '<p class="restricted">Restricted course material. For use on the course only; do not copy or share.</p>' : ''}${o.example ? '<p class="muted">Name, age and some details are chosen when the scenario loads, so they may differ from this sheet.</p>' : ''}<div class="grid" style="margin-top:8px;"><div>${left}</div><div>${right}</div></div>${stagesCard}${pathway}${notes}<p class="muted">EM Evidence simulator · teaching aid · check doses against current local and national guidance.</p></div>`;
    };

    const openPrint = (title, body) => {
        const html = `<!DOCTYPE html><html lang="en-GB"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>${SHEET_CSS}</style></head><body>${body}</body></html>`;
        const w = window.open('', '_blank');
        if (!w || !w.document) { window.alert('The browser blocked the print window. Allow pop-ups for this site and try again.'); return null; }
        w.document.open(); w.document.write(html); w.document.close();
        const go = () => { try { w.focus(); w.print(); } catch (e) {} };
        if (w.document.readyState === 'complete') setTimeout(go, 300); else w.addEventListener('load', () => setTimeout(go, 300));
        return w;
    };
    const printRunSheet = (s, opts) => {
        countUsage('runsheet_printed', s && (s.id || s.title));
        return openPrint(`Run sheet: ${s.title || 'Scenario'}`, runSheetHtml(s, opts));
    };

    // A library entry is a template: make an example patient from it, as Load would.
    const exampleOf = (base) => {
        try { return window.generatePatientFromTemplate ? window.generatePatientFromTemplate(base, {}) : base; } catch (e) { return base; }
    };

    const RunSheetButton = ({ scenario, className, example }) => {
        const { Button, Lucide } = window;
        if (!scenario) return null;
        return <Button variant="outline" onClick={() => printRunSheet(example ? exampleOf(scenario) : scenario, { example })} data-testid="print-run-sheet"
                       title="Print a one-page run sheet for faculty: patient, obs, timed prompts, expected actions, objectives" className={className || 'h-8 px-3 text-xs'}><Lucide icon="printer" className="w-3 h-3 mr-1"/> Run sheet</Button>;
    };

    // =============================================================================================
    // SESSION PLAN
    // =============================================================================================
    const PLAN_KEY = 'emsim.sessionPlan';
    const emptyPlan = () => ({ title: 'Simulation teaching', date: '', start: '09:00', brief: 10, items: [] });
    const getPlan = () => { const p = lsGet(PLAN_KEY, null); return p && Array.isArray(p.items) ? { ...emptyPlan(), ...p } : emptyPlan(); };
    const setPlan = (p) => { lsSet(PLAN_KEY, p); try { window.dispatchEvent(new CustomEvent('emsim-plan-change')); } catch (e) {} };
    const addToPlan = (s) => {
        if (!s || !s.id) return;
        const p = getPlan();
        if (p.items.length >= 20) { window.alert('A session plan holds up to 20 scenarios.'); return; }
        p.items.push({ id: s.id, title: s.title, sim: 15, debrief: 20 });
        setPlan(p);
    };
    const usePlan = () => {
        const [plan, set] = useState(getPlan);
        useEffect(() => { const f = () => set(getPlan()); window.addEventListener('emsim-plan-change', f); return () => window.removeEventListener('emsim-plan-change', f); }, []);
        return plan;
    };
    const toMin = (hhmm) => { const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    const planRows = (plan) => {
        let t = toMin(plan.start);
        const rows = [];
        const add = (len, what) => { rows.push({ from: t === null ? '' : hhmm(t), to: t === null ? '' : hhmm(t + len), len, what }); if (t !== null) t += len; };
        if (Number(plan.brief) > 0) add(Number(plan.brief), { kind: 'brief' });
        plan.items.forEach((it, i) => { add(Number(it.sim) || 0, { kind: 'sim', it, n: i + 1 }); add(Number(it.debrief) || 0, { kind: 'debrief', it, n: i + 1 }); });
        return rows;
    };
    const planHtml = (plan) => {
        const rows = planRows(plan).filter(r => r.len > 0).map(r => {
            const what = r.what.kind === 'brief' ? 'Welcome, pre-brief and orientation to the room and kit'
                : r.what.kind === 'sim' ? `<b>${esc(r.what.n)}. ${esc(r.what.it.title)}</b>` : `Debrief ${esc(r.what.n)}`;
            return `<tr><td style="font-family:monospace;white-space:nowrap;">${esc(r.from)}${r.to ? '&ndash;' + esc(r.to) : ''}</td><td>${esc(r.len)} min</td><td>${what}</td><td style="width:30%;"></td></tr>`;
        }).join('');
        return `<div class="page"><h1>${esc(plan.title || 'Simulation teaching')}</h1><p>${plan.date ? esc(new Date(plan.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) + ' · ' : ''}${esc(plan.items.length)} scenario${plan.items.length === 1 ? '' : 's'}</p><table style="margin-top:8px;"><thead><tr><th>Time</th><th>Length</th><th>What</th><th>Faculty / notes</th></tr></thead><tbody>${rows}</tbody></table><div class="card" style="margin-top:12px;"><h3>Pre-brief checklist</h3><ul><li>Introductions, names and roles; who the faculty and actors are</li><li>Confidentiality and a safe space to learn; this is not an assessment unless stated</li><li>What is real and what is simulated: the manikin, the monitor, drugs, how to ask for results</li><li>How to call for help and how to stop for a real emergency</li><li>Patient screens joined and tested; sound on; Wi-Fi checked</li></ul></div><div class="card"><h3>System issues found today</h3><div class="lines"><div></div><div></div><div></div></div></div><p class="muted">EM Evidence simulator · session plan</p></div>`;
    };
    const printPlan = (withSheets) => {
        countUsage('plan_printed');
        const plan = getPlan();
        if (!plan.items.length) { window.alert('Add scenarios to the plan first.'); return; }
        const sheets = withSheets ? plan.items.map(it => {
            const base = (window.ALL_SCENARIOS || []).find(s => s.id === it.id);
            return base ? runSheetHtml(exampleOf(base), { example: true }) : '';
        }).join('') : '';
        openPrint(plan.title || 'Session plan', planHtml(plan) + sheets);
    };

    const SessionPlanPanel = () => {
        const { Button, Lucide } = window;
        const plan = usePlan();
        const [open, setOpen] = useState(false);
        const up = (patch) => setPlan({ ...plan, ...patch });
        const upItem = (i, patch) => setPlan({ ...plan, items: plan.items.map((x, j) => j === i ? { ...x, ...patch } : x) });
        const move = (i, d) => { const a = plan.items.slice(); const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setPlan({ ...plan, items: a }); };
        const rows = planRows(plan);
        const end = rows.length ? rows[rows.length - 1].to : '';
        const num = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
        return (
            <section className="mb-3 bg-slate-900/70 border border-slate-600 rounded-lg" data-testid="session-plan">
                <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full flex items-center justify-between gap-2 p-3 text-left">
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-200"><Lucide icon="list" className="w-4 h-4 text-sky-400"/> Session plan
                        <span className="text-xs font-normal text-slate-400">{plan.items.length ? `${plan.items.length} scenario${plan.items.length === 1 ? '' : 's'}${end ? ` · ${plan.start} to ${end}` : ''}` : 'Plan a teaching session: press + Plan on any scenario'}</span></span>
                    <Lucide icon={open ? 'chevron-down' : 'chevron-right'} className="w-4 h-4 text-slate-400"/>
                </button>
                {open && (
                    <div className="px-3 pb-3 space-y-2">
                        <div className="flex flex-wrap gap-2 items-end">
                            <label className="text-[10px] uppercase font-bold text-slate-400 flex-1 min-w-[10rem]">Title<input value={plan.title} onChange={e => up({ title: e.target.value.slice(0, 80) })} className="block w-full mt-0.5 bg-slate-800 border border-slate-600 rounded px-2 py-1.5 text-sm text-white"/></label>
                            <label className="text-[10px] uppercase font-bold text-slate-400">Date<input type="date" value={plan.date} onChange={e => up({ date: e.target.value })} className="block mt-0.5 bg-slate-800 border border-slate-600 rounded px-2 py-1.5 text-sm text-white"/></label>
                            <label className="text-[10px] uppercase font-bold text-slate-400">Start<input type="time" value={plan.start} onChange={e => up({ start: e.target.value })} data-testid="plan-start" className="block mt-0.5 bg-slate-800 border border-slate-600 rounded px-2 py-1.5 text-sm text-white"/></label>
                            <label className="text-[10px] uppercase font-bold text-slate-400">Pre-brief (min)<input type="number" min="0" max="60" value={plan.brief} onChange={e => up({ brief: num(e.target.value, 60) })} className="block w-20 mt-0.5 bg-slate-800 border border-slate-600 rounded px-2 py-1.5 text-sm text-white"/></label>
                        </div>
                        {plan.items.length === 0 && <div className="text-xs text-slate-400">No scenarios yet. Press <b>+ Plan</b> beside a scenario in the library.</div>}
                        {plan.items.map((it, i) => (
                            <div key={i} className="flex flex-wrap items-center gap-2 bg-slate-800 border border-slate-700 rounded p-2" data-testid="plan-item">
                                <span className="font-mono text-xs text-slate-400 w-10">{(rows.find(r => r.what.kind === 'sim' && r.what.n === i + 1) || {}).from || ''}</span>
                                <span className="flex-1 min-w-[10rem] text-sm text-white">{i + 1}. {it.title}</span>
                                <label className="text-[10px] text-slate-400">Sim<input type="number" min="0" max="120" value={it.sim} onChange={e => upItem(i, { sim: num(e.target.value, 120) })} aria-label={`Minutes of simulation for ${it.title}`} className="ml-1 w-14 bg-slate-900 border border-slate-600 rounded px-1 py-1 text-xs text-white"/></label>
                                <label className="text-[10px] text-slate-400">Debrief<input type="number" min="0" max="120" value={it.debrief} onChange={e => upItem(i, { debrief: num(e.target.value, 120) })} aria-label={`Minutes of debrief for ${it.title}`} className="ml-1 w-14 bg-slate-900 border border-slate-600 rounded px-1 py-1 text-xs text-white"/></label>
                                <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="min-h-[36px] px-2 rounded border border-slate-600 text-slate-300 text-xs">&uarr;</button>
                                <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="min-h-[36px] px-2 rounded border border-slate-600 text-slate-300 text-xs">&darr;</button>
                                <button type="button" aria-label={`Remove ${it.title}`} onClick={() => setPlan({ ...plan, items: plan.items.filter((_, j) => j !== i) })} className="min-h-[36px] px-2 rounded border border-slate-600 text-slate-300 text-xs"><Lucide icon="x" className="w-3 h-3"/></button>
                            </div>
                        ))}
                        {plan.items.length > 0 && (
                            <div className="flex flex-wrap gap-2 justify-end">
                                <Button variant="secondary" onClick={() => { if (window.confirm('Clear the session plan?')) setPlan({ ...plan, items: [] }); }} className="h-9 px-3 text-xs">Clear</Button>
                                <Button variant="outline" onClick={() => printPlan(false)} data-testid="plan-print" className="h-9 px-3 text-xs"><Lucide icon="printer" className="w-3 h-3 mr-1"/> Print plan</Button>
                                <Button onClick={() => printPlan(true)} data-testid="plan-print-all" className="h-9 px-3 text-xs"><Lucide icon="printer" className="w-3 h-3 mr-1"/> Plan and run sheets</Button>
                            </div>
                        )}
                    </div>
                )}
            </section>
        );
    };

    // =============================================================================================
    // NETWORK CHECK
    // =============================================================================================
    const runNetworkCheck = (sessionID) => new Promise((resolve) => {
        const out = { online: navigator.onLine !== false, device: !!(window.SimLink && window.SimLink.isDevice()), connected: false, ms: null, error: null };
        if (out.device) { resolve(out); return; }
        if (!window.db || typeof window.db.ref !== 'function') { out.error = 'The database did not load on this device.'; resolve(out); return; }
        let finished = false;
        const done = () => { if (finished) return; finished = true; try { ref.off('value', onConn); } catch (e) {} resolve(out); };
        const timer = setTimeout(() => { out.error = out.error || 'No answer from the live database within 10 seconds.'; done(); }, 10000);
        const ref = window.db.ref('.info/connected');
        const onConn = (snap) => {
            if (!snap || snap.val() !== true || out.connected) return;
            out.connected = true;
            const code = /^[A-Z0-9]{6}$/.test(String(sessionID || '')) ? sessionID : 'ZZZZZZ';
            const t0 = performance.now();
            Promise.resolve(window.db.ref(`sessions/${code}/netcheck`).once('value'))
                .then(() => { out.ms = Math.round(performance.now() - t0); }, (e) => { out.error = 'Connected, but a read was refused: ' + (e && e.message ? e.message : 'unknown error'); })
                .then(() => { clearTimeout(timer); done(); });
        };
        try { ref.on('value', onConn); } catch (e) { out.error = 'Could not start the check.'; clearTimeout(timer); done(); }
    });
    const verdictOf = (r) => {
        if (!r) return null;
        if (r.device) return { tone: 'sky', head: 'Linked on this device only', text: 'The same-device link is on, so only screens in this browser on this device can join. Turn it off under Screens to test the internet link.' };
        if (r.connected && r.ms !== null) {
            if (r.ms < 400) return { tone: 'emerald', head: `Good: the live database answered in ${r.ms} ms`, text: 'Tablets and phones on this network should link and keep up.' };
            if (r.ms < 1500) return { tone: 'amber', head: `Usable but slow: ${r.ms} ms`, text: 'Screens will link, with a short delay after each change. Try the check again; if it stays slow, consider a phone hotspot.' };
            return { tone: 'red', head: `Very slow: ${r.ms} ms`, text: 'Screens may lag well behind the controller. A phone hotspot, or one laptop with a TV or projector on the same-device link, will be more reliable.' };
        }
        return { tone: 'red', head: r.online ? 'This network does not reach the live database' : 'This device is offline', text: `${r.error ? r.error + ' ' : ''}Hospital and guest Wi-Fi sometimes block it. Options: a phone hotspot; or run everything on one laptop with the monitor on a TV or projector and press Link on this device only under Screens.` };
    };
    const NetworkCheck = ({ sessionID }) => {
        const [busy, setBusy] = useState(false);
        const [result, setResult] = useState(null);
        const run = () => { setBusy(true); setResult(null); runNetworkCheck(sessionID).then(r => { setResult(r); setBusy(false); }); };
        const v = verdictOf(result);
        const tones = { emerald: 'border-emerald-600 bg-emerald-950/40 text-emerald-200', amber: 'border-amber-500 bg-amber-950/40 text-amber-200', red: 'border-red-600 bg-red-950/40 text-red-200', sky: 'border-sky-600 bg-sky-950/40 text-sky-200' };
        return (
            <div className="flex flex-col gap-2" data-testid="network-check">
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={run} disabled={busy} data-testid="network-check-run"
                            className="h-9 px-3 rounded font-bold text-xs flex items-center gap-1.5 border border-slate-600 text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-60">
                        <window.Lucide icon={busy ? 'loader-2' : 'wifi'} className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`}/> {busy ? 'Checking the network…' : 'Will this network work?'}
                    </button>
                    {!result && !busy && <span className="text-[11px] text-slate-400">Checks that this device can reach the live database that links the screens, and how fast.</span>}
                </div>
                {v && (
                    <div role="status" data-testid="network-check-result" className={`rounded border p-2 text-xs ${tones[v.tone]}`}>
                        <div className="font-bold">{v.head}</div>
                        <div className="opacity-90">{v.text}</div>
                        <div className="opacity-70 mt-1">Test each device (controller, monitor, defib) on the Wi-Fi it will use on the day.</div>
                    </div>
                )}
            </div>
        );
    };

    window.RunAids = {
        cuesFor, addMine, removeMine, parseClock, clock,
        ToolbarTools, issuesFrom, issuesText, DebriefIssues, issuesReportHtml,
        TEAM_ELEMENTS, getTeam, TeamSkills, teamReportHtml,
        USAGE, countUsage, countsOff, catCounter, countRunStart, feedbackUrl, cleanFeedback, FeedbackForm, DebriefFeedback,
        runSheetHtml, printRunSheet, RunSheetButton, exampleOf,
        getPlan, setPlan, addToPlan, planRows, planHtml, printPlan, SessionPlanPanel,
        runNetworkCheck, verdictOf, NetworkCheck
    };
})();
