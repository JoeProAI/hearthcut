import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/favicon.ico", destination: "/brand/dollargif/favicon.ico" },
      { source: "/icon.svg", destination: "/brand/dollargif/icon.svg" },
    ];
  },
  // Bundle the Firebase token verifier so Vercel does not require ESM jose from CommonJS.
  transpilePackages: ["firebase-admin", "jwks-rsa", "jose"],
  outputFileTracingIncludes: { "/api/music": ["./worker/ace.py"], "/api/shot": ["./worker/shot.py"], "/api/jobs": ["./worker/comfy_ffmpeg_worker.py"], "/api/song": ["./worker/song_render.py", "./worker/song_assemble.py", "./worker/beat_analyze.py"], "/api/song/[id]": ["./worker/song_render.py", "./worker/song_assemble.py"] },
  serverExternalPackages: [
    "@daytona/sdk",
    "@daytona/api-client",
    "@daytona/toolbox-api-client",
    "@daytona/analytics-api-client",
  ],
};

export default nextConfig;

