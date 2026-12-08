import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base './' keeps the build portable on GitHub Pages project sites
// (https://<user>.github.io/tailcall/) and on any static host.
export default defineConfig({
  plugins: [react()],
  base: "./",
  define: {
    "process.env": {},
  },
  resolve: {
    alias: {
      buffer: "buffer",
    },
  },
  optimizeDeps: {
    esbuildOptions: {
      define: { global: "globalThis" },
    },
  },
});
