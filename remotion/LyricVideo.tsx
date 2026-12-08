import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { useAudioData, visualizeAudio } from "@remotion/media-utils";
import { loadFont as loadBricolage } from "@remotion/google-fonts/BricolageGrotesque";
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadFigtree } from "@remotion/google-fonts/Figtree";
import { LyricLine, VideoProps, activeLineIndex, wordsOf } from "./types";

const display = loadBricolage("normal", { weights: ["700", "800"], subsets: ["latin"] }).fontFamily;
const poster = loadAnton("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;
const body = loadFigtree("normal", { weights: ["500", "700"], subsets: ["latin"] }).fontFamily;

const useSongTime = (p: VideoProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return p.clipStart + frame / fps + p.offset;
};

/* ---------- piezas comunes ---------- */

const KaraokeWords: React.FC<{
  line: LyricLine;
  t: number;
  accent: string;
  base: string;
}> = ({ line, t, accent, base }) => (
  <>
    {wordsOf(line).map((w, i) => {
      const p = interpolate(t, [w.start, Math.max(w.end, w.start + 0.05)], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      return (
        <span
          key={i}
          style={{
            display: "inline-block",
            marginRight: "0.28em",
            color: p > 0 ? accent : base,
            opacity: 0.5 + 0.5 * p,
            transform: `translateY(${(1 - p) * 4}px)`,
          }}
        >
          {w.text}
        </span>
      );
    })}
  </>
);

const Dedication: React.FC<{ text: string; color: string; accent: string }> = ({
  text,
  color,
  accent,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!text.trim()) return null;
  const s = spring({ frame, fps, config: { damping: 14 } });
  return (
    <div
      style={{
        position: "absolute",
        top: 150,
        left: 90,
        right: 90,
        textAlign: "center",
        fontFamily: display,
        fontWeight: 700,
        fontSize: 58,
        lineHeight: 1.15,
        color,
        opacity: s,
        transform: `translateY(${(1 - s) * -30}px)`,
      }}
    >
      <span
        style={{
          padding: "14px 34px",
          borderRadius: 999,
          background: `${accent}26`,
          border: `3px solid ${accent}`,
        }}
      >
        {text}
      </span>
    </div>
  );
};

const TrackFooter: React.FC<{ p: VideoProps; align?: "left" | "center" }> = ({
  p,
  align = "left",
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = frame / durationInFrames;
  return (
    <div
      style={{
        position: "absolute",
        left: 90,
        right: 90,
        bottom: 150,
        display: "flex",
        flexDirection: "column",
        gap: 26,
        alignItems: align === "center" ? "center" : "stretch",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
        {p.coverUrl ? (
          <Img
            src={p.coverUrl}
            style={{ width: 110, height: 110, borderRadius: 18, objectFit: "cover" }}
          />
        ) : null}
        <div style={{ fontFamily: body, color: p.palette.text, minWidth: 0 }}>
          <div
            style={{
              fontWeight: 700,
              fontSize: 44,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: 700,
            }}
          >
            {p.title}
          </div>
          <div style={{ fontWeight: 500, fontSize: 36, opacity: 0.7 }}>{p.artist}</div>
        </div>
      </div>
      <div
        style={{
          height: 8,
          width: align === "center" ? 700 : "100%",
          borderRadius: 8,
          background: `${p.palette.text}33`,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${progress * 100}%`,
            height: "100%",
            background: p.palette.accent,
          }}
        />
      </div>
    </div>
  );
};

const Translation: React.FC<{ line?: LyricLine; p: VideoProps; size?: number; center?: boolean }> = ({
  line,
  p,
  size = 46,
  center,
}) =>
  p.showTranslation && line?.translation ? (
    <div
      style={{
        fontFamily: body,
        fontWeight: 500,
        fontStyle: "italic",
        fontSize: size,
        color: p.palette.text,
        opacity: 0.75,
        marginTop: 28,
        textAlign: center ? "center" : "left",
      }}
    >
      {line.translation}
    </div>
  ) : null;

/** Entrada de cada línea: sube y aparece en 0.3 s */
const lineEnter = (t: number, line?: LyricLine) =>
  line ? interpolate(t - line.start, [0, 0.3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;

/* ---------- plantillas ---------- */

const Karaoke: React.FC<{ p: VideoProps; bg?: React.ReactNode; lower?: boolean }> = ({
  p,
  bg,
  lower,
}) => {
  const t = useSongTime(p);
  const i = activeLineIndex(p.lines, t);
  // si estamos en una pausa, mostramos la próxima línea atenuada
  const nextIdx = i >= 0 ? i + 1 : p.lines.findIndex((l) => l.start > t);
  const cur = i >= 0 ? p.lines[i] : undefined;
  const prev = i > 0 ? p.lines[i - 1] : undefined;
  const next = nextIdx >= 0 ? p.lines[nextIdx] : undefined;
  const e = lineEnter(t, cur);
  const { text, accent } = p.palette;

  return (
    <AbsoluteFill style={{ background: p.palette.bg }}>
      {bg ?? (
        <>
          {p.coverUrl ? (
            <Img
              src={p.coverUrl}
              style={{
                position: "absolute",
                inset: -200,
                width: "calc(100% + 400px)",
                height: "calc(100% + 400px)",
                objectFit: "cover",
                filter: "blur(70px) saturate(1.4)",
              }}
            />
          ) : null}
          <AbsoluteFill
            style={{
              background: `linear-gradient(180deg, ${p.palette.bg}99 0%, ${p.palette.bg}cc 55%, ${p.palette.bg} 100%)`,
            }}
          />
        </>
      )}
      <Dedication text={p.dedication} color={text} accent={accent} />
      <div
        style={{
          position: "absolute",
          left: 90,
          right: 90,
          top: lower ? undefined : 0,
          textShadow: lower ? "0 4px 30px rgba(0,0,0,0.7)" : undefined,
          bottom: lower ? 420 : 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 44,
          fontFamily: display,
          fontWeight: 800,
          lineHeight: 1.08,
        }}
      >
        {!lower && prev ? (
          <div style={{ fontSize: 54, color: text, opacity: 0.3 * e }}>{prev.text}</div>
        ) : null}
        {cur ? (
          <div style={{ opacity: e, transform: `translateY(${(1 - e) * 40}px)` }}>
            <div style={{ fontSize: 92 }}>
              <KaraokeWords line={cur} t={t} accent={accent} base={text} />
            </div>
            <Translation line={cur} p={p} />
          </div>
        ) : null}
        {next ? (
          <div style={{ fontSize: 54, color: text, opacity: 0.35 }}>{next.text}</div>
        ) : null}
      </div>
      <TrackFooter p={p} />
    </AbsoluteFill>
  );
};

const BigText: React.FC<{ p: VideoProps }> = ({ p }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useSongTime(p);
  const i = activeLineIndex(p.lines, t);
  const cur = i >= 0 ? p.lines[i] : undefined;
  const words = cur ? wordsOf(cur) : [];
  const long = cur ? cur.text.length > 28 : false;
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(${160 + frame * 0.15}deg, ${p.palette.bg} 0%, ${p.palette.bg2} 100%)`,
      }}
    >
      <Dedication text={p.dedication} color={p.palette.text} accent={p.palette.accent} />
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          padding: "0 80px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontFamily: poster,
            fontSize: long ? 128 : 170,
            lineHeight: 1.02,
            textTransform: "uppercase",
            color: p.palette.text,
          }}
        >
          {words.map((w, k) => {
            const s = spring({
              frame: frame - Math.round((w.start - p.offset - p.clipStart) * fps),
              fps,
              config: { damping: 12, stiffness: 180 },
            });
            const isNow = t >= w.start && t < w.end;
            return (
              <span
                key={k}
                style={{
                  display: "inline-block",
                  margin: "0 0.12em",
                  opacity: s,
                  transform: `scale(${0.6 + 0.4 * s}) translateY(${(1 - s) * 60}px)`,
                  color: isNow ? p.palette.accent : p.palette.text,
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
        <Translation line={cur} p={p} size={50} center />
      </AbsoluteFill>
      <TrackFooter p={p} align="center" />
    </AbsoluteFill>
  );
};

const BARS = 40;

const CoverWaveFromAudio: React.FC<{ p: VideoProps }> = ({ p }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioData = useAudioData(p.audioUrl);
  const values = audioData
    ? visualizeAudio({
        fps,
        frame: frame + Math.round(p.clipStart * fps),
        audioData,
        numberOfSamples: 64,
      }).slice(0, BARS)
    : new Array(BARS).fill(0);
  return <CoverWaveBody p={p} values={values} />;
};

/** Sin audio (canción de Spotify): las barras se mueven con un ritmo suave y suben cuando se canta */
const CoverWaveSynthetic: React.FC<{ p: VideoProps }> = ({ p }) => {
  const frame = useCurrentFrame();
  const t = useSongTime(p);
  const singing = activeLineIndex(p.lines, t) >= 0 ? 1 : 0.45;
  const values = new Array(BARS).fill(0).map((_, k) => {
    const wave = Math.sin(frame * 0.21 + k * 0.55) * 0.5 + 0.5;
    const wave2 = Math.sin(frame * 0.13 - k * 0.31) * 0.5 + 0.5;
    const tilt = 1 - k / BARS / 1.6;
    return (0.06 + 0.22 * wave * wave2) * tilt * singing;
  });
  return <CoverWaveBody p={p} values={values} />;
};

const CoverWave: React.FC<{ p: VideoProps }> = ({ p }) =>
  p.audioUrl ? <CoverWaveFromAudio p={p} /> : <CoverWaveSynthetic p={p} />;

const CoverWaveBody: React.FC<{ p: VideoProps; values: number[] }> = ({ p, values }) => {
  const t = useSongTime(p);
  const energy = values.slice(0, 8).reduce((a, b) => a + b, 0) / 8;
  const i = activeLineIndex(p.lines, t);
  const cur = i >= 0 ? p.lines[i] : undefined;
  const e = lineEnter(t, cur);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 35%, ${p.palette.bg2} 0%, ${p.palette.bg} 70%)`,
        alignItems: "center",
      }}
    >
      <Dedication text={p.dedication} color={p.palette.text} accent={p.palette.accent} />
      <div style={{ position: "absolute", top: 290, display: "flex", flexDirection: "column", alignItems: "center" }}>
        {p.coverUrl ? (
          <Img
            src={p.coverUrl}
            style={{
              width: 600,
              height: 600,
              borderRadius: 48,
              objectFit: "cover",
              transform: `scale(${1 + Math.min(energy, 0.6) * 0.08})`,
              boxShadow: `0 40px 120px ${p.palette.accent}55`,
            }}
          />
        ) : null}
        <div
          style={{
            marginTop: 50,
            height: 140,
            width: 760,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          {values.map((v, k) => (
            <div
              key={k}
              style={{
                width: 10,
                borderRadius: 6,
                height: Math.max(10, Math.min(1, v * 3) * 140),
                background: p.palette.accent,
                opacity: 0.55 + 0.45 * Math.min(1, v * 3),
              }}
            />
          ))}
        </div>
        <div
          style={{
            marginTop: 40,
            width: 900,
            textAlign: "center",
            fontFamily: display,
            fontWeight: 800,
            fontSize: 72,
            lineHeight: 1.1,
            minHeight: 170,
            opacity: e,
            transform: `translateY(${(1 - e) * 30}px)`,
          }}
        >
          {cur ? <KaraokeWords line={cur} t={t} accent={p.palette.accent} base={p.palette.text} /> : null}
          <Translation line={cur} p={p} size={42} center />
        </div>
      </div>
      <TrackFooter p={p} align="center" />
    </AbsoluteFill>
  );
};

const CustomBg: React.FC<{ p: VideoProps }> = ({ p }) => {
  const bgStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
  };
  const bg = (
    <>
      {p.backgroundUrl ? (
        p.backgroundIsVideo ? (
          <OffthreadVideo src={p.backgroundUrl} muted style={bgStyle} />
        ) : (
          <Img src={p.backgroundUrl} style={bgStyle} />
        )
      ) : p.coverUrl ? (
        <Img src={p.coverUrl} style={bgStyle} />
      ) : null}
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.55) 60%, rgba(0,0,0,0.85) 100%)",
        }}
      />
    </>
  );
  return <Karaoke p={{ ...p, palette: { ...p.palette, text: "#FFFFFF" } }} bg={bg} lower />;
};

export const LyricVideo: React.FC<VideoProps> = (p) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      {p.template === "bigtext" ? (
        <BigText p={p} />
      ) : p.template === "coverwave" ? (
        <CoverWave p={p} />
      ) : p.template === "custombg" ? (
        <CustomBg p={p} />
      ) : (
        <Karaoke p={p} />
      )}
      {p.audioUrl ? <Audio src={p.audioUrl} trimBefore={Math.round(p.clipStart * fps)} /> : null}
    </AbsoluteFill>
  );
};
