/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  reactStrictMode: true,
  // Showdown resolves its format/mod data dynamically from its installed tree;
  // it must execute as a Node dependency instead of being statically bundled.
  serverExternalPackages: ["pokemon-showdown"],
};

export default nextConfig;
