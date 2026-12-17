import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (lokální Postgres ve WASM) nesmí projít bundlerem.
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
