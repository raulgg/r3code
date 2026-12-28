// oxlint-disable effecttsgo/node-builtin-import -- Vite loads this config before an Effect runtime exists.
// R3 Code fork: builds apps/web with the files in ./overrides in place of upstream's. The dev
// server uses it directly, release builds through .github/r3/rebrand.mjs. See FORK.md.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { defineConfig, mergeConfig, type Plugin } from "vite-plus";

import upstreamConfig from "../vite.config";
import { hideProjectFilterPill, isProjectFilterPillSource } from "./projectFilterPill";
import r3Translations from "./translations.json" with { type: "json" };

const webRoot = NodePath.resolve(import.meta.dirname, "..");
const overridesRoot = NodePath.join(import.meta.dirname, "overrides");

function overridesPlugin(): Plugin {
  const overrides = new Map(
    NodeFS.readdirSync(overridesRoot, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => [NodePath.join(webRoot, "src", file), NodePath.join(overridesRoot, file)]),
  );
  for (const [upstream, override] of overrides) {
    if (!NodeFS.existsSync(upstream)) {
      throw new Error(`${override} replaces ${upstream}, which no longer exists upstream.`);
    }
  }
  const unused = new Set(overrides.values());
  return {
    name: "r3code:overrides",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || !/^(?:\.|~\/)/.test(source)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      const override = resolved && overrides.get(NodePath.normalize(resolved.id));
      // An override that imports the file it replaces gets upstream's, so it can wrap it.
      if (!override || NodePath.normalize(importer) === override) return null;
      unused.delete(override);
      return override;
    },
    generateBundle() {
      if (unused.size > 0) {
        this.error(`Nothing imports the files these replace: ${[...unused].join(", ")}`);
      }
    },
  };
}

// A wrapper imports the real module by a relative path. Sending that file back through the
// specifier would resolve it to itself.
function redirectSpecifier(specifier: string, wrapper: string): Plugin {
  const target = NodePath.normalize(wrapper);
  return {
    name: `r3code:redirect:${specifier}`,
    enforce: "pre",
    resolveId(source, importer) {
      if (source !== specifier) return null;
      if (importer !== undefined && NodePath.normalize(importer) === target) return null;
      return target;
    },
  };
}

function hideProjectFilterPillPlugin(): Plugin {
  return {
    name: "r3code:hide-project-filter-pill",
    enforce: "pre",
    transform: {
      order: "pre",
      handler(code, id) {
        if (!isProjectFilterPillSource(id)) return null;
        return hideProjectFilterPill(code);
      },
    },
  };
}

// Adds the text only R3 has to upstream's catalogs, which stay as upstream wrote them.
function translationsPlugin(): Plugin {
  const pending = new Map(Object.entries(r3Translations));
  return {
    name: "r3code:translations",
    enforce: "pre",
    transform: {
      filter: { id: /\/src\/i18n\/translations\/[^/]+\.json$/ },
      handler(code, id) {
        const locale = NodePath.basename(id, ".json");
        const added = r3Translations[locale as keyof typeof r3Translations];
        if (!added) return null;
        pending.delete(locale);
        return { code: JSON.stringify({ ...JSON.parse(code), ...added }), map: null };
      },
    },
    generateBundle() {
      if (pending.size > 0) this.error(`No catalog to add to: ${[...pending.keys()].join(", ")}`);
    },
  };
}

function includeR3UnitTests(config: { test?: { projects?: unknown } }) {
  const projects = config.test?.projects;
  if (!Array.isArray(projects)) return;
  for (const project of projects) {
    if (typeof project !== "object" || project === null || !("test" in project)) continue;
    const test = project.test;
    if (typeof test !== "object" || test === null) continue;
    if (!("name" in test) || test.name !== "unit") continue;
    if (!("include" in test) || !Array.isArray(test.include)) continue;
    test.include = [...test.include, "r3/**/*.test.ts"];
  }
}

export default defineConfig(async (env) => {
  const config = mergeConfig(await upstreamConfig(env), {
    root: webRoot,
    plugins: [
      overridesPlugin(),
      translationsPlugin(),
      redirectSpecifier(
        "@t3tools/client-runtime/state/thread-list",
        NodePath.join(import.meta.dirname, "sidebar", "partitionThreadList.ts"),
      ),
      redirectSpecifier(
        "@t3tools/shared/favicon",
        NodePath.join(import.meta.dirname, "favicon.ts"),
      ),
      redirectSpecifier(
        "@t3tools/client-runtime/provider-instance-settings",
        NodePath.join(import.meta.dirname, "providerInstanceSettings.ts"),
      ),
      redirectSpecifier(
        "@t3tools/shared/markdownHast",
        NodePath.join(import.meta.dirname, "markdownHast.ts"),
      ),
    ],
  });
  // First: it matches Sidebar.tsx's source text, which the React plugin (dev) and the
  // translation compiler (builds) rewrite.
  config.plugins = [hideProjectFilterPillPlugin(), ...(config.plugins ?? [])];
  includeR3UnitTests(config);
  return config;
});
