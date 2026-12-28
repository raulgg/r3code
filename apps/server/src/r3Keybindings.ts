import type { KeybindingRule } from "@t3tools/contracts/keybindings";
import { DEFAULT_KEYBINDINGS, parseKeybindingShortcut } from "@t3tools/shared/keybindings";

function defaultKeybinding(command: KeybindingRule["command"], key: string): KeybindingRule {
  const rule = DEFAULT_KEYBINDINGS.find((entry) => entry.command === command && entry.key === key);
  if (!rule) throw new Error(`Missing default keybinding ${command} (${key})`);
  return rule;
}

const pinMovedRule = defaultKeybinding("thread.pin", "mod+alt+shift+p");

export const R3_LATE_DEFAULT_KEYBINDINGS: ReadonlyArray<{
  readonly id: string;
  readonly match: KeybindingRule;
  readonly add?: KeybindingRule;
  readonly replaceWith?: KeybindingRule;
}> = [
  // R3: mod+shift+o was a second New thread binding. Saved copies of that exact rule become
  // the sidebar view menu. A customized chord is left alone.
  {
    id: "sidebar.viewOptions:mod+shift+o",
    match: { key: "mod+shift+o", command: "chat.new", when: "!terminalFocus" },
    replaceWith: defaultKeybinding("sidebar.viewOptions", "mod+shift+o"),
  },
  // R3: mod+shift+p was Pin. It opens the project filter, and pin moves to mod+alt+shift+p.
  // The move is skipped when that chord is already taken, so a custom binding stays put.
  {
    id: "sidebar.projectFilter:mod+shift+p",
    match: { key: "mod+shift+p", command: "thread.pin", when: "!terminalFocus" },
    add: pinMovedRule,
    replaceWith: defaultKeybinding("sidebar.projectFilter", "mod+shift+p"),
  },
];

function hasSameShortcutKey(left: KeybindingRule, right: KeybindingRule): boolean {
  const a = parseKeybindingShortcut(left.key);
  const b = parseKeybindingShortcut(right.key);
  return (
    a !== null &&
    b !== null &&
    a.key === b.key &&
    a.modKey === b.modKey &&
    a.metaKey === b.metaKey &&
    a.ctrlKey === b.ctrlKey &&
    a.altKey === b.altKey &&
    a.shiftKey === b.shiftKey
  );
}

/** True when `add` is Pin's new chord and any saved rule already uses it, whatever its `when`. */
export function r3AddKeyTaken(add: KeybindingRule, rules: ReadonlyArray<KeybindingRule>): boolean {
  return add === pinMovedRule && rules.some((rule) => hasSameShortcutKey(rule, add));
}
