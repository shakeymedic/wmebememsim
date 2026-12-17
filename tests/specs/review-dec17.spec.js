// Full review, 17 Dec 2026. What a screen that joined with only the session code can send is not
// trusted: a press from a defib or a room monitor is checked before it reaches the patient or the
// log, and a press made before the controller reloaded is not acted on a second time.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const sim = (page, fn, arg) => page.evaluate(fn, arg);
const pushEvent = (page, code, type, payload) => page.evaluate(([c, t, p]) =>
  window.db.ref(`sessions/${c}/deviceEvents`).push({ type: t, payload: p, ts: Date.now(), device: 'standalone-defib' }), [code, type, payload]);

test('a defib press with a mode or an energy the device cannot have is ignored or brought into range', async ({ page }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await page.waitForTimeout(3500);                       // the device-event listener is primed

  // A mode that is not one of the dial's positions: not stored, not logged
  await pushEvent(page, code, 'DEVICE_MODE', { mode: { not: 'a mode' } });
  await pushEvent(page, code, 'DEVICE_MODE', { mode: 'x'.repeat(5000) });
  await pushEvent(page, code, 'DEVICE_MODE', { mode: 'defib' });
  await expect.poll(() => sim(page, () => window.__simEngine.state.defib.mode)).toBe('defib');
  const modeLines = await sim(page, () => window.__simEngine.state.log.filter(l => /Defibrillator mode/.test(l.msg)).map(l => l.msg));
  expect(modeLines).toHaveLength(1);
  expect(modeLines[0]).toContain('DEFIB');

  // An energy far outside what any defibrillator has: brought to 360 J at most, 1 J at least
  await pushEvent(page, code, 'ENERGY_SELECT', { energy: 1e12 });
  await expect.poll(() => sim(page, () => window.__simEngine.state.defib.energy)).toBe(360);
  await pushEvent(page, code, 'SHOCK_DELIVERED', { energy: -50 });
  await expect.poll(() => sim(page, () => window.__simEngine.state.defib.shockCount)).toBe(1);
  expect(await sim(page, () => window.__simEngine.state.defib.totalEnergy)).toBe(1);

  // A payload that is not an object, and a pacer setting off the scale
  await pushEvent(page, code, 'CHECK_PULSE', 'not an object');
  await pushEvent(page, code, 'PACER_UPDATE', { rate: 1e9, output: 1e9 });
  await expect.poll(() => sim(page, () => window.__simEngine.state.remotePacerState.rate)).toBe(250);
  expect(await sim(page, () => window.__simEngine.state.remotePacerState.output)).toBe(250);
  expect(errors).toEqual([]);
});

test('a room-monitor action that is not a known intervention is ignored; a known one still works', async ({ page }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await page.waitForTimeout(300);
  const send = (payload, ts) => page.evaluate(([c, p, t]) => window.db.ref(`sessions/${c}/command`).set({ type: 'TRIGGER_ACTION', payload: p, ts: t }), [code, payload, ts]);
  const logSize = () => sim(page, () => window.__simEngine.state.log.length);
  const before = await logSize();
  await send('constructor', 1);
  await send({ an: 'object' }, 2);
  await send('<img src=x onerror=alert(1)>'.repeat(200), 3);
  await page.waitForTimeout(300);
  expect(await logSize()).toBe(before);
  // A real key, from a screen whose clock is behind the last press: still acted on
  await send('Oxygen', 0.5);
  await expect.poll(() => sim(page, () => window.__simEngine.state.activeInterventions.has('Oxygen'))).toBe(true);
  expect(errors).toEqual([]);
});

test('a monitor press made before the controller reloaded is not acted on again after the reload', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  // A second page keeps the session's data alive across the controller's reload, as the real database does
  const other = await context.newPage();
  await other.goto(`/index.html?mode=monitor&session=${code}`);
  await other.evaluate((c) => window.db.ref(`sessions/${c}/command`).set({ type: 'TOGGLE_NIBP_MODE', ts: Date.now() }), code);
  await expect.poll(() => sim(page, () => window.__simEngine.state.nibp.mode)).toBe('auto');

  await page.reload();
  await expect(page.getByText('Session Code', { exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  // The old press is still in the slot; it must not flip auto NIBP on the fresh controller
  expect(await other.evaluate((c) => window.__fakeRtdb.get(`sessions/${c}/command`).type, code)).toBe('TOGGLE_NIBP_MODE');
  expect(await sim(page, () => window.__simEngine.state.nibp.mode)).toBe('manual');
  // A new press after the reload is acted on
  await other.evaluate((c) => window.db.ref(`sessions/${c}/command`).set({ type: 'TOGGLE_NIBP_MODE', ts: Date.now() }), code);
  await expect.poll(() => sim(page, () => window.__simEngine.state.nibp.mode)).toBe('auto');
  expect(errors).toEqual([]);
});
