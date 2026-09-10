// LE THEME : UN SEUL MECANISME, ET UNE PORTE.
//
// Ce module a change de nature le 2026-09-10 (refonte V7, lot 0a). Avant, il
// posait la classe `dark` d'apres la SEULE preference du systeme, et il le
// disait lui-meme : "la bascule DANS l'application appartient a l'ecran
// Reglages globaux, qui n'existe pas encore". La barre haute V7 porte
// desormais cet interrupteur, donc la porte existe, donc la preference du
// systeme redevient ce qu'elle doit etre : un DEFAUT, pas une decision.
//
// LES TROIS REGLES, dans cet ordre :
//   1. Un choix memorise gagne. Toujours. Meme si le systeme change d'avis.
//   2. Sans choix memorise, le systeme decide, et il continue de decider :
//      passer son poste en sombre a 19 h fait suivre l'application.
//   3. Le mecanisme est UNIQUE : la classe `dark` sur <html>, celle que
//      `@custom-variant dark` et le bloc `.dark` de index.css connaissent
//      deja. Pas de second attribut `data-theme` en parallele - deux
//      mecanismes, c'est celui qu'on oublie qui decide.
//
// La cle de stockage et le vocabulaire (clair / sombre) sont ceux de la
// maquette V7 (docs/conception/maquette-v7/berlioz-theme.js) : meme systeme,
// meme nom, pour que la maquette et l'application ne divergent pas en douce.

import { uiSabotaged } from "./uiSabotage";

export type Mode = "clair" | "sombre";

const CLE = "berlioz.theme";

/** Le choix MEMORISE, ou `null` si l'utilisateur n'a jamais tranche. */
function memorise(): Mode | null {
  try {
    const v = localStorage.getItem(CLE);
    return v === "clair" || v === "sombre" ? v : null;
  } catch {
    // localStorage indisponible (sandbox, mode prive) : on se comporte comme
    // si rien n'etait memorise. L'application reste utilisable, elle suit le
    // systeme - elle ne se bloque pas sur un stockage absent.
    return null;
  }
}

function systeme(): Mode {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "sombre" : "clair";
  } catch {
    return "clair";
  }
}

/** Ce qui est A L'ECRAN : la classe posee, pas une variable parallele. */
export function modeCourant(): Mode {
  return document.documentElement.classList.contains("dark") ? "sombre" : "clair";
}

const abonnes = new Set<(m: Mode) => void>();

function poser(m: Mode): void {
  document.documentElement.classList.toggle("dark", m === "sombre");
  for (const fn of abonnes) fn(m);
}

/**
 * ECRIT le choix de l'utilisateur et l'applique.
 *
 * FALSIFICATION `theme-sans-memoire` : l'ecriture est sautee. L'ecran bascule
 * bien - ce qui est exactement le piege - mais le choix ne survit pas au
 * rechargement. Un vecteur qui n'exigerait que "le clic change la couleur"
 * resterait vert sous ce levier ; celui qui exige la MEMOIRE rougit.
 */
export function poserMode(m: Mode): void {
  if (!uiSabotaged("theme-sans-memoire")) {
    try {
      localStorage.setItem(CLE, m);
    } catch {
      // Un stockage qui refuse n'empeche pas de basculer pour cette session.
    }
  }
  poser(m);
}

export function basculerMode(): Mode {
  const suivant: Mode = modeCourant() === "sombre" ? "clair" : "sombre";
  poserMode(suivant);
  return suivant;
}

export function souscrireMode(fn: (m: Mode) => void): () => void {
  abonnes.add(fn);
  return () => abonnes.delete(fn);
}

/**
 * Pose le mode AVANT le premier rendu (appele par main.tsx), puis tient
 * l'application au courant.
 *
 * @returns le detachement des ecouteurs.
 */
export function appliquerMode(): () => void {
  poser(memorise() ?? systeme());

  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  const surSysteme = () => {
    // REGLE 1 : un choix memorise gagne. Sans cette garde, l'application
    // reprendrait la main sur l'utilisateur des que son poste change d'avis -
    // c'est le comportement d'avant le 10/09, ou il n'y avait pas de choix a
    // ecraser.
    //
    // FALSIFICATION `theme-systeme-prime` : la garde saute et le systeme
    // ecrase le choix, exactement comme avant. Un vecteur qui exige "mon choix
    // survit a un changement de preference systeme" rougit alors.
    if (memorise() !== null && !uiSabotaged("theme-systeme-prime")) return;
    poser(systeme());
  };
  preference.addEventListener("change", surSysteme);

  // Les fenetres ouvertes suivent le meme theme (comportement de la maquette).
  // En Tauri il n'y a qu'une fenetre ; en dev navigateur, deux onglets ne
  // doivent pas afficher deux Berlioz differents.
  const surStockage = (e: StorageEvent) => {
    if (e.key !== CLE) return;
    poser(memorise() ?? systeme());
  };
  window.addEventListener("storage", surStockage);

  return () => {
    preference.removeEventListener("change", surSysteme);
    window.removeEventListener("storage", surStockage);
  };
}

/**
 * ALT+T. Le raccourci ACCELERE, il ne remplace pas : la porte visible est
 * l'interrupteur de la barre haute, et c'est lui qui porte le libelle.
 */
export function installerRaccourciMode(): () => void {
  const surTouche = (e: KeyboardEvent) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    // `e.key` sous Alt peut porter un caractere compose selon la disposition
    // clavier ; `e.code` designe la TOUCHE physique et ne bouge pas.
    if (e.code !== "KeyT" && e.key !== "t" && e.key !== "T") return;
    e.preventDefault();
    basculerMode();
  };
  window.addEventListener("keydown", surTouche);
  return () => window.removeEventListener("keydown", surTouche);
}
