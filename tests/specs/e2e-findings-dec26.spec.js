// Fixes from the end-to-end findings of 26 Dec 2026 (docs/perplexity-e2e-findings.md). Each test
// reproduces a bug found then; E03 (first use of a device offline) is in offline.spec.js.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, chooseController, openController, startQuickSim, openRightColumn, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const UID = 'uid_a_learner_example_org';
const mine = (page) => page.evaluate(u => Object.values(window.__fakeRtdb.get(`userScenarios/${u}`) || {}), UID);
const title = (page) => page.getByPlaceholder('Scenario Title');
const openMine = (page) => page.getByRole('button', { name: 'My scenarios', exact: true }).click();
const openBuilder = (page) => page.getByRole('button', { name: 'Builder', exact: true }).click();
const row = (page, name) => page.locator('div.justify-between', { hasText: name }).first();
const lastSaved = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('wmebem_sim_state')); } catch (e) { return null; } });
const runId = (page) => page.evaluate(() => window.__simEngine.state.runId);
const resumeButton = (page) => page.getByRole('button', { name: 'Resume', exact: true });
async function signIn(page) {
  await page.getByRole('button', { name: /^Sign in$/ }).first().click();
  await page.getByLabel('Email').fill('a.learner@example.org');
  await page.getByLabel('Password').fill('correct horse');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('button', { name: /^Your account/ })).toBeVisible();
}
async function signOut(page) {
  await page.getByRole('button', { name: /^Your account/ }).click();
  await page.getByRole('button', { name: /Sign out/ }).click();
  await expect(page.getByRole('button', { name: /^Sign in$/ }).first()).toBeVisible();
}
// The first dialog's text; every dialog is accepted.
const nextDialog = (page) => page.waitForEvent('dialog').then(d => d.message());

// Tab A runs a Quick Sim, tab B (its own code) a Defib Sim, and B was the last to save.
async function twoControllers(context, page) {
  const codeA = await openController(page);
  await startQuickSim(page, { folded: true });
  await pressStart(page);
  const runA = await runId(page);
  await expect.poll(async () => ((await lastSaved(page)) || {}).runId, { timeout: 15000 }).toBe(runA);
  const other = await context.newPage();
  const codeB = await openController(other);
  expect(codeB).not.toBe(codeA);
  await expect(resumeButton(other)).toHaveCount(0);            // A's run is still open in A
  await other.getByRole('button', { name: 'Defib Sim', exact: true }).click();
  await other.locator('[data-defib-scenario="complete-hb"]').click();
  await other.getByRole('button', { name: /Start Defib Sim/ }).click();
  await pressStart(other);
  const runB = await runId(other);
  await expect.poll(async () => ((await lastSaved(other)) || {}).runId, { timeout: 15000, intervals: [100] }).toBe(runB);
  return { other, codeA, runA, runB };
}

test('E01: with two controllers open, a reload offers each tab its own run', async ({ page, context }) => {
  test.setTimeout(120000);
  trackErrors(page);
  const { other, codeA, runA, runB } = await twoControllers(context, page);
  await page.reload();
  await expect(resumeButton(page)).toBeVisible();
  // Not resumed yet, so only B is saving now: A must still be offered its own run after that.
  await expect.poll(async () => ((await lastSaved(page)) || {}).runId, { timeout: 15000 }).toBe(runB);
  await page.reload();
  await resumeButton(page).click();
  await expect(page.getByRole('button', { name: 'START', exact: true })).toBeVisible();
  await expect(page.getByTestId('defib-controller')).toHaveCount(0);
  expect(await runId(page)).toBe(runA);
  expect(new URL(page.url()).searchParams.get('session')).toBe(codeA);
  await other.reload();
  await resumeButton(other).click();
  await expect(other.getByTestId('defib-controller')).toBeVisible();
  expect(await runId(other)).toBe(runB);
});

test('E01: finishing one run leaves the other tab\'s to be resumed, and a closed tab\'s run is still offered', async ({ page, context }) => {
  test.setTimeout(120000);
  trackErrors(page);
  const { other, runB } = await twoControllers(context, page);
  await page.getByRole('button', { name: /Finish/ }).first().click();
  await page.getByTestId('end-debrief').click();
  await expect(page.getByText('Simulation Complete')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('mode-chooser')).toBeVisible();
  await expect(resumeButton(page)).toHaveCount(0);
  await expect.poll(async () => ((await lastSaved(page)) || {}).runId, { timeout: 15000 }).toBe(runB);
  await other.close({ runBeforeUnload: true });
  const later = await context.newPage();
  await expect.poll(async () => {                              // once B's claim on its code has gone
    await later.goto('/');
    await chooseController(later);
    return resumeButton(later).isVisible();
  }, { timeout: 20000 }).toBe(true);
});

test('E01: signing out in one tab also drops the run another tab kept for itself', async ({ page, context }) => {
  test.setTimeout(120000);
  trackErrors(page);
  const { other } = await twoControllers(context, page);
  await page.reload();
  await expect(resumeButton(page)).toBeVisible();
  await other.getByRole('button', { name: 'Back', exact: true }).click();
  await signIn(other);
  await signOut(other);
  await page.reload();
  await expect(page.getByTestId('mode-chooser')).toBeVisible();
  await expect(resumeButton(page)).toHaveCount(0);
});

test('E04: a note added just before a reload is still in the log after Resume', async ({ page }) => {
  trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByLabel('Search the scenario library').fill('asthma');
  await page.getByTestId('library-search-results').getByRole('button', { name: 'Load', exact: true }).first().click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await pressStart(page);
  const log = page.getByTestId('event-log');
  const note = async (text) => {
    await log.getByLabel('Note for the log', { exact: true }).fill(text);
    await log.getByRole('button', { name: 'Add note', exact: true }).click();
    await expect(log.getByText(text).first()).toBeVisible();
  };
  await openRightColumn(page);
  await note('First team update');
  await expect.poll(async () => JSON.stringify(((await lastSaved(page)) || {}).log || []), { timeout: 15000, intervals: [100] }).toContain('First team update');
  await note('Second team update');
  await page.reload();
  await resumeButton(page).click();
  await openRightColumn(page);
  await expect(log.getByText('First team update').first()).toBeVisible();
  await expect(log.getByText('Second team update').first()).toBeVisible();
});

test('E02: an imported scenario whose difficulty is a number does not break My scenarios', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await signIn(page);
  await openMine(page);
  const said = nextDialog(page);
  await page.getByLabel('Import scenarios from a JSON file').setInputFiles({ name: 'training.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([{ id: 'DEMO1', title: 'Training', difficulty: 2 }, { id: 'DEMO2', title: 'Second', difficulty: 'Advanced' }])) });
  expect(await said).toContain('Imported 2 new scenario(s)');
  await expect(row(page, 'Training')).toBeVisible();
  await expect(row(page, 'Second')).toContainText('ADVANCED');
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  // It can be edited (with an ordinary difficulty) and deleted
  await row(page, 'Training').getByRole('button', { name: 'Edit' }).click();
  await expect(title(page)).toHaveValue('Training');
  await expect(page.getByLabel('Difficulty')).toHaveValue('Intermediate');
  await page.getByRole('button', { name: 'Saved', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Training' }).click();
  await expect(page.getByRole('button', { name: 'Delete Training' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('E05: a title over 200 characters is refused with the reason, not cut', async ({ page }) => {
  trackErrors(page);
  await openController(page);
  await signIn(page);
  await openMine(page);
  await openBuilder(page);
  const long = 'Teaching '.repeat(22) + 'Group B';              // 205 characters
  await title(page).fill(long);
  const said = nextDialog(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect(await said).toBe('The title is 205 characters long. Please shorten it to 200 or fewer before saving.');
  await expect(title(page)).toHaveValue(long);                  // still there to shorten
  expect(await mine(page)).toEqual([]);
  const fits = long.slice(5);                                   // exactly 200
  await title(page).fill(fits);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(`Saved "${fits}" to your account.`)).toBeVisible();
  expect((await mine(page)).map(s => s.title)).toEqual([fits]);
});

test('E06: a Builder draft comes back after the browser\'s Back and Forward, and after a reload', async ({ page }) => {
  trackErrors(page);
  await page.goto('/guides/');
  await openController(page);
  await openMine(page);
  await openBuilder(page);
  await title(page).fill('Unfinished training draft');
  await page.getByPlaceholder('Description', { exact: true }).fill('Review on the next teaching day');
  const kept = async () => {
    await expect(title(page)).toHaveValue('Unfinished training draft');
    await expect(page.getByPlaceholder('Description', { exact: true })).toHaveValue('Review on the next teaching day');
  };
  await page.goBack();
  await expect(page).toHaveURL(/\/guides\//);
  await page.goForward();
  await kept();
  await page.reload();
  await kept();
});

test('E06: an untouched Builder is not kept over a reload, nor is a draft once signed out', async ({ page }) => {
  trackErrors(page);
  await openController(page);
  await openMine(page);
  await openBuilder(page);
  await expect(title(page)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('mode-chooser')).toBeVisible();
  await signIn(page);
  await openMine(page);
  await openBuilder(page);
  await title(page).fill('Private draft');
  await signOut(page);
  await page.reload();
  await expect(page.getByTestId('mode-chooser')).toBeVisible();
  await expect(title(page)).toHaveCount(0);
});

test('E07: a title of only spaces is refused like an empty one', async ({ page }) => {
  await openController(page);
  await openMine(page);
  await openBuilder(page);
  for (const blank of ['', '   ']) {
    await title(page).fill(blank);
    const said = page.waitForEvent('dialog').then(async d => { const m = d.message(); await d.accept(); return m; });
    await page.getByRole('button', { name: 'Run without saving' }).click();
    expect(await said).toBe('Please add a title');
  }
  await expect(page.getByRole('button', { name: 'Start Scenario' })).toHaveCount(0);
});
