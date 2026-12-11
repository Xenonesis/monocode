<div align="center">

<img src="./public/pulsecode.png" alt="PulseCode" width="96" height="96" />

# PulseCode

**Tabs are sessions.**  
*One workspace for all your coding agents.*

[![Latest Release](https://img.shields.io/github/v/release/Xenonesis/monocode?style=flat-square&color=22C55E)](https://github.com/Xenonesis/monocode/releases/latest)
[![License](https://img.shields.io/badge/license-Apache--2.0-0F172A?style=flat-square)](./LICENSE)
[![Desktop](https://img.shields.io/badge/Desktop-Windows%20%7C%20macOS%20%7C%20Linux-38BDF8?style=flat-square)](https://github.com/Xenonesis/monocode/releases/latest)
[![Android](https://img.shields.io/badge/Companion-Android%20APK-22C55E?style=flat-square)](https://github.com/Xenonesis/monocode/releases/latest)

[Download Desktop & Android](https://github.com/Xenonesis/monocode/releases/latest) · [Architecture](./docs/native/README.md) · [Providers](./docs/providers.md) · [Changelog](./CHANGELOG.md)

<br />

<img src="./website/public/images/pulsecode-workspace.jpg" alt="PulseCode Desktop Workspace" width="100%" />

</div>

---

## Brand & Design System

PulseCode pairs the **Living Core Prism** mark with an obsidian-and-emerald architectural workspace (`Geist Sans` + `JetBrains Mono`).

<img src="./docs/pulsecode-brandkit.jpg" alt="PulseCode Brand Kit & System Overview" width="100%" />

---

## What PulseCode Does

PulseCode is a native desktop workspace (Tauri 2 + Rust daemon + React/TypeScript UI) and E2EE mobile companion for running coding agents side by side without losing track of what each session is doing.

### Supported Agents (11)

- **Claude Code** (`claude`) · **OpenAI Codex** (`codex`) · **Cursor** (`cursor`)
- **Antigravity** (`antigravity`) · **OpenCode** (`opencode`) · **Grok Build** (`grok-build`)
- **Pi** (`pi`) · **Oh My Pi** (`omp`) · **Gemini CLI** (`gemini`)
- **Devin** (`devin`) · **Shell** (`shell`)

### Core Capabilities

- **Composer & Controls:** `VoicePill` voice-to-prompt input, `EffortSlider` reasoning effort control, and expandable `ThoughtLine` reasoning traces.
- **Pulses Orchestration:** Spawn and coordinate parallel sub-tasks across isolated Git worktrees with live starburst status indicators.
- **Embedded Preview & Element Picker:** Inspect live local web apps inside the workspace and click any DOM element to send its context straight into the composer.
- **Remote Daemons & E2EE Web Relay:** Connect to SSH remote daemons or pair the **PulseCode Android Companion** via QR code over end-to-end encrypted relay.
- **Silent Auto-Updater & Version Comparison:** Background updates on Windows with post-update *What's New* version comparison (`v0.1.1+`) and direct Android APK QR sync.

---

## Quick Start

### 1. Download Prebuilt Releases

Grab the latest Windows installer (`PulseCode_<version>_x64-setup.exe`) and Android companion (`PulseCode-<version>-android.apk`) from [GitHub Releases](https://github.com/Xenonesis/monocode/releases/latest).

### 2. Run from Source

```bash
git clone https://github.com/Xenonesis/monocode.git
cd monocode
npm install
npm run tauri:dev
```

For full build instructions, native Rust daemon architecture, and mobile setup:

- [Building from Source](./docs/building.md)
- [Install & CLI Setup](./docs/install.md)
- [Agent Access & Credentials](./docs/agent-access.md)
- [Remote Access & Relay](./docs/remote-access.md)
- [Android Companion (`mobile/`)](./mobile/README.md)

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) and [NOTICE](./NOTICE).  
Licensed under the [Apache License 2.0](./LICENSE).
