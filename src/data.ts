import raw from "./data.json";

export type Emoji = [string, string, string, number, number];

export const EMOJIS = raw.emojis as Emoji[];
export const CATS = raw.cats;
const DATES = raw.dates;
const HASH = raw.hash;

export const INDEX = new Map(EMOJIS.map((e, i) => [e[0], i]));
let HAY = EMOJIS.map((e) => `|${e[2].toLowerCase()}|`);

let kwPromise: Promise<void> | null = null;
export function loadKeywords(): Promise<void> {
  return (kwPromise ??= fetch(`d/${HASH}/k.json`)
    .then((r) => r.json() as Promise<string[]>)
    .then((kw) => {
      HAY = EMOJIS.map((e, i) => `|${e[2].toLowerCase()}|${kw[i]}|`);
    })
    .catch(() => {
      kwPromise = null;
    }));
}
const STRIP = (s: string) => s.replace(/[\ufe0f\u{1f3fb}-\u{1f3ff}]/gu, "");
const CHAR = new Map(EMOJIS.map((e, i) => [STRIP(e[1]), i]));
export const ALL = EMOJIS.map((_, i) => i);

export const CAT_START: number[] = CATS.map((_, c) =>
  EMOJIS.findIndex((e) => e[3] === c),
);

const u = (cp: string) => "u" + cp.split("-").join("-u");
export function comboUrl(left: string, right: string, date: string) {
  return `https://www.gstatic.com/android/keyboard/emojikitchen/${date}/${u(left)}/${u(left)}_${u(right)}.png`;
}

export const thumbUrl = (url: string, px: number) => `${url}=s${px}-rw`;
export const fullUrl = (url: string) => url.replace(/=s\d+-rw$/, "");

export type Combo = { p: number; url: string };
export type Combos = { list: Combo[]; byPartner: Map<number, Combo> };

const cache = new Map<number, Promise<Combos>>();
export const loaded = new Map<number, Combos>();
declare global {
  interface Window {
    __pre?: Record<string, Promise<number[] | null>>;
  }
}

export function loadCombos(i: number): Promise<Combos> {
  let p = cache.get(i);
  if (p) return p;
  const cp = EMOJIS[i][0];
  const get = (): Promise<number[]> =>
    fetch(`d/${HASH}/${cp}.json`).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  const pre = window.__pre?.[cp];
  if (pre) delete window.__pre![cp];
  const src = pre ? pre.then((arr) => arr ?? get(), get) : get();
  p = src.then((arr) => {
    const list: Combo[] = new Array(arr.length / 2);
    const byPartner = new Map<number, Combo>();
    for (let k = 0; k < arr.length; k += 2) {
      const partner = arr[k],
        v = arr[k + 1];
      const date = DATES[v >> 1];
      const [l, r] =
        v & 1 ? [EMOJIS[partner][0], cp] : [cp, EMOJIS[partner][0]];
      const c = { p: partner, url: comboUrl(l, r, date) };
      list[k / 2] = c;
      byPartner.set(partner, c);
    }
    const combos = { list, byPartner };
    loaded.set(i, combos);
    return combos;
  });
  p.catch(() => cache.delete(i));
  cache.set(i, p);
  return p;
}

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
    const name = EMOJIS[i][2].toLowerCase();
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
