/** @jsxImportSource solid-js */

import {
  createSignal,
  type JSX,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from 'solid-js';
import { render } from 'solid-js/web';
import { Catalogue, type Designer } from './equipment.tsx';
import locomotive from './locomotive.svg';
import { DisplayControls, Presentation } from './presentation.tsx';
import { Reopen } from './reopen.tsx';
import './style.css';
import { createSession, messages } from './session.ts';

function preferred() {
  try {
    return localStorage.getItem('theme') === 'dark';
  } catch {
    return false;
  }
}
function Theme() {
  const [dark, setDark] = createSignal(preferred());
  function apply(value: boolean) {
    document.documentElement.dataset.theme = value ? 'dark' : 'light';
    setDark(value);
  }
  apply(dark());
  function toggle() {
    apply(!dark());
    try {
      localStorage.setItem('theme', dark() ? 'dark' : 'light');
    } catch {
      /* Storage is optional. */
    }
  }
  return (
    <button
      type="button"
      class="theme"
      onClick={toggle}
      aria-label={dark() ? 'Use light theme' : 'Use dark theme'}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        aria-hidden="true"
      >
        {dark() ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
          </>
        ) : (
          <path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z" />
        )}
      </svg>
      {dark() ? 'Light' : 'Dark'}
    </button>
  );
}
function Welcome(props: { children: JSX.Element }) {
  return (
    <section class="welcome">
      <div class="intro">
        <span class="eyebrow">Operations workspace</span>
        {props.children}
      </div>
      <div class="art">
        <img src={locomotive} alt="" width="580" height="360" />
      </div>
    </section>
  );
}
function App(props: { designer: Designer | undefined }) {
  const session = createSession();
  const phase = session.phase;
  const [link, setLink] = createSignal('');
  function consume() {
    const hash = props.designer ? '' : location.hash;
    if (hash)
      history.replaceState(null, '', location.pathname + location.search);
    setLink(hash);
  }
  consume();
  onMount(() => {
    if (props.designer) return;
    const change = () => {
      if (session.actor()) void session.refresh();
      consume();
    };
    window.addEventListener('hashchange', change);
    onCleanup(() => window.removeEventListener('hashchange', change));
  });
  return (
    <Presentation>
      <header>
        <div class="wrap top">
          <div class="brand">
            <svg
              viewBox="0 0 40 36"
              width="38"
              height="34"
              aria-hidden="true"
              fill="currentColor"
            >
              <path d="M12 2h28l-4 8H8zM6 14h25l-4 8H2zM2 26h15l-4 8H0z" />
            </svg>
            FleetIQ
          </div>
          <div class="status" role="status">
            {session.actor()?.actor_id ??
              (phase() === 'anonymous' ? 'Signed out' : 'No session')}
          </div>
          <Theme />
          <Show when={session.actor()}>
            <DisplayControls />
            <button
              type="button"
              onClick={() => {
                setLink('');
                void session.logout();
              }}
            >
              Sign out
            </button>
          </Show>
        </div>
      </header>
      <main class="wrap">
        <Show
          when={session.actor()}
          keyed
          fallback={
            <Welcome>
              <h1>{messages[phase()][0]}</h1>
              <p>{messages[phase()][1]}</p>
              <Switch>
                <Match when={phase() === 'anonymous' || phase() === 'expired'}>
                  <Show when={link()}>
                    <p>After sign-in, reopen your investigation link.</p>
                  </Show>
                  <a class="action" href="/api/v1/auth/login">
                    Sign in
                  </a>
                </Match>
                <Match when={phase() === 'uncertain'}>
                  <button
                    type="button"
                    class="action"
                    onClick={() => {
                      setLink('');
                      void session.logout();
                    }}
                  >
                    Retry sign out
                  </button>
                </Match>
                <Match when={phase() !== 'checking' && phase() !== 'ending'}>
                  <button
                    type="button"
                    class="action"
                    onClick={session.refresh}
                  >
                    Check again
                  </button>
                </Match>
              </Switch>
            </Welcome>
          }
        >
          {(actor) => (
            <Show
              when={link()}
              keyed
              fallback={
                <Catalogue
                  designer={props.designer}
                  end={actor.expires_at_ms}
                  expire={session.expire}
                />
              }
            >
              {(hash) => (
                <Reopen
                  hash={hash}
                  expire={() => {
                    session.expire();
                    setLink('');
                  }}
                  close={() => setLink('')}
                />
              )}
            </Show>
          )}
        </Show>
      </main>
    </Presentation>
  );
}
export function mount(designer?: Designer) {
  const root = document.querySelector<HTMLElement>('#app');
  if (root) render(() => <App designer={designer} />, root);
}
