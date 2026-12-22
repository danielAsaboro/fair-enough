// Reload a screen when something changes elsewhere: another approver decides, a requester
// answers, an editor explains a change. Falls back to a slow poll if Realtime is unavailable.
import { useEffect } from 'react';
import { invoke, realtime } from '@forge/bridge';

export function useLive(reload, { pollMs = 30000 } = {}) {
  useEffect(() => {
    let sub;
    let stopped = false;
    const poll = setInterval(() => !document.hidden && reload(), pollMs);
    (async () => {
      try {
        const t = await invoke('liveToken');
        if (stopped || !t?.channel) return;
        sub = await realtime.subscribeGlobal(t.channel, () => reload(), { token: t.token });
      } catch {
        // Polling covers it.
      }
    })();
    return () => { stopped = true; clearInterval(poll); sub?.unsubscribe?.(); };
  }, [reload, pollMs]);
}
