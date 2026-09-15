// Types de l'etat d'avatar (micro-fix de l'ecran de pause, ordre 2026-09-15-2053).

import type { EtatLigne } from "./flotte.mjs";

/** `sabote` : levier `avatar-pause-dessine-disponible`. */
export declare function etatAvatar(etat: EtatLigne | null, o?: { sabote?: boolean }): "attente" | "pause" | "actif";
