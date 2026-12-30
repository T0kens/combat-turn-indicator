import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  // Relative asset paths support both localhost development and GitHub Pages project URLs.
  base: "./",
  publicDir: "public",
  server: {
    cors: { origin: "https://www.owlbear.rodeo" },
    host: "0.0.0.0"
  },
  build: {
    rollupOptions: {
      input: {
        background: resolve(process.cwd(), "index.html"),
        conditions: resolve(process.cwd(), "conditions.html"),
        overlay: resolve(process.cwd(), "overlay.html"),
        combatStats: resolve(process.cwd(), "combat-stats.html"),
        hpPrototype: resolve(process.cwd(), "hp-prototype.html")
      }
    }
  }
});
