// GARDE STATIQUE : aucun vecteur de verify/ ne reference un port de PRODUCTION.
//
// BACKLOG 6.17. Le defaut repare n'est pas 30 lignes fautives, c'est le MOTIF
// qui les regenere : tant que le front porte `ws://localhost:8790` en dur, un
// 31e vecteur copie-colle d'un ancien reintroduit `fuser -k 8790` sans que
// rien ne le voie. Un helper (pont-de-test.mjs) supprime le besoin ; cette
// garde supprime la POSSIBILITE de revenir en arriere en silence.
//
// Elle est falsifiable et son test l'exerce (test-pont-de-test.mjs) : un
// contenu synthetique portant `fuser -k 8790/tcp` DOIT etre detecte, sinon la
// garde serait verte a vide - le digest de la chaine vide du 20/07.
//
// Utilisable en porte : `node verify/garde-ports-prod.mjs` sort en 2 si un
// vecteur reference un port de prod (convention impeccable : exit 2 = findings).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORTS_PRODUCTION = [8790, 8792];

// Les DEUX fichiers-mecanisme nomment legitimement les ports de prod : l'un
// les protege (pont-de-test.PORTS_PRODUCTION), l'autre EST cette garde. Les
// exclure est un SCOPE nomme et justifie, pas un filtre qui cache ce qu'on
// vient de faire : la garde interdit aux VECTEURS de viser la prod, elle ne
// s'interdit pas a elle-meme de la nommer pour la garder. Le controle positif
// du test prouve qu'elle sait rougir malgre cette exclusion.
const FICHIERS_MECANISME = new Set(["pont-de-test.mjs", "garde-ports-prod.mjs"]);

/**
 * Enleve les commentaires d'une ligne SANS amputer une URL `://`.
 * Un strip naif au premier `//` couperait `ws://localhost:8790` en `ws:` et
 * masquerait exactement la violation qu'on cherche - le garde deviendrait
 * aveugle a son cas central.
 */
function sansCommentaire(ligne) {
  const t = ligne.trim();
  if (t.startsWith("//") || t.startsWith("*")) return "";
  // retire un commentaire de fin `// ...` seulement s'il n'est pas precede de `:`
  return ligne.replace(/(^|[^:])\/\/.*$/, "$1");
}

// LA GARDE VISE LE DANGER, PAS LA MENTION. Referencer un port de prod n'est
// pas fautif en soi : `berlioz-debout` SONDE la prod vivante (GET 8790 -> 426,
// 8792 -> 200) pour prouver qu'elle tourne, et `fenetre-deploiement` mesure
// DELIBEREMENT la version servie par la prod. Ces references sont legitimes.
// Ce qui tue Berlioz, ce sont deux gestes precis, et ce sont eux qu'on
// interdit :
//   - TUER le port : `fuser -k 8790`, ou la liste `[8790, 8792]` qui alimente
//     un kill (mobile-tailnet).
//   - S'Y CONNECTER EN DUR comme au pont : `ws://localhost:8790`. C'est ce qui
//     forcait a liberer le port de prod, faute d'un port surchargeable.
// Une sonde HTTP GET (`http://127.0.0.1:8790/`) ne tue rien et ne branche
// aucun pont : elle n'est pas visee. Le controle positif ET le controle
// negatif du test verrouillent cette frontiere dans les deux sens.
const ports = PORTS_PRODUCTION.join("|");
const MOTIFS = [
  { nom: "fuser-kill", re: new RegExp(`fuser\\s+-k\\b[^\\n]*\\b(${ports})\\b`) },
  { nom: "kill-array", re: new RegExp(`\\[\\s*(${ports})\\s*,\\s*(?:${ports})\\s*\\]`) },
  { nom: "ws-en-dur", re: new RegExp(`wss?:\\/\\/(?:localhost|127\\.0\\.0\\.1):(${ports})\\b`) },
];

/**
 * Lignes qui TUENT ou BRANCHENT EN DUR un port de production, en code vivant.
 * Les litteraux sont a bornes de mot (18790 n'est donc pas 8790).
 * @returns {{ligne:number, texte:string, motif:string, port:string}[]}
 */
export function lignesFautives(contenu) {
  const out = [];
  const lignes = contenu.split("\n");
  for (let i = 0; i < lignes.length; i++) {
    const code = sansCommentaire(lignes[i]);
    for (const { nom, re } of MOTIFS) {
      const m = code.match(re);
      if (m) {
        out.push({ ligne: i + 1, texte: lignes[i].trim(), motif: nom, port: m[1] });
        break;
      }
    }
  }
  return out;
}

/**
 * Scanne un repertoire de vecteurs. Rend la liste des fichiers fautifs.
 * @returns {{fichier:string, hits:{ligne:number,texte:string,motif:string}[]}[]}
 */
export function scannerRepertoire(dir, { exclure = FICHIERS_MECANISME } = {}) {
  const fautifs = [];
  for (const nom of fs.readdirSync(dir)) {
    if (!nom.endsWith(".mjs")) continue;
    if (exclure.has(nom)) continue;
    const hits = lignesFautives(fs.readFileSync(path.join(dir, nom), "utf8"));
    if (hits.length) fautifs.push({ fichier: nom, hits });
  }
  return fautifs;
}

// Exécution directe : porte de CI.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = process.argv[2] || path.dirname(fileURLToPath(import.meta.url));
  const fautifs = scannerRepertoire(dir);
  if (fautifs.length === 0) {
    console.log("GARDE PORTS PROD : aucun vecteur ne reference 8790/8792. Vert.");
    process.exit(0);
  }
  console.error("GARDE PORTS PROD : des vecteurs TUENT ou BRANCHENT EN DUR un port de PRODUCTION :");
  for (const f of fautifs)
    for (const h of f.hits)
      console.error(`  ${f.fichier}:${h.ligne}  [${h.motif} ${h.port}]  ${h.texte}`);
  process.exit(2);
}
