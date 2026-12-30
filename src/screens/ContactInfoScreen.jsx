import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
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
import { formatLastSeen } from '../utils/format';
import { normalizeRoom, unwrapList } from '../utils/normalize';
export function ContactInfoScreen({ navigation, route }) {
  const { roomId, initialUser } = route.params;
  const { user } = useAuth();
  const { colors } = useTheme();
  const { presenceMap, subscribe } = useSocket();
  const [room, setRoom] = useState(null);
  const [contact, setContact] = useState(initialUser ?? null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const loadContact = useCallback(async () => {
    try {
      const data = await apiClient.get('/rooms');
      const list = unwrapList(data, ['rooms', 'data']).map(r =>
        normalizeRoom(r, user?.id),
      );
      const found = list.find(r => r.id === roomId) ?? null;
      if (found) {
        setRoom(found);
        if (found.otherUser) {
          setContact(found.otherUser);
        }
      }
    } catch {
      // Keep initial contact snapshot if request fails.
    } finally {
      setLoading(false);
    }
  }, [roomId, user?.id]);
  useEffect(() => {
    loadContact();
  }, [loadContact]);
  useEffect(() => {
    const unsub = subscribe('userBlockUpdated', () => {
      loadContact();
    });
    return unsub;
  }, [loadContact, subscribe]);
  const targetId = contact?.id || route.params.userId || '';
  const livePresence = targetId ? presenceMap[targetId] : undefined;
  const isOnline = livePresence
    ? livePresence.isOnline
    : Boolean(contact?.isOnline);
  const lastSeen = livePresence ? livePresence.lastSeen : contact?.lastSeen;
  const isBlockedByMe = Boolean(room?.isBlockedByMe || contact?.isBlockedByMe);
  const hasBlockedMe = Boolean(room?.hasBlockedMe || contact?.hasBlockedMe);
  const handleToggleBlock = async () => {
    if (!targetId) {
      return;
    }
    const actionLabel = isBlockedByMe ? 'Unblock' : 'Block';
    Alert.alert(
      `${actionLabel} ${contact?.username || 'user'}?`,
      isBlockedByMe
        ? 'You will be able to exchange messages again.'
        : 'They will not be able to send you messages.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: actionLabel,
          style: isBlockedByMe ? 'default' : 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              if (isBlockedByMe) {
                await apiClient.delete(`/users/${targetId}/block`);
              } else {
                await apiClient.post(`/users/${targetId}/block`, {});
              }
              await loadContact();
            } catch (err) {
              Alert.alert(
                `${actionLabel} failed`,
                err?.message || `Could not ${actionLabel.toLowerCase()} user.`,
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };
  const handleClearChat = scope => {
    Alert.alert(
      scope === 'everyone' ? 'Clear for everyone?' : 'Clear chat for me?',
      scope === 'everyone'
        ? 'This removes all messages in this direct chat for both users.'
        : 'This clears your local copy of the chat history.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await apiClient.delete(
                `/rooms/${roomId}/messages?scope=${scope}`,
              );
              Alert.alert('Cleared', 'Chat messages have been cleared.');
            } catch (err) {
              Alert.alert(
                'Clear failed',
                err?.message || 'Could not clear chat.',
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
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
          Contact info
        </Text>
        <View style={styles.spacer} />
      </View>

      {loading && !contact ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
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
              name={contact?.username || 'User'}
              colorSeed={targetId}
              size={88}
              showOnline={!isBlockedByMe && !hasBlockedMe}
              isOnline={isOnline}
              borderColor={colors.surface}
            />
            <Text
              style={[
                styles.name,
                {
                  color: colors.text,
                },
              ]}
            >
              {contact?.username || 'User'}
            </Text>
            <Text
              style={[
                styles.status,
                {
                  color:
                    !isBlockedByMe && !hasBlockedMe && isOnline
                      ? colors.primary
                      : colors.textSecondary,
                },
              ]}
            >
              {isBlockedByMe
                ? 'blocked by you'
                : hasBlockedMe
                ? 'unavailable'
                : formatLastSeen(isOnline, lastSeen)}
            </Text>

            {contact?.isPrivateAccount ? (
              <View
                style={[
                  styles.privatePill,
                  {
                    backgroundColor: colors.primarySoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.privateText,
                    {
                      color: colors.primary,
                    },
                  ]}
                >
                  🔒 Private account
                </Text>
              </View>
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
                onPress={() => navigation.goBack()}
              >
                <Text
                  style={[
                    styles.quickIcon,
                    {
                      color: colors.primary,
                    },
                  ]}
                >
                  💬
                </Text>
                <Text
                  style={[
                    styles.quickLabel,
                    {
                      color: colors.text,
                    },
                  ]}
                >
                  Message
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={busy}
                style={[
                  styles.quickBtn,
                  {
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => handleClearChat('me')}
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

              <TouchableOpacity
                disabled={busy || !targetId}
                style={[
                  styles.quickBtn,
                  {
                    borderColor: colors.border,
                  },
                ]}
                onPress={handleToggleBlock}
              >
                <Text
                  style={[
                    styles.quickIcon,
                    {
                      color: isBlockedByMe ? colors.primary : colors.danger,
                    },
                  ]}
                >
                  {isBlockedByMe ? '✓' : '⊘'}
                </Text>
                <Text
                  style={[
                    styles.quickLabel,
                    {
                      color: isBlockedByMe ? colors.primary : colors.danger,
                    },
                  ]}
                >
                  {isBlockedByMe ? 'Unblock' : 'Block'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* About Section */}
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
                styles.sectionLabel,
                {
                  color: colors.primary,
                },
              ]}
            >
              About
            </Text>
            <Text
              style={[
                styles.bioText,
                {
                  color: colors.text,
                },
              ]}
            >
              {contact?.bio || 'Hey there! I am using BoomChat.'}
            </Text>
          </View>

          {/* Danger / Chat Controls Section */}
          <View
            style={[
              styles.sectionCard,
              {
                backgroundColor: colors.surface,
              },
            ]}
          >
            <TouchableOpacity
              disabled={busy}
              onPress={() => handleClearChat('me')}
              style={[
                styles.actionRow,
                {
                  borderBottomColor: colors.divider,
                },
              ]}
            >
              <Text
                style={[
                  styles.actionRowText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                🧹 Clear chat for me
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={busy}
              onPress={() => handleClearChat('everyone')}
              style={[
                styles.actionRow,
                {
                  borderBottomColor: colors.divider,
                },
              ]}
            >
              <Text
                style={[
                  styles.actionRowText,
                  {
                    color: colors.danger,
                  },
                ]}
              >
                🗑 Clear chat for everyone
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={busy || !targetId}
              onPress={handleToggleBlock}
              style={[styles.actionRow, styles.noBorder]}
            >
              {busy ? (
                <ActivityIndicator
                  size="small"
                  color={isBlockedByMe ? colors.primary : colors.danger}
                />
              ) : (
                <Text
                  style={[
                    styles.actionRowText,
                    {
                      color: isBlockedByMe ? colors.primary : colors.danger,
                    },
                  ]}
                >
                  {isBlockedByMe
                    ? `✓   Unblock ${contact?.username || 'contact'}`
                    : `⊘   Block ${contact?.username || 'contact'}`}
                </Text>
              )}
            </TouchableOpacity>
          </View>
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
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    paddingBottom: 28,
  },
  heroSection: {
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 18,
    paddingHorizontal: 20,
    gap: 6,
  },
  name: {
    fontSize: 23,
    fontWeight: '800',
    marginTop: 8,
  },
  status: {
    fontSize: 14,
    fontWeight: '500',
  },
  privatePill: {
    marginTop: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  privateText: {
    fontSize: 12,
    fontWeight: '700',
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
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  bioText: {
    fontSize: 15.5,
    lineHeight: 21,
  },
  actionRow: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  noBorder: {
    borderBottomWidth: 0,
  },
  actionRowText: {
    fontSize: 15.5,
    fontWeight: '600',
  },
});
