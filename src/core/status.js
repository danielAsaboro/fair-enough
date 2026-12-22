// What the requester can see about their own request: who has it, the SLA in plain words,
// linked work, who still has to approve, and every decision with its reason.
// JSM hides most of this from the portal; a project admin chooses what is shown.

// Linked work and Assets are read as the app, so they stay off until an admin turns them on.
export const PORTAL_DEFAULTS = { assignee: true, sla: true, links: false, assets: false };

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

export function slaWords(sla, nowMs = Date.now()) {
  if (sla.completed) return sla.breached ? 'Missed' : 'Met';
  if (sla.paused) return 'Paused';
  const left = sla.remainingMs;
  if (left == null) return '';
  if (left < 0) return `Overdue by ${span(-left)}`;
  return `${span(left)} left`;
}

function span(ms) {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MIN))} min`;
  if (ms < 48 * HOUR) return `${Math.round(ms / HOUR)} h`;
  return `${Math.round(ms / (24 * HOUR))} days`;
}

export function createStatus({ jsm, store, decisions }) {
  async function portalSettings(projectKey) {
    const all = (await store.getSettings()) || {};
    return { ...PORTAL_DEFAULTS, ...((all.portal || {})[projectKey] || {}) };
  }

  async function requestStatus({ issueKey, accountId }) {
    const projectKey = issueKey.split('-')[0];
    const [show, base, view] = await Promise.all([
      portalSettings(projectKey),
      jsm.getRequestStatus(issueKey, accountId).catch(() => null),
      decisions.requestView({ issueKey, accountId }),
    ]);
    const assets = show.assets ? await jsm.getAssets(issueKey).catch(() => []) : [];
    return {
      ...view,
      status: base
        ? {
            summary: base.summary,
            requesterFirst: (base.reporterName || '').split(' ')[0] || null,
            statusName: base.statusName,
            statusCategory: base.statusCategory,
            assigneeName: show.assignee ? base.assigneeName || null : undefined,
            sla: show.sla ? (base.sla || []).map((s) => ({ name: s.name, words: slaWords(s), breached: !!s.breached, completed: !!s.completed })).filter((s) => s.words && !/close/i.test(s.name)).sort((a, b) => /approv/i.test(b.name) - /approv/i.test(a.name)).slice(0, 2) : undefined,
            links: show.links ? base.links || [] : undefined,
          }
        : null,
      assets,
    };
  }

  // Every request the person raised, with the latest decision and reason on each, as CSV rows.
  async function myRequests({ accountId }) {
    const reqs = await jsm.myRequests(accountId);
    const out = [];
    for (const r of reqs) {
      const rows = (await store.listDecisions({ issueKey: r.issueKey })).sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
      const last = rows.at(-1);
      out.push({
        issueKey: r.issueKey,
        summary: r.summary,
        status: r.statusName,
        created: r.created,
        decision: last?.decision || '',
        approver: last?.approverName || '',
        reason: last ? last.reason || 'Reason owed' : '',
      });
    }
    return out;
  }

  return { requestStatus, myRequests, portalSettings };
}

export function myRequestsCsv(rows) {
  const cols = [['Request', 'issueKey'], ['Summary', 'summary'], ['Status', 'status'], ['Raised', 'created'], ['Decision', 'decision'], ['Approver', 'approver'], ['Reason', 'reason']];
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(([h]) => h).join(','), ...rows.map((r) => cols.map(([, k]) => cell(r[k])).join(','))].join('\r\n') + '\r\n';
}
