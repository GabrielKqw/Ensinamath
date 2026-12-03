import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      ...(process.env.VERCEL_ENV === "production" && process.env.SITE_INDEXABLE === "1" ? [{
        source: "/",
        headers: [{ key: "X-Robots-Tag", value: "index, follow" }],
      }] : []),
    ];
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
