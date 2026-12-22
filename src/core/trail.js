// The trail: every decision in a project, filtered, counted and exported.

export function filterRows(rows, { decision, missingOnly, from, to, assetKey } = {}) {
  return rows
    .filter((r) => !decision || r.decision === decision)
    .filter((r) => !assetKey || r.assetKey === assetKey)
    .filter((r) => !missingOnly || !r.reason)
    .filter((r) => !from || r.decidedAt >= from)
    .filter((r) => !to || r.decidedAt.slice(0, 10) <= to.slice(0, 10))
    .sort((a, b) => b.decidedAt.localeCompare(a.decidedAt));
}

export function counts(rows) {
  const withReason = rows.filter((r) => r.reason).length;
  return { total: rows.length, withReason, owed: rows.length - withReason };
}

const COLUMNS = [
  ['Request', 'issueKey'],
  ['Decision', 'decision'],
  ['Approver', 'approverName'],
  ['Reason', 'reason'],
  ['Decided', 'decidedAt'],
  ['Reason given', 'reasonAt'],
  ['Made with', 'via'],
  ['Approval step', 'approvalName'],
  ['Asset', 'assetLabel'],
  ['Photo', 'evidence'],
];

// Cells that start with = + - @ are prefixed so a spreadsheet never runs them as formulas.
function cell(value) {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows) {
  const lines = [COLUMNS.map(([h]) => h).join(',')];
  for (const r of rows) lines.push(COLUMNS.map(([, k]) => cell(r[k])).join(','));
  return lines.join('\r\n') + '\r\n';
}

export function createTrail({ store }) {
  async function load({ projectKey, filter }) {
    const all = await store.listDecisions({ projectKey });
    const rows = filterRows(all, filter);
    return { rows, counts: counts(all), shown: rows.length };
  }

  // The three questions an outside agent can ask.
  async function whyDecided({ issueKey }) {
    const rows = (await store.listDecisions({ issueKey })).sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
    return {
      issueKey,
      decisions: rows.map((r) => ({
        decision: r.decision,
        approver: r.approverName,
        decidedAt: r.decidedAt,
        reason: r.reason || null,
        reasonOwed: !r.reason,
      })),
    };
  }

  async function declines({ projectKey, from, to }) {
    const rows = filterRows(await store.listDecisions({ projectKey }), { decision: 'declined', from, to });
    return {
      projectKey,
      from: from || null,
      to: to || null,
      ...counts(rows),
      declines: rows.map((r) => ({ issueKey: r.issueKey, approver: r.approverName, decidedAt: r.decidedAt, reason: r.reason || null })),
    };
  }

  async function byAsset({ projectKey, assetKey }) {
    const rows = filterRows(await store.listDecisions({ projectKey }), { assetKey });
    return {
      projectKey,
      assetKey,
      asset: rows[0]?.assetLabel || null,
      ...counts(rows),
      decisions: rows.map((r) => ({ issueKey: r.issueKey, decision: r.decision, approver: r.approverName, decidedAt: r.decidedAt, reason: r.reason || null })),
    };
  }

  return { load, whyDecided, declines, byAsset };
}
