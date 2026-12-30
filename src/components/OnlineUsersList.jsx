import React from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { Avatar } from './Avatar';
export function OnlineUsersList({
  visible,
  users,
  roomName,
  currentUserId,
  onClose,
}) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable
        style={[
          styles.overlay,
          {
            backgroundColor: colors.overlay,
          },
        ]}
        onPress={onClose}
      >
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
            },
          ]}
          onPress={() => {}}
        >
          <View
            style={[
              styles.handle,
              {
                backgroundColor: colors.textMuted,
              },
            ]}
          />
          <View style={styles.header}>
            <View>
              <Text
                style={[
                  styles.title,
                  {
                    color: colors.text,
                  },
                ]}
              >
                Active in {roomName || 'Room'}
              </Text>
              <Text
                style={[
                  styles.subtitle,
                  {
                    color: colors.textSecondary,
                  },
                ]}
              >
                {users.length} online{' '}
                {users.length === 1 ? 'member' : 'members'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                },
              ]}
              accessibilityLabel="Close online users"
            >
              <Text
                style={[
                  styles.closeText,
                  {
                    color: colors.text,
                  },
                ]}
              >
                ✕
              </Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={users}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text
                  style={[
                    styles.emptyText,
                    {
                      color: colors.textSecondary,
                    },
                  ]}
                >
                  No active members in this room right now.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isMe = currentUserId && item.id === currentUserId;
              return (
                <View style={styles.row}>
                  <Avatar
                    name={item.username}
                    colorSeed={item.id}
                    size={44}
                    showOnline
                    isOnline
                    borderColor={colors.surface}
                  />
                  <View
                    style={[
                      styles.rowInfo,
                      {
                        borderBottomColor: colors.divider,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.username,
                        {
                          color: colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.username}
                      {isMe ? ' (You)' : ''}
                    </Text>
                    <Text
                      style={[
                        styles.statusText,
                        {
                          color: colors.primary,
                        },
                      ]}
                    >
                      online
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '65%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 24,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    marginBottom: 8,
    opacity: 0.4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 15,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rowInfo: {
    flex: 1,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  username: {
    fontSize: 16,
    fontWeight: '600',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  empty: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
  },
});
