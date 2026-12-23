// What both anaesthetic machines and the patient show during an event, checked as numbers (22 Dec 2026,
// after a panel of consultant anaesthetist reviewers went through a recording of every event):
//   - a disconnection reads zero expired volume and zero minute volume, with no CO2 trace; a paralysed patient
//     holds their saturation for the first minute on the oxygen in their lungs, then falls fast; reconnected,
//     they recover with a raised CO2 that washes out;
//   - bronchospasm is severe: high pressures in volume control, a much smaller breath in pressure control,
//     and a saturation in the mid 90s;
//   - a machine that has stopped (mains lost with the battery low) measures nothing, and the patient is apnoeic.
const { test } = require('@playwright/test');
const { useFakeFirebase, openController, live, expect } = require('./helpers');
test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

for (const device of ['flow', 'aisys', 'a350', 'primus', 'prima']) {
  test(`the numbers match the story in a disconnection, bronchospasm and a stopped machine (${device})`, async ({ page, context }) => {
    test.setTimeout(420000);
    const code = await openController(page);
    await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
    await page.locator(`[data-quick-device="${device}"]`).click();
    await page.getByTestId('an-quick-start').click();
    await expect.poll(() => live(page, code, '/vent/lung/run')).toBe(1);
    const dev = await context.newPage();
    await dev.goto(`/vent/index.html?session=${code}`);
    await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
    await page.bringToFront();
    // The machine starting can start the run itself, so START may vanish between seeing it and
    // pressing it (a click would then wait for the whole test timeout). Press it only if it is
    // still there, then require the run to be going either way.
    const start = page.getByRole('button', { name: 'START', exact: true });
    if (await start.count()) await start.click({ timeout: 5000 }).catch(() => {});
    await expect(page.getByRole('button', { name: 'PAUSE', exact: true })).toBeVisible();
    // machine time and patient time advance together in 15 s steps, so each sees the other's change
    const run = async (s) => {
      for (let t = 0; t < s; t += 15) {
        await dev.evaluate(() => window.__vent.ff(15));
        await dev.waitForTimeout(450);
        await page.evaluate(() => { for (let i = 0; i < 15; i++) window.__simEngine.dispatch({ type: 'TICK_VENT' }); });
        await page.waitForTimeout(250);
      }
    };
    const machine = () => dev.evaluate(() => { const v = window.__vent, s = v.ventStateNow();
      return { state: s.state, ppeak: v.M.ppeak, vte: v.M.vte, mv: v.M.mv, etco2: s.mon.etco2 === undefined ? null : s.mon.etco2, alarms: s.alarms }; });
    const patient = () => page.evaluate(() => { const v = window.__simEngine.state.vitals; return { hr: v.hr, sys: v.bpSys, spo2: v.spO2, etco2: v.etco2 }; });
    const set = (probs) => page.evaluate((probs) => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { probs } }), probs);

    await run(60);
    const m0 = await machine(), p0 = await patient();
    expect(m0.vte).toBeGreaterThan(400);
    expect(p0.spo2).toBeGreaterThan(97);
    expect(p0.etco2).toBeGreaterThan(4.2); expect(p0.etco2).toBeLessThan(6);

    // DISCONNECTION
    await set(['disc']); await page.waitForTimeout(600);
    await run(60);
    let m = await machine(), p = await patient();
    expect(m.vte).toBe(0);
    expect(m.mv).toBe(0);
    expect(m.etco2).toBeNull();
    expect(m.alarms).toMatch(/Apn/);
    expect(p.etco2).toBe(0);
    expect(p.spo2).toBeGreaterThanOrEqual(96);       // still living on the oxygen in the lungs
    await run(180);
    p = await patient();
    expect(p.spo2).toBeLessThan(80);                 // four minutes of apnoea from about 45% oxygen
    await set([]); await page.waitForTimeout(600);
    await run(180);
    m = await machine(); p = await patient();
    expect(m.vte).toBeGreaterThan(400);
    expect(p.spo2).toBeGreaterThan(96);
    expect(p.etco2).toBeGreaterThan(p0.etco2 + 0.2); // the CO2 that built up has not all gone yet
    expect(p.etco2).toBeLessThan(7.5);

    // BRONCHOSPASM
    await set(['bronch']); await page.waitForTimeout(600);
    await run(120);
    m = await machine(); p = await patient();
    if (device === 'flow' || device === 'aisys') expect(m.vte).toBeLessThan(330);      // pressure control: the pressure holds, the breath shrinks
    else expect(m.ppeak).toBeGreaterThan(33);                    // volume control: the pressure climbs towards the limit
    expect(p.spo2).toBeLessThan(98); expect(p.spo2).toBeGreaterThan(88);
    await set([]); await page.waitForTimeout(600);
    await run(60);

    // MAINS LOST WITH THE BATTERY LOW: the machine stops within about two minutes
    await set(['battlow']); await page.waitForTimeout(600);
    await run(240);
    m = await machine(); p = await patient();
    expect(m.state).toBe('ambient');
    expect(m.vte).toBe(0);
    expect(m.mv).toBe(0);
    expect(m.ppeak).toBe(0);
    expect(m.etco2).toBeNull();
    expect(p.etco2).toBe(0);
    expect(p.spo2).toBeLessThan(99);                 // apnoeic since the machine stopped
  });
}
