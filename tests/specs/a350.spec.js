// The Dräger Atlan A350 anaesthetic machine (vent/a350.html, generated from vent/c6.html by
// scripts/make-a350.mjs): the Anaesthetics / ICU card's default machine, the machine check, the
// breathing system (bag, APL valve, fresh gas) and the ventilator's modes.
const { test } = require('@playwright/test');
const { execFileSync } = require('child_process');
const path = require('path');
const { useFakeFirebase, trackErrors, openController, expandSection, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const logHas = (page, re) => page.evaluate((src) => window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)), re.source);
const state = (dev) => dev.evaluate(() => window.__vent.ventStateNow());

/* the Anaesthetics / ICU card on the A350 with one scenario, and a ventilator tablet linked to it */
async function startOnA350(page, context, scenario) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();   // the card opens on the Anaesthetic Quick Sim
  await expect(page.locator('[data-vent-device="a350"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('vent-setup')).toContainText('Anaesthetic machine');
  await page.locator(`[data-vent-scenario="${scenario}"]`).click();
  // these tests begin with the machine switched off (the emergencies otherwise start with the case running)
  if (await page.getByTestId('an-start-cold').count()) await page.getByTestId('an-start-cold').click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/model')).toBe('a350');
  const dev = await context.newPage();
  const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(new RegExp(`/vent/a350\\.html\\?session=${code}$`), { timeout: 10000 });
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  await expect(dev.locator('.title')).toHaveText('Anaesthetic machine');
  return { code, dev, devErrors };
}
async function switchOn(dev) {
  await dev.locator('#kPower').click();
  await expect(dev.locator('#sbpage')).toContainText('Standby', { timeout: 10000 });
}
async function squeezeBag(dev, ms) {
  await dev.locator('#bag').dispatchEvent('pointerdown', { pointerId: 1 });
  await dev.waitForTimeout(ms);
  await dev.locator('#bag').dispatchEvent('pointerup', { pointerId: 1 });
}

test('vent/a350.html is up to date with the C6 page and scripts/a350/', () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'make-a350.mjs'), '--check']);
});

test('the machine check: the leak test fails with the breathing system open and passes with the Y-piece sealed', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnA350(page, context, 'an-arrest');
  await switchOn(dev);
  await expect(dev.locator('.sb-ready')).toHaveClass(/yellow/);
  await dev.locator('#sbpage').getByRole('button', { name: 'Tests...' }).click();
  await dev.locator('[data-test="leak"]').click();
  await expect(dev.locator('#tcMsg')).toContainText('breathing system is open', { timeout: 10000 });
  await dev.locator('#ypiece').click();
  await dev.locator('[data-test="leak"]').click();
  await expect(dev.locator('#tcMsg')).toContainText('Leak test passed', { timeout: 30000 });
  await expect.poll(() => state(dev).then(s => s.tests)).toBe('system not done, leak ok');
  expect(await logHas(page, /Leak test failed/)).toBe(true);
  expect(await logHas(page, /Leak test passed/)).toBe(true);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('Man/Spon: a squeeze of the bag ventilates, and a closed APL valve with a high flow fills the circuit', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { code, dev, devErrors } = await startOnA350(page, context, 'an-arrest');
  await switchOn(dev);
  await dev.locator('#qsMan').click();
  await expect.poll(() => state(dev).then(s => s.state)).toBe('ventilating');
  expect((await state(dev)).mode).toBe('MAN');
  await squeezeBag(dev, 1500);
  await dev.waitForTimeout(2500);
  const s = await state(dev);
  expect(s.mon.vte).toBeGreaterThan(150);
  expect(s.mon.ppeak).toBeGreaterThan(10);
  await expandSection(page, 'vent');
  await expect(page.getByTestId('vent-mirror')).toContainText('Anaesthetic machine');
  // the APL valve at 70 and 10 L/min of fresh gas: the bag fills and the pressure climbs
  for (let i = 0; i < 8; i++) await dev.locator('#aplUp').click();
  await dev.evaluate(() => window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 10 }));
  await expect.poll(() => dev.evaluate(() => window.__vent.G.circP), { timeout: 30000 }).toBeGreaterThan(30);
  await expect.poll(() => state(dev).then(s => s.alarms), { timeout: 30000 }).toContain('Airway press. continuously high');
  // opening the APL valve to Spont lets it out
  for (let i = 0; i < 14; i++) await dev.locator('#aplDn').click();
  await expect.poll(() => dev.evaluate(() => window.__vent.G.circP), { timeout: 10000 }).toBeLessThan(2);
  expect(await logHas(page, /APL valve: Spont/)).toBe(true);
  await expect.poll(() => live(page, code, '/vent/model')).toBe('a350');
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('hands-free bagging keeps squeezing the bag at the set rate until it is stopped, and stops when a ventilator mode starts', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnA350(page, context, 'an-arrest');
  // switched off it cannot run
  await dev.locator('#abOn').click();
  expect(await dev.evaluate(() => window.__vent.G.autoBag)).toBe(false);
  await switchOn(dev);
  await dev.locator('#qsMan').click();
  await expect.poll(() => state(dev).then(s => s.state)).toBe('ventilating');
  // 12/min -> 20/min, then on
  for (let i = 0; i < 4; i++) await dev.locator('#abUp').click();
  await expect(dev.locator('#abVal')).toHaveText('20');
  await dev.locator('#abOn').click();
  await expect(dev.locator('#abOn')).toHaveAttribute('aria-pressed', 'true');
  const n0 = await dev.evaluate(() => window.__vent.B.nBreaths);
  await dev.waitForTimeout(9200);
  // no presses: about one breath every 3 s (the first straight away)
  const n = (await dev.evaluate(() => window.__vent.B.nBreaths)) - n0;
  expect(n).toBeGreaterThanOrEqual(3);
  expect(n).toBeLessThanOrEqual(5);
  const s = await state(dev);
  expect(s.mon.vte).toBeGreaterThan(150);
  expect(s.ctl).toContain('Hands-free bag 20/min');
  expect(await logHas(page, /Hands-free bagging started: 20\/min/)).toBe(true);
  // starting a ventilator mode stops it
  await dev.locator('[data-tabmode="VC"]').click();
  await dev.locator('#knob').click();
  await expect.poll(() => state(dev).then(s => s.mode)).toBe('SCMV');
  await expect.poll(() => dev.evaluate(() => window.__vent.G.autoBag)).toBe(false);
  await expect.poll(() => logHas(page, /Hands-free bagging stopped \(a ventilator mode was started\)/)).toBe(true);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('settings: touch, turn and press the knob to confirm; an unconfirmed change resets after 15 s; a new mode waits for the knob', async ({ page, context }) => {
  const { dev, devErrors } = await startOnA350(page, context, 'an-paw');
  await switchOn(dev);
  // in Standby a tab sets the mode straight away
  await dev.locator('[data-tabmode="VC"]').click();
  await dev.locator('#sbpage').getByRole('button', { name: 'Start...' }).click();
  await dev.locator('#knob').click();
  await expect.poll(() => state(dev).then(s => [s.state, s.mode])).toEqual(['ventilating', 'SCMV']);
  // RR 12 -> 13, confirmed with the knob
  await dev.locator('[data-scope="ctrl"][data-key="rate"]').click();
  await expect(dev.locator('[data-scope="ctrl"][data-key="rate"]')).toHaveClass(/sel/);
  await dev.locator('#kCW').click();
  await dev.locator('#knob').click();
  await expect.poll(() => dev.evaluate(() => window.__vent.V.set.rate)).toBe(13);
  await expect.poll(() => logHas(page, /Setting changed: RR 13/)).toBe(true);   // the log line reaches the controller a moment after the machine changes
  // PEEP 3 -> 5, not confirmed: back to 3 after 15 s
  await dev.locator('[data-scope="ctrl"][data-key="peep"]').click();
  await dev.locator('#kCW').click(); await dev.locator('#kCW').click();
  await expect(dev.locator('[data-scope="ctrl"][data-key="peep"] .v')).toHaveText('5');
  await dev.waitForTimeout(16000);
  await expect(dev.locator('[data-scope="ctrl"][data-key="peep"] .v')).toHaveText('3');
  expect(await dev.evaluate(() => window.__vent.V.set.peep)).toBe(3);
  // PC: shown in light green until the knob confirms it
  await dev.locator('[data-tabmode="PC"]').click();
  await expect(dev.locator('[data-scope="draft"][data-key="pinsp"]')).toHaveClass(/avail/);
  expect((await state(dev)).mode).toBe('SCMV');
  await dev.locator('#knob').click();
  await expect.poll(() => state(dev).then(s => s.mode)).toBe('PCV+');
  await expect.poll(() => logHas(page, /Mode changed VC-CMV → PC-CMV/)).toBe(true);   // the log line reaches the controller a moment after the machine changes
  await dev.waitForTimeout(8000);
  // Pinsp is the total pressure on the A350 (15), not above PEEP
  const s = await state(dev);
  expect(s.mon.ppeak).toBeGreaterThan(12);
  expect(s.mon.ppeak).toBeLessThan(18);
  await dev.screenshot({ path: test.info().outputPath('a350.png') });
  expect(devErrors).toEqual([]);
});

test('the gas: a sevoflurane dial and the fresh gas raise the end-tidal agent and show xMAC', async ({ page, context }) => {
  const { dev, devErrors } = await startOnA350(page, context, 'an-arrest');
  await switchOn(dev);
  await dev.locator('[data-tabmode="VC"]').click();
  await dev.locator('#sbpage').getByRole('button', { name: 'Start...' }).click();
  await dev.locator('#sbStart').click();
  await dev.evaluate(() => window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 6 }));
  for (let i = 0; i < 10; i++) await dev.locator('#vapUp').click();
  await expect.poll(() => dev.evaluate(() => window.__vent.G.etag), { timeout: 60000 }).toBeGreaterThan(0.5);
  await expect(dev.locator('#smp')).toContainText('xMAC');
  await expect(dev.locator('#smp')).toContainText('Sev');
  // FiO2 comes up towards 100% with O2 100% at 6 L/min
  await expect.poll(() => dev.evaluate(() => window.__vent.G.fio2), { timeout: 30000 }).toBeGreaterThan(40);
  expect(devErrors).toEqual([]);
});

test('hints and the Education guide: hover shows what a control is, "Change mode to PC-SIMV" points at each step, and Assessment hides the guide', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnA350(page, context, 'an-paw');
  await dev.setViewportSize({ width: 1400, height: 900 });
  // hover: a bubble says what the key is
  await dev.locator('#kPower').hover();
  await expect(dev.locator('.a-tip')).toBeVisible();
  await expect(dev.locator('.a-tip')).toContainText('On / Standby');
  await dev.mouse.move(2, 2);
  await expect(dev.locator('.a-tip')).toBeHidden();
  // the guide is open beside the machine in Education
  await expect(dev.locator('#guide')).toBeVisible();
  await expect(dev.locator('#guideBody')).toContainText('switched off');
  await switchOn(dev);
  await dev.locator('[data-tabmode="VC"]').click();
  await dev.locator('#sbpage').getByRole('button', { name: 'Start...' }).click();
  await dev.locator('#knob').click();
  await expect.poll(() => state(dev).then(s => s.mode)).toBe('SCMV');
  // How do I… change mode to PC-SIMV: the tab, then SIMV, then the knob
  await dev.locator('[data-task="mode:PSIMV+"]').click();
  await expect(dev.locator('[data-tabmode="PC"]')).toHaveClass(/g-hl/);
  await dev.locator('[data-tabmode="PC"]').click();
  await expect(dev.locator('[data-sync="simv"]')).toHaveClass(/g-hl/);
  await dev.locator('[data-sync="simv"]').click();
  await expect(dev.locator('#knob')).toHaveClass(/g-hl/);
  await expect(dev.locator('#knob')).toHaveClass(/confirm/);
  expect((await state(dev)).mode).toBe('SCMV');
  await dev.locator('#knob').click();
  await expect.poll(() => state(dev).then(s => s.mode)).toBe('PSIMV+');
  await expect(dev.locator('.g-hl')).toHaveCount(0);
  await dev.screenshot({ path: test.info().outputPath('a350-guide.png') });
  // Assessment: no guide
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { assess: true } }));
  await expect.poll(() => dev.evaluate(() => document.body.classList.contains('assess'))).toBe(true);
  await expect(dev.locator('#guide')).toBeHidden();
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('the new anaesthetic machine scenarios build and start on the A350', async ({ page, context }) => {
  const errors = trackErrors(page);
  await openController(page);
  const r = await page.evaluate(() => ['an-oeso', 'an-disc', 'an-check', 'an-lowflow', 'an-emergence'].map(id => {
    const s = window.VentSim.forDevice('a350').find(x => x.id === id);
    const b = window.VentSim.buildScenario({ scenario: id, device: 'a350' });
    const missing = (s.recommended || []).concat(s.stabilisers || []).filter(k => !window.INTERVENTIONS[k]);
    return { id, title: b.title, missing, probsOk: s.problems.concat(s.startProblems || []).every(p => window.VENT_PROFILES.PROBLEMS.some(x => x.id === p)) };
  }));
  for (const x of r) { expect(x.missing, x.id).toEqual([]); expect(x.probsOk, x.id).toBe(true); }
  expect(r.find(x => x.id === 'an-check').title).toBe('Anaesthetic machine: Machine check, pre-oxygenation and induction');
  const { dev, devErrors } = await startOnA350(page, context, 'an-lowflow');
  await switchOn(dev);
  await expect(dev.locator('#guideBody')).toContainText('Standby');
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('hand ventilation keeps working when the bag has filled up: a squeeze vents the excess through the APL valve', async ({ page, context }) => {
  const { dev, devErrors } = await startOnA350(page, context, 'an-arrest');
  await switchOn(dev);
  await dev.locator('#qsMan').click();
  await expect.poll(() => state(dev).then(s => s.state)).toBe('ventilating');
  // the bag overfull at the APL pressure (what 2 L/min does to it over a minute between squeezes)
  await dev.evaluate(() => { window.__vent.G.bag = 4.5; });
  await expect.poll(() => dev.evaluate(() => window.__vent.G.circP)).toBeGreaterThan(25);
  for (let i = 0; i < 2; i++) { await squeezeBag(dev, 1200); await dev.waitForTimeout(2500); }
  expect((await state(dev)).mon.vte).toBeGreaterThan(150);
  expect(await dev.evaluate(() => window.__vent.G.circP)).toBeLessThan(5);
  // Man/Spon is not reported as an invasive mode (a mask is fine), and the gas survives a reload
  expect((await state(dev)).phys.inv).toBe(0);
  await dev.evaluate(() => { window.__vent.G.fio2 = 87; Object.assign(window.__vent.G.ag.sev, { fi: 2.1, et: 1.9, v: 1.9, m: 1.6 }); });
  await dev.waitForTimeout(3500);
  await dev.reload();
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  expect(await dev.evaluate(() => window.__vent.G.fio2)).toBeGreaterThan(80);
  expect(await dev.evaluate(() => window.__vent.G.etag)).toBeGreaterThan(1.5);
  expect(devErrors).toEqual([]);
});

test('the ventilator debrief understands the A350: its system test, its mode names and CPAP/PSV', async ({ page }) => {
  await openController(page);
  const out = await page.evaluate(() => {
    const L = (s, msg) => ({ timeSeconds: s, msg });
    const run = (tg, log) => window.VentSim.assess({ scenario: { ventSim: { targets: tg } }, log, ventSamples: [], history: [] });
    const a = run({ vc: true }, [L(10, 'Ventilator: System test passed (tablet)'), L(20, 'Ventilator: Leak test passed (tablet)'),
      L(30, 'Ventilator: Therapy started (VC-CMV) (tablet)')]);
    const b = run({ spont: true }, [L(30, 'Ventilator: Therapy started (Man/Spon) (tablet)'), L(60, 'Ventilator: Mode changed Man/Spon → CPAP/PSV (tablet)')]);
    return { a: a.good.concat(a.improve).join(' | '), b: b.good.concat(b.improve).join(' | ') };
  });
  expect(out.a).toContain('Pre-use check done before connecting: system test and leak test');
  expect(out.a).toContain('A volume-controlled mode was used');
  expect(out.b).toContain('The trial was run on pressure support');
});

test('on a tablet: the guide starts closed below 1280 px, touch targets are at least 44 px, and upright the machine is stacked to fill the screen', async ({ page, context }) => {
  const { code, dev, devErrors } = await startOnA350(page, context, 'an-arrest');
  const open = async (w, h) => {
    const p = await context.newPage();
    await p.setViewportSize({ width: w, height: h });
    await p.goto(`/vent/a350.html?session=${code}`);
    await expect(p.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
    return p;
  };
  await dev.close();
  // 1024 x 768 (a landscape tablet): the guide is closed until asked for
  const tab = await open(1024, 768);
  await expect(tab.locator('#guide')).toHaveClass(/closed/);
  await expect(tab.locator('#t1')).not.toHaveClass(/portrait/);
  await switchOn(tab);
  // every control answers a touch anywhere in a 44 x 44 px square centred on it (its drawing can be smaller);
  // a mode tab's square sits on its bottom edge (its touch area reaches up, not down over the settings)
  const hits = await tab.evaluate((sels) => sels.map(sel => {
    const el = document.querySelector(sel), r = el.getBoundingClientRect(), cx = r.left + r.width / 2;
    const cy = el.matches('.ttab') ? r.bottom - 22 : r.top + r.height / 2;
    const pts = [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]];
    return sel + ':' + pts.every(([x, y]) => { const at = document.elementFromPoint(x, y); return at && (at === el || el.contains(at)); });
  }), ['#vapDn', '#vapUp', '#auxDn', '#auxUp', '#aplDn', '#aplUp', '#kPower', '#kAudio', '#kLight', '#kFlush', '#o2sw', '[data-tabmode="PC"]', '[data-open="alarms"].mm', '#guideToggle']);
  expect(hits.filter(h => !h.endsWith(':true'))).toEqual([]);
  // the + button still works from the edge of its touch area
  const up = await tab.locator('#vapUp').boundingBox();
  await tab.mouse.click(up.x + up.width / 2 + 20, up.y + up.height / 2);
  await expect(tab.locator('#vapVal')).not.toHaveText('0');
  // the guide opens when asked for
  await tab.locator('#guideToggle').click();
  await expect(tab.locator('#guide')).not.toHaveClass(/closed/);
  await tab.locator('#guideToggle').click();   // (the choice is remembered: close it again for the next page)
  await expect(tab.locator('#guide')).toHaveClass(/closed/);
  await tab.close();

  // 768 x 1024 (upright): stacked, the machine fills the width, the gas panel sits under the screen
  const up2 = await open(768, 1024);
  await expect(up2.locator('#t1')).toHaveClass(/portrait/);
  const lay = await up2.evaluate(() => {
    const d = document.querySelector('#device').getBoundingClientRect(), s = document.querySelector('#t1scaler').getBoundingClientRect();
    const scr = document.querySelector('#screenbox').getBoundingClientRect(), hw = document.querySelector('.hw-vap').getBoundingClientRect();
    return { fillW: s.width / d.width, fillH: s.height / d.height, hwBelow: hw.top > scr.bottom, screenW: scr.width };
  });
  expect(lay.fillW).toBeGreaterThan(0.9);
  expect(lay.fillH).toBeGreaterThan(0.85);
  expect(lay.hwBelow).toBe(true);
  expect(lay.screenW).toBeGreaterThan(600);
  await up2.close();

  // 1366 x 768 (a laptop): the guide is open beside the machine
  await page.evaluate(() => localStorage.removeItem('wmebem_a350_guide'));
  const lap = await open(1366, 768);
  await expect(lap.locator('#guide')).not.toHaveClass(/closed/);
  expect(devErrors).toEqual([]);
});

/* ---- 21 Dec 2026: the other agents, the uptake model, end-tidal oxygen, the xMAC alarms, loops and trends ---- */
async function startVC(page, context) {
  const r = await startOnA350(page, context, 'an-arrest');
  await switchOn(r.dev);
  await r.dev.locator('[data-tabmode="VC"]').click();
  await r.dev.locator('#sbpage').getByRole('button', { name: 'Start...' }).click();
  await r.dev.locator('#sbStart').click();
  await expect.poll(() => r.dev.evaluate(() => window.__vent.M.mv), { timeout: 30000 }).toBeGreaterThan(3);
  return r;
}
const ff = (dev, s) => dev.evaluate((sec) => window.__vent.ff(sec), s);

test('the vaporiser can be changed for isoflurane or desflurane, only with the dial at 0', async ({ page, context }) => {
  const { dev, devErrors } = await startVC(page, context);
  await dev.locator('#vapUp').click();
  await dev.locator('#vapSel [data-agent="iso"]').click();
  expect(await dev.evaluate(() => window.__vent.V.agent)).toBe('sev');          // refused: the dial is not at 0
  await dev.locator('#vapDn').click();
  await dev.locator('#vapSel [data-agent="des"]').click();
  expect(await dev.evaluate(() => window.__vent.V.agent)).toBe('des');
  await expect(dev.locator('#vapName')).toContainText('Desflurane');
  for (let i = 0; i < 40; i++) await dev.locator('#vapUp').click();
  expect(await dev.evaluate(() => window.__vent.V.vap)).toBe(18);               // the desflurane dial stops at 18%
  for (let i = 0; i < 20; i++) await dev.locator('#vapDn').click();
  await dev.evaluate(() => { window.__vent.V.vap = 6; window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 6 }); });
  await ff(dev, 600);
  await expect(dev.locator('#smp .gr.ag-des')).toContainText('Des');
  // 6% desflurane is about 1 MAC at 40 years: after 10 minutes at 6 L/min the end-tidal is most of the way there
  const g = await dev.evaluate(() => ({ et: window.__vent.G.etag, fi: window.__vent.G.fiag, mac: window.__vent.xMAC() }));
  expect(g.fi).toBeGreaterThan(5);
  expect(g.et / g.fi).toBeGreaterThan(0.8);
  expect(g.et / g.fi).toBeLessThan(1);
  expect(g.mac).toBeGreaterThan(0.75);
  expect((await state(dev)).mon.agk).toBe(2);
  expect(devErrors).toEqual([]);
});

test('uptake: end-tidal rises quickly to a knee and then slowly, and isoflurane lags behind sevoflurane', async ({ page, context }) => {
  const { dev, devErrors } = await startVC(page, context);
  const ratioAfter = async (agent, pct) => {
    await dev.evaluate(([a, v]) => {
      const W = window.__vent; W.V.vap = 0; W.V.agent = a;
      Object.values(W.G.ag).forEach(c => { c.fi = 0; c.et = 0; c.v = 0; c.m = 0; });
      W.V.vap = v; W.remoteCommand({ type: 'set', key: 'fgf', val: 8 });
    }, [agent, pct]);
    await ff(dev, 120);
    const early = await dev.evaluate(() => window.__vent.G.etag / window.__vent.G.fiag);
    await ff(dev, 1680);
    const late = await dev.evaluate(() => window.__vent.G.etag / window.__vent.G.fiag);
    return { early, late };
  };
  const sev = await ratioAfter('sev', 2), iso = await ratioAfter('iso', 1.2);
  expect(sev.early).toBeGreaterThan(0.45); expect(sev.early).toBeLessThan(0.8);
  expect(sev.late).toBeGreaterThan(0.8); expect(sev.late).toBeLessThan(0.93);
  expect(sev.late).toBeGreaterThan(sev.early + 0.08);
  expect(iso.late).toBeLessThan(sev.late - 0.05);
  expect(devErrors).toEqual([]);
});

test('pre-oxygenation: the end-tidal oxygen climbs towards the inspired oxygen over a few minutes', async ({ page, context }) => {
  const { dev, devErrors } = await startVC(page, context);
  expect(await dev.evaluate(() => window.__vent.G.eto2)).toBeLessThan(40);
  await dev.evaluate(() => window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 10 }));
  await ff(dev, 60);
  const one = await dev.evaluate(() => window.__vent.G.eto2);
  await ff(dev, 180);
  const four = await dev.evaluate(() => ({ et: window.__vent.G.eto2, fi: window.__vent.G.fio2 }));
  expect(one).toBeGreaterThan(30); expect(one).toBeLessThan(85);
  expect(four.et).toBeGreaterThan(85);
  expect(four.et).toBeLessThan(four.fi);
  expect((await state(dev)).mon.eto2).toBeGreaterThan(85);
  expect(devErrors).toEqual([]);
});

test('xMAC alarms: low when the agent falls (acknowledged with ALARM RESET), high when the inspired agent is 5 xMAC', async ({ page, context }) => {
  const { dev, devErrors } = await startVC(page, context);
  await dev.evaluate(() => { window.__vent.V.vap = 3; window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 8 }); });
  await ff(dev, 420);
  expect(await dev.evaluate(() => window.__vent.G.macMon)).toBe(true);
  const lim = await dev.evaluate(() => window.__vent.G.macLim);
  expect(lim).toBeGreaterThan(0.5); expect(lim).toBeLessThanOrEqual(1);
  expect(await dev.evaluate(() => window.__vent.alarmIds())).not.toContain('xmaclow');
  // vaporiser off: the end-tidal falls below the limit
  await dev.evaluate(() => { window.__vent.V.vap = 0; });
  await ff(dev, 240);
  expect((await dev.evaluate(() => window.__vent.alarmIds())).some(a => /^xmaclow/.test(a))).toBe(true);
  await expect(dev.locator('#msgbar')).toContainText('xMAC low');
  await dev.locator('#msgbar').click();
  await dev.locator('#bufReset').click();
  await ff(dev, 5);
  expect((await dev.evaluate(() => window.__vent.alarmIds())).some(a => /^xmaclow/.test(a))).toBe(false);
  expect(await dev.evaluate(() => window.__vent.G.macMon)).toBe(false);
  await dev.locator('#wClose').click();
  // an overdose: 8% sevoflurane at a high flow is over 3 xMAC inspired; over 5 xMAC needs the gas forced
  await dev.evaluate(() => { window.__vent.G.ag.sev.fi = 11; });
  await ff(dev, 1);
  expect(await dev.evaluate(() => window.__vent.alarmIds())).toContain('xmachigh2');
  await expect(dev.locator('#msgbar')).toContainText('Inspiratory xMAC high');
  // two agents at once
  await dev.evaluate(() => { window.__vent.G.ag.sev.fi = 1; window.__vent.G.ag.iso.fi = 0.5; window.__vent.G.ag.iso.et = 0.4; });
  await ff(dev, 1);
  expect(await dev.evaluate(() => window.__vent.alarmIds())).toContain('agent2');
  await expect(dev.locator('#smp')).toContainText('Iso');
  expect(devErrors).toEqual([]);
});

test('Views: the loops replace the pressure and flow curves, with Cdyn, R and TC and a reference loop; Trends fill in', async ({ page, context }) => {
  const { dev, devErrors } = await startVC(page, context);
  await ff(dev, 30);
  await dev.locator('.mm[data-open="views"]').click();
  await expect(dev.locator('#win')).toContainText('Cdyn');
  await dev.locator('#loopSave').click();
  await expect(dev.locator('#win')).toContainText('Reference loop saved');
  await dev.locator('[data-gfx="loops"]').click();
  await expect(dev.locator('#cvL')).toBeVisible();
  await expect(dev.locator('#cv1')).toBeHidden();
  await expect(dev.locator('#cv3')).toBeVisible();
  const lp = await dev.evaluate(() => {
    const L = window.__vent.LOOP, pts = L.prev[0] || [];
    return { n: L.prev.length, ref: !!L.ref, vmax: Math.max(...pts.map(q => q[1])), pmax: Math.max(...pts.map(q => q[0])), vte: window.__vent.M.vte, pip: window.__vent.M.ppeak };
  });
  expect(lp.n).toBeGreaterThan(2); expect(lp.ref).toBe(true);
  expect(Math.abs(lp.vmax - lp.vte)).toBeLessThan(lp.vte * 0.2);
  expect(Math.abs(lp.pmax - lp.pip)).toBeLessThan(4);
  const drawn = await dev.evaluate(() => { const c = document.querySelector('#cvL'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
  expect(drawn).toBeGreaterThan(2000);
  expect((await state(dev)).mon.cdyn).toBeGreaterThan(10);
  // the view survives a reload of the page
  await dev.waitForTimeout(3500);
  await dev.reload();
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  await expect.poll(() => dev.evaluate(() => window.__vent.V.gfx)).toBe('loops');
  await ff(dev, 20);
  await dev.locator('.mm[data-open="trends"]').click();
  await expect(dev.locator('#trCv')).toBeVisible();
  expect(await dev.evaluate(() => window.__vent.G.trend.length)).toBeGreaterThan(2);
  await dev.locator('#win [data-tab="data"]').click();
  await expect(dev.locator('#win')).toContainText('Cdyn');
  await expect(dev.locator('#win')).toContainText('Tidal volume in / out');
  expect(devErrors).toEqual([]);
});

test('Econometer and low-flow wizard: surplus at a high flow, efficient at a low flow, deficit when the bag empties', async ({ page, context }) => {
  const { dev, devErrors } = await startVC(page, context);
  await dev.evaluate(() => window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 6 }));
  await ff(dev, 10);
  await expect(dev.locator('#ecoState')).toHaveText('Surplus');
  await expect(dev.locator('#lfwState')).toHaveText('Too high');
  await dev.evaluate(() => window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 0.5 }));
  await ff(dev, 10);
  await expect(dev.locator('#ecoState')).toHaveText('Efficient');
  await expect(dev.locator('#lfwState')).toHaveText('Efficient');
  await expect(dev.locator('#lfw')).toContainText('0.25 L/min');
  // a flow below the uptake: the bag empties
  await dev.evaluate(() => { window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 0.2 }); window.__vent.G.bag = 0.2; });
  await ff(dev, 5);
  await expect(dev.locator('#ecoState')).toHaveText('Deficit');
  await expect(dev.locator('#lfwState')).toHaveText('Refill bag');
  expect(devErrors).toEqual([]);
});

test('the facilitator controls the machine from the controller: start, mode, fresh gas, vaporiser and agent, APL valve, bag, Y-piece, view, with 44 px targets', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnA350(page, context, 'an-arrest');
  await expandSection(page, 'vent');
  const panel = page.getByTestId('vent-remote');
  await expect(panel).toContainText('Control this machine');
  const W = (fn) => dev.evaluate(fn);
  // No control spills out of its box into the next column (the columns follow the panel's own width,
  // which is narrower with the right-hand column open: start-up review decision 4).
  expect(await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="vent-remote"] section[data-testid^="mc-"]')).flatMap(sec => {
    const r = sec.getBoundingClientRect();
    return Array.from(sec.querySelectorAll('button, input')).filter(b => { const q = b.getBoundingClientRect(); return q.width > 0 && (q.right > r.right + 1 || q.left < r.left - 1); }).map(b => b.getAttribute('aria-label') || b.textContent);
  }))).toEqual([]);
  // power and start: the panel is open without a click
  await panel.getByRole('button', { name: 'Switch on' }).click();
  await expect.poll(() => W(() => window.__vent.ventStateNow().state), { timeout: 10000 }).toBe('standby');
  await panel.getByRole('button', { name: 'Start therapy' }).click();
  await expect.poll(() => W(() => window.__vent.ventStateNow().state)).toBe('ventilating');
  // mode: one press of a big button
  await panel.getByRole('group', { name: 'Machine mode' }).getByRole('button', { name: 'PC-CMV', exact: true }).click();
  await expect.poll(() => W(() => window.__vent.V.mode)).toBe('PCV+');
  await expect(panel.getByRole('group', { name: 'Machine mode' }).getByRole('button', { name: 'PC-CMV', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // fresh gas: a quick setting, a quick value, a typed value, the carrier gas, and O2+
  await panel.getByRole('button', { name: '100% O2 at 10 L/min' }).click();
  await expect.poll(() => W(() => [window.__vent.V.set.o2, window.__vent.V.set.fgf])).toEqual([100, 10]);
  await panel.getByRole('group', { name: 'Fresh gas flow quick values' }).getByRole('button', { name: '2', exact: true }).click();
  await expect.poll(() => W(() => window.__vent.V.set.fgf)).toBe(2);
  await panel.getByLabel('Fresh gas O2 value').fill('45');
  await panel.getByLabel('Fresh gas O2 value').press('Enter');
  await expect.poll(() => W(() => window.__vent.V.set.o2)).toBe(45);
  await panel.getByRole('button', { name: 'Carrier: N2O' }).click();
  await expect.poll(() => W(() => window.__vent.V.set.carrier)).toBe(1);
  await panel.getByRole('button', { name: 'O2+ for 5 s' }).click();
  await expect.poll(() => W(() => window.__vent.G.flush)).toBe(true);
  await panel.getByRole('button', { name: 'Stop O2+' }).click();
  await expect.poll(() => W(() => window.__vent.G.flush)).toBe(false);
  // the vaporiser: a quick value, a step, and another agent (the dial goes to 0 first)
  await panel.getByRole('group', { name: 'Sevoflurane dial quick values' }).getByRole('button', { name: '2', exact: true }).click();
  await expect.poll(() => W(() => window.__vent.V.vap)).toBe(2);
  await panel.getByRole('button', { name: 'Sevoflurane dial up' }).click();
  await expect.poll(() => W(() => window.__vent.V.vap)).toBe(2.5);
  await expect.poll(() => logHas(page, /^Ventilator \(facilitator\): Vaporiser: sevoflurane 2\.5%/)).toBe(true);
  await panel.getByRole('group', { name: 'Agent' }).getByRole('button', { name: 'Desflurane' }).click();
  await expect.poll(() => W(() => [window.__vent.V.agent, window.__vent.V.vap])).toEqual(['des', 0]);
  await panel.getByRole('group', { name: 'Desflurane dial quick values' }).getByRole('button', { name: '6', exact: true }).click();
  await expect.poll(() => W(() => window.__vent.V.vap)).toBe(6);
  // APL valve, the bag (Man/Spon only), the Y-piece and the view
  await panel.getByRole('group', { name: 'APL valve quick values' }).getByRole('button', { name: '30' }).click();
  await expect.poll(() => W(() => window.__vent.V.apl)).toBe(30);
  await panel.getByRole('button', { name: 'APL valve down' }).click();
  await expect.poll(() => W(() => window.__vent.V.apl)).toBe(25);
  await expect(panel.getByRole('button', { name: 'Squeeze the bag for them' })).toBeDisabled();
  await panel.getByRole('group', { name: 'Machine mode' }).getByRole('button', { name: 'Man/Spon' }).click();
  await expect.poll(() => W(() => window.__vent.V.mode)).toBe('MAN');
  await panel.getByRole('button', { name: 'Squeeze the bag for them' }).click();
  await expect.poll(() => W(() => window.__vent.G.autoBag)).toBe(true);
  await panel.getByRole('button', { name: 'Bag squeezes up' }).click();
  await expect.poll(() => W(() => window.__vent.G.bagRate)).toBe(14);
  await panel.getByRole('button', { name: 'Stop squeezing the bag' }).click();
  await expect.poll(() => W(() => window.__vent.G.autoBag)).toBe(false);
  await panel.getByRole('button', { name: 'Y-piece sealed on the plug' }).click();
  await expect.poll(() => W(() => window.__vent.G.ySealed)).toBe(true);
  await panel.getByRole('button', { name: 'Y-piece on the patient' }).click();
  await expect.poll(() => W(() => window.__vent.G.ySealed)).toBe(false);
  await panel.getByRole('button', { name: 'Show loops' }).click();
  await expect.poll(() => W(() => window.__vent.V.gfx)).toBe('loops');
  await expect(dev.locator('#cvL')).toBeVisible();
  // every button and field of the panel is at least 44 px high
  const small = await panel.evaluate(el => [...el.querySelectorAll('button, input')].filter(b => b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height < 43.5).map(b => b.getAttribute('aria-label') || b.textContent));
  expect(small).toEqual([]);
  // Large controls: the same panel across the whole screen, closed with Close
  await panel.getByRole('button', { name: 'Large controls' }).click();
  const large = page.getByTestId('mc-large');
  await expect(large).toBeVisible();
  await large.getByRole('button', { name: 'Standby' }).click();
  await expect.poll(() => W(() => window.__vent.ventStateNow().state)).toBe('standby');
  await large.getByRole('button', { name: 'Close' }).click();
  await expect(large).toBeHidden();
  // a fresh machine needs a second press
  await panel.getByRole('button', { name: 'Fresh machine (off, start values)' }).click();
  expect(await W(() => window.__vent.V.power)).toBe(true);
  await panel.getByRole('button', { name: 'Press again to reset the machine' }).click();
  await expect.poll(() => W(() => window.__vent.V.power)).toBe(false);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('one-press events in the machine panel: the machine and the patient follow, and a second press ends them', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnA350(page, context, 'an-lowflow');
  await expandSection(page, 'vent');
  const panel = page.getByTestId('vent-remote');
  const events = panel.getByTestId('mc-events');
  await expect(events).toContainText('Events (one press)');
  const W = (fn) => dev.evaluate(fn);
  const S = (fn) => page.evaluate(fn);
  const ev = (id) => events.locator(`[data-event="${id}"]`);
  // every event is a 44 px target
  for (const b of await events.getByRole('button').all()) { const box = await b.boundingBox(); expect(box.height).toBeGreaterThanOrEqual(43.5); expect(box.width).toBeGreaterThanOrEqual(43.5); }
  await panel.getByRole('button', { name: 'Switch on' }).click();
  await expect.poll(() => W(() => window.__vent.ventStateNow().state), { timeout: 10000 }).toBe('standby');
  await panel.getByRole('button', { name: 'Start therapy' }).click();
  await panel.getByRole('group', { name: 'Machine mode' }).getByRole('button', { name: 'PC-CMV', exact: true }).click();
  await expect.poll(() => W(() => window.__vent.V.mode)).toBe('PCV+');
  await W(() => { window.__vent.ff(40); });
  // the absorber: inspired CO2 rises at a low flow, the alarm follows, and a high flow hides it
  await panel.getByRole('group', { name: 'Fresh gas flow quick values' }).getByRole('button', { name: '1', exact: true }).click();
  await expect.poll(() => W(() => window.__vent.V.set.fgf)).toBe(1);
  await ev('soda').click();
  await expect(ev('soda')).toHaveAttribute('aria-pressed', 'true');
  await expect(events.getByTestId('mc-event-signs')).toContainText('Inspired CO2 rises');
  await expect.poll(() => W(() => { window.__vent.ff(20); return window.__vent.G.ico2; }), { timeout: 15000 }).toBeGreaterThan(0.8);
  await expect.poll(() => W(() => window.__vent.alarmIds().includes('inco2'))).toBe(true);
  expect(await W(() => window.__vent.ventStateNow().mon.fico2)).toBeGreaterThan(0.8);
  await expect.poll(() => logHas(page, /^Anaesthetic event started: CO2 absorber exhausted/)).toBe(true);
  await panel.getByRole('button', { name: '100% O2 at 10 L/min' }).click();
  await expect.poll(() => W(() => { window.__vent.ff(30); return window.__vent.G.ico2; }), { timeout: 15000 }).toBeLessThan(0.3);
  await ev('soda').click();
  await expect(ev('soda')).toHaveAttribute('aria-pressed', 'false');
  // the vaporiser: set to 2% but nothing comes out
  await panel.getByRole('group', { name: 'Sevoflurane dial quick values' }).getByRole('button', { name: '2', exact: true }).click();
  await expect.poll(() => W(() => window.__vent.G.fg && window.__vent.G.fg.ag)).toBeGreaterThan(1.5);
  await ev('vapempty').click();
  await expect.poll(() => W(() => { window.__vent.ff(1); return window.__vent.G.fg.ag; })).toBe(0);
  await ev('vapempty').click();
  // the relaxant wearing off: the patient breathes again
  expect(await W(() => window.__vent.P.pr.sedated)).toBe(true);
  await ev('nmb').click();
  await expect.poll(() => W(() => window.__vent.P.pr.sedated)).toBe(false);
  await ev('nmb').click();
  await expect.poll(() => W(() => window.__vent.P.pr.sedated)).toBe(true);
  // the patient: a sudden bradycardia, then malignant hyperthermia (heart rate, temperature and CO2 climb)
  const hr0 = await S(() => window.__simEngine.state.vitals.hr);
  await ev('brady').click();
  await expect.poll(() => S(() => window.__simEngine.state.vitals.hr), { timeout: 30000 }).toBeLessThan(hr0 - 25);
  await ev('brady').click();
  await expect.poll(() => S(() => window.__simEngine.state.vitals.hr), { timeout: 30000 }).toBeGreaterThan(hr0 - 8);
  const t0 = await S(() => window.__simEngine.state.vitals.temp);
  await ev('mh').click();
  await expect.poll(() => S(() => window.__simEngine.state.ventPhys && window.__simEngine.state.ventPhys.ev && window.__simEngine.state.ventPhys.ev.mh), { timeout: 30000 }).toBeGreaterThan(5);
  expect(await S(() => window.__simEngine.state.vitals.hr)).toBeGreaterThan(hr0 - 8);
  // the temperature is a late sign: it has not moved in the first three minutes
  expect(await S(() => window.__simEngine.state.baseVitals.temp)).toBeCloseTo(t0, 1);
  await events.getByRole('button', { name: 'End all events' }).click();
  await expect(ev('mh')).toHaveAttribute('aria-pressed', 'false');
  await expect(events.getByTestId('mc-event-signs')).toHaveCount(0);
  // a disconnection is the session's existing problem under its anaesthetic name
  await ev('disc').click();
  await expect(ev('disc')).toContainText('End: Patient disconnection');
  await expect.poll(() => W(() => window.__vent.P.disc)).toBe(true);
  await ev('disc').click();
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});
