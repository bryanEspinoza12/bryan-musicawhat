import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { CACHE_DIR, safeName } from "@/lib/cache";

/** Transcribe el audio con Whisper (Groq) y devuelve líneas con tiempos por palabra, en segundos del audio */
export async function POST(req: NextRequest) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return NextResponse.json({ error: "Falta GROQ_API_KEY en .env.local" }, { status: 400 });
  const { audioUrl } = await req.json();
  const name = safeName(String(audioUrl).split("/").pop() ?? "");
  if (!name) return NextResponse.json({ error: "Audio no válido" }, { status: 400 });
  const buf = await fs.readFile(path.join(CACHE_DIR, name));

  const form = new FormData();
  form.append("file", new Blob([buf]), name);
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  const j = await r.json();
  if (!r.ok) return NextResponse.json({ error: j?.error?.message ?? "Error al transcribir" }, { status: 400 });

  const words: { word: string; start: number; end: number }[] = j.words ?? [];
  const lines = (j.segments ?? []).map((s: any) => {
    const ws = words
      .filter((w) => w.start >= s.start - 0.05 && w.end <= s.end + 0.05)
      .map((w) => ({ text: w.word.trim(), start: w.start, end: w.end }));
    return { start: s.start, end: s.end, text: String(s.text).trim(), words: ws.length ? ws : undefined };
  });
  return NextResponse.json({ lines, words: words.map((w) => ({ text: w.word.trim(), start: w.start, end: w.end })) });
}
