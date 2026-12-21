/* ======================= the second anaesthetic machine (model 'flow') =======================
   Laid over the first machine's code by scripts/make-flow.mjs. [UM] is the manufacturer's user's manual, version
   4.2 (pages 1 to 100 were available); [SG] is the family's short guide (MX-8935, 2023). Anything not marked with
   one of them is the simulator's own choice. */

/* ---------- names, ranges and the two extra pads ---------- */
/* [UM] pp. 96-100: tidal volume 100 to 2000 mL (adult), respiratory rate 4 to 100, PEEP 0 to 50, PC and PS above
   PEEP, T pause 0 to 30%, insp. cycle off 1 to 70%. Steps, the Ti range, the trigger, T insp. rise in seconds and
   the fresh gas flow range are the simulator's (the first machine's). Start values are not in the pages available:
   the first machine's are kept, with PC above PEEP 12. */
Object.assign(CTRL.vt, {label:'Tidal volume', min:100, max:2000});
Object.assign(CTRL.rate, {label:'Resp. rate', min:4, max:100});
Object.assign(CTRL.ti, {label:'Ti'});
Object.assign(CTRL.peep, {label:'PEEP', min:0, max:50, tip:'The pressure kept in the lungs at the end of breathing out.'}); delete CTRL.peep.off0;
Object.assign(CTRL.ps, {label:'PS above PEEP', tip:'Pressure support above PEEP for the breaths the patient triggers. Off means no support.'});
Object.assign(CTRL.ets, {label:'Insp. cycle off', min:5, max:70});
Object.assign(CTRL.pramp, {label:'T insp. rise'});
Object.assign(CTRL.pause, {label:'T pause', max:30});
Object.assign(CTRL.rrmin, {label:'Backup RR', tip:'Pressure Support with backup: if the patient breathes more slowly than this, the machine gives pressure-controlled breaths at this rate.'});
Object.assign(CTRL.o2, {label:'O2 conc.', tip:'The oxygen concentration of the fresh gas. With O2/N2O it cannot be set below 28%.'});
Object.assign(CTRL.fgf, {label:'Fresh gas flow'});
Object.assign(CTRL.carrier, {label:'Gas mix', names:['O2/Air', 'O2/N2O'], tip:'The gas mixture of the fresh gas: oxygen with air, or oxygen with nitrous oxide (N2O).'});
CTRL.pcab = {label:'PC above PEEP', unit:'cmH2O', min:1, max:80, step:1, tip:'The pressure each pressure-controlled breath adds on top of PEEP. The volume it gives depends on the lungs, so watch the tidal volume.'};
/* [UM] p. 81: isoflurane 0.3 to 5%, sevoflurane 0.3 to 8%, desflurane 1.0 to 18%, and Off */
CTRL.agent = {label:'Agent', unit:'%', min:0.3, max:8, step:0.1, dp:1, off0:true, tip:'The agent concentration the electronic vaporiser adds to the fresh gas. How fast it reaches the patient depends on the fresh gas flow: watch the end-tidal value and MAC.'};
FG.length = 0; FG.push('carrier', 'fgf', 'o2', 'agent');   /* the gas pads, in the manual's order ([UM] p. 79) */
DEFAULT_SET.pcab = 12; DEFAULT_SET.agent = 0;
SAVE_KEYS.push('autoMode');
TEST_NAME.sys = 'System checkout'; TEST_NAME.leak = 'Leakage test';
Object.keys(ALARMS).forEach(k => { ALARMS[k].t = ALARMS[k].t.replace(/xMAC/g, 'MAC'); if (HELP[k]) HELP[k] = HELP[k].replace(/xMAC/g, 'MAC').replace(/vaporiser dial/g, 'agent concentration'); });
/* the automatic modes that can be chosen ([UM] p. 87 and the tables on pp. 96-100) */
const AUTO_MODES = ['SCMV', 'PCV+', 'APVcmv', 'SPONT', 'SIMV', 'PSIMV+'];
const MODE_TIP_F = {
  SCMV:'Every breath delivers the set tidal volume with a constant flow. The pressure depends on the lungs; the upper pressure limit cuts a breath short.',
  'PCV+':'Every breath adds the set pressure on top of PEEP for the inspiratory time. The volume depends on the lungs.',
  APVcmv:'Pressure-regulated volume control: the set tidal volume every breath, with the lowest pressure that achieves it.',
  SPONT:'The patient triggers every breath and gets the set pressure support above PEEP. A backup rate gives breaths if they stop breathing.',
  SIMV:'Volume-controlled breaths at the SIMV rate, timed with the patient; the breaths they take in between get pressure support.',
  'PSIMV+':'Pressure-controlled breaths at the SIMV rate, timed with the patient; the breaths they take in between get pressure support.'
};
ctrlDef = function (key, mk, src) {
  const d = CTRL[key], s = src || V.set;
  if (!d) return d;
  if (key === 'agent') { const a = AGENTS[agentKey()]; return {...d, label:a.name, min:agentKey() === 'des' ? 1 : 0.3, max:a.max}; }
  if (key === 'o2') return {...d, min:s.carrier === 1 ? 28 : 21};
  if (key === 'ps' || key === 'pcab') return {...d, max:80 - (s.peep || 0)};
  return d;
};
/* PC above PEEP is what is set; the engine works with the total pressure */
keepDependent = function (s) {
  const pe = s.peep || 0;
  if (!Number.isFinite(s.pcab)) s.pcab = clamp((s.pinsp || 15) - pe, 1, 80);
  if (s.pcab > 80 - pe) s.pcab = 80 - pe;
  s.pinsp = pe + s.pcab;
  if (s.ps > 80 - pe) s.ps = 80 - pe;
  if (s.carrier === 1 && s.o2 < 28) s.o2 = 28;
};

/* ---------- keeping the pads, the vaporiser and the MAN/AUTO switch in step ----------
   The scenario, a reload or the facilitator can change the engine's own values (the total pressure, the
   vaporiser's output, the mode): whichever side changed last wins. */
const FL = {pinsp:null, vap:null, selftest:0, o2T:0};
function flowSync(dt) {
  const s = V.set, pe = s.peep || 0;
  if (!Number.isFinite(s.agent)) s.agent = V.vap;
  if (V.vap !== FL.vap && V.vap !== s.agent) { s.agent = V.vap; if (!E) renderRcol(); }
  else if (s.agent !== V.vap) { setVap(s.agent); s.agent = V.vap; if (!E) renderRcol(); }
  FL.vap = V.vap;
  if (!Number.isFinite(s.pcab)) s.pcab = clamp((s.pinsp || 15) - pe, 1, 80);
  if (s.pinsp !== pe + s.pcab) { if (FL.pinsp !== null && s.pinsp !== FL.pinsp) s.pcab = clamp(s.pinsp - pe, 1, 80); s.pinsp = pe + s.pcab; }
  FL.pinsp = s.pinsp;
  s.pmax = clamp(V.lim.phigh, 10, 80);   /* no separate Pmax here: the upper pressure limit ends the breath */
  if (V.mode !== 'MAN' && AUTO_MODES.includes(V.mode)) V.autoMode = V.mode;
  if (!AUTO_MODES.includes(V.autoMode)) V.autoMode = 'SCMV';
  if (D && win === 'modes') D.t0 = B.now;   /* the mode window does not time out while it is open */
  /* a prompt to do the System checkout when the machine has started ([SG] p. 4) */
  if (FL.selftest > 0 && V.selftest <= 0 && V.power && V.standby && V.tests.sys !== 'ok') openWin('tests');
  FL.selftest = V.selftest;
  o2Guard(dt);
}
/* The O2 guard ([SG] p. 18): an inspired oxygen below about 20.5% for more than 20 s sets the gas mix to O2/Air
   and raises the fresh gas flow and its oxygen. The values it sets are not in the guide: 60% and at least 4 L/min
   here are the simulator's. The safety flush (below about 17.5%) is not simulated. */
function o2Guard(dt) {
  if (!V.power || V.standby || V.selftest > 0 || !(G.fio2 < 20.5) || B.now - B.lastStart > 12) { FL.o2T = 0; return; }
  FL.o2T += dt;
  if (FL.o2T < 20) return;
  FL.o2T = 0;
  V.set.carrier = 0; V.set.o2 = Math.max(V.set.o2, 60); V.set.fgf = Math.max(V.set.fgf, 4);
  logEvent('O2 guard: inspired oxygen low, so the gas mix was set to O2/Air, O2 ' + V.set.o2 + '%, fresh gas flow ' + valStr('ctrl', 'fgf', V.set.fgf) + ' L/min', 'med');
  scrToast('O2 guard: the inspired oxygen was too low. Gas mix, O2 concentration and fresh gas flow have been changed. Check them.');
  renderAll();
}
const advanceA = advance;
advance = function (dt) { advanceA(dt); flowSync(dt); };
const deviceDefaultsA = deviceDefaults;
deviceDefaults = function () { deviceDefaultsA(); V.set.pcab = DEFAULT_SET.pcab; V.set.agent = 0; V.autoMode = 'SCMV'; FL.pinsp = null; FL.vap = null; keepDependent(V.set); };

/* ---------- touch pads: touch, change, touch again to confirm ([UM] p. 22; 20 s, then it reverts) ---------- */
selectControl = function (scope, key) {
  if (E && E.key === key && E.scope === scope) { confirmEdit(); return; }
  E = {scope, key, val:curVal(scope, key), t0:B.now};
  renderAll();
};
const confirmEditA = confirmEdit;
confirmEdit = function () {
  if (E && E.scope === 'ctrl' && E.key === 'agent') { const v = E.val; E = null; V.set.agent = v; setVap(v); V.set.agent = V.vap; FL.vap = V.vap; renderAll(); return; }
  confirmEditA();
};

/* ---------- the MAN/AUTO switch, Start case and End case ([SG] pp. 8-11) ---------- */
function setManAuto(man) {
  const target = man ? 'MAN' : (AUTO_MODES.includes(V.autoMode) ? V.autoMode : 'SCMV');
  if (target === V.mode) return;
  E = null; D = null;
  logEvent('MAN/AUTO switch: ' + (man ? 'MAN' : 'AUTO'), 'info');
  if (!V.power || V.standby) { const prev = V.mode; V.mode = target; modeEntered(prev); renderAll(); return; }
  createDraft(target); applyDraft();
}
function startCase() {
  if (!V.power || V.selftest > 0) return;
  if (!V.standby) { scrToast('A case is already running. End case goes to Standby.'); return; }
  if (V.testRun) { scrToast('The System checkout is running.'); return; }
  startVentilation();
}
function endCase(keep) {
  if (!keep) { V.set = {...DEFAULT_SET, age:V.set.age, height:V.set.height}; V.lim = {...DEFAULT_LIM}; setVap(0); keepDependent(V.set); logEvent('End case: start-up settings retrieved', 'info'); }
  else logEvent('End case: settings kept', 'info');
  goStandby();
}
/* the membrane keys beside the screen ([UM] p. 24): Save screen and the timer keys are not simulated */
function flowKey(id) {
  if (!V.power || V.selftest > 0) return;
  E = null;
  switch (id) {
    case 'profile': if (win === 'alarms') closeWin(); else openWin('alarms', 'limits'); break;
    case 'start': startCase(); break;
    case 'end': if (V.standby) scrToast('No case is running.'); else openWin('endcase'); break;
    case 'trends': if (win === 'trends') closeWin(); else openWin('trends'); break;
    case 'home': V.more = false; D = null; closeWin(); break;
    case 'layout':
      if (V.standby) { scrToast('The screen layout changes once a case is running.'); break; }
      V.gfx = V.gfx === 'loops' ? 'wave' : 'loops'; logEvent('View: ' + (V.gfx === 'loops' ? 'loops' : 'curves'), 'info'); renderAll(); break;
    case 'menu': if (win === 'menu') closeWin(); else openWin('menu'); break;
  }
}
(function buildKeys() {
  const t1 = $('#t1');
  const keys = [['profile', 'Alarm<br>profile', 'Alarm profile: the alarms of the present mode with their upper and lower limits.'],
    ['start', 'Start<br>case', 'Start case: starts ventilation and the fresh gas with the settings shown, in manual or automatic ventilation as the MAN/AUTO switch is set.'],
    ['end', 'End<br>case', 'End case: goes to Standby. You choose whether to keep the settings.'],
    ['trends', 'Trends', 'Trends: how the gases, MAC, minute volume and pressure have changed over the case.'],
    ['home', 'Home', 'Home: closes any window and goes back to the main screen.'],
    ['layout', 'Screen<br>layout', 'Screen layout: curves, or loops with the compliance and resistance.'],
    ['menu', 'Menu', 'Menu: System checkout, patient data, alarm history and the system settings.']];
  keys.forEach(([id, label, tip], i) => {
    const b = document.createElement('button');
    b.className = 'k fk'; b.id = 'fk_' + id; b.style.left = (190 + i * 92) + 'px'; b.dataset.tip = tip; b.innerHTML = label;
    b.setAttribute('aria-label', label.replace('<br>', ' ') + ' key');
    b.addEventListener('click', () => flowKey(id));
    t1.appendChild(b);
  });
  /* the MAN/AUTO switch, beside the APL valve */
  const sw = document.createElement('button');
  sw.id = 'manauto'; sw.className = 'manauto';
  sw.dataset.tip = 'MAN/AUTO switch: MAN is manual ventilation with the bag and the APL valve; AUTO is the automatic ventilation mode chosen on the screen.';
  sw.addEventListener('click', () => setManAuto(V.mode !== 'MAN'));
  $('.hw-apl').appendChild(sw);
  const note = document.createElement('div');
  note.className = 'vnote'; note.id = 'vapNote';
  $('#hwVap').appendChild(note);
  $('#hwVap').dataset.tip = 'Vaporiser slots: the machine holds electronic vaporisers for sevoflurane, isoflurane and desflurane. Choose the one in use here or on the screen; its concentration is set with the agent pad on the screen. Set the agent to Off before changing vaporiser.';
  $('#hwVap').querySelector('.hw-h').firstChild.textContent = 'Vaporiser slots';
  /* the − and + that appear over the pads while one is active, so a tablet needs no knob */
  const adj = document.createElement('div');
  adj.className = 'fadj'; adj.id = 'fadj'; adj.hidden = true;
  adj.innerHTML = '<span class="fa-n" id="faName"></span><button type="button" class="fa-b" data-fa="-1" aria-label="Lower the value">−</button><b id="faVal"></b><button type="button" class="fa-b" data-fa="1" aria-label="Raise the value">+</button><button type="button" class="fa-ok" data-fa="ok">Accept</button><button type="button" class="fa-x" data-fa="x">Cancel</button>';
  $('#screen').appendChild(adj);
  let rep = null;
  const stop = () => { if (rep) { clearTimeout(rep.a); clearInterval(rep.b); rep = null; } };
  adj.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-fa]'); if (!b || !E) return;
    const d = Number(b.dataset.fa);
    if (!d) return;
    e.preventDefault(); stop(); turn(d);
    rep = {a:setTimeout(() => { rep.b = setInterval(() => { if (E) turn(d); else stop(); }, 120); }, 400), b:null};
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => adj.addEventListener(ev, stop));
  /* before the first machine's own screen handler, which would drop the change */
  $('#screen').addEventListener('click', e => {
    const fa = e.target.closest('[data-fa]');
    if (fa) {
      e.stopPropagation();
      if (fa.dataset.fa === 'ok') confirmEdit(); else if (fa.dataset.fa === 'x') cancelEdit(); else if (e.detail === 0 && E) turn(Number(fa.dataset.fa));
      return;
    }
    const b = e.target.closest('[data-fl]'); if (!b) return;
    e.stopPropagation();
    if (!V.power || V.selftest > 0) return;
    const [what, arg] = b.dataset.fl.split(':');
    E = null;
    switch (what) {
      case 'modes': D = {mode:V.mode === 'MAN' ? V.autoMode : V.mode, set:{...V.set}, t0:B.now}; openWin('modes'); break;
      case 'pick': D = {mode:arg, set:{...(D ? D.set : V.set)}, t0:B.now}; keepDependent(D.set); renderAll(); break;
      case 'accept': acceptMode(); break;
      case 'cancel': D = null; closeWin(); break;
      case 'vapsel': openWin('vapsel'); break;
      case 'vap': if (arg !== agentKey()) { if (V.vap > 0) scrToast('Set the agent to Off before changing the vaporiser.'); else { setAgent(arg); V.set.agent = 0; } } closeWin(); break;
      case 'end': closeWin(); endCase(arg === 'keep'); break;
      case 'open': openWin(arg); break;
      case 'log': openWin('alarms', 'log'); break;
      case 'sco': if (V.testRun) break; startTest('sys'); break;
      case 'startcase': closeWin(); startCase(); break;
    }
  }, true);
})();
function acceptMode() {
  if (!D) { closeWin(); return; }
  const m = D.mode, set = {...D.set};
  if (V.mode === 'MAN') {   /* the switch is at MAN: the automatic mode is preset for when it goes to AUTO */
    V.set = set; V.autoMode = m; D = null; keepDependent(V.set);
    logEvent('Automatic mode preset: ' + mName(m), 'info'); win = null; renderAll(); return;
  }
  win = null;
  if (m === V.mode) { V.set = set; D = null; keepDependent(V.set); logEvent('Ventilation settings accepted', 'info'); renderAll(); return; }
  applyDraft();
}
const closeWinA = closeWin;
closeWin = function () { if (win === 'modes') D = null; closeWinA(); };

/* ---------- the screen ---------- */
/* the pads along the bottom ([UM] pp. 79 and 86): gas mix, fresh gas flow, O2 concentration and agent on the left;
   the ventilation mode, PEEP, rate and the volume or pressure on the right; the other settings behind
   "Additional settings" */
renderRcol = function () {
  const tb = $('#tbar');
  if (!V.power || V.selftest > 0) { tb.hidden = true; $('#fadj').hidden = true; return; }
  tb.hidden = false;
  const man = V.mode === 'MAN', mode = V.mode, c = MODE_CTRLS[mode];
  $('#fgctl').innerHTML = `<button class="fvap" data-kf data-fl="vapsel" data-tip="The vaporiser in use. Touch to choose sevoflurane, isoflurane or desflurane (with the agent at Off).">${esc(AGENTS[agentKey()].name)} ▾</button>` + FG.map(k => ctlHTML(k, 'ctrl', V.set[k], mode)).join('');
  $('#modeName').innerHTML = `<button class="fmode ${man ? 'man' : ''}" data-kf data-fl="modes" data-tip="The ventilation mode. Touch to choose the automatic mode from the list, check its settings and accept. The MAN/AUTO switch beside the APL valve changes between manual and automatic ventilation.">`
    + `<small>${V.standby ? 'Standby' : man ? 'Manual ventilation' : 'Automatic ventilation'}</small><b>${esc(mName(mode))}</b><span>${man ? 'AUTO preset: ' + esc(mName(V.autoMode)) : 'Touch to change'}</span></button>`;
  $('#tabs').innerHTML = !man && c.more.length ? `<button class="tmore" data-kf id="tMore" data-tip="Additional settings: the other settings of this mode." aria-pressed="${V.more}">${V.more ? 'Main settings' : 'Additional settings'}</button>` : '';
  const keys = !man && V.more && c.more.length ? c.more : c.basic;
  $('#rcol').innerHTML = man
    ? `<div class="tinfo"><b>Manual ventilation</b><span>Ventilate with the bag. The APL valve sets the pressure limit; SP lets the patient breathe spontaneously.</span><span class="apl">APL ${V.apl > 0 ? V.apl + ' cmH2O' : 'SP'}</span></div>`
    : keys.map(k => ctlHTML(k, 'ctrl', V.set[k], mode)).join('');
  $('#tbNote').innerHTML = therapyNote(mode, V.set);
  /* the − and + for the active pad */
  const adj = $('#fadj'), show = !!E;
  adj.hidden = !show;
  if (show) {
    const d = defFor(E.scope, E.key), left = Math.max(0, Math.ceil(EDIT_TIMEOUT_S - (B.now - E.t0)));
    $('#faName').textContent = (E.scope === 'lim' ? limLabel(E.key) : labelFor(E.key, D ? D.mode : mode)) + ' (' + rangeStr(d) + (d.unit ? ' ' + d.unit : '') + ') · ' + left + ' s';
    $('#faVal').textContent = valStr(E.scope, E.key, E.val) + (d.unit ? ' ' + d.unit : '');
  }
};
renderMenu = function () { $('#mmenu').innerHTML = ''; };
renderModeName = function () {
  const on = V.power && V.selftest <= 0;
  $('#hdrPat').style.visibility = on ? '' : 'hidden';
  $('#hdrPat').dataset.tip = 'Patient category, age and height. Age is used for the MAC values.';
  $('#hdrPat').innerHTML = `<b>Adult</b><span>${patientAge()} y · ${V.set.height} cm</span>`;
};
renderStandbyPage = function () {
  const el = $('#sbpage');
  const show = V.power && V.selftest <= 0 && V.standby;
  el.hidden = !show; $('#gfx').style.visibility = show ? 'hidden' : '';
  if (!show) return;
  const t = V.tests, ok = t.sys === 'ok' && t.leak === 'ok', bad = t.sys === 'fail' || t.leak === 'fail';
  el.innerHTML = `<div class="sb-h">STANDBY</div>
    <div class="sb-press">PRESS “START CASE” TO START VENTILATION</div>
    <div class="sb-ready ${ok ? 'green' : bad ? 'red' : 'yellow'}" data-tip="The System checkout must be passed at least once a day, before the first patient."><span class="dot"></span><span>${ok ? 'SYSTEM CHECKOUT PASSED ' + esc(t.leakAt || '') : bad ? 'SYSTEM CHECKOUT FAILED: repeat it' : 'SYSTEM CHECKOUT NOT DONE TODAY'}</span></div>
    <div class="sb-btns"><button class="wb" data-kf data-fl="open:tests" data-tip="System checkout: the checks before the first patient. Put the Y-piece on the test plug first.">System checkout</button><button class="wb" data-kf data-fl="open:start" data-tip="Patient data: age, height and sex.">Patient data</button></div>
    <p class="sb-note">Fresh gas and ventilation are off in Standby. Set the gas and ventilation pads below, set the MAN/AUTO switch, then press the Start case key beside the screen.</p>`;
};
/* MAC, and MAC brain: an estimate of the agent in the brain, which lags behind the end-tidal value ([SG] p. 19).
   Here it is the vessel-rich compartment of the uptake model, with the same age correction. */
function macBrain() {
  const age = patientAge();
  return AG_KEYS.reduce((s, a) => s + G.ag[a].v / macAge(MAC40[a], age), 0) + (G.n2oV || 0) / macAge(MAC40.n2o, age);
}
const renderSMPA = renderSMP;
renderSMP = function (pri) {
  renderSMPA(pri);
  const el = $('#smp');
  if (!V.power || V.selftest > 0 || V.standby) return;
  const mb = macBrain(), moving = B.now - B.lastStart < 12 && !G.ySealed && !P.disc;
  el.innerHTML = el.innerHTML.replace(/xMAC/g, 'MAC')
    + (mb > 0.05 || xMAC() > 0.05 ? `<div class="gr mac brain" data-tip="MAC brain: an estimate of how much agent has reached the brain, as a multiple of the age-corrected MAC. It rises and falls more slowly than the end-tidal MAC, so it shows whether the patient has caught up with a change."><span class="n">MAC brain<small>estimate</small></span><b></b><b>${moving ? fmt(mb, 1) : '**'}</b></div>` : '');
};
renderGuide = function () {};
const renderHWA = renderHW;
renderHW = function () {
  renderHWA();
  const sw = $('#manauto'), man = V.mode === 'MAN';
  sw.className = 'manauto ' + (man ? 'man' : 'auto');
  sw.setAttribute('aria-label', 'MAN/AUTO switch, now at ' + (man ? 'MAN' : 'AUTO'));
  sw.innerHTML = `<span class="${man ? 'on' : ''}">MAN</span><span class="${man ? '' : 'on'}">AUTO</span>`;
  $('#aplVal').textContent = V.apl > 0 ? V.apl : 'SP';
  $('#vapNote').textContent = V.vap > 0 ? AGENTS[agentKey()].short + ' ' + fmt(V.vap, 1) + '% (set on the screen)' : 'Agent Off (set on the screen)';
  $('#vapName').textContent = AGENTS[agentKey()].name + ' in use';
  ['start', 'end'].forEach(k => $('#fk_' + k).classList.toggle('lit', V.power && V.selftest <= 0 && (k === 'start') === V.standby));
};
/* this machine's own windows; the others are the first machine's */
const renderWindowA = renderWindow;
renderWindow = function () {
  const w = $('#win');
  if (!win) { w.hidden = true; return; }
  let h = null;
  if (win === 'modes' && D) {
    const c = MODE_CTRLS[D.mode];
    h = X + `<div class="wtitle">Select automatic mode</div><div class="wbody">
      <div class="fmodes">${AUTO_MODES.map(m => `<button class="wb ${m === D.mode ? 'green' : ''}" data-kf data-fl="pick:${m}" data-tip="${esc(mName(m) + ': ' + MODE_TIP_F[m])}">${esc(mName(m))}</button>`).join('')}</div>
      <p class="wnote">${esc(MODE_TIP_F[D.mode])}</p>
      <div class="wgrp">Settings for ${esc(mName(D.mode))}</div>
      <div class="wrow fpads">${c.basic.concat(c.more).map(k => ctlHTML(k, 'draft', D.set[k], D.mode)).join('')}</div>
      <p class="wnote">${V.mode === 'MAN' ? 'The MAN/AUTO switch is at MAN: Accept presets this mode for when the switch goes to AUTO.' : V.standby ? 'Accept sets this mode for the case.' : 'Accept starts this mode with these settings.'}</p></div>
      <div class="wfoot"><button class="wb" data-kf data-fl="cancel">Cancel</button><button class="wb green wide" data-kf data-fl="accept">Accept</button></div>`;
  } else if (win === 'vapsel') {
    h = X + `<div class="wtitle">Select vaporizer</div><div class="wbody">
      <div class="wrow">${AG_KEYS.map(a => `<button class="wb ${a === agentKey() ? 'green' : ''}" data-kf data-fl="vap:${a}" style="min-width:200px;height:64px">${esc(AGENTS[a].name)}</button>`).join('')}</div>
      <p class="wnote">One vaporiser is in use at a time. Set the agent to Off before changing. Ranges: sevoflurane 0.3 to 8%, isoflurane 0.3 to 5%, desflurane 1.0 to 18%.</p></div>`;
  } else if (win === 'endcase') {
    h = X + `<div class="wtitle">End case</div><div class="wbody">
      <p class="wnote" style="font-size:17px">Go to Standby? Ventilation and the fresh gas stop.</p>
      <div class="wrow"><button class="wb green" data-kf data-fl="end:keep" style="height:64px;min-width:300px">Standby: keep the present settings</button><button class="wb" data-kf data-fl="end:new" style="height:64px;min-width:300px">Standby: retrieve the start-up settings</button></div>
      <p class="wnote">The real machine also offers to save or delete the patient's trends and logs here; that is not simulated.</p></div>
      <div class="wfoot"><button class="wb" data-kf id="wCancel">Cancel</button></div>`;
  } else if (win === 'menu') {
    h = X + `<div class="wtitle">Menu</div><div class="wbody"><div class="wrow fmenu">
      <button class="wb" data-kf data-fl="open:tests" ${V.standby ? '' : 'disabled'}>System checkout</button><button class="wb" data-kf data-fl="open:start">Patient data</button>
      <button class="wb" data-kf data-fl="log">Alarm history and log</button><button class="wb" data-kf data-fl="open:views" ${V.standby ? 'disabled' : ''}>Loops and reference loop</button><button class="wb" data-kf data-fl="open:setup">System settings</button></div>
      <p class="wnote">The System checkout is only available in Standby.</p></div>`;
  } else if (win === 'start') {
    h = X + `<div class="wtitle">Patient data</div><div class="wbody">
      <div class="wrow">${ctlHTML('age', 'ctrl', V.set.age)}${ctlHTML('height', 'ctrl', V.set.height)}
        <button class="wb ${V.sex === 'Male' ? 'green' : ''}" data-kf data-sex="Male">Male</button><button class="wb ${V.sex === 'Female' ? 'green' : ''}" data-kf data-sex="Female">Female</button></div>
      <p class="wnote">Patient category: Adult (the infant category is not simulated). Age is used for the MAC values. Touch a value, change it and touch it again to confirm.</p>
      <p class="wnote">Mode: <b>${esc(mName(V.mode))}</b> · ${esc(valStr('ctrl', 'carrier', V.set.carrier))} · O2 ${V.set.o2}% · fresh gas flow ${valStr('ctrl', 'fgf', V.set.fgf)} L/min.</p></div>
      <div class="wfoot"><button class="wb" data-kf id="wCancel">Close</button><button class="wb green wide" data-kf data-fl="startcase" data-tip="The same as the Start case key beside the screen.">Start case</button></div>`;
  } else if (win === 'tests') {
    const r = V.testRun, t = V.tests, ok = t.sys === 'ok' && t.leak === 'ok';
    h = X + `<div class="wtitle">System checkout</div><div class="wbody">
      <div class="wgrp">Before you start</div>
      <p class="wnote" style="font-size:15px">Y-piece on the test plug · APL valve not at SP · agent Off · water trap, CO2 absorber and vaporiser level checked · gas supply and backup cylinders checked · a self-inflating bag and suction to hand.</p>
      <div class="tc"><button data-kf data-fl="sco" ${r ? 'disabled' : ''} data-tip="Starts the System checkout: the internal tests, the gas supply, the pressure and flow measurement, the valves, the leakage tests in automatic and manual ventilation, the gas analyser and the vaporisers.">${r ? 'Running…' : 'Start System checkout'}<span class="st ${ok ? 'ok' : t.sys === 'fail' || t.leak === 'fail' ? 'fail' : ''}">${testMark(ok ? 'ok' : t.sys === 'fail' || t.leak === 'fail' ? 'fail' : null)}</span><small>${ok ? 'passed ' + esc(t.leakAt || '') : 'not passed today'}</small></button></div>
      ${r ? `<div class="prog"><i style="width:${Math.round(100 * r.t / r.dur)}%"></i></div>` : ''}
      <div class="tc-msg" id="tcMsg">${r ? r.msg : (V.testMsg || 'Put the Y-piece on the test plug, then start.')}</div>
      <p class="wnote">Shortened here, and without the manual O2 flush and valve steps of the real sequence. It must be done at least once a day.</p></div>`;
  }
  if (h === null) { renderWindowA(); return; }
  w.hidden = false; w.innerHTML = h;
};
/* one System checkout: the leakage test follows the first part by itself */
const finishTestA = finishTest;
finishTest = function (kind, ok, why) {
  finishTestA(kind, ok, why);
  if (kind === 'sys' && ok) { startTest('leak'); if (win === 'tests') renderWindow(); }
  else if (!ok) { V.tests.sys = 'fail'; }
};
