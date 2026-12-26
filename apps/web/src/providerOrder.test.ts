import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { DEFAULT_SERVER_SETTINGS, type ServerSettings } from "@t3tools/contracts/settings";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import { describe, expect, it } from "vite-plus/test";

import { APP_VERSION } from "./branding";
import {
  byProviderOrder,
  orderProviderInstancesForDisplay,
  supportsProviderOrder,
} from "./providerOrder";
import { providerInstanceEntriesFor } from "./providerInstances";

const id = (value: string) => ProviderInstanceId.make(value);

const item = (value: string) => ({ instanceId: id(value) });

function provider(input: { provider: ProviderDriverKind; instanceId: string }): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(input.instanceId),
    driver: input.provider,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
  };
}

describe("byProviderOrder", () => {
  const items = [item("a"), item("b"), item("c")];

  it("leaves an empty order unchanged", () => {
    expect(items.toSorted(byProviderOrder([]))).toEqual(items);
    expect(items.toSorted(byProviderOrder(undefined))).toEqual(items);
  });

  it("puts listed ids first and keeps unlisted ones in their existing order", () => {
    expect(items.toSorted(byProviderOrder([id("c"), id("a"), id("missing")]))).toEqual([
      item("c"),
      item("a"),
      item("b"),
    ]);
  });
});

describe("providerInstanceEntriesFor", () => {
  it("keeps the built-in order when a display order is saved", () => {
    const codex = ProviderDriverKind.make("codex");
    const cursor = ProviderDriverKind.make("cursor");
    const custom = id("cursor_work");
    const providers = [
      provider({ provider: codex, instanceId: "codex" }),
      provider({ provider: cursor, instanceId: "cursor" }),
      provider({ provider: cursor, instanceId: "cursor_work" }),
    ];
    const settings: ServerSettings = {
      ...DEFAULT_SERVER_SETTINGS,
      providerOrder: [custom, id("codex")],
    };
    const entries = providerInstanceEntriesFor(providers, settings, null);

    expect(entries.map((entry) => entry.instanceId)).toEqual([id("codex"), id("cursor"), custom]);
    expect(
      orderProviderInstancesForDisplay(entries, settings.providerOrder).map(
        (entry) => entry.instanceId,
      ),
    ).toEqual([custom, id("codex"), id("cursor")]);
  });
});

describe("applyServerSettingsPatch", () => {
  it("replaces providerOrder whole, and an empty list clears it", () => {
    const codex = id("codex");
    const cursor = id("cursor");
    const saved = applyServerSettingsPatch(DEFAULT_SERVER_SETTINGS, {
      providerOrder: [cursor, codex],
    });
    expect(saved.providerOrder).toEqual([cursor, codex]);

    const replaced = applyServerSettingsPatch(saved, { providerOrder: [codex] });
    expect(replaced.providerOrder).toEqual([codex]);

    expect(applyServerSettingsPatch(replaced, { providerOrder: [] }).providerOrder).toEqual([]);
  });
});

describe("supportsProviderOrder", () => {
  it("accepts this build and R3 0.1.8 or newer, and rejects older R3 and plain T3", () => {
    expect(supportsProviderOrder(APP_VERSION)).toBe(true);
    expect(supportsProviderOrder("0.1.14")).toBe(APP_VERSION === "0.1.14");
    expect(supportsProviderOrder("0.1.16-r3.0.1.1")).toBe(APP_VERSION === "0.1.16-r3.0.1.1");
    expect(supportsProviderOrder("0.1.17-r3.0.1.7")).toBe(APP_VERSION === "0.1.17-r3.0.1.7");
    expect(supportsProviderOrder("0.1.17-r3.0.1.8")).toBe(true);
    expect(supportsProviderOrder("0.1.20-r3.1.0.0")).toBe(true);
    expect(supportsProviderOrder(null)).toBe(false);
    expect(supportsProviderOrder(undefined)).toBe(false);
  });
});
