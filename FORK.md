# R3 Code fork

R3 Code tracks [T3 Code](https://github.com/pingdotgg/t3code) releases. [R3-CHANGELOG.md](R3-CHANGELOG.md) lists, by version, the features and fixes it adds. Add an entry under its Unreleased heading for every fork change users would notice. The release workflow gives that heading a version when it publishes. This file is for maintaining the fork.

The main addition is **Grok Build (Legacy)**, the ACP adapter for the `grok` CLI that upstream removed in [#46363](https://github.com/pingdotgg/t3code/pull/46363) (upstream's "Grok Build" is the Cursor SDK provider).

Grok Build (Legacy) keeps the `grok` driver kind, so settings, threads, and `~/.grok` usage transcripts from before #46363 keep working.

## Releases

`.github/workflows/r3-release.yml` checks hourly for a new upstream stable tag (`vX.Y.Z`). For each one it:

1. merges the tag into `main` with `.github/r3/merge-upstream.mjs`, checks that the fork's touchpoints survived the merge (`.github/r3/check-fork.sh`), runs the fork's typecheck and tests (`.github/r3/test-fork.sh`), and builds the R3 web app,
2. repeats that merge on a clean machine, pushes it, and applies R3 Code branding on a throwaway build commit (branch `r3-build`),
3. builds macOS arm64, Windows x64, and Linux x64 AppImage desktop apps plus CLI archives from that commit with upstream's `release-desktop.yml` on GitHub-hosted runners,
4. signs the macOS app with the fork's certificate (`.github/r3/resign-mac.sh`),
5. publishes release `vX.Y.Z-r3.A.B.C` on this repository, where the desktop app, CLI, and servers look for updates.

`merge-upstream.mjs` settles the conflicts a small fork edit causes: it takes upstream's version and puts the fork's lines back. It only does this when the edit is at most 3 lines and the upstream line it replaces is unchanged, so every line in the result is upstream's or already on `main`. It also rebuilds `pnpm-lock.yaml` from upstream's, and refuses any package or checksum upstream doesn't ship.

The merge runs twice because `R3_SYNC_TOKEN` can rewrite this repository. The first job installs packages and runs merged code without the token. The `push` job has the token, runs only git and the fork's own script, and pushes only if its merge is identical to the one that was checked. Never add a dependency install, a cache, or a build step to it.

Any other merge conflict or a failed check stops the run before anything is built or pushed; GitHub emails the failure. Resolve it locally (below), push `main`, and run the workflow again (it also retries every hour).

Secrets on this repository:

| Secret                                                           | Purpose                                                                                                                                                                |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `R3_MAC_CERT_P12`, `R3_MAC_CERT_PASSWORD`                        | macOS signing certificate (base64 `.p12`). Installed apps accept only updates signed by the same certificate, so never replace it without a manual reinstall plan.     |
| `R3_SYNC_TOKEN`                                                  | Only the `push` job uses it. Fine-grained PAT with Contents and Workflows write on this repository. `GITHUB_TOKEN` cannot push merges that change `.github/workflows`. |
| `R3_APPLE_API_KEY`, `R3_APPLE_API_KEY_ID`, `R3_APPLE_API_ISSUER` | Optional. With a Developer ID certificate in `R3_MAC_CERT_P12`, the macOS app is also notarized.                                                                       |

The certificate is self-signed, so the first macOS install needs `xattr -dr com.apple.quarantine "/Applications/R3 Code.app"`; updates after that install themselves. Windows shows a SmartScreen warning on first install.

`.github/workflows/r3-checks.yml` runs `check-fork.sh` on every PR. `test-fork.sh` and the R3 web build run where the stack gate allows; it skips them on a PR in the middle of a stack, and a `stack-ci:run` label forces them.

Upstream's own workflows are disabled on this repository; they need T3's runners and secrets.

## UI changes

R3 Code's UI changes live in `apps/web/r3/`, not in `apps/web/src`, so merges never conflict on them. A file at `apps/web/r3/overrides/<path>` replaces `apps/web/src/<path>` when the web app is built. Release builds do this for the desktop app and the web UI that R3 servers serve: `.github/r3/rebrand.mjs` points the web build at `apps/web/r3/vite.config.ts` on the build commit. The dev server uses the same config (`dev` and `dev:built` in `apps/web/package.json`). On `main`, `vp build` still builds upstream's UI.

- Import other app files through `~/`, not relative paths. Importing the replaced file itself gives upstream's version, so an override can wrap it.
- Type each export as `typeof Upstream.<name>` (see `T3Wordmark.tsx`), so the typecheck fails when upstream's API changes incompatibly. The release runs it before pushing a merge, and the PR check runs it where the stack gate allows.
- Write "T3 Code" in copy; branding renames it. Text that upstream doesn't have shows in English in every language.
- The build fails when a replaced file is moved, deleted, or no longer imported.
- A package import can be sent to a wrapper in this directory from `r3/vite.config.ts`. `@t3tools/shared/favicon` goes to `favicon.ts`, so chat and preview-tab icons come from DuckDuckGo. The wrapper imports the real module by a relative path and must not call upstream's `faviconUrlForOrigin`, or that Google URL stays in the bundle.
- View options sets project order with the same three choices as Settings → General (`sidebarProjectSortOrder`), in this order: Manual, Created at, and Last user message. The thread sort in that menu is named Thread order and uses the same order: Manual, Created at, and Last updated at. The menu stays one narrower width, and a long choice is cut off with an ellipsis. Opening it closes the project picker, and opening the project picker closes it.
- The R3 build hides the project-filter pill under Search. `projectFilterPill.ts` turns that condition false while compiling `Sidebar.tsx`. The file on main stays upstream's. When the condition moves, the build fails.
- `overrides/components/sidebar/SidebarProjectScopeMenu.tsx` is the project menu. The trigger uses `FolderIcon` and shows the `sidebar.projectFilter` shortcut. All projects is a command under a dividing line, with a checked box only while it is the current filter. A project checkbox adds or removes that project and leaves the menu open; it shows when the project is selected, the row is hovered or highlighted, and on touch. Clicking the name selects only that project and closes. Enter matches the checkbox. Shift+Enter selects only the highlighted project and closes. Shift-click still adds or removes one project. More than two selected projects adds a third tile with how many more, inside the same square button. `apps/web/src/components/sidebar/SidebarProjectScopeMenu.tsx` stays upstream's.

To see changes while working on them, run `vp dev --config r3/vite.config.ts` in `apps/web` and paste its Local URL into the desktop app's **View → Use Custom Frontend…** ([guide](docs/user/custom-frontends.md)). Restart it after adding an override.

After merging an upstream tag, check what upstream changed in the files you replaced, since nothing reports a fix you are missing:

```sh
(cd apps/web/r3/overrides && find . -type f) | sed 's|^\./|apps/web/src/|' | xargs git diff <old tag> <new tag> --
```

## Versions

A release version is the T3 Code version it is built on plus R3 Code's own `major.minor.patch`: `0.1.15-r3.0.1.2` is R3 `0.1.2` on T3 Code `0.1.15`. `packages/shared/src/r3Release.ts` holds the rules.

- A new upstream tag keeps R3's part when Unreleased has no notes (`0.1.15-r3.0.1.2` → `0.1.16-r3.0.1.2`). Updaters compare T3's part first, so it is still an update. Notes waiting under Unreleased bump the patch on that same release, unless the run asked for minor or major.
- R3's own changes: write them under Unreleased in [R3-CHANGELOG.md](R3-CHANGELOG.md) and push `main`. Run `gh workflow run r3-release.yml -f bump=patch` (or `minor`, `major`) to publish before the next upstream tag. The workflow renames Unreleased to that version. A bump with no notes under Unreleased fails.
- R3's part never goes down, and the workflow refuses a version that sorts below a published release. Never publish a plain `vX.Y.Z` again: semver ranks `0.1.15` above every `0.1.15-r3.*`.
- Official T3 Code clients ask R3 hosts for plain T3 versions. The server installs the newest R3 build of that T3 version instead (`apps/server/src/cloud/r3UpdateTarget.ts`). T3's phone app offers such an update after its "Check for updates", because it ranks `0.1.15` above `0.1.15-r3.*`.

## Branding

Release builds are named R3 Code and carry the R3 mark, as upstream's [TRADEMARK.md](TRADEMARK.md) asks of forks that distribute builds. `main` keeps upstream's T3 Code name and production icons, so merges never conflict on them; `.github/r3/rebrand.mjs` applies the branding at build time:

- replaces "T3 Code" with "R3 Code" in the web, desktop, and client-runtime source and on the browser pages the server shows (Codex sign-in, voice sign-in, startup), re-keying the translation catalogs so other languages keep their translations,
- replaces the T3 mark with the R3 mark (`.github/r3/brand-source/r3-mark.txt`, the same Montserrat Bold as upstream's mark),
- drops "(Beta)" from the app name and names the installers `R3-Code-*`,
- copies the rendered icons from `.github/r3/brand/` over `assets/prod/`.

It fails the build when an upstream change moves one of its targets; update the script, not `main`. Other server-authored messages, agent-facing text, T3 Connect, the `t3` CLI, and `t3code://` links keep T3's names. To see the branding locally, run `node .github/r3/rebrand.mjs` in a scratch worktree after `vp i`; don't commit the result.

The icons in `.github/r3/brand/` are rendered from `.github/r3/brand-source/r3-app-icon.icon`. If upstream redesigns its icon, edit that project, run upstream's `vp run icons:export` against it, and export the macOS PNG from Icon Composer (macOS pre-Tahoe, Default, 1024pt, 1×).

The dev and nightly icons are R3's on `main` itself: `assets/dev/`, `assets/nightly/`, and the dev copies in `apps/web/public/`. If a merge conflicts there, keep the fork's files. After an upstream redesign, put the R3 mark in that project's `text.svg`, run `vp run icons:export`, then `git restore assets/prod`, which the export also re-renders.

## Syncing with upstream by hand

```sh
git remote add upstream https://github.com/pingdotgg/t3code   # once
git config remote.origin.tagOpt --no-tags                     # once: R3 release tags reuse upstream tag names
git fetch upstream --tags
node .github/r3/merge-upstream.mjs merge vX.Y.Z
node .github/r3/merge-upstream.mjs lockfile
vp i
bash .github/r3/check-fork.sh
bash .github/r3/test-fork.sh
vp run check:changed HEAD^1
```

If the script stops on a conflict it can't settle, it undoes the merge. Run `git merge vX.Y.Z` instead, keep the fork's `README.md`, take upstream's `pnpm-lock.yaml`, and commit before running `lockfile`.

Merge rather than rebase so the fork's changes stay one reviewable diff against upstream (`git diff vX.Y.Z`).

## Where the fork touches upstream

All adapter logic lives in `packages/provider-grok`, which upstream deleted, so merges never conflict there. When upstream changes a shared API, fix it inside the package (copy a helper locally instead of re-exporting it from a shared package). The release automation and PR checks live in fork-only files: `.github/workflows/r3-release.yml`, `.github/workflows/r3-checks.yml`, and `.github/r3/`. `README.md` is the fork's own and `merge-upstream.mjs` keeps it; `R3-CHANGELOG.md` and this file don't exist upstream.

R3 Code sends no product usage data. `server.ts` imports `AnalyticsService` from the fork-only `apps/server/src/telemetry/r3NoAnalytics.ts`, a no-op, so upstream's real service (which creates the install ID and posts to `ingest.t3.codes`) stays in the tree but is never built. Agent feedback is hidden as well, since its reports went through that service. Relay client tracing needs credentials that `release-desktop.yml` loads only when `relay_client_tracing` is true, and this workflow passes false.

`.github/r3/check-fork.sh` guards this. It fails the release and the PR check when `server.ts` imports the real service again, when anything else builds it, when a tracking host, key or SDK dependency shows up, or when a file outside its allowlist reads the telemetry opt-outs (`DO_NOT_TRACK`, `T3CODE_TELEMETRY_ENABLED`, `isDoNotTrackSet`, `isRelayTracingEnabled`), since upstream's trackers all honor them. The bundle job also fails if a relay tracing destination is baked into the bundle. When a guard fails, read the code it names: if it sends usage data, route it through `r3NoAnalytics.ts` or switch it off in the fork; if it doesn't, add its path to the allowlist in that script.

Provider order lives in the fork-only files `apps/web/src/providerOrder.ts` and `apps/web/src/components/settings/ProviderOrderDialog.tsx`. The picker, the @ menu, and Settings → Providers follow it. Selection and new threads do not.

The remaining edits are a line or two each. `merge-upstream.mjs` puts them back when a merge conflicts. If it can't, keep upstream's version and add the fork's line back:

| File                                                                                                                                                              | Fork change                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/model.ts`                                                                                                                                 | `grok` display name "Grok Build (Legacy)" and default model `grok-build`                                                                                                                                                                                                                          |
| `packages/contracts/src/settings.ts`                                                                                                                              | `grok` in `DEFAULT_DISABLED_PROVIDER_DRIVERS`; no forced `grok` disable in `resolveProviderInstanceEnabled` / `resolveProjectProviderInstanceEnabled`. `providerOrder` in `ServerSettings` and `ServerSettingsPatch`. `SidebarProjectSortOrder` literals are `manual`, `created_at`, `updated_at` |
| `apps/server/src/provider/builtInDrivers.ts`                                                                                                                      | `GrokDriver` in `BUILT_IN_DRIVERS` (not in the usage drivers: `UsageService` already reads Grok transcripts)                                                                                                                                                                                      |
| `apps/server/src/provider/providerStatusCache.ts`                                                                                                                 | `grok` in `BUILT_IN_DRIVER_ORDER`                                                                                                                                                                                                                                                                 |
| `packages/client-runtime/src/providerClients.ts`                                                                                                                  | `grokClient` in the registry (web and mobile)                                                                                                                                                                                                                                                     |
| `packages/client-runtime/src/providerInstanceSettings.ts`                                                                                                         | `isProviderSwitchFixed` is always false, so the Grok enable switch stays unlocked                                                                                                                                                                                                                 |
| `packages/provider-acp/src/server/adapter.ts`, `packages/provider-acp/src/server/AcpSessionRuntime.ts`                                                            | Grok Legacy hooks the 0.1.18 ACP adapter dropped: cancel and initialize `_meta`, replay-idle session load, ask-user, plans, context usage, and background wakes                                                                                                                                   |
| `packages/provider-acp/src/server/runtimeModel.ts`                                                                                                                | session-load gate records replay activity so a quiet Grok replay can settle                                                                                                                                                                                                                       |
| `apps/web/r3/tsconfig.json`                                                                                                                                       | lib is ES2024 so the UI override check can see `Map.groupBy` in shared code the web project still types as ES2023                                                                                                                                                                                 |
| `apps/server/package.json`, `packages/client-runtime/package.json`                                                                                                | `@t3tools/provider-grok` dependency                                                                                                                                                                                                                                                               |
| `apps/mobile/scripts/sync-context-chip-icons.mjs`, `apps/mobile/src/lib/contextChipIcons.generated.ts`, `apps/mobile/assets/context-chip-icons/provider-grok.png` | mobile chip icon                                                                                                                                                                                                                                                                                  |
| `scripts/knip-check.ts`, `scripts/release-smoke.ts`                                                                                                               | workspace lists                                                                                                                                                                                                                                                                                   |
| `knip.jsonc`                                                                                                                                                      | skips `apps/web/r3/` in the unused-file check                                                                                                                                                                                                                                                     |
| `packages/shared/src/cliRelease.ts`                                                                                                                               | `CLI_RELEASE_REPOSITORY` is this repository (CLI and server self-update, release links)                                                                                                                                                                                                           |
| `scripts/build-desktop-artifact.ts`                                                                                                                               | desktop update feed falls back to `CLI_RELEASE_REPOSITORY`                                                                                                                                                                                                                                        |
| `apps/desktop/src/app/DesktopStartupRecovery.ts`                                                                                                                  | startup-recovery link uses `CLI_RELEASES_PAGE_URL`                                                                                                                                                                                                                                                |
| `apps/server/src/cli/update.test.ts`, `apps/mobile/src/features/settings/environment-maintenance.test.ts`                                                         | expected release URLs                                                                                                                                                                                                                                                                             |
| `packages/shared/package.json`                                                                                                                                    | `./r3Release` export                                                                                                                                                                                                                                                                              |
| `apps/web/src/versionSkew.ts`                                                                                                                                     | R3 releases compare their full version, so fix releases count as updates                                                                                                                                                                                                                          |
| `packages/contracts/src/keybindings.ts`                                                                                                                           | `sidebar.projectFilter` and `sidebar.viewOptions` command ids, inserted after `sidebar.toggle`                                                                                                                                                                                                    |
| `packages/shared/src/keybindings.ts`                                                                                                                              | `mod+shift+o` opens the view menu, `mod+shift+p` opens the project filter, and pin is `mod+alt+shift+p`. This changes `KEYBINDINGS_DEFAULTS_DIGEST`. An upstream T3 server that reads the saved file treats the two new commands as invalid entries and then skips its startup default sync       |
| `apps/server/src/keybindings.ts`, `apps/server/src/keybindings.test.ts`                                                                                           | late defaults move a saved `mod+shift+o` New thread rule and a saved `mod+shift+p` Pin rule. A customized chord is left alone                                                                                                                                                                     |
| `apps/web/src/components/sidebar/folderThreadLayout.ts`, `apps/web/src/components/Sidebar.tsx`                                                                    | project folders call `folderThreadLayout`. The R3 override nests thread groups in their project and turns Manual dragging back on                                                                                                                                                                 |
| `folderDrag.ts` (new), `Sidebar{,.logic,.drag}.ts*`, `sidebar/Sidebar{ListMarkers,ProjectFolderHeader,ThreadGroup,ThreadRow}.tsx`                                 | a folder drag resolves inside one project, its headers slide as list markers, and nested groups start further in                                                                                                                                                                                  |
| `apps/web/src/components/sidebar/updateEverything.logic.ts`                                                                                                       | Update everything ignores npm's `t3` (T3 Code) in R3 builds                                                                                                                                                                                                                                       |
| `apps/server/src/cloud/selfUpdate.ts`                                                                                                                             | plain T3 update requests go through `r3UpdateTarget.ts`                                                                                                                                                                                                                                           |
| `apps/server/src/server.ts`                                                                                                                                       | `AnalyticsService` is imported from `telemetry/r3NoAnalytics.ts`                                                                                                                                                                                                                                  |
| `apps/web/src/state/managedPolicy.ts`                                                                                                                             | the usage-data notice says R3 Code turned it off                                                                                                                                                                                                                                                  |
| `apps/server/src/environment/ServerEnvironment.ts`                                                                                                                | `agentFeedback` capability is `false`                                                                                                                                                                                                                                                             |
| `apps/server/src/policy/ManagedPolicy.ts`                                                                                                                         | settings are wrapped with `r3ManagedSettings.ts`, so the agent feedback mode reads Off (the stored setting is kept)                                                                                                                                                                               |
| `apps/web/src/components/chat/ProviderModelPicker.tsx`                                                                                                            | picker lists follow `orderProviderInstancesForDisplay`; selection does not                                                                                                                                                                                                                        |
| `apps/web/src/components/chat/ChatComposer.tsx`                                                                                                                   | `@` model menu follows `orderProviderInstancesForDisplay`                                                                                                                                                                                                                                         |
| `apps/web/src/components/settings/ProviderSettingsPanel.tsx`                                                                                                      | rows sorted by `byProviderOrder`; `ProviderOrderButton` in the header                                                                                                                                                                                                                             |
| `apps/web/src/i18n/translations/*.json`                                                                                                                           | provider-order copy, appended. On a conflict, take upstream's file and append the three keys again                                                                                                                                                                                                |

The Welcome page can show a remote environment's usage-data notice. For a remote upstream T3 Code host it also says R3 Code turned off product usage data, which is wrong for that host. Fixing it needs the host's version in `TelemetryNotice`, more upstream lines for a rare case, so it is left as is.

Upstream's retirement messages ("legacy Grok Build ACP integration was retired") are left untouched. They only appear when the `grok` driver isn't registered, which in this fork means a merge dropped the `builtInDrivers.ts` line.

Each release run lists the merged upstream commits that touch `"grok"` in its summary. Watch for new special cases that disable or hide the driver, and decide whether each one applies to the fork.
