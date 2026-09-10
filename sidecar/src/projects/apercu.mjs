// APERCU LEGER + OCTETS + OUVERTURE NATIVE d'un asset (ordre 2026-09-10-1435).
//
// Trois verbes ADDITIFS. `readAsset` (preview.mjs) n'est PAS touche, et ce
// n'est pas une precaution de style : `project.asset.write` exige un `baseHash`
// et le compare a l'empreinte du disque (write.mjs:65-74) ; ce baseHash vient du
// `hash` que readAsset rend. Si readAsset s'etait vu ajouter un mode "office"
// rendant du texte EXTRAIT accompagne du hash des octets BRUTS, alors un
// aller-retour lecture -> edition -> ecriture aurait ecrase le .docx binaire par
// du texte plat EN PASSANT le controle de conflit, puisque le hash aurait
// toujours correspondu au disque. Corruption silencieuse d'un document. Les
// verbes ci-dessous ne rendent donc JAMAIS de champ `hash` : rien de ce qu'ils
// produisent ne peut etre repris pour une ecriture.
//
// LA GARDE reste la meme que l'apercu et la lecture : `estAssetScanne`, la regle
// EXACTE du scan verifiee point par point, pas un prefixe de dossier.
//
// FALSIFICATION (regle 9), quatre leviers :
//   asset-apercu-unguarded    la liste blanche saute sur l'apercu leger
//   asset-bytes-unguarded     la liste blanche saute sur la lecture d'octets
//   asset-bytes-sans-plafond  le plafond d'octets saute
//   open-chemin-non-traduit   le verbe d'ouverture rend le chemin POSIX

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { unzipSync, strFromU8 } from "fflate";
import { readProject, racineProjet } from "./model.mjs";
import { cheminScannable, estAssetScanne } from "./scan.mjs";
import { sabotaged } from "../sabotage.mjs";

// Plafond de la lecture d'octets. L'apercu-vignette plafonne a 512 Ko
// (preview.mjs:30) et ce plafond reste INTACT : il sert des dizaines de
// vignettes a la fois. Ici on sert UN document ouvert en grand, a la demande -
// d'ou un plafond plus haut. 16 Mo bruts font ~21 Mo de base64 sur le pont, en
// dessous des 64 Mo que le magasin d'images detient deja (image-store.mjs:19).
const MAX_OCTETS = 16 * 1024 * 1024;

// Ce qui se rend en texte tel quel. Sur-ensemble volontaire des TEXT_KINDS de
// preview.mjs : le code d'un projet n'est pas un ASSET (le scan ne le surface
// pas, la garde le refuse donc en amont), mais un .csv ou un .json le sont.
const KINDS_TEXTE = new Set([
  "md", "txt", "csv", "json", "log", "yml", "yaml", "diff", "patch", "xml", "ini", "toml",
]);

// Ce dont on rend les octets : le navigateur sait les afficher lui-meme.
const KINDS_OCTETS = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp", "svg"]);

const MIME = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

// Les trois formats Office sont TOUS des ZIP d'XML (OOXML) : un seul dezippeur
// les couvre. Mesure du 10/09/2026 sur les fichiers reels de Matteo, avec fflate
// seul (1 Mo sur disque) : CV.docx 18 Ko en 6 ms, Memoire V8.docx 1199 Ko en
// 42 ms, Allergene.xlsx 57 Ko en 4 ms, soutenance-deck-v3.pptx 465 Ko en 40 ms
// (17 slides). C'est ce qui a ecarte mammoth (10 Mo, docx seul) et SheetJS
// (24 Mo, xlsx seul, et deux advisories HIGH - GHSA-4r6h-8v6p-xvw6 prototype
// pollution, GHSA-5pgg-2g8v-p4x9 ReDoS - sans voie de correctif, npm etant fige
// en 0.18.5 depuis la migration de SheetJS sur son propre CDN).
const PARTIES_OOXML = {
  docx: (f) => (f["word/document.xml"] ? ["word/document.xml"] : []),
  pptx: (f) =>
    Object.keys(f)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => numeroSlide(a) - numeroSlide(b)),
  // xlsx : TEXTE BRUT, decision Matteo du 10/09. Pas de parseur de grille - une
  // grille fidele demande de resoudre les references de cellules ET les chaines
  // partagees, et ma sonde en expressions regulieres a rendu des colonnes
  // DECALEES sur le fichier reel (Allergene.xlsx). Un apercu leger faux serait
  // pire que pas d'apercu ; le texte brut, lui, etait juste.
  xlsx: (f) => (f["xl/sharedStrings.xml"] ? ["xl/sharedStrings.xml"] : []),
};

const numeroSlide = (p) => Number(p.match(/slide(\d+)\.xml$/)?.[1] ?? 0);

/** Texte d'une partie XML OOXML. Les fins de paragraphe (w:p pour Word, a:p pour
 *  PowerPoint) et les chaines partagees (si pour Excel) deviennent des sauts de
 *  ligne AVANT que les balises tombent - sinon tout le document se colle en un
 *  seul bloc illisible. */
function texteOoxml(xml) {
  return xml
    .replace(/<\/w:p>|<\/a:p>|<\/si>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Garde commune aux trois verbes. Rend {abs} si le chemin est un asset du
 *  projet, ou {refus} decrivant pourquoi. Le cas GRACIEUX (emplacement valide
 *  mais fichier disparu depuis le scan) n'est pas un refus : c'est une absence,
 *  et on la dit. */
function garde(workspaceDir, slug, target, levier) {
  const racine = racineProjet(readProject(workspaceDir, slug));
  const abs = path.resolve(String(target ?? ""));
  if (cheminScannable(racine, abs) && !fs.existsSync(abs)) {
    return { manquant: { mode: "none", missing: true, reason: "fichier introuvable" } };
  }
  if (!estAssetScanne(racine, abs) && !sabotaged(levier)) {
    return { refus: "ce chemin n'est pas un asset de ce projet" };
  }
  return { abs };
}

/**
 * APERCU LEGER, lecture seule. Assume de n'etre PAS fidele : on rend le TEXTE
 * d'un document Office, pas sa mise en page. C'est le choix de Matteo (YAGNI sur
 * le rendu fidele), et il est dit a l'ecran plutot que maquille.
 *
 * Ne rend jamais de `hash` : voir l'en-tete de ce fichier.
 */
export function apercuAsset(workspaceDir, slug, target) {
  const g = garde(workspaceDir, slug, target, "asset-apercu-unguarded");
  if (g.manquant) return g.manquant;
  if (g.refus) throw new Error(`apercu refuse : ${g.refus}`);
  const abs = g.abs;

  const kind = path.extname(abs).replace(".", "").toLowerCase();
  const size = fs.statSync(abs).size;

  if (KINDS_TEXTE.has(kind)) {
    return { mode: "texte", kind, size, texte: fs.readFileSync(abs, "utf8") };
  }

  if (PARTIES_OOXML[kind]) {
    const fichiers = unzipSync(new Uint8Array(fs.readFileSync(abs)));
    const parties = PARTIES_OOXML[kind](fichiers);
    // Un OOXML dont la partie attendue manque n'est pas un apercu vide : c'est un
    // fichier qu'on n'a pas su lire, et on le DIT. Rendre `texte: ""` ferait
    // passer un echec pour un document vide - la forme degeneree silencieuse que
    // la regle 9 interdit.
    if (parties.length === 0) {
      return { mode: "none", kind, size, reason: "document illisible (partie OOXML absente)" };
    }
    const texte = parties.map((p) => texteOoxml(strFromU8(fichiers[p]))).join("\n\n").trim();
    if (texte === "") {
      return { mode: "none", kind, size, reason: "document sans texte extractible" };
    }
    return { mode: "office", kind, size, texte, parties: parties.length };
  }

  // Type sans apercu : on l'assume, on n'invente rien. L'ecran proposera le
  // bouton d'ouverture native, qui lui sait tout ouvrir.
  return { mode: "none", kind, size, reason: "type sans apercu" };
}

/**
 * OCTETS d'un asset, en base64, BORNES. Sert le pdf et les images en grand -
 * ce que le navigateur sait afficher lui-meme.
 *
 * Ne rend jamais de `hash` : voir l'en-tete de ce fichier.
 */
export function bytesAsset(workspaceDir, slug, target) {
  const g = garde(workspaceDir, slug, target, "asset-bytes-unguarded");
  if (g.manquant) return g.manquant;
  if (g.refus) throw new Error(`lecture d'octets refusee : ${g.refus}`);
  const abs = g.abs;

  const kind = path.extname(abs).replace(".", "").toLowerCase();
  const size = fs.statSync(abs).size;

  if (!KINDS_OCTETS.has(kind)) {
    return { mode: "none", kind, size, reason: "type dont les octets ne servent a rien a l'ecran" };
  }
  // Le plafond DIT pourquoi il n'y a pas de rendu, il ne rend pas un contenu
  // tronque : un pdf coupe au milieu ne s'ouvre pas, il se corrompt.
  if (size > MAX_OCTETS && !sabotaged("asset-bytes-sans-plafond")) {
    return { mode: "none", kind, size, too_large: true, reason: "fichier trop lourd pour l'apercu" };
  }
  return {
    mode: "octets",
    kind,
    size,
    mime: MIME[kind] ?? "application/octet-stream",
    base64: fs.readFileSync(abs).toString("base64"),
  };
}

/**
 * LE CHEMIN A OUVRIR dans l'application du systeme. Ce verbe n'ouvre RIEN : le
 * bureau est du cote de l'application, pas du moteur. Il rend le chemin sous la
 * forme que l'hote sait resoudre, et c'est l'ecran qui appelle openPath.
 *
 * POURQUOI CETTE TRADUCTION EXISTE (mesure du 10/09/2026, ordre 2026-09-10-1435).
 * En build Windows, le moteur tourne dans WSL et rend des chemins POSIX, alors
 * qu'openPath s'execute cote Windows. Or `tauri_plugin_opener::open_path` fait
 * un `metadata()` AVANT tout (open.rs:54-59) : avec le repertoire courant de
 * berlioz.exe (C:\Users\...), "/home/matteo_linux/x.pdf" se resout en
 * "C:\home\matteo_linux\x.pdf", qui n'existe pas -> Err, et RIEN ne s'ouvre.
 * Mesure, meme run, meme fichier : chemin POSIX -> aucune fenetre ; chemin
 * traduit \\wsl.localhost\Ubuntu\... -> la fenetre s'ouvre (temoin positif).
 *
 * `wslpath -w` fait les DEUX cas correctement, et c'est pour cela qu'on ne code
 * pas le prefixe en dur : un fichier sous /mnt/c rend "C:\..." (le disque
 * Windows en direct) et non un detour par le partage reseau.
 *
 * PAS DE REPLI SILENCIEUX. `cheminWindows()` de poste/pont-windows.mjs:29-35
 * fait `catch { return p }` : recopie ici, ce repli rendrait le chemin POSIX a
 * openPath, c'est-a-dire EXACTEMENT le defaut qu'on repare, et il serait de
 * nouveau muet. Ce verbe rend donc `{ ok: false, raison }` quand il n'a pas su
 * traduire, et l'ecran le dit.
 *
 * FALSIFICATION : sous `open-chemin-non-traduit`, la traduction est court-
 * circuitee et le chemin POSIX est rendu tel quel - le vecteur doit rougir.
 */
export function cheminOuverture(workspaceDir, slug, target) {
  const g = garde(workspaceDir, slug, target, "asset-open-unguarded");
  if (g.manquant) return { ok: false, raison: "fichier introuvable" };
  if (g.refus) throw new Error(`ouverture refusee : ${g.refus}`);
  const abs = g.abs;

  // Hors Windows, l'hote ouvre des chemins POSIX : il n'y a rien a traduire, et
  // c'est une reponse legitime, pas un echec.
  if (!hoteWindows()) return { ok: true, chemin: abs, traduit: false };

  if (sabotaged("open-chemin-non-traduit")) return { ok: true, chemin: abs, traduit: true };

  try {
    const win = execFileSync("wslpath", ["-w", abs], { encoding: "utf8" }).trim();
    // Une traduction qui rend du vide, ou qui rend le chemin POSIX inchange, n'a
    // pas traduit : la laisser passer redonnerait a openPath le chemin qui
    // n'ouvre rien. On la refuse au lieu de la croire sur parole.
    if (win === "" || win === abs) {
      return { ok: false, raison: "traduction du chemin sans effet" };
    }
    return { ok: true, chemin: win, traduit: true };
  } catch (e) {
    return { ok: false, raison: `traduction du chemin impossible : ${String(e?.message ?? e).slice(0, 120)}` };
  }
}

/** L'app tourne-t-elle au-dessus de Windows ? Le moteur est TOUJOURS sous Linux
 *  (il est lance par `wsl.exe`), donc `process.platform` ne repond pas a la
 *  question. Le temoin est la presence de l'interop WSL, qui est exactement ce
 *  qui rend `wslpath` utile ET ce qui fait qu'openPath s'executera cote
 *  Windows. Surchargeable pour les tests (les deux sens, cf. regle 9). */
function hoteWindows() {
  const forced = process.env.ROSTER_HOTE_WINDOWS;
  if (forced === "1") return true;
  if (forced === "0") return false;
  return fs.existsSync("/proc/sys/fs/binfmt_misc/WSLInterop") || fs.existsSync("/run/WSL");
}

export const _internals = { MAX_OCTETS, texteOoxml, hoteWindows };
