/* ======================= the fourth machine's screen and keys (scripts/primus/screen.js) =======================
   Laid over the first machine's page. [PH] is a published photograph of the machine in use: it gives the
   arrangement of the screen, the wording of the labels and the keys, and the colours. Everything [PH] does not
   show is the simulator's own: the ranges and start values (the first machine's), what the two page keys and the
   unlabelled keys do, the windows, the Standby page, and the rule that pressure support in the Volume and
   Pressure modes switches the breaths to synchronised ones. */
const P_S = {pend:null, timer:null, held:0};   /* pend: a mode chosen in Standby that waits for the knob */

/* the labels of the settings as [PH] prints them */
Object.assign(CTRL.pmax, {label:'Pmax'}); Object.assign(CTRL.vt, {label:'VT'});
Object.assign(CTRL.rate, {label:'freq.', unit:'1/min'}); Object.assign(CTRL.ti, {label:'Tinsp', unit:'sec'});
Object.assign(CTRL.ps, {label:'ΔPps'}); Object.assign(CTRL.pinsp, {label:'Pinsp'});
Object.assign(CTRL.pramp, {label:'Tslope', unit:'sec'}); Object.assign(CTRL.rrmin, {label:'freq. min', unit:'1/min'});
Object.assign(CTRL.pause, {label:'Tip : Ti'}); Object.assign(CTRL.o2, {label:'O2'}); Object.assign(CTRL.fgf, {label:'flow'});
CTRL.peep.min = 0; delete CTRL.peep.off0;   /* [PH]: PEEP 0, not Off */
DEFAULT_SET.ps = 0;                         /* [PH]: pressure support OFF in the Volume mode */
/* the six settings under the screen in each mode ([PH] shows the Volume mode's; the others are the simulator's),
   and those "extra settings" brings up in their place */
Object.assign(MODE_CTRLS, {
  MAN:      {basic:[], more:[]},
  SCMV:     {basic:['pmax', 'vt', 'rate', 'ti', 'ps', 'peep'], more:['pause', 'trig', 'pramp']},
  SIMV:     {basic:['pmax', 'vt', 'rate', 'ti', 'ps', 'peep'], more:['pause', 'trig', 'pramp', 'ets']},
  'PCV+':   {basic:['pinsp', 'rate', 'ti', 'pramp', 'ps', 'peep'], more:['trig']},
  'PSIMV+': {basic:['pinsp', 'rate', 'ti', 'pramp', 'ps', 'peep'], more:['trig', 'ets']},
  SPONT:    {basic:['ps', 'rrmin', 'trig', 'pramp', 'peep'], more:['pinsp', 'ets']},
  APVcmv:   {basic:['vt', 'rate', 'ti', 'pramp', 'ps', 'peep'], more:['trig']},
  APVsimv:  {basic:['vt', 'rate', 'ti', 'pramp', 'ps', 'peep'], more:['trig', 'ets']}
});
Object.assign(MODE_NAME, {MAN:'Man. Spont.', SCMV:'Volume', SIMV:'Volume', 'PCV+':'Pressure', 'PSIMV+':'Pressure', SPONT:'Press. Support', APVcmv:'Volume AF', APVsimv:'Volume AF'});
/* the mode keys: one key for each family; with pressure support set, its breaths are the synchronised ones */
const P_GROUP = {MAN:'MAN', SCMV:'VOL', SIMV:'VOL', APVcmv:'VOL', APVsimv:'VOL', 'PCV+':'PRES', 'PSIMV+':'PRES', SPONT:'PS'};
const P_BASE = {MAN:'MAN', VOL:'SCMV', PRES:'PCV+', PS:'SPONT'};
const P_SYNC = {SCMV:'SIMV', 'PCV+':'PSIMV+', APVcmv:'APVsimv'}, P_UNSYNC = {SIMV:'SCMV', 'PSIMV+':'PCV+', APVsimv:'APVcmv'};
const pMode = (m, s) => s.ps > 0 && P_SYNC[m] ? P_SYNC[m] : !(s.ps > 0) && P_UNSYNC[m] ? P_UNSYNC[m] : m;
/* a new mode is prepared with this machine's rule: pressure support needs a value, and with one set the Volume
   and Pressure modes give synchronised breaths */
const pCreateDraft0 = createDraft;
createDraft = function (mode) { pCreateDraft0(mode); if (D.mode === 'SPONT' && !(D.set.ps > 0)) D.set.ps = 10; D.mode = pMode(D.mode, D.set); };
const pStart0 = startVentilation;
startVentilation = function () {
  const o = D || V;
  if (o.mode === 'SPONT' && !(o.set.ps > 0)) o.set.ps = 10;
  o.mode = pMode(o.mode, o.set);
  pStart0();
};
const pValStr0 = valStr;
valStr = function (scope, key, v) { const t = pValStr0(scope, key, v); return t === 'Off' ? 'OFF' : t; };

/* ---------- the keys round the screen ---------- */
const P_ICON = {
  view:'<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="9" width="16" height="12" rx="2"/><rect x="11" y="13" width="16" height="12" rx="2" fill="#eeeade"/><path d="M15 19h3M21 17v4h3"/></svg>',
  home:'<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="9" width="16" height="12" rx="2"/><rect x="11" y="13" width="16" height="12" rx="2" fill="#eeeade"/><path d="M19 16v6M16 19l3 3 3-3"/></svg>',
  aux:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 13c5-4 9-4 12 0"/><path d="M17 13c3 0 5 2 7 5"/><ellipse cx="24" cy="23" rx="4" ry="6"/></svg>',
  hand:'<svg viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="15" cy="20" rx="10" ry="13"/><path d="M25 14h9M25 19h10M25 24h9M25 29h7"/></svg>',
  bellows:'<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="8" y="6" width="24" height="29" rx="2"/><path d="M13 14h14M13 19h14M13 24h14M13 29h14M16 10h8"/></svg>',
  mask:'<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 15c7-5 12-5 16 0"/><path d="M21 15c4 0 6 3 8 6"/><ellipse cx="30" cy="27" rx="5" ry="8"/></svg>'
};
(function buildFourth() {
  const t1 = $('#t1'), add = h => t1.insertAdjacentHTML('beforeend', h);
  /* a grey key beside each label down the right edge of the screen ([PH]) */
  for (let i = 0; i < 8; i++) add(`<button class="pk side" data-pk="soft:${i}" style="top:${(83.9 + 67.89 * i).toFixed(1)}px" aria-label="Key beside menu label ${i + 1}"></button>`);
  /* and one under each label along the bottom: three for the fresh gas, six for the ventilation, one for extra settings */
  for (let i = 0; i < 3; i++) add(`<button class="pk under" data-pk="slot:f${i}" style="left:${(42.4 + 81.6 * i).toFixed(1)}px" aria-label="Key under fresh gas label ${i + 1}"></button>`);
  for (let i = 0; i < 6; i++) add(`<button class="pk under" data-pk="slot:v${i}" style="left:${(308.8 + 81.6 * i).toFixed(1)}px" aria-label="Key under ventilation label ${i + 1}"></button>`);
  add('<button class="pk under" data-pk="slot:v6" style="left:822px" aria-label="Key under extra settings"></button>');
  /* the carrier gas and the ventilation modes, each with a lamp ([PH]: Air, N2O; Man. Spont., Vol. Mode, Press. Mode, Press. Supp.) */
  const lbl = (pk, id, x, text, tip) => add(`<button class="pk lbl${text ? '' : ' none'}" ${pk ? `data-pk="${pk}"` : 'tabindex="-1" aria-hidden="true"'} ${id ? `id="${id}"` : ''} style="left:${x}px" ${tip ? `data-tip="${tip}"` : ''}>${text ? '<i></i>' + text : ''}</button>`);
  lbl('gas:0', 'pkAir', 42.4, 'Air', 'Carrier gas Air: press it, then press the rotary knob to confirm.');
  lbl('gas:1', 'pkN2O', 124, 'N<sub>2</sub>O', 'Carrier gas nitrous oxide: press it, then press the rotary knob to confirm. The fresh-gas oxygen cannot then be set below 25%.');
  lbl('', '', 205.6, '');
  lbl('mode:MAN', 'pkMAN', 308.8, 'Man.<br>Spont.', 'Manual / spontaneous: the bag and the APL valve. Press it, then press the rotary knob to confirm.');
  lbl('mode:VOL', 'pkVOL', 390.4, 'Vol.<br>Mode', 'Volume mode: the set tidal volume every breath, limited by Pmax. Press it, check the settings, then press the rotary knob to confirm.');
  lbl('', '', 472, '');
  lbl('mode:PRES', 'pkPRES', 553.6, 'Press.<br>Mode', 'Pressure mode: every breath rises to Pinsp for Tinsp. Press it, check the settings, then press the rotary knob to confirm.');
  lbl('mode:PS', 'pkPS', 635.2, 'Press.<br>Supp.', 'Pressure support: the patient triggers each breath. Press it, check the settings, then press the rotary knob to confirm.');
  add(`<button class="pk lbl" data-pk="aux" id="pkAux" style="left:716.8px" aria-label="Unlabelled key" data-tip="A key this trainer does not simulate.">${P_ICON.aux}</button>`);
  /* beside the alarm silence key: two page keys (what they do here is the simulator's) */
  add(`<button class="pk rk" data-pk="view" id="pkView" style="top:250px" aria-label="Change the screen: curves or loops" data-tip="Changes the screen between the curves and the loops.">${P_ICON.view}</button>`);
  add(`<button class="pk rk" data-pk="home" id="pkHome" style="top:330px" aria-label="Back to the main screen" data-tip="Closes any window and drops an unconfirmed change: back to the main screen.">${P_ICON.home}</button>`);
  add('<div class="plamps" id="plamps" aria-hidden="true"></div>');
  $('#kPower').style.top = '700px';
  $('#knob').style.left = '912px'; $('#knob').style.top = '776px';
  /* the screen: one canvas for the three curves, the gas table and the flow tubes, the strip under the curves */
  $('#gfx').insertAdjacentHTML('beforeend', '<canvas id="pcv"></canvas>');
  $('#smp').innerHTML = '<div class="pgas" id="pgas"></div><div class="pflow"><canvas id="pfl"></canvas></div>';
  $('#mmps').insertAdjacentHTML('afterend', '<div class="pmid" id="pmid"></div>');
  $('#gfx').dataset.tip = 'Curves, as black areas: CO2 at the top (the capnogram), then flow (up is breathing in), then airway pressure. The loops key shows the loops in place of the flow and pressure curves.';
  t1.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (b) { const [w, a] = b.dataset.pk.split(':'); pKey(w, a); } });
  $('#screen').addEventListener('click', e => { if (e.target.closest('#pTimer')) pTimer(); });
})();
function pTimer() {
  if (P_S.timer !== null) { P_S.held = B.now - P_S.timer; P_S.timer = null; }
  else if (P_S.held > 0) P_S.held = 0;
  else P_S.timer = B.now;
  renderAll();
}
function pKey(what, arg) {
  if (!V.power || V.selftest > 0) return;
  cursor = -1;
  if (what === 'soft') { const el = $(`#mmenu [data-slot="r${arg}"]`); if (el) el.click(); return; }
  if (what === 'slot') { const el = $(`#tbar [data-slot="${arg}"]`); if (el) el.click(); return; }
  if (what === 'aux') { scrToast('This key is not simulated in this trainer.'); return; }
  if (what === 'home') { E = null; D = null; P_S.pend = null; if (win) closeWin(); else renderAll(); return; }
  if (what === 'view') {
    if (V.standby) { scrToast('The curves and loops show once the therapy has started.'); return; }
    V.gfx = V.gfx === 'loops' ? 'wave' : 'loops'; logEvent('View: ' + (V.gfx === 'loops' ? 'loops' : 'curves'), 'info'); renderAll(); return;
  }
  if (what === 'gas') {
    const v = +arg;
    if (E && E.key === 'carrier' && E.val === v) { cancelEdit(); return; }
    if (V.set.carrier === v) { E = null; scrToast(CTRL.carrier.names[v] + ' is already the carrier gas.'); renderAll(); return; }
    E = {scope:'ctrl', key:'carrier', val:v, t0:B.now}; renderAll(); return;
  }
  if (what === 'mode') {
    E = null;
    const m = pMode(P_BASE[arg], D ? D.set : V.set);
    if (V.standby) {
      if (P_S.pend && P_GROUP[P_S.pend] === arg) { P_S.pend = null; renderAll(); return; }
      P_S.pend = m; chooseMode(m); return;
    }
    if (P_GROUP[V.mode] === arg) { D = null; renderAll(); return; }   /* the running mode's own key: nothing to change */
    chooseMode(m);
  }
}
/* the knob: starts the mode chosen in Standby, and confirms everything else as on the first machine */
const pPressKnob0 = pressKnob;
pressKnob = function () {
  if (V.power && V.selftest <= 0) {
    if (V.standby && P_S.pend && !E && !win) {
      const kn = $('#knob'); kn.classList.add('press'); setTimeout(() => kn.classList.remove('press'), 140);
      P_S.pend = null; startVentilation(); return;
    }
    if (D && !E) D.mode = pMode(D.mode, D.set);
  }
  pPressKnob0();
};
const pConfirm0 = confirmEdit;
confirmEdit = function () {
  const e = E;
  pConfirm0();
  if (!e || e.key !== 'ps') return;
  if (e.scope === 'draft') { if (D) { D.mode = pMode(D.mode, D.set); renderAll(); } return; }
  const m = pMode(V.mode, V.set);
  if (m === V.mode) return;
  const prev = V.mode; V.mode = m; modeEntered(prev);
  logEvent('Pressure support ' + (V.set.ps > 0 ? 'on: the breaths are synchronised with the patient' : 'off: the breaths are no longer synchronised'), 'info');
  renderAll();
};

/* ---------- the header: the mode (left), the alarm message, the date, the time and the battery ---------- */
renderModeName = function () {
  const on = V.power && V.selftest <= 0, el = $('#hdrPat');
  el.style.visibility = on ? '' : 'hidden';
  el.dataset.tip = 'The ventilation mode that is running. To change it: press a mode key under the screen, check the settings, then press the rotary knob.';
  el.innerHTML = `<b>${esc(V.standby ? 'Standby' : mName(V.mode))}</b>`;
};
renderBstat = function () {
  const el = $('#bstat');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const d = new Date(), mon = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'][d.getMonth()], b = Math.round(P.batt);
  const ap = V.audioPause > 0 ? `<span class="ap" title="Alarms silenced">🔕 ${Math.floor(V.audioPause / 60)}:${String(Math.floor(V.audioPause % 60)).padStart(2, '0')}</span>` : '';
  el.innerHTML = `${ap}<span class="pdt">${d.getDate()} ${mon} ${d.getFullYear()} <span class="pbat" title="${P.mains ? 'On mains' : 'On battery'}"><em style="width:${b}%"></em></span><br><span class="clock">${wallClock()}</span> &nbsp; ${b} %</span>`;
};
renderAlarmBar = function () {
  const bar = $('#msgbar');
  if (!V.power || V.selftest > 0) { bar.innerHTML = ''; return; }
  const list = topAlarms(), edu = !document.body.classList.contains('assess');
  bar.innerHTML = list.slice(0, 1).map(a => `<span class="af ${a.p}"${edu && HELP[a.id] ? ` data-tip="${esc(a.t + ': ' + tipPlain(HELP[a.id]))}"` : ''}>${esc(a.t)}</span>`).join('') + (list.length > 1 ? `<span class="af more">+${list.length - 1}</span>` : '');
  $('#lamp').className = 't1-lamp' + (list.length ? ' ' + list[0].p : '');
};

/* ---------- the labels of the keys down the right edge ([PH]: alarm limits, auto-set limits, show all alarms,
   logbook, screen layout, loops, config., start timer) ---------- */
renderMenu = function () {
  const el = $('#mmenu');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const tm = P_S.timer !== null ? 'stop<br>timer' : P_S.held > 0 ? 'reset<br>timer' : 'start<br>timer';
  const L = [
    ['alarm<br>limits', 'data-open="alarms" data-tab="limits"', 'Alarm limits: the upper and lower limits of the alarms.', win === 'alarms' && winTab === 'limits'],
    ['auto-set<br>limits', 'id="mAuto"', MENU_TIP.mAuto],
    ['show all<br>alarms', 'data-open="alarms" data-tab="current"', 'Show all alarms: every alarm that is active now, with what to check.', win === 'alarms' && winTab === 'current'],
    ['logbook', 'data-open="alarms" data-tab="log"', 'Logbook: what has happened and what has been changed, with the times.', win === 'alarms' && winTab === 'log'],
    V.standby ? ['self test', 'data-open="tests"', MENU_TIP.mTests, win === 'tests'] : ['screen<br>layout', 'data-open="views"', MENU_TIP.mViews, win === 'views'],
    V.standby ? ['trends', 'data-open="trends"', MENU_TIP.mTrends, win === 'trends'] : [V.gfx === 'loops' ? 'curves' : 'loops', `data-gfx="${V.gfx === 'loops' ? 'wave' : 'loops'}"`, 'Loops: the pressure-volume and flow-volume loops in place of the flow and pressure curves. Press again for the curves.'],
    ['config.', 'data-open="setup"', MENU_TIP.mSetup, win === 'setup'],
    [tm, 'id="pTimer"', 'Timer: a stopwatch, shown under the curves. Start it, stop it, then reset it.']
  ];
  el.innerHTML = L.map((r, i) => `<button class="mm ${r[3] ? 'open' : ''}" data-kf data-slot="r${i}" ${r[1]} data-tip="${esc(r[2] || '')}">${r[0]}</button>`).join('');
};

/* ---------- the labels of the keys along the bottom: the fresh gas, then the settings of the mode ---------- */
renderRcol = function () {
  const tb = $('#tbar');
  if (!V.power || V.selftest > 0) { tb.hidden = true; return; }
  tb.hidden = false;
  const mode = D ? D.mode : V.mode, src = D ? D.set : V.set, scope = D ? 'draft' : 'ctrl';
  const c = MODE_CTRLS[mode], more = V.more && c.more.length > 0, keys = more ? c.more : c.basic;
  tb.classList.toggle('pending', !!D);
  const blank = '<span class="tctl blank"></span>';
  let h = keys.map(k => ctlHTML(k, scope, src[k], mode)).join('');
  for (let i = keys.length; i < 6; i++) h += blank;
  if (!keys.length) h = `<div class="tinfo"><b>Man. Spont.</b><span>Ventilate with the bag. The APL valve sets the pressure limit: turn it fully anticlockwise to Spont (open) for spontaneous breathing.</span><span class="apl">APL ${V.apl > 0 ? V.apl + ' hPa' : 'Spont (open)'}</span></div>`;
  h += c.more.length ? `<button class="tmore" data-kf id="tMore" data-tip="Extra settings: shows the further settings of this mode in place of the main ones. Press again to go back." aria-pressed="${more}">${more ? 'main<br>settings' : 'extra<br>settings'}</button>` : '<span class="tmore" style="opacity:.5"></span>';
  $('#rcol').innerHTML = h;
  $$('#rcol .tctl, #rcol .tinfo').forEach((b, i) => { b.dataset.slot = 'v' + i; });
  const tm = $('#tMore'); if (tm) tm.dataset.slot = 'v6';
  $('#fgctl').innerHTML = '<div class="fgh" data-tip="Fresh gas: the oxygen concentration and the total flow the mixer delivers. The carrier gas (Air or N2O) has its own keys under the screen. The vaporiser adds agent to it.">FRESH GAS</div>'
    + ctlHTML('o2', 'ctrl', V.set.o2, mode) + ctlHTML('fgf', 'ctrl', V.set.fgf, mode) + blank;
  $$('#fgctl .tctl').forEach((b, i) => { b.dataset.slot = 'f' + i; });
  /* the line above the labels ([PH]: "I:E = 1 : 1.9   Trigger = OFF"), or what is waiting for the knob */
  const note = $('#tbNote');
  const sync = ['SIMV', 'PSIMV+', 'APVsimv', 'SPONT'].includes(mode);
  let line = '';
  if (mode !== 'MAN' && mode !== 'SPONT') { const cy = 60 / src.rate, ti = Math.min(src.ti, cy * 0.8); line = `I:E = ${esc(ieStr(ti / (cy - ti)).replace(':', ' : '))}`; }
  if (mode !== 'MAN') line += ` &nbsp;&nbsp; Trigger = ${sync ? fmt(src.trig, 1) : 'OFF'}`;
  const pend = D ? `New mode: ${esc(mName(D.mode, D.set))}. Check the settings, then press the rotary knob.`
    : V.standby && P_S.pend ? `${esc(mName(P_S.pend))}: press the rotary knob to start.`
    : E && E.key === 'carrier' ? `Carrier gas ${esc(CTRL.carrier.names[E.val])}: press the rotary knob to confirm.` : '';
  note.innerHTML = pend ? `<div class="ppend">${pend}</div>` : line;
};

/* ---------- the numbers at the right of the curves ([PH]: etCO2 and inCO2 beside the capnogram, MV, VT and
   Freq. beside the flow, PEAK, PLAT and PEEP beside the pressure) and the strip under the curves ---------- */
renderMMP = function () {
  const el = $('#mmps');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; $('#pgas').innerHTML = ''; $('#pmid').innerHTML = ''; return; }
  const pri = {};
  topAlarms().forEach(a => { if (a.f && !pri[a.f]) pri[a.f] = a.p; });
  const sb = V.standby, et = etco2kPa(), moving = !sb && B.now - B.lastStart < 12 && !G.ySealed && !P.disc;
  const row = (id, n, v, dp, cls, tip) => `<div class="pf ${cls || ''} ${pri[id] ? 'al ' + pri[id] : ''}" data-tip="${esc(tip)}" role="group" aria-label="${n} ${fmt(v, dp)}"><span class="n">${n}</span><span class="u"></span><span class="v">${sb || v === null || v === undefined ? '--' : fmt(v, dp)}</span></div>`;
  el.innerHTML = row('co2', 'etCO2', et === null || !moving ? null : et, 1, 'big', 'End-tidal carbon dioxide (kPa). No CO2 while ventilating means no gas exchange: disconnection, oesophageal tube or no cardiac output.')
    + '<span class="pf unit">kPa</span>'
    + row('ico2', 'inCO2', et === null ? null : Math.round((G.ico2 || 0) * 10) / 10, 1, 'gapb', 'Inspired carbon dioxide (kPa), normally 0. A rising value means rebreathing: check the absorber.')
    + row('mv', 'MV', M.mv, 1, 'big', 'Expired minute volume (litres per minute).')
    + row('vt', 'VT', M.vte, 0, '', 'Expired tidal volume of the last breath (mL).')
    + row('rr', 'Freq.', M.ftot, 0, 'gapb', 'Measured breathing rate: machine and patient breaths together.')
    + row('pip', 'PEAK', M.ppeak, 0, 'big', 'Peak airway pressure of the last breath (hPa).')
    + row('pplat', 'PLAT', M.pplat, 0, '', 'Plateau pressure at the end of inspiration (hPa): the pressure the alveoli see.')
    + row('peep', 'PEEP', V.mode === 'MAN' ? Math.max(G.circP, M.peep || 0) : M.peep, 0, '', 'Pressure at the end of expiration (hPa).');
  renderSMP(pri);
  /* under the curves: who is ventilating, the pressure bar, the volumeter with the timer, the supply pressures */
  const man = V.mode === 'MAN', o2 = P && !P.o2fail, n2o = V.set.carrier === 1;
  const tsec = P_S.timer !== null ? B.now - P_S.timer : P_S.held, tstr = tsec > 0 || P_S.timer !== null ? Math.floor(tsec / 60) + ':' + String(Math.floor(tsec % 60)).padStart(2, '0') : '--';
  const vt = sb ? null : M.vte;
  $('#pmid').innerHTML = `<div class="pic" data-tip="Who is ventilating: the bag (Man. Spont.) or the ventilator."><span class="${!sb && man ? 'on' : ''}">${P_ICON.hand}</span><span class="${!sb && !man ? 'on' : ''}">${P_ICON.bellows}</span><span>${P_ICON.mask}</span></div>
    <div class="bar" style="left:14px;top:112px;width:170px;height:60px" data-tip="Airway pressure now, as a bar."><span style="position:absolute;left:0;top:30px">Paw</span><div class="sc" style="left:40px;top:0"><span>0</span><span>20</span><span>40</span></div><div class="tr" style="left:44px;top:26px"><i id="pPawBar" style="width:0"></i></div></div>
    <div class="bar" style="left:204px;top:10px;width:170px;height:170px" data-tip="Volumeter: the expired tidal volume as a bar, and the stopwatch."><span style="position:absolute;left:0;top:0;font-size:15px">VT</span><span style="position:absolute;right:30px;top:-4px;font-size:24px">${vt === null || vt === undefined ? '--' : fmt(vt, 0)}</span><div class="tr" style="top:30px;right:34px"><i style="width:${clamp((vt || 0) / 1000, 0, 1) * 100}%"></i></div><span style="position:absolute;right:0;top:30px;font-size:12px;font-weight:500">1000</span>
      <span style="position:absolute;left:0;top:66px;font-weight:500">Volumeter</span><span style="position:absolute;right:40px;top:62px;font-size:18px">${tstr}</span><div class="tr" style="top:90px;right:34px"></div><span style="position:absolute;right:8px;top:90px;font-weight:500">s</span></div>
    <table class="ptab" data-tip="Gas supply pressures, pipeline and cylinder, in kPa x 100 (bar). The cylinders are not simulated."><tr><th>kPa x<br>100</th><th>pipeline</th><th>cylinder</th></tr>
      <tr class="${o2 ? '' : 'bad'}"><td>O<sub>2</sub></td><td>${o2 ? '4.1' : '0.0'}</td><td>0</td></tr><tr class="air"><td>Air</td><td>4.1</td><td>--</td></tr><tr class="n2o"><td>N<sub>2</sub>O</td><td>4.1</td><td>--</td></tr></table>`;
};
/* the gas table ([PH]: insp. and exp. columns; O2 in a white box, N2O in a blue one, "No Agent", and the MAC with the age) */
renderSMP = function (pri) {
  const el = $('#pgas');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const sb = V.standby, moving = !sb && B.now - B.lastStart < 12 && !G.ySealed && !P.disc;
  const alOf = k => pri && pri[k] ? 'al ' + pri[k] : '';
  const r = (cls, name, fi, et, dp, tip) => `<div class="gr ${cls}" data-tip="${esc(tip)}"><span class="n"><span>${name}</span></span><b>${sb || fi === null ? '--' : fmt(fi, dp)}</b><b>${sb || et === null ? '--' : fmt(et, dp)}</b><small>%</small></div>`;
  const ags = agentsSeen();
  el.innerHTML = '<div class="gh"><span></span><span>insp.</span><span>exp.</span><span></span></div>'
    + r('o2 ' + alOf('o2'), 'O<sub>2</sub>', G.fio2, moving ? G.eto2 : null, 0, 'Oxygen: inspired and expired (end-tidal).')
    + r('n2o', 'N<sub>2</sub>O', G.fin2o, moving ? G.etn2o : null, 0, 'Nitrous oxide: inspired and expired.')
    + (ags.length ? ags.map(a => r('ag ag-' + a, AGENTS[a].short, G.ag[a].fi, moving ? G.ag[a].et : null, 1, AGENTS[a].name + ', inspired and expired. The expired value is what the patient\'s brain follows.')).join('') : '<div class="noag">No Agent</div>')
    + `<div class="mac ${alOf('mac')}" data-tip="MAC: the agents and N2O added together as multiples of their age-corrected MAC, from the expired values.">MAC <small>age ${patientAge()}</small><b>${sb ? '--' : fmt(xMAC(), 1)}</b></div>`;
};

/* ---------- the lamps of the keys, the knob's prompt and the supply lamps ---------- */
const pRenderHW0 = renderHW;
renderHW = function () {
  pRenderHW0();
  if (!V.standby) P_S.pend = null;
  const on = V.power && V.selftest <= 0;
  const grp = on && !V.standby ? P_GROUP[V.mode] : null, want = on ? (D ? P_GROUP[D.mode] : P_S.pend ? P_GROUP[P_S.pend] : null) : null;
  ['MAN', 'VOL', 'PRES', 'PS'].forEach(g => { const b = $('#pk' + g); b.classList.toggle('lit', grp === g); b.classList.toggle('blink', want === g && grp !== g); b.setAttribute('aria-pressed', grp === g); });
  const gasWant = on && E && E.key === 'carrier' ? E.val : null;
  [['pkAir', 0], ['pkN2O', 1]].forEach(([id, v]) => { const b = $('#' + id); b.classList.toggle('lit', on && V.set.carrier === v); b.classList.toggle('blink', gasWant === v); b.setAttribute('aria-pressed', on && V.set.carrier === v); });
  if (on && V.standby && P_S.pend) $('#knob').classList.add('confirm');
  const o2 = P && !P.o2fail, lamp = (t, v) => `<span>${t}<i class="${v ? 'on' : ''}"></i></span>`;
  $('#plamps').innerHTML = '<span>pipeline</span>' + lamp('O2', o2) + lamp('Air', true) + lamp('N2O', true) + '<span style="margin-left:18px">cylinder</span>' + lamp('O2', false) + lamp('Air', false) + lamp('N2O', false)
    + '<span class="gap"></span>' + lamp('battery', V.power && !P.mains) + lamp('mains', P.mains);
};

/* ---------- drawing: three black curves on the pale screen, the virtual flow tubes and the pressure bar ---------- */
function pPrep(cv, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1) * 1.2;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); return ctx;
}
const pFont = (px, bold) => (bold ? '700 ' : '') + px + 'px "Segoe UI",system-ui,sans-serif';
function pWave(ctx, y0, h, buf, lo, hi, ticks) {
  const L = 44, R = 402, T = y0 + 10, Bm = y0 + h - 8;
  const Y = v => Bm - (clamp(v, lo, hi) - lo) / (hi - lo) * (Bm - T), Y0 = Y(0);
  ctx.strokeStyle = '#111'; ctx.fillStyle = '#111'; ctx.lineWidth = 1; ctx.font = pFont(12); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.beginPath(); ctx.moveTo(L - 0.5, T - 3); ctx.lineTo(L - 0.5, Bm + 3); ctx.moveTo(L, Math.round(Y0) + 0.5); ctx.lineTo(R, Math.round(Y0) + 0.5); ctx.stroke();
  ticks.forEach(tv => { ctx.fillText(String(tv), L - 8, Y(tv)); ctx.beginPath(); ctx.moveTo(L - 5, Math.round(Y(tv)) + 0.5); ctx.lineTo(L, Math.round(Y(tv)) + 0.5); ctx.stroke(); });
  const gap = Math.round(0.35 / SAMPLE_DT);
  let open = false, lastX = 0;
  const shut = () => { if (open) { ctx.lineTo(lastX, Y0); ctx.closePath(); ctx.fill(); open = false; } };
  for (let i = 0; i < NBUF; i++) {
    if ((i - bufIdx + NBUF) % NBUF < gap) { shut(); continue; }
    const x = L + i / (NBUF - 1) * (R - L);
    if (!open) { ctx.beginPath(); ctx.moveTo(x, Y0); open = true; }
    ctx.lineTo(x, Y(buf[i])); lastX = x;
  }
  shut();
}
/* the virtual flow tubes ([PH]: O2 and Air side by side on a scale of 0, 0.5, 1, 2, 4, 8, 16 L/min) and the
   fresh-gas economy bar (surplus, efficient, deficit); the flows are worked out from the mixer's settings */
const P_TICKS = [0, 0.5, 1, 2, 4, 8, 16];
function pTubes() {
  const ctx = pPrep($('#pfl'), 282, 304);
  if (!V.power || V.selftest > 0) return;
  const fg = !V.standby ? (G.fg || freshGas()) : {mixer:0, total:0}, n2o = V.set.carrier === 1, o2ok = !(P && P.o2fail);
  const x = o2ok ? V.set.o2 : 21, f = fg.mixer || 0;
  const fO2 = n2o ? f * x / 100 : f * Math.max(0, x - 21) / 79, fOther = f - fO2;
  const T = 26, Bm = 250, pos = v => { let i = 0; while (i < P_TICKS.length - 2 && v > P_TICKS[i + 1]) i++; const a = P_TICKS[i], b = P_TICKS[i + 1]; return Bm - (i + clamp((v - a) / (b - a), 0, 1)) / (P_TICKS.length - 1) * (Bm - T); };
  const tube = (x0, name, v, colour) => {
    ctx.font = pFont(12); ctx.fillStyle = '#111'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    P_TICKS.forEach(tv => { ctx.fillText(String(tv), x0 - 5, pos(tv)); ctx.fillRect(x0 - 3, Math.round(pos(tv)), 3, 1); });
    ctx.fillStyle = '#aab3bd'; ctx.fillRect(x0, T - 6, 16, Bm - T + 6);
    ctx.fillStyle = colour; ctx.fillRect(x0, pos(v), 16, Bm - pos(v));
    ctx.strokeStyle = '#6f7b86'; ctx.strokeRect(x0 + 0.5, T - 5.5, 15, Bm - T + 5);
    ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.font = pFont(15); ctx.fillText(name, x0 + 6, 276);
  };
  tube(30, 'O2', fO2, '#fff'); tube(92, n2o ? 'N2O' : 'Air', fOther, n2o ? '#2aa7e0' : '#333');
  /* the economy bar */
  const lf = lowFlow(), bx = 232, bt = 22, bh = 226;
  ctx.fillStyle = '#e6c62f'; ctx.fillRect(bx, bt, 26, bh * 0.36); ctx.fillStyle = '#3f6b4a'; ctx.fillRect(bx, bt + bh * 0.36, 26, bh * 0.36); ctx.fillStyle = '#d9534f'; ctx.fillRect(bx, bt + bh * 0.72, 26, bh * 0.28);
  ctx.strokeStyle = '#6f7b86'; ctx.strokeRect(bx + 0.5, bt + 0.5, 25, bh - 1);
  if (!V.standby) { const y = bt + bh * (1 - clamp(lf.pos, 4, 96) / 100); ctx.fillStyle = '#111'; ctx.fillRect(bx + 8, y, 10, bt + bh - y); }
  ctx.fillStyle = '#111'; ctx.font = pFont(13, true); ctx.textAlign = 'right';
  ctx.fillText('surplus', bx - 6, bt + bh * 0.18); ctx.fillText('efficient', bx - 6, bt + bh * 0.54); ctx.fillText('deficit', bx - 6, bt + bh * 0.86);
  ctx.fillText('fresh-gas flow', 262, 276);
}
drawWaves = function () {
  const loops = V.gfx === 'loops', on = V.power && V.selftest <= 0 && !V.standby;
  CVL.style.display = loops && on ? 'block' : 'none';
  const ctx = pPrep($('#pcv'), 408, 346);
  pTubes();
  const pb = $('#pPawBar'); if (pb) pb.style.width = (on ? clamp((bufP[(bufIdx - 1 + NBUF) % NBUF] || 0) / 40, 0, 1) * 100 : 0) + '%';
  if (!on) return;
  let fmax = 0, cmax = 0, pmax = 0;
  for (let i = 0; i < NBUF; i++) { fmax = Math.max(fmax, Math.abs(bufF[i])); cmax = Math.max(cmax, bufC[i]); pmax = Math.max(pmax, bufP[i]); }
  const cTop = niceTop(cmax * 1.05, [5, 10]), fTop = niceTop(fmax * 1.05, [40, 80, 120, 160]), pTop = niceTop(pmax * 1.05, [20, 40, 60, 80]);
  if (loops) { drawLoops(); pWave(ctx, 232, 114, bufC, 0, cTop, [0, cTop / 2, cTop]); }
  else {
    pWave(ctx, 0, 114, bufC, 0, cTop, [0, cTop / 2, cTop]);
    pWave(ctx, 116, 114, bufF, -fTop, fTop, [-fTop, 0, fTop]);
    pWave(ctx, 232, 114, bufP, 0, pTop, [0, pTop / 2, pTop]);
  }
  if (win === 'trends' && winTab === 'graph') drawTrends();
};

/* ---------- the Education guide's "How do I..." in this machine's words ---------- */
TASKS.splice(0, TASKS.length,
  ['on', 'Switch on and check the machine'], ['man', 'Ventilate by hand (Man. Spont.)'], ['preox', 'Pre-oxygenate, or raise the oxygen fast'],
  ['setting', 'Change a setting'], ['vap', 'Give a volatile agent'], ['silence', 'Silence an alarm'],
  ['mode:SCMV', 'Change to the Volume mode'], ['mode:PCV+', 'Change to the Pressure mode'], ['mode:SPONT', 'Change to pressure support'],
  ['standby', 'Stop ventilating (Standby)']);
const pTaskSteps0 = taskSteps;
taskSteps = function (task) {
  const on = V.power && V.selftest <= 0;
  const S = [['Switch the machine on: press the On / Standby key at the right of the screen.', on, '#kPower']];
  if (task.startsWith('mode:') || task === 'man') {
    const g = task === 'man' ? 'MAN' : P_GROUP[task.slice(5)], name = {MAN:'Man. Spont.', VOL:'Vol. Mode', PRES:'Press. Mode', PS:'Press. Supp.'}[g];
    const cur = D ? D.mode : P_S.pend || V.mode, running = on && !V.standby && P_GROUP[V.mode] === g && !D;
    S.push([`Press the ${name} key under the screen: its lamp flashes.`, running || (on && P_GROUP[cur] === g && (!V.standby || !!P_S.pend)), '#pk' + g]);
    if (g !== 'MAN') S.push(['Check the settings along the bottom of the screen. To change one, press the key under it, turn the knob and press the knob.', running || (on && P_GROUP[cur] === g), null]);
    S.push(['Press the rotary knob to confirm: the lamp of the key stays on.', running, '#knob']);
    if (g === 'MAN') pTaskSteps0('man').slice(2).forEach(x => S.push(x));
    return S;
  }
  switch (task) {
    case 'preox':
      S.push(['Press the key under O2 (fresh gas, bottom left of the screen), turn the knob to 100, press the knob.', V.set.o2 >= 100, '[data-key="o2"]']);
      S.push(['Press the key under flow, turn it up to 8 to 10 L/min, press the knob. The circle fills with oxygen in a minute or two.', V.set.fgf >= 8, '[data-key="fgf"]']);
      S.push(['Or hold O2+ for a few seconds to fill the system with oxygen at once (it bypasses the vaporiser).', G.fio2 > 90, '#kFlush']);
      S.push(['Watch the O2 insp. and exp. values at the top left: aim for an expired O2 above 90%.', G.eto2 >= 90, '#pgas']);
      return S;
    case 'setting':
      S.push(['Press the key under the setting you want to change (or its label). It turns yellow.', !!E, '.tctl']);
      S.push(['Turn the rotary knob to the new value.', false, '#knob']);
      S.push(['Press the rotary knob to confirm. If you do not within 15 seconds, the change is dropped.', false, '#knob']);
      return S;
    case 'silence':
      S.push(['Read the alarm at the top of the screen and deal with its cause ("show all alarms" lists them all).', false, '#msgbar']);
      S.push(['Press the alarm silence key at the top right of the screen: the tones stop for 2 minutes.', V.audioPause > 0, '#kAudio']);
      return S;
  }
  return pTaskSteps0(task).map((x, i) => i === 0 ? S[0] : [x[0].replace('Open Tests...', 'Press the key beside "self test"').replace('in the gas field', 'at the top left of the screen').replace('xMAC', 'MAC'), x[1], x[2]]);
};
