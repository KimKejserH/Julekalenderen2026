# Security Specification: Drillenissen på spil

## 1. Data Invariants
1. **Master Gate & Membership**: Every `doors/{doorId}`, `doorAudio/{doorId}`, `doorBlocks/{blockId}`, `progress/{doorId}`, `userProgress/{progressId}`, and `userStates/{userId}` document belongs to an existing `/calendars/{calendarId}` document. Only the bootstrapped admin (`kimkejserh@gmail.com` with `email_verified == true`), verified admins in `/admins/{uid}`, or verified Google users listed in `allowedEmails` can access calendar documents.
2. **Admin-Only Door, Block & Audio Configuration**: Only the calendar owner/admin may create, update, or delete `/calendars/{calendarId}`, `/calendars/{calendarId}/doors/{doorId}`, `/calendars/{calendarId}/doorBlocks/{blockId}`, and `/calendars/{calendarId}/doorAudio/{doorId}`. Allowed users can read doors, read `doorBlocks`, and fetch individual `doorAudio` clips (`get` only, no `list`), and record only their own progress, never overwrite riddles, sections, audio clips, or hiding spots.
3. **Per-User Progress Isolation & Terminal State Locking**: Progress documents in `userProgress/{progressId}` are strictly keyed by `{uid}_day_{dd}` and bound to `uid == request.auth.uid`. One user cannot read, list, create, or overwrite another user's progress document. Once `solved: true` is reached, non-admin users cannot reverse `solved`, `uid`, `solvedByUid`, or `openedDateKey`.
4. **Temporal & Identity Integrity**: All `createdAt`, `updatedAt`, and `solvedAt` timestamps must equal `request.time`. `ownerUid`, `uid`, `day` (on doors/doorAudio/doorBlocks/progress), and `createdAt` are immutable after creation.
5. **Bounded Payloads & Path Hardening**: Every document ID matches `^[a-zA-Z0-9_\\-]+$` (and `day_01`..`day_24` for doors/doorAudio/progress, `{uid}_day_01`..`{uid}_day_24` for `userProgress`). Every string has explicit `.size()` bounds (including `audioData <= 920000`, `doorBlocks.heading <= 120`, `doorBlocks.text <= 4000`, `doorBlocks.image <= 200000`) and every array has `.size() <= MAX` bounds. For `text_images` doors only, `nisseMessage`, `prompt`, and `hidingSpot` may be empty (`0` chars) while preserving all upper bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `auth = null` attempting `get` or `write` on `/calendars/jul2026/doors/day_01` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `auth.token.email = "kimkejserh@gmail.com"`, `email_verified = false` -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Escalation**: Non-admin user creating `/admins/{theirUid}` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Calendar**: Admin creating `/calendars/jul2026` with extra key `isSuperAdmin: true` -> `PERMISSION_DENIED`.
5. **Non-Owner Modifying Door Riddle**: Allowed user attempting `update` on `/calendars/jul2026/doors/day_01` -> `PERMISSION_DENIED`.
6. **Cross-User Progress Spoofing**: User A creating `/calendars/jul2026/userProgress/{userB}_day_01` or setting `uid: userB` -> `PERMISSION_DENIED`.
7. **Orphaned Progress Write**: Writing `/calendars/nonexistent/userProgress/{uid}_day_01` when parent calendar does not exist -> `PERMISSION_DENIED`.
8. **Fake Client Timestamp**: Writing `solvedAt` as a client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Terminal State Reversal**: Non-admin updating `userProgress/{uid}_day_01` after `solved == true` to change `solved` back to `false` -> `PERMISSION_DENIED`.
10. **Path ID Poisoning**: Creating `/calendars/jul2026/doors/invalid_1500_char_id` -> `PERMISSION_DENIED`.
11. **Oversized Array / Denial of Wallet**: Creating a door with `acceptedAnswers` containing 50 items (> 10 limit) -> `PERMISSION_DENIED`.
12. **Cross-User Progress Scraping**: Allowed user running `list` on `/calendars/jul2026/userProgress` without `where('uid', '==', auth.uid)` -> `PERMISSION_DENIED`.
