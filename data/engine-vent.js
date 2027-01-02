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
            // An anaesthetic machine that has stopped (battery empty) still has the patient on its circuit: it
            // reports no ventilation, so a paralysed patient is apnoeic instead of frozen (22 Dec 2026).
            var stopped = m && m.state === 'ambient' && VP && VP.isAnaes(VP.modelOf(m.model));
            if (!m || (m.state !== 'ventilating' && !stopped) || !m.phys || !(Number(m.phys.on) > 0)) return;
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
        // An anaesthetic machine's circle can hold less oxygen than air (an oxygen supply failure at low flow,
        // nitrous oxide at low flow): the patient breathes what is there. The ventilators never give less than air.
        var fio2 = clamp(num(ph.fio2, 0.21), VP && VP.isAnaes(cfg.model) ? 0.05 : 0.21, 1);
        var peep = clamp(num(ph.peep, 0), 0, 40);
        var r = clamp(num(ph.r, 1), 0, 4);
        var gap = co2Gap(lung);
        // A tube in the oesophagus: the ventilator blows into the stomach (no alveolar ventilation, no CO2).
        var tubeOut = hasProb(cfg, 'tubeout');
        if (tubeOut) r = 0.2;
        var det = hasProb(cfg, 'det'), ptx = hasProb(cfg, 'ptx');
        var anaes = !!(VP && VP.isAnaes(cfg.model));
        // Gas reaching the alveoli, for oxygen: none with the tube in the oesophagus, and next to none counts as none.
        var rO2 = tubeOut ? 0 : r < 0.02 ? 0 : r;
        // The anaesthetic events (the facilitator's one-press buttons): how long each has been in,
        // kept with the physiology so each comes on over its own time (ANAES_RAMP).
        var evPrev = (prev && prev.active && prev.ev) || {}, ev = {}, f = {};
        Object.keys(ANAES_RAMP).forEach(function (id) {
            // on: one second nearer full effect; off: wears off twice as fast as it came on, except malignant
            // hyperthermia, which settles over about ten minutes of dantrolene and cooling (the simulator's own figure)
            var lvl = hasProb(cfg, id) ? Math.min(ANAES_RAMP[id], num(evPrev[id], 0) + 1) : Math.max(0, num(evPrev[id], 0) - (id === 'mh' ? 0.5 : 2));
            if (lvl > 0) ev[id] = lvl;
            f[id] = lvl / ANAES_RAMP[id];
        });
        // the temperature of malignant hyperthermia keeps climbing while it is in, and cools once treated
        var mhT = hasProb(cfg, 'mh') ? Math.min(960, num(evPrev.mhT, 0) + 1) : Math.max(0, num(evPrev.mhT, 0) - 1);
        if (mhT > 0) ev.mhT = mhT;
        var p = prev && prev.active ? prev : {
            active: true,
            spo2: clamp(num(shown && shown.spO2, 95), 40, 100),
            // no CO2 on the screen at the start (a closed airway, a tube in the oesophagus) says nothing about the blood's
            paco2: clamp((num(shown && shown.etco2, 0) >= 2 ? num(shown.etco2, 0) : lung.paco2 - gap) + gap, 3, 15),
            fa: fio2,
            applied: { hr: 0, bpSys: 0, bpDia: 0 }
        };
        // Oxygenation: the shunt falls with PEEP; PaO2 from the alveolar gas equation (simplified).
        var shunt = Math.max(0.05, lung.s0 - lung.sPeep * peep + (det ? 0.05 : 0)) + 0.06 * f.mh + 0.15 * f.embol + 0.1 * f.anaph;
        // The oxygen in the lungs (22 Dec 2026, after the anaesthetists' review). While gas moves, the alveolar
        // oxygen follows what is breathed in (about 20 s at normal ventilation, slower with less). With no
        // ventilation (a disconnection, a tube in the oesophagus, a closed airway, a stopped machine) the patient
        // lives on the oxygen already in the lungs: about 250 ml/min from a 2 litre reservoir, so the fraction
        // falls by roughly 11% a minute. From 45% oxygen that gives 90% saturation at about three minutes; from
        // 100% about eight. Standard apnoea physiology; the sizes are approximations.
        // A case that starts with no gas reaching the lungs (can't oxygenate, laryngospasm, a tube in the oesophagus)
        // and a low saturation starts with the oxygen store that saturation stands for, not a lungful of the
        // machine's oxygen: otherwise the saturation would climb for minutes before it fell (23 Dec 2026 review).
        if (!(prev && prev.active) && (rO2 < 0.05 || hasProb(cfg, 'cico') || hasProb(cfg, 'laryngo')) && p.spo2 < 97) {
            var faLo = 0.03, faHi = fio2;
            for (var it = 0; it < 20; it++) { var faMid = (faLo + faHi) / 2; if (sev(faMid * 95 * (1 - shunt) * 7.5) < p.spo2) faLo = faMid; else faHi = faMid; }
            // a closed airway starts exactly there ("84% and falling"); a tube in the wrong place or a circuit that is off
            // keeps at least 15% in the lungs, about 45 seconds above 90% to notice it (the simulator's own figure)
            p.fa = hasProb(cfg, 'cico') || hasProb(cfg, 'laryngo') ? faHi : Math.max(faHi, Math.min(fio2, 0.15));
        }
        var fa = clamp(num(p.fa, fio2), 0.02, 1);
        var pao2;
        if (anaes) {
            // On the anaesthetic machines the whole balance is kept: oxygen carried in by alveolar ventilation
            // (the patient's usual, 5.6 l/min with normal lungs, times r) against the 250 ml/min the body takes from a
            // 2.3 litre reservoir (half as much again in malignant hyperthermia). At normal ventilation the
            // alveolar fraction settles about 6% below the inspired; breaths that barely clear the dead space
            // cannot keep up, and the saturation falls even on a high oxygen setting.
            // (lungs sized to a given weight are counted as the 70 kg adult's here: oxygen use and the reservoir shrink with them)
            var vaOwn = num(lung.rrBase, 16) * (num(lung.vtBase, 0.5) - num(lung.vd, 0.15)) / (lung.wf || 1);
            var vaL = rO2 * (vaOwn > 0.5 ? vaOwn : 5.6);
            fa = clamp(fa + (vaL * (fio2 - fa) - 0.25 * (1 + 0.5 * f.mh)) / 2.3 / 60, 0.02, 1);
            pao2 = Math.max(1.5, fa * 95 * (1 - shunt));
        } else {
            fa = clamp(fa + 0.05 * Math.min(rO2, 2) * (fio2 - fa) - (0.11 / 60) * Math.max(0, 1 - rO2 / 0.15), 0.02, 1);
            pao2 = Math.max(1.5, (fa * 95 - (rO2 > 0 ? p.paco2 / 0.8 : 5)) * (1 - shunt));
        }
        var spo2T = clamp(sev(pao2 * 7.5), 40, 100);
        // True shunt: blood past collapsed lung stays venous (about 65%) whatever the oxygen. A mucus
        // plug: PEEP above 5 reopens a little of it (1% of the flow per cmH2O), never more than 40%.
        // A tension pneumothorax: until it is decompressed.
        var qs = (lung.ptxShunt || 0) * f.ptx + (lung.plug ? Math.max(lung.plug * 0.6, lung.plug - 0.01 * Math.max(0, peep - 5)) : 0) + (lung.oneLung || 0);
        // The anaesthetic events that spoil gas exchange do so as true shunt too, so the saturation falls even on
        // 50% oxygen or more (the simulator's own sizes: embolus about 90%, anaphylaxis 92%, hyperthermia 96%).
        qs += 0.25 * f.embol + 0.2 * f.anaph + 0.1 * f.mh;
        // Bronchospasm and a blocked tube leave lung units badly ventilated: the saturation sits in the mid 90s
        // on 50% oxygen until it is treated (the simulator's own sizes).
        qs += (hasProb(cfg, 'bronch') ? 0.15 : 0) + (hasProb(cfg, 'block') ? 0.1 : 0);
        if (qs > 0) spo2T = (1 - Math.min(qs, 0.9)) * spo2T + Math.min(qs, 0.9) * 65;
        // A tube in the oesophagus or a closed airway (laryngospasm; can't intubate, can't oxygenate) needs no rule
        // of its own: no gas reaches the alveoli, so the oxygen store above runs down.
        var shut = hasProb(cfg, 'cico') || hasProb(cfg, 'laryngo');
        // Below 85% the fall slows (a mixed venous reserve): a mask coming off a
        // hypoxic patient takes a minute or two to bottom out, not seconds.
        var rate = spo2T < p.spo2 && p.spo2 < 85 ? 0.02 : SPO2_RATE;
        spo2T = Math.max(spo2T, 50);
        var spo2 = p.spo2 + (spo2T - p.spo2) * rate;
        // CO2: the trainer's curve of PaCO2 against alveolar ventilation.
        var target = lung.floor + (lung.paco2 - lung.floor) * Math.exp(-0.5 * (r - 1));
        // A patient who is not breathing for themselves (full check, 2 Jan 2027): CO2 is inversely proportional to
        // alveolar ventilation, as it is in life. The trainer's curve above barely moved (a doubled rate took the
        // ETCO2 from 5.0 to 4.5 kPa and it could not go below 3.9), so over-ventilation looked harmless. The
        // patient's usual CO2 is met at the ventilation an anaesthetised or sedated adult needs (about 0.72 of the
        // awake figure: 7 ml/kg at 12 a minute). On the ICU and transport ventilators the figure is 0.9: a sedated
        // patient in the emergency department or ICU is not under general anaesthesia, which lowers CO2 production
        // by roughly a fifth, and those ventilators' own defaults (8 ml/kg at 12 a minute) then give a normal CO2.
        // The two figures are the simulator's own, not measurements. Below half the usual ventilation the store rule further down carries the same law on.
        // Awake patients on a mask (NIV, CPAP) keep the curve, which was chosen for them.
        if (cfg.breathing === false || lung.sedated) target = clamp(lung.paco2 * (anaes ? 0.72 : 0.9) / Math.max(r, 0.5), 2.0, 16);
        target = Math.min(target, lung.paco2 + 4) * (lung.vco2 || 1);   // CO2 production scales it (the trainer's rule)
        // "Tiring" raises the CO2 of a patient who breathes for themselves; it means nothing in a paralysed one.
        if (det && !(anaes && cfg.breathing === false)) target += 2.5;
        // Malignant hyperthermia: CO2 production doubles over five minutes. An exhausted absorber:
        // the patient breathes their own CO2 back in (the machine reports the inspired CO2).
        target *= 1 + f.mh;
        // Bronchospasm ventilates the lungs unevenly, so the CO2 runs higher even when the set volume still goes in
        // (anaesthetic machines only; 1.5 kPa is the simulator's own size).
        if (anaes && hasProb(cfg, 'bronch')) target += 1.5;
        var fico2 = clamp(num(driver.mon && driver.mon.fico2, 0), 0, 5);
        target += fico2;
        var paco2;
        // An intubated patient on an ICU or transport ventilator follows the same model once ventilation
        // is below half the patient's usual (whole-simulator review, 22 Dec 2026): before, no ventilation
        // at all settled at about 6 kPa within a minute. With ventilation at half or more, and for an awake
        // patient on a mask (NIV, CPAP), the quicker curve stays: a deliberately compressed time course
        // (settling in 3 to 5 minutes), so a change of settings shows within a teaching session.
        var store = anaes || (Number(ph.inv) > 0 && (tubeOut || r < 0.5));
        if (store) {
            // On the anaesthetic machines (22 Dec 2026, after the anaesthetists' review) the CO2 moves at a
            // believable speed. Where it is heading: the trainer's curve while ventilation is at least half the
            // patient's usual, and below that in inverse proportion to it (no ventilation, no limit). How fast it
            // climbs: at most about 0.6 kPa a minute with no ventilation (the textbook 1.5 kPa in the first
            // minute then 0.4 to 0.5 a minute, averaged), less the more of the CO2 made is still being breathed
            // out (0.7 is the relative ventilation of an anaesthetised adult at 7 ml/kg and 12 a minute). Once
            // ventilation is back the extra washes out over three to four minutes. Approximations, not measurements.
            // (while the relaxant is wearing off the patient's own breaths keep the CO2 from climbing, however much they fight)
            var rCO2 = tubeOut || r < 0.02 ? 0 : hasProb(cfg, 'nmb') ? Math.max(r, 0.72) : r;
            var made = (lung.vco2 || 1) * (1 + f.mh);
            // Malignant hyperthermia (full check, 2 Jan 2027): the unexplained rise in end-tidal CO2 is the early
            // sign, and at the speed above it was only 0.5 kPa in the first three minutes, so a team saw a
            // tachycardia alone. The extra CO2 now counts twice towards the speed of the climb (about 1 kPa at
            // three minutes, 2.5 at five); where it is heading is unchanged. The simulator's own size.
            var madeFast = made + (lung.vco2 || 1) * f.mh;
            var steady = rCO2 >= 0.5 ? target : Math.min(16, target * 0.5 / Math.max(rCO2, 0.01));
            var climb = (0.6 / 60) * Math.max(anaes ? 0.25 : 0.5, madeFast - Math.min(1, rCO2 / (anaes ? 0.7 : 1)));
            paco2 = clamp(p.paco2 + (steady > p.paco2 ? Math.min((steady - p.paco2) / 90, climb) : (steady - p.paco2) / 120), 2, 16);
        } else paco2 = p.paco2 + (target - p.paco2) / CO2_TAU;
        var conn = Number(ph.conn) > 0;
        var rr = clamp(Math.round(num(ph.rr, 0)), 0, 60);
        // A failing circulation carries less CO2 to the lungs: the end-tidal value falls with the blood pressure
        // (full at a systolic of 90, down to 55% at 40; the simulator's own sizes).
        var sbp = num(shown && shown.bpSys, 120);
        var lowFlow = sbp > 0 ? clamp(0.55 + 0.45 * (sbp - 40) / 50, 0.55, 1) : 1;
        // No gas through the circuit: nothing to measure at the mouth.
        // An embolus: blood no longer reaches ventilated lung, so far less CO2 comes out with each breath.
        // On the anaesthetic machines the same goes for any breath too small to reach the alveoli (a closed airway, a total leak).
        var etco2 = conn && rr > 0 && !tubeOut && !hasProb(cfg, 'cico') && !(anaes && r < 0.02) ? clamp((paco2 - gap) * (1 - 0.55 * f.embol) * (hasProb(cfg, 'laryngo') ? 0.25 : 1) * lowFlow, 0, 15) : 0;   // laryngospasm: a tiny trace
        // HR rises with hypoxia and hypercapnia; air trapping lowers BP (as in the trainer).
        // Only on an invasive ventilator: in NIV the measured AutoPEEP mostly reflects a short
        // expiration from leak and TI max, not a hyperinflated chest.
        // Not with a closed airway: the pressure the machine measures there never reaches the chest.
        var trap = shut ? 0 : Math.min(10, Math.max(0, num(ph.autopeep, 0) - 3)) * (Number(ph.inv) > 0 ? 1 : 0.25);
        // An awake patient fighting the ventilator is distressed: HR and BP rise with the share of
        // breaths they fight (the simulator's illustrative values, up to +20/min and +15/+8 mmHg).
        var fight = clamp(num(ph.fight, 0), 0, 1);
        // Depth of anaesthesia (23 Dec 2026 review): an anaesthetic machine reports the end-tidal agent as a multiple
        // of MAC (phys.mac). Deep, above 1.3 MAC: the pressure falls and the heart slows a little, fully at 2.3 MAC.
        // Light, below 0.4 MAC after anaesthesia was established, in a ventilated patient who is not breathing for
        // themselves and has no intravenous hypnotic or opioid running: the pulse and pressure rise. Not while the
        // awareness or malignant hyperthermia events are in (they have their own signs), and not when no gas is
        // reaching the lungs. Each comes on over about two minutes. All the sizes are the simulator's own.
        var macNow = Number(ph.mac), depPrev = (prev && prev.active && num(prev.dep, 0)) || 0, depSeen = !!(prev && prev.active && prev.depSeen);
        var depTarget = 0;
        if (anaes && isFinite(macNow) && Number(ph.conn) > 0 && r >= 0.05) {
            if (macNow >= 0.5) depSeen = true;
            var ivOn = ((cur && cur.activeDrugs) || []).some(function (d) { return d && IV_DEPTH.indexOf(d.key) !== -1; });
            if (macNow > 1.3) depTarget = clamp(macNow - 1.3, 0, 1);
            else if (macNow < 0.4 && depSeen && cfg.breathing === false && !ivOn && !f.aware && !f.mh && !hasProb(cfg, 'mh')) depTarget = -clamp((0.4 - macNow) / 0.4, 0, 1);
        }
        var dep = depPrev + clamp(depTarget - depPrev, -1 / 120, 1 / 120);
        var deep = Math.max(0, dep), light = Math.max(0, -dep);
        var offsets = {
            // A tension pneumothorax also obstructs venous return (until it is decompressed or fixed).
            // profound hypoxia (below 65%) turns the tachycardia into a bradycardia
            hr: (spo2 < 88 ? (88 - spo2) * 1.5 : 0) - (spo2 < 65 ? (65 - spo2) * 9 : 0) + (paco2 > 9 ? 6 : 0) + 45 * f.ptx + 20 * fight
                + 50 * f.mh + 30 * f.aware + 10 * f.nmb + 40 * f.anaph + 25 * f.embol - 35 * f.brady + (shut ? 15 : 0) - 8 * deep + 15 * light,
            bpSys: -4 * trap - 35 * f.ptx + 15 * fight + 35 * f.aware + 10 * f.nmb - 45 * f.anaph - 35 * f.embol - 42 * f.brady + (shut ? 15 : 0) - 40 * deep + 20 * light,
            bpDia: -2.5 * trap - 20 * f.ptx + 8 * fight + 20 * f.aware + 5 * f.nmb - 25 * f.anaph - 20 * f.embol - 24 * f.brady + (shut ? 8 : 0) - 22 * deep + 12 * light,
            // Malignant hyperthermia: a late sign. Nothing for three minutes, then about 1 degree every four minutes.
            temp: Math.max(0, mhT - 180) / 240
        };
        return {
            ventPhys: { active: true, spo2: spo2, paco2: paco2, fa: fa, applied: p.applied, ev: ev, dep: dep, depSeen: depSeen },
            targets: { spO2: spo2, rr: rr, etco2: etco2 },
            offsets: offsets
        };
    }

    // The keys the ventilator drives directly, and those it nudges.
    var DRIVEN = ['spO2', 'rr', 'etco2'];
    var NUDGED = ['hr', 'bpSys', 'bpDia', 'temp'];
    // Seconds for each anaesthetic event to come on fully (the simulator's own choices).
    // Intravenous drugs that keep a patient asleep or settled while the vapour is low (for the depth rule in step()).
    var IV_DEPTH = ['Propofol', 'Midazolam', 'Ketamine', 'Fentanyl', 'Alfentanil', 'Morphine', 'Thiopentone', 'Etomidate'];
    // (a tension pneumothorax builds over a minute instead of arriving in one second: full check, 2 Jan 2027)
    var ANAES_RAMP = { mh: 300, aware: 180, nmb: 60, anaph: 90, embol: 30, brady: 15, ptx: 60 };

    window.VENT_ENGINE = {
        configFor: configFor, airwayFor: airwayFor, awakeFor: awakeFor, interfaceFor: interfaceFor, airwayCode: airwayCode,
        maskModes: maskModes, UNCONSCIOUS_GCS: UNCONSCIOUS_GCS, driverFor: driverFor, step: step,
        DRIVEN: DRIVEN, NUDGED: NUDGED, CO2_TAU: CO2_TAU
    };
})();
