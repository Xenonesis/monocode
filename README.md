<h1 align="center">PulseCode</h1>

<p align="center">
  <strong>A GUI for your coding agents.</strong>
</p>

<p align="center">
  <img width="1680" height="1050" alt="PulseCode with agent sessions open side by side" src="https://github.com/user-attachments/assets/89e04066-69de-473d-9aab-88b9ca3e3b7b" />
</p>

> [!NOTE]
> **Download [PulseCode](https://github.com/Xenonesis/monocode/releases/latest)** with signed Windows auto-updates, VoicePill dictation, ThoughtLine reasoning, and **Pulses** autonomous workers.

Works with your subscriptions on Claude Code, Codex, Cursor, Grok Build, OpenCode, Antigravity, Pi, omp, fx, Hermes Agent, and Devin. If they’re installed and logged in, PulseCode can run them. Tabs are sessions. The composer is the input. PulseCode does not sell tokens.

## Install

Install and sign in to at least one supported agent first. See [provider setup](docs/providers.md) for instructions.

| Platform | Windows Auto-Updated Installer | Releases |
| --- | --- | --- |
| Windows, x86_64 | [PulseCode Setup (.exe)](https://github.com/Xenonesis/monocode/releases/latest) | [All Releases](https://github.com/Xenonesis/monocode/releases) |
| macOS / Linux | Build from source below | [Docs](docs/install.md) |

On Windows, run the installer (updates automatically inside the app via `latest.json`). See [Linux setup](docs/install.md) for dependencies and build instructions.

## Get started

Open a project folder, choose an agent, and send a message. Each tab is a session. Split panes to work with sessions side by side.

- Keep conversations organized by project.
- Use separate Git worktrees for parallel tasks.
- Edit files and review changes in the app.
- Dictate prompts with **VoicePill** (Windows native speech + optional Whisper / Hinglish fallback) and tune effort with **EffortSlider**.
- Start a message with `/operator` to let an agent open sessions and manage worktrees and notes.

**Pulses** are experimental autonomous agents that work across your projects. They keep a memory and can run scheduled tasks you set up with them.

PulseCode is still early. If something breaks, [report a bug](https://github.com/Xenonesis/monocode/issues).

## Guides

- [Provider setup](docs/providers.md)
- [Linux installation](docs/install.md)
- [Agent access with /operator](docs/agent-access.md)
- [Remote sessions, experimental](docs/remote-access.md)

## Build from source

You’ll need Node.js 20+ and a stable Rust toolchain. See [build setup](docs/building.md) for platform dependencies and packaging.

The mobile app is a separate Expo project in [`mobile/`](mobile/README.md). Run it with `cd mobile && npm install && npm start`.

```bash
npm install
npm run tauri dev
```

Small, focused contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Monocode Native preview

The Rust + GPUI app is an experimental preview. React/Tauri remains the
production app.

Download a packaged preview for macOS, Linux or Windows from the
[releases page](https://github.com/hardbeat920/monocode/releases). See
[known limitations](docs/native/parity.md) before testing.

You can install it alongside MonoCode, but **the preview uses your existing
MonoCode database and saves changes there**. Back up your data with the app
closed before testing, and avoid editing the same conversations in both apps
at once.

To try GPUI from this checkout with Node.js 22+, Rust and Xcode on macOS:

```sh
npm run native:dev     # launch with a separate development database
npm run native:build   # create an optimized app using installed MonoCode data
```

Type `r` then Enter in the development terminal to rebuild and restart; there is
no hot reload. The release app saves changes to your installed MonoCode data.
See the [native guide](docs/native/README.md) for prerequisites, build output,
checks and preview limitations.

## Contributors

Thanks to everyone who contributes to MonoCode!

[![MonoCode contributors](https://contrib.rocks/image?repo=hardbeat920/monocode)](https://github.com/hardbeat920/monocode/graphs/contributors)

Contributor image by [contrib.rocks](https://contrib.rocks).

## License

[MIT](LICENSE). Provider names and logos are trademarks of their owners. See [NOTICE](NOTICE).
