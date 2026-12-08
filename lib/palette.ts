import { Palette } from "@/remotion/types";

const hex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

function hsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { s, l };
}

/** Saca fondo oscuro, segundo tono y acento de la portada */
export async function paletteFromImage(url: string): Promise<Palette | null> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  try {
    await img.decode();
  } catch {
    return null;
  }
  const c = document.createElement("canvas");
  c.width = c.height = 40;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, 40, 40);
  const data = ctx.getImageData(0, 0, 40, 40).data;

  const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const k = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const e = buckets.get(k) ?? { r: 0, g: 0, b: 0, n: 0 };
    e.r += r; e.g += g; e.b += b; e.n++;
    buckets.set(k, e);
  }
  const colors = [...buckets.values()].map((e) => {
    const r = e.r / e.n, g = e.g / e.n, b = e.b / e.n;
    return { r, g, b, n: e.n, ...hsl(r, g, b) };
  });
  colors.sort((a, b) => b.n - a.n);
  const dominant = colors[0];
  const accent =
    [...colors]
      .filter((c) => c.l > 0.35 && c.l < 0.8 && c.n > 4)
      .sort((a, b) => b.s * Math.sqrt(b.n) - a.s * Math.sqrt(a.n))[0] ?? colors[1] ?? dominant;

  // fondo: el color dominante llevado a oscuro para que el texto se lea
  const k = 0.22 / Math.max(dominant.l, 0.22);
  const bg = hex(dominant.r * k, dominant.g * k, dominant.b * k);
  const k2 = 0.45 / Math.max(dominant.l, 0.3);
  const bg2 = hex(dominant.r * k2, dominant.g * k2, dominant.b * k2);
  return {
    bg,
    bg2,
    accent: vivid(accent.r, accent.g, accent.b),
    text: "#F7F4FF",
  };
}

/** Lleva un color a saturación y luz altas para que resalte sobre el fondo oscuro */
function vivid(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  const d = max - min;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const l0 = (max + min) / 2;
  const s0 = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
  // colores casi grises: usamos el ámbar de la marca
  if (s0 < 0.12) return "#FFB547";
  const s = Math.max(s0, 0.75), l = 0.66;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return hex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}
