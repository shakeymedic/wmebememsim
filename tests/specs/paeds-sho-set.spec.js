// The paediatric SHO teaching set (December 2026): four fully scripted scenarios with a facilitator
// pack each. PA038 RSV bronchiolitis with apnoea (4 weeks), PT008 infant head injury with bruising
// and a seizure (8 months), PT009 child pedestrian with a splenic bleed and femoral fracture
// (6 years), PA039 duct-dependent coarctation (9 days). Ages, weights and names are fixed so the
// WETFLAG card matches the printed pack.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, expect } = require('./helpers');

test.beforeEach(async ({ context, page }) => { await useFakeFirebase(context); page.on('dialog', d => d.accept()); });

const E = (page, fn, arg) => page.evaluate(fn, arg);
const IDS = ['PA038', 'PT008', 'PT009', 'PA039'];

test('the four scenarios are fixed patients with the RCUK chart WETFLAG for their weight', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && !!window.generatePatientFromTemplate);
  const r = await E(page, (ids) => ids.map(id => {
    const s = window.generatePatientFromTemplate(window.ALL_SCENARIOS.find(x => x.id === id), { showWetflag: true });
    const again = window.generatePatientFromTemplate(window.ALL_SCENARIOS.find(x => x.id === id), {});
    return { id, name: s.patientName, same: again.patientName === s.patientName && again.patientAge === s.patientAge, sex: s.sex, age: window.formatAge(s.patientAge),
      weight: s.weight, tube: s.wetflag.tube, energy: s.wetflag.energy, fluids: s.wetflag.fluids, adrenaline: s.wetflag.adrenaline, glucose: s.wetflag.glucose, lorazepam: s.wetflag.lorazepam,
      hr: s.vitals.hr, spO2: s.vitals.spO2, pH: s.vbg.pH, lac: s.vbg.Lac, profile: s.profile };
  }), IDS);
  expect(r.every(x => x.same)).toBe(true);
  expect(r.map(x => [x.id, x.name, x.sex, x.age, x.weight])).toEqual([
    ['PA038', 'Ruby Carter', 'Female', '4 weeks', 4],
    ['PT008', 'Maisie Doyle', 'Female', '8 months', 8],
    ['PT009', 'Leo Barnes', 'Male', '6 years', 20],
    ['PA039', 'Oscar Hughes', 'Male', '1 week', 3.5]
  ]);
  // RCUK paediatric emergency drug chart: 1-month row, by weight at 8 kg, 6-year row, under-1-month row.
  // Energy is 4 J/kg at the nearest setting the simulated defibrillator offers (15 J for 3.5 and 4 kg).
  expect(r[0]).toMatchObject({ tube: '3.0 cuffed', energy: 15, fluids: 40, adrenaline: 40, glucose: 8, lorazepam: '0.4', hr: 175, spO2: 89, pH: 7.26 });
  expect(r[1]).toMatchObject({ fluids: 80, adrenaline: 80, glucose: 16, lorazepam: '0.8', hr: 165, spO2: 98 });
  expect(r[2]).toMatchObject({ tube: '5.0 cuffed', energy: 75, fluids: 200, adrenaline: 200, glucose: 40, lorazepam: '2.0', hr: 155, lac: 4.2 });
  expect(r[3]).toMatchObject({ tube: '3.0 uncuffed', energy: 15, fluids: 35, adrenaline: 35, glucose: 7, hr: 205, spO2: 86, pH: 7.1, lac: 9.4 });
  expect(r[3].profile).toContain('9 days old');
  r.forEach(x => expect(x.profile).not.toMatch(/\{age\}|\{sex\}/));
});

test('each has a facilitator pack, real intervention keys and its own results', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && !!window.MarkScheme && !!window.INVESTIGATIONS);
  const r = await E(page, (ids) => ids.map(id => {
    const s = window.ALL_SCENARIOS.find(x => x.id === id);
    const ms = window.MarkScheme.get(s);
    const keys = [...s.recommendedActions, ...s.stabilisers];
    return { id, kind: ms && ms.kind, stages: ms ? ms.pathway.length : 0, items: window.MarkScheme.items(s).length, course: s.course || null,
      unknown: keys.filter(k => !window.INTERVENTIONS[k]), wrong: keys.filter(k => ['Nebs', 'NebAdrenaline', 'Hydrocortisone', 'Dexamethasone'].includes(k)),
      objectives: s.learningObjectives.length, cxr: s.investigations.chestXray.findings, ct: s.investigations.ct.findings, pocus: s.investigations.pocus.findings,
      det: s.evolution.deteriorated.vitals, imp: s.evolution.improved.vitals };
  }), IDS);
  r.forEach(x => {
    expect(x.kind, x.id).toBe('workshop');
    expect(x.stages, x.id).toBeGreaterThanOrEqual(5);
    expect(x.items, x.id).toBeGreaterThanOrEqual(10);
    expect(x.course, x.id).toBeNull();
    expect(x.unknown, x.id).toEqual([]);
    expect(x.wrong, x.id).toEqual([]);          // no bronchodilators or steroids recommended in bronchiolitis
    expect(x.objectives, x.id).toBeGreaterThanOrEqual(5);
    expect(x.det, x.id).toBeTruthy();
    expect(x.imp, x.id).toBeTruthy();
  });
  expect(r[0].cxr).toContain('bronchiolitis');
  expect(r[1].ct).toContain('subdural');
  expect(r[2].cxr).toContain('contusion');
  expect(r[2].pocus).toContain('free fluid');
  expect(r[2].ct).toContain('splenic laceration');
  expect(r[3].cxr).toContain('duct-dependent');
});

test('all four run for a simulated minute with their recommended actions and no errors', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await page.waitForFunction(() => !!window.__simEngine && Array.isArray(window.ALL_SCENARIOS));
  for (const id of IDS) {
    await E(page, (id) => {
      const s = window.ALL_SCENARIOS.find(x => x.id === id);
      window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: window.generatePatientFromTemplate(s, { showWetflag: true }) });
    }, id);
    await page.waitForFunction((id) => (window.__simEngine.state.scenario || {}).id === id, id);
    await E(page, () => { const e = window.__simEngine; e.start(); (e.state.scenario.recommendedActions || []).forEach(k => e.applyIntervention(k)); for (let t = 0; t < 60; t++) e.dispatch({ type: 'TICK_TIME' }); });
    const v = await E(page, () => window.__simEngine.state.vitals);
    expect(v.hr, id).toBeGreaterThan(60);
    expect(v.spO2, id).toBeGreaterThan(50);
  }
  const log = await E(page, () => window.__simEngine.state.log.map(l => l.msg).join('\n'));
  expect(log).toContain('IV Dinoprostone infusion started.');
  expect(errors).toEqual([]);
});

test('the pack opens from the briefing and prints without the course-only warning', async ({ page }) => {
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Paediatric', exact: true }).click();
  const row = page.locator('div.justify-between', { hasText: 'Duct-dependent Coarctation' }).first();
  await row.getByRole('button', { name: 'Load' }).click();
  const brief = page.getByTestId('briefing-marksheet');
  await expect(brief).toContainText('Facilitator pack');
  await brief.getByRole('button', { name: 'Open the mark sheet' }).click();
  const sheet = page.getByRole('dialog', { name: /Mark sheet: Collapsed 9-day-old/ });
  await expect(sheet.getByText('Felt for the femoral pulses')).toBeVisible();
  await expect(sheet.getByText(/do not reduce the infusion dose/).first()).toBeVisible();
});

test('a baby whose history mentions the pregnancy is not drawn as pregnant, and the injuries match the story', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && !!window.Injuries);
  const r = await page.evaluate((ids) => {
    const d = (s) => window.Injuries.detect(s).map(i => `${i.region}|${i.side || ''}|${i.kind}`);
    const out = ids.map(id => d(window.generatePatientFromTemplate(window.ALL_SCENARIOS.find(x => x.id === id), {})));
    out.push(d({ title: 'Collapsed baby', profile: 'Born at 39 weeks after a normal pregnancy.', patientAge: 0.02, sex: 'Female' }));
    out.push(d({ title: 'Trauma in pregnancy', profile: 'A woman at 34 weeks pregnant after a car crash.', patientAge: 30, sex: 'Female' }));
    return out;
  }, IDS);
  r.slice(0, 5).forEach(list => expect(list.some(x => x.endsWith('|pregnant'))).toBe(false));
  expect(r[5]).toContain('abdomen||pregnant');
  expect(r[0]).toEqual([]);
  expect(r[3]).toEqual([]);
  expect(r[2]).toContain('thigh|L|fracture');
});


// PA040 (added 9 December 2026): the fever case the session brief asks for (NICE NG254 sepsis).
test('the fever and sepsis scenario is a fixed 10 kg one-year-old with a facilitator pack', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && !!window.generatePatientFromTemplate && !!window.MarkScheme);
  const r = await E(page, () => {
    const t = window.ALL_SCENARIOS.find(x => x.id === 'PA040');
    const s = window.generatePatientFromTemplate(t, { showWetflag: true });
    const ms = window.MarkScheme.get(t);
    const keys = [...t.recommendedActions, ...t.stabilisers];
    return { name: s.patientName, sex: s.sex, age: window.formatAge(s.patientAge), weight: s.weight, fluids: s.wetflag.fluids, adrenaline: s.wetflag.adrenaline,
      glucose: s.wetflag.glucose, lorazepam: s.wetflag.lorazepam, energy: s.wetflag.energy, tube: s.wetflag.tube, hr: s.vitals.hr, lac: s.vbg.Lac, kind: ms && ms.kind, stages: ms ? ms.pathway.length : 0,
      unknown: keys.filter(k => !window.INTERVENTIONS[k]), det: t.evolution.deteriorated.vitals, imp: t.evolution.improved.vitals, profile: s.profile };
  });
  expect(r).toMatchObject({ name: 'Arlo Finch', sex: 'Male', age: '1 year', weight: 10, fluids: 100, adrenaline: 100, glucose: 20, lorazepam: '1.0', hr: 172, lac: 4.6, kind: 'workshop' });
  expect(r.stages).toBeGreaterThanOrEqual(5);
  expect(r.unknown).toEqual([]);
  expect(r.det.hr).toBe(185);
  expect(r.imp.hr).toBe(150);
  expect(r.profile).not.toMatch(/\{age\}|\{sex\}/);
  expect(errors).toEqual([]);
});
