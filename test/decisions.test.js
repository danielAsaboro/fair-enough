import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecisions, DecisionError } from '../src/core/decisions.js';
import { createTrail, toCsv, filterRows, counts } from '../src/core/trail.js';
import { checkReason } from '../src/core/reason.js';
import { buildHandlers } from '../src/handlers.js';
import { createFakeJsm, createMemoryStore, createFakeConfluence } from '../dev/fake-jsm.mjs';
import { createStatus } from '../src/core/status.js';
import { createCover } from '../src/core/cover.js';
import { createSignoff } from '../src/core/signoff.js';
import { createSample } from '../src/core/sample.js';

const ADA = 'ada';
const BEN = 'ben';
const MAYA = 'maya';

function world({ approvers = [ADA], settings } = {}) {
  const state = {
    users: { ada: { displayName: 'Ada Obi' }, ben: { displayName: 'Ben Carter' }, maya: { displayName: 'Maya Lin' }, sam: { displayName: 'Sam Ortiz', admin: true } },
    issues: {
      'PUR-1': {
        key: 'PUR-1', summary: 'Standing desk', reporter: MAYA, statusName: 'Waiting for approval', created: '2026-11-10T09:00:00.000Z',
        transitions: { Declined: ['Back to approval'] },
        approvals: [{ id: 1, name: 'Manager approval', finalDecision: 'pending', completedDate: null, approvers: approvers.map((a) => ({ accountId: a, displayName: a === ADA ? 'Ada Obi' : 'Ben Carter', decision: 'pending' })) }],
      },
    },
    settings: settings || {},
  };
  let tick = 0;
  const now = () => new Date(Date.UTC(2026, 10, 12, 10, 0, tick++)).toISOString();
  const events = [];
  let decisions;
  const jsm = createFakeJsm({ state, now, onChange: (e) => events.push(decisions.onIssueUpdated(e)) });
  const store = createMemoryStore(state);
  decisions = createDecisions({ jsm, store, now });
  const trail = createTrail({ store });
  const live = { publish: async () => {}, token: async () => ({ token: 't', channel: 'c' }) };
  const status = createStatus({ jsm, store, decisions });
  const cover = createCover({ jsm, store, now, live });
  const signoff = createSignoff({ confluence: createFakeConfluence({ state }), store, now, live });
  const handlers = buildHandlers({ decisions, trail, status, cover, signoff, sample: createSample({ jsm, store, now }), jsm, store, live });
  const settle = async () => { await new Promise((r) => setTimeout(r, 0)); await Promise.all(events); };
  return { state, jsm, store, decisions, trail, handlers, settle };
}

const code = (c) => (e) => e instanceof DecisionError && e.code === c;

test('a reason needs ten characters and a letter', () => {
  for (const bad of ['', '   ', 'no', '.........', '1234567890', null, undefined]) assert.equal(checkReason(bad).ok, false, String(bad));
  assert.deepEqual(checkReason('  Over this   quarter’s budget '), { ok: true, reason: 'Over this quarter’s budget' });
  assert.equal(checkReason('x'.repeat(2001)).code, 'REASON_TOO_LONG');
});

test('declining without a reason is refused and nothing reaches Jira', async () => {
  const w = world();
  await assert.rejects(w.decisions.decide({ issueKey: 'PUR-1', accountId: ADA, decision: 'decline', reason: ' ' }), code('REASON_REQUIRED'));
  assert.equal(w.state.issues['PUR-1'].approvals[0].finalDecision, 'pending');
  assert.equal(Object.keys(w.state.decisions).length, 0);
  assert.equal(w.state.comments.length, 0);
});

test('a decision with a reason answers the native approval and tells the requester why', async () => {
  const w = world();
  const row = await w.decisions.decide({ issueKey: 'PUR-1', accountId: ADA, decision: 'decline', reason: 'Over this quarter’s budget' });
  await w.settle();
  assert.equal(w.state.issues['PUR-1'].approvals[0].finalDecision, 'declined');
  assert.equal(w.state.issues['PUR-1'].statusName, 'Declined');
  assert.equal(row.via, 'panel');
  assert.deepEqual(w.state.comments.map((c) => [c.author, c.body]), [['Ada Obi', 'Declined. Reason: Over this quarter’s budget']]);
  const view = await w.decisions.requestView({ issueKey: 'PUR-1', accountId: MAYA });
  assert.equal(view.decisions.length, 1);
  assert.equal(view.decisions[0].reason, 'Over this quarter’s budget');
  assert.equal(view.canDecide, false);
});

test('the status-change event after a panel decision never asks for a reason again', async () => {
  const w = world();
  await w.decisions.decide({ issueKey: 'PUR-1', accountId: ADA, decision: 'approve', reason: 'Within the equipment allowance' });
  await w.settle();
  await w.decisions.onIssueUpdated({ issueKey: 'PUR-1' });
  assert.equal(Object.keys(w.state.decisions).length, 1);
  assert.equal(w.state.comments.length, 1);
});

test('someone who is not a pending approver cannot decide', async () => {
  const w = world();
  await assert.rejects(w.decisions.decide({ issueKey: 'PUR-1', accountId: MAYA, decision: 'approve', reason: 'I would like this desk' }), code('NOT_PENDING_APPROVER'));
  await assert.rejects(w.decisions.decide({ issueKey: 'PUR-1', accountId: ADA, decision: 'maybe', reason: 'I would like this desk' }), code('BAD_DECISION'));
});

test('if Jira refuses the answer, no row is left behind', async () => {
  const w = world();
  w.jsm.answerApproval = async () => { throw new Error('boom'); };
  await assert.rejects(w.decisions.decide({ issueKey: 'PUR-1', accountId: ADA, decision: 'decline', reason: 'Over this quarter’s budget' }), /boom/);
  assert.equal(Object.keys(w.state.decisions).length, 0);
  assert.equal(w.state.comments.length, 0);
});

test('a decline with the native button is caught and the reason is owed', async () => {
  const w = world();
  await w.jsm.answerApproval('PUR-1', 1, 'decline', ADA);
  await w.settle();
  const rows = Object.values(w.state.decisions);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].via, 'native');
  assert.equal(rows[0].reason, null);
  assert.match(w.state.comments[0].body, /requested from Ada Obi/);
  assert.equal(w.state.comments[0].author, 'Fair Enough');

  const adaView = await w.decisions.requestView({ issueKey: 'PUR-1', accountId: ADA });
  assert.equal(adaView.owesReason, true);
  assert.equal((await w.decisions.requestView({ issueKey: 'PUR-1', accountId: MAYA })).owesReason, false);

  // The same event arriving again changes nothing.
  await w.decisions.onIssueUpdated({ issueKey: 'PUR-1' });
  assert.equal(Object.keys(w.state.decisions).length, 1);
  assert.equal(w.state.comments.length, 1);
});

test('the owed reason can be given afterwards, only by the person who owes it', async () => {
  const w = world();
  await w.jsm.answerApproval('PUR-1', 1, 'decline', ADA);
  await w.settle();
  await assert.rejects(w.decisions.giveReason({ issueKey: 'PUR-1', accountId: BEN, reason: 'Speaking for Ada here' }), code('NOTHING_OWED'));
  await assert.rejects(w.decisions.giveReason({ issueKey: 'PUR-1', accountId: ADA, reason: 'no' }), code('REASON_REQUIRED'));
  await w.decisions.giveReason({ issueKey: 'PUR-1', accountId: ADA, reason: 'Duplicate of PUR-9, already ordered' });
  const [row] = Object.values(w.state.decisions);
  assert.equal(row.reason, 'Duplicate of PUR-9, already ordered');
  assert.equal(row.via, 'native');
  assert.ok(row.reasonAt > row.decidedAt);
  assert.equal(w.state.comments.at(-1).body, 'Declined. Reason: Duplicate of PUR-9, already ordered');
  await assert.rejects(w.decisions.giveReason({ issueKey: 'PUR-1', accountId: ADA, reason: 'Trying a second time' }), code('NOTHING_OWED'));
});

test('a missed event is still caught the next time anyone opens the request', async () => {
  const w = world();
  w.state.issues['PUR-1'].approvals[0].approvers[0].decision = 'declined';
  w.state.issues['PUR-1'].approvals[0].finalDecision = 'declined';
  const view = await w.decisions.requestView({ issueKey: 'PUR-1', accountId: MAYA });
  assert.equal(view.decisions.length, 1);
  assert.equal(view.decisions[0].reason, null);
});

test('with two approvers the panel shows who is still to decide', async () => {
  const w = world({ approvers: [ADA, BEN] });
  await w.decisions.decide({ issueKey: 'PUR-1', accountId: ADA, decision: 'approve', reason: 'Within the equipment allowance' });
  const view = await w.decisions.requestView({ issueKey: 'PUR-1', accountId: BEN });
  assert.deepEqual(view.waitingOn, ['Ben Carter']);
  assert.equal(view.canDecide, true);
  assert.equal(view.decisions.length, 1);
});

test('send-back is off by default and, when on, restarts the approval', async () => {
  const off = world();
  await off.jsm.answerApproval('PUR-1', 1, 'decline', ADA);
  await off.settle();
  assert.equal(off.state.issues['PUR-1'].statusName, 'Declined');

  const on = world({ settings: { sendBack: true, sendBackTransition: 'Back to approval' } });
  await on.jsm.answerApproval('PUR-1', 1, 'decline', ADA);
  await on.settle();
  assert.equal(on.state.issues['PUR-1'].statusName, 'Waiting for approval');
  assert.equal(on.state.issues['PUR-1'].approvals.length, 2);
  const view = await on.decisions.requestView({ issueKey: 'PUR-1', accountId: ADA });
  assert.equal(view.canDecide, true);
  assert.equal(view.owesReason, true);

  const wrong = world({ settings: { sendBack: true, sendBackTransition: 'No such transition' } });
  await wrong.jsm.answerApproval('PUR-1', 1, 'decline', ADA);
  await wrong.settle();
  assert.equal(wrong.state.issues['PUR-1'].statusName, 'Declined');
  assert.equal(Object.keys(wrong.state.decisions).length, 1);
});

test('something that is not a service request is ignored', async () => {
  const w = world();
  assert.deepEqual(await w.decisions.onIssueUpdated({ issueKey: 'DEV-404' }), []);
});

test('the trail counts, filters and exports', async () => {
  const rows = [
    { issueKey: 'PUR-1', decision: 'declined', approverName: 'Ada Obi', reason: 'Over budget, "Q4"', decidedAt: '2026-11-03T10:00:00.000Z', reasonAt: '2026-11-03T10:00:00.000Z', via: 'panel', approvalName: 'Manager approval' },
    { issueKey: 'PUR-2', decision: 'approved', approverName: 'Ben Carter', reason: '=HYPERLINK("x")', decidedAt: '2026-11-05T10:00:00.000Z', reasonAt: '2026-11-05T10:00:00.000Z', via: 'panel', approvalName: 'Manager approval' },
    { issueKey: 'PUR-3', decision: 'declined', approverName: 'Ada Obi', reason: null, decidedAt: '2026-11-09T10:00:00.000Z', reasonAt: null, via: 'native', approvalName: 'Manager approval' },
  ];
  assert.deepEqual(counts(rows), { total: 3, withReason: 2, owed: 1 });
  assert.deepEqual(filterRows(rows, { decision: 'declined' }).map((r) => r.issueKey), ['PUR-3', 'PUR-1']);
  assert.deepEqual(filterRows(rows, { missingOnly: true }).map((r) => r.issueKey), ['PUR-3']);
  assert.deepEqual(filterRows(rows, { from: '2026-11-04', to: '2026-11-05' }).map((r) => r.issueKey), ['PUR-2']);
  const csv = toCsv(rows).split('\r\n');
  assert.equal(csv[0], 'Request,Decision,Approver,Reason,Decided,Reason given,Made with,Approval step,Asset,Photo');
  assert.equal(csv[1], 'PUR-1,declined,Ada Obi,"Over budget, ""Q4""",2026-11-03T10:00:00.000Z,2026-11-03T10:00:00.000Z,panel,Manager approval,,');
  assert.match(csv[2], /,"'=HYPERLINK\(""x""\)",/);
  assert.match(csv[3], /^PUR-3,declined,Ada Obi,,2026-11-09/);
});

test('resolvers return a message instead of throwing, and only admins change settings', async () => {
  const w = world();
  const ctx = { accountId: ADA, issueKey: 'PUR-1', projectKey: 'PUR' };
  const refused = await w.handlers.panel.decide({ payload: { decision: 'decline', reason: '' }, ctx });
  assert.equal(refused.error.code, 'REASON_REQUIRED');
  const view = await w.handlers.panel.decide({ payload: { decision: 'decline', reason: 'Over this quarter’s budget' }, ctx });
  assert.equal(view.decisions[0].decision, 'declined');

  assert.equal((await w.handlers.trail.saveSettings({ payload: { sendBack: true }, ctx })).error.code, 'NOT_ADMIN');
  const saved = await w.handlers.trail.saveSettings({ payload: { sendBack: true, sendBackTransition: ' Back to approval ' }, ctx: { ...ctx, accountId: 'sam' } });
  assert.equal(saved.sendBack, true);
  assert.equal(saved.sendBackTransition, 'Back to approval');
  assert.equal(saved.cover.reminderHours, 24);
  const page = await w.handlers.trail.load({ payload: {}, ctx: { ...ctx, accountId: 'sam' } });
  assert.equal(page.counts.total, 1);
  assert.equal(page.canAdminister, true);
});

test('the three agent tools answer from the ledger', async () => {
  const w = world({ approvers: [ADA, BEN] });
  assert.deepEqual((await w.handlers.actions['waiting-on-me']({ accountId: BEN })).waiting.map((r) => r.issueKey), ['PUR-1']);
  await w.decisions.decide({ issueKey: 'PUR-1', accountId: ADA, decision: 'decline', reason: 'Over this quarter’s budget' });
  await w.settle();
  const why = await w.handlers.actions['why-decided']({ issueKey: 'pur-1' });
  assert.deepEqual(why.decisions.map((d) => [d.decision, d.approver, d.reason, d.reasonOwed]), [['declined', 'Ada Obi', 'Over this quarter’s budget', false]]);
  const declines = await w.handlers.actions.declines({ projectKey: 'pur', from: '2026-11-01' });
  assert.equal(declines.total, 1);
  assert.equal(declines.declines[0].issueKey, 'PUR-1');
  assert.deepEqual((await w.handlers.actions['waiting-on-me']({ accountId: BEN })).waiting, []);
});
