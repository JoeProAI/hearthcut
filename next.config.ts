import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@daytona/sdk",
    "@daytona/api-client",
    "@daytona/toolbox-api-client",
    "@daytona/analytics-api-client",
  ],
};

export default nextConfig;
