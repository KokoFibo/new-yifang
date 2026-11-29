// Pipeline gambar: validasi -> auto-rotate -> hapus metadata -> resize -> WebP (+ varian responsif) -> storage (S3/lokal) + tabel media.
import sharp from "sharp";
import { putObject, publicUrl, storagePrefix } from "../../db/storage.mjs";
import { HttpError } from "./http";
import { insertMedia, storageKeyTaken, type MediaDto } from "./repo/media";
import type { SessionUser } from "./permissions";

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_WIDTH = 1600;
const VARIANT_WIDTHS = [480, 800, 1200];

type Detected = "jpeg" | "png" | "webp" | "gif" | "avif";

/** Deteksi tipe dari isi file (bukan dari nama/Content-Type yang bisa dipalsukan). */
export function sniff(buf: Buffer): Detected | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.subarray(0, 4).toString("ascii") === "GIF8") return "gif";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  if (buf.subarray(4, 8).toString("ascii") === "ftyp" && /avif|avis/.test(buf.subarray(8, 16).toString("ascii"))) return "avif";
  return null;
}

export interface UploadResult extends MediaDto {
  inlineUrl: string;
  inlineWidth: number;
  inlineHeight: number;
  inlineSrcset: string | null;
  bytesIn: number;
  bytesOut: number;
}

async function uniqueKey(folder: string, base: string): Promise<{ base: string; key: string }> {
  let name = base || "gambar";
  for (let i = 2; i < 300; i++) {
    const key = `${folder}/${name}.webp`;
    if (!(await storageKeyTaken(key))) return { base: name, key };
    name = `${base}-${i}`;
  }
  const rnd = `${base}-${Date.now().toString(36)}`;
  return { base: rnd, key: `${folder}/${rnd}.webp` };
}

/** @param baseName nama file dasar (ASCII) dari slug judul, mis. "tips-pinyin-konsonan" */
export async function processUpload(
  input: Buffer,
  baseName: string,
  kind: "cover" | "inline" | "og",
  alt: string,
  user?: SessionUser
): Promise<UploadResult> {
  if (input.length > MAX_UPLOAD_BYTES) throw new HttpError(413, "Ukuran file maksimal 12 MB");
  const type = sniff(input);
  if (!type) throw new HttpError(422, "Format tidak didukung. Gunakan JPG, PNG, WebP, GIF, atau AVIF");

  const animated = type === "gif";
  const pipeline = () => {
    let img = sharp(input, { animated, limitInputPixels: 80_000_000, failOn: "error" });
    if (!animated) img = img.rotate();
    return img;
  };

  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, { animated, limitInputPixels: 80_000_000 }).metadata();
  } catch {
    throw new HttpError(422, "File gambar rusak atau tidak bisa dibaca");
  }
  const srcWidth = meta.width ?? 0;
  if (!srcWidth) throw new HttpError(422, "Dimensi gambar tidak terbaca");

  const now = new Date();
  const folder = `${storagePrefix()}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const { base, key } = await uniqueKey(folder, baseName);

  // ---- Gambar OG: tepat 1200x630 ----
  if (kind === "og") {
    const buf = await pipeline().resize(1200, 630, { fit: "cover", position: "attention" }).webp({ quality: 82, effort: 5 }).toBuffer();
    const url = await putObject(key, buf, "image/webp");
    const media = await insertMedia({
      storageKey: key, url, kind, alt, width: 1200, height: 630, bytesOriginal: input.length, bytesStored: buf.length,
      variants: [{ key, url, width: 1200 }], userId: user?.id,
    });
    return { ...media, inlineUrl: url, inlineWidth: 1200, inlineHeight: 630, inlineSrcset: null, bytesIn: input.length, bytesOut: buf.length };
  }

  // ---- Gambar utama ----
  const mainBuf = await pipeline().resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toBuffer();
  const mainMeta = await sharp(mainBuf, { animated }).metadata();
  const width = mainMeta.width ?? srcWidth;
  const height = mainMeta.pageHeight ?? mainMeta.height ?? 0;

  const mainUrl = await putObject(key, mainBuf, "image/webp");
  const variants: { key: string; url: string; width: number }[] = [];
  for (const w of VARIANT_WIDTHS) {
    if (w >= width) continue;
    const buf = await pipeline().resize({ width: w }).webp({ quality: 78, effort: 4 }).toBuffer();
    const vKey = `${folder}/${base}-${w}.webp`;
    variants.push({ key: vKey, url: await putObject(vKey, buf, "image/webp"), width: w });
  }

  let ogUrl: string | null = null;
  if (kind === "cover" && !animated) {
    const buf = await pipeline().resize(1200, 630, { fit: "cover", position: "attention" }).webp({ quality: 82, effort: 4 }).toBuffer();
    const oKey = `${folder}/${base}-og.webp`;
    ogUrl = await putObject(oKey, buf, "image/webp");
    variants.push({ key: oKey, url: ogUrl, width: 1200 });
  }

  const sized = variants.filter((v) => !v.key.endsWith("-og.webp"));
  const srcset = [...sized.map((v) => `${v.url} ${v.width}w`), `${mainUrl} ${width}w`].join(", ");

  // Untuk gambar di dalam artikel: varian <=1200px agar halaman tidak berat
  const use1200 = width > 1200 ? sized.find((v) => v.width === 1200) : undefined;
  const inlineUrl = use1200 ? use1200.url : mainUrl;
  const inlineWidth = use1200 ? 1200 : width;
  const inlineHeight = height && width ? Math.round((inlineWidth * height) / width) : 0;
  const inlineParts = [...sized.filter((v) => v.width <= inlineWidth).map((v) => `${v.url} ${v.width}w`)];
  if (!use1200) inlineParts.push(`${mainUrl} ${width}w`);

  const media = await insertMedia({
    storageKey: key, url: mainUrl, kind, alt, width, height, bytesOriginal: input.length, bytesStored: mainBuf.length,
    srcset, ogUrl, variants, userId: user?.id,
  });
  return {
    ...media,
    inlineUrl,
    inlineWidth,
    inlineHeight,
    inlineSrcset: inlineParts.length > 1 ? inlineParts.join(", ") : null,
    bytesIn: input.length,
    bytesOut: mainBuf.length,
  };
}

export { publicUrl };
