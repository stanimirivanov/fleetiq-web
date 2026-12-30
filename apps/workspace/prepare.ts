import type { Cell } from './frames.ts';
import { resolveTemplate } from './resolution.ts';
import type { Point } from './template-metadata.ts';
import type { Definition } from './traction-contract.ts';
import type { Scope } from './traction-controller.ts';

export type Selection = {
  cells: Cell[];
  notices: string[];
  point?: Point;
  positionMessages?: Map<string, string>;
  interrupted?: boolean;
  status?: 'Incompatible' | 'Unverified';
};
export async function prepare(
  scope: Scope,
  definition: Definition,
  point: Point,
  signal: AbortSignal,
): Promise<Selection | undefined> {
  if (definition.schema_version !== 3)
    return {
      cells: definition.panels.map((panel) => ({ asset: scope.asset, panel })),
      notices: [],
    };
  // Resolve the complete template first. Telemetry is fetched only by the grouped reader.
  const report = await resolveTemplate(
    { ...scope, telemetry: false },
    definition,
    point,
    signal,
  );
  if (!report || signal.aborted) return;
  const cells: Cell[] = [];
  const notices = report.note ? [report.note] : [];
  const positionMessages = new Map<string, string>();
  for (const slot of report.positions) {
    const role = slot.role.id;
    if (slot.message) {
      positionMessages.set(role, slot.message);
      notices.push(role + ' · ' + slot.message);
    }
    for (const { panel, message, expected } of slot.panels) {
      if (message) notices.push(role + ' · ' + panel.label + ' · ' + message);
      if (report.status === 'Compatible' && slot.asset && expected)
        cells.push({
          asset: slot.asset,
          panel,
          role,
          expected,
          ...(slot.handover && slot.edge
            ? {
                handover: {
                  previous: slot.handover,
                  at: slot.edge.effective_interval.start_ms,
                },
              }
            : {}),
        });
    }
  }
  if (report.status !== 'Compatible')
    return {
      cells,
      notices,
      point,
      positionMessages,
      status: report.status,
      interrupted: !!report.interrupted,
    };
  return { cells, notices, point, positionMessages };
}
