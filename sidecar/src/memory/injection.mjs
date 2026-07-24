// INJECTION DE LA MEMOIRE PROCEDURALE dans le prompt systeme d'une session.
//
// Le defaut repare (23/07) : l'import copiait des fichiers de memoire sur le
// disque, et la session ne les regardait jamais. Des fichiers morts a cote
// d'un agent amnesique. Un agent "avec memoire" qui ne s'en sert pas est un
// mensonge plus couteux que pas de memoire du tout, parce qu'il rassure.
//
// Mecanisme de reference (Claude Code) : l'INDEX (MEMORY.md) est injecte au
// prompt systeme a chaque session ; les notes elles-memes sont ouvertes a la
// demande. Ce module reproduit l'INDEX.
//
// Le RAPPEL CONTEXTUEL (la note pertinente remontee en cours de session, au
// moment ou elle s'applique) etait declare ici comme NON reproduit. Il l'est
// depuis le 24/07 : c'est `memory/rappel.mjs`, pose sur le hook
// UserPromptSubmit. Les deux mecanismes sont complementaires et n'ont pas la
// meme portee - l'index dit ce qu'on SAIT exister, le rappel apporte le
// contenu applicable. Ses limites propres sont dans docs/NON-VERIFIE.md,
// section "Rappel contextuel".

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "../sabotage.mjs";
import { listNotes } from "./diagnose.mjs";

/** Au-dela, l'index est coupe - et la coupe est ANNONCEE, jamais muette. */
export const PLAFOND_INDEX = Number(
  process.env.ROSTER_MEMORY_INDEX_MAX ?? 32768
);

/**
 * Nombre de sous-magasins annonces. Au-dela, le reste est COMPTE et dit - un
 * agent qui ne verrait ni les notes ni leur nombre serait revenu au defaut
 * d'origine, une memoire presente et inconnue.
 */
export const PLAFOND_SOUS_MAGASINS = Number(
  process.env.ROSTER_MEMORY_SUBSTORES_MAX ?? 8
);

/**
 * Dossier de memoire d'un agent.
 *
 *   <agentDir>/memory/         agent natif, ou importe en mode copie
 *   <agentDir>/.claude/memory/ mode reference : le dossier de travail EST le
 *                              setup d'origine, sa memoire est a sa place
 *                              habituelle.
 */
export function resoudreDossierMemoire(agentDir) {
  if (!agentDir) return null;
  for (const rel of ["memory", path.join(".claude", "memory")]) {
    const dir = path.join(agentDir, rel);
    try {
      if (fs.statSync(dir).isDirectory()) return dir;
    } catch {
      /* dossier absent : on essaie le suivant */
    }
  }
  return null;
}

/**
 * Lit le MEMORY.md d'UN dossier. Rend null quand il n'y a rien a injecter -
 * un index absent ou VIDE ne doit produire aucun bloc : une section de
 * memoire vide ressemble a une memoire, et on ne fabrique pas ce qu'on n'a
 * pas.
 */
function lireIndexDe(dir, plafond) {
  const fichier = path.join(dir, "MEMORY.md");
  let brut;
  try {
    brut = fs.readFileSync(fichier, "utf8");
  } catch {
    return null;
  }
  if (!brut.trim()) return null;
  const bytes = Buffer.byteLength(brut);
  const tronque = bytes > plafond;
  return {
    fichier,
    texte: tronque ? brut.slice(0, plafond) : brut,
    tronque,
    bytes,
  };
}

/** Index du magasin RACINE de l'agent, ou null. */
export function lireIndexMemoire(agentDir, { plafond = PLAFOND_INDEX } = {}) {
  const dir = resoudreDossierMemoire(agentDir);
  if (!dir) return null;
  const index = lireIndexDe(dir, plafond);
  return index ? { dir, ...index } : null;
}

/**
 * SOUS-MAGASINS deposes sous la racine `memory/`.
 *
 * L'import depose le second magasin d'un setup (convention projet) dans
 * `memory/projet/`, avec son PROPRE MEMORY.md - les deux index sont
 * distincts et une fusion a plat en ecraserait un (cf import/memoire.mjs).
 * Sans cette fonction, ce second magasin etait copie puis jamais annonce :
 * memoire presente et inconnue, c'est-a-dire exactement le defaut que ce lot
 * repare, deplace d'un cran.
 *
 * LIMITE ASSUMEE : on nomme les enfants DIRECTS de `memory/`, et on compte
 * leurs notes recursivement. Un magasin enterre plus profond (memory/a/b/)
 * est donc compte dans "a" sans etre nomme lui-meme. C'est la profondeur que
 * l'import produit ; au-dela, le compte reste juste, seul le nom manque.
 */
export function sousMagasinsMemoire(racine, { plafond = PLAFOND_INDEX } = {}) {
  let entrees;
  try {
    entrees = fs.readdirSync(racine, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of entrees) {
    if (!e.isDirectory()) continue;
    if (e.name === "_archive" || e.name.startsWith(".")) continue;
    const dir = path.join(racine, e.name);
    const notes = listNotes(dir).length;
    const index = lireIndexDe(dir, plafond);
    // Un dossier sans aucune note ni index n'est pas un magasin : l'annoncer
    // fabriquerait une memoire qui n'existe pas.
    if (!notes && !index) continue;
    out.push({ nom: e.name, dir, notes, index });
  }
  return out.sort((a, b) => a.nom.localeCompare(b.nom));
}

/** Ligne de coupe, commune a la racine et aux sous-magasins. */
function ligneCoupe(index, ou, plafond) {
  return (
    `ATTENTION : index COUPE a ${plafond} octets sur ${index.bytes}.` +
    ` La fin de l'index n'est pas ci-dessous ; liste "${ou}" pour voir` +
    ` les notes manquantes.`
  );
}

/**
 * Bloc a ajouter au prompt systeme, ou null.
 *
 * Le bloc dit ou sont les notes : sans cela l'agent connaitrait la liste de ses
 * souvenirs sans pouvoir en ouvrir un seul. Il NOMME aussi les sous-magasins
 * deposes sous `memory/` avec leur propre index : un magasin copie mais absent
 * du bloc serait une memoire presente et inconnue.
 *
 * SON LIBELLE EST UNE PIECE MESUREE, PAS UNE PROSE (24/07). Le texte disait
 * "index de tes souvenirs" et "les notes COMPLETES sont dans memory/". Mesure :
 * l'agent en deduisait que ce qu'il avait sous les yeux etait INCOMPLET, donc
 * pas su, et se declarait ignorant d'une information ecrite en toutes lettres
 * dans son propre prompt. Verbatim d'un run : "le jeton n'est pas dans le
 * contexte fourni, seulement dans ma memoire indexee que je n'ai pas ouverte".
 * L'index doit donc s'annoncer comme un CONTENU ACQUIS, et la note comme le
 * DETAIL qui fait autorite - pas comme le lieu du vrai contenu.
 *
 * Taux mesures, sonde probe-memoire-temoin.mjs, protocole avant/apres apparie :
 * voir docs/NON-VERIFIE.md, section memoire d'agent. Toute reecriture de ces
 * lignes doit rejouer la sonde : ce libelle porte un comportement, il ne
 * s'ajuste pas a l'oreille.
 */
export function blocMemoire(agentDir, opts = {}) {
  // FALSIFICATION : le levier retire l'injection. Un agent interroge sur une
  // regle qui ne vit QUE dans sa memoire doit alors echouer a repondre. Si le
  // vecteur reste vert sous ce levier, c'est qu'il ne mesurait pas l'injection.
  if (sabotaged("memoire-non-injectee")) return null;
  const dir = resoudreDossierMemoire(agentDir);
  if (!dir) return null;
  const plafond = opts.plafond ?? PLAFOND_INDEX;
  const index = lireIndexMemoire(agentDir, { plafond });
  // FALSIFICATION : le levier rend le bloc AVEUGLE aux sous-magasins - le
  // comportement d'avant ce correctif. Le magasin reste sur le disque, il
  // n'est simplement plus nomme. Un vecteur qui resterait vert sous ce levier
  // ne mesurerait pas l'annonce des sous-magasins.
  const sous = sabotaged("memoire-sous-magasins-muets")
    ? []
    : sousMagasinsMemoire(dir, { plafond });
  if (!index && !sous.length) return null;

  const rel = path.relative(agentDir, dir) || "memory";
  const lignes = [
    "MEMOIRE PROCEDURALE - ce que tu SAIS de ton travail passe.",
    "Le texte ci-dessous est dans ton contexte : tu le connais deja, tu n'as",
    "aucun fichier a ouvrir pour t'en servir ni pour y repondre.",
    `Chaque entree nomme une note de "${rel}/" qui en contient le DETAIL COMPLET`,
    "et FAIT AUTORITE sur le resume : ouvre-la des qu'il te faut plus que la",
    "ligne d'index, et jamais pour confirmer ce qui est deja ecrit ici.",
  ];

  const annonces = sous.slice(0, PLAFOND_SOUS_MAGASINS);
  const restants = sous.length - annonces.length;
  if (sous.length) {
    lignes.push(
      `Ta memoire compte ${sous.length + 1} magasins DISTINCTS : la racine` +
        ` "${rel}/", et ${sous.length} sous-magasin${sous.length > 1 ? "s" : ""}` +
        ` nomme${sous.length > 1 ? "s" : ""} plus bas, chacun avec son propre` +
        ` index. Ils ne sont pas des copies l'un de l'autre.`
    );
  }
  if (index?.tronque) lignes.push(ligneCoupe(index, `${rel}/`, plafond));

  if (index) {
    lignes.push("", index.texte);
  } else {
    // Cas reel : un import ou seul le magasin de convention portait un index.
    // Se taire ici rendrait le sous-magasin invisible pour la meme raison
    // qu'avant : personne ne l'annonce.
    lignes.push(
      "",
      `La racine "${rel}/" n'a PAS de MEMORY.md : rien a injecter pour elle.` +
        ` Les sous-magasins ci-dessous, eux, en ont un.`
    );
  }

  for (const s of annonces) {
    const ou = `${rel}/${s.nom}/`;
    if (s.index) {
      lignes.push(
        "",
        `--- SOUS-MAGASIN "${ou}" (${s.notes} note(s)) - son propre index ---`
      );
      if (s.index.tronque) lignes.push(ligneCoupe(s.index, ou, plafond));
      lignes.push("", s.index.texte);
    } else {
      lignes.push(
        "",
        `--- SOUS-MAGASIN "${ou}" : ${s.notes} note(s), SANS MEMORY.md ---`,
        `Aucun index a injecter pour ce magasin : liste "${ou}" pour voir ses` +
          ` notes. Elles existent, elles ne sont simplement pas indexees.`
      );
    }
  }
  if (restants > 0) {
    lignes.push(
      "",
      `ATTENTION : ${restants} autre(s) sous-magasin(s) de "${rel}/" ne sont` +
        ` PAS annonces ici (plafond ${PLAFOND_SOUS_MAGASINS}) :` +
        ` ${sous.slice(PLAFOND_SOUS_MAGASINS).map((s) => `${s.nom}/`).join(", ")}.` +
        ` Leurs notes existent ; liste "${rel}/" pour les ouvrir.`
    );
  }
  return lignes.join("\n");
}
