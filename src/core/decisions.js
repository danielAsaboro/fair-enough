// The decision ledger. Jira keeps who approved; this keeps why.
// Ports: jsm (the native approval API), store (the ledger), now (clock).
import { checkReason } from './reason.js';

export class DecisionError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const VERB = { approve: 'approved', decline: 'declined' };
const rowId = (issueKey, approvalId, approverId) => `${issueKey}:${approvalId}:${approverId}`;
const projectOf = (issueKey) => issueKey.split('-')[0];

const NO_LIVE = { publish: async () => {} };

export function createDecisions({ jsm, store, now = () => new Date().toISOString(), live = NO_LIVE }) {
  async function settings() {
    return { sendBack: false, sendBackTransition: '', ...((await store.getSettings()) || {}) };
  }

  // Decide from the panel: the reason is checked first, the row is written before the native
  // approval is answered (so the status-change event never sees a decision without its reason),
  // and the row is removed again if Jira refuses the answer.
  async function decide({ issueKey, accountId, decision, reason, evidence = null, spoken = false }) {
    if (!VERB[decision]) throw new DecisionError('BAD_DECISION');
    const checked = checkReason(reason);
    if (!checked.ok) throw new DecisionError(checked.code);

    const approvals = await jsm.getApprovals(issueKey, accountId);
    const open = approvals.find(
      (a) => a.finalDecision === 'pending' && a.approvers.some((p) => p.accountId === accountId && p.decision === 'pending'),
    );
    if (!open) throw new DecisionError('NOT_PENDING_APPROVER');
    const me = open.approvers.find((p) => p.accountId === accountId);

    const asset = (await jsm.getAssets(issueKey).catch(() => []))[0] || null;
    const at = now();
    const row = {
      id: rowId(issueKey, open.id, accountId),
      issueKey,
      projectKey: projectOf(issueKey),
      approvalId: String(open.id),
      approvalName: open.name || '',
      approverId: accountId,
      approverName: me.displayName || '',
      decision: VERB[decision],
      reason: checked.reason,
      via: 'panel',
      decidedAt: at,
      reasonAt: at,
      assetKey: asset?.key || null,
      assetLabel: asset?.label || null,
      evidence: evidence ? String(evidence).slice(0, 255) : null,
      spoken: !!spoken,
    };
    await store.putDecision(row);
    try {
      await jsm.answerApproval(issueKey, open.id, decision, accountId);
    } catch (e) {
      await store.deleteDecision(row.id);
      throw e;
    }
    await jsm.addPublicComment(issueKey, `${cap(row.decision)}. Reason: ${row.reason}${row.evidence ? ` (photo attached: ${row.evidence})` : ''}`, accountId);
    await live.publish(issueKey, { type: 'decision', id: row.id });
    return row;
  }

  // Called on every issue change, and before every read. Any native decision that has no ledger
  // row was made with Jira's own button, so it is recorded with the reason still owed.
  async function sync(issueKey, approvalsIn) {
    let approvals = approvalsIn;
    if (!approvals) {
      try {
        approvals = await jsm.getApprovals(issueKey, null);
      } catch {
        return []; // not a service request, or not visible: nothing to record
      }
    }
    const added = [];
    for (const a of approvals) {
      for (const p of a.approvers) {
        if (p.decision === 'pending') continue;
        const id = rowId(issueKey, a.id, p.accountId);
        if (await store.getDecision(id)) continue;
        const row = {
          id,
          issueKey,
          projectKey: projectOf(issueKey),
          approvalId: String(a.id),
          approvalName: a.name || '',
          approverId: p.accountId,
          approverName: p.displayName || '',
          decision: p.decision,
          reason: null,
          via: 'native',
          // Jira gives no per-approver time; the step's completion time is the closest it has.
          decidedAt: a.completedDate || now(),
          reasonAt: null,
          assetKey: null,
          assetLabel: null,
          evidence: null,
          spoken: false,
        };
        if (!(await store.claimDecision(row))) continue;
        added.push(row);
      }
    }
    if (!added.length) return added;
    const asset = (await jsm.getAssets(issueKey).catch(() => []))[0] || null;
    if (asset) for (const r of added) await store.putDecision({ ...r, assetKey: asset.key, assetLabel: asset.label });

    const names = [...new Set(added.map((r) => r.approverName))].join(', ');
    await jsm.addPublicComment(issueKey, `A reason for this decision has been requested from ${names}.`, null);

    const s = await settings();
    if (s.sendBack && s.sendBackTransition && added.some((r) => r.decision === 'declined')) {
      try {
        await jsm.transitionByName(issueKey, s.sendBackTransition);
      } catch {
        // The workflow has no such transition from here. The reason is still owed.
      }
    }
    await live.publish(issueKey, { type: 'owed' });
    return added;
  }

  const onIssueUpdated = ({ issueKey }) => sync(issueKey);

  async function giveReason({ issueKey, accountId, reason, evidence = null, spoken = false }) {
    const checked = checkReason(reason);
    if (!checked.ok) throw new DecisionError(checked.code);
    const owed = (await store.listDecisions({ issueKey })).filter((r) => r.approverId === accountId && !r.reason);
    if (!owed.length) throw new DecisionError('NOTHING_OWED');
    const at = now();
    for (const r of owed) await store.putDecision({ ...r, reason: checked.reason, reasonAt: at, evidence: evidence ? String(evidence).slice(0, 255) : r.evidence || null, spoken: !!spoken });
    const verb = owed[owed.length - 1].decision;
    await jsm.addPublicComment(issueKey, `${cap(verb)}. Reason: ${checked.reason}${evidence ? ` (photo attached: ${evidence})` : ''}`, accountId);
    await live.publish(issueKey, { type: 'reason' });
    return owed.length;
  }

  // What the panel shows: every decision with its reason, who is still to decide, and what the
  // viewer can do. Works for the requester, an approver and an agent alike.
  async function requestView({ issueKey, accountId }) {
    let approvals = [];
    try {
      approvals = await jsm.getApprovals(issueKey, accountId);
    } catch {
      approvals = [];
    }
    await sync(issueKey, approvals);
    const decisions = (await store.listDecisions({ issueKey })).sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
    const open = approvals.filter((a) => a.finalDecision === 'pending');
    const me = approvals.flatMap((a) => a.approvers).find((p) => p.accountId === accountId);
    return {
      issueKey,
      viewerId: accountId,
      viewerName: me?.displayName || '',
      decisions,
      waitingOn: open.flatMap((a) => a.approvers.filter((p) => p.decision === 'pending').map((p) => p.displayName)),
      canDecide: open.some((a) => a.approvers.some((p) => p.accountId === accountId && p.decision === 'pending')),
      owesReason: decisions.some((r) => r.approverId === accountId && !r.reason),
    };
  }

  return { decide, giveReason, requestView, onIssueUpdated, sync, settings };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
