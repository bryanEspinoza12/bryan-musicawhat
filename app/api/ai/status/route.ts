import { NextResponse } from "next/server";
import { hasTextAI } from "@/lib/ai";

export function GET() {
  return NextResponse.json({
    transcribe: !!process.env.GROQ_API_KEY,
    // escribir y traducir letras (Gemini o Claude)
    claude: hasTextAI(),
  });
}
