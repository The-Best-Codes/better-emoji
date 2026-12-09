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
      dates,
      perEmoji,
      list.map((e) => [e.emojiCodepoint, e.alt, e.category, e.keywords]),
    ]),
  )
  .digest("hex")
  .slice(0, 10);

const emojis = list.map((e, i) => [
  e.emojiCodepoint,
  e.emoji,
  e.alt.replace(/_/g, " "),
  catOf(e),
  perEmoji[i].length / 2,
]);

fs.writeFileSync(
  path.join(root, "src", "data.json"),
  JSON.stringify({ hash, cats: CATS, dates, emojis }),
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
let bytes = 0;
list.forEach((e, i) => {
  const s = JSON.stringify(perEmoji[i]);
  bytes += s.length;
  fs.writeFileSync(path.join(outDir, hash, `${e.emojiCodepoint}.json`), s);
});
console.log(
  `emojis=${list.length} dates=${dates.length} hash=${hash} comboBytes=${bytes}`,
);
