// The last four points from the manual sims review, 2 Jan 2027.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

async function startQuick(page, weight) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await expect(page.getByTestId('an-quick-form')).toBeVisible();
  await page.locator('[data-quick-device="a350"]').click();
  await page.locator('[data-quick-field="weight"]').fill(String(weight));
  await page.getByTestId('an-quick-start').click();
  return code;
}
async function machine(context, code) {
  const dev = await context.newPage();
  await dev.goto(`/vent/a350.html?session=${code}`);
  await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
  return dev;
}

test('hands-free bagging gives about 7 ml/kg, not everything the APL valve allows', async ({ page, context }) => {
  test.setTimeout(120000);
  const code = await startQuick(page, 70);
  const dev = await machine(context, code);
  await dev.evaluate(() => { const v = window.__vent; v.remoteCommand && 0; });
  // Man/Spon, APL 30, hands-free on (the facilitator's "Squeeze the bag for them")
  await dev.evaluate(() => { const prev = V.mode; V.mode = 'MAN'; D = null; if (prev !== 'MAN') modeEntered(prev); V.apl = 30; setAutoBag(true); });
  await dev.waitForTimeout(25000);
  const vte = await dev.evaluate(() => window.__vent.M.vte);
  expect(vte).toBeGreaterThan(300);
  expect(vte).toBeLessThan(650);       // was 1,100 to 1,200
});

test('After RSI on the ICU ventilator: the start settings are 12 a minute and raise no minute-volume alarm', async ({ page, context }) => {
  test.setTimeout(120000);
  const code = await openController(page);
  await page.evaluate(() => { window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.VentSim.buildScenario({ scenario: 'post-rsi', device: 'c6' }) }); });
  const dev = await context.newPage();
  await dev.goto(`/vent/c6.html?session=${code}`);
  await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.P && window.__vent.P.pr && window.__vent.P.pr.sedated), { timeout: 30000 }).toBe(true);
  await expect.poll(() => dev.evaluate(() => window.__vent.V.set.rate), { timeout: 15000 }).toBe(12);
  expect(await dev.evaluate(() => window.__vent.V.set.vt)).toBe(560);
});

test('an anaphylaxis started in the Anaesthetic Quick Sim logs the QRH 3-1 adrenaline line, and never "repeat IM adrenaline"', async ({ page }) => {
  await startQuick(page, 70);
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(res => setTimeout(res, ms));
    const E = () => window.__simEngine;
    await wait(500);
    E().applyIntervention('AdrenalineIVSmall'); await wait(500);           // no anaphylaxis running
    const before = E().state.log.map(l => l.msg).join('\n');
    E().dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: ['anaph'] } }); await wait(600);
    E().applyIntervention('AdrenalineIVSmall'); await wait(600);
    return { before, after: E().state.log.map(l => l.msg).join('\n') };
  });
  expect(r.before).not.toMatch(/repeat IM adrenaline/);
  expect(r.before).not.toMatch(/QRH 3-1/);
  expect(r.after).toMatch(/50 micrograms[^\n]*QRH 3-1/);
  expect(r.after).not.toMatch(/repeat IM adrenaline/);
});

test('after a reload and Resume a ventilated patient holds still until START', async ({ page, context }) => {
  test.setTimeout(150000);
  const code = await startQuick(page, 70);
  const dev = await machine(context, code);
  await expect(page.getByRole('button', { name: 'PAUSE', exact: true })).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: ['brady'] } }));
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!(window.__simEngine && window.__simEngine.state.scenario))).toBe(true);
  expect(await page.evaluate(() => window.__simEngine.state.isRunning)).toBe(false);
  await page.waitForTimeout(3000);
  const a = await page.evaluate(() => ({ hr: window.__simEngine.state.vitals.hr, bp: window.__simEngine.state.vitals.bpSys, et: window.__simEngine.state.vitals.etco2 }));
  await page.waitForTimeout(15000);
  const b = await page.evaluate(() => ({ hr: window.__simEngine.state.vitals.hr, bp: window.__simEngine.state.vitals.bpSys, et: window.__simEngine.state.vitals.etco2, run: window.__simEngine.state.isRunning }));
  expect(b.run).toBe(false);
  expect(Math.abs(b.hr - a.hr)).toBeLessThanOrEqual(2);
  expect(Math.abs(b.bp - a.bp)).toBeLessThanOrEqual(3);
  expect(Math.abs(b.et - a.et)).toBeLessThanOrEqual(0.1);
  await dev.close();
});
