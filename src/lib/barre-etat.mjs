// LA BARRE D'ETAT 1n ET LE DETAIL DU CONTEXTE 1q + 1r : ce que chaque cellule
// dit, et ce qu'elle ne sait pas.
//
// Refonte V7, lot 2c (ordre du 11/09 14h20, go du 2c a 16h09). Maquette
// berlioz-panneaux.js `sbarHTML` et `detailHTML` ; canva 1n, 1q et 1r. Module
// PUR (patron flotte.mjs / contexte-detail.mjs) : il decide, StatusBar.tsx et
// ContexteDetail.tsx mettent en forme.
//
// L'INVARIANT DE LA BARRE (spec §2) : `null` se rend autrement que `0` et que
// vide. Chaque cellule porte donc un ETAT - "mesure", "non-mesure", "conserve"
// (la derniere valeur d'un agent arrete, dite comme telle), "sans-objet" (rien a
// mesurer : aucun tour en cours) - et c'est l'etat, pas la valeur, qui choisit
// le rendu. Zero sous-agent EST une mesure et s'ecrit 0.
//
// FALSIFICATION regle 9, leviers INJECTES par l'appelant (uiSabotage est
// localStorage-only, donc inerte en node) :
//   - `barre-non-mesure-comme-zero` : une cellule non mesuree se rend 0, comme
//     une mesure. C'est exactement ce que l'invariant interdit.
//   - `cache-lu-cree-confondus` : le cache lu et le cache cree se rendent comme
//     une seule somme dans les deux compteurs. C'est ce que fait resumeUsage
//     (contexte-detail.mjs, champ `cache`), que 1r separe.

const nonMesure = (cle, libelle) => ({ cle, libelle, etat: "non-mesure", valeur: null });
const borne01 = (x) => Math.max(0, Math.min(1, x));

/**
 * Les six cellules de la barre, dans l'ordre de la maquette : contexte (le seul
 * cliquable, vers le detail), modele, plan, sous-agents, canal, tour.
 *
 * @param {{ arrete?: boolean, observed?: object | null, canal?: object | null, tourDebut?: string | null, maintenant?: number }} e
 * @param {{ sabote?: boolean, modeleEcho?: boolean }} [o]  `modeleEcho` : levier
 *   existant `barre-modele-echo` (StatusBar.tsx, 31/07) - l'echo de la requete a
 *   la place du modele reellement monte.
 */
export function cellulesBarre(
  { arrete = false, enCours = false, observed = null, canal = null, tourDebut = null, maintenant = Date.now() } = {},
  { sabote = false, modeleEcho = false } = {},
) {
  const cellules = [];
  const ctx = observed?.context;

  // CONTEXTE : le pourcentage de getContextUsage (source unique, Lot 3), lu tel
  // quel. Arrete, la derniere valeur connue est CONSERVEE et le dit.
  if (arrete) {
    cellules.push(
      ctx?.total_tokens != null
        ? { cle: "contexte", libelle: "Contexte", etat: "conserve", valeur: ctx.total_tokens }
        : nonMesure("contexte", "Contexte"),
    );
  } else if (ctx?.source === "mesure" && ctx.percent != null) {
    cellules.push({
      cle: "contexte",
      libelle: "Contexte",
      etat: "mesure",
      valeur: Math.round(ctx.percent),
      ratio: borne01(ctx.percent / 100),
      tokens: ctx.total_tokens ?? null,
      fenetre: ctx.window ?? null,
    });
  } else {
    cellules.push(nonMesure("contexte", "Contexte"));
  }

  // MODELE REELLEMENT MONTE (cle primaire de result.modelUsage), jamais l'echo
  // de system/init - sauf sous le levier existant.
  const modele = modeleEcho ? (observed?.model ?? null) : (observed?.model_usage?.primary ?? null);
  cellules.push(modele ? { cle: "modele", libelle: "Modèle", etat: "mesure", valeur: modele } : nonMesure("modele", "Modèle"));

  // PLAN : lu dans les appels TodoWrite. Absent n'est pas "0 sur 0".
  const p = observed?.plan;
  const pas = p ? (p.etape ?? p.faits) : null;
  cellules.push(
    p && p.total != null && pas != null
      ? {
          cle: "plan",
          libelle: "Plan",
          etat: "mesure",
          valeur: `${pas}/${p.total}`,
          enCours: p.en_cours ?? null,
          sousAgentMasque: !!p.sous_agent_masque,
        }
      : { ...nonMesure("plan", "Plan"), sousAgentMasque: !!p?.sous_agent_masque },
  );

  // SOUS-AGENTS : zero EST une mesure, et s'ecrit 0.
  cellules.push(
    observed?.subagents
      ? { cle: "sous-agents", libelle: "Sous-agents", etat: "mesure", valeur: observed.subagents.running?.length ?? 0 }
      : nonMesure("sous-agents", "Sous-agents"),
  );

  // CANAL : son nom, et s'il est coupe. Arrete sans canal : "en veille"
  // (semantique de la barre de juillet, gardee).
  if (canal) {
    cellules.push({
      cle: "canal",
      libelle: "Canal",
      etat: "mesure",
      valeur: String(canal.connector ?? "").replace(/^tg:/, "@"),
      coupe: !!canal.down,
    });
  } else if (arrete) {
    cellules.push({ cle: "canal", libelle: "Canal", etat: "sans-objet", valeur: "en veille" });
  } else {
    cellules.push(nonMesure("canal", "Canal"));
  }

  // TOUR : la duree du tour EN COURS, en direct. "En cours" est le statut du
  // moteur (`working`, celui de la puce d'en-tete), pas `observed.busy`, qui
  // reste vrai apres une salve d'outils sans `result`. Au repos, il n'y a pas de
  // tour, et ce n'est pas une absence de mesure. En cours sans debut datable
  // (garde anti faux-vert de debutTourValide) : non mesure, jamais une duree
  // perimee.
  if (enCours) {
    cellules.push(
      tourDebut
        ? { cle: "tour", libelle: "Tour", etat: "mesure", valeur: Math.max(0, maintenant - Date.parse(tourDebut)), direct: true }
        : nonMesure("tour", "Tour"),
    );
  } else {
    cellules.push({ cle: "tour", libelle: "Tour", etat: "sans-objet", valeur: "aucun" });
  }

  // FORME INTERDITE, sous levier : le non mesure devient un zero mesure.
  if (sabote) return cellules.map((c) => (c.etat === "non-mesure" ? { ...c, etat: "mesure", valeur: 0 } : c));
  return cellules;
}

/**
 * Les compteurs de session du detail (1r), le cache lu et le cache cree
 * SEPARES (state.mjs l.387-388 les cumule separement). null tant qu'aucun tour :
 * des zeros ne s'affichent pas comme une mesure.
 *
 * Le COUT est le cumul des `total_cost_usd` des messages result (state.mjs
 * l.389) : "cumule", pas "de la conversation" - sa remise a zero a chaque
 * session n'a pas ete examinee (state.mjs, NON_EXAMINES, "usage").
 */
export function compteursSession(usage, { sabote = false } = {}) {
  if (!usage || (usage.turns ?? 0) === 0) return null;
  const lu = usage.cache_read_input_tokens ?? 0;
  const cree = usage.cache_creation_input_tokens ?? 0;
  return {
    entree: usage.input_tokens ?? 0,
    sortie: usage.output_tokens ?? 0,
    cache_lu: sabote ? lu + cree : lu,
    cache_cree: sabote ? lu + cree : cree,
    tours: usage.turns ?? 0,
    duree_ms: usage.duration_ms ?? 0,
    cout_usd: usage.cost_usd ?? 0,
  };
}

export const CASES_DAMIER = 50;
const PASTILLES = ["encre", "hachure", "hachure-orange", "orange"];
const LIBRE = /free|libre/i;

/**
 * Le damier du contexte (1q) : une case = la fenetre divisee par 50 (4K pour
 * 200K, comme la maquette ; 20K pour une fenetre d'un million). Les quatre plus
 * grosses categories ont chacune leur texture, les suivantes sont regroupees
 * sous "Autres" (texture a part, rien de fondu en silence). L'espace libre est
 * la categorie "Free space" de getContextUsage si elle est rendue, sinon la
 * fenetre moins l'occupe.
 *
 * @param {{ repartition: { categories: { name: string, tokens: number }[] } | null, fenetre: number | null }} e
 * @returns null quand la repartition n'est pas mesuree : pas de damier fabrique.
 */
export function damierContexte({ repartition, fenetre }, { cases = CASES_DAMIER } = {}) {
  if (!repartition || !(fenetre > 0)) return null;
  const unite = fenetre / cases;
  const occupees = (repartition.categories ?? [])
    .filter((c) => !LIBRE.test(c.name) && (c.tokens ?? 0) > 0)
    .sort((a, b) => b.tokens - a.tokens);
  const tetes = occupees.slice(0, PASTILLES.length);
  const reste = occupees.slice(PASTILLES.length);
  const legende = tetes.map((c, i) => ({ nom: c.name, tokens: c.tokens, pastille: PASTILLES[i] }));
  if (reste.length) {
    legende.push({ nom: "Autres", tokens: reste.reduce((t, c) => t + c.tokens, 0), pastille: "cadre", detail: reste.map((c) => c.name) });
  }
  const casesRemplies = [];
  for (const l of legende) {
    const n = Math.round(l.tokens / unite);
    for (let i = 0; i < n && casesRemplies.length < cases; i++) casesRemplies.push(l.pastille);
  }
  const occupe = legende.reduce((t, l) => t + l.tokens, 0);
  const libreRendu = (repartition.categories ?? []).find((c) => LIBRE.test(c.name));
  const libreTokens = libreRendu ? libreRendu.tokens : Math.max(0, fenetre - occupe);
  while (casesRemplies.length < cases) casesRemplies.push("libre");
  const pct = (t) => Math.round((t / fenetre) * 100);
  return {
    unite,
    cases: casesRemplies,
    legende: legende.map((l) => ({ ...l, pct: pct(l.tokens) })),
    libre: { tokens: libreTokens, pct: pct(libreTokens) },
  };
}

/** Un chronometre de tour : "02:41", "1:02:41" au-dela d'une heure. */
export function chronometre(ms) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const deux = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${deux(m)}:${deux(r)}` : `${deux(m)}:${deux(r)}`;
}
