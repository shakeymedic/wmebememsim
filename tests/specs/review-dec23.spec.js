// Committee review of the anaesthetic machines, the controller and the anaesthetic scenarios, 23 December 2026:
// the faults it found that have a fix. The patient model is stepped on its own (no browser) where that is enough.
const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { useFakeFirebase, openController, expandSection, expect } = require('./helpers');

function engine() {
  const window = {};
  const ctx = vm.createContext({ window, console, Math, Number, Object, Array, String, isFinite, parseFloat });
  for (const f of ['ventprofiles.js', 'engine-vent.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'data', f), 'utf8'), ctx);
  return window;
}
// the saturation at each of the given seconds, with fixed machine inputs
function run(w, vent, phys, shown, marks) {
  let prev = null; const out = {};
  for (let t = 1; t <= Math.max(...marks); t++) {
    const res = w.VENT_ENGINE.step(prev, { phys, mon: {} }, { vent, vitals: { gcs: 3 }, rhythm: 'Sinus Rhythm' }, shown);
    prev = res.ventPhys;
    if (marks.includes(t)) out[t] = { spo2: res.targets.spO2, sys: res.offsets.bpSys, hr: res.offsets.hr, paco2: prev.paco2 };
  }
  return out;
}

test('a closed airway that starts with a low saturation falls from there: it does not climb first', () => {
  const w = engine();
  const cico = run(w, { profile: 'normal', breathing: false, probs: ['cico'], model: 'a350', airway: 'mask' }, { on: 1, conn: 1, fio2: 0.8, peep: 0, r: 0, rr: 0, inv: 0 }, { spO2: 84, etco2: 0, bpSys: 110 }, [10, 30, 60]);
  expect(cico[10].spo2).toBeLessThanOrEqual(84.5);
  expect(cico[30].spo2).toBeLessThan(80);
  expect(cico[60].spo2).toBeLessThan(cico[30].spo2);
  // no CO2 on the screen at the start is not a blood CO2 of 3 kPa
  expect(cico[10].paco2).toBeGreaterThan(5);
  const lar = run(w, { profile: 'normal', breathing: true, probs: ['laryngo'], model: 'a350', airway: 'mask' }, { on: 1, conn: 1, fio2: 0.8, peep: 0, r: 0, rr: 22, inv: 0 }, { spO2: 91, etco2: 5.6, bpSys: 138 }, [10, 60]);
  expect(lar[10].spo2).toBeLessThanOrEqual(91.5);
  expect(lar[60].spo2).toBeLessThan(80);
  // a tube in the oesophagus: about 45 seconds above 90%, then a fast fall (it used to hold 99% for three minutes)
  const oeso = run(w, { profile: 'normal', breathing: false, probs: ['tubeout'], model: 'a350' }, { on: 1, conn: 1, fio2: 0.5, peep: 5, r: 0.7, rr: 12, inv: 1 }, { spO2: 96, etco2: 0, bpSys: 132 }, [30, 120]);
  expect(oeso[30].spo2).toBeGreaterThan(90);
  expect(oeso[30].spo2).toBeLessThan(97.5);
  expect(oeso[120].spo2).toBeLessThan(75);
  // a patient who is being ventilated normally is untouched by the new start rule
  const ok = run(w, { profile: 'normal', breathing: false, model: 'a350' }, { on: 1, conn: 1, fio2: 0.5, peep: 5, r: 0.7, rr: 12, inv: 1 }, { spO2: 93, etco2: 4.8, bpSys: 120 }, [120]);
  expect(ok[120].spo2).toBeGreaterThan(97);
});

test('a circle with less oxygen than air harms the patient on an anaesthetic machine; a ventilator never gives less than air', () => {
  const w = engine();
  const phys = { on: 1, conn: 1, fio2: 0.10, peep: 5, r: 0.7, rr: 12, inv: 1 }, shown = { spO2: 98, etco2: 4.8, bpSys: 120 };
  for (const model of ['a350', 'flow', 'aisys']) expect(run(w, { profile: 'normal', breathing: false, model }, phys, shown, [180])[180].spo2, model).toBeLessThan(75);
  expect(run(w, { profile: 'normal', breathing: false, model: 't1' }, phys, shown, [180])[180].spo2).toBeGreaterThan(94);
});

test('anaphylaxis at induction: the event itself brings the collapse, once', () => {
  const w = engine();
  // the scenario starts before the reaction (it used to start shocked and then fall the same distance again)
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'ventsim.js'), 'utf8');
  const block = src.slice(src.indexOf("id: 'an-anaph'"), src.indexOf("id: 'an-hypo'"));
  const v = /vitals: \{ hr: (\d+), bpSys: (\d+), bpDia: (\d+)/.exec(block);
  expect(Number(v[2])).toBeGreaterThanOrEqual(100);
  const r = run(w, { profile: 'normal', breathing: false, probs: ['anaph'], model: 'a350' }, { on: 1, conn: 1, fio2: 0.5, peep: 5, r: 0.7, rr: 12, inv: 1 }, { spO2: 98, etco2: 4.6, bpSys: Number(v[2]) }, [120]);
  const sys = Number(v[2]) + r[120].sys;
  expect(sys).toBeGreaterThan(55);
  expect(sys).toBeLessThan(85);
  expect(Number(v[1]) + r[120].hr).toBeGreaterThan(120);
});

test('scenario lists and scoring follow the handbook where the review found they did not', async ({ page, context }) => {
  await useFakeFirebase(context);
  await openController(page);
  const d = await page.evaluate(() => {
    const VP = window.VENT_PROFILES, S = window.VentSim.SCENARIOS;
    const get = id => S.find(s => s.id === id) || {};
    return { treat: VP.ANAES_TREAT, lipid: window.INTERVENTIONS.Lipid.pk.maxDoses, mh: get('an-mh').targets, last: get('an-last').targets, embol: get('an-embol').targets,
      anaph: get('an-anaph').description, mhText: get('an-mh').description, n: S.length };
  });
  // light anaesthesia with coughing ends with what deepens or paralyses; ketamine does not end awareness
  expect(d.treat.cough).toEqual(expect.arrayContaining(['Propofol', 'Roc']));
  expect(d.treat.aware).not.toContain('Ketamine');
  // QRH 3-10: an initial bolus and two repeats
  expect(d.lipid).toBe(3);
  {
    // hyperventilating is the treatment: no lower limit on the CO2 (QRH 3-8, 3-10); an embolus cannot be oxygenated away
    expect(d.mh.etco2[0]).toBe(0);
    expect(d.last.etco2[0]).toBe(0);
    expect(d.embol.spo2[0]).toBeLessThanOrEqual(90);
    expect(d.anaph).toMatch(/tryptase/);
    expect(d.anaph).toMatch(/glucagon 1 mg/);
    expect(d.mhText).toMatch(/charcoal filters/);
  }
});

test('the one-press events are there before any machine is connected', async ({ page, context }) => {
  await useFakeFirebase(context);
  await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.locator('[data-quick-device="flow"]').click();
  await page.getByRole('button', { name: /^Start/ }).last().click();
  // Anaesthetic Quick Sim: the events have their own section under the obs (start-up review decision 10)
  const ev = page.getByTestId('anaes-events-up').getByTestId('mc-events');
  await expect(ev).toContainText('Events (one press)');
  await ev.getByRole('button', { name: /Malignant hyperthermia/ }).click();
  await expect.poll(() => page.evaluate(() => JSON.stringify(window.__simEngine.state.vent && window.__simEngine.state.vent.probs))).toContain('mh');
});

test('third machine: the lock is for the screen only, the backup rate cannot be switched off, SIMV PCV-VG can be chosen', async ({ page, context }) => {
  await useFakeFirebase(context);
  const code = await openController(page);
  await page.getByRole('button', { name: 'Anaesthetics / ICU', exact: true }).click();
  await page.locator('[data-quick-device="aisys"]').click();
  await page.getByRole('button', { name: /^Start/ }).last().click();
  const dev = await context.newPage();
  await dev.goto(`/vent/index.html?session=${code}`);
  await expect(dev).toHaveURL(/aisys\.html/, { timeout: 10000 });
  await expect(dev.locator('#linkBanner')).toBeHidden({ timeout: 10000 });
  await expect.poll(() => dev.evaluate(() => window.__vent.ventStateNow().state), { timeout: 20000 }).toBe('ventilating');
  const d = await dev.evaluate(() => {
    const v = window.__vent, V = v.V;
    document.querySelector('#gh_lock').click();
    const before = JSON.stringify(V.set);
    document.querySelector('#knob').click();                      // the rotary control does nothing while locked
    const same = JSON.stringify(V.set) === before;
    document.querySelector('#gh_audio').click();                   // the key under the screen still silences
    const silenced = V.audioPause > 0;
    document.querySelector('#gh_lock').click();
    return { same, silenced };
  });
  expect(d).toEqual({ same: true, silenced: true });
  await dev.locator('#rcol [data-fl="selmode"]').click();
  await expect(dev.locator('#win')).toContainText('SIMV PCV-VG');
  const names = await page.evaluate(() => window.VENT_PROFILES.modesFor('aisys').map(r => r[0]));
  expect(names).toContain('APVsimv');
});

test('depth of anaesthesia moves the patient: deep lowers the pressure, light raises pulse and pressure, with limits', () => {
  const w = engine();
  const go = (mac, secs, extra = {}, cur = {}) => {
    let prev = extra.prev || null, res = null;
    const vent = Object.assign({ profile: 'normal', breathing: false, probs: [], model: 'a350' }, extra.vent || {});
    for (let t = 0; t < secs; t++) {
      res = w.VENT_ENGINE.step(prev, { phys: { on: 1, conn: 1, fio2: 0.5, peep: 5, r: extra.r === undefined ? 1 : extra.r, rr: 12, inv: 1, mac } }, Object.assign({ vent, vitals: { gcs: 3 }, rhythm: 'Sinus Rhythm' }, cur), { spO2: 98, etco2: 5, bpSys: 120 });
      prev = res.ventPhys;
    }
    return res;
  };
  // about one MAC: nothing
  expect(go(1.0, 200).offsets).toMatchObject({ hr: 0, bpSys: 0, bpDia: 0 });
  // deep: comes on over two minutes, to about -32 systolic at 2.1 MAC, never beyond -40
  const d30 = go(2.1, 30).offsets.bpSys, d200 = go(2.1, 200).offsets.bpSys;
  expect(d30).toBeLessThan(0); expect(d30).toBeGreaterThan(-12);
  expect(d200).toBeCloseTo(-32, 0);
  expect(go(4, 400).offsets.bpSys).toBe(-40);
  expect(go(2.1, 200).offsets.hr).toBeLessThan(0);
  // light after anaesthesia was established: pulse and pressure rise
  const est = go(1.0, 60).ventPhys;
  const light = go(0.1, 200, { prev: est }).offsets;
  expect(light.hr).toBeGreaterThan(8); expect(light.bpSys).toBeGreaterThan(10); expect(light.bpSys).toBeLessThanOrEqual(20);
  // not before anaesthesia was ever established, not with an intravenous hypnotic running, not in a patient breathing
  // for themselves, not on an ICU ventilator, and not when no gas reaches the lungs
  expect(go(0.1, 200).offsets.bpSys).toBe(0);
  expect(go(0.1, 200, { prev: est }, { activeDrugs: [{ key: 'Propofol' }] }).offsets.bpSys).toBe(0);
  expect(go(0.1, 200, { prev: est, vent: { breathing: true } }).offsets.bpSys).toBe(0);
  expect(go(2.1, 200, { vent: { model: 'c6' } }).offsets.bpSys).toBe(0);
  expect(go(0.1, 200, { prev: est, r: 0 }).offsets.hr).toBeLessThanOrEqual(15);
});
