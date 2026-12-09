import type { JSX } from "@solidjs/web";
import { createSignal, onSettled, Show } from "solid-js";
import { loadUi, ui } from "@/lib/ui";

type Side = "top" | "bottom" | "left" | "right";
export type Tip = { el: HTMLElement; content: () => JSX.Element; side: Side };
const [tip, setTip] = createSignal<Tip | null>(null);
export { tip };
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
  loadUi().catch(() => {});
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

  return (
    <Show when={ui()}>
      {(m) => {
        const View = m().TooltipView;
        return <View />;
      }}
    </Show>
  );
}
