// The rest of the 23 Dec 2026 committee review of the anaesthetic machines (Jake, 23 Dec: "Do 1 to 8 please"):
// one event list with running times, the malignant hyperthermia scenario through its event, front-of-neck timing,
// two new scenarios, a PEEP alarm for a kinked limb on the first machine, a second press to switch off.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, pressStart, expandSection, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

async function start(page, id, device) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator(`[data-vent-device="${device}"]`).click();
  await page.locator(`[data-vent-scenario="${id}"]`).click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/lung/run')).toBeGreaterThan(0);
  return code;
}

test('scenario data: every recommended intervention exists, the new scenarios are there, CICO is timed', async ({ page }) => {
  await openController(page);
  const d = await page.evaluate(() => {
    const S = window.VentSim.SCENARIOS, I = window.INTERVENTIONS, get = id => S.find(s => s.id === id) || {};
    const missing = [];
    S.forEach(s => (s.recommended || []).concat(s.stabilisers || []).forEach(k => { if (!I[k]) missing.push(s.id + ':' + k); }));
    const mk = (log) => window.VentSim.assess({ scenario: { ventSim: Object.assign({}, get('an-cico'), { device: 'a350' }) }, log, ventSamples: [], history: [] });
    const flat = (a) => JSON.stringify(a);
    return { missing, asp: get('an-asp'), ptx: get('an-ptx'), mh: get('an-mh'), fb: get('an-fb').description,
      quick: flat(mk([{ timeSeconds: 60, msg: "CAN'T INTUBATE, CAN'T OXYGENATE declared. Call for help — proceed to front-of-neck access." }, { timeSeconds: 150, msg: 'Emergency FONA performed. Airway secured.' }])),
      slow: flat(mk([{ timeSeconds: 400, msg: 'Emergency FONA performed. Airway secured.' }])),
      never: flat(mk([])) };
  });
  expect(d.missing).toEqual([]);
  expect(d.asp.devices).toEqual(['a350', 'flow', 'aisys', 'primus', 'prima']);
  expect(d.asp.lung).toMatchObject({ run: 1 });
  expect(d.ptx.problems).toContain('ptx');
  expect(d.mh.startProblems).toEqual(['mh']);
  expect(d.mh.lung.m).toBeUndefined();
  expect(d.fb).toMatch(/release the gag/);
  expect(d.fb).not.toMatch(/It will not pass/);
  expect(d.quick).toMatch(/Front-of-neck access at 02:30|Front-of-neck access at 2:30/);
  expect(d.quick).toMatch(/declared at/);
  expect(d.slow).toMatch(/Front-of-neck access came at/);
  expect(d.never).toMatch(/Front-of-neck access was never performed/);
});

test('one event list on the controller: running time on each event, the lung problems in it, dantrolene ends malignant hyperthermia', async ({ page }) => {
  const errors = trackErrors(page);
  const code = await start(page, 'an-mh', 'a350');
  if (await page.getByRole('button', { name: 'START', exact: true }).count()) await pressStart(page);
  await expandSection(page, 'vent');
  await expect(page.getByTestId('mc-events')).toHaveCount(1);
  await expect(page.getByTestId('vent-problems')).toHaveCount(0);
  const ev = page.getByTestId('mc-events');
  await expect(ev).toContainText('Lungs and patient');
  await expect(ev.locator('[data-event="ptx"]')).toBeVisible();
  // the scenario's own event is running, with its time
  await expect(ev.locator('[data-event="mh"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(ev.locator('[data-elapsed="mh"]')).toHaveText(/^running \d+:\d\d$/);
  const first = await ev.locator('[data-elapsed="mh"]').textContent();
  await expect.poll(() => ev.locator('[data-elapsed="mh"]').textContent(), { timeout: 8000 }).not.toBe(first);
  for (const b of await ev.getByRole('button').all()) { const box = await b.boundingBox(); expect(box.height).toBeGreaterThanOrEqual(43.5); }
  // a second event, and its time starts from nought
  await ev.locator('[data-event="ptx"]').click();
  await expect(ev.locator('[data-elapsed="ptx"]')).toHaveText(/^running 0:0\d$/);
  await ev.locator('[data-event="ptx"]').click();
  await expect(ev.locator('[data-elapsed="ptx"]')).toHaveCount(0);
  await page.evaluate(() => window.__simEngine.applyIntervention('Dantrolene'));
  await expect(ev.locator('[data-event="mh"]')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => live(page, code, '/vent/probs')).toBeFalsy();
  expect(errors).toEqual([]);
});

test('first machine: a kinked limb raises PEEP high, and switching off a machine in use takes a second press', async ({ page, context }) => {
  const errors = trackErrors(page);
  const code = await start(page, 'an-paw', 'a350');
  const dev = await context.newPage();
  const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(/\/vent\/a350\.html/, { timeout: 10000 });
  await expect.poll(() => dev.evaluate(() => !!window.__vent && window.__vent.ventStateNow().state), { timeout: 20000 }).toBe('ventilating');
  await dev.evaluate(() => window.__vent.ff(30));
  expect(await dev.evaluate(() => window.__vent.alarmIds().includes('highpeep'))).toBe(false);
  await expandSection(page, 'vent');
  const panel = page.getByTestId('vent-remote');
  await panel.getByTestId('mc-events').locator('[data-event="kink"]').click();
  await expect.poll(() => dev.evaluate(() => { window.__vent.ff(10); return window.__vent.alarmIds().includes('highpeep'); }), { timeout: 20000 }).toBe(true);
  await panel.getByTestId('mc-events').locator('[data-event="kink"]').click();
  await expect.poll(() => dev.evaluate(() => { window.__vent.ff(10); return window.__vent.alarmIds().includes('highpeep'); }), { timeout: 20000 }).toBe(false);
  // switch off: the first press only asks
  const power = panel.getByTestId('mc-power');
  await expect(power).toHaveText('Switch off');
  await power.click();
  await expect(power).toHaveText('Press again to switch off');
  expect(await dev.evaluate(() => window.__vent.V.power)).toBe(true);
  await power.click();
  await expect.poll(() => dev.evaluate(() => window.__vent.V.power), { timeout: 10000 }).toBe(false);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});
