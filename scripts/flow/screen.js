/* ======================= the second anaesthetic machine: what is on the screen =======================
   The arrangement follows the screen pictures in [RM] and [AGC] and the drawings in [SG]: the date, patient and
   mains symbol at the top left, the timer in the middle, the ventilation mode with MANUAL under it and the switch
   symbol at the top right; the measured values on the left with three tabs; the gases under them with Fi and Et
   columns, the fresh gas bars and MAC; the curves on the right with their tabs down the edge; and one row of touch
   pads along the bottom, the APL value first, then the gas pads, then the ventilation pads, with the Gas settings
   and Ventilation settings tabs above them. Everything is drawn here from scratch; sizes and exact colours are
   the simulator's. */

/* ---------- the extra parts of the screen and the device ---------- */
const ICON = {
  pat:'<svg viewBox="0 0 16 30" width="13" height="26" aria-hidden="true"><circle cx="8" cy="4" r="3.4" fill="currentColor"/><path d="M3 9h10v10h-2v10H9V20H7v9H5V19H3z" fill="currentColor"/></svg>',
  inf:'<svg viewBox="0 0 22 22" width="20" height="20" aria-hidden="true"><circle cx="11" cy="5" r="4" fill="currentColor"/><path d="M4 10h14l-3 4v6h-3v-4h-2v4H7v-6z" fill="currentColor"/></svg>',
  plug:'<svg viewBox="0 0 24 14" width="20" height="12" aria-hidden="true"><path d="M0 7h7M7 2v10h6a5 5 0 0 0 0-10zM18 4.5h5M18 9.5h5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  batt:'<svg viewBox="0 0 26 14" width="22" height="12" aria-hidden="true"><rect x="1" y="1" width="21" height="12" fill="none" stroke="currentColor" stroke-width="2"/><rect x="23" y="4" width="3" height="6" fill="currentColor"/></svg>',
  bell:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 3l16 18" stroke="currentColor" stroke-width="2.4"/></svg>',
  watch:'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="14" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 14V9M9.5 2.5h5M12 3v3" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
  wave:'<svg viewBox="0 0 34 20" width="32" height="18" aria-hidden="true"><path d="M1 9h4V3h6v6h3l3 8 3-8h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M27 5l5 4-5 4z" fill="currentColor"/></svg>',
  hand:'<svg viewBox="0 0 30 22" width="28" height="20" aria-hidden="true"><path d="M3 3l6 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M8 7c5-3 13-3 18 1 3 3 1 7-3 7-2 0-3 1-4 3-2 3-7 3-9 0-3-3-4-8-2-11z" fill="currentColor"/><path d="M12 9c3 2 6 2 10 1" stroke="#0b0e33" stroke-width="1.4" fill="none"/></svg>',
  home:'<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M3 12l9-8 9 8M6 10v10h4v-6h4v6h4V10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  lock:'<svg viewBox="0 0 16 20" width="12" height="15" aria-hidden="true"><rect x="1" y="8" width="14" height="11" rx="2" fill="currentColor"/><path d="M4 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  up:'<svg viewBox="0 0 22 12" width="22" height="12" aria-hidden="true"><path d="M2 10l9-8 9 8" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
};
(function buildFlow() {
  const scr = $('#screen'), t1 = $('#t1');
  const add = (parent, tag, id, cls, html) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html) e.innerHTML = html; parent.appendChild(e); return e; };
  $('#gfx').removeAttribute('data-open'); $('#gfx').removeAttribute('data-tip'); $('#gfx').setAttribute('aria-label', 'Curves');
  add($('#gfx'), 'canvas', 'fcv', 'fcv');
  add(scr, 'div', 'ftop', 'ftop');          /* the mode, MANUAL and the switch symbol */
  add(scr, 'div', 'fmid', 'fmid');          /* the timer, audio pause and the banner */
  add(scr, 'div', 'mtabs', 'mtabs');        /* 1, 2 and 3 beside the measured values */
  add(scr, 'div', 'ftabs', 'ftabs');        /* the tabs down the right edge */
  add(scr, 'div', 'frm', 'frm').hidden = true;   /* the recruitment buttons under its curves */
  const adj = add(scr, 'div', 'fadj', 'fadj', '<span class="fa-n" id="faName"></span><button type="button" class="fa-b" data-fa="-1" aria-label="Lower the value">−</button><b id="faVal"></b><button type="button" class="fa-b" data-fa="1" aria-label="Raise the value">+</button><button type="button" class="fa-ok" data-fa="ok">Confirm</button><button type="button" class="fa-x" data-fa="x">Cancel</button>');
  adj.hidden = true;
  /* the membrane buttons, in a column to the right of the screen with the rotary knob under them ([SG] p. 5 and
     the product pictures) */
  const col = add(t1, 'div', 'fkeys', 'fkeys');
  const keys = [['audio', ICON.bell, 'Audio pause: mutes the alarm sounds for two minutes. The alarm messages stay on the screen.', 'Audio pause'],
    ['profile', 'Alarm<br>profile', 'Alarm profile: the alarms of the present ventilation mode with their upper and lower limits.'],
    ['start', 'Start<br>case', 'Start case: starts a new patient case with the preset gas and ventilation settings, in manual or automatic ventilation as the MAN/AUTO switch is set.'],
    ['end', 'End<br>case', 'End case: the ways of finishing a case and going to Standby.'],
    ['save', 'Save<br>screen', 'Save screen: keeps a picture of the screen (on the machine, on a USB memory).'],
    ['trends', 'Trends', 'Trends: how the measured values have changed over the case.'],
    ['timer', 'Start<br>Stop', 'Start / Stop timer: the timer is shown at the top of the screen.', 'Start or stop the timer'],
    ['reset', 'Reset', 'Reset timer: sets the timer back to zero.', 'Reset the timer'],
    ['home', ICON.home, 'Home: closes any window and goes back to the main screen with the curves.', 'Home'],
    ['layout', 'Screen<br>layout', 'Screen layout: which curves are shown, and the loops.'],
    ['menu', 'Menu', 'Menu: the System checkout, patient settings, alarm history and the system settings.']];
  keys.forEach(([id, label, tip, aria]) => {
    const b = add(col, 'button', 'fk_' + id, 'fk fk-' + id, label);
    b.type = 'button'; b.dataset.tip = tip; b.setAttribute('aria-label', (aria || label.replace('<br>', ' ')) + ' key');
    b.addEventListener('click', () => { if (id === 'audio') $('#kAudio').click(); else flowKey(id); });
  });
  col.appendChild($('#knob'));
  $('#knob').dataset.tip = 'Rotary knob: turn it to move between the touch pads (a blue frame), press it to activate the pad (blue), turn to change the value and press again to confirm.';
  /* the hardware: the O2 flush above the vaporiser slots ([SG] p. 15), the APL valve with the MAN/AUTO switch, the bag */
  const vap = $('#hwVap');
  vap.querySelector('.hw-h').innerHTML = 'Vaporiser slots<small id="vapName"></small>';
  add(vap, 'div', 'fslots', 'fslots');
  vap.dataset.tip = 'Vaporizer slots: two electronic vaporizers. The one in use is chosen on the screen (the Gas settings tab) and its concentration is set with the agent pad. Touch a slot here to fit a different vaporizer in it (a simulator aid).';
  vap.addEventListener('click', e => { const b = e.target.closest('[data-slot]'); if (b && V.power && V.selftest <= 0) { FS.slot = Number(b.dataset.slot); fopen('vapfit'); } else if (b) toast('Switch the machine on first.'); });
  const sw = add($('.hw-apl'), 'button', 'manauto', 'manauto');
  sw.type = 'button';
  sw.dataset.tip = 'MAN/AUTO switch: MAN is manual ventilation with the bag and the APL valve; AUTO is the automatic ventilation mode chosen on the screen.';
  sw.addEventListener('click', () => setManAuto(V.mode !== 'MAN'));
  $('.hw-apl').dataset.tip = 'APL valve: sets the pressure limit for manual ventilation, from SP (open, for spontaneous breathing) to 80 cmH2O. The value is shown at the bottom left of the screen.';
  $('.hw-apl .hw-h').innerHTML = 'APL valve';
  /* the APL valve of this machine: SP, then 1 to 80 cmH2O; hold − or + to keep turning */
  const aplSet = v => { const was = V.apl; V.apl = v < 1 ? 0 : clamp(Math.round(v), 1, 80); if (V.apl !== was) { clearTimeout(aplSet.t); aplSet.t = setTimeout(() => logEvent('APL valve: ' + (V.apl ? V.apl + ' cmH2O' : 'SP'), 'info'), 900); } renderHW(); renderRcol(); };
  [['aplUp', 1], ['aplDn', -1]].forEach(([id, dir]) => {
    const old = $('#' + id), b = old.cloneNode(true); old.replaceWith(b);
    let rep = null, held = false;
    const stop = () => { if (rep) { clearTimeout(rep.a); clearInterval(rep.b); rep = null; } };
    b.addEventListener('pointerdown', e => { e.preventDefault(); stop(); held = true; aplSet(V.apl + dir); rep = {a:setTimeout(() => { rep.b = setInterval(() => aplSet(V.apl + dir * 2), 110); }, 400), b:null}; });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
    b.addEventListener('click', e => { if (held && e.detail !== 0) { held = false; return; } aplSet(V.apl + dir); });
  });
  $('.hw-o2 .hw-h').textContent = 'Auxiliary O2';
  $('#kFlush').innerHTML = 'O<sub>2</sub><small>flush</small>';
  $('#kFlush').dataset.tip = 'O2 flush: hold it to send pure oxygen straight into the breathing system, past the vaporizer. It is above the vaporizer slots on the front of the machine.';
  $('#kPower').dataset.tip = 'On / Off: press to switch the machine on. In Standby, hold it for 3 seconds to switch off. To finish a case use End case beside the screen.';
  /* hold − or + beside an active pad to keep changing it, so a tablet needs no knob */
  let rep = null;
  const stop = () => { if (rep) { clearTimeout(rep.a); clearInterval(rep.b); rep = null; } };
  adj.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-fa]'); if (!b || !E) return;
    const d = Number(b.dataset.fa); if (!d) return;
    e.preventDefault(); stop(); turn(d);
    rep = {a:setTimeout(() => { rep.b = setInterval(() => { if (E) turn(d); else stop(); }, 110); }, 400), b:null};
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => adj.addEventListener(ev, stop));
  /* press and hold for the inspiratory and expiratory hold */
  scr.addEventListener('pointerdown', e => { const b = e.target.closest('[data-hold]'); if (!b) return; e.preventDefault(); ST.hold = b.dataset.hold; ST.t = 0; ST.got = false; renderWindow(); });
  ['pointerup', 'pointercancel'].forEach(ev => document.addEventListener(ev, () => { if (ST.hold) { ST.hold = null; if (win === 'hold') renderWindow(); } }));
  scr.addEventListener('keydown', e => { const b = e.target.closest && e.target.closest('[data-hold]'); if (b && (e.key === ' ' || e.key === 'Enter') && !e.repeat) { ST.hold = b.dataset.hold; ST.t = 0; ST.got = false; } });
  scr.addEventListener('keyup', e => { if (ST.hold && (e.key === ' ' || e.key === 'Enter')) { ST.hold = null; if (win === 'hold') renderWindow(); } });
  /* this machine's own buttons, before the first machine's screen handler (which would drop an active pad) */
  scr.addEventListener('click', e => {
    const fa = e.target.closest('[data-fa]');
    if (fa) {
      e.stopPropagation();
      if (fa.dataset.fa === 'ok') confirmEdit(); else if (fa.dataset.fa === 'x') cancelEdit(); else if (e.detail === 0 && E) turn(Number(fa.dataset.fa));
      return;
    }
    const b = e.target.closest('[data-fl]'); if (!b) return;
    e.stopPropagation();
    if (!V.power || V.selftest > 0 || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    cursor = -1;
    const i = b.dataset.fl.indexOf(':'), what = i < 0 ? b.dataset.fl : b.dataset.fl.slice(0, i), arg = i < 0 ? '' : b.dataset.fl.slice(i + 1);
    E = null;
    flowAct(what, arg);
  }, true);
})();
/* what is chosen in a window before Accept */
const FS = {slot:0, gas:null, end:null, sco:null, fbarUntil:0};
/* the fresh gas bars: touching them, or a fresh gas pad, brings up their pale box with the scale; it goes again after a few seconds
   (as Jake described the real screen, 22 Dec 2026; five seconds is the simulator's own) */
function fbarPop() { FS.fbarUntil = Date.now() + 5000; const el = document.querySelector('#smp .fbar'); if (el) el.classList.add('pop'); setTimeout(() => { if (Date.now() >= FS.fbarUntil) document.querySelectorAll('#smp .fbar').forEach(x => x.classList.remove('pop')); }, 5100); }
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#smp .fbar, #screen [data-key="fgf"], #screen [data-key="o2"], #screen [data-key="carrier"]')) fbarPop(); });
function flowAct(what, arg) {
  switch (what) {
    case 'open': fopen(arg); break;
    case 'close': closeWin(); break;
    case 'selmode': D = null; fopen('selmode'); break;
    case 'pick':
      if (arg === 'MAN') { scrToast('Manual ventilation is chosen with the MAN/AUTO switch beside the APL valve.'); break; }
      D = {mode:arg, set:{...V.set}, t0:B.now}; flowDerive(D.set); fopen('setmode'); break;
    case 'vset': D = {mode:V.mode === 'MAN' ? V.autoMode : V.mode, set:{...V.set}, t0:B.now}; fopen('setmode'); break;
    case 'accept': acceptMode(); break;
    case 'cancel': closeWin(); break;
    case 'gas': FS.gas = {agc:!!V.agc, agent:agentKey()}; fopen('gas'); break;
    case 'gsel': if (FS.gas) { FS.gas.agc = arg === 'agc'; renderWindow(); } break;
    case 'gvap': if (FS.gas) { FS.gas.agent = arg; renderWindow(); } break;
    case 'gok': {
      const g = FS.gas; if (!g) { closeWin(); break; }
      if (g.agent !== agentKey() && V.vap > 0) { scrToast('Set the agent to OFF before changing to the other vaporizer.'); g.agent = agentKey(); renderWindow(); break; }
      if (g.agent !== agentKey()) selectAgent(g.agent);
      if (g.agc !== !!V.agc && !setAgc(g.agc)) break;
      FS.gas = null; win = null; renderAll(); break;
    }
    case 'agcset': SC.agc = {...V.set}; if (!V.agc && SC.agc.tet < 0 && V.vap > 0 && !V.standby) SC.agc.tet = clamp(+G.ag[agentKey()].et.toFixed(1) || V.vap, agMin(), ctrlDef('tet').max); fopen('agc'); break;
    case 'agcok': {
      const a = SC.agc; if (!a) { closeWin(); break; }
      ['tfio2', 'tet', 'speed', 'minfgf', 'maxfiaa', 'carrier'].forEach(k => { V.set[k] = a[k]; });
      flowDerive(V.set); SC.agc = null; AG.predAt = -1;
      const was = !!V.agc; if (FS.gas) FS.gas.agc = true;
      if (!was && !setAgc(true)) { win = null; renderAll(); break; }
      logEvent('Automatic gas control settings accepted: target FiO2 ' + valStr('ctrl', 'tfio2', a.tfio2) + ', ' + labelFor('tet') + ' ' + valStr('ctrl', 'tet', a.tet) + ', speed ' + valStr('ctrl', 'speed', a.speed), 'info');
      win = null; renderAll(); break;
    }
    case 'agcmix': if (SC.agc) { SC.agc.carrier = SC.agc.carrier === 1 ? 0 : 1; flowDerive(SC.agc); renderWindow(); } break;
    case 'patient': SC.pd = {age:V.set.age, weight:V.set.weight, height:V.set.height, sex:V.sex, cat:V.cat, useRec:false}; fopen('patient'); break;
    case 'pcat': if (SC.pd) { SC.pd.cat = arg; if (arg === 'infant' && SC.pd.weight > 30) Object.assign(SC.pd, {weight:10, height:75, age:1}); if (arg === 'adult' && SC.pd.weight < 30) Object.assign(SC.pd, {weight:75, height:175, age:40}); renderWindow(); } break;
    case 'psex': if (SC.pd) { SC.pd.sex = SC.pd.sex === 'Male' ? 'Female' : 'Male'; renderWindow(); } break;
    case 'prec': if (SC.pd) { SC.pd.useRec = !SC.pd.useRec; renderWindow(); } break;
    case 'pok': acceptPatient(); break;
    case 'mpage': V.mpage = Number(arg) || 1; renderAll(); break;
    case 'ftab': V.ftab = arg; V.gfx = arg === 'loops' ? 'loops' : 'wave'; FL.gfx = V.gfx; if (win && win !== 'msg') win = null; renderAll(); break;
    case 'end': FS.end = {...(FS.end || {keep:true, del:true}), [arg.split('=')[0]]:arg.split('=')[1] === '1'}; renderWindow(); break;
    case 'endgo': { const k = !FS.end || FS.end.keep; FS.end = null; win = null; endCase(k); break; }
    case 'log': fopen('history'); break;
    case 'sco': scoAct(arg); break;
    case 'autoset': autoLimits(); break;
    case 'loud': V.loud = Number(arg); beep(1, 0.2, 700); renderWindow(); break;
    case 'night': V.night = arg === '1'; renderAll(); break;
    case 'wshow': V.wshow[arg] = !V.wshow[arg]; renderAll(); break;
    case 'refsave': loopSaveRef(); renderAll(); break;
    case 'refdel': if (LOOP.ref) { LOOP.ref = null; logEvent('Reference loop deleted', 'info'); } renderAll(); break;
    case 'hold': if (V.standby || V.mode === 'MAN') scrToast('The holds need automatic ventilation.'); else fopen('hold'); break;
    case 'rmview': RM.view = arg; renderAll(); break;
    case 'rmset': SC.rm = {...V.set}; fopen('rmset'); break;
    case 'rmok': if (SC.rm) { ['rmeip', 'rmpeep', 'rmafter', 'rmhold'].forEach(k => { V.set[k] = SC.rm[k]; }); flowDerive(V.set); SC.rm = null; logEvent('Auto RM settings accepted', 'info'); } win = null; renderAll(); break;
    case 'rmgo': if (RM.on) rmStop(false); else rmStart(); break;
    case 'slotfit': {
      const a = arg, i = FS.slot;
      if (V.slots[i] === agentKey() && V.vap > 0) { scrToast('Set the agent to OFF before taking this vaporizer out.'); break; }
      const wasActive = V.slots[i] === agentKey();
      if (V.slots[1 - i] === a) V.slots[1 - i] = V.slots[i];
      V.slots[i] = a;
      if (wasActive || !V.slots.includes(agentKey())) selectAgent(a);
      logEvent('Vaporizer fitted in slot ' + (i + 1) + ': ' + AGENTS[a].name, 'info'); win = null; renderAll(); break;
    }
    case 'ok': MSG = null; win = null; renderAll(); break;
    case 'timer': flowKey('timer'); break;
    case 'audio': $('#kAudio').click(); break;
  }
}

/* ---------- the System checkout ([SG] p. 4; [UM] pp. 40-48) ----------
   The prompt at start-up, the preparations, the O2 flush held for about 3 s, then the automatic tests with the
   leakage tests, and the result. The list of tests is condensed here; the leakage figure is the simulator's. A
   leakage of up to 150 ml/min passes ([UM]). */
const SCO_STEPS = ['Internal tests', 'Gas supply pressures', 'Pressure transducers', 'Safety valve', 'Flow transducers', 'Gas analyzer', 'Vaporizer 1', 'Vaporizer 2', 'Leakage: automatic ventilation', 'Leakage: manual ventilation', 'APL valve', 'Battery'];
function scoAct(arg) {
  const s = FS.sco || (FS.sco = {});
  if (arg === 'start') {
    if (!V.standby) { scrToast('The System checkout is only available in Standby.'); return; }
    if (V.testRun) return;
    if (V.vap > 0) { V.set.agent = -1; applyAgent(); }
    s.phase = 'flush'; s.flushT = 0; V.testMsg = ''; setPhysical(['seal', 'unseal']); renderAll();
  } else if (arg === 'skip') { s.phase = null; logEvent('System checkout bypassed', 'info'); win = null; renderAll(); }
  else if (arg === 'results') { s.phase = null; fopen('scores'); }
  else if (arg === 'again') { s.phase = null; renderWindow(); }
}
function scoTick(dt) {
  const s = FS.sco; if (!s || s.phase !== 'flush') return;
  if (!V.power || !V.standby) { s.phase = null; return; }
  if (G.flush) { s.flushT += dt; if (s.flushT >= 2) { s.phase = 'run'; startTest('sys'); } if (win === 'sco') renderWindow(); }
}
const flowSyncA = flowSync;
flowSync = function (dt) { flowSyncA(dt); scoTick(dt); };

/* ---------- pads ---------- */
/* A touch pad ([RM] pictures): the name, the value large, the unit under it, the lowest and highest setting in
   the bottom corners and a bar showing where the value sits; the gas pads carry a corner flag. Active is blue. */
function padEnds(key, d) {
  if (d.names) return ['', ''];
  if (key === 'agent' || key === 'tet') return ['OFF 0', fmt(d.max, 1)];
  if (key === 'tfio2') return ['30', '80 MAX'];
  if (key === 'fie') return ['1:10.0', '4.0:1'];
  if (key === 'rrmin') return ['OFF ' + d.min, String(d.max)];
  if (key === 'ftrig') return [String(d.min), '0'];
  return [fmt(d.min, d.dp || 0), fmt(d.max, d.dp || 0)];
}
function padFrac(key, d, v) {
  if (d.names) return null;
  if (key === 'fie') return IE_F.findIndex(x => Math.abs(x - v) < 1e-6) / (IE_F.length - 1);
  if (key === 'tfio2') return v > 80 ? 1 : (v - 30) / 55;
  if (v < 0 && (key === 'agent' || key === 'tet')) return 0;
  if (key === 'ftrig') return (v - d.min) / (0 - d.min);
  return clamp((v - (key === 'agent' || key === 'tet' || key === 'rrmin' ? 0 : d.min)) / Math.max(1e-6, d.max - (key === 'agent' || key === 'tet' || key === 'rrmin' ? 0 : d.min)), 0, 1);
}
const GAS_FLAG = {carrier:'hatch', o2:'hatch', tfio2:'hatch', agent:'ag', tet:'ag'};
ctlHTML = function (key, scope, val, mode, opt) {
  opt = opt || {};
  const d = defFor(scope, key), act = isAct(scope, key), v = act ? E.val : val;
  const lb = scope === 'lim' ? opt.label || limLabel(key) : labelFor(key, mode);
  const txt = valStr(scope, key, v), ends = padEnds(key, d), fr = padFrac(key, d, v);
  const left = act && E.t0 !== undefined ? Math.max(0, EDIT_TIMEOUT_S - (B.now - E.t0)) : null;
  const tip = lb + ': ' + (d.tip || '') + ' Touch the pad (it turns blue), change the value with the knob or the − and + that appear, then touch it again to confirm.';
  let mid = `<span class="v${txt.length > 5 ? ' sm' : ''}">${esc(txt)}</span>`;
  if (key === 'speed') mid = `<span class="spd" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<i class="${n <= v ? 'on' : ''}" style="height:${4 + n * 3}px"></i>`).join('')}<i class="mx ${v >= 9 ? 'on' : ''}"></i></span><span class="spn" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<b class="${n === v ? 'on' : ''}">${n}</b>`).join('')}<b class="${v >= 9 ? 'on' : ''}">max</b></span>`;
  const flag = GAS_FLAG[key] ? `<span class="flag ${GAS_FLAG[key]}"${GAS_FLAG[key] === 'ag' ? ` style="--agc:${AGENTS[agentKey()].colour}"` : ''}></span>` : '';
  return `<button class="tctl fp${act ? ' sel' : ''}${opt.lock ? ' lock' : ''}${left !== null && left <= 5 ? ' warn' : ''}${key === 'speed' ? ' speed' : ''}${opt.dim ? ' dim' : ''}" data-kf data-scope="${scope}" data-key="${key}" data-tip="${esc(tip)}" aria-pressed="${act}" aria-label="${esc(lb)} ${esc(txt)} ${esc(d.unit || '')}">`
    + flag + (opt.lock ? `<span class="lk">${ICON.lock}</span>` : '') + `<span class="lb">${esc(lb)}</span>${mid}`
    + (key === 'speed' ? '' : `<span class="u">${esc(d.unit || '')}</span><span class="mn">${esc(ends[0])}</span><span class="mx">${esc(ends[1])}</span>` + (fr === null ? '' : `<span class="bar"><i style="width:${Math.round(clamp(fr, 0, 1) * 100)}%"></i></span>`))
    + '</button>';
};

/* ---------- the pads along the bottom, the tabs above them and the − + strip ---------- */
renderRcol = function () {
  const tb = $('#tbar');
  if (!V.power || V.selftest > 0) { tb.hidden = true; $('#fadj').hidden = true; return; }
  tb.hidden = false;
  const man = V.mode === 'MAN', mode = V.mode, s = V.set, agc = V.agc && !man;
  const aplBar = V.apl > 0 ? Math.round(V.apl / 80 * 100) : 0;
  const gasKeys = agc ? ['carrier', 'speed', 'tfio2', 'tet'] : FG;
  $('#fgctl').innerHTML = `<div class="fapl${man && !V.standby ? ' act' : ''}" data-tip="APL valve value: the pressure limit for manual ventilation, set with the APL valve on the machine. SP is open, for spontaneous breathing."><span class="lb">APL</span><span class="v">${V.apl > 0 ? V.apl : 'SP'}</span><span class="mn">SP</span><span class="u">cmH2O</span><span class="mx">80</span><span class="bar"><i style="width:${aplBar}%"></i></span></div>`
    + gasKeys.map(k => ctlHTML(k, 'ctrl', s[k], mode)).join('');
  const f = F_MODE[man ? V.autoMode : mode] || F_MODE['PCV+'];
  $('#rcol').innerHTML = f.main.map(k => ctlHTML(k, 'ctrl', s[k], man ? V.autoMode : mode, {lock:RM.on && (k === 'peep' || k === 'pcab'), dim:man})).join('');
  $('#tabs').innerHTML = `<button class="ftab2 g" data-kf data-fl="gas" data-tip="Gas settings: manual gas control or automatic gas control (AGC), its settings, and which vaporizer is in use.">Gas<br>settings ${ICON.up}</button>`
    + `<button class="ftab2 v" data-kf data-fl="vset" data-tip="Ventilation settings: all the settings of the ${man ? 'preset automatic' : 'present'} ventilation mode.">Ventilation<br>settings ${ICON.up}</button>`;
  /* the − and + for the active pad */
  const adj = $('#fadj'), show = !!E;
  adj.hidden = !show;
  if (show) {
    const d = defFor(E.scope, E.key), left = Math.max(0, Math.ceil(EDIT_TIMEOUT_S - (B.now - E.t0)));
    $('#faName').textContent = (E.scope === 'lim' ? limLabel(E.key) : labelFor(E.key, D ? D.mode : mode)) + ' · ' + left + ' s';
    $('#faVal').textContent = valStr(E.scope, E.key, E.val) + (d.unit ? ' ' + d.unit : '');
  }
};
renderMenu = function () {};
renderGuide = function () {};

/* ---------- the top of the screen ---------- */
const two = n => String(Math.floor(n)).padStart(2, '0');
const hmsStr = t => two(t / 3600) + ':' + two(t % 3600 / 60) + ':' + two(t % 60);
renderModeName = function () {
  const on = V.power && V.selftest <= 0, el = $('#hdrPat'), top = $('#ftop'), mid = $('#fmid');
  el.style.visibility = top.style.visibility = mid.style.visibility = $('#mtabs').style.visibility = $('#ftabs').style.visibility = on ? '' : 'hidden';
  if (!on) return;
  const d = new Date(), man = V.mode === 'MAN', auto = man ? V.autoMode : V.mode;
  const note = V.lim.o2low < 21 ? 'Lower FiO2 alarm limit below 21%' : '';
  el.innerHTML = `<div class="dt">${two(d.getDate())}-${two(d.getMonth() + 1)}&nbsp;&nbsp;${two(d.getHours())}:${two(d.getMinutes())}</div>`
    + `<button class="pt" data-kf data-fl="patient" data-tip="Patient: category, age, weight and height. Touch to open Patient settings." aria-label="Patient settings">${infant() ? ICON.inf : ICON.pat}<span>PBW: ${pbwOf({cat:V.cat, weight:V.set.weight, height:V.set.height, sex:V.sex})} kg</span><span class="pw ${P.mains ? '' : 'batt'}" title="${P.mains ? 'Mains power' : 'Battery'}">${P.mains ? ICON.plug : ICON.batt + ' ' + Math.round(P.batt) + '%'}</span></button>`
    + `<div class="nt">${esc(note)}</div>`;
  top.innerHTML = `<button class="fmodes" data-kf data-fl="selmode" data-tip="The ventilation mode. Touch it to open Select ventilation mode. White is the mode in use; grey is waiting for the MAN/AUTO switch." aria-label="Ventilation mode: ${esc(mName(V.mode))}. Touch to select the automatic mode">`
    + `<span class="fam ${man ? 'off hid' : ''}" id="fmName">${esc(mName(auto).toUpperCase())} ${ICON.wave}</span>`
    + (V.agc ? `<span class="fag ${man || !scoPassed() ? 'off' : ''}">AGC</span>` : '')
    + `<span class="fmm ${man ? '' : 'off'}">MANUAL ${ICON.hand}</span></button>`
    + `<span class="fsw ${man ? 'man' : 'auto'}" aria-hidden="true"><i></i></span>`;
  const tm = V.timer || {t:0}, ap = V.audioPause > 0;
  mid.innerHTML = (ap ? `<span class="fap" title="Audio paused">${ICON.bell}<b>${two(V.audioPause / 60)}:${two(V.audioPause % 60)}</b></span>` : '')
    + (tm.on || tm.t > 0 ? `<span class="ftm" data-tip="Timer: started and stopped with the Start / Stop key beside the screen.">${ICON.watch}<b>${hmsStr(tm.t)}</b></span>` : '')
    + (RM.on ? `<span class="fbn"><button data-kf data-fl="rmgo">✖ Stop RM</button><b>${two(RM.t / 60)}:${two(RM.t % 60)}</b></span>` : RM.done && RM.done.ok && B.now - RM.done.at < 60 ? '<span class="fbn done">RM completed</span>' : '');
  $('#mtabs').innerHTML = [1, 2, 3].map(n => `<button class="${V.mpage === n ? 'on' : ''}" data-kf data-fl="mpage:${n}" aria-pressed="${V.mpage === n}" aria-label="Measured values, tab ${n}" data-tip="Measured values, tab ${n}${n === 3 ? ': the static measurements from the inspiratory and expiratory holds' : ''}."><span>${n}</span></button>`).join('');
  const tabs = [['wave', 'Waveforms'], ['trend', 'Short trends'], ['loops', 'Loops'], ['vr', 'VR indicator'], ['gasp', 'Gas pressure'], ['rm', 'Recruitment']];
  $('#ftabs').innerHTML = tabs.map(([k, n]) => `<button class="${V.ftab === k ? 'on' : ''}" data-kf data-fl="ftab:${k}" aria-pressed="${V.ftab === k}" data-tip="${esc(TAB_TIP_F[k])}"><span>${n}</span></button>`).join('');
  renderRM();
};
const TAB_TIP_F = {
  wave:'Waveforms: pressure, flow, volume and CO2 against time.',
  trend:'Short trends: the last 15 minutes of the main measured values.',
  loops:'Loops: the pressure-volume and flow-volume loops of each breath, with a reference loop if one is saved.',
  vr:'VR indicator: how much of the volume reflector each breath uses. The reflector stores the exhaled gas and gives it back on the next breath, so little agent is lost.',
  gasp:'Gas pressure: the pipeline and cylinder pressures of oxygen, air and nitrous oxide.',
  rm:'Recruitment: the automatic stepwise recruitment manoeuvre (in Pressure Control) with breath-by-breath pressures and compliance.'
};
/* the recruitment buttons under its curves ([RM] pictures: RM trends, Auto RM, RM settings, Start RM / Stop RM) */
function renderRM() {
  const el = $('#frm'), show = V.power && V.selftest <= 0 && !V.standby && V.ftab === 'rm';
  el.hidden = !show; if (!show) return;
  const pc = V.mode === 'PCV+';
  el.innerHTML = `<span class="seg"><button class="${RM.view === 'trends' ? 'on' : ''}" data-kf data-fl="rmview:trends" ${RM.on ? 'disabled' : ''}>RM trends</button><button class="${RM.view !== 'trends' ? 'on' : ''}" data-kf data-fl="rmview:auto">Auto RM</button></span>`
    + `<button data-kf data-fl="rmset" ${!pc || RM.on ? 'disabled' : ''} data-tip="RM settings: the highest pressures, the PEEP afterwards and the time at target, with how long the manoeuvre will take.">RM settings</button>`
    + `<button class="go" data-kf data-fl="rmgo" ${!pc ? 'disabled' : ''} data-tip="Starts the automatic recruitment manoeuvre, or stops it.">${RM.on ? '✖ Stop RM' : '▶ Start RM'}</button>`
    + (pc ? '' : '<span class="rmn">Switch to Pressure Control to enable Auto RM.</span>');
}
/* the gas supply table ([AGC] picture) and whatever else changes every second */
renderBstat = function () {
  const el = $('#bstat');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const o2 = P && !P.o2fail;
  el.innerHTML = `<table aria-label="Gas supply pressures"><tr><th></th><th>O<sub>2</sub></th><th>Air</th><th>N<sub>2</sub>O</th></tr><tr><td>pipe (bar)</td><td class="${o2 ? '' : 'bad'}">${o2 ? '4.1' : '0.0'}</td><td>4.1</td><td>4.0</td></tr><tr><td>cyl. (bar)</td><td>–</td><td>–</td><td>–</td></tr></table>`;
  if (!E) { renderModeName(); if (agcOn()) renderRcol(); }
};
/* alarm messages: the most urgent first, over the supply table while there are any (where they sit is the simulator's) */
renderAlarmBar = function () {
  const bar = $('#msgbar');
  if (!V.power || V.selftest > 0) { bar.innerHTML = ''; bar.hidden = true; return; }
  const list = topAlarms();
  bar.hidden = !list.length;
  bar.dataset.tip = 'Alarm messages, the most urgent first. Touch to see what each means and what to check.';
  bar.setAttribute('data-fl', 'log'); bar.removeAttribute('data-open');
  bar.innerHTML = list.slice(0, 2).map(a => `<span class="af ${a.p}">${PRI_MARK[a.p]} ${esc(a.t)}</span>`).join('') + (list.length > 2 ? `<span class="af more">+${list.length - 2}</span>` : '');
  $('#lamp').className = 't1-lamp' + (list.length ? ' ' + list[0].p : '');
};

/* ---------- measured values (three tabs) and the gases ---------- */
const nv = (v, dp) => v === null || v === undefined || !Number.isFinite(v) ? '--' : fmt(v, dp || 0);
function mCell(cls, name, unit, val, hi, lo, big) {
  return `<div class="mc ${cls}${big ? ' big' : ''}"><span class="n">${name}${unit ? ` <small>(${unit})</small>` : ''}</span><span class="lm">${hi === undefined || hi === null ? '' : esc(String(hi))}</span><span class="lm lo">${lo === undefined || lo === null ? '' : esc(String(lo))}</span><b>${val}</b></div>`;
}
renderMMP = function () {
  const el = $('#mmps');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; $('#smp').innerHTML = ''; return; }
  const sb = V.standby, L = V.lim, pri = {};
  topAlarms().forEach(a => { if (a.f && !pri[a.f]) pri[a.f] = a.p; });
  const al = k => pri[k] ? ' al-' + pri[k] : '';
  const mvi = M.mv !== null && M.vte > 0 && M.vti ? M.mv * M.vti / M.vte : M.mv;
  const ie = sb || V.mode === 'MAN' || M.ti === null || M.te === null || !(M.te > 0) ? null : M.ti / M.te;
  const ieTxt = ie === null ? '--' : ie >= 1 ? ie.toFixed(1) + ':1' : '1:' + (1 / ie).toFixed(1);
  const lim = (v, max, dp) => v > max || v <= 0 ? '' : fmt(v, dp || 0);
  let h;
  if (V.mpage === 3) {
    const r = ST.res || {};
    h = `<div class="mh">Calculate static<br>measurements</div>`
      + `<div class="mgrid st">` + mCell('wh', 'PEEPtot', '', nv(r.peeptot), r.peepAt || '') + mCell('wh', 'Cstat', '', nv(r.cstat), r.statAt || '')
      + mCell('wh', 'Rstat', 'cmH2O/l/s', nv(r.rstat)) + mCell('wh', 'Tc', 's', nv(r.tc, 2))
      + mCell('wh', 'Estat', '', nv(r.estat), r.statAt || '') + mCell('ye', 'PEEP', 'cmH2O', nv(r.peep)) + `</div>`
      + `<button class="mhold" data-kf data-fl="hold" data-tip="Insp./Exp. hold: hold the breath in, then out, for about 5 seconds each to measure the static compliance, resistance and total PEEP.">Insp./Exp. hold</button>`;
  } else if (V.mpage === 2) {
    const lp = loopParams();
    h = `<div class="mgrid">` + mCell('ye', 'Pplat', 'cmH2O', sb ? '--' : nv(M.pplat), '', '', true) + mCell('ye', 'Pmean', 'cmH2O', sb ? '--' : nv(M.pmean), '', '', true)
      + mCell('wh', 'Cdyn', 'ml/cmH2O', sb ? '--' : nv(lp.c)) + mCell('wh', 'Pdrive', 'cmH2O', sb || M.pplat === null || M.peep === null ? '--' : nv(M.pplat - M.peep))
      + mCell('gr', 'Ti', 's', sb ? '--' : nv(M.ti, 2)) + mCell('gr', 'RRsp', 'b/min', sb ? '--' : nv(M.fspont))
      + mCell('bl', 'Leakage', 'ml/min', sb ? '--' : nv(Math.max(0, (G.reqFg || 0) - VO2) * 1000), '', '', true) + mCell('bl', 'VTe/PBW', 'ml/kg', sb || M.vte === null ? '--' : nv(M.vte / pbwOf({cat:V.cat, weight:V.set.weight, height:V.set.height, sex:V.sex}), 1), '', '', true) + `</div>`;
  } else {
    h = `<div class="mgrid">` + mCell('ye' + al('pip'), 'Ppeak', 'cmH2O', sb ? '--' : nv(M.ppeak), L.phigh, '', true)
      /* manual ventilation: no PEEP beside Ppeak, and Ti/Ttot in place of I:E (the photograph of the hospital's machine) */
      + (V.mode === 'MAN' && !sb ? '<div class="mcell"></div>' : mCell('ye' + al('peep'), 'PEEP', 'cmH2O', sb ? '--' : nv(M.peep), '', '', true))
      + mCell('bl', 'MVi', 'l/min', sb ? '--' : nv(mvi, 1)) + (V.mode === 'MAN' && !sb ? mCell('gr', 'Ti/Ttot', '', M.ti > 0 && M.te > 0 ? (M.ti / (M.ti + M.te)).toFixed(2) : '--') : mCell('gr', 'I:E', '', ieTxt))
      + mCell('bl' + al('vt'), 'VTi', 'ml', sb ? '--' : nv(M.vti)) + mCell('bl' + al('vt'), 'VTe', 'ml', sb ? '--' : nv(M.vte))
      + mCell('bl' + al('mv'), 'MVe', 'l/min', sb ? '--' : nv(M.mv, 1), lim(L.mvhigh, ALIM.mvhigh.max, 1), lim(L.mvlow, 1e9, 1), true)
      + mCell('gr', 'RR', 'b/min', sb ? '--' : nv(M.ftot), '', '', true) + `</div>`;
  }
  el.innerHTML = h;
  renderSMP(pri);
};
/* the fresh gas bars: the two gases of the mix in l/min on a scale that is finer at low flows ([RM] picture:
   0, 0.5, 1, 5, 10, 20), and with automatic gas control the agent in ml of liquid an hour ([AGC] picture) */
const flowY = f => { const pts = [[0, 0], [0.5, 22], [1, 34], [5, 62], [10, 80], [20, 100]]; for (let i = 1; i < pts.length; i++) if (f <= pts[i][0]) return pts[i - 1][1] + (f - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]) * (pts[i][1] - pts[i - 1][1]); return 100; };
renderSMP = function (pri) {
  const el = $('#smp');
  if (!V.power || V.selftest > 0) { el.innerHTML = ''; return; }
  const sb = V.standby, et = etco2kPa(), moving = !sb && B.now - B.lastStart < 12 && !G.ySealed && !P.disc, L = V.lim;
  const al = k => pri && pri[k] ? ' al-' + pri[k] : '';
  const lim = (v, max, dp) => v > max || v <= 0 ? '<i class="off">✕</i>' : fmt(v, dp || 0);
  const row = (cls, name, unit, fi, etv, dp, fiLim, etLim, colour) => `<div class="gr ${cls}"${colour ? ` style="--gc:${colour}"` : ''}><span class="n">${name} <small>(${unit})</small></span><span class="lm">${fiLim || ''}</span><b class="fi">${sb || fi === null ? '--' : fmt(fi, dp)}</b><span class="lm e">${etLim || ''}</span><b class="et">${sb || etv === null ? '--' : fmt(etv, dp)}</b></div>`;
  let h = `<div class="gh"><span>Fi</span><span>Et</span></div>`
    + row('co2' + al('co2'), 'CO<sub>2</sub>', 'kPa', et === null ? null : Math.round((G.ico2 || 0) * 10) / 10, et === null || !moving ? null : et, 1, '1.0', `${lim(L.etco2high, ALIM.etco2high.max, 1)}<br>${lim(L.etco2low, 1e9, 1)}`)
    + row('o2' + al('o2'), 'O<sub>2</sub>', '%', G.fio2, moving ? G.eto2 : null, 0, `${lim(L.o2high, ALIM.o2high.max)}<br>${lim(L.o2low, 1e9)}`, '');
  if (G.fin2o > 0.5 || G.etn2o > 0.5 || V.set.carrier === 1) h += row('n2o', 'N<sub>2</sub>O', '%', G.fin2o, moving ? G.etn2o : null, 0, '', '', '#7aa7d9');
  const seen = agentsSeen(), cur = agentKey(), list = seen.length ? seen : (V.set.agent >= 0 || V.agc && V.set.tet >= 0 ? [cur] : []);
  list.slice(0, 2).forEach(a => { h += row('ag' + al('ag') + al('mac'), AGENTS[a].short.toUpperCase(), '%', G.ag[a].fi, moving ? G.ag[a].et : null, 1, fmt(AGENTS[a].max, 1), fmt(Math.min(AGENTS[a].max, 3 * macAge(MAC40[a], patientAge())), 1), AGENTS[a].colour); });
  /* the bars */
  const fg = G.fg || freshGas(), n2o = V.set.carrier === 1, fO2 = sb ? 0 : fg.mixer * V.set.o2 / 100, fB = sb ? 0 : fg.mixer - fO2;
  const agc = agcOn();
  h += `<div class="fbar${agc ? ' agc' : ''}${Date.now() < FS.fbarUntil ? ' pop' : ''}" data-tip="The fresh gas: oxygen and ${n2o ? 'nitrous oxide' : 'air'} in litres a minute${agc ? ', and the agent being used in millilitres of liquid an hour' : ''}."><div class="fb-h"><span>O<sub>2</sub></span><span>${n2o ? 'N<sub>2</sub>O' : 'Air'}</span></div>`
    + `<div class="fb-s">${[20, 10, 5, 1, 0.5, 0].map(v => `<i style="bottom:${flowY(v)}%">${v}</i>`).join('')}</div>`
    + `<div class="fb-c"><i class="o" style="height:${flowY(fO2)}%"></i><i class="b" style="height:${flowY(fB)}%"></i></div>`
    + `<div class="fb-v"><b>${fmt(fO2, 1)}</b> ${fmt(fB, 1)}<small>l/min</small></div></div>`;
  if (agc) {
    const mlh = AG.mlh || 0, ly = v => v <= 0 ? 0 : clamp(Math.log10(Math.max(1, v)) / 3 * 100, 0, 100);
    h += `<div class="fbar agb" style="--gc:${AGENTS[cur].colour}"><div class="fb-h"><span>${AGENTS[cur].short.toUpperCase()}</span></div><div class="fb-s">${[1000, 100, 10, 1].map(v => `<i style="bottom:${ly(v)}%">${v}</i>`).join('')}</div><div class="fb-c"><i class="a" style="height:${ly(mlh)}%"></i></div><div class="fb-v"><b>${fmt(mlh, 0)}</b><small>ml/h</small></div></div>`;
  }
  /* MAC, with the patient's age, and MAC brain */
  const mac = xMAC(), mb = macBrain(), showMac = !sb && moving && (mac > 0.05 || list.length);
  h += `<div class="fmac${al('mac')}" data-tip="MAC: the end-tidal agents and N2O added together as multiples of the MAC for the patient's age. 1 MAC is the end-tidal concentration at which half of patients do not move to a surgical incision. ** means there is no valid value."><span class="n">MAC<small>Age: ${patientAge()}</small></span><b>${showMac ? fmt(mac, 1) : '**'}</b></div>`
    + `<div class="fmb" data-tip="MAC brain: an estimate of how much agent has reached the brain. It rises and falls more slowly than the end-tidal MAC. ** means it cannot be trusted at the moment (it needs about 10 minutes of steady breaths)."><span class="n">MAC brain</span><b>${!sb && mb !== null && (mb > 0.05 || mac > 0.05) ? fmt(mb, 1) : '**'}</b></div>`
    + (agc ? `<div class="ftot" data-tip="Tot FGF: the total fresh gas flow automatic gas control is using now."><span class="n">Tot FGF<small>(l/min)</small></span><b>${fmt(fg.total, 1)}</b></div>` : '');
  el.innerHTML = h;
};

/* ---------- Standby ([SG] p. 5 drawing) ---------- */
renderStandbyPage = function () {
  const el = $('#sbpage');
  const show = V.power && V.selftest <= 0 && V.standby;
  el.hidden = !show; $('#gfx').style.visibility = $('#mmps').style.visibility = $('#smp').style.visibility = show ? 'hidden' : '';
  $('#mtabs').hidden = $('#ftabs').hidden = show;
  if (!show) return;
  const t = V.tests, ok = scoPassed(), bad = t.sys === 'fail' || t.leak === 'fail';
  el.innerHTML = `<div class="sb-top"><b>STANDBY</b><span>PRESS “START CASE” TO START VENTILATION</span></div>
    <div class="sb-box"><div class="sb-d">${esc(ok || bad ? (t.leakAt || t.sysAt || '') : '')}</div>
      <div class="sb-r ${ok ? 'ok' : bad ? 'bad' : 'no'}">${ok ? 'SYSTEM CHECKOUT PASSED' : bad ? 'SYSTEM CHECKOUT FAILED' : 'SYSTEM CHECKOUT NOT PERFORMED'}</div>
      <div class="sb-b">${ok || bad ? '<button class="wb" data-kf data-fl="open:scores" data-tip="View results: what the last System checkout found.">View results</button>' : ''}<button class="wb" data-kf data-fl="open:sco" data-tip="System checkout: the checks before the first patient of the day.">System checkout</button></div></div>
    <div class="sb-box sm"><button class="wb" data-kf data-fl="patient" data-tip="Patient settings: category, age, weight, height and the recommended values.">Patient settings</button></div>`;
};

/* ---------- the hardware beside the screen ---------- */
const renderHWA = renderHW;
renderHW = function () {
  renderHWA();
  const sw = $('#manauto'), man = V.mode === 'MAN', on = V.power && V.selftest <= 0;
  sw.className = 'manauto ' + (man ? 'man' : 'auto');
  sw.setAttribute('aria-label', 'MAN/AUTO switch, now at ' + (man ? 'MAN' : 'AUTO'));
  sw.innerHTML = `<span class="${man ? 'on' : ''}">MAN</span><span class="${man ? '' : 'on'}">AUTO</span>`;
  $('#aplVal').textContent = V.apl > 0 ? V.apl : 'SP';
  $('#vapName').textContent = V.vap > 0 ? AGENTS[agentKey()].name + ' ' + fmt(V.vap, 1) + ' %' : 'agent OFF';
  /* each vaporiser drawn as a cassette in its slot: the agent's colour on the lid and filler cap, a sight glass with
     the liquid level, a status lamp and the locking handle (the simulator's own drawing) */
  $('#fslots').innerHTML = (V.slots || ['sev', 'iso']).map((a, i) => {
    const act = a === agentKey(), run = act && V.vap > 0 && on && !V.standby;
    const lvl = clamp((190 + (AG_KEYS.indexOf(a) * 37) % 90 - Math.min(150, Math.round(G.used[a] * 1000 / AGENTS[a].liq))) / 300, 0.03, 1) * (act && evOn('vapempty') ? 0.04 : 1);
    return `<button type="button" class="slot${act ? ' act' : ''}${act && V.vap > 0 ? ' run' : ''}" data-slot="${i}" style="--gc:${AGENTS[a].colour}" aria-label="Vaporiser slot ${i + 1}: ${AGENTS[a].name}${act ? ', in use' : ''}. Touch to fit a different vaporiser">
      <svg viewBox="0 0 112 176" aria-hidden="true"><defs><linearGradient id="vb${i}" x1="0" x2="1"><stop offset="0" stop-color="#c9ced3"/><stop offset=".18" stop-color="#f6f7f8"/><stop offset=".8" stop-color="#e3e6e9"/><stop offset="1" stop-color="#aeb4ba"/></linearGradient></defs>
      <rect x="6" y="2" width="100" height="172" rx="5" fill="#3b4046"/><rect x="10" y="6" width="92" height="164" rx="3" fill="#23272b"/>
      <rect x="14" y="30" width="84" height="136" rx="6" fill="url(#vb${i})" stroke="#8b9198"/>
      <path d="M14 36a6 6 0 0 1 6-6h72a6 6 0 0 1 6 6v20H14z" fill="var(--gc)" stroke="rgba(0,0,0,.35)"/>
      <rect x="40" y="10" width="32" height="22" rx="4" fill="var(--gc)" stroke="rgba(0,0,0,.45)"/><rect x="46" y="14" width="20" height="5" rx="2" fill="rgba(0,0,0,.25)"/>
      <text x="56" y="49" text-anchor="middle" font-size="11.5" font-weight="700" fill="#151515">${AGENTS[a].name}</text>
      <rect x="24" y="66" width="16" height="74" rx="7" fill="#f4f6f7" stroke="#6d747b"/><rect x="26.5" y="${(68 + 70 * (1 - lvl)).toFixed(1)}" width="11" height="${(70 * lvl).toFixed(1)}" rx="5" fill="var(--gc)" opacity=".8"/>
      <g stroke="#6d747b" stroke-width="1"><path d="M43 70h5M43 86h3M43 103h5M43 120h3M43 137h5"/></g>
      <text x="51" y="73" font-size="7" fill="#555">max</text><text x="51" y="140" font-size="7" fill="#555">min</text>
      <circle cx="78" cy="76" r="6" fill="${run ? '#35d06a' : act ? '#f2c230' : '#7a8086'}" stroke="#3d4247"/>${run ? '<circle cx="78" cy="76" r="9" fill="none" stroke="#35d06a" opacity=".5"/>' : ''}
      <rect x="64" y="96" width="28" height="40" rx="4" fill="#d3d7db" stroke="#7d848b"/><rect x="69" y="${act ? 118 : 101}" width="18" height="13" rx="3" fill="#5f666d"/>
      <rect x="20" y="146" width="72" height="14" rx="2" fill="#fff" stroke="#9aa0a6"/><text x="56" y="156.5" text-anchor="middle" font-size="8.5" font-weight="700" fill="#333">${act ? (V.vap > 0 ? 'DELIVERING' : 'SELECTED') : 'STANDBY'}</text></svg>
      <small class="sr">${act ? (V.vap > 0 ? 'delivering' : 'selected') : 'standby'}</small></button>`; }).join('');
  /* the Start case half is lit green while a case is running (the photo of Worcester's machine, 21 Dec 2026) */
  $('#fk_start').classList.toggle('lit', on && !V.standby); $('#fk_end').classList.remove('lit');
  $('#fk_audio').classList.toggle('lit', on && V.audioPause > 0); $('#fk_timer').classList.toggle('lit', on && V.timer && V.timer.on);
};

/* ---------- windows ---------- */
const radio = (on, fl, label, extra) => `<button class="frad${on ? ' on' : ''}" data-kf data-fl="${fl}" role="radio" aria-checked="${on}" ${extra || ''}><span>${label}</span><i></i></button>`;
const wfoot = (...b) => `<div class="wfoot">${b.join('')}</div>`;
const wbtn = (label, fl, cls, extra) => `<button class="wb ${cls || ''}" data-kf data-fl="${fl}" ${extra || ''}>${label}</button>`;
function limPad(key) { return key ? ctlHTML(key, 'lim', V.lim[key], null, {label:ALIM[key].label + (key === 'apnoea' ? '' : key.endsWith('low') ? ' lower' : ' upper')}) : '<span class="nop"></span>'; }
renderWindow = function () {
  const w = $('#win');
  if (!win) { w.hidden = true; return; }
  let h = '', cls = '';
  const s = V.set;
  if (win === 'selmode') {
    const cur = V.mode === 'MAN' ? V.autoMode : V.mode;
    h = `<div class="wtitle">Select ventilation mode</div><div class="wbody selm">
      <div class="fbox man"><div class="fbh">${ICON.hand} MAN</div>${radio(V.mode === 'MAN', 'pick:MAN', 'Manual')}</div>
      <div class="fbox auto"><div class="fbh">${ICON.wave} AUTO</div>${AUTO_MODES.map(m => radio(m === cur, 'pick:' + m, esc(MODE_LONG[m]), `data-tip="${esc(MODE_TIP_F[m])}"`)).join('')}</div></div>`
      + wfoot(wbtn('Close', 'close'));
  } else if (win === 'setmode' && D) {
    const f = F_MODE[D.mode], T = 60 / D.set.rate, isV = D.mode === 'SCMV' || D.mode === 'SIMV';
    const info = D.mode === 'SPONT' ? [['Backup', D.set.rrmin > 0 ? D.set.rrmin + ' b/min' : 'OFF']]
      : [['Ti', fmt(D.set.ti, 2) + ' s (' + Math.round(D.set.ti / T * 100) + '%)']].concat(isV ? [['Insp. flow', fmt(D.set.vt / 1000 / Math.max(0.2, D.set.ti * (1 - D.set.pause / 100)) * 60, 0) + ' l/min']] : []).concat(D.mode === 'SCMV' || D.mode === 'APVcmv' || D.mode === 'SIMV' ? [['MV', fmt(D.set.vt * D.set.rate / 1000, 1) + ' l/min']] : []);
    h = `<div class="wtitle">Set Ventilation Mode</div><div class="wbody setm">
      <div class="smn">${esc(mName(D.mode).toUpperCase())}</div>
      <div class="sinfo">${info.map(r => `<div><span>${r[0]}</span><b>${esc(r[1])}</b></div>`).join('')}</div>
      <div class="sgs">${f.groups.map(([g, keys]) => `<div class="sg"><div class="sgrp">${g}</div><div class="spads">${keys.map(k => ctlHTML(k, 'draft', D.set[k], D.mode)).join('')}</div></div>`).join('')}</div>
      <p class="wnote">${V.mode === 'MAN' ? 'The MAN/AUTO switch is at MAN: Accept presets this mode for when the switch goes to AUTO.' : V.standby ? 'Accept presets this mode for the case.' : D.mode === V.mode ? 'Accept applies these settings.' : 'Accept starts this mode with these settings.'}</p></div>`
      + wfoot(wbtn('Accept', 'accept', 'acc'), wbtn('Cancel', 'cancel', 'foc'));
  } else if (win === 'gas' && FS.gas) {
    const g = FS.gas, ch = g.agc !== !!V.agc || g.agent !== agentKey();
    const lvl = a => 190 + (AG_KEYS.indexOf(a) * 37) % 90 - Math.min(150, Math.round(G.used[a] * 1000 / AGENTS[a].liq));
    h = `<div class="wtitle">Gas settings</div><div class="wbody gasw">
      <fieldset class="fbox"><legend>Select gas delivery</legend>${radio(!g.agc, 'gsel:man', 'Manual gas control')}${radio(g.agc, 'gsel:agc', 'AGC', `data-tip="Automatic gas control: you set a target inspired oxygen and a target end-tidal agent, and the machine adjusts the fresh gas and the vaporizer to reach and hold them."`)}
        <button class="wb wide" data-kf data-fl="agcset" data-tip="AGC settings: the targets, the speed and the additional settings.">AGC settings</button>
        <p class="wnote">${scoPassed() ? 'AGC works in the automatic ventilation modes. In manual ventilation the gas is set by hand.' : 'AGC cannot be activated until the System checkout has been passed.'}</p></fieldset>
      ${(V.slots || []).map((a, i) => `<fieldset class="fbox vz" style="--gc:${AGENTS[a].colour}"><legend>Vaporizer ${i + 1}</legend><div class="vg" aria-hidden="true"><span>300</span><span>150</span><span>0</span><i><em style="height:${clamp(lvl(a) / 300 * 100, 3, 100)}%"></em></i></div><b>${AGENTS[a].name}</b>${radio(g.agent === a, 'gvap:' + a, 'In use', `aria-label="Use ${AGENTS[a].name}"`)}</fieldset>`).join('')}</div>`
      + (ch ? wfoot(wbtn('Accept', 'gok', 'acc'), wbtn('Cancel', 'cancel', 'foc')) : wfoot(wbtn('Close', 'close')));
  } else if (win === 'agc' && SC.agc) {
    const a = SC.agc, mac = a.tet > 0 ? a.tet / macNow() : 0, mn = a.carrier === 1 ? (100 - Math.min(80, a.tfio2)) * 0.9 / macAge(MAC40.n2o, patientAge()) : 0;
    h = `<div class="wtitle">Set AGC</div><div class="wbody agcw">
      <div class="smn">AGC</div>
      <div class="sinfo"><div><span>${esc(labelFor('tet'))}</span><b>${fmt(mac, 1)} MAC</b></div><div><span>N<sub>2</sub>O</span><b>${fmt(mn, 1)} MAC</b></div><div class="sum"><span></span><b>${fmt(mac + mn, 1)} MAC</b></div></div>
      <div class="sgrp">Target concentrations</div><div class="spads">${ctlHTML('tfio2', 'agc', a.tfio2)}${ctlHTML('tet', 'agc', a.tet)}</div>
      <div class="sgrp">Estimated time to target</div><div class="spads">${ctlHTML('speed', 'agc', a.speed)}<span class="pmini">${agcOn() && AG.pred && AG.pred.reach !== null ? 'about ' + Math.max(1, Math.round(AG.pred.reach / 60)) + ' min at the present speed' : 'shown in the prediction tool once AGC is running'}</span></div>
      <div class="sgrp">Additional settings</div><div class="spads">${ctlHTML('minfgf', 'agc', a.minfgf)}${ctlHTML('maxfiaa', 'agc', a.maxfiaa)}<button class="tctl fp mix" data-kf data-fl="agcmix" aria-label="Gas mix ${a.carrier === 1 ? 'O2/N2O' : 'O2/AIR'}. Touch to change"><span class="flag hatch"></span><span class="lb">Gas mix</span><span class="v sm">${a.carrier === 1 ? 'O2/N2O' : 'O2/AIR'}</span></button></div></div>`
      + wfoot(wbtn('Accept', 'agcok', 'acc'), wbtn('Cancel', 'cancel', 'foc'));
  } else if (win === 'patient' && SC.pd) {
    const pd = SC.pd, r = recommended(pd), inf = pd.cat === 'infant';
    const dv = (k, range) => `<div class="pdr"><span>${CTRL[k].label}<small>${range}</small></span>${ctlHTML(k, 'pd', pd[k])}</div>`;
    h = `<div class="wtitle">Patient settings</div><div class="wbody patw">
      <fieldset class="fbox cat"><legend>Category</legend>${radio(inf, 'pcat:infant', ICON.inf + ' Infant<small>VT 20 – 350 ml</small>')}${radio(!inf, 'pcat:adult', ICON.pat + ' Adult<small>VT 100 – 2000 ml</small>')}</fieldset>
      <fieldset class="fbox pdat"><legend>Data</legend>${dv('age', '1 – 120 years')}${dv('weight', '3 – 300 kg')}${dv('height', '50 – 250 cm')}
        <div class="pdr"><span>Gender</span><button class="wb" data-kf data-fl="psex" aria-label="Gender ${pd.sex}. Touch to change">${pd.sex}</button></div>
        <div class="pdr pb"><span>Predicted body weight:</span><b>${pbwOf(pd)} kg</b></div></fieldset>
      <fieldset class="fbox prec"><legend>Recommended values</legend><div><span>Tidal volume:<small>6 ml/kg</small></span><b>${r.vt} ml</b></div><div><span>Resp. rate:</span><b>${r.rr} b/min</b></div><div><span>Minute volume:</span><b>${fmt(r.mv, 1)} l/min</b></div>
        <button class="fchk${pd.useRec ? ' on' : ''}" data-kf data-fl="prec" role="checkbox" aria-checked="${pd.useRec}"><span>Use recommended values</span><i>${pd.useRec ? '✔' : ''}</i></button></fieldset></div>`
      + wfoot(wbtn('Accept', 'pok', 'acc'), wbtn('Cancel', 'cancel', 'foc'));
  } else if (win === 'profile') {
    const rows = [['Ppeak', 'cmH2O', null, 'phigh', M.ppeak, 0], ['MVe', 'l/min', 'mvlow', 'mvhigh', M.mv, 1], ['RR', 'b/min', 'rrlow', 'rrhigh', M.ftot, 0], ['PEEP', 'cmH2O', 'peeplow', 'peephigh', M.peep, 0],
      ['EtCO2', 'kPa', 'etco2low', 'etco2high', etco2kPa(), 1], ['FiCO2', 'kPa', null, 'fico2high', etco2kPa() === null ? null : G.ico2 || 0, 1], ['FiO2', '%', 'o2low', 'o2high', G.fio2, 0], ['Apnea', 's', null, 'apnoea', null, 0]];
    cls = 'wide';
    const prh = '<div class="prh"><span></span><span>Lower limit</span><span>Now</span><span>Upper limit</span></div>';
    h = `<div class="wtitle">Alarm profile</div><div class="wbody profw">
      <div class="prcols">${prh}${prh}${rows.map(r => `<div class="prr"><span class="pn">${r[0]}<small>${r[1]}</small></span>${limPad(r[2])}<b>${V.standby || r[4] === null || r[4] === undefined ? '--' : fmt(r[4], r[5])}</b>${limPad(r[3])}</div>`).join('')}</div>
      <p class="wnote">${V.mode === 'MAN' ? 'Manual ventilation' : esc(mName(V.mode))}: the alarms that apply now. In manual ventilation the PEEP limits do not apply. Autoset places the ventilation limits around the values measured now.</p></div>`
      + wfoot(wbtn('Autoset', 'autoset'), wbtn('Alarm history', 'log'), wbtn('Close', 'close', 'foc'));
  } else if (win === 'history') {
    h = `<div class="wtitle">Alarm history and event log</div>` + bufferHTML().replace('style="top:52px"', 'style="top:40px;bottom:270px"').replace(/<div class="wfoot">[\s\S]*?<\/div>$/, '')
      + `<div class="wbody" style="top:290px"><table class="wtable"><tbody>${history.slice(0, 60).map(e => `<tr><td>${e.wall}</td><td>${e.p !== 'info' && PRI_MARK[e.p] ? PRI_MARK[e.p] + ' ' : ''}${esc(e.t)}</td></tr>`).join('') || '<tr><td colspan="2">No events.</td></tr>'}</tbody></table></div>`
      + wfoot(wbtn('Close', 'close', 'foc'));
  } else if (win === 'sco') {
    const sc = FS.sco || {}, r = V.testRun, t = V.tests, ok = scoPassed(), bad = t.sys === 'fail' || t.leak === 'fail';
    const frac = r ? (r.kind === 'sys' ? r.t / r.dur * 0.72 : 0.72 + r.t / r.dur * 0.28) : ok ? 1 : 0;
    if (sc.phase === 'flush') {
      h = `<div class="wtitle">System checkout</div><div class="wbody scow"><div class="smn">Manual check</div>
        <p class="big">Press and hold the O<sub>2</sub> flush for about 3 seconds.</p><div class="prog"><i style="width:${Math.round(clamp((sc.flushT || 0) / 2, 0, 1) * 100)}%"></i></div>
        <p class="wnote">The O2 flush is above the vaporizer slots on the machine. Make sure the Y-piece is on the test plug and the APL valve is not at SP.</p></div>` + wfoot(wbtn('Cancel', 'sco:again'));
    } else if (r || (sc.phase === 'run' && (ok || bad))) {
      const n = Math.floor(frac * SCO_STEPS.length);
      h = `<div class="wtitle">System checkout</div><div class="wbody scow"><div class="smn">${r ? 'Automatic tests running…' : ok ? 'System checkout passed' : 'System checkout failed'}</div>
        <div class="prog"><i style="width:${Math.round(frac * 100)}%"></i></div>
        <ul class="scl">${SCO_STEPS.map((x, i) => `<li class="${i < n ? (bad && !r && i === n - 1 ? 'bad' : 'ok') : i === n && r ? 'run' : bad && !r && i === n ? 'bad' : ''}">${x}</li>`).join('')}</ul>
        <div class="tc-msg" id="tcMsg">${r ? r.msg : (V.testMsg || '')}</div></div>`
        + (r ? '' : wfoot(bad ? wbtn('Repeat', 'sco:again') : '', wbtn(ok ? 'OK' : 'Close', 'close', 'foc')));
    } else {
      h = `<div class="wtitle">System checkout</div><div class="wbody scow"><div class="smn">Start the System checkout?</div>
        <p class="wnote big2">It must be passed before the first patient of the day. Before you start:</p>
        <ul class="scp"><li>Y-piece on the test plug</li><li>APL valve not at SP</li><li>CO<sub>2</sub> absorber and water trap in place</li><li>vaporizers filled and locked</li><li>gas supply connected, backup cylinders checked</li><li>a self-inflating bag and suction to hand</li></ul>
        <p class="wnote">${ok ? 'Last passed ' + esc(t.leakAt || '') + '.' : bad ? 'The last System checkout failed: ' + (V.testMsg || '') : 'Not performed since the machine was switched on.'} Shortened here: the real sequence takes several minutes and has more manual steps.</p></div>`
        + wfoot(wbtn('Start', 'sco:start', 'acc', V.standby ? '' : 'disabled'), wbtn('Bypass', 'sco:skip', '', 'data-tip="Bypass: go on without the System checkout, for an emergency. Automatic gas control cannot then be used."'));
    }
  } else if (win === 'scores') {
    const t = V.tests, ok = scoPassed();
    h = `<div class="wtitle">System checkout results</div><div class="wbody scow"><div class="smn">${ok ? 'Passed' : t.sys || t.leak ? 'Failed' : 'Not performed'} ${esc(t.leakAt || t.sysAt || '')}</div>
      <ul class="scl">${SCO_STEPS.map((x, i) => `<li class="${ok ? 'ok' : t.sys === 'ok' && i < 8 ? 'ok' : ''}">${x}${ok && x.startsWith('Leakage') ? ` <small>${x.includes('manual') ? 60 : 40} ml/min (limit 150)</small>` : ''}</li>`).join('')}</ul>
      <p class="wnote">${ok ? '' : esc((V.testMsg || '').replace(/^[✔✖] /, ''))}</p></div>` + wfoot(wbtn('Close', 'close', 'foc'));
  } else if (win === 'endcase') {
    const e = FS.end || (FS.end = {keep:true, del:true});
    h = `<div class="wtitle">End case</div><div class="wbody endw"><div class="smn">Go to Standby</div>
      <fieldset class="fbox"><legend>Settings</legend>${radio(!e.keep, 'end:keep=0', 'Retrieve settings from start-up configuration')}${radio(e.keep, 'end:keep=1', 'Keep current settings')}</fieldset>
      <fieldset class="fbox"><legend>Patient trends and clinical logs</legend>${radio(!e.del, 'end:del=0', 'Save to USB memory')}${radio(e.del, 'end:del=1', 'Delete')}</fieldset>
      <p class="wnote">Ventilation and the fresh gas stop in Standby. Saving to a USB memory is not simulated.</p></div>`
      + wfoot(wbtn('Go to Standby', 'endgo', 'acc'), wbtn('Cancel', 'cancel', 'foc'));
  } else if (win === 'menu') {
    h = `<div class="wtitle">Menu</div><div class="wbody menw">
      <div class="mg2">${wbtn('Alarm history and event log', 'log')}${wbtn('Patient settings', 'patient')}${wbtn('System checkout', 'open:sco', '', V.standby ? '' : 'disabled')}${wbtn('System checkout results', 'open:scores')}</div>
      <div class="mg2"><div><div class="sgrp">Alarm sound volume</div><div class="wrow vol"><button class="wb nar" data-kf data-fl="loud:${Math.max(1, V.loud - 1)}" aria-label="Quieter"${V.loud <= 1 ? ' disabled' : ''}>−</button><b aria-live="polite">${V.loud}</b><span>of 10</span><button class="wb nar" data-kf data-fl="loud:${Math.min(10, V.loud + 1)}" aria-label="Louder"${V.loud >= 10 ? ' disabled' : ''}>+</button></div></div>
      <div><div class="sgrp">Screen brightness</div><div class="wrow">${wbtn('Day', 'night:0', V.night ? '' : 'acc')}${wbtn('Night', 'night:1', V.night ? 'acc' : '')}</div></div></div>
      <p class="wnote">The contents of this menu are the simulator's own selection. Sound only plays if "Alarm sound" above the simulator is on.</p></div>` + wfoot(wbtn('Close', 'close', 'foc'));
  } else if (win === 'layout') {
    const chk = (k, label) => `<button class="fchk${V.wshow[k] ? ' on' : ''}" data-kf data-fl="wshow:${k}" role="checkbox" aria-checked="${!!V.wshow[k]}"><span>${label}</span><i>${V.wshow[k] ? '✔' : ''}</i></button>`;
    h = `<div class="wtitle">Screen layout</div><div class="wbody layw">
      <fieldset class="fbox"><legend>Waveforms (pressure and flow are always shown)</legend><div class="lay3">${chk('vol', 'Volume')}${chk('co2', 'CO<sub>2</sub>')}${chk('agent', 'Agent')}</div></fieldset>
      <fieldset class="fbox"><legend>Loops</legend>${chk('overlay', 'Overlay loops (keep the last two)')}
        <div class="wrow">${wbtn('Save reference loop', 'refsave')}${wbtn('Delete reference', 'refdel', '', LOOP.ref ? '' : 'disabled')}</div><p class="wnote">${LOOP.ref ? 'Reference loop saved at ' + esc(LOOP.ref.at) + '.' : 'No reference loop saved.'}</p></fieldset></div>` + wfoot(wbtn('Close', 'close', 'foc'));
  } else if (win === 'trends') {
    cls = 'wide';
    h = `<div class="wtitle">Trends</div><div class="wbody trw"><canvas id="ftr" class="ftr" aria-label="Trends of the measured values over the case"></canvas></div>` + wfoot(wbtn('Close', 'close', 'foc'));
  } else if (win === 'hold') {
    cls = 'dialog';
    h = `<div class="wtitle">Insp./Exp. hold</div><div class="wbody holdw"><p><b>Press and hold button to hold breath.</b></p>
      <div class="wrow"><button class="wb hb2${ST.hold === 'insp' ? ' acc' : ''}" data-kf data-hold="insp">Insp.<br>hold</button><button class="wb hb2${ST.hold === 'exp' ? ' acc' : ''}" data-kf data-hold="exp">Exp.<br>hold</button></div>
      <p>To calculate static measurements:<br>&nbsp;1. Hold inspiration for approx. 5 s<br>&nbsp;2. Hold expiration for approx. 5 s<br>&nbsp;3. Read result on tab 3</p></div>` + wfoot(wbtn('Close', 'close', 'foc'));
  } else if (win === 'rmset' && SC.rm) {
    const pl = rmPlan(SC.rm);
    h = `<div class="wtitle">Auto RM settings</div><div class="wbody setm"><div class="smn">AUTO RM</div>
      <div class="sinfo"><div><span>Duration</span><b>${Math.floor(pl.dur / 60)} min ${Math.round(pl.dur % 60)} s</b></div><div><span>Steps</span><b>${RM_STEPS} × ${RM_BREATHS} breaths</b></div></div>
      <div class="sgrp">Recruitment</div><div class="spads">${ctlHTML('rmeip', 'rm', SC.rm.rmeip)}${ctlHTML('rmpeep', 'rm', SC.rm.rmpeep)}${ctlHTML('rmhold', 'rm', SC.rm.rmhold)}</div>
      <div class="sgrp">After the manoeuvre</div><div class="spads">${ctlHTML('rmafter', 'rm', SC.rm.rmafter)}<span class="pmini">PC above PEEP goes back to ${SC.rm.pcab} cmH2O.</span></div>
      <p class="wnote">The pressures step up together, are held at the top for the time at target, then the PEEP after the manoeuvre is set. Check the patient can tolerate it first: high pressures lower the blood pressure.</p></div>`
      + wfoot(wbtn('Accept', 'rmok', 'acc'), wbtn('Cancel', 'cancel', 'foc'));
  } else if (win === 'vapfit') {
    cls = 'small';
    h = `<div class="wtitle">Vaporizer slot ${FS.slot + 1}</div><div class="wbody holdw"><p><b>Fit which vaporizer in this slot?</b></p>
      <div class="wrow">${AG_KEYS.map(a => `<button class="wb hb2 ${V.slots[FS.slot] === a ? 'acc' : ''}" data-kf data-fl="slotfit:${a}">${AGENTS[a].name}</button>`).join('')}</div>
      <p>A simulator aid: on the machine you lift one vaporizer out and dock another. Ranges: sevoflurane 0.3 to 8 %, isoflurane 0.3 to 5 %, desflurane 1.0 to 18 %.</p></div>` + wfoot(wbtn('Cancel', 'close', 'foc'));
  } else if (win === 'msg' && MSG) {
    cls = 'dialog';
    h = `<div class="wtitle">${esc(MSG.title)}</div><div class="wbody holdw">${MSG.text.split('\n\n').map(p => `<p>${esc(p)}</p>`).join('')}</div>` + wfoot(wbtn('OK', 'ok', 'foc'));
  } else { win = null; w.hidden = true; return; }
  w.hidden = false; w.className = 'win fwin ' + cls; w.innerHTML = h;
};
/* the mirror for the facilitator's controller: this machine's name, and automatic gas control */
const ventStateNowA = ventStateNow;
ventStateNow = function () {
  const st = ventStateNowA();
  st.mon.agc = V.agc ? 1 : 0; st.mon.tfio2 = V.set.tfio2 > 80 ? 100 : V.set.tfio2; st.mon.tet = V.set.tet; st.mon.spd = V.set.speed; st.mon.tetmax = ctrlDef('tet').max; st.mon.sco = scoPassed() ? 1 : 0;
  st.mon.apl = V.apl;
  return st;
};
