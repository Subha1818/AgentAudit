import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentAudit - AI Agent Observability & Governance",
  description: "See what your AI agents do. Understand why. Stop them when they shouldn't.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
