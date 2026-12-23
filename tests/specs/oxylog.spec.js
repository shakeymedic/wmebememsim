// The second transport ventilator (vent/oxylog.html, generated from vent/c6.html by
// scripts/make-oxylog.mjs with scripts/oxylog/): the Ventilator Sim card's machine choice, the
// tablet moving itself to the page, and the machine's own way of working (mode keys confirmed
// with the rotary knob, four control knobs that act at once, settings on the screen).
const { test } = require('@playwright/test');
const { execFileSync } = require('child_process');
const path = require('path');
const { useFakeFirebase, trackErrors, openController, expandSection, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const logHas = (page, re) => page.evaluate((src) => window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)), re.source);
const state = (dev) => dev.evaluate(() => window.__vent.ventStateNow());

async function openMachine(page, context, scenario) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Ventilator Sim', exact: true }).click();
  await page.locator('[data-vent-device="oxylog"]').click();
  await page.locator(`[data-vent-scenario="${scenario}"]`).click();
  await page.getByRole('button', { name: 'Start Ventilator Sim' }).click();
  await expect.poll(() => live(page, code, '/vent/model')).toBe('oxylog');
  const dev = await context.newPage();
  const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(new RegExp(`/vent/oxylog\\.html\\?session=${code}$`), { timeout: 10000 });
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  return { code, dev, devErrors };
}
async function switchOn(dev) {
  await dev.locator('#oxStart').click();
  await expect(dev.locator('#oxSbv')).toContainText('STANDBY', { timeout: 10000 });
}

test('vent/oxylog.html is up to date with the page and files it is generated from', () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'make-oxylog.mjs'), '--check']);
});

test('Ventilator Sim offers the second transport ventilator with every transport scenario', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => ({
    t1: window.VentSim.forDevice('t1').map(s => s.id),
    ox: window.VentSim.forDevice('oxylog').map(s => s.id),
    modes: window.VENT_PROFILES.modesFor('oxylog').map(m => m[0]),
    make: window.VENT_PROFILES.MODEL_MAKE.oxylog
  }));
  expect(r.ox).toEqual(r.t1);
  expect(r.modes).toEqual(['SCMV', 'SIMV', 'PSIMV+', 'SPONT', 'NIV']);
  expect(r.make).toContain('Oxylog');
});

test('the tablet opens the second transport ventilator; mode keys, knobs and on-screen settings work', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await openMachine(page, context, 'post-rsi');
  await expect(dev.locator('.title')).toHaveText('Transport ventilator 2');
  // no maker's or product name on the machine page
  expect(await dev.evaluate(() => document.body.innerText)).not.toMatch(/Dr[aä]ger|Oxylog|Hamilton/i);

  // switched off at first; the Start/Standby key switches it on, and it self-tests into standby
  expect((await state(dev)).state).toBe('off');
  await switchOn(dev);
  // an intubated, paralysed patient: volume control, mandatory (trigger off)
  expect(await state(dev)).toMatchObject({ state: 'standby', mode: 'SCMV', label: 'VC-CMV', model: 'oxylog' });

  // the device check is the last setting in standby: choose it with the rotary knob and press
  await dev.evaluate(() => { const v = window.__vent; const i = v.oxItems().findIndex(x => x.k === 'chk'); while (v.OX.cur !== i) v.oxTurn(1); });
  await expect(dev.locator('#oxSet .cell.cur')).toContainText('Device check');
  await dev.locator('#kPress').click();
  await expect(dev.locator('#oxFull')).toContainText('Device check');
  await expect.poll(() => logHas(page, /^Ventilator: Device check passed/), { timeout: 20000 }).toBe(true);

  // the control knobs act at once: tidal volume by its knob (arrow keys turn it), with one log line
  await dev.locator('[data-oxdial="vt"] .ox-dial').focus();
  const vt0 = await dev.evaluate(() => window.__vent.V.set.vt);
  for (let i = 0; i < 5; i++) await dev.keyboard.press('ArrowLeft');
  expect(await dev.evaluate(() => window.__vent.V.set.vt)).toBe(vt0 - 50);
  await expect.poll(() => logHas(page, new RegExp(`^Ventilator: Setting changed: VT ${vt0 - 50}`))).toBe(true);
  // the maximum pressure knob is the pressure limit itself
  await dev.evaluate(() => window.__vent.oxDialSet('phigh', 35));
  expect(await dev.evaluate(() => [window.__vent.V.lim.phigh, window.__vent.V.set.plim])).toEqual([35, 35]);

  // start ventilating
  await dev.locator('#oxStart').click();
  await expect.poll(async () => (await state(dev)).state).toBe('ventilating');
  await expect.poll(() => logHas(page, /^Ventilator: Ventilation started \(VC-CMV\)/)).toBe(true);
  await expect(dev.locator('#oxMode')).toHaveText('VC-CMV');
  await dev.waitForTimeout(12000);
  const mon = (await state(dev)).mon;
  expect(Math.abs(mon.vte - (vt0 - 50))).toBeLessThan(40);
  expect(mon.ppeak).toBeGreaterThan(mon.peep);
  await expect(dev.locator('#oxVals')).toContainText('MVe');
  await dev.locator('#oxValues').click();
  await expect(dev.locator('#oxVals')).toContainText('FiO2');

  // a setting on the screen: touch it (or choose it with the knob), turn, press to confirm
  await dev.locator('#oxSet .cell', { hasText: 'Trigger' }).click();
  await dev.locator('#oxSet .cell', { hasText: 'Trigger' }).click();
  await expect(dev.locator('#oxSet .cell.ed')).toContainText('Trigger');
  await dev.locator('#kCW').click(); await dev.locator('#kCW').click(); await dev.locator('#kCW').click();
  await dev.locator('#kPress').click();
  // with a trigger set, mandatory volume control becomes assist-control
  await expect(dev.locator('#oxMode')).toHaveText('VC-AC');
  expect(await dev.evaluate(() => window.__vent.V.set.trig)).toBe(3);

  // PEEP stops at 10 until released with a press
  await dev.evaluate(() => { const v = window.__vent; const i = v.oxItems().findIndex(x => x.k === 'peep'); v.OX.cur = i; v.oxPress(); for (let n = 0; n < 9; n++) v.oxTurn(1); });
  expect(await dev.evaluate(() => window.__vent.OX.edit.val)).toBe(10);
  await dev.locator('#kPress').click();                       // releases the stop
  await dev.locator('#kCW').click(); await dev.locator('#kCW').click();
  await dev.locator('#kPress').click();                       // confirms 12
  expect(await dev.evaluate(() => window.__vent.V.set.peep)).toBe(12);

  // a mode key waits for the rotary knob
  await dev.locator('[data-oxmode="SIMV"]').click();
  await expect(dev.locator('#oxMode')).toHaveText('VC-SIMV ?');
  expect((await state(dev)).mode).toBe('SCMV');
  await dev.locator('#kPress').click();
  await expect(dev.locator('#oxMode')).toHaveText('VC-SIMV');
  await expect.poll(() => logHas(page, /^Ventilator: Mode changed VC-AC \u2192 VC-SIMV/)).toBe(true);
  // pressure control: the inspiratory pressure is absolute and stays put when PEEP moves
  await dev.evaluate(() => { window.__vent.remoteCommand({ type: 'mode', key: 'PSIMV+' }); });
  const abs = await dev.evaluate(() => window.__vent.oxCur({ k: 'pabs' }));
  await dev.evaluate(() => { const v = window.__vent; const i = v.oxItems().findIndex(x => x.k === 'peep'); v.OX.cur = i; v.oxPress(); v.oxTurn(-1); v.oxTurn(-1); v.oxPress(); });
  expect(await dev.evaluate(() => [window.__vent.V.set.peep, window.__vent.oxCur({ k: 'pabs' })])).toEqual([10, abs]);

  // standby asks for the rotary knob
  await dev.locator('#oxStart').click();
  await expect(dev.locator('#oxInfo')).toContainText('Standby?');
  await dev.locator('#kPress').click();
  await expect.poll(async () => (await state(dev)).state).toBe('standby');

  // the controller names the machine and can still drive it
  await expandSection(page, 'vent');
  await expect(page.getByTestId('vent-mirror')).toContainText('Transport ventilator 2');
  await dev.screenshot({ path: test.info().outputPath('oxylog.png') });
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('a mask patient: SpnCPAP with NIV switched on, pressure support, and a disconnection alarms', async ({ page, context }) => {
  const { dev, devErrors } = await openMachine(page, context, 'copd-niv');
  await switchOn(dev);
  expect(await state(dev)).toMatchObject({ mode: 'SPONT', label: 'SpnCPAP' });
  // NIV is on the second settings page
  await dev.evaluate(() => { const v = window.__vent; const i = v.oxItems().findIndex(x => x.k === 'niv'); v.OX.cur = i; v.oxPress(); v.oxTurn(1); v.oxPress(); });
  expect(await state(dev)).toMatchObject({ mode: 'NIV', label: 'SpnCPAP NIV' });
  await dev.evaluate(() => { const v = window.__vent; const i = v.oxItems().findIndex(x => x.k === 'ps'); v.OX.cur = i; v.oxPress(); for (let n = 0; n < 12; n++) v.oxTurn(1); v.oxPress(); });
  await expect(dev.locator('#oxMode')).toHaveText('SpnCPAP/PS NIV');
  await dev.locator('#oxStart').click();
  await expect.poll(() => logHas(page, /^Ventilator: Ventilation started \(SpnCPAP\/PS NIV\)/)).toBe(true);
  await dev.waitForTimeout(15000);
  const s = await state(dev);
  expect(s.mon.vte).toBeGreaterThan(150);
  expect(s.mon.ftot).toBeGreaterThan(8);
  // the facilitator pulls the circuit off: a high-priority alarm on the top line and the red lamp
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'SET_VENT_CONFIG', payload: { probs: 'disc' } }));
  // (the low minute volume alarm needs 30 to 40 seconds of no expired volume before it comes in)
  await expect(dev.locator('#oxTop .alm')).toContainText('!!!', { timeout: 70000 });
  await expect(dev.locator('#oxLampR')).toHaveClass(/on/);
  // Alarm silence lights its key
  await dev.locator('#oxSilence').click();
  await expect(dev.locator('#oxSilence')).toHaveClass(/lit/);
  expect(devErrors).toEqual([]);
});
