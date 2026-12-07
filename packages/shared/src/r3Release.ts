// R3 Code fork: release versions are `<T3 version>-r3.<major>.<minor>.<patch>` (see FORK.md).
// Semver ranks `0.1.15-r3.0.1.1` above `0.1.15-r3.0.1.0` and below plain `0.1.15`.
import { compareSemverVersions } from "./semver.ts";

const R3_VERSION = /^(\d+\.\d+\.\d+)-r3\.(\d+)\.(\d+)\.(\d+)$/;
const PLAIN_VERSION = /^\d+\.\d+\.\d+$/;
const RELEASE_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

const R3_INITIAL_VERSION = "0.1.0";

export type R3Bump = "none" | "patch" | "minor" | "major";

export interface R3Version {
  /** The T3 Code release this build is based on. */
  readonly base: string;
  /** R3 Code's own `major.minor.patch`. */
  readonly r3: string;
}

export function parseR3Version(version: string): R3Version | undefined {
  const match = R3_VERSION.exec(version.trim());
  if (match === null) return undefined;
  const [, base = "", major = "", minor = "", patch = ""] = match;
  return { base, r3: `${Number(major)}.${Number(minor)}.${Number(patch)}` };
}

export const isR3Version = (version: string): boolean => parseR3Version(version) !== undefined;

const formatR3Version = (version: R3Version): string => `${version.base}-r3.${version.r3}`;

interface ReleaseTag {
  readonly tag_name: string;
  readonly draft?: boolean | undefined;
}

const publishedVersions = (releases: ReadonlyArray<ReleaseTag>): ReadonlyArray<string> =>
  releases.flatMap((release) => {
    const version = release.draft ? undefined : RELEASE_TAG.exec(release.tag_name)?.[1];
    return version === undefined ? [] : [version];
  });

const newest = (versions: ReadonlyArray<string>): string | undefined =>
  versions.reduce<string | undefined>(
    (best, version) =>
      best === undefined || compareSemverVersions(version, best) > 0 ? version : best,
    undefined,
  );

function bumpR3(r3: string, bump: R3Bump): string {
  const [major = 0, minor = 0, patch = 0] = r3.split(".").map(Number);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  if (bump === "patch") return `${major}.${minor}.${patch + 1}`;
  return r3;
}

/**
 * The next release on T3 Code `base`: the newest R3 part bumped by `bump`, or the initial R3
 * version for the first R3 release. Refused unless it sorts above every published release,
 * since updaters only install newer versions.
 */
export function nextR3Version(input: {
  readonly base: string;
  readonly bump: R3Bump;
  readonly releases: ReadonlyArray<ReleaseTag>;
}): { readonly version: string } | { readonly refusal: string } {
  const versions = publishedVersions(input.releases);
  const newestR3 = newest(versions.filter(isR3Version));
  const r3 =
    newestR3 === undefined
      ? R3_INITIAL_VERSION
      : bumpR3(parseR3Version(newestR3)?.r3 ?? R3_INITIAL_VERSION, input.bump);
  const version = formatR3Version({ base: input.base, r3 });
  const latest = newest(versions);
  if (latest !== undefined && compareSemverVersions(version, latest) <= 0) {
    return {
      refusal:
        version === latest
          ? `R3 Code ${version} is already released.`
          : `R3 Code ${version} would sort below the released ${latest}, so no updater would install it.`,
    };
  }
  return { version };
}

/** Whether a host on `current` must look up which R3 build answers a request for `requested`. */
export const requestsPlainT3Version = (requested: string, current: string): boolean =>
  isR3Version(current) && PLAIN_VERSION.test(requested.trim());

/**
 * Official T3 Code clients ask an R3 host for plain T3 versions. Such a request installs the
 * newest R3 build of that T3 version; every other request passes through unchanged.
 */
export function resolveR3UpdateTarget(input: {
  readonly requested: string;
  readonly current: string;
  readonly releases: ReadonlyArray<ReleaseTag>;
}): { readonly targetVersion: string } | { readonly refusal: string } {
  const requested = input.requested.trim();
  if (!requestsPlainT3Version(requested, input.current)) return { targetVersion: requested };
  const build = newest(
    publishedVersions(input.releases).filter(
      (version) => parseR3Version(version)?.base === requested,
    ),
  );
  if (build === undefined) {
    return { refusal: `R3 Code has no release of T3 Code ${requested} yet.` };
  }
  if (compareSemverVersions(build, input.current) <= 0) {
    return {
      refusal: `This host already runs R3 Code ${input.current}; the newest R3 Code build of T3 Code ${requested} is ${build}.`,
    };
  }
  return { targetVersion: build };
}
