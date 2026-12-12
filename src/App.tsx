import type { JSX } from "@solidjs/web";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  onSettled,
  Show,
  Switch,
} from "solid-js";
import {
  ChevronDown,
  Copy,
  Dices,
  Download,
  LayoutGrid,
  Link,
  RotateCw,
  Share2,
  type IconNode,
} from "lucide";
import {
  ALL,
  artUrl,
  CHARS,
  CODES,
  INDEX,
  NAMES,
  combos,
  fullUrl,
  hasMashups,
  loadCombos,
  loadKeywords,
  loadMatrix,
  searchEmoji,
  thumbUrl,
  type Combos,
} from "./data";
import {
  SIZES,
  canShareFiles,
  copyImage,
  copyText,
  download,
  share,
  type Size,
} from "./copy";
import { Icon } from "@/lib/icon";
import { Button, buttonClass } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { loadUi, toast, ui, type Ui } from "@/lib/ui";
import {
  TooltipProvider,
  hideTooltip,
  showTooltip,
  tooltip,
} from "@/components/ui/tooltip";

type Side = "l" | "r";
const other = (s: Side): Side => (s === "l" ? "r" : "l");
const name = (i: number) => NAMES[i];
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const GitHub: IconNode = [
  [
    "path",
    {
      fill: "currentColor",
      stroke: "none",
      d: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
    },
  ],
];

const sizeText = (s: Size) => (s ? `${s} px` : "Original");
const fileName = (a: number, b: number) =>
  `${name(a)}-${name(b)}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

function readUrl() {
  const sp = new URLSearchParams(location.search);
  const id = (k: string) => INDEX.get((sp.get(k) ?? "").toLowerCase()) ?? null;
  return { l: id("a"), r: id("b") };
}

let randomPool: number[] | null = null;
const [artReady, setArtReady] = createSignal(false);
const artLoaded = new Set<number>();

function Emoji(props: { id: number }) {
  const cached = artLoaded.has(props.id);
  const [shown, setShown] = createSignal(cached);
  return (
    <span
      data-fade={cached ? undefined : ""}
      class="relative grid size-full place-items-center data-fade:animate-in data-fade:duration-150 data-fade:fade-in-0"
    >
      <span data-shown={shown() ? "" : undefined} class="data-shown:invisible">
        {CHARS[props.id]}
      </span>
      <Show when={artReady()}>
        <img
          src={artUrl(props.id)}
          alt=""
          draggable={false}
          fetchpriority="low"
          onLoad={() => {
            artLoaded.add(props.id);
            setShown(true);
          }}
          data-shown={shown() ? "" : undefined}
          class="pointer-events-none invisible absolute size-[1em] data-shown:visible"
        />
      </Show>
    </span>
  );
}
const idle = (f: () => void) =>
  "requestIdleCallback" in window
    ? requestIdleCallback(f, { timeout: 1000 })
    : setTimeout(f, 200);

function thumbSize(cellPx: number) {
  const need = cellPx * 0.88 * (window.devicePixelRatio || 1) * 0.85;
  for (const px of [128, 192, 256, 384]) if (need <= px) return px;
  return 0;
}

function media(q: string) {
  const mq = matchMedia(q);
  const [m, setM] = createSignal(mq.matches);
  onSettled(() => {
    const f = () => setM(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  });
  return m;
}

function VGrid(props: {
  items: number[];
  min: number;
  gap: number;
  pad: number;
  label: string;
  cell: (id: number, size: () => number) => JSX.Element;
  onPick: (id: number) => void;
  initialTop?: number;
  onTop?: (top: number) => void;
  onHover?: (id: number, el: HTMLElement) => void;
  reveal?: number | null;
  resetKey?: unknown;
  cols?: number;
}) {
  let scrollEl: HTMLDivElement | undefined;
  const [width, setWidth] = createSignal(0);
  const [height, setHeight] = createSignal(0);
  const startTop = props.initialTop ?? 0;
  const [scrollTop, setScrollTop] = createSignal(startTop);
  onSettled(() => {
    const ro = new ResizeObserver(() => {
      setWidth(scrollEl!.clientWidth - props.pad * 2);
      setHeight(scrollEl!.clientHeight);
    });
    ro.observe(scrollEl!);
    return () => ro.disconnect();
  });
  const cols = createMemo(
    () =>
      props.cols ??
      Math.max(1, Math.floor((width() + props.gap) / (props.min + props.gap))),
  );
  const cell = createMemo(() => (width() - props.gap * (cols() - 1)) / cols());
  const step = () => cell() + props.gap;
  const rowCount = () => Math.ceil(props.items.length / cols());
  const total = () =>
    rowCount() ? props.pad * 2 + rowCount() * step() - props.gap : 0;
  const rows = createMemo(() => {
    if (width() <= 0) return [];
    const overscan = Math.ceil(400 / step());
    const first = Math.max(
      0,
      Math.floor((scrollTop() - props.pad) / step()) - overscan,
    );
    const last = Math.min(
      rowCount(),
      Math.ceil((scrollTop() + height() - props.pad) / step()) + overscan,
    );
    return Array.from(
      { length: Math.max(0, last - first) },
      (_, k) => first + k,
    );
  });

  createEffect(
    () => width() > 0,
    (ready) => {
      if (ready && startTop && scrollEl) scrollEl.scrollTop = startTop;
    },
  );
  createEffect(
    () => (width() > 0 ? props.items.indexOf(props.reveal ?? -1) : -1),
    (k) => {
      if (k < 0 || !scrollEl) return;
      const top = props.pad + Math.floor(k / cols()) * step();
      const view = scrollEl.clientHeight;
      if (top < scrollEl.scrollTop || top + cell() > scrollEl.scrollTop + view)
        scrollEl.scrollTo({ top: top - (view - cell()) / 2 });
    },
  );
  createEffect(
    () => props.resetKey,
    () => scrollEl?.scrollTo({ top: 0 }),
    { defer: true },
  );

  const hitOf = (e: Event) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-id]");
    return el ? { id: +el.dataset.id!, el } : null;
  };
  return (
    <div
      ref={(el) => (scrollEl = el)}
      role="grid"
      aria-label={props.label}
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-gutter-stable"
      onScroll={(e) => {
        setScrollTop(e.currentTarget.scrollTop);
        props.onTop?.(e.currentTarget.scrollTop);
      }}
      onClick={(e) => {
        const hit = hitOf(e);
        if (hit && hit.el.getAttribute("aria-disabled") !== "true") {
          hideTooltip();
          props.onPick(hit.id);
        }
      }}
      onPointerOver={(e) => {
        const hit = hitOf(e);
        if (hit) props.onHover?.(hit.id, hit.el);
      }}
      onPointerLeave={hideTooltip}
    >
      <div class="relative" style={{ height: `${total()}px` }}>
        <For each={rows()}>
          {(r) => (
            <div
              role="row"
              class="absolute grid"
              style={{
                top: `${props.pad + r * step()}px`,
                left: `${props.pad}px`,
                right: `${props.pad}px`,
                height: `${cell()}px`,
                "grid-template-columns": `repeat(${cols()}, minmax(0, 1fr))`,
                "column-gap": `${props.gap}px`,
                "--cell": `${cell()}px`,
              }}
            >
              <For each={props.items.slice(r * cols(), r * cols() + cols())}>
                {(id) => props.cell(id, cell)}
              </For>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

export function App() {
  const init = readUrl();
  const [left, setLeft] = createSignal<number | null>(init.l);
  const [right, setRight] = createSignal<number | null>(init.r);
  const [qL, setQL] = createSignal("");
  const [qR, setQR] = createSignal("");
  const [loads, setLoads] = createSignal(0);
  const [kw, setKw] = createSignal(0);
  const [size, setSizeSig] = createSignal<Size>(
    (() => {
      const raw = ls.get("size");
      const s = raw === null ? NaN : Number(raw);
      return (SIZES as readonly number[]).includes(s) ? (s as Size) : 0;
    })(),
  );
  const setSize = (s: Size) => {
    setSizeSig(s);
    ls.set("size", String(s));
  };
  const wide = media("(min-width: 768px)");
  const [mSide, setMSide] = createSignal<Side>(init.l === null ? "l" : "r");
  const [mView, setMView] = createSignal<"pick" | "mix">(
    init.l === null && init.r === null ? "pick" : "mix",
  );
  const shareOk = canShareFiles();
  let leftSearch: HTMLInputElement | undefined;

  const get = (s: Side) => (s === "l" ? left() : right());
  const set = (s: Side, v: number | null) =>
    s === "l" ? setLeft(v) : setRight(v);
  const combosFor = (i: number | null): Combos | null => (
    loads(),
    i === null ? null : combos(i)
  );
  const combosOf = (s: Side) => combosFor(get(s));

  onSettled(() => {
    loadMatrix().then(
      () => {
        setLoads((n) => n + 1);
        setArtReady(true);
      },
      () => setArtReady(true),
    );
    idle(() => {
      loadUi().catch(() => {});
      loadKeywords().then(() => setKw(1));
    });
  });

  const [failed, setFailed] = createSignal<ReadonlySet<number>>(new Set());
  const [retries, setRetries] = createSignal(0);
  const pending = new Set<number>();
  let loadTimer = 0;
  const load = (i: number) => {
    if (pending.has(i) || combos(i)) return;
    pending.add(i);
    loadCombos(i).then(
      () => {
        pending.delete(i);
        setLoads((n) => n + 1);
      },
      () => {
        pending.delete(i);
        setFailed((f) => new Set(f).add(i));
        toast.error("Couldn't load mixes");
      },
    );
  };
  const retryLoad = () => {
    setFailed(new Set<number>());
    setRetries((n) => n + 1);
  };
  createEffect(
    () => [left(), right(), retries()] as const,
    ([l, r]) => {
      clearTimeout(loadTimer);
      const sel = [l, r].filter((i): i is number => i !== null);
      const missing = sel.filter((i) => !combos(i));
      if (!missing.length) return;
      const go = () => missing.forEach(load);
      if (missing.length < sel.length) loadTimer = window.setTimeout(go, 200);
      else go();
    },
  );
  onSettled(() => {
    const onOnline = () => failed().size && retryLoad();
    addEventListener("online", onOnline);
    return () => removeEventListener("online", onOnline);
  });

  type MixMem = { id: number; top: number; partner: number | null };
  const mixMem: Record<Side, MixMem | null> = { l: null, r: null };
  const memFor = (s: Side) => {
    const m = mixMem[s];
    return m && m.id === get(s) ? m : null;
  };

  let sel: readonly [number | null, number | null] = [init.l, init.r];
  let urlTimer = 0;
  let lastUrlWrite = -1e9;
  const pageUrl = () => {
    const sp = new URLSearchParams();
    if (sel[0] !== null) sp.set("a", CODES[sel[0]]);
    if (sel[1] !== null) sp.set("b", CODES[sel[1]]);
    const s = sp.toString();
    return (s ? `?${s}` : location.pathname) + location.hash;
  };
  const writeUrl = () => {
    urlTimer = 0;
    lastUrlWrite = performance.now();
    try {
      history.replaceState(null, "", pageUrl());
    } catch {}
  };
  createEffect(
    () => [left(), right()] as const,
    ([l, r]) => {
      sel = [l, r];
      hideTooltip();
      for (const s of ["l", "r"] as const) {
        const id = s === "l" ? l : r;
        const partner = s === "l" ? r : l;
        const m = mixMem[s];
        if (id === null) mixMem[s] = null;
        else if (!m || m.id !== id) mixMem[s] = { id, top: 0, partner };
        else if (partner !== null) m.partner = partner;
      }
      document.title =
        l !== null && r !== null
          ? `${CHARS[l]} + ${CHARS[r]} · Better Emoji`
          : "Better Emoji";
      if (urlTimer) return;
      const wait = 400 - (performance.now() - lastUrlWrite);
      if (wait <= 0) writeUrl();
      else urlTimer = window.setTimeout(writeUrl, wait);
    },
  );

  const single = createMemo<Side | null>(() =>
    left() !== null && right() === null
      ? "l"
      : right() !== null && left() === null
        ? "r"
        : null,
  );
  const result = createMemo(() => {
    const l = left(),
      r = right();
    if (l === null || r === null) return null;
    return combosFor(l)?.url(r) ?? null;
  });
  const loadFailed = createMemo(
    () => (
      loads(),
      [left(), right()].some((i) => i !== null && failed().has(i) && !combos(i))
    ),
  );
  const noCombo = createMemo(
    () =>
      left() !== null &&
      right() !== null &&
      !result() &&
      combosFor(left()) !== null &&
      combosFor(right()) !== null,
  );
  const anchor = createMemo<Side | null>(
    () => single() ?? (result() ? "l" : null),
  );

  const pick = (s: Side, i: number) => {
    if (get(s) === i) {
      set(s, null);
      return;
    }
    set(s, i);
    if (!wide()) {
      setMView("mix");
      if (get(other(s)) === null) setMSide(other(s));
    }
  };
  const back = () => (right() !== null ? setRight(null) : setLeft(null));
  const random = async () => {
    try {
      await loadMatrix();
      const pool = (randomPool ??= ALL.filter(hasMashups));
      const a = pool[(Math.random() * pool.length) | 0];
      const c = await loadCombos(a);
      setLeft(a);
      setRight(c.list[(Math.random() * c.list.length) | 0]);
      setMView("mix");
    } catch {
      toast.error("Couldn't load mixes");
    }
  };

  const doCopy = (url: string, s: Size = size()) => {
    try {
      copyImage(url, s).then(
        () => toast.success("Copied"),
        () =>
          copyText(url).then(
            () => toast("Copied link"),
            () => toast.error("Clipboard blocked"),
          ),
      );
    } catch {
      copyText(url).then(
        () => toast("Copied link"),
        () => toast.error("Clipboard blocked"),
      );
    }
  };
  const doSave = (url: string, s: Size = size()) =>
    download(url, s, fileName(left()!, right()!)).then(
      () => toast.success("Saved"),
      () => toast.error("Couldn't save"),
    );
  const copyLink = (text: string, msg: string) =>
    copyText(text).then(
      () => toast.success(msg),
      () => toast.error("Clipboard blocked"),
    );

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        target.closest("[role=menu]")
      )
        return;
      const typing = target.tagName === "INPUT";
      if (e.key === "Escape") {
        if (typing) {
          const input = target as HTMLInputElement;
          if (input.value) {
            input.value = "";
            input.dispatchEvent(new Event("input", { bubbles: true }));
            return;
          }
          input.blur();
        }
        back();
        return;
      }
      if (typing) return;
      const a = anchor();
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && a) {
        const list = combosOf(a)?.list;
        if (!list?.length) return;
        e.preventDefault();
        const s = other(a);
        const cur = list.indexOf(get(s) ?? -1);
        const n =
          cur < 0
            ? 0
            : (cur + (e.key === "ArrowRight" ? 1 : -1) + list.length) %
              list.length;
        set(s, list[n]);
      } else if (e.key === "/") {
        e.preventDefault();
        leftSearch?.focus();
      } else if (e.key === "r") random();
      else if (e.key === "c" && result()) doCopy(result()!);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const Picker = (p: { side: Side }) => {
    const q = () => (p.side === "l" ? qL() : qR());
    const list = createMemo(() => (kw(), searchEmoji(q(), ALL)));
    const blocked = (i: number) => {
      const oc = combosOf(other(p.side));
      return (
        get(p.side) !== i &&
        get(other(p.side)) !== null &&
        oc !== null &&
        !oc.has(i)
      );
    };
    return (
      <section
        aria-label={p.side === "l" ? "First emoji" : "Second emoji"}
        class="flex min-h-0 flex-1 flex-col"
      >
        <div class="p-2">
          <Input
            ref={(el) => {
              if (p.side === "l") leftSearch = el;
            }}
            type="search"
            placeholder="Search"
            aria-label="Search emoji"
            autocomplete="off"
            value={q()}
            onInput={(e) =>
              (p.side === "l" ? setQL : setQR)(e.currentTarget.value)
            }
          />
        </div>
        <Show when={list().length}>
          <VGrid
            label="Emoji"
            items={list()}
            resetKey={q()}
            min={wide() ? 52 : 48}
            gap={2}
            pad={8}
            reveal={get(p.side)}
            onPick={(i) => pick(p.side, i)}
            onHover={(i, el) => {
              showTooltip(el, () => title(name(i)), "top", 500);
            }}
            cell={(i) => (
              <button
                data-id={i}
                aria-label={name(i)}
                aria-pressed={get(p.side) === i ? "true" : "false"}
                aria-disabled={blocked(i) ? "true" : "false"}
                tabindex={blocked(i) ? -1 : 0}
                class="rounded-lg text-[calc(var(--cell)*0.6)] hover:bg-muted aria-disabled:opacity-20 aria-pressed:ring-2 aria-pressed:ring-ring aria-pressed:ring-inset"
              >
                <Emoji id={i} />
              </button>
            )}
          />
        </Show>
      </section>
    );
  };

  const MixGrid = (p: { side: Side }) => {
    const mixes = () => combosOf(p.side);
    const ids = createMemo(() => mixes()?.list ?? []);
    const anchorName = () => {
      const a = get(p.side);
      return a === null ? "" : name(a);
    };
    return (
      <Show when={mixes()}>
        {(c) => (
          <VGrid
            label="Mixes"
            items={ids()}
            resetKey={get(p.side)}
            min={104}
            cols={wide() ? 3 : undefined}
            gap={wide() ? 12 : 8}
            pad={wide() ? 12 : 8}
            reveal={memFor(p.side)?.partner ?? null}
            initialTop={memFor(p.side)?.top ?? 0}
            onTop={(top) => {
              const m = memFor(p.side);
              if (m) m.top = top;
            }}
            onPick={(partner) => {
              set(other(p.side), partner);
            }}
            onHover={(partner, el) => {
              const text = `${title(anchorName())} + ${name(partner)}`;
              showTooltip(el, () => text, "top", 500);
            }}
            cell={(partner, cellPx) => (
              <button
                data-id={partner}
                aria-label={`${anchorName()} + ${name(partner)}`}
                class="rounded-xl p-[6%] hover:bg-muted"
              >
                <Show
                  keyed
                  when={(() => {
                    const url = c().url(partner);
                    const px = thumbSize(cellPx());
                    return url && px ? thumbUrl(url, px) : url;
                  })()}
                >
                  {(src) => (
                    <img
                      src={src}
                      onLoad={(e) => (e.currentTarget.dataset.loaded = "")}
                      onError={(e) => {
                        const img = e.currentTarget;
                        const full = fullUrl(img.src);
                        if (img.src !== full) img.src = full;
                      }}
                      decoding="async"
                      alt=""
                      class="size-full rounded-full bg-muted data-loaded:rounded-none data-loaded:bg-transparent"
                    />
                  )}
                </Show>
              </button>
            )}
          />
        )}
      </Show>
    );
  };

  let wantMenu: string | null = null;
  const Menu = (p: {
    label: string;
    variant?: "outline";
    children: (m: Ui) => JSX.Element;
  }) => (
    <Show
      when={ui()}
      fallback={
        <Button
          variant={p.variant}
          size="icon-lg"
          aria-label={p.label}
          aria-haspopup="true"
          aria-expanded="false"
          onClick={() => {
            wantMenu = p.label;
            loadUi().catch(() => (wantMenu = null));
          }}
        >
          <Icon icon={ChevronDown} />
        </Button>
      }
    >
      {(m) => {
        const M = m();
        const open = wantMenu === p.label;
        if (open) wantMenu = null;
        return (
          <M.DropdownMenu placement="top-end" gutter={6} defaultOpen={open}>
            <M.DropdownMenuTrigger
              as={Button}
              variant={p.variant}
              size="icon-lg"
              aria-label={p.label}
            >
              <Icon icon={ChevronDown} />
            </M.DropdownMenuTrigger>
            <M.DropdownMenuContent>{p.children(M)}</M.DropdownMenuContent>
          </M.DropdownMenu>
        );
      }}
    </Show>
  );

  const SizeItems = (p: { m: Ui; act: (s: Size) => void }) => (
    <p.m.DropdownMenuRadioGroup value={String(size())}>
      <For each={SIZES as unknown as Size[]}>
        {(s) => (
          <p.m.DropdownMenuRadioItem
            value={String(s)}
            onSelect={() => {
              setSize(s);
              p.act(s);
            }}
          >
            {sizeText(s)}
            <Show when={s === 48}>
              <span class="-mr-6 ml-auto pl-3 text-xs text-muted-foreground in-data-checked:hidden">
                Discord
              </span>
            </Show>
          </p.m.DropdownMenuRadioItem>
        )}
      </For>
    </p.m.DropdownMenuRadioGroup>
  );

  const Result = () => {
    loadUi().catch(() => {});
    return (
      <Show when={result()}>
        {(c) => (
          <div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 p-4">
            <img
              src={c()}
              alt={`${name(left()!)} + ${name(right()!)}`}
              draggable="true"
              class="aspect-square w-full max-w-[min(26rem,55dvh)]"
            />
            <div class="flex flex-wrap items-center justify-center gap-2">
              <ButtonGroup>
                <Button
                  size="lg"
                  onClick={() => doCopy(c())}
                  ref={tooltip(() => (
                    <>
                      Copy {sizeText(size())} <Kbd>C</Kbd>
                    </>
                  ))}
                >
                  <Icon icon={Copy} data-icon="inline-start" /> Copy
                </Button>
                <Menu label="Copy options">
                  {(M) => (
                    <>
                      <SizeItems m={M} act={(s) => doCopy(c(), s)} />
                      <M.DropdownMenuSeparator />
                      <M.DropdownMenuItem
                        onSelect={() => copyLink(c(), "Copied image link")}
                      >
                        <Icon icon={Link} /> Copy image link
                      </M.DropdownMenuItem>
                      <M.DropdownMenuItem
                        onSelect={() =>
                          copyLink(
                            new URL(pageUrl(), location.href).href,
                            "Copied page link",
                          )
                        }
                      >
                        <Icon icon={Link} /> Copy page link
                      </M.DropdownMenuItem>
                    </>
                  )}
                </Menu>
              </ButtonGroup>
              <ButtonGroup>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => doSave(c())}
                  ref={tooltip(() => `Save ${sizeText(size())}`)}
                >
                  <Icon icon={Download} data-icon="inline-start" /> Save
                </Button>
                <Menu label="Save options" variant="outline">
                  {(M) => (
                    <>
                      <SizeItems m={M} act={(s) => doSave(c(), s)} />
                      <Show when={shareOk}>
                        <M.DropdownMenuSeparator />
                        <M.DropdownMenuItem
                          onSelect={() =>
                            share(
                              c(),
                              size(),
                              fileName(left()!, right()!),
                            ).catch(() => {})
                          }
                        >
                          <Icon icon={Share2} /> Share…
                        </M.DropdownMenuItem>
                      </Show>
                    </>
                  )}
                </Menu>
              </ButtonGroup>
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label="All mixes"
                onClick={back}
                ref={tooltip(() => (
                  <>
                    All mixes <Kbd>Esc</Kbd>
                  </>
                ))}
              >
                <Icon icon={LayoutGrid} />
              </Button>
            </div>
          </div>
        )}
      </Show>
    );
  };

  const Middle = () => (
    <Switch>
      <Match when={result()}>
        <Result />
      </Match>
      <Match when={loadFailed()}>
        <div class="grid flex-1 place-items-center">
          <Button variant="outline" size="lg" onClick={retryLoad}>
            <Icon icon={RotateCw} data-icon="inline-start" /> Retry
          </Button>
        </div>
      </Match>
      <Match when={single() === "l"}>
        <MixGrid side="l" />
      </Match>
      <Match when={single() === "r"}>
        <MixGrid side="r" />
      </Match>
      <Match when={noCombo()}>
        <div class="grid flex-1 place-items-center text-7xl">🤷</div>
      </Match>
      <Match when={left() !== null && right() !== null}>
        <div class="flex-1" />
      </Match>
      <Match when={true}>
        <div class="grid flex-1 place-items-center">
          <Button variant="outline" size="lg" onClick={random}>
            <Icon icon={Dices} data-icon="inline-start" /> Random
          </Button>
        </div>
      </Match>
    </Switch>
  );

  const RandomButton = () => (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label="Random mix"
      onClick={random}
      ref={tooltip(
        () => (
          <>
            Random <Kbd>R</Kbd>
          </>
        ),
        "bottom",
      )}
    >
      <Icon icon={Dices} />
    </Button>
  );

  const GitHubButton = () => (
    <a
      href="https://github.com/The-Best-Codes/better-emoji"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="GitHub repository"
      class={buttonClass("ghost", "icon-lg")}
      ref={tooltip(() => "GitHub", "bottom")}
    >
      <Icon icon={GitHub} />
    </a>
  );

  const HeaderActions = () => (
    <div class="flex items-center gap-1">
      <GitHubButton />
      <RandomButton />
    </div>
  );

  const Slot = (p: { side: Side }) => (
    <button
      aria-label={p.side === "l" ? "First emoji" : "Second emoji"}
      aria-pressed={mView() === "pick" && mSide() === p.side ? "true" : "false"}
      onClick={() => {
        if (
          mView() === "pick" &&
          mSide() === p.side &&
          (left() !== null || right() !== null)
        )
          setMView("mix");
        else {
          setMSide(p.side);
          setMView("pick");
        }
      }}
      class="size-12 shrink-0 rounded-lg bg-muted text-3xl aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-inset"
    >
      <Show keyed when={get(p.side)}>
        {(i) => <Emoji id={i} />}
      </Show>
    </button>
  );

  return (
    <>
      <Show
        when={wide()}
        fallback={
          <div class="flex h-dvh flex-col">
            <header class="flex items-center gap-2 border-b px-3 py-2">
              <Slot side="l" />
              <span class="text-lg text-muted-foreground">+</span>
              <Slot side="r" />
              <span class="text-lg text-muted-foreground">=</span>
              <button
                aria-label="Mix"
                onClick={() => {
                  if (left() !== null || right() !== null) setMView("mix");
                }}
                class="size-12 shrink-0 rounded-lg bg-muted p-1"
              >
                <Show when={result()}>{(c) => <img src={c()} alt="" />}</Show>
              </button>
              <div class="ml-auto">
                <HeaderActions />
              </div>
            </header>
            <main class="flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]">
              <Show when={mView() === "pick"} fallback={<Middle />}>
                <Show when={mSide() === "l"} fallback={<Picker side="r" />}>
                  <Picker side="l" />
                </Show>
              </Show>
            </main>
          </div>
        }
      >
        <div class="flex h-dvh flex-col">
          <header class="flex h-14 shrink-0 items-center justify-between px-4">
            <a href="./" class="flex items-center gap-2 font-semibold">
              <img src="favicon.png" alt="" class="size-7" /> Better Emoji
            </a>
            <HeaderActions />
          </header>
          <main class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] gap-3 px-3 pb-3">
            <div class="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
              <Picker side="l" />
            </div>
            <div class="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
              <Middle />
            </div>
            <div class="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
              <Picker side="r" />
            </div>
          </main>
        </div>
      </Show>
      <Show when={ui()}>
        {(m) => {
          const Toaster = m().Toaster;
          return <Toaster position="bottom-center" />;
        }}
      </Show>
      <TooltipProvider />
    </>
  );
}
