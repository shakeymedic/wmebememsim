// The controller on a phone (390 x 844): the same controls as on a laptop, with the rarely used parts
// folded away. The trace strip and the Quick Sim rhythm list start folded (the obs and the rhythm are at
// the top of the page), the toolbar is two rows, flags the headline already says are not repeated, and
// nothing runs off the side of the screen. Desktop layouts are unchanged (every other spec).
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test('Quick Sim on a phone: trace and rhythm list fold away and open on demand, toolbar in two rows', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);

  // One "none on monitor" line instead of "not on monitor" on every tile.
  await expect(page.getByTestId('phone-none-on-monitor')).toBeVisible();
  await expect(page.locator('[data-off-monitor]:visible')).toHaveCount(0);

  // Toolbar: Back, Finish, Screens and Tools all on screen, in no more than two rows.
  const tops = [];
  for (const name of ['Back', 'Finish']) tops.push((await page.getByRole('button', { name, exact: true }).boundingBox()).y);
  tops.push((await page.getByRole('button', { name: /^Screens:/ }).boundingBox()).y);
  tops.push((await page.getByRole('button', { name: /^Tools:/ }).boundingBox()).y);
  expect(new Set(tops.map(Math.round)).size).toBeLessThanOrEqual(2);

  // The trace strip is folded; Trace opens it.
  const toggle = page.getByTestId('phone-trace-toggle');
  const blank = page.getByText('No monitoring attached', { exact: true });
  await expect(blank).toBeHidden();
  await toggle.click();
  await expect(blank).toBeVisible();
  await toggle.click();
  await expect(blank).toBeHidden();

  // No Quick Sim rhythm list on a phone (15 Nov 2026): Change Rhythm opens the same list.
  await expect(page.getByTestId('quicksim-rhythm-list')).toBeHidden();
  await page.getByRole('button', { name: 'Change Rhythm', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sinus Bradycardia', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.rhythm)).toBe('Sinus Bradycardia');

  // The screen switch is on its own row and fits.
  await expect(page.getByTestId('screen-show-switch').locator('[data-show="vent"]')).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('a flag the headline already names is not repeated as a chip on a phone', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.evaluate(() => window.__simEngine.manualUpdateVitals({ spO2: 82, rr: 38, bpSys: 75, bpDia: 48, hr: 135 }));
  const headline = page.getByTestId('patient-headline');
  await expect(headline).toContainText('Hypoxic');
  const chips = page.getByTestId('patient-compact').locator('span.rounded:visible');
  await expect(chips.first()).toBeVisible();                // the flags it does not name are still there
  const head = await headline.textContent();
  for (const t of await chips.allTextContents()) expect(head.includes(t)).toBe(false);
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('the debrief on a phone: header stacks, buttons fit, the page scrolls as one and Print still works', async ({ page, context }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.evaluate(() => {
    const base = window.ALL_SCENARIOS.find(s => s.ageRange !== 'Paediatric' && !s.defibSim);
    window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.generatePatientFromTemplate(base, {}) });
  });
  await expect.poll(() => page.evaluate(() => !window.__simEngine.state.scenario.quickSim)).toBe(true);
  await page.evaluate(() => window.__simEngine.start());
  for (let i = 0; i < 12; i++) await page.evaluate(() => window.__simEngine.dispatch({ type: 'TICK_TIME' }));
  await page.locator('button:visible', { hasText: 'Finish' }).first().click(); await page.getByTestId('end-debrief').click();
  await expect(page.getByRole('heading', { name: 'Simulation Complete' })).toBeVisible();

  // Every header button is wholly on screen, and nothing runs off the side.
  for (const name of [/Print/, /Download PDF/, /Exit to Menu/]) {
    const b = await page.getByTestId('debrief-actions').getByRole('button', { name }).boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
  expect(await noSideScroll(page)).toBe(true);

  // No card is cut short by a fixed-height box: the cards are full height and reachable by scrolling.
  const summary = page.getByRole('heading', { name: 'Performance Summary' }).locator('..');
  const clipped = await summary.evaluate(el => el.scrollHeight > el.clientHeight + 1);
  expect(clipped).toBe(false);
  await page.getByText('Instructor Notes', { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByPlaceholder('Add feedback notes here...')).toBeInViewport();
  const log = page.getByTestId('debrief-log');
  await log.scrollIntoViewIfNeeded();
  for (const f of ['all', 'actions', 'manual', 'shocks', 'rhythm', 'system']) await expect(log.getByRole('button', { name: f, exact: true })).toBeInViewport();
  await expect(log).toContainText('Simulation Started');

  // Print opens the print-friendly report.
  const [popup] = await Promise.all([context.waitForEvent('page'), page.getByTestId('debrief-actions').getByRole('button', { name: /Print/ }).click()]);
  await expect(popup.locator('h2')).toContainText('Simulation Debrief Report');
  expect(errors).toEqual([]);
});

test('the Quick Sim patient line opens on a tap to show the full details and WETFLAG', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Quick Sim', exact: true }).click();
  await page.getByLabel('Age (years)').fill('4');
  await page.getByRole('button', { name: 'Start Quick Sim' }).click();

  const toggle = page.getByTestId('quicksim-toggle');
  const details = page.getByTestId('quicksim-details');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(details).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(details).toBeVisible();
  await expect(details).toContainText('Quick Sim Patient');
  await expect(details).toContainText('4 years');
  await expect(details).toContainText('WETFLAG');
  await expect(details).toContainText('Adrenaline');

  // Show/Hide puts the WETFLAG card on the patient monitor and takes it off again.
  await page.getByTestId('quicksim-wetflag-toggle').click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.showWetflag)).toBe(true);
  await page.getByTestId('quicksim-wetflag-toggle').click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.showWetflag)).toBe(false);

  await toggle.click();
  await expect(details).toBeHidden();
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('a 17-year-old in Quick Sim is still paediatric: the WETFLAG opens from the patient line', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Quick Sim', exact: true }).click();
  await page.getByLabel('Age (years)').fill('17');
  await page.getByRole('button', { name: 'Start Quick Sim' }).click();
  await page.getByTestId('quicksim-toggle').click();
  const details = page.getByTestId('quicksim-details');
  await expect(details).toContainText('WETFLAG (50 kg)');            // RCUK chart "adolescent" weight
  await page.screenshot({ path: test.info().outputPath('quicksim-17-open.png'), fullPage: false });
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('on a phone the extra resus buttons, the timer and the event log start folded and open on demand (15 Nov 2026)', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);

  // ARREST and ROSC stay on screen; Arrest View, Defib, NIBP and the timer fold behind one button.
  await expect(page.getByRole('button', { name: /^Choose an arrest rhythm/ })).toBeVisible();
  const arrestView = page.getByRole('button', { name: 'Arrest View', exact: true });
  await expect(arrestView).toBeHidden();
  await expect(page.getByRole('button', { name: 'Show Timer', exact: true })).toBeHidden();
  await page.getByTestId('phone-resus-more').click();
  await expect(arrestView).toBeVisible();
  await page.getByRole('button', { name: 'Show timer on monitor' }).click();
  await expect.poll(() => page.evaluate(() => !!window.__simEngine.state.monitorTimer?.visible)).toBe(true);
  // While the arrest view is up its Close button cannot be folded away.
  await arrestView.click();
  await page.getByTestId('phone-resus-more').click();
  await expect(page.getByRole('button', { name: 'Close Arrest View', exact: true })).toBeVisible();

  // The Quick Sim log is folded, with the latest entry on its header.
  const toggle = page.getByTestId('phone-log-toggle');
  await expect(toggle).toContainText('Event log');
  await expect(page.getByPlaceholder('Add a note to the log')).toBeHidden();
  await toggle.click();
  await expect(page.getByPlaceholder('Add a note to the log')).toBeVisible();

  // No footer during the run on a phone.
  await expect(page.getByTestId('guide-links')).toBeHidden();
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('a scenario on a phone starts with its event log folded', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.evaluate(() => {
    const base = window.ALL_SCENARIOS.find(s => s.ageRange !== 'Paediatric' && !s.defibSim);
    window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.generatePatientFromTemplate(base, {}) });
  });
  const log = page.getByTestId('event-log');
  await expect(log).toBeVisible();
  await expect(log.getByPlaceholder('Add a note')).toBeHidden();
  await log.locator('button[aria-expanded]').first().click();
  await expect(log.getByPlaceholder('Add a note')).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('on a phone: one screens button, Simple/Full in Tools, no Sign in during a run (15 Nov 2026)', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();   // still on the set-up screen
  await startQuickSim(page);
  await pressStart(page);
  await expect(page.getByRole('button', { name: /sign in/i })).toBeHidden();

  // The screens badge is the only Screens button, and it opens Screens.
  await expect(page.getByRole('button', { name: /^Screens:/ })).toHaveCount(1);
  await expect(page.getByTestId('connection-badge-phone')).toContainText('No screens');
  await page.getByTestId('connection-badge-phone').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  // Simple/Full is in the Tools menu.
  await expect(page.getByTestId('view-mode')).toBeHidden();
  await page.getByRole('button', { name: /^Tools:/ }).click();
  await page.getByRole('menuitem', { name: /View: Simple/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('emsim_view_mode_v1'))).toBe('full');
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});
