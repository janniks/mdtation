import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: { target: "es2022" },
  plugins: [
    {
      // The dev server injects CSS as inline <style> tags, and a nonce would switch 'unsafe-inline' off; the built app links its CSS file.
      name: "csp-dev",
      apply: "serve",
      transformIndexHtml: (html) =>
        html.replace(/style-src [^;]*;/, "style-src 'self' 'unsafe-inline';"),
    },
  ],
});
