// SCAN DU DOSSIER PROJET (chantier reflet-du-dossier, 27/08). Suite A SEC :
// aucun supervisor, aucun quota. Usage : node test-scan.mjs
//
// FALSIFICATION PER-CAS (regle 9, methode du harnais). Ce fichier VERT prouve
// les garanties ; sous chaque levier il doit ROUGIR :
//   ROSTER_SABOTAGE=scan-laisse-passer-code     node test-scan.mjs  -> exit != 0
//   ROSTER_SABOTAGE=scan-entre-dossier-technique node test-scan.mjs -> exit != 0
// La fraicheur du reflet (un fichier ajoute apparait) est falsifiee par
// digest-stale-cache et se prouve dans test-projet.mjs (elle passe par le digest).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanAssets, estAssetScanne, chercherLogo, scanLangages } from "./src/projects/scan.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

// ---------- fixture : un dossier de projet realiste ----------
const root = fs.mkdtempSync(path.join(os.tmpdir(), "scan-projet-"));
const ecrire = (rel, contenu = "x") => {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, contenu);
  return abs;
};
ecrire("README.md", "# projet");
ecrire("docs/spec.pdf", "PDF");
ecrire("docs/logo.png", "PNG");
ecrire("assets/schema.svg", "<svg/>");
ecrire("notes/idees.txt", "idees");
ecrire("index.ts", "const x = 1"); // CODE : ignore
ecrire("pnpm-lock.yaml", "lock"); // yaml n'est pas dans la blanche : ignore
ecrire("node_modules/pkg/readme.md", "dep"); // dossier technique non-point : exclu
ecrire(".git/COMMIT_EDITMSG.md", "git"); // dossier en point : exclu
ecrire("dist/bundle.md", "build"); // build : exclu

const r = scanAssets(root);
const rels = r.assets.map((a) => path.relative(root, a.path));

// ---------- disponibilite ----------
check(r.disponible === true, "racine joignable -> disponible=true");

// ---------- LES GARANTIES QUI ROUGISSENT SOUS LEVIER ----------
// (a) le CODE ne passe pas (rouge sous scan-laisse-passer-code)
check(!rels.includes("index.ts"), "CODE exclu (rougit sous scan-laisse-passer-code)");
check(!rels.includes("pnpm-lock.yaml"), "type hors blanche exclu");
// (b) les dossiers techniques sont exclus (rouge sous scan-entre-dossier-technique)
check(
  !rels.some((x) => x.startsWith("node_modules")),
  "dossier technique non-point exclu (rougit sous scan-entre-dossier-technique)"
);
check(
  !rels.some((x) => x.startsWith(".git")),
  "dossier en point exclu (rougit sous scan-entre-dossier-technique)"
);
check(!rels.some((x) => x.startsWith("dist")), "dossier build exclu");

// ---------- les documents sont bien references ----------
for (const doit of ["README.md", "docs/spec.pdf", "docs/logo.png", "assets/schema.svg", "notes/idees.txt"]) {
  check(rels.includes(doit), `document reference : ${doit}`);
}

// ---------- REFERENCE EN PLACE, ZERO COPIE ----------
// La preuve : le scan n'a cree AUCUN fichier. On compte l'arbre avant/apres.
const compterArbre = (base) => {
  let n = 0;
  const pile = [base];
  while (pile.length) {
    const d = pile.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) pile.push(abs);
      else if (e.isFile()) n++;
    }
  }
  return n;
};
const avant = compterArbre(root);
scanAssets(root);
scanAssets(root);
const apres = compterArbre(root);
check(avant === apres, "ZERO copie : le scan ne cree aucun fichier");
check(
  r.assets.every((a) => a.path.startsWith(root + path.sep) && fs.existsSync(a.path)),
  "assets references en place (chemins originaux sous la racine)"
);
check(
  r.assets.every((a) => typeof a.bytes === "number" && typeof a.mtime === "string" && a.kind),
  "reference porte type + taille + date"
);

// ---------- ORDRE DETERMINISTE ----------
const rels2 = scanAssets(root).assets.map((a) => a.path);
check(
  JSON.stringify(rels2) === JSON.stringify(r.assets.map((a) => a.path)),
  "ordre deterministe stable entre deux scans"
);

// ---------- IGNORES COMPTES (pas de silence) ----------
check(r.ignores >= 2, `fichiers non-documents comptes (ignores=${r.ignores}, pas un silence)`);

// ---------- LOGO repere parmi le scan ----------
check(
  chercherLogo(root) === path.join(root, "docs", "logo.png"),
  "logo repere parmi les fichiers scannes (heuristique nom)"
);

// ---------- LISTE BLANCHE DE L'APERCU (estAssetScanne) ----------
check(estAssetScanne(root, path.join(root, "README.md")), "apercu autorise : document scanne");
check(!estAssetScanne(root, path.join(root, "index.ts")), "apercu refuse : code");
check(
  !estAssetScanne(root, path.join(root, "node_modules/pkg/readme.md")),
  "apercu refuse : document dans un dossier technique"
);
check(!estAssetScanne(root, "/etc/passwd"), "apercu refuse : hors racine");
check(!estAssetScanne(root, root), "apercu refuse : la racine elle-meme (un dossier n'est pas un asset)");
// un lien symbolique sous la racine, pointant HORS racine : refuse (lstat)
{
  const cible = path.join(os.tmpdir(), "cible-hors-racine.md");
  fs.writeFileSync(cible, "secret");
  const lien = path.join(root, "raccourci.md");
  let posable = true;
  try {
    fs.symlinkSync(cible, lien);
  } catch {
    posable = false; // certains systemes de fichiers refusent : on ne teste pas dans le vide
  }
  if (posable) {
    check(!estAssetScanne(root, lien), "apercu refuse : lien symbolique (pourrait pointer hors racine)");
    check(
      !scanAssets(root).assets.some((a) => a.path === lien),
      "scan ignore le lien symbolique (jamais liste)"
    );
  }
  fs.rmSync(cible, { force: true });
}

// ---------- RACINE ABSENTE : disponible=false, pas d'erreur ----------
check(scanAssets(null).disponible === false, "racine null : disponible=false, pas d'exception");
check(
  scanAssets(path.join(root, "nexistepas")).disponible === false,
  "racine inexistante : disponible=false, pas d'exception"
);
check(
  scanAssets(path.join(root, "README.md")).disponible === false,
  "racine = un fichier (pas un dossier) : disponible=false"
);

// ---------- BORNE : tronque DIT, pas de plafond muet ----------
for (let i = 0; i < 8; i++) ecrire(`beaucoup/d${i}.md`, "x");
const rt = scanAssets(root, { max: 3 });
check(rt.tronque === true && rt.assets.length === 3, "borne atteinte : tronque=true, N assets exacts");

fs.rmSync(root, { recursive: true, force: true });

// ---------- LANGAGES (composition, chantier metadonnees derivees) ----------
// C'est l'INVERSE du scan assets : on garde le CODE, poids en BYTES, et on
// EXCLUT les memes dossiers techniques (via le meme walker). La garantie "ne
// compte pas le code des dependances" rougit sous scan-entre-dossier-technique.
{
  const lroot = fs.mkdtempSync(path.join(os.tmpdir(), "langages-"));
  const w = (rel, taille, c = "x") => {
    const abs = path.join(lroot, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, c.repeat(taille));
  };
  w("src/main.ts", 6000);
  w("src/app.tsx", 2000);
  w("src/style.css", 1500);
  w("build.rs", 50); // Rust, < 2% -> bascule dans "Autres"
  w("data/config.json", 9000); // DATA : ignore
  w("README.md", 9000); // PROSE : ignore
  w("node_modules/pkg/dep.js", 100000); // dossier technique : EXCLU
  w(".git/hooks/pre-commit.sh", 5000); // dot-dir : EXCLU

  const L = scanLangages(lroot);
  check(L.disponible === true, "LANG: racine avec code -> disponible");
  const noms = L.langages.map((l) => l.langage);
  check(noms[0] === "TypeScript", "LANG: TypeScript domine au POIDS BYTES (rougit sous scan-entre-dossier-technique)");
  check(
    !noms.includes("JavaScript"),
    "LANG: le code des dependances (node_modules) N'EST PAS compte (rougit sous scan-entre-dossier-technique)"
  );
  check(
    L.total_bytes === 6000 + 2000 + 1500 + 50,
    `LANG: seuls les bytes de CODE comptent, data/prose/deps exclus (total=${L.total_bytes})`
  );
  const somme = L.langages.reduce((s, l) => s + l.pct, 0) + L.autres_pct;
  check(Math.abs(somme - 100) < 0.01, `LANG: la barre somme a 100 (montres + Autres=${L.autres_pct.toFixed(1)})`);
  check(L.autres_pct > 0, "LANG: la queue < 2% (Rust) est AGREGEE dans Autres, jamais masquee en silence");
  check(!noms.includes("Rust"), "LANG: le negligeable (Rust 0.5%) n'est pas montre individuellement");

  // racine sans code reconnu -> disponible=false (pas de barre vide)
  const proseRoot = fs.mkdtempSync(path.join(os.tmpdir(), "prose-"));
  fs.writeFileSync(path.join(proseRoot, "notes.md"), "que de la prose");
  check(scanLangages(proseRoot).disponible === false, "LANG: racine sans code reconnu -> disponible=false");
  check(scanLangages(null).disponible === false, "LANG: racine null -> disponible=false, pas d'exception");

  fs.rmSync(lroot, { recursive: true, force: true });
  fs.rmSync(proseRoot, { recursive: true, force: true });
}

console.log(
  failures === 0
    ? "\nSCAN DOSSIER PROJET : PASS"
    : `\nSCAN DOSSIER PROJET : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
