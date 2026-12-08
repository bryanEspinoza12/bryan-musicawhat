import { NextRequest, NextResponse } from "next/server";
import { askClaude } from "@/lib/ai";

export async function POST(req: NextRequest) {
  const { prompt, title, artist, lines = 8 } = await req.json();
  try {
    const text = await askClaude(
      "Eres un letrista. Escribes letras originales en español latino, cantables, con rima y frases cortas (máximo 7 palabras por línea) pensadas para mostrarse en un video vertical. No copies letras existentes. Responde SOLO con las líneas de la letra, una por línea, sin títulos, sin numeración y sin comentarios.",
      `Escribe ${lines} líneas de letra.\nTema / idea: ${prompt || "libre"}\n${title ? `Canción de referencia (solo para el ritmo y el ánimo, no copies su letra): ${title}${artist ? ` de ${artist}` : ""}` : ""}`,
      1000,
    );
    return NextResponse.json({ text: text.trim() });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
