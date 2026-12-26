# Security and Privacy Review — EM Evidence Sim

**Scope:** Defensive security and privacy review of the EM Evidence Sim repository (`wmebememsim`) prior to wider clinical rollout. Conducted from source code, configuration, build output (`npm run build`), and local test execution. No application code was modified and no live production services were contacted.

## Summary of Findings

| # | Severity | Title | Location | Confidence |
|---|---|---|---|---|
| 1 | High | Account impersonation in the Admin approval queue via self-editable `email` and unverified email sign-ups | `database.rules.json:324`, `data/auth.js:386, 936–941, 1005–1006` | High |
| 2 | High | Unauthenticated read/write cascade on `sessions/$code` exposes "facilitator-only" learner feedback and enables full session takeover | `database.rules.json:79–80, 279–288`, `data/screens/runaids.js:422, 452` | High |
| 3 | High | Unbounded Realtime Database writes allow Admin Panel denial of service and quota exhaustion | `database.rules.json:258–266, 331–334, 346–355, 420–428`, `data/auth.js:501, 936` | High |
| 4 | Medium | Production build publishes `docs/` publicly and precaches it in the Service Worker | `scripts/build.mjs:33–34, 60–69, 235–236` | High |
| 5 | Medium | Shared-workstation leakage of the Team Library bearer code and clinical debrief notes after sign-out | `data/auth.js:461, 636`, `data/screens/teamlib.js:12, 22–23`, `data/screens/debrief.js:429–431`, `data/screens/runaids.js:359` | High |
| 6 | Medium | Team Library lacks access revocation, admin moderation, and account-deletion coverage | `database.rules.json:420–428`, `data/screens/teamlib.js:12–60`, `privacy.html:49`, `delete-account.html:40–45` | High |
| 7 | Medium | Copyrighted course images in `sessions/$code/courseImage` are not cleared on monitor clear or unexpected disconnect | `data/screens/markscheme.js:163–176`, `data/screens/livesim.js:1304–1306`, `data/screens/invresults.js:250` | High |
| 8 | Medium | Unvalidated URL schemes in imported and shared scenario links (`learningLinks` and `customImages`) | `data/screens/setup.js:251–272, 319, 919–920, 1122`, `data/screens/scenarioview.js:123`, `data/screens/livesim.js:2803` | High |
| 9 | Medium | Missing HTTP security headers (`Strict-Transport-Security`, `Permissions-Policy`, and script/object CSP directives) | `netlify.toml:21–26` | High |
| 10 | Low | Undisclosed third-party request to Google Fonts from the defibrillator stylesheet | `defib/device.css:2`, `privacy.html:29–38` | High |

---

## Findings

### 1. Account impersonation in the Admin approval queue via self-editable `email` and unverified email sign-ups

- **Severity:** High
- **File and line:** `database.rules.json:324`; `data/auth.js:382–401, 936–941, 1005–1006`
- **Why it is exploitable or risky:**
  1. `database.rules.json:324` grants every signed-in user write permission to `users/$uid/email` with only a string-length check (`newData.isString() && newData.val().length < 320`), without verifying that the written value matches `auth.token.email`.
  2. `data/auth.js:386` creates email/password accounts via `createUserWithEmailAndPassword` without sending or requiring email verification, and `database.rules.json` never checks `auth.token.email_verified === true`.
  3. `AdminPanel` (`data/auth.js:936–941, 1005–1006`) reads `u.email` and `u.displayName` solely from Realtime Database `users/$uid` when an administrator decides whether to approve copyrighted RCUK/ETC/CABC course access or grant the `admin` role.

  Any external attacker can either register an unverified email/password account using a real NHS clinician's email address (if that clinician has not yet signed up) or register with any throwaway email and overwrite `users/<own_uid>/email` and `users/<own_uid>/displayName` directly against Realtime Database to impersonate a known faculty member or course director. If the administrator relies on the displayed name and email to approve access, the attacker receives copyrighted course scenarios or even full `admin` privileges.
- **Suggested fix:**
  1. In `database.rules.json:324`, require `users/$uid/email` to match the authenticated Firebase token email:
     ```json
     "email": {
       ".write": "auth != null && auth.uid === $uid",
       ".validate": "newData.isString() && newData.val() === auth.token.email"
     }
     ```
  2. In `data/auth.js:386`, call `cred.user.sendEmailVerification()` on email/password sign-up and require `auth.token.email_verified === true` in `database.rules.json` for `requestedAccess`, `restrictedScenarios`, `courseScenarios`, `courseImages`, and `premiumContent` (Google Sign-In already sets `email_verified: true`).
  3. Optionally surface verification status in `AdminPanel` (`data/auth.js:1005–1007`) and confirm identity out of band before granting `admin`.
- **Confidence:** High — directly confirmed in `database.rules.json:324` and `data/auth.js:386, 936–1007`.

---

### 2. Unauthenticated read/write cascade on `sessions/$code` exposes "facilitator-only" learner feedback and enables full session takeover

- **Severity:** High
- **File and line:** `database.rules.json:79–80, 279–288`; `data/screens/runaids.js:422, 452`
- **Why it is exploitable or risky:**
  In Firebase Realtime Database, `.read` and `.write` rules cascade downward and cannot be revoked on child nodes. Because `database.rules.json:79–80` sets `.read: true` and `.write: "$code.matches(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)"` on `sessions/$code`, anyone who knows or guesses a 6-character session code has unrestricted, unauthenticated read, write, and delete access to the entire session subtree — including `live`, `screens`, `deviceEvents`, `ventCmd`, `courseImage`, and `feedback`.

  During a teaching session, the session code is routinely shared with every learner who scans the feedback QR code (`?feedback=<CODE>` at `data/screens/runaids.js:422`) or views a room screen (`SESSION: <CODE>`). Two concrete impacts follow:
  1. **Learner feedback confidentiality and integrity:** `data/screens/runaids.js:452` tells learners: "Your facilitator sees the answers for this session only." In practice, any learner with the feedback link can read every other learner's feedback comments under `sessions/$code/feedback` and delete any or all responses (because `.write` cascades from `sessions/$code` and `.validate` does not run on deletes). Note that `privacy.html:35` is more accurate ("can be seen only by someone with its session code"), contradicting the form UI.
  2. **Session disruption and hijacking:** Any learner or third party with the session code can overwrite `sessions/$code/live` (altering patient vitals, rhythm, or monitor pop-ups), inject arbitrary `data:image/` payloads up to 1 MB into `sessions/$code/courseImage`, send `ventCmd` or `deviceEvents` commands, or delete the entire session.
- **Suggested fix:**
  1. Remove the broad `.read` and `.write` rules from `sessions/$code` and grant narrow permissions on individual child paths instead, using Firebase Anonymous Authentication (`signInAnonymously()`) so every controller and screen has a non-null `auth.uid` without requiring clinicians or learners to create accounts.
  2. Store a controller owner UID (`sessions/$code/owner`, write-once when the session is created: `!data.exists() && newData.val() === auth.uid`) and restrict writes on `live`, `screens`, `courseImage`, `ventCmd`, and session deletion to `data.child('owner').val() === auth.uid`.
  3. On `sessions/$code/feedback/$id`, restrict `.read` and delete to the session owner (`root.child('sessions').child($code).child('owner').val() === auth.uid`), while allowing create-only writes (`!data.exists() && newData.exists()`) for feedback submissions.
  4. Until this architectural change is made, update `data/screens/runaids.js:452` so learners are not promised that only the facilitator can view feedback responses.
- **Confidence:** High — Firebase Realtime Database rule cascading is deterministic and verified in `database.rules.json:79–80, 279–288` and `data/screens/runaids.js:422, 452`.

---

### 3. Unbounded Realtime Database writes allow Admin Panel denial of service and quota exhaustion

- **Severity:** High
- **File and line:** `database.rules.json:258–266, 331–334, 346–355, 420–428`; `data/auth.js:501, 936`; `data/screens/setup.js:338`
- **Why it is exploitable or risky:**
  Several writable Realtime Database paths lack size, depth, or count constraints in `database.rules.json`:
  1. **`users/$uid/requestedAccess/$flag` (`database.rules.json:331–334`):** Any self-registered user can write arbitrary child keys and arbitrarily long strings (`newData.isBoolean() || newData.isString() || newData.isNumber()`, with no length cap or key allowlist). Because `AdminPanel` (`data/auth.js:936`) downloads the entire `users` tree (`window.db.ref('users').on('value', ...)`), a single malicious account writing tens of megabytes into its own `requestedAccess` node can freeze or crash the administrator's browser every time Admin is opened and inflate RTDB egress bandwidth.
  2. **`userScenarios/$uid/$scenarioId` (`database.rules.json:346–355`) and `teamLibrary/$team/$scenarioId` (`database.rules.json:420–428`):** The 200-scenario cap (`data/auth.js:501`, `data/screens/setup.js:338`) is enforced only in browser JavaScript. Rules validate only `id` and `title` (plus `by` on `teamLibrary`), allowing arbitrary extra keys, arbitrary string lengths, and unlimited scenario counts per user or team.
  3. **Unauthenticated session writes (`database.rules.json:80, 258–266`):** Any unauthenticated client can write 1 MB `courseImage` strings and session objects across arbitrary 6-character codes; `scripts/cleanup-sessions.mjs` only purges sessions older than 24 hours on a daily GitHub Actions schedule (`.github/workflows/cleanup-sessions.yml`). If Firebase App Check is not yet enforced in the Firebase Console (as indicated by `data/firebase-config.js:53–55` and `database.rules.json:438`), automated scripts can rapidly exhaust RTDB storage and bandwidth quotas.
- **Suggested fix:**
  1. Restrict `users/$uid/requestedAccess` to an explicit allowlist of keys (`rcuk`, `etc`, `cabc`, `premium`, `at`) with strict types (booleans for course keys, number for `at`) and `$other: { ".validate": false }`.
  2. Add strict child-field allowlists, string length limits, and depth caps to `userScenarios/$uid/$scenarioId` and `teamLibrary/$team/$scenarioId` (or move large custom scenarios/writes behind a server-side endpoint that enforces quotas).
  3. Confirm App Check telemetry shows legitimate traffic passing cleanly, then enable App Check enforcement for Realtime Database in the Firebase Console.
- **Confidence:** High — all missing validators and the full-tree `db.ref('users').on('value')` read are directly confirmed in source.

---

### 4. Production build publishes `docs/` publicly and precaches it in the Service Worker

- **Severity:** Medium
- **File and line:** `scripts/build.mjs:33–34, 60–69, 235–236`
- **Why it is exploitable or risky:**
  `scripts/build.mjs:33–34` uses a blocklist (`EXCLUDE`) to decide which top-level repository entries are omitted from `dist/`. The `docs` directory is not in `EXCLUDE`. Running `npm run build` confirmed that `docs/perplexity-review-astra.md` is copied into `dist/docs/perplexity-review-astra.md` and is also inserted into the `PRECACHE` array in `dist/sw.js:4`.

  As a result, any internal documentation, review notes, or security audit reports saved under `docs/` — including this file (`docs/perplexity-security-neon.md`) — will be publicly served by Netlify under `https://emsimulator.com/docs/...` and automatically downloaded into every clinician's Service Worker cache on the next deployment. A blocklist also risks accidentally publishing future top-level repository files (for example `firebase.json` or local notes).
- **Suggested fix:**
  1. Immediately add `'docs'` to `EXCLUDE` in `scripts/build.mjs:33–34` before the next Netlify deployment (or move internal review documents out of the published tree).
  2. Better still, replace the blocklist in `copyTree` (`scripts/build.mjs:60–68`) with an explicit allowlist of site directories and files (`index.html`, `privacy.html`, `delete-account.html`, `manifest.json`, `robots.txt`, `sitemap.xml`, `sw.js`, `sw-shared.js`, `_redirects`, `.well-known`, `data`, `defib`, `vent`, `guides`, `images`, `voices`).
- **Confidence:** High — empirically verified by running `npm run build` and inspecting `dist/docs/` and `dist/sw.js`.

---

### 5. Shared-workstation leakage of the Team Library bearer code and clinical debrief notes after sign-out

- **Severity:** Medium
- **File and line:** `data/auth.js:461, 636`; `data/screens/teamlib.js:12, 22–23`; `data/screens/debrief.js:429–431`; `data/screens/runaids.js:29–30, 359`
- **Why it is exploitable or risky:**
  In UK emergency departments and simulation centres, facilitators commonly use shared hospital laptops or clinical workstations. When a user signs out (`data/auth.js:461`), the app clears only `wmebem_sim_state` from `localStorage`. It leaves behind:
  1. **`emsim.teamCode` (`data/screens/teamlib.js:12`):** The 10-character bearer code for the signed-out clinician's department Team Library remains in `localStorage`. The next person who signs in on that browser automatically inherits full read and write access to that department's Team Library without knowing its code.
  2. **Facilitator debrief notes and team performance ratings:** `wmebem_debrief_notes_*` (`data/screens/debrief.js:429–431`), `emsim.team.*` (`data/screens/runaids.js:359`), and session plans/issues (`data/screens/runaids.js:29–30`) remain in `localStorage` indefinitely after sign-out. If a facilitator records trainee names or candid feedback during a debrief, subsequent users of the same computer can read them.
  3. **In-memory course image cache:** `_courseImageCache` (`data/auth.js:636`) is not cleared on sign-out, retaining fetched copyrighted course images in JavaScript memory if the browser tab is not reloaded.
- **Suggested fix:**
  1. In `signOut` (`data/auth.js:461`), remove `emsim.teamCode`, all `wmebem_debrief_notes_*` and `emsim.team.*` keys, and clear `_courseImageCache`.
  2. Consider storing transient facilitator debrief notes and team ratings in `sessionStorage` rather than `localStorage` (or adding an explicit "Clear notes on this device" control after printing/exporting).
- **Confidence:** High — confirmed directly in `data/auth.js:461, 636`, `data/screens/teamlib.js:12`, `data/screens/debrief.js:429–431`, and `data/screens/runaids.js:359`.

---

### 6. Team Library lacks access revocation, admin moderation, and account-deletion coverage

- **Severity:** Medium
- **File and line:** `database.rules.json:420–428`; `data/screens/teamlib.js:12–60`; `privacy.html:49`; `delete-account.html:40–45`
- **Why it is exploitable or risky:**
  1. **No access revocation:** `teamLibrary/$team` (`database.rules.json:422`) relies solely on a static 10-character bearer code with no member list. Once a colleague (such as a rotating trainee or departing faculty member) learns a department's team code, they retain read and add access indefinitely; the only way to revoke access is to create a new code and ask every remaining member to migrate scenarios manually.
  2. **No team-lead or admin moderation:** `database.rules.json:424` allows replacement or deletion only when `data.child('by').val() === auth.uid`. Neither a department lead nor an app administrator (`role === 'admin'`) can remove an inappropriate, erroneous, or orphaned scenario uploaded by another user through the app.
  3. **UK GDPR account-deletion gap:** `privacy.html:49` states that scenarios shared to a team library "stay until you remove them or ask us to delete your account". However, `delete-account.html:40–45` omits team-library scenarios from its list of deleted items, and there is no `teamLibrary` index on `by` or per-user registry of joined team codes. When processing an erasure request, an administrator would have to scan the entire `teamLibrary` node in Firebase manually to locate a user's entries; any missed entries would remain permanently undeletable in the UI once the author's Firebase Auth account is deleted.
- **Suggested fix:**
  1. Allow `root.child('users').child(auth.uid).child('role').val() === 'admin'` to delete entries under `teamLibrary/$team/$scenarioId` in `database.rules.json:424` so administrators can moderate content and process erasure requests cleanly.
  2. Record each user's shared team-library references (for example under `users/$uid/teamShares` or a server-managed index) so account deletion can reliably remove all scenarios authored by that `uid`, and align `delete-account.html:40–45` with `privacy.html:49`.
  3. For departmental deployments that require rotating-trainee revocation, consider replacing bare shared codes with team records (`teams/$teamId/members/$uid`) managed by a team owner.
- **Confidence:** High — confirmed in `database.rules.json:420–428`, `privacy.html:49`, and `delete-account.html:40–45`.

---

### 7. Copyrighted course images in `sessions/$code/courseImage` are not cleared on monitor clear or unexpected disconnect

- **Severity:** Medium
- **File and line:** `data/screens/markscheme.js:163–176`; `data/screens/livesim.js:1304–1306`; `data/screens/invresults.js:250`
- **Why it is exploitable or risky:**
  When a faculty member displays a copyrighted course image (such as an ETC slide) on the room monitor, `showOnMonitor` (`data/screens/markscheme.js:168`) copies the base64 `data:image/...` payload into the unauthenticated path `sessions/${sessionID}/courseImage`. Although the comment at `data/screens/markscheme.js:162` notes it is "removed when the run ends", there are two cleanup gaps:
  1. Pressing "Clear result on monitor" (`clearInvOnMonitor` at `data/screens/livesim.js:1306`) or "Clear screens" (`data/screens/invresults.js:250`) calls `clearInvestigation()`, which clears `monitorPopup` only and does **not** call `MSX.clearMonitorImage(sessionID)`.
  2. `showOnMonitor` does not register an `onDisconnect().remove()` handler on `sessions/${sessionID}/courseImage`. If the facilitator closes the tab, loses power, or reloads without cleanly unmounting `LiveSim`, `livesim.js:1305` never runs, leaving the copyrighted course image readable at `sessions/$code/courseImage` for up to 24+ hours until the daily cleanup script deletes the session.
- **Suggested fix:**
  1. In `showOnMonitor` (`data/screens/markscheme.js:168`), arm `ref.onDisconnect().remove()` whenever writing `sessions/${sessionID}/courseImage` (and re-arm on `.info/connected` reconnects if an image is currently displayed).
  2. Call `MSX.clearMonitorImage(sessionID)` inside `clearInvOnMonitor` (`data/screens/livesim.js:1306`), `LiveResults.clear` (`data/screens/invresults.js:250`), and the finish handler (`data/screens/index.js:20`).
- **Confidence:** High — all call sites of `clearMonitorImage` were checked across the repository.

---

### 8. Unvalidated URL schemes in imported and shared scenario links (`learningLinks` and `customImages`)

- **Severity:** Medium
- **File and line:** `data/screens/setup.js:251–272, 319, 919–920, 1122`; `data/screens/scenarioview.js:123`; `data/screens/livesim.js:2803`
- **Why it is exploitable or risky:**
  Custom scenarios can be imported from JSON files (`data/screens/setup.js:251–272`) or shared between clinicians through Team Library (`teamLibrary/$team`). Neither the importer, the Scenario Builder (`data/screens/setup.js:319, 919–920`, where `<input type="url">` is not inside a validated `<form>` submit), nor `database.rules.json` validates URL schemes on `scenario.learningLinks[].url` or `scenario.customImages.{xray,ct}`.

  Those strings are rendered directly into `<a href={...} target="_blank" rel="noopener noreferrer">` at `data/screens/setup.js:1122`, `data/screens/scenarioview.js:123`, and `data/screens/livesim.js:2803`. In React 18.3.1, `javascript:` URLs are warned about in the console rather than blocked, though `target="_blank" rel="noopener noreferrer"` prevents direct `javascript:` execution in the opener origin on a normal left-click in modern Chromium and Firefox. Even so, unvalidated schemes allow `data:`, `blob:`, custom OS protocol handlers, or misleading external links to be injected into shared departmental scenarios, and any future removal of `target="_blank"` would turn this directly into stored cross-site scripting (XSS).
- **Suggested fix:**
  Add a shared URL sanitiser helper (used both when importing/saving scenarios and at render time) that parses the URL with `new URL(raw)` and permits only `https:` (and optionally `http:`), dropping or rendering as plain text any link with another scheme.
- **Confidence:** High — all dynamic `href` sinks and importer/builder paths were inspected directly.

---

### 9. Missing HTTP security headers (`Strict-Transport-Security`, `Permissions-Policy`, and script/object CSP directives)

- **Severity:** Medium
- **File and line:** `netlify.toml:21–26`
- **Why it is exploitable or risky:**
  `netlify.toml:21–26` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy: frame-ancestors 'self' https://emevidence.org https://www.emevidence.org`. Three standard browser defences are missing:
  1. **`Strict-Transport-Security` (HSTS):** Without HSTS, first-visit or mistyped `http://` requests on hospital or hotel Wi-Fi rely solely on Netlify redirects and are vulnerable to SSL-stripping downgrade attacks.
  2. **`Permissions-Policy`:** Unused browser capabilities (`camera=()`, `microphone=()`, `geolocation=()`, `payment=()`, `usb=()`) are not explicitly restricted (note: keep `screen-wake-lock=(self)` and `fullscreen=(self)` allowed as used by `data/screens/monitor.js:514, 560`).
  3. **CSP execution and base directives:** `Content-Security-Policy` sets only `frame-ancestors`. Without `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and a restrictive `script-src`, any future XSS bug can load arbitrary remote scripts and exfiltrate Firebase Auth tokens from `localStorage`.
- **Suggested fix:**
  1. Add `Strict-Transport-Security: max-age=31536000; includeSubDomains` and `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` under `[[headers]]` in `netlify.toml`.
  2. Add baseline CSP directives (`object-src 'none'; base-uri 'self'; form-action 'self'`) immediately. To add a strong `script-src` without `'unsafe-inline'`, update `scripts/build.mjs:188–199` to emit the compiled inline scripts as external `.js` files (or generate SHA-256 script hashes into `_headers` at build time), allowing `script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/`.
- **Confidence:** High — confirmed directly in `netlify.toml:21–26`.

---

### 10. Undisclosed third-party request to Google Fonts from the defibrillator stylesheet

- **Severity:** Low
- **File and line:** `defib/device.css:2`; `privacy.html:29–38`
- **Why it is exploitable or risky:**
  `defib/device.css:2` contains `@import url('https://fonts.googleapis.com/css2?family=Share+Tech+Mono&display=swap');`. Unlike React, Tailwind, and the Firebase SDKs, `scripts/build.mjs` does not self-host or flag CSS `@import` rules, so this external import survives verbatim in `dist/defib/device.css:2`.

  Every time a standalone defibrillator tablet or a room monitor hosting the embedded defibrillator iframe loads, the user's browser sends an HTTP request (including client IP address, User-Agent, and Referer) to `fonts.googleapis.com` and `fonts.gstatic.com`. This third-party data transfer is not disclosed in `privacy.html:29–38` (which lists only Netlify and Google Firebase/reCAPTCHA), conflicts with UK GDPR transparency expectations for external font CDNs, and degrades offline rendering on NHS networks with restricted outbound access.
- **Suggested fix:**
  Download and self-host the `Share Tech Mono` WOFF2 font file inside `defib/` with a local `@font-face` rule (removing the `fonts.googleapis.com` `@import`), and include the font file in `defib/sw.js` precaching via `scripts/build.mjs`.
- **Confidence:** High — verified in both `defib/device.css:2` and the compiled `dist/defib/device.css:2`.

---

## Notable Verified Controls (No Material Issue Found)

The following areas specified in the review brief were checked and found to be soundly implemented:

- **Netlify functions:** None exist in this repository (`netlify.toml` deploys a static `dist/` directory only).
- **Committed secrets and personal emails:** No private keys, Firebase Admin SDK service accounts, `.env` files, Android keystores, or personal email addresses were found in the repository. Only standard public Firebase client configuration and the public reCAPTCHA Enterprise site key exist in `data/firebase-config.js` and `netlify.toml` (which are designed to be public in browser apps, provided database rules and App Check enforce access control).
- **Firestore and Firebase Storage:** Neither Firestore nor Firebase Storage SDKs or rules files are used in this repository; `storageBucket` and `measurementId` appear in `FIREBASE_CONFIG` (`data/firebase-config.js:11, 15`), but neither the Storage nor Analytics SDK is loaded anywhere in the codebase.
- **Server-side privilege enforcement for admin and course content:** `database.rules.json:304–321, 362–407` properly enforces `role === 'admin'`, `status === 'approved'`, per-course `entitlements` (`rcuk`, `etc`, `cabc`, `premium`), and `expiresAt` server-side; users cannot escalate their own `role`, `status`, or `entitlements`, nor read another user's `userScenarios/$uid`.
- **HTML/SVG escaping in print reports and debriefs:** All `document.write` print windows (`data/screens/debrief.js`, `data/screens/markscheme.js`, `data/screens/notesview.js`, `data/screens/runaids.js`, `data/defibsim.js`, `data/cprmetrics.js`) and the SVG debrief timeline (`data/screens/debrief.js:86–235`) consistently escape dynamic values through HTML-escaping helpers (`esc` / `escHtml`).
- **Presence telemetry minimisation:** Device presence records (`data/engine-sync.js:507`, `defib/index.html:463`, `vent/index.html:2570`) bucket `navigator.userAgent` into coarse platform labels (e.g. `iPad`, `Android`, `Windows`) rather than storing raw User-Agent strings.

---

## Tests Executed

- `npm run build`: **Passed** (compiled 33 scripts, minified 88 scripts, stamped service workers, generated `dist/`).
- `node scripts/cleanup-sessions.mjs --self-test`: **Passed**.
- `node scripts/check-objectives.mjs`: **Passed** (271 scenarios, 628 objectives).
- Security-relevant Playwright browser tests (`rules.spec.js`, `auth.spec.js`, `app-check.spec.js`, `appcheck-count.spec.js`, `course-scenarios.spec.js`, `counts-feedback-team-dec23.spec.js`, `myscenarios.spec.js`, `firebase-init.spec.js`, `offline.spec.js`, executed against `dist/` using the local Chromium binary): **45 / 45 passed**.
- Firebase Realtime Database rules emulator tests (`npm test --prefix tests/rules`): **Could not run** — `firebase-tools@16.0.1` refused to start the emulator because this environment provides OpenJDK 21 (`21.0.13.1`) while `firebase-tools@16.0.1` requires JDK 25 or later.

---

## Areas Not Checked

- **Live production Firebase and Netlify configuration:** Because live production services were out of scope, this review did not inspect the live Firebase Console (whether the deployed Realtime Database rules match `database.rules.json` in this commit, whether Firebase App Check enforcement is switched on, which Authentication sign-in providers and authorised domains are enabled, whether Firebase API key HTTP referrer restrictions are configured in Google Cloud, or whether Firestore/Storage exist in the Firebase project with default rules) nor live Netlify HTTP response headers, DNS/TLS settings, or site access logs.
- **Firebase Realtime Database emulator rules test suite (`tests/rules/rules.test.mjs`) and emulator E2E suite (`tests/e2e/`):** Not executed locally due to the JDK 25 requirement of `firebase-tools@16.0.1` (only OpenJDK 21 is installed here). Rules behaviour was verified by manual review of `database.rules.json` and the structural rules checks in `tests/specs/rules.spec.js`.
- **Full 100+ spec Playwright suite and WebKit/iPad projects:** Only the 9 security-, auth-, rules-, offline-, and sync-relevant Playwright specs (45 tests) were executed; clinical physiology, layout, accessibility, and WebKit/iPad specs were not run.
- **Generated ventilator variant pages (`vent/c6.html`, `vent/a350.html`, `vent/flow.html`, `vent/aisys.html`, `vent/primus.html`, `vent/prima.html`, `vent/oxylog.html`) and `scripts/*/screen.js`:** `vent/index.html` was reviewed for Firebase sync, remote commands, and DOM rendering, and the build `--check` scripts verified all generated variants are in sync, but each generated HTML variant was not line-by-line audited for variant-specific DOM sinks.
- **Third-party dependency vulnerability triage (`npm audit`):** `npm ci` reported 5 devDependency vulnerabilities in the root build toolchain and 12 in `tests/rules`; these are build/test-time tools rather than runtime site code (except `firebase` / `react` / `react-dom` vendored from `node_modules`), and individual CVEs were not triaged.
- **Git commit history:** Only the current working tree was inspected; historical commits were not scanned for previously committed and later-removed secrets.
- **Android Trusted Web Activity APK build and signing pipeline:** `android/app/src/main/AndroidManifest.xml`, `android/app/build.gradle.kts`, `.well-known/assetlinks.json`, and `.github/workflows/android.yml` were inspected, but the Android project was not compiled or tested on a device, and `android:allowBackup="true"` (`AndroidManifest.xml:14`) was not tested against TWA browser storage behaviour (TWA cookies/storage live in the host browser rather than the shell APK).
