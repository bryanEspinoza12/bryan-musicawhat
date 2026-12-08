/// <reference lib="webworker" />
import { pipeline, env } from "@huggingface/transformers";

// el modelo se baja una vez de Hugging Face y queda guardado en la caché del navegador
env.allowLocalModels = false;

const MODEL = "onnx-community/whisper-base_timestamped";
let asrPromise: Promise<any> | null = null;

async function getAsr(onProgress: (p: number, msg: string) => void) {
  if (!asrPromise) {
    const gpu = typeof navigator !== "undefined" && "gpu" in navigator && !!(await (navigator as any).gpu?.requestAdapter?.().catch(() => null));
    const files = new Map<string, { loaded: number; total: number }>();
    asrPromise = pipeline("automatic-speech-recognition", MODEL, {
      device: gpu ? "webgpu" : "wasm",
      dtype: gpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
      progress_callback: (e: any) => {
        if (e.status === "progress" && e.total) {
          files.set(e.file, { loaded: e.loaded, total: e.total });
          let l = 0, t = 0;
          for (const f of files.values()) { l += f.loaded; t += f.total; }
          onProgress(l / t, `Bajando la IA (solo la primera vez): ${Math.round(t / 1e6)} MB`);
        }
      },
    } as any).catch((e) => {
      asrPromise = null;
      throw e;
    });
  }
  return asrPromise;
}

self.onmessage = async (ev: MessageEvent<{ id: number; audio: Float32Array; language?: string }>) => {
  const { id, audio, language } = ev.data;
  const post = (m: object) => (self as any).postMessage({ id, ...m });
  try {
    const asr = await getAsr((p, msg) => post({ type: "progress", progress: p, msg }));
    post({ type: "progress", progress: 1, msg: "Escuchando el audio…" });
    const out = await asr(audio, {
      return_timestamps: "word",
      chunk_length_s: 30,
      stride_length_s: 5,
      ...(language ? { language, task: "transcribe" } : {}),
    });
    const words = (out.chunks ?? [])
      .map((c: any) => ({ text: String(c.text).trim(), start: c.timestamp[0], end: c.timestamp[1] ?? c.timestamp[0] + 0.3 }))
      .filter((w: any) => w.text && Number.isFinite(w.start));
    post({ type: "done", words });
  } catch (e: any) {
    post({ type: "error", error: e?.message ?? String(e) });
  }
};
