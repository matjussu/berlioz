// Avatar d'un agent. Remplace la pastille de couleur unie.
//
// ------------------------------------------------------------------------
// LE GENERATEUR V7 EST DEJA CELUI DE L'APPLICATION - MESURE DU 2026-09-11.
//
// L'ordre du lot 0b demandait un "port TS de `berlioz-avatars.js` en
// remplacement de `src/lib/agentAvatar.ts`". La comparaison des deux fichiers
// montre qu'il n'y a rien a porter : `docs/conception/maquette-v7/berlioz-avatars.js`
// EST le generateur de juillet, deja porte le 26/07. Meme FNV-1a, meme
// mulberry32, memes sept palettes aux memes hexadecimaux, memes six familles
// (`famNoyau` a `famTrame`) au code identique, meme graine suffixee `#0`.
//
// UNE SEULE DIVERGENCE, ET IL FAUT LA REFUSER. La maquette marque `trame` en
// `small: false` et ne tire QUE dans les cinq autres (`SMALL`), la ou
// l'application tire dans les six. Ce n'est pas un detail de rendu : le tirage
// est un index dans la liste, donc retirer une entree change la famille de
// beaucoup de graines. Mesure sur les slugs reels, 2026-09-11 :
//   jarvis, claudette, readkode-cm, intendant   inchanges
//   vigie      trame/drapeau  ->  arcs/drapeau
//   frontia    arcs/graphite  ->  pave/graphite
//   vera       trame/lavande  ->  arcs/lavande
// Soit 3 avatars sur 7 qui CHANGENT D'IMAGE. Or la garantie de ce generateur
// est "meme graine = meme image", et `agentAvatar.ts` l'ecrit deja : ajouter ou
// retirer une entree "changerait TOUS les avatars existants, qui sont
// l'identite visuelle des agents de Matteo". Appliquer le filtre de la maquette
// romprait donc exactement la propriete que l'ordre demande de tenir.
//
// Le generateur reste donc INTOUCHE. Ce que ce lot apporte a l'avatar, c'est
// son CADRE - design system 5.2 : "Taille 40-44px, bordure ink" - et le
// vocabulaire d'etat du canva (figure des avatars d'etat), aligne sur celui des
// chips : plein = ca vit, TIRETS = la prise est debranchee.
// ------------------------------------------------------------------------
//
// Le CADRE porte l'etat, et il suit la regle de l'orange : orange quand
// l'agent ATTEND une decision de l'utilisateur (il y a quelque chose a faire),
// encre quand il tourne, tirets et matiere eteinte quand il est arrete.
// "Silencieux depuis 3 minutes" et "en pause" ne prennent PAS l'orange, meme
// si les planches le font : ce sont des etats passifs, et la regle tranchee le
// 25/07 au soir prime sur le rendu des planches (ANALYSE 9.3).

import { useMemo } from "react";
import { avatarAgent } from "@/lib/agentAvatar";

export type EtatAvatar = "attente" | "actif" | "arrete" | "pause";

export function AgentAvatar({
  slug,
  taille = 40,
  etat = "actif",
  className = "",
}: {
  slug: string;
  taille?: number;
  etat?: EtatAvatar;
  className?: string;
}) {
  const svg = useMemo(() => avatarAgent(slug), [slug]);
  const cadre =
    etat === "attente"
      ? "border-2 border-rk-accent"
      : etat === "arrete"
        ? // ARRETE : le filet passe en TIRETS et l'image en gris (canva V7,
          // `.av--stop{filter:grayscale(1);opacity:.4;border-style:dashed}`).
          // L'estompe seule disait "moins important" ; les tirets disent
          // "debranche", et c'est le meme signe que sur le chip d'etat - un
          // seul vocabulaire pour une seule situation.
          "border border-dashed border-rk-line opacity-45 grayscale"
        : etat === "pause"
          ? // EN PAUSE, sur la ligne de flotte (ordre 2026-09-15-2106, sous-lot 3,
            // maquette « agents arretes retenu ») : filet PLEIN et image grise a .7.
            // Plus de tirets : la ligne dit l'etat en toutes lettres, l'avatar n'a
            // plus a porter le « debranche ». "arrete" reste pour les ecrans qui
            // n'ont pas encore ce libelle (fiche, ecran d'etat).
            "border border-rk-line opacity-70 grayscale"
          : "border border-rk-rule";

  return (
    <span
      aria-hidden="true"
      className={`block flex-none overflow-hidden ${cadre} ${className}`}
      style={{ width: taille, height: taille }}
      // Le SVG est genere localement et deterministiquement a partir du slug
      // (agentAvatar.ts) : aucune donnee exterieure n'entre dans cette chaine,
      // et le seul fragment de texte interpole y est echappe a la source.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
