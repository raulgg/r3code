# R3 Code fork

R3 Code tracks [T3 Code](https://github.com/pingdotgg/t3code) releases and adds one thing: **Grok Build (Legacy)**, the ACP adapter for the `grok` CLI that upstream removed in [#46363](https://github.com/pingdotgg/t3code/pull/46363) (upstream's "Grok Build" is the Cursor SDK provider).

Grok Build (Legacy) keeps the `grok` driver kind, so settings, threads, and `~/.grok` usage transcripts from before #46363 keep working.

## Releases

`.github/workflows/r3-release.yml` checks hourly for a new upstream stable tag (`vX.Y.Z`). For each one it:

1. merges the tag into `main` and checks that the fork's touchpoints survived the merge,
2. builds macOS arm64, Windows x64, and Linux x64 AppImage desktop apps plus CLI archives with upstream's `release-desktop.yml` on GitHub-hosted runners,
3. signs the macOS app with the fork's certificate (`.github/r3/resign-mac.sh`),
4. publishes release `vX.Y.Z` on this repository, where the desktop app, CLI, and servers look for updates.

A merge conflict or failed check stops the run before anything is built or pushed; GitHub emails the failure. Resolve it locally (below), push `main`, and run the workflow again (it also retries every hour).

Secrets on this repository:

| Secret                                                           | Purpose                                                                                                                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `R3_MAC_CERT_P12`, `R3_MAC_CERT_PASSWORD`                        | macOS signing certificate (base64 `.p12`). Installed apps accept only updates signed by the same certificate, so never replace it without a manual reinstall plan. |
| `R3_SYNC_TOKEN`                                                  | Fine-grained PAT with Contents and Workflows write on this repository. `GITHUB_TOKEN` cannot push merges that change `.github/workflows`.                          |
| `R3_APPLE_API_KEY`, `R3_APPLE_API_KEY_ID`, `R3_APPLE_API_ISSUER` | Optional. With a Developer ID certificate in `R3_MAC_CERT_P12`, the macOS app is also notarized.                                                                   |

The certificate is self-signed, so the first macOS install needs `xattr -dr com.apple.quarantine "/Applications/T3 Code (Beta).app"`; updates after that install themselves. Windows shows a SmartScreen warning on first install.

Upstream's own workflows are disabled on this repository; they need T3's runners and secrets.

## Syncing with upstream by hand

```sh
git remote add upstream https://github.com/pingdotgg/t3code   # once
git config remote.origin.tagOpt --no-tags                     # once: R3 release tags reuse upstream tag names
git fetch upstream --tags
git merge vX.Y.Z
vp i
(cd packages/provider-grok && vp run typecheck && vp run test)
vp run check:changed HEAD^1
```

Merge rather than rebase so the fork's changes stay one reviewable diff against upstream (`git diff vX.Y.Z`).

## Where the fork touches upstream

All adapter logic lives in `packages/provider-grok`, which upstream deleted, so merges never conflict there. When upstream changes a shared API, fix it inside the package (copy a helper locally instead of re-exporting it from a shared package). The release automation lives in fork-only files: `.github/workflows/r3-release.yml` and `.github/r3/`.

The remaining edits are one-line changes. If a merge conflicts in one of these files, keep upstream's version and add the fork's line back:

| File                                                                                                                                                              | Fork change                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/model.ts`                                                                                                                                 | `grok` display name "Grok Build (Legacy)" and default model `grok-build`                                                                              |
| `packages/contracts/src/settings.ts`                                                                                                                              | `grok` in `DEFAULT_DISABLED_PROVIDER_DRIVERS`; no forced `grok` disable in `resolveProviderInstanceEnabled` / `resolveProjectProviderInstanceEnabled` |
| `apps/server/src/provider/builtInDrivers.ts`                                                                                                                      | `GrokDriver` in `BUILT_IN_DRIVERS` (not in the usage drivers: `UsageService` already reads Grok transcripts)                                          |
| `apps/server/src/provider/providerStatusCache.ts`                                                                                                                 | `grok` in `BUILT_IN_DRIVER_ORDER`                                                                                                                     |
| `packages/client-runtime/src/providerClients.ts`                                                                                                                  | `grokClient` in the registry (web and mobile)                                                                                                         |
| `apps/web/src/components/settings/ProviderInstanceCard.tsx`                                                                                                       | enable switch not locked for `grok`                                                                                                                   |
| `apps/server/package.json`, `packages/client-runtime/package.json`                                                                                                | `@t3tools/provider-grok` dependency                                                                                                                   |
| `apps/mobile/scripts/sync-context-chip-icons.mjs`, `apps/mobile/src/lib/contextChipIcons.generated.ts`, `apps/mobile/assets/context-chip-icons/provider-grok.png` | mobile chip icon                                                                                                                                      |
| `scripts/knip-check.ts`, `scripts/release-smoke.ts`                                                                                                               | workspace lists                                                                                                                                       |
| `packages/shared/src/cliRelease.ts`                                                                                                                               | `CLI_RELEASE_REPOSITORY` is this repository (CLI and server self-update, release links)                                                               |
| `scripts/build-desktop-artifact.ts`                                                                                                                               | desktop update feed falls back to `CLI_RELEASE_REPOSITORY`                                                                                            |
| `apps/desktop/src/app/DesktopStartupRecovery.ts`                                                                                                                  | startup-recovery link uses `CLI_RELEASES_PAGE_URL`                                                                                                    |
| `apps/server/src/cli/update.test.ts`, `apps/mobile/src/features/settings/environment-maintenance.test.ts`                                                         | expected release URLs                                                                                                                                 |

Upstream's retirement messages ("legacy Grok Build ACP integration was retired") are left untouched. They only appear when the `grok` driver isn't registered, which in this fork means a merge dropped the `builtInDrivers.ts` line.

Each release run lists the merged upstream commits that touch `"grok"` in its summary. Watch for new special cases that disable or hide the driver, and decide whether each one applies to the fork.
