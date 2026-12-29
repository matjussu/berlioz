// Ce que la fenetre peut lire du disque. Ferme par defaut : un fichier ne s'ouvre que si Berlioz l'a
// lui-meme designe, et un dossier ne se parcourt que chez l'utilisateur.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fichiersDesProjets } from "./projets.mjs";
import { ErreurRequete, texte } from "./protocole.mjs";

export const TAILLE_MAX = 512 * 1024;
export const IMAGE_MAX = 4 << 20;
const refuser = (m) => { throw new ErreurRequete(m); };
const reel = (f) => { try { return fs.realpathSync(f); } catch { return null; } };
export const dansDossier = (f, dossier) => f.startsWith(dossier + path.sep);

// Un agent peut ecrire dans `projet.json`, poser un lien dans `artefacts/` ou importer un fichier dans
// un CLAUDE.md : etre designe ne suffit pas pour ces noms-la.
const reserve = (f) => /^\.|^(?:settings|reglages|service|credentials)[^/]*\.json$|\.(?:pem|key|env)$/i.test(path.basename(f));

function typeImage(o) {
  const tete = o.toString("latin1", 0, 12);
  if (tete.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (tete.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (/^GIF8[79]a/.test(tete)) return "image/gif";
  return /^RIFF[\s\S]{4}WEBP/.test(tete) ? "image/webp" : null;
}

export function gestesLecture({ lieux, agents }) {
  const duCapot = new Set(); // chemins rendus par `capot.lire` depuis le demarrage du service

  // chemin designe -> dossier d'ou le fichier reel ne doit pas sortir, ou null (un CLAUDE.md est souvent un lien)
  const racine = (chemin) => {
    for (const { fichier, dossier } of fichiersDesProjets(lieux)) if (fichier === chemin) return dossier;
    for (const f of agents.fiches()) if (f.mission && path.join(f.mission, "mission.md") === chemin) return f.mission;
    return duCapot.has(chemin) ? null : undefined;
  };

  // Le debut d'un fichier designe, `max` octets au plus, et sa taille.
  const lire = (chemin, dossier, max) => {
    if (dossier === undefined) refuser("Berlioz n'ouvre que les fichiers qu'il a lui-même désignés.");
    const vrai = reel(chemin) ?? refuser("ce fichier n'existe plus");
    if (reserve(chemin) || reserve(vrai) || (dossier && !dansDossier(vrai, reel(dossier)))) refuser("Berlioz n'ouvre pas ce fichier.");
    if (!fs.statSync(vrai).isFile()) refuser("ce n'est pas un fichier");
    const fd = fs.openSync(vrai, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const taille = fs.fstatSync(fd).size;
      const octets = Buffer.alloc(Math.min(taille, max));
      return { taille, octets: octets.subarray(0, fs.readSync(fd, octets, 0, octets.length, 0)) };
    } finally {
      fs.closeSync(fd);
    }
  };

  return {
    "fichier.lire": (p) => {
      const chemin = texte(p, "chemin");
      const { taille, octets } = lire(chemin, racine(chemin), TAILLE_MAX);
      const tronque = taille > octets.length;
      let contenu;
      // Coupe au milieu d'un caractere, la fin n'est pas une erreur.
      try { contenu = new TextDecoder("utf-8", { fatal: true }).decode(octets, { stream: tronque }); } catch { /* binaire */ }
      if (contenu === undefined || contenu.includes("\0")) refuser("ce fichier n'est pas du texte");
      return { chemin, nom: path.basename(chemin), taille, texte: contenu, tronque };
    },

    // Une image posee dans `artefacts/`, reconnue a ses premiers octets et non a son nom.
    "artefact.image": (p) => {
      const chemin = texte(p, "chemin");
      const { taille, octets } = lire(chemin, fichiersDesProjets(lieux).find((f) => f.artefact && f.fichier === chemin)?.dossier, IMAGE_MAX);
      const type = typeImage(octets) ?? refuser("ce fichier n'est pas une image PNG, JPEG, GIF ou WebP");
      if (taille > IMAGE_MAX) refuser(`cette image est trop lourde (${IMAGE_MAX >> 20} Mo au plus)`);
      return { chemin, nom: path.basename(chemin), taille, type, base64: octets.toString("base64") };
    },

    // Les sous-dossiers visibles, noms seulement. Les liens n'y sont pas : ils meneraient ailleurs.
    "dossiers.lister": (p) => {
      const maison = reel(os.homedir());
      const vrai = p.chemin == null ? maison : reel(path.resolve(texte(p, "chemin")));
      if (!vrai || (p.chemin != null && !path.isAbsolute(p.chemin)) || !fs.statSync(vrai).isDirectory()) refuser("chemin : dossier existant attendu");
      if (vrai !== maison && (!dansDossier(vrai, maison) || path.relative(maison, vrai).split(path.sep).some((n) => n.startsWith(".")))) {
        refuser("Berlioz ne montre que les dossiers visibles de ton dossier personnel.");
      }
      let entrees;
      try { entrees = fs.readdirSync(vrai, { withFileTypes: true }); } catch { refuser("ce dossier ne se laisse pas lire"); }
      return {
        chemin: vrai, parent: vrai === maison ? null : path.dirname(vrai),
        dossiers: entrees.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort((a, b) => a.localeCompare(b, "fr")),
      };
    },

    "capot.lire": async (p) => {
      const capot = await agents.decrire(texte(p, "agent"));
      for (const f of capot.fichiers) duCapot.add(f.chemin);
      return capot;
    },
  };
}
