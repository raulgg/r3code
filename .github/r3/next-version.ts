// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- standalone release script: reads the release list from stdin and prints the next version.
/// <reference types="node" />
// Prints the next R3 Code version (see FORK.md), or fails when no updater would install it.
// Usage: gh release list --json tagName,isDraft | node next-version.ts <T3 version> <bump>
import * as NodeFS from "node:fs";

import { nextR3Version } from "../../packages/shared/src/r3Release.ts";

const BUMPS = ["none", "patch", "minor", "major"] as const;

const [base = "", bumpArg = "none"] = process.argv.slice(2);
const bump = BUMPS.find((candidate) => candidate === bumpArg);
if (bump === undefined) throw new Error(`Unknown bump '${bumpArg}'; use ${BUMPS.join(", ")}.`);

const listed: ReadonlyArray<{ tagName: string; isDraft: boolean }> = JSON.parse(
  NodeFS.readFileSync(0, "utf8"),
);
const next = nextR3Version({
  base,
  bump,
  releases: listed.map((release) => ({ tag_name: release.tagName, draft: release.isDraft })),
});
if ("refusal" in next) throw new Error(next.refusal);
console.log(next.version);
