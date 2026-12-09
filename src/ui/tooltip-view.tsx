import { createMemo } from "solid-js";
import * as T from "@kobalte/core/tooltip";
import { tip, type Tip } from "@/components/ui/tooltip";

export function TooltipView() {
  const lastTip = createMemo<Tip | null>((prev) => tip() ?? prev ?? null);
  const anchorRect = createMemo(() => {
    const el = lastTip()?.el;
    return () => el?.getBoundingClientRect();
  });

  return (
    <T.Root
      open={tip() !== null}
      onOpenChange={() => {}}
      getAnchorRect={anchorRect()}
      placement={lastTip()?.side ?? "top"}
      gutter={-1}
      openDelay={0}
      closeDelay={0}
      ignoreSafeArea
    >
      <T.Portal>
        <T.Content
          data-slot="tooltip-content"
          class="pointer-events-none z-50 inline-flex w-fit max-w-xs origin-(--kb-tooltip-content-transform-origin) animate-in items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background fade-in-0 zoom-in-95 has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm"
          {...({ onDismiss: null } as object)}
        >
          {lastTip()?.content()}
          <T.Arrow size={14} />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
