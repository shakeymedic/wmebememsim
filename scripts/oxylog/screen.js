/* ======================= the second transport ventilator's front panel (scripts/oxylog/screen.js) =======================
   The page keeps the shared breath engine, alarms, link to the session and remote control. This file is the
   machine's own way of working, from the manufacturer's instructions for use and product information:
     - four control knobs under the screen set the tidal volume, the rate, the maximum airway pressure and the
       oxygen at once, with no confirmation
     - a key for each ventilation mode; the mode is taken up when the rotary knob is pressed
     - every other setting is on the screen: turn the rotary knob to choose it, press, turn, press to confirm.
       The Settings key turns the pages and the Alarms key shows the alarm limits
     - the Curves key changes between the pressure and flow curves, the Values key turns the measured values
     - Alarm silence (2 minutes), Alarm reset, 100% O2 (3 minutes), Insp. hold, Start/Standby
   The simulator's own, because the instructions do not give them or the source was not available: the position
   of the keys on the housing and its colours, what each page of measured values holds, the wording of the
   alarms, the knobs' starting positions, how long a pending mode or an unconfirmed setting waits, the device
   check (a short one-step test here, not the real sequence with a test lung) and the manual breath on Insp. hold
   (the real key can also hold the breath in). No manufacturer's or product name may show on the page. */
const OX = {page:'set', sp:0, cur:-1, edit:null, editT:0, vp:0, curve:'paw', pend:null, sby:0, msg:'', msgT:0, chk:0, logT:{}, cyc:0, sig:{}};
const OX_SLOPES = [[200, 'flat'], [100, 'medium'], [50, 'steep']];
const oxSlope = v => (OX_SLOPES.find(s => s[0] === v) || OX_SLOPES[1])[1];
const OX_TAPN = [0, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];
const OX_NAMES = {peep:'PEEP', trig:'Trigger', ie:'I:E', pause:'Tplat', ps:'\u0394Psupp', ti:'Ti', pramp:'Slope', pabs:'Pinsp', tapn:'Tapn', niv:'NIV', chk:'Device check', mvhigh:'MVe high', mvlow:'MVe low', fhigh:'RR high'};
const OX_UNITS = {peep:'mbar', trig:'L/min', pause:'%', ps:'mbar', ti:'s', pabs:'mbar', mvhigh:'L/min', mvlow:'L/min', fhigh:'/min'};
const oxOn = () => V.power && V.selftest <= 0;
function oxMsg(t, s) { OX.msg = String(t); OX.msgT = s || 4; oxRender(); }
/* the settings shown on the screen in each mode, four to a page */
function oxItems() {
  if (OX.page === 'alarm') return [{k:'mvhigh', lim:true}, {k:'mvlow', lim:true}, {k:'fhigh', lim:true}];
  const m = V.mode;
  const list = m === 'SCMV' ? ['peep', 'trig', 'ie', 'pause']
    : m === 'SIMV' ? ['peep', 'ps', 'ti', 'pause', 'trig', 'pramp']
    : m === 'PSIMV+' ? ['pabs', 'peep', 'ti', 'ps', 'trig', 'pramp']
    : ['peep', 'ps', 'trig', 'pramp', 'tapn', 'niv'];
  if (V.standby) list.push('chk');
  return list.map(k => ({k}));
}
function oxCur(it) {
  if (it.lim) return V.lim[it.k];
  if (it.k === 'pabs') return V.set.peep + V.set.pcontrol;
  if (it.k === 'tapn') return V.backupOn ? V.lim.apnoea : 0;
  if (it.k === 'niv') return V.mode === 'NIV' ? 1 : 0;
  if (it.k === 'chk') return V.tests.leak === 'ok' && V.tests.flow === 'ok' ? 1 : 0;
  return V.set[it.k];
}
function oxShow(it, v) {
  const k = it.k;
  if (k === 'niv') return v ? 'On' : 'Off';
  if (k === 'chk') return OX.chk > 0 ? '...' : v ? 'Passed' : 'Start';
  if (k === 'tapn') return v > 0 ? v + '<small>s</small>' : 'Off';
  if (k === 'pramp') return oxSlope(v);
  if (k === 'ie') return ieStr(v);
  if (k === 'trig' && v <= 0) return 'Off';
  const d = it.lim ? ALIM[k] : CTRL[k === 'pabs' ? 'pcontrol' : k];
  return fmt(v, d.dp || 0) + (OX_UNITS[k] ? '<small>' + OX_UNITS[k] + '</small>' : '');
}
function oxStep(d, v, dir) {
  if (d.list) { const i = d.list.reduce((bi, x, j) => Math.abs(x - v) < Math.abs(d.list[bi] - v) ? j : bi, 0); return d.list[clamp(i + dir, 0, d.list.length - 1)]; }
  if (d.off0 && v <= 0) return dir > 0 ? d.min : 0;
  const st = typeof d.step === 'function' ? d.step(v, dir) : d.step;
  let n = clamp(Math.round((v + dir * st) / st) * st, d.off0 ? 0 : d.min, d.max);
  if (d.off0 && n < d.min) n = 0;
  return +n.toFixed(2);
}
function oxEditTurn(dir) {
  const e = OX.edit, k = e.it.k;
  OX.editT = 15;
  if (k === 'niv') e.val = dir > 0 ? 1 : 0;
  else if (k === 'tapn') e.val = oxStep({list:OX_TAPN}, e.val, dir);
  else if (k === 'pabs') e.val = clamp(e.val + dir, V.set.peep + 3, 55);
  else if (e.it.lim) {
    const n = oxStep(defFor('lim', k), e.val, dir);
    if ((k === 'mvlow' && n >= V.lim.mvhigh) || (k === 'mvhigh' && n <= V.lim.mvlow)) return;
    e.val = n;
  } else {
    const n = oxStep(defFor('ctrl', k), e.val, dir);
    /* a PEEP above 10 has to be released with a press of the rotary knob first */
    if (k === 'peep' && n > 10 && !e.over10) { e.val = 10; e.ask = true; oxMsg('PEEP above 10 mbar? Press the rotary knob', 6); return; }
    e.val = n;
  }
}
function oxApply() {
  const e = OX.edit, k = e.it.k;
  OX.edit = null;
  if (k === 'niv') {
    const to = e.val ? 'NIV' : 'SPONT';
    if (to !== V.mode) { createDraft(to, false); applyDraft(); }
  } else if (k === 'tapn') {
    if ((V.backupOn ? V.lim.apnoea : 0) !== e.val) { V.backupOn = e.val > 0; if (e.val > 0) V.lim.apnoea = e.val; logEvent('Setting changed: Tapn ' + (e.val > 0 ? e.val + ' s' : 'Off'), 'info'); }
  } else if (k === 'pabs') remoteEdit('ctrl', 'pcontrol', e.val - V.set.peep);
  else if (e.it.lim) remoteEdit('lim', k, e.val);
  else {
    const abs = V.set.peep + V.set.pcontrol;
    remoteEdit('ctrl', k, e.val);
    /* the inspiratory pressure of the pressure mode is an absolute pressure: it stays where it was when PEEP moves */
    if (k === 'peep' && V.mode === 'PSIMV+') V.set.pcontrol = clamp(abs - V.set.peep, 3, 55);
  }
  renderAll();
}
function oxTurn(dir) {
  rotateKnob(dir);
  if (!oxOn() || OX.chk > 0) return true;
  if (OX.edit) { oxEditTurn(dir); oxRender(); return true; }
  const n = oxItems().length;
  OX.cur = OX.cur < 0 ? (dir > 0 ? 0 : n - 1) : (OX.cur + dir + n) % n;
  OX.sp = Math.floor(OX.cur / 4);
  oxRender();
  return true;
}
function oxPress() {
  const kn = $('#knob'); kn.classList.add('press'); setTimeout(() => kn.classList.remove('press'), 140);
  if (!oxOn() || OX.chk > 0) return true;
  if (OX.sby > 0) { OX.sby = 0; goStandby(); return true; }
  if (OX.pend) {
    const m = OX.pend.mode; OX.pend = null;
    createDraft(m, false);
    /* volume control starts as mandatory ventilation: the trigger is off until it is set */
    if (m === 'SCMV') D.set.trig = 0;
    applyDraft(); OX.page = 'set'; OX.sp = 0; OX.cur = -1; renderAll();
    return true;
  }
  if (OX.edit) {
    if (OX.edit.ask) { OX.edit.ask = false; OX.edit.over10 = true; OX.editT = 15; oxMsg('PEEP above 10 mbar released: turn to set', 4); return true; }
    oxApply(); return true;
  }
  const items = oxItems();
  if (OX.cur < 0 || OX.cur >= items.length) { oxMsg('Turn the rotary knob to choose a setting'); return true; }
  const it = items[OX.cur];
  if (it.k === 'chk') { OX.chk = 10; logEvent('Device check started', 'info'); oxRender(); return true; }
  OX.edit = {it, val:oxCur(it), over10:it.k === 'peep' && V.set.peep > 10}; OX.editT = 15;
  oxRender();
  return true;
}
/* ---------- the four control knobs: they act at once ---------- */
const OX_DIALS = {
  vt:    {nm:'VT', unit:'mL', min:50, max:2000, log:true, ticks:[50, 100, 200, 500, 1000, 2000], label:'VT'},
  rate:  {nm:'RR', unit:'/min', min:2, max:60, log:true, ticks:[2, 5, 10, 20, 40, 60], label:'RR'},
  phigh: {nm:'Pmax', unit:'mbar', min:20, max:60, ticks:[20, 30, 40, 50, 60], label:'Pmax'},
  o2:    {nm:'FiO2', unit:'%', min:40, max:100, ticks:[40, 60, 80, 100], label:'FiO2'}
};
const oxDialVal = k => k === 'phigh' ? V.lim.phigh : V.set[k];
const oxFrac = (d, v) => d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min);
const oxUnfrac = (d, f) => d.log ? d.min * Math.pow(d.max / d.min, f) : d.min + f * (d.max - d.min);
const oxDialIdle = k => (k === 'vt' && !['SCMV', 'SIMV'].includes(V.mode)) || (k === 'rate' && ['SPONT', 'NIV'].includes(V.mode));
function oxDialSet(k, n) {
  const d = OX_DIALS[k], def = defFor(k === 'phigh' ? 'lim' : 'ctrl', k);
  const st = typeof def.step === 'function' ? def.step(n, 1) : def.step;
  n = clamp(Math.round(n / st) * st, def.min, def.max);
  if (n === oxDialVal(k)) return;
  if (k === 'phigh') { V.lim.phigh = n; V.set.plim = n; }
  else { V.set[k] = n; if (k === 'o2' && V.o2Enrich > 0) { V.o2Enrich = 0; logEvent('100% O2 stopped (oxygen changed)', 'info'); } }
  clearTimeout(OX.logT[k]);
  OX.logT[k] = setTimeout(() => logEvent('Setting changed: ' + d.label + ' ' + oxDialVal(k), 'info'), 1200);
  if (oxOn()) oxMsg(d.nm + ' ' + n + ' ' + d.unit + (oxDialIdle(k) ? ' (not used in this mode)' : ''), 3);
  oxDials();
}
function oxDialStep(k, dir) {
  const def = defFor(k === 'phigh' ? 'lim' : 'ctrl', k), v = oxDialVal(k);
  const st = typeof def.step === 'function' ? def.step(v, dir) : def.step;
  oxDialSet(k, v + dir * st);
}
function oxDials() {
  $$('.ox-dialbox').forEach(box => {
    const k = box.dataset.oxdial, d = OX_DIALS[k], v = oxDialVal(k);
    const a = -135 + 270 * clamp(oxFrac(d, clamp(v, d.min, d.max)), 0, 1);
    box.classList.toggle('idle', oxDialIdle(k));
    const b = box.querySelector('.ox-dial');
    b.querySelector('.ptr').style.transform = 'rotate(' + a.toFixed(1) + 'deg)';
    b.setAttribute('aria-valuenow', v); b.setAttribute('aria-valuetext', v + ' ' + d.unit);
  });
}
function oxBuildDials() {
  $$('.ox-dialbox').forEach(box => {
    const k = box.dataset.oxdial, d = OX_DIALS[k];
    const ticks = d.ticks.map(t => { const a = (-135 + 270 * oxFrac(d, t)) * Math.PI / 180; return `<span style="left:${(Math.sin(a) * 72).toFixed(1)}px;top:${(-Math.cos(a) * 68).toFixed(1)}px">${t}</span>`; }).join('');
    box.innerHTML = `<div class="tk" aria-hidden="true">${ticks}</div><button class="ox-dial" role="slider" aria-label="${d.nm} control knob (${d.unit}). Arrow keys turn it" aria-valuemin="${d.min}" aria-valuemax="${d.max}"><span class="ptr"></span></button><div class="nm" aria-hidden="true">${d.nm}<small>${d.unit}</small></div>`;
    const b = box.querySelector('.ox-dial');
    const ang = e => { const r = b.getBoundingClientRect(); return Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI; };
    let g = null;
    b.addEventListener('pointerdown', e => { g = {last:ang(e), a:-135 + 270 * clamp(oxFrac(d, clamp(oxDialVal(k), d.min, d.max)), 0, 1), moved:0, x:e.clientX}; try { b.setPointerCapture(e.pointerId); } catch (err) {} });
    b.addEventListener('pointermove', e => {
      if (!g) return;
      const now = ang(e); let da = now - g.last; if (da > 180) da -= 360; if (da < -180) da += 360;
      g.last = now; g.moved += Math.abs(da);
      if (g.moved < 6) return;
      g.a = clamp(g.a + da, -135, 135);
      oxDialSet(k, oxUnfrac(d, (g.a + 135) / 270));
    });
    b.addEventListener('pointerup', e => {
      const was = g; g = null;
      if (!was || was.moved >= 6) return;
      const r = b.getBoundingClientRect();
      oxDialStep(k, e.clientX < r.left + r.width / 2 ? -1 : 1);   /* a tap: left half down a step, right half up */
    });
    b.addEventListener('pointercancel', () => { g = null; });
    b.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowRight'].includes(e.key)) { e.preventDefault(); oxDialStep(k, 1); }
      if (['ArrowDown', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); oxDialStep(k, -1); }
    });
    b.addEventListener('wheel', e => { e.preventDefault(); oxDialStep(k, e.deltaY < 0 ? 1 : -1); }, {passive:false});
  });
  oxDials();
}
/* ---------- keys ---------- */
function oxPowerOff() {
  if (!V.power || !V.standby) return;
  V.power = false; win = null; E = null; D = null; active.clear(); OX.edit = null; OX.pend = null; OX.sby = 0; OX.chk = 0;
  logEvent('Ventilator turned off', 'info'); renderAll();
}
function oxWire() {
  const st = $('#oxStart'); let t = null, long = false;
  st.addEventListener('pointerdown', () => { long = false; clearTimeout(t); t = setTimeout(() => { if (V.power && V.standby && V.selftest <= 0) { long = true; oxPowerOff(); } }, 3000); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => st.addEventListener(ev, () => clearTimeout(t)));
  st.addEventListener('click', () => {
    if (long) { long = false; return; }
    if (!V.power) { powerOn(); return; }
    if (V.selftest > 0 || OX.chk > 0) return;
    if (V.standby) { OX.edit = null; OX.pend = null; startVentilation(); return; }
    OX.sby = 8; OX.edit = null; OX.pend = null; oxRender();
  });
  $('#oxSilence').addEventListener('click', () => { if (!V.power) return; V.audioPause = V.audioPause > 0 ? 0 : AUDIO_PAUSE_S; renderAll(); });
  $('#oxReset').addEventListener('click', () => { if (!oxOn()) return; inactive.clear(); oxMsg(active.size ? 'Alarm still active' : 'Alarm messages reset'); });
  $('#oxO2').addEventListener('click', () => $('#kO2').click());
  $('#oxHold').addEventListener('click', () => { if (!oxOn()) return; if (V.standby) { oxMsg('Not available in standby'); return; } V.manualReq = true; oxMsg('Manual breath'); });
  $('#oxCurves').addEventListener('click', () => { if (!oxOn()) return; OX.curve = OX.curve === 'paw' ? 'flow' : 'paw'; oxRender(); });
  $('#oxValues').addEventListener('click', () => { if (!oxOn()) return; OX.vp = (OX.vp + 1) % 6; oxRender(); });
  $$('[data-oxpage]').forEach(b => b.addEventListener('click', () => {
    if (!oxOn()) return;
    const pg = b.dataset.oxpage, pages = Math.ceil(oxItems().length / 4);
    if (OX.edit) OX.edit = null;
    if (OX.page === pg) OX.sp = pg === 'set' ? (OX.sp + 1) % Math.max(1, pages) : 0;
    else { OX.page = pg; OX.sp = 0; }
    OX.cur = -1; oxRender();
  }));
  $$('[data-oxmode]').forEach(b => b.addEventListener('click', () => {
    if (!oxOn() || OX.chk > 0) return;
    const m = b.dataset.oxmode, same = m === V.mode || (m === 'SPONT' && V.mode === 'NIV');
    OX.edit = null; OX.sby = 0;
    if (same) { OX.pend = null; oxMsg('This mode is already active'); return; }
    OX.pend = {mode:m, t:10}; oxRender();
  }));
  const s = $('#oxs');
  s.addEventListener('click', e => {
    if (!oxOn() || OX.chk > 0) return;
    const c = e.target.closest('.cell');
    if (c) { const i = +c.dataset.i; if (OX.edit && OX.edit.it.k !== oxItems()[i].k) OX.edit = null; if (OX.cur === i || OX.edit) { OX.cur = i; oxPress(); } else { OX.cur = i; oxRender(); } return; }
    if (e.target.closest('.vals')) $('#oxValues').click();
    else if (e.target.closest('canvas')) $('#oxCurves').click();
  });
}
/* ---------- the screen ---------- */
const OX_MODE_TXT = {SCMV:'VC-CMV', SIMV:'VC-SIMV', 'PSIMV+':'PC-BIPAP', SPONT:'SpnCPAP', NIV:'SpnCPAP'};
function oxModeLabel() {
  const m = V.mode, s = V.set;
  if (m === 'SCMV') return s.trig > 0 ? 'VC-AC' : 'VC-CMV';
  return (OX_MODE_TXT[m] || m) + (s.ps > 0 ? '/PS' : '') + (m === 'NIV' ? ' NIV' : '');
}
function oxValPages() {
  const sb = V.standby || V.ambient, mv = M.mv, sp = M.fspont, ft = M.ftot;
  const mvs = mv === null || sp === null || !ft ? null : mv * Math.min(1, sp / ft);   /* the spontaneous share of the minute volume: the simulator's estimate */
  const pages = [
    [['MVe', 'L/min', mv, 1], ['VTe', 'mL', M.vte, 0]],
    [['RR', '/min', ft, 0], ['FiO2', '%', V.power ? measuredO2() : null, 0]],
    [['PIP', 'mbar', M.ppeak, 0], ['PEEP', 'mbar', M.peep, 0]],
    [['Pplat', 'mbar', M.pplat, 0], ['Pmean', 'mbar', M.pmean, 0]],
    [['MVespon', 'L/min', mvs, 1], ['RRspon', '/min', sp, 0]],
    [['etCO2', 'kPa', petco2(), 1], ['VTe', 'mL', M.vte, 0]]
  ];
  return pages.map(p => p.map(r => [r[0], r[1], sb && r[0] !== 'FiO2' ? null : r[2], r[3]]));
}
function oxPut(id, html, cls) {
  const el = $('#' + id);
  if (OX.sig[id] !== html) { OX.sig[id] = html; el.innerHTML = html; }
  if (cls !== undefined && el.className !== cls) el.className = cls;
}
function oxRender() {
  const s = $('#oxs'); if (!s) return;
  if (!OX.built) {
    OX.built = true;
    s.innerHTML = '<div class="top" id="oxTop"></div><div class="vals" id="oxVals"></div><canvas id="oxCv" width="656" height="252"></canvas><div class="sbv" id="oxSbv" hidden></div><div class="setw" id="oxSet"></div><div class="info" id="oxInfo"></div><div id="oxFull"></div>';
  }
  const on = oxOn(), list = V.power ? topAlarms() : [];
  /* lamps and key lights */
  const top = list[0];
  $('#oxLampR').className = 'ox-lamp red' + (top && top.p === 'hi' ? ' on' : '') + (V.power && V.selftest > 0 ? ' on self' : '');
  $('#oxLampY').className = 'ox-lamp yel' + (top && top.p !== 'hi' ? ' on' + (top.p === 'med' ? ' blink' : '') : '') + (V.power && V.selftest > 0 ? ' on self' : '');
  $('#oxSilence').classList.toggle('lit', V.power && V.audioPause > 0);
  $('#oxO2').classList.toggle('lit', V.power && V.o2Enrich > 0);
  $$('[data-oxpage]').forEach(b => b.classList.toggle('lit', on && b.dataset.oxpage === OX.page));
  $$('[data-oxmode]').forEach(b => {
    const m = b.dataset.oxmode, act = on && (m === V.mode || (m === 'SPONT' && V.mode === 'NIV'));
    b.classList.toggle('lit', act && !(OX.pend && OX.pend.mode === m)); b.classList.toggle('flash', on && !!OX.pend && OX.pend.mode === m);
  });
  $('#oxStart').classList.toggle('on', V.power && !V.standby);
  $('#oxLedMains').className = P && P.mains ? 'on' : '';
  $('#oxLedBatt').className = V.power && P && !P.mains ? (P.batt < 30 ? 'warn' : 'on') : '';
  $('#t1').classList.toggle('off', !V.power);
  oxDials();
  s.classList.toggle('dim', false);
  if (!V.power) { oxPut('oxFull', '<div style="position:absolute;inset:0;background:#0a0500"></div>'); return; }
  if (V.selftest > 0) { oxPut('oxFull', '<div style="position:absolute;inset:0;background:#0a0500"><div class="big">Self-test</div><div class="sub">Please wait</div><div class="bar"><i style="width:' + Math.round((1 - V.selftest / 4) * 100) + '%"></i></div></div>'); return; }
  if (OX.chk > 0) { oxPut('oxFull', '<div style="position:absolute;inset:0;background:#0a0500"><div class="big">Device check</div><div class="sub">Breathing system and test lung connected<br>Checking for leaks and the flow sensor</div><div class="bar"><i style="width:' + Math.round((1 - OX.chk / 10) * 100) + '%"></i></div></div>'); return; }
  oxPut('oxFull', '');
  /* top line: the mode at the left, the alarm of the highest priority at the right */
  let alm = '';
  if (list.length) {
    /* list is sorted, highest priority first: only the alarms of that priority take turns on the line, so a
       high-priority alarm is never hidden behind a lower one (23 Dec 2026: it was, half the time) */
    const top = list.filter(x => x.p === list[0].p);
    const a = top[Math.floor(OX.cyc / 8) % top.length];
    alm = `<div class="alm inv${a.p === 'hi' ? ' blink' : ''}" role="alert">${a.p === 'hi' ? '!!!' : a.p === 'med' ? '!!' : '!'} ${esc(a.t)}</div>`;
  }
  const pendTxt = OX.pend ? (OX_MODE_TXT[OX.pend.mode] + (OX.pend.mode === 'SCMV' ? '' : '')) : '';
  oxPut('oxTop', `<div class="mode${OX.pend ? ' inv' : ''}" id="oxMode">${esc(OX.pend ? pendTxt + ' ?' : oxModeLabel())}</div>${alm}`);
  /* measured values */
  const vp = oxValPages()[OX.vp];
  oxPut('oxVals', vp.map((r, i) => `<div class="val${i ? ' b' : ''}"><span class="n">${r[0]}</span><span class="u">${r[1]}</span><span class="v">${fmt(r[2], r[3])}</span></div>`).join('') +
    `<span class="vpg">${OX.vp + 1}/6</span>` + (B.trigFlash > 0 && !V.standby ? '<span class="trg">\u2731</span>' : ''));
  /* the curve, or the standby notice in its place */
  const sb = V.standby || V.ambient;
  $('#oxCv').style.visibility = sb ? 'hidden' : '';
  $('#oxSbv').hidden = !sb;
  if (sb) oxPut('oxSbv', V.ambient ? '<b>NO VENTILATION</b><span>The ventilator has stopped.<br>Ventilate the patient by other means.</span>' : '<b>STANDBY</b><span>To ventilate: press the Start / Standby key.<br>To switch off: hold it for 3 seconds.</span>');
  /* settings or alarm limits */
  const items = oxItems(), pages = Math.max(1, Math.ceil(items.length / 4));
  if (OX.sp >= pages) OX.sp = 0;
  if (OX.cur >= items.length) OX.cur = -1;
  const cells = items.map((it, i) => ({it, i})).slice(OX.sp * 4, OX.sp * 4 + 4).map((c, j) => {
    const ed = OX.edit && OX.edit.it.k === c.it.k;
    return `<button class="cell${ed ? ' ed' : OX.cur === c.i ? ' cur' : ''}" data-i="${c.i}" style="left:${4 + j * 118}px" aria-label="${OX_NAMES[c.it.k]}"><span class="n">${OX_NAMES[c.it.k]}</span><span class="v">${oxShow(c.it, ed ? OX.edit.val : oxCur(c.it))}</span></button>`;
  }).join('');
  oxPut('oxSet', `<span class="sett">${OX.page === 'alarm' ? 'Alarm limits' : 'Settings'}</span><span class="setp">${OX.sp + 1}/${pages}</span>${cells}`);
  /* information line */
  const mmss = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const left = OX.msgT > 0 ? OX.msg
    : OX.sby > 0 ? 'Standby? Press the rotary knob to confirm'
    : OX.pend ? 'Press the rotary knob to confirm ' + OX_MODE_TXT[OX.pend.mode]
    : OX.edit ? 'Turn to change, press to confirm'
    : V.o2Enrich > 0 ? '100% O2  ' + mmss(V.o2Enrich)
    : V.audioPause > 0 ? 'Alarm silenced  ' + mmss(V.audioPause)
    : OX.cur >= 0 ? 'Press the rotary knob to change' : '';
  const seg = P ? Math.ceil(clamp(P.batt, 0, 100) / 25) : 4;
  oxPut('oxInfo', `${esc(left)}<span class="r">${P && P.mains ? '<span aria-label="Mains power">AC</span>' : ''}<span class="batt" aria-label="Battery ${seg * 25}%">${[1, 2, 3, 4].map(i => `<i class="${i <= seg ? 'f' : ''}"></i>`).join('')}</span></span>`);
}
/* called four times a second by the page's clock */
function oxTick() {
  OX.cyc = (OX.cyc + 1) % 4000;
  if (OX.msgT > 0) OX.msgT -= 0.25;
  if (OX.sby > 0) OX.sby = Math.max(0, OX.sby - 0.25);
  if (OX.pend) { OX.pend.t -= 0.25; if (OX.pend.t <= 0) OX.pend = null; }
  if (OX.edit) { OX.editT -= 0.25; if (OX.editT <= 0) { OX.edit = null; oxMsg('Setting not confirmed'); } }
  if (OX.chk > 0) {
    if (!V.power || !V.standby) OX.chk = 0;
    else { OX.chk -= 0.25; if (OX.chk <= 0) { OX.chk = 0; V.tests.leak = 'ok'; V.tests.flow = 'ok'; logEvent('Device check passed', 'info'); oxMsg('Device check passed'); } }
  }
  oxRender();
}
function oxDraw() {
  const cv = $('#oxCv'); if (!cv) return;
  const ctx = cv.getContext('2d'), W = 656, H = 252;
  ctx.clearRect(0, 0, W, H);
  if (!oxOn() || V.standby || V.ambient || OX.chk > 0) return;
  const paw = OX.curve === 'paw', buf = paw ? bufP : bufF;
  let top = 40, lo = -5;
  if (paw) top = niceTop(V.lim.phigh, [40, 60, 80]);
  else { let fm = 0; for (let i = 0; i < NBUF; i++) fm = Math.max(fm, Math.abs(buf[i])); top = niceTop(fm * 1.05, [60, 120, 180]); lo = -top; }
  const L = 64, R = W - 8, T = 30, Bm = H - 14, C = '#ffb21e';
  const y = v => Bm - (clamp(v, lo, top) - lo) / (top - lo) * (Bm - T);
  ctx.fillStyle = C; ctx.strokeStyle = C; ctx.font = 'bold 22px "DejaVu Sans Mono",Consolas,Menlo,monospace'; ctx.textBaseline = 'middle';
  ctx.fillText(paw ? 'Paw' : 'Flow', 6, 14);
  ctx.font = 'bold 17px "DejaVu Sans Mono",Consolas,Menlo,monospace'; ctx.fillText(paw ? 'mbar' : 'L/min', 76, 15);
  ctx.textAlign = 'right'; ctx.fillText(String(top), L - 8, y(top)); ctx.fillText('0', L - 8, y(0)); ctx.textAlign = 'left';
  ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L, T - 6); ctx.lineTo(L, Bm + 2); ctx.moveTo(L, y(0)); ctx.lineTo(R, y(0)); ctx.stroke();
  if (paw) { ctx.setLineDash([6, 8]); ctx.beginPath(); ctx.moveTo(L, y(V.lim.phigh)); ctx.lineTo(R, y(V.lim.phigh)); ctx.stroke(); ctx.setLineDash([]); }
  const gap = Math.round(0.35 / SAMPLE_DT);
  ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.beginPath();
  let pen = false;
  for (let i = 0; i < NBUF; i++) {
    if ((i - bufIdx + NBUF) % NBUF < gap) { pen = false; continue; }
    const x = L + i / (NBUF - 1) * (R - L), yy = y(buf[i]);
    if (!pen) { ctx.moveTo(x, yy); pen = true; } else ctx.lineTo(x, yy);
  }
  ctx.stroke();
}
oxBuildDials();
oxWire();
