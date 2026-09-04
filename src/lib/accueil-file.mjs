// LA FILE D'ACCEPTATION DE LA HOME, extraite pour etre TESTABLE.
//
// La home (Accueil.tsx) montre les cartes de decision UNIQUEMENT quand cette
// file est non vide : `file.length === 0 ? <Vide/> : <cartes de decision>`.
// Sinon elle rend <Vide/> (qui se reduit au registre des agents au repos).
//
// LE VERROU EST DANS LA SOURCE, PAS DANS UN DRAPEAU (decision Matteo 04/09 :
// la file d'acceptation reste REACTIVABLE, on ne la gate pas derriere un flag).
// La file est alimentee par `approvals`, lui-meme derive de `approval.list`
// (hub.request cote moteur). Depuis le chantier suppression-Regles (merge
// ad50d5d), hub.request N'A AUCUN PRODUCTEUR LIVE en `permissionMode:"auto"` :
// la branche approval-request est morte (canUseTool jamais appele) et
// approval.seed n'est appele que par des vecteurs de test. Donc en production
// `approvals` reste vide -> `fileDApprobation` rend [] -> la home ne montre
// jamais les cartes de decision. C'est une DORMANCE mesuree, pas un verrou dur :
// le jour ou une source alimente de nouveau la file, la home la montrera.
//
// Le temoin (accueil-file.test.mjs) prouve les deux sens : approvals vide -> file
// vide (pas de cartes) ; approvals non vide -> file non vide (les cartes
// apparaitraient). Le second sens interdit un faux vert « toujours vide ».

/**
 * @param {Record<string, Array<object>> | null | undefined} approvals
 * @returns {Array<object>} les demandes d'approbation a plat (vide = la home
 *   rend <Vide/>, jamais les cartes de decision)
 */
export function fileDApprobation(approvals) {
  return Object.values(approvals ?? {}).flat();
}
