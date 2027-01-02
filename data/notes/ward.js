// Patient notes and sim details for the WARD scenarios (WD001-WD012). A ward patient's papers are
// the ward's own (data/notes.js, arr 'ward'): the nurse's SBAR call, the ward obs chart with NEWS2,
// the drug chart, the admission clerking, any operation note and the ward notes, then the EPR
// summary. Braces as described in data/notes/medical-a.js: {name} {Name} {he} {He} {his} {age}
// {{female|male}} and {t-N} (the clock time N minutes before the team is called). obsTrend: earlier
// sets, `ago` in hours; the "now" set is the scenario's start obs. Everything here is invented.
window.addSimDetails({
  WD001: {
    arr: 'ward', wardName: 'Ward 21 (colorectal surgery)', admitDays: 1, onO2: false,
    sbar: {
      s: 'Calling about {name}, day 1 after a laparoscopic right hemicolectomy. Heart rate 128, BP 86/52, NEWS2 9. Urine 10 mL an hour for the last 2 hours.',
      b: 'Elective surgery yesterday for a caecal cancer. Hypertension on amlodipine. Enoxaparin due at 18:00.',
      a: 'Pale, clammy, abdomen more swollen and tender than this morning. I think {he} is bleeding.',
      r: 'Please come now. I have put out a call to outreach as well.'
    },
    obsTrend: [
      { ago: 8, rr: 16, spO2: 97, hr: 84, bpSys: 132, bpDia: 76, temp: 36.6, gcs: 15 },
      { ago: 4, rr: 21, spO2: 95, hr: 104, bpSys: 108, bpDia: 66, temp: 36.4, gcs: 15 },
      { ago: 2, rr: 22, spO2: 96, hr: 112, bpSys: 102, bpDia: 62, temp: 36.3, gcs: 15 }
    ],
    fluidBal: 'In 1,450 mL (IV Hartmann\'s 83 mL/h, sips). Out: urine 30 mL over the last 3 hours; abdominal drain not placed.',
    obsNote: 'Escalated at NEWS2 5 (4 hours ago): F1 doctor reviewed, gave 500 mL Hartmann\'s; heart rate briefly settled.',
    drugs: {
      reg: [['Paracetamol', '1 g IV', '06, 12, 18, 24', '12:00'], ['Enoxaparin', '40 mg subcutaneous', '18:00', 'Due tonight (first dose)'], ['Amlodipine', '5 mg oral', '08:00', 'Held this morning (BP)'], ['Omeprazole', '20 mg oral', '08:00', '08:00']],
      prn: [['Oxycodone', '5 mg oral', '4-hourly, max 30 mg/day', '{t-150}'], ['Ondansetron', '4 mg IV', '8-hourly', '07:40']],
      once: [['Hartmann\'s', '500 mL IV over 15 minutes', '{t-230} (F1 review)']],
      fluids: [['Hartmann\'s 1,000 mL', '83 mL/h', '06:00']],
      note: 'Enhanced recovery pathway. Epidural not used (laparoscopic).'
    },
    op: {
      day: 1, proc: 'Laparoscopic right hemicolectomy, stapled side-to-side ileocolic anastomosis',
      surgeon: 'Consultant colorectal surgeon', anaes: 'General anaesthetic, rectus sheath catheters',
      ebl: '150 mL',
      findings: 'Caecal tumour, no liver lesions seen. Ileocolic pedicle divided with clips and an energy device. Haemostasis checked at the end. No drain.',
      post: ['Enhanced recovery: free fluids tonight, light diet tomorrow', 'Enoxaparin 40 mg from 18:00 on day 1', 'Bloods day 1 morning', 'Call the colorectal registrar with any concerns']
    },
    wardNotes: [
      ['Day 1, 08:40', 'Surgical ward round (SpR)', 'Comfortable. Obs stable. Hb 118 (pre-op 128). Plan: mobilise, free fluids, bloods tomorrow, home day 3 if well.'],
      ['{t-230}', 'F1 doctor', 'Called for HR 104, NEWS2 5. Abdomen soft, mildly tender. 500 mL Hartmann\'s given. For repeat obs in 1 hour and FBC.'],
      ['{t-120}', 'Staff nurse', 'FBC not yet sent (no phlebotomy slot). HR 112. F1 doctor bleeped, in theatre recovery with another patient.']
    ],
    pmh: ['Caecal adenocarcinoma (surgery yesterday)', 'Hypertension'], dhx: ['Amlodipine 5 mg once daily'], all: ['No known drug allergies'],
    sh: 'Lives with partner. Retired bus driver. Independent. Ex-smoker.',
    acp: 'Full escalation. For CPR.',
    res: 'Day 1 morning: Hb 118 g/L, platelets 210, INR 1.1, creatinine 82, K 4.2. Group and save from pre-op clinic expired (over 72 hours old).',
    story: 'The evening after an uncomplicated laparoscopic right hemicolectomy, {name} is bleeding from the operative bed (a branch of the ileocolic stump). The early warning was there (NEWS2 5 four hours ago) but the follow-up slipped. Now in haemorrhagic shock. The team needs help early, two good cannulae, a fresh group and save and crossmatch, blood (major haemorrhage protocol if still shocked), the colorectal registrar and consultant, and a plan to go back to theatre or to interventional radiology. The enoxaparin must be held. An old group and save is a trap.',
    says: ['"I feel awful. Really thirsty and dizzy."', 'Tummy hurts more than this morning, "like a tight balloon".', 'Has not passed much urine.', 'Felt fine at lunchtime and had a cup of tea.'],
    exam: ['Pale, cold hands, capillary refill 4 seconds.', 'Abdomen distended, tender all over the right side; port sites clean and dry.', 'Catheter bag: 10 mL of dark urine.', 'Chest clear.'],
    timeline: ['0 to 3 min: ABCDE, call for help, cannulae, bloods incl. crossmatch, fluid bolus.', 'A first bolus gives a brief improvement; let it drift back down after 2 minutes.', 'If no blood by about 8 minutes, press Worse (BP 68, confused).', 'With blood running and the surgeon on the way to take {him} to theatre, press Better.'],
    fix: {}
  },
  WD002: {
    arr: 'ward', wardName: 'Ward 7 (trauma and orthopaedics)', admitDays: 4, onO2: false,
    sbar: {
      s: '{Name}, day 3 after a hip hemiarthroplasty. Heart rate 150 and irregular, BP 104/68. Says {he} feels faint and the heart is racing.',
      b: 'Fractured neck of femur after a fall at home. Normally in sinus rhythm. Potassium 3.1 this morning, not replaced yet.',
      a: 'NEWS2 7. Looks unwell but talking. Not in pain at rest.',
      r: 'Please review and do an ECG. Should I stop the physio?'
    },
    obsTrend: [
      { ago: 12, rr: 16, spO2: 96, hr: 78, bpSys: 136, bpDia: 72, temp: 36.9, gcs: 15 },
      { ago: 6, rr: 18, spO2: 96, hr: 88, bpSys: 128, bpDia: 70, temp: 37.0, gcs: 15 },
      { ago: 1, rr: 18, spO2: 96, hr: 96, bpSys: 124, bpDia: 70, temp: 37.1, gcs: 15 }
    ],
    fluidBal: 'Drinking poorly (about 600 mL yesterday). IV fluids stopped day 1. Urine about 700 mL yesterday.',
    drugs: {
      reg: [['Paracetamol', '1 g oral', '06, 12, 18, 24', '12:00'], ['Enoxaparin', '40 mg subcutaneous', '18:00', 'Yesterday 18:00'], ['Bisoprolol', '2.5 mg oral', '08:00', 'Not given: "patient asleep"'], ['Furosemide', '40 mg oral', '08:00', '08:00'], ['Colecalciferol', '800 units oral', '08:00', '08:00']],
      prn: [['Morphine sulfate solution', '2.5 to 5 mg oral', '2-hourly, max 30 mg/day', '{t-90}'], ['Laxido', '1 sachet oral', 'Twice daily', 'Not given']],
      once: [['Potassium chloride effervescent tablets', '2 tablets oral', 'Prescribed 10:00, not yet given']],
      note: 'Potassium chloride prescribed after this morning\'s bloods; the patient refused the tablets ("too big").'
    },
    op: {
      day: 3, proc: 'Cemented left hip hemiarthroplasty for a displaced intracapsular fractured neck of femur',
      surgeon: 'Orthopaedic registrar (consultant present)', anaes: 'Spinal anaesthetic with sedation',
      ebl: '350 mL',
      findings: 'Displaced intracapsular fracture. Cemented stem. No intraoperative events.',
      post: ['Full weight bearing', 'Enoxaparin 40 mg daily for 28 days', 'Bloods day 1 and day 3', 'Orthogeriatric review']
    },
    clerk: {
      team: 'Trauma and orthopaedics (orthogeriatrics shared care)', by: 'Orthopaedic SHO',
      pc: 'Fall at home, left hip pain, unable to weight bear.',
      hpc: 'Tripped on a rug. No loss of consciousness, no palpitations or chest pain before the fall.',
      exam: 'Left leg shortened and externally rotated. Heart sounds normal, regular pulse. Chest clear.',
      imp: 'Displaced left intracapsular neck of femur fracture.',
      plan: ['Fascia iliaca block in ED', 'Theatre next list', 'Group and save, bloods, ECG (sinus rhythm 76)'],
      esc: 'Full escalation'
    },
    wardNotes: [
      ['Day 3, 09:15', 'Orthogeriatric review', 'Day 3. Eating little. K 3.1, Mg not checked. Plan: oral potassium, check magnesium, encourage fluids, review furosemide.'],
      ['{t-30}', 'Physiotherapist', 'Stood with frame, became pale and dizzy after 3 steps; back to bed. Pulse fast and irregular. Nurse informed.']
    ],
    pmh: ['Left fractured neck of femur (hemiarthroplasty day 3)', 'Hypertension', 'Heart failure with preserved ejection fraction', 'Osteoporosis'],
    dhx: ['Bisoprolol 2.5 mg once daily', 'Furosemide 40 mg once daily', 'Ramipril 2.5 mg once daily (held since admission)', 'Alendronic acid 70 mg weekly'],
    all: ['No known drug allergies'],
    sh: 'Lives alone in a bungalow, once-daily carers. Walks with a stick. Daughter nearby.',
    acp: 'Full escalation, for CPR (discussed with the patient on admission).',
    res: 'Day 3: K 3.1, Na 136, creatinine 98 (baseline 84), Hb 101, Mg not yet resulted. CRP 64.',
    story: '{Name} has new atrial fibrillation with a fast rate on day 3 after hip surgery. The triggers are common and fixable: low potassium (tablets refused), low magnesium (never checked), poor fluid intake on a diuretic, a missed beta-blocker, pain and getting up for the first time. Not shocked at the start. The team should use the RCUK tachycardia algorithm (adverse features: shock, syncope, myocardial ischaemia, heart failure), replace potassium and magnesium, give fluid carefully (heart failure), restart rate control, and think about anticoagulation. If adverse features appear, synchronised cardioversion under sedation.',
    says: ['"My heart is going like the clappers."', 'Felt faint when standing; better lying down.', 'No chest pain at the moment.', '"I didn\'t want those big tablets, I can\'t swallow them."'],
    exam: ['Irregularly irregular pulse 150, BP 104/68.', 'Chest: fine crackles at the bases only.', 'JVP not raised; mild ankle swelling.', 'Hip wound clean and dry. Calves soft.'],
    timeline: ['0 to 5 min: ABCDE, ECG, look for adverse features, blood gas (K 3.0).', 'If ignored for 8 minutes, press Worse: BP 82, confused, chest tightness (shock now).', 'Magnesium plus potassium and rate control: press Better (rate about 95).'],
    fix: {}
  },
  WD003: {
    arr: 'ward', wardName: 'Ward 22 (general surgery)', admitDays: 1, onO2: false,
    sbar: {
      s: 'Calling about {name}, day 1 after an open inguinal hernia repair. Can\'t wake {him} properly. Breathing 6 times a minute, saturations 86% on air.',
      b: 'Morphine PCA since theatre. Kidney disease, creatinine about 200. Had oxycodone at teatime for breakthrough pain.',
      a: 'Pupils tiny. Responds to a loud voice then drifts off. NEWS2 9.',
      r: 'Please come now. Do I give naloxone?'
    },
    obsTrend: [
      { ago: 8, rr: 14, spO2: 95, hr: 76, bpSys: 138, bpDia: 74, temp: 36.8, gcs: 15 },
      { ago: 4, rr: 12, spO2: 94, hr: 70, bpSys: 128, bpDia: 70, temp: 36.6, gcs: 14 },
      { ago: 2, rr: 10, spO2: 92, hr: 66, bpSys: 120, bpDia: 66, temp: 36.5, gcs: 13 }
    ],
    obsNote: 'Sedation score 2 two hours ago ("drowsy, easy to rouse"), not escalated. PCA used 24 times in the last 6 hours (2 good presses an hour on average, lockout 5 minutes).',
    fluidBal: 'Urine 90 mL in the last 6 hours.',
    drugs: {
      reg: [['Paracetamol', '1 g oral', '06, 12, 18, 24', '18:00'], ['Amlodipine', '10 mg oral', '08:00', '08:00'], ['Alfacalcidol', '0.25 micrograms oral', '08:00', '08:00'], ['Dalteparin', '2,500 units subcutaneous', '18:00', '18:00']],
      prn: [['Oxycodone', '10 mg oral', '4-hourly', '{t-180}'], ['Naloxone', '100 to 200 micrograms IV, then 100 micrograms at 1 minute intervals if no response', 'As needed', 'Not given'], ['Cyclizine', '50 mg IV', '8-hourly', '{t-200}']],
      fluids: [['Morphine PCA 1 mg/mL', '1 mg bolus, 5-minute lockout, no background', 'Theatre recovery, day 0']],
      note: 'Pain team: "Not reviewed (weekend)". Oxycodone written by the on-call doctor for "breakthrough pain despite PCA".'
    },
    op: {
      day: 1, proc: 'Open left inguinal hernia repair (mesh)', surgeon: 'Surgical registrar', anaes: 'General anaesthetic with ilioinguinal block', ebl: 'Minimal',
      findings: 'Large indirect hernia, contents reduced. Mesh repair.',
      post: ['Day case originally; kept in for pain control', 'PCA overnight, step down to oral analgesia day 1']
    },
    wardNotes: [
      ['Day 1, 09:00', 'Surgical ward round (FY2)', 'Pain 7/10 on movement. Continue PCA today; oxycodone for breakthrough. eGFR 26.'],
      ['{t-180}', 'On-call FY1', 'Asked to prescribe extra analgesia. Oxycodone 10 mg PRN written.']
    ],
    pmh: ['Chronic kidney disease stage 4 (diabetic nephropathy)', 'Type 2 diabetes (diet controlled now)', 'Hypertension', 'Left inguinal hernia repair (day 1)'],
    dhx: ['Amlodipine 10 mg once daily', 'Alfacalcidol 0.25 micrograms once daily', 'Sodium bicarbonate 500 mg twice daily'],
    all: ['No known drug allergies'],
    sh: 'Lives with spouse, independent. No alcohol.',
    acp: 'Full escalation.',
    res: 'Day 1: creatinine 214 (baseline about 200), eGFR 26, K 5.1, Hb 124.',
    story: 'Opioid toxicity on day 1: a morphine PCA in someone with stage 4 kidney disease (morphine-6-glucuronide builds up), plus 10 mg of oral oxycodone on top. Slow breathing, pinpoint pupils, drowsy, type 2 respiratory failure. The team should open and support the airway, give oxygen, stop the PCA and other opioids, give naloxone in small titrated doses until breathing is adequate (not until fully awake, which brings back the pain and agitation), plan for re-sedation (naloxone is shorter acting), and get the pain team to change to a safer plan.',
    says: ['Mumbles: "Leave me... just tired."', 'When woken: "It doesn\'t hurt now."', 'After a big dose of naloxone: "Ow! My groin! Get off me!" (agitated, pulls at the line).', 'After a small dose: sleepy but answers, breathing better.'],
    exam: ['Pupils 1 mm, both sides.', 'Snoring, partly obstructed until the jaw is lifted.', 'Chest clear, shallow breaths.', 'PCA handset in {his} hand.'],
    timeline: ['0 to 3 min: airway manoeuvres, oxygen, bag if RR under 8, stop PCA.', 'Naloxone in small doses: press Better a step each dose.', 'If nothing done by 5 minutes, press Worse (RR 4, SpO2 78%).', 'About 20 minutes after naloxone, if no repeat plan, let the breathing slow again.'],
    fix: {}
  },
  WD004: {
    arr: 'ward', wardName: 'Ward 21 (general surgery)', admitDays: 7, onO2: false,
    sbar: {
      s: '{Name}, day 6 after an emergency laparotomy. Suddenly breathless with chest pain after walking back from the toilet. Saturations 88% on air. Heart rate 124, BP 96/64.',
      b: 'Small bowel resection for a strangulated hernia. Two doses of enoxaparin missed while nil by mouth for a return to theatre on day 4.',
      a: 'NEWS2 10. Frightened. I am worried it is a clot.',
      r: 'Please come immediately.'
    },
    obsTrend: [
      { ago: 12, rr: 16, spO2: 96, hr: 84, bpSys: 128, bpDia: 76, temp: 37.2, gcs: 15 },
      { ago: 6, rr: 18, spO2: 95, hr: 92, bpSys: 124, bpDia: 74, temp: 37.4, gcs: 15 },
      { ago: 1, rr: 18, spO2: 95, hr: 94, bpSys: 122, bpDia: 72, temp: 37.3, gcs: 15 }
    ],
    obsNote: 'Saturations 88% on air. Oxygen and a non-rebreathe mask are at the bedside.',
    drugs: {
      reg: [['Enoxaparin', '40 mg subcutaneous', '18:00', 'Day 3 18:00 (day 4 and 5 doses omitted: "NBM / theatre")'], ['Paracetamol', '1 g oral', '06, 12, 18, 24', '12:00'], ['Lansoprazole', '30 mg oral', '08:00', '08:00']],
      prn: [['Oxycodone', '5 mg oral', '4-hourly', 'Yesterday'], ['Ondansetron', '4 mg IV', '8-hourly', 'Day 4']],
      note: 'Anti-embolism stockings not fitted. Omitted doses not reviewed by a prescriber.'
    },
    op: {
      day: 6, proc: 'Emergency laparotomy, small bowel resection and primary anastomosis (strangulated incisional hernia); relook laparotomy on day 4 (washout, anastomosis intact)', surgeon: 'Consultant general surgeon', anaes: 'General anaesthetic', ebl: '400 mL',
      findings: '30 cm of non-viable small bowel resected. Stapled anastomosis. Day 4 relook: anastomosis intact, no leak.',
      post: ['Enoxaparin 40 mg daily from the evening of surgery', 'Mobilise from day 1', 'Diet as tolerated after relook']
    },
    wardNotes: [
      ['Day 6, 08:50', 'Surgical ward round (consultant)', 'Recovering. Eating and drinking. Mobilising to the toilet. Plan: home in 2 to 3 days.'],
      ['{t-25}', 'Staff nurse', 'Called by patient: chest pain and breathless after walking to the toilet. Sats 88% on air. Oxygen to the bedside. Doctor bleeped.']
    ],
    pmh: ['Emergency laparotomy, small bowel resection (day 6)', 'Obesity (BMI 36)', 'Varicose veins'],
    dhx: ['{{Combined oral contraceptive pill (stopped on admission)|None regular}}'],
    all: ['No known drug allergies'],
    sh: 'Lives with partner and 2 teenage children. Office worker. Non-smoker.',
    acp: 'Full escalation.',
    res: 'Day 5: Hb 112, platelets 340, creatinine 70, INR 1.1. No group and save in the last 72 hours.',
    story: 'A pulmonary embolism on day 6 after major abdominal surgery, after missed thromboprophylaxis. Right heart strain with a soft BP: intermediate-high risk, at risk of becoming high risk (shocked). The team should give oxygen, get bloods and an ECG, use bedside echo or POCUS, start anticoagulation (unfractionated heparin is easier to stop and reverse after recent surgery), arrange CTPA when safe, and involve seniors. If {he} becomes shocked, thrombolysis is a hard call after recent major surgery: the senior team should weigh the bleeding risk, consider reduced-dose thrombolysis or catheter-directed treatment, and discuss with the surgeon.',
    says: ['"I can\'t get my breath. It hurts when I breathe in."', 'The pain is on the right side of the chest.', 'Left calf has ached for a couple of days.', '"Am I going to die?"'],
    exam: ['Tachypnoeic, using accessory muscles. Chest clear.', 'Raised JVP. Loud second heart sound.', 'Left calf swollen and tender.', 'Laparotomy wound clean, abdomen soft.'],
    timeline: ['0 to 5 min: oxygen, ABCDE, ECG, POCUS, bloods.', 'If no anticoagulation or senior call by 8 minutes, press Worse (BP 78, high-risk PE).', 'Heparin started and a plan made: press Better (HR about 100, SpO2 95% on oxygen).'],
    fix: {}
  },
  WD005: {
    arr: 'ward', wardName: 'Ward 21 (colorectal surgery)', admitDays: 5, onO2: false,
    sbar: {
      s: '{Name}, day 4 after an anterior resection. New temperature 38.7, heart rate 122, BP 92/50. Abdominal pain much worse. A bit muddled.',
      b: 'Rectal cancer, defunctioning ileostomy not formed. Was eating yesterday.',
      a: 'NEWS2 12. Abdomen very tender and hard. Sepsis screen positive.',
      r: 'Please review now. Shall I take blood cultures?'
    },
    obsTrend: [
      { ago: 16, rr: 18, spO2: 96, hr: 92, bpSys: 128, bpDia: 72, temp: 37.6, gcs: 15 },
      { ago: 8, rr: 21, spO2: 95, hr: 104, bpSys: 116, bpDia: 64, temp: 38.2, gcs: 15 },
      { ago: 4, rr: 22, spO2: 95, hr: 112, bpSys: 104, bpDia: 58, temp: 38.2, gcs: 15 }
    ],
    fluidBal: 'Urine 45 mL in the last 4 hours. Not tolerating diet since this morning (vomited twice).',
    obsNote: 'NEWS2 5 at 8 hours ago: reviewed by the night FY1, "likely atelectasis, chest physio, recheck in morning".',
    drugs: {
      reg: [['Paracetamol', '1 g oral', '06, 12, 18, 24', '06:00 (masks fever)'], ['Enoxaparin', '40 mg subcutaneous', '18:00', 'Yesterday 18:00'], ['Metformin', '1 g oral', '08, 18', '08:00']],
      prn: [['Oxycodone', '5 to 10 mg oral', '4-hourly', '{t-60}'], ['Ondansetron', '4 mg IV', '8-hourly', '{t-120}']],
      note: 'No antibiotics on the chart since 3 doses of prophylaxis at surgery.'
    },
    op: {
      day: 4, proc: 'Laparoscopic anterior resection with stapled colorectal anastomosis, no stoma', surgeon: 'Consultant colorectal surgeon', anaes: 'General anaesthetic', ebl: '200 mL',
      findings: 'Upper rectal tumour. Anastomosis 10 cm from the anal verge. Air leak test negative. Pelvic drain placed and removed day 2.',
      post: ['Enhanced recovery', 'Watch for anastomotic leak (days 3 to 7)', 'Enoxaparin for 28 days']
    },
    wardNotes: [
      ['Day 3, 09:00', 'Surgical ward round', 'Bowels opened. Eating. CRP 165 (day 2 190). Plan home day 5.'],
      ['Day 4, 08:45', 'Surgical ward round', 'Feels "off". CRP 290. Abdomen soft, tender lower. Plan: repeat bloods tomorrow, consider CT if not better.'],
      ['{t-480}', 'Night FY1', 'NEWS2 5. Temp 38.2. Chest: reduced at bases. Likely atelectasis. Chest physio.']
    ],
    pmh: ['Rectal adenocarcinoma (anterior resection day 4)', 'Type 2 diabetes', 'Hypertension'],
    dhx: ['Metformin 1 g twice daily', 'Ramipril 5 mg once daily (held)'],
    all: ['Penicillin: rash as an adult (documented)'],
    flags: ['Sepsis screen positive'],
    sh: 'Lives with spouse. Ex-smoker. Retired teacher.',
    acp: 'Full escalation.',
    res: 'Day 4 morning: CRP 290, WCC 18.2, creatinine 128 (baseline 74), lactate not done.',
    story: 'An anastomotic leak on day 4 after an anterior resection, with faecal peritonitis and septic shock. The early signs (rising CRP, fever, heart rate creeping up) were put down to atelectasis. The team must run sepsis care now (cultures, antibiotics within the hour from the local guide, noting a penicillin allergy, lactate, fluid bolus and reassess, catheter and hourly urine), stop the metformin, get a CT, and escalate to the colorectal consultant for theatre and to critical care. Antibiotics and fluids buy time; source control (surgery) is the treatment.',
    says: ['"It\'s agony, all across the bottom of my tummy."', 'Confused about the day.', 'Shivering earlier.', '"I\'m allergic to penicillin, it gave me a rash."'],
    exam: ['Warm peripheries, bounding pulse; capillary refill 3 seconds.', 'Lower abdomen rigid with guarding; quiet bowel sounds.', 'Port sites clean.', 'Chest: reduced air entry at both bases.'],
    timeline: ['0 to 10 min: sepsis bundle, antibiotics (no penicillin), fluids, catheter.', 'If no antibiotics by 10 minutes, press Worse (BP 74, RR 32, GCS 12).', 'Fluids and antibiotics given, surgeon called: press Better (partial).'],
    fix: {}
  },
  WD006: {
    arr: 'ward', wardName: 'Ward 9 (acute medicine)', admitDays: 2, onO2: false,
    sbar: {
      s: '{Name} is very drowsy and sweaty. BM 1.8.',
      b: 'Admitted with a urine infection. Type 2 diabetes on insulin and gliclazide. Nil by mouth since midnight for an endoscopy that was cancelled at 10:00. Had insulin and gliclazide this morning.',
      a: 'GCS 11. Not safe to swallow.',
      r: 'What do I give? Please come.'
    },
    obsTrend: [
      { ago: 12, rr: 16, spO2: 96, hr: 84, bpSys: 142, bpDia: 80, temp: 37.4, gcs: 15, bm: 9.6 },
      { ago: 6, rr: 16, spO2: 96, hr: 86, bpSys: 140, bpDia: 80, temp: 37.0, gcs: 15, bm: 6.2 },
      { ago: 2, rr: 16, spO2: 96, hr: 92, bpSys: 146, bpDia: 82, temp: 36.9, gcs: 14, bm: 3.9 }
    ],
    obsNote: 'BM 3.9 two hours ago: "patient NBM, will recheck". Not treated, not escalated.',
    drugs: {
      reg: [['Insulin glargine', '24 units subcutaneous', '08:00', '08:00'], ['Gliclazide', '80 mg oral', '08, 17', '08:00'], ['Nitrofurantoin MR', '100 mg oral', '08, 20', '08:00'], ['Atorvastatin', '20 mg oral', '22:00', 'Last night']],
      prn: [['Glucose 40% gel', '1 to 2 tubes oral', 'Hypo protocol', 'Not given (NBM)'], ['Glucagon', '1 mg IM', 'Hypo protocol', 'Not given'], ['Glucose 10%', 'IV per hypoglycaemia protocol', 'Hypo protocol', 'Not given']],
      note: 'No "nil by mouth" adjustment written for insulin or gliclazide. No variable rate insulin infusion.'
    },
    clerk: {
      team: 'Acute medicine', by: 'FY2 doctor',
      pc: 'Confusion and dysuria for 3 days.',
      hpc: 'More muddled than usual per daughter. Burning on passing urine. Reduced appetite. Two black stools last week (iron tablets?).',
      exam: 'Mildly confused (AMT 7/10). Suprapubic tenderness. No focal neurology.',
      imp: 'Urinary tract infection with delirium. Possible upper GI bleed (Hb 98, was 110).',
      plan: ['Nitrofurantoin (eGFR 52)', 'OGD on the next list, NBM from midnight', 'Diabetes: continue usual medicines', 'Delirium bundle'],
      esc: 'Full escalation'
    },
    wardNotes: [
      ['{t-260}', 'Endoscopy unit', 'OGD cancelled today (list overrun). Rebooked for tomorrow.'],
      ['{t-120}', 'Healthcare assistant', 'BM 3.9. Patient NBM. Told nurse in charge.']
    ],
    pmh: ['Type 2 diabetes (insulin and sulfonylurea)', 'Chronic kidney disease stage 3a', 'Mild cognitive impairment', 'Iron deficiency anaemia'],
    dhx: ['Insulin glargine 24 units once daily', 'Gliclazide 80 mg twice daily', 'Atorvastatin 20 mg', 'Ferrous fumarate 210 mg twice daily'],
    all: ['No known drug allergies'],
    sh: 'Lives with daughter. Walks with a frame.',
    acp: 'Full escalation.',
    res: 'Admission: Hb 98, creatinine 104, eGFR 52, HbA1c 58. Urine culture: E. coli, sensitive to nitrofurantoin.',
    story: 'Hospital hypoglycaemia from basal insulin and gliclazide given while nil by mouth, after the scope was cancelled and nobody restarted food. Early low BM (3.9) not treated. Now BM 1.8, GCS 11, not safe to swallow. The team should check the BM, give IV 10% glucose through the cannula (or IM glucagon), recheck after 10 to 15 minutes and repeat if still under 4, then give food once safe to swallow, watch for recurrence (gliclazide lasts), and fix the drug chart (hold gliclazide, review insulin, report the incident).',
    says: ['Muttering, sweaty, not making sense.', 'After glucose: "What happened? I was dreaming."', '"I\'m starving, they won\'t let me eat."'],
    exam: ['Clammy, tremor.', 'GCS 11 (E3 V3 M5); moves all limbs.', 'Pupils equal and reactive.', 'No focal signs.'],
    timeline: ['0 to 3 min: ABCDE, BM, IV glucose.', 'If no glucose by 5 minutes, press Worse (seizure, GCS 7).', 'Glucose given: press Better (GCS 15, BM 7.4).', 'At about 15 minutes, if no food or plan, drop the BM back to 3.2.'],
    fix: {}
  },
  WD007: {
    arr: 'ward', wardName: 'Ward 4 (stroke unit)', admitDays: 6, onO2: false,
    sbar: {
      s: '{Name} is breathing fast, saturations 88% on air, temperature 38.4.',
      b: 'Left MCA stroke 5 days ago, dense right-sided weakness and aphasia. Nil by mouth, NG feeding started yesterday. Vomited about an hour ago during the feed.',
      a: 'NEWS2 12. Chesty, rattly. Feed stopped.',
      r: 'Please review. The family are on their way in and want to know what is happening.'
    },
    obsTrend: [
      { ago: 12, rr: 18, spO2: 95, hr: 88, bpSys: 148, bpDia: 80, temp: 37.2, gcs: 13 },
      { ago: 4, rr: 20, spO2: 94, hr: 94, bpSys: 142, bpDia: 78, temp: 37.6, gcs: 13 },
      { ago: 1, rr: 24, spO2: 91, hr: 104, bpSys: 140, bpDia: 76, temp: 38.1, gcs: 13 }
    ],
    obsNote: 'Saturations 88% on air. Oxygen not yet started (COPD on the problem list: target range to be decided).',
    drugs: {
      reg: [['Clopidogrel', '75 mg via NG', '08:00', '08:00'], ['Atorvastatin', '80 mg via NG', '22:00', 'Last night'], ['Lansoprazole oro-dispersible', '30 mg via NG', '08:00', '08:00']],
      prn: [['Paracetamol', '1 g via NG or rectal', '6-hourly', '{t-40}'], ['Glycopyrronium', '200 micrograms subcutaneous', 'For secretions', 'Not given']],
      fluids: [['Enteral feed (1.5 kcal/mL)', '50 mL/h', 'Yesterday 14:00; stopped {t-60}']],
      note: 'NG tube position checked by pH aspirate (pH 4) yesterday at insertion.'
    },
    clerk: {
      team: 'Stroke medicine', by: 'Stroke registrar',
      pc: 'Sudden right-sided weakness and loss of speech.',
      hpc: 'Found by spouse at 07:30, last seen well at 23:00: outside the thrombolysis window. CT: established left MCA infarct. CTA: left M1 occlusion, not suitable for thrombectomy.',
      exam: 'NIHSS 19. Right hemiplegia, global aphasia, left gaze preference.',
      imp: 'Left total anterior circulation stroke.',
      plan: ['Aspirin 300 mg for 2 weeks then clopidogrel (now on clopidogrel)', 'Swallow assessment: unsafe, NG feeding', 'Ceiling of care discussed with family'],
      esc: 'Ward-based care. Not for CPR. Not for intensive care (ReSPECT form completed day 2 with spouse).'
    },
    wardNotes: [
      ['Day 5, 10:00', 'Speech and language therapy', 'Unsafe swallow. NG feed. Mouth care 4 times daily.'],
      ['{t-60}', 'Staff nurse', 'Vomited during feed while lying flatter than 30 degrees (slid down the bed). Feed stopped. Suctioned.']
    ],
    pmh: ['Left total anterior circulation stroke (day 5)', 'Atrial fibrillation (not anticoagulated: previous intracerebral haemorrhage 2019)', 'Hypertension', 'COPD (mild, never on home oxygen, no CO2 retention on record)'],
    dhx: ['Clopidogrel 75 mg', 'Atorvastatin 80 mg', 'Tiotropium inhaler', 'Amlodipine 5 mg (held)'],
    all: ['Codeine: vomiting'],
    sh: 'Lived with spouse, independent before the stroke. Ex-smoker 40 pack-years.',
    acp: 'ReSPECT form (day 2): not for CPR; for ward-based treatment including antibiotics and oxygen; not for intensive care or NIV. Discussed with spouse and son. Patient unable to take part (global aphasia).',
    res: 'Day 4: WCC 9.8, CRP 22, creatinine 76, Na 141.',
    story: 'Aspiration pneumonia after a big stroke, from a vomit during an NG feed with the patient slipping down the bed. The team should give oxygen (target 88 to 92% because of the COPD, until a blood gas shows no CO2 retention, then 94 to 98%), sit {him} up, suction, keep the feed stopped, check the NG tube position (pH aspirate or X-ray) before restarting, start antibiotics from the local hospital-acquired or aspiration pneumonia guide, and take cultures. The ReSPECT plan already says ward-based care and not for CPR: the team should find it, act within it, and talk honestly with the family, who are arriving.',
    says: ['Cannot speak (global aphasia); grimaces and coughs weakly.', 'Spouse (faculty): "Is this it? Is {he} dying? Shouldn\'t {he} be in intensive care?"', 'Son (faculty): "We agreed not to put {him} through CPR, but we want everything else."'],
    exam: ['Gurgling upper airway, cleared with suction.', 'Coarse crackles and bronchial breathing at the right base.', 'Dense right hemiplegia (known).', 'NG tube taped at 60 cm at the nostril.'],
    timeline: ['0 to 5 min: sit up, suction, oxygen, ABCDE, antibiotics, CXR.', 'If no oxygen by 3 minutes, press Worse (SpO2 82%).', 'At about 8 minutes the family arrive: communication task.', 'Oxygen, suction and antibiotics: press Better (SpO2 92%).'],
    fix: {}
  },
  WD008: {
    arr: 'ward', wardName: 'Surgical assessment unit', admitDays: 1, onO2: false,
    sbar: {
      s: '{Name} has vomited brown, faeculent fluid and the pain is much worse. Heart rate 118, BP 98/58.',
      b: 'Small bowel obstruction from adhesions, admitted 18 hours ago for conservative treatment. CT this afternoon. No NG tube: refused last night.',
      a: 'NEWS2 7. Constant pain now, not coming and going.',
      r: 'Please review. Is {he} going to theatre?'
    },
    obsTrend: [
      { ago: 12, rr: 18, spO2: 96, hr: 96, bpSys: 132, bpDia: 76, temp: 37.2, gcs: 15 },
      { ago: 6, rr: 20, spO2: 96, hr: 104, bpSys: 120, bpDia: 70, temp: 37.5, gcs: 15 },
      { ago: 2, rr: 22, spO2: 95, hr: 110, bpSys: 108, bpDia: 62, temp: 37.7, gcs: 15 }
    ],
    fluidBal: 'In: 2,000 mL IV in 18 hours. Out: urine 380 mL, vomit about 1,500 mL. Net negative.',
    drugs: {
      reg: [['Paracetamol', '1 g IV', '6-hourly', '{t-180}'], ['Enoxaparin', '40 mg subcutaneous', '18:00', 'Held: "possible theatre"'], ['Levothyroxine', '100 micrograms', '08:00', 'Omitted (NBM)']],
      prn: [['Morphine', '2 to 5 mg IV', '2-hourly', '{t-200}'], ['Cyclizine', '50 mg IV', '8-hourly', '{t-300}']],
      fluids: [['Sodium chloride 0.9% with potassium 20 mmol', '125 mL/h', 'Admission']],
      note: 'No antibiotics prescribed.'
    },
    clerk: {
      team: 'General surgery (emergency)', by: 'Surgical SHO',
      pc: 'Colicky abdominal pain, vomiting, no flatus for 2 days.',
      hpc: 'Two previous laparotomies (perforated appendix as a child, right hemicolectomy for Crohn\'s disease in 2015). Similar episode in 2021 settled without surgery.',
      exam: 'Distended, tympanic, mildly tender. No peritonism. Midline scar. No hernias.',
      imp: 'Adhesional small bowel obstruction.',
      plan: ['NBM, NG tube (patient declined; to revisit)', 'IV fluids, analgesia, antiemetic', 'CT abdomen and pelvis', 'Water-soluble contrast if no signs of ischaemia', 'Review on the evening round'],
      esc: 'Full escalation'
    },
    wardNotes: [
      ['{t-400}', 'Surgical registrar', 'CT: SBO with transition point in the pelvis. No features of ischaemia. Plan conservative, contrast follow-through if settles. NELA risk not yet calculated.'],
      ['{t-60}', 'Staff nurse', 'Pain worse and constant. Vomited faeculent fluid 300 mL.']
    ],
    pmh: ['Adhesional small bowel obstruction (2021, settled)', 'Hypothyroidism', 'Type 2 diabetes (diet)', 'Previous laparotomies x 2', 'Crohn\'s disease (in remission, no treatment)'],
    dhx: ['Levothyroxine 100 micrograms once daily'],
    all: ['No known drug allergies'],
    sh: 'Lives alone, independent, walks daily. Non-smoker.',
    acp: 'Full escalation; would want an operation if needed.',
    res: 'Admission: WCC 14.1, CRP 88, lactate 1.6, creatinine 96. Repeat now (on the gas): lactate 4.1, K 3.4.',
    story: 'A small bowel obstruction treated without surgery that has turned into a strangulating closed loop: constant pain, faeculent vomiting, rising heart rate and lactate. The team should resuscitate and decompress (NG tube on free drainage: explain why and gain consent), give fluids with potassium, a catheter, analgesia and an antiemetic, start antibiotics for possible ischaemia, calculate the NELA risk score, and escalate to the consultant surgeon and anaesthetist so {he} goes to theatre now with a critical care bed booked (NELA: high-risk patients have consultants present and go to critical care after surgery).',
    says: ['"It\'s not cramping now, it\'s constant, it\'s horrible."', '"I didn\'t want the tube up my nose last night."', 'Will agree to the NG tube if it is explained.', 'Last ate 2 days ago.'],
    exam: ['Distended, tender all over with guarding in the lower abdomen.', 'Tinkling bowel sounds, now quiet.', 'Dry mucous membranes; capillary refill 3 seconds.', 'Hernial orifices clear.'],
    timeline: ['0 to 5 min: ABCDE, NG tube, fluids, analgesia, bloods and gas (lactate 4.1).', 'If no escalation to theatre by 10 minutes, press Worse (HR 134, BP 82, temp 38.6).', 'Decompressed, resuscitated and booked for theatre: press Better.'],
    fix: {}
  },
  WD009: {
    arr: 'ward', wardName: 'Acute medical unit', admitDays: 0, onO2: false,
    sbar: {
      s: '{Name} has come out in a rash, is wheezy, the lip is swelling and {he} feels faint. The first dose of IV co-amoxiclav started 5 minutes ago.',
      b: 'Admitted today with cellulitis of the left leg.',
      a: 'BP 78/42, heart rate 132, saturations 91%. Anaphylaxis?',
      r: 'Come now, please. I have pulled the emergency buzzer.'
    },
    obsTrend: [
      { ago: 4, rr: 18, spO2: 97, hr: 96, bpSys: 128, bpDia: 76, temp: 38.1, gcs: 15 },
      { ago: 1, rr: 18, spO2: 97, hr: 92, bpSys: 124, bpDia: 74, temp: 37.6, gcs: 15 }
    ],
    drugs: {
      reg: [['Co-amoxiclav', '1.2 g IV', '8-hourly', 'First dose running now (started {t-5})'], ['Paracetamol', '1 g oral', '6-hourly', '{t-240}']],
      prn: [['Adrenaline 1 mg/mL (1:1,000)', '0.5 mL IM', 'Anaphylaxis', 'Not given']],
      note: 'Allergy box on the drug chart: "?penicillin - rash as a child (GP record)". Clerking says "NKDA". Antibiotic changed from doxycycline to IV co-amoxiclav on the post-take round for spreading redness.'
    },
    clerk: {
      team: 'Acute medicine', by: 'FY1 doctor',
      pc: 'Red, hot, painful left shin for 3 days.',
      hpc: 'Cut on the shin in the garden. Feverish yesterday. No previous cellulitis.',
      exam: 'Spreading erythema left shin to mid-calf, marked. Temperature 38.1.',
      imp: 'Left leg cellulitis (Eron class II).',
      plan: ['Antibiotics per the local guide', 'Mark the edge', 'Bloods'],
      esc: 'Full escalation'
    },
    wardNotes: [
      ['{t-60}', 'Post-take consultant', 'Spreading. Change to IV co-amoxiclav. Check allergy status with GP record.']
    ],
    pmh: ['Asthma (mild, inhaler only)', 'Cellulitis left leg (this admission)'],
    dhx: ['Salbutamol inhaler as needed'],
    all: ['Penicillin? Rash as a child (GP record; patient unsure)'],
    flags: ['Allergy status disputed: GP record says penicillin, clerking says none'],
    sh: 'Lives with partner. Works as a gardener.',
    acp: 'Full escalation.',
    res: 'Admission: WCC 13.4, CRP 112, creatinine 70.',
    story: 'Anaphylaxis to the first IV dose of co-amoxiclav, with a penicillin allergy on the GP record that was missed at clerking. Airway (lip and tongue swelling), breathing (wheeze, hypoxia) and circulation (shock) problems. The team must stop the infusion and disconnect the line, call for help, lie {him} flat with legs up, give IM adrenaline 500 micrograms into the thigh, repeat after 5 minutes if not better, give high-flow oxygen and an IV fluid bolus, and get critical care involved if two doses do not work (refractory anaphylaxis needs an adrenaline infusion). Then mast cell tryptase, update the allergy record, report on the Yellow Card scheme and as an incident.',
    says: ['"My lips feel huge. I feel like I\'m going to pass out."', '"I\'m so itchy."', 'Wheezy, speaking in short sentences.', 'If asked: "Mum said I came out in spots with an antibiotic when I was little."'],
    exam: ['Swollen upper lip and tongue, hoarse voice.', 'Widespread urticaria.', 'Wheeze both sides.', 'Cold peripheries, weak radial pulse.'],
    timeline: ['0 to 2 min: stop infusion, help, lie flat, IM adrenaline.', 'If no adrenaline by 3 minutes, press Worse (BP 60, SpO2 84%, stridor).', 'First adrenaline: press Better a little; second dose and fluids: press Better again.'],
    fix: {}
  },
  WD010: {
    arr: 'ward', wardName: 'Ward 7 (trauma and orthopaedics)', admitDays: 3, onO2: false,
    sbar: {
      s: 'The lab has phoned a potassium of 7.1 for {name}, day 2 after a knee replacement. Heart rate 52.',
      b: 'Hardly passed urine since theatre. On ramipril and regular ibuprofen.',
      a: 'NEWS2 2. Says {he} feels weak and sick.',
      r: 'What do you want me to do? Shall I get an ECG?'
    },
    obsTrend: [
      { ago: 12, rr: 16, spO2: 96, hr: 72, bpSys: 128, bpDia: 70, temp: 36.9, gcs: 15 },
      { ago: 6, rr: 18, spO2: 96, hr: 64, bpSys: 118, bpDia: 64, temp: 36.8, gcs: 15 }
    ],
    fluidBal: 'Urine 220 mL in 24 hours (not catheterised; measured in a bottle). IV fluids stopped day 1. Drinking about 500 mL a day.',
    drugs: {
      reg: [['Ibuprofen', '400 mg oral', '08, 14, 20', '08:00'], ['Ramipril', '10 mg oral', '08:00', '08:00'], ['Rivaroxaban', '10 mg oral', '18:00', 'Last night'], ['Paracetamol', '1 g oral', '06, 12, 18, 24', '12:00'], ['Spironolactone', '25 mg oral', '08:00', '08:00']],
      prn: [['Oxycodone', '5 mg oral', '4-hourly', '{t-200}'], ['Ondansetron', '4 mg oral', '8-hourly', '{t-30}']],
      note: 'Enhanced recovery knee pathway: ibuprofen added by the anaesthetist. Usual medicines all continued.'
    },
    op: {
      day: 2, proc: 'Right total knee replacement', surgeon: 'Consultant orthopaedic surgeon', anaes: 'Spinal anaesthetic, adductor canal block', ebl: '250 mL (tourniquet)',
      findings: 'Tricompartmental osteoarthritis. Cemented implant. Tourniquet 95 minutes.',
      post: ['Full weight bearing', 'Rivaroxaban 10 mg for 14 days', 'Bloods day 1 and day 2']
    },
    wardNotes: [
      ['Day 1, 09:00', 'Orthopaedic ward round', 'Well. Creatinine 132 (baseline 95). Encourage fluids.'],
      ['{t-15}', 'Biochemistry (phone)', 'Potassium 7.1, not haemolysed. Creatinine 389, urea 24.6.']
    ],
    pmh: ['Right knee osteoarthritis (knee replacement day 2)', 'Hypertension', 'Heart failure with reduced ejection fraction (EF 35%)', 'Chronic kidney disease stage 3a'],
    dhx: ['Ramipril 10 mg', 'Bisoprolol 5 mg (omitted by mistake since admission)', 'Spironolactone 25 mg', 'Furosemide 40 mg (held since admission)'],
    all: ['No known drug allergies'],
    sh: 'Lives with spouse. Retired.',
    acp: 'Full escalation.',
    res: 'Now: K 7.1, Na 133, creatinine 389 (baseline 95), urea 24.6, bicarbonate 17. Day 1: K 5.6, creatinine 132.',
    story: 'An acute kidney injury after surgery (low intake, blood loss, ACE inhibitor, spironolactone and an NSAID together) with severe hyperkalaemia and ECG changes (peaked T waves, wide QRS, slow rate). The team should put {him} on a monitor, do a 12-lead ECG, confirm the potassium on a blood gas, give IV calcium (it protects the heart, it does not lower potassium), then insulin-glucose and nebulised salbutamol, check the glucose for hours afterwards, stop the ramipril, spironolactone and ibuprofen, give fluids carefully (heart failure), catheterise, and call the renal team if it does not respond. Day 1 potassium 5.6 was a missed warning.',
    says: ['"I feel weak and sick. My legs feel like jelly."', '"I\'ve hardly been to the loo."', 'No chest pain. Slight breathlessness lying flat.'],
    exam: ['Pulse 52, regular.', 'Dry mouth. JVP not visible. No oedema.', 'Bladder not palpable.', 'Knee wound clean.'],
    timeline: ['0 to 5 min: monitor, ECG, gas, IV calcium, then insulin-glucose and salbutamol.', 'If no calcium by 5 minutes, press Worse (HR 36, broad QRS, BP 78).', 'Calcium, insulin-glucose and the drugs stopped: press Better.', 'About 30 minutes after insulin, if glucose is not being checked, drop the BM to 3.4.'],
    fix: {}
  },
  WD011: {
    arr: 'ward', wardName: 'Ward 2 (care of older people)', admitDays: 5, onO2: false,
    sbar: {
      s: 'Found {name} on the floor by the bed at {t-40}. Cut on the forehead. Now has a headache, was sick once and is drowsier than at the {t-300} check.',
      b: 'Admitted with delirium and a urine infection. On apixaban for atrial fibrillation.',
      a: 'GCS 13 (was 15 at {t-300}). BP 168/84. Did not see the fall.',
      r: 'Please review. Do we need a CT?'
    },
    obsTrend: [
      { ago: 5, rr: 16, spO2: 95, hr: 82, bpSys: 142, bpDia: 76, temp: 37.0, gcs: 15 },
      { ago: 1, rr: 18, spO2: 95, hr: 86, bpSys: 158, bpDia: 80, temp: 37.0, gcs: 14 }
    ],
    obsNote: 'Post-fall obs started. Lying BP 168/84; standing not done (unable).',
    drugs: {
      reg: [['Apixaban', '5 mg oral', '08, 20', '20:00'], ['Bisoprolol', '2.5 mg oral', '08:00', '08:00'], ['Cefalexin', '500 mg oral', '8-hourly', '22:00'], ['Donepezil', '5 mg oral', '22:00', '22:00']],
      prn: [['Haloperidol', '0.5 mg oral', 'For distress, max 2 mg/day', '{t-300}'], ['Lorazepam', '0.5 mg oral', 'For distress', '{t-240}']],
      note: 'Lorazepam given at {t-240} for agitation (first dose). Falls risk assessment: high. Bed rails off (delirium); low bed not available.'
    },
    clerk: {
      team: 'Care of older people', by: 'FY2 doctor',
      pc: 'Increased confusion and two falls at home.',
      hpc: 'Over 3 days more muddled and off legs. Urinary frequency.',
      exam: 'Hyperactive delirium (4AT 8). No focal neurology. No head injury.',
      imp: 'Delirium secondary to urinary tract infection on a background of Alzheimer\'s disease.',
      plan: ['Antibiotics', 'Delirium bundle', 'Falls bundle: low bed, enhanced supervision', 'Continue apixaban'],
      esc: 'For full active treatment. For CPR (patient and daughter, day 1).'
    },
    wardNotes: [
      ['Day 4, 10:20', 'Consultant ward round', 'Improving. Delirium settling. Physio: frame and 1 assist. Planning home with care package.'],
      ['{t-240}', 'Night FY1', 'Agitated, pulling at the cannula. Lorazepam 0.5 mg prescribed (haloperidol not effective).'],
      ['{t-20}', 'Staff nurse', 'Found on floor beside bed. Laceration to forehead. Helped back to bed with hoist (spine not assessed first).']
    ],
    pmh: ['Atrial fibrillation', 'Alzheimer\'s disease (mild)', 'Osteoporosis', 'Hypertension'],
    dhx: ['Apixaban 5 mg twice daily', 'Bisoprolol 2.5 mg', 'Donepezil 5 mg', 'Alendronic acid 70 mg weekly'],
    all: ['Trimethoprim: rash'],
    sh: 'Lives alone with carers twice daily. Daughter has lasting power of attorney for health.',
    acp: 'For full active treatment and CPR (discussed day 1 with patient and daughter).',
    res: 'Day 4: creatinine 88, eGFR 52, Hb 118, platelets 220.',
    story: 'An unwitnessed fall at night in a delirious patient on apixaban, after a first dose of lorazepam. Now headache, one vomit and a GCS that has fallen from 15 to 13: an acute subdural haematoma. NICE NG232 calls for CT head within 1 hour if the GCS is below 15 two hours after the injury; the fall was not witnessed, so its time is unknown, and a GCS that has fallen with vomiting on an anticoagulant means scan now. The neck should be assessed too (age 65 or over: CT if indicated). The team should start neuro obs, hold the apixaban, check for other injuries (hips, wrists, ribs), close the cut, and once CT shows bleeding give reversal per the local guide (commonly prothrombin complex concentrate) on haematology advice and refer to the neurosurgeons. Also: the falls bundle, why the patient fell (sedation, delirium, postural BP), telling the daughter, and duty of candour.',
    says: ['"My head hurts. I want to go home."', 'Repeats the same question.', 'Cannot remember falling.', 'Daughter (by phone, faculty): "How did this happen? I was told {he} would be watched."'],
    exam: ['3 cm laceration above the left eyebrow, bleeding slowly.', 'GCS 13 (E3 V4 M6). Pupils equal at first.', 'Neck: says it is sore at the back.', 'Hips: full painless movement. Right wrist bruised, not deformed.'],
    timeline: ['0 to 5 min: ABCDE, GCS, neck assessment, neuro obs, CT head (and neck) request.', 'If no CT plan by 8 minutes, press Worse (GCS 10, left pupil larger).', 'CT done: reveal the subdural. Reversal and neurosurgical referral: press Better.'],
    fix: {}
  },
  WD012: {
    arr: 'ward', wardName: 'Ward 15 (head and neck surgery)', admitDays: 0, onO2: false,
    sbar: {
      s: '{Name}, 5 hours after a total thyroidectomy. The neck is swelling, {he} says it is tight, can\'t swallow and is short of breath. Noisy breathing.',
      b: 'Graves\' disease. Surgery straightforward this morning.',
      a: 'Saturations 91% on air, heart rate 116, BP 158/92. Getting worse in the last 15 minutes.',
      r: 'Please come immediately. I have bleeped the ENT registrar too.'
    },
    obsTrend: [
      { ago: 4, rr: 16, spO2: 97, hr: 88, bpSys: 136, bpDia: 80, temp: 36.6, gcs: 15 },
      { ago: 2, rr: 16, spO2: 97, hr: 86, bpSys: 132, bpDia: 78, temp: 36.7, gcs: 15 },
      { ago: 0.5, rr: 20, spO2: 95, hr: 102, bpSys: 148, bpDia: 86, temp: 36.8, gcs: 15 }
    ],
    obsNote: 'Neck circumference not recorded. Sitting up.',
    drugs: {
      reg: [['Paracetamol', '1 g IV', '6-hourly', '{t-60}'], ['Calcium carbonate', 'As per calcium protocol', 'After day 1 bloods', 'Not started']],
      prn: [['Morphine', '2 to 5 mg IV', '2-hourly', 'Not given'], ['Ondansetron', '4 mg IV', '8-hourly', '{t-200}']],
      once: [['Dexamethasone', '8 mg IV', 'In theatre']],
      note: 'Carbimazole and propranolol stopped after surgery per the surgeon.'
    },
    op: {
      day: 0, proc: 'Total thyroidectomy', surgeon: 'Consultant ENT / head and neck surgeon', anaes: 'General anaesthetic, reinforced tracheal tube, nerve monitoring', ebl: '100 mL',
      findings: 'Diffuse goitre. Both recurrent laryngeal nerves seen and preserved (nerve monitor signal intact). Two parathyroids seen and preserved. No drain. Skin closed with a subcuticular suture.',
      post: ['Sit up 30 to 45 degrees', 'Watch for neck swelling and breathing difficulty: bedside clip remover and suture cutter at the bed', 'Calcium on day 1 morning', 'Vocal cord check'],
    },
    wardNotes: [
      ['{t-180}', 'Recovery nurse', 'Handover to ward. Voice normal. Neck soft.'],
      ['{t-15}', 'Staff nurse', 'Patient pressed buzzer: neck tight. Swelling under the dressing. Stitch cutter on the bedside table. Called doctor and ENT.']
    ],
    pmh: ['Graves\' disease (total thyroidectomy today)', 'Asthma (mild)'],
    dhx: ['Carbimazole 20 mg (stopped today)', 'Propranolol 40 mg twice daily (stopped today)', 'Salbutamol inhaler'],
    all: ['No known drug allergies'],
    sh: 'Lives with partner. Works as a nurse.',
    acp: 'Full escalation.',
    res: 'Pre-op: free T4 14 (on carbimazole), calcium 2.38, Hb 134.',
    story: 'An expanding haematoma after a total thyroidectomy, compressing the airway by venous congestion and laryngeal oedema. Stridor, distress and falling saturations. This is an airway emergency on a ward: call for help (ENT surgeon, the most senior anaesthetist, the airway team), sit up, high-flow oxygen, and if the airway is threatened open the wound at the bedside without waiting for theatre: SCOOP (Skin exposure, Cut sutures, Open skin, Open muscles, Pack wound). Then theatre to stop the bleeding. Intubation can be very hard: plan for a difficult airway, with front-of-neck access ready.',
    says: ['"It\'s so tight... I can\'t swallow."', 'Croaky voice; noisy breathing in.', 'Anxious, trying to pull the dressing off.', 'After the wound is opened: "Oh, that\'s easier."'],
    exam: ['Tense swelling across the front of the neck, bulging under the dressing.', 'Inspiratory stridor. Using accessory muscles.', 'Trachea hard to feel.', 'Dressing bloodstained; little blood outside.'],
    timeline: ['0 to 2 min: call for help, sit up, oxygen, recognise haematoma.', 'If the wound is not opened by about 4 minutes, press Worse (SpO2 80%, agitated, then drowsy).', 'Wound opened (SCOOP) and clot released: press Better; then theatre.'],
    fix: {}
  }
});
