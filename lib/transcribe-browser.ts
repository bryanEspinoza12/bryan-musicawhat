"use client";

import { LyricLine, Word } from "@/remotion/types";

let worker: Worker | null = null;
let seq = 0;

/** Pasa el audio a 16 kHz mono, que es lo que espera Whisper */
async function decode(url: string): Promise<Float32Array> {
  const buf = await (await fetch(url)).arrayBuffer();
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const audio = await ctx.decodeAudioData(buf);
    if (audio.numberOfChannels === 1) return audio.getChannelData(0);
    const a = audio.getChannelData(0), b = audio.getChannelData(1);
    const mono = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) mono[i] = (a[i] + b[i]) / 2;
    return mono;
  } finally {
    ctx.close();
  }
}

/** Adivina el idioma a partir de la letra para ayudar a Whisper */
export function guessLanguage(text: string): string | undefined {
  if (!text) return undefined;
  const t = ` ${text.toLowerCase()} `;
  const es = (t.match(/ (que|de|la|el|y|en|me|te|mi|tu|no|lo|por|con|para|una|como|más|yo) /g) ?? []).length + (t.match(/[ñáéíóú¿¡]/g) ?? []).length;
  const en = (t.match(/ (the|you|and|i|me|my|to|it|in|that|on|your|love|is|we|be|don't|i'm) /g) ?? []).length;
  const pt = (t.match(/ (você|não|meu|minha|eu|com|uma|pra|ção) /g) ?? []).length;
  const best = Math.max(es, en, pt);
  if (best < 3) return undefined;
  return best === es ? "spanish" : best === en ? "english" : "portuguese";
}

export async function transcribeInBrowser(
  url: string,
  language: string | undefined,
  onProgress: (p: number, msg: string) => void,
): Promise<Word[]> {
  const audio = await decode(url);
  worker ??= new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const w = worker!;
    const onMsg = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      if (e.data.type === "progress") onProgress(e.data.progress, e.data.msg);
      else {
        w.removeEventListener("message", onMsg);
        e.data.type === "done" ? resolve(e.data.words) : reject(new Error(e.data.error));
      }
    };
    w.addEventListener("message", onMsg);
    w.postMessage({ id, audio, language }, [audio.buffer]);
  });
}

/** Agrupa las palabras oídas en líneas (por pausas o cada ~7 palabras) */
export function wordsToLines(words: Word[]): LyricLine[] {
  const lines: LyricLine[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (!cur.length) return;
    lines.push({ start: cur[0].start, end: cur[cur.length - 1].end, text: cur.map((w) => w.text).join(" "), words: cur });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && (w.start - prev.end > 0.6 || cur.length >= 7)) flush();
    cur.push(w);
  }
  flush();
  return lines.map((l, i) => ({ ...l, end: lines[i + 1] ? Math.min(lines[i + 1].start, l.end + 1.5) : l.end + 1.5 }));
}
