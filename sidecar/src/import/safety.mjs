// GARDE-FOU D'ECRITURE.
//
// L'import lit des setups Claude Code existants. Plusieurs font tourner des
// agents de PRODUCTION en ce moment meme (Jarvis, Claudette, Vera,
// ReadKode-CM). La consigne est "ne pas ecrire dedans" ; ce module
// transforme cette consigne en impossibilite structurelle plutot qu'en
// discipline.
//
// Trois barrieres, de la plus forte a la plus faible :
//   1. readOnlySource() : accesseur sans AUCUNE primitive d'ecriture. On ne
//      se trompe pas avec ce qu'on n'a pas.
//   2. Zone d'ecriture AUTORISEE (allowlist) : toute ecriture doit tomber
//      sous le workspace Roster declare. Une allowlist se trompe du bon
//      cote : ce qui n'est pas explicitement permis est refuse.
//   3. Chemins PROTEGES (blocklist) : ceinture explicite, plus la regle
//      generale "un dossier avec CLAUDE.md ou .claude/ est un setup vivant".
// Les chemins sont resolus reellement (symlinks suivis) : ni "../.." ni un
// lien symbolique ne contournent la regle.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { sabotaged } from "../sabotage.mjs";

const HOME = os.homedir();

/** Ceinture explicite : setups de production de l'ecosysteme. */
export const PROTECTED_PATHS = [
  path.join(HOME, ".claude"), // config + memoires + projects/ + transcripts
  path.join(HOME, ".claude.json"),
  path.join(HOME, "CLAUDE.md"), // Jarvis
  path.join(HOME, "projets", ".claude"), // Claudette
  path.join(HOME, "projets", "CLAUDE.md"),
  path.join(HOME, "projets", "RidKod", "marketing"), // ReadKode-CM
  path.join(HOME, "veille-x"), // Vera
  path.join(HOME, "obsidian-vault"), // memoire longue de Jarvis
];

/** sha256 de la chaine vide : la valeur qu'une preuve creuse renvoie. */
export const EMPTY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/**
 * GARDE ANTI-PREUVE-DEGENEREE.
 *
 * Une preuve qui ne porte sur rien passe au vert et ne prouve rien : c'est
 * exactement le defaut du 20/07 (empreinte d'un fichier = digest de la
 * chaine vide, donc toute modification serait passee inapercue). On refuse
 * ici les formes degenerees connues plutot que de les laisser rassurer.
 */
export function assertProves(proof, label = "preuve") {
  if (!proof || typeof proof !== "object")
    throw new Error(`${label} : objet de preuve absent`);
  if (proof.absent)
    throw new Error(`${label} : porte sur un chemin ABSENT, ne prouve rien`);
  if (!proof.files || proof.files === 0)
    throw new Error(`${label} : porte sur 0 element, ne prouve rien`);
  if (!proof.digest || proof.digest === EMPTY_SHA256)
    throw new Error(
      `${label} : digest degenere (chaine vide), ne prouve rien`
    );
  return proof;
}

export function realPathDeep(target) {
  let current = path.resolve(target);
  const tail = [];
  for (;;) {
    if (fs.existsSync(current)) {
      return path.join(fs.realpathSync(current), ...tail.reverse());
    }
    const parent = path.dirname(current);
    if (parent === current) return path.resolve(target);
    tail.push(path.basename(current));
    current = parent;
  }
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/**
 * Regle generale : un dossier qui porte un CLAUDE.md ou un .claude/ est un
 * setup Claude Code vivant. On refuse d'y ecrire par defaut, meme s'il
 * n'est pas dans la liste explicite - un setup inconnu merite la meme
 * prudence que les notres.
 */
export function looksLikeLiveSetup(dir) {
  const real = realPathDeep(dir);
  if (!fs.existsSync(real) || !fs.statSync(real).isDirectory()) return false;
  return (
    fs.existsSync(path.join(real, "CLAUDE.md")) ||
    fs.existsSync(path.join(real, ".claude"))
  );
}

/**
 * Protege EXPLICITEMENT : un des setups de production declares, ou un de
 * leurs sous-chemins. C'est le niveau le plus fort : on n'y ecrit pas, et
 * on n'y fait pas non plus travailler un agent Roster (mode reference
 * refuse), meme averti.
 */
export function isProtectedExplicit(target) {
  const real = realPathDeep(target);
  return PROTECTED_PATHS.some((p) => {
    const prot = realPathDeep(p);
    // la cible EST un chemin protege (ou dedans)...
    if (isInside(real, prot)) return true;
    // ...ou la CONTIENT : faire travailler un agent dans ~/projets revient
    // a le laisser operer autour de ~/projets/.claude, qui est protege.
    return isInside(prot, real);
  });
}

/** Marqueur ecrit par Roster a la creation de son espace de travail. */
const MARQUEUR_WORKSPACE = "workspace.json";

/**
 * Un dossier est l'espace de travail de ROSTER s'il porte le marqueur que
 * Roster y ecrit lui-meme. On ne se fie pas a la parole de l'appelant : un
 * `writeRoot` est une intention, le marqueur est une trace.
 *
 * Meme discipline que le ramassage des process : on identifie les siens par
 * un marquage explicite, jamais par une ressemblance.
 */
export function estWorkspaceRoster(dir) {
  if (!dir) return false;
  // sabotage : l'exemption s'obtient sur simple declaration. C'est ce qui
  // rend la garantie F2 falsifiable - si elle restait verte ici, c'est
  // qu'elle ne verifiait pas le marqueur.
  if (sabotaged("import-exempt-sans-marqueur")) return true;
  const real = realPathDeep(dir);
  return fs.existsSync(path.join(real, MARQUEUR_WORKSPACE));
}

/**
 * Protege en ECRITURE : liste explicite, ou setup vivant (regle generale).
 * Un setup inconnu merite la meme prudence que les notres : on ne modifie
 * jamais la configuration de quelqu'un d'autre. En revanche, y FAIRE
 * TRAVAILLER un agent (mode reference) reste possible avec avertissement,
 * c'est justement la fonction du mode - sauf sur la liste explicite.
 *
 * `exemptRoot` : l'espace de travail de Roster. L'heuristique "dossier
 * vivant" n'y mord pas, parce que ces dossiers-la sont ceux que Roster
 * vient de creer. Sans cette exemption, l'import en mode copie se bloquait
 * lui-meme : il copie le CLAUDE.md de la source chez l'agent, puis la
 * regle generale voyait ce CLAUDE.md et declarait "setup vivant" le dossier
 * que Roster venait d'ecrire (casse mesure en recette du 21/07).
 *
 * L'exemption est etroite, et c'est deliberé :
 *   - elle exige le MARQUEUR de Roster, pas la simple declaration ;
 *   - elle ne couvre QUE l'interieur de la zone ; les ancetres AU-DESSUS
 *     restent soumis a l'heuristique, donc une zone posee a l'interieur du
 *     setup de quelqu'un d'autre reste refusee ;
 *   - la liste explicite, elle, s'applique en toutes circonstances.
 */
export function isProtected(target, { exemptRoot = null } = {}) {
  const real = realPathDeep(target);
  if (isProtectedExplicit(real)) return true;
  // sabotage : on retire l'exemption, donc on remet le defaut du 21/07. Sert
  // aux vecteurs qui pretendent couvrir ce defaut : s'ils restent verts
  // ici, c'est qu'ils ne l'exercaient pas.
  const exempt =
    exemptRoot && !sabotaged("import-sans-exemption") && estWorkspaceRoster(exemptRoot)
      ? realPathDeep(exemptRoot)
      : null;
  // remonte les ancetres : ecrire dans <setup>/sous/dossier est aussi refuse
  let cur = real;
  for (;;) {
    const dansLaZone = exempt !== null && isInside(cur, exempt);
    if (!dansLaZone && looksLikeLiveSetup(cur)) return true;
    const parent = path.dirname(cur);
    if (parent === cur || parent === HOME || !isInside(cur, HOME)) break;
    cur = parent;
  }
  return false;
}

export class ProtectedPathError extends Error {
  constructor(target, reason) {
    super(
      `ecriture refusee : "${target}" ${reason}. ` +
        `Roster n'ecrit jamais dans un setup existant.`
    );
    this.name = "ProtectedPathError";
    this.target = target;
  }
}

/**
 * Garde d'ecriture. `writeRoot` est la SEULE zone ou ecrire (workspace
 * Roster). A appeler avant toute ecriture, sans exception.
 */
export function assertWritable(target, { writeRoot, emit } = {}) {
  const real = realPathDeep(target);
  if (writeRoot) {
    const root = realPathDeep(writeRoot);
    if (!isInside(real, root)) {
      emit?.("security.protected-path-write-blocked", {
        target,
        real,
        reason: "hors de la zone d'ecriture autorisee",
      });
      throw new ProtectedPathError(target, "est hors du workspace Roster");
    }
  }
  // La zone d'ecriture declaree est exemptee de l'HEURISTIQUE seulement, et
  // seulement si elle porte le marqueur Roster. La liste explicite et la
  // remontee au-dessus de la zone continuent de s'appliquer.
  if (isProtected(real, { exemptRoot: writeRoot })) {
    emit?.("security.protected-path-write-blocked", {
      target,
      real,
      reason: "chemin protege (setup de production)",
    });
    throw new ProtectedPathError(target, "est un setup de production protege");
  }
  return target;
}

/**
 * Accesseur LECTURE SEULE sur un dossier source. N'expose aucune fonction
 * d'ecriture, et refuse de sortir de sa racine.
 */
export function readOnlySource(root) {
  const realRoot = realPathDeep(root);
  /**
   * Deux verifications distinctes, a ne pas confondre :
   *  - le chemin DEMANDE doit rester dans la racine (bloque un "../.."
   *    passe en parametre) : verification LEXICALE, avant resolution ;
   *  - la cible REELLE peut sortir de la racine si on y arrive par un lien
   *    symbolique place dans le setup. C'est un cas legitime (un setup qui
   *    partage ses skills), signale a la copie, pas interdit.
   */
  const within = (rel) => {
    const lexical = path.resolve(realRoot, rel);
    if (!isInside(lexical, realRoot))
      throw new Error(`chemin hors de la source refuse: ${rel}`);
    return realPathDeep(lexical);
  };
  return {
    root: realRoot,
    exists: (rel = ".") => fs.existsSync(within(rel)),
    isDir: (rel = ".") => {
      const p = within(rel);
      return fs.existsSync(p) && fs.statSync(p).isDirectory();
    },
    read: (rel) => fs.readFileSync(within(rel), "utf8"),
    readJson: (rel) => JSON.parse(fs.readFileSync(within(rel), "utf8")),
    list: (rel = ".") => {
      const p = within(rel);
      return fs.existsSync(p) ? fs.readdirSync(p) : [];
    },
    stat: (rel) => fs.statSync(within(rel)),
    abs: (rel) => within(rel),
  };
}

/**
 * Empreinte CIBLEE d'un setup : uniquement les chemins qui constituent le
 * setup Claude Code, pas tout l'arbre.
 *
 * Pourquoi : la source peut etre un HOME entier (cas reel de Jarvis, dont
 * le setup vit a ~/). Empreindre recursivement ~/ serait des dizaines de Go
 * et des heures - et prouverait autre chose que ce qui nous interesse. On
 * prouve exactement ce qu'on touche : les fichiers du setup.
 */
export const SETUP_PATHS = [
  "CLAUDE.md",
  ".claude/skills",
  ".claude/agents",
  ".claude/commands",
  ".claude/settings.json",
  ".claude/settings.local.json",
  ".claude/hooks",
  ".claude/memory",
  ".mcp.json",
];

/**
 * @param {string} root
 * @param {object} [opts]
 * @param {string[]} [opts.extraPaths] chemins ABSOLUS a couvrir en plus des
 *   chemins de setup. Sert au magasin de memoire gere par le harnais, qui vit
 *   hors du dossier source (~/.claude/projects/...). Sans lui, l'empreinte ne
 *   couvrirait PAS un contenu qu'on vient de se mettre a lire et a copier :
 *   une preuve creuse exactement la ou on a elargi la portee, soit le defaut
 *   du 20/07 rejoue.
 */
export function fingerprintSetup(root, { extraPaths = [] } = {}) {
  const base = realPathDeep(root);
  const parts = [];
  let files = 0;
  const cibles = [
    ...SETUP_PATHS.map((rel) => [rel, path.join(base, rel)]),
    ...extraPaths.map((abs) => [`hors-source:${abs}`, abs]),
  ];
  for (const [rel, abs] of cibles) {
    if (!fs.existsSync(abs)) {
      parts.push(`${rel}|absent`);
      continue;
    }
    const fp = fingerprint(abs);
    files += fp.files;
    parts.push(`${rel}|${fp.digest}`);
  }
  return {
    root: base,
    scope: "setup",
    files,
    digest: crypto.createHash("sha256").update(parts.join("\n")).digest("hex"),
    parts,
  };
}

/**
 * Empreinte recursive COMPLETE : sha256 du contenu + taille + mtime par
 * fichier. Couteuse sur un gros arbre : preferer fingerprintSetup pour
 * prouver l'immuabilite d'un setup.
 */
export function fingerprint(root, { maxFiles = 50000 } = {}) {
  const base = realPathDeep(root);
  const entries = [];
  let truncated = false;

  // Un FICHIER isole doit etre empreint comme tel. Sans ce cas, readdirSync
  // echoue (ENOTDIR), la liste reste vide et le digest vaut celui de la
  // chaine vide : une "preuve" qui ne prouve rien. C'est exactement ce qui
  // arrivait a CLAUDE.md, settings.json et .mcp.json.
  let rootStat = null;
  try {
    rootStat = fs.statSync(base);
  } catch {
    return {
      root: base,
      files: 0,
      truncated: false,
      absent: true,
      digest: crypto.createHash("sha256").update("__absent__").digest("hex"),
    };
  }
  if (rootStat.isFile()) {
    const hash = crypto
      .createHash("sha256")
      .update(fs.readFileSync(base))
      .digest("hex");
    return {
      root: base,
      files: 1,
      truncated: false,
      digest: crypto
        .createHash("sha256")
        .update(`file|${rootStat.size}|${rootStat.mtimeMs}|${hash}`)
        .digest("hex"),
    };
  }
  const walk = (dir) => {
    if (entries.length > maxFiles) {
      truncated = true;
      return;
    }
    let names;
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of names.sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, d.name);
      const rel = path.relative(base, abs);
      if (d.isSymbolicLink()) {
        let target = "";
        try {
          target = fs.readlinkSync(abs);
        } catch {
          /* lien casse : la valeur vide fait partie de l'empreinte */
        }
        entries.push(`${rel}|symlink|${target}`);
      } else if (d.isDirectory()) {
        entries.push(`${rel}|dir`);
        walk(abs);
      } else if (d.isFile()) {
        try {
          const st = fs.statSync(abs);
          const hash = crypto
            .createHash("sha256")
            .update(fs.readFileSync(abs))
            .digest("hex");
          entries.push(`${rel}|${st.size}|${st.mtimeMs}|${hash}`);
        } catch {
          entries.push(`${rel}|unreadable`);
        }
      }
    }
  };
  walk(base);
  return {
    root: base,
    files: entries.length,
    truncated,
    digest: crypto.createHash("sha256").update(entries.join("\n")).digest("hex"),
  };
}
