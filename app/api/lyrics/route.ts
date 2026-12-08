import { NextRequest, NextResponse } from "next/server";

const clean = (s: string) =>
  s
    .replace(/\s*[\(\[](feat|ft|with|con)\.?[^\)\]]*[\)\]]/gi, "")
    .replace(/\s+-\s+.*(remaster|version|versión|live|en vivo|edit|radio).*$/i, "")
    .trim();

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)|\[.*?\]/g, "").replace(/[^a-z0-9]/g, "");

const UA = { "User-Agent": "LetraEstado/0.2 (personal project)" };

type Hit = { trackName: string; artistName: string; duration: number; syncedLyrics?: string; plainLyrics?: string; instrumental?: boolean };

/**
 * Puntúa qué tan probable es que una letra de LRCLIB sea de ESTA canción:
 * mismo título, mismo artista y, sobre todo, misma duración (otra versión = otros tiempos).
 */
function score(h: Hit, title: string, artists: string[], duration: number): number {
  if (h.instrumental) return -1;
  const t = norm(h.trackName), want = norm(title);
  let s = 0;
  if (t === want) s += 4;
  else if (t.includes(want) || want.includes(t)) s += 2;
  else return -1;
  const a = norm(h.artistName);
  if (artists.some((x) => a.includes(norm(x)) || norm(x).includes(a))) s += 3;
  else s -= 2;
  if (duration > 0 && h.duration) {
    const d = Math.abs(h.duration - duration);
    // otra versión (remaster, radio edit, en vivo) suele durar distinto: sus tiempos no cuadran con Spotify
    if (d <= 2) s += 4;
    else if (d <= 4) s += 0;
    else s -= 6;
  }
  if (h.syncedLyrics) s += 2;
  return s;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rawTitle = sp.get("title") ?? "";
  const title = clean(rawTitle);
  const artists = (sp.get("artist") ?? "").split(/,|&| feat\.?| x /i).map((a) => a.trim()).filter(Boolean);
  const duration = Number(sp.get("duration") ?? 0);
  if (!title) return NextResponse.json({ synced: null, plain: null });

  try {
    const hits: Hit[] = [];
    // 1) coincidencia exacta con duración
    if (duration > 0) {
      const q = new URLSearchParams({ track_name: title, artist_name: artists[0] ?? "", duration: String(Math.round(duration)) });
      const r = await fetch(`https://lrclib.net/api/get?${q}`, { headers: UA });
      if (r.ok) hits.push(await r.json());
    }
    // 2) búsquedas más amplias
    const searches = [
      new URLSearchParams({ track_name: title, artist_name: artists[0] ?? "" }),
      new URLSearchParams({ q: `${title} ${artists[0] ?? ""}` }),
    ];
    for (const q of searches) {
      const r = await fetch(`https://lrclib.net/api/search?${q}`, { headers: UA });
      if (r.ok) hits.push(...((await r.json()) as Hit[]));
    }

    const ranked = hits
      .filter((h) => h && (h.syncedLyrics || h.plainLyrics))
      .map((h) => ({ h, s: score(h, title, artists, duration) }))
      .filter((x) => x.s >= 3)
      .sort((a, b) => b.s - a.s);
    const best = ranked[0]?.h;
    if (!best) return NextResponse.json({ synced: null, plain: null });
    return NextResponse.json({
      synced: best.syncedLyrics ?? null,
      plain: best.plainLyrics ?? null,
      match: { title: best.trackName, artist: best.artistName, duration: best.duration },
    });
  } catch {
    return NextResponse.json({ synced: null, plain: null });
  }
}
