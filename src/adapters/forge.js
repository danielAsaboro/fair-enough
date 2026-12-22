// Forge adapters for the ports the core needs: jsm, confluence, store (ledger + KVS) and live.
// Decisions, reasons, questions and answers are made as the user; reading what the requester may
// see, sweeping for stand-ins and reminders, and reading pages for the byline are done as the app.
import { createReady } from '../core/migrate.js';
import * as forgeApi from '@forge/api';
import * as realtimePkg from '@forge/realtime';
import * as sqlPkg from '@forge/sql';
import * as kvsPkg from '@forge/kvs';

const api = forgeApi.default?.asApp ? forgeApi.default : forgeApi;
const route = forgeApi.route ?? forgeApi.default?.route;
const sql = sqlPkg.sql ?? sqlPkg.default?.sql ?? sqlPkg.default;
const migrationRunner = sqlPkg.migrationRunner ?? sqlPkg.default?.migrationRunner;
const kvs = kvsPkg.kvs ?? kvsPkg.default?.kvs ?? kvsPkg.default;

const { publishGlobal, signRealtimeToken } = realtimePkg.default?.publishGlobal ? realtimePkg.default : realtimePkg;

const as = (accountId) => (accountId ? api.asUser() : api.asApp());

async function json(res, what) {
  if (!res.ok) throw Object.assign(new Error(`${what} failed (${res.status})`), { status: res.status });
  return res.status === 204 ? null : res.json();
}

export const jsm = {
  async getApprovals(issueKey, accountId) {
    const data = await json(await as(accountId).requestJira(route`/rest/servicedeskapi/request/${issueKey}/approval?limit=50`), 'list approvals');
    return (data.values || []).map((a) => ({
      id: a.id,
      name: a.name,
      finalDecision: a.finalDecision,
      completedDate: a.completedDate?.iso8601 ? new Date(a.completedDate.iso8601).toISOString() : null,
      createdDate: a.createdDate?.iso8601 ? new Date(a.createdDate.iso8601).toISOString() : null,
      approvers: (a.approvers || []).map((p) => ({ accountId: p.approver.accountId, displayName: p.approver.displayName, decision: p.approverDecision })),
    }));
  },

  // The native endpoint takes the decision only; that is the gap this app fills.
  async answerApproval(issueKey, approvalId, decision) {
    await json(await api.asUser().requestJira(route`/rest/servicedeskapi/request/${issueKey}/approval/${approvalId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ decision }),
    }), 'answer approval');
  },

  async addPublicComment(issueKey, body, accountId) {
    await json(await as(accountId).requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body, public: true }),
    }), 'add comment');
  },

  async transitionByName(issueKey, name) {
    const data = await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`), 'list transitions');
    const t = (data.transitions || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!t) throw new Error(`No transition "${name}"`);
    await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transition: { id: t.id } }),
    }), 'transition');
  },

  // Requests waiting on the calling user. Runs as that user, so accountId is not needed here.
  async pendingFor() {
    const data = await json(await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql: 'approvals = myPending() ORDER BY created DESC', maxResults: 50, fields: ['summary', 'reporter', 'created'] }),
    }), 'search pending approvals');
    return (data.issues || []).map((i) => ({ issueKey: i.key, summary: i.fields.summary, requester: i.fields.reporter?.displayName || '', created: i.fields.created }));
  },


  // What the requester may see. Read as the app: the portal hides these from customers, and the
  // project admin's portal settings decide which of them the panel shows.
  async getRequestStatus(issueKey) {
    const issue = await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,status,assignee,reporter,issuelinks`), 'read request');
    const slaData = await json(await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueKey}/sla?limit=20`), 'read SLA').catch(() => ({ values: [] }));
    const f = issue.fields || {};
    return {
      summary: f.summary,
      statusName: f.status?.name,
      statusCategory: f.status?.statusCategory?.key === 'done' ? 'done' : 'indeterminate',
      reporterId: f.reporter?.accountId,
      reporterName: f.reporter?.displayName || '',
      assigneeName: f.assignee?.displayName || null,
      sla: (slaData.values || []).map((s) => {
        const on = s.ongoingCycle;
        const last = (s.completedCycles || []).at(-1);
        return on
          ? { name: s.name, remainingMs: on.remainingTime?.millis ?? null, breached: !!on.breached, paused: !!on.paused, completed: false }
          : { name: s.name, remainingMs: null, breached: !!last?.breached, paused: false, completed: !!last };
      }),
      links: (f.issuelinks || []).map((l) => l.outwardIssue || l.inwardIssue).filter(Boolean).map((i) => ({ key: i.key, summary: i.fields?.summary || '', statusName: i.fields?.status?.name || '' })),
    };
  },

  // Assets objects on the request, with their attributes. Needs the app added to a role on the
  // object schema; without it this returns what the field itself says.
  async getAssets(issueKey) {
    const fields = await assetFieldIds();
    if (!fields.length) return [];
    const issue = await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${fields.join(',')}`), 'read asset field');
    const refs = fields.flatMap((id) => issue.fields?.[id] || []).filter((r) => r && r.workspaceId && r.objectId);
    const out = [];
    for (const r of refs.slice(0, 3)) {
      try {
        const o = await json(await api.asApp().requestJira(route`/jsm/assets/workspace/${r.workspaceId}/v1/object/${r.objectId}`), 'read asset');
        const attrs = await json(await api.asApp().requestJira(route`/jsm/assets/workspace/${r.workspaceId}/v1/object/${r.objectId}/attributes`), 'read asset attributes').catch(() => []);
        out.push({
          key: o.objectKey,
          label: o.label,
          type: o.objectType?.name || '',
          attributes: (attrs || [])
            .filter((a) => !['Key', 'Created', 'Updated'].includes(a.objectTypeAttribute?.name))
            .map((a) => ({ name: a.objectTypeAttribute?.name, value: (a.objectAttributeValues || []).map((v) => v.displayValue).filter(Boolean).join(', ') }))
            .filter((a) => a.name && a.value)
            .slice(0, 6),
        });
      } catch {
        out.push({ key: r.objectId, label: `Asset ${r.objectId}`, type: '', attributes: [] });
      }
    }
    return out;
  },

  async pendingApprovals() {
    const data = await json(await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql: 'approvals = pending() ORDER BY created ASC', maxResults: 50, fields: ['summary'] }),
    }), 'search pending approvals');
    const out = [];
    for (const i of data.issues || []) {
      try { out.push({ issueKey: i.key, approvals: await jsm.getApprovals(i.key, null) }); } catch { /* not readable: skip */ }
    }
    return out;
  },

  // Adds a stand-in to the Approvers field of a request that is waiting for approval.
  async addApprover(issueKey, accountId) {
    const id = await approversFieldId();
    if (!id) throw new Error('No Approvers field on this site');
    await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ update: { [id]: [{ add: { accountId } }] } }),
    }), 'add approver');
  },

  // An internal note that mentions the approver, so Jira notifies them; the requester never sees it.
  async addInternalComment(issueKey, body, mentionIds = []) {
    const mentions = mentionIds.map((id) => `[~accountid:${id}]`).join(' ');
    await json(await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: `${mentions} ${body}`.trim(), public: false }),
    }), 'add internal note');
  },

  async isRequester(issueKey, accountId) {
    const issue = await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=reporter`), 'read reporter');
    return issue.fields?.reporter?.accountId === accountId;
  },

  async myRequests() {
    const data = await json(await api.asUser().requestJira(route`/rest/servicedeskapi/request?requestOwnership=OWNED_REQUESTS&limit=100`), 'list my requests');
    return (data.values || []).map((r) => ({
      issueKey: r.issueKey,
      summary: (r.requestFieldValues || []).find((v) => v.fieldId === 'summary')?.value || '',
      statusName: r.currentStatus?.status || '',
      created: r.createdDate?.iso8601 || '',
    }));
  },

  async findPeople(query) {
    const data = await json(await api.asUser().requestJira(route`/rest/api/3/user/search?query=${query}&maxResults=10`), 'find people');
    return (data || []).filter((u) => u.accountType === 'atlassian' && u.active !== false).map((u) => ({ accountId: u.accountId, displayName: u.displayName }));
  },

  // A request type in this project whose workflow waits for approval and whose form needs only a
  // summary and description, so a sample request can be raised without knowing the site.
  async findApprovalRequestType(projectKey) {
    const statuses = await json(await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}/statuses`), 'list statuses');
    const issueTypes = new Set(statuses.filter((t) => t.statuses.some((x) => /waiting for approval/i.test(x.name))).map((t) => t.id));
    if (!issueTypes.size) return null;
    const desk = await json(await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${projectKey}`), 'read service desk');
    const types = await json(await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype?limit=100`), 'list request types');
    for (const t of (types.values || []).filter((x) => issueTypes.has(x.issueTypeId))) {
      const f = await json(await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype/${t.id}/field`), 'read request form').catch(() => null);
      const fields = f?.requestTypeFields || [];
      const need = fields.filter((x) => x.required).map((x) => x.fieldId);
      if (fields.some((x) => x.fieldId === 'summary') && need.every((x) => x === 'summary' || x === 'description')) {
        return { serviceDeskId: String(desk.id), requestTypeId: String(t.id), name: t.name, hasDescription: fields.some((x) => x.fieldId === 'description') };
      }
    }
    return null;
  },
  async raiseRequest({ serviceDeskId, requestTypeId, hasDescription, summary, description }) {
    const r = await json(await api.asApp().requestJira(route`/rest/servicedeskapi/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ serviceDeskId, requestTypeId, requestFieldValues: { summary, ...(hasDescription ? { description } : {}) } }),
    }), 'raise request');
    return r.issueKey;
  },
  async deleteRequest(issueKey) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' });
    if (res.status !== 404) await json(res, 'delete request'); // already gone is fine
  },

  // For agent tools: can the calling user open this request or project themselves?
  async canSeeRequest(issueKey) {
    return (await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`)).ok;
  },
  async canSeeProject(projectKey) {
    const data = await json(await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=BROWSE_PROJECTS`), 'check permission');
    return !!data.permissions?.BROWSE_PROJECTS?.havePermission;
  },

  async canAdminister(projectKey) {
    const data = await json(await api.asUser().requestJira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=ADMINISTER_PROJECTS`), 'check permission');
    return !!data.permissions?.ADMINISTER_PROJECTS?.havePermission;
  },
};

const CREATE = `CREATE TABLE IF NOT EXISTS decisions (
  id VARCHAR(191) PRIMARY KEY,
  issue_key VARCHAR(64) NOT NULL,
  project_key VARCHAR(32) NOT NULL,
  approval_id VARCHAR(32) NOT NULL,
  approval_name VARCHAR(255) NOT NULL,
  approver_id VARCHAR(128) NOT NULL,
  approver_name VARCHAR(255) NOT NULL,
  decision VARCHAR(16) NOT NULL,
  reason TEXT NULL,
  via VARCHAR(16) NOT NULL,
  decided_at VARCHAR(32) NOT NULL,
  reason_at VARCHAR(32) NULL,
  INDEX by_project (project_key, decided_at),
  INDEX by_issue (issue_key)
)`;

// Queued once: queueing again on a retry would run each migration twice.
migrationRunner
  .enqueue('v001_create_decisions', CREATE)
  .enqueue('v002_decision_extras', `ALTER TABLE decisions
    ADD COLUMN asset_key VARCHAR(64) NULL,
    ADD COLUMN asset_label VARCHAR(255) NULL,
    ADD COLUMN evidence VARCHAR(255) NULL,
    ADD COLUMN spoken TINYINT(1) NOT NULL DEFAULT 0`);
const ready = createReady({
  run: () => migrationRunner.run(),
  probe: () => sql.prepare('SELECT id, asset_key, asset_label, evidence, spoken FROM decisions LIMIT 1').execute(),
});

// Every field of a decision row has a column: a field missing here is silently lost on Forge
// (the harness keeps whole objects), so test/columns.test.js checks this list against the core.
export const COLUMN_FIELDS = [
  ['id', 'id'], ['issue_key', 'issueKey'], ['project_key', 'projectKey'], ['approval_id', 'approvalId'], ['approval_name', 'approvalName'],
  ['approver_id', 'approverId'], ['approver_name', 'approverName'], ['decision', 'decision'], ['reason', 'reason'], ['via', 'via'],
  ['decided_at', 'decidedAt'], ['reason_at', 'reasonAt'], ['asset_key', 'assetKey'], ['asset_label', 'assetLabel'], ['evidence', 'evidence'], ['spoken', 'spoken'],
];
const COLS = COLUMN_FIELDS.map(([c]) => c).join(', ');
const toRow = (r) => Object.fromEntries(COLUMN_FIELDS.map(([c, f]) => [f, f === 'spoken' ? !!r[c] : r[c] ?? null]));
const fromRow = (d) => COLUMN_FIELDS.map(([, f]) => (f === 'spoken' ? (d.spoken ? 1 : 0) : d[f] ?? null));
const MARKS = COLUMN_FIELDS.map(() => '?').join(', ');

export const store = {
  async putDecision(d) {
    await ready();
    await sql.prepare(
      `INSERT INTO decisions (${COLS}) VALUES (${MARKS})
       ON DUPLICATE KEY UPDATE decision = VALUES(decision), reason = VALUES(reason), via = VALUES(via), decided_at = VALUES(decided_at), reason_at = VALUES(reason_at),
         asset_key = VALUES(asset_key), asset_label = VALUES(asset_label), evidence = VALUES(evidence), spoken = VALUES(spoken)`,
    ).bindParams(...fromRow(d)).execute();
  },
  // Insert only if absent; true when this call created the row. Stops two events racing to
  // record the same native decision (and posting the same comment twice).
  async claimDecision(d) {
    await ready();
    const { rows } = await sql.prepare(`INSERT IGNORE INTO decisions (${COLS}) VALUES (${MARKS})`).bindParams(...fromRow(d)).execute();
    return (rows?.affectedRows ?? 0) > 0;
  },
  async getDecision(id) {
    await ready();
    const { rows } = await sql.prepare(`SELECT ${COLS} FROM decisions WHERE id = ?`).bindParams(id).execute();
    return rows[0] ? toRow(rows[0]) : null;
  },
  async deleteDecision(id) {
    await ready();
    await sql.prepare('DELETE FROM decisions WHERE id = ?').bindParams(id).execute();
  },
  async listDecisions({ issueKey, projectKey } = {}) {
    await ready();
    const stmt = issueKey
      ? sql.prepare(`SELECT ${COLS} FROM decisions WHERE issue_key = ? ORDER BY decided_at`).bindParams(issueKey)
      : sql.prepare(`SELECT ${COLS} FROM decisions WHERE project_key = ? ORDER BY decided_at DESC LIMIT 5000`).bindParams(projectKey);
    const { rows } = await stmt.execute();
    return rows.map(toRow);
  },
  async getSettings() {
    return (await kvs.get('settings')) || {};
  },
  async setSettings(s) {
    await kvs.set('settings', s);
  },
  async get(key) {
    return (await kvs.get(key)) ?? undefined;
  },
  async set(key, value) {
    await kvs.set(key, value);
  },
};

// Field ids are looked up once per runtime.
let fieldsCache;
async function allFields() {
  fieldsCache ||= json(await api.asApp().requestJira(route`/rest/api/3/field`), 'list fields').catch((e) => { fieldsCache = null; throw e; });
  return fieldsCache;
}
async function approversFieldId() {
  const fields = await allFields();
  return (fields.find((f) => f.schema?.custom?.endsWith(':sd-approvers')) || fields.find((f) => f.name === 'Approvers'))?.id || null;
}
async function assetFieldIds() {
  const fields = await allFields().catch(() => []);
  return fields.filter((f) => /cmdb-object-cftype/.test(f.schema?.custom || '')).map((f) => f.id);
}

// Confluence pages: read as the app so the byline works for every reader.
const userNames = new Map();
async function confluenceUser(accountId) {
  if (!accountId) return '';
  if (!userNames.has(accountId)) {
    const u = await json(await api.asApp().requestConfluence(route`/wiki/rest/api/user?accountId=${accountId}`), 'read user').catch(() => null);
    userNames.set(accountId, u?.displayName || u?.publicName || 'Someone');
  }
  return userNames.get(accountId);
}

export const confluence = {
  async getPage(pageId) {
    const p = await json(await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}`), 'read page');
    return { id: String(p.id), title: p.title, version: { number: p.version?.number || 1 } };
  },
  async getVersions(pageId) {
    const out = [];
    let cursor = null;
    for (let i = 0; i < 4; i += 1) {
      const res = cursor
        ? await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}/versions?limit=50&cursor=${cursor}`)
        : await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}/versions?limit=50`);
      const data = await json(res, 'list page versions');
      for (const v of data.results || []) out.push({ number: v.number, authorId: v.authorId, createdAt: v.createdAt, message: v.message || '' });
      const next = data._links?.next;
      cursor = next ? new URL(next, 'https://x.invalid').searchParams.get('cursor') : null;
      if (!cursor) break;
    }
    for (const v of out) v.authorName = await confluenceUser(v.authorId);
    return out;
  },
  async canSeePage(pageId) {
    return (await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`)).ok;
  },
  async currentUserName() {
    const u = await json(await api.asUser().requestConfluence(route`/wiki/rest/api/user/current`), 'read current user').catch(() => null);
    return u?.displayName || u?.publicName || '';
  },
};

// Live updates: one channel per request, project or page. Events carry only a type.
const channelName = (key) => `fair-enough-${String(key).replace(/[^A-Za-z0-9-]/g, '-')}`;
export const live = {
  async publish(key, event) {
    const channel = channelName(key);
    try {
      const { token } = await signRealtimeToken(channel, { channel });
      await publishGlobal(channel, event, { token });
      if (/^[A-Z][A-Z0-9]+-\d+$/.test(key)) {
        const project = channelName(`project-${key.split('-')[0]}`);
        const t2 = await signRealtimeToken(project, { channel: project });
        await publishGlobal(project, event, { token: t2.token });
      }
    } catch {
      // Live updates are a nicety; the screens also reload on their own actions.
    }
  },
  async token(key) {
    const channel = channelName(key);
    const { token } = await signRealtimeToken(channel, { channel });
    return { token, channel };
  },
};
