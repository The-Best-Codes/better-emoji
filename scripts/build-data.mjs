import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  codeCells,
  codeTables,
  decodeMashups,
  storedPositions,
} from "../src/mashups.ts";

const SRC_URL =
  "https://raw.githubusercontent.com/xsalazar/emoji-kitchen-backend/main/app/metadata.json";
const root = path.resolve(import.meta.dirname, "..");
const cacheFile = process.argv[2] || path.join(root, ".cache", "metadata.json");

if (!fs.existsSync(cacheFile)) {
  console.log("Downloading metadata (~100MB)…");
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  const res = await fetch(SRC_URL);
  if (!res.ok) throw new Error(`fetch failed ${res.status}`);
  fs.writeFileSync(cacheFile, Buffer.from(await res.arrayBuffer()));
}

const { data } = JSON.parse(fs.readFileSync(cacheFile, "utf8"));

const CATS = [
  "smileys & emotion",
  "people & body",
  "animals & nature",
  "food & drink",
  "travel & places",
  "activities",
  "objects",
  "symbols",
];

const catOf = (e) =>
  CATS.includes(e.category) ? CATS.indexOf(e.category) : CATS.length - 1;
const list = Object.values(data).sort(
  (a, b) => catOf(a) - catOf(b) || a.gBoardOrder - b.gBoardOrder,
);
const index = new Map(list.map((e, i) => [e.emojiCodepoint, i]));
const dates = [
  ...new Set(
    list.flatMap((e) =>
      Object.values(e.combinations)
        .flat()
        .map((c) => c.date),
    ),
  ),
].sort();
const dateIdx = new Map(dates.map((d, i) => [d, i]));

const partnersOf = list.map((e) =>
  Object.values(e.combinations)
    .map((arr) => arr.find((c) => c.isLatest))
    .filter(Boolean)
    .map((c) => {
      const other =
        c.leftEmojiCodepoint === e.emojiCodepoint
          ? c.rightEmojiCodepoint
          : c.leftEmojiCodepoint;
      const flip = c.leftEmojiCodepoint === e.emojiCodepoint ? 0 : 1;
      return { p: index.get(other), d: dateIdx.get(c.date), flip };
    })
    .filter((x) => x.p !== undefined),
);
partnersOf.forEach((partners, i) => {
  for (const x of partners)
    if (!partnersOf[x.p].some((y) => y.p === i))
      partnersOf[x.p].push({ p: i, d: x.d, flip: x.flip ^ 1 });
});
const perEmoji = partnersOf.map((partners) =>
  partners.sort((a, b) => a.p - b.p).flatMap((x) => [x.p, x.d * 2 + x.flip]),
);

const N = list.length;
const SEP = "|";
const charOf = (cp) =>
  String.fromCodePoint(...cp.split("-").map((h) => parseInt(h, 16)));
const emojis = list
  .map((e) => {
    const name = e.alt.replace(/_/g, " ");
    if (charOf(e.emojiCodepoint) !== e.emoji)
      throw new Error(`emoji mismatch for ${e.emojiCodepoint}`);
    if (!/^[0-9a-f-]+$/.test(e.emojiCodepoint) || name.includes(SEP))
      throw new Error(`unencodable emoji ${e.emojiCodepoint}`);
    return `${e.emojiCodepoint} ${name}`;
  })
  .join(SEP);

if (dates.length > 62 || N >= 64 * 64)
  throw new Error("matrix encoding overflow");
const firstDateByEmoji = new Uint8Array(N).fill(dates.length + 1);
perEmoji.forEach((arr, i) => {
  for (let k = 1; k < arr.length; k += 2)
    firstDateByEmoji[i] = Math.min(firstDateByEmoji[i], 1 + (arr[k] >> 1));
});
const pos = storedPositions(firstDateByEmoji);

const matrix = new Uint8Array(N * N);
perEmoji.forEach((arr, i) => {
  for (let k = 0; k < arr.length; k += 2) {
    const p = arr[k];
    const v = arr[k + 1];
    const [l, r] = v & 1 ? [p, i] : [i, p];
    const at = pos[l] * N + pos[r];
    const cell = 1 + (v >> 1);
    if (matrix[at] && matrix[at] !== cell)
      throw new Error(`conflicting mashup ${l}/${r}`);
    if (l !== r && matrix[pos[r] * N + pos[l]])
      throw new Error(`two-way mashup ${l}/${r}`);
    matrix[at] = cell;
  }
});

const dated = new Uint8Array(N * N);
const leftward = new Uint8Array(N * N);
for (let a = 0; a < N; a++)
  for (let b = 0; b < N; b++) {
    const cell = matrix[a * N + b];
    if (!cell) continue;
    dated[a * N + b] = dated[b * N + a] = cell;
    leftward[a * N + b] = 1;
  }

const ref1 = new Int32Array(N).fill(-1);
const ref2 = new Int32Array(N).fill(-1);
const mostSimilar = (a, skip, counts) => {
  let best = -1;
  let bestScore = -1;
  for (let r = 0; r < a; r++) {
    if (r === skip) continue;
    let score = 0;
    for (let b = 0; b < N; b++)
      if (counts[b] && dated[a * N + b] === dated[r * N + b]) score++;
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best;
};
for (let a = 1; a < N; a++) {
  ref1[a] = mostSimilar(a, -1, new Uint8Array(N).fill(1));
  if (a === 1) continue;
  const unmatched = new Uint8Array(N);
  for (let b = 0; b < N; b++)
    unmatched[b] = dated[a * N + b] !== dated[ref1[a] * N + b] ? 1 : 0;
  ref2[a] = mostSimilar(a, ref1[a], unmatched);
}

class BitWriter {
  low = 0;
  high = 0xffffffff;
  bytes = [];

  bit(probability, value) {
    const split =
      this.low + Math.floor((this.high - this.low) / 4096) * probability;
    if (value) this.high = split;
    else this.low = split + 1;
    while (((this.low ^ this.high) & 0xff000000) === 0) {
      this.bytes.push(this.high >>> 24);
      this.low = (this.low << 8) >>> 0;
      this.high = ((this.high << 8) | 255) >>> 0;
    }
    return value;
  }

  finish() {
    for (let shift = 24; shift >= 0; shift -= 8)
      this.bytes.push((this.low >>> shift) & 255);
    return this.bytes;
  }
}

const header = [dates.length];
let previousDate = 0;
for (const date of dates) {
  if (!/^\d{8}$/.test(date)) throw new Error(`unencodable date ${date}`);
  let delta = Number(date) - previousDate;
  previousDate = Number(date);
  for (; delta >= 128; delta = Math.floor(delta / 128))
    header.push(128 | (delta % 128));
  header.push(delta);
}
const firstDate = new Uint8Array(N);
pos.forEach((at, i) => (firstDate[at] = firstDateByEmoji[i]));
const writer = new BitWriter();
codeTables(writer, N, firstDateByEmoji.slice(), ref1, ref2, true);
codeCells(
  writer,
  N,
  dates.length,
  firstDate,
  ref1,
  ref2,
  dated,
  leftward,
  true,
);
const packed = Uint8Array.from([...header, ...writer.finish()]);

const decoded = decodeMashups(packed, N);
if (
  decoded.dates.join() !== dates.join() ||
  decoded.positions.some((at, i) => at !== pos[i]) ||
  decoded.cells.some((cell, i) => cell !== matrix[i])
)
  throw new Error("mashup matrix does not round-trip");

const OWN_NAME = "~";
const keywordSets = list.map((e) => {
  const name = e.alt.replace(/_/g, " ").toLowerCase();
  const all = [
    ...new Set(e.keywords.map((k) => k.replace(/_/g, " ").toLowerCase())),
  ];
  if (all.some((k) => /[~\n]/.test(k)))
    throw new Error(`unencodable keyword for ${e.emojiCodepoint}`);
  return all.filter(
    (k) => !name.startsWith(k) && !all.some((o) => o !== k && o.startsWith(k)),
  );
});
const keywordUses = new Map();
for (const k of keywordSets.flat())
  keywordUses.set(k, (keywordUses.get(k) ?? 0) + 1);
const keywords = keywordSets
  .map((set, i) => {
    const name = list[i].alt.replace(/_/g, " ").toLowerCase();
    const named = (k) => name.length >= 3 && k.includes(name);
    const byUse = set.sort(
      (a, b) => keywordUses.get(b) - keywordUses.get(a) || (a < b ? -1 : 1),
    );
    return [
      ...byUse.filter((k) => !named(k)),
      ...byUse.filter(named).map((k) => k.split(name).join(OWN_NAME)),
    ].join(SEP);
  })
  .join("\n");

const hash = crypto
  .createHash("sha1")
  .update(JSON.stringify(["m3", emojis, keywords]))
  .update(packed)
  .digest("hex")
  .slice(0, 10);

fs.writeFileSync(
  path.join(root, "src", "data.json"),
  JSON.stringify({ hash, emojis }),
);

const outDir = path.join(root, "public", "d");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, hash), { recursive: true });
fs.writeFileSync(path.join(outDir, hash, "k.txt"), keywords);
fs.writeFileSync(path.join(outDir, hash, "m.bin"), packed);
console.log(
  `emojis=${N} dates=${dates.length} hash=${hash} matrixBytes=${packed.length} keywordBytes=${Buffer.byteLength(keywords)}`,
);
