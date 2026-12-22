import test from 'node:test';
import assert from 'node:assert/strict';
import { createReady } from '../src/core/migrate.js';

test('a call that loses the first-install race still succeeds once the tables are there', async () => {
  let probes = 0;
  const ready = createReady({ run: async () => { throw new Error('Duplicate column'); }, probe: async () => { probes += 1; if (probes < 2) throw new Error('Unknown column'); }, wait: async () => {} });
  await ready();
  assert.equal(probes, 2);
});

test('migrations run once per runtime, even when calls arrive together', async () => {
  let runs = 0;
  const ready = createReady({ run: async () => { runs += 1; }, probe: async () => {}, wait: async () => {} });
  await Promise.all([ready(), ready(), ready()]);
  await ready();
  assert.equal(runs, 1);
});

test('a real migration failure is reported, and the next call tries again', async () => {
  let broken = true;
  const ready = createReady({ run: async () => { if (broken) throw new Error('database down'); }, probe: async () => { throw new Error('no table'); }, wait: async () => {} });
  await assert.rejects(ready(), /database down/);
  broken = false;
  await ready();
});
