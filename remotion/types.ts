export type TemplateId = "karaoke" | "bigtext" | "coverwave" | "custombg";

export type Word = { text: string; start: number; end: number };

export type LyricLine = {
  /** segundos en el tiempo de la canción completa */
  start: number;
  end: number;
  text: string;
  translation?: string;
  /** tiempos por palabra (si vienen de la transcripción); si no, se interpolan */
  words?: Word[];
};

export type Palette = {
  bg: string;
  bg2: string;
  accent: string;
  text: string;
};

export type VideoProps = {
  template: TemplateId;
  audioUrl: string;
  coverUrl: string;
  backgroundUrl?: string;
  backgroundIsVideo?: boolean;
  title: string;
  artist: string;
  lines: LyricLine[];
  /** segundos: tiempo de la canción completa que corresponde al segundo 0 del audio */
  offset: number;
  /** segundos dentro del audio donde empieza el video */
  clipStart: number;
  /** duración del video en segundos */
  clipDuration: number;
  dedication: string;
  showTranslation: boolean;
  palette: Palette;
};

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export const defaultPalette: Palette = {
  bg: "#15122B",
  bg2: "#3A2466",
  accent: "#FFB547",
  text: "#F4F0FF",
};

/** Parsea formato LRC ([mm:ss.xx] texto) a líneas con inicio y fin */
export function parseLrc(lrc: string, totalDuration = 0): LyricLine[] {
  const out: { start: number; text: string }[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const s of stamps) {
      out.push({ start: Number(s[1]) * 60 + Number(s[2]), text });
    }
  }
  out.sort((a, b) => a.start - b.start);
  return out
    .map((l, i) => {
      const next = out[i + 1] ? out[i + 1].start : Math.max(l.start + 4, totalDuration);
      // en partes instrumentales la línea no se queda colgada en pantalla hasta la siguiente
      const words = l.text.split(/\s+/).filter(Boolean).length;
      const maxLen = Math.min(10, Math.max(4, words * 0.65 + 2.5));
      return { start: l.start, end: Math.min(next, l.start + maxLen), text: l.text };
    })
    .filter((l) => l.text.length > 0);
}

export function toLrc(lines: LyricLine[]): string {
  return lines
    .map((l) => {
      const m = Math.floor(l.start / 60);
      const s = (l.start % 60).toFixed(2).padStart(5, "0");
      return `[${String(m).padStart(2, "0")}:${s}]${l.text}`;
    })
    .join("\n");
}

/** Líneas sin tiempos (texto plano) repartidas de forma uniforme */
export function plainToLines(text: string, from: number, duration: number): LyricLine[] {
  const rows = text.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  const step = duration / Math.max(rows.length, 1);
  return rows.map((t, i) => ({ start: from + i * step, end: from + (i + 1) * step, text: t }));
}

/** Palabras de una línea; si no hay tiempos reales se reparten según su longitud */
export function wordsOf(line: LyricLine): Word[] {
  if (line.words?.length) return line.words;
  const parts = line.text.split(/\s+/).filter(Boolean);
  const total = parts.reduce((a, p) => a + p.length + 1, 0);
  // la última palabra no se estira hasta el final si la línea dura mucho
  const span = Math.min(line.end - line.start, 0.45 * parts.length + 1.2);
  let t = line.start;
  return parts.map((p) => {
    const d = ((p.length + 1) / total) * span;
    const w = { text: p, start: t, end: t + d };
    t += d;
    return w;
  });
}

export function activeLineIndex(lines: LyricLine[], t: number): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (t >= lines[i].start) return t < lines[i].end + 0.25 ? i : -1;
  }
  return -1;
}
