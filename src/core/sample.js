// One click of sample data, so the app can be tried without setting up a workflow first.
// Two parts: real requests in this project waiting for the person who clicked, and a month of
// past decisions in the trail. Everything is marked [Sample] and removed with one click.
import { DecisionError } from './decisions.js';

const DAY = 24 * 3600 * 1000;
const KEY = (projectKey) => `sample:${projectKey}`;

export const REQUESTS = [
  'New phone for the on-call rota',
  'Second monitor for the design desk',
  'Conference ticket for two engineers',
  'Annual plan for the survey tool',
];

// [days ago, approver, decision, reason | null (owed), made with, asset]
export const HISTORY = [
  [2, 'Ben Carter', 'declined', null, 'native', null],
  [3, 'Ada Obi', 'approved', 'Needed for the new laptop model, no dock in stock', 'panel', 'USB-C dock'],
  [4, 'Ben Carter', 'declined', 'Brand team supplies photography from the shared library', 'native', null],
  [4, 'Ada Obi', 'approved', 'Small spend, requested by three teams', 'panel', null],
  [5, 'Ada Obi', 'declined', 'Usage report shows 40% of the current credits unused', 'panel', 'Cloud credits'],
  [6, 'Ben Carter', 'approved', 'Occupational health recommendation attached', 'panel', 'Ergonomic chair'],
  [8, 'Ben Carter', 'approved', 'Quote is the lowest of three and inside the events budget', 'panel', null],
  [9, 'Ada Obi', 'approved', 'Standard equipment for design roles', 'panel', '27-inch monitor'],
  [10, 'Ada Obi', 'declined', 'We already pay for an equivalent tool in Marketing', 'panel', null],
  [11, 'Ben Carter', 'approved', 'Open-plan seat, matches the accessibility policy', 'panel', 'Headset'],
  [12, 'Ada Obi', 'declined', 'Training budget for the quarter is fully committed', 'panel', null],
  [13, 'Ben Carter', 'declined', null, 'native', null],
  [15, 'Ada Obi', 'approved', 'Under the no-quote limit and the old one is faulty', 'panel', 'Laptop charger'],
  [16, 'Ben Carter', 'declined', 'Contractors are covered by the agency licence until March', 'panel', null],
  [18, 'Ada Obi', 'approved', 'Within the home-office allowance for this year', 'panel', 'Standing desk'],
  [20, 'Ada Obi', 'approved', 'Replaces a unit that failed the safety test', 'panel', 'Extension lead'],
];

export function createSample({ jsm, store, now = () => new Date().toISOString() }) {
  async function load({ projectKey, accountId }) {
    if ((await store.get(KEY(projectKey)))?.rows) throw new DecisionError('SAMPLE_LOADED');
    const t = Date.parse(now());
    const rows = [];
    for (const [i, [days, who, decision, reason, via, asset]] of HISTORY.entries()) {
      const at = new Date(t - days * DAY - i * 37 * 60 * 1000).toISOString();
      const issueKey = `[Sample] ${i + 1}`;
      const row = {
        id: `sample:${projectKey}:${i + 1}`, issueKey, projectKey, approvalId: '0', approvalName: 'Sample',
        approverId: `sample-${who.split(' ')[0].toLowerCase()}`, approverName: who, decision, reason, via,
        decidedAt: at, reasonAt: reason ? at : null, assetKey: asset ? `S-${i + 1}` : null, assetLabel: asset, evidence: null, spoken: false,
      };
      await store.putDecision(row);
      rows.push(row.id);
    }
    // Recorded before any request is raised, so a failure below still leaves everything removable.
    const rec = { rows, requests: [], at: now() };
    await store.set(KEY(projectKey), rec);

    const type = await jsm.findApprovalRequestType(projectKey);
    if (type) {
      for (const summary of REQUESTS) {
        const key = await jsm.raiseRequest({ ...type, summary: `[Sample] ${summary}`, description: 'Sample request created by Fair Enough.' });
        rec.requests.push(key);
        await store.set(KEY(projectKey), rec);
        await jsm.addApprover(key, accountId);
      }
    }
    return { ...rec, requestType: type?.name || null };
  }

  async function remove({ projectKey }) {
    const rec = await store.get(KEY(projectKey));
    if (!rec) return { removed: 0, kept: [] };
    for (const id of rec.rows || []) await store.deleteDecision(id);
    const kept = [];
    for (const key of rec.requests || []) {
      for (const r of await store.listDecisions({ issueKey: key })) await store.deleteDecision(r.id);
      try { await jsm.deleteRequest(key); } catch { kept.push(key); }
    }
    await store.set(KEY(projectKey), {}); // Forge storage rejects null
    return { removed: (rec.rows || []).length + (rec.requests || []).length - kept.length, kept };
  }

  const state = async (projectKey) => {
    const rec = await store.get(KEY(projectKey));
    return rec?.rows ? { loaded: true, requests: rec.requests || [] } : { loaded: false, requests: [] };
  };

  return { load, remove, state };
}
