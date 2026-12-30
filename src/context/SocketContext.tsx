import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { apiClient } from '../api/apiClient';
import { SOCKET_URL } from '../config';
import {
  NotificationSummary,
  ToastBannerData,
  TypingUser,
  User,
} from '../types';
import { normalizeNotifications, normalizeUser } from '../utils/normalize';
import {
  initNotifications,
  showMessageNotification,
  showRequestNotification,
} from '../utils/notifications';
import {
  hydrateSoundPreference,
  playMessageSound,
  playRequestSound,
} from '../utils/sounds';
import { useAuth } from './AuthContext';

export const SOCKET_EVENTS = [
  'chatMessage',
  'systemMessage',
  'messageEdited',
  'messageDeleted',
  'messageReactionUpdated',
  'chatCleared',
  'onlineUsers',
  'typing',
  'userPresenceUpdated',
  'messagesDelivered',
  'messagesRead',
  'newMessageNotification',
  'roomCreated',
  'roomUpdated',
  'roomDeleted',
  'memberRemoved',
  'joinRequestReceived',
  'joinRequestResolved',
  'dmRequestReceived',
  'dmRequestResolved',
  'userBlockUpdated',
  'call:incoming',
  'call:activeUpdated',
  'call:participantJoined',
  'call:participantLeft',
  'call:mediaStateUpdated',
  'call:offer',
  'call:answer',
  'call:iceCandidate',
  'call:declined',
  'call:ended',
] as const;

export type SocketEventName = (typeof SOCKET_EVENTS)[number];
type SocketListener = (payload: any) => void;

export interface PresenceEntry {
  isOnline: boolean;
  lastSeen: string | null;
}

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  onlineUsers: User[];
  typingByRoom: Record<string, TypingUser[]>;
  presenceMap: Record<string, PresenceEntry>;
  notifications: NotificationSummary;
  toast: ToastBannerData | null;
  dismissToast: () => void;
  setActiveRoomId: (roomId: string | null) => void;
  refreshNotifications: () => Promise<void>;
  subscribe: (event: SocketEventName, listener: SocketListener) => () => void;
  emit: (event: string, payload?: any) => void;
  emitWithAck: <T = any>(event: string, payload?: any) => Promise<T>;
  joinRoom: (roomId: string) => void;
  leaveRoom: (roomId: string) => void;
  markAsRead: (roomId: string) => void;
  sendMessage: (
    roomId: string,
    text: string,
    replyTo?: string | null,
  ) => boolean;
  reactMessage: (roomId: string, messageId: string, emoji: string) => void;
  emitTyping: (roomId: string, isTyping: boolean) => void;
}

const DEFAULT_NOTIFICATIONS: NotificationSummary = {
  unreadMessagesTotal: 0,
  pendingDmRequestsCount: 0,
  pendingGroupRequestsCount: 0,
};

const SocketContext = createContext<SocketContextValue | undefined>(undefined);

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const listenersRef = useRef<Map<SocketEventName, Set<SocketListener>>>(
    new Map(),
  );
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const notifiedMsgIdsRef = useRef<Set<string>>(new Set());
  const currentUserIdRef = useRef<string>('');
  const currentUsernameRef = useRef<string>('');
  currentUserIdRef.current = user?.id ?? '';
  currentUsernameRef.current = user?.username ?? '';

  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, []);

  const [socketState, setSocketState] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<User[]>([]);
  const [typingByRoom, setTypingByRoom] = useState<
    Record<string, TypingUser[]>
  >({});
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceEntry>>(
    {},
  );
  const [notifications, setNotifications] = useState<NotificationSummary>(
    DEFAULT_NOTIFICATIONS,
  );
  const [toast, setToast] = useState<ToastBannerData | null>(null);

  useEffect(() => {
    hydrateSoundPreference();
    initNotifications();
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((next: ToastBannerData) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast(next);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3800);
  }, []);

  const setActiveRoomId = useCallback((roomId: string | null) => {
    activeRoomIdRef.current = roomId;
  }, []);

  const dispatch = useCallback((event: SocketEventName, payload: any) => {
    const bucket = listenersRef.current.get(event);
    if (!bucket) {
      return;
    }
    bucket.forEach(fn => {
      try {
        fn(payload);
      } catch {
        // Keep socket dispatch resilient across individual subscribers.
      }
    });
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!token) {
      setNotifications(DEFAULT_NOTIFICATIONS);
      return;
    }
    try {
      const data = await apiClient.get<any>('/users/notifications');
      setNotifications(normalizeNotifications(data));
    } catch {
      // Ignore transient notification fetch errors.
    }
  }, [token]);

  const clearTypingEntry = useCallback((roomId: string, userId: string) => {
    const key = `${roomId}:${userId}`;
    const timer = typingTimersRef.current.get(key);
    if (timer) {
      clearTimeout(timer);
      typingTimersRef.current.delete(key);
    }
    setTypingByRoom(prev => {
      const list = prev[roomId];
      if (!list) {
        return prev;
      }
      const filtered = list.filter(item => item.userId !== userId);
      if (filtered.length === list.length) {
        return prev;
      }
      return { ...prev, [roomId]: filtered };
    });
  }, []);

  useEffect(() => {
    const timers = typingTimersRef.current;

    if (!token || !user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketState(null);
      setConnected(false);
      setOnlineUsers([]);
      setTypingByRoom({});
      setPresenceMap({});
      setNotifications(DEFAULT_NOTIFICATIONS);
      dismissToast();
      return;
    }

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socketRef.current = socket;
    setSocketState(socket);

    socket.on('connect', () => {
      setConnected(true);
      refreshNotifications();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('connect_error', () => {
      setConnected(false);
    });

    SOCKET_EVENTS.forEach(event => {
      socket.on(event, (payload: any) => {
        if (event === 'onlineUsers') {
          const list = Array.isArray(payload)
            ? payload.map((item: any) => normalizeUser(item))
            : [];
          const uniqueMap = new Map<string, User>();
          list.forEach(u => {
            if (u.id) {
              uniqueMap.set(u.id, { ...u, isOnline: true });
            }
          });
          setOnlineUsers(Array.from(uniqueMap.values()));
        } else if (
          event === 'typing' &&
          payload &&
          typeof payload === 'object'
        ) {
          const roomId = String(payload.roomId ?? '');
          const userId = String(payload.userId ?? '');
          const username = String(payload.username ?? 'Someone');
          const isTyping = Boolean(payload.isTyping);
          if (roomId && userId && userId !== currentUserIdRef.current) {
            const key = `${roomId}:${userId}`;
            const existingTimer = typingTimersRef.current.get(key);
            if (existingTimer) {
              clearTimeout(existingTimer);
              typingTimersRef.current.delete(key);
            }
            if (isTyping) {
              setTypingByRoom(prev => {
                const current = prev[roomId] ?? [];
                const without = current.filter(item => item.userId !== userId);
                return {
                  ...prev,
                  [roomId]: [...without, { userId, username, roomId }],
                };
              });
              const timeout = setTimeout(() => {
                clearTypingEntry(roomId, userId);
              }, 4500);
              typingTimersRef.current.set(key, timeout);
            } else {
              clearTypingEntry(roomId, userId);
            }
          }
        } else if (
          event === 'userPresenceUpdated' &&
          payload &&
          typeof payload === 'object'
        ) {
          const userId = String(payload.userId ?? '');
          if (userId) {
            const isOnline = Boolean(payload.isOnline);
            const lastSeen = payload.lastSeen ? String(payload.lastSeen) : null;
            setPresenceMap(prev => ({
              ...prev,
              [userId]: { isOnline, lastSeen },
            }));
          }
        } else if (
          (event === 'newMessageNotification' || event === 'chatMessage') &&
          payload
        ) {
          if (event === 'newMessageNotification') {
            refreshNotifications();
          }
          const msg = payload.message ?? payload;
          const roomId = String(
            payload.roomId ?? msg?.roomId ?? msg?.room ?? '',
          );
          const msgId = String(
            msg?.id ?? msg?._id ?? msg?.messageId ?? payload.messageId ?? '',
          );
          const rawSender =
            msg?.senderId ??
            msg?.sender?._id ??
            msg?.sender?.id ??
            (typeof msg?.sender === 'string' ? msg.sender : '') ??
            payload.senderId ??
            '';
          const senderId = String(rawSender || '').trim();
          const senderName = String(
            msg?.senderUsername ??
              msg?.sender?.username ??
              payload.senderUsername ??
              'New message',
          );
          const isFromOther = senderId
            ? senderId.toLowerCase() !== currentUserIdRef.current.toLowerCase()
            : senderName.toLowerCase() !== currentUsernameRef.current.toLowerCase();

          const isAppBackground = appStateRef.current !== 'active';
          const isNotFocusedRoom = Boolean(
            !roomId || roomId !== activeRoomIdRef.current,
          );
          const shouldNotify =
            isFromOther &&
            msg?.type !== 'system' &&
            msg?.type !== 'call' &&
            (isAppBackground || isNotFocusedRoom);

          if (shouldNotify) {
            if (msgId) {
              if (notifiedMsgIdsRef.current.has(msgId)) {
                dispatch(event, payload);
                return;
              }
              notifiedMsgIdsRef.current.add(msgId);
              if (notifiedMsgIdsRef.current.size > 150) {
                const firstKey = notifiedMsgIdsRef.current.values().next().value;
                if (firstKey) {
                  notifiedMsgIdsRef.current.delete(firstKey);
                }
              }
            }

            const roomName = String(payload.roomName ?? senderName);
            const title =
              roomName !== senderName
                ? `${senderName} · ${roomName}`
                : senderName;
            const textBody = String(
              msg?.text ??
                msg?.caption ??
                (msg?.type === 'image'
                  ? 'Sent a photo'
                  : msg?.type === 'video'
                  ? 'Sent a video'
                  : msg?.type === 'audio'
                  ? 'Sent an audio message'
                  : msg?.type === 'file'
                  ? 'Sent a file'
                  : 'New message'),
            );

            if (isAppBackground) {
              // Screen off / app backgrounded: show real Android lock-screen notification with sound
              showMessageNotification({
                messageId: msgId || undefined,
                roomId: roomId || undefined,
                roomName,
                title,
                body: textBody,
              });
            } else {
              // Foreground on another screen: play chime + clickable in-app toast banner
              playMessageSound();
              showToast({
                id: `${Date.now()}-${Math.random()}`,
                title,
                body: textBody,
                roomId: roomId || undefined,
                roomName,
                kind: 'message',
              });
            }
          }
        } else if (event === 'dmRequestReceived' && payload) {
          refreshNotifications();
          const fromName = String(
            payload.fromUser?.username ??
              payload.from?.username ??
              payload.username ??
              'Someone',
          );
          if (appStateRef.current !== 'active') {
            showRequestNotification({
              title: 'New message request',
              body: `${fromName} wants to message you`,
            });
          } else {
            playRequestSound();
            showToast({
              id: `${Date.now()}-${Math.random()}`,
              title: 'New message request',
              body: `${fromName} wants to message you`,
              kind: 'request',
            });
          }
        } else if (event === 'joinRequestReceived' && payload) {
          refreshNotifications();
          const requester = String(
            payload.user?.username ?? payload.username ?? 'Someone',
          );
          const roomName = String(payload.roomName ?? 'your group');
          const reqRoomId = payload.roomId ? String(payload.roomId) : undefined;
          if (appStateRef.current !== 'active') {
            showRequestNotification({
              title: 'Group join request',
              body: `${requester} requested to join ${roomName}`,
              roomId: reqRoomId,
              roomName: payload.roomName ? String(payload.roomName) : undefined,
            });
          } else {
            playRequestSound();
            showToast({
              id: `${Date.now()}-${Math.random()}`,
              title: 'Group join request',
              body: `${requester} requested to join ${roomName}`,
              roomId: reqRoomId,
              roomName: payload.roomName ? String(payload.roomName) : undefined,
              kind: 'request',
            });
          }
        } else if (
          event === 'dmRequestResolved' ||
          event === 'joinRequestResolved' ||
          event === 'messagesRead'
        ) {
          refreshNotifications();
        }

        dispatch(event, payload);
      });
    });

    return () => {
      timers.forEach(timer => clearTimeout(timer));
      timers.clear();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [
    clearTypingEntry,
    dismissToast,
    dispatch,
    refreshNotifications,
    showToast,
    token,
    user,
  ]);

  const subscribe = useCallback(
    (event: SocketEventName, listener: SocketListener) => {
      let bucket = listenersRef.current.get(event);
      if (!bucket) {
        bucket = new Set();
        listenersRef.current.set(event, bucket);
      }
      bucket.add(listener);
      return () => {
        const current = listenersRef.current.get(event);
        if (current) {
          current.delete(listener);
        }
      };
    },
    [],
  );

  const emit = useCallback((event: string, payload?: any) => {
    if (!socketRef.current) {
      return;
    }
    socketRef.current.emit(event, payload);
  }, []);

  const emitWithAck = useCallback(<T = any>(event: string, payload?: any): Promise<T> => {
    return new Promise((resolve, reject) => {
      if (!socketRef.current) {
        reject(new Error('Not connected to server.'));
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Call request timed out.'));
        }
      }, 12000);

      socketRef.current.emit(event, payload, (response: T) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(response);
        }
      });
    });
  }, []);

  const joinRoom = useCallback((roomId: string) => {
    if (!roomId) {
      return;
    }
    activeRoomIdRef.current = roomId;
    if (socketRef.current) {
      socketRef.current.emit('joinRoom', { roomId });
    }
  }, []);

  const leaveRoom = useCallback((roomId: string) => {
    if (!roomId) {
      return;
    }
    if (activeRoomIdRef.current === roomId) {
      activeRoomIdRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.emit('leaveRoom', { roomId });
    }
    setOnlineUsers([]);
    setTypingByRoom(prev => {
      if (!prev[roomId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[roomId];
      return next;
    });
  }, []);

  const markAsRead = useCallback((roomId: string) => {
    if (!roomId || !socketRef.current) {
      return;
    }
    socketRef.current.emit('markAsRead', { roomId });
  }, []);

  const sendMessage = useCallback(
    (roomId: string, text: string, replyTo?: string | null): boolean => {
      const trimmed = text.trim();
      if (!roomId || !trimmed || !socketRef.current) {
        return false;
      }
      const payload: { roomId: string; text: string; replyTo?: string } = {
        roomId,
        text: trimmed,
      };
      if (replyTo) {
        payload.replyTo = replyTo;
      }
      socketRef.current.emit('chatMessage', payload);
      return true;
    },
    [],
  );

  const reactMessage = useCallback(
    (roomId: string, messageId: string, emoji: string) => {
      if (!roomId || !messageId || !emoji || !socketRef.current) {
        return;
      }
      socketRef.current.emit('reactMessage', { roomId, messageId, emoji });
    },
    [],
  );

  const emitTyping = useCallback((roomId: string, isTyping: boolean) => {
    if (!roomId || !socketRef.current) {
      return;
    }
    socketRef.current.emit('typing', { roomId, isTyping });
  }, []);

  const value = useMemo<SocketContextValue>(
    () => ({
      socket: socketState,
      connected,
      onlineUsers,
      typingByRoom,
      presenceMap,
      notifications,
      toast,
      dismissToast,
      setActiveRoomId,
      refreshNotifications,
      subscribe,
      emit,
      emitWithAck,
      joinRoom,
      leaveRoom,
      markAsRead,
      sendMessage,
      reactMessage,
      emitTyping,
    }),
    [
      socketState,
      connected,
      onlineUsers,
      typingByRoom,
      presenceMap,
      notifications,
      toast,
      dismissToast,
      setActiveRoomId,
      refreshNotifications,
      subscribe,
      emit,
      emitWithAck,
      joinRoom,
      leaveRoom,
      markAsRead,
      sendMessage,
      reactMessage,
      emitTyping,
    ],
  );

  return (
    <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
  );
}

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return ctx;
}
