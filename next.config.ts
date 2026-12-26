import type { NextConfig } from "next";

const securityHeaders = [
  { key: 'X-Frame-Options',          value: 'DENY' },
  { key: 'X-Content-Type-Options',   value: 'nosniff' },
  { key: 'Referrer-Policy',          value: 'strict-origin-when-cross-origin' },
  { key: 'X-XSS-Protection',         value: '1; mode=block' },
  { key: 'Permissions-Policy',       value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sandbox.web.squarecdn.com https://web.squarecdn.com https://challenges.cloudflare.com https://connect.facebook.net https://pay.google.com https://www.clarity.ms https://*.clarity.ms",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://sandbox.web.squarecdn.com https://web.squarecdn.com",
      "font-src 'self' https://fonts.gstatic.com https://square-fonts-production-f.squarecdn.com https://d1g145x70srn7h.cloudfront.net",
      "img-src 'self' data: blob: https://*.cdninstagram.com https://*.fbcdn.net https://*.public.blob.vercel-storage.com https://lh3.googleusercontent.com https://d1g145x70srn7h.cloudfront.net https://www.facebook.com https://www.gstatic.com https://pay.google.com https://*.clarity.ms https://c.bing.com",
      "media-src 'self'",
      "connect-src 'self' https://*.public.blob.vercel-storage.com https://pci-connect.squareup.com https://pci-connect.squareupsandbox.com https://sandbox.web.squarecdn.com https://web.squarecdn.com https://d1g145x70srn7h.cloudfront.net https://o160250.ingest.sentry.io https://challenges.cloudflare.com https://connect.facebook.net https://www.facebook.com https://pay.google.com https://google.com https://*.clarity.ms https://c.bing.com",
      "frame-src https://sandbox.web.squarecdn.com https://web.squarecdn.com https://challenges.cloudflare.com https://pay.google.com",
      "frame-ancestors 'none'",
    ].join('; '),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {},
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [75, 85],
    remotePatterns: [
      { protocol: 'https', hostname: '**.cdninstagram.com' },
      { protocol: 'https', hostname: '**.fbcdn.net' },
    ],
  },
  async redirects() {
    return [
      // The stretching class was retired but Google still shows the old URL (Search Console, Nov 2026).
      { source: '/classes/stretching', destination: '/dance-classes-portland', permanent: true },
      { source: '/favicon.ico', destination: '/favicon.png', permanent: true },
      // Short link for the Instagram bio / stories: straight to the sign-up spot (Remind me before Jan 5, Join after).
      // Tracked short links: put these (not the bare domain) in each profile, so bookings show where people came from.
      { source: '/ig', destination: '/?utm_source=instagram&utm_medium=social&utm_campaign=bio', permanent: false },
      { source: '/maps', destination: '/?utm_source=google&utm_medium=maps&utm_campaign=gbp', permanent: false },
      { source: '/yelp', destination: '/?utm_source=yelp&utm_medium=listing&utm_campaign=profile', permanent: false },
      { source: '/wellhub', destination: '/?utm_source=wellhub&utm_medium=listing&utm_campaign=profile', permanent: false },
      { source: '/challenge', destination: '/new-year-challenge?utm_source=instagram&utm_medium=social&utm_campaign=ny_challenge#signup', permanent: false },
    ];
  },
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
    ];
  },
};

export default nextConfig;
