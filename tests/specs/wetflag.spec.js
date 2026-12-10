// WETFLAG on the room monitor: hidden until the facilitator shows it, and shown or hidden from the
// controller at any time.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expandSection, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('the setup option to show WETFLAG from the start is off by default', async ({ page }) => {
  await openController(page);
  await page.getByTestId('mode-premade').click();
  await expect(page.getByRole('checkbox', { name: 'Show WETFLAG on the monitor' })).not.toBeChecked();
});

test('a paediatric scenario starts with WETFLAG hidden; the controller shows and hides it on the monitor', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await page.evaluate(() => {
    const base = window.ALL_SCENARIOS.find(s => s.ageRange === 'Paediatric');
    window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.generatePatientFromTemplate(base, {}) });
  });
  await expect.poll(() => page.evaluate(() => !!window.__simEngine.state.scenario.wetflag)).toBe(true);
  expect(await page.evaluate(() => window.__simEngine.state.showWetflag)).toBe(false);
  await pressStart(page);

  const monitor = await context.newPage();
  await monitor.goto(`/index.html?mode=monitor&session=${code}`);
  await expect.poll(() => monitor.evaluate(() => !!(window.__monitorEngine && window.__monitorEngine.state.lastUpdate))).toBe(true);
  const wetflag = monitor.getByRole('heading', { name: 'WETFLAG' });
  await expect(wetflag).toHaveCount(0);

  await expandSection(page, 'resus');
  await page.getByRole('button', { name: 'Show WETFLAG on Monitor' }).click();
  await expect(wetflag).toBeVisible();
  await page.getByRole('button', { name: 'Hide WETFLAG on Monitor' }).click();
  await expect(wetflag).toHaveCount(0);
  expect(errors).toEqual([]);
});

// Jake, 10 Dec 2026: "at any point click a button to put WETFLAG onto the patient monitor", for any
// scenario. Without a child's WETFLAG the facilitator picks an age (weight from the RCUK chart,
// changeable); the card is display only and never changes the patient.
test('WETFLAG for any scenario: an adult scenario asks for an age, the card reaches the monitor, W toggles it', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.ALL_SCENARIOS.find(s => s.id === 'AM004') }));
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.scenario && window.__simEngine.state.scenario.id)).toBe('AM004');
  await pressStart(page);
  const monitor = await context.newPage();
  await monitor.goto(`/index.html?mode=monitor&session=${code}`);
  await expect.poll(() => monitor.evaluate(() => !!(window.__monitorEngine && window.__monitorEngine.state.lastUpdate))).toBe(true);
  const card = monitor.getByTestId('monitor-wetflag');
  await expect(card).toHaveCount(0);

  await expandSection(page, 'resus');
  await page.getByTestId('wetflag-toggle').click();
  const picker = page.getByTestId('wetflag-picker');
  await expect(picker).toBeVisible();
  await picker.locator('#wetflag-age').selectOption({ label: '4 years' });
  await expect(picker.locator('#wetflag-weight')).toHaveValue('16');          // RCUK chart: 4 years = 16 kg
  const preview = picker.getByTestId('wetflag-preview');
  await expect(preview).toContainText('160 mcg');                               // adrenaline 10 mcg/kg
  await expect(preview).toContainText('1.6 mL of 1:10,000');
  await expect(preview).toContainText('160 mL');                                // fluids 10 mL/kg
  await expect(preview).toContainText('32 mL');                                 // 10% glucose 2 mL/kg
  await expect(preview).toContainText('1.6 mg');                                // lorazepam 100 mcg/kg
  await picker.getByTestId('wetflag-show').click();
  await expect(picker).toHaveCount(0);
  await expect(card).toBeVisible();
  await expect(card).toContainText('16kg');
  await expect(card).toContainText('160mcg');
  await expect(card).toContainText('32ml');
  await expect(card).toContainText('4y');
  // Display only: the adult patient is unchanged
  expect(await page.evaluate(() => window.__simEngine.state.scenario.wetflag || null)).toBe(null);
  // Hide from the same button; W (keyboard) shows the same card again
  await page.getByTestId('wetflag-toggle').click();
  await expect(card).toHaveCount(0);
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('w');
  await expect(card).toBeVisible();
  await expect(card).toContainText('16kg');
  // A changed weight is used as entered
  await page.getByRole('button', { name: 'WETFLAG: choose age and weight' }).click();
  await picker.locator('#wetflag-weight').fill('20');
  await picker.getByTestId('wetflag-show').click();
  await expect(card).toContainText('20kg');
  await expect(card).toContainText('200mcg');
  // A new scenario starts without it
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.ALL_SCENARIOS.find(s => s.id === 'AM031') }));
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a child scenario shows its own WETFLAG at once, and the picker can still use another age', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await page.evaluate(() => {
    const base = window.ALL_SCENARIOS.find(s => s.ageRange === 'Paediatric');
    window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.generatePatientFromTemplate(base, {}) });
  });
  await expect.poll(() => page.evaluate(() => !!window.__simEngine.state.scenario.wetflag)).toBe(true);
  const own = await page.evaluate(() => window.__simEngine.state.scenario.wetflag.weight);
  await pressStart(page);
  const monitor = await context.newPage();
  await monitor.goto(`/index.html?mode=monitor&session=${code}`);
  await expect.poll(() => monitor.evaluate(() => !!(window.__monitorEngine && window.__monitorEngine.state.lastUpdate))).toBe(true);
  const card = monitor.getByTestId('monitor-wetflag');
  await expandSection(page, 'resus');
  await page.getByTestId('wetflag-toggle').click();
  await expect(page.getByTestId('wetflag-picker')).toHaveCount(0);
  await expect(card).toContainText(`${own}kg`);
  await page.getByRole('button', { name: 'WETFLAG: choose age and weight' }).click();
  const picker = page.getByTestId('wetflag-picker');
  await picker.locator('#wetflag-age').selectOption({ label: 'Under 1 month' });
  await expect(picker.locator('#wetflag-weight')).toHaveValue('3.5');
  await expect(picker.getByTestId('wetflag-preview')).toContainText('2.5 mL/kg for newborns');
  await picker.getByTestId('wetflag-show').click();
  await expect(card).toContainText('3.5kg');
  await expect(card).toContainText('< 1 month');
  // Back to the patient's own
  await page.getByRole('button', { name: 'WETFLAG: choose age and weight' }).click();
  await picker.getByTestId('wetflag-use-patient').click();
  await expect(card).toContainText(`${own}kg`);
  expect(errors).toEqual([]);
});
