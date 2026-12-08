import path from "node:path";
import fs from "node:fs/promises";
import crypto from "node:crypto";

export const CACHE_DIR = path.join(process.cwd(), ".cache");
export const OUT_DIR = path.join(process.cwd(), "out");

export const MIME: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

export function safeName(name: string) {
  return /^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(name) ? name : null;
}

export function hash(s: string) {
  return crypto.createHash("sha1").update(s).digest("hex").slice(0, 16);
}

/** Descarga una URL a .cache y devuelve el nombre del archivo */
export async function cacheRemote(url: string, ext: string, key = url): Promise<string> {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const name = `${hash(key)}${ext}`;
  const file = path.join(CACHE_DIR, name);
  try {
    await fs.access(file);
    return name;
  } catch {}
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar (${res.status})`);
  await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
  return name;
}

export async function saveBuffer(buf: Buffer, ext: string): Promise<string> {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const name = `${hash(buf.subarray(0, 65536).toString("base64") + buf.length)}${ext}`;
  await fs.writeFile(path.join(CACHE_DIR, name), buf);
  return name;
}
