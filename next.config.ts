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
const catalogManifest = "./public/data/catalog-manifest.json";
const catalogArchive = "./public/data/food-catalog.db.gz";
const catalogFiles = [catalogManifest, catalogArchive];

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
  // Docker copies public/ separately; other builds retain the archive in the
  // manifest trace because the route checks that it exists before advertising it.
  ...(process.env.DOCKER_BUILD === "1" ? {
    outputFileTracingExcludes: { "/api/foods/manifest": [catalogArchive] },
  } : {}),
  outputFileTracingIncludes: {
    "/api/foods/manifest": process.env.DOCKER_BUILD === "1" ? [catalogManifest] : catalogFiles,
    "/api/foods/catalog": catalogFiles,
    "/api/foods/search": [...catalogFiles, "./public/wasm/fts-ranker.wasm"],
    "/api/foods/barcode/**": catalogFiles,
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
