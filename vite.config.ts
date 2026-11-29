import { defineConfig, type Plugin } from "vitest/config";

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "script-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

// Strict CSP only in production builds (the dev server injects inline styles/scripts).
function contentSecurityPolicy(): Plugin {
  return {
    name: "maze-csp",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
        injectTo: "head-prepend",
      },
    ],
  };
}

// "base" is relative so the build works on GitHub Pages (/maze/) and locally.
export default defineConfig({
  base: "./",
  plugins: [contentSecurityPolicy()],
  build: { target: "es2022" },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
