import { defineConfig } from "vite";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";

export default defineConfig({
  plugins: [{
    name: "local-extension-manifest",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split("?")[0] !== "/manifest.json") return next();
        try {
          const manifest = JSON.parse(await readFile(resolve(process.cwd(), "public/manifest.json"), "utf8"));
          const host = req.headers.host || "localhost:5173";
          manifest.background_url = `http://${host}/index.html?v=${manifest.version}`;
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Access-Control-Allow-Origin", "https://www.owlbear.rodeo");
          res.end(JSON.stringify(manifest));
        } catch (error) {
          next(error as Error);
        }
      });
    }
  }],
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
        combatStats: resolve(process.cwd(), "combat-stats.html")
      }
    }
  }
});
