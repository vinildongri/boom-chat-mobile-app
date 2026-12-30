<p align="center">
  <img src="assets/boomchat_icon.png" alt="BoomChat Icon" width="112" />
</p>

<h1 align="center">BoomChat — Android Mobile App</h1>

<p align="center">
  A modern WhatsApp-inspired real-time messaging and WebRTC audio/video calling mobile app built with <strong>React Native CLI</strong>, <strong>TypeScript</strong>, <strong>Socket.io v4</strong>, and pure <code>StyleSheet.create</code>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React%20Native-0.89.1-61DAFB?logo=react&logoColor=white" alt="React Native 0.89.1" />
  <img src="https://img.shields.io/badge/React-19.3.0-61DAFB?logo=react&logoColor=white" alt="React 19.3.0" />
  <img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Platform-Android-3DDC84?logo=android&logoColor=white" alt="Android" />
  <img src="https://img.shields.io/badge/Socket.io-v4-010101?logo=socketdotio&logoColor=white" alt="Socket.io v4" />
  <img src="https://img.shields.io/badge/WebRTC-155-333333?logo=webrtc&logoColor=white" alt="WebRTC" />
</p>

> For full architecture diagrams, API/Socket contracts, WebRTC signaling flows, caching strategy, Android native patches, and FCM setup, see **[PROJECT_DOCUMENTATION.md](./PROJECT_DOCUMENTATION.md)**.

---

## Features

- **Modern WhatsApp UI (Dark & Light Themes):** Default WhatsApp Dark palette (`#0B141A` / `#202C33` / `#005C4B` / `#00A884`) and warm Light palette (`#FFFFFF` / `#EFEAE2` / `#D9FDD3` / `#00A884`), persisted in `AsyncStorage`.
- **Full Authentication Flow:** Login (email or username), Signup, Email OTP Verification (with `429 retryAfterSeconds` resend countdown), Forgot Password, Reset Password, Update Password, and `401` session auto-logout.
- **Direct Messages, Private Accounts & Groups:**
  - `All` / `Groups` / `Direct` / `Unread` filter chips, live room & verified-user search, unread badges, and pull-to-refresh.
  - Private-account DM request approval/rejection workflow (`RequestsScreen`).
  - Public & private group discovery (`DiscoverGroupsScreen`) with instant join or request-to-join.
  - Group controls (`GroupInfoScreen`): Owner/Admin roles, add member with inline **Admin** toggle, approve/reject join requests, `adminsOnlyChat`, privacy toggle, leave, and delete (default `General` room protected).
  - Contact info (`ContactInfoScreen`): bio, live online/last-seen presence, block/unblock, and clear chat.
- **Rich Real-Time Messaging:**
  - Correct right/left WhatsApp alignment, group sender colors, date separator pills (`Today`, `Yesterday`, date), and centered system/call pills.
  - Live crisp SVG read receipts: single gray tick (`sent`), double gray tick (`delivered`), double sky-blue tick (`read`, `#53BDEB`).
  - Typing indicators, reply quotes, edit message after sending, emoji reactions (quick bar + expandable extra emojis), **Delete for me**, **Delete for everyone** (`⊘ This message was deleted`), and safe clickable URLs.
  - Photo & video attachments (gallery or camera) with fullscreen image preview.
  - **WhatsApp-style Voice Messages:** Tap mic to record `.m4a` (`audio/mp4`) with pulsing red dot & live timer, cancel/delete or send, and play back inline with animated waveform bars (single active playback at a time).
  - **In-Chat Search:** Auto-focused header search bar with live match counter (`1 of 4`), up/down jump navigation, and amber substring highlighting across text, captions, senders, and filenames.
- **1-to-1 & Group Audio/Video Calling (WebRTC):**
  - Mesh `RTCPeerConnection` calling with dynamic ICE servers (`GET /rooms/call/ice-servers`) and ongoing-call `JOIN` banner inside rooms.
  - **Tap-to-Swap PiP** in 1-to-1 calls (swap local & remote streams full-screen) and **Tile Spotlight/Pin** in group calls with horizontal thumbnail strip.
  - **Android Screen Sharing** via `getDisplayMedia()` using `replaceTrack(...)` (no renegotiation drop), `"Presenting"` badge, `"Stop"` banner, and automatic camera restore when stopped from the system notification bar.
  - Speaker/earpiece routing & wake lock via `react-native-incall-manager`, flip camera, mute/unmute, video toggle, and live `MM:SS` duration timer.
- **Sounds & Lock-Screen Notifications:**
  - 5 locally bundled PCM `.wav` sounds generated offline (`msg_notify.wav`, `req_notify.wav`, `ringtone_in.wav`, `ringback_out.wav`, `call_end.wav`) with a sound toggle and **Test Sound** button in Settings.
  - High-importance public Android notification channels via `@notifee/react-native` for messages, requests, and full-screen incoming calls (with **Accept / Decline** actions and **Battery Settings** helper).
  - In-app clickable top toast banner when the app is open on another screen.
- **Instant Cache-First Loading (Stale-While-Revalidate):**
  - In-memory `Map` cache + debounced `AsyncStorage` persistence (`chatCache.ts`) renders rooms and the latest 100 messages per room instantly (`0 ms`) with silent background revalidation and full purge on logout.

---

## Tech Stack (Strict CLI Architecture)

- **Framework:** React Native `0.89.1` (CLI, **no Expo**), React `19.3.0`, TypeScript `^6.0.3`
- **Styling:** Pure React Native `StyleSheet.create` (**no Tailwind / NativeWind**) + crisp SVG icons (`react-native-svg`)
- **Networking:** Native `fetch` (**no Axios**) + `socket.io-client` `v4`
- **Navigation:** `@react-navigation/native` + `@react-navigation/native-stack` + `react-native-screens` + `react-native-safe-area-context`
- **Storage:** `@react-native-async-storage/async-storage` `v3`
- **Media & Calling:** `react-native-webrtc`, `react-native-incall-manager`, `react-native-image-picker`, `react-native-audio-recorder-player` (patched via `postinstall` for RN 0.89)
- **Audio & Notifications:** `react-native-sound`, `@notifee/react-native`

---

## Prerequisites

- **Node.js** `>= 22.11.0`
- **JDK 17** and **Android Studio / Android SDK** (project uses `compileSdk 37`, `targetSdk 37`, `minSdk 24`)
- **Python 3 + Pillow** *(optional — only needed to regenerate launcher icons)*
- An Android Emulator or physical Android phone with **USB Debugging** enabled
- A running **BoomChat Backend** (Socket.io v4 + REST API)

---

## Quick Start

### 1. Clone & Install

```bash
git clone <your-repo-url>
cd boom-chat-app
npm install
```

> `npm install` automatically runs `postinstall` (`node scripts/patch-audio-recorder.js`) to ensure `react-native-audio-recorder-player@3.6.14` compiles cleanly on React Native `0.89+`.

### 2. Configure Backend URL

Edit [`src/config.ts`](src/config.ts):

```ts
// Production (Render / Railway / VPS) — currently configured
export const API_BASE_URL = 'https://boom-chat-zmhn.onrender.com/api/v1';
export const SOCKET_URL = 'https://boom-chat-zmhn.onrender.com';

// Android Emulator (local backend on port 5000)
// export const API_BASE_URL = 'http://10.0.2.2:5000/api/v1';
// export const SOCKET_URL = 'http://10.0.2.2:5000';

// Physical phone on same Wi-Fi
// export const API_BASE_URL = 'http://<PC_LAN_IP>:5000/api/v1';
// export const SOCKET_URL = 'http://<PC_LAN_IP>:5000';
```

> **Important:** Do **not** append `/api/v1` to `SOCKET_URL`.

### 3. Run on Android

**Check connected device / emulator:**
```bash
adb devices
```

**If using a physical USB phone with a local backend (port 5000):**
```bash
adb reverse tcp:8081 tcp:8081 && adb reverse tcp:5000 tcp:5000
```

**Terminal 1 — Start Metro:**
```bash
npm start
```

**Terminal 2 — Build, install & launch APK:**
```bash
npm run android
```

---

## Project Structure

```text
boom-chat-app/
├── App.tsx                         # Root providers (SafeArea, Theme, Auth, Socket, Call)
├── index.js                        # AppRegistry + background notification/push handlers
├── assets/
│   └── boomchat_icon.png           # 512x512 logo used on Auth & Splash screens
├── android/app/src/main/
│   ├── AndroidManifest.xml         # Permissions (camera, mic, notifications, mediaProjection)
│   ├── java/com/boomchat/          # MainActivity (RNScreensFragmentFactory) & MainApplication
│   └── res/
│       ├── mipmap-*/               # Generated launcher icons (square + round)
│       └── raw/                    # Bundled PCM WAV chimes, ringtone, caller tune
├── scripts/
│   ├── generate-icons.py           # Generates mipmap icons & assets/boomchat_icon.png
│   ├── generate-sounds.js          # Generates 5 offline WAV files into res/raw/
│   └── patch-audio-recorder.js     # postinstall patch for RN 0.89 Kotlin compatibility
├── src/
│   ├── config.ts                   # API_BASE_URL, SOCKET_URL, STORAGE_KEYS, QUICK_REACTIONS
│   ├── types.ts                    # Shared TypeScript interfaces
│   ├── api/apiClient.ts            # Native fetch wrapper (JWT, JSON/FormData, 401 handler)
│   ├── theme/colors.ts             # WhatsApp Dark & Light color tokens + sender palettes
│   ├── context/
│   │   ├── ThemeContext.tsx        # Persisted Dark/Light mode (defaults to Dark)
│   │   ├── AuthContext.tsx         # Session hydration, auth actions, push token & cache purge
│   │   ├── SocketContext.tsx       # Authenticated Socket.io v4 hub, AppState alerts & toast
│   │   └── CallContext.tsx         # WebRTC 1-to-1/group mesh calling & screen sharing
│   ├── navigation/AppNavigator.tsx # Auth vs Main stack, splash screen, toast & call modal
│   ├── components/                 # Avatar, CallModal, ChatRoom, Icons, MessageInput,
│   │                               # MessageTicks, OnlineUsersList, ToastBanner, TypingIndicator
│   ├── screens/                    # Auth, Chats, Chat, DiscoverGroups, Requests,
│   │                               # GroupInfo, ContactInfo, Settings
│   └── utils/                      # chatCache, format, normalize, notifications,
│                                   # pushService, sounds, voiceAudio
└── __tests__/
    ├── App.test.tsx                # Root render smoke test
    └── utils.test.ts               # Unit tests for format, normalize & chatCache
```

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm start` | Start Metro bundler |
| `npm run android` | Build debug APK, install on Android device/emulator, and launch |
| `npx tsc --noEmit` | Run strict TypeScript typechecking |
| `npm run lint` | Run ESLint across the project |
| `npm test -- --watchAll=false` | Run Jest test suite |
| `npx react-native log-android` | Stream filtered React Native Android logs |
| `node scripts/generate-sounds.js` | Regenerate the 5 bundled `.wav` notification/call sounds |
| `python3 scripts/generate-icons.py` | Regenerate Android mipmap launcher icons |

---

## Notifications When App Is Closed (FCM Note)

`@notifee/react-native` handles lock-screen notifications, ringtones, and full-screen incoming call alerts while the app is open, backgrounded, or the screen is off (with **Battery Settings** in `SettingsScreen` for Unrestricted mode).

When an Android user **swipes BoomChat away from Recents**, Android kills the JS runtime and closes the Socket.io connection. For true killed-app wake-up like WhatsApp, connect **Firebase Cloud Messaging (FCM)** using the pre-wired adapter in [`src/utils/pushService.ts`](src/utils/pushService.ts) — step-by-step instructions (including the backend `firebase-admin` payload format) are in **[PROJECT_DOCUMENTATION.md](./PROJECT_DOCUMENTATION.md#10-notifications-sounds--fcm-integration)**.

---

## Troubleshooting

- **Metro connection error on USB phone:** Run `adb reverse tcp:8081 tcp:8081` (and `adb reverse tcp:5000 tcp:5000` for local backend).
- **Changes to native modules, permissions, icons, or `.wav` files don't appear:** Rebuild the APK with `npm run android` (Fast Refresh only reloads JS).
- **Clean Gradle rebuild:**
  ```bash
  cd android && ./gradlew clean && cd ..
  npm run android
  ```
- **JS & native crash logs:**
  ```bash
  adb logcat *:S ReactNative:V ReactNativeJS:V AndroidRuntime:E
  ```
- **Cold-start delay on Render free tier:** The first request after inactivity may take 20–50 seconds while the backend wakes up (cached chats still render immediately).

---

## Documentation

Read **[PROJECT_DOCUMENTATION.md](./PROJECT_DOCUMENTATION.md)** for complete technical documentation.
