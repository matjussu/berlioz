// Config Vite du HARNESS de rendu (lot 1a). Sert verify/doc-render/ (isole de
// l'app), avec le meme react + tailwind + alias @ que l'app, pour un rendu fidele.
// Aucun rapport avec le bridge de prod : c'est un simple dev-server sur un port
// choisi par verify-kit (jamais 8790).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(dir, "doc-render"),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(dir, "../src") },
  },
});
