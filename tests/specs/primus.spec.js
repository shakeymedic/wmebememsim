// The fourth anaesthetic machine (vent/primus.html, generated from vent/a350.html by scripts/make-primus.mjs): a
// screen that is not touched on the real thing (a key beside or under each label, a rotary knob to change and
// confirm), mode keys with lamps under the screen, pressure support that synchronises the Volume and Pressure
// modes, and 44 px touch sizes on a tablet.
const { test } = require('@playwright/test');
const { execFileSync } = require('child_process');
const path = require('path');
const { useFakeFirebase, trackErrors, openController, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const logHas = (page, re) => page.evaluate((src) => window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)), re.source);
const W = (dev, fn, arg) => dev.evaluate(fn, arg);
const ff = (dev, s) => dev.evaluate(t => window.__vent.ff(t), s);
const now = dev => W(dev, () => window.__vent.ventStateNow());
const pk = (dev, k) => dev.locator(`#t1 [data-pk="${k}"]`);
const knob = dev => dev.locator('#knob');

async function startOnFourth(page, context, scenario, size) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator('[data-vent-device="primus"]').click();
  await expect(page.locator('[data-vent-device="primus"]')).toContainText('Dräger Primus style');
  await page.locator(`[data-vent-scenario="${scenario}"]`).click();
  if (await page.getByTestId('an-start-cold').count()) await page.getByTestId('an-start-cold').click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/model')).toBe('primus');
  const dev = await context.newPage();
  if (size) await dev.setViewportSize(size);
  const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(new RegExp(`/vent/primus\\.html\\?session=${code}$`), { timeout: 10000 });
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  await expect(dev.locator('.title')).toHaveText('Anaesthetic machine');
  return { code, dev, devErrors };
}
async function switchOn(dev) {
  await dev.locator('#kPower').click();
  await expect(dev.locator('#sbpage')).toContainText('Standby', { timeout: 10000 });
}
// a setting: the key under its label, the knob turned, the knob pressed
async function setKey(dev, k, turns) {
  const slot = await W(dev, key => document.querySelector(`#tbar [data-key="${key}"]`).dataset.slot, k);
  await pk(dev, 'slot:' + slot).click();
  await expect(dev.locator(`#tbar [data-key="${k}"]`)).toHaveClass(/sel|edit/);
  for (let i = 0; i < Math.abs(turns); i++) await dev.locator(turns > 0 ? '#kCW' : '#kCCW').click();
  await knob(dev).click();
}

test('vent/primus.html is up to date with the first machine and scripts/primus/, and shows no brand name', () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'make-primus.mjs'), '--check'], { stdio: 'pipe' });
});

test('a case on the fourth machine: mode keys and the knob, the keys under and beside the screen, pressure support, carrier gas, Standby', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnFourth(page, context, 'an-arrest');
  await switchOn(dev);
  // Man. Spont. from Standby: the key, then the knob
  await pk(dev, 'mode:MAN').click();
  expect((await now(dev)).state).not.toBe('ventilating');
  await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ state: 'ventilating', mode: 'MAN', label: 'Man. Spont.', model: 'primus' });
  await expect(dev.locator('#pkMAN')).toHaveClass(/lit/);
  // the Volume mode: key, knob; pressure support is OFF, so the breaths are not synchronised
  await pk(dev, 'mode:VOL').click();
  expect((await now(dev)).mode).toBe('MAN');
  await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'SCMV', label: 'Volume' });
  await expect.poll(() => logHas(page, /Volume/)).toBe(true);
  await expect(dev.locator('#pkVOL')).toHaveClass(/lit/);
  await expect(dev.locator('#hdrPat')).toHaveText('Volume');
  await ff(dev, 30);
  // the labels along the bottom, in this machine's order and words, with hPa
  expect(await W(dev, () => [...document.querySelectorAll('#tbar [data-key]')].sort((x, y) => x.getBoundingClientRect().left - y.getBoundingClientRect().left).map(b => b.dataset.key))).toEqual(['o2', 'fgf', 'pmax', 'vt', 'rate', 'ti', 'ps', 'peep']);
  const bar = (await dev.locator('#tbar').innerText()).replace(/\s+/g, ' ');
  expect(bar).toMatch(/Pmax \d+ hPa VT \d+ mL freq\. \d+ 1\/min Tinsp [\d.]+ sec ΔPps OFF hPa PEEP \d+ hPa extra settings FRESH GAS O2 \d+ % flow [\d.]+ L\/min/);
  // a key under the screen, the knob turned, the knob pressed
  const peep0 = await W(dev, () => window.__vent.V.set.peep);
  await setKey(dev, 'peep', 3);
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(peep0 + 3);
  // pressure support given a value: the same Volume mode, now synchronised
  await setKey(dev, 'ps', 10);
  expect(await W(dev, () => window.__vent.V.set.ps)).toBeGreaterThan(0);
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'SIMV', label: 'Volume' });
  // the numbers beside the curves and the gas table
  await ff(dev, 30);
  const nums = (await dev.locator('#mmps').innerText()).replace(/\s+/g, ' ');
  expect(nums).toMatch(/etCO2 [\d.]+ kPa inCO2 [\d.]+ MV [\d.]+ VT \d+ Freq\. \d+ PEAK \d+ PLAT \d+ PEEP \d+/);
  await expect(dev.locator('#pgas')).toContainText('insp.');
  await expect(dev.locator('#pgas')).toContainText('MAC');
  // carrier gas: the N2O key, then the knob
  await pk(dev, 'gas:1').click();
  expect(await W(dev, () => window.__vent.V.set.carrier)).toBe(0);
  await knob(dev).click();
  expect(await W(dev, () => window.__vent.V.set.carrier)).toBe(1);
  await expect(dev.locator('#pkN2O')).toHaveClass(/lit/);
  await pk(dev, 'gas:0').click();
  await knob(dev).click();
  expect(await W(dev, () => window.__vent.V.set.carrier)).toBe(0);
  // the keys beside the screen: alarm limits, loops, timer; the home key closes a window
  await pk(dev, 'soft:0').click();
  await expect(dev.locator('#win')).toBeVisible();
  await pk(dev, 'home').click();
  await expect(dev.locator('#win')).toBeHidden();
  await pk(dev, 'soft:5').click();
  expect(await W(dev, () => window.__vent.V.gfx)).toBe('loops');
  await pk(dev, 'view').click();
  expect(await W(dev, () => window.__vent.V.gfx)).toBe('wave');
  await pk(dev, 'soft:7').click();
  await expect(dev.locator('#mmenu [data-slot="r7"]')).toContainText('stop');
  // silence
  await dev.locator('#kAudio').click();
  // the Pressure mode and pressure support
  await pk(dev, 'mode:PRES').click();
  await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'PSIMV+', label: 'Pressure' });
  await pk(dev, 'mode:PS').click();
  await knob(dev).click();
  await expect.poll(() => now(dev)).toMatchObject({ mode: 'SPONT', label: 'Press. Support' });
  // Standby
  await dev.locator('#kPower').click();
  await knob(dev).click();
  await expect.poll(() => W(dev, () => window.__vent.V.standby)).toBe(true);
  // no pressure in cmH2O on the screen of this machine
  expect(await W(dev, () => document.querySelector('#screen').innerText.includes('cmH2O'))).toBe(false);
  expect(devErrors).toEqual([]);
  expect(errors).toEqual([]);
});

test('on a tablet, landscape and upright: every key on the fourth machine takes a 44 px touch', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFourth(page, context, 'an-arrest', { width: 1024, height: 768 });
  await switchOn(dev);
  await pk(dev, 'mode:VOL').click();
  await knob(dev).click();
  await ff(dev, 20);
  const small = () => dev.evaluate(() => [...document.querySelectorAll('#t1 button, #knob')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled && el.offsetParent !== null && el.tabIndex !== -1; }).map(el => {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy); if (!(top && (top === el || el.contains(top)))) return null;
    const ok = (dx, dy) => [[cx + dx - 20.5, cy + dy], [cx + dx + 20.5, cy + dy], [cx + dx, cy + dy - 20.5], [cx + dx, cy + dy + 20.5]].every(([x, y]) => { const at = document.elementFromPoint(x, y); return at && (at === el || el.contains(at)); });
    for (const d of [0, -6, 6, -9, 9, -12, 12, -15, 15, -18, 18, -21, 21]) if (ok(0, d) || ok(d, 0)) return null;
    return (el.id || el.dataset.pk || el.getAttribute('aria-label') || el.outerHTML.slice(0, 90) || el.dataset.key || el.dataset.slot || el.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
  }).filter(Boolean));
  const everywhere = async () => {
    const cut = () => dev.evaluate(() => { const b = document.querySelector('#win .wbody'); return b ? Math.max(0, b.scrollHeight - b.clientHeight - 1, b.scrollWidth - b.clientWidth - 1) : 0; });
    expect(await small()).toEqual([]);
    await pk(dev, 'slot:v5').click();
    expect(await small()).toEqual([]);
    await pk(dev, 'home').click();
    for (const i of [0, 2, 3, 4, 6]) {
      await pk(dev, 'soft:' + i).click();
      await expect(dev.locator('#win')).toBeVisible();
      expect(['soft' + i, ...(await small())]).toEqual(['soft' + i]);
      expect(['soft' + i, await cut()]).toEqual(['soft' + i, 0]);
      await pk(dev, 'home').click();
      await expect(dev.locator('#win')).toBeHidden();
    }
  };
  await everywhere();
  await dev.screenshot({ path: 'test-results/primus-landscape.png' });
  await dev.setViewportSize({ width: 768, height: 1024 });
  await expect(dev.locator('#t1')).toHaveClass(/portrait/);
  await everywhere();
  await dev.screenshot({ path: 'test-results/primus-portrait.png' });
  expect(devErrors).toEqual([]);
});
