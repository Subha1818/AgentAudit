import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: [
    "drizzle-orm",
    "@neondatabase/serverless",
    "tailwind-merge",
  ],
};

export default nextConfig;
