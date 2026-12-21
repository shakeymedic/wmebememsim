// The second anaesthetic machine (vent/flow.html, generated from vent/a350.html by scripts/make-flow.mjs):
// touch pads confirmed by a second touch, the agent set on the screen, the MAN/AUTO switch, the list of
// automatic modes, Start case and End case, one System checkout, and the facilitator's machine panel.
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
  await page.locator('[data-vent-device="flow"]').click();
  await expect(page.locator('[data-vent-device="flow"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator(`[data-vent-scenario="${scenario}"]`).click();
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
async function switchOn(dev) {
  await dev.locator('#kPower').click();
  // the machine asks for its System checkout once it has started
  await expect(dev.locator('#win')).toContainText('System checkout', { timeout: 10000 });
}

test('vent/flow.html is up to date with the first machine and scripts/flow/, and shows no brand name', () => {
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'make-flow.mjs'), '--check'], { stdio: 'pipe' });
});

test('System checkout: fails with the Y-piece on the patient, passes on the test plug, and Standby says so', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await switchOn(dev);
  await dev.locator('[data-fl="sco"]').click();
  await W(dev, () => window.__vent.ff(5));
  await expect(dev.locator('#tcMsg')).toContainText('breathing system is open');
  await dev.locator('#ypiece').click();
  await dev.locator('[data-fl="sco"]').click();
  await W(dev, () => window.__vent.ff(70));   // the leakage test follows the first part by itself
  await expect.poll(() => W(dev, () => [window.__vent.V.tests.sys, window.__vent.V.tests.leak])).toEqual(['ok', 'ok']);
  await dev.locator('#fk_home').click();
  await expect(dev.locator('#sbpage')).toContainText('SYSTEM CHECKOUT PASSED');
  await expect(dev.locator('#sbpage')).toContainText('PRESS “START CASE” TO START VENTILATION');
  await expect.poll(() => logHas(page, /System checkout passed/)).toBe(true);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('a pad is touched, changed and touched again to confirm; left alone for 20 s it goes back; the agent pad is the vaporiser', async ({ page, context }) => {
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await switchOn(dev);
  await dev.locator('#fk_home').click();
  const peep = dev.locator('#rcol [data-key="peep"]');
  await dev.locator('#manauto').click();   // AUTO: the ventilation pads show
  await expect(dev.locator('.fmode')).toContainText('Volume Control');
  await peep.click();
  await expect(dev.locator('#fadj')).toBeVisible();
  await dev.locator('[data-fa="1"]').click();
  await dev.locator('[data-fa="1"]').click();
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(3);   // not yet
  await peep.click();                                             // touched again: confirmed
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(5);
  await expect(dev.locator('#fadj')).toBeHidden();
  // the knob buttons under the machine work too, and Accept confirms
  await dev.locator('#rcol [data-key="rate"]').click();
  await dev.locator('#kCW').click();
  await dev.locator('[data-fa="ok"]').click();
  expect(await W(dev, () => window.__vent.V.set.rate)).toBe(13);
  // not confirmed within 20 s: unchanged
  await dev.locator('#rcol [data-key="vt"]').click();
  await dev.locator('[data-fa="-1"]').click();
  await W(dev, () => window.__vent.ff(21));
  expect(await W(dev, () => window.__vent.V.set.vt)).toBe(500);
  await expect(dev.locator('#fadj')).toBeHidden();
  // the agent: Off, then 0.3% upwards, and it is the vaporiser's output
  const agent = dev.locator('#fgctl [data-key="agent"]');
  await expect(agent).toContainText('Off');
  await agent.click();
  for (let i = 0; i < 3; i++) await dev.locator('[data-fa="1"]').click();
  await agent.click();
  expect(await W(dev, () => window.__vent.V.vap)).toBe(0.5);
  await expect(dev.locator('#vapNote')).toContainText('Sev 0.5%');
  // another vaporiser only with the agent Off
  await dev.locator('[data-fl="vapsel"]').click();
  await dev.locator('[data-fl="vap:des"]').click();
  expect(await W(dev, () => window.__vent.V.agent)).toBe('sev');
  await W(dev, () => { window.__vent.V.set.agent = 0; window.__vent.ff(0.2); });
  await dev.locator('[data-fl="vapsel"]').click();
  await dev.locator('[data-fl="vap:des"]').click();
  expect(await W(dev, () => window.__vent.V.agent)).toBe('des');
  await dev.locator('#fgctl [data-key="agent"]').click();
  await dev.locator('[data-fa="1"]').click();
  await dev.locator('[data-fa="ok"]').click();
  expect(await W(dev, () => window.__vent.V.vap)).toBe(1);   // desflurane starts at 1.0%
  expect(devErrors).toEqual([]);
});

test('a case: Start case in MAN, the switch to AUTO, Pressure Control from the list with its pressure above PEEP, agent to the patient, End case', async ({ page, context }) => {
  const errors = trackErrors(page);
  const { dev, devErrors } = await startOnFlow(page, context, 'an-arrest');
  await switchOn(dev);
  await dev.locator('#fk_home').click();
  await dev.locator('#fk_start').click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow())).toMatchObject({ state: 'ventilating', mode: 'MAN', label: 'Manual', model: 'flow' });
  await expect(dev.locator('.fmode')).toContainText('AUTO preset: Volume Control');
  // choose Pressure Control while the switch is at MAN: it is preset
  await dev.locator('[data-fl="modes"]').click();
  await dev.locator('[data-fl="pick:PCV+"]').click();
  await dev.locator('#win [data-key="pcab"]').click();
  for (let i = 0; i < 3; i++) await dev.locator('[data-fa="1"]').click();
  await dev.locator('#win [data-key="pcab"]').click();
  await dev.locator('[data-fl="accept"]').click();
  expect(await W(dev, () => [window.__vent.V.mode, window.__vent.V.autoMode])).toEqual(['MAN', 'PCV+']);
  // the switch to AUTO starts it; the engine gets the total pressure
  await dev.locator('#manauto').click();
  await expect.poll(() => W(dev, () => window.__vent.V.mode)).toBe('PCV+');
  expect(await W(dev, () => { const s = window.__vent.V.set; return [s.pcab, s.peep, s.pinsp]; })).toEqual([15, 3, 18]);
  await W(dev, () => window.__vent.ff(30));
  const m = await W(dev, () => window.__vent.M);
  expect(m.ppeak).toBeGreaterThan(15);
  expect(m.ppeak).toBeLessThan(21);
  expect(m.vte).toBeGreaterThan(150);
  // PEEP up by 2: the breaths stay 15 above it
  await W(dev, () => window.__vent.remoteCommand({ type: 'set', key: 'peep', val: 5 }));
  expect(await W(dev, () => window.__vent.V.set.pinsp)).toBe(20);
  // agent: the end-tidal value and MAC rise, MAC brain follows more slowly
  await W(dev, () => { window.__vent.remoteCommand({ type: 'set', key: 'fgf', val: 6 }); window.__vent.V.set.agent = 3; window.__vent.ff(240); });
  const g = await W(dev, () => ({ et: window.__vent.G.etag, mac: window.__vent.xMAC() }));
  expect(g.et).toBeGreaterThan(1);
  await expect(dev.locator('#smp')).toContainText('MAC brain');
  await expect(dev.locator('#smp')).not.toContainText('xMAC');
  // a mode straight from the list in AUTO
  await dev.locator('[data-fl="modes"]').click();
  await dev.locator('[data-fl="pick:SCMV"]').click();
  await dev.locator('[data-fl="accept"]').click();
  await expect.poll(() => W(dev, () => window.__vent.V.mode)).toBe('SCMV');
  await expect.poll(() => logHas(page, /Mode changed Pressure Control → Volume Control/)).toBe(true);
  // loops with the Screen layout key, then End case
  await dev.locator('#fk_layout').click();
  await expect(dev.locator('#cvL')).toBeVisible();
  await dev.locator('#fk_end').click();
  await dev.locator('[data-fl="end:keep"]').click();
  await expect.poll(() => W(dev, () => window.__vent.ventStateNow().state)).toBe('standby');
  expect(await W(dev, () => window.__vent.V.set.peep)).toBe(5);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('the facilitator runs the second machine from the controller with its own mode names', async ({ page, context }) => {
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
  await panel.getByRole('group', { name: 'Sevoflurane dial quick values' }).getByRole('button', { name: '2', exact: true }).click();
  await expect.poll(() => W(dev, () => [window.__vent.V.vap, window.__vent.V.set.agent])).toEqual([2, 2]);
  await expect(dev.locator('#fgctl [data-key="agent"]')).toContainText('2.0');
  await panel.getByRole('group', { name: 'Machine mode' }).getByRole('button', { name: 'Manual', exact: true }).click();
  await expect.poll(() => W(dev, () => window.__vent.V.mode)).toBe('MAN');
  await expect(dev.locator('#manauto')).toHaveClass(/man/);
  expect(errors).toEqual([]);
  expect(devErrors).toEqual([]);
});

test('on a tablet, landscape and upright: every key, pad and switch takes a 44 px touch, and nothing needs a keyboard', async ({ page, context }) => {
  const { code, dev, devErrors } = await startOnFlow(page, context, 'an-arrest', { width: 1024, height: 768 });
  await switchOn(dev);
  await dev.locator('#fk_home').click();
  await dev.locator('#fk_start').click();
  await dev.locator('#manauto').click();
  const check = async () => {
    const sels = ['#kPower', '#kAudio', '#fk_profile', '#fk_start', '#fk_end', '#fk_trends', '#fk_home', '#fk_layout', '#fk_menu', '#manauto', '#aplDn', '#aplUp', '#kFlush', '#o2sw',
      '#vapSel [data-agent="iso"]', '[data-fl="vapsel"]', '[data-fl="modes"]', '#fgctl [data-key="agent"]', '#rcol [data-key="peep"]', '#tMore', '#abOn', '#ypiece'];
    const hits = await dev.evaluate((list) => list.map(sel => {
      const el = document.querySelector(sel); if (!el) return sel + ':missing';
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2;
      const cy = el.matches('.fvap, .tmore') ? r.bottom - 22 : r.top + r.height / 2;   // these two reach up, not down over the pads
      const pts = [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]];
      return sel + ':' + pts.every(([x, y]) => { const at = document.elementFromPoint(x, y); return at && (at === el || el.contains(at)); });
    }), sels);
    expect(hits.filter(h => !h.endsWith(':true'))).toEqual([]);
  };
  await check();
  // the − and + of an active pad are full-size too
  await dev.locator('#rcol [data-key="peep"]').click();
  const sizes = await dev.evaluate(() => [...document.querySelectorAll('#fadj button')].map(b => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(43.5);
  await dev.locator('[data-fa="x"]').click();
  await dev.setViewportSize({ width: 768, height: 1024 });
  await expect(dev.locator('#t1')).toHaveClass(/portrait/);
  await check();
  expect(devErrors).toEqual([]);
});
