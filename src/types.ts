export interface User {
  id: string;
  _id?: string;
  email?: string;
  username: string;
  bio?: string;
  isPrivateAccount?: boolean;
  isVerified?: boolean;
  isOnline?: boolean;
  lastSeen?: string | null;
  role?: 'owner' | 'admin' | 'member';
  isOwner?: boolean;
  isAdmin?: boolean;
  isBlockedByMe?: boolean;
  hasBlockedMe?: boolean;
  hasPendingDmRequest?: boolean;
  existingRoomId?: string | null;
}

export interface RoomMember extends User {
  joinedAt?: string;
}

export type MessageType =
  | 'user'
  | 'system'
  | 'image'
  | 'video'
  | 'audio'
  | 'file'
  | 'call';

export type MessageStatus = 'sent' | 'delivered' | 'read';

export type CallType = 'audio' | 'video';

export interface CallParticipant {
  userId: string;
  username: string;
  isMuted?: boolean;
  isVideoOff?: boolean;
  isScreenSharing?: boolean;
  joinedAt?: string;
}

export interface ActiveCall {
  callId: string;
  roomId: string;
  roomName?: string;
  isDirect?: boolean;
  callType: CallType;
  startedBy?: string;
  startedByUsername?: string;
  initiatorId?: string;
  initiatorUsername?: string;
  startedAt?: string;
  status?: string;
  participants: CallParticipant[];
  participantCount: number;
}

export interface MediaAttachment {
  url: string;
  fileName?: string;
  originalName?: string;
  mimeType?: string;
  size?: number;
  width?: number;
  height?: number;
  duration?: number;
  thumbnailUrl?: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
  count: number;
}

export interface ReplyPreview {
  id: string;
  text: string;
  senderId?: string;
  senderUsername: string;
  type?: MessageType;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderUsername: string;
  text: string;
  type: MessageType;
  media?: MediaAttachment | null;
  reactions: MessageReaction[];
  replyTo?: ReplyPreview | null;
  isEdited?: boolean;
  isDeletedForEveryone?: boolean;
  status: MessageStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface RoomLastMessage {
  id?: string;
  text: string;
  type?: MessageType;
  senderId?: string;
  senderUsername?: string;
  status?: MessageStatus;
  isDeletedForEveryone?: boolean;
  createdAt?: string;
}

export interface Room {
  id: string;
  name: string;
  description?: string;
  isDirect: boolean;
  isDefault?: boolean;
  isPrivate: boolean;
  adminsOnlyChat: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  isMember: boolean;
  hasPendingRequest?: boolean;
  memberCount?: number;
  members?: RoomMember[];
  ownerId?: string | null;
  unreadCount: number;
  lastMessage?: RoomLastMessage | null;
  otherUser?: User | null;
  activeCall?: ActiveCall | null;
  isBlockedByMe: boolean;
  hasBlockedMe: boolean;
  pendingRequestsCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface DmRequest {
  id: string;
  fromUser: User;
  createdAt?: string;
}

export interface JoinRequest {
  id: string;
  user: User;
  roomId: string;
  createdAt?: string;
}

export interface NotificationSummary {
  unreadMessagesTotal: number;
  pendingDmRequestsCount: number;
  pendingGroupRequestsCount: number;
}

export interface TypingUser {
  userId: string;
  username: string;
  roomId: string;
}

export interface ToastBannerData {
  id: string;
  title: string;
  body: string;
  roomId?: string;
  roomName?: string;
  kind: 'message' | 'request';
}

export type RootStackParamList = {
  Auth: undefined;
  Chats: undefined;
  Chat: { roomId: string; roomName?: string; initialRoom?: Room };
  DiscoverGroups: undefined;
  Requests: undefined;
  GroupInfo: { roomId: string; roomName?: string };
  ContactInfo: { roomId: string; userId?: string; initialUser?: User | null };
  Settings: undefined;
};
