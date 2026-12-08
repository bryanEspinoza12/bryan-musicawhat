"use client";

import { useEffect, useState } from "react";
import { finishLogin } from "@/lib/spotify";

export default function Callback() {
  const [error, setError] = useState("");
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const code = p.get("code");
    if (p.get("error")) {
      setError(p.get("error") === "access_denied" ? "Cancelaste el permiso en Spotify." : `Spotify devolvió: ${p.get("error")}`);
      return;
    }
    if (!code) return setError("Falta el código de Spotify.");
    finishLogin(code)
      .then(() => location.replace("/?spotify=ok"))
      .catch((e) => setError(e.message));
  }, []);
  return (
    <main style={{ display: "grid", placeItems: "center", minHeight: "100vh", padding: 24, textAlign: "center" }}>
      {error ? (
        <div>
          <p className="error">{error}</p>
          <a href="/" style={{ color: "var(--teal)" }}>Volver a la web</a>
        </div>
      ) : (
        <p>Conectando con Spotify…</p>
      )}
    </main>
  );
}
