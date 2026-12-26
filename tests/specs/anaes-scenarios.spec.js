// The eight anaesthetic emergencies added on 21 Dec 2026 (laryngospasm, local anaesthetic toxicity, massive blood
// loss, can't intubate can't oxygenate, embolus, high spinal, light anaesthesia, not waking): each starts with the
// case already under way on the anaesthetic machine, with its own event in, and the right treatment ends it.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, pressStart, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const NEW = {
  'an-laryngo': { run: 2, probs: 'laryngo' }, 'an-last': { run: 1, probs: '' }, 'an-bleed': { run: 1, probs: '' },
  'an-cico': { run: 2, probs: 'cico' }, 'an-embol': { run: 1, probs: 'embol' }, 'an-highblock': { run: 2, probs: '' },
  'an-aware': { run: 1, probs: 'aware,vapempty' }, 'an-wake': { run: 1, probs: '' }, 'an-fb': { run: 1, probs: 'block' }
};

async function start(page, id, device) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator(`[data-vent-device="${device}"]`).click();
  await page.locator(`[data-vent-scenario="${id}"]`).click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/lung/run')).toBe(NEW[id].run);
  return code;
}
async function start0(page, id, device, cold) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator(`[data-vent-device="${device}"]`).click();
  await page.locator(`[data-vent-scenario="${id}"]`).click();
  if (cold) await page.getByTestId('an-start-cold').click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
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

test('all eight are offered on both anaesthetic machines and not on the ICU ventilator', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => ['flow', 'a350', 'c6'].map(d => window.VentSim.forDevice(d).map(s => s.id)));
  for (const id of Object.keys(NEW)) { expect(r[0]).toContain(id); expect(r[1]).toContain(id); expect(r[2]).not.toContain(id); }
  // every intervention a scenario lists exists, and so does every problem
  const bad = await page.evaluate((ids) => {
    const VS = window.VentSim, VP = window.VENT_PROFILES, out = [];
    ids.forEach(id => {
      const sc = VS.buildScenario({ scenario: id, device: 'flow' });
      const raw = VS.SCENARIOS.filter(s => s.id === id)[0];
      (raw.recommended || []).concat(raw.stabilisers || []).forEach(k => { if (!window.INTERVENTIONS[k]) out.push(id + ':' + k); });
      raw.problems.concat(raw.startProblems || []).forEach(p => { if (!VP.PROBLEMS.some(x => x.id === p)) out.push(id + ':' + p); });
      if (!/^Anaesthetic emergency: /.test(sc.title)) out.push(id + ':title');
    });
    return out;
  }, Object.keys(NEW));
  expect(bad).toEqual([]);
  // a closed airway: the patient's own breaths move almost nothing, and the oxygen saturation heads down whatever the oxygen
  const shut = await page.evaluate(() => {
    const VP = window.VENT_PROFILES, VE = window.VENT_ENGINE;
    const lung = (probs) => VP.lungFor({ profile: 'normal', breathing: true, lung: {}, probs: probs });
    return { open: lung('').vtBase, laryngo: lung('laryngo').vtBase, cico: lung('cico').vtBase, hasEngine: !!VE };
  });
  expect(shut.open).toBeGreaterThan(0.3);
  expect(shut.laryngo).toBeLessThanOrEqual(0.03);
  expect(shut.cico).toBeLessThanOrEqual(0.03);
});

for (const device of ['flow', 'aisys', 'a350', 'primus', 'prima']) {
  test(`machine ${device}: an intubated emergency starts ventilating with sevoflurane and its event in`, async ({ page, context }) => {
    test.setTimeout(120000);
    const errors = trackErrors(page);
    const code = await start(page, 'an-embol', device);
    await expect.poll(() => live(page, code, '/vent/probs')).toBe('embol');
    const { dev, errors: devErrors } = await machine(context, code, device);
    const m = await dev.evaluate(() => { const v = window.__vent; return { mode: v.V.mode, pre: v.V.pre, mac: v.xMAC(), o2: v.V.set.o2 }; });
    expect(m.pre).toBe(true);
    expect(m.mode).not.toBe('MAN');
    expect(m.mac).toBeGreaterThan(0.8);
    expect(devErrors).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`machine ${device}: a patient with no tube starts on manual ventilation with 100% oxygen and no vapour`, async ({ page, context }) => {
    test.setTimeout(120000);
    const errors = trackErrors(page);
    const code = await start(page, 'an-cico', device);
    await expect.poll(() => live(page, code, '/vent/probs')).toBe('cico');
    expect(String(await live(page, code, '/vent/airway'))).toMatch(/^mask/);
    const { dev, errors: devErrors } = await machine(context, code, device);
    const m = await dev.evaluate(() => { const v = window.__vent; return { mode: v.V.mode, pre: v.V.pre, vap: v.V.vap, o2: v.V.set.o2, fgf: v.V.set.fgf, tests: v.V.tests }; });
    expect(m).toEqual({ mode: 'MAN', pre: true, vap: 0, o2: 100, fgf: 8, tests: { sys: 'ok', leak: 'ok' } });
    await dev.reload();
    await expect.poll(() => dev.evaluate(() => window.__vent && window.__vent.ventStateNow().state), { timeout: 30000 }).toBe('ventilating');
    expect(await dev.evaluate(() => window.__vent.V.mode)).toBe('MAN');
    expect(devErrors).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("can't oxygenate: a relaxant does not end it, front-of-neck access does; a relaxant ends laryngospasm", async ({ page }) => {
  test.setTimeout(90000);
  let code = await start(page, 'an-cico', 'flow');
  await pressStart(page);
  await expect.poll(() => live(page, code, '/vent/probs')).toBe('cico');
  await page.evaluate(() => window.__simEngine.applyIntervention('Roc'));
  await page.waitForTimeout(500);
  expect(await live(page, code, '/vent/probs')).toBe('cico');
  await page.evaluate(() => window.__simEngine.applyIntervention('FONA'));
  await expect.poll(async () => (await live(page, code, '/vent/probs')) || '').toBe('');
  await expect.poll(() => live(page, code, '/vent/airway')).toMatch(/^tube/);
  const log = await page.evaluate(() => window.__simEngine.state.log.map(l => l.msg));
  expect(log.some(m => /Anaesthetic event ended by treatment: Airway obstructed/.test(m))).toBe(true);
});

test('laryngospasm ends with rocuronium; the scenario feedback does not say the machine was never started', async ({ page }) => {
  test.setTimeout(90000);
  const code = await start(page, 'an-laryngo', 'flow');
  await pressStart(page);
  await expect.poll(() => live(page, code, '/vent/probs')).toBe('laryngo');
  await page.evaluate(() => window.__simEngine.applyIntervention('Roc'));
  await expect.poll(async () => (await live(page, code, '/vent/probs')) || '').toBe('');
  const fb = await page.evaluate(() => JSON.stringify(window.VentSim.assess(window.__simEngine.state)));
  expect(fb).not.toMatch(/never started/);
});

test('the older emergencies start with the case running too, or switched off if the facilitator asks; never on the ICU ventilator', async ({ page }) => {
  let code = await start0(page, 'an-mh', 'flow', false);
  await expect.poll(() => live(page, code, '/vent/lung')).toEqual({ run: 1 });
  expect(await live(page, code, '/vent/probs')).toBe('mh');
  const r = await page.evaluate(() => {
    const VS = window.VentSim, ids = ['an-arrest', 'an-hypoxia', 'an-paw', 'an-bronch', 'an-anaph', 'an-hypo', 'an-mh', 'an-equip', 'an-oeso', 'an-disc'];
    return ids.map(id => [VS.buildScenario({ scenario: id, device: 'a350' }).ventSim.lung.run, VS.buildScenario({ scenario: id, device: 'a350', cold: true }).ventSim.lung.run,
      VS.buildScenario({ scenario: id, device: 'c6' }).ventSim.lung.run]);
  });
  for (const x of r) expect(x).toEqual([1, undefined, undefined]);
  // a patient on the face mask always starts under way
  expect(await page.evaluate(() => window.VentSim.buildScenario({ scenario: 'an-cico', device: 'flow', cold: true }).ventSim.lung.run)).toBe(2);
});

test('Switched off: the machine waits for the candidate, and the choice is not offered for a face-mask scenario', async ({ page, context }) => {
  const code = await start0(page, 'an-arrest', 'flow', true);
  await expect.poll(() => live(page, code, '/vent/model')).toBe('flow');
  expect(await live(page, code, '/vent/lung/run')).toBeFalsy();
  const dev = await context.newPage();
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect.poll(() => dev.evaluate(() => !!window.__vent && window.__vent.V.power === false && window.__vent.V.pre === false), { timeout: 20000 }).toBe(true);
  const page2 = await context.newPage();
  await openController(page2);
  await page2.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page2.getByTestId('an-kind-scenario').click();
  await page2.locator('[data-vent-device="flow"]').click();
  await page2.locator('[data-vent-scenario="an-cico"]').click();
  await expect(page2.getByTestId('an-start-cold')).toHaveCount(0);
  await page2.locator('[data-vent-scenario="an-paw"]').click();
  await expect(page2.getByTestId('an-start-running')).toHaveAttribute('aria-pressed', 'true');
});
