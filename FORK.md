# R3 Code fork

This file is for maintaining the fork.

Grok Build (Legacy), `packages/provider-grok`.

## Releases

Installed apps accept only updates signed by the same certificate (`R3_MAC_CERT_P12`), so never replace it without a manual reinstall plan.

`release-desktop.yml` stays enabled. The release calls it. `sign-audio-cpp.yml` is enabled, and its job runs only when `github.repository` is `pingdotgg/t3code`. Every other upstream workflow is disabled in the GitHub UI. A new workflow file from a merge arrives enabled.

`.github/workflows/r3-checks.yml` runs `check-fork.sh` on every PR. On a PR in the middle of a stack it skips `test-fork.sh` and the R3 web build. A `stack-ci:run` label forces them.

## UI changes

Write "T3 Code" in copy. Branding renames it.

- Overrides, `apps/web/r3/vite.config.ts`
- View menu, `apps/web/r3/sidebar/SidebarViewMenu.tsx`
- View menu and the project picker close each other, `apps/web/r3/sidebar/headerPanels.ts`
- Project menu, `apps/web/r3/overrides/components/sidebar/SidebarProjectScopeMenu.tsx`. Leave `apps/web/src/components/sidebar/SidebarProjectScopeMenu.tsx` untouched.
- Project-filter pill, `apps/web/r3/projectFilterPill.ts`
- Link icons, `apps/web/r3/favicon.ts`
- Provider order, `apps/web/r3/providerOrder.ts`
- Settings → Providers row order, `apps/web/r3/providerInstanceSettings.ts`

After merging an upstream tag, check what upstream changed in the files you replaced, since nothing reports a fix you are missing:

```sh
(cd apps/web/r3/overrides && find . -type f) | sed 's|^\./|apps/web/src/|' | xargs git diff <old tag> <new tag> --
```

## Versions

Version rules, `packages/shared/src/r3Release.ts`.

Never publish a plain `vX.Y.Z` again.

## Branding

Branding, `.github/r3/rebrand.mjs`.

Do not extend it to other server-authored messages, agent-facing text, T3 Connect, the `t3` CLI, or `t3code://` links.

To see the branding locally, run `node .github/r3/rebrand.mjs` in a scratch worktree after `vp i`. Don't commit the result.

The icons in `.github/r3/brand/` are rendered from `.github/r3/brand-source/r3-app-icon.icon`. If upstream redesigns its icon, edit that project, run upstream's `vp run icons:export` against it, and export the macOS PNG from Icon Composer (macOS pre-Tahoe, Default, 1024pt, 1×).

Dev and nightly icons are R3's on `main`. `merge-upstream.mjs` keeps the paths in `FORK_ICONS`. If upstream adds, deletes, or renames one, keep the fork's by hand and add the new path there. After an upstream redesign, put the R3 mark in that project's `text.svg`, run `vp run icons:export`, then `git restore assets/prod`.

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

When `merge-upstream.mjs` stops on a conflict it can't settle, run `git merge vX.Y.Z` instead, keep the fork's `README.md`, take upstream's `pnpm-lock.yaml`, and commit before running `lockfile`.

Keep the `chore: merge upstream v` merge. `check-fork.sh` compares `packages/provider-acp` with that commit's second parent, and `git diff vX.Y.Z` is the fork's whole change.

## Where the fork touches upstream

When upstream changes a shared API, fix it inside `packages/provider-grok`. Copy a helper locally instead of re-exporting it from a shared package.

Grok dialect, `packages/provider-grok/src/server/grokDialect.ts`.

Grok replays, `apps/server/replays/Grok.replay.test.ts`, `apps/server/src/orchestration-v2/Adapters/GrokAdapter.testkit.ts`, `apps/server/testkit/fixtures/grok.ts`, `apps/server/testkit/fixtures/grok_*/`.

- Grok display name, `packages/contracts/src/model.ts`. Default model `grok-build`.
- `grok` stays off by default, and `resolveProviderInstanceEnabled` / `resolveProjectProviderInstanceEnabled` do not force it off, `packages/contracts/src/settings.ts`
- Grok driver, `apps/server/src/provider/builtInDrivers.ts`. `BUILT_IN_USAGE_DRIVERS` omits `GrokDriver` because usage already reads Grok transcripts.
- `grok` in `BUILT_IN_DRIVER_ORDER`, `apps/server/src/provider/providerStatusCache.ts`
- Client registry, `packages/client-runtime/src/providerClients.ts`
- Enable switch, `packages/client-runtime/src/providerInstanceSettings.ts`
- `@t3tools/provider-grok`, `apps/server/package.json`, `packages/client-runtime/package.json`
- Workspace lists, `scripts/knip-check.ts`, `scripts/release-smoke.ts`, `knip.jsonc`
- Release repository, `packages/shared/src/cliRelease.ts`
- Desktop update feed, `scripts/build-desktop-artifact.ts`
- Expected release URLs, `apps/server/src/cli/update.test.ts`, `apps/mobile/src/features/settings/environment-maintenance.test.ts`
- `./r3Release` export, `packages/shared/package.json`
- Version compare, `apps/web/src/versionSkew.ts`
- Command ids, `packages/contracts/src/keybindings.ts`
- Default chords, `packages/shared/src/keybindings.ts`. An upstream T3 server that reads the saved file treats `sidebar.viewOptions` and `sidebar.projectFilter` as invalid entries and then skips its startup default sync.
- Late defaults, `apps/server/src/keybindings.ts`, `apps/server/src/r3Keybindings.ts`
- Project folders, `apps/web/src/components/Sidebar.tsx`, `apps/web/src/components/sidebar/folderThreadLayout.ts`
- Folder drag, `apps/web/src/components/sidebar/folderDrag.ts`, `apps/web/src/components/Sidebar.drag.ts`, `apps/web/src/components/Sidebar.logic.ts`, `apps/web/src/components/sidebar/SidebarListMarkers.tsx`, `apps/web/src/components/sidebar/SidebarProjectFolderHeader.tsx`, `apps/web/src/components/sidebar/SidebarThreadGroup.tsx`, `apps/web/src/components/sidebar/SidebarThreadRow.tsx`
- Update everything, `apps/web/src/components/sidebar/updateEverything.logic.ts`
- Plain T3 update requests, `apps/server/src/cloud/selfUpdate.ts`, `apps/server/src/cloud/r3UpdateTarget.ts`
- No product analytics, `apps/server/src/server.ts`, `apps/server/src/telemetry/r3NoAnalytics.ts`
- Usage-data notice, `apps/web/src/state/managedPolicy.ts`
- Agent feedback capability, `apps/server/src/environment/ServerEnvironment.ts`
- Agent feedback mode, `apps/server/src/policy/ManagedPolicy.ts`, `apps/server/src/policy/r3ManagedSettings.ts`
- Dev server, `apps/web/package.json`. `dev` and `dev:built` use `--config r3/vite.config.ts`. `build` is `vp build`.

The Welcome page can show a remote environment's usage-data notice. For a remote upstream T3 Code host it also says R3 Code turned off product usage data, which is wrong for that host. Fixing it needs the host's version in `TelemetryNotice`, more upstream lines for a rare case, so it is left as is.

Upstream's retirement messages ("legacy Grok Build ACP integration was retired") are left untouched. They only appear when the `grok` driver isn't registered, which in this fork means a merge dropped the `builtInDrivers.ts` line.
