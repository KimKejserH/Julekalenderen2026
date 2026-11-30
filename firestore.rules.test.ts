/**
 * Security Rules Verification Spec for Drillenissen på spil.
 * Maps the 12 adversarial payloads from security_spec.md to expected PERMISSION_DENIED outcomes.
 */

export const DIRTY_DOZEN_TESTS = [
  { name: 'Unauthenticated read/write on door', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email spoof for admin email', expected: 'PERMISSION_DENIED' },
  { name: 'Non-admin self-escalation to /admins', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection on /calendars/jul2026', expected: 'PERMISSION_DENIED' },
  { name: 'Non-owner updating door riddle/hidingSpot', expected: 'PERMISSION_DENIED' },
  { name: 'Progress solvedByUid identity spoofing', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned progress write without parent calendar', expected: 'PERMISSION_DENIED' },
  { name: 'Client-forged solvedAt timestamp', expected: 'PERMISSION_DENIED' },
  { name: 'Non-admin reversing solved=true terminal state', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid door ID path poisoning', expected: 'PERMISSION_DENIED' },
  { name: 'Oversized acceptedAnswers array (>10)', expected: 'PERMISSION_DENIED' },
  { name: 'Unauthorized list scraping on /doors', expected: 'PERMISSION_DENIED' },
] as const;
