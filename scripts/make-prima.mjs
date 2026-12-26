// Builds vent/prima.html, the fifth anaesthetic machine (model key 'prima'), from vent/a350.html.
//
// It is the same simulator underneath as the first machine (the breath engine, the gas and uptake model, the
// mechanical vaporiser, the bag, the APL valve, the windows and the alarms), with a fifth machine laid over it
// (scripts/prima/): a trolley machine with mechanical flowmeters (oxygen, air and nitrous oxide, each with its
// own control and a linkage that keeps at least 30% oxygen with nitrous oxide), pressure gauges, a bellows that
// rises and falls, and a separate ventilator with a small black touch screen, a column of mode tabs, a row of
// setting tabs and a navigator wheel. It has no gas monitor of its own: CO2 and agent are read on the patient
// monitor, as on the real thing.
// Sources: the user manuals of the machine and of its ventilator (read as text) and two published photographs.
// What they do not give is the simulator's own and is marked so in scripts/prima/. No manufacturer's or
// product name may show on the page.
//
//   node scripts/make-prima.mjs           write vent/prima.html
//   node scripts/make-prima.mjs --check   fail if vent/prima.html is out of date
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'vent', 'a350.html'), OUT = path.join(ROOT, 'vent', 'prima.html');
const read = f => fs.readFileSync(path.join(ROOT, 'scripts', 'prima', f), 'utf8');
const fail = m => { console.error('[make-prima] FAILED: ' + m); process.exit(1); };
let html = fs.readFileSync(SRC, 'utf8');
function sub(a, b) {
    const n = html.split(a).length - 1;
    if (n !== 1) fail('expected exactly one "' + a.slice(0, 70) + '" in vent/a350.html, found ' + n);
    html = html.replace(a, () => b);
}

sub("const DEVICE_MODEL = 'a350';", "const DEVICE_MODEL = 'prima';");
sub("embedded:EMBEDDED, model:'a350'", "embedded:EMBEDDED, model:'prima'");
sub("const saveKey = () => 'wmebem_a350_' + fb.code;", "const saveKey = () => 'wmebem_prima_' + fb.code;");
sub('<div class="t1 a350" id="t1">', '<div class="t1 a350 prima" id="t1">');
/* the screen is drawn 1024 x 768 (the first machine's is 1280 x 800), and the upright layout is a little taller */
sub("ss = box.clientWidth / 1280;", "ss = box.clientWidth / 1024;");
sub("const DEV_TALL_W = 1100, DEV_TALL_H = 1330;", "const DEV_TALL_W = 1100, DEV_TALL_H = 1362;");
/* the label of a setting is the same in every mode on this machine */
sub("const labelFor = (key, mode) => key === 'peep' && mode === 'SPONT' ? 'CPAP' : CTRL[key].label;", "const labelFor = (key, mode) => CTRL[key].label;");
/* the on-page "press the knob" button calls whatever pressKnob is now */
sub("$('#kPress').addEventListener('click', pressKnob);", "$('#kPress').addEventListener('click', () => pressKnob());");
/* SIMV is one tab on this ventilator, with or without pressure support */
sub("s.ps > 0 ? n.replace('SIMV', 'SIMV/PS') : n", "s.ps > 0 ? n : n");
/* no CO2 monitor on this ventilator: its apnoea alarm goes by breaths and by the measured expired volume
   (the simulator's rule; the real alarm conditions were not found in the manual text read) */
sub("if (et !== null && et > 0.5) G.lastCO2 = B.now;", "if (et !== null && et > 0.5) G.lastCO2 = B.now; if (M.vte > 50) G.lastVol = B.now;");
sub(" || sinceCO2 >= L.apnoea + 10;", " || B.now - Math.max(G.lastVol || 0, V.caseStart, V.modeSince) >= L.apnoea + 10;");
sub('</style>', read('style.css') + '</style>');
sub('/* ---------- start-up ---------- */', read('screen.js') + '\n/* ---------- start-up ---------- */');

// No manufacturer's or product name may show on this page either.
const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const left = visible.match(/.{0,50}(HAMILTON|Hamilton|Dräger|Drager|Draeger|Atlan|ZOLL|Maquet|MAQUET|Getinge|\bGE\b|Primus|PRIMUS|Perseus|Fabius|Zeus|Vapor 2000|Infinity|Penlon|PENLON|Prima\b|AV-S|Sigma Delta|Nuffield).{0,50}/);
if (left) fail('a brand label is on the page: ' + left[0]);
if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== html) fail('vent/prima.html is out of date: run node scripts/make-prima.mjs');
    console.log('[make-prima] vent/prima.html is up to date');
} else {
    fs.writeFileSync(OUT, html);
    console.log('[make-prima] wrote vent/prima.html ' + html.length + ' bytes');
}
