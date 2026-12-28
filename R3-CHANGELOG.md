# R3 Code changelog

This lists only what R3 Code changes on top of T3 Code: features and fixes that T3 Code doesn't have. Each release also includes everything in the [T3 Code release](https://github.com/pingdotgg/t3code/releases) it is built on.

A release version is the T3 Code version plus R3 Code's own version: `0.1.15-r3.0.1.2` is R3 Code 0.1.2 on T3 Code 0.1.15. Published sections are R3 Code versions. Notes that are not in a release yet sit under Unreleased. A new T3 Code release doesn't change R3 Code's version when that section is empty.

## Always different from T3 Code

- **macOS:** the app is signed with R3 Code's own certificate, not an Apple Developer ID. Run `xattr -dr com.apple.quarantine "/Applications/R3 Code.app"` after the first install; updates install themselves after that.
- **Windows:** SmartScreen warns on the first install.
- **Builds:** macOS Apple silicon, Windows x64, and Linux x64 (AppImage and `.deb`), stable releases only. No nightly builds, package managers, or npm package.
- **Phone:** there is no R3 Code phone app. T3 Code's iOS and Android apps connect to R3 Code; Grok Build (Legacy) shows a generic provider icon there. After "Check for updates", they offer the plain T3 Code version; updating installs the newest R3 Code build of it.
- **T3's own apps:** T3 Code's phone apps and app.t3.codes follow T3's own diagnostics settings, also when they connect to R3 Code.
- **Still named T3:** T3 Connect, the `t3` command, `t3code://` links, and other messages that come from the server or are meant for agents.

<!-- New entries go under Unreleased, as Added, Changed, or Fixed. Do not add a version heading. When T3 Code ships the same change, keep the entry and append "(in T3 Code since vX.Y.Z)". -->

## Unreleased

### Fixed

- **View options.** Choosing Group by, Thread order, Project order, or Row size closes the menu.

## r3.0.1.11

### Changed

- **Project filter.** The sidebar no longer shows a pill under Search naming the selected projects. The project picker still shows and changes the filter. When that filter hides every thread, Show all projects remains.

### Fixed

- **Grok Build (Legacy) background commands.** A thread no longer stays on Working while a command Grok started in the background runs. The turn ends after Grok's reply, and the thread wakes when the command finishes.
- **Sidebar logo.** Screen readers now read it as R3 instead of T3.
- **Sign-in and startup pages.** The pages that open in the browser for Codex sign-in, voice sign-in, and server startup now say R3 Code.
- **Project menu in right-to-left languages.** The "Add project" row now takes its text direction from its label.

## r3.0.1.10

### Changed

- **View options.** The menu stays one width, narrower than before. Shorter choices such as Manual and Created at fit. Last updated at and Last user message are cut off with an ellipsis.
- **Sidebar header.** View options, the project picker, and New thread have a little space between them.

### Fixed

- **View options and the project picker.** Opening one closes the other.

## r3.0.1.9

### Added

- **Paper links.** A Paper link in chat shows the Paper icon and opens in the Paper app.

### Changed

- **Project order.** View options includes Project order: Manual, Created at, or Last user message. Settings → General uses that same order. It is the same setting, so the sidebar, the project picker, and the command palette follow it.
- **Thread order.** View options names the thread sort Thread order. The choices are still Manual, Created at, and Last updated at, saved on this computer.
- **Project filter.** All projects is a command, and a line separates it from the project list. When it is the current filter, that row shows the same checked box as a selected project. The box is a mark: clicking the row still clears the filter and closes the menu. A project's checkbox shows when that project is selected, when its row is hovered or highlighted, and on touch. The checkbox adds or removes that project and leaves the menu open. Clicking the project name selects only that project and closes the menu. Enter does the same as the checkbox. Shift+Enter selects only the highlighted project and closes. Shift-click still adds or removes one project. When more than two projects are selected, the button stays square and adds a third tile showing how many more.

## r3.0.1.8

### Added

- **Provider order.** Settings → Providers → Provider order sets the order the model picker lists providers in: drag them, or use the arrow buttons. The order is saved on the host, so every R3 Code window and browser connected to it follows it. Providers you add later go at the end, and Reset to default goes back to T3 Code's order. A new thread still starts on the saved default model, or on T3 Code's built-in provider when none is saved. T3 Code's phone app keeps its default order.

### Changed

- **Claude model names.** The bundled model list names Opus 5.6 and Sonnet 5.6.

## r3.0.1.7

### Changed

- **Sidebar shortcuts.** Hovering View options or the project filter shows its shortcut, the same way New thread does.
- **Link icons come from DuckDuckGo.** Icons beside public links, and on preview tabs, are requested from DuckDuckGo instead of Google. A site with no icon shows DuckDuckGo's grey placeholder. Private links still use the generic globe.

## r3.0.1.6

### Added

- **Sidebar shortcuts.** `Cmd+Shift+O` (`Ctrl+Shift+O`) opens View options. `Cmd+Shift+P` (`Ctrl+Shift+P`) opens the project filter. Pin moves to `Cmd+Option+Shift+P` (`Ctrl+Alt+Shift+P`). A saved keybindings file keeps a chord you changed; the old default chords move on startup.

## r3.0.1.5

### Changed

- **Group by project.** A thread group whose active threads are all in one project now sits inside that project and looks like a group in Group by status, without the project icon on each thread. A group with threads from several projects stays above the projects. It moves into a project when its active threads there are the only ones left.
- **Group by project, Show more** counts only threads outside a group, so a group is never cut in half.
- **Dragging in Group by project.** A thread shifts right while the drop would put it in a group, and back left when it would not. Drop a thread on its project's heading to take it out of its group. A group stays in its project, and a grouped thread has to leave its group before you can move it to another project.

### Fixed

- **Group by project.** Project headings slide with the threads around them while you drag. A thread dropped in a group, or taken out of one, stays where you dropped it.

## r3.0.1.4

### Changed

- **Sidebar view menu.** Show is gone. Project icon, project name, and the agent icon follow Settings → Appearance. The menu keeps Group by, Sort by, and Row size.
- **Sort by** orders the threads in the sidebar: Manual, Created at, or Last updated at, on this computer. It no longer changes project order. Project order stays in Settings → General.
- **Group by project.** Manual sort orders the threads inside each project, and dragging a row rearranges them. Thread groups stay above the project folders. Pin, snooze, and settle work the same way they do under Group by status. A time sort keeps every thread group above the other threads.

### Fixed

- **Group by project.** Dragging a thread or a thread group no longer pulls the first thread in a project up over the project name.

## r3.0.1.3

### Changed

- **Sidebar view menu.** The menu no longer adds or removes rows. Row size is Full, Compact, or One line, and Show is project icon, project name, and agent icon. Choices that do not apply to the current grouping stay put and are greyed out. The working section toggle is no longer in this menu; it stays in Settings → General.

### Fixed

- **Project picker icon.** The project picker beside Search shows a folder icon, so it no longer looks like a second copy of the view menu's filter button.

## r3.0.1.2

### Added

- **Sidebar view menu.** The filter button beside Search groups threads by status or project, sorts projects, and shows or hides the working section, project icon, thread details, and a one-line collapsed card. Grouping, sort, the working section, and two-line project rows use the same settings as Settings. The other choices stay on this computer.

## r3.0.1.1

### Changed

- **No usage data.** R3 Code never sends product usage events or an install ID, whatever `T3CODE_TELEMETRY_ENABLED` says, and its builds include no relay connection tracing. Agent feedback (Labs) is hidden, since its reports went through the same channel. T3 Connect, sign-in, and update checks work as before. **Publish agent activity** still sends thread and project titles to the relay for phone notifications; it starts checked in Connect setup, and you can turn it off in Settings → Sharing & access. Coding agents you run (Claude Code, Codex, Grok Build, and others) keep their own telemetry settings.

## r3.0.1.0

The first R3 Code version, released on the T3 Code release after 0.1.14. Before it, R3 Code 0.1.14 used T3 Code's version.

### Added

- **Grok Build (Legacy).** Runs the `grok` CLI over ACP, the adapter T3 Code removed in [#46363](https://github.com/pingdotgg/t3code/pull/46363). Threads, settings, and usage from before the removal keep working. T3 Code's "Grok Build" (the Cursor SDK provider) is still there as well.
- **Updates from this repository.** The desktop app, the `t3` command, and the server update themselves from [R3 Code releases](https://github.com/raulgg/r3code/releases), so an update never swaps R3 Code back to T3 Code.
- **Its own name and icon.** The app is called R3 Code and has an R3 icon, so it is easy to tell apart from T3 Code. It reads and writes the same data as T3 Code, so it can replace T3 Code with your threads and settings intact.
- **Its own version.** R3 Code releases carry R3 Code's version after the T3 Code version, so fixes can ship between T3 Code releases and every R3 app and server updates to them.
