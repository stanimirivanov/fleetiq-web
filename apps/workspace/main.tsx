/** @jsxImportSource solid-js */
import { createSignal, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import locomotive from './locomotive.svg';
import './style.css';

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
function App() {
  return (
    <>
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
          <div class="status">Disconnected</div>
          <Theme />
        </div>
      </header>
      <main class="wrap">
        <Welcome>
          <h1>Connect to FleetIQ</h1>
          <p>
            This workspace needs a FleetIQ connection to show your organizations
            and equipment. No fleet data has been loaded.
          </p>
        </Welcome>
      </main>
    </>
  );
}
const root = document.querySelector<HTMLElement>('#app');
if (root) render(() => <App />, root);
