(() => {
    const { useState, useEffect, useRef } = React;
    // a number as the tiles print it (data/components.js keeps its own copy): '--' when there is none
    const formatVitalValue = (value, decimals) => !Number.isFinite(value) ? '--' : Number.isInteger(decimals) ? (Math.round(value * (10 ** decimals)) / (10 ** decimals)).toFixed(decimals) : value;

    const InvBtn = ({ label, icon, onClick, loading }) => {
        const { Lucide } = window;
        return (
            <button onClick={onClick} disabled={loading} className="flex flex-col items-center justify-center p-1 md:p-2 bg-slate-900 hover:bg-slate-800 border-r border-slate-800 last:border-0 text-slate-400 hover:text-sky-400 hover:bg-slate-800/50 transition-all flex-1 disabled:opacity-50 disabled:cursor-wait group">
                {loading ? <Lucide icon="loader-2" className="w-5 h-5 md:w-6 md:h-6 animate-spin mb-1"/> : <Lucide icon={icon} className="w-5 h-5 md:w-6 md:h-6 mb-1 text-slate-400 group-hover:text-sky-400 transition-colors"/>}
                <span className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider">{label}</span>
            </button>
        );
    };

    // =========================================================================================
    // THE BLOOD GAS, AS THE ANALYSER PRINTS IT (Jake, 15 Oct 2026: "look like they're printed on
    // white paper"). Modelled on real point-of-care analyser printouts: grouped sections, the
    // value with a flag, the unit, and [low - high] reference limits, with a legend at the foot.
    // UK units (kPa, mmol/L). The limits are typical adult values; real labs set their own.
    //   ref   [low, high]   outside it: one arrow
    //   crit  [low, high]   outside it: two arrows (null = no limit on that side)
    // A venous sample's pO2 is printed without limits or a flag: venous pO2 is meant to be low.
    // Analytes the gas does not carry are left off rather than invented.
    const GAS_ROWS = [
        { section: 'Blood gas values' },
        { k: 'pH', label: 'pH', dp: 2, unit: '', ref: [7.35, 7.45], crit: [7.20, 7.60] },
        { k: 'pCO2', label: <>pCO<sub>2</sub></>, dp: 1, unit: 'kPa', ref: [4.7, 6.0], crit: [2.7, 9.3] },
        { k: 'pO2', label: <>pO<sub>2</sub></>, dp: 1, unit: 'kPa', ref: [10.0, 13.3], crit: [5.3, null], arterialOnly: true },
        { k: 'BE', label: <>cBase(Ecf)<sub>c</sub></>, dp: 1, unit: 'mmol/L', ref: [-2.0, 3.0], signed: true, calc: true },
        { k: 'HCO3', label: <>cHCO<sub>3</sub><sup>−</sup>(P,st)<sub>c</sub></>, dp: 1, unit: 'mmol/L', ref: [22.0, 26.0], calc: true },
        { section: 'Electrolyte values' },
        { k: 'K', label: <>cK<sup>+</sup></>, dp: 1, unit: 'mmol/L', ref: [3.5, 5.3], crit: [2.5, 6.5] },
        { k: 'Na', label: <>cNa<sup>+</sup></>, dp: 0, unit: 'mmol/L', ref: [135, 145], crit: [120, 160] },
        { k: 'Ca', label: <>cCa<sup>2+</sup></>, dp: 2, unit: 'mmol/L', ref: [1.15, 1.33], crit: [0.75, 1.60] },
        { section: 'Metabolite values' },
        { k: 'Glu', label: 'cGlu', dp: 1, unit: 'mmol/L', ref: [4.0, 7.8], crit: [2.2, 25.0] },
        { k: 'Lac', label: 'cLac', dp: 1, unit: 'mmol/L', ref: [0.5, 2.0], crit: [null, 4.0] },
        { k: 'Osm', label: <>mOsm<sub>c</sub></>, dp: 0, unit: 'mmol/kg', ref: [275, 295], calc: true }
    ];
    const gasFlag = (row, n, arterial) => {
        if (row.arterialOnly && !arterial) return '';
        const c = row.crit || [];
        if (c[0] !== null && c[0] !== undefined && n < c[0]) return '↓↓';
        if (c[1] !== null && c[1] !== undefined && n > c[1]) return '↑↑';
        if (n < row.ref[0]) return '↓';
        if (n > row.ref[1]) return '↑';
        return '';
    };
    const fmtGas = (n, dp, signed) => (signed && n > 0 ? '+' : '') + n.toFixed(dp).replace('-', '−');
    const pad2 = (n) => String(n).padStart(2, '0');
    const GasPrintout = ({ gas }) => {
        const g = gas || {};
        const arterial = g.sample === 'Arterial';
        const capillary = g.sample === 'Capillary';
        const when = new Date(Number(g.takenAt) || Date.now());
        const stamp = `${pad2(when.getDate())}/${pad2(when.getMonth() + 1)}/${when.getFullYear()} ${pad2(when.getHours())}:${pad2(when.getMinutes())}`;
        const fio2 = Number(g.fio2);
        const temp = Number(g.temp);
        const box = (on) => <span className="inline-block w-[1.1em] text-center border border-neutral-800 leading-[1em] mr-1 text-[0.8em]">{on ? '✕' : ' '}</span>;
        // Only the rows the gas carries; a section with none of its rows is left out too.
        const rows = [];
        GAS_ROWS.forEach(r => {
            if (r.section) { rows.push(r); return; }
            const n = Number(g[r.k]);
            if (g[r.k] === undefined || g[r.k] === null || g[r.k] === '' || !Number.isFinite(n)) return;
            rows.push(Object.assign({ n }, r));
        });
        const shown = rows.filter((r, i) => !r.section || (rows[i + 1] && !rows[i + 1].section));
        const anyCalc = shown.some(r => r.calc);
        return (
            <div className="bg-[#fbfbf8] text-neutral-900 rounded-sm shadow-[0_2px_10px_rgba(0,0,0,0.5)] px-3 sm:px-4 pt-3 pb-3 font-sans text-[13px] min-[400px]:text-[14px] sm:text-base leading-snug max-h-[76vh] overflow-y-auto overflow-x-auto"
                 data-testid="vbg-grid" role="group" aria-label={`${arterial ? 'Arterial' : capillary ? 'Capillary' : 'Venous'} blood gas printout`}>
                <div className="border-b border-neutral-800 pb-2 mb-1.5">
                    <div className="flex justify-between items-baseline gap-2">
                        <span className="font-semibold tracking-wide">Blood gas report</span>
                        <span className="text-[0.8em] text-neutral-600 tabular-nums">{stamp}</span>
                    </div>
                    <div className="grid grid-cols-[auto_1fr] gap-x-3 text-[0.85em] mt-1">
                        <span>Patient ID</span><span className="font-mono">{g.patientId || 'SIM-0001'}</span>
                        <span>Sample type</span>
                        <span data-testid="gas-sample" className="flex flex-wrap gap-x-2"><span className="whitespace-nowrap">{box(!arterial && !capillary)}Venous</span><span className="whitespace-nowrap">{box(arterial)}Arterial</span><span className="whitespace-nowrap">{box(capillary)}Capillary</span></span>
                        <span>T</span><span className="tabular-nums">{Number.isFinite(temp) && temp > 0 ? temp.toFixed(1) : '37.0'} °C</span>
                        <span>FO<sub>2</sub>(I)</span><span className="tabular-nums" data-testid="gas-fio2">{Number.isFinite(fio2) && fio2 > 0 ? fio2.toFixed(2) : '–'}</span>
                    </div>
                </div>
                <table className="w-full border-collapse tabular-nums">
                    <tbody>
                        {shown.map((r, i) => {
                            if (r.section) return (
                                <tr key={'s' + i}><td colSpan={4} className={`font-semibold text-[0.95em] pb-0.5 ${i ? 'pt-2' : ''}`}>{r.section}</td></tr>
                            );
                            const flag = gasFlag(r, r.n, arterial);
                            const noRange = r.arterialOnly && !arterial;
                            return (
                                <tr key={r.k} data-testid={`gas-row-${r.k}`}>
                                    <td className="pl-1 sm:pl-3 pr-2 whitespace-nowrap">{r.label}</td>
                                    <td className="text-right whitespace-nowrap font-semibold" data-testid={`gas-val-${r.k}`}>
                                        <span className="inline-block min-w-[1.7em] text-left font-normal" title={flag ? (flag.length > 1 ? 'Outside critical range' : 'Outside reference range') : undefined}>{flag}</span>{fmtGas(r.n, r.dp, r.signed)}
                                    </td>
                                    <td className="pl-1 sm:pl-2 pr-1 whitespace-nowrap text-[0.85em]">{r.unit}</td>
                                    {/* Non-breaking spaces except after the dash: on a very narrow phone (or with a wider
                                        font) the range may wrap to "[ 7.35 –" / "7.45 ]" rather than be cut off. */}
                                    <td className="pl-1 text-right max-sm:whitespace-normal whitespace-nowrap text-[0.85em] text-neutral-700">{noRange ? '' : `[\u00a0${fmtGas(r.ref[0], r.dp, r.signed)}\u00a0– ${fmtGas(r.ref[1], r.dp, r.signed)}\u00a0]`}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                <div className="border-t border-neutral-800 mt-3 pt-1.5 text-[0.75em] grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-neutral-800">
                    <span>{'↑ ↓'}</span><span>Outside reference range</span>
                    <span>{'↑↑ ↓↓'}</span><span>Outside critical range</span>
                    {anyCalc && <><span className="italic">c</span><span>Calculated value</span></>}
                    {capillary && shown.some(r => r.k === 'pO2') && <><span>{'pO₂'}</span><span data-testid="gas-capillary-note">Capillary pO{'₂'} under-reads arterial oxygenation: use SpO{'₂'}, not this value.</span></>}
                </div>
            </div>
        );
    };

    // =========================================================================================
    // THE FEEDBACK BOARD (Jake, 10 Dec 2026): after Finish, when the facilitator chooses to show it
    // (data/screens/debrief.js), the patient monitor shows the run's feedback for the team: the
    // objectives with what was missing, the score, the key moments and the teaching points. Large
    // type for a room screen; it scrolls on a phone. Nothing assessor-only is sent to it.
    // =========================================================================================
    const asList = (v) => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.keys(v).sort((a, b) => Number(a) - Number(b)).map(k => v[k]) : []);
    const FeedbackBoard = ({ fb, onRestart }) => {
        const { Lucide } = window;
        const objectives = asList(fb.objectives), moments = asList(fb.moments), points = asList(fb.points);
        const mark = { met: ['\u2713', 'text-emerald-400', 'Met'], partial: ['\u25D0', 'text-amber-400', 'Partly done'], none: ['\u2715', 'text-red-400', 'Not done'], unassessed: ['\u2013', 'text-slate-400', 'Not assessed'] };
        const card = 'bg-slate-900 border border-slate-700 rounded-lg p-3 md:p-4 min-w-0';
        return (
            <div className="h-full w-full bg-black text-white overflow-y-auto p-3 md:p-6 animate-fadeIn" data-testid="monitor-feedback" role="region" aria-label="Simulation feedback">
                <div className="max-w-6xl mx-auto">
                    <div className="flex flex-wrap items-end justify-between gap-3 mb-3 md:mb-5 border-b border-slate-700 pb-3">
                        <div className="min-w-0">
                            <div className="text-xs md:text-sm uppercase tracking-widest text-emerald-400 font-bold flex items-center gap-2"><Lucide icon="check-circle" className="w-4 h-4" /> Simulation complete: feedback</div>
                            <h1 className="text-2xl md:text-4xl font-bold leading-tight break-words" data-testid="feedback-title">{fb.title || 'Simulation'}</h1>
                        </div>
                        <div className="flex gap-4 md:gap-8 text-right">
                            {fb.score !== null && fb.score !== undefined && (
                                <div><div className="text-[10px] md:text-xs uppercase tracking-widest text-slate-400 font-bold">Objectives met</div>
                                    <div className="text-2xl md:text-4xl font-bold text-sky-300 tabular-nums" data-testid="feedback-score">{fb.met} / {fb.total}</div>
                                    {Number(fb.partial) > 0 && <div className="text-xs md:text-sm text-amber-300">+ {fb.partial} partly done</div>}</div>
                            )}
                            {Number(fb.shocks) > 0 && <div><div className="text-[10px] md:text-xs uppercase tracking-widest text-slate-400 font-bold">Shocks</div><div className="text-2xl md:text-4xl font-bold tabular-nums">{fb.shocks}</div></div>}
                            <div><div className="text-[10px] md:text-xs uppercase tracking-widest text-slate-400 font-bold">Duration</div><div className="text-2xl md:text-4xl font-bold tabular-nums">{fb.duration}</div></div>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
                        {objectives.length > 0 && (
                            <section className={card} data-testid="feedback-objectives">
                                <h2 className="text-sm md:text-lg font-bold uppercase tracking-wider text-violet-300 mb-2">Learning objectives</h2>
                                <ul className="space-y-2">
                                    {objectives.map((o, i) => { const m = mark[o.status] || mark.none; return (
                                        <li key={i} className="flex gap-2 text-base md:text-xl leading-snug">
                                            <span className={`flex-none w-7 text-center font-bold text-xl md:text-2xl leading-none ${m[1]}`} aria-label={m[2]} title={m[2]}>{m[0]}</span>
                                            <span className="min-w-0">{o.text}{o.status !== 'met' && o.status !== 'unassessed' && o.missing ? <span className="block text-sm md:text-base text-slate-400">Not done: {o.missing}</span> : null}</span>
                                        </li>); })}
                                </ul>
                            </section>
                        )}
                        <div className="space-y-3 md:space-y-4 min-w-0">
                            {points.length > 0 && (
                                <section className={card} data-testid="feedback-points">
                                    <h2 className="text-sm md:text-lg font-bold uppercase tracking-wider text-amber-300 mb-2">Teaching points</h2>
                                    <ul className="space-y-1.5">
                                        {points.map((p, i) => (
                                            <li key={i} className="text-base md:text-xl leading-snug"><span className="font-mono text-slate-400 mr-2 text-sm md:text-base">{p.t}</span>{p.what}{p.missing ? <span className="text-slate-300">: without {p.missing}</span> : null}</li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                            <section className={card} data-testid="feedback-moments">
                                <h2 className="text-sm md:text-lg font-bold uppercase tracking-wider text-sky-300 mb-2">Key moments</h2>
                                {moments.length ? (
                                    <ol className="space-y-1">
                                        {moments.map((m, i) => (
                                            <li key={i} className={`flex gap-2 text-sm md:text-lg leading-snug ${m.rhythm ? 'text-red-300' : 'text-slate-100'}`}>
                                                <span className="flex-none font-mono text-slate-400 w-12 md:w-16">{m.t}</span><span className="min-w-0">{m.msg}</span>
                                            </li>
                                        ))}
                                        {Number(fb.more) > 0 && <li className="text-xs md:text-sm text-slate-400 pl-14 md:pl-[4.5rem]">({fb.more} more in the facilitator's log)</li>}
                                    </ol>
                                ) : <div className="text-slate-400">No team actions were recorded.</div>}
                            </section>
                        </div>
                    </div>
                    <p className="mt-4 text-center text-xs md:text-sm text-slate-400">Talk it through with your facilitator. The full debrief and report are on the controller.</p>
                    <div className="text-center"><FinishedActions onRestart={onRestart} /></div>
                </div>
            </div>
        );
    };

    // The 12-lead renderer lives in data/rhythms.js (RHYTHMS.render12Lead) so this monitor and the
    // standalone defibrillator page draw the identical recording from the identical registry.
    const render12Lead = (canvas, rhythm, scenario, hr) => window.RHYTHMS.render12Lead(canvas, rhythm, scenario, hr);

    // An ECG result with no real image: the 12-lead drawn from the rhythm and rate when it was taken.
    const Live12Lead = ({ rhythm, hr, scenario, className, testId }) => {
        const ref = useRef(null);
        useEffect(() => { if (ref.current) render12Lead(ref.current, rhythm, scenario, hr); }, [rhythm, hr]);
        return <canvas ref={ref} width="1000" height="640" className={className} data-testid={testId} data-hr={Number.isFinite(Number(hr)) ? Math.round(Number(hr)) : undefined} aria-label="12-lead ECG" role="img" />;
    };

    // =========================================================================================
    // THE URINE DIPSTICK (29 Oct 2026). Drawn from the result (generateUrine): one pad per test,
    // coloured from negative to strongly positive, with the reading printed beside it, and a
    // pregnancy test cassette when the result has one. The colours are illustrative (each make of
    // strip has its own chart); the printed reading is the result.
    // =========================================================================================
    const DIP_PADS = [
        { k: 'leuks', label: 'Leucocytes', scale: ['#efe6cf', '#e3d3d6', '#cdb1cf', '#a97fbf', '#7b4c9e'] },
        { k: 'nitrites', label: 'Nitrite', scale: ['#f7f1e3', '#f0a3bf'] },
        { k: 'protein', label: 'Protein', scale: ['#e3df6e', '#cfd776', '#aecb7c', '#86b984', '#5aa38b', '#3c8a86'] },
        { k: 'blood', label: 'Blood', scale: ['#f2d36b', '#d9c95d', '#b3c05a', '#7ea24f', '#3f7a45', '#2a5e3a'] },
        { k: 'ketones', label: 'Ketones', scale: ['#f2dcbc', '#e8bfa9', '#d99191', '#bd5f72', '#934057', '#6c2a45'] },
        { k: 'glucose', label: 'Glucose', scale: ['#86c9c7', '#97c79a', '#acb863', '#a58c3d', '#8b6230', '#6a4024'] }
    ];
    // '-' or 'Negative' 0, 'Trace' 0.5, '+' to '++++' 1 to 4 (any other positive reading 1).
    const dipGrade = (v) => {
        const t = String(v === undefined || v === null ? '' : v).trim();
        if (!t || t === '-' || /^neg/i.test(t)) return 0;
        if (/^trace/i.test(t)) return 0.5;
        const plus = t.match(/\+/g);
        return plus ? plus.length : (/pos/i.test(t) ? 1 : 0);
    };
    const UrineDipstick = ({ urine }) => {
        const u = urine || {};
        const pads = DIP_PADS.filter(p => u[p.k] !== undefined);
        const hcg = u.bhcg !== undefined ? /pos/i.test(String(u.bhcg)) : null;
        const reading = (v) => dipGrade(v) === 0 ? 'Negative' : String(v);
        return (
            <div className="bg-white text-neutral-900 rounded shadow-inner p-3 font-mono text-[15px] md:text-base" data-testid="urine-dipstick">
                <div className="font-bold border-b border-neutral-800 pb-1 mb-2">URINE DIPSTICK</div>
                <div className="flex gap-3 items-stretch">
                    {/* The strip: a white plastic stick with its pads */}
                    <div className="flex-none w-9 bg-neutral-100 border border-neutral-300 rounded-sm flex flex-col items-center gap-1.5 py-2" aria-hidden="true">
                        {pads.map(p => {
                            const g = dipGrade(u[p.k]);
                            const i = p.scale.length === 2 ? (g > 0 ? 1 : 0) : (g === 0 ? 0 : g === 0.5 ? 1 : Math.min(p.scale.length - 1, Math.round(g) + 1));
                            return <span key={p.k} className="block w-6 h-6 rounded-[2px] border border-black/10" style={{ background: p.scale[i] }} />;
                        })}
                    </div>
                    <table className="flex-1 border-collapse self-start">
                        <tbody>
                            {pads.map(p => (
                                <tr key={p.k} className="h-[30px]" data-testid={`dip-${p.k}`}>
                                    <td className="pr-3">{p.label}</td>
                                    <td className={`text-right ${dipGrade(u[p.k]) > 0 ? 'font-bold' : ''}`}>{reading(u[p.k])}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {hcg !== null && (
                    <div className="mt-3 pt-2 border-t border-neutral-300 flex items-center gap-3" data-testid="urine-hcg">
                        {/* A pregnancy test cassette: C (control) always shows; T only when positive */}
                        <div className="flex-none w-24 h-10 bg-neutral-100 border border-neutral-300 rounded-full flex items-center justify-center" aria-hidden="true">
                            <div className="w-12 h-5 bg-white border border-neutral-300 rounded-sm relative">
                                <span className="absolute top-0 bottom-0 left-3 w-[3px] bg-rose-700" />
                                {hcg && <span className="absolute top-0 bottom-0 left-7 w-[3px] bg-rose-700" />}
                            </div>
                        </div>
                        <div>Pregnancy test (hCG): <b>{hcg ? 'POSITIVE' : 'Negative'}</b></div>
                    </div>
                )}
                <div className="text-[11px] text-neutral-500 mt-2 font-sans">Pad colours are illustrative; the printed reading is the result.</div>
            </div>
        );
    };

    // =========================================================================================
    // THE DEFIBRILLATOR, HOSTED ON THE STUDENT MONITOR.
    //
    // WHY THIS EXISTS. defib/index.html has ZERO Firebase: it is BroadcastChannel-only, which only
    // works between tabs of the SAME browser on the SAME device. Opened on a second physical
    // device (the usual setup — controller on the facilitator's laptop, defib on a tablet by the
    // bed) it silently showed a healthy sinus patient at HR 75 and answered "NO SHOCK ADVISED" in
    // VF. This component is driven by the SAME Firebase session sync as the rest of the monitor,
    // so it is correct on any device.
    //
    // THE OBS STAY VISIBLE. This extends the existing arrest-view dual-trace pattern
    // (LEAD II + PADS) rather than inventing a new layout, and puts the live vitals column
    // alongside. It is a flex row on landscape tablets and stacks with its own scroll container
    // at narrow widths (no fixed min-widths, no horizontal overflow — the app has had a
    // mobile-overflow bug class before and this must not reintroduce it).
    //
    // Every student press is pushed to sessions/<CODE>/deviceEvents (PUSH semantics, its own
    // node) NOT to sessions/<CODE>/command, which is a single set() slot already owned by NIBP.
    // The controller converges them all on applyShockOutcome / deliverShock.
    // =========================================================================================
    // =========================================================================================
    // THE DEFIB AND THE VENTILATOR ON A PATIENT SCREEN. Each is the same device page a tablet
    // uses (defib/index.html, vent/index.html), embedded, so there is one of each to maintain and
    // the screen gets every feature the tablet has.
    //
    // A device that is in the room stays LOADED while the screen switches away from it: it is only
    // hidden, so the ventilator keeps ventilating and alarming, the defib keeps its charge, and
    // switching back is instant. The facilitator brings a device in (Defib / Ventilator on the
    // controller); a screen that can show it brings it to the front, and the candidate switches
    // with the buttons at the bottom left. Which screen shows what is set per screen
    // (window.SimScreens: all-in-one, monitor only, or defib and ventilator).
    // =========================================================================================
    const DEVICE_PAGES = {
        defib: { title: 'Defibrillator', src: 'defib/index.html', testId: 'monitor-defib' },
        vent: { title: 'Ventilator', src: 'vent/index.html', testId: 'monitor-vent' }
    };
    const DeviceLayer = ({ kind, sessionID, shown }) => {
        const d = DEVICE_PAGES[kind];
        return (
            <div className={`absolute inset-0 z-[110] bg-black flex flex-col ${shown ? 'animate-fadeIn' : 'invisible pointer-events-none'}`} data-testid={d.testId} aria-hidden={!shown}>
                <iframe title={d.title} src={`${d.src}?session=${encodeURIComponent(sessionID || '')}&embedded=1`}
                        className="w-full h-full border-0 bg-black" allow="screen-wake-lock; autoplay; fullscreen" />
            </div>
        );
    };
    const SWITCH_LABELS = { monitor: 'Monitor', defib: 'Defib', vent: 'Ventilator' };
    const SWITCH_ICONS = { monitor: 'activity', defib: 'zap', vent: 'wind' };
    // Bottom left over the ventilator; TOP left over the defib, whose page leaves a margin there for
    // it (bottom left it covered SYNC). Over the monitor it is `inline`: the first cell of the
    // investigations bar, which makes room for it. Floating over the monitor it covered the 12-Lead
    // button.
    const ScreenSwitcher = ({ options, value, onChange, extra, inline }) => {
        const { Lucide } = window;
        return (
            <div role="group" aria-label="Show on this screen" data-testid="screen-switcher"
                 className={inline
                    ? 'flex-none flex items-center gap-1 px-1 bg-slate-900 border-r border-slate-800'
                    : `absolute left-2 ${value === 'defib' ? 'top-0.5' : 'bottom-2'} z-[120] flex gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-600 shadow-lg`}>
                {options.map(k => (
                    <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k} data-screen={k} aria-label={SWITCH_LABELS[k]}
                            className={`min-h-[40px] px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${value === k ? 'bg-sky-600 text-white' : 'text-slate-200 hover:bg-slate-700'}`}>
                        <Lucide icon={SWITCH_ICONS[k]} className="w-4 h-4"/> <span className={inline ? 'hidden sm:inline' : undefined}>{SWITCH_LABELS[k]}</span>
                    </button>
                ))}
                {extra}
            </div>
        );
    };
    // Which view is in front. A device the facilitator brings in comes to the front; one taken
    // away hands the screen back. `avail` lists what this screen can show right now, in order.
    // `request` is the facilitator's "Patient screens show" switch on the controller ({ view, at },
    // carried in the live defib object): each new request puts that view in front, if this screen
    // has it. A request this screen cannot show yet is dropped after a few seconds, so a screen
    // given the device much later does not jump to it out of the blue.
    const REQUEST_WAIT_MS = 15000;
    const useFrontView = (avail, opened, fallback, request) => {
        const [front, setFront] = useState(null);
        const prev = useRef({});
        const asked = useRef({ at: null, seen: 0, done: false });
        useEffect(() => {
            const p = prev.current;
            const newly = ['defib', 'vent'].find(k => opened[k] && !p[k] && avail.includes(k));
            if (newly) setFront(newly);
            prev.current = { ...opened };
        }, [opened.defib, opened.vent, avail.join(',')]);
        const reqAt = request && request.at ? request.at : null;
        const reqView = request && request.view ? request.view : null;
        useEffect(() => {
            if (!reqAt || !reqView) return;
            const a = asked.current;
            if (a.at !== reqAt) asked.current = { at: reqAt, seen: Date.now(), done: false };
            const cur = asked.current;
            if (cur.done) return;
            if (Date.now() - cur.seen > REQUEST_WAIT_MS) { cur.done = true; return; }
            if (avail.includes(reqView)) { setFront(reqView); cur.done = true; }
        }, [reqAt, reqView, avail.join(',')]);
        const shown = avail.includes(front) ? front : fallback;
        return [shown, setFront];
    };
    // Keep a patient screen awake (the monitor has its own, fuller version).
    const useWakeLock = () => {
        useEffect(() => {
            if (!('wakeLock' in navigator)) return;
            let lock = null, gone = false;
            const req = async () => {
                if (gone || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
                try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}
            };
            req();
            const onVis = () => req();
            document.addEventListener('visibilitychange', onVis);
            document.addEventListener('pointerdown', onVis);
            return () => { gone = true; document.removeEventListener('visibilitychange', onVis); document.removeEventListener('pointerdown', onVis); try { if (lock) lock.release(); } catch (e) {} };
        }, []);
    };
    const toggleFullscreenDoc = () => {
        try {
            if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
            else { const el = document.documentElement; const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); if (p && p.catch) p.catch(() => {}); }
        } catch (e) {}
    };

    // A screen without the monitor: its device(s), ready all the time, with the one the facilitator
    // last brought in at the front when it has both.
    // The two ways off the "Simulation complete" card on a patient screen: back to the app's first
    // screen (this device stops being a patient screen), or restart this screen as a blank patient
    // screen on the same code, waiting for the controller's next scenario.
    const FinishedActions = ({ onRestart }) => {
        const { Lucide } = window;
        const backToStart = () => {
            try { sessionStorage.removeItem('wmebem_device_role'); } catch (e) {}
            window.location.href = window.location.pathname;
        };
        const btn = 'min-h-[48px] px-5 rounded-lg font-bold flex items-center justify-center gap-2';
        return (
            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center" data-testid="finished-actions">
                {onRestart && <button type="button" onClick={onRestart} data-testid="finished-restart"
                        className={`${btn} bg-sky-600 hover:bg-sky-500 text-white`}><Lucide icon="monitor" className="w-5 h-5"/> Restart monitor</button>}
                <button type="button" onClick={backToStart} data-testid="finished-home"
                        className={`${btn} bg-slate-700 hover:bg-slate-600 text-white`}><Lucide icon="arrow-left" className="w-5 h-5"/> Back to start screen</button>
            </div>
        );
    };

    const DeviceScreen = ({ sim, sessionID, parts, onShows, onHost, onRestart }) => {
        const { Lucide } = window;
        const { state } = sim;
        useWakeLock();
        const devices = ['defib', 'vent'].filter(k => (parts || ['defib', 'vent']).includes(k));
        const opened = { defib: devices.includes('defib') && !!state.defibPanelOpen, vent: devices.includes('vent') && !!state.ventPanelOpen };
        const fallback = devices.length > 1 ? (opened.vent && !opened.defib ? 'vent' : 'defib') : devices[0];
        const [shown, setFront] = useFrontView(devices, opened, fallback, state.defib && state.defib.screenFront);
        useEffect(() => { if (onShows) onShows(shown); }, [shown]);
        const hosted = state.isFinished ? [] : devices;
        useEffect(() => { if (onHost) onHost(hosted); }, [hosted.join(',')]);
        if (state.isFinished) {
            return (
                <div className="h-full w-full bg-black text-white flex items-center justify-center p-6" role="status" aria-live="polite">
                    <div className="max-w-xl w-full bg-slate-900 border border-slate-700 rounded-lg p-8 text-center">
                        <Lucide icon="check-circle" className="w-14 h-14 text-emerald-500 mx-auto mb-4" />
                        <h1 className="text-3xl font-bold mb-2">Simulation complete</h1>
                        <p className="text-slate-300">Please turn to your facilitator for the debrief.</p>
                        <FinishedActions onRestart={onRestart} />
                    </div>
                </div>
            );
        }
        const fsSupported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
        const fsButton = fsSupported && (
            <button type="button" onClick={toggleFullscreenDoc} aria-label="Full screen" title="Full screen"
                    className="min-h-[40px] px-2 rounded-lg text-slate-300 hover:bg-slate-700"><Lucide icon="maximize" className="w-4 h-4"/></button>
        );
        return (
            <div className="h-full w-full relative bg-black overflow-hidden" data-testid="device-screen">
                {devices.length > 1
                    ? <ScreenSwitcher options={devices} value={shown} onChange={setFront} extra={fsButton} />
                    : fsButton && <div className={`absolute left-2 ${shown === 'defib' ? 'top-0.5' : 'bottom-2'} z-[120] p-1 rounded-xl bg-slate-900/80 border border-slate-600`}>{fsButton}</div>}
            </div>
        );
    };

    const MonitorScreen = ({ sim, sessionID, parts, onShows, onHost, onRestart }) => {
        const { VitalDisplay, ECGMonitor, Lucide, Button, Modal } = window;
        const { state, enableAudio, triggerNIBP, toggleNIBPMode, revealInvestigation } = sim;
        const { vitals, prevVitals, rhythm, flash, activeInterventions, etco2Enabled, etco2Pathology, cprInProgress, scenario, nibp, monitorPopup, notification, arrestPanelOpen, defibPanelOpen, loadingInvestigations, showWetflag } = state;
        // This screen also shows the defib and/or the ventilator, when the facilitator brings them
        // in, if the controller has given it them (window.SimScreens); otherwise they are elsewhere.
        const partList = parts || ['monitor', 'defib', 'vent'];
        const defibHere = partList.includes('defib') && !!defibPanelOpen;
        const ventHere = partList.includes('vent') && !!state.ventPanelOpen;
        const [shownView, setFrontView] = useFrontView(['monitor'].concat(defibHere ? ['defib'] : [], ventHere ? ['vent'] : []),
            { defib: defibHere, vent: ventHere }, 'monitor', state.defib && state.defib.screenFront);
        useEffect(() => { if (onShows) onShows(shownView); }, [shownView]);
        const hosted = [].concat(defibHere ? ['defib'] : [], ventHere ? ['vent'] : []);
        useEffect(() => { if (onHost) onHost(hosted); }, [hosted.join(',')]);
        const switchOptions = ['monitor'].concat(hosted);
        // Over the obs the switcher sits in the investigations bar, so it never hides a button. Over
        // a device, or under the manual-defibrillator overlay (which covers that bar), it floats.
        const switcherInline = shownView === 'monitor' && !(arrestPanelOpen && !defibHere);
        const syncStatus = state.syncStatus || { state: 'connecting', message: 'Connecting to live session…' };
        const syncProblem = ['unavailable', 'disconnected', 'error', 'degraded'].includes(syncStatus.state);
        // Each sensor gates exactly its own value/trace. Derived from the shared
        // engine helper (window.getSensors) off activeInterventions, which is already on the wire, so
        // the student monitor needs no new sync key and can never disagree with the controller.
        // 'Obs' (Attach Monitoring) still implies every continuous sensor, so all 254 premade
        // scenarios and resumed sessions behave exactly as before. Quick Sim starts with nothing
        // attached, like every other mode.
        const sensors = window.getSensors ? window.getSensors(state) : null;
        const hasMonitoring = sensors ? sensors.any : activeInterventions.has('Obs');
        const sEcg = sensors ? sensors.ecg : hasMonitoring;
        const sSpo2 = sensors ? sensors.spo2 : hasMonitoring;
        const sNibp = sensors ? sensors.nibp : hasMonitoring;
        const sTemp = sensors ? sensors.temp : hasMonitoring;
        const hasArtLine = activeInterventions.has('ArtLine');
        // Point-of-care readings: revealed AT THE MOMENT THEY WERE TAKEN, with a timestamp, rather
        // than tracking live (the clinically important distinction, and what NIBP already does).
        const poc = state.pocReadings || {};
        const capnoVentilating = window.isCapnoVentilating ? window.isCapnoVentilating(state, vitals) : true;
        // The shark-fin severity arrives as a plain top-level number on the wire
        // (`co2Severity`), computed once from the authoritative controller state, so the student
        // monitor and the facilitator strip draw the identical capnogram shape and can never disagree.
        const co2Severity = Number.isFinite(state.co2Severity) ? state.co2Severity : 0;
        
        // Starts hidden when this page's sound is already on: the engine (and its AudioContext) outlives
        // this screen, which remounts for every new scenario, so a monitor someone already tapped (or a
        // browser that allows sound for the site) used to ask again at the start of every scenario.
        const [audioEnabled, setAudioEnabled] = useState(() => sim.audioContextState === 'running');

        // ---- KEEP THE ROOM MONITOR AWAKE ------------------------------------------------------
        // A tablet on the wall used to dim and lock mid-scenario, because nothing asked it not to.
        // The Screen Wake Lock API holds the screen on while this page is visible. The browser
        // drops the lock whenever the tab is hidden, so it is re-requested on every return to
        // visible, and again inside the "Tap to Enable Sound" gesture (some browsers want one).
        // Unsupported browsers (older iOS) simply carry on as before; the chip below says so.
        const wakeLockRef = useRef(null);
        const [wakeState, setWakeState] = useState(('wakeLock' in navigator) ? 'pending' : 'unsupported');
        const requestWakeLock = async () => {
            if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
            if (wakeLockRef.current && !wakeLockRef.current.released) return;
            try {
                const lock = await navigator.wakeLock.request('screen');
                wakeLockRef.current = lock;
                setWakeState('on');
                lock.addEventListener('release', () => { if (wakeLockRef.current === lock) setWakeState('released'); });
            } catch (e) { setWakeState('denied'); }
        };
        useEffect(() => {
            requestWakeLock();
            const onVis = () => { if (document.visibilityState === 'visible') requestWakeLock(); };
            document.addEventListener('visibilitychange', onVis);
            return () => {
                document.removeEventListener('visibilitychange', onVis);
                try { if (wakeLockRef.current) wakeLockRef.current.release(); } catch (e) {}
                wakeLockRef.current = null;
            };
        }, []);
        // Full screen: hides the browser chrome on the room screen. Prefixed for older Safari.
        const [isFullscreen, setIsFullscreen] = useState(!!(document.fullscreenElement || document.webkitFullscreenElement));
        // THE THEATRE LAYOUT: each number beside its own trace, in the trace's colour, and the cuff
        // pressure in a row underneath with its mean and the earlier readings, the way an operating
        // theatre's monitor is usually set out. It is this screen's own choice (kept on the device), so
        // one room can have a ward-style monitor and a theatre-style one in the same session.
        const [theatre, setTheatre] = useState(() => { try { return localStorage.getItem('emsim.monitorLayout') === 'theatre'; } catch (e) { return false; } });
        const toggleTheatre = () => setTheatre(v => { try { localStorage.setItem('emsim.monitorLayout', v ? 'standard' : 'theatre'); } catch (e) {} return !v; });
        // The earlier cuff readings are remembered by this screen (the session carries only the last one).
        const [nibpLog, setNibpLog] = useState([]);
        const nibpSeen = useRef(null);
        useEffect(() => {
            const n = state.nibp;
            if (!n || !n.lastTaken || !Number.isFinite(n.sys) || n.lastTaken === nibpSeen.current) return;
            nibpSeen.current = n.lastTaken;
            setNibpLog(l => [{ t: n.lastTaken, sys: n.sys, dia: n.dia }, ...l].slice(0, 7));
        }, [state.nibp && state.nibp.lastTaken]);
        useEffect(() => {
            const onFs = () => setIsFullscreen(!!(document.fullscreenElement || document.webkitFullscreenElement));
            document.addEventListener('fullscreenchange', onFs);
            document.addEventListener('webkitfullscreenchange', onFs);
            return () => { document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs); };
        }, []);
        const fsSupported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
        const toggleFullscreen = () => {
            try {
                if (document.fullscreenElement || document.webkitFullscreenElement) {
                    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
                } else {
                    const el = document.documentElement;
                    const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
                    if (p && p.catch) p.catch(() => {});
                }
            } catch (e) { /* not allowed here: nothing to do */ }
            requestWakeLock();
        };
        // The overlay must be able to come BACK: iOS and tab-backgrounding re-suspend the
        // AudioContext, and a one-way flag left the monitor permanently silent with no way to fix it.
        const audioContextState = sim.audioContextState;
        useEffect(() => {
            // Any state but running means no sound: 'suspended', or Safari's 'interrupted' (iPad screen
            // lock, a call, Siri). Checking only 'suspended' hid the button on iPads that were still silent.
            const blocked = audioContextState === 'suspended' || audioContextState === 'interrupted';
            if (audioEnabled && blocked) setAudioEnabled(false);
            // Sound came on without the button (a tap anywhere, a press on a device, or the browser
            // allowing it): the button has nothing left to do.
            else if (!audioEnabled && audioContextState === 'running') setAudioEnabled(true);
        }, [audioContextState, audioEnabled]);
        const [invToast, setInvToast] = useState(null); 
        const [show12Lead, setShow12Lead] = useState(false);
        // The patient notes (data/notes.js), when the facilitator lets the team open them. A linked
        // screen receives the facts in the sync (scenario.notesLink); on the controller's own device
        // the scenario itself has them.
        const [showNotes, setShowNotes] = useState(false);
        const PN = window.PatientNotes;
        const notesInput = (scenario && scenario.notesLink) || ((PN && scenario && scenario.id && PN.available(scenario)) ? { ...PN.inputFor(scenario), shown: scenario.notesShown !== false } : null);
        const notesOn = !!(PN && window.NotesView && notesInput && notesInput.shown !== false);
        // Hidden by the facilitator: close the viewer, so it does not come back by itself when shown again.
        useEffect(() => { if (!notesOn) setShowNotes(false); }, [notesOn]);
        const [viewImage, setViewImage] = useState(null);     // full-screen view of a result image
        const [viewEcg, setViewEcg] = useState(null);         // full-screen view of a drawn 12-lead result
        const INV = window.INVESTIGATIONS;
        // A restricted course image (e.g. an ETC X-ray) the facilitator chose to show. It is not in the
        // app: the controller copies the one being shown to the session, and it is registered here
        // so the result card can show it like any other image, with its credit.
        const [courseImageTick, setCourseImageTick] = useState(0);
        const pendingImage = useRef(null);   // a result's image that was not registered yet when it came in
        useEffect(() => {
            if (!sessionID || !window.db || !INV || !INV.registerImage) return;
            const ref = window.db.ref(`sessions/${sessionID}/courseImage`);
            const onValue = (snap) => {
                const v = snap && snap.val();
                if (v && typeof v.key === 'string') { INV.registerImage(v.key, v); setCourseImageTick(t => t + 1); }
            };
            ref.on('value', onValue, () => {});
            return () => ref.off('value', onValue);
        }, [sessionID]);
        // The scenario's own real 12-lead, if it has one and it still fits the patient's rhythm. The
        // synced scenario carries its results at the top level (scenario.ecg); a locally loaded one
        // under scenario.investigations.
        const scenarioEcgImage = (() => {
            const ecg = scenario && ((scenario.ecg && scenario.ecg.image) ? scenario.ecg : (scenario.investigations && scenario.investigations.ecg));
            const key = ecg && ecg.image;
            return (INV && key && INV.ecgImageFits(key, state.rhythm)) ? key : null;
        })();
        // Fetch the scenario's own images when it loads, so they show at once when a result is sent
        // (the service worker stores each one; they are not stored in advance with the rest of the site).
        const scenarioImageKeys = (() => {
            if (!INV || !scenario) return '';
            const keys = [scenario.chestXray, scenario.ct, scenario.pocus, scenario.ecg, ...Object.values(scenario.investigations || {})]
                .map(r => r && typeof r === 'object' ? r.image : null).filter(k => k && INV.IMAGES[k]);
            return [...new Set(keys)].join(' ');
        })();
        useEffect(() => {
            scenarioImageKeys.split(' ').filter(Boolean).forEach(k => { const im = new Image(); im.src = INV.IMAGES[k].loop || INV.IMAGES[k].src; });
        }, [scenarioImageKeys]);
        const canvasRef = useRef(null);
        
        // Result cards are told apart by the exact stamp they carry, not by "newer than the last":
        // a team press here stamps the tablet's clock and the controller stamps the laptop's, and
        // comparing the two used to drop the controller's result or clear when the tablet ran fast.
        const seenPopups = useRef(new Set());
        const popupSeen = (ts) => seenPopups.current.has(ts);
        const markPopup = (ts) => { seenPopups.current.add(ts); if (seenPopups.current.size > 500) seenPopups.current = new Set(Array.from(seenPopups.current).slice(-250)); };
        const simChannel = useRef(null);

        useEffect(() => {
            if (show12Lead && canvasRef.current) {
                render12Lead(canvasRef.current, state.rhythm, state.scenario, state.vitals?.hr);
            }
        }, [show12Lead, state.rhythm, state.vitals?.hr]);

        useEffect(() => {
            // The 12-lead bridge is a local nicety; everything clinical arrives over Firebase. Older iOS
            // Safari has no BroadcastChannel and throwing here would blank the student monitor entirely.
            if (simChannel.current === null) {
                try { simChannel.current = ('BroadcastChannel' in window) ? new BroadcastChannel('sim_channel') : null; }
                catch (e) { console.warn('BroadcastChannel unavailable on monitor', e); simChannel.current = null; }
            }
            if (!simChannel.current) return;
            simChannel.current.onmessage = (event) => {
                if (event.data.type === 'SHOW_12LEAD') {
                    setShow12Lead(true);
                }
            };
            return () => {
                if (simChannel.current) {
                    simChannel.current.close();
                    simChannel.current = null;
                }
            };
        }, []);

        useEffect(() => {
            // A clear from the controller. Only a clear newer than the result on screen: the controller's
            // live updates carry its last popup, which must not wipe a result the team opened here since.
            // (The database drops null fields, so a synced clear arrives with no type at all.)
            if (monitorPopup && !monitorPopup.type) {
                if (!monitorPopup.timestamp || popupSeen(monitorPopup.timestamp)) return;
                markPopup(monitorPopup.timestamp);
                if (invToast) setInvToast(null);
                if (show12Lead) setShow12Lead(false);
                setViewImage(null);
                return;
            }

            if (monitorPopup && monitorPopup.type && monitorPopup.timestamp && !popupSeen(monitorPopup.timestamp)) {
                markPopup(monitorPopup.timestamp);
                const type = monitorPopup.type;
                // The patient picture is drawn over the whole screen by MonitorContainer, not as a result card.
                if (type === 'Patient picture') { setInvToast(null); setViewImage(null); return; }
                // The end-of-run feedback board is drawn by the finished screen below, not as a result card.
                if (type === 'Feedback') { setInvToast(null); setViewImage(null); return; }
                let title = type === 'CBG' ? 'Capillary gas' : type;
                let content = "No findings recorded.";

                const ct = monitorPopup.customText;
                // The VBG as the analyser prints it: white paper, sections, flags and reference limits.
                // (Values stay at least 16 px on a room screen so they read from across the room.)
                const vbgGrid = (v) => <GasPrintout gas={v} />;
                // The result as data/investigations.js resolveResult gives it: the scenario's own result
                // with its picture, or a picture made for it (a normal film for the patient's age, the
                // scan's windows, a 12-lead drawn from the live rhythm, the urine dipstick).
                let res = null;
                if (ct && typeof ct === 'object' && ct.__vbg) {
                    // Structured VBG payload from revealInvestigation('VBG')
                    content = vbgGrid(ct);
                } else if (ct) {
                    content = ct;
                } else if (type === 'VBG' && scenario && scenario.vbg) {
                    content = vbgGrid(Object.assign({ sample: 'Venous' }, scenario.vbg));
                } else if (scenario && INV && INV.resolveResult && INV.FIELD[type]) {
                    res = INV.resolveResult(scenario, type, { rhythm: state.rhythm, age: scenario.patientAge }, { normal: !!monitorPopup.normal });
                    content = res.text || (res.live12 || res.urine ? '' : content);
                }
                // The image: one the facilitator chose with the result, or the resolved one. A chosen
                // ECG image only while the rhythm still fits it.
                let image = monitorPopup.image || (res && (res.image || (res.images[0] && res.images[0].key))) || null;
                if (image && type === 'ECG' && INV && !INV.ecgImageFits(image, state.rhythm)) image = null;
                const images = (!monitorPopup.image && res && res.images.length > 1) ? res.images : null;
                // A 12-lead drawn from the rhythm and rate at the moment the result was taken (not under a
                // report the facilitator typed, which the drawing might contradict).
                const live12 = (!image && type === 'ECG' && !ct && res && res.live12)
                    ? { rhythm: state.rhythm, hr: state.vitals ? state.vitals.hr : null } : null;
                // A course image the controller copies to the session can arrive just after its result:
                // remember it, and the effect below adds it to the card once it is registered.
                pendingImage.current = null;
                if (image && !(INV && INV.imageFor(image))) { if (String(image).startsWith('course:')) pendingImage.current = image; image = null; }
                setViewImage(null);
                setInvToast({ title, content, image, images, live12, urine: res ? res.urine : null, hideReport: !!monitorPopup.hideReport, gas: !!(ct && typeof ct === 'object' && ct.__vbg) || (type === 'VBG' && !ct && !!(scenario && scenario.vbg)) });
            }
        }, [monitorPopup, scenario]);
        useEffect(() => {
            const key = pendingImage.current;
            if (!key || !(INV && INV.imageFor(key))) return;
            pendingImage.current = null;
            setInvToast(t => (t && !t.image) ? { ...t, image: key } : t);
        }, [courseImageTick]);

        // A tap inside the embedded defib or ventilator (iframes) never reaches this page, so the
        // device pages post a message on their first touch and the monitor's sound is enabled from
        // it (the child frame's gesture also activates this page). Without it, a team working only on
        // the hosted defib had no sound, with the "Tap to Enable Sound" card hidden behind it.
        const enableAudioRef = useRef(null);
        useEffect(() => {
            const onMsg = (e) => {
                if (e.origin !== window.location.origin || !e.data || e.data.type !== 'wmebem-device-gesture') return;
                if (enableAudioRef.current) enableAudioRef.current();
            };
            window.addEventListener('message', onMsg);
            return () => window.removeEventListener('message', onMsg);
        }, []);
        // The arrest view's status: SHOCK DELIVERED for three seconds after a shock (timed from
        // when THIS screen saw it, so the controller's clock does not matter), not for as long as
        // the screen flash happens to be red.
        const lastShockAt = state.defib ? state.defib.lastShockAt : null;
        const seenShockRef = useRef(lastShockAt);
        const [shockShownAt, setShockShownAt] = useState(null);
        useEffect(() => {
            if (!lastShockAt || lastShockAt === seenShockRef.current) { seenShockRef.current = lastShockAt; return; }
            seenShockRef.current = lastShockAt;
            setShockShownAt(Date.now());
            const id = setTimeout(() => setShockShownAt(null), 3000);
            return () => clearTimeout(id);
        }, [lastShockAt]);

        // ---- WAVE 5 / ITEM 1: SESSION-COMPLETE STATE -----------------------------------------
        // The monitor used to render a bare black div when the facilitator pressed Finish, so the
        // trainees' screen simply went blank with no explanation — no crash, no console error, just
        // nothing. `isFinished` already travels in the sync payload (set by STOP_SIM, carried by
        // SYNC_FROM_MASTER), so this state is reused rather than invented.
        //
        // ASSESSOR-ONLY BOUNDARY (Wave 3 / B4). This card is PATIENT-FACING. It deliberately shows
        // no outcome, no diagnosis, no score, no rhythm and no conversion history — exactly like the
        // rest of the monitor, which never receives rhythmEvent/lastConversion at all. It says only
        // that the session has ended and to turn to the facilitator for the debrief. The one exception is
        // the feedback board, which the facilitator chooses to show (data/screens/debrief.js).
        if (state.isFinished && monitorPopup && monitorPopup.type === 'Feedback' && monitorPopup.feedback) {
            return <FeedbackBoard fb={monitorPopup.feedback} onRestart={onRestart} />;
        }
        if (state.isFinished) {
            return (
                <div className="h-full w-full bg-black text-white flex items-center justify-center p-6" role="status" aria-live="polite">
                    <div className="max-w-xl w-full bg-slate-900 border border-slate-700 rounded-lg shadow-2xl p-8 text-center animate-fadeIn">
                        <Lucide icon="check-circle" className="w-14 h-14 text-emerald-500 mx-auto mb-4" />
                        <h1 className="text-3xl font-bold tracking-wide mb-2">Simulation complete</h1>
                        <p className="text-slate-300 text-lg mb-4">This session has ended. The monitor is no longer live.</p>
                        <p className="text-slate-400 text-sm">Please turn to your facilitator — the debrief happens with them, not on this screen.</p>
                        <FinishedActions onRestart={onRestart} />
                        <div className="mt-6 pt-4 border-t border-slate-800 text-xs text-slate-400 font-mono uppercase tracking-widest">Monitor standby</div>
                    </div>
                </div>
            );
        }

        const handleEnableAudio = () => {
            requestWakeLock();
            const result = enableAudio();
            // Hidden only once the sound has really started; if the browser still refuses, the button
            // stays so the next tap can try again.
            if (result && typeof result.then === 'function') result.then(ok => setAudioEnabled(ok !== false)).catch(() => setAudioEnabled(false));
            else setAudioEnabled(true);
        };
        enableAudioRef.current = audioEnabled ? null : handleEnableAudio;
        const isPaeds = scenario && (scenario.ageRange === 'Paediatric' || scenario.wetflag);
        // The WETFLAG card: the facilitator's own (any scenario, any age: state.wetflagCard on the
        // controller, defib.wetflagCard on a patient screen) or a child scenario's own WETFLAG.
        const wfCard = state.wetflagCard || (state.defib && state.defib.wetflagCard) || null;
        const wf = showWetflag ? (wfCard || (isPaeds && scenario && scenario.wetflag) || null) : null;
        const wfAge = wfCard ? wfCard.age : (scenario ? scenario.patientAge : null);
        const thresholds = (window.getAlarmThresholds && window.getAlarmThresholds(scenario?.patientAge ?? 40)) || { hr: {low:40,high:130}, rr:{low:8,high:30}, spO2:90 };

        const tileCount = 4 + (hasArtLine ? 1 : 0) + (etco2Enabled ? 1 : 0);
        const anaesOn = !!(state.anaes && state.anaes.on && window.AnaesMonitor && hasMonitoring);
        const denseTiles = tileCount >= 5;      // smaller type so the numbers fit a tablet-width tile
        // A pulseless ORGANISED rhythm (PEA, pulseless VT, agonal) is held at HR 0 but still draws
        // complexes; a real monitor counts them, so the tile shows the rate that is drawn (the
        // same number the defib shows). VF and asystole have no QRS to count and are unchanged.
        const hrShown = (() => {
            const RG = window.RHYTHMS;
            if (!RG || !RG.isPulseless(rhythm) || vitals.hr > 0) return vitals.hr;
            const q = RG.displayRate(rhythm, vitals.hr);
            return q === null ? vitals.hr : q;
        })();
        // VF and asystole have no QRS to count: the HR tile reads '---' in red, as the defib does
        // (pulseless organised rhythms still show the rate that is drawn, above).
        const hrNoCount = (() => {
            const RG = window.RHYTHMS;
            return !!(RG && RG.isPulseless(rhythm) && RG.displayRate(rhythm, vitals.hr) === null);
        })() || !!(state.noise && state.noise.leadoff && !sSpo2);   // lead off and no pleth to count from
        // A pulseless patient gives the probe no pulse to read, and an arrested patient takes no breaths: the SpO2
        // and RR tiles read '---' like the HR, not a large "0" (start-up review, 2 Jan 2027). A rate that is being
        // given (bagging, a ventilator) still shows.
        const noPulse = !!(window.RHYTHMS && window.RHYTHMS.isPulseless(rhythm));
        const spo2NoCount = noPulse && !(Number(vitals.spO2) > 0);
        const rrNoCount = noPulse && !(Number(vitals.rr) > 0);
        // A badly damped arterial line reads wrong, exactly as a real one does: underdamped
        // overestimates systolic, overdamped underestimates it; the mean stays the same.
        const abpShown = (() => {
            const b = window.RHYTHMS && window.RHYTHMS.artDisplayBias ? window.RHYTHMS.artDisplayBias(state.noise && state.noise.art) : { sys: 0, dia: 0 };
            if (!(vitals.bpSys > 0) || (window.RHYTHMS && window.RHYTHMS.isPulseless(rhythm))) return { sys: vitals.bpSys, dia: vitals.bpDia };
            return { sys: Math.round(vitals.bpSys + b.sys), dia: Math.max(0, Math.round(vitals.bpDia + b.dia)) };
        })();
        const shortLandscapeCols = () => tileCount === 4 ? '[@media(orientation:landscape)_and_(max-height:500px)]:grid-cols-4' : tileCount === 5 ? '[@media(orientation:landscape)_and_(max-height:500px)]:grid-cols-5' : '[@media(orientation:landscape)_and_(max-height:500px)]:grid-cols-6';
        const getGridCols = () => {
            const count = tileCount;
            if (count === 4) return 'md:grid-cols-4';
            if (count === 5) return 'md:grid-cols-5';
            return 'md:grid-cols-6';
        };

        return (
            <div className={`h-full w-full flex flex-col bg-black text-white transition-colors duration-200 ${flash === 'red' ? 'flash-red' : (flash === 'green' ? 'flash-green' : '')} relative overflow-hidden`}>
                {syncProblem && (
                    <div role="alert" className="absolute top-0 inset-x-0 z-[130] bg-red-950/95 border-b border-red-500 px-4 py-2 text-center text-sm font-bold text-red-100 shadow-lg">
                        <span>Disconnected from live session.</span>
                        {syncStatus.message && <span className="ml-2 font-normal text-red-200">{syncStatus.message}</span>}
                        {window.DeviceLinkControl && <window.DeviceLinkControl compact />}
                    </div>
                )}
                {/* Above everything on this page (the arrest view, the devices, the switcher), and always a
                    button at the top rather than a full-screen card: the obs stay readable before anyone taps
                    (a TV may have no touch at all), and the learner's first press on a device is not swallowed.
                    A press on the device enables the sound too (the device page posts its gesture here). */}
                {!audioEnabled && (
                    <button type="button" onClick={handleEnableAudio} data-testid="enable-sound"
                            className={`absolute top-0.5 left-1/2 -translate-x-1/2 z-[140] min-h-[44px] px-4 rounded-xl bg-slate-800/95 border border-sky-500 text-white font-bold shadow-lg flex items-center gap-2 whitespace-nowrap ${shownView === 'monitor' ? 'text-base max-md:text-sm' : 'text-sm'}`}>
                        <Lucide icon="volume-2" className="w-5 h-5 text-sky-400"/> Tap to Enable Sound
                    </button>
                )}
                
                {(() => {
                    // The result card. With an image it is wider (a 12-lead needs the width) and the
                    // image opens full screen when tapped; the credit sits under it in small print. If the
                    // image cannot load (offline before it was fetched), the card shows the written report.
                    // Several pictures (a scan's windows): the chosen one is shown big, the rest as tabs.
                    const pics = invToast && invToast.images && invToast.images.length > 1 ? invToast.images : null;
                    const shownKey = pics ? (pics[invToast.imgIdx || 0] || pics[0]).key : (invToast ? invToast.image : null);
                    const img = shownKey && INV ? INV.imageFor(shownKey) : null;
                    const live12 = invToast && !img ? invToast.live12 : null;
                    const urine = invToast && !img ? invToast.urine : null;
                    const wide = !!img || !!live12;
                    return (
                        <div className={`absolute top-4 right-4 z-[70] transition-all duration-500 ${invToast ? 'translate-x-0 opacity-100' : 'translate-x-10 opacity-0 pointer-events-none'} ${(viewImage || viewEcg) ? 'hidden' : ''}`}>
                            <div className={`bg-slate-800 border-l-4 border-purple-500 rounded shadow-2xl p-3 sm:p-4 max-w-[92vw] ${wide ? ((live12 || img.modality === 'ECG') ? 'w-[760px]' : 'w-[520px]') : (invToast && invToast.gas ? 'w-[30rem] xl:w-[32rem]' : 'w-96 xl:w-[30rem] 2xl:w-[36rem]')}`} data-testid="inv-result">
                                <div className="flex justify-between items-start mb-2">
                                    <h3 className="text-purple-400 font-bold uppercase text-base md:text-lg flex items-center gap-2"><Lucide icon="activity" className="w-5 h-5"/> {invToast?.title} Result</h3>
                                    {/* 44 px to touch; the negative margin keeps the card's layout as it was */}
                                    <button aria-label="Dismiss investigation result" data-testid="inv-result-close" onClick={()=>{ setInvToast(null); setViewImage(null); }} className="-mt-3 -mr-3 min-w-[44px] min-h-[44px] flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-700/60 pointer-events-auto"><Lucide icon="x" className="w-5 h-5"/></button>
                                </div>
                                {pics && img && (
                                    <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Scan views" data-testid="inv-image-tabs">
                                        {pics.map((p, i) => (
                                            <button key={p.key} type="button" aria-pressed={(invToast.imgIdx || 0) === i} onClick={() => setInvToast(t => t ? { ...t, imgIdx: i } : t)}
                                                    className={`min-h-[36px] px-3 rounded text-sm font-bold border ${(invToast.imgIdx || 0) === i ? 'bg-purple-600 border-purple-400 text-white' : 'bg-slate-700 border-slate-600 text-slate-200 hover:bg-slate-600'}`}>{p.label}</button>
                                        ))}
                                    </div>
                                )}
                                {img && (
                                    <figure className="mb-2">
                                        <button type="button" onClick={() => setViewImage(shownKey)} className="block w-full bg-black rounded overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400" aria-label={`Open the ${img.modality === 'ECG' ? '12-lead ECG' : invToast.title} image full screen`}>
                                            {/* An ultrasound clip plays as a short loop (img.loop); if it cannot load, its still frame is used. */}
                                            <img key={shownKey} src={img.loop || img.src} alt={img.modality === 'ECG' ? '12-lead ECG' : `${invToast.title} image`} className={`w-full object-contain ${img.modality === 'ECG' ? 'max-h-[42vh] bg-white' : 'max-h-[48vh]'}`} data-testid="inv-image"
                                                onError={(e) => { if (img.loop && !e.currentTarget.src.endsWith(img.src)) { e.currentTarget.src = img.src; return; } setInvToast(t => (t && (t.image === shownKey || t.images)) ? { ...t, image: null, images: null, hideReport: false } : t); }} />
                                        </button>
                                        <figcaption className="text-[10px] text-slate-400 mt-1 leading-tight">Tap to enlarge. Image: {INV.creditText(img)}.</figcaption>
                                    </figure>
                                )}
                                {live12 && (
                                    <figure className="mb-2">
                                        <button type="button" onClick={() => setViewEcg(live12)} className="block w-full bg-white rounded overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400" aria-label="Open the 12-lead ECG full screen">
                                            <Live12Lead rhythm={live12.rhythm} hr={live12.hr} scenario={scenario} className="w-full max-h-[42vh] bg-white" testId="inv-ecg-live" />
                                        </button>
                                        <figcaption className="text-[10px] text-slate-400 mt-1 leading-tight">Tap to enlarge. Recorded from the patient's rhythm when the ECG was taken.</figcaption>
                                    </figure>
                                )}
                                {urine && <div className="mb-2"><UrineDipstick urine={urine} /></div>}
                                {!((img || live12) && invToast.hideReport) && !urine && invToast?.content && (
                                    <div className="text-white text-base md:text-lg font-medium leading-relaxed whitespace-pre-line">
                                        {invToast?.content}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })()}

                {viewImage && INV && INV.imageFor(viewImage) && (
                    <Modal label="Investigation image" onClose={() => setViewImage(null)}>
                        <div className="bg-black/95 flex flex-col items-center justify-center p-3 w-[96vw] h-[94vh]" onClick={() => setViewImage(null)}>
                            <img src={INV.imageFor(viewImage).loop || INV.imageFor(viewImage).src} onError={(e) => { const im = INV.imageFor(viewImage); if (im.loop && !e.currentTarget.src.endsWith(im.src)) e.currentTarget.src = im.src; }} alt="Investigation image, full screen" className="max-w-full max-h-[86vh] object-contain bg-white" data-testid="inv-image-full" />
                            <div className="text-[11px] text-slate-400 mt-2">Tap to close. Image: {INV.creditText(INV.imageFor(viewImage))}.</div>
                        </div>
                    </Modal>
                )}

                {viewEcg && (
                    <Modal label="12-lead ECG" onClose={() => setViewEcg(null)}>
                        <div className="bg-black/95 flex flex-col items-center justify-center p-3 w-[96vw] h-[94vh]" onClick={() => setViewEcg(null)}>
                            <Live12Lead rhythm={viewEcg.rhythm} hr={viewEcg.hr} scenario={scenario} className="bg-white rounded max-w-full max-h-[86vh]" testId="inv-ecg-live-full" />
                            <div className="text-[11px] text-slate-400 mt-2">Tap to close.</div>
                        </div>
                    </Modal>
                )}

                {showNotes && notesOn && (
                    <window.NotesView.NotesViewer notes={PN.build(notesInput)} onClose={() => setShowNotes(false)} />
                )}
                {show12Lead && (
                    <Modal label="12-lead analysis" onClose={() => setShow12Lead(false)}>
                        <div className="bg-black/90 flex flex-col items-center justify-center p-4 animate-fadeIn">
                            <h2 className="text-white font-mono text-xl mb-2">12-LEAD ANALYSIS (Tap to Close)</h2>
                            {scenarioEcgImage ? (
                                <>
                                    <img src={INV.imageFor(scenarioEcgImage).src} alt="12-lead ECG" className="bg-white rounded shadow-lg max-w-full max-h-[78vh] cursor-pointer" onClick={() => setShow12Lead(false)} data-testid="ecg-12lead-image" />
                                    <div className="text-[11px] text-slate-400 mt-2">A real 12-lead ECG. Image: {INV.creditText(INV.imageFor(scenarioEcgImage))}.</div>
                                </>
                            ) : (
                                <canvas ref={canvasRef} width="1000" height="640" className="bg-white rounded shadow-lg max-w-full max-h-[80vh] cursor-pointer" onClick={() => setShow12Lead(false)} />
                            )}
                            {/* No printed interpretation: naming the rhythm here handed the team the answer. */}
                        </div>
                    </Modal>
                )}

                {/* A1-A3: the assessor's Defib toggle (state.defibPanelOpen, synced over Firebase
                    exactly like arrestPanelOpen) opens a WORKING defibrillator here, with the obs
                    still visible alongside it. */}
                {/* The defib and ventilator pages themselves are hosted by MonitorContainer. */}
                {(defibHere || ventHere) && !switcherInline && (
                    <ScreenSwitcher options={switchOptions} value={shownView} onChange={setFrontView} />
                )}

                {arrestPanelOpen && !defibHere && (
                    <div className="absolute inset-0 z-[100] bg-black flex flex-col animate-fadeIn">
                        <div className="bg-slate-900 border-b border-slate-700 p-2 flex justify-between items-center">
                            <div className="text-slate-300 font-bold uppercase tracking-wider flex items-center gap-2">
                                <Lucide icon="zap" className="text-red-500" /> Manual Defibrillator
                            </div>
                            <div className="text-red-500 font-mono font-bold animate-pulse text-xl">MANUAL DEFIBRILLATOR MODE</div>
                            <div className="text-slate-400">{new Date().toLocaleTimeString('en-GB')}</div>
                        </div>

                        {/* Lead II and pads, plus the capnogram when capnography is attached: during
                            CPR it shows compression quality, and a sudden rise in ETCO2 is often
                            the first sign of ROSC. */}
                        <div className={`flex-grow min-h-0 relative bg-black grid ${etco2Enabled ? 'grid-rows-3' : 'grid-rows-2'}`}>
                             <div className="relative min-h-0 border-b border-slate-800">
                                <ECGMonitor noise={state.noise} rhythmType={rhythm} hr={vitals.hr} rr={0} spO2={0} isPaused={false} showTraces={true} showPleth={false} showResp={false} showEtco2={false} showArt={false} isCPR={cprInProgress} className="h-full" rhythmLabel="LEAD II" />
                             </div>
                             <div className={`relative min-h-0 ${etco2Enabled ? 'border-b border-slate-800' : ''}`}>
                                <ECGMonitor noise={state.noise} rhythmType={rhythm} hr={vitals.hr} rr={0} spO2={0} isPaused={false} showTraces={true} showPleth={false} showResp={false} showEtco2={false} showArt={false} isCPR={cprInProgress} className="h-full" rhythmLabel="PADS" />
                             </div>
                             {etco2Enabled && (
                                <div className="relative min-h-0" data-testid="arrest-capnogram">
                                    <ECGMonitor noise={state.noise} rhythmType={rhythm} hr={vitals.hr} rr={vitals.rr} etco2={vitals.etco2} isPaused={false} showTraces={true}
                                                showEcg={false} showPleth={false} showResp={false} showEtco2={true} showArt={false}
                                                isCPR={cprInProgress} cprBadge={false} co2Pathology={etco2Pathology || 'normal'} co2Severity={co2Severity}
                                                ventilating={capnoVentilating} className="h-full" />
                                    <div className="absolute bottom-1 right-2 z-20 font-mono text-purple-400 font-bold text-2xl">ETCO2 {Number.isFinite(vitals.etco2) ? vitals.etco2.toFixed(1) : '--'} <span className="text-xs text-purple-300/80">kPa</span></div>
                                </div>
                             )}
                        </div>

                        <div className="bg-slate-900 p-4 border-t border-slate-700 grid grid-cols-4 gap-4">
                             <div className="bg-black border border-slate-700 rounded p-2 text-center flex flex-col justify-center">
                                 <div className="text-slate-400 text-xs uppercase mb-1">Energy Select</div>
                                 <div className="text-3xl font-mono text-yellow-500 font-bold">{(state.defib && state.defib.energy) || window.RHYTHMS.recommendedEnergy(scenario?.wetflag?.weight, scenario?.patientAge)} J</div>
                             </div>
                             <div className="bg-black border border-slate-700 rounded p-2 text-center flex flex-col justify-center">
                                 <div className="text-slate-400 text-xs uppercase mb-1">Status</div>
                                 <div className="text-xl font-mono text-white font-bold">{(() => {
                                     const d = state.defib || {};
                                     if (flash === 'yellow') return 'CHARGING...';
                                     if (d.charged) return `CHARGED${d.chargeEnergy ? ` ${d.chargeEnergy} J` : ''}`;
                                     if (shockShownAt) return 'SHOCK DELIVERED';
                                     return 'READY';
                                 })()}</div>
                             </div>
                             
                             <div className="col-span-2 flex items-center justify-end gap-4">
                                 <div className="text-slate-400 text-sm uppercase font-bold mr-4">CPR Timer: <span className="text-white text-xl font-mono">{Math.floor(state.cycleTimer/60)}:{(state.cycleTimer%60).toString().padStart(2,'0')}</span></div>
                             </div>
                        </div>
                    </div>
                )}

                <div className={`flex-grow flex flex-col p-2 md:p-3 gap-2 h-full relative z-10 ${wf ? 'md:pr-52' : ''}`}>
                    <div className="flex-grow relative border border-slate-800 rounded overflow-hidden flex flex-col min-h-0 bg-black">
                        {hasMonitoring && theatre && (() => {
                            // One row per trace lane, in the lanes' own order and height (data/components.js LANE_ORDER),
                            // so each number sits beside the curve it belongs to.
                            const pulseless = !!(window.RHYTHMS && window.RHYTHMS.isPulseless(rhythm));
                            const mean = (sy, di) => Number.isFinite(sy) && Number.isFinite(di) ? Math.round(di + (sy - di) / 3) : null;
                            const row = (key, label, unit, colour, value, alert, extra) => (
                                <div key={key} data-testid={`theatre-${key}`} className={`flex-1 min-h-0 flex items-center gap-2 px-2 border-l border-slate-800 ${alert ? 'bg-red-900/40' : ''}`}>
                                    <div className="flex flex-col self-start pt-1 leading-tight">
                                        <span className={`text-xs lg:text-sm font-bold ${colour}`}>{label}</span>
                                        {unit && <span className="text-[10px] lg:text-xs text-slate-400">{unit}</span>}
                                    </div>
                                    <span className={`font-mono font-bold leading-none whitespace-nowrap text-[clamp(1.75rem,min(7vw,11vh),6rem)] ${value === null ? 'text-slate-600' : colour}`}>{value === null ? '--' : value}</span>
                                    {extra}
                                </div>
                            );
                            const rows = [];
                            rows.push(row('hr', 'HR', 'bpm', 'text-green-500', sEcg ? (hrNoCount ? '---' : formatVitalValue(hrShown)) : null, sEcg && (hrNoCount || hrShown > thresholds.hr.high || hrShown < thresholds.hr.low),
                                sSpo2 ? <span className="ml-auto self-start pt-1 flex flex-col items-end leading-tight" data-testid="theatre-pulse"><span className="text-xs lg:text-sm font-bold text-blue-400">Pulse</span><span className="font-mono font-bold text-blue-400 text-[clamp(1rem,min(3vw,5vh),2.5rem)] leading-none">{pulseless || !Number.isFinite(vitals.hr) ? '--' : formatVitalValue(vitals.hr)}</span></span> : null));
                            rows.push(row('spo2', <span>SpO<sub>2</sub></span>, '%', 'text-blue-400', sSpo2 ? (spo2NoCount ? '---' : formatVitalValue(vitals.spO2)) : null, sSpo2 && vitals.spO2 < thresholds.spO2));
                            if (hasArtLine) rows.push(row('abp', 'ABP', 'mmHg', 'text-red-500', `${formatVitalValue(abpShown.sys)}/${formatVitalValue(abpShown.dia)}`, abpShown.sys < (thresholds.bpSys || 90),
                                <span className="font-mono font-bold text-red-500 text-[clamp(1rem,min(3vw,5vh),2.5rem)] leading-none">({mean(abpShown.sys, abpShown.dia) ?? '--'})</span>));
                            rows.push(row('rr', 'RR', '/min', 'text-yellow-500', (sEcg || etco2Enabled) ? (rrNoCount ? '---' : formatVitalValue(vitals.rr)) : null, (sEcg || etco2Enabled) && (vitals.rr > thresholds.rr.high || vitals.rr < thresholds.rr.low)));
                            if (etco2Enabled) rows.push(row('etco2', <span>etCO<sub>2</sub></span>, 'kPa', 'text-purple-400', formatVitalValue(vitals.etco2, 1), vitals.etco2 < 4.0 || vitals.etco2 > 6.5));
                            return <div data-testid="theatre-numerics" className="absolute inset-y-0 right-0 w-[34%] md:w-[28%] z-10 flex flex-col bg-black">{rows}</div>;
                        })()}
                        {hasMonitoring ? (
                            <ECGMonitor noise={state.noise} rhythmType={rhythm} hr={vitals.hr} rr={vitals.rr} spO2={vitals.spO2} etco2={vitals.etco2}
                                        isPaused={false} showTraces={true}
                                        showEcg={sEcg} showPleth={sSpo2} showResp={sEcg}
                                        // A removed ECG/SpO2 sensor leaves its lane in place and
                                        // BLANK ("leads off" / "no probe"), matching the numeric
                                        // tiles, which also stay put and read "Off".
                                        reserveLanes={['ecg', 'pleth', 'resp']}
                                        showEtco2={etco2Enabled} showArt={hasArtLine}
                                        isCPR={cprInProgress} co2Pathology={etco2Pathology || 'normal'}
                                        co2Severity={co2Severity}
                                        ventilating={capnoVentilating} className={theatre ? 'h-full w-[66%] md:w-[72%]' : 'h-full'} rhythmLabel="ECG" />
                        ) : (
                            <div className="flex items-center justify-center h-full text-slate-700 font-mono text-xl animate-pulse">NO SENSOR DETECTED</div>
                        )}
                        {/* Screen controls, deliberately small and dim so they never compete with
                            the patient's data. The chip says whether the screen will stay awake. */}
                        <div className="absolute bottom-2 right-2 z-20 flex items-center gap-1 opacity-60 hover:opacity-100 transition-opacity">
                            <span title={wakeState === 'on' ? 'This screen will stay on while the monitor is open.' : wakeState === 'unsupported' ? 'This browser cannot keep the screen awake. Set the tablet\'s auto-lock to Never for the session.' : 'Screen may sleep. Tap the screen (or Full screen) to try again, or set auto-lock to Never.'}
                                  className={`hidden sm:flex items-center gap-1 px-1.5 py-1 rounded border text-[9px] font-bold uppercase tracking-wider ${wakeState === 'on' ? 'border-slate-700 text-slate-400' : 'border-amber-700 text-amber-400'}`}>
                                <Lucide icon="sun" className="w-3 h-3" /> {wakeState === 'on' ? 'Awake' : 'May sleep'}
                            </span>
                            <button onClick={toggleTheatre} data-testid="monitor-layout" aria-pressed={theatre} title={theatre ? 'Theatre layout (numbers beside the traces). Press for the standard layout.' : 'Standard layout. Press for the theatre layout (numbers beside the traces).'}
                                    className={`min-h-[44px] px-2 rounded border bg-black/60 text-[10px] font-bold uppercase tracking-wider ${theatre ? 'border-sky-600 text-sky-300' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
                                {theatre ? 'Theatre layout' : 'Layout'}
                            </button>
                            {fsSupported && (
                                <button onClick={toggleFullscreen} aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'} title={isFullscreen ? 'Exit full screen' : 'Full screen'}
                                        className="p-1.5 rounded border border-slate-700 bg-black/60 text-slate-400 hover:text-white">
                                    <Lucide icon={isFullscreen ? 'minimize' : 'maximize'} className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                        {state.monitorTimer?.visible && (
                            <div className="absolute top-2 right-2 bg-black/50 text-slate-300 font-mono font-bold text-4xl md:text-6xl px-4 py-2 rounded border border-slate-700 shadow-2xl">
                                {Math.floor(state.monitorTimer.time/60).toString().padStart(2,'0')}:{(state.monitorTimer.time%60).toString().padStart(2,'0')}
                            </div>
                        )}
                    </div>

                    {/* Phones: portrait gets taller tiles (at 28vh a 16:9 phone left the NIBP number no room
                        beside its Cycle / Auto buttons); a short landscape screen (a phone on its side) puts
                        all the tiles in one row, as a tablet does, so each is tall enough for its number. */}
                    {/* The anaesthetic layout: gases, MAC and spirometry under the traces (data/screens/anaesmonitor.js),
                        when the facilitator has switched the anaesthetic monitor on. The obs tiles give up some height for it. */}
                    {anaesOn && <window.AnaesMonitor anaes={state.anaes} etco2={vitals.etco2} etco2Enabled={etco2Enabled} />}
                    {theatre && (() => {
                        const has = Number.isFinite(nibp.sys) && Number.isFinite(nibp.dia);
                        const mean = has ? Math.round(nibp.dia + (nibp.sys - nibp.dia) / 3) : null;
                        const low = has && nibp.sys < (thresholds.bpSys || 90);
                        const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                        return (
                            <div data-testid="theatre-nbp" className={`flex-none flex items-center gap-3 md:gap-5 px-3 py-1 rounded border ${low ? 'border-red-500 bg-red-900/20' : 'border-slate-800 bg-black'} min-h-[72px]`}>
                                <div className="flex flex-col leading-tight">
                                    <span className="text-xs lg:text-sm font-bold text-fuchsia-400">NBP</span>
                                    <span className="text-[10px] lg:text-xs text-slate-400">mmHg</span>
                                    <span className="text-[10px] lg:text-xs text-fuchsia-300/80 whitespace-nowrap">{!sNibp ? 'cuff off' : nibp.inflating ? 'measuring' : nibp.mode === 'auto' ? 'Auto' : 'Manual'}{nibp.lastTaken ? ` ${clock(nibp.lastTaken)}` : ''}</span>
                                </div>
                                <button type="button" onClick={sNibp ? triggerNIBP : undefined} disabled={!sNibp} aria-label="Measure blood pressure" data-testid="theatre-nbp-value"
                                        className="font-mono font-bold leading-none whitespace-nowrap text-fuchsia-400 text-[clamp(1.75rem,min(6vw,9vh),4.5rem)] min-h-[44px] text-left">
                                    {has ? `${formatVitalValue(nibp.sys)}/${formatVitalValue(nibp.dia)}` : '--/--'} <span className="text-[0.7em]">({mean ?? '--'})</span>
                                </button>
                                <ul aria-label="Earlier blood pressure readings" data-testid="theatre-nbp-history" className="hidden sm:grid grid-flow-col grid-rows-3 gap-x-4 font-mono text-[11px] lg:text-sm text-fuchsia-300/90 leading-tight min-w-0 overflow-hidden">
                                    {nibpLog.slice(1).map(r => <li key={r.t} className="whitespace-nowrap">{clock(r.t)} {formatVitalValue(r.sys)}/{formatVitalValue(r.dia)} ({Math.round(r.dia + (r.sys - r.dia) / 3)})</li>)}
                                </ul>
                                {sNibp && (
                                    <div className="ml-auto flex gap-2" data-testid="nibp-buttons">
                                        <button onClick={() => { (nibp.inflating && sim.stopNIBP) ? sim.stopNIBP() : triggerNIBP(); }} className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs lg:text-sm font-bold px-3 rounded border border-slate-600 uppercase min-h-[44px] min-w-[64px]">{nibp.inflating ? 'Stop' : 'Cycle'}</button>
                                        <button onClick={() => toggleNIBPMode()} aria-pressed={nibp.mode === 'auto'} className={`text-xs lg:text-sm font-bold px-3 rounded border uppercase min-h-[44px] min-w-[64px] ${nibp.mode === 'auto' ? 'bg-emerald-900/80 border-emerald-500 text-emerald-400' : 'bg-slate-800 border-slate-600 text-slate-400'}`}>Auto</button>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                    {!theatre && <div data-testid="obs-tiles" className={`flex-none grid grid-cols-2 ${getGridCols()} auto-rows-fr gap-2 ${anaesOn ? (tileCount > 4 ? 'h-[34vh]' : 'h-[28vh]') : (tileCount > 4 ? 'h-[46vh]' : 'h-[38vh]')} ${anaesOn ? 'md:h-[20vh]' : 'md:h-[28vh]'} ${shortLandscapeCols()} [@media(orientation:landscape)_and_(max-height:500px)]:h-[32vh]`}>
                        <VitalDisplay label="Heart Rate" value={hrShown} prev={prevVitals.hr} unit="bpm" alert={hrNoCount || hrShown > thresholds.hr.high || hrShown < thresholds.hr.low} visible={sEcg} isMonitor={true} hideTrends={true} dense={denseTiles} noCount={hrNoCount} />
                        
                        <div className="relative h-full min-w-0">
                            {/* NIBP is the one sensor that does NOT blank when removed: like a real
                                monitor, the last measured reading stays up with its time, marked
                                CUFF OFF, and no new reading can be taken until the cuff is back on. */}
                            <VitalDisplay label="NIBP" value={nibp.sys} value2={nibp.dia} unit="mmHg" alert={nibp.sys && nibp.sys < (thresholds.bpSys || 90)} visible={sNibp || !!nibp.sys} isMonitor={true} hideTrends={true} isNIBP={true} lastNIBP={nibp.lastTaken} onClick={sNibp ? triggerNIBP : undefined} note={sNibp ? null : 'cuff off'} dense={denseTiles} reserveBottom={sNibp} />
                            {sNibp && (
                                <div className="absolute bottom-1 right-1 left-1 flex gap-1 lg:gap-2 z-20 px-1" data-testid="nibp-buttons">
                                    <button onClick={(e) => { e.stopPropagation(); (nibp.inflating && sim.stopNIBP) ? sim.stopNIBP() : triggerNIBP(); }} className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] lg:text-sm font-bold px-0.5 py-2 rounded border border-slate-600 uppercase lg:tracking-wide transition-colors shadow-lg flex-1 min-w-0 h-12 max-md:h-9 [@media(orientation:landscape)_and_(max-height:500px)]:h-8 [@media(orientation:landscape)_and_(max-height:500px)]:py-1 truncate">{nibp.inflating ? 'Stop' : 'Cycle'}</button>
                                    <button onClick={(e) => { e.stopPropagation(); toggleNIBPMode(); }} className={`text-[11px] lg:text-sm font-bold px-0.5 py-2 rounded border uppercase lg:tracking-wide transition-colors shadow-lg h-12 max-md:h-9 [@media(orientation:landscape)_and_(max-height:500px)]:h-8 [@media(orientation:landscape)_and_(max-height:500px)]:py-1 flex-1 min-w-0 max-w-[80px] truncate ${nibp.mode === 'auto' ? 'bg-emerald-900/80 border-emerald-500 text-emerald-400' : 'bg-slate-800 border-slate-600 text-slate-400'}`}>Auto</button>
                                </div>
                            )}
                        </div>

                        <VitalDisplay label="SpO2" value={vitals.spO2} prev={prevVitals.spO2} unit="%" alert={vitals.spO2 < thresholds.spO2} visible={sSpo2} isMonitor={true} hideTrends={true} dense={denseTiles} noCount={spo2NoCount} />

                        {hasArtLine && (
                            <VitalDisplay label="ABP" value={abpShown.sys} value2={abpShown.dia} unit="mmHg" alert={abpShown.sys < (thresholds.bpSys || 90)} visible={true} isMonitor={true} hideTrends={true} dense={denseTiles} />
                        )}

                        <VitalDisplay label="Resp Rate" value={vitals.rr} prev={prevVitals.rr} unit="/min" alert={vitals.rr > thresholds.rr.high || vitals.rr < thresholds.rr.low} visible={sEcg || !!etco2Enabled} isMonitor={true} hideTrends={true} dense={denseTiles} noCount={rrNoCount} />

                        {etco2Enabled && (
                            <VitalDisplay label="ETCO2" value={vitals.etco2} prev={prevVitals.etco2} unit="kPa" alert={vitals.etco2 < 4.0 || vitals.etco2 > 6.5} visible={etco2Enabled} isMonitor={true} hideTrends={true} dense={denseTiles} />
                        )}
                    </div>}

                    {/* Temp / capillary glucose are point-of-care measurements rather than
                        continuous monitored channels, so they get their own slim strip instead of
                        shrinking the HR/BP/SpO2 tiles. They are modelled vitals from Wave 2 onwards
                        (active warming, IV dextrose, bicarbonate) and must be readable by the team. */}
                    {/* B2 / WAVE 7 — POINT-OF-CARE STRIP.
                        Temp is a CONTINUOUS channel: it needs its probe attached and then tracks live.
                        Glucose is INTERMITTENT: it shows the value from the moment the sample was
                        taken, with its timestamp, and does NOT follow the live model. An unattached
                        sensor / untaken sample reads NO PROBE / NO SAMPLE in the same styling as the
                        main trace, so the team can see what is missing. pH and K+ are not on this
                        strip: they come with the gas when the team presses VBG. */}
                    <div className="flex-none grid grid-cols-2 gap-2 mt-1">
                        {(() => {
                            const tempOn = sTemp && Number.isFinite(vitals.temp);
                            const bm = poc.bm || null;
                            const cell = (label, value, unit, sub, alert) => (
                                <div className={`bg-slate-950 border rounded px-2 py-1 flex items-baseline justify-between ${alert ? 'border-amber-600' : 'border-slate-800'}`}>
                                    <span className="text-[11px] md:text-xs lg:text-sm uppercase tracking-widest text-slate-400 font-bold">{label}{sub ? <span className="ml-1 text-[10px] lg:text-xs text-slate-400 normal-case tracking-normal">{sub}</span> : null}</span>
                                    <span className={`font-mono font-bold text-xl md:text-3xl 2xl:text-4xl ${value === null ? 'text-slate-700' : (alert ? 'text-amber-400' : 'text-sky-300')}`}>{value === null ? '--' : value}{value !== null && unit ? <span className="text-[11px] md:text-xs lg:text-sm text-slate-400 ml-1">{unit}</span> : null}</span>
                                </div>
                            );
                            return (
                                <>
                                    {cell('Temp', tempOn ? vitals.temp.toFixed(1) : null, '\u00b0C', sTemp ? null : 'no probe',
                                          tempOn && (vitals.temp < 35 || vitals.temp >= 38.5))}
                                    {cell('Glucose', (bm && Number.isFinite(bm.value)) ? bm.value.toFixed(1) : null, 'mmol/L',
                                          bm ? bm.clock : 'no sample',
                                          !!(bm && Number.isFinite(bm.value) && (bm.value < 4 || bm.value > 11)))}
                                </>
                            );
                        })()}
                    </div>

                    <div className="flex-none h-14 md:h-16 bg-slate-950 border border-slate-800 rounded flex overflow-hidden shadow-lg mt-1">
                        {(defibHere || ventHere) && switcherInline && (
                            <ScreenSwitcher inline options={switchOptions} value={shownView} onChange={setFrontView} />
                        )}
                        {/* D2 ROOT CAUSE: this dispatched {type:'REQUEST_12LEAD'}, for which NO reducer case
                            exists in any of the four reducers. Nothing changed, so the button highlighted
                            while the previously-shown result card (e.g. URINE) stayed on screen. It now
                            opens the 12-lead canvas directly, clears the stale result card, and tells the
                            assessor the team asked for it. */}
                        <InvBtn label="12-Lead" icon="activity" onClick={() => { setInvToast(null); setShow12Lead(true); if (sim.sendDeviceEvent) sim.sendDeviceEvent('REQUEST_12LEAD', {}); }} loading={loadingInvestigations?.['ECG']} />
                        {/* A team press opens the result here AND tells the controller (its log and debrief
                            never used to record that the team took a gas or an X-ray). */}
                        {[['VBG', 'droplet', 'VBG'], ['ABG', 'droplet', 'ABG'], ['CXR', 'image', 'X-ray'], ['Urine', 'flask-conical', 'Urine'], ['POCUS', 'waves', 'POCUS'], ['CT Head', 'scan', 'CT']].map(([label, icon, type]) => (
                            <InvBtn key={type} label={label} icon={icon} onClick={() => { setShow12Lead(false); revealInvestigation(type); if (sim.sendDeviceEvent) sim.sendDeviceEvent('INVESTIGATION', { type }); }} loading={loadingInvestigations?.[type]} />
                        ))}
                        {notesOn && <InvBtn label="Notes" icon="file-text" onClick={() => { setShow12Lead(false); setShowNotes(true); }} />}
                    </div>
                </div>

                {wf && (
                    <div data-testid="monitor-wetflag" className="absolute top-0 right-0 h-full w-48 bg-slate-900/95 backdrop-blur border-l border-slate-700 p-2 flex flex-col gap-2 shadow-2xl z-40">
                         <div className="bg-purple-900/40 border border-purple-500/50 p-2 rounded mb-2">
                             <h3 className="text-purple-400 font-bold text-center text-sm">WETFLAG</h3>
                             <div className="text-center text-white font-mono text-xl font-bold">{wf.weight}kg</div>
                             <div className="text-center bg-slate-800 text-white font-bold text-sm mt-1 py-1 rounded">Age: {Number(wfAge) < 1 / 12 ? '< 1 month' : (window.shortAge ? window.shortAge(wfAge) : (window.formatAge ? window.formatAge(wfAge) : `${wfAge} yrs`))}</div>
                         </div>
                         <div className="flex-1 flex flex-col gap-1 overflow-y-auto">
                             <WetFlagItem label="Energy" value={`${wf.energy}J`} />
                             <WetFlagItem label="Tube" value={wf.tube} />
                             <WetFlagItem label="Fluids" value={`${wf.fluids}ml`} />
                             <WetFlagItem label="Loraz" value={`${wf.lorazepam}mg`} />
                             <WetFlagItem label="Adren" value={`${wf.adrenaline}mcg`} />
                             <WetFlagItem label="Gluc 10%" value={`${wf.glucose}ml`} />
                         </div>
                    </div>
                )}
            </div>
        );
    };

    const WetFlagItem = ({label, value}) => (
        <div className="bg-slate-800 p-2 rounded flex flex-col items-center justify-center">
            <span className="text-[10px] text-slate-400 uppercase font-bold">{label}</span>
            <span className="font-mono text-lg font-bold text-white">{value}</span>
        </div>
    );

    // A patient screen. It joins with the session code only; the controller numbers it and chooses
    // what it shows (data/screens/screenspanel.js), and can change that at any time. An older link's
    // ?screen= is only where it starts.
    const MonitorContainer = ({ sessionID, screen }) => {
        const { Lucide, useMyScreen, ScreenNumberOverlay } = window;
        const S = window.SimScreens;
        const sim = useSimulation(null, true, sessionID);
        // Console / test handle on the monitor's engine (read it, don't build on it).
        useEffect(() => { window.__monitorEngine = sim; });
        const [screenId, setScreenId] = useState(null);
        useEffect(() => S.claimScreenId(setScreenId), []);
        const mine = useMyScreen(sessionID, screenId);
        const role = mine.role || S.roleOf(screen);
        const parts = S.partsOf(role);
        // No patient from the controller yet (none chosen, or it was taken off): the screen stays blank
        // and waits, even once the controller has numbered it. This screen's own engine always has
        // default obs, so those must never be shown as a patient. A mistyped code stays here too.
        // "Restart monitor" on the finished card: back to a blank, waiting screen on the same code
        // until the controller starts the next scenario (the finished run no longer shows).
        const [restarted, setRestarted] = useState(false);
        useEffect(() => { if (!sim.state.isFinished) setRestarted(false); }, [sim.state.isFinished]);
        // Before the controller's first START the scenario is being set up, so the patient screens stay
        // blank too (Jake: "keep the monitor blank until I actually click start"). `started` rides in the
        // synced defib object; a controller that does not send it counts as started.
        // Decision 9 (start-up review 2 Jan 2027, draft): not in Defib Sim, where the defib is on the screen
        // before START and the learner's first press starts the clock.
        const settingUp = !!sim.state.liveSeen && !sim.state.isFinished && !!sim.state.defib && sim.state.defib.started === false && !sim.state.defib.defibSim;
        const waiting = !sim.state.liveSeen || (restarted && !!sim.state.isFinished) || settingUp;
        const [shows, setShows] = useState(null);
        // The embedded defib and ventilator pages live HERE, not inside MonitorScreen/DeviceScreen,
        // so a role change that adds or removes the monitor (which swaps those two) does not reload
        // a device that stays on this screen: a reload would stop pacing, drop a charge, and reset
        // the ventilator. Each screen view reports which devices it holds (onHost).
        const [host, setHost] = useState([]);
        const showsNow = waiting || !parts.includes(shows) ? parts[0] : shows;
        // What this screen is and shows, for its presence heartbeat (data/engine-sync.js).
        useEffect(() => {
            if (screenId) sim.dispatch({ type: 'SET_LOCAL_SCREEN', payload: { id: screenId, role, shows: showsNow } });
        }, [screenId, role, showsNow]);
        // The number comes up on its own for a few seconds when the screen is first numbered and
        // whenever the controller changes what it shows, so the room sees which screen changed.
        const [flashing, setFlashing] = useState(false);
        useEffect(() => {
            if (!mine.n) return;
            setFlashing(true);
            const t = setTimeout(() => setFlashing(false), 4000);
            return () => clearTimeout(t);
        }, [mine.n, mine.role]);
        // A wrong but valid-looking code used to wait here for ever with "Nothing needs doing here"
        // (review 2 Jan 2027). After 10 s with no number, say so and offer to type the code again.
        const [slowToNumber, setSlowToNumber] = useState(false);
        useEffect(() => {
            if (mine.n) { setSlowToNumber(false); return; }
            const t = setTimeout(() => setSlowToNumber(true), 10000);
            return () => clearTimeout(t);
        }, [mine.n, sessionID]);
        if (!sessionID) return null;
        const syncStatus = sim.state.syncStatus || { state: 'connecting', message: 'Connecting to live session…' };
        const syncProblem = ['unavailable', 'disconnected', 'error', 'degraded'].includes(syncStatus.state);
        const overlay = (mine.identify || flashing) && mine.n ? <ScreenNumberOverlay n={mine.n} role={role} /> : null;
        // The patient picture the controller chose to show (data/screens/patientstatus.js), on every screen
        // with a monitor, also while the scenario is still being set up (a handover before START).
        const picture = parts.includes('monitor') && window.PatientStatus ? <window.PatientStatus.MonitorPicture state={sim.state} /> : null;

        if (waiting) {
            return (
                <div className="relative h-full flex flex-col items-center justify-center bg-black text-slate-400 gap-4 animate-fadeIn p-4 text-center" data-testid="screen-waiting">
                    {mine.n
                        ? <div className={`rounded-2xl px-8 font-black leading-none ${S.numberColour(mine.n)}`} style={{ fontSize: 'min(30vh, 30vw)' }} data-testid="waiting-screen-number">{mine.n}</div>
                        : <Lucide icon="wifi" className="w-12 h-12 animate-pulse text-sky-500" />}
                    {mine.n && <div className="text-3xl font-bold text-white">Screen {mine.n}</div>}
                    <div className={`text-xl font-mono tracking-widest ${syncProblem ? 'text-red-300' : ''}`}>{syncProblem ? 'DISCONNECTED FROM LIVE SESSION' : settingUp ? 'SCENARIO BEING SET UP' : 'WAITING FOR CONTROLLER'}</div>
                    {settingUp && !syncProblem && <div className="text-sm text-amber-200" data-testid="waiting-for-start">The patient appears here when the controller presses START.</div>}
                    {mine.n && !syncProblem && !settingUp && <div className="text-sm text-slate-300" data-testid="waiting-for-scenario">Connected. The patient appears here when the controller starts a scenario.</div>}
                    <div className="bg-slate-900 px-4 py-2 rounded border border-slate-800 font-bold text-sky-500">SESSION: {sessionID}</div>
                    <div className="text-sm text-slate-400" data-testid="waiting-screen-role">This screen: <b className="text-slate-200">{S.ROLES[role].title}</b>{mine.n ? '' : ' (until the controller numbers it)'}</div>
                    {!mine.n && slowToNumber && !syncProblem
                        ? <div className="max-w-md text-sm text-amber-200 space-y-2" data-testid="waiting-check-code">
                              <div>Not numbered yet. Check that <b className="font-mono">{sessionID}</b> is the code on the controller's start screen (or its <b>Screens</b> window), and that the controller is open.</div>
                              <a href="/?mode=monitor" className="inline-block min-h-[44px] leading-[44px] px-4 rounded border border-amber-500 text-amber-100 font-bold">Type a different code</a>
                          </div>
                        : <div className="text-xs text-slate-400 max-w-md">The controller chooses what this screen shows, in <b>Screens</b>. Nothing needs doing here.</div>}
                    {syncProblem && <div role="alert" className="max-w-md px-4 text-center text-sm text-red-300">{syncStatus.message || 'Check the Firebase connection and session permissions.'}{window.DeviceLinkControl && <div><window.DeviceLinkControl compact /></div>}</div>}
                    {!syncProblem && !sim.state.isFinished && picture}
                    {overlay && <ScreenNumberOverlay n={mine.n} role={role} solid />}
                </div>
            );
        }
        return (
            <div className="h-full w-full relative">
                {parts.includes('monitor')
                    ? (
                        // The patient picture beside the monitor, when the facilitator has it on
                        // (data/screens/patientstatus.js SidePicture; hidden on phones by its own media rule).
                        <div className="h-full w-full flex">
                            <div className="flex-1 min-w-0 h-full relative">
                                <MonitorScreen key="monitor" sim={sim} sessionID={sessionID} parts={parts} onShows={setShows} onHost={setHost} onRestart={() => setRestarted(true)} />
                            </div>
                            {showsNow === 'monitor' && !sim.state.isFinished && window.PatientStatus && window.PatientStatus.SidePicture && <window.PatientStatus.SidePicture state={sim.state} />}
                        </div>
                    )
                    : <DeviceScreen key="devices" sim={sim} sessionID={sessionID} parts={parts} onShows={setShows} onHost={setHost} onRestart={() => setRestarted(true)} />}
                {['defib', 'vent'].map(k => host.includes(k) && parts.includes(k) && !sim.state.isFinished
                    ? <DeviceLayer key={k} kind={k} sessionID={sessionID} shown={showsNow === k} /> : null)}
                {!sim.state.isFinished && picture}
                {overlay}
            </div>
        );
    };

    window.DeviceScreen = DeviceScreen;
    window.MonitorScreen = MonitorScreen;
    window.MonitorContainer = MonitorContainer;
})();
