import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { CACHE_DIR, MIME, OUT_DIR, safeName } from "@/lib/cache";

export async function GET(req: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const ok = safeName(name);
  if (!ok) return new Response("Nombre no válido", { status: 400 });
  const dir = name.startsWith("render-") ? OUT_DIR : CACHE_DIR;
  const file = path.join(dir, ok);
  if (!fs.existsSync(file)) return new Response("No existe", { status: 404 });
  const size = fs.statSync(file).size;
  const type = MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=3600",
  };
  if (req.nextUrl.searchParams.has("download")) {
    headers["Content-Disposition"] = `attachment; filename="${req.nextUrl.searchParams.get("download") || ok}"`;
  }
  const range = req.headers.get("range");
  const m = range?.match(/bytes=(\d*)-(\d*)/);
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    const stream = fs.createReadStream(file, { start, end });
    return new Response(stream as any, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(fs.createReadStream(file) as any, {
    headers: { ...headers, "Content-Length": String(size) },
  });
}
