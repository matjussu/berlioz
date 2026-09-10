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
// L'OUVERTURE NATIVE A CHANGE DE COTE le 10/09 (ordre 2026-09-10-1908, apres la
// recette Windows) : c'est LE MOTEUR qui ouvre, plus l'ecran. Le detail et les
// mesures sont sur `ouvrirAssetNatif` plus bas ; en deux lignes, le scope du
// plugin Tauri refusait les chemins UNC de WSL et ne savait pas exprimer « les
// racines de projets ». Ici la borne est `estAssetScanne`, donc les racines
// REELLES.
//
// FALSIFICATION (regle 9), six leviers :
//   asset-apercu-unguarded    la liste blanche saute sur l'apercu leger
//   asset-bytes-unguarded     la liste blanche saute sur la lecture d'octets
//   asset-bytes-sans-plafond  le plafond d'octets saute
//   asset-open-unguarded      la borne de l'ouverture saute
//   open-chemin-non-traduit   le chemin POSIX part tel quel a l'hote
//   open-chemin-concatene     le chemin repasse par une ligne de commande

import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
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
 * OUVRIR L'ASSET DANS L'APPLICATION DU SYSTEME. C'est LE MOTEUR qui ouvre.
 *
 * POURQUOI LE MOTEUR ET NON L'ECRAN (arbitrage Jarvis du 10/09/2026, ordre
 * 2026-09-10-1908, apres la recette Windows du lot precedent).
 *
 * Le premier jet laissait l'ecran appeler `openPath` du plugin Tauri. Mesure de
 * la recette : « Not allowed to open path \\wsl.localhost\... » - le chemin
 * etait bien traduit, c'est la porte d'apres qui fermait. Cause, dans
 * tauri-plugin-opener 2.5.4 (scope.rs:126-140) :
 *
 *     fs_scope.is_allowed(path) && self.allowed.iter().any(|e| e.matches_path_program(with))
 *
 * `self.allowed` est la liste des entrees de SCOPE ; `"opener:allow-open-path"`
 * en chaine nue accorde la commande sans declarer une seule entree, donc la
 * liste est vide et `.any()` rend false.
 *
 * ET LE CORRECTIF EVIDENT N'AURAIT PAS TENU. Tauri canonicalise le chemin avant
 * de comparer (tauri-2.11.5, scope/fs.rs:420), ce qui donne sous Windows -
 * mesure du 10/09 par `GetFinalPathNameByHandleW`, l'API que `canonicalize`
 * utilise, controle positif inclus - `\\?\UNC\wsl.localhost\Ubuntu\home\...`.
 * Le chemin CONFIGURE, lui, n'est pas canonicalise (fs.rs:200-204), et le
 * rattrapage de `push_pattern` ne couvre que `Prefix::VerbatimDisk`
 * (fs.rs:116-122, « _ => false, // Other kinds of UNC paths »). Un scope UNC ne
 * matcherait donc jamais, et il echouerait EN SILENCE - le defaut meme qu'on
 * repare.
 *
 * D'ou ce verbe. La borne n'est plus un glob statique ecrit dans le .exe, c'est
 * `estAssetScanne` : la regle EXACTE du scan, donc les racines de projets
 * REELLES, qui changent quand Matteo en change. Un scope statique ne sait pas
 * exprimer cela ; il aurait fallu ouvrir tout le home WSL, et coder en dur le
 * nom de distro et d'utilisateur.
 *
 * LE CHEMIN NE TOUCHE JAMAIS UNE LIGNE DE COMMANDE. Il part par une VARIABLE
 * D'ENVIRONNEMENT (`OPEN_RS_TARGET`), lue par `Start-Process` - c'est
 * exactement ce que fait la crate `open` 5.4.0 (windows.rs:76-81), et c'est ce
 * qui empeche un nom de fichier de se faire passer pour des arguments.
 *
 * MESURE QUI FONDE LE CHOIX (10/09/2026) : cette commande exacte, sur un chemin
 * UNC, a REELLEMENT ouvert un pdf (fenetre Chrome) et un txt (Bloc-notes),
 * temoin d'inventaire de fenetres a l'appui, baseline relevee avant.
 *
 * ON N'ATTEND PAS LA FIN DU PROCESS : `Start-Process` rend la main des que
 * l'application est lancee, et le code de sortie de PowerShell ne dit RIEN de
 * l'ouverture (il rend 0 meme en echec, /verifier-wsl geste 4). Ce verbe rend
 * donc « la commande est partie », et le seul temoin d'ouverture reelle reste
 * l'inventaire des fenetres cote Windows.
 *
 * FALSIFICATION : `asset-open-unguarded` (la borne saute),
 * `open-chemin-non-traduit` (le chemin POSIX part tel quel),
 * `open-chemin-concatene` (le chemin repasse par une ligne de commande).
 */
export function ouvrirAssetNatif(workspaceDir, slug, target, { spawnFn } = {}) {
  const g = garde(workspaceDir, slug, target, "asset-open-unguarded");
  if (g.manquant) return { ok: false, raison: "fichier introuvable" };
  if (g.refus) throw new Error(`ouverture refusee : ${g.refus}`);
  const abs = g.abs;

  // Hors Windows, l'hote ouvre des chemins POSIX : rien a traduire, et c'est
  // une reponse legitime, pas un echec.
  const surWindows = hoteWindows();
  let cible = abs;

  if (surWindows && !sabotaged("open-chemin-non-traduit")) {
    try {
      const win = execFileSync("wslpath", ["-w", abs], { encoding: "utf8" }).trim();
      // Une traduction qui rend du vide, ou le chemin POSIX inchange, n'a pas
      // traduit. PAS DE REPLI SILENCIEUX : `cheminWindows()` de
      // poste/pont-windows.mjs:29-35 fait `catch { return p }` ; recopie ici, ce
      // repli lancerait l'ouverture sur un chemin qui n'ouvre rien, sans un mot.
      if (win === "" || win === abs) return { ok: false, raison: "traduction du chemin sans effet" };
      cible = win;
    } catch (e) {
      return {
        ok: false,
        raison: `traduction du chemin impossible : ${String(e?.message ?? e).slice(0, 120)}`,
      };
    }
  }

  return lancerOuverture(cible, surWindows, spawnFn);
}

/**
 * Le lancement lui-meme, isole pour deux raisons.
 *
 * 1. Le levier `open-chemin-concatene` a besoin d'un point precis ou mordre.
 * 2. `spawnFn` est INJECTABLE, comme dans poste/pont-windows.mjs : la suite se
 *    mesure A SEC, sans ouvrir la moindre fenetre sur le bureau de Matteo. La
 *    doublure ne porte AUCUNE garantie - elle sert a LIRE ce qui serait lance
 *    (argv et environnement), et c'est justement ce qu'on veut prouver : que le
 *    chemin est dans l'environnement et JAMAIS dans argv. L'ouverture reelle,
 *    elle, ne se prouve que par le temoin d'inventaire de fenetres cote Windows.
 */
function lancerOuverture(cible, surWindows, spawnFn) {
  const lancer = spawnFn ?? spawn;
  try {
    if (!surWindows) {
      // Bureau Linux : xdg-open, meme discipline (chemin en ARGUMENT).
      const enfant = lancer("xdg-open", [cible], { stdio: "ignore", detached: true });
      enfant?.unref?.();
      return { ok: true, lance: true, chemin: cible, traduit: false };
    }

    if (sabotaged("open-chemin-concatene")) {
      // LE DEFAUT QU'ON REFUSE : le chemin entre dans la LIGNE DE COMMANDE. Un
      // nom de fichier portant une apostrophe ou un point-virgule cesse alors
      // d'etre une donnee et devient de la commande.
      lancer(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", `Start-Process -FilePath '${cible}'`],
        { stdio: "ignore", detached: true },
      )?.unref?.();
      return { ok: true, lance: true, chemin: cible, traduit: true };
    }

    // LA FORME SAINE : le chemin voyage par l'ENVIRONNEMENT, jamais par la
    // ligne de commande. Copie de ce que fait la crate `open` (windows.rs:76-81).
    const enfant = lancer(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath $env:OPEN_RS_TARGET"],
      { stdio: "ignore", detached: true, env: { ...process.env, OPEN_RS_TARGET: cible } },
    );
    enfant?.unref?.();
    return { ok: true, lance: true, chemin: cible, traduit: true };
  } catch (e) {
    return { ok: false, raison: `lancement impossible : ${String(e?.message ?? e).slice(0, 120)}` };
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

/** Les types Office dont on sait extraire du texte. Expose pour que la VIGNETTE
 *  (preview.mjs) reconnaisse les memes, sans redire la liste - deux listes du
 *  meme ensemble finissent par diverger. */
export const KINDS_OOXML = new Set(Object.keys(PARTIES_OOXML));

/**
 * TEXTE D'UN DOCUMENT OFFICE, pour qui n'a pas besoin du verbe complet.
 *
 * Sert la VIGNETTE des cartes d'asset (ordre 2026-09-10-1908, defaut 2). Ce
 * n'etait PAS une regression : mesure du 10/09, meme decor rejoue sur 0fb3459 et
 * sur 4beec75, docx/pptx/pdf rendaient une pastille seule des DEUX cotes, et
 * `git diff` sur preview.mjs entre les deux est vide. C'est donc une ADDITION :
 * ces types n'ont jamais eu de vignette, ils en ont une maintenant.
 *
 * Rend `null` quand il n'y a rien a extraire - jamais une chaine vide, qui
 * ferait passer un echec de lecture pour un document vide.
 */
export function texteOffice(abs, kind) {
  const parties = PARTIES_OOXML[kind];
  if (!parties) return null;
  try {
    const fichiers = unzipSync(new Uint8Array(fs.readFileSync(abs)));
    const noms = parties(fichiers);
    if (noms.length === 0) return null;
    const texte = noms.map((p) => texteOoxml(strFromU8(fichiers[p]))).join("\n\n").trim();
    return texte === "" ? null : texte;
  } catch {
    // Un OOXML illisible n'a pas de vignette. La carte retombe sur sa pastille
    // de type, ce qui est exactement ce qu'elle faisait avant cette addition.
    return null;
  }
}

export const _internals = { MAX_OCTETS, texteOoxml, hoteWindows, lancerOuverture };
