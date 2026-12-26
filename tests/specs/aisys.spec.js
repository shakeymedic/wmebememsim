// The third anaesthetic machine (vent/aisys.html, generated from vent/flow.html by scripts/make-aisys.mjs): its own
// screen (pressure gauge, flow tube, three curves, number boxes), the keys down the right edge, the quick keys along
// the bottom, the four keys and rotary control under the screen, its mode names, and touch sizes on a tablet.
const { test } = require('@playwright/test');
const { execFileSync } = require('child_process');
const path = require('path');
const { useFakeFirebase, trackErrors, openController, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

const logHas = (page, re) => page.evaluate((src) => window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)), re.source);
const W = (dev, fn, arg) => dev.evaluate(fn, arg);
const ff = (dev, s) => dev.evaluate(t => window.__vent.ff(t), s);
const fl = (dev, what) => dev.locator(`#screen [data-fl="${what}"]`).first();
const key = (dev, id) => dev.locator(`#gkeys [data-fl="gkey:${id}"]`);

async function startOnThird(page, context, scenario, size) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator('[data-vent-device="aisys"]').click();
  await expect(page.locator('[data-vent-device="aisys"]')).toContainText('GE Aisys CS2 style');
  await page.locator(`[data-vent-scenario="${scenario}"]`).click();
  if (await page.getByTestId('an-start-cold').count()) await page.getByTestId('an-start-cold').click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/model')).toBe('aisys');
  const dev = await context.newPage();
  if (size) await dev.setViewportSize(size);
  const devErrors = trackErrors(dev);
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(new RegExp(`/vent/aisys\\.html\\?session=${code}$`), { timeout: 10000 });
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  return { code, dev, devErrors };
}
async function checkout(dev) {
  await dev.locator('#kPower').click();
  await expect(dev.locator('#win')).toContainText('Start the System checkout?', { timeout: 10000 });
  await fl(dev, 'sco:start').click();
  await dev.locator('[data-phys="seal"]').click();
  await dev.evaluate(() => document.querySelector('#kFlush').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })));
  await ff(dev, 3);
  await dev.evaluate(() => document.querySelector('#kFlush').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })));
  await ff(dev, 70);
  await expect(dev.locator('#win')).toContainText('System checkout passed');
  await fl(dev, 'close').click();
  await dev.locator('#ypiece').click();
}
async function setPad(dev, k, turns) {
  const pad = dev.locator(`#screen [data-key="${k}"]`).first();
  await pad.click();
  for (let i = 0; i < Math.abs(turns); i++) await dev.locator(`#fadj [data-fa="${turns > 0 ? 1 : -1}"]`).click();
  await pad.click();
}

test('vent/aisys.html is up to date with the second machine and scripts/aisys/, and shows no brand name', () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'make-aisys.mjs'), '--check'], { stdio: 'pipe' });
});

test('a case on the third machine: checkout, Start Case, Bag to Vent, a mode from the Mode key, the quick keys, the right-hand keys, End Case', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnThird(page, context, 'an-arrest');
  await checkout(dev);
  await expect(dev.locator('#sbpage')).toContainText('SYSTEM CHECKOUT PASSED');
  await expect(key(dev, 'case')).toHaveText('StartCase');
  // Start Case with the switch at Bag: manual ventilation, named Bag
  await key(dev, 'case').click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow())).toMatchObject({ state: 'ventilating', mode: 'MAN', label: 'Bag', model: 'aisys' });
  await expect(key(dev, 'case')).toHaveText('EndCase');
  await expect(dev.locator('#manauto')).toHaveText('BagVent');
  // VCV from the Mode key, then the switch to Vent
  await dev.locator('#rcol [data-fl="selmode"]').click();
  await fl(dev, 'pick:SCMV').click();
  await fl(dev, 'accept').click();
  await dev.locator('#manauto').click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow())).toMatchObject({ mode: 'SCMV', label: 'VCV' });
  await expect.poll(() => logHas(page, /VCV/)).toBe(true);
  await ff(dev, 30);
  // the quick keys of this mode, in this machine's order, and the two strips above them
  expect(await W(dev, () => [...document.querySelectorAll('#rcol [data-key]')].map(b => b.dataset.key))).toEqual(['vt', 'rate', 'fie', 'peep']);
  expect(await W(dev, () => [...document.querySelectorAll('#fgctl [data-key]')].map(b => b.dataset.key))).toEqual(['o2', 'fgf', 'agent']);
  await expect(dev.locator('#rcol .gttl')).toContainText('Ventilator On: Volume Control, Tinsp=');
  await expect(dev.locator('#fgctl .gttl')).toHaveText('Fresh Gas: O2+Air');
  // a quick key is touched, changed and touched again
  const vt0 = await W(dev, () => window.__vent.V.set.vt);
  await setPad(dev, 'vt', 3);
  expect(await W(dev, () => window.__vent.V.set.vt)).toBe(vt0 + 30);
  await setPad(dev, 'agent', 22);
  expect(await W(dev, () => window.__vent.V.vap)).toBeGreaterThan(1.5);
  await ff(dev, 60);
  // the number boxes: pressure, flow and CO2 beside the curves, breathing, agent and gases under them
  const box = async c => (await dev.locator(`#mmps .gb.${c}`).innerText()).replace(/\s+/g, ' ');
  expect(await box('paw')).toMatch(/Paw cmH2O.*Ppeak \d+ Pmean \d+ PEEP \d+/);
  expect(await box('flw')).toMatch(/MV \d+\.\d TVexp ml \d+/);
  expect(await box('co2')).toMatch(/Et \d\.\d Fi \d\.\d/);
  expect(await box('rsp')).toMatch(/RR \/min 12 Compl/);
  expect(await box('agt')).toMatch(/Sev \d\.\d \d\.\d MAC \d+ y \d\.\d/);
  expect(await box('gas')).toMatch(/O2 \d+ \d+/);
  await expect(dev.locator('#smp')).toContainText('Total Flow');
  // the right-hand keys
  const lim0 = await W(dev, () => window.__vent.V.lim.mvhigh);
  await key(dev, 'autolim').click();
  expect(await W(dev, () => window.__vent.V.lim.mvhigh)).not.toBe(lim0);
  await key(dev, 'spiro').click();
  expect(await W(dev, () => window.__vent.V.ftab)).toBe('loops');
  await expect(key(dev, 'spiro')).toHaveClass(/on/);
  await key(dev, 'spiro').click();
  await key(dev, 'next').click();
  expect(await W(dev, () => window.__vent.V.ftab)).toBe('trend');
  await dev.locator('#gh_home').click();
  expect(await W(dev, () => window.__vent.V.ftab)).toBe('wave');
  await key(dev, 'timer').click();
  await ff(dev, 5);
  await expect(key(dev, 'timer')).toContainText('Stop');
  await key(dev, 'audio').click();
  await expect(key(dev, 'audio')).toContainText('Audio Pause');
  await expect(dev.locator('#gh_audio')).toHaveClass(/lit/);
  await key(dev, 'alarm').click();
  await expect(dev.locator('#win')).toBeVisible();
  await dev.locator('#gh_home').click();
  await expect(dev.locator('#win')).toBeHidden();
  // this machine has no automatic gas control
  await dev.locator('#fgctl [data-fl="gas"]').click();
  await expect(dev.locator('#win')).toBeVisible();
  await dev.evaluate(() => window.__vent.flowAct('gsel', 'agc'));
  expect(await W(dev, () => window.__vent.V.agc)).toBe(false);
  await dev.evaluate(() => window.__vent.flowAct('close'));
  // the screen lock key: nothing on the screen can be touched until it is pressed again
  await dev.locator('#gh_lock').click();
  await expect(dev.locator('#glock')).toBeVisible();
  const peep0 = await W(dev, () => window.__vent.V.set.peep);
  await dev.locator('#glock').click();
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(peep0);
  await dev.locator('#gh_lock').click();
  await expect(dev.locator('#glock')).toBeHidden();
  // End Case
  await key(dev, 'case').click();
  await expect(dev.locator('#win')).toBeVisible();
  await fl(dev, 'endgo').click();
  await expect.poll(() => W(dev, () => window.__vent.V.standby)).toBe(true);
  expect(devErrors).toEqual([]);
  expect(errors).toEqual([]);
});

test('on a tablet, landscape and upright: every key on the third machine takes a 44 px touch', async ({ page, context }) => {
  const { dev, devErrors } = await startOnThird(page, context, 'an-arrest', { width: 1024, height: 768 });
  await checkout(dev);
  await key(dev, 'case').click();
  await dev.locator('#manauto').click();
  await ff(dev, 20);
  const small = () => dev.evaluate(() => [...document.querySelectorAll('#t1 button, #knob')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled && el.offsetParent !== null; }).map(el => {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy); if (!(top && (top === el || el.contains(top)))) return null;
    const ok = (dx, dy) => [[cx + dx - 20.5, cy + dy], [cx + dx + 20.5, cy + dy], [cx + dx, cy + dy - 20.5], [cx + dx, cy + dy + 20.5]].every(([x, y]) => { const at = document.elementFromPoint(x, y); return at && (at === el || el.contains(at)); });
    for (const d of [0, -6, 6, -9, 9, -12, 12, -15, 15, -18, 18, -21, 21]) if (ok(0, d) || ok(d, 0)) return null;
    return (el.id || el.dataset.fl || el.dataset.key || el.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
  }).filter(Boolean));
  const everywhere = async () => {
    const cut = () => dev.evaluate(() => { const b = document.querySelector('#win .wbody'); return b ? Math.max(0, b.scrollHeight - b.clientHeight - 1, b.scrollWidth - b.clientWidth - 1) : 0; });
    expect(await small()).toEqual([]);
    await dev.locator('#rcol [data-key="peep"]').click();
    expect(await small()).toEqual([]);
    await dev.locator('[data-fa="x"]').click();
    for (const w of ['selmode', 'gas', 'vset']) {
      await fl(dev, w).click();
      expect([w, ...(await small())]).toEqual([w]);
      expect([w, await cut()]).toEqual([w, 0]);
      await dev.evaluate(() => window.__vent.flowAct('close'));
    }
    for (const k of ['alarm', 'system']) {
      await key(dev, k).click();
      expect([k, ...(await small())]).toEqual([k]);
      expect([k, await cut()]).toEqual([k, 0]);
      await dev.evaluate(() => window.__vent.flowAct('close'));
    }
    await key(dev, 'proc').click();
    expect(await small()).toEqual([]);
    await key(dev, 'proc').click();
  };
  await everywhere();
  await dev.screenshot({ path: 'test-results/aisys-landscape.png' });
  await dev.setViewportSize({ width: 768, height: 1024 });
  await expect(dev.locator('#t1')).toHaveClass(/portrait/);
  await everywhere();
  await dev.screenshot({ path: 'test-results/aisys-portrait.png' });
  expect(devErrors).toEqual([]);
});

test('the third machine shows its own alarm names, not the second machine\'s', async ({ page }) => {
  await page.goto('/vent/aisys.html');
  await page.waitForFunction(() => window.__vent);
  const a = await page.evaluate(() => { const o = {}; for (const id of ['phigh', 'plow', 'apnea', 'apnea2', 'mvlow', 'o2low', 'etco2high', 'xmachigh', 'nofg', 'o2fail', 'mains', 'fglow']) o[id] = ALARMS[id].t + '|' + ALARMS[id].p; return o; });
  expect(a).toEqual({ phigh: 'Ppeak high|hi', plow: 'Ppeak low. Leak?|med', apnea: 'Apnea|med', apnea2: 'Apnea >120 s|hi', mvlow: 'MVexp low|med', o2low: 'FiO2 low|hi', etco2high: 'EtCO2 high|hi',
    xmachigh: 'EtSev high|med', nofg: 'No fresh gas flow!|hi', o2fail: 'O2 supply pressure low|hi', mains: 'Plug in power cable. On battery.|med', fglow: 'Unable to drive bellows|low' });
  // the second machine keeps its own
  await page.goto('/vent/flow.html');
  await page.waitForFunction(() => window.__vent);
  expect(await page.evaluate(() => ALARMS.phigh.t)).toBe('Airway pressure: High');
});

test('the third machine has a balance gas choice in Gas Setup and its own ranges', async ({ page }) => {
  await page.goto('/vent/aisys.html');
  await page.waitForFunction(() => window.__vent);
  const r = await page.evaluate(() => {
    const out = { fgf: [CTRL.fgf.min, CTRL.fgf.max], ets: [CTRL.ets.min, CTRL.ets.max], pmax: [ALIM.phigh.min, ALIM.phigh.max, ALIM.phigh.label] };
    V.power = true; V.selftest = 0; renderAll();
    flowAct('gas');
    out.title = document.querySelector('#screen').textContent.includes('Balance gas');
    out.noAgc = !document.querySelector('[data-fl="gsel:agc"]');
    out.before = V.set.carrier;
    flowAct('gbal', '1');
    out.picked = document.querySelector('[data-fl="gbal:1"]').getAttribute('aria-checked');
    V.set.o2 = 21;
    flowAct('gok');
    out.after = V.set.carrier; out.o2 = V.set.o2;
    flowAct('gas'); flowAct('gbal', '0'); flowAct('gok');
    out.back = V.set.carrier;
    return out;
  });
  expect(r.fgf).toEqual([0.2, 15]);
  expect(r.ets).toEqual([5, 75]);
  expect(r.pmax).toEqual([12, 100, 'Pmax']);
  expect(r.title).toBe(true);
  expect(r.noAgc).toBe(true);
  expect(r.before).not.toBe(1);
  expect(r.picked).toBe('true');
  expect(r.after).toBe(1);
  expect(r.o2).toBe(25);   // nitrous oxide as the balance gas: oxygen not below 25%
  expect(r.back).toBe(0);
});
