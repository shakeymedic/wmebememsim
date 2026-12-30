// database.rules.json in the real Firebase Realtime Database emulator.
// Run by the CI job "rules": `npm test` in this folder (needs Java 21 for the emulator).
import { test, before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/database';

const RULES = fs.readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8');   // the repository's own file
const CODE = 'K7PQ3M';
let env;

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-emsim', database: { rules: RULES, host: '127.0.0.1', port: 9000 } });
});
after(async () => { if (env) await env.cleanup(); });
beforeEach(async () => { await env.clearDatabase(); });

const anon = () => env.unauthenticatedContext().database();
const user = (uid, email = 'a@b.org') => env.authenticatedContext(uid, { email }).database();
const seed = (path, value) => env.withSecurityRulesDisabled(ctx => ctx.database().ref(path).set(value));

// ---- sessions ----------------------------------------------------------------------------------
test('the controller can publish the patient under a valid code', async () => {
  await assertSucceeds(anon().ref(`sessions/${CODE}/live`).update({
    vitals: { hr: 80, bpSys: 120 }, rhythm: 'Sinus Rhythm', isRunning: true, updatedAt: Date.now(),
    defib: { mode: 'off', shockCount: 0 }, activeDrugs: [{ key: 'AdrenalineIV' }]
  }));
});

test('sessions are readable by code but cannot be listed', async () => {
  await seed(`sessions/${CODE}/live/rhythm`, 'VF');
  await assertSucceeds(anon().ref(`sessions/${CODE}`).once('value'));
  await assertFails(anon().ref('sessions').once('value'));
});

test('only current-format six-character codes can be written', async () => {
  for (const bad of ['ABCD', 'abcdef', 'ABC0EF', 'AIBCDE', 'ABCDEFG']) {
    await assertFails(anon().ref(`sessions/${bad}/live/rhythm`).set('VF'));
  }
});

test('unknown fields are refused, in the patient and beside it', async () => {
  await assertFails(anon().ref(`sessions/${CODE}/live/somethingElse`).set('x'));
  await assertFails(anon().ref(`sessions/${CODE}/junk`).set({ a: 1 }));
  await assertFails(anon().ref(`sessions/${CODE}/live/updatedAt`).set('yesterday'));
});

test('presence heartbeats are accepted; extra or oversized fields are not', async () => {
  const ok = { role: 'defib', display: 'defib', ua: 'Mozilla/5.0', ts: Date.now() };
  await assertSucceeds(anon().ref(`sessions/${CODE}/presence/abc123`).update(ok));
  await assertFails(anon().ref(`sessions/${CODE}/presence/abc124`).set({ ...ok, extra: 1 }));
  await assertFails(anon().ref(`sessions/${CODE}/presence/abc125`).set({ ...ok, ua: 'x'.repeat(500) }));
  await assertFails(anon().ref(`sessions/${CODE}/presence/abc126`).set({ display: 'defib' }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/presence/abc123`).remove());
});

test('the controller numbers patient screens and chooses what they show', async () => {
  const id = 'k5rzc2xyab12';
  await assertSucceeds(anon().ref(`sessions/${CODE}/presence/${id}`).update({ role: 'screen:mondefib', display: 'patient monitor', ua: 'Mozilla/5.0', ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/screens/${id}`).set({ n: 1, role: 'all', ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/screens/${id}`).update({ role: 'devices' }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/screens/${id}`).update({ n: 2, ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/screens/other1234`).set({ role: 'all', ts: Date.now() }));          // no number
  await assertFails(anon().ref(`sessions/${CODE}/screens/other1234`).set({ n: 0, role: 'all', ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/screens/other1234`).set({ n: 1, role: 'all', ts: Date.now(), x: 1 }));
  await assertFails(anon().ref(`sessions/${CODE}/screens/BAD-ID!`).set({ n: 1, role: 'all', ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/screens/${id}`).remove());
  await assertSucceeds(anon().ref(`sessions/${CODE}/screenIdentify`).set(true));
  await assertFails(anon().ref(`sessions/${CODE}/screenIdentify`).set('yes'));
  await assertSucceeds(anon().ref(`sessions/${CODE}/screenIdentify`).remove());
});

test('size limits: very long text and very deep nesting are refused; real shapes still pass', async () => {
  const live = anon().ref(`sessions/${CODE}/live`);
  // What the app really writes: the deepest field (activeDrugs) and ordinary text
  await assertSucceeds(live.update({ activeDrugs: { AdrenalineIV: { doses: [{ at: 12, note: 'x'.repeat(49) }] } }, notification: { msg: 'm'.repeat(400), type: 'info', id: 3 }, patientName: 'A'.repeat(120), updatedAt: Date.now() }));
  await assertSucceeds(live.child('investigations').set({ ecg: { type: 'Sinus Rhythm', findings: 'f'.repeat(20000) } }));
  // Too long, at the top of a field and inside it
  await assertFails(live.child('patientName').set('A'.repeat(20001)));
  await assertFails(live.child('investigations').set({ ecg: { findings: 'f'.repeat(20001) } }));
  await assertFails(live.update({ rhythm: 'VF', notification: { msg: 'm'.repeat(50000) } }));
  // Six levels of nesting pass, seven do not
  await assertSucceeds(live.child('trends').set({ a: { b: { c: { d: { e: { f: 1 } } } } } }));
  await assertFails(live.child('trends').set({ a: { b: { c: { d: { e: { f: { g: 1 } } } } } } }));
  // What joined screens send: shorter limits
  await assertSucceeds(anon().ref(`sessions/${CODE}/deviceEvents`).push({ type: 'VENT_LOG', payload: { msg: 'x'.repeat(2000) }, ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/deviceEvents`).push({ type: 'VENT_LOG', payload: { msg: 'x'.repeat(2001) }, ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/command`).set({ type: 'TRIGGER_ACTION', payload: 'x'.repeat(2001), ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/command`).set({ type: 'TRIGGER_ACTION', payload: { a: { b: { c: { d: { e: 1 } } } } }, ts: Date.now() }));
});

test('defib presses, the defib mirror and monitor commands', async () => {
  await assertSucceeds(anon().ref(`sessions/${CODE}/deviceEvents`).push({ type: 'SHOCK_DELIVERED', payload: { energy: 150, sync: true }, ts: Date.now(), from: 'k5rzc2xy', device: 'standalone-defib' }));
  await assertFails(anon().ref(`sessions/${CODE}/deviceEvents`).push({ payload: {}, ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/deviceState/k5rzc2xy`).set({ mode: 'pacer', machine: 'IDLE', energy: 150, sync: false, lead: 'II', gain: 1, pacerOutput: 70, pacerRate: 70, pacerDemand: true, message: 'PACER OUTPUT 70 mA', messageType: 'ready', ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/deviceState/k5rzc2xy`).set({ mode: 'pacer', ts: 'now' }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/command`).set({ type: 'START_NIBP', ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/command`).set({ type: 'TRIGGER_ACTION', payload: 'Oxygen', ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/command`).set({ type: 'START_NIBP' }));
});

test('the ventilator: its log lines, its mirror and the lungs the controller publishes', async () => {
  await assertSucceeds(anon().ref(`sessions/${CODE}/deviceEvents`).push({ type: 'VENT_LOG', payload: { text: 'Setting changed: PEEP/CPAP 8', p: 'info', alarm: false }, ts: Date.now(), from: 'k5rzc2xy', device: 'monitor-vent' }));
  const mirror = { state: 'ventilating', mode: 'APVcmv', label: '(S)CMV+', ctl: 'Vt 450 ml', lim: 'Pressure high 40', mon: { ppeak: 22, vte: 448.5 }, o2: 60, alarms: 'hi:High pressure', win: '', locked: false, sex: 'Male', height: 174, ibw: 70, tests: 'leak ok, flow ok', embedded: true, ts: Date.now() };
  await assertSucceeds(anon().ref(`sessions/${CODE}/ventState/k5rzc2xy`).set(mirror));
  await assertFails(anon().ref(`sessions/${CODE}/ventState/k5rzc2xy`).set({ ...mirror, extra: 1 }));
  await assertFails(anon().ref(`sessions/${CODE}/ventState/k5rzc2xy`).set({ ...mirror, mon: { ppeak: 'high' } }));
  await assertFails(anon().ref(`sessions/${CODE}/ventState/k5rzc2xy`).set({ mode: 'APVcmv', ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/live`).update({ ventPanelOpen: true, vent: { profile: 'ards', breathing: false } }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/live`).update({ vent: { profile: 'copd' } }));
  await assertFails(anon().ref(`sessions/${CODE}/live`).update({ vent: { breathing: true } }));
  await assertFails(anon().ref(`sessions/${CODE}/live`).update({ ventPanelOpen: 'yes' }));
  // phase 3: lung adjustments, problems, Assessment, the structured settings and the remote commands
  await assertSucceeds(anon().ref(`sessions/${CODE}/live`).update({ vent: { profile: 'ards', breathing: false, airway: 'tube', lung: { c: 80, o: 60 }, probs: 'leakM,bronch', assess: true } }));
  await assertFails(anon().ref(`sessions/${CODE}/live`).update({ vent: { profile: 'ards', lung: { c: 'stiff' } } }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/ventState/k5rzc2xy`).set({ ...mirror, phys: { on: 1, fio2: 0.6 }, sv: '[["peep","PEEP/CPAP",5,"5","cmH2O"]]', lv: '[]' }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/ventCmd`).push({ type: 'set', to: 'k5rzc2xy', key: 'peep', val: 8, ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/ventCmd`).push({ type: 'start', to: 'k5rzc2xy', ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/ventCmd`).push({ type: 'set', key: 'peep', val: 8, ts: Date.now() }));
  await assertFails(anon().ref(`sessions/${CODE}/ventCmd`).push({ type: 'set', to: 'k5rzc2xy', val: 'high', ts: Date.now() }));
  // the HAMILTON-C6 (ICU ventilator): the controller names the model, the C6 page says which it is
  await assertSucceeds(anon().ref(`sessions/${CODE}/live`).update({ vent: { profile: 'ards', model: 'c6' } }));
  await assertFails(anon().ref(`sessions/${CODE}/live`).update({ vent: { profile: 'ards', model: 6 } }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/ventState/k5rzc2xy`).set({ ...mirror, model: 'c6', mode: 'SCMV', label: '(S)CMV' }));
  await assertFails(anon().ref(`sessions/${CODE}/ventState/k5rzc2xy`).set({ ...mirror, model: 'hamilton-c6-icu' }));
});

// ---- accounts and restricted content ------------------------------------------------------------
test('a user can edit their own profile but never their role, status or entitlements', async () => {
  // Exactly what data/auth.js writes: the profile on sign-up / sign-in, lastSeenAt, an access request
  await assertSucceeds(user('u1').ref('users/u1').update({ email: 'a@b.org', displayName: 'A', createdAt: Date.now(), lastSeenAt: Date.now() }));
  await assertSucceeds(user('u1').ref('users/u1/lastSeenAt').set(Date.now()));
  await assertSucceeds(user('u1').ref('users/u1/requestedAccess').update({ rcuk: true, at: Date.now() }));
  await assertSucceeds(user('u1').ref('users/u1').once('value'));
  // Privilege, in every form a client could try
  await assertFails(user('u1').ref('users/u1').update({ displayName: 'A', role: 'admin' }));
  await assertFails(user('u1').ref('users/u1').set({ email: 'a@b.org', status: 'approved' }));
  await assertFails(user('u1').ref('users/u1/somethingElse').set(1));
  await assertFails(user('u2').ref('users/u1/requestedAccess').update({ rcuk: true }));
  await assertFails(user('u1').ref('users/u1/role').set('admin'));
  await assertFails(user('u1').ref('users/u1/status').set('approved'));
  await assertFails(user('u1').ref('users/u1/entitlements/rcuk').set(true));
  await assertFails(user('u2').ref('users/u1/email').set('x@y.org'));
  await assertFails(anon().ref('users/u1').once('value'));
});

test('a user can only record the email address they signed in with', async () => {
  await assertSucceeds(user('u1', 'a@b.org').ref('users/u1/email').set('a@b.org'));
  await assertFails(user('u1', 'a@b.org').ref('users/u1/email').set('consultant@b.org'));
  await assertFails(user('u1', 'a@b.org').ref('users/u1').update({ email: 'consultant@b.org', displayName: 'A' }));
  // An admin can still correct someone else's record
  await seed('users/admin1', { role: 'admin', status: 'approved' });
  await assertSucceeds(user('admin1', 'admin@b.org').ref('users/u1/email').set('new@b.org'));
});

test('an access request holds only the courses the app offers, and dates are short', async () => {
  const req = user('u1').ref('users/u1/requestedAccess');
  for (const key of ['rcuk', 'etc', 'cabc', 'premium']) await assertSucceeds(req.update({ [key]: true, at: Date.now() }));
  await assertFails(req.update({ junk: true }));
  await assertFails(req.update({ rcuk: 'x'.repeat(100000) }));
  await assertFails(req.update({ at: 'x'.repeat(100000) }));
  await assertFails(user('u1').ref('users/u1/createdAt').set('x'.repeat(100000)));
  await assertFails(user('u1').ref('users/u1/lastSeenAt').set('x'.repeat(100000)));
  await assertSucceeds(user('u1').ref('users/u1/createdAt').set('2026-12-23T10:00:00.000Z'));
});

test('an admin can approve and grant; nobody else can list users', async () => {
  await seed('users/admin1', { role: 'admin', status: 'approved' });
  await seed('users/u1', { email: 'a@b.org' });
  await assertSucceeds(user('admin1').ref('users/u1/status').set('approved'));
  await assertSucceeds(user('admin1').ref('users/u1/entitlements/rcuk').set(true));
  await assertSucceeds(user('admin1').ref('users').once('value'));
  await assertFails(user('u1').ref('users').once('value'));
});

test('an entitlement with a past expiresAt no longer opens the content; a future one does', async () => {
  await seed('restrictedScenarios/RC001', { id: 'RC001', title: 'Test' });
  await seed('courseScenarios/etc/ETC_1', { id: 'ETC_1', title: 'ETC workshop' });
  await seed('users/lapsed', { status: 'approved', entitlements: { rcuk: true, etc: true, expiresAt: Date.now() - 86400000 } });
  await seed('users/current', { status: 'approved', entitlements: { rcuk: true, etc: true, expiresAt: Date.now() + 86400000 } });
  await seed('users/open', { status: 'approved', entitlements: { rcuk: true, etc: true } });
  await assertFails(user('lapsed').ref('restrictedScenarios').once('value'));
  await assertFails(user('lapsed').ref('courseScenarios/etc').once('value'));
  await assertSucceeds(user('current').ref('restrictedScenarios').once('value'));
  await assertSucceeds(user('current').ref('courseScenarios/etc').once('value'));
  await assertSucceeds(user('open').ref('restrictedScenarios').once('value'));
});

test('restricted scenarios need an approved account with the rcuk entitlement', async () => {
  await seed('restrictedScenarios/RC001', { id: 'RC001', title: 'Test' });
  await seed('users/pending', { status: 'pending', entitlements: { rcuk: true } });
  await seed('users/approvedNoKey', { status: 'approved' });
  await seed('users/ok', { status: 'approved', entitlements: { rcuk: true } });
  await assertFails(anon().ref('restrictedScenarios').once('value'));
  await assertFails(user('pending').ref('restrictedScenarios').once('value'));
  await assertFails(user('approvedNoKey').ref('restrictedScenarios').once('value'));
  await assertSucceeds(user('ok').ref('restrictedScenarios').once('value'));
  await assertFails(user('ok').ref('restrictedScenarios/RC002').set({ id: 'RC002', title: 'Mine' }));
});

test('each course is released separately: ETC needs entitlements.etc, ALS needs rcuk', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  await seed('courseScenarios/etc/ETC_1', { id: 'ETC_1', title: 'ETC workshop' });
  await seed('courseImages/etc/img1', { src: png, credit: 'ETC slide 3' });
  await seed('restrictedScenarios/RC001', { id: 'RC001', title: 'ALS' });
  await seed('users/als', { status: 'approved', entitlements: { rcuk: true } });
  await seed('users/etc', { status: 'approved', entitlements: { etc: true } });
  await seed('users/etcPending', { status: 'pending', entitlements: { etc: true } });
  await seed('users/admin1', { role: 'admin', status: 'approved' });
  // ETC
  await assertSucceeds(user('etc').ref('courseScenarios/etc').once('value'));
  await assertSucceeds(user('etc').ref('courseImages/etc/img1').once('value'));
  await assertFails(user('etc').ref('restrictedScenarios').once('value'));
  await assertFails(user('als').ref('courseScenarios/etc').once('value'));
  await assertFails(user('als').ref('courseImages/etc/img1').once('value'));
  await assertFails(user('etcPending').ref('courseScenarios/etc').once('value'));
  await assertFails(anon().ref('courseImages/etc/img1').once('value'));
  await assertFails(user('etc').ref('courseScenarios').once('value'));            // no listing of every course
  await assertFails(user('etc').ref('courseScenarios/etc/ETC_2').set({ id: 'ETC_2', title: 'Mine' }));
  await assertFails(user('etc').ref('courseImages/etc/img2').set({ src: png, credit: 'x' }));
  // An admin uploads, exactly as data/auth.js does: scenarios by update (null removes a copy
  // left in the other course's place), then one image per write
  await assertSucceeds(user('admin1').ref('courseScenarios/etc').update({ ETC_2: { id: 'ETC_2', title: 'New' }, OTHER: null }));
  await assertSucceeds(user('admin1').ref('restrictedScenarios').update({ ETC_2: null }));
  await assertSucceeds(user('admin1').ref('courseImages/etc/img2').set({ src: png, credit: 'ETC slide 4', modality: 'X-ray', w: 800, h: 600 }));
  await assertFails(user('admin1').ref('courseImages/etc/img3').set({ src: 'https://example.org/x.png', credit: 'x' }));
  await assertFails(user('admin1').ref('courseImages/etc/img3').set({ src: png }));
  // Only the JPEG, PNG and WebP pictures the upload screen accepts (data/auth.js): not SVG, which can carry script
  await assertFails(user('admin1').ref('courseImages/etc/img3').set({ src: 'data:image/svg+xml;base64,PHN2Zz4=', credit: 'x' }));
  await assertFails(user('admin1').ref('courseImages/etc/img3').set({ src: 'data:image/png,notbase64', credit: 'x' }));
  await assertSucceeds(user('admin1').ref('courseImages/etc/img4').set({ src: 'data:image/webp;base64,UklGRg==', credit: 'x' }));
  await assertFails(user('admin1').ref('courseImages/etc/img3').set({ src: png, credit: 'x', extra: 1 }));
});

test('a course image shown on the monitor: one image on the session, shape checked', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  await assertSucceeds(anon().ref(`sessions/${CODE}/courseImage`).set({ key: 'course:img1', src: png, credit: 'ETC slide 3', modality: 'X-ray', ts: Date.now() }));
  await assertSucceeds(anon().ref(`sessions/${CODE}/courseImage`).once('value'));
  await assertSucceeds(anon().ref(`sessions/${CODE}/courseImage`).remove());
  await assertFails(anon().ref(`sessions/${CODE}/courseImage`).set({ key: 'course:img1', src: 'https://example.org/x.png', credit: 'x', ts: 1 }));
  await assertFails(anon().ref(`sessions/${CODE}/courseImage`).set({ key: 'course:img1', src: png, credit: 'x', ts: 1, other: 1 }));
  await assertFails(anon().ref(`sessions/${CODE}/courseImage`).set({ key: 'course:img1', src: 'data:image/svg+xml;base64,PHN2Zz4=', credit: 'x', ts: 1 }));
  await assertFails(anon().ref(`sessions/${CODE}/courseImage`).set({ key: 'course:img1', src: 'data:image/png;base64,' + 'A'.repeat(1000001), credit: 'x', ts: 1 }));
});

test('my scenarios: only the owner can read or write them', async () => {
  const scen = { id: 'CUST_1', title: 'Chest pain', category: 'Medical', vitals: { hr: 0, bpSys: 0 }, pmh: ['Asthma'], savedAt: Date.now() };
  // Exactly what data/auth.js writes: one scenario by set, several by update, removal
  await assertSucceeds(user('u1').ref('userScenarios/u1/CUST_1').set(scen));
  await assertSucceeds(user('u1').ref('userScenarios/u1').update({ CUST_2: { ...scen, id: 'CUST_2' }, VF_ARREST: { ...scen, id: 'VF_ARREST' } }));
  await assertSucceeds(user('u1').ref('userScenarios/u1').once('value'));
  await assertSucceeds(user('u1').ref('userScenarios/u1/CUST_2').remove());
  // Someone else's, signed out, or listing everyone's
  await assertFails(user('u2').ref('userScenarios/u1').once('value'));
  await assertFails(user('u2').ref('userScenarios/u1/CUST_9').set({ ...scen, id: 'CUST_9' }));
  await assertFails(user('u2').ref('userScenarios/u1/CUST_1').remove());
  await assertFails(anon().ref('userScenarios/u1').once('value'));
  await assertFails(anon().ref('userScenarios/anon/CUST_1').set(scen));
  await assertFails(user('u1').ref('userScenarios').once('value'));
  await seed('users/admin1', { role: 'admin', status: 'approved' });
  await assertFails(user('admin1').ref('userScenarios/u1').once('value'));
  // Shape: an id matching the key and a title
  await assertFails(user('u1').ref('userScenarios/u1/CUST_3').set({ ...scen, id: 'CUST_4' }));
  await assertFails(user('u1').ref('userScenarios/u1/CUST_3').set({ id: 'CUST_3' }));
  await assertFails(user('u1').ref('userScenarios/u1/CUST_3').set({ id: 'CUST_3', title: 7 }));
  await assertFails(user('u1').ref('userScenarios/u1/CUST_3').set({ id: 'CUST_3', title: 'x'.repeat(201) }));
  await assertFails(user('u1').ref('userScenarios/u1').set('not a list'));
});

test('payment events are closed to every client', async () => {
  await seed('users/admin1', { role: 'admin', status: 'approved' });
  await assertFails(user('admin1').ref('paymentEvents/e1').set({ ok: true }));
  await assertFails(user('admin1').ref('paymentEvents').once('value'));
});

test('the App Check count: add one to a known counter, nothing else', async () => {
  const day = 'stats/appCheck/2026-12-17';
  const { ServerValue } = firebase.database;
  await assertSucceeds(anon().ref(`${day}/controller_ok`).set(ServerValue.increment(1)));
  await assertSucceeds(anon().ref(`${day}/controller_ok`).set(ServerValue.increment(1)));
  await assertSucceeds(anon().ref(`${day}/vent_fetch_status_error`).set(1));
  await assertFails(anon().ref(`${day}/controller_ok`).set(50));                      // not a jump
  await assertFails(anon().ref(`${day}/controller_ok`).set(ServerValue.increment(5)));
  await assertFails(anon().ref(`${day}/controller_ok`).remove());
  await assertFails(anon().ref(`${day}/controller_ok`).set('3'));
  await assertFails(anon().ref(`${day}/anything_else`).set(1));
  await assertFails(anon().ref('stats/appCheck/not-a-day/controller_ok').set(1));
  await assertFails(anon().ref('stats/other').set(1));
  await assertFails(anon().ref(`${day}/controller_ok`).once('value'));                // not readable from a page
  await assertFails(anon().ref('stats').once('value'));
});

// ---- December 2026: usage counts, learner feedback, team library --------------------------------
test('usage counts: add one to a known counter, nothing else, nothing readable', async () => {
  const day = 'stats/usage/2026-12-23';
  const { ServerValue } = firebase.database;
  await assertSucceeds(anon().ref(`${day}/run_started`).set(ServerValue.increment(1)));
  await assertSucceeds(anon().ref(`${day}/run_started`).set(ServerValue.increment(1)));
  await assertSucceeds(anon().ref(`${day}/cat_obstetrics_gynae`).set(1));
  await assertFails(anon().ref(`${day}/run_started`).set(40));
  await assertFails(anon().ref(`${day}/run_started`).remove());
  await assertFails(anon().ref(`${day}/somebody_example_org`).set(1));
  await assertFails(anon().ref(`${day}/cat_anything`).set(1));
  await assertFails(anon().ref('stats/usage/yesterday/run_started').set(1));
  await assertFails(anon().ref(day).once('value'));
});

test('learner feedback: a rating and two short comments, added once, never changed', async () => {
  const fb = `sessions/${CODE}/feedback`;
  await assertSucceeds(anon().ref(`${fb}/a1`).set({ r: 4, good: 'Clear roles', better: 'More time', at: Date.now() }));
  await assertSucceeds(anon().ref(`${fb}/a2`).set({ r: 1, at: firebase.database.ServerValue.TIMESTAMP }));
  await assertSucceeds(anon().ref(fb).once('value'));                                          // read with the code
  await assertFails(anon().ref(`${fb}/a1`).set({ r: 5, at: Date.now() }));                     // no overwriting
  // A delete is allowed, as for anything in a session: anyone with the code can already clear the
  // whole session (write access cascades from sessions/$code), and the nightly clean-up deletes it.
  await assertSucceeds(anon().ref(`${fb}/a2`).remove());
  for (const bad of [{ r: 0, at: 1 }, { r: 6, at: 1 }, { r: 2.5, at: 1 }, { r: '4', at: 1 }, { r: 4 },
    { r: 4, at: 1, good: 'x'.repeat(501) }, { r: 4, at: 1, name: 'Dr Smith' }, { r: 4, at: Date.now() + 3600000 }]) {
    await assertFails(anon().ref(`${fb}/b${Math.random().toString(36).slice(2, 7)}`).set(bad));
  }
  await assertFails(anon().ref('sessions/ABCD/feedback/a1').set({ r: 4, at: 1 }));            // old-format code
});

test('team library: signed in with the code to read or share; only the sharer changes or removes', async () => {
  const TEAM = 'ABCDEFGHJK';
  const lib = `teamLibrary/${TEAM}`;
  const scen = (by, title = 'Our chest pain') => ({ id: 'CUST_1', title, by, sharedAt: 1 });
  await assertFails(anon().ref(`${lib}/CUST_1`).set(scen('nobody')));
  await assertFails(anon().ref(lib).once('value'));
  await assertSucceeds(user('u1').ref(`${lib}/CUST_1`).set(scen('u1')));
  await assertSucceeds(user('u2').ref(lib).once('value'));
  await assertFails(user('u2').ref(`${lib}/CUST_1`).set(scen('u2', 'Changed')));             // not theirs
  await assertFails(user('u2').ref(`${lib}/CUST_1`).remove());
  await assertFails(user('u2').ref(`${lib}/CUST_2`).set({ id: 'CUST_2', title: 'Pretend', by: 'u1' })); // cannot pose as u1
  await assertFails(user('u1').ref(`${lib}/CUST_3`).set({ id: 'CUST_X', title: 'Mismatch', by: 'u1' }));
  await assertFails(user('u1').ref(`${lib}/CUST_4`).set({ id: 'CUST_4', title: 'x'.repeat(201), by: 'u1' }));
  await assertSucceeds(user('u1').ref(`${lib}/CUST_1`).set(scen('u1', 'Updated')));
  await assertSucceeds(user('u1').ref(`${lib}/CUST_1`).remove());
  await assertFails(user('u1').ref(lib).set({}));                                               // not the whole library
  await assertFails(user('u1').ref('teamLibrary').once('value'));                              // codes cannot be listed
  await assertFails(user('u1').ref('teamLibrary/short/CUST_1').set(scen('u1')));
});
