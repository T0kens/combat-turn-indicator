import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  publicDir: "public",
  server: {
    cors: {
      origin: "https://www.owlbear.rodeo"
    },
    host: "0.0.0.0"
  },
  build: {
    rollupOptions: {
      input: {
        background: resolve(process.cwd(), "index.html"),
        overlay: resolve(process.cwd(), "overlay.html")
      }
    }
  }
});
