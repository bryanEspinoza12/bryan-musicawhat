import { NextRequest, NextResponse } from "next/server";

export type Track = {
  id: string;
  source: "deezer" | "itunes" | "spotify" | "jamendo";
  title: string;
  artist: string;
  album: string;
  cover: string;
  preview: string;
  duration: number;
};

async function deezer(q: string): Promise<Track[]> {
  const r = await fetch(`https://api.deezer.com/search?limit=15&q=${encodeURIComponent(q)}`);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.data ?? [])
    .filter((d: any) => d.preview)
    .map((d: any) => ({
      id: String(d.id),
      source: "deezer",
      title: d.title,
      artist: d.artist?.name ?? "",
      album: d.album?.title ?? "",
      cover: d.album?.cover_xl ?? d.album?.cover_big ?? "",
      preview: d.preview,
      duration: d.duration ?? 0,
    }));
}

async function itunes(q: string): Promise<Track[]> {
  const r = await fetch(
    `https://itunes.apple.com/search?entity=song&limit=10&term=${encodeURIComponent(q)}`,
  );
  if (!r.ok) return [];
  const j = await r.json();
  return (j.results ?? [])
    .filter((d: any) => d.previewUrl)
    .map((d: any) => ({
      id: String(d.trackId),
      source: "itunes",
      title: d.trackName,
      artist: d.artistName,
      album: d.collectionName ?? "",
      cover: String(d.artworkUrl100 ?? "").replace("100x100bb", "1000x1000bb"),
      preview: d.previewUrl,
      duration: Math.round((d.trackTimeMillis ?? 0) / 1000),
    }));
}

/** Jamendo: música Creative Common. Solo usamos las canciones que permiten descargar. */
async function jamendo(q: string): Promise<Track[]> {
  const id = process.env.JAMENDO_CLIENT_ID;
  if (!id) return [];
  const params = new URLSearchParams({
    client_id: id,
    format: "json",
    limit: "10",
    search: q,
    audioformat: "mp32",
    fields: "id,name,artist_name,album_name,duration,audiodownload,audiodownload_allowed,album_image",
  });
  const r = await fetch(`https://api.jamendo.com/v3.0/tracks/?${params}`);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.results ?? [])
    .filter((d: any) => d.audiodownload_allowed && d.audiodownload)
    .map((d: any) => ({
      id: String(d.id),
      source: "jamendo",
      title: d.name,
      artist: d.artist_name ?? "",
      album: d.album_name ?? "",
      cover: d.album_image ?? "",
      preview: d.audiodownload,
      duration: Math.round(Number(d.duration) || 0),
    }));
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim();
  if (!q) return NextResponse.json({ tracks: [] });
  const [a, b, c] = await Promise.allSettled([deezer(q), itunes(q), jamendo(q)]);
  const tracks = [
    ...(a.status === "fulfilled" ? a.value : []),
    ...(b.status === "fulfilled" ? b.value : []),
    ...(c.status === "fulfilled" ? c.value : []),
  ];
  return NextResponse.json({ tracks });
}
