import type { NextConfig } from "next";
const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // Link scrapers, including KakaoTalk, need the metadata in the initial <head>.
  htmlLimitedBots: /.*/,
  serverExternalPackages: ["firebase-admin"],
  outputFileTracingIncludes: {
    "/api/site/start": ["./public/images/examples/*.webp", "./public/images/examples-expanded/*.webp", "./public/images/use-cases/*.webp"],
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
    ] }];
  }
};
export default config;
