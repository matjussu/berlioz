// L'ACCUEIL AU REPOS : ce que la bande dit quand rien n'attend.
//
// Refonte V7, lot 1b (spec §4 : "accueil au repos (rien n'attend) : dernieres
// livraisons, prochains rituels, agents silencieux, uniquement du mesure").
//
// CETTE ZONE A DEJA VECU, ET ELLE A ETE RETIREE. db5c725 (31/07) l'avait posee
// en trois colonnes mesurees (Livre 12 h, Echeance 48 h, Silencieux 6 h) ;
// b50680d (04/09, allegement de l'Accueil, decision Matteo) l'a retiree avec
// son vecteur. La spec du 10/09, validee section par section par Matteo, la
// rappelle. Arbitrage Jarvis du 11/09 (option A) : une bande COMPACTE, visible
// seulement quand rien n'attend, trois colonnes bornees, trois lignes puis
// "+N", sans orange, absente si les trois sont vides, le non-mesure a part.
// "Prochains rituels" y remplace "Echeance".
//
// Module PUR : il recoit l'heure (celle de l'horloge epinglable), il ne lit
// aucune horloge et ne formate rien.

/** Les bornes, ecrites UNE fois et affichees a l'ecran : une fenetre choisie
 *  en silence produirait un "livre recemment" que personne ne peut lire. */
export const FENETRES = Object.freeze({ livraisonH: 12, rituelsH: 24, silenceH: 6 });
/** Lignes par colonne avant "+N" (arbitrage Jarvis du 11/09). */
export const MAX_LIGNES = 3;

const H = 3_600_000;

/**
 * Les ordres livres dans la fenetre, du plus recent au plus ancien.
 * @param {Array<{ done_at?: string | null }> | null | undefined} ordres
 * @param {number} t
 */
export function livres(ordres, t) {
  return (Array.isArray(ordres) ? ordres : [])
    .filter((o) => {
      const d = Date.parse(o?.done_at ?? "");
      return Number.isFinite(d) && d <= t && t - d <= FENETRES.livraisonH * H;
    })
    .sort((a, b) => Date.parse(b.done_at) - Date.parse(a.done_at));
}

/**
 * Les prochains rituels et automatisations dans la fenetre, du plus proche au
 * plus lointain. Deux sources, et le module n'invente l'heure d'aucune :
 *  - une automatisation porte `prochaine`, calculee par le moteur
 *    (sidecar/src/rituals/automations.mjs l.77, schedule.mjs l.133) ;
 *  - un rituel porte `at` ("HH:MM") et il est QUOTIDIEN : il est du a l'heure
 *    du jour s'il n'a pas reussi aujourd'hui (sidecar/src/rituals/engine.mjs
 *    l.207-221, lu le 11/09). Sa prochaine occurrence tombe donc toujours dans
 *    les 24 h : l'ecran montre son heure, l'ordre le place a cette occurrence.
 * Un rituel sans heure est MANUEL : il n'a pas de "prochain", il n'apparait
 * pas. Une entree inactive non plus. Une automatisation dont la `prochaine` est
 * deja passee n'est pas "prochaine" : elle n'apparait pas ici.
 *
 * @param {Array<object> | null | undefined} automations
 * @param {Array<object> | null | undefined} rituels
 * @param {number} t
 * @returns {Array<{ genre: "automation" | "rituel", slug: string, libelle: string, a: number, heure: string | null }>}
 */
export function prochainsRituels(automations, rituels, t) {
  const fin = t + FENETRES.rituelsH * H;
  const autos = (Array.isArray(automations) ? automations : [])
    .filter((x) => x?.actif)
    .map((x) => ({ genre: "automation", slug: x.slug, libelle: x.mission ?? x.slug, a: Date.parse(x.prochaine ?? ""), heure: null }))
    .filter((x) => Number.isFinite(x.a) && x.a >= t && x.a <= fin);
  const occurrence = (at) => {
    const [hh, mm] = String(at).split(":").map(Number);
    if (!Number.isInteger(hh) || !Number.isInteger(mm)) return NaN;
    const d = new Date(t);
    d.setHours(hh, mm, 0, 0);
    return d.getTime() > t ? d.getTime() : d.getTime() + 24 * H;
  };
  const rits = (Array.isArray(rituels) ? rituels : [])
    .filter((x) => x?.actif && x.at)
    .map((x) => ({ genre: "rituel", slug: x.slug, libelle: x.libelle ?? x.slug, a: occurrence(x.at), heure: x.at }))
    .filter((x) => Number.isFinite(x.a));
  return [...autos, ...rits].sort((x, y) => x.a - y.a);
}

/**
 * Les agents SILENCIEUX : la derniere entree de leur journal d'activite date de
 * plus de 6 h, du silence le plus long au plus court. Un agent dont l'activite
 * n'est PAS mesuree n'est pas silencieux - on ne sait pas - et il est rendu a
 * part (meme regle que db5c725 : "aucune valeur non mesuree rendue comme
 * mesuree").
 *
 * @param {string[] | null | undefined} order
 * @param {Record<string, { mesure?: boolean, entrees?: { at: string }[] }> | null | undefined} activite
 * @param {number} t
 * @param {{ sabote?: boolean }} [o] levier `repos-non-mesure-silencieux`, INJECTE
 * @returns {{ silencieux: { slug: string, depuis: string | null }[], nonMesures: string[] }}
 */
export function silencieux(order, activite, t, { sabote = false } = {}) {
  const mesures = [];
  const nonMesures = [];
  for (const slug of Array.isArray(order) ? order : []) {
    const a = activite?.[slug];
    if (!a?.mesure) {
      // LE DEFAUT QUE db5c725 AVAIT NOMME, et que le levier remet : ranger
      // parmi les silencieux un agent dont on ne sait rien.
      if (sabote) mesures.push({ slug, depuis: null });
      else nonMesures.push(slug);
      continue;
    }
    const e = Array.isArray(a.entrees) ? a.entrees : [];
    const derniere = e.length ? e[e.length - 1].at : null;
    const d = Date.parse(derniere ?? "");
    // UN JOURNAL MESURE MAIS VIDE ne dit pas DEPUIS QUAND l'agent se tait : on
    // sait qu'il n'y a rien, pas depuis quand. La colonne promet "depuis plus de
    // 6 h" ; le ranger parmi les silencieux affirmerait une duree inconnue, le
    // taire le ferait disparaitre. Il va avec les non-mesures (remarque Jarvis a
    // la relecture du 1b, 11/09).
    if (!Number.isFinite(d)) nonMesures.push(slug);
    else if (t - d >= FENETRES.silenceH * H) mesures.push({ slug, depuis: derniere });
  }
  mesures.sort((x, y) => (Date.parse(x.depuis ?? "") || 0) - (Date.parse(y.depuis ?? "") || 0));
  return { silencieux: mesures, nonMesures };
}

/**
 * Ce que la bande montre, et si elle existe. Elle n'existe que si l'une des
 * trois colonnes MESUREES a du contenu : des agents non mesures, seuls, ne la
 * font pas apparaitre - ce serait une bande de "je ne sais pas" sur l'ecran du
 * matin. Quand elle existe, ils y sont, a part.
 *
 * @param {{ ordres?: object[], automations?: object[], rituels?: object[], order?: string[], activite?: object, t: number, sabote?: boolean }} e
 */
export function lectureRepos({ ordres, automations, rituels, order, activite, t, sabote = false }) {
  const s = silencieux(order, activite, t, { sabote });
  const l = {
    livres: livres(ordres, t),
    rituels: prochainsRituels(automations, rituels, t),
    silencieux: s.silencieux,
    nonMesures: s.nonMesures,
  };
  return { ...l, affiche: l.livres.length + l.rituels.length + l.silencieux.length > 0 };
}
