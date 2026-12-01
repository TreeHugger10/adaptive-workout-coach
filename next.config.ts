import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A lockfile further up the tree would otherwise be treated as the workspace
  // root, which breaks output file tracing.
  outputFileTracingRoot: path.resolve(__dirname),
  eslint: {
    // Linting is an explicit pipeline step (`npm run lint`) so that `next build`
    // fails on real compile/type errors rather than on style rules.
    ignoreDuringBuilds: true,
  },
  experimental: {
    // Server Actions only ever receive the small validated payloads declared in
    // src/server/actions/*, so the default limit is tightened rather than raised.
    serverActions: { bodySizeLimit: '1mb' },
  },
};

export default nextConfig;
