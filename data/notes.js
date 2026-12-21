// data/notes.js
//
// PATIENT NOTES FOR A SCENARIO: the paperwork that comes with a real patient. For each scenario the
// team can read (on the patient screens, if the facilitator leaves them on) and the facilitator can
// read aloud or print:
//   - the ambulance pre-alert and handover (ATMIST for trauma, ASHICE for the rest),
//   - the ambulance patient care record (times, history, observations, treatment),
//   - a police, GP or NHS 111 note where that is how the patient came,
//   - the ED triage note (Manchester Triage System category, NEWS2 for adults who are not pregnant),
//   - the hospital electronic patient record (EPR) summary: alerts, problems, medicines, allergies,
//     social history, earlier contacts, recent results and any advance care plan.
//
// The words for each built-in scenario are written by hand in data/notes/*.js
// (window.PATIENT_NOTES[<scenario id>]). The rest is made here, the same way on every screen: the
// patient's name, age and sex, the starting observations, the times (counted back from when the
// patient was set up) and the made-up identifiers. Everything is invented: the NHS number is from
// the 999 range, which is never issued to a real person.
//
// A scenario with no hand-written notes (My scenarios, the Builder) gets a short set made from its
// own description, labelled as such. Course scenarios (scenario.course) get none: their own packs
// carry the story.
//
// Consistency with the simulation (see data/prehospital.js): what the crew did must agree with the
// patient as the team finds them. The notes never say a cannula, collar, binder or similar is in
// place unless the scenario starts with it on, and they leave out drugs the team is marked on.
// Oxygen the crew used goes back with their cylinder, so the team still puts their own on.
(() => {
    const W = typeof window !== 'undefined' ? window : globalThis;
    W.PATIENT_NOTES = W.PATIENT_NOTES || {};
    // The files in data/notes/ add their words with this (merged per scenario id, so the notes and
    // the facilitator's sim details for one scenario can sit in different files).
    W.addSimDetails = (more) => Object.keys(more || {}).forEach(id => {
        W.PATIENT_NOTES[id] = Object.assign(W.PATIENT_NOTES[id] || {}, more[id]);
    });

    // ---- small helpers ------------------------------------------------------------------------
    const num = (v) => (v === undefined || v === null || v === '') ? NaN : Number(v);
    const fin = (v) => Number.isFinite(num(v));
    const hashString = (str) => {
        let h = 2166136261 >>> 0;
        const s = String(str);
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
        return h >>> 0;
    };
    // mulberry32: the same seed gives the same notes on the controller and on every patient screen.
    const rng = (seed) => {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    };
    const between = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    const ddmmyyyy = (ms) => { const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
    const MIN = 60000, DAY = 86400000;
    // Firebase hands arrays back as {0: .., 1: ..} objects.
    const asArray = (v) => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map(k => v[k]) : v);
    const list = (v) => (v = asArray(v), Array.isArray(v)) ? v.filter(x => x !== undefined && x !== null && String(x).trim() !== '') : (v ? [v] : []);

    // Age in words: "54 years", "8 months", "4 weeks", "5 days".
    const ageWords = (age, days) => {
        if (fin(days)) { const d = num(days); return d === 1 ? '1 day' : `${d} days`; }
        if (typeof W.formatAge === 'function') return W.formatAge(age);
        const a = num(age);
        return Number.isFinite(a) ? `${Math.floor(a)} years` : 'unknown age';
    };
    const ageAdj = (age, days) => {
        if (fin(days)) return `${num(days)}-day-old`;
        if (typeof W.formatAge === 'function') return W.formatAge(age, { adjective: true });
        return `${Math.floor(num(age))}-year-old`;
    };

    // An NHS number in the 999 test range with a valid check digit (modulus 11).
    const nhsNumber = (r) => {
        for (let tries = 0; tries < 50; tries++) {
            const d = [9, 9, 9];
            for (let i = 0; i < 6; i++) d.push(between(r, 0, 9));
            const sum = d.reduce((acc, x, i) => acc + x * (10 - i), 0);
            let check = 11 - (sum % 11);
            if (check === 11) check = 0;
            if (check === 10) continue;
            d.push(check);
            const s = d.join('');
            return `${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6)}`;
        }
        return '999 000 0000';
    };

    // ---- words with the patient filled in ------------------------------------------------------
    const pronouns = (sex) => sex === 'Female'
        ? { he: 'she', him: 'her', his: 'her', hers: 'hers', He: 'She', His: 'Her', himself: 'herself' }
        : sex === 'Male'
            ? { he: 'he', him: 'him', his: 'his', hers: 'his', He: 'He', His: 'His', himself: 'himself' }
            : { he: 'they', him: 'them', his: 'their', hers: 'theirs', He: 'They', His: 'Their', himself: 'themselves' };
    const personWord = (sex, age) => {
        const a = num(age);
        const child = Number.isFinite(a) && a < 16;
        const baby = Number.isFinite(a) && a < 1;
        if (baby) return 'baby';
        if (sex === 'Female') return child ? 'girl' : 'woman';
        if (sex === 'Male') return child ? 'boy' : 'man';
        return child ? 'child' : 'person';
    };
    // {{words for a woman|words for a man}} picks by sex (the second when not known);
    // {t-90} is the clock time 90 minutes before the patient reached the department.
    const fill = (text, ctx) => String(text == null ? '' : text)
        .replace(/\{\{([^|}]*)\|([^}]*)\}\}/g, (m, f, mm) => ctx.sex === 'Female' ? f : mm)
        .replace(/\{t-(\d+)\}/g, (m, mins) => hhmm(ctx.at - Number(mins) * MIN))
        .replace(/\{(\w+)\}/g, (m, k) => {
        if (Object.prototype.hasOwnProperty.call(ctx.p, k)) return ctx.p[k];
        switch (k) {
            case 'name': return ctx.first;
            case 'Name': return ctx.fullName;
            case 'surname': return ctx.surname;
            case 'age': return ctx.ageAdj;
            case 'ageWords': return ctx.ageWords;
            case 'sex': return ctx.person;
            case 'Sex': return ctx.person.charAt(0).toUpperCase() + ctx.person.slice(1);
            case 'mum': return 'mum';
            default: return m;
        }
    });

    // ---- observations ---------------------------------------------------------------------------
    const NORMAL_ADULT = { hr: 78, bpSys: 128, bpDia: 78, rr: 16, spO2: 97, temp: 36.8, gcs: 15, bm: 5.8 };
    const normalFor = (age) => {
        const base = (typeof W.getBaseVitals === 'function') ? W.getBaseVitals(num(age)) : NORMAL_ADULT;
        return Object.assign({}, NORMAL_ADULT, base, { spO2: 97 });
    };
    const isArrestObs = (v) => v && num(v.bpSys) === 0 && num(v.spO2) === 0;
    // A set of observations part way between the age-normal values and the starting ones.
    const towards = (start, normal, f) => {
        const out = Object.assign({}, start);
        ['hr', 'bpSys', 'bpDia', 'rr', 'spO2', 'temp', 'gcs', 'bm'].forEach(k => {
            if (!fin(start[k])) return;
            const s = num(start[k]);
            const n = fin(normal[k]) ? num(normal[k]) : s;
            let v = s + (n - s) * f;
            if (k === 'temp') v = Math.round(v * 10) / 10;
            else if (k === 'bm') v = Math.round(v * 10) / 10;
            else v = Math.round(v);
            if (k === 'gcs') v = Math.max(3, Math.min(15, v));
            if (k === 'spO2') v = Math.max(50, Math.min(100, v));
            out[k] = v;
        });
        return out;
    };
    const jitter = (o, r) => {
        const out = Object.assign({}, o);
        if (fin(out.hr) && num(out.hr) > 0) out.hr = num(out.hr) + between(r, -4, 4);
        if (fin(out.bpSys) && num(out.bpSys) > 0) out.bpSys = num(out.bpSys) + between(r, -6, 6);
        if (fin(out.bpDia) && num(out.bpDia) > 0) out.bpDia = num(out.bpDia) + between(r, -4, 4);
        if (fin(out.rr) && num(out.rr) > 0) out.rr = Math.max(4, num(out.rr) + between(r, -2, 2));
        return out;
    };
    const acvpu = (gcs, confused) => {
        const g = num(gcs);
        if (!Number.isFinite(g)) return 'A';
        if (g >= 15) return 'A';
        if (g >= 13) return confused === false ? 'V' : 'C';
        if (g >= 9) return 'V';
        if (g >= 6) return 'P';
        return 'U';
    };
    // NEWS2 (Royal College of Physicians 2017). Scale 2 only where the notes say the patient has
    // hypercapnic respiratory failure with a prescribed target of 88-92%.
    const news2 = (o, scale2) => {
        let s = 0;
        const rr = num(o.rr), sp = num(o.spO2), sbp = num(o.bpSys), hr = num(o.hr), t = num(o.temp);
        if (Number.isFinite(rr)) s += rr <= 8 ? 3 : rr <= 11 ? 1 : rr <= 20 ? 0 : rr <= 24 ? 2 : 3;
        if (Number.isFinite(sp)) {
            if (!scale2) s += sp <= 91 ? 3 : sp <= 93 ? 2 : sp <= 95 ? 1 : 0;
            else if (!o.onO2) s += sp <= 83 ? 3 : sp <= 85 ? 2 : sp <= 87 ? 1 : 0;
            else s += sp <= 83 ? 3 : sp <= 85 ? 2 : sp <= 87 ? 1 : sp <= 92 ? 0 : sp <= 94 ? 1 : sp <= 96 ? 2 : 3;
        }
        if (o.onO2) s += 2;
        if (Number.isFinite(sbp)) s += sbp <= 90 ? 3 : sbp <= 100 ? 2 : sbp <= 110 ? 1 : sbp <= 219 ? 0 : 3;
        if (Number.isFinite(hr)) s += hr <= 40 ? 3 : hr <= 50 ? 1 : hr <= 90 ? 0 : hr <= 110 ? 1 : hr <= 130 ? 2 : 3;
        if (o.avpu && o.avpu !== 'A') s += 3;
        if (Number.isFinite(t)) s += t <= 35.0 ? 3 : t <= 36.0 ? 1 : t <= 38.0 ? 0 : t <= 39.0 ? 1 : 2;
        return s;
    };
    const pupilsText = (p) => {
        if (p === undefined || p === null || p === '') return 'PEARL';
        if (fin(p)) return `${num(p)} mm, equal and reactive`;
        return String(p);
    };
    const obsRow = (o, label, time) => {
        const arrest = isArrestObs(o);
        const bp = arrest ? '–' : (fin(o.bpSys) ? `${num(o.bpSys)}/${fin(o.bpDia) ? num(o.bpDia) : Math.round(num(o.bpSys) * 0.62)}` : '–');
        return [
            time, label,
            arrest ? '–' : (fin(o.rr) ? String(num(o.rr)) : '–'),
            arrest ? '–' : (fin(o.spO2) ? `${num(o.spO2)}%${o.onO2 ? ' (O2)' : ''}` : '–'),
            arrest ? 'No pulse' : (fin(o.hr) ? String(num(o.hr)) : '–'),
            bp,
            arrest ? 'U' : (fin(o.gcs) ? `${num(o.gcs)} (${o.avpu})` : o.avpu),
            fin(o.temp) ? num(o.temp).toFixed(1) : '–',
            fin(o.bm) ? num(o.bm).toFixed(1) : '–'
        ];
    };
    const OBS_HEAD = ['Time', 'When', 'RR', 'SpO2', 'HR', 'BP', 'GCS (ACVPU)', 'Temp °C', 'BM mmol/L'];

    // ---- what goes in --------------------------------------------------------------------------
    // The few facts every screen needs to make the same notes. The controller makes this from the
    // scenario; the patient screens receive it in the live sync (data/engine-sync.js).
    const inputFor = (s) => {
        if (!s || typeof s !== 'object') return null;
        const v = s.vitals || s.vitalsMod || {};
        const pick = {};
        ['hr', 'bpSys', 'bpDia', 'rr', 'spO2', 'temp', 'gcs', 'bm', 'pupils'].forEach(k => { if (v[k] !== undefined && v[k] !== null && v[k] !== '') pick[k] = v[k]; });
        const authored = !!(s.id && W.PATIENT_NOTES[s.id]);
        const strList = (x) => list(x).map(String).slice(0, 20).map(t => t.slice(0, 200));
        const input = {
            id: s.id ? String(s.id) : '',
            at: fin(s.notesAt) ? num(s.notesAt) : 0,
            name: s.patientName ? String(s.patientName) : '',
            age: fin(s.patientAge) ? num(s.patientAge) : null,
            sex: s.sex === 'Male' || s.sex === 'Female' ? s.sex : '',
            weight: fin(s.wetflag && s.wetflag.weight) ? num(s.wetflag.weight) : (fin(s.weight) ? num(s.weight) : null),
            v: pick,
            det: !!(s.deterioration && s.deterioration.active),
            category: s.category ? String(s.category) : '',
            acuity: s.acuity ? String(s.acuity) : '',
            pmh: strList(s.pmh), dhx: strList(s.dhx), allergies: strList(s.allergies)
        };
        if (!authored) {
            // Never the title: it names the diagnosis, and these notes can be shown on the patient's screen.
            input.profile = String(s.profile || (W.formatProfileTemplate ? W.formatProfileTemplate(s.patientProfileTemplate || '', s.patientAge, s.sex) : '')).slice(0, 1500);
        }
        return input;
    };
    // Course scenarios carry their own story; Quick Sim has none.
    const available = (s) => !!(s && typeof s === 'object' && !s.course && !s.quickSim && !s.defibSim && !s.ventSim && (s.id || s.title));

    // ---- the documents --------------------------------------------------------------------------
    const ARRIVAL_WORDS = {
        amb: 'Ambulance', hems: 'Air ambulance / HEMS', walk: 'Self-presented', gp: 'GP referral', '111': 'NHS 111 referral',
        police: 'Police', ed: 'Already in the department', transfer: 'Inter-hospital transfer', ward: 'Inpatient on a ward'
    };
    const MTS = {
        Red: 'Red (1) Immediate', Orange: 'Orange (2) Very urgent, within 10 minutes', Yellow: 'Yellow (3) Urgent, within 60 minutes',
        Green: 'Green (4) Standard, within 120 minutes', Blue: 'Blue (5) Non-urgent, within 240 minutes'
    };

    const generic = (input) => {
        // Made from the scenario's own description (My scenarios, the Builder).
        const kids = fin(input.age) && num(input.age) < 16;
        const resus = input.acuity === 'Resus';
        return {
            generated: true,
            arr: 'amb', cat: resus ? 2 : 3, loc: 'Home',
            call: ((String(input.profile || '').match(/^[^.!?]*[.!?]?/) || [''])[0].trim()).slice(0, 160) || 'Unwell',
            hx: input.profile || input.pc || '',
            mts: ['Unwell ' + (kids ? 'child' : 'adult'), resus ? 'Altered conscious level or shock' : 'Unable to complete a full assessment', resus ? 'Orange' : 'Yellow'],
            pmh: input.pmh, dhx: input.dhx, all: input.allergies,
            sh: kids ? 'Lives with family.' : 'Not recorded.'
        };
    };

    const build = (input, opts = {}) => {
        if (!input) return null;
        const n = (input.id && W.PATIENT_NOTES[input.id]) || null;
        const N = n || generic(input);
        const at = fin(input.at) && num(input.at) > 0 ? num(input.at) : (opts.now || Date.now());
        const r = rng(hashString(`${input.id}|${input.name}|${Math.round(at / MIN)}`));

        // Who
        const fullName = input.name || 'Unknown patient';
        const parts = fullName.split(/\s+/);
        const first = parts[0];
        const surname = parts.length > 1 ? parts[parts.length - 1] : '';
        const sex = input.sex;
        const age = input.age;
        const ctx = {
            p: pronouns(sex), first, fullName, surname, sex, at,
            ageAdj: ageAdj(age, N.days), ageWords: ageWords(age, N.days), person: personWord(sex, age)
        };
        const F = (t) => fill(t, ctx);
        const FL = (v) => list(v).map(F).map(x => x.trim()).filter(Boolean);
        const child = fin(age) && num(age) < 16;
        const adultNews = !child && !N.preg && !(fin(age) && num(age) < 16);

        // Date of birth: an age in days or a fractional age is exact; whole years get a seeded birthday.
        const dob = (() => {
            if (fin(N.days)) return at - num(N.days) * DAY;
            const a = num(age);
            if (!Number.isFinite(a)) return null;
            if (a < 2 && !Number.isInteger(a)) return at - Math.round(a * 365.25) * DAY;
            if (a === 0) return at - between(r, 0, 2) * DAY;
            return at - (Math.floor(a) * 365.25 + between(r, 20, 340)) * DAY;
        })();
        const nhs = nhsNumber(r);
        const mrn = `SIM${pad(between(r, 0, 9999999), 7)}`;
        const incident = String(between(r, 10000000, 99999999));

        // Observations: the starting set at the door, and the crew's earlier sets.
        const start = Object.assign({}, input.v);
        const normal = normalFor(age);
        const arrest = isArrestObs(start) || N.arrest === true;
        const det = input.det && !arrest;
        const set = (o, onO2) => { const x = Object.assign({}, o, { onO2: !!onO2 }); x.avpu = acvpu(x.gcs, N.confused); return x; };
        const earlier = (f) => det ? jitter(towards(start, normal, f), r) : jitter(start, r);
        const o2InTx = N.o2 === true;
        // Oxygen given by the crew lifts the saturations they recorded en route a little.
        const withO2 = (o) => (o2InTx && fin(o.spO2) && num(o.spO2) < 96) ? Object.assign({}, o, { spO2: Math.min(98, num(o.spO2) + between(r, 4, 7)) }) : o;
        const custom = Array.isArray(N.obs) ? N.obs : null;

        // Times (counted back from the patient arriving in the department at `at`).
        const cat = fin(N.cat) ? num(N.cat) : 2;
        const response = { 1: [6, 11], 2: [14, 32], 3: [45, 110], 4: [80, 180] }[cat] || [14, 32];
        const onSceneFor = fin(N.scene) ? num(N.scene) : between(r, 22, 38);
        const travel = fin(N.travel) ? num(N.travel) : between(r, 9, 18);
        const tArrive = at - between(r, 2, 4) * MIN;
        const tLeft = tArrive - travel * MIN;
        const tScene = tLeft - onSceneFor * MIN;
        const tCall = tScene - between(r, response[0], response[1]) * MIN;
        const tPrealert = tLeft + between(r, 1, Math.max(2, travel - 3)) * MIN;

        const crew = (N.arr === 'hems')
            ? `Air ambulance doctor and critical care paramedic (call sign HEMS ${between(r, 10, 99)})`
            : `Paramedic and emergency medical technician (call sign ${['DELTA', 'ECHO', 'FOXTROT', 'MIKE', 'ROMEO'][between(r, 0, 4)]} ${between(r, 100, 999)})`;

        const pmh = FL(n && N.pmh ? N.pmh : input.pmh);
        const dhx = FL(n && N.dhx ? N.dhx : input.dhx);
        const all = FL(n && N.all ? N.all : input.allergies);
        const allergyText = all.length ? all.join('; ') : 'No known drug allergies';
        const tx = FL(N.tx);

        const docs = [];
        const id = { name: fullName, dob: dob ? ddmmyyyy(dob) : 'Unknown', nhs, mrn, sexText: sex || 'Not recorded', age: ctx.ageWords };
        const idRows = [['Name', id.name], ['Date of birth', `${id.dob} (${id.age})`], ['Sex', id.sexText], ['NHS number', `${id.nhs} (test number)`]];
        const viaAmbulance = N.arr === 'amb' || N.arr === 'hems' || N.arr === 'transfer';

        // Observation sets for the crew record.
        let sets = [];
        if (viaAmbulance) {
            if (custom) {
                sets = custom.map((o, i) => {
                    const when = o.when || ['On scene', 'En route', 'Before arrival'][i] || 'En route';
                    const base = Object.assign({}, start, o);
                    // A blood pressure written here without its diastolic must not keep the start's.
                    if (fin(o.bpSys) && !fin(o.bpDia)) delete base.bpDia;
                    return [set(base, o.onO2), when];
                });
            } else if (arrest) {
                sets = [[set(start), 'On scene'], [set(start), 'Before arrival']];
            } else {
                const first = set(earlier(0.35));
                const second = set(withO2(earlier(0.15)), o2InTx);
                const third = set(withO2(start), o2InTx);
                sets = [[first, 'On scene'], [second, 'En route'], [third, 'Before arrival']];
            }
        }
        const setTimes = [tScene + between(r, 4, 9) * MIN, tLeft + between(r, 2, 5) * MIN, tArrive - between(r, 1, 2) * MIN];
        const lastSet = sets.length ? sets[sets.length - 1][0] : set(start);

        const signsText = (o) => {
            if ((arrest && !custom) || isArrestObs(o)) return N.arrestSigns ? F(N.arrestSigns) : 'In cardiac arrest, CPR in progress';
            const bits = [];
            if (fin(o.rr)) bits.push(`RR ${num(o.rr)}`);
            if (fin(o.spO2)) bits.push(`SpO2 ${num(o.spO2)}%${o.onO2 ? ' on oxygen' : ' on air'}`);
            if (fin(o.hr)) bits.push(`HR ${num(o.hr)}`);
            if (fin(o.bpSys)) bits.push(`BP ${num(o.bpSys)}/${fin(o.bpDia) ? num(o.bpDia) : Math.round(num(o.bpSys) * 0.62)}`);
            if (fin(o.gcs)) bits.push(`GCS ${num(o.gcs)}`);
            if (fin(o.temp)) bits.push(`temp ${num(o.temp).toFixed(1)}`);
            if (fin(o.bm) && (N.showBm || num(o.bm) < 4 || num(o.bm) > 11)) bits.push(`BM ${num(o.bm).toFixed(1)}`);
            return bits.join(', ');
        };

        const eta = Math.max(3, Math.round((tArrive - tPrealert) / MIN));
        const trauma = !!(N.mech || N.inj || input.category === 'Trauma');
        const txText = tx.length ? tx.join('; ') : 'Nil';

        // 1. Pre-alert and handover
        if (viaAmbulance) {
            const blocks = [];
            blocks.push({ type: 'kv', rows: [['Pre-alert received', hhmm(tPrealert)], ['From', crew], ['ETA', `${eta} minutes`], ['Requested', F(N.request || (input.acuity === 'Resus' ? 'Resus' : 'Majors'))]] });
            if (trauma) {
                blocks.push({ type: 'h', text: 'ATMIST' });
                blocks.push({ type: 'kv', rows: [
                    ['A  Age / sex', `${ctx.ageWords}, ${sex ? sex.toLowerCase() : 'sex not recorded'}`],
                    ['T  Time of incident', N.tInc ? F(N.tInc) : hhmm(tCall - between(r, 2, 6) * MIN)],
                    ['M  Mechanism', F(N.mech || N.call || 'Not stated')],
                    ['I  Injuries', list(N.inj).map(F).join('; ') || 'See record'],
                    ['S  Signs', signsText(lastSet)],
                    ['T  Treatment', txText]
                ] });
            } else {
                blocks.push({ type: 'h', text: 'ASHICE' });
                blocks.push({ type: 'kv', rows: [
                    ['A  Age', ctx.ageWords],
                    ['S  Sex', sex || 'Not recorded'],
                    ['H  History', F(N.pre || N.call || '')],
                    ['I  Illness', F(N.ill || N.call || '')],
                    ['C  Condition', signsText(lastSet)],
                    ['E  ETA', `${eta} minutes`]
                ] });
            }
            if (N.handover) { blocks.push({ type: 'h', text: 'Spoken handover on arrival' }); blocks.push({ type: 'p', text: F(N.handover) }); }
            docs.push({ key: 'pre', title: 'Pre-alert', blocks });
        }

        // 2. Ambulance patient care record
        if (viaAmbulance) {
            const blocks = [];
            blocks.push({ type: 'kv', rows: [
                ['Incident number', incident],
                ['Category', N.arr === 'transfer' ? 'Inter-facility transfer' : `Category ${cat}`],
                ['Call received', hhmm(tCall)], ['At scene', hhmm(tScene)], ['Left scene', hhmm(tLeft)], ['At hospital', hhmm(tArrive)],
                ['Crew', crew], ['Location', F(N.loc || 'Home address')]
            ] });
            blocks.push({ type: 'kv', rows: idRows });
            if (N.call) { blocks.push({ type: 'h', text: 'Reason for call' }); blocks.push({ type: 'p', text: F(N.call) }); }
            blocks.push({ type: 'h', text: 'Presenting complaint and history' });
            blocks.push({ type: 'p', text: F(N.hx || '') });
            if (N.ex) { blocks.push({ type: 'h', text: 'Clinical findings' }); blocks.push({ type: 'p', text: F(N.ex) }); }
            blocks.push({ type: 'kv', rows: [
                ['Past medical history', pmh.join('; ') || 'Nil known'],
                ['Medicines', dhx.join('; ') || 'Nil regular'],
                ['Allergies', allergyText],
                ['Social', F(N.sh || 'Not recorded')]
            ] });
            blocks.push({ type: 'h', text: 'Observations' });
            blocks.push({ type: 'table', head: OBS_HEAD, rows: sets.map(([o, when], i) => obsRow(o, when, hhmm(setTimes[Math.min(i, setTimes.length - 1)]))) });
            if (sets.length) {
                const pupils = N.pupils ? F(N.pupils) : pupilsText(start.pupils);
                const ecg = N.ecg ? F(N.ecg) : null;
                const extra = [['Pupils', pupils]];
                if (ecg) extra.push(['ECG (crew)', ecg]);
                if (N.pain !== undefined && N.pain !== null) extra.push(['Pain score', `${N.pain}/10`]);
                if (adultNews && !arrest) extra.push(['NEWS2 at handover', String(news2(lastSet, N.news2scale2))]);
                blocks.push({ type: 'kv', rows: extra });
            }
            blocks.push({ type: 'h', text: 'Treatment' });
            if (tx.length) {
                const step = Math.max(2, Math.floor((tArrive - tScene) / MIN / (tx.length + 1)));
                blocks.push({ type: 'table', head: ['Time', 'Treatment'], rows: tx.map((t, i) => [hhmm(tScene + (i + 1) * step * MIN), t]) });
            } else blocks.push({ type: 'p', text: 'Nil.' });
            if (o2InTx && !N.o2Stays) blocks.push({ type: 'note', text: "The crew's oxygen went back with their cylinder at handover." });
            blocks.push({ type: 'kv', rows: [['Conveyed', F(N.conv || (input.acuity === 'Resus' ? 'Blue lights to the emergency department, pre-alerted' : 'To the emergency department'))], ['Handed over to', 'ED team, ' + hhmm(at)]] });
            docs.push({ key: 'amb', title: N.arr === 'hems' ? 'Air ambulance record' : N.arr === 'transfer' ? 'Transfer record' : 'Ambulance record', blocks });
        }

        // 2b. Police, GP or 111 note
        if (N.police) docs.push({ key: 'police', title: 'Police handover', blocks: [
            { type: 'kv', rows: [['Time', hhmm(at - between(r, 5, 15) * MIN)], ['Officer', `PC ${between(r, 1000, 9999)}`]] },
            { type: 'p', text: F(N.police) }
        ] });
        if (N.gp) docs.push({ key: 'gp', title: N.arr === '111' ? 'NHS 111 referral' : 'GP letter', blocks: [
            { type: 'kv', rows: [['Date', ddmmyyyy(at)], ['From', N.arr === '111' ? 'NHS 111 clinical assessment service' : 'Riverside Medical Practice (fictional)'], ['To', 'Emergency department']] },
            { type: 'kv', rows: idRows },
            { type: 'p', text: F(N.gp) }
        ] });

        // 3w. WARD PATIENT (arr 'ward'): the nurse's SBAR call, the ward obs chart with NEWS2, the drug
        // chart, the admission clerking, any operation note and the ward notes, instead of the
        // ambulance and triage papers.
        const ward = N.arr === 'ward';
        if (ward) {
            const wardName = F(N.wardName || 'Ward 12');
            if (N.sbar) {
                const sb = N.sbar;
                docs.push({ key: 'sbar', title: 'Call from the ward (SBAR)', blocks: [
                    { type: 'kv', rows: [['Time of call', hhmm(at - between(r, 4, 9) * MIN)], ['From', `Staff nurse, ${wardName}`], ['Bed', `Bay ${between(r, 1, 6)}, bed ${between(r, 1, 6)}`]] },
                    { type: 'kv', rows: [['S  Situation', F(sb.s || '')], ['B  Background', F(sb.b || '')], ['A  Assessment', F(sb.a || '')], ['R  Request', F(sb.r || '')]] }
                ] });
            }
            // Obs chart: hours before now. Authored sets (N.obsTrend: [{ago: hours, ...obs}]) or made from
            // the start obs, moving back towards normal the further back they go.
            {
                const HOUR = 60 * MIN;
                const trend = Array.isArray(N.obsTrend) && N.obsTrend.length
                    ? N.obsTrend.map(o => [set(Object.assign({}, start, o, (fin(o.bpSys) && !fin(o.bpDia)) ? { bpDia: undefined } : {}), o.onO2), num(o.ago)])
                    : [[set(jitter(towards(start, normal, 0.8), r)), 12], [set(jitter(towards(start, normal, 0.55), r)), 8], [set(jitter(towards(start, normal, 0.3), r)), 4]];
                // N.onO2: the patient is on ward oxygen now (NEWS2 scores it).
                trend.push([set(start, N.onO2), 0]);
                const rows = trend.map(([o, ago]) => obsRow(o, ago ? `${ago} h ago` : 'Now', hhmm(at - ago * HOUR)));
                const blocks = [{ type: 'table', head: OBS_HEAD, rows }];
                if (adultNews && !arrest) blocks.push({ type: 'kv', rows: [['NEWS2', trend.map(([o, ago]) => `${news2(o, N.news2scale2)} (${ago ? `${ago} h ago` : 'now'})`).join(' \u2192 ')]] });
                if (N.fluidBal) blocks.push({ type: 'kv', rows: [['Fluid balance', F(N.fluidBal)]] });
                if (N.obsNote) blocks.push({ type: 'p', text: F(N.obsNote) });
                docs.push({ key: 'obs', title: 'Ward obs chart', blocks });
            }
            if (N.drugs) {
                const D = N.drugs, blocks = [];
                const tab = (title, head, rowsIn) => { const rws = list(rowsIn).map(x => (Array.isArray(x) ? x : [x]).map(F)); if (rws.length) { blocks.push({ type: 'h', text: title }); blocks.push({ type: 'table', head, rows: rws }); } };
                tab('Regular', ['Medicine', 'Dose and route', 'Times', 'Last given'], D.reg);
                tab('As required (PRN)', ['Medicine', 'Dose and route', 'Maximum', 'Last given'], D.prn);
                tab('Once only', ['Medicine', 'Dose and route', 'Given'], D.once);
                tab('Infusions and fluids', ['Infusion', 'Rate', 'Started'], D.fluids);
                if (D.note) blocks.push({ type: 'p', text: F(D.note) });
                blocks.push({ type: 'kv', rows: [['Allergies', allergyText]] });
                docs.push({ key: 'drugs', title: 'Drug chart', blocks });
            }
            if (N.clerk) {
                const C = N.clerk;
                const blocks = [{ type: 'kv', rows: [['Admitted', `${ddmmyyyy(at - (fin(N.admitDays) ? num(N.admitDays) : 1) * DAY)}${fin(N.admitDays) ? ` (day ${num(N.admitDays)})` : ''}`], ['Admitting team', F(C.team || 'Acute medicine')], ['Clerked by', F(C.by || 'FY2 doctor')]] }];
                [['Presenting complaint', C.pc], ['History', C.hpc], ['Examination', C.exam], ['Impression', C.imp]].forEach(([h, t]) => { if (t) { blocks.push({ type: 'h', text: h }); blocks.push({ type: 'p', text: F(t) }); } });
                if (C.plan) { blocks.push({ type: 'h', text: 'Plan' }); blocks.push({ type: 'list', items: list(C.plan).map(F) }); }
                if (C.esc) blocks.push({ type: 'kv', rows: [['Escalation status', F(C.esc)]] });
                docs.push({ key: 'clerk', title: 'Admission clerking', blocks });
            }
            if (N.op) {
                const O = N.op;
                const blocks = [{ type: 'kv', rows: [
                    ['Date', `${ddmmyyyy(at - (fin(O.day) ? num(O.day) : 1) * DAY)}${fin(O.day) ? ` (post-op day ${num(O.day)})` : ''}`],
                    ['Procedure', F(O.proc || '')], ['Surgeon', F(O.surgeon || 'Consultant surgeon')], ['Anaesthetic', F(O.anaes || 'General anaesthetic')],
                    ['Blood loss', F(O.ebl || 'Not recorded')]] }];
                if (O.findings) { blocks.push({ type: 'h', text: 'Findings and procedure' }); blocks.push({ type: 'p', text: F(O.findings) }); }
                if (O.post) { blocks.push({ type: 'h', text: 'Post-operative instructions' }); blocks.push({ type: 'list', items: list(O.post).map(F) }); }
                docs.push({ key: 'op', title: 'Operation note', blocks });
            }
            const wn = list(N.wardNotes);
            if (wn.length) docs.push({ key: 'progress', title: 'Ward notes', blocks: [
                { type: 'table', head: ['When', 'Who', 'Entry'], rows: wn.map(x => Array.isArray(x) ? [F(x[0]), F(x[1]), F(x[2])] : ['', '', F(x)]) }
            ] });
        }

        // 3. ED triage note (not for a ward patient)
        if (!ward) {
            const blocks = [];
            const mts = list(N.mts);
            const colour = mts[2] || (input.acuity === 'Resus' ? 'Orange' : 'Yellow');
            const tTri = (N.arr === 'ed' && fin(N.edMins)) ? at - num(N.edMins) * MIN : at;
            blocks.push({ type: 'kv', rows: [
                ['Arrived', `${hhmm(tTri)}, ${ARRIVAL_WORDS[N.arr] || 'Ambulance'}`],
                ['Presenting complaint', F(N.pc || input.pc || (N.call || '').split('.')[0])],
                ['Manchester Triage', mts[0] ? `${F(mts[0])}: ${F(mts[1] || '')}` : 'Not recorded'],
                ['Category', MTS[colour] || colour],
                ['Pain score', (N.pain !== undefined && N.pain !== null) ? `${N.pain}/10` : 'Not recorded'],
                ['Allergies', allergyText]
            ] });
            const tri = N.triageObs ? set(Object.assign({}, start, N.triageObs)) : set(start);
            const rows = [obsRow(tri, 'Triage', hhmm(tTri))];
            blocks.push({ type: 'table', head: OBS_HEAD, rows });
            const scoreRows = [];
            if (adultNews && !arrest) scoreRows.push(['NEWS2', String(news2(tri, N.news2scale2))]);
            else if (child) scoreRows.push(['Early warning', 'Charted on the paediatric observation (PEWS) chart']);
            else if (N.preg) scoreRows.push(['Early warning', `Charted on the maternity early warning chart (MEOWS), ${N.preg} weeks pregnant`]);
            if (fin(input.weight) && child) scoreRows.push(['Weight', `${num(input.weight)} kg`]);
            if (scoreRows.length) blocks.push({ type: 'kv', rows: scoreRows });
            blocks.push({ type: 'h', text: 'Triage note' });
            blocks.push({ type: 'p', text: F(N.tri || (viaAmbulance ? `Pre-alerted by ambulance. ${input.acuity === 'Resus' ? 'Taken straight to Resus' : 'Taken to Majors'}; crew handover received.` : 'Booked in at reception and triaged.')) });
            if (N.ed) { blocks.push({ type: 'h', text: 'ED notes so far' }); blocks.push({ type: 'p', text: F(N.ed) }); }
            docs.push({ key: 'tri', title: 'ED triage', blocks });
        }

        // 4. Hospital EPR summary
        {
            const blocks = [];
            blocks.push({ type: 'kv', rows: idRows.concat([['Hospital number', mrn], ['GP', 'Riverside Medical Practice (fictional)'], ['Next of kin', F(N.kin || (child ? 'Parent' : 'Not recorded'))]]) });
            const alerts = [];
            if (all.length && !/^(nkda|no known|nil|none)/i.test(all[0])) alerts.push(`ALLERGY: ${allergyText}`);
            list(N.flags).map(F).forEach(f => alerts.push(f));
            if (alerts.length) blocks.push({ type: 'alerts', items: alerts });
            blocks.push({ type: 'h', text: 'Problem list' });
            blocks.push({ type: 'list', items: pmh.length ? pmh : ['Nil recorded'] });
            blocks.push({ type: 'h', text: 'Current medicines (GP record)' });
            blocks.push({ type: 'list', items: dhx.length ? dhx : ['Nil regular'] });
            blocks.push({ type: 'kv', rows: [['Allergies and reactions', allergyText]] });
            blocks.push({ type: 'h', text: 'Social history' });
            blocks.push({ type: 'p', text: F(N.sh || 'Not recorded.') });
            if (N.acp) { blocks.push({ type: 'h', text: 'Advance care planning' }); blocks.push({ type: 'p', text: F(N.acp) }); }
            const prev = list(N.prev);
            if (prev.length) {
                blocks.push({ type: 'h', text: 'Earlier contacts' });
                blocks.push({ type: 'table', head: ['When', 'Where', 'Summary'], rows: prev.map(p => Array.isArray(p) ? [F(p[0]), F(p[1]), F(p[2])] : ['', '', F(p)]) });
            }
            if (N.res) { blocks.push({ type: 'h', text: 'Most recent results' }); blocks.push({ type: 'p', text: F(N.res) }); }
            docs.push({ key: 'epr', title: 'EPR summary', blocks });
        }

        return {
            id: input.id, generated: !n,
            patient: id,
            arrival: ARRIVAL_WORDS[N.arr] || 'Ambulance',
            docs
        };
    };

    // Everything as plain text: read aloud, copy, or the tests.
    const asText = (notes) => {
        if (!notes) return '';
        const out = [];
        notes.docs.forEach(d => {
            out.push(`== ${d.title} ==`);
            d.blocks.forEach(b => {
                if (b.type === 'h') out.push(`-- ${b.text}`);
                else if (b.type === 'p' || b.type === 'note') out.push(b.text);
                else if (b.type === 'kv') b.rows.forEach(([k, v]) => out.push(`${k}: ${v}`));
                else if (b.type === 'list' || b.type === 'alerts') b.items.forEach(i => out.push(`- ${i}`));
                else if (b.type === 'table') { out.push(b.head.join(' | ')); b.rows.forEach(row => out.push(row.join(' | '))); }
            });
        });
        return out.join('\n');
    };

    // The same words-with-the-patient-filled-in for any text (the Sim details).
    const fillText = (text, s) => {
        const sc = s || {};
        const name = String(sc.patientName || sc.name || 'the patient');
        const parts = name.split(/\s+/);
        const N = (sc.id && W.PATIENT_NOTES[sc.id]) || {};
        const sex = sc.sex === 'Male' || sc.sex === 'Female' ? sc.sex : '';
        const age = fin(sc.patientAge) ? num(sc.patientAge) : (fin(sc.age) ? num(sc.age) : null);
        return fill(text, { p: pronouns(sex), first: parts[0], fullName: name, surname: parts.length > 1 ? parts[parts.length - 1] : '', sex,
            at: fin(sc.notesAt) ? num(sc.notesAt) : Date.now(), ageAdj: ageAdj(age, N.days), ageWords: ageWords(age, N.days), person: personWord(sex, age) });
    };

    W.PatientNotes = { build, fillText, inputFor, available, asText, news2, nhsNumber: (seed) => nhsNumber(rng(seed)) };
})();
