// GRAPHE DE COMMUNICATION ENTRE AGENTS - la source UNIQUE de qui parle a qui.
//
// POURQUOI UNE SEULE VERITE. Les liens sont BIDIRECTIONNELS (ajouter B a A ouvre
// le canal A<->B). La tentation serait de porter, sur la fiche de chaque agent,
// sa propre liste de pairs. C'est le defaut que champs-agent.mjs met en garde en
// toutes lettres : deux listes qui se recopient DERIVENT, et on se retrouve avec
// deux verites dont une seule serait testee - A liste B, B ne liste pas A, et
// aucune erreur n'est levee. On stocke donc les ARETES une fois, sous forme
// canonique (paire triee, dedupee), au niveau du workspace. La liste scopee d'un
// agent - ses pairs autorises - n'est jamais stockee : elle se DERIVE des aretes
// (voisins()). Une seule ecriture, aucune desync possible.
//
// DEFAUT VIDE = DENY-BY-DEFAULT. Un graphe absent ou vide n'autorise personne.
// C'est coherent avec le routage du CONTRACT ("resolveAgent sans deviner") : on
// ne suppose aucun lien, y compris "il n'existe que deux agents donc ils se
// parlent". Matteo cable les aretes ; les agents ne modifient JAMAIS le graphe
// (il vit dans les reglages, pose par un humain).
//
// PORTEE. Le graphe borne UNIQUEMENT le trafic agent->agent (pairs). Il ne
// touche pas les entrees humaines (Telegram -> agent), ni les sorties vers un
// connecteur (agent -> tg:*), ni le hub d'approbation : ceux-la gardent leurs
// propres regles (routes.json, HUB_ONLY_TYPES). autoriseEnvoiPeer() n'applique
// la contrainte que lorsque les DEUX bouts sont des agents.

import fs from "node:fs";
import path from "node:path";

/** Le graphe vit a la racine du workspace, voisin de workspace.json. */
export const cheminGraphe = (workspaceDir) => path.join(workspaceDir, "graphe.json");

export const EN_TETE =
  "graphe de communication inter-agents : aretes NON-ORIENTEES (bidirectionnelles), " +
  "source unique. Une arete = une paire d'agents autorises a se parler ET se " +
  "reveiller. Vide = personne ne se parle (deny-by-default). Pose par un humain " +
  "via les reglages ; les agents ne le modifient jamais. La liste des pairs d'un " +
  "agent se DERIVE de ces aretes, elle n'est pas stockee a cote (sinon deux verites).";

/**
 * Forme canonique d'une arete : paire triee. {a,b} et {b,a} sont la MEME arete,
 * donc une seule ecriture possible. Une arete d'un agent vers lui-meme n'a pas
 * de sens (on ne se reveille pas soi-meme via le bus) : elle est refusee, pas
 * silencieusement absorbee.
 */
export function normaliserArete(arete) {
  const [a, b] = arete ?? [];
  if (!a || !b || typeof a !== "string" || typeof b !== "string")
    throw new Error(`arete invalide : attendu [slugA, slugB], recu ${JSON.stringify(arete)}`);
  if (a === b) throw new Error(`arete invalide : un agent ne se relie pas a lui-meme (${a})`);
  return a < b ? [a, b] : [b, a];
}

/** Dedupe + tri : deux listes d'aretes decrivant le meme graphe rendent la meme
 *  sortie. Rend un tableau de paires canoniques, trie de facon stable. */
export function normaliserGraphe(aretes) {
  const vues = new Map(); // clef "a b" -> [a,b]
  for (const brute of aretes ?? []) {
    const [a, b] = normaliserArete(brute);
    vues.set(`${a} ${b}`, [a, b]);
  }
  return [...vues.values()].sort((x, y) => (x[0] === y[0] ? x[1].localeCompare(y[1]) : x[0].localeCompare(y[0])));
}

/**
 * Lit le graphe. RELU A CHAQUE APPEL cote enforcement (voir supervisor) : c'est
 * ce qui rend une modification d'arete effective SANS redemarrer, exactement
 * comme la relecture du magasin d'identites rend une revocation effective
 * (agents-externes.mjs). Un graphe mis en cache continuerait d'autoriser un lien
 * qu'on vient de couper - un droit qui survit a l'evenement qui l'a retire.
 *
 * Un fichier absent ou illisible rend un graphe VIDE : deny-by-default. On
 * n'ouvre jamais par erreur de lecture.
 */
export function lireGraphe(workspaceDir) {
  const f = cheminGraphe(workspaceDir);
  let brut;
  try {
    brut = fs.readFileSync(f, "utf8");
  } catch {
    return { aretes: [] };
  }
  let data;
  try {
    data = JSON.parse(brut);
  } catch {
    // Un graphe illisible ne doit pas OUVRIR : on refuse tout plutot que de
    // deviner. C'est le sens sur, meme prix qu'agents-externes.replique().
    return { aretes: [] };
  }
  return { aretes: normaliserGraphe(data.aretes) };
}

/** Ecrit le graphe sous forme canonique, avec son en-tete auto-descriptif. */
export function ecrireGraphe(workspaceDir, aretes) {
  const f = cheminGraphe(workspaceDir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const canon = normaliserGraphe(aretes);
  fs.writeFileSync(f, JSON.stringify({ quoi: EN_TETE, aretes: canon }, null, 2) + "\n");
  return canon;
}

/** Existe-t-il une arete entre x et y ? Independant de l'ordre (non-oriente). */
export function aUneArete(graphe, x, y) {
  if (!x || !y || x === y) return false;
  const [a, b] = x < y ? [x, y] : [y, x];
  return (graphe?.aretes ?? []).some(([p, q]) => p === a && q === b);
}

/**
 * Les pairs autorises d'un agent : la liste SCOPEE, DERIVEE des aretes. C'est
 * elle que C2 injectera dans l'annuaire ; elle n'est jamais stockee, pour ne pas
 * dupliquer la verite. Triee pour un rendu stable.
 */
export function voisins(graphe, x) {
  const out = [];
  for (const [a, b] of graphe?.aretes ?? []) {
    if (a === x) out.push(b);
    else if (b === x) out.push(a);
  }
  return out.sort((p, q) => p.localeCompare(q));
}

// --- MUTATEURS D'ARETE (C5). Ecriture ATOMIQUE non-orientee : une arete est
// posee UNE fois, sous forme canonique. C'est ce qui rend la bidirectionnalite
// GRATUITE - editer les pairs de A depuis l'ecran de A pose l'arete {A,B}, et
// voisins(B) la retrouve par DERIVATION, sans 2e ecriture. Retirer un cote
// retire l'arete des deux, puisqu'il n'y a qu'une arete. C'est le point dur que
// Matteo a demande de ne pas rater : jamais deux ecritures, jamais deux verites.

/** Ajoute l'arete {a,b}. Idempotent (ecrireGraphe dedupe la forme canonique). */
export function ajouterArete(workspaceDir, a, b) {
  const g = lireGraphe(workspaceDir);
  return ecrireGraphe(workspaceDir, [...g.aretes, [a, b]]);
}

/** Retire l'arete {a,b} si elle existe. Retire des DEUX cotes (une seule arete). */
export function retirerArete(workspaceDir, a, b) {
  const [x, y] = normaliserArete([a, b]);
  const g = lireGraphe(workspaceDir);
  return ecrireGraphe(
    workspaceDir,
    g.aretes.filter(([p, q]) => !(p === x && q === y))
  );
}

/**
 * Pose l'ensemble EXACT des pairs de `agent` en UN SEUL write canonique : on
 * garde toutes les aretes qui ne touchent pas `agent`, et on remet une arete
 * {agent, p} pour chaque pair `p` voulu. Une arete retiree ici disparait donc
 * aussi du cote du pair (une seule arete, pas de cote proprietaire).
 *
 * C'est le verbe d'ecriture de l'ecran : le panneau de A envoie la liste
 * complete de ses chips actives, et cette fonction la traduit en aretes. Aucune
 * ecriture cote B n'est necessaire - B derive le lien.
 */
export function definirPairs(workspaceDir, agent, pairs) {
  const g = lireGraphe(workspaceDir);
  const autres = g.aretes.filter(([p, q]) => p !== agent && q !== agent);
  const voulues = [...new Set(pairs ?? [])]
    .filter((p) => p && p !== agent)
    .map((p) => [agent, p]);
  return ecrireGraphe(workspaceDir, [...autres, ...voulues]);
}

/**
 * L'agent `from` a-t-il le droit d'envoyer a `to` ? Verdict {ok, raison}.
 *
 * Le graphe ne s'applique QU'entre deux agents. Si l'un des bouts n'est pas un
 * agent (connecteur, service hub) ou est inconnu du bus, ce n'est pas une arete
 * peer : on laisse les regles existantes decider (le bus refuse deja un
 * destinataire inconnu ; un connecteur suit routes.json ; le hub suit
 * HUB_ONLY_TYPES). Ne PAS rendre ok:false ici sur un non-agent reviendrait a
 * dupliquer - et fausser - ces regles.
 *
 * @param {{aretes:Array}} graphe
 * @param {string} from slug emetteur (impose par le canal IPC de l'enfant)
 * @param {string} to slug destinataire
 * @param {(slug:string)=>string|undefined} kindDe rend le kind d'un participant
 *        du bus ("agent" | "connector" | "service"), ou undefined si inconnu.
 */
export function autoriseEnvoiPeer({ graphe, from, to, kindDe }) {
  const kindFrom = kindDe(from);
  const kindTo = kindDe(to);
  // Un bout non-agent : hors du graphe peer, on laisse passer (les regles
  // existantes trancheront en aval). Inconnu du bus : idem, bus.publish le
  // refusera avec son propre motif, on ne le masque pas.
  if (kindFrom !== "agent" || kindTo !== "agent") {
    return { ok: true, raison: "hors-graphe-peer : au moins un bout n'est pas un agent" };
  }
  if (aUneArete(graphe, from, to)) {
    return { ok: true, raison: "arete autorisee" };
  }
  return {
    ok: false,
    raison:
      `envoi refuse : "${from}" n'a pas d'arete vers "${to}" dans le graphe de ` +
      `communication. Un humain doit declarer ce lien dans les reglages ` +
      `(les agents ne modifient pas le graphe).`,
  };
}

/**
 * ANNUAIRE SCOPE d'un agent (C2), a injecter dans son systemPrompt.append.
 *
 * L'agent ne connait QUE ses pairs autorises (derives des aretes, jamais une
 * liste stockee a cote), avec le ROLE de chacun - pour qu'il sache A QUI confier
 * quoi. Fonction PURE : elle prend deja les pairs resolus (le superviseur y met
 * nom + role + joignable depuis agent.json et le bus), pour se tester a sec.
 *
 * IMPORTANT (regle 13, honnete sur ce qui est GARANTI vs CONNU) : cet annuaire
 * est la CONNAISSANCE de l'agent, pas la frontiere de securite. La frontiere
 * dure est l'enforcement du graphe (relu a chaque envoi, C1) : meme si cet
 * annuaire etait perime, l'agent ne pourrait joindre aucun pair hors de ses
 * aretes. On le dit dans le texte pour que l'agent ne prenne pas sa liste pour
 * une permission qu'il pourrait contourner.
 *
 * @param {{slug:string,name?:string,role?:string|null,wakeable?:boolean}[]} pairs
 */
export function formaterAnnuaire(pairs) {
  if (!pairs?.length) {
    return (
      "TES PAIRS AUTORISES : AUCUN. Ton graphe de communication est vide pour " +
      "toi : tu ne peux ecrire a aucun autre agent, et toute tentative d'envoi " +
      "sera refusee. Si tu penses avoir besoin d'un pair, demande-le a Matteo " +
      "(via arbitrage_poser) - tu ne modifies pas le graphe toi-meme."
    );
  }
  const lignes = pairs.map((p) => {
    const nom = p.name && String(p.name).trim() ? String(p.name).trim() : p.slug;
    const role = p.role && String(p.role).trim() ? String(p.role).trim() : "role non precise";
    const joign = p.wakeable
      ? "joignable (il sera reveille s'il dort)"
      : "pas joignable pour l'instant";
    return `- ${nom} [${p.slug}] - ${role} - ${joign}`;
  });
  return (
    "TES PAIRS AUTORISES sur le bus (tu peux leur ecrire ET les reveiller avec " +
    "bus_publish). Tu ne peux joindre AUCUN autre agent : le systeme refuse tout " +
    "envoi hors de cette liste, quoi que tu croies. Chaque pair est nomme avec " +
    "son role, pour que tu confies la bonne tache au bon agent :\n" +
    lignes.join("\n")
  );
}

/**
 * SIGNATURE DE L'ANNUAIRE d'un agent (C2b), pour detecter qu'il a CHANGE pendant
 * un sommeil. On la stampe a l'endormissement, on la recompare au reveil : si
 * elle differe, le graphe (ou un role) a bouge, et l'agent qui reprend porte une
 * connaissance PERIMEE - il faut lui reinjecter l'annuaire frais.
 *
 * CE QUI ENTRE DANS LA SIGNATURE, et pourquoi chaque choix. On retient
 * slug + nom + role de chaque pair : c'est la CONNAISSANCE que l'annuaire porte
 * (qui, et pour quoi faire). Un pair ajoute/retire change l'ensemble des slugs ;
 * un role change modifie le champ role. Les deux doivent declencher la
 * reinjection - ce sont les deux formes de changement que l'ordre nomme.
 *
 * CE QU'ON EN EXCLUT, deliberement : `wakeable`. Il ne vient pas du graphe mais
 * de l'etat runtime du bus (le pair est-il un participant vivant a cet instant).
 * L'inclure ferait reinjecter au reveil chaque fois qu'un pair s'est allume ou
 * eteint pendant le sommeil, alors que le GRAPHE n'a pas bouge - or l'ordre est
 * "SI le graphe a change". La signature mesure donc la connaissance stable, pas
 * la joignabilite du moment (celle-ci reste fraiche dans le TEXTE reinjecte, qui
 * repasse par formaterAnnuaire avec le wakeable courant).
 *
 * Forme : une chaine canonique (pairs tries par slug). Deux annuaires de MEME
 * connaissance rendent la meme signature quel que soit l'ordre d'entree ; toute
 * difference de slug/nom/role la fait diverger. Pas un hash : la liste est
 * minuscule (une poignee de pairs) et une chaine lisible se diagnostique a l'oeil.
 *
 * @param {{slug:string,name?:string,role?:string|null}[]} pairs pairs deja resolus
 * @returns {string} signature stable
 */
export function signatureAnnuaire(pairs) {
  const norm = (pairs ?? [])
    .map((p) => ({
      slug: String(p.slug ?? ""),
      name: p.name != null ? String(p.name) : "",
      role: p.role != null ? String(p.role) : "",
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
  return JSON.stringify(norm);
}
