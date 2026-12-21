/* ======================= the second anaesthetic machine: the curves and the other tabs =======================
   [RM] and [AGC] pictures: pressure (yellow), flow (green), volume (blue) and CO2 (grey) one under the other, each
   with its top-of-scale number and name at the top left and a dotted zero line; with automatic gas control the
   prediction tool under them. Line widths, fonts and the exact colours are the simulator's. */
const FCV = $('#fcv'), FW = 594, FH = 530;
const FCOL = {p:'#ecdc5c', f:'#59c97a', v:'#5ea6e6', c:'#d3d6da', grid:'#3a4254', txt:'#9aa3b5', eip:'#f0a04a'};
const ffont = (s, b) => (b ? '600 ' : '') + s + 'px "Arial Narrow","Roboto Condensed","Helvetica Neue",Arial,sans-serif';
const bufA = new Float32Array(NBUF);   /* the agent curve, worked out from the CO2 curve when it is drawn */
function fctx(cv, W, H) {
  const dpr = Math.min(2, window.devicePixelRatio || 1) * 1.25;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  return ctx;
}
function dotted(ctx, x0, y, x1, c) { ctx.save(); ctx.strokeStyle = c || FCOL.grid; ctx.lineWidth = 1; ctx.setLineDash([1, 3]); ctx.beginPath(); ctx.moveTo(x0, y + 0.5); ctx.lineTo(x1, y + 0.5); ctx.stroke(); ctx.restore(); }
/* one curve against time, sweeping left to right with a gap ahead of the newest point */
function fWave(ctx, y0, h, buf, lo, hi, colour, name, unit) {
  const L = 34, R = FW - 6, T = y0 + 16, Bm = y0 + h - 6;
  const Y = v => Bm - (clamp(v, lo, hi) - lo) / (hi - lo) * (Bm - T);
  ctx.strokeStyle = FCOL.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y0 + 0.5); ctx.lineTo(FW, y0 + 0.5); ctx.stroke();
  ctx.fillStyle = FCOL.txt; ctx.font = ffont(11); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(String(hi), 6, y0 + 9); ctx.fillText(name + '  (' + unit + ')', 40, y0 + 9);
  if (lo < 0) ctx.fillText(String(lo), 6, Bm - 2);
  dotted(ctx, L, Y(0), R);
  const gap = Math.round(0.4 / SAMPLE_DT);
  ctx.strokeStyle = colour; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.beginPath();
  let pen = false;
  for (let i = 0; i < NBUF; i++) {
    const ahead = (i - bufIdx + NBUF) % NBUF;
    if (ahead < gap) { pen = false; continue; }
    const x = L + i / (NBUF - 1) * (R - L), y = Y(buf[i]);
    if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
  }
  ctx.stroke();
}
function bufMax(buf, abs) { let m = 0; for (let i = 0; i < NBUF; i++) { const v = abs ? Math.abs(buf[i]) : buf[i]; if (v > m) m = v; } return m; }
/* the prediction tool ([SG] pp. 26-27, [AGC]): the measured end-tidal agent up to now, the predicted course as a
   dotted line, the target as a dotted grey line, now as a white line, and the minutes until the target is reached */
function fPredict(ctx, y0, h) {
  const L = 34, R = FW - 6, T = y0 + 18, Bm = y0 + h - 16, a = agentKey(), pr = AG.pred;
  ctx.strokeStyle = FCOL.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y0 + 0.5); ctx.lineTo(FW, y0 + 0.5); ctx.stroke();
  const target = pr ? pr.target : V.set.tet;
  let top = Math.max(1, target > 0 ? target * 1.3 : 0, G.ag[a].et * 1.2);
  G.trend.forEach(q => { if (q.et > top) top = q.et; });
  top = niceTop(top, [1, 2, 3, 4, 6, 8, 12, 18]);
  const X = m => L + (m + 10) / 30 * (R - L), Y = v => Bm - clamp(v, 0, top) / top * (Bm - T);
  ctx.fillStyle = FCOL.txt; ctx.font = ffont(11); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText('Et' + AGENTS[a].short.toUpperCase() + ' (%)', 6, y0 + 9); ctx.fillText(String(top), 6, T + 2); ctx.fillText('0', 6, Bm);
  ctx.textAlign = 'right'; ctx.fillText('Prediction', FW - 8, y0 + 9);
  ctx.textAlign = 'center'; [-10, -5, 5, 10, 15, 20].forEach(m => ctx.fillText((m > 0 ? '+' : '') + m + (Math.abs(m) === 10 || m === 20 ? ' min' : ''), X(m), y0 + h - 6));
  ctx.fillStyle = '#fff'; ctx.fillText(wallClock(), X(0), y0 + h - 6);
  dotted(ctx, L, Bm, R);
  if (target > 0) dotted(ctx, X(0), Y(target), R, '#b9bfca');
  ctx.strokeStyle = AGENTS[a].colour; ctx.lineWidth = 2; ctx.beginPath();
  let pen = false;
  G.trend.forEach(q => { const m = (q.t - B.now) / 60; if (m < -10 || q.et === null || q.et === undefined) { pen = false; return; } const x = X(m), y = Y(q.et); if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; } });
  if (pen) ctx.lineTo(X(0), Y(G.ag[a].et));
  ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(0) + 0.5, T - 4); ctx.lineTo(X(0) + 0.5, Bm + 2); ctx.stroke();
  if (!pr) return;
  ctx.save(); ctx.strokeStyle = AGENTS[a].colour; ctx.lineWidth = 1.6; ctx.setLineDash([2, 3]); ctx.beginPath();
  pr.pts.forEach((q, i) => { const x = X(q[0] / 60), y = Y(q[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.stroke(); ctx.restore();
  if (pr.reach !== null && pr.target >= 0 && pr.reach > 20) {
    const x = X(pr.reach / 60), y = Y(pr.target);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = AGENTS[a].colour; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = ffont(13, true); ctx.textAlign = 'left';
    ctx.fillText(Math.max(1, Math.round(pr.reach / 60)) + ' min' + (pr.target > 0 ? ' (' + fmt(pr.mac, 1) + ' MAC)' : ''), Math.min(x + 10, FW - 110), y - 12);
  } else if (pr.target >= 0 && pr.reach === null) {
    ctx.fillStyle = '#fff'; ctx.font = ffont(12); ctx.textAlign = 'right'; ctx.fillText('more than 20 min', R, T + 4);
  }
}
/* a loop: the current breath over the last one or two, and the reference loop dashed */
function fLoop(ctx, y0, h, title, ux, uy, xr, yr, colour, ix, iy) {
  const L = 60, R = FW - 150, T = y0 + 26, Bm = y0 + h - 26;
  const X = v => L + (clamp(v, xr[0], xr[1]) - xr[0]) / (xr[1] - xr[0]) * (R - L), Y = v => Bm - (clamp(v, yr[0], yr[1]) - yr[0]) / (yr[1] - yr[0]) * (Bm - T);
  ctx.strokeStyle = FCOL.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y0 + 0.5); ctx.lineTo(FW, y0 + 0.5); ctx.stroke();
  ctx.fillStyle = FCOL.txt; ctx.font = ffont(11); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(title, 6, y0 + 10);
  ctx.textAlign = 'right'; [yr[0], yr[1]].forEach(v => ctx.fillText(String(v), L - 6, Y(v))); ctx.fillText(uy, L - 6, (T + Bm) / 2);
  ctx.textAlign = 'center'; [xr[0], xr[1]].forEach(v => ctx.fillText(String(v), X(v), Bm + 10)); ctx.fillText(ux, (L + R) / 2, Bm + 12);
  ctx.strokeStyle = '#6b7385'; ctx.beginPath(); ctx.moveTo(X(Math.max(0, xr[0])) + 0.5, T); ctx.lineTo(X(Math.max(0, xr[0])) + 0.5, Bm); ctx.moveTo(L, Y(Math.max(0, yr[0])) + 0.5); ctx.lineTo(R, Y(Math.max(0, yr[0])) + 0.5); ctx.stroke();
  const trace = (pts, style, width, dash) => {
    if (!pts || pts.length < 2) return;
    ctx.save(); ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.setLineDash(dash || []);
    ctx.beginPath(); pts.forEach((q, i) => { const x = X(q[ix]), y = Y(q[iy]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); ctx.restore();
  };
  if (V.wshow.overlay) { ctx.globalAlpha = 0.4; trace(LOOP.prev[1], colour, 1.2); ctx.globalAlpha = 0.6; trace(LOOP.prev[0], colour, 1.2); ctx.globalAlpha = 1; }
  if (LOOP.ref) trace(LOOP.ref.pts, '#ffffff', 1.4, [5, 4]);
  /* the last complete breath stays on the screen while the present one is drawn over it */
  ctx.globalAlpha = LOOP.cur.length > 8 ? 0.55 : 1; trace(LOOP.prev[0], colour, 2); ctx.globalAlpha = 1;
  if (LOOP.cur.length > 8) trace(LOOP.cur, colour, 2.2);
}
function fNum(ctx, x, y, name, unit, val, colour) {
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = colour || '#fff'; ctx.font = ffont(13, true); ctx.fillText(name, x, y);
  ctx.fillStyle = FCOL.txt; ctx.font = ffont(10); ctx.fillText(unit, x, y + 13);
  ctx.textAlign = 'right'; ctx.fillStyle = colour || '#fff'; ctx.font = ffont(30, true); ctx.fillText(val, x + 132, y + 14);
}
/* a small trend against time */
function fTrend(ctx, x0, y0, w, h, title, series, top, t0, t1) {
  const L = x0 + 34, R = x0 + w - 8, T = y0 + 18, Bm = y0 + h - 8;
  const X = t => L + (t - t0) / (t1 - t0) * (R - L), Y = v => Bm - clamp(v, 0, top) / top * (Bm - T);
  ctx.strokeStyle = FCOL.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0 + 0.5); ctx.lineTo(x0 + w, y0 + 0.5); ctx.stroke();
  ctx.fillStyle = FCOL.txt; ctx.font = ffont(11); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(String(top), x0 + 6, y0 + 9); ctx.fillText(title, x0 + 40, y0 + 9);
  dotted(ctx, L, Bm, R);
  series.forEach(([k, c, dash]) => {
    ctx.save(); ctx.strokeStyle = c; ctx.lineWidth = 1.8; ctx.setLineDash(dash || []); ctx.beginPath();
    let pen = false;
    G.trend.forEach(q => { const v = q[k]; if (q.t < t0 || v === null || v === undefined) { pen = false; return; } const x = X(q.t), y = Y(v); if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; } });
    ctx.stroke(); ctx.restore();
  });
}
const trendMax = (k, floor, t0) => G.trend.reduce((m, q) => q.t >= t0 && q[k] !== null && q[k] !== undefined && q[k] > m ? q[k] : m, floor);
function trendRows(t0) {
  const a = agentKey();
  return [['Ppeak (cmH2O)', [['pip', FCOL.p]], niceTop(trendMax('pip', 0, t0) * 1.1, [20, 40, 60, 80, 120])],
    ['MVe (l/min)', [['mv', FCOL.v]], niceTop(trendMax('mv', 0, t0) * 1.1, [5, 10, 15, 20, 40])],
    ['EtCO2 (kPa)', [['co2', FCOL.c]], niceTop(trendMax('co2', 0, t0) * 1.1, [6, 8, 10, 12])],
    ['O2 (%)  Fi, Et dashed', [['fio2', '#fff'], ['eto2', '#fff', [4, 3]]], 100],
    [AGENTS[a].short.toUpperCase() + ' (%)  Fi, Et dashed', [['fi', AGENTS[a].colour], ['et', AGENTS[a].colour, [4, 3]]], niceTop(Math.max(trendMax('fi', 0, t0), trendMax('et', 0, t0)) * 1.1, [1, 2, 4, 8, 12, 18])],
    ['MAC', [['mac', '#e7e9ee']], niceTop(trendMax('mac', 0, t0) * 1.1, [1, 2, 3, 5])],
    ['Cdyn (ml/cmH2O)', [['cdyn', FCOL.eip]], niceTop(trendMax('cdyn', 0, t0) * 1.1, [25, 50, 100, 150, 200])]];
}
/* the recruitment curves ([RM] pictures): EIP and PEEP on top with the planned steps dotted, Cdyn underneath,
   breath by breath, and the three numbers on the right */
function fRecruit(ctx) {
  const L = 44, R = FW - 190, t0 = (RM.on ? RM.t0 : RM.done ? RM.done.at - (RM.plan ? RM.plan.dur : 60) : B.now) - 90, span = 300;
  const X = t => L + clamp((t - t0) / span, 0, 1) * (R - L);
  const top1 = RM.on || RM.done ? niceTop((V.set.rmeip || 40) + 5, [30, 45, 60, 80]) : niceTop(Math.max(30, (M.ppeak || 0) + 10), [30, 45, 60, 80]);
  const cmax = niceTop(RM.hist.reduce((m, q) => q.cdyn > m ? q.cdyn : m, 20) * 1.2, [30, 60, 90, 150, 250]);
  const T1 = 60, B1 = 215, T2 = 250, B2 = 390;
  const Y1 = v => B1 - clamp(v, 0, top1) / top1 * (B1 - T1), Y2 = v => B2 - clamp(v, 0, cmax) / cmax * (B2 - T2);
  ctx.fillStyle = FCOL.txt; ctx.font = ffont(12); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(RM.view === 'trends' ? 'RM trends' : 'Auto RM', 10, 16);
  ctx.font = ffont(11); ctx.fillText(top1 + '   (cmH2O)', 10, T1 - 6); ctx.fillText(cmax + '   (ml/cmH2O)', 10, T2 - 6);
  ctx.strokeStyle = FCOL.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, B1 + 6.5); ctx.lineTo(R + 20, B1 + 6.5); ctx.moveTo(0, B2 + 6.5); ctx.lineTo(FW, B2 + 6.5); ctx.stroke();
  const now = X(B.now);
  ctx.strokeStyle = '#8d95a6'; ctx.beginPath(); ctx.moveTo(now + 0.5, T1 - 12); ctx.lineTo(now + 0.5, B2 + 6); ctx.stroke();
  const line = (k, Y, c) => { ctx.strokeStyle = c; ctx.lineWidth = 1.6; ctx.beginPath(); let pen = false; RM.hist.forEach(q => { if (q.t < t0 || q[k] === null || q[k] === undefined) return; const x = X(q.t), y = Y(q[k]); if (pen) { ctx.lineTo(x, ctx.__ly); ctx.lineTo(x, y); } else { ctx.moveTo(x, y); pen = true; } ctx.__ly = y; }); ctx.stroke(); };
  line('eip', Y1, FCOL.eip); line('peep', Y1, FCOL.p); line('cdyn', Y2, '#e7e9ee');
  /* the plan, dotted: from now when it has not started, from its start while it runs */
  const pl = RM.on ? RM.plan : V.mode === 'PCV+' && !V.standby && RM.view !== 'trends' ? rmPlan() : null;
  if (pl) {
    const s0 = RM.on ? RM.t0 : B.now;
    ['eip', 'peep'].forEach(k => {
      ctx.save(); ctx.strokeStyle = k === 'eip' ? FCOL.eip : FCOL.p; ctx.setLineDash([2, 3]); ctx.lineWidth = 1.4; ctx.beginPath();
      ctx.moveTo(X(s0), Y1(pl.from[k]));
      pl.pts.forEach(q => { ctx.lineTo(X(s0 + q.t), ctx.__py === undefined ? Y1(pl.from[k]) : ctx.__py); ctx.lineTo(X(s0 + q.t), Y1(q[k])); ctx.__py = Y1(q[k]); });
      ctx.lineTo(X(s0 + pl.dur), ctx.__py); ctx.lineTo(X(s0 + pl.dur), Y1(pl.after[k])); ctx.lineTo(R, Y1(pl.after[k])); ctx.stroke(); ctx.restore(); ctx.__py = undefined;
      ctx.fillStyle = k === 'eip' ? FCOL.eip : FCOL.p; ctx.font = ffont(11, true); ctx.textAlign = 'center';
      ctx.fillText(String(pl.pts[pl.pts.length - 1][k]), X(s0 + pl.ramp + 6), Y1(pl.pts[pl.pts.length - 1][k]) - 8);
      ctx.textAlign = 'right'; ctx.fillText(String(pl.after[k]), R - 2, Y1(pl.after[k]) - 8);
    });
    ctx.fillStyle = '#fff'; ctx.font = ffont(11, true); ctx.textAlign = 'left';
    ctx.fillText(Math.floor(pl.dur / 60) + ' min ' + Math.round(pl.dur % 60) + ' s', X(s0) + 4, B1 - 2);
  }
  ctx.fillStyle = FCOL.txt; ctx.font = ffont(10); ctx.textAlign = 'center';
  ctx.fillText('−1.5 min', X(t0) + 22, B2 + 18); ctx.fillText('0 min', X(t0 + 90), B2 + 18); ctx.fillText('+3.5 min', R - 8, B2 + 18); ctx.textAlign = 'right'; ctx.fillText(wallClock(), FW - 8, B2 + 18);
  const last = RM.hist[RM.hist.length - 1] || {};
  fNum(ctx, FW - 180, 120, 'EIP', '(cmH2O)', nv(last.eip), FCOL.eip); fNum(ctx, FW - 180, 180, 'PEEP', '(cmH2O)', nv(last.peep), FCOL.p); fNum(ctx, FW - 180, 320, 'Cdyn', '(ml/cmH2O)', nv(last.cdyn), '#fff');
  if (V.mode !== 'PCV+') { ctx.fillStyle = '#fff'; ctx.font = ffont(15); ctx.textAlign = 'left'; ctx.fillText('Switch to Pressure Control to', L + 110, 120); ctx.fillText('enable Auto RM.', L + 110, 140); }
}
drawWaves = function () {
  const on = V.power && V.selftest <= 0 && !V.standby;
  if (!on) { if (FCV.width) FCV.getContext('2d').clearRect(0, 0, FCV.width, FCV.height); return; }
  loopTick();
  const ctx = fctx(FCV, FW, FH), tab = V.ftab;
  if (tab === 'trend') {
    const t0 = B.now - 900, rows = trendRows(t0).slice(0, 6), h = (FH - 20) / rows.length;
    rows.forEach((r, i) => fTrend(ctx, 0, i * h, FW, h, r[0], r[1], r[2], t0, B.now));
    ctx.fillStyle = FCOL.txt; ctx.font = ffont(11); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('−15 min                                                            now', FW / 2, FH - 9);
  } else if (tab === 'loops') {
    const all = [LOOP.cur].concat(LOOP.prev, LOOP.ref ? [LOOP.ref.pts] : []);
    let vmax = 0, fmax = 0; all.forEach(l => l.forEach(q => { if (q[1] > vmax) vmax = q[1]; if (Math.abs(q[2]) > fmax) fmax = Math.abs(q[2]); }));
    const pTop = niceTop(V.lim.phigh, [20, 40, 60, 80, 120]), vTop = niceTop(vmax * 1.08, [100, 250, 500, 750, 1000, 1500, 2000]), fTop = niceTop(fmax * 1.05, [30, 60, 90, 120, 180]);
    fLoop(ctx, 0, 265, 'Volume - Pressure', 'cmH2O', 'ml', [0, pTop], [0, vTop], FCOL.p, 0, 1);
    fLoop(ctx, 265, 265, 'Flow - Volume', 'ml', 'l/min', [0, vTop], [-fTop, fTop], FCOL.f, 1, 2);
    const lp = loopParams();
    fNum(ctx, FW - 140, 60, 'Cdyn', '(ml/cmH2O)', nv(lp.c), '#fff'); fNum(ctx, FW - 140, 120, 'R', '(cmH2O/l/s)', nv(lp.r), '#fff'); fNum(ctx, FW - 140, 180, 'Tc', '(s)', nv(lp.tc, 2), '#fff');
    if (LOOP.ref) { ctx.fillStyle = FCOL.txt; ctx.font = ffont(11); ctx.textAlign = 'left'; ctx.fillText('- - reference ' + LOOP.ref.at, FW - 140, 240); }
  } else if (tab === 'vr') {
    /* The volume reflector ([UM]: 1.2 l, driven by oxygen): the exhaled gas waits in it and is pushed back on the
       next breath. How full each breath makes it is worked out here from the tidal volume and the fresh gas flow;
       how the machine itself shows this is not in the sources, so this picture is the simulator's. */
    const vt = M.vte || 0, T = 60 / Math.max(4, M.ftot || V.set.rate), fgB = (G.fg ? G.fg.total : 0) * 1000 * T / 60, used = clamp(Math.max(0, vt - fgB), 0, 1500), pct = used / 1200;
    ctx.fillStyle = FCOL.txt; ctx.font = ffont(12); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('Volume reflector', 10, 16);
    const x0 = 60, w = FW - 120, y = 150, hh = 70;
    ctx.fillStyle = '#1b2233'; ctx.fillRect(x0, y, w, hh);
    ctx.fillStyle = pct > 1 ? '#e0563f' : '#59c97a'; ctx.fillRect(x0, y, w * clamp(pct, 0, 1), hh);
    ctx.strokeStyle = '#8d95a6'; ctx.strokeRect(x0 + 0.5, y + 0.5, w, hh);
    ctx.fillStyle = '#fff'; ctx.font = ffont(13); ctx.textAlign = 'left'; ctx.fillText('patient side', x0, y - 14); ctx.textAlign = 'right'; ctx.fillText('drive gas (O2) side', x0 + w, y - 14);
    ctx.textAlign = 'center'; ctx.font = ffont(34, true); ctx.fillText(Math.round(pct * 100) + ' %', FW / 2, y + hh + 50);
    ctx.font = ffont(13); ctx.fillStyle = FCOL.txt;
    ['of the 1.2 l reflector used by each breath', 'Exhaled gas stored and given back: ' + Math.round(used) + ' ml a breath', 'Fresh gas a breath: ' + Math.round(fgB) + ' ml'].forEach((t, i) => ctx.fillText(t, FW / 2, y + hh + 86 + i * 22));
    if (pct > 1) { ctx.fillStyle = '#ffb4a6'; ctx.fillText('The breath is larger than the reflector: drive gas reaches the patient and dilutes the agent.', FW / 2, y + hh + 160); }
  } else if (tab === 'gasp') {
    const o2 = P && !P.o2fail;
    ctx.fillStyle = FCOL.txt; ctx.font = ffont(12); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('Gas supply pressure  (bar)', 10, 16);
    [['O2', o2 ? '4.1' : '0.0', '–'], ['Air', '4.1', '–'], ['N2O', '4.0', '–']].forEach((g, i) => {
      const x = 150 + i * 150;
      ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = ffont(18, true); ctx.fillText(g[0], x, 90);
      ctx.font = ffont(40, true); ctx.fillStyle = i === 0 && !o2 ? '#ff6a5a' : '#fff'; ctx.fillText(g[1], x, 170); ctx.fillStyle = '#fff'; ctx.fillText(g[2], x, 270);
    });
    ctx.textAlign = 'left'; ctx.font = ffont(14); ctx.fillStyle = FCOL.txt; ctx.fillText('Pipeline', 14, 170); ctx.fillText('Cylinder', 14, 270);
    ctx.font = ffont(12); ctx.fillText('The pressures are typical pipeline values, not measured. No backup cylinders are open.', 14, 340);
  } else if (tab === 'rm') {
    fRecruit(ctx);
  } else {
    const pred = agcOn(), rows = [[bufP, -5, niceTop(Math.max(V.lim.phigh * 0.5, bufMax(bufP) + 3), [20, 30, 40, 60, 80, 120]), FCOL.p, 'Pressure', 'cmH2O'], null];
    const fTop = niceTop(bufMax(bufF, true) * 1.05, [20, 30, 40, 50, 60, 90, 120, 180]);
    rows[1] = [bufF, -fTop, fTop, FCOL.f, 'Flow', 'l/min'];
    if (V.wshow.vol) rows.push([bufV, 0, niceTop(bufMax(bufV) * 1.08, [100, 200, 400, 600, 800, 1000, 1500, 2000]), FCOL.v, 'Volume', 'ml']);
    if (V.wshow.co2) rows.push([bufC, 0, niceTop(bufMax(bufC) * 1.1, [6, 8, 10, 12]), FCOL.c, 'CO2', 'kPa']);
    /* the agent curve, as on the photograph of the hospital's machine: the inspired concentration during
       inspiration, falling to the end-tidal value as the patient breathes out. Drawn from the CO2 curve's
       shape (the two are measured from the same gas sample). */
    if (V.wshow.agent) {
      const a = G.ag[agentKey()], et = etco2kPa() || 0, fi = a.fi, ex = bufMax(bufC) > 0.3 ? a.et : fi;
      for (let i = 0; i < NBUF; i++) bufA[i] = et > 0.3 ? fi - (fi - ex) * clamp(bufC[i] / et, 0, 1) : fi;
      rows.push([bufA, 0, niceTop(Math.max(fi, ex) * 1.3, [1, 2, 4, 6, 8, 12, 18]), AGENTS[agentKey()].colour || FCOL.p, AGENTS[agentKey()].name, '%']);
    }
    const ph = pred ? 104 : 0, h = (FH - ph) / rows.length;
    rows.forEach((r, i) => fWave(ctx, i * h, h, r[0], r[1], r[2], r[3], r[4], r[5]));
    if (pred) fPredict(ctx, FH - ph, ph);
  }
  const tr = win === 'trends' && $('#ftr');
  if (tr) {
    const W = 900, H = 470, c2 = fctx(tr, W, H), t1 = B.now, t0 = G.trend.length ? Math.min(G.trend[0].t, t1 - 300) : t1 - 300, rows = trendRows(t0), cw = W / 2, rh = (H - 22) / 4;
    rows.forEach((r, i) => fTrend(c2, (i % 2) * cw, Math.floor(i / 2) * rh, cw, rh, r[0], r[1], r[2], t0, t1));
    c2.fillStyle = FCOL.txt; c2.font = ffont(12); c2.textAlign = 'center'; c2.textBaseline = 'middle';
    c2.fillText(G.trend.length < 2 ? 'The trends fill in as the case goes on (one point every 5 seconds).' : 'The last ' + Math.max(1, Math.round((t1 - t0) / 60)) + ' minutes, oldest on the left', W / 2, H - 9);
  }
};
