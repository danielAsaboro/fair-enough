// Confluence: the sign-off sheet for a page, opened from its byline. Every edit since the last
// sign-off is listed with its reason; an edit saved without a change note is owed by its editor.
// A sign-off needs a reason too, and can't be given while any edit is unexplained.
import { StrictMode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke, view } from '@forge/bridge';
import { checkReason, MAX_REASON } from '../../../../src/core/reason.js';
import { day, clock } from '../shared/format.js';
import { useLive } from '../shared/live.js';
import '../shared/ui.css';
import '../panel/panel.css';
import './page.css';

function Lines({ label, onSubmit, busy, error, children }) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const box = useRef(null);
  const id = useId();
  const valid = checkReason(text).ok;
  const message = tried && !valid ? 'Write the reason first: at least ten characters.' : error;
  const go = (decision) => {
    if (busy) return;
    if (!valid) { setTried(true); box.current?.focus(); return; }
    onSubmit({ decision, reason: text });
  };
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); go(); }}>
      <label>
        <span className="caption">{label}</span>
        <textarea ref={box} className="lines" rows={2} value={text} maxLength={MAX_REASON} disabled={busy} aria-invalid={tried && !valid} aria-describedby={message ? id : undefined} onChange={(e) => setText(e.target.value)} />
        {message && <p id={id} className="field-error" role="alert">{message}</p>}
      </label>
      <div className="stamps">{children(go)}</div>
    </form>
  );
}

function Sheet() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => invoke('load').then((d) => (d?.error ? setError(d.error.message) : setData(d)), (e) => setError(e.message)), []);
  useEffect(() => { view.theme.enable().catch(() => {}); load(); }, [load]);
  useLive(load);
  const root = useRef(null);
  useLayoutEffect(() => {
    if (!root.current || window.parent === window) return undefined;
    const post = () => window.parent.postMessage({ type: 'fair-enough:height', height: Math.ceil(root.current.getBoundingClientRect().height) }, location.origin);
    const ro = new ResizeObserver(post);
    ro.observe(root.current);
    return () => ro.disconnect();
  });

  async function send(fn, payload) {
    setBusy(true);
    setError('');
    try {
      const next = await invoke(fn, payload);
      if (next?.error) setError(next.error.message);
      else setData(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div ref={root} className="panel">{error ? <p className="error" role="alert">{error}</p> : <div className="skeleton" aria-hidden="true"><i /><i /><i /></div>}</div>;
  const last = data.lastSignoff;

  return (
    <div ref={root} className="panel sheet">
      <header className="sheet-head">
        <h1>{data.title}</h1>
        <span className="mono">v{data.version}</span>
      </header>

      {last && (
        <ul className="slips">
          <li className="slip">
            <div className="slip-head"><span className="name">{last.displayName}</span><time className="mono">v{last.version} · {day(last.at)} · {clock(last.at)}</time></div>
            <div className="perf" aria-hidden="true" />
            <div className="slip-body">
              <p className="reason">{last.reason}</p>
              <span className={`stamp ${last.decision}`}>{last.decision === 'approved' ? 'signed off' : 'rejected'}</span>
            </div>
          </li>
        </ul>
      )}

      {data.edits.length > 0 && (
        <section className="edits" aria-label="Edits since the last sign-off">
          <h2 className="mono">{last ? 'Since sign-off' : 'Edits'}</h2>
          <ul>
            {data.edits.map((e) => (
              <li key={e.number} className="edit">
                <span className="mono ver">v{e.number}</span>
                <div className="edit-body">
                  <p className="who">{e.authorName} <span className="mono soft">{day(e.at)}</span></p>
                  {e.reason ? (
                    <p className="why">{e.reason}</p>
                  ) : data.iOwe.includes(e.number) ? (
                    <Lines label="Why you changed it" busy={busy} error={error} onSubmit={({ reason }) => send('explain', { version: e.number, reason })}>
                      {() => <button type="submit" className="ink-btn" disabled={busy}>Save reason</button>}
                    </Lines>
                  ) : (
                    <p><span className="tag">Reason owed</span></p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.owed > 0 ? (
        <p className="mono waiting">{data.owed} edit{data.owed === 1 ? '' : 's'} to explain before sign-off</p>
      ) : (
        <ul className="slips">
          <li className="slip">
            <div className="slip-head"><span className="name">Sign off v{data.version}</span></div>
            <div className="perf" aria-hidden="true" />
            <div className="slip-body">
              <Lines label="Reason" busy={busy} error={error} onSubmit={(p) => send('signoff', p)}>
                {(go) => (
                  <>
                    <button type="button" className="stamp-btn yes" disabled={busy} onClick={() => go('approve')}>Sign off</button>
                    <button type="button" className="stamp-btn no" disabled={busy} onClick={() => go('reject')}>Reject</button>
                  </>
                )}
              </Lines>
            </div>
          </li>
        </ul>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><Sheet /></StrictMode>);
