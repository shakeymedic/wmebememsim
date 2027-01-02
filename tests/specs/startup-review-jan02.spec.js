// Basic start-up committee review (2 Jan 2027): a first-timer going from the start screen to a running sim.
// Double-click on START, shortcuts behind open windows, Quick Sim monitoring tick and bad input, the
// anaesthetic Quick Sim blood pressure check, and the patient screen with no code or a wrong code.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const S = (page) => page.evaluate(() => window.__simEngine.state);

test('Quick Sim starts on the monitor by default, says START is next, and a double-click on START keeps it running', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Quick Sim', exact: true }).click();
  await expect(page.getByTestId('qs-monitored')).toBeChecked();
  await expect(page.getByTestId('qs-start-hint')).toContainText('START');
  await page.getByRole('button', { name: 'Start Quick Sim' }).click();
  await expect.poll(async () => (await S(page)).log.some(l => /starts on standard monitoring/.test(l.msg))).toBe(true);
  await expect(page.getByText('Normal results unless you change them').first()).toBeAttached();
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'START' }).dblclick();
  await page.waitForTimeout(1200);
  expect((await S(page)).isRunning).toBe(true);
  // A single click on PAUSE still pauses
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'PAUSE' }).click();
  await expect.poll(async () => (await S(page)).isRunning).toBe(false);
  expect(errors).toEqual([]);
});

test('Quick Sim: the monitoring tick can be left off, and text the age box cannot read blocks the start', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Quick Sim', exact: true }).click();
  const age = page.getByLabel('Age (years)');
  await age.fill('');
  await age.pressSequentially('4-');
  await expect(page.getByText('Type the age as a number of years.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start Quick Sim' })).toBeDisabled();
  await age.fill('30');
  await expect(page.getByRole('button', { name: 'Start Quick Sim' })).toBeEnabled();
  await page.getByRole('button', { name: 'All options' }).click();
  await startQuickSim(page, { monitored: false });
  await page.waitForTimeout(500);
  expect((await S(page)).log.some(l => /starts on standard monitoring/.test(l.msg))).toBe(false);
  expect(errors).toEqual([]);
});

test('keyboard shortcuts do nothing behind the End sheet', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page, { folded: true });
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.getByTestId('end-menu').click();
  const before = (await S(page)).log.length;
  await page.keyboard.press('-');
  await page.waitForTimeout(400);
  expect((await S(page)).log.length).toBe(before);
  expect(errors).toEqual([]);
});

test('Anaesthetic Quick Sim will not start with the diastolic above the systolic', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.locator('[data-quick-field="bpSys"]').fill('80');
  await page.locator('[data-quick-field="bpDia"]').fill('120');
  await expect(page.getByTestId('an-quick-bp-clash')).toBeVisible();
  await expect(page.getByTestId('an-quick-start')).toBeDisabled();
  await page.locator('[data-quick-field="bpDia"]').fill('50');
  await expect(page.getByTestId('an-quick-start')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('a patient screen with no code asks for one, and a code nobody answers says to check it', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/index.html?mode=monitor');
  await expect(page.getByText('Type the session code shown on the controller')).toBeVisible();
  await page.goto('/index.html?mode=monitor&session=ZZZZZZ');
  await expect(page.getByTestId('waiting-check-code')).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('link', { name: 'Type a different code' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Decision 3 (draft): in a Quick Sim arrest, one tap on Adrenaline logs it', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page, { folded: true });
  await expect(page.getByTestId('quicksim-arrest-bar')).toHaveCount(0);
  await page.evaluate(() => window.__simEngine.triggerArrest('VF'));
  const bar = page.getByTestId('quicksim-arrest-bar');
  await expect(bar).toBeVisible();
  await bar.getByTestId('arrest-bar-adrenaline').dblclick();
  await expect.poll(async () => (await S(page)).log.some(l => /adrenaline/i.test(l.msg))).toBe(true);
  await page.waitForTimeout(500);
  await expect(bar.getByTestId('arrest-bar-adrenaline')).toContainText('1 ·');        // a double tap is one dose
  const log = (await S(page)).log;
  expect(log.some(l => /IV\/IO access assumed/.test(l.msg))).toBe(true);
  expect(log.some(l => /WITHOUT/.test(l.msg))).toBe(false);                            // no false "without access" flag
  await expect(bar.getByTestId('arrest-bar-amiodarone')).toContainText('300 mg');
  await bar.getByTestId('arrest-bar-amiodarone').click();
  await expect(bar.getByTestId('arrest-bar-amiodarone')).toContainText('150 mg');
  expect(errors).toEqual([]);
});

test('Decision 6 (draft): a Quick Sim resumed after a reload says it is paused, not set-up, and the patient screen keeps the patient', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page, { folded: true });
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'START' }).click();
  await expect.poll(() => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('wmebem_sim_state')).time || 0; } catch (e) { return 0; } }), { timeout: 15000 }).toBeGreaterThan(0);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByTestId('paused-badge')).toContainText('Paused after reload');
  await expect(page.locator('[data-testid="not-started"]:visible')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set up the patient' })).toHaveCount(0);
  const screen = await context.newPage();
  await screen.goto(`/index.html?mode=monitor&session=${code}`);
  await expect(screen.getByTestId('screen-waiting')).toHaveCount(0, { timeout: 15000 });
  await expect(screen.getByTestId('waiting-for-start')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Decision 7 (draft): after Finish and a reload, the start screen reopens the last debrief', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page, { folded: true });
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'START' }).click();
  await expect.poll(() => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('wmebem_sim_state')).time || 0; } catch (e) { return 0; } }), { timeout: 15000 }).toBeGreaterThan(0);
  await page.evaluate(() => window.__simEngine.addLogEntry('Marker note for the debrief', 'manual'));
  await page.getByRole('button', { name: 'Finish' }).first().click(); await page.getByTestId('end-debrief').click();
  await expect(page.getByText('Simulation Complete')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('last-debrief')).toBeVisible();
  await page.getByRole('button', { name: 'Reopen the last debrief' }).click();
  await expect(page.getByText('Simulation Complete')).toBeVisible();
  await expect(page.getByText('Marker note for the debrief').first()).toBeAttached();
  expect(errors).toEqual([]);
});

test('Decision 8 (draft): with one patient screen, the Defib button asks before covering the monitor', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page, { folded: true });
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'START' }).click();
  const screen = await context.newPage();
  await screen.goto(`/index.html?mode=monitor&session=${code}`);
  await expect(screen.getByTestId('screen-waiting')).toHaveCount(0, { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => ((window.__simEngine.state.remotePresence || {}).clients || []).filter(c => c.role === 'screen:all').length), { timeout: 15000 }).toBe(1);
  await page.getByRole('button', { name: 'Defib', exact: true }).first().click();
  await expect(page.getByTestId('defib-ask')).toBeVisible();
  expect(await page.evaluate(() => window.__simEngine.state.defibPanelOpen)).toBe(false);
  await page.getByTestId('defib-ask').getByRole('button', { name: 'Cancel' }).click();
  // the DEFIB chip in the status strip (shown in an arrest) asks too
  await page.evaluate(() => window.__simEngine.triggerArrest('VF'));
  await page.getByTestId('status-defib').first().click();
  await expect(page.getByTestId('defib-ask')).toBeVisible();
  await page.getByTestId('defib-ask-go').click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.defibPanelOpen)).toBe(true);
  expect(errors).toEqual([]);
});

test('Decision 9 (draft): Defib Sim puts the defib on the patient screen before START', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await page.getByRole('button', { name: 'Defib Sim', exact: true }).click();
  await page.locator('[data-defib-scenario="vf-arrest"]').click();
  await page.getByRole('button', { name: 'Start Defib Sim' }).click();
  expect(await page.evaluate(() => window.__simEngine.state.defibPanelOpen)).toBe(true);
  const screen = await context.newPage();
  await screen.goto(`/index.html?mode=monitor&session=${code}`);
  await expect(screen.getByTestId('monitor-defib')).toBeVisible({ timeout: 15000 });
  await expect(screen.getByTestId('waiting-for-start')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Decision 10 (draft): Anaesthetic Quick Sim puts the one-press events above the machine section, once', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.locator('[data-quick-device="flow"]').click();
  await page.getByRole('button', { name: /^Start/ }).last().click();
  const up = page.getByTestId('anaes-events-up');
  await expect(up).toBeVisible();
  await expect(page.getByTestId('mc-events')).toHaveCount(1);
  const yEvents = (await up.boundingBox()).y;
  const yMachine = (await page.locator('[data-section="vent"], #section-vent').first().boundingBox() || { y: 1e9 }).y;
  expect(yEvents).toBeLessThan(yMachine);
  expect(errors).toEqual([]);
});

test('Decision 11 (draft): a library category has its own search and a taller list', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Adult Medical', exact: true }).click();
  const list = page.getByTestId('library-list');
  const before = await list.locator('button', { hasText: 'Load' }).count();
  expect((await list.boundingBox()).height).toBeGreaterThan(400);
  await page.getByTestId('library-category-search').fill('anaphylaxis');
  await expect(list).toContainText('Anaphylaxis');
  expect(await list.locator('button', { hasText: 'Load' }).count()).toBeLessThan(before);
  await page.getByTestId('library-category-search').fill('zzzznothing');
  await expect(list).toContainText('match');
  expect(errors).toEqual([]);
});

test('Quick Sim: the team\'s own VBG on the patient screen has the Glucose obs, like the controller', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page, { folded: true });
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'START' }).click();
  const screen = await context.newPage();
  await screen.goto(`/index.html?mode=monitor&session=${code}`);
  await expect(screen.getByTestId('screen-waiting')).toHaveCount(0, { timeout: 15000 });
  await page.evaluate(() => window.__simEngine.manualUpdateVitals({ bm: 14 }));
  await expect.poll(() => page.evaluate(() => { const s = window.__simEngine.state.scenario; return (s.vbg || (s.investigations || {}).vbg || {}).Glu; })).toBe(14);
  await page.waitForTimeout(1500);   // the scenario change reaches the screen
  await screen.getByRole('button', { name: 'VBG', exact: true }).first().click();
  await expect.poll(async () => /Glu[^0-9]{0,40}14\.0/.test(await screen.evaluate(() => document.body.innerText)), { timeout: 10000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('Decision 2 (draft): a library scenario keeps the realistic shock model', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Cardiac Arrest', exact: true }).click();
  await page.locator('div.justify-between', { hasText: 'Adult - PEA Arrest' }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  expect(await page.evaluate(() => window.__simEngine.state.defibSettings.shockResponse)).toBe('model');
  expect(errors).toEqual([]);
});

test('Manual review: a pulseless tile in the rhythm grid starts an arrest like ARREST does', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'START' }).click();
  await page.getByTestId('quicksim-rhythm-list').getByRole('button', { name: /^Asystole/ }).click();
  await expect.poll(async () => (await S(page)).arrest && (await S(page)).arrest.since !== null).toBe(true);
  expect(errors).toEqual([]);
});

test('Shock outcome "no change until you choose": one name, shown in both views, and a one-tap choice after each shock', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.locator('[data-testid="controller-toolbar"]').getByRole('button', { name: 'START' }).click();
  await page.evaluate(() => window.__simEngine.triggerArrest('VF'));
  await page.getByRole('button', { name: /^Defib$/ }).first().click();
  await expect(page.getByTestId('shock-settings-simple')).toContainText('Shock outcome: no change until you choose');
  await page.evaluate(() => window.__simEngine.deliverShock(150, 'test'));
  const ask = page.getByTestId('after-shock');
  await expect(ask).toBeVisible();
  await ask.getByTestId('after-shock-none').click();
  await expect(ask).toHaveCount(0);
  await expect.poll(async () => (await S(page)).log.some(l => /Rhythm unchanged after shock 1 \(facilitator's choice\)/.test(l.msg))).toBe(true);
  expect((await S(page)).rhythm).toMatch(/VF/);
  // a second shock offers it again; picking another rhythm opens the rhythm list
  await page.waitForTimeout(5500);
  await page.evaluate(() => window.__simEngine.deliverShock(150, 'test'));
  await expect(ask).toContainText('Shock 2');
  await ask.getByTestId('after-shock-other').click();
  await expect(ask).toHaveCount(0);
  await page.keyboard.press('Escape');                       // the rhythm list opened; close it
  // Full view keeps the rule beside SHOCK
  await page.getByTestId('shock-settings-simple').click();
  await expect(page.getByTestId('shock-settings-simple')).toContainText('no change until you choose');
  await expect(page.locator('label', { hasText: 'Shock outcome' }).locator('select')).toHaveValue('never');
  expect(errors).toEqual([]);
});
