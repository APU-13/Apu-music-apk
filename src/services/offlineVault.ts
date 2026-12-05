import type { OfflineSyncQueueItem, Track } from '../types/music';

const DB_NAME = 'apu-music-offline-vault';
const DB_VERSION = 1;
const STORE_AUDIO = 'audioBlobs';
const STORE_IMPORTED = 'importedTracks';
const STORE_QUEUE = 'syncQueue';

interface StoredAudioRecord {
  trackId: string;
  blob: Blob;
  sizeBytes: number;
  downloadedAt: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'trackId' });
      }
      if (!db.objectStoreNames.contains(STORE_IMPORTED)) {
        db.createObjectStore(STORE_IMPORTED, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineAudioBlob(trackId: string, blob: Blob): Promise<number> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    const rec: StoredAudioRecord = {
      trackId,
      blob,
      sizeBytes: blob.size,
      downloadedAt: Date.now(),
    };
    tx.objectStore(STORE_AUDIO).put(rec);
    tx.oncomplete = () => resolve(blob.size);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineAudioBlob(trackId: string): Promise<Blob | null> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readonly');
    const req = tx.objectStore(STORE_AUDIO).get(trackId);
    req.onsuccess = () => {
      const rec = req.result as StoredAudioRecord | undefined;
      resolve(rec?.blob ?? null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removeOfflineAudioBlob(trackId: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    tx.objectStore(STORE_AUDIO).delete(trackId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineTrackMeta(): Promise<{ trackIds: string[]; totalBytes: number }> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readonly');
    const req = tx.objectStore(STORE_AUDIO).getAll();
    req.onsuccess = () => {
      const records = (req.result as StoredAudioRecord[]) || [];
      const trackIds = records.map((r) => r.trackId);
      const totalBytes = records.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);
      resolve({ trackIds, totalBytes });
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveImportedTrack(track: Track, audioBlob: Blob): Promise<void> {
  await saveOfflineAudioBlob(track.id, audioBlob);
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMPORTED, 'readwrite');
    tx.objectStore(STORE_IMPORTED).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getImportedTracks(): Promise<Track[]> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMPORTED, 'readonly');
    const req = tx.objectStore(STORE_IMPORTED).getAll();
    req.onsuccess = () => resolve((req.result as Track[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteImportedTrack(trackId: string): Promise<void> {
  await removeOfflineAudioBlob(trackId);
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMPORTED, 'readwrite');
    tx.objectStore(STORE_IMPORTED).delete(trackId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueOfflineSync(item: OfflineSyncQueueItem): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineSyncQueue(): Promise<OfflineSyncQueueItem[]> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readonly');
    const req = tx.objectStore(STORE_QUEUE).getAll();
    req.onsuccess = () => {
      const items = (req.result as OfflineSyncQueueItem[]) || [];
      items.sort((a, b) => a.createdAt - b.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function clearOfflineSyncItem(id: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
