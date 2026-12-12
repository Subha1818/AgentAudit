import type { Metadata } from "next";
import { Hanken_Grotesk, Instrument_Serif } from "next/font/google";
import "./globals.css";

const hankenGrotesk = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-hanken-grotesk",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "AgentAudit — See what your agents do",
    template: "%s | AgentAudit",
  },
  description:
    "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
  openGraph: {
    type: "website",
    title: "AgentAudit — See what your agents do",
    description:
      "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
    siteName: "AgentAudit",
  },
  twitter: {
    card: "summary_large_image",
    title: "AgentAudit — See what your agents do",
    description:
      "Observability, security and human approval for AI agents. Trace every tool call, catch dangerous ones, and stop them before they run.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${hankenGrotesk.variable} ${instrumentSerif.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
