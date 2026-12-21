// Controller ergonomics (Fable review, 21 Dec 2026): the arrest and ROSC rhythm choices are a sheet
// over the screen (never clipped by the scrolling column), the obs window has +/- steppers so no
// keyboard is needed, and the last intervention can be taken back with one large Undo button.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, openRightColumn, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('ARREST opens a sheet with every arrest rhythm on screen at 1024x768', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, serviceWorkers: 'block' });
  await useFakeFirebase(context);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.locator('button[aria-label^="Choose an arrest rhythm"]').click();
  const sheet = page.getByTestId('arrest-sheet');
  await expect(sheet).toBeVisible();
  const rows = sheet.locator('[data-rhythm]');
  const n = await rows.count();
  expect(n).toBeGreaterThan(2);
  for (let i = 0; i < n; i++) {
    const b = await rows.nth(i).boundingBox();
    expect(b.y + b.height).toBeLessThanOrEqual(768);
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
  await rows.first().click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.RHYTHMS.isPulseless(window.__simEngine.state.rhythm))).toBe(true);
  // ROSC: the same kind of sheet; Cancel closes it without a change.
  await page.locator('button[aria-label^="Choose a ROSC rhythm"]').click();
  await expect(page.getByTestId('rosc-sheet')).toBeVisible();
  await page.getByTestId('rosc-sheet').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('rosc-sheet')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('the obs window has steppers: +10 on HR changes the target without typing', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.locator('div.hidden.md\\:grid > *:first-child').first().click();
  const target = page.locator('input[type=number]').first();
  const before = Number(await target.inputValue());
  await page.getByTestId('vital-steppers').getByRole('button', { name: 'Up 10' }).click();
  await expect(target).toHaveValue(String(before + 10));
  await page.getByTestId('vital-steppers').getByRole('button', { name: 'Down 5' }).click();
  await expect(target).toHaveValue(String(before + 5));
  expect(errors).toEqual([]);
});

test('Undo takes back the last intervention tile pressed', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Adult Medical', exact: true }).click();
  await page.locator('div.justify-between', { hasText: 'Anaphylaxis (Adult)' }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await openRightColumn(page);
  const count = (k) => page.evaluate((key) => (window.__simEngine.state.interventionCounts || {})[key] || 0, k);
  const tile = page.locator('button', { has: page.locator('[data-testid="action-label"]') }).first();
  const label = (await tile.locator('[data-testid="action-label"]').textContent()).trim();
  const key = await page.evaluate((l) => Object.keys(window.INTERVENTIONS).find(k => window.INTERVENTIONS[k].label === l), label);
  const was = await count(key);
  await tile.click();
  const undo = page.getByTestId('undo-last');
  await expect(undo).toBeVisible();
  await expect(undo).toContainText(label);
  const after = await count(key);
  await undo.click();
  await expect(undo).toHaveCount(0);
  if (after > was) await expect.poll(() => count(key)).toBe(was);
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.log.some(l => /^Undo: /.test(l.msg)))).toBe(true);

  // Undo of a drug takes its effect away as well as the count.
  const drugKey = await page.evaluate(() => Object.keys(window.INTERVENTIONS).find(k => window.INTERVENTIONS[k].pk && window.INTERVENTIONS[k].type === 'bolus'
    && Array.from(document.querySelectorAll('[data-testid="action-label"]')).some(el => el.textContent.trim() === window.INTERVENTIONS[k].label)));
  expect(drugKey).toBeTruthy();
  const drugLabel = await page.evaluate((k) => window.INTERVENTIONS[k].label, drugKey);
  const onBoard = () => page.evaluate((k) => (window.__simEngine.state.activeDrugs || []).filter(d => d.key === k).length, drugKey);
  const before = await onBoard();
  await page.getByTestId('action-label').getByText(drugLabel, { exact: true }).first().click();
  await expect.poll(onBoard).toBe(before + 1);
  await page.getByTestId('undo-last').click();
  await expect.poll(onBoard).toBe(before);
  expect(errors).toEqual([]);
});
