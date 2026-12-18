import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { "/api/shot": ["./worker/shot.py"], "/api/jobs": ["./worker/comfy_ffmpeg_worker.py"] },
  serverExternalPackages: [
    "@daytona/sdk",
    "@daytona/api-client",
    "@daytona/toolbox-api-client",
    "@daytona/analytics-api-client",
  ],
};

export default nextConfig;
