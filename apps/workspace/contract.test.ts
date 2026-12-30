import { expect, test } from 'vitest';
import { isSession } from './contract.ts';

test('only accepts a complete, safe operator session', () => {
  const session = { actor_id: 'A', expires_at_ms: 123 };
  expect(isSession(session)).toBe(true);
  for (const invalid of [
    null,
    {},
    [],
    { ...session, extra: 1 },
    { ...session, actor_id: '' },
    ...['123', 0, 1.1, Number.MAX_SAFE_INTEGER + 1].map((expires_at_ms) => ({
      ...session,
      expires_at_ms,
    })),
  ])
    expect(isSession(invalid)).toBe(false);
});

import { isAssets, isTenants } from './contract.ts';

test('validates grants, identifiers, cursor bounds and equipment ownership', () => {
  const t = { tenant_id: 'a', actions: ['metadata.read'] };
  const page = { tenants: [t], next_after: null };
  expect(isTenants(page)).toBe(true);
  expect(isTenants({ ...page, tenants: [t, t] })).toBe(false);
  expect(
    isTenants({ ...page, tenants: [{ ...t, actions: ['metadata.*'] }] }),
  ).toBe(false);
  expect(isTenants({ ...page, next_after: 'x'.repeat(129) })).toBe(false);
  const row = {
    id: 'a1',
    tenant_id: 'a',
    name: 'A',
    asset_type: { id: 'vehicle', version: 1 },
  };
  expect(isAssets({ assets: [row], next_after: null }, 'a')).toBe(true);
  expect(isAssets({ assets: [row], next_after: null }, 'b')).toBe(false);
  expect(
    isAssets(
      { assets: [row, { ...row, tenant_id: 'b' }], next_after: null },
      'a',
    ),
  ).toBe(false);
});
