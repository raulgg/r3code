import { KeybindingRule, KeybindingsConfig } from "@t3tools/contracts/keybindings";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as ServerConfig from "./config.ts";
import * as Keybindings from "./keybindings.ts";

const KeybindingsConfigJson = Schema.fromJsonString(KeybindingsConfig);
const encodeKeybindingsConfigJson = Schema.encodeEffect(KeybindingsConfigJson);
const decodeKeybindingsConfigJson = Schema.decodeUnknownEffect(KeybindingsConfigJson);
const layerKeybindings = () => {
  return Keybindings.layer.pipe(
    Layer.provideMerge(
      Layer.fresh(
        ServerConfig.layerTest(process.cwd(), {
          prefix: "t3code-keybindings-test-",
        }),
      ),
    ),
  );
};

const writeKeybindingsConfig = (configPath: string, rules: readonly KeybindingRule[]) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const encoded = yield* encodeKeybindingsConfigJson(rules);
    yield* fileSystem.makeDirectory(path.dirname(configPath), { recursive: true });
    yield* fileSystem.writeFileString(configPath, encoded);
  });

const readKeybindingsConfig = (configPath: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const rawConfig = yield* fileSystem.readFileString(configPath);
    return yield* decodeKeybindingsConfigJson(rawConfig);
  });

it.layer(NodeServices.layer)("R3 keybindings", (it) => {
  it.effect("gives saved New thread and Pin chords to the sidebar menus", () =>
    Effect.gen(function* () {
      const { keybindingsConfigPath } = yield* ServerConfig.ServerConfig;
      const customPin = {
        key: "mod+alt+p",
        command: "thread.pin",
        when: "!terminalFocus",
      } as const;
      yield* writeKeybindingsConfig(keybindingsConfigPath, [
        { key: "mod+shift+o", command: "chat.new", when: "!terminalFocus" },
        { key: "mod+n", command: "chat.new", when: "!terminalFocus" },
        { key: "mod+shift+p", command: "thread.pin", when: "!terminalFocus" },
        customPin,
      ]);

      const keybindings = yield* Keybindings.Keybindings;
      yield* keybindings.syncDefaultKeybindingsOnStartup;
      const persisted = yield* readKeybindingsConfig(keybindingsConfigPath);

      assert.deepEqual(
        persisted.filter((rule) => rule.key === "mod+shift+o" || rule.command === "chat.new"),
        [
          { key: "mod+shift+o", command: "sidebar.viewOptions", when: "!terminalFocus" },
          { key: "mod+n", command: "chat.new", when: "!terminalFocus" },
        ],
      );
      assert.deepEqual(
        persisted.filter((rule) => rule.command === "thread.pin" || rule.key === "mod+shift+p"),
        [
          { key: "mod+alt+shift+p", command: "thread.pin", when: "!terminalFocus" },
          { key: "mod+shift+p", command: "sidebar.projectFilter", when: "!terminalFocus" },
          customPin,
        ],
      );

      yield* keybindings.syncDefaultKeybindingsOnStartup;
      assert.deepEqual(yield* readKeybindingsConfig(keybindingsConfigPath), persisted);
    }).pipe(Effect.provide(layerKeybindings())),
  );

  it.effect("keeps a customized pin chord and still adds the project filter", () =>
    Effect.gen(function* () {
      const { keybindingsConfigPath } = yield* ServerConfig.ServerConfig;
      const customPin = { key: "f8", command: "thread.pin" } as const;
      yield* writeKeybindingsConfig(keybindingsConfigPath, [customPin]);

      const keybindings = yield* Keybindings.Keybindings;
      yield* keybindings.syncDefaultKeybindingsOnStartup;
      const persisted = yield* readKeybindingsConfig(keybindingsConfigPath);

      assert.deepEqual(
        persisted.filter((rule) => rule.command === "thread.pin"),
        [customPin],
      );
      assert.deepEqual(
        persisted.filter((rule) => rule.command === "sidebar.projectFilter"),
        [{ key: "mod+shift+p", command: "sidebar.projectFilter", when: "!terminalFocus" }],
      );
    }).pipe(Effect.provide(layerKeybindings())),
  );

  it.effect("leaves pin on mod+shift+p when its new chord is already taken", () =>
    Effect.gen(function* () {
      const { keybindingsConfigPath } = yield* ServerConfig.ServerConfig;
      const taken = {
        key: "mod+alt+shift+p",
        command: "script.custom-action.run",
      } as const;
      const pin = { key: "mod+shift+p", command: "thread.pin", when: "!terminalFocus" } as const;
      yield* writeKeybindingsConfig(keybindingsConfigPath, [pin, taken]);

      const keybindings = yield* Keybindings.Keybindings;
      yield* keybindings.syncDefaultKeybindingsOnStartup;
      const persisted = yield* readKeybindingsConfig(keybindingsConfigPath);

      assert.deepEqual(
        persisted.filter((rule) => rule.key === "mod+shift+p" || rule.key === "mod+alt+shift+p"),
        [pin, taken],
      );
      assert.isFalse(persisted.some((rule) => rule.command === "sidebar.projectFilter"));
    }).pipe(Effect.provide(layerKeybindings())),
  );
});
