// Keeping approvals moving: stand-ins while an approver is away, reminders when a request has
// waited too long, and a question to the requester instead of a blind decline.
// Ports: jsm, store (get/set), now, live (realtime).
import { checkReason } from './reason.js';
import { DecisionError } from './decisions.js';

const HOUR = 3600 * 1000;
export const COVER_DEFAULTS = { reminderHours: 24 };

const AWAY = 'cover:away';
const REMINDED = (issueKey, approvalId, accountId) => `cover:reminded:${issueKey}:${approvalId}:${accountId}`;
const COVERED = (issueKey, approvalId) => `cover:covered:${issueKey}:${approvalId}`;
const QUESTIONS = (issueKey) => `questions:${issueKey}`;

const isoDay = (iso) => iso.slice(0, 10);

export function createCover({ jsm, store, now = () => new Date().toISOString(), live = { publish: async () => {} } }) {
  const awayList = async () => (await store.get(AWAY)) || [];

  // One window per approver: from and to are YYYY-MM-DD, inclusive.
  async function setAway({ accountId, displayName, standInId, standInName, from, to }) {
    if (!standInId || standInId === accountId) throw new DecisionError('BAD_STAND_IN');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '') || to < from) throw new DecisionError('BAD_DATES');
    const list = (await awayList()).filter((w) => w.accountId !== accountId);
    const w = { accountId, displayName, standInId, standInName, from, to, setAt: now() };
    list.push(w);
    await store.set(AWAY, list);
    return w;
  }

  async function clearAway({ accountId }) {
    await store.set(AWAY, (await awayList()).filter((w) => w.accountId !== accountId));
  }

  async function myAway({ accountId }) {
    return (await awayList()).find((w) => w.accountId === accountId) || null;
  }

  const awayNow = (list, accountId, today) => list.find((w) => w.accountId === accountId && w.from <= today && today <= w.to);

  // Runs every hour. Adds stand-ins for approvers who are away and reminds approvers who have sat
  // on a request too long. Returns what it did. With issueKeys and remind: false it only adds
  // stand-ins, which is what opening a request or saving a stand-in does.
  async function sweep({ issueKeys, remind = true } = {}) {
    const settings = { ...COVER_DEFAULTS, ...(((await store.getSettings()) || {}).cover || {}) };
    const at = now();
    const today = isoDay(at);
    const list = await awayList();
    const pending = issueKeys ? (await Promise.all(issueKeys.map((k) => jsm.getApprovals(k, null).then((a) => ({ issueKey: k, approvals: a })).catch(() => null)))).filter(Boolean) : await jsm.pendingApprovals();
    const done = { covered: [], reminded: [] };

    for (const { issueKey, approvals } of pending) {
      for (const a of approvals.filter((x) => x.finalDecision === 'pending')) {
        // Stand-ins.
        const coveredKey = COVERED(issueKey, a.id);
        const covered = (await store.get(coveredKey)) || [];
        for (const p of a.approvers.filter((x) => x.decision === 'pending')) {
          const w = awayNow(list, p.accountId, today);
          if (!w) continue;
          if (a.approvers.some((x) => x.accountId === w.standInId) || covered.some((c) => c.standInId === w.standInId)) continue;
          await jsm.addApprover(issueKey, w.standInId);
          covered.push({ forId: p.accountId, forName: p.displayName, standInId: w.standInId, standInName: w.standInName, at });
          await jsm.addPublicComment(issueKey, `${w.standInName} can approve this while ${p.displayName} is away until ${w.to}.`, null);
          done.covered.push({ issueKey, for: p.displayName, standIn: w.standInName });
        }
        if (covered.length) await store.set(coveredKey, covered);

        // Reminders.
        if (!remind) continue;
        const waitingSince = a.createdDate || null;
        if (!waitingSince) continue;
        if (Date.parse(at) - Date.parse(waitingSince) < settings.reminderHours * HOUR) continue;
        for (const p of a.approvers.filter((x) => x.decision === 'pending')) {
          if (awayNow(list, p.accountId, today)) continue;
          const key = REMINDED(issueKey, a.id, p.accountId);
          const last = await store.get(key);
          if (last && Date.parse(at) - Date.parse(last) < settings.reminderHours * HOUR) continue;
          await jsm.addInternalComment(issueKey, `This request has waited ${Math.floor((Date.parse(at) - Date.parse(waitingSince)) / HOUR)} hours for your decision.`, [p.accountId]);
          await store.set(key, at);
          done.reminded.push({ issueKey, approver: p.displayName });
        }
      }
    }
    return done;
  }

  async function addStandIns(issueKeys) {
    if (!issueKeys.length || !(await awayList()).length) return;
    await sweep({ issueKeys, remind: false });
  }

  async function coverFor(issueKey) {
    const approvals = await jsm.getApprovals(issueKey, null).catch(() => []);
    const out = [];
    for (const a of approvals) out.push(...(((await store.get(COVERED(issueKey, a.id))) || []).map((c) => ({ ...c, approvalId: String(a.id) }))));
    return out;
  }

  // A pending approver asks the requester something before deciding.
  async function ask({ issueKey, accountId, displayName, text }) {
    const checked = checkReason(text);
    if (!checked.ok) throw new DecisionError('QUESTION_REQUIRED');
    const approvals = await jsm.getApprovals(issueKey, accountId);
    const mine = approvals.some((a) => a.finalDecision === 'pending' && a.approvers.some((p) => p.accountId === accountId && p.decision === 'pending'));
    if (!mine) throw new DecisionError('NOT_PENDING_APPROVER');
    const list = (await store.get(QUESTIONS(issueKey))) || [];
    const q = { id: `${Date.parse(now())}-${list.length + 1}`, fromId: accountId, fromName: displayName, text: checked.reason, askedAt: now(), answer: null, answeredAt: null };
    list.push(q);
    await store.set(QUESTIONS(issueKey), list);
    await jsm.addPublicComment(issueKey, `Question from ${displayName}: ${checked.reason}`, accountId);
    await live.publish(issueKey, { type: 'question' });
    return q;
  }

  async function answer({ issueKey, accountId, questionId, text }) {
    const checked = checkReason(text);
    if (!checked.ok) throw new DecisionError('ANSWER_REQUIRED');
    if (!(await jsm.isRequester(issueKey, accountId))) throw new DecisionError('NOT_REQUESTER');
    const list = (await store.get(QUESTIONS(issueKey))) || [];
    const q = list.find((x) => x.id === questionId);
    if (!q || q.answer) throw new DecisionError('NO_OPEN_QUESTION');
    q.answer = checked.reason;
    q.answeredAt = now();
    await store.set(QUESTIONS(issueKey), list);
    await jsm.addPublicComment(issueKey, `Answer for ${q.fromName}: ${checked.reason}`, accountId);
    await live.publish(issueKey, { type: 'answer' });
    return q;
  }

  const questions = async (issueKey) => (await store.get(QUESTIONS(issueKey))) || [];

  return { setAway, clearAway, myAway, sweep, addStandIns, coverFor, ask, answer, questions };
}
