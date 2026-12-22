// Local harness: the real Fair Enough handlers and screens, with Jira Service Management and the
// ledger store faked in memory. Nothing here talks to Atlassian.
//   npm run dev  →  http://localhost:5630/

import http from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDecisions } from '../src/core/decisions.js';
import { createTrail } from '../src/core/trail.js';
import { createStatus } from '../src/core/status.js';
import { createCover } from '../src/core/cover.js';
import { createSignoff } from '../src/core/signoff.js';
import { createSample } from '../src/core/sample.js';
import { buildHandlers } from '../src/handlers.js';
import { createFakeJsm, createMemoryStore, createFakeConfluence } from './fake-jsm.mjs';
import { seed } from './seed.mjs';
import { createPrReasons } from '../bitbucket/src/core/pr.js';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5630);
const DATA = join(here, '.data');
const STATE_FILE = join(DATA, 'state.json');
mkdirSync(DATA, { recursive: true });

const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : seed({});
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));

// Realtime stand-in: server-sent events, one stream per channel.
const streams = new Map();
const channelName = (key) => `fair-enough-${String(key).replace(/[^A-Za-z0-9-]/g, '-')}`;
function emit(channel, event) {
  for (const res of streams.get(channel) || []) res.write(`data: ${JSON.stringify(event)}\n\n`);
}
const live = {
  async publish(key, event) {
    emit(channelName(key), event);
    if (/^[A-Z][A-Z0-9]+-\d+$/.test(key)) emit(channelName(`project-${key.split('-')[0]}`), event);
  },
  async token(key) { return { token: 'dev', channel: channelName(key) }; },
};

let decisions;
const jsm = createFakeJsm({ state, onChange: (e) => decisions.onIssueUpdated(e).then(save) });
const store = createMemoryStore(state);
const confluence = createFakeConfluence({ state });
decisions = createDecisions({ jsm, store, live });
const trail = createTrail({ store });
const status = createStatus({ jsm, store, decisions });
const cover = createCover({ jsm, store, live });
const signoff = createSignoff({ confluence, store, live });
const sample = createSample({ jsm, store });
const handlers = buildHandlers({ decisions, trail, status, cover, signoff, sample, jsm, store, live });
save();

// Bitbucket stand-in: one pull request, reviewers in state.pr.participants.
const BB_UUID = { ada: '{ada}', ben: '{ben}', jon: '{jon}', maya: '{maya}', sam: '{sam}', kofi: '{kofi}' };
function prSeed() {
  return {
    title: 'Retry card payments on gateway timeout',
    author: { uuid: '{jon}', display_name: 'Jon Reyes' },
    participants: [
      { user: { uuid: '{ada}', display_name: 'Ada Obi' }, role: 'REVIEWER', approved: false, state: null },
      { user: { uuid: '{ben}', display_name: 'Ben Carter' }, role: 'REVIEWER', approved: true, state: 'approved' },
    ],
    comments: [],
  };
}
state.pr ||= prSeed();
const prKv = { get: async (k) => (state.kv[k] === undefined ? undefined : structuredClone(state.kv[k])), set: async (k, v) => { state.kv[k] = structuredClone(v); } };
const bbAs = (as) => ({
  getPullRequest: async () => structuredClone(state.pr),
  setVerdict: async (_r, st) => {
    let p = state.pr.participants.find((x) => x.user.uuid === BB_UUID[as]);
    if (!p) state.pr.participants.push((p = { user: { uuid: BB_UUID[as], display_name: name(as) }, role: 'PARTICIPANT' }));
    p.state = st;
    p.approved = st === 'approved';
  },
  comment: async (_r, text) => { state.pr.comments.push({ by: name(as), text, at: new Date().toISOString() }); },
});
const PR_REF = { workspaceUuid: '{ws}', repoUuid: '{repo}', prId: 7 };

async function body(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

function send(res, status, data, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const name = (id) => state.users[id]?.displayName || id;
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const SHELL = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--text:#172b4d;--subtle:#626f86;--bg:#fff;--sunken:#f7f8f9;--border:#dcdfe4;--link:#0c66e4}
@media (prefers-color-scheme:dark){:root{--text:#c7d1db;--subtle:#8c9bab;--bg:#1d2125;--sunken:#161a1d;--border:#38414a;--link:#579dff}}
*{box-sizing:border-box}body{margin:0;font:14px/20px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--text);background:var(--bg)}
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
header{display:flex;gap:16px;align-items:center;padding:12px 24px;border-bottom:1px solid var(--border)}
header b{margin-right:auto}header select{font:inherit;padding:4px 8px;border:1px solid var(--border);border-radius:4px;background:var(--bg);color:var(--text)}
main{max-width:880px;margin:0 auto;padding:24px}
h1{font-size:24px;line-height:28px;margin:0 0 8px}h2{font-size:12px;line-height:16px;margin:32px 0 8px;color:var(--subtle);font-weight:600}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid var(--border);vertical-align:top}th{color:var(--subtle);font-size:12px;font-weight:600}
.lozenge{display:inline-block;padding:0 6px;border-radius:3px;font-size:12px;font-weight:600;background:var(--sunken);border:1px solid var(--border)}
.native{display:flex;gap:8px;margin:16px 0}.native button{font:inherit;padding:6px 12px;border-radius:4px;border:1px solid var(--border);background:var(--sunken);color:var(--text);cursor:pointer}
iframe{width:100%;border:1px solid var(--border);border-radius:8px;min-height:120px;background:var(--bg)}
.comment{padding:12px 0;border-bottom:1px solid var(--border)}.comment small{color:var(--subtle)}
.standin{color:var(--subtle);font-size:12px;margin:0 0 16px}
</style>`;

function header(as, here) {
  const options = Object.keys(state.users).map((id) => `<option value="${id}"${id === as ? ' selected' : ''}>${esc(name(id))}</option>`).join('');
  return `<header><b>Purchases</b><a href="/?as=${as}">Requests</a><a href="/trail/?project=PUR&as=${as}" target="_top">Decision trail</a><a href="/wiki/?page=100&as=${as}">Policy page</a><a href="/pull-request/?as=${as}">Pull request</a>
<select aria-label="Signed in as" onchange="const u=new URL(location.href);u.searchParams.set('as',this.value);location.href=u">${options}</select></header>`;
}

function indexPage(as) {
  const rows = Object.values(state.issues).sort((a, b) => Number(b.key.split('-')[1]) - Number(a.key.split('-')[1])).map((i) => {
    const waiting = (i.approvals.at(-1)?.approvers || []).filter((p) => p.decision === 'pending').map((p) => p.displayName).join(', ');
    return `<tr><td><a href="/request/?issue=${i.key}&as=${as}">${i.key}</a></td><td>${esc(i.summary)}</td><td>${esc(name(i.reporter))}</td><td><span class="lozenge">${esc(i.statusName)}</span></td><td>${esc(waiting)}</td></tr>`;
  }).join('');
  return `${SHELL}<title>Purchases</title>${header(as)}<main><p class="standin">Local stand-in for a Jira Service Management portal</p>
<table><tr><th>Request</th><th>Summary</th><th>Requester</th><th>Status</th><th>Waiting on</th></tr>${rows}</table></main>`;
}

function requestPage(key, as) {
  const i = state.issues[key];
  if (!i) return `${SHELL}${header(as)}<main><p>No request ${esc(key)}</p></main>`;
  const open = i.approvals.find((a) => a.finalDecision === 'pending' && a.approvers.some((p) => p.accountId === as && p.decision === 'pending'));
  const native = open ? `<div class="native"><button onclick="native('approve')">Approve</button><button onclick="native('decline')">Decline</button></div>` : '';
  const comments = state.comments.filter((c) => c.issueKey === key).map((c) => `<div class="comment"><small>${esc(c.author)} · ${day(c.at)}</small><div>${esc(c.body)}</div></div>`).join('');
  return `${SHELL}<title>${esc(key)}</title>${header(as)}<main><p class="standin">Local stand-in for a Jira Service Management request page</p>
<h1>${esc(i.summary)}</h1><p>${esc(key)} · raised by ${esc(name(i.reporter))} · <span class="lozenge">${esc(i.statusName)}</span></p>
${native ? `<h2>Jira's own approval buttons</h2>${native}` : ''}
<h2>Fair Enough</h2><iframe id="panel" title="Fair Enough" allow="microphone; camera" src="/panel/?issue=${esc(key)}&as=${esc(as)}"></iframe>
${(i.attachments || []).length ? `<h2>Attachments</h2>${i.attachments.map((a) => `<p>${esc(a.name)} <small>· ${esc(name(a.by))}</small></p>`).join('')}` : ''}
<h2>Activity</h2>${comments || '<p>No comments</p>'}</main>
<script>
function native(decision){fetch('/api/dev/native',{method:'POST',body:JSON.stringify({key:'${esc(key)}',decision,as:'${esc(as)}'})}).then(()=>setTimeout(()=>location.reload(),150))}
addEventListener('message',(e)=>{if(e.origin!==location.origin)return;if(e.data?.type==='fair-enough:height')document.getElementById('panel').style.height=e.data.height+'px';if(e.data?.type==='fair-enough:changed')setTimeout(()=>location.reload(),200)});
</script>`;
}

// Stand-in Confluence page: the byline under the title opens the sign-off sheet.
async function wikiPage(pageId, as) {
  const p = state.pages[pageId];
  if (!p) return `${SHELL}${header(as)}<main><p>No page ${esc(pageId)}</p></main>`;
  const b = await signoff.byline({ pageId, accountId: as });
  return `${SHELL}<title>${esc(p.title)}</title>${header(as)}<main><p class="standin">Local stand-in for a Confluence page</p>
<h1>${esc(p.title)}</h1>
<p><small>Owned by ${esc(name(p.versions[0].authorId))} · v${p.versions.at(-1).number}</small> · <button class="byline" onclick="document.getElementById('sheet').hidden=!document.getElementById('sheet').hidden">${esc(b.title)}</button></p>
<div id="sheet" ${url_open(as)}><iframe id="panel" title="Fair Enough sign-off" src="/page/?page=${esc(pageId)}&as=${esc(as)}"></iframe></div>
<h2>Edit this page as ${esc(name(as))}</h2>
<form class="native" onsubmit="event.preventDefault();fetch('/api/dev/edit',{method:'POST',body:JSON.stringify({pageId:'${esc(pageId)}',as:'${esc(as)}',message:this.m.value})}).then(()=>location.reload())">
<input name="m" placeholder="Change note (optional)" style="flex:1;font:inherit;padding:6px 8px;border:1px solid var(--border);border-radius:4px;background:var(--bg);color:var(--text)"><button>Publish edit</button></form>
<script>addEventListener('message',(e)=>{if(e.origin!==location.origin)return;if(e.data?.type==='fair-enough:height')document.getElementById('panel').style.height=e.data.height+'px';if(e.data?.type==='fair-enough:changed')setTimeout(()=>location.reload(),300)});</script>
<style>.byline{font:inherit;font-size:12px;border:1px solid var(--border);border-radius:12px;padding:2px 10px;background:var(--sunken);color:var(--text);cursor:pointer}</style></main>`;
}
const url_open = () => '';

process.env.DEV_BRIDGE = '1';
const { createServer: createVite } = await import(pathToFileURL(join(here, '../static/ui/node_modules/vite/dist/node/index.js')).href);
const vite = await createVite({
  configFile: join(here, '../static/ui/vite.config.js'),
  root: join(here, '../static/ui'),
  server: { middlewareMode: true, hmr: { port: PORT + 1 } },
  appType: 'mpa',
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const as = state.users[url.searchParams.get('as')] ? url.searchParams.get('as') : 'maya';
  try {
    const pm = url.pathname.match(/^\/api\/invoke\/pr\/(load|decide|explain)$/);
    if (pm && req.method === 'POST') {
      const { payload, context } = await body(req);
      const who = context?.accountId || 'ada';
      const svc = createPrReasons({ bb: bbAs(who), store: prKv });
      try {
        if (pm[1] === 'decide') await svc.decide(PR_REF, { uuid: BB_UUID[who], name: name(who), verdict: payload.verdict, reason: payload.reason });
        if (pm[1] === 'explain') await svc.explain(PR_REF, { uuid: BB_UUID[who], name: name(who), reason: payload.reason });
      } catch (e) {
        if (e.code) return send(res, 200, { error: { code: e.code, message: e.code === 'OWN_PR' ? 'You opened this pull request, so you can’t approve it.' : 'Give a reason of at least ten characters.' } });
        throw e;
      }
      const v = await svc.view(PR_REF, BB_UUID[who]);
      save();
      return send(res, 200, v);
    }
    if (url.pathname === '/api/dev/bb-native' && req.method === 'POST') {
      const { as: who, verdict } = await body(req);
      await bbAs(who).setVerdict(PR_REF, verdict === 'approve' ? 'approved' : 'changes_requested');
      save();
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/pull-request/') {
      const check = await createPrReasons({ bb: bbAs(as), store: prKv }).check(PR_REF);
      const p = state.pr;
      return send(res, 200, `${SHELL}<title>Pull request #7</title>${header(as)}<main><p class="standin">Local stand-in for a Bitbucket pull request</p>
<h1>#7 ${esc(p.title)}</h1><p>by ${esc(p.author.display_name)} · Merge check: <b>${check.success ? 'passed' : 'failed'}</b> · ${esc(check.message)}</p>
<h2>Bitbucket's own buttons</h2><div class="native"><button onclick="nb('approve')">Approve</button><button onclick="nb('changes')">Request changes</button></div>
<h2>Fair Enough</h2><iframe id="panel" title="Fair Enough" src="/pr/?as=${esc(as)}"></iframe>
<h2>Comments</h2>${p.comments.map((c) => `<div class="comment"><small>${esc(c.by)}</small><div>${esc(c.text)}</div></div>`).join('') || '<p>None</p>'}</main>
<script>function nb(v){fetch('/api/dev/bb-native',{method:'POST',body:JSON.stringify({as:'${esc(as)}',verdict:v})}).then(()=>location.reload())}
addEventListener('message',(e)=>{if(e.origin!==location.origin)return;if(e.data?.type==='fair-enough:height')document.getElementById('panel').style.height=e.data.height+'px';if(e.data?.type==='fair-enough:changed')setTimeout(()=>location.reload(),200)});</script>`, 'text/html; charset=utf-8');
    }
    const m = url.pathname.match(/^\/api\/invoke\/(panel|trail|page)\/(\w+)$/);
    if (m && req.method === 'POST') {
      const fn = handlers[m[1]]?.[m[2]];
      if (!fn) return send(res, 404, { error: `no resolver ${m[1]}.${m[2]}` });
      const { payload, context } = await body(req);
      const ctx = {
        accountId: context?.accountId,
        displayName: name(context?.accountId),
        issueKey: context?.extension?.request?.key,
        projectKey: context?.extension?.project?.key,
        pageId: context?.extension?.content?.id,
      };
      const result = await fn({ payload: payload || {}, ctx });
      save();
      return send(res, 200, result ?? null);
    }
    if (url.pathname === '/api/dev/native' && req.method === 'POST') {
      const { key, decision, as: who } = await body(req);
      const open = state.issues[key]?.approvals.find((a) => a.finalDecision === 'pending');
      await jsm.answerApproval(key, open?.id, decision, who);
      save();
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/events') {
      const channel = url.searchParams.get('channel') || '';
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(': ok\n\n');
      if (!streams.has(channel)) streams.set(channel, new Set());
      streams.get(channel).add(res);
      req.on('close', () => streams.get(channel)?.delete(res));
      return;
    }
    // Stand-in for JSM's attachment flow (photo evidence).
    const j = url.pathname.match(/^\/api\/dev\/jira(\/rest\/servicedeskapi\/.*)$/);
    if (j) {
      const path = j[1];
      let m2;
      if ((m2 = path.match(/^\/rest\/servicedeskapi\/request\/([A-Z]+-\d+)$/)) && req.method === 'GET') return send(res, state.issues[m2[1]] ? 200 : 404, { issueKey: m2[1], serviceDeskId: '1' });
      if (/attachTemporaryFile$/.test(path) && req.method === 'POST') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const raw = Buffer.concat(chunks).toString('latin1');
        const fileName = (raw.match(/filename="([^"]+)"/) || [])[1] || 'photo.jpg';
        const id = `tmp-${Date.now()}`;
        (state.tmp ||= {})[id] = { name: fileName, bytes: chunks.reduce((n, c) => n + c.length, 0) };
        save();
        return send(res, 201, { temporaryAttachments: [{ temporaryAttachmentId: id, fileName }] });
      }
      if ((m2 = path.match(/^\/rest\/servicedeskapi\/request\/([A-Z]+-\d+)\/attachment$/)) && req.method === 'POST') {
        const { temporaryAttachmentIds = [] } = await body(req);
        const i = state.issues[m2[1]];
        for (const id of temporaryAttachmentIds) if (state.tmp?.[id]) (i.attachments ||= []).push({ name: state.tmp[id].name, by: as, at: new Date().toISOString() });
        save();
        return send(res, 201, { attachments: { values: i.attachments } });
      }
      return send(res, 404, { error: 'not faked' });
    }
    const fx = url.pathname.match(/^\/dev-fixtures\/([\w-]+\.wav)$/);
    if (fx && existsSync(join(here, 'fixtures', fx[1]))) {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      return res.end(readFileSync(join(here, 'fixtures', fx[1])));
    }
    if (url.pathname === '/api/dev/sweep' && req.method === 'POST') {
      const r = await cover.sweep();
      save();
      return send(res, 200, r);
    }
    if (url.pathname === '/api/dev/edit' && req.method === 'POST') {
      const { pageId, as: who, message } = await body(req);
      await confluence.edit(String(pageId), who, message || '');
      await live.publish(`page-${pageId}`, { type: 'edit' });
      save();
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/dev/tool' && req.method === 'POST') {
      const { tool, input } = await body(req);
      const fn = handlers.actions[tool];
      return fn ? send(res, 200, await fn(input || {})) : send(res, 404, { error: 'no tool' });
    }
    if (url.pathname === '/api/dev/reset' && req.method === 'POST') {
      seed(state);
      state.pr = prSeed();
      save();
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/') return send(res, 200, indexPage(as), 'text/html; charset=utf-8');
    if (url.pathname === '/wiki/') return send(res, 200, await wikiPage(url.searchParams.get('page') || '100', as), 'text/html; charset=utf-8');
    if (url.pathname === '/request/') return send(res, 200, requestPage(url.searchParams.get('issue') || '', as), 'text/html; charset=utf-8');
    // In the Forge build the model sits beside panel/index.html; Vite dev serves public/ at the root.
    if (/^\/panel\/models\//.test(url.pathname)) req.url = req.url.replace(/^\/panel/, '');
    vite.middlewares(req, res);
  } catch (e) {
    console.error(e);
    send(res, e.status || 500, { error: e.message });
  }
});

server.listen(PORT, () => console.log(`Fair Enough harness on http://localhost:${PORT}/`));
