import { emojis, hash } from "./data.json";
import type { Mashups } from "./mashups";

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
  return (kwPromise ??= fetch(`d/${hash}/k.txt`)
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    })
    .then((text) => {
      const kw = text.split("\n");
      if (kw.length !== COUNT) throw new Error("truncated");
      HAY = NAMES.map((n, i) => {
        const name = n.toLowerCase();
        return `|${name}|${kw[i].replaceAll("~", name)}|`;
      });
    })
    .catch(() => {
      kwPromise = null;
    }));
}

export const thumbUrl = (url: string, px: number) => `${url}=s${px}-rw`;
export const fullUrl = (url: string) => url.replace(/=s\d+-rw$/, "");

let cells: Uint8Array | null = null;
let pos: Uint16Array;
let dates: string[];

declare global {
  interface Window {
    __m?: Promise<ArrayBuffer | null> | null;
  }
}

const fetchMatrix = (): Promise<ArrayBuffer> =>
  fetch(`d/${hash}/m.bin`).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  });

const decodeOffThread = (bytes: ArrayBuffer): Promise<Mashups> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./mashups.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<Mashups>) => {
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("decode failed"));
    };
    worker.postMessage({ bytes, count: COUNT }, [bytes]);
  });

let matrixPromise: Promise<void> | null = null;
export function loadMatrix(): Promise<void> {
  if (matrixPromise) return matrixPromise;
  const pre = window.__m;
  window.__m = null;
  const src = pre ? pre.then((buf) => buf ?? fetchMatrix()) : fetchMatrix();
  const p = src.then(decodeOffThread).then((decoded) => {
    pos = decoded.positions;
    dates = decoded.dates;
    cells = decoded.cells;
  });
  p.catch(() => {
    if (matrixPromise === p) matrixPromise = null;
  });
  return (matrixPromise = p);
}

const u = (cp: string) => "u" + cp.split("-").join("-u");
const comboUrl = (left: number, right: number, cell: number) => {
  const l = u(CODES[left]);
  return `https://www.gstatic.com/android/keyboard/emojikitchen/${dates[cell - 1]}/${l}/${l}_${u(CODES[right])}.png`;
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
    m[row + pos[p]] !== 0 || m[pos[p] * COUNT + col] !== 0;
  const list: number[] = [];
  for (let p = 0; p < COUNT; p++) if (has(p)) list.push(p);
  c = {
    list,
    has,
    url: (p) => {
      const fwd = m[row + pos[p]];
      if (fwd) return comboUrl(i, p, fwd);
      const rev = m[pos[p] * COUNT + col];
      return rev ? comboUrl(p, i, rev) : undefined;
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
