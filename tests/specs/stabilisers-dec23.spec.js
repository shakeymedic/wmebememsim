// Stabilisers (December 2026): a scenario's definitive treatment reverses the decline only once it
// acts (its own pk.onset in data/interventions.js), and one with no effect on the obs (an
// antibiotic, heparin, tranexamic acid, a referral) stops the slide without reversing it. Also the
// scenario data fixes from the same review.
const { test } = require('@playwright/test');
const { useFakeFirebase, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });
const E = (page, fn, arg) => page.evaluate(fn, arg);

test('the decline factor: slow stabilisers wait for their onset, effect-free ones only halt', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => window.__pkInternals && window.__pkInternals.deteriorationTreatmentFactor);
  const r = await E(page, () => {
    const f = window.__pkInternals.deteriorationTreatmentFactor;
    const cs = (stabs, given, time, drugs) => ({ time, scenario: { title: 'x', stabilisers: stabs }, activeInterventions: new Set(), interventionCounts: Object.fromEntries(given.map(k => [k, 1])), activeDrugs: drugs || [] });
    return {
      none: f('shock', cs(['Antibiotics'], [], 10)),
      antibiotic: f('shock', cs(['Antibiotics'], ['Antibiotics'], 10)),
      antibioticAndFluidsAndBlood: f('shock', cs(['Antibiotics'], ['Antibiotics', 'Fluids', 'Blood'], 10)),
      hydroEarly: f('shock', cs(['Hydrocortisone'], ['Hydrocortisone'], 100, [{ key: 'Hydrocortisone', startTime: 0 }])),
      hydroLate: f('shock', cs(['Hydrocortisone'], ['Hydrocortisone'], 900, [{ key: 'Hydrocortisone', startTime: 0 }])),
      fluids: f('shock', cs(['Fluids'], ['Fluids'], 61, [{ key: 'Fluids', startTime: 0 }])),
      needle: f('resp', cs(['Needle'], ['Needle'], 1))
    };
  });
  expect(r.none).toBe(1);
  expect(r.antibiotic).toBe(0);                 // halted, not reversed (was -0.6)
  expect(r.antibioticAndFluidsAndBlood).toBeCloseTo(-0.35, 5);   // the type's own treatments can still reverse it
  expect(r.hydroEarly).toBeCloseTo(0.55, 5);    // hydrocortisone counts as one shock treatment until it acts
  expect(r.hydroLate).toBe(-0.6);
  expect(r.fluids).toBe(-0.6);
  expect(r.needle).toBe(-0.6);
});

test('a slow-onset stabiliser says when it will act, and improves only then', async ({ page }) => {
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await E(page, () => {
    const s = window.__simEngine.state.scenario;
    window.__simEngine.dispatch({ type: 'UPDATE_SCENARIO', payload: { ...s, stabilisers: ['Hydrocortisone'] } });
  });
  await expect.poll(() => E(page, () => window.__simEngine.state.scenario.stabilisers)).toEqual(['Hydrocortisone']);
  await E(page, () => window.__simEngine.applyIntervention('Hydrocortisone'));
  await expect.poll(() => E(page, () => window.__simEngine.state.log.map(l => l.msg).join('\n'))).toMatch(/should start to improve once it acts \(about 15 min\)/);
  expect(await E(page, () => window.__simEngine.state.log.some(l => /^Patient condition IMPROVING/.test(l.msg)))).toBe(false);
});

test('scenario data: stabilisers the scenario text names, none it says fail', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS));
  const st = await E(page, () => Object.fromEntries(window.ALL_SCENARIOS.map(s => [s.id, s.stabilisers || []])));
  expect(st.PA027).not.toContain('NebAdrenaline');   // "failure to respond to steroid and adrenaline"
  expect(st.AM073).not.toContain('Gentamicin');      // "antibiotics alone will not work"
  expect(st.AM073).toContain('Surgery');             // "must be decompressed"
  expect(st.AM070).toEqual(['Blood']);               // "needs transfusion"
  expect(st.TX002).toEqual(['Digibind']);
  expect(st.TX005).toEqual(['Fomepizole']);
  expect(st.EL003).toEqual(['Octaplex']);
  expect(st.PA023).toEqual(['ExchangeTransfusion']);
  expect(st.AT016).toEqual(['Surgery']);
  expect(st.AM028).toEqual(['HypertonicSaline']);
  expect(st.AM008).toEqual(['Lorazepam']);
  expect(st.AM005).toEqual(['SodiumBicarb']);
  expect(st.PA018).toEqual(['Hydrocortisone']);
  // 26 Dec: the definitive treatment the scenario's own instructor brief names, checked against its guideline
  const want = { AM001: ['PPCI'], AM002: ['Antibiotics', 'Fluids'], EL002: ['Antibiotics', 'Fluids'],
    AM004: ['Calcium', 'CalciumChloride', 'InsulinDextrose'], PA006: ['Fluids'], AM021: ['Thrombolysis'],
    PT002: ['RSI'], AM038: ['RSI'], AM068: ['Surgery'], AT032: ['Surgery'], AM075: ['Dexamethasone'], PA016: ['Fluids'], TX007: ['SodiumBicarb'], AM044: ['Aspirin'], AM065: ['PPCI'], PS001: ['Fluids', 'Cooling', 'Lorazepam'] };
  for (const [id, list] of Object.entries(want)) expect(st[id], id).toEqual(list);
  const det = await E(page, () => Object.fromEntries(window.ALL_SCENARIOS.map(s => [s.id, !!(s.deterioration && s.deterioration.active)])));
  expect(det.PA020).toBe(false);   // Jake 26 Dec: no automatic decline for measles
  expect(det.PA031).toBe(false);   // Jake 26 Dec: BRUE, a well infant
  expect(det.PS008).toBe(false);   // Jake 26 Dec: ligature risk assessment
  // every stabiliser is a real intervention
  const bad = await E(page, () => window.ALL_SCENARIOS.flatMap(s => (s.stabilisers || []).filter(k => !window.INTERVENTIONS[k]).map(k => s.id + ':' + k)));
  expect(bad).toEqual([]);
});
