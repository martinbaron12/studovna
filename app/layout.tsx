import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";

import { ToastProvider } from "@/components/Toast";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });
const serif = Source_Serif_4({ subsets: ["latin", "latin-ext"], variable: "--font-serif-face" });

export const metadata: Metadata = {
  title: { default: "Studovna", template: "%s · Studovna" },
  description: "Příprava na auditorské zkoušky – sylabus, poznámky, kartičky, testy a AI nad vlastními knihami.",
  appleWebApp: { capable: true, title: "Studovna", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#121118" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="cs" className={`${inter.variable} ${serif.variable}`}>
      <body className="font-sans min-h-dvh">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
