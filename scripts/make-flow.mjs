// Builds vent/flow.html, the second anaesthetic machine (model key 'flow'), from vent/a350.html.
//
// It is the same simulator underneath (the breath engine, the gas and uptake model, the bag, the APL valve and the
// alarms of scripts/a350/), with another machine's way of working laid over it (scripts/flow/):
//   - the screen of the real machine redrawn: date, patient and gas supply at the top with the mode at the right,
//     measured values (three pages) and the gas panel with its flow bars at the left, the curves with their tabs
//     (Waveforms, Short trends, Loops, VR indicator, Gas pressure, Recruitment) at the right, and one row of
//     pads along the bottom: APL, Gas mix, Fresh gas flow, O2 conc., the agent, PEEP, Resp. rate, Tidal volume or
//     PC above PEEP
//   - membrane buttons in a column right of the screen with the rotary knob under them
//   - a pad is touched, changed (rotary knob, or the − and + that appear) and touched again to confirm, in 20 s
//   - Select ventilation mode and Set Ventilation Mode (I:E, T pause, T insp. rise, Trigg. Pressure), Patient
//     settings (infant and adult, recommended values), Gas settings with two vaporizer slots
//   - automatic gas control (Speed, Target FiO2, Target Et) with its prediction tool
//   - automatic lung recruitment, inspiratory and expiratory hold with the static measurements, the timer
//   - one System checkout with the O2 flush, MAC and MAC brain, the O2 guard and the safety flush
// Sources (the comments in scripts/flow/ say which): the manufacturer's user's manual, version 4.2 (pages 1 to
// 100 only were available), the family's short guide (MX-8935, 2023), its lung recruitment guide and the
// screenshots in its automatic gas control installation report. What they do not give is the simulator's own and
// is marked so in scripts/flow/. No manufacturer's or product name may show on the page.
//
//   node scripts/make-flow.mjs           write vent/flow.html
//   node scripts/make-flow.mjs --check   fail if vent/flow.html is out of date
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'vent', 'a350.html'), OUT = path.join(ROOT, 'vent', 'flow.html');
const read = f => fs.readFileSync(path.join(ROOT, 'scripts', 'flow', f), 'utf8');
const fail = m => { console.error('[make-flow] FAILED: ' + m); process.exit(1); };
let html = fs.readFileSync(SRC, 'utf8');
function sub(a, b) {
    const n = html.split(a).length - 1;
    if (n !== 1) fail('expected exactly one "' + a.slice(0, 70) + '" in vent/a350.html, found ' + n);
    html = html.replace(a, () => b);
}
function subRe(re, b, what) {
    const m = html.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
    if (!m || m.length !== 1) fail('expected exactly one ' + what + ', found ' + (m ? m.length : 0));
    html = html.replace(re, () => b);
}

sub("const DEVICE_MODEL = 'a350';", "const DEVICE_MODEL = 'flow';");
sub("const SIMPLE_BUTTONS = DEVICE_MODEL === 'a350' ? [] : [", "const SIMPLE_BUTTONS = true ? [] : [");
sub("embedded:EMBEDDED, model:'a350'", "embedded:EMBEDDED, model:'flow'");
sub("const saveKey = () => 'wmebem_a350_' + fb.code;", "const saveKey = () => 'wmebem_flow_' + fb.code;");
sub("const EDIT_TIMEOUT_S = 15;", "const EDIT_TIMEOUT_S = 20;");
sub('<div class="t1 a350" id="t1">', '<div class="t1 a350 flow" id="t1">');
/* the mode names of this machine, and no "/PS" added to them */
subRe(/const MODE_NAME = \{[^\n]*\};/, "const MODE_NAME = {MAN:'Manual', APVcmv:'PRVC', APVsimv:'SIMV (PRVC) + PS', SCMV:'Volume Control', SIMV:'SIMV (VC) + PS', 'PCV+':'Pressure Control', 'PSIMV+':'SIMV (PC) + PS', SPONT:'Pressure Support'};", 'MODE_NAME');
subRe(/const mName = \(m, src\) => \{[^\n]*\};/, "const mName = m => MODE_NAME[m] || m;", 'mName');
sub("const labelFor = (key, mode) => key === 'peep' && mode === 'SPONT' ? 'CPAP' : CTRL[key].label;",
    "const labelFor = (key, mode) => key === 'rate' && ['SIMV', 'PSIMV+', 'APVsimv'].includes(mode) ? 'SIMV rate' : key === 'agent' ? AGENTS[agentKey()].name : key === 'tet' ? 'Target Et' + AGENTS[agentKey()].short.toUpperCase() : CTRL[key].label;");
sub("box.clientWidth / 1280", "box.clientWidth / 1024");
/* the direct-access pads of each mode: PEEP, rate, then the volume or the pressure (the manual's order), and the
   additional settings behind "Additional settings" */
subRe(/const MODE_CTRLS = \{[\s\S]*?\n\};/, `const MODE_CTRLS = {
  'MAN':    {basic:[], more:[]},
  'APVcmv': {basic:['peep','rate','vt','ti'], more:['pramp']},
  'APVsimv':{basic:['peep','rate','vt','ti','ps'], more:['pramp','trig','ets']},
  'SCMV':   {basic:['peep','rate','vt','ti'], more:['pause','pramp']},
  'SIMV':   {basic:['peep','rate','vt','ti','ps'], more:['pause','pramp','trig','ets']},
  'PCV+':   {basic:['peep','rate','pcab','ti'], more:['pramp']},
  'PSIMV+': {basic:['peep','rate','pcab','ti','ps'], more:['pramp','trig','ets']},
  'SPONT':  {basic:['peep','ps','trig','ets'], more:['rrmin','pcab','pramp']}
};`, 'MODE_CTRLS');
sub('</style>', read('style.css') + '</style>');
sub('/* ---------- start-up ---------- */', read('overlay.js') + '\n' + read('screen.js') + '\n' + read('draw.js') + '\n/* ---------- start-up ---------- */');
sub("window.__vent = {V, G,", "window.__vent = {V, G, setManAuto, flowKey, flowAct, AG, RM, ST, FS, scoPassed, alarmName:id => ALARMS[id].t, alarmPri:id => ALARMS[id].p, ctrlDef:k => ctrlDef(k),");

// No manufacturer's or product name may show on this page either.
const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const left = visible.match(/.{0,50}(HAMILTON|Hamilton|Dräger|Drager|Draeger|Atlan|ZOLL|Maquet|MAQUET|Getinge|GETINGE|FLOW-i|Flow-i|Flow-c|Flow-e|Servo|SERVO).{0,50}/);
if (left) fail('a brand label is on the page: ' + left[0]);
if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== html) fail('vent/flow.html is out of date: run node scripts/make-flow.mjs');
    console.log('[make-flow] vent/flow.html is up to date');
} else {
    fs.writeFileSync(OUT, html);
    console.log('[make-flow] wrote vent/flow.html ' + html.length + ' bytes');
}
