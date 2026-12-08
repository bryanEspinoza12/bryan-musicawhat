import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Letra en tu estado",
  description: "Videos con letra sincronizada para estados de WhatsApp",
};

// Las fuentes se cargan en el navegador (no al preparar la web), así un corte de internet no rompe Iniciar.bat
const FONTS =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=Figtree:wght@400;500;700&display=swap";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>{children}</body>
    </html>
  );
}
