// Scenario stages with triggers (December 2026, data/screens/stages.js): named stages of the patient,
// each with the obs it moves to and the triggers that move it on, run by the controller. Written for the
// four 10 February paediatric SHO packs (PA038, PT008, PT009, PA039) from their own progression texts.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, openRightColumn, pressStart, expect } = require('./helpers');

// The scenarios whose stage figures are the simulator's own: 10 picked 23 Dec, 160 more checked by Fable 26 Dec.
const PROPOSED = ["AM001", "AM002", "AM003", "AM004", "AM005", "AM006", "AM008", "AM009", "AM011", "AM013", "AM014", "AM016", "AM017", "AM018", "AM019", "AM020", "AM022", "AM023", "AM024", "AM025", "AM026", "AM027", "AM028", "AM029", "AM030", "AM031", "AM033", "AM034", "AM035", "AM036", "AM038", "AM039", "AM041", "AM043", "AM045", "AM046", "AM047", "AM049", "AM050", "AM051", "AM052", "AM054", "AM059", "AM061", "AM062", "AM064", "AM067", "AM070", "AM071", "AM072", "AM073", "AM074", "AM076", "AM078", "AM083", "AM084", "AM085", "AT001", "AT002", "AT003", "AT004", "AT005", "AT006", "AT007", "AT009", "AT010", "AT012", "AT013", "AT017", "AT018", "AT019", "AT021", "AT022", "AT023", "AT026", "AT027", "AT028", "AT029", "AT031", "CA001", "CA002", "CA_A01", "CA_A02", "CA_A03", "CA_E01", "CA_E02", "CA_O01", "CA_O02", "CA_P01", "CA_P02", "CA_P03", "EL001", "EL002", "EL003", "EL004", "EL005", "EL006", "EL008", "EL009", "EL011", "EL013", "ET001", "ET002", "OB003", "OB004", "OB006", "OB007", "OB008", "OB009", "OB010", "OB011", "OB012", "OB014", "OB016", "OB018", "OB019", "OB020", "OB021", "PA001", "PA002", "PA003", "PA004", "PA005", "PA006", "PA007", "PA008", "PA012", "PA013", "PA016", "PA017", "PA018", "PA019", "PA024", "PA025", "PA028", "PA029", "PA030", "PA032", "PA034", "PA035", "PA036", "PA037", "PS001", "PS003", "PS005", "PS006", "PT002", "PT003", "PT004", "PT005", "PT006", "PT007", "TX001", "TX002", "TX003", "TX004", "TX005", "TX006", "TX007", "TX008", "TX009", "TX010", "TX011", "TX012", "TX013", "TX015", "TX016", "TX018", "TX019", "TX021"];

test.beforeEach(async ({ context, page }) => { await useFakeFirebase(context); page.on('dialog', d => d.accept()); });

const E = (page, fn, arg) => page.evaluate(fn, arg);
const IDS = ['PA038', 'PT008', 'PT009', 'PA039'];

// Open a scenario from the library as the facilitator does (a full run, not Quick Sim) and press START
const TITLES = { PA038: 'Bronchiolitis with Apnoea', PT008: 'Infant Head Injury with Bruising', PT009: 'Child Pedestrian: Splenic Bleed', PA039: 'Duct-dependent Coarctation' };
async function run(page, id) {
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Paediatric', exact: true }).click();
  await page.locator('div.justify-between', { hasText: TITLES[id] }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await openRightColumn(page);
  await pressStart(page);
  await expect(page.getByTestId('stage-panel')).toBeVisible();
}
// Move the sim clock on n seconds, a few at a time so React runs the stage check in between
async function seconds(page, n) {
  for (let i = 0; i < n; i += 5) {
    await E(page, (k) => { for (let j = 0; j < k; j++) window.__simEngine.dispatch({ type: 'TICK_TIME' }); }, Math.min(5, n - i));
    await page.waitForTimeout(10);
  }
}
const stageLogs = (page) => E(page, () => window.__simEngine.state.log.filter(l => /^Stage: /.test(l.msg)).map(l => l.msg));
const give = (page, key) => E(page, (k) => window.__simEngine.applyIntervention(k), key);

test('every scenario with stages is valid, and the four packs have them', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && !!window.SimStages && !!window.INTERVENTIONS);
  const r = await E(page, () => window.ALL_SCENARIOS.filter(s => Array.isArray(s.stages)).map(s => ({ id: s.id, n: s.stages.length, problems: window.SimStages.validate(s) })));
  expect(r.map(x => x.id).sort()).toEqual(expect.arrayContaining(IDS));
  r.forEach(x => expect(x.problems, x.id).toEqual([]));
  // validate() catches mistakes
  const bad = await E(page, () => window.SimStages.validate({ stages: [
    { id: 'a', name: 'A', next: [{ to: 'b', given: ['NotADrug'] }, { to: 'nowhere', after: 10 }, { to: 'b', givenFor: 60 }] },
    { id: 'b', name: 'B', rhythm: 'Not a rhythm' }, { id: 'b', name: 'B again' }] }));
  expect(bad.join('\n')).toMatch(/no intervention NotADrug/);
  expect(bad.join('\n')).toMatch(/no stage nowhere/);
  expect(bad.join('\n')).toMatch(/givenFor needs given/);
  expect(bad.join('\n')).toMatch(/unknown rhythm/);
  expect(bad.join('\n')).toMatch(/duplicate stage id b/);
  // The stage figures are the packs' own IMPROVE / DETERIORATE obs
  const same = await E(page, (ids) => ids.map(id => {
    const s = window.ALL_SCENARIOS.find(x => x.id === id);
    const vit = s.stages.filter(x => x.vitals).map(x => JSON.stringify(x.vitals));
    return { id, better: vit.includes(JSON.stringify(s.evolution.improved.vitals)), worse: vit.includes(JSON.stringify(s.evolution.deteriorated.vitals)) };
  }), IDS);
  same.forEach(x => expect(x, x.id).toEqual({ id: x.id, better: true, worse: true }));
});

test('every figure a stage sets is one the scenario itself gives (no invented obs)', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && !!window.SimStages);
  const bad = await E(page, () => {
    const out = [];
    window.ALL_SCENARIOS.filter(s => Array.isArray(s.stages) && s.stagesFigures !== 'proposed').forEach(s => {
      const { stages, ...rest } = s;
      const own = JSON.stringify(rest) + ' ' + (typeof s.ageGenerator === 'function' ? '' : '');
      stages.forEach(st => Object.keys(st.vitals || {}).forEach(k => {
        const v = String(st.vitals[k]);
        if (!new RegExp('(^|[^0-9.])' + v.replace('.', '\\.') + '([^0-9]|$)').test(own)) out.push(`${s.id} ${st.id} ${k} ${v}`);
      }));
    });
    return out;
  });
  expect(bad).toEqual([]);
  expect(await E(page, () => window.ALL_SCENARIOS.filter(s => Array.isArray(s.stages)).length)).toBeGreaterThanOrEqual(47);
  // the ten with the simulator's own figures are marked, and only those
  expect(await E(page, () => window.ALL_SCENARIOS.filter(s => s.stagesFigures === 'proposed').map(s => s.id).sort())).toEqual(PROPOSED);
});

test('PA038: apnoea at 3 minutes, back to the arrival obs after bag-mask, better once CPAP is on', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await run(page, 'PA038');
  await expect(page.getByTestId('stage-current')).toHaveText('Arrival: high-risk bronchiolitis');
  await expect(page.getByTestId('stage-note')).toContainText('Apnoea comes at about 3 minutes');
  await expect(page.getByTestId('stage-next').nth(1)).toContainText('03:00 in this stage');
  await seconds(page, 175);
  await expect(page.getByTestId('stage-current')).toHaveText('Arrival: high-risk bronchiolitis');
  await seconds(page, 10);
  await expect(page.getByTestId('stage-current')).toHaveText('Apnoea');
  expect(await stageLogs(page)).toEqual(['Stage: Apnoea (03:00 in this stage)']);
  // the obs trend to the pack's apnoea figures
  const trend = await E(page, () => window.__simEngine.state.log.filter(l => /^Obs trend started/.test(l.msg)).map(l => l.msg).pop());
  expect(trend).toMatch(/over 20 ?s/);
  await seconds(page, 25);
  const v = await E(page, () => window.__simEngine.state.vitals);
  expect(Math.abs(v.rr - 5)).toBeLessThanOrEqual(1);
  expect(Math.abs(v.hr - 110)).toBeLessThanOrEqual(3);
  await give(page, 'Bagging');
  await expect(page.getByTestId('stage-current')).toHaveText('Breathing again after the apnoea');
  await give(page, 'CPAP');
  await expect(page.getByTestId('stage-current')).toHaveText('Improving on CPAP');
  await expect(page.getByTestId('stage-panel')).toContainText('Last stage.');
  expect(await E(page, () => window.__simEngine.state.deteriorationMode)).toBe('manual');
  expect((await stageLogs(page)).length).toBe(3);
  expect(errors).toEqual([]);
});

test('PA038: CPAP before the apnoea skips it', async ({ page }) => {
  await openController(page);
  await run(page, 'PA038');
  await seconds(page, 60);
  await give(page, 'CPAP');
  await expect(page.getByTestId('stage-current')).toHaveText('Improving on CPAP');
  await seconds(page, 200);
  await expect(page.getByTestId('stage-current')).toHaveText('Improving on CPAP');
  expect(await stageLogs(page)).toEqual(['Stage: Improving on CPAP (CPAP given)']);
});

test('PT008: the seizure stops 2 minutes after the first benzodiazepine, even one given early', async ({ page }) => {
  await openController(page);
  await run(page, 'PT008');
  await seconds(page, 365);
  await expect(page.getByTestId('stage-current')).toHaveText('Generalised seizure');
  await seconds(page, 30);
  await give(page, 'MidazolamBuccal');
  await seconds(page, 110);
  await expect(page.getByTestId('stage-current')).toHaveText('Generalised seizure');
  await seconds(page, 15);
  await expect(page.getByTestId('stage-current')).toHaveText('Post-ictal');
  await expect(page.getByTestId('stage-note')).toContainText('right 4 mm, left 3 mm');

  // A benzodiazepine given before the seizure: it stops 2 minutes into the seizure
  await page.getByRole('button', { name: 'Finish' }).first().click(); await page.getByTestId('end-debrief').click();
  await expect(page.getByText('Simulation Complete')).toBeVisible();
  await page.getByRole('button', { name: 'Exit to Menu' }).first().click();
  await run(page, 'PT008');
  await seconds(page, 30);
  await give(page, 'Lorazepam');
  await seconds(page, 335);
  await expect(page.getByTestId('stage-current')).toHaveText('Generalised seizure');
  await seconds(page, 125);
  await expect(page.getByTestId('stage-current')).toHaveText('Post-ictal');
});

test('PT009: Hold stops the automatic move, Go now and Any stage move at once, blood ends it', async ({ page }) => {
  await openController(page);
  await run(page, 'PT009');
  await page.getByTestId('stage-hold').click();
  await expect(page.getByTestId('stage-hold')).toHaveText('Held');
  await seconds(page, 200);
  await expect(page.getByTestId('stage-current')).toHaveText('Compensated haemorrhagic shock');
  await page.getByTestId('stage-hold').click();
  await seconds(page, 5);
  await expect(page.getByTestId('stage-current')).toHaveText('Worsening shock');
  // the harder version is only ever chosen by hand
  await page.getByTestId('stage-pick').selectOption('noresponse');
  await page.getByTestId('stage-pick-go').click();
  await expect(page.getByTestId('stage-current')).toHaveText('Harder version: no response to blood');
  await page.getByTestId('stage-pick').selectOption('worse');
  await page.getByTestId('stage-pick-go').click();
  await expect(page.getByTestId('stage-current')).toHaveText('Worsening shock');
  await page.getByTestId('stage-go').first().click();
  await expect(page.getByTestId('stage-current')).toHaveText('Responding to blood');
  const logs = await stageLogs(page);
  expect(logs[0]).toMatch(/^Stage: Worsening shock \(03:00 in this stage\)$/);
  expect(logs.slice(1)).toEqual(['Stage: Harder version: no response to blood (facilitator)', 'Stage: Worsening shock (facilitator)', 'Stage: Responding to blood (facilitator)']);
  // facilitator-only: nothing about stages reaches the patient's screens
  const code = await E(page, () => localStorage.getItem('wmebem_session_id'));
  const live = JSON.stringify(await E(page, (c) => window.__fakeRtdb.get(`sessions/${c}`), code) || {});
  expect(live).not.toContain('Harder version');
});

test('PA039: apnoea only after prostaglandin and 8 minutes; better once ventilated with it running', async ({ page }) => {
  await openController(page);
  await run(page, 'PA039');
  await seconds(page, 500);
  await expect(page.getByTestId('stage-current')).toHaveText('Shock as the duct closes');
  await give(page, 'Prostin');
  await seconds(page, 5);
  await expect(page.getByTestId('stage-current')).toHaveText('Apnoea from prostaglandin');
  await give(page, 'Bagging');
  await expect(page.getByTestId('stage-current')).toHaveText('Ventilated, prostaglandin running');
});

test('AM025: the stage follows the simulator\'s own adenosine conversion, never forces it', async ({ page }) => {
  test.setTimeout(120000);
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Adult Medical', exact: true }).click();
  await page.locator('div.justify-between', { hasText: 'SVT (Adult)' }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await openRightColumn(page);
  await pressStart(page);
  await expect(page.getByTestId('stage-proposed')).toContainText("simulator's own teaching figures");
  // adenosine that fails: still SVT, still the first stage
  await E(page, () => { Math.random = () => 0.99; window.__simEngine.applyIntervention('IV Access'); window.__simEngine.applyIntervention('Adenosine'); });
  // the simulator decides about 12 s (real seconds while running) after the push
  await page.waitForTimeout(15000);
  expect(await E(page, () => window.__simEngine.state.rhythm)).toBe('SVT');
  await expect(page.getByTestId('stage-current')).toHaveText('SVT, stable');
  // adenosine that works: the monitor shows sinus rhythm and the stage follows
  await E(page, () => { Math.random = () => 0.01; window.__simEngine.applyIntervention('Adenosine'); });
  await expect.poll(() => E(page, () => window.__simEngine.state.rhythm), { timeout: 20000 }).toBe('Sinus Rhythm');
  await expect(page.getByTestId('stage-current')).toHaveText('Sinus rhythm');
});

test('the run sheet lists the stages, and scenarios without stages show no panel', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => !!window.RunAids && !!window.SimStages);
  const html = await E(page, () => window.RunAids.runSheetHtml(window.RunAids.exampleOf(window.ALL_SCENARIOS.find(x => x.id === 'PT009')), { example: true }));
  expect(html).toContain('Stages (the simulator moves through these by itself)');
  expect(html).toContain('Worsening shock when 03:00 in this stage');
  expect(html).toContain('HR 170, systolic BP 84, diastolic BP 50, RR 34');
  const plain = await E(page, () => window.RunAids.runSheetHtml(window.RunAids.exampleOf(window.ALL_SCENARIOS.find(x => x.id === 'AM040')), { example: true }));
  expect(plain).not.toContain('Stages (the simulator');
  await run(page, 'PT009');
  await E(page, () => {
    const base = window.ALL_SCENARIOS.find(x => x.id === 'AM040');
    window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: Object.assign({}, window.generatePatientFromTemplate(base, {}), { quickSim: false }) });
  });
  await expect.poll(() => E(page, () => window.__simEngine.state.scenario.id)).toBe('AM040');
  await expect(page.getByTestId('stage-panel')).toHaveCount(0);
});

test('triggers: the dose that entered a stage is not also "given here"; arrest-bar CPR counts as active', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => window.SimStages && window.SimStages.met);
  const r = await E(page, () => {
    const S = window.SimStages;
    const c = (events, extra) => ({ now: 20, enteredAt: 10, enteredSeq: 1, inStage: 10, events, active: [], vitals: {}, inArrest: false, ...extra });
    return {
      entryDoseOnly: S.met({ to: 'x', givenHere: ['Midazolam'] }, c([{ k: 'Midazolam', at: 10, i: 1 }])),
      secondDose: S.met({ to: 'x', givenHere: ['Midazolam'] }, c([{ k: 'Midazolam', at: 10, i: 1 }, { k: 'Midazolam', at: 10, i: 2 }])),
      oldEventsNoSeq: S.met({ to: 'x', givenHere: ['Midazolam'] }, c([{ k: 'Midazolam', at: 12 }], { enteredSeq: undefined })),
      cprFlag: S.activeNow({ activeInterventions: new Set(['Oxygen']), cprInProgress: true }),
      noCpr: S.activeNow({ activeInterventions: ['Oxygen'], cprInProgress: false })
    };
  });
  expect(r.entryDoseOnly).toBe(false);
  expect(r.secondDose).toBe(true);
  expect(r.oldEventsNoSeq).toBe(true);
  expect(r.cprFlag).toEqual(['Oxygen', 'CPR']);
  expect(r.noCpr).toEqual(['Oxygen']);
});

test('in a cardiac arrest the stage panel sits under the arrest controls, folded to one line until opened', async ({ page }) => {
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Cardiac Arrest', exact: true }).click();
  await page.locator('div.justify-between', { hasText: 'Adult - PEA Arrest' }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await openRightColumn(page);
  const panel = page.getByTestId('stage-panel');
  await expect(panel).toHaveCount(1);
  await expect(panel).toHaveAttribute('data-folded', 'true');
  await expect(panel.getByTestId('stage-note')).toHaveCount(0);
  await panel.getByTestId('stage-unfold').click();
  await expect(panel).toHaveAttribute('data-folded', 'false');
  await expect(panel.getByTestId('stage-note')).toBeVisible();
  // below the ARREST button, not above it
  const arrestY = (await page.getByRole('button', { name: /^Choose an arrest rhythm/ }).boundingBox()).y;
  expect((await panel.boundingBox()).y).toBeGreaterThan(arrestY);
});

test('a shock from the defib counts as "Defib given": the VF arrest stage moves to ROSC when the pulse comes back', async ({ page }) => {
  // Played on the live site 27 Dec 2026: real shocks (deliverShock) never added the 'Defib' intervention,
  // so CA_A01 reached ROSC and its stage stayed on "Shockable arrest" unless the Defib tile was tapped.
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Cardiac Arrest', exact: true }).click();
  await page.locator('div.justify-between', { hasText: 'Adult - VF Arrest' }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await openRightColumn(page);
  await pressStart(page);
  await expect(page.getByTestId('stage-panel')).toHaveCount(1);
  await seconds(page, 10);
  // A first shock converts by chance about 1 time in 7, which moved the stage early and failed this
  // test at random. Pin the dice so this shock fails; the pulse comes back with triggerROSC below.
  await E(page, () => { Math.random = () => 0.99; window.__simEngine.deliverShock(150, 'test'); });
  await page.waitForFunction(() => (window.__simEngine.state.defib.shockCount || 0) >= 1);
  await seconds(page, 5);
  expect((await stageLogs(page)).length).toBe(0);
  expect(await E(page, () => (window.__simEngine.state.interventionCounts || {}).Defib || 0)).toBe(0);
  await E(page, () => window.__simEngine.triggerROSC());
  await seconds(page, 10);
  await expect.poll(() => stageLogs(page)).toEqual([expect.stringMatching(/^Stage: ROSC/)]);
});
