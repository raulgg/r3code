<p align="center">
  <img src="./.github/r3/brand/assets/prod/t3-black-web-icon-192x192.png" width="80" height="80" alt="R3 Code logo" />
</p>

<h1 align="center">R3 Code</h1>

<p align="center">A fork of <a href="https://github.com/pingdotgg/t3code">T3 Code</a> that follows every T3 Code release and adds a few features of its own.</p>

<p align="center">
  <a href="https://github.com/raulgg/r3code/releases/latest"><strong>Download</strong></a> ·
  <a href="./R3-CHANGELOG.md">Changelog</a> ·
  <a href="./docs/README.md">Docs</a>
</p>

R3 Code is an unofficial fork. It is not affiliated with or endorsed by T3 Tools, Inc. T3 Code is a trademark of T3 Tools, Inc.

## What R3 Code adds

- **Grok Build (Legacy).** The `grok` CLI adapter that T3 Code removed is back, so older Grok threads keep working. T3 Code's newer Grok Build is still there too.
- **Follows T3 Code.** Each stable T3 Code release becomes an R3 Code release within an hour, and the app updates itself from this repository.
- **Its own name and icon.** You can tell it apart from T3 Code at a glance. It uses the same data, so it can replace T3 Code with your threads intact.

The [R3 Code changelog](./R3-CHANGELOG.md) lists every feature and fix R3 Code adds, by version.

Everything else is T3 Code: it runs the coding agents on your machine (Claude Code, Codex, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent) and gives them one fast interface on desktop, web, and phone.

## Install

Download the desktop app from [Releases](https://github.com/raulgg/r3code/releases/latest):

| Platform              | File                                                       |
| --------------------- | ---------------------------------------------------------- |
| macOS (Apple silicon) | `R3-Code-<version>-arm64.dmg`                              |
| Windows               | `R3-Code-<version>-x64.exe`                                |
| Linux                 | `R3-Code-x86_64.AppImage` or `R3-Code-<version>-amd64.deb` |

On macOS, run this once after the first install, because the app isn't signed with an Apple Developer ID:

```bash
xattr -dr com.apple.quarantine "/Applications/R3 Code.app"
```

Windows shows a SmartScreen warning on the first install. After that, updates install themselves.

To run only the server, download the `t3-<version>-<platform>` archive from the same release; it contains the `t3` command.

**Replacing T3 Code:** quit T3 Code, install R3 Code, then delete T3 Code. Don't run both at once; they share the same data.

**Phone:** T3 Code's [iOS](https://apps.apple.com/us/app/t3-code-remote-claude-more/id6787819824) and [Android](https://play.google.com/store/apps/details?id=com.t3tools.t3code) apps connect to R3 Code. See [remote access](./docs/user/remote-access.md).

You also need one coding agent installed and signed in, for example [Claude Code](https://claude.com/product/claude-code) (`claude auth login`) or [Codex CLI](https://developers.openai.com/codex/cli) (`codex login`). [Provider setup](./docs/user/install.md#providers) has the steps for each agent.

## Documentation

The docs are T3 Code's and apply to R3 Code too:

- [Remote access from a phone or another machine](./docs/user/remote-access.md)
- [Permission modes](./docs/user/permission-modes.md)
- [Source control](./docs/user/source-control.md)
- [Connect outside agents over MCP](./docs/user/outside-agents.md)
- [FAQ](./docs/user/faq.md)

[FORK.md](./FORK.md) explains how R3 Code follows T3 Code and how releases are built.

## Issues

Report problems that also happen in T3 Code [upstream](https://github.com/pingdotgg/t3code/issues). Use this repository's issues only for R3 Code's own features.

## License

The source code is licensed under the [MIT License](./LICENSE). The license does not cover T3 Tools, Inc.'s trademarks; see [TRADEMARK.md](./TRADEMARK.md).
