// One patient on every screen: the controller, the room monitor, the defibrillator and the anaesthetic
// machine must show the same numbers at each stage of a session (start, disconnection, arrest, return
// of circulation). Checked on both anaesthetic machines.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, pressStart, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

for (const device of ['flow', 'aisys', 'a350', 'primus', 'prima']) {
  test(`machine ${device}: controller, monitor, defibrillator and machine agree at every stage`, async ({ page, context }) => {
    test.setTimeout(420000);
    const errs = { controller: trackErrors(page) };
    const code = await openController(page);
    await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
    await page.locator(`[data-quick-device="${device}"]`).click();
    await page.getByTestId('an-quick-start').click();
    await expect.poll(() => live(page, code, '/vent/lung/run')).toBe(1);
    const dev = await context.newPage(); errs.machine = trackErrors(dev);
    await dev.goto(`/vent/index.html?session=${code}`);
    await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
    const monitor = await context.newPage(); errs.monitor = trackErrors(monitor);
    await monitor.goto(`/index.html?mode=monitor&session=${code}`);
    const defib = await context.newPage(); errs.defib = trackErrors(defib);
    await defib.goto(`/defib/index.html?session=${code}`);
    await expect(defib.locator('#linkBanner')).toBeHidden();
    await defib.click('.mode-label[data-mode="monitor"]');
    await page.bringToFront();
    if (await page.getByRole('button', { name: 'START', exact: true }).count()) await pressStart(page);

    const run = async (s) => {
      for (let t = 0; t < s; t += 15) {
        await dev.evaluate(() => window.__vent.ff(15)); await dev.waitForTimeout(450);
        await page.evaluate(() => { for (let i = 0; i < 15; i++) window.__simEngine.dispatch({ type: 'TICK_VENT' }); }); await page.waitForTimeout(250);
      }
    };
    const pick = (s) => { const v = s.vitals; return { rhythm: s.rhythm, hr: v.hr, sys: v.bpSys, dia: v.bpDia, spo2: v.spO2, rr: v.rr, etco2: v.etco2 }; };
    const ctrl = () => page.evaluate(`(${pick})(window.__simEngine.state)`);
    const text = (id) => defib.evaluate((i) => document.getElementById(i).textContent.trim(), id);
    // Every screen settles on the controller's numbers.
    const agree = async (label) => {
      await expect.poll(async () => JSON.stringify(await monitor.evaluate(`(${pick})(window.__monitorEngine.state)`)) === JSON.stringify(await ctrl()), { timeout: 15000, message: label + ': monitor' }).toBe(true);
      const c = await ctrl();
      await expect.poll(() => text('hrDisplay'), { timeout: 10000, message: label + ': defib HR' }).toBe(c.hr > 0 ? String(Math.round(c.hr)) : '---');
      await expect.poll(() => text('spo2Display'), { timeout: 10000, message: label + ': defib SpO2' }).toBe(c.hr > 0 ? String(Math.round(c.spo2)) : '---');
      return c;
    };
    const set = (probs) => page.evaluate((probs) => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { probs } }), probs);
    const machine = () => dev.evaluate(() => { const v = window.__vent, s = v.ventStateNow(); return { etco2: s.mon.etco2 === undefined ? null : s.mon.etco2, vte: v.M.vte, mv: v.M.mv, alarms: s.alarms }; });

    await run(60);
    let c = await agree('start');
    let m = await machine();
    expect(m.etco2).toBe(c.etco2);                         // the machine's gas monitor and the patient monitor read one CO2
    expect(await text('etco2Display')).toBe(String(c.etco2));   // and so does the defibrillator's capnography
    expect(await text('etco2Unit')).toMatch(/RR 12/);

    await set(['disc']); await run(60);
    c = await agree('disconnected');
    m = await machine();
    expect([c.etco2, c.rr, m.vte, m.mv]).toEqual([0, 0, 0, 0]);
    expect(m.alarms).toMatch(/Apn/);

    await set([]); await run(90);
    c = await agree('reconnected');
    expect((await machine()).etco2).toBe(c.etco2);
    expect(c.rr).toBe(12);

    await page.evaluate(() => window.__simEngine.triggerArrest('VF')); await run(30);
    c = await agree('VF arrest');
    expect([c.rhythm, c.hr, c.sys]).toEqual(['VF', 0, 0]);
    // a low trace from the ventilated, pulseless patient. It is still falling, and the machine's figure reaches the
    // controller a moment later, so the two are read together until they meet (one reading each was 1.5 against 1.6 on CI)
    await expect.poll(async () => { const m = (await machine()).etco2, k = (await ctrl()).etco2; return m === k ? 'same' : `machine ${m}, controller ${k}`; }, { timeout: 15000, message: 'VF arrest: machine etCO2' }).toBe('same');

    await page.evaluate(() => window.__simEngine.triggerROSC()); await run(45);
    c = await agree('return of circulation');
    expect(c.hr).toBeGreaterThan(40);
    expect((await machine()).etco2).toBe(c.etco2);
    expect(errs).toEqual({ controller: [], machine: [], monitor: [], defib: [] });
  });
}
