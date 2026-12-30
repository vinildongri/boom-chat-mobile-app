import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient, apiRequest } from '../api/apiClient';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { normalizeRoom, unwrapList } from '../utils/normalize';
export function DiscoverGroupsScreen({ navigation }) {
  const { user } = useAuth();
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actingRoomId, setActingRoomId] = useState(null);
  const loadGroups = useCallback(
    async (query, isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      }
      try {
        const suffix = query.trim()
          ? `?search=${encodeURIComponent(query.trim())}`
          : '';
        const data = await apiClient.get(`/rooms/discover${suffix}`);
        const list = unwrapList(data, ['rooms', 'groups', 'data'])
          .map(item => normalizeRoom(item, user?.id))
          .filter(r => r.id && !r.isDirect);
        setGroups(list);
      } catch (err) {
        if (!isRefresh) {
          Alert.alert(
            'Could not load groups',
            err?.message || 'Unable to fetch discoverable groups.',
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id],
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      loadGroups(search, false);
    }, 250);
    return () => clearTimeout(timer);
  }, [loadGroups, search]);
  const handleJoin = async room => {
    if (room.isMember) {
      navigation.navigate('Chat', {
        roomId: room.id,
        roomName: room.name,
        initialRoom: room,
      });
      return;
    }
    if (room.hasPendingRequest) {
      return;
    }
    setActingRoomId(room.id);
    try {
      const res = await apiRequest(`/rooms/${room.id}/join`, {
        method: 'POST',
        body: {},
      });
      if (res.status === 202 || res.data?.status === 'pending') {
        setGroups(prev =>
          prev.map(g =>
            g.id === room.id
              ? {
                  ...g,
                  hasPendingRequest: true,
                }
              : g,
          ),
        );
        Alert.alert(
          'Request sent',
          res.data?.message || `Join request sent to ${room.name}.`,
        );
      } else {
        const joinedRoom = res.data?.room
          ? normalizeRoom(res.data.room, user?.id)
          : {
              ...room,
              isMember: true,
            };
        setGroups(prev =>
          prev.map(g =>
            g.id === room.id
              ? {
                  ...g,
                  isMember: true,
                }
              : g,
          ),
        );
        navigation.navigate('Chat', {
          roomId: joinedRoom.id,
          roomName: joinedRoom.name,
          initialRoom: joinedRoom,
        });
      }
    } catch (err) {
      Alert.alert('Join failed', err?.message || 'Could not join group.');
    } finally {
      setActingRoomId(null);
    }
  };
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
          styles.header,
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
            styles.title,
            {
              color: colors.text,
            },
          ]}
        >
          Discover Groups
        </Text>
        <View style={styles.spacer} />
      </View>

      <View
        style={[
          styles.searchBar,
          {
            backgroundColor: colors.background,
          },
        ]}
      >
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search public or private groups..."
          placeholderTextColor={colors.textSecondary}
          autoCapitalize="none"
          style={[
            styles.searchInput,
            {
              backgroundColor: colors.inputBg,
              color: colors.text,
            },
          ]}
        />
      </View>

      {loading && groups.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={groups}
          keyExtractor={item => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadGroups(search, true)}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          contentContainerStyle={styles.listContent}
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
                No groups found
              </Text>
              <Text
                style={[
                  styles.emptySubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                Try a different keyword or create a new group from Chats.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const busy = actingRoomId === item.id;
            const buttonLabel = item.isMember
              ? 'Open'
              : item.hasPendingRequest
              ? 'Pending'
              : item.isPrivate
              ? 'Request'
              : 'Join';
            const btnBg = item.isMember
              ? colors.primarySoft
              : item.hasPendingRequest
              ? colors.warningSoft
              : item.isPrivate
              ? colors.primary
              : colors.accent;
            const btnColor = item.isMember
              ? colors.primary
              : item.hasPendingRequest
              ? colors.warning
              : '#FFFFFF';
            return (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Avatar
                  name={item.name}
                  colorSeed={item.id}
                  size={48}
                  isGroup
                />
                <View style={styles.info}>
                  <View style={styles.nameRow}>
                    <Text
                      style={[
                        styles.groupName,
                        {
                          color: colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    <View
                      style={[
                        styles.privacyBadge,
                        {
                          backgroundColor: item.isPrivate
                            ? colors.warningSoft
                            : colors.accentSoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.privacyText,
                          {
                            color: item.isPrivate
                              ? colors.warning
                              : colors.accent,
                          },
                        ]}
                      >
                        {item.isPrivate ? 'Private' : 'Public'}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.desc,
                      {
                        color: colors.textSecondary,
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {item.description || 'Community group room'}
                  </Text>
                  <Text
                    style={[
                      styles.meta,
                      {
                        color: colors.textMuted,
                      },
                    ]}
                  >
                    {item.memberCount ?? 0} members
                    {item.adminsOnlyChat ? ' • Admins only chat' : ''}
                  </Text>
                </View>

                <TouchableOpacity
                  disabled={busy || item.hasPendingRequest}
                  onPress={() => handleJoin(item)}
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: btnBg,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={btnColor} />
                  ) : (
                    <Text
                      style={[
                        styles.actionText,
                        {
                          color: btnColor,
                        },
                      ]}
                    >
                      {buttonLabel}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            );
          }}
        />
      )}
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
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    padding: 4,
    width: 36,
  },
  backIcon: {
    fontSize: 22,
    fontWeight: '700',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  spacer: {
    width: 36,
  },
  searchBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 14,
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 12,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  groupName: {
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  privacyBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  privacyText: {
    fontSize: 10,
    fontWeight: '800',
  },
  desc: {
    fontSize: 13,
    lineHeight: 17,
  },
  meta: {
    fontSize: 11,
    fontWeight: '500',
  },
  actionBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minWidth: 78,
    alignItems: 'center',
  },
  actionText: {
    fontSize: 13,
    fontWeight: '800',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
  },
});
