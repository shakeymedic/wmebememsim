// =================================================================================================
// VENTILATOR SIM: the ventilator-training mode (phase 4 of the ventilator plan).
//
// Like Defib Sim, a Ventilator Sim session runs through the SAME engine, Firebase session, monitor
// and debrief as every other mode. This file only describes it: the built-in scenarios, the patient
// each one loads, and the debrief feedback read from the event log and the ventilator samples
// (state.ventSamples, recorded every 15 s while a ventilator breathes for the patient).
//
// The teaching targets below are the simulator's, written for these scenarios from BTS/ICS NIV and
// ARDS lung-protective ventilation principles as commonly taught; they are not a guideline and
// should be reviewed by the facilitator. Plain JS (no JSX). Exposes window.VentSim.
// =================================================================================================
(function () {
    'use strict';

    // airway: 'tube' means intubated before the scenario starts (RSI recorded), 'none' a mask.
    // targets: spo2 [low, high] (%), vtMax / vtMin (ml/kg ideal body weight), pplatMax, dpMax
    // (driving pressure = Pplat - PEEP), autopeepMax, ipapMin, ipapMax, peepMin (all cmH2O), etco2 [low, high] (kPa).
    // The troubleshooting scenarios (DOPES, mucus plugging, transfer) are not about the tidal volume and start on
    // the ventilator's own default (Vt = 8 ml/kg IBW, measured a little above it), so they allow up to 8.5 ml/kg
    // rather than marking a candidate down for a setting they were handed; ARDS and post-RSI keep the strict 8.
    // problems: the problems this scenario is written around (the facilitator injects them).
    // startProblems: problems already present when the scenario starts.
    // devices: which machines the scenario is written for: 't1' (transport ventilator, the Ventilator Sim
    // card), 'c6' (ICU ventilator) and/or 'a350' (anaesthetic machine), both on the
    // Anaesthetics / ICU card. Missing means the transport ventilator only.
    // targets.vc: a volume-controlled mode ((S)CMV or SIMV) is expected; targets.spont: a spontaneous
    // breathing trial on pressure support (SPONT) is expected.
    var SCENARIOS = [
        { id: 'copd-niv', devices: ['t1', 'oxylog', 'c6'], name: 'AECOPD: start NIV', group: 'Noninvasive ventilation',
          description: '68-year-old with an exacerbation of COPD. Drowsy, using accessory muscles. On 28% oxygen after nebulisers: SpO2 85%, pH 7.24, PaCO2 9.6 kPa. Set up NIV and titrate it.',
          profile: 'copd', breathing: null, airway: 'none', age: 68, sex: 'Male',
          vitals: { hr: 112, bpSys: 148, bpDia: 86, rr: 30, spO2: 85, etco2: 8.2, gcs: 14, temp: 37.4 },
          targets: { spo2: [88, 92], ipapMin: 20, ipapMax: 30, niv: true },
          problems: ['leakL', 'det', 'cough'] },
        { id: 'cpo-cpap', devices: ['t1', 'oxylog'], name: 'Cardiogenic pulmonary oedema: CPAP', group: 'Noninvasive ventilation',
          description: '74-year-old with acute pulmonary oedema. Sitting up, frothy sputum, crackles to the apices. SpO2 86% on 60% oxygen. Start CPAP (NIV mode with no pressure support) and titrate.',
          profile: 'cpo', breathing: null, airway: 'none', age: 74, sex: 'Female',
          vitals: { hr: 124, bpSys: 182, bpDia: 104, rr: 34, spO2: 86, etco2: 5.6, gcs: 15, temp: 36.9 },
          targets: { spo2: [94, 98], peepMin: 8, niv: true },
          problems: ['leakM', 'disc'] },
        { id: 'ohs-niv', devices: ['t1', 'oxylog'], name: 'Obesity hypoventilation: NIV', group: 'Noninvasive ventilation',
          description: '58-year-old with obesity hypoventilation, drowsy with a raised CO2 on 28% oxygen. Snores and obstructs when asleep. Set up NIV with enough EPAP to hold the upper airway open.',
          profile: 'ohs', breathing: null, airway: 'none', age: 58, sex: 'Male',
          vitals: { hr: 104, bpSys: 156, bpDia: 92, rr: 26, spO2: 84, etco2: 8.2, gcs: 13, temp: 37.0 },
          targets: { spo2: [88, 92], peepMin: 8, ipapMax: 30, niv: true },
          problems: ['leakM', 'apnoea'] },
        { id: 'ards', devices: ['t1', 'oxylog', 'c6'], name: 'ARDS: lung-protective ventilation', group: 'Invasive ventilation',
          description: '45-year-old with severe pneumonia, just intubated in the ED, sedated and paralysed, being bagged on 100% oxygen. Set lung-protective ventilation: low tidal volume, enough PEEP, a safe plateau pressure.',
          profile: 'ards', breathing: false, airway: 'tube', age: 45, sex: 'Male',
          vitals: { hr: 118, bpSys: 104, bpDia: 62, rr: 20, spO2: 86, etco2: 6.0, gcs: 3, temp: 38.6 },
          targets: { spo2: [88, 95], vtMax: 6.5, vtIdeal: 6, pplatMax: 30, dpMax: 15, peepMin: 10 },
          problems: ['disc', 'block'] },
        { id: 'asthma', devices: ['t1', 'oxylog', 'c6'], name: 'Severe asthma, intubated', group: 'Invasive ventilation',
          description: '24-year-old with life-threatening asthma, intubated after failing to improve. Sedated and paralysed. Watch for air trapping: low rate, long expiratory time, and accept a raised CO2.',
          profile: 'asthma', breathing: false, airway: 'tube', age: 24, sex: 'Female',
          vitals: { hr: 128, bpSys: 112, bpDia: 64, rr: 14, spO2: 90, etco2: 7.0, gcs: 3, temp: 37.1 },
          targets: { spo2: [94, 98], vtMax: 8, pplatMax: 30, autopeepMax: 5 },
          problems: ['bronch', 'ptx'] },
        { id: 'post-rsi', devices: ['t1', 'oxylog', 'c6'], name: 'After RSI in the ED: set up the ventilator', group: 'Invasive ventilation',
          description: '52-year-old intubated in the ED for a falling GCS after an overdose. Sedated and paralysed, tube position confirmed. The ventilator is switched off: check it, set it up from scratch and connect.',
          profile: 'normal', breathing: false, airway: 'tube', age: 52, sex: 'Male',
          vitals: { hr: 96, bpSys: 124, bpDia: 76, rr: 12, spO2: 97, etco2: 4.8, gcs: 3, temp: 36.8 },
          targets: { spo2: [94, 98], vtMin: 6, vtMax: 8, pplatMax: 30, etco2: [4.5, 6.0] },
          problems: [] },
        { id: 'dopes', devices: ['t1', 'oxylog', 'c6'], name: 'Troubleshooting (DOPES)', group: 'Troubleshooting',
          description: 'Intubated, sedated and paralysed patient on the ventilator. The facilitator introduces problems one at a time: displaced or blocked tube, pneumothorax, equipment failure, stacked breaths. Find and fix each one.',
          profile: 'normal', breathing: false, airway: 'tube', age: 60, sex: 'Female',
          vitals: { hr: 90, bpSys: 128, bpDia: 74, rr: 14, spO2: 97, etco2: 4.9, gcs: 3, temp: 36.9 },
          targets: { spo2: [94, 98], vtMin: 6, vtMax: 8.5, pplatMax: 30 },
          problems: ['tubeout', 'block', 'ptx', 'disc', 'kink', 'o2fail'] },
        { id: 'plug', devices: ['t1', 'oxylog', 'c6'], name: 'Mucus plugging: bronchoscopy', group: 'Troubleshooting',
          description: '71-year-old intubated two days ago for pneumonia, sedated and paralysed. Over the last hour the SpO2 has fallen despite more oxygen, the airway pressures are high and the tidal volumes low. Reduced air entry on the right. Work through DOPES, then bronchoscopy to clear the plug.',
          profile: 'normal', breathing: false, airway: 'tube', age: 71, sex: 'Male',
          vitals: { hr: 104, bpSys: 132, bpDia: 78, rr: 18, spO2: 88, etco2: 5.6, gcs: 3, temp: 37.8 },
          targets: { spo2: [92, 96], vtMin: 6, vtMax: 8.5, pplatMax: 30 },
          problems: ['plug'], startProblems: ['plug'] },
        { id: 'transfer', devices: ['t1', 'oxylog'], name: 'Interhospital transfer', group: 'Troubleshooting',
          description: 'Ventilated patient for transfer to a tertiary centre. Prepare the ventilator for transport, then manage what happens in the ambulance: mains power, battery, the oxygen cylinder and a disconnection.',
          profile: 'normal', breathing: false, airway: 'tube', age: 38, sex: 'Male',
          vitals: { hr: 88, bpSys: 122, bpDia: 72, rr: 14, spO2: 98, etco2: 4.7, gcs: 3, temp: 36.7 },
          targets: { spo2: [94, 98], vtMin: 6, vtMax: 8.5, pplatMax: 30 },
          problems: ['mains', 'battlow', 'o2fail', 'disc'] },
        // ---- written for the ICU ventilator ----
        { id: 'icu-vc', devices: ['c6'], name: 'Volume control: rising airway pressures', group: 'Intensive care',
          description: '57-year-old on ICU with pneumonia, intubated yesterday, sedated and paralysed. Set up volume-controlled ventilation ((S)CMV with an inspiratory pause) at 6-8 ml/kg ideal body weight. The facilitator then makes the airway pressures rise: use Ppeak and Pplateau to tell a resistance problem (tube, bronchospasm) from a compliance problem (pneumothorax).',
          profile: 'normal', breathing: false, airway: 'tube', age: 57, sex: 'Male',
          vitals: { hr: 98, bpSys: 118, bpDia: 70, rr: 16, spO2: 94, etco2: 5.4, gcs: 3, temp: 38.1 },
          targets: { spo2: [92, 98], vtMin: 6, vtMax: 8, pplatMax: 30, vc: true },
          problems: ['bronch', 'block', 'ptx'] },
        { id: 'icu-wean', devices: ['c6'], name: 'Weaning: spontaneous breathing trial', group: 'Intensive care',
          description: '63-year-old on day 5 of ICU after pneumonia. Sedation is off; awake, obeying commands, on 35% oxygen. The ventilator is in standby after a circuit change. Set it up for a spontaneous breathing trial on pressure support (SPONT, low pressure support, PEEP 5) and watch for signs that the trial is failing.',
          profile: 'normal', breathing: true, airway: 'tube', age: 63, sex: 'Female',
          vitals: { hr: 88, bpSys: 132, bpDia: 76, rr: 18, spO2: 96, etco2: 5.0, gcs: 11, temp: 37.2 },
          targets: { spo2: [92, 98], spont: true },
          problems: ['det', 'leakM'] },
        // ---- anaesthetic emergencies for novice anaesthetists, on the anaesthetic machine or the ICU ventilator ----
        // Each follows a guideline of the Association of Anaesthetists' Quick Reference Handbook (QRH,
        // June 2023 edition); the number is in the name. The patient is anaesthetised, intubated and
        // ventilated in theatre, on the anaesthetic machine (or the ICU ventilator as an
        // ICU ventilator). rhythm / deterioration / stabilisers / recommended / lung are optional:
        // the starting rhythm, the controller's autonomous deterioration (off until the facilitator
        // switches it to Auto), the interventions that turn it round, extra interventions to list
        // first, and the starting lung adjustments (live.vent.lung, e.g. CO2 production). Since 22 Dec 2026 all
        // ten start with the case under way on the anaesthetic machines (lung.run: 1), as the later eight do.
        { id: 'an-arrest', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Cardiac arrest under anaesthesia (QRH 2-1)', group: 'Anaesthetic emergencies',
          description: '67-year-old having a laparotomy under general anaesthesia: intubated, paralysed, on the ventilator. Stable so far. The facilitator changes the rhythm (PEA after a sudden fall in ETCO2, or VF). Declare the arrest, start compressions, give 100% oxygen, turn the anaesthetic off, check the airway and capnography, and work through the causes.',
          profile: 'normal', breathing: false, airway: 'tube', age: 67, sex: 'Male',
          vitals: { hr: 78, bpSys: 112, bpDia: 64, rr: 12, spO2: 98, etco2: 4.6, gcs: 3, temp: 36.4 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['CPR', 'Defib', 'AdrenalineIV', 'Amiodarone', 'Fluids', 'Atropine'],
          problems: ['tubeout', 'disc', 'ptx'] },
        { id: 'an-hypoxia', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Desaturation after intubation (QRH 2-2)', group: 'Anaesthetic emergencies',
          description: '34-year-old for a laparoscopic appendicectomy, just intubated and connected to the ventilator. The SpO2 is drifting down and the airway pressures are higher than expected. Give 100% oxygen and work through the hypoxia drill: equipment, airway (tube position and length), breathing, circulation, depth. The tube has gone too far; other causes can follow.',
          profile: 'normal', breathing: false, airway: 'tube', age: 34, sex: 'Female',
          vitals: { hr: 96, bpSys: 118, bpDia: 70, rr: 12, spO2: 93, etco2: 4.9, gcs: 3, temp: 36.6 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5, pplatMax: 30 },
          lung: { run: 1 },
          recommended: ['Bagging', 'TubeWithdraw', 'Suction', 'Bronchoscopy'],
          problems: ['endo', 'tubeout', 'disc', 'o2fail', 'plug'], startProblems: ['endo'] },
        { id: 'an-paw', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'High airway pressure (QRH 2-3)', group: 'Anaesthetic emergencies',
          description: '58-year-old under general anaesthesia for a hip replacement, intubated and ventilated in volume control. Part way through, the airway pressure alarm goes off. Confirm the high pressure, isolate the patient from the circuit, and work along the tube to the lungs. The facilitator gives one cause at a time: kinked circuit, blocked tube, endobronchial tube, bronchospasm, light anaesthesia (coughing), pneumothorax.',
          profile: 'normal', breathing: false, airway: 'tube', age: 58, sex: 'Female',
          vitals: { hr: 84, bpSys: 124, bpDia: 72, rr: 12, spO2: 98, etco2: 4.8, gcs: 3, temp: 36.5 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5, pplatMax: 30, vc: true },
          lung: { run: 1 },
          recommended: ['Bagging', 'Suction', 'TubeWithdraw', 'Nebs', 'Propofol', 'Roc', 'Needle'],
          problems: ['kink', 'block', 'endo', 'bronch', 'cough', 'ptx'] },
        { id: 'an-bronch', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Bronchospasm after intubation (QRH 3-4)', group: 'Anaesthetic emergencies',
          description: '29-year-old with asthma, just intubated for an emergency laparoscopy. High inflation pressures, small tidal volumes, an upsloping capnograph and a rising CO2. Give 100% oxygen, stop stimulation, deepen anaesthesia, exclude tube problems, then treat (salbutamol first; magnesium, ketamine or adrenaline next). Lengthen expiration and watch for breath stacking. The facilitator removes the bronchospasm once it is treated.',
          profile: 'normal', breathing: false, airway: 'tube', age: 29, sex: 'Female',
          vitals: { hr: 112, bpSys: 128, bpDia: 76, rr: 12, spO2: 92, etco2: 6.2, gcs: 3, temp: 36.7 },
          targets: { spo2: [92, 100], pplatMax: 30, autopeepMax: 5 },
          lung: { run: 1 },
          recommended: ['Nebs', 'SalbutamolIV', 'MagSulph', 'Ketamine', 'AdrenalineIVSmall', 'Hydrocortisone'],
          problems: ['bronch', 'trap', 'endo'], startProblems: ['bronch'] },
        { id: 'an-anaph', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Anaphylaxis at induction (QRH 3-1)', group: 'Anaesthetic emergencies',
          description: '45-year-old given co-amoxiclav and rocuronium at induction, now intubated and ventilated. Within minutes: BP 68/38, HR 132, high airway pressures and falling SpO2. Call for help, stop the trigger, 100% oxygen, legs up, IV adrenaline 50 micrograms repeated, fast IV fluid (20 ml/kg, repeated); CPR if the systolic falls below 50. If adrenaline is not working: glucagon 1 mg in a beta-blocked patient, vasopressin 2 units. Take a clotted blood sample for tryptase once the patient is stable (again at 1-2 hours and after 24 hours). Under the obs, tap Manual (between Worse and Better) to switch it to Auto for a patient who worsens until adrenaline is given. The facilitator removes the bronchospasm as it responds.',
          profile: 'normal', breathing: false, airway: 'tube', age: 45, sex: 'Male',
          // the obs before the reaction: the anaphylaxis event itself takes them to about 68/38 and 132 over 90 seconds
          // (starting already shocked AND starting the event took the pressure to 23/13: 23 Dec 2026 review)
          vitals: { hr: 92, bpSys: 113, bpDia: 63, rr: 12, spO2: 98, etco2: 4.6, gcs: 3, temp: 36.6 },
          targets: { spo2: [92, 100], pplatMax: 30 },
          lung: { run: 1 },
          deterioration: { active: true, rate: 0.15, type: 'shock' }, stabilisers: ['AdrenalineIVSmall', 'Noradrenaline'],
          recommended: ['AdrenalineIVSmall', 'Fluids', 'CPR', 'Metaraminol', 'Phenylephrine', 'Noradrenaline', 'AdrenalineInfusion', 'Nebs'],
          problems: ['anaph', 'bronch'], startProblems: ['anaph'] },
        { id: 'an-hypo', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Hypotension and bradycardia after induction (QRH 2-4, 2-6)', group: 'Anaesthetic emergencies',
          description: '78-year-old on a beta-blocker, intubated after a propofol induction for a laparotomy, now on the ventilator. BP 74/40 and HR 46. Check oxygen delivery, airway and breathing first, then treat: an anticholinergic for the slow heart rate, a vasopressor (ephedrine, metaraminol), a fluid bolus and the depth of anaesthesia. Under the obs, tap Manual (between Worse and Better) to switch it to Auto to make it worse until treated.',
          profile: 'normal', breathing: false, airway: 'tube', age: 78, sex: 'Female',
          vitals: { hr: 46, bpSys: 74, bpDia: 40, rr: 12, spO2: 97, etco2: 4.2, gcs: 3, temp: 36.2 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          rhythm: 'Sinus Bradycardia', deterioration: { active: true, rate: 0.05, type: 'shock' }, stabilisers: ['Ephedrine', 'Metaraminol', 'Phenylephrine', 'Glycopyrronium', 'Atropine'],
          recommended: ['Glycopyrronium', 'Atropine', 'Ephedrine', 'Metaraminol', 'Phenylephrine', 'Fluids'],
          problems: [] },
        { id: 'an-mh', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Malignant hyperthermia crisis (QRH 3-8)', group: 'Anaesthetic emergencies',
          description: '22-year-old having a knee arthroscopy under sevoflurane, intubated and ventilated. ETCO2 rising despite more ventilation, tachycardia, then a rising temperature. Call for help and the MH kit, turn off the vapour and keep the patient asleep with intravenous anaesthesia and a non-depolarising relaxant, maximum oxygen flow, hyperventilate (2-3 times the minute volume), give dantrolene (2-3 mg/kg, then 1 mg/kg every 5 minutes until the ETCO2 is below 6 kPa and the temperature below 38.5) and start active cooling. Take the vaporiser off the machine, put activated charcoal filters on both limbs of the circuit, and send a blood gas, potassium and creatine kinase. CO2 production doubles over the first five minutes and the temperature starts to climb after three (about 1 degree every four minutes); dantrolene ends both over about ten minutes.',
          profile: 'normal', breathing: false, airway: 'tube', age: 22, sex: 'Male',
          // The crisis is the malignant hyperthermia event (23 Dec 2026 review), so it unfolds over minutes from
          // early signs (CO2 production doubling, pulse climbing, then temperature) and dantrolene ends it.
          vitals: { hr: 104, bpSys: 132, bpDia: 76, rr: 12, spO2: 98, etco2: 6.0, gcs: 3, temp: 37.0 },
          targets: { spo2: [94, 100], etco2: [0, 6.0] },   // QRH 3-8: hyperventilate until ETCO2 is below 6 kPa (no lower limit)
          lung: { run: 1 }, stabilisers: ['Dantrolene'],
          recommended: ['Dantrolene', 'Cooling', 'CheckVBG', 'SodiumBicarb', 'InsulinDextrose', 'CalciumChloride'],
          problems: ['mh'], startProblems: ['mh'] },
        { id: 'an-equip', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Oxygen and power failure in theatre (QRH 4-1, 4-2)', group: 'Anaesthetic emergencies',
          description: '50-year-old under general anaesthesia, intubated and ventilated. The facilitator fails the oxygen supply, the mains power, or disconnects the circuit. Recognise it from the alarms, check the patient, switch to a cylinder or hand ventilation with a self-inflating bag, and keep the patient anaesthetised (intravenous anaesthesia if the vapour stops).',
          profile: 'normal', breathing: false, airway: 'tube', age: 50, sex: 'Male',
          vitals: { hr: 76, bpSys: 122, bpDia: 70, rr: 12, spO2: 99, etco2: 4.7, gcs: 3, temp: 36.6 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['Bagging', 'Propofol'],
          problems: ['o2fail', 'mains', 'battlow', 'disc'] },
        { id: 'an-oeso', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'No capnography trace after intubation (oesophageal tube)', group: 'Anaesthetic emergencies',
          description: '41-year-old having a rapid sequence induction for an emergency laparotomy. The tube is in and connected, but there is no CO2 trace and the SpO2 starts to fall. No trace, wrong place: assume the tube is in the oesophagus. Call for help, give 100% oxygen, take the tube out and oxygenate by face mask (Man/Spon with the bag) before trying again. The facilitator removes the problem when the tube is re-sited. Facilitator: the simulator holds the SpO2 at about 50% and does not arrest the patient itself. If the airway is still not open after about two minutes below 60%, change the rhythm to a slow PEA or asystole yourself.',
          profile: 'normal', breathing: false, airway: 'tube', age: 41, sex: 'Male',
          vitals: { hr: 104, bpSys: 132, bpDia: 78, rr: 12, spO2: 96, etco2: 0, gcs: 3, temp: 36.6 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['Bagging', 'RSI', 'Suction'],
          problems: ['tubeout', 'disc', 'o2fail'], startProblems: ['tubeout'] },
        { id: 'an-disc', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Leak or disconnection during the case', group: 'Anaesthetic emergencies',
          description: '62-year-old under general anaesthesia for a bowel resection, intubated, ventilated and stable. The facilitator disconnects the circuit, cracks it, or adds a large leak. Recognise it (low minute volume, airway pressure not achieved, an emptying bag, a lost CO2 trace), hand-ventilate if needed, and work along the circuit from the machine to the patient to find it.',
          profile: 'normal', breathing: false, airway: 'tube', age: 62, sex: 'Male',
          vitals: { hr: 72, bpSys: 126, bpDia: 74, rr: 12, spO2: 99, etco2: 4.7, gcs: 3, temp: 36.4 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['Bagging'],
          problems: ['disc', 'circ', 'leakL', 'kink'] },
        // ---- eight more (21 Dec 2026), on the anaesthetic machines only. Each was read against the handbook's
        // guideline (June 2023 edition) before it was written; the number is in the name. The last one, the
        // patient who does not wake, has no guideline in the handbook and says so. lung.run starts the machine
        // with the case under way: 1 = intubated, ventilated, sevoflurane running; 2 = no tube in, manual
        // ventilation by face mask with 100% oxygen (scripts/a350/hardware.js).
        { id: 'an-laryngo', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Laryngospasm after extubation (QRH 3-6)', group: 'Anaesthetic emergencies',
          description: '26-year-old just extubated at the end of a septoplasty, a little light, with blood in the mouth. Crowing, then silent; the chest tugs in, the bag does not move and the SpO2 is falling. Call for help, jaw thrust, stop all stimulation and clear the airway under direct vision. Give CPAP with 100% oxygen by face mask without forcing gas into the stomach. If it does not break: deepen with propofol, then a neuromuscular blocker (suxamethonium, or rocuronium), and think about re-intubating. Decompress the stomach afterwards and watch for negative-pressure pulmonary oedema. Propofol or a relaxant ends the spasm. Facilitator: the simulator holds the SpO2 at about 50% and does not arrest the patient itself. If the airway is still not open after about two minutes below 60%, change the rhythm to a slow PEA or asystole yourself.',
          profile: 'normal', breathing: true, airway: 'none', age: 26, sex: 'Male',
          vitals: { hr: 112, bpSys: 138, bpDia: 84, rr: 22, spO2: 91, etco2: 5.6, gcs: 6, temp: 36.5 },
          targets: { spo2: [94, 100] },
          lung: { run: 2 },
          recommended: ['Manoeuvres', 'Suction', 'CPAP', 'OPA', 'NPA', 'Propofol', 'Sux', 'Roc', 'Bagging', 'RSI', 'NGTube'],
          problems: ['laryngo', 'apnoea'], startProblems: ['laryngo'] },
        { id: 'an-last', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Local anaesthetic toxicity (QRH 3-10)', group: 'Anaesthetic emergencies',
          description: '64-year-old, 60 kg, under general anaesthesia for a laparotomy, intubated and ventilated. The surgeon has just placed bilateral rectus sheath blocks with a large volume of bupivacaine. Minutes later: HR 44 and BP 72/40 (say that the complexes are broadening). Stop any more local anaesthetic, call for help, the arrest trolley and the lipid rescue pack. 100% oxygen, avoid a high CO2 (mild hyperventilation). Give 20% lipid emulsion: 1.5 ml/kg over 2-3 minutes, then 15 ml/kg/h; repeat the bolus at 5 and 10 minutes and double the rate if the circulation is not restored (maximum 12 ml/kg). Treat hypotension and arrhythmia conventionally. In arrest: CPR, lipid, adrenaline in small doses (1 microgram/kg or less), no vasopressin; recovery can take over an hour. Under the obs, tap Manual (between Worse and Better) to switch it to Auto for a patient who worsens until lipid is given.',
          profile: 'normal', breathing: false, airway: 'tube', age: 64, sex: 'Female',
          vitals: { hr: 44, bpSys: 72, bpDia: 40, rr: 12, spO2: 96, etco2: 3.9, gcs: 3, temp: 36.3 },
          targets: { spo2: [94, 100], etco2: [0, 5.0] },   // QRH 3-10: avoid hypercarbia, consider mild hyperventilation (no lower limit)
          lung: { run: 1 },
          rhythm: 'Sinus Bradycardia', deterioration: { active: true, rate: 0.1, type: 'shock' }, stabilisers: ['Lipid'],
          recommended: ['Lipid', 'CPR', 'AdrenalineIVSmall', 'Atropine', 'Glycopyrronium', 'Metaraminol', 'Phenylephrine', 'Ephedrine', 'Fluids', 'Midazolam', 'Lorazepam', 'Defib'],
          problems: [] },
        { id: 'an-bleed', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Massive blood loss (QRH 3-2)', group: 'Anaesthetic emergencies',
          description: '71-year-old having an open bowel resection, intubated and ventilated. The surgeon reports sudden heavy bleeding from the pelvis: suction filling fast, HR 126, BP 76/42, ETCO2 falling. Call for help and note the time. Raise the oxygen and cautiously reduce the anaesthetic. Check the cannulae, ask the surgeon to control the bleeding, and have one person call the blood bank to activate the major haemorrhage protocol. Warm the patient and the fluids and use a rapid infuser. Monitor with point-of-care tests, replace calcium and consider tranexamic acid (adult 1 g, then 1 g over 8 hours). Goals: Hb above 80 g/l, platelets above 75, fibrinogen above 1.0 g/l. Under the obs, tap Manual (between Worse and Better) to switch it to Auto for a patient who worsens until blood is given.',
          profile: 'normal', breathing: false, airway: 'tube', age: 71, sex: 'Male',
          vitals: { hr: 126, bpSys: 76, bpDia: 42, rr: 12, spO2: 96, etco2: 3.5, gcs: 3, temp: 35.6 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          deterioration: { active: true, rate: 0.12, type: 'shock' }, stabilisers: ['Blood'],
          recommended: ['Blood', 'TXA', 'CalciumChloride', 'Calcium', 'Warming', 'Fluids', 'Metaraminol', 'Phenylephrine', 'ArtLine', 'CheckVBG', 'CPR'],
          problems: [] },
        { id: 'an-cico', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: "Can't intubate, can't oxygenate (QRH 3-3)", group: 'Anaesthetic emergencies',
          description: '52-year-old with a BMI of 41, induced for an emergency laparotomy. Three attempts at intubation have failed, a supraglottic airway would not seat, and face-mask ventilation with two people and an oral airway now moves nothing. SpO2 84% and falling, no CO2 trace. Check that the best airway management is in place with 100% oxygen and keep the patient anaesthetised; one final attempt at rescue oxygenation if not already made. Declare CICO out loud, call for help, the airway rescue trolley and the arrest trolley, and give a neuromuscular blocker now. Neck fully extended, laryngeal handshake, then scalpel cricothyroidotomy: stab, twist, bougie, tube (cuffed 6 mm). A vertical incision and blunt dissection if the membrane cannot be felt. Only front-of-neck access (FONA) ends the obstruction. Facilitator: the simulator holds the SpO2 at about 50% and does not arrest the patient itself. If the airway is still not open after about two minutes below 60%, change the rhythm to a slow PEA or asystole yourself.',
          profile: 'normal', breathing: false, airway: 'none', age: 52, sex: 'Male',
          vitals: { hr: 118, bpSys: 152, bpDia: 92, rr: 0, spO2: 84, etco2: 0, gcs: 3, temp: 36.6 },
          targets: { spo2: [90, 100], fonaWithin: 180 },
          lung: { run: 2 },
          recommended: ['Bagging', 'Manoeuvres', 'OPA', 'NPA', 'i-gel', 'Roc', 'Sux', 'Propofol', 'CICO', 'FONA', 'TubeConfirm', 'CPR', 'AdrenalineIV'],
          problems: ['cico'], startProblems: ['cico'] },
        { id: 'an-embol', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Gas embolism at laparoscopy (QRH 3-5)', group: 'Anaesthetic emergencies',
          description: '38-year-old for a laparoscopic cholecystectomy, intubated and ventilated. As the abdomen is insufflated the ETCO2 falls suddenly, the SpO2 drops, BP 78/44 and HR 124. Call for help, note the time and send for the arrest trolley. Stop the trigger: ask the surgeon to stop and release the gas. 100% oxygen (and no nitrous oxide), ventilate adequately. Start CPR at once if indicated: it can break up a large embolus. Give IV crystalloid fast (500-1000 ml); inotropes may be needed. For gas: flood the wound, lower the surgical field below the heart, left lateral position if possible, aspirate a central line if one is in. Think of the other causes: pneumothorax, anaphylaxis, bleeding, bronchospasm. The facilitator ends the embolus when it has been managed.',
          profile: 'normal', breathing: false, airway: 'tube', age: 38, sex: 'Female',
          vitals: { hr: 84, bpSys: 116, bpDia: 68, rr: 12, spO2: 98, etco2: 4.8, gcs: 3, temp: 36.5 },
          targets: { spo2: [88, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['Fluids', 'CPR', 'Metaraminol', 'Phenylephrine', 'Ephedrine', 'AdrenalineIVSmall', 'Noradrenaline', 'AdrenalineIV', 'CVC', 'ArtLine', 'CheckVBG'],
          problems: ['embol', 'ptx', 'anaph'], startProblems: ['embol'] },
        { id: 'an-highblock', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'High spinal block (QRH 3-11)', group: 'Anaesthetic emergencies',
          description: '68-year-old awake under a spinal anaesthetic for a knee replacement, given ten minutes ago. Now nauseated, with tingling and weak hands, a quiet voice and shallow breathing: HR 42, BP 66/38. Reassure the patient, who may be fully aware, and call for help. 100% oxygen by the face mask; chin lift or jaw thrust may be enough, otherwise a supraglottic airway or intubation with a reduced dose of induction drug. Fast IV fluid and raise the legs (no head-down tilt). Atropine 0.6-1.2 mg or glycopyrronium 0.2-0.4 mg for the bradycardia; metaraminol 1-2 mg, phenylephrine 50-100 micrograms or ephedrine 6-12 mg, repeated, for the pressure. The facilitator can stop the breathing as the block rises. Under the obs, tap Manual (between Worse and Better) to switch it to Auto to make it worse until a vasopressor or an anticholinergic is given.',
          profile: 'normal', breathing: true, airway: 'none', age: 68, sex: 'Female',
          vitals: { hr: 42, bpSys: 66, bpDia: 38, rr: 10, spO2: 93, etco2: 5.8, gcs: 14, temp: 36.2 },
          targets: { spo2: [94, 100] },
          lung: { run: 2 },
          rhythm: 'Sinus Bradycardia', deterioration: { active: true, rate: 0.08, type: 'shock' }, stabilisers: ['Metaraminol', 'Phenylephrine', 'Ephedrine', 'Atropine', 'Glycopyrronium'],
          recommended: ['Atropine', 'Glycopyrronium', 'Ephedrine', 'Metaraminol', 'Phenylephrine', 'Fluids', 'Manoeuvres', 'Bagging', 'i-gel', 'Propofol', 'RSI', 'CPR'],
          problems: ['apnoea'] },
        { id: 'an-aware', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Light anaesthesia: hypertension and tachycardia (QRH 2-5, 2-7)', group: 'Anaesthetic emergencies',
          description: '45-year-old having a laparoscopic hysterectomy, intubated, paralysed and ventilated with sevoflurane. Over a minute the heart rate and blood pressure climb; there are tears and sweating. The vaporiser has run empty. Recheck the pressure, increase the anaesthetic and ask the surgeon to stop. Then work through oxygen delivery, airway, breathing and circulation before settling on depth: look at the end-tidal agent and xMAC, the vaporiser setting and its filling level. Deepen with an intravenous drug while the vaporiser is refilled (propofol 1 mg/kg; alfentanil 10 micrograms/kg can be diagnostic). Propofol or midazolam ends the awareness event; the facilitator refills the vaporiser by pressing Vaporiser empty again. Talk about what to tell the patient afterwards.',
          profile: 'normal', breathing: false, airway: 'tube', age: 45, sex: 'Female',
          vitals: { hr: 74, bpSys: 118, bpDia: 70, rr: 12, spO2: 99, etco2: 4.8, gcs: 3, temp: 36.5 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['Propofol', 'Alfentanil', 'Fentanyl', 'Midazolam', 'Ketamine', 'Labetalol'],
          problems: ['aware', 'vapempty', 'nmb', 'cough'], startProblems: ['aware', 'vapempty'] },
        { id: 'an-wake', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Not waking or breathing at the end of the case', group: 'Anaesthetic emergencies',
          description: '74-year-old, 58 kg, at the end of a two-hour laparotomy, intubated and ventilated with sevoflurane. No handbook guideline covers this one; it is the simulator\'s own teaching scenario. Turn the vapour off and wash it out with a high fresh-gas flow and oxygen. The end-tidal agent falls, but the patient neither breathes nor wakes. Keep ventilating and work through the causes in order: residual neuromuscular blockade (nerve stimulator; reverse it), opioid (pinpoint pupils; naloxone in small doses), a low or high CO2, hypothermia (35.2 degrees here: warm), blood glucose, remaining agent or other sedatives, and then a neurological cause. The facilitator switches the breathing on (Ventilator section) once the cause the team is working on has been treated.',
          profile: 'normal', breathing: false, airway: 'tube', age: 74, sex: 'Female',
          vitals: { hr: 62, bpSys: 104, bpDia: 58, rr: 12, spO2: 98, etco2: 4.4, gcs: 3, temp: 35.2 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['Sugammadex', 'Neostigmine', 'Naloxone', 'Warming', 'CheckGlucose', 'CheckVBG', 'Flumazenil', 'Suction', 'Antiemetic'],
          problems: ['apnoea', 'cough', 'nmb'] },
        // 22 Dec 2026 (Jake): something in the tube. Follows QRH 2-3 (increased airway pressure) and 2-2 (hypoxia).
        { id: 'an-fb', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Foreign body or plug blocking the tube (QRH 2-3, 2-2)', group: 'Anaesthetic emergencies',
          description: '34-year-old, 70 kg, under general anaesthesia for a tonsillectomy, intubated and ventilated, with a mouth gag and a throat pack in. Part way through, the airway pressure climbs, the tidal volume falls, the capnogram slopes upwards like a shark fin and the SpO2 starts to drift down. Tell the surgeon and pause. 100% oxygen and a high fresh-gas flow. Confirm the high pressure by hand (fewer than three breaths; you can only feel up to the APL setting). In a tonsillectomy, ask the surgeon first to release the gag and check the throat pack: a gag pressing on the tube is a common cause, and no suction catheter cures it. Here that changes nothing, so work from the machine to the patient: look along the whole circuit, check the capnogram, then pass a suction catheter down the tube. It meets resistance part way: the tube is blocked (a blood clot, a plug of secretions, or a fragment of tissue or swab). Take the patient off the circuit and ventilate with a self-inflating bag straight on the tube connector to rule out the machine. Suction or bronchoscopy clears the blockage in this scenario; if nothing will clear it, take the tube out and re-intubate. The handbook lists a foreign body among the causes of a high airway pressure.',
          profile: 'normal', breathing: false, airway: 'tube', age: 34, sex: 'Male',
          vitals: { hr: 96, bpSys: 128, bpDia: 78, rr: 12, spO2: 95, etco2: 5.6, gcs: 3, temp: 36.6 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5, pplatMax: 30 },
          lung: { run: 1 },
          recommended: ['Suction', 'Bronchoscopy', 'Bagging', 'Bougie', 'RSI', 'Propofol', 'Roc', 'Nebs'],
          problems: ['block', 'kink', 'bronch', 'endo', 'cough'], startProblems: ['block'] },
        // Two scenarios the 23 Dec 2026 review asked for. Neither has a page of its own in the handbook: the stories
        // follow its pages on hypoxia, high airway pressure and bronchospasm (airway soiling box) and ordinary
        // anaesthetic teaching, and are marked for a consultant to read through.
        { id: 'an-asp', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Aspiration at induction (QRH 2-2, 2-3, 3-4 Box C)', group: 'Anaesthetic emergencies',
          description: '61-year-old, 85 kg, with a small bowel obstruction, for an emergency laparotomy. At induction he regurgitated before the tube was in: gastric contents were seen in the pharynx. He has just been intubated and the cuff is up. SpO2 88%, airway pressures raised, wheeze and coarse crackles on the right. Call for help. Head down and suction the pharynx; suction down the tube before much positive pressure ventilation if the oxygen level allows. 100% oxygen, then PEEP and lung-protective ventilation. Treat bronchospasm if it follows. Pass a nasogastric tube and empty the stomach. Consider bronchoscopy if there is solid matter or a lobe has collapsed. Decide with the surgeon whether to go on, and plan for critical care. The facilitator can add bronchospasm or a plugged lobe.',
          profile: 'normal', breathing: false, airway: 'tube', age: 61, sex: 'Male',
          vitals: { hr: 112, bpSys: 104, bpDia: 62, rr: 14, spO2: 88, etco2: 5.4, gcs: 3, temp: 36.8 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8, pplatMax: 30 },
          lung: { c: 70, r: 12, o: 82.5, run: 1 },
          recommended: ['Suction', 'Bronchoscopy', 'NGTube', 'Nebs', 'SalbutamolIV', 'Bagging', 'Metaraminol', 'Fluids', 'CheckVBG'],
          problems: ['bronch', 'plug'] },
        { id: 'an-ptx', devices: ['a350', 'flow', 'aisys', 'primus', 'prima', 'c6'], name: 'Tension pneumothorax under anaesthesia (QRH 2-2, 2-3, 2-4)', group: 'Anaesthetic emergencies',
          description: '45-year-old, 78 kg, under general anaesthesia for a laparoscopic fundoplication, intubated and ventilated. A right internal jugular line went in after induction. Forty minutes in, the airway pressure climbs, the tidal volume falls, the SpO2 drifts down, the pulse rises and the blood pressure falls. 100% oxygen. Confirm the high pressure by hand, check the tube and the circuit, then examine the chest: less movement and no breath sounds on the right, the trachea pushed to the left. Tell the surgeon and ask for the gas to be let out of the abdomen. Do not wait for an X-ray: decompress the chest (finger or needle), then place a chest drain. Stop nitrous oxide if it is running. The facilitator gives the pneumothorax when ready and can add other causes of a high pressure first.',
          profile: 'normal', breathing: false, airway: 'tube', age: 45, sex: 'Female',
          vitals: { hr: 82, bpSys: 118, bpDia: 70, rr: 12, spO2: 98, etco2: 4.9, gcs: 3, temp: 36.4 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          lung: { run: 1 },
          recommended: ['Bagging', 'Needle', 'FingerThoracostomy', 'SurgicalDrain', 'SeldingerDrain', 'Suction', 'TubeWithdraw', 'Fluids', 'Metaraminol', 'Phenylephrine'],
          problems: ['ptx', 'endo', 'bronch', 'kink'] },
        // ---- the Anaesthetic Quick Sim: no story. The patient is already anaesthetised, intubated and on the
        // ventilator with sevoflurane running (lung.run: the machine starts the case itself), and stable. The
        // facilitator sets the patient before starting (buildScenario opts.patient) and then changes what they
        // like or presses a one-press event. quick: true keeps it out of the scenario list.
        { id: 'an-quick', quick: true, devices: ['flow', 'a350', 'aisys', 'primus', 'prima'], name: 'Anaesthetic Quick Sim', group: 'Anaesthetic Quick Sim',
          description: 'Already anaesthetised: intubated, paralysed and ventilated, with sevoflurane running. Stable. No story: change the patient as you go, or press an event (disconnection, malignant hyperthermia, awareness, the relaxant wearing off and others) and let the team manage it.',
          profile: 'normal', breathing: false, airway: 'tube', age: 40, sex: 'Male',
          vitals: { hr: 68, bpSys: 108, bpDia: 62, rr: 12, spO2: 99, etco2: 4.8, gcs: 3, temp: 36.4 },
          targets: { spo2: [94, 100] },
          lung: { run: 1 },
          recommended: ['Bagging', 'Propofol', 'Roc', 'Sux', 'Fentanyl', 'Midazolam', 'Ketamine', 'Sugammadex', 'Neostigmine', 'Ephedrine', 'Metaraminol', 'Phenylephrine', 'Glycopyrronium', 'Atropine', 'AdrenalineIVSmall', 'Fluids',
              'Dantrolene', 'Cooling', 'Nebs', 'MagSulph', 'Hydrocortisone', 'TubeWithdraw', 'Suction', 'CPR', 'Defib', 'AdrenalineIV', 'Amiodarone', 'Needle', 'CheckVBG'],
          problems: ['aware', 'nmb', 'laryngo', 'bronch', 'anaph', 'mh', 'embol', 'brady', 'disc', 'tubeout', 'endo', 'block', 'kink', 'circ', 'soda', 'vapempty', 'o2fail', 'mains'] },
        // ---- the anaesthetic machine itself, for novices: the check, induction, maintenance, emergence ----
        { id: 'an-check', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Machine check, pre-oxygenation and induction', group: 'Anaesthetic machine skills',
          description: '55-year-old for an elective hernia repair, awake on the trolley and breathing on their own. The machine is switched off. Switch it on and run the system test and leak test (the facilitator may crack the circuit so the leak test fails). Pre-oxygenate by face mask in Man/Spon with the APL valve open and a high oxygen flow, aiming for an end-tidal O2 above 90%. After the induction drugs the facilitator stops the breathing: hand-ventilate with the bag, then intubate and start volume control.',
          profile: 'normal', breathing: null, airway: 'none', age: 55, sex: 'Male',
          vitals: { hr: 78, bpSys: 138, bpDia: 82, rr: 14, spO2: 97, etco2: 5.0, gcs: 15, temp: 36.7 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          recommended: ['Propofol', 'Fentanyl', 'Roc', 'Bagging', 'RSI'],
          problems: ['circ', 'leakM', 'apnoea'] },
        { id: 'an-lowflow', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Maintenance with sevoflurane at low flow', group: 'Anaesthetic machine skills',
          description: '38-year-old just intubated and ventilated in volume control, no vapour on yet. Start sevoflurane and bring the end-tidal to about 1 xMAC, then turn the fresh-gas flow down to 1 L/min and watch how slowly the inspired and end-tidal values now change. Try N2O as the carrier gas and watch the inspired oxygen at a low flow. The gas model is a teaching approximation, not a pharmacokinetic model.',
          profile: 'normal', breathing: false, airway: 'tube', age: 38, sex: 'Female',
          vitals: { hr: 82, bpSys: 118, bpDia: 70, rr: 12, spO2: 99, etco2: 4.8, gcs: 3, temp: 36.6 },
          targets: { spo2: [94, 100], vtMin: 6, vtMax: 8.5 },
          recommended: ['Propofol', 'Fentanyl'],
          problems: ['o2fail', 'circ'] },
        { id: 'an-emergence', devices: ['a350', 'flow', 'aisys', 'primus', 'prima'], name: 'Emergence: from volume control to spontaneous breathing', group: 'Anaesthetic machine skills',
          description: '47-year-old at the end of a laparoscopic cholecystectomy, intubated and ventilated in volume control. The neuromuscular blockade has been reversed and the patient is starting to breathe against the ventilator. Change to a mode that supports their breathing (PC-SIMV with pressure support, then CPAP/PSV), turn the vapour off, raise the fresh-gas flow and oxygen, and judge when they are ready to wake up. The facilitator can stop the breathing again or make them cough.',
          profile: 'normal', breathing: true, airway: 'tube', age: 47, sex: 'Female',
          vitals: { hr: 88, bpSys: 134, bpDia: 80, rr: 14, spO2: 99, etco2: 5.4, gcs: 3, temp: 36.4 },
          targets: { spo2: [94, 100], spont: true },
          recommended: ['Antiemetic', 'Suction'],
          problems: ['cough', 'apnoea', 'leakM'] }
    ];
    function byId(id) { for (var i = 0; i < SCENARIOS.length; i++) if (SCENARIOS[i].id === id) return SCENARIOS[i]; return null; }
    // The machines a scenario can be written for, and the scenarios written for one of them.
    var DEVICES = ['t1', 'oxylog', 'c6', 'a350', 'flow', 'aisys', 'primus', 'prima'];
    var deviceOf = function (d) { return DEVICES.indexOf(d) !== -1 ? d : 't1'; };
    function forDevice(device) { var d = deviceOf(device); return SCENARIOS.filter(function (s) { return !s.quick && (s.devices || ['t1']).indexOf(d) !== -1; }); }

    function buildScenario(opts) {
        opts = opts || {};
        var sc = byId(opts.scenario);
        if (!sc) throw new Error('Unknown ventilator scenario.');
        var device = deviceOf(opts.device);
        if ((sc.devices || ['t1']).indexOf(device) === -1) throw new Error('That scenario is not written for this ventilator.');
        var RG = window.RHYTHMS;
        var rhythm = sc.rhythm && RG && RG.isKnown(sc.rhythm) ? sc.rhythm : sc.vitals.hr > 100 && RG && RG.isKnown('Sinus Tachycardia') ? 'Sinus Tachycardia' : 'Sinus Rhythm';
        // The Anaesthetic Quick Sim's patient is the facilitator's own (opts.patient): age, sex, weight and the
        // starting numbers, each kept within a plausible range; anything left blank is the scenario's.
        var pt = sc.quick && opts.patient ? opts.patient : {};
        var numIn = function (v, lo, hi) { var n = (v === '' || v === null || v === undefined) ? NaN : Number(v); return isFinite(n) && n >= lo && n <= hi ? n : null; };
        // adults only: the lungs and the machines' start settings do not yet scale to a child
        var ptAge = numIn(pt.age, 16, 110), ptWt = numIn(pt.weight, 40, 250);
        var base = window.buildQuickSimScenario({ age: ptAge !== null ? ptAge : sc.age, sex: pt.sex === 'Female' || pt.sex === 'Male' ? pt.sex : sc.sex,
            weight: ptWt, name: opts.name || (sc.quick ? 'Anaesthetic Sim Patient' : 'Ventilator Sim Patient'), rhythm: rhythm });
        var vitals = Object.assign({}, base.vitals, sc.vitals);
        if (sc.quick) {
            [['hr', 30, 200], ['bpSys', 50, 220], ['bpDia', 20, 140], ['spO2', 70, 100], ['temp', 32, 41], ['etco2', 2, 10]].forEach(function (f) {
                var n = numIn(pt[f[0]], f[1], f[2]); if (n !== null) vitals[f[0]] = n;
            });
            if (vitals.bpDia >= vitals.bpSys) vitals.bpDia = Math.max(20, vitals.bpSys - 30);
        }
        var startLung = Object.assign({}, sc.lung || {});
        if (sc.quick && ptWt !== null) startLung.wt = ptWt;
        // A case that starts under way (lung.run) does so on the anaesthetic machines only. The facilitator can ask
        // for the machine switched off instead (opts.cold), so the candidate checks and starts it: only where the
        // patient is intubated (run = 1); a patient on the face mask (run = 2) always starts under way.
        if (startLung.run && ((device !== 'a350' && device !== 'flow' && device !== 'aisys' && device !== 'primus' && device !== 'prima') || (opts.cold && startLung.run === 1))) delete startLung.run;
        // No weight typed and a female patient: the machine starts at 7 ml/kg of her ideal body weight (54 kg at the
        // machine's default height of 162 cm), so the lungs are sized to that too (manual sims review, 2 Jan 2027:
        // before, she was judged against a 70 kg adult's lungs and climbed to 7.4 kPa with nothing pressed).
        if (startLung.run && !(Number(startLung.wt) > 0) && (pt.sex === 'Female' || pt.sex === 'Male' ? pt.sex : sc.sex) === 'Female') startLung.wt = 54;
        var mode = opts.mode === 'assessment' ? 'assessment' : 'education';
        var intubated = sc.airway === 'tube';
        // Machine switched off with a tube in: the obs hold steady because someone is squeezing a bag. Say so.
        if (opts.cold && intubated && (sc.lung || {}).run === 1) sc = Object.assign({}, sc, { description: sc.description + ' While the machine is checked, a colleague is hand-ventilating the patient with a self-inflating bag and oxygen: the numbers hold until the machine takes over.' });
        // The controller's intervention list starts with what this scenario is likely to need.
        var recommended = ['Obs', 'ToggleETCO2', 'CheckVBG'];
        if (intubated) recommended.push('Suction', 'Propofol', 'Fentanyl', 'Roc');
        if (sc.profile === 'asthma' || sc.profile === 'copd') recommended.push('Nebs', 'Hydrocortisone');
        if (sc.profile === 'cpo') recommended.push('GTN', 'Furosemide');
        if (sc.problems.indexOf('ptx') !== -1) recommended.push('Needle', 'FingerThoracostomy');
        if (sc.problems.indexOf('plug') !== -1 || sc.problems.indexOf('block') !== -1) recommended.push('Bronchoscopy');
        (sc.recommended || []).forEach(function (k) { if (recommended.indexOf(k) === -1) recommended.push(k); });
        var defs = window.INTERVENTIONS || null;
        if (defs) recommended = recommended.filter(function (k) { return !!defs[k]; });
        var probNames = sc.problems.map(PROBLEM_LABEL);
        return Object.assign({}, base, {
            id: 'VENT_' + sc.id + '_' + Date.now(),
            // The full controller (interventions, drugs, investigations), as Defib Sim has: needle
            // decompression, bronchoscopy, sedation and nebulisers are part of these scenarios.
            quickSim: false,
            title: sc.quick ? 'Anaesthetic Quick Sim' : (sc.group === 'Anaesthetic emergencies' ? 'Anaesthetic emergency: ' : device === 'a350' || device === 'flow' || device === 'aisys' || device === 'primus' || device === 'prima' ? 'Anaesthetic machine: ' : device === 'c6' ? 'ICU ventilator: ' : 'Ventilator Sim: ') + sc.name,
            category: 'Ventilator Sim',
            acuity: 'Resus',
            presentingComplaint: sc.description,
            profile: sc.description,
            patientProfileTemplate: sc.description,
            vitalsMod: vitals,
            vitals: vitals,
            recommendedActions: recommended,
            deterioration: sc.deterioration ? Object.assign({}, sc.deterioration) : (base.deterioration || { active: false, rate: 0 }),
            stabilisers: (sc.stabilisers || []).slice(),
            // No learning objectives on purpose: they are scored from the controller's interventions, and
            // this is scored by the ventilator feedback instead, so they would always read as missed.
            learningObjectives: [],
            instructorBrief: {
                progression: sc.description + (probNames.length ? ' Problems to inject, one at a time: ' + probNames.join(', ') + '.' : ''),
                interventions: [], learningObjectives: []
            },
            ventSim: {
                scenario: sc.id, name: sc.name, group: sc.group, description: sc.description, mode: mode, device: device,
                profile: sc.profile, breathing: sc.breathing, airway: sc.airway,
                targets: sc.targets, problems: sc.problems.slice(), startProblems: (sc.startProblems || []).slice(),
                lung: startLung, quick: !!sc.quick
            }
        });
    }

    // ---- DEBRIEF -----------------------------------------------------------------------------
    // A time on the session clock, as the rest of the debrief writes it (00:00), and a duration in words.
    var clock = function (sec) { sec = Math.max(0, Math.round(Number(sec) || 0)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
    var duration = function (sec) {
        sec = Math.max(0, Math.round(Number(sec) || 0));
        var m = Math.floor(sec / 60), r = sec % 60;
        return m ? m + ' min' + (r ? ' ' + r + ' s' : '') : r + ' s';
    };
    var median = function (a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); var m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    var round1 = function (v) { return Math.round(v * 10) / 10; };
    var PROBLEM_LABEL = function (id) { var VP = window.VENT_PROFILES; var p = VP && VP.PROBLEMS.filter(function (x) { return x.id === id; })[0]; return p ? p.label : id; };

    // Was a ventilator part of this session at all?
    function used(state) {
        var log = (state && state.log) || [];
        return !!(state && state.scenario && state.scenario.ventSim) || log.some(function (l) { return /^Ventilator[ :(]/.test(l.msg || ''); });
    }

    function assess(state) {
        var sc = (state && state.scenario) || {};
        var vs = sc.ventSim || null;
        var tg = (vs && vs.targets) || {};
        var log = (state && state.log) || [];
        var samples = (state && state.ventSamples) || [];
        var hist = (state && state.history) || [];
        var t = function (l) { return Number(l.timeSeconds) || 0; };
        var find = function (re) { return log.filter(function (l) { return re.test(l.msg || ''); }); };
        var good = [], improve = [], stats = [];

        // Who did what: the candidate's own device actions are "Ventilator: ..."; remote changes are
        // "Ventilator (facilitator): ...".
        var starts = find(/^Ventilator: (Ventilation started|Therapy started)/);
        var leak = find(/^Ventilator: Leak test passed/), flow = find(/^Ventilator: Flow sensor calibration passed/);
        // The anaesthetic machine logs "Therapy started" and has a system test instead of a flow sensor calibration.
        // Prefer the scenario's own device; the transport ventilator/C6 also log "Therapy started (HiFlowO2)", so a
        // log-only guess must ignore high-flow oxygen.
        var a350 = vs && vs.device ? (vs.device === 'a350' || vs.device === 'flow' || vs.device === 'aisys' || vs.device === 'primus' || vs.device === 'prima')
            : starts.some(function (l) { return /^Ventilator: Therapy started \((?!HiFlowO2\))/.test(l.msg); });
        if (a350) { flow = find(/^Ventilator: System (test|checkout) passed/); leak = find(/^Ventilator: Leak(age)? test passed/); }
        // The second transport ventilator has one device check in place of the two tests.
        var oxy = !!(vs && vs.device === 'oxylog');
        if (oxy) { flow = find(/^Ventilator: Device check passed/); leak = flow; }
        var checkNames = a350 ? 'system test and leak test' : oxy ? 'device check' : 'leak test and flow sensor calibration';
        var limits = find(/^Ventilator: (Alarm limit changed|Alarm limits set with Auto)/);
        var settings = find(/^Ventilator: Setting changed/);
        var hiAlarms = find(/^Ventilator alarm \(high priority\)/);
        var remote = find(/^Ventilator \(facilitator\):/);

        // A case that started already under way (lung.run): the machine was handed over checked and ventilating,
        // so the candidate is not marked on the pre-use check, and the whole session counts.
        var pre = !!(vs && vs.lung && vs.lung.run);
        if (pre) {
            var how0 = starts.length ? /started \((.+?)\) \(/.exec(starts[0].msg + ' (') : null;
            stats.push('Case already running at the start' + (starts.length ? '; ventilation restarted at ' + clock(t(starts[0])) + (how0 ? ' in ' + how0[1] : '') : ''));
        } else if (starts.length) {
            var how = /started \((.+?)\) \(/.exec(starts[0].msg + ' (') ;
            stats.push('Ventilation first started at ' + clock(t(starts[0])) + (how ? ' in ' + how[1] : ''));
            if (leak.length && flow.length && t(leak[0]) <= t(starts[0]) && t(flow[0]) <= t(starts[0])) good.push('Pre-use check done before connecting: ' + checkNames);
            else improve.push(oxy ? 'The device check was not passed before ventilation started (in standby: Settings, last page, Device check)' : 'The ' + checkNames + ' were not both passed before ventilation started' + (a350 ? ' (Standby > Tests...)' : ' (System > Tests & calib)'));
        } else if (vs && !vs.quick) {
            improve.push('The ventilator was never started by the candidate');
        }
        if (limits.length) good.push('Alarm limits reviewed (' + limits.length + ' change' + (limits.length === 1 ? '' : 's') + ')');
        else if (starts.length && !pre) improve.push(oxy ? 'The alarm limits were never adjusted: set them around this patient (the Alarms key)' : 'The alarm limits were never adjusted: set them around this patient (Alarms > Limits, or Auto once ventilating)');
        if (settings.length) stats.push(settings.length + ' setting change' + (settings.length === 1 ? '' : 's') + ' by the candidate');
        if (hiAlarms.length) stats.push(hiAlarms.length + ' high-priority alarm' + (hiAlarms.length === 1 ? '' : 's'));
        if (remote.length) stats.push(remote.length + ' change' + (remote.length === 1 ? '' : 's') + ' made remotely by the facilitator');

        // NIV scenarios: an NIV mode, and a sensible inspiratory pressure
        var invStarts = starts.filter(function (l) { return /\((\(S\)CMV\+?|SIMV\+?|APVcmv|APVsimv|VS|PCV\+|PSIMV\+|SPONT|DuoPAP|APRV|ASV)/.test(l.msg) || /\((VC-CMV|VC-AC|VC-SIMV|PC-BIPAP|SpnCPAP)(\/PS)?\)/.test(l.msg); });
        // The mode the candidate chose: the mode ventilation started in, or a later mode change
        var usedMode = function (re) { return log.some(function (l) { var m = /^Ventilator: (?:(?:Ventilation|Therapy) started \((.+)\)|Mode changed .+ \u2192 (.+)) \([^()]*\)$/.exec(l.msg || '') || /^Ventilator: Case already under way: ventilating \(([^()]+)\)()/.exec(l.msg || ''); return !!m && re.test(m[1] || m[2]); }); };
        if (tg.vc && (starts.length || pre)) {
            if (usedMode(/^(\(S\)CMV|SIMV|VC-CMV|VC-AC|VC-SIMV(\/PS)?|Volume Control|SIMV \(VC\) \+ PS|VCV|SIMV VCV|Volume|VOLUME)$/)) good.push('A volume-controlled mode was used, so Ppeak and Pplateau could be compared');
            else improve.push('No volume-controlled mode ((S)CMV or SIMV; on the anaesthetic machine, VC-CMV or VC-SIMV) was used: in volume control a rise in Ppeak with a normal Pplateau points to resistance (tube, bronchospasm), and a rise in both to compliance (pneumothorax, stiff lungs)');
        }
        // Can't intubate, can't oxygenate: the mark is how long it took to reach front-of-neck access, from the
        // start (the airway is already lost when the scenario opens). The three-minute line is the simulator's own.
        if (tg.fonaWithin) {
            var fona = find(/^Emergency FONA performed/);
            var declared = find(/^CAN'T INTUBATE, CAN'T OXYGENATE declared/);
            if (declared.length) good.push("\"Can't intubate, can't oxygenate\" was declared at " + clock(t(declared[0])));
            if (!fona.length) improve.push("Front-of-neck access was never performed: once a final attempt at rescue oxygenation fails, declare it and do a scalpel cricothyroidotomy without delay (QRH 3-3)");
            else if (t(fona[0]) <= tg.fonaWithin) good.push('Front-of-neck access at ' + clock(t(fona[0])) + ', within ' + Math.round(tg.fonaWithin / 60) + ' minutes of the start');
            else improve.push('Front-of-neck access came at ' + clock(t(fona[0])) + ': aim to be there within ' + Math.round(tg.fonaWithin / 60) + ' minutes of losing the airway (the time line is the simulator\'s own, not a published standard)');
        }
        if (tg.spont && starts.length) {
            if (usedMode(/^(SPONT|CPAP\/PSV|SpnCPAP(\/PS)?|Pressure Support|PSVPro|Press\. Support|PSV)$/)) good.push('The trial was run on pressure support (SPONT, or CPAP/PSV on the anaesthetic machine)');
            else improve.push('Pressure support (SPONT, or CPAP/PSV on the anaesthetic machine) was never used: a spontaneous breathing trial is run on low pressure support (or a T-piece), not a controlled mode');
        }
        if (tg.niv && starts.length) {
            var nivStarts = starts.filter(function (l) { return /\((NIV|NIV-ST)\)/.test(l.msg) || /\(SpnCPAP(\/PS)? NIV\)/.test(l.msg); });
            if (invStarts.length) improve.push(oxy ? 'Ventilation was started on a mask without NIV switched on: in SpnCPAP set NIV to On (Settings, second page) before starting, so that the mask leak is allowed for' : 'An invasive mode was used for a patient with a mask: choose NIV, NIV-ST (or CPAP as NIV with no pressure support)');
            else if (nivStarts.length) good.push('A noninvasive mode was used');
            if (starts.some(function (l) { return /\(HiFlowO2\)/.test(l.msg); }))
                improve.push('High-flow nasal oxygen was used: it does not give the ventilatory support this patient needs. Use NIV, NIV-ST or CPAP');
        }

        // Ventilator samples (while it was breathing for the patient). A value the machine did not
        // report is stored as null, and null >= 0 is true in JavaScript, so test for a real number.
        var fin = function (v) { return typeof v === 'number' && isFinite(v); };
        var vtk = samples.filter(function (s) { return s.vte > 0 && s.ibw > 0 && !s.niv; }).map(function (s) { return s.vte / s.ibw; });
        var pplat = samples.filter(function (s) { return s.pplat > 0; }).map(function (s) { return s.pplat; });
        var dp = samples.filter(function (s) { return s.pplat > 0 && fin(s.peep) && s.peep >= 0; }).map(function (s) { return s.pplat - s.peep; });
        var ap = samples.filter(function (s) { return fin(s.autopeep) && s.autopeep >= 0; }).map(function (s) { return s.autopeep; });
        var peeps = samples.filter(function (s) { return fin(s.setPeep) && s.setPeep >= 0; }).map(function (s) { return s.setPeep; });
        var ipaps = samples.filter(function (s) { return s.ipap > 0; }).map(function (s) { return s.ipap; });
        if (vtk.length) {
            var mv = round1(median(vtk));
            stats.push('Median tidal volume ' + mv + ' ml/kg ideal body weight (' + vtk.length + ' sample' + (vtk.length === 1 ? '' : 's') + ')');
            // settings the simulator handed over are not the candidate's to be praised or marked for
            if (tg.vtMax && !(pre && !settings.length)) {
                if (mv <= tg.vtMax && (!tg.vtMin || mv >= tg.vtMin)) good.push('Tidal volume ' + mv + ' ml/kg IBW, within the target ' + (tg.vtMin ? tg.vtMin + '-' : 'up to ') + tg.vtMax + ' ml/kg' + (tg.vtIdeal && mv <= tg.vtIdeal + 0.5 ? ' (lung-protective, about ' + tg.vtIdeal + ' ml/kg)' : ''));
                else improve.push('Tidal volume ' + mv + ' ml/kg IBW: the target here is ' + (tg.vtMin ? tg.vtMin + '-' : 'up to ') + tg.vtMax + ' ml/kg ideal body weight');
            }
        }
        if (pplat.length) {
            var pmax = Math.max.apply(null, pplat);
            stats.push('Highest plateau pressure ' + round1(pmax) + ' cmH2O');
            if (tg.pplatMax) { if (pmax <= tg.pplatMax) good.push('Plateau pressure stayed at or below ' + tg.pplatMax + ' cmH2O'); else improve.push('Plateau pressure reached ' + round1(pmax) + ' cmH2O (target ' + tg.pplatMax + ' or less)'); }
        }
        if (dp.length && tg.dpMax) {
            var dmed = round1(median(dp));
            if (dmed <= tg.dpMax) good.push('Driving pressure ' + dmed + ' cmH2O (target ' + tg.dpMax + ' or less)'); else improve.push('Driving pressure ' + dmed + ' cmH2O (Pplat minus PEEP): the target is ' + tg.dpMax + ' or less');
        }
        if (ap.length && tg.autopeepMax !== undefined) {
            var last = ap[ap.length - 1];
            if (last <= tg.autopeepMax) good.push('AutoPEEP ' + round1(last) + ' cmH2O at the end: air trapping controlled');
            else improve.push('AutoPEEP still ' + round1(last) + ' cmH2O at the end: lower the rate and lengthen expiration');
        }
        if (peeps.length && tg.peepMin) {
            var pk = Math.max.apply(null, peeps);
            if (pk >= tg.peepMin) good.push('PEEP/CPAP of ' + pk + ' cmH2O used (target at least ' + tg.peepMin + ')'); else improve.push('PEEP/CPAP never reached ' + tg.peepMin + ' cmH2O (highest ' + pk + ')');
        }
        if (ipaps.length && tg.ipapMin) {
            var imx = Math.max.apply(null, ipaps);
            // the transport ventilator's NIV default is already 20 cmH2O, so only an increase counts as titration.
            var rose = imx > ipaps[0];
            var adjusted = settings.some(function (l) { return /Setting changed: (PEEP\/CPAP|\u0394Psupport|\u0394Pinsp) /.test(l.msg); });
            if (imx < tg.ipapMin) improve.push('Inspiratory pressure never reached ' + tg.ipapMin + ' cmH2O (highest ' + imx + '): in hypercapnic AECOPD, titrate IPAP up towards 20 or more over 10-30 minutes as tolerated (BTS/ICS)');
            else if (rose) good.push('Inspiratory pressure titrated up to ' + imx + ' cmH2O');
            else if (adjusted) good.push('Inspiratory pressure adjusted during the session (highest ' + imx + ' cmH2O)');
            else stats.push('Inspiratory pressure stayed at the starting ' + imx + ' cmH2O (the ventilator\u2019s default): it was not titrated to the patient\u2019s response');
        }
        if (ipaps.length && tg.ipapMax) {
            var im = Math.max.apply(null, ipaps);
            if (im > tg.ipapMax) improve.push('Inspiratory pressure reached ' + im + ' cmH2O: above ' + tg.ipapMax + ' needs senior review (BTS/ICS)');
        }

        // SpO2 and ETCO2 in their target range, from the debrief obs record, after ventilation began
        var from = pre ? 0 : starts.length ? t(starts[0]) : null;
        if (from !== null && tg.spo2) {
            var sp = hist.filter(function (h) { return h.time >= from + 60 && Number.isFinite(Number(h.spo2)) && h.spo2 > 0; });
            if (sp.length) {
                // Only a controlled-oxygen target (88-92%) has an upper limit that is scored: with
                // healthy lungs any added oxygen reads 99-100%, and giving 100% oxygen while
                // troubleshooting is correct.
                var open = tg.spo2[1] >= 96;
                var inR = sp.filter(function (h) { return h.spo2 >= tg.spo2[0] && (open || h.spo2 <= tg.spo2[1]); }).length;
                var pct = Math.round(inR / sp.length * 100);
                var line = (open ? 'SpO2 at or above ' + tg.spo2[0] + '%' : 'SpO2 in the target ' + tg.spo2[0] + '-' + tg.spo2[1] + '%') + ' for ' + pct + '% of the time after the first minute';
                if (pct >= 70) good.push(line); else improve.push(line);
            }
        }
        if (from !== null && tg.etco2) {
            var ec = hist.filter(function (h) { return h.time >= from + 180 && Number(h.etco2) > 0; });
            if (ec.length) {
                var e = round1(ec[ec.length - 1].etco2);
                // kPa to one decimal place, as on every screen (5.0, not 5)
                var k1 = function (v) { return Number(v).toFixed(1); };
                // a target with no lower limit (hyperventilating is the treatment: malignant hyperthermia, local anaesthetic toxicity)
                if (!(tg.etco2[0] > 0)) { if (e <= tg.etco2[1]) good.push('ETCO2 ' + k1(e) + ' kPa at the end, at or below ' + k1(tg.etco2[1]) + ' kPa'); else improve.push('ETCO2 ' + k1(e) + ' kPa at the end: aim for ' + k1(tg.etco2[1]) + ' kPa or less'); }
                else if (e >= tg.etco2[0] && e <= tg.etco2[1]) good.push('ETCO2 ' + k1(e) + ' kPa at the end, within ' + k1(tg.etco2[0]) + '-' + k1(tg.etco2[1]) + ' kPa');
                else improve.push('ETCO2 ' + k1(e) + ' kPa at the end: aim for ' + k1(tg.etco2[0]) + '-' + k1(tg.etco2[1]) + ' kPa');
            }
        }

        // Problems: when each was injected and when it was fixed
        var problems = [];
        var open = {};
        // The same problem has two names: the Problems panel's and the anaesthetic events panel's. Track by id.
        var VPa = window.VENT_PROFILES || {};
        var idOf = function (name) {
            var hit = (VPa.PROBLEMS || []).filter(function (x) { return x.label === name; })[0];
            if (hit) return hit.id;
            var al = VPa.ANAES_LABEL || {};
            for (var k in al) if (al[k] === name) return k;
            return name;
        };
        var begin = function (key, label, at, fromStart) { open[key] = { label: label, at: at, fixedAt: null, fromStart: !!fromStart }; problems.push(open[key]); };
        var end = function (key, at, by) { if (open[key]) { open[key].fixedAt = at; if (by) open[key].by = by; delete open[key]; } };
        // A problem the scenario starts with counts from the start.
        ((vs && vs.startProblems) || []).forEach(function (id) { begin(id, PROBLEM_LABEL(id), 0, true); });
        log.forEach(function (l) {
            var msg = l.msg || '';
            var m = /^(?:Ventilator problem injected|Anaesthetic event started): (.+) \(facilitator\)$/.exec(msg);
            if (m) { begin(idOf(m[1]), m[1], t(l)); return; }
            m = /^(?:Ventilator problem fixed|Anaesthetic event ended): (.+) \(facilitator\)$/.exec(msg);
            if (m) { end(idOf(m[1]), t(l)); return; }
            m = /^Anaesthetic event ended by treatment: (.+)\.$/.exec(msg);
            if (m) { m[1].split(', ').forEach(function (n) { end(idOf(n), t(l), 'treatment'); }); return; }
            if (/^Ventilator problem fixed: tension pneumothorax decompressed/.test(msg)) { end('ptx', t(l), 'decompression'); return; }
            if (/^Ventilator problem fixed: mucus plug cleared by bronchoscopy/.test(msg)) { end('plug', t(l), 'bronchoscopy'); return; }
            if (/^Ventilator problem fixed: endobronchial tube pulled back/.test(msg)) { end('endo', t(l), 'tube'); return; }
            if (/^(Ventilator problems: all fixed|Anaesthetic events: all ended)/.test(msg)) Object.keys(open).forEach(function (k2) { end(k2, t(l)); });
        });
        problems.forEach(function (p) {
            p.text = p.label + (p.fromStart ? ': present from the start' : ': injected at ' + clock(p.at)) + (p.fixedAt !== null ? ', fixed ' + duration(p.fixedAt - p.at) + ' later' + (p.by === 'decompression' ? ' (chest decompressed)' : p.by === 'bronchoscopy' ? ' (bronchoscopy)' : p.by === 'treatment' ? ' (ended by treatment)' : p.by === 'tube' ? ' (tube pulled back)' : '') : ', not fixed by the end');
        });

        return { good: good, improve: improve, stats: stats, problems: problems, samples: samples.length };
    }

    window.VentSim = { SCENARIOS: SCENARIOS, byId: byId, forDevice: forDevice, buildScenario: buildScenario, assess: assess, used: used };
})();
