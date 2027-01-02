// THE VENTILATOR'S LUNGS. One list, shared by the controller (the facilitator's Ventilator section)
// and the transport ventilator page (vent/index.html), which uses them in its breath engine.
//
// Five come from the standalone ventilator trainer (shakeymedic/niv-instructions) unchanged; "Normal
// lungs" is new here. All values are illustrative teaching values, not validated physiology:
//   C        compliance (l/cmH2O)              R     inspiratory resistance (cmH2O/(l/s), shown on the transport ventilator)
//   tau      time constant (s)                 vtBase  the patient's own tidal volume (l)
//   vd       dead space (l)                    rrBase  the patient's own breathing rate (/min)
//   effort   inspiratory effort (as a flow, l/min, compared with the flow trigger)
//   neuralTi the patient's own inspiratory time (s)
//   s0, sPeep  shunt fraction, and how much each cmH2O of PEEP reduces it
//   paco2, hco3, floor  the trainer's CO2 model (kPa, mmol/l, the lowest PaCO2 reachable)
//   fio2Pre  oxygen before the ventilator    ipeep  intrinsic PEEP (COPD)
//   needEpap the EPAP below which the upper airway obstructs (OHS)
//   sedated  intubated, sedated and paralysed: no breathing effort
(function () {
    var P = {
        normal: { name: 'Normal lungs', paco2: 5.3, hco3: 24, floor: 4.0, rrBase: 16, vtBase: 0.5, C: 0.05, tau: 0.4, vd: 0.15, s0: 0.05, sPeep: 0.002, neuralTi: 1.0, effort: 8, hr: 84, bp: '124/78', fio2Pre: 0.21, R: 8 },
        copd: { name: 'AECOPD', paco2: 9.6, hco3: 30, floor: 6.5, rrBase: 30, vtBase: 0.32, C: 0.03, tau: 0.9, vd: 0.25, s0: 0.45, sPeep: 0.005, neuralTi: 0.8, effort: 9, hr: 112, bp: '148/86', fio2Pre: 0.28, ipeep: true, R: 22 },
        cpo: { name: 'Cardiogenic pulmonary oedema', paco2: 6.4, hco3: 22, floor: 4.8, rrBase: 34, vtBase: 0.35, C: 0.03, tau: 0.25, vd: 0.15, s0: 0.87, sPeep: 0.011, neuralTi: 0.7, effort: 12, hr: 124, bp: '182/104', fio2Pre: 0.6, R: 9 },
        ohs: { name: 'Obesity hypoventilation', paco2: 9.0, hco3: 32, floor: 6.5, rrBase: 26, vtBase: 0.30, C: 0.025, tau: 0.35, vd: 0.2, s0: 0.5, sPeep: 0.01, neuralTi: 1.0, effort: 8, hr: 104, bp: '156/92', fio2Pre: 0.28, needEpap: 8, R: 12 },
        ards: { name: 'ARDS', paco2: 6.5, hco3: 22, floor: 4.5, rrBase: 20, vtBase: 0.42, C: 0.03, tau: 0.3, vd: 0.18, s0: 0.95, sPeep: 0.03, neuralTi: 1.0, effort: 0, hr: 118, bp: '104/62', fio2Pre: 1.0, R: 12, sedated: true },
        asthma: { name: 'Severe asthma', paco2: 8.0, hco3: 25, floor: 5.0, rrBase: 14, vtBase: 0.5, C: 0.05, tau: 2.25, vd: 0.18, s0: 0.75, sPeep: 0, neuralTi: 1.0, effort: 0, hr: 128, bp: '112/64', fio2Pre: 1.0, R: 45, sedated: true }
    };
    var ORDER = ['normal', 'copd', 'cpo', 'ohs', 'ards', 'asthma'];

    // A sensible starting lung for a scenario, from words in its title, complaint and condition.
    // The facilitator can change it at any time; this only picks the first choice.
    function profileForScenario(s) {
        if (!s) return 'normal';
        var text = [s.title, s.presentingComplaint, s.category, s.deterioration && s.deterioration.type, (s.pmh || []).join(' ')]
            .filter(Boolean).join(' ').toLowerCase();
        if (/\bards\b|respiratory distress syndrome/.test(text)) return 'ards';
        if (/asthma/.test(text)) return 'asthma';
        if (/obesity hypoventilation|\bohs\b/.test(text)) return 'ohs';
        if (/pulmonary oedema|pulmonary edema|heart failure|\bcpo\b|\bapo\b/.test(text)) return 'cpo';
        if (/copd|emphysema|chronic obstructive/.test(text)) return 'copd';
        return 'normal';
    }

    // The facilitator's lung adjustments (the trainer's Lungs panel, after a manufacturer's ventilator training app):
    // compliance as % of the profile's, resistance, CO2 production as %, the oxygenation impairment
    // (shunt, %) and the patient's own rate. Stored in live.vent.lung; a missing key means the
    // profile's own value.
    var LUNG_ADJ = {
        c: { name: 'Compliance', unit: '%', min: 30, max: 200, step: 10, def: function () { return 100; } },
        r: { name: 'Resistance', unit: 'cmH2O/(l/s)', min: 1, max: 30, step: 1, def: function (b) { return b.R; } },
        m: { name: 'CO2 production', unit: '%', min: 65, max: 200, step: 5, def: function () { return 100; } },
        o: { name: 'Oxygenation impairment', unit: '%', min: 0, max: 95, step: 2.5, def: function (b) { return Math.round(b.s0 * 1000) / 10; } },
        e: { name: 'Spontaneous rate', unit: '/min', min: 6, max: 40, step: 1, def: function (b) { return b.rrBase; } }
    };
    // Two more values ride with the lung adjustments but are not sliders (they are not in LUNG_ORDER): the
    // Anaesthetic Quick Sim's "already anaesthetised" start (run = 1: the anaesthetic machine starts the case
    // itself, scripts/a350/hardware.js preAnaesthetise) and the patient's weight in kg for it (wt).
    LUNG_ADJ.run = { name: 'Case already under way', unit: '', min: 0, max: 2, step: 1, def: function () { return 0; } };
    LUNG_ADJ.wt = { name: 'Weight', unit: 'kg', min: 1, max: 250, step: 1, def: function () { return 0; } };
    var LUNG_ORDER = ['c', 'r', 'm', 'o', 'e'];

    // Problems the facilitator can inject (press again to fix). The first ten are the trainer's; the
    // next five are the DOPES problems added for the simulator; the mucus plug (for bronchoscopy
    // teaching; the Bronchoscopy intervention clears it too) and breath stacking came after. 'where' says which side models it:
    // the device (alarms and waveforms on the transport ventilator), the patient (the controller's obs), or both.
    var PROBLEMS = [
        { id: 'leakM', label: 'Moderate leak' },
        { id: 'leakL', label: 'Large leak' },
        { id: 'disc', label: 'Mask off / circuit disconnected' },
        { id: 'cough', label: 'Coughing / fighting the ventilator' },
        { id: 'kink', label: 'Kinked expiratory limb' },
        { id: 'apnoea', label: 'Patient stops breathing' },
        { id: 'o2fail', label: 'Oxygen supply failure' },
        { id: 'mains', label: 'Mains power lost' },
        { id: 'det', label: 'Patient tiring / deteriorating' },
        { id: 'circ', label: 'Cracked circuit (fails the leak test)' },
        { id: 'tubeout', label: 'Tube displaced (oesophageal: no CO2)' },
        { id: 'block', label: 'Tube blocked by secretions' },
        { id: 'bronch', label: 'Bronchospasm' },
        { id: 'ptx', label: 'Tension pneumothorax' },
        { id: 'battlow', label: 'Mains lost with the battery low' },
        { id: 'plug', label: 'Mucus plugging (lobar collapse)' },
        { id: 'trap', label: 'Breath stacking (air trapping)' },
        { id: 'endo', label: 'Endobronchial tube (one lung)' },
        // Anaesthetic events (21 Dec 2026): one press each in the facilitator's machine panel. The
        // patient's side is in engine-vent.js (ANAES_FX), the machine's in scripts/a350 (applyProblems).
        { id: 'mh', label: 'Malignant hyperthermia' },
        { id: 'aware', label: 'Awareness (anaesthesia too light)' },
        { id: 'nmb', label: 'Paralysis wearing off' },
        { id: 'laryngo', label: 'Laryngospasm' },
        { id: 'anaph', label: 'Anaphylaxis' },
        { id: 'embol', label: 'Gas or air embolism' },
        { id: 'brady', label: 'Sudden bradycardia' },
        { id: 'soda', label: 'CO2 absorber exhausted' },
        { id: 'vapempty', label: 'Vaporiser empty' },
        // 21 Dec 2026, for the can't intubate, can't oxygenate scenario: nothing goes in by mask or supraglottic
        // airway whatever is done; only front-of-neck access ends it.
        { id: 'cico', label: "Airway obstructed (can't oxygenate)" }
    ];
    // The one-press events of the anaesthetic machine panel, in its order. Some are older problems
    // under the name an anaesthetist would use.
    var ANAES_EVENTS = [
        ['Patient', ['aware', 'nmb', 'laryngo', 'bronch', 'anaph', 'mh', 'embol', 'brady']],
        ['Airway and circuit', ['disc', 'tubeout', 'endo', 'block', 'kink', 'circ', 'cico']],
        ['Machine', ['soda', 'vapempty', 'o2fail', 'mains']]
    ];
    var ANAES_LABEL = { disc: 'Patient disconnection', tubeout: 'Tube in the oesophagus', endo: 'Endobronchial tube', block: 'Blocked tube',
        kink: 'Kinked expiratory limb', circ: 'Leak in the breathing system', o2fail: 'Oxygen supply failure', mains: 'Mains power lost' };
    // The controller's interventions that end an event when they are given (data/engine.js applyIntervention):
    // the first-line treatment of each, so the facilitator does not have to press the event off as well.
    // Events with no single treatment (a disconnection, an embolus, the machine faults) are ended by hand.
    var ANAES_TREAT = { mh: ['Dantrolene'], aware: ['Propofol', 'Midazolam'], nmb: ['Roc'], cough: ['Propofol', 'Roc', 'Sux'],
        laryngo: ['Sux', 'Propofol', 'Roc'], cico: ['FONA'], anaph: ['AdrenalineIVSmall', 'AdrenalinePush'], brady: ['Atropine', 'Glycopyrronium'],
        // Bronchospasm had no entry, so nothing the team gave ever ended it (start-up review, 2 Jan 2027): the QRH 3-4 bronchodilators.
        bronch: ['Nebs', 'SalbutamolIV', 'MagSulph', 'Ketamine', 'Aminophylline', 'AdrenalineIVSmall'], endo: ['TubeWithdraw'], block: ['Suction', 'Bronchoscopy'] };
    // What the log says a drug was given as in an anaesthetic scenario (Jake, 23 Dec 2026: the handbook's doses in
    // the anaesthetic sims only; every other scenario keeps its own wording). Read on 23 Dec 2026 in the
    // Association of Anaesthetists' Quick Reference Handbook (June 2023 PDF) and, for the two reversal drugs, the BNF.
    // `all` is every anaesthetic scenario; a scenario's own entry wins.
    var ANAES_DOSE = {
        all: {
            Metaraminol: 'IV Metaraminol bolus administered (adult 500 micrograms, QRH 2-4).',
            Phenylephrine: 'IV Phenylephrine bolus administered (adult 100 micrograms, QRH 2-4).',
            Ephedrine: 'IV Ephedrine bolus administered (adult 3-12 mg, QRH 2-4).',
            Calcium: 'IV Calcium Gluconate administered (adult: 20 mL of 10%, QRH 3-2).',
            CalciumChloride: 'IV Calcium Chloride administered (adult: 10 mL of 10%, QRH 3-2).',
            Sugammadex: 'IV Sugammadex administered (routine reversal 2-4 mg/kg; 16 mg/kg is for immediate reversal of rocuronium: BNF). Blockade reversed, spontaneous ventilation returning.',
            // (full check, 2 Jan 2027: these three logged the emergency department wording in the anaesthetic scenarios)
            AdrenalineIVSmall: 'IV Adrenaline given as a small bolus (adult 10-100 micrograms, emergency only: QRH 2-4, 2-6).',
            Dantrolene: 'IV Dantrolene administered (2-3 mg/kg at once, adult about 200 mg; then 1 mg/kg every 5 minutes until ETCO2 is below 6 kPa and temperature below 38.5: QRH 3-8).',
            Lipid: '20% lipid emulsion given (1.5 mL/kg over 2-3 minutes, then 15 mL/kg/h; repeat the bolus at 5 and 10 minutes; maximum 12 mL/kg: QRH 3-10).'
        },
        'an-anaph': { AdrenalineIVSmall: 'IV Adrenaline 50 micrograms (0.5 ml of 1:10 000) administered for anaphylaxis. Repeat as needed; consider an infusion after three boluses (QRH 3-1).' },
        'an-last': { AdrenalineIVSmall: 'IV Adrenaline in a small dose (1 microgram/kg or less: QRH 3-10).' },
        'an-aware': {
            Propofol: 'IV Propofol administered (1 mg/kg, adult 50-100 mg: QRH 2-5).',
            Alfentanil: 'IV Alfentanil administered (10 micrograms/kg, adult 0.5-1 mg: QRH 2-5).'
        },
        'an-laryngo': {
            Propofol: 'IV Propofol administered (laryngospasm: 0.25-0.5 mg/kg, QRH 3-6).',
            Sux: 'Suxamethonium administered (laryngospasm: 0.25-0.5 mg/kg IV; 4 mg/kg IM, the tongue included, if there is no IV access: QRH 3-6).',
            Roc: 'IV Rocuronium administered (laryngospasm: 0.25-0.5 mg/kg, QRH 3-6).'
        },
        'an-bronch': {
            Nebs: 'Nebulised Salbutamol 5 mg and Ipratropium 0.5 mg given into the circuit (remove the HME filter or nebulise downstream of it: QRH 3-4).',
            SalbutamolIV: 'IV Salbutamol given (adult 250 micrograms diluted, slowly; then an infusion of 5-20 micrograms/min: QRH 3-4). Expect tachycardia.',
            MagSulph: 'IV Magnesium Sulphate given (adult 2 g over 20 minutes, QRH 3-4).',
            Ketamine: 'IV Ketamine bolus given (adult 20 mg for bronchospasm; infusion 1-3 mg/kg/h: QRH 3-4).',
            Hydrocortisone: 'IV Hydrocortisone given (adult 200 mg, QRH 3-4). Takes hours to work.',
            AdrenalineIVSmall: 'IV Adrenaline given as a slow bolus (adult 10-100 micrograms, QRH 3-4).',
            Aminophylline: 'IV Aminophylline given (5 mg/kg over 20 minutes; omit if already on theophylline: QRH 3-4).'
        },
        'an-highblock': {
            Metaraminol: 'IV Metaraminol administered (1-2 mg boluses, repeated: QRH 3-11).',
            Phenylephrine: 'IV Phenylephrine administered (50-100 microgram boluses, repeated or by infusion: QRH 3-11).',
            Ephedrine: 'IV Ephedrine administered (6-12 mg boluses, up to 30 mg: QRH 3-11).',
            Atropine: 'IV Atropine administered (0.6-1.2 mg, QRH 3-11).',
            Glycopyrronium: 'IV Glycopyrronium (glycopyrrolate) administered (0.2-0.4 mg, QRH 3-11).'
        }
    };
    // The wording for one drug in one scenario, or null (the scenario id is 'VENT_<id>_<time>' in the engine).
    function anaesDose(scenarioId, key) {
        var m = /^VENT_(an-[a-z]+)_/.exec(String(scenarioId || ''));
        if (!m) return null;
        return (ANAES_DOSE[m[1]] && ANAES_DOSE[m[1]][key]) || ANAES_DOSE.all[key] || null;
    }
    // The facilitator's problem buttons, grouped as a DOPES check would find them.
    var PROBLEM_GROUPS = [
        ['Tube and circuit', ['tubeout', 'endo', 'block', 'kink', 'disc']],
        ['Lungs', ['ptx', 'bronch', 'plug', 'trap']],
        ['Patient', ['cough', 'apnoea', 'det']],
        ['Equipment', ['o2fail', 'mains', 'battlow', 'circ', 'leakM', 'leakL']]
    ];
    // What the candidate sees in this simulator once a problem is in (checked on an intubated
    // patient with normal lungs in (S)CMV+, 100% oxygen). Only where it has been checked.
    var PROBLEM_SIGNS = {
        tubeout: 'ETCO2 goes to zero at once. SpO2 holds while the oxygen in the lungs lasts (two to three minutes after 50% oxygen, about seven after 100%), then falls fast. Pressures and volumes look normal.',
        block: 'Pressure limitation, low tidal volumes, AutoPEEP and a falling BP.',
        kink: 'Exhalation obstructed and High PEEP alarms, high pressures.',
        ptx: 'Pressure limitation, low tidal volumes, SpO2 falls, HR up and BP down. Needle or finger decompression fixes it.',
        bronch: 'Higher pressures, lower tidal volumes and AutoPEEP.',
        plug: 'Airway pressures up by about a third or tidal volumes down, SpO2 in the high 80s that oxygen barely helps and PEEP only partly. Bronchoscopy fixes it.',
        endo: 'Higher pressures and smaller breaths on one lung, SpO2 falls and more oxygen helps only a little. Pulling the tube back fixes it.',
        trap: 'AutoPEEP builds, Pplat rises and BP falls. Worse at a high rate; a lower rate and longer expiration help.',
        // The anaesthetic events. The sizes and times are the simulator's own, chosen to be seen in a
        // teaching session; they are not measurements.
        mh: 'End-tidal CO2 climbs over five minutes however hard they ventilate, heart rate rises by up to 50, temperature rises about 1 °C every four minutes and oxygen saturation drifts down. Say out loud: masseter spasm, rigidity. Press again once it is treated (agent off, dantrolene, cooling).',
        aware: 'The vaporiser is found turned down to a fifth of a MAC: the end-tidal agent falls, and heart rate (up about 30) and blood pressure (up about 35) climb over three minutes. Say out loud: tears, sweating, moving. Press again once anaesthesia has been deepened.',
        nmb: 'The patient starts to breathe: extra breaths, a notch in the CO2 trace, fighting the ventilator, a small rise in heart rate and blood pressure. Press again once more relaxant has been given.',
        laryngo: 'Very high airway resistance: almost no tidal volume, high pressures, CO2 trace lost or tiny, oxygen saturation holds while the oxygen in the lungs lasts (two to three minutes after 50% oxygen, longer after 100%), then falls fast. Press again once it has broken (CPAP, deepening, suxamethonium).',
        cico: 'Almost nothing goes in by face mask or supraglottic airway: no chest movement, no CO2 trace, oxygen saturation falls fast once the oxygen in the lungs is used up. A relaxant does not end it; front-of-neck access (FONA) does.',
        anaph: 'Blood pressure falls by about 45 and heart rate rises by about 40 over a minute and a half, with bronchospasm (high pressures, smaller breaths). Press again once treated (adrenaline, fluid).',
        embol: 'End-tidal CO2 falls suddenly to under half, oxygen saturation falls, blood pressure down about 35, heart rate up about 25. Press again once treated.',
        brady: 'Heart rate falls by about 35 within 15 seconds, blood pressure by about 40, and the end-tidal CO2 dips with it. Press again once the stimulus stops or atropine or glycopyrronium is given.',
        soda: 'Inspired CO2 rises above zero (the CO2 trace no longer returns to the baseline) and end-tidal CO2 climbs. A fresh-gas flow above the minute volume hides it. Press again once the absorber is changed.',
        vapempty: 'No agent leaves the vaporiser whatever the setting: inspired and end-tidal agent fall and the low xMAC alarm follows. Press again once it is refilled.',
        disc: 'Low pressure and low volume alarms, expired volume and minute volume zero, no CO2 trace, the bag empties. A paralysed patient desaturates after two to three minutes on 50% oxygen. Press again once it is reconnected.',
        mains: 'The machine alarms and runs on its battery (about 45 minutes; use "Mains lost with the battery low" for a machine that stops within two). Press again to restore the mains.',
        o2fail: 'Oxygen supply alarm; the machine cannot deliver its oxygen. Press again to restore the supply.',
        circ: 'The bag slowly empties at low flows and the leak test fails. Press again once it is fixed.'
    };
    var PLUG_SHUNT = 0.35;
    var ONE_LUNG_SHUNT = 0.3;
    var PROBLEM_IDS = PROBLEMS.map(function (p) { return p.id; });
    function probList(v) {
        var a = Array.isArray(v) ? v : String(v || '').split(',');
        return a.filter(function (id) { return PROBLEM_IDS.indexOf(id) !== -1; });
    }

    // the transport ventilator's modes, in the order of its Modes window (the device names).
    var MODES = [['APVcmv', '(S)CMV+'], ['APVsimv', 'SIMV+'], ['VS', 'VS'], ['PCV+', 'PCV+'], ['PSIMV+', 'PSIMV+'], ['SPONT', 'SPONT'],
        ['DuoPAP', 'DuoPAP'], ['APRV', 'APRV'], ['ASV', 'ASV'], ['NIV', 'NIV'], ['NIV-ST', 'NIV-ST'], ['HiFlowO2', 'HiFlowO2']];
    // The ICU ventilator (vent/c6.html): its own volume-controlled modes, its default APV names, no VS.
    var MODES_C6 = [['SCMV', '(S)CMV'], ['SIMV', 'SIMV'], ['APVcmv', 'APVcmv'], ['APVsimv', 'APVsimv'], ['PCV+', 'PCV+'], ['PSIMV+', 'PSIMV+'],
        ['SPONT', 'SPONT'], ['DuoPAP', 'DuoPAP'], ['APRV', 'APRV'], ['ASV', 'ASV'], ['NIV', 'NIV'], ['NIV-ST', 'NIV-ST'], ['HiFlowO2', 'HiFlowO2']];
    // The anaesthetic machine (vent/a350.html): its ventilator's modes, with the
    // names in Dräger's instructions for use (the keys are the shared breath engine's).
    var MODES_A350 = [['MAN', 'Man/Spon'], ['APVcmv', 'VC-CMV/AutoFlow'], ['APVsimv', 'VC-SIMV/AutoFlow'], ['SCMV', 'VC-CMV'], ['SIMV', 'VC-SIMV'],
        ['PCV+', 'PC-CMV'], ['PSIMV+', 'PC-SIMV'], ['SPONT', 'CPAP/PSV']];
    // The machines the facilitator can give the candidate.
    // The second anaesthetic machine (vent/flow.html, scripts/flow/): an electronic vaporiser set on the
    // screen, a MAN/AUTO switch and a list of automatic modes. Same engine modes, its own names.
    var MODES_FLOW = [['MAN', 'Manual'], ['SCMV', 'Volume Control'], ['PCV+', 'Pressure Control'], ['APVcmv', 'PRVC'], ['SPONT', 'Pressure Support'],
        ['SIMV', 'SIMV (VC) + PS'], ['PSIMV+', 'SIMV (PC) + PS']];
    // The third anaesthetic machine (vent/aisys.html, scripts/aisys/): the second machine underneath, with its own
    // screen, keys and mode names.
    var MODES_AISYS = [['MAN', 'Bag'], ['SCMV', 'VCV'], ['PCV+', 'PCV'], ['APVcmv', 'PCV-VG'], ['SPONT', 'PSVPro'], ['SIMV', 'SIMV VCV'], ['PSIMV+', 'SIMV PCV'], ['APVsimv', 'SIMV PCV-VG']];
    // The second transport ventilator (vent/oxylog.html, scripts/oxylog/): a key for each mode, four control knobs
    // and a small screen. NIV is its spontaneous mode with the NIV setting on.
    var MODES_OXYLOG = [['SCMV', 'VC-CMV / VC-AC'], ['SIMV', 'VC-SIMV'], ['PSIMV+', 'PC-BIPAP'], ['SPONT', 'SpnCPAP'], ['NIV', 'SpnCPAP with NIV on']];
    // The fourth anaesthetic machine (vent/primus.html, scripts/primus/): the first machine underneath, with keys
    // beside and under a pale screen and one key for each family of modes.
    var MODES_PRIMUS = [['MAN', 'Man. Spont.'], ['SCMV', 'Volume Mode'], ['PCV+', 'Pressure Mode'], ['SPONT', 'Press. Supp.'], ['SIMV', 'Volume Mode + PS'], ['PSIMV+', 'Pressure Mode + PS']];
    // The fifth anaesthetic machine (vent/prima.html, scripts/prima/): mechanical flowmeters and a bellows, with a
    // separate ventilator whose modes are tabs down the edge of a small touch screen.
    var MODES_PRIMA = [['MAN', 'SPONT (bag)'], ['SCMV', 'VOLUME'], ['PCV+', 'PRESS'], ['SPONT', 'PSV'], ['SIMV', 'SIMV']];
    var MODELS = { t1: 'Transport ventilator', oxylog: 'Transport ventilator 2 (knobs and keys)', c6: 'ICU ventilator', a350: 'Anaesthetic machine', flow: 'Anaesthetic machine 2 (touch screen)', aisys: 'Anaesthetic machine 3 (touch screen and keys)', primus: 'Anaesthetic machine 4 (keys and knob)', prima: 'Anaesthetic machine 5 (flowmeters and bellows)' };
    // Both anaesthetic machines share the gas model, the bag and the facilitator's machine panel.
    function isAnaes(m) { return m === 'a350' || m === 'flow' || m === 'aisys' || m === 'primus' || m === 'prima'; }
    // A model key as stored, from anything (unknown means the transport ventilator, as before the ICU ventilator existed).
    function modelOf(m) { return Object.prototype.hasOwnProperty.call(MODELS, m) ? m : 't1'; }
    // The name on the device, for the controller's mirror.
    // The real machine each anaesthetic machine is styled on: shown to the facilitator only, where the machine is
    // chosen (Jake, 22 Dec 2026). The machine pages themselves carry no maker's name.
    var MODEL_MAKE = { t1: 'Hamilton-T1', oxylog: 'Dr\u00e4ger Oxylog 3000 plus', c6: 'Hamilton-C6', a350: 'Dr\u00e4ger Atlan A350', flow: 'Maquet Flow-i', aisys: 'GE Aisys CS2', primus: 'Dr\u00e4ger Primus', prima: 'Penlon Prima SP2' };   // shown on the device choice buttons as '<make> style' (Jake, 23 Dec 2026)
    var MODEL_SHORT = { t1: 'transport ventilator', oxylog: 'transport ventilator', c6: 'ICU ventilator', a350: 'anaesthetic machine', flow: 'anaesthetic machine', aisys: 'anaesthetic machine', primus: 'anaesthetic machine', prima: 'anaesthetic machine' };   // in running text: 'on the ...'
    function modesFor(m) { return m === 'oxylog' ? MODES_OXYLOG : m === 'c6' ? MODES_C6 : m === 'a350' ? MODES_A350 : m === 'flow' ? MODES_FLOW : m === 'aisys' ? MODES_AISYS : m === 'primus' ? MODES_PRIMUS : m === 'prima' ? MODES_PRIMA : MODES; }

    // The lung the breath engine uses: the profile, with breathing effort switched off when the
    // facilitator says the patient is not breathing for themselves (sedated and paralysed), the
    // facilitator's lung adjustments, and the lung problems (bronchospasm and a blocked tube raise
    // the resistance; a tension pneumothorax and a mucus plug stiffen the lung and add shunt; breath
    // stacking slows emptying). vco2 is CO2 production relative to the profile's (1 = as described).
    function lungFor(config) {
        var c = config || {};
        var base = P[c.profile] || P.normal;
        var out = {};
        for (var k in base) out[k] = base[k];
        out.vco2 = 1;
        if (c.breathing === false) { out.sedated = true; out.effort = 0; }
        else if (c.breathing === true) { out.sedated = false; if (!out.effort) out.effort = 8; }
        var adj = c.lung || {};
        var num = function (key) { var d = LUNG_ADJ[key], v = Number(adj[key]); return adj[key] === undefined || adj[key] === null || !isFinite(v) ? null : Math.min(d.max, Math.max(d.min, v)); };
        var setR = function (r) { out.tau = out.tau * r / out.R; out.R = r; };
        var setC = function (C) { out.tau = out.tau / out.C * C; out.C = C; };
        if (num('c') !== null) setC(base.C * num('c') / 100);
        if (num('r') !== null) setR(num('r'));
        if (num('m') !== null) out.vco2 = num('m') / 100;
        if (num('o') !== null) out.s0 = num('o') / 100;
        if (num('e') !== null) out.rrBase = num('e');
        // The patient's weight (Anaesthetic Quick Sim). The lungs are sized to it: dead space, the patient's own tidal
        // volume and compliance in proportion to weight (70 kg is the profile as written), so the machine's own
        // start settings (7 ml/kg) give the same pressures and the same CO2 at any weight. Above 86 kg the lungs
        // stop growing (600 ml is the largest start volume; lungs follow height, not weight). The patient's usual
        // alveolar ventilation (vaScale, used by the ventilator pages) follows the same factor, and a small child
        // makes more CO2 for their weight, which is why the start rate is 20 below 30 kg and 30 below 10 kg.
        // (Manual sims review, 2 Jan 2027: before, only the dead space was scaled and only below 60 kg, so a 45 kg
        // adult climbed to 7.6 kPa and a 120 kg adult fell to 2.2 to 3.6 kPa with nothing pressed.)
        out.wf = 1; out.vaScale = 1;
        if (num('wt') !== null && num('wt') > 0) {
            var wt = num('wt'), wf = Math.min(wt, 86) / 70;
            out.wf = wf; out.vaScale = wf * (wt < 10 ? 2.5 : wt < 30 ? 20 / 12 : 1);
            out.vd = out.vd * wf; out.vtBase = out.vtBase * wf; setC(out.C * wf);
        }
        var probs = probList(c.probs);
        // (22 Dec 2026: severe enough to reach the pressure limit in volume control and to halve the breath in pressure control)
        if (probs.indexOf('bronch') !== -1) setR(Math.min(80, Math.max(50, out.R * 6)));
        if (probs.indexOf('block') !== -1) setR(Math.min(90, out.R + 50));
        if (probs.indexOf('ptx') !== -1) { setC(out.C * 0.4); out.s0 = Math.min(0.97, out.s0 + 0.25); out.ptxShunt = 0.3; }
        // A mucus plug collapses a lobe: fewer lung units to inflate (stiffer), secretions in the
        // airways (more resistance), and blood flowing past unventilated lung. That true shunt (plug)
        // is mixed in by engine-vent.js: more oxygen cannot reach it, and PEEP only partly reopens it.
        if (probs.indexOf('plug') !== -1) { setC(out.C * 0.6); setR(Math.min(80, out.R + 10)); out.plug = PLUG_SHUNT; }
        // Breath stacking: expiratory flow limitation, so the lungs take six times as long to empty.
        // Each breath starts before the last has gone out: intrinsic PEEP builds, worse at a high rate.
        // (Six, not four, since 2 Jan 2027: the ventilators now start normal lungs at 12 a minute, not 18, and
        // at 12 the button has to trap as much as it did at 18.)
        if (probs.indexOf('trap') !== -1) out.trapX = 6;
        // A tube too far down (usually the right main bronchus): one lung takes every breath (half
        // the compliance, a narrower airway) while blood still flows past the other, unventilated
        // lung. That true shunt (oneLung) is mixed in by engine-vent.js, like the mucus plug's.
        if (probs.indexOf('endo') !== -1) { setC(out.C * 0.5); setR(Math.min(80, out.R + 4)); out.oneLung = ONE_LUNG_SHUNT; }
        // The anaesthetic events that change the lungs: closed cords (laryngospasm) and the
        // bronchospasm of anaphylaxis raise the resistance; when the relaxant wears off the patient
        // breathes again.
        if (probs.indexOf('laryngo') !== -1) setR(Math.min(700, out.R + 600));   // next to nothing passes the cords
        if (probs.indexOf('cico') !== -1) setR(Math.min(2500, out.R + 2000));     // nothing useful passes at all
        // ...and the patient's own efforts against a closed airway move almost nothing
        if (probs.indexOf('laryngo') !== -1 || probs.indexOf('cico') !== -1) out.vtBase = Math.min(out.vtBase, 0.03);
        if (probs.indexOf('anaph') !== -1) setR(Math.min(60, out.R * 3));
        if (probs.indexOf('nmb') !== -1) { out.sedated = false; if (!out.effort || out.effort < 6) out.effort = 6; }
        return out;
    }

    window.VENT_PROFILES = { profiles: P, order: ORDER, profileForScenario: profileForScenario, lungFor: lungFor,
        LUNG_ADJ: LUNG_ADJ, LUNG_ORDER: LUNG_ORDER, PROBLEMS: PROBLEMS, PROBLEM_GROUPS: PROBLEM_GROUPS, PROBLEM_SIGNS: PROBLEM_SIGNS, ANAES_EVENTS: ANAES_EVENTS, ANAES_LABEL: ANAES_LABEL, ANAES_TREAT: ANAES_TREAT, ANAES_DOSE: ANAES_DOSE, anaesDose: anaesDose, probList: probList, MODES: MODES, MODES_C6: MODES_C6, MODES_OXYLOG: MODES_OXYLOG, MODES_A350: MODES_A350, MODELS: MODELS,
        MODEL_SHORT: MODEL_SHORT, MODEL_MAKE: MODEL_MAKE, modelOf: modelOf, modesFor: modesFor, MODES_FLOW: MODES_FLOW, isAnaes: isAnaes };
})();
