import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "pdf-lib"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
