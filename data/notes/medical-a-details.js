// Sim details (the fuller story for the facilitator) for the adult medical scenarios, part A.
// Shown in the Full scenario window and the facilitator's "Sim details" tab of the patient notes;
// never on the patient screens. Braces as in data/notes/medical-a.js.
window.addSimDetails({
  AM001: {
    story: '{Name} was watching television when a crushing central chest pain came on about 90 minutes ago. {He} thought it was indigestion and took two antacid tablets, but {his} partner made {him} come in when {he} went grey and sweaty. The triage ECG shows an anterior STEMI. The heart is irritable: if reperfusion is slow {he} goes into VF.',
    says: ['Pain: "Like an elephant sitting on my chest", 8/10, into the left arm and jaw, started at rest.', 'Has never had pain like it. Felt sick, has not vomited.', 'Not taken aspirin. No allergies. Smokes 20 a day.', 'If asked about blood thinners: none. No recent surgery or bleeding (no contraindication to antiplatelets).'],
    exam: ['Grey, clammy, anxious, talking in full sentences.', 'Chest clear, no added sounds; heart sounds normal, no murmur.', 'Pulses equal in both arms; BP similar both arms.', 'Calves soft. No signs of heart failure.'],
    timeline: ['0 to 3 min: ECG, aspirin, call for primary PCI. Pain settles a little with GTN and an opioid.', 'If PCI is not called for within about 5 minutes, press Worse, or change the rhythm to VF: treat with an immediate shock.', 'With a quick shock {he} gets ROSC; the team then hands over to the cath lab team and debriefs.'],
    fix: {}
  },
  AM002: {
    story: '{Name} has had a chest infection for three days and has hardly eaten or drunk. {He} is septic from a right lower lobe pneumonia and is now hypotensive with a raised lactate. {He} is allergic to penicillin (rash), so the antibiotic choice is a test. {His} daughter is on her way.',
    says: ['Confused: thinks it is the morning and {he} is at home.', 'If the daughter is played: "{{Mum|Dad}} is never like this, {he} does the crossword every day."', 'Allergic to penicillin: "I came out in a rash as a child."', 'Has not passed urine since last night.'],
    exam: ['Hot, flushed, capillary refill 3 seconds centrally.', 'Bronchial breathing and coarse crackles right base; dull to percussion.', 'Dry mouth, no neck stiffness, no rash.', 'Abdomen soft. Calves soft.'],
    timeline: ['0 to 5 min: oxygen, cultures, lactate (about 4.5), fluid bolus, antibiotics that respect the penicillin allergy.', 'After 1 litre of fluid, press Better if antibiotics are in; otherwise press Worse (BP 75 systolic) and prompt escalation to critical care.', 'Ends with a referral to the medical team or critical care and a conversation with the daughter.'],
    fix: { rr: 26, gcs: 14 }
  },
  AM003: {
    story: '{Name} has brittle asthma with a previous HDU admission. A cold set it off two days ago and {he} has used {his} salbutamol inhaler constantly. {He} is tiring: if back-to-back nebulisers, steroids and magnesium are delayed, the chest goes quiet and {he} needs an anaesthetist.',
    says: ['Speaks two or three words per breath: "Can\'t... breathe."', 'Peak flow: too breathless to try (best is 450).', 'Aspirin makes {his} asthma worse.', 'Has been in intensive care once, never had a tube.'],
    exam: ['Sitting forward, accessory muscles, cannot complete sentences.', 'Widespread polyphonic wheeze, quieter at the bases.', 'Trachea central, equal air entry, no surgical emphysema.', 'Tachycardic, no pulsus paradoxus measured.'],
    timeline: ['0 to 5 min: high-flow oxygen, salbutamol and ipratropium nebulisers back to back, steroids.', 'If magnesium is not given by about 10 minutes, press Worse: silent chest, SpO2 85%, drowsy. Prompt an anaesthetic and critical care call.', 'With magnesium and repeated nebulisers, press Better: talking in sentences, wheeze louder.'],
    fix: {}
  },
  AM004: {
    story: '{Name} is on haemodialysis and has missed two sessions. Potassium is 7.8 and the heart is slowing with broad complexes. Without calcium and potassium-shifting treatment {he} will arrest. The left arm has a fistula: no cuff or cannula there.',
    says: ['"I just feel so heavy and weak."', 'Missed dialysis Friday (diarrhoea) and today (transport did not come).', 'Passes almost no urine.', 'If asked: no chest pain.'],
    exam: ['Pale, alert, slow regular pulse.', 'Left forearm fistula with a good thrill and bruit.', 'Mild ankle oedema, chest clear.', 'Power reduced symmetrically in the legs.'],
    timeline: ['0 to 3 min: 12-lead ECG, gas shows K 7.8. Calcium gluconate or chloride should go in first.', 'If no calcium by about 4 minutes, press Worse: rate 30, BP 70; then a sine-wave rhythm or arrest if still nothing.', 'After calcium plus insulin-dextrose and salbutamol, press Better. Ends with a call to the renal team for emergency dialysis.'],
    fix: {}
  },
  AM011: {
    story: '{Name} has heart failure and ran out of furosemide five days ago. {He} woke in the night drowning in pulmonary oedema, with a very high blood pressure. Nitrates and CPAP turn this round quickly; fluids or lying flat make it worse.',
    says: ['"I can\'t lie down, I\'ll drown."', 'Ran out of water tablets on Monday.', 'Ankles have been swelling for two weeks.', 'No chest pain.'],
    exam: ['Bolt upright, clammy, cool peripheries, frothy pink sputum.', 'Fine crackles to the mid zones both sides, gallop rhythm.', 'JVP raised to the ear lobes.', 'Pitting oedema to the knees.'],
    timeline: ['0 to 5 min: sit up, oxygen, GTN (sublingual then infusion), IV furosemide.', 'If CPAP is not started by about 8 minutes, press Worse: SpO2 80%, tiring.', 'With CPAP and nitrates, press Better within 5 minutes: SpO2 94%, RR 22.'],
    fix: {}
  },
  AM012: {
    story: '{Name} has severe COPD and has retained carbon dioxide before. {He} has a COPD oxygen alert card for 88 to 92%. The trap is high-flow oxygen: if saturations are pushed above 92% {he} becomes drowsy with a rising CO2. The first gas shows a respiratory acidosis needing NIV.',
    says: ['"I\'ve got my card, they told me not too much oxygen."', 'Three days of green phlegm, started the rescue pack yesterday.', 'Usually walks 50 metres. Still smokes.', 'Happy to have the mask (NIV) again, not sure about a tube.'],
    exam: ['Pursed-lip breathing, using accessory muscles, barrel chest.', 'Quiet breath sounds with scattered wheeze.', 'Bounding pulse, warm peripheries, flapping tremor.', 'Mild ankle oedema.'],
    timeline: ['0 to 5 min: controlled oxygen (Venturi 28%), nebulisers driven by air, steroids, antibiotics, gas.', 'If oxygen is given at 15 L by non-rebreathe for more than a few minutes, press Worse: drowsy, GCS 12, pCO2 rises.', 'Gas: pH 7.29, pCO2 8.4. With NIV started press Better.'],
    fix: {}
  },
  AM013: {
    story: '{Name} has type 1 diabetes and stopped insulin while vomiting. {He} is in severe DKA (pH 7.08, ketones above 6, glucose 26). The team needs fluids and a fixed-rate insulin infusion, potassium monitoring, and to keep the long-acting insulin going.',
    says: ['"My stomach really hurts and I can\'t stop being sick."', 'Stopped insulin because {he} was not eating.', 'Sensor says HI. Ketones HI on {his} own meter.', 'Had DKA once at 16.'],
    exam: ['Dry, sunken eyes, ketotic breath, deep sighing breathing.', 'Abdomen diffusely tender, no guarding.', 'Cap refill 3 seconds.', 'Alert, a little slow.'],
    timeline: ['0 to 10 min: fluid bolus, gas (pH 7.08, K 5.4), fixed-rate insulin 0.1 unit/kg/hour, continue basal insulin.', 'If no fluids by about 10 minutes, press Worse (BP 85).', 'If insulin is running and potassium is added to the second bag, press Better; ends with HDU or medical referral.'],
    fix: {}
  },
  AM014: {
    story: '{Name} has type 2 diabetes and a week of polyuria after a steroid course; {he} is profoundly dry with a glucose of 48, sodium 152 and osmolality about 360. There is little or no ketosis. Fluids are the main treatment; insulin only once glucose stops falling with fluid alone (or if ketones are high).',
    says: ['Drowsy and muddled, answers slowly.', 'Family: "drinking and drinking, then stopped".', 'Finished prednisolone four days ago.', 'Takes a blood thinner (apixaban).'],
    exam: ['Very dry, reduced skin turgor, sunken eyes.', 'No focal neurology, no neck stiffness.', 'Chest: a few crackles at the left base.', 'Calves soft (high VTE risk).'],
    timeline: ['0 to 10 min: calculate osmolality, start 0.9% saline 1 litre over an hour, monitor glucose and sodium.', 'If insulin is started at a high rate straight away, press Worse to show a falling sodium and drowsiness (osmolality falling too fast).', 'With steady fluids press Better over 10 minutes. Prophylactic LMWH is part of the plan unless the patient is already anticoagulated (this patient takes apixaban: do not add it on top).'],
    fix: {}
  },
  AM015: {
    story: '{Name} flew back from Australia two days ago and has a large saddle pulmonary embolus with right heart strain. {He} is in obstructive shock and is close to arresting. Thrombolysis is indicated; fluids should be cautious.',
    says: ['"I can\'t get my breath, my chest is so tight."', 'Right calf has ached since the flight.', 'No previous clots. {{On the contraceptive pill.|No regular medicines.}}', 'No recent surgery, no bleeding, no stroke (no contraindication to thrombolysis).'],
    exam: ['Grey, sweaty, peripherally shut down.', 'Raised JVP, loud P2. Chest clear.', 'Right calf swollen and tender.', 'POCUS if asked: dilated right ventricle, D-shaped septum.'],
    timeline: ['0 to 5 min: oxygen, access, ECG, bedside echo; decide on thrombolysis without waiting for CT.', 'If thrombolysis is not given by about 8 minutes, press Worse; then PEA arrest if still nothing.', 'After alteplase, press Better over several minutes (HR 110, BP 100).'],
    fix: {}
  },
  AM016: {
    story: '{Name} has alcohol-related cirrhosis with known varices and has stopped propranolol. {He} is having a major variceal bleed. {He} needs blood, terlipressin and antibiotics, the major haemorrhage protocol and an urgent endoscopy; the airway may need protecting.',
    says: ['"I\'ve been bringing up loads of blood."', 'Last drink last night.', 'Has had the "bands" done before.', 'Stopped propranolol a week ago.'],
    exam: ['Pale, sweaty, jaundiced, flapping tremor.', 'Spider naevi, palmar erythema, gynaecomastia.', 'Distended abdomen with shifting dullness, splenomegaly.', 'Melaena on the sheet.'],
    timeline: ['0 to 5 min: two large-bore cannulae, major haemorrhage call, blood, terlipressin, antibiotics.', 'At about 5 minutes {he} vomits more blood: press Worse; GCS drops, airway at risk.', 'With blood and terlipressin given, press Better; ends with the gastroenterology and anaesthetic plan for endoscopy.'],
    fix: {}
  },
  AM017: {
    story: '{Name} is a first-year student with meningococcal septicaemia and meningitis. The rash is spreading. Antibiotics must not wait for a lumbar puncture or CT. Close contacts in halls need prophylaxis through the health protection team.',
    says: ['"My head is killing me, the light hurts."', 'Started feeling like flu last night.', 'Flatmate saw the spots this morning.', 'No allergies.'],
    exam: ['Drowsy, photophobic, neck stiffness, Kernig\'s positive.', 'Purpuric non-blanching rash on the legs and trunk, spreading.', 'Cold peripheries, capillary refill 4 seconds.', 'No focal neurology; pupils equal.'],
    timeline: ['0 to 5 min: oxygen, IV access, ceftriaxone 2 g within minutes, fluid bolus, dexamethasone.', 'If no antibiotics by about 5 minutes, press Worse: BP 80, more rash, GCS 11.', 'With antibiotics and fluids, press Better; ends with critical care referral and a call to UKHSA.'],
    fix: {}
  },
  AM018: {
    story: '{Name} has Addison\'s disease and has been vomiting for two days without being able to keep hydrocortisone down: an adrenal crisis. {He} needs 100 mg hydrocortisone IV or IM at once, fluids and glucose. Sodium is 126 and potassium 5.9.',
    says: ['"I feel terrible, I can\'t keep anything down."', 'Shows the steroid emergency card.', 'Has an injection kit at home but did not know how to use it.', 'Dizzy whenever {he} stands.'],
    exam: ['Pale, clammy, weak, dry.', 'Pigmented skin creases and buccal mucosa.', 'Abdomen tender, soft.', 'Postural drop if sat up.'],
    timeline: ['0 to 3 min: hydrocortisone 100 mg IV, fluid bolus, capillary glucose 3.2.', 'If hydrocortisone is not given by about 5 minutes, press Worse: BP 70, glucose 2.5.', 'With hydrocortisone and fluids, press Better within 5 minutes.'],
    fix: {}
  },
  AM019: {
    story: '{Name} has Graves\' disease and stopped carbimazole; a chest infection has tipped {him} into thyroid storm with fast AF, fever and agitation. Beta-blockade, steroids and an antithyroid drug are needed; cool and look for the trigger.',
    says: ['"My heart is going like the clappers."', 'Stopped the thyroid tablets weeks ago because of a sore throat.', 'Has lost a stone in weight.', 'Agitated and keeps trying to get up.'],
    exam: ['Hot, sweating, tremor, agitated and disorientated.', 'Smooth goitre with a bruit; lid lag and proptosis.', 'Irregularly irregular fast pulse.', 'Crackles at the left base.'],
    timeline: ['0 to 5 min: cool, fluids, beta-blocker (propranolol or labetalol), hydrocortisone.', 'If nothing is given to slow the heart by about 8 minutes, press Worse: HR 170, BP falls, early pulmonary oedema.', 'With treatment, press Better gradually; ends with an endocrinology and critical care plan.'],
    fix: { gcs: 14 }
  },
  AM020: {
    story: '{Name} has a subarachnoid haemorrhage from a ruptured aneurysm, with raised intracranial pressure causing a slow pulse and a high blood pressure. The team needs analgesia, antiemetic, a CT, nimodipine and neurosurgical referral; if the blood pressure is not controlled {he} re-bleeds.',
    says: ['"It was like being hit on the back of the head with a bat."', 'Worst headache of {his} life, came on in seconds.', 'Mother died of a brain bleed at 52.', 'Has been sick twice.'],
    exam: ['Lying still, photophobic, neck stiffness.', 'GCS 14 (confused), pupils equal and reactive.', 'No limb weakness, no papilloedema.', 'BP 170 systolic, pulse 55.'],
    timeline: ['0 to 5 min: analgesia, antiemetic, urgent CT head.', 'CT shows subarachnoid blood. If BP is not addressed by about 10 minutes, press Worse: GCS 9, a blown right pupil (re-bleed).', 'With treatment and early neurosurgical referral, press Better.'],
    fix: {}
  },
  AM021: {
    story: '{Name} has a left middle cerebral artery stroke. {He} was last seen well about 75 minutes ago, so thrombolysis is possible if CT excludes bleeding, and thrombectomy needs considering. Blood pressure must be under 185/110 before thrombolysis.',
    says: ['Speech slurred but understandable; some word-finding difficulty.', 'Spouse: last saw {him} well about an hour and a quarter before arrival.', 'Has an irregular heartbeat but is not on a blood thinner.', 'No recent operations, bleeding or head injury.'],
    exam: ['Right facial weakness sparing the forehead.', 'Right arm drift and weak grip, right leg weaker.', 'Expressive dysphasia, follows commands.', 'NIHSS about 9.'],
    timeline: ['0 to 5 min: glucose, stroke team, urgent CT and CT angiogram.', 'CT: no bleed; CTA: left M1 occlusion. Thrombolysis decision and thrombectomy referral.', 'If no decision by about 15 minutes, press Worse: GCS 11, more weakness.'],
    fix: {}
  },
  AM022: {
    story: '{Name} has epilepsy and missed {his} medicines for two days after a pharmacy change. {He} has been in convulsive status epilepticus for over 15 minutes. Follow the status algorithm: benzodiazepine twice, then a second-line drug, then RSI if still fitting.',
    says: ['Fitting: no speech.', 'Carer on the phone: missed two days of tablets, rescue midazolam was not with {him}.', 'Usually fits stop in 2 minutes.', 'No alcohol, no drugs.'],
    exam: ['Generalised tonic-clonic seizure, eyes deviated to the left.', 'Tongue bitten, incontinent.', 'Cyanosed around the lips, sonorous breathing.', 'No sign of head injury.'],
    timeline: ['0 to 5 min: airway, oxygen, glucose, IV lorazepam (repeat after 5 minutes).', 'If still fitting at 10 minutes, second-line (levetiracetam, phenytoin or valproate).', 'If still fitting at 20 minutes, or if the airway is lost, RSI. Press Better when the seizure stops.'],
    fix: {}
  },
  AM023: {
    story: '{Name} has complete heart block with a slow broad escape rhythm and Stokes-Adams attacks. Atropine should not be given (RCUK 2025: broad-complex high-degree block, where it is ineffective and may worsen the block); transcutaneous pacing, an isoprenaline or adrenaline infusion and a call for transvenous pacing are needed.',
    says: ['"I just went down without warning."', 'Dizzy and breathless on standing.', 'No chest pain.', 'On clopidogrel after a TIA.'],
    exam: ['Pale, alert, cool hands.', 'Slow regular pulse, cannon a waves in the JVP.', 'Variable first heart sound.', 'Chest clear.'],
    timeline: ['0 to 3 min: pads on, recognise broad-complex complete heart block, no atropine, start pacing or an infusion.', 'At about 4 minutes press Worse: rate 25, BP 60, drowsy (another Stokes-Adams attack).', 'With pacing or an infusion, press Better; ends with a cardiology referral.'],
    fix: {}
  },
  AM024: {
    story: '{Name} had an anterior MI years ago; scar-related VT has started. {He} has adverse features (hypotension, chest pain), so the treatment is synchronised DC cardioversion under sedation, then amiodarone.',
    says: ['"My heart\'s racing and my chest is tight."', 'Came on suddenly an hour ago.', 'Has had stents.', 'Feels faint.'],
    exam: ['Pale, sweaty, alert.', 'Fast regular pulse, BP 90 systolic.', 'Chest clear, no murmur.', 'Sternotomy scar absent.'],
    timeline: ['0 to 3 min: 12-lead ECG (regular broad complex tachycardia), pads on, recognise adverse features.', 'If not cardioverted by about 8 minutes, press Worse: BP 70 then pulseless VT.', 'After a synchronised shock, sinus rhythm. Load amiodarone.'],
    fix: {}
  },
  AM025: {
    story: '{Name} has a re-entrant supraventricular tachycardia without adverse features. Vagal manoeuvres (modified Valsalva) and then adenosine 6, 12 and 18 mg are the steps.',
    says: ['"It came on all of a sudden, like a switch."', 'Has had short episodes before that stopped by themselves.', 'Two energy drinks today.', 'No chest pain, slightly light-headed.'],
    exam: ['Anxious, well perfused.', 'Regular pulse too fast to count.', 'BP 110 systolic.', 'Chest clear.'],
    timeline: ['0 to 3 min: monitor, 12-lead (regular narrow complex at 190).', 'Modified Valsalva fails. Adenosine 6 mg: brief pause showing nothing, then back.', 'Adenosine 12 mg: reverts to sinus. Press Better if the team has warned the patient about how adenosine feels.'],
    fix: {}
  },
  AM026: {
    story: '{Name} has anaphylaxis to a bee sting with airway swelling, wheeze and shock. IM adrenaline is the first drug and is repeated after 5 minutes; refractory anaphylaxis needs an adrenaline infusion.',
    says: ['Hoarse: "My throat\'s closing."', 'Never reacted to a sting before.', 'No adrenaline pen.', 'Feels faint.'],
    exam: ['Widespread urticaria, lip and eyelid swelling.', 'Hoarse voice, mild stridor, widespread wheeze.', 'Pale, clammy, weak fast pulse.', 'Sting still in the neck.'],
    timeline: ['0 to 2 min: lie flat, IM adrenaline 500 micrograms, high-flow oxygen.', 'If no adrenaline by 3 minutes, press Worse: stridor worse, BP 65.', 'After two IM doses and fluids, press Better. If the team stalls after two doses, refractory: adrenaline infusion.'],
    fix: {}
  },
  AM027: {
    story: '{Name} has a type A aortic dissection. The blood pressure differs between the arms. Antiplatelets and thrombolysis would be dangerous. {He} needs analgesia, blood pressure control to a systolic of 100 to 120, a CT aorta and the cardiothoracic surgeons.',
    says: ['"It\'s ripping through to my back."', 'Started lifting a suitcase.', 'High blood pressure, not good with tablets.', 'Was told {he} had a "funny valve" as a child.'],
    exam: ['Sweaty, distressed.', 'BP right 190/100, left 162/90.', 'Early diastolic murmur at the left sternal edge.', 'Femoral pulses present.'],
    timeline: ['0 to 5 min: analgesia, BP in both arms, ECG, CT aorta.', 'If heparin, aspirin or thrombolysis is given, press Worse.', 'With labetalol and analgesia press Better; CT shows a type A dissection; refer to cardiothoracics.'],
    fix: {}
  },
  AM028: {
    story: '{Name} has severe hyponatraemia (sodium 112) from a thiazide and drinking lots of water. {He} is confused and vomiting, which is severe; hypertonic saline (150 mL 2.7% or 3% over 20 minutes) is indicated, with limits on how fast sodium rises.',
    says: ['Confused, repeats questions.', 'Started a water tablet three weeks ago.', 'Drinking lots of water because of the heat.', 'Headache and feeling sick.'],
    exam: ['Confused, GCS 11, no focal neurology.', 'Moist mucous membranes, no oedema.', 'Mild tremor.', 'Euvolaemic.'],
    timeline: ['0 to 5 min: gas shows Na 112. Stop the thiazide.', 'If hypertonic saline is not given by about 10 minutes, press Worse: a seizure.', 'After one bolus press Better (GCS 13). Recheck sodium; aim for a rise of no more than 10 mmol/L in 24 hours.'],
    fix: {}
  },
  AM029: {
    story: '{Name} has ascending cholangitis from a stone in the common bile duct: fever, jaundice and right upper quadrant pain. {He} is septic and needs fluids, antibiotics and urgent biliary drainage (ERCP).',
    says: ['"Pain under my ribs on the right, and I keep shaking."', 'Wee is dark like tea, eyes are yellow.', 'Known gallstones, waiting for an operation.', 'No allergies.'],
    exam: ['Jaundiced, rigors.', 'Tender right upper quadrant, Murphy\'s sign positive.', 'Warm peripheries, cap refill 3 seconds.', 'No peritonism.'],
    timeline: ['0 to 5 min: sepsis bundle: cultures, antibiotics, fluids, lactate.', 'If antibiotics are not given by about 10 minutes, press Worse (BP 80).', 'With treatment, press Better; ends with a surgical and gastroenterology plan for ERCP.'],
    fix: {}
  },
  AM030: {
    story: '{Name} has a right lower lobe pneumonia not responding to oral amoxicillin, now with type 1 respiratory failure. CURB-65 is 1 to 2 depending on age. {He} needs oxygen, IV antibiotics, fluids and a decision on where {he} goes.',
    says: ['"I can\'t walk across the car park without stopping."', 'Coughing rusty phlegm for a week.', 'Sharp pain on the right when breathing in.', 'Smokes 15 a day.'],
    exam: ['Breathless at rest, flushed.', 'Dull to percussion and bronchial breathing at the right base.', 'Tachycardic, BP normal.', 'Alert and orientated.'],
    timeline: ['0 to 5 min: oxygen to 94 to 98%, chest X-ray (right lower lobe consolidation), cultures, antibiotics.', 'If oxygen is not started by about 5 minutes, press Worse: SpO2 84%.', 'With treatment, press Better.'],
    fix: {}
  },
  AM031: {
    story: '{Name} has Marfan syndrome and a right tension pneumothorax. {He} is in obstructive shock. The treatment is immediate decompression (needle or finger thoracostomy) then a chest drain, not an X-ray first.',
    says: ['"I can\'t breathe, my right side hurts."', 'Came on suddenly at the computer.', 'Had a small "lung collapse" two years ago.', 'On losartan for {his} aorta.'],
    exam: ['Tall, thin, long fingers.', 'Absent breath sounds and hyper-resonance on the right.', 'Trachea deviated to the left, distended neck veins.', 'Weak fast pulse, cyanosed.'],
    timeline: ['0 to 2 min: oxygen, recognise tension pneumothorax clinically.', 'If not decompressed by about 3 minutes, press Worse, then PEA arrest at about 5 minutes.', 'After decompression press Better (rush of air). Then a chest drain.'],
    fix: {}
  },
  AM032: {
    story: '{Name} has long-standing hypothyroidism and stopped levothyroxine months ago. {He} is in myxoedema coma: hypothermia, bradycardia, hypotension, hyponatraemia and a high CO2. {He} needs warming, hydrocortisone before thyroid hormone, IV liothyronine and support.',
    says: ['Slow, quiet speech; drifts off.', 'Cannot remember the last time {he} took tablets.', 'Feels "so cold, so tired".', 'Neighbour says the house was freezing.'],
    exam: ['Cold, puffy face, coarse dry skin, thin hair.', 'Slow-relaxing ankle reflexes.', 'Non-pitting oedema of the shins.', 'Bradycardic, soft heart sounds.'],
    timeline: ['0 to 5 min: warming, glucose, gas (pCO2 7.2, Na 124), TFTs sent.', 'If hydrocortisone and thyroid replacement are not planned by about 15 minutes, press Worse (HR 32, BP 75).', 'With treatment and passive rewarming, press Better slowly. Admit to critical care.'],
    fix: {}
  },
  AM033: {
    story: '{Name} has lung cancer with bone metastases and a corrected calcium of 3.8. {He} is dehydrated, confused and in AKI. Fluids first, then a bisphosphonate; stop the thiazide. The ReSPECT form guides escalation.',
    says: ['Drowsy, answers in single words.', 'Spouse: thirsty and constipated for a week, back pain for a month.', 'On a water tablet.', 'Having chemotherapy.'],
    exam: ['Dry mucous membranes, drowsy.', 'Tender over the lower thoracic spine, normal leg power.', 'Abdomen soft, mild generalised tenderness.', 'Chest: reduced air entry at the right apex.'],
    timeline: ['0 to 10 min: bloods (adjusted calcium 3.8, creatinine 168), ECG (short QT).', 'IV 0.9% saline, then zoledronic acid once rehydrated; stop thiazide.', 'Press Better after fluids; discuss with oncology. If no fluids by 15 minutes, press Worse.'],
    fix: {}
  },
  AM034: {
    story: '{Name} has Boerhaave\'s syndrome: an oesophageal rupture after forceful vomiting. Mediastinitis and sepsis follow fast. Nil by mouth, broad-spectrum antibiotics and antifungal, fluids, CT with oral contrast and the upper GI surgeons.',
    says: ['"It ripped in my chest after I was sick."', 'Big night out last night.', 'Hurts more when swallowing.', 'Short of breath.'],
    exam: ['Sweaty, distressed.', 'Surgical emphysema in the neck (crackling).', 'Reduced air entry at the left base.', 'Mediastinal crunch with the heartbeat (Hamman\'s sign).'],
    timeline: ['0 to 5 min: analgesia, ECG (sinus tachycardia), chest X-ray (left effusion, pneumomediastinum).', 'If antibiotics are delayed beyond 15 minutes, press Worse (septic shock).', 'With treatment and a surgical referral, press Better.'],
    fix: {}
  },
  AM035: {
    story: '{Name} has carbon monoxide poisoning: the pulse oximeter reads falsely normal. Carboxyhaemoglobin is 28% on the gas. {He} needs high-flow oxygen until the carboxyhaemoglobin is back to normal (1 to 2%) and the symptoms have gone, and observation for at least 4 hours. The NPIS does not currently recommend hyperbaric oxygen. Ask about intent and about others in the house.',
    says: ['"I\'ve got a thumping headache and feel sick."', 'Was fixing the car in the garage with the door shut.', 'Denies trying to harm {himself}.', 'Lives with family who were out.'],
    exam: ['Flushed, mildly confused, slow to answer.', 'No focal neurology, normal gait when tested.', 'SpO2 100% (falsely reassuring).', 'Chest clear.'],
    timeline: ['0 to 5 min: high-flow oxygen, venous or arterial gas with co-oximetry (COHb 28%).', 'If oxygen is stopped because "sats are 100%", press Worse: GCS 12.', 'Continue oxygen, ECG, troponin; check TOXBASE. Press Better over time.'],
    fix: {}
  },
  AM036: {
    story: '{Name} has serotonin toxicity from sertraline plus tramadol: agitation, clonus and hyperthermia. Stop the drugs, sedate with benzodiazepines, cool, give fluids, and consider cyproheptadine (TOXBASE). Above 39.5 with rigidity, intubation and paralysis may be needed.',
    says: ['Agitated: "I can\'t keep still."', 'Started new tablets for low mood last week.', 'Took a friend\'s tramadol for back pain yesterday.', 'Has had diarrhoea.'],
    exam: ['Agitated, sweating, dilated pupils.', 'Inducible and spontaneous ankle clonus, hyper-reflexia (legs more than arms).', 'Tremor, hot to touch.', 'Bowel sounds hyperactive.'],
    timeline: ['0 to 5 min: benzodiazepine, active cooling, fluids, check CK.', 'If no sedation or cooling by about 8 minutes, press Worse: temp 40.5, rigidity.', 'With treatment, press Better. Discuss cyproheptadine with TOXBASE.'],
    fix: {}
  },
  AM037: {
    story: '{Name} has organophosphate poisoning from sheep dip. The killers are bronchorrhoea, bronchospasm and bradycardia. Atropine is titrated (doubling doses every 5 minutes) until the chest is dry, the heart rate is over 80 and the systolic BP is over 80; give pralidoxime (30 mg/kg IV over 30 minutes, then 8 mg/kg/h) to everyone who needs atropine. Staff need PPE.',
    says: ['Barely able to speak, drooling.', 'Farmhand: found next to an open drum of sheep dip.', 'Vomiting and diarrhoea.', 'Product photo shows an organophosphate.'],
    exam: ['Pinpoint pupils, profuse salivation and sweating.', 'Wheeze and wet crackles throughout.', 'Muscle fasciculations.', 'Bradycardic, hypotensive.'],
    timeline: ['0 to 3 min: PPE, suction, high-flow oxygen, atropine about 3 mg IV, doubling every 5 minutes.', 'If atropine is not given by 5 minutes, press Worse: SpO2 80%, HR 35.', 'When the chest is dry press Better. Pralidoxime, TOXBASE, intensive care.'],
    fix: {}
  },
  AM038: {
    story: '{Name} has Guillain-Barré syndrome after a Campylobacter illness. The weakness is ascending and the danger is respiratory failure: the FVC is falling (1.4 litres). The SpO2 stays normal until late. Needs serial FVC, neurology and an ICU review.',
    says: ['"My legs have gone weak and now my arms."', 'Tingling started in the feet five days ago.', 'Had bad diarrhoea two weeks ago after a barbecue.', 'Breathless lying flat.'],
    exam: ['Symmetrical weakness, legs worse than arms; absent reflexes.', 'Weak neck flexion, weak cough.', 'Glove and stocking sensory change.', 'FVC 1.4 litres (about 20 mL/kg).'],
    timeline: ['0 to 10 min: serial FVC, gas, neurology referral.', 'At about 10 minutes press Worse: FVC 1.0 litre, RR 28, using accessory muscles; needs ICU and intubation.', 'Avoid suxamethonium if intubating.'],
    fix: {}
  },
  AM005: {
    story: '{Name} has taken a large amitriptyline overdose: sodium channel blockade (broad QRS) with anticholinergic features. Sodium bicarbonate is the antidote for a broad QRS, arrhythmia or hypotension; intubate if GCS falls, and avoid acidosis.',
    says: ['Mumbling, drowsy.', 'Partner: up to 56 tablets missing, last seen well three hours ago.', 'Left a note.', 'Drinks most days.'],
    exam: ['Drowsy, GCS 10, dilated pupils, dry flushed skin.', 'Urinary retention.', 'Brisk reflexes, possible myoclonic jerks.', 'Tachycardia, BP 90.'],
    timeline: ['0 to 5 min: ECG (QRS 130, tall R in aVR), gas, bicarbonate 50 mmol 8.4%.', 'At about 5 minutes press Worse: a seizure and QRS 160, BP 75.', 'With bicarbonate and airway care, press Better. Intensive care and mental health assessment later.'],
    fix: {}
  },
  AM006: {
    story: '{Name} has injected heroin and has an opioid overdose with severe respiratory depression. Support breathing with a bag-valve mask first, then titrate naloxone (small IV doses or 400 micrograms IM). Watch for the naloxone wearing off and for a non-cardiogenic pulmonary oedema.',
    says: ['Unresponsive.', 'After naloxone: groggy, then angry and wants to leave.', 'Missed methadone for three days.', 'Hepatitis C.'],
    exam: ['Pinpoint pupils, snoring breathing at 4 a minute.', 'Cyanosed lips.', 'Track marks on both arms.', 'No head injury seen.'],
    timeline: ['0 to 2 min: airway, bag-valve-mask ventilation with oxygen.', 'Naloxone: RR rises to 14 and GCS 14 (press Better).', 'At about 15 minutes, if naloxone was a single dose and no infusion planned, press Worse (it wears off).'],
    fix: {}
  },
  AM007: {
    story: '{Name} took 30 g of paracetamol four hours ago in a single ingestion. {He} looks well. The 4-hour level is above the treatment line, so acetylcysteine is needed. Calculate the weight-based dose, and do a mental health and capacity assessment.',
    says: ['"I took 60 of them after an argument, about 4 hours ago."', 'Nothing else taken, no alcohol.', 'Weight 60 kg.', 'Now regrets it, wants help.'],
    exam: ['Alert, orientated, no jaundice.', 'Abdomen soft, mild right upper quadrant tenderness.', 'Healed superficial scars on the forearm.', 'Obs normal.'],
    timeline: ['0 to 5 min: timed paracetamol level, LFTs, INR, U&E.', 'Paracetamol level 230 mg/L at 4 hours (above the line). Start acetylcysteine (2-bag regimen).', 'Ends with liaison psychiatry referral once medically fit; a mild reaction to acetylcysteine (flushing) can be added.'],
    fix: {}
  },
  AM008: {
    story: '{Name} is alcohol-dependent and stopped drinking two days ago. {He} has delirium tremens with a previous withdrawal seizure. Needs benzodiazepines (front-loaded), IV Pabrinex before glucose, fluids and a quiet environment.',
    says: ['"There are insects on the walls."', 'Normally a litre of vodka a day; stopped two days ago.', 'Had a fit last time.', 'Very frightened.'],
    exam: ['Tremulous, sweating, agitated, visual hallucinations.', 'Disorientated to time and place.', 'No head injury, no neck stiffness.', 'Tachycardic, temperature 38.'],
    timeline: ['0 to 5 min: benzodiazepine (lorazepam or diazepam), Pabrinex, fluids, glucose check.', 'If no benzodiazepine by about 5 minutes, press Worse: a withdrawal seizure.', 'With treatment, press Better. Assess for Wernicke\'s (confusion, ataxia, eye signs).'],
    fix: { gcs: 14 }
  },
  AM009: {
    story: '{Name} has bipolar disorder and stopped lithium and olanzapine six weeks ago. {He} is manic with psychotic features and is threatening. The team needs de-escalation, an offer of oral medicine, then IM rapid tranquillisation if needed, a physical check for organic causes, and the Mental Health Act route.',
    says: ['Pressured speech: "I have a mission, I don\'t need to be here."', 'Has not slept for days.', 'Stopped the tablets because "I am better than ever".', 'No drugs except a bit of cannabis.'],
    exam: ['Pacing, flight of ideas, grandiose.', 'No signs of injury or intoxication.', 'Pupils normal.', 'Obs: HR 110, otherwise normal.'],
    timeline: ['0 to 5 min: de-escalation, offer oral medication.', 'If the team approaches without de-escalation, escalate aggression; IM lorazepam (or promethazine/haloperidol) may be needed.', 'After sedation monitor obs every 15 minutes. Mental health team and AMHP referral.'],
    fix: {}
  }
});
