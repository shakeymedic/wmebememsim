// Builds vent/primus.html, the fourth anaesthetic machine (model key 'primus'), from vent/a350.html.
//
// It is the same simulator underneath as the first machine (the breath engine, the gas and uptake model, the
// mechanical vaporiser, the bag, the APL valve, the windows and the alarms), with a fourth machine's screen and
// keys laid over it (scripts/primus/):
//   - a pale screen with black filled curves (CO2, flow, airway pressure), the gas table and the virtual flow
//     tubes at the left, the numbers at the right of the curves, and the bag / ventilator symbols, the pressure
//     bar, the volumeter and the supply pressures underneath
//   - a column of menu labels down the right edge of the screen and a row of setting labels along the bottom,
//     each with a grey key beside or under it: nothing is set by touching the glass on the real machine, so here
//     the label and its key do the same thing
//   - keys for the carrier gas and the ventilation modes under those, and one rotary knob: press a key, turn
//     the knob, press the knob to confirm
// Source: a published photograph of the machine in use (the arrangement, the wording and the colours). What it
// does not give (ranges, start values, the windows, what the unlabelled keys do) is the simulator's own and is
// marked so in scripts/primus/. No manufacturer's or product name may show on the page.
//
//   node scripts/make-primus.mjs           write vent/primus.html
//   node scripts/make-primus.mjs --check   fail if vent/primus.html is out of date
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'vent', 'a350.html'), OUT = path.join(ROOT, 'vent', 'primus.html');
const read = f => fs.readFileSync(path.join(ROOT, 'scripts', 'primus', f), 'utf8');
const fail = m => { console.error('[make-primus] FAILED: ' + m); process.exit(1); };
let html = fs.readFileSync(SRC, 'utf8');
function sub(a, b) {
    const n = html.split(a).length - 1;
    if (n !== 1) fail('expected exactly one "' + a.slice(0, 70) + '" in vent/a350.html, found ' + n);
    html = html.replace(a, () => b);
}

sub("const DEVICE_MODEL = 'a350';", "const DEVICE_MODEL = 'primus';");
sub("embedded:EMBEDDED, model:'a350'", "embedded:EMBEDDED, model:'primus'");
sub("const saveKey = () => 'wmebem_a350_' + fb.code;", "const saveKey = () => 'wmebem_primus_' + fb.code;");
sub('<div class="t1 a350" id="t1">', '<div class="t1 a350 primus" id="t1">');
/* the screen is drawn 1024 x 820 (the first machine's is 1280 x 800), and the upright layout is a little taller */
sub("ss = box.clientWidth / 1280;", "ss = box.clientWidth / 1024;");
sub("const DEV_TALL_W = 1100, DEV_TALL_H = 1330;", "const DEV_TALL_W = 1100, DEV_TALL_H = 1350;");
/* the label of a setting is the same in every mode on this machine */
sub("const labelFor = (key, mode) => key === 'peep' && mode === 'SPONT' ? 'CPAP' : CTRL[key].label;", "const labelFor = (key, mode) => CTRL[key].label;");
/* the on-page "press the knob" button calls whatever pressKnob is now */
sub("$('#kPress').addEventListener('click', pressKnob);", "$('#kPress').addEventListener('click', () => pressKnob());");
/* this machine shows its pressures in hPa (1 hPa is about 1 cmH2O; the engine's numbers are unchanged) */
html = html.split('cmH2O').join('hPa');
sub('</style>', read('style.css') + '</style>');
sub('/* ---------- start-up ---------- */', read('screen.js') + '\n/* ---------- start-up ---------- */');

// No manufacturer's or product name may show on this page either.
const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const left = visible.match(/.{0,50}(HAMILTON|Hamilton|Dräger|Drager|Draeger|Atlan|ZOLL|Maquet|MAQUET|Getinge|\bGE\b|Primus|PRIMUS|Perseus|Fabius|Zeus|Vapor 2000|Infinity).{0,50}/);
if (left) fail('a brand label is on the page: ' + left[0]);
if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== html) fail('vent/primus.html is out of date: run node scripts/make-primus.mjs');
    console.log('[make-primus] vent/primus.html is up to date');
} else {
    fs.writeFileSync(OUT, html);
    console.log('[make-primus] wrote vent/primus.html ' + html.length + ' bytes');
}
