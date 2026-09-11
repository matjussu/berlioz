// LE DOCK DES FICHES D'AGENT : quelles fiches sont ouvertes, laquelle on lit,
// quelle largeur prend chacune, et ce qui se memorise.
//
// Refonte V7, lot 2a. Decision D4 (`docs/CONCEPTION-refonte-front-v7.md` §1) :
// jusqu'a quatre fiches cote a cote ; la fiche LUE garde sa largeur, les autres
// se replient en BANDE etroite (avatar, etat, dernier message) et se deplient au
// clic. Maquette : `docs/conception/maquette-v7/berlioz-panneaux.js` (le dock,
// l.432-653). Module PUR, chargeable par node et par le front (patron flotte.mjs
// / etat-agent.mjs) : ici on decide, le composant PanneauAgent.tsx met en forme.
//
// CE QUI VIENT DE LA MAQUETTE, ligne a ligne :
//   quatre fiches au plus, 480 px par defaut    l.439  `MAX=4, W=480`
//   une fiche seule : au plus 96 % de large     l.451  `Math.min(w1, vw*.96)`
//   plusieurs : 260 px de fond restent vus      l.451  `Math.min(2*W, vw-260)`
//   la poignee : de 380 px a 92 %               l.628
//   au-dela de quatre, la plus ancienne ferme   `openAgent`, `closeAgent(open[0].key)`
//   la persistance `berlioz.apanel`             l.439, `saveState`, l.637-649
//
// CE QUI N'EN VIENT PAS, et pourquoi :
//   - LA DISPOSITION. La maquette range deux a quatre fiches en colonnes puis en
//     quadrants (`slots`, l.441-446). D4 l'a remplacee : une fiche lue a sa
//     largeur, les autres en bandes. Les deux largeurs de bande sont les miennes,
//     D4 ne donne aucun chiffre : 168 px laissent quatre lignes de message en
//     corps 10 (une vingtaine de signes par ligne en Space Mono), 64 px sont
//     l'avatar et sa marge.
//   - LA CLE SUFFIXEE par l'espace de travail (`berlioz.apanel:<workspace>`),
//     comme les positions du graphe (`Graph.tsx`, `berlioz:graphe:<workspace>`) :
//     les slugs d'un espace ne veulent rien dire dans un autre.
//   - CE QUI CEDE A L'ETROIT (invariant de fenetre, spec §2 : 1024 de large).
//     D'abord le message des bandes (bandes compactes), puis la fiche lue,
//     jusqu'a 380 et jamais en dessous. La fiche lue ne disparait jamais.

export const MAX_FICHES = 4;
export const LARGEUR_DEFAUT = 480;
export const LARGEUR_MIN = 380;
export const BANDE = 168;
export const BANDE_COMPACTE = 64;
export const FOND_VISIBLE = 260;
/** La largeur des REGLAGES d'un agent (lot 2d) : maquette `SETW=900` (l.455),
 *  la fiche lue s'elargit tant que ses reglages sont ouverts. Ce n'est PAS la
 *  largeur memorisee : le panneau la porte a part, et la poignee la regle sans
 *  toucher a celle du fil. Sans ca, effleurer la poignee pendant les reglages
 *  aurait memorise 900 comme largeur de lecture. */
export const LARGEUR_REGLAGES = 900;
const PLAFOND_SEULE = 0.96;
const PLAFOND_POIGNEE = 0.92;

const dernier = (liste) => (liste.length ? liste[liste.length - 1] : null);

/** Aucun agent ouvert. */
export function dockVide() {
  return { ouverts: [], lue: null };
}

/**
 * Ouvrir la fiche d'un agent. Deja ouverte, elle devient la fiche lue et `deja`
 * le dit : le composant la signale (cadre orange, `flash` de la maquette) au lieu
 * d'en ouvrir une seconde. Au-dela de quatre, la plus anciennement ouverte se
 * ferme, et `ecartee` la nomme.
 *
 * @param {{ ouverts: string[], lue: string | null }} dock
 * @param {string} slug
 */
export function ouvrirFiche(dock, slug, { max = MAX_FICHES } = {}) {
  if (!slug) return { dock, deja: false, ecartee: null };
  if (dock.ouverts.includes(slug)) {
    return { dock: { ouverts: dock.ouverts, lue: slug }, deja: true, ecartee: null };
  }
  const ouverts = [...dock.ouverts, slug];
  const ecartee = ouverts.length > max ? ouverts.shift() : null;
  return { dock: { ouverts, lue: slug }, deja: false, ecartee };
}

/** Deplier une bande : elle devient la fiche lue. Sans effet sur une fiche fermee. */
export function deplierFiche(dock, slug) {
  return dock.ouverts.includes(slug) ? { ouverts: dock.ouverts, lue: slug } : dock;
}

/**
 * Fermer une fiche. Si c'etait la fiche lue, la lecture passe a la DERNIERE
 * ouverte. La maquette n'a pas de fiche lue, donc pas de regle : celle-ci est un
 * choix, nomme. La plus recemment ouverte est celle qu'on a le plus de chances
 * d'avoir encore en tete.
 */
export function fermerFiche(dock, slug) {
  if (!dock.ouverts.includes(slug)) return dock;
  const ouverts = dock.ouverts.filter((s) => s !== slug);
  const lue = dock.lue !== slug && ouverts.includes(dock.lue) ? dock.lue : dernier(ouverts);
  return { ouverts, lue };
}

/** Retirer les fiches des agents que la liste ne connait plus (agent supprime). */
export function restreindreDock(dock, connus) {
  const c = new Set(connus);
  const ouverts = dock.ouverts.filter((s) => c.has(s));
  if (ouverts.length === dock.ouverts.length) return dock;
  return { ouverts, lue: ouverts.includes(dock.lue) ? dock.lue : dernier(ouverts) };
}

/**
 * La largeur de chaque fiche, pour `n` fiches ouvertes dans une zone de contenu
 * de `dispo` px, quand la poignee demande `largeur` pour la fiche lue.
 *
 * @param {{ n: number, largeur: number, dispo: number }} p
 * @returns {{ lue: number, bande: number, compacte: boolean, total: number, maxLue: number }}
 *   `lue` : largeur de la fiche lue ; `bande` : largeur de chaque bande ;
 *   `compacte` : les bandes ont perdu leur message ; `total` : largeur du dock ;
 *   `maxLue` : borne haute de la poignee dans cette disposition.
 */
export function disposition({ n, largeur, dispo }) {
  const d = Math.max(0, Math.floor(Number(dispo) || 0));
  const voulu = Math.max(LARGEUR_MIN, Math.round(Number(largeur) || LARGEUR_DEFAUT));
  if (!n || n <= 0) return { lue: 0, bande: 0, compacte: false, total: 0, maxLue: 0 };
  const k = n - 1;
  if (k === 0) {
    const plafond = Math.floor(d * PLAFOND_SEULE);
    const maxLue = Math.min(plafond, Math.max(LARGEUR_MIN, Math.floor(d * PLAFOND_POIGNEE)));
    const lue = Math.min(voulu, maxLue);
    return { lue, bande: 0, compacte: false, total: lue, maxLue };
  }
  const plafond = d - FOND_VISIBLE;
  // La poignee peut elargir la fiche lue jusqu'a ne laisser que des bandes
  // compactes : c'est l'utilisateur qui l'a demande, les bandes cedent.
  const maxLue = Math.max(LARGEUR_MIN, plafond - k * BANDE_COMPACTE);
  let lue = Math.min(voulu, maxLue);
  const bande = lue + k * BANDE <= plafond ? BANDE : BANDE_COMPACTE;
  // La fiche lue ne cede qu'en dernier, et jamais sous LARGEUR_MIN. Avec les
  // bornes ci-dessus ce cas n'arrive que si `dispo` est sous ~832 px, sous
  // l'invariant de fenetre : il reste ecrit pour ne jamais rendre un total faux.
  if (lue + k * bande > plafond) lue = Math.max(LARGEUR_MIN, plafond - k * bande);
  return { lue, bande, compacte: bande === BANDE_COMPACTE, total: lue + k * bande, maxLue };
}

/** Cle de memorisation, par espace de travail. */
export function cleDock(workspace) {
  return `berlioz.apanel:${workspace || "defaut"}`;
}

/** Ce qui se memorise : le format de la maquette (`saveState`), sans les reglages :
 *  ni leur ouverture ni leur largeur ne se memorisent (lot 2d). */
export function serialiserDock(dock, largeur) {
  return JSON.stringify({
    agents: dock.ouverts,
    agent: dock.lue,
    width: `${Math.round(largeur)}px`,
  });
}

/**
 * Relire ce qui a ete memorise. Tout ce qui ne se relit pas proprement retombe
 * sur le defaut, jamais sur une erreur : un dock qui ne s'ouvre pas au demarrage
 * est un moindre mal qu'une fenetre qui plante. Les agents que la liste ne
 * connait plus sont retires, les doublons aussi, quatre au plus (maquette
 * l.645, `keys.slice(0,MAX)`). Le format a une seule cle (`agent`) de la
 * maquette est accepte.
 *
 * @param {string | null | undefined} brut
 * @param {Iterable<string>} connus
 */
export function lireDock(brut, connus) {
  const defaut = { dock: dockVide(), largeur: LARGEUR_DEFAUT };
  let o;
  try {
    o = JSON.parse(brut ?? "null");
  } catch {
    return defaut;
  }
  if (!o || typeof o !== "object") return defaut;
  const c = new Set(connus);
  const candidats = Array.isArray(o.agents) ? o.agents : typeof o.agent === "string" ? [o.agent] : [];
  const ouverts = [];
  for (const s of candidats) {
    if (typeof s === "string" && c.has(s) && !ouverts.includes(s)) ouverts.push(s);
    if (ouverts.length === MAX_FICHES) break;
  }
  const lue = ouverts.includes(o.agent) ? o.agent : dernier(ouverts);
  const w = parseInt(o.width, 10);
  const largeur = Number.isFinite(w) && w >= LARGEUR_MIN ? w : LARGEUR_DEFAUT;
  return { dock: { ouverts, lue }, largeur };
}

const NATURES = { voice: "Vocal", photo: "Photo", document: "Document" };

/**
 * Le dernier message d'un fil, tel qu'une bande le montre. `null` quand le fil
 * est vide : le fil du bureau ne porte que ce qui est arrive depuis l'ouverture
 * de la fenetre (useRoster.ts, aucun chargement d'historique), et c'est ce que
 * la bande dit alors - pas "rien ne s'est passe".
 *
 * @param {Array<object> | null | undefined} messages  `ChatMessage[]`
 */
export function dernierMessage(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const m = messages[messages.length - 1];
  const qui = m.role === "user" ? "toi" : m.role === "peer" ? "pair" : "agent";
  // Un echange entre agents ne porte PAS de texte (l'enveloppe du bus n'en
  // transporte pas, useRoster.ts) : on dit qui parle a qui, rien d'invente.
  if (m.role === "peer" && m.peer) {
    return { qui, texte: `${m.peer.fromNom} → ${m.peer.toNom}`, nature: "pair", at: m.at ?? null };
  }
  const transcrit = m.transcription?.state === "done" ? (m.transcription.text ?? "") : "";
  const texte = (transcrit || m.text || "").trim();
  return { qui, texte: texte || NATURES[m.kind] || "", nature: m.kind ?? "text", at: m.at ?? null };
}
