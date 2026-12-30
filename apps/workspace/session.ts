import { createSignal, onCleanup, onMount } from 'solid-js';
import { isSession, type OperatorSession } from './contract.ts';

export const messages = {
  checking: ['Checking session', 'Contacting the FleetIQ platform.'],
  anonymous: [
    'Connect to FleetIQ',
    'Sign in to browse the equipment available to your account.',
  ],
  expired: ['Session expired', 'Sign in again to continue.'],
  denied: ['Access denied', 'This account cannot open the workspace.'],
  unavailable: [
    'Service unavailable',
    'FleetIQ could not confirm your session. Check your connection and try again.',
  ],
  malformed: [
    'Unexpected response',
    'The platform returned an incompatible session.',
  ],
  ending: ['Signing out', 'Waiting for the platform to end this session.'],
  uncertain: [
    'Sign-out unconfirmed',
    'The session may still be active. Retry before leaving this device.',
  ],
} as const;
type State = keyof typeof messages | OperatorSession;

export function createSession() {
  const [state, set] = createSignal<State>('checking');
  let request: AbortController | undefined;
  let deadline: number | undefined;
  let channel: BroadcastChannel | undefined;
  const actor = () => {
    const current = state();
    return typeof current === 'string' ? undefined : current;
  };
  function clear(next: keyof typeof messages) {
    request?.abort();
    window.clearTimeout(deadline);
    set(next);
  }
  function expire() {
    clear('expired');
  }
  function arm(end: number) {
    const wait = end - Date.now();
    if (wait <= 0) {
      expire();
      return;
    }
    deadline = window.setTimeout(() => arm(end), Math.min(2147483647, wait));
  }
  async function refresh(logout = false) {
    clear(logout ? 'ending' : 'checking');
    request = new AbortController();
    const signal = request.signal;
    try {
      const response = await fetch(
        '/api/v1/auth/' + (logout ? 'logout' : 'session'),
        {
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
          cache: 'no-store',
          credentials: 'same-origin',
          redirect: 'error',
          ...(logout
            ? { method: 'POST', headers: { 'X-FleetIQ-CSRF': '1' } }
            : {}),
        },
      );
      if (signal.aborted) return;
      if (logout) {
        if (response.status === 204) {
          clear('anonymous');
          channel?.postMessage('ended');
        } else clear('uncertain');
        return;
      }
      if (response.status === 401) return clear('anonymous');
      if (response.status === 403) return clear('denied');
      if (response.status !== 200) return clear('unavailable');
      const value: unknown = await response.json().catch(() => null);
      if (signal.aborted) return;
      if (!isSession(value)) return clear('malformed');
      if (value.expires_at_ms <= Date.now()) return expire();
      set(value);
      arm(value.expires_at_ms);
    } catch {
      if (!signal.aborted) clear(logout ? 'uncertain' : 'unavailable');
    }
  }
  onMount(() => {
    const hide = () => clear('checking');
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) void refresh();
    };
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel('fleetiq-session');
      channel.onmessage = (e) => {
        if (e.data === 'ended') clear('anonymous');
      };
    }
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    void refresh();
    onCleanup(() => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      channel?.close();
      request?.abort();
      window.clearTimeout(deadline);
    });
  });
  const phase = () => {
    const current = state();
    return typeof current === 'string' ? current : 'checking';
  };
  return {
    actor,
    phase,
    expire,
    refresh: () => refresh(),
    logout: () => refresh(true),
  };
}
