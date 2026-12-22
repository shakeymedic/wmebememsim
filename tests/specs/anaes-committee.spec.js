// Faults found by the committee review of the anaesthetic simulator (22 Dec 2026), each held here by a test.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, pressStart, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

async function start(page, id, device) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator(`[data-vent-device="${device}"]`).click();
  await page.locator(`[data-vent-scenario="${id}"]`).click();
  // the chosen scenario shows its whole brief
  await expect(page.getByTestId('an-brief-full')).toBeVisible();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/lung/run')).toBeGreaterThan(0);
  return code;
}
async function machine(context, code, device) {
  const dev = await context.newPage();
  const errors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(new RegExp(`/vent/${device}\\.html\\?session=${code}$`), { timeout: 10000 });
  await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
  return { dev, errors };
}
const S = (page, fn) => page.evaluate(fn);

test('resetting the lungs or changing the profile keeps the case under way, and taking the tube out again goes back to the mask', async ({ page }) => {
  const code = await start(page, 'an-cico', 'flow');
  await pressStart(page);
  await expect.poll(() => live(page, code, '/vent/airway')).toBe('mask');
  await S(page, () => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { lung: null } }));
  await expect.poll(() => S(page, () => window.__simEngine.state.vent.lung.run)).toBe(2);
  await S(page, () => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { profile: 'ards' } }));
  await expect.poll(() => S(page, () => window.__simEngine.state.vent.lung.run)).toBe(2);
  // front-of-neck access hands the airway to the tube; taking it out again puts the circuit back on the mask
  await S(page, () => window.__simEngine.applyIntervention('FONA'));
  await expect.poll(() => S(page, () => window.__simEngine.state.vent.airway)).toBe(null);
  await S(page, () => window.__simEngine.applyIntervention('FONA'));
  await expect.poll(() => S(page, () => window.__simEngine.state.vent.airway)).toBe('mask');
});

test("the scenario's own problem waits until the case has been prepared, so the candidate sees it begin", async ({ page, context }) => {
  const code = await start(page, 'an-aware', 'a350');
  const { dev, errors } = await machine(context, code, 'a350');
  // the vaporiser is empty from the start of the scenario, yet the patient was handed over with agent on board
  const et = await dev.evaluate(() => window.__vent.G.etAgent !== undefined ? window.__vent.G.etAgent : window.__vent.ventStateNow().mon.etag);
  expect(et).toBeGreaterThan(0.8);
  // ...and it is in force now
  expect(await dev.evaluate(() => window.__vent.LIVE.config.probs)).toContain('vapempty');
  expect(errors).toEqual([]);
});

test('the start tidal volume follows the ideal body weight, about 7 ml/kg', async ({ page, context }) => {
  const code = await start(page, 'an-wake', 'a350');
  const { dev } = await machine(context, code, 'a350');
  const r = await dev.evaluate(() => ({ vt: window.__vent.V.set.vt, ibw: calcIBW() }));
  expect(r.ibw).toBeGreaterThan(30);
  expect(Math.abs(r.vt / r.ibw - 7)).toBeLessThan(0.6);
});

test('machine 2 starts on a pressure that gives about 7 ml/kg of ideal body weight', async ({ page, context }) => {
  const code = await start(page, 'an-wake', 'flow');
  const { dev } = await machine(context, code, 'flow');
  const r = await dev.evaluate(() => ({ vte: window.__vent.ventStateNow().mon.vte, pcab: window.__vent.V.set.pcab, ibw: calcIBW() }));
  expect(r.vte / r.ibw).toBeGreaterThan(5.5);
  expect(r.vte / r.ibw).toBeLessThan(8.5);
});

test('the debrief counts the anaesthetic events, and does not mark the candidate on a machine check they were never asked to do', async ({ page }) => {
  await openController(page);
  const fb = await page.evaluate(() => {
    const VS = window.VentSim, VP = window.VENT_PROFILES;
    const sc = VS.buildScenario({ scenario: 'an-embol', device: 'flow' });
    const name = id => VP.ANAES_LABEL[id];
    const log = [
      { timeSeconds: 30, msg: 'Anaesthetic event started: ' + name('brady') + ' (facilitator)' },
      { timeSeconds: 90, msg: 'Anaesthetic event ended by treatment: ' + name('brady') + '.' },
      { timeSeconds: 100, msg: 'Anaesthetic event started: ' + name('mh') + ' (facilitator)' },
      { timeSeconds: 200, msg: 'Anaesthetic events: all ended (facilitator)' },
      { timeSeconds: 300, msg: 'Ventilator: Therapy started (VC-CMV) (candidate)' }
    ];
    return VS.assess({ scenario: sc, log: log, ventSamples: [], history: [{ time: 10, spo2: 97, etco2: 4.8 }, { time: 250, spo2: 97, etco2: 4.8 }] });
  });
  const texts = fb.problems.map(p => p.text).join(' | ');
  expect(texts).toMatch(/ended by treatment/);
  expect(fb.problems.filter(p => /not fixed by the end/.test(p.text)).length).toBe(0);
  const improve = fb.improve.join(' | ');
  expect(improve).not.toMatch(/were not both passed/);
  expect(improve).not.toMatch(/alarm limits were never adjusted/);
  expect(fb.good.concat(fb.improve).join(' | ')).toMatch(/SpO2 (in the target|at or above)/);
});

test('after a finger has turned the knob, the next tap presses it', async ({ page }) => {
  await page.goto('/vent/flow.html');
  await page.waitForFunction(() => !!document.getElementById('knob'));
  const r = await page.evaluate(() => {
    const k = document.getElementById('knob'), b = k.getBoundingClientRect();
    const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    let presses = 0; const real = window.pressKnob; window.pressKnob = function () { presses++; };
    const ev = (type, x, y, pt) => k.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: pt, clientX: x, clientY: y }));
    k.setPointerCapture = () => {};
    const dragRound = pt => { ev('pointerdown', cx + 30, cy, pt); for (let a = 0; a <= 90; a += 10) ev('pointermove', cx + 30 * Math.cos(a * Math.PI / 180), cy + 30 * Math.sin(a * Math.PI / 180), pt); ev('pointerup', cx, cy + 30, pt); };
    dragRound('touch'); k.click(); const touch = presses;
    // a mouse drag is followed by the browser's own click, which is swallowed; the click after that counts
    dragRound('mouse'); k.click(); const swallowed = presses - touch; k.click(); const after = presses - touch;
    window.pressKnob = real;
    return { touch, swallowed, after, patched: typeof real === 'function' };
  });
  expect(r).toEqual({ touch: 1, swallowed: 0, after: 1, patched: true });
});

test('Quick Sim: Education or Assessment can be chosen, and the patient is an adult', async ({ page }) => {
  await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await expect(page.getByTestId('an-quick-form')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Assessment/ })).toBeVisible();
  // a child's age and weight are not taken (the lungs and start settings do not scale to a child yet)
  const r = await page.evaluate(() => {
    const B = p => window.VentSim.buildScenario({ scenario: 'an-quick', device: 'flow', patient: p });
    const child = B({ age: 4, weight: 16 }), plain = B({}), adult = B({ age: 30, weight: 90 });
    return { same: JSON.stringify(child.ventSim.lung) === JSON.stringify(plain.ventSim.lung), childWt: child.ventSim.lung.wt, adultWt: adult.ventSim.lung.wt };
  });
  expect(r.childWt).toBeUndefined();
  expect(r.adultWt).toBe(90);
  expect(r.same).toBe(true);
});
