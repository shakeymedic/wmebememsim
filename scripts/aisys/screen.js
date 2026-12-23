/* ======================= the third anaesthetic machine (model 'aisys') =======================
   Laid over the second machine by scripts/make-aisys.mjs. The arrangement of the screen follows a published
   photograph of the real machine's display [PH]; the keys, menus, mode names and ranges follow the manufacturer's
   user's reference manual [URM]. Everything is drawn here from scratch. Sizes, exact colours, and whatever is
   marked "the simulator's" below are not from either source. */

/* ---------- names and ranges ([URM] ventilation settings) ----------
   TV 20 to 1500 ml, RR 4 to 100 /min, Pinsp 5 to 60 cmH2O, Psupport off or 2 to 40, PEEP off or 4 to 30 (here 0
   to 30 in single steps: the simulator's), Pmax 12 to 100. */
Object.assign(CTRL.vt, {label:'TV', min:20, max:1500});
Object.assign(CTRL.rate, {label:'RR', unit:'/min'});
Object.assign(CTRL.peep, {max:30});
Object.assign(CTRL.ps, {label:'Psupport', max:40});
Object.assign(CTRL.pcab, {label:'Pinsp', min:5, max:60});
Object.assign(CTRL.o2, {label:'O2'});
/* this machine's own ranges, from the manual's specification pages (23 Dec 2026 review): total flow 200 ml/min to
   15 l/min, End of Breath 5 to 75% of the peak flow, Pmax 12 to 100 cmH2O. The trigger stays a pressure trigger and
   the rise a percentage here (the manual: a flow trigger of 0.2 to 10 l/min, and Rise Rate Auto or 1 to 10). */
Object.assign(CTRL.fgf, {label:'Total Flow', min:0.2, max:15});
Object.assign(CTRL.ets, {label:'End of Breath', min:5, max:75});
Object.assign(ALIM.phigh, {label:'Pmax', min:12});
Object.defineProperty(ALIM.phigh, 'max', {get:() => 100, enumerable:true, configurable:true});
Object.assign(CTRL.frise, {label:'Rise Rate'});
Object.assign(CTRL.fpause, {label:'Tpause'});
Object.assign(CTRL.ftrig, {label:'Trigger'});
Object.assign(CTRL.rrmin, {label:'Backup RR', unit:'/min'});
/* the long name of each mode on the Ventilator strip: "Synchronized Pressure Control Volume Guarantee" is on [PH];
   the others are worded to match it (the simulator's) */
const G_LONG = {SCMV:'Volume Control', 'PCV+':'Pressure Control', APVcmv:'Pressure Control Volume Guarantee', SIMV:'Synchronized Volume Control',
  'PSIMV+':'Synchronized Pressure Control', APVsimv:'Synchronized Pressure Control Volume Guarantee', SPONT:'Pressure Support with Backup'};
/* the quick keys of each mode, after Mode and before More Settings. SIMV PCV-VG shows TV, RR, Psupport and PEEP on
   [PH]; the manual lists TV, RR, I:E and PEEP for the volume mode. The others are the simulator's choice. */
const G_QUICK = {SCMV:['vt', 'rate', 'fie', 'peep'], 'PCV+':['pcab', 'rate', 'fie', 'peep'], APVcmv:['vt', 'rate', 'fie', 'peep'],
  SIMV:['vt', 'rate', 'ps', 'peep'], 'PSIMV+':['pcab', 'rate', 'ps', 'peep'], APVsimv:['vt', 'rate', 'ps', 'peep'], SPONT:['ps', 'rrmin', 'ets', 'peep'], MAN:[]};
const A_S = {lock:false};
V.agc = false;

/* ---------- the extra parts of the screen and the device ---------- */
const G_ICON = {
  bell:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 3l16 18" stroke="currentColor" stroke-width="2.4"/></svg>',
  cas:'<svg viewBox="0 0 30 22" width="28" height="20" aria-hidden="true"><path d="M2 16c4-9 8-9 11 0s8 9 11 0" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M24 4l5 4-5 4z" fill="currentColor"/></svg>',
  lock:'<svg viewBox="0 0 20 22" width="18" height="20" aria-hidden="true"><rect x="2" y="9" width="16" height="12" rx="2" fill="currentColor"/><path d="M5.5 9V6.5a4.5 4.5 0 0 1 9 0V9" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  home:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 12l9-8 9 8M6 10v10h4v-6h4v6h4V10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
};
(function buildThird() {
  const scr = $('#screen'), t1 = $('#t1');
  const add = (parent, tag, id, cls, html) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html) e.innerHTML = html; parent.appendChild(e); return e; };
  add($('#gfx'), 'canvas', 'gcv', 'gcv');
  $('#gfx').dataset.tip = 'Curves: airway pressure, flow and CO2 against time, with the ventilation mode named on the first. Top left is the airway pressure gauge; bottom left the pressure-volume loop of each breath.';
  add(scr, 'div', 'gkeys', 'gkeys');           /* the keys down the right edge of the screen */
  add(scr, 'div', 'gclk', 'gclk');             /* the clock */
  const lk = add(scr, 'button', 'glock', 'glock', G_ICON.lock + '<span>Screen locked</span>');
  lk.type = 'button'; lk.hidden = true; lk.setAttribute('aria-label', 'The screen is locked. Press the screen lock key under the screen to unlock it.');
  lk.addEventListener('click', e => { e.stopPropagation(); scrToast('The screen is locked: press the screen lock key under the screen.'); }, true);
  /* under the screen: four keys and the rotary control ([PH]; which key is which is from the manual's list of
     controls: audio pause, start or end case, screen lock, home. Their order is the simulator's.) */
  const row = add(t1, 'div', 'ghard', 'ghard');
  [['audio', G_ICON.bell, 'Audio pause: mutes the alarm sounds for two minutes. The alarm messages stay on the screen.', 'Audio pause'],
    ['case', G_ICON.cas, 'Start or end case: starts a case from Standby, or opens End Case while one is running.', 'Start or end case'],
    ['lock', G_ICON.lock, 'Screen lock: locks the touch screen so it can be wiped or is not changed by accident. Press again to unlock.', 'Screen lock'],
    ['home', G_ICON.home, 'Home: closes any menu and goes back to the curves.', 'Home']].forEach(([id, icon, tip, aria]) => {
    const b = add(row, 'button', 'gh_' + id, 'gh gh-' + id, icon);
    b.type = 'button'; b.dataset.tip = tip; b.setAttribute('aria-label', aria + ' key');
    b.addEventListener('click', () => gKey(id));
  });
  row.appendChild($('#knob'));
  $('#knob').dataset.tip = 'Rotary control: turn it to move between the keys on the screen or to change the value of the selected key, press it to confirm.';
  $('#manauto').dataset.tip = 'Bag / Vent switch: Bag is manual ventilation with the bag and the APL valve; Vent is the ventilation mode chosen on the screen.';
  $('#kPower').dataset.tip = 'On / Off: press to switch the machine on. In Standby, hold it for 3 seconds to switch off. To finish a case use End Case on the screen.';
})();

/* ---------- the keys ---------- */
function gKey(id) {
  if (!V.power || V.selftest > 0) return;
  /* the lock is for the touch screen: the keys under it still work (23 Dec 2026 review) */
  if (A_S.lock && !['lock', 'audio', 'home', 'case'].includes(id)) { scrToast('The screen is locked: press the screen lock key under the screen.'); return; }
  E = null;
  switch (id) {
    case 'audio': $('#kAudio').click(); break;
    case 'alarm': flowKey('profile'); break;
    case 'autolim': autoLimits(); break;
    case 'system': flowKey('menu'); break;
    /* Next Page: on the machine it turns the page of the number fields; here it turns between the curves, the
       short trends and the gas supply pressures (the simulator's) */
    case 'next': flowAct('ftab', {wave:'trend', trend:'gasp'}[V.ftab] || 'wave'); break;
    case 'trends': flowKey('trends'); break;
    case 'spiro': flowAct('ftab', V.ftab === 'loops' ? 'wave' : 'loops'); break;
    /* Procedures: the manual lists Pause Gas Flow, Cardiac Bypass, Vital Capacity and Cycling. Here the key opens
       the stepwise recruitment manoeuvre this simulator already has (the simulator's). */
    case 'proc': flowAct('ftab', V.ftab === 'rm' ? 'wave' : 'rm'); break;
    case 'timer': flowKey('timer'); break;
    case 'case': flowKey(V.standby ? 'start' : 'end'); break;
    case 'lock': A_S.lock = !A_S.lock; $('#glock').hidden = !A_S.lock; $('#gh_lock').classList.toggle('lit', A_S.lock); logEvent(A_S.lock ? 'Screen locked' : 'Screen unlocked', 'info'); break;
    case 'home': flowKey('home'); break;
  }
}
/* a locked screen: the rotary control changes nothing either */
const aTurn0 = turn, aPress0 = pressKnob;
turn = function (dir) { if (A_S.lock) { scrToast('The screen is locked: press the screen lock key under the screen.'); return; } aTurn0(dir); };
pressKnob = function () { if (A_S.lock) { scrToast('The screen is locked: press the screen lock key under the screen.'); return; } aPress0(); };
/* the synchronised volume-guarantee mode is on this machine's list, and the backup of the support mode cannot be switched off */
AUTO_MODES.push('APVsimv');
F_MODE.APVsimv = {main:['peep', 'rate', 'vt'], groups:[['Basic', ['peep', 'rate', 'vt', 'ps']], ['I:E', ['fie', 'frise']], ['Trigger', ['ftrig', 'ets']]]};
MODE_LONG.APVsimv = 'SIMV PCV-VG: Synchronized Volume Guarantee';
MODE_TIP_F.APVsimv = 'Pressure-regulated breaths that deliver the set tidal volume at the SIMV rate, timed with the patient; the breaths they take in between get pressure support.';
CTRL.rrmin.off0 = false;
const flowActF = flowAct;
flowAct = function (what, arg) {
  if (what === 'gkey') return gKey(arg);
  if (what === 'gbal') { if (FS.gas) { FS.gas.bal = arg === '1' || arg === 1 ? 1 : 0; renderWindow(); } return; }
  if (what === 'pick' && arg === 'MAN') { scrToast('Manual ventilation is chosen with the Bag / Vent switch beside the APL valve.'); return; }
  if ((what === 'gsel' && arg === 'agc') || what === 'agcset') { scrToast('This machine has no automatic gas control: set the fresh gas and the agent with the quick keys.'); return; }
  return flowActF(what, arg);
};
const G_KEYS = [['audio', 'Audio<br>Pause', 'Audio Pause: mutes the alarm sounds for two minutes.'], ['alarm', 'Alarm<br>Setup', 'Alarm Setup: the alarm limits, the alarm history and the alarm volume.'],
  ['autolim', 'Auto<br>Limits', 'Auto Limits: sets the minute volume and pressure limits around the values measured now.'], ['system', 'System<br>Setup', 'System Setup: the checkout, the patient, the screen and the system settings.'],
  ['next', 'Next<br>Page', 'Next Page: turns between the curves, the short trends and the gas supply pressures.'], ['trends', 'Trends', 'Trends: how the measured values have changed over the case.'],
  ['spiro', 'Spirometry', 'Spirometry: the pressure-volume and flow-volume loops of each breath, full size.'], ['proc', 'Procedures', 'Procedures: the stepwise lung recruitment manoeuvre.'],
  ['timer', '', 'Timer: starts and stops the timer. Reset it from System Setup or by ending the case.'], ['case', '', 'Start Case from Standby; End Case while a case is running.']];
function renderGKeys() {
  const el = $('#gkeys'), on = V.power && V.selftest <= 0;
  el.style.visibility = $('#gclk').style.visibility = on ? '' : 'hidden';
  if (!on) return;
  const tm = V.timer || {t:0}, ap = V.audioPause > 0;
  el.innerHTML = G_KEYS.map(([id, label, tip]) => {
    let lb = label, cls = 'gk gk-' + id;
    if (id === 'audio' && ap) { lb = 'Audio Pause<br><b>' + two(V.audioPause / 60) + ':' + two(V.audioPause % 60) + '</b>'; cls += ' on'; }
    if (id === 'timer') { lb = (tm.on ? 'Stop' : 'Start') + '<br><b>' + hmsStr(tm.t) + '</b>'; if (tm.on) cls += ' on'; }
    if (id === 'case') { lb = V.standby ? 'Start<br>Case' : 'End<br>Case'; }
    if ((id === 'spiro' && V.ftab === 'loops') || (id === 'proc' && V.ftab === 'rm') || (id === 'trends' && win === 'trends') || (id === 'alarm' && win === 'profile') || (id === 'system' && win === 'menu')) cls += ' on';
    return `<button class="${cls}" data-kf data-fl="gkey:${id}" data-tip="${esc(tip)}">${lb}</button>`;
  }).join('');
  $('#gclk').textContent = wallClock();
}
const renderModeNameF = renderModeName;
renderModeName = function () { renderModeNameF(); renderGKeys(); };

/* ---------- the quick keys along the bottom ([PH]) ---------- */
renderRcol = function () {
  const tb = $('#tbar');
  if (!V.power || V.selftest > 0) { tb.hidden = true; $('#fadj').hidden = true; return; }
  tb.hidden = false;
  const man = V.mode === 'MAN', mode = man ? V.autoMode : V.mode, s = V.set, run = !V.standby && !man;
  $('#fgctl').innerHTML = `<div class="gttl"><b>Fresh Gas:</b> ${s.carrier === 1 ? 'O2+N2O' : 'O2+Air'}</div>`
    + ['o2', 'fgf', 'agent'].map(k => ctlHTML(k, 'ctrl', s[k], mode)).join('')
    + `<button class="gq" data-kf data-fl="gas" data-tip="Gas Setup: the balance gas and which vaporiser is in use.">Gas<br>Setup</button>`;
  const ti = 60 / Math.max(1, s.rate) * (s.fie / (1 + s.fie));
  $('#rcol').innerHTML = `<div class="gttl"><b>Ventilator ${run ? 'On' : 'Off'}:</b> ${man && !V.standby ? 'Bag' : esc(G_LONG[mode] || '')}${run && mode !== 'SPONT' && Number.isFinite(ti) ? ', Tinsp=' + ti.toFixed(1) + 's' : ''}</div>`
    + `<button class="gq mode" data-kf data-fl="selmode" data-tip="Mode: the ventilation mode. Touch to choose another." aria-label="Ventilation mode ${esc(mName(mode))}"><span class="lb">Mode</span><span class="v">${esc(mName(mode))}</span></button>`
    + (G_QUICK[mode] || []).map(k => ctlHTML(k, 'ctrl', s[k], mode, {lock:RM.on && (k === 'peep' || k === 'pcab'), dim:man})).join('')
    + `<button class="gq" data-kf data-fl="vset" data-tip="More Settings: all the settings of the ${man ? 'preset' : 'present'} ventilation mode.">More<br>Settings</button>`;
  $('#tabs').innerHTML = '';
  $('#rcol').classList.toggle('voff', !run);
  const adj = $('#fadj'), show = !!E;
  adj.hidden = !show;
  if (show) {
    const d = defFor(E.scope, E.key), left = Math.max(0, Math.ceil(EDIT_TIMEOUT_S - (B.now - E.t0)));
    $('#faName').textContent = (E.scope === 'lim' ? limLabel(E.key) : labelFor(E.key, D ? D.mode : mode)) + ' · ' + left + ' s';
    $('#faVal').textContent = valStr(E.scope, E.key, E.val) + (d.unit ? ' ' + d.unit : '');
  }
};

/* ---------- the numbers ([PH]): Paw, Flow and CO2 beside their curves; Resp, Agent and Gases along the bottom.
   Pressure is yellow, flow and volume green, CO2 white, oxygen green, each agent its own colour. ---------- */
renderMMP = function () {
  const el = $('#mmps');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; $('#smp').innerHTML = ''; return; }
  const sb = V.standby, L = V.lim, pri = {};
  topAlarms().forEach(a => { if (a.f && !pri[a.f]) pri[a.f] = a.p; });
  const al = k => pri[k] ? ' al-' + pri[k] : '';
  const lim = (v, max, dp) => v > max || v <= 0 ? '--' : fmt(v, dp || 0);
  const et = etco2kPa(), moving = !sb && B.now - B.lastStart < 12 && !G.ySealed && !P.disc;
  const x = (v, dp) => sb ? '--' : nv(v, dp);
  const lp = sb ? {} : loopParams();
  const seen = agentsSeen(), cur = agentKey(), list = seen.length ? seen : (V.set.agent >= 0 ? [cur] : []);
  const mac = xMAC(), showMac = !sb && moving && (mac > 0.05 || list.length);
  let ag = list.slice(0, 2).map(a => `<div class="ar" style="--gc:${AGENTS[a].colour}"><span>${esc(AGENTS[a].short)}</span><b>${sb || !moving ? '--' : fmt(G.ag[a].et, 1)}</b><b>${sb ? '--' : fmt(G.ag[a].fi, 1)}</b></div>`).join('');
  if (!ag) ag = '<div class="ar none"><span>Agent</span><b>--</b><b>--</b></div>';
  const n2o = G.fin2o > 0.5 || G.etn2o > 0.5 || V.set.carrier === 1;
  el.innerHTML =
    `<div class="gb paw"><div class="gt">Paw <small>cmH2O</small><i>${lim(L.phigh, 200)}</i></div><span class="s1">Ppeak</span><b class="big ye${al('pip')}">${x(M.ppeak)}</b><span class="s2">Pmean</span><b class="m2 ye">${x(M.pmean)}</b><span class="s3">PEEP</span><b class="m3 ye${al('peep')}">${V.mode === 'MAN' && !sb ? '--' : x(M.peep)}</b></div>`
    + `<div class="gb flw"><div class="gt">Flow <small>l/min</small><i>${lim(L.mvlow, 1e9, 1)} / ${lim(L.mvhigh, ALIM.mvhigh.max, 1)}</i></div><span class="s1">MV</span><b class="big gn${al('mv')}">${x(M.mv, 1)}</b><span class="s2">TVexp <small>ml</small></span><b class="m2 gn${al('vt')}">${x(M.vte)}</b><span class="s3">RRspont</span><b class="m3 gn">${x(M.fspont)}</b></div>`
    + `<div class="gb co2"><div class="gt">CO2 <small>kPa</small><i>${lim(L.etco2low, 1e9, 1)} / ${lim(L.etco2high, ALIM.etco2high.max, 1)}</i></div><span class="s1">Et</span><b class="big wh${al('co2')}">${et === null || !moving ? '--' : fmt(et, 1)}</b><span class="s2">Fi</span><b class="m2 wh">${et === null || sb ? '--' : fmt(Math.round((G.ico2 || 0) * 10) / 10, 1)}</b></div>`
    + `<div class="gb rsp"><div class="gt">Resp</div><span class="s1">RR <small>/min</small></span><b class="mid wh">${x(M.ftot)}</b><span class="s2">Compl <small>ml/cmH2O</small></span><b class="mid2 ye">${sb ? '--' : nv(lp.c)}</b></div>`
    + `<div class="gb agt${al('ag')}"><div class="gt">Agent <small>%</small><i>Et&nbsp;&nbsp;&nbsp;Fi</i></div>${ag}<div class="mc2${al('mac')}" data-tip="MAC: the end-tidal agents and N2O added together as multiples of the MAC for the patient's age."><span>MAC <small>${patientAge()} y</small></span><b>${showMac ? fmt(mac, 1) : '--'}</b></div></div>`
    + `<div class="gb gas"><div class="gt">Gases <small>%</small><i>Et&nbsp;&nbsp;&nbsp;Fi</i></div><div class="ar o2${al('o2')}"><span>O2</span><b>${moving ? nv(G.eto2) : '--'}</b><b>${x(G.fio2)}</b></div>${n2o ? `<div class="ar n2o"><span>N2O</span><b>${moving ? nv(G.etn2o) : '--'}</b><b>${x(G.fin2o)}</b></div>` : ''}<i class="gl2">${lim(L.o2low, 1e9)} / ${L.o2high > ALIM.o2high.max ? '--' : fmt(L.o2high, 0)}</i></div>`;
  renderSMP(pri);
};
/* the left of the screen under the pressure gauge ([PH]): the total flow tube, the agent bar, and the flows in
   figures. The liquid agent used an hour is worked out from the fresh gas flow and the setting. [PH] also shows
   the cost an hour, which is left out. */
renderSMP = function () {
  const el = $('#smp');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const sb = V.standby, fg = G.fg || freshGas(), n2o = V.set.carrier === 1, cur = agentKey();
  const tot = sb ? 0 : fg.total, fO2 = sb ? 0 : fg.mixer * V.set.o2 / 100, fB = sb ? 0 : fg.mixer - fO2;
  const vap = sb ? 0 : Math.max(0, V.vap), mlh = (sb || evOn('vapempty') ? 0 : fg.mixer) * vap / 100 * 60 * 1000 / AGENTS[cur].liq;   /* the flush bypasses the vaporiser; an empty one uses nothing */
  const y = f => clamp(f <= 1 ? f * 30 : f <= 5 ? 30 + (f - 1) * 8.75 : f <= 10 ? 65 + (f - 5) * 4 : 85 + (f - 10) * 1.5, 0, 100);
  el.innerHTML = `<div class="gh2"><span>Total Flow<small>l/min</small></span><span>Agent</span></div>`
    + `<div class="tube" data-tip="Total flow: the fresh gas going into the breathing system, in litres a minute. The lower part of the scale is stretched so low flows can be read."><div class="sc">${[15, 10, 5, 2, 1, 0.5].map(v => `<i style="bottom:${y(v)}%">${v}</i>`).join('')}</div><div class="col"><i style="height:${y(tot)}%"></i><em style="bottom:${y(fO2)}%"></em></div><b class="tv">${fmt(tot, 2)}</b></div>`
    + `<div class="abar" style="--gc:${AGENTS[cur].colour}" data-tip="Agent: how far the vaporiser is open, and the liquid agent it is using an hour."><div class="col"><i style="height:${clamp(vap / AGENTS[cur].max * 100, 0, 100)}%"></i></div></div>`
    + `<div class="gf"><span>O2 <small>l/min</small></span><b>${fmt(fO2, 2)}</b></div><div class="gf"><span>${n2o ? 'N2O' : 'Air'} <small>l/min</small></span><b>${fmt(fB, 2)}</b></div>`
    + `<div class="gf ag" style="--gc:${AGENTS[cur].colour}"><span>${esc(AGENTS[cur].short)} <small>ml/h</small></span><b>${vap > 0 && mlh > 0 ? fmt(mlh, 0) : '--'}</b></div>`;
};

/* ---------- the top of the screen and the hardware ---------- */
/* alarm messages: boxes along the top, the most urgent at the left (red is high, yellow medium, blue low), and a
   blue reminder while the checkout has not been done (the photograph of the machine in Standby). Four boxes is
   the simulator's limit. */
renderAlarmBar = function () {
  const bar = $('#msgbar');
  if (!V.power || V.selftest > 0) { bar.innerHTML = ''; bar.hidden = true; return; }
  const list = topAlarms(), note = V.standby && !scoPassed();
  bar.hidden = !list.length && !note;
  bar.dataset.tip = 'Alarm messages, the most urgent at the left: red is high priority, yellow medium, blue low. Touch to see what each means and what to check.';
  bar.setAttribute('data-fl', 'log'); bar.removeAttribute('data-open');
  bar.innerHTML = list.slice(0, 4).map(a => `<span class="af ${a.p}">${esc(a.t)}</span>`).join('') + (list.length > 4 ? `<span class="af more">+${list.length - 4}</span>` : '') + (note ? '<span class="af note">Please Do Checkout</span>' : '');
  $('#lamp').className = 't1-lamp' + (list.length ? ' ' + list[0].p : '');
};
const renderHWF = renderHW;
renderHW = function () {
  renderHWF();
  const man = V.mode === 'MAN', sw = $('#manauto');
  sw.setAttribute('aria-label', 'Bag / Vent switch, now at ' + (man ? 'Bag' : 'Vent'));
  sw.innerHTML = `<span class="${man ? 'on' : ''}">Bag</span><span class="${man ? '' : 'on'}">Vent</span>`;
  $('#gh_audio').classList.toggle('lit', V.power && V.selftest <= 0 && V.audioPause > 0);
};
const renderStandbyPageF = renderStandbyPage;
renderStandbyPage = function () {
  renderStandbyPageF();
  const top = $('#sbpage .sb-top span'); if (top) top.textContent = 'PRESS “START CASE” TO START';
};

/* ---------- the curves ([PH]): pressure in white with the mode named on it, flow in green, CO2 in white; the
   pressure gauge top left and the pressure-volume loop bottom left ---------- */
const A_CV = $('#gcv'), A_W = 640, A_H = 612, A_X = 204;
const A_COL = {p:'#e9e9e2', f:'#35e06b', c:'#f2f2f2', ye:'#f4e64a', grid:'#3b3b3b', txt:'#b9b9b9'};
function gWave(ctx, y0, h, buf, lo, hi, colour, name) {
  const L = A_X + 30, R = A_W - 4, T = y0 + 12, Bm = y0 + h - 8;
  const Y = v => Bm - (clamp(v, lo, hi) - lo) / (hi - lo) * (Bm - T);
  ctx.fillStyle = A_COL.txt; ctx.font = ffont(11); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(name, L + 6, y0 + 8); ctx.textAlign = 'right'; ctx.fillText(String(hi), L - 4, T); ctx.fillText(String(lo), L - 4, Bm);
  if (lo < 0) ctx.fillText('0', L - 4, Y(0));
  ctx.strokeStyle = A_COL.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, Y(0) + 0.5); ctx.lineTo(R, Y(0) + 0.5); ctx.moveTo(A_X, y0 + h - 0.5); ctx.lineTo(A_W, y0 + h - 0.5); ctx.stroke();
  const gap = Math.round(0.4 / SAMPLE_DT);
  ctx.strokeStyle = colour; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.beginPath();
  let pen = false;
  for (let i = 0; i < NBUF; i++) {
    const ahead = (i - bufIdx + NBUF) % NBUF;
    if (ahead < gap) { pen = false; continue; }
    const xx = L + i / (NBUF - 1) * (R - L), yy = Y(buf[i]);
    if (pen) ctx.lineTo(xx, yy); else { ctx.moveTo(xx, yy); pen = true; }
  }
  ctx.stroke();
}
/* the airway pressure gauge: an arc from -20 to 100 cmH2O with the pressure now as a yellow bar along it and the
   upper limit as a red mark ([PH] shows the arc and its scale; the red mark is the simulator's) */
function gGauge(ctx) {
  const cx = 100, cy = 104, r = 66, a0 = Math.PI * 0.85, a1 = Math.PI * 2.15, A = v => a0 + (clamp(v, -20, 100) + 20) / 120 * (a1 - a0);
  ctx.lineCap = 'butt'; ctx.strokeStyle = '#4a4a4a'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
  const p = bufP[(bufIdx - 1 + NBUF) % NBUF] || 0;
  ctx.strokeStyle = A_COL.ye; ctx.beginPath(); ctx.arc(cx, cy, r, A(0), A(Math.max(0.5, p))); ctx.stroke();
  ctx.strokeStyle = '#e23b2e'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(cx, cy, r, A(V.lim.phigh) - 0.02, A(V.lim.phigh) + 0.02); ctx.stroke();
  ctx.fillStyle = A_COL.txt; ctx.font = ffont(10); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [-20, 0, 20, 40, 60, 80, 100].forEach(v => { const a = A(v); ctx.fillText(String(v), cx + Math.cos(a) * (r + 17), cy + Math.sin(a) * (r + 15)); });
  ctx.fillStyle = '#fff'; ctx.font = ffont(13, true); ctx.fillText('Paw', cx, cy - 6); ctx.font = ffont(10); ctx.fillStyle = A_COL.txt; ctx.fillText('cmH2O', cx, cy + 9);
}
function gLoop(ctx, x0, y0, w, h) {
  const all = [LOOP.cur].concat(LOOP.prev);
  let vmax = 0; all.forEach(l => l.forEach(q => { if (q[1] > vmax) vmax = q[1]; }));
  const pTop = niceTop(Math.max(20, (M.ppeak || 0) + 4), [20, 30, 40, 60, 80, 120]), vTop = niceTop(vmax * 1.08, [100, 250, 500, 750, 1000, 1500, 2000]);
  const L = x0 + 34, R = x0 + w - 8, T = y0 + 14, Bm = y0 + h - 18;
  const X = v => L + clamp(v, 0, pTop) / pTop * (R - L), Y = v => Bm - clamp(v, 0, vTop) / vTop * (Bm - T);
  ctx.strokeStyle = '#6a6a6a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L + 0.5, T); ctx.lineTo(L + 0.5, Bm + 0.5); ctx.lineTo(R, Bm + 0.5); ctx.stroke();
  ctx.fillStyle = A_COL.txt; ctx.font = ffont(10); ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.fillText(String(vTop), L - 3, T + 2); ctx.fillText('Vol', L - 3, T + 16); ctx.fillText('ml', L - 3, T + 28);
  ctx.textAlign = 'center'; ctx.fillText('0', L, Bm + 10); ctx.fillText(String(pTop), R - 6, Bm + 10); ctx.fillText('Paw cmH2O', (L + R) / 2, Bm + 10);
  const trace = (pts, a) => { if (!pts || pts.length < 2) return; ctx.globalAlpha = a; ctx.strokeStyle = A_COL.ye; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((q, i) => { const xx = X(q[0]), yy = Y(q[1]); if (i) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy); }); ctx.stroke(); ctx.globalAlpha = 1; };
  trace(LOOP.prev[0], LOOP.cur.length > 8 ? 0.55 : 1); if (LOOP.cur.length > 8) trace(LOOP.cur, 1);
}
const drawWavesF = drawWaves;
drawWaves = function () {
  drawWavesF();   /* the second machine's own canvas (not shown here) and its Trends window */
  const on = V.power && V.selftest <= 0 && !V.standby;
  if (!on) { if (A_CV.width) A_CV.getContext('2d').clearRect(0, 0, A_CV.width, A_CV.height); return; }
  const ctx = fctx(A_CV, A_W, A_H);
  gGauge(ctx);
  if (V.ftab !== 'wave') {
    /* the other pages (short trends, the loops full size, gas supply, recruitment) are the second machine's
       drawings, fitted into this machine's curve area */
    const w = A_W - A_X - 4, h = w * FH / FW;
    ctx.drawImage(FCV, 0, 0, FCV.width, FCV.height, A_X + 2, 4, w, h);
    return;
  }
  const h = 143;
  gWave(ctx, 0, h, bufP, -5, niceTop(Math.max(V.lim.phigh * 0.5, bufMax(bufP) + 3), [20, 30, 40, 60, 80, 120]), A_COL.p, 'Paw');
  const fTop = niceTop(bufMax(bufF, true) * 1.05, [20, 30, 40, 60, 90, 120, 180]);
  gWave(ctx, h, h, bufF, -fTop, fTop, A_COL.f, 'Flow');
  gWave(ctx, 2 * h, h, bufC, 0, niceTop(bufMax(bufC) * 1.1, [6, 8, 10, 12]), A_COL.c, 'CO2');
  /* the mode, named in the middle of the pressure curve */
  ctx.fillStyle = '#bdbdbd'; ctx.font = ffont(15, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(mName(V.mode), A_X + (A_W - A_X) / 2, 16);
  gLoop(ctx, A_X, 3 * h + 4, 190, A_H - 3 * h - 6);
};

/* ---------- this machine's alarm messages (23 Dec 2026, Jake: look up the real wording) ----------
   The message names and priorities are from the list of alarms in the machine's user's reference manual, read on
   23 Dec 2026 through a web copy of it (an automatic reader's extract of each page, not seen as an image, so a
   split message or a mispaired priority is possible). When each one comes on is the simulator's rule, as before.
   Not in that list, so the simulator's own: "Battery low". */
(function thirdMachineAlarms() {
  const say = (id, t, p) => { if (!ALARMS[id]) return;
    Object.defineProperty(ALARMS[id], 't', {get: typeof t === 'function' ? t : () => t, enumerable:true, configurable:true});
    Object.defineProperty(ALARMS[id], 'p', {get: typeof p === 'function' ? p : () => p, enumerable:true, configurable:true}); };
  const ag = () => ({sev:'Sev', iso:'Iso', des:'Des'})[agentKey()] || 'Sev';
  say('phigh', 'Ppeak high', 'hi');
  say('pcont', 'PEEP high. Blockage?', 'hi');
  say('plimit', () => ['APVcmv', 'APVsimv'].includes(V.mode) ? 'Pressure limit reached' : 'TV not achieved', () => ['APVcmv', 'APVsimv'].includes(V.mode) ? 'med' : 'low');
  say('plow', 'Ppeak low. Leak?', 'med');
  say('apnea', 'Apnea', 'med');
  say('apnea2', 'Apnea >120 s', 'hi');
  APNEA2_AFTER = () => Math.max(30, 120 - V.lim.apnoea);   // so the message is true when it comes
  say('apvent', 'Backup Mode active', 'low');
  say('mvlow', 'MVexp low', 'med'); say('mvhigh', 'MVexp high', 'med');
  say('inco2', 'FiCO2 high. Absorbent OK?', 'hi');
  say('o2low', 'FiO2 low', 'hi'); say('o2high', 'FiO2 high', 'med');
  say('etco2high', 'EtCO2 high', 'hi'); say('etco2low', 'EtCO2 low', 'med');
  say('xmachigh', () => 'Et' + ag() + ' high', 'med'); say('xmachigh2', () => 'Et' + ag() + ' high', 'hi');
  say('xmaclow', () => 'Et' + ag() + ' low', 'low'); say('xmaclow2', () => 'Et' + ag() + ' low', 'low');
  say('agent2', 'Agent mixture', 'low');
  say('fglow', 'Unable to drive bellows', 'low');
  say('nofg', 'No fresh gas flow!', 'hi');
  say('o2fail', 'O2 supply pressure low', 'hi');
  say('mains', 'Plug in power cable. On battery.', 'med');
  say('battmed', 'Battery low', 'med');
  say('batthi', 'System shutdown', 'hi'); say('battdead', 'System shutdown', 'hi');
})();
