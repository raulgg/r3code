/**
 * The `grok` CLI speaks ACP with private additions: `x.ai/*` messages, `_meta` fields, and
 * background work that ends without a standard update. This rewrites the JSON-RPC traffic between
 * Grok and T3's ACP client into standard ACP, so the shared adapter in `provider-acp` stays
 * exactly as upstream ships it.
 */
import {
  type BackgroundWorkReport,
  backgroundWorkNotification,
} from "@t3tools/provider-core/server/notification";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  extractGrokPlanMarkdownFromToolCallData,
  extractXAiAcpBackgroundToolMutation,
  extractXAiAcpSubagentEndNotice,
  extractXAiBackgroundTaskCompletion,
  extractXAiExitPlanMarkdown,
  extractXAiKilledBackgroundTasks,
  extractXAiMonitorTaskId,
  type GrokPlanPathHost,
  isXAiMonitorTool,
  isXAiPersistentMonitor,
  makeXAiAskUserQuestionCancelledResponse,
  XAiExitPlanModeRequest,
  xAiBackgroundTaskLifecycleMutation,
  XAiTaskLifecycleNotification,
} from "./xaiAcpExtension.ts";

type JsonObject = Record<string, unknown>;

interface JsonRpcMessage extends JsonObject {
  readonly id?: string | number | null;
  readonly method?: string;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: unknown;
}

/** Carries Grok's own question through the standard form request, and its own answer back. */
export const GROK_QUESTION_META = "x.ai/ask_user_question";
export const GROK_ANSWER_META = "x.ai/answer";

// Grok can leave `session/load` unanswered once its replay is done.
const LOAD_IDLE_MILLIS = 2_000;
// The adapter ends a settled turn within its 3 s debounce, so a longer wait means it did not.
const HOLD_LIMIT_MILLIS = 10_000;

// Grok Ctrl+C blocks stale background wakes until the next genuine user turn.
const CANCEL_META = { cancelTrigger: "ctrl_c" };
// `generic` silently denies Auto refusals; `extension` prompts without persistent command grants.
const INITIALIZE_META = { clientType: "extension" };

const decodeTaskNotification = Schema.decodeUnknownOption(XAiTaskLifecycleNotification);
const decodeExitPlanMode = Schema.decodeUnknownOption(XAiExitPlanModeRequest);

interface BackgroundTool {
  readonly taskId: string;
  readonly toolCallId: string;
  readonly sessionId: string;
  /** A monitor that is not persistent keeps its turn open. A shell can be a server that never exits. */
  readonly holdsTurn: boolean;
  running: boolean;
  output: string;
}

interface TrackedCall {
  readonly title: string | undefined;
  readonly status: string | undefined;
  readonly data: JsonObject;
}

interface GrokSession {
  turn: "idle" | "prompting" | "settled";
  /** The prompt T3 sent last. Any other prompt id is one Grok started by itself. */
  promptId: string | undefined;
  /** The prompt Grok says it is working on, which can be minutes from its first output. */
  running: string | undefined;
  /** A prompt Grok started while the settled turn was still open, so its output belongs there. */
  joined: string | undefined;
  modelId: string | undefined;
  /** Monitors and subagents that keep the settled turn open. */
  readonly holders: Set<string>;
  held: Array<string>;
  readonly reports: Map<string, BackgroundWorkReport>;
  plan: string | undefined;
  /** Passes on what waited for the turn to end. */
  readonly release: () => void;
}

export interface GrokConnection {
  readonly fromGrok: (line: string) => void;
  /** Returns what Grok should receive instead. */
  readonly toGrok: (line: string) => string;
  readonly close: () => void;
}

interface ConnectOptions {
  /** Hands a line to T3's ACP client. */
  readonly deliver: (line: string) => void;
  readonly schedule: (delayMillis: number, task: () => void) => void;
  readonly now: () => number;
}

const asObject = (value: unknown): JsonObject | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

function parseMessage(line: string): JsonRpcMessage | undefined {
  try {
    return asObject(JSON.parse(line));
  } catch {
    return undefined;
  }
}

/** `_x.ai/task_completed` and the older `x.ai/task_completed` are the same message. */
const privateMethod = (method: string | undefined): string | undefined =>
  method === undefined ? undefined : /^_?x\.ai\/(.+)$/.exec(method)?.[1];

/** What one Grok adapter knows about its sessions, across the processes that serve them. */
export function makeGrokBridge(planHost?: GrokPlanPathHost) {
  const contextWindows = new Map<string, number>();
  const sessions = new Map<string, GrokSession>();
  // Ended tools stay until their process does: the adapter asks about them after the translation
  // has already read past their end.
  const background = new Map<string, BackgroundTool>();

  const learnModels = (models: unknown) => {
    const state = asObject(models);
    for (const entry of Array.isArray(state?.availableModels) ? state.availableModels : []) {
      const model = asObject(entry);
      const id = asString(model?.modelId);
      const window = asObject(model?._meta)?.totalContextTokens;
      if (id !== undefined && typeof window === "number" && window > 0) {
        contextWindows.set(id, window);
      }
    }
    return asString(state?.currentModelId);
  };

  const connect = ({ deliver, schedule, now }: ConnectOptions): GrokConnection => {
    const sent = new Map<string | number, { method: string; params: JsonObject }>();
    const questions = new Set<string | number>();
    const calls = new Map<string, TrackedCall>();
    const tokens = new Map<string, number>();
    const opened = new Map<string, GrokSession>();
    const startedTools = new Set<string>();
    let load: { id: string | number; sessionId: string; activeAt: number | undefined } | undefined;

    const send = (message: JsonObject) => deliver(JSON.stringify({ jsonrpc: "2.0", ...message }));
    const update = (sessionId: string, value: JsonObject) =>
      send({ method: "session/update", params: { sessionId, update: value } });

    // Another process may have replaced a session this one opened; its state is no longer ours.
    const own = (sessionId: string) => {
      const session = opened.get(sessionId);
      return session !== undefined && sessions.get(sessionId) === session ? session : undefined;
    };

    const open = (sessionId: string, modelId: string | undefined) => {
      const session: GrokSession = {
        turn: "idle",
        promptId: undefined,
        running: undefined,
        joined: undefined,
        modelId,
        holders: new Set(),
        held: [],
        reports: new Map(),
        plan: undefined,
        release: () => {
          const held = session.held;
          session.held = [];
          session.turn = "idle";
          session.joined = undefined;
          for (const line of held) receive(line);
        },
      };
      sessions.set(sessionId, session);
      opened.set(sessionId, session);
    };

    /** Without a new total, repeats the last one. */
    const reportUsage = (sessionId: string, total?: unknown) => {
      if (total !== undefined) {
        if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) return;
        if (tokens.get(sessionId) === total) return;
        tokens.set(sessionId, total);
      }
      const used = tokens.get(sessionId);
      if (used === undefined || load?.sessionId === sessionId) return;
      const modelId = own(sessionId)?.modelId;
      const size = modelId === undefined ? undefined : contextWindows.get(modelId);
      update(sessionId, { sessionUpdate: "usage_update", used, size: size ?? 0 });
    };

    const capturePlan = (sessionId: string, markdown: string | undefined) => {
      const session = own(sessionId);
      if (session === undefined || !markdown || session.plan === markdown) return;
      session.plan = markdown;
      update(sessionId, {
        sessionUpdate: "plan_update",
        plan: {
          type: "markdown",
          planId: `grok-plan:${session.promptId ?? "wake"}`,
          content: markdown,
        },
      });
    };

    const finishTask = (
      taskId: string,
      status: "completed" | "failed",
      snapshot?: { readonly output?: unknown; readonly exit_code?: unknown },
    ) => {
      const tool = background
        .values()
        .find(
          (candidate) =>
            candidate.running &&
            candidate.taskId === taskId &&
            startedTools.has(candidate.toolCallId),
        );
      if (tool === undefined) return;
      tool.running = false;
      own(tool.sessionId)?.holders.delete(tool.toolCallId);
      update(tool.sessionId, {
        sessionUpdate: "tool_call_update",
        toolCallId: tool.toolCallId,
        status,
        rawOutput: {
          type: "Bash",
          output_for_prompt: asString(snapshot?.output) ?? tool.output,
          ...(typeof snapshot?.exit_code === "number" ? { exit_code: snapshot.exit_code } : {}),
          completed: true,
        },
      });
    };

    const onToolCall = (line: string, message: JsonRpcMessage, sessionId: string) => {
      const params = asObject(message.params)!;
      const call = asObject(params.update)!;
      const toolCallId = asString(call.toolCallId);
      if (toolCallId === undefined) return deliver(line);
      const previous = calls.get(toolCallId);
      const tracked: TrackedCall = {
        title: asString(call.title) ?? previous?.title,
        status: asString(call.status) ?? previous?.status,
        data: {
          ...previous?.data,
          ...(call.rawInput === undefined ? {} : { rawInput: call.rawInput }),
          ...(call.rawOutput === undefined ? {} : { rawOutput: call.rawOutput }),
          ...(call.content === undefined ? {} : { content: call.content }),
        },
      };
      if (tracked.status === "completed" || tracked.status === "failed") calls.delete(toolCallId);
      else calls.set(toolCallId, tracked);

      const state = { toolCallId, ...tracked } as Parameters<typeof extractXAiMonitorTaskId>[0];
      const taskId = background.has(toolCallId) ? undefined : extractXAiMonitorTaskId(state);
      if (taskId !== undefined) {
        const holdsTurn = isXAiMonitorTool(state) && !isXAiPersistentMonitor(state);
        background.set(toolCallId, {
          taskId,
          toolCallId,
          sessionId,
          holdsTurn,
          running: true,
          output: "",
        });
        startedTools.add(toolCallId);
        if (holdsTurn) own(sessionId)?.holders.add(toolCallId);
      }
      const tool = background.get(toolCallId);
      if (tool?.running) {
        // Grok reports the start of background work as a finished call, and its output with no status.
        tool.output = asString(asObject(call.rawOutput)?.output_for_prompt) ?? tool.output;
        const running = { ...call, status: "in_progress" };
        deliver(JSON.stringify({ ...message, params: { ...params, update: running } }));
      } else deliver(line);

      if (planHost !== undefined) {
        capturePlan(sessionId, extractGrokPlanMarkdownFromToolCallData(tracked.data, planHost));
      }
      for (const end of [
        ...extractXAiBackgroundTaskCompletion(state),
        ...extractXAiKilledBackgroundTasks(state),
      ]) {
        if (end.status !== "running") finishTask(end.taskId, end.status);
      }
    };

    /** CLIs from before the structured notices only told the model, in the transcript. */
    const readTextNotices = (sessionId: string, text: string) => {
      for (const end of extractXAiAcpBackgroundToolMutation(text)) {
        if (end.status !== "running") finishTask(end.taskId, end.status);
      }
      const subagent = extractXAiAcpSubagentEndNotice(text);
      if (subagent === undefined) return;
      send({
        method: "_x.ai/session_notification",
        params: {
          sessionId,
          update: {
            sessionUpdate: "subagent_finished",
            child_session_id: subagent.childSessionId,
            status: subagent.status,
          },
        },
      });
    };

    const onSessionUpdate = (line: string, message: JsonRpcMessage) => {
      const params = asObject(message.params);
      const sessionId = asString(params?.sessionId);
      const value = asObject(params?.update);
      if (params === undefined || sessionId === undefined || value === undefined) {
        return deliver(line);
      }
      const meta = asObject(params._meta);
      const session = own(sessionId);
      const promptId = asString(meta?.promptId);
      if (session?.turn === "settled" && promptId !== undefined && promptId !== session.promptId) {
        session.joined = promptId;
      }
      if (meta?.totalTokens !== undefined) reportUsage(sessionId, meta.totalTokens);
      if (value.sessionUpdate === "tool_call" || value.sessionUpdate === "tool_call_update") {
        return onToolCall(line, message, sessionId);
      }
      deliver(line);
      if (
        value.sessionUpdate === "user_message_chunk" ||
        value.sessionUpdate === "agent_message_chunk"
      ) {
        const text = asString(asObject(value.content)?.text);
        if (text !== undefined) readTextNotices(sessionId, text);
      }
    };

    /** A load whose replay went quiet is done, even when Grok never answers it. */
    const watchLoad = (delay: number) =>
      schedule(delay, () => {
        const current = load;
        if (current?.activeAt === undefined) return;
        const left = current.activeAt + LOAD_IDLE_MILLIS - now();
        if (left > 0) return watchLoad(left);
        load = undefined;
        sent.delete(current.id);
        open(current.sessionId, undefined);
        send({ id: current.id, result: {} });
        reportUsage(current.sessionId);
      });

    const settle = (sessionId: string, promptId: string | undefined) => {
      const session = own(sessionId);
      if (session?.turn === "prompting" && promptId === session.promptId) session.turn = "settled";
    };

    const onResponse = (line: string, message: JsonRpcMessage) => {
      if (message.id == null) return deliver(line);
      const request = sent.get(message.id);
      // The late answer to a load that `watchLoad` already settled.
      if (request === undefined) return;
      sent.delete(message.id);
      const result = asObject(message.result);
      const sessionId = asString(result?.sessionId) ?? asString(request.params.sessionId);
      const failed = message.error !== undefined;
      switch (request.method) {
        case "initialize":
          learnModels(asObject(result?._meta)?.modelState);
          break;
        case "session/new":
        case "session/load":
        case "session/resume":
        case "session/fork":
          if (load?.id === message.id) load = undefined;
          if (!failed && sessionId !== undefined) open(sessionId, learnModels(result?.models));
          break;
        case "session/set_model": {
          const session = sessionId === undefined ? undefined : own(sessionId);
          if (!failed && session !== undefined) session.modelId = asString(request.params.modelId);
          break;
        }
        case "session/prompt":
          if (sessionId !== undefined) {
            settle(sessionId, asString(asObject(request.params._meta)?.promptId));
          }
          break;
      }
      deliver(line);
      if (request.method === "session/load" && sessionId !== undefined) {
        reportUsage(sessionId);
      }
    };

    const onPrivateMessage = (line: string, message: JsonRpcMessage, method: string) => {
      const outer = asObject(message.params);
      const params = asObject(outer?.params) ?? outer ?? {};
      const sessionId = asString(params.sessionId);
      const session = sessionId === undefined ? undefined : own(sessionId);
      const value = asObject(params.update);

      if (method === "ask_user_question" && message.id != null) {
        questions.add(message.id);
        const [first] = Array.isArray(params.questions) ? params.questions : [];
        return send({
          id: message.id,
          method: "elicitation/create",
          params: {
            mode: "form",
            sessionId,
            message: asString(asObject(first)?.question) ?? "Question",
            // The flavor reads the questions from `_meta`, which keeps what a schema would lose.
            requestedSchema: { type: "object", properties: {} },
            _meta: { [GROK_QUESTION_META]: message.params },
          },
        });
      }
      if (method === "exit_plan_mode" && session !== undefined && sessionId !== undefined) {
        const request = Option.getOrUndefined(decodeExitPlanMode(message.params));
        if (request !== undefined) {
          capturePlan(sessionId, extractXAiExitPlanMarkdown(request, session.plan));
        }
      }
      if (method === "task_completed") {
        const notification = Option.getOrUndefined(decodeTaskNotification(params));
        const end =
          notification === undefined
            ? null
            : xAiBackgroundTaskLifecycleMutation(notification, "completed");
        if (end !== null && end.status !== "running") {
          if (value?.will_wake !== false && end.report !== undefined) {
            session?.reports.set(end.taskId, { ...end.report, outcome: end.status });
          }
          finishTask(end.taskId, end.status, asObject(value?.task_snapshot));
        }
      }
      if (method === "session/prompt_complete" && sessionId !== undefined) {
        settle(sessionId, asString(params.promptId));
      }
      if (session !== undefined && sessionId !== undefined) {
        if (method === "queue/changed") session.running = asString(params.runningPromptId);
        const child = asString(value?.child_session_id);
        if (value?.sessionUpdate === "subagent_spawned" && child !== undefined) {
          session.holders.add(child);
        }
        if (value?.sessionUpdate === "subagent_finished" && child !== undefined) {
          session.holders.delete(child);
        }
        if (value?.sessionUpdate === "turn_completed") {
          const promptId = asString(value.prompt_id) ?? asString(value.promptId);
          if (session.running === promptId) session.running = undefined;
          if (session.joined === promptId) session.joined = undefined;
          // The adapter closes a reply on its usage update, whoever started it.
          reportUsage(sessionId);
          settle(sessionId, promptId);
        }
      }
      deliver(line);
    };

    /**
     * Once the prompt is answered and nothing keeps the turn open, the adapter is about to end it.
     * Output Grok starts by itself then belongs to the next run, and progress of a shell would only
     * delay the end.
     */
    const waitsForTurnEnd = (message: JsonRpcMessage): GrokSession | undefined => {
      const outer = asObject(message.params);
      const params = asObject(outer?.params) ?? outer;
      const session = own(asString(params?.sessionId) ?? "");
      if (session?.turn !== "settled" || session.holders.size > 0) return undefined;
      if (message.id != null) return session.held.length > 0 ? session : undefined;
      const value = asObject(params?.update);
      const promptId =
        asString(asObject(params?._meta)?.promptId) ??
        (value?.sessionUpdate === "turn_completed"
          ? (asString(value.prompt_id) ?? asString(value.promptId))
          : undefined);
      if (promptId !== undefined) {
        return promptId === session.promptId || promptId === session.joined ? undefined : session;
      }
      const taskId = asString(asObject(value?.task_snapshot)?.task_id);
      const ofShell = background
        .values()
        .some(
          (tool) =>
            !tool.holdsTurn && (tool.taskId === taskId || tool.toolCallId === value?.toolCallId),
        );
      return ofShell ? session : undefined;
    };

    const receive = (line: string) => {
      const message = parseMessage(line);
      if (message === undefined) return deliver(line);
      const params = asObject(message.params);
      if (load !== undefined && params?.sessionId === load.sessionId) {
        if (load.activeAt === undefined) watchLoad(LOAD_IDLE_MILLIS);
        load.activeAt = now();
      }
      // A loaded session replays its whole past, private messages included. None of it is news.
      if (asObject(params?._meta)?.isReplay === true) return deliver(line);
      const session = waitsForTurnEnd(message);
      if (session !== undefined) {
        const batch = session.held;
        if (batch.length === 0) {
          schedule(HOLD_LIMIT_MILLIS, () => {
            if (session.held === batch) session.release();
          });
        }
        session.held.push(line);
        return;
      }
      if (message.method === undefined) return onResponse(line, message);
      if (message.method === "session/update") return onSessionUpdate(line, message);
      const method = privateMethod(message.method);
      if (method !== undefined) return onPrivateMessage(line, message, method);
      deliver(line);
    };

    const toGrok = (line: string): string => {
      const message = parseMessage(line);
      if (message === undefined) return line;
      const params = asObject(message.params) ?? {};
      const withMeta = (meta: JsonObject) =>
        JSON.stringify({
          ...message,
          params: { ...params, _meta: { ...asObject(params._meta), ...meta } },
        });
      if (message.method === undefined) {
        if (message.id == null || !questions.delete(message.id)) return line;
        const result = asObject(message.result);
        if (result === undefined) return line;
        const answer = asObject(result._meta)?.[GROK_ANSWER_META];
        return JSON.stringify({
          ...message,
          result:
            result.action === "accept" && answer !== undefined
              ? answer
              : makeXAiAskUserQuestionCancelledResponse(),
        });
      }
      if (message.id != null) sent.set(message.id, { method: message.method, params });
      const sessionId = asString(params.sessionId);
      switch (message.method) {
        case "initialize":
          return withMeta(INITIALIZE_META);
        case "session/cancel":
          return withMeta(CANCEL_META);
        case "session/load":
          if (message.id != null && sessionId !== undefined) {
            load = { id: message.id, sessionId, activeAt: undefined };
          }
          return line;
        case "session/prompt": {
          const session = sessionId === undefined ? undefined : own(sessionId);
          if (session !== undefined) {
            session.release();
            session.turn = "prompting";
            session.promptId = asString(asObject(params._meta)?.promptId);
            session.plan = undefined;
            session.reports.clear();
          }
          return line;
        }
        default:
          return line;
      }
    };

    return {
      fromGrok: receive,
      toGrok,
      close: () => {
        for (const [sessionId, session] of opened) {
          session.release();
          // The process that replaced this one may already serve the same session.
          if (sessions.get(sessionId) === session) sessions.delete(sessionId);
        }
        for (const toolCallId of startedTools) background.delete(toolCallId);
      },
    };
  };

  return {
    connect,
    contextWindow: (modelId: string) => contextWindows.get(modelId),
    isBackgroundTool: (toolCallId: string) => background.has(toolCallId),
    /** Background work the adapter should not keep the turn open for. */
    isDetached: (toolCallId: string) => background.get(toolCallId)?.holdsTurn === false,
    hasRunningWork: (sessionId: string) =>
      background.values().some((tool) => tool.running && tool.sessionId === sessionId),
    /** Whether Grok is on a reply of its own that a wake run should wait for. */
    hasPendingReply: (sessionId: string) => {
      const session = sessions.get(sessionId);
      return (
        session?.turn === "idle" &&
        session.running !== undefined &&
        session.running !== session.promptId
      );
    },
    turnEnded: (sessionId: string) => {
      const session = sessions.get(sessionId);
      if (session?.turn === "settled") session.release();
    },
    /** What finished since the last wake, as the notice that opens the next run. */
    takeNotification: (sessionId: string) => {
      const reports = sessions.get(sessionId)?.reports;
      const notification = backgroundWorkNotification([...(reports?.values() ?? [])]);
      reports?.clear();
      return notification;
    },
  };
}

export type GrokBridge = ReturnType<typeof makeGrokBridge>;
