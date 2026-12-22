// THE VENTILATOR'S EFFECT ON THE PATIENT (phase 2 of the ventilator plan). Plain script, shared by
// the engine (vitalsReducer TICK_TIME / TICK_VENT), the session sync and the controller's
// Ventilator section. Loaded after data/ventprofiles.js and data/rhythms.js.
//
// The controller stays the only source of truth for the patient. The transport ventilator page
// (vent/index.html) reports what it delivers once a second in its mirror (ventState/<id>.phys):
//   on    1 while it is ventilating (or giving HiFlowO2), else 0
//   conn  1 while gas reaches the patient (0 when the circuit is disconnected)
//   fio2  the oxygen fraction the patient breathes (0.21 when disconnected)
//   peep  the end-expiratory pressure the lungs see (cmH2O)
//   r     alveolar ventilation relative to the patient's own at rest (1 = their usual)
//   rr    breaths a minute (the ventilator's measured total rate, or the patient's own)
//   autopeep  intrinsic PEEP the ventilator measures (cmH2O)
//   inv   1 when the ventilator is in an invasive mode
//   mask  1 when the circuit goes to a face mask (an awake patient with no airway)
//   mw    1 when that mask is on a mode meant for a sealed airway (a tube or SGA)
//   fight the share of recent breaths the patient fought (0 to 1)
// From those this file works out SpO2, PaCO2 (shown as ETCO2), RR, and the effect of hypoxia,
// hypercapnia and air trapping on HR and BP. The formulas are the standalone trainer's (shunt that
// PEEP recruits, the oxygen dissociation curve, CO2 from alveolar ventilation). They are teaching
// approximations, not validated physiology.
(function () {
    var VP = window.VENT_PROFILES;
    var RG = window.RHYTHMS;

    // Interventions that mean a tube or supraglottic airway is in place.
    var TUBE_KEYS = ['RSI', 'FONA'];
    var SGA_KEYS = ['i-gel'];
    var has = function (set, k) { return !!(set && (typeof set.has === 'function' ? set.has(k) : set.indexOf(k) !== -1)); };

    var inArrest = function (cur) { return !!(RG && RG.inArrest(cur.rhythm || 'Sinus Rhythm')); };
    // The GCS at or below which the patient is treated as unconscious (the usual threshold for a
    // patient who cannot protect their own airway).
    var UNCONSCIOUS_GCS = 8;

    // Awake: breathing for themselves with a GCS above 8. Not when paralysed, in arrest, or when the
    // facilitator has said the patient is sedated and paralysed.
    function awakeFor(cur) {
        if (!cur || cur.isParalysed || inArrest(cur)) return false;
        var v = cur.vent || {};
        if (v.breathing === false) return false;
        var gcs = Number(cur.vitals && cur.vitals.gcs);
        return !(Number.isFinite(gcs) && gcs <= UNCONSCIOUS_GCS);
    }

    // The lungs the ventilator ventilates, and whether the patient breathes for themselves. The
    // facilitator's explicit choice always wins; otherwise a paralysed or arrested patient does not
    // breathe, an awake patient does (even with lungs that are usually sedated, such as ARDS or severe
    // asthma), and anyone else breathes as the lung profile says.
    function configFor(cur) {
        var v = (cur && cur.vent) || {};
        var profile = v.profile && VP && VP.profiles[v.profile] ? v.profile : (VP ? VP.profileForScenario(cur && cur.scenario) : 'normal');
        var breathing = v.breathing === true || v.breathing === false ? v.breathing : null;
        if (breathing === null && cur && (cur.isParalysed || inArrest(cur))) breathing = false;
        else if (breathing === null && awakeFor(cur)) breathing = true;
        var out = { profile: profile, breathing: breathing };
        // The facilitator's lung adjustments and injected problems (phase 3), and the Assessment
        // switch that hides the transport ventilator's alarm help. Only present when set, so the payload stays small.
        var lung = {};
        if (v.lung && VP) VP.LUNG_ORDER.concat(['run', 'wt']).forEach(function (k) { var n = Number(v.lung[k]); if (v.lung[k] !== null && v.lung[k] !== undefined && isFinite(n)) lung[k] = n; });
        if (Object.keys(lung).length) out.lung = lung;
        var probs = VP ? VP.probList(v.probs) : [];
        if (probs.length) out.probs = probs.join(',');
        if (v.assess === true) out.assess = true;
        // The ICU ventilator (vent/c6.html) or the anaesthetic machine (vent/a350.html) instead of the
        // transport ventilator. Only sent for those, so a T1 session writes exactly what it did before.
        if (VP && VP.modelOf(v.model) !== 't1') out.model = VP.modelOf(v.model);
        return out;
    }
    var hasProb = function (cfg, id) { return VP ? VP.probList(cfg.probs).indexOf(id) !== -1 : false; };
    // The airway recorded on the controller (a tube, an SGA, or none).
    function airwayFor(cur) {
        var a = cur && cur.activeInterventions;
        if (TUBE_KEYS.some(function (k) { return has(a, k); })) return 'tube';
        if (SGA_KEYS.some(function (k) { return has(a, k); })) return 'sga';
        return 'none';
    }

    // What the ventilator's circuit is connected to. The facilitator's choice (Airway in the
    // Ventilator section) wins; then a recorded tube or SGA; then, with no airway recorded, an awake
    // patient has a face mask (so only noninvasive ventilation suits them) and an unconscious one is
    // assumed to have a tube (Jake's rule, 16 Oct 2026).
    //   { airway: 'mask' | 'tube' | 'sga', awake, source: 'facilitator' | 'recorded' | 'awake' | 'assumed' }
    var AIRWAY_CHOICES = ['mask', 'sga', 'tube'];
    function interfaceFor(cur) {
        var v = (cur && cur.vent) || {};
        var awake = awakeFor(cur);
        if (AIRWAY_CHOICES.indexOf(v.airway) !== -1) return { airway: v.airway, awake: awake, source: 'facilitator' };
        var rec = airwayFor(cur);
        if (rec !== 'none') return { airway: rec, awake: awake, source: 'recorded' };
        return awake ? { airway: 'mask', awake: true, source: 'awake' } : { airway: 'tube', awake: false, source: 'assumed' };
    }
    // The airway as the ventilator page reads it (live.vent.airway, at most 8 characters): 'mask',
    // 'tube' or 'sga', with an 'A' added when the patient is awake (only an awake patient fights the
    // ventilator).
    function airwayCode(cur) {
        var f = interfaceFor(cur);
        return f.airway + (f.awake ? 'A' : '');
    }
    // The modes a face mask suits, by machine: noninvasive ventilation and high-flow oxygen on the
    // HAMILTONs; Man/Spon and CPAP/PSV on the anaesthetic machine.
    function maskModes(model) {
        return VP && VP.isAnaes(VP.modelOf(model)) ? ['MAN', 'SPONT'] : ['NIV', 'NIV-ST', 'HiFlowO2'];
    }

    // The ventilator that is breathing for the patient: ventilating, reporting what it delivers,
    // and the facilitator has not switched the link off. The most recent one if there are several.
    function driverFor(cur) {
        if (!cur || cur.ventLink === false) return null;
        if (RG && RG.inArrest(cur.rhythm || 'Sinus Rhythm')) return null;
        var mirrors = cur.ventMirror || {};
        var best = null;
        Object.keys(mirrors).forEach(function (k) {
            var m = mirrors[k];
            if (!m || m.state !== 'ventilating' || !m.phys || !(Number(m.phys.on) > 0)) return;
            if (!best || Number(m.ts) > Number(best.ts)) best = m;
        });
        return best;
    }

    var num = function (v, d) { var n = Number(v); return Number.isFinite(n) ? n : d; };
    var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
    // Severinghaus: SpO2 from PaO2 (mmHg)
    function sev(p) { p = Math.max(1, p); return 100 / (1 + 23400 / (p * p * p + 150 * p)); }
    // The end-tidal to arterial CO2 gap (kPa) widens with dead space.
    function co2Gap(lung) { return clamp(0.4 + 2 * (lung.vd / lung.vtBase - 0.3), 0.3, 1.5); }

    var SPO2_RATE = 0.05;      // per second: SpO2 follows its target with a time constant of about 20 s
    var CO2_TAU = 60;          // seconds: PaCO2 settles over 3-5 minutes (Jake's choice, 10 Oct 2026)

    // One second of ventilator physiology. `prev` is state.ventPhys (null the first time);
    // `shown` is what the monitor shows now (used to start from where the patient is).
    // Returns the new ventPhys, the displayed targets for spO2 / rr / etco2, and the HR/BP offsets.
    function step(prev, driver, cur, shown) {
        var cfg = configFor(cur);
        var lung = VP.lungFor(cfg);
        var ph = driver.phys || {};
        var fio2 = clamp(num(ph.fio2, 0.21), 0.21, 1);
        var peep = clamp(num(ph.peep, 0), 0, 40);
        var r = clamp(num(ph.r, 1), 0, 4);
        var gap = co2Gap(lung);
        // A tube in the oesophagus: the ventilator blows into the stomach (no alveolar ventilation, no CO2).
        var tubeOut = hasProb(cfg, 'tubeout');
        if (tubeOut) r = 0.2;
        var det = hasProb(cfg, 'det'), ptx = hasProb(cfg, 'ptx');
        // The anaesthetic events (the facilitator's one-press buttons): how long each has been in,
        // kept with the physiology so each comes on over its own time (ANAES_RAMP).
        var evPrev = (prev && prev.active && prev.ev) || {}, ev = {}, f = {};
        Object.keys(ANAES_RAMP).forEach(function (id) {
            // on: one second nearer full effect; off: wears off twice as fast as it came on
            var lvl = hasProb(cfg, id) ? Math.min(ANAES_RAMP[id], num(evPrev[id], 0) + 1) : Math.max(0, num(evPrev[id], 0) - 2);
            if (lvl > 0) ev[id] = lvl;
            f[id] = lvl / ANAES_RAMP[id];
        });
        // the temperature of malignant hyperthermia keeps climbing while it is in, and cools once treated
        var mhT = hasProb(cfg, 'mh') ? Math.min(960, num(evPrev.mhT, 0) + 1) : Math.max(0, num(evPrev.mhT, 0) - 2);
        if (mhT > 0) ev.mhT = mhT;
        var p = prev && prev.active ? prev : {
            active: true,
            spo2: clamp(num(shown && shown.spO2, 95), 40, 100),
            paco2: clamp(num(shown && shown.etco2, lung.paco2 - gap) + gap, 3, 15),
            applied: { hr: 0, bpSys: 0, bpDia: 0 }
        };
        // Oxygenation: the shunt falls with PEEP; PaO2 from the alveolar gas equation (simplified).
        var shunt = Math.max(0.05, lung.s0 - lung.sPeep * peep + (det ? 0.05 : 0)) + 0.06 * f.mh + 0.15 * f.embol + 0.1 * f.anaph + (hasProb(cfg, 'laryngo') ? 0.2 : 0);
        var pao2 = Math.max(2, (fio2 * 95 - p.paco2 / 0.8) * (1 - shunt));
        var spo2T = clamp(sev(pao2 * 7.5), 40, 100);
        // True shunt: blood past collapsed lung stays venous (about 65%) whatever the oxygen. A mucus
        // plug: PEEP above 5 reopens a little of it (1% of the flow per cmH2O), never more than 40%.
        // A tension pneumothorax: until it is decompressed.
        var qs = (lung.ptxShunt || 0) + (lung.plug ? Math.max(lung.plug * 0.6, lung.plug - 0.01 * Math.max(0, peep - 5)) : 0) + (lung.oneLung || 0);
        // The anaesthetic events that spoil gas exchange do so as true shunt too, so the saturation falls even on
        // 50% oxygen or more (the simulator's own sizes: embolus about 90%, anaphylaxis 92%, hyperthermia 96%).
        qs += 0.25 * f.embol + 0.2 * f.anaph + 0.1 * f.mh;
        if (qs > 0) spo2T = (1 - qs) * spo2T + qs * 65;
        // A tube in the oesophagus: no oxygen reaches the lungs, so the patient desaturates over a minute or two.
        if (tubeOut) spo2T = Math.min(spo2T, 70);
        // A closed airway (laryngospasm; can't intubate, can't oxygenate): the same, whatever the oxygen setting.
        // Laryngospasm lets a little past; nothing passes in the other until there is a front-of-neck airway.
        var shut = hasProb(cfg, 'cico') ? 55 : hasProb(cfg, 'laryngo') ? 72 : 0;
        if (shut) spo2T = Math.min(spo2T, shut);
        // Below 85% the fall slows (oxygen stores and a mixed venous reserve): a mask coming off a
        // hypoxic patient takes a minute or two to bottom out, not seconds.
        var rate = shut && spo2T < p.spo2 ? 0.009 : tubeOut && spo2T < p.spo2 ? 0.015 : spo2T < p.spo2 && p.spo2 < 85 ? 0.02 : SPO2_RATE;
        spo2T = Math.max(spo2T, 50);
        var spo2 = p.spo2 + (spo2T - p.spo2) * rate;
        // CO2: the trainer's curve of PaCO2 against alveolar ventilation.
        var target = lung.floor + (lung.paco2 - lung.floor) * Math.exp(-0.5 * (r - 1));
        target = Math.min(target, lung.paco2 + 4) * (lung.vco2 || 1);   // CO2 production scales it (the trainer's rule)
        if (det) target += 2.5;
        // Malignant hyperthermia: CO2 production doubles over five minutes. An exhausted absorber:
        // the patient breathes their own CO2 back in (the machine reports the inspired CO2).
        target *= 1 + f.mh;
        var fico2 = clamp(num(driver.mon && driver.mon.fico2, 0), 0, 5);
        target += fico2;
        var paco2 = p.paco2 + (target - p.paco2) / CO2_TAU;
        var conn = Number(ph.conn) > 0;
        var rr = clamp(Math.round(num(ph.rr, 0)), 0, 60);
        // A failing circulation carries less CO2 to the lungs: the end-tidal value falls with the blood pressure
        // (full at a systolic of 90, down to 55% at 40; the simulator's own sizes).
        var sbp = num(shown && shown.bpSys, 120);
        var lowFlow = sbp > 0 ? clamp(0.55 + 0.45 * (sbp - 40) / 50, 0.55, 1) : 1;
        // No gas through the circuit: nothing to measure at the mouth.
        // An embolus: blood no longer reaches ventilated lung, so far less CO2 comes out with each breath.
        var etco2 = conn && rr > 0 && !tubeOut && !hasProb(cfg, 'cico') ? clamp((paco2 - gap) * (1 - 0.55 * f.embol) * (hasProb(cfg, 'laryngo') ? 0.25 : 1) * lowFlow, 0, 15) : 0;   // laryngospasm: a tiny trace
        // HR rises with hypoxia and hypercapnia; air trapping lowers BP (as in the trainer).
        // Only on an invasive ventilator: in NIV the measured AutoPEEP mostly reflects a short
        // expiration from leak and TI max, not a hyperinflated chest.
        var trap = Math.min(10, Math.max(0, num(ph.autopeep, 0) - 3)) * (Number(ph.inv) > 0 ? 1 : 0.25);
        // An awake patient fighting the ventilator is distressed: HR and BP rise with the share of
        // breaths they fight (the simulator's illustrative values, up to +20/min and +15/+8 mmHg).
        var fight = clamp(num(ph.fight, 0), 0, 1);
        var offsets = {
            // A tension pneumothorax also obstructs venous return (until it is decompressed or fixed).
            // profound hypoxia (below 65%) turns the tachycardia into a bradycardia
            hr: (spo2 < 88 ? (88 - spo2) * 1.5 : 0) - (spo2 < 65 ? (65 - spo2) * 9 : 0) + (paco2 > 9 ? 6 : 0) + (ptx ? 25 : 0) + 20 * fight
                + 50 * f.mh + 30 * f.aware + 10 * f.nmb + 40 * f.anaph + 25 * f.embol - 45 * f.brady,
            bpSys: -4 * trap - (ptx ? 35 : 0) + 15 * fight + 35 * f.aware + 10 * f.nmb - 45 * f.anaph - 35 * f.embol - 25 * f.brady,
            bpDia: -2.5 * trap - (ptx ? 20 : 0) + 8 * fight + 20 * f.aware + 5 * f.nmb - 25 * f.anaph - 20 * f.embol - 12 * f.brady,
            // Malignant hyperthermia: a late sign. Nothing for three minutes, then about 1 degree every four minutes.
            temp: Math.max(0, mhT - 180) / 240
        };
        return {
            ventPhys: { active: true, spo2: spo2, paco2: paco2, applied: p.applied, ev: ev },
            targets: { spO2: spo2, rr: rr, etco2: etco2 },
            offsets: offsets
        };
    }

    // The keys the ventilator drives directly, and those it nudges.
    var DRIVEN = ['spO2', 'rr', 'etco2'];
    var NUDGED = ['hr', 'bpSys', 'bpDia', 'temp'];
    // Seconds for each anaesthetic event to come on fully (the simulator's own choices).
    var ANAES_RAMP = { mh: 300, aware: 60, nmb: 60, anaph: 90, embol: 30, brady: 15 };

    window.VENT_ENGINE = {
        configFor: configFor, airwayFor: airwayFor, awakeFor: awakeFor, interfaceFor: interfaceFor, airwayCode: airwayCode,
        maskModes: maskModes, UNCONSCIOUS_GCS: UNCONSCIOUS_GCS, driverFor: driverFor, step: step,
        DRIVEN: DRIVEN, NUDGED: NUDGED, CO2_TAU: CO2_TAU
    };
})();
