import { SOCKET_URL } from '../src/config';
import {
  formatMessagePreview,
  parseTextWithLinks,
  resolveMediaUrl,
} from '../src/utils/format';
import {
  appendCachedMessage,
  clearAllChatCache,
  clearCachedRoomMessages,
  getCachedMessages,
  getCachedRooms,
  mergeMessagesById,
  removeCachedMessage,
  setCachedMessages,
  setCachedRooms,
  updateCachedMessage,
} from '../src/utils/chatCache';
import {
  normalizeActiveCall,
  normalizeMessage,
  normalizeReactions,
  normalizeRoom,
  upgradeStatus,
} from '../src/utils/normalize';
describe('format utilities', () => {
  test('parseTextWithLinks detects http, https, and www URLs cleanly', () => {
    const segments = parseTextWithLinks(
      'Check https://boomchat.dev/docs and www.example.com!',
    );
    expect(segments).toEqual([
      {
        text: 'Check ',
      },
      {
        text: 'https://boomchat.dev/docs',
        url: 'https://boomchat.dev/docs',
      },
      {
        text: ' and ',
      },
      {
        text: 'www.example.com',
        url: 'https://www.example.com',
      },
      {
        text: '!',
      },
    ]);
  });
  test('formatMessagePreview handles own, other, and media messages', () => {
    expect(
      formatMessagePreview(
        {
          text: 'Hello',
          senderId: 'u1',
          senderUsername: 'alice',
          type: 'user',
        },
        'u1',
      ),
    ).toBe('You: Hello');
    expect(
      formatMessagePreview(
        {
          text: '',
          senderId: 'u2',
          senderUsername: 'bob',
          type: 'image',
        },
        'u1',
      ),
    ).toBe('bob: Photo');
  });
  test('resolveMediaUrl prefixes relative paths with SOCKET_URL', () => {
    expect(resolveMediaUrl('/uploads/pic.png')).toBe(
      `${SOCKET_URL}/uploads/pic.png`,
    );
    expect(resolveMediaUrl('https://cdn.example.com/a.jpg')).toBe(
      'https://cdn.example.com/a.jpg',
    );
  });
});
describe('normalize utilities', () => {
  test('normalizeReactions handles array and map formats', () => {
    const fromArray = normalizeReactions([
      {
        emoji: '👍',
        users: ['u1', 'u2'],
      },
      {
        emoji: '❤️',
        userIds: ['u1'],
      },
    ]);
    expect(fromArray).toEqual([
      {
        emoji: '👍',
        userIds: ['u1', 'u2'],
        count: 2,
      },
      {
        emoji: '❤️',
        userIds: ['u1'],
        count: 1,
      },
    ]);
    const fromMap = normalizeReactions({
      '😂': ['u3'],
    });
    expect(fromMap).toEqual([
      {
        emoji: '😂',
        userIds: ['u3'],
        count: 1,
      },
    ]);
  });
  test('normalizeMessage and normalizeRoom resolve _id aliases and roles', () => {
    const msg = normalizeMessage({
      _id: 'm1',
      room: 'r1',
      sender: {
        _id: 'u1',
        username: 'alice',
      },
      text: 'hi',
      type: 'user',
      status: 'read',
    });
    expect(msg.id).toBe('m1');
    expect(msg.roomId).toBe('r1');
    expect(msg.senderId).toBe('u1');
    expect(msg.senderUsername).toBe('alice');
    expect(msg.status).toBe('read');
    const room = normalizeRoom(
      {
        _id: 'r1',
        name: 'General',
        owner: 'u1',
        admins: ['u2'],
        isPrivate: false,
      },
      'u1',
    );
    expect(room.id).toBe('r1');
    expect(room.isOwner).toBe(true);
    expect(room.isAdmin).toBe(true);
    expect(room.isDefault).toBe(true);
  });
  test('upgradeStatus never downgrades message status', () => {
    expect(upgradeStatus('sent', 'delivered')).toBe('delivered');
    expect(upgradeStatus('delivered', 'read')).toBe('read');
    expect(upgradeStatus('read', 'delivered')).toBe('read');
    expect(upgradeStatus('read', 'sent')).toBe('read');
    expect(upgradeStatus('delivered', 'sent')).toBe('delivered');
  });
  test('normalizeActiveCall parses participants and call metadata', () => {
    const call = normalizeActiveCall({
      callId: 'c1',
      roomId: 'r1',
      callType: 'video',
      startedByUsername: 'alice',
      participants: [
        {
          userId: 'u1',
          username: 'alice',
          isMuted: false,
          isVideoOff: false,
        },
        {
          userId: 'u2',
          username: 'bob',
          isMuted: true,
          isVideoOff: true,
        },
      ],
    });
    expect(call?.callId).toBe('c1');
    expect(call?.callType).toBe('video');
    expect(call?.participantCount).toBe(2);
    expect(call?.participants[1].isMuted).toBe(true);
  });
  test('normalizeMessage extracts senderId from raw string ObjectId and aliases', () => {
    const fromRawString = normalizeMessage({
      _id: 'm2',
      roomId: 'r1',
      sender: '67a9f1234567890abcdef123',
      senderUsername: 'vinil',
      text: 'right side check',
    });
    expect(fromRawString.senderId).toBe('67a9f1234567890abcdef123');
    expect(fromRawString.senderUsername).toBe('vinil');
    const fromAuthor = normalizeMessage({
      messageId: 'm3',
      room: 'r1',
      author: {
        $oid: '67a9f0000000000000000001',
      },
      text: 'alias check',
    });
    expect(fromAuthor.id).toBe('m3');
    expect(fromAuthor.senderId).toBe('67a9f0000000000000000001');
  });
});
describe('chatCache utilities', () => {
  afterEach(async () => {
    await clearAllChatCache();
  });
  test('caches rooms and messages with dedup, update, remove, and clear', async () => {
    setCachedRooms([
      normalizeRoom(
        {
          _id: 'r1',
          name: 'General',
          isPrivate: false,
        },
        'u1',
      ),
    ]);
    expect(getCachedRooms()).toHaveLength(1);
    const m1 = normalizeMessage({
      _id: 'm1',
      roomId: 'r1',
      senderId: 'u1',
      text: 'hello',
      status: 'sent',
      createdAt: '2026-12-30T10:00:00.000Z',
    });
    const m2 = normalizeMessage({
      _id: 'm2',
      roomId: 'r1',
      senderId: 'u2',
      text: 'hey!',
      status: 'delivered',
      createdAt: '2026-12-30T10:01:00.000Z',
    });
    setCachedMessages('r1', [m1]);
    appendCachedMessage('r1', m2);
    appendCachedMessage('r1', {
      ...m1,
      status: 'read',
    });
    expect(getCachedMessages('r1')).toHaveLength(2);
    expect(getCachedMessages('r1')[0].status).toBe('read');
    updateCachedMessage('r1', 'm1', {
      text: 'hello edited',
      isEdited: true,
    });
    expect(getCachedMessages('r1')[0].text).toBe('hello edited');
    const merged = mergeMessagesById(getCachedMessages('r1'), [
      {
        ...m1,
        status: 'sent',
      },
    ]);
    expect(merged[0].status).toBe('read');
    removeCachedMessage('r1', 'm2');
    expect(getCachedMessages('r1')).toHaveLength(1);
    clearCachedRoomMessages('r1');
    expect(getCachedMessages('r1')).toHaveLength(0);
    await clearAllChatCache();
    expect(getCachedRooms()).toHaveLength(0);
  });
});
