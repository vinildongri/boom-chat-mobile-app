import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../config';
import { upgradeStatus } from './normalize';
const MAX_CACHED_MESSAGES_PER_ROOM = 100;
const MAX_CACHED_ROOMS = 40;
const PERSIST_DEBOUNCE_MS = 300;
export const ROOMS_STALE_MS = 30_000;
let roomsCache = [];
let hasRoomsLoaded = false;
let roomsLastSyncedAt = 0;
const messagesCache = new Map();
let hydratePromise = null;
let persistRoomsTimer = null;
let persistMessagesTimer = null;
function cancelPersistTimers() {
  if (persistRoomsTimer) {
    clearTimeout(persistRoomsTimer);
    persistRoomsTimer = null;
  }
  if (persistMessagesTimer) {
    clearTimeout(persistMessagesTimer);
    persistMessagesTimer = null;
  }
}
function schedulePersistRooms() {
  if (persistRoomsTimer) {
    clearTimeout(persistRoomsTimer);
  }
  persistRoomsTimer = setTimeout(() => {
    persistRoomsTimer = null;
    const payload = JSON.stringify({
      rooms: roomsCache,
      lastSyncedAt: roomsLastSyncedAt,
    });
    AsyncStorage.setItem(STORAGE_KEYS.ROOMS_CACHE, payload).catch(() => {
      // Ignore storage write errors.
    });
  }, PERSIST_DEBOUNCE_MS);
}
function schedulePersistMessages() {
  if (persistMessagesTimer) {
    clearTimeout(persistMessagesTimer);
  }
  persistMessagesTimer = setTimeout(() => {
    persistMessagesTimer = null;
    const entries = {};
    // Persist the most recently updated rooms (cap to avoid bloating AsyncStorage)
    const keys = Array.from(messagesCache.keys()).slice(-MAX_CACHED_ROOMS);
    keys.forEach(roomId => {
      const msgs = messagesCache.get(roomId);
      if (msgs) {
        entries[roomId] = msgs.slice(-MAX_CACHED_MESSAGES_PER_ROOM);
      }
    });
    AsyncStorage.setItem(
      STORAGE_KEYS.MESSAGES_CACHE,
      JSON.stringify(entries),
    ).catch(() => {
      // Ignore storage write errors.
    });
  }, PERSIST_DEBOUNCE_MS);
}
export async function hydrateChatCache() {
  if (hydratePromise) {
    return hydratePromise;
  }
  hydratePromise = (async () => {
    try {
      const [roomsJson, messagesJson] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.ROOMS_CACHE),
        AsyncStorage.getItem(STORAGE_KEYS.MESSAGES_CACHE),
      ]);
      if (roomsJson) {
        try {
          const parsed = JSON.parse(roomsJson);
          if (Array.isArray(parsed?.rooms)) {
            roomsCache = parsed.rooms;
            hasRoomsLoaded = parsed.rooms.length > 0;
            roomsLastSyncedAt =
              typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : 0;
          } else if (Array.isArray(parsed)) {
            roomsCache = parsed;
            hasRoomsLoaded = parsed.length > 0;
          }
        } catch {
          // Ignore malformed rooms cache.
        }
      }
      if (messagesJson) {
        try {
          const parsed = JSON.parse(messagesJson);
          if (parsed && typeof parsed === 'object') {
            Object.entries(parsed).forEach(([roomId, msgs]) => {
              if (roomId && Array.isArray(msgs) && !messagesCache.has(roomId)) {
                messagesCache.set(
                  roomId,
                  msgs.slice(-MAX_CACHED_MESSAGES_PER_ROOM),
                );
              }
            });
          }
        } catch {
          // Ignore malformed messages cache.
        }
      }
    } catch {
      // Keep empty in-memory cache on storage failure.
    }
  })();
  return hydratePromise;
}
export function getCachedRooms() {
  return roomsCache;
}
export function hasCachedRooms() {
  return hasRoomsLoaded || roomsCache.length > 0;
}
export function getRoomsLastSyncedAt() {
  return roomsLastSyncedAt;
}
export function setCachedRooms(rooms, markSynced = true) {
  roomsCache = rooms;
  hasRoomsLoaded = true;
  if (markSynced) {
    roomsLastSyncedAt = Date.now();
  }
  schedulePersistRooms();
}
export function updateCachedRoom(roomId, updater) {
  if (!roomId || roomsCache.length === 0) {
    return;
  }
  let changed = false;
  const next = roomsCache.map(room => {
    if (room.id !== roomId) {
      return room;
    }
    changed = true;
    return updater(room);
  });
  if (changed) {
    roomsCache = next;
    schedulePersistRooms();
  }
}
export function getCachedMessages(roomId) {
  if (!roomId) {
    return [];
  }
  return messagesCache.get(roomId) ?? [];
}
export function hasCachedMessages(roomId) {
  if (!roomId) {
    return false;
  }
  return messagesCache.has(roomId);
}
export function mergeMessagesById(existing, incoming) {
  const byId = new Map();
  existing.forEach(msg => {
    if (msg?.id) {
      byId.set(msg.id, msg);
    }
  });
  incoming.forEach(msg => {
    if (!msg?.id) {
      return;
    }
    const prev = byId.get(msg.id);
    if (!prev) {
      byId.set(msg.id, msg);
      return;
    }
    byId.set(msg.id, {
      ...prev,
      ...msg,
      status: upgradeStatus(prev.status, msg.status),
      isDeletedForEveryone: Boolean(
        prev.isDeletedForEveryone || msg.isDeletedForEveryone,
      ),
    });
  });
  const merged = Array.from(byId.values()).sort((a, b) => {
    const tA = new Date(a.createdAt || 0).getTime();
    const tB = new Date(b.createdAt || 0).getTime();
    if (Number.isNaN(tA) || Number.isNaN(tB)) {
      return 0;
    }
    return tA - tB;
  });
  return merged.slice(-MAX_CACHED_MESSAGES_PER_ROOM);
}
export function setCachedMessages(roomId, messages) {
  if (!roomId) {
    return;
  }
  // Keep LRU-ish ordering by deleting and re-inserting
  if (messagesCache.has(roomId)) {
    messagesCache.delete(roomId);
  }
  messagesCache.set(roomId, messages.slice(-MAX_CACHED_MESSAGES_PER_ROOM));
  schedulePersistMessages();
}
export function appendCachedMessage(roomId, message) {
  if (!roomId || !message?.id) {
    return;
  }
  const existing = messagesCache.get(roomId) ?? [];
  const idx = existing.findIndex(item => item.id === message.id);
  let next;
  if (idx >= 0) {
    next = [...existing];
    next[idx] = {
      ...existing[idx],
      ...message,
      status: upgradeStatus(existing[idx].status, message.status),
    };
  } else {
    next = [
      ...existing,
      {
        ...message,
        roomId: message.roomId || roomId,
      },
    ].slice(-MAX_CACHED_MESSAGES_PER_ROOM);
  }
  messagesCache.delete(roomId);
  messagesCache.set(roomId, next);
  schedulePersistMessages();
}
export function updateCachedMessage(roomId, messageId, patch) {
  if (!roomId || !messageId) {
    return;
  }
  const existing = messagesCache.get(roomId);
  if (!existing || existing.length === 0) {
    return;
  }
  let changed = false;
  const next = existing.map(msg => {
    if (msg.id !== messageId) {
      return msg;
    }
    changed = true;
    return typeof patch === 'function'
      ? patch(msg)
      : {
          ...msg,
          ...patch,
        };
  });
  if (changed) {
    messagesCache.set(roomId, next);
    schedulePersistMessages();
  }
}
export function removeCachedMessage(roomId, messageId) {
  if (!roomId || !messageId) {
    return;
  }
  const existing = messagesCache.get(roomId);
  if (!existing || existing.length === 0) {
    return;
  }
  const next = existing.filter(msg => msg.id !== messageId);
  if (next.length !== existing.length) {
    messagesCache.set(roomId, next);
    schedulePersistMessages();
  }
}
export function clearCachedRoomMessages(roomId) {
  if (!roomId) {
    return;
  }
  messagesCache.set(roomId, []);
  schedulePersistMessages();
}
export async function clearAllChatCache() {
  cancelPersistTimers();
  roomsCache = [];
  hasRoomsLoaded = false;
  roomsLastSyncedAt = 0;
  messagesCache.clear();
  hydratePromise = null;
  try {
    await AsyncStorage.removeMany([
      STORAGE_KEYS.ROOMS_CACHE,
      STORAGE_KEYS.MESSAGES_CACHE,
    ]);
  } catch {
    await AsyncStorage.removeItem(STORAGE_KEYS.ROOMS_CACHE).catch(() => {});
    await AsyncStorage.removeItem(STORAGE_KEYS.MESSAGES_CACHE).catch(() => {});
  }
}
