// Bitbucket: every approval and every change request on a pull request carries a reason.
// The merge check passes only when each reviewer's current verdict has a reason recorded
// against that verdict. Ports: bb (pull request API), store (get/set), now.
import { checkReason } from './reason.js';

export class PrError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const KEY = ({ repoUuid, prId }) => `pr:${repoUuid}:${prId}`;
const STATE = { approve: 'approved', changes: 'changes_requested' };

// The reviewers who have a verdict right now, from Bitbucket's participant list.
export function verdicts(pr) {
  return (pr.participants || [])
    .map((p) => ({ uuid: p.user?.uuid, name: p.user?.display_name || 'Someone', state: p.state || (p.approved ? 'approved' : null) }))
    .filter((p) => p.uuid && (p.state === 'approved' || p.state === 'changes_requested'));
}

export function evaluate(pr, rec) {
  const v = verdicts(pr);
  const missing = v.filter((p) => !(rec.reasons?.[p.uuid]?.state === p.state && rec.reasons[p.uuid].reason));
  if (!v.length) return { success: true, message: 'No approvals yet.', missing: [] };
  if (missing.length) {
    return { success: false, message: `Reason owed by ${missing.map((m) => m.name).join(', ')}. Every approval and change request needs a reason before merge.`, missing: missing.map((m) => m.name) };
  }
  return { success: true, message: `Every verdict has a reason (${v.length}).`, missing: [] };
}

export function createPrReasons({ bb, store, now = () => new Date().toISOString() }) {
  const load = async (ref) => (await store.get(KEY(ref))) || { reasons: {}, log: [] };

  async function view(ref, viewerUuid) {
    const [pr, rec] = await Promise.all([bb.getPullRequest(ref), load(ref)]);
    const v = verdicts(pr);
    const check = evaluate(pr, rec);
    const mine = v.find((p) => p.uuid === viewerUuid) || null;
    return {
      title: pr.title,
      author: pr.author?.display_name || '',
      isAuthor: pr.author?.uuid === viewerUuid,
      verdicts: v.map((p) => ({ ...p, reason: rec.reasons?.[p.uuid]?.state === p.state ? rec.reasons[p.uuid].reason : null, at: rec.reasons?.[p.uuid]?.at || null })),
      log: [...rec.log].reverse().slice(0, 20),
      check,
      mine,
      owe: !!mine && !(rec.reasons?.[viewerUuid]?.state === mine.state && rec.reasons[viewerUuid].reason),
    };
  }

  // Approve or request changes, with a reason, as the reviewer. The reason is stored first,
  // then the verdict is given, then it is posted as a comment the author can read.
  async function decide(ref, { uuid, name, verdict, reason }) {
    const state = STATE[verdict];
    if (!state) throw new PrError('BAD_DECISION');
    const checked = checkReason(reason);
    if (!checked.ok) throw new PrError(checked.code);
    const pr = await bb.getPullRequest(ref);
    if (pr.author?.uuid === uuid) throw new PrError('OWN_PR');
    const rec = await load(ref);
    const entry = { state, reason: checked.reason, at: now(), name };
    rec.reasons[uuid] = entry;
    rec.log.push({ uuid, ...entry });
    await store.set(KEY(ref), rec);
    await bb.setVerdict(ref, state);
    await bb.comment(ref, `${state === 'approved' ? 'Approved' : 'Changes requested'}. Reason: ${checked.reason}`);
    return entry;
  }

  // A reviewer who used Bitbucket's own button writes the reason afterwards.
  async function explain(ref, { uuid, name, reason }) {
    const checked = checkReason(reason);
    if (!checked.ok) throw new PrError(checked.code);
    const pr = await bb.getPullRequest(ref);
    const mine = verdicts(pr).find((p) => p.uuid === uuid);
    if (!mine) throw new PrError('NO_VERDICT');
    const rec = await load(ref);
    const entry = { state: mine.state, reason: checked.reason, at: now(), name };
    rec.reasons[uuid] = entry;
    rec.log.push({ uuid, ...entry });
    await store.set(KEY(ref), rec);
    await bb.comment(ref, `${mine.state === 'approved' ? 'Approved' : 'Changes requested'}. Reason: ${checked.reason}`);
    return entry;
  }

  async function check(ref) {
    try {
      const [pr, rec] = await Promise.all([bb.getPullRequest(ref), load(ref)]);
      const r = evaluate(pr, rec);
      return { success: r.success, message: r.message };
    } catch (e) {
      // Fail closed: a check that can't read the pull request must not let it through.
      return { success: false, message: `Fair Enough could not read this pull request (${e.status || 'error'}). Run the check again.` };
    }
  }

  return { view, decide, explain, check };
}
