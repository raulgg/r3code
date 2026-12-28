#!/usr/bin/env bash
# Fork-only (see FORK.md): fails when a merge or change drops one of R3 Code's edits
# to upstream files or brings usage tracking back.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
GITHUB_REPOSITORY="${GITHUB_REPOSITORY:-raulgg/r3code}"
failed=0
require() {
  if ! grep -qF -- "$2" "$1"; then
    echo "::error file=$1::$3"
    failed=1
  fi
}
require apps/server/src/provider/builtInDrivers.ts GrokDriver "GrokDriver is no longer in BUILT_IN_DRIVERS."
require packages/client-runtime/src/providerClients.ts grokClient "grokClient is no longer in the client registry."
require packages/contracts/src/model.ts '"Grok Build (Legacy)"' "The Grok Build (Legacy) display name is gone."
require packages/client-runtime/src/providerInstanceSettings.ts 'isProviderSwitchFixed = (_driver: string): boolean => false' "The Grok enable switch is locked again."
# Grok runs on upstream's ACP adapter as shipped; Grok's quirks belong in provider-grok.
upstream_merge="$(git log -1 --merges --format=%H --grep='^chore: merge upstream v')"
if [[ -z "$upstream_merge" ]]; then
  echo "::error::No 'chore: merge upstream v' merge commit in this history, so packages/provider-acp can't be compared with upstream. Fetch full history."
  failed=1
elif ! git diff --quiet "$upstream_merge^2" -- packages/provider-acp ||
  [[ -n "$(git ls-files --others --exclude-standard -- packages/provider-acp)" ]]; then
  echo "::error file=packages/provider-acp::packages/provider-acp differs from upstream $(git describe --tags --exact-match "$upstream_merge^2" 2>/dev/null || git rev-parse --short "$upstream_merge^2"). Keep it upstream's and handle Grok in packages/provider-grok (grokDialect.ts)."
  failed=1
fi
require packages/shared/src/cliRelease.ts "CLI_RELEASE_REPOSITORY = \"$GITHUB_REPOSITORY\"" "Updates no longer point at $GITHUB_REPOSITORY."
require scripts/build-desktop-artifact.ts CLI_RELEASE_REPOSITORY "The desktop update feed fallback is gone."
require README.md "R3 Code" "README.md is upstream's again."
require packages/shared/package.json '"./r3Release"' "The @t3tools/shared/r3Release export is gone."
require apps/web/src/versionSkew.ts isR3Version "Version mismatch no longer compares R3 releases."
require apps/web/src/components/ui/combobox.tsx 'data-slot="combobox-trigger"' "The project filter shortcut clicks button[data-slot=combobox-trigger]; that attribute was renamed."
require packages/contracts/src/keybindings.ts '"sidebar.projectFilter"' "sidebar.projectFilter was dropped from the keybinding commands."
require packages/contracts/src/keybindings.ts '"sidebar.viewOptions"' "sidebar.viewOptions was dropped from the keybinding commands."
require packages/shared/src/keybindings.ts 'command: "sidebar.viewOptions"' "mod+shift+o no longer opens the sidebar view menu."
require packages/shared/src/keybindings.ts 'command: "sidebar.projectFilter"' "mod+shift+p no longer opens the project filter."
require packages/shared/src/keybindings.ts '{ key: "mod+alt+shift+p", command: "thread.pin", when: "!terminalFocus" }' "Pin is no longer mod+alt+shift+p."
require apps/server/src/keybindings.ts 'id: "sidebar.viewOptions:mod+shift+o"' "Saved mod+shift+o New thread bindings no longer become the view menu."
require apps/server/src/keybindings.ts 'id: "sidebar.projectFilter:mod+shift+p"' "Saved mod+shift+p Pin bindings no longer become the project filter."
require apps/web/src/components/Sidebar.tsx '{scopedProjectGroups.length > 0 && !showEmptyState ? (' "The project-filter pill condition moved; update the R3 hide."
require apps/web/src/components/Sidebar.tsx 'from "./sidebar/folderThreadLayout"' "Sidebar no longer asks folderThreadLayout how project folders present threads."
require apps/web/src/components/Sidebar.tsx 'resolveFolderDrop(' "Folder drags no longer resolve inside one project; grouped threads can leave their group unseen."
require apps/web/src/components/sidebar/updateEverything.logic.ts isR3Version "Update everything follows npm instead of R3 releases."
require apps/server/src/cloud/selfUpdate.ts resolveR3UpdateTarget "Plain T3 update requests no longer map to R3 releases."

# No telemetry. A false positive here: add the path to the allowlist in .github/r3/check-fork.sh.
require apps/server/src/server.ts 'import * as AnalyticsService from "./telemetry/r3NoAnalytics.ts"' "server.ts builds upstream's analytics service again; import it from ./telemetry/r3NoAnalytics.ts."
if git grep -n 'telemetry/AnalyticsService' -- apps/server/src/server.ts; then
  echo "::error file=apps/server/src/server.ts::server.ts imports the real analytics module; point it at r3NoAnalytics.ts."
  failed=1
fi
# Anything else that builds the real service (today: only AnalyticsService.ts itself).
if git grep -nE '(^|[^A-Za-z0-9_])Analytics(Service)?\.(layer|make)([^A-Za-z0-9_]|$)|Layer\.(effect|scoped)\( *[A-Za-z.]*AnalyticsService([^A-Za-z0-9_]|$)' \
  -- apps packages ':!*.test.ts' ':!*.test.tsx' ':!apps/server/src/server.ts' ':!apps/server/src/telemetry/AnalyticsService.ts' ':!apps/server/src/telemetry/r3NoAnalytics.ts'; then
  echo "::error::Upstream builds AnalyticsService outside server.ts (above); route it through r3NoAnalytics.ts, or exclude the file here if it is not a sender."
  failed=1
fi
# Known tracking hosts and keys. Allowed: the real (unbuilt) service and a doc comment.
senders="$(git grep -lE 'ingest\.t3\.codes|phc_[A-Za-z0-9]{20,}|posthog\.com|axiom\.co|sentry\.io' \
  -- apps packages ':!apps/marketing' ':!apps/mobile' ':!apps/mobile-nitro' ':!*.test.*' ':!*.md' \
  | grep -vxE 'apps/server/src/telemetry/AnalyticsService\.ts|apps/server/src/mcp/McpServerIcons\.ts' || true)"
if [[ -n "$senders" ]]; then
  echo "::error::Tracking host or key in: ${senders//$'\n'/ }. If it sends nothing, add it to the allowlist in .github/r3/check-fork.sh."
  failed=1
fi
if git grep -nE '"(posthog[a-z-]*|@posthog/[a-z-]+|@sentry/[a-z-]+|mixpanel[a-z-]*|@amplitude/[a-z-]+|@segment/[a-z-]+|@datadog/[a-z-]+|@bugsnag/[a-z-]+|@axiomhq/[a-z-]+|@vercel/analytics)"' \
  -- 'apps/*/package.json' 'packages/*/package.json' ':!apps/marketing/package.json' ':!apps/mobile/package.json' ':!apps/mobile-nitro/package.json'; then
  echo "::error::A tracking SDK is a dependency (above). Remove it or keep it out of shipped code."
  failed=1
fi
# Upstream's trackers all honor these opt-outs, so a new reader is likely a new tracker.
opt_out_readers=(
  apps/desktop/src/backend/DesktopBackendConfiguration.ts
  apps/desktop/src/ipc/methods/window.ts
  apps/desktop/src/shell/DesktopShellEnvironment.ts
  apps/server/src/cloud/publicConfig.ts
  apps/server/src/cloud/relayTracing.ts
  apps/server/src/telemetry/AnalyticsService.ts
  # 0.1.18 names DO_NOT_TRACK in comments and the lock-detail schema. None read it or send.
  apps/web/src/components/settings/TelemetrySettings.tsx
  apps/web/src/lib/telemetryFleet.ts
  packages/contracts/src/resourceTelemetry.ts
  packages/contracts/src/server.ts
  packages/shared/src/otelEnvironment.ts
  scripts/dev-runner.ts
  scripts/smoke-cli-archive.ts
  scripts/smoke-desktop-app.ts
)
readers="$(git grep -lE 'isDoNotTrackSet|isRelayTracingEnabled|T3CODE_TELEMETRY_ENABLED|DO_NOT_TRACK' \
  -- apps packages scripts ':!apps/marketing' ':!apps/mobile' ':!apps/mobile-nitro' ':!*.test.*' ':!*.md' \
  | grep -vxF "${opt_out_readers[@]/#/-e}" || true)"
if [[ -n "$readers" ]]; then
  echo "::error::New code reads telemetry opt-outs (possible new tracker): ${readers//$'\n'/ }. Review it, then add it to opt_out_readers in .github/r3/check-fork.sh."
  failed=1
fi
# Relay tracing credentials load only behind this input, which r3-release.yml sets to false.
require .github/workflows/release-desktop.yml "if: inputs.relay_client_tracing" "release-desktop.yml no longer gates relay tracing on its input."
require apps/web/src/state/managedPolicy.ts '"R3 Code"' "The usage-data notice says T3 Code collects data again."
require apps/server/src/environment/ServerEnvironment.ts 'agentFeedback: false' "Agent feedback is offered again; its reports can't reach anyone in R3."
require apps/server/src/policy/ManagedPolicy.ts r3ManagedSettings "Agent feedback mode is no longer forced off."
require packages/contracts/src/settings.ts 'SidebarProjectSortOrder = Schema.Literals(["manual", "created_at", "updated_at"])' "Project order no longer lists Manual, Created at, then Last user message."
require packages/contracts/src/settings.ts 'providerOrder: Schema.optionalKey' "The providerOrder settings patch is gone."
require packages/contracts/src/settings.ts 'providerOrder: Schema.Array' "The providerOrder server setting is gone."
require apps/web/src/components/chat/ProviderModelPicker.tsx orderProviderInstancesForDisplay "Model pickers no longer follow the saved provider order."
require apps/web/src/components/chat/ChatComposer.tsx orderProviderInstancesForDisplay "The @ menu no longer follows the saved provider order."
require apps/web/src/components/settings/ProviderSettingsPanel.tsx byProviderOrder "Settings → Providers no longer lists providers in the saved order."
require apps/web/src/components/settings/ProviderSettingsPanel.tsx ProviderOrderButton "Settings → Providers lost the Provider order button."
exit "$failed"
