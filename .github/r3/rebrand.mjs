// R3 Code branding for release builds, applied on a throwaway build commit so main never
// carries it (see FORK.md). Run from the repo root after `vp install`.
// Every targeted replacement must match; when upstream moves one, the build fails here.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const root = process.cwd();
const here = NodePath.dirname(new URL(import.meta.url).pathname);
const NAME_FROM = "T3 Code";
const NAME_TO = "R3 Code";

const T3_MARK =
  "M33.4509 93V47.56H15.5309V37H64.3309V47.56H46.4109V93H33.4509ZM86.7253 93.96C82.832 93.96 78.9653 93.4533 75.1253 92.44C71.2853 91.3733 68.032 89.88 65.3653 87.96L70.4053 78.04C72.5386 79.5867 75.0186 80.8133 77.8453 81.72C80.672 82.6267 83.5253 83.08 86.4053 83.08C89.6586 83.08 92.2186 82.44 94.0853 81.16C95.952 79.88 96.8853 78.12 96.8853 75.88C96.8853 73.7467 96.0586 72.0667 94.4053 70.84C92.752 69.6133 90.0853 69 86.4053 69H80.4853V60.44L96.0853 42.76L97.5253 47.4H68.1653V37H107.365V45.4L91.8453 63.08L85.2853 59.32H89.0453C95.9253 59.32 101.125 60.8667 104.645 63.96C108.165 67.0533 109.925 71.0267 109.925 75.88C109.925 79.0267 109.099 81.9867 107.445 84.76C105.792 87.48 103.259 89.6933 99.8453 91.4C96.432 93.1067 92.0586 93.96 86.7253 93.96Z";
const R3_MARK = NodeFS.readFileSync(NodePath.join(here, "brand-source/r3-mark.txt"), "utf8").trim();
const T3_MARK_VIEWBOX = "15.5309 37 94.3941 56.96";
const R3_MARK_VIEWBOX = "14.0107 37 97.4345 56.96";

const read = (file) => NodeFS.readFileSync(NodePath.join(root, file), "utf8");
const write = (file, text) => NodeFS.writeFileSync(NodePath.join(root, file), text);

function replaceOnce(file, from, to) {
  const text = read(file);
  const count = text.split(from).length - 1;
  if (count !== 1) {
    throw new Error(`${file}: expected 1 match for ${JSON.stringify(from)}, found ${count}`);
  }
  write(file, text.replace(from, to));
}

// 1. Targeted edits: product name without "(Beta)", and installer file names.
replaceOnce(
  "apps/desktop/package.json",
  '"productName": "T3 Code (Beta)"',
  `"productName": "${NAME_TO}"`,
);
replaceOnce(
  "apps/desktop/src/app/DesktopEnvironment.ts",
  "displayName: `${APP_BASE_NAME} (${stageLabel})`,",
  'displayName: stageLabel === "Beta" ? APP_BASE_NAME : `${APP_BASE_NAME} (${stageLabel})`,',
);
replaceOnce(
  "apps/desktop/src/app/DesktopAppIdentity.ts",
  "`${environment.branding.baseName} ${environment.branding.stageLabel}`,",
  'environment.branding.stageLabel === "Beta" ? environment.branding.baseName : `${environment.branding.baseName} ${environment.branding.stageLabel}`,',
);
replaceOnce(
  "apps/web/src/branding.logic.ts",
  'if (input.stageLabel.trim().toLowerCase() === "latest") {',
  'if (["latest", "beta"].includes(input.stageLabel.trim().toLowerCase())) {',
);
// The sidebar mark's screen reader label is a bare "T3", which the name pass below misses.
replaceOnce(
  "apps/web/src/components/sidebar/SidebarChrome.tsx",
  '<T3Wordmark aria-label="T3"',
  '<T3Wordmark aria-label="R3"',
);
// The Codex sign-in page splits the name across tags, so the name pass misses it too.
replaceOnce(
  "apps/server/src/provider/codexAuthCallback.raw.html",
  '<div class="brand"><strong>T3</strong> Code</div>',
  '<div class="brand"><strong>R3</strong> Code</div>',
);
// Startup recovery sends people to this repository's releases.
replaceOnce(
  "apps/desktop/src/app/DesktopStartupRecovery.ts",
  'const RELEASES_URL = "https://github.com/pingdotgg/t3code/releases";',
  'const RELEASES_URL = "https://github.com/raulgg/r3code/releases";',
);
// Build the web app with the fork's UI overrides.
replaceOnce(
  "apps/web/package.json",
  '"build": "vp build"',
  '"build": "vp build --config r3/vite.config.ts"',
);
for (const from of ['"T3-Code-${version}-${arch}.${ext}"', '"T3-Code-${arch}.${ext}"']) {
  replaceOnce("scripts/build-desktop-artifact.ts", from, from.replace("T3-Code", "R3-Code"));
}

// 2. Name and mark everywhere in what the desktop, web and CLI builds ship.
const ROOTS = [
  "apps/web/src",
  "apps/web/r3/overrides",
  "apps/web/index.html",
  "apps/web/vite.config.ts",
  "apps/web/public/manifest.webmanifest",
  "apps/desktop/src",
  "apps/desktop/resources",
  "packages/client-runtime/src",
  "packages/shared/src/promptLinksCopy.ts",
  // Browser pages the server shows: Codex sign-in, voice sign-in, and startup.
  "apps/server/src/provider/codexAuthCallback.raw.html",
  "apps/server/src/provider/CodexAuthCallbackPage.ts",
  "packages/shared/src/codexAuthCallback.ts",
  "apps/server/src/speech/signIn.raw.html",
  "apps/server/src/speech/http.ts",
  "apps/server/src/startup.raw.html",
  "apps/server/src/httpResponseErrorGuard.ts",
  "scripts/build-desktop-artifact.ts",
  "assets/prod/logo.svg",
  "assets/prod/app-icon.icon/Assets/text.svg",
];
const TEXT_EXTENSIONS = /\.(tsx?|mjs|cjs|js|json|html|svg|xml|desktop|nsh|webmanifest|plist|css)$/u;
const SKIP = /(\.test\.|\.browser\.test\.|\/__tests__\/|\/i18n\/translations\/|\/node_modules\/)/u;

function* walk(path) {
  const stat = NodeFS.statSync(NodePath.join(root, path));
  if (stat.isFile()) {
    yield path;
    return;
  }
  for (const entry of NodeFS.readdirSync(NodePath.join(root, path))) {
    yield* walk(NodePath.join(path, entry));
  }
}

let filesChanged = 0;
let namesReplaced = 0;
let marksReplaced = 0;
for (const rootPath of ROOTS) {
  for (const file of walk(rootPath)) {
    if (!TEXT_EXTENSIONS.test(file) || SKIP.test(`/${file}`)) continue;
    const before = read(file);
    const names = before.split(NAME_FROM).length - 1;
    const marks = before.split(T3_MARK).length - 1;
    if (names === 0 && marks === 0 && !before.includes(T3_MARK_VIEWBOX)) continue;
    write(
      file,
      before
        .replaceAll(NAME_FROM, NAME_TO)
        .replaceAll(T3_MARK, R3_MARK)
        .replaceAll(T3_MARK_VIEWBOX, R3_MARK_VIEWBOX),
    );
    filesChanged += 1;
    namesReplaced += names;
    marksReplaced += marks;
  }
}
if (namesReplaced === 0 || marksReplaced === 0) {
  throw new Error(
    `Branding found nothing to replace (names ${namesReplaced}, marks ${marksReplaced}).`,
  );
}

// 3. Rendered icons (generated with Icon Composer from brand-source/r3-app-icon.icon).
const overlay = NodePath.join(here, "brand");
for (const file of walk(NodePath.relative(root, overlay))) {
  const target = NodePath.relative(overlay, NodePath.join(root, file));
  if (!NodeFS.existsSync(NodePath.join(root, target))) {
    throw new Error(`Brand overlay ${target} no longer exists upstream.`);
  }
  NodeFS.copyFileSync(NodePath.join(root, file), NodePath.join(root, target));
}

// 4. Catalogs are keyed by a hash of the English text, which just changed. Regenerate the
//    keys, then carry each translation over to its message's new key.
const rename = (value) =>
  typeof value === "string"
    ? value.replaceAll(NAME_FROM, NAME_TO)
    : Array.isArray(value)
      ? value.map(rename)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v)]))
        : value;

for (const app of ["apps/web", "apps/desktop"]) {
  const dir = NodePath.join(app, "src/i18n/translations");
  const locales = NodeFS.readdirSync(NodePath.join(root, dir)).filter((f) => f.endsWith(".json"));
  const before = Object.fromEntries(
    locales.map((f) => [f, JSON.parse(read(NodePath.join(dir, f)))]),
  );
  const oldKeyByNewEnglish = new Map(
    Object.entries(before["en.json"]).map(([key, value]) => [JSON.stringify(rename(value)), key]),
  );

  NodeChildProcess.execFileSync("vp", ["run", "i18n:generate"], {
    cwd: NodePath.join(root, app),
    stdio: "inherit",
  });

  const after = JSON.parse(read(NodePath.join(dir, "en.json")));
  let carried = 0;
  for (const locale of locales.filter((f) => f !== "en.json")) {
    const catalog = JSON.parse(read(NodePath.join(dir, locale)));
    for (const [key, english] of Object.entries(after)) {
      if (key in before["en.json"]) continue;
      const oldKey = oldKeyByNewEnglish.get(JSON.stringify(english));
      if (oldKey !== undefined && oldKey in before[locale]) {
        catalog[key] = rename(before[locale][oldKey]);
        carried += 1;
      }
    }
    write(NodePath.join(dir, locale), `${JSON.stringify(catalog, null, 2)}\n`);
  }
  console.log(`${app}: carried ${carried} translations to their R3 Code keys.`);
}

console.log(
  `R3 branding: ${namesReplaced} names and ${marksReplaced} marks in ${filesChanged} files.`,
);
