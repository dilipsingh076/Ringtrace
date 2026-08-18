import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // `neo4j-driver` speaks the Bolt protocol over a raw TCP socket. It must stay
  // outside the bundler's module graph so Node resolves it natively at runtime —
  // bundling it breaks the driver's dynamic transport selection.
  serverExternalPackages: ["neo4j-driver"],

  eslint: {
    // `tsc --noEmit` and `eslint .` both run as their own npm scripts, so the
    // build stays a build. A style rule should not be able to fail a deploy.
    ignoreDuringBuilds: true,
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
