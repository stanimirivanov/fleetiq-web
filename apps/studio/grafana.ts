import { fingerprint, isManifest, template } from '../workspace/packages.ts';
import { names, type View } from '../workspace/traction-contract.ts';

// Grafana interprets variables and Markdown in places where Studio uses plain text.
function literal(value: string) {
  if (!/^[\p{L}\p{M}\p{N} _.,/°%()+−-]*$/u.test(value))
    throw Error('Unsupported Grafana text');
  return value;
}
function visual(view: View, losses: Set<string>) {
  switch (view.type) {
    case 'value':
      return { type: 'stat' };
    case 'time_series':
      return { type: 'timeseries' };
    case 'table':
      return { type: 'table' };
    case 'gauge':
      return {
        type: 'gauge',
        fieldConfig: {
          defaults: {
            min: view.min,
            max: view.max,
            thresholds: {
              mode: 'absolute',
              steps: [
                { color: 'green', value: null },
                { color: 'orange', value: view.warning },
                { color: 'red', value: view.critical },
              ],
            },
          },
          overrides: [],
        },
      };
    case 'status':
    case 'timeline': {
      const content = names[view.type] + ' · Open in FleetIQ for this view.';
      losses.add(names[view.type] + ' panels become text placeholders.');
      return { type: 'text', options: { mode: 'markdown', content } };
    }
  }
}

export function grafana(input: unknown, digest: string) {
  if (!isManifest(input) || !fingerprint(digest))
    throw Error('Invalid release');
  const layout = template(input.definition);
  const catalogue =
    input.definition.schema_version === 4 ? input.definition : undefined;
  const losses = new Set<string>();
  if (catalogue?.alerts) losses.add('The alert list stays in FleetIQ.');
  if (catalogue?.instructions) losses.add('Instructions stay in FleetIQ.');
  const notice = {
    title: 'Layout only · No telemetry connection',
    id: 1,
    type: 'text',
    gridPos: { x: 0, y: 0, w: 24, h: 3 },
    options: {
      mode: 'markdown',
      content:
        'Open FleetIQ for readings, quality, freshness and alert decisions.',
    },
    targets: [],
  };
  let row = notice.gridPos.h;
  const panels = layout.roles.flatMap((role, position) => {
    let x = 0;
    const group = layout.panels.map((panel, i) => {
      const w = panel.width === 'wide' ? 24 : 12;
      if (x + w > 24) {
        row += 8;
        x = 0;
      }
      const gridPos = { x, y: row, w, h: 8 };
      x += w;
      return {
        id: position * layout.panels.length + i + 2,
        title:
          literal(role.id) +
          ' · ' +
          literal(panel.label) +
          (panel.unit ? ' (' + literal(panel.unit) + ')' : ''),
        description: [
          role.id + ' v' + role.version + (role.required ? '' : ' (optional)'),
          literal(panel.property_id) +
            ' v' +
            panel.version +
            (panel.required ? '' : ' (optional)'),
          panel.kind,
          'No telemetry connection',
        ].join(' · '),
        ...visual(catalogue?.views[i] ?? { type: 'value' }, losses),
        gridPos,
        datasource: { type: 'grafana', uid: '-- Grafana --' },
        // With an empty target list Grafana 13.4.1 adds a sample random walk.
        targets: [{ refId: 'A', hide: true }],
      };
    });
    row += 8;
    return group;
  });
  const dashboard = {
    title:
      literal(layout.title) +
      ' · ' +
      input.publisher +
      ' r' +
      input.revision +
      ' · Layout only',
    description:
      'Unconnected FleetIQ layout. Published package SHA-256 ' + digest,
    id: null,
    uid: null,
    schemaVersion: 41,
    version: 1,
    timezone: 'utc',
    editable: false,
    tags: ['fleetiq', 'layout-only'],
    links: [],
    templating: { list: [] },
    annotations: { list: [] },
    refresh: '',
    panels: [notice, ...panels],
  };
  return { dashboard, losses: [...losses] };
}
