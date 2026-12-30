import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient } from '../api/apiClient';
import { Avatar } from '../components/Avatar';
import { ChatRoom } from '../components/ChatRoom';
import {
  ArrowBackIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CloseIcon,
  MenuDotsIcon,
  PhoneIcon,
  SearchIcon,
  VideoIcon,
} from '../components/Icons';
import { MessageInput } from '../components/MessageInput';
import { OnlineUsersList } from '../components/OnlineUsersList';
import { TypingIndicator } from '../components/TypingIndicator';
import { useAuth } from '../context/AuthContext';
import { useCall } from '../context/CallContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import {
  appendCachedMessage,
  clearCachedRoomMessages,
  getCachedMessages,
  getCachedRooms,
  hasCachedMessages,
  mergeMessagesById,
  removeCachedMessage,
  setCachedMessages,
  setCachedRooms,
  updateCachedMessage,
  updateCachedRoom,
} from '../utils/chatCache';
import { formatLastSeen, getRoomDisplayName } from '../utils/format';
import {
  normalizeActiveCall,
  normalizeMessage,
  normalizeMessageStatus,
  normalizeReactions,
  normalizeRoom,
  unwrapList,
  upgradeStatus,
} from '../utils/normalize';
import { cancelRoomNotifications } from '../utils/notifications';
export function ChatScreen({ navigation, route }) {
  const { roomId, roomName, initialRoom } = route.params;
  const { user } = useAuth();
  const { colors } = useTheme();
  const { startCall, joinCall, activeCall: myActiveCall } = useCall();
  const {
    connected,
    onlineUsers,
    typingByRoom,
    presenceMap,
    joinRoom,
    leaveRoom,
    markAsRead,
    sendMessage,
    reactMessage,
    emitTyping,
    subscribe,
    refreshNotifications,
    setActiveRoomId,
  } = useSocket();
  const [room, setRoom] = useState(
    () => initialRoom ?? getCachedRooms().find(r => r.id === roomId) ?? null,
  );
  // Instant 0 ms render from in-memory / AsyncStorage cache (no spinner when cached!)
  const [messages, setMessages] = useState(() => getCachedMessages(roomId));
  const [loading, setLoading] = useState(() => !hasCachedMessages(roomId));
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [onlineSheetOpen, setOnlineSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [roomActiveCall, setRoomActiveCall] = useState(
    initialRoom?.activeCall ?? null,
  );

  // In-chat WhatsApp search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [scrollToMatchKey, setScrollToMatchKey] = useState(0);
  const matchedMessageIds = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    if (!needle) {
      return [];
    }
    return messages
      .filter(msg => {
        if (
          msg.isDeletedForEveryone ||
          msg.type === 'system' ||
          msg.type === 'call'
        ) {
          return false;
        }
        const haystacks = [
          msg.text,
          msg.senderUsername,
          msg.media?.fileName,
          msg.media?.originalName,
        ];
        return haystacks.some(h => h && h.toLowerCase().includes(needle));
      })
      .map(msg => msg.id);
  }, [messages, searchQuery]);
  useEffect(() => {
    if (matchedMessageIds.length > 0) {
      // Jump to latest match first, just like WhatsApp!
      setActiveMatchIdx(matchedMessageIds.length - 1);
      setScrollToMatchKey(k => k + 1);
    } else {
      setActiveMatchIdx(0);
    }
  }, [matchedMessageIds.length, searchQuery]);
  const activeMatchMessageId =
    searchOpen && matchedMessageIds.length > 0
      ? matchedMessageIds[
          Math.min(activeMatchIdx, matchedMessageIds.length - 1)
        ]
      : null;
  const jumpPrevMatch = () => {
    if (matchedMessageIds.length === 0) {
      return;
    }
    setActiveMatchIdx(prev =>
      prev <= 0 ? matchedMessageIds.length - 1 : prev - 1,
    );
    setScrollToMatchKey(k => k + 1);
  };
  const jumpNextMatch = () => {
    if (matchedMessageIds.length === 0) {
      return;
    }
    setActiveMatchIdx(prev =>
      prev >= matchedMessageIds.length - 1 ? 0 : prev + 1,
    );
    setScrollToMatchKey(k => k + 1);
  };
  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery('');
    setActiveMatchIdx(0);
  };
  const fetchRoomDetails = useCallback(async () => {
    try {
      const data = await apiClient.get('/rooms');
      const list = unwrapList(data, ['rooms', 'data']).map(r =>
        normalizeRoom(r, user?.id),
      );
      setCachedRooms(list, true);
      const found = list.find(r => r.id === roomId);
      if (found) {
        setRoom(found);
        setRoomActiveCall(found.activeCall ?? null);
      }
    } catch {
      // Keep existing room snapshot on transient errors.
    }
  }, [roomId, user?.id]);
  const fetchRoomCall = useCallback(async () => {
    try {
      const data = await apiClient.get(`/rooms/${roomId}/call`);
      setRoomActiveCall(normalizeActiveCall(data?.activeCall));
    } catch {
      // Ignore if endpoint unavailable or no active call.
    }
  }, [roomId]);
  const fetchMessages = useCallback(async () => {
    const hadCache = hasCachedMessages(roomId);
    try {
      const data = await apiClient.get(`/rooms/${roomId}/messages?limit=100`);
      const list = unwrapList(data, ['messages', 'data']).map(normalizeMessage);
      setMessages(prev => {
        const merged = mergeMessagesById(prev, list);
        setCachedMessages(roomId, merged);
        return merged;
      });
      updateCachedRoom(roomId, r => ({
        ...r,
        unreadCount: 0,
      }));
      apiClient.post(`/rooms/${roomId}/read`, {}).catch(() => {});
      markAsRead(roomId);
      refreshNotifications();
    } catch (err) {
      if (!hadCache) {
        Alert.alert(
          'Could not load messages',
          err?.message || 'Unable to fetch messages for this room.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [markAsRead, refreshNotifications, roomId]);
  useFocusEffect(
    useCallback(() => {
      setActiveRoomId(roomId);
      cancelRoomNotifications(roomId);
      updateCachedRoom(roomId, r => ({
        ...r,
        unreadCount: 0,
      }));
      // Only fetch room metadata if missing; rely on socket roomUpdated otherwise
      if (!room) {
        fetchRoomDetails();
      }
      fetchRoomCall();
      return () => {
        setActiveRoomId(null);
      };
    }, [fetchRoomCall, fetchRoomDetails, room, roomId, setActiveRoomId]),
  );
  useEffect(() => {
    const cached = getCachedMessages(roomId);
    const hasCache = hasCachedMessages(roomId);
    setMessages(cached);
    setLoading(!hasCache);
    // Revalidate silently in the background (no spinner when cached!)
    fetchMessages();
    joinRoom(roomId);
    return () => {
      leaveRoom(roomId);
    };
  }, [fetchMessages, joinRoom, leaveRoom, roomId]);
  useEffect(() => {
    const matchesRoom = payload => {
      const incomingRoomId = String(
        payload?.roomId ?? payload?.room ?? payload?.message?.roomId ?? '',
      );
      return incomingRoomId === roomId;
    };
    const appendOrUpdate = raw => {
      const msg = normalizeMessage(raw?.message ?? raw);
      if (msg.roomId && msg.roomId !== roomId) {
        return;
      }
      const normalized = {
        ...msg,
        roomId: msg.roomId || roomId,
      };
      appendCachedMessage(roomId, normalized);
      updateCachedRoom(roomId, r => ({
        ...r,
        lastMessage: {
          id: normalized.id,
          text: normalized.text,
          type: normalized.type,
          senderId: normalized.senderId || undefined,
          senderUsername: normalized.senderUsername,
          status: normalized.status,
          isDeletedForEveryone: normalized.isDeletedForEveryone,
          createdAt: normalized.createdAt,
        },
        unreadCount: 0,
        updatedAt: normalized.createdAt,
      }));
      setMessages(prev => {
        const idx = prev.findIndex(item => item.id === normalized.id);
        if (idx >= 0) {
          const copy = [...prev];
          const existing = copy[idx];
          copy[idx] = {
            ...existing,
            ...normalized,
            status: upgradeStatus(existing.status, normalized.status),
          };
          return copy;
        }
        return [...prev, normalized];
      });
      if (
        normalized.senderId &&
        normalized.senderId.toLowerCase() !== (user?.id ?? '').toLowerCase()
      ) {
        markAsRead(roomId);
        apiClient.post(`/rooms/${roomId}/read`, {}).catch(() => {});
      }
    };
    const applyStatusEvent = (payload, fallbackStatus) => {
      if (payload?.roomId && !matchesRoom(payload)) {
        return;
      }
      const statusMap =
        payload?.statusMap && typeof payload.statusMap === 'object'
          ? payload.statusMap
          : undefined;
      const ids = Array.isArray(payload?.messageIds)
        ? payload.messageIds.map(String)
        : [];
      const myUid = (user?.id ?? '').toLowerCase();
      setMessages(prev => {
        const next = prev.map(item => {
          if (item.senderId.toLowerCase() !== myUid) {
            return item;
          }
          if (statusMap && statusMap[item.id]) {
            const mapped = normalizeMessageStatus(statusMap[item.id]);
            return {
              ...item,
              status: upgradeStatus(item.status, mapped),
            };
          }
          if (ids.length === 0 || ids.includes(item.id)) {
            return {
              ...item,
              status: upgradeStatus(item.status, fallbackStatus),
            };
          }
          return item;
        });
        setCachedMessages(roomId, next);
        return next;
      });
    };
    const unsubs = [
      subscribe('chatMessage', payload => {
        if (!payload?.roomId || matchesRoom(payload)) {
          appendOrUpdate(payload);
        }
      }),
      subscribe('systemMessage', payload => {
        if (!payload?.roomId || matchesRoom(payload)) {
          appendOrUpdate({
            ...(payload?.message ?? payload),
            type: payload?.type || 'system',
          });
        }
      }),
      subscribe('messageEdited', payload => {
        if (payload?.roomId && !matchesRoom(payload)) {
          return;
        }
        const msgId = String(
          payload?.messageId ??
            payload?.id ??
            payload?._id ??
            payload?.message?.id ??
            payload?.message?._id ??
            '',
        );
        const newText = payload?.text ?? payload?.message?.text;
        if (!msgId) {
          return;
        }
        updateCachedMessage(roomId, msgId, item => ({
          ...item,
          text: newText !== undefined ? String(newText) : item.text,
          isEdited: true,
        }));
        setMessages(prev =>
          prev.map(item =>
            item.id === msgId
              ? {
                  ...item,
                  text: newText !== undefined ? String(newText) : item.text,
                  isEdited: true,
                }
              : item,
          ),
        );
      }),
      subscribe('messageDeleted', payload => {
        if (payload?.roomId && !matchesRoom(payload)) {
          return;
        }
        const msgId = String(
          payload?.messageId ?? payload?.id ?? payload?._id ?? '',
        );
        if (!msgId) {
          return;
        }
        if (
          payload?.scope === 'everyone' ||
          payload?.isDeletedForEveryone ||
          payload?.deletedForEveryone ||
          payload?.forEveryone ||
          payload?.message?.isDeletedForEveryone
        ) {
          const patch = {
            text: '',
            media: null,
            reactions: [],
            isDeletedForEveryone: true,
          };
          updateCachedMessage(roomId, msgId, patch);
          setMessages(prev =>
            prev.map(item =>
              item.id === msgId
                ? {
                    ...item,
                    ...patch,
                  }
                : item,
            ),
          );
        } else {
          removeCachedMessage(roomId, msgId);
          setMessages(prev => prev.filter(item => item.id !== msgId));
        }
      }),
      subscribe('messageReactionUpdated', payload => {
        if (payload?.roomId && !matchesRoom(payload)) {
          return;
        }
        const msgId = String(
          payload?.messageId ?? payload?.id ?? payload?._id ?? '',
        );
        if (!msgId) {
          return;
        }
        const nextReactions = normalizeReactions(payload?.reactions);
        updateCachedMessage(roomId, msgId, {
          reactions: nextReactions,
        });
        setMessages(prev =>
          prev.map(item =>
            item.id === msgId
              ? {
                  ...item,
                  reactions: nextReactions,
                }
              : item,
          ),
        );
      }),
      subscribe('chatCleared', payload => {
        if (!payload?.roomId || matchesRoom(payload)) {
          clearCachedRoomMessages(roomId);
          setMessages([]);
        }
      }),
      subscribe('messagesDelivered', payload => {
        applyStatusEvent(payload, 'delivered');
      }),
      subscribe('messagesRead', payload => {
        const readerId = String(payload?.userId ?? payload?.readerId ?? '');
        if (readerId && readerId === user?.id) {
          setRoom(prev =>
            prev
              ? {
                  ...prev,
                  unreadCount: 0,
                }
              : prev,
          );
          refreshNotifications();
          return;
        }
        applyStatusEvent(payload, 'read');
      }),
      subscribe('roomUpdated', payload => {
        const updatedRaw = payload?.room ?? payload;
        const updatedId = String(updatedRaw?.id ?? updatedRaw?._id ?? '');
        if (updatedId === roomId) {
          const normalized = normalizeRoom(updatedRaw, user?.id);
          setRoom(normalized);
          setRoomActiveCall(normalized.activeCall ?? null);
        }
      }),
      subscribe('roomDeleted', payload => {
        const deletedId = String(
          payload?.roomId ?? payload?.id ?? payload?._id ?? '',
        );
        if (deletedId === roomId) {
          Alert.alert(
            'Room deleted',
            'This group has been deleted by the owner.',
          );
          navigation.navigate('Chats');
        }
      }),
      subscribe('memberRemoved', payload => {
        const targetRoomId = String(payload?.roomId ?? '');
        const removedUserId = String(
          payload?.userId ?? payload?.memberId ?? '',
        );
        if (targetRoomId === roomId && removedUserId === user?.id) {
          Alert.alert('Removed', 'You were removed from this group.');
          navigation.navigate('Chats');
        } else if (targetRoomId === roomId) {
          fetchRoomDetails();
        }
      }),
      subscribe('userBlockUpdated', () => {
        fetchRoomDetails();
      }),
      subscribe('call:activeUpdated', payload => {
        const callRoomId = String(
          payload?.roomId ?? payload?.activeCall?.roomId ?? '',
        );
        if (callRoomId === roomId) {
          setRoomActiveCall(
            normalizeActiveCall(payload?.activeCall ?? payload?.call),
          );
        }
      }),
      subscribe('call:ended', payload => {
        const callRoomId = String(payload?.roomId ?? '');
        if (!callRoomId || callRoomId === roomId) {
          setRoomActiveCall(null);
        }
      }),
    ];
    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [
    fetchRoomDetails,
    markAsRead,
    navigation,
    refreshNotifications,
    roomId,
    subscribe,
    user?.id,
  ]);
  const title = room ? getRoomDisplayName(room) : roomName || 'Chat';
  const isDirect = Boolean(room?.isDirect);
  const otherId = room?.otherUser?.id || '';
  const liveOtherPresence = otherId ? presenceMap[otherId] : undefined;
  const isOtherOnline = liveOtherPresence
    ? liveOtherPresence.isOnline
    : Boolean(room?.otherUser?.isOnline);
  const otherLastSeen = liveOtherPresence
    ? liveOtherPresence.lastSeen
    : room?.otherUser?.lastSeen;
  const typingUsers = useMemo(
    () => typingByRoom[roomId] ?? [],
    [roomId, typingByRoom],
  );
  const isSomeoneTyping = typingUsers.length > 0;
  const headerSubtitle = useMemo(() => {
    if (isSomeoneTyping) {
      if (isDirect) {
        return 'typing...';
      }
      return typingUsers.length === 1
        ? `${typingUsers[0].username} is typing...`
        : `${typingUsers.length} people typing...`;
    }
    if (isDirect) {
      if (room?.isBlockedByMe) {
        return 'blocked by you';
      }
      if (room?.hasBlockedMe) {
        return 'unavailable';
      }
      return formatLastSeen(isOtherOnline, otherLastSeen);
    }
    const count = onlineUsers.length;
    if (count > 0) {
      const names = onlineUsers
        .slice(0, 2)
        .map(u => u.username)
        .join(', ');
      return `${names}, ${count} online`;
    }
    return room?.memberCount
      ? `${room.memberCount} members • tap for info`
      : 'tap here for group info';
  }, [
    isDirect,
    isOtherOnline,
    isSomeoneTyping,
    onlineUsers,
    otherLastSeen,
    room?.hasBlockedMe,
    room?.isBlockedByMe,
    room?.memberCount,
    typingUsers,
  ]);
  const canDeleteOthers = Boolean(
    !isDirect && (room?.isOwner || room?.isAdmin),
  );
  const composerDisabled = Boolean(
    room?.isBlockedByMe ||
      room?.hasBlockedMe ||
      (!isDirect && room?.adminsOnlyChat && !room?.isOwner && !room?.isAdmin),
  );
  const disabledReason = room?.isBlockedByMe
    ? 'You blocked this contact. Unblock them in Contact Info to message.'
    : room?.hasBlockedMe
    ? 'You cannot send messages to this contact.'
    : 'Only group admins can send messages in this room.';
  const showOngoingCallBanner = Boolean(
    roomActiveCall &&
      (!myActiveCall || myActiveCall.callId !== roomActiveCall.callId),
  );
  const handleSend = text => {
    const ok = sendMessage(roomId, text, replyTo?.id ?? null);
    if (!ok) {
      Alert.alert(
        'Not sent',
        'Please wait for the connection to be restored and try again.',
      );
      return false;
    }
    setReplyTo(null);
    return true;
  };
  const handleSendMedia = async (media, caption) => {
    setUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append('file', {
        uri: media.uri,
        name: media.name,
        type: media.type,
      });
      if (caption) {
        formData.append('caption', caption);
      }
      if (typeof media.duration === 'number') {
        formData.append('duration', String(media.duration));
      }
      if (replyTo?.id) {
        formData.append('replyTo', replyTo.id);
      }
      const data = await apiClient.post(
        `/rooms/${roomId}/messages/media`,
        formData,
      );
      if (data?.message) {
        const msg = {
          ...normalizeMessage(data.message),
          roomId,
        };
        appendCachedMessage(roomId, msg);
        setMessages(prev =>
          prev.some(item => item.id === msg.id) ? prev : [...prev, msg],
        );
      }
      setReplyTo(null);
    } catch (err) {
      Alert.alert(
        'Upload failed',
        err?.message || 'Could not upload media attachment.',
      );
    } finally {
      setUploadingMedia(false);
    }
  };
  const handleReact = async (message, emoji) => {
    const uid = user?.id ?? '';
    const previousReactions = message.reactions;

    // Optimistic local toggle so emoji reactions respond instantaneously
    if (uid) {
      setMessages(prev =>
        prev.map(item => {
          if (item.id !== message.id) {
            return item;
          }
          const existing = item.reactions.find(r => r.emoji === emoji);
          if (existing && existing.userIds.includes(uid)) {
            const nextIds = existing.userIds.filter(id => id !== uid);
            return {
              ...item,
              reactions:
                nextIds.length === 0
                  ? item.reactions.filter(r => r.emoji !== emoji)
                  : item.reactions.map(r =>
                      r.emoji === emoji
                        ? {
                            ...r,
                            userIds: nextIds,
                            count: nextIds.length,
                          }
                        : r,
                    ),
            };
          }
          if (existing) {
            const nextIds = [...existing.userIds, uid];
            return {
              ...item,
              reactions: item.reactions.map(r =>
                r.emoji === emoji
                  ? {
                      ...r,
                      userIds: nextIds,
                      count: nextIds.length,
                    }
                  : r,
              ),
            };
          }
          return {
            ...item,
            reactions: [
              ...item.reactions,
              {
                emoji,
                userIds: [uid],
                count: 1,
              },
            ],
          };
        }),
      );
    }

    // IMPORTANT: emit EITHER socket OR REST (never both, otherwise backends toggle ON then OFF!)
    if (connected) {
      reactMessage(roomId, message.id, emoji);
      return;
    }
    try {
      const data = await apiClient.post(
        `/rooms/${roomId}/messages/${message.id}/reactions`,
        {
          emoji,
        },
      );
      if (data?.reactions) {
        const nextReactions = normalizeReactions(data.reactions);
        updateCachedMessage(roomId, message.id, {
          reactions: nextReactions,
        });
        setMessages(prev =>
          prev.map(item =>
            item.id === message.id
              ? {
                  ...item,
                  reactions: nextReactions,
                }
              : item,
          ),
        );
      }
    } catch (err) {
      setMessages(prev =>
        prev.map(item =>
          item.id === message.id
            ? {
                ...item,
                reactions: previousReactions,
              }
            : item,
        ),
      );
      Alert.alert(
        'Reaction failed',
        err?.message || 'Could not update reaction.',
      );
    }
  };
  const handleSaveEdit = async (messageId, text) => {
    try {
      const data = await apiClient.patch(
        `/rooms/${roomId}/messages/${messageId}`,
        {
          text,
        },
      );
      if (data?.message) {
        const updated = normalizeMessage(data.message);
        updateCachedMessage(roomId, messageId, item => ({
          ...item,
          ...updated,
          text: updated.text || text,
          isEdited: true,
        }));
        setMessages(prev =>
          prev.map(item =>
            item.id === messageId
              ? {
                  ...item,
                  ...updated,
                  text: updated.text || text,
                  isEdited: true,
                }
              : item,
          ),
        );
      } else {
        updateCachedMessage(roomId, messageId, {
          text,
          isEdited: true,
        });
        setMessages(prev =>
          prev.map(item =>
            item.id === messageId
              ? {
                  ...item,
                  text,
                  isEdited: true,
                }
              : item,
          ),
        );
      }
      setEditingMessage(null);
    } catch (err) {
      Alert.alert(
        'Edit failed',
        err?.message || 'Could not update this message.',
      );
    }
  };
  const handleDeleteForMe = async message => {
    try {
      await apiClient.delete(
        `/rooms/${roomId}/messages/${message.id}?scope=me`,
      );
      removeCachedMessage(roomId, message.id);
      setMessages(prev => prev.filter(item => item.id !== message.id));
    } catch (err) {
      Alert.alert('Delete failed', err?.message || 'Could not delete message.');
    }
  };
  const handleDeleteForEveryone = async message => {
    try {
      await apiClient.delete(
        `/rooms/${roomId}/messages/${message.id}?scope=everyone`,
      );
      const patch = {
        text: '',
        media: null,
        reactions: [],
        isDeletedForEveryone: true,
      };
      updateCachedMessage(roomId, message.id, patch);
      setMessages(prev =>
        prev.map(item =>
          item.id === message.id
            ? {
                ...item,
                ...patch,
              }
            : item,
        ),
      );
    } catch (err) {
      Alert.alert(
        'Delete failed',
        err?.message || 'Could not delete message for everyone.',
      );
    }
  };
  const handleClearChat = scope => {
    setMenuOpen(false);
    Alert.alert(
      scope === 'everyone' ? 'Clear for everyone?' : 'Clear chat for me?',
      scope === 'everyone'
        ? 'This removes all messages in this chat for everyone.'
        : 'This clears your local chat history for this room.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiClient.delete(
                `/rooms/${roomId}/messages?scope=${scope}`,
              );
              clearCachedRoomMessages(roomId);
              setMessages([]);
            } catch (err) {
              Alert.alert(
                'Clear failed',
                err?.message || 'Could not clear messages.',
              );
            }
          },
        },
      ],
    );
  };
  const openInfoScreen = () => {
    setMenuOpen(false);
    if (isDirect) {
      navigation.navigate('ContactInfo', {
        roomId,
        userId: room?.otherUser?.id,
        initialUser: room?.otherUser ?? null,
      });
    } else {
      navigation.navigate('GroupInfo', {
        roomId,
        roomName: title,
      });
    }
  };
  const subtitleColor =
    isSomeoneTyping || (isDirect && isOtherOnline)
      ? colors.primary
      : colors.textSecondary;
  return (
    <SafeAreaView
      style={[
        styles.safe,
        {
          backgroundColor: colors.headerBg,
        },
      ]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      {/* Top Header OR In-Chat WhatsApp Search Bar */}
      {searchOpen ? (
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.headerBg,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <TouchableOpacity
            onPress={closeSearch}
            style={styles.backBtn}
            accessibilityLabel="Close search"
          >
            <ArrowBackIcon size={22} color={colors.text} />
          </TouchableOpacity>

          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search messages..."
            placeholderTextColor={colors.textSecondary}
            autoFocus
            returnKeyType="search"
            style={[
              styles.searchHeaderInput,
              {
                color: colors.text,
              },
            ]}
          />

          {searchQuery.trim().length > 0 ? (
            <Text
              style={[
                styles.matchCountText,
                {
                  color: colors.textSecondary,
                },
              ]}
            >
              {matchedMessageIds.length > 0
                ? `${
                    Math.min(activeMatchIdx, matchedMessageIds.length - 1) + 1
                  } of ${matchedMessageIds.length}`
                : 'No matches'}
            </Text>
          ) : null}

          <TouchableOpacity
            disabled={matchedMessageIds.length === 0}
            onPress={jumpPrevMatch}
            style={styles.headerIconBtn}
            accessibilityLabel="Previous match"
          >
            <ArrowUpIcon
              size={20}
              color={
                matchedMessageIds.length > 0 ? colors.text : colors.textMuted
              }
            />
          </TouchableOpacity>

          <TouchableOpacity
            disabled={matchedMessageIds.length === 0}
            onPress={jumpNextMatch}
            style={styles.headerIconBtn}
            accessibilityLabel="Next match"
          >
            <ArrowDownIcon
              size={20}
              color={
                matchedMessageIds.length > 0 ? colors.text : colors.textMuted
              }
            />
          </TouchableOpacity>

          {searchQuery.length > 0 ? (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              style={styles.headerIconBtn}
              accessibilityLabel="Clear search text"
            >
              <CloseIcon size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.headerBg,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityLabel="Go back"
          >
            <ArrowBackIcon size={22} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerCenter}
            activeOpacity={0.75}
            onPress={openInfoScreen}
          >
            <Avatar
              name={title}
              colorSeed={room?.otherUser?.id || roomId}
              size={38}
              isGroup={!isDirect}
              showOnline={isDirect}
              isOnline={isOtherOnline}
              borderColor={colors.headerBg}
            />
            <View style={styles.headerTextBox}>
              <Text
                style={[
                  styles.headerTitle,
                  {
                    color: colors.text,
                  },
                ]}
                numberOfLines={1}
              >
                {title}
              </Text>
              <Text
                style={[
                  styles.headerSubtitle,
                  {
                    color: subtitleColor,
                  },
                ]}
                numberOfLines={1}
              >
                {headerSubtitle}
              </Text>
            </View>
          </TouchableOpacity>

          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={() => startCall(roomId, 'video', title)}
              style={styles.headerIconBtn}
              accessibilityLabel="Start video call"
            >
              <VideoIcon size={21} color={colors.text} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => startCall(roomId, 'audio', title)}
              style={styles.headerIconBtn}
              accessibilityLabel="Start audio call"
            >
              <PhoneIcon size={19} color={colors.text} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setSearchOpen(true)}
              style={styles.headerIconBtn}
              accessibilityLabel="Search messages"
            >
              <SearchIcon size={19} color={colors.text} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMenuOpen(true)}
              style={styles.headerIconBtnNarrow}
              accessibilityLabel="Chat menu"
            >
              <MenuDotsIcon size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Ongoing Call Join Banner */}
      {showOngoingCallBanner && roomActiveCall ? (
        <View style={styles.ongoingCallBanner}>
          <View style={styles.ongoingCallInfo}>
            {roomActiveCall.callType === 'video' ? (
              <VideoIcon size={18} color="#FFFFFF" />
            ) : (
              <PhoneIcon size={17} color="#FFFFFF" />
            )}
            <Text style={styles.ongoingCallText} numberOfLines={1}>
              Ongoing {roomActiveCall.callType} call (
              {Math.max(1, roomActiveCall.participantCount)} in call)
            </Text>
          </View>
          <TouchableOpacity
            onPress={() =>
              joinCall({
                ...roomActiveCall,
                roomName: roomActiveCall.roomName || title,
              })
            }
            style={styles.joinCallBtn}
          >
            <Text style={styles.joinCallText}>JOIN</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={[
          styles.flex,
          {
            backgroundColor: colors.chatBackground,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ChatRoom
          messages={messages}
          loading={loading}
          currentUserId={user?.id ?? ''}
          currentUsername={user?.username ?? ''}
          isDirect={isDirect}
          canDeleteOthers={canDeleteOthers}
          searchQuery={searchOpen ? searchQuery : ''}
          activeMatchMessageId={activeMatchMessageId}
          scrollToMatchKey={scrollToMatchKey}
          onReact={handleReact}
          onReply={msg => {
            setEditingMessage(null);
            setReplyTo(msg);
          }}
          onEdit={msg => {
            setReplyTo(null);
            setEditingMessage(msg);
          }}
          onDeleteForMe={handleDeleteForMe}
          onDeleteForEveryone={handleDeleteForEveryone}
        />

        <TypingIndicator users={typingUsers} />

        <MessageInput
          disabled={composerDisabled}
          disabledReason={disabledReason}
          replyTo={replyTo}
          editingMessage={editingMessage}
          uploadingMedia={uploadingMedia}
          onCancelReply={() => setReplyTo(null)}
          onCancelEdit={() => setEditingMessage(null)}
          onSend={handleSend}
          onSaveEdit={handleSaveEdit}
          onTypingChange={isTyping => emitTyping(roomId, isTyping)}
          onSendMedia={handleSendMedia}
        />
      </KeyboardAvoidingView>

      <OnlineUsersList
        visible={onlineSheetOpen}
        users={onlineUsers}
        roomName={title}
        currentUserId={user?.id}
        onClose={() => setOnlineSheetOpen(false)}
      />

      {/* 3-Dot Overflow Menu */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          style={[
            styles.overlay,
            {
              backgroundColor: colors.overlay,
            },
          ]}
          onPress={() => setMenuOpen(false)}
        >
          <Pressable
            style={[
              styles.menuSheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
            onPress={() => {}}
          >
            <TouchableOpacity style={styles.menuRow} onPress={openInfoScreen}>
              <Text
                style={[
                  styles.menuText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                {isDirect ? 'View contact' : 'Group info'}
              </Text>
            </TouchableOpacity>

            {!isDirect ? (
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => {
                  setMenuOpen(false);
                  setOnlineSheetOpen(true);
                }}
              >
                <Text
                  style={[
                    styles.menuText,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Online users ({onlineUsers.length})
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                setSearchOpen(true);
              }}
            >
              <Text
                style={[
                  styles.menuText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Search messages
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => handleClearChat('me')}
            >
              <Text
                style={[
                  styles.menuText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Clear chat for me
              </Text>
            </TouchableOpacity>

            {isDirect || canDeleteOthers ? (
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => handleClearChat('everyone')}
              >
                <Text
                  style={[
                    styles.menuText,
                    {
                      color: colors.danger,
                    },
                  ]}
                >
                  Clear chat for everyone
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                navigation.navigate('Settings');
              }}
            >
              <Text
                style={[
                  styles.menuText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Settings
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  backBtn: {
    width: 34,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginRight: 4,
  },
  headerTextBox: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 1,
    fontWeight: '500',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconBtnNarrow: {
    width: 30,
    height: 36,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchHeaderInput: {
    flex: 1,
    fontSize: 15.5,
    paddingVertical: 0,
    paddingHorizontal: 4,
  },
  matchCountText: {
    fontSize: 12,
    fontWeight: '600',
    marginRight: 4,
  },
  ongoingCallBanner: {
    backgroundColor: '#005C4B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 10,
  },
  ongoingCallInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  ongoingCallText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    flex: 1,
  },
  joinCallBtn: {
    backgroundColor: '#00A884',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 5,
  },
  joinCallText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 58,
    paddingRight: 10,
  },
  menuSheet: {
    width: 216,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 6,
    },
    shadowOpacity: 0.22,
    shadowRadius: 12,
  },
  menuRow: {
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  menuText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
