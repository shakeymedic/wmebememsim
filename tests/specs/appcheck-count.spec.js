// The anonymous App Check count (data/firebase-config.js): one number per browser tab, under a
// name made only of the kind of screen and a known outcome.
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('the App Check outcome is counted once per tab, under a known name', async ({ page }) => {
  const errors = trackErrors(page);
  await openController(page);
  // The test database has no server-side increment, so nothing was counted while loading
  expect(await page.evaluate(() => window.sessionStorage.getItem('emsim_ac_counted'))).toBeNull();
  const refs = await page.evaluate(() => {
    const written = [];
    const real = window.firebase.database;
    const fake = () => ({ ref: (p) => ({ set: (v) => { written.push([p, v]); return Promise.resolve(); } }) });
    fake.ServerValue = { increment: (n) => ({ inc: n }) };
    window.firebase.database = fake;
    const first = window.countAppCheck('appCheck/fetch-status-error');
    const second = window.countAppCheck('ok');
    window.sessionStorage.removeItem('emsim_ac_counted');
    const odd = window.countAppCheck('<script>something long and unknown</script>');
    window.firebase.database = real;
    return { first, second, odd, written };
  });
  const day = new Date().toISOString().slice(0, 10);
  expect(refs.first).toBe(`stats/appCheck/${day}/controller_fetch_status_error`);
  expect(refs.second).toBeNull();
  expect(refs.odd).toBe(`stats/appCheck/${day}/controller_other`);
  expect(refs.written).toEqual([[refs.first, { inc: 1 }], [refs.odd, { inc: 1 }]]);
  expect(errors).toEqual([]);
});
