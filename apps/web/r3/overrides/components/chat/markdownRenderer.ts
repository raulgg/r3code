// R3 Code fork (see FORK.md).
// The chat URL transform blanks paper: links. Put an openable one back, then turn bare
// paper:// text into links. A remembered tree is shared, so each entry is linkified once.
import type * as Upstream from "~/components/chat/markdownRenderer";
import { createMarkdownRenderer as createUpstreamMarkdownRenderer } from "~/components/chat/markdownRenderer";

import { isOpenablePaperUrl, linkifyPaperUrls } from "../../../paperUrl";

export type { MarkdownUrlTransform } from "~/components/chat/markdownRenderer";
// Callers outside this wrapper import transformMarkdownUrls from the same module.
export { transformMarkdownUrls } from "~/components/chat/markdownRenderer";

export const createMarkdownRenderer: typeof Upstream.createMarkdownRenderer = (options) => {
  const renderer = createUpstreamMarkdownRenderer({
    ...options,
    urlTransform: (url, key, node) => {
      const next = options.urlTransform(url, key, node);
      return next === "" && isOpenablePaperUrl(url) ? url : next;
    },
  });
  const seen = new WeakSet<object>();
  return {
    ...renderer,
    parse: (text, offset) => {
      const entry = renderer.parse(text, offset);
      if (!seen.has(entry)) {
        seen.add(entry);
        linkifyPaperUrls(entry.tree);
      }
      return entry;
    },
  };
};
