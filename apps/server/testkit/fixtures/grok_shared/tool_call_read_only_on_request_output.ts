import { assert } from "@effect/vitest";
import type { ProviderReplayTranscript } from "@t3tools/contracts/orchestrationV2";

import type { OrchestratorV2ScenarioResult } from "../../OrchestratorScenario.ts";
import { assertNoAcpClientFileOrTerminalRequests, projectionFor } from "../shared.ts";
import { assertToolCallReadOnlyOnRequestOutput } from "../tool_call_read_only_on_request/output.ts";

export function assertToolCallReadOnlyOnRequestGrokOutput(
  result: OrchestratorV2ScenarioResult,
  transcript: ProviderReplayTranscript,
) {
  assertToolCallReadOnlyOnRequestOutput(result, transcript);
  assertNoAcpClientFileOrTerminalRequests(transcript);
  const permissionKinds = transcript.entries.flatMap((entry) => {
    if (entry.type !== "emit_inbound") return [];
    const frame = entry.frame as {
      method?: unknown;
      params?: { toolCall?: { kind?: unknown } };
    };
    return frame.method === "session/request_permission" ? [frame.params?.toolCall?.kind] : [];
  });
  assert.deepEqual(permissionKinds, ["edit"], "Grok must ask T3 before its own write");

  const approval = projectionFor(result, transcript.scenario).turnItems.find(
    (item) => item.type === "approval_request",
  );
  assert.deepEqual(
    approval?.type === "approval_request" ? approval.options?.map((option) => option.decision) : [],
    ["cancel", "decline", "acceptForSession", "accept"],
  );
}
