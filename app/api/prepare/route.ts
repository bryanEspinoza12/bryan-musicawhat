import { NextRequest, NextResponse } from "next/server";
import { cacheRemote } from "@/lib/cache";

/** Descarga el fragmento y la portada a la caché local para que el preview y el render los lean del mismo servidor */
export async function POST(req: NextRequest) {
  const { id, source, preview, cover } = await req.json();
  try {
    if (source === "spotify") {
      // de Spotify solo guardamos la portada: el audio lo reproduce Spotify y no se descarga
      const img = cover ? await cacheRemote(cover, ".jpg", `spotify-${id}-cover`) : "";
      return NextResponse.json({ audioUrl: "", coverUrl: img ? `/api/file/${img}` : "" });
    }
    let audioSrc = preview as string;
    if (source === "deezer") {
      // los enlaces de Deezer caducan: pedimos uno nuevo
      const r = await fetch(`https://api.deezer.com/track/${encodeURIComponent(id)}`);
      const j = await r.json();
      if (j.preview) audioSrc = j.preview;
    }
    const audio = await cacheRemote(audioSrc, source === "itunes" ? ".m4a" : ".mp3", `${source}-${id}-audio`);
    const img = cover ? await cacheRemote(cover, ".jpg", `${source}-${id}-cover`) : "";
    return NextResponse.json({
      audioUrl: `/api/file/${audio}`,
      coverUrl: img ? `/api/file/${img}` : "",
    });
  } catch (e: any) {
    return NextResponse.json({ error: `No se pudo bajar el audio: ${e.message}` }, { status: 502 });
  }
}
