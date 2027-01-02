// Full check, 2 Jan 2027 (ten Fable reviewers, then each finding confirmed in the code before it was changed).
// These tests pin the clinical corrections and the model fixes from that check.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('scenario corrections: treatments listed match current UK guidance', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  const r = await page.evaluate(() => {
    const sc = id => window.ALL_SCENARIOS.find(s => s.id === id);
    const txt = id => JSON.stringify(sc(id));
    return {
      caP05: sc('CA_P05').recommendedActions, ob001: sc('OB001').recommendedActions, ob015: sc('OB015').recommendedActions,
      et002: sc('ET002').stabilisers, at024: sc('AT024').recommendedActions, pa033: sc('PA033').recommendedActions,
      pa024: sc('PA024').recommendedActions, am087: sc('AM087').vbg, pa030: txt('PA030'), el005: txt('EL005'), pt004: txt('PT004'),
      secondLine: sc('AM022').stabilisers
    };
  });
  expect(r.caP05).toContain('FingerThoracostomy');          // RCUK 2025 traumatic arrest: bilateral thoracostomies
  expect(r.ob001).not.toContain('Oxygen');                   // cord prolapse: no routine oxygen
  expect(r.ob015).not.toContain('Dexamethasone');            // HELLP: no steroids for the syndrome itself
  expect(r.et002).toContain('ChestWallBlock');               // rib fractures: a chest wall block, not the hip block key
  expect(r.et002).not.toContain('NerveBlock');
  expect(r.at024).toContain('LeftLateralTilt');
  expect(r.at024).not.toContain('Hysterotomy');              // the mother has a pulse
  expect(r.pa033).not.toContain('Gentamicin');
  expect(r.pa024).not.toContain('Cooling');
  expect(r.am087.Lac).toBeGreaterThanOrEqual(10);            // cyanide: a very high lactate
  expect(r.pa030).toMatch(/amoxicillin/i);                   // NICE NG254: add amoxicillin under 3 months
  expect(r.secondLine).toContain('Valproate');
  expect(errors).toEqual([]);
});

test('facilitator notes no longer contradict the scenarios', async ({ page }) => {
  await openController(page);
  const n = await page.evaluate(() => { const N = window.PATIENT_NOTES; const j = id => JSON.stringify(N[id] || {}); return { am035: j('AM035'), am023: j('AM023'), at006: j('AT006'), at013: j('AT013'), ps009: j('PS009'), ob015: j('OB015') }; });
  expect(n.am035).not.toMatch(/hyperbaric unit|at least 6 hours/);
  expect(n.am023).not.toMatch(/atropine 500 micrograms \(no response\)/);
  expect(n.at006).not.toMatch(/right chest/i);               // the X-ray shows left rib fractures
  expect(n.at013).not.toMatch(/If an unvented occlusive dressing is used, press Worse/);
  expect(n.ps009).not.toMatch(/Urine dip: leucocytes and nitrites positive/);
  expect(n.ob015).not.toMatch(/steroids for the baby/);
});

test('drug labels, gas limits by age and the breathing limits', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const I = window.INTERVENTIONS, K = window.__pkInternals;
    return {
      dant: I.Dantrolene.label, lev: I.Levetiracetam.label, cprBp: JSON.stringify(I.CPR.effect || {}),
      infant: window.gasDriftLimits(0.5), adult: window.gasDriftLimits(40),
      adultLim: K.breathingLimits('adult')
    };
  });
  expect(r.dant).toMatch(/2-3 mg\/kg/);
  expect(r.lev).toMatch(/60 mg\/kg, max 4\.5 g/);
  expect(r.cprBp).not.toMatch(/bpSys/);
  expect(r.infant.sys).toBeLessThan(r.adult.sys);
  expect(r.infant.rr).toBeGreaterThan(r.adult.rr);
  expect(r.adultLim.slow).toBe(8);
});

test('ventilator: ARDS tidal volume target, small-adult lungs, aspiration scenario', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const VP = window.VENT_PROFILES, VS = window.VentSim;
    const small = VP.lungFor({ profile: 'normal', lung: { wt: 40 } }), big = VP.lungFor({ profile: 'normal', lung: { wt: 80 } });
    // alveolar ventilation on the machine's own start settings (7 ml/kg, 12 a minute) against the patient's own
    const rel = (l, wt) => (12 * (wt * 0.007 - l.vd)) / (l.rrBase * (l.vtBase - l.vd));
    return { vtMax: VS.byId('ards').targets.vtMax, rSmall: rel(small, 40), rBig: rel(big, 70), asp: VS.byId('an-asp').lung.o,
      aspName: VS.byId('an-asp').name };
  });
  expect(r.vtMax).toBeLessThan(7);
  expect(r.rSmall).toBeGreaterThan(0.6);                     // was below 0.5: hypercapnic with nothing done
  expect(Math.abs(r.rSmall - r.rBig)).toBeLessThan(0.1);
  expect(r.asp).toBeGreaterThan(75);
  expect(r.aspName).not.toMatch(/2-1/);
});

// Passed over by the start-up review the same day.
test('anaesthetic start-up: bronchospasm can be treated, a cold start says who is ventilating, the cuff cycles', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const VP = window.VENT_PROFILES, VS = window.VentSim;
    const id = VS.SCENARIOS.filter(s => s.airway === 'tube' && (s.lung || {}).run === 1 && (s.devices || []).indexOf('a350') !== -1)[0].id;
    const cold = VS.buildScenario({ scenario: id, device: 'a350', cold: true }), warm = VS.buildScenario({ scenario: id, device: 'a350' });
    window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: warm });
    return new Promise(res => setTimeout(() => res({ bronch: VP.ANAES_TREAT.bronch, cold: cold.presentingComplaint, warm: warm.presentingComplaint, nibp: window.__simEngine.state.nibp.mode }), 300));
  });
  expect(r.bronch).toEqual(expect.arrayContaining(['Nebs', 'SalbutamolIV', 'Ketamine']));
  expect(r.cold).toMatch(/hand-ventilating/);
  expect(r.warm).not.toMatch(/hand-ventilating/);
  expect(r.nibp).toBe('auto');
});

test('anaphylaxis under anaesthesia needs a second adrenaline bolus (or an infusion) to end', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(async () => {
    const E = window.__simEngine, wait = ms => new Promise(res => setTimeout(res, ms));
    E.dispatch({ type: 'LOAD_SCENARIO', payload: window.VentSim.buildScenario({ scenario: 'an-anaph', device: 'a350' }) });
    await wait(300);
    window.__simEngine.start(); await wait(300);
    const has = () => (window.__simEngine.state.vent.probs || []).includes('anaph');
    const start = has();
    window.__simEngine.applyIntervention('AdrenalineIVSmall'); await wait(400);
    const one = has();
    window.__simEngine.applyIntervention('AdrenalineIVSmall'); await wait(400);
    return { start, one, two: has(), counts: window.__simEngine.state.interventionCounts.AdrenalineIVSmall };
  });
  expect(r).toMatchObject({ start: true, one: true, two: false });
});

// The patient model stepped on its own (no browser), as tests/specs/review-dec23.spec.js does.
const fs = require('fs'), path = require('path'), vm = require('vm');
function ventEngine() {
  const window = {};
  const ctx = vm.createContext({ window, console, Math, Number, Object, Array, String, isFinite, parseFloat });
  for (const f of ['ventprofiles.js', 'engine-vent.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'data', f), 'utf8'), ctx);
  return window;
}
function stepTo(w, vent, phys, shown, seconds) {
  let prev = null, res = null;
  for (let t = 1; t <= seconds; t++) { res = w.VENT_ENGINE.step(prev, { phys, mon: {} }, { vent, vitals: { gcs: 3 }, rhythm: 'Sinus Rhythm' }, shown); prev = res.ventPhys; }
  return { paco2: prev.paco2, sys: res.offsets.bpSys };
}
test('CO2 follows ventilation in a patient who is not breathing: doubling it about halves the CO2', () => {
  const w = ventEngine();
  const vent = { profile: 'normal', breathing: false, model: 'a350' }, shown = { spO2: 98, etco2: 4.9, bpSys: 120 };
  const base = { on: 1, conn: 1, fio2: 0.5, peep: 5, rr: 12, inv: 1 };
  const usual = stepTo(w, vent, { ...base, r: 0.72 }, shown, 900).paco2;
  const doubled = stepTo(w, vent, { ...base, r: 1.44, rr: 24 }, shown, 900).paco2;
  expect(usual).toBeGreaterThan(4.8); expect(usual).toBeLessThan(5.8);
  expect(doubled).toBeLessThan(3.3);                       // was about 4.5: over-ventilation looked harmless
  expect(doubled).toBeGreaterThan(2.0);
});
test('a tension pneumothorax builds over a minute instead of arriving in one second', () => {
  const w = ventEngine();
  const vent = { profile: 'normal', breathing: false, model: 'a350', probs: ['ptx'] }, shown = { spO2: 98, etco2: 4.9, bpSys: 120 };
  const phys = { on: 1, conn: 1, fio2: 0.5, peep: 5, r: 0.72, rr: 12, inv: 1 };
  expect(stepTo(w, vent, phys, shown, 2).sys).toBeGreaterThan(-5);
  expect(stepTo(w, vent, phys, shown, 90).sys).toBeLessThan(-30);
});
test('malignant hyperthermia: the end-tidal CO2 rise shows within three minutes', () => {
  const w = ventEngine();
  const shown = { spO2: 98, etco2: 4.9, bpSys: 120 }, phys = { on: 1, conn: 1, fio2: 0.5, peep: 5, r: 0.72, rr: 12, inv: 1 };
  const quiet = { profile: 'normal', breathing: false, model: 'a350' };
  // settle first, then start the event and carry on from the settled state
  let prev = null, res = null;
  const run = (vent, s) => { for (let t = 0; t < s; t++) { res = w.VENT_ENGINE.step(prev, { phys, mon: {} }, { vent, vitals: { gcs: 3 }, rhythm: 'Sinus Rhythm' }, shown); prev = res.ventPhys; } return prev.paco2; };
  const before = run(quiet, 600);
  const at3 = run({ ...quiet, probs: ['mh'] }, 180);
  const at5 = run({ ...quiet, probs: ['mh'] }, 120);
  expect(at3 - before).toBeGreaterThan(0.8);               // was about 0.5: only a tachycardia to see
  expect(at3 - before).toBeLessThan(1.6);
  expect(at5 - before).toBeGreaterThan(1.8);
  expect(at5 - before).toBeLessThan(3.5);
});
test('anaphylaxis scenarios link the RCUK anaphylaxis guidance; a gas with no authored values is venous', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && window.ALL_SCENARIOS.length > 200);
  const r = await page.evaluate(() => {
    const by = id => window.ALL_SCENARIOS.find(s => s.id === id);
    return { ana: by('AM026').learningLinks[0].label, child: by('PA004').learningLinks.map(l => l.label), other: by('AM001').learningLinks.map(l => l.label).join('|'),
             po2: by('AM026').vbg.pO2, none: window.calculateDynamicVbg(null, {}, new Set(), 0).pO2 };
  });
  expect(r.ana).toContain('Anaphylaxis');
  expect(r.child.some(l => /Anaphylaxis/.test(l))).toBe(true);
  expect(r.other).not.toContain('Anaphylaxis');
  expect(r.po2).toBe(5); expect(r.none).toBe(5);
});
