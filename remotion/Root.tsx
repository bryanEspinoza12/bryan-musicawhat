import React from "react";
import { Composition } from "remotion";
import { LyricVideo } from "./LyricVideo";
import { FPS, HEIGHT, VideoProps, WIDTH, defaultPalette } from "./types";

const demo: VideoProps = {
  template: "karaoke",
  audioUrl: "",
  coverUrl: "",
  title: "Canción de ejemplo",
  artist: "Artista",
  lines: [
    { start: 0.5, end: 3.5, text: "Esta es una línea de ejemplo" },
    { start: 3.5, end: 7, text: "y aquí viene la siguiente" },
  ],
  offset: 0,
  clipStart: 0,
  clipDuration: 8,
  dedication: "",
  showTranslation: false,
  palette: defaultPalette,
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="LyricVideo"
    component={LyricVideo as React.FC<any>}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={FPS * 8}
    defaultProps={demo}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(1, Math.round((props as VideoProps).clipDuration * FPS)),
    })}
  />
);
