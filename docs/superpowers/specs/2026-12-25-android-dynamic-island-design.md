# Android Dynamic Island — Design Spec

**Date:** 2026-12-25  
**Target:** PulseCode Mobile Companion (`mobile/`, Android + In-App RN)  
**Status:** Draft — awaiting user approval

---

## 1. Intent & Why

PulseCode Desktop `v0.3.0` ships a 3-phase Agent Dynamic Island that surfaces live agent activity, inline tool approvals, and Quick Prompt without forcing the user to switch windows. Users who monitor or steer desktop agents from their Android phone want the same glanceable, low-friction control — both **inside** the PulseCode mobile app and **outside** it while using other apps on their phone.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Layer 1 — In-App Dynamic Island Pill:** A compact, animated pill anchored near the top camera cutout inside PulseCode (`LinkedWorkspace`) showing live agent status (running count, waiting/approval badge, active session title). Tapping expands an inline sheet with pending approvals (`Allow` / `Deny`), active sessions jump links, and a Quick Prompt composer.
2. **Layer 2 — Android Ongoing / Live Notification:** A persistent low-noise Foreground Service notification (`island_live` channel) that displays active agent count, current session/tool summary, and direct `Allow` / `Deny` / `Open` actions in the status bar and notification shade (rendering as a live status-bar chip on Android 16+ where supported).
3. **Layer 3 — System-Wide Floating Island Overlay (`SYSTEM_ALERT_WINDOW`):** A native Android `WindowManager` (`TYPE_APPLICATION_OVERLAY`) pill floating near the top camera cutout over any app. Tapping expands a compact native card with live agent status, pending approval summary, `Allow` / `Deny` buttons, and `Open PulseCode`.
4. **Settings Control (Both Modes):** An Android-only **Dynamic Island** section in `mobile/src/app/settings/index.tsx` supporting:
   - Master enable/disable toggle
   - Display mode: **Smart Auto** (default — system overlay & ongoing notification appear automatically when the app is backgrounded with active/waiting agents, and hide when idle) vs **Always-On** (system overlay stays pinned even when idle so the user can tap to open/prompt anytime)
   - Ongoing notification toggle
   - One-tap **Display over other apps** permission status & settings shortcut

### Non-Goals
- iOS Live Activities / ActivityKit (out of scope for this task; Layer 1 In-App Pill still works cleanly on all mobile platforms, while Layers 2 & 3 are Android-only).
- Full file drag-and-drop shelf on Android (not applicable to mobile touch UX).
- Rewriting or replacing existing `SessionNotifications.tsx` push/alert notifications (the Island ongoing notification complements them on a separate low-importance channel).

### Anti-Goals
- **Battery drain / zombie service:** Never keep a foreground service running when Dynamic Island is disabled, disconnected, or idle in `Smart Auto` mode.
- **Bypassing biometric approval security:** Tapping `Allow` from the ongoing notification or system overlay must route through the existing `/approval` confirmation flow (preserving biometric verification), while `Deny` can execute directly when connected just like `SessionNotifications.tsx`.
- **Breaking `expo prebuild` or Gradle release builds:** All native Kotlin files and `AndroidManifest.xml` changes must be generated via an Expo config plugin (`mobile/plugins/with-android-island.js`), matching `with-android-speech.js`.
- **Legacy brand names:** All UI copy, notification channel names, and Kotlin class/string labels use **PulseCode** only.

---

## 3. Constraints

- **Expo 58 / React Native 0.88:** Must compile cleanly with the existing Gradle/Kotlin toolchain in `mobile/android/`.
- **Manifest permissions:** `mobile/app.json` currently lists `android.permission.SYSTEM_ALERT_WINDOW` and `android.permission.FOREGROUND_SERVICE` in `blockedPermissions`. These must be removed from `blockedPermissions` and declared cleanly:
  - `android.permission.SYSTEM_ALERT_WINDOW`
  - `android.permission.FOREGROUND_SERVICE`
  - `android.permission.FOREGROUND_SERVICE_SPECIAL_USE` (required on Android 14+ / API 34+ for non-media/non-location persistent UI overlay services, with `<property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="agent_status_overlay"/>`)
  - `android.permission.POST_NOTIFICATIONS`
- **Graceful degradation:** If the user has not granted `SYSTEM_ALERT_WINDOW`, Layer 1 (In-App Pill) and Layer 2 (Ongoing Notification) still work without crashing or nagging repeatedly.
- **Web companion export (`npx expo export --platform web`):** Native Android bridge must have a safe no-op fallback on web/iOS so desktop companion web builds never fail.

---

## 4. Approaches Considered

### Approach A — Unified `AgentIsland` + Custom Native Kotlin Service (`with-android-island.js`) *(Selected)*
- **Architecture:** One JS state engine (`mobile/src/features/island/`) derives a normalized `IslandSnapshot` from `useConnection()` (`catalog.sessions`, `catalog.projects`, `connected`). It drives the React Native `InAppIslandPill` directly and pushes serialized JSON snapshots to a single native Kotlin `PulseIslandModule` -> `PulseIslandService`.
- **Native layer:** `PulseIslandService` (Android `Service` + `startForeground`) owns both the ongoing notification (`NotificationCompat`) and the `WindowManager` overlay view (`TYPE_APPLICATION_OVERLAY`), keeping them 100% synchronized. Action intents (`ALLOW`, `DENY`, `OPEN`, `DISMISS`) broadcast through `PulseIslandActionReceiver` back to `PulseIslandModule` (`DeviceEventEmitter`) or launch `MainActivity` via `pulsecode://` deep link.
- **Why selected:** Zero third-party native dependencies, full compatibility with RN 0.88 / Expo 58 / Android 14–16, single lifecycle for notification + overlay, and matches the repo's existing `with-android-speech.js` pattern.

### Approach B — Third-Party Packages (`@notifee/react-native` + Community Floating Bubble)
- **Trade-offs:** Community overlay packages frequently break on RN 0.88 / New Architecture and Android 14+ foreground service types; splitting notification and overlay into two libraries causes state drift and extra battery overhead. Rejected.

---

## 5. Detailed Design

### 5.1 Shared State & Preferences (`mobile/src/features/island/`)
- `islandPreferences.ts`: Persisted via `@/platform/storage` + `useSyncExternalStore` (same pattern as `notifications.ts`):
  - `enabled: boolean` (default `true`)
  - `mode: "smart" | "always"` (default `"smart"`)
  - `ongoingNotification: boolean` (default `true`)
  - `systemOverlay: boolean` (default `true`)
- `islandState.ts`: Pure selector `deriveIslandSnapshot(sessions, projects, connected)` returning:
  - `state: "idle" | "running" | "approval" | "question" | "disconnected"`
  - `runningCount: number`
  - `approvalCount: number`
  - `primarySession`: `{ id, projectId, monoId?, title, projectName?, statusText }`
  - `pendingApproval`: `{ conversationId, requestId, taskId, command, expiresAt, projectId, sessionId, monoId? } | null`
  - `activeSessions`: top 3 active/waiting sessions for quick switching
- `nativeIsland.ts` (and `nativeIsland.web.ts` no-op): TypeScript wrapper over `NativeModules.PulseIsland`:
  - `hasOverlayPermission(): Promise<boolean>`
  - `requestOverlayPermission(): Promise<void>` (opens `Settings.ACTION_MANAGE_OVERLAY_PERMISSION` for `package:com.pulsecode.mobile`)
  - `syncSnapshot(payload: NativeIslandPayload): void`
  - `stopService(): void`
  - `addActionListener(cb): () => void`
- `AgentIslandHost.tsx`: Mounted once inside `LinkedWorkspace` (`mobile/src/app/_layout.tsx`) next to `<SessionNotifications />`.
  - Watches `useConnection()`, `AppState`, and `useIslandPreferences()`.
  - Decides visibility:
    - **In-App Pill:** visible when `enabled` and app is `active` and (`mode === "always"` or `state !== "idle"`).
    - **Native Service (Overlay + Ongoing Notification):** active on Android when `enabled` and `connected` and (app is backgrounded OR `mode === "always"`), and (`mode === "always"` OR `state !== "idle"`). Stops cleanly otherwise.
  - Handles native action events:
    - `ALLOW` -> navigates to `/approval` with `intent: "allow"` (preserving biometric gate).
    - `DENY` -> calls `connection.command("session.respondApproval", { ..., decision: "deny" })`.
    - `OPEN` -> navigates to `primarySession` or brings app to foreground.

### 5.2 Layer 1 — In-App Dynamic Island Pill (`InAppIslandPill.tsx`)
- Positioned absolutely at `top: insets.top + 6`, horizontally centered, `zIndex: 100`.
- **Collapsed Pill:** Dark obsidian capsule (`#0B0D12` with hairline border), animated width/height via `react-native-reanimated` (`withSpring`):
  - Left: pulsing status dot (amber for approval, accent/green for running, muted for idle).
  - Center: concise label (`"2 agents running"`, `"Approval needed"`, or `"PulseCode"` in Always-On idle).
  - Right: count badge or chevron.
- **Expanded Card (on tap):** Smoothly expands to `~92%` screen width:
  - If `pendingApproval` exists: shows command/tool title + inline `Allow` (routes to `/approval` or triggers biometric) and `Deny` buttons.
  - Active sessions list (tap to jump straight to session).
  - Quick Prompt input row: sends a prompt to the active session (or opens new session if idle).
  - Tap outside or swipe up collapses back to pill.

### 5.3 Layer 2 & 3 — Native Kotlin Plugin (`mobile/plugins/with-android-island.js`)
Generates 4 Kotlin files in `mobile/android/app/src/main/java/com/pulsecode/mobile/`:
1. `PulseIslandModule.kt`: React Native bridge (`getName() = "PulseIsland"`), permission check/request, starts/updates/stops `PulseIslandService`, emits `pulseIslandAction` events to JS.
2. `PulseIslandPackage.kt`: Registers `PulseIslandModule` in `MainApplication.kt`.
3. `PulseIslandService.kt`: Android `Service` (`foregroundServiceType="specialUse"`):
   - Creates `island_live` notification channel (`IMPORTANCE_LOW`, silent, ongoing).
   - Builds `NotificationCompat.Builder` with live title/text, `PendingIntent` actions (`Allow`, `Deny`, `Open`), and calls `startForeground(NOTIFICATION_ID, notification)`.
   - If `showOverlay && Settings.canDrawOverlays(this)`: attaches a programmatic Kotlin `LinearLayout` pill (dark rounded capsule with status dot, title, and tap-to-expand card with `Allow` / `Deny` / `Open` buttons) via `WindowManager.LayoutParams(TYPE_APPLICATION_OVERLAY, FLAG_NOT_FOCUSABLE | FLAG_LAYOUT_IN_SCREEN)`.
   - Supports horizontal/vertical drag repositioning of the floating pill and remembers Y offset during the service session.
   - Cleanly removes the overlay view in `onDestroy()`.
4. `PulseIslandActionReceiver.kt`: `BroadcastReceiver` handling notification & overlay button taps, forwarding to `PulseIslandModule` (and launching `MainActivity` when `OPEN` or `ALLOW` is tapped).

### 5.4 Settings UI (`mobile/src/app/settings/index.tsx`)
Under a new `Dynamic Island` heading (Android-only for native controls; In-App toggle available on all platforms):
- **Dynamic Island** (`Switch` — master enable)
- **Display mode** (`Smart Auto` / `Always-On` segmented or row toggle)
- **Live status notification** (`Switch` — Android only)
- **Floating overlay** (`Switch` — Android only; if `SYSTEM_ALERT_WINDOW` not granted, shows `"Grant permission"` badge and opens Android overlay settings on tap)

---

## 6. Builder Decisions & Verification

- **Left to builder:** Exact animation spring constants, pill dimensions/padding to clear common punch-hole camera cutouts, and unit tests for `deriveIslandSnapshot` and `islandPreferences`.
- **Verification:**
  - `mobile/` TypeScript check (`npx tsc --noEmit`).
  - Unit tests for `islandState.ts` and `islandPreferences.ts`.
  - `npx expo prebuild --platform android --no-install` (or direct plugin application) + `mobile/android/gradlew.bat assembleRelease` (or `assembleDebug`) to verify Kotlin compilation and manifest merge.
  - Web companion export (`npx expo export --platform web`) to verify zero web regressions.
