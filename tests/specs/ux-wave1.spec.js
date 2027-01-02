// UX plan wave 1 (1 Jan 2027): "/" jumps to the box, Enter in the search logs the top match,
// "-" and "+" trend the patient, and the intervention tabs are 13 px and 44 px tall.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const logHas = (page, re) => page.evaluate((src) => window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)), re.source);

test('Quick Sim: "/" opens the column and focuses the log note; "-" and "+" trend the patient and are logged', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page, { folded: true });
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('-');
  await expect.poll(() => logHas(page, /Deteriorating \(Trend\)/)).toBe(true);
  await page.keyboard.press('=');
  await expect.poll(() => logHas(page, /Improving \(Trend\)/)).toBe(true);
  await page.keyboard.press('/');
  await expect(page.locator('[data-testid="right-fold-bar"] button')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByLabel('Add a note to the log')).toBeFocused();
  // Typing in the box is never a shortcut
  await page.keyboard.type('IO access -');
  await expect(page.getByLabel('Add a note to the log')).toHaveValue('IO access -');
  expect(errors).toEqual([]);
});

test('Scenario: "/" focuses the search, Enter logs the top match, tabs are at least 13 px and 44 px tall', async ({ page }) => {
  await page.setViewportSize({ width: 1279, height: 1000 }); // starts folded below 1280 px (decision 4)
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  const load = page.locator('div.justify-between', { hasText: 'Anaphylaxis (Adult)' }).filter({ has: page.getByRole('button', { name: 'Load' }) }).last().getByRole('button', { name: 'Load' });
  if (!(await load.isVisible())) await page.getByRole('button', { name: 'Adult Medical', exact: true }).click();
  await load.click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await expect(page.getByLabel('Search interventions')).toBeHidden();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('/');
  const box = page.getByLabel('Search interventions');
  await expect(box).toBeFocused();
  await page.keyboard.type('oxygen');
  await expect(page.locator('div.absolute.max-h-64 button').first()).toBeVisible();
  const before = await page.evaluate(() => window.__simEngine.state.log.length);
  await page.keyboard.press('Enter');
  await expect(box).toHaveValue('');
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.log.length)).toBeGreaterThan(before);
  const tab = page.getByRole('button', { name: 'Drugs', exact: true });
  const size = await tab.evaluate(el => [parseFloat(getComputedStyle(el).fontSize), el.getBoundingClientRect().height]);
  expect(size[0]).toBeGreaterThanOrEqual(13);
  expect(size[1]).toBeGreaterThanOrEqual(44);
  expect(errors).toEqual([]);
});
