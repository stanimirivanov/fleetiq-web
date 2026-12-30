/** @jsxImportSource solid-js */
import { createSignal, onCleanup, Show } from 'solid-js';
import type { EditorScope } from '../workspace/equipment.tsx';
import {
  fileFingerprint,
  fingerprint,
  type Inspection,
  inspection,
  isManifest,
  packageRequest,
  publisher,
} from '../workspace/packages.ts';
import { record } from '../workspace/traction-contract.ts';
import { Assignments } from './assignments.tsx';
import { Dependencies } from './dependencies.tsx';

type Props = { scope: EditorScope };
export function Customer(props: Props) {
  const [open, toggle] = createSignal(false);
  const [epoch, refresh] = createSignal(1);
  const allowed = (action: string) =>
    props.scope.actions.includes('dashboards.' + action);
  return (
    <details
      class="package customer"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>Customer packages</summary>
      <Show when={open()}>
        <p>
          Equipment · {props.scope.asset.name} · {props.scope.asset.id} ·{' '}
          {props.scope.asset.tenant_id}
        </p>
        <Show when={allowed('review')}>
          <Approval scope={props.scope} />
        </Show>
        <Show when={allowed('install')}>
          <ImportFile
            scope={props.scope}
            changed={() => refresh((n) => n + 1)}
          />
        </Show>
        <Show when={allowed('assign') && epoch()} keyed>
          {(_epoch) => (
            <Assignments
              scope={props.scope}
              refresh={() => refresh((n) => n + 1)}
            />
          )}
        </Show>
      </Show>
    </details>
  );
}
function Approval(props: Props) {
  const [brand, name] = createSignal('');
  const [pin, set] = createSignal('');
  const [busy, wait] = createSignal(false);
  const [message, say] = createSignal('');
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  async function approve() {
    wait(true);
    const r = await packageRequest(props.scope, controller.signal, {
      action: 'approve',
      publisher: brand(),
      digest: pin(),
    });
    if (!r) return;
    wait(false);
    say(
      r.code === 200 && record(r.value, 1) && r.value.digest === pin()
        ? 'Fingerprint approved. A different person can now install the file.'
        : 'Approval unavailable or conflicting. Verify publisher and fingerprint.',
    );
  }
  return (
    <div class="release">
      <strong>Trust a publisher’s file</strong>
      <p>
        Verify the publisher and exact SHA-256 through a separate authenticated
        channel. Approval is permanent for these bytes.
      </p>
      <div class="row">
        <label>
          Verified publisher
          <input
            disabled={busy()}
            value={brand()}
            placeholder="rail"
            onInput={(e) => {
              name(e.currentTarget.value);
              say('');
            }}
          />
        </label>
        <label>
          Verified SHA-256
          <input
            disabled={busy()}
            value={pin()}
            placeholder="64 lowercase hex digits"
            onInput={(e) => {
              set(e.currentTarget.value);
              say('');
            }}
          />
        </label>
        <button
          type="button"
          disabled={busy() || !publisher(brand()) || !fingerprint(pin())}
          onClick={() => void approve()}
        >
          Approve fingerprint
        </button>
      </div>
      <p role="status">{message()}</p>
    </div>
  );
}

function ImportFile(props: Props & { changed: () => void }) {
  const [report, set] = createSignal<Inspection>();
  const [message, say] = createSignal('');
  const [busy, wait] = createSignal(false);
  let request: AbortController | undefined;
  let file = '';
  onCleanup(() => request?.abort());
  async function inspect(input: File | undefined) {
    request?.abort();
    set(undefined);
    file = '';
    if (!input) {
      say('');
      return;
    }
    if (!input.size || input.size > 60000) {
      say('Select a nonempty JSON package of at most 60000 bytes.');
      return;
    }
    request = new AbortController();
    const signal = request.signal;
    say('Checking file and equipment…');
    try {
      const raw = new TextDecoder('utf-8', {
        fatal: true,
        ignoreBOM: true,
      }).decode(await input.arrayBuffer());
      const m: unknown = JSON.parse(raw);
      if (!isManifest(m)) throw new Error();
      const digest = await fileFingerprint(raw);
      if (!digest || signal.aborted) return;
      const r = await packageRequest(props.scope, signal, {
        action: 'inspect',
        asset_id: props.scope.asset.id,
        file: raw,
      });
      if (!r || signal.aborted) return;
      if (
        r.code !== 200 ||
        !inspection(r.value, digest) ||
        r.value.manifest.revision !== m.revision ||
        r.value.manifest.publisher !== m.publisher
      ) {
        say(
          'Untrusted or changed package. Verify the file and independent customer approval.',
        );
        return;
      }
      file = raw;
      set(r.value);
      say(
        r.value.reason
          ? 'Incompatible · ' + r.value.reason
          : 'Compatible with this equipment. Installation does not change the active view.',
      );
    } catch {
      if (!signal.aborted)
        say(
          'Invalid or unsupported traction package. Use the original UTF-8 JSON file.',
        );
    }
  }
  async function install() {
    const preview = report();
    if (!preview || preview.reason || !request || busy()) return;
    wait(true);
    const r = await packageRequest(props.scope, request.signal, {
      action: 'install',
      asset_id: props.scope.asset.id,
      file,
    });
    if (!r) return;
    wait(false);
    file = '';
    set(undefined);
    if (
      r.code !== 200 ||
      !inspection(r.value, preview.digest) ||
      r.value.reason
    ) {
      say(
        'Installation conflict. Select the file again to recheck compatibility.',
      );
      return;
    }
    say(
      'Installed without activation. An authorized assigner can review the change.',
    );
    props.changed();
  }
  return (
    <div class="release">
      <strong>Inspect and install</strong>
      <label>
        Offline package
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy()}
          onChange={(e) => {
            const input = e.currentTarget;
            void inspect(input.files?.[0]);
            input.value = '';
          }}
        />
      </label>
      <p role="status">{message()}</p>
      <Show when={report()} keyed>
        {(r) => (
          <>
            <p>
              {r.manifest.publisher} · Revision {r.manifest.revision} ·{' '}
              <code>{r.digest}</code>
            </p>
            <Dependencies definition={r.manifest.definition} />
            <Show when={!r.reason}>
              <button
                type="button"
                disabled={busy()}
                onClick={() => void install()}
              >
                Install package
              </button>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
