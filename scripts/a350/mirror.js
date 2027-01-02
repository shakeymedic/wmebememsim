/* What reaches the patient, as the shared report gives it, with two corrections for a patient who cannot breathe
   (paralysed or apnoeic): a disconnected circuit ventilates nothing at all, and a machine that has stopped still
   has the patient on it, so it goes on reporting (no ventilation, room air) instead of dropping out. */
function anaesPhys() {
  const p = physNow(), still = P.apnoea || P.pr.sedated || P.passive;
  if (V.power && V.ambient) { p.on = 1; p.conn = 0; p.fio2 = 0.21; p.peep = 0; if (still) p.r = 0; }
  else if (P.disc && still) p.r = 0;
  /* a breath well short of the dead space (a closed airway, a total leak) ventilates nothing */
  else if (still && p.on && P.vtAvg < 0.12) p.r = 0;
  /* the depth of anaesthesia the patient is at: end-tidal agent and N2O as a multiple of MAC (the patient model uses it) */
  p.mac = Math.round(xMAC() * 100) / 100;
  return p;
}
function ventStateNow() {
  const state = !V.power ? 'off' : V.selftest > 0 ? 'selftest' : V.ambient ? 'ambient' : V.standby ? 'standby' : 'ventilating';
  const mk = modeKey(), c = modeCtrls(mk);
  const show = k => CTRL[k].label + ' ' + valStr('ctrl', k, V.set[k]) + (CTRL[k].unit ? ' ' + CTRL[k].unit : '');
  const ctl = c.vent.concat(FG).filter(k => V.set[k] !== undefined && CTRL[k]).map(show).join(' · ')
    + (mk === 'MAN' ? ' · APL ' + (V.apl > 0 ? V.apl + ' cmH2O' : 'Spont') + (G.autoBag ? ' · Hands-free bag ' + G.bagRate + '/min' : '') : '') + (V.vap > 0 ? ' · ' + AGENTS[agentKey()].short + ' ' + fmt(V.vap, 1) + '%' : '');
  const limKeys = Object.keys(ALIM).filter(k => !ALIM[k].hidden && V.lim[k] !== undefined);
  const lim = limKeys.map(k => limLabel(k) + ' ' + valStr('lim', k, V.lim[k])).join(' · ');
  const mon = {};
  ['ppeak', 'pplat', 'peep', 'vte', 'mv', 'ftot', 'autopeep'].forEach(k => { const v = finiteOr(M[k]); if (v !== null) mon[k] = v; });
  if (V.power && !V.standby) {
    mon.fio2 = finiteOr(G.fio2);
    mon.fgf = finiteOr(G.fg ? G.fg.total : 0);
    if (G.etag > 0.04) mon.etag = finiteOr(G.etag);
    const mac = xMAC(); if (mac > 0.05) mon.mac = finiteOr(mac);
    /* the rest of the gas field, for the anaesthetic layout of the patient monitor (data/anaes.js):
       numbers only, so the mirror's rules (mon: any number) already allow them */
    const moving = B.now - B.lastStart < 12 && !G.ySealed && !P.disc;
    mon.fiag = finiteOr(Math.round(G.fiag * 100) / 100); mon.fin2o = finiteOr(Math.round(G.fin2o * 10) / 10);
    mon.etn2o = finiteOr(Math.round(G.etn2o * 10) / 10);
    mon.eto2 = finiteOr(moving ? Math.round(G.eto2 * 10) / 10 : 0);
    mon.fico2 = finiteOr(Math.round((G.ico2 || 0) * 100) / 100) || 0;
    mon.agk = AG_KEYS.indexOf(agentKey());   /* which agent: 0 sevoflurane, 1 isoflurane, 2 desflurane */
    const lp = loopParams(); if (lp.c !== null) mon.cdyn = finiteOr(Math.round(lp.c));
  }
  /* the hardware, for the controller's machine panel (numbers, as the mirror's rules ask): the dial and its agent,
     the APL valve, the bag, the Y-piece, the O2 switch and flowmeter, O2+, the view, and whether ALARM RESET has
     anything to acknowledge. Sent in every state, so the panel is right before therapy starts. */
  mon.vap = finiteOr(V.vap) || 0; mon.agk = AG_KEYS.indexOf(agentKey()); mon.agmax = AGENTS[agentKey()].max;
  mon.apl = finiteOr(V.apl) || 0; mon.bagon = G.autoBag ? 1 : 0; mon.bagrate = finiteOr(G.bagRate) || 0;
  mon.ysl = G.ySealed ? 1 : 0; mon.o2sw = V.o2sw === 'add' ? 1 : 0; mon.aux = finiteOr(V.auxO2) || 0;
  mon.flush = G.flush ? 1 : 0; mon.loops = V.gfx === 'loops' ? 1 : 0;
  mon.ack = active.has('xmaclow') || active.has('xmaclow2') ? 1 : 0;
  if (V.power && !V.standby) { const em = xMAC(), im = inspMAC(); mon.xmac = finiteOr(Math.round(em * 100) / 100) || 0; mon.imac = finiteOr(Math.round(im * 100) / 100) || 0; const ek = etco2kPa(); if (Number.isFinite(ek)) mon.etco2 = Math.round(ek * 10) / 10; }
  const lv = JSON.stringify(limKeys.map(k => [k, limLabel(k), V.lim[k], String(valStr('lim', k, V.lim[k])), ALIM[k].unit || ''])).slice(0, 1500);
  return {
    state, mode:mk, label:String(modeLabel()).slice(0, 24), ctl:ctl.slice(0, 300), lim:lim.slice(0, 300), mon,
    o2:finiteOr(measuredO2()) || 0,
    alarms:topAlarms().map(a => a.p + ':' + a.t).join('|').slice(0, 600),
    win:String(win || '').slice(0, 16), locked:false, sex:V.sex, height:V.set.height, ibw:finiteOr(calcIBW()) || 0,
    tests:('system ' + (V.tests.sys || 'not done') + ', leak ' + (V.tests.leak || 'not done')).slice(0, 40),
    embedded:EMBEDDED, model:'a350', phys:anaesPhys(), sv:settingsJSON(mk, c), lv, ts:Date.now()
  };
}
