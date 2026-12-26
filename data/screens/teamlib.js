// =================================================================================================
// SHARED TEAM LIBRARY (December 2026)
//
// A faculty team shares its own scenarios through a team code: ten characters from the session-code
// alphabet, made on one device and typed on the others. Scenarios live at teamLibrary/<code>/<id>.
// Reading and sharing need an account (signed in) as well as the code; only the person who shared a
// scenario can replace or remove it (database.rules.json). The code is kept on this device for the
// account that typed it: signing out puts it aside, so the next person to sign in here does not get it.
// Anyone who is told the code can see the team's scenarios, so treat it like a shared password.
// =================================================================================================
(() => {
    const { useState, useEffect } = React;
    const KEY = 'emsim.teamCode';
    const LEN = 10;
    const alphabet = () => window.SESSION_CODE_ALPHABET || 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const isTeamCode = (c) => new RegExp('^[' + alphabet() + ']{' + LEN + '}$').test(String(c || ''));
    const newTeamCode = () => {
        const A = alphabet();
        const buf = new Uint32Array(LEN);
        window.crypto.getRandomValues(buf);
        return Array.from(buf, n => A[n % A.length]).join('');
    };
    const setCode = (c) => { try { if (c) localStorage.setItem(KEY, c); else localStorage.removeItem(KEY); } catch (e) {} };
    // On sign-out: the code moves to the account's own key, and comes back when that account signs in.
    const parkCode = (uid) => {
        try {
            const c = localStorage.getItem(KEY);
            if (uid && isTeamCode(c)) localStorage.setItem(`${KEY}.${uid}`, c);
            localStorage.removeItem(KEY);
        } catch (e) {}
    };
    const getCode = (uid) => {
        try {
            const parked = uid ? localStorage.getItem(`${KEY}.${uid}`) : null;
            if (parked) { localStorage.removeItem(`${KEY}.${uid}`); if (isTeamCode(parked)) setCode(parked); }
            const c = localStorage.getItem(KEY);
            return isTeamCode(c) ? c : null;
        } catch (e) { return null; }
    };
    const listFrom = (raw) => Object.keys(raw || {}).map(k => raw[k])
        .filter(s => s && typeof s === 'object' && typeof s.id === 'string' && typeof s.title === 'string')
        .sort((a, b) => a.title.localeCompare(b.title));
    // The copy kept in the library: the scenario itself plus who shared it and when.
    const forLibrary = (s, uid) => { const c = JSON.parse(JSON.stringify(s)); c.title = String(c.title).slice(0, 200); c.by = uid; c.sharedAt = Date.now(); return c; };
    const withoutLibraryFields = (s) => { const c = { ...s }; delete c.by; delete c.sharedAt; return c; };

    const TeamLibrary = ({ uid, myScenarios, onLoad, onCopy }) => {
        const { Button, Lucide } = window;
        const [code, setCodeState] = useState(() => getCode(uid));
        const [join, setJoin] = useState('');
        const [list, setList] = useState([]);
        const [status, setStatus] = useState('idle');   // idle | loading | ready | error
        const [pick, setPick] = useState('');
        const [note, setNote] = useState(null);
        useEffect(() => {
            if (!code || !uid || !window.db) { setList([]); setStatus('idle'); return undefined; }
            setStatus('loading');
            const ref = window.db.ref(`teamLibrary/${code}`);
            const h = ref.on('value', snap => { setList(listFrom(snap.val())); setStatus('ready'); }, () => setStatus('error'));
            return () => { try { ref.off('value', h); } catch (e) {} };
        }, [code, uid]);
        const use = (c) => { setCode(c); setCodeState(c); setJoin(''); setNote(null); };
        const say = (t) => { setNote(t); setTimeout(() => setNote(n => (n === t ? null : n)), 4000); };
        const share = () => {
            const s = (myScenarios || []).find(x => x.id === pick);
            if (!s || !code) return;
            const existing = list.find(x => x.id === s.id);
            if (existing && existing.by !== uid) { say('A colleague has already shared a scenario with this id. Copy yours with a new title in Builder first.'); return; }
            let w;
            try { w = window.db.ref(`teamLibrary/${code}/${s.id}`).set(forLibrary(s, uid)); } catch (e) { say('It could not be shared: ' + e.message); return; }
            Promise.resolve(w).then(() => { say(`"${s.title}" is now in the team library.`); setPick(''); if (window.RunAids) window.RunAids.countUsage('team_shared', s.id); },
                (e) => say('It could not be shared: ' + ((e && e.message) || 'the database refused it') + '.'));
        };
        const remove = (s) => {
            if (!window.confirm(`Remove "${s.title}" from the team library? Your own copy in My scenarios stays.`)) return;
            window.db.ref(`teamLibrary/${code}/${s.id}`).remove().catch(e => say('It could not be removed: ' + ((e && e.message) || 'the database refused it') + '.'));
        };
        const copy = (s) => {
            if ((myScenarios || []).some(x => x.id === s.id) && !window.confirm(`You already have a scenario with this id in My scenarios. Replace it with the team's "${s.title}"?`)) return;
            Promise.resolve(onCopy(withoutLibraryFields(s))).then(() => say(`"${s.title}" copied to My scenarios.`), (e) => say('It could not be copied: ' + ((e && e.message) || 'error') + '.'));
        };
        const copyCode = () => { try { navigator.clipboard.writeText(code).then(() => say('Team code copied.'), () => window.prompt('Team code:', code)); } catch (e) { window.prompt('Team code:', code); } };

        return (
            <div className="mt-3 bg-slate-900 border border-teal-800/70 rounded p-3 space-y-2" data-testid="team-library">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-teal-300 flex items-center gap-1"><Lucide icon="book-open" className="w-4 h-4"/> Team library</h4>
                    {code && <div className="flex items-center gap-2">
                        <span className="font-mono text-teal-100 tracking-widest text-sm" data-testid="team-code">{code}</span>
                        <button type="button" onClick={copyCode} className="min-h-[32px] px-2 text-xs rounded border border-teal-700 text-teal-200">Copy</button>
                        <button type="button" onClick={() => { if (window.confirm('Stop using this team code on this device? The team library itself is not changed.')) use(null); }} data-testid="team-leave" className="min-h-[32px] px-2 text-xs rounded border border-slate-600 text-slate-300">Leave</button>
                    </div>}
                </div>
                {note && <div role="status" className="text-xs bg-teal-950/50 border border-teal-700 rounded p-2 text-teal-100" data-testid="team-note">{note}</div>}
                {!code ? (
                    <div className="space-y-2">
                        <p className="text-xs text-slate-300">Share your scenarios with your faculty team. One person makes a team code; everyone else types it here. Each person needs to be signed in.</p>
                        <div className="flex flex-wrap gap-2 items-center">
                            <Button onClick={() => use(newTeamCode())} variant="secondary" className="h-8 text-xs" data-testid="team-make">Make a team code</Button>
                            <span className="text-xs text-slate-400">or</span>
                            <input value={join} onChange={e => setJoin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LEN))} placeholder="Team code" aria-label="Team code" data-testid="team-join-code" autoCapitalize="characters" autoComplete="off"
                                className="w-36 bg-slate-800 border border-slate-600 rounded px-2 h-8 font-mono tracking-widest text-white" />
                            <Button onClick={() => use(join)} disabled={!isTeamCode(join)} variant="primary" className="h-8 text-xs" data-testid="team-join">Join</Button>
                        </div>
                        {join.length > 0 && !isTeamCode(join) && <p className="text-[11px] text-amber-300">A team code is ten characters and never uses O, 0, I, 1 or L.</p>}
                    </div>
                ) : (
                    <>
                        <p className="text-[11px] text-slate-400">Anyone you give the code to, once signed in, can see and copy these scenarios. Only the person who shared a scenario can change or remove it.</p>
                        {(myScenarios || []).length > 0 && (
                            <div className="flex flex-wrap gap-2 items-center">
                                <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Scenario to share" data-testid="team-pick" className="bg-slate-800 border border-slate-600 rounded h-8 text-sm text-white max-w-full">
                                    <option value="">Share one of my scenarios…</option>
                                    {myScenarios.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                                </select>
                                <Button onClick={share} disabled={!pick} variant="primary" className="h-8 text-xs" data-testid="team-share">Share</Button>
                            </div>
                        )}
                        {status === 'loading' && <p className="text-xs text-slate-400">Loading the team library…</p>}
                        {status === 'error' && <p className="text-xs text-red-300">The team library could not be loaded. Check you are signed in and the connection works.</p>}
                        {status === 'ready' && list.length === 0 && <p className="text-xs text-slate-400 italic">Nothing shared yet.</p>}
                        {list.map(s => (
                            <div key={s.id} className="flex flex-wrap gap-2 justify-between items-center bg-slate-800/60 p-2 rounded border border-slate-700" data-testid="team-row">
                                <div className="flex-1 min-w-[10rem]">
                                    <div className="text-sm font-bold text-white">{s.title}</div>
                                    <div className="text-[11px] text-slate-400">{s.by === uid ? 'Shared by you' : 'Shared by a colleague'}{s.sharedAt ? `, ${new Date(s.sharedAt).toLocaleDateString('en-GB')}` : ''}</div>
                                </div>
                                <div className="flex flex-wrap gap-2 justify-end">
                                    {s.by !== uid && <Button onClick={() => copy(s)} variant="secondary" className="h-8 text-xs">Copy to mine</Button>}
                                    {s.by === uid && <Button onClick={() => remove(s)} variant="danger" className="h-8 text-xs" ariaLabel={`Remove ${s.title} from the team library`}>Remove</Button>}
                                    <Button onClick={() => onLoad(withoutLibraryFields(s))} variant="success" className="h-8 text-xs">Load</Button>
                                </div>
                            </div>
                        ))}
                    </>
                )}
            </div>
        );
    };

    window.TeamLib = { isTeamCode, newTeamCode, getCode, setCode, parkCode, listFrom, forLibrary, withoutLibraryFields, TeamLibrary, LEN };
})();
