// The Anaesthetic Quick Sim: the patient already anaesthetised on the anaesthetic machine, the facilitator's
// own patient numbers, the one-press events, and the treatments that end them.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, pressStart, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

async function startQuick(page, fields, device) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await expect(page.getByTestId('an-quick-form')).toBeVisible();
  if (device) await page.locator(`[data-quick-device="${device}"]`).click();
  for (const [k, v] of Object.entries(fields || {})) await page.locator(`[data-quick-field="${k}"]`).fill(String(v));
  await page.getByTestId('an-quick-start').click();
  await expect.poll(() => live(page, code, '/vent/lung/run')).toBe(1);
  return code;
}

for (const device of ['flow', 'aisys', 'a350', 'primus', 'prima']) {
  test(`machine ${device}: starts already ventilating with sevoflurane, with the patient the facilitator typed`, async ({ page, context }) => {
    test.setTimeout(120000);
    const errors = trackErrors(page);
    const code = await startQuick(page, { age: 62, weight: 80, hr: 58, bpSys: 96, bpDia: 54 }, device);
    expect(await live(page, code, '/vent/lung/wt')).toBe(80);
    expect(await live(page, code, '/vent/model')).toBe(device);
    const s = await page.evaluate(() => { const st = window.__simEngine.state; return { v: st.vitals, title: st.scenario.title, age: st.scenario.patientAge, rec: st.scenario.recommendedActions }; });
    expect(s.title).toBe('Anaesthetic Quick Sim');
    expect(s.age).toBe(62);
    expect([s.v.hr, s.v.bpSys, s.v.bpDia]).toEqual([58, 96, 54]);
    for (const k of ['Dantrolene', 'Roc', 'Propofol', 'Sux', 'AdrenalineIVSmall', 'Glycopyrronium', 'Bagging']) expect(s.rec).toContain(k);

    const dev = await context.newPage();
    const devErrors = trackErrors(dev);
    await dev.goto(`/vent/index.html?session=${code}`);
    await expect(dev).toHaveURL(new RegExp(`/vent/${device}\\.html\\?session=${code}$`), { timeout: 10000 });
    await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
    const m = await dev.evaluate(() => { const v = window.__vent; return { mode: v.V.mode, pre: v.V.pre, tests: v.V.tests, et: v.G.etag, fi: v.G.fiag, fgf: v.V.set.fgf, o2: v.V.set.o2, age: v.V.set.age, wt: v.V.set.weight, vt: v.V.set.vt, mac: v.xMAC(), alarms: v.alarmIds() }; });
    expect(m.pre).toBe(true);
    expect(m.tests).toEqual({ sys: 'ok', leak: 'ok' });
    expect(m.mode).toBe(device === 'flow' || device === 'aisys' ? 'PCV+' : 'SCMV');
    expect(m.age).toBe(62);
    if (device === 'flow' || device === 'aisys') expect(m.wt).toBe(80); else expect(m.vt).toBe(560);
    expect(m.fgf).toBe(2); expect(m.o2).toBe(50);
    expect(m.mac).toBeGreaterThan(0.8); expect(m.mac).toBeLessThan(1.3);       // about 1 MAC, already settled
    expect(m.alarms.filter(a => !/^(mv|etco2)/.test(a))).toEqual([]);
    // a reload keeps the case running and does not start it again
    await dev.reload();
    await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
    expect(devErrors).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('an event ends when its first-line treatment is given, and the log says so', async ({ page }) => {
  test.setTimeout(90000);
  const code = await startQuick(page, {});
  await pressStart(page);
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: ['mh', 'nmb', 'disc'] } }));
  await expect.poll(() => live(page, code, '/vent/probs')).toBe('mh,nmb,disc');
  await page.evaluate(() => window.__simEngine.applyIntervention('Dantrolene'));
  await expect.poll(() => live(page, code, '/vent/probs')).toBe('nmb,disc');
  await page.evaluate(() => window.__simEngine.applyIntervention('Roc'));
  await expect.poll(() => live(page, code, '/vent/probs')).toBe('disc');       // a disconnection is ended by hand
  const log = await page.evaluate(() => window.__simEngine.state.log.map(l => l.msg));
  expect(log.some(m => /Anaesthetic event ended by treatment: Malignant hyperthermia/.test(m))).toBe(true);
});

test('an out-of-range patient value stops the start, and the written scenarios are still there', async ({ page }) => {
  await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.locator('[data-quick-field="age"]').fill('300');
  await expect(page.getByTestId('an-quick-start')).toBeDisabled();
  await page.getByTestId('an-kind-scenario').click();
  await expect(page.locator('[data-vent-scenario="an-mh"]')).toBeVisible();
  await expect(page.locator('[data-vent-scenario="an-quick"]')).toHaveCount(0);
});

// Manual sims review, 2 Jan 2027: on the machine's own start settings only a 70 kg patient kept a normal ETCO2
// (45 kg climbed to 7.6 kPa with an alarm, 120 kg fell to 2.2 to 3.6 kPa). The lungs and the patient's usual
// ventilation are now sized to the weight, so every weight starts near the ventilation an anaesthetised patient
// needs (0.72 of the awake figure) and stays there with nothing pressed.
async function startQuickW(page, weight, device) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await expect(page.getByTestId('an-quick-form')).toBeVisible();
  await page.locator(`[data-quick-device="${device}"]`).click();
  if (typeof weight === 'number') await page.locator('[data-quick-field="weight"]').fill(String(weight));
  else await page.getByTestId('an-quick-form').getByRole('button', { name: 'Female', exact: true }).click();
  await page.getByTestId('an-quick-start').click();
  await expect.poll(() => live(page, code, '/vent/lung/run')).toBe(1);
  return code;
}
for (const device of ['a350', 'flow']) {
  for (const weight of [40, 45, 59, 60, 70, 95, 120, 'blank female']) {
    test(`machine ${device}, ${weight} kg: the start settings keep the ETCO2 normal with nothing pressed`, async ({ page, context }) => {
      test.setTimeout(120000);
      const errors = trackErrors(page);
      const code = await startQuickW(page, weight, device);
      const dev = await context.newPage();
      await dev.goto(`/vent/${device}.html?session=${code}`);
      await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
      // the machine starting the case starts the clock
      await expect(page.getByRole('button', { name: 'PAUSE', exact: true })).toBeVisible({ timeout: 20000 });
      // the relative alveolar ventilation the machine reports: the ETCO2 settles at usual x 0.72 / this
      await dev.waitForTimeout(15000);
      const r = await dev.evaluate(() => window.__vent.ventStateNow().phys.r);
      const et = await page.evaluate(() => window.__simEngine.state.vitals.etco2);
      const alarms = await dev.evaluate(() => window.__vent.alarmIds());
      expect(r).toBeGreaterThan(0.62);
      expect(r).toBeLessThan(0.86);
      expect(et).toBeGreaterThan(4.2);
      expect(et).toBeLessThan(5.8);
      expect(alarms).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}
