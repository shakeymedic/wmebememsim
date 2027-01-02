/* ======================= the second anaesthetic machine (model 'flow') =======================
   Laid over the first machine's code by scripts/make-flow.mjs: this file (names, ranges, how the settings depend
   on each other, automatic gas control, the recruitment manoeuvre, the keys), then screen.js (what is drawn) and
   draw.js (the curves).
   Sources: [UM] the manufacturer's user's manual, version 4.2 (pages 1 to 100 only were available); [SG] the
   family's short guide (MX-8935, 2023); [RM] the manufacturer's step-by-step recruitment guide (2018), whose
   screen pictures show the layout, the pads and their ranges; [AGC] screen pictures in an installation report on
   automatic gas control. Anything not marked with one of them is the simulator's own choice. Nothing is copied
   from the manufacturer: the screen is redrawn here. */

/* ---------- names, units and ranges ---------- */
/* [RM] pads: PEEP 0 to 50 cmH2O, Resp. rate 4 to 100 b/min, Tidal volume 100 to 2000 ml (20 to 350 infant),
   PC above PEEP 0 to 120, I:E 1:10.0 to 4.0:1, T insp. rise 0 to 20 %, Trigg. Pressure -20 to 0, Fresh gas flow
   0.3 to 20.0 l/min, O2 conc. 21 to 100 %, agent OFF, 0 and up to the vaporiser's maximum. [UM] pp. 96-100:
   T pause 0 to 30 %, insp. cycle off 1 to 70 %, backup rate. Step sizes and start values are the simulator's. */
Object.assign(CTRL.vt, {label:'Tidal volume', unit:'ml', min:100, max:2000, step:v => infant() ? 1 : 10});
Object.assign(CTRL.rate, {label:'Resp. rate', unit:'b/min', min:4, max:100});
Object.assign(CTRL.peep, {label:'PEEP', min:0, max:50, tip:'The pressure kept in the lungs at the end of breathing out.'}); delete CTRL.peep.off0;
Object.assign(CTRL.ps, {label:'PS above PEEP', min:0, max:120, tip:'Pressure support above PEEP for the breaths the patient triggers.'}); delete CTRL.ps.off0;
Object.assign(CTRL.ets, {label:'Insp. cycle off', min:1, max:70, step:1, tip:'A supported breath ends when the inspiratory flow has fallen to this percentage of its peak.'});
Object.assign(CTRL.rrmin, {label:'Backup RR', unit:'b/min', min:4, max:60, tip:'Pressure Support with backup: if the patient breathes more slowly than this, the machine gives pressure-controlled breaths at this rate. Off means no backup.'});
Object.assign(CTRL.o2, {label:'O2 conc.', tip:'The oxygen concentration of the fresh gas. With O2/N2O it cannot be set below 28%.'});
Object.assign(CTRL.fgf, {label:'Fresh gas flow', unit:'l/min', min:0.1, max:20, dp:1, step:v => v >= 2 ? 0.5 : 0.1, tip:'The total fresh gas flow into the breathing system. At low flows the patient rebreathes their own gas, so the inspired oxygen and agent change slowly.'}); delete CTRL.fgf.off0;
Object.assign(CTRL.carrier, {label:'Gas mix', names:['O2/AIR', 'O2/N2O'], tip:'The gas mixture of the fresh gas: oxygen with air, or oxygen with nitrous oxide (N2O).'});
Object.assign(CTRL.age, {min:1, max:120, tip:"The patient's age, used for the MAC values."});
Object.assign(CTRL.height, {min:50, max:250});
CTRL.weight = {label:'Weight', unit:'kg', min:3, max:300, step:1, tip:"The patient's weight."};
CTRL.pcab = {label:'PC above PEEP', unit:'cmH2O', min:0, max:120, step:1, tip:'The pressure each pressure-controlled breath adds on top of PEEP. The volume it gives depends on the lungs, so watch the tidal volume.'};
/* 1:10.0 to 1:1.1 in steps of 0.1, then 1.0:1 to 4.0:1 ([RM] pad) */
const IE_F = []; for (let x = 100; x >= 11; x--) IE_F.push(10 / x); for (let x = 10; x <= 40; x++) IE_F.push(x / 10);
const ieSnap = r => IE_F.reduce((b, x) => Math.abs(x - r) < Math.abs(b - r) ? x : b, IE_F[0]);
CTRL.fie = {label:'I:E', unit:'', list:IE_F, tip:'The ratio of the time breathing in to the time breathing out. With the respiratory rate it sets the inspiratory time, shown at the top of the window.'};
CTRL.frise = {label:'T insp. rise', unit:'%', min:0, max:20, step:1, tip:'How quickly the pressure or flow rises at the start of each breath, as a percentage of the breath cycle.'};
CTRL.fpause = {label:'T pause', unit:'%', min:0, max:30, step:1, tip:'The part of each volume-controlled breath cycle held as a pause with no flow, so the plateau pressure can be read.'};
CTRL.ftrig = {label:'Trigg. Pressure', unit:'cmH2O', min:-20, max:-1, step:1, tip:'How far the patient has to pull the airway pressure below PEEP to trigger a breath. Nearer 0 is more sensitive.'};
/* the agent pad: OFF, 0 and then the vaporiser's range ([UM] p. 81: isoflurane 0.3 to 5%, sevoflurane 0.3 to 8%,
   desflurane 1.0 to 18%). OFF is -1 here. */
CTRL.agent = {label:'Agent', unit:'%', min:0.3, max:8, step:0.1, dp:1, tip:'The agent concentration the electronic vaporiser adds to the fresh gas. How fast it reaches the patient depends on the fresh gas flow: watch the end-tidal value and MAC.'};
/* automatic gas control ([SG] pp. 20-33): Target FiO2 30 to 80 % and MAX, start value 40; Target EtAA OFF, 0 and
   0.3 % up to 2.0 MAC for the patient's age; Speed 1 to 8 and MAX; Min FGF; Max FiAA. The Min FGF range and both
   start values of the additional settings are the simulator's. */
CTRL.tfio2 = {label:'Target FiO2', unit:'%', min:30, max:80, step:1, tip:'Automatic gas control keeps the inspired oxygen at this value by adjusting the fresh gas. MAX gives 100% oxygen in the fresh gas.'};
CTRL.tet = {label:'Target Et', unit:'%', min:0.3, max:4, step:0.1, dp:1, tip:'Automatic gas control brings the end-tidal agent to this value and holds it there. 0 washes the agent out at the set speed; OFF stops delivery and lets it fall by itself.'};
CTRL.speed = {label:'Speed', unit:'', min:1, max:9, step:1, tip:'How fast automatic gas control moves the end-tidal agent to its target: 1 is slowest and uses least agent, 8 is fast, MAX raises the fresh gas flow to the minute volume so nothing is rebreathed.'};
CTRL.minfgf = {label:'Min FGF', unit:'l/min', min:0.3, max:2, step:0.1, dp:1, tip:'The lowest fresh gas flow automatic gas control may use.'};
CTRL.maxfiaa = {label:'Max FiAA', unit:'%', min:1, max:18, step:0.5, dp:1, tip:'The highest inspired agent concentration automatic gas control may deliver.'};
/* the recruitment manoeuvre's settings ([RM] p. 8: EIP up to 40, PEEP up to 20, PEEP after 10, time at target 18 s) */
CTRL.rmeip = {label:'Max EIP', unit:'cmH2O', min:20, max:60, step:1, tip:'The highest end-inspiratory pressure the manoeuvre steps up to.'};
CTRL.rmpeep = {label:'Max PEEP', unit:'cmH2O', min:5, max:35, step:1, tip:'The highest PEEP the manoeuvre steps up to.'};
CTRL.rmafter = {label:'PEEP after RM', unit:'cmH2O', min:0, max:30, step:1, tip:'The PEEP set when the manoeuvre has finished, to keep the lungs open.'};
CTRL.rmhold = {label:'Time at target', unit:'s', min:5, max:60, step:1, tip:'How long the highest pressures are held.'};
FG.length = 0; FG.push('carrier', 'fgf', 'o2', 'agent');   /* the gas pads, left to right ([RM]) */
Object.assign(DEFAULT_SET, {peep:5, rate:12, vt:500, ps:10, ets:30, rrmin:10, fgf:6, o2:50, pcab:12, agent:-1, fie:0.5, frise:5, fpause:10, ftrig:-3, weight:75, age:40, height:175,
  tfio2:40, tet:-1, speed:4, minfgf:0.5, maxfiaa:8, rmeip:40, rmpeep:20, rmafter:10, rmhold:18});
/* the alarm profile ([UM] 9.2.1 to 9.2.3, pp. 189-191). Adult: Ppeak 10-120 (40), MVe lower 0.5-40 (2) and upper
   0.5-60 (20) in 0.5 steps, RR lower 1-140 (4) and upper (20), PEEP lower 0-47 (2) and upper 0-55 (10). Infant:
   Ppeak 10-90 (25), MVe 0.8 and 3, RR 15 and 50, PEEP 1 and 7. Gas: FiCO2 upper 0.1-10 (1), EtCO2 lower 4 and
   upper 6.5, FiO2 lower 18-99 (25) and upper 23-99 or OFF (OFF). The manual gives the gases in % (kPa can be
   chosen); the simulator shows kPa with the same numbers. Apnea 5-45 s ([UM] 13.19); its start value of 20 s is
   the simulator's. */
const mvStepF = () => 0.5;
Object.assign(ALIM.mvhigh, {min:0.5, max:60, step:mvStepF}); delete ALIM.mvhigh.offMax;
Object.assign(ALIM.mvlow, {min:0.5, max:40, step:mvStepF}); delete ALIM.mvlow.off0;
Object.assign(ALIM.o2high, {min:23, max:99}); Object.assign(ALIM.o2low, {min:18, max:99});
Object.assign(ALIM.etco2high, {min:0.1, max:10}); delete ALIM.etco2high.offMax; Object.assign(ALIM.etco2low, {min:0.1, max:9.9});
ALIM.peephigh = {label:'PEEP', unit:'cmH2O', min:0, max:55, step:1, tip:'Upper PEEP alarm limit (automatic ventilation).'};
ALIM.peeplow = {label:'PEEP', unit:'cmH2O', min:0, max:47, step:1, tip:'Lower PEEP alarm limit (automatic ventilation): the pressure at the end of breathing out has fallen below it, for example with a leak.'};
ALIM.rrhigh = {label:'RR', unit:'b/min', min:1, max:140, step:1, tip:'Upper respiratory rate alarm limit.'};
ALIM.rrlow = {label:'RR', unit:'b/min', min:1, max:140, step:1, tip:'Lower respiratory rate alarm limit.'};
ALIM.fico2high = {label:'FiCO2', unit:'kPa', min:0.1, max:10, step:0.1, dp:1, tip:'Upper inspired CO2 alarm limit. Inspired CO2 above zero means the patient is breathing CO2 back in: think of the absorber.'};
ALIM.apnoea = {label:'Apnea time', unit:'s', min:5, max:45, step:1, tip:'How long without a breath before the apnea alarm.'};
Object.assign(DEFAULT_LIM, {mvhigh:20, mvlow:2, o2low:25, peephigh:10, peeplow:2, rrhigh:20, rrlow:4, fico2high:1, etco2low:4, etco2high:6.5, apnoea:20});
/* by patient category: the apnea time is 15-45 s for an adult and 5-45 s for an infant ([UM] 10.8.3), and an
   infant's Ppeak limit stops at 90 ([UM] 9.2.2) */
Object.defineProperty(ALIM.apnoea, 'min', {get:() => V.cat === 'infant' ? 5 : 15, enumerable:true});
Object.defineProperty(ALIM.phigh, 'max', {get:() => V.cat === 'infant' ? 90 : 120, enumerable:true, configurable:true});
const INFANT_LIM = {phigh:25, mvlow:0.8, mvhigh:3, rrlow:15, rrhigh:50, peeplow:1, peephigh:7};
ALARMS.peephigh = {t:'PEEP: High', p:'hi'}; ALARMS.peeplow = {t:'PEEP: Low', p:'med'};
ALARMS.rrhigh = {t:'Respiratory Rate: High', p:'med'}; ALARMS.rrlow = {t:'Respiratory Rate: Low', p:'med'};
HELP.peephigh = '<ul><li>The pressure at the end of breathing out is above the limit.</li><li>Check the PEEP setting, look for a kinked or blocked expiratory limb, and for breaths stacking.</li></ul>';
HELP.peeplow = '<ul><li>The pressure at the end of breathing out is below the limit.</li><li>Look for a leak or a disconnection, and check the PEEP setting.</li></ul>';
HELP.rrhigh = '<ul><li>The patient is breathing faster than the limit.</li><li>Check the depth of anaesthesia, pain, the CO2 and whether the ventilator is triggering by itself.</li></ul>';
HELP.rrlow = '<ul><li>Fewer breaths than the limit.</li><li>Check the patient, the set rate and the trigger.</li></ul>';
DEFAULT_LIM.phigh = 40;
SAVE_KEYS.push('autoMode', 'agc', 'cat', 'ftab', 'mpage', 'slots', 'wshow');
Object.assign(V, {autoMode:'PCV+', agc:false, cat:'adult', ftab:'wave', mpage:1, slots:['sev', 'iso'], wshow:{vol:false, co2:true, agent:true, overlay:false}, timer:{on:false, t:0}});
TEST_NAME.sys = 'System checkout'; TEST_NAME.leak = 'Leakage test';
/* The alarm texts and priorities, from the user's manual ([UM] 9.4 Alarm messages, pp. 196-200, and 13.19).
   High: O2 supply pressure: Low, Apnea (Pressure Support and SIMV), Apnea >60 s / >120 s (manual), Airway pressure:
   High, High continuous pressure (automatic: above PEEP + 15 cmH2O for over 15 s), PEEP: High, Expiratory Minute
   Volume: Low, Check breathing circuit, FiO2: Low, Limited / No battery capacity. Medium: Leakage (automatic),
   PEEP: Low, Continuous APL pressure, Expiratory Minute Volume: High, Regulated Pressure Limited (PRVC),
   Respiratory Rate: Low / High, Apnea (manual), FiO2: High, FiCO2: High, EtCO2: High / Low, EtAA: Low, High
   continuous MAC, Vaporizer nearly empty. Low: Agent mixture, Battery operation.
   Not in the manual, so the simulator's wording: "Tidal volume: Not delivered", "No fresh gas flow", "Low battery
   voltage". */
const alarmText = (id, fn) => Object.defineProperty(ALARMS[id], 't', {get:fn, enumerable:true, configurable:true});
const alarmPri = (id, fn) => Object.defineProperty(ALARMS[id], 'p', {get:fn, enumerable:true, configurable:true});
Object.assign(ALARMS.phigh, {t:'Airway pressure: High', p:'hi'});
alarmText('pcont', () => V.mode === 'MAN' ? 'Continuous APL pressure' : 'High continuous pressure');
alarmPri('pcont', () => V.mode === 'MAN' ? 'med' : 'hi');
alarmText('plimit', () => V.mode === 'APVcmv' ? 'Regulated Pressure Limited' : 'Tidal volume: Not delivered');
Object.assign(ALARMS.plow, {t:'Check breathing circuit', p:'hi'});
Object.assign(ALARMS.apnea, {t:'Apnea'}); alarmPri('apnea', () => V.mode === 'MAN' ? 'med' : 'hi');
alarmText('apnea2', () => V.mode === 'MAN' ? (V.cat === 'infant' ? 'Apnea >60 s' : 'Apnea >120 s') : 'Apnea');
/* the second apnoea alarm says how long it has been, so it comes at that time and not before (23 Dec 2026 review) */
APNEA2_AFTER = () => V.mode === 'MAN' ? Math.max(30, (V.cat === 'infant' ? 60 : 120) - V.lim.apnoea) : 30;
/* the minute volume limit keeps this machine's own start value: the first machine's rule (VT x RR - 40%) is not applied */
mvLimitsFromSettings = function () {};
/* the first machine's O2 switch is not on this machine */
HELP.nofg = '<ul><li>No fresh gas is flowing. Set a fresh gas flow.</li><li>If the gas mixer has failed, use the O2 flush, or ventilate with a self-inflating bag and an oxygen cylinder.</li></ul>';
Object.assign(ALARMS.apnea2, {p:'hi'}); Object.assign(ALARMS.apvent, {t:'Backup ventilation', p:'low'});
Object.assign(ALARMS.mvlow, {t:'Expiratory Minute Volume: Low', p:'hi'}); Object.assign(ALARMS.mvhigh, {t:'Expiratory Minute Volume: High', p:'med'});
Object.assign(ALARMS.inco2, {t:'FiCO2: High', p:'med'}); Object.assign(ALARMS.o2low, {t:'FiO2: Low', p:'hi'}); Object.assign(ALARMS.o2high, {t:'FiO2: High', p:'med'});
Object.assign(ALARMS.etco2high, {t:'EtCO2: High', p:'med'}); Object.assign(ALARMS.etco2low, {t:'EtCO2: Low', p:'med'});
Object.assign(ALARMS.xmachigh, {t:'High continuous MAC', p:'med'}); Object.assign(ALARMS.xmachigh2, {t:'High continuous MAC', p:'med'});
Object.assign(ALARMS.xmaclow, {t:'EtAA: Low', p:'med'}); Object.assign(ALARMS.xmaclow2, {t:'EtAA: Low', p:'med'});
Object.assign(ALARMS.agent2, {t:'Agent mixture', p:'low'}); Object.assign(ALARMS.fglow, {t:'Leakage', p:'med'});
Object.assign(ALARMS.nofg, {t:'No fresh gas flow'}); Object.assign(ALARMS.o2fail, {t:'O2 supply pressure: Low', p:'hi'});
Object.assign(ALARMS.mains, {t:'Battery operation', p:'low'}); Object.assign(ALARMS.battmed, {t:'Limited battery capacity', p:'hi'});
Object.assign(ALARMS.batthi, {t:'Low battery voltage'}); Object.assign(ALARMS.battdead, {t:'No battery capacity', p:'hi'});
/* the electronic vaporizer: "Vaporizer nearly empty" (medium, liquid level below 5%; [UM] p. 199). Here it comes
   with the facilitator's "Vaporiser empty" event. */
ALARMS.vaplow = {t:'Vaporizer nearly empty', p:'med'};
HELP.vaplow = '<ul><li>The vaporizer is almost empty: no agent is reaching the fresh gas.</li><li>Refill it or fit another vaporizer. Until then keep the patient asleep another way.</li></ul>';
PATIENT_ALARMS.push('vaplow', 'peephigh', 'peeplow', 'rrhigh', 'rrlow');
const baseMacAlarms = macAlarms;
macAlarms = function (dt) {
  baseMacAlarms(dt);
  if (evOn('vapempty') && V.vap > 0) raise('vaplow'); else clear('vaplow');
  /* a saved case from before these limits existed */
  Object.keys(DEFAULT_LIM).forEach(k => { if (V.lim[k] === undefined) V.lim[k] = DEFAULT_LIM[k]; });
  G.pcontOver = 15;   /* "High continuous pressure": above the set PEEP + 15 cmH2O for over 15 s ([DS] p. 18) */
  /* PEEP and respiratory rate: in automatic ventilation, once it has settled (45 s, as for the minute volume) */
  const L = V.lim, on = V.mode !== 'MAN' && B.now - V.caseStart > 45 && B.now - V.modeSince > 45 && !RM.on;
  const test = (id, bad) => { if (on && bad) raise(id); else clear(id); };
  test('peephigh', M.peep !== null && M.peep > L.peephigh);
  test('peeplow', M.peep !== null && M.peep < L.peeplow);
  test('rrhigh', M.ftot !== null && M.ftot > L.rrhigh);
  test('rrlow', M.ftot !== null && M.ftot < L.rrlow);
  /* manual ventilation: "Leakage" is disabled ([UM] 10.2.1); watch the bag */
  if (V.mode === 'MAN') clear('fglow');
  /* "EtAA: Low" starts switched off on this machine, so the first machine's automatic low-MAC alarm does not apply */
  clear('xmaclow'); clear('xmaclow2'); inactive.delete('xmaclow'); inactive.delete('xmaclow2');
  /* "High continuous MAC" ([UM] p. 199 and 13.19): manual gas control only; above 2.2 MAC from a new case until
     15 minutes after the vaporizer is first used, above 1.8 afterwards. The manual says the alarm is delayed but
     not by how long: 30 s here. */
  clear('xmachigh'); clear('xmachigh2');
  if (V.vap > 0 && !(G.vapFirst >= V.caseStart)) G.vapFirst = B.now;
  const macLim = !(G.vapFirst >= V.caseStart) || B.now - G.vapFirst < 900 ? 2.2 : 1.8;
  G.fMacT = !V.agc && xMAC() > macLim ? (G.fMacT || 0) + dt : 0;
  if (G.fMacT > 30) raise('xmachigh');
};
/* Autoset ([UM] 9.2.1): Ppeak + 10 (at least 35), MVe -50% and +50%, RR -40% and +40%, PEEP -3 and +5, from the
   values measured now, in the controlled modes. */
/* PRVC ([UM] p. 220): the pressure is regulated breath by breath, in steps of up to 3 cmH2O, and is limited to
   5 cmH2O below the set upper pressure limit (the first machine's own margin is 10). */
adaptAPV = function (br) {
  if (br.sigh || P.disc) return;
  const tgt = (B.apnoeaVent ? backupSet().vt : V.set.vt) / 1000;
  const maxP = Math.max(5, V.lim.phigh - 5 - V.set.peep);
  const want = br.VT > 0.02 ? B.apvP * tgt / br.VT : B.apvP + 3;
  const np = B.apvP + clamp(want - B.apvP, -3, 3);
  B.apvLim = np > maxP + 0.01 && br.VT < tgt * 0.95;
  B.apvP = clamp(np, 5, maxP);
};
autoLimits = function () {
  if (V.standby || V.mode === 'MAN' || M.mv === null || !(M.mv > 0)) { scrToast('Autoset uses the measured values in automatic ventilation.'); return; }
  const half = v => Math.round(v * 2) / 2, L = V.lim;
  if (M.ppeak !== null) L.phigh = clamp(Math.max(35, Math.round(M.ppeak + 10)), 10, 120);
  L.mvlow = clamp(half(M.mv * 0.5), 0.5, 40); L.mvhigh = clamp(Math.max(half(M.mv * 1.5), L.mvlow + 0.5), 0.5, 60);
  if (M.ftot > 0) { L.rrlow = clamp(Math.round(M.ftot * 0.6), 1, 140); L.rrhigh = clamp(Math.round(M.ftot * 1.4), 1, 140); }
  if (M.peep !== null) { L.peeplow = clamp(Math.round(M.peep - 3), 0, 47); L.peephigh = clamp(Math.round(M.peep + 5), 0, 55); }
  logEvent('Alarm limits set with Autoset', 'info');
  renderAll();
};
Object.keys(HELP).forEach(k => { HELP[k] = HELP[k].replace(/xMAC/g, 'MAC').replace(/vaporiser dial/g, 'agent setting').replace(/Paw high limit/g, 'upper pressure limit').replace(/Man\/Spon/g, 'manual ventilation').replace(/ALARM RESET/g, 'the alarm history').replace(/O2\+/g, 'O2 flush').replace(/Spont/g, 'SP'); });
Object.assign(ALIM.phigh, {label:'Ppeak', min:10});
Object.assign(ALIM.mvhigh, {label:'MVe', unit:'l/min'}); Object.assign(ALIM.mvlow, {label:'MVe', unit:'l/min'});
Object.assign(ALIM.etco2high, {label:'EtCO2'}); Object.assign(ALIM.etco2low, {label:'EtCO2'});

/* the automatic modes ([SG] p. 9: Pressure Control, Volume Control, Pressure Regulated Volume Control, Pressure
   Support, SIMV (PC) + Pressure Support, SIMV (VC) + Pressure Support) */
const AUTO_MODES = ['PCV+', 'SCMV', 'APVcmv', 'SPONT', 'PSIMV+', 'SIMV'];
const MODE_LONG = {'PCV+':'Pressure Control (PC)', SCMV:'Volume Control (VC)', APVcmv:'Pressure Regulated Volume Control (PRVC)', SPONT:'Pressure Support (PS)',
  'PSIMV+':'SIMV (PC) + Pressure Support (PS)', SIMV:'SIMV (VC) + Pressure Support (PS)', MAN:'Manual'};
const MODE_TIP_F = {
  SCMV:'Every breath delivers the set tidal volume with a constant flow. The pressure depends on the lungs; the upper pressure limit cuts a breath short.',
  'PCV+':'Every breath adds the set pressure on top of PEEP for the inspiratory time. The volume depends on the lungs.',
  APVcmv:'Pressure-regulated volume control: the set tidal volume every breath, with the lowest pressure that achieves it.',
  SPONT:'The patient triggers every breath and gets the set pressure support above PEEP. A backup rate gives breaths if they stop breathing.',
  SIMV:'Volume-controlled breaths at the SIMV rate, timed with the patient; the breaths they take in between get pressure support.',
  'PSIMV+':'Pressure-controlled breaths at the SIMV rate, timed with the patient; the breaths they take in between get pressure support.'
};
/* the pads of each mode: the three at the bottom of the screen ([RM]: PEEP, Resp. rate, then the volume or the
   pressure) and the groups of the Set Ventilation Mode window ([RM] shows Basic, I:E and Trigger for Pressure
   Control; the other modes follow the same pattern with the settings [UM] lists for them) */
const F_MODE = {
  'PCV+':  {main:['peep', 'rate', 'pcab'], groups:[['Basic', ['peep', 'rate', 'pcab']], ['I:E', ['fie', 'frise']], ['Trigger', ['ftrig']]]},
  SCMV:    {main:['peep', 'rate', 'vt'], groups:[['Basic', ['peep', 'rate', 'vt']], ['I:E', ['fie', 'fpause', 'frise']], ['Trigger', ['ftrig']]]},
  APVcmv:  {main:['peep', 'rate', 'vt'], groups:[['Basic', ['peep', 'rate', 'vt']], ['I:E', ['fie', 'frise']], ['Trigger', ['ftrig']]]},
  SPONT:   {main:['peep', 'ps', 'ets'], groups:[['Basic', ['peep', 'ps']], ['Inspiration', ['frise', 'ets']], ['Trigger', ['ftrig']], ['Backup', ['rrmin', 'pcab']]]},
  'PSIMV+':{main:['peep', 'rate', 'pcab'], groups:[['Basic', ['peep', 'rate', 'pcab', 'ps']], ['I:E', ['fie', 'frise']], ['Trigger', ['ftrig', 'ets']]]},
  SIMV:    {main:['peep', 'rate', 'vt'], groups:[['Basic', ['peep', 'rate', 'vt', 'ps']], ['I:E', ['fie', 'fpause', 'frise']], ['Trigger', ['ftrig', 'ets']]]},
  APVsimv: {main:['peep', 'rate', 'vt'], groups:[['Basic', ['peep', 'rate', 'vt', 'ps']], ['I:E', ['fie', 'frise']], ['Trigger', ['ftrig', 'ets']]]},
  MAN:     {main:[], groups:[]}
};
const agMax = a => AGENTS[a || agentKey()].max, agMin = a => (a || agentKey()) === 'des' ? 1 : 0.3;
const macNow = (a) => macAge(MAC40[a || agentKey()], patientAge());
const infant = () => V.cat === 'infant';
ctrlDef = function (key, mk, src) {
  const d = CTRL[key], s = src || V.set;
  if (!d) return d;
  if (key === 'agent') { const a = AGENTS[agentKey()]; return {...d, label:a.name, min:agMin(), max:a.max}; }
  if (key === 'tet') return {...d, label:'Target Et' + AGENTS[agentKey()].short.toUpperCase(), min:agMin(), max:Math.min(agMax(), Math.round(20 * macNow()) / 10)};
  if (key === 'maxfiaa') return {...d, max:agMax()};
  if (key === 'o2') return {...d, min:s.carrier === 1 ? 28 : 21};
  if (key === 'vt' && infant()) return {...d, min:20, max:350};
  if (key === 'rmafter') return {...d, max:Math.min(30, (s.rmpeep || 20))};
  if (key === 'rmeip') return {...d, min:Math.max(20, (s.rmpeep || 20) + 5)};
  return d;
};
/* a setting kept in a window until Accept: the patient data and the gas control settings */
const SC = {pd:null, agc:null, rm:null};
const defForA = defFor, curValA = curVal;
defFor = function (scope, key) { return SC[scope] !== undefined ? ctrlDef(key, null, SC[scope] || V.set) : defForA(scope, key); };
curVal = function (scope, key) { return SC[scope] !== undefined ? (SC[scope] || V.set)[key] : curValA(scope, key); };
const valStrA = valStr;
valStr = function (scope, key, v) {
  if (key === 'agent' || key === 'tet') return v < 0 ? 'OFF' : fmt(v, 1);
  if (key === 'tfio2') return v > 80 ? 'MAX' : fmt(v, 0);
  if (key === 'speed') return v >= 9 ? 'MAX' : fmt(v, 0);
  if (key === 'fie') { const t = x => x.toFixed(1); return v >= 1 ? t(v) + ':1' : '1:' + t(1 / v); }
  if (scope !== 'lim' && key === 'rrmin' && v <= 0) return 'OFF';
  return valStrA(SC[scope] !== undefined ? 'ctrl' : scope, key, v);
};
/* what the engine works with, from what is set here: the inspiratory time from the rate and I:E, the pause and
   the rise time from their percentages of the breath cycle, the trigger (the engine's is a flow: the mapping is
   the simulator's) and the total pressure from PC above PEEP */
function flowDerive(s) {
  const pe = s.peep || 0, T = 60 / Math.max(1, s.rate || 12);
  if (!Number.isFinite(s.fie)) s.fie = ieSnap((s.ti || T / 3) / Math.max(0.1, T - (s.ti || T / 3)));
  if (!Number.isFinite(s.pcab)) s.pcab = clamp((s.pinsp || pe + 12) - pe, 0, 120);
  ['frise', 'fpause', 'ftrig', 'weight', 'tfio2', 'tet', 'speed', 'minfgf', 'maxfiaa', 'rmeip', 'rmpeep', 'rmafter', 'rmhold'].forEach(k => { if (!Number.isFinite(s[k])) s[k] = DEFAULT_SET[k]; });
  if (s.pcab > 120 - pe) s.pcab = 120 - pe;
  if (s.ps > 120 - pe) s.ps = 120 - pe;
  if (s.carrier === 1 && s.o2 < 28) s.o2 = 28;
  s.ti = +Math.max(0.2, T * s.fie / (1 + s.fie)).toFixed(2);
  s.pause = clamp(Math.round(s.fpause / 100 * T / s.ti * 100), 0, 60);
  s.pramp = +clamp(s.frise / 100 * T, 0, Math.min(2, s.ti * 0.8)).toFixed(2);
  s.trig = +clamp(Math.abs(s.ftrig) * 1.3, 0.3, 15).toFixed(1);
  s.pinsp = pe + s.pcab;
  if (s.maxfiaa > agMax()) s.maxfiaa = agMax();
  if (s.tet > 0) s.tet = clamp(s.tet, agMin(), ctrlDef('tet', null, s).max);
  if (s.rmafter > s.rmpeep) s.rmafter = s.rmpeep;
  if (s.rmeip < s.rmpeep + 5) s.rmeip = s.rmpeep + 5;
}
keepDependent = function (s) { flowDerive(s); };

/* ---------- the knob: OFF, 0 and MAX on the pads that have them ---------- */
const turnA = turn;
turn = function (dir) {
  if (E && V.power && V.selftest <= 0) {
    const k = E.key, d = defFor(E.scope, k);
    if (k === 'agent' || k === 'tet') {   /* OFF, 0, then from the lowest setting up */
      rotateKnob(dir); E.t0 = B.now;
      const v = E.val;
      if (dir > 0) E.val = v < 0 ? 0 : v < d.min ? d.min : +Math.min(d.max, v + (v >= 8 ? 0.5 : 0.1)).toFixed(1);
      else E.val = v < 0 ? -1 : v === 0 ? -1 : v <= d.min ? 0 : +Math.max(d.min, v - (v > 8 ? 0.5 : 0.1)).toFixed(1);
      renderAll(); return;
    }
    if (k === 'tfio2') { rotateKnob(dir); E.t0 = B.now; E.val = dir > 0 ? (E.val >= 80 ? 100 : E.val + 1) : (E.val > 80 ? 80 : Math.max(30, E.val - 1)); renderAll(); return; }
  }
  turnA(dir);
};
pressKnob = function () {
  const kn = $('#knob'); kn.classList.add('press'); setTimeout(() => kn.classList.remove('press'), 140);
  if (!V.power || V.selftest > 0) return;
  if (E) { confirmEdit(); return; }
  const L = kfList();
  if (cursor >= 0 && L.length) { L[cursor % L.length].click(); return; }
  scrToast('Turn the knob to move to a touch pad, press to activate it, turn to change it and press again to confirm.');
};
{ const kp = $('#kPress'), n = kp.cloneNode(true); kp.replaceWith(n); n.addEventListener('click', () => pressKnob()); }

/* ---------- touch pads: touch (blue), change, touch again or press the knob to confirm ([SG] p. 5; 20 s) ---------- */
selectControl = function (scope, key) {
  if (E && E.key === key && E.scope === scope) { confirmEdit(); return; }
  if (RM.on && scope === 'ctrl' && (key === 'peep' || key === 'pcab')) { scrToast('Locked during the recruitment manoeuvre. Press Stop RM first.'); return; }
  E = {scope, key, val:curVal(scope, key), t0:B.now};
  renderAll();
};
const confirmEditA = confirmEdit;
confirmEdit = function () {
  if (!E) return;
  const {scope, key, val} = E;
  if (SC[scope] !== undefined) { E = null; if (SC[scope]) { SC[scope][key] = val; if (scope !== 'pd') flowDerive(SC[scope]); } renderAll(); return; }
  if (scope === 'ctrl' && key === 'agent') {
    E = null; V.set.agent = val; applyAgent();
    logEvent(AGENTS[agentKey()].name + ' ' + (val < 0 ? 'OFF' : fmt(val, 1) + ' %'), 'info'); renderAll(); return;
  }
  if (scope === 'ctrl' && ['tfio2', 'tet', 'speed'].includes(key)) {
    E = null; V.set[key] = val; flowDerive(V.set); AG.predAt = -1;
    logEvent('Automatic gas control: ' + labelFor(key) + ' ' + valStr('ctrl', key, val), 'info'); renderAll(); return;
  }
  confirmEditA();
};
/* another vaporiser: the agent goes to OFF first; automatic gas control suggests a target with the same MAC ([SG] p. 33) */
function selectAgent(a) {
  if (!AGENTS[a] || a === agentKey()) return;
  const mac = V.set.tet > 0 ? V.set.tet / macNow() : 0;
  V.set.agent = -1; V.vap = 0; FL.vap = 0; V.agent = a;
  if (!V.slots.includes(a)) V.slots[0] = a;
  if (mac > 0) V.set.tet = clamp(Math.round(mac * macNow(a) * 10) / 10, agMin(a), Math.min(agMax(a), Math.round(20 * macNow(a)) / 10));
  if (V.set.maxfiaa > agMax(a) || V.set.maxfiaa === DEFAULT_SET.maxfiaa) V.set.maxfiaa = Math.min(agMax(a), a === 'des' ? 18 : a === 'iso' ? 5 : 8);
  AG.predAt = -1;
  logEvent('Vaporizer selected: ' + AGENTS[a].name, 'info'); renderAll();
}
/* the vaporiser follows the agent pad (OFF and 0 both deliver nothing) */
function applyAgent() { const v = Math.max(0, V.set.agent); if (V.vap !== v) { V.vap = clamp(Math.round(v * 10) / 10, 0, agMax()); } FL.vap = V.vap; renderHW(); }

/* ---------- keeping the pads and the engine in step ----------
   A scenario, a reload or the facilitator can change the engine's own values (the inspiratory time, the total
   pressure, the vaporiser's output, the view): whichever side changed last wins. */
const FL = {pinsp:null, ti:null, vap:null, selftest:0, o2T:0, gfx:null, breath:-1, prompt:false};
function flowSync(dt) {
  const s = V.set, pe = s.peep || 0, T = 60 / Math.max(1, s.rate || 12);
  if (FL.ti !== null && s.ti !== FL.ti && Number.isFinite(s.ti)) s.fie = ieSnap(s.ti / Math.max(0.1, T - s.ti));
  if (FL.pinsp !== null && s.pinsp !== FL.pinsp && Number.isFinite(s.pinsp)) s.pcab = clamp(s.pinsp - pe, 0, 120);
  if (!Number.isFinite(s.agent)) s.agent = V.vap > 0 ? V.vap : -1;
  if (FL.vap !== null && V.vap !== FL.vap) { s.agent = V.vap > 0 ? V.vap : (s.agent < 0 ? -1 : 0); if (!E) renderRcol(); }   /* the facilitator turned it */
  else if (Math.max(0, s.agent) !== V.vap && !agcOn()) applyAgent();
  flowDerive(s);
  FL.ti = s.ti; FL.pinsp = s.pinsp; FL.vap = V.vap;
  s.pmax = clamp(V.lim.phigh, 10, 120);   /* no separate Pmax here: the upper pressure limit ends the breath */
  if (V.mode !== 'MAN' && AUTO_MODES.includes(V.mode)) V.autoMode = V.mode;
  if (!AUTO_MODES.includes(V.autoMode)) V.autoMode = 'PCV+';
  if (D) D.t0 = B.now;   /* the mode windows do not time out while they are open */
  if (V.gfx !== FL.gfx) { if (FL.gfx !== null) V.ftab = V.gfx === 'loops' ? 'loops' : 'wave'; FL.gfx = V.gfx; }   /* the facilitator's Curves / Loops */
  if (!Array.isArray(V.slots) || V.slots.length !== 2) V.slots = ['sev', 'iso'];   /* the two agents Worcester uses (Jake, 22 Dec 2026) */
  if (!V.slots.includes(agentKey())) V.slots[0] = agentKey();
  if (!V.wshow) V.wshow = {vol:false, co2:true, agent:true, overlay:false};
  if (V.wshow.agent === undefined) { V.wshow.agent = true; V.wshow.vol = false; }   /* a layout saved before the agent curve existed */
  if (!V.timer) V.timer = {on:false, t:0};
  if (V.timer.on && V.power) V.timer.t += dt;
  if (V.o2sw !== 'aux') V.o2sw = 'aux';   /* this machine's auxiliary O2 goes to its own outlet only */
  /* a prompt to do the System checkout when the machine has started ([SG] p. 4) */
  if (FL.selftest > 0 && V.selftest <= 0 && V.power && V.standby && !scoPassed()) fopen('sco');
  FL.selftest = V.selftest;
  if (B.lastStart !== FL.breath) { FL.breath = B.lastStart; breathDone(); }
  o2Guard(dt); agcTick(dt); rmTick(dt); holdTick(dt);
}
const scoPassed = () => V.tests.sys === 'ok' && V.tests.leak === 'ok';
const advanceA = advance;
advance = function (dt) { advanceA(dt); flowSync(dt); };
const deviceDefaultsA = deviceDefaults;
deviceDefaults = function () {
  deviceDefaultsA();
  Object.assign(V, {autoMode:'PCV+', agc:false, cat:'adult', ftab:'wave', mpage:1, slots:['sev', 'iso'], wshow:{vol:false, co2:true, agent:true, overlay:false}, timer:{on:false, t:0}});
  Object.assign(FL, {pinsp:null, ti:null, vap:null, gfx:null}); RM.on = false; RM.hist = []; RM.done = null; ST.res = null; AG.pred = null;
  flowDerive(V.set);
};

/* ---------- the O2 guard ([SG] p. 18) ----------
   An inspired oxygen below about 20.5% for more than 20 s sets the gas mix to O2/Air and raises the fresh gas flow
   and its oxygen, with a window saying so. Below about 17.5% the safety flush fills the breathing system with
   oxygen-rich gas. The values they set are not in the guide: 60% and at least 4 l/min, and a 10 s flush with
   100% at 10 l/min, are the simulator's. */
function o2Guard(dt) {
  if (!V.power || V.standby || V.selftest > 0 || B.now - B.lastStart > 12) { FL.o2T = 0; return; }
  /* with no oxygen supply the machine has no oxygen to flush or to add: the alarms stand, the settings are left alone */
  if (P && P.o2fail) { FL.o2T = 0; FL.sflush = 0; return; }
  if (G.fio2 < 17.5 && !FL.sflush) {
    FL.sflush = 10; V.set.carrier = 0; V.set.o2 = 100; V.set.fgf = Math.max(V.set.fgf, 10); if (V.agc) V.set.tfio2 = Math.max(V.set.tfio2, 60);
    logEvent('Safety flush: inspired oxygen very low. Gas mix O2/AIR, O2 100 %, fresh gas flow ' + fmt(V.set.fgf, 1) + ' l/min', 'hi');
    fmsg('Safety flush', 'The inspired oxygen concentration was very low, so the breathing system has been flushed with oxygen.\n\nGas mix, O2 concentration and fresh gas flow have been changed. Check the gas settings.');
  }
  if (FL.sflush > 0) { FL.sflush -= dt; G.fio2 = Math.min(100, G.fio2 + dt * 8); if (FL.sflush <= 0) FL.sflush = 0; return; }
  if (!(G.fio2 < 20.5)) { FL.o2T = 0; return; }
  FL.o2T += dt;
  if (FL.o2T < 20) return;
  FL.o2T = 0;
  V.set.carrier = 0; V.set.o2 = Math.max(V.set.o2, 60); V.set.fgf = Math.max(V.set.fgf, 4); if (V.agc) V.set.tfio2 = Math.max(V.set.tfio2, 60);
  logEvent('O2 guard: inspired oxygen low. Gas mix O2/AIR, O2 ' + V.set.o2 + ' %, fresh gas flow ' + fmt(V.set.fgf, 1) + ' l/min', 'med');
  fmsg('O2Guard', 'The inspired oxygen concentration was too low.\n\nThe gas mix has been set to O2/AIR and the fresh gas flow and O2 concentration have been raised. The changes stay until new settings are made.');
}

/* ---------- automatic gas control ([SG] pp. 20-33; [AGC]) ----------
   The clinician sets a target inspired oxygen and a target end-tidal agent; the machine adjusts the fresh gas flow,
   its oxygen and the vaporiser to reach and hold them, as slowly or as fast as Speed says, and the prediction tool
   shows when the end-tidal agent will get there. What the guide describes is kept: the three pads, MAX speed
   raising the flow to the minute volume, 0 washing out at the set speed and OFF letting the agent fall by itself,
   Min FGF, Max FiAA, the total fresh gas flow and the agent use in ml/h. The control rule itself is not published:
   this one is the simulator's, tuned so that speed 1 takes about 15 minutes and speed 8 about 2 to a target of
   1 MAC from nothing. It cannot be used without a System checkout passed in the last 24 hours, and not in manual
   ventilation (there the gas pads are the manual ones and automatic gas control waits). */
const AG = {pred:null, predAt:-1, fgf:0, mlh:0};
const agcOn = () => V.agc && V.power && !V.standby && V.selftest <= 0 && V.mode !== 'MAN';
/* one step of the rule: from the agent in the circle and the body (c), the targets and the ventilation, the fresh
   gas flow and the vaporiser setting to use now */
function agcPlan(c, s, mv, a) {
  const te = s.tet, sp = s.speed >= 9 ? 9 : clamp(s.speed, 1, 8), minF = s.minfgf, va = Math.max(1, 0.7 * mv);
  const hi = Math.max(minF, Math.min(mv, 12)), k = Math.pow(sp / 8, 1.6);
  if (te < 0) return {fgf:minF, add:0};
  const err = te - c.et, lam = AGENTS[a].lam;
  if (err < -0.04) {   /* too much: nothing added, and a flow that washes it out as fast as Speed allows */
    const f = sp >= 9 ? hi : minF + k * (hi - minF) * clamp(-err / Math.max(0.3, c.et) * 3, 0.15, 1);
    return {fgf:f, add:0};
  }
  /* the inspired concentration that would hold the target against what the body is still taking up */
  const hold = te + lam * (Q_VRG * Math.max(0, te - c.v) + Q_MUS * Math.max(0, te - c.m)) / va;
  const want = Math.min(s.maxfiaa, err > 0.04 ? Math.max(hold, te + err * (0.4 + sp * 0.9)) : hold);
  let f = err > 0.04 ? (sp >= 9 ? hi : minF + k * (hi - minF) * clamp(err / Math.max(0.3, te) * 3, 0.15, 1)) : minF;
  const max = AGENTS[a].max, need = fr => (want - c.et * (1 - fr)) / fr;
  let fr = clamp(f / mv, 0.02, 1);
  if (need(fr) > max) { fr = clamp((want - c.et) / Math.max(0.1, max - c.et), fr, 1); f = Math.max(f, fr * mv); }   /* the vaporiser at its maximum: more flow instead */
  return {fgf:clamp(f, minF, 20), add:clamp(need(clamp(f / mv, 0.02, 1)), 0, max)};
}
function agcTick(dt) {
  if (!agcOn()) { AG.pred = null; return; }
  const s = V.set, a = agentKey(), c = G.ag[a], mv = Math.max(2, M.mv || s.vt / 1000 * s.rate);
  const p = agcPlan(c, s, mv, a);
  /* the oxygen: the fresh gas has to replace what the patient takes up, so its concentration is above the target
     at low flows; a large error raises the flow for a while */
  const tf = s.tfio2 > 80 ? 100 : s.tfio2, eo = tf - G.fio2;
  const fO = s.minfgf + clamp(Math.abs(eo) - 3, 0, 30) * 0.25;
  const f = clamp(Math.max(p.fgf, fO), s.minfgf, 20);
  s.fgf = +(s.fgf + clamp(f - s.fgf, -dt * 1.5, dt * 1.5)).toFixed(2);
  const o2ss = f > VO2 + 0.02 ? (tf * (f - VO2) + 100 * VO2) / f : 100;
  s.o2 = Math.round(clamp(o2ss + eo * 1.5, s.carrier === 1 ? 28 : 21, 100));
  V.vap = +clamp(p.add, 0, AGENTS[a].max).toFixed(1); s.agent = V.vap > 0 ? V.vap : (s.tet < 0 ? -1 : 0); FL.vap = V.vap;
  AG.fgf = G.fg ? G.fg.total : s.fgf;
  AG.mlh = s.fgf * 1000 * V.vap / 100 * 60 / AGENTS[a].liq;   /* ml of liquid agent an hour */
  const pend = E && E.scope === 'ctrl' && ['tet', 'speed'].includes(E.key) ? E.key + E.val : '';
  if (AG.predAt < 0 || B.now - AG.predAt > 3 || pend !== AG.pend) { AG.predAt = B.now; AG.pend = pend; AG.pred = agcPredict(); }
}
/* the prediction tool: the same rule and the same uptake model run forward 20 minutes */
function agcPredict() {
  const s = {...V.set}, a = agentKey(), g = G.ag[a], mv = Math.max(2, M.mv || s.vt / 1000 * s.rate), va = 0.7 * mv;
  if (E && E.scope === 'ctrl' && (E.key === 'tet' || E.key === 'speed')) s[E.key] = E.val;
  const c = {fi:g.fi, et:g.et, v:g.v, m:g.m}, pts = [], step = 5;
  let reach = null;
  const tol = Math.max(0.05, 0.04 * Math.max(s.tet, 0));
  for (let t = 0; t <= 1200; t += step) {
    pts.push([t, c.et]);
    if (reach === null && s.tet >= 0 && Math.abs(c.et - s.tet) <= tol) reach = t;
    const p = agcPlan(c, s, mv, a), fresh = clamp(p.fgf / mv, 0, 1), k = 1 - Math.exp(-step / Math.min(60 * SYS_L / Math.max(p.fgf, 0.3), 1200));
    c.fi += (p.add * fresh + c.et * (1 - fresh) - c.fi) * k;
    uptakeStep(c, c.fi, AGENTS[a].lam, va, step);
  }
  return {pts, reach, target:s.tet, mac:s.tet > 0 ? s.tet / macNow(a) : 0};
}
function setAgc(on) {
  if (on === !!V.agc) return true;
  if (on && !scoPassed()) { scrToast('Automatic gas control cannot be activated: the System checkout has not been passed in the last 24 hours.'); return false; }
  V.agc = on; AG.predAt = -1;
  if (on) { if (V.set.tet < 0 && V.vap > 0) V.set.tet = clamp(+G.ag[agentKey()].et.toFixed(1) || V.vap, agMin(), ctrlDef('tet').max); }
  else { V.set.fgf = Math.max(0.3, Math.round(V.set.fgf * 10) / 10); V.set.agent = V.vap > 0 ? V.vap : -1; }
  logEvent(on ? 'Automatic gas control (AGC) on' : 'Manual gas control', 'info');
  return true;
}

/* ---------- lung recruitment ([RM]) ----------
   Only in Pressure Control. The end-inspiratory pressure and PEEP step up together to their maximum, are held
   there for the time at target, and then the PEEP after the manoeuvre and the earlier PC above PEEP are set. The
   upper pressure limit is raised for the manoeuvre and put back. During it PEEP and PC above PEEP are locked and
   I:E is 1:1 ([RM] pictures). The number and length of the steps are the simulator's: five steps of three breaths. */
const RM = {on:false, t:0, hist:[], done:null, view:'auto', plan:null, saved:null, shown:false};
const RM_STEPS = 5, RM_BREATHS = 3;
function rmPlan(s) {
  s = s || V.set;
  const T = 60 / s.rate, stepS = RM_BREATHS * T, eip0 = s.peep + s.pcab, pts = [];
  for (let i = 1; i <= RM_STEPS; i++) pts.push({t:(i - 1) * stepS, peep:Math.round(s.peep + (s.rmpeep - s.peep) * i / RM_STEPS), eip:Math.round(eip0 + (s.rmeip - eip0) * i / RM_STEPS)});
  const ramp = (RM_STEPS - 1) * stepS;
  return {pts, ramp, dur:ramp + s.rmhold, after:{peep:s.rmafter, eip:s.rmafter + s.pcab}, from:{peep:s.peep, eip:eip0}};
}
function rmStart() {
  if (RM.on) return;
  if (V.standby || V.mode !== 'PCV+') { scrToast('Switch to Pressure Control to enable Auto RM.'); return; }
  const s = V.set;
  RM.plan = rmPlan(); RM.saved = {pcab:s.pcab, fie:s.fie, phigh:V.lim.phigh};
  RM.on = true; RM.t = 0; RM.done = null; RM.t0 = B.now; E = null;
  V.lim.phigh = Math.max(V.lim.phigh, s.rmeip + 5); s.fie = 1;
  logEvent('Auto RM started: EIP up to ' + s.rmeip + ', PEEP up to ' + s.rmpeep + ' cmH2O', 'info');
  renderAll();
}
function rmStop(done) {
  if (!RM.on) return;
  const s = V.set, sv = RM.saved;
  RM.on = false;
  s.peep = done ? s.rmafter : RM.plan.from.peep; s.pcab = sv.pcab; s.fie = sv.fie; V.lim.phigh = sv.phigh; flowDerive(s);
  RM.done = {at:B.now, ok:!!done};
  logEvent(done ? 'Auto RM completed: PEEP ' + s.peep + ', PC above PEEP ' + s.pcab + ' cmH2O' : 'Auto RM stopped', 'info');
  if (done) fmsg('Auto RM', 'Auto RM completed.\n\nImportant: Check ventilation settings and corresponding alarm limits.');
  renderAll();
}
function rmTick(dt) {
  if (!RM.on) return;
  if (!V.power || V.standby || V.mode !== 'PCV+') { rmStop(false); return; }
  RM.t += dt;
  const pl = RM.plan, s = V.set;
  if (RM.t >= pl.dur) { rmStop(true); return; }
  const st = pl.pts.filter(q => q.t <= RM.t).pop() || pl.pts[0];
  if (s.peep !== st.peep || s.pcab !== st.eip - st.peep) { s.peep = st.peep; s.pcab = st.eip - st.peep; flowDerive(s); renderRcol(); }
}
/* every breath: the end-inspiratory pressure, PEEP and dynamic compliance, for the recruitment curves */
function breathDone() {
  if (!V.power || V.standby || M.ppeak === null) return;
  const lp = loopParams();
  RM.hist.push({t:B.now, eip:M.pplat !== null && V.mode !== 'PCV+' ? M.pplat : M.ppeak, peep:M.peep, cdyn:lp.c});
  if (RM.hist.length > 400) RM.hist.shift();
}

/* ---------- inspiratory and expiratory hold, and the static measurements ([RM] pictures) ----------
   Hold each for about 5 s, then read the results on tab 3 of the measured values. The breath is not really held in
   this simulator: the values are worked out from the simulated lungs at the moment the hold is long enough. */
const ST = {hold:null, t:0, res:null};
function holdTick(dt) {
  if (!ST.hold) return;
  if (!V.power || V.standby || V.mode === 'MAN') { ST.hold = null; return; }
  ST.t += dt;
  if (ST.t < 3 || ST.got) return;
  ST.got = true;
  const pr = P.pr || {}, C = Number.isFinite(pr.C) ? pr.C * 1000 : null, R = Number.isFinite(pr.R) ? pr.R : null, at = wallClock();
  ST.res = ST.res || {};
  if (ST.hold === 'exp') Object.assign(ST.res, {peeptot:(M.peep || 0) + (M.autopeep || 0), peep:M.peep, peepAt:at});
  else Object.assign(ST.res, {cstat:C, rstat:R, estat:C ? 1000 / C : null, tc:C && R ? R * C / 1000 : null, statAt:at});
  logEvent((ST.hold === 'exp' ? 'Expiratory' : 'Inspiratory') + ' hold: static measurements updated', 'info');
  beep(1, 0.1, 880); renderAll();
}

/* ---------- the MAN/AUTO switch, Start case and End case ([SG] pp. 8-11) ---------- */
function setManAuto(man) {
  const target = man ? 'MAN' : (AUTO_MODES.includes(V.autoMode) ? V.autoMode : 'PCV+');
  if (target === V.mode) return;
  E = null; D = null;
  logEvent('MAN/AUTO switch: ' + (man ? 'MAN' : 'AUTO'), 'info');
  if (!V.power || V.standby) { const prev = V.mode; V.mode = target; modeEntered(prev); renderAll(); return; }
  createDraft(target); applyDraft();
}
function startCase() {
  if (!V.power || V.selftest > 0) return;
  if (!V.standby) { scrToast('A case is already running. End case goes to Standby.'); return; }
  if (V.testRun) { scrToast('The System checkout is running.'); return; }
  win = null; startVentilation();
  if (V.agc && !scoPassed()) V.agc = false;
}
function endCase(keep) {
  if (RM.on) rmStop(false);
  if (!keep) {
    V.set = {...DEFAULT_SET, age:V.set.age, height:V.set.height, weight:V.set.weight}; V.lim = {...DEFAULT_LIM}; V.vap = 0; V.agc = false; flowDerive(V.set);
    G.trend = []; RM.hist = []; RM.done = null; ST.res = null; V.timer = {on:false, t:0};
    logEvent('End case: start-up settings retrieved', 'info');
  } else logEvent('End case: settings kept', 'info');
  goStandby();
}
/* a window with a message and OK */
let MSG = null;
function fmsg(title, text) { MSG = {title, text}; win = 'msg'; E = null; renderAll(); }
function fopen(id) {
  if (!V.power || V.selftest > 0) return;
  if (E) E = null;
  win = id; winTab = ''; helpFor = null; cursor = -1;
  renderAll();
}
/* the first machine's own names for windows, from the code this one shares with it */
openWin = function (id) { fopen({start:'patient', alarms:'profile', tests:'sco', views:'layout', setup:'menu', modes:'selmode'}[id] || id); };
const closeWinA = closeWin;
closeWin = function () { if (win === 'setmode' || win === 'selmode') D = null; SC.pd = null; SC.agc = null; SC.rm = null; MSG = null; closeWinA(); };

/* the membrane buttons beside the screen ([SG] p. 5 and [UM] p. 24): Audio pause, Alarm profile, Start case, End
   case, Save screen, Trends, Start/Stop timer, Reset timer, Home, Screen layout, Menu */
function flowKey(id) {
  if (!V.power || V.selftest > 0) return;
  E = null;
  switch (id) {
    case 'profile': if (win === 'profile') closeWin(); else fopen('profile'); break;
    case 'start': startCase(); break;
    case 'end': if (V.standby) scrToast('No case is running.'); else fopen('endcase'); break;
    case 'save': logEvent('Screen saved', 'info'); scrToast('Screen saved. (On the machine it goes to a USB memory; here it is noted in the event log.)'); break;
    case 'trends': if (win === 'trends') closeWin(); else fopen('trends'); break;
    case 'timer': V.timer.on = !V.timer.on; logEvent(V.timer.on ? 'Timer started' : 'Timer stopped', 'info'); renderAll(); break;
    case 'reset': V.timer.t = 0; renderAll(); break;
    case 'home': D = null; V.ftab = 'wave'; V.mpage = 1; if (win) closeWin(); else renderAll(); break;
    case 'layout': if (win === 'layout') closeWin(); else fopen('layout'); break;
    case 'menu': if (win === 'menu') closeWin(); else fopen('menu'); break;
  }
}
function acceptMode() {
  if (!D) { closeWin(); return; }
  const m = D.mode, set = {...D.set};
  flowDerive(set);
  if (V.mode === 'MAN' || V.standby) {   /* preset: it starts when the switch goes to AUTO or the case starts */
    V.set = set; V.autoMode = m; D = null;
    if (V.standby && V.mode !== 'MAN') { const prev = V.mode; V.mode = m; modeEntered(prev); }
    logEvent('Automatic mode preset: ' + mName(m), 'info'); win = null; renderAll(); return;
  }
  win = null;
  if (m === V.mode) { V.set = set; D = null; logEvent('Ventilation settings accepted', 'info'); renderAll(); return; }
  applyDraft();
}
/* the predicted body weight and the recommended values of the Patient settings window ([RM] picture: tidal volume
   6 ml/kg; the weight formula is the usual one from height and sex, and the rate by weight is the simulator's) */
function pbw(h, sex) { return Math.max(3, Math.round((sex === 'Male' ? 50 : 45.5) + 0.91 * (h - 152.4))); }
/* the predicted weight has no meaning from a small child's length: the weight itself is used for the infant
   category (the simulator's choice) */
function pbwOf(pd) { return pd.cat === 'infant' ? pd.weight : pbw(pd.height, pd.sex); }
function recommended(pd) {
  const w = pbwOf(pd);
  const vt = w < 30 ? Math.round(6 * w / 5) * 5 : Math.round(6 * w / 10) * 10, rr = w < 10 ? 30 : w < 20 ? 24 : w < 40 ? 18 : 14;
  return {vt:clamp(vt, pd.cat === 'infant' ? 20 : 100, pd.cat === 'infant' ? 350 : 2000), rr, mv:vt * rr / 1000, w};
}
function acceptPatient() {
  const pd = SC.pd; if (!pd) { closeWin(); return; }
  const ageChanged = pd.age !== V.set.age;
  const catChanged = pd.cat !== V.cat;
  V.set.age = pd.age; V.set.weight = pd.weight; V.set.height = pd.height; V.sex = pd.sex; V.cat = pd.cat;
  /* another patient category brings that category's alarm limits ([UM] 9.2.1 and 9.2.2; that the change resets them is the simulator's reading) */
  if (catChanged) Object.assign(V.lim, {phigh:DEFAULT_LIM.phigh, mvlow:DEFAULT_LIM.mvlow, mvhigh:DEFAULT_LIM.mvhigh, rrlow:DEFAULT_LIM.rrlow, rrhigh:DEFAULT_LIM.rrhigh, peeplow:DEFAULT_LIM.peeplow, peephigh:DEFAULT_LIM.peephigh}, infant() ? INFANT_LIM : {});
  if (pd.useRec) { const r = recommended(pd); V.set.vt = r.vt; V.set.rate = r.rr; }
  V.set.vt = clamp(V.set.vt, infant() ? 20 : 100, infant() ? 350 : 2000);
  flowDerive(V.set);
  if (ageChanged && xMAC() > 0.05) BRAIN.bad = B.now;
  logEvent('Patient settings: ' + (infant() ? 'Infant' : 'Adult') + ', ' + pd.age + ' years, ' + pd.weight + ' kg, ' + pd.height + ' cm' + (pd.useRec ? ', recommended values used' : ''), 'info');
  SC.pd = null; win = null; renderAll();
}
/* MAC brain ([SG] p. 19): an estimate of the agent in the brain, which lags behind the end-tidal value. Here it
   is the vessel-rich compartment of the uptake model, with the same age correction. It is shown as ** when it
   cannot be trusted: age 1 or less, no breaths for 60 s, an EtCO2 too low to be a real breath, the age changed
   while agent is being given, or the first breaths already above 0.3 MAC; then it stays invalid for about 10
   minutes, as the guide says. */
const BRAIN = {bad:-1e9, seen:false};
function macBrain() {
  const age = patientAge();
  const v = AG_KEYS.reduce((s, a) => s + G.ag[a].v / macAge(MAC40[a], age), 0) + (G.n2oV || 0) / macAge(MAC40.n2o, age);
  const et = etco2kPa(), moving = B.now - B.lastStart < 60 && !G.ySealed && !P.disc;
  if (!V.power || V.standby) { BRAIN.seen = false; return null; }
  if (!BRAIN.seen && moving && et !== null) { BRAIN.seen = true; if (xMAC() > 0.3) BRAIN.bad = B.now; }
  if (age <= 1 || !moving || et === null || et < 1.7) return null;
  if (B.now - BRAIN.bad < 600) return null;
  return v;
}
const finishTestA = finishTest;
/* one System checkout: the leakage test follows the first part by itself */
finishTest = function (kind, ok, why) {
  finishTestA(kind, ok, why);
  if (kind === 'sys' && ok) { startTest('leak'); }
  else if (!ok) { V.tests.sys = 'fail'; }
  if (win === 'sco') renderWindow();
};
/* the facilitator's controller: automatic gas control and its targets, as well as everything the first machine takes */
const machineCommandA = machineCommand;
machineCommand = function (type, key, val) {
  if (type === 'agc') { if (V.power) { setAgc(val > 0); renderAll(); } return; }
  if (type === 'agcset' && V.power && ['tfio2', 'tet', 'speed'].includes(key) && Number.isFinite(val)) {
    const d = ctrlDef(key);
    V.set[key] = key === 'tet' ? (val < 0 ? -1 : val === 0 ? 0 : clamp(Math.round(val * 10) / 10, d.min, d.max)) : key === 'tfio2' ? (val > 80 ? 100 : clamp(Math.round(val), 30, 80)) : clamp(Math.round(val), 1, 9);
    AG.predAt = -1; logEvent('Automatic gas control: ' + labelFor(key) + ' ' + valStr('ctrl', key, V.set[key]), 'info'); renderAll(); return;
  }
  if (type === 'vap') { V.set.agent = val > 0 ? clamp(val, agMin(), agMax()) : -1; applyAgent(); logEvent(AGENTS[agentKey()].name + ' ' + (val > 0 ? fmt(V.vap, 1) + ' %' : 'OFF'), 'info'); renderAll(); return; }
  if (type === 'agent') { if (AGENTS[key] && key !== agentKey()) selectAgent(key); return; }
  machineCommandA(type, key, val);
};

/* a case already under way (scripts/a350/hardware.js preAnaesthetise): this machine starts in pressure control on
   the ventilator, with the patient's weight in the patient settings */
preSettings = function (wt) {
  V.autoMode = 'PCV+'; V.mode = 'PCV+';
  if (wt) V.set.weight = clamp(Math.round(wt), 3, 250);
  /* the pressure that gives about 7 ml/kg (of the weight given, else the ideal body weight) in this patient's lungs */
  const C = P && P.pr && P.pr.C > 0 ? P.pr.C : 0.05;
  V.set.pcab = clamp(Math.round(Math.min(wt || calcIBW(), 86) * 0.007 / C), 5, 25);
  flowDerive(V.set);
};
