// A reason has to say something: at least ten characters and at least one letter.
export const MIN_REASON = 10;
export const MAX_REASON = 2000;

export function checkReason(input) {
  const reason = String(input ?? '').replace(/\s+/g, ' ').trim();
  if (reason.length < MIN_REASON || !/\p{L}/u.test(reason)) return { ok: false, code: 'REASON_REQUIRED' };
  if (reason.length > MAX_REASON) return { ok: false, code: 'REASON_TOO_LONG' };
  return { ok: true, reason };
}
