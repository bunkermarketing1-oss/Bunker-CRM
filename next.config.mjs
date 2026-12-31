/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Tree-shaking automático de íconos Lucide para compilaciones más rápidas y bundles cliente más ligeros.
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  // Momento en que se construyó esta versión: /api/health lo devuelve para saber qué despliegue está en línea.
  env: {
    BUILD_TIME: new Date().toISOString(),
  },
  // El optimizador de imágenes de Next 14 tiene fallos graves sin parche en esta versión (ejecución remota y denegación
  // de servicio). La app usa <img> normales, así que se apaga y desaparece esa superficie de ataque.
  images: {
    unoptimized: true,
  },
  async headers() {
    const baseSecurityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "X-DNS-Prefetch-Control", value: "off" },
      { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      // Permite popups de OAuth (Meta/Facebook) manteniendo aislamiento frente a sitios externos.
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
      // El micrófono lo usan las notas de voz, Bunker Assistant y las llamadas; el resto de sensores se bloquea.
      { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=()" },
    ];
    return [
      // Nadie puede incrustar el CRM en otra página (clickjacking), salvo el enlace público de reservas de citas.
      {
        source: "/((?!citas).*)",
        headers: [
          ...baseSecurityHeaders,
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'",
          },
        ],
      },
      {
        source: "/citas/:path*",
        headers: [
          ...baseSecurityHeaders,
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self' https:",
          },
        ],
      },
    ];
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
