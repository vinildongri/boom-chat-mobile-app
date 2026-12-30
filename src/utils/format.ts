import { SOCKET_URL } from '../config';
import {
  AVATAR_PALETTE,
  GROUP_SENDER_DARK_PALETTE,
  GROUP_SENDER_LIGHT_PALETTE,
} from '../theme/colors';
import { ChatMessage, Room, RoomLastMessage } from '../types';

export function getInitials(name?: string): string {
  const clean = (name || '?').trim();
  if (!clean) {
    return '?';
  }
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function getAvatarColor(seed?: string): string {
  const str = seed || 'boom';
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % 2147483647;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function getSenderNameColor(seed?: string, isDark = true): string {
  const palette = isDark
    ? GROUP_SENDER_DARK_PALETTE
    : GROUP_SENDER_LIGHT_PALETTE;
  const str = seed || 'user';
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 37 + str.charCodeAt(i)) % 2147483647;
  }
  return palette[Math.abs(hash) % palette.length];
}

export function isSameCalendarDay(a?: string | null, b?: string | null): boolean {
  if (!a || !b) {
    return false;
  }
  const dateA = new Date(a);
  const dateB = new Date(b);
  if (Number.isNaN(dateA.getTime()) || Number.isNaN(dateB.getTime())) {
    return false;
  }
  return (
    dateA.getFullYear() === dateB.getFullYear() &&
    dateA.getMonth() === dateB.getMonth() &&
    dateA.getDate() === dateB.getDate()
  );
}

export function formatDateSeparator(iso?: string | null): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const now = new Date();
  if (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  ) {
    return 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], {
    month: 'long',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatMessageTime(iso?: string | null): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatRoomTime(iso?: string | null): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatLastSeen(
  isOnline?: boolean,
  lastSeen?: string | null,
): string {
  if (isOnline) {
    return 'online';
  }
  if (!lastSeen) {
    return 'offline';
  }
  const date = new Date(lastSeen);
  if (Number.isNaN(date.getTime())) {
    return 'offline';
  }
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60 * 1000) {
    return 'last seen just now';
  }
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) {
    return `last seen today at ${date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) {
    return `last seen yesterday at ${date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
  return `last seen ${date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  })}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) {
    return '';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) {
    return '';
  }
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('file://') ||
    url.startsWith('content://') ||
    url.startsWith('data:')
  ) {
    return url;
  }
  const normalizedBase = SOCKET_URL.replace(/\/+$/, '');
  const normalizedPath = url.startsWith('/') ? url : `/${url}`;
  return `${normalizedBase}${normalizedPath}`;
}

export function getRoomDisplayName(room: Room): string {
  if (room.isDirect && room.otherUser?.username) {
    return room.otherUser.username;
  }
  return room.name || 'Chat';
}

export function formatMessagePreview(
  message?: RoomLastMessage | ChatMessage | null,
  currentUserId?: string,
): string {
  if (!message) {
    return 'No messages yet';
  }
  let body = (message.text || '').trim();
  if (!body) {
    switch (message.type) {
      case 'image':
        body = 'Photo';
        break;
      case 'video':
        body = 'Video';
        break;
      case 'audio':
        body = 'Audio message';
        break;
      case 'file':
        body = 'Attachment';
        break;
      case 'call':
        body = 'Call';
        break;
      default:
        body = '';
    }
  } else {
    if (message.type === 'image') {
      body = `Photo: ${body}`;
    } else if (message.type === 'video') {
      body = `Video: ${body}`;
    } else if (message.type === 'audio') {
      body = `Audio: ${body}`;
    } else if (message.type === 'file') {
      body = `File: ${body}`;
    }
  }

  if (!body) {
    return 'No messages yet';
  }
  if (message.type === 'system' || message.type === 'call') {
    return body;
  }
  if (currentUserId && message.senderId === currentUserId) {
    return `You: ${body}`;
  }
  if (message.senderUsername) {
    return `${message.senderUsername}: ${body}`;
  }
  return body;
}

export interface TextSegment {
  text: string;
  url?: string;
}

const URL_SPLIT_REGEX = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;

export function parseTextWithLinks(text: string): TextSegment[] {
  if (!text) {
    return [];
  }
  const segments: TextSegment[] = [];
  let lastIndex = 0;
  URL_SPLIT_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null = URL_SPLIT_REGEX.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index) });
    }
    let rawUrl = match[0];
    let trailing = '';
    while (/[.,;:!?)]$/.test(rawUrl) && rawUrl.length > 1) {
      trailing = rawUrl[rawUrl.length - 1] + trailing;
      rawUrl = rawUrl.slice(0, -1);
    }
    const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    segments.push({ text: rawUrl, url: href });
    if (trailing) {
      segments.push({ text: trailing });
    }
    lastIndex = match.index + match[0].length;
    match = URL_SPLIT_REGEX.exec(text);
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex) });
  }
  return segments;
}

export function isGeneralRoom(room?: Room | null): boolean {
  if (!room) {
    return false;
  }
  return Boolean(
    room.isDefault ||
      (!room.isDirect && room.name.trim().toLowerCase() === 'general'),
  );
}
