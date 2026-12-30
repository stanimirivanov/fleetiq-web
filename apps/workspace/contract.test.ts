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
