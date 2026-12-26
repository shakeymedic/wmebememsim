# EM Evidence Sim — emergency medicine simulation suite

A facilitator-driven clinical simulation suite: a **controller** the facilitator drives, a **monitor**
screen the candidates watch, and a **defibrillator** simulator for a second tablet. Vanilla React 18 +
Tailwind. **Editing a file and pushing is still the whole deployment process**: the source runs
as-is in a browser (CDN React, in-browser Babel, the Tailwind CDN), and on every push Netlify runs
`npm run build`, which precompiles it into `dist/` with React, Firebase and the CSS self-hosted (see
*Production build* below). If that build ever fails, Netlify keeps serving the previous version.

| Path | What it is |
| --- | --- |
| `index.html` | Shell: CDN scripts, Firebase init (`window.db`), `ControllerApp`, `MonitorContainer` routing |
| `data/rhythms.js` | The single shared rhythm registry (`window.RHYTHMS`) — labels, shockability, arrest/ROSC sets, energy ladders |
| `data/interventions.js` | Every intervention and drug, with routes, effects and pharmacokinetic envelopes |
| `data/generators.js` | Random-patient generation, WETFLAG, VBG/imaging synthesis, builder validation, `buildQuickSimScenario` |
| `data/scenarios.js` | The 259 built-in scenarios plus `enrichScenario()` |
| `data/engine.js` | `useSimulation()` — all simulation state, the vitals model, drug PK, deterioration, arrest, defib, Firebase sync |
| `data/auth.js` | Firebase Auth, the entitlements model, the admin panel, restricted-scenario loading |
| `data/components.js` | Shared UI primitives (`Button`, `Modal`, `Lucide`, `ECGMonitor`, …) |
| `data/screens/` | `setup.js`, `livesim.js` (controller), `monitor.js`, `debrief.js` |
| `defib/` | The defibrillator tablet page and its service worker |
| `database.rules.json` | The Realtime Database security rules **you must paste into the Firebase console** |

---

## Running it

Open `index.html` over HTTP (not `file://` — the service worker and module fetches need an origin).

```bash
python3 -m http.server 8000
```

- Controller: `http://localhost:8000/`
- Monitor: `http://localhost:8000/?mode=monitor&session=K7PQ3M`
- Defibrillator: `http://localhost:8000/defib/?session=K7PQ3M`

The **Session ID** shown in the controller header is what pairs the screens. It maps to
`sessions/<CODE>` in the Realtime Database. New codes are six characters with no look-alike
characters (no 0/O, 1/I/L). The database rules accept only codes in this format. The controller replaces any older four-character code (from this browser
or the address bar) with a new one when it loads, and **New code** (under **Connect patient screens** on the start screen) starts a fresh
one at any time. **Screens** on the controller (and **Connect patient screens** on the setup screen) shows
the QR code a patient screen joins with, so a tablet can pair by scanning instead of typing.
The Defib controller has its own **Join** button.

The standalone defibrillator links over the same Firebase session (`?session=CODE`, or type the code
into its banner), so it works on a separate tablet. The monitor-hosted defib (the controller's
**Defib** button) remains available too.

### No internet: the same-device link

Screens on different devices link through the Firebase Realtime Database, so they need the internet.
With no internet, a controller and patient screens **in the same browser on the same device** (a laptop
with the monitor in a second window on a projector or TV, or a tablet in split screen) link directly
instead: `data/local-link.js` wraps `firebase.database()` and moves the live-session paths
(`sessions/...` and `.info/connected`) onto a BroadcastChannel. Accounts and course scenarios stay on
Firebase (course scenarios are not available offline, Jake 8 Nov 2026).

- It turns on by itself when the browser reports it is offline, or when the facilitator presses
  **Link on this device only** in **Screens** (or a disconnected patient screen presses *No internet?
  Link to the controller on this device*). That choice is shared by every tab of the site in the
  browser and lasts 12 hours; **Use the internet link again** turns it off.
- Switching moves every listener across, so a running scenario carries on; the controller's badge
  reads *This device · …* while it is on.
- The app itself must have been opened once with the internet so the service worker has stored it. That
  includes the defib and ventilator pages, so a patient screen can show them offline on first use.
- Tests: `tests/specs/device-link.spec.js` (gives the pages a Firebase that never connects).

### iPad checks (Safari's engine)

`tests/specs/ipad.spec.js` runs the controller, room monitor (including the first-tap sound), defib
and ventilator in WebKit, the engine Safari uses, at iPad Pro 11 size in landscape and portrait. GitHub
runs it on every pull request and push to main (the `ipad` job), and keeps a report with a screenshot of
each screen as the `ipad-report` artifact for two weeks. Locally: `npx playwright install webkit`, then
`npx playwright test --project=ipad-landscape --project=ipad-portrait` in `tests/`. It catches
Safari-only script errors and layout problems; it cannot prove a real iPad speaker is audible or that
Google sign-in works on a real iPad.

### Clearing out old sessions

The Realtime Database cannot expire data by itself, so without a clean-up old sessions accumulate.
`.github/workflows/cleanup-sessions.yml` runs `scripts/cleanup-sessions.mjs` every day on GitHub (no
Firebase paid plan needed) and deletes sessions with no activity of any kind (patient updates,
screens connected, defib presses) for more than 24 hours. **It does nothing until you give it access:**

1. Firebase console → Project settings → Service accounts → **Generate new private key**. This downloads
   a JSON file. Treat it like a password.
2. GitHub → this repository → Settings → Secrets and variables → Actions → **New repository secret**,
   name `FIREBASE_SERVICE_ACCOUNT`, value: the whole contents of that JSON file.
3. Publish `database.rules.json` (it declares the index the job uses).
4. Optional: Actions → "Clear out old sessions" → Run workflow, with "Only list" ticked, to see what it
   would delete before the first real run.

---

## The instructor screen

- **Top bar:** Back (pauses the scenario; the setup screen then offers **Return to scenario**), Finish, START/PAUSE, one connection badge (live sync plus which screens are
  linked), the **Simple / Full** switch, and the clock. **Screens** opens the Screens panel (above); **Tools ▾** holds the drug calculator, timer alerts, the full log, where sound plays, mute
  and the keyboard shortcuts. Muted alarms show as a red "Muted" button until unmuted. The shortcuts
  work with a button focused (only Space is left to the button); typing in a box or an open pop-up
  blocks them.
- **Left column, in expandable sections** that remember whether they are open on each device: Monitoring
  & access (closed, with a one-line summary and "Attach standard" on its header), the monitor strip
  with the core obs (HR, BP, SpO2, RR, Temp, ETCO2) and a smaller **More obs** row (GCS, glucose, pH,
  K+), **Drugs on board** (one list: phase, effect, time left, titration), **Patient condition**
  (closed; AUTO/MANUAL deterioration, with Trend Better/Worse on its header) and **Rhythm & resus**
  (arrest, ROSC, arrest view, defib, NIBP and the shock tally). The section titles and summaries are
  the same Section component everywhere (`data/components.js`).
- **NIBP rule (every mode, including the defib tablet):** the team's screens show `state.nibp`, the last
  cuff reading, never the live BP. Only `COMMIT_NIBP` (a cuff cycle: the team's press, the facilitator's,
  the defib's NIBP key via the `NIBP_START` device event, or the auto timer) and `SET_NIBP` (Manual
  reading) change it. The BP modal defaults to *Now* and offers **Change, don't send** or **Change and
  cycle cuff now**. WETFLAG on the room monitor starts hidden (`showWetflag` defaults to false) and is
  toggled from Rhythm & resus.
- **When the patient goes live (every mode):** Quick Sim, library scenarios, a resumed session,
  Defib Sim and Ventilator Sim all open *not started*; the controller shows "Not started: press START".
  Until START nothing physiological moves (no trends, deterioration, drug effects, timed drug events
  such as adenosine or sugammadex, auto NIBP or pacing capture). Drugs, interventions and shocks given
  before START are recorded at once (log, `interventionCounts`, `activeInterventions`); their pk
  envelopes are timed on `state.time`, which does not move, and their instant effects wait in
  `pendingEffectsRef` (data/engine.js) and are applied when START is pressed. Defib Sim and Ventilator
  Sim also start themselves at the learner's first press on the defib / when the ventilator first
  breathes for the patient. The one exception is a ventilator already breathing for the patient
  (`TICK_VENT`), which keeps doing so while the clock is stopped. A ramp set while *paused* still runs.
- **Debrief obs graph (every mode):** `state.sessionTime` is the debrief timeline. It advances with
  `time` (TICK_TIME), so like everything else it waits for START (`TICK_RECORD` remains as a
  record-only tick for tests). History samples (every 5 s: obs, `bpDia`, ETCO2 with a capnography flag, and the
  rhythm) and log `timeSeconds` use it, and it is saved in the resume snapshot with the history. The
  chart (`data/screens/debrief.js`, `buildTimeline`) is small multiples with a rhythm lane and four
  numbered event lanes, drawn dark on screen and light in the report from the same code. The
  ventilator changes the facilitator makes (problems, lungs, patient, link, remote settings) go in the
  facilitator lane. The Defibrillation summary appears only when a shock was given; its "Counted
  towards ROSC" figure leaves out shocks stacked within 5 s of the last. In print, the graph and log
  cards may break across pages so the first page is never left empty.
- **Right column:** intervention search and tabs (the Common tab no longer repeats the recommended
  actions), and the **event log**, always on screen with notes and flags; the full log is in Tools.
  On a tablet or computer every run (Quick Sim and library scenarios alike) starts with this column
  **folded** so the obs column fills the screen; the fold bar at its edge opens it, and the choice lasts
  for the rest of that run (including Back and **Return to scenario**). On a phone the columns stack and
  nothing is folded.
- **Simple / Full view** (remembered on each device, Simple by default; every open screen on the
  device follows a change). Simple hides the advanced extras: the drug-timing detail lines in Drugs on
  board, the "+ Invasive" bulk button (the individual chips stay), the pH and K+ tiles (GCS and
  glucose stay), the shock-response settings and "Next shock converts to" in the defib panel (one
  line says what is set, and opens Full view), and the Quick Sim preset list (a running preset stays
  on screen so it can be stopped). Nothing is removed in either view.
- **Defib Sim controller:** Shock response, Pacing & artefacts and Drugs start closed, each with a
  one-line summary (e.g. "Never converts · cardioversion at 200 J", "Threshold 70 mA · no
  artefacts", "Adrenaline 1 · Amiodarone 0"). The RCUK drug prompts sit above Drugs so they show
  while it is closed. Rhythm, Arrest and the event log are always open.

## Instructor guides

`guides/` holds two static pages for instructors, a **Quick Start Guide** and a **Full Instructor
Guide**, plus a landing page (`guides/index.html`) and an A4 PDF of each. A small highlighted
"Instructor guides" link group sits at the left of the footer on every instructor screen (setup,
live scenario, debrief); it never appears on the room monitor or the defib. The pages are plain HTML
with `guides/guides.css`, which also holds the print layout.

After editing a guide page, rebuild its PDF so the download matches, then commit both:

```bash
cd tests && npm ci && cd .. && node scripts/build-guides.mjs
```

`tests/specs/guides.spec.js` checks the links from the app, every link on the pages (the PDFs
included) and accessibility. The service worker stores the guide pages for offline use but not the
PDFs.

## Capnography

One capnogram for every screen: `RHYTHMS.capnogram(phase, etco2, pattern, severity, rate)` in
`data/rhythms.js`, timed in real seconds from the start of inspiration (the same breath clock as the
chest-impedance trace). Inspiration is a third of the breath up to 1.7 s, so a slow rate gives a wide,
long-plateau wave and a fast rate a narrow one; the upstroke and downstroke take about 0.25 s at any
rate. Shapes: normal, obstructive shark fin (scaled by the bronchospasm model), rebreathing, curare
cleft, no waveform when nothing ventilates the patient, and low with compression ripples at 10
breaths/min during CPR. The room monitor and controller draw it at half the ECG speed (16 s against
8 s, i.e. 12.5 against 25 mm/s), the arrest view adds a CO2 lane when capnography is attached, and
the defib tablet draws it under its ECG. `tests/specs/capnography.spec.js` checks the shapes and timing.

## Start screen

The app first asks **What is this device for?** (`WelcomeScreen` in `data/screens/setup.js`):
**Controller** or **Patient screen**. The controller choice is kept for that tab
(`sessionStorage` key `wmebem_device_role`), so a reload skips the question; `?mode=monitor` links
skip it too. A patient screen goes to the code entry (`JoinScreen`).

The controller then sees **What do you want to run?**, one card per launch mode (below); a card opens
that mode's panel and **All options** goes back. Nothing about the screens has to be chosen first.

### Patient screens

Below the cards, the session code and **Connect patient screens** (`SessionSetupCard`) open the
**Screens panel** (`ScreensPanel`, `data/screens/screenspanel.js`); the live sim and the Defib Sim open
the same panel from their **Screens** button. Like Windows' display settings:

- A patient screen joins with the **code alone** (`?mode=monitor&session=CODE`, the QR code, or
  **Patient screen** then the code). It asks nothing else.
- The **controller numbers** each screen as it joins (lowest free number) and is the only writer of
  `sessions/<CODE>/screens/<screenId> = { n, role, ts }`. A new screen starts as `all` (or as an older
  link's `?screen=` says).
- While a Screens panel is open, `sessions/<CODE>/screenIdentify` is `true` (removed on close, and on
  disconnect) and **every screen shows its big, coloured number**. A screen also shows it for 4 s when
  it is first numbered and whenever its role changes.
- For each screen the facilitator ticks **Monitor**, **Defib** and/or **Ventilator** (a screen must
  keep at least one), or presses a **Quick set-up** (`Monitor | Defib + ventilator`,
  `Monitor | Defib | Ventilator`, `Everything on every screen`). Changes apply at once and survive a
  reload of the screen.
- Roles (`data/simscreens.js`): `all`, `monitor`, `mondefib`, `monvent`, `devices`, `defib`, `vent`.
  A role with the monitor shows the monitor and switches to the defib or ventilator when the
  facilitator brings it in (**Defib** / **Ventilator** on the controller), with the switcher at the
  bottom left; a role without the monitor shows its device(s) all the time. A device stays loaded while
  hidden (the ventilator keeps ventilating).
- The panel shows which screens carry the monitor, the defib and the ventilator, and the live sim shows
  a warning chip when a device has been brought in that no connected screen shows.
- A screen's id lives in `sessionStorage` (`wmebem_screen_id`), so a reload keeps its number and role
  and two windows on one computer are two screens. A duplicated tab (same id) notices over a
  BroadcastChannel and takes a new id.
- **Open a patient screen on this computer** opens a new window each press, for extra monitors or a
  projector. Windows, not tabs: the browser slows hidden tabs.
- Presence: a patient screen reports `role: "screen:<role>"` under its screen id; the defib and
  ventilator inside it report `monitor-defib` / `monitor-vent`, so the badge counts screens, not
  pages. Standalone `defib/` and `vent/` pages are listed as "also linked" but are not numbered.

## The instructor screen

- **Top bar:** Back (pauses the scenario; the setup screen then offers **Return to scenario**), Finish, START/PAUSE, one connection badge (live sync plus which screens are
  linked), the **Simple / Full** switch, and the clock. **Screens** opens the Screens panel (above); **Tools ▾** holds the drug calculator, timer alerts, the full log, where sound plays, mute
  and the keyboard shortcuts. Muted alarms show as a red "Muted" button until unmuted. The shortcuts
  work with a button focused (only Space is left to the button); typing in a box or an open pop-up
  blocks them.
- **Left column, in expandable sections** that remember whether they are open on each device: Monitoring
  & access (closed, with a one-line summary and "Attach standard" on its header), the monitor strip
  with the core obs (HR, BP, SpO2, RR, Temp, ETCO2) and a smaller **More obs** row (GCS, glucose, pH,
  K+), **Drugs on board** (one list: phase, effect, time left, titration), **Patient condition**
  (closed; AUTO/MANUAL deterioration, with Trend Better/Worse on its header) and **Rhythm & resus**
  (arrest, ROSC, arrest view, defib, NIBP and the shock tally). The section titles and summaries are
  the same Section component everywhere (`data/components.js`).
- **NIBP rule (every mode, including the defib tablet):** the team's screens show `state.nibp`, the last
  cuff reading, never the live BP. Only `COMMIT_NIBP` (a cuff cycle: the team's press, the facilitator's,
  the defib's NIBP key via the `NIBP_START` device event, or the auto timer) and `SET_NIBP` (Manual
  reading) change it. The BP modal defaults to *Now* and offers **Change, don't send** or **Change and
  cycle cuff now**. WETFLAG on the room monitor starts hidden (`showWetflag` defaults to false) and is
  toggled from Rhythm & resus.
- **Debrief obs graph (every mode):** `state.sessionTime` is the debrief timeline. It advances with
  `time` (TICK_TIME), so like everything else it waits for START (`TICK_RECORD` remains as a
  record-only tick for tests). History samples (every 5 s: obs, `bpDia`, ETCO2 with a capnography flag, and the
  rhythm) and log `timeSeconds` use it, and it is saved in the resume snapshot with the history. The
  chart (`data/screens/debrief.js`, `buildTimeline`) is small multiples with a rhythm lane and four
  numbered event lanes, drawn dark on screen and light in the report from the same code. The
  ventilator changes the facilitator makes (problems, lungs, patient, link, remote settings) go in the
  facilitator lane. The Defibrillation summary appears only when a shock was given; its "Counted
  towards ROSC" figure leaves out shocks stacked within 5 s of the last. In print, the graph and log
  cards may break across pages so the first page is never left empty.
- **Right column:** intervention search and tabs (the Common tab no longer repeats the recommended
  actions), and the **event log**, always on screen with notes and flags; the full log is in Tools.
  On a tablet or computer every run (Quick Sim and library scenarios alike) starts with this column
  **folded** so the obs column fills the screen; the fold bar at its edge opens it, and the choice lasts
  for the rest of that run (including Back and **Return to scenario**). On a phone the columns stack and
  nothing is folded.
- **Simple / Full view** (remembered on each device, Simple by default; every open screen on the
  device follows a change). Simple hides the advanced extras: the drug-timing detail lines in Drugs on
  board, the "+ Invasive" bulk button (the individual chips stay), the pH and K+ tiles (GCS and
  glucose stay), the shock-response settings and "Next shock converts to" in the defib panel (one
  line says what is set, and opens Full view), and the Quick Sim preset list (a running preset stays
  on screen so it can be stopped). Nothing is removed in either view.
- **Defib Sim controller:** Shock response, Pacing & artefacts and Drugs start closed, each with a
  one-line summary (e.g. "Never converts · cardioversion at 200 J", "Threshold 70 mA · no
  artefacts", "Adrenaline 1 · Amiodarone 0"). The RCUK drug prompts sit above Drugs so they show
  while it is closed. Rhythm, Arrest and the event log are always open.

## Instructor guides

`guides/` holds two static pages for instructors, a **Quick Start Guide** and a **Full Instructor
Guide**, plus a landing page (`guides/index.html`) and an A4 PDF of each. A small highlighted
"Instructor guides" link group sits at the left of the footer on every instructor screen (setup,
live scenario, debrief); it never appears on the room monitor or the defib. The pages are plain HTML
with `guides/guides.css`, which also holds the print layout.

After editing a guide page, rebuild its PDF so the download matches, then commit both:

```bash
cd tests && npm ci && cd .. && node scripts/build-guides.mjs
```

`tests/specs/guides.spec.js` checks the links from the app, every link on the pages (the PDFs
included) and accessibility. The service worker stores the guide pages for offline use but not the
PDFs.

## Capnography

One capnogram for every screen: `RHYTHMS.capnogram(phase, etco2, pattern, severity, rate)` in
`data/rhythms.js`, timed in real seconds from the start of inspiration (the same breath clock as the
chest-impedance trace). Inspiration is a third of the breath up to 1.7 s, so a slow rate gives a wide,
long-plateau wave and a fast rate a narrow one; the upstroke and downstroke take about 0.25 s at any
rate. Shapes: normal, obstructive shark fin (scaled by the bronchospasm model), rebreathing, curare
cleft, no waveform when nothing ventilates the patient, and low with compression ripples at 10
breaths/min during CPR. The room monitor and controller draw it at half the ECG speed (16 s against
8 s, i.e. 12.5 against 25 mm/s), the arrest view adds a CO2 lane when capnography is attached, and
the defib tablet draws it under its ECG. `tests/specs/capnography.spec.js` checks the shapes and timing.

## Start screen

The app first asks **What is this device for?** (`WelcomeScreen` in `data/screens/setup.js`):
**Controller** or **Patient screen**. The controller choice is kept for that tab
(`sessionStorage` key `wmebem_device_role`), so a reload skips the question; `?mode=monitor` links
skip it too. A patient screen goes to the code entry (`JoinScreen`).

The controller then sees **What do you want to run?**, one card per launch mode (below); a card opens
that mode's panel and **All options** goes back. Nothing about the screens has to be chosen first:
with no set-up saved, the controller uses one patient screen.

Below the cards, the session code and **Connect patient screens** (`SessionSetupCard`) open the
optional screen set-up. It asks how many
patient screens there are besides the controller (1, 2 or 3) and where they are (plugged into this
computer, or separate devices). The answer is remembered on that device (`localStorage` key
`wmebem_screens`; the earlier `wmebem_setup_mode` is read once and carried over). Roles and layouts
are in `data/simscreens.js`:

| Screens | Screen 1 | Screen 2 | Screen 3 |
|---|---|---|---|
| 1 | Monitor, defib and ventilator (`screen=all`) | | |
| 2 | Patient monitor (`screen=monitor`) | Defib and ventilator (`screen=devices`) | |
| 3 | Patient monitor | Defibrillator (`defib/`) | Ventilator (`vent/`) |

- **Plugged into this computer:** each screen has an Open button that opens it in its own window
  (`emsim-screen-<role>`), to drag onto that screen. Windows, not tabs: the browser slows hidden tabs.
- **Separate devices:** each screen has its QR code. On the device, **Patient screen** on the
  first screen asks for the code and what the screen shows.
- The role is in the screen's own address (`?mode=monitor&session=CODE&screen=...`), never in the
  session, so a reload keeps it.
- The facilitator's **Defib** and **Ventilator** toggles bring a device into the room, independently.
  A screen that can show it brings it to the front; the candidate switches with the buttons at the
  bottom left. A device stays loaded while hidden (the ventilator keeps ventilating). A monitor-only
  screen never shows them. The defib and ventilator inside a screen report presence as
  `monitor-defib` / `monitor-vent`, so the badge counts screens, not pages.
- The ventilator's clock runs from a worker timer, so a ventilator in a background tab keeps time.

`tests/specs/screens.spec.js` and `tests/specs/setup-chooser.spec.js` cover it.

## Investigation results

`data/investigations.js` (`window.INVESTIGATIONS`) holds a library of findings for X-ray, CT, ECG and
POCUS. Each finding has a written report, and some have a real image in `images/investigations/`
(all from Wikimedia Commons under CC0, public domain, CC BY or CC BY-SA; every image is credited on the
monitor and on `guides/image-credits.html`). The reports are our own, written for teaching, and say
which side each image shows. Images are never mirrored; where one was cropped (e.g. one slice of a
CT series) the credit says so.

- `SCENARIO_RESULTS` gives a scenario its own finding per investigation. `data/scenarios.js` applies
  it after building the default results, so it replaces the generic "normal" result.
- On the monitor a result with an image shows it with its report and credit; tapping it enlarges it.
  The facilitator can untick "Show the written report with the image" to send the image alone.
- The 12-lead button on the monitor shows the scenario's real ECG only while the current rhythm fits
  it (`ecgImageFits`); otherwise it draws the 12-lead as before.
- A picture for every result (`resolveResult`, Oct 2026). The monitor resolves each result the same way:
  - X-ray and CT: the scenario's image; otherwise, for a normal or untold result, the normal image for
    the patient's age (adult from 12; a newborn and an infant chest X-ray; a written "normal for age"
    report for a child of 1 to 11 and for a child's CT head, as no openly licensed normal image of those
    ages was found). A specific finding without an image stays a written report.
  - ECG: a real 12-lead that fits the current rhythm; otherwise one drawn from the live rhythm and rate,
    with the scenario's written report only while the patient is still in the scenario's rhythm.
  - POCUS: one image, or a tab per window (heart, lungs, FAST) from `POCUS_WINDOWS`. In a pulseless
    rhythm the heart window says what is seen (`arrestHeart`) instead of showing a beating heart.
  - Urine: drawn as a dipstick with the printed reading (pad colours are illustrative). No negative
    pregnancy test for a male patient or a child under 10. `SCENARIO_URINE` gives scenarios their own urine.
  - The controller's **Normal** button sends `{ normal: true }`: the normal result for this patient with
    its picture, and for a gas a normal VBG/ABG with the live oxygenation.
  - A course scenario's **Scenario finding** sends the course's own image of that type when there is one.
  - A Quick Sim gas takes its glucose from the patient's glucose obs.
- Adding an image: put a JPEG under 450 KB in `images/investigations/`, add it to `IMAGES` with the
  author, licence, source page and any changes, and point a finding at it.
  `tests/specs/investigations.spec.js` checks every image exists and is credited and openly licensed,
  and that every mapping resolves.

## Launch modes

| Mode | What it does |
| --- | --- |
| **Quick Sim** | A blank synthetic patient and nothing else. Editable obs, the full rhythm list, arrest/ROSC, the monitor and the defib toggle. No scenario, no drugs, no interventions. For ad-hoc teaching at the bedside. |
| **Defib Sim** | Defibrillator skills on a tablet defib, with its own Defib controller. Built-in defibrillation, cardioversion and pacing scenarios, free play, or a custom sequence of rhythms. Education or Assessment mode. |
| **Ventilator Sim** | Ventilator skills on the transport ventilator (tablet or room monitor) with the full controller: nine scenarios (NIV, CPAP, ARDS, asthma, after RSI, DOPES, mucus plugging, transfer) in Education or Assessment mode. See [The ventilator](#the-ventilator-hamilton-t1) below. |
| **Random scenario** | Generates a patient from the scenario templates with randomised demographics and obs. |
| **Scenario library** | Pick from the 259 built-in scenarios by category. |
| **Course scenarios** (a Scenario library category) | Copyright-restricted course scenarios (ALS, ETC, CABC), loaded from Firebase at runtime. Each course is gated on its own entitlement. Locked unless your account has one. |
| **My scenarios: Saved** | Scenarios saved to the signed-in account (`userScenarios/<uid>` in the database; only that account can read or write them). Import a scenario JSON file, or edit, load or delete saved ones (with a confirmation). Signing in is required to save, import or list them. Scenarios saved in this browser before accounts held them (`localStorage` key `wmebem_custom_scenarios`) are listed as "saved on this device only" and can be added to the account once signed in. |
| **My scenarios: Builder** | Build a scenario field by field in the UI. Signed in: Save, or Save and run. Signed out: Run without saving. |

### Quick Sim

Quick Sim runs the **same controller** as everything else, with the scenario-dependent panels omitted —
it is not a separate implementation. It sets `scenario.quickSim = true` on a synthetic patient built by
`window.buildQuickSimScenario()`, and the controller, the monitor and the debrief all read that one
flag. Consequences worth knowing:

- It starts with **no monitoring attached**, like every other mode: the team's monitor reads "No sensor
  detected" until the facilitator attaches the standard set (one press, on the strip or in *Monitoring &
  access*) or individual sensors. Removing a sensor blanks its trace and number on both the team's
  monitor and the controller strip at once (ECG/SpO2 lanes stay in place, labelled "leads off" /
  "no probe"). The exception is NIBP: removing the cuff keeps the last measured reading on screen (marked "cuff
  off") and no new reading can be taken until it is back on. The pulse beep and each alarm follow the
  sensor that measures them, and only while the clock runs (not before START, not while paused). The facilitator's sound
  effects (charge, shock, etc.) and the patient's voice play whether or not it runs.
- Deterioration is always **MANUAL** (the synthetic patient declares no rate, so AUTO could never do
  anything) and the AUTO/MANUAL toggle is hidden. Ramp obs with the trend control on any vitals tile.
- **Presets** run a scripted sequence of rhythm and obs changes with one press (for example
  bradycardia → complete heart block, or SVT that reverts when you press Next). Steps fire on a timer
  that freezes while you pause, or wait for **Next**. **+ Save current** stores the present rhythm and
  obs as a one-press preset on that device. Built-in presets live in `data/presets.js`.
- Age and weight are optional. Set a paediatric age and **WETFLAG, paediatric defibrillation energies
  and weight-based dosing all work**; leave them alone and you get a sensible 40-year-old adult.
- It **does** produce a debrief — event log, vitals trend, instructor notes — but no score and no
  learning objectives, because there is no scenario to have objectives.

### Defib Sim

Defib Sim is the standalone Defib-sim rebuilt inside this app, so it uses the same session codes,
engine, Firebase link and debrief. The learner works the defibrillator at `defib/index.html` (the
**Join** button shows its QR code, or type the session code on the tablet); the facilitator runs
the scenario from the **Defib controller**, which opens instead of the normal controller for a Defib
Sim scenario (`scenario.defibSim`).

- **Scenarios** (`data/defibsim.js`): VF, pulseless VT, unstable VT, unstable SVT, fast AF, complete
  heart block and symptomatic bradycardia; free play; or a **custom sequence** of up to five rhythms,
  each moving on at a trigger (analyse, shock, pacing capture, or a 30 s / 60 s / 2 min timer that runs
  on the sim clock). While a custom sequence runs, a shock changes the rhythm only when the current step
  moves on at a shock (and a shock on the last such step converts to sinus rhythm), as in the
  standalone app. Sequences can be saved on the device, exported and imported (the standalone app's
  files import too).
- **The clock** starts by itself at the learner's first action on the defib (switching it on,
  charging, analysing, CPR and so on), so a forgotten START does not leave every log entry at 00:00.
  A deliberate PAUSE is respected: presses are still logged but the clock stays stopped until START.
  The controller shows a banner whenever the clock is not running.
- **Education vs Assessment.** In Education the defib shows pulse-check results and the RCUK hint
  cards. In Assessment it shows neither (a real defibrillator tells you neither). The facilitator sees
  the RCUK drug prompts in both modes; the learner never does. For a patient under 18 the hint cards
  and drug prompts are the paediatric ones (15:2, 4 J/kg, 10 micrograms/kg adrenaline, 5 mg/kg
  amiodarone, cardioversion at 1 J/kg doubling to 4 J/kg).
- **Shock response.** Defib Sim defaults to **Auto**: an arrest converts on the scenario's shock number
  (the third adequate shock) and a cardioversion on the first adequate synchronised shock; an
  unsynchronised shock into a rhythm with a pulse causes VF. "Adequate" means at least 150 J for an
  adult (3 J/kg for a child) to defibrillate, and 70 J (1 J/kg) to cardiovert. These thresholds are
  simulator settings, not guideline values. The realistic probabilistic model and fixed shock counts
  are one select away, as they are on the main controller.
- **Cardioversion succeeds at** (Shock response panel, Defib controller and main controller) lets the
  facilitator choose the energy a cardioversion needs, from the device's own steps. Synchronised
  shocks below it never convert; one at or above it converts (on the shock number set by "Converts";
  with the realistic model it converts for certain). "Default" keeps the 70 J adult / 1 J/kg child
  rule above.
- **Paediatric content** follows RCUK Guidelines 2025: the Paediatric advanced life support algorithm
  (Nov 2025 V2), the Paediatric cardiac arrhythmias algorithm and the Paediatric emergency drug chart
  (Feb 2026). The estimated weight and tube size (WETFLAG) come from the chart; the engine logs
  weight-based doses for a child (atropine, adenosine, IM adrenaline by age, amiodarone, buccal
  midazolam, levetiracetam, 10% glucose, calcium gluconate); and a child's refractory VF/pVT
  (more than five shocks needed) may be escalated to 8 J/kg. Up to 8 J/kg is accepted without a flag
  from the 6th shock (more than five shocks needed, the RCUK guideline text); at the 5th it is flagged. `tests/specs/paediatric.spec.js`
  checks these values.
- **Anaphylaxis** follows the RCUK Emergency treatment of anaphylaxis guideline (May 2021): steroids
  and antihistamines are not recommended actions and do not slow the decline; giving one before
  adrenaline is flagged; the second IM dose prompts the refractory pathway; tryptase timing,
  observation periods and the low-dose adrenaline infusion are in the log. **Newborn** scenarios get
  the Newborn life support algorithm's steps (Guidelines 2025) as coaching lines.
  `tests/specs/anaphylaxis-newborn.spec.js` checks both.
- **Drugs work in every mode** through the normal engine: for example isoprenaline speeds a complete
  heart block escape, atropine barely moves it, and in a non-shockable arrest on Auto, ROSC comes at the
  second rhythm check after adrenaline with CPR running. IV access is assumed in place at the start.
- **Pacing** captures electrically at the scenario's threshold (varied by up to 15 mA each run) and
  mechanically about 10 mA above it; demand mode is inhibited by a faster intrinsic rate.
- **The tablet mirrors to the controller**: it publishes what it shows to
  `sessions/<CODE>/deviceState/<id>` (removed when it disconnects), and every press goes through
  `sessions/<CODE>/deviceEvents` like the monitor-hosted defib.
- **Capnography** (Arrest card: Capnography on/off) puts the capnogram under the ECG on the learner's
  defib, at half the ECG speed as on some defibrillators, scaled 0-50 mmHg (6.7 kPa). While it is off
  the tablet shows "--" for ETCO2, as a real R Series without its CO2 sensor shows no CO2 box.
- **Debrief**: good practice and areas for improvement (pulse checks, mode, SYNC, energies, time to
  first shock, adrenaline and amiodarone after the 3rd shock, sedation before cardioversion,
  analgesia for pacing, capture) and a printable certificate.

### The ventilator (transport ventilator)

`vent/index.html` is the transport ventilator from the standalone trainer
([shakeymedic/niv-instructions](https://github.com/shakeymedic/niv-instructions), which stays its own
tool), copied in as a simulation device. It joins a session the way the defib tablet does, so any
mix of tablets works at once: the room monitor, a defib tablet and a ventilator tablet, all on one
patient.

- **Where it runs.** On a patient screen given **Ventilator** in the Screens panel (alone, or with the
  monitor), on its own `vent/` page (type the session code on the page), or on the room monitor: the controller's **Ventilator** section has
  "Show the ventilator on the patient screens". The defib and the ventilator share the monitor's screen,
  so opening one closes the other; the learner can flip to the obs and back without stopping it.
  Closed and reopened, it carries on with the same settings (kept in that browser for 12 hours).
- **The lungs** are chosen on the controller (Ventilator section): normal, AECOPD, cardiogenic
  pulmonary oedema, obesity hypoventilation, ARDS or severe asthma (`data/ventprofiles.js`, the
  trainer's values; teaching values, not validated physiology), and whether the patient breathes for
  themselves. The first choice comes from the scenario's words. An awake patient (GCS above 8, not
  paralysed) breathes for themselves whatever the lungs.
- **The airway** (Airway in the Ventilator section; `interfaceFor` in `data/engine-vent.js`). An awake
  patient with no tube or SGA recorded is on a face mask: only NIV, NIV-ST and HiFlowO2 suit it
  (Man/Spon and CPAP/PSV on the anaesthetic machine). In any other mode the mask leaks more and the patient fights the
  ventilator (pressure spikes and High pressure alarms, less effective ventilation, HR and BP up), the
  log flags it, and in Education mode a note on the ventilator says why. An unconscious patient (GCS 8
  or less, paralysed or in arrest) with no airway recorded is assumed to have a tube. An SGA leaks
  above about 25 cmH2O, and an awake patient with a tube or SGA fights the machine breaths they did
  not trigger. The facilitator can set the airway by hand.
- **What the facilitator sees.** Every setting change, mode change, test and alarm on the device is in
  the event log ("Ventilator: …", alarms by priority), and the Ventilator section mirrors each
  ventilator: state, mode, settings, measured values (with VTE per kg of ideal body weight), active
  alarms, tests and alarm limits (`sessions/<CODE>/ventState/<id>`, removed when it disconnects).
- **What it shows of the patient.** SpO2 and pulse come from the controller when a probe is attached;
  PetCO2 shows the controller's ETCO2 (in kPa, one decimal place, like the monitor and the defib) when
  capnography is on and the ventilator is ventilating.
- **It breathes for the patient** (`data/engine-vent.js`). While a ventilator is ventilating, SpO2,
  RR and ETCO2 follow what it delivers: SpO2 from the oxygen and PEEP (the shunt that PEEP recruits),
  CO2 from the alveolar ventilation, settling over 3 to 5 minutes of real time; ETCO2 sits below
  PaCO2 by a gap that widens with dead space, and reads 0 when the circuit is disconnected. Low SpO2
  and high CO2 raise the HR, and air trapping lowers the BP. This runs whether or not the clock is
  started. It does not apply in a cardiac arrest.
- **The facilitator stays in charge.** A vital typed by hand stays as typed ("Release to ventilator"
  hands it back), and the Obs switch ("Ventilator drives them" / "I set them") turns the link off.
  The log says when the ventilator takes over the obs and when it lets go, notes when a tube is assumed
  for an unconscious patient, and warns when an awake patient on a mask is put on a mode that needs a
  tube or SGA.
- **The facilitator controls it** (Ventilator section, `data/screens/ventcontrol.js`):
  - *Problems*, one press each and again to fix: the trainer's ten (leaks, disconnection, coughing,
    kinked expiratory limb, apnoea, oxygen failure, mains lost, tiring, cracked circuit) and five
    added here: tube displaced (no CO2), tube blocked, bronchospasm, tension pneumothorax (BP falls
    until the chest is decompressed; needle, finger thoracostomy or a drain fixes it) and mains lost
    with the battery low; then mucus plugging (lobar collapse: stiffer lung, more resistance and a
    true shunt that oxygen cannot fix and PEEP only partly, so SpO2 sits in the high 80s on 100%;
    the Bronchoscopy intervention or the "Bronchoscopy done" button clears it) and breath stacking
    (the lungs empty four times more slowly: AutoPEEP builds and BP falls, worse at a high rate).
    They are grouped as a DOPES check would find them (tube and circuit, lungs, patient, equipment),
    and each one that has been checked shows what the candidate should see once it is in. They apply
    to every ventilator in the session.
  - *Lungs*: compliance, resistance, CO2 production, oxygenation impairment and spontaneous rate (the
    trainer's Lungs panel). They change both the transport ventilator's breaths and the patient's obs.
  - *Education / Assessment*: Assessment hides the transport ventilator's alarm help.
  - *Control this ventilator*, per ventilator: switch on or off, start or standby, mode, every
    setting of the current mode and every alarm limit (step or type a value; the transport ventilator holds it to its
    own range), silence, O2 enrichment, lock the screen (the facilitator is not locked out), and a
    fresh ventilator. Set it up before the candidate arrives to hand over deliberate errors. Changes
    appear as a colleague's would and are logged as the facilitator's
    (`sessions/<CODE>/ventCmd`, consumed by the ventilator they are addressed to).
- It runs in real time. A new scenario gives a fresh ventilator, switched off, and so does a re-run of
  the same scenario: the ventilator keys its state (and its saved copy) on the scenario title, the
  patient and the controller's run id (`live.defib.runId`, new on every scenario load, kept on resume).
- **Ventilator Sim** (setup tab, `data/ventsim.js`, `data/screens/ventsetup.js`): nine scenarios
  (AECOPD NIV, CPO CPAP, OHS NIV, ARDS, severe asthma, after RSI, DOPES troubleshooting,
  mucus plugging for bronchoscopy teaching (starts with the plug in), interhospital transfer) in Education or Assessment. It loads the scenario's lungs, records the
  tube for intubated patients, puts the ventilator on the room monitor and opens the controller's
  Ventilator section with the scenario brief. It uses the full controller (`quickSim: false`, as Defib
  Sim does), so needle decompression, finger thoracostomy, bronchoscopy, sedation, nebulisers and the
  rest of the treatment list are available, with scenario-specific `recommendedActions` and an
  `instructorBrief`; the clock starts at START. It has no learning objectives (they are scored from
  controller interventions; the ventilator feedback is its assessment), and its debrief is headed
  with the scenario and mode. The debrief's **Ventilator feedback** (any session that
  used a ventilator) reads the log and `ventSamples` (what the ventilator measured, every 15 s):
  pre-use check, alarm limits, Vt per kg IBW, plateau and driving pressure, AutoPEEP, SpO2 time in
  target and problem timings (times as 00:00, durations as "2 min 10 s"). The targets are teaching
  targets in `data/ventsim.js`, not a guideline; the troubleshooting scenarios accept up to 8.5 ml/kg
  IBW, the transport ventilator's own starting tidal volume, since they are not about the tidal volume.

---

## Firebase setup — what you must do in the console yourself

The app works **completely without any of this**. Every launch mode except Restricted, all 259
scenarios, the monitor, the defibrillator and the debrief work with no account and no sign-in. The
steps below only enable accounts and restricted content.

### 1. Enable Email/Password sign-in

Firebase console → **Build → Authentication → Get started → Sign-in method → Email/Password → Enable →
Save**. (Optionally enable **Google** too; the app offers a Google button and hides it silently if the
provider is not enabled.)

Until you do this, the account button shows "Accounts unavailable" and the Restricted section shows as
locked with an explanation. No errors, no console noise.

For **Google** on the live site: Google sign-in runs through the site's own address (`_redirects`
passes `/__/auth/*` to `wmebem-sim.firebaseapp.com`; see `data/firebase-config.js`), because phone
browsers that block third-party storage can otherwise lose the result. So in **Google Cloud Console →
APIs & Services → Credentials → OAuth 2.0 Client IDs → Web client (auto created by Google Service) →
Authorised redirect URIs** add `https://emsimulator.com/__/auth/handler`,
`https://www.emsimulator.com/__/auth/handler` and `https://wmebemsim.netlify.app/__/auth/handler`, and
keep those addresses under Firebase → Authentication → Settings → Authorised domains. Without the
redirect URIs Google shows "Error 400: redirect_uri_mismatch". In the installed app (Android, or a
home-screen icon) Google opens in the same window rather than a pop-up.

### 2. Publish the database rules

Firebase console → **Build → Realtime Database → Rules**. Paste the contents of
[`database.rules.json`](./database.rules.json) and press **Publish**. The comments in that file are
accepted by the console's rules editor.

These rules are the *actual* enforcement. The client-side entitlement checks only control what the UI
shows; someone who bypasses the UI still cannot read restricted content, because the database refuses.

### 3. Make yourself an admin — manually

This step **cannot** be done from inside the app, by design. The rules forbid a user from writing their
own `role`, `status` or `entitlements`; otherwise anyone could grant themselves access.

1. Sign up in the app with your own email.
2. Console → **Authentication → Users** → copy your **User UID**.
3. Console → **Realtime Database → Data** → create:

```
users
└── <YOUR_UID>
    ├── role:   "admin"
    └── status: "approved"
```

Reload the app. You now have an **Admin** panel that lists every user and lets you approve or reject
pending requests and grant or revoke entitlements per user, without touching the console again.

### 4. Add restricted scenarios

See the next section.

### 5. Firebase App Check (protects the course content from scripts)

App Check makes the Realtime Database accept requests only from this site's own pages: each page
earns a reCAPTCHA Enterprise token silently in the background (no puzzle for anyone) and sends it with
every database request. Someone copying the API key into a script gets no token, so once you **enforce**
it they cannot read the licensed course scenarios (ETC, ALS, CABC) even with a valid account. It adds to
`database.rules.json`; it does not replace it.

**Status (21 October 2026): tokens are sent, nothing is enforced.** `APP_CHECK_SITE_KEY` in
[`data/firebase-config.js`](./data/firebase-config.js) holds the reCAPTCHA Enterprise key ID (public;
Enterprise keys have no secret). Every page that uses the database (controller and room monitor in
`index.html`, the defib tablet, and the three ventilator pages) turns App Check on straight after
`initializeApp()` and before its first database call, with token auto-refresh on. An empty key skips
App Check entirely. Nothing in the code ever turns enforcement on; that is a switch in the Firebase
console. The site has no Content Security Policy, so nothing blocks `www.google.com/recaptcha`,
`www.gstatic.com/recaptcha` or `content-firebaseappcheck.googleapis.com`. If you ever add a CSP, allow
those three in `script-src`/`frame-src`/`connect-src`.

1. **Done 21 Oct 2026: the key.** Google Cloud project `wmebem-sim` → reCAPTCHA Enterprise API
   enabled → key "EM Simulator App Check", type Website, domains `emsimulator.com`,
   `www.emsimulator.com` and `wmebemsim.netlify.app`, no checkbox challenge. Netlify deploy previews
   live on other addresses and do not get tokens; that only matters after step 5.
2. **Done 21 Oct 2026: registered in Firebase App Check.** Web app "SimApp"
   (`1:143041936940:web:4d15c3fc3ce7e10c081b89`) → reCAPTCHA Enterprise, token time to live 1 hour,
   risk threshold 0.5. Enforce not pressed.
3. **Done 21 Oct 2026: the key ID is in `data/firebase-config.js`** and the provider is
   `ReCaptchaEnterpriseProvider` (Firebase compat SDK 12.19.0).
4. **Testing on your own computer (localhost).** reCAPTCHA does not issue tokens to `localhost`, so
   use a debug token: open `http://localhost:8000/?appcheck-debug=1`, open the browser console and
   copy the line "App Check debug token: …", then in the App Check page → **Apps** → the web app's ⋮
   menu → **Manage debug tokens** → add it. That browser then gets valid tokens on localhost. The
   `?appcheck-debug=1` switch works only on `localhost` / `127.0.0.1`, never on the live site. Keep
   debug tokens private and delete ones you no longer use. The Playwright tests use a fake Firebase
   and are not affected; the Firebase emulator does not check App Check.
5. **Watch the metrics for a week, then enforce for Realtime Database only.** App Check page →
   **APIs** → **Realtime Database** shows verified and unverified requests. After about a week of
   normal use, when nearly all requests are verified (unverified ones should be only scripts and old
   cached copies of the app), press **Enforce** on **Realtime Database** only. Leave Authentication
   and the other products unenforced. Enforcement takes effect within about 15 minutes. If something
   breaks, press **Unenforce** on the same page; that is the whole rollback.
6. **The Android app (Google Play) needs nothing extra.** It is a Trusted Web Activity, i.e. Chrome
   showing `emsimulator.com`, so the same web reCAPTCHA Enterprise provider covers it. No Play Integrity
   provider is needed.

---

## Restricted scenarios

Restricted scenarios are **never in this repository and never in the shipped JavaScript bundle**. That
is the entire point: RCUK and similarly licensed material stays in your private database, readable only
by accounts you have personally granted the matching entitlement. The app ships this section *empty but
fully wired*.

Write them under `restrictedScenarios/<ID>` in the Realtime Database. The shape is the ordinary
scenario shape — the same one the built-in scenarios in `data/scenarios.js` use — because restricted
scenarios run through **exactly the same pipeline** as built-in ones: `enrichScenario()`, WETFLAG,
investigations, defibrillation, deterioration. There is no special-casing downstream of loading.

### Required fields

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Must be unique and must match the key. Required by the DB rules. |
| `title` | string | Shown in the picker. Required by the DB rules. |

Everything else is optional and defaults the same way a built-in scenario would.

### Commonly used fields

| Field | Type | Notes |
| --- | --- | --- |
| `category` | string | Grouping label in the picker |
| `ageRange` | `"Adult"` \| `"Paediatric"` \| `"Elderly"` | `"Paediatric"` turns on WETFLAG and paediatric energies |
| `patientAge` | number | Years. Use a decimal for infants (0.5 = 6 months) |
| `sex` | `"Male"` \| `"Female"` | |
| `patientName` | string | |
| `acuity` | `"Resus"` \| `"Majors"` \| `"Minors"` | |
| `presentingComplaint` | string | |
| `profile` / `patientProfileTemplate` | string | The brief. `{age}` and `{sex}` are substituted |
| `vitals` | object | `hr`, `bpSys`, `bpDia`, `spO2`, `rr`, `temp`, `etco2`, `gcs`, `bm`, `ph`, `k`, `pupils` |
| `rhythm` | string | Must be a label from `data/rhythms.js` |
| `pmh`, `dhx`, `allergies` | string[] | |
| `recommendedActions` | string[] | Intervention keys from `data/interventions.js` |
| `setupKit` | string[] | Kit already on when the team arrives (e.g. `["Oxygen", "IV Access", "FluidInfusion", "Collar", "HeadBlocks", "Scoop"]`). Without it, the kit is read from the brief, a `handover` and `markScheme.radioReport` ("arrives with O2, IV fluids running and is fully immobilised"); `[]` means nothing on. It shows on the patient picture, does not change the obs and is not counted as the team's (`data/prehospital.js`). Monitoring is never put on this way |
| `learningObjectives` | string[] | Scored in the debrief |
| `defibSettings` | object | How shocks resolve when the scenario starts, the same choices as the controller's Shock response panel: `{ shockResponse: "model" \| "auto" \| "1"-"5" \| "never", refib: "model" \| "once" \| "off", rOnT, cvEnergy }`. The facilitator can still change them |
| `successRhythm` | string | The rhythm a fixed-count shockable arrest converts to (e.g. `"Sinus Tachycardia"`) |
| `roscVitals` | object | Post-ROSC obs, e.g. `{ "hr": 80, "bpSys": 100, "bpDia": 60, "rr": 0 }`. Any of `hr`, `bpSys`, `bpDia`, `spO2`, `rr`, `gcs`, `etco2`; each one given replaces the generic post-ROSC value |
| `deterioration` | object | `{ active, type, rate }` — drives AUTO mode |
| `investigations` | object | `{ bloods, ecg, cxr, … }` |
| `instructorBrief` | object | `{ progression, interventions, learningObjectives }` |

### Example entry

Paste this at `restrictedScenarios/RCUK_ALS_01` to check the wiring end to end:

```json
{
  "id": "RCUK_ALS_01",
  "title": "ALS — Shockable Rhythm",
  "category": "RCUK ALS",
  "ageRange": "Adult",
  "patientAge": 62,
  "sex": "Male",
  "patientName": "Restricted Example",
  "acuity": "Resus",
  "presentingComplaint": "Witnessed collapse in the department",
  "profile": "A {age}-year-old {sex} collapsed in the waiting room. CPR in progress on arrival.",
  "rhythm": "Ventricular Fibrillation",
  "vitals": { "hr": 0, "bpSys": 0, "bpDia": 0, "spO2": 0, "rr": 0, "temp": 36.2, "gcs": 3, "bm": 6.1, "k": 4.4, "ph": 7.1 },
  "pmh": ["Ischaemic heart disease", "Type 2 diabetes"],
  "dhx": ["Aspirin 75 mg OD", "Bisoprolol 5 mg OD"],
  "allergies": ["NKDA"],
  "recommendedActions": ["CPR", "Defib", "Adrenaline", "Amiodarone", "IV Access", "i-gel"],
  "learningObjectives": [
    "Recognises a shockable rhythm and delivers the first shock without delay",
    "Minimises interruptions to chest compressions",
    "Gives adrenaline after the third shock and amiodarone after the third shock",
    "Considers and verbalises the reversible causes"
  ],
  "instructorBrief": {
    "progression": "VF persists through two shocks, then converts to a perfusing sinus rhythm after the third.",
    "interventions": ["High-quality CPR", "Early defibrillation", "Adrenaline 1 mg IV", "Amiodarone 300 mg IV"],
    "learningObjectives": ["Runs the ALS algorithm as team leader with a clear, closed-loop handover"]
  }
}
```

### Courses, workshops and mark sheets

Course scenarios can carry these extra fields. None is required.

| Field | Type | Notes |
| --- | --- | --- |
| `course` | string | e.g. `"ETC"`, `"CABC"`, `"ALS"`. Shown as a badge on each scenario. With more than one course, the list shows course filter chips |
| `group` | string | A heading in the list, e.g. a workshop. Falls back to `category` |
| `order` | number | Sort order in the list (then title) |
| `objectivesFacilitatorOnly` | boolean | Learning objectives are ticked by the facilitator in the debrief, never inferred from the interventions given |
| `markScheme` | object | The facilitator pack and mark sheet, below |

`markScheme` (every part optional; lists are string arrays):

- `kind`: `"workshop"` or `"assessment"`. `source`, `note`: shown at the top of the sheet.
- `radioReport`, `learningOutcomes`, `technicalSkills`, `nonTechnicalSkills`.
- `setup`: `{ initial, after, afterLabel, injuries, equipment, equipmentLabel, skills }` (observations and moulage;
  `equipmentLabel` renames the "On arrival" list).
- `pathway`: `[{ role, findings, actions }]`, one row per role card (A, B, C, ...), new lines kept.
- `results`: `[{ label, text }]`, the results to give when asked.
- `criticalPoints`, `criticalNote`, and `criteria: { technical, nonTechnical, other }`: the items marked
  A (achieved) or N (not achieved). An assessment shows "Pass" only when every item is A, and
  "Not yet achieved" as soon as a critical point is N.
- `passRule: "critical"`: only the critical points decide an assessment's verdict (the ALS CASTest:
  every bold point must be achieved, a missed non-bold point does not mean a re-test). `verdictLabels:
  { pass, notYet }` changes the badge wording, `sectionLabels: { critical, technical, nonTechnical, other }`
  the section headings, `kindLabel` the heading ("Team leader assessment" by default) and
  `pathwayHeadings: { role, findings, actions }` the pathway columns.
- `summary`, `debriefPoints`, `teachingPoints`.
- `media`: `[{ image, type, label, caption, slide }]`, course images (X-rays, CT, eFAST, scene photos).
  `image` is an id under `courseImages/<course>/`; `type` is the investigation it stands for (`"X-ray"`,
  `"CT"`, `"POCUS"` or `"Picture"`); `caption` is the written finding. `mediaNote` is shown above them.

A scenario with a `markScheme` gets a **Mark sheet** button in the list, a facilitator pack box on the
briefing, a **Mark sheet** button on the controller and an A/N mark sheet in the debrief, whose marks go
into the downloaded or printed report. The mark scheme is never sent to the live session or the patient
screens.

Course images are read from the database only when a mark sheet is open, by an account with that course's
entitlement, and each shows its credit. On the running controller, **Show on monitor** (on the mark sheet,
or under Course images in the result chooser for that investigation) sends one to the patient monitor.
Monitors join with no account, so the controller copies the one image being shown to
`sessions/<code>/courseImage` and removes it when the scenario screen closes.

**Uploading a course file.** Admin > Course scenarios > choose a JSON file (an object keyed by id, an
array, `{ "restrictedScenarios": { ... } }`, or `{ "scenarios": { ... }, "images": { ... } }`). The file is
checked first (id and title, no `. # $ [ ] /` in any field name; each image a JPEG, PNG or WebP data URL
under 1 MB with a `credit`) and then merged in: a scenario with the same id is replaced, the others are
kept. Each scenario goes to its course's place (`course: "ETC"` to `courseScenarios/etc/`, `course: "CABC"` to
`courseScenarios/cabc/`, everything else to `restrictedScenarios/`), and a copy of it left in the other place is removed. Images go to
`courseImages/<course>/<id>`, one write each. Keep course files out of this repository.

### Granting access

Each course is released separately, because different people are entitled to each:

| Course | Entitlement | Scenarios | Images |
| --- | --- | --- | --- |
| ALS and other courses | `rcuk` | `restrictedScenarios/` | none |
| ETC | `etc` | `courseScenarios/etc/` | `courseImages/etc/` |
| CABC | `cabc` | `courseScenarios/cabc/` | `courseImages/cabc/` |

A new course is one line in `COURSE_ACCESS` and `ENTITLEMENT_KEYS` (data/auth.js); the
`courseScenarios/$course` and `courseImages/$course` rules already cover any key. For its Request access
button to work, also add the key under `requestedAccess` in `database.rules.json` and publish the rules
(since Dec 2026 a request can only name a listed course; `tests/specs/rules.spec.js` checks the list).

A user needs **both** `status: "approved"` **and** the course's entitlement (`entitlements.rcuk: true`,
`entitlements.etc: true`, `entitlements.cabc: true`, or any mix). Do this from the Admin panel in the app. A user can request each
course from the locked section or their account panel, which writes a timestamped flag to their own
record (`requestedAccess.rcuk`, `requestedAccess.etc`) for you to see in the panel; it cannot grant
anything. The database rules for `courseScenarios/<course>` and `courseImages/<course>` check the
entitlement with the same name, so adding another course is a new entry in `COURSE_ACCESS`
(`data/auth.js`) and `ENTITLEMENT_KEYS`, plus its key under `requestedAccess` in the rules.

---

## Payments

Not implemented, deliberately. `entitlements` exists as a **map** (`{ rcuk, etc, premium, expiresAt }`)
rather than a single boolean precisely so a paid tier can be added without reworking the model.

The one rule that must never be broken: **entitlements must only ever be written server-side.** The
database rules already enforce this — `entitlements`, `role` and `status` are admin-write-only. A
payment integration must therefore run its webhook through the Firebase **Admin SDK** (a Cloud Function
or a small server), never from the browser. `window.__paymentWebhookSeam` in `data/auth.js` documents
the seam and throws if called, so nobody can accidentally wire a client-side grant.

---

## Development notes

- **No build is needed to develop.** Every `.js` file under `data/` is loaded as
  `<script type="text/babel">` and compiled in the browser, so `python3 -m http.server` on the repo
  root runs the app. JSX is fine; ES modules, imports and bare `export` are not. Each file is an IIFE
  that assigns to `window`. A plain (non-JSX) file such as `data/rhythms.js` or `data/presets.js` is
  loaded with a bare `<script>` tag.
- **Production build.** `npm install && npm run build` writes `dist/` (Netlify does this on every
  deploy; `netlify.toml` sets the command and publish directory). It compiles every `text/babel`
  script ahead of time with the same Babel library and options the browser used, serves React,
  ReactDOM and the Firebase SDK from `dist/vendor/`, generates the Tailwind stylesheet
  (`dist/assets/app.css`, from `tailwind.config.js`), and points the defib service worker at those
  local files. It then minifies the app's JavaScript with esbuild (writing a `.map` source map next to
  each file). The Firebase sign-in library is not loaded with the page: `data/auth.js` fetches it when
  someone signs in, or at start-up if this browser has signed in before. It refuses to finish if any CDN reference or `text/babel` script survives. Adding a new
  `data/` file only needs its `<script>` tag in `index.html`, as before; the build finds it.
- **Tests.** GitHub Actions runs three jobs on every pull request and on pushes to `main`:
  - `playwright`: `npm run build`, then `cd tests && npm install && npx playwright test`. Browser tests
    against `dist/` with in-memory stand-ins for Firebase and sign-in (`tests/fake-firebase.js`,
    `tests/fake-auth.js`), so no network is needed. They include every built-in scenario, offline
    loading, the defib tablet, the Defib controller, and automated WCAG 2.1 AA checks (axe-core).
  - `rules`: `database.rules.json` in the Firebase Realtime Database emulator (`tests/rules`, needs Java 21).
  - `e2e`: the built app with the real Firebase SDK against the emulator enforcing the rules
    (`cd tests/rules && npm run e2e`).
- **The engine** is five files, loaded in order: `engine-model.js` (initial states, physiology, drug
  kinetics, deterioration, objectives), `engine-reducers.js`, `engine-sync.js` (the live session and
  device presses), `engine-defib.js` (shocks, cardioversion, pacing, Defib Sim sequences) and
  `engine.js` (the `useSimulation` hook that ties them together). Each exports only what the others use.
- **Offline and updates.** `sw.js` (the app) and `defib/sw.js` (the tablet) share `sw-shared.js`: network
  first, so an online device always runs the latest deploy, falling back to stored copies offline. The
  build stamps each worker with the deploy's version and the files to store at install, so there is
  nothing to bump by hand. Each worker only deletes its own old caches.
- **Resuming after a reload.** `window.SimSnapshot` (`data/engine-sync.js`) saves the run every 5 s and as
  the page is left: in `localStorage` (the last run on this device, for when the tab was closed) and in
  the tab's own `sessionStorage`, so two controller tabs are each offered their own run.
- **Session layout.** The controller publishes the patient to `sessions/<CODE>/live`; monitors and the
  defib listen there only. Device traffic stays beside it: `presence/`, `deviceEvents/`, `deviceState/`
  and `command`.
- **Permissive philosophy: never block, only flag.** The simulator does not stop the facilitator doing
  anything clinically odd. It records it, and the debrief raises it as a discussion point.
- **Vitals precedence** (each stage overrides the last): manual set → active trends → autonomous
  deterioration → airway/paralysis/hypoxia → drug pharmacokinetic envelope → clamp and round.
- **Sync payloads are primitives only.** `Set`s become arrays, `undefined` and `NaN` are stripped;
  Realtime Database rejects them and a rejected write silently freezes the candidates' monitor.
