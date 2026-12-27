import type { NextConfig } from 'next';

const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname;

const config: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: __dirname },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: supabaseHost, pathname: '/storage/v1/object/public/media/**' }],
  },
  async redirects() {
    return [
      { source: '/lookbook', destination: '/archives', permanent: true },
      { source: '/account/saved', destination: '/wishlist', permanent: true },
      { source: '/admin/lookbook', destination: '/admin/archives', permanent: true },
    ];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    }];
  },
};

export default config;
