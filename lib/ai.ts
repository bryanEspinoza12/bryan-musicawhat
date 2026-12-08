export const CLAUDE_MODEL = "claude-sonnet-5-5";
// alias de Google que apunta siempre al modelo Flash más reciente; se puede cambiar con GEMINI_MODEL
const GEMINI_MODELS = [process.env.GEMINI_MODEL, "gemini-flash-latest", "gemini-2.5-flash"].filter(Boolean) as string[];

// Groq retira modelos con el tiempo: en vez de fijar nombres, pedimos la lista vigente y elegimos
// un modelo de chat grande. Se puede fijar uno con GROQ_MODEL.
let groqModelsCache: { at: number; ids: string[] } | null = null;

async function groqChatModels(): Promise<string[]> {
  if (groqModelsCache && Date.now() - groqModelsCache.at < 3600_000) return groqModelsCache.ids;
  const r = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
  });
  const j = await r.json().catch(() => ({}));
  const all: string[] = (j.data ?? []).map((m: any) => String(m.id));
  // descartamos modelos que no son de chat (audio, moderación, imágenes, embeddings)
  const chat = all.filter((id) => !/whisper|guard|tts|embed|orpheus|vision|safeguard|compound/i.test(id));
  const pref = [/gpt-oss-120b/i, /llama-3\.3-70b/i, /llama-4.*(maverick|scout)|llama.*70b/i, /gpt-oss-20b/i, /llama/i];
  const ranked = [...new Set(pref.flatMap((re) => chat.filter((id) => re.test(id))))];
  const ids = [process.env.GROQ_MODEL, ...ranked].filter(Boolean) as string[];
  groqModelsCache = { at: Date.now(), ids };
  return ids;
}

export const hasTextAI = () => !!(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY);

/** Pide texto a la IA configurada: Groq si hay clave, si no Gemini, si no Claude */
export async function askClaude(system: string, user: string, maxTokens = 2000): Promise<string> {
  if (process.env.GROQ_API_KEY) return askGroq(system, user, maxTokens);
  if (process.env.GEMINI_API_KEY) return askGemini(system, user, maxTokens);
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("Falta una clave de IA en .env.local (GROQ_API_KEY, GEMINI_API_KEY o ANTHROPIC_API_KEY)");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message ?? `Error de Claude (${r.status})`);
  return (j.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
}

async function askGemini(system: string, user: string, maxTokens: number): Promise<string> {
  let lastError = "";
  for (const model of GEMINI_MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY!, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: Math.max(maxTokens, 2048), temperature: 0.9 },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) {
      lastError = `El modelo ${model} no está disponible`;
      continue; // probamos el siguiente modelo
    }
    if (r.status === 429) throw new Error("Gemini: se acabó el límite gratuito por ahora. Prueba en unos minutos.");
    if (!r.ok) throw new Error(`Gemini: ${j?.error?.message ?? `error ${r.status}`}`);
    const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
    if (!text) throw new Error("Gemini no devolvió texto. Prueba con otro tema.");
    return text;
  }
  throw new Error(`Gemini: ${lastError}`);
}

async function askGroq(system: string, user: string, maxTokens: number): Promise<string> {
  let lastError = "";
  const models = await groqChatModels();
  if (!models.length) throw new Error("Groq: no encontré ningún modelo de chat disponible en tu cuenta.");
  for (const model of models.slice(0, 4)) {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: Math.max(maxTokens, 2048),
        temperature: 0.9,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404 || r.status === 400) {
      lastError = `${model}: ${j?.error?.message ?? r.status}`;
      groqModelsCache = null;
      continue; // probamos el siguiente modelo
    }
    if (r.status === 429) throw new Error("Groq: se acabó el límite gratuito por ahora. Prueba en unos minutos.");
    if (!r.ok) throw new Error(`Groq: ${j?.error?.message ?? `error ${r.status}`}`);
    const text: string = j.choices?.[0]?.message?.content ?? "";
    if (!text) throw new Error("Groq no devolvió texto. Prueba con otro tema.");
    return text;
  }
  throw new Error(`Groq: ${lastError}`);
}
