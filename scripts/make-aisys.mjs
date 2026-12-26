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
/* the windows this machine shares with the second one, in this machine's words */
sub("const MODE_LONG = {'PCV+':'Pressure Control (PC)', SCMV:'Volume Control (VC)', APVcmv:'Pressure Regulated Volume Control (PRVC)', SPONT:'Pressure Support (PS)',\n  'PSIMV+':'SIMV (PC) + Pressure Support (PS)', SIMV:'SIMV (VC) + Pressure Support (PS)', MAN:'Manual'};",
    "const MODE_LONG = {'PCV+':'PCV: Pressure Control', SCMV:'VCV: Volume Control', APVcmv:'PCV-VG: Pressure Control Volume Guarantee', SPONT:'PSVPro: Pressure Support with Backup',\n  'PSIMV+':'SIMV PCV: Synchronized Pressure Control', SIMV:'SIMV VCV: Synchronized Volume Control', MAN:'Bag'};");
sub("${ICON.hand} MAN</div>${radio(V.mode === 'MAN', 'pick:MAN', 'Manual')}", "Bag</div>${radio(V.mode === 'MAN', 'pick:MAN', 'Bag')}");
sub("${ICON.wave} AUTO</div>", "Vent</div>");
sub("logEvent('MAN/AUTO switch: ' + (man ? 'MAN' : 'AUTO'), 'info');", "logEvent('Bag / Vent switch: ' + (man ? 'Bag' : 'Vent'), 'info');");
sub("'The MAN/AUTO switch is at MAN: Accept presets this mode for when the switch goes to AUTO.'", "'The Bag / Vent switch is at Bag: Accept presets this mode for when the switch goes to Vent.'");
sub("<div class=\"wtitle\">Select ventilation mode</div>", "<div class=\"wtitle\">Ventilation Mode</div>");
html = html.split('MAN/AUTO switch').join('Bag / Vent switch').split('Start case').join('Start Case').split('End case').join('End Case');
/* this machine's own gas rules (23 Dec 2026 review; the manual's flow specifications and Gas Setup pages): oxygen is
   21%, or 25 to 100% (25% is the least with nitrous oxide); the balance gas is chosen in Gas Setup */
sub("if (key === 'o2') return {...d, min:s.carrier === 1 ? 28 : 21};", "if (key === 'o2') return {...d, min:s.carrier === 1 ? 25 : 21};");
sub("if (s.carrier === 1 && s.o2 < 28) s.o2 = 28;", "if (s.carrier === 1 && s.o2 < 25) s.o2 = 25;");
sub("With O2/N2O it cannot be set below 28%.", "With nitrous oxide as the balance gas it cannot be set below 25%.");
sub("case 'gas': FS.gas = {agc:!!V.agc, agent:agentKey()};", "case 'gas': FS.gas = {agc:!!V.agc, agent:agentKey(), bal:V.set.carrier === 1 ? 1 : 0};");
sub("const g = FS.gas, ch = g.agc !== !!V.agc || g.agent !== agentKey();", "const g = FS.gas, ch = g.agc !== !!V.agc || g.agent !== agentKey() || g.bal !== (V.set.carrier === 1 ? 1 : 0);");
{
    const a = html.indexOf('<fieldset class="fbox"><legend>Select gas delivery</legend>'), b = html.indexOf('</p></fieldset>', a);
    if (a < 0 || b < 0) fail('the gas delivery box of the gas window was not found in vent/flow.html');
    html = html.slice(0, a) + '<fieldset class="fbox"><legend>Balance gas</legend>${radio(g.bal !== 1, \'gbal:0\', \'Air\', `data-tip="Oxygen with air as the balance gas."`)}${radio(g.bal === 1, \'gbal:1\', \'N<sub>2</sub>O\', `data-tip="Oxygen with nitrous oxide as the balance gas. The oxygen cannot then be set below 25%."`)}'
        + '<p class="wnote">The gas that makes up the rest of the fresh gas with the oxygen. Set the O2 %, the total flow and the agent with the quick keys.' + html.slice(b);
}
sub("if (g.agc !== !!V.agc && !setAgc(g.agc)) break;", "if (g.bal !== (V.set.carrier === 1 ? 1 : 0)) { V.set.carrier = g.bal; flowDerive(V.set); logEvent('Setting changed: Balance gas ' + (g.bal === 1 ? 'N2O' : 'Air'), 'info'); }");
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
