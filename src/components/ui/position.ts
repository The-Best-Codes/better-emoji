export type Side = "top" | "bottom" | "left" | "right";
export type Align = "start" | "center" | "end";

const PAD = 8;

export function place(
  anchor: DOMRect,
  el: HTMLElement,
  side: Side,
  align: Align,
  sideOffset: number,
  alignOffset: number,
): Side {
  const vw = innerWidth,
    vh = innerHeight;
  const w = el.offsetWidth,
    h = el.offsetHeight;
  const room = {
    top: anchor.top,
    bottom: vh - anchor.bottom,
    left: anchor.left,
    right: vw - anchor.right,
  };
  const need = side === "top" || side === "bottom" ? h : w;
  const opposite: Record<Side, Side> = {
    top: "bottom",
    bottom: "top",
    left: "right",
    right: "left",
  };
  if (room[side] < need + sideOffset + PAD && room[opposite[side]] > room[side])
    side = opposite[side];

  let x: number, y: number, origin: string;
  if (side === "top" || side === "bottom") {
    y =
      side === "bottom"
        ? anchor.bottom + sideOffset
        : anchor.top - sideOffset - h;
    x =
      align === "start"
        ? anchor.left + alignOffset
        : align === "end"
          ? anchor.right - w - alignOffset
          : anchor.left + anchor.width / 2 - w / 2;
    x = Math.min(Math.max(PAD, x), vw - w - PAD);
    origin = `${anchor.left + anchor.width / 2 - x}px ${side === "bottom" ? "0" : "100%"}`;
  } else {
    x =
      side === "right"
        ? anchor.right + sideOffset
        : anchor.left - sideOffset - w;
    y =
      align === "start"
        ? anchor.top + alignOffset
        : align === "end"
          ? anchor.bottom - h - alignOffset
          : anchor.top + anchor.height / 2 - h / 2;
    y = Math.min(Math.max(PAD, y), vh - h - PAD);
    origin = `${side === "right" ? "0" : "100%"} ${anchor.top + anchor.height / 2 - y}px`;
  }
  const avail =
    side === "bottom"
      ? vh - y - PAD
      : side === "top"
        ? anchor.top - sideOffset - PAD
        : vh - PAD * 2;
  el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  el.style.setProperty("--anchor-width", `${anchor.width}px`);
  el.style.setProperty("--available-height", `${avail}px`);
  el.style.setProperty("--transform-origin", origin);
  return side;
}
