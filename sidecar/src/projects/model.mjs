// Modele projet sur disque. "L'app est une vue sur des fichiers" :
// tout est lisible et versionnable sans Roster.
//
// projects/<slug>/
//   project.json      nom, depots lies, liens externes, dates
//   vision.md         saisi (ou propose par un agent, valide d'un clic)
//   chantiers.json    saisi, gros grain
//   decisions.jsonl   append-only
//   assets/           copies des livrables venus d'ailleurs
//   assets.jsonl      origine de chaque asset (agent, ordre, date)
//   digest.json       CACHE PUR : sa suppression ne perd rien

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function projectDir(workspaceDir, slug) {
  return path.join(workspaceDir, "projects", slug);
}

/**
 * Developpe le prefixe ~/ d'un chemin de depot. La saisie humaine la plus
 * naturelle est "~/projets/x" ; sans ce developpement, le lien etait MORT
 * en silence (git cherchait un dossier litteralement nomme "~") - recette
 * du 22/07, les deux projets de Matteo. Le moteur connait la machine :
 * c'est SA frontiere, pas celle de l'ecran.
 */
function expandTilde(p) {
  if (typeof p !== "string") return p;
  if (p === "~") return os.homedir();
  if (p.startsWith("~/")) return path.join(os.homedir(), p.slice(2));
  return p;
}

export function ensureProject(workspaceDir, slug, { name, repos, links, description } = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? ""))
    throw new Error(`slug de projet invalide: ${slug}`);
  const dir = projectDir(workspaceDir, slug);
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  const pf = path.join(dir, "project.json");
  if (!fs.existsSync(pf)) {
    fs.writeFileSync(
      pf,
      JSON.stringify(
        {
          slug,
          name: name ?? slug,
          // DESCRIPTION : une phrase, pour la vitrine des projets. Elle est
          // ecrite par l'agent d'intendance, qui vient de lire le dossier -
          // c'est lui qui sait de quoi il s'agit, pas l'utilisateur qui
          // remplit un formulaire avant d'avoir regarde.
          //
          // Vide plutot qu'inventee : une carte sans description est une
          // carte qui manque d'information, une carte avec une description
          // fabriquee est une carte qui ment.
          description: description ?? "",
          repos: (repos ?? []).map(expandTilde),
          links: links ?? {},
          created: new Date().toISOString(),
          archived: false,
        },
        null,
        2
      ) + "\n"
    );
  } else if (name || repos || links || description !== undefined) {
    const cur = readProject(workspaceDir, slug);
    fs.writeFileSync(
      pf,
      JSON.stringify(
        {
          ...cur,
          ...(name ? { name } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(repos ? { repos: repos.map(expandTilde) } : {}),
          ...(links ? { links: { ...cur.links, ...links } } : {}),
        },
        null,
        2
      ) + "\n"
    );
  }
  for (const [f, init] of [
    ["vision.md", ""],
    ["chantiers.json", JSON.stringify({ chantiers: [] }, null, 2) + "\n"],
    ["decisions.jsonl", ""],
    ["assets.jsonl", ""],
  ]) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) fs.writeFileSync(p, init);
  }
  return readProject(workspaceDir, slug);
}

export function readProject(workspaceDir, slug) {
  const p = path.join(projectDir(workspaceDir, slug), "project.json");
  if (!fs.existsSync(p)) throw new Error(`projet inconnu: ${slug}`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function listProjects(workspaceDir) {
  const dir = path.join(workspaceDir, "projects");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((s) => fs.existsSync(path.join(dir, s, "project.json")))
    .map((s) => ({ ...readProject(workspaceDir, s), logo: logoDe(workspaceDir, s) }));
}

/**
 * LE LOGO D'UN PROJET, s'il en a un.
 *
 * Il n'y a PAS de champ "logo" a remplir : c'est un asset comme les autres,
 * repere par son libelle ou son nom de fichier. Un champ de plus serait un
 * champ de plus a saisir, alors que l'agent d'intendance attache deja les
 * images qu'il trouve - c'est a lui de nommer celle qui est le logo.
 *
 * On garde le `kind` a l'extension et on ne le detourne PAS en "logo" :
 * `previewAsset` s'en sert pour decider du type MIME, et un kind "logo" ferait
 * echouer l'apercu de l'image qu'on cherche justement a montrer.
 *
 * Rend null quand il n'y en a pas. La carte tombe alors sur une illustration
 * generee - une vitrine sans image serait une grille de rectangles vides.
 */
function logoDe(workspaceDir, slug) {
  try {
    const entrees = readJsonl(path.join(projectDir(workspaceDir, slug), "assets.jsonl"));
    const image = /^(png|jpg|jpeg|webp|gif|svg)$/i;
    const trouve = entrees.find(
      (e) =>
        image.test(String(e.kind ?? "")) &&
        /logo|marque|icone/i.test(`${e.label ?? ""} ${path.basename(e.path ?? "")}`),
    );
    return trouve && fs.existsSync(trouve.path) ? trouve.path : null;
  } catch {
    // Un projet dont les assets sont illisibles garde sa carte : on perd
    // l'image, pas le projet.
    return null;
  }
}

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export function appendJsonl(file, obj) {
  fs.appendFileSync(file, JSON.stringify(obj) + "\n");
}
