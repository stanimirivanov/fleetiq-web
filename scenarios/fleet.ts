export const vehicles = Array.from({ length: 6 }, (_, i) => 'LOC-' + (417 + i));
const groups = [
  'Motor 1',
  'Motor 2',
  'Motor 3',
  'Motor 4',
  'Motor 5',
  'Motor 6',
  'Alternator',
  'Converter',
  'Transformer',
  'Battery',
  'Compressor',
  'Blower',
  'Cooling pump',
  'Inverter',
  'Gearbox',
  'Radiator',
  'Turbine',
  'Generator',
  'Fan',
  'Auxiliary drive',
];
const metrics = ['Temperature', 'Current', 'Torque', 'Speed', 'Vibration'];
const units = ['°C', 'A', 'Nm', 'rpm', 'mm/s'];
export const workload = groups.map((name, i) => ({
  name,
  signals: metrics.map((m) => i + 1 + '.' + m),
}));
export const epoch = Date.UTC(2026, 9, 6, 9);
export type Reading = {
  id: string;
  unit: string;
  component: string;
  time: number;
  received: number | null;
  quality: 'valid' | 'invalid' | 'interrupted' | 'unsupported';
  values: { revision: number; exact: string; recorded: number }[];
};

function reading(
  vehicle: string,
  tick: number,
  group: number,
  signal: number,
  id: string,
): Reading {
  const incident = vehicle === 'LOC-417';
  const replaced = (incident || vehicle === 'LOC-420') && group === 0;
  const time = epoch + tick * 1000;
  const component =
    vehicle + '/' + (group + 1) + (replaced && tick >= 30 ? '/B' : '/A');
  const gap = (incident || vehicle === 'LOC-421') && tick >= 39 && tick < 44;
  const quality = gap
    ? 'interrupted'
    : vehicle === 'LOC-419' && signal === 4
      ? 'unsupported'
      : tick === 50 && signal === 1
        ? 'invalid'
        : 'valid';
  const received =
    quality === 'interrupted' || quality === 'unsupported'
      ? null
      : time + (replaced && tick === 29 ? 3000 : 100);
  const base = [68, 310, 580, 1050, 1.4][signal] ?? 0;
  const hot = incident && tick >= 45 && group === 0 && signal === 0;
  const exact = (
    base * (1 + 0.07 * Math.sin(tick / 4 + group + signal) + 0.01 * group) +
    (hot ? 49 : 0)
  ).toFixed(3);
  const values =
    quality === 'valid' && received !== null
      ? [{ revision: 1, exact, recorded: received }]
      : [];
  if (hot && tick === 48)
    values.push({
      revision: 2,
      exact: '118.00000000000000001',
      recorded: time + 2500,
    });
  return {
    id,
    unit: units[signal] ?? '',
    component,
    time,
    received,
    quality,
    values,
  };
}

// Retrospective replay. Knowledge time is explicit on each interpretation.
export function sample(vehicle: string, tick: number) {
  if (!vehicles.includes(vehicle) || vehicle === 'LOC-422')
    return { kind: 'denied' } as const;
  if (!Number.isSafeInteger(tick) || tick < 0 || tick >= 86400)
    throw RangeError('Outside the replay day');
  const signals = workload.flatMap((panel, i) =>
    vehicle === 'LOC-418' && (i === 4 || i === 5)
      ? []
      : panel.signals.map((id, j) => reading(vehicle, tick, i, j, id)),
  );
  const alert =
    vehicle === 'LOC-417' && tick >= 45
      ? { id: 'HOT-1', active: true, acknowledged: tick >= 55 }
      : null;
  return { kind: 'frame', signals, alert } as const;
}
