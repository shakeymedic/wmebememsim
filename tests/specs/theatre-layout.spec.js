// The room monitor's theatre layout: each number beside its own trace and the cuff pressure in a row
// underneath with its mean and the earlier readings. It is the screen's own choice, kept on the device.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, startQuickSim, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('the theatre layout puts the numbers beside the traces, shows the cuff pressure with its mean, and is remembered', async ({ page, context }) => {
  test.setTimeout(90000);
  const code = await openController(page);
  await startQuickSim(page);
  await pressStart(page);
  await page.evaluate(() => window.__simEngine.attachStandardMonitoring());
  const monitor = await context.newPage();
  const errors = trackErrors(monitor);
  await monitor.setViewportSize({ width: 1024, height: 768 });
  await monitor.goto(`/index.html?mode=monitor&session=${code}`);
  await expect.poll(() => monitor.evaluate(() => !!(window.__monitorEngine && window.__monitorEngine.state.lastUpdate))).toBe(true);

  // the standard layout to begin with
  const btn = monitor.getByTestId('monitor-layout');
  await expect(monitor.getByTestId('obs-tiles')).toBeVisible();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  expect((await btn.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect(monitor.getByTestId('obs-tiles')).toHaveCount(0);

  // the numbers the session holds, each in its row beside the traces
  const v = await monitor.evaluate(() => window.__monitorEngine.state.vitals);
  await expect(monitor.getByTestId('theatre-hr')).toContainText(String(v.hr));
  await expect(monitor.getByTestId('theatre-pulse')).toContainText(String(v.hr));
  await expect(monitor.getByTestId('theatre-spo2')).toContainText(String(v.spO2));
  await expect(monitor.getByTestId('theatre-rr')).toContainText(String(v.rr));
  // the rows share the height of the trace box between them, so each is beside its own lane
  const hs = await monitor.evaluate(() => [...document.querySelectorAll('[data-testid="theatre-numerics"] > div')].map(d => Math.round(d.getBoundingClientRect().height)));
  expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
  // the traces stop where the numbers start
  const edge = await monitor.evaluate(() => { const c = document.querySelector('[data-testid="theatre-numerics"]').getBoundingClientRect(), k = document.querySelector('[data-testid="theatre-numerics"]').parentElement.querySelector('canvas').getBoundingClientRect(); return [Math.round(k.right), Math.round(c.left)]; });
  expect(edge[0]).toBeLessThanOrEqual(edge[1] + 1);

  // no cuff reading yet; a press on the number measures, and the mean is shown in brackets
  const nbp = monitor.getByTestId('theatre-nbp-value');
  await expect(nbp).toContainText('--/--');
  await nbp.click();
  await expect.poll(() => monitor.evaluate(() => window.__monitorEngine.state.nibp.sys ?? null), { timeout: 30000 }).not.toBeNull();
  const n = await monitor.evaluate(() => window.__monitorEngine.state.nibp);
  await expect(nbp).toContainText(`${n.sys}/${n.dia}`);
  await expect(nbp).toContainText(`(${Math.round(n.dia + (n.sys - n.dia) / 3)})`);
  for (const b of await monitor.getByTestId('nibp-buttons').locator('button').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  // nothing runs off the screen
  expect(await monitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);

  // the choice is kept on this screen
  await monitor.reload();
  await expect(monitor.getByTestId('theatre-numerics')).toBeVisible();
  await monitor.getByTestId('monitor-layout').click();
  await expect(monitor.getByTestId('obs-tiles')).toBeVisible();
  expect(errors).toEqual([]);
});
