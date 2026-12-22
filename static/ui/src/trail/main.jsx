// The decision trail, drawn as a ledger: every approval decision in the project by day,
// with its reason, a tally of how many have one, and an export.
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke, router, view } from '@forge/bridge';
import { toCsv } from '../../../../src/core/trail.js';
import { day, clock, dayKey } from '../shared/format.js';
import { useLive } from '../shared/live.js';
import '../shared/ui.css';
import './trail.css';

const EMPTY = { decision: '', missingOnly: false, from: '', to: '' };
const KINDS = [['', 'All'], ['approved', 'Approved'], ['declined', 'Declined']];
const MAX_TICKS = 72;

function download(rows) {
  const blob = new Blob(['﻿', toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `decision-trail-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function byDay(rows) {
  const groups = [];
  for (const r of rows) {
    const key = dayKey(r.decidedAt);
    if (groups.at(-1)?.key !== key) groups.push({ key, label: day(r.decidedAt), rows: [] });
    groups.at(-1).rows.push(r);
  }
  return groups;
}

// One tick per decision, oldest first: inked when the reason is recorded, hollow when owed.
function Tally({ all }) {
  const ordered = [...all].sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
  const withReason = ordered.filter((r) => r.reason).length;
  const label = `${withReason} of ${ordered.length} decisions have a reason`;
  if (ordered.length > MAX_TICKS) {
    return <div className="tally-bar" role="img" aria-label={label}><span style={{ width: `${(withReason / ordered.length) * 100}%` }} /></div>;
  }
  return (
    <div className="tally" role="img" aria-label={label}>
      {ordered.map((r) => <i key={r.id} className={r.reason ? '' : 'owed'} />)}
    </div>
  );
}

const SHOWN = [['assignee', 'Who has it'], ['sla', 'SLA'], ['links', 'Linked work'], ['assets', 'Assets']];

function Settings({ initial, portal, cover }) {
  const [s, setS] = useState({ ...initial, portal: { ...portal }, reminderHours: cover?.reminderHours ?? 24 });
  const [state, setState] = useState('');
  async function save(e) {
    e.preventDefault();
    setState('saving');
    const res = await invoke('saveSettings', s);
    setState(res?.error ? res.error.message : 'Saved');
  }
  return (
    <form className="settings" onSubmit={save}>
      <fieldset className="shown">
        <legend className="caption">Requesters see</legend>
        {SHOWN.map(([k, label]) => (
          <label key={k} className="check">
            <input type="checkbox" checked={!!s.portal[k]} onChange={(e) => setS({ ...s, portal: { ...s.portal, [k]: e.target.checked } })} />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span className="caption">Remind after (hours)</span>
        <input className="box narrow" type="number" min="1" max="336" value={s.reminderHours} onChange={(e) => setS({ ...s, reminderHours: e.target.value })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={s.sendBack} onChange={(e) => setS({ ...s, sendBack: e.target.checked })} />
        Send declines without a reason back to approval
      </label>
      <label className="field">
        <span className="caption">Transition</span>
        <input className="box" value={s.sendBackTransition} disabled={!s.sendBack} onChange={(e) => setS({ ...s, sendBackTransition: e.target.value })} />
      </label>
      <button className="ink-btn ghost" disabled={state === 'saving' || (s.sendBack && !s.sendBackTransition.trim())}>Save</button>
      {state && state !== 'saving' && <span className="mono" role="status">{state}</span>}
    </form>
  );
}

// Admins can fill the page and raise four requests waiting on themselves, then take it all away.
function Sample({ sample, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(fn) {
    setBusy(true);
    setError('');
    try {
      const r = await invoke(fn);
      if (r?.error) setError(r.error.message);
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="sample">
      <button type="button" className={`ink-btn${sample.loaded ? ' ghost' : ''}`} disabled={busy} onClick={() => run(sample.loaded ? 'removeSample' : 'loadSample')}>
        {busy ? 'Working…' : sample.loaded ? 'Remove sample' : 'Load sample'}
      </button>
      {sample.loaded && sample.requests.length > 0 && (
        <p className="mono">Waiting on you {sample.requests.map((k) => (
          <a key={k} href={`/browse/${k}`} onClick={(e) => { e.preventDefault(); router.open(`/browse/${k}`); }}>{k}</a>
        ))}</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function Trail() {
  const [filter, setFilter] = useState(EMPTY);
  const [data, setData] = useState(null);
  const [all, setAll] = useState(null);
  const [error, setError] = useState('');

  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useLive(reload);

  useEffect(() => { view.theme.enable().catch(() => {}); }, []);
  useEffect(() => {
    let live = true;
    const filtered = filter === EMPTY;
    Promise.all([invoke('load', { filter }), filtered ? null : invoke('load', { filter: EMPTY })]).then(([d, a]) => {
      if (!live) return;
      if (d?.error) return setError(d.error.message);
      setData(d);
      setAll((a && !a.error ? a : d).rows);
    }, (e) => live && setError(e.message));
    return () => { live = false; };
  }, [filter, tick]);

  if (error) return <main className="trail"><p className="error" role="alert">{error}</p></main>;
  if (!data) {
    return (
      <main className="trail" aria-busy="true">
        <header><h1>Decision trail</h1></header>
        <div className="skeleton" aria-hidden="true"><i /><i /><i /></div>
      </main>
    );
  }

  const set = (patch) => setFilter({ ...filter, ...patch });
  const { counts, rows } = data;
  return (
    <main className="trail">
      <header>
        <h1>Decision trail</h1>
        <button className="ink-btn ghost" onClick={() => download(rows)} disabled={!rows.length}>Export CSV</button>
      </header>

      {data.canAdminister && data.sample && <Sample sample={data.sample} onDone={reload} />}

      <section className="total">
        <p className="figure">
          <b>{counts.withReason}</b><span>/{counts.total}</span>
        </p>
        <div className="total-side">
          <span className="caption">Reasons recorded</span>
          {all && <Tally all={all} />}
          {counts.owed > 0 && (
            <button type="button" className="owed-link" aria-pressed={filter.missingOnly} onClick={() => set({ missingOnly: !filter.missingOnly })}>
              {filter.missingOnly ? 'Show all' : `${counts.owed} owed`}
            </button>
          )}
        </div>
      </section>

      <div className="filters">
        <div className="segments" role="group" aria-label="Decision">
          {KINDS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter.decision === value} onClick={() => set({ decision: value })}>{label}</button>
          ))}
        </div>
        <label className="field">
          <span className="caption">From</span>
          <input className="box" type="date" value={filter.from} onChange={(e) => set({ from: e.target.value })} />
        </label>
        <label className="field">
          <span className="caption">To</span>
          <input className="box" type="date" value={filter.to} onChange={(e) => set({ to: e.target.value })} />
        </label>
      </div>

      <div className="ledger">
        {byDay(rows).map((g) => (
          <section key={g.key} className="day">
            <h2 className="mono">{g.label}</h2>
            <ul>
              {g.rows.map((r) => (
                <li key={r.id} className="entry">
                  {r.issueKey.startsWith('[Sample]') ? <span className="key">Sample</span> : <a className="key" href={`/browse/${r.issueKey}`} onClick={(e) => { e.preventDefault(); router.open(`/browse/${r.issueKey}`); }}>{r.issueKey}</a>}
                  <span className="mark"><span className={`stamp small ${r.decision}`}>{r.decision}</span></span>
                  <p className="why">{r.reason || <span className="tag">Reason owed</span>}</p>
                  <span className="by">{r.approverName}{r.assetLabel ? <> · <span className="mono">{r.assetLabel}</span></> : null}{r.evidence ? <> · <span className="mono">Photo</span></> : null}</span>
                  <time className="mono" dateTime={r.decidedAt}>{clock(r.decidedAt)}</time>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!rows.length && <p className="mono none">No decisions match</p>}
      </div>

      {data.canAdminister && <Settings initial={data.settings} portal={data.portal} cover={data.cover} />}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><Trail /></StrictMode>);
