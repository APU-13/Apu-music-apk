import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  DeviceSession,
  JamMessage,
  JamRoom,
  UserPlaylist,
  UserSyncSettings,
} from '../types/music';

function sanitizeId(raw: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : 'id-' + Date.now();
}

export function getOrCreateDeviceInfo(): {
  deviceId: string;
  deviceName: string;
  platform: 'desktop' | 'mobile' | 'tablet';
} {
  const existingId = localStorage.getItem('apu_device_id');
  const deviceId = existingId && /^[a-zA-Z0-9_\-]{4,64}$/.test(existingId)
    ? existingId
    : sanitizeId(`dev_${Math.random().toString(36).slice(2, 10)}`, 32);
  localStorage.setItem('apu_device_id', deviceId);

  const ua = navigator.userAgent.toLowerCase();
  let platform: 'desktop' | 'mobile' | 'tablet' = 'desktop';
  if (/ipad|tablet/.test(ua)) platform = 'tablet';
  else if (/iphone|android.*mobile|mobile/.test(ua)) platform = 'mobile';

  let osLabel = 'Web Browser';
  if (ua.includes('mac')) osLabel = 'macOS';
  else if (ua.includes('windows')) osLabel = 'Windows';
  else if (ua.includes('iphone')) osLabel = 'iPhone';
  else if (ua.includes('ipad')) osLabel = 'iPad';
  else if (ua.includes('android')) osLabel = 'Android';
  else if (ua.includes('linux')) osLabel = 'Linux';

  const browserLabel = ua.includes('edg')
    ? 'Edge'
    : ua.includes('chrome')
    ? 'Chrome'
    : ua.includes('safari')
    ? 'Safari'
    : ua.includes('firefox')
    ? 'Firefox'
    : 'Web';

  return {
    deviceId,
    deviceName: `${osLabel} · ${browserLabel}`.slice(0, 80),
    platform,
  };
}

export async function saveUserSyncProfile(
  uid: string,
  displayName: string,
  photoURL: string,
  settings: UserSyncSettings
): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const payload = {
    uid: safeUid,
    displayName: (displayName || 'APU Listener').slice(0, 80),
    photoURL: (photoURL || '').slice(0, 500),
    theme: settings.theme,
    offlineMode: Boolean(settings.offlineMode),
    eqPreset: settings.eqPreset.slice(0, 64),
    eqGains: settings.eqGains.slice(0, 15).map((n) => Math.max(-12, Math.min(12, Number(n) || 0))),
    adaptiveEnv: settings.adaptiveEnv,
    crossfadeSec: Math.max(0, Math.min(12, Number(settings.crossfadeSec) || 0)),
    replayGain: Boolean(settings.replayGain),
    lyricStyle: settings.lyricStyle,
    downloadedTrackIds: settings.downloadedTrackIds.slice(0, 100).map((s) => String(s).slice(0, 128)),
    likedTrackIds: settings.likedTrackIds.slice(0, 200).map((s) => String(s).slice(0, 128)),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: payload.displayName,
        photoURL: payload.photoURL,
        theme: payload.theme,
        offlineMode: payload.offlineMode,
        eqPreset: payload.eqPreset,
        eqGains: payload.eqGains,
        adaptiveEnv: payload.adaptiveEnv,
        crossfadeSec: payload.crossfadeSec,
        replayGain: payload.replayGain,
        lyricStyle: payload.lyricStyle,
        downloadedTrackIds: payload.downloadedTrackIds,
        likedTrackIds: payload.likedTrackIds,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadUserSyncProfile(
  uid: string
): Promise<Omit<UserSyncSettings, 'favoriteArtists'> | null> {
  const safeUid = sanitizeId(uid, 128);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      theme: d.theme === 'light' ? 'light' : 'dark',
      offlineMode: Boolean(d.offlineMode),
      eqPreset: typeof d.eqPreset === 'string' ? d.eqPreset : 'Flat Reference',
      eqGains: Array.isArray(d.eqGains) && d.eqGains.length === 15 ? d.eqGains : new Array(15).fill(0),
      adaptiveEnv: d.adaptiveEnv ?? 'off',
      crossfadeSec: typeof d.crossfadeSec === 'number' ? d.crossfadeSec : 3,
      replayGain: typeof d.replayGain === 'boolean' ? d.replayGain : true,
      lyricStyle: d.lyricStyle === 'halo' || d.lyricStyle === 'letter' ? d.lyricStyle : 'flow',
      downloadedTrackIds: Array.isArray(d.downloadedTrackIds) ? d.downloadedTrackIds : [],
      likedTrackIds: Array.isArray(d.likedTrackIds) ? d.likedTrackIds : [],
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function pushDeviceSession(
  uid: string,
  session: Omit<DeviceSession, 'ownerId' | 'updatedAtMs'>
): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const safeDevId = sanitizeId(session.deviceId, 64);
  const path = `users/${safeUid}/devices/${safeDevId}`;
  const ref = doc(db, 'users', safeUid, 'devices', safeDevId);

  const mutableFields = {
    deviceName: session.deviceName.slice(0, 80),
    platform: session.platform,
    currentTrackId: session.currentTrackId.slice(0, 128),
    currentTrackTitle: session.currentTrackTitle.slice(0, 120),
    currentTrackArtist: session.currentTrackArtist.slice(0, 120),
    positionSec: Math.max(0, Math.round(session.positionSec * 10) / 10),
    isPlaying: Boolean(session.isPlaying),
    isActive: Boolean(session.isActive),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        deviceId: safeDevId,
        ownerId: safeUid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeUserDevices(
  uid: string,
  onDevices: (devices: DeviceSession[]) => void
): () => void {
  const safeUid = sanitizeId(uid, 128);
  const path = `users/${safeUid}/devices`;
  const q = query(
    collection(db, 'users', safeUid, 'devices'),
    where('ownerId', '==', safeUid),
    limit(15)
  );
  return onSnapshot(
    q,
    (snap) => {
      const devices: DeviceSession[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.updatedAt as Timestamp | undefined;
        return {
          deviceId: String(data.deviceId || d.id),
          ownerId: String(data.ownerId || safeUid),
          deviceName: String(data.deviceName || 'Device'),
          platform: data.platform === 'mobile' || data.platform === 'tablet' ? data.platform : 'desktop',
          currentTrackId: String(data.currentTrackId || ''),
          currentTrackTitle: String(data.currentTrackTitle || ''),
          currentTrackArtist: String(data.currentTrackArtist || ''),
          positionSec: Number(data.positionSec) || 0,
          isPlaying: Boolean(data.isPlaying),
          isActive: Boolean(data.isActive),
          updatedAtMs: ts ? ts.toMillis() : Date.now(),
        };
      });
      devices.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onDevices(devices);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function saveUserPlaylistToCloud(uid: string, playlist: UserPlaylist): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const safeId = sanitizeId(playlist.id, 128);
  const path = `users/${safeUid}/playlists/${safeId}`;
  const ref = doc(db, 'users', safeUid, 'playlists', safeId);

  const mutable = {
    name: playlist.name.slice(0, 100),
    description: playlist.description.slice(0, 300),
    mood: playlist.mood.slice(0, 64),
    accentColor: playlist.accentColor.slice(0, 32),
    recommendedEqPreset: playlist.recommendedEqPreset.slice(0, 64),
    trackIds: playlist.trackIds.slice(0, 100).map((t) => String(t).slice(0, 128)),
    isOfflineSynced: Boolean(playlist.isOfflineSynced),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        id: safeId,
        ownerId: safeUid,
        ...mutable,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteUserPlaylistFromCloud(uid: string, playlistId: string): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const safeId = sanitizeId(playlistId, 128);
  const path = `users/${safeUid}/playlists/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'playlists', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadUserPlaylistsFromCloud(uid: string): Promise<UserPlaylist[]> {
  const safeUid = sanitizeId(uid, 128);
  const path = `users/${safeUid}/playlists`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', safeUid, 'playlists'),
        where('ownerId', '==', safeUid),
        limit(40)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt as Timestamp | undefined;
      return {
        id: String(data.id || d.id),
        name: String(data.name || 'Playlist'),
        description: String(data.description || ''),
        mood: String(data.mood || 'Custom'),
        accentColor: String(data.accentColor || '#d97706'),
        recommendedEqPreset: String(data.recommendedEqPreset || 'Flat Reference'),
        trackIds: Array.isArray(data.trackIds) ? data.trackIds : [],
        isOfflineSynced: Boolean(data.isOfflineSynced),
        createdAt: ts ? ts.toMillis() : Date.now(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- APU JAM (Real-Time Listen Together Rooms) ---

export async function createJamRoom(
  hostUid: string,
  hostName: string,
  title: string,
  currentTrackId: string,
  positionSec: number,
  isPlaying: boolean
): Promise<string> {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  const roomId = `JAM-${code}`;
  const path = `jamRooms/${roomId}`;
  try {
    await setDoc(doc(db, 'jamRooms', roomId), {
      roomId,
      hostId: sanitizeId(hostUid, 128),
      hostName: (hostName || 'Host').slice(0, 80),
      title: (title || 'APU Listening Session').slice(0, 100),
      currentTrackId: currentTrackId.slice(0, 128),
      positionSec: Math.max(0, Math.round(positionSec * 10) / 10),
      isPlaying: Boolean(isPlaying),
      status: 'active',
      listenerCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return roomId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateJamPlayback(
  roomId: string,
  currentTrackId: string,
  positionSec: number,
  isPlaying: boolean
): Promise<void> {
  const safeRoom = sanitizeId(roomId, 32);
  const path = `jamRooms/${safeRoom}`;
  try {
    await updateDoc(doc(db, 'jamRooms', safeRoom), {
      currentTrackId: currentTrackId.slice(0, 128),
      positionSec: Math.max(0, Math.round(positionSec * 10) / 10),
      isPlaying: Boolean(isPlaying),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function endJamRoom(roomId: string): Promise<void> {
  const safeRoom = sanitizeId(roomId, 32);
  const path = `jamRooms/${safeRoom}`;
  try {
    await updateDoc(doc(db, 'jamRooms', safeRoom), {
      status: 'ended',
      isPlaying: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeJamRoom(
  roomId: string,
  onRoom: (room: JamRoom | null) => void,
  onError?: (err: Error) => void
): () => void {
  const safeRoom = sanitizeId(roomId, 32);
  const path = `jamRooms/${safeRoom}`;
  return onSnapshot(
    doc(db, 'jamRooms', safeRoom),
    (snap) => {
      if (!snap.exists()) {
        onRoom(null);
        return;
      }
      const d = snap.data();
      const ts = d.updatedAt as Timestamp | undefined;
      onRoom({
        roomId: String(d.roomId || snap.id),
        hostId: String(d.hostId || ''),
        hostName: String(d.hostName || 'Host'),
        title: String(d.title || 'APU Jam'),
        currentTrackId: String(d.currentTrackId || ''),
        positionSec: Number(d.positionSec) || 0,
        isPlaying: Boolean(d.isPlaying),
        status: d.status === 'ended' ? 'ended' : 'active',
        listenerCount: Number(d.listenerCount) || 1,
        updatedAtMs: ts ? ts.toMillis() : Date.now(),
      });
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function sendJamMessage(
  roomId: string,
  senderUid: string,
  senderName: string,
  text: string,
  trackId?: string
): Promise<void> {
  const safeRoom = sanitizeId(roomId, 32);
  const msgId = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, 64);
  const path = `jamRooms/${safeRoom}/messages/${msgId}`;
  const payload: Record<string, unknown> = {
    id: msgId,
    roomId: safeRoom,
    senderId: sanitizeId(senderUid, 128),
    senderName: (senderName || 'Listener').slice(0, 80),
    text: text.trim().slice(0, 240),
    createdAt: serverTimestamp(),
  };
  if (trackId) {
    payload.trackId = trackId.slice(0, 128);
  }
  try {
    await setDoc(doc(db, 'jamRooms', safeRoom, 'messages', msgId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeJamMessages(
  roomId: string,
  onMessages: (msgs: JamMessage[]) => void
): () => void {
  const safeRoom = sanitizeId(roomId, 32);
  const path = `jamRooms/${safeRoom}/messages`;
  const q = query(
    collection(db, 'jamRooms', safeRoom, 'messages'),
    where('roomId', '==', safeRoom),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const msgs: JamMessage[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as Timestamp | undefined;
        return {
          id: String(data.id || d.id),
          roomId: String(data.roomId || safeRoom),
          senderId: String(data.senderId || ''),
          senderName: String(data.senderName || 'Listener'),
          text: String(data.text || ''),
          trackId: typeof data.trackId === 'string' ? data.trackId : undefined,
          createdAtMs: ts ? ts.toMillis() : Date.now(),
        };
      });
      msgs.sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
      onMessages(msgs);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}
