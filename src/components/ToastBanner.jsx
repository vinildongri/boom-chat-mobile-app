import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import { BellIcon, CloseIcon, MailIcon } from './Icons';
export function ToastBanner({ onPressToast }) {
  const { toast, dismissToast } = useSocket();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  if (!toast) {
    return null;
  }
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.overlay,
        {
          top: Math.max(insets.top, 8) + 4,
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => {
          const current = toast;
          dismissToast();
          onPressToast(current.roomId, current.roomName, current.kind);
        }}
        style={[
          styles.banner,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: colors.primarySoft,
            },
          ]}
        >
          {toast.kind === 'request' ? (
            <BellIcon size={18} color={colors.primary} />
          ) : (
            <MailIcon size={18} color={colors.primary} />
          )}
        </View>
        <View style={styles.textBox}>
          <Text
            style={[
              styles.title,
              {
                color: colors.text,
              },
            ]}
            numberOfLines={1}
          >
            {toast.title}
          </Text>
          <Text
            style={[
              styles.body,
              {
                color: colors.textSecondary,
              },
            ]}
            numberOfLines={1}
          >
            {toast.body}
          </Text>
        </View>
        <TouchableOpacity
          onPress={dismissToast}
          hitSlop={{
            top: 10,
            bottom: 10,
            left: 10,
            right: 10,
          }}
          style={styles.closeBtn}
        >
          <CloseIcon size={16} color={colors.textSecondary} />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
}
const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 999,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.24,
    shadowRadius: 8,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBox: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  body: {
    fontSize: 12.5,
    marginTop: 1,
  },
  closeBtn: {
    padding: 4,
  },
});
