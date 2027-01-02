// Le harnais navigateur vit hors du dépôt : `VERIFY_KIT` donne son dossier.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

if (!process.env.VERIFY_KIT) {
  console.error("VERIFY_KIT n'est pas réglé : donne le dossier qui contient harness.mjs.\nExemple : VERIFY_KIT=/chemin/vers/verify-kit node src/v2/verify/accueil.verif.mjs");
  process.exit(2);
}
/** Où la page est servie. `BASE=http://localhost:<port>` pour un autre port. */
export const BASE = process.env.BASE ?? "http://localhost:1421";
export const { launchPage, makeCheck } = await import(pathToFileURL(path.resolve(process.env.VERIFY_KIT, "harness.mjs")).href);

/** Construit la page comme `pnpm build`, dans `dossier` : de quoi la faire servir par le vrai service. */
export const construirePage = (dossier) =>
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", dossier, "--emptyOutDir", "--logLevel", "error"], { cwd: fileURLToPath(new URL("../../..", import.meta.url)), stdio: "inherit" });
