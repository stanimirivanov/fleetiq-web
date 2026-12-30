export interface OperatorSession {
  actor_id: string;
  expires_at_ms: number;
}
function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function positive(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
}
export function isSession(v: unknown): v is OperatorSession {
  return (
    object(v) &&
    Object.keys(v).length === 2 &&
    typeof v.actor_id === 'string' &&
    v.actor_id.length > 0 &&
    positive(v.expires_at_ms) &&
    v.expires_at_ms <= 8640000000000000
  );
}
