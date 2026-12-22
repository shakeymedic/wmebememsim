// Whole-simulator committee review, 22 December 2026: the faults it found that have a fix.
const { test } = require('@playwright/test');
const { useFakeFirebase, openController, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const scen = (page, id) => page.evaluate((sid) => {
  const s = window.ALL_SCENARIOS.find(x => x.id === sid);
  return s ? { stabilisers: s.stabilisers || [], recommended: s.recommendedActions || [], noDoseCap: s.noDoseCap || [] } : null;
}, id);

test('scenario treatment lists: the dangerous teaching points found by the review stay fixed', async ({ page }) => {
  await openController(page);
  // A swelling or obstructing upper airway: paralysing it is not the rewarded answer.
  for (const id of ['AM078', 'AM047', 'AM059', 'AM069']) {
    const s = await scen(page, id);
    expect(s.stabilisers, id).not.toContain('RSI');
    expect(s.recommended, id).not.toContain('RSI');
  }
  // The choking child in arrest has the foreign body looked for.
  expect((await scen(page, 'CA_P03')).recommended).toContain('Magills');
  // Phaeochromocytoma: no beta-blocker on the list. HHS: no fixed-rate insulin on the list.
  expect((await scen(page, 'AM045')).recommended).not.toContain('Labetalol');
  expect((await scen(page, 'AM014')).recommended).not.toContain('InsulinInfusion');
  // Long QT overdose: no ondansetron.
  expect((await scen(page, 'TX015')).recommended).not.toContain('Antiemetic');
  // The definitive treatment is what turns the patient round.
  expect((await scen(page, 'AM015')).stabilisers).toEqual(['Thrombolysis']);
  expect((await scen(page, 'TX012')).stabilisers).toEqual(['Cooling']);
  expect((await scen(page, 'AT009')).recommended[0]).toBe('Tourniquet');
  expect((await scen(page, 'OB009')).stabilisers).toContain('ObstetricManoeuvres');
  expect((await scen(page, 'AM024')).recommended.indexOf('Cardioversion')).toBeLessThan((await scen(page, 'AM024')).recommended.indexOf('Amiodarone'));
  // Ward hypoglycaemia: the 5-10 mg poisoning dose of glucagon is not credited.
  const map = await page.evaluate(() => JSON.stringify([window.SCENARIO_OBJECTIVE_ACTIONS.WD006, window.SCENARIO_OBJECTIVE_ACTIONS.WD009]));
  expect(map).not.toContain('GlucagonIV');
  expect(map).not.toContain('AdrenalinePush');
  // Every key named in the edited lists is a real intervention.
  const unknown = await page.evaluate(() => {
    const out = [];
    window.ALL_SCENARIOS.forEach(s => (s.recommendedActions || []).concat(s.stabilisers || []).forEach(k => { if (k !== 'Obs' && !window.INTERVENTIONS[k]) out.push(s.id + ':' + k); }));
    return out;
  });
  expect(unknown).toEqual([]);
});

test('an under-breathing patient left untreated slows further instead of becoming tachypnoeic', async ({ page }) => {
  await openController(page);
  const d = await page.evaluate(() => {
    const I = window.__pkInternals;
    return { slow: I.deteriorationDeltas('resp', { rr: 6, spO2: 90, bpSys: 110 }), fast: I.deteriorationDeltas('resp', { rr: 28, spO2: 90, bpSys: 110 }) };
  });
  expect(d.slow.rr).toBeLessThan(0);
  expect(d.slow.etco2).toBeGreaterThan(0);
  expect(d.fast.rr).toBeGreaterThan(0);
});

test('kit already on at the start is not counted as the team\'s treatment', async ({ page }) => {
  await openController(page);
  const f = await page.evaluate(() => {
    const M = window.__EngineModel;
    const cs = (kit) => ({ activeInterventions: new Set(['Oxygen', 'IV Access', 'FluidInfusion', 'Tourniquet']), interventionCounts: {}, scenario: { stabilisers: ['Tourniquet'], setupKit: kit } });
    return { kit: M.deteriorationTreatmentFactor('shock', cs(['Oxygen', 'IV Access', 'FluidInfusion', 'Tourniquet'])), team: M.deteriorationTreatmentFactor('shock', cs([])) };
  });
  expect(f.kit).toBe(1);
  expect(f.team).toBe(-0.6);
});

test('active cooling brings heat stroke below 39 degrees within half an hour, then slows', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const I = window.__pkInternals;
    const entry = I.buildDrugEntry('Cooling', window.INTERVENTIONS.Cooling, 0, 1, {});
    const base = { temp: 41.5 };
    let below39 = null;
    for (let t = 1; t <= 3600; t++) { window.__EngineModel.applyDriveTick(base, [entry], t); if (below39 === null && base.temp < 39) below39 = t; }
    return { below39, atHour: base.temp };
  });
  expect(r.below39).toBeGreaterThan(15 * 60);
  expect(r.below39).toBeLessThan(30 * 60);
  expect(r.atHour).toBeGreaterThan(37.5);
});

test('sugammadex does nothing to suxamethonium; atropine has no ceiling message in organophosphate poisoning', async ({ page }) => {
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.evaluate(() => { const E = window.__simEngine; E.dispatch({ type: 'LOAD_SCENARIO', payload: window.ALL_SCENARIOS.find(s => s.id === 'AM037') }); });
  await expect.poll(() => page.evaluate(() => (window.__simEngine.state.scenario || {}).id)).toBe('AM037');
  await page.evaluate(() => { const E = window.__simEngine; E.applyIntervention('IV Access'); E.applyIntervention('Sux'); });
  await expect.poll(() => page.evaluate(() => (window.__simEngine.state.activeDrugs || []).some(d => d.key === 'Sux' && d.paralytic))).toBe(true);
  await page.evaluate(() => window.__simEngine.applyIntervention('Sugammadex'));
  await expect.poll(() => page.evaluate(() => (window.__simEngine.state.log || []).some(l => /NO EFFECT on suxamethonium/.test(l.msg || l.message || '')))).toBe(true);
  expect(await page.evaluate(() => (window.__simEngine.state.activeDrugs || []).some(d => d.key === 'Sux' && d.reversed))).toBe(false);
  for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__simEngine.applyIntervention('Atropine')); await page.waitForTimeout(60); }
  await expect.poll(() => page.evaluate(() => (window.__simEngine.state.interventionCounts || {}).Atropine || 0)).toBe(8);
  expect(await page.evaluate(() => (window.__simEngine.state.log || []).some(l => /Atropine.*(maximum modelled dose|MAXIMUM MODELLED DOSE)/i.test(l.msg || l.message || '')))).toBe(false);
});
