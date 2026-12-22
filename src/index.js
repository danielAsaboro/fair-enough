// Forge entry points.
import * as resolverPkg from '@forge/resolver';
import { createDecisions } from './core/decisions.js';
import { createTrail } from './core/trail.js';
import { createStatus } from './core/status.js';
import { createCover } from './core/cover.js';
import { createSignoff } from './core/signoff.js';
import { createSample } from './core/sample.js';
import { buildHandlers } from './handlers.js';
import { jsm, store, confluence, live } from './adapters/forge.js';

const decisions = createDecisions({ jsm, store, live });
const trail = createTrail({ store });
const status = createStatus({ jsm, store, decisions });
const cover = createCover({ jsm, store, live });
const signoff = createSignoff({ confluence, store, live });
const sample = createSample({ jsm, store });
const h = buildHandlers({ decisions, trail, status, cover, signoff, sample, jsm, store, live });

// Forge bundles this ESM app as CommonJS; take the class from whichever shape the package arrives in.
const Resolver = resolverPkg.default?.default ?? resolverPkg.default ?? resolverPkg;

// The same panel runs in the portal (extension.request) and in the agent issue view (extension.issue).
// Confluence modules carry the page as extension.content.
const ctxOf = (req) => {
  const ext = req.context?.extension || {};
  const issueKey = ext.request?.key || ext.issue?.key;
  return {
    accountId: req.context?.accountId,
    issueKey,
    projectKey: ext.project?.key || issueKey?.split('-')[0],
    pageId: ext.content?.id ? String(ext.content.id) : undefined,
  };
};

function resolverFor(defs, enrich) {
  const r = new Resolver();
  for (const [name, fn] of Object.entries(defs)) {
    r.define(name, async (req) => {
      const ctx = ctxOf(req);
      if (enrich) Object.assign(ctx, await enrich(name, ctx));
      return fn({ payload: req.payload || {}, ctx });
    });
  }
  return r.getDefinitions();
}

export const panelResolver = resolverFor(h.panel);
export const trailResolver = resolverFor(h.trail);
// Sign-offs record who signed by name, so the page resolver looks the signer up first.
export const pageResolver = resolverFor(h.page, async (name) => (name === 'signoff' ? { displayName: await confluence.currentUserName() } : {}));
export const onIssueUpdated = (event) => h.triggers.onIssueUpdated({ issueKey: event.issue?.key });
export const sweep = () => h.triggers.sweep();
export const whyDecidedAction = (payload) => h.actions['why-decided'](payload);
export const waitingOnMeAction = (payload) => h.actions['waiting-on-me'](payload);
export const declinesAction = (payload) => h.actions.declines(payload);
export const assetDecisionsAction = (payload) => h.actions['asset-decisions'](payload);
export const pageSignoffAction = (payload) => h.actions['page-signoff'](payload);

// The byline's text under a Confluence page title: signed off, changed since, or not signed off.
export const bylineProps = async (payload, context) => {
  const ext = payload?.extension || payload?.context?.extension || context?.extension || {};
  const pageId = ext.content?.id ? String(ext.content.id) : null;
  if (!pageId) return { title: 'Sign-off' };
  try {
    const b = await h.page.byline({ ctx: { pageId, accountId: null } });
    return { title: b.title || 'Sign-off', tooltip: 'Fair Enough' };
  } catch {
    return { title: 'Sign-off' };
  }
};
