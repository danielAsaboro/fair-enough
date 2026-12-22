// Confluence: every sign-off carries a reason, and every edit since the last sign-off carries
// one too. An edit saved without a change note is "reason owed" by the person who made it.
// Ports: confluence (getPage, getVersions), store (get/set), now, live.
import { checkReason } from './reason.js';
import { DecisionError } from './decisions.js';

const KEY = (pageId) => `page:${pageId}`;
const SAME_EDIT = 10 * 60 * 1000;
const VERB = { approve: 'approved', reject: 'rejected' };

export function createSignoff({ confluence, store, now = () => new Date().toISOString(), live = { publish: async () => {} } }) {
  const load = async (pageId) => (await store.get(KEY(pageId))) || { signoffs: [], editReasons: {} };

  async function view({ pageId, accountId }) {
    const [page, rec] = await Promise.all([confluence.getPage(pageId), load(pageId)]);
    const last = rec.signoffs.at(-1) || null;
    // The first sign-off sets the baseline: a page's old history, often by people long gone, is
    // never owed. From then on every edit needs its reason.
    const versions = last
      ? (await confluence.getVersions(pageId)).filter((v) => v.number > last.version).sort((a, b) => b.number - a.number)
      : [];
    const saves = versions.map((v) => {
      const given = rec.editReasons[v.number];
      const reason = (v.message || '').trim() || given?.reason || null;
      return { number: v.number, authorId: v.authorId, authorName: v.authorName, at: v.createdAt, reason, source: (v.message || '').trim() ? 'note' : given ? 'later' : null };
    });
    // Confluence can save one edit as several versions moments apart. An unexplained save belongs
    // to the same person's next save, if that came within ten minutes: one edit, one reason.
    const edits = saves.filter((e, i) => {
      const next = saves[i - 1];
      return e.reason || !next || next.authorId !== e.authorId || Date.parse(next.at) - Date.parse(e.at) > SAME_EDIT;
    });
    return {
      pageId,
      title: page.title,
      version: page.version.number,
      lastSignoff: last,
      signoffs: [...rec.signoffs].reverse(),
      edits,
      changedSince: !!last && page.version.number > last.version,
      owed: edits.filter((e) => !e.reason).length,
      iOwe: edits.filter((e) => !e.reason && e.authorId === accountId).map((e) => e.number),
    };
  }

  // Sign off the current version, with a reason. Refused while any edit since the last
  // sign-off is still unexplained, so a sign-off never covers a change nobody explained.
  async function signoff({ pageId, accountId, displayName, decision, reason }) {
    if (!VERB[decision]) throw new DecisionError('BAD_DECISION');
    const checked = checkReason(reason);
    if (!checked.ok) throw new DecisionError(checked.code);
    const v = await view({ pageId, accountId });
    if (v.owed > 0) throw new DecisionError('EDITS_UNEXPLAINED');
    if (v.lastSignoff?.version === v.version) throw new DecisionError('ALREADY_SIGNED');
    const rec = await load(pageId);
    const row = { version: v.version, accountId, displayName, decision: VERB[decision], reason: checked.reason, at: now() };
    rec.signoffs.push(row);
    await store.set(KEY(pageId), rec);
    await live.publish(`page-${pageId}`, { type: 'signoff' });
    return row;
  }

  // The editor of a version explains it afterwards. Only the person who made the edit can.
  async function explain({ pageId, accountId, version, reason }) {
    const checked = checkReason(reason);
    if (!checked.ok) throw new DecisionError(checked.code);
    const v = await view({ pageId, accountId });
    const e = v.edits.find((x) => x.number === Number(version));
    if (!e || e.reason) throw new DecisionError('NOTHING_OWED');
    if (e.authorId !== accountId) throw new DecisionError('NOT_EDITOR');
    const rec = await load(pageId);
    rec.editReasons[e.number] = { reason: checked.reason, accountId, at: now() };
    await store.set(KEY(pageId), rec);
    await live.publish(`page-${pageId}`, { type: 'explained' });
    return e.number;
  }

  // The one-line byline: what a reader sees under the title.
  async function byline({ pageId, accountId }) {
    const v = await view({ pageId, accountId });
    if (!v.lastSignoff) return { title: 'Not signed off', state: 'none' };
    const s = v.lastSignoff;
    if (v.changedSince) return { title: `Changed since sign-off · ${v.edits.length} edit${v.edits.length === 1 ? '' : 's'}`, state: 'changed' };
    return { title: `${s.decision === 'approved' ? 'Signed off' : 'Rejected'} by ${s.displayName}`, state: s.decision };
  }

  const canSeePage = async (pageId) => (confluence.canSeePage ? confluence.canSeePage(pageId) : true);

  return { view, signoff, explain, byline, canSeePage };
}
