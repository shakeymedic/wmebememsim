/* the three curves: Paw, Flow and CO2. The IFU does not give the colours (they are configurable, and the agent
   and gas colours follow ISO 5359): these are the simulator's, with CO2 grey as in the ISO gas colours. */
function waveOpts() {
  const ph = V.lim.phigh;
  const pTop = niceTop(Math.max(ph, G.circP + 5), [20, 40, 60, 80, 100]);
  let fmax = 0; for (let i = 0; i < NBUF; i++) fmax = Math.max(fmax, Math.abs(bufF[i]));
  const fTop = niceTop(fmax * 1.05, [30, 60, 90, 120, 180]);
  let cmax = 0; for (let i = 0; i < NBUF; i++) cmax = Math.max(cmax, bufC[i]);
  const cTop = niceTop(cmax * 1.1, [6, 8, 10, 12]);
  return {
    paw: {ymin:-5, ymax:pTop, colour:'#ffd84a', label:'Paw', unit:'cmH2O', ticks:[0, pTop / 2, pTop], lines:[{v:ph, c:'#e5372b'}], marks:false},
    flow:{ymin:-fTop, ymax:fTop, colour:'#7fd3ff', label:'Flow', unit:'L/min', ticks:[-fTop, 0, fTop]},
    co2: {ymin:0, ymax:cTop, colour:'#d8d8d8', label:'CO2', unit:'kPa', ticks:[0, cTop / 2, cTop]}
  };
}
/* ---------- the loops ([IFU1] pp. 109-111): pressure-volume and flow-volume, the current breath over the five
   before it, and a saved reference loop. The layout (the two loops in place of the Paw and Flow curves, with the
   CO2 curve kept underneath) and the colours are the simulator's. ---------- */
const LOOP = {cur:[], prev:[], ref:null, last:-1, start:-1};
const CVL = $('#cvL');
const LW = 760, LH = 353;
function loopTick() {
  if (!V.power || V.standby || V.selftest > 0) { LOOP.cur = []; LOOP.prev = []; LOOP.last = -1; return; }
  if (B.lastStart !== LOOP.start) {
    if (LOOP.cur.length > 8) { LOOP.prev.unshift(LOOP.cur); if (LOOP.prev.length > 5) LOOP.prev.length = 5; }
    LOOP.cur = []; LOOP.start = B.lastStart;
  }
  const end = (bufIdx - 1 + NBUF) % NBUF;
  if (LOOP.last < 0) LOOP.last = end;
  let n = 0;
  while (LOOP.last !== end && n++ < NBUF) {
    LOOP.last = (LOOP.last + 1) % NBUF;
    if (LOOP.cur.length < 900) LOOP.cur.push([bufP[LOOP.last], bufV[LOOP.last], bufF[LOOP.last]]);
  }
}
function loopSaveRef() {
  const src = LOOP.prev[0] || (LOOP.cur.length > 20 ? LOOP.cur : null);
  if (!src) { scrToast('No complete breath to save yet.'); return; }
  LOOP.ref = {pts:src.slice(), at:wallClock()};
  logEvent('Reference loop saved', 'info');
}
function drawLoops() {
  const dpr = Math.min(2, window.devicePixelRatio || 1) * 1.2;
  if (CVL.width !== Math.round(LW * dpr) || CVL.height !== Math.round(LH * dpr)) { CVL.width = Math.round(LW * dpr); CVL.height = Math.round(LH * dpr); }
  const ctx = CVL.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, LW, LH);
  const all = [LOOP.cur].concat(LOOP.prev, LOOP.ref ? [LOOP.ref.pts] : []);
  let pmax = V.lim.phigh, vmax = 0, fmax = 0;
  all.forEach(l => l.forEach(q => { if (q[1] > vmax) vmax = q[1]; if (Math.abs(q[2]) > fmax) fmax = Math.abs(q[2]); }));
  const pTop = niceTop(pmax, [20, 40, 60, 80, 100]), vTop = niceTop(vmax * 1.08, [100, 250, 500, 750, 1000, 1500, 2000]), fTop = niceTop(fmax * 1.05, [30, 60, 90, 120, 180]);
  const font = s => s + 'px "Segoe UI",system-ui,sans-serif';
  const panel = (x0, title, unitX, unitY, xr, yr, colour, ix, iy) => {
    const L = x0 + 56, R = x0 + 368, T = 50, Bm = LH - 34;
    const X = v => L + (clamp(v, xr[0], xr[1]) - xr[0]) / (xr[1] - xr[0]) * (R - L), Y = v => Bm - (clamp(v, yr[0], yr[1]) - yr[0]) / (yr[1] - yr[0]) * (Bm - T);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = font(13); ctx.fillText(title, x0 + 8, 12);
    ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 1; ctx.fillStyle = '#e6e6e6'; ctx.font = font(11);
    const y0 = Y(Math.max(yr[0], 0)), xz = X(Math.max(xr[0], 0));
    ctx.beginPath(); ctx.moveTo(xz, T - 4); ctx.lineTo(xz, Bm + 2); ctx.moveTo(L, y0); ctx.lineTo(R, y0); ctx.stroke();
    ctx.textAlign = 'right';
    [yr[0], (yr[0] + yr[1]) / 2, yr[1]].forEach(v => { ctx.fillText(String(v), L - 6, Y(v)); ctx.beginPath(); ctx.moveTo(L - 3, Y(v)); ctx.lineTo(L, Y(v)); ctx.stroke(); });
    ctx.textAlign = 'center';
    [xr[0], (xr[0] + xr[1]) / 2, xr[1]].forEach(v => { ctx.fillText(String(v), X(v), Bm + 12); ctx.beginPath(); ctx.moveTo(X(v), y0); ctx.lineTo(X(v), y0 + 3); ctx.stroke(); });
    ctx.fillStyle = '#cfcfcf'; ctx.fillText(unitX, (L + R) / 2, LH - 8);
    ctx.textAlign = 'left'; ctx.fillText(unitY, x0 + 8, 30);
    const trace = (pts, style, width, dash) => {
      if (pts.length < 2) return;
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.setLineDash(dash || []);
      ctx.beginPath(); pts.forEach((q, i) => { const x = X(q[ix]), y = Y(q[iy]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
    };
    for (let i = LOOP.prev.length - 1; i >= 0; i--) { ctx.globalAlpha = 0.45 - i * 0.07; trace(LOOP.prev[i], colour, 1.2); }
    ctx.globalAlpha = 1;
    if (LOOP.ref) trace(LOOP.ref.pts, '#ffffff', 1.5, [5, 4]);
    trace(LOOP.cur, colour, 2.4);
  };
  panel(0, 'Pressure-volume loop', 'Paw cmH2O', 'Volume mL', [0, pTop], [0, vTop], '#ffd84a', 0, 1);
  panel(380, 'Flow-volume loop', 'Volume mL', 'Flow L/min', [0, vTop], [-fTop, fTop], '#7fd3ff', 1, 2);
  const lp = loopParams(), nv = (v, dp) => v === null ? '--' : fmt(v, dp);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = font(13);
  ctx.fillText('Cdyn ' + nv(lp.c, 0) + ' mL/cmH2O   R ' + nv(lp.r, 0) + ' cmH2O/L/s   TC ' + nv(lp.tc, 2) + ' s', LW - 10, 30);
  if (LOOP.ref) { ctx.font = font(11); ctx.fillStyle = '#cfcfcf'; ctx.fillText('- - reference ' + LOOP.ref.at, 368, 12); }
}
/* ---------- graphical trends (Trends/Data): the simulator's layout, the last hour at most ---------- */
function drawTrends() {
  const cv = $('#trCv'); if (!cv) return;
  const W = 1080, H = 430, dpr = Math.min(2, window.devicePixelRatio || 1) * 1.2;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const T = G.trend, font = s => s + 'px "Segoe UI",system-ui,sans-serif';
  const span = Math.max(300, T.length ? B.now - T[0].t : 0), t1 = B.now, t0 = t1 - span;
  const ag = AGENTS[agentKey()];
  const max = (k, floor) => T.reduce((m, q) => q[k] !== null && q[k] !== undefined && q[k] > m ? q[k] : m, floor);
  const rows = [
    {title:'O2 %  (inspired, end-tidal dashed)', top:100, s:[['fio2', '#1f7a3a'], ['eto2', '#1f7a3a', [5, 4]]]},
    {title:'etCO2 kPa', top:niceTop(max('co2', 0) * 1.1, [6, 8, 10, 12]), s:[['co2', '#555']]},
    {title:ag.short + ' %  (inspired, end-tidal dashed)', top:niceTop(max('fi', 0) * 1.1, [1, 2, 4, 8, 12, 18]), s:[['fi', '#a16207'], ['et', '#a16207', [5, 4]]]},
    {title:'xMAC', top:niceTop(max('mac', 0) * 1.1, [1, 2, 3, 5]), s:[['mac', '#7c3aed']]},
    {title:'MV L/min', top:niceTop(max('mv', 0) * 1.1, [5, 10, 15, 20, 40]), s:[['mv', '#0369a1']]},
    {title:'PIP cmH2O', top:niceTop(max('pip', 0) * 1.1, [20, 40, 60, 80, 100]), s:[['pip', '#b45309']]}
  ];
  const colW = W / 2, rowH = (H - 26) / 3;
  rows.forEach((r, i) => {
    const x0 = (i % 2) * colW, yTop = Math.floor(i / 2) * rowH;
    const L = x0 + 44, R = x0 + colW - 14, Tp = yTop + 24, Bm = yTop + rowH - 8;
    const X = t => L + (t - t0) / (t1 - t0) * (R - L), Y = v => Bm - clamp(v, 0, r.top) / r.top * (Bm - Tp);
    ctx.fillStyle = '#222'; ctx.font = font(13); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(r.title, x0 + 10, yTop + 11);
    ctx.strokeStyle = '#9aa2a8'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, Tp); ctx.lineTo(L, Bm); ctx.lineTo(R, Bm); ctx.stroke();
    ctx.fillStyle = '#444'; ctx.font = font(11); ctx.textAlign = 'right';
    [0, r.top / 2, r.top].forEach(v => ctx.fillText(String(v), L - 5, Y(v)));
    r.s.forEach(([k, c, dash]) => {
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash(dash || []); ctx.beginPath();
      let pen = false;
      T.forEach(q => { const v = q[k]; if (v === null || v === undefined) { pen = false; return; } const x = X(q.t), y = Y(v); if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; } });
      ctx.stroke(); ctx.setLineDash([]);
    });
  });
  ctx.fillStyle = '#444'; ctx.font = font(12); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(T.length < 2 ? 'The trends fill in as the case goes on (one point every 5 seconds).' : 'The last ' + Math.max(1, Math.round(span / 60)) + ' minutes, oldest on the left', W / 2, H - 10);
}
function drawWaves() {
  const loops = V.gfx === 'loops';
  CV[0].style.display = CV[1].style.display = loops ? 'none' : 'block';
  CVL.style.display = loops ? 'block' : 'none';
  if (!V.power || V.selftest > 0 || V.standby) { CV.forEach(cv => prepCanvas(cv).clearRect(0, 0, GW, GH)); if (loops) CVL.getContext('2d').clearRect(0, 0, CVL.width, CVL.height); return; }
  const o = waveOpts();
  if (loops) drawLoops();
  else { drawWave(CV[0], bufP, o.paw); drawWave(CV[1], bufF, o.flow); }
  drawWave(CV[2], bufC, o.co2);
  if (win === 'trends' && winTab === 'graph') drawTrends();
}
