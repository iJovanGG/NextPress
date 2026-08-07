import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Copied rather than declared twice in .env, so one line sets the address.
  // NextpressMedia reads it in the browser; a change needs a rebuild.
  env: {
    NEXT_PUBLIC_R2_PUBLIC_BASE_URL: process.env.R2_PUBLIC_BASE_URL ?? "",
  },
  // A native binary, which the server bundle cannot hold.
  serverExternalPackages: ["lightningcss"],
  // The assistant chat sends reference images in each request.
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
    // The proxy buffers a request body up to this size, then cuts it. An addon
    // zip is up to 20 MB, so the limit sits above it.
    proxyClientMaxBodySize: "21mb",
  },
  // The page links these files with a ?v=hash, so a changed file has a new URL.
  // Not in development, where an edit must show with no restart.
  async headers() {
    if (process.env.NODE_ENV !== "production") return [];

    return [
      {
        source: "/nextpress/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
