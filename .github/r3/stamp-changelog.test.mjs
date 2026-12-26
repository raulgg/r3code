// R3 Code fork (see FORK.md).
import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";
import * as NodeURL from "node:url";

import {
  effectiveBump,
  latestPublishedR3,
  planStamp,
  unreleasedState,
} from "./stamp-changelog.mjs";

const script = NodeURL.fileURLToPath(new URL("./stamp-changelog.mjs", import.meta.url));

const notes = `## Always different from T3 Code

- Stays.

## Unreleased

### Added

- **Paper links.** A Paper link in chat opens in the Paper app.

## r3.0.1.8

### Changed

- Older.
`;

const stamped = `## Always different from T3 Code

- Stays.

## Unreleased

## r3.0.1.9

### Added

- **Paper links.** A Paper link in chat opens in the Paper app.

## r3.0.1.8

### Changed

- Older.
`;

const empty = `## Unreleased

## r3.0.1.8
`;

NodeTest.test("notes under Unreleased are waiting, and an empty section is not", () => {
  NodeAssert.equal(unreleasedState(notes), "pending");
  NodeAssert.equal(unreleasedState(empty), "empty");
  NodeAssert.equal(
    unreleasedState("## Always different from T3 Code\n\n- Stays.\n\n## Unreleased\n\n### Added\n"),
    "empty",
  );
});

NodeTest.test(
  "a version heading before Unreleased, a duplicate, or a missing heading fails",
  () => {
    NodeAssert.throws(
      () => unreleasedState("## r3.0.1.9\n\n- Note.\n\n## Unreleased\n"),
      /before ## Unreleased/,
    );
    NodeAssert.throws(
      () => unreleasedState("## Unreleased\n\n## Unreleased\n"),
      /more than one ## Unreleased/,
    );
    NodeAssert.throws(() => unreleasedState("# R3 Code changelog\n"), /missing ## Unreleased/);
    NodeAssert.throws(
      () => unreleasedState("## Unreleased\n\n## Notes\n"),
      /unexpected heading after ## Unreleased/,
    );
  },
);

NodeTest.test("stamping names Unreleased and leaves the notes under that version", () => {
  const planned = planStamp(notes, "0.1.17-r3.0.1.9", "0.1.8");
  NodeAssert.equal(planned.action, "stamp");
  NodeAssert.equal(planned.markdown, stamped);
  const again = planStamp(planned.markdown, "0.1.18-r3.0.1.9", "0.1.9");
  NodeAssert.equal(again.action, "keep");
  NodeAssert.equal(again.markdown, stamped);
});

NodeTest.test("the same R3 version keeps an empty section and refuses waiting notes", () => {
  const planned = planStamp(empty, "0.1.18-r3.0.1.8", "0.1.8");
  NodeAssert.equal(planned.action, "keep");
  NodeAssert.equal(planned.markdown, empty);
  NodeAssert.throws(
    () => planStamp(notes, "0.1.17-r3.0.1.8", "0.1.8"),
    /still has notes, and this release keeps r3\.0\.1\.8/,
  );
  NodeAssert.throws(
    () => planStamp(empty, "0.1.17-r3.0.1.9", "0.1.8"),
    /no notes to publish as r3\.0\.1\.9/,
  );
});

NodeTest.test(
  "a hand-written future heading fails, including one below the version being cut",
  () => {
    const future = notes.replace("## r3.0.1.8", "## r3.0.1.10\n\n## r3.0.1.8");
    NodeAssert.throws(
      () => planStamp(future, "0.1.17-r3.0.1.9", "0.1.8"),
      /## r3\.0\.1\.10, which is newer than r3\.0\.1\.9/,
    );
    NodeAssert.throws(
      () => planStamp(future, "0.2.0-r3.0.2.0", "0.1.8"),
      /## r3\.0\.1\.10 above the published r3\.0\.1\.8/,
    );
  },
);

NodeTest.test("a waiting batch becomes a patch, and an empty section cannot be a bump", () => {
  NodeAssert.equal(effectiveBump("none", "pending"), "patch");
  NodeAssert.equal(effectiveBump("none", "empty"), "none");
  NodeAssert.equal(effectiveBump("patch", "pending"), "patch");
  NodeAssert.equal(effectiveBump("minor", "pending"), "minor");
  NodeAssert.equal(effectiveBump("major", "pending"), "major");
  NodeAssert.throws(() => effectiveBump("patch", "empty"), /no notes/);
  NodeAssert.throws(() => effectiveBump("minor", "empty"), /no notes/);
  NodeAssert.throws(() => effectiveBump("sideways", "pending"), /Unknown bump/);
});

NodeTest.test("the newest published R3 part ignores drafts and plain T3 tags", () => {
  NodeAssert.equal(
    latestPublishedR3([
      { tagName: "v0.1.17-r3.0.1.9", isDraft: false },
      { tagName: "v0.1.17-r3.0.1.10", isDraft: true },
      { tagName: "v0.1.18", isDraft: false },
      { tag_name: "v0.1.17-r3.0.1.8", draft: false },
    ]),
    "0.1.9",
  );
  NodeAssert.equal(latestPublishedR3([]), "");
});

NodeTest.test("the command writes the stamped changelog", () => {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "r3-changelog-"));
  const file = NodePath.join(directory, "R3-CHANGELOG.md");
  NodeFS.writeFileSync(file, notes);
  const result = NodeChildProcess.spawnSync(
    process.execPath,
    [script, "stamp", file, "0.1.17-r3.0.1.9", "0.1.8"],
    { encoding: "utf8" },
  );
  NodeAssert.equal(result.status, 0, result.stderr);
  NodeAssert.equal(result.stdout, "stamp\n");
  NodeAssert.equal(NodeFS.readFileSync(file, "utf8"), stamped);
  const state = NodeChildProcess.spawnSync(process.execPath, [script, "pending", file], {
    encoding: "utf8",
  });
  NodeAssert.equal(state.stdout, "empty\n");
});

NodeTest.test("the repo changelog has an Unreleased section the release can read", () => {
  const markdown = NodeFS.readFileSync(new URL("../../R3-CHANGELOG.md", import.meta.url), "utf8");
  NodeAssert.match(unreleasedState(markdown), /^(pending|empty)$/);
});

NodeTest.test(
  "the release workflow stamps Unreleased and promotes a waiting batch to patch",
  () => {
    const workflow = NodeFS.readFileSync(
      new URL("../workflows/r3-release.yml", import.meta.url),
      "utf8",
    );
    NodeAssert.match(workflow, /stamp-changelog\.mjs bump/);
    NodeAssert.match(workflow, /stamp-changelog\.mjs" stamp/);
    NodeAssert.match(workflow, /cp \.github\/r3\/stamp-changelog\.mjs/);
    const copyAt = workflow.indexOf("cp .github/r3/stamp-changelog.mjs");
    const mergeAt = workflow.indexOf('node "$RUNNER_TEMP/merge-upstream.mjs" merge');
    NodeAssert.ok(copyAt !== -1 && mergeAt !== -1 && copyAt < mergeAt);
    NodeAssert.match(workflow, /stamp-changelog\.mjs latest/);
    NodeAssert.match(workflow, /latest_r3:/);
    NodeAssert.match(workflow, /Unreleased notes are waiting, so this release bumps the R3 patch/);
  },
);
