import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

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
export default defineConfig({
  plugins: [react(), tailwindcss(), connexionService()],
  // Le service sert ce dossier tel quel, `v2.html` à la racine.
  build: { outDir: "dist-v2", rollupOptions: { input: "v2.html" } },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
});
