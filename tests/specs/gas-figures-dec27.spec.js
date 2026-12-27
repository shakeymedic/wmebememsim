// Found by playing all 207 staged scenarios through on 27 Dec 2026 (414 runs, treated and untreated).
const { test } = require('@playwright/test');
const { openController, expect } = require('./helpers');
const E = (page, fn, arg) => page.evaluate(fn, arg);

// The twelve that used to share the generic 'metabolic_acidosis_severe' gas (pH 6.90, pCO2 6.0, K 6.5).
// Each now writes its own, with the breathing compensation its own respiratory rate implies.
const ACIDOSIS = ['AM048', 'TX003', 'TX005', 'EL006', 'AM050', 'AM066', 'AM072', 'PA028', 'TX016', 'TX021', 'TX022', 'PS006'];

test('the severe-acidosis scenarios have a compensated gas that matches their own breathing', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && window.ALL_SCENARIOS.length > 200);
  const out = await E(page, ids => ids.map(id => {
    const s = window.ALL_SCENARIOS.find(x => x.id === id) || {};
    const g = s.vbg || {};
    const hh = 6.1 + Math.log10(Number(g.HCO3) / (0.23 * Number(g.pCO2)));
    return { id, pH: Number(g.pH), pCO2: Number(g.pCO2), K: Number(g.K), authored: !!s.vbgAuthored, hhOff: Math.abs(hh - Number(g.pH)), rr: (s.vitalsMod || {}).rr };
  }), ACIDOSIS);
  for (const r of out) {
    expect(r.authored, `${r.id} writes its own gas`).toBe(true);
    // A patient breathing at 24 to 40 is blowing off CO2: nothing like the preset's 6.0 kPa.
    expect(r.pCO2, `${r.id} pCO2`).toBeLessThan(4.0);
    expect(r.pH, `${r.id} pH`).toBeGreaterThan(7.0);
    expect(r.pH, `${r.id} pH`).toBeLessThan(7.35);
    // pH, bicarbonate and pCO2 agree (Henderson-Hasselbalch), so the numbers can be worked through.
    expect(r.hhOff, `${r.id} pH v HCO3/pCO2`).toBeLessThan(0.05);
    expect(r.K, `${r.id} K`).toBeGreaterThan(2.5);
    expect(r.K, `${r.id} K`).toBeLessThan(6.0);
  }
});

test('an authored gas sets the starting potassium, even when it is in the normal range', async ({ page }) => {
  // TX005 and TX022 mention renal failure, so the potassium INFERRED from the words was 6.0 and
  // overrode the gas. A gas the scenario wrote itself now wins.
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && window.ALL_SCENARIOS.length > 200);
  const r = [];
  for (const id of ['TX005', 'TX022', 'TX016', 'PA028']) {
    await E(page, id => window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.ALL_SCENARIOS.find(x => x.id === id) }), id);
    await page.waitForTimeout(250);
    r.push(await E(page, id => { const s = window.ALL_SCENARIOS.find(x => x.id === id); const v = window.__simEngine.state.vitals; return { id, gasK: Number(s.vbg.K), k: v.k, ph: v.ph }; }, id));
  }
  for (const x of r) {
    expect(x.k, `${x.id} starting K`).toBeCloseTo(x.gasK, 1);
    expect(x.ph, `${x.id} starting pH`).toBeGreaterThan(7.0);
  }
});

test('no stage figure asks for an ob the simulator cannot hold', async ({ page }) => {
  // AM045 and AM064 asked for a systolic of 262 and 252 (held at 240); PA007 for a heart rate of 250
  // and PA035 for 230 (a child is held at 220).
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && window.ALL_SCENARIOS.length > 200);
  const bad = await E(page, () => {
    // Same bands as engine-model DETERIORATION_BOUND / AGE_LIMITS, loosest for a child of unknown age.
    // Heart rate and pressure only: an apnoeic or arresting patient is meant to show a respiratory rate
    // of 0 to 4 and a hyperthermic one 42.3, and a trend can set those even though a slow decline
    // on its own stops short of them.
    const ADULT = { hr: [25, 220], bpSys: [35, 240], bpDia: [20, 150] };
    const PAED = { hr: [30, 240], bpSys: [30, 240], bpDia: [15, 150] };
    const out = [];
    window.ALL_SCENARIOS.filter(s => Array.isArray(s.stages)).forEach(s => {
      const B = s.ageRange === 'Paediatric' ? PAED : ADULT;
      s.stages.forEach(st => Object.keys(st.vitals || {}).forEach(k => {
        const b = B[k], v = Number(st.vitals[k]);
        if (b && Number.isFinite(v) && (v < b[0] || v > b[1])) out.push(`${s.id} ${st.id} ${k} ${v} outside ${b.join('-')}`);
      }));
    });
    return out;
  });
  expect(bad).toEqual([]);
});
