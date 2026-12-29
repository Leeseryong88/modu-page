import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // Link scrapers, including KakaoTalk, need the metadata in the initial <head>.
  htmlLimitedBots: /.*/,
  serverExternalPackages: ["firebase-admin"],
  outputFileTracingIncludes: {
    "/api/site/start": [
      "./public/images/examples/*.webp",
      "./public/images/industries/*.webp",
      "./public/images/examples-expanded/*.webp",
      "./public/images/showcase/*.webp",
      "./public/images/*.webp",
      "./public/images/use-cases/*.webp",
    ],
  },
  async headers() {
    return [
      {
        source: "/modu-visitor/:asset",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};
export default async function nextConfig(phase: string): Promise<NextConfig> {
  if (phase !== PHASE_PRODUCTION_BUILD) return config;
  const { buildVisitor } = await import("./scripts/build-visitor.mjs");
  const assets = await buildVisitor();
  return { ...config, env: { NEXT_PUBLIC_VISITOR_ASSETS: JSON.stringify(assets) } };
}
