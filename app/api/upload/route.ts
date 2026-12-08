import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import { MIME, saveBuffer } from "@/lib/cache";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
  const ext = path.extname(file.name).toLowerCase();
  if (!MIME[ext]) return NextResponse.json({ error: `Formato ${ext} no soportado` }, { status: 400 });
  if (file.size > 200 * 1024 * 1024) return NextResponse.json({ error: "El archivo pasa de 200 MB" }, { status: 400 });
  const name = await saveBuffer(Buffer.from(await file.arrayBuffer()), ext);
  return NextResponse.json({ url: `/api/file/${name}`, isVideo: MIME[ext].startsWith("video/") });
}
