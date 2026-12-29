// Le harnais navigateur vit hors du dépôt : `VERIFY_KIT` donne son dossier.
import path from "node:path";
import { pathToFileURL } from "node:url";

if (!process.env.VERIFY_KIT) {
  console.error("VERIFY_KIT n'est pas réglé : donne le dossier qui contient harness.mjs.\nExemple : VERIFY_KIT=/chemin/vers/verify-kit node src/v2/verify/accueil.verif.mjs");
  process.exit(2);
}
export const { launchPage, makeCheck } = await import(pathToFileURL(path.resolve(process.env.VERIFY_KIT, "harness.mjs")).href);
