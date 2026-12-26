// The second anaesthetic machine (vent/flow.html, generated from vent/a350.html by scripts/make-flow.mjs):
// the System checkout with its O2 flush, touch pads confirmed by a second touch, the agent set on the screen, the
// MAN/AUTO switch, Select and Set ventilation mode, Patient settings, automatic gas control with its prediction,
// lung recruitment, the breath holds, the timer, the alarm profile, End case, the facilitator's machine panel, and
// touch sizes on a tablet.
const { test } = require('@playwright/test');
const { execFileSync } = require('child_process');
const path = require('path');
const { useFakeFirebase, trackErrors, openController, expandSection, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const logHas = (page, re) => page.evaluate((src) => window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)), re.source);
const W = (dev, fn, arg) => dev.evaluate(fn, arg);

async function startOnFlow(page, context, scenario, size) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();   // the card opens on the Anaesthetic Quick Sim
  await page.locator('[data-vent-device="flow"]').click();
  await expect(page.locator('[data-vent-device="flow"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator(`[data-vent-scenario="${scenario}"]`).click();
  // these tests begin with the machine switched off (the emergencies otherwise start with the case running)
  if (await page.getByTestId('an-start-cold').count()) await page.getByTestId('an-start-cold').click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/model')).toBe('flow');
  const dev = await context.newPage();
  if (size) await dev.setViewportSize(size);
  const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(new RegExp(`/vent/flow\\.html\\?session=${code}$`), { timeout: 10000 });
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  return { code, dev, devErrors };
}
const ff = (dev, s) => dev.evaluate(t => window.__vent.ff(t), s);
const fl = (dev, what) => dev.locator(`#screen [data-fl="${what}"]`).first();
async function switchOn(dev) {
  await dev.locator('#kPower').click();
  // the machine asks for its System checkout once it has started
  await expect(dev.locator('#win')).toContainText('Start the System checkout?', { timeout: 10000 });
}
async function holdFlush(dev, seconds) {
  await dev.evaluate(() => document.querySelector('#kFlush').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })));
  await ff(dev, seconds);
  await dev.evaluate(() => document.querySelector('#kFlush').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })));
}
// the System checkout from its prompt to "passed", leaving the Y-piece on the patient again
async function checkout(dev) {
  await fl(dev, 'sco:start').click();
  await dev.locator('[data-phys="seal"]').click();
  await holdFlush(dev, 3);
  await ff(dev, 70);
  await expect(dev.locator('#win')).toContainText('System checkout passed');
  await fl(dev, 'close').click();
  await dev.locator('#ypiece').click();
  expect(await dev.evaluate(() => window.__vent.G.ySealed)).toBe(false);
}
// a pad: touched, turned with the − or + that appears, touched again
async function setPad(dev, key, turns) {
  const pad = dev.locator(`#screen [data-key="${key}"]`).first();
  await pad.click();
  for (let i = 0; i < Math.abs(turns); i++) await dev.locator(`#fadj [data-fa="${turns > 0 ? 1 : -1}"]`).click();
  await pad.click();
}
async function ventilating(dev, mode) {
  await switchOn(dev);
  await checkout(dev);
  await dev.locator('#fk_start').click();
  await dev.locator('#manauto').click();
  if (mode && mode !== 'PCV+') { await fl(dev, 'selmode').click(); await fl(dev, 'pick:' + mode).click(); await fl(dev, 'accept').click(); }
  await ff(dev, 20);
}

test('vent/flow.html is up to date with the first machine and scripts/flow/, and shows no brand name', () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'make-flow.mjs'), '--check'], { stdio: 'pipe' });
});

test('System checkout: asked for at start-up, needs the O2 flush held, fails with the Y-piece on the patient, passes on the test plug', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await switchOn(dev);
  await expect(dev.locator('#sbpage')).toContainText('SYSTEM CHECKOUT NOT PERFORMED');
  await fl(dev, 'sco:start').click();
  await expect(dev.locator('#win')).toContainText('Press and hold the O2 flush');
  // nothing starts until the flush has been held
  await ff(dev, 10);
  expect(await W(dev, () => window.__vent.V.testRun || null)).toBeNull();
  await dev.locator('[data-phys="unseal"]').click();
  await holdFlush(dev, 3);
  await ff(dev, 60);
  await expect(dev.locator('#win')).toContainText('System checkout failed');
  expect(await W(dev, () => window.__vent.scoPassed())).toBe(false);
  // automatic gas control needs a passed checkout
  expect(await W(dev, () => { window.__vent.flowAct('close'); window.__vent.remoteCommand({ type: 'agc', key: '', val: 1 }); return window.__vent.V.agc; })).toBe(false);
  await dev.locator('#fk_menu').click();
  await fl(dev, 'open:sco').click();
  await fl(dev, 'sco:again').click();
  await checkout(dev);
  await expect(dev.locator('#sbpage')).toContainText('SYSTEM CHECKOUT PASSED');
  await expect(dev.locator('#sbpage')).toContainText('PRESS “START CASE” TO START VENTILATION');
  await expect.poll(() => logHas(page, /System checkout passed/)).toBe(true);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('a pad is touched, changed and touched again to confirm; left alone for 20 s it goes back; the agent pad is the vaporizer', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await ventilating(dev);
  const peep = dev.locator('#rcol [data-key="peep"]');
  await peep.click();
  await expect(peep).toHaveClass(/sel/);
  await expect(dev.locator('#fadj')).toBeVisible();
  await dev.locator('[data-fa="1"]').click();
  await dev.locator('[data-fa="1"]').click();
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(5);   // not yet
  await peep.click();                                             // touched again: confirmed
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(7);
  await expect(dev.locator('#fadj')).toBeHidden();
  // the knob buttons under the machine work too, and pressing the knob confirms
  await dev.locator('#rcol [data-key="rate"]').click();
  await dev.locator('#kCW').click();
  await dev.locator('#kPress').click();
  expect(await W(dev, () => window.__vent.V.set.rate)).toBe(13);
  // not confirmed within 20 s: unchanged
  await dev.locator('#rcol [data-key="pcab"]').click();
  await dev.locator('[data-fa="-1"]').click();
  await ff(dev, 21);
  expect(await W(dev, () => window.__vent.V.set.pcab)).toBe(12);
  await expect(dev.locator('#fadj')).toBeHidden();
  // the agent: OFF, then 0, then the lowest setting upwards, and it is the vaporizer's output
  const agent = dev.locator('#fgctl [data-key="agent"]');
  await expect(agent).toContainText('OFF');
  await setPad(dev, 'agent', 4);
  expect(await W(dev, () => window.__vent.V.vap)).toBe(0.5);
  await expect(dev.locator('#fslots .slot.act')).toHaveClass(/run/);
  // the other vaporizer only with the agent OFF
  await fl(dev, 'gas').click();
  await fl(dev, 'gvap:iso').click();
  await fl(dev, 'gok').click();
  expect(await W(dev, () => window.__vent.V.agent)).toBe('sev');
  await W(dev, () => { window.__vent.flowAct('close'); window.__vent.remoteCommand({ type: 'vap', key: '', val: 0 }); window.__vent.ff(0.2); });
  await fl(dev, 'gas').click();
  await fl(dev, 'gvap:iso').click();
  await fl(dev, 'gok').click();
  expect(await W(dev, () => window.__vent.V.agent)).toBe('iso');
  await setPad(dev, 'agent', 2);
  expect(await W(dev, () => window.__vent.V.vap)).toBe(0.3);   // isoflurane starts at 0.3%
  expect(devErrors).toEqual([]);
});

test('a case: Start case in MAN, a mode chosen and set in its window, the switch to AUTO, agent to the patient, End case', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await switchOn(dev);
  await checkout(dev);
  await dev.locator('#fk_start').click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow())).toMatchObject({ state: 'ventilating', mode: 'MAN', label: 'Manual', model: 'flow' });
  await expect(dev.locator('#fmName')).toHaveClass(/off/);
  // Volume Control chosen while the switch is at MAN: it waits for the switch
  await fl(dev, 'selmode').click();
  await expect(dev.locator('#win')).toContainText('Select ventilation mode');
  await fl(dev, 'pick:SCMV').click();
  await expect(dev.locator('#win')).toContainText('Set Ventilation Mode');
  await expect(dev.locator('#win .smn')).toHaveText('VOLUME CONTROL');
  // I:E 1:2 at 12 a minute is 1.67 s of the 5 s cycle
  await expect(dev.locator('#win .sinfo')).toContainText('1.67 s (33%)');
  await dev.locator('#win [data-key="vt"]').click();
  for (let i = 0; i < 5; i++) await dev.locator('[data-fa="-1"]').click();
  await dev.locator('#win [data-key="vt"]').click();
  await fl(dev, 'accept').click();
  expect(await W(dev, () => [window.__vent.V.mode, window.__vent.V.autoMode])).toEqual(['MAN', 'SCMV']);
  await dev.locator('#manauto').click();
  await expect.poll(() => W(dev, () => window.__vent.V.mode)).toBe('SCMV');
  await expect(dev.locator('#fmName')).toContainText('VOLUME CONTROL');
  await ff(dev, 30);
  const m = await W(dev, () => window.__vent.M);
  const vt = await W(dev, () => window.__vent.V.set.vt);
  expect(vt).toBeLessThan(500);
  expect(Math.abs(m.vte - vt)).toBeLessThan(60);
  // Pressure Control straight from the list in AUTO: the engine gets PEEP plus the pressure above it
  await fl(dev, 'selmode').click();
  await fl(dev, 'pick:PCV+').click();
  await fl(dev, 'accept').click();
  await expect.poll(() => W(dev, () => window.__vent.V.mode)).toBe('PCV+');
  await expect.poll(() => logHas(page, /Mode changed Volume Control → Pressure Control/)).toBe(true);
  await W(dev, () => window.__vent.remoteCommand({ type: 'set', key: 'peep', val: 8 }));
  expect(await W(dev, () => { const s = window.__vent.V.set; return [s.pcab, s.peep, s.pinsp]; })).toEqual([12, 8, 20]);
  // agent: the end-tidal value and MAC rise; the measured values have three pages
  await setPad(dev, 'agent', 22);
  await ff(dev, 240);
  const g = await W(dev, () => ({ et: window.__vent.G.etag, mac: window.__vent.xMAC() }));
  expect(g.et).toBeGreaterThan(1);
  await expect(dev.locator('#smp')).toContainText('MAC brain');
  await expect(dev.locator('#smp')).toContainText('SEV');
  await fl(dev, 'mpage:2').click();
  await expect(dev.locator('#mmps')).toContainText('Pplat');
  await fl(dev, 'mpage:1').click();
  // loops, short trends and the rest are tabs beside the curves
  for (const t of ['trend', 'loops', 'vr', 'gasp', 'wave']) { await fl(dev, 'ftab:' + t).click(); await expect(fl(dev, 'ftab:' + t)).toHaveAttribute('aria-pressed', 'true'); }
  // End case: the settings kept
  await dev.locator('#fk_end').click();
  await expect(dev.locator('#win')).toContainText('Go to Standby');
  await fl(dev, 'endgo').click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow().state)).toBe('standby');
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(8);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('automatic gas control: targets set in its window, the fresh gas falls to the minimum, the end-tidal agent and the oxygen reach their targets, with a prediction', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await ventilating(dev, 'SCMV');
  await fl(dev, 'gas').click();
  await expect(dev.locator('#win')).toContainText('Select gas delivery');
  await fl(dev, 'gsel:agc').click();
  await fl(dev, 'agcset').click();
  await expect(dev.locator('#win')).toContainText('Set AGC');
  // target end-tidal sevoflurane from OFF up to 1.5 %
  const tet = dev.locator('#win [data-key="tet"]');
  await tet.click();
  for (let i = 0; i < 14; i++) await dev.locator('[data-fa="1"]').click();
  await tet.click();
  expect(await W(dev, () => window.__vent.flowAct && document.querySelector('#win [data-key="tet"]').textContent)).toContain('1.5');
  await fl(dev, 'agcok').click();
  expect(await W(dev, () => [window.__vent.V.agc, window.__vent.V.set.tet, window.__vent.V.set.tfio2])).toEqual([true, 1.5, 40]);
  await W(dev, () => window.__vent.flowAct('close'));
  // the gas pads are now Speed, Target FiO2 and Target Et
  await expect(dev.locator('#fgctl')).toContainText('Speed');
  await expect(dev.locator('#fgctl')).toContainText('Target FiO2');
  await expect(dev.locator('#fgctl')).toContainText('Target EtSEV');
  await expect(dev.locator('#ftop')).toContainText('AGC');
  await ff(dev, 60);
  // on the way there: a prediction of when
  const pred = await W(dev, () => window.__vent.AG.pred);
  expect(pred && pred.pts && pred.pts.length).toBeGreaterThan(10);
  await ff(dev, 600);
  const g = await W(dev, () => ({ et: window.__vent.G.etag, fio2: window.__vent.G.fio2, fg: window.__vent.G.fg.total, vap: window.__vent.V.vap }));
  expect(Math.abs(g.et - 1.5)).toBeLessThan(0.2);
  expect(Math.abs(g.fio2 - 40)).toBeLessThan(4);
  expect(g.fg).toBeLessThan(1.5);          // a low flow once the targets are reached
  await expect(dev.locator('#smp')).toContainText('Tot FGF');
  // a higher speed gets to a new target sooner than a lower one
  const timeTo = async (speed) => {
    await W(dev, (sp) => { const v = window.__vent; v.remoteCommand({ type: 'agcset', key: 'tet', val: 1.0 }); v.ff(600); v.remoteCommand({ type: 'agcset', key: 'speed', val: sp }); v.remoteCommand({ type: 'agcset', key: 'tet', val: 2.0 }); }, speed);
    return W(dev, () => { const v = window.__vent; let t = 0; while (v.G.etag < 1.9 && t < 1500) { v.ff(5); t += 5; } return t; });
  };
  const slow = await timeTo(1), fast = await timeTo(8);
  expect(fast).toBeLessThan(slow);
  // manual ventilation: the gas is set by hand again, and AGC comes back with AUTO
  await dev.locator('#manauto').click();
  await expect(dev.locator('#fgctl')).toContainText('Fresh gas flow');
  await dev.locator('#manauto').click();
  await expect(dev.locator('#fgctl')).toContainText('Speed');
  // manual gas control from the window
  await fl(dev, 'gas').click();
  await fl(dev, 'gsel:man').click();
  await fl(dev, 'gok').click();
  expect(await W(dev, () => window.__vent.V.agc)).toBe(false);
  await expect(dev.locator('#fgctl')).toContainText('Fresh gas flow');
  expect(devErrors).toEqual([]);
});

test('Patient settings: the infant category gives small tidal volumes and the recommended values can be taken', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await switchOn(dev);
  await checkout(dev);
  await fl(dev, 'patient').click();
  await expect(dev.locator('#win')).toContainText('Patient settings');
  await fl(dev, 'pcat:infant').click();
  await expect(dev.locator('#win')).toContainText('VT 20 – 350 ml');
  await expect(dev.locator('#win .prec')).toContainText('60 ml');     // 6 ml/kg of 10 kg
  await fl(dev, 'prec').click();
  await fl(dev, 'pok').click();
  expect(await W(dev, () => { const v = window.__vent.V; return [v.cat, v.set.vt, v.set.rate, v.set.weight]; })).toEqual(['infant', 60, 24, 10]);
  await expect(dev.locator('#hdrPat')).toContainText('PBW: 10 kg');
  // the tidal volume pad now runs from 20 to 350 ml
  await dev.locator('#fk_start').click();
  await dev.locator('#manauto').click();
  await fl(dev, 'selmode').click(); await fl(dev, 'pick:SCMV').click(); await fl(dev, 'accept').click();
  const vt = dev.locator('#rcol [data-key="vt"]');
  await expect(vt).toContainText('20');
  await expect(vt).toContainText('350');
  await ff(dev, 30);
  expect(await W(dev, () => window.__vent.M.vte)).toBeLessThan(120);
  expect(devErrors).toEqual([]);
});

test('lung recruitment in Pressure Control: the pressures step up and come back, the pads are locked, and it asks for a check afterwards', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await ventilating(dev, 'SCMV');
  await fl(dev, 'ftab:rm').click();
  // only in Pressure Control
  await expect(dev.locator('#frm')).toContainText('Switch to Pressure Control to enable Auto RM.');
  await expect(fl(dev, 'rmgo')).toBeDisabled();
  await fl(dev, 'selmode').click(); await fl(dev, 'pick:PCV+').click(); await fl(dev, 'accept').click();
  await ff(dev, 20);
  await fl(dev, 'rmset').click();
  await expect(dev.locator('#win')).toContainText('Auto RM settings');
  await fl(dev, 'rmok').click();
  await fl(dev, 'rmgo').click();
  expect(await W(dev, () => { const v = window.__vent; return [v.RM.on, v.V.lim.phigh, v.V.set.fie]; })).toEqual([true, 45, 1]);
  await expect(dev.locator('#fmid')).toContainText('Stop RM');
  // PEEP and the pressure above it cannot be changed during it
  await dev.locator('#rcol [data-key="peep"]').click();
  await expect(dev.locator('#fadj')).toBeHidden();
  let top = 0, topPeep = 0;
  for (let i = 0; i < 20 && await W(dev, () => window.__vent.RM.on); i++) { await ff(dev, 5); const m = await W(dev, () => window.__vent.M); top = Math.max(top, m.ppeak || 0); topPeep = Math.max(topPeep, m.peep || 0); }
  expect(top).toBeGreaterThan(36);
  expect(top).toBeLessThan(43);
  expect(topPeep).toBeGreaterThan(17);
  await expect(dev.locator('#win')).toContainText('Auto RM completed.');
  await expect(dev.locator('#win')).toContainText('Check ventilation settings and corresponding alarm limits');
  await fl(dev, 'ok').click();
  expect(await W(dev, () => { const v = window.__vent; return [v.RM.on, v.V.set.peep, v.V.set.pcab, v.V.lim.phigh, v.V.set.fie]; })).toEqual([false, 10, 12, 40, 0.5]);
  await expect.poll(() => logHas(page, /Auto RM completed/)).toBe(true);
  // stopped by hand: the settings from before come back
  await fl(dev, 'rmgo').click();
  await ff(dev, 8);
  await fl(dev, 'rmgo').click();
  expect(await W(dev, () => { const v = window.__vent; return [v.RM.on, v.V.set.pcab, v.V.lim.phigh]; })).toEqual([false, 12, 40]);
  expect(devErrors).toEqual([]);
});

test('breath holds give the static measurements; the timer, audio pause, alarm profile and alarm history work from their keys', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await ventilating(dev);
  await fl(dev, 'mpage:3').click();
  await expect(dev.locator('#mmps')).toContainText('Calculate static');
  await fl(dev, 'hold').click();
  await expect(dev.locator('#win')).toContainText('Press and hold button to hold breath.');
  for (const h of ['insp', 'exp']) {
    await dev.locator(`#win [data-hold="${h}"]`).dispatchEvent('pointerdown');
    await ff(dev, 5);
    await dev.locator(`#win [data-hold="${h}"]`).dispatchEvent('pointerup');
  }
  const res = await W(dev, () => window.__vent.ST.res);
  expect(res.cstat).toBeGreaterThan(10);
  expect(res.rstat).toBeGreaterThan(1);
  expect(res.peeptot).toBeGreaterThanOrEqual(4);
  await W(dev, () => window.__vent.flowAct('close'));
  await expect(dev.locator('#mmps')).not.toContainText('--');
  await fl(dev, 'mpage:1').click();
  // the timer
  await dev.locator('#fk_timer').click();
  await ff(dev, 65);
  await expect(dev.locator('#fmid .ftm')).toContainText('00:01:0');
  await dev.locator('#fk_timer').click();
  await dev.locator('#fk_reset').click();
  await expect(dev.locator('#fmid .ftm')).toHaveCount(0);
  // a disconnection alarms; audio pause is two minutes; the history lists it
  await W(dev, () => { window.__vent.P.disc = true; });
  await ff(dev, 40);
  expect(await W(dev, () => window.__vent.alarmIds().length)).toBeGreaterThan(0);
  await dev.locator('#fk_audio').click();
  await expect(dev.locator('#fmid .fap')).toBeVisible();
  expect(await W(dev, () => window.__vent.V.audioPause)).toBeGreaterThan(100);
  await fl(dev, 'log').click();
  await expect(dev.locator('#win')).toContainText('Alarm history and event log');
  await W(dev, () => { window.__vent.flowAct('close'); window.__vent.P.disc = false; window.__vent.ff(30); });
  // the alarm profile: a limit changed like any pad, and Autoset
  await dev.locator('#fk_profile').click();
  await expect(dev.locator('#win')).toContainText('Alarm profile');
  await dev.locator('#win [data-key="phigh"]').click();
  await dev.locator('[data-fa="-1"]').click();
  await dev.locator('#win [data-key="phigh"]').click();
  expect(await W(dev, () => window.__vent.V.lim.phigh)).toBe(39);
  await fl(dev, 'autoset').click();
  expect(await W(dev, () => window.__vent.V.lim.phigh)).not.toBe(39);
  expect(devErrors).toEqual([]);
});

test('the facilitator runs the second machine from the controller with its own mode names, and automatic gas control', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await expandSection(page, 'vent');
  const panel = page.getByTestId('vent-remote');
  await panel.getByRole('button', { name: 'Switch on' }).click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow().state), { timeout: 10000 }).toBe('standby');
  await panel.getByRole('button', { name: 'Start therapy' }).click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow().state)).toBe('ventilating');
  await panel.getByRole('group', { name: 'Machine mode' }).getByRole('button', { name: 'Pressure Control', exact: true }).click();
  await expect.poll(() => W(dev, () => window.__vent.V.mode)).toBe('PCV+');
  await expect(dev.locator('#manauto')).toHaveClass(/auto/);
  await panel.getByRole('button', { name: 'PC above PEEP up' }).click();
  await expect.poll(() => W(dev, () => window.__vent.V.set.pcab)).toBe(13);
  await panel.getByRole('group', { name: 'Sevoflurane setting quick values' }).getByRole('button', { name: '2', exact: true }).click();
  await expect.poll(() => W(dev, () => [window.__vent.V.vap, window.__vent.V.set.agent])).toEqual([2, 2]);
  await expect(dev.locator('#fgctl [data-key="agent"]')).toContainText('2.0');
  // automatic gas control: refused without a System checkout, then on with its targets
  const agc = page.getByTestId('mc-agc');
  await expect(agc.getByRole('button', { name: 'Automatic (AGC)' })).toBeDisabled();
  await W(dev, () => { const t = window.__vent.V.tests; t.sys = 'ok'; t.leak = 'ok'; });
  await expect(agc.getByRole('button', { name: 'Automatic (AGC)' })).toBeEnabled({ timeout: 10000 });
  await agc.getByRole('button', { name: 'Automatic (AGC)' }).click();
  await expect.poll(() => W(dev, () => window.__vent.V.agc)).toBe(true);
  await agc.getByRole('group', { name: 'Target end-tidal sevoflurane quick values' }).getByRole('button', { name: '1.5', exact: true }).click();
  await agc.getByRole('group', { name: 'Target inspired oxygen quick values' }).getByRole('button', { name: '50', exact: true }).click();
  await agc.getByRole('button', { name: 'Speed up' }).click();
  await expect.poll(() => W(dev, () => { const s = window.__vent.V.set; return [s.tet, s.tfio2, s.speed]; })).toEqual([1.5, 50, 5]);
  await expect(dev.locator('#fgctl')).toContainText('Target EtSEV');
  await panel.getByRole('group', { name: 'Machine mode' }).getByRole('button', { name: 'Manual', exact: true }).click();
  await expect.poll(() => W(dev, () => window.__vent.V.mode)).toBe('MAN');
  await expect(dev.locator('#manauto')).toHaveClass(/man/);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('on a tablet, landscape and upright: every key, pad, tab and switch takes a 44 px touch, and nothing needs a keyboard', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest', { width: 1024, height: 768 });
  await ventilating(dev);
  // every button that can be seen and is not under a window: a 41 px square around some point of it reaches it
  const small = () => dev.evaluate(() => [...document.querySelectorAll('#t1 button, #knob')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled && el.offsetParent !== null; }).map(el => {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy); if (!(top && (top === el || el.contains(top)))) return null;
    const ok = (dx, dy) => [[cx + dx - 20.5, cy + dy], [cx + dx + 20.5, cy + dy], [cx + dx, cy + dy - 20.5], [cx + dx, cy + dy + 20.5]].every(([x, y]) => { const at = document.elementFromPoint(x, y); return at && (at === el || el.contains(at)); });
    for (const d of [0, -6, 6, -9, 9, -12, 12, -15, 15, -18, 18, -21, 21]) if (ok(0, d) || ok(d, 0)) return null;
    return (el.id || el.dataset.fl || el.dataset.key || el.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
  }).filter(Boolean));
  const everywhere = async () => {
    // nothing in a window runs past its bottom edge
    const cut = () => dev.evaluate(() => { const b = document.querySelector('#win .wbody'); return b ? Math.max(0, b.scrollHeight - b.clientHeight - 1, b.scrollWidth - b.clientWidth - 1) : 0; });
    expect(await small()).toEqual([]);
    // an active pad: its − and + and the buttons beside them
    await dev.locator('#rcol [data-key="peep"]').click();
    expect(await small()).toEqual([]);
    await dev.locator('[data-fa="x"]').click();
    // the windows (the tabs beside the curves are partly under a window and are not needed while it is open)
    for (const w of ['selmode', 'gas', 'patient', 'vset']) {
      await fl(dev, w).click();
      expect([w, ...(await small()).filter(s => !/^(ftab:|gas |vset )/.test(s))]).toEqual([w]);
      expect([w, await cut()]).toEqual([w, 0]);
      await dev.evaluate(() => window.__vent.flowAct('close'));
    }
    for (const k of ['profile', 'menu', 'layout']) {
      await dev.locator('#fk_' + k).click();
      expect([k, ...(await small()).filter(s => !/^(ftab:|gas |vset )/.test(s))]).toEqual([k]);
      expect([k, await cut()]).toEqual([k, 0]);
      await dev.evaluate(() => window.__vent.flowAct('close'));
    }
    await fl(dev, 'ftab:rm').click();
    expect(await small()).toEqual([]);
    await fl(dev, 'ftab:wave').click();
  };
  await everywhere();
  await dev.setViewportSize({ width: 768, height: 1024 });
  await expect(dev.locator('#t1')).toHaveClass(/portrait/);
  await everywhere();
  expect(devErrors).toEqual([]);
});

test('alarm names follow the real list, and the facilitator events reach this machine (absorber, vaporizer)', async ({ page }) => {
  await page.goto('/vent/flow.html');
  const names = await page.evaluate(() => {
    const A = id => window.__vent.alarmName(id), V = window.__vent.V;
    V.mode = 'PCV+'; const auto = A('pcont'); V.mode = 'MAN'; const man = A('pcont') + ' / ' + A('apnea2'); V.mode = 'APVcmv'; const prvc = A('plimit'); V.mode = 'PCV+';
    return [A('mvlow'), A('mvhigh'), A('plow'), A('apnea2'), A('inco2'), A('xmachigh'), A('agent2'), A('battmed'), auto, man, prvc];
  });
  expect(names).toEqual(['Expiratory Minute Volume: Low', 'Expiratory Minute Volume: High', 'Check breathing circuit', 'Apnea', 'FiCO2: High',
    'High continuous MAC', 'Agent mixture', 'Limited battery capacity', 'High continuous pressure', 'Continuous APL pressure / Apnea >120 s', 'Regulated Pressure Limited']);
  // the alarm profile starts with the manual's adult values, and an infant gets the infant ones
  const lim = await page.evaluate(() => { window.__vent.ff(1); const L = window.__vent.V.lim; return [L.phigh, L.mvlow, L.mvhigh, L.rrlow, L.rrhigh, L.peeplow, L.peephigh, L.fico2high, L.etco2low, L.etco2high, L.o2low]; });
  expect(lim).toEqual([40, 2, 20, 4, 20, 2, 10, 1, 4, 6.5, 25]);
  expect(await page.evaluate(() => [window.__vent.alarmPri('mvlow'), window.__vent.alarmPri('mvhigh'), window.__vent.alarmPri('agent2'), window.__vent.alarmPri('peephigh')])).toEqual(['hi', 'med', 'low', 'hi']);
  // the fresh gas goes down to 0.1 l/min, and an infant's tidal volume moves in 1 ml steps
  expect(await page.evaluate(() => window.__vent.ctrlDef('fgf').min)).toBe(0.1);
});

test('in manual ventilation the values and curves follow the photograph of the hospital machine: Ti/Ttot, no PEEP, an agent curve in place of volume', async ({ page }) => {
  await page.goto('/vent/flow.html');
  await switchOn(page);
  await checkout(page);
  await page.locator('#fk_start').click();
  await ff(page, 20);
  expect(await page.evaluate(() => [window.__vent.V.mode, JSON.stringify(window.__vent.V.wshow)])).toEqual(['MAN', '{"vol":false,"co2":true,"agent":true,"overlay":false}']);
  const man = await page.locator('.mgrid').innerText();
  expect(man).toContain('Ti/Ttot');
  expect(man).not.toContain('PEEP');
  expect(man).not.toContain('I:E');
  await page.locator('#manauto').click();
  await ff(page, 20);
  const auto = await page.locator('.mgrid').innerText();
  expect(auto).toContain('PEEP');
  expect(auto).toContain('I:E');
  expect(auto).not.toContain('Ti/Ttot');
  // the layout window offers the agent curve, and it can be switched off
  await page.locator('#fk_layout').click();
  await fl(page, 'wshow:agent').click();
  expect(await page.evaluate(() => window.__vent.V.wshow.agent)).toBe(false);
});

test('PRVC: the regulated pressure stops 5 cmH2O below the upper pressure limit, with the alarm Regulated Pressure Limited', async ({ page }) => {
  await page.goto('/vent/flow.html');
  await page.addStyleTag({ content: '#linkBanner{display:none!important}' });   // not linked to a session: the banner would cover the mode button
  await ventilating(page, 'APVcmv');
  const r = await page.evaluate(() => {
    const v = window.__vent;
    v.V.lim.phigh = 30; v.V.set.peep = 5; v.V.set.vt = 600; v.P.pr.C = 0.012;   // stiff lungs: 600 ml would need about 50 cmH2O
    v.ff(90);
    return { p: v.B.apvP, alarms: v.alarmIds(), name: v.alarmName('plimit'), ppeak: v.M.ppeak };
  });
  expect(r.p).toBeCloseTo(20, 1);            // 30 - 5 - PEEP 5
  expect(r.ppeak).toBeLessThanOrEqual(25.5);
  expect(r.alarms).toContain('plimit');
  expect(r.name).toBe('Regulated Pressure Limited');
});
