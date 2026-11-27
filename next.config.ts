import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "drizzle-orm",
    "@neondatabase/serverless",
    "tailwind-merge",
  ],
};

export default nextConfig;
