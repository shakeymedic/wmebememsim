# Fixes for the end-to-end findings of 26 December 2026

Covers `docs/perplexity-e2e-findings.md` (E01 to E07), on top of commit `5aefe60`. Nothing has been committed, pushed or deployed. No clinical content, dose, threshold, triage rule or guideline wording was changed, and no database rules were changed.

**All seven findings were real and all seven are fixed.** None needed a product decision or a rules change.

## Findings

"Failed before" means the lasting test was run against a build of the original code and failed there, then passed against the fixed build. Each finding was also reproduced on the original build with `tests/e2e-explore/run.cjs`, at phone and desktop size, before anything was changed. Unless another file is named, tests are in `tests/specs/e2e-findings-dec26.spec.js`, under the finding's id.

| Id | Result | What changed | Files | Test | Failed before | How sure |
|---|---|---|---|---|---|---|
| E01 | Fixed | Each controller tab now keeps its own copy of its run, so a reload offers that tab's run. A new tab is no longer offered a run that is still open in another tab. Finishing one run leaves the other tab's alone. A run whose tab was closed is still offered. | `data/engine-sync.js`, `index.html`, `data/screens/index.js`, `data/auth.js` | E01 (three tests) | Yes, all three (note 1) | High |
| E02 | Fixed | A difficulty that is not text shows no badge instead of crashing the list. Edit opens it as Intermediate, and Delete works. This also rescues an account that already holds such a scenario. | `data/screens/setup.js` | E02 | Yes | High |
| E03 | Fixed | The app now stores the defib and ventilator pages when it is first opened online, so either can be shown offline on first use. Offline, each page uses its own stored copy before the app's. | `scripts/build.mjs`, `sw-shared.js` | `tests/specs/offline.spec.js`, "before their first use" | Yes | High |
| E04 | Fixed | The run is also saved as the page is reloaded, closed or hidden, not only every 5 seconds. | `data/engine-sync.js` | E04 | Yes | High for a reload; medium for a phone or tablet closing the app in the background |
| E05 | Fixed | Saving a title over 200 characters is refused, with its length and the limit. The full title stays in the box to be shortened. | `data/screens/setup.js`, `data/auth.js` | E05 | Yes | High |
| E06 | Fixed | A changed Builder form is kept in that tab when the page is left, and put back on return. It uses the store already there for Google sign-in. An untouched form is not kept, nor is one left after signing out. | `data/screens/setup.js` | E06 (two tests) | First test yes; second no (note 2) | High in Chromium, medium in Safari and Firefox |
| E07 | Fixed | A title of only spaces gets the same "Please add a title" message as an empty one. | `data/screens/setup.js` | E07 | Yes | High |

1. All three E01 tests stop on the original build at the same early check: a new tab was offered the run still open in the first. The exact fault reported (tab A resuming tab B's Defib Sim) was confirmed separately with the `recovery` journey, before and after.
2. The second E06 test guards against side effects of the fix (an untouched form, and signing out), so it passes on both builds.

`README.md` has two short additions, on offline devices and on resuming.

## The original journeys, run again

The seven failing journeys were replayed on the fixed build, twice at each size, from a scratch copy so that the original evidence was not overwritten. The other 12 were not replayed.

| Journey | Before | After |
|---|---|---|
| `recovery` (E01) | Tab A resumed tab B's Defib Sim, same run id | Tab A resumes its own run |
| `importcase` (E02) | List crashed, and again on reopening | List works, no script errors |
| `offlineDevices` (E03) | App loading screen in both frames | Both devices shown |
| `recentnote` (E04) | Second note lost | Both notes kept |
| `longtitle` (E05) | 205 characters entered, 200 stored | Stops at the save, because the app now refuses it |
| `browserback` (E06) | Draft lost | Draft restored |
| `whitespace` (E07) | Blank briefing opened | Stops at the briefing, because the app now refuses it |

The script now reports `longtitle` and `whitespace` as stopped. That is expected: each waits for the faulty behaviour.

## Full checks

| Check | Result |
|---|---|
| Build (`npm run build`) | Passed |
| Browser tests, desktop project, fixed build | **593 of 593 passed**, including 10 new ones |
| Same suite, original build, for comparison | 582 of 583 passed (note 3) |
| Session clean-up self-test, objectives check | Passed |
| Type check, separate unit tests | The project has neither |
| iPad tests (`ipad.spec.js`) | **Not run**: they need WebKit, which is not installed here |
| Rules tests and emulator end-to-end tests | **Not run**: the emulator tools need Java 25 and this machine has 21. `database.rules.json` is unchanged |

The browser tests ran with the Playwright 1.63 already on this machine, using its default Chromium with no launch options, from a scratch copy of the repository. The project pins Playwright 1.56.1, whose browser is not installed here. GitHub's checks will use the pinned version, and will also run the iPad, rules and emulator tests.

3. The one failure on the original build was the ventilator "mucus plugging" test in `vent.spec.js`. It passed twice when repeated alone on that same build, and passed on the fixed build, so it looks like a timing fault on a busy machine rather than an app fault (medium confidence).

## Worth knowing

- **Larger first download (E03).** The app's offline store grows by about 2.1 MB before compression, nearly all of it the eight ventilator and anaesthetic machine pages. If one of those pages or scripts cannot be fetched, that install fails and is tried again later, as for the app's other pages.
- **What can still be lost (E04).** A crash or power cut can still lose up to 5 seconds.
- **Imported titles (related to E05, not changed).** A title over 200 characters in an imported JSON file is still cut without a message. Allowing longer titles would need a database rules change.
- **When a draft is kept (E06).** Only if the Builder is the screen showing when the page is left. A draft behind another screen, such as Saved, is still lost.
- **Browsers slow down hidden tabs (E01).** If a controller tab has been hidden for several minutes, a brand new tab may still be offered its run, as before. Reloading either tab still gives the right run.
- **Shared computers (E01, E06).** Signing out makes every tab ignore the runs and drafts it had kept.

`tests/e2e-explore/` is unchanged, including the original evidence.
