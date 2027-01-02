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

test('ventilator: ARDS tidal volume target, small-adult lungs, aspiration scenario, ketamine for awareness', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const VP = window.VENT_PROFILES, VS = window.VentSim;
    const small = VP.lungFor({ profile: 'normal', lung: { wt: 40 } }), big = VP.lungFor({ profile: 'normal', lung: { wt: 80 } });
    // alveolar ventilation on the machine's own start settings (7 ml/kg, 12 a minute) against the patient's own
    const rel = (l, wt) => (12 * (wt * 0.007 - l.vd)) / (l.rrBase * (l.vtBase - l.vd));
    return { vtMax: VS.byId('ards').targets.vtMax, rSmall: rel(small, 40), rBig: rel(big, 70), asp: VS.byId('an-asp').lung.o,
      aspName: VS.byId('an-asp').name, aware: (VP.ANAES_TREAT || {}).aware };
  });
  expect(r.vtMax).toBeLessThan(7);
  expect(r.rSmall).toBeGreaterThan(0.6);                     // was below 0.5: hypercapnic with nothing done
  expect(Math.abs(r.rSmall - r.rBig)).toBeLessThan(0.1);
  expect(r.asp).toBeGreaterThan(75);
  expect(r.aspName).not.toMatch(/2-1/);
  if (r.aware) expect(r.aware).toContain('Ketamine');
});
