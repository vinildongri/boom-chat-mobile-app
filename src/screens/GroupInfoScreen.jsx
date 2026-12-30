import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { apiClient } from '../api/apiClient';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import { isGeneralRoom } from '../utils/format';
import {
  normalizeJoinRequest,
  normalizeRoom,
  normalizeUser,
  unwrapList,
} from '../utils/normalize';
export function GroupInfoScreen({ navigation, route }) {
  const { roomId, roomName } = route.params;
  const { user } = useAuth();
  const { colors } = useTheme();
  const { presenceMap, subscribe, refreshNotifications } = useSocket();
  const searchInputRef = useRef(null);
  const [room, setRoom] = useState(null);
  const [joinRequests, setJoinRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editName, setEditName] = useState(roomName || '');
  const [editDesc, setEditDesc] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [addAsAdmin, setAddAsAdmin] = useState(false);
  const [addingUserId, setAddingUserId] = useState(null);
  const loadGroupData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      }
      try {
        const data = await apiClient.get('/rooms');
        const list = unwrapList(data, ['rooms', 'data']).map(r =>
          normalizeRoom(r, user?.id),
        );
        const found = list.find(r => r.id === roomId) ?? null;
        if (found) {
          setRoom(found);
          setEditName(found.name);
          setEditDesc(found.description || '');
          if (found.isOwner || found.isAdmin) {
            try {
              const reqData = await apiClient.get(`/rooms/${roomId}/requests`);
              const reqList = unwrapList(reqData, ['requests', 'data']).map(
                item => normalizeJoinRequest(item, roomId),
              );
              setJoinRequests(reqList);
            } catch {
              setJoinRequests([]);
            }
          } else {
            setJoinRequests([]);
          }
        }
      } catch (err) {
        if (!isRefresh) {
          Alert.alert(
            'Could not load group info',
            err?.message || 'Please try again.',
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [roomId, user?.id],
  );
  useEffect(() => {
    loadGroupData(false);
  }, [loadGroupData]);
  useEffect(() => {
    const refresh = () => loadGroupData(false);
    const unsubs = [
      subscribe('roomUpdated', refresh),
      subscribe('joinRequestReceived', refresh),
      subscribe('joinRequestResolved', refresh),
      subscribe('memberRemoved', refresh),
      subscribe('roomDeleted', payload => {
        const deletedId = String(payload?.roomId ?? payload?.id ?? '');
        if (deletedId === roomId) {
          navigation.navigate('Chats');
        }
      }),
    ];
    return () => unsubs.forEach(fn => fn());
  }, [loadGroupData, navigation, roomId, subscribe]);
  useEffect(() => {
    const q = memberQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearchingUsers(false);
      return undefined;
    }
    let cancelled = false;
    setSearchingUsers(true);
    const timer = setTimeout(async () => {
      try {
        const data = await apiClient.get(
          `/users/search?q=${encodeURIComponent(q)}`,
        );
        if (!cancelled) {
          const existingIds = new Set(
            (room?.members ?? []).map(member => member.id),
          );
          const users = unwrapList(data, ['users', 'data'])
            .map(normalizeUser)
            .filter(u => u.id && !existingIds.has(u.id));
          setSearchResults(users);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingUsers(false);
        }
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [memberQuery, room?.members]);
  const isOwner = Boolean(room?.isOwner);
  const isAdmin = Boolean(room?.isOwner || room?.isAdmin);
  const general = isGeneralRoom(room);
  const patchSettings = async patch => {
    try {
      const data = await apiClient.patch(`/rooms/${roomId}/settings`, patch);
      if (data?.room) {
        setRoom(normalizeRoom(data.room, user?.id));
      } else {
        setRoom(prev =>
          prev
            ? {
                ...prev,
                ...patch,
              }
            : prev,
        );
      }
      return true;
    } catch (err) {
      Alert.alert(
        'Update failed',
        err?.message || 'Could not save group settings.',
      );
      return false;
    }
  };
  const handleSaveMeta = async () => {
    if (!editName.trim()) {
      Alert.alert('Invalid name', 'Group name cannot be empty.');
      return;
    }
    setSavingMeta(true);
    const ok = await patchSettings({
      name: general ? room?.name : editName.trim(),
      description: editDesc.trim(),
    });
    setSavingMeta(false);
    if (ok) {
      Alert.alert('Saved', 'Group details updated.');
    }
  };
  const handleClearChat = () => {
    Alert.alert(
      'Clear chat?',
      'This will clear your local messages for this group.',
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
              await apiClient.delete(`/rooms/${roomId}/messages?scope=me`);
              Alert.alert('Cleared', 'Messages cleared for you.');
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
  const handleAddMember = async candidate => {
    setAddingUserId(candidate.id);
    try {
      await apiClient.post(`/rooms/${roomId}/members`, {
        userId: candidate.id,
        makeAdmin: addAsAdmin,
      });
      Alert.alert(
        'Member added',
        `${candidate.username} added${addAsAdmin ? ' as Admin' : ''}.`,
      );
      setSearchResults(prev => prev.filter(u => u.id !== candidate.id));
      loadGroupData(false);
    } catch (err) {
      Alert.alert(
        'Could not add member',
        err?.message || 'Unable to add this user to the group.',
      );
    } finally {
      setAddingUserId(null);
    }
  };
  const handleJoinRequestAction = async (req, action) => {
    try {
      await apiClient.post(`/rooms/${roomId}/requests/${req.user.id}`, {
        action,
      });
      setJoinRequests(prev =>
        prev.filter(item => item.user.id !== req.user.id),
      );
      refreshNotifications();
      loadGroupData(false);
    } catch (err) {
      Alert.alert(
        'Action failed',
        err?.message || `Could not ${action} join request.`,
      );
    }
  };
  const handleToggleRole = async member => {
    const nextRole = member.isAdmin ? 'member' : 'admin';
    try {
      await apiClient.patch(`/rooms/${roomId}/members/${member.id}/role`, {
        role: nextRole,
      });
      loadGroupData(false);
    } catch (err) {
      Alert.alert(
        'Role update failed',
        err?.message || 'Could not update member role.',
      );
    }
  };
  const handleRemoveMember = member => {
    Alert.alert(
      `Remove ${member.username}?`,
      'They will no longer be able to view or send messages in this group.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiClient.delete(`/rooms/${roomId}/members/${member.id}`);
              loadGroupData(false);
            } catch (err) {
              Alert.alert(
                'Remove failed',
                err?.message || 'Could not remove member.',
              );
            }
          },
        },
      ],
    );
  };
  const handleLeaveGroup = () => {
    Alert.alert(
      'Exit group?',
      `Are you sure you want to leave ${room?.name}?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Exit',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiClient.post(`/rooms/${roomId}/leave`, {});
              navigation.navigate('Chats');
            } catch (err) {
              Alert.alert(
                'Leave failed',
                err?.message || 'Could not leave group.',
              );
            }
          },
        },
      ],
    );
  };
  const handleDeleteGroup = () => {
    Alert.alert(
      'Delete group permanently?',
      `All messages in ${room?.name} will be permanently deleted for everyone.`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Delete Group',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiClient.delete(`/rooms/${roomId}`);
              navigation.navigate('Chats');
            } catch (err) {
              Alert.alert(
                'Delete failed',
                err?.message || 'Could not delete group.',
              );
            }
          },
        },
      ],
    );
  };
  const members = room?.members ?? [];
  return (
    <SafeAreaView
      style={[
        styles.safe,
        {
          backgroundColor: colors.background,
        },
      ]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
        >
          <Text
            style={[
              styles.backIcon,
              {
                color: colors.text,
              },
            ]}
          >
            ←
          </Text>
        </TouchableOpacity>
        <Text
          style={[
            styles.topBarTitle,
            {
              color: colors.text,
            },
          ]}
        >
          Group info
        </Text>
        <View style={styles.spacer} />
      </View>

      {loading && !room ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadGroupData(true)}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {/* WhatsApp Profile Header */}
          <View
            style={[
              styles.heroSection,
              {
                backgroundColor: colors.surface,
              },
            ]}
          >
            <Avatar
              name={room?.name || roomName}
              colorSeed={roomId}
              size={88}
              isGroup
            />
            <Text
              style={[
                styles.groupTitle,
                {
                  color: colors.text,
                },
              ]}
            >
              {room?.name || roomName}
            </Text>
            <Text
              style={[
                styles.groupMeta,
                {
                  color: colors.textSecondary,
                },
              ]}
            >
              Group · {room?.memberCount ?? members.length} members
              {room?.isPrivate ? ' · Private' : ''}
            </Text>
            {room?.description ? (
              <Text
                style={[
                  styles.groupDesc,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                {room.description}
              </Text>
            ) : null}

            {/* Horizontal Quick Action Row */}
            <View style={styles.quickRow}>
              <TouchableOpacity
                style={[
                  styles.quickBtn,
                  {
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => searchInputRef.current?.focus()}
              >
                <Text
                  style={[
                    styles.quickIcon,
                    {
                      color: colors.primary,
                    },
                  ]}
                >
                  ⌕
                </Text>
                <Text
                  style={[
                    styles.quickLabel,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Search
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.quickBtn,
                  {
                    borderColor: colors.border,
                  },
                ]}
                onPress={handleClearChat}
              >
                <Text
                  style={[
                    styles.quickIcon,
                    {
                      color: colors.primary,
                    },
                  ]}
                >
                  🗑
                </Text>
                <Text
                  style={[
                    styles.quickLabel,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Clear
                </Text>
              </TouchableOpacity>

              {!general ? (
                <TouchableOpacity
                  style={[
                    styles.quickBtn,
                    {
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={handleLeaveGroup}
                >
                  <Text
                    style={[
                      styles.quickIcon,
                      {
                        color: colors.danger,
                      },
                    ]}
                  >
                    ↪
                  </Text>
                  <Text
                    style={[
                      styles.quickLabel,
                      {
                        color: colors.danger,
                      },
                    ]}
                  >
                    Leave
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* Owner / Admin Settings */}
          {isAdmin ? (
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <Text
                style={[
                  styles.sectionTitle,
                  {
                    color: colors.primary,
                  },
                ]}
              >
                Group settings
              </Text>

              {!general ? (
                <>
                  <Text
                    style={[
                      styles.label,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    Group name
                  </Text>
                  <TextInput
                    value={editName}
                    onChangeText={setEditName}
                    placeholder="Group name"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surfaceMuted,
                        color: colors.text,
                        borderColor: colors.border,
                      },
                    ]}
                  />
                </>
              ) : null}

              <Text
                style={[
                  styles.label,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Description
              </Text>
              <TextInput
                value={editDesc}
                onChangeText={setEditDesc}
                placeholder="Add group description..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  styles.textarea,
                  {
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <TouchableOpacity
                disabled={savingMeta}
                onPress={handleSaveMeta}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                  },
                ]}
              >
                {savingMeta ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save changes</Text>
                )}
              </TouchableOpacity>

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
                      styles.switchLabel,
                      {
                        color: colors.text,
                      },
                    ]}
                  >
                    Admins-only chat
                  </Text>
                  <Text
                    style={[
                      styles.switchHint,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                  >
                    Only admins can send messages
                  </Text>
                </View>
                <Switch
                  value={Boolean(room?.adminsOnlyChat)}
                  onValueChange={val => {
                    patchSettings({
                      adminsOnlyChat: val,
                    });
                  }}
                  trackColor={{
                    false: colors.border,
                    true: colors.primary,
                  }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {!general ? (
                <View style={[styles.switchRow, styles.noBorder]}>
                  <View style={styles.switchInfo}>
                    <Text
                      style={[
                        styles.switchLabel,
                        {
                          color: colors.text,
                        },
                      ]}
                    >
                      Private group
                    </Text>
                    <Text
                      style={[
                        styles.switchHint,
                        {
                          color: colors.textSecondary,
                        },
                      ]}
                    >
                      Require admin approval to join
                    </Text>
                  </View>
                  <Switch
                    value={Boolean(room?.isPrivate)}
                    onValueChange={val => {
                      patchSettings({
                        isPrivate: val,
                      });
                    }}
                    trackColor={{
                      false: colors.border,
                      true: colors.primary,
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Add Member with Inline Admin Pill Toggle */}
          {isAdmin ? (
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <View style={styles.addHeaderRow}>
                <Text
                  style={[
                    styles.sectionTitle,
                    {
                      color: colors.primary,
                    },
                  ]}
                >
                  Add members
                </Text>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setAddAsAdmin(prev => !prev)}
                  style={[
                    styles.adminTogglePill,
                    {
                      backgroundColor: addAsAdmin
                        ? colors.primarySoft
                        : colors.surfaceMuted,
                      borderColor: addAsAdmin ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.adminToggleText,
                      {
                        color: addAsAdmin
                          ? colors.primary
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {addAsAdmin ? '✓ Admin' : '+ Admin'}
                  </Text>
                </TouchableOpacity>
              </View>

              <TextInput
                ref={searchInputRef}
                value={memberQuery}
                onChangeText={setMemberQuery}
                placeholder="Search users by username or email..."
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="none"
                style={[
                  styles.searchPill,
                  {
                    backgroundColor: colors.surfaceMuted,
                    color: colors.text,
                  },
                ]}
              />

              {searchingUsers ? (
                <ActivityIndicator
                  size="small"
                  color={colors.primary}
                  style={styles.loaderSmall}
                />
              ) : memberQuery.trim().length >= 2 &&
                searchResults.length === 0 ? (
                <Text
                  style={[
                    styles.emptySmall,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  No matching users available to add.
                </Text>
              ) : (
                searchResults.map(candidate => {
                  const busy = addingUserId === candidate.id;
                  return (
                    <View
                      key={candidate.id}
                      style={[
                        styles.row,
                        {
                          borderBottomColor: colors.divider,
                        },
                      ]}
                    >
                      <Avatar
                        name={candidate.username}
                        colorSeed={candidate.id}
                        size={42}
                        showOnline
                        isOnline={Boolean(
                          presenceMap[candidate.id]?.isOnline ??
                            candidate.isOnline,
                        )}
                        borderColor={colors.surface}
                      />
                      <View style={styles.rowInfo}>
                        <Text
                          style={[
                            styles.rowName,
                            {
                              color: colors.text,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {candidate.username}
                        </Text>
                        <Text
                          style={[
                            styles.rowSub,
                            {
                              color: colors.textSecondary,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {candidate.bio || candidate.email || 'BoomChat user'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => handleAddMember(candidate)}
                        style={[
                          styles.addBtn,
                          {
                            backgroundColor: colors.primary,
                          },
                        ]}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.addBtnText}>Add</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </View>
          ) : null}

          {/* Pending Join Requests */}
          {isAdmin && joinRequests.length > 0 ? (
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <Text
                style={[
                  styles.sectionTitle,
                  {
                    color: colors.primary,
                  },
                ]}
              >
                Pending requests ({joinRequests.length})
              </Text>
              {joinRequests.map(req => (
                <View
                  key={req.id || req.user.id}
                  style={[
                    styles.row,
                    {
                      borderBottomColor: colors.divider,
                    },
                  ]}
                >
                  <Avatar
                    name={req.user.username}
                    colorSeed={req.user.id}
                    size={42}
                    borderColor={colors.surface}
                  />
                  <View style={styles.rowInfo}>
                    <Text
                      style={[
                        styles.rowName,
                        {
                          color: colors.text,
                        },
                      ]}
                    >
                      {req.user.username}
                    </Text>
                    <Text
                      style={[
                        styles.rowSub,
                        {
                          color: colors.textSecondary,
                        },
                      ]}
                    >
                      Requested to join
                    </Text>
                  </View>
                  <View style={styles.reqBtns}>
                    <TouchableOpacity
                      onPress={() => handleJoinRequestAction(req, 'reject')}
                      style={[
                        styles.reqSmallBtn,
                        {
                          backgroundColor: colors.dangerSoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.reqRejectText,
                          {
                            color: colors.danger,
                          },
                        ]}
                      >
                        ✕
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleJoinRequestAction(req, 'approve')}
                      style={[
                        styles.reqSmallBtn,
                        {
                          backgroundColor: colors.primary,
                        },
                      ]}
                    >
                      <Text style={styles.reqApproveText}>✓</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {/* Members List */}
          <View
            style={[
              styles.sectionCard,
              {
                backgroundColor: colors.surface,
              },
            ]}
          >
            <Text
              style={[
                styles.sectionTitle,
                {
                  color: colors.primary,
                },
              ]}
            >
              {members.length} members
            </Text>

            {members.length === 0 ? (
              <Text
                style={[
                  styles.emptySmall,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Member list unavailable for this room.
              </Text>
            ) : (
              members.map(member => {
                const isMe = member.id === user?.id;
                const liveOnline =
                  presenceMap[member.id]?.isOnline ?? member.isOnline;
                const roleLabel = member.isOwner
                  ? 'Owner'
                  : member.isAdmin
                  ? 'Admin'
                  : null;
                const canManage =
                  !member.isOwner &&
                  !isMe &&
                  (isOwner || (isAdmin && !member.isAdmin));
                return (
                  <View
                    key={member.id}
                    style={[
                      styles.memberRow,
                      {
                        borderBottomColor: colors.divider,
                      },
                    ]}
                  >
                    <Avatar
                      name={member.username}
                      colorSeed={member.id}
                      size={44}
                      showOnline
                      isOnline={Boolean(liveOnline)}
                      borderColor={colors.surface}
                    />
                    <View style={styles.rowInfo}>
                      <View style={styles.memberNameRow}>
                        <Text
                          style={[
                            styles.rowName,
                            {
                              color: colors.text,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {member.username}
                          {isMe ? ' (You)' : ''}
                        </Text>
                        {roleLabel ? (
                          <View
                            style={[
                              styles.roleBadge,
                              {
                                backgroundColor: colors.primarySoft,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.roleText,
                                {
                                  color: colors.primary,
                                },
                              ]}
                            >
                              {roleLabel}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {member.bio ? (
                        <Text
                          style={[
                            styles.rowSub,
                            {
                              color: colors.textSecondary,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {member.bio}
                        </Text>
                      ) : null}
                    </View>

                    {canManage ? (
                      <View style={styles.memberActions}>
                        {isOwner ? (
                          <TouchableOpacity
                            onPress={() => handleToggleRole(member)}
                            style={[
                              styles.memberChipBtn,
                              {
                                backgroundColor: colors.primarySoft,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.memberChipText,
                                {
                                  color: colors.primary,
                                },
                              ]}
                            >
                              {member.isAdmin ? 'Demote' : 'Admin'}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity
                          onPress={() => handleRemoveMember(member)}
                          style={[
                            styles.memberChipBtn,
                            {
                              backgroundColor: colors.dangerSoft,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.memberChipText,
                              {
                                color: colors.danger,
                              },
                            ]}
                          >
                            Remove
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>

          {/* Danger Actions */}
          {!general ? (
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <TouchableOpacity
                onPress={handleLeaveGroup}
                style={[
                  styles.dangerRow,
                  isOwner && {
                    borderBottomColor: colors.divider,
                  },
                  isOwner && styles.dangerRowBorder,
                ]}
              >
                <Text
                  style={[
                    styles.dangerRowText,
                    {
                      color: colors.danger,
                    },
                  ]}
                >
                  ↪ Exit group
                </Text>
              </TouchableOpacity>

              {isOwner ? (
                <TouchableOpacity
                  onPress={handleDeleteGroup}
                  style={styles.dangerRow}
                >
                  <Text
                    style={[
                      styles.dangerRowText,
                      {
                        color: colors.danger,
                      },
                    ]}
                  >
                    🗑 Delete group
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backIcon: {
    fontSize: 22,
    fontWeight: '700',
  },
  topBarTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  spacer: {
    width: 38,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 28,
  },
  heroSection: {
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 20,
    gap: 6,
  },
  groupTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 8,
    textAlign: 'center',
  },
  groupMeta: {
    fontSize: 14,
  },
  groupDesc: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 20,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    width: '100%',
    justifyContent: 'center',
  },
  quickBtn: {
    flex: 1,
    maxWidth: 108,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 4,
  },
  quickIcon: {
    fontSize: 19,
    fontWeight: '700',
  },
  quickLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  sectionCard: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 8,
  },
  addHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  adminTogglePill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  adminToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14.5,
  },
  searchPill: {
    borderRadius: 22,
    paddingHorizontal: 15,
    paddingVertical: 10,
    fontSize: 14.5,
    marginBottom: 6,
  },
  textarea: {
    minHeight: 68,
    textAlignVertical: 'top',
  },
  primaryBtn: {
    marginTop: 12,
    marginBottom: 6,
    borderRadius: 22,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  noBorder: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  switchInfo: {
    flex: 1,
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  switchHint: {
    fontSize: 12.5,
    marginTop: 2,
  },
  loaderSmall: {
    marginVertical: 10,
  },
  emptySmall: {
    fontSize: 13.5,
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowName: {
    fontSize: 15.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  rowSub: {
    fontSize: 13,
  },
  addBtn: {
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingVertical: 7,
    minWidth: 60,
    alignItems: 'center',
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  reqBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  reqSmallBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reqRejectText: {
    fontWeight: '700',
    fontSize: 14,
  },
  reqApproveText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  roleBadge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  roleText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  memberActions: {
    flexDirection: 'row',
    gap: 6,
  },
  memberChipBtn: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  memberChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  dangerRow: {
    paddingVertical: 13,
  },
  dangerRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dangerRowText: {
    fontSize: 15.5,
    fontWeight: '600',
  },
});
