// Linking in a cardiac arrest: with a ventilator or anaesthetic machine attached and ventilating, a shock
// given on the defibrillator page reaches the patient, and the controller, the room monitor, the
// defibrillator and the machine keep showing one patient through the arrest and the return of circulation.
// Checked on the transport ventilators, the ICU ventilator and an anaesthetic machine, and with two
// ventilator tablets on one session.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, pressStart, session, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const logHas = (page, re) => page.evaluate((src) => window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)), re.source);
const ventState = (dev) => dev.evaluate(() => window.__vent.ventStateNow());

// Start a session on one device with its patient intubated, and get the machine ventilating.
async function startOn(page, context, device) {
  const code = await openController(page);
  if (device === 'flow') {
    await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
    await page.locator('[data-quick-device="flow"]').click();
    await page.getByTestId('an-quick-start').click();
  } else if (device === 'c6') {
    await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
    await page.getByTestId('an-kind-scenario').click();
    await page.locator('[data-vent-device="c6"]').click();
    await page.locator('[data-vent-scenario="icu-vc"]').click();
    await page.getByRole('button', { name: 'Start ICU ventilator scenario' }).click();
  } else {
    await page.getByRole('button', { name: 'Ventilator Sim', exact: true }).click();
    await page.locator(`[data-vent-device="${device}"]`).click();
    await page.locator('[data-vent-scenario="post-rsi"]').click();
    await page.getByRole('button', { name: 'Start Ventilator Sim' }).click();
  }
  await expect.poll(async () => (await live(page, code, '/vent/model')) || 't1').toBe(device);
  const dev = await context.newPage(); const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 15000 });
  if (device === 'oxylog') {
    await dev.locator('#oxStart').click();
    await expect(dev.locator('#oxSbv')).toContainText('STANDBY', { timeout: 10000 });
    await dev.locator('#oxStart').click();
  } else if (device !== 'flow') {
    await dev.locator('#kPower').click();
    await expect(dev.getByRole('button', { name: 'Start ventilation' })).toBeVisible({ timeout: 10000 });
    await dev.locator('#kPower').click();
  }
  await expect.poll(async () => (await ventState(dev)).state, { timeout: 30000 }).toBe('ventilating');
  return { code, dev, devErrors };
}

for (const device of ['t1', 'oxylog', 'c6', 'flow']) {
  test(`${device}: a shock from the defibrillator page with the machine ventilating; every screen follows the arrest`, async ({ page, context }) => {
    test.setTimeout(420000);
    const errs = { controller: trackErrors(page) };
    const { code, dev, devErrors } = await startOn(page, context, device); errs.machine = devErrors;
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
        await dev.evaluate(() => window.__vent.ff ? window.__vent.ff(15) : null); await dev.waitForTimeout(device === 'flow' ? 450 : 1500);
        await page.evaluate(() => { for (let i = 0; i < 15; i++) window.__simEngine.dispatch({ type: 'TICK_VENT' }); }); await page.waitForTimeout(250);
      }
    };
    const pick = (s) => { const v = s.vitals; return { rhythm: s.rhythm, hr: v.hr, sys: v.bpSys, dia: v.bpDia, spo2: v.spO2, rr: v.rr, etco2: v.etco2 }; };
    const ctrl = () => page.evaluate(`(${pick})(window.__simEngine.state)`);
    const agree = async (label) => {
      await expect.poll(async () => JSON.stringify(await monitor.evaluate(`(${pick})(window.__monitorEngine.state)`)) === JSON.stringify(await ctrl()), { timeout: 15000, message: label + ': monitor' }).toBe(true);
      // compared with the controller at the same moment: the heart rate may be on the move (a pulse returning)
      await expect.poll(async () => { const c = await ctrl(), shown = await defib.evaluate(() => document.getElementById('hrDisplay').textContent.trim()), want = c.hr > 0 ? String(Math.round(c.hr)) : '---'; const near = c.hr > 0 && /^\d+$/.test(shown) && Math.abs(Number(shown) - c.hr) <= 5;   // a rate on the move reaches the two pages a moment apart
        // a pulseless rhythm that still has complexes (PEA after the shock, pulseless VT): the defibrillator counts the
        // complexes, by design (defib/index.html, "The monitor counts QRS complexes"), while the patient's pulse rate is 0
        const complexes = !(c.hr > 0) && !/VF|Asystole/i.test(String(c.rhythm)) && /^\d+$/.test(shown);
        return shown === want || near || complexes ? 'same' : `defib shows ${shown}, controller ${want} (${c.rhythm})`; }, { timeout: 15000, message: label + ': defib HR' }).toBe('same');
      return ctrl();
    };

    await run(45);
    let c = await agree('ventilating');
    expect(c.hr).toBeGreaterThan(30);

    // VF: the patient is pulseless on every screen and the machine goes on ventilating
    await page.evaluate(() => window.__simEngine.triggerArrest('VF')); await run(30);
    c = await agree('VF arrest');
    expect([c.rhythm, c.hr, c.sys]).toEqual(['VF', 0, 0]);
    expect((await ventState(dev)).state).toBe('ventilating');

    // a shock from the defibrillator page reaches the controller with the machine attached
    await defib.click('.mode-label[data-mode="defib"]');
    await defib.click('#chargeBtn');
    await expect(defib.locator('#shockBtn')).toBeEnabled({ timeout: 8000 });
    await defib.click('#shockBtn');
    await expect.poll(() => live(page, code, '/defib/shockCount')).toBe(1);
    await expect.poll(() => logHas(page, /Shock delivered/)).toBe(true);
    await run(15);
    c = await agree('after the shock');
    expect((await ventState(dev)).state).toBe('ventilating');

    // return of circulation: a pulse on every screen, CO2 back, machine still ventilating
    if ((await ctrl()).hr === 0) await page.evaluate(() => window.__simEngine.triggerROSC());
    await run(60);
    c = await agree('return of circulation');
    expect(c.hr).toBeGreaterThan(40);
    expect(c.etco2).toBeGreaterThan(2);
    expect((await ventState(dev)).state).toBe('ventilating');
    expect(Object.values(await session(page, code, '/presence') || {}).map(p => p.role)).toEqual(expect.arrayContaining(['defib', 'vent']));
    expect(errs).toEqual({ controller: [], machine: [], monitor: [], defib: [] });
  });
}

// Each tablet is its own machine: the second one starts switched off or in standby and does not copy the first.
test('two ventilator tablets on one session: the ventilating one goes on driving the patient and neither breaks the other', async ({ page, context }) => {
  test.setTimeout(300000);
  const errors = trackErrors(page);
  const { code, dev, devErrors } = await startOn(page, context, 't1');
  const second = await context.newPage(); const secondErrors = trackErrors(second);
  await second.goto(`/vent/index.html?session=${code}`);
  await expect(second.locator('#linkBanner')).toBeHidden({ timeout: 15000 });
  await second.waitForTimeout(3000);
  // the first tablet goes on ventilating and the controller still reads a ventilating machine
  expect((await ventState(dev)).state).toBe('ventilating');
  await expect.poll(() => page.evaluate(() => Object.values(window.__simEngine.state.ventMirror || {}).map(m => m.state))).toContain('ventilating');
  const mirrors = await page.evaluate(() => Object.values(window.__simEngine.state.ventMirror || {}).map(m => m.state));
  const drive = await page.evaluate(() => { const s = window.__simEngine.state; return { rr: s.vitals.rr, spo2: s.vitals.spO2 }; });
  expect((await ventState(second)).state).not.toBe('ventilating');
  expect(mirrors.length).toBe(2);
  expect(drive.rr).toBeGreaterThan(0);
  for (const e of [errors, devErrors, secondErrors]) expect(e).toEqual([]);
});
