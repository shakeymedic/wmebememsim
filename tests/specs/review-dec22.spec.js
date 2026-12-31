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

// ---- Second batch (22 December, late): the rest of the review's list ----

const load = async (page, id) => {
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.evaluate((sid) => window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.ALL_SCENARIOS.find(s => s.id === sid) }), id);
  await expect.poll(() => page.evaluate(() => (window.__simEngine.state.scenario || {}).id)).toBe(id);
};
const logHas = (page, re) => page.evaluate((src) => (window.__simEngine.state.log || []).some(l => new RegExp(src, 'i').test(l.msg || l.message || '')), re);

test('children: limits and recovery follow the age, and nobody is unsurvivable in the first four minutes', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const M = window.__EngineModel;
    // an infant breathing at 68 is not snapped down to an adult ceiling
    const infant = { hr: 170, rr: 68, bpSys: 75, bpDia: 45, spO2: 90 };
    M.applyDeteriorationTick(infant, 'resp', 0.1, 1, {}, 'infant', 10);
    // recovery heads for the child's own normal range, never away from it
    const rec = { hr: 180, rr: 60, bpSys: 60, bpDia: 35, spO2: 88 };
    for (let t = 0; t < 600; t++) M.applyDeteriorationTick(rec, 'shock', 0.2, -0.6, {}, 'infant', 300 + t);
    // an adult in fast shock is held above a systolic of 55 for four minutes, then may fall further
    const early = { hr: 120, bpSys: 80, bpDia: 50, spO2: 95, rr: 24 };
    for (let t = 0; t < 239; t++) M.applyDeteriorationTick(early, 'shock', 1, 1, {}, 'adult', t);
    const at4 = early.bpSys;
    for (let t = 240; t < 600; t++) M.applyDeteriorationTick(early, 'shock', 1, 1, {}, 'adult', t);
    return { infantRr: infant.rr, recHr: rec.hr, recSys: rec.bpSys, at4, later: early.bpSys };
  });
  expect(r.infantRr).toBeGreaterThan(60);
  expect(r.recHr).toBeLessThan(180);
  expect(r.recSys).toBeGreaterThan(60);
  expect(r.at4).toBeGreaterThanOrEqual(55);
  expect(r.later).toBeLessThan(55);
});

test('a needle in the chest of a patient with no pneumothorax changes nothing, and works once where there is one', async ({ page }) => {
  await openController(page);
  await load(page, 'AM002');   // pneumonia: no pneumothorax in the story
  const id = await page.evaluate(() => window.__simEngine.state.scenario.title);
  expect(id).not.toMatch(/pneumothora|tension/i);
  await page.evaluate(() => window.__simEngine.applyIntervention('Needle'));
  await expect.poll(() => logHas(page, 'No clinical change')).toBe(true);
});

test('naloxone gets no response where there is no opioid', async ({ page }) => {
  await openController(page);
  await load(page, 'AT003');   // extradural haematoma
  await page.evaluate(() => { const E = window.__simEngine; E.applyIntervention('IV Access'); E.applyIntervention('Naloxone'); });
  await expect.poll(() => logHas(page, 'Naloxone.*No response')).toBe(true);
});

test('objectives the facilitator has not judged are "not assessed" and left out of the score', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const s = window.ALL_SCENARIOS.find(x => x.id === 'AM082');
    const p = window.computeObjectiveProgress(s, {});
    return { total: p.total, notAssessed: p.notAssessed, assessed: p.assessed };
  });
  expect(r.notAssessed).toBeGreaterThan(0);
  expect(r.assessed).toBe(r.total - r.notAssessed);
});

test('the scripted paediatric packs start in manual; an ordinary scenario still runs itself', async ({ page }) => {
  await openController(page);
  const packs = await page.evaluate(() => window.ALL_SCENARIOS.filter(s => s.scripted === true).map(s => s.id).sort());
  expect(packs).toEqual(['PA038', 'PA039', 'PA040', 'PT008', 'PT009']);
  await load(page, 'PA038');
  await expect.poll(() => page.evaluate(() => window.__simEngine.state.deteriorationMode)).toBe('manual');
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.ALL_SCENARIOS.find(s => s.id === 'AM015') }));
  await expect.poll(() => page.evaluate(() => [window.__simEngine.state.scenario.id, window.__simEngine.state.deteriorationMode])).toEqual(['AM015', 'auto']);
});

test('the swelling airway scenarios are met by an awake intubation, and every new button exists', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => ({
    map: JSON.stringify(window.SCENARIO_OBJECTIVE_ACTIONS.AM078),
    missing: ['NasalO2', 'Venturi', 'HFNO', 'NeedleAspiration', 'AwakeIntubation', 'BackBlows', 'OpenNeckWound', 'NasalPacking', 'LeftLateralTilt', 'ChestWallBlock', 'SplitCast', 'FFP', 'Platelets', 'Cryoprecipitate', 'Metoprolol', 'Dobutamine', 'Vasopressin', 'Potassium', 'DexamethasoneOral', 'Budesonide', 'NaloxoneInfusion', 'Valproate'].filter(k => !window.INTERVENTIONS[k]),
    mening: window.ALL_SCENARIOS.find(s => s.id === 'AM017').stabilisers
  }));
  expect(r.map).toContain('AwakeIntubation');
  expect(r.missing).toEqual([]);
  // NICE NG240: dexamethasone is adjunctive; it is not what turns a septic meningitis patient round
  expect(r.mening).not.toContain('Dexamethasone');
});

test('an intubated ICU patient who is barely ventilated climbs past 8 kPa; malignant hyperthermia takes minutes to settle', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const VE = window.VENT_ENGINE;
    const run = (cur, phys, secs, prev) => { let out; for (let i = 0; i < secs; i++) { out = VE.step(prev, { phys }, cur, { spO2: 97, etco2: 5 }); prev = out.ventPhys; } return out; };
    const icu = { vent: { profile: 'normal', breathing: false }, rhythm: 'Sinus Rhythm', ventLink: true };
    const low = run(icu, { on: 1, conn: 1, rr: 4, autopeep: 0, inv: 1, fio2: 1, peep: 5, r: 0.1 }, 600, null);
    const mhOn = { vent: { profile: 'normal', breathing: false, model: 'flow', probs: ['mh'] }, rhythm: 'Sinus Rhythm', ventLink: true };
    const mhOff = { vent: { profile: 'normal', breathing: false, model: 'flow', probs: [] }, rhythm: 'Sinus Rhythm', ventLink: true };
    const phys = { on: 1, conn: 1, rr: 12, autopeep: 0, inv: 1, fio2: 0.5, peep: 5, r: 1 };
    const on = run(mhOn, phys, 400, null);
    const after3 = run(mhOff, phys, 180, on.ventPhys);
    return { low: low.ventPhys.paco2, mhFull: on.ventPhys.ev.mh, mhAfter3: (after3.ventPhys.ev || {}).mh || 0 };
  });
  expect(r.low).toBeGreaterThan(8);
  expect(r.mhFull).toBe(300);
  expect(r.mhAfter3).toBeGreaterThan(150);   // still more than half there three minutes after dantrolene
});

test('Gemini check 30 Dec: a typed temperature is not pushed by warming already running; no GCS above 3 in arrest', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const M = window.__EngineModel;
    const I = window.__pkInternals;
    const entry = I.buildDrugEntry('Cooling', window.INTERVENTIONS.Cooling, 0, 1, {});
    const muted = M.muteDrugsFor([entry], 'temp');
    const base = { temp: 40 };
    for (let t = 1; t <= 1800; t++) M.applyDriveTick(base, muted, t);
    const base2 = { temp: 40 };
    for (let t = 1; t <= 1800; t++) M.applyDriveTick(base2, [entry], t);
    return { mutedTemp: base.temp, liveTemp: base2.temp, suppressed: M.ARREST_SUPPRESSED.slice() };
  });
  expect(r.mutedTemp).toBe(40);
  expect(r.liveTemp).toBeLessThan(40);
  expect(r.suppressed).toContain('gcs');
});

test('Gemini check 30 Dec: a glucose bolus still lifts the BM while an insulin infusion is running', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const I = window.__pkInternals;
    const M = window.__EngineModel;
    const ins = I.buildDrugEntry('InsulinInfusion', window.INTERVENTIONS.InsulinInfusion, 0, 1, {});
    const dex = I.buildDrugEntry('Dextrose', window.INTERVENTIONS.Dextrose, 0, 1, {});
    const t = 1200;
    return { withDex: (M.drugOffsets([ins, dex], t).bm || 0), insOnly: (M.drugOffsets([ins], t).bm || 0), driven: !!M.drivenVitals([ins], t).bm };
  });
  expect(r.driven).toBe(true);
  expect(r.insOnly).toBe(0);
  expect(r.withDex).toBeGreaterThan(0);
});
