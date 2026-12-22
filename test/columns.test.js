import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDecisions } from '../src/core/decisions.js';
import { createFakeJsm, createMemoryStore } from '../dev/fake-jsm.mjs';

// The Forge ledger writes only listed columns, while the harness store keeps whole objects.
// This runs the real core, captures every field it puts on a row, and requires a column for each.
test('every field the core writes has a database column', async () => {
  const src = readFileSync(new URL('../src/adapters/forge.js', import.meta.url), 'utf8');
  const list = src.slice(src.indexOf('COLUMN_FIELDS = ['), src.indexOf('];', src.indexOf('COLUMN_FIELDS = [')));
  const fields = new Set([...list.matchAll(/\['\w+', '(\w+)'\]/g)].map((m) => m[1]));
  const state = {
    users: { ada: { displayName: 'Ada Obi' }, ben: { displayName: 'Ben Carter' } },
    issues: { 'PUR-1': { key: 'PUR-1', summary: 'x', reporter: 'ben', statusName: 'Waiting', approvals: [
      { id: 1, name: 'A', finalDecision: 'pending', approvers: [{ accountId: 'ada', displayName: 'Ada Obi', decision: 'pending' }, { accountId: 'ben', displayName: 'Ben Carter', decision: 'pending' }] },
    ] } },
  };
  const rows = [];
  const mem = createMemoryStore(state);
  const store = { ...mem, putDecision: async (r) => { rows.push(r); return mem.putDecision(r); }, claimDecision: async (r) => { rows.push(r); return mem.claimDecision(r); } };
  const jsm = createFakeJsm({ state, onChange: () => {} });
  const d = createDecisions({ jsm, store });
  await d.decide({ issueKey: 'PUR-1', accountId: 'ada', decision: 'approve', reason: 'Fine with this one', evidence: 'a.jpg', spoken: true });
  await jsm.answerApproval('PUR-1', 1, 'decline', 'ben');
  await d.sync('PUR-1');
  const written = new Set(rows.flatMap((r) => Object.keys(r)));
  const missing = [...written].filter((f) => !fields.has(f));
  assert.deepEqual(missing, [], `no column for: ${missing.join(', ')}`);
  assert.ok(rows.some((r) => r.via === 'native'), 'the native path was exercised');
});
