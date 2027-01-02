// =================================================================================================
// CPR NUMBERS FOR THE DEBRIEF (December 2026)
//
// Worked out from the debrief's obs record (state.history), which holds a sample whenever the
// rhythm changes, compressions start or stop, or a shock is given (engine-reducers.js logReducer),
// plus one every 5 s. Each sample's state lasts until the next sample.
//
// What the numbers mean:
//   - Time without a pulse: total time in a pulseless rhythm.
//   - Time to first compressions: from the first loss of pulse to compressions starting.
//   - Hands-off time: time without a pulse and without compressions AFTER compressions first
//     started in that arrest (the wait before the first compressions is reported on its own).
//   - CPR fraction: compressions as a share of the time without a pulse (counted from the loss of
//     pulse, so a slow start lowers it too).
//   - Pauses: each stretch of hands-off time, with its length; longer than 10 s is highlighted as a
//     discussion point, not a verdict.
//   - Compression stretches: how long each run of compressions lasted (RCUK cycles are 2 minutes).
//   - Time to first shock and first IV adrenaline, from the first loss of pulse.
//
// The figures are only as good as the presses: they measure when compressions were marked as
// running on the controller, defib or patient screen, not the depth or rate of real compressions.
// =================================================================================================
(function () {
    'use strict';
    const LONG_PAUSE = 10;   // seconds

    const isPulseless = (r) => { try { return !!(window.RHYTHMS && window.RHYTHMS.isPulseless(r)); } catch (e) { return false; } };
    const ADRENALINE_IV = /^IV Adrenaline( \(\d+(\.\d+)?\s*mcg\))? administered/i;

    // history: [{ time, rhythm, cpr, shock }], log: [{ msg, timeSeconds }]
    function compute(history, log) {
        const pts = (Array.isArray(history) ? history : [])
            .map((h, i) => ({ h, i }))
            .filter(x => x.h && Number.isFinite(Number(x.h.time)))
            .sort((a, b) => (a.h.time - b.h.time) || (a.i - b.i))
            .map(x => x.h);
        if (pts.length < 2 || !pts.some(p => isPulseless(p.rhythm))) return null;

        // Collapse to segments [t0, t1) with a state.
        const segs = [];
        for (let i = 0; i < pts.length - 1; i++) {
            const t0 = Number(pts[i].time), t1 = Number(pts[i + 1].time);
            if (t1 <= t0) continue;
            segs.push({ t0, t1, pulseless: isPulseless(pts[i].rhythm), cpr: Number(pts[i].cpr) === 1 });
        }
        const shocks = pts.filter(p => Number(p.shock) === 1).map(p => Number(p.time));

        // Arrests: runs of pulseless segments.
        const arrests = [];
        let cur = null;
        segs.forEach(s => {
            if (s.pulseless) {
                if (!cur || s.t0 !== cur.end) { cur = { start: s.t0, end: s.t1, segs: [] }; arrests.push(cur); }
                cur.end = s.t1; cur.segs.push(s);
            } else cur = null;
        });
        // A last sample still in arrest (Finish pressed in VF) closes the arrest at that time.
        if (!arrests.length) return null;

        let pulseless = 0, compressions = 0, handsOff = 0;
        const pauses = [], stretches = [];
        let firstCompressionsAt = null;
        arrests.forEach((a, arrestNo) => {
            // In a second or later arrest the wait before compressions restart is hands-off time
            // ("time to first compressions" only covers the first arrest), so nothing goes uncounted.
            let started = arrestNo > 0, pauseStart = null, stretchStart = null;
            a.segs.forEach(s => {
                const d = s.t1 - s.t0;
                pulseless += d;
                if (s.cpr) {
                    compressions += d;
                    if (!started) { started = true; if (firstCompressionsAt === null) firstCompressionsAt = s.t0; }
                    if (pauseStart !== null) { pauses.push({ start: pauseStart, end: s.t0, length: s.t0 - pauseStart, endedBy: 'compressions' }); pauseStart = null; }
                    if (stretchStart === null) stretchStart = s.t0;
                } else {
                    if (stretchStart !== null) { stretches.push({ start: stretchStart, end: s.t0, length: s.t0 - stretchStart }); stretchStart = null; }
                    if (started) { handsOff += d; if (pauseStart === null) pauseStart = s.t0; }
                }
            });
            if (stretchStart !== null) stretches.push({ start: stretchStart, end: a.end, length: a.end - stretchStart });
            if (pauseStart !== null) pauses.push({ start: pauseStart, end: a.end, length: a.end - pauseStart, endedBy: 'end of arrest' });
        });

        const firstArrest = arrests[0].start;
        const firstShock = shocks.find(t => t >= firstArrest);
        const adrenaline = (Array.isArray(log) ? log : [])
            .filter(l => l && !l.withdrawn && Number.isFinite(Number(l.timeSeconds)) && ADRENALINE_IV.test(String(l.msg || '')))
            .map(l => Number(l.timeSeconds))
            .filter(t => t >= firstArrest)
            .sort((a, b) => a - b);

        // Pauses of 0 s (a stop and start in the same second) are not pauses.
        const realPauses = pauses.filter(p => p.length > 0);
        return {
            arrests: arrests.length,
            pulselessSeconds: pulseless,
            compressionSeconds: compressions,
            handsOffSeconds: handsOff,
            cprFraction: pulseless > 0 ? compressions / pulseless : null,
            timeToCompressions: firstCompressionsAt === null ? null : firstCompressionsAt - firstArrest,
            timeToShock: firstShock === undefined ? null : firstShock - firstArrest,
            timeToAdrenaline: adrenaline.length ? adrenaline[0] - firstArrest : null,
            adrenalineDoses: adrenaline.length,
            shocks: shocks.filter(t => t >= firstArrest).length,
            pauses: realPauses,
            longestPause: realPauses.reduce((m, p) => Math.max(m, p.length), 0),
            longPauses: realPauses.filter(p => p.length > LONG_PAUSE).length,
            stretches: stretches.filter(s => s.length > 0),
            longPauseSeconds: LONG_PAUSE
        };
    }

    const clock = (t) => { t = Math.max(0, Math.round(Number(t) || 0)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    const dur = (s) => { if (s === null || s === undefined) return 'Not done'; s = Math.round(s); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
    const pct = (f) => (f === null || f === undefined) ? '--' : `${Math.round(f * 100)}%`;

    // The headline figures, as [label, value, hint] rows, shared by the screen and the report.
    function tiles(m) {
        return [
            ['Time without a pulse', dur(m.pulselessSeconds), m.arrests > 1 ? `${m.arrests} separate arrests` : ''],
            ['CPR fraction', pct(m.cprFraction), 'Compressions as a share of the time without a pulse'],
            ['Time to first compressions', dur(m.timeToCompressions), 'From the loss of pulse'],
            ['Hands-off time', dur(m.handsOffSeconds), 'After compressions first started'],
            ['Longest pause', m.pauses.length ? dur(m.longestPause) : 'No pauses', m.longPauses ? `${m.longPauses} longer than ${m.longPauseSeconds} s` : ''],
            ['Time to first shock', dur(m.timeToShock), m.shocks ? `${m.shocks} shock${m.shocks === 1 ? '' : 's'} in all` : ''],
            ['Time to first IV adrenaline', dur(m.timeToAdrenaline), m.adrenalineDoses ? `${m.adrenalineDoses} dose${m.adrenalineDoses === 1 ? '' : 's'}` : '']
        ];
    }

    const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // The printed report's card (light theme, the report's own CSS classes).
    function reportHtml(m) {
        if (!m) return '';
        const t = tiles(m).map(([l, v, h]) => `<div style="min-width:150px;"><div style="font-size:.7rem;color:#64748b;text-transform:uppercase;">${esc(l)}</div><div style="font-size:1.3rem;font-weight:bold;">${esc(v)}</div>${h ? `<div style="font-size:.7rem;color:#64748b;">${esc(h)}</div>` : ''}</div>`).join('');
        const pauseRows = m.pauses.map(p => `<tr><td>${esc(clock(p.start))}</td><td${p.length > m.longPauseSeconds ? ' style="font-weight:bold;"' : ''}>${esc(dur(p.length))}</td><td>${esc(p.endedBy === 'compressions' ? 'Compressions restarted' : 'Arrest ended (ROSC or finish)')}</td></tr>`).join('');
        const stretchRows = m.stretches.map(s => `<tr><td>${esc(clock(s.start))}</td><td>${esc(dur(s.length))}</td></tr>`).join('');
        return `<div class="card"><h3 style="margin-top:0;">CPR</h3><p class="muted" style="margin-top:0;">From when compressions were marked as running. These measure the presses, not the depth or rate of real compressions. Pauses longer than ${m.longPauseSeconds} s are in bold as discussion points.</p><div style="display:flex;gap:20px;flex-wrap:wrap;margin-bottom:12px;">${t}</div>${pauseRows ? `<h4>Pauses in compressions</h4><table class="compact"><thead><tr><th>Started</th><th>Length</th><th>Ended by</th></tr></thead><tbody>${pauseRows}</tbody></table>` : ''}${stretchRows ? `<h4>Runs of compressions</h4><table class="compact"><thead><tr><th>Started</th><th>Length</th></tr></thead><tbody>${stretchRows}</tbody></table>` : ''}</div>`;
    }

    window.CprMetrics = { compute, tiles, reportHtml, clock, dur, pct, LONG_PAUSE };
})();
