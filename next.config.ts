import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

function catalogWorkerHash() {
  try {
    return createHash("sha256").update(readFileSync(join(process.cwd(), "public/wasm/catalog-worker.js"))).digest("hex").slice(0, 12);
  } catch {
    return "";
  }
}

const workerHash = catalogWorkerHash();

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
  env: { NEXT_PUBLIC_CATALOG_WORKER_HASH: workerHash },
  async redirects() {
    return [
      { source: "/workouts", destination: "/workouts/training", permanent: false },
      { source: "/pantry", destination: "/recipes?tab=pantry", permanent: false },
    ];
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "motion"],
  },
  outputFileTracingIncludes: {
    "/api/foods/**": [
      "./public/data/food-catalog.db.gz",
      "./public/data/catalog-manifest.json",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
