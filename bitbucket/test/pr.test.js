import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPrReasons, evaluate, PrError } from '../src/core/pr.js';

function world() {
  const pr = {
    title: 'Retry payments on timeout',
    author: { uuid: '{dev}', display_name: 'Dana Ruiz' },
    participants: [
      { user: { uuid: '{rev1}', display_name: 'Ada Obi' }, role: 'REVIEWER', approved: false, state: null },
      { user: { uuid: '{rev2}', display_name: 'Ben Carter' }, role: 'REVIEWER', approved: false, state: null },
    ],
  };
  const comments = [];
  const kv = {};
  const bb = {
    getPullRequest: async () => structuredClone(pr),
    setVerdict: async (_ref, state) => { const p = pr.participants.find((x) => x.user.uuid === bb.as); p.state = state; p.approved = state === 'approved'; },
    comment: async (_ref, text) => comments.push([bb.as, text]),
    as: null,
  };
  const store = { get: async (k) => structuredClone(kv[k]), set: async (k, v) => { kv[k] = structuredClone(v); } };
  let t = 0;
  const reasons = createPrReasons({ bb, store, now: () => new Date(Date.UTC(2026, 11, 18, 10, 0, t++)).toISOString() });
  return { pr, bb, comments, reasons, ref: { workspaceUuid: '{ws}', repoUuid: '{repo}', prId: 7 } };
}
const code = (c) => (e) => e instanceof PrError && e.code === c;

test('no verdicts yet: the check passes', async () => {
  const w = world();
  assert.deepEqual(await w.reasons.check(w.ref), { success: true, message: 'No approvals yet.' });
});

test('an approval with a reason passes the merge check and is posted', async () => {
  const w = world();
  w.bb.as = '{rev1}';
  await assert.rejects(w.reasons.decide(w.ref, { uuid: '{rev1}', name: 'Ada Obi', verdict: 'approve', reason: 'ok' }), code('REASON_REQUIRED'));
  await w.reasons.decide(w.ref, { uuid: '{rev1}', name: 'Ada Obi', verdict: 'approve', reason: 'Retry is idempotent: the payment key is reused' });
  assert.deepEqual(await w.reasons.check(w.ref), { success: true, message: 'Every verdict has a reason (1).' });
  assert.deepEqual(w.comments, [['{rev1}', 'Approved. Reason: Retry is idempotent: the payment key is reused']]);
});

test("an approval made with Bitbucket's own button blocks the merge until explained", async () => {
  const w = world();
  Object.assign(w.pr.participants[1], { approved: true, state: 'approved' });
  const r = await w.reasons.check(w.ref);
  assert.equal(r.success, false);
  assert.match(r.message, /^Reason owed by Ben Carter/);
  const v = await w.reasons.view(w.ref, '{rev2}');
  assert.equal(v.owe, true);
  w.bb.as = '{rev2}';
  await w.reasons.explain(w.ref, { uuid: '{rev2}', name: 'Ben Carter', reason: 'Tests cover the timeout path and the backoff cap' });
  assert.equal((await w.reasons.check(w.ref)).success, true);
});

test('a changed verdict needs a new reason', async () => {
  const w = world();
  w.bb.as = '{rev1}';
  await w.reasons.decide(w.ref, { uuid: '{rev1}', name: 'Ada Obi', verdict: 'approve', reason: 'Looks safe after the key fix' });
  Object.assign(w.pr.participants[0], { approved: false, state: 'changes_requested' });
  const r = evaluate(w.pr, { reasons: { '{rev1}': { state: 'approved', reason: 'Looks safe after the key fix' } } });
  assert.equal(r.success, false);
  assert.deepEqual(r.missing, ['Ada Obi']);
});

test('the author cannot approve their own pull request here, and reading failures fail closed', async () => {
  const w = world();
  w.bb.as = '{dev}';
  await assert.rejects(w.reasons.decide(w.ref, { uuid: '{dev}', name: 'Dana Ruiz', verdict: 'approve', reason: 'My own change is fine' }), code('OWN_PR'));
  w.bb.getPullRequest = async () => { throw Object.assign(new Error('nope'), { status: 403 }); };
  assert.deepEqual(await w.reasons.check(w.ref), { success: false, message: 'Fair Enough could not read this pull request (403). Run the check again.' });
});

test('the Bitbucket app uses the same reason rule as the Jira app', async () => {
  const { readFileSync } = await import('node:fs');
  const url = (p) => new URL(p, import.meta.url);
  assert.equal(readFileSync(url('../src/core/reason.js'), 'utf8'), readFileSync(url('../../src/core/reason.js'), 'utf8'));
});
