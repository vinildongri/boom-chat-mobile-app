import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient, apiRequest } from '../api/apiClient';
import { Avatar } from '../components/Avatar';
import {
  CloseIcon,
  CompassIcon,
  LockIcon,
  MailIcon,
  MenuDotsIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SunIcon,
} from '../components/Icons';
import { MessageTicks } from '../components/MessageTicks';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import {
  appendCachedMessage,
  getCachedRooms,
  getRoomsLastSyncedAt,
  hasCachedRooms,
  hydrateChatCache,
  ROOMS_STALE_MS,
  setCachedRooms,
} from '../utils/chatCache';
import {
  formatMessagePreview,
  formatRoomTime,
  getRoomDisplayName,
} from '../utils/format';
import {
  normalizeMessage,
  normalizeRoom,
  normalizeUser,
  unwrapList,
} from '../utils/normalize';
export function ChatsScreen({ navigation }) {
  const { user } = useAuth();
  const { colors, isDark, toggleTheme } = useTheme();
  const {
    connected,
    presenceMap,
    notifications,
    refreshNotifications,
    subscribe,
  } = useSocket();
  const [rooms, setRooms] = useState(() => getCachedRooms());
  const [loading, setLoading] = useState(() => !hasCachedRooms());
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [startingDmUserId, setStartingDmUserId] = useState(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupPrivate, setGroupPrivate] = useState(false);
  const [groupAdminsOnly, setGroupAdminsOnly] = useState(false);
  const [creating, setCreating] = useState(false);

  // Hydrate AsyncStorage cache into memory if needed (fast no-op when already warm)
  useEffect(() => {
    let active = true;
    if (!hasCachedRooms()) {
      hydrateChatCache().then(() => {
        if (active && hasCachedRooms()) {
          setRooms(getCachedRooms());
          setLoading(false);
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);
  const loadRooms = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      }
      try {
        const data = await apiClient.get('/rooms');
        const list = unwrapList(data, ['rooms', 'data'])
          .map(item => normalizeRoom(item, user?.id))
          .filter(r => Boolean(r.id));
        setRooms(list);
        setCachedRooms(list, true);
      } catch (err) {
        if (!isRefresh && !hasCachedRooms()) {
          Alert.alert(
            'Could not load chats',
            err?.message || 'Please check your connection and try again.',
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id],
  );
  useFocusEffect(
    useCallback(() => {
      // Sync local UI with latest in-memory cache immediately (0 ms)
      if (hasCachedRooms()) {
        setRooms(getCachedRooms());
        setLoading(false);
      }
      const isFresh =
        connected &&
        hasCachedRooms() &&
        Date.now() - getRoomsLastSyncedAt() < ROOMS_STALE_MS;
      if (!isFresh) {
        loadRooms(false);
        refreshNotifications();
      }
    }, [connected, loadRooms, refreshNotifications]),
  );
  useEffect(() => {
    const handleIncomingMessage = (payload, incrementUnread) => {
      const msgRaw = payload?.message ?? payload;
      const msg = normalizeMessage(msgRaw);
      const targetRoomId = String(payload?.roomId ?? msg.roomId ?? '');
      if (!targetRoomId) {
        return;
      }
      // Keep the room's message cache warm immediately
      if (msg.id) {
        appendCachedMessage(targetRoomId, {
          ...msg,
          roomId: targetRoomId,
        });
      }
      let foundRoom = false;
      const isFromOther = Boolean(
        !msg.senderId ||
          msg.senderId.toLowerCase() !== (user?.id ?? '').toLowerCase(),
      );
      setRooms(prev => {
        const next = prev.map(r => {
          if (r.id !== targetRoomId) {
            return r;
          }
          foundRoom = true;
          const prevLastId = r.lastMessage?.id;
          const isDuplicate = Boolean(
            prevLastId && msg.id && prevLastId === msg.id,
          );
          return {
            ...r,
            lastMessage: {
              id: msg.id,
              text: msg.text,
              type: msg.type,
              senderId: msg.senderId || undefined,
              senderUsername: msg.senderUsername,
              status: msg.status,
              isDeletedForEveryone: msg.isDeletedForEveryone,
              createdAt: msg.createdAt,
            },
            unreadCount:
              incrementUnread && isFromOther && !isDuplicate
                ? r.unreadCount + 1
                : r.unreadCount,
            updatedAt: msg.createdAt,
          };
        });
        if (foundRoom) {
          setCachedRooms(next, false);
        }
        return next;
      });
      if (!foundRoom) {
        loadRooms(false);
      }
    };
    const unsubs = [
      subscribe('newMessageNotification', payload =>
        handleIncomingMessage(payload, true),
      ),
      subscribe('chatMessage', payload =>
        handleIncomingMessage(payload, false),
      ),
      subscribe('systemMessage', payload =>
        handleIncomingMessage(
          {
            ...(payload?.message ?? payload),
            type: payload?.type || 'system',
          },
          false,
        ),
      ),
      subscribe('roomCreated', payload => {
        const createdRaw = payload?.room ?? payload;
        const created = normalizeRoom(createdRaw, user?.id);
        if (!created.id) {
          loadRooms(false);
          return;
        }
        setRooms(prev => {
          if (prev.some(r => r.id === created.id)) {
            return prev;
          }
          const next = [created, ...prev];
          setCachedRooms(next, false);
          return next;
        });
      }),
      subscribe('roomUpdated', payload => {
        const updatedRaw = payload?.room ?? payload;
        const updated = normalizeRoom(updatedRaw, user?.id);
        if (!updated.id) {
          return;
        }
        let found = false;
        setRooms(prev => {
          const next = prev.map(r => {
            if (r.id !== updated.id) {
              return r;
            }
            found = true;
            return {
              ...r,
              ...updated,
              lastMessage: updated.lastMessage ?? r.lastMessage,
            };
          });
          if (found) {
            setCachedRooms(next, false);
          }
          return next;
        });
        if (!found) {
          loadRooms(false);
        }
      }),
      subscribe('roomDeleted', payload => {
        const deletedId = String(
          payload?.roomId ?? payload?.id ?? payload?._id ?? '',
        );
        if (!deletedId) {
          return;
        }
        setRooms(prev => {
          const next = prev.filter(r => r.id !== deletedId);
          setCachedRooms(next, false);
          return next;
        });
      }),
      subscribe('memberRemoved', payload => {
        const targetRoomId = String(payload?.roomId ?? '');
        const removedUserId = String(
          payload?.userId ?? payload?.memberId ?? '',
        );
        if (targetRoomId && removedUserId === user?.id) {
          setRooms(prev => {
            const next = prev.filter(r => r.id !== targetRoomId);
            setCachedRooms(next, false);
            return next;
          });
        }
      }),
      subscribe('messagesRead', payload => {
        const targetRoomId = String(payload?.roomId ?? '');
        const readerId = String(payload?.userId ?? payload?.readerId ?? '');
        if (!targetRoomId) {
          return;
        }
        if (readerId && readerId === user?.id) {
          setRooms(prev => {
            const next = prev.map(r =>
              r.id === targetRoomId
                ? {
                    ...r,
                    unreadCount: 0,
                  }
                : r,
            );
            setCachedRooms(next, false);
            return next;
          });
        }
      }),
      subscribe('userPresenceUpdated', payload => {
        const targetUserId = String(payload?.userId ?? '');
        if (!targetUserId) {
          return;
        }
        const isOnline = Boolean(payload?.isOnline);
        const lastSeen = payload?.lastSeen ? String(payload.lastSeen) : null;
        setRooms(prev => {
          let changed = false;
          const next = prev.map(r => {
            if (!r.isDirect || r.otherUser?.id !== targetUserId) {
              return r;
            }
            changed = true;
            return {
              ...r,
              otherUser: {
                ...r.otherUser,
                isOnline,
                lastSeen,
              },
            };
          });
          if (changed) {
            setCachedRooms(next, false);
          }
          return next;
        });
      }),
      subscribe('joinRequestReceived', () => loadRooms(false)),
      subscribe('joinRequestResolved', () => loadRooms(false)),
      subscribe('dmRequestResolved', () => loadRooms(false)),
      subscribe('userBlockUpdated', () => loadRooms(false)),
    ];
    return () => {
      unsubs.forEach(fn => fn());
    };
  }, [loadRooms, subscribe, user?.id]);
  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) {
      setUserResults([]);
      setSearchingUsers(false);
      return undefined;
    }
    let cancelled = false;
    setSearchingUsers(true);
    const timer = setTimeout(async () => {
      try {
        const data = await apiClient.get(
          `/users/search?q=${encodeURIComponent(query)}`,
        );
        if (!cancelled) {
          const users = unwrapList(data, ['users', 'data'])
            .map(normalizeUser)
            .filter(u => u.id && u.id !== user?.id);
          setUserResults(users);
        }
      } catch {
        if (!cancelled) {
          setUserResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingUsers(false);
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, user?.id]);
  const filteredRooms = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rooms
      .filter(room => {
        if (tab === 'groups' && room.isDirect) {
          return false;
        }
        if (tab === 'direct' && !room.isDirect) {
          return false;
        }
        if (tab === 'unread' && room.unreadCount <= 0) {
          return false;
        }
        if (!query) {
          return true;
        }
        const displayName = getRoomDisplayName(room).toLowerCase();
        const desc = (room.description || '').toLowerCase();
        return displayName.includes(query) || desc.includes(query);
      })
      .sort((a, b) => {
        const timeA = a.lastMessage?.createdAt || a.updatedAt || '';
        const timeB = b.lastMessage?.createdAt || b.updatedAt || '';
        if (timeA && timeB) {
          return new Date(timeB).getTime() - new Date(timeA).getTime();
        }
        if (timeA) {
          return -1;
        }
        if (timeB) {
          return 1;
        }
        return getRoomDisplayName(a).localeCompare(getRoomDisplayName(b));
      });
  }, [rooms, search, tab]);
  const handleOpenDirect = async target => {
    if (target.existingRoomId) {
      const existing = rooms.find(r => r.id === target.existingRoomId);
      navigation.navigate('Chat', {
        roomId: target.existingRoomId,
        roomName: target.username,
        initialRoom: existing,
      });
      return;
    }
    if (target.isBlockedByMe) {
      Alert.alert(
        'User blocked',
        `Unblock ${target.username} from Settings before sending messages.`,
      );
      return;
    }
    if (target.hasBlockedMe) {
      Alert.alert('Unavailable', 'You cannot message this user.');
      return;
    }
    if (target.hasPendingDmRequest) {
      Alert.alert(
        'Request pending',
        `Your message request to ${target.username} is waiting for approval.`,
      );
      return;
    }
    setStartingDmUserId(target.id);
    try {
      const res = await apiRequest('/rooms/direct', {
        method: 'POST',
        body: {
          targetUserId: target.id,
        },
      });
      if (res.status === 202 || res.data?.status === 'pending') {
        Alert.alert(
          'Request sent',
          res.data?.message ||
            `Message request sent to ${target.username}. You can chat once they approve.`,
        );
        setUserResults(prev =>
          prev.map(u =>
            u.id === target.id
              ? {
                  ...u,
                  hasPendingDmRequest: true,
                }
              : u,
          ),
        );
        return;
      }
      if (res.data?.room) {
        const room = normalizeRoom(res.data.room, user?.id);
        setSearch('');
        loadRooms(false);
        navigation.navigate('Chat', {
          roomId: room.id,
          roomName: getRoomDisplayName(room),
          initialRoom: room,
        });
      }
    } catch (err) {
      Alert.alert(
        'Cannot start chat',
        err?.message || 'Unable to start direct chat right now.',
      );
    } finally {
      setStartingDmUserId(null);
    }
  };
  const handleCreateGroup = async () => {
    const trimmedName = groupName.trim();
    if (!trimmedName) {
      Alert.alert('Group name required', 'Please enter a name for the group.');
      return;
    }
    setCreating(true);
    try {
      const data = await apiClient.post('/rooms', {
        name: trimmedName,
        description: groupDesc.trim() || undefined,
        isPrivate: groupPrivate,
        adminsOnlyChat: groupAdminsOnly,
      });
      const created = normalizeRoom(data?.room ?? data, user?.id);
      setCreateVisible(false);
      setGroupName('');
      setGroupDesc('');
      setGroupPrivate(false);
      setGroupAdminsOnly(false);
      loadRooms(false);
      if (created.id) {
        navigation.navigate('Chat', {
          roomId: created.id,
          roomName: created.name,
          initialRoom: created,
        });
      }
    } catch (err) {
      Alert.alert(
        'Failed to create group',
        err?.message || 'Please try again.',
      );
    } finally {
      setCreating(false);
    }
  };
  const renderRoomItem = ({ item }) => {
    const title = getRoomDisplayName(item);
    const otherId = item.otherUser?.id || '';
    const livePresence = otherId ? presenceMap[otherId] : undefined;
    const isOnline = item.isDirect
      ? livePresence
        ? livePresence.isOnline
        : Boolean(item.otherUser?.isOnline)
      : false;
    const isLastMine = Boolean(
      user?.id &&
        item.lastMessage?.senderId &&
        item.lastMessage.senderId === user.id &&
        item.lastMessage.type !== 'system' &&
        item.lastMessage.type !== 'call',
    );
    const rawPreview = formatMessagePreview(item.lastMessage, user?.id);
    const preview =
      isLastMine && rawPreview.startsWith('You: ')
        ? rawPreview.slice(5)
        : rawPreview;
    const timeLabel = formatRoomTime(
      item.lastMessage?.createdAt || item.updatedAt,
    );
    return (
      <TouchableOpacity
        activeOpacity={0.72}
        onPress={() =>
          navigation.navigate('Chat', {
            roomId: item.id,
            roomName: title,
            initialRoom: item,
          })
        }
        style={[
          styles.roomWrapper,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <View style={styles.roomRow}>
          <Avatar
            name={title}
            colorSeed={item.otherUser?.id || item.id}
            size={52}
            isGroup={!item.isDirect}
            showOnline={item.isDirect}
            isOnline={isOnline}
            borderColor={colors.background}
          />

          <View style={styles.roomMiddle}>
            <View style={styles.roomTopLine}>
              <View style={styles.titleRow}>
                <Text
                  style={[
                    styles.roomTitle,
                    {
                      color: colors.text,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {title}
                </Text>
                {item.isPrivate && !item.isDirect ? (
                  <LockIcon size={12} color={colors.textSecondary} />
                ) : null}
              </View>
              <Text
                style={[
                  styles.roomTime,
                  {
                    color:
                      item.unreadCount > 0
                        ? colors.primary
                        : colors.textSecondary,
                  },
                ]}
              >
                {timeLabel}
              </Text>
            </View>

            <View style={styles.roomBottomLine}>
              <View style={styles.previewRow}>
                {isLastMine && !item.lastMessage?.isDeletedForEveryone ? (
                  <MessageTicks
                    status={item.lastMessage?.status ?? 'sent'}
                    size={14}
                  />
                ) : null}
                <Text
                  style={[
                    styles.roomPreview,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {preview}
                </Text>
              </View>

              <View style={styles.badgesRight}>
                {item.pendingRequestsCount > 0 &&
                (item.isOwner || item.isAdmin) ? (
                  <View
                    style={[
                      styles.requestBadge,
                      {
                        backgroundColor: colors.warning,
                      },
                    ]}
                  >
                    <Text style={styles.requestBadgeText}>
                      {item.pendingRequestsCount}
                    </Text>
                  </View>
                ) : null}
                {item.unreadCount > 0 ? (
                  <View
                    style={[
                      styles.unreadBadge,
                      {
                        backgroundColor: colors.unreadBadgeBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.unreadBadgeText,
                        {
                          color: colors.unreadBadgeText,
                        },
                      ]}
                    >
                      {item.unreadCount > 99 ? '99+' : item.unreadCount}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </View>
        <View
          style={[
            styles.insetDivider,
            {
              backgroundColor: colors.divider,
            },
          ]}
        />
      </TouchableOpacity>
    );
  };
  const hasSearchQuery = search.trim().length >= 2;
  const dmBadge = notifications.pendingDmRequestsCount;
  const chipItems = [
    {
      key: 'all',
      label: 'All',
    },
    {
      key: 'groups',
      label: 'Groups',
    },
    {
      key: 'direct',
      label: 'Direct',
    },
    {
      key: 'unread',
      label: 'Unread',
    },
  ];
  return (
    <SafeAreaView
      style={[
        styles.safe,
        {
          backgroundColor: colors.background,
        },
      ]}
      edges={['top', 'left', 'right']}
    >
      {/* WhatsApp Top Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <View style={styles.headerLeft}>
          <Text
            style={[
              styles.headerTitle,
              {
                color: colors.headerTitle,
              },
            ]}
          >
            BoomChat
          </Text>
          {!connected ? (
            <View
              style={[
                styles.offlineDot,
                {
                  backgroundColor: colors.warning,
                },
              ]}
            />
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => navigation.navigate('Requests')}
            style={styles.headerIconBtn}
            accessibilityLabel="Message requests"
          >
            <MailIcon size={20} color={colors.text} />
            {dmBadge > 0 ? (
              <View
                style={[
                  styles.iconBadge,
                  {
                    backgroundColor: colors.primary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.iconBadgeText,
                    {
                      color: colors.unreadBadgeText,
                    },
                  ]}
                >
                  {dmBadge > 9 ? '9+' : dmBadge}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate('DiscoverGroups')}
            style={styles.headerIconBtn}
            accessibilityLabel="Discover groups"
          >
            <CompassIcon size={21} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={toggleTheme}
            style={styles.headerIconBtn}
            accessibilityLabel="Toggle theme"
          >
            {isDark ? (
              <SunIcon size={20} color={colors.text} />
            ) : (
              <MoonIcon size={20} color={colors.text} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate('Settings')}
            style={styles.headerIconBtn}
            accessibilityLabel="Settings"
          >
            <MenuDotsIcon size={20} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Rounded Pill Search Bar */}
      <View
        style={[
          styles.searchSection,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <View
          style={[
            styles.searchPill,
            {
              backgroundColor: colors.inputBg,
            },
          ]}
        >
          <SearchIcon size={18} color={colors.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Ask or search chats & users"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            style={[
              styles.searchInput,
              {
                color: colors.text,
              },
            ]}
          />
          {search.length > 0 ? (
            <TouchableOpacity
              onPress={() => setSearch('')}
              style={styles.clearSearchBtn}
            >
              <CloseIcon size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Compact Filter Chips */}
      <View
        style={[
          styles.chipsRow,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        {chipItems.map(chip => {
          const active = tab === chip.key;
          return (
            <TouchableOpacity
              key={chip.key}
              onPress={() => setTab(chip.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active
                    ? colors.chipActiveBg
                    : colors.chipInactiveBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  {
                    color: active
                      ? colors.chipActiveText
                      : colors.chipInactiveText,
                  },
                ]}
              >
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && rooms.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredRooms}
          keyExtractor={item => item.id}
          renderItem={renderRoomItem}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                loadRooms(true);
                refreshNotifications();
              }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListHeaderComponent={
            hasSearchQuery ? (
              <View
                style={[
                  styles.userSearchSection,
                  {
                    backgroundColor: colors.surface,
                    borderBottomColor: colors.divider,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sectionLabel,
                    {
                      color: colors.primary,
                    },
                  ]}
                >
                  Users matching “{search.trim()}”
                </Text>
                {searchingUsers ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.primary}
                    style={styles.searchLoader}
                  />
                ) : userResults.length === 0 ? (
                  <Text
                    style={[
                      styles.noUsersText,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    No verified users found.
                  </Text>
                ) : (
                  userResults.map(u => {
                    const isBusy = startingDmUserId === u.id;
                    const pillLabel = u.existingRoomId
                      ? 'Open'
                      : u.isBlockedByMe
                      ? 'Blocked'
                      : u.hasBlockedMe
                      ? 'Unavailable'
                      : u.hasPendingDmRequest
                      ? 'Pending'
                      : u.isPrivateAccount
                      ? 'Request'
                      : 'Message';
                    return (
                      <TouchableOpacity
                        key={u.id}
                        disabled={isBusy}
                        onPress={() => handleOpenDirect(u)}
                        style={[
                          styles.userRow,
                          {
                            borderBottomColor: colors.divider,
                          },
                        ]}
                      >
                        <Avatar
                          name={u.username}
                          colorSeed={u.id}
                          size={42}
                          showOnline
                          isOnline={Boolean(
                            presenceMap[u.id]?.isOnline ?? u.isOnline,
                          )}
                          borderColor={colors.surface}
                        />
                        <View style={styles.userInfo}>
                          <Text
                            style={[
                              styles.userName,
                              {
                                color: colors.text,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {u.username} {u.isPrivateAccount ? '🔒' : ''}
                          </Text>
                          <Text
                            style={[
                              styles.userBio,
                              {
                                color: colors.textSecondary,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {u.bio || 'Hey there! I am using BoomChat.'}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.dmActionPill,
                            {
                              backgroundColor:
                                u.isBlockedByMe || u.hasBlockedMe
                                  ? colors.dangerSoft
                                  : u.hasPendingDmRequest
                                  ? colors.warningSoft
                                  : colors.primarySoft,
                            },
                          ]}
                        >
                          {isBusy ? (
                            <ActivityIndicator
                              size="small"
                              color={colors.primary}
                            />
                          ) : (
                            <Text
                              style={[
                                styles.dmActionText,
                                {
                                  color:
                                    u.isBlockedByMe || u.hasBlockedMe
                                      ? colors.danger
                                      : u.hasPendingDmRequest
                                      ? colors.warning
                                      : colors.primary,
                                },
                              ]}
                            >
                              {pillLabel}
                            </Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text
                style={[
                  styles.emptyTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                {tab === 'unread' ? 'No unread chats' : 'No chats yet'}
              </Text>
              <Text
                style={[
                  styles.emptySubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Tap the green + button below to create a group, or search above
                to start a direct chat.
              </Text>
            </View>
          }
          contentContainerStyle={
            filteredRooms.length === 0 && !hasSearchQuery
              ? styles.emptyContainer
              : styles.listPadBottom
          }
        />
      )}

      {/* Modern WhatsApp Rounded-Square FAB */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => setCreateVisible(true)}
        style={[
          styles.fab,
          {
            backgroundColor: colors.fabBg,
          },
        ]}
        accessibilityLabel="Create group"
      >
        <PlusIcon size={26} color="#FFFFFF" />
      </TouchableOpacity>

      {/* Create Group Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateVisible(false)}
      >
        <Pressable
          style={[
            styles.overlay,
            {
              backgroundColor: colors.overlay,
            },
          ]}
          onPress={() => setCreateVisible(false)}
        >
          <Pressable
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
              },
            ]}
            onPress={() => {}}
          >
            <ScrollView keyboardShouldPersistTaps="handled">
              <View
                style={[
                  styles.handle,
                  {
                    backgroundColor: colors.textMuted,
                  },
                ]}
              />
              <Text
                style={[
                  styles.modalTitle,
                  {
                    color: colors.text,
                  },
                ]}
              >
                New group
              </Text>

              <Text
                style={[
                  styles.fieldLabel,
                  {
                    color: colors.primary,
                  },
                ]}
              >
                Group name
              </Text>
              <TextInput
                value={groupName}
                onChangeText={setGroupName}
                placeholder="Type group subject here..."
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <Text
                style={[
                  styles.fieldLabel,
                  {
                    color: colors.primary,
                  },
                ]}
              >
                Description (optional)
              </Text>
              <TextInput
                value={groupDesc}
                onChangeText={setGroupDesc}
                placeholder="Add a short description..."
                placeholderTextColor={colors.textSecondary}
                multiline
                style={[
                  styles.modalInput,
                  styles.modalTextarea,
                  {
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <View
                style={[
                  styles.switchRow,
                  {
                    borderBottomColor: colors.divider,
                  },
                ]}
              >
                <View style={styles.switchInfo}>
                  <Text
                    style={[
                      styles.switchTitle,
                      {
                        color: colors.text,
                      },
                    ]}
                  >
                    Private group
                  </Text>
                  <Text
                    style={[
                      styles.switchDesc,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    Require admin approval to join
                  </Text>
                </View>
                <Switch
                  value={groupPrivate}
                  onValueChange={setGroupPrivate}
                  trackColor={{
                    false: colors.border,
                    true: colors.primary,
                  }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchInfo}>
                  <Text
                    style={[
                      styles.switchTitle,
                      {
                        color: colors.text,
                      },
                    ]}
                  >
                    Admins-only chat
                  </Text>
                  <Text
                    style={[
                      styles.switchDesc,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    Only admins can send messages
                  </Text>
                </View>
                <Switch
                  value={groupAdminsOnly}
                  onValueChange={setGroupAdminsOnly}
                  trackColor={{
                    false: colors.border,
                    true: colors.primary,
                  }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => setCreateVisible(false)}
                  style={[
                    styles.modalCancelBtn,
                    {
                      backgroundColor: colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modalCancelText,
                      {
                        color: colors.text,
                      },
                    ]}
                  >
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={creating}
                  onPress={handleCreateGroup}
                  style={[
                    styles.modalCreateBtn,
                    {
                      backgroundColor: colors.primary,
                    },
                  ]}
                >
                  {creating ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalCreateText}>Create group</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  offlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerIconGlyph: {
    fontSize: 20,
    fontWeight: '600',
  },
  headerEmojiGlyph: {
    fontSize: 17,
  },
  iconBadge: {
    position: 'absolute',
    top: 3,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    paddingHorizontal: 14,
    height: 44,
    gap: 8,
  },
  searchIcon: {
    fontSize: 20,
    marginTop: -2,
  },
  searchInput: {
    flex: 1,
    fontSize: 15.5,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  clearSearchText: {
    fontSize: 14,
    fontWeight: '700',
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 18,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomWrapper: {
    width: '100%',
  },
  roomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 14,
  },
  roomMiddle: {
    flex: 1,
    gap: 4,
  },
  roomTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 5,
  },
  roomTitle: {
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  miniFlag: {
    fontSize: 11,
  },
  roomTime: {
    fontSize: 12,
    fontWeight: '500',
  },
  roomBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  miniTick: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: -2.5,
    marginRight: 2,
  },
  roomPreview: {
    fontSize: 14,
    flex: 1,
  },
  badgesRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  requestBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 82,
    marginRight: 16,
  },
  userSearchSection: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  searchLoader: {
    marginVertical: 10,
  },
  noUsersText: {
    fontSize: 13.5,
    paddingVertical: 6,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  userBio: {
    fontSize: 13,
    marginTop: 1,
  },
  dmActionPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    minWidth: 72,
    alignItems: 'center',
  },
  dmActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  listPadBottom: {
    paddingBottom: 92,
  },
  emptyBox: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 22,
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 3,
    },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  fabIcon: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 30,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingBottom: 24,
    maxHeight: '85%',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    marginBottom: 14,
    opacity: 0.4,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 10,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  modalTextarea: {
    minHeight: 70,
    textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  switchInfo: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  switchDesc: {
    fontSize: 12.5,
    marginTop: 2,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 24,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: '700',
  },
  modalCreateBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 24,
    alignItems: 'center',
  },
  modalCreateText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
