// R3 Code fork (see FORK.md).
// Chat anchors open through the desktop allowlist, which refuses paper:. A click on this
// computer asks the local file manager to open the address, which focuses a running Paper.
import { useAtomValue } from "@effect/atom-react";
import type { ComponentProps, MouseEvent } from "react";
import { memo } from "react";

import UpstreamChatMarkdown from "~/components/ChatMarkdown";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { shellEnvironment } from "~/state/shell";
import { useAtomCommand } from "~/state/use-atom-command";

import { isOpenablePaperUrl } from "../../paperUrl";

export type { ChatMarkdownContextReference } from "~/components/ChatMarkdown";

function ChatMarkdown(props: ComponentProps<typeof UpstreamChatMarkdown>) {
  const environmentId = useAtomValue(localEnvironmentIdAtom);
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor);
  const openPaperLink = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 && event.button !== 1) return;
    const target = event.target;
    const element =
      target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
    const href = element?.closest("a")?.getAttribute("href");
    if (!href || !isOpenablePaperUrl(href)) return;
    event.preventDefault();
    event.stopPropagation();
    const bridge = window.desktopBridge;
    if (bridge === undefined) return;
    void (async () => {
      if (await bridge.openExternal(href)) return;
      if (environmentId === null) return;
      await openInEditor({
        environmentId,
        input: { cwd: href, editor: "file-manager" },
      });
    })();
  };

  const Root = props.inline ? "span" : "div";
  return (
    <Root className="contents" onClickCapture={openPaperLink} onAuxClickCapture={openPaperLink}>
      <UpstreamChatMarkdown {...props} />
    </Root>
  );
}

export default memo(ChatMarkdown);
