// Bitbucket pull request panel: each reviewer's verdict with its reason, a form to approve or
// request changes with a reason, and the merge check's verdict on top.
import { StrictMode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke, view } from '@forge/bridge';
import { checkReason, MAX_REASON } from '../../../../src/core/reason.js';
import { day, clock } from '../shared/format.js';
import '../shared/ui.css';
import '../panel/panel.css';

const STAMP = { approved: 'approved', changes_requested: 'declined' };
const WORD = { approved: 'approved', changes_requested: 'changes' };

function Form({ owe, busy, error, onSubmit }) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const box = useRef(null);
  const id = useId();
  const valid = checkReason(text).ok;
  const message = tried && !valid ? 'Write the reason first: at least ten characters.' : error;
  const go = (verdict) => {
    if (busy) return;
    if (!valid) { setTried(true); box.current?.focus(); return; }
    onSubmit({ verdict, reason: text });
  };
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); go(); }}>
      <label>
        <span className="caption">Reason</span>
        <textarea ref={box} className="lines" rows={3} value={text} maxLength={MAX_REASON} disabled={busy} aria-invalid={tried && !valid} aria-describedby={message ? id : undefined} onChange={(e) => setText(e.target.value)} />
        {message && <p id={id} className="field-error" role="alert">{message}</p>}
      </label>
      <div className="stamps">
        {owe ? (
          <button type="submit" className="ink-btn" disabled={busy}>Save reason</button>
        ) : (
          <>
            <button type="button" className="stamp-btn yes" disabled={busy} onClick={() => go('approve')}>Approve</button>
            <button type="button" className="stamp-btn no" disabled={busy} onClick={() => go('changes')}>Request changes</button>
          </>
        )}
      </div>
    </form>
  );
}

function Pr() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef(null);
  const load = useCallback(() => invoke('load').then((d) => (d?.error ? setError(d.error.message) : setData(d)), (e) => setError(e.message)), []);
  useEffect(() => { view.theme.enable().catch(() => {}); load(); }, [load]);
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

  return (
    <div ref={root} className="panel">
      <p className={`mono waiting check ${data.check.success ? 'pass' : 'fail'}`} role="status">{data.check.message}</p>
      {(data.verdicts.length > 0 || !data.isAuthor) && (
        <ul className="slips">
          {data.verdicts.map((v) => (
            <li key={v.uuid} className="slip">
              <div className="slip-head"><span className="name">{v.name}</span>{v.at && <time className="mono">{day(v.at)} · {clock(v.at)}</time>}</div>
              <div className="perf" aria-hidden="true" />
              <div className="slip-body">
                {v.reason ? (
                  <p className="reason">{v.reason}</p>
                ) : data.owe && data.mine?.uuid === v.uuid ? (
                  <Form owe busy={busy} error={error} onSubmit={({ reason }) => send('explain', { reason })} />
                ) : (
                  <p className="unwritten"><span className="tag">Reason owed</span></p>
                )}
                <span className={`stamp ${STAMP[v.state]}`}>{WORD[v.state]}</span>
              </div>
            </li>
          ))}
          {!data.isAuthor && !data.mine && (
            <li className="slip">
              <div className="slip-head"><span className="name">Your review</span></div>
              <div className="perf" aria-hidden="true" />
              <div className="slip-body"><Form busy={busy} error={error} onSubmit={(p) => send('decide', p)} /></div>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><Pr /></StrictMode>);
