import { NextRequest, NextResponse } from "next/server";
import { askClaude } from "@/lib/ai";

export async function POST(req: NextRequest) {
  const { lines, target = "español" } = (await req.json()) as { lines: string[]; target?: string };
  try {
    const text = await askClaude(
      `Traduces letras de canciones al ${target} de forma natural y breve, manteniendo el sentido. Recibes un arreglo JSON de líneas y respondes SOLO con un arreglo JSON de la misma longitud con las traducciones, en el mismo orden. Si una línea ya está en ${target}, devuélvela igual.`,
      JSON.stringify(lines),
      4000,
    );
    const arr = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
    if (!Array.isArray(arr) || arr.length !== lines.length) throw new Error("La traducción no coincide con la letra");
    return NextResponse.json({ translations: arr });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
