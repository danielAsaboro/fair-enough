// Local stand-in for @forge/bridge. Only used when the UI is served by dev/server.mjs (DEV_BRIDGE=1).
// The page URL carries what Forge would put in the context: /panel/?issue=PUR-15&as=ada, /page/?page=100&as=ben

const mod = location.pathname.split('/').filter(Boolean)[0] || 'panel';
const params = new URLSearchParams(location.search);

const context = () => ({
  accountId: params.get('as') || 'maya',
  extension: {
    request: params.get('issue') ? { key: params.get('issue') } : undefined,
    project: { key: params.get('project') || (params.get('issue') || 'PUR-1').split('-')[0] },
    content: params.get('page') ? { id: params.get('page') } : undefined,
  },
});

export async function invoke(fn, payload) {
  const res = await fetch(`/api/invoke/${mod}/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload, context: context() }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || `invoke ${fn} failed`);
  if (fn !== 'load' && fn !== 'liveToken' && fn !== 'people') window.parent?.postMessage({ type: 'fair-enough:changed' }, location.origin);
  return data;
}

// requestJira goes to a small stand-in for the JSM attachment endpoints.
export async function requestJira(path, init = {}) {
  return fetch(`/api/dev/jira${path}?as=${encodeURIComponent(context().accountId)}`, init);
}

export const realtime = {
  async subscribeGlobal(channel, callback) {
    const es = new EventSource(`/api/events?channel=${encodeURIComponent(channel)}`);
    es.onmessage = (e) => callback(e.data);
    return { unsubscribe: async () => es.close() };
  },
};

export const router = {
  open: async (url) => { window.open(url.startsWith('/browse/') ? `/request/?issue=${url.split('/').pop()}&as=${context().accountId}` : url, '_blank'); },
};

export const view = {
  theme: { enable: async () => {} },
  getContext: async () => context(),
};
