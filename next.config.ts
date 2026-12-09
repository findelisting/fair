import type { NextConfig } from "next";

// Security headers for every response. Adapted from the Finde frontend (lib/securityHeaders.ts),
// with two changes:
// - Frames only from the YouTube (privacy-enhanced) and Vimeo players: a pilot company's video plays
//   inside the scan flow, and only after the shopper taps play (lib/videoEmbed.ts EMBED_ORIGINS).
//   No media sources: nothing is hosted here.
// - The browser never talks to Supabase (all data access is server-side), so connect-src is 'self'.
//
// The full CSP is enforced. Next.js injects inline bootstrap scripts, so script-src needs
// 'unsafe-inline' until nonces are wired in.
//
// Kept inline in this file on purpose: on machines where Windows blocks the native SWC binary,
// Next falls back to WASM, which cannot resolve extensionless imports from next.config.ts.

const isDev = process.env.NODE_ENV !== "production";

// Pilot product photos and logos live in the demo project's public storage bucket (ADR 0015, step 4).
const storageOrigin = (() => {
  try {
    return process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).origin : "";
  } catch {
    return "";
  }
})();

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${storageOrigin ? ` ${storageOrigin}` : ""}`,
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
  "media-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "Permissions-Policy", value: "geolocation=(), camera=(), microphone=(), payment=()" },
  // Demo pages must never show up in search as real fairafric pages (APPROACH.md section 6).
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  // The browser tests run a second dev server (database down) with its own build folder,
  // so the two servers never share .next (see playwright.config.ts).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // The admin form shrinks photos in the browser before sending; this leaves room for a dozen of them.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
