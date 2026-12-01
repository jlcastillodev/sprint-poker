const isStaticExport = process.env.NEXT_PUBLIC_TRANSPORT === 'p2p';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  trailingSlash: true,
  // Peer-to-peer mode needs no server, so it ships as plain static files (out/).
  ...(isStaticExport && { output: 'export' }),
  // GitHub Pages project sites live under /<repo>; set by the deploy workflow.
  basePath: process.env.BASE_PATH || undefined,
};

export default nextConfig;
