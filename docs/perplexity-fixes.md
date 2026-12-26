# Fixes for the 26 December 2026 reviews

Covers `docs/perplexity-review-astra.md` (F01 to F15) and `docs/perplexity-security-neon.md` (findings 1 to 10, called S1 to S10 here). Work was done on top of commit `b1785ec`. Nothing has been committed, pushed or deployed.

> **The database rules must be published separately.** `database.rules.json` has changed (S1 and S3). Deploying the site does not publish it. Until the file is pasted into Firebase console → Realtime Database → Rules and published, those two fixes have no effect on the live service.

## Summary

| Result | Findings |
|---|---|
| Fixed | F02 to F15, S4, S7, S8, S10 |
| Fixed in part, with the rest for the owner | S1, S2, S3, S5, S6, S9 |
| Needs an owner decision, nothing changed | F01 |
| Not real | None |

Every finding was confirmed in the code before anything was changed. No doses, thresholds, triage rules or guideline wording were changed.

## Findings

"Sure" is how sure I am that the fault was real and that the change fixes it. Unless another file is named, the tests are in `tests/specs/review-dec26.spec.js`, under the same finding id ("security 4" is S4). Each one was run against the original code, where it failed, and against the fixed code, where it passed.

### Simulator review

| Id | Result | What changed | Files | Test | Sure |
|---|---|---|---|---|---|
| F01 | Owner decision | Nothing: clinical content. See below. | none | none | High that the figures conflict |
| F02 | Fixed | Editing a saved scenario changes only the fields the author changed. Weight, diastolic BP, progression and X-ray findings stay as they were. | `data/screens/setup.js` | F02 | High |
| F03 | Fixed | A device scenario that differs from the account's version is kept on the device and named, with a new **Add as copies** button. | `data/auth.js`, `data/screens/setup.js` | F03 | High |
| F04 | Fixed | Only a run whose controller has been opened is stored for resuming, so reading a briefing no longer replaces it. | `index.html`, `data/engine.js`, `data/engine-sync.js` | F04 | High |
| F05 | Fixed | Resume keeps what was given before START, and the change each treatment made, so it comes off cleanly. Shocks given before START are kept too. | `data/engine.js`, `data/engine-sync.js`, `data/engine-defib.js` | F05 (two tests) | High for bag-mask ventilation and shocks, medium for every other treatment |
| F06 | Fixed | Undo cancels the delayed effects of that dose only. It also removes the surge modelled after 1 mg IV adrenaline in a patient with a pulse. | `data/engine.js`, `data/engine-reducers.js` | F06 (two tests) | High |
| F07 | Fixed | A dose taken back no longer counts towards the next stage. | `data/screens/stages.js` | F07 | High for doses; see the limits below |
| F08 | Fixed | A dose taken back leaves the arrest bar and the CPR feedback. Its log line stays, marked "(taken back)". | `data/engine.js`, `data/engine-reducers.js`, `data/cprmetrics.js` | F08 | High |
| F09 | Fixed | A save confirmed late clears the Builder only if nothing has been typed since. Otherwise it says the newer text is not saved yet. | `data/screens/setup.js` | F09 | High |
| F10 | Fixed | What is in the Builder is kept in the tab while Google sign-in uses the same window, then put back. | `data/auth.js`, `data/screens/setup.js` | F10 | High in the test; medium with real Google sign-in, which was not tested |
| F11 | Fixed | Editing a scenario imported under its own id updates it instead of adding a second one. | `data/screens/setup.js` | F11 | High |
| F12 | Fixed | An update that cannot store an essential file is not installed, so the working offline copy stays. A missing picture or guide does not block it. | `sw-shared.js` | F12 | High |
| F13 | Fixed | A blood gas on the analyser is kept over a reload and arrives when it was due, or at once if that time has passed. | `data/engine.js`, `data/engine-sync.js` | F13 | High |
| F14 | Fixed | The rhythm set for the next shock, and the time of the last shock (including 00:00), survive a reload. | `data/engine-reducers.js`, `data/engine-sync.js` | F14 | High |
| F15 | Fixed | On phones, adrenaline and amiodarone have their own row in the arrest bar. | `data/screens/livesim.js` | F15 at 320 and 360 px | High |

### Security review

| Id | Result | What changed | Files | Test | Sure |
|---|---|---|---|---|---|
| S1 | Part fixed, **publish rules** | An account can record only the email address it signed in with. | `database.rules.json` | `tests/rules/rules.test.mjs`, `tests/specs/rules.spec.js` | High |
| S2 | Part fixed | The feedback form now says that anyone with the session code can see the answers. Access itself is unchanged. | `data/screens/runaids.js` | security 2 | High for the wording |
| S3 | Part fixed, **publish rules** | Access requests accept only the four known course keys and a time. The two profile dates have a length limit. | `database.rules.json`, `README.md` | `tests/rules/rules.test.mjs`, `tests/specs/rules.spec.js` | High for these fields |
| S4 | Fixed | `docs/` and `test-results/` are left out of the published site and the offline copy. | `scripts/build.mjs` | security 4 | High |
| S5 | Part fixed | Signing out clears debrief notes, team ratings and stored course images. The team code is put aside and returns only when the same account signs in. | `data/auth.js`, `data/screens/teamlib.js` | security 5 (not the course image store) | High |
| S6 | Part fixed | The account deletion page now lists scenarios shared to a team library. | `delete-account.html` | security 6 | High |
| S7 | Fixed | A course image leaves the session when results are cleared or the controller disappears. | `data/screens/markscheme.js`, `data/screens/livesim.js`, `data/screens/invresults.js` | `tests/specs/course-scenarios.spec.js`, "course images" | High for clearing and closing; medium for re-arming after a dropped connection, which has no test |
| S8 | Fixed | A link in a scenario is clickable only if it is an ordinary web address. | `data/generators.js`, `data/screens/setup.js`, `data/screens/scenarioview.js`, `data/screens/livesim.js` | security 8 | High |
| S9 | Part fixed | Added HTTPS-only (HSTS), blocked camera, microphone, location, payment and USB, and added three content security rules. | `netlify.toml` | security 9 | High for the settings; medium for the live site, as Netlify itself was not tested |
| S10 | Fixed | The defib font is served from this site, with its licence, so nothing is requested from Google Fonts. | `defib/device.css`, `defib/fonts/` | security 10 | High |

## Decisions for the owner

1. **F01, clinical.** In PT008 (infant head injury) the brief gives 2.5 mg buccal midazolam, the button says 10 mg and the log records 2.4 mg. Please decide the intended dose and its basis. All three should then agree.
2. **S1.** Should a new email account have to verify its address before asking for course access? Anyone can still register an address they do not own, and choose any display name. Until this is settled, confirm who someone is before granting access.
3. **S2.** Anyone with a session code can still read, change or delete that session. Closing this needs an owner for each session and anonymous sign-in on every screen.
4. **S3.** Limits on the size and number of saved scenarios, team-library entries and sessions, and when to enforce App Check.
5. **S5.** Session plans and logged issues stay on the device after sign-out, because they may be the only copy. Should they be cleared too?
6. **S6.** Whether an administrator can remove team-library scenarios, how a team code is withdrawn, and how to find one person's shared scenarios when deleting an account.
7. **S9.** A strict script policy needs the inline scripts moved into files. Extending HTTPS-only to subdomains needs a check that every subdomain uses HTTPS.
8. **F04.** Should opening a new scenario ask first if an unfinished run is waiting? At present, opening the new run's controller replaces it.

## Limits and side effects

- **F05:** effects already counting down when the page reloads (for example a sugammadex reversal) are still lost, as before.
- **F07:** taking off a continuous treatment, such as oxygen, does not remove its "given" event. A stage already reached is not reversed.
- **S3:** a new course now needs its key added under `requestedAccess` in the rules, and the rules published, before its request button works. The README says so, and a test fails if the key is missing.
- **S5:** debrief notes not yet printed or downloaded are lost at sign-out.
- **S9:** once a browser has seen the HTTPS-only setting, it refuses plain HTTP for this address for a year.

## Final test and build results

| Check | Result |
|---|---|
| Site build (`npm run build`) | Passed |
| Full browser suite, desktop (583 tests) | 568 passed, 15 failed |
| Those 15, rerun one at a time on the fixed code | All passed |
| Database rules tests (23) in the Realtime Database emulator | All passed. The two new ones fail against the original rules. |
| Objective checker | Passed: 271 scenarios, 628 objectives |
| Session clean-up self-test | Passed |

**The full suite did not pass in a single run.** The 15 failures were in the ventilator, linked-screen, resume and debrief tests. Other projects' jobs were using the same machine heavily at the time. I am fairly sure these were timing failures, because all 15 passed when rerun one at a time. A run of the original code, stopped at about 340 of 558 tests, also failed nine tests in the same ventilator and linked-screen files. A clean run in GitHub Actions before merging would settle it.

**How the tests were run:** in the Chromium already installed on this machine, not the version the project pins. The rules tests ran against the emulator directly rather than through `npm test`, because the pinned Firebase tools need a newer Java than this machine has.

**Not run:** the iPad (WebKit) tests, as that browser is not installed here; the end-to-end tests against the emulator (`npm run e2e`); and the Android build.

**Font licence:** `defib/fonts/OFL.txt` includes the font maker's published contact address, because the licence notice has to be kept with the font.
