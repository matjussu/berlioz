// Modele projet sur disque. "L'app est une vue sur des fichiers" :
// tout est lisible et versionnable sans Roster.
//
// projects/<slug>/
//   project.json      nom, depots lies, racine a scanner, liens externes, dates
//   vision.md         saisi (ou propose par un agent, valide d'un clic)
//   chantiers.json    saisi, gros grain
//   decisions.jsonl   append-only
//   digest.json       CACHE PUR : sa suppression ne perd rien
//
// LES ASSETS NE SONT PLUS CURES ICI (chantier reflet-du-dossier, 27/08). Ils
// sont DECOUVERTS en scannant la racine du projet (scan.mjs) et REFERENCES en
// place, jamais copies. L'ancien magasin `assets.jsonl` + dossier `assets/`
// (copies) est abandonne : la page projet est le reflet du dossier, pas une
// galerie qu'on remplit a la main.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chercherLogo } from "./scan.mjs";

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

/**
 * LA RACINE A SCANNER pour refleter le dossier du projet (chantier 27/08).
 *
 * L'ordre de priorite : la racine SAISIE si elle existe, sinon le PREMIER depot
 * lie. On ne stocke pas le defaut dans project.json - on le DERIVE ici - pour
 * qu'il suive automatiquement `repos[0]` si les depots changent, sans laisser un
 * champ fige qui mentirait le jour ou le depot bouge. Un champ `racine` present
 * signifie donc "l'humain a choisi une racine autre que le depot".
 *
 * Developpe le `~/` (meme frontiere que les depots, model:expandTilde) : la
 * racine saisie l'est a la main, "~/projets/x" est la forme la plus naturelle.
 * Rend null quand il n'y a ni racine ni depot - il n'y a alors rien a scanner,
 * et l'appelant le dit au lieu d'afficher une grille vide.
 */
export function racineProjet(project) {
  const brut = project?.racine ?? project?.repos?.[0] ?? null;
  return brut ? expandTilde(brut) : null;
}

export function ensureProject(workspaceDir, slug, { name, repos, links, description, racine } = {}) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? ""))
    throw new Error(`slug de projet invalide: ${slug}`);
  const dir = projectDir(workspaceDir, slug);
  fs.mkdirSync(dir, { recursive: true });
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
          // UN PROJET NEUF NAIT DANS LA FORME D'AUJOURD'HUI (tableau), meme si
          // le lecteur sait encore lire la map heritee. Le defaut d'un champ est
          // ce qu'il devient quand personne ne le remplit : le laisser a `{}`
          // aurait fait naitre en 2026 des projets dans une forme qu'on ne veut
          // plus ecrire, et l'aurait maintenue vivante indefiniment.
          links: links ?? [],
          // RACINE saisie : stockee SEULEMENT si donnee, developpee comme un
          // depot. Absente = on retombe sur repos[0] a la lecture (racineProjet).
          ...(racine ? { racine: expandTilde(racine) } : {}),
          created: new Date().toISOString(),
          archived: false,
        },
        null,
        2
      ) + "\n"
    );
  } else if (name || repos || links || description !== undefined || racine !== undefined) {
    const cur = readProject(workspaceDir, slug);
    fs.writeFileSync(
      pf,
      JSON.stringify(
        {
          ...cur,
          ...(name ? { name } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(repos ? { repos: repos.map(expandTilde) } : {}),
          // LIENS : le TABLEAU remplace, la map heritee fusionne.
          //
          // Ce n'est pas une incoherence, c'est la difference entre les deux
          // formes. La map n'avait AUCUN moyen de retirer une cle - `{...cur,
          // ...links}` ne sait qu'ajouter et ecraser - donc un lien saisi une
          // fois y etait definitif, et le « supprimer un lien » demande par
          // Matteo le 10/09 y etait littéralement inexprimable. Le tableau, lui,
          // porte la liste ENTIERE a chaque ecriture : ce qui n'y est plus est
          // retire, ce qui est le seul sens possible d'une liste ordonnee.
          //
          // La fusion reste pour la map parce que des appelants la passent
          // encore (sidecar/test-projet.mjs:118) et que changer leur semantique
          // au passage serait un effet de bord non demande.
          ...(links ? { links: Array.isArray(links) ? links : { ...cur.links, ...links } } : {}),
          // racine="" REMET le defaut (on retire le champ) ; une chaine non
          // vide le fixe. Distinguer les deux evite qu'on soit prisonnier d'une
          // racine saisie une fois.
          ...(racine !== undefined
            ? racine
              ? { racine: expandTilde(racine) }
              : { racine: undefined }
            : {}),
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
 * LE LOGO D'UN PROJET, s'il en a un - repere PARMI LES FICHIERS SCANNES du
 * dossier (chantier reflet-du-dossier, 27/08). Avant, il etait cherche dans le
 * magasin cure `assets.jsonl` ; ce magasin est abandonne, et le laisser ici en
 * aurait fait un lecteur orphelin d'un fichier qu'on ne remplit plus - le logo
 * aurait DISPARU des cartes en silence (regle 13 : pas de comportement
 * orphelin). Il est desormais cherche par `scan.chercherLogo`, meme heuristique
 * (une image dont le nom evoque logo/marque/icone), sur la meme exclusion et la
 * meme liste blanche que les assets.
 *
 * Rend null quand il n'y en a pas. La carte tombe alors sur une illustration
 * generee - une vitrine sans image serait une grille de rectangles vides.
 */
function logoDe(workspaceDir, slug) {
  try {
    return chercherLogo(racineProjet(readProject(workspaceDir, slug)));
  } catch {
    // Un projet dont la racine est illisible garde sa carte : on perd l'image,
    // pas le projet.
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
