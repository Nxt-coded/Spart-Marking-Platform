# MarkSheet Firestore Security Specification

## 1. Data Invariants
1. A user profile at `/users/{userId}` can only be read or written by the verified owner (`request.auth.uid == userId`).
2. An answer key at `/answerKeys/{keyId}` must always carry `ownerId == request.auth.uid`, bounded `name`, numeric `marksPerQuestion` in `1..100`, and `entries.size() <= 300`.
3. An exam session at `/examSessions/{sessionId}` must belong to `ownerId == request.auth.uid` with `createdAt == request.time` on creation and immutable `ownerId`/`createdAt` on update.
4. A page record at `/examSessions/{sessionId}/pages/{pageId}` must verify via `get()` that the parent `/examSessions/{sessionId}` document exists and is owned by `request.auth.uid`, and that `questions` is a bounded list (`<= 100` items).

## 2. Adversarial Test Vectors ("Dirty Dozen")
1. Unauthenticated read/write on `/examSessions/s1` -> `PERMISSION_DENIED`.
2. Unverified email user writing `/answerKeys/k1` -> `PERMISSION_DENIED`.
3. Cross-user `get` on `/users/otherUid` -> `PERMISSION_DENIED`.
4. Blanket list query on `/examSessions` without `ownerId == uid` -> `PERMISSION_DENIED`.
5. Spoofed `ownerId: "victimUid"` on create `/examSessions/s2` -> `PERMISSION_DENIED`.
6. Ghost/shadow field `isAdmin: true` on `/users/uid` -> `PERMISSION_DENIED`.
7. Oversized `sessionId` (>128 chars or invalid characters) -> `PERMISSION_DENIED`.
8. Oversized `title` (>200 chars) on `/examSessions/s3` -> `PERMISSION_DENIED`.
9. Client-forged `createdAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`.
10. Mutating immutable `ownerId` or `createdAt` on update -> `PERMISSION_DENIED`.
11. Creating a page `/examSessions/otherUserSession/pages/p1` under another user's session -> `PERMISSION_DENIED`.
12. Unbounded `questions` array (>100 items) or invalid non-list type -> `PERMISSION_DENIED`.
