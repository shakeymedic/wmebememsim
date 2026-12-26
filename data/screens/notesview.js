// THE PATIENT'S NOTES ON SCREEN (data/notes.js makes them): the pre-alert, the ambulance record, any
// police, GP or 111 note, the ED triage note and the EPR summary, one tab each. The facilitator also
// gets the scenario's "Sim details" (the fuller story, what the patient says, the examination and the
// timeline: window.PATIENT_NOTES[id].story etc.), a switch for whether the team can open the notes
// on the patient screens, and Print.
(() => {
    const { useState } = React;
    const list = (v) => Array.isArray(v) ? v.filter(x => x !== undefined && x !== null && String(x).trim() !== '') : (v ? [v] : []);

    const Block = ({ b }) => {
        if (b.type === 'h') return <h4 className="mt-3 mb-1 text-xs font-bold uppercase tracking-wider text-slate-500">{b.text}</h4>;
        if (b.type === 'p') return <p className="text-sm leading-relaxed whitespace-pre-line">{b.text}</p>;
        if (b.type === 'note') return <p className="text-xs italic text-slate-500 mt-1">{b.text}</p>;
        if (b.type === 'list') return <ul className="list-disc pl-5 text-sm space-y-0.5">{b.items.map((t, i) => <li key={i}>{t}</li>)}</ul>;
        if (b.type === 'alerts') return (
            <div className="my-2 space-y-1" data-testid="notes-alerts">
                {b.items.map((t, i) => <div key={i} className="text-sm font-bold text-red-800 bg-red-50 border border-red-300 rounded px-2 py-1">{t}</div>)}
            </div>
        );
        if (b.type === 'kv') return (
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-0.5 text-sm my-1">
                {b.rows.map(([k, v], i) => <React.Fragment key={i}><dt className="text-slate-500 font-semibold">{k}</dt><dd className="min-w-0 break-words">{v}</dd></React.Fragment>)}
            </dl>
        );
        if (b.type === 'table') return (
            <div className="overflow-x-auto my-1">
                <table className="text-xs md:text-sm border-collapse min-w-full">
                    <thead><tr>{b.head.map((h, i) => <th key={i} className="text-left font-semibold text-slate-600 border-b border-slate-300 px-1.5 py-1 whitespace-nowrap">{h}</th>)}</tr></thead>
                    <tbody>{b.rows.map((row, i) => <tr key={i} className="odd:bg-slate-50">{row.map((c, j) => <td key={j} className="border-b border-slate-200 px-1.5 py-1 align-top">{c}</td>)}</tr>)}</tbody>
                </table>
            </div>
        );
        return null;
    };

    // The facilitator's fuller story for a built-in scenario, as note blocks.
    const detailsBlocks = (scenario) => {
        const sc = scenario || {};
        const id = sc.id;
        const N = (id && window.PATIENT_NOTES && window.PATIENT_NOTES[id]) || null;
        const f = fillFor(sc);
        if (!N || !(N.story || N.says || N.exam || N.timeline)) return null;
        const blocks = [];
        if (N.story) { blocks.push({ type: 'h', text: 'The story' }); blocks.push({ type: 'p', text: f(N.story) }); }
        if (list(N.says).length) { blocks.push({ type: 'h', text: 'What the patient (or relative) says if asked' }); blocks.push({ type: 'list', items: list(N.says).map(f) }); }
        if (list(N.exam).length) { blocks.push({ type: 'h', text: 'Examination findings to give' }); blocks.push({ type: 'list', items: list(N.exam).map(f) }); }
        if (list(N.timeline).length) { blocks.push({ type: 'h', text: 'How it runs' }); blocks.push({ type: 'list', items: list(N.timeline).map(f) }); }
        return blocks;
    };
    // Words in braces ({he}, {name} ...) filled for this patient, by the same filler the notes use.
    // eslint-disable-next-line no-use-before-define
    const fillFor = (scenario) => (text) => {
        const PN = window.PatientNotes;
        return PN && PN.fillText ? PN.fillText(text, scenario) : text;
    };

    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const blockHtml = (b) => {
        if (b.type === 'h') return `<h3>${esc(b.text)}</h3>`;
        if (b.type === 'p') return `<p>${esc(b.text)}</p>`;
        if (b.type === 'note') return `<p class="note">${esc(b.text)}</p>`;
        if (b.type === 'list') return `<ul>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
        if (b.type === 'alerts') return b.items.map(i => `<div class="alert">${esc(i)}</div>`).join('');
        if (b.type === 'kv') return `<table class="kv">${b.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
        if (b.type === 'table') return `<table class="grid"><tr>${b.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${b.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
        return '';
    };
    // Each document on its own A4 page, marked as simulated.
    const printNotes = (notes, extra) => {
        const docs = notes.docs.concat(extra ? [extra] : []);
        const html = `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><title>Patient notes (simulated): ${esc(notes.patient.name)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;font-size:11pt}
section{padding:14mm 14mm 10mm;page-break-after:always}
section:last-child{page-break-after:auto}
.banner{font-size:9pt;color:#a00;font-weight:bold;letter-spacing:.04em;text-transform:uppercase;border-bottom:2px solid #a00;margin-bottom:6px;padding-bottom:3px}
h2{margin:0 0 6px;font-size:15pt}
h3{font-size:10pt;text-transform:uppercase;color:#444;margin:12px 0 4px;letter-spacing:.04em}
p{margin:4px 0;line-height:1.4}
.note{font-style:italic;color:#555;font-size:9.5pt}
table{border-collapse:collapse;width:100%;margin:4px 0}
.kv th{text-align:left;width:34%;color:#444;font-weight:bold;vertical-align:top;padding:2px 6px 2px 0}
.kv td{padding:2px 0;vertical-align:top}
.grid th,.grid td{border:1px solid #999;padding:3px 5px;font-size:9.5pt;text-align:left;vertical-align:top}
.grid th{background:#eee}
.alert{border:2px solid #c00;color:#900;font-weight:bold;padding:4px 6px;margin:4px 0}
ul{margin:4px 0 4px 18px;padding:0}
</style></head><body>${docs.map(d => `<section><div class="banner">Simulation only: not a real patient record</div><h2>${esc(d.title)}</h2>${d.blocks.map(blockHtml).join('')}</section>`).join('')}</body></html>`;
        const w = window.open('', '_blank');
        if (!w) return false;
        w.document.open(); w.document.write(html); w.document.close();
        setTimeout(() => { try { w.focus(); w.print(); } catch (e) { /* the page is still there to print by hand */ } }, 300);
        return true;
    };

    // notes: from PatientNotes.build. facilitator: show the Sim details tab, the screens switch and Print.
    const NotesViewer = ({ notes, scenario, facilitator = false, shown = true, onToggleShown, onClose, details = null }) => {
        const { Modal, Lucide } = window;
        const detail = facilitator ? (details || detailsBlocks(scenario)) : null;
        const tabs = (notes ? notes.docs : []).concat(detail ? [{ key: 'sim', title: 'Sim details', blocks: detail, facilitatorOnly: true }] : []);
        const [tab, setTab] = useState(tabs[0] ? tabs[0].key : null);
        const doc = tabs.find(d => d.key === tab) || tabs[0];
        if (!notes) return null;
        return (
            <Modal fixed label="Patient notes" onClose={onClose}>
                <div className="bg-slate-800 rounded-lg border border-slate-600 w-[min(100vw-1rem,56rem)] shadow-2xl max-h-[92vh] flex flex-col" data-testid="patient-notes">
                    <div className="flex items-start justify-between gap-2 px-3 pt-3">
                        <div className="min-w-0">
                            <h3 className="text-lg font-bold text-white">Patient notes</h3>
                            <p className="text-xs text-slate-300">{notes.patient.name} · {notes.patient.age} · {notes.arrival}{notes.generated ? ' · made from the scenario description' : ''}</p>
                        </div>
                        <button type="button" aria-label="Close the patient notes" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white"><Lucide icon="x" className="w-5 h-5" /></button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 px-3 py-2" role="tablist" aria-label="Documents">
                        {tabs.map(d => (
                            <button key={d.key} type="button" role="tab" aria-selected={doc && doc.key === d.key} onClick={() => setTab(d.key)} data-testid={`notes-tab-${d.key}`}
                                    className={`min-h-[40px] px-3 rounded border text-sm font-bold ${doc && doc.key === d.key ? (d.facilitatorOnly ? 'bg-amber-600 border-amber-300 text-white' : 'bg-sky-600 border-sky-300 text-white') : (d.facilitatorOnly ? 'bg-slate-900 border-amber-600/60 text-amber-200' : 'bg-slate-900 border-slate-600 text-slate-200 hover:border-sky-400')}`}>
                                {d.title}
                            </button>
                        ))}
                    </div>
                    {doc && (
                        <div className="mx-3 mb-2 overflow-y-auto rounded bg-white text-slate-900 p-3 md:p-4 flex-1 min-h-0" role="tabpanel" data-testid="notes-doc">
                            {doc.facilitatorOnly
                                ? <p className="text-xs font-bold uppercase tracking-wider text-amber-700 mb-1">For the facilitator only: not shown on the patient screens</p>
                                : <p className="text-[10px] font-bold uppercase tracking-wider text-red-700 border-b border-red-200 pb-1 mb-2">Simulation only: not a real patient record</p>}
                            <h4 className="text-base font-bold mb-1">{doc.title}</h4>
                            {doc.blocks.map((b, i) => <Block key={i} b={b} />)}
                        </div>
                    )}
                    {facilitator && (
                        <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
                            {onToggleShown && (
                                <button type="button" onClick={onToggleShown} aria-pressed={shown} data-testid="notes-shown-toggle"
                                        className={`min-h-[44px] px-3 rounded border text-sm font-bold ${shown ? 'bg-emerald-800 border-emerald-400 text-white' : 'bg-slate-900 border-slate-500 text-slate-200'}`}>
                                    {shown ? 'The team can open these on the patient screens' : 'Hidden from the patient screens'}
                                </button>
                            )}
                            <button type="button" onClick={() => printNotes(notes, detail ? { title: 'Sim details (facilitator only)', blocks: detail } : null)} data-testid="notes-print"
                                    className="min-h-[44px] px-3 rounded border border-slate-500 bg-slate-900 text-slate-100 text-sm font-bold hover:border-sky-400">Print</button>
                        </div>
                    )}
                </div>
            </Modal>
        );
    };

    window.NotesView = { NotesViewer, detailsBlocks, printNotes };
})();
