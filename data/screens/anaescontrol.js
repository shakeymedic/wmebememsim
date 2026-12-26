// THE FACILITATOR'S ANAESTHESIA PANEL, used by the controller's Anaesthesia section
// (data/screens/livesim.js). It switches the patient monitor to its anaesthetic layout and sets what
// that layout shows: the anaesthetic gases and MAC, and the spirometry loops (data/anaes.js).
//
// Two sources. "Set here": the fresh gas, the vaporiser and the ventilation are set on this panel
// and the gas model moves the inspired and end-tidal values over time, for a room with a real
// anaesthetic machine and a manikin. "Follow the machine": the monitor shows the readings of the
// simulator's own anaesthetic machine screen when one is linked to the session.
(() => {
    const AN = window.ANAES;

    const Step = ({ label, value, unit, onDown, onUp, testid }) => (
        <div className="flex items-center justify-between gap-2" data-testid={testid}>
            <span className="text-slate-300">{label}</span>
            <div className="flex items-center gap-1">
                <button type="button" aria-label={`${label} down`} onClick={onDown} className="w-7 h-7 rounded bg-slate-700 text-white font-bold">{'\u2212'}</button>
                <span className="font-mono text-white min-w-[4.5rem] text-center" data-value>{value}{unit ? <span className="text-slate-400 text-[10px]"> {unit}</span> : null}</span>
                <button type="button" aria-label={`${label} up`} onClick={onUp} className="w-7 h-7 rounded bg-slate-700 text-white font-bold">+</button>
            </div>
        </div>
    );
    const Seg = ({ label, options, value, onChange }) => (
        <div className="flex flex-wrap gap-1 justify-end" role="group" aria-label={label}>
            {options.map(([v, text]) => (
                <button key={text} type="button" aria-pressed={value === v} onClick={() => { if (value !== v) onChange(v); }}
                        className={`px-2 py-1 rounded border text-[10px] font-bold ${value === v ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-900 border-slate-600 text-slate-300'}`}>{text}</button>
            ))}
        </div>
    );
    const Row = ({ label, title, children }) => (
        <div className="flex items-center justify-between gap-2" title={title}>
            <span className="whitespace-nowrap text-slate-400 uppercase font-bold text-[10px]">{label}</span>
            {children}
        </div>
    );
    // A number box that holds a value on the monitor. It commits when the facilitator leaves the box
    // or presses Enter, not on every keystroke (each commit is an event-log line).
    const HoldInput = ({ k, held, follow, onCommit }) => {
        const [text, setText] = React.useState(held === null ? '' : String(held));
        React.useEffect(() => { setText(held === null ? '' : String(held)); }, [held]);
        const commit = () => {
            const val = text.trim() === '' || !Number.isFinite(Number(text)) ? null : Math.min(AN.GAS_RANGE[k][1], Math.max(AN.GAS_RANGE[k][0], Number(text)));
            if (val !== held) onCommit(val); else setText(held === null ? '' : String(held));
        };
        return (
            <input type="number" inputMode="decimal" step="0.1" min={AN.GAS_RANGE[k][0]} max={AN.GAS_RANGE[k][1]} aria-label={GAS_LABEL[k]} data-testid={`anaes-ov-${k}`}
                   value={text} placeholder={Number(follow).toFixed(1)} onChange={(e) => setText(e.target.value)} onBlur={commit}
                   onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
                   className="w-16 bg-black border border-slate-600 rounded px-1 py-0.5 text-right font-mono text-white" />
        );
    };
    const fx = (v, dp) => Number(v).toFixed(dp);

    // The gas a long case has settled at for these settings: lets a scenario start mid-case.
    const settled = (a) => {
        let g = { ...a.g };
        const b = AN.breath(AN.mechOf(a, 12, 70));
        for (let i = 0; i < 240; i++) g = AN.step({ ...a, g }, 15, b ? b.mv : 5, true);
        return AN.round(g);
    };
    // One-press starting points. Each is a patch to the settings; "settle" also jumps the gas to
    // where those settings end up, instead of washing in from where it is now.
    const PRESETS = [
        { id: 'preox', label: 'Pre-oxygenation', tip: '100% oxygen at 10 L/min, no vapour, breathing spontaneously. End-tidal oxygen climbs over the next few minutes.',
          patch: { fgf: 10, fgo2: 100, carrier: 'air', vap: 0, conn: true, vent: { mode: 'spont' } } },
        { id: 'washin', label: 'Wash in', tip: 'After induction: 6 L/min at 50% oxygen with the vaporiser at about 1.5 MAC, volume control. Watch inspired and end-tidal agent rise.',
          patch: { fgf: 6, fgo2: 50, conn: true, vent: { mode: 'vc' } }, vapMac: 1.5 },
        { id: 'maint', label: 'Maintenance (settled)', tip: 'Mid-case: 2 L/min at 50% oxygen, end-tidal agent already steady at about 1 MAC.',
          patch: { fgf: 2, fgo2: 50, conn: true, vent: { mode: 'vc' } }, vapMac: 1.5, settle: true },
        { id: 'emerge', label: 'Emergence', tip: 'Vaporiser off, 100% oxygen at 10 L/min: the agent washes out.',
          patch: { fgf: 10, fgo2: 100, carrier: 'air', vap: 0, conn: true } }
    ];
    const GAS_LABEL = { fio2: 'Inspired O2 (%)', eto2: 'End-tidal O2 (%)', fico2: 'Inspired CO2 (kPa)', fin2o: 'Inspired N2O (%)', etn2o: 'End-tidal N2O (%)', fiag: 'Inspired agent (%)', etag: 'End-tidal agent (%)' };

    const AnaesPanel = ({ sim, state }) => {
        if (!AN) return null;
        const a = state.anaes && state.anaes.on ? state.anaes : null;
        const cfg = state.anaes || AN.defaults();
        const set = (patch, msg) => sim.setAnaes(patch, msg ? `Anaesthetic monitor: ${msg} (facilitator)` : null);
        const agent = AN.AGENTS[cfg.agent];
        const age = Number(cfg.age) || 40;

        if (!a) {
            return (
                <div className="flex flex-col gap-2 text-[11px] text-slate-300" data-testid="anaes-panel">
                    <p className="text-slate-400">Adds anaesthetic gases (oxygen, CO2, nitrous oxide and volatile agent, inspired and end-tidal, with MAC) and spirometry loops to the patient monitor. Use it with a real anaesthetic machine and a manikin, or with the simulator's own anaesthetic machine screen.</p>
                    <button type="button" data-testid="anaes-on" onClick={() => set({ on: true }, 'switched on')}
                            className="px-3 py-2 rounded bg-cyan-700 hover:bg-cyan-600 text-white font-bold text-xs">Show the anaesthetic monitor</button>
                </div>
            );
        }

        const machine = AN.machineOf(state.ventMirror);
        const shown = AN.shownGas(a, a.meas);
        const mac = AN.xmac(a.agent, shown.etag, shown.etn2o, age);
        const al = AN.alarms(a, shown, mac, age);
        const manual = a.src !== 'machine';
        const v = a.vent;
        const stepNum = (key, dir, stepBy, lo, hi, label, unit, dp) => {
            const next = Math.min(hi, Math.max(lo, Math.round((a[key] + dir * stepBy) * 100) / 100));
            if (next !== a[key]) set({ [key]: next }, `${label} ${fx(next, dp)}${unit}`);
        };
        const stepVent = (key, dir, stepBy, lo, hi, label, unit) => {
            const next = Math.min(hi, Math.max(lo, Math.round((v[key] + dir * stepBy) * 100) / 100));
            if (next !== v[key]) set({ vent: { [key]: next } }, `${label} ${next}${unit}`);
        };
        const stepLim = (key, dir, stepBy, lo, hi, label, unit, dp) => {
            const next = Math.min(hi, Math.max(lo, Math.round((a.lim[key] + dir * stepBy) * 100) / 100));
            if (next !== a.lim[key]) set({ lim: { [key]: next } }, `${label} alarm ${next <= 0 ? 'off' : fx(next, dp) + unit}`);
        };
        const usePreset = (p) => {
            const patch = { ...p.patch, src: 'manual', ov: null };
            if (p.vapMac) { const want = p.vapMac * AN.macAge(agent.mac40, age); patch.vap = Math.min(agent.max, Math.round(want / agent.step) * agent.step); }
            if (p.settle) patch.g = settled(AN.clean({ ...a, ...patch, vent: { ...a.vent, ...(patch.vent || {}) }, ov: {} }));
            set(patch, `preset "${p.label}"`);
        };
        const cell = (val, dp, on) => (on === false || !Number.isFinite(val)) ? '--' : fx(val, dp);

        return (
            <div className="flex flex-col gap-2 text-[11px] text-slate-300" data-testid="anaes-panel">
                <Row label="Anaesthetic monitor">
                    <Seg label="Anaesthetic monitor on or off" value={true} options={[[false, 'Off'], [true, 'On']]} onChange={() => set({ on: false }, 'switched off')} />
                </Row>
                {!state.etco2Enabled && (
                    <div className="text-amber-300 bg-amber-950/40 border border-amber-700/60 rounded px-2 py-1">Capnography is not attached, so the monitor has no CO2 trace. Attach it under Monitoring &amp; access.</div>
                )}
                <Row label="Values come from" title="Set here: you set the fresh gas, vaporiser and ventilation and the gas moves over time. Follow the machine: the monitor shows the simulator's anaesthetic machine screen's own readings.">
                    <Seg label="Where the values come from" value={a.src} options={[['manual', 'Set here'], ['machine', 'Follow the machine']]}
                         onChange={(s) => set({ src: s }, s === 'machine' ? 'following the anaesthetic machine screen' : 'values set on the controller')} />
                </Row>

                {/* What the monitor is showing now */}
                <div className="bg-black/60 border border-slate-700 rounded p-2" data-testid="anaes-now">
                    <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-0.5 font-mono">
                        <span className="text-slate-500 text-[10px] uppercase">On the monitor</span><span className="text-slate-500 text-[10px] text-right">Inspired</span><span className="text-slate-500 text-[10px] text-right">End-tidal</span>
                        <span className="text-slate-200">O2 %</span><span className="text-right text-white" data-testid="anaes-fio2">{cell(shown.fio2, 0)}</span><span className="text-right text-white" data-testid="anaes-eto2">{cell(shown.eto2, 0, shown.measuring)}</span>
                        <span className="text-slate-200">N2O %</span><span className="text-right text-white">{cell(shown.fin2o, 0)}</span><span className="text-right text-white">{cell(shown.etn2o, 0, shown.measuring)}</span>
                        <span style={{ color: agent.colour }}>{agent.short} %</span><span className="text-right text-white" data-testid="anaes-fiag">{cell(shown.fiag, 1)}</span><span className="text-right text-white" data-testid="anaes-etag">{cell(shown.etag, 1, shown.measuring)}</span>
                        <span className="text-slate-200">MAC <span className="text-slate-500 text-[10px]">age {Math.round(age)}</span></span><span></span><span className="text-right text-white" data-testid="anaes-mac">{shown.measuring ? fx(mac, 1) : '--'}</span>
                    </div>
                    {al.length > 0 && <div className="mt-1 text-red-300 font-bold" data-testid="anaes-alarms">{al.map(x => x.t).join(' \u00b7 ')}</div>}
                    {!shown.measuring && <div className="mt-1 text-slate-500">No breaths seen: end-tidal values are blank ({a.conn ? 'the patient\u2019s breathing rate is 0' : 'circuit disconnected'}).</div>}
                </div>

                {!manual && (
                    <div className={`rounded px-2 py-1 border ${machine ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-200' : 'border-amber-700/60 bg-amber-950/40 text-amber-200'}`} data-testid="anaes-machine">
                        {machine ? `Following the anaesthetic machine screen (${machine.state === 'ventilating' ? machine.label || machine.mode : machine.state}).`
                                 : 'No anaesthetic machine screen is linked to this session. Open one from Screens or the Ventilator section (choose the anaesthetic machine), or switch to "Set here".'}
                    </div>
                )}

                {manual && (
                    <>
                        <div>
                            <div className="text-slate-400 uppercase font-bold text-[10px] mb-1">Quick set</div>
                            <div className="flex flex-wrap gap-1" data-testid="anaes-presets">
                                {PRESETS.map(p => (
                                    <button key={p.id} type="button" title={p.tip} data-testid={`anaes-preset-${p.id}`} onClick={() => usePreset(p)}
                                            className="px-2 py-1 rounded border border-slate-600 bg-slate-900 hover:bg-slate-800 text-[10px] font-bold text-slate-200">{p.label}</button>
                                ))}
                            </div>
                        </div>
                        <div className="text-slate-400 uppercase font-bold text-[10px]">Fresh gas and vapour</div>
                        <Row label="Agent">
                            <Seg label="Volatile agent" value={a.agent} options={Object.keys(AN.AGENTS).map(k => [k, AN.AGENTS[k].name])}
                                 onChange={(k) => set({ agent: k, vap: 0 }, `agent ${AN.AGENTS[k].name} (vaporiser off)`)} />
                        </Row>
                        <Step label="Vaporiser" testid="anaes-vap" value={a.vap > 0 ? fx(a.vap, 1) : 'Off'} unit={a.vap > 0 ? '%' : ''}
                              onDown={() => stepNum('vap', -1, agent.step, 0, agent.max, `${agent.name} vaporiser`, '%', 1)} onUp={() => stepNum('vap', 1, agent.step, 0, agent.max, `${agent.name} vaporiser`, '%', 1)} />
                        <Step label="Fresh-gas flow" testid="anaes-fgf" value={fx(a.fgf, 1)} unit="L/min"
                              onDown={() => stepNum('fgf', -1, a.fgf > 2 ? 1 : a.fgf > 1 ? 0.5 : 0.1, 0.2, 15, 'fresh-gas flow', ' L/min', 1)} onUp={() => stepNum('fgf', 1, a.fgf >= 2 ? 1 : a.fgf >= 1 ? 0.5 : 0.1, 0.2, 15, 'fresh-gas flow', ' L/min', 1)} />
                        <Step label="Fresh-gas oxygen" testid="anaes-fgo2" value={fx(a.fgo2, 0)} unit="%"
                              onDown={() => stepNum('fgo2', -1, 5, a.carrier === 'n2o' ? 25 : 21, 100, 'fresh-gas oxygen', '%', 0)} onUp={() => stepNum('fgo2', 1, 5, 21, 100, 'fresh-gas oxygen', '%', 0)} />
                        <Row label="Carrier gas" title="The gas mixed with the oxygen. With nitrous oxide the oxygen cannot be set below 25%.">
                            <Seg label="Carrier gas" value={a.carrier} options={[['air', 'Air'], ['n2o', 'N2O']]} onChange={(c) => set({ carrier: c }, `carrier gas ${c === 'n2o' ? 'nitrous oxide' : 'air'}`)} />
                        </Row>
                        <Row label="Breathing circuit" title="Disconnected: no gas reaches the patient, so the end-tidal values and loops go blank.">
                            <Seg label="Breathing circuit" value={a.conn} options={[[true, 'Connected'], [false, 'Disconnected']]} onChange={(c) => set({ conn: c }, c ? 'circuit reconnected' : 'circuit disconnected')} />
                        </Row>

                        <div className="text-slate-400 uppercase font-bold text-[10px] mt-1">Ventilation (for the loops)</div>
                        <Row label="Mode">
                            <Seg label="Ventilation mode" value={v.mode} options={Object.keys(AN.MODES).map(k => [k, AN.MODES[k]])} onChange={(m) => set({ vent: { mode: m } }, AN.MODES[m].toLowerCase())} />
                        </Row>
                        {v.mode === 'pc'
                            ? <Step label="Inspiratory pressure above PEEP" testid="anaes-pinsp" value={v.pinsp} unit="cmH2O" onDown={() => stepVent('pinsp', -1, 1, 3, 60, 'inspiratory pressure', ' cmH2O')} onUp={() => stepVent('pinsp', 1, 1, 3, 60, 'inspiratory pressure', ' cmH2O')} />
                            : <Step label="Tidal volume" testid="anaes-vt" value={v.vt} unit="mL" onDown={() => stepVent('vt', -1, v.vt > 100 ? 25 : 5, 20, 1500, 'tidal volume', ' mL')} onUp={() => stepVent('vt', 1, v.vt >= 100 ? 25 : 5, 20, 1500, 'tidal volume', ' mL')} />}
                        <Step label="PEEP" testid="anaes-peep" value={v.peep} unit="cmH2O" onDown={() => stepVent('peep', -1, 1, 0, 25, 'PEEP', ' cmH2O')} onUp={() => stepVent('peep', 1, 1, 0, 25, 'PEEP', ' cmH2O')} />
                        <Row label="I:E ratio">
                            <select aria-label="I:E ratio" value={AN.ieLabel(v.ie)} onChange={(e) => { const o = AN.IE.find(x => x[1] === e.target.value); if (o) set({ vent: { ie: o[0] } }, `I:E ${o[1]}`); }}
                                    className="bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-white">
                                {AN.IE.map(o => <option key={o[1]} value={o[1]}>{o[1]}</option>)}
                            </select>
                        </Row>
                        <Row label="Lungs" title="Changes the shape of the pressure-volume and flow-volume loops and the pressures the monitor reports.">
                            <select aria-label="Lungs for the loops" data-testid="anaes-lung" value={a.lung} onChange={(e) => set({ lung: e.target.value }, `lungs: ${AN.LUNGS[e.target.value].label.toLowerCase()}`)}
                                    className="bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-white max-w-[13rem]">
                                {Object.keys(AN.LUNGS).map(k => <option key={k} value={k}>{AN.LUNGS[k].label}</option>)}
                            </select>
                        </Row>
                        <p className="text-slate-500">The breathing rate is the patient's Resp Rate in the obs ({Number(state.vitals && state.vitals.rr) || 0}/min), and end-tidal CO2 is the ETCO2 obs.</p>
                    </>
                )}

                {/* Typed values: hold any number on the monitor whatever the model says */}
                <details className="bg-slate-900/60 border border-slate-700 rounded px-2 py-1" data-testid="anaes-override">
                    <summary className="cursor-pointer text-slate-300 font-bold">Type a value to hold it{Object.keys(a.ov || {}).length ? ` (${Object.keys(a.ov).length} held)` : ''}</summary>
                    <p className="text-slate-500 my-1">A typed value stays on the monitor until you clear it. Leave a box empty to follow {manual ? 'the gas model' : 'the machine'}.</p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                        {AN.GAS_KEYS.map(k => (
                            <label key={k} className="flex items-center justify-between gap-1">
                                <span className="text-slate-400">{GAS_LABEL[k].replace('agent', agent.short)}</span>
                                <HoldInput k={k} held={a.ov && a.ov[k] !== undefined ? a.ov[k] : null} follow={a.g[k] || 0}
                                           onCommit={(val) => set({ ov: { [k]: val } }, val === null ? `${GAS_LABEL[k]} follows the model again` : `${GAS_LABEL[k]} held at ${val}`)} />
                            </label>
                        ))}
                    </div>
                    {Object.keys(a.ov || {}).length > 0 && <button type="button" onClick={() => set({ ov: null }, 'all typed values cleared')} className="mt-1 px-2 py-1 rounded border border-slate-600 text-slate-200 text-[10px] font-bold">Clear all typed values</button>}
                </details>

                <details className="bg-slate-900/60 border border-slate-700 rounded px-2 py-1" data-testid="anaes-limits">
                    <summary className="cursor-pointer text-slate-300 font-bold">Gas alarm limits</summary>
                    <div className="flex flex-col gap-1 mt-1">
                        <Step label="MAC low" value={a.lim.maclo > 0 ? fx(a.lim.maclo, 1) : 'Off'} onDown={() => stepLim('maclo', -1, 0.1, 0, 1.5, 'MAC low', '', 1)} onUp={() => stepLim('maclo', 1, 0.1, 0, 1.5, 'MAC low', '', 1)} />
                        <Step label="FiO2 low" value={fx(a.lim.fio2lo, 0)} unit="%" onDown={() => stepLim('fio2lo', -1, 1, 18, 60, 'FiO2 low', '%', 0)} onUp={() => stepLim('fio2lo', 1, 1, 18, 60, 'FiO2 low', '%', 0)} />
                        <Step label="Inspired CO2 high" value={fx(a.lim.fico2hi, 1)} unit="kPa" onDown={() => stepLim('fico2hi', -1, 0.1, 0.1, 3, 'inspired CO2 high', ' kPa', 1)} onUp={() => stepLim('fico2hi', 1, 0.1, 0.1, 3, 'inspired CO2 high', ' kPa', 1)} />
                        <p className="text-slate-500">"Inspired agent high" alarms at 3 MAC inspired and cannot be switched off.</p>
                    </div>
                </details>
                <p className="text-slate-500">A teaching model, not a medical device: how fast the gas moves is simplified. 1 MAC at 40 years: sevoflurane 2.1%, isoflurane 1.15%, desflurane 6.0%, N2O 105%, corrected for age.</p>
            </div>
        );
    };

    // One line for the folded section header.
    const summaryOf = (state) => {
        const a = state.anaes;
        if (!AN || !a || !a.on) return 'Off';
        const shown = AN.shownGas(a, a.meas);
        const mac = AN.xmac(a.agent, shown.etag, shown.etn2o, a.age);
        return `${a.src === 'machine' ? 'Following the machine' : 'Set here'} \u00b7 ${AN.AGENTS[a.agent].short} et ${a.meas ? fx(shown.etag, 1) : '--'}% \u00b7 MAC ${a.meas ? fx(mac, 1) : '--'}`;
    };

    window.AnaesControls = { AnaesPanel, summaryOf };
})();
