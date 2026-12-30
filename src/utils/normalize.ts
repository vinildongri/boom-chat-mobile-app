import {
  ActiveCall,
  CallParticipant,
  CallType,
  ChatMessage,
  DmRequest,
  JoinRequest,
  MediaAttachment,
  MessageReaction,
  MessageStatus,
  MessageType,
  NotificationSummary,
  ReplyPreview,
  Room,
  RoomLastMessage,
  RoomMember,
  User,
} from '../types';

type RawRecord = Record<string, any>;

function extractId(value: any): string {
  if (!value) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'object') {
    if (typeof value.$oid === 'string') {
      return value.$oid.trim();
    }
    const candidate = value.id ?? value._id ?? value.userId ?? value.uid ?? value.sub;
    if (candidate && candidate !== value) {
      return extractId(candidate);
    }
    if (
      typeof value.toHexString === 'function'
    ) {
      return String(value.toHexString());
    }
  }
  return '';
}

export function normalizeUser(raw: any): User {
  const data: RawRecord = raw && typeof raw === 'object' ? raw : {};
  const id = extractId(data.id ?? data._id ?? data.userId ?? data.sub);
  const roleValue =
    data.role === 'owner' || data.role === 'admin' || data.role === 'member'
      ? data.role
      : undefined;
  return {
    id,
    _id: data._id ? String(data._id) : undefined,
    email: data.email ? String(data.email) : undefined,
    username: String(data.username ?? data.name ?? data.email ?? 'User'),
    bio: typeof data.bio === 'string' ? data.bio : '',
    isPrivateAccount: Boolean(data.isPrivateAccount),
    isVerified:
      typeof data.isVerified === 'boolean' ? data.isVerified : undefined,
    isOnline: Boolean(data.isOnline),
    lastSeen: data.lastSeen ? String(data.lastSeen) : null,
    role: roleValue,
    isOwner: Boolean(data.isOwner || roleValue === 'owner'),
    isAdmin: Boolean(data.isAdmin || roleValue === 'admin'),
    isBlockedByMe: Boolean(data.isBlockedByMe),
    hasBlockedMe: Boolean(data.hasBlockedMe),
    hasPendingDmRequest: Boolean(data.hasPendingDmRequest),
    existingRoomId: data.existingRoomId ? String(data.existingRoomId) : null,
  };
}

export function normalizeReactions(raw: any): MessageReaction[] {
  if (!raw) {
    return [];
  }
  if (Array.isArray(raw)) {
    const grouped = new Map<string, Set<string>>();
    raw.forEach((item: RawRecord) => {
      if (!item || typeof item !== 'object') {
        return;
      }
      const emoji = String(item.emoji ?? '').trim();
      if (!emoji) {
        return;
      }
      if (!grouped.has(emoji)) {
        grouped.set(emoji, new Set());
      }
      const bucket = grouped.get(emoji)!;
      if (Array.isArray(item.users)) {
        item.users.forEach((u: any) => {
          const uid = extractId(u);
          if (uid) {
            bucket.add(uid);
          }
        });
      }
      if (Array.isArray(item.userIds)) {
        item.userIds.forEach((u: any) => {
          const uid = extractId(u);
          if (uid) {
            bucket.add(uid);
          }
        });
      }
      if (item.userId || item.user) {
        const uid = extractId(item.userId ?? item.user);
        if (uid) {
          bucket.add(uid);
        }
      }
    });

    const result: MessageReaction[] = [];
    grouped.forEach((set, emoji) => {
      const existing = raw.find(
        (r: RawRecord) => r && String(r.emoji ?? '').trim() === emoji,
      );
      const count =
        set.size > 0
          ? set.size
          : typeof existing?.count === 'number'
          ? existing.count
          : 0;
      if (count > 0) {
        result.push({ emoji, userIds: Array.from(set), count });
      }
    });
    return result;
  }

  if (typeof raw === 'object') {
    return Object.entries(raw)
      .map(([emoji, users]) => {
        if (Array.isArray(users)) {
          const ids = users.map(u => extractId(u)).filter(Boolean);
          return { emoji, userIds: ids, count: ids.length };
        }
        const count = typeof users === 'number' ? users : 0;
        return { emoji, userIds: [], count };
      })
      .filter(r => r.count > 0);
  }
  return [];
}

function normalizeReplyTo(raw: any): ReplyPreview | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const id = extractId(raw);
  if (!id && !raw.text) {
    return null;
  }
  const sender =
    raw.sender && typeof raw.sender === 'object' ? raw.sender : null;
  return {
    id,
    text: String(raw.text ?? raw.content ?? ''),
    senderId: extractId(raw.senderId ?? sender),
    senderUsername: String(
      raw.senderUsername ?? sender?.username ?? raw.username ?? 'Unknown',
    ),
    type: isValidMessageType(raw.type) ? raw.type : 'user',
  };
}

function normalizeMedia(raw: any): MediaAttachment | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const url = String(raw.url ?? raw.secureUrl ?? raw.path ?? '');
  if (!url) {
    return null;
  }
  return {
    url,
    fileName: raw.fileName ? String(raw.fileName) : undefined,
    originalName: raw.originalName
      ? String(raw.originalName)
      : raw.name
      ? String(raw.name)
      : undefined,
    mimeType: raw.mimeType
      ? String(raw.mimeType)
      : raw.mimetype
      ? String(raw.mimetype)
      : undefined,
    size: typeof raw.size === 'number' ? raw.size : undefined,
    width: typeof raw.width === 'number' ? raw.width : undefined,
    height: typeof raw.height === 'number' ? raw.height : undefined,
    duration: typeof raw.duration === 'number' ? raw.duration : undefined,
    thumbnailUrl: raw.thumbnailUrl ? String(raw.thumbnailUrl) : undefined,
  };
}

function isValidMessageType(value: any): value is MessageType {
  return (
    value === 'user' ||
    value === 'system' ||
    value === 'image' ||
    value === 'video' ||
    value === 'audio' ||
    value === 'file' ||
    value === 'call'
  );
}

export function normalizeMessageStatus(raw: any): MessageStatus {
  if (typeof raw === 'string') {
    if (raw === 'read' || raw === 'delivered' || raw === 'sent') {
      return raw;
    }
    return 'sent';
  }
  const data: RawRecord = raw && typeof raw === 'object' ? raw : {};
  if (
    data.status === 'read' ||
    data.status === 'delivered' ||
    data.status === 'sent'
  ) {
    return data.status;
  }
  if (Array.isArray(data.readBy) && data.readBy.length > 0) {
    return 'read';
  }
  if (Array.isArray(data.deliveredTo) && data.deliveredTo.length > 0) {
    return 'delivered';
  }
  return 'sent';
}

export function upgradeStatus(
  current: MessageStatus,
  next: MessageStatus,
): MessageStatus {
  const rank: Record<MessageStatus, number> = {
    sent: 1,
    delivered: 2,
    read: 3,
  };
  return rank[next] >= rank[current] ? next : current;
}

export function normalizeCallParticipant(raw: any): CallParticipant | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const userObj = raw.user && typeof raw.user === 'object' ? raw.user : null;
  const userId = extractId(raw.userId ?? raw.id ?? raw._id ?? userObj);
  if (!userId) {
    return null;
  }
  return {
    userId,
    username: String(raw.username ?? userObj?.username ?? raw.name ?? 'User'),
    isMuted: Boolean(raw.isMuted),
    isVideoOff: Boolean(raw.isVideoOff),
    isScreenSharing: Boolean(raw.isScreenSharing),
    joinedAt: raw.joinedAt ? String(raw.joinedAt) : undefined,
  };
}

export function normalizeActiveCall(raw: any): ActiveCall | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const callId = String(raw.callId ?? raw.id ?? raw._id ?? '');
  const roomId = extractId(raw.roomId ?? raw.room);
  if (!callId && !roomId) {
    return null;
  }
  const callType: CallType = raw.callType === 'video' ? 'video' : 'audio';
  const participants = Array.isArray(raw.participants)
    ? (raw.participants
        .map(normalizeCallParticipant)
        .filter(Boolean) as CallParticipant[])
    : [];
  const startedByObj =
    raw.startedBy && typeof raw.startedBy === 'object'
      ? raw.startedBy
      : raw.initiator && typeof raw.initiator === 'object'
      ? raw.initiator
      : null;

  return {
    callId: callId || roomId,
    roomId,
    roomName: raw.roomName ? String(raw.roomName) : undefined,
    isDirect: typeof raw.isDirect === 'boolean' ? raw.isDirect : undefined,
    callType,
    startedBy:
      extractId(raw.startedBy ?? raw.initiatorId ?? raw.initiator ?? raw.callerId) ||
      undefined,
    startedByUsername:
      raw.startedByUsername ??
      raw.initiatorUsername ??
      raw.callerUsername ??
      startedByObj?.username ??
      undefined,
    initiatorId:
      extractId(raw.initiatorId ?? raw.startedBy ?? raw.callerId) || undefined,
    initiatorUsername:
      raw.initiatorUsername ??
      raw.startedByUsername ??
      raw.callerUsername ??
      startedByObj?.username ??
      undefined,
    startedAt: raw.startedAt ? String(raw.startedAt) : undefined,
    status: raw.status ? String(raw.status) : undefined,
    participants,
    participantCount:
      typeof raw.participantCount === 'number'
        ? raw.participantCount
        : participants.length,
  };
}

export function normalizeMessage(raw: any): ChatMessage {
  const data: RawRecord = raw && typeof raw === 'object' ? raw : {};
  const senderObj =
    data.sender && typeof data.sender === 'object' ? data.sender : null;
  // Support raw string ObjectIds (e.g. sender: "67a..."), populated objects, and aliases.
  const senderId = extractId(
    data.senderId ??
      data.sender ??
      data.userId ??
      data.authorId ??
      data.author ??
      data.from ??
      data.fromUserId ??
      data.sender_id,
  );
  const media = normalizeMedia(data.media);

  let type: MessageType = 'user';
  if (isValidMessageType(data.type)) {
    type = data.type;
  } else if (media?.mimeType?.startsWith('image/')) {
    type = 'image';
  } else if (media?.mimeType?.startsWith('video/')) {
    type = 'video';
  } else if (media?.mimeType?.startsWith('audio/')) {
    type = 'audio';
  } else if (media) {
    type = 'file';
  }

  return {
    id: extractId(data.id ?? data._id ?? data.messageId) || String(Date.now() + Math.random()),
    roomId: extractId(data.roomId ?? data.room),
    senderId,
    senderUsername: String(
      data.senderUsername ??
        senderObj?.username ??
        data.authorUsername ??
        data.username ??
        (type === 'system' || type === 'call' ? 'System' : 'User'),
    ),
    text: String(data.text ?? data.content ?? data.caption ?? ''),
    type,
    media,
    reactions: normalizeReactions(data.reactions),
    replyTo: normalizeReplyTo(data.replyTo),
    isEdited: Boolean(data.isEdited || data.editedAt),
    isDeletedForEveryone: Boolean(
      data.isDeletedForEveryone || data.deletedForEveryone || data.isDeleted,
    ),
    status: normalizeMessageStatus(data),
    createdAt: data.createdAt
      ? String(data.createdAt)
      : data.timestamp
      ? String(data.timestamp)
      : new Date().toISOString(),
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
  };
}

function normalizeLastMessage(raw: any): RoomLastMessage | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const senderObj =
    raw.sender && typeof raw.sender === 'object' ? raw.sender : null;
  return {
    id: extractId(raw.id ?? raw._id ?? raw.messageId) || undefined,
    text: String(raw.text ?? raw.content ?? raw.caption ?? ''),
    type: isValidMessageType(raw.type) ? raw.type : 'user',
    senderId:
      extractId(
        raw.senderId ??
          raw.sender ??
          raw.userId ??
          raw.authorId ??
          raw.author ??
          raw.from ??
          raw.sender_id,
      ) || undefined,
    senderUsername: raw.senderUsername ?? senderObj?.username ?? undefined,
    status: normalizeMessageStatus(raw),
    isDeletedForEveryone: Boolean(
      raw.isDeletedForEveryone || raw.deletedForEveryone || raw.isDeleted,
    ),
    createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
  };
}

export function normalizeRoom(raw: any, currentUserId?: string): Room {
  const data: RawRecord = raw && typeof raw === 'object' ? raw : {};
  const id = extractId(data);
  const ownerId =
    extractId(data.ownerId ?? data.owner ?? data.createdBy) || null;
  const adminIds: string[] = Array.isArray(data.admins)
    ? data.admins.map((a: any) => extractId(a)).filter(Boolean)
    : [];

  const members: RoomMember[] | undefined = Array.isArray(data.members)
    ? data.members
        .map((m: any) => {
          const userSource =
            m && typeof m === 'object' && m.user && typeof m.user === 'object'
              ? {
                  ...m.user,
                  role: m.role,
                  isAdmin: m.isAdmin,
                  isOwner: m.isOwner,
                }
              : m;
          const u = normalizeUser(userSource);
          const isMemberOwner = Boolean(
            u.isOwner || (ownerId && u.id === ownerId),
          );
          const isMemberAdmin = Boolean(u.isAdmin || adminIds.includes(u.id));
          return {
            ...u,
            isOwner: isMemberOwner,
            isAdmin: isMemberAdmin,
            role: isMemberOwner
              ? ('owner' as const)
              : isMemberAdmin
              ? ('admin' as const)
              : u.role ?? ('member' as const),
            joinedAt: m?.joinedAt ? String(m.joinedAt) : undefined,
          };
        })
        .filter((m: RoomMember) => Boolean(m.id))
    : undefined;

  const isDirect = Boolean(
    data.isDirect || data.type === 'direct' || data.roomType === 'direct',
  );
  const otherUser = data.otherUser ? normalizeUser(data.otherUser) : null;
  const name = String(
    data.name ?? (isDirect && otherUser ? otherUser.username : 'Chat'),
  );
  const isOwner = Boolean(
    data.isOwner || (currentUserId && ownerId && ownerId === currentUserId),
  );
  const isAdmin = Boolean(
    data.isAdmin ||
      isOwner ||
      (currentUserId && adminIds.includes(currentUserId)),
  );
  const memberCount =
    typeof data.memberCount === 'number'
      ? data.memberCount
      : typeof data.membersCount === 'number'
      ? data.membersCount
      : members?.length ?? 0;

  return {
    id,
    name,
    description: typeof data.description === 'string' ? data.description : '',
    isDirect,
    isDefault: Boolean(
      data.isDefault || (!isDirect && name.trim().toLowerCase() === 'general'),
    ),
    isPrivate: Boolean(data.isPrivate),
    adminsOnlyChat: Boolean(data.adminsOnlyChat),
    isOwner,
    isAdmin,
    isMember: typeof data.isMember === 'boolean' ? data.isMember : true,
    hasPendingRequest: Boolean(
      data.hasPendingRequest ||
        data.joinRequestPending ||
        data.requestStatus === 'pending',
    ),
    memberCount,
    members,
    ownerId,
    unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : 0,
    lastMessage: normalizeLastMessage(data.lastMessage),
    otherUser,
    activeCall: normalizeActiveCall(data.activeCall),
    isBlockedByMe: Boolean(data.isBlockedByMe || otherUser?.isBlockedByMe),
    hasBlockedMe: Boolean(data.hasBlockedMe || otherUser?.hasBlockedMe),
    pendingRequestsCount:
      typeof data.pendingRequestsCount === 'number'
        ? data.pendingRequestsCount
        : 0,
    createdAt: data.createdAt ? String(data.createdAt) : undefined,
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
  };
}

export function normalizeDmRequest(raw: any): DmRequest {
  const data: RawRecord = raw && typeof raw === 'object' ? raw : {};
  const fromSource =
    data.fromUser ?? data.from ?? data.sender ?? data.user ?? data;
  const fromUser = normalizeUser(fromSource);
  return {
    id: extractId(data) || fromUser.id,
    fromUser,
    createdAt: data.createdAt ? String(data.createdAt) : undefined,
  };
}

export function normalizeJoinRequest(
  raw: any,
  fallbackRoomId = '',
): JoinRequest {
  const data: RawRecord = raw && typeof raw === 'object' ? raw : {};
  const userSource = data.user ?? data.requester ?? data.fromUser ?? data;
  const user = normalizeUser(userSource);
  return {
    id: extractId(data) || user.id,
    user,
    roomId: extractId(data.roomId ?? data.room) || fallbackRoomId,
    createdAt: data.createdAt ? String(data.createdAt) : undefined,
  };
}

export function normalizeNotifications(raw: any): NotificationSummary {
  const data: RawRecord = raw && typeof raw === 'object' ? raw : {};
  return {
    unreadMessagesTotal:
      typeof data.unreadMessagesTotal === 'number'
        ? data.unreadMessagesTotal
        : 0,
    pendingDmRequestsCount:
      typeof data.pendingDmRequestsCount === 'number'
        ? data.pendingDmRequestsCount
        : 0,
    pendingGroupRequestsCount:
      typeof data.pendingGroupRequestsCount === 'number'
        ? data.pendingGroupRequestsCount
        : 0,
  };
}

export function unwrapList<T>(payload: any, keys: string[]): T[] {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (payload && typeof payload === 'object') {
    for (const key of keys) {
      if (Array.isArray(payload[key])) {
        return payload[key];
      }
    }
  }
  return [];
}
