# Pendientes y estado (Letra en tu estado)

## Cambios de hoy
- **Sincronizar con IA en modo Spotify** (`syncSpotify` en app/page.tsx): usa el fragmento de 30 s de Deezer/Apple para ubicar las palabras en la letra. El resto de la canción usa los tiempos de la letra. "Marcar tiempos" sigue como opción manual.
- **Letras pegadas** (lib/spotify-player.ts, app/page.tsx): reloj propio cuando Spotify repite la posición, y ventana de espera tras play y tras mover la barra.
- **Fin de línea** (remotion/types.ts `parseLrc`): cada línea dura lo que tarda en cantarse, con tope de 4 a 10 s, para que no se quede en las instrumentales.
- **Versiones de letra** (app/api/lyrics/route.ts): una versión que dure más de 4 s de diferencia ya no se acepta. Si la letra encontrada es de otra versión (más de 2 s), la nota lo avisa (app/page.tsx `loadLyrics`). Esa nota ya no la pisa `pickSpotify`.

## Pruebas hechas (fuera del navegador)
- "Tití Me Preguntó" (Bad Bunny, Deezer): alineación correcta, desfase unos -0.17 s.
- "Hips Don't Lie" (Shakira, Deezer): alineación correcta, desfase 47.2 s, líneas a 0.2–0.4 s.
- Build de producción compila sin errores.

## Sin resolver
- **Sincronización con Spotify en vivo**: no se ha podido verificar. Sospechas: posición del reproductor web de Spotify con retraso o repetida, y el video corrige solo si se desvía más de 0.2 s cada 200 ms.
- **"Y Lloré y Lloré" (Orquesta Caribeños de Guadalupe, En Vivo)**: no está en LRCLIB. Es una grabación en vivo, así que tampoco serviría una letra de estudio. Opción: pegar la letra y usar "Marcar tiempos" mientras suena Spotify.
- **Gemini**: a veces responde "high demand" (503). Pendiente reintentar automáticamente.

## Próxima prueba
1. Cerrar y volver a abrir Iniciar.bat.
2. Buscar "Hips Don't Lie" (Shakira) en la pestaña Spotify y darle play.
3. Pulsar "Sincronizar con IA" y anotar: la nota de la letra, y el segundo en que la letra se separa de la canción.

## Notas
- Las claves de API van en `.env.local` (no se suben).
- Para probar la alineación sin la app, el arnés estaba en la carpeta temporal de la sesión; no está en el proyecto.
