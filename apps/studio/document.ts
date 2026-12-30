import { createSignal, onCleanup } from 'solid-js';
import type { EditorScope } from '../workspace/equipment.tsx';
import {
  type Definition,
  isDashboard,
  isDefinition,
  type Panel,
  segment,
  text,
  version,
} from '../workspace/traction-contract.ts';

export type Property = { id: string; version: number };
export type Binding = Panel & { width: 'wide' | 'standard' };
export type Loaded = {
  revision: number;
  title: string;
  panels: Binding[];
  signals: Property[];
};

function matches(v: unknown, ref: Property): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === 'object' &&
    'id' in v &&
    'version' in v &&
    v.id === ref.id &&
    v.version === ref.version
  );
}
function isProperty(v: unknown): v is Property {
  return (
    !!v &&
    typeof v === 'object' &&
    'id' in v &&
    'version' in v &&
    segment(v.id) &&
    version(v.version)
  );
}
function tenant(scope: EditorScope) {
  return 'tenants/' + encodeURIComponent(scope.asset.tenant_id);
}
const dashboard = (scope: EditorScope) =>
  tenant(scope) + '/dashboards/traction';
export async function load(
  scope: EditorScope,
  signal: AbortSignal,
): Promise<Loaded | string | undefined> {
  const type = scope.asset.asset_type;
  if (
    !segment(scope.asset.tenant_id) ||
    !segment(scope.asset.id) ||
    !isProperty(type)
  )
    return 'Unsupported equipment identifier.';
  const doc = await scope.read(dashboard(scope), signal);
  if (!doc || signal.aborted) return;
  if (doc.code === 403) {
    scope.denied();
    return;
  }
  if (doc.code !== 404 && (doc.code !== 200 || !isDashboard(doc.value)))
    return 'Could not open the saved draft.';
  if (doc.code === 404 && !scope.create)
    return 'No saved dashboard. Creation access is required.';
  const saved = doc.code === 200 && isDashboard(doc.value) ? doc.value : null;
  if (saved?.definition.schema_version === 3)
    return 'Equipment templates require a compatible Studio version.';
  const equipment = await scope.read(
    tenant(scope) +
      '/asset-types/' +
      encodeURIComponent(type.id) +
      '/versions/' +
      type.version,
    signal,
  );
  if (!equipment || signal.aborted) return;
  if (equipment.code === 403) {
    scope.denied();
    return;
  }
  const data = equipment.value;
  if (
    equipment.code !== 200 ||
    !matches(data, type) ||
    typeof data.name !== 'string' ||
    !data.name ||
    !Array.isArray(data.supported_properties) ||
    !data.supported_properties.every(isProperty)
  )
    return 'Could not verify the equipment signals.';
  return {
    revision: saved?.revision ?? 0,
    title: saved?.definition.title ?? 'Traction monitoring',
    panels:
      saved?.definition.panels.map((p) => ({
        ...p,
        width: p.width ?? 'standard',
      })) ?? [],
    signals: data.supported_properties,
  };
}

export async function describeSignal(
  scope: EditorScope,
  ref: Property,
  signal: AbortSignal,
) {
  const result = await scope.read(
    tenant(scope) +
      '/properties/' +
      encodeURIComponent(ref.id) +
      '/versions/' +
      ref.version,
    signal,
  );
  if (!result || signal.aborted) return;
  if (result.code === 403) {
    scope.denied();
    return;
  }
  const value = result.value;
  if (
    result.code === 200 &&
    matches(value, ref) &&
    text(value.name) &&
    (value.canonical_unit === null || text(value.canonical_unit))
  )
    return { label: value.name, unit: value.canonical_unit };
}

async function save(
  scope: EditorScope,
  revision: number,
  body: string,
  signal: AbortSignal,
) {
  try {
    const result = await fetch(
      '/api/v1/' + dashboard(scope) + '/revisions/' + revision,
      {
        method: 'PUT',
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        headers: { 'Content-Type': 'application/json', 'X-FleetIQ-CSRF': '1' },
        body,
      },
    );
    if (result.status !== 200) return result.status;
    const data: unknown = await result.json();
    return data &&
      typeof data === 'object' &&
      Object.keys(data).length === 1 &&
      'revision' in data &&
      data.revision === revision
      ? 200
      : 0;
  } catch {
    return 0;
  }
}

export function createDraft(scope: EditorScope, base: Loaded) {
  const [revision, setRevision] = createSignal(base.revision);
  const [title, setTitle] = createSignal(base.title);
  const [panels, setPanels] = createSignal(base.panels);
  const [phase, setPhase] = createSignal<
    'ready' | 'saving' | 'retry' | 'conflict'
  >('ready');
  const [notice, setNotice] = createSignal('');
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  const definition = (): Definition => ({
    schema_version: 2,
    title: title(),
    panels: panels(),
  });
  const json = () => JSON.stringify(definition());
  const [original, remember] = createSignal(json());
  const dirty = () => original() !== json();
  const authorized = () => (revision() === 0 ? scope.create : scope.edit);
  const locked = () =>
    !authorized() || phase() !== 'ready' || !version(revision() + 1);
  function problem() {
    if (!text(title()))
      return 'Enter a title of 1–128 characters without surrounding spaces.';
    if (!panels().length) return 'Add a signal to start the dashboard.';
    if (!isDefinition(definition()))
      return 'Check panel labels and signals. Labels need 1–128 characters without surrounding spaces.';
    if (new TextEncoder().encode(json()).length > 32768)
      return 'Shorten the labels to fit the 32 KiB limit.';
    return '';
  }
  function move(from: number, to: number) {
    if (locked() || from === to || !panels()[from] || !panels()[to]) return;
    const next = [...panels()];
    const [item] = next.splice(from, 1);
    if (item) {
      next.splice(to, 0, item);
      setPanels(next);
      setNotice('');
    }
  }
  function change(index: number, panel?: Binding) {
    if (locked()) return;
    const next = [...panels()];
    if (panel) next.splice(index, 1, panel);
    else next.splice(index, 1);
    if (next.length <= 20) {
      setPanels(next);
      setNotice('');
    }
  }
  function add(panel: Binding, index = panels().length) {
    if (locked() || panels().length >= 20) return;
    const next = [...panels()];
    next.splice(index, 0, { ...panel });
    setPanels(next);
    setNotice('');
  }
  async function commit() {
    if ((locked() && phase() !== 'retry') || problem() || !dirty()) return;
    const next = revision() + 1;
    const body = json();
    setPhase('saving');
    setNotice('Saving…');
    const code = await save(scope, next, body, controller.signal);
    if (controller.signal.aborted) return;
    if (code === 401) return scope.expire();
    if (code === 403) return scope.denied();
    if (code === 409) {
      setPhase('conflict');
      setNotice(
        'Another revision was saved. Your draft is still here. Reload latest to discard it.',
      );
      return;
    }
    if (code === 200) {
      setRevision(next);
      remember(body);
      setPhase('ready');
      setNotice('Saved revision ' + next + '.');
      return;
    }
    if (code === 400 || code === 413) {
      setPhase('ready');
      setNotice('The platform rejected this draft. Check the fields and size.');
      return;
    }
    setPhase('retry');
    setNotice('Save unconfirmed. Retry the same revision or reload latest.');
  }
  return {
    panels,
    title,
    rename: (v: string) => {
      if (!locked()) {
        setTitle(v);
        setNotice('');
      }
    },
    revision,
    notice,
    dirty,
    phase,
    authorized,
    locked,
    problem,
    move,
    change,
    add,
    commit,
  };
}
export type Draft = ReturnType<typeof createDraft>;
