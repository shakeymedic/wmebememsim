/* ======================= the fifth machine (scripts/prima/screen.js) =======================
   Laid over the first machine's page. [UM] is the user manual of the machine and of its ventilator (read as
   text): the keys, the screen areas and their colours, the names of the modes and of the setting tabs, the
   ranges and adult start values, the flowmeters, the linkage that keeps 30% oxygen, the basal oxygen flow.
   [PH] is two published photographs: the ventilator's front and screen, and the machine with its flowmeter
   bank, gauges, vaporiser and absorber. Everything they do not give is the simulator's own: which tabs each
   mode shows other than the one in [PH], the inspiratory time in place of an I:E tab, the flowmeter scales and
   steps, the gauge readings, SPONT standing for the bag (the absorber's own bag / ventilator lever is not
   drawn), the Standby page and the windows (the first machine's). SMMV is not simulated. */
const R_S = {pend:null, gas:true, f:{o2:2, air:0, n2o:0}, last:null, menu:0};

/* the tabs as [PH] prints them, and [UM]'s adult start values */
Object.assign(CTRL.vt, {label:'VT SET', unit:'mL', min:20, max:1600});
Object.assign(CTRL.rate, {label:'SET', unit:'bpm', min:4, max:100});
Object.assign(CTRL.rrmin, {label:'SET', unit:'bpm'});
Object.assign(CTRL.ti, {label:'INSP TIME', unit:'secs'});
Object.assign(CTRL.peep, {label:'PEEP', min:4, max:20});
Object.assign(CTRL.pmax, {label:'LIMIT', min:10, max:80});
Object.assign(CTRL.ps, {label:'P SUPP'});
Object.assign(CTRL.pinsp, {label:'P TARGET'});
Object.assign(CTRL.trig, {label:'TRIGGER', unit:'L/min'});
Object.assign(DEFAULT_SET, {vt:600, rate:10, ti:2.0, peep:0, pmax:38, ps:10, pinsp:10, trig:1});
/* this ventilator has an oxygen monitor but no CO2 or agent monitor ([UM]): its CO2 alarms are off */
Object.assign(DEFAULT_LIM, {etco2high:99999, etco2low:0, phigh:38});
Object.assign(MODE_CTRLS, {
  MAN:      {basic:[], more:[]},
  SCMV:     {basic:['vt', 'rate', 'ti', 'peep', 'pmax'], more:[]},
  APVcmv:   {basic:['vt', 'rate', 'ti', 'peep', 'pmax'], more:[]},
  'PCV+':   {basic:['pinsp', 'rate', 'ti', 'peep', 'pmax'], more:[]},
  SIMV:     {basic:['vt', 'rate', 'ti', 'peep', 'ps'], more:[]},
  APVsimv:  {basic:['vt', 'rate', 'ti', 'peep', 'ps'], more:[]},
  'PSIMV+': {basic:['pinsp', 'rate', 'ti', 'peep', 'ps'], more:[]},
  SPONT:    {basic:['rrmin', 'peep', 'ps'], more:[]}
});
Object.assign(MODE_NAME, {MAN:'SPONT', SCMV:'VOLUME', APVcmv:'VOLUME', 'PCV+':'PRESSURE', SIMV:'SIMV', APVsimv:'SIMV', 'PSIMV+':'SIMV', SPONT:'PSV'});
const R_TABS = [['SMMV', null], ['SIMV', 'SIMV'], ['PSV', 'SPONT'], ['PRESS', 'PCV+'], ['VOLUME', 'SCMV'], ['SPONT', 'MAN'], ['STANDBY', 'standby']];
const R_TAB_OF = {SCMV:'VOLUME', APVcmv:'VOLUME', 'PCV+':'PRESS', SIMV:'SIMV', APVsimv:'SIMV', 'PSIMV+':'SIMV', SPONT:'PSV', MAN:'SPONT'};
const rSync = m => ['SIMV', 'APVsimv', 'PSIMV+', 'SPONT'].includes(m);
const rValStr0 = valStr;
valStr = function (scope, key, v) { const t = rValStr0(scope, key, v); return t === 'Off' ? 'OFF' : t; };

/* ---------- the flowmeters: three controls, a linkage, a basal oxygen flow ([UM]) ---------- */
const R_BASAL = 0.15, R_TICKS = [0, 0.5, 1, 2, 4, 6, 8, 10];
const rRound = v => Math.round(v * 100) / 100;
function rApply() {
  const f = R_S.f, tot = f.o2 + f.air + f.n2o;
  if (!R_S.gas) V.set.fgf = 0;
  else {
    V.set.fgf = rRound(tot);
    V.set.o2 = clamp(Math.round((f.o2 + 0.21 * f.air) / tot * 100), 21, 100);
    V.set.carrier = f.n2o > f.air ? 1 : 0;
  }
  R_S.last = {o2:V.set.o2, fgf:V.set.fgf, carrier:V.set.carrier};
}
/* the fresh gas set from somewhere else (the facilitator's controller, a scenario's start): the floats follow */
function rFollow() {
  const L = R_S.last;
  if (L && L.o2 === V.set.o2 && L.fgf === V.set.fgf && L.carrier === V.set.carrier) return;
  const tot = V.set.fgf, x = V.set.o2 / 100;
  if (tot > 0) {
    R_S.gas = true;
    if (V.set.carrier === 1) { const o = Math.max(R_BASAL, tot * x); R_S.f = {o2:rRound(o), air:0, n2o:rRound(Math.max(0, tot - o))}; }
    else { const o = Math.max(R_BASAL, tot * Math.max(0, x - 0.21) / 0.79); R_S.f = {o2:rRound(o), air:rRound(Math.max(0, tot - o)), n2o:0}; }
  } else if (L) R_S.gas = false;
  R_S.last = {o2:V.set.o2, fgf:V.set.fgf, carrier:V.set.carrier};
}
function rTurn(gas, dir) {
  if (!R_S.gas) { scrToast('The gas delivery switch is off: no gas flows.'); return; }
  const f = R_S.f, v = f[gas], step = (dir > 0 ? v >= 1 : v > 1) ? 0.5 : 0.1;
  let n = rRound(clamp(v + dir * step, gas === 'o2' ? R_BASAL : 0, gas === 'o2' ? 15 : 10));
  if (gas === 'o2' && n < 0.2) n = R_BASAL;
  if (gas === 'o2' && v === R_BASAL && dir > 0) n = 0.2;
  f[gas] = n;
  /* the linkage: nitrous oxide never more than 70% of the two together */
  const cap = rRound(f.o2 * 7 / 3);
  if (gas === 'n2o' && f.n2o > cap) { f.n2o = cap; scrToast('The linkage holds the nitrous oxide: at least 30% oxygen. Turn the oxygen up first.'); }
  if (gas === 'o2' && f.n2o > cap) f.n2o = cap;
  rApply();
  logEvent(`Flowmeters: O2 ${fmt(f.o2, 2)}, Air ${fmt(f.air, 2)}, N2O ${fmt(f.n2o, 2)} L/min`, 'info');
  renderAll();
}

/* ---------- the parts this machine adds ---------- */
(function buildFifth() {
  const t1 = $('#t1'), body = $('.a-body') || t1, add = h => t1.insertAdjacentHTML('beforeend', h);
  $('#screenbox').insertAdjacentHTML('beforebegin', '<div class="rvbox" aria-hidden="true"></div><div class="rvkeys" aria-hidden="true"></div>');
  add('<button class="k rk" id="rkMenu" aria-label="Menu key: alarm settings and set-up" data-tip="Menu: opens the alarm settings, then the set-up pages; press again to close."><svg viewBox="0 0 36 36" aria-hidden="true"><rect x="8" y="6" width="16" height="20" rx="1"/><rect x="12" y="10" width="16" height="20" rx="1" fill="#d6dade"/><path d="M15 15h10M15 19h10M15 23h10"/></svg></button>');
  const fk = (gas, x, name) => `<button class="fk ${gas}" data-rf="${gas}:-1" style="left:${x}px" aria-label="${name} flow down">−</button><button class="fk ${gas}" data-rf="${gas}:1" style="left:${x + 72}px" aria-label="${name} flow up">+</button>`;
  add('<div class="fbank" id="fbank" data-tip="Flowmeters: oxygen, air and nitrous oxide, each with its own control (− and +). Read the flow at the top of each float. A linkage keeps at least 30% oxygen with nitrous oxide, and a small oxygen flow always runs while the gas delivery switch is on."><canvas id="rfl"></canvas>'
    + fk('o2', 2, 'Oxygen') + fk('air', 147, 'Air') + fk('n2o', 292, 'Nitrous oxide') + '</div>');
  add('<button class="gsw on ok" id="rgsw" aria-pressed="true" data-tip="Gas delivery switch: on for normal use. Off stops every flowmeter, the basal oxygen flow included. The lamp is green while the oxygen supply pressure is normal and red when it fails."><i></i><em></em>Gas delivery<br><b>ON</b></button>');
  add('<div class="gauges" id="rgauges" data-tip="Supply pressure gauges (kPa x 100): the pipelines read about 4; a closed cylinder reads 0."><canvas id="rgc"></canvas></div>');
  add('<div class="bell" id="rbell" data-tip="Bellows: it falls as the ventilator pushes a breath in and rises again as the patient breathes out. A bellows that does not come back to the top means a leak or too little fresh gas."><canvas id="rbc"></canvas></div>');
  add('<div class="rinfo"><b>No gas monitor on this machine</b>The ventilator measures pressure, volume and oxygen only. Read the CO2 trace and the agent on the patient monitor.<br><br><b>Bag or ventilator</b>The SPONT tab hands the breathing system to the bag and the APL valve; a ventilator tab hands it to the bellows.</div>');
  const fl = $('#kFlush'); t1.appendChild(fl); fl.innerHTML = 'O<sub>2</sub> flush';
  $('#gfx').insertAdjacentHTML('beforeend', '<canvas id="rcv"></canvas>');
  $('#gfx').dataset.tip = 'Top: the volume against pressure loop of the last breath. Bottom: airway pressure against time. This ventilator draws no CO2 trace.';
  $('#tbar').insertAdjacentHTML('afterbegin', '<div id="rnoteb"></div>');
  t1.addEventListener('click', e => {
    const f = e.target.closest('[data-rf]'); if (f) { const [g, d] = f.dataset.rf.split(':'); rTurn(g, +d); return; }
    const m = e.target.closest('[data-rm]'); if (m) { rTab(m.dataset.rm); return; }
    if (e.target.closest('#rkMenu')) { rMenu(); return; }
    if (e.target.closest('#rgsw')) { R_S.gas = !R_S.gas; rApply(); logEvent('Gas delivery switch ' + (R_S.gas ? 'on' : 'off'), R_S.gas ? 'info' : 'warning'); renderAll(); return; }
    if (e.target.closest('#rO2')) { if (V.power && V.selftest <= 0) openWin('alarms', 'limits'); }
  });
  rFollow();
})();
function rMenu() {
  if (!V.power || V.selftest > 0) return;
  if (!win) { R_S.menu = 0; openWin('alarms', 'limits'); return; }
  if (R_S.menu === 0) { R_S.menu = 1; openWin('setup'); return; }
  closeWin();
}
function rTab(name) {
  if (!V.power || V.selftest > 0) return;
  const m = (R_TABS.find(t => t[0] === name) || [])[1];
  E = null;
  if (!m) { scrToast('SMMV is not simulated in this trainer.'); return; }
  if (m === 'standby') { R_S.pend = null; D = null; if (!V.standby) $('#kPower').click(); else renderAll(); return; }
  if (V.standby) {
    if (R_S.pend === m) { R_S.pend = null; renderAll(); return; }
    R_S.pend = m; chooseMode(m); return;
  }
  if (R_TAB_OF[V.mode] === name) { D = null; renderAll(); return; }
  chooseMode(m);
}
/* the wheel: starts the mode chosen in Standby, and confirms everything else as on the first machine */
const rPressKnob0 = pressKnob;
pressKnob = function () {
  if (V.power && V.selftest <= 0 && V.standby && R_S.pend && !E && !win) {
    const kn = $('#knob'); kn.classList.add('press'); setTimeout(() => kn.classList.remove('press'), 140);
    R_S.pend = null; startVentilation(); return;
  }
  rPressKnob0();
};

/* ---------- the screen ---------- */
renderModeName = function () {};
renderSMP = function () {};
renderBstat = function () {
  const el = $('#bstat');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const ap = V.audioPause > 0 ? `<span class="ap" title="Alarms silenced">🔕 ${Math.floor(V.audioPause / 60)}:${String(Math.floor(V.audioPause % 60)).padStart(2, '0')}</span>` : '';
  el.innerHTML = `${ap}<span>${P.mains ? 'mains' : 'battery ' + Math.round(P.batt) + '%'}</span><span class="clock">${wallClock()}</span>`;
};
renderAlarmBar = function () {
  const bar = $('#msgbar');
  if (!V.power || V.selftest > 0) { bar.innerHTML = ''; return; }
  const list = topAlarms(), edu = !document.body.classList.contains('assess');
  bar.innerHTML = list.slice(0, 1).map(a => `<span class="af ${a.p}"${edu && HELP[a.id] ? ` data-tip="${esc(a.t + ': ' + tipPlain(HELP[a.id]))}"` : ''}>${esc(a.t)}</span>`).join('') + (list.length > 1 ? `<span class="af more">+${list.length - 1}</span>` : '');
  $('#lamp').className = 't1-lamp' + (list.length ? ' ' + list[0].p : '');
};
/* the mode tabs down the right edge ([PH]: SMMV, SIMV, PSV, PRESS, VOLUME, SPONT, STANDBY; the active one pale) */
renderMenu = function () {
  const el = $('#mmenu');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const cur = V.standby ? 'STANDBY' : R_TAB_OF[V.mode], want = D ? R_TAB_OF[D.mode] : V.standby && R_S.pend ? R_TAB_OF[R_S.pend] : null;
  const tip = {SMMV:'Synchronised mandatory minute volume: not simulated in this trainer.', SIMV:'SIMV: set breaths timed with the patient, pressure support for the breaths between.', PSV:'Pressure support: the patient triggers every breath; SET bpm is the backup rate.',
    PRESS:'Pressure mode: every breath rises to the target pressure for the inspiratory time.', VOLUME:'Volume mode: the set tidal volume every breath, limited by LIMIT.', SPONT:'Spontaneous: the bag and the APL valve; the ventilator only measures.', STANDBY:'Standby: stops the ventilator (you confirm).'};
  el.innerHTML = R_TABS.map(([n, m]) => `<button class="mm ${n === cur ? 'open' : ''} ${n === want && n !== cur ? 'pend' : ''} ${m ? '' : 'none'}" data-kf data-rm="${n}" aria-pressed="${n === cur}" data-tip="${esc(tip[n] + (m && m !== 'standby' ? ' Touch it, check the settings, then press the wheel.' : ''))}">${n}</button>`).join('');
};
const rVtMeas = () => V.standby || M.vte === null || M.vte === undefined ? '--' : fmt(M.vte, 0);
/* the row of setting tabs ([PH]: label on a blue strip, unit, value; the measured tidal volume sits second, in yellow) */
renderRcol = function () {
  const tb = $('#tbar');
  if (!V.power || V.selftest > 0) { tb.hidden = true; return; }
  tb.hidden = false;
  rFollow();
  const mode = D ? D.mode : V.standby && R_S.pend ? R_S.pend : V.mode, src = D ? D.set : V.set, scope = D ? 'draft' : 'ctrl';
  const keys = MODE_CTRLS[mode].basic;
  const meas = `<div class="rmv" data-tip="Measured tidal volume of the last breath (mL), from the spirometry sensors in the absorber."><span class="lb">V<sub>T</sub> MEAS</span><span class="v" id="rvtm">${rVtMeas()}</span><span class="u">mL</span></div>`;
  const tabs = keys.map(k => ctlHTML(k, scope, src[k], mode));
  tabs.splice(Math.min(1, tabs.length), 0, meas);
  $('#rcol').innerHTML = tabs.join('');
  $('#fgctl').innerHTML = '';
  let line = '';
  if (!['MAN', 'SPONT'].includes(mode)) { const cy = 60 / src.rate, ti = Math.min(src.ti, cy * 0.8); line = `I:E ${esc(ieStr(ti / (cy - ti)))}`; }
  if (mode === 'MAN') line = `Bag and APL valve (${V.apl > 0 ? V.apl + ' cmH2O' : 'open'})`;
  const pend = D ? `${esc(mName(D.mode, D.set))}: check the settings, then press the wheel.` : V.standby && R_S.pend ? `${esc(mName(R_S.pend))}: press the wheel to start.` : '';
  $('#rnoteb').innerHTML = pend ? `<span class="ppend">${pend}</span>` : line;
};
/* beside the curves ([PH]): the gas mixture, the oxygen monitor with its limits, the trigger, three measured values */
renderMMP = function () {
  const el = $('#mmps');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const mode = D ? D.mode : V.mode, src = D ? D.set : V.set, scope = D ? 'draft' : 'ctrl', sb = V.standby;
  const vm = $('#rvtm'); if (vm) vm.textContent = rVtMeas();
  const o2 = G && G.fio2 !== undefined && G.fio2 !== null ? Math.round(G.fio2) : null;
  const hi = V.lim.o2high > 100 ? 105 : V.lim.o2high, lo = V.lim.o2low;
  const al = o2 !== null && (o2 < lo || o2 > hi);
  const side = rSync(mode) && !sb ? ctlHTML('trig', scope, src.trig, mode).replace('class="tctl', 'class="tctl side') : '';
  const mv = (n, u, v) => `<div>${n}<small>${u}</small><b>${sb || v === null || v === undefined ? '--' : fmt(v, 0)}</b></div>`;
  el.innerHTML = `<div class="rb gas" data-tip="The fresh gas mixture, read from the flowmeters.">${V.set.carrier === 1 ? 'O<sub>2</sub>+N<sub>2</sub>O' : 'O<sub>2</sub>+AIR'}</div>`
    + `<button class="rb o2 ${al ? 'al' : ''}" id="rO2" data-kf data-tip="Oxygen monitor: the measured inspired oxygen, with its upper and lower alarm limits. Touch it to change the limits." aria-label="Oxygen ${o2 === null ? 'not measured' : o2 + ' percent'}"><span class="l">%O<sub>2</sub></span><span class="v">${o2 === null ? '--' : o2}</span><span class="hi">${hi}</span><span class="lo">${lo}</span></button>`
    + side
    + `<div class="rmeas">${mv('MEAS', 'bpm', M.ftot)}${mv('Pmax', 'cmH2O', M.ppeak)}${mv('Pmean', 'cmH2O', M.pmean)}</div>`
    + `<div class="rsym" aria-hidden="true">${sb ? '' : mode === 'MAN' ? 'BAG' : 'VENTILATOR'} · ADULT</div>`;
};

/* ---------- drawing ---------- */
function rPrep(cv, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1) * 1.2;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); return ctx;
}
const rFont = (px, bold) => (bold ? '700 ' : '') + px + 'px "Segoe UI",system-ui,sans-serif';
const rTop = (v, steps) => steps.find(s => v <= s) || steps[steps.length - 1];
function rFlowTubes() {
  const ctx = rPrep($('#rfl'), 438, 210), f = R_S.f, on = R_S.gas;
  const T = 30, Bm = 196, pos = v => { let i = 0; while (i < R_TICKS.length - 2 && v > R_TICKS[i + 1]) i++; const a = R_TICKS[i], b = R_TICKS[i + 1]; return Bm - (i + clamp((v - a) / (b - a), 0, 1)) / (R_TICKS.length - 1) * (Bm - T); };
  [['o2', 'O2', 73, '#fff', '#111'], ['air', 'AIR', 218, '#d9d9d9', '#111'], ['n2o', 'N2O', 363, '#3b8fe8', '#fff']].forEach(([g, name, cx, colour, ink]) => {
    ctx.fillStyle = colour; ctx.fillRect(cx - 44, 4, 88, 20); ctx.fillStyle = ink; ctx.font = rFont(14, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name + ' L/min', cx, 14);
    ctx.fillStyle = '#e9eef2'; ctx.fillRect(cx - 9, T - 6, 18, Bm - T + 10);
    ctx.fillStyle = '#111'; ctx.font = rFont(11); ctx.textAlign = 'right';
    R_TICKS.forEach(tv => { ctx.fillStyle = '#dfe6ec'; ctx.fillText(String(tv), cx - 16, pos(tv)); ctx.fillRect(cx - 13, Math.round(pos(tv)), 4, 1); });
    const v = on ? (g === 'n2o' && P && P.o2fail ? 0 : f[g]) : 0, y = pos(v);
    ctx.fillStyle = g === 'o2' ? '#1d6fd0' : g === 'n2o' ? '#1d6fd0' : '#222';
    ctx.beginPath(); ctx.arc(cx, y + 7, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd400'; ctx.font = rFont(13, true); ctx.textAlign = 'left'; ctx.fillText(fmt(v, v < 1 ? 2 : 1), cx + 16, y + 7);
  });
}
function rGauges() {
  const ctx = rPrep($('#rgc'), 530, 116), o2ok = !(P && P.o2fail);
  [['O2', 'PIPELINE', o2ok ? 4.1 : 0.3, '#fff'], ['O2', 'CYLINDER', 0, '#fff'], ['AIR', 'PIPELINE', 4.1, '#ddd'], ['N2O', 'PIPELINE', 4.1, '#5aa9ff'], ['N2O', 'CYLINDER', 0, '#5aa9ff']].forEach(([gas, src, v, colour], i) => {
    const cx = 56 + i * 104, cy = 50, r = 36;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#7e878f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.fillStyle = '#111'; ctx.font = rFont(9); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = 0; k <= 8; k += 2) { const a = Math.PI * (0.75 + 1.5 * k / 8); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5)); ctx.lineTo(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1)); ctx.stroke(); ctx.fillText(String(k), cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12)); }
    const a = Math.PI * (0.75 + 1.5 * clamp(v, 0, 8) / 8);
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9)); ctx.stroke();
    ctx.fillStyle = colour; ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.fillRect(cx - 14, cy + 8, 28, 13); ctx.strokeRect(cx - 13.5, cy + 8.5, 27, 12); ctx.fillStyle = '#111'; ctx.font = rFont(9, true); ctx.fillText(gas, cx, cy + 15);
    ctx.font = rFont(10, true); ctx.fillStyle = '#2b3238'; ctx.fillText(src, cx, 102);
  });
}
function rBellows() {
  const ctx = rPrep($('#rbc'), 236, 330), bag = V.standby || V.mode === 'MAN' || !V.power;
  const vNow = bufV[(bufIdx - 1 + NBUF) % NBUF] || 0, down = bag ? 0 : clamp(vNow / 1500, 0, 1);
  const L = 58, W = 120, top = 40, floor = 250, h = (floor - top) * (1 - down * 0.9);
  ctx.fillStyle = 'rgba(190,215,235,.45)'; ctx.strokeStyle = '#7e8f9d'; ctx.lineWidth = 2; ctx.fillRect(L - 8, top - 16, W + 16, floor - top + 16); ctx.strokeRect(L - 8, top - 16, W + 16, floor - top + 16);
  ctx.fillStyle = '#5d6b76'; ctx.font = rFont(10); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  [0, 300, 600, 900, 1200, 1500].forEach(v => { const y = top + (floor - top) * 0.9 * v / 1500; ctx.fillText(String(v), L - 12, y); ctx.fillRect(L - 9, Math.round(y), 5, 1); });
  const y0 = floor - h, folds = 9;
  for (let i = 0; i < folds; i++) { const a = y0 + h * i / folds, b = y0 + h * (i + 1) / folds; ctx.fillStyle = i % 2 ? '#2f353b' : '#464e56'; ctx.beginPath(); ctx.moveTo(L + 6, a); ctx.lineTo(L + W - 6, a); ctx.lineTo(L + W, (a + b) / 2); ctx.lineTo(L + W - 6, b); ctx.lineTo(L + 6, b); ctx.lineTo(L, (a + b) / 2); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = '#1d2226'; ctx.fillRect(L, y0 - 6, W, 8);
  ctx.fillStyle = '#c9d2d9'; ctx.fillRect(L - 20, floor, W + 40, 26); ctx.strokeRect(L - 20, floor, W + 40, 26);
  ctx.fillStyle = '#2b3238'; ctx.font = rFont(13, true); ctx.textAlign = 'center'; ctx.fillText('Absorber and bellows', 118, floor + 46);
  ctx.font = rFont(12); ctx.fillText(bag ? 'Bag in use: bellows at rest' : 'Ventilator in use', 118, floor + 64);
}
drawWaves = function () {
  const ctx = rPrep($('#rcv'), 560, 566), on = V.power && V.selftest <= 0 && !V.standby;
  rFlowTubes(); rGauges(); rBellows();
  if (!on) return;
  let pmax = 0, vmax = 0;
  for (let i = 0; i < NBUF; i++) { pmax = Math.max(pmax, bufP[i]); vmax = Math.max(vmax, bufV[i]); }
  const pTop = rTop(pmax * 1.05, [10, 20, 40, 60, 80]), vTop = rTop(vmax * 1.05 / 1000, [0.5, 1, 1.5, 2]);
  const AX = '#7fb2e5', INK = '#f2e29b';
  ctx.strokeStyle = AX; ctx.fillStyle = AX; ctx.lineWidth = 1.5; ctx.font = rFont(13); ctx.textBaseline = 'middle';
  /* the loop: volume (litres) against airway pressure */
  const lx0 = 70, lx1 = 500, ly0 = 34, ly1 = 230, LX = p => lx0 + clamp(p, 0, pTop) / pTop * (lx1 - lx0), LY = v => ly1 - clamp(v / 1000, 0, vTop) / vTop * (ly1 - ly0);
  ctx.beginPath(); ctx.moveTo(lx0, ly0 - 6); ctx.lineTo(lx0, ly1); ctx.lineTo(lx1 + 6, ly1); ctx.stroke();
  ctx.textAlign = 'right'; [0, vTop / 2, vTop].forEach(v => { ctx.fillText(String(v), lx0 - 8, LY(v * 1000)); ctx.fillRect(lx0 - 5, Math.round(LY(v * 1000)), 5, 1); });
  ctx.textAlign = 'center'; [0, pTop / 2, pTop].forEach(p => { ctx.fillText(String(p), LX(p), ly1 + 14); ctx.fillRect(Math.round(LX(p)), ly1, 1, 5); });
  ctx.textAlign = 'left'; ctx.fillText('Litres', lx0 - 26, ly0 - 20); ctx.textAlign = 'right'; ctx.fillText('cmH2O', lx1 + 6, ly1 + 30);
  const n = Math.min(NBUF - 2, Math.round(60 / Math.max(4, (M.ftot || V.set.rate || 10)) / SAMPLE_DT));
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath();
  for (let k = n; k >= 1; k--) { const i = (bufIdx - k + NBUF) % NBUF, x = LX(bufP[i]), y = LY(bufV[i]); if (k === n) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  ctx.stroke();
  /* airway pressure against time, filled */
  const wx0 = 70, wx1 = 540, wy0 = 300, wy1 = 520, WY = p => wy1 - clamp(p, 0, pTop) / pTop * (wy1 - wy0);
  ctx.strokeStyle = AX; ctx.fillStyle = AX; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(wx0, wy0 - 6); ctx.lineTo(wx0, wy1); ctx.lineTo(wx1, wy1); ctx.stroke();
  ctx.textAlign = 'right'; [0, pTop / 2, pTop].forEach(p => { ctx.fillText(String(p), wx0 - 8, WY(p)); ctx.fillRect(wx0 - 5, Math.round(WY(p)), 5, 1); });
  ctx.textAlign = 'left'; ctx.fillText('cmH2O', wx0 - 26, wy0 - 20);
  const secs = Math.round(NBUF * SAMPLE_DT); ctx.textAlign = 'center';
  [0, secs / 2, secs].forEach(s => { const x = wx0 + s / secs * (wx1 - wx0); ctx.fillText(String(Math.round(s)), x, wy1 + 14); });
  ctx.textAlign = 'right'; ctx.fillText('secs', wx1, wy1 + 30);
  ctx.fillStyle = INK; const gap = Math.round(0.35 / SAMPLE_DT);
  let open = false, lastX = 0;
  const shut = () => { if (open) { ctx.lineTo(lastX, wy1); ctx.closePath(); ctx.fill(); open = false; } };
  for (let i = 0; i < NBUF; i++) {
    if ((i - bufIdx + NBUF) % NBUF < gap) { shut(); continue; }
    const x = wx0 + i / (NBUF - 1) * (wx1 - wx0);
    if (!open) { ctx.beginPath(); ctx.moveTo(x, wy1); open = true; }
    ctx.lineTo(x, WY(bufP[i])); lastX = x;
  }
  shut();
};
const rRenderHW0 = renderHW;
renderHW = function () {
  rRenderHW0();
  if (!V.standby) R_S.pend = null;
  rFollow();
  const sw = $('#rgsw'); sw.classList.toggle('on', R_S.gas); sw.classList.toggle('ok', !(P && P.o2fail)); sw.setAttribute('aria-pressed', R_S.gas); sw.querySelector('b').textContent = R_S.gas ? 'ON' : 'OFF';
  if (V.power && V.selftest <= 0 && V.standby && R_S.pend) $('#knob').classList.add('confirm');
};

/* ---------- the Education guide's "How do I..." in this machine's words ---------- */
TASKS.splice(0, TASKS.length,
  ['on', 'Switch on and check the machine'], ['man', 'Ventilate by hand (SPONT tab, bag)'], ['preox', 'Pre-oxygenate, or raise the oxygen fast'],
  ['setting', 'Change a ventilator setting'], ['vap', 'Give a volatile agent'], ['silence', 'Silence an alarm'],
  ['mode:SCMV', 'Change to VOLUME'], ['mode:PCV+', 'Change to PRESS'], ['mode:SIMV', 'Change to SIMV'], ['mode:SPONT', 'Change to PSV'],
  ['standby', 'Stop ventilating (STANDBY)']);
const rTaskSteps0 = taskSteps;
taskSteps = function (task) {
  const on = V.power && V.selftest <= 0;
  const S = [['Switch the ventilator on: press the On / Off key at the top right of the ventilator.', on, '#kPower']];
  if (task.startsWith('mode:') || task === 'man') {
    const m = task === 'man' ? 'MAN' : task.slice(5), name = R_TAB_OF[m];
    const cur = D ? D.mode : R_S.pend || V.mode, running = on && !V.standby && R_TAB_OF[V.mode] === name && !D;
    S.push([`Touch the ${name} tab at the right of the screen: it turns yellow.`, running || (on && R_TAB_OF[cur] === name && (!V.standby || !!R_S.pend)), `[data-rm="${name}"]`]);
    if (m !== 'MAN') S.push(['Check the tabs along the bottom of the screen. To change one, touch it, turn the wheel and press the wheel.', running || (on && R_TAB_OF[cur] === name), null]);
    S.push(['Press the wheel to confirm: the tab turns pale blue.', running, '#knob']);
    if (m === 'MAN') rTaskSteps0('man').slice(2).forEach(x => S.push(x));
    return S;
  }
  switch (task) {
    case 'preox':
      S.push(['Turn the nitrous oxide and the air off at the flowmeters (their − keys).', R_S.f.n2o === 0 && R_S.f.air === 0, '[data-rf="air:-1"]']);
      S.push(['Turn the oxygen flowmeter up to 8 to 10 L/min (its + key). The circle fills with oxygen in a minute or two.', R_S.f.o2 >= 8, '[data-rf="o2:1"]']);
      S.push(['Or hold the O2 flush for a few seconds to fill the system with oxygen at once (it bypasses the vaporiser).', G.fio2 > 90, '#kFlush']);
      S.push(['Watch %O2 on the ventilator screen rise; the expired oxygen is on the patient monitor.', G.fio2 > 94, '#rO2']);
      return S;
    case 'setting':
      S.push(['Touch the tab of the setting you want to change. Its label turns pale.', !!E, '.tctl']);
      S.push(['Turn the wheel to the new value.', false, '#knob']);
      S.push(['Press the wheel to confirm. If you do not within 15 seconds, the change is dropped.', false, '#knob']);
      return S;
    case 'vap':
      S.push(['Check which vaporiser is fitted (Sev, Iso or Des on the vaporiser panel), then turn it up with its +.', V.vap > 0, '#vapUp']);
      S.push(['Make sure fresh gas is flowing at the flowmeters: the agent only reaches the patient with the fresh gas.', (V.set.fgf || 0) > 0, '#fbank']);
      S.push(['This machine has no agent monitor: read the inspired and end-tidal agent on the patient monitor.', false, null]);
      return S;
    case 'silence':
      S.push(['Read the alarm at the top of the screen and deal with its cause.', false, '#msgbar']);
      S.push(['Press the alarm mute key (the crossed loudspeaker): the tones stop for up to 2 minutes.', V.audioPause > 0, '#kAudio']);
      return S;
    case 'standby':
      S.push(['Touch the STANDBY tab.', !$('#dlg').hidden || V.standby, '[data-rm="STANDBY"]']);
      S.push(['Confirm on the screen (or press the wheel).', V.standby, '#dlgGo']);
      return S;
  }
  return rTaskSteps0(task).map((x, i) => i === 0 ? S[0] : [x[0].replace('Open Tests...', 'Touch Tests... on the Standby page'), x[1], x[2]]);
};
/* for the tests: the flowmeter state and a redraw */
setTimeout(() => { if (window.__vent) Object.assign(window.__vent, {R_S, renderAll}); }, 0);
