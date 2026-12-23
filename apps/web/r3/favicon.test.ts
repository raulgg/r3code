import { describe, expect, it } from "vite-plus/test";

import { faviconUrlForOrigin, toolActivityFaviconUrl } from "./favicon";

describe("faviconUrlForOrigin", () => {
  it("asks DuckDuckGo for the hostname only", () => {
    expect(faviconUrlForOrigin("https://github.com:8443/pingdotgg/t3code?private=query", 64)).toBe(
      "https://icons.duckduckgo.com/ip3/github.com.ico",
    );
  });

  it("returns null for a private host", () => {
    expect(faviconUrlForOrigin("http://localhost:3000/admin")).toBeNull();
    expect(faviconUrlForOrigin("http://192.168.1.10:8080")).toBeNull();
    expect(faviconUrlForOrigin("http://router.home.arpa")).toBeNull();
  });
});

describe("toolActivityFaviconUrl", () => {
  it("still uses the page origin", () => {
    expect(toolActivityFaviconUrl({ pageUrl: "https://docs.python.org/3/" }, "light")).toBe(
      "https://docs.python.org/favicon.ico",
    );
  });
});
