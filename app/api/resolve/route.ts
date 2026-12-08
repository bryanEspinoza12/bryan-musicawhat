import { NextRequest, NextResponse } from "next/server";
import type { Track } from "../search/route";

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)|\[.*?\]|-.*$/g, "").replace(/[^a-z0-9]/g, "");

/** Encuentra en Deezer (o Apple) la misma canción que eligió el usuario en Spotify */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const isrc = sp.get("isrc");
  const title = sp.get("title") ?? "";
  const artist = (sp.get("artist") ?? "").split(",")[0].trim();

  const fromDeezer = (d: any): Track => ({
    id: String(d.id),
    source: "deezer",
    title: d.title,
    artist: d.artist?.name ?? artist,
    album: d.album?.title ?? "",
    cover: d.album?.cover_xl ?? "",
    preview: d.preview,
    duration: d.duration ?? 0,
  });

  if (isrc) {
    const r = await fetch(`https://api.deezer.com/track/isrc:${encodeURIComponent(isrc)}`);
    const d = await r.json().catch(() => null);
    // comprobamos que sea la misma canción por si el ISRC está mal asignado
    const same = d && (norm(d.title ?? "").includes(norm(title)) || norm(title).includes(norm(d.title ?? "")) || norm(d.artist?.name ?? "") === norm(artist));
    if (d?.id && d.preview && same) return NextResponse.json({ track: fromDeezer(d) });
  }

  const q = `artist:"${artist}" track:"${title.replace(/\s*[\(\[].*$/, "")}"`;
  const r = await fetch(`https://api.deezer.com/search?limit=10&q=${encodeURIComponent(q)}`);
  const j = await r.json().catch(() => ({}));
  const list: any[] = (j.data ?? []).filter((d: any) => d.preview);
  const best = list.find((d) => norm(d.title) === norm(title)) ?? list[0];
  if (best) return NextResponse.json({ track: fromDeezer(best) });

  const it = await fetch(`https://itunes.apple.com/search?entity=song&limit=5&term=${encodeURIComponent(`${artist} ${title}`)}`);
  const ij = await it.json().catch(() => ({}));
  const d = (ij.results ?? []).find((x: any) => x.previewUrl);
  if (d)
    return NextResponse.json({
      track: {
        id: String(d.trackId),
        source: "itunes",
        title: d.trackName,
        artist: d.artistName,
        album: d.collectionName ?? "",
        cover: String(d.artworkUrl100 ?? "").replace("100x100bb", "1000x1000bb"),
        preview: d.previewUrl,
        duration: Math.round((d.trackTimeMillis ?? 0) / 1000),
      } satisfies Track,
    });

  return NextResponse.json({ error: "No encontré el fragmento de esta canción en Deezer ni en Apple Music." }, { status: 404 });
}
