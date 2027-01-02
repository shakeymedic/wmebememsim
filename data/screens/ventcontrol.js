// THE FACILITATOR'S VENTILATOR CONTROLS (phase 3 of the ventilator plan), used by the controller's
// Ventilator section (data/screens/livesim.js).
//
//   VentPatientPanel  the patient side, shared by every ventilator in the session (live.vent): the
//                     lung adjustments (the trainer's Lungs panel), the injected problems, and
//                     Education / Assessment.
//   VentRemotePanel   one ventilator's remote control (sessions/<CODE>/ventCmd): power, start and
//                     standby, mode, every setting and alarm limit of the current mode, silence,
//                     O2 enrichment, screen lock and a fresh ventilator. Changes appear on the transport ventilator as a
//                     colleague's would and are logged as the facilitator's.
(() => {
    const { useState } = React;
    const VP = window.VENT_PROFILES;

    const Step = ({ label, onDown, onUp, disabled, children }) => (
        <div className="flex items-center gap-1">
            <button type="button" aria-label={`${label} down`} disabled={disabled} onClick={onDown}
                    className="w-11 h-11 rounded bg-slate-700 text-white font-bold touch-manipulation disabled:opacity-30">{'−'}</button>
            {children}
            <button type="button" aria-label={`${label} up`} disabled={disabled} onClick={onUp}
                    className="w-11 h-11 rounded bg-slate-700 text-white font-bold touch-manipulation disabled:opacity-30">+</button>
        </div>
    );
    const Seg = ({ label, options, value, onChange }) => (
        <div className="flex gap-1" role="group" aria-label={label}>
            {options.map(([v, text]) => (
                <button key={text} type="button" aria-pressed={value === v} onClick={() => { if (value !== v) onChange(v); }}
                        className={`px-2 min-h-[2.75rem] rounded border text-xs font-bold touch-manipulation ${value === v ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-900 border-slate-600 text-slate-300'}`}>{text}</button>
            ))}
        </div>
    );
    const fmtNum = (v) => Math.round(v * 10) / 10;

    // ---- the patient: lungs, problems, Education / Assessment ---------------------------------
    const VentPatientPanel = ({ sim, cfg, addLogEntry }) => {
        if (!VP) return null;
        const base = VP.profiles[cfg.profile] || VP.profiles.normal;
        const lung = VP.lungFor({ profile: cfg.profile, breathing: cfg.breathing });
        const adj = cfg.lung || {};
        const probs = VP.probList(cfg.probs);
        const setCfg = (payload) => sim.dispatch({ type: 'SET_VENT_CONFIG', payload });
        const stepLung = (k, dir) => {
            const d = VP.LUNG_ADJ[k];
            const cur = adj[k] !== undefined && adj[k] !== null ? adj[k] : d.def(base);
            const v = Math.min(d.max, Math.max(d.min, Math.round((cur + dir * d.step) * 10) / 10));
            if (v === cur) return;
            setCfg({ lung: { [k]: v } });
            addLogEntry(`Ventilator lungs: ${d.name.toLowerCase()} ${fmtNum(v)}${d.unit === '%' ? '%' : ' ' + d.unit} (facilitator)`, 'system');
        };
        const toggleProb = (p) => {
            const on = probs.indexOf(p.id) === -1;
            setCfg({ probs: on ? probs.concat(p.id) : probs.filter(id => id !== p.id) });
            addLogEntry(on ? `Ventilator problem injected: ${p.label} (facilitator)` : `Ventilator problem fixed: ${p.label} (facilitator)`, on ? 'warning' : 'system');
        };
        return (
            <div className={'flex flex-col gap-2' + (VP.isAnaes(VP.modelOf(cfg.model)) ? ' order-first' : '')} data-testid="vent-patient">
                <div className="flex items-center justify-between gap-2">
                    <span className="whitespace-nowrap text-slate-400 uppercase font-bold text-[10px]">{VP.isAnaes(VP.modelOf(cfg.model)) ? 'On the anaesthetic machine' : 'On the ventilator'}</span>
                    <Seg label="Education or Assessment" value={cfg.assess === true}
                         options={[[false, 'Education'], [true, 'Assessment']]}
                         onChange={(v) => { setCfg({ assess: v }); addLogEntry(v ? 'Ventilator: Assessment (no alarm help on the screen) (facilitator)' : 'Ventilator: Education (alarm help on the screen) (facilitator)', 'system'); }} />
                </div>
                {!VP.isAnaes(VP.modelOf(cfg.model)) && VP.modelOf(cfg.model) !== 'oxylog' ? (
                    <div className="flex items-center justify-between gap-2" data-testid="vent-simple">
                        <span className="text-slate-300 text-[10px]" title="Simple shows big buttons for CPAP, NIV, NIV-ST, high-flow O2, pressure support, PSIMV, pressure control and volume control, with large − and + for the main settings, instead of the full ventilator.">Ventilator screen</span>
                        <Seg label="Ventilator screen: full or simple" value={cfg.simple === true}
                             options={[[false, 'Full'], [true, 'Simple']]}
                             onChange={(v) => { setCfg({ simple: v }); addLogEntry(v ? 'Ventilator: simple mode (big mode buttons on the screen) (facilitator)' : 'Ventilator: full ventilator on the screen (facilitator)', 'system'); }} />
                    </div>
                ) : (
                    <div className="text-[10px] text-slate-500" data-testid="vent-simple">Simple mode is for the first transport ventilator and the ICU ventilator, not the anaesthetic machine or the second transport ventilator.</div>
                )}
                {/* an anaesthetic machine has one list of events, in the machine panel (23 Dec 2026 review) */}
                {!VP.isAnaes(VP.modelOf(cfg.model)) && <div data-testid="vent-problems">
                    <div className="flex items-center justify-between">
                        <span className="text-slate-400 uppercase font-bold text-[10px]">{VP.isAnaes(VP.modelOf(cfg.model)) ? 'Events (press to start, press again to end)' : 'Problems (press again to fix)'}</span>
                        {probs.length > 0 && <button type="button" className="px-3 min-h-[2.75rem] rounded bg-emerald-700 text-white text-xs font-bold touch-manipulation"
                                onClick={() => { setCfg({ probs: [] }); addLogEntry('Ventilator problems: all fixed (facilitator)', 'system'); }}>Fix all</button>}
                    </div>
                    {VP.PROBLEM_GROUPS.map(([group, ids]) => (
                        <div key={group} className="mt-1">
                            <div className="text-[9px] uppercase text-slate-500 font-bold">{group}</div>
                            <div className="grid grid-cols-2 gap-1">
                                {ids.map(id => VP.PROBLEMS.find(x => x.id === id)).filter(Boolean).map(p => {
                                    const on = probs.indexOf(p.id) !== -1;
                                    return (
                                        <button key={p.id} type="button" aria-pressed={on} onClick={() => toggleProb(p)} title={VP.PROBLEM_SIGNS[p.id] || undefined}
                                                className={`text-left px-2 py-2 min-h-[2.75rem] rounded border text-xs leading-tight touch-manipulation ${on ? 'bg-red-800 border-red-400 text-white font-bold' : 'bg-slate-900 border-slate-600 text-slate-200'}`}>
                                            {on ? 'Fix: ' : ''}{p.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                    {probs.filter(id => VP.PROBLEM_SIGNS[id]).length > 0 && (
                        <div className="mt-1 flex flex-col gap-0.5 text-[10px] text-amber-200" data-testid="vent-problem-signs">
                            {probs.filter(id => VP.PROBLEM_SIGNS[id]).map(id => (
                                <div key={id}><span className="font-bold">{VP.PROBLEMS.find(x => x.id === id).label}:</span> {VP.PROBLEM_SIGNS[id]}</div>
                            ))}
                        </div>
                    )}
                    {probs.indexOf('plug') !== -1 && sim.applyIntervention && (
                        <button type="button" className="mt-1 w-full px-2 min-h-[2.75rem] rounded bg-emerald-700 text-white text-xs font-bold touch-manipulation"
                                onClick={() => sim.applyIntervention('Bronchoscopy')}>Bronchoscopy done: clear the plug</button>
                    )}
                    {probs.indexOf('endo') !== -1 && sim.applyIntervention && (
                        <button type="button" className="mt-1 w-full px-2 min-h-[2.75rem] rounded bg-emerald-700 text-white text-xs font-bold touch-manipulation"
                                onClick={() => sim.applyIntervention('TubeWithdraw')}>Tube pulled back: fix the endobronchial tube</button>
                    )}
                </div>}
                <details>
                    <summary className="cursor-pointer text-slate-300 font-bold">Lungs{VP.LUNG_ORDER.filter(k => adj[k] !== undefined).length ? ' (adjusted)' : ''}</summary>
                    <div className="flex flex-col gap-1 mt-1">
                        {VP.LUNG_ORDER.map(k => {
                            const d = VP.LUNG_ADJ[k];
                            const v = adj[k] !== undefined && adj[k] !== null ? adj[k] : d.def(base);
                            const off = k === 'e' && lung.sedated;
                            return (
                                <div key={k} className="flex items-center justify-between gap-2">
                                    <span className={off ? 'text-slate-500' : ''}>{d.name}</span>
                                    <Step label={d.name} disabled={off} onDown={() => stepLung(k, -1)} onUp={() => stepLung(k, 1)}>
                                        <span className="w-20 text-center font-mono text-white" data-testid={`vent-lung-${k}`}>{fmtNum(v)}<span className="text-[9px] text-slate-400 ml-0.5">{d.unit}</span></span>
                                    </Step>
                                </div>
                            );
                        })}
                        {VP.LUNG_ORDER.filter(k => adj[k] !== undefined).length > 0 && (
                            <button type="button" className="self-start px-2 py-0.5 rounded bg-slate-700 text-white text-[10px] font-bold"
                                    onClick={() => { setCfg({ lung: null }); addLogEntry('Ventilator lungs reset to this patient (facilitator)', 'system'); }}>Reset lungs to this patient</button>
                        )}
                    </div>
                </details>
            </div>
        );
    };

    // ---- one ventilator: remote control ------------------------------------------------------
    const parseRows = (s) => { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
    const ValueRow = ({ row, kind, send }) => {
        const [k, label, value, shown, unit] = row;
        const [draft, setDraft] = useState(null);
        const commit = () => {
            if (draft === null) return;
            const n = Number(draft);
            setDraft(null);
            if (draft.trim() !== '' && Number.isFinite(n) && n !== value) send(kind, k, n);
        };
        const typed = k !== 'ie';
        return (
            <div className="flex items-center justify-between gap-2">
                <span>{label}</span>
                <Step label={label} onDown={() => send(kind + 'step', k, -1)} onUp={() => send(kind + 'step', k, 1)}>
                    {typed
                        ? <input aria-label={`${label} value`} inputMode="decimal" value={draft !== null ? draft : shown}
                                 onFocus={() => setDraft(String(value >= 99999 ? '' : value))} onChange={e => setDraft(e.target.value)}
                                 onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }}
                                 className="w-16 text-center font-mono bg-slate-900 border border-slate-600 rounded text-white" />
                        : <span className="w-16 text-center font-mono text-white">{shown}</span>}
                    <span className="w-12 text-[9px] text-slate-400">{unit}</span>
                </Step>
            </div>
        );
    };
    // ---- the anaesthetic machine: its own control panel -------------------------------------------
    // Built for a facilitator standing with a tablet or phone: every target is at least 44 px, the
    // things changed most (start, mode, fresh gas, vaporiser) come first, a held − or + repeats, a
    // value can be typed, and "Large controls" opens the same panel across the whole screen.
    // The hardware's state comes back in the mirror's numbers (scripts/a350/mirror.js: mon.vap,
    // mon.agk, mon.apl, mon.bagon, mon.bagrate, mon.ysl, mon.o2sw, mon.aux, mon.flush, mon.loops,
    // mon.ack); its commands are scripts/a350/hardware.js machineCommand.
    const AGENT_LIST = [['sev', 'Sevoflurane', [0, 1, 2, 3, 4, 6, 8]], ['iso', 'Isoflurane', [0, 0.5, 1, 1.5, 2, 3, 5]], ['des', 'Desflurane', [0, 3, 6, 9, 12, 18]]];
    const FG_KEYS = ['carrier', 'o2', 'fgf', 'agent'];   /* 'agent' is the second machine's on-screen vaporiser: the Vaporiser group sets it */
    // A − or + that repeats while it is held (after 0.4 s, then 6 a second).
    const HoldButton = ({ label, onStep, disabled, children }) => {
        const t = React.useRef(null);
        const step = React.useRef(onStep); step.current = onStep;   /* the newest value, while a hold repeats */
        const go = () => step.current();
        const stop = () => { if (t.current) { clearTimeout(t.current.a); clearInterval(t.current.b); t.current = null; } };
        React.useEffect(() => stop, []);
        const down = (e) => {
            if (disabled || (e.button !== undefined && e.button > 0)) return;
            stop(); go();
            const h = { a: null, b: null };
            h.a = setTimeout(() => { h.b = setInterval(go, 160); }, 400);
            t.current = h;
        };
        return (
            <button type="button" aria-label={label} disabled={disabled} onPointerDown={down} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
                    onClick={(e) => { if (e.detail === 0) go(); }} onContextMenu={(e) => e.preventDefault()}
                    className="flex-none w-11 h-11 rounded-lg bg-slate-700 active:bg-cyan-700 text-white text-2xl font-bold leading-none select-none touch-manipulation disabled:opacity-30">{children}</button>
        );
    };
    // One value: its name, a held-to-repeat − and +, the value (touch it to type one), and quick values.
    const BigRow = ({ label, shown, value, unit, onStep, onSet, presets, disabled, note }) => {
        const [draft, setDraft] = useState(null);
        const commit = () => {
            if (draft === null) return;
            const n = Number(draft); const txt = draft.trim();
            setDraft(null);
            if (txt !== '' && Number.isFinite(n) && n !== value) onSet(n);
        };
        return (
            <div className="flex flex-col gap-1" data-row={label}>
                <div className="flex items-center gap-2">
                    <span className="flex-1 min-w-0 text-xs text-slate-200 leading-tight">{label}{note ? <span className="block text-[10px] text-slate-400">{note}</span> : null}</span>
                    <HoldButton label={`${label} down`} disabled={disabled} onStep={() => onStep(-1)}>{'\u2212'}</HoldButton>
                    {onSet
                        ? <input aria-label={`${label} value`} inputMode="decimal" disabled={disabled} value={draft !== null ? draft : shown}
                                 onFocus={(e) => { setDraft(String(value >= 99999 ? '' : value)); const el = e.currentTarget; setTimeout(() => { try { el.select(); } catch (er) {} }, 0); }}
                                 onChange={e => setDraft(e.target.value)} onBlur={commit}
                                 onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }}
                                 className="flex-none w-20 h-11 text-center font-mono text-lg font-bold bg-slate-950 border border-slate-600 rounded-lg text-white disabled:opacity-40" />
                        : <span className="flex-none w-20 h-11 flex items-center justify-center font-mono text-lg font-bold bg-slate-950 border border-slate-700 rounded-lg text-white">{shown}</span>}
                    <HoldButton label={`${label} up`} disabled={disabled} onStep={() => onStep(1)}>+</HoldButton>
                    <span className="flex-none w-12 text-[10px] text-slate-400 leading-tight">{unit}</span>
                </div>
                {presets && (
                    <div className="flex flex-wrap gap-1 justify-end pr-14" role="group" aria-label={`${label} quick values`}>
                        {presets.map(([v, text]) => (
                            <button key={text} type="button" disabled={disabled} aria-pressed={value === v} onClick={() => onSet(v)}
                                    className={`min-w-[2.75rem] h-11 px-2 rounded-lg border text-xs font-bold touch-manipulation disabled:opacity-30 ${value === v ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-900 border-slate-600 text-slate-200'}`}>{text}</button>
                        ))}
                    </div>
                )}
            </div>
        );
    };
    const BigSeg = ({ label, options, value, onChange, disabled, cols }) => (
        <div className={`grid gap-1 ${cols || 'grid-cols-2'}`} role="group" aria-label={label}>
            {options.map(([v, text]) => (
                <button key={String(v)} type="button" disabled={disabled} aria-pressed={value === v} onClick={() => { if (value !== v) onChange(v); }}
                        className={`min-h-[2.75rem] px-2 py-1 rounded-lg border text-xs font-bold leading-tight touch-manipulation disabled:opacity-30 ${value === v ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-900 border-slate-600 text-slate-200'}`}>{text}</button>
            ))}
        </div>
    );
    const Group = ({ title, hint, children, testid }) => (
        <section className="rounded-lg border border-slate-700 bg-slate-900/70 p-2 mb-3 flex flex-col gap-2 break-inside-avoid" data-testid={testid}>
            <h4 className="text-[11px] uppercase tracking-wide font-bold text-cyan-300 flex items-baseline justify-between gap-2"><span>{title}</span>{hint ? <span className="normal-case tracking-normal font-normal text-[10px] text-slate-400 text-right">{hint}</span> : null}</h4>
            {children}
        </section>
    );
    // One press puts an anaesthetic event in; a second press takes it out (treated). They are the
    // session's ventilator problems (live.vent.probs), so the machine, the room monitor and the log
    // all follow. What each does is in data/ventprofiles.js (PROBLEM_SIGNS) and data/engine-vent.js.
    const EVENT_SINCE = {};
    const MachineEvents = ({ sim, cfg, addLogEntry }) => {
        const probs = VP.probList(cfg && cfg.probs);
        const label = (id) => VP.ANAES_LABEL[id] || (VP.PROBLEMS.find(x => x.id === id) || {}).label || id;
        // One list: the anaesthetic events, then the lung and patient problems of the ventilator list that have no
        // anaesthetic name of their own (they used to sit in a second list under different names).
        const named = VP.ANAES_EVENTS.reduce((a, g) => a.concat(g[1]), []);
        const more = ['ptx', 'plug', 'trap', 'cough', 'apnoea', 'det'].filter(id => named.indexOf(id) === -1 && VP.PROBLEMS.some(x => x.id === id));
        const groups = VP.ANAES_EVENTS.concat(more.length ? [['Lungs and patient', more]] : []);
        const all = named.concat(more);
        const active = probs.filter(id => all.indexOf(id) !== -1);
        // How long each event has been running, by this screen's clock (an event already in when the screen opened
        // counts from then).
        Object.keys(EVENT_SINCE).forEach(id => { if (active.indexOf(id) === -1) delete EVENT_SINCE[id]; });
        active.forEach(id => { if (!EVENT_SINCE[id]) EVENT_SINCE[id] = Date.now(); });
        const [, setTick] = useState(0);
        React.useEffect(() => { if (!active.length) return undefined; const t = setInterval(() => setTick(n => n + 1), 1000); return () => clearInterval(t); }, [active.length]);
        const ran = (id) => { const sec = Math.max(0, Math.floor((Date.now() - (EVENT_SINCE[id] || Date.now())) / 1000)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
        const setProbs = (list) => sim.dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: list } });
        const toggle = (id) => {
            const on = probs.indexOf(id) === -1;
            setProbs(on ? probs.concat(id) : probs.filter(x => x !== id));
            if (addLogEntry) addLogEntry(on ? `Anaesthetic event started: ${label(id)} (facilitator)` : `Anaesthetic event ended: ${label(id)} (facilitator)`, on ? 'warning' : 'system');
        };
        return (
            <Group title="Events (one press)" testid="mc-events" hint={active.length ? `${active.length} running: press again to end` : 'Press again to end one'}>
                {groups.map(([group, ids]) => (
                    <div key={group} className="flex flex-col gap-1">
                        <div className="text-[10px] uppercase text-slate-400 font-bold">{group}</div>
                        <div className="grid grid-cols-2 gap-1">
                            {ids.map(id => {
                                const on = probs.indexOf(id) !== -1;
                                return (
                                    <button key={id} type="button" aria-pressed={on} data-event={id} onClick={() => toggle(id)}
                                            className={`min-h-[2.75rem] px-2 py-1 rounded-lg border text-xs font-bold leading-tight text-left touch-manipulation ${on ? 'bg-red-700 border-red-300 text-white' : 'bg-slate-900 border-slate-600 text-slate-200'}`}>
                                        {on ? 'End: ' : ''}{label(id)}{on && <span data-elapsed={id} className="block text-[10px] font-normal text-red-100">running {ran(id)}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ))}
                {active.length > 0 && (
                    <div className="flex flex-col gap-1 text-[11px] text-amber-200" data-testid="mc-event-signs">
                        {active.map(id => <div key={id}><span className="font-bold">{label(id)}:</span> {VP.PROBLEM_SIGNS[id] || ''}{VP.ANAES_TREAT[id] && window.INTERVENTIONS ? <span className="text-emerald-300"> Ends when given: {VP.ANAES_TREAT[id].map(k => (window.INTERVENTIONS[k] || {}).label || k).join(', ')}.</span> : null}</div>)}
                        <button type="button" className="min-h-[2.75rem] px-3 rounded-lg bg-emerald-700 text-white text-xs font-bold touch-manipulation"
                                onClick={() => { setProbs(probs.filter(id => all.indexOf(id) === -1)); if (addLogEntry) addLogEntry('Anaesthetic events: all ended (facilitator)', 'system'); }}>End all events</button>
                    </div>
                )}
                <div className="text-[10px] text-slate-400">The patient's numbers follow while the machine is ventilating and linked to the monitor. The sizes and times are the simulator's own.</div>
            </Group>
        );
    };
    const MachinePanel = ({ sim, m, cfg, addLogEntry, first }) => {
        const [large, setLarge] = useState(false);
        const [sure, setSure] = useState(false);
        React.useEffect(() => {
            if (!large) return undefined;
            const esc = (e) => { if (e.key === 'Escape') setLarge(false); };
            window.addEventListener('keydown', esc);
            return () => window.removeEventListener('keydown', esc);
        }, [large]);
        React.useEffect(() => { if (!sure) return undefined; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
        // Switching off a machine that is ventilating a patient takes a second press within four seconds.
        const [offSure, setOffSure] = useState(false);
        React.useEffect(() => { if (!offSure) return undefined; const t = setTimeout(() => setOffSure(false), 4000); return () => clearTimeout(t); }, [offSure]);
        const send = (type, key, val) => sim.sendVentCommand(m.id, type, key, val);
        const mon = m.mon || {};
        const num = (k, d) => (Number.isFinite(Number(mon[k])) ? Number(mon[k]) : d);
        const on = m.state !== 'off', running = m.state === 'ventilating', ready = m.state === 'standby';
        const sv = parseRows(m.sv), lv = parseRows(m.lv);
        const row = (k) => sv.find(r => r[0] === k);
        const agent = AGENT_LIST[num('agk', 0)] || AGENT_LIST[0];
        const vap = num('vap', 0), apl = num('apl', 0), bagOn = num('bagon', 0) === 1, bagRate = num('bagrate', 12);
        const sealed = num('ysl', 0) === 1, addO2 = num('o2sw', 0) === 1, aux = num('aux', 0), flushing = num('flush', 0) === 1;
        const carrier = row('carrier'), fgO2 = row('o2'), fgf = row('fgf');
        const manual = m.mode === 'MAN';
        const alarms = String(m.alarms || '').split('|').filter(Boolean).map(a => { const i = a.indexOf(':'); return { p: a.slice(0, i), t: a.slice(i + 1) }; });
        const big = 'min-h-[2.75rem] px-3 py-1 rounded-lg text-sm font-bold leading-tight touch-manipulation disabled:opacity-30';
        const cell = (label, v, unit) => (
            <div key={label} className="rounded bg-black/60 px-1.5 py-1"><div className="text-[9px] uppercase text-slate-400 font-bold">{label}</div><div className="font-mono font-bold text-white text-sm">{Number.isFinite(Number(v)) && v !== null && v !== undefined ? v : '\u2014'}<span className="text-[9px] text-slate-400 font-normal ml-0.5">{unit}</span></div></div>
        );
        const setRow = (r, label, presets, note) => r && (
            <BigRow key={r[0]} label={label || r[1]} shown={r[3]} value={r[2]} unit={r[4]} disabled={!on} note={note}
                    onStep={(d) => send('setstep', r[0], d)} onSet={r[0] === 'ie' ? null : (v) => send('set', r[0], v)} presets={presets} />
        );
        const quiet = Math.round((Date.now() - Number(m.ts)) / 1000);
        const lost = quiet > 15 && (
            <div role="status" data-testid="mc-lost" className="rounded-lg bg-amber-500 text-black font-bold text-sm px-3 py-2">Machine not responding for {quiet} s: check its tablet and its connection. Buttons pressed now may not reach it.</div>
        );
        // The machine is its own device and does not stop when the simulation is paused: say so, so that nobody
        // expects its curves and alarms to freeze (23 Dec 2026 review).
        const st = sim.state || {};
        const paused = st.isRunning === false && Number(st.time) > 0 && !st.isFinished && on && (
            <div role="status" data-testid="mc-paused" className="rounded-lg bg-slate-700 text-slate-100 text-xs px-3 py-2 mb-2">Simulation paused: the patient's numbers hold still, but the machine keeps running, so its curves and alarms carry on. Put it in Standby if you want it quiet.</div>
        );
        const body = (
            <div className="[columns:17rem] gap-3" data-testid="mc-columns">
                {cfg && first !== false && <MachineEvents sim={sim} cfg={cfg} addLogEntry={addLogEntry} />}
                <Group title="Machine" testid="mc-machine" hint={`${({ off: 'Off', selftest: 'Starting', standby: 'Standby', ventilating: 'In use', ambient: 'Standby' })[m.state] || m.state}${on && m.label ? ' \u00b7 ' + m.label : ''}`}>
                    <div className="grid grid-cols-2 gap-1">
                        {running
                            ? <button type="button" className={`${big} bg-amber-500 text-black`} onClick={() => send('standby')}>Standby</button>
                            : <button type="button" className={`${big} bg-emerald-600 text-white`} disabled={!ready} onClick={() => send('start')}>Start therapy</button>}
                        <button type="button" data-testid="mc-power" className={`${big} ${offSure ? 'bg-red-600' : 'bg-slate-700'} text-white`}
                                onClick={() => { if (running && !offSure) { setOffSure(true); return; } setOffSure(false); send('power', null, on ? 0 : 1); }}>{offSure ? 'Press again to switch off' : on ? 'Switch off' : 'Switch on'}</button>
                        <button type="button" className={`${big} bg-slate-700 text-white`} disabled={!on} onClick={() => send('silence')}>Silence alarms 2 min</button>
                        <button type="button" className={`${big} ${num('ack', 0) === 1 ? 'bg-sky-600' : 'bg-slate-700'} text-white`} disabled={!on} onClick={() => send('alarmreset')}>Alarm reset</button>
                    </div>
                    {alarms.length > 0 && (
                        <div className="flex flex-wrap gap-1" data-testid="mc-alarms">
                            {alarms.map((a, i) => <span key={i} className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${a.p === 'hi' ? 'bg-red-700 text-white' : a.p === 'med' ? 'bg-amber-500 text-black' : 'bg-sky-700 text-white'}`}>{a.t}</span>)}
                        </div>
                    )}
                    {running && (
                        <div className="grid grid-cols-4 gap-1" data-testid="mc-readout">
                            {cell('Ppeak', mon.ppeak, 'cmH2O')}{cell('PEEP', mon.peep, 'cmH2O')}{cell('VTE', mon.vte, 'ml')}{cell('MV', mon.mv, 'l/min')}
                            {cell('RR', mon.ftot, '/min')}{cell('EtCO2', mon.etco2, 'kPa')}{cell('FiO2', Number.isFinite(mon.fio2) ? Math.round(mon.fio2) : null, '%')}{cell('EtO2', mon.eto2 > 0 ? Math.round(mon.eto2) : null, '%')}
                            {cell('Fi ' + agent[0], mon.fiag, '%')}{cell('Et ' + agent[0], Number.isFinite(mon.etag) ? Math.round(mon.etag * 10) / 10 : 0, '%')}{cell('xMAC', Number.isFinite(mon.xmac) ? mon.xmac.toFixed(1) : null, '')}{cell('FG flow', Number.isFinite(mon.fgf) ? Math.round(mon.fgf * 10) / 10 : null, 'l/min')}
                        </div>
                    )}
                </Group>
                <Group title="Mode" testid="mc-mode">
                    <BigSeg label="Machine mode" disabled={!on} value={m.mode} onChange={(v) => send('mode', v)} options={VP.modesFor(VP.modelOf(m.model))} />
                </Group>
                <Group title="Fresh gas" testid="mc-fg" hint={flushing ? 'O2+ is running' : null}>
                    <div className="grid grid-cols-3 gap-1">
                        <button type="button" className={`${big} bg-slate-700 text-white`} disabled={!on} onClick={() => { send('set', 'carrier', 0); send('set', 'o2', 100); send('set', 'fgf', 10); }}>100% O2 at 10 L/min</button>
                        <button type="button" className={`${big} bg-slate-700 text-white`} disabled={!on} onClick={() => { send('set', 'o2', 50); send('set', 'fgf', 1); }}>Low flow: 50% at 1 L/min</button>
                        <button type="button" className={`${big} ${flushing ? 'bg-emerald-600' : 'bg-slate-700'} text-white`} disabled={!on} onClick={() => send('flush', null, flushing ? 0 : 5)}>{flushing ? 'Stop O2+' : 'O2+ for 5 s'}</button>
                    </div>
                    {carrier && <BigSeg label="Carrier gas" disabled={!on} value={carrier[2]} onChange={(v) => send('set', 'carrier', v)} options={[[0, 'Carrier: Air'], [1, 'Carrier: N2O']]} />}
                    {setRow(fgO2, 'Fresh gas O2', [[30, '30'], [50, '50'], [80, '80'], [100, '100']])}
                    {setRow(fgf, 'Fresh gas flow', [[0.5, '0.5'], [1, '1'], [2, '2'], [6, '6'], [10, '10']])}
                </Group>
                <Group title="Vaporiser" testid="mc-vap" hint={running ? `End-tidal ${Number.isFinite(mon.etag) ? (Math.round(mon.etag * 10) / 10).toFixed(1) : '0.0'}% \u00b7 xMAC ${Number.isFinite(mon.xmac) ? mon.xmac.toFixed(1) : '0.0'}` : 'Agent reaches the patient once therapy has started'}>
                    <BigSeg label="Agent" value={agent[0]} onChange={(v) => send('agent', v)} options={AGENT_LIST.map(a => [a[0], a[1]])} cols="grid-cols-3" />
                    <BigRow label={VP.modelOf(m.model) === 'a350' ? `${agent[1]} dial` : `${agent[1]} setting`} shown={vap.toFixed(1)} value={vap} unit="%" onStep={(d) => send('vapstep', null, d)} onSet={(v) => send('vap', null, v)}
                            presets={agent[2].map(v => [v, v === 0 ? 'Off' : String(v)])} />
                </Group>
                {VP.modelOf(m.model) === 'flow' && (
                    <Group title="Automatic gas control" testid="mc-agc" hint={num('sco', 0) !== 1 ? 'Needs a passed System checkout' : num('agc', 0) === 1 ? (manual ? 'On, waiting for automatic ventilation' : 'On') : 'Off: the gas is set by hand'}>
                        <BigSeg label="Gas delivery" disabled={!on || num('sco', 0) !== 1} value={num('agc', 0) === 1} onChange={(v) => send('agc', null, v ? 1 : 0)} options={[[false, 'Manual gas control'], [true, 'Automatic (AGC)']]} />
                        <BigRow label={`Target end-tidal ${agent[1].toLowerCase()}`} shown={num('tet', -1) < 0 ? 'Off' : num('tet', 0).toFixed(1)} value={num('tet', -1)} unit="%" disabled={!on}
                                onStep={(d) => { const t = num('tet', -1), lo = agent[0] === 'des' ? 1 : 0.3; send('agcset', 'tet', d > 0 ? (t < 0 ? 0 : t === 0 ? lo : Math.min(num('tetmax', 4), Math.round((t + 0.1) * 10) / 10)) : (t <= 0 ? -1 : t <= lo ? 0 : Math.round((t - 0.1) * 10) / 10)); }}
                                onSet={(v) => send('agcset', 'tet', v)}
                                presets={(agent[0] === 'des' ? [-1, 3, 5, 6, 7] : agent[0] === 'iso' ? [-1, 0.6, 0.9, 1.2, 1.5] : [-1, 1, 1.5, 2, 2.5]).map(v => [v, v < 0 ? 'Off' : String(v)])} />
                        <BigRow label="Target inspired oxygen" shown={num('tfio2', 40) > 80 ? 'Max' : String(num('tfio2', 40))} value={num('tfio2', 40)} unit="%" disabled={!on}
                                onStep={(d) => send('agcset', 'tfio2', Math.max(30, Math.min(81, num('tfio2', 40) > 80 ? (d > 0 ? 100 : 80) : num('tfio2', 40) + d)))} onSet={(v) => send('agcset', 'tfio2', v)}
                                presets={[[30, '30'], [40, '40'], [50, '50'], [80, '80']]} />
                        <BigRow label="Speed" shown={num('spd', 4) >= 9 ? 'Max' : String(num('spd', 4))} value={num('spd', 4)} unit="1 to 8, max" disabled={!on}
                                onStep={(d) => send('agcset', 'speed', Math.max(1, Math.min(9, num('spd', 4) + d)))} onSet={null} />
                    </Group>
                )}
                <Group title="Bag, valve and Y-piece" testid="mc-bag" hint={manual ? null : `The bag works in ${((VP.modesFor(VP.modelOf(m.model)).find(r => r[0] === 'MAN') || [])[1]) || 'manual'}`}>
                    <BigRow label="APL valve" shown={apl > 0 ? String(apl) : 'Spont'} value={apl} unit="cmH2O" onStep={(d) => send('aplstep', null, d)} onSet={null} />
                    <div className="flex flex-wrap gap-1 justify-end pr-14" role="group" aria-label="APL valve quick values">
                        {[[0, 'Spont'], [20, '20'], [30, '30'], [40, '40'], [70, '70']].map(([v, text]) => (
                            <button key={text} type="button" aria-pressed={apl === v} onClick={() => send('apl', null, v)}
                                    className={`min-w-[2.75rem] h-11 px-2 rounded-lg border text-xs font-bold touch-manipulation ${apl === v ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-900 border-slate-600 text-slate-200'}`}>{text}</button>
                        ))}
                    </div>
                    <div className="flex items-center gap-2">
                        <button type="button" aria-pressed={bagOn} disabled={!bagOn && !(running && manual)} onClick={() => send('bag', null, bagOn ? 0 : 1)}
                                className={`${big} flex-1 ${bagOn ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-white'}`}>{bagOn ? 'Stop squeezing the bag' : 'Squeeze the bag for them'}</button>
                    </div>
                    <BigRow label="Bag squeezes" shown={String(bagRate)} value={bagRate} unit="/min" onStep={(d) => send('bagrate', null, bagRate + 2 * d)} onSet={(v) => send('bagrate', null, v)} />
                    <BigSeg label="Y-piece" value={sealed} onChange={(v) => send('ypiece', null, v ? 1 : 0)} options={[[false, 'Y-piece on the patient'], [true, 'Y-piece sealed on the plug']]} />
                </Group>
                {sv.filter(r => FG_KEYS.indexOf(r[0]) === -1).length > 0 && on && (
                    <Group title="Ventilator settings" testid="mc-settings" hint={m.label}>
                        {sv.filter(r => FG_KEYS.indexOf(r[0]) === -1).map(r => setRow(r))}
                    </Group>
                )}
                <Group title="Screen and oxygen outlet" testid="mc-screen">
                    <BigSeg label="Curves or loops" value={num('loops', 0) === 1} disabled={!on} onChange={(v) => send('view', v ? 'loops' : 'wave')} options={[[false, 'Show curves'], [true, 'Show loops']]} />
                    {VP.modelOf(m.model) === 'a350' && <BigSeg label="O2 switch" value={addO2} onChange={(v) => send('o2sw', v ? 'add' : 'aux')} options={[[false, 'Aux. O2 (outlet)'], [true, 'Add. O2 (into circuit)']]} />}
                    <BigRow label="O2 flowmeter" shown={String(aux)} value={aux} unit="L/min" onStep={(d) => send('aux', null, aux + d)} onSet={(v) => send('aux', null, v)} />
                </Group>
                {on && lv.length > 0 && (
                    <Group title="Alarm limits" testid="mc-limits">
                        <details>
                            <summary className="cursor-pointer text-xs text-slate-200 min-h-[2.75rem] flex items-center">Show the {lv.length} limits</summary>
                            <div className="flex flex-col gap-2 mt-1">
                                {lv.map(r => <BigRow key={r[0]} label={r[1]} shown={r[3]} value={r[2]} unit={r[4]} onStep={(d) => send('limstep', r[0], d)} onSet={(v) => send('lim', r[0], v)} />)}
                            </div>
                        </details>
                    </Group>
                )}
                <Group title="Start again" testid="mc-fresh">
                    <button type="button" className={`${big} ${sure ? 'bg-red-600' : 'bg-slate-700'} text-white`}
                            onClick={() => { if (sure) { send('fresh'); setSure(false); } else setSure(true); }}>{sure ? 'Press again to reset the machine' : 'Fresh machine (off, start values)'}</button>
                    <div className="text-[10px] text-slate-400">Changes show on the machine as a colleague's would, and are logged as yours. Set it up before the candidate arrives to hand over deliberate errors.</div>
                </Group>
            </div>
        );
        return (
            <div className="border-t border-slate-700 pt-2 flex flex-col gap-2" data-testid="vent-remote">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-cyan-300 font-bold text-xs">Control this machine</span>
                    <button type="button" className="min-h-[2.75rem] px-3 rounded-lg bg-cyan-700 text-white text-xs font-bold touch-manipulation" onClick={() => setLarge(true)}>Large controls</button>
                </div>
                {lost}{paused}
                {!large && body}
                {large && ReactDOM.createPortal((
                    <div role="dialog" aria-modal="true" aria-label="Anaesthetic machine controls" data-testid="mc-large" className="fixed inset-0 z-[80] bg-slate-950 text-slate-100 flex flex-col">
                        <div className="flex-none flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-700 bg-slate-900">
                            <span className="font-bold text-cyan-300 text-sm">Anaesthetic machine{' \u00b7 '}{m.embedded ? 'on the room monitor' : 'tablet'}</span>
                            <button type="button" className="min-h-[2.75rem] px-4 rounded-lg bg-slate-700 text-white text-sm font-bold touch-manipulation" onClick={() => setLarge(false)}>Close</button>
                        </div>
                        <div className="flex-1 overflow-y-auto overscroll-contain p-3">{lost}{paused}{body}</div>
                    </div>
                ), document.body)}
            </div>
        );
    };
    const VentRemotePanel = ({ sim, m, cfg, addLogEntry, first }) => {
        if (!VP || !sim.sendVentCommand) return null;
        if (VP.isAnaes(VP.modelOf(m.model))) return <MachinePanel sim={sim} m={m} cfg={cfg} addLogEntry={addLogEntry} first={first} />;
        const send = (type, key, val) => sim.sendVentCommand(m.id, type, key, val);
        const on = m.state !== 'off';
        const ready = m.state === 'standby' || m.state === 'ambient';
        const a350 = VP.modelOf(m.model) === 'a350';   /* the anaesthetic machine: no O2 enrichment key or screen lock */
        const noLock = a350 || VP.modelOf(m.model) === 'oxylog';   /* the second transport ventilator has keys and knobs, no touch screen to lock */
        const sv = parseRows(m.sv), lv = parseRows(m.lv);
        const btn = 'px-2 py-0.5 rounded bg-slate-700 text-white text-[10px] font-bold disabled:opacity-30';
        return (
            <details className="border-t border-slate-700 pt-1" data-testid="vent-remote">
                <summary className="cursor-pointer text-cyan-300 font-bold">Control this ventilator</summary>
                <div className="flex flex-col gap-1.5 mt-1">
                    <div className="flex flex-wrap gap-1">
                        <button type="button" className={btn} onClick={() => send('power', null, on ? 0 : 1)}>{on ? 'Switch off' : 'Switch on'}</button>
                        {m.state === 'ventilating'
                            ? <button type="button" className={btn} onClick={() => send('standby')}>Standby</button>
                            : <button type="button" className={btn} disabled={!ready} onClick={() => send('start')}>{a350 ? 'Start therapy' : 'Start ventilation'}</button>}
                        <button type="button" className={btn} disabled={!on} onClick={() => send('silence')}>Silence alarms</button>
                        <button type="button" className={btn} disabled={!on} onClick={() => send('o2')}>{a350 ? 'FG O2 100%' : 'O2 enrichment'}</button>
                        {!noLock && <button type="button" className={btn} disabled={!on} onClick={() => send('lock', null, m.locked ? 0 : 1)}>{m.locked ? 'Unlock screen' : 'Lock screen'}</button>}
                        <button type="button" className={btn} onClick={() => send('fresh')}>{a350 ? 'Fresh machine' : 'Fresh ventilator'}</button>
                    </div>
                    {on && (
                        <label className="flex items-center justify-between gap-2">
                            <span>Mode</span>
                            <select aria-label="Ventilator mode" value={m.mode === 'CPR' ? '' : m.mode} onChange={e => { if (e.target.value) send('mode', e.target.value); }}
                                    className="min-w-0 bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-white">
                                {m.mode === 'CPR' && <option value="">CPR</option>}
                                {VP.modesFor(m.model).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
                            </select>
                        </label>
                    )}
                    {on && sv.map(r => <ValueRow key={r[0]} row={r} kind="set" send={send} />)}
                    {on && lv.length > 0 && (
                        <details>
                            <summary className="cursor-pointer text-slate-400">Alarm limits</summary>
                            <div className="flex flex-col gap-1 mt-1">{lv.map(r => <ValueRow key={r[0]} row={r} kind="lim" send={send} />)}</div>
                        </details>
                    )}
                    <div className="text-[10px] text-slate-500">Changes show on the ventilator as a colleague's would, and are logged as yours. Set it up before the candidate arrives to hand over deliberate errors.</div>
                </div>
            </details>
        );
    };

    window.VentControls = { VentPatientPanel, VentRemotePanel, MachineEvents };
})();
