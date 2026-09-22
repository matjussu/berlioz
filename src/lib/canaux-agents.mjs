// UN BOT PAR AGENT (menage Reglages, 22/09, ordre 2026-09-22-0945). A la
// creation d'un canal Telegram, on ne propose que les agents qui n'ont PAS deja
// un canal : un agent joint un bot, un seul.
//
// « Deja un canal » se lit sur DEUX sources, et un agent pris dans l'une comme
// dans l'autre est masque :
//  - `canaux`   : la vue d'etat vivante (ChannelView[], `.agent` toujours pose) ;
//  - `duDisque` : la verite du disque (channel.list -> CanalDisque[]), qui porte
//                 AUSSI les canaux dont le demarrage a echoue (jeton invalide,
//                 reseau) - decision Matteo : un tel canal « a deja un jeton »,
//                 son agent est donc pris.
//
// Un canal ILLISIBLE dont l'agent n'a pas pu etre lu (`.agent` absent) n'attribue
// personne : il ne masque aucun agent, faute de savoir lequel. C'est la seule
// limite du masquage, et elle est du bon cote (on ne cache pas un agent a tort).

/**
 * @param {Array<{slug: string, name?: string}>} agents
 * @param {Array<{agent?: string|null}>} [canaux]   vue d'etat vivante
 * @param {Array<{agent?: string|null}>} [duDisque] channel.list (disque)
 * @returns {Array<{slug: string, name?: string}>} les agents encore sans canal
 */
export function agentsSansCanal(agents, canaux = [], duDisque = []) {
  const pris = new Set();
  for (const c of canaux ?? []) if (c && c.agent) pris.add(c.agent);
  for (const c of duDisque ?? []) if (c && c.agent) pris.add(c.agent);
  return (agents ?? []).filter((a) => !pris.has(a.slug));
}
