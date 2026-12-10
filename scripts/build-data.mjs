import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  cellIndex,
  pairing,
  parseMatrix,
  triangleSize,
} from "../src/matrix.ts";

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

if (2 * dates.length + 1 > 255 || N > 65535)
  throw new Error("matrix encoding overflow");
const firstDate = new Array(N).fill(Infinity);
perEmoji.forEach((arr, i) => {
  for (let k = 1; k < arr.length; k += 2)
    firstDate[i] = Math.min(firstDate[i], arr[k] >> 1);
});
const order = list
  .map((_, i) => i)
  .sort((a, b) => firstDate[a] - firstDate[b] || a - b);
const pos = new Array(N);
order.forEach((i, k) => (pos[i] = k));

const cells = Buffer.alloc(triangleSize(N));
const pairs = new Set();
perEmoji.forEach((arr, i) => {
  for (let k = 0; k < arr.length; k += 2) {
    const p = arr[k];
    const v = arr[k + 1];
    const [l, r] = v & 1 ? [p, i] : [i, p];
    const at = cellIndex(pos[l], pos[r]);
    const cell = 2 * (1 + (v >> 1)) + (pos[l] >= pos[r] ? 0 : 1);
    if (cells[at] && cells[at] !== cell)
      throw new Error(`conflicting mashup ${l}/${r}`);
    cells[at] = cell;
    pairs.add(at);
  }
});
const packed = Buffer.concat([
  cells,
  Buffer.from(pos.flatMap((v) => [v >> 8, v & 255])),
  Buffer.from(dates.join(",")),
]);

const parsed = parseMatrix(
  packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length),
  N,
);
const roundTrips =
  parsed.dates.join() === dates.join() &&
  parsed.positions.every((at, i) => at === pos[i]) &&
  parsed.cells.reduce((n, v) => n + (v ? 1 : 0), 0) === pairs.size &&
  perEmoji.every((arr, i) => {
    for (let k = 0; k < arr.length; k += 2) {
      const date = 1 + (arr[k + 1] >> 1);
      const left = arr[k + 1] & 1 ? -date : date;
      if (pairing(parsed.cells, pos[i], pos[arr[k]]) !== left) return false;
    }
    return true;
  });
if (!roundTrips) throw new Error("mashup matrix does not round-trip");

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
  .update(JSON.stringify(["m4", emojis, keywords]))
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
fs.writeFileSync(path.join(outDir, hash, "m.txt"), packed);
console.log(
  `emojis=${N} dates=${dates.length} hash=${hash} matrixBytes=${packed.length} keywordBytes=${Buffer.byteLength(keywords)}`,
);
