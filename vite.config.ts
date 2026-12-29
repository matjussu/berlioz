import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

/** Berlioz V1 : donne à v2.html l'adresse et le jeton que le service écrit dans
 *  son dossier. En développement seulement, et à la seule page servie ici : le
 *  jeton protège le terminal des agents. */
function connexionService(): Plugin {
  return {
    name: "berlioz-connexion-service",
    apply: "serve",
    configureServer(serveur) {
      serveur.middlewares.use("/__berlioz/service.json", (req, res) => {
        res.setHeader("content-type", "application/json");
        res.setHeader("cache-control", "no-store");
        if (req.headers["sec-fetch-site"] !== "same-origin") {
          res.statusCode = 403;
          return res.end("{}");
        }
        // @ts-expect-error process is a nodejs global
        const dossier = process.env.BERLIOZ_DOSSIER || path.join(os.homedir(), "Berlioz");
        fs.readFile(path.join(dossier, "service.json"), "utf8", (e, texte) => {
          res.statusCode = e ? 404 : 200;
          res.end(e ? "{}" : texte);
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => ({
  plugins: [react(), tailwindcss(), connexionService()],

  // `vite build --mode v2` : la fenêtre de Berlioz V1, à part de `dist`, que l'ancienne version
  // embarque. Le service la sert telle quelle, `v2.html` à la racine.
  ...(mode === "v2" && {
    build: { outDir: "dist-v2", copyPublicDir: false, rollupOptions: { input: "v2.html" } },
  }),

  define: {
    // Chemin absolu du supervisor sidecar, resolu au build (POC dev local).
    __SIDECAR_PATH__: JSON.stringify(
      path.resolve(__dirname, "sidecar/src/supervisor.mjs")
    ),
  },

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
