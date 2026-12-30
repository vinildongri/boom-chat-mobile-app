import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { getAvatarColor, getInitials } from '../utils/format';

interface AvatarProps {
  name?: string;
  size?: number;
  showOnline?: boolean;
  isOnline?: boolean;
  colorSeed?: string;
  isGroup?: boolean;
  borderColor?: string;
}

export function Avatar({
  name,
  size = 44,
  showOnline = false,
  isOnline = false,
  colorSeed,
  isGroup = false,
  borderColor,
}: AvatarProps) {
  const { colors } = useTheme();
  const backgroundColor = isGroup
    ? '#00A884'
    : getAvatarColor(colorSeed || name);
  const fontSize = Math.max(12, Math.round(size * 0.36));
  const dotSize = Math.max(11, Math.round(size * 0.27));
  const ringColor = borderColor ?? colors.background;

  return (
    <View style={[styles.wrapper, { width: size, height: size }]}>
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor,
          },
        ]}>
        <Text style={[styles.initials, { fontSize }]}>
          {isGroup
            ? (name || '#').trim().slice(0, 2).toUpperCase()
            : getInitials(name)}
        </Text>
      </View>
      {showOnline && isOnline ? (
        <View
          style={[
            styles.onlineDot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: colors.accent,
              borderColor: ringColor,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  circle: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  initials: {
    color: '#FFFFFF',
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  onlineDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    borderWidth: 2,
  },
});
