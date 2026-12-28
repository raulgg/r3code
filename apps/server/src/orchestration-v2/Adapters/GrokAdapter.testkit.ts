// R3 Code fork (see FORK.md): replays recorded Grok sessions through the orchestrator. Only the
// `grok` process is replaced, so the translation in `provider-grok` runs as it does in the app.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as ProviderContinuationRequests from "@t3tools/provider-core/server/ProviderContinuationRequests";
import { GrokSettings } from "@t3tools/provider-grok/settings";
import { GROK_PROVIDER, GROK_SHELL_HOLD, makeGrokAdapterV2 } from "@t3tools/provider-grok/testing";
import type { ProviderReplayGate } from "@t3tools/provider-testing/replayGate";
import * as TestProviderHost from "@t3tools/provider-testing/TestProviderHost";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveSelfInvocation } from "@t3tools/shared/nodeRuntime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import type { OrchestratorV2ProviderReplayHarness } from "../../../testkit/ProviderReplayHarness.ts";
import * as ProviderAdapterRegistry from "../ProviderAdapterRegistry.ts";
import {
  type AcpReplayTranscript,
  AcpReplayTranscriptDecodeError,
  decodeAcpReplayTranscript,
  makeAcpReplayCompletenessAssertion,
} from "./AcpAdapter.testkit.ts";

const GROK_REPLAY_SETTINGS = Schema.decodeSync(GrokSettings)({
  enabled: true,
  binaryPath: process.execPath,
});
const encodeTranscript = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const encoder = new TextEncoder();

/** Holds each recorded line until the scenario releases it, before anything is translated. */
const holdGatedLines = (
  transcript: AcpReplayTranscript,
  gate: ProviderReplayGate,
): ((
  stdout: ChildProcessSpawner.ChildProcessHandle["stdout"],
) => ChildProcessSpawner.ChildProcessHandle["stdout"]) => {
  const labels = transcript.entries.flatMap((entry) =>
    entry.type === "emit_inbound" ? [entry.label] : [],
  );
  let next = 0;
  return (stdout) =>
    stdout.pipe(
      Stream.decodeText,
      Stream.splitLines,
      Stream.mapEffect((line) => {
        const label = line.trim().length === 0 ? undefined : labels[next++];
        return Effect.promise((signal) => gate.beforeEmit(label, signal)).pipe(
          Effect.as(encoder.encode(`${line}\n`)),
        );
      }),
    );
};

function layerGrokProviderAdapterRegistryReplay(
  transcript: AcpReplayTranscript,
  { replayGate }: { readonly replayGate?: ProviderReplayGate } = {},
) {
  const layerHost = TestProviderHost.layer().pipe(
    Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );

  return ProviderAdapterRegistry.layerFromAdaptersEffect(
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const replayDir = yield* fileSystem
        .makeTempDirectory({ prefix: `t3-orchestration-v2-grok-replay-${transcript.scenario}-` })
        .pipe(Effect.orDie);
      const statusPath = path.join(replayDir, "status.json");
      // Transcripts exceed the kernel's 128 KiB per-environment-variable limit.
      const transcriptPath = path.join(replayDir, "transcript.json");
      yield* fileSystem
        .writeFileString(transcriptPath, encodeTranscript(transcript))
        .pipe(Effect.orDie);
      const scriptPath = yield* path
        .fromFileUrl(new URL("../../../scripts/acp-replay-agent.ts", import.meta.url))
        .pipe(Effect.orDie);
      const replaySpawner = ChildProcessSpawner.make((command) =>
        command._tag === "StandardCommand" && command.args.includes("stdio")
          ? spawner
              .spawn(
                ChildProcess.make(process.execPath, ["--experimental-strip-types", scriptPath], {
                  ...command.options,
                  env: {
                    ...process.env,
                    T3_ACP_REPLAY_TRANSCRIPT_PATH: transcriptPath,
                    T3_ACP_REPLAY_STATUS_PATH: statusPath,
                    T3_ACP_REPLAY_WORKSPACE: command.options.cwd,
                  },
                }),
              )
              .pipe(
                Effect.map((handle) =>
                  replayGate === undefined
                    ? handle
                    : ChildProcessSpawner.makeHandle({
                        ...handle,
                        stdout: holdGatedLines(transcript, replayGate)(handle.stdout),
                      }),
                ),
              )
          : spawner.spawn(command),
      );
      const adapter = yield* makeGrokAdapterV2({
        instanceId: ProviderInstanceId.make("grok"),
        settings: GROK_REPLAY_SETTINGS,
        environment: {},
        hostPlatform: yield* HostProcess.Platform,
        selfInvocation: yield* resolveSelfInvocation(),
        continuationRequests: yield* ProviderContinuationRequests.ProviderContinuationRequests,
        assertComplete: makeAcpReplayCompletenessAssertion(fileSystem, statusPath, transcript),
        ...(replayGate === undefined
          ? {}
          : {
              testHooks: {
                onDeferredFinalizeScheduled: (debounce) =>
                  Effect.sync(() => replayGate.recordFinishArmed(debounce)),
                afterPromptSettledWithBackgroundWork: () =>
                  Effect.sync(() => replayGate.recordFinishArmed(GROK_SHELL_HOLD)),
              },
            }),
      }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, replaySpawner));
      return [adapter];
    }),
  ).pipe(
    Layer.provide(
      Layer.mergeAll(layerHost, IdAllocator.layer).pipe(
        Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      ),
    ),
    // Held inbound lines must not outlive the scenario and wedge teardown.
    Layer.merge(
      Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => replayGate?.releaseAll()))),
    ),
  );
}

export const GrokOrchestratorReplayHarness: OrchestratorV2ProviderReplayHarness<
  AcpReplayTranscript,
  AcpReplayTranscriptDecodeError
> = {
  driver: GROK_PROVIDER,
  decodeTranscript: (transcript) => decodeAcpReplayTranscript(transcript, GROK_PROVIDER),
  makeProviderAdapterRegistryLayer: layerGrokProviderAdapterRegistryReplay,
};
