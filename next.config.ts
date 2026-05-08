import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hosts allowed to fetch dev assets (HMR, fonts, JS chunks). Next 16 blocks
  // anything that isn't localhost by default, which breaks ngrok tunnels.
  allowedDevOrigins: [
    "tacky-entity-zombie.ngrok-free.dev",
    "*.ngrok-free.dev",
    "*.ngrok-free.app",
  ],
  // Thumbnails dos anúncios ML são servidos por subdomínios de mlstatic.com
  // (http2.mlstatic.com, mlb-s2-p.mlstatic.com, etc.). Permite Next/Image
  // otimizar o carregamento da tabela "Desempenho dos seus anúncios".
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.mlstatic.com" },
    ],
  },
};

export default nextConfig;
