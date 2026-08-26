// Types de la fusion de commandes de la palette (Lot L1). Module en .mjs pour
// rester chargeable par node (vecteur palette-commandes.test.mjs) ET par le
// front. Patron fil-enrichi / etat-agent.

/** Une entree de la palette : slash command (avec sa description mesuree) ou
 *  skill (description null). Structurellement compatible avec le type `Commande`
 *  de CommandPalette. */
export interface Commande {
  name: string;
  description: string | null;
}

/** Forme du `tooling` observe pertinent pour la palette. */
export interface ToolingCommandes {
  slash_commands_names?: { name: string; description?: string | null }[];
  skills_available_names?: string[];
}

/** Fusionne slash commands + skills en une liste de commandes cliquables,
 *  dedupliquee par nom (le slash gagne, il porte la description). `fusionnerSkills`
 *  et `dedup` sont des leviers de FALSIFICATION (regle 9) : les couper fait
 *  disparaitre les skills / apparaitre les doublons. */
export declare function fusionnerCommandes(
  tooling: ToolingCommandes | null | undefined,
  opts?: { fusionnerSkills?: boolean; dedup?: boolean },
): Commande[];

/** True si le texte est la commande "/clear" (trim inclus) : elle route vers le
 *  RPC agent.clear-reboot (clear + reboot, Lot 0), pas un chat.send brut. */
export declare function estCommandeClear(text: string): boolean;
