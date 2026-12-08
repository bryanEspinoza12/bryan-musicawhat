"use client";

const CLIENT_ID = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID ?? "";
const SCOPES =
  "user-library-read playlist-read-private playlist-read-collaborative user-top-read streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state";
const KEY = "spotify-auth";
const VERIFIER = "spotify-verifier";

export const spotifyConfigured = () => CLIENT_ID.length > 0;
const redirectUri = () => `http://127.0.0.1:${location.port || "3000"}/callback`;

type Auth = { access: string; refresh: string; expires: number; scope?: string };

function b64url(buf: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function login() {
  // el login solo vale en 127.0.0.1 (lo pide Spotify); si estamos en localhost, saltamos allí
  if (location.hostname !== "127.0.0.1") {
    location.href = `http://127.0.0.1:${location.port || "3000"}/?spotify=login`;
    return;
  }
  const arr = crypto.getRandomValues(new Uint8Array(64));
  const verifier = b64url(arr.buffer);
  localStorage.setItem(VERIFIER, verifier);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    scope: SCOPES,
    redirect_uri: redirectUri(),
    code_challenge_method: "S256",
    code_challenge: challenge,
  });
  location.href = `https://accounts.spotify.com/authorize?${q}`;
}

async function tokenRequest(body: Record<string, string>): Promise<Auth> {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...body }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description ?? j.error ?? "Spotify rechazó el login");
  const prev = readAuth();
  const auth = {
    access: j.access_token,
    refresh: j.refresh_token ?? prev?.refresh ?? "",
    expires: Date.now() + (j.expires_in - 60) * 1000,
    scope: j.scope ?? prev?.scope ?? "",
  };
  localStorage.setItem(KEY, JSON.stringify(auth));
  return auth;
}

export async function finishLogin(code: string) {
  const verifier = localStorage.getItem(VERIFIER) ?? "";
  await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(), code_verifier: verifier });
  localStorage.removeItem(VERIFIER);
}

function readAuth(): Auth | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

export const isLoggedIn = () => !!readAuth();
/** true si el login actual permite reproducir canciones completas (hace falta volver a conectar si es un login antiguo) */
export const canStream = () => (readAuth()?.scope ?? "").includes("streaming");
export const logout = () => localStorage.removeItem(KEY);

export async function token(): Promise<string> {
  const a = readAuth();
  if (!a) throw new Error("Conecta tu cuenta de Spotify");
  if (Date.now() < a.expires) return a.access;
  return (await tokenRequest({ grant_type: "refresh_token", refresh_token: a.refresh })).access;
}

export async function sp<T = any>(path: string): Promise<T> {
  const r = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${await token()}` } });
  if (r.status === 401) {
    logout();
    throw new Error("La sesión de Spotify expiró. Vuelve a conectar.");
  }
  if (r.status === 403) throw new Error("Spotify no da acceso. Revisa que tu correo esté en User Management de la app.");
  if (!r.ok) throw new Error(`Spotify respondió ${r.status}`);
  return r.json();
}

export type SpTrack = { id: string; uri: string; name: string; artist: string; cover: string; isrc?: string; durationMs: number };

export const toSpTrack = (t: any): SpTrack | null =>
  t && t.type !== "episode" && t.name
    ? {
        id: t.id,
        uri: t.uri ?? `spotify:track:${t.id}`,
        name: t.name,
        artist: (t.artists ?? []).map((a: any) => a.name).join(", "),
        cover: t.album?.images?.[1]?.url ?? t.album?.images?.[0]?.url ?? "",
        isrc: t.external_ids?.isrc,
        durationMs: t.duration_ms ?? 0,
      }
    : null;

/** Canciones de una playlist; Spotify movió el endpoint de /tracks a /items, probamos ambos */
export async function playlistTracks(id: string): Promise<SpTrack[]> {
  let j: any;
  try {
    j = await sp(`/playlists/${id}/items?limit=100`);
  } catch {
    j = await sp(`/playlists/${id}/tracks?limit=100`);
  }
  return (j.items ?? []).map((it: any) => toSpTrack(it.track ?? it.item)).filter(Boolean);
}

/** Llamadas que cambian algo (reproducir, buscar posición...) */
export async function spSend(method: "PUT" | "POST", path: string, body?: unknown): Promise<void> {
  const r = await fetch(`https://api.spotify.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok && r.status !== 204) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j?.error?.message ?? `Spotify respondió ${r.status}`);
  }
}
