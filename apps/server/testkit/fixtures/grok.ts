// R3 Code fork (see FORK.md): replays recorded from the real `grok` CLI. Upstream removed them with
// its Grok adapter, so they are listed here instead of in ./index.ts.
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";

import { grokAutoBlockedCommandInput } from "./grok_auto_blocked_command/input.ts";
import { assertGrokAutoBlockedCommandOutput } from "./grok_auto_blocked_command/output.ts";
import { grokBackgroundBashInput } from "./grok_background_bash/input.ts";
import { assertGrokBackgroundBashOutput } from "./grok_background_bash/output.ts";
import { grokBackgroundBashFastWakeInput } from "./grok_background_bash_fast_wake/input.ts";
import { assertGrokBackgroundBashFastWakeOutput } from "./grok_background_bash_fast_wake/output.ts";
import { grokBackgroundSubagentInput } from "./grok_background_subagent/input.ts";
import { assertGrokBackgroundSubagentOutput } from "./grok_background_subagent/output.ts";
import { grokMonitorInput } from "./grok_monitor/input.ts";
import { assertGrokMonitorOutput } from "./grok_monitor/output.ts";
import { grokPromptErrorInput } from "./grok_prompt_error/input.ts";
import { assertGrokPromptErrorOutput } from "./grok_prompt_error/output.ts";
import { grokSubagentLineageInput } from "./grok_subagent_lineage/input.ts";
import { assertGrokSubagentLineageOutput } from "./grok_subagent_lineage/output.ts";
import { assertMultiTurnOutput } from "./multi_turn/codex_output.ts";
import { multiTurnInput } from "./multi_turn/input.ts";
import { assertPlanQuestionsOutput } from "./plan_questions/codex_output.ts";
import { planQuestionsInput } from "./plan_questions/input.ts";
import { assertQueuedTurnOutput } from "./queued_turn/codex_output.ts";
import { queuedTurnInput } from "./queued_turn/input.ts";
import {
  READ_ONLY_NEVER_POLICY,
  READ_ONLY_ON_REQUEST_POLICY,
  WORKSPACE_NEVER_POLICY,
  type OrchestratorFixtureInput,
  type ProviderOrchestratorReplayVariant,
} from "./shared.ts";
import { assertSimpleOutput } from "./simple/codex_output.ts";
import { simpleInput } from "./simple/input.ts";
import { assertTodoListGrokOutput } from "./grok_shared/todo_list_output.ts";
import { todoListInput } from "./todo_list/input.ts";
import { assertToolCallReadOnlyCursorOutput } from "./tool_call_read_only/cursor_output.ts";
import { toolCallReadOnlyInput } from "./tool_call_read_only/input.ts";
import { assertToolCallReadOnlyOnRequestGrokOutput } from "./grok_shared/tool_call_read_only_on_request_output.ts";
import { toolCallReadOnlyOnRequestInput } from "./tool_call_read_only_on_request/input.ts";
import { assertTurnInterruptOutput } from "./turn_interrupt/codex_output.ts";
import { turnInterruptInput } from "./turn_interrupt/input.ts";

const grok = ProviderDriverKind.make("grok");
const select = (model = "grok-build"): ModelSelection => ({
  instanceId: ProviderInstanceId.make("grok"),
  model,
});

interface GrokReplayFixture {
  readonly name: string;
  readonly buildInput: () => OrchestratorFixtureInput;
  readonly variant: ProviderOrchestratorReplayVariant;
}

const recorded = (
  name: string,
  file: string,
  buildInput: () => OrchestratorFixtureInput,
  assertOutput: ProviderOrchestratorReplayVariant["assertOutput"],
  options: Partial<
    Pick<ProviderOrchestratorReplayVariant, "modelSelection" | "runtimePolicyOverride">
  > = {},
): GrokReplayFixture => ({
  name,
  buildInput,
  variant: {
    driver: grok,
    transcriptFile: new URL(file, import.meta.url),
    modelSelection: select(),
    assertOutput,
    ...options,
  },
});
const own = (name: string) => `./${name}/grok_transcript.ndjson`;
const shared = (name: string) => `./grok_shared/${name}.ndjson`;
const fast = { modelSelection: select("grok-4.7-build-fast") };

export const GROK_REPLAY_FIXTURES: ReadonlyArray<GrokReplayFixture> = [
  recorded("simple", shared("simple"), simpleInput, assertSimpleOutput),
  recorded("multi_turn", shared("multi_turn"), multiTurnInput, assertMultiTurnOutput),
  recorded("queued_turn", shared("queued_turn"), queuedTurnInput, assertQueuedTurnOutput),
  recorded("todo_list", shared("todo_list"), todoListInput, assertTodoListGrokOutput),
  recorded(
    "tool_call_read_only",
    shared("tool_call_read_only"),
    toolCallReadOnlyInput,
    assertToolCallReadOnlyCursorOutput,
    { runtimePolicyOverride: READ_ONLY_NEVER_POLICY },
  ),
  recorded(
    "tool_call_read_only_on_request",
    shared("tool_call_read_only_on_request"),
    toolCallReadOnlyOnRequestInput,
    assertToolCallReadOnlyOnRequestGrokOutput,
    { runtimePolicyOverride: READ_ONLY_ON_REQUEST_POLICY },
  ),
  recorded(
    "turn_interrupt",
    shared("turn_interrupt"),
    turnInterruptInput,
    assertTurnInterruptOutput,
    { runtimePolicyOverride: WORKSPACE_NEVER_POLICY },
  ),
  recorded(
    "plan_questions",
    shared("plan_questions"),
    planQuestionsInput,
    assertPlanQuestionsOutput,
    { runtimePolicyOverride: READ_ONLY_NEVER_POLICY },
  ),
  recorded(
    "grok_auto_blocked_command",
    own("grok_auto_blocked_command"),
    grokAutoBlockedCommandInput,
    assertGrokAutoBlockedCommandOutput,
    fast,
  ),
  recorded(
    "grok_background_bash",
    own("grok_background_bash"),
    grokBackgroundBashInput,
    assertGrokBackgroundBashOutput,
    fast,
  ),
  recorded(
    "grok_background_bash_fast_wake",
    own("grok_background_bash_fast_wake"),
    grokBackgroundBashFastWakeInput,
    assertGrokBackgroundBashFastWakeOutput,
    fast,
  ),
  recorded(
    "grok_background_subagent",
    own("grok_background_subagent"),
    grokBackgroundSubagentInput,
    assertGrokBackgroundSubagentOutput,
  ),
  recorded("grok_monitor", own("grok_monitor"), grokMonitorInput, assertGrokMonitorOutput),
  recorded(
    "grok_prompt_error",
    own("grok_prompt_error"),
    grokPromptErrorInput,
    assertGrokPromptErrorOutput,
  ),
  recorded(
    "grok_subagent_lineage",
    own("grok_subagent_lineage"),
    grokSubagentLineageInput,
    assertGrokSubagentLineageOutput,
    { modelSelection: select("grok-composer-2.5-fast") },
  ),
];
