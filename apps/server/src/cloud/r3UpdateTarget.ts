// R3 Code fork (see FORK.md): official T3 Code clients ask for plain T3 versions, which this
// fork never publishes, so such a request installs the newest R3 build of that T3 version.
import { cliReleaseIndexPageUrl } from "@t3tools/shared/cliRelease";
import * as R3Release from "@t3tools/shared/r3Release";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import packageJson from "../../package.json" with { type: "json" };

const ReleaseIndex = Schema.Array(
  Schema.Struct({ tag_name: Schema.String, draft: Schema.optional(Schema.Boolean) }),
);
const decodeReleaseIndex = Schema.decodeUnknownEffect(Schema.fromJsonString(ReleaseIndex));

/** Fails with the reason to show the client. A custom release source is used as asked. */
export const resolveR3UpdateTarget = Effect.fn("cloud.r3_update_target.resolve")(function* (
  requested: string,
  options: { readonly httpClient: HttpClient.HttpClient; readonly customSource: boolean },
) {
  if (options.customSource || !R3Release.requestsPlainT3Version(requested, packageJson.version)) {
    return requested;
  }

  // The newest builds are on the first page; R3 publishes one release per build.
  const releases = yield* options.httpClient
    .execute(
      HttpClientRequest.get(cliReleaseIndexPageUrl(1)).pipe(
        HttpClientRequest.setHeader("Accept", "application/vnd.github+json"),
      ),
    )
    .pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.text),
      Effect.flatMap(decodeReleaseIndex),
      Effect.timeout(Duration.seconds(30)),
      Effect.mapError(() => `Could not list R3 Code releases to update to T3 Code ${requested}.`),
    );
  const resolved = R3Release.resolveR3UpdateTarget({
    requested,
    current: packageJson.version,
    releases,
  });
  return "refusal" in resolved ? yield* Effect.fail(resolved.refusal) : resolved.targetVersion;
});
