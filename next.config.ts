import type { NextConfig } from "next";

// Base URL of the Mallakhamb Competition API (Express + MySQL), hosted separately.
const MALLAKHAMB_API_URL = (process.env.MALLAKHAMB_API_URL || "http://localhost:5000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [
        // Proxy the competition API through the website (no CORS / mixed-content issues)
        { source: "/mallakhamb-api/:path*", destination: `${MALLAKHAMB_API_URL}/api/:path*` },
      ],
    };
  },
};

export default nextConfig;
