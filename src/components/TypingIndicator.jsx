import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
export function TypingIndicator({ users }) {
  const { colors } = useTheme();
  if (!users || users.length === 0) {
    return null;
  }
  let label = '';
  if (users.length === 1) {
    label = `${users[0].username} is typing...`;
  } else if (users.length === 2) {
    label = `${users[0].username} and ${users[1].username} are typing...`;
  } else {
    label = `${users[0].username} and ${users.length - 1} others are typing...`;
  }
  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.chatBackground,
        },
      ]}
    >
      <View
        style={[
          styles.pill,
          {
            backgroundColor: colors.bubbleOther,
          },
        ]}
      >
        <View style={styles.dots}>
          <View
            style={[
              styles.dot,
              {
                backgroundColor: colors.primary,
              },
            ]}
          />
          <View
            style={[
              styles.dot,
              styles.dotMid,
              {
                backgroundColor: colors.primary,
              },
            ]}
          />
          <View
            style={[
              styles.dot,
              styles.dotLow,
              {
                backgroundColor: colors.primary,
              },
            ]}
          />
        </View>
        <Text
          style={[
            styles.text,
            {
              color: colors.primary,
            },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: 4,
    alignItems: 'flex-start',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderTopLeftRadius: 2,
    paddingHorizontal: 11,
    paddingVertical: 5,
    gap: 7,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.08,
    shadowRadius: 1,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  dotMid: {
    opacity: 0.65,
  },
  dotLow: {
    opacity: 0.35,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
