// Builds vent/oxylog.html, the second transport ventilator (model key 'oxylog'), from vent/c6.html.
//
// It is the same simulator underneath (the breath engine with its volume- and pressure-controlled breaths, the
// patient, the alarms, the link to the session and the facilitator's remote control), with another machine's
// front panel laid over it (scripts/oxylog/): a small one-colour screen, a key for each mode, one rotary knob
// and four control knobs for tidal volume, rate, maximum airway pressure and oxygen.
// Sources: the manufacturer's instructions for use and product information for the emergency and transport
// ventilator it is styled on (modes, setting ranges, start-up values, keys and what the screen holds). What
// they do not give is the simulator's own; scripts/oxylog/screen.js lists it. No manufacturer's or product
// name may show on the page.
//
//   node scripts/make-oxylog.mjs           write vent/oxylog.html
//   node scripts/make-oxylog.mjs --check   fail if vent/oxylog.html is out of date
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'vent', 'c6.html'), OUT = path.join(ROOT, 'vent', 'oxylog.html');
const read = f => fs.readFileSync(path.join(ROOT, 'scripts', 'oxylog', f), 'utf8');
const fail = m => { console.error('[make-oxylog] FAILED: ' + m); process.exit(1); };
let html = fs.readFileSync(SRC, 'utf8');
function sub(a, b, count = 1) {
    const n = html.split(a).length - 1;
    if (n !== count) fail('expected ' + count + ' of "' + a.slice(0, 70) + '" in vent/c6.html, found ' + n);
    html = html.split(a).join(b);
}
function subRe(re, b, what) {
    const m = html.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
    if (!m || m.length !== 1) fail('expected exactly one ' + what + ', found ' + (m ? m.length : 0));
    html = html.replace(re, () => b);
}

/* ---------- which machine this is ---------- */
sub('<title>EM Evidence — ICU Ventilator Simulator</title>', '<title>EM Evidence — Transport Ventilator 2 Simulator</title>');
sub('<span class="title">ICU ventilator</span>', '<span class="title">Transport ventilator 2</span>');
sub("const DEVICE_MODEL = 'c6';", "const DEVICE_MODEL = 'oxylog';");
sub("embedded:EMBEDDED, model:'c6'", "embedded:EMBEDDED, model:'oxylog'");
sub("const saveKey = () => 'wmebem_c6_' + fb.code;", "const saveKey = () => 'wmebem_oxylog_' + fb.code;");
sub("const SIMPLE_BUTTONS = DEVICE_MODEL === 'a350' ? [] : [", "const SIMPLE_BUTTONS = true ? [] : [");
sub('const DEV_W = 1360, DEV_H = 1000;', 'const DEV_W = 1160, DEV_H = 736;');
sub('<div class="t1-name">ICU VENTILATOR<small>EMEVIDENCE · TRAINING SIMULATOR</small></div>', '');
sub("'ICU VENTILATOR<small>Self-test in progress…</small>'", "''");

/* ---------- the housing and the screen ---------- */
sub('<div class="t1 c6" id="t1">', '<div class="t1 c6 ox" id="t1">\n' + read('markup.html'));
sub('<div class="screen" id="screen">', '<div class="oxs" id="oxs" aria-label="Ventilator screen"></div>\n              <div class="screen" id="screen">');
sub('</style>', read('style.css') + '</style>');

/* ---------- settings: the ranges of this machine (instructions for use; the steps are the simulator's) ---------- */
subRe(/  peep:  \{[^\n]*\},/, "  peep:  {label:'PEEP', unit:'mbar', min:0, max:20, step:1},", 'PEEP control');
subRe(/  ps:    \{[^\n]*\},/, "  ps:    {label:'ΔPsupp', unit:'mbar', min:0, max:35, step:1},", 'pressure support control');
subRe(/  pcontrol:\{[^\n]*\},/, "  pcontrol:{label:'Pinsp above PEEP', unit:'mbar', min:3, max:55, step:1},", 'inspiratory pressure control');
subRe(/  vt:    \{[^\n]*\},/, "  vt:    {label:'VT', unit:'mL', min:50, max:2000, step:v => v >= 100 ? 10 : 5},", 'tidal volume control');
subRe(/  o2:    \{[^\n]*\},/, "  o2:    {label:'FiO2', unit:'%', min:40, max:100, step:1},", 'oxygen control');
subRe(/  rate:  \{[^\n]*\},/, "  rate:  {label:'RR', unit:'/min', min:2, max:60, step:1},", 'rate control');
subRe(/  ti:    \{[^\n]*\},/, "  ti:    {label:'Ti', unit:'s', min:0.2, max:10, step:0.1, dp:1},", 'inspiratory time control');
subRe(/  trig:  \{[^\n]*\},/, "  trig:  {label:'Trigger', unit:'L/min', min:1, max:15, step:1},", 'trigger control');
/* the pressure rise is flat, medium or steep; the times behind the three are the simulator's */
subRe(/  pramp: \{[^\n]*\},/, "  pramp: {label:'Slope', unit:'', min:50, max:200, step:50, list:[200, 100, 50]},", 'slope control');
subRe(/  pause: \{[^\n]*\}/, "  pause: {label:'Tplat', unit:'%', min:0, max:50, step:5}", 'plateau control');
subRe(/function ctrlDef\(key, mk\) \{[\s\S]*?\n\}/, `function ctrlDef(key, mk) {
  const d = CTRL[key];
  if (key === 'rate') return {...d, min:mk === 'SCMV' ? 5 : 2};   /* mandatory volume control: 5 to 60 a minute */
  if (key === 'trig' && mk === 'SCMV') return {...d, off0:true};  /* trigger off is mandatory ventilation, on is assist-control */
  return d;
}`, 'ctrlDef');
subRe(/  phigh: \{[^\n]*\},/, "  phigh: {label:'Paw', unit:'mbar', min:20, max:60, step:1},", 'pressure limit');
subRe(/  mvhigh:\{[^\n]*\},/, "  mvhigh:{label:'MVe', unit:'L/min', min:2, max:41, step:mvStep, dp:1},", 'MV high limit');
subRe(/  mvlow: \{[^\n]*\},/, "  mvlow: {label:'MVe', unit:'L/min', min:0.5, max:40, step:mvStep, dp:1},", 'MV low limit');
subRe(/  fhigh: \{[^\n]*\},/, "  fhigh: {label:'RR', unit:'/min', min:10, max:100, step:1},", 'rate limit');
subRe(/const MODE_CTRLS = \{[\s\S]*?\n\};/, `const MODE_CTRLS = {
  'SCMV':   {basic:['vt','rate','ie','pause','peep','o2'], more:['trig'], main:[]},
  'SIMV':   {basic:['vt','rate','ti','pause','ps','peep','o2'], more:['trig','pramp'], main:[]},
  'PSIMV+': {basic:['pcontrol','rate','ti','ps','peep','o2'], more:['trig','pramp'], main:[]},
  'SPONT':  {basic:['ps','peep','o2'], more:['trig','pramp'], main:[]},
  'NIV':    {basic:['ps','peep','o2'], more:['trig','pramp'], main:[]},
  'CPR':    {basic:['vt','rate','ie','peep','o2'], more:[], main:[]}
};`, 'MODE_CTRLS');
sub("const MODE_NAME = {SCMV:'(S)CMV'};", 'const MODE_NAME = {};');
sub("const modeLabel = () => V.cpr ? 'CPR/' + mName(V.mode) : mName(V.mode);", 'const modeLabel = () => oxModeLabel();');
/* start-up values (instructions for use): PEEP 5, I:E 1:1.5, Ti 2.0 s, no plateau, no pressure support, Pinsp 20,
   trigger 3 l/min, apnoea ventilation off, MVe limits 40 and 0.5, RR limit 100. The four knobs stand wherever
   they were left on the real machine: VT 500, RR 12, Pmax 40 and oxygen 60% are the simulator's. */
subRe(/const DEFAULT_SET = \{[^\n]*\n[^\n]*\};/, "const DEFAULT_SET = {peep:5, ps:0, pinsp:15, pcontrol:15, vt:500, o2:60, rate:12, ti:2.0, ie:1/1.5, phi:20, thigh:1.0, aphi:20, plo:5, athigh:5.4, tlow:0.6,\n  minvol:100, hflow:15, plim:40, trig:3, ets:25, pramp:100, timax:1.5, height:174, pause:0};", 'DEFAULT_SET');
subRe(/const DEFAULT_LIM = \{[^\n]*\};/, 'const DEFAULT_LIM = {phigh:40, plow:5, mvhigh:40, mvlow:0.5, fhigh:100, flow:0, vthigh:99999, vtlow:0, apnoea:15};', 'DEFAULT_LIM');
sub('const O2_ENRICH_S = 120;', 'const O2_ENRICH_S = 180;');
sub("mode:'NIV-ST', set:{...DEFAULT_SET}", "mode:'SPONT', set:{...DEFAULT_SET}", 2);
sub('backupOn:true,', 'backupOn:false,', 2);
/* the tidal volume is where its knob stands: a change of mode does not move it */
subRe(/  if \(!cpr && \(APV\.includes\(mode\) \|\| isVC\(mode\)\)[^\n]*\n/, '', 'tidal volume reset on a mode change');
sub("if (P.pr.sedated) { V.mode = 'APVcmv';", "if (P.pr.sedated) { V.mode = 'SCMV'; V.set.trig = 0;");

/* ---------- the maximum airway pressure knob is the pressure limit itself (no 10 below the alarm) ---------- */
{
    const n = html.split('phigh - 10').length - 1;
    if (n < 8) fail('expected at least 8 of "phigh - 10", found ' + n);
    html = html.split('phigh - 10').join('phigh');
}
sub('V.lim.phigh = clamp(V.set.plim + 10, 15, 110);', 'V.lim.phigh = clamp(V.set.plim, 20, 60);');
sub('V.set.plim = val - 10; }', 'V.set.plim = val; }');
sub("if (key === 'plim') { V.lim.phigh = clamp(val + 10, 15, 110);", "if (key === 'plim') { V.lim.phigh = clamp(val, 20, 60);");
/* airway pressure low: mandatory breaths that add less than 5 mbar for three breaths running (the instructions
   give 5 mbar for more than 20 seconds) */
sub("if (M.ppeak < V.lim.plow) raise('plow'); else clear('plow');",
    "if (mandTiming() && br.kind !== 'spont' && M.ppeak - br.peepM < 5) B.plowN = (B.plowN || 0) + 1; else B.plowN = 0;\n  if (B.plowN >= 3) raise('plow'); else clear('plow');");

/* ---------- alarm wording (the simulator's, in the style of this machine) ---------- */
const ALARM_TEXT = { phigh: ['High pressure', 'Paw high'], plow: ['Low pressure', 'Paw low'], plimit: ['Pressure limitation', 'Pressure limited at Pmax'],
    chkplim: ['Check Plimit', 'Pinsp above Pmax'], plimchg: ['Pressure limit has changed', 'Pmax changed'], mvlow: ['Low minute volume', 'MVe low'],
    mvhigh: ['High minute volume', 'MVe high'], fhigh: ['High frequency', 'RR high'], o2fail: ['Oxygen supply failed', 'O2 supply pressure low'],
    lowo2: ['Low oxygen', 'FiO2 low'], higho2: ['High oxygen', 'FiO2 high'], mains: ['Loss of external power', 'Internal battery in use'],
    discpat: ['Disconnection on patient side', 'Disconnection?'] };
for (const [id, [from, to]] of Object.entries(ALARM_TEXT)) subRe(new RegExp('  ' + id + ':\\s*\\{t:\'' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\''), '  ' + id + ":{t:'" + to + "'", 'alarm ' + id);

/* ---------- the front panel takes over the knob, the drawing and the screen ---------- */
sub('function turn(dir) {', 'function turn(dir) { return oxTurn(dir);');
sub('function pressKnob() {', 'function pressKnob() { return oxPress();');
sub('function drawWaves() {', 'function drawWaves() { return oxDraw();');
sub('function renderAll() {', 'function renderAll() { oxRender();');
sub('acc250 = 0; evalAlarms(); powerTick(0.25);', 'acc250 = 0; evalAlarms(); powerTick(0.25); oxTick();');
sub('function scrToast(msg) {', 'function scrToast(msg) { if (typeof oxMsg === \'function\') { oxMsg(msg); return; }');
sub('  if (d.list) return ieStr(v);', "  if (key === 'pramp') return oxSlope(v);\n  if (d.list) return ieStr(v);");
/* no volume, low-rate or low-pressure limits to set on this machine, and no screen lock */
sub("Object.keys(ALIM).filter(k => typeof V.lim[k] === 'number')", "Object.keys(ALIM).filter(k => typeof V.lim[k] === 'number' && !['plow', 'flow', 'vthigh', 'vtlow'].includes(k))");
sub('Object.keys(ALIM).filter(k => V.lim[k] !== undefined)', "Object.keys(ALIM).filter(k => V.lim[k] !== undefined && !['plow', 'flow', 'vthigh', 'vtlow'].includes(k))");
subRe(/      case 'lock': [^\n]*\n/, "      case 'lock': break;\n", 'lock command');
sub('window.__vent = {V,', 'window.__vent = {V, OX, oxTurn, oxPress, oxDialSet, oxDialStep, oxItems, oxModeLabel, oxCur,');

/* the front panel's own code goes in last, so that the replacements above cannot touch it */
sub('/* ---------- start-up ---------- */', read('screen.js') + '\n/* ---------- start-up ---------- */');

// No manufacturer's or product name may show on this page.
const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const left = visible.match(/.{0,50}(HAMILTON|Hamilton|Dräger|Drager|Draeger|DRÄGER|Atlan|ZOLL|Oxylog|OXYLOG|Evita).{0,50}/);
if (left) fail('a brand label is on the page: ' + left[0]);
if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== html) fail('vent/oxylog.html is out of date: run node scripts/make-oxylog.mjs');
    console.log('[make-oxylog] vent/oxylog.html is up to date');
} else {
    fs.writeFileSync(OUT, html);
    console.log('[make-oxylog] wrote vent/oxylog.html (' + html.length + ' bytes)');
}
