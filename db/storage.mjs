// Penyimpanan gambar: AWS S3 (produksi/staging) atau folder lokal public/uploads (tanpa S3, untuk development).
//   S3_BUCKET, S3_REGION, S3_PUBLIC_BASE_URL (opsional, mis. domain CloudFront), S3_PREFIX (default "blog")
//   Kredensial: AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY di .env, atau IAM role di server.
import fs from "node:fs/promises";
import path from "node:path";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { appRoot, getEnv } from "./env.mjs";

export const storageDriver = () => (getEnv("S3_BUCKET") ? "s3" : "local");
export const storagePrefix = () => (getEnv("S3_PREFIX") ?? "blog").replace(/^\/+|\/+$/g, "");

let client = null;
function s3() {
  if (!client) {
    const accessKeyId = getEnv("AWS_ACCESS_KEY_ID");
    const secretAccessKey = getEnv("AWS_SECRET_ACCESS_KEY");
    client = new S3Client({
      region: getEnv("S3_REGION") ?? "ap-southeast-1",
      ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
    });
  }
  return client;
}

/** Basis URL publik tanpa garis miring di akhir. */
export function publicBase() {
  const custom = getEnv("S3_PUBLIC_BASE_URL");
  if (custom) return custom.replace(/\/+$/, "");
  if (storageDriver() === "s3") return `https://${getEnv("S3_BUCKET")}.s3.${getEnv("S3_REGION") ?? "ap-southeast-1"}.amazonaws.com`;
  return "/uploads";
}

export const publicUrl = (key) => `${publicBase()}/${key}`;

/** Kunci dari URL yang dikelola storage ini (atau null bila bukan). */
export function keyFromUrl(url) {
  const base = `${publicBase()}/`;
  return typeof url === "string" && url.startsWith(base) ? url.slice(base.length) : null;
}

/** URL gambar yang boleh disimpan di artikel: storage ini atau gambar statis lama /images/blogs/. */
export function isAllowedImageUrl(url) {
  if (typeof url !== "string" || url.length > 700 || /[\s"'<>\\]/.test(url) || url.includes("..")) return false;
  return keyFromUrl(url) !== null || /^\/images\/blogs\/[^/?#]+\.(webp|png|jpe?g|gif|avif)$/i.test(url);
}

export async function putObject(key, body, contentType = "image/webp") {
  if (storageDriver() === "s3") {
    await s3().send(
      new PutObjectCommand({
        Bucket: getEnv("S3_BUCKET"),
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
  } else {
    const file = path.join(appRoot(), "public", "uploads", key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
  }
  return publicUrl(key);
}

export async function deleteObject(key) {
  if (storageDriver() === "s3") {
    await s3().send(new DeleteObjectCommand({ Bucket: getEnv("S3_BUCKET"), Key: key }));
  } else {
    await fs.rm(path.join(appRoot(), "public", "uploads", key), { force: true });
  }
}
