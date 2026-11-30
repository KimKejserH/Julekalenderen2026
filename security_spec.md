# Security Specification: Drillenissen på spil

## 1. Data Invariants
1. **Master Gate & Membership**: Every `doors/{doorId}` and `progress/{doorId}` document belongs to an existing `/calendars/{calendarId}` document. Only the bootstrapped admin (`kimkejserh@gmail.com` with `email_verified == true`), verified admins in `/admins/{uid}`, or verified Google users listed in `allowedEmails` can access calendar documents.
2. **Admin-Only Door Configuration**: Only the calendar owner/admin may create, update, or delete `/calendars/{calendarId}` and `/calendars/{calendarId}/doors/{doorId}`. Recipients (`Mette Mi`) can read doors and record progress, never overwrite riddles or hiding spots.
3. **Terminal State Locking on Progress**: Once a `progress/{doorId}` document reaches `solved: true`, non-admin users cannot unsolve or mutate `solved`, `solvedByUid`, or `openedDateKey` (only an admin can reset or delete progress for testing).
4. **Temporal & Identity Integrity**: All `createdAt`, `updatedAt`, and `solvedAt` timestamps must equal `request.time`. `ownerUid` and `createdAt` are immutable after creation.
5. **Bounded Payloads & Path Hardening**: Every document ID matches `^[a-zA-Z0-9_\\-]+$` (and `day_01`..`day_24` for doors/progress). Every string has explicit `.size()` bounds and every array has `.size() <= MAX` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `auth = null` attempting `get` or `write` on `/calendars/jul2026/doors/day_01` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `auth.token.email = "kimkejserh@gmail.com"`, `email_verified = false` -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Escalation**: Non-admin user creating `/admins/{theirUid}` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Calendar**: Admin creating `/calendars/jul2026` with extra key `isSuperAdmin: true` -> `PERMISSION_DENIED`.
5. **Non-Owner Modifying Door Riddle**: Allowed recipient (`mettemi@example.com`) attempting `update` on `/calendars/jul2026/doors/day_01` -> `PERMISSION_DENIED`.
6. **Progress Identity Spoofing**: User creating `/calendars/jul2026/progress/day_01` with `solvedByUid: "another_uid"` -> `PERMISSION_DENIED`.
7. **Orphaned Progress Write**: Writing `/calendars/nonexistent/progress/day_01` when parent calendar does not exist -> `PERMISSION_DENIED`.
8. **Fake Client Timestamp**: Writing `solvedAt` as a client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Terminal State Reversal**: Non-admin updating `progress/day_01` after `solved == true` to change `solved` back to `false` -> `PERMISSION_DENIED`.
10. **Path ID Poisoning**: Creating `/calendars/jul2026/doors/invalid_1500_char_id` -> `PERMISSION_DENIED`.
11. **Oversized Array / Denial of Wallet**: Creating a door with `acceptedAnswers` containing 50 items (> 10 limit) -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Unauthorized user running `list` query on `/calendars/jul2026/doors` -> `PERMISSION_DENIED`.
