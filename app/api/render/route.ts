import { NextRequest, NextResponse } from "next/server";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { CACHE_DIR, OUT_DIR } from "@/lib/cache";

type Job = {
  status: "bundling" | "rendering" | "done" | "error";
  progress: number;
  file?: string;
  error?: string;
  log: string;
};

const g = globalThis as unknown as { __jobs?: Map<string, Job> };
const jobs = (g.__jobs ??= new Map());

const abs = (u: string | undefined, origin: string) => (u && u.startsWith("/") ? origin + u : u);

/**
 * Windows no puede lanzar ejecutables con rutas de más de 260 caracteres.
 * Si el proyecto está en una carpeta muy profunda, copiamos el Chrome de Remotion a una ruta corta.
 */
async function browserArgs(): Promise<string[]> {
  if (process.platform !== "win32") return [];
  const base = path.join(process.cwd(), "node_modules", ".remotion", "chrome-headless-shell");
  let version: string | undefined;
  try {
    version = (await fs.readdir(base))[0];
  } catch {
    return [];
  }
  if (!version) return [];
  const rel = path.join("win64", "chrome-headless-shell-win64", "chrome-headless-shell.exe");
  const exe = path.join(base, version, rel);
  if (exe.length < 250) return [];
  const shortDir = path.join(os.tmpdir(), "lyricstatus-chrome", version);
  const shortExe = path.join(shortDir, rel);
  try {
    await fs.access(shortExe);
  } catch {
    await fs.cp(path.join(base, version), shortDir, { recursive: true });
  }
  return [`--browser-executable=${shortExe}`];
}

export async function POST(req: NextRequest) {
  const props = await req.json();
  const origin = req.nextUrl.origin;
  props.audioUrl = abs(props.audioUrl, origin);
  props.coverUrl = abs(props.coverUrl, origin);
  props.backgroundUrl = abs(props.backgroundUrl, origin);

  const id = crypto.randomBytes(6).toString("hex");
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.mkdir(OUT_DIR, { recursive: true });
  const propsFile = path.join(CACHE_DIR, `props-${id}.json`);
  await fs.writeFile(propsFile, JSON.stringify(props));
  const file = `render-${id}.mp4`;

  const job: Job = { status: "bundling", progress: 0, log: "" };
  jobs.set(id, job);

  const cli = path.join(process.cwd(), "node_modules", "@remotion", "cli", "remotion-cli.js");
  const child = spawn(
    process.execPath,
    [
      cli,
      "render",
      "remotion/index.ts",
      "LyricVideo",
      path.join(OUT_DIR, file),
      `--props=${propsFile}`,
      "--codec=h264",
      "--audio-codec=aac",
      "--pixel-format=yuv420p",
      "--crf=20",
      "--overwrite",
      ...(await browserArgs()),
    ],
    { cwd: process.cwd(), env: { ...process.env, FORCE_COLOR: "0" } },
  );

  const onData = (b: Buffer) => {
    const s = b.toString();
    job.log = (job.log + s).slice(-4000);
    const all = [...s.matchAll(/(\d+)\/(\d+)/g)];
    const last = all.at(-1);
    if (last && Number(last[2]) > 0) {
      job.status = "rendering";
      job.progress = Math.min(0.99, Number(last[1]) / Number(last[2]));
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("close", (code) => {
    fs.rm(propsFile, { force: true }).catch(() => {});
    if (code === 0) {
      job.status = "done";
      job.progress = 1;
      job.file = file;
    } else {
      job.status = "error";
      job.error = job.log.split("\n").filter(Boolean).slice(-6).join("\n");
    }
  });

  return NextResponse.json({ id });
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const job = jobs.get(id);
  if (!job) return NextResponse.json({ error: "No existe ese render" }, { status: 404 });
  return NextResponse.json({
    status: job.status,
    progress: job.progress,
    url: job.file ? `/api/file/${job.file}` : undefined,
    error: job.error,
  });
}
