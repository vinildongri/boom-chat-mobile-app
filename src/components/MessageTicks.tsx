import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { MessageStatus } from '../types';
import { CheckIcon, DoubleCheckIcon } from './Icons';

interface MessageTicksProps {
  status?: MessageStatus;
  size?: number;
  overlay?: boolean;
}

export function MessageTicks({
  status = 'sent',
  size = 15,
  overlay = false,
}: MessageTicksProps) {
  const { colors } = useTheme();
  const neutralColor = overlay ? 'rgba(255,255,255,0.88)' : colors.sentTick;
  const readColor = colors.readTick;

  if (status === 'read') {
    return (
      <View style={styles.container}>
        <DoubleCheckIcon size={size} color={readColor} />
      </View>
    );
  }

  if (status === 'delivered') {
    return (
      <View style={styles.container}>
        <DoubleCheckIcon size={size} color={neutralColor} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CheckIcon size={size - 1} color={neutralColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 2,
  },
});
