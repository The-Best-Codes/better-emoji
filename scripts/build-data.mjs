import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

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

const hash = crypto
  .createHash("sha1")
  .update(
    JSON.stringify([
      "m2",
      dates,
      perEmoji,
      list.map((e) => [e.emojiCodepoint, e.alt, e.category, e.keywords]),
    ]),
  )
  .digest("hex")
  .slice(0, 10);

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

fs.writeFileSync(
  path.join(root, "src", "data.json"),
  JSON.stringify({ hash, emojis }),
);

const BASE = 48;
if (dates.length + BASE > 126 || N >= 64 * 64)
  throw new Error("matrix encoding overflow");
const first = new Array(N).fill(Infinity);
perEmoji.forEach((arr, i) => {
  for (let k = 1; k < arr.length; k += 2)
    first[i] = Math.min(first[i], arr[k] >> 1);
});
const order = list
  .map((_, i) => i)
  .sort((a, b) => first[a] - first[b] || a - b);
const pos = new Array(N);
order.forEach((i, k) => (pos[i] = k));

const matrix = Buffer.alloc(N * N, BASE);
perEmoji.forEach((arr, i) => {
  for (let k = 0; k < arr.length; k += 2) {
    const p = arr[k];
    const v = arr[k + 1];
    const [l, r] = v & 1 ? [p, i] : [i, p];
    const at = pos[l] * N + pos[r];
    const cell = BASE + 1 + (v >> 1);
    if (matrix[at] !== BASE && matrix[at] !== cell)
      throw new Error(`conflicting mashup ${l}/${r}`);
    if (l !== r && matrix[pos[r] * N + pos[l]] !== BASE)
      throw new Error(`two-way mashup ${l}/${r}`);
    matrix[at] = cell;
  }
});
const posBytes = Buffer.from(
  pos.flatMap((v) => [BASE + (v >> 6), BASE + (v & 63)]),
);

const outDir = path.join(root, "public", "d");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, hash), { recursive: true });
fs.writeFileSync(
  path.join(outDir, hash, "k.json"),
  JSON.stringify(
    list.map((e) =>
      [
        ...new Set(e.keywords.map((k) => k.replace(/_/g, " ").toLowerCase())),
      ].join("|"),
    ),
  ),
);
const packed = Buffer.concat([matrix, posBytes, Buffer.from(dates.join(","))]);
fs.writeFileSync(path.join(outDir, hash, "m.txt"), packed);
console.log(
  `emojis=${N} dates=${dates.length} hash=${hash} matrixBytes=${packed.length}`,
);
