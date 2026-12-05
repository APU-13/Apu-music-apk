# APU Music Firestore Security Specification

## 1. Data Invariants
1. **Owner-Only User Sync & PII Isolation**: `/users/{userId}` documents can only be read, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`. Blanket `list` queries on `/users` are strictly denied.
2. **Master Gate on Subcollections**: `/users/{userId}/devices/{deviceId}` and `/users/{userId}/playlists/{playlistId}` require the parent `/users/{userId}` document to exist (`exists(...)`) and strictly match `ownerId == userId == request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `hostId`, `id`, `deviceId`, `roomId`, and `createdAt` are strictly immutable after creation. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
4. **Action-Based Updates & Terminal Locking**: `/jamRooms/{roomId}` updates are partitioned into explicit actions (`playback_sync` and `end_session`) using `affectedKeys().hasOnly(...)` and strictly reject all modifications once `existing().status == 'ended'`.
5. **Bounded Arrays & String Limits**: Every string validates `.size()` against `firebase-blueprint.json` maxLength bounds; arrays (`eqGains == 15`, `downloadedTrackIds <= 100`, `likedTrackIds <= 200`, `trackIds <= 100`) are bounded and element-type guarded.
6. **ID Poisoning Guard**: Every single-document operation (`get`, `create`, `update`, `delete`) validates path IDs against `^[a-zA-Z0-9_\-]+$` with `size() <= 128`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/{uid}` -> DENIED.
2. **Cross-User Profile Read**: User B attempts `get` on `/users/{userA}` -> DENIED.
3. **Shadow Ghost Field Injection**: User A updates `/users/{uid}` including extra field `isAdmin: true` -> DENIED.
4. **Spoofed Owner ID on Playlist**: User A creates `/users/{userA}/playlists/pl-1` with `ownerId: "userB"` -> DENIED.
5. **Forged Client Timestamp**: User A creates playlist with `createdAt` set to a past timestamp instead of `request.time` -> DENIED.
6. **Orphaned Device Write**: User creates `/users/{uid}/devices/dev1` when parent `/users/{uid}` does not exist -> DENIED.
7. **Unbounded Array / DoW Payload**: User updates `/users/{uid}` with `eqGains` containing 50 elements or non-number values -> DENIED.
8. **ID Poisoning**: Attacker attempts `get` or `create` with a 300-character or special-character document ID -> DENIED.
9. **Non-Host Jam Hijack**: Guest user attempts to update `currentTrackId` on another user's `/jamRooms/{roomId}` -> DENIED.
10. **Terminal State Resurrection**: Host attempts to change `status` from `'ended'` back to `'active'` on `/jamRooms/{roomId}` -> DENIED.
11. **Ended Room Chat Spam**: User attempts to post to `/jamRooms/{roomId}/messages/{msgId}` after room status is `'ended'` -> DENIED.
12. **Blanket Collection Scraping**: Authenticated user attempts `list` on `/users` or `/jamRooms` -> DENIED.
