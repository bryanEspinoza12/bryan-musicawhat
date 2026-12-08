import { LyricLine, Word, wordsOf } from "@/remotion/types";

export const normWord = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ]/g, "");

type T = { n: string; t: number; end: number };
type L = { n: string; t: number; line: number; pos: number };

/**
 * Encuentra el desfase entre el audio (fragmento) y la letra LRC (tiempos de la canción completa)
 * comparando las palabras que la IA oyó con las de la letra.
 * Devuelve offset tal que: tiempoCanción = tiempoAudio + offset.
 */
export function findOffset(lines: LyricLine[], heard: Word[]): { offset: number; votes: number } | null {
  const T: T[] = heard.map((w) => ({ n: normWord(w.text), t: w.start, end: w.end })).filter((w) => w.n);
  const Ls: L[] = [];
  lines.forEach((line, li) =>
    wordsOf({ ...line, words: undefined }).forEach((w, pos) => {
      const n = normWord(w.text);
      if (n) Ls.push({ n, t: w.start, line: li, pos });
    }),
  );
  if (T.length < 3 || Ls.length < 3) return null;

  // índice de pares de palabras seguidas de la letra
  const pairs = new Map<string, L[]>();
  for (let i = 0; i < Ls.length - 1; i++) {
    const k = `${Ls[i].n} ${Ls[i + 1].n}`;
    (pairs.get(k) ?? pairs.set(k, []).get(k)!).push(Ls[i]);
  }
  const singles = new Map<string, L[]>();
  for (const l of Ls) if (l.n.length >= 4) (singles.get(l.n) ?? singles.set(l.n, []).get(l.n)!).push(l);

  const cands: { off: number; w: number; precise: boolean }[] = [];
  for (let i = 0; i < T.length; i++) {
    const pair = i < T.length - 1 ? pairs.get(`${T[i].n} ${T[i + 1].n}`) : undefined;
    for (const l of pair ?? []) {
      const precise = l.pos === 0;
      cands.push({ off: (precise ? lines[l.line].start : l.t) - T[i].t, w: 1, precise });
    }
    for (const l of singles.get(T[i].n) ?? []) cands.push({ off: l.t - T[i].t, w: 0.25, precise: false });
  }
  if (!cands.length) return null;

  // histograma de desfases con cajas de 0.5 s; gana la zona con más votos
  const bin = 0.5;
  const votes = new Map<number, number>();
  for (const c of cands) {
    const b = Math.round(c.off / bin);
    for (const d of [-1, 0, 1]) votes.set(b + d, (votes.get(b + d) ?? 0) + c.w * (d === 0 ? 1 : 0.5));
  }
  let best = 0, bestV = -1;
  for (const [b, v] of votes) if (v > bestV) [best, bestV] = [b, v];
  const center = best * bin;

  // afinamos con las coincidencias al inicio de línea (tiempos exactos del LRC)
  const near = cands.filter((c) => Math.abs(c.off - center) <= 1.5);
  const precise = near.filter((c) => c.precise).map((c) => c.off).sort((a, b) => a - b);
  const pool = precise.length >= 2 ? precise : near.map((c) => c.off).sort((a, b) => a - b);
  const offset = pool[Math.floor(pool.length / 2)];
  const strong = near.filter((c) => c.w === 1).length;
  return strong >= 2 ? { offset, votes: strong } : null;
}

/**
 * Con el desfase ya conocido, copia a cada palabra de la letra el momento exacto en que se oyó.
 * Las palabras que la IA no oyó se reparten entre sus vecinas.
 */
export function attachWordTimes(lines: LyricLine[], heard: Word[], offset: number): LyricLine[] {
  const H = heard.map((w) => ({ n: normWord(w.text), s: w.start + offset, e: w.end + offset }));
  return lines.map((line) => {
    const inLine = H.filter((h) => h.s >= line.start - 0.4 && h.s < line.end + 0.2);
    if (!inLine.length) return line;
    const parts = line.text.split(/\s+/).filter(Boolean);
    let j = 0;
    const timed: (Word | null)[] = parts.map((p) => {
      const n = normWord(p);
      for (let k = j; k < Math.min(inLine.length, j + 4); k++) {
        if (inLine[k].n && (inLine[k].n === n || (n.length > 3 && inLine[k].n.startsWith(n.slice(0, 4))))) {
          j = k + 1;
          return { text: p, start: Math.max(inLine[k].s, line.start), end: inLine[k].e };
        }
      }
      return null;
    });
    const hits = timed.filter(Boolean).length;
    if (hits < Math.max(2, parts.length * 0.4)) return line;
    // rellenar huecos interpolando entre la palabra anterior y la siguiente con tiempo
    const out: Word[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (timed[i]) {
        out.push(timed[i]!);
        continue;
      }
      const prev = out[i - 1];
      let k = i + 1;
      while (k < parts.length && !timed[k]) k++;
      const from = prev ? prev.end : line.start;
      const to = k < parts.length ? timed[k]!.start : Math.min(line.end, from + 0.4 * (k - i));
      const step = Math.max(0.05, (to - from) / (k - i));
      for (let m = i; m < k; m++) out.push({ text: parts[m], start: from + (m - i) * step, end: from + (m - i + 1) * step });
      i = k - 1;
    }
    return { ...line, words: out };
  });
}
