// R3 Code fork (see FORK.md): product analytics are off for good. server.ts imports this module
// under the name AnalyticsService, so the real service is never built: no install id, nothing sent.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { AnalyticsService } from "./AnalyticsService.ts";

const offStatus = { effectiveTier: "off", configuredTier: "off" } as const;

export const layer = Layer.succeed(
  AnalyticsService,
  AnalyticsService.of({
    status: Effect.succeed(offStatus),
    statusChanges: Stream.concat(Stream.succeed(offStatus), Stream.never),
    record: Effect.fn("R3NoAnalytics.record")(function () {
      return Effect.succeed(false);
    }),
    recordError: Effect.fn("R3NoAnalytics.recordError")(function () {
      return Effect.succeed(false);
    }),
    setTier: Effect.fn("R3NoAnalytics.setTier")(function () {
      return Effect.succeed(offStatus);
    }),
    flush: Effect.void,
    recordOwners: Effect.fn("R3NoAnalytics.recordOwners")(function () {
      return Effect.void;
    }),
    watchOwners: Effect.fn("R3NoAnalytics.watchOwners")(function () {
      return Effect.void;
    }),
  }),
);
