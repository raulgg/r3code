# R3 Code fork

R3 Code tracks [T3 Code](https://github.com/pingdotgg/t3code) `main` and adds one thing: **Grok Build (Legacy)**, the ACP adapter for the `grok` CLI that upstream removed in [#46363](https://github.com/pingdotgg/t3code/pull/46363) (upstream's "Grok Build" is the Cursor SDK provider).

Grok Build (Legacy) keeps the `grok` driver kind, so settings, threads, and `~/.grok` usage transcripts from before #46363 keep working.

## Syncing with upstream

```sh
git remote add upstream https://github.com/pingdotgg/t3code   # once
git fetch upstream
git merge upstream/main
vp i
(cd packages/provider-grok && vp run typecheck && vp run test)
vp run check:changed upstream/main
```

Merge rather than rebase so the fork's changes stay one reviewable diff against upstream (`git diff upstream/main`).

## Where the fork touches upstream

All adapter logic lives in `packages/provider-grok`, which upstream deleted, so merges never conflict there. When upstream changes a shared API, fix it inside the package (copy a helper locally instead of re-exporting it from a shared package).

The remaining edits are one-line registrations. If a merge conflicts in one of these files, keep upstream's version and add the Grok line back:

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

Upstream's retirement messages ("legacy Grok Build ACP integration was retired") are left untouched. They only appear when the `grok` driver isn't registered, which in this fork means a merge dropped the `builtInDrivers.ts` line.

Before each merge, list the incoming upstream commits that touch `"grok"`. Watch for new special cases that disable or hide the driver, and decide whether each one applies to the fork:

```sh
git log --oneline HEAD..upstream/main -G'"grok"'
```
