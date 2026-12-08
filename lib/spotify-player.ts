"use client";

import { sp, spSend, token } from "./spotify";

/**
 * Reproductor de Spotify dentro de la web (Web Playback SDK, requiere Premium).
 * Solo reproduce: el audio queda protegido y no se graba ni se exporta.
 */

declare global {
  interface Window {
    Spotify?: any;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

let sdkPromise: Promise<void> | null = null;
let playerPromise: Promise<{ player: any; deviceId: string }> | null = null;

function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  sdkPromise ??= new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const s = document.createElement("script");
    s.src = "https://sdk.scdn.co/spotify-player.js";
    s.onerror = () => reject(new Error("No se pudo cargar el reproductor de Spotify. Revisa tu internet."));
    document.body.appendChild(s);
  });
  return sdkPromise;
}

const ERRORS: Record<string, string> = {
  initialization_error:
    "Este navegador no puede reproducir Spotify (le falta el módulo de contenido protegido). Abre la web en Chrome, Edge o Firefox.",
  authentication_error: "Vuelve a conectar Spotify para dar permiso de reproducción.",
  account_error: "Spotify solo deja reproducir canciones completas en la web con una cuenta Premium.",
  playback_error: "Spotify no pudo reproducir esta canción.",
};

export function getPlayer(): Promise<{ player: any; deviceId: string }> {
  playerPromise ??= (async () => {
    await loadSdk();
    const player = new window.Spotify.Player({
      name: "Letra en tu estado",
      getOAuthToken: (cb: (t: string) => void) => token().then(cb),
      volume: 0.8,
    });
    const deviceId = await new Promise<string>((resolve, reject) => {
      player.addListener("ready", ({ device_id }: { device_id: string }) => resolve(device_id));
      for (const e of Object.keys(ERRORS))
        player.addListener(e, ({ message }: { message: string }) => reject(new Error(`${ERRORS[e]} (${message})`)));
      player.connect().then((ok: boolean) => !ok && reject(new Error("No se pudo conectar el reproductor de Spotify.")));
      setTimeout(() => reject(new Error("El reproductor de Spotify no respondió. Recarga la página e inténtalo otra vez.")), 15000);
    });
    return { player, deviceId };
  })().catch((e) => {
    playerPromise = null;
    throw e;
  });
  return playerPromise;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Dónde está sonando la canción:
 * - "web": el reproductor dentro de esta página.
 * - "app": tu app de Spotify (PC o celular), controlada a distancia, si la web no puede reproducir.
 */
let target: { kind: "web" } | { kind: "app"; deviceId: string; name: string } = { kind: "web" };
let lastApp: { t: number; paused: boolean; at: number } | null = null;
export const playingOn = () => (target.kind === "app" ? target.name : "esta página");

const isRestriction = (e: any) => /restriction|no active device|not found|404/i.test(String(e?.message));

/** Explica en palabras simples por qué Spotify no deja reproducir */
async function diagnose(original: Error): Promise<Error> {
  try {
    const me = await sp("/me");
    if (me.product && me.product !== "premium")
      return new Error(`Spotify dice que tu cuenta es "${me.product}". Para reproducir canciones completas en otra app hace falta Premium.`);
  } catch {}
  return new Error(
    `Spotify no deja reproducir aquí (${original.message}). Abre la app de Spotify en tu PC o celular, dale play a cualquier canción, y vuelve a darle play al video: la web la controlará desde ahí.`,
  );
}

async function playOn(deviceId: string, uri: string, ms: number) {
  await spSend("PUT", `/me/player/play?device_id=${deviceId}`, { uris: [uri], position_ms: ms });
}

/** Reproduce la canción desde el segundo indicado */
export async function playFrom(uri: string, seconds: number) {
  const ms = Math.max(0, Math.round(seconds * 1000));

  // 1) reproductor dentro de la web
  let webError: any = null;
  try {
    const { player, deviceId } = await getPlayer();
    await player.activateElement?.(); // algunos navegadores solo activan el audio tras un clic
    try {
      await playOn(deviceId, uri, ms);
    } catch (e) {
      if (!isRestriction(e)) throw e;
      // a veces hay que pasarle primero la reproducción a la web
      await spSend("PUT", "/me/player", { device_ids: [deviceId], play: false });
      await sleep(600);
      await playOn(deviceId, uri, ms);
    }
    target = { kind: "web" };
    webAnchor = null;
    return;
  } catch (e) {
    webError = e;
  }

  // 2) si la web no puede, usamos tu app de Spotify abierta (PC o celular)
  try {
    const { devices = [] } = await sp("/me/player/devices");
    const dev =
      devices.find((d: any) => d.is_active && !d.is_restricted && d.name !== "Letra en tu estado") ??
      devices.find((d: any) => !d.is_restricted && d.name !== "Letra en tu estado");
    if (dev) {
      await playOn(dev.id, uri, ms);
      target = { kind: "app", deviceId: dev.id, name: dev.name };
      lastApp = null;
      return;
    }
  } catch {}
  throw await diagnose(webError);
}

/** Salta a un segundo de la canción que ya está sonando */
export async function seekSong(seconds: number) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  lastApp = null;
  webAnchor = null;
  if (target.kind === "app") return spSend("PUT", `/me/player/seek?position_ms=${ms}&device_id=${target.deviceId}`);
  if (!playerPromise) return;
  const { player } = await playerPromise;
  await player.seek(ms);
}

/** Volumen de la canción de Spotify (0 a 1) */
export async function setVolume(v: number) {
  const pct = Math.max(0, Math.min(100, Math.round(v * 100)));
  if (target.kind === "app") return spSend("PUT", `/me/player/volume?volume_percent=${pct}&device_id=${target.deviceId}`).catch(() => {});
  if (!playerPromise) return;
  const { player } = await playerPromise.catch(() => ({ player: null as any }));
  await player?.setVolume(pct / 100);
}

export async function pause() {
  lastApp = null;
  webAnchor = null;
  if (target.kind === "app") return spSend("PUT", `/me/player/pause?device_id=${target.deviceId}`).catch(() => {});
  if (!playerPromise) return;
  const { player } = await playerPromise.catch(() => ({ player: null as any }));
  await player?.pause();
}

/** Segundo actual de la canción, o null si no está sonando */
export async function position(): Promise<{ t: number; paused: boolean } | null> {
  if (target.kind === "app") {
    // a la app se le pregunta cada ~1,5 s (Spotify limita las consultas); entre medias se calcula el avance
    const now = Date.now();
    if (!lastApp || now - lastApp.at > 1500) {
      // La posición de Spotify corresponde al momento en que él la calculó, que está entre el inicio y el fin
      // de nuestra petición. Usamos el punto medio: antes usábamos la hora de llegada y la letra iba atrasada.
      const t0 = Date.now();
      const st = await sp("/me/player").catch(() => null);
      const t1 = Date.now();
      if (!st || !st.item) return null;
      lastApp = { t: st.progress_ms / 1000, paused: !st.is_playing, at: (t0 + t1) / 2 };
    }
    // la hora actual se mide aquí, después de una posible consulta a Spotify
    const cur = Date.now();
    return { t: lastApp.paused ? lastApp.t : lastApp.t + (cur - lastApp.at) / 1000, paused: lastApp.paused };
  }
  if (!playerPromise) return null;
  const { player } = await playerPromise;
  const st = await player.getCurrentState();
  if (!st) return null;
  // El reproductor web no siempre actualiza "position" mientras suena: repite el último valor hasta
  // que algo cambia. Si le creyéramos, la letra se quedaría congelada. Calculamos el avance con nuestro reloj.
  const pos = st.position / 1000;
  const now = performance.now();
  if (!webAnchor || webAnchor.paused !== st.paused || Math.abs(pos - webAnchor.pos) > 0.001) {
    webAnchor = { pos, at: now, paused: st.paused };
  }
  const t = webAnchor.paused ? webAnchor.pos : webAnchor.pos + (now - webAnchor.at) / 1000;
  return { t, paused: st.paused };
}

let webAnchor: { pos: number; at: number; paused: boolean } | null = null;

