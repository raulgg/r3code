// R3 Code fork (see FORK.md): product analytics are off for good. server.ts imports this module
// under the name AnalyticsService, so the real service is never built: no install id, nothing sent.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AnalyticsService } from "./AnalyticsService.ts";

export const layer = Layer.succeed(
  AnalyticsService,
  AnalyticsService.of({
    record: Effect.fn("R3NoAnalytics.record")(function () {
      return Effect.succeed(false);
    }),
    flush: Effect.void,
    recordOwners: Effect.fn("R3NoAnalytics.recordOwners")(function () {
      return Effect.void;
    }),
  }),
);
