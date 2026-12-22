// Resolver, trigger and action handlers, written against ports so the local harness and Forge
// run the same code. `ctx` is { accountId, displayName, issueKey, projectKey, pageId }.
import { DecisionError } from './core/decisions.js';
import { myRequestsCsv } from './core/status.js';

const MESSAGES = {
  REASON_REQUIRED: 'Give a reason of at least ten characters.',
  REASON_TOO_LONG: 'Keep the reason under 2,000 characters.',
  QUESTION_REQUIRED: 'Write the question first: at least ten characters.',
  ANSWER_REQUIRED: 'Write the answer first: at least ten characters.',
  NOT_PENDING_APPROVER: 'This request is not waiting on you.',
  NOT_REQUESTER: 'Only the person who raised this request can answer.',
  NO_OPEN_QUESTION: 'That question has already been answered.',
  NOTHING_OWED: 'No reason is owed here.',
  NOT_EDITOR: 'Only the person who made this edit can explain it.',
  EDITS_UNEXPLAINED: 'Every edit since the last sign-off needs a reason first.',
  ALREADY_SIGNED: 'This version already has a sign-off.',
  BAD_DECISION: 'Choose approve or decline.',
  BAD_STAND_IN: 'Pick someone else to stand in.',
  BAD_DATES: 'Pick a start and an end date, in order.',
  NOT_ADMIN: 'Only a project admin can change this.',
  NO_ACCESS: 'You don’t have access to this.',
  SAMPLE_LOADED: 'The sample is already loaded.',
};

// Anything Jira or Confluence refused becomes a plain sentence; the detail goes to the logs.
function plain(e) {
  if (e?.status === 401 || e?.status === 403) return 'Jira didn’t allow this. You may not have permission on this request.';
  if (e?.status === 404) return 'This request or page couldn’t be found.';
  return 'Something went wrong. Try again in a moment.';
}

// Resolvers return { error } instead of throwing, so the screen can show the message in place.
const guarded = (fn) => async (args) => {
  try {
    return await fn(args);
  } catch (e) {
    if (e instanceof DecisionError) return { error: { code: e.code, message: MESSAGES[e.code] || e.code } };
    console.error('fair-enough', e?.status || '', e?.message || e);
    return { error: { code: 'FAILED', message: plain(e) } };
  }
};

// Agent tools answer only for what the calling user can already open themselves.
const allowed = (check, fn) => async (input) => {
  const ok = await check(input).catch(() => false);
  if (!ok) return { error: MESSAGES.NO_ACCESS };
  return fn(input);
};

export function buildHandlers({ decisions, trail, status, cover, signoff, sample, jsm, store, live }) {
  async function panelView({ ctx }) {
    const [view, questions, covered, away] = await Promise.all([
      status.requestStatus({ issueKey: ctx.issueKey, accountId: ctx.accountId }),
      cover.questions(ctx.issueKey),
      cover.coverFor(ctx.issueKey),
      cover.myAway({ accountId: ctx.accountId }),
    ]);
    const isRequester = await jsm.isRequester(ctx.issueKey, ctx.accountId).catch(() => false);
    return { ...view, questions, covered, away, isRequester };
  }

  const panel = {
    // A stand-in that can't be added must never stop the panel from opening; the hourly check retries.
    load: guarded(async (args) => {
      await cover.addStandIns([args.ctx.issueKey]).catch((e) => console.error('stand-in on open', e.message));
      return panelView(args);
    }),
    decide: guarded(async (args) => {
      const { payload, ctx } = args;
      await decisions.decide({ issueKey: ctx.issueKey, accountId: ctx.accountId, decision: payload.decision, reason: payload.reason, evidence: payload.evidence, spoken: payload.spoken });
      return panelView(args);
    }),
    giveReason: guarded(async (args) => {
      const { payload, ctx } = args;
      await decisions.giveReason({ issueKey: ctx.issueKey, accountId: ctx.accountId, reason: payload.reason, evidence: payload.evidence, spoken: payload.spoken });
      return panelView(args);
    }),
    ask: guarded(async (args) => {
      const view = await panelView(args);
      await cover.ask({ issueKey: args.ctx.issueKey, accountId: args.ctx.accountId, displayName: view.viewerName, text: args.payload.text });
      return panelView(args);
    }),
    answer: guarded(async (args) => {
      await cover.answer({ issueKey: args.ctx.issueKey, accountId: args.ctx.accountId, questionId: args.payload.questionId, text: args.payload.text });
      return panelView(args);
    }),
    setAway: guarded(async (args) => {
      const { payload, ctx } = args;
      await cover.setAway({ accountId: ctx.accountId, displayName: payload.displayName, standInId: payload.standInId, standInName: payload.standInName, from: payload.from, to: payload.to });
      await jsm.pendingFor(ctx.accountId)
        .then((mine) => cover.addStandIns([...new Set([ctx.issueKey, ...mine.slice(0, 15).map((r) => r.issueKey)])]))
        .catch((e) => console.error('stand-in on save', e.message));
      return panelView(args);
    }),
    clearAway: guarded(async (args) => {
      await cover.clearAway({ accountId: args.ctx.accountId });
      return panelView(args);
    }),
    people: guarded(({ payload }) => jsm.findPeople(String(payload.query || '').slice(0, 60))),
    myRequestsCsv: guarded(async ({ ctx }) => ({ csv: myRequestsCsv(await status.myRequests({ accountId: ctx.accountId })) })),
    liveToken: guarded(({ ctx }) => live.token(ctx.issueKey)),
  };

  async function canAdmin(ctx) {
    return jsm.canAdminister(ctx.projectKey, ctx.accountId);
  }

  const trailPage = {
    load: guarded(async ({ payload, ctx }) => {
      const all = (await store.getSettings()) || {};
      return {
        ...(await trail.load({ projectKey: ctx.projectKey, filter: payload?.filter })),
        settings: await decisions.settings(),
        portal: await status.portalSettings(ctx.projectKey),
        cover: { reminderHours: 24, ...(all.cover || {}) },
        canAdminister: await canAdmin(ctx),
        sample: await sample.state(ctx.projectKey),
      };
    }),
    saveSettings: guarded(async ({ payload, ctx }) => {
      if (!(await canAdmin(ctx))) throw new DecisionError('NOT_ADMIN');
      const all = (await store.getSettings()) || {};
      const portal = { ...(all.portal || {}) };
      if (payload.portal) portal[ctx.projectKey] = Object.fromEntries(['assignee', 'sla', 'links', 'assets'].map((k) => [k, !!payload.portal[k]]));
      const hours = Math.min(24 * 14, Math.max(1, Math.round(Number(payload.reminderHours) || 24)));
      const next = {
        ...all,
        sendBack: !!payload.sendBack,
        sendBackTransition: String(payload.sendBackTransition || '').trim().slice(0, 100),
        portal,
        cover: { reminderHours: hours },
      };
      await store.setSettings(next);
      return { sendBack: next.sendBack, sendBackTransition: next.sendBackTransition, portal: portal[ctx.projectKey], cover: next.cover };
    }),
    loadSample: guarded(async ({ ctx }) => {
      if (!(await canAdmin(ctx))) throw new DecisionError('NOT_ADMIN');
      return sample.load({ projectKey: ctx.projectKey, accountId: ctx.accountId });
    }),
    removeSample: guarded(async ({ ctx }) => {
      if (!(await canAdmin(ctx))) throw new DecisionError('NOT_ADMIN');
      return sample.remove({ projectKey: ctx.projectKey });
    }),
    liveToken: guarded(({ ctx }) => live.token(`project-${ctx.projectKey}`)),
  };

  const page = {
    load: guarded(({ ctx }) => signoff.view({ pageId: ctx.pageId, accountId: ctx.accountId })),
    byline: guarded(({ ctx }) => signoff.byline({ pageId: ctx.pageId, accountId: ctx.accountId })),
    signoff: guarded(async ({ payload, ctx }) => {
      await signoff.signoff({ pageId: ctx.pageId, accountId: ctx.accountId, displayName: ctx.displayName || payload.displayName || '', decision: payload.decision, reason: payload.reason });
      return signoff.view({ pageId: ctx.pageId, accountId: ctx.accountId });
    }),
    explain: guarded(async ({ payload, ctx }) => {
      await signoff.explain({ pageId: ctx.pageId, accountId: ctx.accountId, version: payload.version, reason: payload.reason });
      return signoff.view({ pageId: ctx.pageId, accountId: ctx.accountId });
    }),
    liveToken: guarded(({ ctx }) => live.token(`page-${ctx.pageId}`)),
  };

  const triggers = {
    onIssueUpdated: (event) => decisions.onIssueUpdated({ issueKey: event.issueKey }),
    sweep: () => cover.sweep(),
  };

  // Read-only tools for Rovo and outside agents (rovo:mcp). Each takes plain inputs.
  const actions = {
    'why-decided': allowed(({ issueKey }) => jsm.canSeeRequest(String(issueKey || '').toUpperCase()), ({ issueKey }) => trail.whyDecided({ issueKey: String(issueKey || '').toUpperCase() })),
    'waiting-on-me': async ({ accountId }) => ({ waiting: await jsm.pendingFor(accountId) }),
    'declines': allowed(({ projectKey }) => jsm.canSeeProject(String(projectKey || '').toUpperCase()), ({ projectKey, from, to }) => trail.declines({ projectKey: String(projectKey || '').toUpperCase(), from, to })),
    'asset-decisions': allowed(({ projectKey }) => jsm.canSeeProject(String(projectKey || '').toUpperCase()), ({ projectKey, assetKey }) => trail.byAsset({ projectKey: String(projectKey || '').toUpperCase(), assetKey: String(assetKey || '').toUpperCase() })),
    'page-signoff': allowed(({ pageId }) => signoff.canSeePage(String(pageId || '')), ({ pageId }) => signoff.view({ pageId: String(pageId || ''), accountId: null }).then((v) => ({
      title: v.title, version: v.version, lastSignoff: v.lastSignoff, changedSinceSignoff: v.changedSince,
      editsSinceSignoff: v.edits.map((e) => ({ version: e.number, by: e.authorName, at: e.at, reason: e.reason, reasonOwed: !e.reason })),
    }))),
  };

  return { panel, trail: trailPage, page, triggers, actions };
}
