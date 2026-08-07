import type { NextConfig } from 'next'

const isExport = process.env.NEXT_PUBLIC_EXPORT === 'true';
const backendUrl = process.env.BACKEND_URL || 'http://127.0.0.1:8019'

const nextConfig: NextConfig = {
  devIndicators: false,
  ...(isExport ? { output: 'export', images: { unoptimized: true } } : {
    experimental: {
      proxyTimeout: 120000 // 120 seconds
    },
    async rewrites() {
      return [
        {
          source: '/api/:path*',
          destination: `${backendUrl}/api/:path*`
        }
      ]
    }
  })
}

export default nextConfig
