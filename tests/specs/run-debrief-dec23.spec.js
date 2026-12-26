// Running and debriefing a session (December 2026): CPR numbers in the debrief (data/cprmetrics.js),
// system issues, timed prompts, run sheets, the session plan and the network check
// (data/screens/runaids.js).
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const E = (page, fn, arg) => page.evaluate(fn, arg);
const ticks = async (page, type, n) => { for (let i = 0; i < n; i++) await E(page, (t) => window.__simEngine.dispatch({ type: t }), type); };
const finish = async (page) => { await page.getByRole('button', { name: 'Finish' }).first().click(); await page.getByTestId('end-debrief').click(); await expect(page.getByText('Simulation Complete')).toBeVisible(); };
const load = (page, id) => page.evaluate((sid) => {
  const base = window.ALL_SCENARIOS.find(x => x.id === sid);
  const sc = window.withPrehospitalKit(window.generatePatientFromTemplate(base, {}));
  window.__simEngine.dispatch({ type: 'LOAD_SCENARIO', payload: sc });
  return sc;
}, id);

test('CPR numbers: hands-off time, CPR fraction, pauses and time to first compressions, shock and adrenaline', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  // The maths on its own, with a known record
  const m = await E(page, () => window.CprMetrics.compute([
    { time: 0, rhythm: 'Sinus Rhythm', cpr: 0 },
    { time: 10, rhythm: 'VF', cpr: 0 },          // arrest at 10
    { time: 25, rhythm: 'VF', cpr: 1 },          // compressions at 25 (15 s to start)
    { time: 145, rhythm: 'VF', cpr: 0 },         // 120 s of compressions, then a pause
    { time: 152, rhythm: 'VF', cpr: 0, shock: 1 },
    { time: 157, rhythm: 'VF', cpr: 1 },         // 12 s pause
    { time: 277, rhythm: 'VF', cpr: 0 },         // 120 s more
    { time: 281, rhythm: 'Sinus Rhythm', cpr: 0 },// ROSC after a 4 s rhythm check
    { time: 300, rhythm: 'Sinus Rhythm', cpr: 0 }
  ], [{ msg: 'IV Adrenaline administered (adult 1 mg; child 10 mcg/kg, max 1 mg; newborn 20 mcg/kg).', timeSeconds: 200 }]));
  expect(m.pulselessSeconds).toBe(271);
  expect(m.compressionSeconds).toBe(240);
  expect(m.timeToCompressions).toBe(15);
  expect(m.handsOffSeconds).toBe(16);
  expect(m.pauses.map(p => p.length)).toEqual([12, 4]);
  expect(m.longPauses).toBe(1);
  expect(m.longestPause).toBe(12);
  expect(m.stretches.map(s => s.length)).toEqual([120, 120]);
  expect(m.timeToShock).toBe(142);
  expect(m.timeToAdrenaline).toBe(190);
  expect(Math.round(m.cprFraction * 100)).toBe(89);
  // No arrest, no CPR card
  expect(await E(page, () => window.CprMetrics.compute([{ time: 0, rhythm: 'Sinus Rhythm' }, { time: 60, rhythm: 'Sinus Rhythm' }], []))).toBeNull();

  // A real run: the record keeps compressions and shocks to the second, and the debrief shows them
  await startQuickSim(page);
  await pressStart(page);
  await E(page, () => window.__simEngine.attachStandardMonitoring());
  await ticks(page, 'TICK_RECORD', 10);
  await E(page, () => window.__simEngine.triggerArrest('VF'));
  await ticks(page, 'TICK_RECORD', 3);
  await E(page, () => window.__simEngine.toggleCPR(true, 'test'));
  await ticks(page, 'TICK_RECORD', 20);
  await E(page, () => window.__simEngine.toggleCPR(false, 'test'));
  await ticks(page, 'TICK_RECORD', 4);
  // Keep it in VF after the shock, so the pause ends with compressions restarting
  await E(page, () => window.__simEngine.setQueuedRhythm('VF'));
  await E(page, () => window.__simEngine.deliverShock(150, 'test'));
  await ticks(page, 'TICK_RECORD', 2);
  await E(page, () => window.__simEngine.toggleCPR(true, 'test'));
  await ticks(page, 'TICK_RECORD', 10);
  const hist = await E(page, () => window.__simEngine.state.history.map(h => ({ cpr: h.cpr, shock: h.shock || 0 })));
  expect(hist.some(h => h.cpr === 1)).toBe(true);
  expect(hist.some(h => h.shock === 1)).toBe(true);
  await finish(page);
  const card = page.getByTestId('debrief-cpr');
  await expect(card).toBeVisible();
  await expect(card).toContainText('CPR fraction');
  await expect(card).toContainText('Time to first compressions');
  await expect(page.getByTestId('cpr-pauses')).toBeVisible();
  expect(errors).toEqual([]);
});

test('system issues: noted from the toolbar, listed in the debrief and the printed report', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await startQuickSim(page);
  await load(page, 'AM002');
  await pressStart(page);
  await page.getByTestId('open-issue').click();
  const win = page.getByTestId('issue-window');
  await expect(win).toBeVisible();
  await expect(page.getByTestId('issue-save')).toBeDisabled();
  await win.getByRole('button', { name: 'Equipment missing' }).click();
  await page.getByTestId('issue-text').fill('No paediatric bag-valve-mask on the trolley');
  await page.getByTestId('issue-save').click();
  await expect(win).toHaveCount(0);
  await expect(page.getByTestId('issues-count')).toHaveText('1');
  const last = await E(page, () => window.__simEngine.state.log.filter(l => l.type === 'issue').map(l => l.msg));
  expect(last).toEqual(['System issue (Equipment missing): No paediatric bag-valve-mask on the trolley']);
  await finish(page);
  const box = page.getByTestId('debrief-issues');
  await expect(box).toBeVisible();
  await expect(box).toContainText('Equipment missing');
  await expect(box).toContainText('No paediatric bag-valve-mask');
  const html = await E(page, () => window.RunAids.issuesReportHtml(window.__simEngine.state.log));
  expect(html).toContain('System issues to pass on');
  // Escaped in the report
  const esc = await E(page, () => window.RunAids.issuesReportHtml([{ type: 'issue', msg: 'System issue (Other): <img src=x>', simTime: '00:10' }]));
  expect(esc).toContain('&lt;img');
  // Team skills on the same debrief: rate one area, open the guide, and it reaches the report.
  const team = page.getByTestId('debrief-team');
  await expect(team).toBeVisible();
  await page.getByTestId('team-lead-4').click();
  await expect(page.getByTestId('team-lead-4')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('debrief-guide-toggle').click();
  await expect(page.getByTestId('debrief-guide')).toContainText('Feelings first');
  const teamHtml = await E(page, () => window.RunAids.teamReportHtml(window.__simEngine.state.runId));
  expect(teamHtml).toContain('Leadership and roles</td><td>Good');
  expect(errors).toEqual([]);
});

test('timed prompts: a facilitator pack stage pops up when due; your own prompts are kept for next time', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  // The bronchiolitis pack's stages become prompts at 3, 5, 8 and 11 minutes
  const cues = await E(page, () => window.RunAids.cuesFor(window.ALL_SCENARIOS.find(s => s.id === 'PA038')).map(c => [c.at, c.source]));
  expect(cues).toEqual([[180, 'pack'], [300, 'pack'], [480, 'pack'], [660, 'pack']]);
  // A guide sentence that names a minute becomes a prompt
  const guide = await E(page, () => window.RunAids.cuesFor({ id: 'X', instructorBrief: { progression: 'Stable at first. Press DETERIORATE at about 4 minutes if no fluids. Improves with fluids.' } }));
  expect(guide.map(c => [c.at, c.text])).toEqual([[240, 'Press DETERIORATE at about 4 minutes if no fluids.']]);

  await startQuickSim(page);
  const sc = await load(page, 'AM002');
  await page.getByTestId('open-prompts').click();
  const win = page.getByTestId('prompts-window');
  await expect(win).toBeVisible();
  await page.getByTestId('prompt-new-time').fill('0:05');
  await page.getByTestId('prompt-new-text').fill('The nurse says the BP is 80 over 40');
  await page.getByTestId('prompt-add').click();
  await expect(win.getByTestId('prompt-row').filter({ hasText: 'The nurse says' })).toBeVisible();
  await win.getByRole('button', { name: 'Close timed prompts' }).click();
  // Kept on the device for this scenario
  const saved = await E(page, (id) => JSON.parse(localStorage.getItem(`emsim.cues.${id}`)), sc.id);
  expect(saved[0].at).toBe(5);
  await expect(page.getByTestId('prompt-due')).toHaveCount(0);       // not before START
  await pressStart(page);
  await expect(page.getByTestId('prompt-due')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('prompt-due-text')).toContainText('BP is 80 over 40');
  await page.getByTestId('prompt-done').click();
  await expect(page.getByTestId('prompt-due')).toHaveCount(0);
  await expect.poll(() => E(page, () => window.__simEngine.state.log.some(l => /^Prompt: The nurse says/.test(l.msg)))).toBe(true);
  expect(errors).toEqual([]);
});

test('run sheet and session plan print every part, escaped; the plan adds up the times', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  const html = await E(page, () => {
    const base = window.ALL_SCENARIOS.find(s => s.id === 'PA038');
    return window.RunAids.runSheetHtml(window.RunAids.exampleOf(base), { example: true });
  });
  for (const t of ['Facilitator run sheet', 'Timed prompts', 'How it runs', 'Expected actions', 'Learning objectives', 'Facilitator pack: stages', 'WETFLAG', 'Faculty notes and system issues']) expect(html).toContain(t);
  const bad = await E(page, () => window.RunAids.runSheetHtml({ title: '<script>x</script>', instructorBrief: { progression: '<b>hi</b>' } }));
  expect(bad).not.toContain('<script>x');
  expect(bad).toContain('&lt;script&gt;');

  // The plan, from the library
  await page.getByRole('button', { name: /Scenario library/ }).first().click();
  await page.getByTestId('library-search').fill('bronchiolitis');
  await page.getByTestId('library-search-results').getByTestId('add-to-plan').first().click();
  await page.getByTestId('library-search').fill('sepsis');
  await page.getByTestId('library-search-results').getByTestId('add-to-plan').first().click();
  const plan = page.getByTestId('session-plan');
  await plan.getByRole('button', { name: /Session plan/ }).click();
  await expect(plan.getByTestId('plan-item')).toHaveCount(2);
  const rows = await E(page, () => window.RunAids.planRows(window.RunAids.getPlan()).map(r => [r.from, r.to]));
  // 09:00 + 10 min pre-brief, then 15 + 20 for each scenario
  expect(rows).toEqual([['09:00', '09:10'], ['09:10', '09:25'], ['09:25', '09:45'], ['09:45', '10:00'], ['10:00', '10:20']]);
  const planHtml = await E(page, () => window.RunAids.planHtml(window.RunAids.getPlan()));
  expect(planHtml).toContain('Pre-brief checklist');
  expect(errors).toEqual([]);
});

test('network check: reports a good link, and says what to do when the database cannot be reached', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  await page.getByTestId('network-check-run').click();
  await expect(page.getByTestId('network-check-result')).toContainText('Good: the live database answered', { timeout: 15000 });
  const bad = await E(page, () => window.RunAids.verdictOf({ online: true, device: false, connected: false, ms: null, error: 'No answer from the live database within 10 seconds.' }));
  expect(bad.tone).toBe('red');
  expect(bad.text).toContain('Link on this device only');
  const slow = await E(page, () => window.RunAids.verdictOf({ online: true, device: false, connected: true, ms: 900 }));
  expect(slow.tone).toBe('amber');
  expect(errors).toEqual([]);
});

test('team skills: ratings and the debrief guide appear in the debrief and the report', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.RunAids && window.RunAids.TeamSkills);
    const html = await page.evaluate(() => {
        localStorage.setItem('emsim.team.r1', JSON.stringify({ lead: 4, comm: 2, note: 'Good <b>closed</b> loop' }));
        return window.RunAids.teamReportHtml('r1') + '|' + window.RunAids.teamReportHtml('none');
    });
    expect(html).toContain('Leadership and roles</td><td>Good');
    expect(html).toContain('Communication</td><td>Needs work');
    expect(html).toContain('Good &lt;b&gt;closed&lt;/b&gt; loop');
    expect(html.endsWith('|')).toBe(true);
});
