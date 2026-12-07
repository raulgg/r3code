import { describe, expect, it } from "vite-plus/test";

import { nextR3Version, parseR3Version, resolveR3UpdateTarget } from "./r3Release.ts";

const releases = (...tags: ReadonlyArray<string>) => tags.map((tag_name) => ({ tag_name }));

describe("parseR3Version", () => {
  it("splits the T3 base from R3's own version", () => {
    expect(parseR3Version("0.1.15-r3.0.1.2")).toEqual({ base: "0.1.15", r3: "0.1.2" });
    expect(parseR3Version("0.1.15")).toBeUndefined();
    expect(parseR3Version("0.1.15-nightly.20261201.5")).toBeUndefined();
    expect(parseR3Version("0.1.15-r3.1")).toBeUndefined();
  });
});

describe("nextR3Version", () => {
  it("starts at the initial R3 version above the pre-R3 plain release", () => {
    expect(nextR3Version({ base: "0.1.15", bump: "none", releases: releases("v0.1.14") })).toEqual({
      version: "0.1.15-r3.0.1.0",
    });
  });

  it("keeps R3's version on an upstream release and bumps it for fork releases", () => {
    const released = releases("v0.1.15-r3.0.1.0", "v0.1.14");
    expect(nextR3Version({ base: "0.1.16", bump: "none", releases: released })).toEqual({
      version: "0.1.16-r3.0.1.0",
    });
    expect(nextR3Version({ base: "0.1.15", bump: "patch", releases: released })).toEqual({
      version: "0.1.15-r3.0.1.1",
    });
    expect(nextR3Version({ base: "0.1.15", bump: "minor", releases: released })).toEqual({
      version: "0.1.15-r3.0.2.0",
    });
    expect(nextR3Version({ base: "0.1.15", bump: "major", releases: released })).toEqual({
      version: "0.1.15-r3.1.0.0",
    });
  });

  it("compares R3 parts numerically", () => {
    expect(
      nextR3Version({
        base: "0.1.15",
        bump: "patch",
        releases: releases("v0.1.15-r3.0.1.9", "v0.1.15-r3.0.1.10"),
      }),
    ).toEqual({ version: "0.1.15-r3.0.1.11" });
  });

  it("refuses versions that updaters would not install", () => {
    expect(
      nextR3Version({ base: "0.1.14", bump: "patch", releases: releases("v0.1.14") }),
    ).toHaveProperty("refusal");
    expect(
      nextR3Version({ base: "0.1.15", bump: "none", releases: releases("v0.1.15-r3.0.1.0") }),
    ).toEqual({ refusal: "R3 Code 0.1.15-r3.0.1.0 is already released." });
    expect(
      nextR3Version({ base: "0.1.15", bump: "none", releases: releases("v0.1.16-r3.0.1.0") }),
    ).toHaveProperty("refusal");
  });

  it("ignores drafts", () => {
    expect(
      nextR3Version({
        base: "0.1.15",
        bump: "none",
        releases: [{ tag_name: "v0.1.15-r3.0.1.0", draft: true }],
      }),
    ).toEqual({ version: "0.1.15-r3.0.1.0" });
  });
});

describe("resolveR3UpdateTarget", () => {
  const released = releases("v0.1.16-r3.0.1.1", "v0.1.16-r3.0.1.0", "v0.1.15-r3.0.1.0");

  it("installs the newest R3 build of a plain T3 version", () => {
    expect(
      resolveR3UpdateTarget({
        requested: "0.1.16",
        current: "0.1.15-r3.0.1.0",
        releases: released,
      }),
    ).toEqual({ targetVersion: "0.1.16-r3.0.1.1" });
  });

  it("refuses when R3 has not released that T3 version or the host is already on it", () => {
    expect(
      resolveR3UpdateTarget({
        requested: "0.1.17",
        current: "0.1.16-r3.0.1.1",
        releases: released,
      }),
    ).toEqual({ refusal: "R3 Code has no release of T3 Code 0.1.17 yet." });
    expect(
      resolveR3UpdateTarget({
        requested: "0.1.16",
        current: "0.1.16-r3.0.1.1",
        releases: released,
      }),
    ).toHaveProperty("refusal");
  });

  it("passes exact versions and non-R3 hosts through", () => {
    expect(
      resolveR3UpdateTarget({
        requested: "0.1.16-r3.0.1.0",
        current: "0.1.15-r3.0.1.0",
        releases: released,
      }),
    ).toEqual({ targetVersion: "0.1.16-r3.0.1.0" });
    expect(
      resolveR3UpdateTarget({ requested: "0.1.16", current: "0.1.15", releases: released }),
    ).toEqual({ targetVersion: "0.1.16" });
  });
});
