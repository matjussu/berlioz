// Types de canaux-agents.mjs (menage Reglages, 22/09, ordre 2026-09-22-0945).
// Module en .mjs pour rester chargeable par node (test) ET par le navigateur.
// Meme patron que flotte.d.mts.
//
// Generique sur l'element agent : le resultat garde le type d'entree (slug +
// name...), de sorte que les selects et les effets qui lisent `.slug` / `.name`
// restent types.

export declare function agentsSansCanal<T extends { slug: string }>(
  agents: readonly T[] | null | undefined,
  canaux?: readonly { agent?: string | null }[] | null,
  duDisque?: readonly { agent?: string | null }[] | null,
): T[];
