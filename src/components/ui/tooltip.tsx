import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, onSettled } from "solid-js";
import * as T from "@kobalte/core/tooltip";

type Side = "top" | "bottom" | "left" | "right";
type Tip = { el: HTMLElement; content: () => JSX.Element; side: Side };
const [tip, setTip] = createSignal<Tip | null>(null);
let timer = 0;
let lastHide = 0;
const canHover = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

export function showTooltip(
  el: HTMLElement,
  content: () => JSX.Element,
  side: Side = "top",
  delay = 400,
) {
  if (!canHover()) return;
  clearTimeout(timer);
  const go = () => {
    if (el.isConnected) setTip({ el, content, side });
  };
  if (tip() || performance.now() - lastHide < 400) go();
  else timer = window.setTimeout(go, delay);
}
export function hideTooltip() {
  clearTimeout(timer);
  if (tip()) lastHide = performance.now();
  setTip(null);
}

export const tooltip =
  (content: () => JSX.Element, side: Side = "top") =>
  (el: HTMLElement) => {
    el.addEventListener(
      "pointerenter",
      (e) => e.pointerType === "mouse" && showTooltip(el, content, side, 0),
    );
    el.addEventListener("pointerleave", hideTooltip);
    el.addEventListener("pointerdown", hideTooltip);
    el.addEventListener(
      "focus",
      () => el.matches(":focus-visible") && showTooltip(el, content, side, 0),
    );
    el.addEventListener("blur", hideTooltip);
  };

export function TooltipProvider() {
  onSettled(() => {
    addEventListener("scroll", hideTooltip, true);
    addEventListener("keydown", hideTooltip, true);
    return () => {
      removeEventListener("scroll", hideTooltip, true);
      removeEventListener("keydown", hideTooltip, true);
    };
  });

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
