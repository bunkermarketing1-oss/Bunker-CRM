/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Momento en que se construyó esta versión: /api/health lo devuelve para saber qué despliegue está en línea.
  env: {
    BUILD_TIME: new Date().toISOString(),
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
