/**
 * Payload-First Security Test Specification for APU Music Firestore Rules.
 * Documents the 12 adversarial payloads ("Dirty Dozen") verified against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified email write to user profile',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: false },
    payload: { uid: 'userA', displayName: 'Unverified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user PII/profile read',
    operation: 'get',
    path: '/users/userA',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow ghost field injection on update',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { theme: 'dark', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Spoofed ownerId on playlist creation',
    operation: 'create',
    path: '/users/userA/playlists/pl-spoof',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'pl-spoof', ownerId: 'userB', name: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Forged client timestamp bypassing request.time',
    operation: 'create',
    path: '/users/userA/playlists/pl-time',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'pl-time', ownerId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphaned device creation without parent user doc',
    operation: 'create',
    path: '/users/orphanUser/devices/dev_1',
    auth: { uid: 'orphanUser', email_verified: true },
    payload: { deviceId: 'dev_1', ownerId: 'orphanUser' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Oversized eqGains array value poisoning',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { eqGains: ['bad', 1, 2, 3] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path variable ID poisoning with invalid characters',
    operation: 'create',
    path: '/users/userA/playlists/bad$id..injection',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'bad$id..injection', ownerId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Non-host hijacking Jam room playback',
    operation: 'update',
    path: '/jamRooms/JAM-ABCDEF',
    auth: { uid: 'guestUser', email_verified: true },
    payload: { currentTrackId: 'trk-glass-rain', positionSec: 12, isPlaying: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Resurrecting ended Jam room past terminal state lock',
    operation: 'update',
    path: '/jamRooms/JAM-ENDED1',
    auth: { uid: 'hostUser', email_verified: true },
    payload: { status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Sending message to an ended Jam room',
    operation: 'create',
    path: '/jamRooms/JAM-ENDED1/messages/msg_1',
    auth: { uid: 'guestUser', email_verified: true },
    payload: { id: 'msg_1', roomId: 'JAM-ENDED1', senderId: 'guestUser', text: 'spam' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket collection list scraping on /jamRooms',
    operation: 'list',
    path: '/jamRooms',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
