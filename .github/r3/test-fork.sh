#!/usr/bin/env bash
# Fork-only (see FORK.md): the fork's typecheck and tests, for releases and PRs.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

# What a re-applied fork edit relies on. Upstream's packages have no typecheck task;
# `vp run --filter` skips those without failing.
vp exec effect-tsgo vp check --no-fmt --no-lint apps/server apps/web apps/desktop packages scripts
vp run --filter @t3tools/provider-grok test
(cd apps/server && vp test run replays/Grok.replay.test.ts)
(cd packages/shared && vp test run src/r3Release.test.ts)
node --test .github/r3/stamp-changelog.test.mjs
(cd apps/web && vp test run src/providerOrder.test.ts)
(cd apps/web && vp exec effect-tsgo tsrs --noEmit -p r3)
(cd apps/web && vp test run --config r3/vite.config.ts r3/favicon.test.ts r3/paperUrl.test.ts r3/projectFilterPill.test.ts r3/sidebar/viewLayout.test.ts r3/sidebar/viewPreferences.test.ts r3/sidebar/threadOrder.test.ts r3/sidebar/folderThreads.test.ts r3/sidebar/folderDrag.test.ts r3/sidebar/sidebarMenuShortcut.test.ts r3/sidebar/headerPanels.test.ts)
