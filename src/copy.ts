export const SIZES = [32, 64, 128, 256, 512, 0] as const;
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

export async function pngAt(url: string, size: Size): Promise<Blob> {
  const blob = await fetchBlob(url);
  if (size === 0)
    return blob.type === "image/png"
      ? blob
      : new Blob([blob], { type: "image/png" });
  const bmp = await createImageBitmap(blob);
  let src: CanvasImageSource = bmp;
  let w = bmp.width,
    h = bmp.height;
  const target = size;
  const mk = (cw: number, ch: number) => {
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    return [c, ctx] as const;
  };
  while (w / 2 >= target) {
    const [c, ctx] = mk(Math.round(w / 2), Math.round(h / 2));
    ctx.drawImage(src, 0, 0, c.width, c.height);
    src = c;
    w = c.width;
    h = c.height;
  }
  const [out, ctx] = mk(target, Math.round((target * h) / w));
  ctx.drawImage(src, 0, 0, out.width, out.height);
  bmp.close();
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
