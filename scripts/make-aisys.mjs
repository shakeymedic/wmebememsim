// Builds vent/aisys.html, the third anaesthetic machine (model key 'aisys'), from vent/flow.html.
//
// It is the same simulator underneath as the second machine (the breath engine, the gas and uptake model, the
// electronic vaporiser, the bag, the APL valve, the windows and the alarms), with a third machine's screen and
// keys laid over it (scripts/aisys/):
//   - a black screen with the airway pressure gauge, the total flow tube and the agent bar at the left, three
//     curves in the middle with the mode named on the first, the numbers in boxes at their right (Paw, Flow, CO2)
//     and along the bottom (Resp, Agent, Gases), and a small pressure-volume loop
//   - a column of keys down the right edge of the screen: Audio Pause, Alarm Setup, Auto Limits, System Setup,
//     Next Page, Trends, Spirometry, Procedures, the timer and Start Case / End Case
//   - quick keys along the bottom in two groups: Fresh Gas (O2 %, Total Flow, the agent, Gas Setup) and Ventilator
//     (Mode, the main settings of the mode, More Settings)
//   - four keys and one large rotary control under the screen
// Sources: the manufacturer's user's reference manual (controls, menus, modes and ranges) and a published
// photograph of the screen (the arrangement and the colours). What they do not give is the simulator's own and
// is marked so in scripts/aisys/. No manufacturer's or product name may show on the page.
//
//   node scripts/make-aisys.mjs           write vent/aisys.html
//   node scripts/make-aisys.mjs --check   fail if vent/aisys.html is out of date
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'vent', 'flow.html'), OUT = path.join(ROOT, 'vent', 'aisys.html');
const read = f => fs.readFileSync(path.join(ROOT, 'scripts', 'aisys', f), 'utf8');
const fail = m => { console.error('[make-aisys] FAILED: ' + m); process.exit(1); };
let html = fs.readFileSync(SRC, 'utf8');
function sub(a, b) {
    const n = html.split(a).length - 1;
    if (n !== 1) fail('expected exactly one "' + a.slice(0, 70) + '" in vent/flow.html, found ' + n);
    html = html.replace(a, () => b);
}

sub("const DEVICE_MODEL = 'flow';", "const DEVICE_MODEL = 'aisys';");
sub("embedded:EMBEDDED, model:'flow'", "embedded:EMBEDDED, model:'aisys'");
sub("const saveKey = () => 'wmebem_flow_' + fb.code;", "const saveKey = () => 'wmebem_aisys_' + fb.code;");
sub('<div class="t1 a350 flow" id="t1">', '<div class="t1 a350 flow aisys" id="t1">');
/* this machine's names for the modes (the manual's list of ventilation modes) */
sub("const MODE_NAME = {MAN:'Manual', APVcmv:'PRVC', APVsimv:'SIMV (PRVC) + PS', SCMV:'Volume Control', SIMV:'SIMV (VC) + PS', 'PCV+':'Pressure Control', 'PSIMV+':'SIMV (PC) + PS', SPONT:'Pressure Support'};",
    "const MODE_NAME = {MAN:'Bag', APVcmv:'PCV-VG', APVsimv:'SIMV PCV-VG', SCMV:'VCV', SIMV:'SIMV VCV', 'PCV+':'PCV', 'PSIMV+':'SIMV PCV', SPONT:'PSVPro'};");
sub("const labelFor = (key, mode) => key === 'rate' && ['SIMV', 'PSIMV+', 'APVsimv'].includes(mode) ? 'SIMV rate' : key === 'agent' ? AGENTS[agentKey()].name : key === 'tet' ? 'Target Et' + AGENTS[agentKey()].short.toUpperCase() : CTRL[key].label;",
    "const labelFor = (key, mode) => key === 'agent' ? AGENTS[agentKey()].short : key === 'tet' ? 'Target Et' + AGENTS[agentKey()].short.toUpperCase() : CTRL[key].label;");
sub('</style>', read('style.css') + '</style>');
sub('/* ---------- start-up ---------- */', read('screen.js') + '\n/* ---------- start-up ---------- */');

// No manufacturer's or product name may show on this page either.
const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const left = visible.match(/.{0,50}(HAMILTON|Hamilton|Dräger|Drager|Draeger|Atlan|ZOLL|Maquet|MAQUET|Getinge|GETINGE|FLOW-i|Flow-i|Flow-c|Flow-e|Servo|SERVO|\bGE\b|Aisys|AISYS|Datex|Ohmeda|Carestation|Avance|ComWheel|Aladin).{0,50}/);
if (left) fail('a brand label is on the page: ' + left[0]);
if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== html) fail('vent/aisys.html is out of date: run node scripts/make-aisys.mjs');
    console.log('[make-aisys] vent/aisys.html is up to date');
} else {
    fs.writeFileSync(OUT, html);
    console.log('[make-aisys] wrote vent/aisys.html ' + html.length + ' bytes');
}
