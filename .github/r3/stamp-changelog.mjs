// R3 Code fork (see FORK.md). The release names ## Unreleased when it publishes.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const BUMPS = new Set(["none", "patch", "minor", "major"]);
const RELEASE_VERSION = /^\d+\.\d+\.\d+-r3\.(\d+)\.(\d+)\.(\d+)$/;
const R3_PART = /^(\d+)\.(\d+)\.(\d+)$/;
const RELEASE_TAG = /^v\d+\.\d+\.\d+-r3\.(\d+)\.(\d+)\.(\d+)$/;

/** @param {string} part */
function partNumbers(part) {
  const match = R3_PART.exec(part);
  if (match === null) throw new Error(`Not an R3 version part: ${part}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** @param {string} left @param {string} right */
function compareR3(left, right) {
  const a = partNumbers(left);
  const b = partNumbers(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

/** @param {string} version */
export function r3PartFromReleaseVersion(version) {
  const match = RELEASE_VERSION.exec(version.trim());
  if (match === null) throw new Error(`Not an R3 version: ${version}`);
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
}

/**
 * @param {string} markdown
 * @returns {{ lines: string[], unreleasedAt: number, pending: boolean, parts: string[] }}
 */
function parseChangelog(markdown) {
  const lines = markdown.split("\n");
  let unreleasedAt = -1;
  /** @type {string[]} */
  const parts = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line === "## Unreleased") {
      if (unreleasedAt !== -1) {
        throw new Error("R3-CHANGELOG.md has more than one ## Unreleased heading.");
      }
      unreleasedAt = index;
      continue;
    }
    const version = /^## r3\.(\d+)\.(\d+)\.(\d+)$/.exec(line);
    if (version !== null) {
      if (unreleasedAt === -1) {
        throw new Error(
          `R3-CHANGELOG.md has ${line} before ## Unreleased. Move those notes under ## Unreleased.`,
        );
      }
      parts.push(`${Number(version[1])}.${Number(version[2])}.${Number(version[3])}`);
      continue;
    }
    if (line.startsWith("## ") && unreleasedAt !== -1) {
      throw new Error(`R3-CHANGELOG.md has an unexpected heading after ## Unreleased: ${line}`);
    }
  }
  if (unreleasedAt === -1) throw new Error("R3-CHANGELOG.md is missing ## Unreleased.");
  let end = lines.length;
  for (let index = unreleasedAt + 1; index < lines.length; index += 1) {
    if ((lines[index] ?? "").startsWith("## ")) {
      end = index;
      break;
    }
  }
  const pending = lines.slice(unreleasedAt + 1, end).some((line) => line.startsWith("- "));
  return { lines, unreleasedAt, pending, parts };
}

/** @param {string} markdown */
export function unreleasedState(markdown) {
  return parseChangelog(markdown).pending ? "pending" : "empty";
}

/**
 * A waiting batch ships as a patch. An explicit minor or major wins.
 * An empty Unreleased section cannot be a bump.
 * @param {string} requested
 * @param {string} state
 */
export function effectiveBump(requested, state) {
  if (!BUMPS.has(requested)) throw new Error(`Unknown bump '${requested}'.`);
  if (state !== "pending" && state !== "empty") {
    throw new Error(`Unknown changelog state '${state}'.`);
  }
  if (state === "pending" && requested === "none") return "patch";
  if (state === "empty" && requested !== "none") {
    throw new Error(`The R3 bump is ${requested}, and ## Unreleased has no notes.`);
  }
  return requested;
}

/** @param {unknown} releases */
export function latestPublishedR3(releases) {
  if (!Array.isArray(releases)) throw new Error("Release list must be an array.");
  let best = "";
  for (const release of releases) {
    if (release === null || typeof release !== "object") continue;
    const record = /** @type {Record<string, unknown>} */ (release);
    if (record["draft"] === true || record["isDraft"] === true) continue;
    const tag = typeof record["tagName"] === "string" ? record["tagName"] : record["tag_name"];
    if (typeof tag !== "string") continue;
    const match = RELEASE_TAG.exec(tag);
    if (match === null) continue;
    const part = `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
    if (best === "" || compareR3(part, best) > 0) best = part;
  }
  return best;
}

/** @param {string} markdown @param {string} target */
function withVersionHeading(markdown, target) {
  const parsed = parseChangelog(markdown);
  const lines = parsed.lines.slice();
  lines.splice(parsed.unreleasedAt, 1, "## Unreleased", "", `## r3.${target}`);
  return lines.join("\n");
}

/**
 * @param {string} markdown
 * @param {string} version
 * @param {string} [latestR3]
 * @returns {{ action: "keep" | "stamp", markdown: string }}
 */
export function planStamp(markdown, version, latestR3 = "") {
  const target = r3PartFromReleaseVersion(version);
  const parsed = parseChangelog(markdown);
  const latest = latestR3 === "" ? "" : partNumbers(latestR3).join(".");
  for (const part of parsed.parts) {
    if (compareR3(part, target) > 0) {
      throw new Error(
        `R3-CHANGELOG.md has ## r3.${part}, which is newer than r3.${target}. Move those notes under ## Unreleased.`,
      );
    }
    if (latest !== "" && compareR3(part, latest) > 0) {
      throw new Error(
        `R3-CHANGELOG.md has ## r3.${part} above the published r3.${latest}. Move those notes under ## Unreleased.`,
      );
    }
  }
  const hasTarget = parsed.parts.some((part) => compareR3(part, target) === 0);
  if (hasTarget) {
    if (latest !== "" && compareR3(target, latest) !== 0) {
      throw new Error(
        `## r3.${target} is in the changelog, and the published R3 version is r3.${latest}.`,
      );
    }
    if (parsed.pending) {
      throw new Error(`## Unreleased still has notes, and this release keeps r3.${target}.`);
    }
    return { action: "keep", markdown };
  }
  if (!parsed.pending) {
    throw new Error(`## Unreleased has no notes to publish as r3.${target}.`);
  }
  if (latest !== "" && compareR3(target, latest) <= 0) {
    throw new Error(`r3.${target} is not newer than the published r3.${latest}.`);
  }
  return { action: "stamp", markdown: withVersionHeading(markdown, target) };
}

function isDirectRun() {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  return import.meta.url === NodeURL.pathToFileURL(NodePath.resolve(entry)).href;
}

function usage() {
  throw new Error(
    "Usage: stamp-changelog.mjs <pending FILE | bump REQUESTED STATE | latest | check FILE VERSION LATEST | stamp FILE VERSION LATEST>",
  );
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "pending") {
    const file = args[0];
    if (file === undefined) usage();
    console.log(unreleasedState(NodeFS.readFileSync(file, "utf8")));
    return;
  }
  if (command === "bump") {
    const requested = args[0];
    const state = args[1];
    if (requested === undefined || state === undefined) usage();
    console.log(effectiveBump(requested, state));
    return;
  }
  if (command === "latest") {
    console.log(latestPublishedR3(JSON.parse(NodeFS.readFileSync(0, "utf8"))));
    return;
  }
  if (command === "check" || command === "stamp") {
    const file = args[0];
    const version = args[1];
    const latest = args[2] ?? "";
    if (file === undefined || version === undefined) usage();
    const current = NodeFS.readFileSync(file, "utf8");
    const planned = planStamp(current, version, latest);
    if (command === "stamp" && planned.action === "stamp") {
      NodeFS.writeFileSync(file, planned.markdown);
    }
    if (command === "stamp") console.log(planned.action);
    return;
  }
  usage();
}

if (isDirectRun()) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
