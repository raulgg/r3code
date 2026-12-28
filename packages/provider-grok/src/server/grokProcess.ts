import * as Clock from "effect/Clock";
import type * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import type * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import * as Scope from "effect/Scope";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import type { GrokBridge } from "./grokDialect.ts";

const encoder = new TextEncoder();

/** Spawns `grok` so that its stdin and stdout carry standard ACP. See `grokDialect.ts`. */
export const makeGrokProcessSpawner = (
  spawner: ChildProcessSpawner.ChildProcessSpawner["Service"],
  bridge: GrokBridge,
): ChildProcessSpawner.ChildProcessSpawner["Service"] =>
  ChildProcessSpawner.make((command) =>
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(command);
      const clock = yield* Clock.Clock;
      const run = yield* FiberSet.makeRuntime();
      const inbound = yield* Queue.unbounded<string, PlatformError.PlatformError | Cause.Done>();
      const connection = bridge.connect({
        deliver: (line) => Queue.offerUnsafe(inbound, line),
        schedule: (delayMillis, task) =>
          run(Effect.sleep(delayMillis).pipe(Effect.andThen(Effect.sync(task)))),
        now: () => clock.currentTimeMillisUnsafe(),
      });
      yield* Scope.addFinalizer(yield* Scope.Scope, Effect.sync(connection.close));

      yield* handle.stdout.pipe(
        Stream.decodeText,
        Stream.splitLines,
        Stream.runForEach((line) => Effect.sync(() => connection.fromGrok(line))),
        Effect.matchCauseEffect({
          onFailure: (cause) => Queue.failCause(inbound, cause),
          onSuccess: () => Effect.sync(connection.close).pipe(Effect.andThen(Queue.end(inbound))),
        }),
        Effect.forkScoped,
      );

      // The ACP client writes whole lines, but nothing in the types promises it.
      const decoder = new TextDecoder();
      let partial = "";
      const translate = (chunk: Uint8Array) => {
        const lines = (partial + decoder.decode(chunk, { stream: true })).split("\n");
        partial = lines.pop() ?? "";
        return encoder.encode(
          lines.map((line) => (line === "" ? "\n" : `${connection.toGrok(line)}\n`)).join(""),
        );
      };
      return ChildProcessSpawner.makeHandle({
        ...handle,
        stdin: Sink.mapInput(handle.stdin, translate),
        stdout: Stream.fromQueue(inbound).pipe(Stream.map((line) => encoder.encode(`${line}\n`))),
      });
    }),
  );
