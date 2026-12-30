# BoomChat Mobile App — Project Documentation

Complete technical documentation for the **BoomChat** Android React Native CLI client (`boom-chat-app`).

---

## Table of Contents

1. [Project Overview & Design Constraints](#1-project-overview--design-constraints)
2. [System Architecture](#2-system-architecture)
3. [Directory & Module Reference](#3-directory--module-reference)
4. [Screens, Components & Theme Tokens](#4-screens-components--theme-tokens)
5. [REST API Contract](#5-rest-api-contract)
6. [Socket.io Event Contract](#6-socketio-event-contract)
7. [WebRTC Calling, Screen Share & Video Layout](#7-webrtc-calling-screen-share--video-layout)
8. [Voice Messages & Bundled Audio Assets](#8-voice-messages--bundled-audio-assets)
9. [Cache-First (Stale-While-Revalidate) Strategy](#9-cache-first-stale-while-revalidate-strategy)
10. [Notifications, Sounds & FCM Integration](#10-notifications-sounds--fcm-integration)
11. [Android Native Configuration & Patches](#11-android-native-configuration--patches)
12. [Security & Production Checklist](#12-security--production-checklist)
13. [Testing, Verification & Release Builds](#13-testing-verification--release-builds)
14. [Troubleshooting & Known Limitations](#14-troubleshooting--known-limitations)

---

## 1. Project Overview & Design Constraints

**BoomChat** is a real-time chat and WebRTC audio/video calling Android application modeled closely after modern WhatsApp.

### Core Engineering Constraints
- **Platform:** React Native CLI (`0.89.1`, **no Expo**), targeting Android (`minSdk 24`, `compileSdk 37`, `targetSdk 37`, `newArchEnabled=true`, `hermesEnabled=true`, `edgeToEdgeEnabled=true`).
- **Styling:** Pure React Native `StyleSheet.create` with centralized theme tokens (**no Tailwind CSS / NativeWind**).
- **Networking:** Native `fetch` API wrapper with `AbortController` timeout (**no Axios**, **no Next.js**).
- **Icons:** Crisp vector icons built with `react-native-svg` (`src/components/Icons.jsx`).
- **Language:** JavaScript (`ES2022` / `JSX`) with ESLint (`npm run lint`) passing with zero errors. *(Note: `typescript` and `@types/react` remain installed in `node_modules` only because `@react-native/eslint-config`, `@react-native-community/cli`, and `react-native` declare them as peer/transitive dependencies; `tsconfig.json` and `src/types.ts` were removed.)*

### Runtime Versions (`package.json`)

| Dependency | Version | Purpose |
| :--- | :--- | :--- |
| `react` / `react-native` | `19.3.0` / `0.89.1` | Core framework (New Architecture + Hermes) |
| `@react-navigation/native` | `^7.5.5` | Navigation container & linking ref |
| `@react-navigation/native-stack` | `^7.22.0` | Native Android stack transitions |
| `react-native-screens` | `^4.31.0` | Native Fragment screen management |
| `react-native-safe-area-context` | `^5.5.2` | Insets & edge-to-edge layout |
| `@react-native-async-storage/async-storage` | `^3.2.1` | Persistent auth, theme, sound & chat cache (v3 API) |
| `socket.io-client` | `^4.8.4` | Real-time messaging, presence, ticks & WebRTC signaling |
| `react-native-webrtc` | `^155.0.2` | Audio/video peer connections & `getDisplayMedia` screen share |
| `react-native-incall-manager` | `^4.3.0` | Speaker/earpiece routing & call wake lock |
| `react-native-image-picker` | `^8.3.0` | Gallery/camera photo & video picker |
| `react-native-audio-recorder-player` | `^3.6.14` | `.m4a` voice note recording & playback (patched for RN 0.89) |
| `react-native-sound` | `^0.13.0` | Offline playback of bundled `res/raw/*.wav` cues |
| `react-native-svg` | `^15.16.2` | Vector icons & crisp single/double/blue message ticks |
| `@notifee/react-native` | `^9.1.8` | Android channels, lock-screen alerts & full-screen calls |

---

## 2. System Architecture

### Provider & Runtime Hierarchy

```mermaid
flowchart TD
    INDEX["index.js (registerBackgroundNotificationHandler & PushHandler)"] --> APP["App.jsx"]
    APP --> SAP["SafeAreaProvider"]
    SAP --> TP["ThemeProvider (Dark default + AsyncStorage)"]
    TP --> AP["AuthProvider (JWT, /auth/me, cache hydrate & purge)"]
    AP --> SP["SocketProvider (Single Socket.io v4 + Toast + Notifications)"]
    SP --> CP["CallProvider (WebRTC Mesh + Screen Share + InCallManager)"]
    CP --> RC["RootContent (StatusBar + AppNavigator)"]
    RC --> NAV["NavigationContainer (Auth Stack vs Main Stack)"]
    RC --> TOAST["ToastBanner (in-app top notification)"]
    RC --> CALL["CallModal (Full-screen 1-to-1 / Group / Incoming / Screen Share)"]
```

### Data Flow Summary
1. **Cold Start:** `AuthProvider` hydrates `accessToken`, cached `user`, and `chatCache` from `AsyncStorage` in parallel, calls `GET /auth/me` to refresh user state, and registers an FCM token if a `MessagingAdapter` is attached.
2. **Real-Time Transport:** `SocketProvider` establishes a single authenticated Socket.io connection (`auth: { token }`) to `SOCKET_URL` (no `/api/v1` suffix) and fans out events to subscribed screens via an in-memory listener registry.
3. **Cache-First Rendering:** `ChatsScreen` and `ChatScreen` render synchronously from `chatCache.js` (`0 ms`), revalidate silently via REST, and write every socket/REST mutation straight back to the cache with 300ms debounced `AsyncStorage` persistence.
4. **Defensive Normalization:** Every API response and socket event passes through `src/utils/normalize.js` to handle backend shape variations (`id` / `_id` / `messageId`, raw ObjectId string `sender` vs populated objects vs `{ $oid }`, reaction arrays vs maps, relative media URLs).

---

## 3. Directory & Module Reference

```text
boom-chat-app/
├── App.jsx                         # Root provider composition and StatusBar
├── index.js                        # AppRegistry + Notifee/FCM background handlers
├── .eslintrc.js                    # @react-native ESLint config + jest/node overrides
├── jest.config.js                  # Jest preset, babel-jest .jsx transform & ESM ignores
├── jest.setup.js                   # Mocks for AsyncStorage, WebRTC, Sound, SVG, Notifee, Recorder
├── metro.config.js                 # Default React Native Metro configuration
├── assets/
│   └── boomchat_icon.png           # 512x512 rounded-square BoomChat logo
├── scripts/
│   ├── generate-icons.py           # Crops source logo -> mipmap-* & assets/boomchat_icon.png
│   ├── generate-sounds.js          # Synthesizes 5 44.1 kHz 16-bit mono PCM WAV files
│   └── patch-audio-recorder.js     # postinstall fixes for RN 0.89 & image-picker compileSdk 37
├── android/app/src/main/
│   ├── AndroidManifest.xml         # Permissions, cleartext HTTP, MainActivity config
│   ├── java/com/boomchat/
│   │   ├── MainActivity.kt         # Overrides onCreate with RNScreensFragmentFactory
│   │   └── MainApplication.kt      # Standard RN 0.89 ReactHost entry point
│   └── res/
│       ├── mipmap-mdpi..xxxhdpi/   # ic_launcher.png & ic_launcher_round.png
│       └── raw/                    # msg_notify, req_notify, ringtone_in, ringback_out, call_end
├── src/
│   ├── config.js                   # API_BASE_URL, SOCKET_URL, STORAGE_KEYS, QUICK_REACTIONS
│   ├── api/apiClient.js            # Native fetch wrapper (Bearer JWT, FormData, timeout, 401)
│   ├── theme/colors.js             # darkColors, lightColors, avatar & group sender palettes
│   ├── context/
│   │   ├── AuthContext.jsx         # Auth actions, AsyncStorage hydration, cache & push lifecycle
│   │   ├── SocketContext.jsx       # Socket.io singleton, 31 events, AppState notifications, ack
│   │   ├── CallContext.jsx         # WebRTC peer map, ICE queue, screen share, audio routing
│   │   └── ThemeContext.jsx        # Persisted Dark/Light mode state (default: 'dark')
│   ├── navigation/AppNavigator.jsx # Auth stack vs Main stack, splash, ToastBanner, CallModal
│   ├── components/
│   │   ├── Avatar.jsx              # Initials circle with optional emerald online dot ring
│   │   ├── CallModal.jsx           # Full-screen call UI, tap-to-swap PiP, group pin, screen share
│   │   ├── ChatRoom.jsx            # Message FlatList, bubbles, search highlight, voice notes, sheet
│   │   ├── Icons.jsx               # SVG icon library (calls, screen share, ticks, actions, nav)
│   │   ├── MessageInput.jsx        # Floating pill bar, emoji tray, media picker, voice recorder
│   │   ├── MessageTicks.jsx        # Vector ticks: sent (✓), delivered (✓✓), read (blue ✓✓)
│   │   ├── OnlineUsersList.jsx     # Bottom sheet showing unique active users in room
│   │   ├── ToastBanner.jsx         # Clickable in-app top banner for messages/requests
│   │   └── TypingIndicator.jsx     # Typing pill below message list
│   ├── screens/
│   │   ├── AuthScreen.jsx          # Login, Signup, Verify OTP, Forgot & Reset Password
│   │   ├── ChatsScreen.jsx         # Chats list, search (rooms + users), filter chips, FAB, create
│   │   ├── ChatScreen.jsx          # Header (call, search, menu), ongoing call banner, ChatRoom
│   │   ├── DiscoverGroupsScreen.jsx# Search public/private groups, Join or Request
│   │   ├── RequestsScreen.jsx      # Incoming private-account DM requests (Approve / Reject)
│   │   ├── GroupInfoScreen.jsx     # Profile, controls, add member (+ Admin toggle), requests, members
│   │   ├── ContactInfoScreen.jsx   # Bio, live presence, clear chat, block/unblock
│   │   └── SettingsScreen.jsx      # Profile edit, privacy, blocked, sounds, battery, theme, logout
│   └── utils/
│       ├── chatCache.js            # In-memory Map + debounced AsyncStorage cache
│       ├── format.js               # Time, last seen, date pills, link parsing, media URLs
│       ├── normalize.js            # Defensive normalizers & monotonic tick status upgrades
│       ├── notifications.js        # Notifee channels, lock-screen message/request/call alerts
│       ├── pushService.js          # FCM MessagingAdapter, token API, battery optimization helper
│       ├── sounds.js               # react-native-sound cues, ringtone/ringback loops, vibration
│       └── voiceAudio.js           # Singleton voice recorder & single-track playback manager
└── __tests__/
    ├── App.test.jsx                # Root mount smoke test
    └── utils.test.js               # Unit tests (format, normalize, status, calls, chatCache)
```

---

## 4. Screens, Components & Theme Tokens

### Color Tokens (`src/theme/colors.js`)

| Token | Dark Mode *(default)* | Light Mode |
| :--- | :--- | :--- |
| `background` | `#0B141A` | `#FFFFFF` |
| `chatBackground` | `#0D1418` | `#EFEAE2` *(WhatsApp warm beige)* |
| `surface` / `headerBg` | `#202C33` | `#FFFFFF` |
| `composerBg` | `#2A3942` | `#FFFFFF` |
| `bubbleOwn` | `#005C4B` | `#D9FDD3` |
| `bubbleOther` | `#202C33` | `#FFFFFF` |
| `primary` / `fabBg` | `#00A884` | `#00A884` |
| `accent` / `unreadBadgeBg` | `#00A884` | `#25D366` |
| `text` | `#E9EDEF` | `#111B21` |
| `textSecondary` | `#8696A0` | `#667781` |
| `divider` | `#222E35` | `#F0F2F5` |
| `readTick` | `#53BDEB` | `#53BDEB` |
| `sentTick` | `#8696A0` | `#667781` |
| `pillBg` | `#182229` | `#FFFFFF` |
| `danger` | `#F15C6D` | `#EA0038` |

### Navigation Stack (`RootStackParamList`)
- **Unauthenticated:** `Auth`
- **Authenticated:** `Chats` (home), `Chat` (`{ roomId, roomName?, initialRoom? }`), `DiscoverGroups`, `Requests`, `GroupInfo` (`{ roomId, roomName? }`), `ContactInfo` (`{ roomId, userId?, initialUser? }`), `Settings`.

### Key Interaction Highlights
- **Message Alignment (`ChatRoom.jsx`):** `isMessageOwn(item, currentUserId, currentUsername)` matches trimmed, case-insensitive `senderId` (with safe `senderUsername` fallback if `senderId` is absent) inside a full-width wrapper (`width: '100%'`), guaranteeing own bubbles align right and others align left.
- **Reactions Double-Toggle Prevention (`ChatScreen.jsx`):** `handleReact` performs an optimistic local toggle and emits **either** Socket `reactMessage` (when connected) **or** REST `POST /rooms/:roomId/messages/:messageId/reactions` (offline fallback) — never both at the same time.
- **In-Chat Search (`ChatScreen.jsx` & `ChatRoom.jsx`):** Searches across `text`, captions, `senderUsername`, and `media.fileName`/`originalName` (ignoring deleted/system/call entries). Displays match count (`1 of N` / `No matches`), up/down arrows with `scrollToIndex` + `onScrollToIndexFailed` fallback, amber substring highlights, and an active glow border on the selected message.
- **Long-Press Action Sheet (`ChatRoom.jsx`):** Message preview header, quick reactions (`👍 ❤️ 😂 😮 😢 🙏`) with reacted highlight + `+` expandable row (`😊 🔥 🎉 😎 💯 🤝 👏 😍`), Reply, Edit (own messages), Delete for me, and Delete for everyone (sender/Owner/Admin; renders `⊘ This message was deleted`).
- **Safe URL Linkification (`format.js` & `ChatRoom.jsx`):** Parses `http://`, `https://`, and `www.` links, strips trailing punctuation, checks `Linking.canOpenURL`, and handles failures without crashing.

---

## 5. REST API Contract

All requests go through `src/api/apiClient.js` using native `fetch` with a 20-second timeout (`REQUEST_TIMEOUT_MS`). Protected endpoints automatically attach `Authorization: Bearer <accessToken>`. On `401`, the registered unauthorized handler clears the session and cache. For `FormData` uploads, `Content-Type` is intentionally omitted so React Native generates the multipart boundary.

### Auth

| Method & Path | Payload | Notes |
| :--- | :--- | :--- |
| `POST /auth/signup` | `{ email, username?, password }` | `password >= 6` chars; returns `201 { requiresVerification, email, user }` |
| `POST /auth/verify-otp` | `{ email, otp }` | Returns `200 { token, user }` |
| `POST /auth/resend-otp` | `{ email }` | Handles `429 retryAfterSeconds` countdown |
| `POST /auth/login` | `{ identifier, password }` | `403 requiresVerification: true` jumps directly to OTP view |
| `POST /auth/logout` | `{}` | Unregisters FCM token first, then clears server & local session |
| `POST /auth/forgot-password` | `{ email }` | Sends password reset OTP |
| `POST /auth/verify-reset-otp` | `{ email, otp }` | Optional pre-check before resetting |
| `POST /auth/reset-password` | `{ email, otp, newPassword }` | `newPassword >= 6` chars |
| `PATCH /auth/update-password` | `{ currentPassword, newPassword }` | Persists fresh `{ token, user }` & reconnects socket |
| `GET /auth/me` | — | Refreshes authenticated user profile |
| `PUT /auth/profile` | `{ username?, bio?, isPrivateAccount? }` | Updates profile & local cache |

### Users & Push Tokens

| Method & Path | Payload | Notes |
| :--- | :--- | :--- |
| `GET /users/search?q=` | — | Verified users with presence, privacy, block, DM request & room ID |
| `GET /users/notifications` | — | `{ unreadMessagesTotal, pendingDmRequestsCount, pendingGroupRequestsCount }` |
| `PATCH /users/privacy` | `{ isPrivateAccount }` | Toggles private-account DM approval requirement |
| `GET /users/blocked` | — | `{ blockedUsers }` |
| `POST /users/:userId/block` | `{}` | Block user |
| `DELETE /users/:userId/block` | — | Unblock user |
| `GET /users/dm-requests` | — | Incoming private-account DM requests |
| `POST /users/dm-requests/:fromUserId` | `{ action: 'approve' \| 'reject' }` | Returns `{ status, room }` |
| `POST /users/fcm-token` | `{ token, platform: 'android' }` | Best-effort registration *(requires backend route for FCM)* |
| `DELETE /users/fcm-token?token=` | — | Best-effort cleanup on logout *(requires backend route for FCM)* |

### Rooms, Messages, Media & Calls

| Method & Path | Payload | Notes |
| :--- | :--- | :--- |
| `GET /rooms` | — | Joined groups + DMs + default `General` |
| `GET /rooms/discover?search=` | — | Public & private groups |
| `POST /rooms` | `{ name, description?, isPrivate?, adminsOnlyChat? }` | Create group |
| `POST /rooms/direct` | `{ targetUserId }` | `200/201 opened`, `202 pending`, `403 blocked` |
| `POST /rooms/:roomId/join` | `{}` | Public → `200`, private → `202 pending` |
| `POST /rooms/:roomId/leave` | `{}` | Leave group |
| `DELETE /rooms/:roomId` | — | Owner deletes group (`General` protected) |
| `PATCH /rooms/:roomId/settings` | `{ adminsOnlyChat?, isPrivate?, name?, description? }` | Owner/Admin settings |
| `GET /rooms/:roomId/requests` | — | Pending group join requests |
| `POST /rooms/:roomId/requests/:userId` | `{ action: 'approve' \| 'reject' }` | Resolve join request |
| `POST /rooms/:roomId/members` | `{ userId, makeAdmin? }` | Add member directly |
| `PATCH /rooms/:roomId/members/:userId/role` | `{ role: 'admin' \| 'member' }` | Promote/demote member |
| `DELETE /rooms/:roomId/members/:userId` | — | Remove member |
| `GET /rooms/:roomId/messages?limit=100` | — | Chronological decrypted messages |
| `POST /rooms/:roomId/messages/media` | `FormData`: `file`, `caption?`, `replyTo?`, `duration?` | Photos, videos, `.m4a` voice notes |
| `POST /rooms/:roomId/messages/:messageId/reactions` | `{ emoji }` | Offline fallback when socket disconnected |
| `PATCH /rooms/:roomId/messages/:messageId` | `{ text }` | Edit message |
| `POST /rooms/:roomId/read` | `{}` | Mark room read |
| `DELETE /rooms/:roomId/messages?scope=me\|everyone` | — | Clear chat |
| `DELETE /rooms/:roomId/messages/:messageId?scope=me\|everyone` | — | Delete single message |
| `GET /rooms/call/ice-servers` | — | `{ iceServers }` (falls back to Google STUN) |
| `GET /rooms/:roomId/call` | — | `{ activeCall }` for ongoing-call banner |

---

## 6. Socket.io Event Contract

Single authenticated connection to `SOCKET_URL` with `{ auth: { token }, transports: ['websocket', 'polling'] }`.

### Client → Server (Emit)

| Event | Payload | Notes |
| :--- | :--- | :--- |
| `joinRoom` | `{ roomId }` | Joins room & sets `activeRoomId` |
| `leaveRoom` | `{ roomId }` | Leaves room & clears `onlineUsers` / typing state |
| `markAsRead` | `{ roomId }` | Emitted on open & incoming message while focused |
| `chatMessage` | `{ roomId, text, replyTo? }` | Trimmed non-empty validation before emit |
| `reactMessage` | `{ roomId, messageId, emoji }` | Primary reaction toggle path when connected |
| `typing` | `{ roomId, isTyping }` | Debounced stop after 2.2s |
| `call:start` | `{ roomId, callType: 'audio' \| 'video' }` | Ack: `{ ok, alreadyActive, call }` |
| `call:join` | `{ callId, roomId }` | Ack: `{ ok, call, existingParticipants }` |
| `call:decline` | `{ callId }` | Decline incoming call |
| `call:leave` | `{ callId }` | Leave/end active call |
| `call:offer` | `{ callId, targetUserId, offer }` | Forward SDP offer to peer |
| `call:answer` | `{ callId, targetUserId, answer }` | Forward SDP answer to peer |
| `call:iceCandidate` | `{ callId, targetUserId, candidate }` | Forward ICE candidate |
| `call:mediaState` | `{ callId, isMuted?, isVideoOff?, isScreenSharing? }` | Broadcast mute/video/screen-share state |

### Server → Client (Listen — 31 Events)

- **Messages & Ticks:** `chatMessage`, `systemMessage`, `messageEdited`, `messageDeleted`, `messageReactionUpdated`, `chatCleared`, `messagesDelivered` (`messageIds`, `statusMap`), `messagesRead` (`userId`, `messageIds`, `statusMap`), `newMessageNotification`.
- **Presence & Rooms:** `onlineUsers`, `typing`, `userPresenceUpdated`, `roomCreated`, `roomUpdated`, `roomDeleted`, `memberRemoved`, `joinRequestReceived`, `joinRequestResolved`, `dmRequestReceived`, `dmRequestResolved`, `userBlockUpdated`.
- **Calls:** `call:incoming`, `call:activeUpdated`, `call:participantJoined`, `call:participantLeft`, `call:mediaStateUpdated`, `call:offer`, `call:answer`, `call:iceCandidate`, `call:declined`, `call:ended`.

---

## 7. WebRTC Calling, Screen Share & Video Layout

### Mesh Negotiation Flow (`CallContext.jsx`)

```mermaid
sequenceDiagram
    participant A as Caller
    participant S as Socket.io Server
    participant B as Joiner / Callee

    A->>S: call:start { roomId, callType }
    S-->>A: ack { ok, call } (starts ringback)
    S-->>B: call:incoming { call } (starts ringtone / lock-screen alert)
    B->>S: call:join { callId, roomId }
    S-->>B: ack { ok, call, existingParticipants: [A] }
    Note over B: Joiner creates RTCPeerConnection for every peer in existingParticipants
    B->>S: call:offer { callId, targetUserId: A, offer }
    S-->>A: call:offer { callId, fromUserId: B, offer }
    A->>S: call:answer { callId, targetUserId: B, answer }
    S-->>B: call:answer { callId, fromUserId: A, answer }
    A<<-->>B: call:iceCandidate (queued until remoteDescription set)
    Note over A,B: Sounds stop, MM:SS timer starts when participants >= 2
```

### Runtime Permissions & Media Lifecycle
- Before calling `mediaDevices.getUserMedia(...)`, `CallContext` requests `RECORD_AUDIO` (audio & video) and `CAMERA` (video only) via `PermissionsAndroid.requestMultiple`.
- Remote ICE candidates arriving before `setRemoteDescription` are buffered in `pendingIceRef` and flushed immediately after SDP description is set.
- `react-native-incall-manager` manages speaker/earpiece routing and screen wake lock, guarded safely so missing native bindings never crash the app.

### Screen Share (`getDisplayMedia`)
- Uses `react-native-webrtc@155`'s exact Android signature:
  ```ts
  mediaDevices.getDisplayMedia({ android: { createConfigForDefaultDisplay: true } });
  ```
- Replaces outgoing video tracks across active `RTCPeerConnection` senders with `videoSender.replaceTrack(screenTrack)` (falls back to `pc.addTrack` for audio-only peer connections), avoiding renegotiation drops.
- Hooks `screenTrack.onended` / `'ended'` so stopping screen share from Android's system notification bar restores the camera track cleanly and emits `call:mediaState { isScreenSharing: false }`.
- Renders screen-share streams with `objectFit="contain"` and `mirror={false}`.

### Video Window Controls (`CallModal.jsx`)
- **1-to-1 Calls:** Corner PiP is wrapped in a tappable container (`zIndex: 10`, `elevation: 10`) with an expand/swap icon badge. Tapping toggles `isLocalMain` to swap full-screen and corner feeds. Only the local front camera is mirrored.
- **Group Calls:** Responsive 2-column grid. Tapping any tile (including your own) spotlights that participant full-screen with a horizontal thumbnail strip of the other participants above the control bar; tapping the stage returns to the grid.

---

## 8. Voice Messages & Bundled Audio Assets

### Voice Notes (`src/utils/voiceAudio.js`)
- Records Android AAC `.m4a` (`MPEG_4`, `64 kbps`, `44.1 kHz`, mono) via `react-native-audio-recorder-player@3.6.14`.
- Requests `RECORD_AUDIO` before starting; stops and discards active recordings automatically on unmount.
- Uploads via `FormData` with `{ uri, name: 'voice-<timestamp>.m4a', type: 'audio/mp4' }` and `duration` (seconds as string).
- Singleton playback manager guarantees **only one voice note plays at a time** (auto-stops the previous track when starting another) and updates progress waveform bars at ~150ms intervals.

### Offline Bundled Sounds (`android/app/src/main/res/raw/`)
Generated via `node scripts/generate-sounds.js` (44.1 kHz, 16-bit mono PCM `.wav` with smooth attack/release envelopes):

| File | Description | Usage |
| :--- | :--- | :--- |
| `msg_notify.wav` | Soft two-note chime (`587 Hz → 880 Hz`, ~280ms) | Incoming message chime & Android channel |
| `req_notify.wav` | Ascending three-note chime (`C5 → E5 → G5`, ~400ms) | DM / group join request chime & channel |
| `ringtone_in.wav` | Looping melodic ringtone (~2.5s) | Incoming call ringtone + repeating vibration |
| `ringback_out.wav` | Dual-tone caller tune (`440 Hz + 480 Hz`, 1.5s on / 2.5s off) | Outgoing call ringback loop |
| `call_end.wav` | Soft descending double-tone (`523 Hz → 392 Hz`, ~320ms) | Call declined / ended cue |

---

## 9. Cache-First (Stale-While-Revalidate) Strategy

Implemented in [`src/utils/chatCache.js`](src/utils/chatCache.js):

- **Storage Keys (`src/config.js`):**
  - `@boomchat/accessToken` — JWT
  - `@boomchat/user` — cached user profile
  - `@boomchat/theme` — `'dark' | 'light'`
  - `@boomchat/soundEnabled` — `'true' | 'false'`
  - `@boomchat/roomsCache` — `{ rooms, lastSyncedAt }`
  - `@boomchat/messagesCache` — `Record<roomId, ChatMessage[]>` (latest 100 messages/room, up to 40 rooms)
- **Performance:** In-memory `Map` lookups render synchronously (`0 ms`). Writes to `AsyncStorage` are debounced by **300ms** to keep rapid socket streams smooth.
- **Revalidation Rules:**
  - `ChatsScreen` skips `GET /rooms` on focus when Socket.io is connected, cache exists, and `lastSyncedAt` is under **30s** old (`ROOMS_STALE_MS`).
  - `ChatScreen` immediately displays cached messages without a spinner, silently fetches `GET /rooms/:roomId/messages?limit=100`, and merges via `mergeMessagesById` (deduplicated by `id`, sorted chronologically, monotonic tick upgrades `sent < delivered < read`).
- **Session Isolation:** `clearAllChatCache()` runs inside `AuthContext.clearSession()` (on manual Logout and `401` auto-logout), canceling any pending debounced writes and clearing both memory and `AsyncStorage`.

---

## 10. Notifications, Sounds & FCM Integration

### Local & Lock-Screen Channels (`src/utils/notifications.js`)
Three `HIGH` importance, `PUBLIC` lock-screen visibility Android channels created via `@notifee/react-native`:

| Channel ID | Sound | Behavior |
| :--- | :--- | :--- |
| `boomchat_messages` | `msg_notify` | Lights up screen, vibrates, groups by `roomId`, opens chat on tap |
| `boomchat_requests` | `req_notify` | Lights up screen, opens `Requests` or group chat on tap |
| `boomchat_calls` | `ringtone_in` | Ongoing looping call notification with `fullScreenAction` and **Accept / Decline** actions |

- Foreground alerts on non-focused rooms show `ToastBanner` + sound chime.
- Background / screen-off events (`AppState.currentState !== 'active'`) display real Android system notifications, deduplicated by `messageId`.
- `SettingsScreen` provides **Notification & Call Sounds** toggle, **Test Sound**, **Test Notification**, and **Battery Settings** (via Notifee `openBatteryOptimizationSettings` / `openPowerManagerSettings`).

### Enabling Killed-App Wake-Up via FCM (`src/utils/pushService.js`)
Because Android kills the JS process and closes Socket.io when the user swipes BoomChat out of Recents, full killed-app notifications require **Firebase Cloud Messaging**:

1. Create a Firebase project, register Android package **`com.boomchat`**, and place **`google-services.json`** in `android/app/google-services.json`.
2. Install `@react-native-firebase/app` and `@react-native-firebase/messaging`, configure the Google Services Gradle plugin (`android/build.gradle` & `android/app/build.gradle`), and register the adapter in `index.js`:
   ```js
   import messaging from '@react-native-firebase/messaging';
   import { setMessagingAdapter } from './src/utils/pushService';

   setMessagingAdapter(messaging());
   ```
3. On the backend (`boomchat-backend`), store tokens from `POST /users/fcm-token` / `DELETE /users/fcm-token` and send **high-priority data-only** pushes with `firebase-admin`:
   ```js
   await admin.messaging().send({
     token: recipientFcmToken,
     android: { priority: 'high' },
     data: {
       kind: 'call', // 'message' | 'request' | 'call'
       callId,
       roomId,
       callerName,
       callType: 'video', // 'audio' | 'video'
     },
   });
   ```

---

## 11. Android Native Configuration & Patches

### Permissions (`android/app/src/main/AndroidManifest.xml`)
- Network: `INTERNET`, `ACCESS_NETWORK_STATE`
- Calling & Audio: `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH_CONNECT`, `WAKE_LOCK`
- Notifications: `VIBRATE`, `POST_NOTIFICATIONS`, `USE_FULL_SCREEN_INTENT`, `RECEIVE_BOOT_COMPLETED`
- Screen Share: `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PROJECTION` (paired with `react-native-webrtc`'s `.MediaProjectionService`)

### Native Customizations
- **`MainActivity.kt`:** Overrides `onCreate(savedInstanceState: Bundle?)` to assign `supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()` (prevents Android Activity restart fragment crashes with `react-native-screens` v4).
- **`scripts/patch-audio-recorder.js`:** Runs automatically via `npm` `"postinstall"`. Applies two compatibility fixes:
  1. Patches 3 Kotlin lines in `react-native-audio-recorder-player@3.6.14` (`RNAudioRecorderPlayerModule.kt`) replacing deprecated synthetic `currentActivity` / `applicationContext` references with `reactContext.currentActivity!!` and `reactContext.applicationContext` for RN `0.89+`.
  2. Patches `react-native-image-picker/android/build.gradle` from hardcoded `compileSdkVersion 35` to `safeExtGet('compileSdkVersion', 35)` so `fbjni:0.8.1` metadata checks pass against `compileSdk 37`.
- **`scripts/generate-icons.py`:** Crops the BoomChat squircle logo cleanly (removing text and watermark) and generates `assets/boomchat_icon.png` (`512×512`) plus `ic_launcher.png` & `ic_launcher_round.png` for `mdpi` (`48`), `hdpi` (`72`), `xhdpi` (`96`), `xxhdpi` (`144`), and `xxxhdpi` (`192`).

---

## 12. Security & Production Checklist

Before shipping a production release APK:
- [ ] **Disable cleartext traffic:** Change `android:usesCleartextTraffic="true"` to `"false"` (or use an Android `network_security_config`) once using only `https://` endpoints.
- [ ] **Configure release signing:** Replace the template `debug.keystore` signing config in `android/app/build.gradle` with your own release keystore (keep keystore credentials out of Git!).
- [ ] **Point `src/config.js` at HTTPS production URLs** (do not append `/api/v1` to `SOCKET_URL`).
- [ ] **Avoid committing secrets:** Ensure `google-services.json` / keystores / `.env` files are handled according to your repository's security policy.
- [ ] **Verify JWT lifecycle:** `AuthContext` clears AsyncStorage and `chatCache` on `401` and on logout; `updatePassword` stores the rotated JWT token.

---

## 13. Testing, Verification & Release Builds

### Lint & Unit Tests

```bash
# ESLint
npm run lint

# Jest suite (App render smoke test + format/normalize/status/calls/chatCache tests)
npm test -- --watchAll=false

# Dry-run Android JS bundle verification
npx react-native bundle \
  --platform android \
  --dev false \
  --entry-file index.js \
  --bundle-output /tmp/boomchat.android.bundle \
  --assets-dest /tmp/boomchat_assets
```

### Android APK Builds

```bash
# Debug build + install on connected device/emulator
npm run android

# Standalone debug APK (output: android/app/build/outputs/apk/debug/app-debug.apk)
cd android && ./gradlew assembleDebug

# Release APK (configure release signing keystore first)
cd android && ./gradlew assembleRelease
```

---

## 14. Troubleshooting & Known Limitations

| Issue | Resolution |
| :--- | :--- |
| Notifications/calls stop when app is swiped from Recents | Requires FCM high-priority data pushes (see [Section 10](#enabling-killed-app-wake-up-via-fcm-srcutilspushservicejs)). |
| Screen share fails or prompts stop immediately | Ensure Android 14+ foreground media-projection permissions exist in `AndroidManifest.xml` and rebuild with `npm run android`. |
| `Unresolved reference 'currentActivity'` after reinstalling deps | Run `node scripts/patch-audio-recorder.js` (normally triggered automatically via `postinstall`). |
| AGP 9 / Gradle deprecation warnings in build output | Harmless template warnings from `android.builtInKotlin=false` / `android.newDsl=false` in `android/gradle.properties`. |
| No audio/mic/camera during calls | Confirm runtime permissions are granted in Android Settings → Apps → BoomChat → Permissions. |
| New native package or icon missing on phone | Fast Refresh only updates JS — rebuild and reinstall the APK with `npm run android`. |
| Slow initial login/fetch on Render free tier | Backend cold start takes ~20–50 seconds; subsequent requests and cached screens respond immediately. |
| `jest` fails with ESM syntax error | Ensure new ESM packages are added to `transformIgnorePatterns` in `jest.config.js` and mocked in `jest.setup.js`. |
