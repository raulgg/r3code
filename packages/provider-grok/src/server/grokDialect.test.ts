import { describe, expect, it } from "@effect/vitest";

import { GROK_ANSWER_META, GROK_QUESTION_META, makeGrokBridge } from "./grokDialect.ts";

const SESSION = "11111111-1111-4111-8111-111111111111";
const TASK = "22222222-2222-4222-8222-222222222222";
const CHILD = "33333333-3333-4333-8333-333333333333";
const WAKE = `task-completed-${TASK}`;

type Json = Record<string, any>;

/** A Grok process with a session open on a model with a 1,000 token window. */
function connect(options: { readonly open?: boolean } = {}) {
  const bridge = makeGrokBridge({
    platform: "darwin",
    environment: {},
    homeDirectory: "/Users/ada",
  });
  let time = 0;
  let received: Array<Json> = [];
  const timers: Array<{ readonly at: number; readonly run: () => void }> = [];
  const connection = bridge.connect({
    deliver: (line) => received.push(JSON.parse(line)),
    schedule: (delay, run) => timers.push({ at: time + delay, run }),
    now: () => time,
  });
  const take = () => received.splice(0);
  const grok = (message: Json) => {
    connection.fromGrok(JSON.stringify({ jsonrpc: "2.0", ...message }));
    return take();
  };
  const t3 = (message: Json): Json =>
    JSON.parse(connection.toGrok(JSON.stringify({ jsonrpc: "2.0", ...message })));
  const update = (value: Json, meta?: Json, sessionId = SESSION) =>
    grok({
      method: "session/update",
      params: { sessionId, update: value, ...(meta === undefined ? {} : { _meta: meta }) },
    });
  const notify = (method: string, value: Json) =>
    grok({ method, params: { sessionId: SESSION, update: value } });
  let nextId = 0;
  const prompt = (promptId: string) => {
    const id = `prompt-${(nextId += 1)}`;
    t3({ id, method: "session/prompt", params: { sessionId: SESSION, _meta: { promptId } } });
    return () => {
      notify("_x.ai/session_notification", {
        sessionUpdate: "turn_completed",
        prompt_id: promptId,
      });
      return grok({ id, result: { stopReason: "end_turn" } });
    };
  };
  const advance = (millis: number) => {
    time += millis;
    for (const timer of timers.splice(0)) {
      if (timer.at <= time) timer.run();
      else timers.push(timer);
    }
    return take();
  };
  if (options.open !== false) {
    t3({ id: "new", method: "session/new", params: { cwd: "/work" } });
    grok({
      id: "new",
      result: {
        sessionId: SESSION,
        models: {
          currentModelId: "grok-4.7",
          availableModels: [{ modelId: "grok-4.7", _meta: { totalContextTokens: 1_000 } }],
        },
      },
    });
  }
  /** The next Grok process of the same adapter. */
  const reconnect = () => {
    const next = bridge.connect({ deliver: () => {}, schedule: () => {}, now: () => time });
    return {
      grok: (message: Json) => next.fromGrok(JSON.stringify(message)),
      t3: (message: Json) => next.toGrok(JSON.stringify(message)),
    };
  };
  return { advance, bridge, connection, grok, notify, prompt, reconnect, t3, update };
}

const shellStarted = {
  sessionUpdate: "tool_call_update",
  toolCallId: "shell",
  status: "completed",
  rawOutput: { type: "BackgroundTaskStarted", task_id: TASK },
};
const monitorStarted = {
  sessionUpdate: "tool_call_update",
  toolCallId: "monitor",
  status: "completed",
  rawOutput: { type: "Monitor", taskId: TASK, persistent: false },
};
const taskCompleted = (snapshot: Json = {}, willWake = true) => ({
  sessionUpdate: "task_completed",
  task_snapshot: {
    task_id: TASK,
    kind: "bash",
    description: "Build the app",
    output: "done\n",
    exit_code: 0,
    ...snapshot,
  },
  will_wake: willWake,
});
const text = (value: string, kind = "agent_message_chunk") => ({
  sessionUpdate: kind,
  content: { type: "text", text: value },
});
const updatesOf = (messages: ReadonlyArray<Json>) =>
  messages.flatMap((message) =>
    message.method === "session/update" ? [message.params.update] : [],
  );

describe("background work", () => {
  it("reports a shell as running until Grok says its task completed", () => {
    const { bridge, notify, update } = connect();
    expect(updatesOf(update(shellStarted))).toMatchObject([
      { toolCallId: "shell", status: "in_progress" },
    ]);
    // Grok 1.0.97 sends output with no status, and exit code 0 while the command still runs.
    expect(
      updatesOf(
        update({
          sessionUpdate: "tool_call_update",
          toolCallId: "shell",
          rawOutput: { type: "Bash", output_for_prompt: "one\n", exit_code: 0 },
        }),
      ),
    ).toMatchObject([{ toolCallId: "shell", status: "in_progress" }]);
    expect(bridge.hasRunningWork(SESSION)).toBe(true);

    expect(updatesOf(notify("_x.ai/task_completed", taskCompleted()))).toMatchObject([
      {
        toolCallId: "shell",
        status: "completed",
        rawOutput: { output_for_prompt: "done\n", exit_code: 0, completed: true },
      },
    ]);
    expect(bridge.hasRunningWork(SESSION)).toBe(false);
    expect(bridge.takeNotification(SESSION)).toMatchObject({
      outcome: "completed",
      summary: 'Command "Build the app" finished (exit 0)',
    });
    expect(bridge.takeNotification(SESSION)).toBeNull();
  });

  it("fails a shell that exits with an error, and says nothing when no wake follows", () => {
    const { bridge, notify, update } = connect();
    update(shellStarted);
    expect(
      updatesOf(notify("_x.ai/task_completed", taskCompleted({ exit_code: 2 }, false))),
    ).toMatchObject([{ toolCallId: "shell", status: "failed" }]);
    expect(bridge.takeNotification(SESSION)).toBeNull();
  });

  it("ends a shell Grok killed or read to its end, with the output seen so far", () => {
    for (const call of [
      { title: "kill_command_or_subagent", rawInput: { variant: "KillTask", task_id: TASK } },
      {
        title: "get_command_or_subagent_output",
        rawOutput: { type: "TaskOutput", Result: { task_id: TASK, status: "completed" } },
      },
    ]) {
      const { update } = connect();
      update(shellStarted);
      update({
        sessionUpdate: "tool_call_update",
        toolCallId: "shell",
        rawOutput: { type: "Bash", output_for_prompt: "partial\n" },
      });
      const received = update({
        sessionUpdate: "tool_call_update",
        toolCallId: "other",
        status: "completed",
        ...call,
      });
      expect(updatesOf(received)).toMatchObject([
        { toolCallId: "other" },
        {
          toolCallId: "shell",
          status: "completed",
          rawOutput: { output_for_prompt: "partial\n" },
        },
      ]);
    }
  });

  it("keeps a wake for the run after the one that is ending", () => {
    const { bridge, grok, notify, prompt, update } = connect();
    const answer = prompt("t3-1");
    update(shellStarted);
    answer();

    expect(notify("_x.ai/task_completed", taskCompleted())).toEqual([]);
    expect(update(text("The build is done."), { promptId: WAKE })).toEqual([]);
    // What the wake asks for has to wait with it.
    expect(
      grok({ id: 3, method: "session/request_permission", params: { sessionId: SESSION } }),
    ).toEqual([]);
    expect(bridge.hasPendingReply(SESSION)).toBe(false);
  });

  it("releases a held wake in order once the turn ended", () => {
    const { advance, bridge, notify, prompt, update } = connect();
    const answer = prompt("t3-1");
    update(shellStarted);
    answer();
    notify("_x.ai/task_completed", taskCompleted());
    update(text("The build is done."), { promptId: WAKE });

    bridge.turnEnded(SESSION);
    expect(updatesOf(advance(0))).toMatchObject([
      { toolCallId: "shell", status: "completed" },
      { content: { text: "The build is done." } },
    ]);
  });

  it("does not hide a wake for good when the turn never ends", () => {
    const { advance, prompt, update } = connect();
    prompt("t3-1")();
    expect(update(text("Hello again."), { promptId: WAKE })).toEqual([]);
    expect(advance(9_999)).toEqual([]);
    expect(updatesOf(advance(1))).toMatchObject([{ content: { text: "Hello again." } }]);
  });

  it("holds a later wake for its own full wait", () => {
    const { advance, bridge, prompt, update } = connect();
    prompt("t3-1")();
    update(text("First wake."), { promptId: WAKE });
    bridge.turnEnded(SESSION);
    expect(advance(9_000)).toHaveLength(1);
    prompt("t3-2")();
    expect(update(text("Second wake."), { promptId: `${WAKE}-2` })).toEqual([]);
    expect(advance(1_000)).toEqual([]);
  });

  it("shows replies to a monitor in the turn the monitor keeps open", () => {
    const { bridge, notify, prompt, update } = connect();
    const answer = prompt("t3-1");
    update(monitorStarted);
    answer();
    expect(bridge.isDetached("monitor")).toBe(false);
    expect(update(text("Saw a tick."), { promptId: "notifications-1" })).toHaveLength(1);

    notify("_x.ai/task_completed", taskCompleted({ kind: "monitor" }));
    // The reply that was already under way still belongs to this turn. The next one does not.
    expect(update(text(" Still going."), { promptId: "notifications-1" })).toHaveLength(1);
    expect(update(text("It ended."), { promptId: WAKE })).toEqual([]);
  });

  it("waits for a reply Grok has started but not written yet", () => {
    const { bridge, grok, notify } = connect();
    const working = (runningPromptId?: string) =>
      grok({
        method: "_x.ai/queue/changed",
        params: { sessionId: SESSION, entries: [], runningPromptId },
      });
    working(WAKE);
    expect(bridge.hasPendingReply(SESSION)).toBe(true);
    notify("_x.ai/session_notification", { sessionUpdate: "turn_completed", prompt_id: WAKE });
    expect(bridge.hasPendingReply(SESSION)).toBe(false);
  });

  it("lets a persistent monitor run on without its turn", () => {
    const { bridge, update } = connect();
    update({ ...monitorStarted, rawOutput: { ...monitorStarted.rawOutput, persistent: true } });
    expect(bridge.isBackgroundTool("monitor")).toBe(true);
    expect(bridge.isDetached("monitor")).toBe(true);
  });

  it("reads the notices older CLIs only wrote in the transcript", () => {
    const { bridge, update } = connect();
    // Those announced the monitor itself in plain text as well.
    expect(
      updatesOf(
        update({
          ...monitorStarted,
          rawOutput: { type: "Text", text: `Monitor started (task ${TASK}, timeout 36000000ms).` },
        }),
      ),
    ).toMatchObject([{ toolCallId: "monitor", status: "in_progress" }]);
    expect(bridge.isDetached("monitor")).toBe(false);
    expect(
      updatesOf(update(text(`Monitor "${TASK}" ended: exited (code 1)`, "user_message_chunk"))),
    ).toMatchObject([
      { sessionUpdate: "user_message_chunk" },
      { toolCallId: "monitor", status: "failed" },
    ]);
    expect(
      update(text(`Background subagent "${CHILD}" completed successfully.`, "user_message_chunk")),
    ).toMatchObject([
      { method: "session/update" },
      {
        method: "_x.ai/session_notification",
        params: { update: { sessionUpdate: "subagent_finished", child_session_id: CHILD } },
      },
    ]);
  });
});

it("keeps a session its replacement process already serves", () => {
  const { bridge, connection, reconnect, update } = connect();
  update(shellStarted);
  const replacement = reconnect();
  replacement.t3({ id: "load", method: "session/load", params: { sessionId: SESSION } });
  replacement.grok({ id: "load", result: {} });
  connection.close();
  expect(bridge.hasRunningWork(SESSION)).toBe(false);
  replacement.grok({
    method: "_x.ai/queue/changed",
    params: { sessionId: SESSION, runningPromptId: WAKE },
  });
  expect(bridge.hasPendingReply(SESSION)).toBe(true);
});

describe("context usage", () => {
  it("turns Grok's token totals into usage updates with the model's window", () => {
    const { bridge, notify, update } = connect();
    expect(updatesOf(update(text("Hi"), { totalTokens: 250 }))).toMatchObject([
      { sessionUpdate: "usage_update", used: 250, size: 1_000 },
      { content: { text: "Hi" } },
    ]);
    expect(updatesOf(update(text(" there"), { totalTokens: 250 }))).toHaveLength(1);
    expect(bridge.contextWindow("grok-4.7")).toBe(1_000);
    // The adapter ends a reply on its usage update, so each reply repeats the total.
    expect(
      updatesOf(
        notify("_x.ai/session_notification", { sessionUpdate: "turn_completed", prompt_id: "x" }),
      ),
    ).toMatchObject([{ sessionUpdate: "usage_update", used: 250 }]);
  });

  it("ignores a total that is not a token count", () => {
    const { update } = connect();
    for (const totalTokens of [-1, 1.5, "12", null]) {
      expect(updatesOf(update(text("Hi"), { totalTokens }))).toHaveLength(1);
    }
  });
});

describe("plans", () => {
  const plan = "# Plan\n\n- Add a file";
  const plansOf = (messages: ReadonlyArray<Json>) =>
    updatesOf(messages).flatMap((value) =>
      value.sessionUpdate === "plan_update" ? [value.plan.content] : [],
    );
  const exitPlanMode = (planContent?: string) => ({
    id: 7,
    method: "_x.ai/exit_plan_mode",
    params: { sessionId: SESSION, toolCallId: "exit", planContent },
  });

  it("captures the plan Grok hands over, before the request it waits on", () => {
    const { grok, prompt } = connect();
    prompt("t3-1");
    const received = grok(exitPlanMode(plan));
    expect(plansOf(received)).toEqual([plan]);
    expect(received.at(-1)).toMatchObject({ id: 7, method: "_x.ai/exit_plan_mode" });
  });

  it("captures the plan file once, and falls back to it", () => {
    const { grok, prompt, update } = connect();
    prompt("t3-1");
    const write = {
      sessionUpdate: "tool_call_update",
      toolCallId: "write",
      rawInput: { file_path: "/Users/ada/.grok/sessions/a/b/plan.md", content: plan },
    };
    expect(plansOf(update(write))).toEqual([plan]);
    expect(plansOf(update({ ...write, status: "completed" }))).toEqual([]);
    expect(plansOf(grok(exitPlanMode()))).toEqual([]);
    expect(
      plansOf(
        update({ ...write, toolCallId: "w2", rawInput: { path: "/tmp/plan.md", content: "x" } }),
      ),
    ).toEqual([]);
  });
});

describe("questions", () => {
  const params = { sessionId: SESSION, toolCallId: "ask", questions: [{ question: "Tabs?" }] };

  it("asks through a standard form and answers in Grok's words", () => {
    const { grok, t3 } = connect();
    expect(grok({ id: 4, method: "_x.ai/ask_user_question", params })).toMatchObject([
      {
        id: 4,
        method: "elicitation/create",
        params: { mode: "form", message: "Tabs?", _meta: { [GROK_QUESTION_META]: params } },
      },
    ]);
    const answer = { outcome: "accepted", answers: { "Tabs?": ["Yes"] } };
    expect(
      t3({
        id: 4,
        result: { action: "accept", content: {}, _meta: { [GROK_ANSWER_META]: answer } },
      }),
    ).toEqual({ jsonrpc: "2.0", id: 4, result: answer });
  });

  it("tells Grok when the user dismissed the question", () => {
    const { grok, t3 } = connect();
    grok({ id: 4, method: "x.ai/ask_user_question", params });
    expect(t3({ id: 4, result: { action: "cancel" } })).toMatchObject({
      result: { outcome: "cancelled" },
    });
    // Later answers with that id belong to other requests.
    const other = { jsonrpc: "2.0", id: 4, result: { action: "cancel" } };
    expect(t3(other)).toEqual(other);
  });
});

describe("handshake and loading", () => {
  it("adds what Grok expects to initialize and cancel", () => {
    const { t3 } = connect();
    expect(
      t3({ id: 1, method: "initialize", params: { _meta: { kept: 1 } } }).params._meta,
    ).toEqual({
      kept: 1,
      clientType: "extension",
    });
    expect(t3({ method: "session/cancel", params: { sessionId: SESSION } }).params).toEqual({
      sessionId: SESSION,
      _meta: { cancelTrigger: "ctrl_c" },
    });
  });

  it("settles a load whose replay went quiet, and drops the late answer", () => {
    const { advance, grok, t3, update } = connect({ open: false });
    t3({ id: "load", method: "session/load", params: { sessionId: SESSION } });
    expect(advance(60_000)).toEqual([]);
    update(text("Earlier"), { isReplay: true });
    expect(advance(1_500)).toEqual([]);
    update(text("reply"), { isReplay: true });
    expect(advance(1_999)).toEqual([]);
    expect(advance(1)).toEqual([{ jsonrpc: "2.0", id: "load", result: {} }]);
    expect(grok({ id: "load", result: { models: null } })).toEqual([]);
  });

  it("does not act on the past a loaded session replays", () => {
    const { bridge, grok, t3, update } = connect();
    update(shellStarted);
    t3({ id: "load", method: "session/load", params: { sessionId: SESSION } });
    const replayed = {
      method: "_x.ai/session/update",
      params: { sessionId: SESSION, update: taskCompleted(), _meta: { isReplay: true } },
    };
    expect(grok(replayed)).toHaveLength(1);
    expect(bridge.hasRunningWork(SESSION)).toBe(true);
    expect(
      updatesOf(update({ ...shellStarted, toolCallId: "old" }, { isReplay: true, totalTokens: 9 })),
    ).toEqual([{ ...shellStarted, toolCallId: "old" }]);
    expect(bridge.isBackgroundTool("old")).toBe(false);
  });
});

it("ignores what a replaced process still says about the session", () => {
  const { bridge, grok, reconnect } = connect();
  const replacement = reconnect();
  replacement.t3({ id: "load", method: "session/load", params: { sessionId: SESSION } });
  replacement.grok({ id: "load", result: {} });
  grok({ method: "_x.ai/queue/changed", params: { sessionId: SESSION, runningPromptId: WAKE } });
  expect(bridge.hasPendingReply(SESSION)).toBe(false);
});
