(() => {
    // Decision 7 (start-up review 2 Jan 2027, draft): the debrief survives a reload. Finish keeps a copy
    // of the run (the last 5-second snapshot with the final log, graph, counts and arrest record laid
    // over it) under its own key for 24 hours; the start screen offers "Reopen the last debrief".
    // To drop it, delete window.LastDebrief, its save() in finish() and the card in setup.js.
    const LAST_DEBRIEF_KEY = 'emsim.lastDebrief';
    // One name and one wording for the shock setting (state.defibSettings.shockResponse), used on the
// controller in both views, in Defib Sim and on the Quick Sim start screen (manual sims review: it had three names).
window.shockOutcomeText = (r) => r === 'never' ? 'no change until you choose'
    : r === 'model' || !r ? 'realistic model (chance)'
    : r === 'auto' ? 'auto (arrest: 3rd adequate shock, cardioversion: 1st)'
    : `converts on adequate shock ${r}`;
window.LastDebrief = {
        save(code, state) {
            try {
                const base = window.SimSnapshot && window.SimSnapshot.load(code);
                if (!base || !base.scenario || !state || !state.scenario) return;
                const arr = (x) => (x instanceof Set ? Array.from(x) : (Array.isArray(x) ? x : []));
                const copy = { ...base,
                    log: (state.log || []).slice(-1500), history: (state.history || []).slice(-2000),
                    time: state.time, sessionTime: state.sessionTime, rhythm: state.rhythm, vitals: state.vitals,
                    interventionCounts: state.interventionCounts || {}, activeInterventions: arr(state.activeInterventions),
                    completedObjectives: arr(state.completedObjectives), arrest: state.arrest, defib: state.defib,
                    assessments: state.assessments || {}, ventSamples: (state.ventSamples || []).slice(-800),
                    runId: state.runId || base.runId || null,
                    sessionCode: code || null, finishedAt: Date.now() };
                localStorage.setItem(LAST_DEBRIEF_KEY, JSON.stringify(copy));
            } catch (e) { console.warn('Could not keep the debrief', e); }
        },
        load(code) {
            try {
                const d = JSON.parse(localStorage.getItem(LAST_DEBRIEF_KEY) || 'null');
                if (!d || !d.scenario || !d.finishedAt) return null;
                if (Date.now() - d.finishedAt > 24 * 3600 * 1000) return null;
                if (window.SimSnapshot && window.SimSnapshot.beforeSignOut(d.finishedAt)) return null;
                return d;
            } catch (e) { return null; }
        },
        clear() { try { localStorage.removeItem(LAST_DEBRIEF_KEY); } catch (e) {} }
    };

    // This container manages the active view between the live simulation and the debrief
    const LiveSimContainer = ({ sim, view, setView, resumeData, onRestart, sessionID }) => {
        const { LiveSimScreen, DebriefScreen } = window;

        // Auto-resume if data provided
        const { useEffect, useState } = React;
        useEffect(() => {
            if (resumeData) {
                // Logic already handled in App level restore
            }
        }, [resumeData]);

        // Back to the menu pauses the run, so it does not carry on unseen; the menu offers a way
        // straight back into it.
        const goBack = () => { if (sim.state.isRunning) sim.pause(); setView('setup'); };
        // Finish ends the run for good, so it is not offered for resuming after a reload.
        // withFeedback: "Feedback" (end + feedback on monitor) puts the feedback board on the patient screens too.
        const [autoFeedback, setAutoFeedback] = useState(false);
        const finish = (withFeedback) => { setAutoFeedback(withFeedback === true); window.LastDebrief.save(sessionID, sim.state); sim.stop(); window.SimSnapshot.clear(sessionID); setView('debrief'); };

        // Finish pressed by mistake: the debrief offers the way back into the same run (paused, so
        // the facilitator presses START when ready). The patient screens come back with it.
        const returnToScenario = () => {
            sim.dispatch({ type: 'UNDO_FINISH' });
            sim.addLogEntry('Back to the scenario after Finish (facilitator)', 'system');
            setView('livesim');
        };

        if (view === 'debrief') {
            return <DebriefScreen sim={sim} onExit={onRestart} onReturn={returnToScenario} autoFeedback={autoFeedback} sessionID={sessionID} />;
        }

        // Defib Sim scenarios get their own controller, on the same engine.
        if (sim.state.scenario && sim.state.scenario.defibSim && window.DefibSimScreen) {
            const DefibSimScreen = window.DefibSimScreen;
            return (
                <DefibSimScreen
                    sim={sim}
                    onFinish={finish}
                    onBack={goBack}
                    sessionID={sessionID}
                />
            );
        }

        return (
            <LiveSimScreen 
                sim={sim} 
                onFinish={finish}
                onBack={goBack}
                sessionID={sessionID}
            />
        );
    };

    window.LiveSimContainer = LiveSimContainer;
})();
