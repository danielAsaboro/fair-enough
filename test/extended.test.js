import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDecisions, DecisionError } from '../src/core/decisions.js';
import { createTrail } from '../src/core/trail.js';
import { createStatus, slaWords, myRequestsCsv } from '../src/core/status.js';
import { createCover } from '../src/core/cover.js';
import { createSignoff } from '../src/core/signoff.js';
import { createSample } from '../src/core/sample.js';
import { buildHandlers } from '../src/handlers.js';
import { createFakeJsm, createMemoryStore, createFakeConfluence } from '../dev/fake-jsm.mjs';

const H = 3600 * 1000;
const code = (c) => (e) => e instanceof DecisionError && e.code === c;

function world({ clock = '2026-12-18T10:00:00.000Z' } = {}) {
  const state = {
    users: { ada: { displayName: 'Ada Obi' }, ben: { displayName: 'Ben Carter' }, maya: { displayName: 'Maya Lin' }, kofi: { displayName: 'Kofi Mensah' }, sam: { displayName: 'Sam Ortiz', admin: true } },
    assets: { 'HW-42': { label: 'MacBook Pro 14 (HW-42)', type: 'Laptop', attributes: [{ name: 'Owner', value: 'Maya Lin' }, { name: 'Bought', value: '2023-03-01' }] } },
    issues: {
      'PUR-1': {
        key: 'PUR-1', summary: 'Replace laptop', reporter: 'maya', assignee: 'kofi', statusName: 'Waiting for approval', created: '2026-12-16T09:00:00.000Z', asset: 'HW-42',
        sla: [{ name: 'Time to approval', dueAt: new Date(Date.now() + 5 * H).toISOString() }], links: ['IT-7'],
        transitions: { Declined: ['Back to approval'] },
        approvals: [{ id: 1, name: 'Manager approval', finalDecision: 'pending', completedDate: null, createdDate: '2026-12-16T09:00:00.000Z', approvers: [{ accountId: 'ada', displayName: 'Ada Obi', decision: 'pending' }] }],
      },
      'IT-7': { key: 'IT-7', summary: 'Image the new laptop', reporter: 'kofi', statusName: 'In Progress', created: '2026-12-16T10:00:00.000Z', approvals: [] },
    },
    pages: { 100: { title: 'Expense policy', versions: [{ number: 1, authorId: 'sam', createdAt: '2026-11-01T09:00:00.000Z', message: 'First version' }] } },
    settings: {},
  };
  let t = Date.parse(clock);
  const now = () => new Date((t += 1000)).toISOString();
  const advance = (ms) => { t += ms; };
  const events = [];
  const published = [];
  const live = { publish: async (ch, ev) => { published.push([ch, ev.type]); }, token: async (ch) => ({ token: 'tok', channel: ch }) };
  let decisions;
  const jsm = createFakeJsm({ state, now, onChange: (e) => events.push(decisions.onIssueUpdated(e)) });
  const store = createMemoryStore(state);
  decisions = createDecisions({ jsm, store, now, live });
  const trail = createTrail({ store });
  const status = createStatus({ jsm, store, decisions });
  const cover = createCover({ jsm, store, now, live });
  const confluence = createFakeConfluence({ state });
  const signoff = createSignoff({ confluence, store, now, live });
  const handlers = buildHandlers({ decisions, trail, status, cover, signoff, sample: createSample({ jsm, store, now }), jsm, store, live });
  const settle = async () => { await new Promise((r) => setTimeout(r, 0)); await Promise.all(events); };
  return { state, jsm, store, decisions, trail, status, cover, signoff, confluence, handlers, settle, advance, published };
}

test('the requester sees assignee, SLA in words, linked work and the asset', async () => {
  const w = world();
  const first = await w.status.requestStatus({ issueKey: 'PUR-1', accountId: 'maya' });
  assert.equal(first.status.links, undefined, 'linked work is off until an admin turns it on');
  assert.deepEqual(first.assets, [], 'Assets are off until an admin turns them on');
  await w.handlers.trail.saveSettings({ payload: { portal: { assignee: true, sla: true, links: true, assets: true } }, ctx: { accountId: 'sam', projectKey: 'PUR' } });
  const v = await w.status.requestStatus({ issueKey: 'PUR-1', accountId: 'maya' });
  assert.equal(v.status.assigneeName, 'Kofi Mensah');
  assert.match(v.status.sla[0].words, /^\d+ h left$/);
  assert.deepEqual(v.status.links, [{ key: 'IT-7', summary: 'Image the new laptop', statusName: 'In Progress' }]);
  assert.equal(v.assets[0].label, 'MacBook Pro 14 (HW-42)');
  assert.deepEqual(v.waitingOn, ['Ada Obi']);
});

test('an admin can hide the assignee, SLA and links from the portal', async () => {
  const w = world();
  const ctx = { accountId: 'sam', projectKey: 'PUR' };
  await w.handlers.trail.saveSettings({ payload: { portal: { assignee: false, sla: false, links: true, assets: false }, reminderHours: 8 }, ctx });
  const v = await w.status.requestStatus({ issueKey: 'PUR-1', accountId: 'maya' });
  assert.equal(v.status.assigneeName, undefined);
  assert.equal(v.status.sla, undefined);
  assert.equal(v.status.links.length, 1);
  assert.deepEqual(v.assets, []);
  assert.equal((await w.handlers.trail.saveSettings({ payload: {}, ctx: { accountId: 'maya', projectKey: 'PUR' } })).error.code, 'NOT_ADMIN');
});

test('SLA words', () => {
  assert.equal(slaWords({ remainingMs: 30 * 60 * 1000 }), '30 min left');
  assert.equal(slaWords({ remainingMs: -3 * H }), 'Overdue by 3 h');
  assert.equal(slaWords({ remainingMs: 5 * 24 * H }), '5 days left');
  assert.equal(slaWords({ completed: true, breached: false }), 'Met');
  assert.equal(slaWords({ paused: true, remainingMs: 1 }), 'Paused');
});

test('a decision records the asset and the photo, and goes out live', async () => {
  const w = world();
  const row = await w.decisions.decide({ issueKey: 'PUR-1', accountId: 'ada', decision: 'decline', reason: 'Battery report says this one has a year left', evidence: 'battery.jpg', spoken: true });
  await w.settle();
  assert.equal(row.assetKey, 'HW-42');
  assert.equal(row.evidence, 'battery.jpg');
  assert.equal(row.spoken, true);
  assert.match(w.state.comments.at(-1).body, /photo attached: battery\.jpg/);
  assert.ok(w.published.some(([ch, t]) => ch === 'PUR-1' && t === 'decision'));
  const byAsset = await w.handlers.actions['asset-decisions']({ projectKey: 'pur', assetKey: 'hw-42' });
  assert.equal(byAsset.total, 1);
  assert.equal(byAsset.asset, 'MacBook Pro 14 (HW-42)');
});

test('a stand-in is added while the approver is away, once, and can approve', async () => {
  const w = world();
  await assert.rejects(w.cover.setAway({ accountId: 'ada', displayName: 'Ada Obi', standInId: 'ada', standInName: 'Ada Obi', from: '2026-12-17', to: '2026-12-24' }), code('BAD_STAND_IN'));
  await assert.rejects(w.cover.setAway({ accountId: 'ada', displayName: 'Ada Obi', standInId: 'ben', standInName: 'Ben Carter', from: '2026-12-24', to: '2026-12-17' }), code('BAD_DATES'));
  await w.cover.setAway({ accountId: 'ada', displayName: 'Ada Obi', standInId: 'ben', standInName: 'Ben Carter', from: '2026-12-17', to: '2026-12-24' });
  const first = await w.cover.sweep();
  assert.deepEqual(first.covered, [{ issueKey: 'PUR-1', for: 'Ada Obi', standIn: 'Ben Carter' }]);
  assert.deepEqual((await w.cover.sweep()).covered, []);
  assert.match(w.state.comments.find((c) => c.body.includes('away')).body, /Ben Carter can approve this while Ada Obi is away until 2026-12-24/);
  await w.decisions.decide({ issueKey: 'PUR-1', accountId: 'ben', decision: 'approve', reason: 'Covering for Ada: within the refresh budget' });
  await w.settle();
  assert.equal(w.state.issues['PUR-1'].statusName, 'Approved');
  assert.equal((await w.cover.coverFor('PUR-1'))[0].standInName, 'Ben Carter');
});

test('reminders go to approvers who are not away, at most once per window', async () => {
  const w = world();
  const r1 = await w.cover.sweep();
  assert.deepEqual(r1.reminded, [{ issueKey: 'PUR-1', approver: 'Ada Obi' }]);
  const note = w.state.comments.at(-1);
  assert.equal(note.public, false);
  assert.match(note.body, /^@Ada Obi This request has waited \d+ hours/);
  assert.deepEqual((await w.cover.sweep()).reminded, []);
  w.advance(25 * H);
  assert.equal((await w.cover.sweep()).reminded.length, 1);
  await w.cover.setAway({ accountId: 'ada', displayName: 'Ada Obi', standInId: 'ben', standInName: 'Ben Carter', from: '2026-12-01', to: '2026-12-31' });
  w.advance(25 * H);
  assert.deepEqual((await w.cover.sweep()).reminded.filter((r) => r.approver === 'Ada Obi'), []);
});

test('an approver asks the requester, and only the requester answers', async () => {
  const w = world();
  await assert.rejects(w.cover.ask({ issueKey: 'PUR-1', accountId: 'ben', displayName: 'Ben Carter', text: 'Why a new one now?' }), code('NOT_PENDING_APPROVER'));
  await assert.rejects(w.cover.ask({ issueKey: 'PUR-1', accountId: 'ada', displayName: 'Ada Obi', text: 'why?' }), code('QUESTION_REQUIRED'));
  const q = await w.cover.ask({ issueKey: 'PUR-1', accountId: 'ada', displayName: 'Ada Obi', text: 'Is the battery report attached?' });
  await assert.rejects(w.cover.answer({ issueKey: 'PUR-1', accountId: 'ada', questionId: q.id, text: 'Answering my own question' }), code('NOT_REQUESTER'));
  await w.cover.answer({ issueKey: 'PUR-1', accountId: 'maya', questionId: q.id, text: 'Yes, battery health is 61%' });
  await assert.rejects(w.cover.answer({ issueKey: 'PUR-1', accountId: 'maya', questionId: q.id, text: 'Answering a second time' }), code('NO_OPEN_QUESTION'));
  const [saved] = await w.cover.questions('PUR-1');
  assert.equal(saved.answer, 'Yes, battery health is 61%');
  assert.deepEqual(w.state.comments.slice(-2).map((c) => c.body), ['Question from Ada Obi: Is the battery report attached?', 'Answer for Ada Obi: Yes, battery health is 61%']);
});

test('the panel view carries questions, cover and who the viewer is', async () => {
  const w = world();
  const v = await w.handlers.panel.load({ payload: {}, ctx: { accountId: 'maya', issueKey: 'PUR-1', projectKey: 'PUR' } });
  assert.equal(v.isRequester, true);
  assert.deepEqual(v.questions, []);
  assert.equal(v.canDecide, false);
  const a = await w.handlers.panel.load({ payload: {}, ctx: { accountId: 'ada', issueKey: 'PUR-1', projectKey: 'PUR' } });
  assert.equal(a.canDecide, true);
  assert.equal(a.viewerName, 'Ada Obi');
});

test('my requests download as CSV with the latest reason', async () => {
  const w = world();
  await w.decisions.decide({ issueKey: 'PUR-1', accountId: 'ada', decision: 'approve', reason: 'Within the refresh budget' });
  const { csv } = await w.handlers.panel.myRequestsCsv({ payload: {}, ctx: { accountId: 'maya' } });
  const lines = csv.trim().split('\r\n');
  assert.equal(lines[0], 'Request,Summary,Status,Raised,Decision,Approver,Reason');
  assert.match(lines[1], /^PUR-1,Replace laptop,.*,approved,Ada Obi,Within the refresh budget$/);
  assert.equal(myRequestsCsv([{ issueKey: 'X-1', reason: '=cmd()' }]).split('\r\n')[1], "X-1,,,,,,'=cmd()");
});

test('Confluence: an edit without a note is owed by its editor, and blocks sign-off', async () => {
  const w = world();
  w.state.pages[100].versions[0].message = '';
  const fresh = await w.signoff.view({ pageId: '100', accountId: 'sam' });
  assert.equal(fresh.owed, 0, 'old history is never owed before the first sign-off');
  await w.signoff.signoff({ pageId: '100', accountId: 'sam', displayName: 'Sam Ortiz', decision: 'approve', reason: 'Baseline for the new policy' });
  await w.confluence.edit('100', 'ben', '');
  await w.confluence.edit('100', 'ada', 'Raised the meal limit to match HR');
  let v = await w.signoff.view({ pageId: '100', accountId: 'ben' });
  assert.equal(v.version, 3);
  assert.equal(v.owed, 1);
  assert.deepEqual(v.iOwe, [2]);
  await assert.rejects(w.signoff.signoff({ pageId: '100', accountId: 'sam', displayName: 'Sam Ortiz', decision: 'approve', reason: 'Matches the HR handbook' }), code('EDITS_UNEXPLAINED'));
  await assert.rejects(w.signoff.explain({ pageId: '100', accountId: 'ada', version: 2, reason: 'Not my edit to explain' }), code('NOT_EDITOR'));
  await w.signoff.explain({ pageId: '100', accountId: 'ben', version: 2, reason: 'Fixed the travel section typo' });
  v = await w.signoff.view({ pageId: '100', accountId: 'ben' });
  assert.equal(v.owed, 0);
  assert.equal(v.edits.find((e) => e.number === 2).source, 'later');
  await w.signoff.signoff({ pageId: '100', accountId: 'sam', displayName: 'Sam Ortiz', decision: 'approve', reason: 'Matches the HR handbook' });
  assert.equal((await w.signoff.byline({ pageId: '100' })).title, 'Signed off by Sam Ortiz');
  await assert.rejects(w.signoff.signoff({ pageId: '100', accountId: 'sam', displayName: 'Sam Ortiz', decision: 'approve', reason: 'Signing the same version again' }), code('ALREADY_SIGNED'));
  await w.confluence.edit('100', 'ben', 'Added the taxi rule');
  assert.equal((await w.signoff.byline({ pageId: '100' })).title, 'Changed since sign-off · 1 edit');
  const tool = await w.handlers.actions['page-signoff']({ pageId: '100' });
  assert.equal(tool.changedSinceSignoff, true);
  assert.equal(tool.lastSignoff.version, 3);
  assert.equal(tool.editsSinceSignoff[0].reason, 'Added the taxi rule');
});

test('sample data: 14 of 16 reasons, four requests waiting on whoever clicked, one click to remove', async () => {
  const w = world();
  const ctx = { accountId: 'sam', projectKey: 'PUR' };
  assert.equal((await w.handlers.trail.loadSample({ payload: {}, ctx: { ...ctx, accountId: 'maya' } })).error.code, 'NOT_ADMIN');
  const before = Object.keys(w.state.issues).length;
  const loaded = await w.handlers.trail.loadSample({ payload: {}, ctx });
  assert.equal(loaded.requests.length, 4);
  const page = await w.handlers.trail.load({ payload: {}, ctx });
  assert.deepEqual(page.counts, { total: 16, withReason: 14, owed: 2 });
  assert.equal(page.sample.loaded, true);
  assert.equal((await w.handlers.trail.loadSample({ payload: {}, ctx })).error.code, 'SAMPLE_LOADED');
  const mine = await w.handlers.panel.load({ payload: {}, ctx: { accountId: 'sam', issueKey: loaded.requests[0], projectKey: 'PUR' } });
  assert.equal(mine.canDecide, true);
  await w.handlers.panel.decide({ payload: { decision: 'decline', reason: 'We have two spare phones in stock' }, ctx: { accountId: 'sam', issueKey: loaded.requests[0], projectKey: 'PUR' } });
  await w.settle();
  const out = await w.handlers.trail.removeSample({ payload: {}, ctx });
  assert.deepEqual(out.kept, []);
  assert.equal(Object.keys(w.state.issues).length, before);
  assert.equal((await w.handlers.trail.load({ payload: {}, ctx })).counts.total, 0);
});

test('an SLA that has not started is left out', async () => {
  const w = world();
  w.jsm.getRequestStatus = async () => ({ summary: 's', statusName: 'x', sla: [{ name: 'Later', remainingMs: null, completed: false }, { name: 'Now', remainingMs: 2 * H, completed: false }] });
  const v = await w.status.requestStatus({ issueKey: 'PUR-1', accountId: 'maya' });
  assert.deepEqual(v.status.sla.map((s) => s.name), ['Now']);
});

test('saving a stand-in, or opening a request, adds them without waiting for the hourly check', async () => {
  const today = new Date(Date.parse('2026-12-18T00:00:00Z')).toISOString().slice(0, 10);
  const away = { displayName: 'Ada Obi', standInId: 'ben', standInName: 'Ben Carter', from: today, to: '2026-12-24' };
  const names = (w) => w.state.issues['PUR-1'].approvals[0].approvers.map((p) => p.accountId);

  const saved = world();
  await saved.handlers.panel.setAway({ payload: away, ctx: { issueKey: 'IT-7', accountId: 'ada' } });
  assert.deepEqual(names(saved), ['ada', 'ben']);

  const opened = world();
  await opened.cover.setAway({ accountId: 'ada', ...away });
  assert.deepEqual(names(opened), ['ada']);
  await opened.handlers.panel.load({ payload: {}, ctx: { issueKey: 'PUR-1', accountId: 'maya' } });
  await opened.handlers.panel.load({ payload: {}, ctx: { issueKey: 'PUR-1', accountId: 'maya' } });
  assert.deepEqual(names(opened), ['ada', 'ben']);
  assert.equal(opened.state.comments.filter((c) => c.body.includes('is away until')).length, 1);
  assert.equal(opened.state.comments.length, 1, 'opening a request never sends a reminder');
});

test('approval searches use the field name Jira has: approvals, not approval', () => {
  const src = readFileSync(new URL('../src/adapters/forge.js', import.meta.url), 'utf8');
  const fields = [...src.matchAll(/jql: '(\w+) = (?:myPending|pending)\(\)/g)].map((m) => m[1]);
  assert.deepEqual(fields, ['approvals', 'approvals']);
});

test('one edit that Confluence saves as several versions owes one reason', async () => {
  const w = world();
  const v = w.state.pages[100].versions;
  await w.signoff.signoff({ pageId: '100', accountId: 'sam', displayName: 'Sam Ortiz', decision: 'approve', reason: 'Baseline for the new policy' });
  v.push({ number: 2, authorId: 'ben', createdAt: '2026-12-18T11:00:00.000Z', message: '' });
  v.push({ number: 3, authorId: 'ben', createdAt: '2026-12-18T11:00:20.000Z', message: '' });
  let view = await w.signoff.view({ pageId: '100', accountId: 'ben' });
  assert.deepEqual(view.edits.map((e) => e.number), [3]);
  await w.signoff.explain({ pageId: '100', accountId: 'ben', version: 3, reason: 'Added the new travel limits' });
  assert.equal((await w.signoff.view({ pageId: '100', accountId: 'ben' })).owed, 0);
  // Someone else's save, or one made much later, is its own edit.
  v.push({ number: 4, authorId: 'kofi', createdAt: '2026-12-18T11:01:00.000Z', message: '' });
  v.push({ number: 5, authorId: 'kofi', createdAt: '2026-12-18T13:00:00.000Z', message: '' });
  view = await w.signoff.view({ pageId: '100', accountId: 'kofi' });
  assert.deepEqual(view.edits.map((e) => [e.number, !!e.reason]), [[5, false], [4, false], [3, true]]);
});
