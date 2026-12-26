# EM Evidence Sim: functional review

| ID | Finding | Severity | Confidence |
|---|---|---|---|
| F01 | Infant seizure case shows three different buccal midazolam doses | High | High |
| F02 | A title-only edit overwrites patient details and instructor notes | High | High |
| F03 | Moving scenarios to an account can delete a different local version | High | High |
| F04 | Viewing a briefing can overwrite the recoverable run | High | High |
| F05 | Resume leaves bag-mask ventilation and respiratory rate out of step | High | High |
| F06 | An undone adenosine dose can still convert SVT | High | High |
| F07 | An undone benzodiazepine still ends the simulated seizure | High | High |
| F08 | Undo leaves adrenaline on the arrest bar and in CPR feedback | Medium | High |
| F09 | A delayed save clears newer Builder edits | Medium | High |
| F10 | Google sign-in after a blocked pop-up discards the draft without warning | Medium | High |
| F11 | Editing an imported ID can create a second scenario | Medium | High |
| F12 | A partial offline update replaces a working cache | Medium | High |
| F13 | Resume loses a blood gas already sent for analysis | Medium | High |
| F14 | Resume loses the next-shock override and the last shock time | Medium | High |
| F15 | Adrenaline and amiodarone labels overlap on narrow phones | Medium | High |

Reviewed 26 December 2026 at revision `41d3eb8`. **15 findings: seven high and eight medium.** The first fixes I would prioritise are the conflicting dose displays, the destructive scenario saves and the loss of a previous run during a briefing. Severity reflects the impact on a teaching session or saved work, not an assessment of clinical harm. Confidence describes the evidence for the stated behaviour, not how often it occurs.

## What was tested

The local build passed, including all seven generated device-page checks. The objective checker passed for **271 scenarios and 628 objectives**. All **86 selected existing Playwright tests passed**: 79 covering simulation, patient screens, offline use, scenarios, recovery, feedback and layout, plus seven sign-in checks. This was a subset, not the full suite.

I used the root and test lock files, the existing Chrome installation, a local server and the repository's fake or disconnected Firebase implementations. The test build substituted placeholders for keys and personal email addresses during copying; it was not a byte-for-byte production build. No live services were tested. Additional local reproductions used the controller UI, the same simulation engine hooks as the repository tests, synthetic records and, where noted, controlled timing or simulated failures. File references are to the original source, not the generated build.

## Scenario content and saved work

### F01. Infant seizure case shows three different buccal midazolam doses

**Severity: high. Confidence: high.** `data/scenarios.js:602-619,669-675`; `data/interventions.js:353`; `data/screens/livesim.js:1053-1072`; `data/engine.js:787-794`; `data/engine-model.js:994-997,1044-1048`.

**Reproduce:** Load PT008, the infant head injury scenario. The brief specifies 8 kg and 2.5 mg buccal midazolam. The recommended action button reads “Midazolam Buccal (10 mg)”. Pressing it logged 2.4 mg. The button uses the fixed label while the log uses a weight-based calculation. This is an internal contradiction, not a judgement about which regimen is correct.

**Suggested fix:** Have the clinical author resolve the intended dose and basis for this case. Use one patient-specific value for the brief, button and record, or clearly distinguish alternatives and record the one chosen. Test all three surfaces together.

### F02. A title-only edit overwrites patient details and instructor notes

**Severity: high. Confidence: high.** `data/screens/setup.js:197-199,209-240,285-335`; `data/auth.js:537-542`.

**Reproduce:** In My scenarios, edit a saved `CUST_17` case for an eight-year-old with a specified weight of 30 kg, BP 100/53, bespoke instructor progression and chest X-ray findings. Change only its title and save. The stored record now had a weight of 26 kg, BP 100/65, progression “Custom Scenario” and X-ray “Unremarkable”. The Builder replaces whole fields with defaults, copies back only missing top-level keys and saves the entire result.

**Suggested fix:** Start edits from the original record and patch only fields the author changed, including nested fields. Preserve explicit weight and observations unless the author chooses to recalculate them. Add a round-trip test in which only the title may differ, apart from save metadata.

### F03. Moving scenarios to an account can delete a different local version

**Severity: high. Confidence: high.** `data/screens/setup.js:177-189,856-867`; `data/auth.js:544-562,569-577`.

**Reproduce:** Put a case in the account and a different version with the same ID in the old on-device list. Select **Add to my account**. The batch skips the ID without comparing content, resolves successfully with zero additions, then clears the whole local list. In the test, only the account version remained and the local storage entry was gone.

**Suggested fix:** Distinguish identical duplicates from conflicts. Keep conflicting records locally and offer a comparison or a copy with a new ID. Remove only records confirmed saved or identical.

### F04. Viewing a briefing can overwrite the recoverable run

**Severity: high. Confidence: high.** `index.html:408-415,516-533,601-603`; `data/engine-sync.js:735-747,785-791`; `data/screens/index.js:14-16`.

**Reproduce:** Start Quick Sim, allow a snapshot to save, go Back, then load Trauma → Gunshot Wound (Thigh). Stay on the briefing for more than five seconds without starting it. Choose **Back to Setup**. Resume now offered the gunshot case at time zero with one log entry instead of the previous run. Logging the pre-applied tourniquet makes the briefing eligible for the single recovery slot. Back resets the engine but does not undo the write.

**Suggested fix:** Keep briefing previews separate from the current run. Make a case eligible for recovery only after the facilitator opens its live controller, and confirm before replacing an unfinished run. Do not use a non-empty log as the eligibility test.

### F09. A delayed save clears newer Builder edits

**Severity: medium. Confidence: high.** `data/screens/setup.js:201-208,343-360,892,968-972`.

**Reproduce:** Delay the save acknowledgement, save “First revision”, then change the still-editable title to “Second revision” before the first save completes. Release the acknowledgement. The list opens, only “First revision” is stored and reopening Builder gives a blank title. I controlled the save promise locally. The success callback unconditionally resets the form, even after the ten-second timeout permits another save.

**Suggested fix:** Associate each save with a draft ID and revision. Clear the form only if that same revision is still open and unchanged; otherwise retain the newer draft and report which revision was saved.

### F10. Google sign-in after a blocked pop-up discards the draft without warning

**Severity: medium. Confidence: high.** `data/screens/setup.js:60,103,975-989`; `data/auth.js:416-438,446-447,760-762,773-777`; `tests/fake-auth.js:32-50`.

**Reproduce:** In a normal browser, enter an unsaved Builder title, sign in from the save prompt, simulate a blocked Google pop-up and select **Sign in with Google in this window**. The fake redirect signed in successfully, but the title was blank on returning to Builder. The warning about losing unsaved work is conditional on installed-app mode; the browser fallback also navigates away.

**Suggested fix:** Preserve the draft and return view across same-window sign-in, then clear the temporary copy after restoration or deliberate discard. If recovery is unavailable, warn before leaving and offer the non-navigating sign-in option.

### F11. Editing an imported ID can create a second scenario

**Severity: medium. Confidence: high.** `data/screens/setup.js:151-158,209-212,251-263,301-303,333-335,886-889`; `data/auth.js:508-512,546-562`.

**Reproduce:** Use a saved scenario with a valid imported ID such as `case17`. Edit its title and save. Although the banner says “Saving updates it”, the original remained and a new `CUST_` record appeared. Its unexposed evolution field was also missing. The importer keeps valid IDs, but the Builder retains only IDs starting with `CUST_` and copies original fields only when the IDs match.

**Suggested fix:** Track whether the source is an existing account record or a template. Retain the account record's actual ID for edits, and generate a new ID only for a new case or an explicit copy.

## Simulation, corrections and recovery

### F05. Resume leaves bag-mask ventilation and respiratory rate out of step

**Severity: high. Confidence: high.** `data/engine.js:141-155,177-181,302-320,1294-1313,2024-2033`; `data/engine-sync.js:744-785`; `data/engine-reducers.js:144-147,701-702`.

**Reproduce:** Set Quick Sim respiratory rate to 30. Start, apply Bag-Valve-Mask, wait for the snapshot, reload, resume, press START and remove the mask. The rate stayed at 14; the same sequence without reloading restored 30. In a second run, applying the mask before START and reloading after the snapshot left it marked active but the rate stayed at 30 even after START. Recovery restores the active equipment and observations but clears both the pending effect and the information needed to reverse an applied effect.

**Suggested fix:** Store whether each intervention is set-up only, pending or applied, with its reversible changes. Restore that information without applying the dose or logging the action twice. Test both sides of START against an uninterrupted run.

### F06. An undone adenosine dose can still convert SVT

**Severity: high. Confidence: high.** `data/engine.js:157-175,1102-1120,2178-2184`; `data/engine-defib.js:343-362`; `data/screens/livesim.js:1016-1027`.

**Reproduce:** In a running SVT simulation, give adenosine and immediately undo it. In a local engine test with the random outcome fixed to select conversion, the count fell to zero but the rhythm still converted to sinus rhythm about 12 simulated seconds later. The conversion callback checks the run and rhythm, not whether the dose was withdrawn. Undo removes the drug entry but not its timer.

**Suggested fix:** Give each dose a unique ID. Cancel its outstanding callbacks on Undo and check the ID is still valid before applying delayed effects. Confirm that undoing a second dose does not cancel the first.

### F07. An undone benzodiazepine still ends the simulated seizure

**Severity: high. Confidence: high.** `data/screens/stages.js:63-75,166-190`; `data/scenarios.js:705-722`; `data/screens/livesim.js:1021-1027`; `data/engine-reducers.js:1166-1179`.

**Reproduce:** In PT008, reach Generalised seizure, press buccal midazolam once, then press Undo before the stage changes. Advance the simulation by just over two minutes without giving another benzodiazepine. The count was zero but the stage changed to Post-ictal. The stage runner appends drug events on count increases and never retracts them on correction. This is a future transition, not a request to reverse a stage already reached.

**Suggested fix:** Link stage events to the specific administration. Retract corrected events before evaluating pending triggers and persist the corrected history. Test an undone first dose followed by a later valid dose.

### F08. Undo leaves adrenaline on the arrest bar and in CPR feedback

**Severity: medium. Confidence: high.** `data/engine-reducers.js:1021-1024,1166-1179`; `data/screens/livesim.js:1021-1027,1421-1434`; `data/cprmetrics.js:82-88,100-102`; `data/screens/debrief.js:454,815`.

**Reproduce:** In a library scenario, trigger VF, give adrenaline from the arrest bar and immediately press Undo. The intervention count returned to zero, but the bar still showed one dose and elapsed time. The CPR calculation used by the debrief also returned one dose. The arrest timestamps and the original administration log survive independently of the count.

**Suggested fix:** Retain the original log for review but mark the specific dose as withdrawn. Derive the arrest bar, first-dose time and CPR feedback from the same list of doses, excluding withdrawn entries.

### F13. Resume loses a blood gas already sent for analysis

**Severity: medium. Confidence: high.** `data/engine.js:1659-1708`; `data/engine-sync.js:744-785`; `data/engine-reducers.js:515,1204-1209`.

**Reproduce:** Send a VBG with the two-minute delay, let a recovery snapshot save and reload before the result is due. Resume kept the “sample sent” log, but the gas was no longer waiting. The sampled result and timer exist only in memory, and the app clears pending indicators on mount. A new sample can reflect a different patient state.

**Suggested fix:** Save the sampled result, target screen, due time and run ID together. On recovery, reschedule or release it once if overdue. If the result cannot be recovered, show an explicit cancellation rather than leaving a promise in the log.

### F14. Resume loses the next-shock override and the last shock time

**Severity: medium. Confidence: high.** `data/engine-defib.js:219-222,434-438`; `data/engine-sync.js:768-771`; `data/engine-reducers.js:687-694,840-844`; `data/screens/livesim.js:1428-1430,2145-2155`.

**Reproduce:** Keep a patient in VF after one shock, select Asystole for the next shock and allow a snapshot to save. Reload and resume. The test kept the one-shock count but lost both the last shock time (14 simulated seconds) and the pending Asystole override. The snapshot omits the queued rhythm, and the restore code reconstructs the arrest record without its saved last shock time. The next shock falls back to the model.

**Suggested fix:** Persist the pending rhythm and restore it after checking it against the available rhythms. Restore the arrest's last shock time, including a valid zero, and test that the override is consumed exactly once.

## Offline use and phone layout

### F12. A partial offline update replaces a working cache

**Severity: medium. Confidence: high.** `sw-shared.js:17-30,42-53`; `scripts/build.mjs:231-236`; `index.html:203-206`.

**Reproduce:** In a local test of the actual worker handlers with an in-memory cache, start with a complete old cache and make the new cache's request for `data/engine.js` fail. Installation still resolved, activation deleted the old cache, and the next offline engine request returned HTTP 503. Each individual failure is swallowed, even for scripts required to start the simulation. The existing offline tests cover a successful first visit, not an interrupted update.

**Suggested fix:** Separate essential files from optional media. Reject installation if an essential file fails, keep the last complete version available and only retire it once its replacement is complete. Add an interrupted-update test.

### F15. Adrenaline and amiodarone labels overlap on narrow phones

**Severity: medium. Confidence: high.** `data/screens/livesim.js:1419-1438,1739`.

**Reproduce:** Open a library scenario in portrait, trigger VF and inspect the five-column arrest bar. In Chrome with mobile touch emulation, the text rectangles for Adrenaline and Amiodarone overlapped by about 14 CSS pixels at 360 × 640 and 22 pixels at 320 × 640. The labels share the same vertical position and overflow their buttons. The row itself fits, so a page-width check alone misses it.

**Suggested fix:** Use a second row for the drug controls on narrow screens. Keep the names legible and test the text rectangles as well as the tap targets at both widths.

## Areas not checked

- **Security and privacy:** No vulnerability discovery, Firebase access-control or rules audit, XSS or injection testing, or privacy-leak assessment. This report is not security assurance.
- **Live infrastructure:** No production traffic, real account sign-in, multi-device Firebase session, emulator rules suite, production deployment or live Google redirect. The sign-in results describe the local fake provider.
- **Payments:** No checkout, charge or webhook was tested. The app explicitly describes payments as unconnected in `data/auth.js:650-675`; this is not counted as a defect.
- **Devices and coverage:** No physical Android handset, installed Android wrapper, iOS/WebKit run, full browser suite or exhaustive review of every simulator and scenario. Phone measurements were taken in Chrome emulation.
- **Clinical validation:** No independent review of doses, guidelines or physiological models. The dose finding compares the app's own brief, control and recorded action.
