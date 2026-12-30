import { createSignal, onCleanup } from 'solid-js';
import type { EditorScope } from '../workspace/equipment.tsx';
import { apply, fetchLayer, reconcile } from '../workspace/layout.ts';
import {
  template as assignedTemplate,
  selection,
} from '../workspace/packages.ts';
import {
  isCatalogue,
  isDefinition,
  isTemplate,
  type Panel,
  dashboard as parse,
  type Requirement,
  segment,
  type Template,
  text,
  type View,
  version,
} from '../workspace/traction-contract.ts';
import { motorTemplate } from './synthetic.ts';

export type Property = { id: string; version: number };
export type Binding = Panel & {
  view?: View;
  width: 'wide' | 'standard';
} & Partial<Pick<Requirement, 'kind' | 'required' | 'unit'>>;
export type Equipment = Pick<
  Template,
  'root_type' | 'component_type' | 'roles'
>;
function requirements({
  root_type,
  component_type,
  roles,
}: Template): Equipment {
  return { root_type, component_type, roles };
}
export type Loaded = {
  instructions: string;
  alerts: boolean;
  revision: number;
  title: string;
  panels: Binding[];
  signals: Property[];
  equipment: Equipment | undefined;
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
  const saved = doc.code === 200 ? parse(doc.value) : undefined;
  if (doc.code !== 404 && !saved) return 'Could not open the saved draft.';
  if (doc.code === 404 && !scope.create)
    return 'No saved dashboard. Creation access is required.';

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
    instructions: saved?.catalogue?.instructions ?? '',
    alerts: saved?.catalogue?.alerts ?? false,
    revision: saved?.revision ?? 0,
    title: saved?.definition.title ?? 'Traction monitoring',
    panels:
      saved?.definition.panels.map((p, i) => ({
        ...(saved.catalogue ? { view: saved.catalogue.views[i] as View } : {}),
        ...p,
        width: p.width ?? 'standard',
      })) ?? [],
    equipment:
      saved?.definition.schema_version === 3
        ? requirements(saved.definition)
        : undefined,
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
  const [instructions, instruct] = createSignal(base.instructions);
  const [alerts, include] = createSignal(base.alerts);
  const [title, setTitle] = createSignal(base.title);
  const [equipment, configure] = createSignal(base.equipment);
  const [panels, setPanels] = createSignal(base.panels);
  const [phase, setPhase] = createSignal<
    'ready' | 'saving' | 'retry' | 'conflict'
  >('ready');
  const [notice, setNotice] = createSignal('');
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  const definition = () => ({
    schema_version: equipment() ? 3 : 2,
    title: title(),
    ...equipment(),
    panels: panels().map(({ view: _view, ...p }) => p),
  });
  const template = () => {
    const doc = definition();
    return isTemplate(doc) ? doc : undefined;
  };
  const settings = () =>
    instructions() || alerts() || panels().some((p) => p.view)
      ? {
          schema_version: 4,
          layout: definition(),
          views: panels().map((p) => p.view ?? { type: 'value' }),
          instructions: instructions(),
          alerts: alerts(),
        }
      : undefined;
  const catalogue = () => {
    const v = settings();
    return isCatalogue(v) ? v : undefined;
  };
  const json = () => JSON.stringify(settings() ?? definition());
  const [original, remember] = createSignal(json());
  const dirty = () => original() !== json();
  const authorized = () => (revision() === 0 ? scope.create : scope.edit);
  const locked = () =>
    !authorized() || phase() !== 'ready' || !version(revision() + 1);
  function problem() {
    if (!text(title()))
      return 'Enter a title of 1–128 characters without surrounding spaces.';
    if (!panels().length) return 'Add a signal to start the dashboard.';
    const group = equipment();
    if (group) {
      if (!isProperty(group.root_type) || !isProperty(group.component_type))
        return 'Check type IDs and versions.';
      if (
        !group.roles.length ||
        group.roles.length > 8 ||
        !group.roles.some((r) => r.required)
      )
        return 'Choose 1–8 positions with at least one required.';
      if (
        !group.roles.every(isProperty) ||
        new Set(group.roles.map((r) => r.id)).size !== group.roles.length
      )
        return 'Use distinct position IDs and positive versions.';
      if (group.roles.length * panels().length > 80)
        return 'Reduce the group to at most 80 expanded panels.';
      if (panels().some((p) => !p.kind))
        return 'Choose a value kind and check the unit for each new signal.';
      if (!template())
        return 'Check labels, property IDs, versions, kinds and units.';
    }
    if (!isDefinition(definition()))
      return 'Check panel labels and signals. Labels need 1–128 characters without surrounding spaces.';
    if (instructions() && !text(instructions()))
      return 'Use up to 128 characters without surrounding spaces for instructions.';
    if (settings() && !catalogue())
      return 'Use numeric signals for charts and gauges. Enter increasing whole numbers for minimum, warning, critical and maximum.';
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
  const [copying, copy] = createSignal(false);
  async function detach() {
    if (locked() || copying()) return;
    copy(true);
    const before = json();
    const loaded = await selection(scope, controller.signal);
    const sheet = loaded?.manifest
      ? await fetchLayer(scope, controller.signal, 'customer')
      : undefined;
    if (controller.signal.aborted) return;
    copy(false);
    if (!loaded?.manifest || !loaded.digest || !sheet)
      return setNotice('Active customer layout unavailable.');
    if (before !== json() || locked())
      return setNotice('Draft changed. Copy again to review.');
    const { manifest, digest } = loaded;
    const result = reconcile({ manifest, digest }, sheet);
    if (result.conflicts.length)
      return setNotice(
        'Resolve customer layout conflicts in Workspace before copying.',
      );
    if (
      (dirty() || revision()) &&
      !window.confirm(
        'Replace this draft with a detached copy? Nothing is saved until you save a revision.',
      )
    )
      return;
    const layout = apply(assignedTemplate(manifest.definition), result.edits);
    const settings =
      manifest.definition.schema_version === 4
        ? manifest.definition
        : undefined;
    configure(requirements(layout));
    setTitle(layout.title);
    instruct(settings?.instructions ?? '');
    include(settings?.alerts ?? false);
    setPanels(
      layout.panels.map((p, i) => ({
        ...p,
        ...(settings ? { view: settings.views[i] as View } : {}),
      })),
    );
    setNotice(
      'Detached copy from assignment ' +
        loaded.generation +
        '. Saving updates the local traction draft for unassigned equipment only.',
    );
  }
  function repeat() {
    if (locked() || equipment()) return;
    if (!panels().length) {
      configure(requirements(motorTemplate));
      setPanels(motorTemplate.panels.map((p) => ({ ...p })));
      if (title() === 'Traction monitoring') setTitle(motorTemplate.title);
    } else {
      configure({
        ...requirements(motorTemplate),
        root_type: scope.asset.asset_type,
      });
      setPanels(
        panels().map((p) => {
          const pin = motorTemplate.panels.find(
            (q) => q.property_id === p.property_id && q.version === p.version,
          );
          return {
            ...p,
            required: pin?.required ?? true,
            unit: pin?.unit ?? '',
            ...(pin ? { kind: pin.kind } : {}),
          };
        }),
      );
    }
    setNotice('Review position types, signal kinds and units before saving.');
  }
  function update(group: Equipment) {
    if (!locked() && equipment()) {
      configure(group);
      setNotice('');
    }
  }
  function simple() {
    if (locked() || !equipment()) return;
    configure(undefined);
    setPanels(
      panels().map(({ label, property_id, version, width, view }) => ({
        ...(view ? { view } : {}),
        label,
        property_id,
        version,
        width,
      })),
    );
    setNotice(
      'Panels now follow the selected asset. Saving a new revision preserves the prior version.',
    );
  }
  return {
    catalogue,
    instructions,
    instruct,
    alerts,
    include,
    equipment,
    template,
    repeat,
    detach,
    copying,
    update,
    simple,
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
