// Une image collee dans la fenetre. La fenetre l'envoie, Berlioz la range chez l'agent et en colle le chemin dans son
// terminal : ni le presse-papiers ni l'ecran de l'ordinateur ne servent.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { heure } from "./fichiers.mjs";
import { typeImage } from "./lecture.mjs";
import { ErreurRequete, PERDU, texte } from "./protocole.mjs";

export const COLLEE_MAX = 10 << 20;
export const GARDEE_MS = 7 * 86_400_000;
const EXTENSIONS = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
const NOTRE_NOM = /^\d{4}-\d\d-\d\d-\d{6}-[0-9a-f]{8}\.(?:png|jpg|gif|webp)$/;

// Claude Code lit l'image au moment du collage : l'effacer plus tard n'enleve rien a la conversation. Elle reste une
// semaine parce qu'il en donne aussi le chemin a l'agent, qui peut avoir a la copier.
export function effacerVieilles(lieux, maintenant = Date.now()) {
  for (const nom of fs.readdirSync(lieux.agents)) {
    const dossier = lieux.agent(nom).images;
    let fichiers = [];
    try { fichiers = fs.readdirSync(dossier); } catch { continue; }
    for (const f of fichiers) {
      if (!NOTRE_NOM.test(f)) continue;
      const chemin = path.join(dossier, f);
      try { if (maintenant - fs.lstatSync(chemin).mtimeMs > GARDEE_MS) fs.unlinkSync(chemin); } catch { /* deja partie */ }
    }
  }
}

export function gestesImages({ lieux, agents }) {
  return {
    "image.coller": async (p) => {
      const nom = texte(p, "nom");
      const { base64 } = p;
      if (typeof base64 !== "string" || !base64) throw new ErreurRequete(PERDU);
      const octets = Buffer.from(base64, "base64");
      if (octets.length > COLLEE_MAX) throw new ErreurRequete(`This image is too big: Berlioz takes up to ${COLLEE_MAX >> 20} MB. Make it smaller, then paste it again.`);
      const type = typeImage(octets);
      if (!type) throw new ErreurRequete("Berlioz only takes PNG, JPEG, GIF and WebP images. Save this one in another format, then paste it again.");
      return agents.collerImage(nom, () => {
        effacerVieilles(lieux);
        const { images } = lieux.agent(nom);
        fs.mkdirSync(images, { recursive: true, mode: 0o700 });
        const quand = heure().slice(0, 19).replace("T", "-").replaceAll(/:/g, "");
        const chemin = path.join(images, `${quand}-${randomBytes(4).toString("hex")}.${EXTENSIONS[type]}`);
        fs.writeFileSync(chemin, octets, { flag: "wx", mode: 0o600 });
        return chemin;
      });
    },
  };
}
