// Forge entry points for the Bitbucket app.
import * as forgeApi from '@forge/api';
import * as kvsPkg from '@forge/kvs';
import * as resolverPkg from '@forge/resolver';
import { createPrReasons, PrError } from './core/pr.js';

const api = forgeApi.default?.asApp ? forgeApi.default : forgeApi;
const route = forgeApi.route ?? forgeApi.default?.route;
const kvs = kvsPkg.kvs ?? kvsPkg.default?.kvs ?? kvsPkg.default;
const Resolver = resolverPkg.default?.default ?? resolverPkg.default ?? resolverPkg;

async function json(res, what) {
  if (!res.ok) throw Object.assign(new Error(`${what} failed (${res.status})`), { status: res.status });
  return res.status === 204 ? null : res.json();
}

// asUser for anything a reviewer does; asApp for the merge check, which has no user.
const bbFor = (asUser) => {
  const as = () => (asUser ? api.asUser() : api.asApp());
  const base = (r) => route`/2.0/repositories/${r.workspaceUuid}/${r.repoUuid}/pullrequests/${r.prId}`;
  return {
    getPullRequest: async (r) => json(await as().requestBitbucket(base(r)), 'read pull request'),
    setVerdict: async (r, state) => {
      const path = state === 'approved'
        ? route`/2.0/repositories/${r.workspaceUuid}/${r.repoUuid}/pullrequests/${r.prId}/approve`
        : route`/2.0/repositories/${r.workspaceUuid}/${r.repoUuid}/pullrequests/${r.prId}/request-changes`;
      await json(await as().requestBitbucket(path, { method: 'POST' }), 'give verdict');
    },
    comment: async (r, text) => {
      await json(await as().requestBitbucket(route`/2.0/repositories/${r.workspaceUuid}/${r.repoUuid}/pullrequests/${r.prId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: { raw: text } }),
      }), 'comment');
    },
  };
};
const store = { get: async (k) => (await kvs.get(k)) ?? undefined, set: (k, v) => kvs.set(k, v) };

const MESSAGES = {
  REASON_REQUIRED: 'Give a reason of at least ten characters.',
  REASON_TOO_LONG: 'Keep the reason under 2,000 characters.',
  OWN_PR: 'You opened this pull request, so you can’t approve it.',
  NO_VERDICT: 'You haven’t approved or requested changes on this pull request.',
  BAD_DECISION: 'Choose approve or request changes.',
};

function refOf(context) {
  const ext = context?.extension || {};
  return {
    workspaceUuid: ext.workspace?.uuid || context?.workspaceId || ext.repository?.workspace?.uuid,
    repoUuid: ext.repository?.uuid,
    prId: ext.pullRequest?.id,
  };
}

async function me() {
  const u = await json(await api.asUser().requestBitbucket(route`/2.0/user`), 'read user');
  return { uuid: u.uuid, name: u.display_name };
}

const guarded = (fn) => async (req) => {
  try {
    return await fn(req);
  } catch (e) {
    if (e instanceof PrError) return { error: { code: e.code, message: MESSAGES[e.code] || e.code } };
    throw e;
  }
};

const r = new Resolver();
r.define('load', guarded(async ({ context }) => createPrReasons({ bb: bbFor(true), store }).view(refOf(context), (await me()).uuid)));
r.define('decide', guarded(async ({ payload, context }) => {
  const ref = refOf(context);
  const who = await me();
  const svc = createPrReasons({ bb: bbFor(true), store });
  await svc.decide(ref, { ...who, verdict: payload.verdict, reason: payload.reason });
  return svc.view(ref, who.uuid);
}));
r.define('explain', guarded(async ({ payload, context }) => {
  const ref = refOf(context);
  const who = await me();
  const svc = createPrReasons({ bb: bbFor(true), store });
  await svc.explain(ref, { ...who, reason: payload.reason });
  return svc.view(ref, who.uuid);
}));
export const prResolver = r.getDefinitions();

// bitbucket:mergeCheck: the event names the pull request by id and the workspace and repository by uuid.
export const mergeCheck = async (event) => createPrReasons({ bb: bbFor(false), store }).check({
  workspaceUuid: event.workspace?.uuid,
  repoUuid: event.repository?.uuid,
  prId: event.pullrequest?.id,
});
