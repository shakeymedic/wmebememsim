// Jake, 10 Dec 2026: a capillary gas; gases the facilitator sends reach the monitor after the
// analyser's run (2 min by default) and a second press shows them at once; "Feedback" (end + feedback on
// monitor"; and the live patient picture beside the monitor (not on phones).
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, openRightColumn, expandSection, expect } = require('./helpers');

test.beforeEach(async ({ context, page }) => { await useFakeFirebase(context); page.on('dialog', d => d.accept().catch(() => {})); });

async function openMonitor(context, code, size = { width: 1366, height: 768 }) {
  const monitor = await context.newPage();
  await monitor.setViewportSize(size);
  await monitor.goto(`/index.html?mode=monitor&session=${code}`);
  await expect.poll(() => monitor.evaluate(() => !!(window.__monitorEngine && window.__monitorEngine.state.lastUpdate))).toBe(true);
  { const snd = monitor.getByText('Tap to Enable Sound'); if (await snd.count()) await snd.click({ force: true }); }
  return monitor;
}
async function loadScenario(page, id) {
  await page.evaluate((sid) => window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.ALL_SCENARIOS.find(s => s.id === sid) }), id);
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.scenario && window.__simEngine.state.scenario.id)).toBe(id);
}

test('a sent gas waits for the analyser, a second press shows it now; capillary gas prints as capillary', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await loadScenario(page, 'AM004');
  await pressStart(page);
  const monitor = await openMonitor(context, code);
  const monErrors = trackErrors(monitor);

  await openRightColumn(page);
  await page.getByRole('button', { name: 'Investigations', exact: true }).click();
  await expect(page.getByTestId('gas-delay')).toHaveValue('120');      // 2 minutes unless changed
  // The capillary gas: sent, then waiting with a countdown, nothing on the monitor yet
  await page.getByTestId('send-CBG').click();
  await expect(page.getByTestId('send-CBG')).toContainText(/Show capillary gas now \((1:5\d|2:00)\)/);
  await monitor.waitForTimeout(1500);
  await expect(monitor.getByTestId('vbg-grid')).toHaveCount(0);
  // A second press releases it
  await page.getByTestId('send-CBG').click();
  const card = monitor.getByTestId('inv-result');
  await expect(card).toContainText('Capillary gas');
  await expect(card.getByTestId('gas-sample')).toContainText('Capillary');
  await expect(card.getByTestId('gas-capillary-note')).toBeVisible();
  // pO2 printed without a range or a flag
  await expect(card.getByTestId('gas-row-pO2')).not.toContainText('[');
  await expect(page.getByTestId('send-CBG')).toContainText('Send capillary gas');
  // Its pH and pCO2 are the arterial ones; its pO2 is 1 kPa under
  const g = await page.evaluate(() => {
    const s = window.__simEngine.state;
    return { a: window.liveAbg(s.scenario, s.vitals, s.activeInterventions, s.time, 0.21), c: window.liveCbg(s.scenario, s.vitals, s.activeInterventions, s.time, 0.21) };
  });
  expect(g.c.pH).toBe(g.a.pH);
  expect(g.c.pCO2).toBe(g.a.pCO2);
  expect(Math.round((g.a.pO2 - g.c.pO2) * 10) / 10).toBe(1);

  // A short delay arrives on its own (the chooser offers 1-3 min; 2 s here to keep the test quick)
  await page.evaluate(() => localStorage.setItem('emsim_gas_delay_s', '2'));
  await monitor.getByTestId('inv-result-close').click();
  await page.getByTestId('send-ABG').click();
  await expect(page.getByTestId('send-ABG')).toContainText('Show ABG now');
  await expect(monitor.getByTestId('inv-result').getByTestId('gas-sample')).toContainText('Arterial', { timeout: 8000 });
  await expect(page.getByTestId('send-ABG')).toContainText('Send ABG');

  // "At once" sends straight away
  await page.getByTestId('gas-delay').selectOption('0');
  await monitor.getByTestId('inv-result-close').click();
  await page.getByTestId('send-ABG').click();
  await expect(monitor.getByTestId('inv-result').getByTestId('gas-sample')).toContainText('Arterial');
  expect(errors).toEqual([]);
  expect(monErrors).toEqual([]);
});

test('the POC VBG chip: the printout follows after the delay, and a second press shows it now', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await loadScenario(page, 'AM004');
  await pressStart(page);
  const monitor = await openMonitor(context, code);
  await expandSection(page, 'monitoring');
  const chip = page.getByTestId('sensor-vbg');
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  await expect(chip).toContainText(/on monitor in \d:\d\d/);
  await monitor.waitForTimeout(1200);
  await expect(monitor.getByTestId('vbg-grid')).toHaveCount(0);
  const counted = await page.evaluate(() => window.__simEngine.state.interventionCounts.CheckVBG);
  await chip.click();
  await expect(monitor.getByTestId('inv-result').getByTestId('gas-sample')).toContainText('Venous');
  // The release is not a second sample
  expect(await page.evaluate(() => window.__simEngine.state.interventionCounts.CheckVBG)).toBe(counted);
  await expect(chip).toContainText(/POC VBG: pH/);
  // The capillary POC chip records pH and pCO2
  const cbg = page.getByTestId('sensor-cbg');
  await cbg.click();
  await cbg.click();
  await expect(cbg).toContainText(/pH \d\.\d\d \/ pCO2 \d/);
  await expect(monitor.getByTestId('inv-result').getByTestId('gas-sample')).toContainText('Capillary');
  expect(errors).toEqual([]);
});

test('The Feedback button puts the feedback board on the patient screen; it can be taken off', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await loadScenario(page, 'AM004');
  await pressStart(page);
  const monitor = await openMonitor(context, code);
  const monErrors = trackErrors(monitor);
  await page.evaluate(() => { window.__simEngine.applyIntervention('IV Access'); window.__simEngine.applyIntervention('Calcium'); });
  await page.getByTestId('end-menu').click(); await page.getByTestId('finish-feedback').click();
  await expect(page.getByTestId('debrief-screen')).toBeVisible();
  const board = monitor.getByTestId('monitor-feedback');
  await expect(board).toBeVisible();
  await expect(board.getByTestId('feedback-title')).not.toBeEmpty();
  await expect(board.getByTestId('feedback-objectives')).toBeVisible();
  await expect(board.getByTestId('feedback-moments')).toContainText(/IV/i);
  // Taken off: back to "Simulation complete"
  await page.getByTestId('feedback-on-monitor').click();
  await expect(board).toHaveCount(0);
  await expect(monitor.getByText('Simulation complete', { exact: true })).toBeVisible();
  // And on again from the debrief
  await page.getByTestId('feedback-on-monitor').click();
  await expect(monitor.getByTestId('monitor-feedback')).toBeVisible();
  if (process.env.FEEDBACK_SHOT) await monitor.waitForTimeout(600), await monitor.screenshot({ path: process.env.FEEDBACK_SHOT });
  expect(errors).toEqual([]);
  expect(monErrors).toEqual([]);
});

test('the patient picture beside the monitor: on a laptop screen, never on a phone', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await loadScenario(page, 'AM004');
  await pressStart(page);
  const monitor = await openMonitor(context, code);
  const phone = await openMonitor(context, code, { width: 390, height: 844 });
  const phoneLand = await openMonitor(context, code, { width: 844, height: 390 });
  // In the full strip (More) only, so the one-line strip never wraps on a laptop
  const more = page.getByTestId('patient-status').getByRole('button', { name: 'More', exact: true });
  if (await more.count()) await more.click();
  const btn = page.getByTestId('picture-beside-monitor').first();
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  const side = monitor.getByTestId('monitor-side-picture');
  await expect(side).toBeVisible();
  await expect(side.getByTestId('side-picture-kit')).toContainText('none attached');
  // Monitoring put on by the team shows on the picture and in words
  await page.evaluate(() => window.__simEngine.attachStandardMonitoring());
  await expect(side.getByTestId('side-picture-kit')).toContainText('ECG, SpO2, NIBP, Temp');
  // The monitor's tiles still fit beside it
  const tiles = monitor.getByTestId('obs-tiles');
  const tb = await tiles.boundingBox(), sb = await side.boundingBox();
  expect(tb.x + tb.width).toBeLessThanOrEqual(sb.x + 1);
  // Phones (upright and on their side) keep the monitor as it is
  await expect(phone.getByTestId('monitor-side-picture')).toBeHidden();
  await expect(phoneLand.getByTestId('monitor-side-picture')).toBeHidden();
  if (process.env.SIDE_SHOT) await monitor.waitForTimeout(800), await monitor.screenshot({ path: process.env.SIDE_SHOT });
  // Off again
  await btn.click();
  await expect(side).toHaveCount(0);
  // It stays on for the next scenario once switched on
  await btn.click();
  await loadScenario(page, 'AM031');
  expect(await page.evaluate(() => window.__simEngine.state.sidePicture)).toBe(true);
  expect(errors).toEqual([]);
});

test('Set up the patient: skin tone and bariatric build change the picture, on the monitor too', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await loadScenario(page, 'AM004');
  await page.getByRole('button', { name: 'Set up the patient' }).first().click();
  const dlg = page.getByTestId('patient-setup');
  await dlg.locator('#ps-tone').selectOption('black');
  await dlg.locator('#ps-build').selectOption('bariatric');
  const sex = await page.evaluate(() => window.__simEngine.state.scenario.sex === 'Female' ? 'bfemale' : 'bmale');
  const torso = dlg.getByTestId('patient-figure').locator('image[href*="-torso"]');
  await expect(torso).toHaveAttribute('href', `images/patient/tones/${sex}-black-torso.webp`);
  // Every piece of that body loads
  const broken = await dlg.getByTestId('patient-figure').evaluate(async (svg) => {
    const hrefs = [...svg.querySelectorAll('image')].map(i => i.getAttribute('href'));
    const bad = [];
    for (const h of hrefs) { const r = await fetch(h); if (!r.ok) bad.push(h); }
    return bad;
  });
  expect(broken).toEqual([]);
  // The monitor's picture follows
  await dlg.getByTestId('picture-on-monitor').click();
  await dlg.getByRole('button', { name: 'Close' }).click();
  await pressStart(page);
  const monitor = await openMonitor(context, code);
  await expect(monitor.getByTestId('monitor-picture').locator('image[href*="-torso"]')).toHaveAttribute('href', `images/patient/tones/${sex}-black-torso.webp`);
  expect(errors).toEqual([]);
});
