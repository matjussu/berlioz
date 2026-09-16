// Agregation d'etat projet. AUCUNE SAISIE : tout est deduit de ce que les
// agents produisent deja (bus, audit du hub, git local).
//
// Regle d'etancheite (CONTRACT v0.2) : le rattachement se fait UNIQUEMENT
// par order.payload.project. Aucune heuristique - un ordre sans projet
// tombe en "non classe", meme s'il n'existe qu'un seul projet. Deviner
// afficherait un etat faux, ce qui est pire que de ne rien afficher.

import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { readJsonl, listProjects, projectDir, racineProjet } from "./model.mjs";
import { scanAssets, scanLangages } from "./scan.mjs";
import { sabotaged } from "../sabotage.mjs";

// SOURCE UNIQUE, partagee avec les ecrans (src/lib/non-classe.mjs). Ce fichier
// portait le litteral et les ecrans en portaient un autre : le badge « non
// rattaché » ne s'affichait jamais et la fiche rendait la chaine technique.
// Meme convention que status-agent.mjs, deja partage front/back.
export { NON_CLASSE as UNCLASSIFIED } from "../../../src/lib/non-classe.mjs";
import { NON_CLASSE as UNCLASSIFIED } from "../../../src/lib/non-classe.mjs";

// PREDICAT PARTAGE (src/lib/etat-ordre.mjs), le meme fichier physique servi au
// telephone et importe par le bundle du poste. Le registre s'en sert pour la
// partition fait / a-faire : le redire ici serait une seconde occasion de
// diverger, exactement le defaut du 01/08 (deux surfaces, deux comptes).
import { estOuvert } from "../../../src/lib/etat-ordre.mjs";
// FORME ET RESOLUTION DES LIENS UTILES : module PUR partage avec le bureau
// (le telephone, lui, recoit le resultat deja normalise). Voir le bloc `links`
// plus bas pour la raison pour laquelle la normalisation vit ici.
import { listeLiensAffichee, normaliserLiens, resoudreDepot } from "../../../src/lib/liens-projet.mjs";

import { calculerDependances } from "./dependances.mjs";
import { MagasinArbitrages, STATUTS } from "../decisions/magasin.mjs";

/**
 * LES ARBITRAGES REPONDUS D'UN PROJET, rendus dans la forme d'une decision de
 * projet.
 *
 * MEME OBJET, DEUX ETATS - correction de conception de Matteo du 31/07 : un
 * arbitrage est une decision pas encore prise, une decision de projet est la
 * meme une fois repondue. Il n'y a donc rien a recopier au moment de repondre :
 * la consignation est une LECTURE, et c'est ce qui la rend incapable de
 * diverger de la source.
 *
 * Ecrire une seconde fois dans `decisions.jsonl` aurait cree deux registres du
 * meme fait, donc un jour deux verites - exactement ce que la spec interdit.
 *
 * `rationale` porte la RECOMMANDATION de l'agent, pas la reponse : la reponse
 * est le titre de la decision, le motif est ce qui a ete propose pour la
 * prendre. Le contexte suit quand il existe.
 */
export function decisionsDepuisArbitrages(workspaceDir, slug) {
  const magasin = new MagasinArbitrages({
    dir: path.join(workspaceDir, "services", "decisions"),
  });
  return magasin
    .liste({ statut: STATUTS.REPONDU })
    .filter((a) => a.projet === slug)
    .map((a) => ({
      id: a.id,
      title: a.question,
      rationale: [
        a.reponse?.texte ? `Réponse : ${a.reponse.texte}` : null,
        `Recommandation de ${a.agent} : ${a.recommandation}`,
        a.contexte ? `Contexte : ${a.contexte}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
      by: a.reponse?.par ?? "matteo",
      at: a.repondu_le,
      // PROVENANCE NOMMEE : ces decisions ne viennent pas du meme endroit que
      // celles de `decisions.jsonl`, et un ecran qui voudrait remonter a la
      // question doit savoir ou chercher.
      origine: "arbitrage",
    }));
}

const HOURS = 3600_000;
const JOUR = 24 * HOURS;

/**
 * STATUT D'ACTIVITE d'un projet, DERIVE du dernier commit - honnete, zero saisie
 * (chantier metadonnees derivees, 27/08). Il enrichit l'Actif/Archive d'avant, qui
 * ne connaissait que le flag `archived`.
 *
 * Le flag `archived` l'emporte TOUJOURS (un projet range a la main est archive,
 * quoi qu'en dise git). Sinon, l'age du DERNIER commit tranche :
 *   <= 7 j   "actif"     ; <= 30 j  "inactif"    ; > 30 j   "archive".
 *
 * PAS DE COMMIT CONNU (projet sans git, depot illisible) : on ne DEDUIT pas un
 * statut d'activite qu'on n'a pas mesure. Repli sur le flag - "actif" si non
 * archive - exactement l'en-tete d'avant ce lot. Ne jamais inventer "inactif" ou
 * "archive" d'une absence de mesure.
 *
 * PUR et `now` INJECTABLE : testable sans horloge reelle.
 *
 * FALSIFICATION (regle 9) : statut-ignore-age court-circuite les seuils et rend
 * toujours "actif" -> un depot au dernier commit vieux de mois affiche Actif ; la
 * garantie "le statut suit l'activite reelle" rougit.
 */
export function deriverStatut(dernierCommitMs, archived, now = Date.now()) {
  if (archived) return "archive";
  if (!dernierCommitMs) return "actif"; // pas de mesure -> repli sur le flag (non archive)
  if (sabotaged("statut-ignore-age")) return "actif";
  const age = now - dernierCommitMs;
  if (age <= 7 * JOUR) return "actif";
  if (age <= 30 * JOUR) return "inactif";
  return "archive";
}

/** Lit toutes les enveloppes du bus (inbox de chaque participant). */
function readAllEnvelopes(workspaceDir) {
  const seen = new Map(); // id -> enveloppe (dedup : une enveloppe est dans 2 boites)
  const roots = [
    path.join(workspaceDir, "agents"),
    path.join(workspaceDir, "connectors"),
    path.join(workspaceDir, "services"),
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const name of fs.readdirSync(root)) {
      for (const box of ["inbox.jsonl", "outbox.jsonl"]) {
        const f = path.join(root, name, "bus", box);
        for (const env of readJsonl(f)) {
          if (!seen.has(env.id)) seen.set(env.id, env);
        }
      }
    }
  }
  return [...seen.values()].sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
}

/**
 * Projet d'un ordre. SEULE source : le champ project du payload.
 * Le sabotage `project-guess` active une devinette (rattacher au projet
 * unique s'il n'y en a qu'un) : la garantie d'etancheite doit rougir.
 */
function projectOfOrder(orderEnv, knownProjects) {
  const declared = orderEnv?.payload?.project;
  if (declared) return declared;
  // Sabotage : rattache au premier projet connu. La devinette interdite
  // n'est pas "rattacher quand il n'y a qu'un projet", c'est rattacher un
  // ordre qui ne declare rien - quel que soit le pretexte. Le sabotage doit
  // donc s'activer des qu'un projet existe, sinon il resterait sans effet
  // sur un banc a plusieurs projets et l'etancheite passerait pour
  // infalsifiable a tort.
  if (sabotaged("project-guess") && knownProjects.length > 0) {
    return knownProjects[0].slug;
  }
  return UNCLASSIFIED;
}

/** Etat d'un ordre reconstitue depuis la chronologie du bus. */
/**
 * CLOTURES : ce que l'HUMAIN a marque comme fini, a distinguer de ce que
 * l'agent a LIVRE.
 *
 * Le bus dit qu'un agent a livre (`order-done`). Il ne dit pas, et ne peut pas
 * dire, que l'humain a regarde, integre, et considere l'affaire close. Fondre
 * les deux ferait disparaitre le second - un ordre livre resterait pour
 * toujours dans "livre", ou pire, une cloture serait DEDUITE du temps ecoule,
 * ce qui serait une valeur inventee.
 *
 * Journal append-only : "j'ai clos" puis "je rouvre" laissent les deux traces.
 * La DERNIERE entree par ordre fait foi.
 */
function cloturesDepuisDisque(workspaceDir) {
  const clos = new Map();
  for (const e of readJsonl(path.join(workspaceDir, "clotures.jsonl"))) {
    if (!e?.order_id) continue;
    clos.set(e.order_id, e.rouvert ? null : e);
  }
  return clos;
}

/**
 * TYPES QUI PARLENT D'UN ORDRE. Le bus transporte bien autre chose - info,
 * ping, channel-in, approbations - et ceux-la n'ont aucune raison de porter un
 * `order_id`. Les compter comme "jetes" ferait un compteur qui compte tout,
 * c'est-a-dire un compteur qui n'apprend rien.
 */
const TYPES_ORDRE = new Set(["order", "order-ack", "order-blocked", "order-unblock", "order-done", "merge-done", "verdict"]);
const TYPES_RETOUR = new Set(["order-ack", "order-blocked", "order-unblock", "order-done", "merge-done", "verdict"]);

/**
 * @param {object[]} envelopes
 * @param {object[]} knownProjects
 * @param {Map} clotures
 * @param {object[]} [rejets] collecteur OPTIONNEL des enveloppes non retenues.
 *        Passe par l'appelant qui veut les exposer ; absent, le comportement est
 *        exactement celui d'avant.
 */
export function ordersFromBus(envelopes, knownProjects, clotures = new Map(), rejets = null) {
  const orders = new Map(); // order_id -> etat
  // Retours vus AVANT leur ordre. Leur sort ne se decide qu'a la fin : le tri se
  // fait par `ts`, et deux enveloppes du meme instant sortent dans l'ordre des
  // dossiers sur le disque. Trancher pendant la boucle classerait orphelin un
  // retour dont l'ordre arrive une ligne plus loin.
  const enAttente = [];
  // CONTRACT v0.5 : verdicts accumules PAR ordre, HORS des objets ordre. Une cle
  // temporaire posee sur `cur` ferait rougir la partition mobile
  // (verifierProjectionOrdre exige que toute cle produite soit declaree). L'etat
  // courant se calcule apres la boucle, quand le done_id final de chaque ordre
  // est connu.
  const verdictsParOrdre = new Map();
  for (const env of envelopes) {
    const oid = env.payload?.order_id;
    if (!oid) {
      // CE QUI EST JETE ICI : une enveloppe qui PARLE d'un ordre sans dire
      // lequel. C'est un producteur mal forme, pas du trafic normal.
      if (rejets && TYPES_ORDRE.has(env.type)) {
        rejets.push({
          motif: "sans-identifiant",
          type: env.type,
          from: env.from,
          to: env.to,
          at: env.ts,
          id: env.id,
        });
      }
      continue;
    }
    if (env.type === "order") {
      orders.set(oid, {
        order_id: oid,
        title: env.payload.title ?? oid,
        project: projectOfOrder(env, knownProjects),
        from: env.from,
        to: env.to,
        priority: env.payload.priority ?? "normal",
        deadline: env.payload.deadline ?? null,
        // CONTRACT v0.4. Optionnel : absent, il vaut liste vide et l'ordre se
        // comporte exactement comme avant. Repris VERBATIM, y compris les
        // identifiants que le bus ne connait pas - c'est le calcul qui dira
        // qu'ils sont inconnus, pas la lecture qui les jettera en silence.
        depends_on: Array.isArray(env.payload.depends_on) ? env.payload.depends_on : [],
        dispatched_at: env.ts,
        status: "dispatched",
        acked_at: null,
        blocked: null,
        done_at: null,
        summary: null,
        artifacts: [],
        // ---- Lot C (26/08), badge DEV-ONLY (pivot 04/09) : BADGE "sur main".
        // L'entree en Livree reste order-done ; ces champs portent le badge, ils
        // n'ouvrent PAS la Livree (dont l'archivage est desormais MANUEL, clos).
        // head_sha (Form 2) alimente sur_main, derive par enrichirSurMain (git,
        // dev-only). merge_sha/merge_done_at : vestiges de merge-done (enveloppe
        // sans producteur), plus lus -> retrait dedie backloggé. Toujours presents
        // (defauts) pour que la partition mobile (projection-ordre) les declare.
        merge_sha: null,
        merge_done_at: null,
        head_sha: null,
        sur_main: false,
        // ---- CONTRACT v0.5 : preuve et verdict. Optionnels, additifs, verbatim.
        // preuve_attendue vient de l'ordre (repris sans filtre, comme depends_on) ;
        // preuve_livree se pose a la livraison ; verdict se derive apres la boucle ;
        // done_id = id de la DERNIERE livraison, sert au calcul du verdict perime.
        // Les quatre cles sont declarees dans la partition mobile (ecartees).
        preuve_attendue: Array.isArray(env.payload.preuve_attendue) ? env.payload.preuve_attendue : [],
        preuve_livree: [],
        verdict: null,
        done_id: null,
      });
      continue;
    }
    const cur = orders.get(oid);
    if (!cur) {
      // REPONSE A UN ORDRE QU'ON N'A PAS ENCORE VU. On ne l'invente toujours
      // pas - c'est la regle et elle est bonne - mais on cesse de la jeter en
      // SILENCE. Le cas grave est un `order-blocked` : une raison de blocage
      // qui disparait sans que personne ne sache qu'elle a existe.
      // sabotage verdict-hors-retour : "verdict" quitte TYPES_RETOUR -> un
      // verdict pour un ordre inconnu n'est plus mis en attente donc DISPARAIT
      // en silence au lieu d'etre compte en retour-orphelin (levier VERDICT-ORPHELIN).
      const typesRetour = sabotaged("verdict-hors-retour")
        ? new Set([...TYPES_RETOUR].filter((t) => t !== "verdict"))
        : TYPES_RETOUR;
      if (rejets && typesRetour.has(env.type)) enAttente.push(env);
      continue;
    }
    if (env.type === "order-ack") {
      cur.acked_at = env.ts;
      if (cur.status === "dispatched") cur.status = "acked";
    } else if (env.type === "order-blocked") {
      cur.status = "blocked";
      cur.blocked = { reason: env.payload.reason ?? null, at: env.ts };
    } else if (env.type === "order-unblock") {
      if (cur.status === "blocked") cur.status = "acked";
      cur.blocked = null;
    } else if (env.type === "order-done") {
      cur.status = "done";
      cur.done_at = env.ts;
      cur.summary = env.payload.summary ?? null;
      cur.artifacts = env.payload.artifacts ?? [];
      // Form 2 (04/09) : l'agent porte la tete de SA branche (git rev-parse HEAD),
      // deja poussee a l'instant du done. Une fois la PR mergee EN --merge, ce sha
      // devient ancetre d'origin/main -> estSurMain le derive (badge sur_main),
      // sans aucune enveloppe merge-done. COUPLAGE --merge : sous --squash, la
      // branche est reecrite, ce sha n'est PLUS ancetre -> sur_main reste false ->
      // la carte NE S'ARCHIVE PAS (elle reste VISIBLE en Livree, pas de disparition
      // a tort : echec vers "survit"). C'est le cas 2 du G falsifiable qui le garde.
      cur.head_sha = env.payload.head_sha ?? null;
      // CONTRACT v0.5. La preuve livree accompagne la livraison. done_id =
      // identite de CETTE livraison : une re-livraison (order-done posterieur)
      // l'ecrase, et c'est ce qui permet de dire qu'un verdict anterieur ne juge
      // plus la derniere livraison.
      // sabotage preuve-livree-non-projetee : la preuve livree n'est PAS lue ->
      // elle manque sur l'ordre projete (levier PROJECTION-PREUVE-LIVREE ; sans
      // lui, preuve_livree n'avait aucun levier isole, sa projection n'etait
      // co-testee que dans PROJECTION-TROIS - reserve detclau R2, regle 9).
      cur.preuve_livree = sabotaged("preuve-livree-non-projetee")
        ? []
        : Array.isArray(env.payload.preuve_livree)
          ? env.payload.preuve_livree
          : [];
      cur.done_id = env.id;
    } else if (env.type === "verdict") {
      // CONTRACT v0.5. Accumule hors de `cur` (cf verdictsParOrdre). cible =
      // reply_to = l'order-done juge : c'est ce lien qui distingue un verdict
      // courant d'un verdict depasse par une re-livraison. `by` = env.from,
      // impose par le canal (le verdict porte l'identite reelle de son emetteur).
      // sabotage verdict-non-projete : la branche est un no-op -> le verdict
      // manque sur l'ordre projete (levier PROJECTION-TROIS).
      if (!sabotaged("verdict-non-projete")) {
        const liste = verdictsParOrdre.get(oid) ?? [];
        liste.push({
          statut: env.payload.statut ?? null,
          preuves: Array.isArray(env.payload.preuves) ? env.payload.preuves : [],
          note: env.payload.note ?? null,
          at: env.ts,
          by: env.from,
          cible: env.reply_to ?? null,
        });
        verdictsParOrdre.set(oid, liste);
      }
    } else if (env.type === "merge-done") {
      // Le livrable de l'ordre a ete merge. On POSE le sha du merge et l'instant
      // (lecture pure). Le badge "sur main" (verification git merge-base) est
      // calcule plus tard par enrichirSurMain. L'entree en Livree ne depend PAS
      // de ceci : elle reste sur order-done (modele badge, decision Matteo 26/08 ;
      // on ne bloque pas la progression sur un merge groupe).
      cur.merge_sha = env.payload.merge_sha ?? null;
      cur.merge_done_at = env.ts;
    }
  }
  // CONTRACT v0.5 - LE VERDICT COURANT ET LE PERIME. Le done_id final de chaque
  // ordre est maintenant connu. Un verdict est COURANT s'il vise la DERNIERE
  // livraison (cible === done_id) ; le dernier par `ts` parmi ceux-la fait foi
  // (meme semantique de projection que order-ack/blocked/unblock). Un verdict qui
  // ne vise pas la derniere livraison EXISTE encore mais ne la juge plus : il est
  // retenu MARQUE perime, jamais affiche comme un vert sur une livraison qui a
  // change. Un verdict sans cible (reply_to absent) n'est jamais courant.
  for (const [oid, liste] of verdictsParOrdre) {
    const cur = orders.get(oid);
    if (!cur || liste.length === 0) continue;
    const parTs = [...liste].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    // sabotage verdict-ignore-cible : le calcul ignore reply_to (tous les
    // verdicts sont "courants", le dernier par ts gagne sans verifier la cible)
    // -> faux vert sur une re-livraison non jugee (levier VERDICT-PERIME).
    const courants = sabotaged("verdict-ignore-cible")
      ? parTs
      : cur.done_id
        ? parTs.filter((v) => v.cible === cur.done_id)
        : [];
    if (courants.length) {
      cur.verdict = { ...courants[courants.length - 1], perime: false };
    } else {
      cur.verdict = { ...parTs[parTs.length - 1], perime: true };
    }
  }
  // LE SORT DES RETOURS EN ATTENTE, tranche une fois la chronologie epuisee.
  //
  // DEUX CAS, et les confondre serait mentir sur la gravite :
  //   orphelin  l'ordre est INCONNU du bus, meme a la fin. Le retour n'est
  //             rattachable a rien : c'est un producteur qui repond a un ordre
  //             que personne n'a vu passer.
  //   hors-ordre l'ordre EXISTE, mais il a ete lu apres son retour. Le retour
  //             est perdu alors qu'il etait rattachable - c'est un defaut de
  //             lecture, pas de producteur, et il est plus grave.
  if (rejets) {
    for (const env of enAttente) {
      const connu = orders.has(env.payload.order_id);
      rejets.push({
        motif: connu ? "retour-hors-ordre" : "retour-orphelin",
        type: env.type,
        order_id: env.payload.order_id,
        from: env.from,
        to: env.to,
        at: env.ts,
        id: env.id,
        raison: env.payload.reason ?? null,
      });
    }
  }

  const liste = [...orders.values()];

  // FERMETURE TRANSITIVE DE L'AVAL. Calculee ICI, une fois, et posee sur
  // chaque ordre : l'interface doit pouvoir dire "trois ordres a l'arret
  // derriere celui-ci" sans refaire le graphe. Un calcul refait cote ecran
  // serait un second exemplaire de la regle, donc une seconde occasion de
  // diverger.
  // CLOS n'est pas un cinquieme statut du bus : c'est une couche HUMAINE
  // par-dessus. Un ordre clos reste `done` cote bus - on n'ecrase pas ce que
  // les agents ont dit, on ajoute ce que l'humain en a fait.
  for (const o of liste) {
    const c = clotures.get(o.order_id) ?? null;
    o.clos = c ? { at: c.at, note: c.note ?? null, by: c.by ?? "ui" } : null;
  }

  const deps = calculerDependances(liste);
  for (const o of liste) {
    const d = deps.get(o.order_id);
    o.aval_bloque = d.aval;
    o.aval_ids = d.aval_ids;
    // Un cycle est une ERREUR DE DISPATCH, pas une donnee. Il remonte en clair
    // jusqu'a l'ecran plutot que d'etre corrige en silence.
    o.cycle = d.cycle;
    o.amont_inconnu = d.amont_inconnu;
  }
  return liste;
}

/**
 * LE REGISTRE (BACKLOG DURABLE) d'un projet - sa MEMOIRE LONGUE, a distinguer du
 * planning (le Kanban du jour, ephemere, qui se reset au /clear).
 *
 * IL NE LIT QUE LE BUS DURABLE ET LES CHANTIERS. Il n'a AUCUN acces au magasin de
 * planning : `magasinPlanning` vit dans le superviseur, en memoire, et n'est
 * JAMAIS passe a buildDigest ni a cette fonction. La separation registre/planning
 * est donc STRUCTURELLE, pas gardee par un filtre - une carte qui n'existe QUE
 * dans le planning n'a aucun chemin jusqu'ici. C'est pourquoi il n'existe PAS de
 * levier "registre-montre-planning" : il serait artificiel (regle 9). Le temoin
 * de la separation est POSITIF (une carte planning-only n'apparait pas) et
 * structurel (cette fonction ne prend que orders + chantiers).
 *
 * DEUX FACES :
 *   fait    = les ordres FINIS (livres par l'agent OU clos par l'humain), avec
 *             leur DATE. C'est ce qui fait la memoire longue : le planning laisse
 *             tomber le fini a chaque reset, le registre le GARDE.
 *   a_faire = les ordres ENCORE OUVERTS (predicat partage estOuvert : ni livre ni
 *             clos) + les chantiers saisis sans ordre. Un chantier n'a pas d'agent.
 * Groupe par agent, TITRES lisibles (le titre de l'ordre, jamais un slug).
 *
 * FALSIFICATION (regle 9) : registre-clos-reste-a-faire filtre "a faire" sur
 * status !== "done" au lieu de estOuvert -> un ordre CLOS-non-livre (range par
 * l'humain sans avoir ete livre) reste dans "a faire". La garantie "le fini ne
 * revient pas comme a-faire" rougit.
 */
export function deriverRegistre(orders, chantiersOuverts = []) {
  const fini = orders.filter((o) => !estOuvert(o)); // done OU clos
  const ouverts = orders.filter((o) =>
    sabotaged("registre-clos-reste-a-faire") ? o.status !== "done" : estOuvert(o)
  );
  const faitItems = fini.map((o) => ({
    order_id: o.order_id,
    title: o.title,
    agent: o.to,
    // La DATE du fini : la livraison si elle existe, sinon la cloture humaine.
    at: o.done_at ?? o.clos?.at ?? null,
  }));
  const aFaireItems = [
    ...ouverts.map((o) => ({ order_id: o.order_id, title: o.title, agent: o.to })),
    ...chantiersOuverts.map((c) => ({ chantier_id: c.id, title: c.title, agent: null })),
  ];
  return { fait: grouperParAgent(faitItems), a_faire: grouperParAgent(aFaireItems) };
}

/** Groupe des items {agent, ...} par agent, ordre deterministe (slug). Les items
 *  sans agent (les chantiers) tombent dans un groupe agent=null, place en tete. */
function grouperParAgent(items) {
  const groupes = new Map();
  for (const it of items) {
    const cle = it.agent ?? "";
    if (!groupes.has(cle)) groupes.set(cle, { agent: it.agent ?? null, items: [] });
    groupes.get(cle).items.push(it);
  }
  return [...groupes.values()].sort((a, b) =>
    String(a.agent ?? "").localeCompare(String(b.agent ?? ""))
  );
}

/** Approbations en attente et decisions recentes, lues dans le hub. */
function approvalsOf(workspaceDir, orderIndex) {
  const qf = path.join(workspaceDir, "services", "hub", "queue.json");
  if (!fs.existsSync(qf)) return { pending: [], recent: [] };
  const q = Object.values(JSON.parse(fs.readFileSync(qf, "utf8")));
  const withProject = (e) => ({
    ...e,
    // une approbation herite du projet de l'agent SEULEMENT via son ordre ;
    // sans ordre identifie, elle reste non classee.
    project: orderIndex.byAgent.get(e.agent) ?? UNCLASSIFIED,
  });
  return {
    pending: q.filter((e) => e.status === "pending").map(withProject),
    recent: q.filter((e) => e.status !== "pending").slice(-20).map(withProject),
  };
}

/** Activite git LOCALE d'un depot. Aucun appel reseau. */
export function gitActivity(repoPath) {
  const git = (args) =>
    execFileSync("git", ["-C", repoPath, ...args], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  if (!fs.existsSync(path.join(repoPath, ".git")))
    return { path: repoPath, available: false, reason: "pas un depot git" };
  try {
    const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
    const status = git(["status", "--porcelain"]);
    // On ne garde QUE `%aI` (horodatage ISO). Le `%ar` ("N seconds ago") a ete
    // RETIRE le 23/07 : c'est un temps RELATIF, il n'a rien a faire dans le
    // digest, qui est un CACHE PUR (D4). Il DERIVE entre deux reconstructions
    // qui franchissent une frontiere de seconde ("0 seconds ago" -> "1 second
    // ago") - c'etait la cause du flaky D4 (prouve deterministe : 15/15 avec un
    // simple delai de 1.1 s, sans aucune pression disque). Un cache ne cache
    // jamais un temps relatif : servi 5 min plus tard, il mentirait. Si un
    // affichage relatif est un jour voulu, il se CALCULE de `at` (via
    // formatRelative cote interface), jamais d'un `when` cache. Meme motif que
    // le lot enum-status : le type declarait un champ que la prod produisait -
    // le retrait aligne les deux bouts.
    const commits = git([
      "log",
      "-10",
      "--pretty=format:%h|%an|%aI|%s",
    ])
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        // Lockstep avec le format ci-dessus : 4 champs, `at` en 3e position.
        const [sha, author, at, ...rest] = l.split("|");
        return { sha, author, at, subject: rest.join("|") };
      });
    // LE NOMBRE TOTAL DE COMMITS (retouches R2 du lot 4, ordre 2026-09-15-1108).
    // `commits` ci-dessus est une liste TRONQUEE a 10 : sa longueur n'est pas un
    // total, et l'afficher comme tel serait le chiffre extrapole que la recette
    // interdit. `git rev-list --count HEAD` compte tout ce qui est joignable
    // depuis HEAD, en local, sans reseau.
    //
    // UN DEPOT SUPERFICIEL (clone --depth) N'A PAS SON HISTOIRE : son compte
    // serait vrai pour la copie et faux pour le projet. Il rend donc `null`,
    // c'est-a-dire « non mesure », jamais un nombre. Meme chose si git echoue :
    // le reste de l'activite reste lisible.
    //
    // sabotage commits-total-extrapole : rend la longueur de la liste tronquee.
    let commits_total = null;
    if (sabotaged("commits-total-extrapole")) {
      commits_total = commits.length;
    } else {
      try {
        if (git(["rev-parse", "--is-shallow-repository"]) !== "true") {
          const n = Number(git(["rev-list", "--count", "HEAD"]));
          commits_total = Number.isInteger(n) ? n : null;
        }
      } catch {
        commits_total = null;
      }
    }
    // URL du remote : lecture LOCALE de la config git, aucun appel reseau et
    // aucun token. Sert a proposer le lien du depot. Un depot sans remote
    // renvoie null - l'UI n'affiche alors pas de lien plutot qu'un lien mort.
    let remote = null;
    try {
      remote = git(["remote", "get-url", "origin"]) || null;
    } catch {
      remote = null;
    }

    return {
      path: repoPath,
      available: true,
      branch,
      remote,
      clean: status.length === 0,
      dirty_files: status ? status.split("\n").length : 0,
      commits,
      commits_total,
    };
  } catch (e) {
    // degradation propre : un depot illisible ne casse pas la vue
    return { path: repoPath, available: false, reason: String(e?.message || e).slice(0, 120) };
  }
}

/** Enrichissement gh SI present et authentifie. Degrade proprement sinon. */
export function ghPullRequests(repoPath) {
  try {
    const out = execFileSync(
      "gh",
      ["pr", "list", "--json", "number,title,state,isDraft", "--limit", "10"],
      { cwd: repoPath, encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"] }
    );
    return { available: true, prs: JSON.parse(out) };
  } catch {
    return { available: false, reason: "gh absent ou non authentifie" };
  }
}

// ---- Lot C (26/08) : LE BADGE "SUR MAIN" ET LE RESET QUOTIDIEN DE LIVREE.
//
// Modele tranche par Matteo : "sur main" est un BADGE, pas un gate. Une carte
// entre en Livree des order-done (fini + pushe) - on ne bloque pas la
// progression sur un merge groupe. Le badge dit ensuite si le livrable est
// REELLEMENT sur origin/main. Temoin git DUR et LOCAL (merge-base), pas gh.

// Memoisation des resultats VRAIS : un commit ancestre d'origin/main le reste
// (main ne fait que grandir). Une fois (repo, ref, sha) confirme, plus aucun
// git ni fetch - c'est ce qui evite un fetch a chaque rendu du planning.
const _ancetreMemo = new Set();

/**
 * "SUR MAIN" : le commit `sha` est-il ANCESTRE de `ref` (origin/main par defaut)
 * dans le depot LOCAL ? git merge-base --is-ancestor, aucun appel reseau (sauf
 * le fetch optionnel de rafraichissement).
 *
 * DEGRADE PROPREMENT : depot absent, sha inconnu, git en erreur -> false, jamais
 * d'exception (une vue ne tombe pas parce qu'un depot est illisible). exit 1 de
 * merge-base = "pas ancestre" (false NORMAL, pas une erreur) : d'ou spawnSync qui
 * lit le status, la ou execFileSync jetterait sur exit 1 et confondrait "pas
 * ancestre" avec "git casse".
 *
 * FALSIFICATION (regle 9) : sur-main-toujours-vrai court-circuite le check (rend
 * true sans verifier) -> le badge annonce "sur main" a tort.
 */
export function estSurMain(repoPath, sha, { ref = "origin/main", fetch = false } = {}) {
  if (sabotaged("sur-main-toujours-vrai")) return true;
  if (!repoPath || !sha) return false;
  const cle = `${repoPath}\0${ref}\0${sha}`;
  if (_ancetreMemo.has(cle)) return true;
  if (!fs.existsSync(path.join(repoPath, ".git"))) return false;
  try {
    if (fetch) {
      const slash = ref.indexOf("/");
      if (slash > 0) {
        spawnSync("git", ["-C", repoPath, "fetch", "--quiet", ref.slice(0, slash), ref.slice(slash + 1)], {
          timeout: 8000,
          stdio: "ignore",
        });
      }
    }
    const r = spawnSync("git", ["-C", repoPath, "merge-base", "--is-ancestor", sha, ref], {
      timeout: 5000,
      stdio: "ignore",
    });
    if (r.status === 0) {
      _ancetreMemo.add(cle);
      return true;
    }
    return false; // status 1 = pas ancestre ; tout autre = erreur -> false degrade
  } catch {
    return false;
  }
}

/**
 * ENRICHIT chaque ordre de son BADGE `sur_main` (DEV-ONLY). Separe de
 * ordersFromBus (qui reste PUR : lecture d'enveloppes, zero git) parce que le
 * badge touche le disque git. Le repo vient du PROJET de l'ordre
 * (knownProjects[].repos).
 *
 * DEV-ONLY (pivot 04/09) : un projet SANS depot (non-dev) -> sur_main = null ->
 * AUCUN badge (colonnes-planning masque le badge sur null). Un projet DEV sans
 * head_sha reste false = "pas encore sur main" (informatif). L'archivage de la
 * colonne Livree est desormais MANUEL (clore/rouvrir), il n'est PLUS derive ici.
 *
 * @param orders        ordres deja lus (ordersFromBus)
 * @param knownProjects projets (avec .repos) pour resoudre le depot
 * @param opts.fetch    rafraichit origin/main avant le check (defaut true en prod)
 */
export function enrichirSurMain(orders, knownProjects, { fetch = true } = {}) {
  const reposDe = (slug) => (knownProjects ?? []).find((p) => p.slug === slug)?.repos ?? [];
  for (const o of orders) {
    const repos = reposDe(o.project);
    if (repos.length === 0) {
      o.sur_main = null; // non-dev (projet sans depot) : aucun badge
      continue;
    }
    if (o.head_sha) {
      o.sur_main = repos.some((repo) =>
        estSurMain(repo, o.head_sha, { ref: "origin/main", fetch })
      );
    }
    // dev sans head_sha : sur_main reste false (init) = "pas encore sur main"
  }
  return orders;
}

/**
 * Construit le digest complet d'un projet. Fonction PURE vis-a-vis du
 * disque de sortie : elle lit, elle ne remplit aucun cache. C'est ce qui
 * rend digest.json supprimable sans perte (D4).
 */
export function buildDigest(workspaceDir, slug, { withGit = true, withGh = false } = {}) {
  const projects = listProjects(workspaceDir);
  const envelopes = readAllEnvelopes(workspaceDir);
  const allOrders = ordersFromBus(envelopes, projects, cloturesDepuisDisque(workspaceDir));

  const mine = allOrders.filter((o) => o.project === slug);
  const byAgent = new Map();
  for (const o of mine) byAgent.set(o.to, slug);
  const approvals = approvalsOf(workspaceDir, { byAgent });

  const now = Date.now();

  // CE QUI EST CLOS NE RECLAME PLUS RIEN (01/08).
  //
  // Les deux listes d'alerte filtraient sur le seul `status` du bus. Tant que
  // clore n'etait offert que sur un ordre LIVRE, `clos` impliquait `done` et
  // aucune des deux ne pouvait rencontrer un ordre clos - la propriete tenait
  // par accident de gate, pas par intention. Le gate tombe le 01/08 (clore est
  // le geste de Matteo, pas une consequence de ce qu'un agent a declare), donc
  // un ordre BLOQUE ou SANS ACCUSE peut desormais etre clos - et il restait
  // dans « En attente de vous » apres que l'humain l'a declare fini.
  //
  // Ces listes servent a dire CE QUI RECLAME SON ATTENTION. Il vient de dire
  // que non. Les dependances, elles, ne tiennent PAS compte de la cloture :
  // clore n'est pas livrer, et un aval debloque sur une cloture avancerait sur
  // une promesse que personne n'a tenue (voir `livre` dans dependances.mjs).
  //
  // sabotage alertes-ignorent-la-cloture : le filtre disparait et l'etat
  // d'avant revient.
  const pasClos = (o) => (sabotaged("alertes-ignorent-la-cloture") ? true : !o.clos);

  const blockers = [
    ...mine
      .filter((o) => o.status === "blocked" && pasClos(o))
      .map((o) => ({
        kind: "order-blocked",
        order_id: o.order_id,
        title: o.title,
        agent: o.to,
        reason: o.blocked?.reason ?? null,
        since: o.blocked?.at ?? o.dispatched_at,
      })),
    ...mine
      .filter(
        (o) =>
          o.status === "dispatched" &&
          pasClos(o) &&
          now - new Date(o.dispatched_at).getTime() > 24 * HOURS
      )
      .map((o) => ({
        kind: "order-sans-ack-24h",
        order_id: o.order_id,
        title: o.title,
        agent: o.to,
        since: o.dispatched_at,
      })),
    ...approvals.pending
      .filter((a) => a.project === slug)
      .map((a) => ({
        kind: "approbation-en-attente",
        approval_id: a.approval_id,
        title: a.title,
        agent: a.agent,
        risk: a.risk,
        since: a.created_at,
      })),
  ];

  // "ce qui est prevu" : deduit, jamais saisi
  const chantiersFile = path.join(projectDir(workspaceDir, slug), "chantiers.json");
  const chantiers = fs.existsSync(chantiersFile)
    ? JSON.parse(fs.readFileSync(chantiersFile, "utf8")).chantiers ?? []
    : [];
  const chantiersAvecOrdre = new Set(mine.map((o) => o.chantier).filter(Boolean));
  // Les chantiers SAISIS, exposes tels quels : c'est la colonne Backlog. Un
  // chantier n'est pas un ordre, il n'a ni agent ni echeance - le confondre
  // avec un ordre inventerait un destinataire.
  const chantiersOuverts = chantiers
    .filter((c) => !chantiersAvecOrdre.has(c.id))
    .map((c) => ({ id: c.id, title: c.title, at: c.at ?? null }));
  const prevu = [
    ...mine
      .filter((o) => o.status === "dispatched" || o.status === "acked")
      .map((o) => ({ kind: "ordre-en-cours", order_id: o.order_id, title: o.title, agent: o.to })),
    ...chantiers
      .filter((c) => !chantiersAvecOrdre.has(c.id))
      .map((c) => ({ kind: "chantier-sans-ordre", id: c.id, title: c.title })),
  ];

  // LE REGISTRE (backlog durable), a distinguer de `prevu` (le court terme du
  // pouls) et surtout du PLANNING (le Kanban ephemere). Il porte les deux faces -
  // fait avec date, a-faire - groupees par agent, et vit dans le digest pour que
  // le bureau ET le telephone le lisent. Derive du bus + chantiers, jamais du
  // magasin de planning (separation structurelle, voir deriverRegistre).
  const backlog = deriverRegistre(mine, chantiersOuverts);

  const project = projects.find((p) => p.slug === slug);
  const repos = (project?.repos ?? []).map((r) => {
    const activity = withGit ? gitActivity(r) : { path: r, available: false };
    return withGh && activity.available ? { ...activity, gh: ghPullRequests(r) } : activity;
  });

  // ASSETS = REFLET DU DOSSIER (chantier 27/08). On ne lit plus un magasin cure
  // (assets.jsonl abandonne) : on SCANNE la racine du projet et on reference les
  // documents en place. Le scan re-tourne A CHAQUE buildDigest - c'est ce qui
  // rend le reflet FRAIS (un document ajoute apparait au prochain rendu) sans
  // aucun watch. Sa fraicheur est falsifiee par digest-stale-cache (servir le
  // cache sans reconstruire), pas par un levier propre.
  const scan = scanAssets(racineProjet(project));
  const assets = scan.assets;

  // METADONNEES DERIVEES DE L'EN-TETE (chantier 27/08), honnetes et sans saisie :
  //  - langages : composition en langages de la racine, poids en bytes (scan du
  //    CODE, l'inverse du scan assets, meme exclusion des dossiers techniques) ;
  //  - derniere_activite : le DERNIER commit, pris comme le PLUS RECENT sur TOUS
  //    les depots (un projet est actif si UN de ses depots bouge) ;
  //  - statut : derive de cet age (deriverStatut), enrichit l'Actif/Archive.
  // Absents proprement quand la mesure n'existe pas (pas de racine, pas de git).
  const langages = scanLangages(racineProjet(project));
  const derniereActivite =
    repos
      .map((r) => r.commits?.[0]?.at)
      .filter(Boolean)
      .sort() // tri lexicographique d'ISO = tri chronologique
      .at(-1) ?? null;
  const statut = deriverStatut(
    derniereActivite ? new Date(derniereActivite).getTime() : null,
    project?.archived,
    now
  );
  //  - commits_total : la SOMME des totaux de TOUS les depots du projet, ou null.
  //    Un seul depot illisible ou superficiel, et le total vaut null en entier :
  //    une somme partielle presentee comme un total serait fausse sans le dire
  //    (arbitrage du 15/09, ordre 2026-09-15-1108). Sans aucun depot : null
  //    aussi ; l'ecran distingue les deux cas par `repos`, qu'il lit deja.
  //    sabotage commits-total-somme-partielle : les depots non mesures sont
  //    ignores et la somme des autres est rendue comme un total.
  const sommePartielle = sabotaged("commits-total-somme-partielle");
  const reposMesures = repos.filter((r) => r.available && Number.isInteger(r.commits_total));
  const commitsTotal =
    repos.length === 0 || (!sommePartielle && reposMesures.length !== repos.length)
      ? null
      : reposMesures.reduce((n, r) => n + r.commits_total, 0);

  // Decisions de PROJET (decisions.jsonl) : a distinguer des decisions
  // d'approbation du hub (approvals.recent) - deux natures, jamais fondues
  // dans une meme liste a l'ecran. Ce fichier avait un ecrivain et zero
  // lecteur : le verbe project.decision consignait dans le vide (22/07).
  //
  // LE FICHIER EST DEVENU UNE VUE, PAS UNE SOURCE (lot 3 du chantier 4.0).
  // Les decisions du projet sont desormais l'UNION de deux origines :
  //   - `decisions.jsonl`, ecrit par le verbe `project.decision` - le
  //     formulaire de l'ecran projet du bureau et l'intendant a l'import. Il
  //     reste alimente : consigner une decision A LA MAIN est un geste qui
  //     existe et qu'on ne retire pas ;
  //   - les ARBITRAGES REPONDUS du magasin, filtres sur l'attribut projet.
  //
  // C'est ce qui fait que ce registre se remplit SEUL. Il avait un ecrivain et
  // zero lecteur depuis le 22/07 parce qu'il fallait penser a y ecrire ; un
  // journal qu'on alimente exprès n'est jamais a jour. Celui-ci est le
  // sous-produit du travail : repondre a une question EST l'ecriture.
  //
  // LE FILTRE EST SUR L'ATTRIBUT, jamais une devinette. Un arbitrage repondu
  // sans projet n'apparait dans aucune vue projet - c'est correct, et c'est le
  // prix de ne pas recreer a la consignation la dependance qu'on a supprimee a
  // l'emission. Il reste lisible sur l'accueil, qui ne filtre pas.
  const decisions = [
    ...readJsonl(path.join(projectDir(workspaceDir, slug), "decisions.jsonl")),
    ...decisionsDepuisArbitrages(workspaceDir, slug),
    // TRI CROISSANT, et ce n'est pas un detail de gout : les deux
    // consommateurs supposent l'ORDRE D'AJOUT et l'inversent eux-memes pour
    // montrer la derniere consignee en premier (`[...items].reverse()`, ecran
    // projet du telephone et du bureau). Un tri decroissant ici leur faisait
    // afficher les PLUS ANCIENNES - la baseline visuelle l'a attrape, aucun
    // test fonctionnel ne l'aurait vu.
  ].sort((a, b) => String(a.at ?? "").localeCompare(String(b.at ?? "")));

  // LIENS UTILES DU PROJET, transportes a partir du 01/08, NORMALISES ici depuis
  // le 10/09.
  //
  // Ils s'ecrivaient dans project.json depuis toujours (model.mjs:58 et :76) et
  // n'etaient PORTES par aucun digest avant le 01/08 : ce n'etait pas un champ
  // manquant, c'etait un champ qu'aucun ecran ne POUVAIT recevoir.
  //
  // CE FICHIER EST LE SEUL A CONNAITRE L'ANCIENNE FORME. `links` s'ecrivait comme
  // une MAP cle -> url ; il se lit maintenant comme un TABLEAU [{label, url,
  // genre?}], et `normaliserLiens` absorbe les deux. Normaliser ICI plutot que
  // dans chaque surface n'est pas un gout d'architecture : le telephone est du
  // HTML statique qui n'importe pas le bundle du poste (mobile/public/index.html:395),
  // donc une regle posee cote ecran vivrait forcement en DEUX exemplaires, et
  // deux copies restent vertes chacune de son cote le jour ou elles divergent.
  // Le vocabulaire des libelles (`LIENS_CONNUS`) est resolu au meme endroit et
  // pour la meme raison : il etait recopie dans les deux surfaces.
  //
  // Les deux leviers d'ADRESSE sont lus ici aussi, et pas seulement au moment de
  // la saisie : le filtre de schema doit tenir sur ce qui est DEJA sur le disque.
  // Un lien `javascript:` pose avant que ce filtre existe - ou par un intendant
  // qui l'a tire d'un dossier tiers - ne doit pas devenir une ancre au premier
  // rechargement sous pretexte qu'il n'est plus passe par le formulaire.
  const links = normaliserLiens(project?.links, {
    urlBrute: sabotaged("liens-url-brute"),
    schemaNonFiltre: sabotaged("liens-schema-non-filtre"),
  });

  // LE DEPOT, RESOLU : le lien stocke prime, la derivation du remote git sert de
  // defaut.
  //
  // CE QUE CE CHAMP INVERSE, ET POURQUOI (arbitrage Matteo relaye le 10/09). Le
  // depot etait DERIVE et jamais stocke, et c'etait ecrit comme une regle : un
  // champ saisissable aurait doublonne un calcul juste. L'argument tenait, son
  // prix aussi, et il etait mesurable - un projet dont le dossier n'est pas un
  // depot git n'avait AUCUN lien de depot et personne ne pouvait lui en donner
  // un (le cas `memoire-m1` sur le poste de Matteo). La derivation reste donc le
  // DEFAUT, elle suit le remote quand il bouge ; on ne stocke que ce qu'elle ne
  // sait pas produire. `source` accompagne l'adresse pour que l'ecran d'edition
  // puisse dire « pre-rempli du remote » au lieu de faire passer un calcul pour
  // une saisie.
  const depot = resoudreDepot(
    { liens: links, repos },
    { depotToujoursDerive: sabotaged("liens-depot-toujours-derive") }
  );

  // LA LISTE COMPOSEE, telle qu'elle se lit a l'ecran : le depot d'abord, les
  // liens saisis ensuite, le depot jamais deux fois.
  //
  // POURQUOI LE MOTEUR LA COMPOSE plutot que chaque surface. C'est la meme raison
  // que pour la normalisation, et elle est plus forte ici : le telephone est du
  // HTML statique, donc s'il composait lui-meme, la regle « le depot passe devant
  // et n'apparait qu'une fois » vivrait en deux exemplaires dont un seul est
  // teste. On transporte donc les trois : `links` (ce qui est STOCKE, ce que le
  // formulaire edite), `depot` (la RESOLUTION, avec sa provenance) et
  // `liens_affiches` (la VUE). Trois champs pour trois questions differentes, et
  // aucune surface n'a a en recalculer une a partir des autres.
  const liens_affiches = listeLiensAffichee(links, depot);

  return {
    slug,
    generated_at: new Date().toISOString(),
    project: project ?? null,
    links,
    depot,
    liens_affiches,
    orders: mine,
    blockers,
    prevu,
    // LE REGISTRE DURABLE (memoire longue du projet), distinct du planning
    // ephemere. { fait: [{agent, items:[{order_id,title,at}]}], a_faire: [...] }.
    backlog,
    approvals: {
      pending: approvals.pending.filter((a) => a.project === slug),
      recent: approvals.recent.filter((a) => a.project === slug),
    },
    repos,
    assets,
    // METADONNEES DU SCAN, a cote des assets : la racine reflechie, si elle est
    // joignable, combien de fichiers non-documents ont ete ignores, et si la
    // borne a tronque. L'ecran s'en sert pour dire "aucune racine a refleter" ou
    // "42 fichiers ignores" - une mesure, jamais un silence.
    assets_scan: {
      racine: scan.racine,
      disponible: scan.disponible,
      ignores: scan.ignores,
      tronque: scan.tronque,
    },
    // METADONNEES DERIVEES DE L'EN-TETE : langages (bytes), statut d'activite
    // (actif/inactif/archive), date du dernier commit et nombre total de commits.
    // Toutes DEDUITES, jamais saisies - elles remplacent type/tags/source
    // (differes : pas de champ vide).
    metadonnees: {
      langages,
      statut,
      derniere_activite: derniereActivite,
      commits_total: commitsTotal,
    },
    decisions,
    // LES ARBITRAGES EN ATTENTE DE CE PROJET. Filtres sur l'ATTRIBUT, jamais
    // devines : un arbitrage sans projet n'apparait dans aucune vue projet, et
    // c'est correct - c'est le prix de ne pas recreer ici la dependance qu'on a
    // supprimee a l'emission. Il reste visible sur l'accueil, qui ne filtre pas
    // et qui porte seul la garantie qu'il ne se perd pas.
    arbitrages: new MagasinArbitrages({
      dir: path.join(workspaceDir, "services", "decisions"),
    })
      .liste({ statut: "en-attente" })
      // sabotage : on exige un ORDRE en plus du projet. Un arbitrage qui porte
      // bien l'attribut disparait alors de la vue - c'est un objet qui aurait
      // du PASSER le filtre, a distinguer de celui que le filtre ecarte a
      // raison (un arbitrage sans projet, correctement absent d'ici).
      .filter((a) =>
        sabotaged("projet-arbitrage-rattache-muet")
          ? a.projet === slug && a.ordre
          : a.projet === slug
      ),
    // Colonne BACKLOG de la matrice : les chantiers saisis qui n'ont pas
    // encore d'ordre. Liste, pas compteur : la matrice les affiche un par un.
    chantiers: chantiersOuverts,
    counts: {
      orders: mine.length,
      done: mine.filter((o) => o.status === "done").length,
      // CLOS est distinct de DONE : livre par l'agent d'un cote, marque fini
      // par l'humain de l'autre. Les compter ensemble effacerait le geste.
      clos: mine.filter((o) => o.clos).length,
      chantiers: chantiersOuverts.length,
      blockers: blockers.length,
      assets: assets.length,
      decisions: decisions.length,
    },
  };
}

/**
 * TOUS les ordres du bus, sans filtre de projet.
 *
 * L'accueil et la matrice raisonnent sur la FLOTTE, pas sur un projet : "qu'
 * est-ce qui est bloque" n'a pas de sens projet par projet quand on ouvre
 * l'application le matin. `buildDigest` filtre par projet et restait donc
 * inutilisable pour ces deux ecrans - la donnee existait, personne ne pouvait
 * la demander en entier.
 */
export function tousLesOrdres(workspaceDir) {
  const projects = listProjects(workspaceDir);
  const orders = ordersFromBus(
    readAllEnvelopes(workspaceDir),
    projects,
    cloturesDepuisDisque(workspaceDir),
  );
  // BADGE "sur main" + reset quotidien de Livree (Lot C, decision Matteo 26/08).
  // Ne declenche un appel git que pour un ordre PORTANT un head_sha, et memoise
  // les resultats vrais : en regime etabli (tout merge), ~0 appel git par rendu.
  return enrichirSurMain(orders, projects);
}

/**
 * TOUTES les approbations en attente, classees ou non.
 *
 * LE TROU QU'ELLE FERME, mesure le 31/07. Une approbation herite du projet de
 * son agent VIA SON ORDRE ; un agent sans ordre produit donc une approbation
 * `__non-classe__`. Or la seule surface qui listait les approbations etait le
 * digest d'un projet, qui filtre sur son slug. Une demande venant d'un agent
 * sans ordre n'apparaissait donc SUR AUCUN ECRAN - et c'est le cas courant du
 * telephone : Matteo allume un agent a distance, cet agent n'a pas d'ordre, et
 * tout ce qu'il demanderait resterait invisible.
 *
 * Meme motif que `tousLesOrdres` : la donnee existait, personne ne pouvait la
 * demander en entier.
 */
export function toutesLesApprobations(workspaceDir) {
  const orders = ordersFromBus(
    readAllEnvelopes(workspaceDir),
    listProjects(workspaceDir),
    cloturesDepuisDisque(workspaceDir),
  );
  const byAgent = new Map();
  for (const o of orders) if (!byAgent.has(o.to)) byAgent.set(o.to, o.project);
  return approvalsOf(workspaceDir, { byAgent }).pending;
}

/**
 * CE QUE L'AGREGATION A JETE, visible et comptable.
 *
 * FONCTION SOEUR d'`unclassified()`, delibérément SEPAREE d'elle : celle-ci
 * porte des ORDRES sans projet, celle-la des ENVELOPPES sans ordre. Deux
 * natures, deux listes - les fondre est le defaut que ce depot refuse deja
 * ailleurs (les decisions de projet et celles du hub ne sont jamais melangees).
 *
 * TROIS MOTIFS, et les confondre serait mentir sur la gravite :
 *
 *   sans-identifiant   une enveloppe qui PARLE d'un ordre sans dire lequel.
 *                      Producteur mal forme. Interesse celui qui debugue.
 *   retour-orphelin    un retour dont l'ordre est inconnu du bus. Rattachable a
 *                      rien. Un `order-blocked` de cette sorte est une raison de
 *                      blocage qui n'existe pour personne.
 *   retour-hors-ordre  un retour dont l'ordre EXISTE mais a ete lu apres lui.
 *                      Le retour etait rattachable et il a ete perdu quand meme :
 *                      defaut de LECTURE, pas de producteur. Le plus grave des
 *                      trois, et le seul qui accuse le moteur.
 *
 * Jusqu'au 01/08 les trois disparaissaient en silence, sur deux `continue`.
 */
export function retoursRejetes(workspaceDir) {
  // sabotage rejets-muets : le collecteur n'est jamais alimente, donc les deux
  // `continue` redeviennent silencieux et le compte tombe a zero. C'est
  // EXACTEMENT l'etat d'avant le 01/08 - le levier ne mime pas le defaut, il le
  // restaure.
  const rejets = sabotaged("rejets-muets") ? null : [];
  if (!rejets) {
    return { rejets: [], count: 0, par_motif: { "sans-identifiant": 0, "retour-orphelin": 0, "retour-hors-ordre": 0 }, hint: null };
  }
  ordersFromBus(
    readAllEnvelopes(workspaceDir),
    listProjects(workspaceDir),
    cloturesDepuisDisque(workspaceDir),
    rejets,
  );
  const parMotif = (m) => rejets.filter((r) => r.motif === m).length;
  return {
    rejets,
    count: rejets.length,
    par_motif: {
      "sans-identifiant": parMotif("sans-identifiant"),
      "retour-orphelin": parMotif("retour-orphelin"),
      "retour-hors-ordre": parMotif("retour-hors-ordre"),
    },
    hint:
      rejets.length > 0
        ? "Ces enveloppes n'ont pas pu etre rattachees a un ordre. Elles ne sont " +
          "pas perdues : elles sont ici, avec leur motif. Un retour hors-ordre " +
          "signale un defaut de lecture du moteur, pas du producteur."
        : null,
  };
}

/** Ce qui n'appartient a aucun projet, VISIBLE et jamais absorbe. */
export function unclassified(workspaceDir) {
  const projects = listProjects(workspaceDir);
  const orders = ordersFromBus(readAllEnvelopes(workspaceDir), projects, cloturesDepuisDisque(workspaceDir));
  const orphans = orders.filter((o) => o.project === UNCLASSIFIED);
  return {
    orders: orphans,
    count: orphans.length,
    hint:
      orphans.length > 0
        ? "Ces ordres ne portent pas de champ project. Ils ne sont rattaches a aucun projet : ajoutez le champ a l'emission pour qu'ils y apparaissent."
        : null,
  };
}
