/* ---------- front-panel keys ---------- */
let pwT = null, pwLong = false;
const kPower = $('#kPower');
kPower.addEventListener('pointerdown', () => { pwLong = false; clearTimeout(pwT); pwT = setTimeout(() => { pwLong = true; powerHold(); }, 3000); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => kPower.addEventListener(ev, () => clearTimeout(pwT)));
kPower.addEventListener('click', () => {
  if (pwLong) { pwLong = false; return; }
  if (!V.power) { powerOn(); return; }
  if (V.selftest > 0) return;
  if (V.standby) { scrToast('In Standby: hold the key for 3 seconds to switch the machine off.'); return; }
  $('#dlg').hidden = false;
});
function powerHold() {
  if (!V.power) return;
  if (!V.standby) { scrToast('Go to Standby first (press the key, then confirm Standby).'); return; }
  V.power = false; win = null; E = null; D = null; active.clear(); $('#dlg').hidden = true; V.testRun = null; setPhysical([]);
  logEvent('Machine switched off', 'info'); renderAll();
}
function powerOn() {
  V.power = true; V.selftest = 4; V.standby = true; V.standbySince = B.now;
  $('#lamp').className = 't1-lamp'; void $('#lamp').offsetWidth; $('#lamp').classList.add('self');
  renderAll();
}
$('#kAudio').addEventListener('click', () => { if (!V.power) return; V.audioPause = V.audioPause > 0 ? 0 : AUDIO_PAUSE_S; if (V.audioPause) logEvent('Alarms silenced for 2 minutes', 'info'); renderAll(); });
$('#kLight').addEventListener('click', () => { V.light = !V.light; renderLEDs(); });
$('#btnSound').addEventListener('click', e => { V.sound = !V.sound; e.currentTarget.setAttribute('aria-pressed', V.sound); if (V.sound) beep(1, 0.2, 700); });

/* ---------- the machine's hardware (the simulator's arrangement and scales; the supply pressures shown are
   typical UK pipeline values, not measured) ---------- */
/* the vaporiser: one dial, for the agent that is fitted (sevoflurane 0 to 8%, isoflurane 0 to 5%, desflurane 0 to
   18%; the steps are the simulator's: 0.2% up to 2%, then 0.5%, and 1% above 8%) */
function setVap(v) {
  const was = V.vap; V.vap = clamp(Math.round(v * 10) / 10, 0, AGENTS[agentKey()].max);
  if (V.vap !== was) logEvent('Vaporiser: ' + AGENTS[agentKey()].name.toLowerCase() + ' ' + fmt(V.vap, 1) + '%', 'info');
  renderHW();
}
const vapStep = (v, dir) => { const x = dir > 0 ? v : v - 0.001; return x >= 8 ? 1 : x >= 2 ? 0.5 : 0.2; };
$('#vapUp').addEventListener('click', () => setVap(V.vap + vapStep(V.vap, 1)));
$('#vapDn').addEventListener('click', () => setVap(V.vap - vapStep(V.vap, -1)));
/* fitting another vaporiser: only with the dial at 0, as on a real back bar (one vaporiser is on at a time) */
function setAgent(a) {
  if (!AGENTS[a] || a === agentKey()) return;
  if (V.vap > 0) { toast('Turn the vaporiser dial to 0 before fitting another vaporiser.'); return; }
  V.agent = a;
  logEvent('Vaporiser fitted: ' + AGENTS[a].name.toLowerCase(), 'info');
  renderAll();
}
$('#vapSel').addEventListener('click', e => { const b = e.target.closest('[data-agent]'); if (b) setAgent(b.dataset.agent); });
/* O2+: oxygen straight into the breathing system while it is held (it bypasses the vaporiser) */
const kFlush = $('#kFlush');
function flush(on) {
  if (on === G.flush) return;
  G.flush = on;
  if (on) logEvent('O2+ (oxygen flush)', 'info');
  renderHW();
}
kFlush.addEventListener('pointerdown', e => { e.preventDefault(); try { kFlush.setPointerCapture(e.pointerId); } catch (er) {} flush(true); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => kFlush.addEventListener(ev, () => flush(false)));
kFlush.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); flush(true); } });
kFlush.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') flush(false); });
/* the O2 switch: Aux. O2 (to an O2 outlet for a mask or nasal cannula) or Add. O2 (into the breathing system) */
$('#o2sw').addEventListener('click', () => {
  V.o2sw = V.o2sw === 'add' ? 'aux' : 'add';
  logEvent('O2 switch: ' + (V.o2sw === 'add' ? 'Add. O2' : 'Aux. O2'), 'info'); renderHW();
});
const setAux = v => { V.auxO2 = clamp(v, 0, 10); renderHW(); };
$('#auxUp').addEventListener('click', () => setAux(V.auxO2 + 1));
$('#auxDn').addEventListener('click', () => setAux(V.auxO2 - 1));
/* the APL valve: Spont (fully open) or 5 to 70 cmH2O for Man */
const setAPL = v => { const was = V.apl; V.apl = v < 5 ? 0 : clamp(v, 5, 70); if (V.apl !== was) logEvent('APL valve: ' + (V.apl ? V.apl + ' cmH2O' : 'Spont'), 'info'); renderHW(); renderRcol(); };
$('#aplUp').addEventListener('click', () => setAPL(V.apl <= 0 ? 5 : V.apl + 5));
$('#aplDn').addEventListener('click', () => setAPL(V.apl - 5));
/* the breathing bag: squeeze (hold) to give a breath in Man/Spon; letting go ends it */
const bagEl = $('#bag');
/* why the bag cannot be squeezed now (and what to do), or '' when it can */
function bagBlocked() {
  if (!V.power) return 'The machine is switched off. Press the On / Standby key.';
  if (V.selftest > 0) return 'The machine is still starting up.';
  if (V.standby) return 'standby';
  if (V.mode !== 'MAN') return 'The ventilator is breathing for the patient. Choose Man/Spon to ventilate by hand.';
  return '';
}
function squeeze(on, auto) {
  if (on) {
    const why = bagBlocked();
    if (why) {
      if (auto) return;
      if (why === 'standby') openWin('start'); else if (!V.power) toast(why); else if (V.selftest <= 0) scrToast(why);
      return;
    }
    if (G.squeeze !== null) return;
    G.squeeze = B.now; V.manualReq = true; G.abSq = !!auto;
    if (G.autoBag) G.abLast = B.now;   /* a squeeze by hand counts as one of the hands-free breaths */
  } else {
    if (G.squeeze === null) return;
    G.squeeze = null; V.manualReq = false; G.abSq = false;
    const br = B.br;
    if (B.phase === 'insp' && br && br.kind === 'manual' && !br.vc && B.t < br.Ti) {
      /* let go early: the breath ends now, with the volume it had reached */
      const g = t => 1 - Math.exp(-t / br.tau);
      br.VT *= g(B.t) / Math.max(0.01, g(br.Ti));
      br.Ti = Math.max(0.15, B.t);
    }
  }
  renderHW();
}
bagEl.addEventListener('pointerdown', e => { e.preventDefault(); try { bagEl.setPointerCapture(e.pointerId); } catch (er) {} squeeze(true); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => bagEl.addEventListener(ev, () => { if (!G.abSq) squeeze(false); }));
bagEl.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); squeeze(true); } });
bagEl.addEventListener('keyup', e => { if ((e.key === ' ' || e.key === 'Enter') && !G.abSq) squeeze(false); });
/* hands-free bagging (the simulator's own control, not part of the anaesthetic machine): squeezes the bag for about a second at the set
   rate until it is stopped, so the learner does not have to keep pressing. The pressure each squeeze reaches is still set
   by the APL valve. It stops by itself when the machine leaves Man/Spon, goes to Standby or is switched off. */
const BAG_TI = 1.0;
const setBagRate = v => { const was = G.bagRate; G.bagRate = clamp(v, 4, 30); if (G.autoBag && G.bagRate !== was) logEvent('Hands-free bagging: ' + G.bagRate + '/min', 'info'); renderHW(); };
function setAutoBag(on, why) {
  if (on === G.autoBag) return;
  if (on) {
    const b = bagBlocked();
    if (b) { if (b === 'standby') openWin('start'); else if (!V.power) toast(b); else scrToast(b); return; }
    G.autoBag = true; G.abLast = -1e9;
    logEvent('Hands-free bagging started: ' + G.bagRate + '/min', 'info');
  } else {
    G.autoBag = false;
    if (G.abSq) squeeze(false);
    logEvent('Hands-free bagging stopped' + (why ? ' (' + why + ')' : ''), 'info');
    if (why) scrToast('Hands-free bagging stopped: ' + why + '.');
  }
  renderHW();
}
function bagTick() {
  if (!G.autoBag) return;
  const b = bagBlocked();
  if (b) { setAutoBag(false, !V.power ? 'machine switched off' : V.standby ? 'Standby' : 'a ventilator mode was started'); return; }
  if (G.abSq && B.now - G.squeeze >= BAG_TI) squeeze(false);
  else if (G.squeeze === null && B.now - G.abLast >= 60 / G.bagRate) squeeze(true, true);
}
$('#abOn').addEventListener('click', () => setAutoBag(!G.autoBag));
$('#abUp').addEventListener('click', () => setBagRate(G.bagRate + 2));
$('#abDn').addEventListener('click', () => setBagRate(G.bagRate - 2));
/* the Y-piece: sealed on the circuit plug of the bag elbow (for the tests) or connected to the patient */
function setYPiece(sealed) {
  if (G.ySealed === sealed) return;
  G.ySealed = sealed;
  P.pr = sealed ? sealedLung() : {...P.base};
  logEvent(sealed ? 'Y-piece sealed on the circuit plug' : 'Y-piece connected to the patient', 'info');
  renderHW();
}
$('#ypiece').addEventListener('click', () => setYPiece(!G.ySealed));
function renderHW() {
  const fgOn = V.power && !V.standby;
  const agk = agentKey();
  $('#vapVal').textContent = fmt(V.vap, 1);
  $('#vapNeedle').style.transform = 'rotate(' + (V.vap / AGENTS[agk].max * 270 - 135) + 'deg)';
  $('#vapName').textContent = AGENTS[agk].name + ' 0 to ' + AGENTS[agk].max + '%';
  $('#hwVap').dataset.agent = agk;
  $$('#vapSel button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.agent === agk); });
  kFlush.classList.toggle('lit', G.flush);
  const sw = $('#o2sw'); sw.textContent = V.o2sw === 'add' ? 'Add. O2' : 'Aux. O2'; sw.classList.toggle('add', V.o2sw === 'add');
  $('#auxVal').textContent = V.auxO2;
  $('#aplVal').textContent = V.apl > 0 ? V.apl : 'Spont';
  const o2 = P && !P.o2fail;
  $('#supply').innerHTML = `<span class="${o2 ? '' : 'bad'}">O2<b>${o2 ? '4.1' : '0.0'}</b>bar</span><span>Air<b>4.1</b>bar</span><span>N2O<b>4.1</b>bar</span><span>Fresh gas<b>${fgOn && G.fg ? fmt(G.fg.total, 1) : '0.0'}</b>L/min</span>`;
  /* the bag: its size follows the volume in it; squeezed while a hand breath is going in */
  const full = clamp(G.bag / BAG_L, 0.15, 1.25), sq = G.squeeze !== null && B.phase === 'insp';
  bagEl.classList.toggle('sq', sq);
  const ab = $('#abOn');
  ab.classList.toggle('on', G.autoBag); ab.setAttribute('aria-pressed', G.autoBag);
  ab.innerHTML = G.autoBag ? 'Hands-free <b>On</b>' : 'Hands-free <b>Off</b>';
  $('#abVal').textContent = G.bagRate;
  $('#bagIn').style.transform = 'scale(' + (0.55 + 0.4 * full) * (sq ? 0.8 : 1) + ',' + (0.5 + 0.45 * full) * (sq ? 0.85 : 1) + ')';
  const y = $('#ypiece');
  y.classList.toggle('sealed', G.ySealed);
  y.innerHTML = `<svg viewBox="0 0 60 46" aria-hidden="true"><path d="M8 4l22 22 22-22M30 26v18"/></svg>${G.ySealed ? 'Y-piece on the circuit plug<br><small>(touch to connect the patient)</small>' : 'Y-piece on the patient<br><small>(touch to seal it on the plug)</small>'}`;
}
/* ---------- the facilitator's remote control of the machine's own hardware (the controller's "Control this
   machine" panel): the vaporiser and its agent, the APL valve, O2+, the O2 switch, hands-free bagging, the Y-piece,
   ALARM RESET and the curves or loops view. The shared remote control (power, start, mode, settings, limits) is in
   the page's remoteCommand; these arrive there as any other type. Each is logged as the facilitator's. ---------- */
let flushT = null;
function machineCommand(type, key, val) {
  const n = Number.isFinite(val) ? val : null, dir = n > 0 ? 1 : -1;
  switch (type) {
    case 'vap': if (n !== null) setVap(n); break;
    case 'vapstep': setVap(V.vap + dir * vapStep(V.vap, dir)); break;
    case 'agent':   /* the facilitator's hand turns the dial to 0, then fits the other vaporiser */
      if (AGENTS[key] && key !== agentKey()) { if (V.vap > 0) setVap(0); setAgent(key); }
      break;
    case 'apl': if (n !== null) setAPL(n); break;
    case 'aplstep': setAPL(dir > 0 ? (V.apl <= 0 ? 5 : V.apl + 5) : V.apl - 5); break;
    case 'flush':   /* O2+ held for a few seconds (1 to 15), or let go with 0 */
      clearTimeout(flushT);
      if (n > 0 && V.power) { flush(true); flushT = setTimeout(() => { REMOTE = true; try { flush(false); } finally { REMOTE = false; } publishMirror(); }, clamp(n, 1, 15) * 1000); }
      else flush(false);
      break;
    case 'o2sw': if ((key === 'add' || key === 'aux') && key !== V.o2sw) { V.o2sw = key; logEvent('O2 switch: ' + (key === 'add' ? 'Add. O2' : 'Aux. O2'), 'info'); renderHW(); } break;
    case 'aux': if (n !== null && clamp(Math.round(n), 0, 10) !== V.auxO2) { setAux(Math.round(n)); logEvent('O2 flowmeter: ' + V.auxO2 + ' L/min', 'info'); } break;
    case 'bag': setAutoBag(n > 0); break;
    case 'bagrate': if (n !== null) setBagRate(Math.round(n)); break;
    case 'ypiece': setYPiece(n > 0); break;
    case 'alarmreset': if (V.power) { macAck(); inactive.clear(); helpFor = null; logEvent('ALARM RESET', 'info'); renderAll(); } break;
    case 'view':
      if ((key === 'wave' || key === 'loops') && key !== V.gfx) { V.gfx = key; logEvent('View: ' + (key === 'loops' ? 'loops' : 'curves'), 'info'); renderAll(); }
      break;
    default: return false;
  }
  return true;
}

/* ---------- A CASE ALREADY UNDER WAY (the Anaesthetic Quick Sim) ----------
   The facilitator's scenario can ask for a patient who is already anaesthetised (live.vent.lung.run = 1): the
   machine is then switched on, checked, ventilating and delivering sevoflurane when the candidate first sees it,
   with the gases settled as they would be some minutes into a case. Done once (V.pre is kept with the settings),
   and only on a machine that is still switched off. lung.wt is the patient's weight in kg, when one was given.
   run = 2 is the same for a patient with no tube in: see preManual below.
   The start values are the simulator's own: 7 ml/kg (of the weight given, 350 to 600 ml), 12 breaths a minute,
   PEEP 5, 50% oxygen in air, 2 l/min of fresh gas and about 1 MAC of sevoflurane for the patient's age. */
let PRE_QUIET = false;
const logEventLoud = logEvent;
logEvent = function (t, p) { if (!PRE_QUIET) logEventLoud(t, p); };
/* ...and nothing is sent to the session or sounded while the case is being prepared (about 300 writes otherwise) */
const publishMirrorLoud = publishMirror, soundTickLoud = soundTick;
publishMirror = function () { if (!PRE_QUIET) publishMirrorLoud(); };
soundTick = function (dt) { if (!PRE_QUIET) soundTickLoud(dt); };
/* The scenario's own problems (an empty vaporiser, a closed airway) wait until the case has been prepared, so the
   candidate sees them begin: the agent falling, the alarms arriving and being logged. */
function preWithoutProblems(run) {
  const cfg = LIVE.config, had = !!(cfg && cfg.probs);
  if (had) applyConfig({...cfg, probs:''});
  try { run(); } finally { if (had) applyConfig(cfg); }
}
/* this machine's own mode and settings for the case (the second machine has its own: scripts/flow/overlay.js) */
function preSettings(wt) {
  V.mode = 'SCMV';
  /* 7 ml/kg: of the weight the facilitator gave, else of the ideal body weight for the patient's sex and height */
  V.set.vt = clamp(Math.round((wt || calcIBW()) * 7 / 10) * 10, 20, 600);
  if (wt && wt < 30) V.set.rate = wt < 10 ? 30 : 20;
}
function preAnaesthetise(config) {
  const L = (config && config.lung) || {};
  /* not on a machine that is already running a case; a power press made before the session arrived does not stop it */
  if ((L.run !== 1 && L.run !== 2) || V.pre || (V.power && !V.standby)) return;
  V.pre = true;
  if (L.run === 2) { preManual(); return; }
  const wt = Number(L.wt) > 0 ? Number(L.wt) : null;
  PRE_QUIET = true;
  try {
    V.power = true; V.selftest = 0; V.standby = true; V.tests = {sys:'ok', leak:'ok'};
    if (V.agent !== undefined) V.agent = 'sev';
    V.set.peep = 5; V.set.rate = 12; V.set.o2 = 50; V.set.carrier = 0;
    preSettings(wt);
    const mac = macAge(2.1, patientAge());
    /* wash in at a high flow, then settle at the maintenance flow */
    V.set.fgf = 6; V.vap = Math.min(AGENTS.sev.max, +(mac * 1.25).toFixed(1));
    if (V.set.agent !== undefined) V.set.agent = V.vap;
    preWithoutProblems(() => {
      startVentilation();
      for (let t = 0; t < 480; t += 0.05) advance(0.05);
      V.set.fgf = 2; V.vap = Math.min(AGENTS.sev.max, +(mac * 1.1).toFixed(1));
      if (V.set.agent !== undefined) V.set.agent = V.vap;
      for (let t = 0; t < 60; t += 0.05) advance(0.05);
      mvLimitsFromSettings();
    });
    V.audioPause = 0;
  } finally { PRE_QUIET = false; }
  logEvent('Case already under way: ventilating (' + modeLabel() + ') with sevoflurane', 'info');
  renderAll();
}
/* run = 2: a patient with no tube in (just extubated, awake under a spinal, or a failed intubation). The machine is
   on and checked, in manual ventilation with the face mask, 100% oxygen at a high flow and no vapour. */
function preManual() {
  PRE_QUIET = true;
  try {
    V.power = true; V.selftest = 0; V.standby = true; V.tests = {sys:'ok', leak:'ok'};
    V.set.o2 = 100; V.set.carrier = 0; V.set.fgf = 8; V.vap = 0; V.apl = 0;   /* the valve fully open: no pressure held */
    if (V.set.agent !== undefined) V.set.agent = 0;
    const prev = V.mode; V.mode = 'MAN'; D = null; if (prev !== 'MAN') modeEntered(prev);
    preWithoutProblems(() => { startVentilation(); for (let t = 0; t < 60; t += 0.05) advance(0.05); });
    V.audioPause = 0;
  } finally { PRE_QUIET = false; }
  logEvent('Case already under way: manual ventilation by face mask with 100% oxygen', 'info');
  renderAll();
}
/* called after each snapshot from the session, once the machine has been set up or restored (make-a350.mjs) */
function preCheck() { try { preAnaesthetise(LIVE.config); } catch (e) { PRE_QUIET = false; console.error('The case could not be started already under way', e); } }
