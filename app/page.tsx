"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, PlayerRef } from "@remotion/player";
import { LyricVideo } from "@/remotion/LyricVideo";
import {
  FPS,
  HEIGHT,
  LyricLine,
  Palette,
  TemplateId,
  VideoProps,
  WIDTH,
  defaultPalette,
  parseLrc,
  plainToLines,
  toLrc,
} from "@/remotion/types";
import { paletteFromImage } from "@/lib/palette";
import { attachWordTimes, findOffset } from "@/lib/align";
import { guessLanguage, transcribeInBrowser, wordsToLines } from "@/lib/transcribe-browser";
import { SpotifyPanel } from "@/components/SpotifyPanel";
import type { SpTrack } from "@/lib/spotify";
import { pause as spPause, playFrom, playingOn, position as spPosition, seekSong, setVolume as spSetVolume } from "@/lib/spotify-player";
import type { Track } from "./api/search/route";

type Tab = "letra" | "estilo" | "tramo" | "exportar";

const TEMPLATES: { id: TemplateId; name: string; hint: string }[] = [
  { id: "karaoke", name: "Karaoke", hint: "Se ilumina palabra por palabra" },
  { id: "bigtext", name: "Letra grande", hint: "Una frase a la vez, gigante" },
  { id: "coverwave", name: "Portada y onda", hint: "Barras que siguen el ritmo" },
  { id: "custombg", name: "Tu fondo", hint: "Tu foto o video detrás" },
];

const PRESETS: Palette[] = [
  defaultPalette,
  { bg: "#0E2A2B", bg2: "#1F5C58", accent: "#7CF2D8", text: "#F1FFFC" },
  { bg: "#2B0F1E", bg2: "#6B1E45", accent: "#FF8FB8", text: "#FFF2F7" },
  { bg: "#1D1A12", bg2: "#4A3F1E", accent: "#F5D76E", text: "#FFFBEA" },
];

const EMOJIS = ["❤️", "✨", "🔥", "🥺", "🌙", "💜", "🎶", "😌"];

const fmt = (s: number) => {
  const v = Math.max(0, s);
  return `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}`;
};

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
  return j;
}

export default function Home() {
  const playerRef = useRef<PlayerRef>(null);

  // búsqueda
  const [source, setSource] = useState<"spotify" | "buscar">("buscar");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  // canción
  const [track, setTrack] = useState<Track | null>(null);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [audioDur, setAudioDur] = useState(30);
  // canción de Spotify: suena completa con el reproductor de Spotify y el video sale sin audio
  const [spTrack, setSpTrack] = useState<SpTrack | null>(null);
  const spotifyMode = !!spTrack;
  const [spPlaying, setSpPlaying] = useState(false);
  const [spError, setSpError] = useState("");
  const [spDevice, setSpDevice] = useState("");

  // letra
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [lyricsNote, setLyricsNote] = useState("");
  const [needsSync, setNeedsSync] = useState(false);
  const [editing, setEditing] = useState(false);
  const [lrcDraft, setLrcDraft] = useState("");
  const [tapIndex, setTapIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [syncMsg, setSyncMsg] = useState<{ p: number; text: string } | null>(null);

  // video
  const [offset, setOffset] = useState(0);
  const [clipStart, setClipStart] = useState(0);
  const [clipDuration, setClipDuration] = useState(30);
  const [template, setTemplate] = useState<TemplateId>("karaoke");
  const [palette, setPalette] = useState<Palette>(defaultPalette);
  const [coverPalette, setCoverPalette] = useState<Palette | null>(null);
  const [dedication, setDedication] = useState("");
  const [showTranslation, setShowTranslation] = useState(false);
  const [background, setBackground] = useState<{ url: string; isVideo: boolean } | null>(null);

  const [tab, setTab] = useState<Tab>("letra");
  const [ai, setAi] = useState({ transcribe: false, claude: false });
  useEffect(() => {
    fetch("/api/ai/status").then((r) => r.json()).then(setAi).catch(() => {});
  }, []);

  // exportación
  const [job, setJob] = useState<{ id: string; status: string; progress: number; url?: string; error?: string } | null>(null);

  const props: VideoProps = useMemo(
    () => ({
      template,
      audioUrl,
      coverUrl,
      backgroundUrl: background?.url,
      backgroundIsVideo: background?.isVideo,
      title: track?.title ?? "Tu canción",
      artist: track?.artist ?? "",
      lines,
      offset,
      clipStart,
      clipDuration,
      dedication,
      showTranslation,
      palette,
    }),
    [template, audioUrl, coverUrl, background, track, lines, offset, clipStart, clipDuration, dedication, showTranslation, palette],
  );

  const durationInFrames = Math.max(1, Math.round(clipDuration * FPS));

  /** segundo de la canción completa que está sonando ahora en el preview */
  const songNow = useCallback(() => {
    const f = playerRef.current?.getCurrentFrame() ?? 0;
    return clipStart + f / FPS + offset;
  }, [clipStart, offset]);

  // ---------- búsqueda ----------
  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError("");
    try {
      const r = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const j = await r.json();
      setResults(j.tracks ?? []);
      if (!j.tracks?.length) setSearchError("No encontré esa canción. Prueba con el nombre y el artista.");
    } catch {
      setSearchError("No hay conexión con el buscador. Revisa tu internet y vuelve a buscar.");
    } finally {
      setSearching(false);
    }
  }

  async function pick(t: Track) {
    await stopSpotify();
    setSpTrack(null);
    setTrack(t);
    setLoadingTrack(true);
    setMsg("");
    setJob(null);
    setLines([]);
    setLyricsNote("");
    setOffset(0);
    setClipStart(0);
    setTapIndex(null);
    try {
      const prep = await postJson<{ audioUrl: string; coverUrl: string }>("/api/prepare", t);
      setAudioUrl(prep.audioUrl);
      setCoverUrl(prep.coverUrl);
      const dur = await new Promise<number>((res) => {
        const a = new Audio(prep.audioUrl);
        a.onloadedmetadata = () => res(a.duration || 30);
        a.onerror = () => res(30);
      });
      setAudioDur(dur);
      setClipDuration(Math.min(30, Math.floor(dur)));
      if (prep.coverUrl) {
        const p = await paletteFromImage(prep.coverUrl);
        if (p) {
          setCoverPalette(p);
          setPalette(p);
        }
      }
      const synced = await loadLyrics(t);
      syncWithAudio(synced, prep.audioUrl);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoadingTrack(false);
    }
  }

  /** Canción elegida en Spotify: se usa la canción completa (tiempos reales de la letra, sin desfase) */
  async function pickSpotify(t: SpTrack) {
    await stopSpotify();
    const dur = Math.round(t.durationMs / 1000) || 180;
    const tr: Track = { id: t.id, source: "spotify", title: t.name, artist: t.artist, album: "", cover: t.cover, preview: "", duration: dur };
    setSpTrack(t);
    setTrack(tr);
    setAudioUrl("");
    setAudioDur(dur);
    setLoadingTrack(true);
    setMsg("");
    setSpError("");
    setJob(null);
    setLines([]);
    setLyricsNote("");
    setOffset(0);
    setTapIndex(null);
    setClipStart(0);
    setClipDuration(Math.min(30, dur));
    try {
      const prep = await postJson<{ coverUrl: string }>("/api/prepare", tr);
      setCoverUrl(prep.coverUrl);
      if (prep.coverUrl) {
        const p = await paletteFromImage(prep.coverUrl);
        if (p) {
          setCoverPalette(p);
          setPalette(p);
        }
      }
      const synced = await loadLyrics(tr);
      setNeedsSync(false);
      if (synced?.length) {
        // por defecto el video empieza en la primera línea cantada
        const start = Math.max(0, Math.floor(synced[0].start - 0.5));
        setClipStart(start);
        setClipDuration(Math.min(30, dur - start));
        // no pisamos el aviso de "otra versión" que loadLyrics acaba de poner
        setLyricsNote((prev) => (prev.startsWith("Ojo:") ? prev : "Letra con los tiempos de la canción completa. Toca una línea para que el video empiece ahí."));
      }
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoadingTrack(false);
    }
  }

  // ---------- reproducción con Spotify ----------
  // cuando es el código el que mueve el video (para seguir a Spotify) ignoramos esos eventos del reproductor
  const quietUntil = useRef(0);
  const quiet = (fn: () => void) => {
    quietUntil.current = Date.now() + 350;
    fn();
  };
  const spPlayingRef = useRef(false);
  // true mientras el usuario quiere que suene; si pausa, nada lo vuelve a reproducir solo
  const spWantRef = useRef(false);
  const spHoldUntil = useRef(0);
  useEffect(() => {
    spPlayingRef.current = spPlaying;
  }, [spPlaying]);

  async function startSpotifyAt(frame: number) {
    if (!spTrack) return;
    setSpError("");
    const from = frame >= durationInFrames - 2 ? 0 : frame / FPS;
    try {
      spHoldUntil.current = Date.now() + 5000;
      await playFrom(spTrack.uri, clipStart + from);
      spHoldUntil.current = Date.now() + 900;
      spWantRef.current = true;
      setSpDevice(playingOn());
      setSpPlaying(true);
    } catch (e: any) {
      quiet(() => playerRef.current?.pause());
      setSpPlaying(false);
      setSpError(e.message);
    }
  }

  async function playSpotifyClip() {
    quiet(() => playerRef.current?.play());
    await startSpotifyAt(playerRef.current?.getCurrentFrame() ?? 0);
  }

  async function stopSpotify() {
    spWantRef.current = false;
    setSpPlaying(false);
    quiet(() => playerRef.current?.pause());
    await spPause().catch(() => {});
  }

  // los controles normales del video (play, pausa, barra) también manejan la canción de Spotify
  useEffect(() => {
    const pl = playerRef.current;
    if (!spotifyMode || !pl) return;
    const isQuiet = () => Date.now() < quietUntil.current;
    const onPlay = () => {
      if (!isQuiet()) startSpotifyAt(pl.getCurrentFrame());
    };
    const onPause = () => {
      // siempre: si el usuario pausa, Spotify se pausa (las pausas que hace el código ya lo hacen también)
      spWantRef.current = false;
      setSpPlaying(false);
      spPause().catch(() => {});
    };
    const onVolume = (e: any) => {
      if (isQuiet()) return;
      spSetVolume(Number(e.detail?.volume ?? 1)).catch(() => {});
    };
    const onSeeked = (e: any) => {
      if (!isQuiet() && spPlayingRef.current) {
        spHoldUntil.current = Date.now() + 1500;
        seekSong(clipStart + e.detail.frame / FPS).catch(() => {});
      }
    };
    const onEnded = () => {
      setSpPlaying(false);
      spPause().catch(() => {});
    };
    pl.addEventListener("play", onPlay);
    pl.addEventListener("pause", onPause);
    pl.addEventListener("volumechange", onVolume);
    pl.addEventListener("seeked", onSeeked);
    pl.addEventListener("ended", onEnded);
    return () => {
      pl.removeEventListener("play", onPlay);
      pl.removeEventListener("pause", onPause);
      pl.removeEventListener("volumechange", onVolume);
      pl.removeEventListener("seeked", onSeeked);
      pl.removeEventListener("ended", onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotifyMode, loadingTrack, spTrack?.id, clipStart, durationInFrames]);

  // mientras suena Spotify, el video sigue su posición exacta
  useEffect(() => {
    if (!spPlaying) return;
    // justo después de dar play, Spotify tarda en arrancar y por un momento reporta "en pausa" o la posición
    // anterior. Antes eso detenía el video mientras la canción seguía: por eso la letra se quedaba pegada.
    let pausedTicks = 0;
    const id = setInterval(async () => {
      // tras dar play o mover la barra, Spotify tarda en informar la posición nueva: mientras tanto
      // el video avanza solo con su reloj y no lo corregimos con datos viejos
      if (Date.now() < spHoldUntil.current) return;
      const p = await spPosition().catch(() => null);
      const warmingUp = Date.now() < spHoldUntil.current + 1500;
      if (!p) return;
      const rel = p.t - clipStart;
      const inRange = rel >= -0.3 && rel < clipDuration - 0.05;
      if (!inRange) {
        if (warmingUp) return;
        if (rel >= clipDuration - 0.05) {
          await stopSpotify();
          quiet(() => playerRef.current?.seekTo(0));
        }
        return;
      }
      if (p.paused) {
        // solo pausamos el video si Spotify sigue en pausa un rato (no por un aviso momentáneo)
        if (!warmingUp && ++pausedTicks >= 4) {
          quiet(() => playerRef.current?.pause());
          setSpPlaying(false);
        }
        return;
      }
      pausedTicks = 0;
      const cur = (playerRef.current?.getCurrentFrame() ?? 0) / FPS;
      if (Math.abs(cur - rel) > 0.2) quiet(() => playerRef.current?.seekTo(Math.max(0, Math.round(rel * FPS))));
      if (spWantRef.current && !playerRef.current?.isPlaying()) quiet(() => playerRef.current?.play());
    }, 200);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spPlaying, clipStart, clipDuration]);

  async function loadLyrics(t: Track): Promise<LyricLine[] | null> {
    const q = new URLSearchParams({ title: t.title, artist: t.artist, duration: String(t.duration) });
    const r = await fetch(`/api/lyrics?${q}`);
    const j = await r.json();
    if (j.synced) {
      const parsed = parseLrc(j.synced, t.duration);
      setLines(parsed);
      const otra = j.match && t.duration > 0 && Math.abs(j.match.duration - t.duration) > 2;
      setLyricsNote(
        otra
          ? `Ojo: la letra encontrada es de otra versión de la canción (${Math.round(j.match.duration)} s, tu canción dura ${Math.round(t.duration)} s). Los tiempos pueden no cuadrar: usa Sincronizar con IA o Marcar tiempos.`
          : "Letra sincronizada de LRCLIB",
      );
      setNeedsSync(true);
      return parsed;
    } else if (j.plain) {
      setLines(plainToLines(j.plain, 0, 30));
      setLyricsNote("Letra sin tiempos: márcalos tocando cada línea");
      setNeedsSync(false);
    } else {
      setLyricsNote("No hay letra en LRCLIB para esta canción. Pulsa «Sacar letra del audio» para que la IA la transcriba del fragmento, y revisa las palabras antes de exportar.");
      setNeedsSync(false);
    }
    return null;
  }

  async function uploadAudio(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    setLoadingTrack(true);
    try {
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      const title = file.name.replace(/\.[^.]+$/, "");
      const t: Track = { id: j.url, source: "deezer", title, artist: "", album: "", cover: "", preview: j.url, duration: 0 };
      await stopSpotify();
      setSpTrack(null);
      setTrack(t);
      setAudioUrl(j.url);
      setCoverUrl("");
      setLines([]);
      setOffset(0);
      setClipStart(0);
      const dur = await new Promise<number>((res) => {
        const a = new Audio(j.url);
        a.onloadedmetadata = () => res(a.duration || 30);
      });
      setAudioDur(dur);
      setClipDuration(Math.min(30, Math.floor(dur)));
      setLyricsNote("Audio subido. Ahora añade la letra.");
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoadingTrack(false);
    }
  }

  // ---------- sincronía ----------
  function alignTo(line: LyricLine) {
    if (spotifyMode) {
      // con la canción completa, tocar una línea hace que el video empiece ahí
      const s = Math.max(0, Math.min(line.start - 0.3, audioDur - 3));
      stopSpotify();
      setClipStart(Math.round(s * 10) / 10);
      setClipDuration((d) => Math.min(d, Math.floor((audioDur - s) * 10) / 10));
      playerRef.current?.seekTo(0);
      return;
    }
    // el usuario tocó esta línea justo cuando empezó a sonar
    const f = playerRef.current?.getCurrentFrame() ?? 0;
    setOffset(line.start - (clipStart + f / FPS));
    setNeedsSync(false);
  }

  const markTap = useCallback(() => {
    if (tapIndex === null) return;
    const now = songNow();
    setLines((ls) => {
      const next = ls.map((l) => ({ ...l, words: undefined }));
      next[tapIndex] = { ...next[tapIndex], start: now };
      if (tapIndex > 0) next[tapIndex - 1].end = now;
      const end = clipStart + clipDuration + offset;
      next[tapIndex].end = Math.max(now + 1, Math.min(now + 6, end));
      return next;
    });
    setTapIndex((i) => (i !== null && i + 1 < lines.length ? i + 1 : null));
  }, [tapIndex, songNow, clipStart, clipDuration, offset, lines.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (tapIndex !== null && e.code === "Space" && !(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        markTap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tapIndex, markTap]);

  function startTap() {
    setTapIndex(0);
    playerRef.current?.seekTo(0);
    if (spotifyMode) playSpotifyClip();
    else playerRef.current?.play();
  }

  // ---------- IA ----------
  async function syncWithAudio(synced: LyricLine[] | null, url = audioUrl) {
    setBusy("transcribe");
    setMsg("");
    try {
      let j: { lines: LyricLine[]; words: { text: string; start: number; end: number }[] };
      if (ai.transcribe) {
        setSyncMsg({ p: 1, text: "Escuchando el audio…" });
        j = await postJson("/api/ai/transcribe", { audioUrl: url });
      } else {
        // la IA corre dentro del navegador: sin cuentas ni claves
        setSyncMsg({ p: 0, text: "Preparando la IA…" });
        const lang = guessLanguage((synced ?? []).map((l) => l.text).join(" "));
        const words = await transcribeInBrowser(url, lang, (p, text) => setSyncMsg({ p, text }));
        j = { words, lines: wordsToLines(words) };
      }
      if (!j.words.length) throw new Error("La IA no oyó voz en este fragmento. Sincroniza tocando las líneas.");
      const base = synced ?? null;
      const found = base ? findOffset(base, j.words) : null;
      if (base && found) {
        setOffset(found.offset);
        setLines(attachWordTimes(base, j.words, found.offset));
        setNeedsSync(false);
        setLyricsNote("Sincronizada automáticamente con el audio");
      } else {
        // sin letra (o no coincide): usamos lo que oyó la IA, ya en tiempo del audio
        setLines(j.lines);
        setOffset(0);
        setNeedsSync(false);
        setLyricsNote(base ? "La letra encontrada no coincidía con el audio; uso la que oyó la IA" : "Letra sacada del audio, con tiempos por palabra");
      }
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy("");
      setSyncMsg(null);
    }
  }

  async function aiTranslate() {
    setBusy("translate");
    setMsg("");
    try {
      const j = await postJson<{ translations: string[] }>("/api/ai/translate", { lines: lines.map((l) => l.text) });
      setLines((ls) => ls.map((l, i) => ({ ...l, translation: j.translations[i] })));
      setShowTranslation(true);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy("");
    }
  }

  // ---------- fondo ----------
  async function uploadBackground(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    setBusy("bg");
    try {
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setBackground({ url: j.url, isVideo: j.isVideo });
      setTemplate("custombg");
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy("");
    }
  }

  // ---------- exportar ----------
  async function exportVideo() {
    playerRef.current?.pause();
    setJob({ id: "", status: "bundling", progress: 0 });
    try {
      const { id } = await postJson<{ id: string }>("/api/render", props);
      setJob({ id, status: "bundling", progress: 0 });
    } catch (e: any) {
      setJob({ id: "", status: "error", progress: 0, error: e.message });
    }
  }

  useEffect(() => {
    if (!job?.id || job.status === "done" || job.status === "error") return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/render?id=${job.id}`);
      const j = await r.json();
      setJob((cur) => (cur && cur.id === job.id ? { ...cur, ...j } : cur));
    }, 1000);
    return () => clearInterval(t);
  }, [job?.id, job?.status]);

  // ventana de la canción que cubre el video
  const winStart = clipStart + offset;
  const winEnd = winStart + clipDuration;
  const fileName = `${(track?.title ?? "estado").replace(/[^\p{L}\p{N} ]/gu, "").trim().replace(/\s+/g, "-") || "estado"}.mp4`;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>♪</span>
          Letra en tu estado
        </div>
        <p className="tagline">Elige una canción, ajusta la letra y descarga el video para WhatsApp.</p>
      </header>

      <aside className="panel search">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={true} className="tab is-on">Buscar</button>
        </div>
        <form onSubmit={search} className="searchbox">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Canción o artista"
            aria-label="Buscar canción"
          />
          <button type="submit" disabled={searching}>{searching ? "Buscando…" : "Buscar"}</button>
        </form>
        <p className="fineprint">Fragmentos de 30 s de Deezer y Apple Music.</p>
        {searchError ? <p className="error">{searchError}</p> : null}
        <ul className="results">
          {results.map((t) => (
            <li key={`${t.source}-${t.id}`}>
              <button className={`result ${track?.id === t.id && track?.source === t.source ? "is-active" : ""}`} onClick={() => pick(t)}>
                <img src={t.cover} alt="" width={52} height={52} />
                <span className="result-text">
                  <span className="result-title">{t.title}</span>
                  <span className="result-artist">{t.artist}</span>
                </span>
                <span className={`source source-${t.source}`}>{t.source === "deezer" ? "Deezer" : t.source === "jamendo" ? "Jamendo" : "Apple"}</span>
              </button>
            </li>
          ))}
        </ul>
        <label className="upload-link">
          <input type="file" accept="audio/*" hidden onChange={(e) => e.target.files?.[0] && uploadAudio(e.target.files[0])} />
          ¿Tienes un audio? Súbelo aquí
        </label>
      </aside>

      <main className="stage">
        <div className="phone">
          {audioUrl || (spotifyMode && !loadingTrack) ? (
            <Player
              ref={playerRef}
              component={LyricVideo as any}
              inputProps={props}
              durationInFrames={durationInFrames}
              compositionWidth={WIDTH}
              compositionHeight={HEIGHT}
              fps={FPS}
              controls
              acknowledgeRemotionLicense
              style={{ width: "100%", height: "100%" }}
            />
          ) : (
            <div className="phone-empty">
              {loadingTrack ? (
                <p>Preparando la canción…</p>
              ) : (
                <>
                  <p className="phone-empty-big">Tu estado aparece aquí</p>
                  <p>Busca una canción a la izquierda para empezar.</p>
                </>
              )}
            </div>
          )}
        </div>
        {track && (audioUrl || spotifyMode) ? (
          <p className="now">
            {track.title} <span>{track.artist}</span>
          </p>
        ) : null}
        {spotifyMode && !loadingTrack ? (
          <div className="sp-controls">
            <span className="muted">
              Tramo {fmt(clipStart)} a {fmt(clipStart + clipDuration)}. Dale play al video y suena con Spotify.
            </span>
            {spPlaying && spDevice && spDevice !== "esta página" ? (
              <span className="muted">Sonando en tu app de Spotify: {spDevice}</span>
            ) : null}
            {spError ? <p className="error">{spError}</p> : null}
          </div>
        ) : null}
      </main>

      <section className="panel controls" aria-label="Ajustes del video">
        <nav className="tabs" role="tablist">
          {(
            [
              ["letra", "Letra"],
              ["estilo", "Estilo"],
              ["tramo", "Tramo"],
              ["exportar", "Exportar"],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "tab is-on" : "tab"} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>

        {msg ? <p className="error" role="alert">{msg}</p> : null}

        {!audioUrl && !spotifyMode ? (
          <p className="muted">Cuando elijas una canción, aquí ajustas la letra, el estilo y la exportación.</p>
        ) : tab === "letra" ? (
          <div className="stack">
            {lyricsNote ? <p className="muted">{lyricsNote}</p> : null}
            {syncMsg ? (
              <div className="sync-status" role="status">
                <span>{syncMsg.text}</span>
                <div className="progress thin"><div style={{ width: `${Math.max(4, syncMsg.p * 100)}%` }} /></div>
              </div>
            ) : null}

            {needsSync && lines.length && !syncMsg ? (
              <div className="callout">
                <strong>Sincroniza el fragmento.</strong> El fragmento de 30 s no empieza al inicio de la canción. Dale play y toca la línea que estás escuchando justo cuando empieza.{!ai.transcribe ? " Para que se sincronice solo, agrega GROQ_API_KEY en .env.local." : ""}
              </div>
            ) : null}

            {tapIndex !== null ? (
              <div className="callout tap">
                <strong>Marcando tiempos.</strong> Pulsa <kbd>Espacio</kbd> o el botón cuando empiece cada línea.
                <button className="primary" onClick={markTap}>
                  Marcar: “{lines[tapIndex]?.text.slice(0, 32)}”
                </button>
                <button className="ghost" onClick={() => setTapIndex(null)}>Terminar</button>
              </div>
            ) : null}

            {editing ? (
              <div className="stack">
                <textarea
                  value={lrcDraft}
                  onChange={(e) => setLrcDraft(e.target.value)}
                  rows={12}
                  aria-label="Editar letra"
                  placeholder={"Una línea por renglón.\nPuedes usar tiempos LRC: [00:12.50] texto"}
                />
                <div className="row">
                  <button
                    className="primary"
                    onClick={() => {
                      const parsed = /\[\d+:\d+/.test(lrcDraft) ? parseLrc(lrcDraft, winEnd) : plainToLines(lrcDraft, winStart, clipDuration);
                      setLines(parsed);
                      setEditing(false);
                    }}
                  >
                    Guardar letra
                  </button>
                  <button className="ghost" onClick={() => setEditing(false)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <>
                <ol className="lines">
                  {lines.map((l, i) => {
                    const inWin = l.end > winStart && l.start < winEnd;
                    return (
                      <li key={i} className={`${inWin ? "in" : "out"} ${tapIndex === i ? "tapping" : ""}`}>
                        <button onClick={() => alignTo(l)} title={spotifyMode ? "El video empieza en esta línea" : "Tócala cuando empiece a sonar"}>
                          <span className="time">{fmt(l.start)}</span>
                          <span className="txt">
                            {l.text}
                            {l.translation ? <em>{l.translation}</em> : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
                {lines.length ? (
                  <div className="row nudge">
                    <span className="muted">Ajuste fino</span>
                    <button className="ghost" onClick={() => setOffset((o) => o + 0.2)}>Letra antes</button>
                    <button className="ghost" onClick={() => setOffset((o) => o - 0.2)}>Letra después</button>
                  </div>
                ) : null}
              </>
            )}

            <div className="row wrap">
              <button className="ghost" onClick={() => { setLrcDraft(toLrc(lines)); setEditing(true); }}>
                {lines.length ? "Editar letra" : "Pegar letra"}
              </button>
              {lines.length ? <button className="ghost" onClick={startTap}>Marcar tiempos</button> : null}
            </div>

            <fieldset className="ai">
              <legend>Con IA</legend>
              <div className="row wrap">
                {!spotifyMode ? <button className="ghost" onClick={() => syncWithAudio(needsSync || lyricsNote.includes("LRCLIB") || lyricsNote.includes("Sincronizada") ? lines : null)} disabled={!!busy}>{busy === "transcribe" ? "Escuchando el audio…" : lines.length ? "Sincronizar con IA" : "Sacar letra del audio"}</button> : null}
                <button className="ghost" onClick={aiTranslate} disabled={!!busy || !lines.length || !ai.claude}>{busy === "translate" ? "Traduciendo…" : "Traducir al español"}</button>
              </div>
              {!ai.claude ? (
                <p className="fineprint">Traducir y transcribir con IA necesita una clave de IA en .env.local (Groq). Todo lo demás funciona sin ella.</p>
              ) : null}
            </fieldset>
          </div>
        ) : tab === "estilo" ? (
          <div className="stack">
            <div className="templates">
              {TEMPLATES.map((t) => (
                <button key={t.id} className={`tpl tpl-${t.id} ${template === t.id ? "is-on" : ""}`} onClick={() => setTemplate(t.id)} aria-pressed={template === t.id}>
                  <span className="tpl-swatch" style={{ background: `linear-gradient(160deg, ${palette.bg}, ${palette.bg2})`, color: palette.accent }}>Aa</span>
                  <span className="tpl-name">{t.name}</span>
                  <span className="tpl-hint">{t.hint}</span>
                </button>
              ))}
            </div>

            {template === "custombg" ? (
              <label className="dropzone">
                <input type="file" accept="image/*,video/*" hidden onChange={(e) => e.target.files?.[0] && uploadBackground(e.target.files[0])} />
                {busy === "bg" ? "Subiendo…" : background ? "Cambiar foto o video de fondo" : "Subir foto o video de fondo"}
              </label>
            ) : null}

            <div>
              <h3>Colores</h3>
              <div className="swatches">
                {[...(coverPalette ? [coverPalette] : []), ...PRESETS].map((p, i) => (
                  <button
                    key={i}
                    className={`swatch ${JSON.stringify(p) === JSON.stringify(palette) ? "is-on" : ""}`}
                    style={{ background: `linear-gradient(135deg, ${p.bg} 50%, ${p.accent} 50%)` }}
                    onClick={() => setPalette(p)}
                    aria-label={i === 0 && coverPalette ? "Colores de la portada" : `Paleta ${i + 1}`}
                    title={i === 0 && coverPalette ? "De la portada" : undefined}
                  />
                ))}
                <label className="swatch custom" title="Color de acento">
                  <input type="color" value={palette.accent} onChange={(e) => setPalette({ ...palette, accent: e.target.value })} />
                </label>
              </div>
            </div>

            <div>
              <h3>Dedicatoria</h3>
              <input value={dedication} onChange={(e) => setDedication(e.target.value)} placeholder="Para ti ❤️" maxLength={40} aria-label="Dedicatoria" />
              <div className="emojis">
                {EMOJIS.map((e) => (
                  <button key={e} onClick={() => setDedication((d) => (d + " " + e).trim())} aria-label={`Añadir ${e}`}>{e}</button>
                ))}
              </div>
            </div>

            <label className="check">
              <input type="checkbox" checked={showTranslation} onChange={(e) => setShowTranslation(e.target.checked)} disabled={!lines.some((l) => l.translation)} />
              Mostrar traducción debajo
            </label>
          </div>
        ) : tab === "tramo" ? (
          <div className="stack">
            <p className="muted">
              Elige qué parte va en el estado. WhatsApp acepta hasta 60 s por estado.
              {spotifyMode ? " También puedes tocar una línea en la pestaña Letra para empezar ahí." : ""}
            </p>
            <div className="range-vis" aria-hidden>
              <div className="range-sel" style={{ left: `${(clipStart / audioDur) * 100}%`, width: `${(clipDuration / audioDur) * 100}%` }} />
            </div>
            <label className="slider">
              <span>Empieza en <b>{fmt(clipStart)}</b></span>
              <input
                type="range"
                min={0}
                max={Math.max(0, audioDur - 3)}
                step={0.1}
                value={clipStart}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setClipStart(v);
                  setClipDuration((d) => Math.min(d, Math.floor((audioDur - v) * 10) / 10));
                }}
              />
            </label>
            <label className="slider">
              <span>Dura <b>{clipDuration.toFixed(1)} s</b></span>
              <input
                type="range"
                min={3}
                max={Math.min(60, Math.floor((audioDur - clipStart) * 10) / 10)}
                step={0.5}
                value={clipDuration}
                onChange={(e) => setClipDuration(Number(e.target.value))}
              />
            </label>
            <p className="fineprint">Audio disponible: {audioDur.toFixed(1)} s.</p>
          </div>
        ) : (
          <div className="stack">
            <p className="muted">
              Video vertical 1080×1920, {clipDuration.toFixed(0)} s, MP4 listo para estados de WhatsApp.
            </p>
            {spotifyMode ? (
              <div className="callout">
                <strong>El video sale sin audio.</strong> Spotify no deja grabar sus canciones, así que la música se la pones en WhatsApp con su opción de música en estados, empezando en <b>{fmt(clipStart)}</b>.
              </div>
            ) : null}
            <button className="primary big" onClick={exportVideo} disabled={!!job && job.status !== "done" && job.status !== "error"}>
              {job && job.status !== "done" && job.status !== "error" ? "Exportando…" : "Exportar MP4"}
            </button>
            {job && job.status !== "done" && job.status !== "error" ? (
              <div className="progress" role="progressbar" aria-valuenow={Math.round(job.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${Math.max(3, job.progress * 100)}%` }} />
                <span>{job.status === "bundling" ? "Preparando…" : `${Math.round(job.progress * 100)} %`}</span>
              </div>
            ) : null}
            {job?.status === "error" ? <pre className="error">{job.error ?? "El render falló."}</pre> : null}
            {job?.status === "done" && job.url ? (
              <div className="stack">
                <video src={job.url} controls playsInline className="result-video" />
                <a className="primary big" href={`${job.url}?download=${encodeURIComponent(fileName)}`}>
                  Descargar MP4
                </a>
                {spotifyMode ? (
                  <ol className="wa-steps">
                    <li>Pasa el video a tu celular.</li>
                    <li>En WhatsApp, ve a Estados, pulsa la cámara y elige el video.</li>
                    <li>Toca el ícono de música y busca “{track?.title} {track?.artist}”.</li>
                    <li>
                      Mueve el inicio de la canción a <b>{fmt(clipStart)}</b> y la duración a {Math.round(clipDuration)} s.
                    </li>
                    <li>Publica el estado.</li>
                  </ol>
                ) : (
                  <p className="fineprint">Pásalo a tu celular y súbelo como estado.</p>
                )}
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
