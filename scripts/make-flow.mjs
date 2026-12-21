// Builds vent/flow.html, the second anaesthetic machine (model key 'flow'), from vent/a350.html.
//
// It is the same simulator underneath (the breath engine, the gas and uptake model, the bag, the APL valve and the
// alarms of scripts/a350/), with another machine's way of working laid over it (scripts/flow/):
//   - an electronic vaporiser: the agent concentration is a touch pad on the screen, beside the gas mix, the fresh
//     gas flow and the O2 concentration; the vaporiser is chosen on the screen
//   - a MAN/AUTO switch beside the APL valve; the automatic mode is chosen from a list and accepted
//   - a touch pad is touched, changed (rotary knob, or the − and + that appear) and touched again to confirm,
//     within 20 s
//   - membrane keys beside the screen: Audio pause, Alarm profile, Start case, End case, Trends, Home, Screen
//     layout, Menu
//   - Volume Control, Pressure Control (set above PEEP), PRVC, Pressure Support, SIMV (VC) + PS, SIMV (PC) + PS
//   - one System checkout, the MAC and MAC brain values, and the O2 guard
// Sources: the manufacturer's user's manual, version 4.2 (pages 1 to 100 only were available) and the family's
// short guide (MX-8935, 2023). What they do not give is the simulator's own and is marked so in scripts/flow/.
// No manufacturer's or product name may show on the page.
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
    "const labelFor = (key, mode) => key === 'rate' && ['SIMV', 'PSIMV+', 'APVsimv'].includes(mode) ? 'SIMV rate' : key === 'agent' ? AGENTS[agentKey()].name : CTRL[key].label;");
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
sub('/* ---------- start-up ---------- */', read('overlay.js') + '\n/* ---------- start-up ---------- */');
sub("window.__vent = {V, G,", "window.__vent = {V, G, setManAuto, flowKey,");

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
