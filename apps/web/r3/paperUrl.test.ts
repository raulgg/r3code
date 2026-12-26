import type { ElementContent, Root } from "hast";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { createMarkdownRenderer } from "../src/components/chat/markdownRenderer";
import { sanitizeChatHast } from "./markdownHast";
import { isOpenablePaperUrl, linkifyPaperUrls } from "./paperUrl";

const FILE_URL = "paper://file/01MA2ZN8T2K20ZEJGFA641BC9T";
const PAGE_URL = "paper://file/01MA2ZN8T2K20ZEJGFA641BC9T/Pa3";

function linkTree(href: string, label = "label"): Root {
  return {
    type: "root",
    children: [
      {
        type: "element",
        tagName: "p",
        properties: {},
        children: [
          {
            type: "element",
            tagName: "a",
            properties: { href },
            children: [{ type: "text", value: label }],
          },
        ],
      },
    ],
  };
}

function hrefOf(tree: Root): string | undefined {
  const paragraph = tree.children[0];
  if (paragraph?.type !== "element") return undefined;
  const anchor = paragraph.children[0];
  if (anchor?.type !== "element") return undefined;
  const href = anchor.properties.href;
  return typeof href === "string" ? href : undefined;
}

function textTree(value: string, tagName = "p"): Root {
  return {
    type: "root",
    children: [
      {
        type: "element",
        tagName,
        properties: {},
        children: [{ type: "text", value }],
      },
    ],
  };
}

function blockChildren(tree: Root): Array<ElementContent> {
  const block = tree.children[0];
  if (block?.type !== "element") throw new Error("missing block");
  return block.children;
}

function visibleText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  if ("type" in node && node.type === "text" && "value" in node && typeof node.value === "string") {
    return node.value;
  }
  if (!("children" in node) || !Array.isArray(node.children)) return "";
  return node.children.map((child) => visibleText(child)).join("");
}

function iconCount(node: unknown): number {
  if (!node || typeof node !== "object") return 0;
  const properties =
    "properties" in node && node.properties && typeof node.properties === "object"
      ? node.properties
      : undefined;
  const style = properties && "style" in properties ? properties.style : undefined;
  const own =
    "tagName" in node &&
    node.tagName === "span" &&
    typeof style === "string" &&
    style.includes("data:image/png")
      ? 1
      : 0;
  if (!("children" in node) || !Array.isArray(node.children)) return own;
  return own + node.children.reduce((count, child) => count + iconCount(child), 0);
}

function iconCountIn(html: string): number {
  return html.match(/data:image\/png/g)?.length ?? 0;
}

function expectPaperLink(
  node: ElementContent | undefined,
  href: string,
  label: string,
  leading: string,
) {
  expect(node?.type).toBe("element");
  if (node?.type !== "element") return;
  expect(node.tagName).toBe("a");
  expect(node.properties.href).toBe(href);
  expect(node.properties.dataPaperIcon).toBe("");
  expect(visibleText(node)).toBe(label);
  expect(iconCount(node)).toBe(1);
  const wrap = node.children[0];
  expect(wrap?.type).toBe("element");
  if (wrap?.type !== "element") return;
  expect(wrap.properties.className).toEqual(["whitespace-nowrap"]);
  expect(visibleText(wrap)).toBe(leading);
  expect(iconCount(wrap)).toBe(1);
  const icon = wrap.children[0];
  expect(icon?.type).toBe("element");
  if (icon?.type !== "element") return;
  expect(icon.tagName).toBe("span");
  expect(icon.properties.ariaHidden).toBe("true");
}

describe("isOpenablePaperUrl", () => {
  it("accepts a Paper file and a page", () => {
    expect(isOpenablePaperUrl(FILE_URL)).toBe(true);
    expect(isOpenablePaperUrl(PAGE_URL)).toBe(true);
    expect(isOpenablePaperUrl(`${PAGE_URL}?x=1#y`)).toBe(true);
  });

  it("rejects other schemes and paper links that are not a Paper page", () => {
    expect(isOpenablePaperUrl("https://example.com")).toBe(false);
    expect(isOpenablePaperUrl("http://example.com")).toBe(false);
    expect(isOpenablePaperUrl("javascript:alert(1)")).toBe(false);
    expect(isOpenablePaperUrl("paper-dev://file/id")).toBe(false);
    expect(isOpenablePaperUrl("paper://user@file/id")).toBe(false);
    expect(isOpenablePaperUrl("paper://user:secret@file/id")).toBe(false);
    expect(isOpenablePaperUrl("paper://:secret@file/id")).toBe(false);
    expect(isOpenablePaperUrl("paper://")).toBe(false);
    expect(isOpenablePaperUrl("paper:///missing-host")).toBe(false);
    expect(isOpenablePaperUrl("paper://auth/callback")).toBe(false);
    expect(isOpenablePaperUrl("paper://Auth/callback")).toBe(false);
    expect(isOpenablePaperUrl("paper://figma-oauth/start")).toBe(false);
    expect(isOpenablePaperUrl("paper://Figma-OAuth/start")).toBe(false);
  });
});

describe("sanitizeChatHast", () => {
  it("keeps an openable paper link and leaves http links as they were", () => {
    expect(hrefOf(sanitizeChatHast(linkTree(FILE_URL)))).toBe(FILE_URL);
    expect(hrefOf(sanitizeChatHast(linkTree(PAGE_URL)))).toBe(PAGE_URL);
    expect(hrefOf(sanitizeChatHast(linkTree(`${PAGE_URL}?x=1#y`)))).toBe(`${PAGE_URL}?x=1#y`);
    expect(hrefOf(sanitizeChatHast(linkTree("https://example.com/a")))).toBe(
      "https://example.com/a",
    );
    expect(hrefOf(sanitizeChatHast(linkTree("http://example.com/a")))).toBe("http://example.com/a");
  });

  it("lowercases a Paper scheme and keeps the rest of the address", () => {
    expect(hrefOf(sanitizeChatHast(linkTree(`Paper://${PAGE_URL.slice("paper://".length)}`)))).toBe(
      PAGE_URL,
    );
  });

  it("drops hrefs for other schemes and for paper links that must not open", () => {
    expect(hrefOf(sanitizeChatHast(linkTree("javascript:alert(1)")))).toBeUndefined();
    expect(hrefOf(sanitizeChatHast(linkTree("paper-dev://file/id")))).toBeUndefined();
    expect(hrefOf(sanitizeChatHast(linkTree("paper://user@file/id")))).toBeUndefined();
    expect(hrefOf(sanitizeChatHast(linkTree("paper://")))).toBeUndefined();
    expect(hrefOf(sanitizeChatHast(linkTree("paper:///missing-host")))).toBeUndefined();
    expect(hrefOf(sanitizeChatHast(linkTree("paper://auth/callback")))).toBeUndefined();
    expect(hrefOf(sanitizeChatHast(linkTree("paper://figma-oauth/start")))).toBeUndefined();
  });
});

describe("linkifyPaperUrls", () => {
  it("turns a bare paper address into a link and leaves the trailing period", () => {
    const tree = textTree(`See ${PAGE_URL}.`);
    linkifyPaperUrls(tree);
    const children = blockChildren(tree);
    expect(children[0]).toEqual({ type: "text", value: "See " });
    expect(children[2]).toEqual({ type: "text", value: "." });
    expectPaperLink(children[1], PAGE_URL, PAGE_URL, "paper://");
  });

  it("also links a file address with no page", () => {
    const tree = textTree(FILE_URL);
    linkifyPaperUrls(tree);
    expectPaperLink(blockChildren(tree)[0], FILE_URL, FILE_URL, "paper://");
  });

  it("adds one Paper icon to a labeled link and keeps the label", () => {
    const tree = linkTree(PAGE_URL, "Claim flow");
    const paragraphChildren = blockChildren(tree);
    linkifyPaperUrls(tree);
    expect(blockChildren(tree)).toBe(paragraphChildren);
    expectPaperLink(paragraphChildren[0], PAGE_URL, "Claim flow", "C");
    linkifyPaperUrls(tree);
    expect(blockChildren(tree)).toBe(paragraphChildren);
    const anchor = paragraphChildren[0];
    if (anchor?.type === "element") expect(iconCount(anchor)).toBe(1);
  });

  it("leaves an https link and a closed paper link without an icon", () => {
    for (const href of ["https://example.com/a", "paper://user@file/id", "paper://"]) {
      const tree = linkTree(href);
      const anchor = blockChildren(tree)[0];
      if (anchor?.type !== "element") throw new Error("missing anchor");
      const children = anchor.children;
      linkifyPaperUrls(tree);
      expect(anchor.children).toBe(children);
      expect(anchor.properties.dataPaperIcon).toBeUndefined();
      expect(iconCount(anchor)).toBe(0);
    }
  });

  it("leaves a paper address inside code, pre, and an existing link as text", () => {
    for (const tagName of ["code", "pre", "a"]) {
      const tree = textTree(PAGE_URL, tagName);
      const children = blockChildren(tree);
      linkifyPaperUrls(tree);
      expect(blockChildren(tree)).toBe(children);
    }
  });

  it("does not replace children when the text has no openable paper address", () => {
    const tree = textTree("https://example.com and paper://user@file/id and paper:///nope");
    const children = blockChildren(tree);
    linkifyPaperUrls(tree);
    expect(blockChildren(tree)).toBe(children);
  });

  it("does not link the same address twice", () => {
    const tree = textTree(PAGE_URL);
    linkifyPaperUrls(tree);
    const children = blockChildren(tree);
    linkifyPaperUrls(tree);
    expect(blockChildren(tree)).toBe(children);
    expect(iconCount(tree)).toBe(1);
  });
});

describe("createMarkdownRenderer", () => {
  const renderer = createMarkdownRenderer({
    markdown: { math: false, breaks: false, escapeHtml: false, insights: false, extensions: {} },
    components: {},
    urlTransform: (url) => (isOpenablePaperUrl(url) ? "" : url),
  });

  it("keeps a markdown paper link that the url transform blanked", () => {
    const html = renderToStaticMarkup(
      renderer.element(renderer.parse(`[Claim flow](${PAGE_URL}) and [site](https://example.com)`)),
    );
    expect(html).toContain(`href="${PAGE_URL}"`);
    expect(html.replace(/<[^>]*>/g, "")).toContain("Claim flow");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("<img");
    expect(iconCountIn(html)).toBe(1);
  });

  it("linkifies a bare paper address and leaves one inside code", () => {
    const bare = renderToStaticMarkup(renderer.element(renderer.parse(`See ${PAGE_URL}.`)));
    expect(bare).toContain(`href="${PAGE_URL}"`);
    expect(bare).toContain("</a>.");
    expect(iconCountIn(bare)).toBe(1);
    const code = renderToStaticMarkup(renderer.element(renderer.parse(`\`${PAGE_URL}\``)));
    expect(code).not.toContain(`href="${PAGE_URL}"`);
    expect(code).toContain(PAGE_URL);
    expect(iconCountIn(code)).toBe(0);
  });

  it("reuses a remembered message after linkifying it once", () => {
    const text = `Open ${FILE_URL} now. See https://example.com.`;
    const entry = renderer.parse(text);
    renderer.remember(entry);
    const html = renderToStaticMarkup(renderer.element(entry));
    expect(renderer.parse(text)).toBe(entry);
    expect(renderToStaticMarkup(renderer.element(entry))).toBe(html);
    expect(html).toContain(`href="${FILE_URL}"`);
    expect(html).toContain('href="https://example.com"');
    expect(html.match(new RegExp(FILE_URL, "g"))?.length).toBe(1);
    expect(iconCountIn(html)).toBe(1);
  });
});
