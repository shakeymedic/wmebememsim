// THE ANAESTHETIC MONITOR'S GAS AND SPIROMETRY MODEL. Plain script, shared by the engine (the
// controller steps the gas once a second), the controller's Anaesthesia panel and the patient
// monitor's anaesthetic layout (which draws the loops from the same numbers).
//
// WHAT IS SOURCED AND WHAT IS THE SIMULATOR'S OWN
//   Sourced: 1 MAC at 40 years (sevoflurane 2.1%, isoflurane 1.15%, desflurane 6.0%, N2O 105%)
//   and the age correction MAC x 10^(-0.00269 x (age - 40)), valid over 1 year of age: the
//   anaesthetic machine's instructions for use, which cite Mapleson (Br J Anaesth 1996). The MAC
//   multiples of the agent and of N2O are added. The "inspired agent high" threshold (3 MAC
//   inspired) is from the same alarm table; here it alarms at once, not after the manual's delay.
//   Agent colours: the vaporiser colour code (sevoflurane yellow, isoflurane purple, desflurane blue).
//   The simulator's own: everything about how fast the gas moves. The circle system is one
//   well-mixed volume washed through by the fresh gas, the patient takes up a fixed 250 mL/min
//   of oxygen, end-tidal agent settles at 0.85 of inspired within about a minute, and end-tidal
//   oxygen follows inspired with a 45 s time constant. The lungs for the loops are one compartment
//   (a compliance and a resistance). These are teaching approximations, not validated physiology,
//   and the same simplifications the anaesthetic machine screen makes (scripts/a350/defs.js).
(function () {
    var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
    var num = function (v, d) { var n = Number(v); return Number.isFinite(n) ? n : d; };

    var AGENTS = {
        sev: { name: 'Sevoflurane', short: 'Sev', mac40: 2.1, colour: '#facc15', max: 8, step: 0.2 },
        iso: { name: 'Isoflurane', short: 'Iso', mac40: 1.15, colour: '#c084fc', max: 5, step: 0.1 },
        des: { name: 'Desflurane', short: 'Des', mac40: 6.0, colour: '#60a5fa', max: 18, step: 0.5 }
    };
    var N2O_MAC40 = 105;
    var VO2 = 0.25;      // L/min of oxygen the patient takes up
    var SYS_L = 6;       // L the fresh gas has to wash through: circle, absorber and lungs

    var macAge = function (mac40, age) { return mac40 * Math.pow(10, -0.00269 * (clamp(num(age, 40), 1, 110) - 40)); };
    var agentOf = function (k) { return AGENTS[k] ? k : 'sev'; };
    var xmac = function (agent, etag, etn2o, age) {
        return num(etag, 0) / macAge(AGENTS[agentOf(agent)].mac40, age) + num(etn2o, 0) / macAge(N2O_MAC40, age);
    };

    // The lungs the loops are drawn from. c: compliance relative to normal; r and re: inspiratory
    // and expiratory resistance (cmH2O/L/s); leak: share of each breath that never comes back
    // through the flow sensor; scoop: expiratory flow limitation; fight: the patient's own effort
    // against a machine breath.
    var LUNGS = {
        normal:        { label: 'Normal', c: 1, r: 8, re: 8 },
        bronchospasm:  { label: 'Bronchospasm', c: 0.9, r: 22, re: 34, scoop: 1.6 },
        stiff:         { label: 'Stiff lungs', c: 0.45, r: 9, re: 9 },
        leak:          { label: 'Circuit leak', c: 1, r: 8, re: 8, leak: 0.3 },
        endobronchial: { label: 'Endobronchial tube', c: 0.55, r: 12, re: 12 },
        kink:          { label: 'Kinked tube', c: 1, r: 32, re: 32 },
        fighting:      { label: 'Breathing against the ventilator', c: 1, r: 8, re: 8, fight: 1 },
        trapping:      { label: 'Gas trapping', c: 1.05, r: 12, re: 45 }
    };
    var MODES = { vc: 'Volume control', pc: 'Pressure control', spont: 'Spontaneous' };
    var IE = [[0.25, '1:4'], [1 / 3, '1:3'], [0.4, '1:2.5'], [0.5, '1:2'], [2 / 3, '1:1.5'], [1, '1:1']];
    var ieLabel = function (ie) { var best = IE[3]; IE.forEach(function (o) { if (Math.abs(o[0] - ie) < Math.abs(best[0] - ie)) best = o; }); return best[1]; };

    var GAS_KEYS = ['fio2', 'eto2', 'fico2', 'fin2o', 'etn2o', 'fiag', 'etag'];
    var GAS_RANGE = { fio2: [5, 100], eto2: [0, 100], fico2: [0, 5], fin2o: [0, 80], etn2o: [0, 80], fiag: [0, 18], etag: [0, 18] };
    var ROOM_AIR = { fio2: 21, eto2: 16, fico2: 0, fin2o: 0, etn2o: 0, fiag: 0, etag: 0 };

    var defaults = function () {
        return {
            on: false, src: 'manual', agent: 'sev', vap: 0, fgf: 6, fgo2: 50, carrier: 'air', conn: true,
            vent: { mode: 'vc', vt: 450, peep: 5, ie: 0.5, pinsp: 10 },
            lung: 'normal', ov: {}, lim: { maclo: 0, fio2lo: 21, fico2hi: 0.7 },
            g: Object.assign({}, ROOM_AIR), m: null, age: 40, meas: false
        };
    };

    // One clean anaesthesia configuration out of whatever arrived (a click on the controller, a
    // saved session, the database). Unknown keys are dropped and every number is clamped.
    var clean = function (a) {
        var d = defaults();
        if (!a || typeof a !== 'object') return d;
        var v = a.vent || {}, lim = a.lim || {}, ov = {}, g = {};
        GAS_KEYS.forEach(function (k) {
            var r = GAS_RANGE[k];
            if (a.ov && a.ov[k] !== undefined && a.ov[k] !== null && Number.isFinite(Number(a.ov[k]))) ov[k] = clamp(Number(a.ov[k]), r[0], r[1]);
            g[k] = clamp(num(a.g && a.g[k], ROOM_AIR[k]), k === 'fio2' ? 5 : 0, r[1]);
        });
        var agent = agentOf(a.agent);
        var out = {
            on: !!a.on, src: a.src === 'machine' ? 'machine' : 'manual', agent: agent,
            vap: clamp(num(a.vap, 0), 0, AGENTS[agent].max),
            fgf: clamp(num(a.fgf, d.fgf), 0.2, 15), fgo2: clamp(num(a.fgo2, d.fgo2), 21, 100),
            carrier: a.carrier === 'n2o' ? 'n2o' : 'air', conn: a.conn === undefined ? true : !!a.conn,
            vent: {
                mode: MODES[v.mode] ? v.mode : 'vc', vt: clamp(num(v.vt, 450), 20, 1500), peep: clamp(num(v.peep, 5), 0, 25),
                ie: clamp(num(v.ie, 0.5), 0.2, 1), pinsp: clamp(num(v.pinsp, 10), 3, 60)
            },
            lung: LUNGS[a.lung] ? a.lung : 'normal', ov: ov,
            lim: { maclo: clamp(num(lim.maclo, 0), 0, 1.5), fio2lo: clamp(num(lim.fio2lo, 21), 18, 60), fico2hi: clamp(num(lim.fico2hi, 0.7), 0.1, 3) },
            g: g, m: null, age: clamp(num(a.age, 40), 0, 110), meas: !!a.meas
        };
        if (out.carrier === 'n2o') out.fgo2 = Math.max(25, out.fgo2);
        if (a.m && typeof a.m === 'object') {
            out.m = { mode: MODES[a.m.mode] ? a.m.mode : 'vc', vt: clamp(num(a.m.vt, 450), 0, 2500), rr: clamp(num(a.m.rr, 12), 0, 80),
                peep: clamp(num(a.m.peep, 5), 0, 40), ie: clamp(num(a.m.ie, 0.5), 0.1, 4), pinsp: clamp(num(a.m.pinsp, 18), 0, 99),
                c: clamp(num(a.m.c, 50), 1, 200), r: clamp(num(a.m.r, 8), 1, 80), on: a.m.on === undefined ? true : !!a.m.on };
        }
        return out;
    };

    // The gas the circle settles at for these fresh-gas settings (what the model moves towards).
    var targets = function (a) {
        var f = a.fgf, o2 = a.fgo2;
        var o2T = f > VO2 + 0.05 ? (f * o2 / 100 - VO2) / (f - VO2) * 100 : o2;
        o2T = clamp(o2T, 5, 100);
        var n2oT = a.carrier === 'n2o' ? Math.min(100 - o2T, (100 - o2) * f / Math.max(0.05, f - VO2)) : 0;
        return { fio2: o2T, fin2o: Math.max(0, n2oT) };
    };

    // One step of the facilitator-set gas model. a: the configuration (with its current gas in
    // a.g); dt: seconds; mv: the minute volume moving through the lungs (L/min); ventilated: gas
    // is going in and out of the patient. Returns the new gas (not rounded).
    var step = function (a, dt, mv, ventilated) {
        var g = Object.assign({}, ROOM_AIR, a.g || {});
        if (!(dt > 0)) return g;
        dt = Math.min(dt, 30);
        var tau = 60 * SYS_L / Math.max(a.fgf, 0.3), k = 1 - Math.exp(-dt / tau);
        var t = targets(a);
        g.fio2 += (t.fio2 - g.fio2) * k;
        g.fin2o += (t.fin2o - g.fin2o) * k;
        // Below the minute volume the patient rebreathes exhaled gas, so the inspired agent lies
        // between the vaporiser's setting and the end-tidal value.
        var fresh = clamp(a.fgf / Math.max(1, mv || 0), 0, 1);
        var live = a.conn && ventilated;
        g.fiag += (a.vap * fresh + (live ? g.etag : a.vap) * (1 - fresh) - g.fiag) * k;
        if (live) {
            var ke = 1 - Math.exp(-dt / 40), ko = 1 - Math.exp(-dt / 45);
            g.etag += (g.fiag * 0.85 - g.etag) * ke;
            g.etn2o += (g.fin2o * 0.9 - g.etn2o) * ke;
            g.eto2 += (Math.max(0, g.fio2 - 5) - g.eto2) * ko;
        }
        g.fico2 = 0;
        return g;
    };
    var round = function (g) {
        var o = {};
        GAS_KEYS.forEach(function (k) { var dp = (k === 'fiag' || k === 'etag' || k === 'fico2') ? 100 : 10; o[k] = Math.round(num(g[k], 0) * dp) / dp; });
        return o;
    };

    // The newest linked anaesthetic machine that is ventilating, or null (the controller's mirror
    // of sessions/<CODE>/ventState).
    var machineOf = function (mirrors, now) {
        var best = null;
        Object.keys(mirrors || {}).forEach(function (k) {
            var m = mirrors[k];
            if (!m || (m.model !== 'a350' && m.model !== 'flow' && m.model !== 'aisys' && m.model !== 'primus' && m.model !== 'prima') || !(Number(m.ts) > (now || Date.now()) - 30000)) return;
            if (!best || Number(m.ts) > Number(best.ts)) best = m;
        });
        return best;
    };
    // What the monitor shows when it follows the simulated machine: the machine's own gas
    // readings, and lungs worked back from its measured pressures and volume.
    var fromMachine = function (mirror) {
        var mon = (mirror && mirror.mon) || {};
        var has = function (k) { return Number.isFinite(Number(mon[k])); };
        var on = !!mirror && mirror.state === 'ventilating';
        var g = {
            fio2: has('fio2') ? Number(mon.fio2) : 21, eto2: has('eto2') ? Number(mon.eto2) : 0,
            fico2: has('fico2') ? Number(mon.fico2) : 0, fin2o: num(mon.fin2o, 0), etn2o: num(mon.etn2o, 0),
            fiag: num(mon.fiag, 0), etag: num(mon.etag, 0)
        };
        var vt = num(mon.vte, 0), rr = num(mon.ftot, 0), peep = num(mon.peep, 0), pplat = num(mon.pplat, NaN), ppeak = num(mon.ppeak, NaN);
        var pc = /^P/.test(String(mirror && mirror.mode || '')) || mirror && mirror.mode === 'SPONT';
        var T = rr > 0 ? 60 / rr : 5, ti = T / 3;
        var c = Number.isFinite(pplat) && pplat - peep > 1 && vt > 0 ? vt / (pplat - peep) : 50;
        var flow = vt > 0 ? vt / 1000 / ti : 0.4;
        var r = Number.isFinite(ppeak) && Number.isFinite(pplat) && ppeak > pplat && !pc ? (ppeak - pplat) / flow : 8;
        var m = { mode: mirror && mirror.mode === 'MAN' ? 'spont' : pc ? 'pc' : 'vc', vt: vt, rr: rr, peep: peep, ie: 0.5,
            pinsp: Number.isFinite(ppeak) ? Math.max(1, ppeak - peep) : 15, c: clamp(c, 1, 200), r: clamp(r, 1, 80), on: on && vt > 0 && rr > 0 };
        // which vaporiser the machine has fitted (mon.agk: 0 sevoflurane, 1 isoflurane, 2 desflurane)
        var agent = has('agk') ? ['sev', 'iso', 'des'][Number(mon.agk)] : undefined;
        return { g: g, m: m, measuring: on && rr > 0, agent: agent };
    };

    // The mechanics the loops are drawn from in facilitator-set mode: the ventilation settings,
    // the chosen lungs and the patient's size (0.8 mL/cmH2O per kg, at most 60: the simulator's).
    var mechOf = function (a, rr, weight) {
        var L = LUNGS[a.lung] || LUNGS.normal, w = clamp(num(weight, 70), 2, 150);
        var c0 = clamp(w * 0.8, 2, 60);
        return { mode: a.vent.mode, vt: a.vent.vt, rr: clamp(num(rr, 12), 0, 80), peep: a.vent.peep, ie: a.vent.ie, pinsp: a.vent.pinsp,
            c: c0 * L.c, r: L.r, re: L.re, leak: L.leak || 0, scoop: L.scoop || 0, fight: L.fight || 0, on: a.conn && num(rr, 0) > 0 };
    };

    // One steady-state breath: arrays of time (s), airway pressure (cmH2O), flow at the Y-piece
    // (L/min, inspiration positive) and the volume the flow sensor has counted (mL), with the
    // numbers a spirometry module reports. null when no gas is moving.
    var breath = function (m, n) {
        if (!m || !m.on || !(m.rr > 0)) return null;
        n = n || 240;
        var T = 60 / m.rr, ie = m.ie > 0 ? m.ie : 0.5, ti = T * ie / (1 + ie), te = T - ti, dt = T / n;
        var C = Math.max(0.001, m.c / 1000), R = m.r, Re = m.re || m.r, peep = m.peep;
        var pause = m.mode === 'vc' ? 0.15 * ti : 0, tflow = ti - pause;
        var nflow = 0;
        for (var j = 0; j < n; j++) if (j * dt < ti && j * dt < tflow) nflow++;
        nflow = Math.max(1, nflow);
        var qvc = (m.vt / 1000) / (nflow * dt);      // L/s, constant inspiratory flow (exactly VT over the samples that carry it)
        var V = 0, out = null;
        for (var b = 0; b < 8; b++) {
            var t = [], p = [], f = [], v = [], vs = 0, vEnd = 0, vti = 0, ppeak = -99, alvEnd = 0, v0 = V;
            for (var i = 0; i < n; i++) {
                var x = i * dt, q, paw;
                if (x < ti) {
                    if (m.mode === 'vc') { q = x < tflow ? qvc : 0; paw = peep + V / C + R * q; }
                    else if (m.mode === 'pc') { paw = peep + m.pinsp * Math.min(1, x / 0.15); q = Math.max(0, (paw - peep - V / C) / R); }
                    else { var eff = Math.sin(Math.PI * x / ti); q = (m.vt / 1000) * Math.PI / (2 * ti) * eff; paw = peep - 1.5 * eff; }
                    if (m.fight && m.mode !== 'spont') {
                        var bump = Math.exp(-Math.pow((x - 0.6 * ti) / (0.12 * ti), 2));
                        paw -= 7 * bump; if (m.mode === 'pc') q += 0.25 * bump;
                    }
                    V += q * dt; vEnd = V; alvEnd = peep + V / C;
                } else {
                    var frac = vEnd > 0 ? Math.max(0, V / vEnd) : 0;
                    var re = Re * (1 + (m.scoop || 0) * (1 - frac));
                    q = -V / (re * C);
                    paw = peep + Math.min(3, 1.5 * -q) + (m.mode === 'spont' ? 1.2 * Math.sin(Math.PI * Math.min(1, (x - ti) / te)) : 0);
                    if (m.fight && x - ti > 0.55 * te && x - ti < 0.75 * te) paw -= 4 * Math.sin(Math.PI * (x - ti - 0.55 * te) / (0.2 * te));
                    V = Math.max(0, V + q * dt);
                }
                // the flow sensor: with a leak, part of what went in never comes back past it
                var qs = q < 0 ? q * (1 - (m.leak || 0)) : q;
                vs += qs * dt; if (q > 0) vti = vs;
                t.push(x); p.push(paw); f.push(qs * 60); v.push(vs * 1000);
                if (paw > ppeak) ppeak = paw;
            }
            var trapped = V;                         // gas still in the lungs above FRC when the next breath starts
            var vte = (vti - vs) * 1000, autopeep = trapped / C;
            var pplat = m.mode === 'spont' ? null : alvEnd;
            out = { t: t, p: p, f: f, v: v, T: T, ti: ti, ppeak: ppeak, pplat: pplat, peep: peep, autopeep: autopeep,
                vti: vti * 1000, vte: vte, mv: vte * m.rr / 1000, rr: m.rr, ie: ie,
                comp: pplat !== null && pplat - peep - autopeep > 0.5 ? (vEnd - v0) * 1000 / (pplat - peep - autopeep) : null };
            if (Math.abs(V - v0) < 0.002) break;     // steady: the same gas is trapped breath after breath
        }
        return out;
    };

    // The monitor's gas alarms. shown: the gas on the screen; measuring: the gas module sees breaths.
    var alarms = function (a, shown, mac, age) {
        var out = [];
        if (!a || !a.on || !shown) return out;
        if (shown.fio2 < a.lim.fio2lo) out.push({ id: 'fio2lo', p: 'hi', f: 'o2', t: 'FiO2 low' });
        if (shown.fico2 > a.lim.fico2hi) out.push({ id: 'fico2hi', p: 'med', f: 'co2', t: 'Inspired CO2 high' });
        var fiMac = xmac(a.agent, shown.fiag, shown.fin2o, age);
        if (shown.fiag > 0.05 && fiMac >= 3) out.push({ id: 'aghi', p: 'hi', f: 'ag', t: 'Inspired agent high' });
        if (a.lim.maclo > 0 && shown.measuring && mac < a.lim.maclo) out.push({ id: 'maclo', p: 'med', f: 'mac', t: 'MAC low' });
        return out;
    };

    // What the monitor shows: the model's gas (or the machine's) with the facilitator's typed
    // values on top, and the age-corrected MAC of the end-tidal gas.
    var shownGas = function (a, measuring) {
        var g = Object.assign({}, ROOM_AIR, (a && a.g) || {});
        Object.keys((a && a.ov) || {}).forEach(function (k) { if (GAS_RANGE[k]) g[k] = a.ov[k]; });
        g.measuring = !!measuring;
        return g;
    };

    window.ANAES = { AGENTS: AGENTS, N2O_MAC40: N2O_MAC40, LUNGS: LUNGS, MODES: MODES, IE: IE, GAS_KEYS: GAS_KEYS, GAS_RANGE: GAS_RANGE, ROOM_AIR: ROOM_AIR,
        macAge: macAge, xmac: xmac, defaults: defaults, clean: clean, targets: targets, step: step, round: round,
        machineOf: machineOf, fromMachine: fromMachine, mechOf: mechOf, breath: breath, alarms: alarms, shownGas: shownGas, ieLabel: ieLabel };
})();
