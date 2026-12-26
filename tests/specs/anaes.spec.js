// The anaesthetic monitor: the gas and spirometry model (data/anaes.js), the controller's
// Anaesthesia panel, the anaesthetic layout on the patient monitor, and the link to the
// simulator's own anaesthetic machine screen.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expandSection, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test.describe('the gas and spirometry model', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/index.html'); });

  test('MAC: the manual\'s values at 40 years, its age correction and its worked example', async ({ page }) => {
    const r = await page.evaluate(() => {
      const A = window.ANAES;
      return { sev40: A.macAge(A.AGENTS.sev.mac40, 40), iso40: A.AGENTS.iso.mac40, des40: A.AGENTS.des.mac40, n2o: A.N2O_MAC40,
        sev1: A.macAge(2.1, 1), sev80: A.macAge(2.1, 80), iso32: A.macAge(1.15, 32), n2o32: A.macAge(105, 32),
        example: A.xmac('iso', 0.65, 69, 32), infant: A.macAge(2.1, 0.2) };
    });
    expect(r.sev40).toBeCloseTo(2.1, 5);
    expect(r.iso40).toBe(1.15); expect(r.des40).toBe(6.0); expect(r.n2o).toBe(105);
    expect(r.sev1).toBeCloseTo(2.1 * Math.pow(10, 0.00269 * 39), 5);      // younger: more agent for 1 MAC
    expect(r.sev80).toBeCloseTo(2.1 * Math.pow(10, -0.00269 * 40), 5);    // older: less
    expect(r.iso32).toBeCloseTo(1.21, 2);                                  // the manual's example: 1.21 Vol%
    expect(r.n2o32).toBeCloseTo(110, 0);                                   // and 110 Vol%
    expect(r.example).toBeCloseTo(1.2, 1);                                 // 0.54 + 0.63 = 1.2
    expect(r.infant).toBeCloseTo(r.sev1, 5);                               // the equation holds from 1 year: younger uses 1
  });

  test('fresh gas: oxygen settles at (FGF x FO2 - uptake) / (FGF - uptake), faster at a higher flow', async ({ page }) => {
    const r = await page.evaluate(() => {
      const A = window.ANAES;
      const run = (cfg, secs) => { let a = A.clean({ on: true, ...cfg }); for (let s = 0; s < secs; s += 2) a.g = A.step(a, 2, 5.4, true); return a.g; };
      return { low: run({ fgf: 0.5, fgo2: 50 }, 7200), high: run({ fgf: 6, fgo2: 50 }, 1800),
        fast60: run({ fgf: 10, fgo2: 100 }, 60).fio2, slow60: run({ fgf: 1, fgo2: 100 }, 60).fio2,
        n2o: run({ fgf: 6, fgo2: 30, carrier: 'n2o' }, 1800), n2oMin: A.clean({ carrier: 'n2o', fgo2: 21 }).fgo2 };
    });
    expect(r.low.fio2).toBeCloseTo(5, 0);   // oxygen in equals uptake: the circle runs hypoxic, down to the model's 5% floor
    expect(r.high.fio2).toBeCloseTo((6 * 0.5 - 0.25) / (6 - 0.25) * 100, 0);      // 47.8%
    expect(r.fast60).toBeGreaterThan(r.slow60 + 30);
    expect(r.high.eto2).toBeCloseTo(r.high.fio2 - 5, 0);
    expect(r.n2o.fin2o).toBeGreaterThan(65); expect(r.n2o.etn2o).toBeCloseTo(r.n2o.fin2o * 0.9, 0);
    expect(r.n2oMin).toBe(25);                                                     // no hypoxic mixture with N2O
  });

  test('agent: washes in towards the vaporiser setting, end-tidal behind inspired, slower at low flow, and washes out', async ({ page }) => {
    const r = await page.evaluate(() => {
      const A = window.ANAES;
      let a = A.clean({ on: true, vap: 2, fgf: 6, fgo2: 50 });
      const at = {};
      for (let s = 0; s <= 900; s += 2) { if ([60, 300, 900].includes(s)) at[s] = { ...a.g }; a.g = A.step(a, 2, 5.4, true); }
      let low = A.clean({ on: true, vap: 2, fgf: 1, fgo2: 50 });
      for (let s = 0; s < 300; s += 2) low.g = A.step(low, 2, 5.4, true);
      let out = A.clean({ ...a, vap: 0, fgf: 10 });
      for (let s = 0; s < 300; s += 2) out.g = A.step(out, 2, 5.4, true);
      let apnoea = A.clean({ on: true, vap: 2, fgf: 6 });
      for (let s = 0; s < 300; s += 2) apnoea.g = A.step(apnoea, 2, 0, false);
      return { at, low: low.g, out: out.g, apnoea: apnoea.g };
    });
    expect(r.at[60].fiag).toBeGreaterThan(r.at[60].etag);
    expect(r.at[300].etag).toBeGreaterThan(r.at[60].etag);
    expect(r.at[900].fiag).toBeCloseTo(2, 1);
    expect(r.at[900].etag).toBeCloseTo(1.7, 1);                 // Et/Fi 0.85
    expect(r.low.etag).toBeLessThan(r.at[300].etag - 0.5);      // low flow: the circle fills slowly
    expect(r.out.etag).toBeLessThan(0.2);
    expect(r.apnoea.etag).toBe(0);                              // no breaths: nothing reaches the lungs
  });

  test('loops: each lung pattern changes the numbers the way it should', async ({ page }) => {
    const r = await page.evaluate(() => {
      const A = window.ANAES, out = {};
      Object.keys(A.LUNGS).forEach(l => ['vc', 'pc'].forEach(mode => {
        const b = A.breath(A.mechOf(A.clean({ lung: l, vent: { mode } }), 12, 70));
        out[l + '_' + mode] = { ppeak: b.ppeak, pplat: b.pplat, vti: b.vti, vte: b.vte, mv: b.mv, comp: b.comp, autopeep: b.autopeep, n: b.p.length, endV: b.v[b.v.length - 1], minF: Math.min(...b.f) };
      }));
      const child = A.breath(A.mechOf(A.clean({ vent: { mode: 'vc', vt: 120 } }), 24, 15));
      return { out, off: A.breath(A.mechOf(A.clean({ conn: false }), 12, 70)), apnoea: A.breath(A.mechOf(A.clean({}), 0, 70)), child: { comp: child.comp, vte: child.vte } };
    });
    const o = r.out;
    expect(o.normal_vc.vti).toBeCloseTo(450, 0); expect(o.normal_vc.vte).toBeCloseTo(450, -1);
    expect(o.normal_vc.mv).toBeCloseTo(5.4, 1);
    expect(o.normal_vc.comp).toBeCloseTo(56, 0);
    expect(o.normal_vc.pplat).toBeCloseTo(5 + 450 / 56, 0);                       // PEEP + VT / C
    expect(o.normal_vc.ppeak).toBeGreaterThan(o.normal_vc.pplat);
    expect(o.stiff_vc.pplat).toBeGreaterThan(o.normal_vc.pplat + 8);              // stiff lungs: both pressures up
    expect(o.stiff_vc.ppeak - o.stiff_vc.pplat).toBeLessThan(4);
    expect(o.kink_vc.ppeak - o.kink_vc.pplat).toBeGreaterThan(8);                 // kinked tube: peak up, plateau not
    expect(o.kink_vc.pplat).toBeLessThan(o.normal_vc.pplat + 3);
    expect(o.bronchospasm_vc.autopeep).toBeGreaterThan(2);                        // gas trapping
    expect(o.trapping_vc.autopeep).toBeGreaterThan(1);
    expect(o.leak_vc.vte).toBeLessThan(o.leak_vc.vti * 0.8);                      // a leak: less comes back than went in
    expect(o.leak_vc.endV).toBeGreaterThan(80);                                   // so the loop does not close
    expect(o.normal_vc.endV).toBeLessThan(5);
    expect(o.stiff_pc.vte).toBeLessThan(o.normal_pc.vte * 0.6);                   // pressure control: stiff lungs lose volume
    expect(o.endobronchial_vc.comp).toBeLessThan(o.normal_vc.comp * 0.7);
    expect(r.off).toBeNull(); expect(r.apnoea).toBeNull();
    expect(r.child.comp).toBeCloseTo(12, 0); expect(r.child.vte).toBeCloseTo(120, -1);
  });

  test('a configuration from anywhere is cleaned: unknown keys dropped, numbers clamped', async ({ page }) => {
    const r = await page.evaluate(() => window.ANAES.clean({ on: 1, src: 'x', agent: 'halothane', vap: 99, fgf: -3, fgo2: 500, lung: 'nope', evil: '<script>',
      vent: { mode: 'zz', vt: 1e9, peep: -5 }, ov: { etag: 99, bogus: 1, fio2: 'abc' }, lim: { maclo: 9 }, g: { fio2: 'x' } }));
    expect(r).toMatchObject({ on: true, src: 'manual', agent: 'sev', vap: 8, fgf: 0.2, fgo2: 100, lung: 'normal' });
    expect(r.vent).toMatchObject({ mode: 'vc', vt: 1500, peep: 0 });
    expect(r.ov).toEqual({ etag: 18 }); expect(r.lim.maclo).toBe(1.5); expect(r.g.fio2).toBe(21); expect(r.evil).toBeUndefined();
  });
});

// A controller in Quick Sim with capnography on, the Anaesthesia section open, and a linked monitor.
async function setUp(page, context) {
  const errors = trackErrors(page);
  const code = await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await page.evaluate(() => window.__simEngine.dispatch({ type: 'TOGGLE_ETCO2' }));
  await expandSection(page, 'anaes');
  const mon = await context.newPage();
  const monErrors = trackErrors(mon);
  await mon.goto('/index.html?mode=monitor&session=' + code);
  return { code, mon, errors, monErrors };
}

test('switching it on shows gases and spirometry on the patient monitor; switching it off takes them away', async ({ page, context }) => {
  const { code, mon, errors, monErrors } = await setUp(page, context);
  await expect(mon.getByTestId('anaes-monitor')).toHaveCount(0);
  await page.getByTestId('anaes-on').click();
  await expect.poll(() => live(page, code, '/anaes/on')).toBe(true);
  await expect(mon.getByTestId('anaes-monitor')).toBeVisible();
  await expect(mon.getByTestId('am-fi-o2')).toHaveText('21');
  await expect(mon.getByTestId('am-ppeak').locator('[data-value]')).toHaveText('16');
  await expect(mon.getByTestId('am-vte').locator('[data-value]')).toHaveText(/^4[45]\d$/);
  await expect(mon.getByTestId('am-et-co2')).not.toHaveText('--');
  for (const id of ['am-paw', 'am-flow', 'am-pv', 'am-fv']) {
    await expect(mon.getByTestId(id)).toBeVisible();
    // each canvas has been drawn on (not blank)
    await expect.poll(() => mon.getByTestId(id).evaluate(cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })).toBeGreaterThan(200);
  }
  await expect(page.locator('[data-testid="log-entry"], body')).toContainText('Anaesthetic monitor: switched on');
  await page.getByRole('group', { name: 'Anaesthetic monitor on or off' }).getByRole('button', { name: 'Off' }).click();
  await expect.poll(() => live(page, code, '/anaes')).toBeFalsy();
  await expect(mon.getByTestId('anaes-monitor')).toHaveCount(0);
  expect(errors).toEqual([]); expect(monErrors).toEqual([]);
});

test('presets, the vaporiser and lungs: the monitor follows the controller', async ({ page, context }) => {
  const { code, mon, errors, monErrors } = await setUp(page, context);
  await page.getByTestId('anaes-on').click();
  await page.getByTestId('anaes-preset-maint').click();
  await expect(mon.getByTestId('am-row-ag')).toBeVisible();
  await expect(mon.getByTestId('am-row-ag')).toContainText('Sev');
  const mac = Number(await mon.getByTestId('am-mac').textContent());
  expect(mac).toBeGreaterThan(0.8); expect(mac).toBeLessThan(1.4);
  await expect(page.getByTestId('anaes-mac')).toHaveText(mac.toFixed(1));        // controller and monitor agree
  const g = await live(page, code, '/anaes/g');
  expect(g.fiag).toBeGreaterThan(g.etag); expect(g.fio2).toBeLessThan(46);         // uptake lowers inspired oxygen below the 50% set

  // desflurane has its own colour, name and MAC
  await page.getByRole('group', { name: 'Volatile agent' }).getByRole('button', { name: 'Desflurane' }).click();
  await page.getByTestId('anaes-vap').getByRole('button', { name: /up$/ }).click();
  await expect(mon.getByTestId('am-row-ag')).toContainText('Des');
  await expect.poll(() => live(page, code, '/anaes/g/etag')).toBeLessThan(0.5);   // the old agent's level is not carried over

  // bronchospasm: higher peak pressure on the monitor
  const before = Number(await mon.getByTestId('am-ppeak').locator('[data-value]').textContent());
  await page.getByTestId('anaes-lung').selectOption('bronchospasm');
  await expect.poll(async () => Number(await mon.getByTestId('am-ppeak').locator('[data-value]').textContent())).toBeGreaterThan(before + 5);

  // disconnection: end-tidal values and spirometry go blank
  await page.getByRole('group', { name: 'Breathing circuit' }).getByRole('button', { name: 'Disconnected' }).click();
  await expect(mon.getByTestId('am-et-o2')).toHaveText('--');
  await expect(mon.getByTestId('am-vte').locator('[data-value]')).toHaveText('--');
  await expect(mon.getByTestId('am-mac')).toHaveText('--');
  expect(errors).toEqual([]); expect(monErrors).toEqual([]);
});

test('a typed value is held on the monitor, and the gas alarms show', async ({ page, context }) => {
  const { code, mon } = await setUp(page, context);
  await page.getByTestId('anaes-on').click();
  await page.getByTestId('anaes-override').locator('summary').click();
  await page.getByTestId('anaes-ov-etag').fill('2.4');
  await page.getByTestId('anaes-ov-etag').press('Enter');
  await expect(mon.getByTestId('am-et-ag')).toHaveText('2.4');
  await expect.poll(() => live(page, code, '/anaes/ov/etag')).toBe(2.4);
  // exhausted soda lime: inspired CO2 above the limit
  await page.getByTestId('anaes-ov-fico2').fill('1.2');
  await page.getByTestId('anaes-ov-fico2').press('Enter');
  await expect(mon.getByTestId('am-alarm')).toContainText('Inspired CO2 high');
  await expect(mon.getByTestId('am-fi-co2')).toHaveText('1.2');
  // hypoxic mixture
  await page.getByTestId('anaes-ov-fio2').fill('17');
  await page.getByTestId('anaes-ov-fio2').press('Enter');
  await expect(mon.getByTestId('am-alarm')).toContainText('FiO2 low');
  await page.getByRole('button', { name: 'Clear all typed values' }).click();
  await expect(mon.getByTestId('am-alarm')).toHaveCount(0);
  await expect.poll(() => live(page, code, '/anaes/ov')).toBeFalsy();
});

test('following the machine: the monitor shows the anaesthetic machine screen\'s own readings', async ({ page, context }) => {
  const { code, mon } = await setUp(page, context);
  await page.getByTestId('anaes-on').click();
  await page.getByRole('group', { name: 'Where the values come from' }).getByRole('button', { name: 'Follow the machine' }).click();
  await expect(page.getByTestId('anaes-machine')).toContainText('No anaesthetic machine screen is linked');
  // a linked anaesthetic machine publishes its mirror (as vent/a350.html does once a second)
  await page.evaluate((c) => window.db.ref(`sessions/${c}/ventState/machine01`).set({ state: 'ventilating', mode: 'SCMV', label: 'VC-CMV', model: 'a350', ts: Date.now(),
    mon: { ppeak: 22, pplat: 17, peep: 5, vte: 480, mv: 5.8, ftot: 12, fio2: 48, eto2: 43.5, fiag: 2.6, etag: 2.1, fin2o: 0, etn2o: 0, fico2: 0, mac: 1 } }), code);
  await expect(page.getByTestId('anaes-machine')).toContainText('Following the anaesthetic machine screen (VC-CMV)');
  await expect(mon.getByTestId('am-et-ag')).toHaveText('2.1');
  await expect(mon.getByTestId('am-fi-o2')).toHaveText('48');
  await expect(mon.getByTestId('am-mac')).toHaveText('1.0');
  await expect(mon.getByTestId('am-vte').locator('[data-value]')).toHaveText(/^4[78]\d$/);
  await expect(mon.getByTestId('am-comp').locator('[data-value]')).toHaveText('40');           // 480 mL / (17 - 5)
  await expect(mon.getByTestId('am-pplat').locator('[data-value]')).toHaveText('17');
});
