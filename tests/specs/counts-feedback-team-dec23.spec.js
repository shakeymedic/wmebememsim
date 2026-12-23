// December 2026: anonymous usage counts, the optional learner feedback QR on the debrief, and the
// shared team library (data/screens/runaids.js, data/screens/teamlib.js). The database rules for
// all three are tested in tests/rules.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const E = (page, fn, arg) => page.evaluate(fn, arg);
const finish = async (page) => { await page.getByRole('button', { name: 'Finish' }).first().click(); await page.getByTestId('end-debrief').click(); await expect(page.getByText('Simulation Complete')).toBeVisible(); };

test('usage counts: known names only, once per run, by category and age, never when the browser opts out', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  const out = await E(page, () => {
    const written = [];
    const real = window.firebase.database;
    const fake = () => ({ ref: (p) => ({ set: (v) => { written.push([p, v]); return Promise.resolve(); } }) });
    fake.ServerValue = { increment: (n) => ({ inc: n }) };
    window.firebase.database = fake;
    const R = window.RunAids;
    const res = {
      unknown: R.countUsage('made_up'),
      first: R.countUsage('runsheet_printed', 'AM001'),
      again: R.countUsage('runsheet_printed', 'AM001'),
      other: R.countUsage('runsheet_printed', 'AM002'),
      cats: [R.catCounter('Obstetrics & Gynae'), R.catCounter('Cardiac Arrest'), R.catCounter('Quick Sim'), R.catCounter(undefined)]
    };
    R.countRunStart({ category: 'Trauma', patientAge: 7 }, 'run-x');
    R.countRunStart({ category: 'Trauma', patientAge: 7 }, 'run-x');      // same run: nothing more
    localStorage.setItem('emsim.noCounts', '1');
    res.optedOut = R.countUsage('plan_printed');
    localStorage.removeItem('emsim.noCounts');
    window.firebase.database = real;
    res.written = written.map(w => w[0].replace(/^stats\/usage\/\d{4}-\d\d-\d\d\//, ''));
    res.values = written.map(w => w[1]);
    return res;
  });
  expect(out.unknown).toBeNull();
  expect(out.first).toMatch(/^stats\/usage\/\d{4}-\d\d-\d\d\/runsheet_printed$/);
  expect(out.again).toBeNull();
  expect(out.cats).toEqual(['cat_obstetrics_gynae', 'cat_cardiac_arrest', 'cat_other', 'cat_other']);
  expect(out.optedOut).toBeNull();
  expect(out.written).toEqual(['runsheet_printed', 'runsheet_printed', 'run_started', 'cat_trauma', 'age_child']);
  expect(out.values.every(v => v && v.inc === 1)).toBe(true);
  // Every counter the page can send is allowed by the rules (and nothing else is)
  const rules = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'database.rules.json'), 'utf8');
  const allowed = rules.match(/\$counter\.matches\(\/\^\((run_started[^)]*)\)\$\/\)/)[1].split('|');
  expect(allowed.sort()).toEqual((await E(page, () => window.RunAids.USAGE.slice())).sort());
  expect(errors).toEqual([]);
});

test('learner feedback: off until asked; a phone scans the code, answers, and the debrief shows it', async ({ page, context }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await finish(page);
  const box = page.getByTestId('debrief-feedback');
  await expect(box).toBeVisible();
  await expect(page.getByTestId('feedback-qr')).toHaveCount(0);
  await page.getByTestId('feedback-toggle').click();
  await expect(page.getByTestId('feedback-qr').locator('svg')).toBeVisible();
  const code = await E(page, () => localStorage.getItem('wmebem_session_id'));
  const url = await E(page, (c) => window.RunAids.feedbackUrl(c), code);
  expect(url).toContain(`?feedback=${code}`);

  const phone = await context.newPage();
  const phoneErrors = trackErrors(phone);
  await phone.goto(url.replace(/^https?:\/\/[^/]+/, ''));
  await expect(phone.getByTestId('feedback-form')).toBeVisible();
  await expect(phone.getByTestId('feedback-send')).toBeDisabled();
  await phone.getByTestId('feedback-r4').click();
  await phone.getByTestId('feedback-good').fill('Clear <b>roles</b>');
  await phone.getByTestId('feedback-better').fill('More time for the debrief');
  await phone.getByTestId('feedback-send').click();
  await expect(phone.getByTestId('feedback-sent')).toBeVisible();
  // The phone did not become a controller (no session code put in its address, no welcome screen)
  expect(phone.url()).not.toContain('session=');
  await expect(phone.getByTestId('welcome')).toHaveCount(0);
  // Sending again from the same phone is not offered
  await phone.reload();
  await expect(phone.getByTestId('feedback-sent')).toBeVisible();

  await expect(page.getByTestId('feedback-summary')).toContainText('1 response, average usefulness 4.0 out of 5');
  await expect(page.getByTestId('feedback-comments')).toContainText('Clear <b>roles</b>');   // shown as text, not markup
  const stored = await E(page, (c) => window.__fakeRtdb.get(`sessions/${c}/feedback`), code);
  const entry = Object.values(stored)[0];
  expect(entry.r).toBe(4);
  expect(Object.keys(entry).sort()).toEqual(['at', 'better', 'good', 'r']);

  // A bad link says so
  await phone.goto('/?feedback=NOPE');
  await expect(phone.getByText('This feedback link is not complete')).toBeVisible();
  expect(errors).toEqual([]);
  expect(phoneErrors).toEqual([]);
});

test('team library: make a code, share a scenario, see a colleague\'s, copy it to mine', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByRole('button', { name: /^Sign in$/ }).first().click();
  await page.getByLabel('Email').fill('a.learner@example.org');
  await page.getByLabel('Password').fill('correct horse');
  await page.locator('form button[type=submit]').click();
  await page.getByRole('button', { name: 'My scenarios', exact: true }).click();
  const UID = 'uid_a_learner_example_org';
  await E(page, (u) => window.__fakeRtdb.set(`userScenarios/${u}/CUST_1`, { id: 'CUST_1', title: 'Our chest pain', savedAt: 1 }), UID);
  const lib = page.getByTestId('team-library');
  await expect(lib).toBeVisible();
  // Joining needs a well-formed code
  await page.getByTestId('team-join-code').fill('ABC');
  await expect(page.getByTestId('team-join')).toBeDisabled();
  await page.getByTestId('team-make').click();
  const code = (await page.getByTestId('team-code').textContent()).trim();
  expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/);
  expect(await E(page, () => localStorage.getItem('emsim.teamCode'))).toBe(code);

  await page.getByTestId('team-pick').selectOption('CUST_1');
  await page.getByTestId('team-share').click();
  await expect(page.getByTestId('team-note')).toContainText('is now in the team library');
  const shared = await E(page, (c) => window.__fakeRtdb.get(`teamLibrary/${c}/CUST_1`), code);
  expect(shared.by).toBe(UID);
  expect(shared.title).toBe('Our chest pain');
  await expect(page.getByTestId('team-row')).toContainText('Shared by you');

  // A colleague's scenario appears; it can be copied to My scenarios without the library fields
  await E(page, (c) => window.__fakeRtdb.set(`teamLibrary/${c}/CUST_9`, { id: 'CUST_9', title: 'Their sepsis', by: 'uid_someone_else', sharedAt: 2 }), code);
  const theirs = page.getByTestId('team-row').filter({ hasText: 'Their sepsis' });
  await expect(theirs).toContainText('Shared by a colleague');
  await expect(theirs.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await theirs.getByRole('button', { name: 'Copy to mine' }).click();
  await expect(page.getByTestId('team-note')).toContainText('copied to My scenarios');
  const copied = await E(page, (u) => window.__fakeRtdb.get(`userScenarios/${u}/CUST_9`), UID);
  expect(copied.title).toBe('Their sepsis');
  expect(copied.by).toBeUndefined();
  expect(errors).toEqual([]);
});
