import { makeProviderFailure } from "@t3tools/provider-core/server/failure";
import {
  GROK_ANSWER_META,
  GROK_QUESTION_META,
  type GrokBridge,
  makeGrokBridge,
} from "./grokDialect.ts";
import { XAiPromptFailureText, xAiRateLimitedErrorCode } from "./xaiAcpExtension.ts";
import { discoverGrokSkills, leadingGrokSkillMention } from "./skills.ts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveSelfInvocation, type SelfInvocation } from "@t3tools/shared/nodeRuntime";
import type { ProviderThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ProviderCapabilities } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { GrokSettings } from "../settings.ts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as EffectAcpErrors from "effect-acp/errors";
import { getModelSelectionStringOptionValue } from "@t3tools/shared/model";

import * as McpProviderSessions from "@t3tools/provider-core/server/McpProviderSessions";
import * as ProviderHost from "@t3tools/provider-core/server/ProviderHost";
import { makeAcpNativeLoggerFactory } from "@t3tools/provider-acp/server/nativeLogging";
import {
  applyGrokAcpModelSelection,
  currentGrokModelIdFromSessionSetup,
  GROK_DEFAULT_MODEL_SLUG,
  grokApprovalOptions,
  makeGrokAcpRuntime,
  resolveGrokAcpBaseModelId,
} from "./acpSupport.ts";
import { grokReasoningOptionsFromModel } from "./status.ts";
import {
  extractXAiAcpSubagentUpdate,
  extractXAiAskUserQuestions,
  registerXAiSubagentFinished,
  makeXAiAskUserQuestionResponse,
  makeXAiExitPlanModeCapturedResponse,
  normalizeXAiAcpToolCallState,
  XAiAskUserQuestionRequest,
  XAiExitPlanModeRequest,
} from "./xaiAcpExtension.ts";
import { mergeProviderInstanceEnvironment } from "@t3tools/provider-core/server/instanceEnvironment";
import { acpPermissionDisposition } from "@t3tools/provider-acp/server/clientPolicy";
import { findModelConfigOption } from "@t3tools/provider-acp/server/runtimeModel";
import * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as ProviderContinuationRequests from "@t3tools/provider-core/server/ProviderContinuationRequests";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import {
  ProviderAdapterDriverCreateError,
  type ProviderAdapterDriver,
  type ProviderAdapterDriverCreateInput,
} from "@t3tools/provider-core/server/adapterDriver";
import {
  AcpProviderCapabilities,
  makeAcpAdapter,
  type AcpAdapterFlavor,
} from "@t3tools/provider-acp/server/adapter";

const isXAiPromptFailureText = Schema.is(XAiPromptFailureText);

export const GROK_PROVIDER = ProviderDriverKind.make("grok");
const GROK_DRIVER_KIND = GROK_PROVIDER;
export const GROK_SHELL_HOLD = "250 millis";
const isAcpRequestError = Schema.is(EffectAcpErrors.AcpRequestError);

const GrokProviderCapabilitiesV2 = {
  ...AcpProviderCapabilities,
  sessions: {
    ...AcpProviderCapabilities.sessions,
    supportsModelSwitchInSession: true,
    supportsRuntimeModeSwitchInSession: false,
  },
  threads: {
    ...AcpProviderCapabilities.threads,
    canReadThreadSnapshot: true,
    canForkThread: false,
    canForkFromTurn: false,
  },
  subagents: {
    ...AcpProviderCapabilities.subagents,
    supportsSubagents: true,
    exposesSubagentThreadIds: true,
    emitsSubagentLifecycle: true,
  },
  tools: {
    ...AcpProviderCapabilities.tools,
    supportsMcpTools: true,
  },
  checkpointing: {
    ...AcpProviderCapabilities.checkpointing,
    providerCanReadConversationSnapshot: true,
  },
  turns: {
    ...AcpProviderCapabilities.turns,
    // `_x.ai/interject` lets the running tool finish; the model reads the message at its next step.
    supportsActiveSteering: true,
    activeSteeringInterruptsTools: false,
    // Cancelling a Grok prompt kills its running foreground tool.
    supportsSteeringByInterruptRestart: false,
  },
} satisfies OrchestrationV2ProviderCapabilities;

const XAI_INTERJECT_METHOD = "_x.ai/interject";
const isXAiInterjectQueued = Schema.is(
  Schema.Struct({ result: Schema.Struct({ status: Schema.Literal("queued") }) }),
);

/** A queued interjection joins the running prompt, so its acceptance is the delivery. */
const grokSteering: NonNullable<AcpAdapterFlavor["steering"]> = {
  send: (runtime, sessionId, text, images) =>
    runtime
      .request(XAI_INTERJECT_METHOD, {
        sessionId,
        text,
        ...(images.length === 0 ? {} : { content: images }),
      })
      .pipe(
        Effect.flatMap((result) =>
          isXAiInterjectQueued(result)
            ? Effect.undefined
            : Effect.fail(
                new EffectAcpErrors.AcpRequestError({
                  code: -32603,
                  errorMessage: "Grok did not queue the interjection.",
                  method: XAI_INTERJECT_METHOD,
                  data: result,
                }),
              ),
        ),
      ),
};

export interface GrokAdapterV2Options {
  readonly instanceId: Parameters<typeof makeAcpAdapter>[0]["instanceId"];
  readonly settings: GrokSettings;
  readonly environment: NodeJS.ProcessEnv;
  readonly hostPlatform: NodeJS.Platform;
  readonly selfInvocation: SelfInvocation;
  readonly nativeLogging?: Parameters<typeof makeAcpAdapter>[0]["nativeLogging"];
  readonly continuationRequests?: Parameters<typeof makeAcpAdapter>[0]["continuationRequests"];
  readonly testHooks?: Parameters<typeof makeAcpAdapter>[0]["testHooks"];
  readonly makeRuntime?: AcpAdapterFlavor["makeRuntime"];
  readonly assertComplete?: Effect.Effect<void, EffectAcpErrors.AcpError>;
}

const registerGrokAcpExtensions: NonNullable<AcpAdapterFlavor["registerExtensions"]> = ({
  runtime,
  finishSubagent,
}) =>
  registerXAiSubagentFinished(runtime, finishSubagent).pipe(
    // `grokDialect.ts` already captured the plan, so abandon the native gate to finish the turn.
    Effect.andThen(
      Effect.forEach(
        ["x.ai/exit_plan_mode", "_x.ai/exit_plan_mode"] as const,
        (method) =>
          runtime.handleExtRequest(method, XAiExitPlanModeRequest, () =>
            Effect.succeed(makeXAiExitPlanModeCapturedResponse()),
          ),
        { discard: true },
      ),
    ),
  );

const decodeGrokQuestion = Schema.decodeUnknownOption(XAiAskUserQuestionRequest);

/** Grok's own question, which `grokDialect.ts` sends as a standard form request. */
const grokQuestionForm: NonNullable<AcpAdapterFlavor["extractElicitationForm"]> = (request) => {
  const params = Option.getOrUndefined(decodeGrokQuestion(request._meta?.[GROK_QUESTION_META]));
  if (params === undefined) return undefined;
  return {
    questions: extractXAiAskUserQuestions(params).map((question) => ({
      ...question,
      options: [...question.options],
    })),
    respond: (answers) => ({
      action: "accept",
      content: {},
      _meta: { [GROK_ANSWER_META]: makeXAiAskUserQuestionResponse(params, answers) },
    }),
  };
};

/** Explicit policy overrides launch in ask mode so Grok cannot bypass T3 approval checks. */
function grokLaunchRuntimeMode(
  runtimePolicy: ProviderAdapter.ProviderAdapterRuntimePolicy,
): RuntimeMode {
  return runtimePolicy.approvalPolicy === undefined && runtimePolicy.sandboxPolicy === undefined
    ? runtimePolicy.runtimeMode
    : "approval-required";
}

/** The capability id the composer stores Grok's reasoning effort under. */
const GROK_REASONING_EFFORT_OPTION_ID = "reasoningEffort";
// Protocol 1 sends the effort as `session/set_model` metadata on every call: that response
// carries no config options, so there is no live effort to compare against. Newer protocols
// write the `thought_level` config option after the model switch. An effort the model does
// not offer, or that Grok refuses, is skipped with a warning and Grok's default applies.
const applyGrokSessionModelSelection: NonNullable<AcpAdapterFlavor["applyModelSelection"]> =
  Effect.fn("GrokAdapter.applyModelSelection")(function* ({
    runtime,
    startResult,
    modelSelection,
  }) {
    const requestedModelId = resolveGrokAcpBaseModelId(modelSelection.model);
    const requestedEffort = getModelSelectionStringOptionValue(
      modelSelection,
      GROK_REASONING_EFFORT_OPTION_ID,
    );
    const skipEffort = (detail: string) =>
      Effect.logWarning("Grok session skipped the requested reasoning effort", {
        sessionId: startResult.sessionId,
        reasoningEffort: requestedEffort,
        detail,
      });

    if (startResult.initializeResult.protocolVersion === 1) {
      const setup = startResult.sessionSetupResult;
      const currentModelId = currentGrokModelIdFromSessionSetup(setup);
      const targetModelId =
        requestedModelId === GROK_DEFAULT_MODEL_SLUG ? currentModelId : requestedModelId;
      const targetModel = setup.models?.availableModels.find(
        (model) => model.modelId.trim() === targetModelId,
      );
      const offeredEfforts =
        targetModel === undefined
          ? []
          : grokReasoningOptionsFromModel(targetModel).options.map((option) => option.value);
      const effort =
        requestedEffort !== undefined &&
        (offeredEfforts.length === 0 || offeredEfforts.includes(requestedEffort))
          ? requestedEffort
          : undefined;
      if (requestedEffort !== undefined && effort === undefined) {
        yield* skipEffort(`${targetModelId} does not offer it`);
      }
      const apply = (requestedReasoningEffort: string | undefined) =>
        applyGrokAcpModelSelection({
          runtime,
          currentModelId,
          requestedModelId,
          requestedReasoningEffort,
          mapError: (cause) => cause,
        });
      return yield* effort === undefined
        ? apply(undefined)
        : apply(effort).pipe(
            Effect.catchTags({
              AcpRequestError: (error) =>
                skipEffort(error.message).pipe(Effect.andThen(apply(undefined))),
            }),
          );
    }

    const appliedModelId = yield* applyGrokAcpModelSelection({
      runtime: { setSessionModel: (model) => runtime.setModel(model).pipe(Effect.as({})) },
      currentModelId: findModelConfigOption(yield* runtime.getConfigOptions)?.currentValue,
      requestedModelId,
      mapError: (cause) => cause,
    });
    if (requestedEffort === undefined) {
      return appliedModelId;
    }
    // Read after the model switch: the effort choices belong to the new model.
    const effortOption = (yield* runtime.getConfigOptions).find(
      (option) => option.type === "select" && option.category === "thought_level",
    );
    if (effortOption === undefined) {
      yield* skipEffort("the session has no reasoning effort option");
      return appliedModelId;
    }
    // setConfigOption rejects a value the option does not offer and skips the current one.
    yield* runtime
      .setConfigOption(effortOption.id, requestedEffort)
      .pipe(Effect.catchTags({ AcpRequestError: (error) => skipEffort(error.message) }));
    return appliedModelId;
  });

export function makeGrokAcpAdapterFlavor(
  options: GrokAdapterV2Options,
  bridge: GrokBridge,
): AcpAdapterFlavor {
  return {
    driver: GROK_PROVIDER,
    runtimeHarness: "Grok",
    capabilities: GrokProviderCapabilitiesV2,
    // User Stop restarts the process; steering cancels softly to preserve background work.
    restartRuntimeAfterInterrupt: true,
    // Settled Grok sessions accept concurrent prompts; skip cancel to preserve background subagents.
    preserveRuntimeOnSettledInterrupt: true,
    // Grok accepts image blocks despite advertising promptCapabilities.image:false.
    supportsImagePrompts: true,
    compactViaAdvertisedCommand: true,
    steering: grokSteering,
    extractElicitationForm: grokQuestionForm,
    // Grok expands only a leading `/name`, while the `$` picker inserts `$name` from the
    // `grok inspect` catalog. Ask that catalog again so other `$` text is left alone.
    rewriteUserText: (text, turnInput) => {
      const mention = leadingGrokSkillMention(text);
      if (mention === undefined) return Effect.succeed(text);
      return discoverGrokSkills(
        options.settings,
        options.environment,
        turnInput.runtimePolicy.cwd ?? undefined,
      ).pipe(
        Effect.map((skills) =>
          skills.some((skill) => skill.enabled && skill.name === mention.name)
            ? `/${mention.name}${mention.rest}`
            : text,
        ),
        Effect.orElseSucceed(() => text),
      );
    },
    applyModelSelection: applyGrokSessionModelSelection,
    ownedModelOptionIds: [GROK_REASONING_EFFORT_OPTION_ID],
    makeRuntime:
      options.makeRuntime ??
      (({ runtimePolicy, ...input }) =>
        makeGrokAcpRuntime({
          ...input,
          bridge,
          interruptPromptOnCancel: input.interruptPromptOnCancel ?? false,
          grokSettings: options.settings,
          environment: options.environment,
          runtimeMode: grokLaunchRuntimeMode(runtimePolicy),
        })),
    // Auto prompts represent classifier refusals and must reach the user.
    permissionDisposition: (policy, request) =>
      grokLaunchRuntimeMode(policy) === "auto" ? "ask" : acpPermissionDisposition(policy, request),
    approvalOptions: grokApprovalOptions,
    promptFailure: (cause) =>
      makeProviderFailure({
        cause,
        ...(isAcpRequestError(cause)
          ? {
              message: isXAiPromptFailureText(cause.cause)
                ? cause.cause.message
                : cause.errorMessage,
              code: String(cause.code),
              class: cause.code === xAiRateLimitedErrorCode ? "usage_limit" : "provider_error",
            }
          : { class: "provider_error" }),
      }),
    registerExtensions: registerGrokAcpExtensions,
    extractSubagentUpdate: extractXAiAcpSubagentUpdate,
    normalizeToolCall: normalizeXAiAcpToolCallState,
    toolOutlivesPrompt: (toolCall) => bridge.isBackgroundTool(toolCall.toolCallId),
    // A background shell may be a server that never exits, so its turn ends with the reply.
    postSettleCommandHold: {
      timeout: GROK_SHELL_HOLD,
      isCommand: (toolCall) => bridge.isDetached(toolCall.toolCallId),
    },
    // Grok can take a minute to react to finished work. The run that waits for it ends on this.
    replyEndsWithUsageUpdate: true,
    hasPendingReply: (sessionId) => Effect.sync(() => bridge.hasPendingReply(sessionId)),
    deferFinalizeForBackgroundWork: true,
    enablePostSettleContinuation: true,
    ...(options.assertComplete === undefined ? {} : { assertComplete: options.assertComplete }),
  };
}

export const makeGrokAdapterV2 = Effect.fn("makeGrokAdapterV2")(function* (
  options: GrokAdapterV2Options,
) {
  const bridge = makeGrokBridge({
    platform: options.hostPlatform,
    environment: options.environment,
    homeDirectory: yield* HostProcess.HomeDirectory,
  });
  const nativeSessions = new Map<ProviderThreadId, string>();
  const { continuationRequests } = options;
  const adapter = yield* makeAcpAdapter({
    instanceId: options.instanceId,
    flavor: makeGrokAcpAdapterFlavor(options, bridge),
    selfInvocation: options.selfInvocation,
    ...(options.nativeLogging === undefined ? {} : { nativeLogging: options.nativeLogging }),
    ...(continuationRequests === undefined
      ? {}
      : {
          continuationRequests: {
            ...continuationRequests,
            offer: (request) => {
              const sessionId = nativeSessions.get(request.providerThreadId);
              const notification =
                request.notification ??
                (sessionId === undefined ? null : bridge.takeNotification(sessionId));
              return continuationRequests.offer(
                notification === null ? request : { ...request, notification },
              );
            },
          },
        }),
    ...(options.testHooks === undefined ? {} : { testHooks: options.testHooks }),
  });

  return ProviderAdapter.ProviderAdapter.of({
    ...adapter,
    openSession: Effect.fn("GrokAdapter.openSession")(function* (input) {
      const session = yield* adapter.openSession(input);
      const sessionIds = new Set<string>();
      const follow = (event: ProviderAdapter.ProviderAdapterEvent) =>
        Effect.sync(() => {
          if (event.type === "provider_thread.updated") {
            const sessionId = event.providerThread.nativeThreadRef?.nativeId;
            if (sessionId == null) return;
            nativeSessions.set(event.providerThread.id, sessionId);
            sessionIds.add(sessionId);
          } else if (event.type === "turn.terminal") {
            const sessionId = nativeSessions.get(event.providerThreadId);
            if (sessionId !== undefined) bridge.turnEnded(sessionId);
          }
        });
      return {
        ...session,
        events: session.events.pipe(Stream.tap(follow)),
        // Releasing an idle session stops its shells, so one that still runs keeps it.
        hasPendingBackgroundWork: Effect.suspend(() =>
          sessionIds.values().some(bridge.hasRunningWork)
            ? Effect.succeed(true)
            : (session.hasPendingBackgroundWork ?? Effect.succeed(false)),
        ),
        getModelContextWindow: (selection) =>
          selection.instanceId === options.instanceId
            ? bridge.contextWindow(resolveGrokAcpBaseModelId(selection.model))
            : undefined,
      };
    }),
  });
});

export type GrokAdapterV2DriverEnv =
  | ChildProcessSpawner.ChildProcessSpawner
  | SecureRandom.SecureRandom
  | FileSystem.FileSystem
  | IdAllocator.IdAllocatorV2
  | Path.Path
  | McpProviderSessions.McpProviderSessions
  | ProviderEventLoggers.ProviderEventLoggers
  | ProviderHost.ProviderHost;

export const GrokAdapterV2Driver: ProviderAdapterDriver<GrokSettings, GrokAdapterV2DriverEnv> = {
  create: Effect.fn("GrokAdapterV2Driver.create")(
    function* (input: ProviderAdapterDriverCreateInput<GrokSettings>) {
      const hostEnvironment = yield* HostProcess.Environment;
      const hostPlatform = yield* HostProcess.Platform;
      const selfInvocation = yield* resolveSelfInvocation();
      const providerEventLoggers = yield* ProviderEventLoggers.ProviderEventLoggers;
      const continuationRequests = yield* ProviderContinuationRequests.ProviderContinuationRequests;
      const makeNativeLogger = yield* makeAcpNativeLoggerFactory();
      return yield* makeGrokAdapterV2({
        instanceId: input.instanceId,
        settings: { ...input.config, enabled: input.enabled },
        environment: yield* mergeProviderInstanceEnvironment(input.environment, hostEnvironment),
        hostPlatform,
        selfInvocation,
        continuationRequests,
        nativeLogging: (threadId) =>
          makeNativeLogger({
            nativeEventLogger: providerEventLoggers.native,
            provider: GROK_PROVIDER,
            threadId,
          }),
      });
    },
    (effect, input) =>
      effect.pipe(
        Effect.mapError(
          (cause) =>
            new ProviderAdapterDriverCreateError({
              driver: GROK_DRIVER_KIND,
              instanceId: input.instanceId,
              detail: "Failed to create Grok ACP adapter.",
              cause,
            }),
        ),
      ),
  ),
};
