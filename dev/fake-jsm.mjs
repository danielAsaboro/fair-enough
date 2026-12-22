// In-memory stand-ins for the parts of Jira Service Management and Confluence the app touches.
// The approval step behaves like the native one: the decision takes no reason, a decline closes
// the step, and a status change fires an event after the fact.

export function createFakeJsm({ state, onChange = () => {}, now = () => new Date().toISOString() }) {
  state.issues ||= {};
  state.comments ||= [];
  state.users ||= {};

  const issue = (key) => {
    const i = state.issues[key];
    if (!i) throw Object.assign(new Error(`No request ${key}`), { status: 404 });
    return i;
  };
  const name = (id) => state.users[id]?.displayName || id;

  const jsm = {
    async getApprovals(issueKey) {
      return structuredClone(issue(issueKey).approvals || []);
    },

    async answerApproval(issueKey, approvalId, decision, accountId) {
      const i = issue(issueKey);
      const a = (i.approvals || []).find((x) => String(x.id) === String(approvalId));
      const p = a?.approvers.find((x) => x.accountId === accountId);
      if (!a || a.finalDecision !== 'pending' || !p || p.decision !== 'pending') {
        throw Object.assign(new Error('Not a pending approver'), { status: 403 });
      }
      p.decision = decision === 'approve' ? 'approved' : 'declined';
      if (p.decision === 'declined') a.finalDecision = 'declined';
      // A stand-in's answer counts for the person they cover.
      else if (a.approvers.every((x) => x.decision === 'approved' || (x.decision === 'pending' && a.approvers.some((y) => y.covers === x.accountId && y.decision === 'approved')))) a.finalDecision = 'approved';
      if (a.finalDecision !== 'pending') {
        a.completedDate = now();
        for (const x of i.sla || []) Object.assign(x, { completed: true, breached: Date.parse(x.dueAt) < Date.parse(a.completedDate) });
        i.statusName = a.finalDecision === 'approved' ? 'Approved' : 'Declined';
        queueMicrotask(() => onChange({ issueKey }));
      }
    },

    async addPublicComment(issueKey, body, accountId) {
      issue(issueKey);
      state.comments.push({ issueKey, body, author: accountId ? name(accountId) : 'Fair Enough', at: now(), public: true });
    },

    async addInternalComment(issueKey, body, mentionIds = []) {
      issue(issueKey);
      const who = mentionIds.map((id) => `@${name(id)}`).join(' ');
      state.comments.push({ issueKey, body: `${who} ${body}`.trim(), author: 'Fair Enough', at: now(), public: false });
    },

    async transitionByName(issueKey, nameWanted) {
      const i = issue(issueKey);
      const allowed = (i.transitions || {})[i.statusName] || [];
      if (!allowed.includes(nameWanted)) throw Object.assign(new Error(`No transition "${nameWanted}" from ${i.statusName}`), { status: 400 });
      const last = i.approvals[i.approvals.length - 1];
      i.statusName = 'Waiting for approval';
      i.approvals.push({
        id: Math.max(...i.approvals.map((a) => Number(a.id))) + 1,
        name: last.name,
        finalDecision: 'pending',
        completedDate: null,
        createdDate: now(),
        approvers: last.approvers.map((p) => ({ ...p, decision: 'pending' })),
      });
    },

    async addApprover(issueKey, accountId) {
      const a = issue(issueKey).approvals.find((x) => x.finalDecision === 'pending');
      if (!a || a.approvers.some((p) => p.accountId === accountId)) return;
      const away = (state.kv?.['cover:away'] || []).find((w) => w.standInId === accountId);
      a.approvers.push({ accountId, displayName: name(accountId), decision: 'pending', covers: away?.accountId });
    },

    async pendingApprovals() {
      return Object.values(state.issues)
        .filter((i) => (i.approvals || []).some((a) => a.finalDecision === 'pending'))
        .map((i) => ({ issueKey: i.key, approvals: structuredClone(i.approvals) }));
    },

    async pendingFor(accountId) {
      return Object.values(state.issues)
        .filter((i) => (i.approvals || []).some((a) => a.finalDecision === 'pending' && a.approvers.some((p) => p.accountId === accountId && p.decision === 'pending')))
        .map((i) => ({ issueKey: i.key, summary: i.summary, requester: name(i.reporter), created: i.created }));
    },

    async getRequestStatus(issueKey) {
      const i = issue(issueKey);
      return {
        summary: i.summary,
        statusName: i.statusName,
        statusCategory: i.statusName === 'Approved' || i.statusName === 'Declined' ? 'done' : 'indeterminate',
        reporterId: i.reporter,
        reporterName: name(i.reporter),
        assigneeName: i.assignee ? name(i.assignee) : null,
        sla: (i.sla || []).map((s) => {
          const remainingMs = s.completed ? null : Date.parse(s.dueAt) - Date.now();
          return { name: s.name, remainingMs, breached: s.completed ? !!s.breached : remainingMs < 0, completed: !!s.completed, paused: !!s.paused };
        }),
        links: (i.links || []).map((k) => ({ key: k, summary: state.issues[k]?.summary || k, statusName: state.issues[k]?.statusName || '' })),
      };
    },

    async getAssets(issueKey) {
      const key = issue(issueKey).asset;
      const a = key && state.assets?.[key];
      return a ? [{ key, label: a.label, type: a.type, attributes: a.attributes }] : [];
    },

    async isRequester(issueKey, accountId) {
      return issue(issueKey).reporter === accountId;
    },

    async myRequests(accountId) {
      return Object.values(state.issues)
        .filter((i) => i.reporter === accountId)
        .map((i) => ({ issueKey: i.key, summary: i.summary, statusName: i.statusName, created: i.created }));
    },

    async findPeople(query) {
      const q = query.toLowerCase();
      return Object.entries(state.users)
        .filter(([, u]) => !q || u.displayName.toLowerCase().includes(q))
        .map(([accountId, u]) => ({ accountId, displayName: u.displayName }))
        .slice(0, 8);
    },

    async findApprovalRequestType() {
      return { serviceDeskId: '1', requestTypeId: '11', name: 'Request new equipment', hasDescription: true };
    },

    async raiseRequest({ summary }) {
      const n = Math.max(0, ...Object.keys(state.issues).filter((k) => k.startsWith('PUR-')).map((k) => Number(k.split('-')[1]))) + 1;
      const key = `PUR-${n}`;
      state.issues[key] = { key, summary, reporter: 'maya', assignee: null, statusName: 'Waiting for approval', created: now(), transitions: { Declined: ['Back to approval'] }, approvals: [{ id: 1, name: 'Waiting for approval', finalDecision: 'pending', completedDate: null, createdDate: now(), approvers: [] }] };
      return key;
    },

    async deleteRequest(issueKey) {
      issue(issueKey);
      delete state.issues[issueKey];
      state.comments = state.comments.filter((c) => c.issueKey !== issueKey);
    },

    async canSeeRequest(issueKey) {
      return !!state.issues[issueKey];
    },

    async canSeeProject(projectKey) {
      return projectKey !== 'SECRET';
    },

    async canAdminister(_projectKey, accountId) {
      return !!state.users[accountId]?.admin;
    },
  };
  return jsm;
}

export function createFakeConfluence({ state }) {
  state.pages ||= {};
  const page = (id) => {
    const p = state.pages[id];
    if (!p) throw Object.assign(new Error(`No page ${id}`), { status: 404 });
    return p;
  };
  return {
    async getPage(pageId) {
      const p = page(pageId);
      return { id: pageId, title: p.title, version: { number: p.versions.at(-1).number } };
    },
    async getVersions(pageId) {
      return page(pageId).versions.map((v) => ({ ...v, authorName: state.users[v.authorId]?.displayName || v.authorId }));
    },
    // Harness only: an edit, with or without a change note.
    async edit(pageId, authorId, message = '', at = new Date().toISOString()) {
      const p = page(pageId);
      p.versions.push({ number: p.versions.at(-1).number + 1, authorId, createdAt: at, message });
    },
  };
}

export function createMemoryStore(state) {
  state.decisions ||= {};
  state.settings ||= {};
  state.kv ||= {};
  return {
    async putDecision(row) { state.decisions[row.id] = structuredClone(row); },
    async claimDecision(row) {
      if (state.decisions[row.id]) return false;
      state.decisions[row.id] = structuredClone(row);
      return true;
    },
    async getDecision(id) { return state.decisions[id] ? structuredClone(state.decisions[id]) : null; },
    async deleteDecision(id) { delete state.decisions[id]; },
    async listDecisions({ issueKey, projectKey } = {}) {
      return Object.values(state.decisions)
        .filter((r) => (!issueKey || r.issueKey === issueKey) && (!projectKey || r.projectKey === projectKey))
        .map((r) => structuredClone(r));
    },
    async getSettings() { return structuredClone(state.settings); },
    async setSettings(s) { state.settings = structuredClone(s); },
    async get(key) { return key in state.kv ? structuredClone(state.kv[key]) : undefined; },
    async set(key, value) {
      if (value == null) throw new Error('Provided request body is invalid'); // as Forge storage does
      state.kv[key] = structuredClone(value);
    },
  };
}
