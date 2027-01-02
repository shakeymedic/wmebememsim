// Manual sims review, 2 Jan 2027: what a shock does when the facilitator decides the rhythm ("no change, I
// decide", shockResponse 'never'), the queued "next shock converts to" rhythm, and the log wording.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const E = (page, fn) => page.evaluate(fn);
const logText = (page) => page.evaluate(() => window.__simEngine.state.log.map(l => l.msg).join('\n'));
const S = (page) => page.evaluate(() => { const s = window.__simEngine.state; return { rhythm: s.rhythm, q: s.queuedRhythm || null }; });

async function open(page) {
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
}

test('a synchronised shock honours "next shock converts to" under "no change, I decide", and is neutral without it', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await E(page, () => { const e = window.__simEngine; e.setDefibSettings({ shockResponse: 'never' }); e.changeRhythm('SVT', 'test'); });
  await expect.poll(async () => (await S(page)).rhythm).toBe('SVT');
  // with nothing queued the rhythm stays, and the log does not judge the shock
  await E(page, () => window.__simEngine.deliverShock(100, 'test', { sync: true }));
  await page.waitForTimeout(300);
  expect((await S(page)).rhythm).toBe('SVT');
  let log = await logText(page);
  expect(log).toContain('the facilitator decides the rhythm');
  expect(log).not.toMatch(/unsuccessful|escalate/i);
  // a conscious patient, no sedation: flagged on the synchronised path too
  expect(log).toContain('Shock delivered to a conscious patient');
  // with a rhythm queued, the next synchronised shock converts to it and the queue empties
  await E(page, () => window.__simEngine.setQueuedRhythm('Sinus Rhythm'));
  await expect.poll(async () => (await S(page)).q).toBe('Sinus Rhythm');
  await E(page, () => window.__simEngine.deliverShock(100, 'test', { sync: true }));
  await expect.poll(async () => (await S(page)).rhythm).toBe('Sinus Rhythm');
  expect((await S(page)).q).toBe(null);
  expect(errors).toEqual([]);
});

test('a queued rhythm is cleared by a hand rhythm change, an arrest or ROSC, so it cannot fire later', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await E(page, () => { const e = window.__simEngine; e.setDefibSettings({ shockResponse: 'never' }); e.changeRhythm('SVT', 'test'); });
  await expect.poll(async () => (await S(page)).rhythm).toBe('SVT');
  // hand change
  await E(page, () => window.__simEngine.setQueuedRhythm('Sinus Rhythm'));
  await expect.poll(async () => (await S(page)).q).toBe('Sinus Rhythm');
  await E(page, () => window.__simEngine.changeRhythm('AF', 'manual selection'));
  await expect.poll(async () => (await S(page)).q).toBe(null);
  // arrest
  await E(page, () => window.__simEngine.setQueuedRhythm('Sinus Rhythm'));
  await expect.poll(async () => (await S(page)).q).toBe('Sinus Rhythm');
  await E(page, () => window.__simEngine.triggerArrest('VF'));
  await expect.poll(async () => (await S(page)).q).toBe(null);
  // a shock now changes nothing: no unplanned ROSC from the old queue
  await E(page, () => window.__simEngine.deliverShock(200, 'test'));
  await page.waitForTimeout(300);
  expect((await S(page)).rhythm).toBe('VF');
  // ROSC
  await E(page, () => window.__simEngine.setQueuedRhythm('Asystole'));
  await expect.poll(async () => (await S(page)).q).toBe('Asystole');
  await E(page, () => window.__simEngine.triggerROSC('Sinus Rhythm'));
  await expect.poll(async () => (await S(page)).q).toBe(null);
  expect(await logText(page)).toContain('cleared: the rhythm was changed');
  expect(errors).toEqual([]);
});

test('while the facilitator decides the rhythm, the log does not judge shocks or promise a better next shock', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await E(page, () => { const e = window.__simEngine; e.setDefibSettings({ shockResponse: 'never' }); e.triggerArrest('VF'); });
  await expect.poll(async () => (await S(page)).rhythm).toBe('VF');
  await E(page, () => window.__simEngine.deliverShock(200, 'test'));
  await E(page, () => window.__simEngine.applyIntervention('AdrenalineIV'));
  // the drug acts at its onset on the sim clock
  await E(page, () => window.__simEngine.dispatch({ type: 'FAST_FORWARD', payload: 120 }));
  await page.waitForTimeout(2500);
  const log = await logText(page);
  expect(log).toContain('Rhythm unchanged after the shock (the facilitator decides the rhythm)');
  expect(log).not.toMatch(/NEXT shock is successful|unsuccessful|escalating energy/i);
  // with the realistic model the drug line is still there
  await E(page, () => window.__simEngine.setDefibSettings({ shockResponse: 'model' }));
  await expect.poll(() => E(page, () => window.__simEngine.state.defibSettings.shockResponse)).toBe('model');
  await E(page, () => window.__simEngine.applyIntervention('AdrenalineIV'));
  await E(page, () => window.__simEngine.dispatch({ type: 'FAST_FORWARD', payload: 120 }));
  await expect.poll(() => logText(page), { timeout: 10000 }).toMatch(/NEXT shock is successful/);
  expect(errors).toEqual([]);
});

// Also from the manual sims review: the two-bolus anaphylaxis rule counts boluses from the start of the event.
test('an adrenaline bolus given before an anaphylaxis event does not count towards ending it', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(res => setTimeout(res, ms));
    window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.VentSim.buildScenario({ scenario: 'an-quick', device: 'a350' }) });
    await wait(300);
    window.__simEngine.start(); await wait(300);
    const has = () => (window.__simEngine.state.vent.probs || []).includes('anaph');
    window.__simEngine.applyIntervention('AdrenalineIVSmall'); await wait(400);      // for something else, earlier
    window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: ['anaph'] } }); await wait(500);
    const start = has();
    window.__simEngine.applyIntervention('AdrenalineIVSmall'); await wait(400);
    const one = has();
    window.__simEngine.applyIntervention('AdrenalineIVSmall'); await wait(400);
    return { start, one, two: has() };
  });
  expect(r).toMatchObject({ start: true, one: true, two: false });
});
