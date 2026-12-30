import { PermissionsAndroid, Platform } from 'react-native';
import notifee, {
  AndroidCategory,
  AndroidImportance,
  AndroidVisibility,
  EventType,
} from '@notifee/react-native';
import { isSoundEnabled } from './sounds';

export const CHANNELS = {
  MESSAGES: 'boomchat_messages',
  REQUESTS: 'boomchat_requests',
  CALLS: 'boomchat_calls',
} as const;

const CALL_NOTIFICATION_PREFIX = 'boomchat_call_';

export interface NotificationActionPayload {
  kind: 'message' | 'request' | 'call';
  roomId?: string;
  roomName?: string;
  callId?: string;
  action?: 'accept' | 'decline' | 'open';
}

let initialized = false;
let initPromise: Promise<void> | null = null;

export async function initNotifications(): Promise<void> {
  if (initialized) {
    return;
  }
  if (initPromise) {
    return initPromise;
  }
  initPromise = (async () => {
    try {
      if (Platform.OS === 'android') {
        if (Platform.Version >= 33) {
          await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
          ).catch(() => {});
        }
        await notifee.requestPermission().catch(() => {});

        await notifee.createChannel({
          id: CHANNELS.MESSAGES,
          name: 'Messages',
          description: 'Incoming chat messages',
          importance: AndroidImportance.HIGH,
          visibility: AndroidVisibility.PUBLIC,
          sound: 'msg_notify',
          vibration: true,
          vibrationPattern: [300, 120, 120, 120],
          lights: true,
          lightColor: '#00A884',
          badge: true,
        });

        await notifee.createChannel({
          id: CHANNELS.REQUESTS,
          name: 'Requests',
          description: 'Direct message and group join requests',
          importance: AndroidImportance.HIGH,
          visibility: AndroidVisibility.PUBLIC,
          sound: 'req_notify',
          vibration: true,
          vibrationPattern: [300, 120, 160, 120],
          lights: true,
          lightColor: '#00A884',
        });

        await notifee.createChannel({
          id: CHANNELS.CALLS,
          name: 'Incoming Calls',
          description: 'BoomChat audio and video calls',
          importance: AndroidImportance.HIGH,
          visibility: AndroidVisibility.PUBLIC,
          sound: 'ringtone_in',
          vibration: true,
          vibrationPattern: [300, 800, 1000],
          lights: true,
          lightColor: '#00A884',
        });
      }
      initialized = true;
    } catch {
      // Never crash the app if notification channels fail to initialize.
    } finally {
      initPromise = null;
    }
  })();
  return initPromise;
}

export async function showMessageNotification(params: {
  messageId?: string;
  roomId?: string;
  roomName?: string;
  title: string;
  body: string;
  force?: boolean;
}): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    await initNotifications();
    const soundAllowed = params.force || isSoundEnabled();
    await notifee.displayNotification({
      id: params.messageId ? `msg_${params.messageId}` : undefined,
      title: params.title,
      body: params.body,
      data: {
        kind: 'message',
        roomId: params.roomId || '',
        roomName: params.roomName || params.title,
      },
      android: {
        channelId: CHANNELS.MESSAGES,
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        category: AndroidCategory.MESSAGE,
        smallIcon: 'ic_launcher',
        color: '#00A884',
        sound: soundAllowed ? 'msg_notify' : undefined,
        lightUpScreen: true,
        autoCancel: true,
        groupId: params.roomId ? `room_${params.roomId}` : undefined,
        pressAction: {
          id: 'open_chat',
          launchActivity: 'default',
        },
        showTimestamp: true,
      },
    });
  } catch {
    // Safe no-op if native notification display fails.
  }
}

export async function showRequestNotification(params: {
  title: string;
  body: string;
  roomId?: string;
  roomName?: string;
}): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    await initNotifications();
    await notifee.displayNotification({
      title: params.title,
      body: params.body,
      data: {
        kind: 'request',
        roomId: params.roomId || '',
        roomName: params.roomName || '',
      },
      android: {
        channelId: CHANNELS.REQUESTS,
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        category: AndroidCategory.SOCIAL,
        smallIcon: 'ic_launcher',
        color: '#00A884',
        sound: isSoundEnabled() ? 'req_notify' : undefined,
        lightUpScreen: true,
        autoCancel: true,
        pressAction: {
          id: 'open_request',
          launchActivity: 'default',
        },
        showTimestamp: true,
      },
    });
  } catch {
    // Safe no-op.
  }
}

export async function showIncomingCallNotification(params: {
  callId: string;
  roomId: string;
  callerName: string;
  callType: 'audio' | 'video';
}): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    await initNotifications();
    await notifee.displayNotification({
      id: `${CALL_NOTIFICATION_PREFIX}${params.callId}`,
      title: params.callerName,
      body: `Incoming BoomChat ${params.callType} call`,
      data: {
        kind: 'call',
        callId: params.callId,
        roomId: params.roomId,
        roomName: params.callerName,
      },
      android: {
        channelId: CHANNELS.CALLS,
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        category: AndroidCategory.CALL,
        smallIcon: 'ic_launcher',
        color: '#00A884',
        sound: isSoundEnabled() ? 'ringtone_in' : undefined,
        ongoing: true,
        autoCancel: false,
        lightUpScreen: true,
        loopSound: true,
        pressAction: {
          id: 'open_call',
          launchActivity: 'default',
        },
        fullScreenAction: {
          id: 'default',
          launchActivity: 'default',
        },
        actions: [
          {
            title: 'Decline',
            pressAction: { id: 'decline_call' },
          },
          {
            title: 'Accept',
            pressAction: { id: 'accept_call', launchActivity: 'default' },
          },
        ],
      },
    });
  } catch {
    // Safe no-op.
  }
}

export async function cancelCallNotification(callId?: string): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    if (callId) {
      await notifee.cancelNotification(`${CALL_NOTIFICATION_PREFIX}${callId}`);
    } else {
      const displayed = await notifee.getDisplayedNotifications();
      const targets = displayed
        .filter(item => item.id?.startsWith(CALL_NOTIFICATION_PREFIX))
        .map(item => item.id!)
        .filter(Boolean);
      await Promise.all(targets.map(id => notifee.cancelNotification(id)));
    }
  } catch {
    // Ignore cancel errors.
  }
}

export async function cancelRoomNotifications(roomId: string): Promise<void> {
  if (Platform.OS !== 'android' || !roomId) {
    return;
  }
  try {
    const displayed = await notifee.getDisplayedNotifications();
    const targets = displayed
      .filter(item => item.notification?.data?.roomId === roomId)
      .map(item => item.id!)
      .filter(Boolean);
    await Promise.all(targets.map(id => notifee.cancelNotification(id)));
  } catch {
    // Ignore.
  }
}

function parseNotificationPayload(
  data: Record<string, any> | undefined,
  pressActionId?: string,
): NotificationActionPayload | null {
  if (!data) {
    return null;
  }
  const kind =
    data.kind === 'call' || data.kind === 'request' || data.kind === 'message'
      ? data.kind
      : 'message';
  let action: NotificationActionPayload['action'] = 'open';
  if (pressActionId === 'accept_call') {
    action = 'accept';
  } else if (pressActionId === 'decline_call') {
    action = 'decline';
  }
  return {
    kind,
    roomId: data.roomId ? String(data.roomId) : undefined,
    roomName: data.roomName ? String(data.roomName) : undefined,
    callId: data.callId ? String(data.callId) : undefined,
    action,
  };
}

export function subscribeNotificationEvents(
  handler: (payload: NotificationActionPayload) => void,
): () => void {
  notifee
    .getInitialNotification()
    .then(initial => {
      if (initial?.notification?.data) {
        const parsed = parseNotificationPayload(
          initial.notification.data as Record<string, any>,
          initial.pressAction?.id,
        );
        if (parsed) {
          handler(parsed);
        }
      }
    })
    .catch(() => {});

  return notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS || type === EventType.ACTION_PRESS) {
      const parsed = parseNotificationPayload(
        detail.notification?.data as Record<string, any> | undefined,
        detail.pressAction?.id,
      );
      if (parsed) {
        handler(parsed);
      }
    }
  });
}

export function registerBackgroundNotificationHandler(): void {
  notifee.onBackgroundEvent(async ({ type, detail }) => {
    if (type === EventType.ACTION_PRESS && detail.notification?.id) {
      await notifee.cancelNotification(detail.notification.id).catch(() => {});
    }
  });
}
