(() => {
    const { useState, useEffect, useRef } = React;
    // The pk helpers are the engine's own (window.__pkInternals), never a reimplementation,
    // so the Active Drugs panel always agrees with the physiology.
    const PKI = window.__pkInternals || {};

    // ---- WETFLAG for any age (Jake, 10 Dec 2026) ------------------------------------------------
    // The values come from window.calculateWetflag (generators.js), i.e. the RCUK Paediatric
    // emergency drug chart 2025: adrenaline 10 mcg/kg (1:10,000), fluid 10 mL/kg, 10% glucose
    // 2 mL/kg, lorazepam 100 mcg/kg (max 4 mg), defibrillation 4 J/kg, tube by age. The weight
    // starts at the chart's weight for the age and can be changed.
    const WETFLAG_AGES = [[0, 'Under 1 month'], [1 / 12, '1 month'], [0.25, '3 months'], [0.5, '6 months'],
        ...Array.from({ length: 17 }, (_, i) => [i + 1, `${i + 1} year${i ? 's' : ''}`])];
    const nearestWetflagAge = (age) => {
        const a = Number(age);
        if (!Number.isFinite(a)) return 1;
        let best = WETFLAG_AGES[0][0];
        WETFLAG_AGES.forEach(([v]) => { if (v <= a + 1e-6) best = v; });
        return best;
    };
    const WetflagPicker = ({ onClose, onShow, onHide, scenarioWf, card, shown, defaultAge }) => {
        const { Button, Lucide, Modal } = window;
        const startAge = card ? card.age : nearestWetflagAge(defaultAge);
        const [age, setAge] = useState(startAge);
        const [weightStr, setWeightStr] = useState(String(card ? card.weight : (window.estimateWeight(startAge) || '')));
        const pickAge = (v) => { const a = Number(v); setAge(a); setWeightStr(String(window.estimateWeight(a) || '')); };
        const w = parseFloat(weightStr);
        const weightOk = Number.isFinite(w) && w >= 0.5 && w <= 150;
        const wf = weightOk ? window.calculateWetflag(age, w) : null;
        const row = (label, value, note) => (
            <div className="flex justify-between gap-2 py-0.5 border-b border-slate-700/60"><span className="text-slate-400">{label}</span><span className="text-white font-bold text-right">{value}{note ? <span className="block text-[10px] font-normal text-slate-400">{note}</span> : null}</span></div>
        );
        return (
            <Modal label="WETFLAG on the patient monitor" onClose={onClose}>
                <div data-testid="wetflag-picker" className="bg-slate-800 p-5 rounded-lg border border-purple-600/60 w-full max-w-sm shadow-2xl">
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="text-lg font-bold text-purple-300 uppercase tracking-wider">WETFLAG on the monitor</h3>
                        <button aria-label="Close WETFLAG" onClick={onClose} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                    </div>
                    {scenarioWf && (
                        <Button variant="outline" onClick={() => onShow(null)} data-testid="wetflag-use-patient" className="w-full mb-3 text-purple-300 border-purple-600 text-sm">
                            Use this patient ({scenarioWf.weight} kg)
                        </Button>
                    )}
                    <div className="grid grid-cols-2 gap-2 mb-3">
                        <label className="text-xs text-slate-400 font-bold uppercase">Age
                            <select id="wetflag-age" value={String(age)} onChange={e => pickAge(e.target.value)} className="mt-1 w-full bg-slate-900 border border-slate-500 rounded p-2 text-white text-sm normal-case font-normal">
                                {WETFLAG_AGES.map(([v, l]) => <option key={l} value={String(v)}>{l}</option>)}
                            </select>
                        </label>
                        <label className="text-xs text-slate-400 font-bold uppercase">Weight (kg)
                            <input id="wetflag-weight" type="number" min="0.5" max="150" step="0.5" value={weightStr} onChange={e => setWeightStr(e.target.value)}
                                   className={`mt-1 w-full bg-slate-900 border rounded p-2 text-white text-sm font-mono ${weightOk ? 'border-slate-500' : 'border-red-500'}`} />
                        </label>
                    </div>
                    {wf ? (
                        <div className="text-sm mb-3" data-testid="wetflag-preview">
                            {row('Energy', `${wf.energy} J`, Math.round(w * 4) === wf.energy ? '4 J/kg' : `4 J/kg = ${Math.round(w * 4)} J; nearest setting on the sim defib`)}
                            {row('Tube', wf.tube || '--')}
                            {row('Fluids', `${wf.fluids} mL`, '10 mL/kg')}
                            {row('Lorazepam', `${wf.lorazepam} mg`, '100 mcg/kg, max 4 mg')}
                            {row('Adrenaline', `${wf.adrenaline} mcg`, `${(wf.adrenaline / 100).toFixed(1)} mL of 1:10,000`)}
                            {row('Glucose 10%', `${wf.glucose} mL`, age < 1 / 12 ? '2 mL/kg (RCUK: 2.5 mL/kg for newborns)' : '2 mL/kg')}
                        </div>
                    ) : <p className="text-red-300 text-sm mb-3">Enter a weight between 0.5 and 150 kg.</p>}
                    <p className="text-[10px] text-slate-400 mb-3">RCUK Paediatric emergency drug chart 2025. Shown on the monitor only: it does not change the patient.</p>
                    <div className="flex gap-2">
                        {shown && <Button variant="outline" onClick={onHide} className="flex-1 text-sm">Hide from monitor</Button>}
                        <Button variant="primary" disabled={!wf} onClick={() => onShow({ ...wf, age })} data-testid="wetflag-show" className="flex-1 text-sm">Show on monitor</Button>
                    </div>
                </div>
            </Modal>
        );
    };

    const PREDEFINED_FINDINGS = {
        'CT': [
            'Normal Head CT',
            'Large Subdural Haematoma with midline shift',
            'Epidural Haematoma',
            'Subarachnoid Haemorrhage (Fisher Grade 3)',
            'Large MCA Territory Infarct',
            'Dense MCA Sign',
            'Intraparenchymal Haemorrhage',
            'Basal Skull Fracture',
            'C-Spine: No acute fracture',
            'CTPA: Large saddle embolus',
            'CTPA: Segmental PE',
            'CT Abdo: Free gas (perforation)',
            'CT Abdo: Ruptured AAA',
            'CT Abdo: Acute appendicitis'
        ],
        'X-ray': [
            'Normal CXR',
            'Large right-sided pneumothorax',
            'Tension pneumothorax (tracheal deviation)',
            'Left lower lobe consolidation',
            'Right upper lobe consolidation',
            'Bilateral diffuse infiltrates (Pulmonary Oedema)',
            'Widened mediastinum',
            'Right neck of femur fracture',
            'Pelvic ring fracture (open book)',
            'Distal radius fracture'
        ],
        'ECG': [
            'Normal Sinus Rhythm',
            'Anterior STEMI (V1-V4 ST elevation)',
            'Inferior STEMI (II, III, aVF ST elevation)',
            'Lateral STEMI (I, aVL, V5-V6)',
            'Atrial Fibrillation (Rapid Ventricular Response)',
            'SVT (Narrow complex tachycardia)',
            'Complete Heart Block (3rd Degree)',
            '1st Degree AV Block',
            'LBBB (New onset)',
            'RBBB',
            'Prolonged QT interval',
            'Peaked T waves (Hyperkalaemia)',
            'VT (Broad complex tachycardia)'
        ],
        'VBG': [
            'Normal (pH 7.4, pCO2 5.0, Lactate 1.0)',
            'Severe Metabolic Acidosis (pH 7.1, Lac 8.0, HCO3 12)',
            'Respiratory Acidosis (pH 7.2, pCO2 9.0)',
            'Hyperkalaemia (K+ 7.2)',
            'Severe DKA (pH 7.0, Glu >30, Ketones 6.0)',
            'Sepsis pattern (Lac 5.5, BE -8)'
        ],
        'Urine': [
            'Normal',
            'Leucocytes +++, Nitrites +, Blood + (UTI)',
            'Blood +++ (Haematuria)',
            'Ketones +++, Glucose +++ (DKA)',
            'Protein +++ (Pre-eclampsia/Renal)',
            'B-hCG Positive (Pregnancy)'
        ],
        'POCUS': [
            'Normal / No free fluid',
            'FAST: Free fluid in Morison\'s pouch',
            'FAST: Free fluid in Splenorenal recess',
            'FAST: Pelvic free fluid',
            'ECHO: Large Pericardial Effusion / Tamponade',
            'ECHO: Poor LV function',
            'ECHO: Dilated Right Ventricle',
            'LUNG: Absent lung sliding (Pneumothorax)',
            'LUNG: B-lines bilaterally (Pulmonary Oedema)',
            'AORTA: AAA > 5.5cm'
        ]
    };

    const DRUG_CALC_LIST = [
        // RCUK doses IM adrenaline by AGE, not weight: < 6 months 100-150 mcg, 6 months-6 years 150 mcg,
        // 6-12 years 300 mcg, > 12 years and adults 500 mcg.
        { name: 'Adrenaline IM (Anaphylaxis)', byAge: (age) => age === null || age > 12 ? 0.5 : (age > 6 ? 0.3 : 0.15), display: (age) => (age !== null && age < 0.5 ? '0.1-0.15' : null), unit: 'mg', max: 0.5, info: '1 mg/ml IM. RCUK dose by age, not weight' },
        { name: 'Adrenaline IV (Arrest)', perKg: 0.01, unit: 'mg', max: 1, info: '1:10 000 (0.1 mg/ml) IV/IO, 10 mcg/kg' },
        { name: 'Lorazepam (Seizure)', perKg: 0.1, unit: 'mg', max: 4, info: '4 mg/ml IV/IO' },
        { name: 'Midazolam Buccal (Seizure)', perKg: 0.3, unit: 'mg', max: 10, info: 'Buccal 0.3 mg/kg (RCUK; BNFc gives age-banded doses)' },
        { name: 'Morphine IV', perKg: 0.1, unit: 'mg', max: 10, info: '10 mg/ml IV slow' },
        { name: 'Ketamine (RSI/Anaesthesia)', perKg: 1.5, unit: 'mg', max: 200, info: '50 mg/ml IV' },
        { name: 'Rocuronium (RSI)', perKg: 1.2, unit: 'mg', max: 200, info: '10 mg/ml IV' },
        { name: 'Suxamethonium (RSI)', perKg: 2, unit: 'mg', max: 200, info: '50 mg/ml IV' },
        { name: 'Amiodarone (Arrest)', perKg: 5, unit: 'mg', max: 300, info: 'After 3rd shock (max 300 mg); child: repeat once after 5th shock, max 150 mg' },
        { name: 'Atropine (Bradycardia)', perKg: 0.02, unit: 'mg', maxByAge: (age) => (age !== null && age >= 12 && age < 18 ? 0.6 : 0.5), info: 'IV/IO 20 mcg/kg. Max 0.5 mg up to 11 y; 0.3-0.6 mg at 12-17 y; adult 0.5 mg (3 mg total)' },
        // BNFc (screenshot from Jake, 1 Nov 2026), IV paracetamol: "Child (body-weight up to 10 kg):
        // 10 mg/kg, every 4-6 hours... maximum 30 mg/kg per day"; "Neonate 32 weeks corrected
        // gestational age and above: 7.5 mg/kg every 8 hours". The calculator knows weight and age in
        // whole years only, so it cannot tell a neonate from an older infant: at 10 kg or less it shows
        // the child dose and its daily maximum, and states the neonatal dose in words. 15 mg/kg over 10 kg.
        { name: 'Paracetamol IV', perKg: 15, perKgByWeight: (w) => (w <= 10 ? 10 : 15), unit: 'mg', max: 1000,
          info: '10 mg/ml IV. 15 mg/kg; 10 mg/kg if 10 kg or less',
          infoByWeight: (w) => (w <= 10 ? '10 mg/ml IV. Child up to 10 kg: 10 mg/kg every 4-6 hours, max 30 mg/kg per day. Neonate 32 weeks corrected gestational age and above: 7.5 mg/kg every 8 hours (BNFc)' : null),
          maxNoteByWeight: (w) => (w <= 10 ? `max 30 mg/kg/day (${Math.round(30 * w * 10) / 10} mg/day)` : null) },
        { name: 'Glucose 10% (child)', perKg: 2, unit: 'ml', max: 50, info: 'IV/IO 2 ml/kg for known hypoglycaemia (RCUK chart max 50 ml)' },
        { name: 'Sodium Bicarb 8.4%', perKg: 1, unit: 'mmol', max: 50, info: '1 mmol/ml IV slow' },
        { name: 'TXA (Trauma Haemorrhage)', perKg: 15, unit: 'mg', max: 1000, info: '100 mg/ml IV slow over 10 min' },
        { name: 'Ceftriaxone (Sepsis)', perKg: 50, unit: 'mg', max: 2000, info: '250 mg/ml IV' },
        { name: 'IV Fluid Bolus', perKg: 10, unit: 'ml', max: 500, info: "NS or Hartmann's IV" },
        { name: 'MgSO4 (Asthma)', perKg: 40, unit: 'mg', max: 2000, info: 'IV over 20 min. Torsades: 25-50 mg/kg (max 2 g) over 10-15 min' },
        { name: 'Calcium Gluconate 10%', perKg: 0.5, unit: 'ml', max: 30, info: 'Hyperkalaemic arrhythmia: IV over 5-10 min (RCUK)' },
    ];

    // "Not started" is a state of its own (every launch mode waits for START), so it is said in
    // words next to START rather than left to a 00:00 clock.
    const NotStartedBadge = ({ className = '', long = false }) => (
        <span data-testid="not-started" role="status"
              title="Setting up: the patient is not live yet. The patient screens stay blank and there are no trends, deterioration or drug effects until you press START. Anything you set or give now is recorded and starts acting at START."
              className={`h-8 px-2 inline-flex items-center justify-center gap-1 rounded border border-amber-400 bg-amber-950/70 text-amber-200 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${className}`}>
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
            <span>Set-up: not running<span className={long ? '' : 'hidden xl:inline'}> &middot; press START</span></span>
        </span>
    );

    // =============================================================================================
    // USER-RESIZABLE MONITOR / OBS PANEL ON THE CONTROLLER
    //
    // Requested verbatim: "I want to be able to expand or shrink the size of the monitor / obs
    // section on the controller screen please. Ideally by clicking and dragging with my mouse."
    //
    // Two drags, both persisted to localStorage and both bounded so the panel can never be made
    // unusable or squash the rhythm selector / event log out of reach:
    //   * a VERTICAL grip on the panel's right edge  -> panel WIDTH   (md+ only; below md the layout
    //     is a single stacked column and a width drag is meaningless, so the handle is not rendered)
    //   * a HORIZONTAL grip under the waveform card  -> STRIP HEIGHT (all widths)
    // Pointer events cover mouse, pen and touch with one code path. Both handles are focusable
    // `separator`s with arrow-key / Home / End support, so the feature is keyboard-accessible.
    // =============================================================================================
    const PANEL_STORE_KEY = 'wmebem.controllerPanel.v1';
    // The strip defaults SHORT (120 px): on a 1366x768 laptop the old 256 px preview pushed the obs
    // tiles, ARREST, Defib and CPR below the fold. The team's real monitor is the room screen; this
    // is a preview, and the grip makes it as tall as anyone wants.
    const PANEL_DEFAULTS = { width: null, stripHeight: 120 };   // width null = the classic ~34% column
    const PANEL_BOUNDS = { minWidth: 280, minRight: 380, maxFraction: 0.72, minStrip: 96, maxStrip: 560 };

    const readPanelPrefs = () => {
        try {
            const raw = window.localStorage && window.localStorage.getItem(PANEL_STORE_KEY);
            if (!raw) return { ...PANEL_DEFAULTS };
            const p = JSON.parse(raw);
            return {
                width: Number.isFinite(Number(p.width)) && Number(p.width) > 0 ? Number(p.width) : null,
                stripHeight: Number.isFinite(Number(p.stripHeight)) ? Number(p.stripHeight) : PANEL_DEFAULTS.stripHeight
            };
        } catch (e) { return { ...PANEL_DEFAULTS }; }
    };
    const writePanelPrefs = (p) => {
        try { if (window.localStorage) window.localStorage.setItem(PANEL_STORE_KEY, JSON.stringify(p)); } catch (e) { /* private mode: size simply does not persist */ }
    };
    const clampPanelWidth = (px, containerWidth) => {
        const cw = containerWidth > 0 ? containerWidth : (window.innerWidth || 1280);
        const max = Math.max(PANEL_BOUNDS.minWidth, Math.min(cw * PANEL_BOUNDS.maxFraction, cw - PANEL_BOUNDS.minRight));
        return Math.round(Math.max(PANEL_BOUNDS.minWidth, Math.min(max, px)));
    };
    const clampStripHeight = (px) => Math.round(Math.max(PANEL_BOUNDS.minStrip, Math.min(PANEL_BOUNDS.maxStrip, px)));
    // Exported as a test handle, so a test can exercise the SHIPPING bounds arithmetic.
    window.__controllerPanel = { PANEL_STORE_KEY, PANEL_DEFAULTS, PANEL_BOUNDS, readPanelPrefs, writePanelPrefs, clampPanelWidth, clampStripHeight };

    const useResizablePanel = () => {
        const [prefs, setPrefs] = useState(readPanelPrefs);
        const rowRef = useRef(null);
        const [isWide, setIsWide] = useState(() => {
            try { return !!(window.matchMedia && window.matchMedia('(min-width: 768px)').matches); } catch (e) { return true; }
        });
        useEffect(() => {
            const onResize = () => {
                let wide = true;
                try { wide = !!(window.matchMedia && window.matchMedia('(min-width: 768px)').matches); } catch (e) { wide = true; }
                setIsWide(wide);
                // Re-clamp against the new container so a saved width can never overflow a smaller
                // window (which is what would reintroduce horizontal scrolling).
                setPrefs(p => (p.width === null ? p : { ...p, width: clampPanelWidth(p.width, rowRef.current ? rowRef.current.clientWidth : 0) }));
            };
            window.addEventListener('resize', onResize);
            return () => window.removeEventListener('resize', onResize);
        }, []);

        const commit = (next) => { setPrefs(next); writePanelPrefs(next); };

        // One pointer-driven drag for both axes.
        const beginDrag = (axis) => (e) => {
            if (axis === 'x' && !isWide) return;
            const row = rowRef.current;
            const containerWidth = row ? row.clientWidth : 0;
            const startX = e.clientX, startY = e.clientY;
            const startWidth = prefs.width !== null ? prefs.width
                : (row ? Math.round(row.clientWidth * 0.34) : 420);
            const startStrip = prefs.stripHeight;
            const target = e.currentTarget;
            try { if (target && target.setPointerCapture && e.pointerId !== undefined) target.setPointerCapture(e.pointerId); } catch (err) { /* no capture: move events still arrive on window */ }
            if (e.preventDefault) e.preventDefault();
            let latest = { ...prefs };
            const onMove = (ev) => {
                if (axis === 'x') latest = { ...latest, width: clampPanelWidth(startWidth + (ev.clientX - startX), containerWidth) };
                else latest = { ...latest, stripHeight: clampStripHeight(startStrip + (ev.clientY - startY)) };
                setPrefs(latest);
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
                commit(latest);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
        };

        const nudge = (axis, delta) => {
            const row = rowRef.current;
            if (axis === 'x') {
                const base = prefs.width !== null ? prefs.width : (row ? Math.round(row.clientWidth * 0.34) : 420);
                commit({ ...prefs, width: clampPanelWidth(base + delta, row ? row.clientWidth : 0) });
            } else {
                commit({ ...prefs, stripHeight: clampStripHeight(prefs.stripHeight + delta) });
            }
        };
        const reset = () => commit({ ...PANEL_DEFAULTS });

        const panelStyle = (isWide && prefs.width !== null)
            ? { width: clampPanelWidth(prefs.width, rowRef.current ? rowRef.current.clientWidth : 0) + 'px', flex: '0 0 auto' }
            : undefined;

        return { prefs, isWide, rowRef, beginDrag, nudge, reset, panelStyle,
                 isCustom: prefs.width !== null || prefs.stripHeight !== PANEL_DEFAULTS.stripHeight };
    };

    // The grip itself: a wide, obvious, grabbable bar with the right cursor, a tooltip, and
    // keyboard support. Deliberately 10 px of hit area with a visible 3-dot grip so it is
    // discoverable without being told it exists.
    const ResizeGrip = ({ axis, onPointerDown, onNudge, onReset, value, min, max }) => (
        <div
            role="separator"
            aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
            aria-label={axis === 'x' ? 'Resize the monitor and obs panel width (drag, or use the arrow keys)' : 'Resize the waveform strip height (drag, or use the arrow keys)'}
            aria-valuenow={Math.round(value)} aria-valuemin={min} aria-valuemax={max}
            tabIndex={0}
            title={axis === 'x' ? 'Drag to resize the monitor / obs panel — double-click to reset' : 'Drag to resize the waveform strip — double-click to reset'}
            onPointerDown={onPointerDown}
            onDoubleClick={onReset}
            onKeyDown={(e) => {
                const step = e.shiftKey ? 64 : 16;
                if (axis === 'x' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); onNudge(e.key === 'ArrowLeft' ? -step : step); }
                if (axis === 'y' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); onNudge(e.key === 'ArrowUp' ? -step : step); }
                if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); onReset(); }
            }}
            style={{ touchAction: 'none' }}
            className={axis === 'x'
                ? 'hidden md:flex flex-none w-2.5 self-stretch items-center justify-center cursor-col-resize group bg-slate-800 hover:bg-sky-700 focus:bg-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-400 rounded'
                : 'flex h-2.5 w-full items-center justify-center cursor-row-resize group bg-slate-800 hover:bg-sky-700 focus:bg-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-400 rounded'}
        >
            <span className={axis === 'x' ? 'flex flex-col gap-0.5' : 'flex gap-0.5'} aria-hidden="true">
                <span className="block w-1 h-1 rounded-full bg-slate-500 group-hover:bg-white"></span>
                <span className="block w-1 h-1 rounded-full bg-slate-500 group-hover:bg-white"></span>
                <span className="block w-1 h-1 rounded-full bg-slate-500 group-hover:bg-white"></span>
            </span>
        </div>
    );

    const LiveSimScreen = ({ sim, onFinish, onBack, sessionID }) => {
        // Keep the controller awake during a session: a phone or tablet that dims mid-scenario
        // costs the faculty a tap and a pause. Browsers drop the lock when the tab is hidden, so
        // it is asked for again on return and on the next touch. Unsupported browsers carry on.
        useEffect(() => {
            if (!('wakeLock' in navigator)) return;
            let lock = null, gone = false;
            const req = async () => {
                if (gone || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
                try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}
            };
            req();
            document.addEventListener('visibilitychange', req);
            document.addEventListener('pointerdown', req);
            return () => { gone = true; document.removeEventListener('visibilitychange', req); document.removeEventListener('pointerdown', req); try { if (lock) lock.release(); } catch (e) {} };
        }, []);
        const { INTERVENTIONS, Button, Lucide, Card, VitalDisplay, ECGMonitor, HumanFactorBadge, formatProfileTemplate, Modal, Section, MenuButton, ViewModeToggle } = window;
        const { state, start: simStart, pause: simPause, applyIntervention, addLogEntry, manualUpdateVital, triggerArrest, triggerROSC, startTrend, speak, revealInvestigation, clearInvestigation, triggerNIBP, toggleNIBPMode, initCharge, deliverShock } = sim;
        // START and PAUSE share one spot, so the second click of a double-click on START used to
        // land on PAUSE and the run stopped at 00:00 (committee review 2 Jan 2027). A click that is
        // the second of a double-click (event.detail > 1) does not pause; a single click always does.
        const start = () => simStart();
        const pause = (e) => { if (e && e.detail > 1) return; return simPause(); };
        // WAVE 8 / FINDINGS 3 + 4. Two-way sensor toggles and the two honest fast paths. Fall back to
        // the plain intervention path if an older engine is loaded, so the panel is never dead.
        const toggleSensor = sim.toggleSensor || ((id) => {
            const def = (window.SENSOR_DEFS || []).filter(d => d.id === id)[0];
            if (def) applyIntervention(def.key);
        });
        // The fallbacks are ATOMIC too. The old invasive fallback made three sequential
        // applyIntervention calls inside one click handler, which is precisely the pattern that lost
        // IV access to React's batching; it now prefers the engine's single-action batch primitive
        // and only ever falls back to one dispatch.
        const attachStandard = sim.attachStandardMonitoring || (sim.attachSensors ? (() => sim.attachSensors(['Obs'])) : (() => applyIntervention('Obs')));
        const attachInvasive = sim.attachInvasiveMonitoring || (sim.attachSensors
            ? (() => sim.attachSensors(window.INVASIVE_SENSOR_KEYS || ['IV Access', 'ArtLine', 'ToggleETCO2']))
            : (() => sim.dispatch({ type: 'ATTACH_SENSORS', payload: { keys: ['IV Access', 'ArtLine'], etco2: true } })));
        // WAVE 3 defibrillator + rhythm surface.
        const RG = window.RHYTHMS;
        const changeRhythm = sim.changeRhythm;
        // A pulseless rhythm picked from a rhythm grid while the patient has a pulse goes the same way as ARREST:
        // the arrest is started and logged as one (manual sims review EDU2; the grid is open by default on wide screens).
        const pickRhythm = (r) => {
            const RGx = window.RHYTHMS;
            if (RGx && RGx.isPulseless(r) && !RGx.isPulseless(sim.state.rhythm) && sim.triggerArrest) sim.triggerArrest(r);
            else changeRhythm(r, 'manual selection');
        };
        const nextCycle = sim.nextCycle;

        const { scenario: rawScenario, time, isRunning, vitals, activeInterventions, interventionCounts, activeDurations, arrestPanelOpen, cprInProgress, flash, notification, trends, audioOutput, isMuted, etco2Enabled, etco2Pathology, showWetflag } = state;
        // DefibPanelOpen (the monitor-hosted defib), the defib device/metrics block and the
        // ASSESSOR-LOCAL conversion announcements. rhythmEvent/lastConversion never reach Firebase.
        const defibPanelOpen = !!state.defibPanelOpen;
        const defib = state.defib || {};
        const rhythmEvent = state.rhythmEvent;
        const lastConversion = state.lastConversion;
        const remoteClients = (state.remotePresence && state.remotePresence.clients) || [];
        // Deterioration mode + live drug timing.
        const deteriorationMode = state.deteriorationMode || 'manual';
        const detInfo = sim.describeDeterioration ? sim.describeDeterioration() : { declared: false, type: null, rate: 0 };
        // Recomputed on every render; `time` changes at 1 Hz so the panel counts down live.
        const activeDrugRows = sim.getActiveDrugStatus ? sim.getActiveDrugStatus() : [];
        const fmtRemaining = (s) => {
            if (s === null || s === undefined) return '\u2014';
            if (s >= 60) return `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s`;
            return `${Math.max(0, Math.round(s))}s`;
        };
        const PHASE_STYLE = {
            onset: { cls: 'text-sky-300 border-sky-500/50 bg-sky-950/40', label: 'ONSET' },
            rising: { cls: 'text-amber-300 border-amber-500/50 bg-amber-950/40', label: 'RISING' },
            peak: { cls: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/40', label: 'PEAK' },
            running: { cls: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/40', label: 'RUNNING' },
            'wearing off': { cls: 'text-orange-300 border-orange-500/50 bg-orange-950/40', label: 'WEARING OFF' }
        };
        const syncStatus = state.syncStatus || { state: 'connecting', message: 'Connecting to live session…' };
        const syncProblem = ['unavailable', 'disconnected', 'error', 'degraded'].includes(syncStatus.state);
        // A restored or partially-synced session can arrive without a scenario; every field read below
        // must degrade to blank rather than take down the whole render tree.
        const scenario = rawScenario || {};
        // ======================= WAVE 4b / PART A: QUICK SIM =======================================
        // `quickSim` is a single boolean read off the SAME scenario object every other screen reads.
        // This is NOT a parallel controller (requirement A4): it is this controller with the
        // scenario-dependent panels omitted. Everything that stays — the vitals tiles, the
        // vitals-control modal and its validation, the trend-over-time control, the rhythm selector,
        // ARREST/ROSC, Launch Monitor, the Defib and Arrest View toggles, the timer, start/pause/
        // finish and the event log — is the existing code path, unchanged and unduplicated.
        //
        // What is omitted, and why:
        //   * intervention library / tabs / search  — nothing to give; there is no scenario.
        //   * drug panel + Active Drugs/pk panels   — no drugs can be given, so they'd be dead UI.
        //   * scenario brief / patient details card — there is no brief.
        //   * learning objectives                   — none exist.
        //   * safety-flag chip + expectation hints  — expectations are properties of interventions;
        //                                             with no interventions there is nothing to flag.
        //   * investigations / voice / assessment   — all scenario-content driven.
        // The AUTO/MANUAL deterioration toggle is HIDDEN in Quick Sim (it always runs MANUAL: the
        // synthetic patient declares no rate, so AUTO could never do anything).
        // What is explicitly KEPT in Quick Sim despite being "extra": Trend Better/Worse (they fall back to
        // relative adjustments when no scenario evolution exists), the custom log entry with its Flag
        // button, NIBP, the drug-dose calculator and the timer alerts — all facilitator tools that
        // are useful without a scenario.
        const quickSim = !!scenario.quickSim;
        // Quick Sim's clock is the session timeline (sessionTime). Like every launch mode it stays
        // at 00:00 until START: the patient is not live before then.
        const clockSeconds = quickSim ? (Number(state.sessionTime) || 0) : time;
        // Not started yet (as opposed to paused by the facilitator, or finished): the controller
        // says so plainly until START is pressed.
        // Decision 6 (start-up review 2 Jan 2027, draft): a run restored after a reload has a clock above
        // zero but no pausedAt (the engine does not keep it), so it is "paused after reload", not set-up.
        // To drop it, delete `&& !restoredPaused` below and the restoredPaused badge wording.
        const restoredPaused = !isRunning && !state.isFinished && (state.pausedAt === null || state.pausedAt === undefined) && Number(state.time) > 0;
        const notStarted = !isRunning && !state.isFinished && (state.pausedAt === null || state.pausedAt === undefined) && !restoredPaused;
        const etco2Shape = etco2Pathology || 'normal';
        const setEtco2Shape = (shape) => sim.dispatch({ type: 'SET_ETCO2_PATHOLOGY', payload: shape });
        
        // "Set up the patient" (data/screens/patientstatus.js PatientSetup): injuries and the kit already
        // on when the team arrives, offered beside START until the scenario starts.
        const [showSetup, setShowSetup] = useState(false);
        const PS = window.PatientStatus;
        const setUpButton = (cls) => notStarted && PS && PS.PatientSetup && state.scenario ? (
            // Decision 5 (start-up review 2 Jan 2027, draft): an outline button, so START is the only solid
            // call to action before the start and this reads as optional. To drop it, put back
            // variant="warning" and the label "Set up patient".
            <Button variant="outline" onClick={() => setShowSetup(true)} className={`h-8 px-2 whitespace-nowrap font-bold ${cls || ''}`} ariaLabel="Set up the patient" title="Injuries, collar, tourniquets and skin tone before the team arrives (optional)">
                <Lucide icon="bed"/> Set up patient (optional)
            </Button>
        ) : null;
        const [activeTab, setActiveTab] = useState("Common");
        // Simple / Full view (shared with every screen on this device; Simple is the default).
        const [viewMode, setViewMode] = window.useViewMode();
        const simple = viewMode !== 'full';
        const [customLog, setCustomLog] = useState("");
        // The box "/" jumps to, and the trend buttons for the "-" and "+" keys (kept in refs so the
        // key handler always calls this render's copy).
        const quickBoxRef = useRef(null);
        const trendRef = useRef({});
        const [searchTerm, setSearchTerm] = useState("");
        const [speechText, setSpeechText] = useState(""); 
        const [showVolume, setShowVolume] = useState(false);
        const [showWetflagModal, setShowWetflagModal] = useState(false);
        const toggleWetflagRef = useRef(() => {});   // the W shortcut (its handler is set up above toggleWetflag)
        const volumePct = (Number.isFinite(state.volume) ? state.volume : 1) * 100;
        const lastVolumeRef = useRef(1);
        const setVolume = (v) => { if (v > 0) lastVolumeRef.current = v; sim.dispatch({ type: 'SET_VOLUME', payload: v }); };
        // Patient voice library (data/voices.js): which recorded voice the stock phrases use. 'auto' picks
        // one from the patient's age and sex. Remembered on this device.
        const [voicePick, setVoicePickRaw] = useState(() => { try { return (window.localStorage && window.localStorage.getItem('wmebem_voice')) || 'auto'; } catch (e) { return 'auto'; } });
        const setVoicePick = (v) => { setVoicePickRaw(v); try { window.localStorage && window.localStorage.setItem('wmebem_voice', v); } catch (e) {} };
        const VOICE_LIB = window.VOICE_LIBRARY || { voices: [], groups: [] };
        const VOICE_CLIPS = window.VOICE_CLIPS || [];
        const autoVoice = (() => {
            const age = Number(scenario.patientAge), female = /^f/i.test(scenario.sex || '');
            if (age < 12) return 'child';
            if (age < 18) return 'teen';
            if (age >= 70) return female ? 'older-woman' : 'older-man';
            return female ? 'woman' : 'man';
        })();
        const voiceId = voicePick === 'auto' ? autoVoice : voicePick;
        const hasClip = (phraseId) => VOICE_CLIPS.includes(`${voiceId}/${phraseId}`);
        const sayPhrase = (p) => speak(p.text, hasClip(p.id) ? `${voiceId}/${p.id}` : null);
        // The Voice tab, and a section of its own in Quick Sim (which has no tabs).
        const renderVoicePanel = () => (
            <div className="space-y-4">
                <div className="bg-slate-900 p-3 rounded border border-slate-700">
                    <h3 className="text-xs font-bold text-slate-400 uppercase mb-2 flex items-center gap-2"><Lucide icon="mic" className="w-3 h-3"/> Text to Speech</h3>
                    <div className="flex gap-2">
                        <input type="text" value={speechText} onChange={(e) => setSpeechText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && speechText.trim() && (speak(speechText.trim()) || setSpeechText(""))} className="flex-1 bg-slate-800 border border-slate-600 rounded px-3 py-2 text-white text-sm" placeholder="Type what the patient says..."/>
                        <Button onClick={() => { if (!speechText.trim()) return; speak(speechText.trim()); setSpeechText(""); }} disabled={!speechText.trim()} variant="primary" className="h-10">Speak</Button>
                    </div>
                </div>
                <div className="bg-slate-900 p-3 rounded border border-slate-700">
                    <label htmlFor="voicePick" className="text-xs font-bold text-slate-400 uppercase mb-2 flex items-center gap-2"><Lucide icon="user" className="w-3 h-3"/> Patient's voice</label>
                    <select id="voicePick" data-testid="voice-pick" value={voicePick} onChange={(e) => setVoicePick(e.target.value)} className="w-full bg-slate-800 border border-slate-600 rounded px-3 py-2 text-white text-sm">
                        <option value="auto">Match the patient ({(VOICE_LIB.voices.find(v => v.id === autoVoice) || {}).label || autoVoice})</option>
                        {VOICE_LIB.voices.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
                    </select>
                    {!VOICE_LIB.voices.some(v => VOICE_CLIPS.some(c => c.startsWith(v.id + '/'))) && <p className="text-[10px] text-slate-400 mt-2">Recorded voices are not installed yet, so phrases use this device's built-in voice.</p>}
                </div>
                {VOICE_LIB.groups.filter(g => !g.sounds || g.phrases.some(p => hasClip(p.id))).map(g => (
                    <div key={g.label}>
                        <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1">{g.label}</div>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                            {g.phrases.filter(p => !g.sounds || hasClip(p.id)).map(p => (
                                <Button key={p.id} onClick={() => sayPhrase(p)} variant="secondary" className="min-h-[3rem] h-auto py-2 text-sm normal-case justify-start px-3 text-left border border-slate-600 bg-slate-800">
                                    <Lucide icon={g.sounds ? 'volume-2' : 'message-square'} className="w-4 h-4 mr-2 opacity-50 shrink-0"/> {g.sounds ? p.text : `"${p.text}"`}
                                </Button>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        );
        const [modalVital, setModalVital] = useState(null); 
        const [modalTarget, setModalTarget] = useState("");
        const [modalTarget2, setModalTarget2] = useState("");
        // GCS picked as E, V and M (Jake's request); the total is what the engine keeps. The last
        // breakdown set here is remembered so the GCS tile can show it while the total still matches.
        const [gcsParts, setGcsParts] = useState(null);
        const [lastGcsParts, setLastGcsParts] = useState(null); 
        const [trendDuration, setTrendDuration] = useState(30);
        const [showLogModal, setShowLogModal] = useState(false);
        const [showRhythmModal, setShowRhythmModal] = useState(false);
        // PHONE ONLY: the trace strip and the Quick Sim rhythm list start folded away (the obs and the
        // rhythm are already at the top of the page, and Change Rhythm opens the same list). Desktop and
        // tablet layouts ignore these.
        const [phoneTrace, setPhoneTrace] = useState(false);
        // PHONE ONLY (Jake, 15 Nov 2026: "more stuff should be minimised"): the less used resus
        // buttons (Arrest View, Defib, NIBP, the monitor timer) and the event log start folded.
        const [phoneResusMore, setPhoneResusMore] = useState(false);
        const [phoneLog, setPhoneLog] = useState(false);
        // The one-line Quick Sim patient strip truncates the name on a phone; tapping it opens the
        // full details (Jake's request, 28 Oct 2026).
        const [quickInfoOpen, setQuickInfoOpen] = useState(false);
        const [showArrestMenu, setShowArrestMenu] = useState(false);
        const [showROSCMenu, setShowROSCMenu] = useState(false);
        const [searchResults, setSearchResults] = useState([]);
        // The ARREST / ROSC pop-up menus close on an outside click or Escape, like any menu.
        const arrestMenuRef = useRef(null);
        const roscMenuRef = useRef(null);
        useEffect(() => {
            if (!showArrestMenu && !showROSCMenu) return;
            const onDown = (e) => {
                if (arrestMenuRef.current && arrestMenuRef.current.contains(e.target)) return;
                if (roscMenuRef.current && roscMenuRef.current.contains(e.target)) return;
                setShowArrestMenu(false); setShowROSCMenu(false);
            };
            // Focus goes into the sheet, Tab stays inside it, and focus returns to where it was on close.
            // Only a keyboard user gets focus back (a tapped button is blurred so Space still pauses).
            const opener = (() => { const a = document.activeElement; try { return a && a.matches && a.matches(':focus-visible') ? a : null; } catch (err) { return null; } })();
            const sheet = () => arrestMenuRef.current || roscMenuRef.current;
            const focusables = () => { const el = sheet(); return el ? Array.from(el.querySelectorAll('button:not([disabled])')) : []; };
            const first = setTimeout(() => { const f = focusables(); if (f[0]) f[0].focus(); }, 0);
            const onKey = (e) => {
                if (e.key === 'Escape') { setShowArrestMenu(false); setShowROSCMenu(false); return; }
                if (e.key === 'Tab') {
                    const f = focusables(); if (!f.length) return;
                    const i = f.indexOf(document.activeElement);
                    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
                    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
                }
            };
            document.addEventListener('pointerdown', onDown);
            document.addEventListener('keydown', onKey);
            return () => {
                clearTimeout(first);
                document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey);
                if (opener && opener.focus && document.contains(opener)) { try { opener.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
            };
        }, [showArrestMenu, showROSCMenu]);

        const [invModal, setInvModal] = useState(null);
        const [invCustomText, setInvCustomText] = useState("");
        // Show the written report with an image (on), or the image alone for the team to interpret.
        const [invWithReport, setInvWithReport] = useState(true);

        const [showNIBPModal, setShowNIBPModal] = useState(false);
        const [nibpSys, setNibpSys] = useState(vitals.bpSys);
        const [nibpDia, setNibpDia] = useState(vitals.bpDia);

        const [showDrugCalc, setShowDrugCalc] = useState(false);
        const [drugCalcWeightStr, setDrugCalcWeightStr] = useState(String(scenario.wetflag?.weight || scenario.weight || 70));
        // A weight of 0 or a typo silently produced 0 mg doses and 0 J energies — every derived number in
        // the calculator is a multiple of it, so an invalid weight must block the whole table, not coerce.
        const drugCalcWeightError = window.validateBuilderField ? window.validateBuilderField('weight', drugCalcWeightStr) : null;
        const drugCalcWeight = drugCalcWeightError ? 0 : parseFloat(drugCalcWeightStr);
        const [showTimerModal, setShowTimerModal] = useState(false);
        // The slim bar on a phone (rhythm, clock, HR / BP / SpO2 and START/PAUSE) shows only once the obs
        // have scrolled off the screen, so the first screen is as it was. Two blocks hold the obs (the
        // phone block, and the tablet tiles a phone on its side uses); only the one on show counts.
        const phoneObsRef = useRef(null);
        const tabletObsRef = useRef(null);
        const [obsOffScreen, setObsOffScreen] = useState(false);
        useEffect(() => {
            if (typeof IntersectionObserver === 'undefined') return undefined;
            const seen = new Map();
            const io = new IntersectionObserver((entries) => {
                entries.forEach(en => seen.set(en.target, en));
                const shown = Array.from(seen.values()).filter(en => en.boundingClientRect.height > 0);
                setObsOffScreen(shown.length > 0 && shown.every(en => !en.isIntersecting));
            });
            [phoneObsRef.current, tabletObsRef.current].forEach(el => { if (el) io.observe(el); });
            return () => io.disconnect();
        }, []);
        // A phone: narrower than Tailwind's md, or under 500 px high (a phone on its side). The bar is not
        // in the page at all on a tablet or a computer.
        const PHONE_BAR_QUERY = '(max-width: 767.98px), (max-height: 500px)';
        const [phoneBarScreen, setPhoneBarScreen] = useState(() => { try { return !!window.matchMedia(PHONE_BAR_QUERY).matches; } catch (e) { return false; } });
        useEffect(() => {
            let mq = null;
            try { mq = window.matchMedia(PHONE_BAR_QUERY); } catch (e) { return undefined; }
            const onChange = () => setPhoneBarScreen(!!mq.matches);
            onChange();
            if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
            return () => { if (mq.removeEventListener) mq.removeEventListener('change', onChange); else if (mq.removeListener) mq.removeListener(onChange); };
        }, []);
        // Timer alerts and a running preset belong to the run, not to this screen: Back to the menu
        // unmounts it, so they are kept per run id and picked up again on "Return to scenario".
        const keepStore = window.__liveSimKeep || (window.__liveSimKeep = {});
        const kept = (state.runId && keepStore[state.runId]) || null;
        // The right-hand column (interventions, or Quick Sim's rhythms) can be folded away so the obs
        // column fills the screen. Every run starts folded, Quick Sim and scenarios alike (Jake, 18 Oct
        // 2026); the fold bar opens it. Within a run the choice is kept across Back / "Return to
        // scenario" (the run's keep store below). md+ only: on a phone the columns stack and nothing folds.
        // Decision 4 (start-up review 2 Jan 2027, draft): on a screen 1280 px wide or more there is room
        // for both columns, so a new run starts with the right-hand column OPEN there; narrower screens
        // still start folded as Jake chose on 18 Oct 2026. To drop it, make startFolded() return true.
        const startFolded = () => { try { return !window.matchMedia('(min-width: 1280px)').matches; } catch (e) { return true; } };
        const [rightFolded, setRightFolded] = useState(() => (kept && typeof kept.rightFolded === 'boolean') ? kept.rightFolded : startFolded());
        const rightFoldedRef = useRef(rightFolded);
        rightFoldedRef.current = rightFolded;
        // A new run starts folded even if this screen stays mounted between runs.
        const foldRunRef = useRef(state.runId);
        useEffect(() => {
            if (foldRunRef.current === state.runId) return;
            foldRunRef.current = state.runId;
            setRightFolded(startFolded());
        }, [state.runId]);
        const toggleRightFolded = () => setRightFolded(f => !f);
        const [timerAlerts, setTimerAlerts] = useState(() => (kept && kept.timerAlerts) || []);
        const timerAlertsRef = useRef(timerAlerts);
        timerAlertsRef.current = timerAlerts;
        const [newAlertMins, setNewAlertMins] = useState('5');
        const [newAlertMsg, setNewAlertMsg] = useState('');
        const [timerAlertError, setTimerAlertError] = useState('');
        const [firedAlerts, setFiredAlerts] = useState(() => new Set((kept && kept.fired) || []));
        const firedAlertsRef = useRef(new Set((kept && kept.fired) || []));
        const [showKeyHelp, setShowKeyHelp] = useState(false);
        // Course scenarios (e.g. ETC) carry a mark sheet: the pathway, results and criteria.
        const [showMarkSheet, setShowMarkSheet] = useState(false);
        const hasMarkSheet = !!(window.MarkScheme && window.MarkScheme.get(scenario));
        // The patient's notes (data/notes.js, data/screens/notesview.js): the facilitator reads them, prints
        // them and decides whether the team can open them on the patient screens.
        const [showNotes, setShowNotes] = useState(false);
        const hasNotes = !!(window.PatientNotes && window.NotesView && window.PatientNotes.available(scenario));
        const toggleNotesShown = () => {
            const on = scenario.notesShown === false;
            sim.dispatch({ type: 'UPDATE_SCENARIO', payload: { ...scenario, notesShown: on } });
            addLogEntry(on ? 'Patient notes can be opened on the patient screens (facilitator)' : 'Patient notes hidden from the patient screens (facilitator)', 'system');
        };
        // Quick Sim gas glucose (start-up review EM1): the controller takes a Quick Sim gas's glucose from the
        // Glucose obs, but a patient screen builds the team's own gas from the scenario's gas block, which it
        // gets without the quickSim flag. So when the Glucose obs changes, the gas block follows.
        const qsBm = scenario && scenario.quickSim ? Number(vitals && vitals.bm) : NaN;
        useEffect(() => {
            if (!scenario || !scenario.quickSim || !(qsBm > 0)) return;
            const inv = scenario.investigations || {};
            const glu = Math.round(Math.min(50, Math.max(0.5, qsBm)) * 10) / 10;
            const patch = (g) => (g && typeof g === 'object' && Number(g.Glu) !== glu ? { ...g, Glu: glu } : null);
            const top = patch(scenario.vbg), gen = patch(inv.vbg);
            const ch = scenario.invChanged && scenario.invChanged.VBG;
            const chv = ch && patch(ch.vbg);
            if (!top && !gen && !chv) return;
            const next = { ...scenario };
            if (top) next.vbg = top;
            if (gen) next.investigations = { ...inv, vbg: gen };
            if (chv) next.invChanged = { ...scenario.invChanged, VBG: { ...ch, vbg: chv } };
            sim.dispatch({ type: 'UPDATE_SCENARIO', payload: next });
        }, [qsBm, scenario && scenario.vbg, scenario && scenario.investigations && scenario.investigations.vbg]);
        const [showJoin, setShowJoin] = useState(false);
        // Decision 8 (start-up review 2 Jan 2027, draft): with ONE patient screen that shows everything,
        // opening the defib puts it in front of the team's only monitor, switched off. Ask first.
        // To drop it, make askBeforeDefib() return false.
        const [defibAsk, setDefibAsk] = useState(null);
        // Decision 3 follow-up (manual sims review): the Quick Sim arrest drug buttons are a recorder. Quick Sim
        // starts with no IV/IO access, so every dose was flagged "performed WITHOUT: IV/IO Access" in the log and
        // debrief: access is recorded once, with its own log line, when a Quick Sim arrest starts. A double tap
        // gave two doses: taps within 1.5 s of the last one are ignored.
        const qsDrugTapRef = useRef({});
        const qsPulseless = quickSim && window.RHYTHMS && window.RHYTHMS.isPulseless(state.rhythm);
        useEffect(() => {
            if (!qsPulseless || !activeInterventions || activeInterventions.has('IV Access')) return;
            sim.dispatch({ type: 'UPDATE_INTERVENTION_STATE', payload: { add: ['IV Access'] } });
            addLogEntry('IV/IO access assumed for the arrest (Quick Sim)', 'system');
        }, [qsPulseless]);
        // Shock outcome "no change until you choose" (Jake, 2 Jan 2027, with the committee's conditions): after each
        // shock the facilitator gets one tap: No change, ROSC (or sinus rhythm with a pulse) or another rhythm.
        // It goes away on a choice, on any rhythm change, or after the next shock replaces it.
        const [shockAsk, setShockAsk] = useState(null);
        const shockCountNow = (state.defib && state.defib.shockCount) || 0;
        const shockCountRef = useRef(shockCountNow);
        useEffect(() => {
            const before = shockCountRef.current; shockCountRef.current = shockCountNow;
            if (shockCountNow > before && ((state.defibSettings || {}).shockResponse === 'never') && !state.queuedRhythm)
                setShockAsk({ n: shockCountNow, rhythm: state.rhythm });
        }, [shockCountNow]);
        useEffect(() => { if (shockAsk && state.rhythm !== shockAsk.rhythm) setShockAsk(null); }, [state.rhythm]);
        const askBeforeDefib = () => {
            const screens = remoteClients.filter(c => /^screen:/.test(String(c.role || '')));
            // Asked also when a defib tablet is linked: the only patient screen still swaps to the defib.
            return screens.length === 1 && String(screens[0].role || '') === 'screen:all';
        };
        const openDefibPanel = (then) => {
            const go = () => { sim.dispatch({ type: 'SET_DEFIB_PANEL', payload: true }); if (then) then(); };
            if (askBeforeDefib()) setDefibAsk(() => go); else go();
        };
        const [showFlagsModal, setShowFlagsModal] = useState(false);
        // Alarm tones now live in the shared engine (so the STUDENT monitor alarms too) and are routed
        // by `audioOutput`. This screen no longer owns an AudioContext, which also removes the risk of
        // the controller double-playing every alarm.
        const playAlertTone = sim.playAlertTone || (() => {});

        // Reset fired-alerts when sim resets to T=0
        useEffect(() => {
            if (time === 0) {
                firedAlertsRef.current = new Set();
                setFiredAlerts(new Set());
            }
        }, [time === 0]);

        // Alarm thresholds are applied in the shared engine now (so students hear alarms too); kept
        // here only for on-screen reference by future panels.
        const thresholds = (window.getAlarmThresholds && window.getAlarmThresholds(scenario?.patientAge ?? 40)) || { hr: {low:40,high:130}, rr:{low:8,high:30}, spO2:90 };

        // Seeded from the engine, so ticks made before Back (or a resume) are not wiped on return.
        const [assessments, setAssessments] = useState(() => ({
            "Safe Approach": null,
            "Team Leadership": null,
            "Communication": null,
            "CPR Quality": null,
            "Defib Safety": null,
            "Re-evaluation": null,
            ...((state.assessments && typeof state.assessments === 'object') ? state.assessments : {})
        }));

        // Every rhythm menu is now derived from the shared registry, so the arrest menu can
        // no longer offer a rhythm no scenario uses, and the ROSC menu can no longer omit Atrial
        // Flutter or Complete Heart Block.
        const RHYTHMS = RG.SELECTABLE;
        const ARREST_RHYTHMS = RG.ARREST;
        const ROSC_RHYTHMS = RG.ROSC;
        
        // The 28 new route-specific keys are grouped here so they are reachable in two taps
        // and sit beside their IV equivalents (the route is printed on every button).
        const DRUG_GROUPS = {
            "Resus / Cardiac": ["AdrenalineIV", "AdrenalinePush", "AdrenalineInfusion", "Amiodarone", "AmiodaroneInfusion", "Atropine", "Adenosine", "Digoxin", "MagSulph", "MagnesiumInfusion", "Calcium", "CalciumChloride", "SodiumBicarb", "AdrenalineIM"],
            // 'Morphine' was a dead slot here: the intervention key is 'Analgesia' (label "Morphine"),
            // so the group rendered one permanently missing button.
            "RSI / Induction": ["Propofol", "Ketamine", "KetamineIM", "Etomidate", "Thiopentone", "Midazolam", "Alfentanil", "Fentanyl", "Roc", "Sux", "Sugammadex", "Neostigmine"],
            "Sedation / Analgesia": ["Analgesia", "MorphineIM", "MorphineOral", "Paracetamol", "ParacetamolOral", "Metoclopramide", "Naloxone", "NaloxoneIM", "NaloxoneIN", "Flumazenil"],
            // NICE NG217 / APLS: buccal midazolam is step 1 when there is no IV/IO access, and PR
            // diazepam is the community alternative. Neither existed before Wave 4a.
            "Seizures (by route)": ["MidazolamBuccal", "MidazolamIN", "MidazolamIM", "Lorazepam", "LorazepamIM", "DiazepamIV", "DiazepamPR", "Levetiracetam", "Phenytoin"],
            "Vasoactive": ["Metaraminol", "Phenylephrine", "Noradrenaline", "Labetalol", "LabetalolInfusion", "Phentolamine"],
            // Osmotherapy lowers the modelled ICP in a neuro scenario (so does a tube with normocapnia).
            "Raised ICP": ["HypertonicSaline", "Mannitol"],
            "Antibiotics": ["Antibiotics", "Ceftriaxone", "Tazocin", "Gentamicin", "Benzylpenicillin", "BenzylpenicillinIM"],
            "Glucose / Insulin": ["InsulinInfusion", "InsulinDextrose", "InsulinSubcut", "Dextrose", "GlucoseOral", "Glucagon", "GlucagonIV", "HIET"],
            // WAVE 5 (minor note): "Salbutamol IV infusion" is categorised under BREATHING, which is
            // correct — it is a respiratory escalation — but a facilitator looking for a drug looks in
            // DRUGS and concluded it was missing. Cross-listing it (and the other respiratory agents
            // that live under Breathing) makes it discoverable from BOTH tabs; the buttons are rendered
            // from the intervention key, so this is a second route to the same action, not a duplicate
            // definition.
            "Respiratory (also under Breathing)": ["Nebs", "NebsContinuous", "SalbutamolIV"].filter(k => INTERVENTIONS[k]),
            "Other": [] 
        };
        const KNOWN_DRUGS = new Set(Object.values(DRUG_GROUPS).flat());

        useEffect(() => {
            if (!searchTerm) { setSearchResults([]); return; }
            const term = searchTerm.toLowerCase();
            const matches = Object.keys(INTERVENTIONS).filter(key => {
                const item = INTERVENTIONS[key];
                // Route is searchable too, so "IM", "buccal", "PR" or "intranasal" finds the
                // right key without knowing the label.
                return item.label.toLowerCase().includes(term) || key.toLowerCase().includes(term)
                    || (item.route || '').toLowerCase().includes(term);
            });
            setSearchResults(matches);
        }, [searchTerm]);

        const getInterventionsByCat = (cat) => {
            let keys = [];
            if (cat === 'Common') keys = ['Obs', 'Oxygen', 'IV Access', 'Fluids', 'Analgesia', 'Antiemetic', 'Antibiotics', 'Nebs', 'AdrenalineIM', 'Blood', 'TXA', 'ArtLine', 'ChestSeal']; 
            else keys = Object.keys(INTERVENTIONS).filter(key => INTERVENTIONS[key].category === cat);
            return keys.sort((a, b) => INTERVENTIONS[a].label.localeCompare(INTERVENTIONS[b].label));
        };

        const [showToast, setShowToast] = useState(false);
        useEffect(() => {
            if(notification && notification.id) {
                setShowToast(true);
                const timer = setTimeout(() => setShowToast(false), 3000);
                return () => clearTimeout(timer);
            }
        }, [notification]);

        useEffect(() => {
            sim.dispatch({type: 'UPDATE_ASSESSMENT', payload: assessments});
        }, [assessments]);

        useEffect(() => {
            if (!isRunning) return;
            timerAlerts.forEach(alert => {
                const alertTimeS = alert.mins * 60;
                if (time >= alertTimeS && !firedAlertsRef.current.has(alert.id)) {
                    firedAlertsRef.current.add(alert.id);
                    setFiredAlerts(new Set(firedAlertsRef.current));
                    addLogEntry(`Timer Alert: ${alert.msg}`, 'danger');
                    playAlertTone('critical');
                }
            });
        }, [time, isRunning, timerAlerts]);

        useEffect(() => {
            const handler = (e) => {
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                const active = document.activeElement;
                // Typing never triggers a shortcut. A focused button only blocks Space (which presses
                // it); previously any focused button blocked every shortcut, so after one click on
                // START none of them worked.
                if (active?.matches?.('input, select, textarea, [contenteditable="true"]')) return;
                // D, T and ? close their own window again, as the shortcut help says ("Toggle").
                if ((e.key === 'd' || e.key === 'D') && showDrugCalc) { setShowDrugCalc(false); return; }
                if ((e.key === 't' || e.key === 'T') && showTimerModal) { setShowTimerModal(false); return; }
                if ((e.key === 'w' || e.key === 'W') && showWetflagModal) { setShowWetflagModal(false); return; }
                if (e.key === '?' && showKeyHelp) { setShowKeyHelp(false); return; }
                // Arrest View is a layout on the team's monitor, not a window here, so it does not block.
                const modalOpen = showJoin || modalVital || showDrugCalc || showTimerModal || invModal || showNIBPModal || showLogModal || showRhythmModal || showKeyHelp || showFlagsModal || showArrestMenu || showROSCMenu || showSetup || showMarkSheet || showNotes || showVolume || showWetflagModal;
                if (modalOpen) return;
                // Any other open window or menu (the End sheet, Prompts, Issue, Tools ...): a key there
                // must not trend or end the sim behind it (review 2 Jan 2027).
                if (document.querySelector('[role="dialog"], [role="menu"]')) return;
                if (e.key === ' ') {
                    if (active?.matches?.('button, a, [role="button"]')) return;
                    e.preventDefault(); isRunning ? pause() : start();
                }
                if (e.key === 'f' || e.key === 'F') confirmFinish();
                if (e.key === 'd' || e.key === 'D') setShowDrugCalc(v => !v);
                if (e.key === 't' || e.key === 'T') setShowTimerModal(v => !v);
                if (e.key === 'w' || e.key === 'W') toggleWetflagRef.current();
                if (e.key === '?') setShowKeyHelp(v => !v);
                // "/" jumps to the box: the intervention search in a scenario, the log note in Quick Sim.
                // "-" and "+" (or "=") are Trend Worse and Better, logged exactly as the buttons are.
                if (e.key === '/') {
                    e.preventDefault();
                    setRightFolded(false);
                    setTimeout(() => { const el = quickBoxRef.current; if (el) { el.focus(); el.select?.(); } }, 60);
                }
                if (e.key === '-' || e.key === '_') { e.preventDefault(); trendRef.current.worse?.(); }
                if (e.key === '=' || e.key === '+') { e.preventDefault(); trendRef.current.better?.(); }
            };
            window.addEventListener('keydown', handler);
            return () => window.removeEventListener('keydown', handler);
        }, [isRunning, showJoin, modalVital, showDrugCalc, showTimerModal, invModal, showNIBPModal, showLogModal, showRhythmModal, showKeyHelp, showFlagsModal, showArrestMenu, showROSCMenu, showSetup, showMarkSheet, showNotes, showVolume, showWetflagModal]);

        // A blank entry is never logged (Enter or a stray click on an empty box used to add empty
        // lines to the log and the debrief timeline).
        const submitCustomLog = (flagged) => {
            const msg = customLog.trim();
            if (!msg) return;
            addLogEntry(msg, 'manual', !!flagged);
            setCustomLog('');
        };
        // Finish is irreversible (it ends the session and opens the debrief), and it sits next to
        // Back and START, so the button confirms exactly as the F shortcut always has.
        // A cuff that is not on cannot measure; say so rather than silently changing the team's
        // retained last reading.
        const cycleNibp = () => {
            if (!sensors.nibp) { sim.dispatch({ type: 'SET_NOTIFICATION', payload: { msg: 'No NIBP cuff attached — attach it first.', type: 'warning', id: Date.now() } }); return; }
            triggerNIBP();
        };
        // ONE End button opens a small sheet (no browser pop-up): "End and debrief" or "End and show the
        // feedback on the patient monitor" (data/screens/debrief.js), with Keep going to close it.
        const [showEndMenu, setShowEndMenu] = useState(false);
        const confirmFinish = () => setShowEndMenu(true);

        const formatTime = (s) => `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;
        // Individual sensors, derived from the shared engine helper so the
        // controller and the student monitor can never disagree about what is attached.
        // Quick Sim is NOT special-cased here any more: it starts with nothing attached, and the
        // strip below shows exactly what the team sees — a removed sensor's trace goes blank.
        const isMonitoringApplied = activeInterventions.has('Obs');
        const sensors = window.getSensors ? window.getSensors(state) : { ecg: isMonitoringApplied, spo2: isMonitoringApplied, nibp: isMonitoringApplied, temp: isMonitoringApplied, etco2: etco2Enabled, art: false, iv: false, any: isMonitoringApplied };
        const sEcg = sensors.ecg;
        const sSpo2 = sensors.spo2;
        const sResp = sensors.ecg;          // impedance respiration comes off the ECG electrodes
        // Every continuous sensor except IV access (which is a route, not a monitor).
        const MONITOR_SENSOR_KEYS = ['MonECG', 'MonSpO2', 'MonNIBP', 'MonTemp', 'ToggleETCO2', 'ArtLine'];
        const anyMonitorOn = sensors.ecg || sensors.spo2 || sensors.nibp || sensors.temp || sensors.etco2 || sensors.art;
        const removeAllMonitoring = () => {
            if (sim.detachSensors) sim.detachSensors(MONITOR_SENSOR_KEYS);
            else (window.SENSOR_DEFS || []).filter(d => d.kind === 'continuous' && sensors[d.id]).forEach(d => toggleSensor(d.id));
        };
        const pocReadings = state.pocReadings || {};
        // Capnography: no ventilation means NO capnogram (the absence is the teaching point).
        const capnoVentilating = window.isCapnoVentilating ? window.isCapnoVentilating(state, vitals) : true;
        // Bronchospasm drives the shark-fin capnogram through the EXISTING etco2Pathology state.
        const capnoPattern = etco2Pathology || 'normal';
        // HOW obstructed, not just whether: one severity number from the engine's
        // existing bronchospasm model (scenario diagnosis + how hard the patient is working −
        // bronchodilator pk relief), which scales the capnogram from a normal trapezoid through a
        // slant to an unmistakable shark fin, and falls again as treatment takes effect. The
        // facilitator's explicit Normal/Obstructive choice still overrides it (Wave 5 supremacy).
        const obstruction = window.getObstruction
            ? window.getObstruction(state, vitals, scenario)
            : { severity: capnoPattern === 'bronchospastic' ? 0.9 : 0, band: 'none', base: 0, relief: 0, tiring: 0, source: '' };
        const capnoSeverity = Number.isFinite(obstruction.severity) ? obstruction.severity : 0;
        // The facilitator's own panel size (drag handles + localStorage).
        const panel = useResizablePanel();

        // ======================= QUICK SIM PRESETS (scripted sequences) =======================
        // A preset steps through rhythm/obs changes on a timer, or waits for Next. Elapsed time only
        // accrues while the clock runs, so a preset waits for START and PAUSE freezes it too.
        // Rhythms go through the same entry points as the menus: a pulseless target is an ARREST,
        // leaving a pulseless rhythm is a ROSC, anything else is an ordinary rhythm change.
        const QSP = window.QuickSimPresets;
        const [presetList, setPresetList] = useState(() => (QSP ? QSP.all() : []));
        const [presetView, setPresetView] = useState(null);    // { name, idx, total, note, nextIn, waiting }
        const presetRunRef = useRef((kept && kept.presetRun) ? { ...kept.presetRun, lastTs: Date.now() } : null);   // { preset, idx, accMs, lastTs, lastNote }
        const liveStateRef = useRef(state);
        liveStateRef.current = state;
        const presetActionsRef = useRef(null);
        presetActionsRef.current = { changeRhythm, triggerArrest, triggerROSC, startTrend, manualUpdateVital, addLogEntry };
        const applyPresetStep = (preset, step, i) => {
            const a = presetActionsRef.current;
            const cause = `preset: ${preset.name}`;
            if (step.rhythm && RG.isKnown(step.rhythm)) {
                const cur = liveStateRef.current.rhythm;
                if (RG.isPulseless(step.rhythm)) { if (RG.canonical(cur) !== RG.canonical(step.rhythm)) a.triggerArrest(step.rhythm, cause); }
                else if (RG.isPulseless(cur)) a.triggerROSC(step.rhythm, cause);
                else if (RG.canonical(cur) !== RG.canonical(step.rhythm)) a.changeRhythm(step.rhythm, cause);
            }
            const targets = {};
            Object.keys(step.vitals || {}).forEach(k => { const v = Number(step.vitals[k]); if (Number.isFinite(v)) targets[k] = v; });
            if (Object.keys(targets).length) {
                if (Number(step.over) > 0) a.startTrend(targets, Number(step.over));
                else Object.keys(targets).forEach(k => a.manualUpdateVital(k, targets[k]));
            }
            a.addLogEntry(`Preset "${preset.name}" \u2014 step ${i + 1}/${preset.steps.length}: ${step.note || 'applied'}`, 'system');
        };
        const refreshPresetView = () => {
            const run = presetRunRef.current;
            if (!run) { setPresetView(null); return; }
            const next = run.preset.steps[run.idx];
            setPresetView({
                name: run.preset.name, idx: run.idx, total: run.preset.steps.length, note: run.lastNote,
                waiting: !!(next && next.wait), nextNote: next ? next.note : null,
                nextIn: next && !next.wait ? Math.max(0, Math.ceil((Number(next.after) || 0) - run.accMs / 1000)) : null
            });
        };
        const firePresetStep = () => {
            const run = presetRunRef.current;
            if (!run) return;
            const step = run.preset.steps[run.idx];
            if (!step) return;
            applyPresetStep(run.preset, step, run.idx);
            run.lastNote = step.note || null;
            run.idx += 1; run.accMs = 0;
            if (run.idx >= run.preset.steps.length) {
                presetActionsRef.current.addLogEntry(`Preset "${run.preset.name}" complete.`, 'system');
                presetRunRef.current = null;
            }
            refreshPresetView();
        };
        const startPreset = (preset) => {
            if (presetRunRef.current && !window.confirm(`Stop "${presetRunRef.current.preset.name}" and start "${preset.name}"?`)) return;
            presetRunRef.current = { preset, idx: 0, accMs: 0, lastTs: Date.now(), lastNote: null };
            addLogEntry(`Preset started: "${preset.name}"`, 'system');
            // A first step with no delay fires at once, so pressing the preset changes something now.
            if (!preset.steps[0].wait && !(Number(preset.steps[0].after) > 0)) firePresetStep();
            else refreshPresetView();
        };
        const stopPreset = () => {
            if (!presetRunRef.current) return;
            addLogEntry(`Preset stopped: "${presetRunRef.current.preset.name}"`, 'system');
            presetRunRef.current = null;
            refreshPresetView();
        };
        const presetActive = !!presetView;
        // A preset kept from before Back shows (and carries on) straight away.
        useEffect(() => { if (presetRunRef.current) refreshPresetView(); }, []);
        // Keep this run's alerts and preset for when the screen comes back (only the latest run).
        const runIdNow = state.runId;
        useEffect(() => () => {
            if (!runIdNow) return;
            const store = window.__liveSimKeep || (window.__liveSimKeep = {});
            Object.keys(store).forEach(k => { if (k !== runIdNow) delete store[k]; });
            store[runIdNow] = { timerAlerts: timerAlertsRef.current, fired: Array.from(firedAlertsRef.current), presetRun: presetRunRef.current, rightFolded: rightFoldedRef.current };
        }, [runIdNow]);
        useEffect(() => {
            if (!presetActive) return;
            const id = setInterval(() => {
                const run = presetRunRef.current;
                if (!run) return;
                const now = Date.now();
                const st = liveStateRef.current;
                if (st.isRunning && !st.isFinished) run.accMs += now - run.lastTs;
                run.lastTs = now;
                const next = run.preset.steps[run.idx];
                if (next && !next.wait && run.accMs >= (Number(next.after) || 0) * 1000) firePresetStep();
                else refreshPresetView();
            }, 250);
            return () => clearInterval(id);
        }, [presetActive]);
        const savePresetSnapshot = () => {
            if (!QSP) return;
            const name = window.prompt('Name for this preset (saves the current rhythm and obs on this device):', RG.labelFor(state.rhythm));
            if (!name || !name.trim()) return;
            const ok = QSP.save(QSP.snapshotPreset(name.trim(), state.rhythm, vitals));
            if (!ok) { window.alert('This browser is not allowing storage, so the preset could not be saved.'); return; }
            setPresetList(QSP.all());
        };
        const deletePreset = (p) => {
            if (!QSP || !window.confirm(`Delete the saved preset "${p.name}"?`)) return;
            QSP.remove(p.id);
            setPresetList(QSP.all());
        };
        // WAVE 6 / QUICK SIM WAVEFORMS. The strip used to be frozen whenever the session clock was
        // not running (isPaused={!isRunning}), which meant the rAF loop sized the canvas, painted it
        // black and returned WITHOUT DRAWING. Quick Sim reaches this controller without ever passing
        // through the briefing screen's START, so the facilitator saw an entirely black trace panel
        // for the whole session while the student monitor (which never gates its strips on the clock)
        // drew normally. A facilitator must be able to see the rhythm they have selected before the
        // clock starts, so the trace now freezes ONLY on a deliberate pause of a session that has
        // actually run — i.e. never at 00:00, in any launch mode.
        //
        // `!isRunning && time > 0` also matched a RESUMED session: "Resume
        // Previous" restores a non-zero clock and does not start the sim, so the strip was read as
        // deliberately paused and stayed BLANK until START was pressed (a fresh Quick Sim drew
        // correctly, which is what made it look inconsistent). The two cases are now distinguished by
        // the only thing that actually differs — whether the FACILITATOR paused this session: the
        // reducer sets `pausedAt` on PAUSE_SIM and clears it on START_SIM and on RESTORE_SESSION,
        // and it is deliberately not persisted, so a reload can only ever produce "restored, not yet
        // started". A deliberate pause of a running session still genuinely freezes the strip.
        const pausedByFacilitator = state.pausedAt !== null && state.pausedAt !== undefined;
        const traceFrozen = !isRunning && (pausedByFacilitator || state.isFinished);
        const showEtco2 = etco2Enabled;
        const showArt = activeInterventions.has('ArtLine');
        // A weight entered for an adult Quick Sim patient is not a child (it made a 40-year-old "paeds").
        const isPaeds = scenario.ageRange === 'Paediatric' || (!!scenario.wetflag && !(Number(scenario.patientAge) >= 18));
        // WETFLAG on the patient monitor at any point (Jake, 10 Dec 2026): a child scenario's own WETFLAG,
        // or, for any other scenario, one the facilitator makes from an age and weight (state.wetflagCard,
        // display only: it never changes the patient's doses or defib energy).
        const scenarioWf = isPaeds && scenario.wetflag ? scenario.wetflag : null;
        const shownWf = state.wetflagCard || scenarioWf;
        const showWetflagNow = (wf) => {
            sim.dispatch({ type: 'SET_WETFLAG_VISIBILITY', payload: true });
            addLogEntry(`WETFLAG shown on the patient monitor (${wf.weight} kg)`, 'system');
        };
        const hideWetflag = () => {
            sim.dispatch({ type: 'SET_WETFLAG_VISIBILITY', payload: false });
            addLogEntry('WETFLAG taken off the patient monitor', 'system');
        };
        const toggleWetflag = () => {
            if (showWetflag && shownWf) hideWetflag();
            else if (shownWf) showWetflagNow(shownWf);
            else setShowWetflagModal(true);
        };
        toggleWetflagRef.current = toggleWetflag;

        const cycleAudioOutput = () => {
             const next = audioOutput === 'controller' ? 'monitor' : (audioOutput === 'monitor' ? 'both' : 'controller');
             sim.dispatch({type: 'SET_AUDIO_OUTPUT', payload: next});
        };

        // The small x / - on a card goes through the engine's own toggle-off path (log line, toast,
        // CPR flag cleared, queued pre-START effects dropped) rather than a bare reducer dispatch,
        // which used to leave CPR "in progress" on the monitor after the x on the CPR card.
        // UNDO: the last tile pressed can be taken back for 8 seconds with one large button (a mis-tap
        // on a drug was otherwise only fixable with the small minus in the tile's corner).
        const [undoable, setUndoable] = useState(null);
        // A button clicked with a mouse or finger keeps focus in Chrome and Edge, and the Space shortcut
        // then stood aside and pressed that button again (e.g. Worse) instead of pausing. Drop focus
        // after a pointer click; keyboard users keep their focus.
        useEffect(() => {
            const onUp = () => setTimeout(() => {
                const a = document.activeElement;
                if (a && a.tagName === 'BUTTON' && !a.closest('[role="dialog"]')) a.blur();
            }, 0);
            document.addEventListener('pointerup', onUp, true);
            return () => document.removeEventListener('pointerup', onUp, true);
        }, []);
        useEffect(() => {
            if (!undoable) return;
            const t = setTimeout(() => setUndoable(u => (u && u.id === undoable.id ? null : u)), 8000);
            return () => clearTimeout(t);
        }, [undoable]);
        const undoLast = () => {
            if (!undoable) return;
            if (undoable.type === 'continuous') sim.applyIntervention(undoable.key);
            else if (sim.undoIntervention) sim.undoIntervention(undoable.key, undoable.since);
            else sim.dispatch({ type: 'DECREMENT_INTERVENTION', payload: undoable.key });
            addLogEntry(`Undo: ${undoable.label} taken back (facilitator correction). Its count and drug effect are removed; a change in the patient's course it already started stays (use Worse or Better if needed).`, 'system');
            setUndoable(null);
        };
        const handleRemove = (e, key, type) => {
            e.stopPropagation();
            if (type === 'continuous') { sim.applyIntervention(key); return; }
            sim.dispatch({ type: 'DECREMENT_INTERVENTION', payload: key });
            const label = (INTERVENTIONS[key] && INTERVENTIONS[key].label) || key;
            addLogEntry(`${label}: one dose removed from the count (facilitator correction).`, 'system');
        };

        // Nothing is ever disabled. An amber corner marker simply SHOWS what is not in place yet, so
        // the facilitator can see a sequence deviation before clicking without being prevented.
        const unmetFor = (action) => (window.getUnmetExpectations ? window.getUnmetExpectations(action, state) : []);

        // CPR started from the patient strip (or a phone/tablet) and shocks from the defib panel or
        // tablet are logged but are not presses of these tiles, so the tiles stayed grey (stress test,
        // 8 Nov 2026). They now turn green from the log too. Display only: the x-count still counts
        // tile presses, so nothing is counted twice, and the debrief credits them the same way.
        const doneFromLog = new Set();
        (state.log || []).forEach(l => {
            const m = String((l && l.msg) || '');
            if (/^CPR started/.test(m)) doneFromLog.add('CPR');
            else if (/^Shock delivered \d+J \(SYNC\)/.test(m)) doneFromLog.add('Cardioversion');
            else if (/^Shock delivered \d+J/.test(m)) doneFromLog.add('Defib');
        });

        const renderActionBtn = (key) => {
             const action = INTERVENTIONS[key];
             if (!action) return null;
             const count = interventionCounts[key] || 0;
             const isActive = activeInterventions.has(key);
             const variant = (count > 0 || isActive || doneFromLog.has(key)) ? "success" : "outline";
             const missing = unmetFor(action);
             const isContinuous = action.type === 'continuous';
             const btnTitle = missing.length
                 ? `Not in place yet: ${missing.join(', ')} \u2014 you can still do this, it will be flagged for the debrief.`
                 : (isActive && isContinuous ? `${action.label} is ACTIVE \u2014 pressing again STOPS it.` : action.label);
             // The remove control is a sibling of the main button, not a child: a button inside a
             // button is invalid and a "nested-interactive" accessibility failure.
             // A corner control (stop / remove one) sits over the top right of the tile: keep the
             // label clear of it, and never let a long label spill out of the tile.
             const hasCorner = (isActive && isContinuous) || (!isActive && count > 0 && !isContinuous);
             return (
                 <div key={key} className="relative">
                 <button title={btnTitle} onClick={() => { const wasOn = isActive && isContinuous; const since = Number(state.time) || 0; applyIntervention(key); setUndoable(!wasOn && !/^Check/.test(key) ? { key, type: isContinuous ? 'continuous' : 'bolus', label: action.label, since, id: Date.now() } : null); }} className={`relative w-full h-14 p-2 rounded text-left bg-slate-700 hover:bg-slate-600 border flex flex-col justify-between overflow-hidden group/btn ${isActive && isContinuous ? 'border-emerald-500 ring-1 ring-emerald-500/40' : (missing.length ? 'border-amber-500/60' : 'border-slate-600')}`}>
                     <span data-testid="action-label" className={`text-xs font-bold leading-tight line-clamp-2 shrink-0 ${missing.length ? 'pl-2.5' : ''} ${hasCorner ? 'pr-6' : ''} ${variant === 'success' ? 'text-emerald-400' : 'text-slate-200'}`}>{action.label}</span>
                     <div className="flex justify-between items-end w-full">
                        {/* The ROUTE is shown on every button, because IM vs IV vs buccal
                            is the whole point of the new route-specific keys and a facilitator must be
                            able to tell them apart at a glance mid-resus. */}
                        <span className={`text-[10px] truncate ${isActive && isContinuous ? 'text-emerald-400 font-bold uppercase not-italic' : 'opacity-70 italic'}`}>{isActive && isContinuous ? 'Active \u00b7 tap to stop' : (action.route && action.route !== 'n/a' ? action.route : action.category)}</span>
                        {count > 0 && action.type !== 'continuous' && <span className="bg-emerald-700 text-white text-[9px] font-bold px-1.5 rounded-full shadow-md">x{count}</span>}
                     </div>
                     {missing.length > 0 && (
                         <span aria-hidden="true" className="absolute top-0 left-0 w-0 h-0 border-t-[14px] border-l-[14px] border-t-amber-500 border-l-transparent"></span>
                     )}
                     {activeDurations[key] && (<div className="absolute bottom-0 left-0 h-1 bg-emerald-400 transition-all duration-1000" style={{width: `${Math.max(0, 100 - ((time - activeDurations[key].startTime)/activeDurations[key].duration*100))}%`}}></div>)}
                 </button>
                 {isActive && action.type === 'continuous' && (
                     <button type="button" aria-label={`Stop ${action.label}`} className="tap44-in absolute top-1 right-1 text-red-400 bg-slate-900/80 hover:bg-red-600 hover:text-white rounded-full p-1 cursor-pointer transition-colors z-10" onClick={(e) => handleRemove(e, key, 'continuous')}>
                         <Lucide icon="x" className="w-3 h-3"/>
                     </button>
                 )}
                 {!isActive && count > 0 && action.type !== 'continuous' && (
                     <button type="button" aria-label={`Remove one ${action.label} from the count`} className="tap44-in absolute top-1 right-1 text-red-400 bg-slate-900/80 hover:bg-red-600 hover:text-white rounded-full p-1 cursor-pointer transition-colors z-10" onClick={(e) => handleRemove(e, key, 'bolus')}>
                         <Lucide icon="minus" className="w-3 h-3"/>
                     </button>
                 )}
                 </div>
             );
        };
        
        const renderDrugsTab = () => {
             const allDrugs = Object.keys(INTERVENTIONS).filter(k => INTERVENTIONS[k].category === 'Drugs').sort();
             const groups = { ...DRUG_GROUPS, "Other": allDrugs.filter(d => !KNOWN_DRUGS.has(d)) };
             return (
                 <div className="space-y-4">
                     {Object.keys(groups).map(group => {
                         if (groups[group].length === 0) return null;
                         return (
                             <div key={group}>
                                 <h4 className="text-xs font-bold text-slate-400 uppercase mb-1 border-b border-slate-700 pb-1">{group}</h4>
                                 <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] max-sm:grid-cols-2 gap-2">
                                     {groups[group].map(key => renderActionBtn(key))}
                                 </div>
                             </div>
                         );
                     })}
                 </div>
             );
        };

        // A plausible starting split for a GCS total (or the last breakdown set, if it still adds up).
        const GCS_SPLIT = { 15: [4, 5, 6], 14: [3, 5, 6], 13: [3, 4, 6], 12: [3, 4, 5], 11: [3, 3, 5], 10: [2, 3, 5], 9: [2, 2, 5], 8: [2, 2, 4], 7: [1, 2, 4], 6: [1, 1, 4], 5: [1, 1, 3], 4: [1, 1, 2], 3: [1, 1, 1] };
        const gcsSplit = (total, last) => {
            const t = Math.max(3, Math.min(15, Math.round(Number(total)) || 15));
            if (last && last.e + last.v + last.m === t) return { ...last };
            const [e, v, m] = GCS_SPLIT[t]; return { e, v, m };
        };
        const GCS_SCALE = {
            e: { label: 'Eyes (E)', options: [[4, 'Spontaneous'], [3, 'To voice'], [2, 'To pain'], [1, 'None']] },
            v: { label: 'Verbal (V)', options: [[5, 'Orientated'], [4, 'Confused'], [3, 'Words'], [2, 'Sounds'], [1, 'None']] },
            m: { label: 'Motor (M)', options: [[6, 'Obeys'], [5, 'Localises'], [4, 'Withdraws'], [3, 'Abnormal flexion'], [2, 'Extends'], [1, 'None']] }
        };
        const pickGcsPart = (k, n) => { const next = { ...(gcsParts || gcsSplit(modalTarget)), [k]: n }; setGcsParts(next); setModalTarget(next.e + next.v + next.m); };
        const gcsPartsLabel = (p) => p ? `E${p.e} V${p.v} M${p.m}` : '';

        // Every obs change defaults to NOW (Jake's request): it goes to the patient straight away.
        // 30 s, 2 min and 5 min are still there for a gradual change.
        const openVitalControl = (key) => { if (key === 'gcs') setGcsParts(gcsSplit(vitals.gcs, lastGcsParts)); setModalVital(key); setModalTarget(vitals[key === 'bp' ? 'bpSys' : key]); if (key === 'bp') setModalTarget2(vitals.bpDia); setTrendDuration(0); };
        // A blank or non-numeric field used to reach the reducer as NaN, which then poisoned the Firebase
        // diff (RTDB rejects NaN) and froze the student monitor for the rest of the session.
        const validateVitalModal = () => {
            if (modalVital === 'pupils') return modalTarget === '' || modalTarget === null ? 'Pupils is required.' : null;
            const field = modalVital === 'bp' ? 'bpSys' : modalVital;
            const err = window.validateBuilderField ? window.validateBuilderField(field, modalTarget) : null;
            if (err) return err;
            if (!Number.isFinite(parseFloat(modalTarget))) return 'Target must be a number.';
            if (modalVital === 'bp') {
                const err2 = window.validateBuilderField ? window.validateBuilderField('bpDia', modalTarget2) : null;
                if (err2) return err2;
                if (!Number.isFinite(parseFloat(modalTarget2))) return 'Diastolic must be a number.';
                if (parseFloat(modalTarget) <= parseFloat(modalTarget2)) return 'Systolic must be greater than diastolic.';
            }
            return null;
        };
        const vitalModalError = modalVital ? validateVitalModal() : null;

        // Same NaN-into-Firebase hazard as the vitals modal — the NIBP reading is synced too.
        const nibpError = (() => {
            if (!showNIBPModal) return null;
            const e1 = window.validateBuilderField ? window.validateBuilderField('bpSys', nibpSys) : null;
            if (e1) return e1;
            const e2 = window.validateBuilderField ? window.validateBuilderField('bpDia', nibpDia) : null;
            if (e2) return e2;
            if (parseFloat(nibpSys) <= parseFloat(nibpDia)) return 'Systolic must be greater than diastolic.';
            return null;
        })();

        // `cycleCuff` (BP only): also measure now, so the team's NIBP shows the new value once the
        // cuff has inflated (~5 s). Without it the patient's BP changes but the monitor keeps its
        // last reading until the cuff next cycles — the team's press, yours, or the auto timer.
        const confirmVitalUpdate = (cycleCuff = false) => {
            if (vitalModalError) return;
            const targets = {};
            if (modalVital === 'bp') { targets.bpSys = parseFloat(modalTarget); targets.bpDia = parseFloat(modalTarget2); }
            else if (modalVital === 'pupils') { targets.pupils = modalTarget; }
            else { targets[modalVital] = parseFloat(modalTarget); }
            if (modalVital === 'gcs') {
                const parts = gcsParts && gcsParts.e + gcsParts.v + gcsParts.m === targets.gcs ? gcsParts : null;
                setLastGcsParts(parts);
                if (parts) addLogEntry(`GCS set to ${targets.gcs} (${gcsPartsLabel(parts)})`, 'manual');
            }
            if (trendDuration === 0) sim.manualUpdateVitals(targets);
            else startTrend(targets, trendDuration);
            // The cuff reads the patient when it finishes inflating (~5 s), by which time an
            // immediate change has landed.
            if (modalVital === 'bp' && trendDuration === 0 && cycleCuff && sensors.nibp) {
                triggerNIBP();
                addLogEntry('NIBP cycled by facilitator to show the new BP', 'manual');
            }
            setModalVital(null);
        };
        const VITAL_NAMES = { hr: 'Heart rate', bp: 'Blood pressure', spO2: 'SpO2', rr: 'Respiratory rate', temp: 'Temperature', bm: 'Glucose', etco2: 'ETCO2', gcs: 'GCS', ph: 'pH', k: 'Potassium (K+)', pupils: 'Pupils' };

        // Paediatric arrests are weight-based (4 J/kg). The energy ladder and the recommended
        // dose both come from the registry, so the controller, the monitor-hosted defib and the
        // standalone defib page cannot disagree about what 3.5 kg or 10 kg needs.
        const energySteps = sim.defibEnergySteps ? sim.defibEnergySteps() : RG.ADULT_ENERGY_STEPS;
        const recommendedEnergy = sim.recommendedShockEnergy ? sim.recommendedShockEnergy() : RG.ADULT_DEFAULT_ENERGY;
        const shockEnergy = Number.isFinite(Number(defib.energy)) && Number(defib.energy) > 0
            ? Math.round(Number(defib.energy)) : recommendedEnergy;

        const getTrend = (key) => {
            if (!trends.active || !trends.targets || trends.targets[key] === undefined) return null;
            const d = trends.durations ? Number(trends.durations[key]) : Number(trends.duration);
            const e = trends.durations ? Number((trends.elapsedBy || {})[key]) || 0 : Number(trends.elapsed) || 0;
            return { active: true, progress: d > 0 ? Math.min(1, e / d) : 1, target: trends.targets[key] };
        };
        const addTimerAlert = () => {
            const mins = Number(newAlertMins);
            if (!newAlertMsg.trim()) { setTimerAlertError('Enter an alert message.'); return; }
            if (!Number.isFinite(mins) || mins < 0.5 || mins > 180) { setTimerAlertError('Alert time must be between 0.5 and 180 minutes.'); return; }
            setTimerAlerts(prev => [...prev, { id: Date.now(), mins, msg: newAlertMsg.trim() }]);
            setNewAlertMsg(''); setNewAlertMins('5'); setTimerAlertError('');
        };

        // Flagged entries are the debrief's teaching artefacts: sequence deviations recorded by the
        // permissive gating, plus shocks and anything the facilitator flagged by hand.
        const flaggedEntries = state.log.filter(l => l.flagged);
        // ---- WAVE 5 / ITEM 3: THE COUNTER MUST MATCH THE LIST --------------------------------
        // `flagged: true` is used for TWO different things: a genuine prerequisite deviation (which
        // always also carries a structured `deviation` record) and mere SIGNIFICANCE, so that arrests,
        // shocks and hand-flagged moments stand out in the debrief timeline. The toolbar chip counted
        // every flagged entry, so a run with two real deviations plus an arrest and four shocks read
        // "Safety flags (7)" while the Sequence Deviations list below it correctly showed 2 — the
        // facilitator could not tell which number to believe.
        // The chip now counts ONLY deviations, and the significance flag keeps its debrief-timeline
        // behaviour untouched (it is still what highlights those rows, here and in debrief.js).
        const deviationEntries = flaggedEntries.filter(l => l.deviation && Array.isArray(l.deviation.missing));
        const significanceEntries = flaggedEntries.filter(l => !(l.deviation && Array.isArray(l.deviation.missing)));

        // The flow is now CHOOSE / CUSTOMISE, then SEND. Opening the chooser sends nothing, and
        // dismissing it sends nothing and does not wipe a result already on the student monitor.
        // "Clear result on monitor" is a separate, explicitly-labelled destructive action.
        // The blood gases go through the analyser's wait (sim.requestGas, data/engine.js): they reach
        // the monitor after the chosen delay, and pressing the same gas again shows it at once.
        const GAS_TYPES = ['VBG', 'ABG', 'CBG'];
        const sendResult = (type, text, opts) => (GAS_TYPES.indexOf(type) !== -1 && sim.requestGas) ? sim.requestGas(type, text, opts) : revealInvestigation(type, text, opts);
        const pendingGases = state.pendingGases || {};
        const [gasDelay, setGasDelayState] = useState(() => (sim.gasDelaySeconds ? sim.gasDelaySeconds() : 0));
        const setGasDelay = (s) => { if (sim.setGasDelaySeconds) sim.setGasDelaySeconds(s); setGasDelayState(s); };
        // A countdown on the waiting gases, once a second, whether or not the scenario clock runs.
        const [, setGasTick] = useState(0);
        const anyGasWaiting = Object.keys(pendingGases).length > 0;
        useEffect(() => { if (!anyGasWaiting) return; const id = setInterval(() => setGasTick(t => t + 1), 1000); return () => clearInterval(id); }, [anyGasWaiting]);
        const gasLeft = (type) => {
            const due = pendingGases[type];
            if (!Number.isFinite(due)) return null;
            const s = Math.max(0, Math.ceil((due - Date.now()) / 1000));
            return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        };
        const handleInvClick = (type) => {
            // A gas still waiting: this press shows it now.
            if (GAS_TYPES.indexOf(type) !== -1 && pendingGases[type] && sim.requestGas) { sim.requestGas(type); return; }
            setInvModal(type); setInvCustomText("");
        };
        const sendInv = (type, text, image) => { sendResult(type, text, { image: image || null, hideReport: !!image && !invWithReport }); setInvModal(null); };
        // Passing null makes the engine/monitor resolve the scenario's OWN authored finding.
        // The previous "Scenario Default" button sent the literal placeholder string
        // "Abnormal (See scenario)" to the students' screen.
        // A course scenario (e.g. ETC) with a course image of this type sends that image, the course's
        // own picture, unless the facilitator has changed the result; when it cannot be loaded, the
        // scenario's written result goes instead. courseMedia and showCourseImage are defined below.
        const sendScenarioDefault = (type) => {
            setInvModal(null);
            const changed = !!(scenario && scenario.invChanged && scenario.invChanged[type]);
            const item = !changed && courseMediaRef.current.find(m => m.type === type);
            if (item) { showCourseImage(item, invWithReport).then(ok => { if (!ok) sendResult(type, null, { hideReport: !invWithReport }); }); return; }
            sendResult(type, null, { hideReport: !invWithReport });
        };
        // What "Scenario finding" will show, so the facilitator can see it before sending.
        const INV = window.INVESTIGATIONS;
        const scenarioResultPreview = (type) => {
            const KEYS = { 'X-ray': 'chestXray', CT: 'ct', POCUS: 'pocus', ECG: 'ecg', Urine: 'urine', VBG: 'vbg' };
            const k = KEYS[type]; if (!k || !scenario) return null;
            // Everything but the gas: exactly what the monitor will show (data/investigations.js resolveResult).
            if (type !== 'VBG' && INV && INV.resolveResult) {
                const r = INV.resolveResult(scenario, type, { rhythm: state.rhythm, age: scenario.patientAge });
                const top0 = scenario[k], gen0 = (scenario.investigations || {})[k];
                const authoredEcg = type === 'ECG' && ((gen0 && gen0.image) || (top0 && top0.image));
                const image = r.image || (r.images[0] && r.images[0].key) || null;
                return { text: r.text || (r.live12 ? '12-lead drawn from the current rhythm.' : null), image, ecgImageNotFitting: !!authoredEcg && !r.image };
            }
            const top = scenario[k], gen = (scenario.investigations || {})[k];
            const src = (type === 'ECG') ? gen : ((top && (top.findings || top.image)) ? top : gen);
            if (!src) return null;
            let text = typeof src === 'string' ? src : (src.findings || null);
            if (type === 'ECG' && gen && gen.imageReport) text = gen.imageReport;
            if (!text && type === 'Urine') text = Object.keys(src).map(x => `${x}: ${src[x]}`).join(', ');
            if (!text && type === 'POCUS') text = ['heart', 'lungs', 'abdo', 'aorta', 'ivc'].filter(x => src[x]).map(x => src[x]).join(' ');
            if (!text && type === 'VBG') text = `pH ${src.pH}, pCO2 ${src.pCO2}, lactate ${src.Lac}, K ${src.K}, glucose ${src.Glu}`;
            let image = (src && src.image) || null;
            const imgFits = image && (type !== 'ECG' || (INV && INV.ecgImageFits(image, state.rhythm)));
            return { text, image: imgFits ? image : null, ecgImageNotFitting: !!image && !imgFits };
        };
        const dismissInv = () => setInvModal(null);
        // The closed "Investigation results" section says which results the facilitator has changed.
        const invChangedSummary = (sc) => {
            const ch = Object.keys((sc && sc.invChanged) || {});
            return ch.length ? `Changed: ${ch.join(', ')}` : ((sc && sc.quickSim) ? 'Normal results unless you change them' : "Scenario's own results");
        };
        // Course images (restricted course scenarios, e.g. ETC): sent from the mark sheet or from the
        // result chooser. The copy on the session is removed when this screen closes.
        const MSX = window.MarkScheme;
        const courseMedia = (MSX && MSX.media && scenario) ? MSX.media(scenario) : [];
        const courseMediaRef = useRef(courseMedia); courseMediaRef.current = courseMedia;
        const showCourseImage = (item, withReport) => MSX.showOnMonitor({ sim, sessionID, scenario, item, withReport });
        useEffect(() => () => { if (courseMedia.length && MSX && MSX.clearMonitorImage) MSX.clearMonitorImage(sessionID); }, [sessionID, courseMedia.length]);
        const clearCourseImage = () => { if (courseMedia.length && MSX && MSX.clearMonitorImage) MSX.clearMonitorImage(sessionID); };
        const clearInvOnMonitor = () => { clearInvestigation(); clearCourseImage(); setInvModal(null); addLogEntry('Results and images cleared from the patient screens', 'system'); };

        // A narrow monitor panel (small laptop, or dragged narrow) gets the compact tiles too: the
        // large tiles size their numbers by SCREEN width, so in a narrow panel "120/75" was clipped.
        const panelPx = panel.prefs.width !== null ? panel.prefs.width : (window.innerWidth || 1280) * 0.34;
        const narrowPanel = panelPx < 420;
        // A short screen (a 1366x768 or 1024x768 laptop) gets the compact tiles as well, and "More
        // obs" starts closed (its summary still shows GCS and glucose), so the obs tiles and the
        // Rhythm & resus controls are all on screen without scrolling.
        const shortScreen = (window.innerHeight || 1000) < 900;
        // In a Ventilator or Anaesthetics sim the device's own controls come straight after the obs and
        // the steering row (flex order), instead of below ARREST, ROSC and WETFLAG; DOM order is unchanged.
        const devFirst = !!(rawScenario && rawScenario.ventSim);
        const anaesFirst = devFirst && !!(window.VENT_PROFILES && window.VENT_PROFILES.isAnaes && window.VENT_PROFILES.isAnaes(window.VENT_PROFILES.modelOf(rawScenario.ventSim.device)));
        // Decision 10 (start-up review 2 Jan 2027, draft): in Anaesthetic Quick Sim the one-press events, which
        // the Quick Sim is built around, get their own section straight under the obs instead of sitting
        // inside the machine section 1 to 1.5 screens down. To drop it, set eventsUp to false.
        const eventsUp = anaesFirst && !!rawScenario.ventSim.quick && !!(window.VentControls && window.VentControls.MachineEvents);
        const phoneResusOpen = phoneResusMore || !!arrestPanelOpen || !!defibPanelOpen || !!(state.nibp && state.nibp.mode === 'auto');
        const compactTiles = narrowPanel || shortScreen;
        // The vital tiles. The core six (HR, BP, SpO2, RR, Temp, ETCO2) are the big tiles in the
        // desktop panel; GCS and glucose sit in a smaller "More obs" row beneath them. The phone view
        // shows all eight, compact, core first. pH and K+ are not obs: they are what the VBG reports,
        // so they are set and shown with the VBG result (Investigation results, data/screens/invresults.js).
        // The tiles always show the patient's TRUE value (the facilitator must be able to steer a
        // vital before its sensor goes on); the amber note says when the team cannot currently see it.
        const tileProps = (compact) => ({ compact, medium: !compact, visible: true });
        const coreTiles = (compact) => [
            <VitalDisplay key="hr" {...tileProps(compact)} label="HR" value={vitals.hr} onClick={()=>openVitalControl('hr')} trend={getTrend('hr')} note={sEcg ? null : 'not on monitor'} />,
            // BP opens the same control as every other vital, so it sets the patient's actual BP
            // (with a ramp if wanted), not just the displayed cuff reading.
            <VitalDisplay key="bp" {...tileProps(compact)} label="BP" value={vitals.bpSys} value2={vitals.bpDia} onClick={()=>openVitalControl('bp')} trend={getTrend('bpSys')}
                          note={sensors.art ? null : (state.nibp && state.nibp.sys ? `${sensors.nibp ? 'cuff' : 'cuff off · last'} ${state.nibp.sys}/${state.nibp.dia}` : (sensors.nibp ? 'cuff not cycled' : 'not on monitor'))} />,
            <VitalDisplay key="spo2" {...tileProps(compact)} label="SpO2" value={vitals.spO2} onClick={()=>openVitalControl('spO2')} trend={getTrend('spO2')} note={sSpo2 ? null : 'not on monitor'} />,
            <VitalDisplay key="rr" {...tileProps(compact)} label="RR" value={vitals.rr} onClick={()=>openVitalControl('rr')} trend={getTrend('rr')} note={sResp ? null : 'not on monitor'} />,
            <VitalDisplay key="temp" {...tileProps(compact)} label="Temp" value={vitals.temp} unit="°C" onClick={()=>openVitalControl('temp')} trend={getTrend('temp')} note={sensors.temp ? null : 'not on monitor'} />,
            <VitalDisplay key="etco2" {...tileProps(compact)} label="ETCO2" value={vitals.etco2} unit="kPa" onClick={()=>openVitalControl('etco2')} trend={getTrend('etco2')} note={sensors.etco2 ? null : 'not on monitor'} />
        ];
        const moreTiles = () => [
            <VitalDisplay key="gcs" compact visible label="GCS" value={vitals.gcs} onClick={()=>openVitalControl('gcs')} trend={getTrend('gcs')} note={lastGcsParts && lastGcsParts.e + lastGcsParts.v + lastGcsParts.m === Math.round(vitals.gcs) ? gcsPartsLabel(lastGcsParts) : null} />,
            <VitalDisplay key="bm" compact visible label="Glucose" value={vitals.bm} unit="mmol" onClick={()=>openVitalControl('bm')} trend={getTrend('bm')} note={pocReadings.bm ? `POC ${pocReadings.bm.clock}` : 'POC not checked'} />
        ];
        const renderVitalTiles = () => <>{coreTiles(true)}{moreTiles()}</>;
        // The same three for the phone's sticky bar, as text: only what is attached (as the tiles' notes say).
        const stickyNum = (v) => (Number.isFinite(Number(v)) ? String(Math.round(Number(v))) : '--');
        const stickyObs = [
            sEcg ? ['HR', stickyNum(vitals.hr)] : null,
            sensors.art || sensors.nibp ? ['BP', `${stickyNum(vitals.bpSys)}/${stickyNum(vitals.bpDia)}`] : null,
            sSpo2 ? ['SpO2', stickyNum(vitals.spO2)] : null
        ].filter(Boolean);

        // One-line summaries shown on a closed section.
        const yesNo = (b) => (b ? '\u2713' : '\u2717');
        const monitoringSummary = `${sensors.all ? 'All on' : (sensors.standard ? 'Standard on' : (anyMonitorOn ? 'Partly on' : 'Nothing attached'))} \u00b7 IV ${yesNo(sensors.iv)} \u00b7 Art line ${yesNo(sensors.art)} \u00b7 CO2 ${yesNo(sensors.etco2)}`;
        const drugSummary = activeDrugRows.length
            ? `${activeDrugRows[0].label}: ${(PHASE_STYLE[activeDrugRows[0].phase] || { label: String(activeDrugRows[0].phase) }).label.toLowerCase()}${activeDrugRows[0].sustained && !activeDrugRows[0].stopped ? ', running' : (Number.isFinite(activeDrugRows[0].remaining) ? `, ${fmtRemaining(activeDrugRows[0].remaining)} left` : '')}${activeDrugRows.length > 1 ? ` (+${activeDrugRows.length - 1} more)` : ''}`
            : '';
        const conditionSummary = deteriorationMode === 'auto' ? 'AUTO \u2014 deteriorating on its own' : 'MANUAL \u2014 obs change only when you change them';
        // The ventilator (transport ventilator, the ICU ventilator or the anaesthetic machine): on the room monitor or its own tablet, the lungs it ventilates, and what
        // each linked ventilator is showing right now (sessions/<CODE>/ventState).
        const VP = window.VENT_PROFILES;
        const ventPanelOpen = !!state.ventPanelOpen;
        const ventCfg = state.vent || { profile: VP ? VP.profileForScenario(rawScenario) : 'normal', breathing: null };
        const VE = window.VENT_ENGINE;
        const ventLinkOn = state.ventLink !== false;
        const ventDriver = VE ? VE.driverFor(state) : null;
        const VENT_KEY_NAMES = { spO2: 'SpO2', rr: 'RR', etco2: 'ETCO2', hr: 'HR', bpSys: 'BP', bpDia: 'BP' };
        const ventHeld = VE ? VE.DRIVEN.concat(VE.NUDGED).filter(k => state.manualHold && state.manualHold[k]) : [];
        const ventLung = VP ? VP.lungFor(ventCfg) : null;
        const ventMirrors = Object.keys(state.ventMirror || {}).map(k => ({ id: k, ...state.ventMirror[k] }));
        const VENT_STATE_LABEL = { off: 'Off', selftest: 'Self-test', ambient: 'Ambient (not ventilating)', standby: 'Standby', ventilating: 'Ventilating' };
        const ventSummary = ventMirrors.length
            ? ventMirrors.map(m => `${VENT_STATE_LABEL[m.state] || m.state}${m.state === 'ventilating' ? ` ${m.label}` : ''}${m.alarms ? ' \u00b7 ALARM' : ''}`).join(' | ')
            : `${ventPanelOpen ? 'On the room monitor' : 'Not connected'} \u00b7 ${ventLung ? ventLung.name : ''}`;
        const resusSummary = `${RG.labelFor(state.rhythm)} \u00b7 ${defib.shockCount || 0} shock${(defib.shockCount || 0) === 1 ? '' : 's'}${cprInProgress ? ' \u00b7 CPR on' : ''}`;
        const trendBetter = () => { sim.dispatch({type: 'TRIGGER_IMPROVE'}); addLogEntry("Patient Improving (Trend)", "success"); };
        const trendWorse = () => { sim.dispatch({type: 'TRIGGER_DETERIORATE'}); addLogEntry("Patient Deteriorating (Trend)", "danger"); };
        trendRef.current = { worse: trendWorse, better: trendBetter };
        // Auto/Manual and Trend Better/Worse: ONE set of controls, shown in one place only: a row of
        // large buttons straight under the obs (Worse on the left, Better on the right, AUTO between),
        // the most-used steering controls, so they are full-size touch targets (44 px or more).
        const autoTitle = `${deteriorationMode === 'auto' ? 'Deterioration is AUTO: tap to go MANUAL' : 'Deterioration is MANUAL: tap to go AUTO'}. ${detInfo.declared ? `Scenario: ${detInfo.type} at rate ${detInfo.rate}. Treating the cause slows, then reverses it.` : 'This scenario declares no deterioration rate, so AUTO would change nothing.'} Switching either way leaves the obs where they are.`;
        const steerBtn = 'min-h-[44px] rounded font-bold uppercase text-sm tracking-wide flex items-center justify-center gap-1.5 border active:scale-95 transition-transform';
        const worseBtn = <button type="button" onClick={trendWorse} title="Trend the patient WORSE (logged)" aria-label="Worse" className={`${steerBtn} bg-red-900 border-red-500 text-red-100 hover:bg-red-800`}><Lucide icon="trending-down" className="w-4 h-4"/>Worse</button>;
        const betterBtn = <button type="button" onClick={trendBetter} title="Trend the patient BETTER (logged)" aria-label="Better" className={`${steerBtn} bg-emerald-900 border-emerald-500 text-emerald-100 hover:bg-emerald-800`}>Better<Lucide icon="trending-up" className="w-4 h-4"/></button>;
        const conditionButtons = (
                            <div className="grid grid-cols-3 gap-1" data-testid="condition-quick">
                                {worseBtn}
                                <button type="button" onClick={() => sim.toggleDeteriorationMode && sim.toggleDeteriorationMode()} aria-pressed={deteriorationMode === 'auto'} aria-label={deteriorationMode === 'auto' ? 'Auto' : 'Manual'}
                                        title={autoTitle}
                                        className={`${steerBtn} ${deteriorationMode === 'auto' ? 'bg-amber-700 border-amber-400 text-white' : 'bg-slate-800 border-slate-500 text-slate-200'}`}>
                                    <span className="flex flex-col items-center leading-tight"><span>{deteriorationMode === 'auto' ? 'Auto' : 'Manual'}</span><span className="text-[9px] font-normal normal-case tracking-normal">{deteriorationMode === 'auto' ? 'deteriorating' : 'tap for auto'}</span></span>
                                </button>
                                {betterBtn}
                            </div>
        );
        // Quick Sim has no Auto deterioration, only Trend Better / Worse. With its rhythm column folded away
        // they sit in this row under the obs instead (one set on screen at a time).
        const trendOnlyButtons = (
                            <div className="grid grid-cols-2 gap-1" data-testid="trend-quick">{worseBtn}{betterBtn}</div>
        );
        // Patient condition: the steering row under the obs. data-section keeps its place in the column order.
        // ARREST BAR. While the patient is pulseless the steering row becomes the arrest controls, with the
        // times a team leader asks for (arrest time, since the last shock, since the last adrenaline).
        const pulseless = RG.isPulseless(state.rhythm);
        const arrestRec = state.arrest || {};
        const tNow = Number(state.time) || 0;
        const ago = (t) => (Number.isFinite(Number(t)) ? formatTime(Math.max(0, Math.floor(tNow - Number(t)))) : null);
        const lastOf = (list) => (Array.isArray(list) && list.length ? list[list.length - 1] : null);
        const giveTile = (key) => {
            const act = INTERVENTIONS[key]; if (!act) return;
            const since = tNow; applyIntervention(key);
            setUndoable({ key, type: act.type === 'continuous' ? 'continuous' : 'bolus', label: act.label, since, id: Date.now() });
        };
        const openDefib = () => {
            const scroll = () => setTimeout(() => { try { const el = document.querySelector('[data-testid="defib-panel"]'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }, 80);
            if (!state.defibPanelOpen) openDefibPanel(scroll); else scroll();
        };
        const arrestBtn = 'min-h-[48px] rounded font-bold uppercase text-xs tracking-wide flex flex-col items-center justify-center leading-tight border active:scale-95 transition-transform px-1';
        const subLine = (t) => <span className="text-[10px] font-mono font-normal normal-case tracking-normal opacity-90">{t}</span>;
        const adrLast = lastOf(arrestRec.adrenaline), amioLast = lastOf(arrestRec.amiodarone);
        const arrestBar = (
                            // On a phone the two drugs have their own row: five across left no room for their names.
                            <div className="grid grid-cols-6 sm:grid-cols-5 gap-1 [&>*]:col-span-2 sm:[&>*]:col-span-1" data-testid="arrest-bar">
                                <button type="button" onClick={() => sim.toggleCPR && sim.toggleCPR()} aria-pressed={!!cprInProgress} data-testid="arrest-bar-cpr"
                                        className={`${arrestBtn} ${cprInProgress ? 'bg-slate-900 border-red-400 text-red-200' : 'bg-red-600 border-red-300 text-white'}`}>
                                    <span>{cprInProgress ? 'Stop CPR' : 'Start CPR'}</span>{subLine(`Arrest ${arrestRec.since !== null && arrestRec.since !== undefined ? ago(arrestRec.since) : '--'}`)}
                                </button>
                                <button type="button" onClick={openDefib} data-testid="arrest-bar-defib" className={`${arrestBtn} bg-amber-500 border-amber-300 text-black`}>
                                    <span>Defib</span>{subLine(`${arrestRec.shocks || 0} shock${arrestRec.shocks === 1 ? '' : 's'}${arrestRec.lastShock !== undefined && arrestRec.shocks ? ` · ${ago(arrestRec.lastShock)}` : ''}`)}
                                </button>
                                <button type="button" onClick={() => giveTile('AdrenalineIV')} data-testid="arrest-bar-adrenaline" title={(INTERVENTIONS.AdrenalineIV || {}).label}
                                        className={`${arrestBtn} max-sm:order-1 max-sm:!col-span-3 bg-slate-700 border-slate-400 text-white`}>
                                    <span>Adrenaline</span>{subLine(adrLast !== null ? `${arrestRec.adrenaline.length} · ${ago(adrLast)} ago` : 'none yet')}
                                </button>
                                <button type="button" onClick={() => giveTile('Amiodarone')} data-testid="arrest-bar-amiodarone" title={(INTERVENTIONS.Amiodarone || {}).label}
                                        className={`${arrestBtn} max-sm:order-1 max-sm:!col-span-3 bg-slate-700 border-slate-400 text-white`}>
                                    <span>Amiodarone</span>{subLine(amioLast !== null ? `${arrestRec.amiodarone.length} · ${ago(amioLast)} ago` : 'none yet')}
                                </button>
                                <button type="button" onClick={() => { setShowROSCMenu(true); setShowArrestMenu(false); }} data-testid="arrest-bar-rosc"
                                        className={`${arrestBtn} bg-emerald-700 border-emerald-400 text-white`}>
                                    <span>ROSC</span>{subLine('pick rhythm')}
                                </button>
                            </div>
        );
        // Decision 3 (draft): Quick Sim already has CPR, Defib and ROSC in its status row and ARREST menu, so
        // its arrest row is just the two arrest drugs, kept low so ARREST stays on a 768 px laptop screen.
        const quickDrugBtn = 'tap44 relative min-h-[36px] rounded font-bold uppercase text-xs tracking-wide flex items-center justify-center gap-2 border active:scale-95 transition-transform px-2 bg-slate-700 border-slate-400 text-white';
        const qsAdult = !(Number(scenario.patientAge) < 18);
        const amioGiven = (arrestRec.amiodarone || []).length;
        // Adult doses on the buttons (RCUK ALS: adrenaline 1 mg; amiodarone 300 mg, then 150 mg); a child's
        // dose is by weight, which the log line gives.
        const amioDose = !qsAdult ? '5 mg/kg' : (amioGiven === 0 ? '300 mg' : (amioGiven === 1 ? '150 mg' : 'extra dose'));
        const qsGive = (e, key) => {
            if (e && e.detail > 1) return;
            const now = Date.now();
            if (now - (qsDrugTapRef.current[key] || 0) < 1500) return;   // per drug: a quick second tap on the same one is a slip
            qsDrugTapRef.current[key] = now;
            giveTile(key);
            if (key === 'Amiodarone' && qsAdult && amioGiven === 1) addLogEntry('Amiodarone: second dose, 150 mg IV', 'action');
            if (key === 'Amiodarone' && amioGiven >= 2) addLogEntry('Amiodarone: a third dose is not in the ALS algorithm', 'warning');
        };
        const quickArrestDrugs = (
                            <div className="grid grid-cols-2 gap-1" data-testid="arrest-bar">
                                <button type="button" onClick={(e) => qsGive(e, 'AdrenalineIV')} data-testid="arrest-bar-adrenaline" title={(INTERVENTIONS.AdrenalineIV || {}).label} className={quickDrugBtn}>
                                    <span>Adrenaline{qsAdult ? ' 1 mg' : ''}</span>{subLine(adrLast !== null ? `${arrestRec.adrenaline.length} · ${ago(adrLast)} ago` : 'none yet')}
                                </button>
                                <button type="button" onClick={(e) => qsGive(e, 'Amiodarone')} data-testid="arrest-bar-amiodarone" title={(INTERVENTIONS.Amiodarone || {}).label} className={quickDrugBtn}>
                                    <span>Amiodarone {amioDose}</span>{subLine(amioLast !== null ? `${arrestRec.amiodarone.length} · ${ago(amioLast)} ago` : 'none yet')}
                                </button>
                            </div>
        );
        const conditionSection = (extraClass = '') => (
                        <div data-section="condition" className={`flex-none ${extraClass}`}>{pulseless ? arrestBar : conditionButtons}{!pulseless && window.SimStages && <window.SimStages.StagePanel sim={sim} />}</div>
        );

        return (
            <div className={`h-full overflow-hidden max-md:h-auto max-md:overflow-visible [@media(max-height:500px)]:h-auto [@media(max-height:500px)]:overflow-visible flex flex-col p-2 bg-slate-900 relative ${flash === 'red' ? 'flash-red' : (flash === 'green' ? 'flash-green' : '')}`}>
                {/* The ARREST and ROSC sheets sit at the top level, so they open from the arrest bar too,
                    even with the Rhythm & resus section folded. */}
                {showArrestMenu && (
                    <div className="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center p-2" data-testid="arrest-sheet">
                        <div ref={arrestMenuRef} role="dialog" aria-modal="true" aria-label="Choose an arrest rhythm" className="bg-slate-800 border border-red-700 rounded-lg shadow-2xl w-full max-w-sm sm:max-w-lg max-h-[92vh] overflow-y-auto flex flex-col p-2 gap-1">
                            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-700">
                                <span className="text-xs text-red-300 uppercase tracking-wider font-bold">Arrest: pick the rhythm</span>
                                <button type="button" onClick={() => setShowArrestMenu(false)} className="min-h-[44px] px-3 text-slate-300 hover:text-white text-sm">Cancel</button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                            {ARREST_RHYTHMS.map(r => (
                                <button key={r} type="button" data-rhythm={r} onClick={() => { triggerArrest(r); setShowArrestMenu(false); }} className="text-left px-3 min-h-[48px] text-base font-bold text-red-200 bg-red-950/40 border border-red-800/60 hover:bg-red-900 hover:text-white rounded">{RG.labelFor(r)}</button>
                            ))}
                            </div>
                        </div>
                    </div>
                )}
                {showROSCMenu && (
                    <div className="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center p-2" data-testid="rosc-sheet">
                        <div ref={roscMenuRef} role="dialog" aria-modal="true" aria-label="Choose a ROSC rhythm" className="bg-slate-800 border border-emerald-700 rounded-lg shadow-2xl w-full max-w-sm sm:max-w-lg max-h-[92vh] overflow-y-auto flex flex-col p-2 gap-1">
                            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-700">
                                <span className="text-xs text-emerald-300 uppercase tracking-wider font-bold">Pick the post-ROSC rhythm</span>
                                <button type="button" onClick={() => setShowROSCMenu(false)} className="min-h-[44px] px-3 text-slate-300 hover:text-white text-sm">Cancel</button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                            {ROSC_RHYTHMS.map(r => (
                                <button key={r} type="button" data-rhythm={r} onClick={() => { triggerROSC(r); setShowROSCMenu(false); if (cprInProgress && sim.toggleCPR) sim.toggleCPR(false, 'ROSC chosen by the facilitator'); }} className="text-left px-3 min-h-[48px] text-base font-bold text-emerald-200 bg-emerald-950/40 border border-emerald-800/60 hover:bg-emerald-900 hover:text-white rounded">{RG.labelFor(r)}</button>
                            ))}
                            </div>
                        </div>
                    </div>
                )}
                <div data-testid="controller-toast" className={`fixed bottom-3 max-md:w-[92vw] md:max-w-2xl left-1/2 -translate-x-1/2 z-50 pointer-events-none bg-slate-800 border-l-4 rounded shadow-2xl px-6 py-3 transition-all duration-300 ${showToast ? 'translate-y-0 opacity-100' : 'translate-y-10 opacity-0'} ${notification?.type === 'danger' ? 'border-red-500' : notification?.type === 'success' ? 'border-emerald-500' : notification?.type === 'warning' ? 'border-amber-500' : 'border-sky-500'}`}>
                    <div className="flex items-center gap-3">
                        <Lucide icon={notification?.type === 'danger' || notification?.type === 'warning' ? 'alert-triangle' : notification?.type === 'success' ? 'check-circle' : 'info'} className={`w-5 h-5 ${notification?.type === 'danger' ? 'text-red-500' : notification?.type === 'warning' ? 'text-amber-500' : notification?.type === 'success' ? 'text-emerald-500' : 'text-sky-500'}`} />
                        <span className="font-bold text-white">{notification?.msg}</span>
                    </div>
                </div>


                {/* B3 RHYTHM CONVERSION TOAST — ASSESSOR ONLY.
                    Driven by state.rhythmEvent, which is deliberately NOT part of the Firebase sync
                    payload (unlike `notification`, which IS synced and IS rendered on the student
                    monitor). Nothing about a conversion can therefore reach the team's screen. */}
                {rhythmEvent && (
                    <div role="status" data-testid="rhythm-toast" className={`fixed bottom-20 max-md:w-[92vw] md:max-w-2xl left-1/2 -translate-x-1/2 z-50 pointer-events-none rounded shadow-2xl px-6 py-3 border-l-4 animate-fadeIn ${rhythmEvent.converted ? 'bg-slate-800 border-amber-400' : 'bg-slate-800/90 border-slate-500'}`}>
                        <div className="flex items-center gap-3">
                            <Lucide icon="activity" className={`w-5 h-5 ${rhythmEvent.converted ? 'text-amber-400' : 'text-slate-400'}`} />
                            <div>
                                <div className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">{rhythmEvent.converted ? 'Rhythm converted' : 'Rhythm unchanged'}</div>
                                <div className="font-bold text-white text-sm">
                                    {RG.labelFor(rhythmEvent.from)} <span className="text-slate-400">&rarr;</span> {RG.labelFor(rhythmEvent.to)}
                                </div>
                                <div className="text-[10px] text-amber-300/80">{rhythmEvent.detail || rhythmEvent.cause}</div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ===================== PHONE STICKY BAR =====================
                    Once the obs have scrolled away (the defib, the drug tiles, the log), this slim bar keeps
                    the rhythm, the clock, HR / BP / SpO2 and START/PAUSE in reach. Phones only: below md, or
                    any screen under 500 px high (a phone on its side). It sits under the windows (z-50) and
                    clears the notch and the rounded corners (safe-area insets). The numbers are the tiles'
                    own, and only for what is attached. The button's accessible name is longer than the
                    block's ("Pause the scenario"), so "PAUSE" still names one button only. */}
                {obsOffScreen && phoneBarScreen && (
                    <div data-testid="phone-sticky-bar" role="region" aria-label="Patient at a glance"
                         className="fixed top-0 inset-x-0 z-40 md:hidden [@media(max-height:500px)]:block bg-slate-950 border-b border-slate-600 shadow-lg shadow-black/60"
                         style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingLeft: 'max(0.5rem, env(safe-area-inset-left, 0px))', paddingRight: 'max(0.5rem, env(safe-area-inset-right, 0px))' }}>
                        <div className="flex items-center gap-2 h-11">
                            <div className="min-w-0 flex-1 leading-tight">
                                <div data-testid="phone-sticky-rhythm" className={`text-xs font-bold truncate ${RG.isPulseless(state.rhythm) ? 'text-red-300' : 'text-white'}`}>{RG.labelFor(state.rhythm)}</div>
                                <div data-testid="phone-sticky-obs" className="text-[11px] font-mono truncate text-slate-400">
                                    {stickyObs.length
                                        ? stickyObs.map(([k, v]) => <span key={k} className="mr-2">{k} <b className="text-white">{v}</b></span>)
                                        : <span className="text-amber-400 font-sans font-bold">{sensors.any ? 'HR, BP, SpO2 not on monitor' : 'none on monitor'}</span>}
                                </div>
                            </div>
                            <div className="flex-none font-mono text-lg font-bold text-white">{formatTime(clockSeconds)}</div>
                            {!isRunning
                                ? <Button variant="success" onClick={start} ariaLabel="Start the scenario" className={`tap44 relative flex-none h-9 px-3 font-bold text-sm ${notStarted ? 'ring-2 ring-amber-400' : ''}`}><Lucide icon="play" className="w-4 h-4"/> START</Button>
                                : <Button variant="warning" onClick={pause} ariaLabel="Pause the scenario" className="tap44 relative flex-none h-9 px-3 font-bold text-sm !bg-amber-400 hover:!bg-amber-300 !text-black"><Lucide icon="pause" className="w-4 h-4"/> PAUSE</Button>}
                        </div>
                    </div>
                )}

                {/* ===================== PHONE OBS (below md only) =====================
                    On a phone the obs come FIRST: every vital as a compact tile (tap to change),
                    with the clock, the current rhythm and START/PAUSE beside them, so the whole
                    patient can be driven from one screen without scrolling. The page scrolls as one
                    below this (no fixed toolbar eating the screen). */}
                <div ref={phoneObsRef} className="md:hidden mb-2">
                    <div className="flex items-center gap-2 mb-1">
                        <div className="min-w-0 flex-1">
                            <div className="text-[9px] uppercase tracking-widest text-slate-400 font-bold leading-none whitespace-nowrap">Obs &middot; {sensors.any ? 'tap to change' : <span className="text-amber-400" data-testid="phone-none-on-monitor">none on monitor</span>}</div>
                            <div className={`text-xs font-bold truncate ${RG.isPulseless(state.rhythm) ? 'text-red-300' : 'text-white'}`}>{RG.labelFor(state.rhythm)}</div>
                        </div>
                        <div className="font-mono text-xl font-bold text-white">{formatTime(clockSeconds)}</div>
                        {!isRunning
                            ? <Button variant="success" onClick={start} className={`h-9 px-3 font-bold text-sm ${notStarted ? 'ring-2 ring-amber-400' : ''}`}><Lucide icon="play" className="w-4 h-4"/> START</Button>
                            : <Button variant="warning" onClick={pause} className="h-9 px-3 font-bold text-sm !bg-amber-400 hover:!bg-amber-300 !text-black"><Lucide icon="pause" className="w-4 h-4"/> PAUSE</Button>}
                    </div>
                    {/* Not started: the amber ring on START and the amber toolbar say so (no extra banner on a phone). */}
                    {setUpButton('mb-1 w-full justify-center')}
                    {/* With nothing attached, the one line above says so instead of "not on monitor" on every tile. */}
                    <div className={`grid grid-cols-3 min-[400px]:grid-cols-4 gap-1 ${sensors.any ? '' : '[&_[data-off-monitor]]:hidden'}`}>
                        {renderVitalTiles()}
                    </div>
                </div>

                {/* Wraps instead of overflowing: at ~375px this was one non-scrolling row and Back/Finish/
                    START plus every tool button sat off-screen, i.e. unreachable on a phone. */}
                {/* Before the first START the toolbar turns amber (no extra height), so set-up is never
                    mistaken for a running scenario. */}
                <div data-testid="controller-toolbar" data-setup={notStarted ? 'true' : undefined} className={`flex flex-wrap justify-between items-center gap-y-2 p-2 rounded mb-2 border ${notStarted ? 'bg-amber-950/70 border-amber-500 ring-2 ring-amber-400/70' : 'bg-slate-800 border-slate-700'}`}>
                    <div className="flex flex-wrap gap-2 items-center relative z-20">
                        <Button variant="secondary" ariaLabel="Back" onClick={onBack} className="tap44 relative h-8 !px-2 whitespace-nowrap"><Lucide icon="arrow-left"/><span className="max-xl:hidden ml-1">Back</span></Button>
                        {/* Neutral, not red (red is the patient's colour); opens the End sheet. */}
                        <Button variant="secondary" onClick={confirmFinish} data-testid="end-menu" ariaLabel="Finish" title="End the simulation (debrief, or feedback on the monitor)"
                                aria-haspopup="dialog" className="tap44 relative h-8 px-2 font-bold whitespace-nowrap border border-slate-500"><Lucide icon="square"/> Finish<Lucide icon="chevron-down" className="w-3 h-3 ml-0.5"/></Button>
                        {hasMarkSheet && <Button variant="outline" onClick={() => setShowMarkSheet(true)} className="h-8 px-2 whitespace-nowrap text-fuchsia-300 border-fuchsia-600/60"><Lucide icon="clipboard-check"/> Mark sheet</Button>}
                        {hasNotes && <Button variant="outline" onClick={() => setShowNotes(true)} data-testid="open-patient-notes" ariaLabel="Patient notes" title="The ambulance record, triage note, EPR summary and the sim details" className="h-8 px-2 whitespace-nowrap text-sky-200 border-sky-600/60"><Lucide icon="file-text"/><span className="ml-1">Notes</span></Button>}
                        {/* Timed prompts and system issues (data/screens/runaids.js). */}
                        {window.RunAids && <window.RunAids.ToolbarTools sim={sim} addLogEntry={addLogEntry} />}
                        {/* START/PAUSE lives beside the phone obs on small screens. */}
                        {!isRunning ? ( <Button variant="success" onClick={start} className={`tap44 relative h-8 px-4 font-bold max-md:hidden ${notStarted ? 'ring-2 ring-amber-400' : ''}`}><Lucide icon="play"/> START</Button> ) : ( <Button variant="warning" onClick={pause} className="tap44 relative h-8 px-4 max-md:hidden !bg-amber-400 hover:!bg-amber-300 !text-black font-bold"><Lucide icon="pause"/> PAUSE</Button> )}
                        {notStarted && <NotStartedBadge className="max-md:hidden" />}
                        {/* UNDO sits at the end of this row for 8 seconds after a tile press: never over a control. */}
                        {undoable && (
                            <button type="button" onClick={undoLast} data-testid="undo-last" title={`Take back ${undoable.label} (count and drug effect)`}
                                    className="h-8 max-w-[16rem] px-3 rounded bg-slate-100 text-slate-900 font-bold text-xs border-2 border-white shadow-lg flex items-center gap-1.5 active:scale-95 animate-fadeIn">
                                <Lucide icon="rotate-ccw" className="w-4 h-4 flex-none"/><span className="truncate">Undo {String(undoable.label).replace(/\s*\(.*\)\s*$/, '')}</span>
                            </button>
                        )}
                        {setUpButton('max-md:hidden')}
                        {showSetup && PS && PS.PatientSetup && <PS.PatientSetup sim={sim} addLogEntry={addLogEntry} onClose={() => setShowSetup(false)} />}
                        {defibAsk && (
                            <Modal label="Show the defib on the only screen?" onClose={() => setDefibAsk(null)} fixed>
                                <div className="bg-slate-800 border border-amber-500 rounded-lg p-5 max-w-md w-full space-y-3" data-testid="defib-ask">
                                    <h3 className="font-bold text-white text-lg">Show the defib on the team's only screen?</h3>
                                    <p className="text-sm text-slate-300">The patient screen will show the defib <b>in front of the monitor</b>. It starts switched off, so the team turns it on. They can go back to the monitor with the <b>Monitor</b> button at the top left of that screen.</p>
                                    <div className="flex flex-wrap gap-2 justify-end">
                                        <Button variant="secondary" onClick={() => setDefibAsk(null)}>Cancel</Button>
                                        <Button variant="warning" data-testid="defib-ask-go" onClick={() => { const go = defibAsk; setDefibAsk(null); go(); }}><Lucide icon="zap" className="w-4 h-4"/> Show the defib</Button>
                                    </div>
                                </div>
                            </Modal>
                        )}
                        {!isRunning && !notStarted && !state.isFinished && (
                            <span data-testid="paused-badge" role="status" className="max-md:hidden h-8 px-2 flex items-center rounded border border-slate-500 bg-slate-900 text-slate-200 text-[11px] font-bold uppercase tracking-wider">{restoredPaused ? 'Paused after reload · press START to carry on' : 'Paused'}</span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {/* ONE connection badge: is the live session syncing, and which screens
                            (room monitor, defib tablet) are linked to it right now. Presence comes
                            from Firebase onDisconnect() plus a 10 s heartbeat (engine). */}
                        {(() => {
                            // A defib or ventilator loaded inside a patient screen reports itself as well
                            // (role monitor-defib / monitor-vent); count the screens, not the pages.
                            const screens = remoteClients.filter(c => !/^monitor-/.test(String(c.role || '')));
                            const n = screens.length;
                            const shows = Array.from(new Set(screens.map(c => c.display || 'patient monitor')));
                            const linked = n === 0 ? 'no screens linked' : (n === 1 ? shows[0] : `${n} screens linked`);
                            // The same-device link (data/local-link.js): say so, as other devices are not linked.
                            const onDevice = !!(window.SimLink && window.SimLink.isDevice());
                            const label = syncProblem ? 'Sync error' : (syncStatus.state === 'connected' ? `${onDevice ? 'This device' : 'Live'} \u00b7 ${linked}` : 'Syncing');
                            // A phone gets the short form ("No screens", "2 screens") so the toolbar is two rows, not three.
                            const shortLabel = syncProblem || syncStatus.state !== 'connected' ? label : (n === 0 ? 'No screens' : (n === 1 ? shows[0] : `${n} screens`));
                            const tip = [
                                syncStatus.message || (syncStatus.state === 'connected' ? (onDevice ? 'Linked on this device only (no internet): screens in this browser on this device.' : 'Live session sync is active.') : 'Connecting to the live session.'),
                                n === 0
                                    ? 'No patient screen is linked. Use Screens to open one here, or scan its QR code on a tablet.'
                                    : screens.map(c => `${c.display || 'patient monitor'} (last seen ${Math.max(0, Math.round((Date.now() - Number(c.ts)) / 1000))}s ago)`).join('\n')
                            ].join('\n');
                            const tone = syncProblem ? 'border-red-500 bg-red-950/60 text-red-300'
                                : syncStatus.state !== 'connected' ? 'border-amber-600 bg-amber-950/40 text-amber-300'
                                : n === 0 ? 'border-emerald-800 bg-emerald-950/30 text-emerald-300'
                                : 'border-sky-700 bg-sky-950/40 text-sky-300';
                            return (
                                <>
                                <div role={syncProblem ? 'alert' : 'status'} title={tip} data-testid="connection-badge" className={`max-md:hidden h-8 px-2 flex items-center gap-1 rounded border text-[10px] uppercase font-bold whitespace-nowrap ${tone}`}>
                                    <Lucide icon={syncProblem ? 'wifi-off' : (n === 0 ? 'wifi' : (shows.includes('defib') ? 'zap' : 'monitor'))} className="w-3 h-3" />
                                    <span>{label}</span>
                                </div>
                                {/* A phone has ONE screens button (Jake, 15 Nov 2026): it says what is linked and opens Screens. */}
                                <button type="button" onClick={() => setShowJoin(true)} title={tip} data-testid="connection-badge-phone"
                                        aria-label={`Screens: ${shortLabel}. Add patient screens and choose what each one shows`}
                                        className={`md:hidden h-8 px-2 flex items-center gap-1 rounded border text-[10px] uppercase font-bold whitespace-nowrap ${tone}`}>
                                    <Lucide icon={syncProblem ? 'wifi-off' : (n === 0 ? 'wifi' : (shows.includes('defib') ? 'zap' : 'monitor'))} className="w-3 h-3" />
                                    <span>{shortLabel}</span><Lucide icon="chevron-right" className="w-3 h-3" />
                                </button>
                                </>
                            );
                        })()}
                        {/* Safety flags: a running count of genuine SEQUENCE DEVIATIONS (actions
                            performed before their usual prerequisites were in place). Arrests and
                            shocks are flagged for significance, not counted here, so the chip agrees
                            with the deviations list it opens. Facilitator-only; none in Quick Sim. */}
                        {/* Muted alarms stay visible as one red button, so they are never silently off. */}
                        {isMuted && (
                            <Button ariaLabel="Unmute alarms" variant="danger" onClick={() => sim.dispatch({type: 'SET_MUTED', payload: false})} className="h-8 px-2 text-[10px] uppercase font-bold">
                                <Lucide icon="volume-x" className="w-4 h-4 mr-1"/> Muted
                            </Button>
                        )}
                        {/* Patient-screen volume (monitor, defib, ventilator and the patient's voice). */}
                        {/* Below 1280 px it lives in the Tools menu instead, so the toolbar does not wrap and push
                            the HR, ARREST and CPR controls down on a 1024 px laptop or a phone. */}
                        <div className="max-xl:hidden">
                            <Button ariaLabel={`Patient screen volume ${Math.round(volumePct)}%`} variant="outline" onClick={() => setShowVolume(o => !o)}
                                    className={`h-8 px-2 text-xs font-bold ${volumePct === 0 ? 'text-red-400 border-red-500/60' : 'text-slate-200 border-slate-500/60'}`}>
                                <Lucide icon={volumePct === 0 ? 'volume-x' : 'volume-2'} className="w-4 h-4 md:mr-1"/><span className="max-md:hidden">{Math.round(volumePct)}%</span>
                            </Button>
                        </div>
                            {showVolume && (
                                <div data-testid="volume-panel" className="fixed right-4 top-16 z-50 w-72 max-w-[calc(100vw-2rem)] bg-slate-900 border border-slate-600 rounded shadow-2xl p-3 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <label htmlFor="volumeSlider" className="text-xs font-bold text-slate-300 uppercase">Patient screen volume</label>
                                        <span className="font-mono text-sm text-white">{Math.round(volumePct)}%</span>
                                    </div>
                                    <input id="volumeSlider" type="range" min="0" max="150" step="10" value={Math.round(volumePct)}
                                           onChange={(e) => setVolume(Number(e.target.value) / 100)} className="w-full accent-sky-500"/>
                                    <div className="flex justify-between text-[10px] text-slate-400"><span>Off</span><span>Normal (100%)</span><span>Max</span></div>
                                    <div className="flex gap-2">
                                        <Button onClick={() => setVolume(volumePct === 0 ? (lastVolumeRef.current || 1) : 0)} variant={volumePct === 0 ? 'danger' : 'secondary'} className="h-9 flex-1 text-xs">{volumePct === 0 ? 'Unmute' : 'Mute all'}</Button>
                                        <Button onClick={() => sim.dispatch({ type: 'TRIGGER_SOUND', payload: 'VolumeTest' })} variant="secondary" className="h-9 flex-1 text-xs">Test sound</Button>
                                    </div>
                                    <p className="text-[10px] text-slate-400">Sets the monitor, defib, ventilator and patient voice on every patient screen. Above 100% the quieter sounds (pulse beep, voice) get louder; the alarms are already near the most a device can play.</p>
                                    <Button onClick={() => setShowVolume(false)} variant="outline" className="h-8 w-full text-xs">Done</Button>
                                </div>
                            )}
                        {/* On a phone Simple/Full lives in the Tools menu (Jake, 15 Nov 2026). */}
                        <ViewModeToggle className="max-md:hidden" />
                        {window.ScreenDeviceWarning && <window.ScreenDeviceWarning state={state} onOpen={() => setShowJoin(true)} />}
                        <Button ariaLabel="Screens: add patient screens and choose what each one shows" variant="outline" onClick={() => setShowJoin(true)}
                                className="max-md:hidden h-8 px-2 text-sky-300 border-sky-500/50 text-xs font-bold">
                            <Lucide icon="monitor" className="w-4 h-4 md:mr-1"/><span className="max-md:hidden">Screens</span>
                        </Button>
                        <MenuButton label={<span className="max-md:hidden">Tools</span>} icon="settings" ariaLabel="Tools: drug calculator, timer alerts, log, sound and shortcuts"
                            items={[
                                !panel.isWide && { label: simple ? 'View: Simple (switch to Full)' : 'View: Full (switch to Simple)', icon: 'sliders', onClick: () => setViewMode(simple ? 'full' : 'simple') },
                                { label: 'Drug calculator', icon: 'pill', hint: 'D', onClick: () => setShowDrugCalc(true) },
                                { label: 'Timer alerts', icon: 'bell', hint: 'T', onClick: () => setShowTimerModal(true) },
                                { label: showWetflag && shownWf ? 'Hide WETFLAG on monitor' : 'Show WETFLAG on monitor', icon: 'baby', hint: 'W', onClick: toggleWetflag },
                                { label: 'WETFLAG: choose age and weight', icon: 'baby', onClick: () => setShowWetflagModal(true) },
                                { label: 'Full simulation log', icon: 'list', onClick: () => setShowLogModal(true) },
                                { label: `Sound plays on: ${audioOutput === 'both' ? 'both' : (audioOutput === 'controller' ? 'this controller' : 'room monitor')}`, icon: 'volume-2', hint: 'change', onClick: cycleAudioOutput },
                                { label: `Patient screen volume: ${Math.round(volumePct)}%`, icon: 'volume-2', onClick: () => setShowVolume(true) },
                                { label: isMuted ? 'Unmute alarms' : 'Mute alarms', icon: isMuted ? 'volume-2' : 'volume-x', onClick: () => sim.dispatch({type: 'SET_MUTED', payload: !isMuted}) },
                                { label: 'Keyboard shortcuts', icon: 'info', hint: '?', onClick: () => setShowKeyHelp(true) }
                            ]} />
                        {/* Before START a narrower laptop shows "Not started" in place of a 00:00 clock,
                            so the toolbar stays on one row. */}
                        <div className={`font-mono text-2xl font-bold text-white ml-2 max-md:hidden ${notStarted ? 'max-xl:hidden' : ''}`}>{formatTime(clockSeconds)}</div>
                        {/* Last in the row, so the buttons before it never move when the first flag appears. */}
                        {!quickSim && deviationEntries.length > 0 && (
                            <Button ariaLabel={`Review ${deviationEntries.length} sequence deviations`} variant="outline" onClick={() => setShowFlagsModal(true)} className="h-8 px-2 text-amber-400 border-amber-500/60 bg-amber-950/30 text-[10px] uppercase font-bold">
                                <Lucide icon="flag" className="w-3 h-3 mr-1"/> Safety flags ({deviationEntries.length})
                            </Button>
                        )}
                    </div>
                </div>

                {/* THE PATIENT AT A GLANCE (data/screens/patientstatus.js): what is happening now, the obs out of
                    range, a stick figure of everything attached, and the ventilator chooser. */}
                {window.PatientStatus && <window.PatientStatus.PatientStatusPanel sim={sim} addLogEntry={addLogEntry} showScenario={!quickSim} onOpenDefib={openDefib}
                    extra={window.PatientScreenSwitch ? <window.PatientScreenSwitch sim={sim} addLogEntry={addLogEntry} onOpenScreens={() => setShowJoin(true)} /> : null} />}

                {/* This row was a fixed 12-column grid (md:col-span-5 lg:col-span-4
                    + md:col-span-7 lg:col-span-8). It is now a flex row so the left monitor/obs panel
                    can carry a dragged pixel width, with the right pane taking the remainder. Below
                    md it stacks exactly as before (flex-col, full width), so the verified 375 px
                    layout is untouched. */}
                <div ref={panel.rowRef} className="flex-1 flex flex-col md:flex-row gap-2 overflow-hidden min-h-0 max-md:flex-none max-md:overflow-visible [@media(max-height:500px)]:flex-none [@media(max-height:500px)]:overflow-visible">
                    <div style={rightFolded ? undefined : panel.panelStyle} className={`w-full ${rightFolded ? 'md:flex-1 md:min-w-0' : 'md:w-[34%] md:max-w-[72%]'} flex flex-col ${shortScreen ? 'gap-1' : 'gap-2'} md:overflow-y-auto md:h-full md:pr-1 [@media(max-height:500px)]:overflow-visible [@media(max-height:500px)]:h-auto`}>
                         {/* ---- OBS AT THE TOP of the column on desktop/tablet (Jake's request), so the obs you
                              change are the first thing in it; the monitor strip stays lower down. Being its own block adds a gap,
                              so a short screen tightens the column's gaps to keep ARREST on screen (start-rule.spec). ---- */}
                         <div ref={tabletObsRef} className={`hidden md:block flex-none bg-black border border-slate-800 rounded overflow-hidden ${devFirst ? 'order-[-3]' : ''}`} data-testid="obs-top">
                             {/* Desktop/tablet tiles. On a phone the same tiles render compactly at the
                                 very top of the page instead (see PHONE OBS below). */}
                             <div className={`hidden md:grid ${compactTiles ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 bg-black`}>
                                 {coreTiles(compactTiles)}
                             </div>
                             <div className="hidden md:block bg-black px-1 pb-1">
                                 <Section id="moreObs" title="More obs" summary={`GCS ${vitals.gcs} \u00b7 Glucose ${Number.isFinite(vitals.bm) ? vitals.bm.toFixed(1) : '--'}`} defaultOpen={!shortScreen} className="border-slate-800 bg-black"
                                     right={null}>
                                     <div className="grid grid-cols-2 gap-1">{moreTiles()}</div>
                                 </Section>
                             </div>
                         </div>

                        {/* ---- PATIENT CONDITION: AUTO/MANUAL deterioration and Trend Better/Worse, straight under
                             the obs (Jake's request), in ONE place only. On a short laptop screen (under 900 px
                             high) there is no room for its own row without pushing ARREST off the screen, so
                             the same three buttons sit on the More obs row instead and this row is hidden
                             (the scenario's rate is on the Auto button's tooltip). Phones have no More obs row,
                             so they keep this row. Hidden in Quick Sim (no scenario, so no declared
                             deterioration; its own pane has the Trend buttons). ---- */}
                        {!quickSim && conditionSection()}
                        {quickSim && rightFolded && !pulseless && <div className={`flex-none ${devFirst ? 'order-[-3]' : ''}`}>{trendOnlyButtons}</div>}


                         {/* The scenario brief card is replaced in Quick Sim by a one-line factual
                             patient strip. No brief, no diagnosis, no human-factors challenge — none
                             of those exist without a scenario. */}
                         {quickSim ? (
                         <div className="flex-none bg-slate-800 rounded border-l-4 border-sky-500 shadow-md" data-testid="quicksim-patient">
                         {/* The whole line is a button: tap it to show the full name, the patient line,
                             the WETFLAG values for a child and the ventilator sim's description. */}
                         <button type="button" onClick={() => setQuickInfoOpen(v => !v)} aria-expanded={quickInfoOpen} data-testid="quicksim-toggle"
                                 title={quickInfoOpen ? 'Hide the patient details' : 'Show the full patient details'}
                                 className={`w-full text-left flex items-center justify-between gap-2 rounded hover:bg-slate-700/40 ${shortScreen ? 'px-2 py-1' : 'p-2'}`}>
                            {/* One line on a laptop, so the investigations fit above Rhythm & resus */}
                            <div className={`min-w-0 ${shortScreen && !quickInfoOpen ? 'flex items-baseline gap-2' : ''}`}>
                                <div className="text-[9px] font-bold text-sky-400 uppercase tracking-widest flex items-center gap-1 flex-none"><Lucide icon="sliders" className="w-3 h-3"/> {rawScenario && rawScenario.ventSim ? `Ventilator Sim — ${rawScenario.ventSim.name}` : 'Quick Sim — no scenario'}</div>
                                <div className={`text-sm text-white font-bold ${quickInfoOpen ? 'break-words' : 'truncate'}`}>{scenario.patientName} ({window.shortAge(scenario.patientAge)} {scenario.sex}{scenario.wetflag?.weight ? `, ${scenario.wetflag.weight} kg` : ''})</div>
                            </div>
                            <span className="flex-none flex items-center gap-1">
                                {isPaeds && <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-950/60 border border-purple-600 text-purple-300 uppercase font-bold tracking-wider">paeds · wetflag</span>}
                                <Lucide icon={quickInfoOpen ? 'chevron-up' : 'chevron-down'} className="w-4 h-4 text-slate-400"/>
                            </span>
                         </button>
                         {quickInfoOpen && (
                            <div className="px-2 pb-2 text-xs text-slate-300 space-y-2" data-testid="quicksim-details">
                                <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                                    <span className="text-slate-400">Name</span><span className="text-white break-words">{scenario.patientName}</span>
                                    <span className="text-slate-400">Age</span><span className="text-white">{window.formatAge ? window.formatAge(scenario.patientAge) : window.shortAge(scenario.patientAge)}</span>
                                    <span className="text-slate-400">Sex</span><span className="text-white">{scenario.sex}</span>
                                    <span className="text-slate-400">Weight</span><span className="text-white">{(scenario.wetflag?.weight || scenario.weight) ? `${scenario.wetflag?.weight || scenario.weight} kg` : 'Not set (adult)'}</span>
                                </div>
                                {rawScenario && rawScenario.ventSim && rawScenario.ventSim.description && <p>{rawScenario.ventSim.description}</p>}
                                {scenario.profile && <p>{scenario.profile}</p>}
                                {isPaeds && scenario.wetflag && (
                                    <div className="rounded border border-purple-700/60 bg-purple-950/30 p-2">
                                        <div className="text-[10px] font-bold text-purple-300 uppercase tracking-wider mb-1">WETFLAG ({scenario.wetflag.weight} kg)</div>
                                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                                            <span>Energy <b className="text-white">{scenario.wetflag.energy} J</b></span>
                                            <span>Tube <b className="text-white">{scenario.wetflag.tube || '--'}</b></span>
                                            <span>Fluids <b className="text-white">{scenario.wetflag.fluids} ml</b></span>
                                            <span>Lorazepam <b className="text-white">{scenario.wetflag.lorazepam} mg</b></span>
                                            <span>Adrenaline <b className="text-white">{scenario.wetflag.adrenaline} mcg</b></span>
                                            <span>Glucose <b className="text-white">{scenario.wetflag.glucose} ml</b></span>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                                            <span>{showWetflag ? 'Shown on the patient monitor.' : 'Not shown on the patient monitor.'}</span>
                                            <button type="button" onClick={() => sim.dispatch({type: 'SET_WETFLAG_VISIBILITY', payload: !showWetflag})} data-testid="quicksim-wetflag-toggle"
                                                    className="px-2 py-0.5 rounded border border-purple-600 text-purple-300 uppercase font-bold">{showWetflag ? 'Hide' : 'Show'}</button>
                                        </div>
                                    </div>
                                )}
                            </div>
                         )}
                         </div>
                         ) : null}
                         {/* A library or course scenario: who the patient is, the story and the whole brief
                             are in the "Patient now" strip above and its "Full scenario" window, so the obs and
                             the resus controls start higher up here. */}

                        {/* ============ WAVE 7 / ITEM 4: ATTACH EACH PIECE OF MONITORING INDIVIDUALLY ============
                            "I also want to be able to put on each bit of monitoring individually
                            (e.g. ECG monitoring, sats probe, BP cuff, a line, check glucose etc)."

                            Each chip toggles ONE sensor through the ordinary applyIntervention path, so
                            it is logged, appears in the debrief timeline, syncs to the student monitor
                            inside activeInterventions and obeys the existing permissive rules.
                            Nothing here is ever a prerequisite for anything.

                            WAVE 8 / FINDING 3: every chip is a TWO-WAY TOGGLE (sim.toggleSensor), so
                            pressing an attached sensor detaches it instead of doing nothing, and the
                            chip says which a press will do. Both this route and the PROCEDURES cards
                            resolve through getSensors() over one set, so they cannot disagree.

                            WAVE 8 / FINDING 4: the fast path attaches the STANDARD four and is named
                            for exactly that. It never claimed the arterial line, capnography or IV
                            access and it still does not attach them — but it no longer says "all".
                            "All on" appears only when literally everything is on. Full invasive
                            monitoring is its own clearly-labelled button. */}
                        <Section id="monitoring" title="Monitoring & access" summary={monitoringSummary} defaultOpen={false} remember={!quickSim}
                            right={!sensors.standard && (
                                <Button onClick={attachStandard} variant="primary" className="tap44 relative h-6 px-2 text-[10px] uppercase font-bold flex-none" ariaLabel="Attach standard monitoring"
                                        title="Attach the standard four: ECG electrodes, SpO2 probe, NIBP cuff and temperature probe.">Attach</Button>
                            )}>
                            <div className="flex items-center justify-between mb-1 gap-2">
                                <span className="text-[10px] text-slate-400 cursor-help" title={'\u25cf attached: click to remove (its trace and number go blank on the team\'s monitor). \u25cb not attached: click to attach. POC checks show the value at the moment taken; click again to resample.'}>
                                    <Lucide icon="info" className="w-3 h-3 inline mr-1"/>How the chips work
                                </span>
                                <div className="flex flex-wrap justify-end gap-1">
                                    <Button onClick={attachStandard} variant={sensors.all ? 'secondary' : (sensors.standard ? 'secondary' : 'primary')}
                                            title={sensors.standard
                                                ? 'ECG, SpO2, NIBP and temperature are all attached. Capnography, the arterial line and IV access are separate deliberate acts.'
                                                : 'Attach the standard four: ECG electrodes, SpO2 probe, NIBP cuff and temperature probe. Capnography, art line and IV access are NOT included.'}
                                            className="h-6 px-2 text-[10px] uppercase font-bold">
                                        {sensors.all ? 'All on' : (sensors.standard ? 'Standard on' : 'Attach standard')}
                                    </Button>
                                    {!simple && <Button onClick={attachInvasive} variant={sensors.etco2 && sensors.art && sensors.iv ? 'secondary' : 'outline'}
                                            title="Deliberate, invasive additions: IV/IO access, an arterial line and capnography. Kept OUT of the standard fast path on purpose."
                                            className="h-6 px-2 text-[10px] uppercase font-bold">
                                        {sensors.etco2 && sensors.art && sensors.iv ? 'Invasive on' : '+ Invasive'}
                                    </Button>}
                                    {/* One press takes every monitor off (IV access stays: it is a
                                        route, not a monitor). Every removed trace goes blank on the
                                        team's screen at once, and each removal is logged. */}
                                    {anyMonitorOn && (
                                        <Button onClick={removeAllMonitoring} variant="outline"
                                                title="Detach every monitor (ECG, SpO2, NIBP, temperature, capnography, arterial line). IV access is left in place. Each removal is logged."
                                                className="h-6 px-2 text-[10px] uppercase font-bold text-rose-300 border-rose-700/70 hover:border-rose-400 hover:text-rose-200">
                                            Remove all
                                        </Button>
                                    )}
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {(window.SENSOR_DEFS || []).map(def => {
                                    const on = def.kind === 'poc' ? !!pocReadings[def.poc] : !!sensors[def.id];
                                    const reading = def.kind === 'poc' ? pocReadings[def.poc] : null;
                                    // A gas waiting on the analyser shows its countdown; a press shows it now.
                                    const waitLeft = def.kind === 'poc' && def.poc !== 'bm' ? gasLeft(def.poc.toUpperCase()) : null;
                                    const label = waitLeft
                                        ? `${def.label}: on monitor in ${waitLeft} \u2014 show now`
                                        : def.kind === 'poc' && reading
                                        ? `${def.label}: ${def.poc === 'vbg'
                                              ? `pH ${Number.isFinite(reading.value) ? reading.value.toFixed(2) : '--'} / K ${Number.isFinite(reading.value2) ? reading.value2.toFixed(1) : '--'}`
                                              : def.poc === 'cbg'
                                              ? `pH ${Number.isFinite(reading.value) ? reading.value.toFixed(2) : '--'} / pCO2 ${Number.isFinite(reading.value2) ? reading.value2.toFixed(1) : '--'}`
                                              : (Number.isFinite(reading.value) ? reading.value.toFixed(1) : '--')} @ ${reading.clock}`
                                        : def.label;
                                    // What a click will DO, spelled out, because a one-way chip is what
                                    // confused the live tester.
                                    const doesWhat = waitLeft
                                        ? 'the result is waiting on the analyser: click to SHOW it on the monitor now'
                                        : def.kind === 'poc'
                                        ? (reading ? 'click to REPEAT the check (fresh, newly timestamped sample)' : 'click to CHECK now (one-off, timestamped)') + (def.poc !== 'bm' ? '; the printout reaches the monitor after the gas delay (Investigations tab)' : '')
                                        : (on ? 'ATTACHED \u2014 click to DETACH' : 'not attached \u2014 click to ATTACH');
                                    return (
                                        <button key={def.id} onClick={() => toggleSensor(def.id)} data-testid={`sensor-${def.id}`}
                                            aria-pressed={def.kind === 'poc' ? undefined : on}
                                            title={`${def.label} \u2014 reveals ${def.reveals}. ${doesWhat}.`}
                                            className={`px-2 py-1 rounded border text-[10px] font-bold uppercase tracking-wide ${waitLeft ? 'bg-amber-950/50 border-amber-500 text-amber-200' : on
                                                ? (def.kind === 'poc' ? 'bg-purple-950/50 border-purple-500 text-purple-200' : 'bg-emerald-950/50 border-emerald-500 text-emerald-200 hover:bg-rose-950/60 hover:border-rose-500 hover:text-rose-200')
                                                : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700'}`}>
                                            {on && def.kind !== 'poc' ? '\u25cf ' : (def.kind === 'poc' ? '' : '\u25cb ')}{label}
                                        </button>
                                    );
                                })}
                            </div>
                        </Section>

                        <div className="flex-none bg-black border border-slate-800 rounded relative overflow-hidden">
                             <div className="relative">
                                 {/* WAVE 7 / BUG 2 — THE "LEAD II" LABEL.
                                     Wave 6 moved this button cluster from left-1 to left-20, but the
                                     user's next screenshot still showed "LEAD I|" with SHOW TIMER on
                                     top of it: an absolutely-positioned overlay inside the canvas box
                                     can always collide with a label inside the same box, and the
                                     resizable panel below makes the panel narrower still. The cluster
                                     is therefore OUT of the trace area entirely, in its own toolbar
                                     row above the strip. Nothing overlaps the label at any width. */}
                                 <div className="relative z-20 flex items-center gap-1 bg-slate-900/90 border-b border-slate-800 px-1 py-0.5">
                                     <button onClick={() => sim.dispatch({type: 'TOGGLE_MONITOR_TIMER'})} className={`tap44-down relative max-md:[@media(pointer:coarse)]:min-h-[44px] ${state.monitorTimer?.visible ? '' : 'max-md:hidden'} bg-slate-800 hover:bg-slate-700 border ${state.monitorTimer?.visible ? 'border-sky-500 text-sky-400' : 'border-slate-600 text-white'} px-2 py-0.5 text-[10px] rounded font-bold uppercase tracking-wider`}>
                                         <Lucide icon="clock" className="w-3 h-3 inline mr-1"/>{state.monitorTimer?.visible ? 'Hide Timer' : 'Show Timer'}
                                     </button>
                                     {state.monitorTimer?.visible && (
                                         <>
                                             <button onClick={() => sim.dispatch({type: state.monitorTimer?.active ? 'PAUSE_MONITOR_TIMER' : 'START_MONITOR_TIMER'})} className="tap44-down relative max-md:[@media(pointer:coarse)]:min-h-[44px] bg-slate-800 border border-slate-600 px-2 py-0.5 text-[10px] rounded text-white font-bold uppercase hover:bg-slate-700">
                                                 {state.monitorTimer?.active ? 'Pause' : 'Start'}
                                             </button>
                                             <button onClick={() => sim.dispatch({type: 'RESET_MONITOR_TIMER'})} className="tap44-down relative max-md:[@media(pointer:coarse)]:min-h-[44px] bg-slate-800 border border-slate-600 px-2 py-0.5 text-[10px] rounded text-white font-bold uppercase hover:bg-slate-700">
                                                 Reset
                                             </button>
                                         </>
                                     )}
                                     <button type="button" onClick={() => setPhoneTrace(v => !v)} aria-expanded={phoneTrace} data-testid="phone-trace-toggle"
                                             className="tap44-down relative max-md:[@media(pointer:coarse)]:min-h-[44px] md:hidden bg-slate-800 border border-slate-600 px-2 py-0.5 text-[10px] text-white rounded font-bold uppercase tracking-wider">
                                         <Lucide icon="activity" className="w-3 h-3 inline mr-1"/>{phoneTrace ? 'Hide trace' : 'Trace'}
                                     </button>
                                     <button onClick={()=>setShowRhythmModal(true)} className="tap44-down relative max-md:[@media(pointer:coarse)]:min-h-[44px] ml-auto bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2 py-0.5 text-[10px] text-white rounded font-bold uppercase tracking-wider">Change Rhythm</button>
                                 </div>
                                 {/* The strip height is the facilitator's dragged value. ECGMonitor
                                     re-measures parentElement.clientWidth/clientHeight every frame and
                                     resets its per-lane sweep cursors on a size change, so the canvas
                                     keeps drawing correctly DURING the drag with no blank strip, no
                                     stretching and no lost animation. */}
                                 {/* Sensor gating: the strip shows EXACTLY what the team's monitor shows.
                                     A removed sensor's lane goes blank at once and says why ("leads off",
                                     "no probe"); with nothing attached the strip is blank and offers the
                                     one-press attach. (It used to show a full preview behind a "No
                                     Monitoring" veil, and Quick Sim forced every trace on, so removing a
                                     sensor changed nothing on the facilitator's screen.) */}
                                 <div className={`relative ${phoneTrace ? '' : 'max-md:hidden'}`} style={{ height: panel.prefs.stripHeight + 'px' }}>
                                 <ECGMonitor noise={state.noise} rhythmType={state.rhythm} hr={vitals.hr} rr={vitals.rr} spO2={vitals.spO2} etco2={vitals.etco2}
                                             isPaused={traceFrozen} showTraces={sensors.any}
                                             showEcg={sEcg} showPleth={sSpo2} showResp={sResp}
                                             reserveLanes={sensors.any ? ['ecg', 'pleth', 'resp'] : []}
                                             showEtco2={showEtco2} showArt={showArt} isCPR={cprInProgress}
                                             co2Pathology={capnoPattern} co2Severity={capnoSeverity} ventilating={capnoVentilating}
                                             className="h-full"/>
                                 {!sensors.any && (
                                     <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black z-10 p-2 text-center">
                                         <div className="text-slate-400 text-xs font-mono uppercase tracking-widest">No monitoring attached</div>
                                         <div className="text-[10px] text-slate-400">The team's monitor reads "No sensor detected".</div>
                                         <Button onClick={attachStandard} variant="primary" className="tap44 relative min-h-8 h-auto py-1 px-3 max-w-full text-[11px] uppercase font-bold leading-tight text-center"
                                                 title="Attach the standard four: ECG electrodes, SpO2 probe, NIBP cuff and temperature probe.">
                                             Attach standard monitoring
                                         </Button>
                                     </div>
                                 )}
                                 </div>
                             </div>

                             {/* Strip-height grip + an explicit RESET back to the default size. */}
                             <div className={`flex items-center gap-2 px-1 bg-black ${phoneTrace ? '' : 'max-md:hidden'}`}>
                                 <ResizeGrip axis="y" onPointerDown={panel.beginDrag('y')}
                                             onNudge={(d) => panel.nudge('y', d)} onReset={panel.reset}
                                             value={panel.prefs.stripHeight} min={PANEL_BOUNDS.minStrip} max={PANEL_BOUNDS.maxStrip} />
                                 {panel.isCustom && (
                                     <button onClick={panel.reset} title="Reset the monitor panel to its default size"
                                             className="flex-none text-[9px] uppercase tracking-widest font-bold text-slate-400 hover:text-white border border-slate-700 rounded px-1.5 py-0.5">reset size</button>
                                 )}
                             </div>

                        </div>


                        {/* ---- RHYTHM & RESUS, under the monitor strip so it is on screen on a laptop: arrest/ROSC, the arrest view and defib, NIBP, WETFLAG,
                             the rhythm and shock summary, and the defib controls when open. ---- */}
                        {/* QUICK SIM INVESTIGATIONS, in the obs column just above Rhythm & resus (Jake, 15 Oct 2026):
                            what each investigation button on the patient monitor gives, Send, and Clear screens
                            (data/screens/invresults.js). Closed by default. */}
                        {quickSim && window.InvResults && (
                            <Section id="quickInvResults" tone="card" title="Investigations: send or change" defaultOpen={false}
                                     summary={invChangedSummary(scenario)}>
                                <window.InvResults.LiveResults sim={sim} addLogEntry={addLogEntry} onClear={clearCourseImage} />
                            </Section>
                        )}
                        <Section id="resus" title="Rhythm & resus" summary={resusSummary} defaultOpen={true}>
                        <div className="flex flex-col gap-2">
                        <div className="flex-none grid grid-cols-2 gap-2">
                            <div className="relative">
                                {/* WAVE 5 (minor note, with ITEM 7): both of these OPEN A MENU — a bare
                                    click was mistaken for an action that did nothing. The caret and the
                                    aria-expanded state say so explicitly. */}
                                <Button ariaLabel={`Choose an arrest rhythm (${showArrestMenu ? 'menu open' : 'menu closed'})`} variant="danger" onClick={()=>{ setShowArrestMenu(!showArrestMenu); setShowROSCMenu(false); }} className="w-full font-bold"><Lucide icon="activity" className="w-4 h-4"/> ARREST ▾</Button>
                                {/* A sheet over the whole screen, not a drop-down: inside the scrolling column a
                                    drop-down was clipped (only the first rhythm showed at 1024x768). */}
                            </div>
                            <div className="relative">
                                <Button ariaLabel={`Choose a ROSC rhythm (${showROSCMenu ? 'menu open' : 'menu closed'})`} variant="success" onClick={()=>{ setShowROSCMenu(!showROSCMenu); setShowArrestMenu(false); }} className="w-full font-bold"><Lucide icon="heart" className="w-4 h-4"/> ROSC ▾</Button>
                            </div>
                        </div>
                        {/* Decision 3 (draft): the Quick Sim arrest drugs sit just under ARREST / ROSC, so ARREST keeps its place on a 768 px laptop. */}
                        {quickSim && pulseless && <div className="flex-none" data-testid="quicksim-arrest-bar">{quickArrestDrugs}</div>}
                        {shockAsk && (
                            <div className="flex-none rounded border border-amber-500 bg-amber-950/50 p-2" data-testid="after-shock">
                                <div className="text-[11px] text-amber-100 font-bold mb-1">Shock {shockAsk.n} delivered. What happens now? <span className="font-normal text-amber-200/80">(Shock outcome: no change until you choose)</span></div>
                                <div className="flex flex-wrap gap-2">
                                    <Button variant="secondary" className="h-10 text-xs" data-testid="after-shock-none" onClick={() => { addLogEntry(`Rhythm unchanged after shock ${shockAsk.n} (facilitator's choice)`, 'action'); setShockAsk(null); }}>No change</Button>
                                    {pulseless
                                        ? <Button variant="success" className="h-10 text-xs" data-testid="after-shock-rosc" onClick={() => { setShockAsk(null); setShowROSCMenu(true); setShowArrestMenu(false); }}>ROSC…</Button>
                                        : <Button variant="success" className="h-10 text-xs" data-testid="after-shock-sinus" onClick={() => { setShockAsk(null); changeRhythm('Sinus Rhythm', `facilitator's choice after shock ${shockAsk.n}`); }}>Sinus rhythm</Button>}
                                    <Button variant="outline" className="h-10 text-xs" data-testid="after-shock-other" onClick={() => { setShockAsk(null); setShowRhythmModal(true); }}>Another rhythm…</Button>
                                </div>
                            </div>
                        )}
                        
                        {/* PHONE ONLY: ARREST and ROSC stay on screen; the rest of this section folds behind
                            one button (it opens by itself while the arrest view or defib is up, or auto NIBP is on,
                            so a Close or an Off is never hidden). */}
                        <button type="button" onClick={() => setPhoneResusMore(v => !v)} aria-expanded={phoneResusOpen} data-testid="phone-resus-more"
                                className="md:hidden flex items-center justify-center gap-1 text-[10px] uppercase font-bold tracking-wider px-2 py-1.5 rounded border border-slate-600 text-slate-200 hover:bg-slate-700">
                            <Lucide icon={phoneResusOpen ? 'chevron-up' : 'chevron-down'} className="w-3 h-3"/>{phoneResusOpen ? 'Fewer controls' : 'Arrest view, defib, NIBP, timer'}
                        </button>
                        <div className={`flex flex-col gap-2 ${phoneResusOpen ? '' : 'max-md:hidden'}`} data-testid="resus-more">
                        {!state.monitorTimer?.visible && (
                            <Button variant="outline" onClick={() => sim.dispatch({type: 'TOGGLE_MONITOR_TIMER'})} className="md:hidden w-full text-xs">
                                <Lucide icon="clock" className="w-4 h-4"/> Show timer on monitor
                            </Button>
                        )}
                        {/* A4 NAMING COLLISION FIX. This button has ALWAYS toggled arrestPanelOpen —
                            the dual-trace LEAD II / PADS arrest layout on the student monitor — and
                            has never opened a defibrillator. It is now called what it is. The button
                            below it is the actual defibrillator (A1-A3). */}
                        <div className="flex-none grid grid-cols-2 gap-2">
                            <Button variant="outline" onClick={() => sim.dispatch({type: 'SET_ARREST_PANEL', payload: !arrestPanelOpen})} className={`w-full ${arrestPanelOpen ? 'bg-red-900/30 border-red-500 text-red-400' : ''}`}
                                title="Dual-trace LEAD II / PADS arrest layout on the student monitor. Does not open the defibrillator.">
                                 <Lucide icon="activity" className="w-4 h-4"/> {arrestPanelOpen ? "Close Arrest View" : "Arrest View"}
                            </Button>
                            <Button variant="outline" onClick={() => { if (defibPanelOpen) sim.dispatch({type: 'SET_DEFIB_PANEL', payload: false}); else openDefibPanel(); }} className={`w-full ${defibPanelOpen ? 'bg-amber-900/30 border-amber-500 text-amber-300' : 'text-amber-400 border-amber-500/50'}`}
                                title="Opens a working defibrillator ON the student monitor, with the obs still visible alongside it.">
                                 <Lucide icon="zap" className="w-4 h-4"/> {defibPanelOpen ? "Close Defib" : "Defib"}
                            </Button>
                        </div>
                        {/* Wraps onto two lines in a narrow panel rather than pushing past its edge
                            (which put a horizontal scrollbar under the monitor panel). */}
                        <div className="flex-none flex flex-wrap gap-2">
                            <Button variant="outline" onClick={cycleNibp} className={`flex-1 min-w-[9rem] max-md:min-w-0 max-md:px-2 max-md:text-xs ${sensors.nibp ? 'text-sky-400 border-sky-500/50 hover:bg-sky-900/30' : 'text-slate-400 border-slate-600'}`}
                                    title={sensors.nibp ? 'Take an NIBP reading now (about 5 s).' : 'No NIBP cuff is attached — attach it first (Monitoring & access).'}>
                                 <Lucide icon="activity" className="w-4 h-4 flex-none"/> <span className="whitespace-nowrap">{sensors.nibp ? 'Cycle NIBP Now' : 'Cycle NIBP'}</span>{!sensors.nibp && <span className="ml-1 text-[10px] whitespace-nowrap max-md:hidden">(no cuff)</span>}
                            </Button>
                            {/* The same AUTO switch the team has on the monitor's NIBP tile: the cuff
                                measures every 3 minutes while it is on. */}
                            <Button variant="outline" onClick={() => toggleNIBPMode && toggleNIBPMode()}
                                    title="Auto NIBP: the cuff measures every 3 minutes (the same switch as AUTO on the room monitor)."
                                    className={`flex-none px-3 max-md:px-2 text-[10px] uppercase font-bold whitespace-nowrap ${state.nibp && state.nibp.mode === 'auto' ? 'text-emerald-300 border-emerald-500/60 bg-emerald-900/20' : 'text-slate-400 border-slate-600'}`}>
                                 <span>Auto<span className="max-md:hidden"> NIBP</span>: {state.nibp && state.nibp.mode === 'auto' ? 'on' : 'off'}</span>
                            </Button>
                            {/* A one-off displayed reading that does NOT change the patient (e.g. a
                                spurious cuff reading). To change the actual BP, tap the BP tile. */}
                            <Button variant="outline" onClick={() => { setNibpSys(vitals.bpSys); setNibpDia(vitals.bpDia); setShowNIBPModal(true); }}
                                    title="Show a one-off NIBP reading without changing the patient's BP (e.g. a spurious reading). To change the patient's BP, tap the BP tile."
                                    className="flex-1 min-w-[8rem] max-md:min-w-0 max-md:px-2 px-3 text-[10px] uppercase font-bold text-slate-400 whitespace-nowrap">
                                 <span className="max-md:hidden">Manual reading</span><span className="md:hidden">Manual BP</span>
                            </Button>
                        </div>
                        </div>

                        {/* Any scenario, any time (Jake, 10 Dec 2026): a scenario without a child's WETFLAG
                            asks for an age and weight first. */}
                        <div className="flex gap-1 flex-none mt-1">
                            <Button variant="outline" onClick={toggleWetflag} data-testid="wetflag-toggle" className={`flex-1 ${!(showWetflag && shownWf) ? 'text-slate-400 border-slate-600' : 'text-purple-400 border-purple-500/50 bg-purple-900/20'}`}>
                                <Lucide icon="baby" className="w-4 h-4 mr-1"/> {showWetflag && shownWf ? 'Hide WETFLAG on Monitor' : 'Show WETFLAG on Monitor'}
                            </Button>
                            {shownWf && (
                                <Button variant="outline" onClick={() => setShowWetflagModal(true)} ariaLabel="WETFLAG: choose age and weight" title="Choose the age and weight the WETFLAG is worked out from"
                                        className="flex-none !px-2 text-slate-400 border-slate-600 text-xs">{shownWf.weight} kg</Button>
                            )}
                        </div>

                        {/* ================= B3 / B5: PERSISTENT RHYTHM + DEFIB STRIP =================
                            Always visible while the sim runs, styled to match the CPR-timer row it
                            sits above. The facilitator can read the current rhythm, the last
                            conversion and the running shock tally without opening anything.
                            ASSESSOR-LOCAL: lastConversion is never synced. */}
                        {/* A phone already shows the rhythm above the obs, so this card appears there only
                            once something has happened (a shock, a conversion, CPR). */}
                        <div className={`flex-none rounded border-l-4 border-amber-500 bg-slate-800 p-2 ${(defib.shockCount || lastConversion || cprInProgress) ? '' : 'max-md:hidden'}`}>
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                <div className="min-w-0">
                                    <div className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Current rhythm</div>
                                    <div className={`font-bold text-sm ${RG.isPulseless(state.rhythm) ? 'text-red-300' : 'text-white'}`}>
                                        {RG.labelFor(state.rhythm)}
                                        {RG.isShockable(state.rhythm) && <span className="ml-2 px-1.5 py-0.5 rounded bg-red-900/60 border border-red-500 text-red-200 text-[9px] uppercase font-bold tracking-wider">shockable</span>}
                                        {RG.isSyncCardiovertible(state.rhythm) && <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-900/50 border border-amber-500 text-amber-200 text-[9px] uppercase font-bold tracking-wider">sync cardiovert</span>}
                                        {RG.isPulseless(state.rhythm) && <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-500 text-slate-300 text-[9px] uppercase font-bold tracking-wider">pulseless</span>}
                                    </div>
                                </div>
                                <div className="min-w-0 text-right">
                                    <div className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Last conversion</div>
                                    <div className="text-xs font-bold text-amber-300 truncate">
                                        {lastConversion
                                            ? `${RG.labelFor(lastConversion.from)} \u2192 ${RG.labelFor(lastConversion.to)}`
                                            : <span className="text-slate-400">none yet</span>}
                                    </div>
                                    {lastConversion && <div className="text-[10px] text-slate-400 truncate">{lastConversion.detail || lastConversion.cause}</div>}
                                </div>
                            </div>
                            <div className="mt-1 grid grid-cols-4 gap-1 text-center bg-black/40 rounded p-1">
                                <div><div className="text-[9px] uppercase text-slate-400 font-bold">Shocks</div><div className="font-mono font-bold text-white">{defib.shockCount || 0}</div></div>
                                <div><div className="text-[9px] uppercase text-slate-400 font-bold">Total J</div><div className="font-mono font-bold text-white">{defib.totalEnergy || 0}</div></div>
                                <div><div className="text-[9px] uppercase text-slate-400 font-bold">Last J</div><div className="font-mono font-bold text-white">{defib.lastEnergy ?? '\u2014'}</div></div>
                                <div><div className="text-[9px] uppercase text-slate-400 font-bold">CPR</div><div className={`font-mono font-bold ${cprInProgress ? 'text-red-400 animate-pulse' : 'text-slate-400'}`}>{cprInProgress ? 'ON' : 'off'}</div></div>
                            </div>
                        </div>

                        {(arrestPanelOpen || defibPanelOpen) && (
                             <div data-testid="defib-panel" className="flex-none bg-red-900/20 border-2 border-red-500 p-2 rounded-lg animate-fadeIn shadow-2xl shadow-red-900/50">
                                 <div className="flex justify-between items-center mb-2">
                                     <h3 className="text-red-400 font-bold uppercase text-xs flex items-center gap-1"><Lucide icon="zap" className="w-3 h-3"/> Defibrillator {defibPanelOpen ? '(on monitor)' : '(arrest view)'}</h3>
                                     <button aria-label="Close defibrillator panel" onClick={() => { if (defibPanelOpen) sim.dispatch({type: 'SET_DEFIB_PANEL', payload: false}); else sim.dispatch({type: 'SET_ARREST_PANEL', payload: false}); }} className="text-red-400 hover:text-white"><Lucide icon="x" className="w-4 h-4"/></button>
                                 </div>

                                 {/* Weight-based energy ladder. 4 J/kg is highlighted as recommended;
                                     anything else is permitted and flagged, never blocked. */}
                                 <div className="mb-2">
                                     <div className="flex items-center justify-between mb-1">
                                        <span className="text-slate-400 text-[10px] uppercase font-bold">Energy</span>
                                        <span className="text-[10px] text-slate-400">Recommended <b className="text-emerald-400">{recommendedEnergy}J</b>{isPaeds && scenario.wetflag?.weight ? ` (4 J/kg, ${scenario.wetflag.weight}kg)` : ''}</span>
                                     </div>
                                     <div className="flex flex-wrap gap-1">
                                        {energySteps.map(j => (
                                            <button key={j} onClick={() => sim.setDefibEnergy(j)} className={`px-2 py-1 rounded border text-[11px] font-mono font-bold ${shockEnergy === j ? 'bg-amber-600 border-amber-400 text-white' : (j === recommendedEnergy ? 'bg-emerald-950/50 border-emerald-600 text-emerald-300' : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700')}`}>{j}J</button>
                                        ))}
                                     </div>
                                 </div>

                                 <div className="grid grid-cols-2 gap-2">
                                     <Button onClick={() => { initCharge(shockEnergy); sim.playSound('charge'); }} variant="warning" className="h-10 text-xs">{defib.charged ? `CHARGED ${defib.chargeEnergy}J` : `Charge ${shockEnergy}J`}</Button>
                                     <Button onClick={() => { deliverShock(shockEnergy, 'facilitator'); sim.playSound('shock'); }} variant="danger" className="h-10 text-xs font-bold">{defib.syncMode ? 'SYNC SHOCK' : 'SHOCK'} {shockEnergy}J</Button>
                                 </div>

                                 {/* (Moved up beside SHOCK: manual sims review, so the facilitator sees what a shock will do.) */}
                                 {/* Simple view: the shock outcome settings below are hidden; one line says
                                     what is set and opens them. */}
                                 {(
                                     <button type="button" data-testid="shock-settings-simple" onClick={() => simple ? setViewMode('full') : null}
                                             className="mt-2 w-full text-left bg-black/50 border border-amber-700/50 p-2 rounded text-[10px] text-slate-300 hover:text-white">
                                         <span className="text-slate-400 uppercase font-bold">Shock outcome:</span>{' '}
                                         {(() => {
                                             const ds = state.defibSettings || {};
                                             const r = ds.shockResponse || 'model';
                                             const conv = window.shockOutcomeText ? window.shockOutcomeText(r) : r;
                                             return `${conv}${ds.cvEnergy && ds.cvEnergy !== 'default' ? ` \u00b7 cardioversion at ${ds.cvEnergy} J` : ''}${state.queuedRhythm ? ` \u00b7 next shock \u2192 ${RG.shortFor(state.queuedRhythm)}` : ''}`;
                                         })()}
                                         {simple ? <span className="text-sky-400 underline ml-1">change (Full view)</span> : <span className="text-slate-500 ml-1">(change below)</span>}
                                     </button>
                                 )}
                                 <div className="grid grid-cols-3 gap-2 mt-2">
                                     <Button onClick={() => sim.toggleDefibSync()} variant="outline" className={`h-9 text-[10px] uppercase font-bold ${defib.syncMode ? 'bg-amber-900/40 border-amber-500 text-amber-300' : ''}`}>
                                        SYNC {defib.syncMode ? 'ON' : 'OFF'}
                                     </Button>
                                     <Button onClick={() => sim.toggleCPR()} variant="outline" className={`h-9 text-[10px] uppercase font-bold ${cprInProgress ? 'bg-red-900/40 border-red-500 text-red-300' : ''}`}>
                                        CPR {cprInProgress ? 'stop' : 'start'}
                                     </Button>
                                     <Button onClick={() => nextCycle && nextCycle()} variant="outline" className="min-h-9 h-auto py-1 leading-tight text-[10px] uppercase font-bold">Rhythm check +2m</Button>
                                 </div>


                                 {/* C7 FACILITATOR OVERRIDE. This drives the previously unreachable
                                     queuedRhythm / SET_QUEUED_RHYTHM code: the next shock converts to
                                     exactly what the facilitator chose, instead of rolling the model. */}
                                 {!simple && <>
                                 <div className="mt-2 bg-black/50 p-2 rounded">
                                     <div className="flex items-center justify-between mb-1">
                                        <span className="text-slate-400 text-[10px] uppercase font-bold">Next shock converts to</span>
                                        {state.queuedRhythm && <button onClick={() => sim.setQueuedRhythm(null)} className="text-[10px] text-sky-400 hover:text-sky-200 underline">clear</button>}
                                     </div>
                                     <div className="flex flex-wrap gap-1">
                                        {RG.SELECTABLE.filter(r => RG.isRoscEligible(r) || RG.inArrest(r)).map(r => (
                                            <button key={r} onClick={() => sim.setQueuedRhythm(r)} className={`px-2 py-1 rounded border text-[10px] font-bold ${state.queuedRhythm === r ? 'bg-sky-700 border-sky-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700'}`}>{RG.shortFor(r)}</button>
                                        ))}
                                     </div>
                                     <div className="text-[9px] text-slate-400 mt-1">Leave unset to let the outcome model decide (energy, rhythm, CPR and drugs all count).</div>
                                 </div>

                                 {/* How shocks and rhythm checks resolve (engine: state.defibSettings). */}
                                 <div className="mt-2 bg-black/50 p-2 rounded space-y-1">
                                     <div className="text-slate-400 text-[10px] uppercase font-bold">Shock outcome</div>
                                     {[
                                         ['shockResponse', 'Shock outcome', [['never', 'No change until you choose'], ['model', 'Realistic model (chance: energy, CPR, drugs)'], ['auto', 'Auto (arrest: 3rd adequate shock, cardioversion: 1st)'], ['1', '1st adequate shock'], ['2', '2nd adequate shock'], ['3', '3rd adequate shock'], ['4', '4th adequate shock'], ['5', '5th adequate shock']]],
                                         ['rOnT', 'Unsync shock with a pulse', [['never', 'No effect (flagged)'], ['sometimes', 'Sometimes causes VF (1 in 3)'], ['always', 'Always causes VF']]],
                                         ['refib', 'After ROSC', [['model', 'Realistic model'], ['once', 'VF recurs once (30-90 s)'], ['off', 'Stays in ROSC']]],
                                         ['cvEnergy', 'Cardioversion succeeds at', [['default', 'Default (75 J adult, 1 J/kg child)']].concat(RG.ADULT_ENERGY_STEPS.map(j => [String(j), `${j} J or more`]))]
                                     ].map(([k, label, opts]) => (
                                         <label key={k} className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                                             <span className="whitespace-nowrap">{label}</span>
                                             <select value={(state.defibSettings || {})[k] || (k === 'cvEnergy' ? 'default' : '')} onChange={e => sim.setDefibSettings({ [k]: e.target.value })}
                                                     className="min-w-0 max-w-[14rem] bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[10px] text-white">
                                                 {opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                                             </select>
                                         </label>
                                     ))}
                                 </div>
                                 </>}

                                 <div className="mt-2 flex items-center justify-between bg-black/50 p-2 rounded">
                                     <span className="text-slate-400 text-[10px] uppercase">CPR / cycle timer</span>
                                     <span className={`font-mono text-xl font-bold ${cprInProgress ? 'text-red-300' : 'text-white'}`}>{formatTime(state.cycleTimer)}</span>
                                 </div>
                             </div>
                        )}
                        </div>
                        </Section>
                        {/* In an arrest the stage panel sits under the arrest controls, so ARREST, CPR and the defib stay on a laptop screen. */}
                        {!quickSim && pulseless && window.SimStages && <window.SimStages.StagePanel sim={sim} />}

                        {/* ---- DRUGS ON BOARD. One list (it used to be two panels showing the same
                             drugs): the phase, how strong the effect is now and when it is gone, what it
                             will do and when, and +/- to titrate a running infusion. The route is shown
                             so IM, IV and buccal are told apart at a glance. ---- */}
                        {!quickSim && activeDrugRows.length > 0 && (
                            <Section id="drugs" tone="violet" title={`Drugs on board (${activeDrugRows.length})`} summary={drugSummary} defaultOpen={true}>
                                <div className="flex flex-col gap-1" title="Effects are added on top of the underlying physiology and wear off on their own. A drug in ONSET has not started acting yet; the countdown says when it will.">
                                    {activeDrugRows.map(d => {
                                        const style = PHASE_STYLE[d.phase] || { cls: 'text-slate-300 border-slate-600 bg-slate-900', label: String(d.phase).toUpperCase() };
                                        const route = INTERVENTIONS[d.key] && INTERVENTIONS[d.key].route;
                                        // TITRATION: a running infusion can be turned up or down while it runs.
                                        const infusion = (state.activeDrugs || []).filter(x => x.key === d.key && x.sustained && x.stopTime < 0).pop();
                                        return (
                                            <div key={d.key} className="border-b border-slate-700/40 last:border-0 pb-1 last:pb-0">
                                                <div className="flex items-center gap-2 text-[11px]">
                                                    <span className="text-white font-bold truncate flex-1 min-w-0">{d.label}{d.doses > 1 ? ` x${d.doses}` : ''}{route && route !== 'n/a' ? <span className="text-slate-400 font-normal"> &middot; {route}</span> : null}</span>
                                                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider flex-none ${style.cls}`}>{style.label}</span>
                                                    <span className="font-mono text-slate-400 w-10 text-right flex-none">{d.intensity}%</span>
                                                    <span className="font-mono text-slate-400 w-16 text-right flex-none" title={d.sustained && !d.stopped ? 'Runs until you stop it' : 'Time until the effect is gone'}>{d.sustained && !d.stopped ? 'running' : fmtRemaining(d.remaining)}</span>
                                                </div>
                                                {infusion && (
                                                    <div className="flex items-center gap-1 mt-0.5 text-[10px] text-slate-400">
                                                        Rate
                                                        <button title="Turn the infusion DOWN" aria-label={`Turn ${d.label} down`} onClick={() => sim.dispatch({ type: 'SET_DRUG_DOSE', payload: { key: d.key, dose: (Number(infusion.dose) || 1) - 0.25 } })} className="w-5 h-5 rounded bg-slate-700 hover:bg-slate-600 border border-slate-600 text-slate-200 leading-none font-bold">-</button>
                                                        <span className="font-mono text-sky-300 w-10 text-center">x{(Number(infusion.dose) || 1).toFixed(2)}</span>
                                                        <button title="Turn the infusion UP" aria-label={`Turn ${d.label} up`} onClick={() => sim.dispatch({ type: 'SET_DRUG_DOSE', payload: { key: d.key, dose: (Number(infusion.dose) || 1) + 0.25 } })} className="w-5 h-5 rounded bg-slate-700 hover:bg-slate-600 border border-slate-600 text-slate-200 leading-none font-bold">+</button>
                                                    </div>
                                                )}
                                                {/* What it will do, and when: a correctly modelled long-onset drug
                                                    (IV paracetamol) does nothing inside a short segment, so the pending
                                                    effect and its countdown are stated rather than looking inert. */}
                                                {!simple && (d.expected || d.onsetIn > 0) && (
                                                    <div className="text-[9px] text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
                                                        {d.expected && <span className="text-slate-300">{d.expected}</span>}
                                                        {d.onsetIn > 0
                                                            ? <span className="text-sky-300 font-bold">starts in {fmtRemaining(d.onsetIn)} (onset ~{Math.round(d.onsetSeconds / 60) >= 1 ? Math.round(d.onsetSeconds / 60) + ' min' : d.onsetSeconds + 's'})</span>
                                                            : (d.peakIn > 0 && <span className="text-amber-300">peaks in {fmtRemaining(d.peakIn)}</span>)}
                                                    </div>
                                                )}
                                                {/* A rate-driven intervention reports its live value, rate and ETA. */}
                                                {!simple && (d.drives || []).map(dr => (
                                                    <div key={dr.vital} className="text-[9px] text-cyan-300 mt-0.5 font-mono">
                                                        {dr.vital === 'temp' ? 'temp' : dr.vital} {dr.current !== null ? dr.current.toFixed(2) : '--'}
                                                        {' \u2192 '}{dr.target}{' at '}{dr.ratePerHour > 0 ? '+' : '\u2212'}{Math.abs(dr.ratePerHour)}{dr.vital === 'temp' ? ' \u00b0C/h' : '/h'}
                                                        {dr.active ? (dr.etaSeconds !== null ? ` \u00b7 ETA ${fmtRemaining(dr.etaSeconds)}` : '') : ' \u00b7 not started yet'}
                                                    </div>
                                                ))}
                                            </div>
                                        );
                                    })}
                                </div>
                            </Section>
                        )}

                        {eventsUp && (
                        <div className="order-[-2] flex-none flex flex-col gap-1" data-testid="anaes-events-up">
                            {ventMirrors.length === 0 && <div className="text-amber-300 text-[11px] bg-amber-950/40 border border-amber-700/60 rounded p-2" data-testid="vent-not-connected-up">No anaesthetic machine is connected yet, so these events do not change the obs. Show the machine on the room monitor (Anaesthetic machine section below), or join a tablet as a patient screen and tick its Ventilator box in Screens.</div>}
                            <window.VentControls.MachineEvents sim={sim} cfg={ventCfg} addLogEntry={addLogEntry} />
                        </div>
                        )}
                        {/* ---- ANAESTHESIA: gases, MAC and spirometry on the patient monitor (data/screens/anaescontrol.js). ---- */}
                        {window.AnaesControls && (
                        <Section id="anaes" title="Anaesthesia" summary={window.AnaesControls.summaryOf(state)} defaultOpen={anaesFirst} remember={!quickSim} className={anaesFirst ? 'order-[-2]' : ''}>
                            <window.AnaesControls.AnaesPanel sim={sim} state={state} />
                        </Section>
                        )}

                        {/* ---- VENTILATOR: the transport ventilator (vent/index.html) or ICU ventilator (vent/c6.html) or anaesthetic machine (vent/a350.html) on the
                             room monitor or its own tablet. Its settings, tests and alarms arrive in the event log. ---- */}
                        {VP && (
                        <Section id="vent" title={VP.isAnaes(VP.modelOf(ventCfg.model)) ? 'Anaesthetic machine' : 'Ventilator'} summary={ventSummary} defaultOpen={!!(rawScenario && rawScenario.ventSim)} remember={!quickSim} className={devFirst ? 'order-[-2]' : ''}>
                            <div className="flex flex-col gap-2 text-[11px] text-slate-300">
                                {rawScenario && rawScenario.ventSim && (
                                    <div className="bg-cyan-950/40 border border-cyan-700/60 rounded p-2" data-testid="vent-brief">
                                        <div className="font-bold text-cyan-300">Ventilator Sim: {rawScenario.ventSim.name} ({rawScenario.ventSim.mode === 'assessment' ? 'Assessment' : 'Education'})</div>
                                        <div className="text-slate-300">{rawScenario.ventSim.description}</div>
                                        {VP && rawScenario.ventSim.problems.length > 0 && !VP.isAnaes(VP.modelOf(ventCfg.model)) && <div className="mt-1"><span className="text-slate-400">Problems to inject, one at a time: </span>{rawScenario.ventSim.problems.map(id => { const p = VP.PROBLEMS.find(x => x.id === id); return p ? p.label : id; }).join(', ')}.</div>}
                                    </div>
                                )}
                                <Button variant="outline" onClick={() => sim.dispatch({ type: 'SET_VENT_PANEL', payload: !ventPanelOpen })}
                                        className={`w-full ${ventPanelOpen ? 'bg-cyan-900/30 border-cyan-500 text-cyan-300' : 'text-cyan-400 border-cyan-500/50'}`}
                                        title="Shows the ventilator on the room monitor (it replaces the defib there). A ventilator tablet joined by QR code works whether this is on or off.">
                                    <Lucide icon="wind" className="w-4 h-4"/> {ventPanelOpen ? 'Take the ventilator off the patient screens' : 'Show the ventilator on the patient screens'}
                                </Button>
                                <label className="flex items-center justify-between gap-2">
                                    <span className="whitespace-nowrap text-slate-400 uppercase font-bold text-[10px]">Ventilator</span>
                                    <select aria-label="Ventilator model" value={VP.modelOf(ventCfg.model)}
                                            title="The device the candidate sees. Changing it swaps the ventilator on every screen; it starts switched off."
                                            onChange={e => { sim.dispatch({ type: 'SET_VENT_CONFIG', payload: { model: e.target.value } }); addLogEntry(`Ventilator changed to the ${VP.MODEL_SHORT[e.target.value]} (facilitator)`, 'system'); }}
                                            className="min-w-0 max-w-[16rem] bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-white">
                                        {Object.keys(VP.MODELS).map(k => <option key={k} value={k}>{VP.MODELS[k]}{VP.MODEL_MAKE[k] ? ' (' + VP.MODEL_MAKE[k] + ' style)' : ''}</option>)}
                                    </select>
                                </label>
                                {window.VentControls && <window.VentControls.VentPatientPanel sim={sim} cfg={ventCfg} addLogEntry={addLogEntry} />}
                                <label className="flex items-center justify-between gap-2">
                                    <span className="whitespace-nowrap text-slate-400 uppercase font-bold text-[10px]">Lungs</span>
                                    <select aria-label="Ventilator lungs" value={ventCfg.profile} onChange={e => { sim.dispatch({ type: 'SET_VENT_CONFIG', payload: { profile: e.target.value } }); addLogEntry(`Ventilator lungs set to ${VP.profiles[e.target.value].name} (facilitator)`, 'system'); }}
                                            className="min-w-0 max-w-[16rem] bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-white">
                                        {VP.order.map(k => <option key={k} value={k}>{VP.profiles[k].name}</option>)}
                                    </select>
                                </label>
                                <label className="flex items-center justify-between gap-2">
                                    <span className="whitespace-nowrap text-slate-400 uppercase font-bold text-[10px]">Own breathing</span>
                                    <select aria-label="Patient's own breathing" value={ventCfg.breathing === true ? 'yes' : ventCfg.breathing === false ? 'no' : 'auto'}
                                            onChange={e => { const v = e.target.value; sim.dispatch({ type: 'SET_VENT_CONFIG', payload: { breathing: v === 'yes' ? true : v === 'no' ? false : null } }); addLogEntry(`Ventilator patient: ${v === 'yes' ? 'breathing for themselves' : v === 'no' ? 'not breathing (sedated and paralysed)' : 'breathing as the lungs say'} (facilitator)`, 'system'); }}
                                            className="min-w-0 max-w-[16rem] bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-white">
                                        <option value="auto">From the patient ({VE && VE.configFor({ ...state, vent: { ...ventCfg, breathing: null } }).breathing === false ? 'not breathing' : VE && VE.awakeFor({ ...state, vent: { ...ventCfg, breathing: null } }) ? 'awake, breathing' : VP.profiles[ventCfg.profile] && VP.profiles[ventCfg.profile].sedated ? 'not breathing' : 'breathing'})</option>
                                        <option value="yes">Breathing for themselves</option>
                                        <option value="no">Not breathing (sedated, paralysed)</option>
                                    </select>
                                </label>
                                {VE && (() => {
                                    // What the circuit connects to: worked out from the patient unless the facilitator says.
                                    const auto = VE.interfaceFor({ ...state, vent: { ...ventCfg, airway: null } });
                                    const NAME = { mask: 'Face mask', sga: 'SGA', tube: 'Tube' };
                                    const why = auto.source === 'recorded' ? 'recorded' : auto.source === 'awake' ? 'awake, no airway' : 'unconscious, assumed';
                                    return (
                                        <label className="flex items-center justify-between gap-2">
                                            <span className="whitespace-nowrap text-slate-400 uppercase font-bold text-[10px]">Airway</span>
                                            <select aria-label="Ventilator airway" value={ventCfg.airway || 'auto'}
                                                    title="What the ventilator's circuit connects to. An awake patient with no airway has a face mask: only noninvasive modes suit it, and in other modes they fight the ventilator and the mask leaks. An unconscious patient with no airway recorded is assumed to have a tube."
                                                    onChange={e => { const v = e.target.value; sim.dispatch({ type: 'SET_VENT_CONFIG', payload: { airway: v === 'auto' ? null : v } }); addLogEntry(`Ventilator airway: ${v === 'auto' ? 'worked out from the patient' : NAME[v]} (facilitator)`, 'system'); }}
                                                    className="min-w-0 max-w-[16rem] bg-slate-900 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-white">
                                                <option value="auto">From the patient ({NAME[auto.airway]}: {why})</option>
                                                <option value="mask">Face mask</option>
                                                <option value="sga">SGA</option>
                                                <option value="tube">Tube</option>
                                            </select>
                                        </label>
                                    );
                                })()}
                                <div className="flex items-center justify-between gap-2">
                                    <span className="whitespace-nowrap text-slate-400 uppercase font-bold text-[10px]">Obs</span>
                                    <div className="flex gap-1" role="group" aria-label="Who sets the obs">
                                        {[[true, 'Ventilator drives them'], [false, 'I set them']].map(([on, label]) => (
                                            <button key={label} type="button" aria-pressed={ventLinkOn === on}
                                                    onClick={() => { if (ventLinkOn === on) return; sim.dispatch({ type: 'SET_VENT_LINK', payload: on }); addLogEntry(on ? 'Ventilator link on: the ventilator, while it ventilates, drives SpO2, RR and ETCO2 (facilitator).' : 'Ventilator link off: the facilitator sets the obs (facilitator).', 'system'); }}
                                                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${ventLinkOn === on ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-900 border-slate-600 text-slate-300'}`}>{label}</button>
                                        ))}
                                    </div>
                                </div>
                                {ventDriver && (
                                    <div data-testid="vent-driving" className="text-emerald-300">Breathing for the patient: SpO2, RR and ETCO2 follow the ventilator; low SpO2, high CO2 and air trapping move HR and BP.</div>
                                )}
                                {ventLinkOn && ventHeld.length > 0 && (
                                    <div className="flex items-center justify-between gap-2 bg-amber-950/40 border border-amber-700/60 rounded p-1.5">
                                        <span>You typed {Array.from(new Set(ventHeld.map(k => VENT_KEY_NAMES[k]))).join(', ')}, so {ventHeld.length === 1 ? 'it stays' : 'they stay'} as you set {ventHeld.length === 1 ? 'it' : 'them'}.</span>
                                        <button type="button" onClick={() => { sim.dispatch({ type: 'RELEASE_MANUAL_HOLD', payload: ventHeld }); addLogEntry(`Released ${Array.from(new Set(ventHeld.map(k => VENT_KEY_NAMES[k]))).join(', ')} to the ventilator (facilitator).`, 'system'); }}
                                                className="flex-none px-2 py-0.5 rounded bg-amber-600 text-black font-bold text-[10px]">Release to ventilator</button>
                                    </div>
                                )}
                                {ventMirrors.length === 0 && (
                                    <div className="text-amber-300" data-testid="vent-not-connected">{VP.isAnaes(VP.modelOf(ventCfg.model)) ? 'No anaesthetic machine is connected, so events and settings do not change the obs yet' : 'No ventilator is connected, so settings do not change the obs yet'}. Show it on the room monitor, or join a tablet as a patient screen and tick its Ventilator box in Screens.</div>
                                )}
                                {/* the one-press events work on the patient with or without a machine connected (23 Dec 2026 review) */}
                                {ventMirrors.length === 0 && !eventsUp && VP.isAnaes(VP.modelOf(ventCfg.model)) && window.VentControls && window.VentControls.MachineEvents && (
                                    <div data-testid="vent-events-nomachine"><window.VentControls.MachineEvents sim={sim} cfg={ventCfg} addLogEntry={addLogEntry} /></div>
                                )}
                                {ventMirrors.map((m, mi) => {
                                    const mon = m.mon || {};
                                    const ibw = Number(m.ibw) || 0;
                                    const alarms = String(m.alarms || '').split('|').filter(Boolean).map(a => { const i = a.indexOf(':'); return { p: a.slice(0, i), t: a.slice(i + 1) }; });
                                    const cell = (label, v, unit) => (
                                        <div key={label}><div className="text-[9px] uppercase text-slate-400 font-bold">{label}</div><div className="font-mono font-bold text-white">{Number.isFinite(v) ? v : '\u2014'}<span className="text-[9px] text-slate-400 font-normal ml-0.5">{unit}</span></div></div>
                                    );
                                    return (
                                        <div key={m.id} data-testid="vent-mirror" className="bg-black/50 rounded p-2 flex flex-col gap-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-bold text-cyan-300">{VP.MODELS[VP.modelOf(m.model)]}{' \u00b7 '}{m.embedded ? 'On the room monitor' : 'Ventilator tablet'}{Date.now() - Number(m.ts) > 15000 ? <span className="ml-1 text-amber-300">(no update for {Math.round((Date.now() - Number(m.ts)) / 1000)} s: link lost?)</span> : null}</span>
                                                <span className="font-bold text-white">{VENT_STATE_LABEL[m.state] || m.state}{m.state === 'ventilating' || m.state === 'standby' ? ` \u00b7 ${m.label}` : ''}{m.locked ? ' \u00b7 locked' : ''}</span>
                                            </div>
                                            {m.ctl && <div><span className="text-slate-400">Settings: </span>{m.ctl}</div>}
                                            {m.state === 'ventilating' && (
                                                <div className="grid grid-cols-4 gap-1">
                                                    {cell('Ppeak', mon.ppeak, 'cmH2O')}{cell('PEEP', mon.peep, 'cmH2O')}{cell('Pplat', mon.pplat, 'cmH2O')}{cell('AutoPEEP', mon.autopeep, 'cmH2O')}
                                                    {cell('VTE', mon.vte, 'ml')}{cell('VTE/IBW', Number.isFinite(mon.vte) && ibw ? Math.round(mon.vte / ibw * 10) / 10 : null, 'ml/kg')}{cell('MinVol', mon.mv, 'l/min')}{cell('fTotal', mon.ftot, '/min')}
                                                    {cell('Oxygen', m.o2, '%')}{cell('Leak', mon.vleak, '%')}
                                                </div>
                                            )}
                                            {alarms.length > 0 && (
                                                <div className="flex flex-wrap gap-1">
                                                    {alarms.map((a, i) => <span key={i} className={`px-1.5 py-0.5 rounded font-bold ${a.p === 'hi' ? 'bg-red-700 text-white' : a.p === 'med' ? 'bg-amber-500 text-black' : 'bg-sky-700 text-white'}`}>{a.t}</span>)}
                                                </div>
                                            )}
                                            <div className="text-slate-400">{m.sex}, {m.height} cm, IBW {ibw} kg{' \u00b7 '}Tests: {m.tests}{m.win && m.win !== 'standby' ? ` \u00b7 Window open: ${m.win}` : ''}</div>
                                            {m.lim && !m.lv && <details><summary className="cursor-pointer text-slate-400">Alarm limits</summary><div>{m.lim}</div></details>}
                                            {window.VentControls && <window.VentControls.VentRemotePanel sim={sim} m={m} cfg={ventCfg} addLogEntry={addLogEntry} first={!eventsUp && !ventMirrors.slice(0, mi).some(x => VP.isAnaes(VP.modelOf(x.model)))} />}
                                        </div>
                                    );
                                })}
                            </div>
                        </Section>
                        )}
                    </div>
                    
                    {/* The drag handle. Vertical grip, col-resize cursor, keyboard-accessible,
                        md+ only (a width drag means nothing in the stacked mobile layout). */}
                    {!rightFolded && <ResizeGrip axis="x" onPointerDown={panel.beginDrag('x')}
                                onNudge={(d) => panel.nudge('x', d)} onReset={panel.reset}
                                value={panel.prefs.width || 0} min={PANEL_BOUNDS.minWidth} max={2000} />}

                    {/* =================== WAVE 4b / A2: THE QUICK SIM RIGHT-HAND PANE ===================
                        Replaces the intervention library entirely. Everything here is scenario-free:
                        the full rhythm registry (including every arrest rhythm), the two relative trend
                        buttons, the custom/flagged log entry row, and the live event log. There is no
                        search, no tabs, no drug groups, no voice and no assessment checklist, because
                        none of those mean anything without a scenario. The one exception is the
                        investigation results, so the monitor's CXR, VBG, CT etc. buttons can be set. */}
                    {/* FOLD THE RIGHT COLUMN (Jake: the obs column is THE column; the other one is minimised).
                        Every run starts folded (Quick Sim and scenarios); the choice lasts for the run. md+ only:
                        on a phone the columns stack and nothing is folded. */}
                    <div className="hidden md:flex flex-none flex-col items-center" data-testid="right-fold-bar">
                        <button type="button" onClick={toggleRightFolded} aria-expanded={!rightFolded} aria-controls="right-column"
                                aria-label={rightFolded ? `Open the ${quickSim ? 'rhythms and log' : 'interventions and log'} column` : `Fold away the ${quickSim ? 'rhythms and log' : 'interventions and log'} column`}
                                className={`rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold uppercase tracking-widest text-[10px] flex items-center justify-center gap-1 ${rightFolded ? 'h-full w-8 flex-col py-3' : 'h-8 w-8'}`}>
                            <Lucide icon={rightFolded ? 'chevrons-left' : 'chevrons-right'} className="w-4 h-4" />
                            {rightFolded && <span style={{ writingMode: 'vertical-rl' }}>{quickSim ? 'Rhythms & log' : 'Interventions & log'}</span>}
                        </button>
                    </div>
                    <div id="right-column" className={`contents ${rightFolded ? 'md:[&>*]:hidden' : ''}`}>
                    {quickSim ? (
                    <div className="flex-1 min-w-0 flex flex-col bg-slate-800 rounded border border-slate-700 md:overflow-hidden [@media(max-height:500px)]:overflow-visible relative">
                        <div className="bg-slate-900 p-3 max-md:p-2 border-b border-slate-700 flex flex-wrap gap-2 items-center">
                            <div className="flex-1 min-w-[12rem] max-md:hidden">
                                <div className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Rhythm</div>
                                <div className="text-sm font-bold text-white">{RG.labelFor(state.rhythm)}</div>
                            </div>
                            <Button onClick={() => {sim.dispatch({type: 'TRIGGER_IMPROVE'}); addLogEntry("Patient Improving (Trend)", "success")}} variant="success" className="h-11 w-24 max-md:w-auto max-md:flex-1 shrink-0 text-xs px-2 flex-col gap-0 leading-tight"><span>Trend</span><span className="font-bold">Better</span></Button>
                            <Button onClick={() => {sim.dispatch({type: 'TRIGGER_DETERIORATE'}); addLogEntry("Patient Deteriorating (Trend)", "danger")}} variant="danger" className="h-11 w-24 max-md:w-auto max-md:flex-1 shrink-0 text-xs px-2 flex-col gap-0 leading-tight"><span>Trend</span><span className="font-bold">Worse</span></Button>
                        </div>

                        <div className="md:flex-1 md:overflow-y-auto [@media(max-height:500px)]:overflow-visible p-3 space-y-3">
                            {/* SCRIPTED PRESETS: one press runs a timed sequence of rhythm/obs changes.
                                Simple view keeps only a running preset (so it can be stopped) and a link
                                to the list in Full view. */}
                            <Section id="qsVoice" title="Patient voice" summary="Make the patient speak on the monitor" defaultOpen={false}>
                                {renderVoicePanel()}
                            </Section>
                            <div data-testid="presets" className={simple && !presetView ? 'max-md:hidden' : ''}>
                                <div className="flex items-center justify-between mb-1 gap-2">
                                    <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Presets</div>
                                    {simple
                                        ? <button type="button" onClick={() => setViewMode('full')} className="text-[10px] text-sky-400 hover:text-sky-200 underline">{presetList.length} presets in Full view</button>
                                        : <button onClick={savePresetSnapshot} className="text-[10px] uppercase font-bold text-sky-400 hover:text-sky-200 border border-sky-800 rounded px-1.5 py-0.5"
                                            title="Save the current rhythm and obs as a one-press preset on this device">+ Save current</button>}
                                </div>
                                {presetView && (
                                    <div className="mb-2 rounded border border-sky-600 bg-sky-950/40 p-2" role="status">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-sky-200 truncate">{presetView.name}</div>
                                                <div className="text-[10px] text-slate-300">
                                                    {presetView.note ? `Now: ${presetView.note}` : 'Starting\u2026'}
                                                </div>
                                                <div className="text-[10px] text-slate-400">
                                                    {presetView.waiting
                                                        ? <span className="text-amber-300 font-bold">Next: {presetView.nextNote} &mdash; waiting for you</span>
                                                        : presetView.nextNote ? <>Next in <b className="font-mono text-white">{presetView.nextIn}s</b>: {presetView.nextNote}</> : null}
                                                    {(pausedByFacilitator || state.isFinished) && <span className="ml-1 text-amber-300">(paused)</span>}
                                                </div>
                                            </div>
                                            <div className="flex gap-1 flex-none">
                                                <Button onClick={firePresetStep} variant={presetView.waiting ? 'primary' : 'secondary'} className="h-8 px-2 text-[10px] uppercase font-bold" title="Apply the next step now">Next &rsaquo;</Button>
                                                <Button onClick={stopPreset} variant="outline" className="h-8 px-2 text-[10px] uppercase font-bold" title="Stop the preset (the patient stays as they are now)">Stop</Button>
                                            </div>
                                        </div>
                                        <div className="mt-1 h-1 bg-slate-800 rounded overflow-hidden"><div className="h-full bg-sky-500" style={{ width: `${Math.round((presetView.idx / presetView.total) * 100)}%` }}></div></div>
                                    </div>
                                )}
                                {!simple && <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {presetList.map(p => (
                                        <div key={p.id} className="relative">
                                            <button onClick={() => startPreset(p)} title={p.description}
                                                className={`w-full p-2 pr-6 rounded border text-left text-[11px] font-bold leading-tight min-h-[2.75rem] ${presetView && presetView.name === p.name ? 'bg-sky-700 border-sky-400 text-white' : 'bg-slate-700 border-slate-600 text-slate-200 hover:bg-slate-600'}`}>
                                                {p.name}
                                                <div className="text-[9px] font-normal text-slate-300">{p.steps.length} step{p.steps.length === 1 ? '' : 's'}{p.user ? ' \u00b7 saved' : ''}{p.steps.some(x => x.wait) ? ' \u00b7 waits for you' : ''}</div>
                                            </button>
                                            {p.user && <button aria-label={`Delete preset ${p.name}`} onClick={() => deletePreset(p)} className="absolute top-1 right-1 text-slate-400 hover:text-red-400"><Lucide icon="x" className="w-3 h-3"/></button>}
                                        </div>
                                    ))}
                                </div>}
                            </div>

                            {/* FULL RHYTHM REGISTRY. RG.SELECTABLE is the single shared registry from
                                data/rhythms.js, so this list can never disagree with the monitor, the
                                defibrillator's shockability logic or the arrest model. Arrest rhythms
                                are marked so the facilitator can see what will zero the obs. */}
                            {/* Not on a phone (Jake, 15 Nov 2026): Change Rhythm above opens the same list. */}
                            <div className="max-md:hidden" data-testid="quicksim-rhythm-list">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Select rhythm ({RG.SELECTABLE.length})</div>
                                </div>
                                {/* The precedence rule, documented in the Quick Sim pane where
                                    the HR-then-rhythm sequence is most commonly used. */}
                                <div className="text-[9px] text-slate-400 mb-2 leading-relaxed">Each rhythm has a typical rate, applied only when you have not set HR yourself. An HR you typed is kept across a rhythm change (the log says so); ARREST and ROSC reset it.</div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                                    {RG.SELECTABLE.map(r => {
                                        const isCur = state.rhythm === r;
                                        const arrest = RG.inArrest(r);
                                        return (
                                            <button key={r} onClick={() => pickRhythm(r)}
                                                title={`${RG.labelFor(r)}${RG.isShockable(r) ? ' — shockable' : ''}${RG.isPulseless(r) ? ' — pulseless' : ''}`}
                                                className={`p-2 rounded border text-left text-[11px] font-bold leading-tight min-h-[3rem] ${isCur ? 'bg-sky-700 border-sky-400 text-white' : arrest ? 'bg-red-950/40 border-red-800/70 text-red-200 hover:bg-red-900/40' : 'bg-slate-700 border-slate-600 text-slate-200 hover:bg-slate-600'}`}>
                                                {RG.labelFor(r)}
                                                <div className="mt-0.5 flex gap-1 flex-wrap">
                                                    {RG.isShockable(r) && <span className="text-[8px] uppercase tracking-wider px-1 rounded bg-red-900/70 border border-red-600 text-red-200">shock</span>}
                                                    {RG.isSyncCardiovertible(r) && <span className="text-[8px] uppercase tracking-wider px-1 rounded bg-amber-900/60 border border-amber-600 text-amber-200">sync</span>}
                                                    {RG.isPulseless(r) && <span className="text-[8px] uppercase tracking-wider px-1 rounded bg-slate-900 border border-slate-500 text-slate-300">pulseless</span>}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* EVENT LOG, inline rather than behind the log modal: with nothing else
                                competing for this pane there is room to keep it permanently visible. */}
                            <div>
                                <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-2 max-md:hidden">Event log ({state.log.length})</div>
                                {/* Phone: the log starts folded, with the latest entry on its header. */}
                                <button type="button" onClick={() => setPhoneLog(v => !v)} aria-expanded={phoneLog} data-testid="phone-log-toggle"
                                        className="md:hidden w-full flex items-center gap-1.5 text-left mb-1 min-w-0">
                                    <Lucide icon={phoneLog ? 'chevron-down' : 'chevron-right'} className="w-3.5 h-3.5 flex-none text-slate-400"/>
                                    <span className="text-[10px] uppercase tracking-widest text-slate-300 font-bold whitespace-nowrap flex-none">Event log ({state.log.length})</span>
                                    {!phoneLog && state.log.length > 0 && <span className="text-[11px] text-slate-400 truncate min-w-0">{state.log[state.log.length - 1].msg}</span>}
                                </button>
                                <div className={`${phoneLog ? '' : 'max-md:hidden '}bg-slate-900 border border-slate-700 rounded p-2 font-mono text-[11px] space-y-1 max-h-72 max-md:max-h-48 overflow-y-auto`}>
                                    {state.log.length === 0 && <div className="text-slate-400 text-center py-4">Nothing logged yet. Attach monitoring, press START, then change the obs or the rhythm.</div>}
                                    {state.log.slice().reverse().map((entry, i) => (
                                        <div key={i} className={`flex gap-3 border-b border-slate-800 last:border-0 pb-0.5 ${entry.flagged ? 'bg-amber-900/20 -mx-1 px-1 rounded' : ''}`}>
                                            <span className="text-slate-400 w-12 flex-shrink-0">{entry.simTime}</span>
                                            <span className={`flex-grow ${entry.type==='danger' ? 'text-red-400 font-bold' : entry.type==='warning' ? 'text-amber-300 font-bold' : entry.type==='success' ? 'text-emerald-400 font-bold' : 'text-slate-300'}`}>{entry.msg}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className={`bg-slate-900 p-3 border-t border-slate-700 flex flex-wrap gap-2 ${phoneLog ? '' : 'max-md:hidden'}`}>
                            <input type="text" ref={quickSim ? quickBoxRef : undefined} aria-label="Add a note to the log" className="bg-slate-800 border border-slate-600 rounded px-4 h-10 text-sm flex-1 min-w-[10rem] text-white focus:border-amber-500 outline-none" placeholder="Add a note to the log" value={customLog} onChange={e=>setCustomLog(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submitCustomLog(false); }} />
                            <Button onClick={() => submitCustomLog(true)} disabled={!customLog.trim()} variant="secondary" className="h-10 w-24 max-md:w-auto max-md:px-2 shrink-0 text-amber-500 border-amber-500/30"><Lucide icon="flag" className="w-4 h-4 mr-1"/> Flag</Button>
                            <Button onClick={() => submitCustomLog(false)} disabled={!customLog.trim()} variant="secondary" className="h-10 w-24 max-md:w-auto max-md:px-2 shrink-0">Add Log</Button>
                        </div>
                    </div>
                    ) : (
                    <div className="flex-1 min-w-0 flex flex-col bg-slate-800 rounded border border-slate-700 md:overflow-hidden [@media(max-height:500px)]:overflow-visible relative">
                        {searchTerm.length > 0 && searchResults.length > 0 && (
                            <div className="absolute top-[64px] left-2 right-2 bg-slate-800 border border-slate-600 rounded shadow-2xl z-40 max-h-64 overflow-y-auto">
                                {searchResults.map(key => (
                                    <button key={key} onClick={() => { applyIntervention(key); setSearchTerm(""); setSearchResults([]); }} className="w-full text-left p-3 hover:bg-slate-700 border-b border-slate-700 last:border-0 flex justify-between items-center group">
                                        <span className="font-bold text-sky-400">{INTERVENTIONS[key].label}{INTERVENTIONS[key].route && INTERVENTIONS[key].route !== 'n/a' ? <span className="ml-2 text-[10px] font-normal text-slate-400 uppercase tracking-wide">{INTERVENTIONS[key].route}</span> : null}</span>
                                        <span className="text-xs text-slate-400 uppercase">{INTERVENTIONS[key].category}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* Search only. Trend Better/Worse live with the deterioration setting
                            (Patient condition), and notes are added in the event log below. */}
                        <div className="bg-slate-900 p-2 border-b border-slate-700">
                            <input type="text" ref={quickSim ? undefined : quickBoxRef} aria-label="Search interventions" className="w-full bg-slate-800 border border-slate-600 rounded px-4 h-11 text-base text-white focus:border-sky-500 outline-none" placeholder="Log what the team did: type, then Enter (e.g. adren, IM)   /" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}
                                onKeyDown={e => {
                                    // Enter gives the top match, as a tap on it would; Escape clears the box.
                                    if (e.key === 'Enter' && searchResults.length) { e.preventDefault(); applyIntervention(searchResults[0]); setSearchTerm(""); setSearchResults([]); }
                                    if (e.key === 'Escape') { setSearchTerm(""); setSearchResults([]); e.currentTarget.blur(); }
                                }} />
                        </div>

                        {/* Wraps at every width: as a horizontal scroller, Investigations, Voice and
                            Assessment were off-screen at 1024 px with no cue that the row scrolled. */}
                        <div className="flex flex-wrap bg-slate-900 border-b border-slate-700">
                             {['Common', 'Drugs', 'Airway', 'Breathing', 'Circulation', 'Procedures', 'Investigations', 'Voice', 'Assessment'].map(cat => (
                                 <button key={cat} onClick={() => setActiveTab(cat)} className={`px-2 md:px-4 min-h-[44px] text-[13px] font-bold uppercase tracking-wide transition-colors whitespace-nowrap ${activeTab === cat ? 'bg-slate-800 text-sky-400 border-t-2 border-sky-400' : 'text-slate-400 hover:text-slate-300'} ${cat === 'Assessment' ? 'md:ml-auto border-l border-slate-700 text-amber-400' : ''}`}>{cat}</button>
                             ))}
                        </div>
                        
                        <div className="md:flex-1 p-3 md:overflow-y-auto [@media(max-height:500px)]:overflow-visible bg-slate-800 relative">
                            {activeTab === 'Assessment' ? (
                                <div className="space-y-4 p-2">
                                    <div className="bg-sky-900/20 border border-sky-500/30 p-4 rounded-lg">
                                        <h3 className="text-sm font-bold text-sky-400 uppercase mb-2 flex items-center gap-2"><Lucide icon="clipboard-check" className="w-4 h-4"/> Live Skills Checklist</h3>
                                        <p className="text-xs text-slate-400 mb-4">Mark skills as observed (Green) or needs improvement (Red). This data will appear in the debrief.</p>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            {Object.keys(assessments).map(skill => (
                                                <div key={skill} className="flex items-center justify-between bg-slate-900 p-3 rounded border border-slate-700">
                                                    <span className="text-sm font-bold text-slate-200">{skill}</span>
                                                    <div className="flex gap-2">
                                                        <button aria-label={`Mark ${skill} as needing improvement`} onClick={()=>setAssessments({...assessments, [skill]: false})} className={`p-2 rounded border ${assessments[skill] === false ? 'bg-red-600 border-red-500 text-white' : 'bg-slate-800 border-slate-600 text-slate-400'}`}><Lucide icon="x" className="w-4 h-4"/></button>
                                                        <button aria-label={`Mark ${skill} as achieved`} onClick={()=>setAssessments({...assessments, [skill]: true})} className={`p-2 rounded border ${assessments[skill] === true ? 'bg-emerald-600 border-emerald-500 text-white' : 'bg-slate-800 border-slate-600 text-slate-400'}`}><Lucide icon="check" className="w-4 h-4"/></button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            ) : activeTab === 'Voice' ? (
                                renderVoicePanel()
                            ) : activeTab === 'Investigations' ? (
                                <>
                                {window.InvResults && (
                                    <Section id="invResults" tone="card" title="What the monitor buttons give" defaultOpen={true}
                                             summary={invChangedSummary(scenario)} className="mb-3">
                                        <window.InvResults.LiveResults sim={sim} addLogEntry={addLogEntry} onClear={clearCourseImage} />
                                    </Section>
                                )}
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                    <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Send a result to the monitor</div>
                                    {/* How long a blood gas takes to reach the monitor (the analyser's run). */}
                                    <label className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-400 font-bold">
                                        Gases arrive
                                        <select data-testid="gas-delay" value={String(gasDelay)} onChange={e => setGasDelay(Number(e.target.value))}
                                                className="bg-slate-800 border border-slate-600 rounded px-1 py-0.5 text-[11px] text-slate-200 normal-case tracking-normal">
                                            <option value="0">at once</option>
                                            <option value="60">after 1 min</option>
                                            <option value="120">after 2 min</option>
                                            <option value="180">after 3 min</option>
                                        </select>
                                    </label>
                                </div>
                                <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] max-sm:grid-cols-2 gap-2">
                                    {['ECG', 'VBG', 'ABG', 'CBG', 'X-ray', 'Urine', 'POCUS', 'CT'].map(type => {
                                        const left = gasLeft(type);
                                        const name = type === 'CBG' ? 'capillary gas' : type;
                                        // ABG and the capillary gas go straight off (they follow the VBG result above).
                                        const direct = type === 'ABG' || type === 'CBG';
                                        return (
                                            <Button key={type} data-testid={`send-${type}`} onClick={() => (direct ? sendResult(type) : handleInvClick(type))}
                                                    title={left ? `Waiting on the analyser (${left} left). Press to show it on the monitor now.` : direct ? `Sends the ${type === 'ABG' ? 'arterial' : 'capillary'} gas, worked out from the patient now. It follows the VBG result above.` : undefined}
                                                    variant={left ? 'warning' : 'outline'} className="h-14 flex flex-col items-center justify-center gap-1">
                                                <Lucide icon={left ? 'clock' : 'activity'} className={`w-4 h-4 ${left ? 'text-white' : 'text-sky-400'}`}/>
                                                <span className="text-xs font-bold">{left ? `Show ${name} now (${left})` : `Send ${name}`}</span>
                                            </Button>
                                        );
                                    })}
                                </div>
                                </>
                            ) : activeTab === 'Drugs' ? (
                                renderDrugsTab()
                            ) : (
                                <>
                                    {scenario.recommendedActions && scenario.recommendedActions.length > 0 && activeTab === 'Common' && (
                                        <div className="mb-4 p-4 max-md:p-2 max-md:mb-2 bg-amber-900/20 border-2 border-amber-500 rounded-lg shadow-lg">
                                            <h4 className="text-sm font-bold text-amber-400 uppercase mb-3 max-md:mb-2 flex items-center gap-2"><Lucide icon="check-circle" className="w-4 h-4"/> Recommended Actions</h4>
                                            <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] max-sm:grid-cols-2 gap-3 max-md:gap-2">
                                                {scenario.recommendedActions.map(key => {
                                                    if (!INTERVENTIONS[key]) return null;
                                                    return renderActionBtn(key);
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* The Common list leaves out what the Recommended actions box above
                                        already shows, so nothing appears twice. */}
                                    <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] max-sm:grid-cols-2 gap-2">
                                        {getInterventionsByCat(activeTab)
                                            .filter(key => !(activeTab === 'Common' && (scenario.recommendedActions || []).indexOf(key) !== -1))
                                            .map(key => renderActionBtn(key))}
                                    </div>
                                    {scenario.customActions && scenario.customActions.length > 0 && activeTab === 'Common' && (
                                        <div className="mt-4 p-4 bg-sky-900/20 border-2 border-sky-500 rounded-lg shadow-lg">
                                            <h4 className="text-sm font-bold text-sky-400 uppercase mb-3 flex items-center gap-2"><Lucide icon="settings" className="w-4 h-4"/> Scenario Actions</h4>
                                            <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] max-sm:grid-cols-2 gap-3">
                                                {scenario.customActions.map((action, idx) => (
                                                    <button key={idx} onClick={() => addLogEntry(action, 'action')} className="h-14 p-2 rounded text-left bg-sky-900/30 hover:bg-sky-800/50 border border-sky-600 flex items-center text-xs font-bold text-sky-300">{action}</button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>

                        {/* EVENT LOG, always on screen: the latest entries (newest first), flag any of
                            them for the debrief, and add a note. The full log is in Tools. */}
                        <div className="flex-none border-t border-slate-700 bg-slate-900" data-testid="event-log">
                            <Section key={panel.isWide ? 'eventLog' : 'eventLogPhone'} id={panel.isWide ? 'eventLog' : 'eventLogPhone'} remember={panel.isWide} title={`Event log (${state.log.length})`} summary={state.log.length ? state.log[state.log.length - 1].msg : 'Nothing logged yet'} defaultOpen={panel.isWide && (typeof window === 'undefined' || window.innerHeight >= 900)} className="border-0 rounded-none bg-slate-900"
                                right={<button type="button" onClick={() => setShowLogModal(true)} className="text-[10px] uppercase font-bold text-sky-400 hover:text-sky-200 flex-none">Full log</button>}>
                                <div className="font-mono text-[11px] space-y-0.5 max-h-[18vh] min-h-[3rem] overflow-y-auto mb-2 pr-1">
                                    {state.log.length === 0 && <div className="text-slate-400 py-2">Nothing logged yet.</div>}
                                    {state.log.map((entry, i) => ({ entry, i })).reverse().slice(0, 60).map(({ entry, i }) => (
                                        <div key={i} className={`flex gap-2 items-start ${entry.flagged ? 'bg-amber-900/20 rounded' : ''}`}>
                                            <button type="button" aria-label={`${entry.flagged ? 'Unflag' : 'Flag'} log entry at ${entry.simTime}`} onClick={() => sim.dispatch({type: 'TOGGLE_FLAG', payload: i})} className={`flex-none mt-0.5 [@media(pointer:coarse)]:mt-0 [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:items-center [@media(pointer:coarse)]:justify-center ${entry.flagged ? 'text-amber-500' : 'text-slate-500 hover:text-amber-500'}`}><Lucide icon="flag" className="w-3 h-3 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4"/></button>
                                            <span className="text-slate-400 w-11 flex-none" title={entry.time ? `Clock time ${entry.time}` : undefined}>{entry.simTime}</span>
                                            <span title={entry.msg} className={`flex-1 min-w-0 line-clamp-2 ${entry.type==='danger' ? 'text-red-400 font-bold' : entry.type==='warning' ? 'text-amber-300' : entry.type==='success' ? 'text-emerald-400' : 'text-slate-300'}`}>{entry.msg}</span>
                                        </div>
                                    ))}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <input type="text" aria-label="Note for the log" className="bg-slate-800 border border-slate-600 rounded px-3 h-9 text-sm flex-1 min-w-[8rem] text-white focus:border-amber-500 outline-none" placeholder="Add a note" value={customLog} onChange={e=>setCustomLog(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submitCustomLog(false); }} />
                                    <Button onClick={() => submitCustomLog(true)} disabled={!customLog.trim()} variant="secondary" className="h-9 px-3 shrink-0 text-amber-500 border-amber-500/30"><Lucide icon="flag" className="w-4 h-4 mr-1"/> Flag</Button>
                                    <Button onClick={() => submitCustomLog(false)} disabled={!customLog.trim()} variant="secondary" className="h-9 px-3 shrink-0">Add note</Button>
                                </div>
                            </Section>
                        </div>
                    </div>
                    )}
                    </div>
                </div>

                {showLogModal && (
                    <Modal label="Simulation log" onClose={()=>setShowLogModal(false)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-2xl shadow-2xl h-[80vh] flex flex-col">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-lg font-bold text-white uppercase tracking-wider">Simulation Log</h3>
                                <Button onClick={()=>setShowLogModal(false)} size="sm" variant="outline">Close</Button>
                            </div>
                            <div className="flex-1 overflow-y-auto bg-slate-900 p-4 rounded border border-slate-700 font-mono text-sm space-y-2">
                                {state.log.map((entry, i) => (
                                    <div key={i} className={`flex gap-4 border-b border-slate-800 pb-1 items-center ${entry.flagged ? 'bg-amber-900/20 -mx-2 px-2' : ''}`}>
                                        <button aria-label={`${entry.flagged ? 'Unflag' : 'Flag'} log entry at ${entry.simTime}`} onClick={() => sim.dispatch({type: 'TOGGLE_FLAG', payload: i})} className={`flex-none [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:items-center [@media(pointer:coarse)]:justify-center text-slate-400 hover:text-amber-500 transition-colors ${entry.flagged ? 'text-amber-500' : ''}`}><Lucide icon="flag" className="w-4 h-4"/></button>
                                        <span className="text-slate-400 w-20 flex-shrink-0">{entry.simTime}</span>
                                        <span className={`flex-grow ${entry.type==='danger' ? 'text-red-400 font-bold' : entry.type==='warning' ? 'text-amber-300 font-bold' : entry.type==='success' ? 'text-emerald-400 font-bold' : 'text-slate-300'}`}>{entry.msg}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </Modal>
                )}
                
                {showNIBPModal && (
                    <Modal label="NIBP control" onClose={()=>setShowNIBPModal(false)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-sm shadow-2xl">
                             <h3 className="text-lg font-bold text-white mb-1 uppercase tracking-wider">Manual NIBP reading</h3>
                             <p className="text-[10px] text-slate-400 mb-4">Shows this one reading on the team's NIBP without changing the patient's BP — the next cuff cycle measures the real value again. To change the patient's BP, use the BP tile.</p>
                             <div className="space-y-4">
                                <div><label className="text-xs text-slate-400 font-bold uppercase">Systolic</label><input aria-label="Systolic" type="number" value={nibpSys} onChange={e=>setNibpSys(e.target.value)} className="w-full bg-slate-900 border border-slate-500 rounded p-3 text-xl font-mono text-white text-center font-bold" /></div>
                                <div><label className="text-xs text-slate-400 font-bold uppercase">Diastolic</label><input aria-label="Diastolic" type="number" value={nibpDia} onChange={e=>setNibpDia(e.target.value)} className="w-full bg-slate-900 border border-slate-500 rounded p-3 text-xl font-mono text-white text-center font-bold" /></div>
                                {nibpError && <div className="bg-red-900/30 border border-red-600 rounded p-2 text-red-200 text-xs font-bold text-center">{nibpError}</div>}
                                <div className="grid grid-cols-2 gap-2">
                                    <Button onClick={() => { if (nibpError) return; sim.dispatch({type: 'SET_NIBP', payload: {sys: parseFloat(nibpSys), dia: parseFloat(nibpDia)}}); setShowNIBPModal(false); addLogEntry(`NIBP Manual: ${nibpSys}/${nibpDia}`, 'manual'); }} variant="primary" disabled={!!nibpError} className={`h-12 text-sm ${nibpError ? 'opacity-40 cursor-not-allowed' : ''}`}>Send Value</Button>
                                    <Button onClick={() => { triggerNIBP(); setShowNIBPModal(false); }} variant="warning" className="h-12 text-sm">Cycle Cuff</Button>
                                </div>
                                <Button onClick={()=>setShowNIBPModal(false)} variant="outline" className="w-full">Cancel</Button>
                             </div>
                        </div>
                    </Modal>
                )}

                {invModal && (
                    <Modal label="Investigation result" onClose={dismissInv}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-lg shadow-2xl h-[90vh] flex flex-col">
                             <div className="flex justify-between items-center mb-4">
                                <div className="min-w-0">
                                    <h3 className="text-lg font-bold text-white uppercase tracking-wider">Choose {invModal} result</h3>
                                    <p className="text-[11px] text-slate-400">Nothing has been sent yet. Pick a finding (or type one) and it goes to the student monitor.</p>
                                </div>
                                <button aria-label="Dismiss without sending" onClick={dismissInv} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                             </div>
                             
                             <div className="space-y-4 overflow-y-auto flex-grow pr-2">
                                 <div className="grid grid-cols-2 gap-2">
                                     <Button onClick={()=>{ sendResult(invModal, null, { normal: true, hideReport: !invWithReport }); setInvModal(null); }} variant="secondary" title="A normal result for this patient, with its picture (the 12-lead is drawn from the current rhythm).">Normal</Button>
                                     <Button onClick={()=>sendScenarioDefault(invModal)} variant="secondary" title="Sends this scenario's own result (shown below).">Scenario Finding</Button>
                                 </div>
                                 {(() => {
                                     const pv = scenarioResultPreview(invModal);
                                     if (!pv || (!pv.text && !pv.image)) return null;
                                     const img = pv.image && INV ? INV.imageFor(pv.image) : null;
                                     return (
                                         <div className="bg-slate-900 border border-slate-700 rounded p-2 flex gap-2 items-start" data-testid="inv-scenario-preview">
                                             {img && <img src={img.src} alt="" className="w-20 h-16 object-cover rounded flex-none bg-white" />}
                                             <div className="text-[11px] text-slate-300 leading-snug"><b className="text-slate-100">Scenario finding:</b> {pv.text || 'Image only.'}{pv.ecgImageNotFitting && <span className="block text-amber-300 mt-0.5">The real ECG for this scenario no longer matches the current rhythm, so the monitor will draw the 12-lead from the live rhythm instead.</span>}</div>
                                         </div>
                                     );
                                 })()}
                                 {courseMedia.some(m => m.type === invModal) && (
                                     <div data-testid="inv-course-media">
                                        <label className="text-xs text-purple-300 font-bold uppercase mb-2 block">Course images ({MSX.courseOf(scenario)})</label>
                                        <div className="grid grid-cols-1 gap-1.5">
                                            {courseMedia.filter(m => m.type === invModal).map((m, i) => (
                                                <button key={`${m.image}-${i}`} type="button" onClick={async () => { await showCourseImage(m, invWithReport); setInvModal(null); }}
                                                        className="text-left px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs text-slate-100 rounded border border-purple-500/50">
                                                    <b>{m.label || m.type}</b>{m.caption ? `: ${m.caption}` : ''}
                                                </button>
                                            ))}
                                        </div>
                                     </div>
                                 )}
                                 {INV && INV.FINDINGS[invModal] && (
                                     <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                                         <input type="checkbox" checked={invWithReport} onChange={e => setInvWithReport(e.target.checked)} />
                                         Show the written report with the image (untick to show the image alone, for the team to interpret)
                                     </label>
                                 )}
                                 {INV && INV.FINDINGS[invModal] && (
                                     <div>
                                        <label className="text-xs text-slate-400 font-bold uppercase mb-2 block">Results with a real image</label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-testid="inv-library">
                                            {INV.FINDINGS[invModal].filter(f => f.image).map(f => {
                                                const img = INV.imageFor(f.image);
                                                return (
                                                    <button key={f.id} type="button" onClick={() => sendInv(invModal, f.report, f.image)} title={f.report}
                                                            className="text-left flex gap-2 items-center p-1.5 bg-slate-700 hover:bg-slate-600 rounded border border-slate-600">
                                                        <img src={img.src} alt="" className="w-14 h-11 object-cover rounded flex-none bg-white" loading="lazy" />
                                                        <span className="text-xs text-slate-100 leading-tight">{f.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        {INV.FINDINGS[invModal].some(f => !f.image) && (
                                            <>
                                                <label className="text-xs text-slate-400 font-bold uppercase mt-3 mb-2 block">More results (written report only)</label>
                                                <div className="grid grid-cols-1 gap-1.5">
                                                    {INV.FINDINGS[invModal].filter(f => !f.image).map(f => (
                                                        <button key={f.id} type="button" onClick={() => sendInv(invModal, f.report)} title={f.report} className="text-left px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs text-slate-200 rounded border border-slate-600">{f.label}</button>
                                                    ))}
                                                </div>
                                            </>
                                        )}
                                     </div>
                                 )}
                                 
                                 {PREDEFINED_FINDINGS[invModal] && (
                                     <div>
                                        <label className="text-xs text-slate-400 font-bold uppercase mb-2 block">Other quick results (text)</label>
                                        <div className="grid grid-cols-1 gap-2">
                                            {PREDEFINED_FINDINGS[invModal].map(finding => (
                                                <button key={finding} onClick={()=>sendInv(invModal, finding)} className="text-left px-3 py-2 bg-slate-700 hover:bg-slate-600 text-sm text-slate-200 rounded border border-slate-600 transition-colors">{finding}</button>
                                            ))}
                                        </div>
                                     </div>
                                 )}

                                 {(invModal === 'X-ray' || invModal === 'CT') && scenario.customImages && scenario.customImages[invModal === 'X-ray' ? 'xray' : 'ct'] && (
                                     <div>
                                         <label className="text-xs text-slate-400 font-bold uppercase mb-1 block">Scenario Image</label>
                                         {window.safeLink(scenario.customImages[invModal === 'X-ray' ? 'xray' : 'ct'])
                                             ? <a href={window.safeLink(scenario.customImages[invModal === 'X-ray' ? 'xray' : 'ct'])} target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:text-sky-300 underline text-sm break-all">{scenario.customImages[invModal === 'X-ray' ? 'xray' : 'ct']}</a>
                                             : <span className="text-slate-300 text-sm break-all">{String(scenario.customImages[invModal === 'X-ray' ? 'xray' : 'ct'])}</span>}
                                     </div>
                                 )}

                                 <div>
                                    <label className="text-xs text-slate-400 font-bold uppercase mb-1 block">Custom Finding</label>
                                    <textarea value={invCustomText} onChange={e=>setInvCustomText(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm h-20" placeholder="Type custom finding here..."></textarea>
                                    <Button onClick={()=>sendInv(invModal, invCustomText)} variant="primary" className="w-full mt-2" disabled={!invCustomText.trim()}>Send Custom</Button>
                                 </div>
                             </div>
                             <div className="border-t border-slate-700 pt-4 mt-2 flex-shrink-0 grid grid-cols-2 gap-2">
                                 <Button onClick={dismissInv} variant="outline" className="w-full">Cancel (send nothing)</Button>
                                 <Button onClick={clearInvOnMonitor} variant="danger" className="w-full">Clear result on monitor</Button>
                             </div>
                        </div>
                    </Modal>
                )}
                
                {modalVital && (
                    <Modal label="Vital control" onClose={()=>setModalVital(null)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-sm shadow-2xl">
                            <h3 className="text-lg font-bold text-white mb-4 uppercase tracking-wider">Set {VITAL_NAMES[modalVital] || modalVital}</h3>
                            {/* Enter confirms from either field, so a value can be typed and sent without the mouse. */}
                            <div className="space-y-4" onKeyDown={e => { if (e.key === 'Enter' && e.target && e.target.type === 'number') { e.preventDefault(); confirmVitalUpdate(false); } }}>
                                <div><label className="text-xs text-slate-400 font-bold uppercase">{modalVital === 'bp' ? 'Systolic' : modalVital === 'gcs' ? 'Total (type it, or pick E, V and M below)' : 'Target'}</label><input aria-label={modalVital === 'bp' ? 'Systolic' : (VITAL_NAMES[modalVital] || 'Target')} type="number" step={modalVital === 'ph' ? 0.01 : (modalVital === 'temp' || modalVital === 'etco2' || modalVital === 'bm' || modalVital === 'k') ? 0.1 : 1} value={modalTarget} onChange={e=>{ setModalTarget(e.target.value); if (modalVital === 'gcs') { const t = Math.round(parseFloat(e.target.value)); setGcsParts(t >= 3 && t <= 15 ? gcsSplit(t) : null); } }} onFocus={e => e.target.select()} className="w-full bg-slate-900 border border-slate-500 rounded p-3 text-xl font-mono text-white text-center font-bold" autoFocus={!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)} /></div>
                                {/* Steppers: change the value without the on-screen keyboard (a tablet held in one hand). */}
                                {(() => {
                                    const STEPS = { hr: [-10, -5, 5, 10], bp: [-10, -5, 5, 10], spO2: [-5, -1, 1, 5], rr: [-4, -2, 2, 4], temp: [-0.5, -0.1, 0.1, 0.5], gcs: [-2, -1, 1, 2], bm: [-2, -0.5, 0.5, 2], etco2: [-1, -0.5, 0.5, 1], k: [-0.5, -0.1, 0.1, 0.5], ph: [-0.05, -0.01, 0.01, 0.05] };
                                    const steps = STEPS[modalVital];
                                    if (!steps) return null;
                                    const dp = modalVital === 'ph' ? 2 : (['temp', 'etco2', 'bm', 'k'].includes(modalVital) ? 1 : 0);
                                    const bump = (d) => {
                                        const cur = parseFloat(modalTarget);
                                        const base = Number.isFinite(cur) ? cur : (Number.isFinite(vitals[modalVital]) ? vitals[modalVital] : 0);
                                        let v = Math.round((base + d) * Math.pow(10, dp)) / Math.pow(10, dp);
                                        if (modalVital === 'gcs') v = Math.max(3, Math.min(15, v));
                                        if (modalVital === 'spO2') v = Math.max(0, Math.min(100, v));
                                        if (v < 0) v = 0;
                                        const txt = v.toFixed(dp);
                                        setModalTarget(txt);
                                        if (modalVital === 'gcs') setGcsParts(gcsSplit(Math.round(v)));
                                        if (modalVital === 'bp' && Number.isFinite(parseFloat(modalTarget2))) setModalTarget2(String(Math.max(0, Math.round(parseFloat(modalTarget2) + d * 0.6))));
                                    };
                                    return (
                                        <>
                                        <div className="grid grid-cols-4 gap-1" data-testid="vital-steppers">
                                            {steps.map(d => (
                                                <button key={d} type="button" onClick={() => bump(d)} aria-label={`${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}`}
                                                        className={`min-h-[44px] rounded border font-mono font-bold text-base ${d < 0 ? 'bg-slate-900 border-slate-500 text-sky-200 hover:bg-slate-700' : 'bg-slate-900 border-slate-500 text-amber-200 hover:bg-slate-700'}`}>
                                                    {d > 0 ? '+' : '\u2212'}{Math.abs(d)}
                                                </button>
                                            ))}
                                        </div>
                                        {/* Quick values: one tap to a common target, no keyboard. */}
                                        {(() => {
                                            const PRESETS = { hr: [40, 60, 100, 140, 180], spO2: [80, 88, 92, 96, 99], rr: [8, 16, 24, 32, 40], bp: [60, 80, 100, 120, 160], gcs: [3, 8, 12, 14, 15], etco2: [2, 3.5, 4.5, 6, 8], bm: [2, 4, 6, 12, 25], temp: [34, 36.5, 37.5, 38.5, 40] };
                                            const vals = PRESETS[modalVital];
                                            if (!vals) return null;
                                            return (
                                                <div className="grid grid-cols-5 gap-1 mt-1" data-testid="vital-presets">
                                                    {vals.map(v => (
                                                        <button key={v} type="button" aria-label={`Set to ${v}`} onClick={() => {
                                                                const txt = v.toFixed(dp); setModalTarget(txt);
                                                                if (modalVital === 'gcs') setGcsParts(gcsSplit(v));
                                                                if (modalVital === 'bp') setModalTarget2(String(Math.max(20, Math.round(v * 0.6))));
                                                            }}
                                                            className={`min-h-[44px] rounded border font-mono text-sm font-bold ${String(modalTarget) === v.toFixed(dp) ? 'bg-sky-700 border-sky-300 text-white' : 'bg-slate-700 border-slate-500 text-slate-100 hover:bg-slate-600'}`}>
                                                            {v}
                                                        </button>
                                                    ))}
                                                </div>
                                            );
                                        })()}
                                        </>
                                    );
                                })()}
                                {modalVital === 'gcs' && (
                                    <div data-testid="gcs-parts" className="space-y-2">
                                        {['e', 'v', 'm'].map(k => (
                                            <div key={k} role="group" aria-label={GCS_SCALE[k].label}>
                                                <div className="text-xs text-slate-400 font-bold uppercase mb-1">{GCS_SCALE[k].label}{gcsParts ? <span className="text-white ml-1">{gcsParts[k]}</span> : null}</div>
                                                <div className="grid grid-cols-3 gap-1">
                                                    {GCS_SCALE[k].options.map(([n, txt]) => (
                                                        <button key={n} type="button" onClick={() => pickGcsPart(k, n)} aria-pressed={!!gcsParts && gcsParts[k] === n} aria-label={`${k.toUpperCase()}${n} ${txt}`}
                                                                className={`p-1.5 rounded border text-[11px] font-bold leading-tight ${gcsParts && gcsParts[k] === n ? 'bg-sky-700 border-sky-400 text-white' : 'bg-slate-700 border-slate-600 text-slate-300'}`}>
                                                            {n} <span className="font-normal">{txt}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                        {gcsParts && <div className="text-xs text-slate-300 text-center font-mono" data-testid="gcs-parts-total">{gcsPartsLabel(gcsParts)} = {gcsParts.e + gcsParts.v + gcsParts.m}</div>}
                                    </div>
                                )}
                                {modalVital === 'bp' && <div><label className="text-xs text-slate-400 font-bold uppercase">Diastolic</label><input aria-label="Diastolic" type="number" value={modalTarget2} onChange={e=>setModalTarget2(e.target.value)} onFocus={e => e.target.select()} className="w-full bg-slate-900 border border-slate-500 rounded p-3 text-xl font-mono text-white text-center font-bold" /></div>}
                                
                                {modalVital === 'etco2' && (
                                    <div>
                                        {/* The capnogram shape is now scaled by the
                                            engine's obstruction severity, so the default is AUTO: an
                                            asthmatic with a silent chest shows a shark fin without the
                                            facilitator having to find this menu, and the fin flattens as
                                            bronchodilators take effect. The two override buttons keep
                                            Wave 5 facilitator supremacy in both directions. */}
                                        <label className="text-xs text-slate-400 font-bold uppercase mb-2 block">Capnogram shape</label>
                                        <div className="grid grid-cols-3 gap-2">
                                            <button onClick={()=>setEtco2Shape('normal')} title="Follow the patient: the scenario's bronchospasm severity shapes the trace and treatment normalises it." className={`p-2 rounded border text-xs font-bold ${etco2Shape==='normal' ? 'bg-sky-600 border-sky-500 text-white' : 'bg-slate-700 border-slate-600 text-slate-300'}`}>Auto</button>
                                            <button onClick={()=>setEtco2Shape('bronchospastic')} title="Force a severe shark fin regardless of the model." className={`p-2 rounded border text-xs font-bold ${etco2Shape==='bronchospastic' ? 'bg-sky-600 border-sky-500 text-white' : 'bg-slate-700 border-slate-600 text-slate-300'}`}>Obstructive</button>
                                            <button onClick={()=>setEtco2Shape('nonobstructive')} title="Force a normal square capnogram regardless of the model." className={`p-2 rounded border text-xs font-bold ${etco2Shape==='nonobstructive' ? 'bg-sky-600 border-sky-500 text-white' : 'bg-slate-700 border-slate-600 text-slate-300'}`}>Force normal</button>
                                            <button onClick={()=>setEtco2Shape('rebreathing')} title="Rebreathing: the baseline does not return to zero on inspiration (exhausted soda lime, inadequate fresh gas flow, faulty valve)." className={`p-2 rounded border text-xs font-bold ${etco2Shape==='rebreathing' ? 'bg-sky-600 border-sky-500 text-white' : 'bg-slate-700 border-slate-600 text-slate-300'}`}>Rebreathing</button>
                                            <button onClick={()=>setEtco2Shape('curare')} title="Curare cleft: a notch in the plateau from a spontaneous breath against the ventilator (neuromuscular block wearing off)." className={`p-2 rounded border text-xs font-bold ${etco2Shape==='curare' ? 'bg-sky-600 border-sky-500 text-white' : 'bg-slate-700 border-slate-600 text-slate-300'}`}>Curare cleft</button>
                                        </div>
                                        <div className="text-[10px] text-slate-400 mt-2 leading-relaxed">No waveform at all (apnoea, oesophageal tube, disconnection) shows by itself when nothing is ventilating the patient; during CPR the trace is low with compression ripples.</div>
                                        <div className="text-[10px] text-slate-400 mt-2 font-mono">
                                            obstruction {Math.round(capnoSeverity * 100)}% · {obstruction.band}
                                            {obstruction.relief > 0 ? ` \u00b7 bronchodilator relief ${Math.round(obstruction.relief * 100)}%` : ''}
                                            {obstruction.source ? ` \u00b7 ${obstruction.source}` : ''}
                                        </div>
                                    </div>
                                )}

                                {/* How the trace LOOKS (data/screens/traceoptions.js): ECG artefact, pleth, arterial line. */}
                                {window.TraceVariations && (modalVital === 'hr' || modalVital === 'spO2' || modalVital === 'bp') && (
                                    <window.TraceVariations kind={modalVital} sim={sim} noise={state.noise} hasArt={!!sensors.art} hasSpo2={!!sensors.spo2} hasEcg={!!sensors.ecg} />
                                )}
                                {modalVital === 'bp' && (
                                    <div className="bg-slate-900 border border-slate-700 rounded p-2 text-[10px] text-slate-400 leading-relaxed">
                                        {!sensors.nibp && !sensors.art
                                            ? <span><b className="text-amber-300">No NIBP cuff or arterial line attached</b> — the team will not see this until one is attached and measures.</span>
                                            : <span>{sensors.art ? 'The arterial line follows this live. ' : ''}{sensors.nibp ? <>The room monitor keeps showing the last cuff reading{state.nibp && state.nibp.sys ? <> (<b className="text-slate-200">{Math.round(state.nibp.sys)}/{Math.round(state.nibp.dia)}</b>)</> : null} until the cuff next cycles: the team's press, yours, or the auto timer{state.nibp && state.nibp.mode === 'auto' ? <> (<b className="text-emerald-300">auto is on</b>)</> : null}.</> : ''}</span>}
                                    </div>
                                )}
                                {/* The rule, stated where the facilitator sets the value. */}
                                {modalVital === 'hr' && (
                                    <div className="bg-slate-900 border border-slate-700 rounded p-2 text-[10px] text-slate-400 leading-relaxed">
                                        <b className="text-slate-200">Your value wins.</b> A later rhythm change will <b>not</b> overwrite an HR you set here — it keeps your number and says so in the log. Only ARREST and ROSC reset it, because those define a new baseline. Set HR here again at any time to change it.
                                    </div>
                                )}
                                {/* Kept in view at the bottom: on a 768 px laptop the Set buttons used to start below the
                                    window edge (review 2 Jan 2027). */}
                                <div className="sticky bottom-0 z-10 -mx-6 px-6 pt-2 pb-6 -mb-6 rounded-b-lg shadow-[0_-8px_16px_rgba(15,23,42,0.9)] bg-slate-800 border-t border-slate-700 space-y-2" data-testid="vital-confirm-bar">
                                {/* Get there sits in the pinned bar too: below it, it was hidden on a 768 px laptop (manual sims review EDU10). */}
                                <div>
                                    <label className="text-xs text-slate-400 font-bold uppercase mb-1 block">Get there</label>
                                    <div className="grid grid-cols-4 gap-1">
                                        {[[0, 'Now'], [30, '30 s'], [120, '2 min'], [300, '5 min']].map(([d, lbl]) => <button key={d} onClick={()=>setTrendDuration(d)} aria-pressed={trendDuration===d} className={`p-2 rounded text-[11px] font-bold border ${trendDuration===d ? 'bg-sky-700 border-sky-400 text-white' : 'bg-slate-700 border-slate-600 text-slate-300'}`}>{lbl}</button>)}
                                    </div>
                                </div>
                                {vitalModalError && <div className="bg-red-900/30 border border-red-600 rounded p-2 text-red-200 text-xs font-bold text-center">{vitalModalError}</div>}
                                {modalVital === 'bp' && trendDuration === 0 && sensors.nibp ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <Button onClick={() => confirmVitalUpdate(false)} variant="success" disabled={!!vitalModalError} className={`h-14 text-sm font-bold leading-tight ${vitalModalError ? 'opacity-40 cursor-not-allowed' : ''}`}>Change, don't send</Button>
                                        <Button onClick={() => confirmVitalUpdate(true)} variant="primary" disabled={!!vitalModalError} className={`h-14 text-sm font-bold leading-tight ${vitalModalError ? 'opacity-40 cursor-not-allowed' : ''}`}>Change and cycle cuff now</Button>
                                        <p className="sm:col-span-2 text-[10px] text-slate-400 leading-relaxed">“Change, don't send” changes the patient now; the monitor shows it at the next cuff cycle. “Cycle cuff now” changes it and starts a measurement: the cuff inflates for about 5 s, then the new reading appears.</p>
                                    </div>
                                ) : (
                                    <Button onClick={() => confirmVitalUpdate(false)} variant="success" disabled={!!vitalModalError} className={`w-full h-12 text-lg font-bold ${vitalModalError ? 'opacity-40 cursor-not-allowed' : ''}`}>{trendDuration === 0 ? `Set ${modalVital === 'bp' ? 'BP' : (VITAL_NAMES[modalVital] || modalVital)}` : 'Start the change'}</Button>
                                )}
                                <Button onClick={()=>setModalVital(null)} variant="outline" className="w-full">Cancel</Button>
                                </div>
                            </div>
                        </div>
                    </Modal>
                )}

                {showRhythmModal && (
                    <Modal label="Select rhythm" onClose={()=>setShowRhythmModal(false)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-2xl shadow-2xl">
                            <h3 className="text-lg font-bold text-white mb-1 uppercase tracking-wider">Select Rhythm</h3>
                            {/* State the precedence rule at the point of use. */}
                            <p className="text-[10px] text-slate-400 mb-3">Each rhythm carries a typical rate, which is applied only if you have not set HR yourself. If you have, your HR stands and the log records why — facilitator values are never silently overwritten.</p>
                            {/* Grouped, with the arrest rhythms marked: one tap on one of those arrests the patient. */}
                            {(() => {
                                const groups = [
                                    ['Perfusing', RHYTHMS.filter(r => !RG.isPulseless(r) && !RG.isShockable(r) && !RG.isSyncCardiovertible(r))],
                                    ['Peri-arrest (may need synchronised shock)', RHYTHMS.filter(r => !RG.isPulseless(r) && (RG.isShockable(r) || RG.isSyncCardiovertible(r)))],
                                    ['Cardiac arrest (pulseless)', RHYTHMS.filter(r => RG.isPulseless(r))]
                                ].filter(g => g[1].length);
                                return groups.map(([name, list]) => (
                                    <div key={name} className="mb-3" data-rhythm-group={name}>
                                        <div className={`text-[11px] uppercase tracking-wider font-bold mb-1 ${/arrest \(/.test(name) ? 'text-red-300' : 'text-slate-400'}`}>{name}</div>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {list.map(r => {
                                                const pl = RG.isPulseless(r);
                                                return (
                                                    <button key={r} onClick={() => { pickRhythm(r); setShowRhythmModal(false); }}
                                                            className={`p-2 min-h-[48px] text-sm font-bold rounded border text-left leading-tight ${state.rhythm === r ? 'bg-sky-700 border-sky-400 text-white' : pl ? 'bg-red-950/50 border-red-700 text-red-100 hover:bg-red-900' : 'bg-slate-700 border-slate-600 text-slate-100 hover:bg-slate-600'}`}>
                                                        {RG.labelFor(r)}
                                                        {(RG.isShockable(r) || pl) && (
                                                            <span className="block mt-0.5">
                                                                {RG.isShockable(r) && <span className="text-[9px] uppercase tracking-wider px-1 mr-1 rounded bg-red-900/70 border border-red-600 text-red-200">shock</span>}
                                                                {pl && <span className="text-[9px] uppercase tracking-wider px-1 rounded bg-slate-900 border border-slate-500 text-slate-300">pulseless</span>}
                                                            </span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ));
                            })()}
                            <Button onClick={()=>setShowRhythmModal(false)} variant="outline" className="w-full mt-4">Cancel</Button>
                        </div>
                    </Modal>
                )}

                {showDrugCalc && (
                    <Modal label="Drug dosing calculator" onClose={()=>setShowDrugCalc(false)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-lg shadow-2xl h-[90vh] flex flex-col">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-lg font-bold text-white uppercase tracking-wider">Drug Dosing Calculator</h3>
                                <button aria-label="Close drug calculator" onClick={() => setShowDrugCalc(false)} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                            </div>
                            <div className="mb-4">
                                <label className="text-xs text-slate-400 font-bold uppercase">Patient Weight (kg)</label>
                                <input aria-label="Patient Weight (kg)" type="number" min="0.5" max="300" step="0.1" value={drugCalcWeightStr} onChange={e => setDrugCalcWeightStr(e.target.value)} className={`w-full bg-slate-900 border rounded p-2 text-xl font-mono text-white text-center font-bold mt-1 ${drugCalcWeightError ? 'border-red-500' : 'border-slate-500'}`} />
                                {drugCalcWeightError && <div className="text-red-400 text-xs font-bold mt-1">{drugCalcWeightError}</div>}
                            </div>
                            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                                {drugCalcWeightError && (
                                    <div className="bg-red-900/30 border border-red-600 rounded p-4 text-center text-red-200 text-sm">
                                        Doses hidden until a valid weight is entered.
                                    </div>
                                )}
                                {!drugCalcWeightError && DRUG_CALC_LIST.map((drug, idx) => {
                                    const calcAge = Number.isFinite(Number(scenario.patientAge)) ? Number(scenario.patientAge) : null;
                                    const maxDose = drug.maxByAge ? drug.maxByAge(calcAge) : drug.max;
                                    const rawDose = drug.byAge ? drug.byAge(calcAge) : (drug.perKgByWeight ? drug.perKgByWeight(drugCalcWeight) : drug.perKg) * drugCalcWeight;
                                    const minDose = drug.min ? Math.max(rawDose, drug.min) : rawDose;
                                    const finalDose = Math.min(minDose, maxDose);
                                    const shown = (drug.display && drug.display(calcAge)) || (finalDose < 1 ? finalDose.toFixed(2).replace(/0$/, '') : finalDose.toFixed(1));
                                    return (
                                        <div key={idx} className="bg-slate-900 border border-slate-700 rounded p-3 flex justify-between items-center">
                                            <div>
                                                <div className="text-sm font-bold text-white">{drug.name}</div>
                                                <div className="text-xs text-slate-400">{(drug.infoByWeight && drug.infoByWeight(drugCalcWeight)) || drug.info}</div>
                                            </div>
                                            <div className="text-right">
                                                <div className="text-lg font-bold text-sky-400 font-mono">{shown} {drug.unit}</div>
                                                <div className="text-[10px] text-slate-400">{drug.byAge ? `for age ${calcAge === null ? 'adult' : calcAge}` : ((drug.maxNoteByWeight && drug.maxNoteByWeight(drugCalcWeight)) || `max ${maxDose}${drug.unit}`)}</div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </Modal>
                )}

                {showTimerModal && (
                    <Modal label="Timer alerts" onClose={()=>setShowTimerModal(false)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-md shadow-2xl">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-lg font-bold text-white uppercase tracking-wider">Timer Alerts</h3>
                                <button aria-label="Close timer alerts" onClick={() => setShowTimerModal(false)} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                            </div>
                            <div className="space-y-3 mb-4">
                                <div className="flex gap-2">
                                    <input type="number" min="0.5" max="180" step="0.5" value={newAlertMins} onChange={e => { setNewAlertMins(e.target.value); setTimerAlertError(''); }} placeholder="Mins" className="w-20 bg-slate-900 border border-slate-600 rounded p-2 text-white text-center" />
                                    <input type="text" value={newAlertMsg} onChange={e => setNewAlertMsg(e.target.value)} placeholder="Alert message..." className="flex-1 bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm" />
                                    <Button onClick={addTimerAlert} variant="primary" className="h-10 px-3">Add</Button>
                                </div>
                                {timerAlertError && <div className="text-red-400 text-xs font-bold">{timerAlertError}</div>}
                                <div className="text-xs text-slate-400">Alerts fire automatically at the set sim time and play a tone.</div>
                            </div>
                            <div className="space-y-2 max-h-64 overflow-y-auto">
                                {timerAlerts.length === 0 && <div className="text-slate-400 text-sm text-center py-4">No alerts set</div>}
                                {timerAlerts.map(alert => (
                                    <div key={alert.id} className={`flex items-center justify-between p-3 rounded border ${firedAlerts.has(alert.id) ? 'bg-red-900/30 border-red-600' : 'bg-slate-900 border-slate-700'}`}>
                                        <div>
                                            <span className="text-white font-bold text-sm">{alert.msg}</span>
                                            <span className="text-slate-400 text-xs ml-2">@ {alert.mins}min</span>
                                            {firedAlerts.has(alert.id) && <span className="text-red-400 text-xs ml-2 font-bold">FIRED</span>}
                                        </div>
                                        <button aria-label={`Remove alert: ${alert.msg}`} onClick={() => setTimerAlerts(prev => prev.filter(a => a.id !== alert.id))} className="text-slate-400 hover:text-red-400"><Lucide icon="x" className="w-4 h-4"/></button>
                                    </div>
                                ))}
                            </div>
                            <Button onClick={() => setShowTimerModal(false)} variant="outline" className="w-full mt-4">Close</Button>
                        </div>
                    </Modal>
                )}

                {showFlagsModal && (
                    <Modal label="Safety flags" onClose={()=>setShowFlagsModal(false)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-amber-600/60 w-full max-w-2xl shadow-2xl max-h-[80vh] flex flex-col">
                            <div className="flex justify-between items-center mb-3">
                                <h3 className="text-lg font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2"><Lucide icon="flag" className="w-4 h-4"/> Safety flags ({deviationEntries.length})</h3>
                                <button aria-label="Close safety flags" onClick={()=>setShowFlagsModal(false)} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                            </div>
                            <p className="text-xs text-slate-400 mb-3">Nothing was blocked. The count is the number of <b>sequence deviations</b> — actions performed before their usual prerequisites were in place. Arrests, shocks and hand-flagged moments are listed separately below as significant events; they are not deviations and are not counted.</p>
                            {deviationEntries.length > 0 && (
                                <div className="mb-4">
                                    <h4 className="text-xs font-bold text-slate-400 uppercase mb-2">Sequence deviations</h4>
                                    <div className="space-y-2">
                                        {deviationEntries.map((entry, i) => (
                                            <div key={i} className="bg-amber-950/30 border border-amber-700/50 rounded p-2">
                                                <div className="flex justify-between gap-2">
                                                    <span className="text-sm font-bold text-amber-200">{entry.deviation.label || entry.deviation.action}</span>
                                                    <span className="font-mono text-xs text-slate-400">{entry.simTime}</span>
                                                </div>
                                                <div className="text-xs text-slate-300 mt-0.5">Not in place: {entry.deviation.missing.join(', ')}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <h4 className="text-xs font-bold text-slate-400 uppercase mb-2">Other significant events ({significanceEntries.length})</h4>
                            <div className="flex-1 overflow-y-auto bg-slate-900 p-3 rounded border border-slate-700 font-mono text-xs space-y-1">
                                {significanceEntries.length === 0 && <div className="text-slate-400 text-center py-4">No other flagged events.</div>}
                                {significanceEntries.map((entry, i) => (
                                    <div key={i} className="flex gap-3">
                                        <span className="text-slate-400 w-14 flex-shrink-0">{entry.simTime}</span>
                                        <span className="text-slate-200">{entry.msg}</span>
                                    </div>
                                ))}
                            </div>
                            <Button onClick={() => setShowFlagsModal(false)} variant="outline" className="w-full mt-4">Close</Button>
                        </div>
                    </Modal>
                )}

                {showJoin && window.ScreensPanel && (
                    <Modal label="Patient screens" onClose={() => setShowJoin(false)}>
                        <div className="bg-slate-800 p-3 sm:p-5 rounded-lg border border-slate-600 w-full max-w-3xl min-w-0 shadow-2xl max-h-[90vh] overflow-y-auto">
                            <div className="flex justify-between items-center mb-3">
                                <h3 className="text-lg font-bold text-white uppercase tracking-wider">Patient screens</h3>
                                <button aria-label="Close screens" onClick={() => setShowJoin(false)} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                            </div>
                            <window.ScreensPanel sessionID={sessionID} />
                            <Button onClick={() => setShowJoin(false)} variant="outline" className="w-full mt-4">Done</Button>
                        </div>
                    </Modal>
                )}

                {showNotes && hasNotes && <window.NotesView.NotesViewer facilitator notes={window.PatientNotes.build(window.PatientNotes.inputFor(scenario))} scenario={scenario}
                    shown={scenario.notesShown !== false} onToggleShown={toggleNotesShown} onClose={() => setShowNotes(false)} />}
                {showEndMenu && (
                    <Modal label="End the simulation" fixed onClose={() => setShowEndMenu(false)} className="w-full max-w-md">
                        <div data-testid="end-sheet" className="bg-slate-900 border border-slate-600 rounded-lg shadow-2xl p-4">
                            <h2 className="text-lg font-bold text-white mb-1">End the simulation?</h2>
                            <p className="text-xs text-slate-400 mb-3">You can still go back to the scenario from the debrief.</p>
                            <div className="flex flex-col gap-2">
                                <button type="button" data-testid="end-debrief" onClick={() => { setShowEndMenu(false); onFinish(); }}
                                        className="min-h-[52px] px-4 rounded bg-slate-100 text-slate-900 font-bold text-left flex items-center gap-3 hover:bg-white">
                                    <Lucide icon="clipboard-check" className="w-5 h-5 flex-none"/><span>End and debrief<span className="block text-xs font-normal text-slate-600">Opens the debrief on this screen</span></span>
                                </button>
                                <button type="button" data-testid="finish-feedback" onClick={() => { setShowEndMenu(false); onFinish(true); }}
                                        className="min-h-[52px] px-4 rounded bg-slate-800 border border-slate-500 text-white font-bold text-left flex items-center gap-3 hover:bg-slate-700">
                                    <Lucide icon="message-square" className="w-5 h-5 flex-none"/><span>End and show feedback on the monitor<span className="block text-xs font-normal text-slate-400">Objectives, key moments and teaching points on the patient screen</span></span>
                                </button>
                                <button type="button" data-testid="end-cancel" onClick={() => setShowEndMenu(false)}
                                        className="min-h-[44px] px-4 rounded text-slate-300 hover:text-white hover:bg-slate-800 font-bold">Keep going</button>
                            </div>
                        </div>
                    </Modal>
                )}
                {showMarkSheet && hasMarkSheet && <window.MarkScheme.MarkSheetModal scenario={scenario} onClose={() => setShowMarkSheet(false)} onShowImage={showCourseImage} onClearImage={clearInvOnMonitor} />}
                {showWetflagModal && (
                    <WetflagPicker onClose={() => setShowWetflagModal(false)} scenarioWf={scenarioWf} card={state.wetflagCard} shown={showWetflag && !!shownWf}
                        defaultAge={Number(scenario.patientAge) < 18 ? Number(scenario.patientAge) : 1}
                        onShow={(card) => { sim.dispatch({ type: 'SET_WETFLAG_CARD', payload: card }); showWetflagNow(card || scenarioWf); setShowWetflagModal(false); }}
                        onHide={() => { hideWetflag(); setShowWetflagModal(false); }} />
                )}
                {showKeyHelp && (
                    <Modal label="Keyboard shortcuts" onClose={()=>setShowKeyHelp(false)}>
                        <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-full max-w-sm shadow-2xl">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="text-lg font-bold text-white uppercase tracking-wider">Keyboard Shortcuts</h3>
                                <button aria-label="Close keyboard shortcuts" onClick={() => setShowKeyHelp(false)} className="text-slate-400 hover:text-white"><Lucide icon="x" className="w-5 h-5"/></button>
                            </div>
                            <div className="space-y-2">
                                {[['Space', 'Play / Pause sim'], ['F', 'Finish sim'], ['D', 'Toggle Drug Calculator'], ['T', 'Toggle Timer Alerts'], ['W', 'Show / hide WETFLAG on the monitor'], ['/', 'Log what the team did (search box, or the log note in Quick Sim)'], ['-', 'Trend worse (logged)'], ['+', 'Trend better (logged)'], ['?', 'Show this help']].map(([key, desc]) => (
                                    <div key={key} className="flex items-center justify-between p-2 bg-slate-900 rounded border border-slate-700">
                                        <kbd className="bg-slate-700 border border-slate-500 text-white text-xs font-mono px-3 py-1 rounded">{key}</kbd>
                                        <span className="text-slate-300 text-sm">{desc}</span>
                                    </div>
                                ))}
                            </div>
                            <Button onClick={() => setShowKeyHelp(false)} variant="outline" className="w-full mt-4">Close</Button>
                        </div>
                    </Modal>
                )}
            </div>
        );
    };
    window.LiveSimScreen = LiveSimScreen;
})();
