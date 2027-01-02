/* ======================= device definitions (anaesthetic machine) ======================= */
/* Ranges are the IFU's technical data ([IFU1] pp. 269-273; [PI] pp. 10-11). Start values are the factory
   configuration ([IFU2] pp. 216-219: VT 500 mL, RR 12, Pmax 40, Pinsp 15, ΔPsupp 10, Insp term 25%, PEEP 3,
   Slope 0.2 s, RRmin 6, I:E 1:2 (so Tinsp 1.7 s at RR 12), %Tplat 20, Trigger 4.0 L/min, FG O2 100%,
   FG flow 2.00 L/min). Step sizes are not in the IFU: the simulator's choice. Pressures are shown in cmH2O
   (the device can be set to hPa, mbar or cmH2O; 1 hPa is about 1 cmH2O). */
const IE_LIST = [1/9, 1/8, 1/7, 1/6, 1/5, 1/4, 1/3.5, 1/3, 1/2.5, 1/2, 1/1.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
const ieStr = r => { const t = v => String(+v.toFixed(1)); return r >= 1 ? t(r) + ':1' : '1:' + t(1 / r); };
const CTRL = {
  vt:    {label:'VT', unit:'mL', min:10, max:1500, step:v => v >= 100 ? 10 : 5, tip:'The tidal volume each mandatory breath delivers in the volume modes (VC and VC - AF).'},
  rate:  {label:'RR', unit:'/min', min:3, max:100, step:1, tip:'The number of mandatory breaths per minute.'},
  ti:    {label:'Tinsp', unit:'s', min:0.2, max:10, step:0.1, dp:1, tip:'How long each mandatory breath lasts. With RR it sets the I:E ratio, shown under the controls.'},
  pinsp: {label:'Pinsp', unit:'cmH2O', min:5, max:80, step:1, tip:'The airway pressure each pressure-controlled breath reaches. On this machine this is the total pressure, not the pressure above PEEP.'},
  pmax:  {label:'Pmax', unit:'cmH2O', min:10, max:80, step:1, tip:'The highest pressure a volume-controlled breath may reach. If the set volume needs more, the breath is limited at Pmax and "Tidal volume not achieved" can appear.'},
  peep:  {label:'PEEP', unit:'cmH2O', min:2, max:35, step:1, off0:true, tip:'The pressure kept in the lungs at the end of breathing out. In PSV it is labelled CPAP.'},
  ps:    {label:'ΔPsupp', unit:'cmH2O', min:3, max:80, step:1, off0:true, tip:'Pressure support above PEEP for the breaths the patient triggers (in SIMV and PSV). Off means no support.'},
  trig:  {label:'Trigger', unit:'L/min', min:0.3, max:15, step:v => v >= 1 ? 0.5 : 0.1, dp:1, tip:'How much inspiratory flow the patient has to make to trigger a breath. A lower number is more sensitive.'},
  ets:   {label:'Insp term', unit:'%', min:5, max:80, step:5, tip:'A supported breath ends when the inspiratory flow has fallen to this percentage of its peak.'},
  pramp: {label:'Slope', unit:'s', min:0, max:2, step:0.1, dp:1, tip:'How quickly the pressure rises at the start of a pressure breath, in seconds.'},
  pause: {label:'%Tplat', unit:'%', min:0, max:60, step:5, tip:'The part of each volume-controlled breath held as a plateau with no flow, so the plateau pressure (Pplat) can be read.'},
  rrmin: {label:'RRmin', unit:'/min', min:3, max:25, step:1, off0:true, tip:'The minimum breathing rate in PSV. If the patient breathes more slowly, the machine gives pressure-controlled breaths at this rate (Apnoea Ventilation).'},
  o2:    {label:'FG O2', unit:'%', min:21, max:100, step:1, tip:'The oxygen concentration of the fresh gas from the mixer. With N2O as the carrier gas it cannot be set below 25%.'},
  fgf:   {label:'FG flow', unit:'L/min', min:0.2, max:15, step:v => v >= 2 ? 0.5 : 0.1, dp:2, off0:true, tip:'The total fresh-gas flow into the breathing system. At low flows the patient rebreathes their own gas, so the inspired oxygen and agent change slowly.'},
  carrier:{label:'Carrier gas', unit:'', list:[0, 1], names:['Air', 'N2O'], tip:'The gas mixed with the oxygen in the fresh gas: Air or nitrous oxide (N2O).'},
  height:{label:'Height', unit:'cm', min:30, max:250, step:1, tip:"The patient's height, used for the ideal body weight."},
  age:   {label:'Age', unit:'years', min:1, max:110, step:1, tip:"The patient's age, used to age-correct the MAC values (xMAC)."}
};
/* ranges that depend on other settings ([IFU1] p. 270: Pinsp PEEP+5 to 80, Pmax PEEP+10 to 80, ΔPsupp up to
   80 - PEEP; [PI]: FG O2 at least 25% with N2O) */
function ctrlDef(key, mk, src) {
  const d = CTRL[key], s = src || V.set;
  if (!d) return d;
  if (key === 'pinsp') return {...d, min:Math.max(d.min, (s.peep || 0) + 5)};
  if (key === 'pmax') return {...d, min:Math.max(d.min, (s.peep || 0) + 10)};
  if (key === 'ps') return {...d, max:80 - (s.peep || 0)};
  if (key === 'o2') return {...d, min:s.carrier === 1 ? 25 : 21};
  return d;
}
/* alarm limits ([IFU2] pp. 211-212 and 216). MV limits start at VT x RR x (1 ± 40%), at least 2.0 / 0.3 L/min,
   and MV high starts Off ([IFU2] p. 202). The Apnoea time is not a setting here: 20 s is the simulator's. */
const mvStep = (v, dir) => (dir > 0 ? v : v - 0.001) >= 10 ? 1 : (dir > 0 ? v : v - 0.001) >= 1 ? 0.5 : 0.1;
const vtStep = (v, dir) => (dir > 0 ? v : v - 0.001) >= 500 ? 50 : (dir > 0 ? v : v - 0.001) >= 100 ? 10 : 5;
const ALIM = {
  phigh:    {label:'Paw', unit:'cmH2O', min:5, max:99, step:1, tip:'Upper airway pressure alarm limit. A ventilator breath that reaches it is cut short and "Airway pressure high" sounds.'},
  mvhigh:   {label:'MV', unit:'L/min', min:0.1, max:40, step:mvStep, dp:1, offMax:true, tip:'Upper minute volume alarm limit (Off at the start of a case).'},
  mvlow:    {label:'MV', unit:'L/min', min:0.1, max:40, step:mvStep, dp:1, off0:true, tip:'Lower minute volume alarm limit, set from VT x RR - 40% when ventilation starts. Not active in the first 45 s after starting or changing mode.'},
  o2high:   {label:'FiO2', unit:'%', min:19, max:99, step:1, offMax:true, tip:'Upper inspired oxygen alarm limit.'},
  o2low:    {label:'FiO2', unit:'%', min:18, max:98, step:1, tip:'Lower inspired oxygen alarm limit (factory setting 20%).'},
  etco2high:{label:'etCO2', unit:'kPa', min:0.1, max:9.8, step:0.1, dp:1, offMax:true, tip:'Upper end-tidal CO2 alarm limit.'},
  etco2low: {label:'etCO2', unit:'kPa', min:0.1, max:9.7, step:0.1, dp:1, off0:true, tip:'Lower end-tidal CO2 alarm limit.'},
  /* not shown on the anaesthetic machine: the shared engine reads them (unset, so they never alarm) */
  vthigh:   {label:'VT', unit:'mL', min:10, max:3000, step:vtStep, offMax:true, hidden:true},
  vtlow:    {label:'VT', unit:'mL', min:10, max:3000, step:vtStep, off0:true, hidden:true}
};
const LIM_ROWS = [['phigh', null], ['mvhigh', 'mvlow'], ['o2high', 'o2low'], ['etco2high', 'etco2low']];
/* Therapy bar per mode ([IFU1] pp. 300-301, a table the text extractor scrambled: approximate). basic: the
   therapy controls always shown; more: those the expand ("More") button adds. The fresh-gas controls (FG)
   sit at the right of the therapy bar in every mode. */
const FG = ['carrier', 'o2', 'fgf'];
const MODE_CTRLS = {
  'MAN':    {basic:[], more:[]},
  'APVcmv': {basic:['vt','rate','ti','peep'], more:['pramp']},
  'APVsimv':{basic:['vt','rate','ti','peep'], more:['ps','pramp','trig','ets']},
  'SCMV':   {basic:['vt','rate','ti','pmax','peep'], more:['pause']},
  'SIMV':   {basic:['vt','rate','ti','pmax','peep'], more:['ps','pause','pramp','trig','ets']},
  'PCV+':   {basic:['pinsp','rate','ti','peep'], more:['pramp']},
  'PSIMV+': {basic:['pinsp','rate','ti','peep'], more:['ps','pramp','trig','ets']},
  'SPONT':  {basic:['peep','ps','trig','rrmin'], more:['pinsp','pramp','ets']}
};
const TOGGLES = {};
/* the facilitator's remote control can set any therapy control, the fresh gas included */
function modeCtrls(mk) {
  const c = MODE_CTRLS[mk] || MODE_CTRLS.MAN;
  return {basic:c.basic.concat(FG), more:c.more, vent:c.basic};
}
/* the mode tabs ([IFU2] p. 150) and the SIMV/CMV buttons: each tab and synchronisation is one engine mode */
const TABS = [['MAN', 'Man/Spon'], ['AF', 'VC - AF'], ['VC', 'VC'], ['PC', 'PC'], ['PSV', 'PSV']];
const TAB_MODES = {MAN:{cmv:'MAN'}, AF:{cmv:'APVcmv', simv:'APVsimv'}, VC:{cmv:'SCMV', simv:'SIMV'}, PC:{cmv:'PCV+', simv:'PSIMV+'}, PSV:{cmv:'SPONT'}};
const tabOf = m => Object.keys(TAB_MODES).find(t => TAB_MODES[t].cmv === m || TAB_MODES[t].simv === m) || 'MAN';
const syncOf = m => ['APVsimv', 'SIMV', 'PSIMV+'].includes(m) ? 'simv' : 'cmv';
const MODE_GROUPS = [];
/* what each tab, SIMV/CMV and More do, for the hover hints and the Education guide (the simulator's summaries) */
const TAB_TIP = {
  MAN:'Man/Spon: no ventilator breaths. Ventilate by squeezing the bag (the APL valve sets the pressure limit), or let the patient breathe spontaneously with the APL valve at Spont.',
  AF:'VC - AF, volume control with AutoFlow: the set VT every breath, delivered with the lowest pressure that achieves it (a decelerating flow).',
  VC:'VC, volume control: the set VT every breath with a constant flow and a plateau. The pressure depends on the lungs; Pmax limits it.',
  PC:'PC, pressure control: every breath rises to Pinsp for Tinsp. The volume depends on the lungs, so watch VT.',
  PSV:'PSV, pressure support: the patient triggers every breath and gets ΔPsupp above PEEP (CPAP when ΔPsupp is Off). RRmin gives backup breaths if they breathe too slowly.'
};
const SYNC_TIP = {
  simv:'SIMV: mandatory breaths at the set RR, timed with the patient\'s own efforts. Breaths the patient takes in between get the pressure support (ΔPsupp, under More).',
  cmv:'CMV: every breath is a mandatory breath at the set RR. In this simulator the patient cannot trigger extra breaths in CMV.'
};
const MODE_EXPLAIN = {MAN:TAB_TIP.MAN, APVcmv:TAB_TIP.AF, APVsimv:TAB_TIP.AF + ' ' + SYNC_TIP.simv, SCMV:TAB_TIP.VC, SIMV:TAB_TIP.VC + ' ' + SYNC_TIP.simv,
  'PCV+':TAB_TIP.PC, 'PSIMV+':TAB_TIP.PC + ' ' + SYNC_TIP.simv, SPONT:TAB_TIP.PSV};
/* the full mode names ([IFU1] pp. 298-301; [PI] p. 11) */
const MODE_NAME = {MAN:'Man/Spon', APVcmv:'VC-CMV/AutoFlow', APVsimv:'VC-SIMV/AutoFlow', SCMV:'VC-CMV', SIMV:'VC-SIMV', 'PCV+':'PC-CMV', 'PSIMV+':'PC-SIMV', SPONT:'CPAP/PSV'};
const VCM = ['SCMV', 'SIMV'];
const CMV_MODES = ['SCMV', 'APVcmv', 'PCV+'];
const isVC = m => VCM.includes(m === undefined ? V.mode : m);
const mName = (m, src) => { const s = src || V.set, n = MODE_NAME[m] || m; return ['SIMV', 'APVsimv', 'PSIMV+'].includes(m) && s.ps > 0 ? n.replace('SIMV', 'SIMV/PS') : n; };
const APV = ['APVcmv', 'APVsimv'];
const NIVMODES = [];
/* the modes a face mask suits (an awake patient with no airway): Man/Spon and CPAP/PSV; the others expect a tube or SGA */
const MASK_MODES = ['MAN', 'SPONT'];
const INVASIVE = ['MAN', 'SCMV', 'SIMV', 'APVcmv', 'APVsimv', 'PCV+', 'PSIMV+', 'SPONT'];
const BACKUP_MODES = ['MAN', 'SPONT'];   /* Apnoea in Man/Spon; RRmin backup in PSV */
const SIGH_MODES = [];
const isNIV = () => false;
const isHFO = () => false;
const isInvasive = m => INVASIVE.includes(m === undefined ? V.mode : m);
const modeKey = () => V.mode;
const modeLabel = () => mName(V.mode);
const isSIMV = () => ['SIMV', 'APVsimv', 'PSIMV+'].includes(V.mode);

const DEFAULT_SET = {vt:500, rate:12, ti:1.7, pinsp:15, pmax:40, peep:3, ps:10, trig:4, ets:25, pramp:0.2, pause:20, rrmin:6,
  o2:100, fgf:2, carrier:0, height:170, age:40,
  /* the shared engine's own keys for modes the anaesthetic machine does not have */
  ie:0.5, pcontrol:15, minvol:100, hflow:15, plim:30, timax:1.5, phi:20, thigh:1, aphi:20, plo:5, athigh:5.4, tlow:0.6};
const DEFAULT_LIM = {phigh:40, mvhigh:99999, mvlow:3.6, o2high:99999, o2low:20, etco2high:7.0, etco2low:0, apnoea:20};
const O2_BAND = 5;
const O2_ENRICH_S = 120;
const AUDIO_PAUSE_S = 120;   /* the alarm silence key mutes for 2 min ([IFU1]) */
const NEB_MIN = 30;
const EDIT_TIMEOUT_S = 15;   /* an unconfirmed change resets after 15 s, with tones in the last 5 s ([IFU1] pp. 84-85) */

/* the machine's state (the ventilator's settings are V.set) */
const V = {
  power:false, selftest:0, standby:true, ambient:false, mode:'MAN', set:{...DEFAULT_SET}, lim:{...DEFAULT_LIM},
  backupOn:false, sigh:false, psync:false, cpr:null, aprvInit:false, sex:'Male', locked:false, night:false, o2Enrich:0, audioPause:0, manualReq:false, neb:0,
  standbySince:0, startSuppress:0, gfx:'wave', spo2On:false, sound:false, loud:5,
  tests:{sys:null, leak:null}, testRun:null,
  /* the breathing system and gas supply around the ventilator */
  apl:30, vap:0, agent:'sev', o2sw:'aux', auxO2:0, light:false, more:false, caseStart:0, modeSince:0
};
/* the gas in the machine and the circle (gasTick), and the hardware's moment-to-moment state */
const G = {fio2:21, eto2:16, fin2o:0, etn2o:0, n2oV:0, n2oM:0, ag:null, bag:2.0, circP:0, flush:false, squeeze:null, ySealed:false, fg:null,
  lastCO2:0, fgLowT:0, pcontT:0, plowT:0, apneaT:0,
  /* the xMAC monitoring ([IFU1] pp. 118-119) and the agent used so far */
  reqFg:0, macMon:false, macLim:0, macPeak:0, macLowT:0, macHiT:0, macHi2T:0, used:{sev:0, iso:0, des:0}, trend:[], trT:0,
  /* hands-free bagging (the simulator's, not Dräger's): squeezes the bag by itself at a set rate until it is stopped */
  autoBag:false, bagRate:12, abSq:false, abLast:-1e9};
let E = null;          // current edit {scope:'ctrl'|'lim'|'draft', key, val, t0}
let D = null;          // a new mode, shown in the therapy bar until it is confirmed {mode, set}
let win = null;        // open dialog: 'start' | 'alarms' | 'tests' | 'setup' | 'info'
let winTab = '';
let cursor = -1;       // knob cursor index over [data-kf] elements
let helpFor = null;    // alarm id whose troubleshooting help is shown

/* ======================= the machine's gas: fresh gas, the circle, the bag and the vaporiser ======================= */
/* A teaching model, not Dräger's. The IFU gives: O2+ 25-75 L/min bypassing the vaporisers; Add. O2 up to at least
   10 L/min; FG flow Off or 0.2-15 L/min; MAC at 40 years (sevoflurane 2.1%, isoflurane 1.15%, desflurane 6.0%,
   N2O 105%) with the Mapleson age correction ([IFU1] p. 103; [IFU2] p. 169). The rest are the simulator's values. */
const VO2 = 0.25;          /* L/min of oxygen the patient takes up */
const BAG_L = 3;           /* the breathing bag */
const BAG_SQUEEZE = 35;    /* cmH2O: the most a firm squeeze of the bag reaches */
const SYS_L = 6;           /* L of gas the fresh gas has to wash through: circle, absorber and lungs */
const FLUSH_LPM = 50;      /* O2+ */
const MAC40 = {sev:2.1, iso:1.15, des:6.0, n2o:105};   /* Vol% at 40 years ([IFU1] p. 103) */
/* The vaporisers that can be fitted. The dial ranges are those of common vaporisers (sevoflurane to 8%, isoflurane
   to 5%, desflurane to 18%); the colours are the usual agent colours (yellow, purple, blue). lam is the blood/gas
   partition coefficient (textbook values) and liq the mL of vapour one mL of liquid gives at 20 °C (approximate):
   both are for the simulator's uptake model and its "agent used" figure, not from the IFU. */
const AGENTS = {
  sev:{name:'Sevoflurane', short:'Sev', max:8, lam:0.65, liq:184, colour:'#facc15'},
  iso:{name:'Isoflurane', short:'Iso', max:5, lam:1.4, liq:196, colour:'#c084fc'},
  des:{name:'Desflurane', short:'Des', max:18, lam:0.42, liq:210, colour:'#60a5fa'}
};
const AG_KEYS = Object.keys(AGENTS);
const N2O_LAM = 0.47;
const newAgentGas = () => { const o = {}; AG_KEYS.forEach(k => { o[k] = {fi:0, et:0, v:0, m:0}; }); return o; };
G.ag = newAgentGas();
const agentKey = () => AGENTS[V.agent] ? V.agent : 'sev';
/* G.fiag and G.etag are the inspired and end-tidal concentration of the agent on the fitted vaporiser */
Object.defineProperty(G, 'fiag', {get() { return G.ag[agentKey()].fi; }, set(v) { G.ag[agentKey()].fi = v; }, enumerable:true});
Object.defineProperty(G, 'etag', {get() { return G.ag[agentKey()].et; }, set(v) { const c = G.ag[agentKey()]; c.et = v; c.v = v; c.m = Math.min(c.m, v) || 0; }, enumerable:true});
/* the lungs and the body, for the uptake of the agents and N2O and the end-tidal oxygen (the simulator's model) */
const FRC_L = 2.5;         /* L of gas in the lungs at the end of expiration */
const Q_VRG = 3.5;         /* L/min of blood to the vessel-rich organs (brain, heart, liver, kidneys) */
const Q_MUS = 1.5;         /* L/min of blood to muscle and the rest */
const T_VRG = 3;           /* min: how fast the vessel-rich organs fill */
const T_MUS = 75;          /* min: how fast muscle and the rest fill */
const macAge = (mac40, age) => mac40 * Math.pow(10, -0.00269 * (age - 40));
const patientAge = () => clamp(Number(V.set.age) || 40, 1, 110);
/* the fresh gas leaving the machine now: total L/min and its O2, N2O and agent (all %) */
function freshGas() {
  const on = V.power && !V.standby && V.selftest <= 0;
  const n2o = V.set.carrier === 1, o2ok = !(P && P.o2fail);
  let f = on ? (V.set.fgf || 0) : 0, o2 = V.set.o2;
  /* no O2 supply: the mixer cannot add O2; with N2O it stops altogether (simulator's reading of the hypoxic guard) */
  if (!o2ok) { if (n2o) f = 0; else o2 = 21; }
  /* O2+ and Add. O2 are pneumatic: they work in Standby and switched off ([PI]: emergency Man/Spon) */
  const extra = o2ok ? (G.flush ? FLUSH_LPM : 0) + (V.o2sw === 'add' ? V.auxO2 : 0) : 0;
  const total = f + extra;
  if (total <= 0) return {total:0, mixer:0, o2:21, n2o:0, ag:0};
  return {total, mixer:f, o2:(f * o2 / 100 + extra) / total * 100, n2o:n2o ? f * (100 - o2) / total : 0, ag:f > 0 && !evOn('vapempty') ? V.vap * f / total : 0};
}
/* the APL valve works on the bag in Man/Spon and Standby; in the ventilator modes excess gas leaves through the
   ventilator's own exhaust (simulator's reading) */
const aplActive = () => V.mode === 'MAN' || V.standby || !V.power;
/* the pressure a squeeze of the bag reaches above the circuit's: up to the APL setting, nothing with the valve open */
function bagDP() {
  if (V.apl <= 0) return 0.5;
  let dp = Math.max(0, Math.min(V.apl, BAG_SQUEEZE) - baseP());
  /* Hands-free bagging gives a sensible breath, about 7 ml/kg, not everything the APL setting allows (manual sims
     review, 2 Jan 2027: at APL 30 it gave 1,100 to 1,200 ml a breath and washed the CO2 out). A squeeze by hand
     still reaches the APL setting. The weight is the one typed for the patient, else the ideal body weight. */
  if (G.abSq) {
    const C = P && P.pr && P.pr.C > 0 ? P.pr.C : 0.05;
    const wt = Math.min(Number(LIVE.config && LIVE.config.lung && LIVE.config.lung.wt) > 0 ? Number(LIVE.config.lung.wt) : calcIBW(), 86);
    dp = Math.min(dp, wt * 0.007 / C);
  }
  return dp;
}
/* the Y-piece on the circuit plug: a sealed breathing system, a few millilitres per cmH2O (the system test) */
function sealedLung() { return {...P.base, C:0.004, R:4, tau:0.016, effort:0, sedated:true, vtBase:0.005}; }
/* the facilitator's one-press events that act on the machine: an empty vaporiser ('vapempty'), an exhausted CO2
   absorber ('soda') and the relaxant wearing off ('nmb'). The patient's side of every event is in data/engine-vent.js. */
const evOn = id => probsNow.includes(id);
/* An exhausted absorber: the exhaled CO2 comes round again. How much depends on how much of each breath is fresh gas:
   nothing is rebreathed once the fresh-gas flow reaches the minute volume. Up to 2 kPa at low flows (the simulator's
   value), reached over about half a minute. */
function sodaTick(dt) {
  const fg = G.fg || freshGas(), fresh = clamp(fg.total / Math.max(1, M.mv || 0), 0, 1);
  const t = evOn('soda') && V.power && !V.standby ? 2 * (1 - fresh) : 0;
  G.ico2 = (G.ico2 || 0) + (t - (G.ico2 || 0)) * (1 - Math.exp(-dt / 12));
  if (G.ico2 < 0.01 && t === 0) G.ico2 = 0;
}
function gasTick(dt) {
  if (!P) return;
  sodaTick(dt);
  const fg = freshGas(); G.fg = fg;
  const conn = !P.disc && !G.ySealed;
  const breathing = V.power && !V.standby && B.now - B.lastStart < 12;
  /* uptake from the circle only while the machine is in use: off or in Standby the mask is not on the face yet */
  const vo2 = conn && V.power && !V.standby && (breathing || !P.pr.sedated) ? VO2 : 0;
  const tau = 60 * SYS_L / Math.max(fg.total, 0.3), k = 1 - Math.exp(-dt / Math.min(tau, 1200));
  /* oxygen: the patient's uptake lowers the inspired O2 at low flows, Fi = (FGF x FO2 - VO2) / (FGF - VO2) */
  if (fg.total > 0 || vo2 > 0) {
    /* a flow below the uptake empties the bag (the "fresh gas low" alarm) but cannot make pure O2 hypoxic;
       with no fresh gas at all, rebreathing uses the oxygen up */
    let o2T = fg.total > vo2 + 0.05 ? (fg.total * fg.o2 / 100 - vo2) / (fg.total - vo2) * 100 : fg.total > 0 ? fg.o2 : 10;
    o2T = clamp(o2T, 5, 100);
    G.fio2 += (o2T - G.fio2) * k;
    const n2oT = fg.total > vo2 + 0.05 ? Math.min(100 - o2T, fg.n2o * fg.total / (fg.total - vo2)) : G.fin2o;
    G.fin2o += (n2oT - G.fin2o) * k;
    /* the agents: below the minute volume the patient rebreathes exhaled gas, so Fi lies between the fresh gas and Et.
       Only the fitted vaporiser adds agent; what is left of another agent washes out. */
    const fresh = clamp(fg.total / Math.max(1, M.mv || 0), 0, 1), fitted = agentKey();
    AG_KEYS.forEach(a => { const c = G.ag[a]; const add = a === fitted ? fg.ag : 0; c.fi += (add * fresh + c.et * (1 - fresh) - c.fi) * k; if (!(add > 0) && c.fi < 0.001 && c.et < 0.001) c.fi = 0; });
    if (!evOn('vapempty')) G.used[fitted] += fg.mixer * V.vap / 100 * dt / 60;   /* L of agent vapour */
  }
  /* uptake: the lungs, the vessel-rich organs and muscle (uptakeStep). End-tidal rises quickly to a knee, then
     slowly as the body fills; when the vaporiser is turned off the body gives the agent back, so it falls the same way. */
  const va = conn && breathing ? 0.7 * Math.max(0, M.mv || 0) : 0;
  if (conn) {
    AG_KEYS.forEach(a => uptakeStep(G.ag[a], G.ag[a].fi, AGENTS[a].lam, va, dt));
    const n = {et:G.etn2o, v:G.n2oV, m:G.n2oM};
    uptakeStep(n, G.fin2o, N2O_LAM, va, dt);
    G.etn2o = n.et; G.n2oV = n.v; G.n2oM = n.m;
    /* end-tidal oxygen: the lungs wash in towards the inspired oxygen less about 5% (the oxygen taken up and the
       CO2 added); with no breathing the uptake empties them at about VO2 / FRC a minute */
    if (va > 0) G.eto2 += (Math.max(5, G.fio2 - 5) - G.eto2) * (1 - Math.exp(-dt / 60 * va / FRC_L));
    else if (V.power && !V.standby) G.eto2 = Math.max(5, G.eto2 - VO2 / FRC_L * 100 * dt / 60);
  }
  gasTrendTick(dt);
  /* the bag: fresh gas fills it; the patient's uptake and any leak empty it */
  const setMV = V.set.vt / 1000 * V.set.rate;
  const leak = (P.disc ? (V.mode === 'MAN' || V.standby ? fg.total + 2 : Math.max(fg.total, setMV)) : 0) + (P.circLeak ? 3 : 0)
    + (V.mode === 'MAN' && P.fit !== 'good' ? (P.fit === 'large' ? 15 : 5) : 0);
  G.bag = clamp(G.bag + (fg.total - vo2 - leak) * dt / 60, 0, BAG_L + 2);
  G.reqFg = vo2 + leak;   /* what the breathing system is losing now: the least fresh gas that keeps the bag full */
  /* a squeeze of the bag in Man/Spon pushes the excess out through the APL valve, so the bag cannot stay overfull
     while someone is hand-ventilating */
  if (G.squeeze !== null && V.mode === 'MAN' && V.power && !V.standby) G.bag = Math.min(G.bag, BAG_L);
  /* an over-full bag: the pressure rises (40 cmH2O per extra litre) until the APL valve (or the exhaust) vents it */
  const vent = aplActive() ? (V.apl <= 0 ? 0.5 : V.apl) : 0.5;
  let p = G.bag > BAG_L ? (G.bag - BAG_L) * 40 : 0;
  if (p > vent) { p = vent; G.bag = BAG_L + vent / 40; }
  G.circP = p;
}
/* One gas in the lungs and the body. c = {et, v, m}: the alveolar (end-tidal) concentration and the concentrations
   the vessel-rich organs and muscle are in balance with, all in Vol%. Alveolar ventilation va (L/min) brings the
   inspired gas in; the blood takes lam x flow x (alveolar - tissue) away. A textbook-style teaching model: the
   numbers give Et/Fi of about 0.85 (sevoflurane), 0.73 (isoflurane) and 0.9 (desflurane) after 30 minutes. */
function uptakeStep(c, fi, lam, va, dt) {
  const dtm = dt / 60, up = lam * (Q_VRG + Q_MUS), rate = (va + up) / FRC_L;
  const target = (va * fi + lam * (Q_VRG * c.v + Q_MUS * c.m)) / (va + up);
  c.et += (target - c.et) * (1 - Math.exp(-rate * dtm));
  c.v += (c.et - c.v) * (1 - Math.exp(-dtm / T_VRG));
  c.m += (c.et - c.m) * (1 - Math.exp(-dtm / T_MUS));
  if (fi <= 0 && c.et < 0.001 && c.v < 0.001 && c.m < 0.001) { c.et = 0; c.v = 0; c.m = 0; }
}
/* the trends: one point every 5 s of therapy, an hour kept */
function gasTrendTick(dt) {
  if (!V.power || V.standby || V.selftest > 0) return;
  G.trT += dt;
  if (G.trT < 5) return;
  G.trT = 0;
  const moving = B.now - B.lastStart < 12 && !G.ySealed && !P.disc, lp = loopParams();
  G.trend.push({t:B.now, fio2:G.fio2, eto2:moving ? G.eto2 : null, co2:moving ? etco2kPa() : null, fi:G.fiag, et:moving ? G.etag : null,
    mac:moving ? xMAC() : null, mv:M.mv, pip:M.ppeak, cdyn:lp.c});
  if (G.trend.length > 720) G.trend.shift();
}
/* the capnogram: CO2 rises to end-tidal through expiration and falls to the inspired CO2 (0 unless the absorber is exhausted) on inspiration */
function co2Now() {
  const et = etco2kPa();
  if (et === null || !B.br) return 0;
  const ic = Math.min(G.ico2 || 0, et);   /* an exhausted absorber: the trace no longer comes down to zero */
  if (B.phase === 'insp') return Math.max(ic, (B.co2Last || 0) * Math.exp(-B.t / 0.08));
  let v = ic + (et - ic) * (1 - Math.exp(-Math.max(0, B.t - 0.15) / 0.18)) * (1 + 0.03 * Math.min(1, B.t / 2));
  /* the relaxant wearing off: the diaphragm twitches during expiration and draws a notch in the plateau */
  if (evOn('nmb') && B.t > 0.9 && B.t < 1.35) v *= 1 - 0.3 * Math.sin(Math.PI * (B.t - 0.9) / 0.45);
  B.co2Last = v;
  return v;
}
/* etCO2 in kPa while gas moves through the circuit and the gas module sees it (null when there is nothing to measure) */
/* What the events do to the machine itself, once a tick (22 Dec 2026, after the anaesthetists' review).
   Nothing comes back down a disconnected circuit, so the expired volume and minute volume read zero, and the
   inspired volume is no more than the breath the machine sends. A machine that has stopped measures nothing.
   Awareness has a cause the candidate can find: the vaporiser was left turned down (a fifth of a MAC), so the
   end-tidal agent falls as the heart rate and blood pressure climb. */
function eventTick() {
  if (!V.power) return;
  if (V.ambient) { ['ppeak', 'pplat', 'vte', 'vti', 'mv', 'ftot', 'pmean', 'autopeep'].forEach(k => { if (M[k] !== null && M[k] !== undefined) M[k] = 0; }); }
  else if (P.disc && !V.standby) {
    if (M.vte !== null) M.vte = 0;
    if (M.mv !== null) M.mv = 0;
    if (M.vti !== null) M.vti = Math.min(M.vti, Math.max(100, (V.set.vt || 500) * 1.2));
  }
  const aw = evOn('aware');
  if (aw && !G.awareWas && !V.standby) { const low = Math.max(0.2, Math.round(MAC40[agentKey()] * 2) / 10); if (V.vap > low) { V.vap = low; renderAll(); } }
  G.awareWas = aw;
}
function etco2kPa() {
  if (!V.power || V.standby || V.ambient || V.selftest > 0 || LIVE.etco2 === null || G.ySealed || P.disc) return null;
  return LIVE.etco2;
}
/* xMAC: the agents and N2O added together as multiples of their age-corrected MAC ([IFU1] p. 103) */
function xMAC() {
  const age = patientAge();
  return AG_KEYS.reduce((s, a) => s + G.ag[a].et / macAge(MAC40[a], age), 0) + G.etn2o / macAge(MAC40.n2o, age);
}
function inspMAC() {
  const age = patientAge();
  return AG_KEYS.reduce((s, a) => s + G.ag[a].fi / macAge(MAC40[a], age), 0) + G.fin2o / macAge(MAC40.n2o, age);
}
/* the agents the gas module can see (more than 0.04%), the fitted vaporiser's first */
function agentsSeen() {
  const f = agentKey();
  return AG_KEYS.filter(a => a === f ? (G.ag[a].fi > 0.04 || G.ag[a].et > 0.04) : (G.ag[a].fi > 0.1 || G.ag[a].et > 0.1)).sort((a, b) => (b === f) - (a === f));
}
/* The Econometer and the low-flow wizard ([IFU1] pp. 104-107). The IFU gives the bar graphs, the ranges and what
   they mean: Econometer Surplus (yellow) / Efficient (green) / Deficit (red), from how well the breathing bag is
   filled; low-flow wizard Required FG flow against Total flow, judged Too high (yellow) / Efficient (green) /
   Too low (red) / Refill bag (red). The thresholds are not given: here the required flow is the patient's uptake
   plus any leak, a flow more than 1 L/min above it counts as surplus, and a bag under 0.6 L as a deficit. */
function lowFlow() {
  const fg = G.fg || freshGas(), req = Math.max(0, G.reqFg || 0), total = fg.total;
  const ev = G.bag < 0.3 ? 'Refill bag' : total < req + 0.02 ? 'Too low' : total > req + 1 ? 'Too high' : 'Efficient';
  const eco = G.bag < 0.6 || total < req + 0.02 ? 'Deficit' : total > req + 1 ? 'Surplus' : 'Efficient';
  return {req, total, ev, eco, pos:eco === 'Deficit' ? 12 : clamp(33 + (total - req) / 1 * 33, 36, 96)};
}
/* Cdyn, R and TC, shown with the loops ([IFU1] p. 110). Cdyn is VT / (Pplat - PEEP) of the last machine or bag
   breath; R is the simulated airway's resistance; TC is R x Cdyn. Not measured on a spontaneous breath. */
function loopParams() {
  const none = {c:null, r:null, tc:null};
  if (!V.power || V.standby || M.vte === null || M.pplat === null || M.peep === null || (B.br && B.br.kind === 'spont')) return none;
  const dp = M.pplat - M.peep;
  if (!(dp > 1) || !(M.vte > 0)) return none;
  const c = M.vte / dp, r = P && P.pr && Number.isFinite(P.pr.R) ? P.pr.R : null;
  return {c, r, tc:r === null ? null : r * c / 1000};
}

