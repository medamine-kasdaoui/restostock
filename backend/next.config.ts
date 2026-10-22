import type { NextConfig } from 'next';

/**
 * API uniquement : aucun layout ni page, tout vit sous src/app/api/.../route.ts.
 * L'application est consommee par l'app mobile (Expo) et, a la bascule, par le
 * frontend web via la variable BACKEND_URL.
 */
const nextConfig: NextConfig = {
  poweredByHeader: false,
};

export default nextConfig;
