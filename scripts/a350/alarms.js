/* ======================= alarms ======================= */
/* Priorities: high !!! red, medium !! yellow, low ! cyan ([IFU2] p. 197). The texts and priorities are the IFU's
   "Alarm - Cause - Remedy" table ([IFU1] pp. 201-218) except those marked "simulator's wording". Where the IFU
   lists two priorities for one alarm (it is downgraded by ALARM RESET), the first is used. Thresholds and delays
   the IFU does not give are the simulator's. */
const ALARMS = {
  phigh:    {t:'Airway pressure high', p:'hi', f:'pip'},
  pcont:    {t:'Airway press. continuously high', p:'hi', f:'peep'},
  plow:     {t:'Airway pressure not achieved', p:'med', f:'pip'},
  plimit:   {t:'Tidal volume not achieved', p:'med', f:'vt'},
  apnea:    {t:'Apnoea', p:'med'},
  apnea2:   {t:'Apnoea', p:'hi'},                                      /* the IFU: !! escalating to !!! */
  apvent:   {t:'Apnoea Ventilation', p:'med'},                         /* RRmin backup breaths in PSV */
  mvlow:    {t:'Minute volume low', p:'med', f:'mv'},
  mvhigh:   {t:'Minute volume high', p:'med', f:'mv'},
  o2low:    {t:'FiO2 low', p:'hi', f:'o2'},
  o2high:   {t:'FiO2 high', p:'med', f:'o2'},
  etco2high:{t:'etCO2 high', p:'med', f:'co2'},
  etco2low: {t:'etCO2 low', p:'med', f:'co2'},
  xmachigh: {t:'Inspiratory xMAC high', p:'med', f:'mac'},            /* insp. 3 xMAC or more for over 180 s ([IFU1] pp. 161, 214) */
  xmachigh2:{t:'Inspiratory xMAC high', p:'hi', f:'mac'},             /* insp. 5 xMAC, or insp. 3 and exp. 2.5 for over 30 s */
  xmaclow:  {t:'xMAC low', p:'low', f:'mac'},                         /* ! then !! after 60 s unless acknowledged ([IFU1] pp. 118-119) */
  xmaclow2: {t:'xMAC low', p:'med', f:'mac'},
  agent2:   {t:'Second agent detected', p:'low', f:'ag'},
  fglow:    {t:'Fresh gas low or leakage', p:'hi'},
  inco2:    {t:'Inspiratory CO2 high', p:'med'},
  nofg:     {t:'No fresh-gas flow', p:'hi'},
  o2fail:   {t:'Central O2 supply low', p:'hi'},
  addo2:    {t:'"Add. O2" activated', p:'med'},
  mains:    {t:'Power failure', p:'low'},
  battmed:  {t:'Battery charge low', p:'low'},
  batthi:   {t:'Battery charge very low', p:'med'},
  battdead: {t:'Battery empty', p:'hi'},                              /* simulator's wording */
  /* raised by the shared engine for other machines; never by the anaesthetic machine */
  discpat:  {t:'Disconnection', p:'hi'}, vlimit:{t:'Volume limited', p:'low'}, chkplim:{t:'Check Pmax', p:'low'}, plimchg:{t:'Pressure limit changed', p:'low'},
  losspeep: {t:'PEEP not achieved', p:'med'}, highpeep:{t:'PEEP high', p:'med'}, exobs:{t:'Expiration obstructed', p:'hi'},
  vtlow:{t:'VT low', p:'med'}, vthigh:{t:'VT high', p:'med'}, fhigh:{t:'RR high', p:'med'}, flow:{t:'RR low', p:'med'},
  lowo2:{t:'FiO2 low', p:'hi'}, higho2:{t:'FiO2 high', p:'med'}, irv:{t:'IRV', p:'low'}, maxleak:{t:'Leakage', p:'low'}, asvtarget:{t:'Target not met', p:'low'}, cpron:{t:'CPR', p:'low'}
};
/* what each alarm means and what to check: the simulator's summary, written from the causes and remedies in the IFU's
   "Alarm - Cause - Remedy" table, not the manufacturer's own text */
const HELP = {
  phigh:'<ul><li>The airway pressure reached the Paw high limit, so the breath was cut short.</li><li>Check the patient (coughing, light anaesthesia, bronchospasm), the tube and the hoses (kinked or blocked), the settings and the alarm limit.</li><li>If in doubt, hand-ventilate in Man/Spon to feel the lungs.</li></ul>',
  highpeep:'<ul><li>The pressure at the end of breathing out is staying well above the set PEEP.</li><li>Look for a kinked or blocked expiratory limb or filter, and for breaths stacking (not enough time to breathe out).</li></ul>',
  pcont:'<ul><li>The pressure in the breathing system has stayed high between breaths.</li><li>In Man/Spon: is the APL valve closed with the bag overfilling? Open it (Spont) or lower the fresh-gas flow.</li><li>Check the settings, the breathing circuit and the tube, and whether the patient is breathing against the machine.</li></ul>',
  plow:'<ul><li>The set pressure is not being reached: gas is escaping or not enough is coming in.</li><li>Check the fresh-gas settings and the bag, then look for a leak or a disconnection along the circuit and at the tube.</li></ul>',
  plimit:'<ul><li>The volume breath was limited at Pmax, so less than the set VT went in.</li><li>Check the settings and Pmax, the patient\'s compliance (stiff lungs, bronchospasm, a blocked or endobronchial tube) and whether they are breathing against the machine.</li></ul>',
  apnea:'<ul><li>No breathing or ventilation has been detected. Start hand ventilation now.</li><li>Check the ventilation settings and whether the patient can breathe on their own.</li><li>Ventilating and still no CO2: think disconnection, oesophageal intubation or no cardiac output.</li></ul>',
  apnea2:'<ul><li>Still no breathing or ventilation. Ventilate by hand now.</li><li>Ventilating and still no CO2: disconnection, oesophageal intubation or cardiac arrest.</li></ul>',
  apvent:'<ul><li>In PSV the patient did not trigger a breath, so the machine is giving backup breaths at RRmin.</li><li>Check whether the patient can breathe on their own and the Trigger setting, or change to a pressure- or volume-controlled mode.</li></ul>',
  mvlow:'<ul><li>Less gas is going in and out each minute than the lower limit.</li><li>Check the patient, the settings, the tube or mask (a leak or a disconnection) and the alarm limit.</li></ul>',
  mvhigh:'<ul><li>The minute volume is above the upper limit. Check the settings, the patient and the alarm limit.</li></ul>',
  o2low:'<ul><li>The inspired oxygen has fallen below the limit.</li><li>Check FG O2 and the fresh-gas flow (with N2O at a low flow the oxygen in the circle falls), a large leak in the breathing system, and the O2 supply.</li></ul>',
  o2high:'<ul><li>The inspired oxygen is above the upper limit. Check FG O2 and the fresh-gas settings.</li></ul>',
  etco2high:'<ul><li>The end-tidal CO2 is above the limit. Check the ventilation (rate and volume).</li><li>Think of rebreathing, malignant hyperthermia, sepsis or a CO2 load.</li></ul>',
  etco2low:'<ul><li>The end-tidal CO2 is below the limit. Check the ventilation.</li><li>Think of over-ventilation, a leak, a falling cardiac output or an embolus.</li></ul>',
  xmachigh:'<ul><li>The inspired agent has been 3 xMAC or more for over 3 minutes.</li><li>Check the vaporiser and the fresh-gas settings: a high dial with a high flow overdoses quickly.</li></ul>',
  xmachigh2:'<ul><li>The inspired agent is 5 xMAC or more, or 3 xMAC with an end-tidal of 2.5 xMAC for over 30 seconds.</li><li>Turn the vaporiser down now and check the fresh-gas settings. Check the patient: blood pressure and heart rate.</li></ul>',
  xmaclow:'<ul><li>The end-tidal agent has fallen below the limit the machine set by itself: risk of awareness.</li><li>Check the patient, the vaporiser setting and its filling level, and the breathing system and bag for leaks.</li><li>If the current xMAC is what you want (for example at the end of the case), acknowledge with ALARM RESET: the xMAC monitoring then stays off until the agent is turned up again.</li></ul>',
  agent2:'<ul><li>The gas module can see two anaesthetic agents, for example just after changing the vaporiser.</li><li>Check the fresh-gas settings and flush the system if needed; wait for the first agent to wash out.</li></ul>',
  fglow:'<ul><li>The fresh-gas flow is not enough to keep the breathing system full: the bag is emptying.</li><li>Refill the system now, for example with O2+. Then check the fresh-gas settings, and look for a leak or a disconnection at the circuit, the tube or the mask.</li></ul>',
  nofg:'<ul><li>No fresh gas is flowing. Set a FG flow.</li><li>If the mixer has failed, use the O2 switch on Add. O2, and keep the patient anaesthetised (intravenously if the vapour has stopped).</li></ul>',
  o2fail:'<ul><li>The central (pipeline) O2 supply pressure is low.</li><li>Open the O2 cylinder or check the pipeline, check the patient\'s SpO2 and call for help (QRH 4-1).</li><li>Have a self-inflating bag and an oxygen cylinder ready.</li></ul>',
  addo2:'<ul><li>The O2 switch is on Add. O2: the emergency O2 flow goes straight into the breathing system.</li><li>When it is no longer needed, turn the flow down and set the switch back to Aux. O2.</li></ul>',
  mains:'<ul><li>Mains power is not available: the machine is running on its battery. Restore the mains supply (QRH 4-2).</li></ul>',
  battmed:'<ul><li>The battery charge is low and there is no mains power. Restore the mains supply.</li></ul>',
  batthi:'<ul><li>The battery is nearly empty and the machine will shut down soon. Restore mains power and get ready to ventilate by hand (self-inflating bag) with intravenous anaesthesia.</li></ul>',
  battdead:'<ul><li>The battery is empty: the ventilator has stopped. Ventilate by hand with a self-inflating bag and keep the patient anaesthetised intravenously.</li></ul>'
};
const PRI_ORDER = {hi:3, med:2, low:1};
HELP.xmaclow2 = HELP.xmaclow;
HELP.inco2 = '<ul><li>The patient is breathing CO2 back in.</li><li>Check the CO2 absorber and change it if it is used up. Until then raise the fresh-gas flow above the minute volume.</li><li>Check the valves of the breathing system.</li></ul>';
const PRI_MARK = {hi:'!!!', med:'!!', low:'!'};
const active = new Map();
const inactive = new Map();
const history = [];
function raise(id) {
  if (!active.has(id)) {
    active.set(id, clockStr());
    inactive.delete(id);
    logEvent(ALARMS[id].t, ALARMS[id].p);
  }
}
function clear(id) { if (active.has(id)) { inactive.set(id, active.get(id)); active.delete(id); lowBeeped.delete(id); } }
function logEvent(t, p) {
  ventReport(t, p);
  history.unshift({time: clockStr(), wall: wallClock(), t, p}); if (history.length > 60) history.pop();
  if (win === 'alarms') renderWindow();
}
let msgCycle = 0;
/* how long the first apnoea alarm stands before the second, higher one (the later machines give their own time) */
let APNEA2_AFTER = () => 30;
function topAlarms() {
  return [...active.keys()].map(id => ({id, ...ALARMS[id]})).sort((a, b) => PRI_ORDER[b.p] - PRI_ORDER[a.p]);
}
const PATIENT_ALARMS = ['phigh', 'highpeep', 'pcont', 'plow', 'plimit', 'apnea', 'apnea2', 'apvent', 'mvlow', 'mvhigh', 'o2low', 'o2high', 'etco2high', 'etco2low', 'fglow', 'nofg', 'inco2', 'xmachigh', 'xmachigh2', 'xmaclow', 'xmaclow2', 'agent2'];
/* The xMAC alarms. From the IFU: the monitoring starts by itself once agent is being given, the inspiratory xMAC is
   above the expiratory and the expiratory reaches about 0.3; its lower limit follows the xMAC up to at most 1.0;
   "xMAC low" is ! and becomes !! after 60 s; ALARM RESET acknowledges it and switches the monitoring off until the
   inspiratory xMAC is above the expiratory again. "Inspiratory xMAC high": 3 xMAC for over 180 s (!!); 3 with an
   expiratory 2.5 for over 30 s, or 5 (!!!). How the limit follows the xMAC is not given: here it is 70% of the
   highest expiratory xMAC reached (the simulator's rule). */
function macAlarms(dt) {
  const im = inspMAC(), em = xMAC(), moving = B.now - B.lastStart < 12 && !G.ySealed && !P.disc;
  G.macHiT = im >= 3 ? G.macHiT + dt : 0;
  G.macHi2T = im >= 3 && em >= 2.5 ? G.macHi2T + dt : 0;
  if (im >= 5 || G.macHi2T > 30) { clear('xmachigh'); raise('xmachigh2'); }
  else { clear('xmachigh2'); if (G.macHiT > 180) raise('xmachigh'); else clear('xmachigh'); }
  if (!G.macMon && im > em + 0.05 && em >= 0.3 && moving) { G.macMon = true; G.macPeak = em; G.macLim = 0; logEvent('xMAC monitoring active', 'info'); }
  if (G.macMon) {
    if (em > G.macPeak) G.macPeak = em;
    G.macLim = Math.min(1.0, Math.round(G.macPeak * 0.7 * 10) / 10);
    if (moving && em < G.macLim) { G.macLowT += dt; if (G.macLowT > 60) { clear('xmaclow'); raise('xmaclow2'); } else raise('xmaclow'); }
    else if (em >= G.macLim) { G.macLowT = 0; clear('xmaclow'); clear('xmaclow2'); }
  } else { G.macLowT = 0; clear('xmaclow'); clear('xmaclow2'); }
  if (AG_KEYS.filter(a => G.ag[a].fi > 0.1 || G.ag[a].et > 0.1).length > 1) raise('agent2'); else clear('agent2');
}
/* ALARM RESET on "xMAC low": the alarm is acknowledged and the monitoring is switched off */
function macAck() {
  if (!active.has('xmaclow') && !active.has('xmaclow2')) return false;
  G.macMon = false; G.macLowT = 0; G.macPeak = 0; G.macLim = 0;
  clear('xmaclow'); clear('xmaclow2'); inactive.delete('xmaclow'); inactive.delete('xmaclow2');
  logEvent('xMAC low acknowledged: xMAC monitoring off', 'info');
  return true;
}
function evalAlarms() {
  if (!P || !V.power || V.selftest > 0) return;
  /* the gas supply: also in Standby */
  if (P.o2fail) raise('o2fail'); else clear('o2fail');
  if (V.o2sw === 'add' && V.auxO2 > 0) raise('addo2'); else clear('addo2');
  if (V.standby || V.ambient) { PATIENT_ALARMS.forEach(clear); G.apneaT = 0; G.macMon = false; G.macLowT = 0; G.macHiT = 0; G.macHi2T = 0; return; }
  const L = V.lim, m = V.mode, fg = G.fg || freshGas(), dt = 0.25;
  /* no breath for 15 s: the measured rate and minute volume fall to zero (the shared engine only updates them on a breath) */
  if (B.now - B.lastStart > 15) { M.ftot = 0; M.mv = 0; }
  /* fresh gas */
  if (!(fg.total > 0)) raise('nofg'); else clear('nofg');
  G.fgLowT = G.bag < 0.15 ? G.fgLowT + dt : 0;
  if (G.fgLowT > 5) raise('fglow'); else if (G.bag > 0.5) clear('fglow');
  /* gas measurement. Inspired CO2: 0.7 kPa unless the machine has its own limit (V.lim.fico2high, the second machine) */
  macAlarms(dt);
  if ((G.ico2 || 0) > (V.lim.fico2high || 0.7) && etco2kPa() !== null) raise('inco2'); else if ((G.ico2 || 0) < 0.5) clear('inco2');
  /* not in the first 30 s of a case: the circle starts on room air and the fresh gas has to wash in (23 Dec 2026 review) */
  if (G.fio2 < L.o2low && B.now - V.caseStart > 30) raise('o2low'); else clear('o2low');
  if (L.o2high <= ALIM.o2high.max && G.fio2 > L.o2high) raise('o2high'); else clear('o2high');
  const et = etco2kPa();
  if (et !== null && et > 0.5) G.lastCO2 = B.now;
  const settled = B.now - V.caseStart > 45 && B.now - V.modeSince > 45;
  if (et !== null && L.etco2high <= ALIM.etco2high.max && et > L.etco2high) raise('etco2high'); else clear('etco2high');
  if (et !== null && L.etco2low > 0 && et > 0.5 && et < L.etco2low && settled) raise('etco2low'); else clear('etco2low');
  /* Apnoea: no breath and no CO2 for the Apnoea time (20 s, the simulator's); !! then !!! after another 30 s */
  const sinceBreath = B.now - Math.max(B.lastStart, V.caseStart), sinceCO2 = B.now - Math.max(G.lastCO2, V.caseStart, V.modeSince);
  const apnoeic = (m === 'MAN' && sinceBreath >= L.apnoea) || (sinceBreath >= L.apnoea && !V.backupOn) || sinceCO2 >= L.apnoea + 10;
  if (apnoeic) { G.apneaT += dt; if (G.apneaT > APNEA2_AFTER()) { clear('apnea'); raise('apnea2'); } else raise('apnea'); }
  else { G.apneaT = 0; clear('apnea'); clear('apnea2'); }
  if (B.apnoeaVent) raise('apvent'); else clear('apvent');
  if (!V.backupOn) B.apnoeaVent = false;
  /* pressure */
  if (B.highPT) { B.highPT -= dt; if (B.highPT <= 0) { B.highPT = 0; clear('phigh'); } }
  const baseline = m === 'MAN' ? G.circP : (M.peep === null ? 0 : M.peep);
  const pcontLim = Math.max((V.set.peep || 0) + (G.pcontOver || 10), 15);   /* the simulator's threshold; the second machine's is PEEP + 15 */
  G.pcontT = baseline > pcontLim ? G.pcontT + dt : 0;
  if (G.pcontT > 15) raise('pcont'); else if (baseline < pcontLim - 2) clear('pcont');
  const mandatory = m !== 'MAN' && m !== 'SPONT';
  G.plowT = mandatory && M.ppeak !== null && M.ppeak < (V.set.peep || 0) + 4 ? G.plowT + dt : 0;
  if (G.plowT > 10) raise('plow'); else if (G.plowT === 0) clear('plow');
  /* the pressure at the end of expiration stays well above the set PEEP (a kinked or blocked expiratory limb, breaths
     stacking): after 10 s. The rule and its 4 cmH2O margin are the simulator's own; the machines with a PEEP limit of
     their own (the second and third) use that instead. */
  if (!ALARMS.peephigh) {
    G.hpeepT = mandatory && M.peep !== null && M.peep > (V.set.peep || 0) + 4 ? (G.hpeepT || 0) + dt : 0;
    if (G.hpeepT > 10) raise('highpeep'); else if (G.hpeepT === 0) clear('highpeep');
  }
  /* minute volume: MV low not in the first 45 s of a case or after a mode change ([IFU2] p. 202) */
  if (M.mv !== null && settled && L.mvlow > 0 && M.mv < L.mvlow) raise('mvlow'); else clear('mvlow');
  if (M.mv !== null && L.mvhigh <= ALIM.mvhigh.max && M.mv > L.mvhigh) raise('mvhigh'); else clear('mvhigh');
}
function powerTick(dtReal) {
  if (P.mains) { P.batt = Math.min(100, P.batt + dtReal * 0.5); clear('mains'); clear('battmed'); clear('batthi'); clear('battdead'); return; }
  if (!V.power) return;
  raise('mains');
  /* the battery lasts about 45 minutes (the simulator's own figure, 22 Dec 2026: the reviewers' point was that two
     minutes was far too short; the real figure for either machine has not been looked up); "mains lost with the battery low" starts at 12% and is empty in about two minutes */
  P.batt = Math.max(0, P.batt - dtReal * (evOn('battlow') ? 0.1 : 0.037));
  if (P.batt <= 0) { clear('batthi'); raise('battdead'); if (!V.ambient && !V.standby) { V.ambient = true; logEvent('Ventilator stopped: battery empty', 'hi'); } }
  else if (P.batt < 12) { clear('battmed'); raise('batthi'); }
  else if (P.batt < 30) raise('battmed');
}

