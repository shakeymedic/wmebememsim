// 17 Dec 2026: kit that goes round a limb is drawn wider on the bariatric bodies, by as much as
// their upper arm and thigh are wider than the average body's. Every other body is unchanged.
const { test } = require('@playwright/test');
const { useFakeFirebase, openController, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('limb kit is scaled to the bariatric body and to no other', async ({ page }) => {
  await openController(page);
  const k = await page.evaluate(() => {
    const BA = window.BodyArt;
    const f = (sex, age, preg, build) => { const F = BA.frame(BA.pick(sex, age, preg, '', build)); return [F.body, Math.round(F.armK * 100) / 100, Math.round(F.legK * 100) / 100]; };
    return [f('Male', 40, false, ''), f('Female', 40, false, ''), f('Female', 30, true, 'bariatric'), f('Male', 6, false, 'bariatric'), f('Male', 40, false, 'bariatric'), f('Female', 40, false, 'bariatric')];
  });
  expect(k.slice(0, 4)).toEqual([['male', 1, 1], ['female', 1, 1], ['pregnant', 1, 1], ['child', 1, 1]]);
  expect(k[4]).toEqual(['bmale', 1.35, 1.47]);
  expect(k[5]).toEqual(['bfemale', 1.21, 1.35]);
});
