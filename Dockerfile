# Imagen para publicar la app (Render, Railway o cualquier servidor con Docker)
FROM node:22-bookworm-slim

# librerías que necesita el navegador de Remotion para renderizar el video
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-liberation libnss3 libatk-bridge2.0-0 libgbm1 libasound2 \
    libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libpango-1.0-0 libcairo2 \
    libxss1 libgtk-3-0 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

ENV PORT=3000
EXPOSE 3000
CMD ["sh", "-c", "npx next start -p ${PORT} -H 0.0.0.0"]
