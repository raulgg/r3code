# R3 Code changelog

This lists only what R3 Code changes on top of T3 Code: features and fixes that T3 Code doesn't have. Each R3 Code release also includes everything in the [T3 Code release](https://github.com/pingdotgg/t3code/releases) with the same version number.

## Always different from T3 Code

- **macOS:** the app is signed with R3 Code's own certificate, not an Apple Developer ID. Run `xattr -dr com.apple.quarantine "/Applications/R3 Code.app"` after the first install; updates install themselves after that.
- **Windows:** SmartScreen warns on the first install.
- **Builds:** macOS Apple silicon, Windows x64, and Linux x64 (AppImage and `.deb`), stable releases only. No nightly builds, package managers, or npm package.
- **Phone:** there is no R3 Code phone app. T3 Code's iOS and Android apps connect to R3 Code; Grok Build (Legacy) shows a generic provider icon there.
- **Still named T3:** T3 Connect, the `t3` command, `t3code://` links, and messages that come from the server or are meant for agents.

<!-- New entries go under the next version's heading, as Added or Fixed. When T3 Code ships the same change, keep the entry and append "(in T3 Code since vX.Y.Z)". -->

## 0.1.14

### Added

- **Grok Build (Legacy).** Runs the `grok` CLI over ACP, the adapter T3 Code removed in [#46363](https://github.com/pingdotgg/t3code/pull/46363). Threads, settings, and usage from before the removal keep working. T3 Code's "Grok Build" (the Cursor SDK provider) is still there as well.
- **Updates from this repository.** The desktop app, the `t3` command, and the server update themselves from [R3 Code releases](https://github.com/raulgg/r3code/releases), so an update never swaps R3 Code back to T3 Code.
- **Its own name and icon.** The app is called R3 Code and has an R3 icon, so it is easy to tell apart from T3 Code. It reads and writes the same data as T3 Code, so it can replace T3 Code with your threads and settings intact.
