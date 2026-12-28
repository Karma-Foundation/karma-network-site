import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The site has no pictures to resize.
  images: { unoptimized: true },
};

export default nextConfig;
