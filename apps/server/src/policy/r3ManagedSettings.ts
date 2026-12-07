// R3 Code fork (see FORK.md): agent feedback reports can't reach anyone in R3, so the mode reads
// as Off everywhere. The stored setting is left untouched, since T3 Code may share the settings file.
import type { ManagedSettings } from "./managedSettings.ts";

export function withR3Locks(settings: ManagedSettings): ManagedSettings {
  return {
    ...settings,
    applyLocks: (current) => {
      const locked = settings.applyLocks(current);
      return locked.agentFeedback.mode === "off"
        ? locked
        : { ...locked, agentFeedback: { ...locked.agentFeedback, mode: "off" } };
    },
  };
}
