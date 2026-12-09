import { emojis, hash } from "./data.json";

const ENTRIES = emojis.split("|");
export const COUNT = ENTRIES.length;
export const CODES: string[] = new Array(COUNT);
export const NAMES: string[] = new Array(COUNT);
export const CHARS: string[] = new Array(COUNT);
export const INDEX = new Map<string, number>();
export const ALL: number[] = new Array(COUNT);
const STRIP = (s: string) => s.replace(/[️\u{1f3fb}-\u{1f3ff}]/gu, "");
const CHAR = new Map<string, number>();
for (let i = 0; i < COUNT; i++) {
  const entry = ENTRIES[i];
  const cut = entry.indexOf(" ");
  const code = entry.slice(0, cut);
  const char = String.fromCodePoint(
    ...code.split("-").map((h) => parseInt(h, 16)),
  );
  CODES[i] = code;
  NAMES[i] = entry.slice(cut + 1);
  CHARS[i] = char;
  INDEX.set(code, i);
  CHAR.set(STRIP(char), i);
  ALL[i] = i;
}
let HAY = NAMES.map((n) => `|${n.toLowerCase()}|`);

let kwPromise: Promise<void> | null = null;
export function loadKeywords(): Promise<void> {
  return (kwPromise ??= fetch(`d/${hash}/k.json`)
    .then((r) => r.json() as Promise<string[]>)
    .then((kw) => {
      HAY = NAMES.map((n, i) => `|${n.toLowerCase()}|${kw[i]}|`);
    })
    .catch(() => {
      kwPromise = null;
    }));
}

export const thumbUrl = (url: string, px: number) => `${url}=s${px}-rw`;
export const fullUrl = (url: string) => url.replace(/=s\d+-rw$/, "");

const BASE = 48;
const CELLS = COUNT * COUNT;
let cells: Uint8Array | null = null;
let pos: Uint16Array;
let dates: string[];

declare global {
  interface Window {
    __m?: Promise<ArrayBuffer | null> | null;
  }
}

const fetchMatrix = (): Promise<ArrayBuffer> =>
  fetch(`d/${hash}/m.txt`).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  });

let matrixPromise: Promise<void> | null = null;
export function loadMatrix(): Promise<void> {
  if (matrixPromise) return matrixPromise;
  const pre = window.__m;
  window.__m = null;
  const src = pre ? pre.then((buf) => buf ?? fetchMatrix()) : fetchMatrix();
  const p = src.then((buf) => {
    const bytes = new Uint8Array(buf);
    const tail = CELLS + COUNT * 2;
    if (bytes.length <= tail) throw new Error("truncated");
    pos = new Uint16Array(COUNT);
    for (let i = 0; i < COUNT; i++)
      pos[i] =
        ((bytes[CELLS + i * 2] - BASE) << 6) |
        (bytes[CELLS + i * 2 + 1] - BASE);
    dates = new TextDecoder().decode(bytes.subarray(tail)).split(",");
    cells = bytes;
  });
  p.catch(() => {
    if (matrixPromise === p) matrixPromise = null;
  });
  return (matrixPromise = p);
}

const u = (cp: string) => "u" + cp.split("-").join("-u");
const comboUrl = (left: number, right: number, cell: number) => {
  const l = u(CODES[left]);
  return `https://www.gstatic.com/android/keyboard/emojikitchen/${dates[cell - BASE - 1]}/${l}/${l}_${u(CODES[right])}.png`;
};

export type Combos = {
  list: number[];
  has: (partner: number) => boolean;
  url: (partner: number) => string | undefined;
};

const KEEP = 16;
const built = new Map<number, Combos>();

export function combos(i: number): Combos | null {
  const m = cells;
  if (!m) return null;
  let c = built.get(i);
  if (c) {
    built.delete(i);
    built.set(i, c);
    return c;
  }
  const row = pos[i] * COUNT;
  const col = pos[i];
  const has = (p: number) =>
    m[row + pos[p]] !== BASE || m[pos[p] * COUNT + col] !== BASE;
  const list: number[] = [];
  for (let p = 0; p < COUNT; p++) if (has(p)) list.push(p);
  c = {
    list,
    has,
    url: (p) => {
      const fwd = m[row + pos[p]];
      if (fwd !== BASE) return comboUrl(i, p, fwd);
      const rev = m[pos[p] * COUNT + col];
      return rev !== BASE ? comboUrl(p, i, rev) : undefined;
    },
  };
  built.set(i, c);
  if (built.size > KEEP) built.delete(built.keys().next().value!);
  return c;
}

export const loadCombos = (i: number): Promise<Combos> =>
  loadMatrix().then(() => combos(i)!);

export function searchEmoji(q: string, pool: number[]): number[] {
  q = q.trim().toLowerCase();
  if (!q) return pool;
  const direct = CHAR.get(STRIP(q));
  const terms = q.split(/\s+/);
  const t0 = terms[0];
  const wordHit = (h: string, t: string) =>
    h.includes("|" + t) || h.includes(" " + t);
  const buckets: number[][] = [[], [], [], [], []];
  for (const i of pool) {
    if (i === direct) {
      buckets[0].push(i);
      continue;
    }
    const h = HAY[i];
    let sub = true,
      word = true;
    for (const t of terms) {
      if (!h.includes(t)) {
        sub = false;
        break;
      }
      if (word && !wordHit(h, t)) word = false;
    }
    if (!sub) continue;
    const name = NAMES[i].toLowerCase();
    buckets[
      !word
        ? 4
        : name === q
          ? 0
          : name.startsWith(t0)
            ? 1
            : h.includes("|" + t0)
              ? 2
              : 3
    ].push(i);
  }
  const strong =
    buckets[0].length +
    buckets[1].length +
    buckets[2].length +
    buckets[3].length;
  return (strong ? buckets.slice(0, 4) : buckets).flat();
}
