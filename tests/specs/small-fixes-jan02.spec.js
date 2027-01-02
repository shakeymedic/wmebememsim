// Small fixes left from the 2 Jan 2027 reviews: dashes in arrest, Resume wording, undo of a dose's warnings.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });
async function openMonitor(context, code) {
  const monitor = await context.newPage();
  await monitor.setViewportSize({ width: 1366, height: 768 });
  await monitor.goto(`/index.html?mode=monitor&session=${code}`);
  await expect.poll(() => monitor.evaluate(() => !!(window.__monitorEngine && window.__monitorEngine.state.lastUpdate))).toBe(true);
  { const snd = monitor.getByText('Tap to Enable Sound'); if (await snd.count()) await snd.click({ force: true }); }
  return monitor;
}
const logs = (page) => page.evaluate(() => window.__simEngine.state.log.map(l => ({ msg: l.msg, flagged: !!l.flagged, withdrawn: !!l.withdrawn })));

test('the patient monitor shows dashes, not 0, for SpO2 and RR in cardiac arrest', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page, { monitored: true });
  await pressStart(page);
  const monitor = await openMonitor(context, code);
  await page.evaluate(() => window.__simEngine.triggerArrest('VF'));
  // HR, SpO2 and RR (the tiles that are showing) read '---'; none shows a bare 0
  await expect.poll(() => monitor.getByText('---', { exact: true }).count(), { timeout: 10000 }).toBeGreaterThanOrEqual(2);
  expect(await monitor.getByText('0', { exact: true }).count()).toBe(0);
  expect(errors).toEqual([]);
});

test('Resume writes "Simulation Resumed" and does not repeat the deterioration mode line', async ({ page }) => {
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await page.getByRole('button', { name: 'PAUSE', exact: true }).click();
  await page.getByRole('button', { name: /^(START|RESUME)$/ }).first().click();
  await expect.poll(async () => (await logs(page)).filter(l => l.msg === 'Simulation Resumed').length).toBe(1);
  const all = await logs(page);
  expect(all.filter(l => l.msg === 'Simulation Started').length).toBe(1);
  expect(all.filter(l => /^Deterioration mode:/.test(l.msg)).length).toBe(1);
});

test('undo of a dose also takes back the warning logged with it', async ({ page }) => {
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  // no IV access yet: the dose is logged with a "performed WITHOUT" warning
  const since = await page.evaluate(() => { const t = window.__simEngine.state.time; window.__simEngine.applyIntervention('AdrenalineIV'); return t; });
  await expect.poll(async () => (await logs(page)).some(l => /WITHOUT/.test(l.msg))).toBe(true);
  await page.evaluate((t) => window.__simEngine.undoIntervention('AdrenalineIV', t), since);
  await expect.poll(async () => (await logs(page)).filter(l => l.withdrawn).length).toBeGreaterThanOrEqual(2);
  const warn = (await logs(page)).find(l => /WITHOUT/.test(l.msg));
  expect(warn.withdrawn).toBe(true);
  expect(warn.flagged).toBe(false);
});
