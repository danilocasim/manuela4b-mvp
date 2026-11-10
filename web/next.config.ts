import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image (Coolify).
  output: 'standalone',
  // The dev-mode badge overlaps the mobile bottom navigation in reviews.
  devIndicators: false,
  // Dev logs print Server Action arguments (passwords, codes) — keep them out of terminals.
  logging: { serverFunctions: false },
  // Keep Turbopack scoped to this folder; the repo root is not a JS workspace.
  turbopack: { root: __dirname },
  experimental: {
    // ID uploads (2 × 5 MB) and incident photos (5 × 5 MB) are posted to Server Actions.
    serverActions: { bodySizeLimit: '27mb' },
    proxyClientMaxBodySize: '27mb',
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
    ];
  },
};

export default nextConfig;
