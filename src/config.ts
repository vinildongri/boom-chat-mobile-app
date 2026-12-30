/**
 * Centralized backend URLs for BoomChat.
 *
 * - Android Emulator (default):
 *   Use `10.0.2.2`, which maps to your host machine's `localhost`.
 *
 * - Physical Android phone over USB / same Wi-Fi:
 *   Replace `10.0.2.2` with your computer's LAN IPv4 address:
 *   API_BASE_URL = 'http://<PC_LAN_IP>:5000/api/v1'
 *   SOCKET_URL   = 'http://<PC_LAN_IP>:5000'
 *
 * - Production APK (e.g. Render / Railway / VPS):
 *   API_BASE_URL = 'https://<your-render-url>/api/v1'
 *   SOCKET_URL   = 'https://<your-render-url>'
 *
 * IMPORTANT: Do NOT append `/api/v1` to SOCKET_URL.
 */

export const API_BASE_URL = 'https://boom-chat-zmhn.onrender.com/api/v1';
export const SOCKET_URL = 'https://boom-chat-zmhn.onrender.com';

export const STORAGE_KEYS = {
  ACCESS_TOKEN: '@boomchat/accessToken',
  USER: '@boomchat/user',
  THEME: '@boomchat/theme',
  SOUND_ENABLED: '@boomchat/soundEnabled',
  ROOMS_CACHE: '@boomchat/roomsCache',
  MESSAGES_CACHE: '@boomchat/messagesCache',
} as const;

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export const REQUEST_TIMEOUT_MS = 20000;
