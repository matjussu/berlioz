// Client du sidecar agent-host : spawn du supervisor Node via le plugin
// shell Tauri, protocole JSON-lines sur stdio (voir docs/SPEC-v0.md).

// Forme des liens utiles d'un projet : declaree dans le module PUR partage
// avec le moteur (src/lib/liens-projet.mjs), qui est ce qui les produit.
import type { DepotResolu, LienProjet } from "./liens-projet.mjs";

import { Command, type Child } from "@tauri-apps/plugin-shell";
import { resolveResource } from "@tauri-apps/api/path";
import { lireBlocage, raisonFermeture } from "./hostReason.mjs";
import { ENGINE_REF, ENGINE_CMD, ENGINE_ARGS } from "./lanceur-moteur.mjs";
import { doitReconnecter, choisirCanalEnvoi, PONT_LOOPBACK_HOST } from "./transport-ws.mjs";

declare const __SIDECAR_PATH__: string;

// Le vocabulaire de statut est le CONTRAT partage - source unique importee par
// le producteur (sidecar), le mobile et le bureau. On ne le re-declare pas ici :
// on re-exporte le type du contrat pour que les consommateurs bureau continuent
// de l'importer depuis @/lib/agentHost sans churn. Cf src/lib/status-agent.mjs.
import type { AgentState } from "./status-agent.mjs";
export type { AgentState };

export interface AgentStatus {
  slug: string;
  // Metadonnees d'affichage portees par l'evenement de statut (moteur =
  // source unique). Presentes des le premier agent.status/agent.list.
  name: string;
  description: string | null;
  color: string;
  // Modele choisi dans les reglages. null tant qu'aucun choix n'a ete fait :
  // le defaut du SDK s'applique alors, et l'ecran le dit au lieu de cocher
  // un modele au hasard.
  model?: string | null;
  // Niveau de reflexion CONFIGURE (null = pas de choix -> defaut du SDK).
  // A ne jamais confondre avec le niveau APPLIQUE : selon le modele, le SDK
  // retrograde en silence. Un reglage configure n'est donc pas une preuve
  // d'effet - la capacite se lit via `models.capabilities` (mesuree).
  effort?: string | null;
  status: AgentState;
  pid: number | null;
  session_id: string | null;
  started_at: string | null;
  // Instant d'arret REEL, stampe cote moteur a la SORTIE du process. null = jamais
  // mesure (jamais demarre, ou registre neuf apres un restart du moteur). Jamais
  // fabrique depuis l'heure de rendu (regle 13) : l'ecran n'affiche "ARRET HH:MM"
  // que lorsqu'il est reel, sinon "ARRET" sans heure.
  stopped_at?: string | null;
  // ÉTATS FINS (Lot 5). Drapeaux d'AFFICHAGE dérivés des events du moteur, PAS de
  // nouvelles valeurs de statut (le vocabulaire STATUS reste source unique sous
  // contrat d'exhaustivité). `status` reste STOPPED ; l'écran dérive l'état fin
  // via statutAffiche (etat-agent.mjs). Effacés dès que l'agent redevient vivant.
  //  - suspendu : endormi (agent.suspendu), réveil auto au prochain message. Depuis
  //    le lot 1d, le moteur le porte AUSSI dans agent.status / agent.list, relu par
  //    une fenêtre ouverte après coup ; raison null = endormi restauré du disque.
  //  - enFile   : démarrage différé (agent.start-differe), au plafond MAX_AWAKE
  //    (raison "plafond") ou faute de mémoire (raison "memoire", PR 3 du 16/09 : un
  //    agent inactif a été mis en pause pour lui, il part à la sortie de celui-ci)
  //  - refusMemoire : démarrage refusé faute de mémoire (agent.start-refuse). Un
  //    MOTIF, pas un état : l'agent reste en pause, endormi ou en erreur.
  suspendu?: { raison: string | null } | null;
  enFile?: { position: number | null; raison?: string; dispo?: number | null; plancher?: number | null } | null;
  refusMemoire?: { dispo: number | null; plancher: number | null } | null;
}

// Capacites d'effort MESUREES aupres du SDK (`supportedModels()`), jamais
// deduites d'une table figee cote interface : une table perimerait au
// prochain modele et l'ecran proposerait alors un curseur sans effet.
//
// `mesure: false` signifie que la mesure a echoue - l'interface doit alors
// dire qu'elle ne SAIT pas, pas supposer que le reglage est disponible.
export interface EffortCapabilities {
  mesure: boolean;
  mesure_a?: string;
  erreur?: string;
  modeles: Record<
    string,
    { connu: boolean; supporte: boolean; niveaux: string[] }
  >;
}

// Repartition rendue par getContextUsage() (SDK, SDKControlGetContextUsageResponse,
// sdk.d.ts:3028). Surfacee TELLE QUELLE par le moteur (Lot 3) pour que le panneau
// /context (Lot 4) n'ait qu'a l'afficher. Champs releves sur le type SDK 0.3.215 ;
// facultatifs marques `?` cote SDK.
export interface ContexteUsageDetail {
  totalTokens: number;
  maxTokens: number;
  rawMaxTokens: number;
  percentage: number;
  model: string;
  categories: { name: string; tokens: number; color: string; isDeferred?: boolean }[];
  mcpTools: { name: string; serverName: string; tokens: number; isLoaded?: boolean }[];
  memoryFiles: { path: string; type: string; tokens: number }[];
  /** Agents personnalises (sous-lot C). Obligatoire cote SDK 0.3.215 ; `?` ici, un payload plus ancien peut ne pas le porter. */
  agents?: { agentType: string; source: string; tokens: number }[];
  gridRows?: unknown[][];
  systemPromptSections?: { name: string; tokens: number }[];
  systemTools?: { name: string; tokens: number }[];
}

// Vue publique de l'observabilite (sidecar publicView). Tout ici est MESURE
// a partir des messages du SDK : rien n'est devine. Les champs nuls signifient
// "pas encore mesure", et l'UI les affiche comme indisponibles, jamais 0.
export interface ObservedState {
  slug: string;
  status: AgentState;
  session_id: string | null;
  model: string | null;
  busy: boolean;
  current_tool: { name: string; id: string; started_at: string } | null;
  subagents: {
    running: { id: string; name: string; started_at: string }[];
    finished: number;
  };
  // COMMANDES SHELL (Lot 6). Déjà exposé par publicView (state.mjs) mais absent
  // du type jusqu'ici. `running` porte le TEXTE de la commande et son début : le
  // fil montre la commande le temps qu'elle tourne, avec sa durée en direct.
  shells: {
    running: { id: string; command: string; started_at: string }[];
    finished: number;
  };
  // Cumul mesure aux messages result du SDK (state.mjs). `duration_ms` ajoute au
  // Lot 4 (meme site que turns) alimente le resume du panneau detail-au-clic.
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
    cost_usd: number;
    turns: number;
    duration_ms: number;
  };
  // CONTEXTE FENETRE - SOURCE UNIQUE (Lot 3, 25/08). Vient de getContextUsage()
  // (SDK, methode pull, mesuree en fin de tour) : `total_tokens` est le CUMUL
  // reel du contexte, `percent` le pourcentage calcule cote CLI (la jauge le lit
  // tel quel). `source` distingue "mesure" de "indisponible" (stream absent,
  // agent arrete : l'UI conserve alors la derniere valeur ou affiche NonMesure).
  // `usage_detail` porte la repartition ENTIERE facon /context (panneau Lot 4).
  context: {
    total_tokens: number | null;
    window: number | null;
    percent: number | null;
    source: "mesure" | "indisponible";
    note: string | null;
    usage_detail: ContexteUsageDetail | null;
  };
  // REEL MESURE DU MODELE ET DE L'EFFORT. Le REEL du modele = les CLES de
  // result.modelUsage (turn-requiring : null tant qu'aucun tour), l'effort
  // APPLIQUE vient du hook PreToolUse (null tant qu'aucun tool-call). Decorreles
  // de `model` (echo system/init). `null` se rend en "non mesure", jamais en
  // vert : c'est la barre d'etat qui porte cette distinction depuis le retrait
  // de la surface Conformite (2026-09-10).
  model_usage: {
    keys: string[];
    primary: string | null;
    subtype: string | null;
    measured_at: string;
  } | null;
  effort_applied: { measured: boolean; level: string | null; measured_at: string } | null;
  // PLAN DE L'AGENT, lu dans ses appels TodoWrite (sdk-tools.d.ts:813).
  //
  // `null` EST UNE VALEUR : il dit "aucun plan mesure". TodoWrite n'est pas
  // obligatoire, un agent peut travailler sans jamais en appeler. La
  // progression est donc PRESENTE ou ABSENTE, jamais "0 sur 0" - un 0/0 se
  // lirait comme "zero avancement" alors qu'on ne sait rien.
  //
  // `total` peut DIMINUER d'une mesure a l'autre... ou plutot augmenter et
  // faire reculer la progression : la liste est reecrite en entier a chaque
  // appel, un agent qui decouvre deux etapes passe de 5/7 a 5/9. L'interface
  // doit encaisser ce recul sans avoir l'air cassee, c'est du travail reel.
  //
  // `en_cours` est la formulation en cours d'action, ECRITE PAR L'AGENT
  // (activeForm), en francais. Elle permet de dire "Cablage du connecteur"
  // plutot que "en cours".
  plan: {
    total: number | null;
    faits: number | null;
    en_cours: string | null;
    etape: number | null;
    mesure_a: string | null;
    // Un sous-agent tient son propre plan, invisible d'ici. On le NOMME au
    // lieu de le masquer.
    sous_agent_masque: boolean;
  } | null;
  // Outillage MESURE pendant la session (message system/init du SDK).
  // `*_available_names` : les noms, pas seulement le compte (lot C).
  // `measured_at` : QUAND la mesure a ete faite - pour un agent arrete elle
  // decrit la DERNIERE session, et l'ecran doit le dire.
  tooling?: {
    tools_available: number;
    tools_available_names: string[];
    skills_available_names: string[];
    tools_used: { name: string; count: number; last_at: string | null }[];
    skills_used: string[];
    mcp_servers: { name: string; status?: string; called?: boolean }[];
    mcp_called: string[];
    plugins_names: string[];
    slash_commands_names: { name: string; description: string | null }[];
    measured_at: string | null;
  };
  // SANTE (observability/state.mjs, publicView). `state` vaut "dead" quand le
  // process est sorti avec un code non nul (supervisor.mjs l.3032), "stopped" pour
  // une sortie 0 ou par signal. C'est la seule donnee qui distingue un crash d'une
  // pause : le statut, lui, retombe a "stopped" dans les deux cas (l.3025).
  health: { state?: string; repeated_tool: { tool: string; times: number; at: string } | null };
}

// ---------- Tableau de bord projet ----------
// Formes renvoyees par project.digest / project.assets / project.unclassified.
// Tout provient du bus, du hub et de git LOCAL : aucune donnee reseau, aucune
// donnee saisie a la main. Ce que le moteur n'expose pas (CI, deploiement,
// URL du remote) n'a volontairement pas de champ ici - l'UI ne peut donc pas
// l'afficher par accident.

export interface OrderView {
  order_id: string;
  title: string;
  project: string;
  from: string;
  to: string;
  priority: string;
  deadline: string | null;
  dispatched_at: string;
  status: "dispatched" | "acked" | "blocked" | "done";
  acked_at: string | null;
  blocked: { reason: string | null; at: string } | null;
  done_at: string | null;
  summary: string | null;
  // CLOTURE : ce que l'HUMAIN a marque comme fini, distinct de ce que l'agent
  // a LIVRE. Le bus dit `done` ; il ne peut pas dire "j'ai regarde, c'est
  // integre". `null` = jamais clos, ce qui n'est pas la meme chose que pas
  // encore livre.
  clos: { at: string; note: string | null; by: string } | null;
  // ---- CONTRACT v0.4 : dependance entre ordres ----
  // `depends_on` nomme l'AMONT, verbatim, y compris des identifiants que le
  // bus ne connait pas. `aval_bloque` est l'inverse, calcule PAR LE MOTEUR :
  // combien d'ordres attendent celui-ci, transitivement, en excluant les
  // livres. L'interface ne refait pas le graphe - un second exemplaire de la
  // regle serait une seconde occasion de diverger.
  depends_on: string[];
  aval_bloque: number;
  aval_ids: string[];
  // Un cycle est une ERREUR DE DISPATCH, pas une donnee : il remonte en clair
  // pour etre montre, jamais corrige en silence.
  cycle: string[] | null;
  // Amonts cites que le bus n'a jamais vus. Ils BLOQUENT (on ne peut pas
  // prouver leur livraison) et ils se nomment.
  amont_inconnu: string[];
  // ---- Lot C (26/08), badge DEV-ONLY (pivot 04/09) : badge "sur main" --
  // head_sha (Form 2) = tete de branche portee par order-done ; source du badge
  // sur_main (head_sha ancetre d'origin/main), un BADGE pas un gate (l'entree en
  // Livree reste order-done ; son archivage est MANUEL via `clos`). sur_main =
  // null pour un projet NON-DEV (sans depot) -> aucun badge. Derive par
  // aggregate.enrichirSurMain. merge_sha/merge_done_at : vestiges de merge-done
  // (enveloppe sans producteur), plus lus -> retrait dedie backloggé.
  merge_sha: string | null;
  merge_done_at: string | null;
  head_sha: string | null;
  sur_main: boolean | null;
}

// Une ligne de la PROJECTION VIVANTE du planning (RPC planning.projection) : les
// cartes de backlog qu'UN agent a poussees via son instantane (Lot A). Une carte
// est { ref (identite stable), titre }.
export interface PlanningCarte {
  ref: string;
  titre: string;
}
export interface PlanningLine {
  agent: string;
  cartes: PlanningCarte[];
  pushed_at: string | null;
}

export interface Blocker {
  kind: "order-blocked" | "order-sans-ack-24h" | "approbation-en-attente";
  order_id?: string;
  approval_id?: string;
  title: string;
  agent: string;
  reason?: string | null;
  risk?: string;
  since: string;
}

export interface PrevuItem {
  kind: "ordre-en-cours" | "chantier-sans-ordre";
  order_id?: string;
  id?: string;
  title: string;
  agent?: string;
}

export interface RepoActivity {
  path: string;
  available: boolean;
  reason?: string;
  branch?: string;
  // URL du remote lue en LOCAL (git remote get-url). null si le depot n'en a
  // pas : l'UI n'affiche alors pas de lien plutot qu'un lien mort.
  remote?: string | null;
  clean?: boolean;
  dirty_files?: number;
  // `at` est l'horodatage ISO d'un commit, seul utilise pour l'affichage (date
  // en francais via formatRelative, jamais une traduction). Le `when` relatif
  // (%ar) a ete RETIRE le 23/07 : un temps relatif n'a pas sa place dans un
  // cache pur (il derivait -> flaky D4). Cf aggregate.mjs.
  commits?: { sha: string; author: string; at: string; subject: string }[];
  // Nombre TOTAL de commits joignables depuis HEAD (git rev-list --count), et non
  // la longueur de `commits`, tronquee a 10. `null` = non mesure : depot
  // superficiel, ou git en echec (aggregate.mjs, gitActivity).
  commits_total?: number | null;
}

// Un asset = un DOCUMENT DECOUVERT en scannant le dossier du projet (chantier
// reflet-du-dossier, 27/08), reference EN PLACE. Plus d'etiquette, plus
// d'agent, plus de provenance : le fichier EST la source, on ne lui ajoute que
// ce que le disque en dit. Le libelle affiche est son nom de fichier, la date
// est sa derniere modification.
export interface AssetEntry {
  /** Chemin ABSOLU du fichier, tel quel sur le disque (jamais copie). */
  path: string;
  /** Extension en minuscules (md, png, pdf...), sert au groupement et a l'apercu. */
  kind: string;
  /** Taille en octets. */
  bytes: number;
  /** Derniere modification, ISO. */
  mtime: string;
  /** Vrai si le fichier a disparu entre le scan et sa lecture (course rare). */
  missing?: boolean;
}

/**
 * UN ARBITRAGE - une decision qui n'est pas encore prise.
 *
 * Le type vient du contrat partage avec le telephone (`src/lib/arbitrage.d.mts`)
 * : il n'est pas redeclare ici. Trois natures coexistent maintenant dans le
 * produit et aucune ne se fond dans une autre a l'ecran - une approbation
 * AUTORISE une action, un arbitrage TRANCHE une question, une decision de
 * projet CONSIGNE une reponse deja donnee.
 */
import type { Arbitrage } from "./arbitrage.d.mts";
export type { Arbitrage };

/** Decision de PROJET (decisions.jsonl) - distincte des decisions
 *  d'approbation du hub, jamais fondues dans la meme liste. */
export interface ProjectDecision {
  id: string;
  title: string;
  rationale: string | null;
  by: string;
  at: string;
  provenance?: "importee";
}

export interface ApprovalRecent {
  approval_id: string;
  title: string;
  agent: string;
  decision?: string;
  by?: string;
  decided_at?: string;
}

export interface Chantier {
  id: string;
  title: string;
  at: string | null;
}

// LE REGISTRE DURABLE. Un item porte soit un order_id (ordre du bus), soit un
// chantier_id (chantier saisi sans ordre). `at` = date du fini (fait seulement).
export interface RegistreItem {
  order_id?: string;
  chantier_id?: string;
  title: string;
  at?: string | null;
}
export interface RegistreGroupe {
  agent: string | null; // null = les chantiers (pas de destinataire)
  items: RegistreItem[];
}
export interface Registre {
  fait: RegistreGroupe[];
  a_faire: RegistreGroupe[];
}

// METADONNEES DERIVEES de l'en-tete (langages/statut/derniere activite), toutes
// DEDUITES (git, scan du code) - jamais saisies. Remplacent type/tags/source
// (differes : pas de champ vide qui reclame).
export interface LangageComposition {
  langage: string;
  bytes: number;
  pct: number;
}
export interface Metadonnees {
  // Composition en langages, poids en BYTES. `disponible=false` quand il n'y a ni
  // racine ni code reconnu - l'en-tete n'affiche alors pas de barre.
  langages: {
    disponible: boolean;
    langages: LangageComposition[];
    autres_pct: number;
    total_bytes: number;
  };
  // Statut d'activite derive de l'age du dernier commit (ou du flag archived).
  statut: "actif" | "inactif" | "archive";
  // Date du dernier commit (le plus recent sur tous les depots), ou null.
  derniere_activite: string | null;
  // Nombre total de commits du projet : la SOMME sur tous ses depots, ou null des
  // qu'un seul depot n'est pas mesure (jamais une somme partielle), ou quand le
  // projet n'a aucun depot.
  commits_total: number | null;
}

export interface ProjectDigest {
  slug: string;
  generated_at: string;
  // `created` = date de creation du projet ; `archived` derive le statut
  // (Actif / Archive) affiche dans l'en-tete. `racine` = dossier reflete (saisi
  // ou, par defaut, repos[0]).
  project: {
    slug: string;
    name: string;
    repos?: string[];
    racine?: string;
    created?: string;
    archived?: boolean;
  } | null;
  // LIENS UTILES DU PROJET, dans la forme NORMALISEE par le moteur (chantier C3,
  // 10/09). Le disque peut encore porter l'ancienne map cle -> url ;
  // `aggregate.mjs` la convertit avant transport, et il est le seul a la
  // connaitre - c'est pour ca que ce type peut etre ferme alors que la donnee
  // stockee ne l'est pas.
  links: LienProjet[];
  // LE DEPOT, RESOLU par le moteur : lien stocke s'il y en a un, sinon derive du
  // remote git, sinon null. `source` dit lequel des deux, ce qui permet a l'ecran
  // d'edition de ne pas faire passer un calcul pour une saisie. Il n'est PAS dans
  // `links` : `listeLiensAffichee` les compose pour l'affichage.
  depot: DepotResolu | null;
  // LA VUE : ce que les deux surfaces affichent, compose UNE fois par le moteur
  // (depot en tete, jamais deux fois). `links` sert au formulaire, `depot` a
  // dire d'ou vient l'adresse, celui-ci a l'affichage - trois questions
  // differentes, et aucune surface n'a a en recalculer une a partir des autres.
  liens_affiches: LienProjet[];
  orders: OrderView[];
  // Colonne BACKLOG : les chantiers saisis qui n'ont pas encore d'ordre. Un
  // chantier n'a pas de destinataire - c'est ce qu'on a decide de faire avant
  // qu'un ordre existe.
  chantiers: Chantier[];
  // LE REGISTRE DURABLE (memoire longue), distinct du planning ephemere : derive
  // du bus + chantiers, jamais du magasin de planning. Deux faces groupees par
  // agent - fait (fini, avec date) et a_faire (ouverts + chantiers sans ordre).
  backlog: Registre;
  // METADONNEES DERIVEES de l'en-tete : langages, statut d'activite, date du
  // dernier commit. Toutes deduites, jamais saisies.
  metadonnees: Metadonnees;
  blockers: Blocker[];
  prevu: PrevuItem[];
  approvals: { pending: Blocker[]; recent: ApprovalRecent[] };
  repos: RepoActivity[];
  assets: AssetEntry[];
  // METADONNEES DU SCAN : la racine refletee, si elle est joignable, combien de
  // fichiers non-documents ont ete ignores, si la borne a tronque. De quoi dire
  // "aucun dossier a refleter" ou "42 fichiers ignores" plutot que d'afficher
  // une grille vide muette.
  assets_scan: {
    racine: string | null;
    disponible: boolean;
    ignores: number;
    tronque: boolean;
  };
  decisions: ProjectDecision[];
  /** Les arbitrages EN ATTENTE de ce projet, filtres sur l'attribut par le
   *  moteur. Un arbitrage sans projet n'y est pas - la vue projet filtre, et
   *  c'est l'accueil qui garantit qu'il reste visible. */
  arbitrages: Arbitrage[];
  counts: { orders: number; done: number; blockers: number; assets: number; decisions: number };
}

export interface Unclassified {
  orders: OrderView[];
  count: number;
  hint: string | null;
}

/**
 * CE QUE L'AGREGATION A JETE. Type SOEUR d'`Unclassified` et non le meme :
 * l'un porte des ordres sans projet, l'autre des enveloppes sans ordre. Deux
 * natures, deux listes - les fondre a l'ecran reviendrait a dire qu'un ordre
 * mal range et un retour perdu sont le meme probleme.
 */
export interface RejetEnveloppe {
  /** sans-identifiant | retour-orphelin | retour-hors-ordre */
  motif: string;
  type: string;
  order_id?: string;
  from: string;
  to: string;
  at: string;
  /** motif du blocage, quand le rejet est un order-blocked. Il SURVIT au rejet. */
  raison?: string | null;
}

export interface Rejets {
  rejets: RejetEnveloppe[];
  count: number;
  par_motif: Record<string, number>;
  hint: string | null;
}

/**
 * Demande d'approbation telle que le hub la persiste. La session de l'agent
 * est REELLEMENT suspendue sur le gate canUseTool tant qu'elle est pending :
 * ce que l'ecran montre n'est pas une notification, c'est un tour en pause.
 */
export interface ApprovalEntry {
  approval_id: string;
  agent: string;
  tool: string;
  target: string | null;
  action_kind: string;
  title: string;
  command: string | null;
  cwd: string | null;
  risk: "high" | "medium" | "low";
  context: string | null;
  created_at: string;
  expires_at: string;
  status: string;
  // Relais canal ENREGISTRE AU MOMENT DU PUSH (succes comme echec). Absent
  // quand aucun canal n'existe pour l'agent. Portee : "remis au bus pour ce
  // canal", pas "recu sur le telephone".
  relaye_vers?: {
    canal: string;
    connecteur: string;
    ok: boolean;
    erreur?: string;
    publie_le: string;
  } | null;
}

export interface ChannelStatus {
  slug: string;
  agent: string;
  channel_id: string;
  running: boolean;
  last_heartbeat: string | null;
  consecutive_errors: number;
}

/**
 * QUOTA D'ABONNEMENT. GLOBAL, jamais par agent : c'est le quota du compte,
 * partage par tous les agents. Deux agents affichant "68 %" chacun feraient
 * croire a deux consommations distinctes.
 *
 * SOURCE UNIQUE (06/09) : l'endpoint usage OAuth de Claude Code, mesure en PULL
 * par le moteur (sidecar/src/observability/usage-oauth.mjs : poll 60 s + fin de
 * tour). Remplace le chemin rate_limit_event + amorce.
 *
 * L'ETAT est nomme, et c'est lui qui commande le rendu. Il n'existe aucun
 * chemin ou l'absence de mesure ressemble a zero :
 *   "non-mesure"  le moteur n'a pas encore obtenu de mesure.
 *   "sans-objet"  auth refusee de facon persistante : ces limites ne s'appliquent
 *                 pas (cle API, Bedrock, Vertex).
 *   "mesure"      une mesure existe ; `perime` dit si elle est trop vieille
 *                 (>5 min) pour etre affichee en clair - l'ecran hachure alors
 *                 sans jeter la valeur ni son heure.
 */
export interface QuotaView {
  etat: "non-mesure" | "sans-objet" | "mesure";
  raison: string | null;
  // EXACTEMENT DEUX entrees a libelles fixes quand `etat === "mesure"` (tableau
  // vide sinon). Ordre stable : Quota 5 h, puis Quota semaine.
  retenues: {
    horizon: "cinq-heures" | "sept-jours";
    libelle: string;
    // `utilisation` = le `percent` de l'endpoint. null si le kind manque dans la
    // reponse : la jauge se rend NON MESUREE, jamais 0.
    utilisation: number | null;
    reinitialise_a: string | null;
    mesure_a: string | null;
    severite: string | null;
    // SUR LE SLOT SEMAINE : la limite PAR MODELE (weekly_scoped), reservee au
    // SURVOL - decision Matteo 06/09, la semaine affichee est weekly_all (tous
    // modeles), la limite par modele ne s'impose plus, elle se consulte.
    scoped?: {
      modele: string | null;
      utilisation: number | null;
      reinitialise_a: string | null;
      severite: string | null;
    } | null;
  }[];
  // Heure de la mesure. Une seule : les deux jauges viennent du meme appel.
  mesure_a: string | null;
  // >5 min sans mesure fraiche -> l'ecran hachure les deux jauges (la valeur et
  // son age restent connus, mais on ne les promet plus en clair).
  perime: boolean;
}

/**
 * UNE OPERATION D'INTENDANCE : un import ou une creation de projet, faits par
 * un agent.
 *
 * L'ETAT EST DERIVE PAR LE MOTEUR a partir de son journal, jamais declare -
 * ni par le moteur, ni par cet ecran. Quatre valeurs, et "partielle" est
 * celle qui porte le lot : de vrais fichiers ont ete touches et l'operation
 * s'est arretee en route. Ce n'est ni un succes ni un echec, et c'est le seul
 * etat qui demande a l'utilisateur d'aller regarder.
 */
export interface OperationIntendance {
  id: string;
  genre: "import" | "creation" | "creation-agent" | null;
  cible: string | null;
  projet: string | null;
  ouverte_a: string | null;
  close_a: string | null;
  raison: string | null;
  etat: "en-cours" | "faite" | "partielle" | "vaine";
  /** Ce que l'agent a REELLEMENT ecrit, y compris ce qu'il n'a pas pu ecrire.
   *  Un journal qui ne garderait que les succes rendrait un import a moitie
   *  casse indiscernable d'un import plus court. */
  ecritures: {
    verbe: string;
    cible: string;
    ok: boolean;
    detail: string | null;
    at: string;
  }[];
  reussies: number;
  echouees: number;
}

/**
 * JOURNAL D'ACTIVITE d'un agent. `mesure:false` quand aucun journal n'existe.
 *
 * La distinction porte : un journal ABSENT (cet agent n'a jamais rien fait
 * qu'on ait observe) ne se rend pas comme un journal VIDE sur la fenetre
 * demandee (mesure, et il n'a rien fait pendant ce temps). Sans elle, un agent
 * jamais demarre ressemble a un agent au repos.
 */
export interface ActiviteView {
  mesure: boolean;
  depuis: string | null;
  entrees: { at: string; outil: string; sens: "lecture" | "ecriture" | "delegation" | "commit"; id: string | null }[];
}

// Sous-ensemble des messages SDK que l'UI consomme.
export interface StreamPayload {
  type: string;
  subtype?: string;
  session_id?: string;
  model?: string;
  event?: {
    type: string;
    delta?: { type: string; text?: string };
  };
  duration_ms?: number;
  num_turns?: number;
  is_error?: boolean;
  // Messages assistant : blocs tool_use reellement appelés pendant le tour.
  // C'est la SEULE source honnete d'une trace d'outils ordonnee - l'
  // observabilite, elle, ne garde que des compteurs.
  message?: {
    content?: {
      type: string;
      name?: string;
      id?: string;
      tool_use_id?: string;
      // Texte d'un message assistant COMPLET (built-in synthetiques /context,
      // /model : leur sortie arrive ici, PAS en text_delta ; mesure Phase 0).
      text?: string;
    }[];
  };
}

/** Un outil de la maison recommande par l'intendant (brique 2). LECTURE SEULE :
 *  une recommandation ne branche rien, c'est l'utilisateur qui decidera. */
export interface Recommandation {
  type: "plugin" | "categorie" | "connecteur";
  id: string;
  nom: string;
  pourquoi: string;
}

/** Un conseil de l'intendant sur l'agent (brique 5). LECTURE SEULE, informatif :
 *  rien n'est fait automatiquement, l'ecran ne fait que l'afficher. */
export interface Conseil {
  type: "conception" | "amelioration" | "vigilance";
  texte: string;
}

// JOURNAL DU POSTE DE TRAVAIL (Lot 4) : une ligne du journal du poste projetee
// pour l'ecran. Le moteur reemet la vue ENTIERE (derivee du disque) a chaque
// action. Le VIEWER desktop qui l'affichait (surface « Actions machine ») a ete
// retire le 22/09 (menage du hub) ; le moteur emet encore `poste.journal` (son
// retrait est le paquet 2, lot 2B). Ce type garde la forme du fil jusque-la.
export type LignePosteEcran = {
  ts: string | null;
  agent: string;
  palier: string | null;
  geste: string;
  cible: string | null;
  statut: string; // apres fusion (Point 4) : "ok" | "echec" | "en-cours" | "?" (un geste sans resultat = "en-cours")
  detail: string | null;
};

/** Une note de l'accueil (lot 2, tableau de bord). Persistee cote moteur dans
 *  WORKSPACE/notes.json. Le mode "Evenement" n'entre pas ici (lot 3, Agenda). */
export type Note = { id: string; texte: string; fait: boolean; cree: string };

/** Un event d'agenda du jour (lot 3). L'access/refresh token ne remonte jamais au
 *  front : la couche agenda ne rend que des etats et des events. */
export type AgendaEvent = {
  id: string;
  titre: string;
  debut: string | null;
  fin: string | null;
  tout_le_jour: boolean;
};

/** Un mail de l'apercu Gmail (lot 4, LECTURE SEULE). Comme l'agenda, aucun token
 *  ne remonte : la couche gmail ne rend que des metadonnees d'apercu. */
export type Courriel = {
  id: string;
  expediteur: string;
  sujet: string;
  heure: string;
  nonLu: boolean;
};

export type HostEvent =
  | { event: "supervisor.ready"; params: { workspace: string; pid: number } }
  // L'operation d'intendance ENTIERE, reemise a chaque ecriture et a la
  // cloture. Jamais un increment : l'etat se derive cote moteur, et une
  // seconde regle de derivation cote ecran divergerait au premier evenement
  // perdu.
  | { event: "intendance.operation"; params: OperationIntendance }
  // JOURNAL DU POSTE DE TRAVAIL (Lot 4) : la vue ecran ENTIERE, reemise a chaque
  // action machine. Plus aucun consommateur au bureau depuis le retrait du viewer
  // « Actions machine » (22/09) ; l'evenement reste emis par le moteur jusqu'au
  // paquet 2 (lot 2B), d'ou sa presence ici. Le reducer l'ignore (default).
  | { event: "poste.journal"; params: { lignes: LignePosteEcran[] } }
  // NOTES DE L'ACCUEIL (lot 2) : la liste ENTIERE, reemise a chaque mutation.
  // Meme regle que poste.journal / intendance.operation : l'ecran = le disque.
  | { event: "notes.changed"; params: { notes: Note[] } }
  // AGENDA GOOGLE (lot 3) : l'etat de connexion a change (connexion, creation,
  // deconnexion, expiration) -> le front re-tire agenda.events. Aucun token ici.
  | { event: "agenda.changed"; params: { etat: string; message?: string } }
  // BROUILLON DE CREATION D'AGENT (brique 1), TRANSIENT : porte le CLAUDE.md
  // redige par l'intendant, jamais ecrit sur disque. L'ecran de creation le
  // relit puis appelle agent.create ; il ne passe pas par l'etat roster.
  | {
      event: "intendance.brouillon";
      params: {
        operation: string;
        slug: string;
        nom: string;
        role: string;
        claude_md: string;
        // Outils de la maison recommandes par l'intendant (brique 2), LECTURE
        // SEULE : rien n'est branche, l'ecran ne fait que les montrer.
        recommandations: Recommandation[];
        // Conseils de l'intendant sur l'agent (brique 5), LECTURE SEULE.
        conseils: Conseil[];
      };
    }
  | { event: "agent.status"; params: AgentStatus }
  // TRAFIC DU BUS (C6) : emis a chaque livraison d'une enveloppe. Le fil de
  // visibilite ne garde que les messages AGENT->AGENT (from et to sont des
  // agents). `agent` est le destinataire ; `envelope` porte from/to/type/ts.
  | {
      event: "bus.message";
      params: {
        agent: string;
        envelope: { id: string; ts: string; from: string; to: string; type: string; reply_to?: string | null };
      };
    }
  | { event: "chat.stream"; params: { agent: string; payload: StreamPayload } }
  // CONSIGNE POSEE PAR LE MOTEUR (C6, 10/09). Un tour qui ne vient d'AUCUNE
  // saisie : l'ecran n'a pose aucune bulle optimiste, donc c'est le moteur qui
  // la pose. Emis par chatSend quand `origine !== "ui"` - et uniquement la,
  // sans quoi chaque message tape apparaitrait deux fois.
  | {
      event: "chat.consigne";
      params: {
        agent: string;
        /** La consigne INTEGRALE, telle qu'envoyee a l'agent. */
        text: string;
        /** Resume court pour la tete du fil, derive cote moteur du couple
         *  (genre, cible) - jamais extrait du prompt. Null = pas de resume. */
        libelle: string | null;
        origine: string;
        at: string;
      };
    }
  // ENTRANTS DE CANAL (Telegram) : ce que Matteo ecrit a l'agent depuis
  // Telegram, affiche comme bulle "Vous / via Telegram". Chemin d'AFFICHAGE
  // parallele, distinct du chemin d'entree agent (bus channel-in) qui reste
  // inchange. `chat.inbound` cree la bulle a la reception ; `chat.inbound.update`
  // la complete quand un travail asynchrone aboutit (transcription STT, image
  // photo en data URI), retrouvee par `key`.
  | {
      event: "chat.inbound";
      params: {
        agent: string;
        key: string;
        kind: "text" | "voice" | "photo";
        text: string;
        at: string;
        via: string;
      };
    }
  // MEDIAS SORTANTS (agent -> canal, 09/09). Miroir de l'entrant, et seulement
  // pour les MEDIAS : le texte d'un agent est deja dans le fil par chat.stream.
  // La bulle est posee en attente AVANT les verrous, pour qu'un envoi REFUSE
  // soit visible - c'est l'angle mort que ce lot ferme, autant que la vignette.
  | {
      event: "chat.outbound";
      params: {
        agent: string;
        key: string;
        kind: "photo" | "document";
        text: string;
        at: string;
        via: string;
        nom?: string;
      };
    }
  | {
      event: "chat.outbound.update";
      params: {
        agent: string;
        key: string;
        state: "sent" | "error";
        dataUri?: string;
        taille?: number;
        mime?: string;
        erreur?: string;
      };
    }
  | {
      event: "chat.inbound.update";
      params: {
        agent: string;
        key: string;
        transcription?: {
          state: "pending" | "done" | "error";
          text?: string;
          model?: string | null;
          corrections?: unknown[];
          error?: string;
        };
        media?: { state: "pending" | "ready" | "error"; dataUri?: string };
      };
    }
  | { event: "agent.error"; params: { agent: string; message: string } }
  | { event: "agent.exit"; params: { agent: string; code: number | null } }
  | { event: "agent.log"; params: { agent: string; stream: string; data: string } }
  // CYCLE DE VIE (C3/C4), déjà émis par le superviseur (supervisor.mjs), câblés à
  // l'affichage au Lot 5. `raison` distingue le sommeil AUTO (idle/RAM) du MANUEL
  // (bouton Endormir). `reveil-differe` est déclaré comme event connu mais reste
  // sans effet d'affichage (l'agent reste Endormi, réveil reporté).
  | { event: "agent.suspendu"; params: { agent: string; raison: string } }
  | { event: "agent.reveille"; params: { agent: string } }
  // Arrêt EXPLICITE d'un endormi / en-file (bouton Arrêter des réglages) : efface
  // les drapeaux d'état fin. Émis par stopAgent(purge) (ordre 2onglets, 18/09).
  | { event: "agent.arrete"; params: { agent: string } }
  | { event: "agent.reveil-differe"; params: { agent: string; raison: string } }
  | { event: "agent.start-differe"; params: { agent: string; raison: string; file: number; dispo?: number | null; plancher?: number | null } }
  | { event: "agent.start-refuse"; params: { agent: string; raison: string; dispo: number | null; plancher: number | null } }
  // Quota d'abonnement. GLOBAL : l'evenement ne porte aucun agent, parce que
  // la valeur n'appartient a aucun.
  | { event: "quota.observed"; params: QuotaView }
  // Entrees d'activite qui viennent d'etre journalisees. Poussees plutot que
  // sondees : un sondage ferait avancer la bande par a-coups sans rien
  // mesurer de plus, et le classement lecture/ecriture/delegation reste au
  // moteur - l'interface ne re-classe jamais.
  | { event: "agent.activite"; params: { agent: string; entrees: ActiviteView["entrees"] } }
  // Observabilite : etat mesure d'un agent (contexte, outil, sous-agents,
  // modele, usage). Emis a chaque changement pendant un tour.
  | {
      event: "agent.observed";
      params: { agent: string; changed: string[]; state: ObservedState };
    }
  // PLANNING = PROJECTION VIVANTE (Lot A/B). Un agent pousse son instantane de
  // backlog (instantane) ou ses cartes sont retirees a son /clear (retrait). Le
  // front relit alors planning.projection. Params informatifs seulement.
  | { event: "planning.instantane"; params: { agent: string; cartes: number } }
  | {
      event: "planning.retrait";
      params: { agent: string; raison: string; session_avant: string | null; session_apres: string };
    }
  // GRAPHE DE COMMUNICATION (page GRAPHE) : un humain a edite les pairs d'un agent
  // (agent.pairs, reglages) -> le front re-tire graphe.lire. Params informatifs.
  | { event: "graphe.modifie"; params: { agent: string; pairs: string[]; origine: string } }
  // Centre d'approbation : une demande arrive / est tranchee / expire.
  | {
      event: "arbitrage.pose";
      params: {
        id: string;
        agent: string;
        question: string;
        bloquant: boolean;
        projet: string | null;
        ordre: string | null;
      };
    }
  | { event: "approval.requested"; params: { approval_id: string; agent: string } }
  | {
      event: "approval.decided";
      params: { approval_id: string; agent?: string; decision: string };
    }
  | { event: "approval.expired"; params: { approval_id: string; agent?: string } }
  // Canaux (Telegram/Discord) : rupture, retablissement, battement.
  | { event: "channel.status"; params: ChannelStatus }
  | {
      event: "channel.down";
      params: { connector: string; agent?: string; reason?: string; stage?: string };
    }
  | { event: "channel.recovered"; params: { connector: string; agent?: string } }
  | { event: "channel.heartbeat"; params: { connector: string; agent?: string } }
  | { event: "channel.error"; params: { connector: string; message: string } }
  // Tableau de bord projet : un projet a change (assets, decisions, digest).
  | { event: "project.changed"; params: { slug: string } }
  // DOCUMENT OUVERT modifie sur disque (lot 2a). Granularite fichier, DISTINCT de
  // project.changed (grain projet). Emis par le watcher fs.watch pendant qu'un
  // document est ouvert (verbe project.asset.watch). `origine` = "berlioz" quand
  // c'est la sauvegarde de Berlioz lui-meme (l'ecran l'ignore) ou "externe" quand
  // un agent a ecrit (l'ecran alerte, lot 2c). `hash` sert de baseHash au save
  // suivant ; `hash: null` (lot 2c) = le fichier a DISPARU (origine externe), l'ecran
  // affiche "disparu".
  | {
      event: "project.asset.changed";
      params: { slug: string; path: string; hash: string | null; origine: "berlioz" | "externe" };
    }
  // Le transport est tombe. INDISPENSABLE : sans cet evenement, l'interface
  // conserve le dernier statut connu et continue d'afficher "pret" avec un
  // identifiant de session alors que plus aucun agent ne tourne. Un etat qui
  // survit a l'evenement qu'il decrit, et qui ment dans le sens rassurant.
  | { event: "host.down"; params: { reason: string } };

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

// Deux transports : shell Tauri (app native) ou WebSocket vers le
// dev-bridge (mode navigateur, `node sidecar/src/dev-bridge.mjs`).
const isTauri = () => "__TAURI_INTERNALS__" in window;
/**
 * LE PORT DU PONT EST SURCHARGEABLE, ET CE N'EST PAS UN CONFORT.
 *
 * Il valait `8790` en dur. Consequence mesuree le 03/08 : les vecteurs de
 * verification, qui lancent leur PROPRE pont, n'avaient d'autre choix que de
 * liberer ce port-la - 31 d'entre eux font `fuser -k 8790/tcp`. Or c'est le
 * port de la production. Trois de ces coupures rapprochees le matin meme
 * (11:36:15, 11:36:20, 11:36:25 UTC) ont fait renoncer la sentinelle, et le
 * telephone de Matteo n'a rien servi pendant 13 minutes.
 *
 * Separer l'arbre de production a ferme la fenetre du CODE ; elle ne ferme
 * pas celle-ci, parce que le port ne depend pas de l'arbre. Un vecteur qui
 * peut choisir son port cesse d'avoir a tuer celui d'a cote.
 *
 * LE DEFAUT RESTE `8790` : rien ne change pour l'application reelle, ni en
 * Tauri, ni en navigateur. Seul un `VITE_BRIDGE_PORT` pose a la construction
 * du bundle de verification le deplace.
 */
const BRIDGE_PORT = import.meta.env?.VITE_BRIDGE_PORT ?? "8790";
/**
 * L'HOTE DU PONT EST EN IPv4 EXPLICITE, ET CE N'EST PAS UN DETAIL (Lot 3.2).
 *
 * Il valait `localhost`. Mesure live du 30/08 (preuve 3.2) : `localhost` resout
 * `::1` (IPv6) d'abord sous Windows -> l'app tapait le pont en IPv6, or un bind
 * loopback IPv4-seul ne repond pas a `::1` (ECONNREFUSED). On force donc l'IPv4
 * des DEUX cotes via `PONT_LOOPBACK_HOST` (source unique, cote serveur dans
 * dev-bridge.mjs) : deterministe, loopback-seul, sur le seul forwarding prouve.
 * Le rationale complet + les mesures sont dans transport-ws.mjs.
 *
 * Surchargeable a la construction (`VITE_BRIDGE_HOST`) comme le port, pour un
 * bundle de verification qui voudrait un autre hote.
 */
const BRIDGE_HOST = import.meta.env?.VITE_BRIDGE_HOST ?? PONT_LOOPBACK_HOST;
const BRIDGE_URL = `ws://${BRIDGE_HOST}:${BRIDGE_PORT}`;

/**
 * QUEL TRANSPORT EN TAURI - le flag de la migration Windows-native (Lot 1).
 *
 * Par defaut `stdio` : l'app native lance le sidecar comme enfant (chemin
 * historique, WSLg). RIEN NE CHANGE pour la prod actuelle sur main.
 *
 * Pose a la construction du bundle Windows a `ws`, il fait basculer l'app Tauri
 * sur le transport WebSocket vers le moteur WSL (chemin B, cf docs/plan-phase0).
 * C'est la forme de PRODUCTION du drapeau VITE_FORCE_WS du spike : un flag
 * nomme, defaut sur, transition gatee - le chemin stdio n'est jamais touche
 * tant que le bundle ne demande pas `ws`.
 */
const TRANSPORT = import.meta.env?.VITE_BERLIOZ_TRANSPORT ?? "stdio";
const TRANSPORT_WS = TRANSPORT === "ws";

/**
 * LEVIER DE FALSIFICATION du wake (Lot 3.1, G-wake). Pose a "1" au build, l'app
 * NE reveille PAS le moteur : si le moteur est down, elle reste sur "le moteur
 * n'a pas demarre" au lieu de le faire monter. Sert a PROUVER que le wake est
 * load-bearing (le vert redevient rouge quand on le retire). Defaut off ->
 * aucun effet en prod.
 */
const SAUTE_WAKE = import.meta.env?.VITE_BERLIOZ_SKIP_WAKE === "1";

export class AgentHost {
  private child: Child | null = null;
  private ws: WebSocket | null = null;
  // Demarrage en cours. RELACHE des que le transport tombe (echec ou
  // fermeture), sinon un demarrage rate resterait memorise pour toujours et
  // aucune relance ne serait plus possible : un etat qui survit a
  // l'evenement qu'il decrit.
  private starting: Promise<void> | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Set<(msg: HostEvent) => void>();
  private buffer = "";
  // Dernier blocage ANNONCE par le moteur (evenement `supervisor.locked`).
  // Le superviseur dit precisement pourquoi il refuse de demarrer, puis sort.
  // Sans cette memoire, sa raison mourait avec lui et l'ecran ne montrait
  // qu'un spinner : l'interface ne mentait pas par exces d'activite, elle
  // mentait par silence.
  private dernierBlocage: { message: string; pid: number | null } | null = null;
  // Detachement des ecouteurs de fermeture de contexte (voir doStart).
  private detacherFermeture: (() => void) | null = null;
  // RECONNEXION DU TRANSPORT WS (Lot 1 migration). Une coupure WSL/reseau ne
  // doit pas figer l'app : on se rebranche en backoff, et a la reconnexion le
  // pont rejoue `supervisor.ready` (dev-bridge.mjs:41-43) -> l'interface
  // recharge ses listes (useRoster). `arretVoulu` distingue une fermeture
  // VOLONTAIRE (stop()) d'une coupure subie : on ne se rebranche jamais apres
  // un arret demande. Pas de multi-client, pas de re-wake ici (le reveil du
  // moteur par wsl.exe est le Lot 3) : ce backoff ne fait que RE-JOINDRE un
  // pont attendu.
  private arretVoulu = false;
  private reconnexionTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnexionDelai = 0;

  onEvent(fn: (msg: HostEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // Demarrage DEDUPLIQUE. Le garde ne peut pas etre `if (this.child)` :
  // `this.child` n'est affecte qu'APRES l'await du spawn, donc deux appels
  // concurrents le franchissent tous les deux. React StrictMode monte le
  // composant deux fois en developpement et declenche exactement ce cas.
  //
  // En natif, chaque spawn est un PROCESS distinct : le second superviseur
  // trouve le verrou de workspace deja pris, sort, et son `close` faisait
  // afficher "agent-host ferme" alors que le premier tournait tres bien.
  // Le mode navigateur ne pouvait pas le reveler - les deux appels y
  // partagent la meme connexion au dev-bridge. Ecart simule/reel.
  // Chemins STT (binaire + modele) resolus depuis les ressources bundlees.
  // resolveResource construit un chemin absolu sous le dossier ressources de
  // l'app ; l'EXISTENCE reelle est verifiee cote sidecar (Node a fs) avant
  // d'activer le STT, donc en dev/sans bundle on transmet des chemins inertes
  // et le STT se desactive sans bruit.
  async #resolveSttEnv(): Promise<Record<string, string>> {
    try {
      const [bin, model] = await Promise.all([
        resolveResource("stt-resources/berlioz-stt"),
        resolveResource("stt-resources/ggml-distil-fr.bin"),
      ]);
      return { BERLIOZ_STT_BIN: bin, BERLIOZ_STT_MODEL: model };
    } catch {
      return {};
    }
  }

  start(): Promise<void> {
    this.starting ??= this.doStart();
    return this.starting;
  }

  private async doStart(): Promise<void> {
    if (this.child || this.ws) return;
    if (isTauri() && !TRANSPORT_WS) {
      // STT vocal : chemins du binaire + modele BUNDLES (ressources Tauri),
      // resolus a l'absolu et transmis au sidecar par env. Le sidecar
      // (supervisor) les lit dans BERLIOZ_STT_MODEL/BIN. Defensif : en dev ou
      // si les ressources ne sont pas embarquees, on n'ajoute rien et le STT se
      // desactive gracieusement (les vocaux sont publies avec un marqueur, pas
      // de crash). Zero appel reseau : resolveResource lit le disque local.
      // (ROSTER_SENTINELLE_URL retire le 29/08 avec la sentinelle.)
      const sttEnv = await this.#resolveSttEnv();
      const cmd = Command.create("node", [__SIDECAR_PATH__], {
        env: { ...sttEnv },
      });
      cmd.stdout.on("data", (chunk: string) => this.onData(chunk));
      cmd.stderr.on("data", (chunk: string) =>
        console.warn("[agent-host stderr]", chunk)
      );
      cmd.on("close", () => {
        this.child = null;
        this.starting = null; // relance possible
        // Si le moteur a ANNONCE pourquoi il refusait, c'est sa raison qui
        // s'affiche - un blocage nomme, jamais une roue qui tourne.
        this.failPending(raisonFermeture(this.dernierBlocage));
      });
      try {
        this.child = await cmd.spawn();
      } catch (e) {
        this.starting = null; // un spawn rate ne doit pas condamner l'appli
        throw e;
      }
      // Un demarrage REUSSI efface le blocage precedent : sinon une raison
      // perimee resservirait a la prochaine fermeture, et l'ecran accuserait
      // un verrou qui n'existe plus. Un etat ne doit pas survivre a
      // l'evenement qu'il decrit.
      this.dernierBlocage = null;
      // FERMETURE DU CONTEXTE JS. Un rechargement de page detruit tout l'etat
      // JavaScript, mais PAS le process sidecar : c'est un enfant Tauri, il
      // survit avec le verrou de workspace, et le superviseur suivant se voit
      // refuser le demarrage. Constate en recette native le 21/07.
      //
      // Le sidecar sait s'arreter proprement quand son entree standard se
      // ferme - ce chemin n'etait simplement JAMAIS arme, faute d'evenement.
      // On l'arme ici : le nettoyage n'echouait pas, il n'etait pas declenche.
      //
      // Portee HONNETE de ce correctif : `beforeunload`/`pagehide` couvrent le
      // rechargement et la navigation, pas un crash de la webview. Le remede
      // de fond (verrou libere par le noyau, ou rattachement au superviseur
      // existant) est au registre - voir docs/NON-VERIFIE.md.
      if (typeof window !== "undefined") {
        const fermer = () => {
          void this.child?.kill();
        };
        window.addEventListener("beforeunload", fermer);
        window.addEventListener("pagehide", fermer);
        this.detacherFermeture = () => {
          window.removeEventListener("beforeunload", fermer);
          window.removeEventListener("pagehide", fermer);
        };
      }
    } else {
      // Un demarrage EXPLICITE annule un backoff en cours et repart neuf : sinon
      // un timer pendant et cette connexion se disputeraient le transport.
      this.arretVoulu = false;
      if (this.reconnexionTimer) {
        clearTimeout(this.reconnexionTimer);
        this.reconnexionTimer = null;
      }
      this.reconnexionDelai = 0;
      try {
        await this.#connecterWs();
      } catch (e) {
        // 1re connexion echouee. En chemin B (app native, transport WS), le
        // moteur n'est peut-etre pas encore up : on le LANCE selon l'hote (WSL
        // sous Windows, /bin/zsh sous macOS - contrat dans lanceur-moteur.mjs)
        // comme ENFANT MANAGE (avant-plan, tenu par l'app -> cycle de vie = celui
        // de l'app, fix du reap cote WSL), puis on retente. Hors Tauri (dev
        // navigateur), ou si le levier de falsif coupe le lancement : on propage
        // l'echec (le dev lance le dev-bridge a la main ; sous levier, l'ecran
        // reste "moteur n'a pas demarre" = G-wake).
        if (isTauri() && TRANSPORT_WS && !SAUTE_WAKE) {
          await this.#lancerMoteur();
          await this.#connecterAvecBackoff();
        } else {
          throw e;
        }
      }
    }
  }

  /**
   * LANCEMENT DU MOTEUR comme ENFANT MANAGE (avant-plan), selon l'hote.
   *
   * ENGINE_CMD ENGINE_ARGS = `wsl.exe -e bash -lc "cd <repo> && exec node
   * dev-bridge.mjs"` sous Windows, `/bin/zsh -lc "..."` sous macOS (contrat dans
   * lanceur-moteur.mjs) : la commande ne RETOURNE pas (foreground), donc cote
   * WSL rien n'est reape ; le moteur vit tant que l'app tient ce handle, et MEURT
   * quand l'app le tue - meme cycle de vie que le sidecar stdio du chemin A. Le
   * protocole reste WS ; ce child ne sert qu'au CYCLE DE VIE, donc sa sortie va
   * au log, PAS a onData (sinon on injecterait "[dev-bridge]..." + le stderr du
   * superviseur dans le parseur JSON-lines). On tue le child a la fermeture de
   * l'app -> pas d'orphelin (temoin live cote WSL : fermer l'app => pgrep
   * supervisor vide). Un echec de spawn est trace mais n'empeche pas le retry.
   */
  async #lancerMoteur(): Promise<void> {
    try {
      const cmd = Command.create(ENGINE_REF, ENGINE_ARGS);
      cmd.stdout.on("data", (chunk: string) => console.warn(`[${ENGINE_REF}]`, chunk));
      cmd.stderr.on("data", (chunk: string) => console.warn(`[${ENGINE_REF} err]`, chunk));
      cmd.on("close", () => {
        this.child = null;
        this.starting = null;
        this.failPending("moteur ferme");
      });
      this.child = await cmd.spawn();
      // FERMETURE DU CONTEXTE : le moteur est un ENFANT de l'app (comme le
      // stdio). On le tue au rechargement/fermeture -> pas d'orphelin
      // (parite chemin A). Portee honnete : couvre reload/navigation, pas un
      // crash de la webview (meme reserve que la branche stdio).
      if (typeof window !== "undefined") {
        const fermer = () => {
          void this.child?.kill();
        };
        window.addEventListener("beforeunload", fermer);
        window.addEventListener("pagehide", fermer);
        this.detacherFermeture = () => {
          window.removeEventListener("beforeunload", fermer);
          window.removeEventListener("pagehide", fermer);
        };
      }
    } catch (e) {
      console.warn(`[agent-host] lancement moteur (${ENGINE_CMD}) echoue:`, e);
    }
  }

  /**
   * RETENTE la 1re connexion apres le lancement, en backoff borne : le moteur
   * met quelques secondes a booter (WSL + supervisor + connecteurs). On retente
   * EXPLICITEMENT plutot que de compter sur onclose->#reconnecter, dont le
   * declenchement sur un echec de 1re connexion est runtime-dependant (mesure :
   * Node ne fire pas `close`, WebView2 si). Apres N essais infructueux, on
   * echoue vraiment (l'ecran dira "injoignable", le clic Redemarrer relancera).
   */
  async #connecterAvecBackoff(essais = 12): Promise<void> {
    let delai = 500;
    for (let i = 0; i < essais; i++) {
      try {
        await this.#connecterWs();
        return;
      } catch {
        await new Promise((r) => setTimeout(r, delai));
        delai = Math.min(Math.round(delai * 1.5), 3000);
      }
    }
    this.starting = null;
    throw new Error(`moteur injoignable apres reveil (${BRIDGE_URL})`);
  }

  /**
   * PREMIERE CONNEXION WS : resout a l'ouverture, rejette au premier echec (que
   * l'appelant voit). Une fermeture SUBIE ensuite declenche la reconnexion.
   */
  #connecterWs(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(BRIDGE_URL);
      let ouvert = false;
      ws.onopen = () => {
        ouvert = true;
        this.ws = ws;
        this.reconnexionDelai = 0; // succes : backoff neuf pour la prochaine fois
        resolve();
      };
      ws.onmessage = (e) => this.onData(String(e.data) + "\n");
      ws.onclose = () => {
        this.ws = null;
        this.starting = null; // relance possible
        this.failPending("transport ferme");
        // Ne relancer une reconnexion QUE sur une coupure SUBIE (socket ouverte
        // puis tombee). Un echec de 1re connexion (jamais ouverte) est deja
        // repris par l'appelant (#connecterAvecBackoff au cold-start / le reject) :
        // le laisser AUSSI declencher #reconnecter faisait tourner DEUX
        // reconnexions concurrentes -> 2 connexions WS -> reponse misroutee par le
        // pont mono-client -> app figee en silence (mesure 29/08). Decision
        // extraite dans transport-ws.mjs (vecteur transport-ws.test.mjs).
        if (doitReconnecter(ouvert, this.arretVoulu)) this.#reconnecter();
      };
      ws.onerror = () => {
        // Un echec AVANT la premiere ouverture rejette le demarrage. Apres, la
        // promesse est deja resolue : c'est onclose qui replanifie, on ne
        // rejette pas deux fois.
        if (!ouvert) {
          this.starting = null;
          reject(
            new Error(
              `moteur injoignable (${BRIDGE_URL}). En dev : node sidecar/src/dev-bridge.mjs`
            )
          );
        }
      };
    });
  }

  /**
   * RECONNEXION EN BACKOFF apres une coupure SUBIE. On RE-JOINT un pont attendu
   * - aucun process n'est relance ici (le reveil du moteur par wsl.exe est le
   * Lot 3), donc aucun risque de boucle de respawn. A l'ouverture, le pont
   * rejoue `supervisor.ready` et l'interface recharge d'elle-meme (useRoster).
   * Backoff plafonne a 5s pour ne pas marteler un poste vraiment absent.
   */
  #reconnecter() {
    if (this.arretVoulu || this.ws || this.reconnexionTimer) return;
    this.reconnexionDelai = Math.min(this.reconnexionDelai ? this.reconnexionDelai * 2 : 500, 5000);
    this.reconnexionTimer = setTimeout(() => {
      this.reconnexionTimer = null;
      if (this.arretVoulu || this.ws) return;
      const ws = new WebSocket(BRIDGE_URL);
      ws.onopen = () => {
        this.ws = ws;
        this.reconnexionDelai = 0;
      };
      ws.onmessage = (e) => this.onData(String(e.data) + "\n");
      ws.onclose = () => {
        this.ws = null;
        if (!this.arretVoulu) this.#reconnecter();
      };
      // onerror : pas de rejet (personne n'attend), onclose suit et replanifie.
      ws.onerror = () => {};
    }, this.reconnexionDelai);
  }

  // Rupture du transport : on rejette les requetes en vol ET on PREVIENT
  // l'interface. Rejeter seulement ne suffit pas - sans notification, un
  // ecran ouvert sans requete en cours garde son affichage "pret" intact.
  private failPending(reason: string) {
    for (const p of this.pending.values()) p.reject(new Error(reason));
    this.pending.clear();
    for (const fn of this.listeners) fn({ event: "host.down", params: { reason } });
  }

  async stop(): Promise<void> {
    // ARRET VOULU : coupe la reconnexion automatique. Sans ce drapeau, fermer le
    // WS ci-dessous declencherait onclose -> #reconnecter, et on se rebrancherait
    // aussitot apres avoir demande l'arret.
    this.arretVoulu = true;
    if (this.reconnexionTimer) {
      clearTimeout(this.reconnexionTimer);
      this.reconnexionTimer = null;
    }
    this.detacherFermeture?.();
    this.detacherFermeture = null;
    await this.child?.kill();
    this.ws?.close();
    this.child = null;
    this.ws = null;
    this.dernierBlocage = null;
  }

  async request<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.child && !this.ws) throw new Error("agent-host non demarre");
    const id = this.nextId++;
    const line = JSON.stringify({ id, method, params }) + "\n";
    const promise = new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    });
    // Le canal RPC suit le TRANSPORT, pas "un child existe-t-il ?" : en chemin B
    // (WS) le moteur WSL est pose comme this.child pour le SEUL cycle de vie
    // (kill-on-close), mais le protocole reste le WS - router l'envoi sur le child
    // enverrait la requete dans un stdin que dev-bridge ne lit pas -> perdue en
    // silence (mesure 29/08). Voir choisirCanalEnvoi (transport-ws.mjs).
    const canal = choisirCanalEnvoi(!!this.ws, !!this.child);
    if (canal === "ws") this.ws!.send(line.trim());
    else await this.child!.write(line);
    return promise;
  }

  private onData(chunk: string) {
    // Le plugin shell emet par ligne, mais on re-bufferise par securite.
    this.buffer += chunk;
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      // Annonce de blocage : on la retient AVANT tout le reste, car le
      // superviseur sort juste apres l'avoir emise.
      const blocage = lireBlocage(line);
      if (blocage) this.dernierBlocage = blocage;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(line);
      } catch {
        console.warn("[agent-host] ligne non-JSON:", line.slice(0, 120));
        continue;
      }
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        if (!p) continue;
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else
          p.reject(
            new Error(
              (msg.error as { message?: string })?.message ?? "erreur agent-host"
            )
          );
      } else if (typeof msg.event === "string") {
        for (const fn of this.listeners) fn(msg as unknown as HostEvent);
      }
    }
  }
}

export const agentHost = new AgentHost();
