import type { NextConfig } from "next";

// Where /mallakhamb-api/* goes:
// - MALLAKHAMB_API_URL not set (Vercel): the API built into this website
//   (pages/api/mallakhamb/[...path].ts), using Supabase through DATABASE_URL.
// - MALLAKHAMB_API_URL set (e.g. http://127.0.0.1:5000 locally): a separately
//   running mallakhamb/server.
const MALLAKHAMB_API_URL = (process.env.MALLAKHAMB_API_URL || "").replace(/\/$/, "");

const nextConfig: NextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
  },
  // Load the API's Node packages at runtime instead of bundling them.
  serverExternalPackages: [
    "express",
    "pg",
    "bcryptjs",
    "jsonwebtoken",
    "express-validator",
    "cors",
    "dotenv",
    "uuid",
  ],
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [
        MALLAKHAMB_API_URL
          ? { source: "/mallakhamb-api/:path*", destination: `${MALLAKHAMB_API_URL}/api/:path*` }
          : { source: "/mallakhamb-api/:path*", destination: "/api/mallakhamb/:path*" },
      ],
    };
  },
};

export default nextConfig;
