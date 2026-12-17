// Quick wins from the 17 Dec 2026 plan: pop-up messages never take a tap meant for the controls
// under them, the controller keeps its screen awake, and a joined screen stores a short device
// name in the session instead of its full browser description.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, session, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('pop-up messages on the controller let taps through to the controls beneath', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  const toast = page.getByTestId('controller-toast');
  await expect(toast).toHaveCSS('pointer-events', 'none');
  await page.evaluate(() => window.__simEngine.applyIntervention('Oxygen'));
  await expect(toast).toHaveCSS('opacity', '1');
  await expect(toast).toHaveCSS('pointer-events', 'none');
  expect(errors).toEqual([]);
});

test('the controller asks the browser to keep the screen awake', async ({ page }) => {
  await page.addInitScript(() => {
    window.__wakeAsked = 0;
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wakeAsked++; return { released: false, release() { this.released = true; }, addEventListener() {} }; } } });
  });
  await openController(page);
  await startQuickSim(page);
  await expect.poll(() => page.evaluate(() => window.__wakeAsked)).toBeGreaterThan(0);
});

test('joined screens store a short device name, not the browser description', async ({ page, context }) => {
  const code = await openController(page);
  await startQuickSim(page);
  const monitor = await context.newPage();
  await monitor.goto(`/index.html?mode=monitor&session=${code}`);
  const defib = await context.newPage();
  await defib.goto(`/defib/index.html?session=${code}`);
  const vent = await context.newPage();
  await vent.goto(`/vent/index.html?session=${code}`);
  const names = ['iPad', 'iPhone', 'Android', 'Windows', 'Mac', 'Chromebook', 'Linux', 'Other'];
  await expect.poll(async () => Object.values(await session(page, code, '/presence') || {}).filter(p => p.ua !== undefined).length).toBeGreaterThanOrEqual(3);
  for (const p of Object.values(await session(page, code, '/presence'))) if (p.ua !== undefined) expect(names).toContain(p.ua);
});
