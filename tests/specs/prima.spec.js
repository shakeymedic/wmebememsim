// The fifth anaesthetic machine (vent/prima.html, generated from vent/a350.html by scripts/make-prima.mjs):
// mechanical flowmeters with a linkage that keeps 30% oxygen, a gas delivery switch, a bellows, and a separate
// ventilator with mode tabs down the edge of a small touch screen and a wheel to confirm. 44 px touch sizes.
const { test } = require('@playwright/test');
const { execFileSync } = require('child_process');
const path = require('path');
const { useFakeFirebase, trackErrors, openController, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const W = (dev, fn, arg) => dev.evaluate(fn, arg);
const ff = (dev, s) => dev.evaluate(t => window.__vent.ff(t), s);
const now = dev => W(dev, () => window.__vent.ventStateNow());
const tab = (dev, n) => dev.locator(`#mmenu [data-rm="${n}"]`);
const fl = (dev, g, d) => dev.locator(`#fbank [data-rf="${g}:${d}"]`);
const knob = dev => dev.locator('#knob');
const set = dev => W(dev, () => ({ o2: window.__vent.V.set.o2, fgf: window.__vent.V.set.fgf, carrier: window.__vent.V.set.carrier }));

async function startOnFifth(page, context, scenario, size) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator('[data-vent-device="prima"]').click();
  await expect(page.locator('[data-vent-device="prima"]')).toContainText('Penlon Prima SP2 style');
  await page.locator(`[data-vent-scenario="${scenario}"]`).click();
  if (await page.getByTestId('an-start-cold').count()) await page.getByTestId('an-start-cold').click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/model')).toBe('prima');
  const dev = await context.newPage();
  if (size) await dev.setViewportSize(size);
  const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(new RegExp(`/vent/prima\\.html\\?session=${code}$`), { timeout: 10000 });
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  await expect(dev.locator('.title')).toHaveText('Anaesthetic machine');
  return { code, dev, devErrors };
}
async function switchOn(dev) {
  await dev.locator('#kPower').click();
  await expect(dev.locator('#sbpage')).toContainText('Standby', { timeout: 10000 });
}
async function setTab(dev, k, turns) {
  await dev.locator(`#rcol [data-key="${k}"]`).click();
  await expect(dev.locator(`#rcol [data-key="${k}"]`)).toHaveClass(/sel|edit/);
  for (let i = 0; i < Math.abs(turns); i++) await dev.locator(turns > 0 ? '#kCW' : '#kCCW').click();
  await knob(dev).click();
}

test('vent/prima.html is up to date with the first machine and scripts/prima/, and shows no brand name', () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'make-prima.mjs'), '--check'], { stdio: 'pipe' });
});

test('a case on the fifth machine: mode tabs and the wheel, setting tabs, flowmeters with the 30% linkage, gas switch, Standby', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnFifth(page, context, 'an-arrest');
  await switchOn(dev);
  // the seven tabs, in the order on the screen
  expect(await W(dev, () => [...document.querySelectorAll('#mmenu [data-rm]')].map(b => b.textContent))).toEqual(['SMMV', 'SIMV', 'PSV', 'PRESS', 'VOLUME', 'SPONT', 'STANDBY']);
  await expect(tab(dev, 'STANDBY')).toHaveClass(/open/);
  // SPONT (the bag) from Standby: the tab, then the wheel
  await tab(dev, 'SPONT').click();
  expect((await now(dev)).state).not.toBe('ventilating');
  await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ state: 'ventilating', mode: 'MAN', label: 'SPONT', model: 'prima' });
  // VOLUME: the tab turns yellow, the wheel confirms
  await tab(dev, 'VOLUME').click();
  await expect(tab(dev, 'VOLUME')).toHaveClass(/pend/);
  expect((await now(dev)).mode).toBe('MAN');
  await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'SCMV', label: 'VOLUME' });
  await expect(tab(dev, 'VOLUME')).toHaveClass(/open/);
  await ff(dev, 30);
  // the setting tabs, with the measured tidal volume second
  const bar = (await dev.locator('#rcol').innerText()).replace(/\s+/g, ' ');
  expect(bar).toMatch(/VT SET \d+ mL VT MEAS \d+ mL SET \d+ bpm INSP TIME [\d.]+ secs PEEP (OFF|\d+) cmH2O LIMIT \d+ cmH2O/);
  await expect(dev.locator('#rnoteb')).toContainText('I:E');
  // a tab touched, the wheel turned, the wheel pressed
  const vt0 = await W(dev, () => window.__vent.V.set.vt);
  await setTab(dev, 'vt', -2);
  expect(await W(dev, () => window.__vent.V.set.vt)).toBeLessThan(vt0);
  // the boxes beside the curves: mixture, oxygen with limits, three measured values
  const side = (await dev.locator('#mmps').innerText()).replace(/\s+/g, ' ');
  expect(side).toMatch(/O2\+AIR %O2 \d+ \d+ \d+ MEAS bpm \d+ Pmax cmH2O \d+ Pmean cmH2O \d+/);
  // no CO2 or agent figure on this ventilator's screen
  expect(await W(dev, () => /CO2|MAC|Sev|Iso/.test(document.querySelector('#screen').innerText.replace(/cmH2O/g, '')))).toBe(false);
  // flowmeters: oxygen up, air off = 100% oxygen
  for (let i = 0; i < 12 && (await W(dev, () => window.__vent.R_S.f.air)) > 0; i++) await fl(dev, 'air', -1).click({ clickCount: 3 });
  while ((await W(dev, () => window.__vent.R_S.f.air)) > 0) await fl(dev, 'air', -1).click();
  expect((await set(dev)).o2).toBe(100);
  // nitrous oxide: the linkage stops it at 70%
  for (let i = 0; i < 40; i++) await fl(dev, 'n2o', 1).click();
  const s1 = await set(dev), f1 = await W(dev, () => window.__vent.R_S.f);
  expect(s1.carrier).toBe(1);
  expect(s1.o2).toBeGreaterThanOrEqual(30);
  expect(f1.n2o).toBeLessThanOrEqual(f1.o2 * 7 / 3 + 0.011);
  await expect(dev.locator('#mmps .rb.gas')).toContainText('N2O');
  // oxygen turned down takes the nitrous oxide down with it, and never closes
  for (let i = 0; i < 40; i++) await fl(dev, 'o2', -1).click();
  const f2 = await W(dev, () => window.__vent.R_S.f);
  expect(f2.o2).toBe(0.15);
  expect(f2.n2o).toBeLessThanOrEqual(0.36);
  expect((await set(dev)).o2).toBeGreaterThanOrEqual(30);
  // the gas delivery switch off: no fresh gas at all
  await dev.locator('#rgsw').click();
  expect((await set(dev)).fgf).toBe(0);
  await dev.locator('#rgsw').click();
  expect((await set(dev)).fgf).toBeGreaterThan(0);
  // the controller sets the fresh gas: the floats follow
  await W(dev, () => { window.__vent.V.set.o2 = 50; window.__vent.V.set.fgf = 4; window.__vent.V.set.carrier = 0; window.__vent.renderAll(); });
  const f3 = await W(dev, () => window.__vent.R_S.f);
  expect(Math.round((f3.o2 + 0.21 * f3.air) / (f3.o2 + f3.air) * 100)).toBe(50);
  expect(Math.round((f3.o2 + f3.air) * 10) / 10).toBe(4);
  // the Menu key: alarm limits, then set-up, then closed
  await dev.locator('#rkMenu').click();
  await expect(dev.locator('#win')).toBeVisible();
  await dev.locator('#rkMenu').click();
  await expect(dev.locator('#win')).toBeVisible();
  await dev.locator('#rkMenu').click();
  await expect(dev.locator('#win')).toBeHidden();
  await dev.locator('#kAudio').click();
  // PRESS, SIMV and PSV
  await tab(dev, 'PRESS').click(); await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'PCV+', label: 'PRESSURE' });
  await tab(dev, 'SIMV').click(); await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'SIMV', label: 'SIMV' });
  await expect(dev.locator('#mmps [data-key="trig"]')).toBeVisible();
  await tab(dev, 'PSV').click(); await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'SPONT', label: 'PSV' });
  // SMMV is not simulated: nothing changes
  await tab(dev, 'SMMV').click();
  expect((await now(dev)).mode).toBe('SPONT');
  // Standby
  await tab(dev, 'STANDBY').click();
  await knob(dev).click();
  await expect.poll(() => W(dev, () => window.__vent.V.standby)).toBe(true);
  expect(devErrors).toEqual([]);
  expect(errors).toEqual([]);
});

test('on a tablet, landscape and upright: every key on the fifth machine takes a 44 px touch', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFifth(page, context, 'an-arrest', { width: 1024, height: 768 });
  await switchOn(dev);
  await tab(dev, 'SIMV').click();
  await knob(dev).click();
  await ff(dev, 20);
  const small = () => dev.evaluate(() => [...document.querySelectorAll('#t1 button, #knob')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled && el.offsetParent !== null && el.tabIndex !== -1; }).map(el => {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy); if (!(top && (top === el || el.contains(top)))) return null;
    const ok = (dx, dy) => [[cx + dx - 20.5, cy + dy], [cx + dx + 20.5, cy + dy], [cx + dx, cy + dy - 20.5], [cx + dx, cy + dy + 20.5]].every(([x, y]) => { const at = document.elementFromPoint(x, y); return at && (at === el || el.contains(at)); });
    for (const d of [0, -6, 6, -9, 9, -12, 12, -15, 15, -18, 18, -21, 21]) if (ok(0, d) || ok(d, 0)) return null;
    return (el.id || el.dataset.rm || el.dataset.rf || el.getAttribute('aria-label') || el.outerHTML.slice(0, 90)) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
  }).filter(Boolean));
  const everywhere = async () => {
    const cut = () => dev.evaluate(() => { const b = document.querySelector('#win .wbody'); return b ? Math.max(0, b.scrollHeight - b.clientHeight - 1, b.scrollWidth - b.clientWidth - 1) : 0; });
    expect(await small()).toEqual([]);
    await dev.locator('#rcol [data-key="peep"]').click();
    expect(await small()).toEqual([]);
    for (const step of ['limits', 'setup']) {
      await dev.locator('#rkMenu').click();
      await expect(dev.locator('#win')).toBeVisible();
      expect([step, ...(await small())]).toEqual([step]);
      expect([step, await cut()]).toEqual([step, 0]);
    }
    await dev.locator('#rkMenu').click();
    await expect(dev.locator('#win')).toBeHidden();
  };
  await everywhere();
  await dev.screenshot({ path: 'test-results/prima-landscape.png' });
  await dev.setViewportSize({ width: 768, height: 1024 });
  await expect(dev.locator('#t1')).toHaveClass(/portrait/);
  await everywhere();
  await dev.screenshot({ path: 'test-results/prima-portrait.png' });
  expect(devErrors).toEqual([]);
});
