import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["drizzle-orm", "@neondatabase/serverless"],
};

export default nextConfig;
