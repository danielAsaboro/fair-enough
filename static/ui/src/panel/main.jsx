// The request panel, drawn as paper. The requester gets a receipt of where their request stands
// and reads why it was decided; a pending approver writes (or speaks) the reason, can attach a
// photo or ask the requester first, and stamps the slip; an approver who used Jira's own button
// writes the reason on the slip they left blank; an approver going away names a stand-in.
import { StrictMode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke, view } from '@forge/bridge';
import { checkReason, MAX_REASON } from '../../../../src/core/reason.js';
import { day, clock } from '../shared/format.js';
import { useLive } from '../shared/live.js';
import { useDictation } from '../shared/voice.js';
import { attachPhoto } from '../shared/photo.js';
import '../shared/ui.css';
import './panel.css';

const TOO_SHORT = 'Write the reason first: at least ten characters.';
const Q_TOO_SHORT = 'Write the question first: at least ten characters.';
const A_TOO_SHORT = 'Write the answer first: at least ten characters.';

function Mic({ onText, disabled }) {
  const d = useDictation(onText);
  const live = d.state === 'listening';
  const label = { listening: 'Stop', loading: `Loading ${Math.round(d.progress * 100)}%`, writing: 'Writing…' }[d.state] || 'Speak';
  return (
    <>
      <button
        type="button"
        className={`tool${live ? ' on' : ''}`}
        disabled={disabled || d.state === 'writing' || d.state === 'loading'}
        aria-pressed={live}
        onClick={() => (live ? d.stop() : d.start())}
      >
        <span className="dot" aria-hidden="true" />
        {label}
      </button>
      {d.error && <span className="mono tool-note" role="status">{d.error}</span>}
    </>
  );
}

function Photo({ issueKey, value, onChange, disabled }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      onChange(await attachPhoto(issueKey, file));
    } catch {
      setErr('Photo not attached');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <button type="button" className={`tool${value ? ' on' : ''}`} disabled={disabled || busy} onClick={() => input.current?.click()}>
        {busy ? 'Attaching…' : value ? 'Photo ✓' : 'Photo'}
      </button>
      {err && <span className="mono tool-note" role="status">{err}</span>}
    </>
  );
}

function ReasonForm({ mode, issueKey, requesterFirst, busy, error, onSubmit, onAsk }) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [evidence, setEvidence] = useState(null);
  const [spoken, setSpoken] = useState(false);
  const [askingState, setAsking] = useState(false);
  const asking = askingState && !!onAsk;
  const box = useRef(null);
  const errorId = useId();
  const valid = checkReason(reason).ok;
  const message = tried && !valid ? (asking ? Q_TOO_SHORT : TOO_SHORT) : error;
  const heard = useCallback((text) => {
    setSpoken(true);
    setReason((r) => (r.trim() ? `${r.trim()} ${text}` : text));
  }, []);

  async function submit(decision) {
    if (busy) return;
    if (!valid) {
      setTried(true);
      box.current?.focus();
      return;
    }
    if (asking) {
      // The question must not be left behind as a draft reason.
      if (await onAsk(reason)) {
        setReason('');
        setTried(false);
        setSpoken(false);
        setAsking(false);
      }
      return;
    }
    onSubmit({ decision, reason, evidence, spoken });
  }

  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label>
        {mode === 'owed' && <span className="tag owed-tag">Reason owed</span>}
        <span className="caption">{asking ? `Question for ${requesterFirst || 'the requester'}` : 'Reason'}</span>
        <textarea
          ref={box}
          className="lines"
          rows={3}
          value={reason}
          maxLength={MAX_REASON}
          disabled={busy}
          aria-invalid={tried && !valid}
          aria-describedby={message ? errorId : undefined}
          onChange={(e) => setReason(e.target.value)}
        />
        {message && <p id={errorId} className="field-error" role="alert">{message}</p>}
      </label>
      <div className="tools">
        <Mic onText={heard} disabled={busy} />
        {!asking && <Photo issueKey={issueKey} value={evidence} onChange={setEvidence} disabled={busy} />}
      </div>
      {mode === 'owed' ? (
        <div className="stamps"><button type="submit" className="ink-btn" disabled={busy}>Save reason</button></div>
      ) : asking ? (
        <div className="stamps">
          <button type="submit" className="ink-btn" disabled={busy}>Send question</button>
          <button type="button" className="link-btn" onClick={() => setAsking(false)}>Decide instead</button>
        </div>
      ) : (
        <div className="stamps">
          <button type="button" className="stamp-btn yes" disabled={busy} onClick={() => submit('approve')}>Approve</button>
          <button type="button" className="stamp-btn no" disabled={busy} onClick={() => submit('decline')}>Decline</button>
          {onAsk && <button type="button" className="link-btn" onClick={() => setAsking(true)}>Ask {requesterFirst || 'the requester'}</button>}
        </div>
      )}
    </form>
  );
}

function AnswerForm({ busy, error, onSubmit }) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const valid = checkReason(text).ok;
  const message = tried && !valid ? A_TOO_SHORT : error;
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); if (!valid) return setTried(true); onSubmit(text); }}>
      <label>
        <span className="caption">Your answer</span>
        <textarea className="lines" rows={2} value={text} maxLength={MAX_REASON} disabled={busy} aria-invalid={tried && !valid} onChange={(e) => setText(e.target.value)} />
        {message && <p className="field-error" role="alert">{message}</p>}
      </label>
      <div className="stamps"><button type="submit" className="ink-btn" disabled={busy}>Send answer</button></div>
    </form>
  );
}

function Slip({ name, when, children, stamp, fresh }) {
  return (
    <li className="slip">
      <div className="slip-head">
        <span className="name">{name}</span>
        {when && <time className="mono" dateTime={when}>{day(when)} · {clock(when)}</time>}
      </div>
      <div className="perf" aria-hidden="true" />
      <div className="slip-body">
        {children}
        {stamp && <span className={`stamp ${stamp}${fresh ? ' fresh' : ''}`}>{stamp}</span>}
      </div>
    </li>
  );
}

// Where the request stands, set like the top of a receipt.
function Receipt({ status, assets }) {
  if (!status) return null;
  const rows = [];
  if (status.assigneeName !== undefined) rows.push(['With', status.assigneeName || 'Nobody yet']);
  for (const s of status.sla || []) rows.push([s.name, s.words, s.breached ? 'late' : '']);
  return (
    <section className="receipt" aria-label="Where this request stands">
      <p className="receipt-status"><span className="mono">{status.statusName}</span></p>
      {rows.length > 0 && (
        <dl className="kv">
          {rows.map(([k, v, cls]) => (
            <div key={k}><dt className="mono">{k}</dt><dd className={cls}>{v}</dd></div>
          ))}
        </dl>
      )}
      {status.links?.length > 0 && (
        <ul className="links">
          {status.links.map((l) => (
            <li key={l.key}><span className="mono">{l.key}</span> {l.summary} <span className="mono soft">{l.statusName}</span></li>
          ))}
        </ul>
      )}
      {assets?.map((a) => (
        <div key={a.key} className="asset">
          <p><span className="mono">{a.key}</span> {a.label}</p>
          {a.attributes?.length > 0 && (
            <dl className="kv small">
              {a.attributes.map((x) => <div key={x.name}><dt className="mono">{x.name}</dt><dd>{x.value}</dd></div>)}
            </dl>
          )}
        </div>
      ))}
    </section>
  );
}

const shortDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function Away({ away, viewerName, busy, onSave, onClear }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [people, setPeople] = useState([]);
  const [standIn, setStandIn] = useState(null);
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState('');
  useEffect(() => {
    if (!open || q.length < 2) return setPeople([]);
    const t = setTimeout(() => invoke('people', { query: q }).then((r) => setPeople(Array.isArray(r) ? r : [])).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q, open]);

  if (away) {
    return (
      <p className="mono away-line">
        Away {shortDay(away.from)} to {shortDay(away.to)} · {away.standInName} stands in
        <button type="button" className="link-btn" disabled={busy} onClick={onClear}>Back early</button>
      </p>
    );
  }
  if (!open) return <button type="button" className="link-btn away-open" onClick={() => setOpen(true)}>Going away?</button>;
  return (
    <form className="away" onSubmit={(e) => { e.preventDefault(); if (standIn && to) onSave({ displayName: viewerName, standInId: standIn.accountId, standInName: standIn.displayName, from, to }); }}>
      <div className="away-dates">
        <label><span className="caption">From</span><input className="box" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label><span className="caption">To</span><input className="box" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <label>
        <span className="caption">Stand-in</span>
        <input className="box wide" value={standIn ? standIn.displayName : q} onChange={(e) => { setStandIn(null); setQ(e.target.value); }} />
      </label>
      {!standIn && people.length > 0 && (
        <ul className="people">
          {people.map((p) => <li key={p.accountId}><button type="button" onClick={() => { setStandIn(p); setPeople([]); }}>{p.displayName}</button></li>)}
        </ul>
      )}
      <div className="stamps">
        <button type="submit" className="ink-btn" disabled={busy || !standIn || !to}>Save</button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function download(csv) {
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `my-requests-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Panel() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [freshId, setFreshId] = useState(null);
  const root = useRef(null);

  const load = useCallback(() => invoke('load').then((d) => (d?.error ? setError(d.error.message) : setData(d)), (e) => setError(e.message)), []);
  useEffect(() => { view.theme.enable().catch(() => {}); load(); }, [load]);
  useLive(load);

  // The local stand-in page sizes its iframe from this; Forge sizes Custom UI panels itself.
  useLayoutEffect(() => {
    if (!root.current || window.parent === window) return undefined;
    const post = () => window.parent.postMessage({ type: 'fair-enough:height', height: Math.ceil(root.current.getBoundingClientRect().height) }, location.origin);
    const ro = new ResizeObserver(post);
    ro.observe(root.current);
    return () => ro.disconnect();
  }, []);

  async function send(fn, payload) {
    setBusy(true);
    setError('');
    try {
      const next = await invoke(fn, payload);
      if (next?.error) return setError(next.error.message);
      if (next?.decisions) {
        const known = new Set((data?.decisions || []).map((d) => d.id));
        setFreshId(next.decisions.find((d) => !known.has(d.id))?.id || null);
        setData(next);
        // Jira's own approval and status sit beside this panel; ask it to catch up.
        view.refresh?.().catch(() => {});
      }
      return next;
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <div ref={root} className="panel" aria-busy={!error}>
        {error ? <p className="error" role="alert">{error}</p> : <div className="skeleton" aria-hidden="true"><i /><i /><i /></div>}
      </div>
    );
  }

  const requesterFirst = data.status?.requesterFirst;
  const isApprover = !!data.viewerName;
  const others = data.waitingOn.filter((n) => !(data.canDecide && n === data.viewerName));
  const openQuestion = data.questions.find((q) => !q.answer);
  // Once there's a decision, the reason comes first; until then, where the request stands does.
  const decided = data.decisions.length > 0;
  const settled = decided && !data.waitingOn.length;
  const receipt = <Receipt status={data.status} assets={data.assets} />;
  const nothing = !data.decisions.length && !data.waitingOn.length && !data.status;

  return (
    <div ref={root} className="panel">
      {nothing && <p className="mono waiting">No approval on this request</p>}
      {!decided && receipt}

      {(data.decisions.length > 0 || data.canDecide || data.questions.length > 0) && (
        <ul className="slips">
          {data.questions.map((q) => (
            <Slip key={q.id} name={q.fromName} when={q.askedAt}>
              <p className="reason ask">{q.text}</p>
              {q.answer ? (
                <p className="reason answer">{q.answer}</p>
              ) : settled ? null : data.isRequester ? (
                <AnswerForm busy={busy} error={error} onSubmit={(text) => send('answer', { questionId: q.id, text })} />
              ) : (
                <p className="unwritten"><span className="tag">Waiting for an answer</span></p>
              )}
            </Slip>
          ))}
          {data.decisions.map((d) => (
            <Slip key={d.id} name={d.approverName} when={d.decidedAt} stamp={d.decision} fresh={d.id === freshId}>
              {d.reason ? (
                <p className="reason">{d.reason}</p>
              ) : data.owesReason && d.approverId === data.viewerId ? (
                <ReasonForm mode="owed" issueKey={data.issueKey} busy={busy} error={error} onSubmit={(p) => send('giveReason', p)} />
              ) : (
                <p className="unwritten"><span className="tag">Reason owed</span></p>
              )}
              {d.evidence && <p className="mono evidence">Photo · {d.evidence}</p>}
            </Slip>
          ))}
          {data.canDecide && !data.owesReason && (
            <Slip name={data.viewerName}>
              <ReasonForm
                mode="decide"
                issueKey={data.issueKey}
                requesterFirst={requesterFirst}
                busy={busy}
                error={error}
                onSubmit={(p) => send('decide', p)}
                onAsk={openQuestion ? null : (text) => send('ask', { text })}
              />
            </Slip>
          )}
        </ul>
      )}

      {decided && receipt}

      {others.length > 0 && <p className="mono waiting">Waiting on {others.join(', ')}</p>}
      {data.covered.map((c) => (
        <p key={`${c.approvalId}-${c.standInId}`} className="mono waiting">{c.standInName} stands in for {c.forName}</p>
      ))}

      {(isApprover || data.away) && (
        <Away away={data.away} viewerName={data.viewerName} busy={busy} onSave={(p) => send('setAway', p)} onClear={() => send('clearAway')} />
      )}
      {data.isRequester && (
        <button type="button" className="link-btn mine" disabled={busy} onClick={async () => { const r = await send('myRequestsCsv'); if (r?.csv) download(r.csv); }}>
          Download my requests
        </button>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><Panel /></StrictMode>);
