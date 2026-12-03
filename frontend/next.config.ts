import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";

const config: NextConfig = {
  // The browser talks to /api on the same origin; Next forwards to FastAPI.
  // In production Caddy can route /api straight to the backend instead.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/:path*` }];
  },
};

export default config;
