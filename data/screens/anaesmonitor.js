// THE ANAESTHETIC LAYOUT OF THE PATIENT MONITOR (data/screens/monitor.js shows it under the traces
// when the facilitator switches the anaesthetic monitor on). A gas panel (oxygen, CO2, nitrous
// oxide and volatile agent, inspired and end-tidal, with the age-corrected MAC) and a spirometry
// panel (airway pressure and flow curves, pressure-volume and flow-volume loops, and their numbers).
// Everything it draws comes from data/anaes.js and the values the controller publishes (live.anaes).
// The look is the simulator's own: it copies no manufacturer's monitor.
(() => {
    const { useRef, useEffect, useMemo } = React;
    const AN = window.ANAES;
    const fx = (v, dp) => (v === null || v === undefined || !Number.isFinite(Number(v))) ? '--' : Number(v).toFixed(dp);

    const prep = (cv) => {
        const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
        const c = cv.getContext('2d');
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.clearRect(0, 0, w, h);
        return { c, w, h };
    };
    const niceTop = (v, steps) => steps.find(s => s >= v) || steps[steps.length - 1];
    const at = (arr, ph) => { const n = arr.length, x = ph * n, i = Math.floor(x) % n, j = (i + 1) % n, f = x - Math.floor(x); return arr[i] + (arr[j] - arr[i]) * f; };

    // Two scrolling curves (airway pressure, flow) and two loops, redrawn about 20 times a second
    // from one steady-state breath. The breath repeats; a dot on each loop shows where in it we are.
    const Curves = ({ breath }) => {
        const refs = { paw: useRef(null), flow: useRef(null), pv: useRef(null), fv: useRef(null) };
        const bRef = useRef(breath);
        bRef.current = breath;
        useEffect(() => {
            let raf = 0, last = 0, stop = false;
            const t0 = performance.now();
            const draw = (now) => {
                if (stop) return;
                raf = requestAnimationFrame(draw);
                if (now - last < 50) return;
                last = now;
                const b = bRef.current, t = (now - t0) / 1000;
                const SPAN = 12;                       // seconds of curve on the screen
                const wave = (cv, arr, lo, hi, colour, label, unit, zero) => {
                    if (!cv || !cv.clientWidth) return;
                    const { c, w, h } = prep(cv);
                    const y = (v) => h - 4 - (v - lo) / (hi - lo) * (h - 8);
                    c.strokeStyle = '#1e293b'; c.lineWidth = 1; c.beginPath();
                    if (zero) { c.moveTo(0, y(0)); c.lineTo(w, y(0)); }
                    c.stroke();
                    c.fillStyle = '#94a3b8'; c.font = 'bold 11px ui-monospace, monospace'; c.fillText(`${label} ${unit}`, 4, 12);
                    c.fillStyle = '#64748b'; c.fillText(String(hi), w - 26, 12);
                    if (!b) return;
                    c.strokeStyle = colour; c.lineWidth = 2; c.beginPath();
                    for (let px = 0; px <= w; px += 2) {
                        const tt = t - SPAN + px / w * SPAN, ph = ((tt % b.T) + b.T) % b.T / b.T;
                        const v = at(arr, ph);
                        if (px === 0) c.moveTo(px, y(v)); else c.lineTo(px, y(v));
                    }
                    c.stroke();
                };
                const loop = (cv, xs, ys, xlo, xhi, ylo, yhi, colour, xl, yl) => {
                    if (!cv || !cv.clientWidth) return;
                    const { c, w, h } = prep(cv);
                    const L = 26, B = 16, X = (v) => L + (v - xlo) / (xhi - xlo) * (w - L - 6), Y = (v) => h - B - (v - ylo) / (yhi - ylo) * (h - B - 8);
                    c.strokeStyle = '#334155'; c.lineWidth = 1; c.beginPath();
                    c.moveTo(L, 6); c.lineTo(L, h - B); c.lineTo(w - 4, h - B);
                    if (ylo < 0) { c.moveTo(L, Y(0)); c.lineTo(w - 4, Y(0)); }
                    c.stroke();
                    c.fillStyle = '#94a3b8'; c.font = 'bold 10px ui-monospace, monospace';
                    c.fillText(yl, 2, 10); c.fillText(xl, w - c.measureText(xl).width - 4, h - 3);
                    c.fillStyle = '#64748b'; c.fillText(String(xhi), w - 22, h - B - 3); c.fillText(String(yhi), L + 3, 18);
                    if (!b) return;
                    c.strokeStyle = colour; c.lineWidth = 2; c.beginPath();
                    for (let i = 0; i < xs.length; i++) { if (i === 0) c.moveTo(X(xs[i]), Y(ys[i])); else c.lineTo(X(xs[i]), Y(ys[i])); }
                    c.stroke();
                    const ph = (t % b.T) / b.T;
                    c.fillStyle = '#fff'; c.beginPath(); c.arc(X(at(xs, ph)), Y(at(ys, ph)), 3, 0, 6.3); c.fill();
                };
                const pTop = niceTop(b ? b.ppeak * 1.1 : 20, [20, 30, 40, 60, 80, 100]);
                const fMax = b ? Math.max.apply(null, b.f.map(Math.abs)) : 30, fTop = niceTop(fMax * 1.1, [30, 60, 90, 120, 180]);
                const vTop = niceTop(b ? Math.max.apply(null, b.v) * 1.1 : 500, [50, 100, 200, 400, 600, 800, 1000, 1500, 2000]);
                wave(refs.paw.current, b ? b.p : [], -5, pTop, '#fde047', 'Paw', 'cmH2O', true);
                wave(refs.flow.current, b ? b.f : [], -fTop, fTop, '#4ade80', 'Flow', 'L/min', true);
                loop(refs.pv.current, b ? b.p : [], b ? b.v : [], 0, pTop, 0, vTop, '#fde047', 'Paw', 'Vol mL');
                loop(refs.fv.current, b ? b.v : [], b ? b.f : [], 0, vTop, -fTop, fTop, '#4ade80', 'Vol', 'Flow');
            };
            raf = requestAnimationFrame(draw);
            return () => { stop = true; cancelAnimationFrame(raf); };
        }, []);
        return (
            <>
                <div className="hidden md:flex flex-col flex-[1.6] min-w-0 border-r border-slate-800">
                    <canvas ref={refs.paw} className="flex-1 min-h-0 w-full border-b border-slate-900" data-testid="am-paw" aria-label="Airway pressure curve"></canvas>
                    <canvas ref={refs.flow} className="flex-1 min-h-0 w-full" data-testid="am-flow" aria-label="Flow curve"></canvas>
                </div>
                <div className="hidden sm:flex flex-1 min-w-0 border-r border-slate-800 flex-col">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 px-1">Pressure-volume</div>
                    <canvas ref={refs.pv} className="flex-1 min-h-0 w-full" data-testid="am-pv" aria-label="Pressure-volume loop"></canvas>
                </div>
                <div className="hidden sm:flex flex-1 min-w-0 border-r border-slate-800 flex-col">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 px-1">Flow-volume</div>
                    <canvas ref={refs.fv} className="flex-1 min-h-0 w-full" data-testid="am-fv" aria-label="Flow-volume loop"></canvas>
                </div>
            </>
        );
    };

    const AnaesMonitor = ({ anaes, etco2, etco2Enabled }) => {
        if (!AN || !anaes || !anaes.on) return null;
        const a = anaes, agent = AN.AGENTS[a.agent] || AN.AGENTS.sev, age = Number(a.age) || 40;
        const meas = !!a.meas;
        const shown = AN.shownGas(a, meas);
        const mac = AN.xmac(a.agent, shown.etag, shown.etn2o, age);
        const al = AN.alarms(a, shown, mac, age);
        const bad = {}; al.forEach(x => { bad[x.f] = x.p; });
        const mKey = a.m ? JSON.stringify(a.m) : '';
        const breath = useMemo(() => (a.m ? AN.breath(a.m) : null), [mKey]);
        const showN2o = shown.fin2o > 0.5 || shown.etn2o > 0.5 || a.carrier === 'n2o';
        const showAgent = shown.fiag > 0.04 || shown.etag > 0.04 || a.vap > 0;
        const co2On = !!etco2Enabled && meas && Number.isFinite(Number(etco2));
        // No expired breath reaching the sampler (a disconnection): the machine shows no end-tidal values, so
        // neither does this monitor: end-tidal oxygen, nitrous oxide, agent and MAC read '--' (start-up review,
        // 2 Jan 2027: MAC 0.9 stood beside an end-tidal CO2 of 0). Judged from no CO2 and no measured breath.
        const noExp = co2On && Number(etco2) < 0.3 && !breath;
        const et = meas && !noExp;
        const gasRow = (key, name, unit, fi, et, dp, colour, testid) => (
            <div className={`grid grid-cols-[1.3fr_1fr_1fr] items-baseline gap-x-2 px-1 rounded ${bad[key] ? (bad[key] === 'hi' ? 'bg-red-900/70 animate-pulse' : 'bg-amber-900/60') : ''}`} data-testid={`am-row-${testid}`}>
                <span className="font-bold text-sm md:text-base lg:text-lg" style={{ color: colour }}>{name}<span className="ml-1 text-[10px] text-slate-500 font-normal">{unit}</span></span>
                <span className="text-right font-mono font-bold text-xl md:text-2xl lg:text-3xl" style={{ color: colour }} data-testid={`am-fi-${testid}`}>{fi}</span>
                <span className="text-right font-mono font-bold text-xl md:text-2xl lg:text-3xl" style={{ color: colour }} data-testid={`am-et-${testid}`}>{et}</span>
            </div>
        );
        const num = (label, value, unit, testid) => (
            <div className="flex items-baseline justify-between gap-1 px-1" data-testid={`am-${testid}`}>
                <span className="text-[10px] md:text-xs uppercase tracking-wide text-slate-400 font-bold">{label}<span className="ml-1 text-slate-600 normal-case font-normal">{unit}</span></span>
                <span className="font-mono font-bold text-base md:text-xl lg:text-2xl text-yellow-200" data-value>{value}</span>
            </div>
        );
        return (
            <div className="flex-none h-[30%] min-h-[9.5rem] max-h-[19rem] border border-slate-800 rounded bg-black flex overflow-hidden relative" data-testid="anaes-monitor" aria-label="Anaesthetic gases and spirometry">
                {/* Gases */}
                <div className="flex-[1.5] min-w-[11.5rem] flex flex-col justify-evenly border-r border-slate-800 py-1" data-testid="am-gases">
                    <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-x-2 px-1 text-[10px] uppercase tracking-widest text-slate-500 font-bold">
                        <span>Gases</span><span className="text-right">Fi</span><span className="text-right">Et</span>
                    </div>
                    {gasRow('o2', 'O2', '%', fx(shown.fio2, 0), et ? fx(shown.eto2, 0) : '--', 0, '#f1f5f9', 'o2')}
                    {gasRow('co2', 'CO2', 'kPa', meas ? fx(shown.fico2, 1) : '--', co2On ? fx(etco2, 1) : '--', 1, '#c084fc', 'co2')}
                    {showN2o && gasRow('n2o', 'N2O', '%', fx(shown.fin2o, 0), et ? fx(shown.etn2o, 0) : '--', 0, '#93c5fd', 'n2o')}
                    {showAgent && gasRow('ag', agent.short, '%', fx(shown.fiag, 1), et ? fx(shown.etag, 1) : '--', 1, agent.colour, 'ag')}
                    <div className={`flex items-baseline justify-between px-1 rounded ${bad.mac ? 'bg-amber-900/60' : ''}`} data-testid="am-row-mac">
                        <span className="font-bold text-sm md:text-base lg:text-lg text-slate-200">MAC<span className="ml-1 text-[10px] text-slate-500 font-normal">age {Math.round(age)}</span></span>
                        <span className="font-mono font-bold text-2xl md:text-3xl lg:text-4xl text-white" data-testid="am-mac">{et && (showAgent || showN2o) ? fx(mac, 1) : '--'}</span>
                    </div>
                </div>
                <Curves breath={breath} />
                {/* Spirometry numbers */}
                <div className="flex-1 min-w-[8.5rem] flex flex-col justify-evenly py-1" data-testid="am-spiro">
                    <div className="px-1 text-[10px] uppercase tracking-widest text-slate-500 font-bold">Spirometry</div>
                    {num('Ppeak', breath ? fx(breath.ppeak, 0) : '--', 'cmH2O', 'ppeak')}
                    {num('Pplat', breath && breath.pplat !== null ? fx(breath.pplat, 0) : '--', 'cmH2O', 'pplat')}
                    {num('PEEP', breath ? fx(breath.peep, 0) : '--', 'cmH2O', 'peep')}
                    {num('TV insp', breath ? fx(breath.vti, 0) : '--', 'mL', 'vti')}
                    {num('TV exp', breath ? fx(breath.vte, 0) : '--', 'mL', 'vte')}
                    {num('MV', breath ? fx(breath.mv, 1) : '--', 'L/min', 'mv')}
                    {num('Compl', breath && breath.comp !== null ? fx(breath.comp, 0) : '--', 'mL/cmH2O', 'comp')}
                </div>
                {al.length > 0 && (
                    <div className={`absolute top-0 left-0 right-0 text-center text-xs md:text-sm font-bold py-0.5 ${al.some(x => x.p === 'hi') ? 'bg-red-700 text-white animate-pulse' : 'bg-amber-500 text-black'}`} data-testid="am-alarm" role="alert">
                        {al.map(x => x.t).join(' \u00b7 ')}
                    </div>
                )}
            </div>
        );
    };

    window.AnaesMonitor = AnaesMonitor;
})();
