export const SIZES = [32, 48, 64, 128, 256, 512, 0] as const;
export type Size = (typeof SIZES)[number];
export const sizeLabel = (s: Size) => (s === 0 ? "Full" : `${s}`);

const blobCache = new Map<string, Promise<Blob>>();
function fetchBlob(url: string) {
  let p = blobCache.get(url);
  if (!p) {
    p = fetch(url, { mode: "cors" }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.blob();
    });
    p.catch(() => blobCache.delete(url));
    blobCache.set(url, p);
    if (blobCache.size > 40) blobCache.delete(blobCache.keys().next().value!);
  }
  return p;
}

const lanczos = (x: number) => {
  if (x === 0) return 1;
  if (x <= -3 || x >= 3) return 0;
  const p = Math.PI * x;
  return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p);
};

function resizeAxis(
  src: Float32Array,
  w: number,
  h: number,
  n: number,
  horizontal: boolean,
) {
  const from = horizontal ? w : h;
  const lines = horizontal ? h : w;
  const ow = horizontal ? n : w;
  const out = new Float32Array(ow * (horizontal ? h : n) * 4);
  const inStep = horizontal ? 4 : w * 4;
  const inLine = horizontal ? w * 4 : 4;
  const outStep = horizontal ? 4 : ow * 4;
  const outLine = horizontal ? ow * 4 : 4;
  const ratio = from / n;
  const scale = Math.max(1, ratio);
  const weights = new Float32Array(Math.ceil(6 * scale) + 2);
  for (let i = 0; i < n; i++) {
    const center = (i + 0.5) * ratio;
    const lo = Math.max(0, Math.floor(center - 3 * scale));
    const hi = Math.min(from, Math.ceil(center + 3 * scale));
    let sum = 0;
    for (let j = lo; j < hi; j++)
      sum += weights[j - lo] = lanczos((j + 0.5 - center) / scale);
    for (let line = 0; line < lines; line++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = lo; j < hi; j++) {
        const k = line * inLine + j * inStep;
        const wt = weights[j - lo];
        r += src[k] * wt;
        g += src[k + 1] * wt;
        b += src[k + 2] * wt;
        a += src[k + 3] * wt;
      }
      const o = line * outLine + i * outStep;
      out[o] = r / sum;
      out[o + 1] = g / sum;
      out[o + 2] = b / sum;
      out[o + 3] = a / sum;
    }
  }
  return out;
}

function resize(img: ImageData, tw: number, th: number) {
  const { width: w, height: h, data } = img;
  const pre = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    pre[i] = data[i] * a;
    pre[i + 1] = data[i + 1] * a;
    pre[i + 2] = data[i + 2] * a;
    pre[i + 3] = data[i + 3];
  }
  const res = resizeAxis(resizeAxis(pre, w, h, tw, true), tw, h, th, false);
  const out = new ImageData(tw, th);
  for (let i = 0; i < res.length; i += 4) {
    const a = Math.min(255, res[i + 3]);
    if (a <= 0) continue;
    const k = 255 / a;
    out.data[i] = res[i] * k;
    out.data[i + 1] = res[i + 1] * k;
    out.data[i + 2] = res[i + 2] * k;
    out.data[i + 3] = a;
  }
  return out;
}

// Emoji Kitchen art has uneven transparent margins, which makes it render
// smaller than native emoji. Crop to the visible pixels and center the result
// in a square so it fills the whole output size.
function trimSquare(img: ImageData) {
  const { width: w, height: h, data } = img;
  let l = w,
    t = h,
    r = -1,
    b = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
  if (r < 0) return img;
  const cw = r - l + 1;
  const ch = b - t + 1;
  const side = Math.max(cw, ch);
  const out = new ImageData(side, side);
  const ox = (side - cw) >> 1;
  const oy = (side - ch) >> 1;
  for (let y = 0; y < ch; y++) {
    const from = ((t + y) * w + l) * 4;
    out.data.set(
      data.subarray(from, from + cw * 4),
      ((oy + y) * side + ox) * 4,
    );
  }
  return out;
}

export async function pngAt(url: string, size: Size): Promise<Blob> {
  const blob = await fetchBlob(url);
  if (size === 0)
    return blob.type === "image/png"
      ? blob
      : new Blob([blob], { type: "image/png" });
  const bmp = await createImageBitmap(blob);
  const { width: w, height: h } = bmp;
  const mk = (cw: number, ch: number) => {
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    return [c, c.getContext("2d")!] as const;
  };
  const [, sctx] = mk(w, h);
  sctx.drawImage(bmp, 0, 0);
  bmp.close();
  const [out, ctx] = mk(size, size);
  ctx.putImageData(
    resize(trimSquare(sctx.getImageData(0, 0, w, h)), size, size),
    0,
    0,
  );
  return new Promise((res, rej) =>
    out.toBlob(
      (b) => (b ? res(b) : rej(new Error("encode failed"))),
      "image/png",
    ),
  );
}

export async function copyImage(url: string, size: Size) {
  if (!("ClipboardItem" in window) || !navigator.clipboard?.write)
    throw new Error("unsupported");
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": pngAt(url, size) }),
  ]);
}

export const copyText = (t: string) => navigator.clipboard.writeText(t);

export async function download(url: string, size: Size, name: string) {
  const b = await pngAt(url, size);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = `${name}${size ? `-${size}` : ""}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function share(url: string, size: Size, name: string) {
  const b = await pngAt(url, size);
  const file = new File([b], `${name}.png`, { type: "image/png" });
  await navigator.share({ files: [file], title: name });
}
export const canShareFiles = () => {
  try {
    return !!navigator.canShare?.({
      files: [new File([""], "x.png", { type: "image/png" })],
    });
  } catch {
    return false;
  }
};
