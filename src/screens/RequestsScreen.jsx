import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient } from '../api/apiClient';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import { formatRoomTime, getRoomDisplayName } from '../utils/format';
import {
  normalizeDmRequest,
  normalizeRoom,
  unwrapList,
} from '../utils/normalize';
export function RequestsScreen({ navigation }) {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { subscribe, refreshNotifications } = useSocket();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actingUserId, setActingUserId] = useState(null);
  const loadRequests = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    }
    try {
      const data = await apiClient.get('/users/dm-requests');
      const list = unwrapList(data, ['requests', 'data'])
        .map(normalizeDmRequest)
        .filter(item => Boolean(item.fromUser.id));
      setRequests(list);
    } catch (err) {
      if (!isRefresh) {
        Alert.alert(
          'Could not load requests',
          err?.message || 'Unable to fetch DM requests.',
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    loadRequests(false);
  }, [loadRequests]);
  useEffect(() => {
    const handler = () => {
      loadRequests(false);
    };
    const u1 = subscribe('dmRequestReceived', handler);
    const u2 = subscribe('dmRequestResolved', handler);
    return () => {
      u1();
      u2();
    };
  }, [loadRequests, subscribe]);
  const handleAction = async (request, action) => {
    const fromUserId = request.fromUser.id;
    setActingUserId(fromUserId);
    try {
      const data = await apiClient.post(`/users/dm-requests/${fromUserId}`, {
        action,
      });
      setRequests(prev => prev.filter(item => item.fromUser.id !== fromUserId));
      refreshNotifications();
      if (action === 'approve' && data?.room) {
        const room = normalizeRoom(data.room, user?.id);
        navigation.navigate('Chat', {
          roomId: room.id,
          roomName: getRoomDisplayName(room),
          initialRoom: room,
        });
      }
    } catch (err) {
      Alert.alert(
        'Action failed',
        err?.message || `Could not ${action} this request.`,
      );
    } finally {
      setActingUserId(null);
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
          Message Requests
        </Text>
        <View style={styles.spacer} />
      </View>

      {loading && requests.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={item => item.id || item.fromUser.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadRequests(true)}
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
                No pending requests
              </Text>
              <Text
                style={[
                  styles.emptySubtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                When someone messages your private account, their request will
                appear here.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const busy = actingUserId === item.fromUser.id;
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
                <View style={styles.topRow}>
                  <Avatar
                    name={item.fromUser.username}
                    colorSeed={item.fromUser.id}
                    size={46}
                    showOnline
                    isOnline={Boolean(item.fromUser.isOnline)}
                  />
                  <View style={styles.info}>
                    <Text
                      style={[
                        styles.username,
                        {
                          color: colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.fromUser.username}
                    </Text>
                    <Text
                      style={[
                        styles.bio,
                        {
                          color: colors.textSecondary,
                        },
                      ]}
                      numberOfLines={2}
                    >
                      {item.fromUser.bio || 'Wants to start a direct chat'}
                    </Text>
                    {item.createdAt ? (
                      <Text
                        style={[
                          styles.time,
                          {
                            color: colors.textMuted,
                          },
                        ]}
                      >
                        {formatRoomTime(item.createdAt)}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => handleAction(item, 'reject')}
                    style={[
                      styles.btn,
                      {
                        backgroundColor: colors.dangerSoft,
                        borderColor: colors.danger,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.btnText,
                        {
                          color: colors.danger,
                        },
                      ]}
                    >
                      Reject
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => handleAction(item, 'approve')}
                    style={[
                      styles.btn,
                      {
                        backgroundColor: colors.primary,
                        borderColor: colors.primary,
                      },
                    ]}
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text
                        style={[
                          styles.btnText,
                          {
                            color: '#FFFFFF',
                          },
                        ]}
                      >
                        Approve
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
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
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: 14,
    gap: 12,
  },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  username: {
    fontSize: 16,
    fontWeight: '700',
  },
  bio: {
    fontSize: 13,
  },
  time: {
    fontSize: 11,
    marginTop: 2,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 64,
    paddingHorizontal: 28,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});
