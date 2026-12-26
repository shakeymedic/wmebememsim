// Controller ergonomics (Fable review, 21 Dec 2026): the arrest and ROSC rhythm choices are a sheet
// over the screen (never clipped by the scrolling column), the obs window has +/- steppers so no
// keyboard is needed, and the last intervention can be taken back with one large Undo button.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, openRightColumn, pressStart, expect } = require('./helpers');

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
  await expect(undo).toContainText(label.replace(/\s*\(.*\)\s*$/, ''));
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

test('in cardiac arrest the steering row becomes the arrest bar; ROSC from it stops CPR', async ({ page }) => {
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Cardiac Arrest', exact: true }).click();
  await page.locator('div.justify-between', { hasText: 'Adult - PEA Arrest' }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await page.evaluate(() => { const e = window.__simEngine; e.attachStandardMonitoring(); e.triggerArrest('VF'); });
  await pressStart(page);
  const bar = page.getByTestId('arrest-bar');
  await expect(bar).toBeVisible();
  await expect(page.getByTestId('condition-quick')).toHaveCount(0);
  await page.getByTestId('arrest-bar-cpr').click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.cprInProgress)).toBe(true);
  await page.getByTestId('arrest-bar-adrenaline').click();
  await expect.poll(() => page.evaluate(() => (window.__simEngine.state.arrest.adrenaline || []).length)).toBe(1);
  await expect(page.getByTestId('arrest-bar-adrenaline')).toContainText('ago');
  await page.getByTestId('arrest-bar-rosc').click();
  await page.getByTestId('rosc-sheet').locator('[data-rhythm="Sinus Rhythm"]').click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.cprInProgress)).toBe(false);
  await expect(page.getByTestId('arrest-bar')).toHaveCount(0);
  await expect(page.getByTestId('condition-quick')).toBeVisible();
});

test('the obs window has one-tap quick values, and the rhythm picker groups the arrest rhythms', async ({ page }) => {
  await openController(page);
  await startQuickSim(page);
  await page.locator('div.hidden.md\\:grid > *:first-child').first().click();
  await page.getByTestId('vital-presets').getByRole('button', { name: 'Set to 140' }).click();
  await page.getByRole('button', { name: 'Set Heart rate', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.vitals.hr)).toBe(140);
  await page.getByRole('button', { name: 'Change Rhythm' }).first().click();
  const arrestGroup = page.locator('[data-rhythm-group="Cardiac arrest (pulseless)"]');
  await expect(arrestGroup).toBeVisible();
  await expect(arrestGroup).toContainText('Asystole');
  await expect(page.locator('[data-rhythm-group="Perfusing"]')).not.toContainText('Asystole');
});

// Review round 2, item 8: on a phone the obs, the clock and PAUSE scroll away with the page. A slim bar
// takes their place once they are off the screen, and only then (the first screen is unchanged).
test('phone 412x915: a slim bar keeps the rhythm, clock, obs and PAUSE in reach once the obs scroll away', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await useFakeFirebase(context);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  const bar = page.getByTestId('phone-sticky-bar');
  const blockPause = page.getByRole('button', { name: 'PAUSE', exact: true });
  // The page scrolls as one on a phone: the scrolling box is the one around the whole screen.
  const scrollPage = (where) => page.evaluate((to) => {
    let el = document.querySelector('[data-testid="controller-toolbar"]');
    while (el && !(el.scrollHeight > el.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    el.scrollTop = to === 'end' ? el.scrollHeight : 0;
  }, where);

  // At the top: no bar, the obs block and its PAUSE are on screen.
  await expect(blockPause).toBeInViewport();
  await expect(bar).toHaveCount(0);

  await scrollPage('end');
  await expect(bar).toBeVisible();
  await expect(bar).toBeInViewport();
  await expect(blockPause).not.toBeInViewport();
  const box = await bar.boundingBox();
  expect(box.y).toBe(0);
  expect(box.width).toBe(412);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeLessThanOrEqual(48);
  // Under the windows (z-50), over the page.
  expect(await bar.evaluate(el => Number(getComputedStyle(el).zIndex))).toBeLessThan(50);
  const rhythmLabel = await page.evaluate(() => window.RHYTHMS.labelFor(window.__simEngine.state.rhythm));
  await expect(page.getByTestId('phone-sticky-rhythm')).toHaveText(rhythmLabel);
  await expect(bar).toContainText(/\d\d:\d\d/);
  // Nothing attached yet: no numbers the team cannot see.
  await expect(page.getByTestId('phone-sticky-obs')).toHaveText('none on monitor');
  await page.evaluate(() => window.__simEngine.attachStandardMonitoring());
  const hr = await page.evaluate(() => Math.round(window.__simEngine.state.vitals.hr));
  await expect(page.getByTestId('phone-sticky-obs')).toContainText(/HR \d+.*BP \d+\/\d+.*SpO2 \d+/);
  expect(Math.abs(Number((await page.getByTestId('phone-sticky-obs').textContent()).match(/HR (\d+)/)[1]) - hr)).toBeLessThanOrEqual(3);

  // PAUSE in the bar pauses the run; START in it resumes. Its hit area is 44 px on a touch screen.
  const running = () => page.evaluate(() => window.__simEngine.state.isRunning);
  const barPause = bar.getByRole('button', { name: 'Pause the scenario' });
  await expect(barPause).toHaveText(/PAUSE/);
  const pb = await barPause.boundingBox();
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('[aria-label="Pause the scenario"]'), [pb.x + pb.width / 2, 1])).toBe(true);
  await barPause.click();
  await expect.poll(running).toBe(false);
  const barStart = bar.getByRole('button', { name: 'Start the scenario' });
  await expect(barStart).toHaveText(/START/);
  await barStart.click();
  await expect.poll(running).toBe(true);

  // A pulseless rhythm is red in the bar, as in the obs block.
  await page.evaluate(() => window.__simEngine.triggerArrest('VF'));
  await expect(page.getByTestId('phone-sticky-rhythm')).toHaveClass(/text-red-300/);

  // Back at the top the bar goes and the first screen is as before.
  await scrollPage('top');
  await expect(bar).toHaveCount(0);
  await expect(blockPause).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await context.close();
});

// The same review item: a phone on its side (under 500 px high) scrolls as one page too, instead of
// a 100 px window under the header, toolbar and status strip; the bar follows once the obs are gone.
test('phone on its side 915x412: the page scrolls as one and the slim bar appears', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await useFakeFirebase(context);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.evaluate(() => window.__simEngine.attachStandardMonitoring());
  await pressStart(page);
  const bar = page.getByTestId('phone-sticky-bar');
  await expect(bar).toHaveCount(0);
  // The obs column is not a small scrolling box of its own any more.
  expect(await page.getByTestId('obs-top').evaluate(el => getComputedStyle(el.parentElement).overflowY)).toBe('visible');
  await page.locator('button[aria-label^="Choose an arrest rhythm"]').scrollIntoViewIfNeeded();
  await expect(page.locator('button[aria-label^="Choose an arrest rhythm"]')).toBeInViewport();
  await expect(bar).toBeVisible();
  await expect(page.getByTestId('phone-sticky-obs')).toContainText(/HR \d+/);
  await bar.getByRole('button', { name: 'Pause the scenario' }).click();
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.isRunning)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await context.close();
});

// Review round 2, item 7: the small secondary controls have a 44 px hit area on a touch screen, with no
// change to the layout (a mouse keeps the compact shape, so the 1024x768 fold tests are unaffected).
test('touch screen 1024x768: Change Rhythm, the strip buttons and the Tools rows have 44 px hit areas, same layout', async ({ browser }) => {
  const sizes = {};
  for (const touch of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' });
    await useFakeFirebase(context);
    const page = await context.newPage();
    await openController(page);
    await startQuickSim(page, { folded: true });
    // How tall the area is that a tap reaches the control through (straight up and down from its middle).
    const hit = (loc) => loc.evaluate((b) => {
      const r = b.getBoundingClientRect(); const x = r.left + r.width / 2;
      const mine = (y) => { const e = document.elementFromPoint(x, y); return !!e && (e === b || b.contains(e)); };
      let up = 0, down = 0;
      while (up < 40 && mine(r.top - up - 1)) up++;
      while (down < 40 && mine(r.bottom + down)) down++;
      return { box: Math.round(r.height), reach: Math.round(r.height) + up + down };
    });
    const change = page.getByRole('button', { name: 'Change Rhythm', exact: true });
    const more = page.getByTestId('patient-status').getByRole('button', { name: 'More', exact: true });
    const picture = page.getByTestId('picture-on-monitor');
    const arrest = page.locator('button[aria-label^="Choose an arrest rhythm"]');
    sizes[touch] = { change: await hit(change), more: await hit(more), picture: await hit(picture), arrestBottom: Math.round((await arrest.boundingBox()).y + (await arrest.boundingBox()).height) };
    if (touch) {
      for (const k of ['change', 'more', 'picture']) expect(`${k} ${sizes[touch][k].reach >= 43}`).toBe(`${k} true`);
      await page.getByRole('button', { name: /^Tools/ }).click();
      const rows = page.locator('[role="menu"] [role="menuitem"]');
      const n = await rows.count();
      expect(n).toBeGreaterThan(2);
      for (let i = 0; i < n; i++) {
        const b = await rows.nth(i).boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.y + b.height).toBeLessThanOrEqual(768);
      }
    }
    await context.close();
  }
  // Nothing moved: the same boxes and the same place for ARREST with a mouse and with a finger.
  expect(sizes[true].arrestBottom).toBe(sizes[false].arrestBottom);
  for (const k of ['change', 'more', 'picture']) expect(sizes[true][k].box).toBe(sizes[false][k].box);
});
