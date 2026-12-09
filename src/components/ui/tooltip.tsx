import type { JSX } from "@solidjs/web";
import { Portal } from "@solidjs/web";
import { createEffect, createSignal, onSettled, Show } from "solid-js";
import { place, type Side } from "./position";

type Tip = { el: Element; content: () => JSX.Element; side: Side };
const [tip, setTip] = createSignal<Tip | null>(null);
let timer = 0;
let lastHide = 0;
const canHover = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

export function showTooltip(
  el: Element,
  content: () => JSX.Element,
  side: Side = "top",
  delay = 400,
) {
  if (!canHover()) return;
  clearTimeout(timer);
  const go = () => setTip({ el, content, side });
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
  let pos: HTMLDivElement | undefined;
  const [side, setSide] = createSignal<Side>("top", { ownedWrite: true });
  const [arrowX, setArrowX] = createSignal(0, { ownedWrite: true });

  onSettled(() => {
    addEventListener("scroll", hideTooltip, true);
    return () => removeEventListener("scroll", hideTooltip, true);
  });

  createEffect(
    () => tip(),
    (t) => {
      if (!t || !pos) return;
      if (!t.el.isConnected) return hideTooltip();
      const a = t.el.getBoundingClientRect();
      setSide(place(a, pos, t.side, "center", 6, 0));
      const m = /translate3d\(([-\d.]+)px/.exec(pos.style.transform);
      setArrowX(a.left + a.width / 2 - (m ? +m[1] : 0));
    },
  );

  return (
    <Show when={tip()}>
      {(t) => (
        <Portal>
          <div
            ref={(el) => (pos = el)}
            class="pointer-events-none fixed top-0 left-0 isolate z-50"
            data-side={side()}
          >
            <div
              role="tooltip"
              data-slot="tooltip-content"
              data-side={side()}
              class="z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) animate-in items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background fade-in-0 zoom-in-95 has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm"
            >
              {t().content()}
              <span
                data-side={side()}
                style={{ left: `${arrowX() - 5}px` }}
                class="absolute z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground data-[side=bottom]:top-1 data-[side=top]:-bottom-2.5"
              />
            </div>
          </div>
        </Portal>
      )}
    </Show>
  );
}
