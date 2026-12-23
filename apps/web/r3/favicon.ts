// R3 Code fork (see FORK.md).
// `@t3tools/shared/favicon` resolves here. The real module is imported by path so the alias does
// not loop. Do not call upstream's faviconUrlForOrigin, or its Google URL stays in the bundle.
import { isPublicFaviconHost } from "@t3tools/shared/hostClassification";
import type * as Upstream from "../../../packages/shared/src/favicon.ts";

export * from "../../../packages/shared/src/favicon.ts";

export const faviconUrlForOrigin: typeof Upstream.faviconUrlForOrigin = (rawUrl, _size) => {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (!url.hostname) return null;
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!isPublicFaviconHost(url.hostname)) return null;
    return `https://icons.duckduckgo.com/ip3/${encodeURIComponent(url.hostname)}.ico`;
  } catch {
    return null;
  }
};
