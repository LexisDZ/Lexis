import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  distDir: 'build',
  images: {
    unoptimized: true,
  },
  // Read by lib/companions.ts; scripts/build-offline-cache.mjs takes the pictures out of the same build.
  env: { NEXT_PUBLIC_COMPANIONS: process.env.LEXIS_COMPANIONS === 'off' ? 'off' : '' },
};

export default nextConfig;
