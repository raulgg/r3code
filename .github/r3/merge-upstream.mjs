// `merge vX.Y.Z` merges a release, keeping the fork's README.md, icons and small edits;
// `lockfile [file]` then puts the fork's packages back in upstream's lockfile (see FORK.md).
// The release also runs this next to the push token, so it uses only git and Node.js
// built-ins; only `lockfile` without a file runs anything else (`vp`).
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const UPSTREAM = "https://github.com/pingdotgg/t3code";
const LOCKFILE = "pnpm-lock.yaml";
const MAX_EDIT_LINES = 3;
const MARKER_SIZE = 40;
// R3's dev and nightly icons. A merge keeps these when both sides change one.
const FORK_ICONS = [
  "apps/web/public/apple-touch-icon.png",
  "apps/web/public/favicon-16x16.png",
  "apps/web/public/favicon-32x32.png",
  "apps/web/public/favicon.ico",
  "apps/web/public/icon-192x192.png",
  "apps/web/public/icon-512x512.png",
  "assets/dev/app-icon.icon/Assets/annotations.svg",
  "assets/dev/app-icon.icon/Assets/text.svg",
  "assets/dev/blueprint-ios-1024.png",
  "assets/dev/blueprint-macos-1024.png",
  "assets/dev/blueprint-universal-1024.png",
  "assets/dev/blueprint-web-apple-touch-180.png",
  "assets/dev/blueprint-web-favicon-16x16.png",
  "assets/dev/blueprint-web-favicon-32x32.png",
  "assets/dev/blueprint-web-favicon.ico",
  "assets/dev/blueprint-web-icon-192x192.png",
  "assets/dev/blueprint-web-icon-512x512.png",
  "assets/dev/blueprint-windows.ico",
  "assets/nightly/app-icon.icon/Assets/text.svg",
  "assets/nightly/nightly-ios-1024.png",
  "assets/nightly/nightly-macos-1024.png",
  "assets/nightly/nightly-universal-1024.png",
  "assets/nightly/nightly-web-apple-touch-180.png",
  "assets/nightly/nightly-web-favicon-16x16.png",
  "assets/nightly/nightly-web-favicon-32x32.png",
  "assets/nightly/nightly-web-favicon.ico",
  "assets/nightly/nightly-web-icon-192x192.png",
  "assets/nightly/nightly-web-icon-512x512.png",
  "assets/nightly/nightly-windows.ico",
];

const temp = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "r3-merge-"));
process.on("exit", () => NodeFS.rmSync(temp, { recursive: true, force: true }));

function run(command, args, { allowFailure = false, inherit = false } = {}) {
  const result = NodeChildProcess.spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stderr ?? ""}`);
  }
  return result;
}
const git = (...args) => run("git", args).stdout;

function report(text) {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    NodeFS.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  }
}

// The one place in `lines` where `block` occurs, or -1.
function indexOfOnly(lines, block) {
  const matches = lines.flatMap((_, start) =>
    block.every((line, offset) => lines[start + offset] === line) ? [start] : [],
  );
  return matches.length === 1 ? matches[0] : -1;
}

// Re-applies the fork's edit (base -> ours) to upstream's lines. Every resulting line is
// upstream's or the fork's own; undefined when the edit is large or its place is unclear.
function reapply(ours, base, theirs) {
  let head = 0;
  while (head < base.length && head < ours.length && base[head] === ours[head]) head += 1;
  let tail = 0;
  while (
    tail < base.length - head &&
    tail < ours.length - head &&
    base[base.length - 1 - tail] === ours[ours.length - 1 - tail]
  ) {
    tail += 1;
  }
  const removed = base.slice(head, base.length - tail);
  const added = ours.slice(head, ours.length - tail);
  if (Math.max(removed.length, added.length) > MAX_EDIT_LINES) return undefined;

  let at;
  if (removed.length > 0) at = indexOfOnly(theirs, removed);
  else if (head === 0) at = 0;
  else if (tail === 0) at = theirs.length;
  else {
    const before = indexOfOnly(theirs, [base[head - 1]]);
    at = before === -1 ? indexOfOnly(theirs, [base[head]]) : before + 1;
  }
  return at === -1 ? undefined : theirs.toSpliced(at, removed.length, ...added);
}

function resolveFile(file) {
  const stages = ["ours", "base", "theirs"].map((name) => NodePath.join(temp, name));
  for (const [index, stage] of [2, 1, 3].entries()) {
    const blob = run("git", ["show", `:${stage}:${file}`], { allowFailure: true });
    if (blob.status !== 0) return undefined; // Added, deleted or renamed on one side.
    NodeFS.writeFileSync(stages[index], blob.stdout);
  }
  const merged = run(
    "git",
    ["merge-file", "-p", "--diff3", `--marker-size=${MARKER_SIZE}`, ...stages],
    { allowFailure: true },
  );
  if (merged.status > 127) return undefined;

  const marker = (character) => character.repeat(MARKER_SIZE);
  const output = [];
  let sides;
  let side;
  for (const line of merged.stdout.split("\n")) {
    if (line.startsWith(marker("<"))) {
      sides = { ours: [], base: [], theirs: [] };
      side = "ours";
    } else if (sides && line.startsWith(marker("|"))) side = "base";
    else if (sides && line === marker("=")) side = "theirs";
    else if (sides && line.startsWith(marker(">"))) {
      const resolved = reapply(sides.ours, sides.base, sides.theirs);
      if (resolved === undefined) return undefined;
      output.push(...resolved);
      sides = undefined;
    } else (sides ? sides[side] : output).push(line);
  }
  return output.join("\n");
}

function merge(tag) {
  if (!/^v\d+\.\d+\.\d+$/u.test(tag ?? "")) throw new Error(`Not an upstream stable tag: ${tag}`);
  git("fetch", "--no-tags", UPSTREAM, `refs/tags/${tag}`);

  // README.md and the icons are the fork's own. The lockfile starts from upstream's; `lockfile`
  // adds to it.
  const attributes = NodePath.join(temp, "attributes");
  const ours = ["README.md", ...FORK_ICONS].map((file) => `/${file} merge=ours\n`).join("");
  NodeFS.writeFileSync(attributes, `${ours}/${LOCKFILE} merge=theirs\n`);
  const message = `chore: merge upstream ${tag}`;
  const config = [
    `core.attributesFile=${attributes}`,
    "merge.ours.driver=true",
    "merge.theirs.driver=cp -f %B %A",
  ].flatMap((setting) => ["-c", setting]);
  const mergeArgs = ["merge", "--no-edit", "--no-verify", "-m", message, "FETCH_HEAD"];
  const result = run("git", config.concat(mergeArgs), { allowFailure: true });
  if (result.status === 0) {
    console.log(result.stdout.trim().split("\n").at(-1));
    return;
  }

  const conflicts = git("diff", "--name-only", "--diff-filter=U", "-z").split("\0").filter(Boolean);
  if (conflicts.length === 0) throw new Error(`git merge failed:\n${result.stderr}`);
  const resolved = new Map(conflicts.map((file) => [file, resolveFile(file)]));
  const list = (files) => files.map((file) => `- \`${file}\``).join("\n");
  const unresolved = conflicts.filter((file) => resolved.get(file) === undefined);
  if (unresolved.length > 0) {
    git("merge", "--abort");
    report(
      `## Merge conflict with upstream ${tag}\n\nResolve by hand (see FORK.md), push \`main\`, then run the release again:\n\n${list(unresolved)}`,
    );
    throw new Error(`Merging upstream ${tag} needs a person: ${unresolved.join(", ")}`);
  }
  for (const [file, text] of resolved) {
    NodeFS.writeFileSync(file, text);
    git("add", "--", file);
  }
  git("commit", "--no-verify", "-m", message);
  report(`## Fork edits re-applied on upstream ${tag}\n\n${list(conflicts)}`);
}

// Each package's version, source and checksum. The file's last document is the workspace's.
function packagesOf(lockfile) {
  const start = lockfile.lastIndexOf("\npackages:\n");
  const end = lockfile.indexOf("\nsnapshots:\n", start);
  if (start === -1 || end === -1) throw new Error(`${LOCKFILE} has an unknown format.`);
  const entries = lockfile.slice(start, end).split(/\n(?= {2}\S)/u);
  return entries.slice(1).map((entry) => entry.trim());
}

function lockfile(source) {
  if (git("rev-parse", "HEAD") === git("rev-parse", "origin/main")) {
    console.log("Nothing was merged; keeping the lockfile.");
    return;
  }
  if (source) NodeFS.copyFileSync(source, LOCKFILE);
  else run("vp", ["install", "--lockfile-only", "--no-frozen-lockfile"], { inherit: true });

  // The fork brings no dependencies of its own, so anything new here is one nobody reviewed.
  const upstream = new Set(packagesOf(git("show", `HEAD^2:${LOCKFILE}`)));
  const added = packagesOf(NodeFS.readFileSync(LOCKFILE, "utf8")).filter((p) => !upstream.has(p));
  if (added.length > 0) {
    throw new Error(`${LOCKFILE} has packages upstream doesn't ship:\n${added.join("\n")}`);
  }
  git("add", "--", LOCKFILE);
  git("commit", "--amend", "--no-edit", "--no-verify", "--allow-empty");
}

const [command, argument] = process.argv.slice(2);
process.chdir(git("rev-parse", "--show-toplevel").trim());
if (command === "merge") merge(argument);
else if (command === "lockfile") lockfile(argument);
else throw new Error("Usage: merge-upstream.mjs merge vX.Y.Z | lockfile [file]");
