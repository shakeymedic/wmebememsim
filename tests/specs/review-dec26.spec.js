// Fixes from the 26 December 2026 reviews (docs/perplexity-review-astra.md F01-F15 and
// docs/perplexity-security-neon.md 1-10). Each test failed on the code before its fix.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, openRightColumn, pressStart, expect } = require('./helpers');

// The folder this run tests: dist/ and the source files beside it (EMSIM_ROOT lets the same tests run
// against another copy of the project).
const ROOT = process.env.EMSIM_ROOT || path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const E = (page, fn, arg) => page.evaluate(fn, arg);
const UID = 'uid_a_learner_example_org';
const mine = (page, uid = UID) => E(page, u => window.__fakeRtdb.get(`userScenarios/${u}`), uid);
async function signIn(page, email = 'a.learner@example.org') {
  await page.getByRole('button', { name: /^Sign in$/ }).first().click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('button', { name: /^Your account/ })).toBeVisible();
}
async function signOut(page) {
  await page.getByRole('button', { name: /^Your account/ }).click();
  await page.getByRole('button', { name: /Sign out/ }).click();
  await expect(page.getByRole('button', { name: /^Sign in$/ }).first()).toBeVisible();
}
const openMine = (page) => page.getByRole('button', { name: 'My scenarios', exact: true }).click();
const row = (page, title) => page.locator('div.justify-between', { hasText: title }).first();
const title = (page) => page.getByPlaceholder('Scenario Title');
const save = (page) => page.getByRole('button', { name: 'Save', exact: true }).click();
const snapshot = (page) => E(page, () => { try { return JSON.parse(localStorage.getItem('wmebem_sim_state')); } catch (e) { return null; } });
async function resume(page) {
  await page.reload();
  await expect(page.getByText('Resume Previous?')).toBeVisible();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect.poll(() => E(page, () => !!(window.__simEngine && window.__simEngine.state.scenario))).toBe(true);
}
// A scenario that starts in cardiac arrest: the arrest bar is on screen (Quick Sim has none)
async function runArrest(page) {
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Cardiac Arrest', exact: true }).click();
  await row(page, 'Adult - PEA Arrest').getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await pressStart(page);
  await expect(page.getByTestId('arrest-bar')).toBeVisible();
}
async function seconds(page, n) {
  for (let i = 0; i < n; i += 5) {
    await E(page, (k) => { for (let j = 0; j < k; j++) window.__simEngine.dispatch({ type: 'TICK_TIME' }); }, Math.min(5, n - i));
    await page.waitForTimeout(10);
  }
}

// ---- Scenarios an account keeps ------------------------------------------------------------------
const FULL = {
  id: 'CUST_77', title: 'Septic adult', category: 'Medical', sex: 'Female', patientName: 'Test Patient', patientAge: 60, savedAt: 1,
  patientProfileTemplate: 'A 60 year old.', profile: 'A 60 year old.', presentingComplaint: 'Fever and confusion', weight: 52, wt: 52,
  pmh: ['COPD'], dhx: ['Nil'], allergies: ['NKDA'], difficulty: 'Advanced',
  vitals: { hr: 118, bpSys: 88, bpDia: 41, rr: 26, spO2: 91, temp: 39.1, gcs: 14, bm: 12.4 },
  chestXray: { findings: 'Right lower lobe consolidation' }, evolution: { improved: { vitals: { hr: 95 } } },
  instructorBrief: { progression: 'Improves with fluids', interventions: ['Antibiotics'], learningObjectives: ['Sepsis'] },
  learningObjectives: ['Sepsis'], ecg: { type: 'Sinus Tachycardia', findings: 'Sinus tachycardia, no ischaemia' }
};

test('F02: editing a saved scenario keeps everything the Builder does not show', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await E(page, ([u, s]) => window.__fakeRtdb.set(`userScenarios/${u}/${s.id}`, s), [UID, FULL]);
  await signIn(page);
  await openMine(page);
  await row(page, 'Septic adult').getByRole('button', { name: 'Edit' }).click();
  await title(page).fill('Septic adult v2');
  await save(page);
  await expect(page.getByText('Saved "Septic adult v2" to your account.')).toBeVisible();
  const { savedAt, ...stored } = (await mine(page)).CUST_77;
  const { savedAt: _, ...was } = FULL;
  expect(stored).toEqual({ ...was, title: 'Septic adult v2' });
  expect(errors).toEqual([]);
});

test('F03: a device scenario that differs from the account\'s is kept, and can be added as a copy', async ({ page }) => {
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('wmebem_custom_scenarios', JSON.stringify([
      { id: 'CUST_1', title: 'Newer on this device', category: 'Medical', patientAge: 50 }, { id: 'CUST_2', title: 'Only here', category: 'Medical', patientAge: 50 }]));
  });
  await openController(page);
  await E(page, (u) => window.__fakeRtdb.set(`userScenarios/${u}/CUST_1`, { id: 'CUST_1', title: 'Older in the account', category: 'Medical', savedAt: 1 }), UID);
  await signIn(page);
  await openMine(page);
  const device = page.getByTestId('device-scenarios');
  await expect(row(page, 'Older in the account')).toBeVisible();
  await device.getByRole('button', { name: 'Add to my account' }).click();
  await expect.poll(async () => Object.keys(await mine(page)).sort()).toEqual(['CUST_1', 'CUST_2']);
  const left = JSON.parse(await E(page, () => localStorage.getItem('wmebem_custom_scenarios')) || '[]');
  expect(left.map(s => s.title)).toEqual(['Newer on this device']);
  await expect(page.getByTestId('device-conflicts')).toContainText('Newer on this device');
  await device.getByRole('button', { name: 'Add as copies' }).click();
  await expect(page.getByTestId('device-scenarios')).toHaveCount(0);
  expect(Object.values(await mine(page)).map(s => s.title).sort()).toEqual(['Newer on this device (from this device)', 'Older in the account', 'Only here']);
  expect(errors).toEqual([]);
});

test('F09: a save confirmed late does not clear what was typed meanwhile', async ({ page }) => {
  await openController(page);
  await signIn(page);
  await openMine(page);
  await page.getByRole('button', { name: 'Builder', exact: true }).click();
  await title(page).fill('First version');
  await E(page, () => {
    const real = window.UserScenarios.save;
    window.UserScenarios.save = (...a) => new Promise(r => { window.__confirm = r; }).then(() => real.apply(window.UserScenarios, a));
  });
  await save(page);
  await title(page).fill('First version, still typing');
  await E(page, () => window.__confirm());
  await expect.poll(async () => Object.values(await mine(page) || {}).map(s => s.title)).toEqual(['First version']);
  await page.waitForTimeout(500);
  await expect(title(page)).toHaveValue('First version, still typing');
  await expect(page.getByText(/is still here and is not saved yet/).first()).toBeVisible();
  // Saving again updates the same scenario
  await E(page, () => { const s = window.UserScenarios.save; window.UserScenarios.save = (...a) => { const p = s(...a); window.__confirm(); return p; }; });
  await save(page);
  await expect.poll(async () => Object.values(await mine(page) || {}).map(s => s.title)).toEqual(['First version, still typing']);
});

test('F10: what is in the Builder comes back after a same-window Google sign-in', async ({ page }) => {
  await openController(page);
  await openMine(page);
  await page.getByRole('button', { name: 'Builder', exact: true }).click();
  await title(page).fill('Half-written case');
  await page.getByTestId('builder-save-note').getByRole('button', { name: 'Sign in' }).click();
  await E(page, () => { window.__fakeGooglePopup = 'blocked'; localStorage.setItem('fakeGoogleRedirectEmail', 'same.window@example.org'); });
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('button', { name: 'Sign in with Google in this window' }).click();
  await expect(page.getByRole('button', { name: /^Your account/ })).toBeVisible({ timeout: 15000 });
  await expect(title(page)).toHaveValue('Half-written case');
  expect(await E(page, () => sessionStorage.getItem('emsim.builderDraft'))).toBeNull();
});

test('F11: editing a scenario imported under its own id updates it, not a second copy', async ({ page }) => {
  await openController(page);
  await E(page, (u) => window.__fakeRtdb.set(`userScenarios/${u}/SEPSIS_A`, { id: 'SEPSIS_A', title: 'Imported sepsis', category: 'Medical', patientAge: 50, sex: 'Male', savedAt: 1 }), UID);
  await signIn(page);
  await openMine(page);
  await row(page, 'Imported sepsis').getByRole('button', { name: 'Edit' }).click();
  await title(page).fill('Imported sepsis v2');
  await save(page);
  await expect(page.getByText('Saved "Imported sepsis v2" to your account.')).toBeVisible();
  const all = await mine(page);
  expect(Object.keys(all)).toEqual(['SEPSIS_A']);
  expect(all.SEPSIS_A.title).toBe('Imported sepsis v2');
  await row(page, 'Imported sepsis v2').getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('button', { name: 'Start Scenario' })).toBeVisible();
});

// ---- Resuming a run ------------------------------------------------------------------------------
test('F04: reading another scenario\'s briefing does not replace the run waiting to be resumed', async ({ page }) => {
  test.setTimeout(60000);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await expect.poll(async () => ((await snapshot(page)) || {}).runId, { timeout: 15000 }).toBeTruthy();
  const first = (await snapshot(page)).runId;
  await page.reload();
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: 'Adult Medical', exact: true }).click();
  await row(page, 'Anaphylaxis (Adult)').getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('button', { name: 'Start Scenario' })).toBeVisible();
  await E(page, () => window.__simEngine.addLogEntry('Reading the briefing', 'system'));
  await page.waitForTimeout(6500);   // the snapshot is written every 5 s
  expect((await snapshot(page)).runId).toBe(first);
  // Once it is opened, the new run is the one kept
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await expect.poll(async () => (await snapshot(page)).runId, { timeout: 15000 }).not.toBe(first);
});

test('F05: bag-mask ventilation given before START still acts after a reload, and comes off cleanly', async ({ page }) => {
  test.setTimeout(90000);
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  const rr = () => E(page, () => window.__simEngine.state.baseVitals.rr);
  const has = () => E(page, () => window.__simEngine.state.activeInterventions.has('Bagging'));
  await E(page, () => window.__simEngine.manualUpdateVital('rr', 4));
  await E(page, () => { window.__simEngine.applyIntervention('Bagging'); window.__simEngine.applyIntervention('AdrenalineIV'); });
  await expect.poll(async () => (((await snapshot(page)) || {}).activeInterventions || []).includes('Bagging'), { timeout: 15000 }).toBe(true);
  const before = await rr();
  const doses = () => E(page, () => window.__simEngine.state.interventionCounts.AdrenalineIV);
  expect(await doses()).toBe(1);
  await resume(page);
  expect(await has()).toBe(true);
  expect(await rr()).toBe(before);
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await expect.poll(rr).not.toBe(before);
  const bagged = await rr();
  expect(await doses()).toBe(1);          // not given a second time
  expect(await E(page, () => window.__simEngine.state.log.filter(l => /^Given before START, acting from now/.test(l.msg)).length)).toBe(1);

  // Reload again while it is on: taking it off then restores the patient's own rate
  await expect.poll(async () => { const s = await snapshot(page); return s && s.baseVitals && s.baseVitals.rr; }, { timeout: 15000 }).toBe(bagged);
  await resume(page);
  await E(page, () => window.__simEngine.dispatch({ type: 'REMOVE_INTERVENTION', payload: 'Bagging' }));
  await expect.poll(rr).toBe(before);
  expect(errors).toEqual([]);
});

test('F05: a shock given before START is still waiting after a reload', async ({ page }) => {
  test.setTimeout(60000);
  await openController(page);
  await startQuickSim(page);
  await E(page, () => { window.__simEngine.changeRhythm('VF', 'test'); window.__simEngine.deliverShock(150, 'test'); });
  await expect.poll(async () => (((await snapshot(page)) || {}).log || []).some(l => /recorded before START/.test(l.msg)), { timeout: 15000 }).toBe(true);
  await resume(page);
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await expect.poll(() => E(page, () => window.__simEngine.state.log.some(l => /acting from now: shock 150J/.test(l.msg)))).toBe(true);
});

test('F13: a blood gas on the analyser still arrives after a reload', async ({ page }) => {
  test.setTimeout(60000);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await E(page, () => { window.__simEngine.setGasDelaySeconds(25); window.__simEngine.requestGas('VBG'); });
  const wait = () => E(page, () => !!(window.__simEngine.state.pendingGases || {}).VBG);
  const shown = () => E(page, () => window.__simEngine.state.log.some(l => /VBG Result Available/.test(l.msg)));
  await expect.poll(async () => (((await snapshot(page)) || {}).log || []).some(l => /VBG|enous/.test(l.msg)), { timeout: 15000 }).toBe(true);
  await resume(page);
  expect(await wait()).toBe(true);
  expect(await shown()).toBe(false);
  await expect.poll(shown, { timeout: 30000 }).toBe(true);
  expect(await wait()).toBe(false);
});

test('F14: the next-shock rhythm and the time of a shock at 00:00 survive a reload', async ({ page }) => {
  test.setTimeout(60000);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await E(page, () => window.__simEngine.pause());
  await E(page, () => {
    const S = window.__simEngine;
    S.changeRhythm('VF', 'test');
    S.setQueuedRhythm('Asystole');
  });
  await page.waitForTimeout(5500);
  expect((await snapshot(page)).queuedRhythm).toBe('Asystole');
  // A shock in the first second is recorded as 0, which must not be read as "none"
  await page.addInitScript(() => {
    try { const s = JSON.parse(localStorage.getItem('wmebem_sim_state')); if (s && s.arrest) { s.arrest.shocks = 1; s.arrest.lastShock = 0; localStorage.setItem('wmebem_sim_state', JSON.stringify(s)); } } catch (e) {}
  });
  await resume(page);
  const after = await E(page, () => ({ q: window.__simEngine.state.queuedRhythm, last: window.__simEngine.state.arrest.lastShock }));
  expect(after).toEqual({ q: 'Asystole', last: 0 });
});

// ---- Undo ----------------------------------------------------------------------------------------
test('F06: an undone adenosine dose does not convert the SVT later; an earlier dose still can', async ({ page }) => {
  test.setTimeout(60000);
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await E(page, () => { Math.random = () => 0; window.__simEngine.changeRhythm('SVT', 'test'); });
  const rhythm = () => E(page, () => window.__simEngine.state.rhythm);
  await E(page, () => { const S = window.__simEngine; const t = S.state.time; S.applyIntervention('Adenosine'); S.undoIntervention('Adenosine', t); });
  await page.waitForTimeout(16000);
  expect(await rhythm()).toMatch(/SVT|Supraventricular/);
  await E(page, () => { const S = window.__simEngine; S.applyIntervention('Adenosine'); });
  await page.waitForTimeout(1200);
  await E(page, () => { const S = window.__simEngine; const t = S.state.time; S.applyIntervention('Adenosine'); S.undoIntervention('Adenosine', t); });
  await expect.poll(rhythm, { timeout: 20000 }).not.toMatch(/SVT|Supraventricular/);
  expect(errors).toEqual([]);
});

test('F06: undoing 1 mg IV adrenaline given to a patient with a pulse takes its surge away too', async ({ page }) => {
  await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  const drugs = () => E(page, () => (window.__simEngine.state.activeDrugs || []).map(d => d.key).filter(k => /^AdrenalineIV/.test(k)).sort());
  const since = await E(page, () => { const S = window.__simEngine; const t = S.state.time; S.applyIntervention('AdrenalineIV'); return t; });
  await expect.poll(drugs).toEqual(['AdrenalineIV', 'AdrenalineIVOverdose']);
  await E(page, (t) => window.__simEngine.undoIntervention('AdrenalineIV', t), since);
  await expect.poll(drugs).toEqual([]);
});

test('F07: an undone dose does not move the patient to the next stage', async ({ page }) => {
  await openController(page);
  await page.waitForFunction(() => Array.isArray(window.ALL_SCENARIOS) && !!window.SimStages);
  const found = await E(page, () => {
    for (const s of window.ALL_SCENARIOS) for (const n of (((s.stages || [])[0] || {}).next || [])) {
      if (s.stages[0].next.some(x => x.after > 0 && x.after < n.givenFor + 60)) continue;   // time moves it on first
      const k = (n.given || []).find(x => window.INTERVENTIONS[x] && window.INTERVENTIONS[x].type !== 'continuous');
      if (k && n.givenFor > 0) return { id: s.id, title: s.title, k, after: n.givenFor, first: s.stages[0].id };
    }
    return null;
  });
  expect(found).toBeTruthy();
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByLabel(/^Search the scena/).fill(found.title);
  await row(page, found.title).getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await openRightColumn(page);
  await pressStart(page);
  await expect(page.getByTestId('stage-panel')).toBeVisible();
  const stages = () => E(page, () => window.__simEngine.state.log.filter(l => /^Stage: /.test(l.msg)).length);
  await page.waitForTimeout(300);
  const was = await stages();
  await E(page, (k) => { window.__simEngine.applyIntervention(k); }, found.k);
  await page.waitForTimeout(300);
  await E(page, (k) => window.__simEngine.undoIntervention(k, 0), found.k);
  await page.waitForTimeout(300);
  await seconds(page, found.after + 10);
  expect(await stages()).toBe(was);
});

test('F08: an undone adrenaline dose leaves the arrest bar and the CPR feedback', async ({ page }) => {
  await openController(page);
  await runArrest(page);
  const bar = page.getByTestId('arrest-bar-adrenaline');
  await bar.click();
  await expect(bar).toContainText(/^Adrenaline1 /);
  await bar.click();
  await expect(bar).toContainText(/^Adrenaline2 /);
  await page.getByTestId('undo-last').click();
  await expect(bar).toContainText(/^Adrenaline1 /);
  // The tile's minus
  await E(page, () => window.__simEngine.dispatch({ type: 'DECREMENT_INTERVENTION', payload: 'AdrenalineIV' }));
  await expect(bar).toContainText('none yet');
  // The debrief's CPR feedback counts none of them
  await seconds(page, 10);
  await page.getByRole('button', { name: 'Finish' }).click();
  const doses = await E(page, () => { const s = window.__simEngine.state; return window.CprMetrics.compute(s.history, s.log).adrenalineDoses; });
  expect(doses).toBe(0);
  const logs = await E(page, () => window.__simEngine.state.log.filter(l => l.dose === 'AdrenalineIV').map(l => [!!l.withdrawn, /\(taken back\)$/.test(l.msg)]));
  expect(logs).toEqual([[true, true], [true, true]]);
});

// ---- Layout --------------------------------------------------------------------------------------
for (const width of [320, 360]) {
  test(`F15: the arrest bar's names do not run into each other at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await openController(page);
    await runArrest(page);
    const over = await E(page, () => Array.from(document.querySelectorAll('[data-testid="arrest-bar"] button')).flatMap(b => {
      const box = b.getBoundingClientRect();
      return Array.from(b.querySelectorAll('span')).filter(s => {
        const r = document.createRange(); r.selectNodeContents(s); const t = r.getBoundingClientRect();
        return t.left < box.left - 0.5 || t.right > box.right + 0.5;
      }).map(s => s.textContent);
    }));
    expect(over).toEqual([]);
  });
}

// ---- Offline copy --------------------------------------------------------------------------------
test('F12: an update missing an essential file is not installed; a missing picture does not stop it', async () => {
  const install = async (missing) => {
    const stores = { 'emsim-app-old': new Map([['index.html', 1]]) };
    const caches = {
      open: async (n) => { const m = stores[n] = stores[n] || new Map(); return { add: async (u) => { if (missing.includes(u)) throw new Error('404 ' + u); m.set(u, 1); } }; },
      delete: async (n) => delete stores[n], keys: async () => Object.keys(stores)
    };
    const on = {};
    const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim: async () => {} }, location: { origin: 'http://localhost' } };
    vm.runInNewContext(read('sw-shared.js'), { self, caches, URL, Promise, Error });
    self.installServiceWorker('app', 'new', ['./', 'index.html', 'data/engine.js', 'assets/app.css', 'images/a.png', 'guides/x.html']);
    let ok = true;
    await new Promise(done => on.install({ waitUntil: (p) => p.catch(() => { ok = false; }).then(done) }));
    return { ok, caches: Object.keys(stores).sort() };
  };
  expect(await install(['data/engine.js'])).toEqual({ ok: false, caches: ['emsim-app-old'] });
  expect(await install(['images/a.png', 'guides/x.html'])).toEqual({ ok: true, caches: ['emsim-app-new', 'emsim-app-old'] });
  expect((await install([])).ok).toBe(true);
});

// ---- Security review -----------------------------------------------------------------------------
test('security 2: the feedback form says who can read the answers', async ({ page }) => {
  await openController(page);
  await page.goto('/?feedback=K7PQ3M');
  await expect(page.getByTestId('feedback-form')).toContainText('anyone else who has this session\'s code');
});

test('security 4: the published site holds no reports or test output', async () => {
  const top = fs.readdirSync(path.join(ROOT, 'dist'));
  expect(top.filter(n => /^(docs|tests?|test-results|scripts|node_modules|README.*|.*\.md|\.git.*)$/.test(n))).toEqual([]);
  expect(read('dist/sw.js')).not.toMatch(/"(docs|test-results)\//);
});

test('security 5: signing out clears this account\'s notes and puts its team code aside', async ({ page }) => {
  await openController(page);
  await signIn(page);
  await openMine(page);
  await page.getByTestId('team-make').click();
  const code = await E(page, () => localStorage.getItem('emsim.teamCode'));
  await E(page, () => { localStorage.setItem('wmebem_debrief_notes_run1', 'free text'); localStorage.setItem('emsim.team.run1', '{}'); });
  await signOut(page);
  const kept = () => E(page, () => ['emsim.teamCode', 'wmebem_debrief_notes_run1', 'emsim.team.run1'].map(k => localStorage.getItem(k)));
  expect(await kept()).toEqual([null, null, null]);
  // The next person here has no team; the first gets theirs back
  await signIn(page, 'b.learner@example.org');
  await expect(page.getByTestId('team-make')).toBeVisible();
  await signOut(page);
  await signIn(page);
  await expect(page.getByTestId('team-code')).toHaveText(code);
});

test('security 6: the account deletion page lists team-library scenarios', async ({ page }) => {
  await page.goto('/delete-account.html');
  await expect(page.locator('ul').filter({ hasText: 'My scenarios' })).toContainText('team library');
});

// Security 7 (a course image leaves the session) is in course-scenarios.spec.js, with the course data it needs.

test('security 8: a scenario\'s link is clickable only when it is a web address', async ({ page }) => {
  await openController(page);
  await E(page, (u) => window.__fakeRtdb.set(`userScenarios/${u}/CUST_5`, { id: 'CUST_5', title: 'Shared case', category: 'Medical', patientAge: 40, savedAt: 1,
    learningLinks: [{ label: 'Bad link', url: 'javascript:alert(1)' }, { label: 'Good link', url: 'https://www.resus.org.uk/' }] }), UID);
  await signIn(page);
  await openMine(page);
  await row(page, 'Shared case').getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('button', { name: 'Start Scenario' })).toBeVisible();
  await expect(page.getByText('Good link').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Good link' }).first()).toHaveAttribute('href', 'https://www.resus.org.uk/');
  await expect(page.getByRole('link', { name: 'Bad link' })).toHaveCount(0);
  expect(await page.locator('a[href^="javascript:"]').count()).toBe(0);
});

test('security 9: the site\'s headers are strict, and the app still runs with them', async ({ page }) => {
  const errors = trackErrors(page);
  const refused = [];
  page.on('console', m => { if (/Content Security Policy|Permissions[- ]Policy/i.test(m.text())) refused.push(m.text()); });
  const headers = Object.fromEntries([...read('netlify.toml').matchAll(/^\s{4}([A-Z][\w-]+) = "(.*)"$/gm)].map(m => [m[1], m[2]]));
  expect(headers['Strict-Transport-Security']).toBe('max-age=31536000');
  expect(headers['Permissions-Policy']).toContain('camera=()');
  for (const d of ['frame-ancestors', "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) expect(headers['Content-Security-Policy']).toContain(d);
  await page.route(/localhost:\d+\/(index\.html)?(\?.*)?$/, async r => { const res = await r.fetch(); await r.fulfill({ response: res, headers: { ...res.headers(), ...headers } }); });
  await openController(page);
  await signIn(page);
  await startQuickSim(page);
  await pressStart(page);
  expect(refused).toEqual([]);
  expect(errors).toEqual([]);
});

test('security 10: the defib page asks no other site for its font, and still uses it', async ({ page }) => {
  const outside = [];
  page.on('request', r => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  await page.goto('/defib/index.html');
  await expect(page.locator('#zollDevice')).toBeVisible();
  expect(await E(page, async () => (await document.fonts.load("16px 'Share Tech Mono'")).length)).toBe(1);
  expect(outside.filter(u => /google|gstatic/.test(u) && /font/.test(u))).toEqual([]);
});
