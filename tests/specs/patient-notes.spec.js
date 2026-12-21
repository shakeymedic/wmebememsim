// Patient notes (data/notes.js, data/notes/*.js, data/screens/notesview.js): every built-in scenario
// has hand-written notes; the facilitator opens them from the toolbar, sees the Sim details too, and
// decides whether the team can open them on the patient screens.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const load = (page, id) => page.evaluate((sid) => {
  const base = window.ALL_SCENARIOS.find(x => x.id === sid);
  const sc = window.withPrehospitalKit(window.generatePatientFromTemplate(base, {}));
  window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: sc });
  return sc;
}, id);

test('the facilitator opens the notes for a scenario: pre-alert, ambulance record, triage, EPR and sim details', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  const sc = await load(page, 'AM002');
  await page.getByTestId('open-patient-notes').click();
  const box = page.getByTestId('patient-notes');
  await expect(box).toBeVisible();
  for (const t of ['pre', 'amb', 'tri', 'epr']) await expect(box.getByTestId(`notes-tab-${t}`)).toBeVisible();
  await expect(box.getByTestId('notes-doc')).toContainText('ASHICE');
  await box.getByTestId('notes-tab-amb').click();
  await expect(box.getByTestId('notes-doc')).toContainText(sc.patientName);
  await expect(box.getByTestId('notes-doc')).toContainText('999 ');
  await box.getByTestId('notes-tab-epr').click();
  await expect(box.getByTestId('notes-alerts')).toContainText('Penicillin');
  await page.screenshot({ path: '/tmp/notes/shot-epr.png' });
  // The scenario's history comes from the notes
  expect(sc.pmh.join(' ')).toContain('Mild cognitive impairment');
  expect(errors).toEqual([]);
});

test('a ward patient has the ward papers: SBAR call, obs chart with NEWS2, drug chart, operation note, ward notes', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  // The library has a Ward patients tile with the ward scenarios in it
  const wards = await page.evaluate(() => window.ALL_SCENARIOS.filter(s => s.category === 'Ward').map(s => s.id));
  expect(wards.length).toBeGreaterThanOrEqual(12);
  await startQuickSim(page);
  const sc = await load(page, 'WD001');
  expect(sc.setupKit).toEqual(expect.arrayContaining(['IV Access', 'Catheter']));
  await page.getByTestId('open-patient-notes').click();
  const box = page.getByTestId('patient-notes');
  await expect(box).toBeVisible();
  for (const t of ['sbar', 'obs', 'drugs', 'op', 'progress', 'epr']) await expect(box.getByTestId(`notes-tab-${t}`)).toBeVisible();
  // No ambulance or ED triage papers for a ward patient
  for (const t of ['pre', 'amb', 'tri']) await expect(box.getByTestId(`notes-tab-${t}`)).toHaveCount(0);
  await box.getByTestId('notes-tab-obs').click();
  await expect(box.getByTestId('notes-doc')).toContainText('NEWS2');
  await box.getByTestId('notes-tab-drugs').click();
  await expect(box.getByTestId('notes-doc')).toContainText('Enoxaparin');
  expect(errors).toEqual([]);
});
