import { Alert, Platform } from 'react-native';
import notifee from '@notifee/react-native';
import { apiClient } from '../api/apiClient';
import {
  showIncomingCallNotification,
  showMessageNotification,
  showRequestNotification,
} from './notifications';

/**
 * Minimal adapter interface for Firebase Cloud Messaging (@react-native-firebase/messaging).
 * Using an adapter keeps Metro bundling 100% clean before google-services.json is added.
 */
export interface MessagingAdapter {
  registerDeviceForRemoteMessages?: () => Promise<void>;
  getToken: () => Promise<string>;
  onTokenRefresh: (listener: (token: string) => void) => () => void;
  setBackgroundMessageHandler: (
    handler: (remoteMessage: {
      data?: Record<string, any>;
      notification?: { title?: string; body?: string };
    }) => Promise<void>,
  ) => void;
}

let messagingAdapter: MessagingAdapter | null = null;

export function setMessagingAdapter(adapter: MessagingAdapter | null): void {
  messagingAdapter = adapter;
}

export function isFcmAvailable(): boolean {
  return Boolean(messagingAdapter);
}

/**
 * Converts any high-priority FCM data payload into a WhatsApp-style Notifee
 * notification — works even when BoomChat was closed / swiped from Recents
 * or the phone screen is locked.
 *
 * Expected backend FCM data payload shapes:
 * - Message: { kind: "message", messageId, roomId, roomName, title, body }
 * - Request: { kind: "request", roomId?, roomName?, title, body }
 * - Call:    { kind: "call", callId, roomId, callerName, callType: "audio"|"video" }
 */
export async function handleRemotePushPayload(
  data?: Record<string, any> | null,
): Promise<void> {
  if (!data || typeof data !== 'object') {
    return;
  }
  const kind = String(data.kind ?? 'message');
  if (kind === 'call') {
    const callId = String(data.callId ?? '');
    const roomId = String(data.roomId ?? '');
    if (!callId && !roomId) {
      return;
    }
    await showIncomingCallNotification({
      callId: callId || roomId,
      roomId: roomId || callId,
      callerName: String(
        data.callerName ?? data.senderUsername ?? data.title ?? 'Incoming Call',
      ),
      callType: data.callType === 'video' ? 'video' : 'audio',
    });
    return;
  }

  if (kind === 'request') {
    await showRequestNotification({
      title: String(data.title ?? 'New request'),
      body: String(data.body ?? 'Open BoomChat to review'),
      roomId: data.roomId ? String(data.roomId) : undefined,
      roomName: data.roomName ? String(data.roomName) : undefined,
    });
    return;
  }

  await showMessageNotification({
    messageId: data.messageId ? String(data.messageId) : undefined,
    roomId: data.roomId ? String(data.roomId) : undefined,
    roomName: data.roomName ? String(data.roomName) : undefined,
    title: String(data.title ?? data.senderUsername ?? 'BoomChat'),
    body: String(data.body ?? data.text ?? 'New message'),
  });
}

export async function registerDevicePushToken(
  authToken?: string | null,
): Promise<string | null> {
  if (!messagingAdapter || Platform.OS !== 'android') {
    return null;
  }
  try {
    await messagingAdapter.registerDeviceForRemoteMessages?.();
    const fcmToken = await messagingAdapter.getToken();
    if (fcmToken) {
      await apiClient
        .post(
          '/users/fcm-token',
          { token: fcmToken, platform: 'android' },
          authToken ? { token: authToken } : undefined,
        )
        .catch(() => {});
      return fcmToken;
    }
  } catch {
    // Ignore when Firebase isn't configured yet.
  }
  return null;
}

export async function unregisterDevicePushToken(
  authToken?: string | null,
): Promise<void> {
  if (!messagingAdapter || Platform.OS !== 'android') {
    return;
  }
  try {
    const fcmToken = await messagingAdapter.getToken();
    if (fcmToken) {
      await apiClient
        .delete(
          `/users/fcm-token?token=${encodeURIComponent(fcmToken)}`,
          authToken ? { token: authToken } : undefined,
        )
        .catch(() => {});
    }
  } catch {
    // Ignore.
  }
}

export function registerBackgroundPushHandler(): void {
  if (!messagingAdapter) {
    return;
  }
  try {
    messagingAdapter.setBackgroundMessageHandler(async remoteMessage => {
      const data = remoteMessage?.data ?? {};
      await handleRemotePushPayload({
        ...data,
        title: data.title ?? remoteMessage?.notification?.title,
        body: data.body ?? remoteMessage?.notification?.body,
      });
    });
  } catch {
    // Safe no-op if Firebase isn't initialized.
  }
}

export function subscribeForegroundPushTokenRefresh(): () => void {
  if (!messagingAdapter) {
    return () => {};
  }
  try {
    const unsubToken = messagingAdapter.onTokenRefresh(nextToken => {
      if (nextToken) {
        apiClient
          .post('/users/fcm-token', { token: nextToken, platform: 'android' })
          .catch(() => {});
      }
    });
    return () => {
      try {
        unsubToken();
      } catch {
        // Ignore.
      }
    };
  } catch {
    return () => {};
  }
}

export async function promptDisableBatteryOptimization(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    const enabled = await notifee.isBatteryOptimizationEnabled();
    const powerManager = await notifee.getPowerManagerInfo();

    if (enabled) {
      Alert.alert(
        'Allow Unrestricted Background',
        'To receive BoomChat messages and calls reliably when your screen is off, set Battery usage to "Unrestricted" on the next screen.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open Settings',
            onPress: () => {
              notifee.openBatteryOptimizationSettings().catch(() => {});
            },
          },
        ],
      );
      return;
    }

    if (powerManager?.activity) {
      Alert.alert(
        'Auto-Start & Background Limit',
        'Enable Auto-Start / No restrictions for BoomChat so your phone does not stop notifications in the background.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open Settings',
            onPress: () => {
              notifee.openPowerManagerSettings().catch(() => {});
            },
          },
        ],
      );
      return;
    }

    Alert.alert(
      'Background Battery OK',
      'Battery optimization is already disabled for BoomChat. For notifications even after swiping the app out of Recents, connect Firebase Cloud Messaging (FCM).',
    );
  } catch {
    Alert.alert(
      'Unavailable',
      'Open Android Settings → Apps → BoomChat → Battery → Unrestricted.',
    );
  }
}
