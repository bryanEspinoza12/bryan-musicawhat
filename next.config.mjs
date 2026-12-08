/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@remotion/renderer", "@remotion/bundler", "@remotion/cli"],
  // Spotify exige 127.0.0.1 en vez de localhost para el login
  allowedDevOrigins: ["127.0.0.1"],
  webpack: (config) => {
    // Transformers.js corre en el navegador: no necesita sus partes de Node
    config.resolve.alias = { ...config.resolve.alias, sharp$: false, "onnxruntime-node$": false };
    return config;
  },
};
export default nextConfig;
