import { expect } from '@playwright/test';

function distribution(times) {
  if (!times.length) return null;
  const ordered = times.toSorted((a, b) => a - b);
  const at = (p) => Math.round(ordered[Math.ceil(p * ordered.length) - 1]);
  return { p50: at(0.5), p95: at(0.95), max: at(1) };
}

// Each context authenticates independently with the disposable viewer identity.
export async function qualifyLoad(openViewer, project) {
  project('load');
  const viewers = await Promise.all(
    Array.from({ length: 10 }, () => openViewer()),
  );
  try {
    for (const burst of [false, true]) {
      const start = performance.now();
      const clients = await Promise.all(
        viewers.map((page, client) =>
          page.evaluate(
            async ({ burst, client }) => {
              const targets = Array.from({ length: 100 }, (_, i) => ({
                asset_id: 'Q-' + Math.floor(i / 2),
                property_id:
                  i % 2 === 0 ? 'motor.temperature' : 'electrical.voltage',
                version: 1,
              }));
              const body = JSON.stringify({ targets, mode: { type: 'live' } });
              async function sample(index) {
                const begin = performance.now();
                let limited = 0;
                for (;;) {
                  const reply = await fetch(
                    '/api/v1/tenants/north/telemetry/query',
                    {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'X-FleetIQ-CSRF': '1',
                      },
                      body,
                      cache: 'no-store',
                    },
                  );
                  if (reply.status === 429 && limited < 5) {
                    await reply.arrayBuffer();
                    const delay = 200 * 2 ** limited + client * 13 + index * 29;
                    limited++;
                    await new Promise((resolve) => setTimeout(resolve, delay));
                    continue;
                  }
                  if (reply.status !== 200)
                    return {
                      error: reply.status,
                      limited,
                      ms: Math.round(performance.now() - begin),
                      index,
                    };
                  const data = await reply.json();
                  if (
                    data.tenant_id !== 'north' ||
                    data.pending ||
                    data.series.length !== targets.length ||
                    data.series.some(
                      (s, i) =>
                        s.asset_id !== targets[i].asset_id ||
                        s.property_id !== targets[i].property_id ||
                        s.version !== 1 ||
                        s.coverage !== 'current' ||
                        s.samples !== 1 ||
                        s.changes.length !== 1 ||
                        s.changes[0].tenant_id !== 'north' ||
                        s.changes[0].asset_id !== targets[i].asset_id ||
                        s.changes[0].property_id !== targets[i].property_id ||
                        s.changes[0].event_at_ms !== String(1500 + i) ||
                        s.changes[0].value.value !== String(100 + i),
                    )
                  )
                    return { error: 'mismatched frame', limited };
                  return { elapsed: performance.now() - begin, limited };
                }
              }
              const work = [0, 1, 2, 3, 4];
              if (burst) return Promise.all(work.map(sample));
              const results = [];
              for (const n of work) results.push(await sample(n));
              return results;
            },
            { burst, client },
          ),
        ),
      );
      const samples = clients.flat();
      const success = samples.filter((s) => !s.error);
      const times = success.map((s) => s.elapsed);
      const result = {
        sessions: viewers.length,
        signals: 100,
        concurrency: burst ? 50 : 10,
        completed: success.length,
        failures: samples.length - success.length,
        errors: samples.filter((s) => s.error),
        limited: samples.reduce((n, s) => n + s.limited, 0),
        elapsedMs: Math.round(performance.now() - start),
        latencyMs: distribution(times),
      };
      console.log('Telemetry load', JSON.stringify(result));
      expect(samples).toHaveLength(50);
      expect(samples.filter((s) => s.error)).toEqual([]);
    }
  } finally {
    await Promise.all(viewers.map((page) => page.context().close()));
  }
}
