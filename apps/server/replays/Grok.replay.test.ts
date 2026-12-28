// R3 Code fork (see FORK.md).
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { describe, it } from "@effect/vitest";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import * as Effect from "effect/Effect";

import { GrokOrchestratorReplayHarness } from "../src/orchestration-v2/Adapters/GrokAdapter.testkit.ts";
import { GROK_REPLAY_FIXTURES } from "../testkit/fixtures/grok.ts";
import { runReplayFixture } from "../testkit/ProviderReplayFixtures.ts";
import { materializeReplayTranscriptRuntimeInstructions } from "../testkit/ReplayRuntimeInstructions.ts";

// The helper fills in the runtime notes each prompt carries, but no longer knows Grok. It treats
// every ACP driver alike apart from the harness name.
const withRuntimeNotes = (transcript: string, model: string): string =>
  JSON.stringify(
    materializeReplayTranscriptRuntimeInstructions(JSON.parse(transcript), {
      driver: ProviderDriverKind.make("fx"),
      model,
    }),
  ).replaceAll("through the fx harness", "through the Grok harness");

/** T3 rewords and reorders what it wraps around a request, so only the request has to match. */
const expectOnlyTheRequest = (transcript: string): string =>
  transcript.replaceAll(
    /"text":"(?:(?!<user_request>)(?:[^"\\]|\\.))*(<user_request>(?:[^"\\]|\\.)*?<\/user_request>)(?:[^"\\]|\\.)*"/g,
    '"text":"<any>$1<any>"',
  );

describe("Grok replay fixtures", () => {
  it.effect.each(GROK_REPLAY_FIXTURES.map((fixture) => [fixture.name, fixture] as const))(
    "runs %s through OrchestratorV2 using deterministic replay",
    ([, { name, buildInput, variant }]) =>
      runReplayFixture({
        fixtureName: name,
        buildInput,
        driver: variant,
        harness: GrokOrchestratorReplayHarness,
        transformTranscript: (transcript) =>
          JSON.parse(
            withRuntimeNotes(
              expectOnlyTheRequest(JSON.stringify(transcript)),
              variant.modelSelection.model,
            ),
          ),
      }).pipe(Effect.provide(NodeCrypto.layerSecureRandom)),
  );
});
