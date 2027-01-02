(() => {
    const { useState, useEffect, useRef } = React;

    // `initialMode` / `initialPremadeCategory` are OPTIONAL. They exist so a particular panel can be
    // opened directly — used by the Node verification harness to render the locked Restricted section
    // without simulating clicks, and available for deep-linking a mode later. Both default to the
    // normal first-load state, so nothing changes for a real user.

    // =========================================================================================
    // PATIENT SCREENS on the start screen. The session code, and (folded away until wanted) the
    // Screens panel: every screen that joins is numbered, and this is where each one is told what
    // to show (data/screens/screenspanel.js). It works the same at any time during a scenario.
    // =========================================================================================
    const SessionSetupCard = ({ sessionID, onJoinClick, onNewSessionCode }) => {
        const { Button, Lucide, ScreensPanel, ScreenLinkContext, screensSummary } = window;
        const link = React.useContext(ScreenLinkContext);
        // Closed until wanted: screens can be connected now or at any time during a scenario.
        const [open, setOpen] = useState(false);
        // The panel opens below the card, which on a 768 px laptop or a phone is below the fold, so the
        // button looked as if it did nothing (review 2 Jan 2027): bring the panel into view on opening.
        const panelRef = useRef(null);
        useEffect(() => {
            if (open && panelRef.current && panelRef.current.scrollIntoView) {
                try { panelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
            }
        }, [open]);
        const summary = screensSummary(link);
        const count = link ? link.screens.filter(s => s.connected && s.n).length : 0;

        return (
            <section className="bg-slate-900 border border-slate-700 p-4 rounded-lg space-y-4" aria-label="Patient screens" data-testid="setup-card">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                    <div className="flex items-center gap-4">
                        <div><div className="text-[10px] uppercase text-sky-400 font-bold">Session Code</div><div className="text-2xl font-mono font-bold text-white tracking-widest" data-testid="session-code">{sessionID}</div></div>
                        <div className="text-xs text-slate-400 max-w-sm leading-snug" data-testid="setup-summary">
                            {count
                                ? <><b className="text-slate-200">{count} patient screen{count > 1 ? 's' : ''} connected.</b> {summary}</>
                                : <>The candidates' screens join with this code. Connect them now, or later from <b>Screens</b> during a scenario.</>}
                        </div>
                    </div>
                    <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="setup-toggle"
                            className={`h-9 px-3 rounded font-bold text-sm flex items-center gap-1.5 border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${open ? 'bg-slate-700 border-slate-600 text-slate-200' : 'bg-sky-700 hover:bg-sky-600 border-sky-500 text-white'}`}>
                        <Lucide icon="monitor" className="w-4 h-4"/> Connect patient screens <Lucide icon={open ? 'chevron-down' : 'chevron-right'} className="w-3 h-3"/>
                    </button>
                </div>
                {window.RunAids && <window.RunAids.NetworkCheck sessionID={sessionID} />}
                {open && (
                    <>
                        <h2 id="setup-heading" ref={panelRef} className="text-lg font-bold text-white scroll-mt-4">Patient screens</h2>
                        <ScreensPanel sessionID={sessionID} />
                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3 justify-end">
                            <Button onClick={onJoinClick} variant="outline" className="h-9 text-xs whitespace-nowrap">Use this device as a patient screen</Button>
                            {onNewSessionCode && (
                                <Button onClick={() => { if (window.confirm('Start a new session code? Every patient screen paired to ' + sessionID + ' will need to join the new code.')) onNewSessionCode(); }}
                                        variant="outline" className="h-9 text-xs whitespace-nowrap" title="Generate a new session code for a new group">New code</Button>
                            )}
                        </div>
                    </>
                )}
            </section>
        );
    };

    const SetupScreen = ({ onGenerate, savedState, onResume, onReopenDebrief = null, sessionID, onJoinClick, onQuickSim, onDefibSim, onVentSim, onNewSessionCode, auth, initialMode, initialPremadeCategory, onStartScreen = null }) => {
        const { ALL_SCENARIOS, HUMAN_FACTOR_CHALLENGES, Button, Lucide, generateHistory, estimateWeight, calculateWetflag, generateVbg, generateName,
                getScenarioPreviewText, formatProfileTemplate, validateBuilderField, BUILDER_LIMITS, HumanFactorBadge } = window;
        
        const [mode, setMode] = useState(initialMode || null);
        const [category, setCategory] = useState('Any');
        const [age, setAge] = useState('Any');
        const [acuity, setAcuity] = useState('Any'); 
        const [hf, setHf] = useState('hf0');
        const [premadeCategory, setPremadeCategory] = useState(initialPremadeCategory || null);
        // Search across the whole built-in library (title, presenting complaint, patient text).
        const [librarySearch, setLibrarySearch] = useState('');
        // Decision 11 (start-up review 2 Jan 2027, draft): a search box inside each library category, and the
        // lists grow with the page (70% of the window) instead of a fixed 400 px box. To drop it, revert.
        const [catSearch, setCatSearch] = useState('');
        // My scenarios: the signed-in account's saved scenarios (userScenarios/{uid}, see
        // data/auth.js UserScenarios), plus any still saved only in this browser from before.
        const [customScenarios, setCustomScenarios] = useState([]);
        const [myStatus, setMyStatus] = useState('idle');      // idle | loading | ready | denied | unavailable
        const [legacyScenarios, setLegacyScenarios] = useState(() => (window.UserScenarios ? window.UserScenarios.readLegacy() : []));
        const [myNotice, setMyNotice] = useState(null);
        const [myAuthOpen, setMyAuthOpen] = useState(false);
        const [saving, setSaving] = useState(false);
        const [showWetflag, setShowWetflag] = useState(false);

        // ---- WAVE 4b / PART A: QUICK SIM launch options -------------------------------------
        // The facilitator may OPTIONALLY set age/weight/sex/name so WETFLAG and paediatric
        // energy/dosing still work; leaving everything alone gives a sensible adult (40y, 70 kg-ish
        // adult physiology, sinus rhythm). Blank strings mean "use the default", which is why these
        // are strings rather than numbers.
        const [qsAge, setQsAge] = useState('40');
        const [qsWeight, setQsWeight] = useState('');
        // A number box reports '' for text it cannot read ("e", "4-"); without this the sim quietly
        // started a 40-year-old (review 2 Jan 2027).
        const [qsAgeBad, setQsAgeBad] = useState(false);
        // Quick Sim is mostly run with the facilitator driving the obs; starting with nothing attached left
        // the team's monitor on "No sensor detected", which first-timers took for a failed link (review
        // 2 Jan 2027). Ticked by default here; untick when putting the monitoring on is the team's task.
        const [qsMonitored, setQsMonitored] = useState(true);
        const [qsWeightBad, setQsWeightBad] = useState(false);
        const [qsSex, setQsSex] = useState('Male');
        const [qsName, setQsName] = useState('');
        const [qsRhythm, setQsRhythm] = useState('Sinus Rhythm');

        // ---- WAVE 4b / PART C: restricted (RCUK) scenarios ----------------------------------
        // Loaded FROM FIREBASE at runtime, never bundled. Shipped empty but fully wired.
        const [restricted, setRestricted] = useState({ phase: 'idle', scenarios: [], reason: null });
        // The locked panel used to tell a signed-out user to "request access below"
        // when the request-access button only renders once signed in, so it promised a control that was
        // not on screen. The panel now carries its OWN sign-in button, and the instructions for each of
        // the three states name only controls that are actually visible in that state.
        const [restrictedAuthOpen, setRestrictedAuthOpen] = useState(false);
        // Course filter and the open mark sheet. Course scenarios carry `course` (e.g. 'ETC', 'ALS') and
        // `group` (a workshop), so the list is grouped instead of one long column.
        const [restrictedCourse, setRestrictedCourse] = useState('All');
        const [markSheetFor, setMarkSheetFor] = useState(null);

        const [buildId, setBuildId] = useState(null);
        const [buildTitle, setBuildTitle] = useState("");
        const [buildName, setBuildName] = useState("");
        const [buildAge, setBuildAge] = useState(40);
        const [buildSex, setBuildSex] = useState("Male");
        const [buildCat, setBuildCat] = useState("Medical");
        const [buildDesc, setBuildDesc] = useState("A 40-year-old male with chest pain.");
        const [buildPMH, setBuildPMH] = useState("Hypertension");
        const [buildDhx, setBuildDhx] = useState("Nil");
        const [buildAllergies, setBuildAllergies] = useState("NKDA");
        const [buildDifficulty, setBuildDifficulty] = useState("Intermediate");
        const [buildCxrUrl, setBuildCxrUrl] = useState("");
        const [buildCtUrl, setBuildCtUrl] = useState("");
        // What the monitor's investigation buttons give in this scenario ({ type: choice }, see
        // INVESTIGATIONS.setResult); empty = the scenario's default results.
        const [buildInvResults, setBuildInvResults] = useState({});
        const [buildInvEditing, setBuildInvEditing] = useState(null);
        const [buildLearningObj, setBuildLearningObj] = useState("");
        const [buildCustomActions, setBuildCustomActions] = useState("");
        const [buildVitals, setBuildVitals] = useState({ hr: 80, bpSys: 120, rr: 16, spO2: 98, temp: 37, gcs: 15, rhythm: "Sinus Rhythm" });

        // The freetext brief used to be independent of the structured fields, so a scenario could read
        // "40-year-old male" while the age field said 7. Keep it derived until the user edits it, then
        // flag it as stale instead of silently overwriting their words.
        const [descDirty, setDescDirty] = useState(false);
        const autoDesc = (a, s, t) => `A ${a}-year-old ${String(s || 'patient').toLowerCase()} with ${(t || 'an undifferentiated presentation').toLowerCase()}.`;
        useEffect(() => {
            if (!descDirty) setBuildDesc(autoDesc(buildAge, buildSex, buildTitle));
        }, [buildAge, buildSex, buildTitle, descDirty]);
        const descStale = descDirty && !String(buildDesc).includes(String(buildAge));

        const builderErrors = {
            age: validateBuilderField('age', buildAge),
            hr: validateBuilderField('hr', buildVitals.hr),
            bpSys: validateBuilderField('bpSys', buildVitals.bpSys),
            rr: validateBuilderField('rr', buildVitals.rr),
            spO2: validateBuilderField('spO2', buildVitals.spO2),
            gcs: validateBuilderField('gcs', buildVitals.gcs),
            temp: validateBuilderField('temp', buildVitals.temp)
        };
        const builderInvalid = Object.values(builderErrors).some(Boolean);
        const FieldError = ({ msg }) => msg ? <div className="text-[10px] text-red-400 mt-0.5">{msg}</div> : null;
        const fieldClass = (msg) => `w-full bg-slate-900 border rounded p-2 text-white placeholder-slate-400 ${msg ? 'border-red-500' : 'border-slate-600'}`;

        const scenariosAvailable = ALL_SCENARIOS && ALL_SCENARIOS.length > 0;

        // JSON.parse succeeding says nothing about shape. A hand-edited localStorage entry or an
        // arbitrary .json file used to be accepted wholesale and then crashed the scenario list on
        // the first `.title.toLowerCase()`.
        const isValidScenarioShape = (s) => !!s && typeof s === 'object' && !Array.isArray(s)
            && typeof s.id === 'string' && s.id.length > 0
            && typeof s.title === 'string' && s.title.length > 0;

        const sanitiseScenarioList = (raw) => {
            const list = Array.isArray(raw) ? raw : [raw];
            return list.filter(isValidScenarioShape);
        };

        // Saving needs an account. Signed out, the Builder still runs a scenario, it just is not kept.
        const US = window.UserScenarios || null;
        const accountsOn = !!(US && auth && auth.available);
        const uid = (accountsOn && auth.phase === 'signedIn' && auth.user && auth.user.uid) || null;
        const canSave = !!uid && myStatus === 'ready';
        const AuthModalComponent = window.AuthModal || null;

        useEffect(() => {
            if (!uid || !US) { setCustomScenarios([]); setMyStatus('idle'); if (US) US.cache = []; return; }
            setMyStatus('loading');
            const stop = US.subscribe(uid, list => { setCustomScenarios(list); setMyStatus('ready'); }, reason => setMyStatus(reason));
            return () => { stop(); US.cache = []; };
        }, [uid]);
        useEffect(() => { if (uid) { setMyAuthOpen(false); setRestrictedAuthOpen(false); } }, [uid]);

        const saveFailed = (e) => alert('Could not save to your account: ' + ((e && e.message) || 'the database refused it') + '.');
        const legacyConflicts = canSave ? US.compareWithAccount(legacyScenarios, customScenarios).conflicts : [];
        const addingLegacy = useRef(false);   // a second click while the first is saving does nothing
        const addLegacyToAccount = () => {
            if (!canSave || !legacyScenarios.length || addingLegacy.current) return;
            // Only what the account now holds leaves this device. A scenario with the same id but
            // different content stays here, to be added as a copy or removed on purpose.
            const { add, conflicts } = US.compareWithAccount(legacyScenarios, customScenarios);
            if (customScenarios.length + add.length > US.MAX) {
                alert(`Your account holds up to ${US.MAX} scenarios. Delete some first, then add these.`);
                return;
            }
            addingLegacy.current = true;
            US.saveMany(uid, add, customScenarios).then(n => {
                US.writeLegacy(conflicts);
                setLegacyScenarios(conflicts);
                setMyNotice((n ? `Added ${n} scenario(s) from this device to your account.` : conflicts.length ? 'Nothing was added.' : 'Those scenarios were already in your account.')
                    + (conflicts.length ? ` ${conflicts.length} kept on this device: your account has a different version of the same scenario.` : ''));
            }).catch(saveFailed).finally(() => { addingLegacy.current = false; });
        };
        // The versions that differ from the account's, added beside them under their own ids.
        const addLegacyAsCopies = () => {
            if (!canSave || !legacyConflicts.length || addingLegacy.current) return;
            const { add } = US.compareWithAccount(legacyConflicts.map(US.asCopy), customScenarios);
            if (customScenarios.length + add.length > US.MAX) {
                alert(`Your account holds up to ${US.MAX} scenarios. Delete some first, then add these.`);
                return;
            }
            addingLegacy.current = true;
            const rest = legacyScenarios.filter(l => !legacyConflicts.includes(l));
            US.saveMany(uid, add, customScenarios).then(n => {
                US.writeLegacy(rest);
                setLegacyScenarios(rest);
                setMyNotice(n ? `Added ${n} scenario(s) from this device to your account as copies.` : 'Those copies were already in your account.');
            }).catch(saveFailed).finally(() => { addingLegacy.current = false; });
        };
        const discardLegacy = () => {
            if (!window.confirm(`Remove ${legacyScenarios.length} scenario(s) saved on this device? They are not in your account, so this cannot be undone.`)) return;
            US.clearLegacy();
            setLegacyScenarios([]);
        };

        // Everything typed in the Builder, as one object: compared to see what the author changed,
        // and kept over a same-window Google sign-in.
        const form = { id: buildId, title: buildTitle, name: buildName, age: buildAge, sex: buildSex, cat: buildCat, desc: buildDesc, descDirty,
            pmh: buildPMH, dhx: buildDhx, allergies: buildAllergies, difficulty: buildDifficulty, cxrUrl: buildCxrUrl, ctUrl: buildCtUrl,
            invResults: buildInvResults, learningObj: buildLearningObj, customActions: buildCustomActions, vitals: buildVitals, hf, showWetflag };
        const applyForm = (f) => {
            setBuildId(f.id); setBuildTitle(f.title); setBuildName(f.name); setBuildAge(f.age); setBuildSex(f.sex); setBuildCat(f.cat);
            setBuildDesc(f.desc); setDescDirty(f.descDirty); setBuildPMH(f.pmh); setBuildDhx(f.dhx); setBuildAllergies(f.allergies);
            setBuildDifficulty(f.difficulty); setBuildCxrUrl(f.cxrUrl); setBuildCtUrl(f.ctUrl); setBuildInvResults(f.invResults); setBuildInvEditing(null);
            setBuildLearningObj(f.learningObj); setBuildCustomActions(f.customActions); setBuildVitals(f.vitals); setHf(f.hf);
        };
        // The Builder as it is now, for a save that is confirmed later.
        const builderNow = useRef(null);
        builderNow.current = { form, mode };
        const saveSeq = useRef(0);
        // The account's scenario being edited ({ scenario, form as loaded }), or null for a new one.
        // Saving changes only the fields the author changed (see patchScenario).
        const buildOrigRef = useRef(null);
        // A blank Builder. After a save the next scenario built is a new one, not the saved one again.
        const BLANK_FORM = { id: null, title: "", name: "", age: 40, sex: "Male", cat: "Medical", desc: autoDesc(40, "Male", ""), descDirty: false,
            pmh: "Hypertension", dhx: "Nil", allergies: "NKDA", difficulty: "Intermediate", cxrUrl: "", ctUrl: "", invResults: {}, learningObj: "", customActions: "",
            vitals: { hr: 80, bpSys: 120, rr: 16, spO2: 98, temp: 37, gcs: 15, rhythm: "Sinus Rhythm" }, hf: 'hf0' };
        const newBuilder = () => {
            buildOrigRef.current = null;
            applyForm(BLANK_FORM);
        };
        // mine: one of the account's own scenarios, which saving updates whatever its id looks like.
        // Anything else (a library or course scenario) is a starting point for a new one.
        const loadIntoBuilder = (s, mine = false) => {
            const f = {
                id: mine ? s.id : `CUST_${Date.now()}`,
                title: s.title,
                name: s.patientName || "",
                age: s.patientAge ?? 40,   // a newborn is 0, not 40
                sex: s.sex || "Male",
                cat: s.category,
                desc: formatProfileTemplate(s.patientProfileTemplate || s.profile, s.patientAge ?? window.getPreviewAge(s), s.sex || 'Male'),
                descDirty: true,
                pmh: Array.isArray(s.pmh) ? s.pmh.join(", ") : (s.pmh || ""),
                dhx: Array.isArray(s.dhx) ? s.dhx.join(", ") : (s.dhx || "Nil"),
                allergies: Array.isArray(s.allergies) ? s.allergies.join(", ") : (s.allergies || "NKDA"),
                difficulty: (typeof s.difficulty === 'string' && s.difficulty) || "Intermediate",
                cxrUrl: s.customImages?.xray || "",
                ctUrl: s.customImages?.ct || "",
                invResults: (s.invResults && typeof s.invResults === 'object') ? s.invResults : {},
                learningObj: Array.isArray(s.learningObjectives) ? s.learningObjectives.join(', ') : (s.instructorBrief?.learningObjectives?.join(', ') || ''),
                customActions: Array.isArray(s.customActions) ? s.customActions.join(', ') : '',
                // ?? not ||: an arrest's HR 0 / BP 0 must survive into the Builder (|| turned a VF
                // arrest into VF with HR 80 and BP 120).
                vitals: {
                    hr: s.vitalsMod?.hr ?? s.vitals?.hr ?? 80,
                    bpSys: s.vitalsMod?.bpSys ?? s.vitals?.bpSys ?? 120,
                    rr: s.vitalsMod?.rr ?? s.vitals?.rr ?? 16,
                    spO2: s.vitalsMod?.spO2 ?? s.vitals?.spO2 ?? 98,
                    temp: s.vitalsMod?.temp ?? s.vitals?.temp ?? 37,
                    gcs: s.vitalsMod?.gcs ?? s.vitals?.gcs ?? 15,
                    rhythm: s.ecg?.type || "Sinus Rhythm"
                },
                hf: (s.hf && s.hf.id) || 'hf0',
                showWetflag
            };
            buildOrigRef.current = mine ? { scenario: s, form: f } : null;
            applyForm(f);
            setMode('builder');
        };

        // Signing in with Google in this window leaves the page (data/auth.js says when), and so do the
        // browser's Back and Reload. What is in the Builder is kept in this tab until the page comes
        // back, then put back and the copy deleted. Not after signing out: the next person may not be the author.
        const wasSignedIn = useRef(false);
        const signedOutHere = useRef(false);
        useEffect(() => { signedOutHere.current = !uid && (signedOutHere.current || wasSignedIn.current); wasSignedIn.current = !!uid; }, [uid]);
        const DRAFT_KEY = 'emsim.builderDraft';
        useEffect(() => {
            try {
                const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
                sessionStorage.removeItem(DRAFT_KEY);
                if (d && d.form && d.form.vitals && !window.SimSnapshot.beforeSignOut(d.savedAt)) {
                    buildOrigRef.current = d.orig || null;
                    applyForm(d.form);
                    setShowWetflag(d.form.showWetflag === true);
                    setMode('builder');
                }
            } catch (e) {}
            const leaving = () => {
                if (builderNow.current.mode !== 'builder') return;
                try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ form: builderNow.current.form, orig: buildOrigRef.current, savedAt: Date.now() })); } catch (e) {}
            };
            // Leaving any other way: only a form with something changed in it.
            const pageLeft = () => {
                const now = builderNow.current.form, was = (buildOrigRef.current && buildOrigRef.current.form) || BLANK_FORM;
                if (!signedOutHere.current && Object.keys(BLANK_FORM).some(k => JSON.stringify(now[k]) !== JSON.stringify(was[k]))) leaving();
            };
            const stayed = () => { try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) {} };
            window.addEventListener('emsim-signin-leaving', leaving);
            window.addEventListener('emsim-signin-stayed', stayed);
            window.addEventListener('pagehide', pageLeft);
            window.addEventListener('pageshow', stayed);   // the browser kept the page itself, form and all
            return () => { window.removeEventListener('pagehide', pageLeft); window.removeEventListener('pageshow', stayed); window.removeEventListener('emsim-signin-leaving', leaving); window.removeEventListener('emsim-signin-stayed', stayed); };
        }, []);

        const exportCustomScenarios = () => {
            const list = uid ? customScenarios : legacyScenarios;
            if (!list.length) return alert("No custom scenarios to export.");
            const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = `em_evidence_scenarios_${Date.now()}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 0);
        };

        const importCustomScenariosFile = (e) => {
            const file = e.target.files[0]; if (!file) return;
            if (!canSave) { e.target.value = ''; alert('Sign in to import scenarios into your account.'); return; }
            const reader = new FileReader();
            reader.onerror = () => { alert('Could not read the selected scenario file. Please try another JSON export.'); e.target.value = ''; };
            reader.onload = (ev) => {
                try {
                    const parsed = JSON.parse(ev.target.result);
                    const rawCount = Array.isArray(parsed) ? parsed.length : 1;
                    const list = sanitiseScenarioList(parsed);
                    const rejected = rawCount - list.length;
                    if (list.length === 0) { alert('Import failed: no valid scenarios found (each needs an id and a title).'); return; }
                    US.saveMany(uid, list, customScenarios).then(added => {
                        const full = list.length > added && customScenarios.length + added >= US.MAX;
                        alert(`Imported ${added} new scenario(s) into your account.` + (rejected > 0 ? ` ${rejected} skipped (invalid shape).` : '')
                            + (full ? ` Your account holds up to ${US.MAX}, so some were not added.` : ''));
                    }).catch(saveFailed);
                } catch (err) { alert('Import failed: ' + err.message); }
            };
            reader.readAsText(file);
            e.target.value = '';
        };

        const DIFF_COLOURS = { Beginner: 'bg-emerald-900/50 text-emerald-400 border-emerald-800', Intermediate: 'bg-amber-900/50 text-amber-400 border-amber-800', Advanced: 'bg-red-900/50 text-red-400 border-red-800' };
        // An imported file can hold a difficulty that is not text: no badge, rather than the whole list failing.
        const DiffBadge = ({ d }) => d && typeof d === 'string' ? <span className={`text-[9px] px-1 rounded border ${DIFF_COLOURS[d] || DIFF_COLOURS.Intermediate}`}>{d.toUpperCase()}</span> : null;

        // The whole scenario a Builder form describes.
        const scenarioFromForm = (f, finalName) => {
            const finalAge = Number(f.age);
            const weight = finalAge < 18 ? estimateWeight(finalAge) : null;
            const wetflag = weight ? calculateWetflag(finalAge, weight) : null;

            const bpSys = Number(f.vitals.bpSys);
            const safeVitals = {
                hr: Number(f.vitals.hr),
                bpSys: bpSys,
                rr: Number(f.vitals.rr),
                spO2: Number(f.vitals.spO2),
                temp: Number(f.vitals.temp),
                gcs: Number(f.vitals.gcs),
                bpDia: Math.floor(bpSys * 0.65)
            };

            return {
                title: f.title,
                category: f.cat,
                ageRange: finalAge < 18 ? "Paediatric" : "Adult",
                acuity: 'Majors',
                patientAge: finalAge,
                patientName: finalName,
                sex: f.sex,
                patientProfileTemplate: f.desc,
                profile: f.desc,
                presentingComplaint: f.title,
                vitalsMod: safeVitals,
                vitals: safeVitals,
                pmh: f.pmh.split(',').map(s=>s.trim()),
                dhx: f.dhx.split(',').map(s=>s.trim()),
                allergies: f.allergies.split(',').map(s=>s.trim()),
                difficulty: f.difficulty,
                customImages: { xray: f.cxrUrl || null, ct: f.ctUrl || null },
                invResults: f.invResults,
                learningObjectives: f.learningObj.split(',').map(s=>s.trim()).filter(Boolean).length ? f.learningObj.split(',').map(s=>s.trim()).filter(Boolean) : [],
                customActions: f.customActions.split(',').map(s=>s.trim()).filter(Boolean),
                instructorBrief: { progression: "Custom Scenario", interventions: [], learningObjectives: f.learningObj.split(',').map(s=>s.trim()).filter(Boolean).length ? f.learningObj.split(',').map(s=>s.trim()).filter(Boolean) : [] },
                vbgClinicalState: "normal",
                ecg: { type: f.vitals.rhythm || "Sinus Rhythm", findings: f.vitals.rhythm || "Normal" },
                chestXray: { findings: "Unremarkable" },
                weight: weight,
                wetflag: wetflag,
                showWetflag: f.showWetflag,
                hf: HUMAN_FACTOR_CHALLENGES.find(h => h.id === f.hf) || HUMAN_FACTOR_CHALLENGES[0]
            };

        };

        // Editing one of the account's scenarios: the stored record with only what the author changed.
        // The Builder shows part of a scenario, so everything it does not show (a stated weight, the
        // diastolic, the instructor's progression, X-ray findings, evolution...) stays as it was.
        const MERGED_FIELDS = ['vitals', 'vitalsMod', 'customImages', 'instructorBrief'];
        const patchScenario = (orig, before, after) => {
            const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
            const out = { ...orig };
            Object.keys(after).forEach(k => {
                if (same(before[k], after[k])) return;
                // The complaint follows the title only where it was the title.
                if (k === 'presentingComplaint' && orig[k] !== orig.title) return;
                // Obs are written where the scenario keeps them, not half-copied into the other place.
                if ((k === 'vitals' && !orig.vitals && orig.vitalsMod) || (k === 'vitalsMod' && !orig.vitalsMod && orig.vitals)) return;
                if (MERGED_FIELDS.includes(k) && orig[k] && typeof orig[k] === 'object') {
                    out[k] = { ...orig[k] };
                    Object.keys(after[k]).forEach(j => { if (!same(before[k][j], after[k][j])) out[k][j] = after[k][j]; });
                } else out[k] = after[k];
            });
            return out;
        };

        // run: start it straight away. Signed out it only runs; signed in it is saved first.
        const saveCustomScenario = (run = true) => {
            if(!buildTitle.trim()) return alert("Please add a title");
            // Reject rather than clamp: a silently corrected age used to reclassify the scenario as
            // paediatric and produce WETFLAG doses for a patient the facilitator never described.
            const problems = Object.values(builderErrors).filter(Boolean);
            if (problems.length) return alert("Please correct the following before running:\n\n" + problems.join("\n"));

            // Saving cuts a longer title (data/auth.js forStorage), which could lose the part that tells two apart.
            if (canSave && buildTitle.length > US.TITLE_MAX) return alert(`The title is ${buildTitle.length} characters long. Please shorten it to ${US.TITLE_MAX} or fewer before saving.`);

            const finalName = buildName.trim() || generateName(buildSex);
            const orig = buildOrigRef.current;
            const built = scenarioFromForm(form, finalName);
            const newScen = orig
                ? patchScenario(orig.scenario, scenarioFromForm(orig.form, orig.form.name === buildName ? finalName : orig.form.name), built)
                : { id: buildId || `CUST_${Date.now()}`, ...built };

            if (!canSave) { if (run) handleGenerate(newScen, true); return; }
            if (!customScenarios.some(c => c.id === newScen.id) && customScenarios.length >= US.MAX) {
                alert(`Your account holds up to ${US.MAX} scenarios. Delete one to save another.` + (run ? ' This one will run without being saved.' : ''));
                if (run) handleGenerate(newScen, true);
                return;
            }
            setBuildId(newScen.id);
            if (run) {
                // The write is queued by Firebase, so the run need not wait for it.
                US.save(uid, newScen).catch(saveFailed);
                handleGenerate(newScen, true);
                return;
            }
            setSaving(true);
            // The save is confirmed later, and typing may go on meanwhile: the Builder is cleared only
            // if it still holds exactly what was saved.
            const seq = ++saveSeq.current;
            const savedForm = JSON.stringify({ ...form, id: newScen.id });
            // Firebase only confirms a save once the server has it. Offline, it waits for the
            // connection, so say so rather than leaving "Saving…" up with the buttons disabled.
            let done = false;
            const slow = setTimeout(() => {
                if (done || seq !== saveSeq.current) return;
                setSaving(false);
                setMyNotice(`Not connected: "${newScen.title}" will save to your account when the connection comes back. Keep this page open until then.`);
            }, 10000);
            US.save(uid, newScen).then(() => {
                const now = builderNow.current;
                if (JSON.stringify(now.form) !== savedForm) {
                    setMyNotice(`Saved "${newScen.title}" to your account. What you have changed since is still here and is not saved yet.`);
                    return;
                }
                setMyNotice(`Saved "${newScen.title}" to your account.`);
                newBuilder();
                if (now.mode === 'builder') setMode('custom');
            }).catch(saveFailed).finally(() => { done = true; clearTimeout(slow); if (seq === saveSeq.current) setSaving(false); });
        };

        // mine: one of the user's own scenarios (My scenarios or the Builder), whatever its id.
        const handleGenerate = (base, mine = false) => {
             if (!scenariosAvailable) { alert("Scenarios failed to load. Please refresh the page."); return; }
             try {
                 let selectedBase = base;
                 if (!base && mode === 'random') {
                     let pool = ALL_SCENARIOS.filter(s => 
                        (category === 'Any' || s.category === category) && 
                        (age === 'Any' || s.ageRange === age) &&
                        (acuity === 'Any' || s.acuity === acuity)
                     );
                     if (pool.length === 0) { alert("No scenarios match filters."); return; }
                     selectedBase = pool[Math.floor(Math.random() * pool.length)];
                 }

                 const selectedHf = HUMAN_FACTOR_CHALLENGES.find(h => h.id === hf) || HUMAN_FACTOR_CHALLENGES[0];

                 if (selectedBase.id.startsWith('CUST_')) {
                     // Custom scenarios are built at runtime and never pass through processScenarios,
                     // so enrich them here. Without this the live observations screen loads with no
                     // equipment list, no guideline links, no investigations and no VBG result.
                     const enriched = window.enrichScenario ? window.enrichScenario(selectedBase) : selectedBase;
                     const ready = {
                         ...enriched,
                         vbg: enriched.vbg || generateVbg(enriched.vbgClinicalState || "normal"),
                         showWetflag,
                         hf: selectedBase.hf || selectedHf
                     };
                     // The Builder's chosen investigation results (shown as changed on the controller,
                     // where they can still be changed or undone).
                     const I = window.INVESTIGATIONS;
                     onGenerate(I && I.applyResultSpecs ? I.applyResultSpecs(ready, selectedBase.invResults) : ready, {});
                     return;
                 }

                 if (mine) {
                     // Imported under its own id: enriched and given its chosen results like any other
                     // custom scenario, and filled in from its template like a library one.
                     const own = window.generatePatientFromTemplate(window.enrichScenario ? window.enrichScenario(selectedBase) : selectedBase, { hf: selectedBase.hf || selectedHf, showWetflag });
                     const I = window.INVESTIGATIONS;
                     onGenerate(I && I.applyResultSpecs ? I.applyResultSpecs(own, selectedBase.invResults) : own, {});
                     return;
                 }

                 const generated = window.generatePatientFromTemplate(selectedBase, { hf: selectedHf, showWetflag, usePreviewAge: true });
                 onGenerate(generated, {});
             } catch (err) { console.error("Generator Error:", err); alert("Error generating scenario: " + err.message); }
        };

        // ---- QUICK SIM validation + launch --------------------------------------------------
        // Reuses validateBuilderField (the SAME validator the Builder and the live vitals-control
        // modal use) so an out-of-range age or weight is rejected identically everywhere.
        const qsAgeError = qsAgeBad ? 'Type the age as a number of years.' : (qsAge === '' ? null : validateBuilderField('age', qsAge));
        const qsWeightError = qsWeightBad ? 'Type the weight as a number of kg, or leave it empty.' : (qsWeight === '' ? null : validateBuilderField('weight', qsWeight));
        const qsInvalid = !!(qsAgeError || qsWeightError);
        const qsResolvedAge = qsAge === '' ? 40 : Number(qsAge);
        const qsAutoWeight = (!qsWeight && qsResolvedAge < 18) ? estimateWeight(qsResolvedAge) : null;

        const launchQuickSim = () => {
            if (qsInvalid) return;
            if (!onQuickSim) { alert('Quick Sim is unavailable in this build.'); return; }
            onQuickSim({
                age: qsAge === '' ? 40 : Number(qsAge),
                weight: qsWeight === '' ? null : Number(qsWeight),
                sex: qsSex,
                name: qsName,
                rhythm: qsRhythm,
                monitored: qsMonitored,
                showWetflag: false   // the WETFLAG option is not offered for Quick Sim; a tick left on another tab must not leak in
            });
        };

        // ---- RESTRICTED SECTION -------------------------------------------------------------
        // A clear locked state, a sign-in / request-access path, and NO errors or console
        // noise when Firebase Auth has never been enabled. The client-side check below controls the
        // UI ONLY — the real enforcement is the database rules (database.rules.json), which is why
        // we still attempt the read and treat PERMISSION_DENIED as a normal locked outcome.
        // Each course (ALS, ETC, CABC) has its own entitlement; the section opens if the account holds any.
        const heldCourses = (window.COURSE_ACCESS || [{ key: 'rcuk' }]).map(c => c.key).filter(k => !!(auth && auth.has && auth.has(k)));
        const heldKey = heldCourses.join(',');
        const restrictedUnlocked = heldCourses.length > 0;
        useEffect(() => {
            if (!restrictedUnlocked) { setRestricted({ phase: 'locked', scenarios: [], reason: null }); return; }
            let cancelled = false;
            setRestricted({ phase: 'loading', scenarios: [], reason: null });
            (window.loadRestrictedScenarios ? window.loadRestrictedScenarios(heldCourses) : Promise.resolve({ ok: false, reason: 'unavailable', scenarios: [] }))
                .then(res => {
                    if (cancelled) return;
                    setRestricted({
                        // Entitled but the read failed (offline, rules not published): say so, not a blank list.
                        phase: res.ok ? (res.scenarios.length ? 'ready' : 'empty') : 'error',
                        scenarios: res.scenarios,
                        reason: res.reason
                    });
                });
            return () => { cancelled = true; };
            // Read again each time the section is opened, so a course just uploaded shows up.
        }, [heldKey, !!(premadeCategory && premadeCategory.restricted)]);

        const RestrictedSection = () => {
            const signedIn = !!(auth && auth.phase === 'signedIn');
            const status = (auth && auth.profile && auth.profile.status) || null;
            const CourseAccessList = window.CourseAccessList || null;
            const missingCourses = (window.COURSE_ACCESS || []).filter(c => !heldCourses.includes(c.key));
            // ITEM 5: the same modal the header's account button opens. Read off window so this screen
            // keeps working if data/auth.js never loaded (the no-accounts deployment).
            const AuthModalComponent = window.AuthModal || null;
            return (
                <div className="space-y-3">
                    <div className="flex items-center gap-2 mb-2">
                        <Button variant="secondary" onClick={() => setPremadeCategory(null)} className="h-8 px-2 text-xs"><Lucide icon="arrow-left" /> Back</Button>
                        <h3 className="text-lg font-bold text-amber-400 flex items-center gap-2">
                            <Lucide icon={restrictedUnlocked ? 'unlock' : 'lock'} className="w-4 h-4"/> Course scenarios
                        </h3>
                    </div>

                    {restrictedUnlocked && missingCourses.length > 0 && CourseAccessList && (
                        <div className="bg-slate-900 border border-slate-700 rounded-lg p-3 space-y-2" data-testid="course-access-more">
                            <p className="text-xs text-slate-400">Each course is approved separately. You can see {heldCourses.map(k => ((window.COURSE_ACCESS || []).find(c => c.key === k) || { short: k }).short).join(' and ')}.</p>
                            <CourseAccessList auth={auth} compact />
                            {auth.notice && <div className="text-xs text-emerald-300">{auth.notice}</div>}
                            {auth.error && <div className="text-xs text-red-300">{auth.error}</div>}
                        </div>
                    )}

                    {!restrictedUnlocked ? (
                        <div className="bg-slate-900 border border-amber-700/60 rounded-lg p-4 space-y-3">
                            <div className="flex items-start gap-3">
                                <Lucide icon="lock" className="w-6 h-6 text-amber-400 flex-none mt-0.5"/>
                                <div className="text-sm text-slate-300 space-y-2">
                                    <p className="font-bold text-amber-300">This section is locked.</p>
                                    <p>It holds scenarios from specific courses (for example ALS, ETC, CABC and others). They are copyrighted, so they cannot be distributed with the app and are only released to approved course faculty and participants.</p>
                                    <p className="text-slate-400">Everything else in the simulator — all {ALL_SCENARIOS.length} built-in scenarios, Quick Sim, the monitor, the defibrillator and the debrief — needs no account at all.</p>
                                </div>
                            </div>

                            <div className="border-t border-slate-800 pt-3 text-xs space-y-2">
                                {!auth || !auth.available ? (
                                    <p className="text-slate-400">Accounts are not switched on for this deployment yet, so there is nothing to sign in to. Nothing is broken — this section will unlock once the owner enables it.</p>
                                ) : !signedIn ? (
                                    /* SIGNED OUT. Exactly one control is offered and it is right here; the
                                       request-access button is described as appearing AFTER sign-in, which
                                       is what actually happens. */
                                    <div className="space-y-2">
                                        <p className="text-slate-400">You are not signed in. Sign in first — the <b>Request access</b> button appears here once you are, and access is then granted by the owner.</p>
                                        <Button onClick={() => setRestrictedAuthOpen(true)} variant="outline" className="h-8 px-3 text-xs text-sky-300 border-sky-500/60">
                                            <Lucide icon="log-in" className="w-3 h-3 mr-1"/> Sign in or create an account
                                        </Button>
                                        <p className="text-slate-400">The account button in the header does the same thing.</p>
                                        {AuthModalComponent && restrictedAuthOpen && (
                                            <AuthModalComponent auth={auth} onClose={() => { if (auth.clearFeedback) auth.clearFeedback(); setRestrictedAuthOpen(false); }} context="Sign in, then request access to course scenarios." />
                                        )}
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <p className="text-slate-400">
                                            Signed in as <span className="text-slate-200 font-bold">{auth.user && auth.user.email}</span>.
                                            {status === 'rejected'
                                                ? ' Your access request was not approved.'
                                                : ' Each course is approved separately. If you teach or attend one, request access to it below (also available from your account, top right).'}
                                        </p>
                                        {CourseAccessList && <CourseAccessList auth={auth} compact />}
                                        {auth.notice && <div className="text-emerald-300">{auth.notice}</div>}
                                        {auth.error && <div className="text-red-300">{auth.error}</div>}
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : restricted.phase === 'loading' ? (
                        <div className="text-center text-slate-400 py-8 text-sm">Loading course scenarios…</div>
                    ) : restricted.phase === 'error' ? (
                        <div className="bg-slate-900 border border-red-800 rounded-lg p-4 text-sm text-slate-300 space-y-2" role="alert">
                            <p className="font-bold text-red-300">Course scenarios could not be loaded.</p>
                            <p className="text-slate-400">{restricted.reason === 'denied' ? 'The database refused the read. If access was granted recently, sign out and in again.' : 'Check the internet connection, then go Back and open Course scenarios again.'}</p>
                        </div>
                    ) : restricted.phase === 'empty' ? (
                        <div className="bg-slate-900 border border-slate-700 rounded-lg p-4 text-sm text-slate-300 space-y-2">
                            <p className="font-bold text-emerald-400">Unlocked — but there is nothing here yet.</p>
                            <p className="text-slate-400">No scenarios have been added for your course{heldCourses.length > 1 ? 's' : ''} yet. An admin uploads them from Admin, Course scenarios (see the “Restricted scenarios” section of README.md).</p>
                        </div>
                    ) : (() => {
                        const MS = window.MarkScheme;
                        const courseOf = MS ? MS.courseOf : (x => x.course || 'Other');
                        const courses = Array.from(new Set(restricted.scenarios.map(courseOf)));
                        const course = courses.includes(restrictedCourse) ? restrictedCourse : 'All';
                        const shown = restricted.scenarios.filter(s => course === 'All' || courseOf(s) === course);
                        const groups = MS ? MS.groupScenarios(shown) : [{ key: '', scenarios: shown }];
                        return (
                        <div className="space-y-2">
                            {courses.length > 1 && (
                                <div className="flex flex-wrap gap-1" role="group" aria-label="Course">
                                    {['All', ...courses].map(c => (
                                        <button key={c} type="button" aria-pressed={course === c} onClick={() => setRestrictedCourse(c)}
                                            className={`h-8 px-3 rounded border text-xs font-bold ${course === c ? 'bg-amber-700 border-amber-500 text-white' : 'border-slate-600 text-slate-300 hover:text-white'}`}>{c === 'All' ? 'All courses' : c}</button>
                                    ))}
                                </div>
                            )}
                            <p className="text-[11px] text-amber-300/80">Course material is copyrighted: use it on the course it belongs to, and do not copy or share it.</p>
                            {/* grid-cols-1 is minmax(0, 1fr): without it a long case summary widened the column
                                past the screen, pushing Mark sheet, Edit and Load out of sight. */}
                            <div className="grid grid-cols-1 gap-2 max-h-[60vh] overflow-y-auto pr-2">
                            {groups.map(g => (
                                <div key={g.key} className="space-y-2">
                                    {g.key && groups.length > 1 && <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mt-2">{g.key}</h4>}
                            {/* These run through the EXACT same handleGenerate/loadIntoBuilder
                                path as a built-in scenario — no special-casing downstream. */}
                            {g.scenarios.map(s => (
                                <div key={s.id} className="flex flex-wrap gap-2 justify-between items-center bg-amber-950/20 hover:bg-amber-900/20 p-3 rounded border border-amber-800/50 group">
                                    {/* On a phone the buttons drop below the title rather than overlap it. */}
                                    <div className="flex-1 min-w-[12rem]">
                                        <div className="font-bold text-slate-200 group-hover:text-white flex flex-wrap items-center gap-2">
                                            {s.title}
                                            {/* The course this scenario belongs to. It used to say "restricted", which read as still
                                                locked to an account that had just been given access. */}
                                            <span className="text-[9px] bg-emerald-900/40 text-emerald-300 px-1 rounded border border-emerald-700 uppercase font-bold" data-testid="course-badge">{(s.course && String(s.course).trim()) || ((window.COURSE_ACCESS || []).find(c => c.key === s.courseKey) || { short: 'Course' }).short}</span>
                                            <DiffBadge d={s.difficulty}/>
                                        </div>
                                        <div className="text-xs text-slate-400 truncate">{getScenarioPreviewText(s)}</div>
                                    </div>
                                    <div className="flex gap-2 flex-none">
                                        {window.MarkScheme && window.MarkScheme.get(s) && <Button onClick={() => setMarkSheetFor(s)} variant="outline" className="h-8 text-xs px-3">Mark sheet</Button>}
                                        <Button onClick={() => loadIntoBuilder(s)} variant="secondary" className="h-8 text-xs px-3">Edit</Button>
                                        <Button onClick={() => handleGenerate(s)} variant="primary" className="h-8 text-xs px-3">Load</Button>
                                    </div>
                                </div>
                            ))}
                                </div>
                            ))}
                            </div>
                            {markSheetFor && window.MarkScheme && <window.MarkScheme.MarkSheetModal scenario={markSheetFor} onClose={() => setMarkSheetFor(null)} />}
                        </div>
                        );
                    })()}
                </div>
            );
        };

        const premadeCategories = [
            { id: 'Medical', label: 'Adult Medical', icon: 'stethoscope', filter: s => s.category === 'Medical' && s.ageRange === 'Adult' },
            { id: 'Trauma', label: 'Trauma', icon: 'ambulance', filter: s => s.category === 'Trauma' },
            { id: 'Paediatric', label: 'Paediatric', icon: 'baby', filter: s => s.ageRange === 'Paediatric' },
            { id: 'Resus', label: 'Cardiac Arrest', icon: 'heart-pulse', filter: s => s.category === 'Cardiac Arrest' },
            { id: 'Toxicology', label: 'Toxicology', icon: 'skull', filter: s => s.category === 'Toxicology' },
            { id: 'ObsGyn', label: 'Obs & Gynae', icon: 'baby', filter: s => s.category === 'Obstetrics & Gynae' },
            { id: 'Elderly', label: 'Geriatrics', icon: 'user', filter: s => s.ageRange === 'Elderly' },
            { id: 'Psychiatric', label: 'Psychiatric', icon: 'brain', filter: s => s.category === 'Psychiatric' },
            { id: 'Ward', label: 'Ward patients', icon: 'bed', filter: s => s.category === 'Ward' },
            // The restricted category. `restricted: true` means it does NOT filter
            // ALL_SCENARIOS at all — its contents come from Firebase at runtime, or it shows locked.
            { id: 'Restricted', label: 'Course scenarios (ALS, ETC, CABC)', icon: restrictedUnlocked ? 'unlock' : 'lock', restricted: true, filter: () => false },
        ];

        // One scenario row in the library (a category list or search results). Called, not mounted.
        const libraryRow = (s) => (
            <div key={s.id} className="flex flex-wrap gap-2 justify-between items-center bg-slate-700/40 hover:bg-slate-700 p-3 rounded border border-slate-600 group">
                <div className="flex-1 min-w-[12rem]">
                    <div className="font-bold text-slate-200 group-hover:text-white flex flex-wrap items-center gap-2">{s.title} {s.acuity === 'Resus' && <span className="text-[9px] bg-red-900/50 text-red-400 px-1 rounded border border-red-800">RESUS</span>} <DiffBadge d={s.difficulty}/></div>
                    <div className="text-xs text-slate-400">{(t => t.length > 60 ? t.substring(0, 60) + '…' : t)(getScenarioPreviewText(s))}</div>
                </div>
                <div className="flex flex-wrap gap-2 justify-end ml-auto max-w-full">
                    {window.RunAids && <Button onClick={() => window.RunAids.addToPlan(s)} variant="outline" className="h-8 text-xs px-2" title="Add to the session plan (top of the library)" data-testid="add-to-plan">+ Plan</Button>}
                    {window.RunAids && <window.RunAids.RunSheetButton scenario={s} example className="h-8 text-xs px-2" />}
                    <Button onClick={() => loadIntoBuilder(s)} variant="secondary" className="h-8 text-xs px-3">Edit</Button>
                    <Button onClick={() => handleGenerate(s)} variant="primary" className="h-8 text-xs px-3">Load</Button>
                </div>
            </div>
        );
        const searchTerms = librarySearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const searchResults = searchTerms.length === 0 ? [] : ALL_SCENARIOS.filter(s => {
            const hay = `${s.title || ''} ${s.presentingComplaint || ''} ${s.category || ''} ${s.patientProfileTemplate || s.profile || ''}`.toLowerCase();
            return searchTerms.every(t => hay.includes(t));
        });
        useEffect(() => { setCatSearch(''); }, [premadeCategory && premadeCategory.id]);
        const catTerms = catSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const inCategory = premadeCategory && premadeCategory.filter ? ALL_SCENARIOS.filter(premadeCategory.filter) : [];
        const catResults = catTerms.length === 0 ? inCategory : inCategory.filter(s => {
            const hay = `${s.title || ''} ${s.presentingComplaint || ''} ${s.category || ''} ${s.patientProfileTemplate || s.profile || ''}`.toLowerCase();
            return catTerms.every(t => hay.includes(t));
        });

        // WHAT TO RUN. Six plain choices, nothing preselected; picking one opens its panel. The
        // patient screens are connected whenever they are needed (a collapsed card below), and
        // the WETFLAG option sits only where a child can come up.
        const MODES = [
            { id: 'premade', label: 'Scenario library', icon: 'book-open', text: 'Pick a ready-made case: medical, trauma, paediatric, arrest and more.' },
            { id: 'random', label: 'Random scenario', icon: 'shuffle', text: 'Generate a case from a few filters.' },
            { id: 'quick', label: 'Quick Sim', icon: 'sliders', text: 'A blank patient. You set the obs and the rhythm as you go.' },
            { id: 'vent', label: 'Ventilator Sim', icon: 'wind', text: 'Transport ventilator scenarios, in Education or Assessment mode.' },
            { id: 'icu', label: 'Anaesthetics / ICU', icon: 'bed', text: 'Anaesthetic emergencies for novice anaesthetists on an anaesthetic machine, and ICU ventilation on the ICU ventilator.' },
            { id: 'defib', label: 'Defib Sim', icon: 'zap', text: 'Defibrillator skills on a tablet defib (Zoll R Series style).' },
            { id: 'custom', label: 'My scenarios', icon: 'folder', text: 'Scenarios you have built or imported, and the scenario builder.' }
        ];
        const modeGroup = mode === 'builder' ? 'custom' : mode;
        const current = MODES.find(m => m.id === modeGroup);
        const pickMode = (m) => { setMode(m); setPremadeCategory(null); };
        const wetflagOption = ['premade', 'random', 'custom', 'builder'].includes(mode) && (
            <label className="flex items-start gap-2 text-xs text-slate-300 mt-4 pt-3 border-t border-slate-700 cursor-pointer">
                <input type="checkbox" aria-label="Show WETFLAG on the monitor" checked={showWetflag} onChange={e => setShowWetflag(e.target.checked)} className="mt-0.5 w-4 h-4 rounded border-slate-500 text-sky-500 focus:ring-sky-500" />
                <span><b className="text-white">Show WETFLAG on the monitor from the start</b> (paediatric scenarios). Off by default; you can show or hide it at any time from Rhythm &amp; resus.</span>
            </label>
        );

        return (
            <div className="max-w-4xl mx-auto p-4 h-full overflow-y-auto space-y-5">
                {savedState && (
                    <div className="bg-emerald-900/30 border border-emerald-500 p-4 rounded-lg flex items-center justify-between gap-3 animate-fadeIn">
                        <div><h3 className="font-bold text-emerald-400">{savedState.live ? 'Scenario paused' : 'Resume Previous?'}</h3><p className="text-sm text-slate-300">{(savedState.scenario && savedState.scenario.title) || 'Saved session'}{savedState.live ? ' is paused where you left it. Return to it, or choose something new below.' : ''}</p></div>
                        <Button onClick={onResume} variant="success" className="flex-none">{savedState.live ? 'Return to scenario' : 'Resume'}</Button>
                    </div>
                )}

                {!savedState && onReopenDebrief && (() => {
                    // Decision 7 (start-up review 2 Jan 2027, draft): the last finished run's debrief, for 24 h.
                    const d = window.LastDebrief && window.LastDebrief.load(sessionID);
                    if (!d) return null;
                    const at = new Date(d.finishedAt);
                    const hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
                    return (
                        <div data-testid="last-debrief" className="bg-slate-800 border border-slate-600 p-3 rounded-lg flex items-center justify-between gap-3">
                            <p className="text-sm text-slate-300 min-w-0"><b className="text-white">Last debrief:</b> {(d.scenario && d.scenario.title) || 'Scenario'}, finished at {hhmm}.</p>
                            <Button onClick={onReopenDebrief} variant="secondary" className="flex-none">Reopen the last debrief</Button>
                        </div>
                    );
                })()}

                {!mode ? (
                    <section aria-labelledby="run-heading" data-testid="mode-chooser">
                        {/* Back to the app's first screen ("What is this device for?"), e.g. to make this
                            device a patient screen instead. */}
                        <div className="flex flex-wrap items-center gap-3 mb-3">
                            {onStartScreen && <Button variant="secondary" onClick={onStartScreen} ariaLabel="Back to the start screen"
                                    className="h-9 px-3 text-sm"><Lucide icon="arrow-left" className="w-4 h-4"/> Start screen</Button>}
                            <h2 id="run-heading" className="text-xl font-bold text-white">What do you want to run?</h2>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {MODES.map(m => (
                                <button key={m.id} type="button" onClick={() => pickMode(m.id)} aria-label={m.label} data-testid={`mode-${m.id}`}
                                        className="text-left flex flex-col items-start justify-start max-sm:grid max-sm:grid-cols-[auto_1fr] max-sm:gap-x-3 max-sm:items-center rounded-lg border-2 border-slate-600 bg-slate-800 hover:border-sky-400 hover:bg-slate-700/60 p-4 max-sm:px-3 max-sm:py-2.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                                    {/* On a phone each option is a compact row: the icon beside the name, the line under it. */}
                                    <Lucide icon={m.icon} className="w-6 h-6 text-sky-300 mb-2 max-sm:mb-0 max-sm:row-span-2"/>
                                    <div className="font-bold text-white">{m.label}</div>
                                    <div className="text-xs text-slate-300 mt-1 max-sm:mt-0 leading-snug">{m.text}</div>
                                </button>
                            ))}
                        </div>
                    </section>
                ) : (
                <div className="bg-slate-800 p-4 sm:p-6 rounded-lg border border-slate-700 shadow-xl">
                    <div className="flex flex-wrap items-center gap-3 mb-5 pb-3 border-b border-slate-700">
                        <Button variant="secondary" onClick={() => pickMode(null)} className="h-9 px-3 text-sm"><Lucide icon="arrow-left" className="w-4 h-4"/> All options</Button>
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">{current && <Lucide icon={current.icon} className="w-5 h-5 text-sky-300"/>}{current ? current.label : ''}</h2>
                        {modeGroup === 'custom' && (
                            <div className="flex gap-1 ml-auto" role="group" aria-label="My scenarios">
                                <button type="button" onClick={() => setMode('custom')} aria-pressed={mode === 'custom'} className={`px-3 h-8 rounded text-xs font-bold ${mode === 'custom' ? 'bg-sky-700 text-white' : 'bg-slate-700 text-slate-300 hover:text-white'}`}>Saved</button>
                                <button type="button" onClick={() => setMode('builder')} aria-pressed={mode === 'builder'} className={`px-3 h-8 rounded text-xs font-bold ${mode === 'builder' ? 'bg-sky-700 text-white' : 'bg-slate-700 text-slate-300 hover:text-white'}`}>Builder</button>
                            </div>
                        )}
                    </div>
                    {/* ============================ WAVE 4b / PART A: QUICK SIM ============================
                        No scenario, no brief, no drugs, no objectives. Just a blank patient whose obs and
                        rhythm the facilitator drives straight to the monitor. Everything on this panel is
                        optional — pressing the button with the defaults gives a 40-year-old in sinus rhythm. */}
                    {mode === 'quick' && (
                        <div className="space-y-4 animate-fadeIn">
                            <div className="bg-sky-950/30 border border-sky-700/50 rounded p-3 text-sm text-slate-300">
                                <p className="font-bold text-sky-300 mb-1 flex items-center gap-2"><Lucide icon="sliders" className="w-4 h-4"/> Quick Sim — obs and rhythm only</p>
                                <p className="text-xs text-slate-400">A blank patient with editable observations, the full rhythm list, arrest/ROSC, the defibrillator and the monitor. No scenario brief, no drug library, no learning objectives. You still get the timer, the event log and a debrief.</p>
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                <div>
                                    <label className="text-[10px] text-slate-400 uppercase">Age (years)</label>
                                    <input aria-label="Age (years)" type="number" min={BUILDER_LIMITS.age.min} max={BUILDER_LIMITS.age.max} value={qsAge} onChange={e => { setQsAge(e.target.value); setQsAgeBad(!!(e.target.validity && e.target.validity.badInput)); }} placeholder="40" className={fieldClass(qsAgeError)}/>
                                    <FieldError msg={qsAgeError}/>
                                </div>
                                <div>
                                    <label className="text-[10px] text-slate-400 uppercase">Weight (kg)</label>
                                    <input aria-label="Weight (kg)" type="number" min={BUILDER_LIMITS.weight.min} max={BUILDER_LIMITS.weight.max} step="0.1" value={qsWeight} onChange={e => { setQsWeight(e.target.value); setQsWeightBad(!!(e.target.validity && e.target.validity.badInput)); }} placeholder={qsAutoWeight ? `auto ${qsAutoWeight}` : 'optional'} className={fieldClass(qsWeightError)}/>
                                    <FieldError msg={qsWeightError}/>
                                </div>
                                <div>
                                    <label className="text-[10px] text-slate-400 uppercase">Sex</label>
                                    <select aria-label="Sex" value={qsSex} onChange={e => setQsSex(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white"><option>Male</option><option>Female</option></select>
                                </div>
                                <div>
                                    <label className="text-[10px] text-slate-400 uppercase">Name</label>
                                    <input aria-label="Name" type="text" value={qsName} onChange={e => setQsName(e.target.value)} placeholder="Quick Sim Patient" className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white placeholder-slate-400"/>
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] text-slate-400 uppercase">Starting rhythm</label>
                                <select aria-label="Starting rhythm" value={qsRhythm} onChange={e => setQsRhythm(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white">
                                    {(window.RHYTHMS ? window.RHYTHMS.SELECTABLE : ['Sinus Rhythm']).map(r => <option key={r} value={r}>{window.RHYTHMS ? window.RHYTHMS.labelFor(r) : r}</option>)}
                                </select>
                                <p className="text-[10px] text-slate-400 mt-1">Changeable at any time from the controller, including every arrest rhythm.</p>
                            </div>

                            {/* Paediatric maths is live in Quick Sim exactly as in a real scenario. */}
                            {qsResolvedAge < 18 && !qsInvalid && (() => {
                                const w = qsWeight === '' ? (qsAutoWeight === null ? null : parseFloat(qsAutoWeight)) : Number(qsWeight);
                                const wf = w ? calculateWetflag(qsResolvedAge, w) : null;
                                if (!wf) return null;
                                return (
                                    <div className="p-3 bg-purple-900/20 border border-purple-500/40 rounded">
                                        <h4 className="text-[10px] font-bold text-purple-300 uppercase tracking-widest mb-1">WETFLAG will be active ({wf.weight} kg)</h4>
                                        <div className="text-[11px] text-slate-300">Shock energy {wf.energy} J · Tube {wf.tube} · Fluids {wf.fluids} ml · Adrenaline {wf.adrenaline} mcg · Glucose {wf.glucose} ml</div>
                                    </div>
                                );
                            })()}

                            <label className="flex items-start gap-3 bg-slate-800 border border-slate-700 rounded-lg p-3 cursor-pointer">
                                <input type="checkbox" data-testid="qs-monitored" checked={qsMonitored} onChange={e => setQsMonitored(e.target.checked)} className="mt-1 w-5 h-5 accent-sky-500" />
                                <span><span className="block text-sm font-bold text-white">The patient is already on the monitor</span>
                                    <span className="block text-xs text-slate-400">ECG, SpO2, NIBP and temperature attached from the start, so the team's screen shows the obs. Untick it when putting the monitoring on is part of the team's task.</span></span>
                            </label>
                            <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-700/60 rounded p-2" data-testid="qs-shock-note"><b>Shock outcome: no change until you choose.</b> A shock does not change the rhythm by itself. After each shock the controller offers one tap: <b>No change</b>, <b>ROSC</b> or another rhythm. The realistic model (chance) can be switched on under <b>Shock outcome</b> in the controller's Full view.</p>
                            <Button onClick={launchQuickSim} disabled={qsInvalid} className={`w-full py-4 text-lg shadow-lg shadow-sky-900/20 ${qsInvalid ? 'opacity-40 cursor-not-allowed' : ''}`}>Start Quick Sim</Button>
                            <p className="text-xs text-slate-400 text-center -mt-2" data-testid="qs-start-hint">This opens the controller. The patient appears on the team's screens and the clock runs when you press <b>START</b> there, so you can connect the screens first.</p>
                            {qsInvalid && <p className="text-xs text-red-400 text-center">Fix the highlighted fields to start.</p>}
                        </div>
                    )}
                    {mode === 'defib' && (window.DefibSimSetup
                        ? <window.DefibSimSetup onStart={(opts) => onDefibSim ? onDefibSim(opts) : alert('Defib Sim is unavailable in this build.')} />
                        : <div className="text-sm text-slate-400">Defib Sim is unavailable in this build.</div>)}
                    {mode === 'vent' && (window.VentSimSetup && window.VentSim
                        ? <window.VentSimSetup devices={['t1', 'oxylog']} onStart={(opts) => onVentSim ? onVentSim(opts) : alert('Ventilator Sim is unavailable in this build.')} />
                        : <div className="text-sm text-slate-400">Ventilator Sim is unavailable in this build.</div>)}
                    {mode === 'icu' && (window.VentSimSetup && window.VentSim
                        ? <window.VentSimSetup key="icu" devices={['a350', 'flow', 'aisys', 'primus', 'prima', 'c6']} onStart={(opts) => onVentSim ? onVentSim(opts) : alert('The anaesthetic machine and ICU ventilator are unavailable in this build.')} />
                        : <div className="text-sm text-slate-400">The anaesthetic machine and ICU ventilator are unavailable in this build.</div>)}
                    {mode === 'random' && (
                        <div className="space-y-4 animate-fadeIn">
                            <div className="grid grid-cols-2 gap-4">
                                <div><label className="text-xs font-bold text-slate-400">Category</label><select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)} className="w-full bg-slate-700 rounded p-2 text-sm text-white border border-slate-600"><option value="Any">Any</option><option value="Medical">Medical</option><option value="Trauma">Trauma</option><option value="Obstetrics & Gynae">Obs & Gynae</option><option value="Cardiac Arrest">Cardiac Arrest</option><option value="Toxicology">Toxicology</option><option value="Psychiatric">Psychiatric</option><option value="Ward">Ward patients</option></select></div>
                                <div><label className="text-xs font-bold text-slate-400">Age</label><select aria-label="Age" value={age} onChange={e=>setAge(e.target.value)} className="w-full bg-slate-700 rounded p-2 text-sm text-white border border-slate-600"><option value="Any">Any</option><option value="Adult">Adult</option><option value="Paediatric">Paediatric</option><option value="Elderly">Elderly</option></select></div>
                                <div><label className="text-xs font-bold text-slate-400">Acuity</label><select aria-label="Acuity" value={acuity} onChange={e=>setAcuity(e.target.value)} className="w-full bg-slate-700 rounded p-2 text-sm text-white border border-slate-600"><option value="Any">Any</option><option value="Majors">Majors</option><option value="Resus">Resus</option></select></div>
                                <div><label className="text-xs font-bold text-slate-400">Human Factors</label><select aria-label="Human Factors" value={hf} onChange={e=>setHf(e.target.value)} className="w-full bg-slate-700 rounded p-2 text-sm text-white border border-slate-600">{HUMAN_FACTOR_CHALLENGES.map(h=><option key={h.id} value={h.id}>{h.type}</option>)}</select></div>
                            </div>
                            <Button onClick={() => handleGenerate(null)} className="w-full py-4 text-lg shadow-lg shadow-sky-900/20">Generate Scenario</Button>
                        </div>
                    )}
                    {mode === 'premade' && (
                        <div className="animate-fadeIn min-h-[300px]">
                            {window.RunAids && <window.RunAids.SessionPlanPanel />}
                            {!premadeCategory ? (<>
                                <div className="mb-3 relative">
                                    <Lucide icon="search" className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input type="search" value={librarySearch} onChange={e => setLibrarySearch(e.target.value)} aria-label="Search the scenario library" placeholder="Search all scenarios, e.g. sepsis, overdose, asthma" data-testid="library-search" className="w-full bg-slate-900 border border-slate-600 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500" />
                                </div>
                                {searchTerms.length > 0 ? (
                                    <div className="grid grid-cols-1 gap-2 max-h-[70vh] overflow-y-auto pr-2" data-testid="library-search-results">
                                        {searchResults.map(libraryRow)}
                                        {searchResults.length === 0 && (<div className="text-center text-slate-400 py-8">No scenarios match “{librarySearch.trim()}”.</div>)}
                                    </div>
                                ) : (
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                    {premadeCategories.map(cat => (
                                        <button key={cat.id} onClick={() => setPremadeCategory(cat)} className={`flex flex-col items-center justify-center p-4 border rounded-lg transition-all active:scale-95 group ${cat.restricted ? 'bg-amber-950/30 hover:bg-amber-900/30 border-amber-700/60' : 'bg-slate-700 hover:bg-slate-600 border-slate-600'}`}>
                                            <Lucide icon={cat.restricted && !restrictedUnlocked ? 'lock' : cat.icon} className={`w-8 h-8 mb-2 ${cat.restricted ? 'text-amber-400' : 'text-sky-400 group-hover:text-white'}`} />
                                            <span className="text-sm font-bold text-slate-200 group-hover:text-white text-center leading-tight">{cat.label}</span>
                                            {cat.restricted && <span className="text-[9px] uppercase tracking-wider font-bold text-amber-500/80 mt-1">{restrictedUnlocked ? 'unlocked' : 'locked'}</span>}
                                        </button>
                                    ))}
                                </div>
                                )}
                            </>) : premadeCategory.restricted ? (
                                // Called, not mounted: a component defined inside SetupScreen is a new type on every
                                // render, so the panel (and its sign-in box) was rebuilt, losing what was typed.
                                RestrictedSection()
                            ) : (
                                <div className="space-y-3">
                                    <div className="flex items-center gap-2 mb-4"><Button variant="secondary" onClick={() => setPremadeCategory(null)} className="h-8 px-2 text-xs"><Lucide icon="arrow-left" /> Back</Button><h3 className="text-lg font-bold text-sky-400">{premadeCategory.label} Scenarios</h3></div>
                                    {/* grid-cols-1 (minmax(0, 1fr)) and flex-wrap: on a phone the Edit / Load buttons
                                        drop below the title instead of running off the right-hand edge. */}
                                    {inCategory.length > 6 && (
                                        <div className="relative">
                                            <Lucide icon="search" className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                            <input type="search" value={catSearch} onChange={e => setCatSearch(e.target.value)} aria-label={`Search ${premadeCategory.label} scenarios`} placeholder={`Search ${inCategory.length} ${premadeCategory.label.toLowerCase()} scenarios`} data-testid="library-category-search" className="w-full bg-slate-900 border border-slate-600 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500" />
                                        </div>
                                    )}
                                    <div className="grid grid-cols-1 gap-2 max-h-[70vh] overflow-y-auto pr-2" data-testid="library-list">
                                        {catResults.map(libraryRow)}
                                        {inCategory.length === 0 && (<div className="text-center text-slate-400 py-8">No scenarios found in this category.</div>)}
                                        {inCategory.length > 0 && catResults.length === 0 && (<div className="text-center text-slate-400 py-8">No {premadeCategory.label.toLowerCase()} scenarios match “{catSearch.trim()}”.</div>)}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                    {mode === 'custom' && (
                        <div className="space-y-2 animate-fadeIn" data-testid="my-scenarios">
                             {myNotice && <div role="status" className="text-xs bg-emerald-950/50 border border-emerald-700 rounded p-2 text-emerald-200">{myNotice}</div>}
                             {!accountsOn ? (
                                 <p className="text-xs text-slate-400 bg-slate-900 border border-slate-700 rounded p-3">Accounts are not available right now, so scenarios cannot be saved. You can still write one in <b>Builder</b> and run it without saving.</p>
                             ) : !uid ? (
                                 <div className="bg-slate-900 border border-sky-800/60 rounded p-3 text-sm text-slate-300 space-y-2">
                                     <p>{auth.phase === 'checking' ? 'Checking your account…' : 'Sign in to save your own scenarios to your account and use them on any device.'}</p>
                                     {auth.phase !== 'checking' && (
                                         <Button onClick={() => setMyAuthOpen(true)} variant="outline" className="h-8 px-3 text-xs text-sky-300 border-sky-500/60">
                                             <Lucide icon="log-in" className="w-3 h-3 mr-1"/> Sign in or create an account
                                         </Button>
                                     )}
                                     <p className="text-xs text-slate-400">Without an account you can still write a scenario in <b>Builder</b> and run it, but it is not kept.</p>
                                 </div>
                             ) : (
                                 <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-700">
                                     <span className="text-xs text-slate-400 mr-auto">Saved to <span className="text-slate-200 font-bold">{auth.user.email || 'your account'}</span></span>
                                     <Button onClick={exportCustomScenarios} variant="secondary" className="h-8 text-xs flex items-center gap-1"><Lucide icon="download" className="w-3 h-3"/> Export JSON</Button>
                                     <label className="cursor-pointer flex items-center">
                                         <span className="inline-flex items-center gap-1 px-3 h-8 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded text-xs text-slate-200 font-bold"><Lucide icon="upload" className="w-3 h-3"/> Import JSON</span>
                                         <input type="file" accept=".json" onChange={importCustomScenariosFile} className="hidden" aria-label="Import scenarios from a JSON file" disabled={!canSave}/>
                                     </label>
                                 </div>
                             )}

                             {uid && myStatus === 'loading' && <p className="text-slate-400 text-sm text-center py-4">Loading your scenarios…</p>}
                             {uid && (myStatus === 'denied' || myStatus === 'unavailable') && (
                                 <p className="text-xs text-red-300 bg-red-950/40 border border-red-700 rounded p-3">Your saved scenarios could not be loaded{myStatus === 'denied' ? ' (the database refused access)' : ''}. Check the connection and reload. Scenarios cannot be saved until this works.</p>
                             )}
                             {canSave && customScenarios.length === 0 && <p className="text-slate-400 text-sm italic text-center py-4">No saved scenarios yet. Use <b>Builder</b> (top right) to make one, or import a file.</p>}
                             {canSave && customScenarios.map(s => (
                                 <div key={s.id} className="flex flex-wrap gap-2 justify-between items-center bg-slate-700/50 p-3 rounded border border-slate-600">
                                     <div className="flex-1 min-w-[12rem]"><div className="font-bold text-white flex flex-wrap items-center gap-2">{s.title} <DiffBadge d={s.difficulty}/></div><div className="text-xs text-slate-400">{getScenarioPreviewText(s)}</div></div>
                                     <div className="flex gap-2 flex-none ml-auto">
                                        <Button onClick={() => loadIntoBuilder(s, true)} variant="secondary" className="h-8 text-xs">Edit</Button>
                                        <Button onClick={() => handleGenerate(s, true)} variant="success" className="h-8 text-xs">Load</Button>
                                        <Button onClick={() => {
                                            if (!window.confirm(`Delete "${s.title}" from your account? This cannot be undone.`)) return;
                                            US.remove(uid, s.id).catch(e => alert('Could not delete it: ' + ((e && e.message) || 'the database refused it') + '.'));
                                        }} variant="danger" className="h-8 text-xs" ariaLabel={`Delete ${s.title}`}>Delete</Button>
                                     </div>
                                 </div>
                             ))}

                             {canSave && window.TeamLib && (
                                 <window.TeamLib.TeamLibrary uid={uid} myScenarios={customScenarios} onLoad={(s) => handleGenerate(s)} onCopy={(s) => US.save(uid, s)} />
                             )}

                             {legacyScenarios.length > 0 && (
                                 <div className="mt-3 bg-amber-950/30 border border-amber-700/60 rounded p-3 space-y-2" data-testid="device-scenarios">
                                     <p className="text-sm text-amber-200 font-bold">{legacyScenarios.length} scenario(s) saved on this device only</p>
                                     <p className="text-xs text-slate-300">
                                         {canSave
                                             ? 'These were saved in this browser before scenarios were kept in accounts. Add them to your account to keep them and use them on other devices.'
                                             : 'These were saved in this browser before scenarios were kept in accounts. Sign in to add them to your account; until then you can still run them here.'}
                                     </p>
                                     {legacyConflicts.length > 0 && (
                                         <p className="text-xs text-amber-200" data-testid="device-conflicts">Your account has a different version of: {legacyConflicts.map(s => `"${s.title}"`).join(', ')}. Add this device's version as a copy to keep both.</p>
                                     )}
                                     {canSave ? (
                                         <div className="flex flex-wrap gap-2">
                                             {legacyScenarios.length > legacyConflicts.length && <Button onClick={addLegacyToAccount} variant="primary" className="h-8 text-xs">Add to my account</Button>}
                                             {legacyConflicts.length > 0 && <Button onClick={addLegacyAsCopies} variant="primary" className="h-8 text-xs">Add as copies</Button>}
                                             <Button onClick={discardLegacy} variant="outline" className="h-8 text-xs">Remove from this device</Button>
                                         </div>
                                     ) : (
                                         <div className="space-y-1">
                                             {legacyScenarios.map(s => (
                                                 <div key={s.id} className="flex justify-between items-center gap-2 bg-slate-800/60 p-2 rounded border border-slate-700">
                                                     <div className="text-sm text-white font-bold">{s.title}</div>
                                                     <Button onClick={() => handleGenerate(s)} variant="success" className="h-8 text-xs">Load</Button>
                                                 </div>
                                             ))}
                                             <Button onClick={exportCustomScenarios} variant="secondary" className="h-8 text-xs flex items-center gap-1 mt-1"><Lucide icon="download" className="w-3 h-3"/> Export them as a file</Button>
                                         </div>
                                     )}
                                 </div>
                             )}
                        </div>
                    )}
                    {mode === 'builder' && (
                        <div className="space-y-4 animate-fadeIn">
                            {buildId && customScenarios.some(c => c.id === buildId) && (
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950/40 border border-sky-800 rounded p-2 text-xs text-sky-200" data-testid="builder-editing">
                                    <span>Editing your saved scenario. Saving updates it.</span>
                                    <Button variant="secondary" onClick={newBuilder} className="h-8 px-3 text-xs">New scenario</Button>
                                </div>
                            )}
                            <input type="text" placeholder="Scenario Title" value={buildTitle} onChange={e=>setBuildTitle(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white placeholder-slate-400 font-bold"/>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                <div><label className="text-[10px] text-slate-400 uppercase">Patient Name</label><input aria-label="Patient Name" type="text" placeholder="Auto-generate if blank" value={buildName} onChange={e=>setBuildName(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white placeholder-slate-400"/></div>
                                <div><label className="text-[10px] text-slate-400 uppercase">Age</label><input aria-label="Age" type="number" min={BUILDER_LIMITS.age.min} max={BUILDER_LIMITS.age.max} placeholder="Age" value={buildAge} onChange={e=>setBuildAge(e.target.value)} className={fieldClass(builderErrors.age)}/><FieldError msg={builderErrors.age}/></div>
                                <div><label className="text-[10px] text-slate-400 uppercase">Sex</label><select aria-label="Sex" value={buildSex} onChange={e=>setBuildSex(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white"><option>Male</option><option>Female</option></select></div>
                                <div><label className="text-[10px] text-slate-400 uppercase">Category</label><select aria-label="Category" value={buildCat} onChange={e=>setBuildCat(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white"><option>Medical</option><option>Trauma</option><option>Cardiac Arrest</option><option>Toxicology</option><option>Obstetrics &amp; Gynae</option><option>Psychiatric</option><option>Ward</option><option>Paediatric</option></select></div>
                            </div>
                            <div>
                                <textarea placeholder="Description" value={buildDesc} onChange={e=>{ setDescDirty(true); setBuildDesc(e.target.value); }} className={`w-full bg-slate-900 border rounded p-2 text-white h-20 placeholder-slate-400 ${descStale ? 'border-amber-500' : 'border-slate-600'}`}/>
                                {descStale ? (
                                    <div className="flex items-center justify-between gap-2 text-[11px] text-amber-400 mt-1">
                                        <span>This brief may be out of date — it does not mention age {buildAge}.</span>
                                        <button type="button" onClick={() => { setDescDirty(false); setBuildDesc(autoDesc(buildAge, buildSex, buildTitle)); }} className="underline font-bold whitespace-nowrap">Regenerate</button>
                                    </div>
                                ) : (
                                    !descDirty && <div className="text-[10px] text-slate-400 mt-1">Auto-generated from age, sex and title. Editing it stops auto-updates.</div>
                                )}
                            </div>
                            <input type="text" placeholder="PMH (comma separated)" value={buildPMH} onChange={e=>setBuildPMH(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm placeholder-slate-400"/>
                            <input type="text" placeholder="Drug History (comma separated)" value={buildDhx} onChange={e=>setBuildDhx(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm placeholder-slate-400"/>
                            <input type="text" placeholder="Allergies (comma separated)" value={buildAllergies} onChange={e=>setBuildAllergies(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm placeholder-slate-400"/>
                            <div className="grid grid-cols-2 gap-2">
                                <div><label className="text-[10px] text-slate-400 uppercase">Difficulty</label><select aria-label="Difficulty" value={buildDifficulty} onChange={e=>setBuildDifficulty(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white"><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></div>
                                <div><label className="text-[10px] text-slate-400 uppercase">Learning Objectives (comma separated)</label><input aria-label="Learning Objectives (comma separated)" type="text" placeholder="e.g. Give adrenaline, Secure airway" value={buildLearningObj} onChange={e=>setBuildLearningObj(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm placeholder-slate-400"/></div>
                            </div>
                            <input type="text" placeholder="Custom Scenario Actions (comma separated, e.g. Call Cardiology, Request MRI)" value={buildCustomActions} onChange={e=>setBuildCustomActions(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm placeholder-slate-400"/>
                            <div className="grid grid-cols-2 gap-2">
                                <input type="url" placeholder="Chest X-ray Image URL (optional)" value={buildCxrUrl} onChange={e=>setBuildCxrUrl(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm placeholder-slate-400"/>
                                <input type="url" placeholder="CT Scan Image URL (optional)" value={buildCtUrl} onChange={e=>setBuildCtUrl(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm placeholder-slate-400"/>
                            </div>
                            
                            {window.InvResults && window.INVESTIGATIONS && (() => {
                                const I = window.INVESTIGATIONS, IR = window.InvResults;
                                const rowFor = (type) => {
                                    const spec = buildInvResults[type];
                                    if (!spec) return { type, text: 'Default for this scenario.', image: null, changed: false };
                                    return Object.assign({ type }, I.currentResult(I.setResult({ ecg: { type: buildVitals.rhythm || 'Sinus Rhythm' } }, type, spec), type, buildVitals.rhythm || 'Sinus Rhythm'));
                                };
                                const setSpec = (type, spec) => {
                                    setBuildInvResults(prev => { const next = Object.assign({}, prev); if (spec) next[type] = spec; else delete next[type]; return next; });
                                    setBuildInvEditing(null);
                                };
                                const rows = I.RESULT_TYPES.map(rowFor);
                                const editing = buildInvEditing ? rows.filter(r => r.type === buildInvEditing)[0] : null;
                                return (
                                    <div data-testid="builder-inv-results">
                                        <h4 className="text-xs font-bold text-slate-400 uppercase mt-2 mb-1">Investigation results</h4>
                                        <IR.ResultsPanel rows={rows} onEdit={setBuildInvEditing} onReset={(t) => setSpec(t, null)} resetTitle="Back to the default"
                                                         intro="What each investigation button on the patient monitor gives. You can still change them on the controller during the run." />
                                        {editing && (
                                            <IR.ResultEditor type={editing.type} current={editing} resetLabel="Default result"
                                                             currentVbg={buildInvResults.VBG && buildInvResults.VBG.vbg ? buildInvResults.VBG.vbg : null}
                                                             onPick={(spec) => setSpec(editing.type, spec)} onReset={() => setSpec(editing.type, null)} onClose={() => setBuildInvEditing(null)} />
                                        )}
                                    </div>
                                );
                            })()}

                            <h4 className="text-xs font-bold text-slate-400 uppercase mt-2">Initial Observations</h4>
                            <div className="grid grid-cols-3 gap-2">
                                {[['hr','Heart Rate'],['bpSys','Sys BP'],['rr','Resp Rate'],['spO2','SpO2 %'],['gcs','GCS'],['temp','Temp °C']].map(([key, label]) => (
                                    <div key={key}>
                                        <label className="text-[10px] text-slate-400 uppercase">{label}</label>
                                        <input aria-label={label} type="number" min={BUILDER_LIMITS[key].min} max={BUILDER_LIMITS[key].max} value={buildVitals[key]} onChange={e=>setBuildVitals({...buildVitals, [key]: e.target.value})} className={fieldClass(builderErrors[key])}/>
                                        <FieldError msg={builderErrors[key]}/>
                                    </div>
                                ))}
                            </div>
                            <div>
                                <label className="text-[10px] text-slate-400 uppercase">Initial Rhythm</label>
                                <select aria-label="Initial Rhythm" onChange={(e) => setBuildVitals({...buildVitals, rhythm: e.target.value})} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white" value={buildVitals.rhythm || "Sinus Rhythm"}>{(window.RHYTHMS ? window.RHYTHMS.SELECTABLE : ['Sinus Rhythm']).map(r => <option key={r} value={r}>{window.RHYTHMS ? window.RHYTHMS.labelFor(r) : r}</option>)}</select>
                            </div>
                            <div>
                                <label className="text-[10px] text-slate-400 uppercase">Human Factors</label>
                                <select aria-label="Human Factors" value={hf} onChange={e=>setHf(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white">{HUMAN_FACTOR_CHALLENGES.map(h=><option key={h.id} value={h.id}>{h.type}</option>)}</select>
                            </div>
                            {canSave ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <Button onClick={() => saveCustomScenario(false)} variant="secondary" disabled={builderInvalid || saving} className="w-full text-lg h-12">{saving ? 'Saving…' : 'Save'}</Button>
                                    <Button onClick={() => saveCustomScenario(true)} variant="primary" disabled={builderInvalid || saving} className="w-full text-lg h-12">Save and run</Button>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <Button onClick={() => saveCustomScenario(true)} variant="primary" disabled={builderInvalid} className="w-full text-lg h-12">Run without saving</Button>
                                    <p className="text-xs text-slate-400 text-center" data-testid="builder-save-note">
                                        {!accountsOn ? 'Saving needs an account, and accounts are not available right now.'
                                            : uid ? 'Your saved scenarios have not loaded, so this cannot be saved yet.'
                                            : <>Saving needs an account. <button type="button" onClick={() => setMyAuthOpen(true)} className="underline font-bold text-sky-300">Sign in</button> to save this scenario; what you have typed stays here.</>}
                                    </p>
                                </div>
                            )}
                            {builderInvalid && <p className="text-xs text-red-400 text-center">Fix the highlighted fields above to run this scenario.</p>}
                            {myNotice && /^Not connected|not saved yet\.$/.test(myNotice) && <div role="status" className="text-xs bg-amber-950/50 border border-amber-700 rounded p-2 text-amber-200" data-testid="builder-offline-note">{myNotice}</div>}
                        </div>
                    )}
                    {wetflagOption}
                    {AuthModalComponent && myAuthOpen && !uid && (
                        <AuthModalComponent auth={auth} onClose={() => { if (auth.clearFeedback) auth.clearFeedback(); setMyAuthOpen(false); }} context="Sign in to save your scenarios to your account." />
                    )}
                </div>
                )}

                <SessionSetupCard sessionID={sessionID} onJoinClick={onJoinClick} onNewSessionCode={onNewSessionCode} />
            </div>
        );
    };

    // THE FIRST QUESTION: is this device running the sim, or is it a screen the candidates see?
    // Everything else (what to run, how many screens) comes after, and only for the controller.
    const WelcomeScreen = ({ onController, onPatientScreen }) => {
        const { Lucide } = window;
        const card = (onClick, testId, icon, title, text) => (
            <button type="button" onClick={onClick} data-testid={testId} aria-label={title}
                    className="text-left rounded-xl border-2 border-slate-600 bg-slate-800 hover:border-sky-400 hover:bg-slate-700/60 p-6 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 flex flex-col items-start justify-start gap-2">
                <div className="flex items-center gap-2 text-sky-300">{icon}</div>
                <div className="text-xl font-bold text-white">{title}</div>
                <div className="text-sm text-slate-300 leading-snug">{text}</div>
            </button>
        );
        return (
            <div className="flex flex-col items-center h-full p-4 overflow-y-auto">
                <div className="w-full max-w-3xl my-auto space-y-6" data-testid="welcome">
                    <div className="text-center">
                        <h2 className="text-2xl sm:text-3xl font-bold text-white">What is this device for?</h2>
                        <p className="text-sm text-slate-400 mt-1">Each device in the room is one or the other. Open the sim on each device and choose.</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {card(onController, 'welcome-controller', <Lucide icon="sliders" className="w-8 h-8"/>, 'Controller',
                            'I am running the sim from here: choosing the patient, changing the obs and following what the team does.')}
                        {card(onPatientScreen, 'welcome-screen', <><Lucide icon="monitor" className="w-8 h-8"/><Lucide icon="zap" className="w-6 h-6"/><Lucide icon="wind" className="w-6 h-6"/></>, 'Patient screen',
                            'This is what the candidates see. Type the code shown on the controller; the controller then chooses whether this screen is the monitor, the defib or the ventilator.')}
                    </div>
                    <p className="text-xs text-slate-400 text-center" data-testid="training-only">For simulation training only. Not a medical device and not for real patient care: please don't enter real patient details.</p>
                </div>
            </div>
        );
    };

    // A patient screen joining a session: just the code. The controller numbers the screen and
    // chooses what it shows.
    const JoinScreen = ({ onJoin, onBack }) => {
        const { Button } = window;
        const [code, setCode] = useState("");
        const ok = window.isCurrentSessionCode(code);
        return (
            <div className="flex flex-col items-center h-full bg-slate-900 text-white p-4 overflow-y-auto">
                <div className="w-full max-w-xl space-y-5 text-center my-auto">
                    <div className="flex justify-center"><img src="images/emevidence-logo.png" alt="Logo" className="h-20 object-contain" /></div>
                    <h1 className="text-3xl font-bold text-sky-400">Patient screen</h1>
                    <div>
                        <label htmlFor="join-code" className="block text-slate-300 mb-2">Type the session code shown on the controller</label>
                        <input id="join-code" type="text" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} onKeyDown={e => { if (e.key === 'Enter' && ok) onJoin(code); }} placeholder="e.g. K7PQ3M" autoCapitalize="characters" autoComplete="off" className="w-full bg-slate-800 border-2 border-slate-600 rounded-lg p-4 text-center text-3xl font-mono tracking-widest uppercase text-white outline-none" maxLength={6}/>
                    </div>
                    {code.length > 0 && !ok && <p className="text-xs text-amber-300">The code is the six characters shown on the controller. It never uses O, 0, I, 1 or L.</p>}
                    <Button onClick={() => onJoin(code)} disabled={!ok} className="w-full py-4 text-xl">Connect</Button>
                    <p className="text-sm text-slate-400">This screen will show a big number. On the controller, under <b>Screens</b>, you then choose what each numbered screen shows: the monitor, the defib, the ventilator, or a mix. You can change it at any time.</p>
                    <p className="text-xs text-slate-400">Quicker: scan the QR code under <b>Connect patient screens</b> (or <b>Screens</b> during a scenario) on the controller.</p>
                    {onBack && <button type="button" onClick={onBack} className="text-sm text-slate-400 underline hover:text-white">Back</button>}
                </div>
            </div>
        );
    };

    const BriefingScreen = ({ scenario: rawScenario, onStart, onBack, sim = null }) => {
        const { Button, Lucide, HumanFactorBadge } = window;
        const scenario = rawScenario || {};
        const brief = scenario.instructorBrief || {};
        // Most scenarios start with nothing attached (the team puts the monitoring on). Tick this when the
        // patient is already on a monitor: a ward or resus patient, a transfer, a handover.
        const [monitored, setMonitored] = useState(false);
        const [showMarkSheet, setShowMarkSheet] = useState(false);
        const MS = window.MarkScheme;
        const markScheme = MS ? MS.get(scenario) : null;
        return (
            <div className="max-w-5xl mx-auto space-y-6 animate-fadeIn p-4 overflow-y-auto h-full">
                <div className="bg-slate-800 border-l-4 border-sky-500 shadow-lg rounded-lg overflow-hidden">
                    <div className="p-6 max-sm:p-4 bg-slate-800 border-b border-slate-700 flex flex-wrap justify-between items-center gap-3">
                        <div className="min-w-0">
                            <h2 className="text-3xl max-sm:text-2xl font-bold text-white mb-2">{scenario.title}</h2>
                            <div className="flex gap-2 mt-2"><span className="bg-slate-700 text-sky-300 text-xs px-2 py-1 rounded border border-slate-600">{scenario.category}</span><span className="bg-slate-700 text-emerald-300 text-xs px-2 py-1 rounded border border-slate-600">{scenario.ageRange}</span><span className="bg-slate-700 text-amber-300 text-xs px-2 py-1 rounded border border-slate-600">{scenario.acuity}</span><HumanFactorBadge hf={scenario.hf} /></div>
                            {scenario.hf && scenario.hf.id !== 'hf0' && <p className="text-xs text-fuchsia-300/80 mt-2 max-w-md">{scenario.hf.description}</p>}
                        </div>
                        {/* The starting obs, so the facilitator sees them before the controller opens. */}
                        <div className="text-right max-sm:text-left flex-none" data-testid="brief-start-obs">
                            <div className="text-[10px] text-slate-400 uppercase font-bold">Starting obs</div>
                            {scenario.vitals ? (
                                <div className="grid grid-cols-[auto_auto_auto] justify-end max-sm:justify-start gap-x-3 gap-y-0.5 font-mono text-sm text-white mt-1 whitespace-nowrap">
                                    <span><span className="text-slate-400 text-[10px]">HR </span>{scenario.vitals.hr}</span>
                                    <span><span className="text-slate-400 text-[10px]">BP </span>{scenario.vitals.bpSys}/{scenario.vitals.bpDia}</span>
                                    <span><span className="text-slate-400 text-[10px]">SpO2 </span>{scenario.vitals.spO2}</span>
                                    <span><span className="text-slate-400 text-[10px]">RR </span>{scenario.vitals.rr}</span>
                                    <span><span className="text-slate-400 text-[10px]">T </span>{Number.isFinite(scenario.vitals.temp) ? scenario.vitals.temp.toFixed(1) : '-'}</span>
                                    <span><span className="text-slate-400 text-[10px]">GCS </span>{scenario.vitals.gcs}</span>
                                </div>
                            ) : <div className="text-4xl font-mono font-bold text-white">-</div>}
                        </div>
                    </div>
                    {scenario.ageRange === 'Paediatric' && scenario.wetflag && (
                        <div className="mx-6 mt-4 p-4 bg-purple-900/20 border border-purple-500/50 rounded-lg">
                            <h3 className="text-sm font-bold text-purple-400 uppercase mb-2">WETFLAG Calculation (Est. Weight: {scenario.wetflag.weight}kg)</h3>
                            <div className="grid grid-cols-3 md:grid-cols-6 gap-2 text-center">
                                <div className="bg-slate-900 p-2 rounded"><div className="text-[9px] text-slate-400 uppercase">Energy (4 J/kg)</div><div className="font-bold text-white">{scenario.wetflag.energy} J</div></div>
                                <div className="bg-slate-900 p-2 rounded"><div className="text-[9px] text-slate-400 uppercase">Tube (ID mm)</div><div className="font-bold text-white">{scenario.wetflag.tube}</div>{scenario.wetflag.tubeCuffed && scenario.wetflag.tubeUncuffed && <div className="text-[10px] text-slate-400">uncuffed {scenario.wetflag.tubeUncuffed}</div>}</div>
                                <div className="bg-slate-900 p-2 rounded"><div className="text-[9px] text-slate-400 uppercase">Fluids (10 ml/kg)</div><div className="font-bold text-white">{scenario.wetflag.fluids} ml</div></div>
                                <div className="bg-slate-900 p-2 rounded"><div className="text-[9px] text-slate-400 uppercase">Lorazepam</div><div className="font-bold text-white">{scenario.wetflag.lorazepam} mg</div></div>
                                <div className="bg-slate-900 p-2 rounded"><div className="text-[9px] text-slate-400 uppercase">Adrenaline</div><div className="font-bold text-white">{scenario.wetflag.adrenaline} mcg</div></div>
                                <div className="bg-slate-900 p-2 rounded"><div className="text-[9px] text-slate-400 uppercase">10% Glucose (2 ml/kg)</div><div className="font-bold text-white">{scenario.wetflag.glucose} ml</div></div>
                            </div>
                        </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6">
                        <div className="space-y-6">
                            <div className="bg-slate-900/50 p-4 rounded border border-slate-700">
                                <h3 className="text-sm font-bold text-sky-400 uppercase mb-2 border-b border-slate-700 pb-1">Patient Brief</h3>
                                <p className="text-sm text-slate-400 mb-2"><strong className="text-slate-300 uppercase text-xs">Patient Name:</strong> {scenario.patientName}</p>
                                <p className="text-lg leading-relaxed text-slate-200 mb-4">{scenario.profile}</p>
                                <div className="space-y-2 text-sm">
                                    <div className="flex"><span className="w-24 text-slate-400 font-bold">PMH:</span><span className="text-slate-300">{scenario.pmh ? scenario.pmh.join(", ") : 'Nil'}</span></div>
                                    <div className="flex"><span className="w-24 text-slate-400 font-bold">Rx:</span><span className="text-slate-300">{scenario.dhx ? scenario.dhx.join(", ") : 'Nil'}</span></div>
                                    <div className="flex"><span className="w-24 text-slate-400 font-bold">Allergies:</span><span className="text-red-400 font-bold">{scenario.allergies ? scenario.allergies.join(", ") : 'NKDA'}</span></div>
                                </div>
                            </div>
                            <div className="bg-slate-900/50 p-4 rounded border border-slate-700">
                                <h3 className="text-sm font-bold text-purple-400 uppercase mb-2 border-b border-slate-700 pb-1">Required Equipment</h3>
                                <div className="flex flex-wrap gap-2">{scenario.equipment && scenario.equipment.map((item, i) => (<span key={i} className="text-xs bg-slate-700 text-slate-200 px-2 py-1 rounded border border-slate-600">{item}</span>))}</div>
                            </div>
                        </div>
                        <div className="space-y-4">
                            <div className="p-3 bg-amber-900/20 rounded border border-amber-600/30"><h4 className="text-sm font-bold text-amber-400 uppercase mb-1">Clinical Progression</h4><p className="text-sm text-slate-300 leading-snug">{brief.progression}</p></div>
                            <div className="p-3 bg-emerald-900/20 rounded border border-emerald-600/30"><h4 className="text-sm font-bold text-emerald-400 uppercase mb-1">Key Interventions</h4><ul className="list-disc pl-4 text-sm text-slate-300 space-y-1">{brief.interventions && brief.interventions.map((l, i) => <li key={i}>{l}</li>)}</ul></div>
                            <div className="p-3 bg-slate-900/50 rounded border border-slate-600"><h4 className="text-sm font-bold text-slate-400 uppercase mb-1">Guidelines & Resources</h4><div className="flex flex-col gap-1">{Array.isArray(scenario.learningLinks) && scenario.learningLinks.filter(Boolean).map((link, i) => (window.safeLink(link.url) ? <a key={i} href={window.safeLink(link.url)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-xs text-sky-400 hover:underline"><Lucide icon="external-link" className="w-3 h-3"/> {link.label}</a> : <span key={i} className="text-xs text-slate-300">{link.label}</span>))}</div></div>
                            <div className="p-3 bg-indigo-900/20 rounded border border-indigo-600/30"><h4 className="text-sm font-bold text-indigo-400 uppercase mb-1">Learning Objectives</h4><ul className="list-disc pl-4 text-sm text-slate-300 space-y-1">{(brief.debriefPoints || brief.learningObjectives || []).map((l, i) => <li key={i}>{l}</li>)}</ul></div>
                            {/* What the monitor's investigation buttons give, changeable before the run
                                (and on the controller during it). The scenario is already loaded. */}
                            {sim && sim.state && sim.state.scenario && window.InvResults && window.Section && (
                                <window.Section id="briefingInvResults" tone="card" title="Investigation results" defaultOpen={false}
                                                summary={Object.keys(sim.state.scenario.invChanged || {}).length ? `Changed: ${Object.keys(sim.state.scenario.invChanged).join(', ')}` : "Scenario's own results \u00b7 open to change"}>
                                    <window.InvResults.LiveResults sim={sim} addLogEntry={sim.addLogEntry} canSend={false} />
                                </window.Section>
                            )}
                            {markScheme && (
                                <div className="p-3 bg-fuchsia-900/20 rounded border border-fuchsia-600/40" data-testid="briefing-marksheet">
                                    <h4 className="text-sm font-bold text-fuchsia-300 uppercase mb-1">{markScheme.kind === 'assessment' ? 'Team leader assessment' : 'Facilitator pack'}</h4>
                                    <p className="text-xs text-slate-300 mb-2">The pathway (each role's findings and expected actions), the results to give and the mark sheet. It stays available from the <b>Mark sheet</b> button while the scenario runs.</p>
                                    <Button onClick={() => setShowMarkSheet(true)} variant="outline" className="h-8 px-3 text-xs">Open the mark sheet</Button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                <label className="flex items-start gap-3 bg-slate-800 border border-slate-700 rounded-lg p-3 cursor-pointer">
                    <input type="checkbox" data-testid="start-monitored" checked={monitored} onChange={e => setMonitored(e.target.checked)} className="mt-1 w-5 h-5 accent-sky-500" />
                    <span><span className="block text-sm font-bold text-white">The patient is already on the monitor</span>
                        <span className="block text-xs text-slate-400">ECG, SpO2, NIBP and temperature attached from the start. Leave it unticked when putting the monitoring on is part of the team's task.</span></span>
                </label>
                {/* Kept in view at the bottom: on a laptop the button was below the fold. */}
                {showMarkSheet && MS && <MS.MarkSheetModal scenario={scenario} onClose={() => setShowMarkSheet(false)} />}
                <div className="sticky bottom-0 z-10 -mx-1 px-1 py-2 bg-slate-900/95 backdrop-blur flex flex-col md:flex-row gap-4"><Button onClick={onBack} variant="secondary" className="flex-1">Back to Setup</Button>{window.RunAids && <window.RunAids.RunSheetButton scenario={scenario} className="md:flex-none h-auto min-h-10 px-4 text-sm" />}<Button onClick={() => onStart({ monitored })} className="flex-1 shadow-sky-900/20 shadow-xl h-14 text-xl">Start Scenario</Button></div>
                <p className="text-xs text-slate-400 text-center -mt-1" data-testid="start-hint">This button opens the controller. The patient appears and the clock runs when you press <b>START</b> there, so you can set up before the team comes in.</p>
            </div>
        );
    };

    window.SetupScreen = SetupScreen;
    window.JoinScreen = JoinScreen;
    window.WelcomeScreen = WelcomeScreen;
    window.BriefingScreen = BriefingScreen;
})();
