import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SentinelPay // Code601 — Fraud Investigation War Room",
  description:
    "Real-Time Mobile Money Fraud Investigation Agent powered by LightGBM, TreeSHAP, DuckDB, and NetworkX.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} dark h-full antialiased`}
    >
      <body className="h-full overflow-hidden bg-[#0B0F17] text-slate-100 font-sans">
        {children}
      </body>
    </html>
  );
}
