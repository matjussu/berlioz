// L'ACCORD DE L'ACCUEIL : ce que le bandeau a le droit de dire d'une demande,
// et comment elle s'en va.
//
// Refonte V7, lot 1b. Maquette `berlioz-home.html` zone 4 (l.255-296 et
// l.894-906). Module PUR : il recoit la demande (`ApprovalEntry`) et l'etat
// observe de son agent (`ObservedState`), il ne lit rien d'autre et ne formate
// rien. Le composant met en forme ; ici on decide seulement CE QUI SE DIT.
//
// LE BLOC "POURQUOI MAINTENANT" remplace la ligne "12 fichiers · tests OK" de la
// maquette, qui n'a pas de source (spec V7 §3, decision Matteo du 25/07). Il ne
// porte QUE ce qui est mesure : une ligne dont la source manque ne s'ecrit pas,
// elle ne se remplit ni d'un zero ni d'un tiret. Deux lignes de la spec n'ont
// pas de source et ne s'ecrivent donc jamais :
//  - "tests" : la donnee n'existe pas (decision Matteo du 25/07) ;
//  - "autorisation permanente voisine" : le moteur de regles durables a ete
//    retire le 04/09 (PR #126, temoin G2 "aucune regle durable ne peut naitre").

/** Le plafond des derniers outils (spec V7 §3 : "4 a 6 derniers outils"). */
export const MAX_OUTILS = 6;

/** Les trois niveaux que le hub enregistre (`ApprovalEntry.risk`). */
const RISQUES = new Set(["high", "medium", "low"]);

/**
 * Les derniers outils de la SESSION de l'agent, du plus recent au plus ancien.
 * Source : `tooling.tools_used`, dont `last_at` date le dernier appel. Un outil
 * sans date n'est pas classable : on ne le range pas parmi les "derniers".
 *
 * @param {{ tools_used?: { name: string, count: number, last_at: string | null }[] } | null | undefined} tooling
 * @param {number} [n]
 * @returns {string[]}
 */
export function derniersOutils(tooling, n = MAX_OUTILS) {
  const liste = Array.isArray(tooling?.tools_used) ? tooling.tools_used : [];
  return liste
    .filter((o) => o && typeof o.name === "string" && Number.isFinite(Date.parse(o.last_at ?? "")))
    .sort((a, b) => Date.parse(b.last_at) - Date.parse(a.last_at))
    .slice(0, n)
    .map((o) => o.name);
}

/**
 * Les lignes du bloc "pourquoi maintenant", dans l'ordre de lecture : ce qui
 * sera lance, ou en est l'agent, ce qu'il vient de faire, ce que ca risque,
 * jusqu'a quand on peut repondre, et si le telephone l'a recu.
 *
 * @param {object | null | undefined} demande  `ApprovalEntry`
 * @param {object | null | undefined} observe  `ObservedState` de l'agent demandeur
 * @param {{ sabote?: boolean }} [o] levier `pourquoi-invente`, INJECTE par
 *        l'appelant (ROSTER_SABOTAGE sous node, `roster:ui-sabotage` dans la page)
 * @returns {Array<object>}
 */
export function lignesPourquoi(demande, observe, { sabote = false } = {}) {
  if (!demande) return [];
  const lignes = [];
  if (demande.command) lignes.push({ cle: "commande", commande: demande.command, dossier: demande.cwd ?? null });
  else if (demande.cwd) lignes.push({ cle: "dossier", dossier: demande.cwd });

  // L'etape du plan vient des appels TodoWrite de l'agent (ObservedState.plan).
  // `null` y est une valeur : "aucun plan mesure", un agent peut travailler sans.
  const plan = observe?.plan ?? null;
  if (plan && Number.isFinite(plan.etape) && Number.isFinite(plan.total)) {
    lignes.push({ cle: "plan", etape: plan.etape, total: plan.total, en_cours: plan.en_cours ?? null });
  } else if (sabote) {
    // LE DEFAUT LE PLUS PROBABLE D'UN TEL BLOC, que le levier remet : une ligne
    // remplie quand sa source manque - "etape 0 sur 0".
    lignes.push({ cle: "plan", etape: 0, total: 0, en_cours: null });
  }

  const outils = derniersOutils(observe?.tooling);
  if (outils.length) lignes.push({ cle: "outils", noms: outils });

  if (RISQUES.has(demande.risk)) lignes.push({ cle: "risque", risque: demande.risk, motif: demande.context ?? null });
  if (Number.isFinite(Date.parse(demande.expires_at ?? ""))) lignes.push({ cle: "expiration", a: demande.expires_at });

  // Relais ENREGISTRE AU MOMENT DU PUSH. Absent = aucun canal pour l'agent : on
  // n'ecrit rien, comme la carte du panneau (ApprovalCard, mentionRelais).
  const r = demande.relaye_vers;
  if (r) lignes.push({ cle: "relais", canal: r.canal ?? null, ok: r.ok === true, erreur: r.erreur ?? null });
  return lignes;
}

/** Ce que dit un accord qui s'efface. */
export const LIBELLES_ISSUE = Object.freeze({ autorise: "Autorisé", refuse: "Refusé", expire: "Expiré" });

/**
 * CE QU'UN ACCORD DIT EN S'EFFACANT, depuis le FAIT du moteur - jamais depuis le
 * clic. Une decision prise sur le telephone, ou une demande qui expire, s'efface
 * avec SA verite ; un clic dont le moteur a refuse la decision ne produit aucun
 * evenement, donc aucun effacement : la demande reste la, en attente.
 *
 * @param {{ event?: string, params?: { approval_id?: string, decision?: string } } | null | undefined} ev
 * @param {{ sabote?: boolean }} [o] levier `accord-issue-toujours-autorise`
 * @returns {{ id: string, issue: "autorise" | "refuse" | "expire" } | null}
 */
export function issueAccord(ev, { sabote = false } = {}) {
  const id = ev?.params?.approval_id;
  if (!id) return null;
  if (ev.event === "approval.expired") return { id, issue: sabote ? "autorise" : "expire" };
  if (ev.event !== "approval.decided") return null;
  // LE DEFAUT QUE LE LEVIER REMET : habiller toute sortie en accord.
  if (sabote) return { id, issue: "autorise" };
  // Les deux seules valeurs que le hub accepte et emet (lu le 11/09 :
  // sidecar/src/approval/hub.mjs l.160, refus de tout le reste, et l.198,
  // emission de `approval.decided` avec la decision telle quelle).
  const d = ev.params.decision;
  if (d === "approved") return { id, issue: "autorise" };
  if (d === "denied") return { id, issue: "refuse" };
  // Une decision que ce module ne connait pas ne s'habille pas : pas de libelle
  // plutot qu'un libelle faux.
  return null;
}

/**
 * LES ARRIVEES : les demandes apparues depuis le rendu precedent. Au PREMIER
 * rendu, rien n'arrive, tout etait deja la : animer la file entiere a
 * l'ouverture de la fenetre dirait "nouveau" de ce qui attend depuis une heure.
 *
 * @param {Set<string> | null} vus  ids deja rendus ; `null` = premier rendu
 * @param {string[]} ids            ids de la file, dans l'ordre
 * @returns {string[]}
 */
export function arrivees(vus, ids) {
  if (!vus) return [];
  return ids.filter((id) => !vus.has(id));
}
