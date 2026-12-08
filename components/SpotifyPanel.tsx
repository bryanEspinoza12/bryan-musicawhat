"use client";

import React, { useEffect, useState } from "react";
import { SpTrack, canStream, isLoggedIn, login, logout, playlistTracks, sp, spotifyConfigured, toSpTrack } from "@/lib/spotify";


type View =
  | { kind: "home" }
  | { kind: "tracks"; title: string; load: () => Promise<SpTrack[]>; search?: boolean };

/** Busca en todo el catálogo de Spotify (no solo en tu biblioteca) */
async function searchCatalog(text: string): Promise<SpTrack[]> {
  const url = (offset: number) => `/search?type=track&limit=10&offset=${offset}&q=${encodeURIComponent(text)}`;
  const pages = await Promise.allSettled([sp(url(0)), sp(url(10))]);
  if (pages[0].status === "rejected") throw pages[0].reason;
  const seen = new Set<string>();
  return pages
    .flatMap((p) => (p.status === "fulfilled" ? p.value.tracks?.items ?? [] : []))
    .map(toSpTrack)
    .filter((t): t is SpTrack => !!t && !seen.has(t.id) && !!seen.add(t.id));
}

export function SpotifyPanel({ onPick, activeKey }: { onPick: (t: SpTrack) => Promise<void> | void; activeKey?: string }) {
  const [ready, setReady] = useState(false);
  const [logged, setLogged] = useState(false);
  const [user, setUser] = useState("");
  const [playlists, setPlaylists] = useState<{ id: string; name: string; cover: string; count?: number }[]>([]);
  const [view, setView] = useState<View>({ kind: "home" });
  const [tracks, setTracks] = useState<SpTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resolving, setResolving] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    setLogged(isLoggedIn());
    setReady(true);
    const p = new URLSearchParams(location.search);
    if (p.get("spotify") === "login") login();
    if (p.get("spotify")) history.replaceState(null, "", "/");
  }, []);

  useEffect(() => {
    if (!logged) return;
    sp("/me")
      .then((me) => setUser(me.display_name ?? ""))
      .catch((e) => {
        setError(e.message);
        setLogged(isLoggedIn());
      });
    sp("/me/playlists?limit=50")
      .then((j) =>
        setPlaylists(
          (j.items ?? []).filter(Boolean).map((p: any) => ({
            id: p.id,
            name: p.name,
            cover: p.images?.at(-1)?.url ?? p.images?.[0]?.url ?? "",
            count: p.tracks?.total ?? p.items?.total,
          })),
        ),
      )
      .catch((e) => setError(e.message));
  }, [logged]);

  // busca solo mientras escribes (espera a que dejes de teclear)
  useEffect(() => {
    if (!logged) return;
    const text = q.trim();
    if (!text) {
      setView((v) => (v.kind === "tracks" && v.search ? { kind: "home" } : v));
      return;
    }
    if (text.length < 2) return;
    const t = setTimeout(() => setView({ kind: "tracks", search: true, title: `Resultados para “${text}”`, load: () => searchCatalog(text) }), 450);
    return () => clearTimeout(t);
  }, [q, logged]);

  useEffect(() => {
    if (view.kind !== "tracks") return;
    setLoading(true);
    setError("");
    setTracks([]);
    view
      .load()
      .then(setTracks)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [view]);

  async function choose(t: SpTrack) {
    setResolving(t.id);
    setError("");
    try {
      await onPick(t);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setResolving("");
    }
  }

  if (!ready) return null;
  if (!spotifyConfigured()) return <p className="fineprint">Falta el Client ID de Spotify en .env.local.</p>;

  if (!logged)
    return (
      <div className="stack sp-connect">
        <p className="muted">Conecta tu cuenta para elegir canciones de tus playlists y favoritas.</p>
        <button className="spotify-btn" onClick={login}>Conectar con Spotify</button>
        {error ? <p className="error">{error}</p> : null}
      </div>
    );

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    if (text) setView({ kind: "tracks", search: true, title: `Resultados para “${text}”`, load: () => searchCatalog(text) });
  };

  const liked = () => sp("/me/tracks?limit=50").then((j) => (j.items ?? []).map((i: any) => toSpTrack(i.track)).filter(Boolean));
  const top = () => sp("/me/top/tracks?limit=50&time_range=short_term").then((j) => (j.items ?? []).map(toSpTrack).filter(Boolean));

  return (
    <div className="sp">
      <div className="sp-head">
        {view.kind === "home" ? (
          <span className="muted">{user ? `Hola, ${user}` : "Tu Spotify"}</span>
        ) : (
          <button className="ghost small" onClick={() => { setQ(""); setView({ kind: "home" }); }}>Volver a tu biblioteca</button>
        )}
        <button
          className="link"
          onClick={() => {
            logout();
            setLogged(false);
            setUser("");
          }}
        >
          Desconectar
        </button>
      </div>
      {!canStream() ? (
        <div className="callout">
          Para escuchar la canción completa y elegir cualquier tramo, vuelve a conectar Spotify (ahora pide permiso de reproducción).
          <button className="spotify-btn" onClick={() => { logout(); login(); }}>Volver a conectar</button>
        </div>
      ) : null}
      <form className="searchbox" onSubmit={submitSearch}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca cualquier canción o artista en Spotify" autoFocus aria-label="Buscar en Spotify" />
        <button type="submit">Buscar</button>
      </form>
      {error ? <p className="error">{error}</p> : null}

      {view.kind === "home" ? (
        <>
        <p className="fineprint">Escribe arriba para buscar en todo el catálogo de Spotify, o elige de tu biblioteca:</p>
        <ul className="results">
          <li>
            <button className="result" onClick={() => setView({ kind: "tracks", title: "Canciones que te gustan", load: liked })}>
              <span className="sp-icon liked" aria-hidden>♥</span>
              <span className="result-text"><span className="result-title">Canciones que te gustan</span></span>
            </button>
          </li>
          <li>
            <button className="result" onClick={() => setView({ kind: "tracks", title: "Lo que más escuchas", load: top })}>
              <span className="sp-icon top" aria-hidden>↑</span>
              <span className="result-text"><span className="result-title">Lo que más escuchas</span><span className="result-artist">Últimas semanas</span></span>
            </button>
          </li>
          {playlists.map((p) => (
            <li key={p.id}>
              <button className="result" onClick={() => setView({ kind: "tracks", title: p.name, load: () => playlistTracks(p.id) })}>
                {p.cover ? <img src={p.cover} alt="" width={52} height={52} /> : <span className="sp-icon" aria-hidden>♪</span>}
                <span className="result-text">
                  <span className="result-title">{p.name}</span>
                  {p.count != null ? <span className="result-artist">{p.count} canciones</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
        </>
      ) : (
        <>
          <h3 className="sp-title">{view.title}</h3>
          {loading ? <p className="muted">Cargando…</p> : null}
          {!loading && !tracks.length && !error ? <p className="muted">{view.search ? "No encontré resultados. Prueba con otro nombre." : "Esta lista no tiene canciones disponibles."}</p> : null}
          <ul className="results">
            {tracks.map((t, i) => (
              <li key={`${t.id}-${i}`}>
                <button className={`result ${activeKey === `${t.name}|${t.artist}` ? "is-active" : ""}`} onClick={() => choose(t)} disabled={!!resolving}>
                  <img src={t.cover} alt="" width={52} height={52} />
                  <span className="result-text">
                    <span className="result-title">{t.name}</span>
                    <span className="result-artist">{resolving === t.id ? "Cargando la canción…" : t.artist}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
