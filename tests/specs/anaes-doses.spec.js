// Anaesthetic scenarios log the Quick Reference Handbook's doses; every other scenario keeps its own wording
// (Jake, 23 Dec 2026). Sugammadex and neostigmine follow the BNF.
const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { useFakeFirebase, trackErrors, openController, pressStart, live, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });

test('the wording map: handbook doses for anaesthetic scenario ids only', () => {
  const window = {};
  const ctx = vm.createContext({ window, console, Math, Number, Object, Array, String, isFinite, parseFloat });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'ventprofiles.js'), 'utf8'), ctx);
  const d = window.VENT_PROFILES.anaesDose;
  expect(d('VENT_an-laryngo_1', 'Propofol')).toContain('0.25-0.5 mg/kg');
  expect(d('VENT_an-laryngo_1', 'Sux')).toContain('4 mg/kg IM');
  expect(d('VENT_an-hypo_1', 'Propofol')).toBe(null);
  expect(d('VENT_an-hypo_1', 'Metaraminol')).toContain('500 micrograms');
  expect(d('VENT_an-highblock_1', 'Metaraminol')).toContain('1-2 mg');
  expect(d('VENT_an-bleed_1', 'Calcium')).toContain('20 mL of 10%');
  expect(d('VENT_an-wake_1', 'Sugammadex')).toContain('2-4 mg/kg');
  expect(d('VENT_an-bronch_1', 'Ketamine')).toContain('20 mg');
  expect(d('VENT_an-bronch_1', 'MagSulph')).toContain('2 g over 20 minutes');
  expect(d('VENT_an-bronch_1', 'SalbutamolIV')).toContain('250 micrograms');
  expect(d('VENT_an-hypo_1', 'Ketamine')).toBe(null);
  // not an anaesthetic scenario: nothing changes
  for (const id of ['AM001', 'VENT_ards_1', 'VENT_asthma_1', '', undefined]) expect(d(id, 'Calcium')).toBe(null);
});

async function start(page, id) {
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.getByTestId('an-kind-scenario').click();
  await page.locator('[data-vent-device="a350"]').click();
  await page.locator(`[data-vent-scenario="${id}"]`).click();
  await page.getByRole('button', { name: 'Start anaesthetic machine scenario' }).click();
  await expect.poll(() => live(page, code, '/vent/lung/run')).toBeGreaterThan(0);
  if (await page.getByRole('button', { name: 'START', exact: true }).count()) await pressStart(page);
  return code;
}
const give = (page, key) => page.evaluate(k => window.__simEngine.applyIntervention(k), key);
const logHas = (page, text) => page.evaluate(t => window.__simEngine.state.log.some(l => String(l.msg).includes(t)), text);

test('in a running anaesthetic scenario the log gives the handbook dose, and the two new drugs can be given', async ({ page }) => {
  const errors = trackErrors(page);
  await start(page, 'an-wake');
  expect(await page.evaluate(() => window.__simEngine.state.scenario.recommendedActions)).toEqual(expect.arrayContaining(['Sugammadex', 'Neostigmine']));
  await page.evaluate(() => window.__simEngine.applyIntervention('IV Access'));
  await give(page, 'Sugammadex');
  await expect.poll(() => logHas(page, 'routine reversal 2-4 mg/kg')).toBe(true);
  await give(page, 'Neostigmine');
  await expect.poll(() => logHas(page, 'Neostigmine 2.5 mg')).toBe(true);
  await give(page, 'Phenylephrine');
  await expect.poll(() => logHas(page, 'Phenylephrine bolus administered (adult 100 micrograms, QRH 2-4)')).toBe(true);
  await give(page, 'Calcium');
  await expect.poll(() => logHas(page, '20 mL of 10%')).toBe(true);
  // the general wording is still what the drug list holds for every other scenario
  expect(await page.evaluate(() => [window.INTERVENTIONS.Calcium.log, window.INTERVENTIONS.Sugammadex.log])).toEqual([expect.stringContaining('30 mL of 10%'), expect.stringContaining('16 mg/kg')]);
  expect(errors).toEqual([]);
});
