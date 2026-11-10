import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev-mode badge overlaps the mobile bottom navigation in reviews.
  devIndicators: false,
  // Keep Turbopack scoped to this folder; the repo root is not a JS workspace.
  turbopack: { root: __dirname },
};

export default nextConfig;
