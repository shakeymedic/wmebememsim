// Gemini check, 30 Dec 2026: clinical changes Jake approved (high-confidence ones only).
// RCUK 2021 anaphylaxis: IV adrenaline only from specialists in small titrated doses, so 1 mg IV in a
// patient with a pulse is an overdose, never an improvement. RCUK PLS: child adrenaline 10 micrograms/kg;
// child hyperkalaemia shift: insulin 0.1 units/kg (max 10) + glucose 10% 5 ml/kg (max 250 ml).
const { test } = require('@playwright/test');
const { useFakeFirebase, trackErrors, openController, pressStart, expect } = require('./helpers');

test.beforeEach(async ({ context }) => { await useFakeFirebase(context); });
const E = (page, fn, arg) => page.evaluate(fn, arg);
const logHas = (page, re) => E(page, async (src) => { await new Promise(r => setTimeout(r, 300)); return window.__simEngine.state.log.some(l => new RegExp(src).test(l.msg)); }, re.source);

async function load(page, group, title) {
  await openController(page);
  await page.getByRole('button', { name: 'Scenario library', exact: true }).click();
  await page.getByRole('button', { name: group, exact: true }).click();
  await page.locator('div.justify-between', { hasText: title }).first().getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: 'Start Scenario' }).click();
  await pressStart(page);
}

test('adult anaphylaxis: 1 mg IV adrenaline with a pulse is flagged as an overdose, not IMPROVING', async ({ page }) => {
  const errors = trackErrors(page);
  await load(page, 'Adult Medical', 'Anaphylaxis (Adult)');
  await E(page, () => window.__simEngine.applyIntervention('AdrenalineIV'));
  expect(await logHas(page, /1 mg IV ADRENALINE GIVEN TO A PATIENT WITH A PULSE/)).toBe(true);
  expect(await logHas(page, /IMPROVING/)).toBe(false);
  await E(page, () => window.__simEngine.applyIntervention('AdrenalineIM'));     // the right drug still works
  expect(await logHas(page, /in anaphylaxis — patient condition IMPROVING/)).toBe(true);
  expect(errors).toEqual([]);
});

test('child: arrest-dose IV adrenaline with a pulse uses child wording; insulin/dextrose is logged as both drugs', async ({ page }) => {
  const errors = trackErrors(page);
  await load(page, 'Paediatric', 'Anaphylaxis');
  await E(page, () => window.__simEngine.applyIntervention('AdrenalineIV'));
  expect(await logHas(page, /ARREST-DOSE IV ADRENALINE \(10 mcg\/kg\) GIVEN TO A CHILD WITH A PULSE/)).toBe(true);
  expect(await logHas(page, /IMPROVING/)).toBe(false);
  await E(page, () => window.__simEngine.applyIntervention('InsulinDextrose'));
  expect(await logHas(page, /^Insulin [\d.]+ units \(0\.1 units\/kg, max 10\) with glucose 10% \d+ ml \(5 ml\/kg, max 250 ml\)/)).toBe(true);
  expect(await logHas(page, /^Glucose \(\d+ml\) administered/)).toBe(false);
  expect(errors).toEqual([]);
});

// Jake's card, 31 Dec 2026 ("Draft my recommendations"): fluid response per scenario, starting K only
// for named conditions, no anaphylaxis objective credit for steroids/antihistamines.
test('fluids help where they are a main treatment; K is guessed only for named conditions', async ({ page }) => {
  await openController(page);
  const r = await page.evaluate(() => {
    const M = window.__EngineModel, I = window.__pkInternals;
    const sc = id => window.ALL_SCENARIOS.find(s => s.id === id);
    const fr = id => M.fluidResponsiveness(sc(id));
    return {
      apoplexy: fr('AM046'), hyperca: fr('AM033'), tls: fr('AM062'), tamponade: fr('AM039'), apo: fr('AM011'),
      kGlaucoma: I.inferPotassium(sc('AM057')), kSerotonin: I.inferPotassium(sc('AM036')), kHyperca: I.inferPotassium(sc('AM033')),
      kMdma: I.inferPotassium(sc('TX008')), kDka: I.inferPotassium(sc('AM013')), kHyperK: I.inferPotassium(sc('AM004')), kPyloric: I.inferPotassium(sc('PA016')),
      hydroAnaph: window.OBJECTIVE_TRIGGERS.Hydrocortisone, chlorAnaph: window.OBJECTIVE_TRIGGERS.Chlorphenamine
    };
  });
  for (const k of ['apoplexy', 'hyperca', 'tls']) { expect(r[k].overload, k).toBe(false); expect(r[k].factor, k).toBeGreaterThan(1); }
  expect(r.tamponade.overload).toBe(false);
  expect(r.apo.overload).toBe(true);
  expect(r.kGlaucoma).toBeNull(); expect(r.kSerotonin).toBeNull(); expect(r.kHyperca).toBeNull(); expect(r.kMdma).toBeNull();
  expect(r.kDka).toBe(5.4); expect(r.kHyperK).toBe(7.1); expect(r.kPyloric).toBe(3.2);
  expect(r.hydroAnaph).not.toContain('anaphyl'); expect(r.chlorAnaph).not.toContain('anaphyl');
});
