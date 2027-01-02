(() => {
    const { useState } = React;

    // =============================================================================================
    // VENTILATOR SIM: the start-screen tab. Pick a scenario and Education or Assessment. The
    // candidate uses the ventilator on the room monitor tablet (shown there from the start) or on
    // its own tablet (join as a patient screen, tick Ventilator in Screens); the facilitator runs it from the controller's
    // Ventilator section. Everything else (engine, session, monitor, debrief) is shared.
    // devices: the machines this card offers, the first being the default: ['t1'] (the transport ventilator,
    // the Ventilator Sim card) or ['a350', 'c6'] (the anaesthetic machine and the
    // ICU ventilator, the Anaesthetics / ICU card). Each shows the scenarios written for it.
    // =============================================================================================
    const VentSimSetup = ({ onStart, devices = ['t1'] }) => {
        const { Lucide } = window;
        const VS = window.VentSim;
        const VP = window.VENT_PROFILES;
        const [mode, setMode] = useState('education');
        const [device, setDevice] = useState(devices[0]);
        // The Anaesthetic Quick Sim (the Anaesthetics / ICU card only): no story, the patient already
        // anaesthetised and on the anaesthetic machine. The facilitator sets the patient here first.
        const quickId = 'an-quick';
        const quickDevices = devices.filter(d => { const q = VS.byId(quickId); return !!q && q.devices.indexOf(d) !== -1; });
        const hasQuick = quickDevices.length > 0;
        const [kind, setKind] = useState(hasQuick ? 'quick' : 'scenario');
        const [pt, setPt] = useState({ age: '', sex: 'Male', weight: '', hr: '', bpSys: '', bpDia: '', spO2: '', temp: '' });
        const setField = (k, v) => setPt(p => ({ ...p, [k]: v }));
        const PT_FIELDS = [['age', 'Age', 'years', 16, 110, 40], ['weight', 'Weight', 'kg', 40, 250, 75], ['hr', 'Heart rate', '/min', 30, 200, 68], ['bpSys', 'Systolic BP', 'mmHg', 50, 220, 108],
            ['bpDia', 'Diastolic BP', 'mmHg', 20, 140, 62], ['spO2', 'SpO2', '%', 70, 100, 99], ['temp', 'Temperature', '\u00b0C', 32, 41, 36.4]];
        const ptBad = (f) => { const v = pt[f[0]]; if (v === '') return false; const n = Number(v); return !Number.isFinite(n) || n < f[3] || n > f[4]; };
        // Diastolic at or above systolic used to be changed quietly at the start (80/120 became 80/50).
        const bpClash = (() => { const sy = Number(pt.bpSys === '' ? 108 : pt.bpSys), di = Number(pt.bpDia === '' ? 62 : pt.bpDia); return Number.isFinite(sy) && Number.isFinite(di) && di >= sy; })();
        const ptInvalid = PT_FIELDS.some(ptBad) || bpClash;
        const quickDevice = quickDevices.indexOf(device) !== -1 ? device : quickDevices[0];
        // The anaesthetic emergencies (for novice anaesthetists) come first.
        const listFor = (d) => VS.forDevice(d).slice().sort((a, b) => (b.group === 'Anaesthetic emergencies') - (a.group === 'Anaesthetic emergencies'));
        const list = listFor(device);
        const [choice, setChoice] = useState(list[0].id);
        // A scenario written for both machines stays chosen when the machine changes.
        const pickDevice = (d) => { setDevice(d); const l = listFor(d); if (!l.some(s => s.id === choice)) setChoice(l[0].id); };
        const devName = VP.MODEL_SHORT[device];
        const DEV_TEXT = {
            t1: 'Ventilator Sim: transport ventilator skills',
            oxylog: 'Ventilator Sim: transport ventilator skills (second ventilator)',
            c6: 'ICU ventilator skills',
            a350: 'Anaesthetic machine skills',
            flow: 'Anaesthetic machine 2 skills',
            aisys: 'Anaesthetic machine 3 skills',
            primus: 'Anaesthetic machine 4 skills',
            prima: 'Anaesthetic machine 5 skills'
        };

        const groups = [];
        list.forEach(s => {
            let g = groups.find(x => x.name === s.group);
            if (!g) { g = { name: s.group, items: [] }; groups.push(g); }
            g.items.push(s);
        });
        const sel = VS.byId(choice);
        // A scenario with an intubated patient starts with the case under way on the anaesthetic machines; the
        // facilitator can have the machine switched off instead, for the candidate to check and start.
        const [cold, setCold] = useState(false);
        // the wording of the Mode choice follows the machine that will be used
        const usedDev = kind === 'quick' && hasQuick ? quickDevice : device;
        const anaesDev = usedDev === 'a350' || usedDev === 'flow' || usedDev === 'aisys' || usedDev === 'primus' || usedDev === 'prima';
        const canCold = !!sel && (device === 'a350' || device === 'flow' || device === 'aisys' || device === 'primus' || device === 'prima') && !!sel.lung && sel.lung.run === 1;
        const label = (id) => { const p = VP.PROBLEMS.find(x => x.id === id); return p ? p.label : id; };
        const optionClass = (on) => `text-left p-3 rounded border transition-colors ${on ? 'bg-sky-900/40 border-sky-400 text-white' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'}`;

        return (
            <div className="flex flex-col gap-4 animate-fadeIn" data-testid="vent-setup">
                {/* The explanation sits below the choices (22 Dec 2026): on a phone it used to fill the first screen. */}
                <div className="order-last bg-cyan-950/30 border border-cyan-700/50 rounded p-3 text-sm text-slate-300" data-testid="vent-setup-about">
                    <p className="font-bold text-cyan-300 mb-1 flex items-center gap-2"><Lucide icon="wind" className="w-4 h-4"/> {DEV_TEXT[device]}</p>
                    {device === 'a350' && <p className="text-xs text-slate-400 mb-1">A recreation of an anaesthetic machine: the machine check, the breathing system with the bag and APL valve, fresh gas and a sevoflurane vaporiser, and its ventilator (Man/Spon, volume, pressure and pressure support modes). Built from the manufacturer's published instructions for use and product information, but the screen layout, colours and some wording, alarm delays and the gas model are the simulator's approximations. For training only; it is not the manufacturer's software.</p>}
                    {device === 'flow' && <p className="text-xs text-slate-400 mb-1">A second anaesthetic machine, of the touch-screen type: the agent is set on the screen (an electronic vaporiser), a MAN/AUTO switch changes between the bag and the ventilator, the automatic mode is chosen from a list, and Start case and End case are keys beside the screen. It shares the gas, uptake and breathing model of the first machine. Everything on it works by touch.</p>}
                    {device === 'primus' && <p className="text-xs text-slate-400 mb-1">A fourth anaesthetic machine, of the older type worked with keys and one rotary knob: a pale screen with black curves, a grey key beside each menu label and under each setting, mode keys under the screen, and vaporisers on the back bar. Press a key, turn the knob, press the knob to confirm. For training only; it is not a manufacturer's software.</p>}
                    {device === 'prima' && <p className="text-xs text-slate-400 mb-1">A fifth anaesthetic machine, of the mechanical type: oxygen, air and nitrous oxide flowmeters with a float in each tube, pressure gauges, a vaporiser on the back bar, a bellows on the absorber, and a separate ventilator with a small black touch screen, mode tabs down its edge and a wheel to confirm. It has no CO2 or agent monitor of its own: those are read on the patient monitor. For training only; it is not a manufacturer's software.</p>}
                    {device === 'aisys' && <p className="text-xs text-slate-400 mb-1">A third anaesthetic machine, of the type with a touch screen, a column of menu keys down its right edge and one large rotary control: fresh gas and ventilator quick keys along the bottom, an electronic vaporiser, a Bag / Vent switch, and the modes VCV, PCV, PCV-VG, SIMV and PSVPro. Underneath it is the same simulator as machine 2.</p>}
                    {device === 'oxylog' && <p className="text-xs text-slate-400 mb-1">A second transport ventilator, of the type with a small screen, a key for each mode, one rotary knob and four control knobs for tidal volume, rate, maximum pressure and oxygen. Its modes, ranges and start-up values follow the manufacturer's published instructions for use; the position of the keys, the colours, the alarm wording and the device check are the simulator's. For training only; it is not a manufacturer's software.</p>}
                    {device === 'c6' && <p className="text-xs text-slate-400 mb-1">A recreation of an intensive care ventilator: a widescreen touch display with the controls along the bottom, volume- and pressure-controlled modes, ASV and NIV. For training only; it is not a manufacturer's software.</p>}
                    {device !== 't1' && device !== 'oxylog' && <p className="text-xs text-slate-400 mb-1">The <b>Anaesthetic emergencies</b> follow the Association of Anaesthetists' Quick Reference Handbook (QRH, June 2023 edition): the guideline number is in each name (one, the patient who does not wake, has no guideline). The scenario text, patients and effect sizes are the simulator's and should be checked by the facilitator.</p>}
                    <p className="text-xs text-slate-400">The candidate uses the {devName} on the room monitor tablet (it opens there; they can flip to the obs and back) or on its own tablet (join it as a patient screen, then tick <b>Ventilator</b> for it in <b>Screens</b>). You run it from the controller's <b>{anaesDev ? 'Anaesthetic machine' : 'Ventilator'}</b> section: problems, lungs, and full remote control of the device. The ventilator drives SpO2, CO2 and the breathing rate.</p>
                </div>
                {hasQuick && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="What to run">
                        <button type="button" data-testid="an-kind-quick" onClick={() => setKind('quick')} className={optionClass(kind === 'quick')} aria-pressed={kind === 'quick'}>
                            <div className="font-bold">Anaesthetic Quick Sim</div>
                            <div className="text-xs text-slate-400">Already anaesthetised and stable. No story: you set the patient, then press events as you go.</div>
                        </button>
                        <button type="button" data-testid="an-kind-scenario" onClick={() => setKind('scenario')} className={optionClass(kind === 'scenario')} aria-pressed={kind === 'scenario'}>
                            <div className="font-bold">Scenarios</div>
                            <div className="text-xs text-slate-400">Written anaesthetic emergencies, machine skills and ICU ventilator scenarios.</div>
                        </button>
                    </div>
                )}
                <div>
                    <div className="text-[10px] text-slate-400 uppercase font-bold mb-1">Mode</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button type="button" onClick={() => setMode('education')} className={optionClass(mode === 'education')} aria-pressed={mode === 'education'}>
                            <div className="font-bold">Education</div>
                            <div className="text-xs text-slate-400">{anaesDev ? 'The machine shows a guide: what each alarm means and how to do each step.' : 'The ventilator shows its alarm troubleshooting help.'}</div>
                        </button>
                        <button type="button" onClick={() => setMode('assessment')} className={optionClass(mode === 'assessment')} aria-pressed={mode === 'assessment'}>
                            <div className="font-bold">Assessment</div>
                            <div className="text-xs text-slate-400">{anaesDev ? 'No guide or alarm help on the machine.' : 'No alarm help on the ventilator.'}</div>
                        </button>
                    </div>
                </div>
                {kind === 'quick' && hasQuick && (
                    <div className="space-y-3" data-testid="an-quick-form">
                        <div>
                            <div className="text-[10px] text-slate-400 uppercase font-bold mb-1">Machine</div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {quickDevices.map(d => (
                                    <button key={d} type="button" data-quick-device={d} onClick={() => pickDevice(d)} className={optionClass(quickDevice === d)} aria-pressed={quickDevice === d}>
                                        <div className="font-bold">{VP.MODEL_MAKE[d] ? VP.MODEL_MAKE[d] + ' style' : VP.MODELS[d]}</div>
                                    {VP.MODEL_MAKE[d] && <div className="text-xs text-slate-400" data-testid="an-make-note">{VP.MODELS[d]}. Styled on this machine; not made or endorsed by its manufacturer.</div>}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <div className="text-[10px] text-slate-400 uppercase font-bold mb-1">Patient (leave any box empty for the value shown in grey)</div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                <div className="flex flex-col gap-1">
                                    <span className="text-xs text-slate-300 font-bold">Sex</span>
                                    <div className="grid grid-cols-2 gap-1" role="group" aria-label="Sex">
                                        {['Male', 'Female'].map(x => (
                                            <button key={x} type="button" onClick={() => setField('sex', x)} aria-pressed={pt.sex === x}
                                                    className={`min-h-[44px] rounded border text-sm font-bold ${pt.sex === x ? 'bg-sky-900/40 border-sky-400 text-white' : 'bg-slate-900 border-slate-700 text-slate-300'}`}>{x}</button>
                                        ))}
                                    </div>
                                </div>
                                {PT_FIELDS.map(f => (
                                    <label key={f[0]} className="flex flex-col gap-1">
                                        <span className="text-xs text-slate-300 font-bold">{f[1]} <span className="font-normal text-slate-400">({f[2]})</span></span>
                                        <input type="number" inputMode="decimal" data-quick-field={f[0]} value={pt[f[0]]} placeholder={String(f[5])} min={f[3]} max={f[4]} step={f[0] === 'temp' ? 0.1 : 1}
                                               onChange={(e) => setField(f[0], e.target.value)} aria-invalid={ptBad(f)}
                                               className={`min-h-[44px] rounded border bg-slate-900 px-2 text-white text-base ${ptBad(f) ? 'border-red-500' : 'border-slate-700'}`} />
                                        {ptBad(f) && <span className="text-[11px] text-red-400">{f[3]} to {f[4]}{f[0] === 'age' ? ' (the anaesthetic patient is an adult)' : ''}</span>}
                                        {!ptBad(f) && f[0] === 'bpDia' && bpClash && <span className="text-[11px] text-red-400" data-testid="an-quick-bp-clash">Must be below the systolic</span>}
                                    </label>
                                ))}
                            </div>
                        </div>
                        <div className="bg-slate-900 border border-slate-700 rounded p-3 text-xs text-slate-300 space-y-1">
                            <div><b className="text-white">Starts with:</b> the patient intubated, paralysed and on the ventilator, sevoflurane at about 1 MAC in oxygen and air, monitoring and capnography on. The machine has passed its check and the case is running.</div>
                            <div><b className="text-white">While it runs:</b> change any number from the controller, or press an event in the Anaesthetic machine section (disconnection, malignant hyperthermia, awareness, the relaxant wearing off and more). The treatments are listed first under Interventions; giving the first-line one ends its event.</div>
                            <div><b className="text-white">Before you press START:</b> the machine runs on a patient screen, so join a tablet (or open a screen on this computer) from <b>Screens</b>. Until a screen shows the machine, the events do not change the obs.</div>
                        </div>
                        <button type="button" data-testid="an-quick-start" disabled={ptInvalid} onClick={() => onStart({ scenario: quickId, mode, device: quickDevice, patient: pt })}
                                className={`w-full py-4 text-lg font-bold rounded text-white shadow-lg shadow-sky-900/20 ${ptInvalid ? 'bg-slate-700 opacity-60' : 'bg-sky-600 hover:bg-sky-500'}`}>Start Anaesthetic Quick Sim</button>
                    </div>
                )}
                {kind === 'scenario' && <React.Fragment>
                {devices.length > 1 && (
                    <div>
                        <div className="text-[10px] text-slate-400 uppercase font-bold mb-1">Machine</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {devices.map(d => (
                                <button key={d} type="button" data-vent-device={d} onClick={() => pickDevice(d)} className={optionClass(device === d)} aria-pressed={device === d}>
                                    <div className="font-bold">{VP.MODEL_MAKE[d] ? VP.MODEL_MAKE[d] + ' style' : VP.MODELS[d]}</div>
                                    {VP.MODEL_MAKE[d] && <div className="text-xs text-slate-400" data-testid="an-make-note">{VP.MODELS[d]}. Styled on this machine; not made or endorsed by its manufacturer.</div>}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                <div>
                    <div className="text-[10px] text-slate-400 uppercase font-bold mb-1">Scenario</div>
                    <div className="space-y-3">
                        {groups.map(g => (
                            <div key={g.name}>
                                <div className="text-xs font-bold text-slate-400 mb-1">{g.name}</div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {g.items.map(s => (
                                        <button key={s.id} type="button" data-vent-scenario={s.id} onClick={() => setChoice(s.id)} className={optionClass(choice === s.id)} aria-pressed={choice === s.id}>
                                            <div className="font-bold text-sm">{s.name}</div>
                                            {/* the chosen scenario shows its whole brief, so the facilitator can read it before starting */}
                                            <div data-testid={choice === s.id ? 'an-brief-full' : undefined} className={`text-[11px] ${choice === s.id ? 'text-slate-200' : 'text-slate-400 line-clamp-2'}`}>{s.description}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                {sel && (
                    <div className="bg-slate-900 border border-slate-700 rounded p-3 text-xs text-slate-300 space-y-1">
                        <div><b className="text-white">Patient:</b> {sel.age}-year-old {sel.sex.toLowerCase()}, {(n => (/[a-z]/.test(n) ? n.toLowerCase() : n).replace(/\s*lungs?$/i, ''))(VP.profiles[sel.profile].name)} lungs, {sel.airway === 'tube' ? 'intubated' : 'not intubated (mask)'}{sel.breathing === false ? ', sedated and paralysed' : ''}.</div>
                        {sel.problems.length > 0 && <div><b className="text-white">Problems to inject:</b> {sel.problems.map(label).join(', ')}.</div>}
                    </div>
                )}
                {canCold && (
                    <div>
                        <div className="text-[10px] text-slate-400 uppercase font-bold mb-1">The machine starts</div>
                        <div className="grid grid-cols-2 gap-2" role="group" aria-label="How the machine starts">
                            <button type="button" data-testid="an-start-running" onClick={() => setCold(false)} className={optionClass(!cold)} aria-pressed={!cold}>
                                <div className="font-bold">Case already running</div>
                                <div className="text-xs text-slate-400">Checked, ventilating, sevoflurane at about 1 MAC.</div>
                            </button>
                            <button type="button" data-testid="an-start-cold" onClick={() => setCold(true)} className={optionClass(cold)} aria-pressed={cold}>
                                <div className="font-bold">Switched off</div>
                                <div className="text-xs text-slate-400">The candidate checks the machine and starts the case.</div>
                            </button>
                        </div>
                    </div>
                )}
                <button type="button" onClick={() => onStart({ scenario: choice, mode, device, cold: canCold && cold })}
                        className="w-full py-4 text-lg font-bold rounded bg-sky-600 hover:bg-sky-500 text-white shadow-lg shadow-sky-900/20">{anaesDev ? 'Start anaesthetic machine scenario' : device === 'c6' ? 'Start ICU ventilator scenario' : 'Start Ventilator Sim'}</button>
                </React.Fragment>}
            </div>
        );
    };

    window.VentSimSetup = VentSimSetup;
})();
