# Letra en tu estado

Web para hacer videos verticales (1080×1920) con letra sincronizada para estados de WhatsApp.

## Arrancar

Doble clic en **Iniciar.bat**. La primera vez instala y prepara todo (unos minutos); luego abre la web en http://127.0.0.1:3000.
Deja la ventana negra abierta mientras la usas.

Para desarrollo: `npm run dev` y abre http://127.0.0.1:3000

## Cómo funciona

1. Busca una canción: el audio es el fragmento de 30 s de Deezer o Apple Music.
2. La letra sincronizada viene de LRCLIB. Como el fragmento no empieza al inicio de la canción,
   dale play y toca en la lista la línea que estás escuchando justo cuando empieza.
3. Elige plantilla, colores, dedicatoria y tramo.
4. Exportar MP4: se renderiza con Remotion en tu PC (la primera vez tarda más porque prepara el navegador).

## Funciones con IA (opcionales)

Copia `.env.example` a `.env.local` y llena las claves:

- `GROQ_API_KEY` (gratis): escribir letras nuevas y traducir, y también transcribir más rápido. Clave en https://console.groq.com/keys
- `GEMINI_API_KEY` (gratis, opcional): alternativa para escribir y traducir si no hay clave de Groq. Clave en https://aistudio.google.com/apikey
- `ANTHROPIC_API_KEY` (opcional, de pago): lo mismo con Claude, si no hay clave de Gemini.
- `JAMENDO_CLIENT_ID` (gratis, opcional): música Creative Commons con descarga en la pestaña Buscar. Clave en https://devportal.jamendo.com
- Sin clave de Groq para transcribir, la IA (Whisper) corre dentro del navegador; la primera vez baja ~200 MB y queda guardada.
- `SPOTIFY_CLIENT_ID`: login con Spotify (próxima versión).

Reinicia `npm run dev` después de cambiar `.env.local`.
