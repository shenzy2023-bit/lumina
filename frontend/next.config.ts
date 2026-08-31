import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  devIndicators: false,
  experimental: {
    proxyTimeout: 120000,
  },
}

export default nextConfig
