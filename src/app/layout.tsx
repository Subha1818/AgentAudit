import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "AgentAudit — Observability, Security & Human Approval for AI Agents",
    template: "%s | AgentAudit",
  },
  description:
    "See what your AI agents do. Understand why. Stop them when they shouldn't. Live traces, rule-based detection, and human approval gates for autonomous agents.",
  openGraph: {
    type: "website",
    title: "AgentAudit — Observability, Security & Human Approval for AI Agents",
    description:
      "See what your AI agents do. Understand why. Stop them when they shouldn't.",
    siteName: "AgentAudit",
  },
  twitter: {
    card: "summary_large_image",
    title: "AgentAudit — Observability, Security & Human Approval for AI Agents",
    description:
      "See what your AI agents do. Understand why. Stop them when they shouldn't.",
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
      className={`dark ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
