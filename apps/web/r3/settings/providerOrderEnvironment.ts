import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { createContext } from "react";

export const ProviderOrderEnvironment = createContext<EnvironmentId | null>(null);
