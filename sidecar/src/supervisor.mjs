// agent-host : superviseur sidecar de Roster.
// Parle JSON-lines sur stdio avec le shell (Tauri ou script de test) et
// spawn 1 process enfant PAR agent (session Agent SDK isolee, restart
// individuel possible). Voir docs/SPEC-v0.md.
//
// Methodes POC : agent.start, agent.stop, agent.status, agent.list,
//                chat.send (le stream arrive en events "chat.stream").

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fork, spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import net from "node:net";
import { readJsonLines, makeWriter } from "./protocol.mjs";
import { creerJournal, installerFiletFatal, provoquerSiDemande } from "./journal-moteur.mjs";
import { Bus, makeEnvelope, HUB_ONLY_TYPES, DISPATCH_ONLY_TYPES } from "./bus.mjs";
import { lireGraphe, autoriseEnvoiPeer, voisins, definirPairs, formaterAnnuaire, signatureAnnuaire } from "./graphe.mjs";
import { autoriseEnvoiConnecteur, chatIdEstAutorise } from "./verrou-destination.mjs";
import { lireEndormis, marquerEndormi, marquerReveille, lireSignatureSommeil } from "./sommeil.mjs";
import { NON_CLASSE as UNCLASSIFIED } from "../../src/lib/non-classe.mjs";
import { TelegramApi, tokenHash } from "./telegram/api.mjs";
import { TelegramConnector } from "./telegram/connector.mjs";
import { nomCommande } from "./telegram/commandes-allowlist.mjs";
import { creerMagasinImages } from "./image-store.mjs";
import { ApprovalHub, HUB_SLUG } from "./approval/hub.mjs";
import { MagasinArbitrages } from "./decisions/magasin.mjs";
import { repondreArbitrage } from "./decisions/repondre.mjs";
import {
  enregistrer as enregistrerIdentite,
  verifier as verifierIdentite,
  revoquer as revoquerIdentite,
  liste as listeIdentites,
} from "./identites/agents-externes.mjs";
import { versionArbre } from "./version-arbre.mjs";
import { sabotaged, announceSabotage } from "./sabotage.mjs";
import { lireNotes, ajouterNote, basculerNote, retirerNote } from "./notes/store.mjs";
import { statut as agendaStatut, evenementsDuJour, creerEvenement } from "./agenda/calendar.mjs";
import { derniersMails } from "./agenda/gmail.mjs";
import { genererPkce, construireUrlConsentement, echangerCode } from "./agenda/oauth.mjs";
import { ecrireIdentifiants, lireClientOAuth, effacerIdentifiants } from "./agenda/store.mjs";
import { STATUS } from "../../src/lib/status-agent.mjs";
import {
  SLUG_INTENDANT,
  VERBES_INTENDANCE,
  CLAUDE_MD_INTENDANT,
  consigneImport,
  libelleOperation,
  consigneCreation,
  consigneBrouillonAgent,
  ouvrirOperation,
  noterEcriture,
  cloreOperation,
  lireOperation,
  listerOperations,
  operationEnCours,
} from "./projects/intendance.mjs";
import { importSetup } from "./import/importer.mjs";
import { readOnlySource } from "./import/safety.mjs";
import { inventory, formatReport } from "./import/detect.mjs";
import { ensureProject, readProject, listProjects, projectDir, appendJsonl, racineProjet } from "./projects/model.mjs";
import { normaliserLiens } from "../../src/lib/liens-projet.mjs";
import { buildDigest, unclassified, retoursRejetes, tousLesOrdres, toutesLesApprobations } from "./projects/aggregate.mjs";
import { provenanceEntry } from "./projects/provenance.mjs";
import { lireWeb, etatBackendWeb } from "./poste/backend-web.mjs";
import { capacitesPoste } from "./poste/capacites.mjs";
import { journaliserPoste, journalAvantGeste, lireJournalPourEcran, lireJournalPoste } from "./poste/journal.mjs";
import { carteDesChemins, formaterCarte } from "./poste/carte.mjs";
import { lireRecettes, ecrireRecettes, consignerRecette, recettesPourCarte, formaterSectionRecettes, resumeRecette, rejouerRecette, refroidirRecettes } from "./poste/recettes.mjs";
import { OUTILS_POSTE_COURTS } from "./poste/serveur.mjs";
import { decisionGeste, cibleGeste, cibleGesteNav, VERBES_WINDOWS, VERBES_NAV, finaliserTexteFenetre, finaliserSnapshotNav, bornerSnapshotNav } from "./poste/geste.mjs";
import { creerPontWindows } from "./poste/pont-windows.mjs";
import { creerBackendNavigateur } from "./poste/backend-navigateur.mjs";
import { estCatastrophe } from "./mcp/garde-catastrophe.mjs";

// PONT WINDOWS du poste (Lot 2) : UN seul, partage, DETENU par le superviseur.
// Paresseux (spawne au premier geste windows), relance s'il meurt (G3). onLog ->
// stderr du superviseur (une mort/relance se voit).
const pontWindows = creerPontWindows({ onLog: (t) => process.stderr.write(`[poste-pont] ${t}`) });

// BACKEND NAVIGATEUR du poste (Lot 3) : UN seul Playwright MCP (mode --extension,
// HTTP sur 127.0.0.1), partage, DETENU par le superviseur. Memes regles que le pont :
// paresseux (spawne au premier geste nav), relance s'il meurt, timeout (jamais un
// hang). Le superviseur en est client MCP HTTP (client-mcp-http.mjs, zero dep).
const backendNav = creerBackendNavigateur({
  onLog: (t) => process.stderr.write(`[poste-nav] ${t}`),
  // Lot6 Point 2 (reserve Jarvis 07/09) : la fermeture de l'onglet Welcome est un geste
  // SYSTEME sur la machine de Matteo -> journalise ICI, ou la journalisation vit, avec la
  // discipline G2 (intention avant, resultat apres) et le slug "systeme" (pas l'agent :
  // Matteo lit "c'est le poste qui a ferme cet onglet"). Sans ce callback, le backend NE
  // ferme PAS (invariant "pas de trace, pas de geste").
  journaliserSysteme: {
    avant: ({ verbe, cible }) => journalAvantGeste(WORKSPACE, { slug: "systeme", palier: "navigateur", verbe, cible }),
    resultat: ({ verbe, cible, ok, detail }) => {
      try {
        journaliserPoste(WORKSPACE, { slug: "systeme", palier: "navigateur", verbe, cible, ok, detail });
      } catch (e) {
        process.stderr.write(`poste: echec journal menage systeme (${String(e?.message ?? e)})\n`);
      }
      emettreJournalPoste();
    },
  },
});

// SURFACE ACTIONS MACHINE (Lot 4) : reemet la vue ECRAN du journal du poste,
// derivee du DISQUE (poste-journal.ndjson) a chaque action. Comme
// intendance.operation : une seule regle de derivation, l'ecran = le disque, pas
// un delta accumule cote front qui divergerait au premier evenement perdu.
function emettreJournalPoste() {
  try {
    write({ event: "poste.journal", params: { lignes: lireJournalPourEcran(WORKSPACE) } });
  } catch { /* best-effort : ne jamais casser un geste pour l'affichage */ }
}
import { scanAssets } from "./projects/scan.mjs";
import { previewAsset, readAsset } from "./projects/preview.mjs";
// Alias explicite : la surface mobile expose deja une propriete `apercuAsset`
// (plus bas) qui, elle, sert la VIGNETTE. Deux "apercu" dans le meme fichier se
// confondraient a la lecture ; celui-ci est l'apercu LEGER plein-ecran.
import {
  apercuAsset as apercuLegerAsset,
  bytesAsset,
  ouvrirAssetNatif,
} from "./projects/apercu.mjs";
import { writeAsset } from "./projects/write.mjs";
import { createAssetWatcher } from "./projects/watch.mjs";
import {
  creerMagasinPlanning,
  poserInstantane,
  projeterPlanning,
  retirerAgent,
} from "./projects/projection-planning.mjs";
import { creerServeurMobile } from "./mobile/server.mjs";
import {
  ouvrirAppairage,
  etatAppairage,
  accorderAgir,
  retirerAgir,
  appareilAutorise,
} from "./mobile/pairing.mjs";
import { verdictEcoute } from "./telegram/sante.mjs";
// `estIpTailnet` n'est plus importe ici : la seule condition qui l'appelait
// gardait un bloc mort (cf etatMobile). Elle reste exportee et testee pour ses
// autres appelants.
import { detecterTailnet, urlDistante } from "./mobile/tailnet.mjs";
import { sonderJoignable } from "./mobile/joignable.mjs";
import {
  emptyState,
  applyMessage,
  appliquerContexteUsage,
  publicView,
  reinitialiserMesuresDeSession,
  MESURES_DE_SESSION,
} from "./observability/state.mjs";
import { entreesDepuis, journaliser, lireActivite } from "./observability/activite.mjs";
import {
  mesurerEtEnregistrer as mesurerQuotaOAuth,
  vuePublique as vueQuota,
} from "./observability/usage-oauth.mjs";
import { createRitual, runRitual, readRituals, dueRituals } from "./rituals/engine.mjs";
import {
  createAutomation,
  listAutomations,
  dueAutomations,
  toggleAutomation,
  updateAutomation,
  deleteAutomation,
  runAutomation,
  onOrderDone as automationOnOrderDone,
  dispatchMission,
} from "./rituals/automations.mjs";
import { interpreterTexte } from "./rituals/interpret.mjs";
import { EFFORTS } from "./efforts.mjs";
import { CHAMPS_AGENT, classeDuChamp, trierChamps, champsDeConfort } from "./champs-agent.mjs";
import { capacitesEffort, mesurerModeles, normaliserId, capaciteEffort } from "./capabilities.mjs";
import { reconcilier } from "./reconciliation.mjs";
import { capturerBaselineTolerant } from "./baseline.mjs";
import { garantirIsolationMcp } from "./mcp/isolation.mjs";
import { lire as lireMcp, valider as validerMcp, empreinte as empreinteMcp, nomsAMonter, serveursAMonter } from "./mcp/declares.mjs";
import { CATALOGUE as CATALOGUE_CONNECTEURS, connecteursDe, ecrireAttribution } from "./mcp/connecteurs-par-agent.mjs";
import { providerDeMcp, PROVIDERS } from "./mcp/providers.mjs";
import { statutConnecteurs } from "./mcp/statut-connecteurs.mjs";
import { CATALOGUE_PLUGINS, CATEGORIES, cheminPlugin, pluginsSkillsDe, ecrireAttributionSp } from "./mcp/skills-plugins-par-agent.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Binaire enfant surchargeable UNIQUEMENT pour les tests de securite (on
// veut pouvoir brancher un enfant malveillant sur le vrai canal IPC).
const CHILD_PATH =
  process.env.ROSTER_CHILD_PATH || path.join(__dirname, "agent-child.mjs");
const WORKSPACE = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");

// JOURNAL DISQUE (ordre 2026-09-16-1350, PR 1), le plus tot possible : une
// exception ou un rejet non gere ecrit sa pile datee dans
// <WORKSPACE>/logs/moteur-<date>.log avant la mort par defaut de Node, qui ne
// change pas. Pourquoi un moniteur et pas des ecouteurs : journal-moteur.mjs.
// La ligne de sortie dit PAR OU le processus est parti : 0 = arret ordonne ou fin
// de stdin, 1 = exception, 2 = verrou d'instance deja pris.
const journal = creerJournal({ workspace: WORKSPACE, source: "superviseur" });
installerFiletFatal(journal);
journal.ligne(`demarrage du superviseur : node ${process.version}, parent ${process.ppid}`);
process.on("exit", (code) => journal.ligne(`sortie du superviseur, code ${code}`));

// QUELLE VERSION CE PROCESSUS SERT, relevee UNE FOIS a son demarrage.
//
// Une fois, et pas a chaque requete : la valeur qui compte est celle du code
// CHARGE EN MEMOIRE, pas celle du disque. Relire a chaque appel annoncerait la
// branche courante de l'arbre alors que le processus tournerait encore sur la
// precedente - un ecran qui ment d'autant plus qu'on vient de changer de
// branche, c'est-a-dire exactement au moment ou on le consulte.
const VERSION_SERVIE = versionArbre(path.join(__dirname, "..", ".."));

/**
 * Marque de CETTE instance, posee dans l'environnement de chaque enfant.
 * Sert a repondre avec certitude a "ce process est-il a nous ?" sans jamais
 * interroger un nom de commande. Un test de falsification peut la lire dans
 * /proc/<pid>/environ ; un futur ramassage d'orphelins s'appuiera dessus.
 */
const MARQUE = process.env.ROSTER_MARQUE_FORCEE || randomUUID();

const write = makeWriter(process.stdout);

// Lot 2a : etat du verbe d'ecriture + de la surveillance d'assets.
// `berliozWrites` memorise l'empreinte de la DERNIERE ecriture Berlioz par chemin,
// pour que le watcher distingue une sauvegarde de Berlioz (origine "berlioz",
// ignoree par l'ecran) d'une ecriture externe (origine "externe", conflit).
const berliozWrites = new Map();
const assetWatcher = createAssetWatcher({
  emit: (params) => write({ event: "project.asset.changed", params }),
  berliozWrites,
});
const registry = new Map(); // slug -> {child, status, sessionId, startedAt, pid, lastActivityAt}

// LEVIER E (suspension idle, politique Matteo 20/08) : rendre la RAM des agents
// IDLE pour en garder BEAUCOUP configures mais PEU actifs. Piloté par le besoin
// memoire (on ne suspend QUE quand la RAM manque pour demarrer), seuil idle
// genereux (filet), reveil AUTONOME (respawn --resume des qu'un message arrive).
// Degradation gracieuse : jamais de force/OOM - si on ne peut pas liberer, on
// REFUSE le start avec un message clair. Marge : plancher ~800 Mo (seuil du garde build).
// `!= null ? ...` et pas `|| default` : un seuil de 0 (suspendre tout idle) est
// une valeur VALIDE que `|| default` avalerait (0 est falsy).
const IDLE_SUSPEND_MS =
  process.env.ROSTER_IDLE_SUSPEND_MS != null ? Number(process.env.ROSTER_IDLE_SUSPEND_MS) : 10 * 60 * 1000; // 10 min (C3)
const RAM_FLOOR_MB = Number(process.env.ROSTER_RAM_FLOOR_MB) || 800;
const PER_AGENT_MB_EST = Number(process.env.ROSTER_PER_AGENT_MB_EST) || 400; // ~471 mesure, estimation prudente
// DODO TEMPOREL (C3) : un scan periodique endort les agents idle au-dela du
// seuil, MEME si la RAM est OK - additif au filet RAM. Configurable.
const IDLE_SCAN_MS = Number(process.env.ROSTER_IDLE_SCAN_MS) || 60_000; // 1 min
// PLAFOND DE COMPTE (C3) : pas plus de MAX_AWAKE agents eveilles a la fois (RAM ;
// mesure Matteo ~6-7 sessions Claude+MCP, a confirmer en reel). Depassement ->
// eviction LRU du plus vieux idle, sinon FILE d'attente (jamais de crash).
const MAX_AWAKE = Number(process.env.ROSTER_MAX_AWAKE) || 7;
// Slugs suspendus (idle) -> reveil auto sur message entrant. Une Map et non plus
// un Set depuis le lot 1d de la refonte V7 : elle garde la RAISON du sommeil,
// que le statut relit (agentStatus). null = endormi restaure du disque au
// demarrage, sommeil.json ne garde pas la raison.
const suspendus = new Map();
const startQueue = []; // slugs en attente d'un slot (plafond atteint) -> draines a la liberation
let sortieDemandee = false; // vrai des qu'un arret ordonne commence -> on ne draine plus la file

function memAvailableMB() {
  try {
    const m = fs.readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)\s+kB/);
    return m ? Math.round(Number(m[1]) / 1024) : Infinity; // pas de mesure -> ne pas suspendre
  } catch {
    return Infinity;
  }
}
// Agents suspendables : status IDLE, vivants, idle depuis plus que le seuil. Les
// plus anciennement idle d'abord (on garde chauds ceux qui ont servi recemment).
function agentsIdleSuspendables(maintenant = Date.now()) {
  const out = [];
  for (const [slug, e] of registry) {
    // `!suspendus.has` : le kill est asynchrone, un agent qu'on vient de suspendre
    // garde brievement status IDLE - sans ce filtre il serait re-selectionne.
    if (
      e.status === STATUS.IDLE &&
      e.child &&
      !suspendus.has(slug) &&
      e.lastActivityAt &&
      maintenant - e.lastActivityAt > IDLE_SUSPEND_MS
    ) {
      out.push({ slug, idle: maintenant - e.lastActivityAt });
    }
  }
  return out.sort((a, b) => b.idle - a.idle);
}
function suspendAgent(slug, raison = "idle") {
  suspendus.set(slug, raison);
  // C3 : l'etat sommeil est persiste AVANT le stop, pour survivre a un restart
  // (2c). C2b : on stampe EN MEME TEMPS la signature de l'annuaire que l'agent
  // connait a cet instant - au reveil, la comparer a l'annuaire frais dira si le
  // graphe a change pendant le sommeil, donc s'il faut le lui reinjecter.
  // marquerEndormi est neutralise sous "sommeil-non-persiste".
  marquerEndormi(WORKSPACE, slug, signatureAnnuaire(resoudrePairs(slug)));
  // sabotage "suspension-ne-libere-rien" : on marque mais on ne stoppe pas ->
  // la RAM n'est PAS rendue (la falsif doit rougir).
  if (!sabotaged("suspension-ne-libere-rien")) stopAgent(slug);
  // La RAISON distingue le sommeil AUTO (idle/RAM) du sommeil MANUEL (bouton
  // "endormir", C4) : le fil de visibilite doit pouvoir dire qui a endormi quoi.
  write({ event: "agent.suspendu", params: { agent: slug, raison } });
  // La file est drainee a la SORTIE effective de l'enfant (handler exit), pas
  // ici : le kill est asynchrone, et drainer depuis le corps d'un startAgent en
  // cours (via l'eviction) reintroduirait une reentrance racy.
}

// --- PLAFOND DE COMPTE + FILE (C3) ---

// Agents EVEILLES : vivants, non arretes, et PAS en cours de suspension. On
// exclut `suspendus` car suspendus.set() est synchrone alors que le kill est
// asynchrone - sans ca, evincer un agent ne libererait pas le compte tout de
// suite et un start legitime partirait a tort en file.
function agentsEveilles() {
  let n = 0;
  for (const [slug, e] of registry) {
    if (e.child && e.status !== STATUS.STOPPED && !suspendus.has(slug)) n++;
  }
  return n;
}

// Y a-t-il de la place pour un agent de plus ? Sous le plafond -> oui. Au
// plafond -> on tente d'evincer le plus vieux idle (LRU) pour liberer un slot ;
// si aucun idle n'est evincable -> non (l'appelant met en file). Sous
// "cap-ignore" (falsification), le plafond est ignore et on repond toujours oui.
function placePourUnDeplus() {
  if (sabotaged("cap-ignore")) return true;
  if (agentsEveilles() < MAX_AWAKE) return true;
  const c = agentsIdleSuspendables();
  if (c.length) {
    suspendAgent(c[0].slug); // libere un slot (LRU : le plus anciennement idle)
    return agentsEveilles() < MAX_AWAKE;
  }
  return false;
}

// Draine la file quand des slots se liberent. Ne demarre que si un slot est
// REELLEMENT libre (jamais d'eviction ici : ce serait faire la queue avancer en
// endormant quelqu'un d'autre). Borne : la file retrecit a chaque tour et
// agentsEveilles est plafonne, donc pas de boucle.
function drainerFile() {
  if (sortieDemandee) return; // arret en cours : ne pas ressusciter la flotte
  while (startQueue.length && agentsEveilles() < MAX_AWAKE) {
    const slug = startQueue.shift();
    const e = registry.get(slug);
    if (e && e.child && e.status !== STATUS.STOPPED && !suspendus.has(slug)) continue; // deja lance
    try {
      startAgent(slug);
    } catch {
      // RAM pleine ou autre : l'agent n'a pas demarre. Il n'est pas remis en
      // file (le prochain message/redemarrage le relancera) - on ne boucle pas.
    }
  }
}

// DODO TEMPOREL (C3) : scan periodique qui endort les agents idle au-dela du
// seuil, MEME si la RAM est OK. Additif au filet RAM. Chaque suspension draine
// la file (suspendAgent s'en charge).
function dodoScan() {
  for (const c of agentsIdleSuspendables()) suspendAgent(c.slug);
}
// Libere de la RAM pour un nouveau start, SEULEMENT si elle manque. Rend
// {ok:true} si assez de marge (ou liberable), {ok:false, ...} si on NE PEUT PAS
// sans forcer -> l'appelant refuse proprement (jamais d'OOM). Le kill etant
// asynchrone, on raisonne sur une estimation prudente (PER_AGENT_MB_EST) que le
// coussin RAM_FLOOR absorbe.
function libererRamSiNecessaire() {
  // TEST-ONLY (env-gate, defaut OFF) : force le chemin de suspension de facon
  // deterministe sans avoir a manquer reellement de RAM. Suspend le plus vieux
  // idle s'il y en a, sinon laisse passer (le 1er start ne doit PAS etre bloque).
  // N'existe QUE sous ROSTER_E_TEST_FORCE_SUSPEND=1, pour la falsif d'integration.
  if (process.env.ROSTER_E_TEST_FORCE_SUSPEND === "1") {
    const c = agentsIdleSuspendables();
    if (c.length) suspendAgent(c[0].slug); // suspendAgent gere le sabotage
    return { ok: true, suspendus: c.length ? [c[0].slug] : [] };
  }
  const dispo = memAvailableMB();
  if (dispo >= RAM_FLOOR_MB) return { ok: true, suspendus: [] }; // marge -> personne
  const deficit = RAM_FLOOR_MB - dispo;
  const candidats = agentsIdleSuspendables();
  const cible = Math.ceil(deficit / PER_AGENT_MB_EST);
  const aSuspendre = candidats.slice(0, cible);
  if (candidats.length < cible && !sabotaged("suspension-ne-libere-rien")) {
    // Pas assez d'idle suspendables pour couvrir le deficit -> on NE FORCE PAS.
    const actifs = [...registry.values()].filter((e) => e.status !== STATUS.STOPPED).length;
    return { ok: false, dispo, plancher: RAM_FLOOR_MB, actifs, idle_dispo: candidats.length };
  }
  for (const c of aSuspendre) suspendAgent(c.slug);
  return { ok: true, suspendus: aSuspendre.map((c) => c.slug) };
}

// L'OPERATION D'INTENDANCE OUVERTE, s'il y en a une. Une seule a la fois :
// l'intendant est un agent unique et il ne fait qu'une chose par tour.
//
// Elle vit ICI et pas dans l'agent, parce que c'est elle qui impute les
// ecritures. Un agent qui choisirait son operation pourrait attribuer ses
// ecritures a une operation close, et le journal cesserait d'etre une preuve -
// meme raison que l'identite d'expediteur du bus, qui est imposee et non
// declaree.
let operationCourante = null;

// L'IDENTITE CIBLE d'une creation d'agent en cours (brique 1). Pose par
// `agent.brouiller`, efface a la cloture de l'operation. L'intendant ne la
// connait pas - il ne fait que rediger le CLAUDE.md - c'est l'ecran qui l'a
// saisie ; elle sert a l'evenement de brouillon et au levier de falsification
// G1. Sa presence tient AUSSI lieu de "une creation d'agent est ouverte" : le
// handler brouillon-out refuse si elle est nulle.
let brouillonEnCours = null;

// Livraison bus -> agent. Garantie CONTRACT (section livraison) : une
// enveloppe destinee a un agent VIVANT declenche un tour (reveil). Si un tour
// est deja en cours, elle est mise en file et injectee a la fin de ce tour :
// on ne coupe jamais un tour actif, et rien n'attend une action humaine.
const bus = new Bus(
  WORKSPACE,
  (slug, envelope) => {
    write({ event: "bus.message", params: { agent: slug, envelope } });
    deliverToAgent(slug, envelope);
  },
  (envelope) => {
    notifyProjectChange(envelope);
    // COLD-START PAR MESSAGE (22/08) : onPublish fire pour TOUT publish, meme vers
    // un non-abonne. C'est le SEUL point qui voit un message adresse a un agent
    // jamais demarre (ou arrete apres restart) : ceux-la ne sont PAS abonnes
    // (on ne s'abonne qu'en demarrant, boot ne re-abonne que les suspendus),
    // donc `notify`/deliverToAgent ne les atteint pas. La branche "reveil" de
    // deliverToAgent ne couvre donc QUE les suspendus (abonnes) ; le cold-start
    // d'un arrete se fait ICI.
    maybeDemarrerParPair(envelope);
    // MARQUEUR = ORDER-DONE (automatisations) : un order-done qui solde une
    // occurrence en vol fait avancer son marqueur (rituals/automations.mjs). Un
    // order-done etranger a toute occurrence est ignore sans erreur. Le meme
    // order-done nourrit deja l'agregation (aggregate.mjs) ; ici il ne fait
    // qu'avancer le marqueur de l'auto concernee, sans reimplementer d'agregation.
    if (envelope.type === "order-done") {
      try {
        automationOnOrderDone(WORKSPACE, envelope.payload?.order_id);
      } catch (e) {
        write({ event: "automation.order-done-echec", params: { message: String(e?.message || e) } });
      }
    }
  }
);

// MAGASIN D'IMAGES EPHEMERE (Lot vision, D2) : les octets d'une image entrante
// (Telegram) ou transmise (bus) vivent ICI, en memoire bornee, jamais sur disque
// ni dans les jsonl. Le bus ne porte qu'une ref opaque ; la resolution ref->octets
// se fait au seul point de livraison (child.send bus-in, cf injectInbound).
const imageStore = creerMagasinImages();

// LIVE (vecteur D8) : une enveloppe qui change l'etat d'un ordre emet un
// evenement portant le projet concerne. L'UI n'a rien a rafraichir - c'est
// la difference concrete avec le QG OrientAI, qui exige un commit et un
// deploiement pour refleter un changement.
const ORDER_EVENT_TYPES = new Set([
  "order",
  "order-ack",
  "order-blocked",
  "order-unblock",
  "order-done",
]);
function notifyProjectChange(envelope) {
  if (!ORDER_EVENT_TYPES.has(envelope.type)) return;
  // le projet vient du champ declare, jamais d'une devinette : une enveloppe
  // de suivi (ack, done) n'en porte pas, on le retrouve via l'ordre d'origine.
  const declared = envelope.payload?.project ?? projectOfOrderId(envelope.payload?.order_id);
  write({
    event: "project.changed",
    params: {
      project: declared ?? UNCLASSIFIED,
      order_id: envelope.payload?.order_id ?? null,
      type: envelope.type,
      at: envelope.ts,
    },
  });
}

/** Retrouve le projet declare a l'EMISSION d'un ordre (jamais devine). */
function projectOfOrderId(orderId) {
  if (!orderId) return null;
  try {
    const u = unclassified(WORKSPACE);
    if (u.orders.some((o) => o.order_id === orderId)) return null;
    for (const p of listProjects(WORKSPACE)) {
      const d = buildDigest(WORKSPACE, p.slug, { withGit: false });
      if (d.orders.some((o) => o.order_id === orderId)) return p.slug;
    }
  } catch {
    /* vue indisponible : on ne devine pas pour autant */
  }
  return null;
}

// PUBLISHER INTERNE (arbitrage spec v0.1) : seul chemin par lequel une
// enveloppe peut porter from="hub". Il est appele en process par le hub et
// n'est expose NI comme methode RPC, NI au canal IPC des enfants. La regle
// "le from est impose par l'identite du canal emetteur" reste absolue pour
// tout ce qui vient d'un enfant ; le hub n'emprunte jamais ce chemin.
function publishInternal(envelope) {
  return bus.publish(envelope);
}

// ---------------------------------------------------------------------------
// LA PORTE DE L'ORDRE (lot 1, 01/08). UNE fonction, DEUX entrees.
//
// Entree 1 : le verbe RPC `order.dispatch`, emprunte par le poste.
// Entree 2 : le canal IPC des enfants, quand un agent heberge emet un `order`
//            par son outil MCP `bus_publish`.
//
// POURQUOI DEUX ENTREES ET PAS UNE PORTE FERMEE. La consigne initiale etait de
// fermer l'outil des agents ou d'ecrire pourquoi il reste ouvert. Retirer
// "order" de son enum priverait un ORCHESTRATEUR heberge - Jarvis dans
// Berlioz - de sa capacite centrale : ce serait casser la migration en croyant
// securiser le bus. Le laisser tel quel laisserait une seconde porte sans
// validation. Les deux entrees passent donc par la meme fonction, et chacune
// impose le `from` depuis SON canal : le poste ne peut pas se faire passer pour
// un agent, un agent ne peut pas se faire passer pour un autre.
//
// CE QUE L'APPELANT NE CHOISIT PAS : son `from`, l'`order_id`, l'`id`
// d'enveloppe, le `ts`. Tout le reste est a lui.
// ---------------------------------------------------------------------------

/**
 * Identite du POSTE sur le bus. Le poste n'est pas un agent : c'est l'humain
 * devant l'application.
 *
 * IL EST ENREGISTRE comme participant `service`, et cette phrase corrige la
 * precedente. Ce commentaire affirmait le 01/08 qu'il n'avait pas besoin de
 * l'etre, "le bus n'a pas a lui creer une boite aux lettres pour un acteur qui
 * ne recoit rien". L'affirmation etait fausse : il RECOIT les retours des
 * ordres qu'il dispatche. Sans boite, `bus.publish` refusait tout ack adresse
 * au poste avec "destinataire inconnu", et un ordre dispatche depuis
 * l'application ne pouvait jamais quitter l'etat `dispatched`.
 *
 * Mesure : premier order-ack reel du projet, 01/08 a 09h57, refuse.
 */
export const POSTE_SLUG = "poste";

/**
 * DESTINATAIRES SUIVIS : Berlioz enregistre leurs ordres et leur cycle de vie,
 * et ne les lance jamais.
 *
 * Ils ne sont pas des agents de Berlioz et n'ont pas vocation a le devenir par
 * ce lot (variante A2, ecartee par Matteo le 01/08 pendant son absence : elle
 * depend du chantier de traduction des droits). Ils recoivent leurs ordres par
 * un autre canal ; ce qui est enregistre ici, c'est le SUIVI, pas l'execution.
 *
 * La liste est en dur et c'est deliberé pour l'instant : une liste editable
 * depuis l'interface ferait du choix « qui est suivi » un geste utilisateur,
 * donc une surface a concevoir et a garder. Tant qu'il n'y a qu'un
 * destinataire, la constante dit la meme chose sans rien promettre.
 */
export const DESTINATAIRES_SUIVIS = ["claudette"];

/**
 * Champs qu'un appelant ne peut pas fournir, et pourquoi chacun.
 *
 * `from` n'est PAS dans cette liste, et c'est deliberé. Il est IGNORE, pas
 * refuse - meme traitement que sur le canal enfant (vecteur C1), ou un agent
 * qui annonce un `from` menteur voit sa valeur ecrasee sans que l'appel
 * echoue. Deux raisons de garder ce traitement plutot que de refuser :
 *   - il faut qu'un appelant PUISSE mentir pour que le levier
 *     `dispatch-from-libre` ait quelque chose a saboter. Une garde qui refuse
 *     l'appel avant que le mensonge ne soit lu rend la propriete
 *     infalsifiable : on ne saurait plus si le `from` est impose ou seulement
 *     jamais rencontre ;
 *   - l'ordre reste emis, et c'est le comportement sur : un ordre perdu au
 *     motif que son emetteur s'est mal declare serait un travail qui
 *     disparait.
 */
const CHAMPS_REFUSES = {
  order_id: "l'identifiant est genere : le choisir permettrait d'ecraser un ordre existant",
  id: "l'identifiant d'enveloppe est genere",
  ts: "l'horodatage est celui de l'emission, pas celui que l'appelant declare",
};

/**
 * Identifiant d'ordre. Lisible d'abord : c'est ce que l'ecran affiche en tete
 * de carte et de fiche, et la convention posee a la main jusqu'ici avait cette
 * forme (`2026-07-26-0900-claudette-socle`). La seconde est dans l'horodatage
 * parce que deux dispatches dans la meme minute sont banals quand ils sont
 * enchaines par un agent, et qu'un identifiant en collision ECRASE l'autre.
 */
function genererOrderId(to, titre) {
  const t = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const horodatage =
    `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}` +
    `-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}`;
  const slugTitre = String(titre)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // diacritiques
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return [horodatage, to, slugTitre].filter(Boolean).join("-");
}

/**
 * Emet un ordre. Seul chemin par lequel une enveloppe `type: "order"` naît.
 *
 * @param {string} emetteur identite IMPOSEE par le canal appelant
 * @param {object} champs   ce que l'appelant a le droit de dire
 * @param {string} canal    "rpc" | "agent", pour la trace
 */
function dispatcherOrdre(emetteur, champs, canal) {
  const { to, title, project, priority, deadline, depends_on, ...reste } = champs ?? {};

  // REFUS EXPLICITE, jamais une ignorance silencieuse. Ignorer un `order_id`
  // fourni laisserait l'appelant croire qu'il a ete pris en compte, et c'est
  // exactement la classe de defaut que ce lot ferme : un champ qui disparait
  // sans que personne ne l'apprenne.
  // sabotage dispatch-order-id-libre : l'identifiant fourni est ACCEPTE au
  // lieu d'etre refuse. C'est le levier de la propriete la plus grave des
  // trois - un identifiant choisi ECRASE l'ordre qui le portait deja, puisque
  // ordersFromBus indexe par order_id et que la derniere pose gagne
  // (aggregate.mjs:92). Sans ce levier, la propriete etait presente sans avoir
  // jamais montre qu'elle savait manquer : les deux autres sabotages ne
  // touchent pas ce chemin, ils passent par bus.publish.
  const idForce = sabotaged("dispatch-order-id-libre") ? reste.order_id : undefined;
  for (const champ of Object.keys(CHAMPS_REFUSES)) {
    if (champ === "order_id" && idForce !== undefined) continue;
    if (reste[champ] !== undefined) {
      throw new Error(`champ ${champ} refuse : ${CHAMPS_REFUSES[champ]}`);
    }
  }
  if (!to || typeof to !== "string") throw new Error("destinataire manquant");
  if (to === "*") throw new Error(`to:"*" interdit pour order`);
  if (!bus.isRegistered(to)) throw new Error(`destinataire inconnu: ${to}`);
  // L'ERREUR NOMME LE CHAMP REEL. Elle disait "titre manquant" alors que le
  // champ attendu s'appelle `title` : un appelant qui lisait l'erreur au pied de
  // la lettre ajoutait `titre` et echouait une seconde fois, sans rien apprendre
  // de plus. C'est ce piege qu'a rencontre Jarvis en heberge le 09/09 (il s'est
  // rabattu sur le type `info`, ce qui etait le bon geste). Le champ RESTE
  // requis : il alimente genererOrderId, donc un ordre sans titre n'a pas
  // d'identite - ce n'est pas une formalite qu'on pourrait assouplir.
  if (!title || typeof title !== "string") {
    throw new Error('champ `title` manquant (chaine) : le titre porte l\'identifiant de l\'ordre');
  }

  // sabotage dispatch-from-libre : lit le from annonce par l'appelant au lieu
  // de l'imposer. Jumeau de c1-no-force, qui protege deja la meme propriete sur
  // le canal enfant - l'asymetrie entre les deux canaux etait le trou.
  const from = sabotaged("dispatch-from-libre") ? (reste.from ?? emetteur) : emetteur;

  const order_id = idForce ?? genererOrderId(to, title);
  const envelope = makeEnvelope({
    from,
    to,
    type: "order",
    payload: {
      order_id,
      title,
      // Le projet est POSE, jamais devine : un ordre sans projet tombe en
      // non-classe et le DIT (regle d'etancheite, aggregate.mjs:4-7).
      ...(project ? { project } : {}),
      priority: priority ?? "normal",
      deadline: deadline ?? null,
      ...(Array.isArray(depends_on) && depends_on.length ? { depends_on } : {}),
    },
  });
  const id = bus.publish(envelope);
  write({
    event: "order.dispatched",
    params: { order_id, from, to, canal, at: envelope.ts },
  });
  return { id, order_id, from, to, ts: envelope.ts };
}

// DISPATCH D'UNE AUTOMATISATION (approche A + reveil Opt2, decisions Matteo
// 30/08). Ferme le `dispatch` injecte de runAutomation sur le reel : reveil
// d'un agent ARRETE par startAgent (= le verbe du bouton "demarrer", agent.start,
// HORS perimetre D2 - D2 gouverne les sources BUS non fiables, pas le supervisor
// qui demarre lui-meme un agent), puis dispatch d'un order DEPUIS LE POSTE.
//
// L'order_id est genere par genererOrderId, qui fold deja l'horodatage a la
// seconde -> chaque tir est un ordre distinct, donc un order-done retarde d'un
// tir precedent ne peut pas s'attribuer a l'occurrence courante.
//
// Le reveil est le geste de l'utilisateur qui a cree ET active l'automatisation,
// differe a l'echeance : aucune forge de `from`, aucune source bus, aucun
// affaiblissement de garde. Levier de falsification : automation-skip-startagent.
async function dispatchAutomation({ automation, agents }) {
  return dispatchMission(
    { agents, mission: automation.mission, project: automation.project },
    {
      estArrete: (a) => {
        const e = registry.get(a);
        return !e || e.status === STATUS.STOPPED || !e.child;
      },
      demarrer: (a) => startAgent(a),
      dispatchOrder: (a, mission, project) => {
        try {
          return dispatcherOrdre(
            POSTE_SLUG,
            { to: a, title: mission, ...(project ? { project } : {}) },
            "automation"
          ).order_id;
        } catch {
          // agent inconnu au bus, titre manquant, etc. : pas d'order_id pour cet
          // agent (les autres passent). L'occurrence n'enregistrera que les
          // order_ids reellement dispatches -> le marqueur attend ceux-la.
          return null;
        }
      },
    }
  );
}

/** Refus d'une pose brute d'ordre, avec sa trace. Commun aux deux canaux. */
function refuserOrdreBrut({ source, agent, payload }) {
  write({
    event: "security.forged-order",
    params: {
      source,
      ...(agent ? { agent } : {}),
      message:
        "Un ordre ne peut pas etre pose par une publication brute : " +
        "elle ne verifie ni l'emetteur ni l'identifiant. Utiliser order.dispatch.",
    },
  });
  hub.audit({ event: "forged-order-rejected", source, ...(agent ? { agent } : {}), payload: payload ?? {} });
}

const hub = new ApprovalHub({
  dir: path.join(WORKSPACE, "services", "hub"),
  workspaceDir: WORKSPACE,
  bus,
  publishInternal,
  emit: (evt, params) => {
    write({ event: evt, params });
    // Push d'une nouvelle demande vers le canal de l'agent proprietaire.
    if (evt === "approval.requested") pushApprovalToChannel(params.approval_id);
    // Une demande decidee ailleurs (UI) ou expiree doit se refleter sur le
    // canal : pas de bouton fantome qui survit a la decision.
    if (evt === "approval.expired") finalizeOnChannel(params.approval_id, "expired", "ui");
  },
});

// LE MAGASIN DES ARBITRAGES (lot 1 du chantier 4.0). Parallele au hub : meme
// forme, autre nature. Il n'est PAS un participant du bus, et ce n'est pas un
// oubli - un arbitrage ne s'adresse a personne d'adressable, c'est tout son
// interet. Voir sidecar/src/decisions/magasin.mjs pour le motif complet.
const arbitrages = new MagasinArbitrages({
  dir: path.join(WORKSPACE, "services", "decisions"),
});

/** Connecteur associe a un agent (V1 : 1 connecteur -> 1 agent). */
function connectorForAgent(agent) {
  for (const conn of connectors.values()) {
    if (conn.agent === agent) return conn;
  }
  return null;
}

function pushApprovalToChannel(approvalId) {
  const entry = hub.readQueue()[approvalId];
  if (!entry) return;
  const conn = connectorForAgent(entry.agent);
  if (!conn) return; // pas de canal : la demande attend dans l'UI
  // Le push passe par le BUS (channel-out), jamais en appel direct : il
  // herite ainsi de la persistance et de la redelivery si le connecteur
  // est down au moment de la demande.
  let relais;
  try {
    publishInternal(
      makeEnvelope({
        from: HUB_SLUG,
        to: conn.slug,
        type: "channel-out",
        payload: {
          channel: "telegram",
          chat_id: conn.ownerChatId(),
          action: "approval-request",
          approval_id: approvalId,
          text: entry.title,
        },
      })
    );
    relais = { canal: "telegram", connecteur: conn.slug, ok: true };
  } catch (e) {
    relais = { canal: "telegram", connecteur: conn.slug, ok: false, erreur: String(e?.message || e) };
  }
  relais.publie_le = new Date().toISOString();

  // ENREGISTRE AU MOMENT DU FAIT. Quelqu'un dont la session est suspendue
  // veut savoir si la demande a atteint son telephone : c'est une
  // information qu'on ne peut pas reconstituer apres coup. On note ce qui
  // s'est REELLEMENT passe, l'echec comme le succes - jamais seulement le
  // cas flatteur, sinon l'ecran affirmerait un relais jamais mesure.
  //
  // Portee exacte : "remis au bus pour ce canal". Le bus garantit la
  // redelivery si le connecteur est down ; il ne garantit pas que le
  // telephone a deja recu. L'interface combine donc ce fait avec l'etat
  // vivant du canal plutot que d'annoncer une reception.
  const q = hub.readQueue();
  if (q[approvalId]) {
    q[approvalId].relaye_vers = relais;
    hub.writeQueue(q);
  }
}

function finalizeOnChannel(approvalId, decision, by) {
  const entry = hub.readQueue()[approvalId];
  if (!entry) return;
  const conn = connectorForAgent(entry.agent);
  conn?.finalizeExternal(approvalId, decision, by).catch(() => {});
}

// Approbations en attente cote enfants : approval_id -> {slug, callId}
const pendingApprovals = new Map();

// Etat interne observable par agent (voir observability/state.mjs).
// Alimente par le flux SDK qui transite deja : aucune sonde supplementaire,
// aucune metrique fabriquee.
const observed = new Map(); // slug -> state
function obsState(slug) {
  if (!observed.has(slug)) observed.set(slug, emptyState(slug));
  return observed.get(slug);
}

// PROJECTION DU PLANNING par agent (voir projects/projection-planning.mjs).
// L'agent pousse son instantane de backlog par la porte NOMMEE `backlog-out` ;
// le moteur n'en tient pas une seconde copie. En memoire, comme `observed` :
// c'est une projection de session, pas un etat persiste (le retrait au /clear
// arrive au Lot B).
const magasinPlanning = creerMagasinPlanning();

// Connecteurs : slug bus ("tg:<nom>") -> TelegramConnector.
// VERROU : un token_hash ne peut etre polle que par UN connecteur.
const connectors = new Map();
const tokenLocks = new Map(); // token_hash -> slug connecteur

/**
 * ROUTAGE DE LA REPONSE CONVERSATIONNELLE.
 *
 * Un agent qui repond a un message de canal publie un `channel-out` avec un
 * `reply_to` pointant le `channel-in` d'origine, mais son payload ne porte pas
 * forcement le `chat_id` : c'est une donnee de ROUTAGE, et la confier a
 * l'obeissance du modele est fragile - constate en test e2e reel le 21/07,
 * "chat_id is empty", la reponse ne repartait jamais.
 *
 * On la resout donc STRUCTURELLEMENT : le `channel-in` d'origine est dans
 * l'inbox PERSISTE de l'agent, on y relit le chat_id. Ca survit a un
 * redemarrage du superviseur, contrairement a une table en memoire.
 *
 * NE PAS SE FIER AU TYPE. Constate en e2e reel le 21/07 : l'agent repond via
 * l'outil bus_publish, dont le type par defaut est "info" - il ne produit
 * JAMAIS un "channel-out", ce type n'est pas dans ses mains. Ce qui fait
 * d'un message une reponse de canal, ce n'est donc pas son type mais sa
 * SITUATION : destine a un connecteur ET repondant a un channel-in. Un
 * premier vecteur qui fabriquait un "channel-out" a la main testait une forme
 * que le vrai agent ne produit pas.
 *
 * DEUX REGLES DURES :
 *  - on ne DEVINE jamais. Sans reply_to resolvable, pas d'envoi : un routage
 *    devine enverrait potentiellement la reponse a la MAUVAISE personne, ce
 *    qui est bien pire qu'un echec.
 *  - en particulier, jamais de repli sur "la derniere conversation vue" : un
 *    agent peut suivre plusieurs conversations sur le meme canal.
 */
function resoudreDestination(slug, envelope) {
  const payload = envelope.payload ?? {};
  // VERROU DE DESTINATION #2 : LE `chat_id` D'UN AGENT N'EST PAS LU.
  //
  // Cette ligne honorait AUPARAVANT tout chat_id present, sans condition et
  // avant toute autre verification. Un agent qui posait `chat_id` dans son
  // payload choisissait donc librement le destinataire, y compris un chat qui
  // n'a jamais ete appaire - mesure du 09/09, verifiee empiriquement (texte ET
  // photo partis vers un chat non appaire, sans la moindre trace d'anomalie).
  // Le controle de propriete existait plus bas mais n'etait jamais atteint :
  // ce retour anticipe le court-circuitait.
  //
  // Seul le HUB garde ce droit, et c'est mesure et non suppose : sur 135
  // enveloppes reelles, `hub` est le SEUL emetteur a poser un chat_id (4 fois,
  // toujours `action:"approval-request"`), et les deux producteurs internes
  // (supervisor.mjs:740 push d'approbation, 4995 reponse de commande) emettent
  // tous deux avec `from: HUB_SLUG`. AUCUN agent n'en a jamais pose.
  //
  // Un agent est donc route par les seules voies qu'il ne choisit pas : son
  // `reply_to` (la conversation d'origine) ou l'ownerChatId de son connecteur.
  // Il peut toujours ecrire a Matteo ; il ne peut plus ecrire a quelqu'un d'autre.
  // Levier de falsification : verrou-chat-id-agent.
  // Le levier vit DANS chatIdEstAutorise, pas ici : sinon le vecteur pur qui
  // teste cette fonction resterait vert sous sabotage.
  const chatIdAutorise = chatIdEstAutorise({ from: envelope.from, hubSlug: HUB_SLUG });
  if (payload.chat_id && chatIdAutorise) return { ok: true, payload };
  if (payload.chat_id && !chatIdAutorise) {
    // On ne refuse pas l'envoi : on IGNORE la destination annoncee et on
    // reprend la resolution normale. L'agent garde sa voix, il perd seulement
    // le choix du destinataire. Le champ est retire pour qu'aucune couche en
    // aval ne le relise et ne le croie valide.
    const { chat_id: _ignore, ...sansChatId } = payload;
    envelope = { ...envelope, payload: sansChatId };
    write({
      event: "channel.chat-id-ignore",
      params: { connector: slug, envelope_id: envelope.id, from: envelope.from },
    });
    return resoudreDestination(slug, envelope);
  }
  // Le push d'approbation resout son destinataire LUI-MEME (chat proprietaire)
  // et porte deja sa propre erreur, precise et actionnable ("aucun chat
  // apparie"). L'intercepter ici remplacerait ce diagnostic par un vague
  // "destination inconnue" qui ferait chercher un bug de routage inexistant.
  // On laisse donc passer : c'est la couche qui SAIT qui doit expliquer.
  if (payload.action === "approval-request") return { ok: true, payload };
  // Levier de falsification : on laisse passer sans resoudre. Le connecteur
  // recoit alors un chat_id vide - exactement le defaut du 21/07.
  if (sabotaged("routage-sans-resolution")) return { ok: true, payload };

  // POST PROACTIF AUTORISE (follow-up 30/08). SANS reply_to (donc pas une reponse
  // a une conversation) et destine a SON connecteur (from === conn.agent, ou le
  // hub), le message va au chat appaire UNIQUE (ownerChatId). Ce N'EST PAS deviner
  // (regle "on ne DEVINE jamais" ci-dessus) : ownerChatId est le seul chat appaire
  // du canal, jamais "la derniere conversation vue" - un post proactif n'a pas
  // d'origine conversationnelle, la question "quelle conversation ?" ne se pose
  // pas. Une REPONSE (avec reply_to) n'entre PAS ici : elle reste resolue vers son
  // origine, la securite "bonne personne pour une reponse" intacte. Un TIERS
  // (from !== conn.agent) n'a pas ce repli - pas de spam de l'owner via un canal
  // qui n'est pas le sien. C'est le SEUL chemin de livraison d'un resultat produit
  // par un agent, qui ne peut emettre qu'un bus_publish (type info), jamais un
  // channel-out. Levier : routage-proactif-sans-owner.
  if (!envelope.reply_to && !sabotaged("routage-proactif-sans-owner")) {
    const conn = connectors.get(slug);
    const autorise = conn && (envelope.from === conn.agent || envelope.from === HUB_SLUG);
    const owner = autorise ? conn.ownerChatId() : null;
    if (owner != null) {
      return { ok: true, payload: { ...payload, channel: payload.channel ?? "telegram", chat_id: owner } };
    }
  }

  const origine = envelope.reply_to
    ? bus.trouverRecue(envelope.from, envelope.reply_to)
    : null;
  if (!origine || origine.type !== "channel-in" || !origine.payload?.chat_id) {
    return {
      ok: false,
      raison: envelope.reply_to
        ? `reply_to ${envelope.reply_to} introuvable ou sans chat_id : destination inconnue`
        : "channel-out sans chat_id ni reply_to : destination inconnue",
    };
  }
  return {
    ok: true,
    payload: {
      ...payload,
      chat_id: origine.payload.chat_id,
      channel: payload.channel ?? origine.payload.channel,
      conversation_id: payload.conversation_id ?? origine.payload.conversation_id,
      // repondre DANS le fil du message d'origine quand le canal le permet
      reply_to_message_id: payload.reply_to_message_id ?? origine.payload.message_id,
    },
  };
}

/**
 * REFUS DEFINITIF (message poison, 09/09). Un refus que NOUS prononcons sur le
 * CONTENU de l'enveloppe ne changera jamais d'avis : la forme du payload, la
 * destination interdite, un chat non appaire seront refuses a l'identique au
 * prochain essai. Or le bus redelivre tout non-acke a chaque abonnement : sans
 * ce traitement, une seule enveloppe fautive rejoue et re-echoue a CHAQUE
 * redemarrage, indefiniment.
 *
 * Mesure du 09/09 qui a rendu le probleme visible : apres le fix D2, l'enveloppe
 * 560d12e6 (forme `attachments`, refusee) etait la SEULE non-ackee de l'inbox de
 * tg-test1, condamnee a rejouer sans fin. Le verrou de destination allait
 * multiplier ce cas, puisqu'il cree une nouvelle classe de refus permanents.
 *
 * On acke donc, mais JAMAIS en silence : la raison est ecrite dans le journal
 * d'envoi du connecteur avec le statut `refuse-definitivement`. Rien n'est
 * perdu - c'est consultable a cote des envois reussis - on cesse seulement de
 * retenter l'impossible.
 *
 * LA LIGNE, et elle est nette : est definitif ce que le moteur refuse LUI-MEME
 * avant tout appel reseau, sur des donnees qui ne bougeront pas. Un echec VENU
 * du reseau (Telegram indisponible, 429, coupure) reste transitoire, n'est pas
 * acke, et sera retente - c'est le comportement at-least-once existant, on n'y
 * touche pas.
 */
function refuserDefinitivement(conn, slug, envelope, stage, raison) {
  write({
    event: "channel.refus-definitif",
    params: { connector: slug, stage, envelope_id: envelope.id, from: envelope.from, message: raison },
  });
  try {
    conn.tracerRefusDefinitif(envelope, raison);
  } catch (e) {
    process.stderr.write(`connecteur ${slug}: trace de refus impossible (${String(e?.message ?? e)})\n`);
  }
  // Acke APRES la trace : si la trace echoue, on prefere rejouer que perdre la
  // raison. Un refus muet serait pire qu'un refus repete.
  bus.ack(slug, envelope.id);
}

function deliverToConnector(slug, envelope) {
  const conn = connectors.get(slug);
  if (!conn) return; // reste en inbox, redelivre au restart du connecteur

  // VERROU DE DESTINATION #1 : UN AGENT N'ECRIT QUE PAR SON PROPRE CONNECTEUR.
  //
  // Mesure du 09/09 : rien n'imposait ce lien. `autoriseEnvoiPeer` laisse passer
  // tout envoi dont un bout n'est pas un agent (graphe.mjs:186) - donc
  // agent -> connecteur n'etait borne par personne - et `bus.publish` ne verifie
  // que l'existence du destinataire. Un agent pouvait donc emettre avec le bot
  // d'un AUTRE agent.
  //
  // Le HUB est la seule exception, et elle est mesuree, pas supposee : sur 135
  // enveloppes reelles des deux connecteurs, les seuls emetteurs cross-connecteur
  // sont `hub` (push d'approbation et reponse de commande, supervisor.mjs:740 et
  // 4995). Le trafic `dev -> tg:test1` releve dans l'historique n'est PAS un cas a
  // preserver : c'est un artefact de reattribution (le connecteur a ete cree le
  // 22/07 a 17:11:54 et dev y ecrit a 17:12:56, il etait le sien avant de passer a
  // jarvis), eteint depuis le 01/08.
  const verdictDest = autoriseEnvoiConnecteur({
    from: envelope.from,
    agentDuConnecteur: conn.agent,
    connecteur: slug,
    hubSlug: HUB_SLUG,
  });
  if (!verdictDest.ok) {
    return refuserDefinitivement(conn, slug, envelope, "destination", verdictDest.raison);
  }

  // La resolution s'applique a TOUT message destine a un connecteur, quel que
  // soit son type : c'est la destination et le reply_to qui font la reponse
  // de canal, pas l'etiquette. Les cas structures portent deja leur chat_id et
  // ressortent inchanges.
  let aEnvoyer = envelope;
  {
    const r = resoudreDestination(slug, envelope);
    if (!r.ok) {
      // ECHEC NOMME plutot que message perdu : on dit ou et pourquoi, on
      // n'envoie rien vers le vide et on n'invente aucune destination. Definitif :
      // un reply_to introuvable ne le deviendra pas, et une enveloppe sans
      // destination resolvable n'en gagnera jamais une.
      return refuserDefinitivement(conn, slug, envelope, "routage", r.raison);
    }
    aEnvoyer = { ...envelope, payload: r.payload };
  }

  conn.deliverOut(aEnvoyer).catch((e) => {
    // Un refus que le connecteur prononce sur le CONTENU (forme de piece jointe,
    // ref morte, chat non appaire) est definitif et porte `permanent`. Tout le
    // reste vient du reseau : transitoire, pas acke, retente.
    if (e?.permanent) {
      return refuserDefinitivement(conn, slug, aEnvoyer, "outbound", String(e?.message || e));
    }
    write({
      event: "channel.error",
      params: { connector: slug, stage: "outbound", message: String(e?.message || e) },
    });
  });
}

function deliverToAgent(slug, envelope) {
  if (slug.startsWith("tg:")) return deliverToConnector(slug, envelope);
  const entry = registry.get(slug);
  if (!entry || entry.status === STATUS.STOPPED || !entry.child) {
    // LEVIER E : REVEIL AUTONOME. Un agent SUSPENDU (idle) qui recoit un message
    // est respawne (--resume via last_session_id) ; l'enveloppe est deja
    // persistee en inbox par le bus (persist-then-notify), donc bus.subscribe la
    // redelivre au demarrage. Le supervisor reprend seul, sans geste humain.
    // Falsif "reveil-ne-reprend-pas" : on ne respawn pas -> le message reste
    // bloque en inbox (la falsif rougit).
    if (suspendus.has(slug) && !sabotaged("reveil-ne-reprend-pas")) {
      try {
        const res = startAgent(slug); // sort de suspendus, reprend la session
        // res.queued : plafond atteint, aucun slot ni eviction possible. L'agent
        // reste endormi/en file, l'enveloppe reste en inbox (persist-then-notify)
        // et il demarrera+resumera quand un slot se libere (drainerFile). Aucune
        // perte, mais PAS de "reveille" : il n'a pas repris.
        if (!res?.queued) write({ event: "agent.reveille", params: { agent: slug } });
      } catch (e) {
        // Memoire pleine (degradation gracieuse) : le message RESTE en inbox,
        // redelivre a un reveil ulterieur. Aucune perte.
        write({ event: "agent.reveil-differe", params: { agent: slug, raison: String(e?.message || e) } });
      }
    }
    return; // reste en inbox, redelivre au restart/reveil
  }
  if (entry.status === STATUS.WORKING) {
    entry.pendingInbound.push(envelope);
    return;
  }
  if (sabotaged("wake-no-inject")) return; // sabotage : pas de reveil
  injectInbound(entry, slug, envelope);
}

// COLD-START PAR MESSAGE (22/08, decision Matteo option i). Un message d'une
// source AUTORISEE demarre a froid un agent ARRETE, qui consomme alors le
// message persiste (persist-then-notify + redelivrance a l'abonnement dans
// startAgent). Appele depuis onPublish (fire pour TOUT publish) : c'est le seul
// point qui atteint un agent NON abonne (jamais lance, ou arrete apres restart).
//
// AUTORISATION, sans nouveau bypass (D2) :
//   - source = AGENT (pair) : le graphe a deja tranche au publish
//     (autoriseEnvoiPeer, both-agents). Une arete absente = message jamais
//     publie = on n'arrive jamais ici. Deny-by-default herite.
//   - source = CONNECTEUR (channel-in Telegram) : l'autorisation est le BINDING
//     connecteur->agent. Mesure connector.mjs : le `to` d'un channel-in est
//     TOUJOURS `this.agent` (fixe a la creation, jamais derive du message), donc
//     un expediteur ne peut pas cibler un agent arbitraire. Pas un bypass.
//   - source = SERVICE (hub/poste) ou inconnue : PAS de cold-start.
//
// GARDE STRUCTURELLE conservee : un participant sans dossier agents/<slug>/
// (service pur, destinataire-suivi sans agent) n'est jamais demarre - startAgent
// jetterait "agent inconnu", mais on ne l'appelle meme pas.
//
// ANTI-CASCADE (D5) : borne par le GRAPHE (deny-by-default, aretes finies posees
// par un humain) et le PLAFOND (MAX_AWAKE + file drainerFile). Un agent deja
// vivant n'est jamais re-demarre (garde de vivacite ci-dessous) ; startAgent est
// idempotent sur un non-arrete. Le pire cas reste borne au composant connexe du
// graphe, a concurrence plafonnee.
function maybeDemarrerParPair(envelope) {
  const slug = envelope.to;
  // agent HEBERGE seulement (dossier present). Un service pur n'en a pas.
  if (!fs.existsSync(path.join(WORKSPACE, "agents", slug))) return;
  // Suspendu -> reveil (resume) gere par deliverToAgent (il EST abonne). Pas ici.
  if (suspendus.has(slug)) return;
  // Deja vivant (running/starting) -> deliverToAgent injecte. Pas de cold-start.
  const entry = registry.get(slug);
  if (entry?.child && entry.status !== STATUS.STOPPED) return;
  // D2 : pair (graphe) ou channel-in (binding) uniquement.
  const kindFrom = bus.participants.get(envelope.from)?.kind;
  if (!["agent", "connector"].includes(kindFrom)) return;
  if (sabotaged("demarrage-par-pair-inerte")) return;
  try {
    // startAgent tel quel (D3) : frais si jamais lance, resume si last_session_id.
    const res = startAgent(slug);
    // res.queued : plafond atteint -> en file, le message reste en inbox et il
    // demarrera au slot libre (drainerFile). Zero perte, mais pas "demarre".
    if (!res?.queued) {
      write({ event: "agent.demarre-par-pair", params: { agent: slug, par: envelope.from } });
    }
  } catch (e) {
    write({ event: "agent.demarrage-differe", params: { agent: slug, raison: String(e?.message || e) } });
  }
}

/**
 * Injecte un LOT d'enveloppes en UN SEUL tour de session.
 *
 * Pourquoi un lot et non une par une (remontee du 20/07, remontee en V1 par
 * Jarvis) : chaque injection consomme un tour, donc du quota. Un agent qui
 * redemarre apres une coupure sur un canal bavard recevait autant de tours
 * que de messages en attente - facture surprise, et l'utilisateur voyait
 * son agent mouliner sur des messages deja anciens. Un seul tour porte
 * desormais tout l'arriere.
 *
 * Ce qui ne change PAS : l'ack reste a l'injection (par message), la
 * reaction "vu" est posee sur CHAQUE message d'origine, et l'ordre
 * chronologique est preserve dans le lot.
 */
// LIVRAISON D'IMAGE (Lot vision, D2) : le bus ne porte qu'une ref opaque
// (payload.image.ref). Juste avant de remettre le lot a l'enfant, on resout
// chaque ref -> octets depuis le magasin et on les attache sur un champ de
// LIVRAISON transitoire `__vision` (jamais persiste, jamais renvoye au bus).
// L'enfant (agent-input) en fait un bloc image ; sans ca il ne verrait qu'une
// ref texte. Une ref expiree/inconnue devient une note visible (regle 9), pas
// un bloc muet. On copie l'enveloppe : la version persistee (deja ackee, avec la
// seule ref) n'est pas touchee -> zero base64 dans inbox/outbox.jsonl.
function resoudreImagesPourLivraison(lot) {
  return lot.map((env) => {
    const ref = env?.payload?.image?.ref;
    if (!ref) return env;
    const img = imageStore.resoudre(ref);
    if (!img) return { ...env, __vision: { error: "ref_expiree", detail: ref } };
    return { ...env, __vision: { media_type: img.media_type, data: img.data } };
  });
}

function injectInbound(entry, slug, envelopes) {
  const lot = Array.isArray(envelopes) ? envelopes : [envelopes];
  if (!lot.length) return;
  entry.status = STATUS.WORKING;
  entry.child.send({ type: "bus-in", envelopes: resoudreImagesPourLivraison(lot) });
  for (const envelope of lot) {
    // CONSOMMATION A LA FIN DU TOUR (22/08, decision Matteo). On N'ACKE PLUS a
    // l'injection : le curseur avancait a la POUSSEE, pas au traitement reel.
    // Un agent reset/coupe apres la poussee mais AVANT de traiter etait donc
    // "livre" (acke, jamais re-pousse) mais oublie -> PERTE (les 2 sondes de la
    // recette). On memorise l'id comme "en traitement pour ce tour" ; l'ack (=
    // marquage consomme persistant, cursor.json) est pose a la fin du tour, sur
    // le signal `idle` du child. Crash/reset avant l'idle -> non acke -> re-livre
    // au reveil (fin de la perte). Un consomme n'est jamais re-livre (fin du
    // doublon : le dedup est porte par le BUS, il survit au reset du contexte
    // agent). Levier de falsif "consommation-a-l-injection" : on re-acke ICI,
    // et le vecteur no-loss doit rougir.
    if (sabotaged("consommation-a-l-injection")) bus.ack(slug, envelope.id);
    else entry.enTraitement = (entry.enTraitement ?? []).concat(envelope.id);
    write({
      event: "bus.injected",
      params: {
        agent: slug,
        id: envelope.id,
        from: envelope.from,
        batch_size: lot.length,
      },
    });
    // Reaction "vu" posee des l'injection (RECU != consomme) : signal
    // d'affichage, orthogonal au curseur. On la garde a l'injection.
    if (envelope.type === "channel-in") {
      const conn = connectors.get(envelope.from);
      conn?.onInjected(envelope);
    }
  }
  if (lot.length > 1) {
    write({
      event: "bus.batched",
      params: { agent: slug, count: lot.length, turns_saved: lot.length - 1 },
    });
  }
  write({ event: "agent.status", params: agentStatus(slug) });
}

function flushPending(slug) {
  const entry = registry.get(slug);
  if (!entry || entry.status === STATUS.STOPPED) return;
  // toute la file part en UN tour, pas un tour par message
  const lot = entry.pendingInbound.splice(0);
  if (!lot.length) return;
  // sabotage batch-one-by-one : un tour par message (le comportement
  // couteux d'avant le regroupement)
  if (sabotaged("batch-one-by-one")) {
    for (const env of lot) injectInbound(entry, slug, [env]);
    return;
  }
  injectInbound(entry, slug, lot);
}

// ---------- workspace ----------

function ensureWorkspace() {
  fs.mkdirSync(path.join(WORKSPACE, "orders"), { recursive: true });
  // Re-enregistre les participants deja sur disque (agents et connecteurs) :
  // le bus doit les connaitre des le demarrage pour la redelivery.
  const agentsDir = path.join(WORKSPACE, "agents");
  if (fs.existsSync(agentsDir)) {
    for (const slug of fs.readdirSync(agentsDir)) {
      bus.register(slug, { kind: "agent", dir: path.join(agentsDir, slug) });
    }
  }
  // LE POSTE EST UN PARTICIPANT, et il ne l'etait pas (defaut du 01/08).
  //
  // `order.dispatch` pose des ordres dont l'emetteur est le poste. J'avais
  // ecrit qu'il n'avait pas besoin d'etre enregistre, "sa trace est l'enveloppe
  // elle-meme dans l'inbox du destinataire". C'etait vrai de l'ALLER et faux du
  // RETOUR : `bus.publish` refuse un destinataire inconnu, donc personne ne
  // pouvait repondre au poste. Aucun order-ack, aucun order-blocked, aucun
  // order-done sur un ordre venu de lui.
  //
  // TROUVE PAR LE PREMIER RETOUR REEL, et par rien d'autre : les 17 assertions
  // du vecteur de la porte verifiaient le DEPART, jamais la boucle. Un aller
  // sans retour se teste tres bien et ne sert a rien.
  //
  // Kind "service", comme le hub : le poste n'est pas un agent, c'est l'humain
  // devant l'application. Il recoit maintenant dans `services/poste/bus/`.
  bus.register(POSTE_SLUG, {
    kind: "service",
    dir: path.join(WORKSPACE, "services", "poste"),
  });
  // le hub est un participant de kind "service" (jamais un agent)
  bus.register(HUB_SLUG, {
    kind: "service",
    dir: path.join(WORKSPACE, "services", "hub"),
  });
  // LES DESTINATAIRES SUIVIS, ni lances ni lancables (arbitrage Matteo, 01/08
  // 19h33 - variante A1).
  //
  // Le probleme qu'ils resolvent : les ordres reels du projet partent par
  // `claude-peers` vers un agent qui n'est pas heberge ici. Berlioz n'en
  // voyait donc aucun - 4 ordres sur le bus contre 32 dans le vault, mesure du
  // 01/08 a 19h18 - et l'ecran des projets montrait une activite qui n'etait
  // pas celle du projet. Enregistrer le destinataire suffit a ce que l'ordre
  // ENTRE, se voie dans les digests et porte les memes statuts.
  //
  // POURQUOI CE N'EST PAS UNE PORTE VERS L'EXECUTION, et pourquoi aucune garde
  // n'est ajoutee ici. La propriete « suivi, jamais lance » ne tient pas par
  // une verification : elle tient par le DOSSIER. `startAgent` exige
  // `WORKSPACE/agents/<slug>/` et jette `agent inconnu` sinon ; `agent.list`
  // lit ce meme dossier ; `deliverToAgent` sort immediatement faute d'entree
  // au registre ; et `bus.publish` ne notifie qu'un ABONNE, or on ne s'abonne
  // qu'en demarrant. Ecrire une garde en plus donnerait l'illusion que c'est
  // elle qui protege, et la vraie borne - le chemin - passerait pour un
  // detail qu'un refactor peut deplacer.
  //
  // Le revers d'une garantie structurelle est qu'elle ne montre pas qu'elle
  // sait manquer : c'est le levier `suivi-enregistre-comme-agent` qui s'en
  // charge, en posant le meme destinataire sous `agents/` avec son
  // `agent.json`. Sous ce sabotage il redevient reellement lancable.
  //
  // `kind: "service"` et non un `"peer"` neuf : personne ne consomme le kind
  // d'un participant hors la validation de `register` (mesure du 01/08), donc
  // une valeur d'enumeration de plus serait a faire vivre pour zero
  // information.
  for (const slug of DESTINATAIRES_SUIVIS) {
    if (sabotaged("suivi-enregistre-comme-agent")) {
      // `claudeMd` est OBLIGATOIRE : sans lui `ensureAgent` jette au boot et
      // le superviseur ne se leve pas. Le vecteur expirerait alors sur son
      // attente de `supervisor.ready` au lieu de rougir sur ses assertions -
      // un sabotage qui empeche de mesurer ne falsifie rien, il aveugle.
      ensureAgent(slug, {
        name: slug,
        description: "destinataire suivi, mal range par sabotage",
        allowed_tools: ["Read", "Glob", "Grep"],
        claudeMd: "# Destinataire suivi mal range (sabotage)\n",
      });
      continue;
    }
    // COLLISION DE SLUG (fix 22/08) : un slug qui a DEJA un dossier agents/<slug>/
    // est un agent HEBERGE, deja enregistre kind:agent par la boucle agents
    // ci-dessus (:856). Le reenregistrer ici en service ECRASERAIT l'agent dans
    // la Map participants (derniere ecriture gagne) -> busDir router[ait] ses
    // messages vers services/<slug> au lieu de agents/<slug>, et l'agent demarre
    // (qui s'abonne a agents/) ne les consommerait jamais. Mesure : claudette,
    // destinataire-suivi du POC 01/08 devenue agent heberge le 19/08 -> le
    // message du jarvis heberge tombait dans services/claudette (agents/ vide).
    // Un slug ne peut pas etre a la fois "suivi jamais lance" ET heberge :
    // l'agent gagne. On le dit (derive de config a nettoyer). Falsif :
    // "collision-service-ecrase-agent" retire la garde -> le service ecrase, le
    // message reroute vers services/ (le vecteur de routage rougit).
    if (fs.existsSync(path.join(agentsDir, slug)) && !sabotaged("collision-service-ecrase-agent")) {
      write({ event: "destinataire-suivi.ignore-car-agent", params: { slug } });
      continue;
    }
    bus.register(slug, {
      kind: "service",
      dir: path.join(WORKSPACE, "services", slug),
    });
  }
  const connDir = path.join(WORKSPACE, "connectors");
  if (fs.existsSync(connDir)) {
    for (const name of fs.readdirSync(connDir)) {
      const dir = path.join(connDir, name);
      const cfgPath = path.join(dir, "connector.json");
      if (!fs.existsSync(cfgPath)) continue;
      const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      bus.register(cfg.slug, { kind: "connector", dir });
    }
  }
  const wsFile = path.join(WORKSPACE, "workspace.json");
  if (!fs.existsSync(wsFile)) {
    fs.writeFileSync(
      wsFile,
      JSON.stringify({ name: "AgentDesk", version: 0, created: new Date().toISOString() }, null, 2) + "\n"
    );
  }
  // AUCUN AGENT PAR DEFAUT (decision Matteo, 21/07). Une installation neuve
  // livre un espace VIDE : c'est l'ecran de premier lancement qui invite a
  // creer le premier agent, ou a importer un dossier existant.
  //
  // Avant, `main` etait (re)cree a CHAQUE demarrage - pas seulement au
  // premier. L'espace ne pouvait donc jamais etre vide et l'ecran de premier
  // lancement etait inatteignable, porte d'import comprise.
  //
  // Consequence assumee cote tests : plus aucun ne peut compter sur un agent
  // implicite. Chacun cree le sien, ce qui est plus sain - un test qui
  // suppose un agent ment sur ses prerequis.
  fs.mkdirSync(path.join(WORKSPACE, "agents"), { recursive: true });
}

function ensureAgent(slug, { name, description, allowed_tools, claudeMd, color, model = null, effort = null }) {
  const dir = path.join(WORKSPACE, "agents", slug);
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(dir, "memory"), { recursive: true });
  // le bus cree le sous-dossier bus/ et connait desormais ce participant
  bus.register(slug, { kind: "agent", dir });
  const agentFile = path.join(dir, "agent.json");
  if (!fs.existsSync(agentFile)) {
    fs.writeFileSync(
      agentFile,
      JSON.stringify(
        {
          slug,
          name,
          description,
          // Couleur d'identification editable, persistee des la creation.
          // Defaut deterministe si l'appelant n'en fournit pas.
          color: color ?? defaultColor(slug),
          allowed_tools,
          // MODELE ET EFFORT poses DES LA CREATION (brique 1) : la fiche est
          // complete tout de suite, pas laissee a un defaut pauvre. startAgent
          // les relit (meta.model / meta.effort, memes champs que agent.confort)
          // donc l'agent demarre avec. `null` = non pose, le SDK prend son
          // defaut - c'est le comportement des agents crees avant ce lot.
          model,
          effort,
          last_session_id: null,
          created: new Date().toISOString(),
        },
        null,
        2
      ) + "\n"
    );
  }
  const claudeMdFile = path.join(dir, "CLAUDE.md");
  if (!fs.existsSync(claudeMdFile)) fs.writeFileSync(claudeMdFile, claudeMd);
  // ISOLATION MCP des la creation : le settings.json de l'agent porte le
  // reglage, donc un humain qui ouvre le fichier VOIT que cet agent n'herite
  // pas des connecteurs de la maison. L'enfant le regarantit au montage (les
  // agents nes avant ce lot, et les dossiers importes, passent par la).
  garantirIsolationMcp(dir);
  return dir;
}

function readAgentJson(slug) {
  const p = path.join(WORKSPACE, "agents", slug, "agent.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeAgentJson(slug, data) {
  const p = path.join(WORKSPACE, "agents", slug, "agent.json");
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

/**
 * SEUL point d'ecriture de la fiche d'un agent, pour les deux verbes.
 *
 * `classeAutorisee` decide de ce qui passe : le verbe de confort n'ecrira
 * jamais un droit, meme si l'appelant le glisse dans la charge utile. Le tri
 * est deny-by-default (un champ inconnu vaut "droits"), et ce qui est ecarte
 * est RENDU A L'APPELANT avec sa raison.
 *
 * L'ancien `agent.update` copiait champ a champ et ignorait l'inconnu en
 * silence : on obtenait un 200 sur un reglage mort. Le fichier avait deja
 * tranche ce principe pour lui-meme sur `effort` et sur `slug` - c'est
 * generalise, pas invente.
 */
function majAgent(agent, champs, classeAutorisee, origine = "bureau") {
  const dir = path.join(WORKSPACE, "agents", agent ?? "");
  if (!agent || !fs.existsSync(dir)) throw new Error(`agent inconnu: ${agent}`);

  const { retenus, refuses } = trierChamps(champs, classeAutorisee);

  if (retenus.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(retenus.color))
    throw new Error(`couleur invalide: ${retenus.color} (attendu #rrggbb)`);
  // L'effort est un ensemble FERME (contrairement au modele, chaine libre) :
  // une valeur hors liste ne serait pas rejetee par le SDK, elle serait
  // ignoree en silence - donc un reglage mort. On refuse a l'entree.
  // `null` est legitime et signifie "pas de choix" -> defaut du SDK.
  if (
    retenus.effort !== undefined &&
    retenus.effort !== null &&
    !EFFORTS.includes(retenus.effort)
  )
    throw new Error(`effort invalide: ${retenus.effort} (attendu ${EFFORTS.join(" | ")} ou null)`);

  const meta = readAgentJson(agent);
  for (const [k, v] of Object.entries(retenus)) meta[k] = v;
  writeAgentJson(agent, meta);

  // DEUX evenements distincts, et l'ORIGINE dans chacun. C'est ce qui rend
  // comptable "des droits ont-ils ete modifies depuis le telephone".
  write({
    event: classeAutorisee === "droits" ? "agent.droits.modifies" : "agent.confort.modifie",
    params: { agent, champs: Object.keys(retenus), origine },
  });
  write({ event: "agent.status", params: agentStatus(agent) });
  return { ...agentStatus(agent), refuses };
}

// ---------- agents ----------

// Couleur d'identification par defaut, DETERMINISTE du slug. Sert uniquement
// de valeur initiale : agent.json porte un champ `color` editable (ecran de
// configuration). Une couleur presente dans agent.json l'emporte toujours.
// Palette calee sur le design (teal/bleu/rose/vert... du canvas Roster).
const AGENT_PALETTE = [
  "#3fbfae", "#8b93f8", "#e08bc0", "#a3c96a",
  "#6fb2e8", "#d98b6a", "#b98be0", "#e0c56a",
];
export function defaultColor(slug) {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return AGENT_PALETTE[h % AGENT_PALETTE.length];
}

// Un agent CONNU (present au registre, ou dont le dossier existe) peut voir
// son agent.json devenir illisible en cours de route : dossier supprime,
// disque plein, ecriture interrompue. Un chemin d'ARRET ne doit jamais jeter
// pour autant - c'est la famille de bugs du 20/07 : un arret qui echoue en
// route laisse des enfants vivants derriere lui. On degrade l'identite (le
// slug, lui, reste vrai) et on SIGNALE le probleme au lieu de le taire.
const metaWarned = new Set();
function readAgentMetaTolerant(slug) {
  try {
    return readAgentJson(slug);
  } catch (e) {
    // Levier de falsification : garde retiree, on rejette comme avant.
    if (sabotaged("meta-unguarded")) throw e;
    if (!metaWarned.has(slug)) {
      metaWarned.add(slug);
      write({
        event: "agent.meta-unreadable",
        params: { agent: slug, message: String(e?.message || e) },
      });
    }
    return null;
  }
}

/**
 * Chemin du CLAUDE.md d'un agent. LE CHEMIN N'EST JAMAIS FOURNI PAR
 * L'APPELANT : il est construit ici depuis WORKSPACE/agents/<slug>. La seule
 * surface d'attaque est donc le SLUG, et elle est fermee a deux tours :
 *
 *   1. validation stricte du slug (^[a-z0-9][a-z0-9-]*$) : ni `..`, ni `/`,
 *      ni chemin absolu ne peuvent y survivre ;
 *   2. defense en profondeur - le chemin RESOLU doit rester sous
 *      WORKSPACE/agents. Si un jour la regexp est assouplie, cette seconde
 *      barriere tient encore.
 *
 * Enjeu concret : sans elle, un slug de traversee atteindrait nos setups de
 * production (~/.claude, ~/CLAUDE.md, ~/projets/.claude) en LECTURE comme en
 * ECRITURE. Ce sont des chemins proteges du projet.
 */
function claudeMdPath(slug) {
  // Le levier de falsification retire la validation du slug - et seulement
  // elle : c'est ce qu'on veut prouver load-bearing.
  if (!sabotaged("claude-md-unguarded") && !/^[a-z0-9][a-z0-9-]*$/.test(slug ?? "")) {
    throw new Error(`slug invalide: ${slug}`);
  }
  const base = path.resolve(WORKSPACE, "agents");
  const dir = path.resolve(base, slug ?? "");
  if (!sabotaged("claude-md-unguarded") && dir !== base && !dir.startsWith(base + path.sep)) {
    throw new Error("chemin hors du workspace refuse");
  }
  if (!fs.existsSync(dir)) throw new Error(`agent inconnu: ${slug}`);
  return path.join(dir, "CLAUDE.md");
}

// ---------- vue mobile ----------
const PORT_MOBILE_DEFAUT = Number(process.env.ROSTER_MOBILE_PORT || 8792);
let serveurMobile = null;
let ecouteMobile = null;

// L'ACTIVATION EST UN CHOIX, ET LE CHOIX SE SOUVIENT.
// Interrupteur ETEINT a l'installation. Une fois allume par un geste
// conscient, il PERSISTE : la vue mobile repart avec Roster. Et l'inverse est
// tout aussi important - un interrupteur eteint doit le rester apres un
// redemarrage. Sans cette symetrie on aurait un etat qui ne survit pas a
// l'evenement qui l'a produit, la version inverse du motif de la semaine.
const MOBILE_CONF = () => path.join(WORKSPACE, "mobile.json");

function lireConfMobile() {
  try {
    return JSON.parse(fs.readFileSync(MOBILE_CONF(), "utf8"));
  } catch {
    // Absent = jamais active. C'est l'etat d'une installation neuve.
    return { active_par_l_utilisateur: false, host: null, port: null };
  }
}

function ecrireConfMobile(conf) {
  fs.mkdirSync(WORKSPACE, { recursive: true });
  fs.writeFileSync(MOBILE_CONF(), JSON.stringify(conf, null, 2) + "\n");
}

/** Reprise au demarrage : UNIQUEMENT si l'utilisateur avait allume. */
function reprendreMobile() {
  const conf = lireConfMobile();
  if (!conf.active_par_l_utilisateur && !sabotaged("mobile-autostart-always")) return;
  // La reprise ne doit JAMAIS empecher le superviseur de demarrer : si le
  // port est pris ou l'interface refusee, on le SIGNALE et on continue sans
  // ecoute, plutot que de tomber. Un echec de reprise est un incident de
  // confort, pas une raison de priver Matteo de son bureau.
  demarrerMobile({ port: conf.port, host: conf.host, persister: false }).catch((e) =>
    write({
      event: "supervisor.log",
      params: { level: "warn", message: `reprise de l'ecoute mobile impossible : ${e.message}` },
    })
  );
}

function demarrerMobile({ port, host, persister = true } = {}) {
  if (serveurMobile) return etatMobile();
  // LOOPBACK par defaut. Le sabotage ouvre a toutes les interfaces : c'est
  // exactement la propriete qu'on veut prouver load-bearing.
  const hote = host ?? (sabotaged("mobile-listen-anywhere") ? "0.0.0.0" : "127.0.0.1");
  const p = Number(port ?? PORT_MOBILE_DEFAUT);
  serveurMobile = creerServeurMobile({
    workspaceDir: WORKSPACE,
    listerProjets: () => listProjects(WORKSPACE),
    // Le planning du telephone lit la MEME source que l'onglet Planning du
    // bureau. Pas de seconde notion d'ordre, pas de second calcul.
    listerOrdres: () => tousLesOrdres(WORKSPACE),
    // Les approbations en attente, y compris celles d'agents SANS ordre - le
    // cas courant quand Matteo allume un agent depuis son telephone.
    listerApprobations: () => toutesLesApprobations(WORKSPACE),
    // LES ARBITRAGES, tous, sans filtre. Le telephone est la seule surface de
    // Matteo quand il n'est pas au poste : un arbitrage qui n'y arriverait pas
    // serait perdu pour lui, quoi qu'en dise le bureau.
    listerArbitrages: () => arbitrages.liste(),
    // LES RETOURS NON RATTACHES, meme source que le bureau. Le telephone ne les
    // avait pas : un `order-blocked` orphelin - une raison de blocage qui
    // n'existe pour personne - etait invisible sur la seule surface que Matteo
    // a pendant son absence.
    listerRejets: () => retoursRejetes(WORKSPACE),
    // L'IDENTITE D'UN AGENT NON HEBERGE, relue A CHAQUE APPEL - c'est ce qui
    // rend la revocation effective sans redemarrer quoi que ce soit.
    verifierIdentiteAgent: ({ secret }) => verifierIdentite(WORKSPACE, { secret }),
    // LA POSE. `agent` arrive deja verifie par la garde ; ce transport ne
    // decide de rien, il appelle le magasin.
    poserArbitrage: (champs) => {
      const entree = arbitrages.poser(champs);
      write({
        event: "arbitrage.pose",
        params: {
          id: entree.id,
          agent: entree.agent,
          question: entree.question,
          bloquant: entree.bloquant,
          projet: entree.projet,
          ordre: entree.ordre,
        },
      });
      return entree;
    },
    // CE QUE CE PROCESSUS SERT. Releve a son demarrage, transporte tel quel :
    // ce serveur ne relit pas l'arbre, sinon il annoncerait le disque et non
    // le code qui repond.
    versionServie: VERSION_SERVIE,
    /**
     * L'ETAT DE TOUS LES CANAUX. Un canal declare mais non demarre n'a pas de
     * connecteur en memoire : il est rendu quand meme, avec son verdict
     * "arretee". L'omettre ferait disparaitre de l'ecran precisement le canal
     * qu'on cherche quand on a perdu le contact.
     */
    listerCanaux: () =>
      listConnectors().map((c) => {
        const conn = connectors.get(c.slug);
        if (!conn)
          return {
            slug: c.slug,
            agent: c.agent,
            running: false,
            ecoute: verdictEcoute({ running: false, lastHeartbeat: null }),
            dernier_message: null,
            derniere_erreur: null,
            illisible: Boolean(c.unreadable),
            mesure_a: new Date().toISOString(),
          };
        return etatCanal(conn);
      }),
    /**
     * RELANCER UN CANAL : arret puis demarrage, et on RESSAIE de mesurer.
     *
     * `startConnector` leve si le jeton est invalide - c'est ce qu'on veut :
     * relancer un canal casse doit le DIRE. On ne rend pas `ok: true` sur une
     * relance qui n'a pas abouti.
     */
    relancerCanal: async (slug) => {
      const propre = stripSlug(slug);
      try {
        const conn = connectors.get(propre);
        if (conn) {
          conn.stop();
          connectors.delete(propre);
        }
      } catch {
        /* deja arrete : ce n'est pas une panne */
      }
      const r = await startConnector(propre);
      const conn = connectors.get(propre);
      return { ok: true, ...r, etat: conn ? etatCanal(conn) : null };
    },
    /**
     * LE VOCABULAIRE DU CONFORT : ce qu'un ecran a le droit de PROPOSER.
     *
     * Sans lui, un selecteur de modele sur le telephone serait alimente par
     * une table ecrite en dur - c'est-a-dire par une supposition sur ce que le
     * SDK accepte. Les modeles viennent de la MESURE (la meme que le bureau,
     * `listeModelesPourEcran`), les efforts de la source unique `EFFORTS`.
     * Aucun litteral n'est redeclare cote page.
     *
     * Si la mesure echoue, `mesure: false` remonte tel quel : l'ecran saura
     * qu'il ne SAIT pas, au lieu d'afficher un choix invente.
     */
    listerConfort: async () => ({
      ...(await listeModelesPourEcran()),
      efforts: EFFORTS,
      champs: champsDeConfort(),
    }),
    digest: (slug) => buildDigest(WORKSPACE, slug, { withGit: true }),
    /**
     * L'ETAT DES AGENTS POUR LE TELEPHONE, plus le PLAN.
     *
     * Le plan est ajoute ici et non dans `agentStatus` : celui-la decrit le
     * cycle de vie du process, le plan est une MESURE de session. Les fondre
     * ferait survivre le plan a l'endroit ou l'on decrit ce qui tourne.
     *
     * `publicView` est le seul chemin de sortie de l'etat observe - il porte
     * deja la doctrine du `null` (« aucun plan mesure », jamais une barre
     * vide) et le levier `obs-plan-invente`. Y passer plutot que de lire
     * `obsState().plan` en direct garde ce levier operant depuis le telephone.
     */
    etatAgents: () =>
      fs.existsSync(path.join(WORKSPACE, "agents"))
        ? fs.readdirSync(path.join(WORKSPACE, "agents")).map((slug) => ({
            ...agentStatus(slug),
            plan: publicView(obsState(slug)).plan,
          }))
        : [],
    apercuAsset: (slug, chemin) => previewAsset(WORKSPACE, slug, chemin),

    // LES QUATRE GESTES. Ce serveur est un TRANSPORT : il appelle les memes
    // verbes que le bureau, il n'en reimplemente aucun. Un nouveau transport
    // vers un vieux verbe ne doit pas se doter de sa propre garde - c'est
    // ainsi qu'on fabrique un contournement qu'aucune garantie ne surveille.
    // CROISE (sabotage geste-eteindre-rallumer-croises) : le cablage inverse,
    // l'action fait le contraire du bouton. C'est le danger nomme le 22/07
    // ("eteindreAgent -> startAgent") - inerte en prod, load-bearing sous test.
    eteindreAgent: (slug) =>
      sabotaged("geste-eteindre-rallumer-croises") ? startAgent(slug) : stopAgent(slug),
    rallumerAgent: (slug) =>
      sabotaged("geste-eteindre-rallumer-croises") ? stopAgent(slug) : startAgent(slug),
    // NO-OP (sabotage geste-confort-noop) : la route repond succes sans ecrire.
    reglerConfortAgent: (slug, champs, { origine }) =>
      sabotaged("geste-confort-noop")
        ? { slug, refuses: [], _horsMoteur: true }
        : majAgent(slug, champs, "confort", origine),
    // L'approbation ne recoit PAS de porte a elle : elle passe par le hub,
    // garde par P5/P7 (seul un approbateur declare decide) et A6 (non
    // forgeable par un agent). `by` est impose ici - le telephone ne peut pas
    // se declarer "ui".
    // LES DEUX GESTES DE LA FICHE. Meme regle que les autres : ce serveur est
    // un TRANSPORT, il appelle le verbe deja garde et ne se dote pas d'une
    // garde a lui. Ce qu'il ajoute, et lui seul peut le faire, c'est
    // l'ORIGINE - imposee par le transport, jamais declaree par l'appelant.
    cloreOrdre: (order_id, note, { origine }) => clore(order_id, note, origine),
    // REPONDRE A UN ARBITRAGE depuis le telephone. Meme implementation que le
    // bureau : une seconde « pour le mobile » divergerait, et c'est toujours
    // celle qu'on ne teste pas qui derive.
    repondreArbitrage: (params, { origine }) => repondre(params, { origine }),
    rouvrirOrdre: (order_id, { origine }) => rouvrir(order_id, origine),
    deciderApprobation: ({ approval_id, decision, note }) => {
      // HORS-HUB (sabotage geste-approbation-hors-hub) : chemin parallele non
      // garde qui annonce le succes sans que hub.decide tranche. La demande
      // reste pending, P5/P7 n'ont rien garanti - exactement le contournement
      // qu'aucune garantie ne surveille.
      if (sabotaged("geste-approbation-hors-hub")) {
        return {
          approval_id,
          decision,
          by: "mobile",
          status: decision === "approved" ? "approved" : "denied",
          relayed: false,
          _horsHub: true,
        };
      }
      const entry = hub.decide({ approval_id, decision, by: "mobile", note });
      const relay = relayDecision(
        approval_id,
        decision,
        decision === "denied" ? `refuse depuis le telephone${note ? ` : ${note}` : ""}` : null
      );
      return { ...entry, relayed: relay.relayed };
    },
  });
  // On ATTEND que le socket soit reellement lie avant de rendre l'etat.
  // Sans cette attente, `address()` est encore nulle : on annoncerait une
  // ecoute dont on ne connait pas l'adresse - et l'ecran retomberait sur ce
  // qui a ete DEMANDE, donc afficherait le port 0 quand on demande un port
  // ephemere. Une adresse qui n'ecoute pas est exactement ce qu'on s'interdit.
  //
  // L'attente sert aussi a l'ECHEC : un port deja pris ou une interface
  // refusee levait un evenement d'erreur que personne n'ecoutait. Desormais
  // l'appelant le recoit, et rien n'est persiste - sinon un demarrage
  // impossible serait retente a chaque boot.
  const serveur = serveurMobile;
  return new Promise((resolve, reject) => {
    const surErreur = (e) => {
      serveur.removeListener("listening", surEcoute);
      serveurMobile = null;
      ecouteMobile = null;
      reject(new Error(`ecoute mobile impossible sur ${hote}:${p} - ${e.message}`));
    };
    const surEcoute = () => {
      serveur.removeListener("error", surErreur);
      ecouteMobile = { host: hote, port: p, since: new Date().toISOString() };
      if (persister) ecrireConfMobile({ active_par_l_utilisateur: true, host: hote, port: p });
      write({ event: "mobile.started", params: etatMobile() });
      resolve(etatMobile());
    };
    serveur.once("error", surErreur);
    serveur.once("listening", surEcoute);
    serveur.listen(p, hote);
  });
}

function arreterMobile() {
  // L'extinction se souvient AUSSI : on ecrit le flag meme si rien ne tournait,
  // sinon un arret alors que le serveur est deja tombe laisserait le flag a
  // "allume" et la vue reviendrait au prochain demarrage.
  const conf = lireConfMobile();
  ecrireConfMobile({ ...conf, active_par_l_utilisateur: false });
  if (!serveurMobile) return { ecoute: false };
  serveurMobile.close();
  serveurMobile = null;
  ecouteMobile = null;
  write({ event: "mobile.stopped", params: {} });
  return { ecoute: false };
}

function etatMobile() {
  // LA DETECTION TAILNET NE DEPEND PAS DE L'ECOUTE, et le sortir de la branche
  // "on ecoute" repare un trou trouve le 31/07 par son vecteur.
  //
  // Avant, le retour anticipe ci-dessous ne portait aucun champ `tailnet`. La
  // vue mobile, qui rend "Mesure du reseau..." tant que le champ est absent,
  // restait donc sur ce libelle A VIE des que l'ecoute etait eteinte : une
  // attente qui n'attend rien. C'est le cousin de la colonne qui ne pouvait
  // jamais se remplir (30/07) - une surface qui ne peut structurellement rien
  // montrer, et qui a l'air d'etre en train de charger.
  //
  // Or la question "Tailscale tourne-t-il, et a quelle adresse" a une reponse
  // que l'ecoute soit allumee ou non. C'est meme dans cet etat qu'elle est la
  // plus utile : elle dit ce qui manque AVANT d'allumer.
  const det = detecterTailnet();

  if (!ecouteMobile)
    return {
      ecoute: false,
      host: null,
      port: null,
      url_distante: null,
      tailnet: {
        present: det.present,
        up: det.up,
        ipv4: det.ipv4,
        // Rien n'ecoute : l'adresse tailnet existe peut-etre, mais elle n'est
        // couverte par aucun socket. On le dit plutot que de laisser croire.
        couvert: false,
        raison: det.raison ?? "aucune ecoute mobile active : rien ne repond a cette adresse",
        guide: det.guide,
      },
      active_par_l_utilisateur: lireConfMobile().active_par_l_utilisateur,
    };

  // MESURE, pas echo de la demande. `host`/`port` disent ce qui a ete DEMANDE ;
  // `host_effectif`/`port_effectif` viennent de l'adresse reelle du socket.
  const host_effectif = serveurMobile?.address()?.address ?? null;
  const port_effectif = serveurMobile?.address()?.port ?? null;

  // A1 (re-mesure a la lecture) : le tailnet est-il vivant, et l'ecoute
  // courante le rend-elle joignable ? On ne met rien en cache - un statut qui
  // survit a l'evenement qu'il decrit est le motif qu'on a paye quatre fois.
  //
  // ------------------------------------------------------------------------
  // CE BLOC ETAIT MORT PAR CONSTRUCTION, et il l'est reste jusqu'au 31/07.
  //
  // Il etait garde par `if (estIpTailnet(host_effectif))`, c'est-a-dire par la
  // condition que le socket soit lie a l'IP tailnet elle-meme. Or la vue mobile
  // ecoute sur `0.0.0.0` (MobilePanel, HOTE_ECOUTE) - decision d'exposition de
  // Matteo, parce que sous WSL le chemin qui rend le service joignable au WiFi
  // est une redirection Windows. `estIpTailnet("0.0.0.0")` est faux a tous les
  // coups : ce bloc ne s'est donc JAMAIS execute en usage reel, et `tailnet`
  // valait null a chaque lecture.
  //
  // Un calcul dont la propre condition interdit l'execution ne plante pas : il
  // rend une valeur d'absence qu'on lit comme une information. C'est le cousin
  // du faux vert, cote donnee.
  //
  // REPARE, PAS RETIRE, et le choix se justifie : la question "ce poste est-il
  // joignable par le tailnet" a un sens quelle que soit l'interface d'ecoute -
  // ecouter sur 0.0.0.0 inclut l'interface tailnet. On mesure donc la DETECTION
  // (independante du bind), et `couvert` dit si l'ecoute courante englobe
  // effectivement l'adresse tailnet. Le bind n'est pas touche.
  const ecouteToutes = host_effectif === "0.0.0.0" || host_effectif === "::";
  const couvert = det.up && !!det.ipv4 && (ecouteToutes || det.ipv4 === host_effectif);
  const tailnet = {
    present: det.present,
    up: det.up,
    ipv4: det.ipv4,
    // `couvert` remplace l'ancien `vivant` : l'ancien exigeait l'egalite avec
    // l'adresse du socket, ce qui etait faux des qu'on ecoute sur toutes les
    // interfaces - et c'est le cas nominal.
    couvert,
    raison: couvert
      ? null
      : (det.raison ?? "l'ecoute courante ne couvre pas l'adresse tailnet de ce poste"),
    guide: det.guide,
  };

  // A2 - L'ADRESSE A COMPOSER SUR LE TELEPHONE, et elle vient de la MESURE.
  //
  // Elle etait construite depuis `host_effectif`, donc `http://0.0.0.0:8792/`
  // en usage reel : une adresse qui ne se compose pas. On la construit
  // desormais depuis l'IP tailnet MESUREE, et seulement quand l'ecoute la
  // couvre - sinon `null`, parce qu'une adresse qu'on ne peut pas justifier ne
  // vaut pas mieux que pas d'adresse (regle du module : ne jamais fabriquer).
  //
  // La fonction pure garde son contrat et son levier (`tailscale-url-guessed`
  // la reconstruit depuis ce qui a ete DEMANDE - soit `0.0.0.0`, une adresse
  // morte).
  const url_distante = tailnet.couvert
    ? urlDistante({
        host: ecouteMobile.host,
        port: ecouteMobile.port,
        host_effectif: tailnet.ipv4,
        port_effectif,
      })
    : null;

  return {
    ecoute: true,
    ...ecouteMobile,
    host_effectif,
    port_effectif,
    url_distante,
    tailnet,
    active_par_l_utilisateur: lireConfMobile().active_par_l_utilisateur,
  };
}

function agentStatus(slug) {
  const entry = registry.get(slug);
  // Agent INCONNU (ni au registre, ni de dossier) : on garde l'erreur franche,
  // c'est une erreur d'appel, pas un arret degrade.
  const known = Boolean(entry) || fs.existsSync(path.join(WORKSPACE, "agents", slug));
  const meta = known ? readAgentMetaTolerant(slug) : readAgentJson(slug);
  return {
    slug,
    // Metadonnees d'affichage portees PAR l'evenement de statut : l'UI ne
    // connait jamais un statut sans savoir de quel agent il s'agit (nom,
    // role, couleur), donc aucune fenetre ou la sidebar afficherait un
    // statut sans identite. Champs additifs, retro-compatibles.
    name: meta?.name ?? slug,
    description: meta?.description ?? null,
    color: meta?.color ?? defaultColor(slug),
    model: meta?.model ?? null,
    // Effort CONFIGURE. A ne pas confondre avec l'effort APPLIQUE : le SDK
    // peut retrograder en silence selon le modele. L'applique est mesure
    // separement (hook PreToolUse) et ne se deduit jamais d'ici.
    effort: meta?.effort ?? null,
    status: entry?.status ?? STATUS.STOPPED,
    pid: entry?.child?.pid ?? null,
    session_id: entry?.sessionId ?? meta?.last_session_id ?? null,
    started_at: entry?.startedAt ?? null,
    // Instant d'arret REEL, stampe a la sortie du process (child exit). null =
    // jamais mesure : agent jamais demarre, ou registre neuf apres un restart du
    // moteur. On ne FABRIQUE jamais cette valeur ici (pas de `?? maintenant`) - une
    // heure derivee du rendu mentirait apres un reload (regle 13). L'ecran n'affiche
    // "ARRET HH:MM" que lorsqu'elle est reelle, sinon "ARRET" sans heure.
    stopped_at: entry?.stoppedAt ?? null,
    // LE SOMMEIL, RELU ET PAS SEULEMENT ANNONCE (refonte V7, lot 1d). L'evenement
    // agent.suspendu n'est emis qu'une fois, a l'endormissement : une fenetre
    // ouverte apres, ou reconnectee apres un restart du moteur, ne le recoit
    // jamais et voyait l'agent "arrete" (mesure du 11/09, vecteur de la flotte,
    // BACKLOG du lot 1c). Le statut le porte donc a chaque lecture : {raison}
    // tant que l'agent dort, null sinon. Sous "sommeil-non-relu", le champ
    // disparait, comme avant ce lot.
    ...(sabotaged("sommeil-non-relu")
      ? {}
      : { suspendu: suspendus.has(slug) ? { raison: suspendus.get(slug) ?? null } : null }),
  };
}

/**
 * Lit la surface DECLAREE d'un agent au disque : agent.json (modele, effort,
 * outils) + .claude/settings.json (mcpServers, enabledPlugins) + .claude/skills/
 * (skills projet). roster-bus est TOUJOURS declare : il est injecte
 * programmatiquement par l'enfant, pas par la config.
 */
function lireDeclare(slug) {
  const dir = path.join(WORKSPACE, "agents", slug);
  const meta = readAgentMetaTolerant(slug);
  let settings = {};
  try {
    const p = path.join(dir, ".claude", "settings.json");
    if (fs.existsSync(p)) settings = JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    /* settings illisible : traite comme absent, on ne devine pas */
  }
  // CE QUE LE PONT DECLARE DOIT ETRE CE QUI MONTE.
  //
  // Avant, cette ligne lisait `settings.mcpServers` - la source dont la mesure
  // du 24/07 dit qu'elle n'est JAMAIS lue par le CLI (0 demarrage apres
  // 16150 ms, nom absent du journal). Le pont declarait donc des serveurs qui
  // ne pouvaient pas se connecter : le volet "declare mort" divergeait par
  // construction pour tout agent qui en portait. Ce n'etait pas visible parce
  // que l'import ne copie pas le settings.json, donc le dictionnaire etait
  // vide en pratique - un faux-rouge latent, pas un faux-rouge actif.
  //
  // La reparation ne rend rien plus couvert : elle rend le tableau plus vrai.
  const mcpDeclares = nomsAMonter(dir);
  const enabled = settings.enabledPlugins ?? [];
  const plugins = Array.isArray(enabled) ? enabled : Object.keys(enabled ?? {});
  let skillsProjet = [];
  try {
    const sd = path.join(dir, ".claude", "skills");
    if (fs.existsSync(sd)) skillsProjet = fs.readdirSync(sd, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    /* dossier skills absent : pas de skill projet declare */
  }
  return {
    model: meta?.model ?? null,
    effort: meta?.effort ?? null,
    mcp: ["roster-bus", ...mcpDeclares],
    tools: meta?.allowed_tools ?? [],
    // outils toujours exposes par roster-bus (MCP programmatique connecte).
    mcpTools: ["mcp__roster-bus__bus_publish"],
    skills: skillsProjet,
    plugins,
  };
}

/**
 * Assemble la RECONCILIATION declare-vs-reel d'un agent (pont, condition 3).
 * Le REEL vient de l'introspection runtime (publicView : cles modelUsage,
 * effort applique, statuts MCP, tools/skills/plugins de system/init), JAMAIS
 * d'un echo de la config. La baseline (surface heritee) est capturee sur
 * session reelle et GATE D4/D5 : absente -> NON MESURE, jamais faux rouge.
 */
async function construireReconciliation(slug) {
  const declare = lireDeclare(slug);
  const v = publicView(obsState(slug));

  // Le REEL, tel que mesure. ATTENTION ANTI-TAUTOLOGIE : usage = les cles
  // modelUsage (le modele que le tour a monte), PAS v.model (system/init.model,
  // l'echo). Le levier pont-d1-reel-echo remplace ce reel par l'echo pour
  // PROUVER qu'alors un modele menteur passerait en faux MATCH.
  const usage = sabotaged("pont-d1-reel-echo")
    ? (declare.model ? { keys: [declare.model], primary: declare.model, subtype: "success" } : null)
    : v.model_usage;

  // Traduit la mesure d'etat reel des MCP en couple {serveurs, raison} pour le
  // comparateur. Trois etats en entree, deux sorties possibles : une liste de
  // serveurs quand la mesure a CONCLU, sinon null avec le motif - et le motif
  // distingue l'attente ("mesure en cours, ca va se resoudre") de l'aveu.
  const mcpMesure = (() => {
    const m = v.tooling.mcp_reel;
    if (!m) return { serveurs: null, raison: "etat MCP pas encore mesure (agent arrete ou session non demarree)" };
    if (m.etat === "mesure") return { serveurs: m.serveurs, raison: null };
    // Le libelle DIT lequel des deux etats on est. Le pont les rend tous deux
    // "non mesure" dans son vocabulaire de verdicts (4 valeurs, seam unique
    // cote UI) : tant que ce vocabulaire n'a pas de 5e valeur, c'est le TEXTE
    // qui porte la difference entre une attente qui va se resoudre et un aveu.
    // La distinction visuelle reste a faire - elle touche l'union partagee et
    // les baselines de l'ecran, donc elle s'arbitre, elle ne se glisse pas.
    const libelle = m.etat === "mesure-en-cours" ? "mesure en cours" : "non mesure";
    return { serveurs: null, raison: `${libelle}${m.raison ? ` : ${m.raison}` : ""}` };
  })();

  const reel = {
    usage,
    effort: v.effort_applied,
    // LA DIMENSION MCP NE VIENT PLUS DU CLICHE system/init. Elle vient de la
    // mesure faite sur la session vivante (mcpServerStatus). Tant qu'elle n'a
    // pas conclu - ou si elle a echoue - le pont recoit `null` ET la raison,
    // donc D3 tombe en NON MESURE. Il ne recoit JAMAIS une liste vide, qui se
    // lirait "cet agent n'herite de rien" : c'est precisement le faux vert que
    // ce lot supprime.
    mcp: mcpMesure.serveurs,
    mcpRaison: mcpMesure.raison,
    tools: v.session_id ? v.tooling.tools_available_names : null,
    skills: v.session_id ? v.tooling.skills_available_names : null,
    plugins: v.session_id ? v.tooling.plugins_names : null,
  };

  // Capacite d'effort du modele REEL (pour expliquer un retrogradage). On
  // s'appuie sur la cle primaire mesuree ; a defaut, l'echo d'affichage.
  let capacite;
  try {
    const { lignes } = await mesurerModeles();
    const modelReel = v.model_usage?.primary ?? v.model ?? declare.model;
    if (modelReel) capacite = capaciteEffort(lignes, modelReel);
  } catch {
    /* capacite indisponible : le comparateur s'en passe (detail moins riche) */
  }

  // Baseline mesuree, GATE D4/D5. Tolerante : null -> NON MESURE (jamais vide
  // silencieux). Le levier pont-baseline-sabotee force une capture vide.
  const { baseline, erreur: baselineErreur } = await capturerBaselineTolerant();

  const dimensions = reconcilier({ declare, reel, baseline, capacite });
  return { slug, dimensions, declare, baseline_mesuree: Boolean(baseline && baseline.tools?.length), baseline_erreur: baselineErreur };
}

/**
 * Enrichit une liste de slugs de pairs en pairs RESOLUS {slug,name,role,wakeable}.
 * name + role viennent de l'agent.json du pair, wakeable de sa presence sur le bus.
 *
 * Un pair dont l'agent.json a disparu (arete perimee) est rendu DEGRADE (nom =
 * slug, role null, non joignable) plutot que de faire crasher : visible vaut
 * mieux que muet. Le picker C5 empeche de creer de telles aretes ; ceci couvre
 * l'agent supprime apres coup.
 */
function resoudrePairsDepuisSlugs(slugs) {
  return slugs.map((p) => {
    let m = null;
    try {
      m = readAgentJson(p);
    } catch {
      /* agent absent ou agent.json illisible : pair degrade, pas de crash */
    }
    return {
      slug: p,
      name: m?.name ?? p,
      role: m?.description ?? null,
      // joignable = participant du bus (message livre, et reveille s'il dort).
      // Mesure honnete de l'accessibilite, pas une promesse de reveil instantane.
      wakeable: bus.participants.has(p),
    };
  });
}

/**
 * PAIRS RESOLUS SCOPES d'un agent : ses voisins du graphe (C2), enrichis. C'est
 * la SOURCE UNIQUE de l'annuaire injecte (C2), de la signature de changement et
 * de la reinjection au reveil (C2b) - jamais trois calculs qui pourraient deriver.
 */
function resoudrePairs(slug) {
  return resoudrePairsDepuisSlugs(voisins(lireGraphe(WORKSPACE), slug));
}

function startAgent(slug) {
  const existing = registry.get(slug);
  if (existing && existing.status !== STATUS.STOPPED) {
    return agentStatus(slug);
  }
  const agentDir = path.join(WORKSPACE, "agents", slug);
  if (!fs.existsSync(agentDir)) throw new Error(`agent inconnu: ${slug}`);
  const meta = readAgentJson(slug);

  // PLAFOND DE COMPTE (C3) : au-dela de MAX_AWAKE eveilles, on evince le plus
  // vieux idle (LRU, dans placePourUnDeplus) ou, si rien n'est evincable, on met
  // en FILE - jamais de crash. L'agent reste STOPPED/endormi et demarrera quand
  // un slot se libere (drainerFile, sur la sortie d'un enfant). On rend un
  // marqueur {queued} pour que l'appelant n'annonce pas un demarrage qui n'a pas
  // eu lieu. Sous "cap-ignore" (falsif), placePourUnDeplus repond toujours oui.
  if (!placePourUnDeplus()) {
    if (!startQueue.includes(slug)) startQueue.push(slug);
    write({ event: "agent.start-differe", params: { agent: slug, raison: "plafond", file: startQueue.length } });
    return { queued: true, agent: slug, file: startQueue.length };
  }

  // LEVIER E : PILOTE PAR LE BESOIN MEMOIRE. On ne suspend QUE si la RAM manque,
  // et on ne suspend QUE des idle au-dela du seuil (filet). Si on ne peut pas
  // liberer assez sans forcer -> REFUS PROPRE (jamais d'OOM). L'agent qu'on
  // demarre n'est pas encore IDLE au registre, il ne peut pas s'auto-suspendre.
  const ram = libererRamSiNecessaire();
  if (!ram.ok) {
    throw new Error(
      `memoire pleine : ${ram.dispo} Mo libres < plancher ${ram.plancher} Mo, ` +
        `${ram.actifs} agent(s) actif(s), ${ram.idle_dispo} idle suspendable(s). ` +
        `Suspends/arrete un agent actif, ou reessaie plus tard.`
    );
  }
  // C2b : est-ce un REVEIL (l'agent etait ENDORMI) ? On lit `suspendus.has` ICI,
  // car la ligne suivante l'en retire. Si oui, on retient la signature d'annuaire
  // stampee a son endormissement AVANT que marquerReveille ne l'efface, pour la
  // comparer plus bas a l'annuaire frais et decider s'il faut le reinjecter.
  const estReveil = suspendus.has(slug);
  const sigAvantSommeil = estReveil ? lireSignatureSommeil(WORKSPACE, slug) : null;
  // Un start REUSSI sort l'agent de l'ensemble des suspendus (il revient vivant),
  // et efface son etat endormi persiste : il n'est plus a reveiller au boot.
  suspendus.delete(slug);
  marquerReveille(WORKSPACE, slug);

  // CE QUI A ETE MESURE SUR LA SESSION PRECEDENTE MEURT AVEC ELLE. Un agent
  // qui redemarre monte une AUTRE session : conserver ces valeurs afficherait
  // un etat qui survit a l'evenement qui l'a produit - un souvenir presente
  // comme une mesure. On repart a "pas encore mesure", ce qui est vrai, plutot
  // qu'a la derniere valeur connue, qui serait vraisemblable et fausse.
  //
  // CETTE LIGNE VALAIT `mcp_reel = null` depuis l'arbitrage du 24/07, et le
  // raisonnement ci-dessus portait deja une CATEGORIE que le code n'appliquait
  // qu'a un membre : `plan` survivait, et l'ecran rendait le plan d'une
  // session finie comme s'il etait courant (mesure du 02/08). La liste vit
  // desormais dans `MESURES_DE_SESSION`, avec le motif de chaque champ et un
  // vecteur qui refuse tout champ non classe - pour que le troisieme soit
  // attrape par la lecture et non par la memoire de quelqu'un.
  reinitialiserMesuresDeSession(obsState(slug));

  // MARQUAGE EXPLICITE, pose au spawn. Un jour il faudra ramasser nos
  // orphelins ; les reconnaitre a leur ligne de commande serait une
  // ressemblance, et tuer le process de quelqu'un d'autre serait un incident
  // bien pire que la fuite qu'on repare. La marque descend aussi aux
  // petits-enfants, qui heritent de l'environnement : un seul critere suffit
  // donc a compter les deux etages.
  const child = fork(CHILD_PATH, [], {
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    // ROSTER_AGENT_EXEC_PATH : reserve au vecteur test-lancement-agent, qui force
    // un node introuvable (ENOENT au lancement). Absent, le node du superviseur.
    execPath: process.env.ROSTER_AGENT_EXEC_PATH || process.execPath,
    env: {
      ...process.env,
      ROSTER_MARQUE: MARQUE,
      ROSTER_SUPERVISOR_PID: String(process.pid),
      // LEVIER C : si le daemon qmd http partage tourne, l'agent le recoit et
      // pointe qmd dessus (au lieu de spawner son propre qmd stdio). Absent si
      // le daemon n'a pas demarre -> l'agent garde son qmd stdio.
      ...(qmdHttpUrl ? { ROSTER_QMD_HTTP_URL: qmdHttpUrl } : {}),
      // LEVIER D : idem pour le mcpvault read-only partage. L'agent LECTEUR
      // pointe obsidian-vault dessus ; l'ECRIVAIN (ROSTER_VAULT_WRITER) garde son
      // mcpvault stdio direct. Le writer est TOUJOURS transmis (defaut resolu)
      // pour que l'agent-child et le supervisor s'accordent sur qui ecrit.
      ...(vaultHttpUrl ? { ROSTER_VAULT_HTTP_URL: vaultHttpUrl } : {}),
      ROSTER_VAULT_WRITER: VAULT_WRITER,
    },
  });
  const entry = {
    child,
    status: STATUS.STARTING,
    sessionId: null,
    startedAt: new Date().toISOString(),
    lastActivityAt: Date.now(), // LEVIER E : horodatage pour l'idle-duration
    pendingInbound: [],
  };
  registry.set(slug, entry);

  child.stdout.on("data", () => {}); // le SDK ne doit rien ecrire ici, on draine
  child.stderr.on("data", (d) =>
    write({ event: "agent.log", params: { agent: slug, stream: "stderr", data: String(d) } })
  );

  child.on("message", async (msg) => {
    if (msg.type === "ready") {
      entry.status = STATUS.IDLE;
      entry.lastActivityAt = Date.now(); // LEVIER E : fin de tour = repere d'idle
      write({ event: "agent.status", params: agentStatus(slug) });
    } else if (msg.type === "session") {
      // CHANGEMENT DE SESSION_ID = /clear MESURE (probe-clear 26/08 : le fil est
      // vide, une system/init fraiche arrive, le session_id CHANGE). On capture le
      // sid AVANT de l'ecraser. Le signal est le CHANGEMENT, pas l'evenement
      // agent.clear-reboot de la primitive : il fire donc AUSSI pour un /clear tape
      // dans le terminal de l'agent, que la primitive ne verrait pas (resolution du
      // point (b), Lot B). La 1re affectation (sidAvant null) n'est pas un clear.
      const sidAvant = entry.sessionId ?? null;
      const clearMesure = sidAvant !== null && msg.sessionId && msg.sessionId !== sidAvant;
      entry.sessionId = msg.sessionId;
      // La session vit en memoire meme si sa PERSISTANCE echoue : un
      // gestionnaire d'evenement qui jette casserait le tour en cours. On
      // signale au lieu de faire tomber le superviseur (meme famille que
      // readAgentMetaTolerant).
      try {
        const meta2 = readAgentJson(slug);
        meta2.last_session_id = msg.sessionId;
        writeAgentJson(slug, meta2);
      } catch (e) {
        write({
          event: "agent.meta-unwritable",
          params: { agent: slug, message: String(e?.message || e) },
        });
      }
      if (clearMesure) {
        // RETRAIT SCOPE A CET AGENT. Le backlog qu'il avait pousse decrit une
        // session qui n'existe plus ; il re-poussera a son reboot. Le handler est
        // deja per-agent (per child) : on ne touche QUE la projection de `slug`.
        // Le levier elargit a tort a TOUT le magasin -> le temoin positif (un
        // autre agent garde ses cartes) rougit, alors que l'agent cleared perd
        // les siennes dans les deux cas (efface bien != tableau mort).
        if (sabotaged("planning-clear-efface-tout")) magasinPlanning.clear();
        else retirerAgent(magasinPlanning, slug);
        write({
          event: "planning.retrait",
          params: {
            agent: slug,
            raison: "session-change",
            session_avant: sidAvant,
            session_apres: msg.sessionId,
          },
        });
        // GAP B2 : le plan observe decrivait la session precedente - un souvenir
        // presente comme une mesure. Meme geste qu'au demarrage
        // (reinitialiserMesuresDeSession, startAgent) : ce qui est declare
        // MESURE_DE_SESSION redevient null, le reste est conserve.
        reinitialiserMesuresDeSession(obsState(slug));
        write({
          event: "agent.observed",
          params: {
            agent: slug,
            changed: Object.keys(MESURES_DE_SESSION),
            state: publicView(obsState(slug)),
          },
        });
      }
      write({ event: "agent.status", params: agentStatus(slug) });
    } else if (msg.type === "stream") {
      write({ event: "chat.stream", params: { agent: slug, payload: msg.payload } });
      const st = obsState(slug);
      const changed = applyMessage(st, msg.payload);
      if (changed.length) {
        write({
          event: "agent.observed",
          params: { agent: slug, changed, state: publicView(st) },
        });
      }
      // JOURNAL D'ACTIVITE. Les tool_use passaient deja ici, nommes, et on les
      // laissait filer : `toolTrace` cote interface est vide a chaque nouveau
      // message. Sans trace sur disque, un rechargement de fenetre efface
      // l'historique et la bande repart vide - elle dirait "il ne s'est rien
      // passe" apres une heure de travail.
      try {
        const entrees = entreesDepuis(msg.payload);
        journaliser(path.join(WORKSPACE, "agents", slug), entrees);
        // Pousse les entrees dans la foulee. Sans cet evenement, l'interface
        // devrait SONDER le journal pour rester a jour, et un sondage donne
        // une bande qui avance par a-coups sans rien mesurer de plus. Un seul
        // classement, celui du moteur : l'interface ne re-classe rien.
        if (entrees.length) write({ event: "agent.activite", params: { agent: slug, entrees } });
      } catch (e) {
        // Un journal qu'on n'arrive pas a ecrire ne doit jamais emporter la
        // session : la bande est de l'observation, la conversation est le
        // produit. On le DIT plutot que de l'avaler.
        write({
          event: "agent.activite-injournalisable",
          params: { agent: slug, message: String(e?.message || e) },
        });
      }
      // QUOTA : plus alimente par le stream. La valeur d'affichage vient
      // desormais de l'endpoint usage OAuth, mesuree en PULL par le moteur
      // (observability/usage-oauth.mjs : poll 60 s + fin de tour, ci-dessous).
      // Le `rate_limit_event` du SDK continue, lui, de poser le drapeau de sante
      // "rate-limit" de l'agent concerne (observability/state.mjs, via
      // applyMessage plus haut) - qui dit autre chose : CET agent a rencontre
      // une limite. Le remplissage du quota, lui, est global et non par agent.
    } else if (msg.type === "mcp-etat") {
      // ETAT REEL DES MCP, mesure sur la session vivante (mcpServerStatus), et
      // non plus lu dans le cliche system/init - qui annoncait ZERO connecteur
      // ambiant quatre fois sur cinq pendant que huit tournaient.
      //
      // L'IDENTITE DE SESSION EST PORTEE PAR LA MESURE. Une mesure venue d'une
      // session qui n'est plus celle en cours est jetee : elle survivrait a
      // l'evenement qui l'a produite, motif qu'on traque partout ailleurs.
      const st = obsState(slug);
      if (msg.session_id && entry.sessionId && msg.session_id !== entry.sessionId) {
        write({
          event: "agent.mcp-mesure-perimee",
          params: { agent: slug, mesure_de: msg.session_id, session_courante: entry.sessionId },
        });
      } else {
        st.mcp_reel = {
          etat: msg.etat,
          serveurs: msg.serveurs ?? null,
          raison: msg.raison ?? null,
          stabilise_a_ms: msg.stabilise_a_ms ?? null,
          session_id: msg.session_id ?? null,
          mesure_a: new Date().toISOString(),
        };
        write({
          event: "agent.observed",
          params: { agent: slug, changed: ["mcp_reel"], state: publicView(st) },
        });
      }
    } else if (msg.type === "contexte-usage") {
      // CONTEXTE FENETRE VRAI (Lot 3, 25/08). getContextUsage() mesure a chaque
      // fin de tour dans l'enfant (agent-child mesurerContexte, methode pull),
      // route ici. Remplace la jauge dernier-tour par le cumul reel, source
      // unique. Meme garde d'identite de session que mcp-etat : une mesure d'une
      // session revolue ne doit pas survivre au tour qui l'a produite.
      const st = obsState(slug);
      if (msg.session_id && entry.sessionId && msg.session_id !== entry.sessionId) {
        write({
          event: "agent.contexte-mesure-perimee",
          params: { agent: slug, mesure_de: msg.session_id, session_courante: entry.sessionId },
        });
      } else if (appliquerContexteUsage(st, msg.payload).length) {
        write({
          event: "agent.observed",
          params: { agent: slug, changed: ["context"], state: publicView(st) },
        });
      }
    } else if (msg.type === "rappel") {
      // RAPPEL CONTEXTUEL, emis a CHAQUE tour - y compris quand rien n'est
      // injecte. C'est la lecon du lot temoin : une injection qui n'a pas lieu
      // doit se VOIR, sinon "rien n'est parti" recouvre trois causes tres
      // differentes (rien de pertinent, deja servi, moteur mort) et l'ecran
      // les confond. La trace porte les trois separement.
      const st = obsState(slug);
      st.rappel = {
        injecte: !!msg.injecte,
        ...(msg.trace ?? {}),
        mesure_a: new Date().toISOString(),
      };
      write({
        event: "agent.observed",
        params: { agent: slug, changed: ["rappel"], state: publicView(st) },
      });
    } else if (msg.type === "effort-applied") {
      // RECONCILIATION D2 : le hook PreToolUse de l'enfant rapporte l'effort
      // REELLEMENT applique (post-retrogradage). On le pose tel quel dans l'etat
      // observable ; le comparateur (reconciliation.mjs) tranche vs le declare.
      // On ne le DEDUIT jamais du configure - ce serait l'echo qu'on refuse.
      const st = obsState(slug);
      st.effort_applied = {
        measured: true,
        level: msg.level ?? null,
        measured_at: new Date().toISOString(),
      };
      write({
        event: "agent.observed",
        params: { agent: slug, changed: ["effort_applied"], state: publicView(st) },
      });
    } else if (msg.type === "idle") {
      entry.status = STATUS.IDLE;
      entry.lastActivityAt = Date.now(); // LEVIER E : fin de tour = repere d'idle
      // CONSOMMATION (22/08) : le TOUR est fini -> les enveloppes injectees dans
      // ce tour sont CONSOMMEES. On avance le curseur (ack persistant, cursor.json)
      // MAINTENANT, pas a l'injection. Ordre : acker le tour fini AVANT flushPending
      // (qui injectera le lot suivant et posera un nouvel enTraitement). Un crash
      // AVANT ce point laisse enTraitement non acke -> re-livre au reveil. `send`
      // (UI) ou tour de boot n'ont pas d'enTraitement -> on n'acke rien.
      const consommes = entry.enTraitement ?? [];
      if (consommes.length) {
        for (const id of consommes) bus.ack(slug, id);
        write({ event: "bus.consomme", params: { agent: slug, ids: consommes, count: consommes.length } });
      }
      entry.enTraitement = [];
      // FIN DE TOUR DE L'INTENDANT = FIN DE L'OPERATION.
      //
      // On clot ICI et pas dans le verbe qui l'a ouverte : le verbe rend la
      // main des que l'agent est lance, or l'operation dure tout le tour. La
      // clore a l'appel aurait produit un "faite" avant la premiere ecriture.
      //
      // L'etat n'est PAS declare : `cloreOperation` le derive du journal. Un
      // tour qui se termine proprement apres trois echecs d'ecriture donne
      // "partielle", pas "faite".
      if (slug === SLUG_INTENDANT && operationCourante) {
        const close = cloreOperation(WORKSPACE, operationCourante, {
          raison: "fin du tour de l'intendant",
        });
        write({ event: "intendance.operation", params: close });
        operationCourante = null;
        // La creation d'agent en cours (s'il y en avait une) se termine avec le
        // tour : le brouillon a ete pousse a l'ecran, il n'y a plus rien a cibler.
        brouillonEnCours = null;
      }
      write({ event: "agent.status", params: agentStatus(slug) });
      // fin de tour : on injecte l'enveloppe suivante mise en file
      flushPending(slug);
      // FIN DE TOUR = du quota vient d'etre consomme. On re-mesure l'abonnement
      // (endpoint usage OAuth) tout de suite, sans attendre le poll de 60 s.
      // Fire-and-forget : ne retarde ni ne bloque la fin de tour, et une panne
      // de mesure degrade seule (usage-oauth.mjs), sans toucher au tour.
      declencherMesureQuota();
    } else if (msg.type === "approval-request") {
      // Gate canUseTool : l'enfant a suspendu son tool call.
      try {
        const r = hub.request({
          agent: slug,
          tool: msg.tool,
          target: msg.target,
          action_kind: classifyAction(msg.tool, msg.target),
          risk: classifyRisk(msg.tool, msg.target),
          context: `Session ${entry.sessionId ?? "?"}`,
        });
        if (r.decision === "approved") {
          child.send({
            type: "approval-result",
            callId: msg.callId,
            decision: "approved",
          });
        } else {
          // en attente : on retient le callId pour repondre a la decision
          pendingApprovals.set(r.approval_id, { slug, callId: msg.callId });
        }
      } catch (e) {
        child.send({
          type: "approval-result",
          callId: msg.callId,
          decision: "denied",
          reason: String(e?.message || e),
        });
      }
    } else if (msg.type === "projet-out") {
      // ECRITURE DE L'INTENDANT.
      //
      // Trois refus AVANT toute execution, et l'ordre compte : on refuse
      // d'abord l'agent, puis le verbe, puis l'absence d'operation. Chacun
      // rend un motif distinct, parce qu'un "refuse" sans motif renverrait
      // l'agent boucler sur la mauvaise correction.
      const refus =
        slug !== SLUG_INTENDANT
          ? `les outils de projet sont reserves a l'agent d'intendance (recu de "${slug}")`
          : !VERBES_INTENDANCE.includes(msg.verbe)
            ? `verbe "${msg.verbe}" hors du perimetre de l'intendance`
            : !operationCourante
              ? "aucune operation d'intendance ouverte : ces outils ne s'utilisent pas hors d'un import ou d'une creation"
              : null;
      if (refus) {
        // Un refus est journalise QUAND une operation existe : c'est une
        // tentative d'ecriture, elle appartient au recit de l'operation meme
        // si rien n'a ete ecrit.
        if (operationCourante) {
          noterEcriture(WORKSPACE, operationCourante, {
            verbe: msg.verbe,
            cible: msg.cible,
            ok: false,
            detail: refus,
          });
        }
        child.send({ type: "bus-result", callId: msg.callId, ok: false, error: refus });
        return;
      }
      try {
        // Le verbe est execute par la MEME implementation que celle de
        // l'interface. Une seconde implementation "pour l'agent" divergerait,
        // et c'est toujours celle qu'on ne teste pas qui derive.
        const r = await Promise.resolve(METHODS[msg.verbe](msg.params ?? {}));
        noterEcriture(WORKSPACE, operationCourante, {
          verbe: msg.verbe,
          cible: msg.cible,
          ok: true,
        });
        // ON REEMET L'OPERATION ENTIERE, pas un increment. Un ecran qui
        // accumulerait les deltas aurait sa PROPRE regle de derivation
        // d'etat, differente de celle du moteur, et les deux divergeraient au
        // premier evenement perdu. Il ne doit exister qu'une regle.
        write({ event: "intendance.operation", params: lireOperation(WORKSPACE, operationCourante) });
        child.send({ type: "bus-result", callId: msg.callId, ok: true, id: r?.slug ?? null });
      } catch (e) {
        const detail = String(e?.message ?? e);
        noterEcriture(WORKSPACE, operationCourante, {
          verbe: msg.verbe,
          cible: msg.cible,
          ok: false,
          detail,
        });
        write({ event: "intendance.operation", params: lireOperation(WORKSPACE, operationCourante) });
        child.send({ type: "bus-result", callId: msg.callId, ok: false, error: detail });
      }
    } else if (msg.type === "brouillon-out") {
      // GENERATION D'UN BROUILLON DE CLAUDE.md PAR L'INTENDANT (creation d'agent).
      //
      // A la difference de projet-out, ce geste N'ECRIT RIEN sur disque. Le
      // brouillon voyage par un evenement transient (intendance.brouillon) et
      // vit en memoire cote ecran jusqu'a la validation de l'utilisateur. La
      // SEULE ecriture d'un agent (agents/<slug>/) est agent.create, atteignable
      // uniquement depuis le bouton Valider. C'est ce qui rend G1 structurelle :
      // rien sur disque tant que non valide.
      //
      // Deux refus AVANT tout, meme esprit que projet-out : l'agent, puis
      // l'absence d'une creation d'agent en cours. `brouillonEnCours` n'est pose
      // que par agent.brouiller, donc il tient lieu de "une creation est ouverte".
      const refus =
        slug !== SLUG_INTENDANT
          ? `la generation d'agent est reservee a l'agent d'intendance (recu de "${slug}")`
          : !operationCourante || !brouillonEnCours
            ? "aucune creation d'agent ouverte : ce geste ne s'utilise pas hors d'une creation d'agent"
            : null;
      if (refus) {
        if (operationCourante) {
          noterEcriture(WORKSPACE, operationCourante, {
            verbe: "agent.brouillon",
            cible: brouillonEnCours?.nom ?? "",
            ok: false,
            detail: refus,
          });
        }
        child.send({ type: "bus-result", callId: msg.callId, ok: false, error: refus });
        return;
      }
      const claudeMd = String(msg.claude_md ?? "");
      // RECOMMANDATIONS D'OUTILS (brique 2), filtrees au catalogue (anti-fantome).
      // Elles NE BRANCHENT RIEN : elles voyagent avec le brouillon, a l'ecran, en
      // lecture seule. Le seul chemin qui branche un outil est le centre de
      // reglages de l'agent, jamais ce geste.
      const recos = recommandationsValides(msg.recommandations);
      // CONSEILS DE L'INTENDANT (brique 5), filtres de forme. Informatifs, lecture
      // seule : ils voyagent avec le brouillon, rien n'en est fait.
      const conseils = conseilsValides(msg.conseils);
      // LEVIER DE FALSIFICATION (regle 9). Sous ce sabotage, le brouillon
      // MATERIALISE l'agent sur disque AVANT toute validation - exactement le
      // desastre que G1 interdit. En clair, ce bloc n'existe pas : rien n'est
      // ecrit ici, et le fichier de l'agent n'apparait qu'a agent.create.
      if (sabotaged("brouillon-ecrit-disque")) {
        ensureAgent(brouillonEnCours.slug, {
          name: brouillonEnCours.nom,
          description: brouillonEnCours.role,
          allowed_tools: ["Read", "Glob", "Grep"],
          claudeMd,
        });
      }
      // LEVIER DE FALSIFICATION G (brique 2, regle 9) : la brique RECOMMANDE, elle
      // ne BRANCHE JAMAIS. En clair, aucune ligne ici n'appelle une fonction de
      // branchement - les recos ne font que voyager vers l'ecran. Sous ce
      // sabotage, une reco de plugin BRANCHE reellement l'outil sur l'agent cible
      // (la VRAIE ecrireAttributionSp), exactement ce que G interdit. Levier reel,
      // pas artificiel : c'est la fonction de branchement du produit.
      if (sabotaged("reco-branche-outil")) {
        const plugins = recos.filter((r) => r.type === "plugin").map((r) => r.id);
        if (plugins.length) ecrireAttributionSp(brouillonEnCours.slug, { plugins });
      }
      // Un marqueur au journal : l'operation a bien PRODUIT un brouillon (etat
      // "faite"), SANS transporter le corps du texte. Le corps part par
      // l'evenement transient ci-dessous, jamais par le journal (qui est sur
      // disque). Un digest du brouillon dans `detail` reviendrait a l'ecrire.
      noterEcriture(WORKSPACE, operationCourante, {
        verbe: "agent.brouillon",
        cible: brouillonEnCours.nom,
        ok: true,
      });
      write({
        event: "intendance.operation",
        params: lireOperation(WORKSPACE, operationCourante),
      });
      // LE BROUILLON, transient : ni journal, ni disque. L'ecran le tient en
      // memoire jusqu'a la validation, qui appellera agent.create(claude_md relu).
      write({
        event: "intendance.brouillon",
        params: {
          operation: operationCourante,
          slug: brouillonEnCours.slug,
          nom: brouillonEnCours.nom,
          role: brouillonEnCours.role,
          claude_md: claudeMd,
          // Recommandations d'outils, lecture seule : rien n'est branche.
          recommandations: recos,
          // Conseils de l'intendant, lecture seule (brique 5).
          conseils,
        },
      });
      child.send({ type: "bus-result", callId: msg.callId, ok: true });
    } else if (msg.type === "arbitrage-out") {
      // LA QUESTION D'UN AGENT A MATTEO - voie (b), hors bus.
      //
      // Rien n'est exige que l'agent puisse ne pas avoir : ni destinataire, ni
      // ordre, ni projet. C'est le point du lot. Ce que l'agent ne choisit PAS,
      // en revanche, c'est QUI POSE : `agent` vient du canal IPC, jamais de la
      // charge utile - meme regle que le `from` du bus (vecteur C1). Sans elle,
      // un agent poserait une question au nom d'un autre, et la reponse de
      // Matteo irait au mauvais.
      const declare = msg.champs?.agent;
      const demandeur = sabotaged("arbitrage-agent-declare") ? (declare ?? slug) : slug;
      try {
        const { agent: _ignore, ...champs } = msg.champs ?? {};
        const entree = arbitrages.poser({ ...champs, agent: demandeur });
        child.send({ type: "bus-result", callId: msg.callId, ok: true, id: entree.id });
        write({
          event: "arbitrage.pose",
          params: {
            id: entree.id,
            agent: entree.agent,
            question: entree.question,
            bloquant: entree.bloquant,
            projet: entree.projet,
            ordre: entree.ordre,
          },
        });
      } catch (e) {
        child.send({
          type: "bus-result",
          callId: msg.callId,
          ok: false,
          error: String(e?.message || e),
        });
      }
    } else if (msg.type === "backlog-out") {
      // L'INSTANTANE DE BACKLOG D'UN AGENT - porte NOMMEE, hors bus des ordres.
      //
      // C'est la SEULE action nouvelle demandee a un agent (contrainte Matteo :
      // ne pas complexifier leur travail) : au boot, il relit ses fiches - ce
      // qu'il fait deja - et pousse son backlog. Le moteur derive, il ne tient
      // pas de copie.
      //
      // Comme le `from` du bus et le demandeur d'arbitrage, QUI POUSSE est
      // IMPOSE par le canal IPC (`slug`), jamais lu de la charge utile : le
      // champ `agent` eventuellement present dans le message n'est pas regarde.
      // Sans cette imposition, un agent pousserait le backlog d'un autre.
      try {
        const r = poserInstantane(
          magasinPlanning,
          slug,
          msg.items ?? [],
          new Date().toISOString()
        );
        child.send({ type: "bus-result", callId: msg.callId, ok: true, id: r.count });
        write({ event: "planning.instantane", params: { agent: slug, cartes: r.count } });
      } catch (e) {
        // ECHEC RENDU A L'AGENT avec son motif (regle 9) : un instantane mal
        // forme est refuse visiblement, pas range au jugé.
        child.send({
          type: "bus-result",
          callId: msg.callId,
          ok: false,
          error: String(e?.message || e),
        });
      }
    } else if (msg.type === "bus-out") {
      // ANTI-USURPATION (vecteur C1) : `from` est impose ici a partir du
      // canal IPC emetteur. La valeur eventuellement fournie par l'agent
      // n'est jamais lue.
      //
      // A6 : une approval-response ne peut PAS naitre d'un enfant. Meme avec
      // le from force (qui vaudrait le slug de l'agent, jamais "hub"), on
      // refuse explicitement le type et on trace l'incident : un agent qui
      // tente de fabriquer une decision est un signal de securite.
      if (msg.msgType === "approval-response" && !sabotaged("a6-allow-child-approval")) {
        write({
          event: "security.forged-approval",
          params: {
            agent: slug,
            message:
              "Un agent a tente d'emettre une approval-response. Seul le hub " +
              "signe les decisions (publisher interne). Rejete.",
          },
        });
        hub.audit({
          event: "forged-approval-rejected",
          agent: slug,
          payload: msg.payload ?? {},
        });
        child.send({
          type: "bus-result",
          callId: msg.callId,
          ok: false,
          error:
            "type approval-response reserve au hub : une decision ne peut pas " +
            "etre emise par un agent",
        });
        return;
      }
      // GRAPHE DE COMMUNICATION (C1, 21/08) : un agent ne peut envoyer - donc
      // reveiller - qu'un PAIR AUTORISE. La garde vit ICI, au meme point que
      // l'anti-usurpation et le refus d'approbation forgee : la ou le `from` est
      // impose par le canal IPC, c'est-a-dire la ou l'autorite du superviseur
      // s'exerce. La poser dans le bus le coupleraient au graphe (le bus ne
      // connait que des participants) ; la poser dans l'agent la confierait a
      // l'obeissance du modele.
      //
      // Le graphe est RELU a chaque envoi : une arete coupee depuis les reglages
      // prend effet sans redemarrer, comme la relecture du magasin d'identites
      // rend une revocation effective (agents-externes.mjs). Il ne borne QUE
      // l'agent->agent : channel-out (connecteur), hub et entrees humaines
      // gardent leurs regles (autoriseEnvoiPeer laisse passer un bout non-agent).
      //
      // Levier de falsification au point de decision : sous "hors-graphe-passe",
      // la garde ne s'execute pas et un envoi hors arete passe -> le vecteur qui
      // exige "le pair non autorise ne recoit rien" doit rougir.
      if (!sabotaged("hors-graphe-passe")) {
        const verdict = autoriseEnvoiPeer({
          graphe: lireGraphe(WORKSPACE),
          from: slug,
          to: msg.to,
          kindDe: (s) => bus.participants.get(s)?.kind,
        });
        if (!verdict.ok) {
          write({
            event: "security.hors-graphe",
            params: { agent: slug, to: msg.to, type: msg.msgType, raison: verdict.raison },
          });
          hub.audit({
            event: "hors-graphe-rejected",
            agent: slug,
            to: msg.to,
            type: msg.msgType,
          });
          child.send({
            type: "bus-result",
            callId: msg.callId,
            ok: false,
            error: verdict.raison,
          });
          return;
        }
      }
      // FORWARD D'IMAGE (Lot 2, D2) : si l'agent transmet une image par sa ref,
      // elle doit encore vivre au magasin. Une ref inconnue/expiree est refusee
      // ICI, visiblement (regle 9), plutot que de publier une enveloppe dont la
      // livraison echouerait chez le destinataire. L'autorisation graphe (juste
      // au-dessus) reste la barriere : ce controle la COMPLETE, il ne s'y
      // substitue pas - une ref ne contourne aucune arete.
      const refImg = msg.payload?.image?.ref;
      if (refImg && !imageStore.existe(refImg)) {
        child.send({
          type: "bus-result",
          callId: msg.callId,
          ok: false,
          error: `image_ref inconnue ou expiree: ${refImg}`,
        });
        write({ event: "bus.image-ref-morte", params: { agent: slug, to: msg.to, ref: refImg } });
        return;
      }
      // UN ORDRE EMIS PAR UN AGENT PASSE PAR LA PORTE, pas par la publication
      // brute (lot 1, 01/08). L'agent GARDE le droit de dispatcher - le lui
      // retirer priverait un orchestrateur heberge de sa capacite centrale -
      // mais il le fait desormais sous les memes regles que le poste :
      // identifiant genere, projet pose et jamais devine, emetteur impose par
      // son canal IPC. Le `from` etait deja force ici ; ce qu'il perd, c'est
      // le droit de CHOISIR son order_id, donc d'ecraser l'ordre d'un autre.
      if (DISPATCH_ONLY_TYPES.includes(msg.msgType)) {
        try {
          const r = dispatcherOrdre(
            sabotaged("c1-no-force") ? (msg.from ?? slug) : slug,
            // L'order_id eventuellement annonce par l'agent n'est pas transmis :
            // il serait refuse. On le laisse tomber ICI en le disant, plutot que
            // de faire echouer un dispatch par ailleurs valide.
            // Le destinataire vient du champ `to` de l'appel, pas du payload.
            (({ order_id, id, ts, ...garde }) => ({ to: msg.to, ...garde }))(msg.payload ?? {}),
            "agent"
          );
          child.send({ type: "bus-result", callId: msg.callId, ok: true, id: r.id });
          write({
            event: "bus.published",
            params: { agent: slug, id: r.id, to: msg.to, type: msg.msgType },
          });
        } catch (e) {
          child.send({
            type: "bus-result",
            callId: msg.callId,
            ok: false,
            error: String(e?.message || e),
          });
        }
        return;
      }
      try {
        const envelope = makeEnvelope({
          // sabotage c1-no-force : lit le from de l'enfant (usurpation possible)
          from: sabotaged("c1-no-force") ? (msg.from ?? slug) : slug,
          to: msg.to,
          type: msg.msgType,
          payload: msg.payload ?? {},
          replyTo: msg.replyTo ?? null,
        });
        const id = bus.publish(envelope);
        child.send({ type: "bus-result", callId: msg.callId, ok: true, id });
        write({
          event: "bus.published",
          params: { agent: slug, id, to: msg.to, type: msg.msgType },
        });
      } catch (e) {
        child.send({
          type: "bus-result",
          callId: msg.callId,
          ok: false,
          error: String(e?.message || e),
        });
      }
    } else if (msg.type === "poste-out") {
      // POSTE DE TRAVAIL. L'attribution (slug) est IMPOSEE ici depuis le canal
      // IPC, l'agent ne la choisit pas - meme regle que l'identite d'expediteur
      // du bus et l'attribution des ecritures de projet. Les backends vivent ici
      // (cote superviseur) : au Lot 2 le pont Python longue vie s'y branchera.
      const verbe = msg.verbe;
      const params = msg.params ?? {};
      try {
        if (verbe === "capacites") {
          // Lecture d'etat (pas une action sur le monde) -> pas de journal.
          // Palier 4-5 : etat REEL du pont Windows par un ping LIVE (le lance
          // paresseusement s'il dormait, borne par le timeout du manager). Un pont
          // dont les deps Windows manquent rend l'echec avec sa raison (G1/G3).
          const pw = await pontWindows.appel("ping");
          // Lot 3 : etat REEL du navigateur par une sonde LIVE (spawne le Playwright
          // MCP paresseusement s'il dormait, borne par le timeout du backend). Sans
          // extension connectee, browser_tabs rend une erreur explicite -> G6 : la
          // raison remonte ("extension non connectee"), jamais un hang.
          const nv = await backendNav.etat();
          const backends = {
            web: etatBackendWeb(),
            windows: { ok: !!pw.ok, raison: pw.ok ? "disponible" : (pw.raison || "pont Windows indisponible") },
            navigateur: { ok: !!nv.ok, raison: nv.ok ? (nv.raison || "extension connectee") : (nv.raison || "navigateur indisponible") },
          };
          // Rend la MEME carte des chemins que celle injectee au prompt (Lot 1b) :
          // relecture apres compaction. Meme fonction pure, memes registres (slug,
          // pairs resolus, connecteurs attribues, etat des paliers). Lot 5 : + la
          // section RECETTES de cet agent, filtree (actives + outils montes, G9).
          const { recettes: recettesAgent } = lireRecettes(WORKSPACE, slug, { outilsConnus: OUTILS_POSTE_COURTS });
          const sectionRecettes = formaterSectionRecettes(recettesPourCarte(recettesAgent, OUTILS_POSTE_COURTS));
          const carte = formaterCarte(
            carteDesChemins({
              slug,
              peers: resoudrePairs(slug),
              connecteurs: connecteursDe(slug) ?? [],
              posteBackends: backends,
            }),
            sectionRecettes,
          );
          child.send({
            type: "bus-result",
            callId: msg.callId,
            ok: true,
            data: { paliers: capacitesPoste(backends), carte, recettes: recettesAgent.map(resumeRecette) },
          });
        } else if (verbe === "web_lire") {
          const r = await lireWeb(params.url);
          // Journal de l'action avec l'attribution imposee. Best-effort au palier
          // 1 : un echec de journal ne bloque pas la lecture (le blocage-si-journal
          // -echoue, c'est G2, aux paliers 3/5, Lot 2). Mais il est DIT.
          try {
            journaliserPoste(WORKSPACE, {
              slug, palier: "web", verbe, cible: params.url ?? null,
              ok: r.ok, detail: r.ok ? undefined : r.raison,
            });
          } catch (e) {
            process.stderr.write(`poste: echec journal (${String(e?.message ?? e)})\n`);
          }
          emettreJournalPoste();
          if (r.ok) {
            child.send({ type: "bus-result", callId: msg.callId, ok: true, data: { titre: r.titre, markdown: r.markdown } });
          } else {
            child.send({ type: "bus-result", callId: msg.callId, ok: false, error: r.raison });
          }
        } else if (VERBES_WINDOWS.has(verbe)) {
          // PALIERS 4-5. G2 : le journal est ecrit AVANT le geste (attribution
          // slug IMPOSEE) ; si le journal echoue, le geste REFUSE. La garde
          // catastrophe PLANCHER sur shell est appliquee dans decisionGeste. Le
          // pont Windows execute la primitive ; sa mort/absence rend un echec
          // explicite (G3), jamais un hang.
          const journalAvant = journalAvantGeste(WORKSPACE, {
            slug, palier: "windows", verbe, cible: cibleGeste(verbe, params),
          });
          const d = decisionGeste({ verbe, commande: params.commande, journalAvant });
          if (!d.executer) {
            child.send({ type: "bus-result", callId: msg.callId, ok: false, error: d.raison });
          } else {
            let r = await pontWindows.appel(verbe, params);
            // G5 (Lot 2b) : le texte d'un document rendu par fenetre_texte passe
            // par finaliserTexteFenetre - jamais fabrique ni vide sur un plein
            // (falsifiable par poste-texte-vide).
            if (verbe === "fenetre_texte") r = finaliserTexteFenetre(r);
            // D2 (09/09) : une capture reussie est POSEE au magasin d'images et
            // l'agent recoit sa `ref`. C'est ce qui lui donne le droit d'envoyer
            // une image SANS jamais manipuler de chemin de fichier - un chemin
            // fourni par un agent serait une primitive d'exfiltration (decision
            // Jarvis 09/09). Le magasin est l'instance UNIQUE partagee avec les
            // connecteurs (creee ligne 420, passee au connecteur), donc la ref
            // posee ici resoudra bien a la livraison.
            //
            // Best-effort ASSUME : si la pose echoue, la capture reste rendue a
            // l'agent (il la VOIT), il perd seulement le droit de la transmettre.
            // Degrader la vision sur un echec de transmission serait pire. Mais
            // l'echec est DIT, jamais avale.
            if (verbe === "capture" && r?.ok && r.png_b64) {
              try {
                r = {
                  ...r,
                  image_ref: imageStore.poser({
                    data: r.png_b64,
                    media_type: "image/png",
                    size: Buffer.byteLength(r.png_b64, "base64"),
                  }),
                };
              } catch (e) {
                process.stderr.write(`poste: capture non posee au magasin (${String(e?.message ?? e)})\n`);
              }
            }
            // Journal du RESULTAT (l'intention est deja consignee par journalAvant).
            try {
              journaliserPoste(WORKSPACE, {
                slug, palier: "windows", verbe, cible: cibleGeste(verbe, params),
                ok: !!r.ok, detail: r.ok ? undefined : (r.raison || "echec"),
              });
            } catch { /* best-effort sur le resultat ; l'intention, elle, est deja tracee */ }
            child.send({
              type: "bus-result", callId: msg.callId, ok: !!r.ok,
              data: r.ok ? r : undefined, error: r.ok ? undefined : (r.raison || "echec du pont Windows"),
            });
          }
          // Refus comme execution : l'intention (journalAvant) et le resultat sont
          // sur le disque -> on reemet la vue ecran ENTIERE (l'ecran = le disque).
          emettreJournalPoste();
        } else if (VERBES_NAV.has(verbe)) {
          // PALIERS 2-3 navigateur (Lot 3). G2 : journal AVANT le geste (attribution
          // slug IMPOSEE), refus si le journal echoue - MEME regle que Windows, tous
          // gestes nav lectures comprises. Pas de garde catastrophe (verbe != shell/
          // lancer) : decisionGeste ne la branche que sur shell/lancer, un verbe nav y
          // passe par la seule porte G2. Le backend execute le geste ; sans extension
          // connectee il rend un echec EXPLICITE (G6), jamais un hang.
          const journalAvant = journalAvantGeste(WORKSPACE, {
            slug, palier: "navigateur", verbe, cible: cibleGesteNav(verbe, params),
          });
          const d = decisionGeste({ verbe, journalAvant });
          if (!d.executer) {
            child.send({ type: "bus-result", callId: msg.callId, ok: false, error: d.raison });
          } else {
            let r = await backendNav.appel(verbe, params);
            // G7 : poste_nav_lire rend l'instantane REEL, jamais vide sur une page
            // chargee (falsifiable par poste-nav-snapshot-vide). Puis G11 (lot6) :
            // on le BORNE (defaut 20000, override par max_chars) avec troncature
            // SIGNALEE (tronque + longueur_totale remontes a l'agent), jamais une
            // coupe silencieuse (falsifiable par poste-nav-borne-muette).
            if (verbe === "nav_lire") r = bornerSnapshotNav(finaliserSnapshotNav(r), { maxChars: params.max_chars });
            try {
              journaliserPoste(WORKSPACE, {
                slug, palier: "navigateur", verbe, cible: cibleGesteNav(verbe, params),
                ok: !!r.ok, detail: r.ok ? undefined : (r.raison || "echec"),
              });
            } catch { /* best-effort sur le resultat ; l'intention est deja tracee */ }
            child.send({
              type: "bus-result", callId: msg.callId, ok: !!r.ok,
              data: r.ok ? r : undefined, error: r.ok ? undefined : (r.raison || "echec du navigateur"),
            });
          }
          emettreJournalPoste();
        } else if (verbe === "recette_consigner") {
          // Lot 5 : NAISSANCE d'une recette, geste EXPLICITE de l'agent. Le
          // superviseur lit le journal de CET agent, extrait la sequence contigue de
          // gestes ok (G8), la gabarise, et ECRIT recettes.json (l'agent ne l'ecrit
          // jamais - G10). Pas un geste sur le monde -> pas de G2. Refus explicite si
          // sequence vide/echec ou plafond 30.
          const entries = lireJournalPoste(WORKSPACE);
          const { recettes: dejaLa } = lireRecettes(WORKSPACE, slug, { outilsConnus: OUTILS_POSTE_COURTS });
          const r = consignerRecette({
            slug, tache: params.tache, declencheurs: params.declencheurs,
            nbGestes: params.nb_gestes, journalEntries: entries, recettesExistantes: dejaLa,
          });
          if (!r.ok) {
            child.send({ type: "bus-result", callId: msg.callId, ok: false, error: r.raison });
          } else {
            ecrireRecettes(WORKSPACE, slug, [...dejaLa, r.recette]);
            child.send({ type: "bus-result", callId: msg.callId, ok: true, data: r.recette });
          }
        } else if (verbe === "recette_lire") {
          const { recettes: toutes } = lireRecettes(WORKSPACE, slug, { outilsConnus: OUTILS_POSTE_COURTS });
          const rec = toutes.find((x) => x.id === params.id);
          if (!rec) child.send({ type: "bus-result", callId: msg.callId, ok: false, error: `recette inconnue : ${params.id}` });
          else child.send({ type: "bus-result", callId: msg.callId, ok: true, data: rec });
        } else if (verbe === "recette_rejouee") {
          // Lot 5 (PR b) : l'agent dit si un rejeu a marche -> le superviseur met a jour
          // les compteurs (2 echecs -> douteuse, une froide rejouee ok -> active) et
          // ecrit. L'agent ne touche jamais ce fichier (G10).
          const { recettes: avant } = lireRecettes(WORKSPACE, slug, { outilsConnus: OUTILS_POSTE_COURTS });
          const r = rejouerRecette(avant, params.id, !!params.ok);
          if (!r.ok) {
            child.send({ type: "bus-result", callId: msg.callId, ok: false, error: r.raison });
          } else {
            ecrireRecettes(WORKSPACE, slug, r.recettes);
            child.send({ type: "bus-result", callId: msg.callId, ok: true, data: r.recette });
          }
        } else {
          child.send({ type: "bus-result", callId: msg.callId, ok: false, error: `verbe poste inconnu : ${verbe}` });
        }
      } catch (e) {
        child.send({ type: "bus-result", callId: msg.callId, ok: false, error: String(e?.message ?? e) });
      }
    } else if (msg.type === "stderr") {
      write({ event: "agent.log", params: { agent: slug, stream: "sdk-stderr", data: msg.data } });
    } else if (msg.type === "error") {
      entry.status = STATUS.ERROR;
      write({ event: "agent.error", params: { agent: slug, message: msg.message } });
    }
  });

  // FIN DE VIE DE L'ENFANT, une seule fois, par la sortie OU par l'echec de son
  // lancement. `motif` n'est pose que dans le second cas.
  let finDeVieTraitee = false;
  const finDeVie = ({ code, motif = null }) => {
    if (finDeVieTraitee) return;
    finDeVieTraitee = true;
    entry.status = STATUS.STOPPED;
    // INSTANT D'ARRET REEL : stampe ICI, au moment ou le process sort, pas a
    // l'appel d'agentStatus (qui rendrait "maintenant" et mentirait). Un restart
    // cree une entree neuve (startAgent), donc ce stopped_at ne survit pas a la
    // relance. Levier regle 9 (stopped-at-muet) : on ne stampe plus -> l'ecran
    // retombe sur "ARRET" sans heure, le vecteur test-stopped-at rougit.
    if (!sabotaged("stopped-at-muet")) entry.stoppedAt = new Date().toISOString();
    const ost = obsState(slug);
    ost.status = STATUS.STOPPED;
    ost.current_tool = null;
    // Un lancement impossible est un echec, comme une sortie en code non nul :
    // l'ecran dit "en erreur" et offre "Relancer" (statutAffiche, etat-agent.mjs).
    ost.health.state = motif || !(code === 0 || code === null) ? "dead" : "stopped";
    write({ event: "agent.observed", params: { agent: slug, changed: ["health"], state: publicView(ost) } });
    write({ event: "agent.exit", params: { agent: slug, code, ...(motif ? { motif } : {}) } });
    // l'UI suit le statut via agent.status : refleter le crash/arret aussi la
    write({ event: "agent.status", params: agentStatus(slug) });
    // C3 : un slot vient de se liberer definitivement -> demarrer un agent en
    // file s'il y en a un. C'est le SEUL point de drain (post-sortie reelle),
    // pour eviter toute reentrance pendant un startAgent en cours.
    drainerFile();
  };
  child.on("exit", (code) => finDeVie({ code }));

  // ECHEC DE LANCEMENT ET ERREURS DU PROCESSUS ENFANT (ordre 2026-09-16-1350, PR 2).
  //
  // Sans cet ecouteur, l'evenement 'error' d'un ChildProcess est une exception
  // non rattrapee : elle tuait le SUPERVISEUR, donc le pont, donc tout le poste.
  // Mesure du 16/09 : un superviseur de test sous `prlimit --nproc=1:1` recoit
  // EAGAIN au fork d'un agent et meurt 26 ms apres agent.start, sans reponse au
  // RPC ni evenement d'agent (pile ecrite par le journal de la PR 1 :
  // « FATAL uncaughtException : Error: spawn .../node EAGAIN »).
  //
  // Deux familles, distinguees par le PID :
  //  - le processus n'a JAMAIS existe (pid undefined ; EAGAIN et ENOENT mesures) :
  //    Node emet 'error' puis 'close' et JAMAIS 'exit' (mesure du 15/09
  //    sur ENOENT, memoire reference_node_spawn_enoent_sans_exit ; meme chemin
  //    onErrorNT pour EAGAIN, pile du 16/09). C'est donc ICI que l'agent meurt,
  //    avec son motif ;
  //  - le processus a existe : un envoi IPC apres sa fin, un kill rate. Ce n'est
  //    pas une mort ('exit' la dira s'il y en a une), on l'ecrit et on continue.
  // Aucun message n'est perdu : l'accuse n'est pose qu'a la fin du tour (voir
  // injectInbound), un message pousse vers un enfant qui n'a jamais existe
  // est relivre au demarrage suivant.
  // Levier regle 9 `lancement-agent-sans-ecouteur-error` : pas d'ecouteur, le
  // superviseur meurt comme le 16/09 et le vecteur test-lancement-agent rougit.
  if (!sabotaged("lancement-agent-sans-ecouteur-error")) {
    child.on("error", (err) => {
      const detail = `${err?.code ? `${err.code} : ` : ""}${err?.message ?? String(err)}`;
      if (child.pid === undefined && !finDeVieTraitee) {
        const motif = `lancement impossible : ${detail}`;
        write({ event: "agent.log", params: { agent: slug, stream: "superviseur", data: motif } });
        finDeVie({ code: null, motif });
      } else {
        write({ event: "agent.log", params: { agent: slug, stream: "superviseur", data: `erreur du processus enfant : ${detail}` } });
      }
    });
  }

  // ANNUAIRE SCOPE (C2, 21/08) : l'agent ne connait que SES pairs autorises
  // (voisins du graphe), avec le role de chacun (= description, depuis agent.json)
  // et son etat joignable. La liste est DERIVEE du graphe a chaque start, jamais
  // stockee a cote (une seule verite, cf champs-agent). Sous "annuaire-non-scope"
  // (falsification), on retombe au comportement PRE-C2 - tous les agents - pour
  // qu'un vecteur qui exige le scoping puisse rougir. C'est la CONNAISSANCE de
  // l'agent, pas la frontiere : l'enforcement du graphe (C1) reste la barriere
  // dure, meme si cet annuaire etait perime.
  const voisinsSlugs = sabotaged("annuaire-non-scope")
    ? fs.readdirSync(path.join(WORKSPACE, "agents")).filter((s) => s !== slug)
    : voisins(lireGraphe(WORKSPACE), slug);
  const peers = resoudrePairsDepuisSlugs(voisinsSlugs);
  // Lot 5 : REFROIDISSEMENT au montage. Une recette active sans rejeu depuis
  // REFROID_JOURS passe froide (hors carte, GARDEE - rien n'est supprime). Ecrit
  // seulement si un etat change. Best-effort : ne jamais empecher un demarrage d'agent.
  try {
    const { recettes: recAv } = lireRecettes(WORKSPACE, slug, { outilsConnus: OUTILS_POSTE_COURTS });
    const { recettes: recAp, change } = refroidirRecettes(recAv);
    if (change) ecrireRecettes(WORKSPACE, slug, recAp);
  } catch (e) { process.stderr.write(`[poste-recettes] refroidissement ignore (${String(e?.message ?? e)})\n`); }
  child.send({
    type: "start",
    slug,
    agentDir,
    workspaceDir: WORKSPACE,
    peers,
    // outils utilisables SANS approbation ; les autres passent par le hub
    allowedTools: [
      ...(meta.allowed_tools ?? ["Read", "Glob", "Grep"]),
      "mcp__roster-bus__bus_publish",
    ],
    // ISOLATION STRUCTURELLE (pont phase 2), depuis agent.json. Ces outils sont
    // RETIRES de la dispo du modele (pas un defer). Defaut vide -> pleine
    // capacite. Decide ici depuis le slug/agent.json, jamais depuis l'agent.
    disallowedTools: meta.disallowed_tools ?? [],
    // LES OUTILS DE PROJET SE DECIDENT ICI, depuis le slug, et jamais depuis
    // une valeur que l'agent porterait. Un droit d'ecriture qu'un agent peut
    // se declarer n'est pas un droit, c'est une formalite.
    outilsProjet: slug === SLUG_INTENDANT,
    resumeSessionId: meta.last_session_id || undefined,
    // Modele choisi dans les reglages (agent.json). Transmis pour que le
    // choix ait un EFFET : sans cette ligne, l'ecran de configuration
    // ecrirait une valeur que personne ne lit - un reglage mort, et
    // silencieux, donc pire qu'un bouton mort.
    model: meta.model || undefined,
    // Meme raison que le modele : sans cette ligne, l'ecran ecrirait un
    // effort que personne ne lit. La transmettre ne suffit pourtant pas a
    // prouver l'effet - voir la note sur la retrogradation silencieuse dans
    // buildSessionOptions ; c'est le hook qui mesure ce qui s'applique.
    effort: meta.effort || undefined,
  });

  // REINJECTION DE L'ANNUAIRE AU REVEIL (C2b, 21/08). Si le graphe a CHANGE
  // pendant le sommeil (la signature fraiche differe de celle stampee a
  // l'endormissement), on repousse l'annuaire A JOUR comme PREMIER tour de la
  // session reprise - avant que le message qui reveille l'agent ne soit injecte
  // (bus.subscribe/flushPending, plus bas : les deux passent par la file de
  // l'enfant, dans l'ordre d'envoi).
  //
  // APPROCHE SDK-INDEPENDANTE, et c'est le point. On NE compte PAS sur le rejeu du
  // systemPrompt.append au resume : que le resume le rejoue ou non n'est pas une
  // chose mesuree (la sonde C2 avait echoue) - construire dessus serait batir sur
  // une hypothese. On parle a l'agent par un tour utilisateur ORDINAIRE (le meme
  // canal que chatSend), ce qui met a jour sa connaissance quel que soit le
  // comportement du resume. L'annuaire reste de la CONNAISSANCE ; la frontiere
  // dure est l'enforcement du graphe (C1), relu a chaque envoi.
  //
  // sigAvantSommeil == null (pas de point de comparaison : agent jamais endormi,
  // ou etat stampe avant C2b) => on ne reinjecte pas : on n'invente pas un
  // changement qu'on ne sait pas mesurer.
  //
  // Sous "reinjection-non-declenchee" (falsification), on saute cette pousse MEME
  // quand le graphe a change : l'agent reprend avec un annuaire perime, et le
  // vecteur qui exige "il recoit le pair ajoute pendant son sommeil" rougit.
  //
  // PORTEE, dite explicitement (regle 13) : la signature est stampee A
  // L'ENDORMISSEMENT, donc ce chemin couvre ce qui change PENDANT le sommeil. Un
  // changement survenu quand l'agent etait EVEILLE (puis endormi sans autre
  // changement) est deja reflete dans la signature stampee et ne declenche donc
  // rien ici - c'est hors du perimetre "change pendant le sommeil", et aucun
  // mecanisme n'informe non plus un agent eveille d'un changement de graphe.
  if (
    estReveil &&
    sigAvantSommeil != null &&
    !sabotaged("reinjection-non-declenchee") &&
    signatureAnnuaire(peers) !== sigAvantSommeil
  ) {
    child.send({
      type: "send",
      text:
        "[MISE A JOUR ANNUAIRE] Ton graphe de communication a change pendant ta " +
        "pause. Voici ta liste de pairs A JOUR ; elle REMPLACE celle que tu " +
        "connaissais. Ce message ne demande pas de reponse, il te tient au " +
        "courant pour la suite.\n\n" +
        formaterAnnuaire(peers),
    });
    write({ event: "agent.annuaire-reinjecte", params: { agent: slug, pairs: peers.map((p) => p.slug) } });
  }

  // Un agent qui demarre est abonne a son inbox. L'ARRIERE accumule pendant
  // qu'il etait down doit partir en UN SEUL tour : sans cela, une coupure
  // sur un canal bavard coutait un tour - donc du quota - par message.
  //
  // Astuce : on marque l'agent "working" le temps du subscribe, pour que
  // TOUTES les enveloppes redelivrees tombent dans la file au lieu d'etre
  // injectees une par une. Un seul flush groupe suit.
  // DROITS EFFECTIFS DE CETTE SESSION, retenus au moment ou on les envoie.
  //
  // Une session tourne avec les droits qu'elle avait AU DEMARRAGE : le SDK lit
  // ses options a l'ouverture. Sans cette trace, l'ecran ne pourrait comparer
  // que le disque avec lui-meme, et un droit modifie apparaitrait comme actif
  // alors que l'agent en cours ne le connait pas. C'est le meme motif que la
  // validation MCP, qui ne prend qu'au montage suivant.
  entry.droitsAuDemarrage = [...(meta.allowed_tools ?? ["Read", "Glob", "Grep"])];
  entry.status = STATUS.WORKING;
  bus.subscribe(slug);
  entry.status = STATUS.STARTING;
  flushPending(slug);
  return agentStatus(slug);
}

// LE CATALOGUE DES OUTILS DE LA MAISON, pour la brique 2 (recommandations). Il
// est INJECTE dans la consigne de l'intendant : la source de verite est ici (les
// constantes du moteur), l'intendant ne lit aucun fichier. C'est le "tenir
// compte du setup global". Plugins, categories (bundles) et connecteurs.
function catalogueOutils() {
  return {
    // `note` accompagne `nom` depuis le 09/09/2026 : le nom du plugin portait
    // jusque-la sa description entre parentheses, et c'est cette description
    // que l'intendant lit pour recommander. La scinder sans la repasser ici
    // aurait retire de l'information a la consigne, en silence.
    plugins: Object.entries(CATALOGUE_PLUGINS).map(([id, def]) => ({ id, nom: def.nom, note: def.note ?? "" })),
    categories: Object.entries(CATEGORIES).map(([id, plugins]) => ({ id, plugins })),
    connecteurs: Object.entries(CATALOGUE_CONNECTEURS).map(([id, def]) => ({ id, nom: def?.nom ?? id })),
  };
}

// GARDE ANTI-RECO-FANTOME : on ne garde que les recommandations dont l'id EXISTE
// au catalogue, pour son type. Une faute de frappe de l'intendant (plugin/
// connecteur qui n'existe pas) serait une reco vide de sens a l'ecran ; on la
// laisse tomber en silence plutot que de la montrer. Rend une liste propre
// {type, id, nom, pourquoi}.
function recommandationsValides(recos) {
  const out = [];
  for (const r of Array.isArray(recos) ? recos : []) {
    const type = r?.type;
    const id = r?.id;
    const existe =
      type === "plugin"
        ? !!CATALOGUE_PLUGINS[id]
        : type === "categorie"
          ? !!CATEGORIES[id]
          : type === "connecteur"
            ? !!CATALOGUE_CONNECTEURS[id]
            : false;
    if (existe) {
      out.push({
        type,
        id,
        nom: String(r.nom ?? id),
        pourquoi: String(r.pourquoi ?? ""),
      });
    }
  }
  return out;
}

// LES CONSEILS VALIDES (brique 5). Garde de FORME, pas d'anti-fantome : le type
// est un enum ferme (conception / amelioration / vigilance) et le texte est
// libre. On ne garde que les entrees au type connu et au texte non vide. Ils sont
// INFORMATIFS et en LECTURE SEULE : ils voyagent avec le brouillon a l'ecran,
// rien n'en est fait automatiquement.
const TYPES_CONSEIL = new Set(["conception", "amelioration", "vigilance"]);
function conseilsValides(conseils) {
  const out = [];
  for (const c of Array.isArray(conseils) ? conseils : []) {
    const texte = String(c?.texte ?? "").trim();
    if (TYPES_CONSEIL.has(c?.type) && texte) out.push({ type: c.type, texte });
  }
  return out;
}

// BRANCHE les outils SELECTIONNES sur un agent (brique 3). G3 : on ne branche QUE
// la selection ; une selection vide/absente branche RIEN (G2 preservee). Filtre au
// catalogue en defense en profondeur (ecrireAttribution* throw de toute facon sur
// un id inconnu, mais on ne casse pas la creation sur un id foireux venu d'ailleurs).
// Appele par agent.create APRES ensureAgent et AVANT le premier start de l'agent,
// donc les attributions sont live au premier boot (attributions lues au montage :
// optionsPluginsDe / connecteursDe ; mesure live 28/08, 14 skills superpowers dans
// le system/init d'un agent neuf attribue avant son start).
function brancherOutils(slug, outils) {
  const sel = Array.isArray(outils) ? outils : [];
  // Plugins : type "plugin" (id direct) + type "categorie" (expanse via CATEGORIES).
  const pluginIds = [
    ...new Set(
      sel.flatMap((o) =>
        o?.type === "plugin" && CATALOGUE_PLUGINS[o.id]
          ? [o.id]
          : o?.type === "categorie" && CATEGORIES[o.id]
            ? CATEGORIES[o.id]
            : [],
      ),
    ),
  ];
  // LEVIER DE FALSIFICATION G3 (regle 9). En clair, on ne branche QUE la selection.
  // Sous ce sabotage, on branche EN PLUS un plugin NON selectionne (via la VRAIE
  // ecrireAttributionSp) - exactement le defaut que G3 interdit : brancher hors
  // selection. Levier reel, pas artificiel : c'est la vraie fonction de branchement.
  if (sabotaged("branche-hors-selection") && !pluginIds.includes("context7")) {
    pluginIds.push("context7");
  }
  if (pluginIds.length) ecrireAttributionSp(slug, { plugins: pluginIds });
  // Connecteurs : un par un (ecrireAttribution ajoute un id valide).
  for (const o of sel) {
    if (o?.type === "connecteur" && CATALOGUE_CONNECTEURS[o.id]) ecrireAttribution(slug, o.id, true);
  }
}

/**
 * LANCE UNE OPERATION D'INTENDANCE.
 *
 * ORDRE DES OPERATIONS, ET IL EST DELIBERE : on ouvre l'operation AVANT
 * d'envoyer la consigne. Si on l'ouvrait apres, l'agent pourrait appeler un
 * outil de projet avant qu'elle n'existe - le superviseur refuserait
 * l'ecriture pour "aucune operation ouverte", et l'agent recevrait un echec
 * dont il n'est pas la cause. C'est une course qu'on ne verrait qu'une fois
 * sur vingt, donc jamais en developpement et toujours chez l'utilisateur.
 *
 * ON REFUSE SI UNE OPERATION EST DEJA EN COURS, au lieu d'empiler. Deux
 * imports simultanes ecriraient leurs ecritures dans le journal de l'autre :
 * le compte serait juste et l'imputation fausse, ce qui est le pire des deux.
 */
async function lancerIntendance(genre, cible, consigne, image) {
  if (operationCourante) {
    const en = lireOperation(WORKSPACE, operationCourante);
    throw new Error(
      `une operation d'intendance est deja en cours (${en?.genre ?? "?"} sur ${en?.cible ?? "?"}). ` +
        `Attendez qu'elle se termine : deux operations melangeraient leurs ecritures.`,
    );
  }

  // L'intendant est cree A LA DEMANDE, et il est idempotent. Il n'apparait
  // donc pas dans une installation qui n'a jamais importe de projet - un agent
  // qu'on n'a pas demande dans la liste serait une surprise, pas une aide.
  ensureAgent(SLUG_INTENDANT, {
    name: "Intendance",
    description: "remplit les tableaux de bord depuis de vrais dossiers",
    // LECTURE SEULE SANS APPROBATION. Ecrire dans Berlioz passe par les outils
    // MCP, qui sont journalises. Ecrire sur le DISQUE (Write, Edit, Bash) n'est
    // pas dans cette liste : ces appels traversent le centre d'approbation
    // comme pour n'importe quel agent. Un import ne doit pas pouvoir modifier
    // sa source sans que personne ne l'ait vu passer.
    allowed_tools: [
      "Read",
      "Glob",
      "Grep",
      "mcp__berlioz-projet__projet_creer",
      "mcp__berlioz-projet__projet_chantier",
      "mcp__berlioz-projet__projet_decision",
      // projet_asset RETIRE (chantier reflet-du-dossier, 27/08) : les documents
      // sont scannes depuis le dossier, l'intendant ne les attache plus.
      // GENERATION D'AGENT (brique 1) : redige le CLAUDE.md d'un nouvel agent et
      // le transmet a l'ecran pour relecture. N'ecrit rien sur disque.
      "mcp__berlioz-agent__agent_brouillon",
      // RECHERCHE WEB (brique 2) : l'intendant se documente pendant qu'il redige
      // (bonnes pratiques + reco Anthropic) et juge quels outils recommander.
      // Pre-approuves = ils passent net (sinon ils defereraient de toute facon en
      // auto). Ce sont des lectures RESEAU : le garde catastrophe ne les concerne
      // pas (il ne couvre que Bash), donc les pre-approuver ne retire aucun garde
      // - contrairement a Bash (mesure brique 1, decisionOutil verifie preApproved
      // avant estCatastrophe). Differes : l'agent les charge via ToolSearch (deja
      // infra-approuve) puis les invoque, mesure preuve live 28/08.
      "WebSearch",
      "WebFetch",
    ],
    claudeMd: CLAUDE_MD_INTENDANT,
  });

  const entry = registry.get(SLUG_INTENDANT);
  if (!entry?.child || entry.status === STATUS.STOPPED) startAgent(SLUG_INTENDANT);

  operationCourante = ouvrirOperation(WORKSPACE, { genre, cible });
  write({
    event: "intendance.operation",
    params: lireOperation(WORKSPACE, operationCourante),
  });

  // ORIGINE "intendance" : le tour ne vient d'aucune saisie, donc le moteur
  // pose lui-meme la bulle. Ce chemin est commun a l'IMPORT et a la CREATION
  // (les deux verbes appellent lancerIntendance), donc les deux gestes sont
  // couverts par la meme ligne - il n'y a pas un cas rattrape et un oublie.
  chatSend(SLUG_INTENDANT, consigne, image, {
    origine: "intendance",
    // Derive de (genre, cible) - les memes valeurs qui ouvrent l'operation
    // juste au-dessus, donc le libelle du fil et le journal de l'operation ne
    // peuvent pas diverger.
    libelle: libelleOperation({ genre, cible }),
  });
  return {
    agent: SLUG_INTENDANT,
    operation: operationCourante,
    // L'appelant sait qu'il doit AILLER REGARDER. Le verbe ne rend pas un
    // resultat d'import parce qu'il n'en a pas : le travail commence a peine.
    suivre: "intendance.operation",
  };
}

function stopAgent(slug) {
  const entry = registry.get(slug);
  if (entry?.child && entry.status !== STATUS.STOPPED) {
    entry.child.kill("SIGTERM");
    // SIGKILL apres 5s si le process resiste (discipline kill gradee).
    const pid = entry.child.pid;
    setTimeout(() => {
      try {
        process.kill(pid, 0); // encore vivant ?
        process.kill(pid, "SIGKILL");
      } catch {
        /* deja mort */
      }
    }, 5000).unref();
  }
  return agentStatus(slug);
}

/**
 * ARRET DE LA FLOTTE. `stopAgent` savait deja arreter UN agent : ce chemin
 * n'etait simplement jamais declenche a la sortie du superviseur, donc les
 * enfants survivaient a chaque fermeture (mesure du 22/07 : quatre enfants,
 * ~11 h, deuxieme occurrence en deux jours).
 *
 * Ce verbe couvre la sortie ORDONNEE. Il ne couvre pas le crash - rien
 * execute ici ne peut s'executer apres un SIGKILL - et c'est pour cela que
 * l'enfant tient l'autre bout : il s'arrete quand son canal IPC se ferme.
 * Les deux ensemble, jamais l'un seul.
 */
function stopAllAgents() {
  const vises = [...registry.entries()].filter(
    ([, e]) => e.child && e.status !== STATUS.STOPPED
  );
  for (const [slug] of vises) {
    try {
      stopAgent(slug);
    } catch {
      /* un agent deja mort ne doit pas empecher d'arreter les suivants */
    }
  }
  return vises.map(([slug]) => slug);
}

/**
 * ENVOI D'UN TOUR A UN AGENT, ET QUI L'A DEMANDE.
 *
 * `origine` n'est pas decoratif : il decide si le moteur POSE la bulle
 * "Vous" dans le fil, et c'est la seule chose qui empeche la double
 * livraison.
 *
 * - `origine: "ui"` (defaut) = la saisie locale. L'ecran a DEJA pose sa bulle
 *   optimiste (useRoster.send -> dispatch user-msg) avant meme d'appeler le
 *   moteur, parce qu'une saisie doit apparaitre a la frappe et non au retour
 *   reseau. Emettre un evenement ici doublerait chaque message tape.
 * - toute autre origine = le tour part du MOTEUR, personne n'a rien tape,
 *   donc personne n'a pose de bulle. C'est le cas de l'intendance : le geste
 *   d'import ouvrait la fenetre de l'agent sur un fil VIDE (mesure du 10/09,
 *   vecteur intendance-partielle : `[data-role="user"]` = 0 bulle). On ne
 *   voyait ni ce qui avait ete demande, ni - le temps que le vrai agent
 *   demarre - que quoi que ce soit se passait.
 *
 * La consigne est emise AVANT le `send` a l'enfant : le fil doit porter la
 * demande avant la reponse qu'elle provoque, sinon la reponse se lit comme
 * la reponse a autre chose.
 *
 * EFFET DE BORD VOULU, et c'est la seconde moitie de la demande : sans
 * message user dans le fil, `debutTourValide` (src/lib/fil-enrichi.mjs) rend
 * null et l'encart d'activite perd la DUREE du tour - il n'avait aucun
 * debut a mesurer. La bulle lui en rend un.
 *
 * FALSIFICATION (regle 9) : `consigne-sans-bulle` supprime l'emission,
 * `consigne-aussi-sur-saisie` l'emet AUSSI sur la saisie locale (double
 * livraison). Les deux leviers vivent ICI, au point d'emission, pas dans le
 * vecteur qui les mesure.
 */
function chatSend(slug, text, image, { origine = "ui", libelle = null } = {}) {
  const entry = registry.get(slug);
  if (!entry || entry.status === STATUS.STOPPED) throw new Error(`agent non demarre: ${slug}`);
  entry.status = STATUS.WORKING;
  const poserBulle = sabotaged("consigne-aussi-sur-saisie") ? true : origine !== "ui";
  if (poserBulle && !sabotaged("consigne-sans-bulle")) {
    // `text` reste la consigne INTEGRALE, toujours : c'est ce qui est reellement
    // parti a l'agent, et l'ecran doit pouvoir le montrer. `libelle` est le
    // resume court qui tient en tete de fil (option B, arbitrage Matteo du
    // 10/09). Les deux voyagent - jamais l'un a la place de l'autre, sinon
    // choisir l'affichage cote ecran reviendrait a rouvrir l'arbitrage dans le
    // moteur.
    write({
      event: "chat.consigne",
      params: { agent: slug, text, libelle, origine, at: new Date().toISOString() },
    });
  }
  // Une image jointe (drop, brique 4) voyage sur le champ `image` du message IPC,
  // jamais dans le texte (anti-pave D2). L'enfant en fait un bloc image.
  entry.child.send(
    image && image.data && image.media_type ? { type: "send", text, image } : { type: "send", text },
  );
  write({ event: "agent.status", params: agentStatus(slug) });
  return { queued: true };
}

// Texte de reboot GENERIQUE (decision Matteo 26/08, relayee par Jarvis) : il ne
// code AUCUNE routine par agent. Chaque agent recharge SON contexte selon l'auto-
// routine de session de son propre CLAUDE.md (Jarvis -> vault-boot + sync-agents ;
// Claudette -> son journal ; etc.).
const REBOOT_TEXT =
  "[REBOOT] Ton fil de conversation vient d'etre vide (/clear). Recharge ton " +
  "contexte de demarrage en suivant l'auto-routine de session de ton CLAUDE.md, " +
  "puis reprends. Ce message ne demande pas de reponse, il te relance.";

// CLEAR + REBOOT d'un agent hosted, en une primitive (commandes CC natives, Lot 0).
//
// Sequence, et l'ORDRE est la garantie : on envoie "/clear" (intercepte par le
// harnais claude_code, MESURE probe-clear 26/08 -> nouvelle system/init, session_id
// CHANGE, forwarde en type:"session"), on ATTEND la confirmation = un event session
// avec un sid DIFFERENT, puis SEULEMENT ALORS on injecte le tour de reboot. Un
// reboot pousse avant la reinitialisation serait efface avec le fil.
//
// Le systemPrompt (identite + CLAUDE.md + memoire) est un preset regenere/persistant
// (buildSessionOptions), HORS conversation : il survit au /clear. L'agent perd son
// fil, pas son identite - d'ou un reboot qui se contente de le RELANCER.
//
// FALSIFICATION (regle 9) : sous clear-reboot-sans-clear, on saute le /clear et on
// injecte le reboot directement. La garantie "reboot seulement apres un vrai clear"
// tombe -> test-clear-reboot rougit (pas de /clear avant le reboot, pas de
// changement de session).
function clearAndReboot(slug, { rebootText = REBOOT_TEXT } = {}) {
  const entry = registry.get(slug);
  if (!entry || entry.status === STATUS.STOPPED) throw new Error(`agent non demarre: ${slug}`);
  const child = entry.child;
  const sidAvant = entry.sessionId ?? null;

  if (sabotaged("clear-reboot-sans-clear")) {
    // LEVIER : reboot injecte SANS clear prealable. La propriete protegee tombe.
    child.send({ type: "send", text: rebootText });
    write({ event: "agent.clear-reboot", params: { agent: slug, clear: false, note: "sabotage:clear-reboot-sans-clear" } });
    return { queued: true, cleared: false };
  }

  entry.status = STATUS.WORKING;
  write({ event: "agent.status", params: agentStatus(slug) });
  // 1. "/clear" : le harnais vide le fil et repart sur une session FRAICHE.
  child.send({ type: "send", text: "/clear" });

  // 2. Attendre la CONFIRMATION (session_id different) AVANT d'injecter le reboot.
  //    On n'injecte JAMAIS le reboot avant : il serait efface avec le fil. Timeout
  //    dur -> echec DIT, pas de reboot aveugle (une garantie qui sait echouer).
  const timeoutMs = Number(process.env.ROSTER_CLEAR_TIMEOUT_MS ?? 30000);
  return new Promise((resolve) => {
    let fini = false;
    const finir = (r) => {
      if (fini) return;
      fini = true;
      child.off("message", onMsg);
      clearTimeout(timer);
      resolve(r);
    };
    const onMsg = (m) => {
      if (m && m.type === "session" && m.sessionId && m.sessionId !== sidAvant) {
        // 3. Clear confirme -> reboot dans la session fraiche.
        child.send({ type: "send", text: rebootText });
        write({
          event: "agent.clear-reboot",
          params: { agent: slug, clear: true, session_avant: sidAvant, session_apres: m.sessionId },
        });
        finir({ queued: true, cleared: true, session: m.sessionId });
      }
    };
    child.on("message", onMsg);
    const timer = setTimeout(() => {
      write({
        event: "agent.clear-reboot-echec",
        params: { agent: slug, raison: "clear non confirme (pas de nouvelle session dans le delai)" },
      });
      finir({ queued: false, cleared: false, raison: "timeout clear" });
    }, timeoutMs);
  });
}

// ---------- approbation ----------

function classifyAction(tool, target) {
  const t = String(target ?? "");
  if (tool !== "Bash") {
    if (tool === "Write" || tool === "Edit") return "file-delete";
    if (tool === "WebFetch" || tool === "WebSearch") return "network";
    return "other";
  }
  if (/\bgh pr merge\b|\bgit merge\b/.test(t)) return "merge";
  if (/\bvercel\b.*--prod|\brailway (up|redeploy)\b|\bfirebase deploy\b/.test(t))
    return "deploy";
  if (/\brm -rf?\b|\bgit push --force\b|\bdrop (table|database)\b/i.test(t))
    return "file-delete";
  return "shell";
}

function classifyRisk(tool, target) {
  const kind = classifyAction(tool, target);
  if (["deploy", "file-delete", "merge"].includes(kind)) return "high";
  if (kind === "shell" || kind === "network") return "medium";
  return "low";
}

/** Relaie une decision du hub a l'enfant qui attend (si sa session vit encore). */
/**
 * Demande son bilan a un agent : UN tour de session, uniquement en mode
 * complet. Le texte obtenu est un POINT DE VUE - il est rendu dans une
 * section separee des faits, jamais fondu dedans.
 */
function askBilan(slug) {
  const entry = registry.get(slug);
  if (!entry?.child) return Promise.resolve("(agent indisponible)");
  return new Promise((resolve) => {
    let texte = "";
    const onMsg = (msg) => {
      if (msg.type === "stream" && msg.payload?.type === "stream_event") {
        const d = msg.payload.event?.delta;
        if (d?.type === "text_delta" && d.text) texte += d.text;
      }
      if (msg.type === "stream" && msg.payload?.type === "result") {
        entry.child.off("message", onMsg);
        resolve(texte.trim() || "(aucun bilan retourne)");
      }
    };
    entry.child.on("message", onMsg);
    entry.child.send({
      type: "send",
      text:
        "Bilan pour le digest : en 3 lignes maximum, ce que tu retiens de ta " +
        "periode de travail - notamment ce qui n'apparait dans aucune donnee " +
        "(doute, limite, point de vigilance). Pas de liste de taches, elles " +
        "sont deja dans le releve.",
    });
    setTimeout(() => {
      entry.child.off("message", onMsg);
      resolve(texte.trim() || "(pas de reponse dans le delai)");
    }, 120_000).unref?.();
  });
}

// Execute une commande CC native venue de TELEGRAM (Lot L2) sur l'agent lie et
// RETOURNE sa sortie (pour livraison au chat d'origine, flag D : le chemin brut
// n'a pas de channel-in, la sortie ne reviendrait pas seule). "/clear" est route
// vers la primitive clear+reboot (Lot 0), comme l'UI, PAS un /clear nu qui
// laisserait l'agent vide sans le relancer. Le reste = dispatch BRUT
// (enqueueUserText via {type:"send"}, sans enrobage [BUS]) + capture du tour.
async function executerCommandeTelegram(slug, texte) {
  const entry = registry.get(slug);
  if (!entry?.child || entry.status === STATUS.STOPPED) return "Agent non demarre.";
  if (nomCommande(texte) === "clear") {
    const r = await clearAndReboot(slug);
    return r?.cleared
      ? "Contexte vide et agent relance."
      : "Clear non confirme (voir l'ecran Berlioz).";
  }
  return capturerTour(entry, texte);
}

// Capture la sortie d'UN tour : envoie `texte` en BRUT a l'enfant, accumule le
// texte streame, resout au result. Patron askBilan generalise a un texte
// arbitraire. Timeout dur -> on rend ce qu'on a plutot que de pendre.
function capturerTour(entry, texte) {
  return new Promise((resolve) => {
    let out = "";
    const onMsg = (msg) => {
      if (msg.type === "stream" && msg.payload?.type === "stream_event") {
        const d = msg.payload.event?.delta;
        if (d?.type === "text_delta" && d.text) out += d.text;
      }
      if (msg.type === "stream" && msg.payload?.type === "result") {
        entry.child.off("message", onMsg);
        resolve(out.trim() || "(aucune sortie)");
      }
    };
    entry.child.on("message", onMsg);
    entry.status = STATUS.WORKING;
    entry.child.send({ type: "send", text: texte });
    setTimeout(() => {
      entry.child.off("message", onMsg);
      resolve(out.trim() || "(pas de reponse dans le delai)");
    }, Number(process.env.ROSTER_CMD_TIMEOUT_MS ?? 120_000)).unref?.();
  });
}

function relayDecision(approvalId, decision, reason) {
  const waiting = pendingApprovals.get(approvalId);
  if (!waiting) return { relayed: false };
  pendingApprovals.delete(approvalId);
  const entry = registry.get(waiting.slug);
  if (!entry || entry.status === STATUS.STOPPED || !entry.child)
    return { relayed: false, agent_down: true };
  entry.child.send({
    type: "approval-result",
    callId: waiting.callId,
    decision,
    reason,
  });
  return { relayed: true };
}

// ---------- connecteurs ----------

// Transport de test : injecte par le harnais via ROSTER_TG_TRANSPORT (chemin
// d'un module exportant makeTransport). En production, absent -> HTTP reel.
async function loadTransportFactory() {
  const p = process.env.ROSTER_TG_TRANSPORT;
  if (!p) return null;
  const mod = await import(p);
  return mod.makeTransport;
}
let transportFactory = null;

// Transport FICHIER de test : symetrique de ROSTER_TG_TRANSPORT, injecte le
// telechargement d'octets (downloadFile). En production, absent -> HTTP reel.
// Sert les vecteurs qui exercent l'affichage photo (data URI) sans reseau.
async function loadFileTransportFactory() {
  const p = process.env.ROSTER_TG_FILE_TRANSPORT;
  if (!p) return null;
  const mod = await import(p);
  return mod.makeFileTransport;
}
let fileTransportFactory = null;

function connectorDir(name) {
  return path.join(WORKSPACE, "connectors", `tg-${stripSlug(name)}`);
}

/** Accepte indifferemment "test" ou "tg:test". */
function stripSlug(ref) {
  return String(ref ?? "").replace(/^tg:/, "");
}

function getConnector(ref) {
  const conn = connectors.get(`tg:${stripSlug(ref)}`);
  if (!conn) throw new Error(`connecteur inconnu: ${ref}`);
  return conn;
}

function createConnector({ name, agent, token, emojiVu }) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name ?? ""))
    throw new Error(`nom de connecteur invalide: ${name}`);
  if (!fs.existsSync(path.join(WORKSPACE, "agents", agent)))
    throw new Error(`agent inconnu: ${agent}`);
  if (!token) throw new Error("token requis");
  const dir = connectorDir(name);
  fs.mkdirSync(dir, { recursive: true });
  // Participant de plein droit : son bus vit dans SON dossier (plus de
  // detour par agents/, refactor participant du 20/07).
  const slug = `tg:${name}`;
  bus.register(slug, { kind: "connector", dir });
  // chmod 600 : effectif sous Mac/Linux, SANS equivalent sous Windows.
  // L'UI doit le dire honnetement ; keychain OS obligatoire en V1.1.
  fs.writeFileSync(path.join(dir, "token"), token, { mode: 0o600 });
  fs.writeFileSync(
    path.join(dir, "connector.json"),
    JSON.stringify(
      {
        slug,
        agent,
        token_hash: tokenHash(token),
        emoji_vu: emojiVu ?? "\u{1F440}",
        created: new Date().toISOString(),
      },
      null,
      2
    ) + "\n"
  );
  return { slug, agent, channel_id: tokenHash(token) };
}

/**
 * Verite du DISQUE, en lecture seule : lister ne demarre rien, ne repare
 * rien, ne supprime rien. Defaut au registre (audit du 22/07) : sans ce
 * verbe, un canal cree puis jamais demarre disparaissait de l'ecran au
 * redemarrage alors qu'il existait sur le disque.
 *
 * Une entree illisible est SIGNALEE (unreadable + erreur nommee), jamais
 * jetee ni passee sous silence - meme famille que readAgentMetaTolerant.
 * Ni le jeton ni son empreinte ne sortent d'ici.
 */
function listConnectors() {
  const root = path.join(WORKSPACE, "connectors");
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const entry of fs.readdirSync(root)) {
    if (!entry.startsWith("tg-")) continue;
    const slug = `tg:${entry.slice(3)}`;
    try {
      const dir = path.join(root, entry);
      if (!fs.statSync(dir).isDirectory()) continue;
      const cfg = JSON.parse(fs.readFileSync(path.join(dir, "connector.json"), "utf8"));
      out.push({
        slug: cfg.slug ?? slug,
        agent: cfg.agent ?? null,
        created: cfg.created ?? null,
        started: connectors.has(cfg.slug ?? slug),
      });
    } catch (e) {
      out.push({
        slug,
        unreadable: true,
        error: String(e?.message || e),
        started: connectors.has(slug),
      });
    }
  }
  return out;
}

function startConnector(name) {
  const dir = connectorDir(name);
  if (!fs.existsSync(dir)) throw new Error(`connecteur inconnu: ${name}`);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, "connector.json"), "utf8"));
  const token = fs.readFileSync(path.join(dir, "token"), "utf8").trim();
  const hash = tokenHash(token);

  // VERROU : 1 token = 1 poller (T2). Le double-polling est notre bug le plus
  // couteux, il doit etre structurellement impossible.
  const holder = tokenLocks.get(hash);
  if (holder && holder !== cfg.slug && !sabotaged("t2-no-token-lock")) {
    throw new Error(
      `token deja polle par le connecteur "${holder}" : 1 token = 1 poller`
    );
  }
  if (connectors.has(cfg.slug)) {
    // IDEMPOTENT : re-demarrer un canal deja demarre rend le poller EXISTANT,
    // jamais un 2e sur le meme jeton. Le verrou de token ci-dessus protege le
    // cas d'un AUTRE slug sur le meme jeton (anti-409, T2) ; ici c'est le MEME
    // slug, deja son propre detenteur - le rendre est sans effet de bord. Sert
    // l'always-on : channel.create auto-demarre, un geste start ulterieur (front
    // actuel create+start) ne casse pas.
    return { slug: cfg.slug, agent: cfg.agent, channel_id: hash, started: true };
  }

  const api = new TelegramApi(
    token,
    transportFactory ? transportFactory(token) : undefined,
    fileTransportFactory ? fileTransportFactory(token) : undefined
  );
  // Config STT vocal (optionnelle) : modele + binaire natif berlioz-stt, par
  // env. Absente -> les vocaux sont publies avec un marqueur "non configure"
  // (pas de crash). Le modele n'est PAS fige dans le code : il vient d'ici.
  // On n'active le STT que si le binaire ET le modele EXISTENT reellement sur
  // le disque (pas juste des chemins transmis) : en dev ou dans un build sans
  // les ressources, les chemins resolus par resolveResource pointent sur du
  // vide -> STT desactive proprement, vocaux publies avec marqueur, pas de
  // spawn voue a l'echec a chaque vocal.
  const sttModel = process.env.BERLIOZ_STT_MODEL;
  const sttBin = process.env.BERLIOZ_STT_BIN;
  // Dico de corrections POST-transcription (mishearings de noms propres ->
  // terme correct). Fichier JSON editable, re-lu a chaque vocal (edition
  // gratuite). Absent -> aucune correction, transcript brut.
  const sttCorrections = process.env.BERLIOZ_STT_CORRECTIONS_FILE || null;
  const stt =
    sttModel && sttBin && fs.existsSync(sttModel) && fs.existsSync(sttBin)
      ? { model: sttModel, bin: sttBin, correctionsFile: sttCorrections }
      : null;
  const conn = new TelegramConnector({
    dir,
    slug: cfg.slug,
    agent: cfg.agent,
    api,
    bus,
    stt,
    imageStore,
    // Commandes CC natives depuis Telegram (Lot L2) : le connecteur dispatche
    // les commandes de l'allowlist par ce callback et livre leur sortie au chat.
    executerCommande: (agent, texte) => executerCommandeTelegram(agent, texte),
    emit: (evt, params) => write({ event: evt, params }),
    // Relais d'une decision prise sur le canal vers le hub. Le connecteur
    // ne decide jamais lui-meme : il transmet, le hub arbitre et signe.
    onDecision: async ({ approval_id, decision, by, scope, note }) => {
      try {
        hub.decide({ approval_id, decision, by, scope, note });
        relayDecision(
          approval_id,
          decision,
          decision === "denied" ? `refuse via ${by}` : null
        );
        return { ok: true };
      } catch (e) {
        const entry = hub.readQueue()[approval_id];
        return {
          ok: false,
          error: String(e?.message || e),
          current_status: entry?.status ?? null,
        };
      }
    },
  });
  // lecture de la demande au moment du push (source de verite = le hub)
  conn.lookupApproval = (approvalId) => hub.readQueue()[approvalId] ?? null;
  connectors.set(cfg.slug, conn);
  tokenLocks.set(hash, cfg.slug);
  // consommateur du bus : recoit les channel-out de son agent, redelivres
  // si le connecteur etait down (T3).
  bus.subscribe(cfg.slug);
  // La boucle REELLE d'ecoute. "Demarre" veut dire "ecoute" : mesure du
  // 22/07 (exercice reel), cette boucle existait, testee a sec, et n'etait
  // appelee NULLE PART - un canal demarre a l'ecran etait sourd, tout vivait
  // par le RPC channel.poll des harnais. ROSTER_CANAL_SANS_BOUCLE est
  // l'interrupteur des harnais DETERMINISTES (qui pilotent channel.poll a la
  // main) ; la boucle elle-meme est couverte par test-channel-ecoute.
  if (!process.env.ROSTER_CANAL_SANS_BOUCLE && !sabotaged("canal-boucle-morte")) {
    conn.start().catch((e) =>
      write({
        event: "channel.error",
        params: { connector: cfg.slug, stage: "boucle", message: String(e?.message || e) },
      })
    );
  }
  return {
    slug: cfg.slug,
    agent: cfg.agent,
    channel_id: hash,
    started: true,
  };
}

/**
 * Reprise au demarrage : ALWAYS-ON. Chaque canal present sur le disque ECOUTE
 * des le boot (fin de l'etat "cree, non demarre" qui ne survivait pas au
 * restart : la sequence de boot n'appelait aucun startConnector). Un echec de
 * reprise (jeton invalide, reseau, verrou) est SIGNALE et n'empeche NI le boot
 * NI les autres canaux - meme esprit que reprendreMobile : une reprise ratee est
 * un incident de confort, pas une raison de priver Matteo de ses canaux.
 */
function reprendreConnecteurs() {
  // Levier canal-no-boot-autostart : le boot ne reprend aucun canal -> un canal
  // jamais demarre a la main reste muet apres restart, le temoin rougit.
  if (sabotaged("canal-no-boot-autostart")) return;
  for (const c of listConnectors()) {
    if (c.unreadable) continue;
    try {
      startConnector(stripSlug(c.slug));
    } catch (e) {
      write({
        event: "supervisor.log",
        params: {
          level: "warn",
          message: `reprise du canal ${c.slug} impossible : ${String(e?.message || e)}`,
        },
      });
    }
  }
}

/**
 * Cree un canal ET le demarre (best-effort). Extrait du verbe channel.create
 * (lot B) pour etre reutilise par la completion Managed Bots (lot C) : un canal
 * cree par un tap doit vivre exactement comme un canal cree a la main. Un echec
 * de demarrage laisse la config sur disque (started:false), la creation ne casse
 * pas. Levier canal-no-boot-autostart : pas d'auto-demarrage.
 */
function creerCanalEtDemarrer({ name, agent, token, emojiVu }) {
  const r = createConnector({ name, agent, token, emojiVu });
  let started = false;
  if (!sabotaged("canal-no-boot-autostart")) {
    try {
      startConnector(stripSlug(r.slug));
      started = true;
    } catch (e) {
      write({
        event: "supervisor.log",
        params: {
          level: "warn",
          message: `demarrage a la creation impossible pour ${r.slug} : ${String(e?.message || e)}`,
        },
      });
    }
  }
  return { ...r, started };
}

// ---------- Managed Bots (lot C) : le bot manager cree des canaux sur un tap ----------
//
// CONTRAT PROUVE LIVE le 28/08 contre le vrai Telegram (script de preuve
// one-shot, hors depot) : le tap d'un deep-link t.me/newbot/<manager>/<username>
// fait recevoir au manager un update `managed_bot` { user, bot:{id,username} }
// via getUpdates (allowed_updates DOIT inclure "managed_bot"), puis
// getManagedBotToken({ user_id: bot.id }) rend le token du bot enfant. Le param
// user_id est l'id du BOT ENFANT (contre-intuitif), etabli par la mesure.

let manager = null; // { api, username, offset, running, pollAbort } quand configure

function managerDir() {
  return path.join(WORKSPACE, "manager");
}
function lireManagerOffset() {
  try {
    return JSON.parse(fs.readFileSync(path.join(managerDir(), "offset.json"), "utf8")).offset ?? 0;
  } catch {
    return 0;
  }
}
function ecrireManagerOffset(offset) {
  fs.mkdirSync(managerDir(), { recursive: true });
  fs.writeFileSync(path.join(managerDir(), "offset.json"), JSON.stringify({ offset }) + "\n");
}
function lireIntentions() {
  try {
    return JSON.parse(fs.readFileSync(path.join(managerDir(), "pending.json"), "utf8"));
  } catch {
    return {};
  }
}
function ecrireIntentions(obj) {
  fs.mkdirSync(managerDir(), { recursive: true });
  fs.writeFileSync(path.join(managerDir(), "pending.json"), JSON.stringify(obj, null, 2) + "\n");
}

/**
 * Au boot : si un token manager est present (~/AgentDesk/manager/token, place
 * par Matteo en 0600), demarrer le poller manager. Tolerant comme
 * reprendreMobile/reprendreConnecteurs : pas de token -> pas de poller, pas de
 * crash. Verrou de token PROPRE (le token manager est distinct des tokens de
 * canal ; 1 token = 1 poller s'applique).
 */
async function demarrerManager() {
  const tp = path.join(managerDir(), "token");
  if (!fs.existsSync(tp)) return; // pas de bot manager configure
  const token = fs.readFileSync(tp, "utf8").trim();
  if (!token) return;
  const hash = tokenHash(token);
  const holder = tokenLocks.get(hash);
  if (holder && holder !== "__manager__" && !sabotaged("t2-no-token-lock")) {
    write({ event: "manager.log", params: { level: "warn", message: "token manager deja polle ailleurs (verrou)" } });
    return;
  }
  const api = new TelegramApi(token, transportFactory ? transportFactory(token) : undefined);
  let username = null;
  try {
    const me = await api.getMe();
    username = me?.username ?? null;
  } catch (e) {
    write({ event: "manager.log", params: { level: "warn", message: `getMe manager echoue : ${String(e?.message || e)}` } });
  }
  manager = { api, username, offset: lireManagerOffset(), running: true, pollAbort: null };
  tokenLocks.set(hash, "__manager__");
  write({ event: "manager.ready", params: { username } });
  if (!process.env.ROSTER_CANAL_SANS_BOUCLE && !sabotaged("canal-boucle-morte")) {
    managerLoop().catch((e) =>
      write({ event: "manager.log", params: { level: "warn", message: `boucle manager : ${String(e?.message || e)}` } })
    );
  }
}

async function managerLoop() {
  while (manager?.running) {
    const t0 = Date.now();
    try {
      await managerPollOnce();
    } catch (e) {
      if (!manager?.running) return;
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (manager?.running && Date.now() - t0 < 500) await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Un tour de poll manager. Pilotable a la main par le RPC manager.poll (comme
 *  channel.poll pour les connecteurs) : c'est le point deterministe des tests. */
async function managerPollOnce() {
  if (!manager) return { handled: 0 };
  manager.pollAbort = new AbortController();
  const updates = await manager.api.getUpdates({
    offset: manager.offset,
    allowedUpdates: ["managed_bot"],
    signal: manager.pollAbort.signal,
  });
  let handled = 0;
  for (const u of updates ?? []) {
    manager.offset = u.update_id + 1;
    ecrireManagerOffset(manager.offset);
    if (u.managed_bot) {
      await handleManagedBot(u.managed_bot);
      handled++;
    }
  }
  return { handled };
}

/** Un bot enfant vient d'etre cree : le relier a l'INTENTION qui l'a demande. */
async function handleManagedBot(managed) {
  const bot = managed?.bot ?? {};
  const username = bot.username ?? null;
  const intents = lireIntentions();
  const intent = username ? intents[username] : null;
  if (!intent) {
    // Pas de creation MUETTE : on ne cree jamais un canal qu'on n'a pas demande.
    write({ event: "manager.orphelin", params: { username, bot_id: bot.id ?? null } });
    return;
  }
  // Levier managed-bot-token-non-recupere : on saute la recuperation du token
  // -> aucun canal cree -> le temoin "un tap cree un canal vivant" rougit.
  if (sabotaged("managed-bot-token-non-recupere")) {
    write({ event: "manager.token-saute", params: { username } });
    return;
  }
  let childToken;
  try {
    childToken = await manager.api.getManagedBotToken({ userId: bot.id });
  } catch (e) {
    write({ event: "manager.log", params: { level: "warn", message: `getManagedBotToken echoue : ${String(e?.message || e)}` } });
    return;
  }
  if (!childToken) {
    write({ event: "manager.log", params: { level: "warn", message: "token enfant vide" } });
    return;
  }
  try {
    creerCanalEtDemarrer({ name: intent.slug, agent: intent.agent, token: childToken });
    if (intent.displayName) {
      try {
        await getConnector(intent.slug).api.setMyName({ name: intent.displayName });
      } catch (e) {
        write({ event: "manager.log", params: { level: "warn", message: `setMyName echoue : ${String(e?.message || e)}` } });
      }
    }
    const rest = lireIntentions();
    delete rest[username];
    ecrireIntentions(rest);
    write({ event: "manager.canal-cree", params: { connector: `tg:${intent.slug}`, agent: intent.agent, username } });
  } catch (e) {
    write({ event: "manager.log", params: { level: "warn", message: `creation canal via managed echoue : ${String(e?.message || e)}` } });
  }
}

function slugifie(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function suffixeCourt() {
  return Math.random().toString(36).slice(2, 6);
}

// ---------- boucle stdio ----------

/**
 * LA LISTE DES MODELES POUR UN ECRAN - une seule fois, pour les deux ecrans.
 *
 * Le bureau la lisait par `models.list`. Le telephone en a besoin depuis le
 * 31/07 (reglage du confort a distance). La recopier aurait cree une seconde
 * source pour la meme question : deux dedoublonnages, deux facons de traiter
 * une mesure vide, et la certitude qu'ils divergent un jour. Les deux
 * appelants passent donc par ici.
 */
async function listeModelesPourEcran() {
    // sabotage selecteur-liste-morte : la mesure meurt. La garantie qui doit
    // rougir : "le selecteur est alimente par la mesure" (L1 du test) ; et
    // celle qui doit TENIR : l'ecran le dit au lieu de retomber sur la table.
    if (sabotaged("selecteur-liste-morte"))
      return { mesure: false, erreur: "mesure des modeles indisponible (sabotage)", modeles: [] };
    try {
      const { mesure_a, lignes } = await mesurerModeles();
      // Une mesure "reussie" portant sur ZERO modele n'est pas une mesure :
      // c'est la forme degeneree qui passe pour verte. On la traite en echec.
      if (!lignes?.length)
        return { mesure: false, erreur: "mesure vide : aucun modele rendu par le SDK", modeles: [] };
      // Dedoublonnage par modele RESOLU : la mesure liste des ALIAS, et
      // "default" resout vers le meme modele qu'un alias concret (mesure du
      // 22/07 : default et opus[1m] -> claude-opus-4-8[1m]). Un selecteur a
      // deux lignes pour un meme modele serait un faux choix ; et "default"
      // n'est pas un modele - l'ecran a deja l'etat "aucun choix = defaut
      // du SDK". On prefere donc l'alias concret dans chaque groupe.
      const parResolu = new Map();
      for (const l of lignes ?? []) {
        const cle = l.resolvedModel ?? l.value;
        const existant = parResolu.get(cle);
        if (!existant || existant.value === "default") parResolu.set(cle, l);
      }
      return {
        mesure: true,
        mesure_a,
        modeles: [...parResolu.values()].map((l) => ({
          id: normaliserId(l.resolvedModel ?? l.value),
          alias: l.value ?? null,
          display_name: l.displayName ?? null,
          description: l.description ?? null,
        })),
      };
    } catch (e) {
      return { mesure: false, erreur: String(e?.message || e), modeles: [] };
    }
  }

/**
 * L'ETAT D'UN CANAL, MESURE - une seule fois, pour le bureau et le telephone.
 *
 * Le verdict d'ecoute ne se lit PAS dans `running` : ce drapeau est pose au
 * demarrage et ne redescend que sur un arret ou trois erreurs. Une boucle
 * suspendue le laisse a `true` pour toujours - il dirait "en marche" au moment
 * precis ou le contact est perdu. On le rend quand meme, parce qu'il decrit une
 * intention, mais le VERDICT vient du battement (voir telegram/sante.mjs).
 */
function etatCanal(conn) {
  return {
    slug: conn.slug,
    agent: conn.agent,
    channel_id: conn.api.hash,
    // L'INTENTION : on a demande a ce canal d'ecouter.
    running: conn.running,
    // LA MESURE : la boucle a-t-elle tourne, et quand.
    last_heartbeat: conn.lastHeartbeat,
    ecoute: verdictEcoute({ running: conn.running, lastHeartbeat: conn.lastHeartbeat }),
    dernier_message: conn.lastMessageAt ?? null,
    derniere_erreur: conn.lastError ?? null,
    consecutive_errors: conn.consecutiveErrors,
    offset: conn.offset,
    mesure_a: new Date().toISOString(),
  };
}

/**
 * CLORE ET ROUVRIR - un GESTE HUMAIN, pas une mesure, et desormais un geste
 * qui dit d'ou il vient.
 *
 * Le moteur sait qu'un agent a LIVRE (`order-done` sur le bus). Il ne sait pas,
 * et ne peut pas savoir, que l'humain a regarde et considere l'affaire finie.
 * La cloture vit donc a part, dans `clotures.jsonl`, en append-only. Elle ne
 * modifie AUCUNE enveloppe du bus : le bus est le journal de ce que les agents
 * ont fait, pas de ce que l'humain en pense.
 *
 * L'ORDRE DOIT EXISTER, et le refus est explicite. Un identifiant inconnu
 * ecrirait une ligne que la lecture ne rencontre jamais - `cloturesDepuisDisque`
 * indexe par `order_id` et `ordersFromBus` ne consulte que les cles qu'il
 * connait. Elle serait rechargee a chaque lecture, pour rien, indefiniment.
 * Tant que le geste partait d'une fiche ouverte au clic, le cas etait
 * theorique ; une route qui prend un identifiant dans un corps JSON le rend
 * atteignable.
 */
function ordreConnu(order_id) {
  const id = String(order_id ?? "").trim();
  if (!id) throw new Error("order_id requis");
  // sabotage cloture-ordre-inconnu-accepte : l'exigence disparait, et la ligne
  // orpheline permanente redevient possible.
  if (sabotaged("cloture-ordre-inconnu-accepte")) return id;
  if (!tousLesOrdres(WORKSPACE).some((o) => o.order_id === id))
    throw new Error(
      `ordre inconnu du bus : ${id}. Une cloture sans ordre serait une ligne ` +
        `que personne ne relit jamais.`
    );
  return id;
}

/** Qui a fait le geste. Impose par le TRANSPORT, jamais declare par l'appelant. */
function signature(origine) {
  // sabotage cloture-origine-effacee : l'origine est jetee et tout signe "ui".
  // C'est l'etat d'avant le 01/08 - une cloture depuis le telephone devenait
  // indistinguable d'une cloture au poste dans le seul journal du geste.
  if (sabotaged("cloture-origine-effacee")) return "ui";
  return origine ?? "ui";
}

/** Repondre a un arbitrage : l'implementation vit dans son module, partagee par
 *  les deux surfaces et par le vecteur (voir decisions/repondre.mjs). Ici on ne
 *  fait que lui donner le magasin et l'emetteur d'evenements. */
const repondre = (params, { origine }) =>
  repondreArbitrage(arbitrages, params, {
    origine,
    emettre: (event, p) => write({ event, params: p }),
  });

function clore(order_id, note, origine) {
  const entry = {
    order_id: ordreConnu(order_id),
    note: note ?? null,
    at: new Date().toISOString(),
    by: signature(origine),
  };
  appendJsonl(path.join(WORKSPACE, "clotures.jsonl"), entry);
  write({ event: "project.changed", params: { slug: null } });
  return entry;
}

function rouvrir(order_id, origine) {
  // Rouvrir = consigner l'inverse, jamais effacer. Le journal garde les deux
  // gestes : "j'ai clos" puis "je rouvre" est une information, un fichier
  // reecrit n'en est pas une.
  const entry = {
    order_id: ordreConnu(order_id),
    at: new Date().toISOString(),
    by: signature(origine),
    rouvert: true,
  };
  appendJsonl(path.join(WORKSPACE, "clotures.jsonl"), entry);
  write({ event: "project.changed", params: { slug: null } });
  return entry;
}

// OAuth agenda+gmail : capteurs en attente, indexes par `state`. agenda.connect en
// pose un ; le retour du navigateur arrive par la route /oauth-callback du pont
// (dev-bridge -> stdin -> methode agenda.oauthCallback) et le resout. Le port
// ephemere dans WSL n'etant pas joignable depuis Windows (forwarding dynamique
// casse, mesure 08/09), on reutilise le pont 8790 deja joignable. Chaque capteur a
// DEUX sorties (consomme OU expire) pour ne jamais laisser un etat pendre.
const OAUTH_PORT = Number(process.env.ROSTER_BRIDGE_PORT || 8790);
const oauthEnAttente = new Map(); // state -> { verifier, redirectUri, client, minuteur }

const METHODS = {
  "agent.create": ({ slug, name, description, allowed_tools, claude_md, color, model, effort, outils_a_brancher }) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? ""))
      throw new Error(`slug invalide: ${slug}`);
    // L'effort est un ENUM ferme (source unique EFFORTS), on le valide comme le
    // fait agent.confort. Le modele, lui, vient d'une MESURE (listeModelesPourEcran)
    // et pas d'un enum : on ne le contraint pas ici, `null` reste "non pose".
    if (effort !== undefined && effort !== null && !EFFORTS.includes(effort))
      throw new Error(`effort invalide: ${effort} (attendu ${EFFORTS.join(" | ")} ou null)`);
    ensureAgent(slug, {
      name: name ?? slug,
      description: description ?? "",
      color,
      allowed_tools: allowed_tools ?? ["Read", "Glob", "Grep"],
      model: model ?? null,
      effort: effort ?? null,
      // LEVIER DE FALSIFICATION G2 (regle 9). En clair, l'agent porte le CLAUDE.md
      // RELU par l'utilisateur (claude_md). Sous ce sabotage, agent.create IGNORE
      // le texte relu et retombe sur le template pauvre - exactement le defaut que
      // G2 interdit : l'agent ne porterait pas ce que l'utilisateur a valide.
      claudeMd:
        (sabotaged("creation-ignore-claude-md") ? null : claude_md) ??
        `# Agent ${name ?? slug} - Roster POC\n\nTu reponds en francais, de facon concise. Style sobre : pas d'emoji, pas de tiret long.\n`,
    });
    // BRANCHE les outils que l'utilisateur a COCHES dans l'Epreuve (brique 3).
    // ATOMIQUE avec la creation et AVANT le premier start -> live au boot. G3 : une
    // selection vide/absente ne branche RIEN (G2 preservee, test:reco/fiche verts).
    brancherOutils(slug, outils_a_brancher);
    return agentStatus(slug);
  },
  // Edition de la fiche d'un agent (ecran de configuration). Ecrit dans le
  // VRAI agent.json, pas dans une copie d'interface.
  //
  // Le SLUG n'est jamais modifiable : c'est le nom du dossier sur le disque,
  // l'identite du participant sur le bus, et la clef de toutes les references
  // deja ecrites (ordres, approbations, assets). Le renommer casserait des
  // liens que rien ne repare. On refuse explicitement plutot que d'ignorer en
  // silence : une demande refusee doit se voir.
  // VERBE SCINDE (22/07). `agent.update` portait le confort ET les droits
  // dans le meme appel : `model` et `allowed_tools` voyageaient ensemble.
  // Exposer ce verbe au telephone aurait donc expose les droits avec lui.
  //
  // Deux verbes, et surtout deux EVENEMENTS : un verbe distinct est visible
  // dans le log, donc "des droits ont-ils ete modifies depuis le telephone ?"
  // devient une question a laquelle on peut repondre. Un evenement qu'on ne
  // peut pas compter est un evenement qu'on ne surveillera pas.
  //
  // `agent.update` survit pour le bureau, mais il ne garde PAS sa propre table
  // de champs : il compose les deux. Sinon le classement deriverait entre les
  // deux chemins et on aurait deux verites, dont une seule serait testee.
  "agent.confort": ({ agent, origine, ...champs }) =>
    majAgent(agent, champs, "confort", origine),
  "agent.droits": ({ agent, origine, ...champs }) =>
    majAgent(agent, champs, "droits", origine),
  /**
   * LECTURE des droits d'un agent.
   *
   * Verbe SEPARE, et non un champ ajoute a `agent.status`. Le statut est
   * diffuse partout, y compris a la vue mobile, qui est deliberement tenue a
   * l'ecart des droits (c'est la raison d'etre de la scission du 22/07).
   * Ajouter `allowed_tools` au statut aurait elargi cette surface en silence,
   * pour la commodite d'un ecran.
   *
   * Il rend AUSSI l'etat de la session en cours : un agent demarre tourne avec
   * les droits qu'il avait AU DEMARRAGE. Sans cette information, l'ecran
   * afficherait la valeur du disque et laisserait croire qu'elle s'applique.
   */
  "agent.droits.lire": ({ agent }) => {
    const meta = readAgentJson(agent);
    const entry = registry.get(agent);
    const enCours = entry?.child && entry.status !== STATUS.STOPPED;
    return {
      agent,
      allowed_tools: meta.allowed_tools ?? [],
      // Ce que la session VIVANTE utilise. `null` quand aucune ne tourne :
      // c'est une absence, pas une egalite.
      actifs: enCours ? (entry.droitsAuDemarrage ?? null) : null,
      session_en_cours: Boolean(enCours),
    };
  },

  // ---------- graphe de communication : les pairs d'un agent (C5) ----------
  //
  // LES PAIRS SONT UN DROIT (permission de communiquer ET reveiller), pas un
  // confort : verbe SEPARE, desktop-only par construction (les verbes RPC ne
  // sont pas exposes a la surface mobile HTTP, comme agent.droits), et TRACE a
  // chaque modif (garde-fou visibilite). L'ecriture est une arete canonique
  // unique : editer les pairs de A depuis l'ecran de A ouvre {A,B}, et B derive
  // le lien par voisins() - jamais 2 ecritures, jamais 2 verites.
  "agent.pairs.lire": ({ agent }) => {
    const dir = path.join(WORKSPACE, "agents", agent ?? "");
    if (!agent || !fs.existsSync(dir)) throw new Error(`agent inconnu: ${agent}`);
    // Les pairs DERIVES du graphe (voisins). C'est la meme source unique que
    // l'annuaire injecte et l'enforcement : pas de liste stockee a cote.
    return { agent, pairs: voisins(lireGraphe(WORKSPACE), agent) };
  },
  // GRAPHE COMPLET (lecture seule, page GRAPHE - lot 2, 08/09). Toutes les aretes
  // en UN read : lireGraphe rend deja la forme canonique dedupee, source unique.
  // On ne reconstruit PAS le graphe cote front a partir de agent.pairs.lire par
  // slug - ce serait N appels re-derivant voisins() puis dedupant la
  // bidirectionnalite a la main, exactement la forme "deux verites" que graphe.mjs
  // interdit (une arete stockee une fois, jamais deux listes qui se recopient).
  // L'ecran ne fait qu'AFFICHER ; l'edition de la topologie reste agent.pairs
  // (reglages). Le front rafraichit sur l'evenement graphe.modifie (emis par
  // agent.pairs), meme source de fraicheur que l'enforcement relu a chaque envoi.
  "graphe.lire": () => ({ aretes: lireGraphe(WORKSPACE).aretes }),
  "agent.pairs": ({ agent, origine = "bureau", pairs }) => {
    const dir = path.join(WORKSPACE, "agents", agent ?? "");
    if (!agent || !fs.existsSync(dir)) throw new Error(`agent inconnu: ${agent}`);
    if (!Array.isArray(pairs)) throw new Error("pairs doit etre un tableau de slugs d'agents");
    // Les pairs doivent etre des agents EXISTANTS (pas de saisie libre = pas de
    // reference morte). On refuse tout slug inconnu plutot que de poser une
    // arete vers un fantome.
    const inconnus = pairs.filter((p) => p !== agent && !fs.existsSync(path.join(WORKSPACE, "agents", p)));
    if (inconnus.length) throw new Error(`pair(s) inconnu(s) : ${inconnus.join(", ")}`);

    if (sabotaged("pairs-liste-par-agent")) {
      // FALSIFICATION : ecrire une liste PAR AGENT (dans agent.json) au lieu
      // d'une arete canonique. La lecture derive toujours de voisins(graphe),
      // donc le lien n'apparait ni chez B ni chez A -> le "sans 2e ecriture"
      // rougit. C'est la forme a deux verites que le graphe interdit.
      const meta = readAgentJson(agent);
      meta.pairs = [...new Set(pairs)].filter((p) => p !== agent);
      writeAgentJson(agent, meta);
    } else {
      definirPairs(WORKSPACE, agent, pairs);
    }

    const apres = voisins(lireGraphe(WORKSPACE), agent);
    // AUDIT : toute modification du graphe est tracee, avec son origine. C'est
    // le garde-fou visibilite de l'ordre. Sous "pairs-modif-sans-audit" on ne
    // l'emet plus -> la falsif rougit.
    if (!sabotaged("pairs-modif-sans-audit")) {
      write({ event: "graphe.modifie", params: { agent, pairs: apres, origine } });
      hub.audit?.({ event: "graphe-modifie", agent, pairs: apres, origine });
    }
    return { agent, pairs: apres };
  },

  "agent.update": ({ agent, slug, origine, ...champs }) => {
    // Le SLUG n'est jamais modifiable : nom du dossier sur le disque, identite
    // sur le bus, clef de toutes les references deja ecrites. On refuse
    // explicitement plutot que d'ignorer en silence.
    if (slug !== undefined && slug !== agent)
      throw new Error("le slug d'un agent ne peut pas etre modifie (nom du dossier et identite sur le bus)");
    const confort = {};
    const droits = {};
    const inconnus = {};
    for (const [k, v] of Object.entries(champs)) {
      if (!Object.hasOwn(CHAMPS_AGENT, k)) inconnus[k] = v;
      else (classeDuChamp(k) === "confort" ? confort : droits)[k] = v;
    }
    const refuses = [];
    if (Object.keys(confort).length)
      refuses.push(...majAgent(agent, confort, "confort", origine ?? "bureau").refuses);
    if (Object.keys(droits).length)
      refuses.push(...majAgent(agent, droits, "droits", origine ?? "bureau").refuses);
    // Un champ inconnu n'est ecrit par aucun des deux verbes ; on le REND a
    // l'appelant plutot que de l'avaler. Le bureau non plus n'a pas le droit
    // de croire qu'il a regle quelque chose de mort.
    if (Object.keys(inconnus).length)
      refuses.push(...trierChamps(inconnus, "confort").refuses);
    return { ...agentStatus(agent), refuses };
  },
  // Lecture / ecriture du CLAUDE.md REEL d'un agent (personnalite editable de
  // l'ecran de configuration). C'est bien le fichier que l'agent charge, pas
  // une copie d'interface.
  // ---------- vue mobile : ECOUTE EXPLICITE ----------
  // Faire ecouter un port sur le reseau local est une decision d'exposition,
  // pas un detail de cablage. Trois garde-fous, tous par DEFAUT :
  //   - demarrage MANUEL : rien n'ecoute au boot du superviseur ;
  //   - LOOPBACK seul : sans hote explicite, seule la machine peut joindre.
  //     Ouvrir au reseau local est un choix que l'appelant doit ecrire ;
  //   - port dedie 8792 (8790 = dev-bridge, 8791 = sentinelle).
  // La securite d'exposition ne doit jamais dependre d'un defaut permissif.
  // Capacites d'effort MESUREES aupres du SDK pour les modeles proposes par
  // l'ecran. L'interface s'en sert pour n'offrir le reglage que la ou il a un
  // effet - et pour dire clairement "ce modele ne gere pas le niveau de
  // reflexion" au lieu d'un curseur inerte. Si la mesure echoue, la reponse
  // porte `mesure: false` : l'interface saura qu'elle ne SAIT pas.
  "models.capabilities": ({ models }) => capacitesEffort(models ?? []),
  // Liste des modeles DISPONIBLES, mesuree aupres du SDK (meme sonde et meme
  // cache que les capacites d'effort). Le selecteur de l'ecran s'alimente
  // ICI : une table locale figee perime au prochain modele, en silence -
  // c'est comme ca que Fable 5 a manque a l'appel (spec du 22/07). En cas
  // d'echec, mesure:false - l'ecran dira qu'il ne sait pas, il ne retombera
  // JAMAIS en silence sur une liste locale.
  "models.list": listeModelesPourEcran,

  // ---------- appairage d'un telephone ----------
  // Le mecanisme existait et etait teste, mais n'etait appelable QUE depuis
  // les tests : aucune methode, aucun geste. Un telephone prenait donc 401
  // sur toute donnee, sans qu'aucun code ne puisse lui etre montre. Il
  // manquait le verbe, pas la donnee.
  //
  // Ouvrir un appairage REMPLACE le code precedent : il ne peut y avoir
  // qu'une intention d'appairage a la fois, sinon on ne saurait plus lequel
  // des codes affiches autorise quoi.
  "mobile.appairage.ouvrir": () => {
    ouvrirAppairage(WORKSPACE);
    // On rend l'ETAT, pas le retour brut : l'ecran doit afficher la meme
    // chose selon qu'il vient d'ouvrir ou qu'il relit plus tard.
    return etatAppairage(WORKSPACE);
  },
  // Relecture : c'est ainsi que l'ecran apprend qu'un code a expire ou
  // qu'un telephone vient de s'appairer. Un code mort n'est jamais rendu.
  "mobile.appairage.etat": () => etatAppairage(WORKSPACE),
  // SECOND NIVEAU, accorde et retire depuis le BUREAU uniquement. Le
  // telephone ne peut pas s'auto-promouvoir : ces deux verbes ne sont pas au
  // manifeste mobile, donc aucune route n'y mene.
  "mobile.agir.accorder": ({ id, duree, permanent }) =>
    accorderAgir(WORKSPACE, id, {
      ...(duree ? { duree } : {}),
      ...(permanent ? { permanent: true } : {}),
    }),
  "mobile.agir.retirer": ({ id }) => retirerAgir(WORKSPACE, id),
  // Detection tailnet, MESUREE et re-mesuree a chaque appel (jamais mise en
  // cache). Le bureau s'en sert pour savoir s'il PEUT proposer l'acces
  // distant, et pour afficher l'URL a composer sur le telephone.
  "mobile.tailnet": () => detecterTailnet(),
  // COMPOSE REELLEMENT l'adresse distante et rapporte ce qui revient.
  //
  // Verbe distinct de `mobile.tailnet`, et il le reste : la detection est pure
  // et gratuite, la sonde ouvre une connexion. Les fondre ferait payer un
  // aller-retour reseau a chaque lecture d'etat, et surtout ferait dependre une
  // mesure honnete (Tailscale tourne) d'une mesure qui peut expirer.
  //
  // Trois etats rendus, jamais deux : un delai depasse est une IGNORANCE, pas
  // un verdict negatif.
  "mobile.joignable": async () => {
    const det = detecterTailnet();
    const port_effectif = serveurMobile?.address()?.port ?? null;
    return sonderJoignable({ ipv4: det.ipv4, port: port_effectif });
  },
  "mobile.start": ({ port, host }) => demarrerMobile({ port, host }),
  "mobile.stop": () => arreterMobile(),
  "mobile.status": () => etatMobile(),
  // ---- Notes de l'accueil (lot 2). Store local WORKSPACE/notes.json. Chaque
  // mutation reemet la liste complete en push (notes.changed) : l'ecran = le
  // disque, reemis a chaque ecriture. Le mode Evenement (lot 3) n'entre pas ici.
  "notes.list": () => lireNotes(WORKSPACE),
  "notes.add": ({ texte }) => {
    const note = ajouterNote(WORKSPACE, texte);
    write({ event: "notes.changed", params: { notes: lireNotes(WORKSPACE) } });
    return note;
  },
  "notes.toggle": ({ id }) => {
    const note = basculerNote(WORKSPACE, id);
    write({ event: "notes.changed", params: { notes: lireNotes(WORKSPACE) } });
    return note;
  },
  "notes.remove": ({ id }) => {
    const retiree = retirerNote(WORKSPACE, id);
    write({ event: "notes.changed", params: { notes: lireNotes(WORKSPACE) } });
    return retiree;
  },
  // ---- Agenda Google (lot 3). OAuth desktop loopback + PKCE, scope calendar.events.
  // Le FRONT ouvre l'URL de consentement (openUrl) ; le loopback (WSL) capte le code,
  // echange, stocke le refresh_token (jamais emis) et pousse agenda.changed.
  "agenda.status": () => agendaStatut(WORKSPACE),
  "agenda.events": async () => {
    const st = agendaStatut(WORKSPACE);
    if (st.etat !== "connected") return { etat: st.etat, events: [] };
    try {
      return { etat: "connected", events: await evenementsDuJour(WORKSPACE) };
    } catch (e) {
      return {
        etat: e.code === "needs-auth" ? "needs-auth" : "erreur",
        events: [],
        message: String(e?.message ?? e),
      };
    }
  },
  "agenda.connect": async () => {
    const client = lireClientOAuth();
    if (!client) return { erreur: "client OAuth absent (~/.berlioz-secrets/client_oauth_berlioz.json)" };
    const { verifier, challenge } = genererPkce();
    const state = randomUUID();
    // Retour sur le pont 8790 (deja joignable depuis Windows), PAS un port ephemere
    // WSL : le forwarding dynamique est casse ici (reference_wsl2_dynamic_port_forwarding_broken).
    const redirectUri = `http://127.0.0.1:${OAUTH_PORT}/oauth-callback`;
    // Capteur en attente, DEUX sorties (oauthCallback OU minuteur) pour ne jamais
    // laisser un etat pendre. state = garde CSRF : le retour doit le presenter.
    const precedent = oauthEnAttente.get(state);
    if (precedent) clearTimeout(precedent.minuteur);
    const minuteur = setTimeout(() => {
      if (oauthEnAttente.delete(state)) {
        write({ event: "agenda.changed", params: { etat: "erreur", message: "consentement expire (pas de retour)" } });
      }
    }, 180_000);
    oauthEnAttente.set(state, { verifier, redirectUri, client, minuteur });
    return {
      url: construireUrlConsentement({
        authUri: client.auth_uri,
        clientId: client.client_id,
        redirectUri,
        challenge,
        state,
      }),
    };
  },
  // Retour OAuth : appele par la route /oauth-callback du pont (dev-bridge -> stdin).
  // Notification sans id ; la reponse est ignoree cote front, c'est le push
  // agenda.changed qui rafraichit l'ecran (agenda + gmail, connexion partagee).
  "agenda.oauthCallback": async ({ code, state, erreur }) => {
    const p = state != null ? oauthEnAttente.get(state) : null;
    // state inconnu / expire / non concordant -> on IGNORE : jamais un faux
    // "connecte" (garde CSRF + un retour perime ne connecte rien).
    if (!p) return { ok: false, ignore: true };
    clearTimeout(p.minuteur);
    oauthEnAttente.delete(state);
    if (erreur) {
      write({ event: "agenda.changed", params: { etat: "erreur", message: `consentement refuse: ${erreur}` } });
      return { ok: false };
    }
    if (!code) {
      write({ event: "agenda.changed", params: { etat: "erreur", message: "retour sans code" } });
      return { ok: false };
    }
    try {
      const t = await echangerCode({
        tokenUri: p.client.token_uri,
        clientId: p.client.client_id,
        clientSecret: p.client.client_secret,
        code,
        verifier: p.verifier,
        redirectUri: p.redirectUri,
      });
      if (!t.refresh_token) throw new Error("pas de refresh_token (reconsentement requis)");
      ecrireIdentifiants(WORKSPACE, {
        refresh_token: t.refresh_token,
        access_token: t.access_token,
        expiry: Date.now() + (t.expires_in ?? 3600) * 1000,
      });
      write({ event: "agenda.changed", params: { etat: "connected" } });
      return { ok: true };
    } catch (e) {
      write({ event: "agenda.changed", params: { etat: "erreur", message: String(e?.message ?? e) } });
      return { ok: false };
    }
  },
  "agenda.create": async ({ intitule, date, heure }) => {
    const r = await creerEvenement(WORKSPACE, { intitule, date, heure });
    write({ event: "agenda.changed", params: { etat: agendaStatut(WORKSPACE).etat } });
    return r;
  },
  "agenda.disconnect": () => {
    effacerIdentifiants(WORKSPACE);
    write({ event: "agenda.changed", params: { etat: "absent" } });
    return { etat: "absent" };
  },
  // ---- Gmail (lot 4). Lecture SEULE, MEME connexion OAuth que l'agenda (statut
  // partage) : le bloc Emails suit agenda.changed pour se rafraichir.
  "gmail.list": async () => {
    const st = agendaStatut(WORKSPACE);
    if (st.etat !== "connected") return { etat: st.etat, mails: [], nonLus: 0 };
    try {
      const r = await derniersMails(WORKSPACE);
      return { etat: "connected", ...r };
    } catch (e) {
      return {
        etat: e.code === "needs-auth" ? "needs-auth" : "erreur",
        mails: [],
        nonLus: 0,
        message: String(e?.message ?? e),
      };
    }
  },
  "agent.claude_md": ({ agent }) => {
    const f = claudeMdPath(agent);
    return {
      agent,
      path: f,
      // Un agent cree sans CLAUDE.md n'est pas une erreur : le fichier est
      // simplement absent, et on le DIT au lieu de renvoyer du vide muet.
      exists: fs.existsSync(f),
      text: fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "",
    };
  },
  // PRISE D'EFFET : MESUREE le 21/07, pas supposee. Protocole : agent
  // demarre, fait absent du fichier (reponse "AUCUN"), ecriture EN VOL d'un
  // fait inedit, meme question dans la MEME session -> toujours "AUCUN" ;
  // apres arret/relance -> le fait est connu. Le fait choisi n'existait nulle
  // part avant l'ecriture, donc l'agent ne pouvait pas le repeter de memoire
  // de conversation : la mesure n'est pas confondue.
  //
  // VERDICT : le CLAUDE.md est relu A LA SESSION SUIVANTE, jamais a chaud.
  // `effet` le dit a l'interface, qui doit l'afficher apres sauvegarde. Une
  // ecriture dont l'effet est differe sans le dire serait un mensonge de plus.
  "agent.claude_md.write": ({ agent, text }) => {
    if (typeof text !== "string") throw new Error("texte requis");
    const f = claudeMdPath(agent);
    fs.writeFileSync(f, text);
    const entry = registry.get(agent);
    const tourne = Boolean(entry) && entry.status !== STATUS.STOPPED;
    return {
      agent,
      path: f,
      bytes: Buffer.byteLength(text),
      effet: "prochain-demarrage",
      // Vrai seulement si l'agent tourne : sinon la prochaine session est
      // aussi la premiere, et il n'y a rien a signaler a l'utilisateur.
      redemarrage_requis: tourne,
    };
  },
  "agent.start": ({ agent }) => startAgent(agent),
  "agent.stop": ({ agent }) => stopAgent(agent),
  // ENDORMIR MAINTENANT (C4). Distinct d'agent.stop : un agent ENDORMI se
  // reveille sur un message entrant (il entre dans `suspendus`, son etat est
  // persiste) ; un agent ARRETE reste arrete. C'est toute la difference, et
  // c'est ce que le bouton doit produire. N'a de sens que sur un agent vivant :
  // sur un arrete on le DIT (suspendu:false) plutot que de pretendre avoir agi.
  "agent.suspend": ({ agent }) => {
    const dir = path.join(WORKSPACE, "agents", agent ?? "");
    if (!agent || !fs.existsSync(dir)) throw new Error(`agent inconnu: ${agent}`);
    const entry = registry.get(agent);
    if (!entry || !entry.child || entry.status === STATUS.STOPPED) {
      return { agent, suspendu: false, raison: "agent deja arrete" };
    }
    // FALSIFICATION : sous "endormir-fait-stop", on fait un stop SIMPLE - l'agent
    // s'arrete mais n'entre pas dans suspendus et n'est pas marque endormi, donc
    // il ne se reveille plus sur message. Le vecteur "endormir puis reveil" rougit.
    if (sabotaged("endormir-fait-stop")) {
      stopAgent(agent);
    } else {
      suspendAgent(agent, "manuel");
    }
    // AUDIT (visibilite) : un endormissement MANUEL est un geste humain, il
    // laisse une trace, comme les modifs du graphe (C5). L'evenement agent.suspendu
    // (raison "manuel") est deja emis par suspendAgent ; on double d'un audit hub
    // pour la memoire persistante du fil.
    hub.audit?.({ event: "agent-endormi-manuel", agent });
    return { agent, suspendu: true };
  },
  "agent.status": ({ agent }) => agentStatus(agent),
  "agent.list": () => {
    const dir = path.join(WORKSPACE, "agents");
    return fs.readdirSync(dir).map((slug) => agentStatus(slug));
  },
  "chat.send": ({ agent, text }) => chatSend(agent, text),
  // Commandes CC natives (Lot 0) : vide le fil de l'agent (/clear natif) PUIS le
  // relance. Sequence + falsif dans clearAndReboot. L'UI (L1) et Telegram (L2)
  // passent par cette meme porte.
  "agent.clear-reboot": ({ agent }) => clearAndReboot(agent),
  /**
   * LA PORTE DE L'ORDRE, entree du poste. Cf. `dispatcherOrdre`.
   *
   * L'emetteur vaut POSTE_SLUG et non un agent : c'est l'humain devant
   * l'application qui commande. Ecrire "jarvis" ici serait une devinette sur
   * qui tient le clavier, du meme genre que celles que la regle d'etancheite
   * interdit sur le projet.
   */
  "order.dispatch": (params) => dispatcherOrdre(POSTE_SLUG, params, "rpc"),
  "bus.publish": ({ envelope }) => {
    // L'ORDRE A SA PORTE, celle-ci n'est plus la sienne (lot 1, 01/08).
    // Meme forme que le refus HUB_ONLY ci-dessous : meme audit, meme famille
    // d'evenement `security.*`. Le levier order-publish-libre rouvre ce
    // passage - c'est ce qui permet au vecteur de prouver qu'il sait le voir.
    if (DISPATCH_ONLY_TYPES.includes(envelope.type) && !sabotaged("order-publish-libre")) {
      refuserOrdreBrut({ source: "rpc", payload: envelope.payload ?? {} });
      throw new Error(
        `type ${envelope.type} reserve a order.dispatch : pose brute refusee`
      );
    }
    // Defense en profondeur (A6) : meme par le canal RPC, on ne fabrique pas
    // une decision d'approbation. Seul le publisher interne le peut.
    if (HUB_ONLY_TYPES.includes(envelope.type)) {
      hub.audit({
        event: "forged-approval-rejected",
        source: "rpc",
        payload: envelope.payload ?? {},
      });
      write({
        event: "security.forged-approval",
        params: {
          source: "rpc",
          message: `type ${envelope.type} reserve au hub (publisher interne)`,
        },
      });
      throw new Error(
        `type ${envelope.type} reserve au hub : emission refusee`
      );
    }
    const full = makeEnvelope({
      from: envelope.from,
      to: envelope.to,
      type: envelope.type,
      payload: envelope.payload,
      replyTo: envelope.reply_to ?? null,
      id: envelope.id,
      ts: envelope.ts,
    });
    return { id: bus.publish(full) };
  },
  // ---------- MCP par agent ----------
  //
  // DEUX VERBES, PAS UN. Montrer et valider sont deux gestes distincts, et le
  // second cite ce que le premier a rendu : sans cela on validerait un fichier
  // au lieu de valider ce qu'un humain a eu sous les yeux.
  //
  // Ces verbes ne passent NI par `agent.update` (confort) NI par le verbe de
  // droits : un serveur MCP execute une commande, donc il n'est pas atteignable
  // depuis le telephone. Le mobile "agir" sert a decider dans le fil du
  // travail, pas a elargir la surface d'execution d'un agent.
  "agent.mcp.etat": ({ slug }) => {
    const dir = path.join(WORKSPACE, "agents", slug);
    const magasin = lireMcp(dir);
    const montage = serveursAMonter(dir);
    return {
      slug,
      declares: magasin.declares ?? {},
      valides: magasin.valides ?? [],
      valide_le: magasin.valide_le ?? null,
      // L'empreinte de CE QUI EST MONTRE : c'est elle que la validation devra
      // citer. Elle vaut null quand il n'y a rien - une empreinte de rien
      // serait la meme pour tous les agents.
      empreinte: empreinteMcp(magasin.declares ?? {}),
      etat: montage.etat,
      raison: montage.raison,
      monte: Object.keys(montage.serveurs),
      // PROVIDERS des serveurs declares, pour le groupement de l'ecran
      // Reglages. Joint ICI et pas dans l'interface : le mapping est une
      // donnee du moteur (providers.mjs), et l'interface n'a pas a savoir
      // comment on attribue.
      //
      // La table est OUVERTE, contrairement aux catalogues connecteurs et
      // plugins : un serveur MCP vient du mcp.json de l'agent, qu'un import
      // remplit librement. Un nom inconnu rend donc "non-attribue", jamais
      // undefined - l'ecran a toujours un groupe ou le ranger.
      providers: Object.fromEntries(
        Object.keys(magasin.declares ?? {}).map((nom) => [nom, providerDeMcp(nom)]),
      ),
    };
  },

  // ---------- CONNECTEURS claude.ai PAR AGENT (2.12 UI) ----------
  // Le catalogue (defs) + le statut GLOBAL (une sonde, pas une session par
  // agent) + les attributions par agent (donnee editable). L'UI joint les trois.
  "connecteurs.catalogue": () => ({ catalogue: CATALOGUE_CONNECTEURS }),

  // Le registre des providers : id -> nom affichable. L'interface recoit des
  // ids de provider dans les trois listes (connecteurs, plugins, MCP) et doit
  // pouvoir les nommer sans redupliquer la table - un second exemplaire dans
  // le front derivait au premier arbitrage.
  "providers.catalogue": () => ({
    providers: Object.fromEntries(
      Object.entries(PROVIDERS).map(([id, def]) => [id, { nom: def.nom }]),
    ),
  }),

  "connecteurs.statut": async ({ force, attendre } = {}) =>
    statutConnecteurs({ force: !!force, attendre: !!attendre }),

  // Les connecteurs d'UN agent : ses attributions + le catalogue + le statut
  // global joint. `chargement:true` tant que la 1re sonde chauffe (cold-start
  // >30s) - l'UI affiche CHARGEMENT, jamais "aucun".
  "agent.connecteurs": async ({ slug, attendre } = {}) => {
    const attribues = connecteursDe(slug) ?? [];
    const statut = await statutConnecteurs({ attendre: !!attendre });
    return { slug, attribues, catalogue: CATALOGUE_CONNECTEURS, statut };
  },

  // Ajout/retrait : ecrit la donnee editable. L'effet est au PROCHAIN montage
  // de l'agent (le settings.json est ecrit au demarrage), comme claude_md.write.
  "agent.connecteurs.ajouter": ({ slug, connecteur }) => {
    const attribues = ecrireAttribution(slug, connecteur, true);
    write({ event: "connecteurs.change", params: { slug } });
    return { slug, attribues, redemarrage_requis: true };
  },
  "agent.connecteurs.retirer": ({ slug, connecteur }) => {
    const attribues = ecrireAttribution(slug, connecteur, false);
    write({ event: "connecteurs.change", params: { slug } });
    return { slug, attribues, redemarrage_requis: true };
  },

  // ---------- PLUGINS ET SKILLS PAR AGENT (2.7 UI) ----------
  // Le catalogue plugins + les attributions par agent + le statut RÉSOLU (le
  // plugin est-il présent dans le cache, donc chargeable). Un plugin ASSIGNÉ se
  // charge au PROCHAIN démarrage de l'agent (options.plugins au montage).
  "plugins.catalogue": () => ({
    catalogue: Object.fromEntries(
      Object.entries(CATALOGUE_PLUGINS).map(([id, def]) => [
        id,
        { nom: def.nom, note: def.note ?? "", provider: def.provider, resolu: cheminPlugin(id) !== null },
      ])
    ),
  }),

  "agent.plugins": ({ slug } = {}) => {
    const { plugins, disableBundled, skillsOff } = pluginsSkillsDe(slug);
    const catalogue = Object.fromEntries(
      Object.entries(CATALOGUE_PLUGINS).map(([id, def]) => [
        id,
        { nom: def.nom, note: def.note ?? "", provider: def.provider, resolu: cheminPlugin(id) !== null },
      ])
    );
    return { slug, attribues: plugins, catalogue, disableBundled, skillsOff };
  },

  // Effet au PROCHAIN montage (options.plugins lu au démarrage), comme claude_md.
  "agent.plugins.ajouter": ({ slug, plugin }) => {
    const { plugins } = pluginsSkillsDe(slug);
    const nouveau = plugins.includes(plugin) ? plugins : [...plugins, plugin];
    const r = ecrireAttributionSp(slug, { plugins: nouveau });
    write({ event: "plugins.change", params: { slug } });
    return { slug, attribues: r.plugins, redemarrage_requis: true };
  },
  "agent.plugins.retirer": ({ slug, plugin }) => {
    const { plugins } = pluginsSkillsDe(slug);
    const r = ecrireAttributionSp(slug, { plugins: plugins.filter((p) => p !== plugin) });
    write({ event: "plugins.change", params: { slug } });
    return { slug, attribues: r.plugins, redemarrage_requis: true };
  },

  // Réglage fin des skills : bundled on/off + liste OFF explicite.
  "agent.skills.ecrire": ({ slug, disableBundled, skillsOff }) => {
    const r = ecrireAttributionSp(slug, { disableBundled, skillsOff });
    write({ event: "plugins.change", params: { slug } });
    return { slug, disableBundled: r.disableBundled, skillsOff: r.skillsOff, redemarrage_requis: true };
  },

  "agent.mcp.valider": ({ slug, empreinte }) => {
    const dir = path.join(WORKSPACE, "agents", slug);
    const r = validerMcp(dir, { empreinte_vue: empreinte ?? null });
    if (!r.ok) {
      // Un refus MOTIVE, jamais silencieux : l'appelant doit pouvoir
      // distinguer "declaration changee depuis l'affichage" de "rien a
      // valider".
      write({ event: "mcp.validation-refusee", params: { agent: slug, raison: r.raison } });
      throw new Error(r.raison);
    }
    write({
      event: "mcp.valide",
      params: { agent: slug, serveurs: r.valides, empreinte: r.empreinte },
    });
    // Le montage suivant les prendra : une session DEJA ouverte garde la
    // surface avec laquelle elle a demarre. On le dit plutot que de laisser
    // croire a un effet immediat.
    return { ...r, actif_au_prochain_demarrage: true };
  },
  // Inventaire seul : aucune ecriture nulle part. A montrer AVANT d'importer.
  "import.scan": ({ source }) => {
    const src = readOnlySource(source);
    const inv = inventory(src);
    return { inventory: inv, report: formatReport(inv) };
  },
  "import.setup": ({ source, slug, mode, dry_run }) => {
    const result = importSetup({
      sourceDir: source,
      slug,
      mode: mode ?? "copy",
      workspaceDir: WORKSPACE,
      dryRun: dry_run ?? false,
      emit: (evt, params) => write({ event: evt, params }),
    });
    if (result.imported) {
      bus.register(slug, { kind: "agent", dir: result.agent_dir });
      write({ event: "import.done", params: { slug, mode: result.mode } });
    }
    return result;
  },
  // ---------- intendance : importer et creer un projet, par un agent ----------
  //
  // Les deux verbes font la MEME chose a une consigne pres : ils s'assurent
  // que l'intendant existe, le demarrent, ouvrent une operation, et lui
  // envoient sa consigne. Ils rendent la main TOUT DE SUITE - l'operation dure
  // le tour de l'agent, et c'est l'ecran qui la suit.
  "intendance.importer": async ({ source }) => lancerIntendance("import", source, consigneImport(source)),
  "intendance.creer": async ({ nom, but, dossiers }) =>
    lancerIntendance("creation", nom, consigneCreation({ nom, but, dossiers: dossiers ?? [] })),
  // CREATION D'AGENT PAR L'INTENDANT (brique 1 : creation intelligente).
  //
  // Ce verbe n'OUVRE que la generation : il ensure/demarre l'intendant, ouvre
  // une operation "creation-agent" et lui envoie la consigne de redaction. Il
  // rend la main tout de suite - le brouillon arrive par l'evenement
  // intendance.brouillon, l'ecran le suit. La CREATION reelle reste agent.create,
  // APRES la validation de l'utilisateur : rien sur disque avant (G1).
  //
  // Le slug est l'identite CIBLE de l'agent a creer, saisie a l'ecran (derivee du
  // nom). On le valide ici, comme agent.create, et on le memorise : l'intendant
  // ne le connait pas et n'en a pas besoin pour rediger.
  "agent.brouiller": async ({ nom, role, slug, outils, lien, image }) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? ""))
      throw new Error(`slug invalide: ${slug}`);
    // Image deposee (brique 4) : bloc image joint a la consigne. On ne garde que
    // ce qui a une forme valide (media_type image + data) ; sinon on ignore.
    const img =
      image && typeof image.data === "string" && /^image\//.test(String(image.media_type ?? ""))
        ? { media_type: String(image.media_type), data: String(image.data) }
        : null;
    const r = await lancerIntendance(
      "creation-agent",
      nom ?? slug,
      consigneBrouillonAgent({
        nom: nom ?? slug,
        role: role ?? "",
        outils: outils ?? "",
        // Lien depose par l'utilisateur (brique 4) : contexte a WebFetch. Vide si
        // rien depose. WebFetch est deja pre-approuve pour l'intendant (brique 2).
        lien: String(lien ?? "").trim(),
        // Image deposee (brique 4) : elle est jointe en bloc a ce meme message,
        // la consigne dit a l'intendant de la regarder.
        avecImage: !!img,
        // Le catalogue des outils de la maison, injecte : l'intendant recommande
        // depuis lui (brique 2), il ne lit aucun fichier.
        catalogue: catalogueOutils(),
      }),
      img,
    );
    brouillonEnCours = { slug, nom: nom ?? slug, role: role ?? "" };
    return { ...r, suivre: "intendance.brouillon" };
  },
  "intendance.operations": () => listerOperations(WORKSPACE),
  "intendance.operation": ({ id }) => lireOperation(WORKSPACE, id),
  "intendance.en-cours": () => operationEnCours(WORKSPACE),

  // ---------- tableau de bord projet ----------
  "project.create": ({ slug, name, repos, links, description, racine }) =>
    ensureProject(WORKSPACE, slug, { name, repos, links, description, racine }),
  // LES LIENS UTILES DU PROJET : ce verbe REMPLACE la liste, il ne la fusionne pas.
  //
  // POURQUOI UN VERBE A LUI, et pas `project.create` avec un `links`. La forme
  // heritee etait une map, et `ensureProject` la FUSIONNE : aucune valeur passee
  // n'y retirait une cle, donc « supprimer un lien » etait inexprimable par ce
  // chemin. Le tableau porte la liste entiere a chaque ecriture ; ce qui n'y est
  // plus est retire. Deux semantiques dans un meme verbe se seraient confondues
  // au premier appel.
  //
  // L'ADRESSE EST REVALIDEE ICI, cote moteur, et pas seulement dans le
  // formulaire. Le bureau n'est pas le seul emetteur - ce verbe est appelable par
  // le pont - et une garde qui ne vit que dans l'ecran est une garde qu'on
  // contourne en n'utilisant pas l'ecran.
  //
  // UNE ECRITURE REFUSEE ECHOUE EN NOMMANT SON LIEN, elle ne s'ecrit pas a vide.
  // Vider l'adresse aurait perdu ce que Matteo a tape sans rien lui dire, et il
  // aurait retrouve un champ blanc sans savoir pourquoi. C'est le seul endroit ou
  // le refus DOIT etre bruyant : a la LECTURE (aggregate), un lien deja sur le
  // disque garde au contraire sa ligne avec `refus`, parce qu'il n'y a alors
  // personne devant l'ecran a qui repondre.
  "project.links.set": ({ slug, links }) => {
    if (!Array.isArray(links)) throw new Error("links doit etre un tableau [{label, url}]");
    const propres = normaliserLiens(links, {
      urlBrute: sabotaged("liens-url-brute"),
      schemaNonFiltre: sabotaged("liens-schema-non-filtre"),
    });
    const refuse = propres.find((l) => l.refus);
    if (refuse)
      throw new Error(
        `adresse refusee pour « ${refuse.label || "(sans libellé)"} » : seuls http et https sont acceptés`
      );
    const aEcrire = propres.map(({ label, url, genre }) =>
      genre ? { label, url, genre } : { label, url }
    );
    ensureProject(WORKSPACE, slug, { links: aEcrire });
    write({ event: "project.changed", params: { slug } });
    return { links: aEcrire };
  },
  "project.list": () => listProjects(WORKSPACE),
  // LA RACINE A SCANNER (chantier reflet-du-dossier). La saisir vide ("") remet
  // le defaut (repos[0]) ; une chaine non vide la fixe. On notifie la vue :
  // changer la racine change les assets affiches.
  "project.racine": ({ slug, racine }) => {
    const p = ensureProject(WORKSPACE, slug, { racine: racine ?? "" });
    write({ event: "project.changed", params: { slug } });
    return { racine: racineProjet(p) };
  },
  // digest.json est un CACHE PUR : on le reconstruit toujours, on l'ecrit
  // ensuite. Le supprimer ne perd donc rien (vecteur D4).
  "project.digest": ({ slug, refresh, with_gh }) => {
    // sabotage digest-stale-cache : sert le cache tel quel. Le digest cesse
    // alors d'etre un cache PUR (une suppression perdrait de l'information,
    // et un cache perime mentirait).
    const cacheFile = path.join(projectDir(WORKSPACE, slug), "digest.json");
    if (sabotaged("digest-stale-cache") && fs.existsSync(cacheFile)) {
      return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
    }
    const digest = buildDigest(WORKSPACE, slug, { withGh: with_gh ?? false });
    fs.writeFileSync(
      path.join(projectDir(WORKSPACE, slug), "digest.json"),
      JSON.stringify(digest, null, 2) + "\n"
    );
    return digest;
  },
  "project.unclassified": () => unclassified(WORKSPACE),
  /**
   * CE QUE L'AGREGATION A JETE. Verbe DISTINCT de `project.unclassified` parce
   * que la nature est distincte : l'un porte des ordres sans projet, l'autre des
   * enveloppes sans ordre. Un verbe unique aurait fondu les deux dans la meme
   * liste a l'ecran, ce que ce depot refuse ailleurs.
   */
  "order.rejets": () => retoursRejetes(WORKSPACE),
  // LES ASSETS SONT LE REFLET DU DOSSIER (chantier 27/08). On SCANNE la racine et
  // on rend les documents references en place - plus d'attache manuelle, plus de
  // magasin cure (assets.jsonl abandonne). L'attache manuelle et la voie agent
  // (project.asset.attach) ont ete retirees avec leurs consignes : le dossier EST
  // la source, la remplir a la main serait redire ce que le scan lit deja.
  "project.assets": ({ slug }) => scanAssets(racineProjet(readProject(WORKSPACE, slug))),
  // Apercu d'un asset pour la vignette du tableau de bord. Liste blanche = ce que
  // le scan surface (scan.estAssetScanne), verifie point par point, jamais par
  // prefixe de dossier.
  "project.asset.preview": ({ slug, path: assetPath }) =>
    previewAsset(WORKSPACE, slug, assetPath),
  // Lecture PLEIN-TEXTE (lot 1a vue Document) : contenu complet, lecture seule,
  // memes gardes que l'apercu. L'apercu et son plafond 2000 restent intacts.
  "project.asset.read": ({ slug, path: assetPath }) =>
    readAsset(WORKSPACE, slug, assetPath),
  // APERCU LEGER plein-ecran (ordre 2026-09-10-1435) : texte complet pour les
  // types texte, TEXTE EXTRAIT pour docx/pptx/xlsx. Assume de n'etre pas fidele.
  // Ne rend AUCUN hash : rien de ce qu'il produit ne peut repartir en ecriture
  // (cf. l'en-tete de projects/apercu.mjs, corruption silencieuse du .docx).
  "project.asset.apercu": ({ slug, path: assetPath }) =>
    apercuLegerAsset(WORKSPACE, slug, assetPath),
  // OCTETS bornes (pdf, images en grand). Meme garde, plafond propre, pas de hash.
  "project.asset.bytes": ({ slug, path: assetPath }) =>
    bytesAsset(WORKSPACE, slug, assetPath),
  // OUVRE l'asset dans l'application du systeme. C'est LE MOTEUR qui ouvre
  // depuis le 10/09 (arbitrage Jarvis, ordre 2026-09-10-1908) : le scope du
  // plugin Tauri ne sait pas exprimer « les racines de projets » et refusait les
  // chemins UNC de WSL en silence. La borne est ici `estAssetScanne`, donc les
  // racines REELLES, et le chemin ne touche jamais une ligne de commande.
  "project.asset.open": ({ slug, path: assetPath }) =>
    ouvrirAssetNatif(WORKSPACE, slug, assetPath),
  // ECRITURE plein-texte (lot 2a). Meme garde que read (estAssetScanne) + conflit
  // baseHash + atomicite temp+rename (projects/write.mjs). Le verbe N'EMET PAS
  // l'evenement : le systeme de fichiers est la seule verite, c'est le watcher qui
  // l'emettra ; on memorise juste l'empreinte ecrite pour qu'il l'etiquette "berlioz".
  "project.asset.write": ({ slug, path: assetPath, text, baseHash }) => {
    const r = writeAsset(WORKSPACE, slug, assetPath, text, baseHash);
    if (r.ok) berliozWrites.set(path.resolve(String(assetPath ?? "")), r.hash);
    return r;
  },
  // SOUSCRIPTION a la surveillance du DOCUMENT ouvert (lot 2a). UN seul watcher a
  // la fois (arm remplace le precedent). Surveille le DOSSIER du document en
  // NON-recursif (mesure du 06/09 : le recursif meurt apres un temp+rename, or
  // l'ecriture Berlioz EST un temp+rename ; le non-recursif survit). Libere par
  // on:false ET par la deconnexion du client (le pont de dev envoie on:false a
  // ws.close ; en Tauri l'arret du process ferme le watcher).
  "project.asset.watch": ({ slug, path: assetPath, on }) => {
    if (on === false) {
      assetWatcher.disarm();
      return { ok: true, armed: false };
    }
    const res = assetWatcher.arm(WORKSPACE, slug, assetPath);
    return { ...res, armed: assetWatcher.armed() };
  },
  "project.decision": ({ slug, title, rationale, by, provenance }) => {
    if (!title || !String(title).trim()) throw new Error("titre de decision requis");
    const entry = {
      id: `${Date.now()}`,
      title,
      rationale: rationale ?? null,
      by: by ?? "agent",
      at: new Date().toISOString(),
      // provenance "importee" = section avant-Roster d'un projet adopte ;
      // absente = decision native. Meme etiquette que les assets, meme
      // levier de falsification.
      ...provenanceEntry(provenance),
    };
    appendJsonl(path.join(projectDir(WORKSPACE, slug), "decisions.jsonl"), entry);
    return entry;
  },
  // TOUS les ordres, toutes provenances. L'accueil et la matrice raisonnent
  // sur la flotte : "qu'est-ce qui est bloque" ne se pose pas projet par
  // projet quand on ouvre l'application le matin.
  "order.list": () => tousLesOrdres(WORKSPACE),
  // La projection vivante du planning : une ligne par agent qui a pousse son
  // instantane. Derivee du magasin, jamais persistee (Lot A). Le croisement
  // avec les ordres et les colonnes automatiques arrive au Lot D.
  "planning.projection": () => projeterPlanning(magasinPlanning),

  // ---------- chantiers : LE GESTE QUI MANQUAIT ----------
  //
  // `chantiers.json` existait dans le modele projet, et `aggregate.mjs`
  // calculait deja "chantier sans ordre". Mais AUCUN verbe ne permettait d'en
  // inscrire un : le fichier avait un lecteur et zero ecrivain. C'est le meme
  // motif que `decisions.jsonl` le 22/07, qui consignait dans le vide, en
  // miroir. Une colonne Backlog sans ce geste aurait ete mort-nee.
  //
  // Un chantier est du GROS GRAIN saisi par l'humain : ce qu'on a decide de
  // faire, avant qu'un ordre existe. C'est la memoire du plan de la journee.
  "project.chantier": ({ slug, title }) => {
    if (!title || !String(title).trim()) throw new Error("titre de chantier requis");
    const fichier = path.join(projectDir(WORKSPACE, slug), "chantiers.json");
    const lu = fs.existsSync(fichier)
      ? JSON.parse(fs.readFileSync(fichier, "utf8"))
      : { chantiers: [] };
    const entry = {
      id: `ch-${Date.now()}`,
      title: String(title).trim(),
      at: new Date().toISOString(),
    };
    lu.chantiers = [...(lu.chantiers ?? []), entry];
    fs.writeFileSync(fichier, JSON.stringify(lu, null, 2) + "\n");
    write({ event: "project.changed", params: { slug } });
    return entry;
  },
  "project.chantier.retirer": ({ slug, id }) => {
    const fichier = path.join(projectDir(WORKSPACE, slug), "chantiers.json");
    if (!fs.existsSync(fichier)) return { retire: false };
    const lu = JSON.parse(fs.readFileSync(fichier, "utf8"));
    const avant = (lu.chantiers ?? []).length;
    lu.chantiers = (lu.chantiers ?? []).filter((c) => c.id !== id);
    fs.writeFileSync(fichier, JSON.stringify(lu, null, 2) + "\n");
    write({ event: "project.changed", params: { slug } });
    // On DIT si le retrait a eu lieu : un geste qui declare avoir agi sans
    // avoir rien change est le motif de la revocation de facade (22/07).
    return { retire: lu.chantiers.length < avant };
  },

  // ---------- cloture d'un ordre : UN GESTE HUMAIN, PAS UNE MESURE ----------
  //
  // Le moteur sait qu'un agent a LIVRE (`order-done` sur le bus). Il ne sait
  // pas, et ne peut pas savoir, que l'humain a REGARDE, integre, et considere
  // l'affaire finie. Ces deux faits ne sont pas le meme et les fondre ferait
  // disparaitre le second : un ordre livre resterait indefiniment dans la
  // colonne "livre", ou pire, une cloture serait deduite du temps ecoule.
  //
  // La cloture vit donc a part, dans `clotures.jsonl` du workspace, en
  // append-only. Elle ne modifie AUCUNE enveloppe du bus : le bus est le
  // journal de ce que les agents ont fait, pas de ce que l'humain en pense.
  //
  // DEUX EXIGENCES AJOUTEES LE 01/08, quand ces verbes ont gagne une route
  // mobile. Aucune n'etait necessaire tant que le geste partait d'une fiche
  // ouverte au clic sur un ordre existant ; toutes deux le deviennent des
  // qu'un identifiant arrive dans un corps JSON.
  //
  //   1. L'ORDRE DOIT EXISTER. Ni l'un ni l'autre ne l'exigeait : un
  //      identifiant inconnu du bus ecrivait une ligne que `clotures.jsonl`
  //      recharge a chaque lecture et que PERSONNE ne lira jamais - la
  //      correspondance se fait par `order_id`, donc elle ne rencontre rien.
  //      Silencieuse, permanente, dans un fichier append-only.
  //   2. L'ORIGINE EST SIGNEE. `by` valait "ui" EN DUR des deux cotes, alors
  //      que l'approbation mobile signe deja "mobile". Une cloture depuis le
  //      telephone etait donc indistinguable d'une cloture au poste dans le
  //      SEUL journal de ce geste.
  //
  // `origine` est impose par le TRANSPORT, jamais declare par l'appelant -
  // meme regle que partout ailleurs. Le RPC du bureau n'en passe pas et
  // retombe sur "ui" ; le serveur mobile passe la sienne.
  "order.clore": ({ order_id, note }, origine) => clore(order_id, note, origine),
  "order.rouvrir": ({ order_id }, origine) => rouvrir(order_id, origine),

  // ---------- rituels natifs ----------
  // Le contenu vient de l'agregation du tableau de bord, la diffusion passe
  // par le BUS (channel-out), jamais en appel direct au connecteur.
  // `actif` transite AUSSI : sans lui, demander l'automatisme etait
  // impossible par le verbe (le moteur le supportait, le RPC l'amputait) -
  // trouve par le vecteur rituels-ui U4, rouge sur ce manque.
  "ritual.create": ({ slug, libelle, kind, at, project, destination, actif }) =>
    createRitual(WORKSPACE, { slug, libelle, kind, at, project, destination, actif }),
  "ritual.list": () => readRituals(WORKSPACE).rituals,
  "ritual.due": () => dueRituals(WORKSPACE),
  // mode choisi AU DECLENCHEMENT : "rapide" (donnees seules, 0 session) ou
  // "complet" (donnees + bilans des agents, 1 tour par agent).
  "ritual.run": async ({ slug, manuel, mode }) =>
    runRitual(WORKSPACE, slug, {
      mode: mode ?? "rapide",
      collectBilans: async (agents) => {
        const out = [];
        for (const slugAgent of agents) {
          const entry = registry.get(slugAgent);
          if (!entry || entry.status === STATUS.STOPPED || !entry.child) {
            out.push({
              agent: slugAgent,
              texte: "(agent arrete : aucun bilan demande)",
            });
            continue;
          }
          out.push({ agent: slugAgent, texte: await askBilan(slugAgent) });
        }
        return out;
      },
      buildDigest: (project) => buildDigest(WORKSPACE, project, { withGit: false }),
      diffuse: async ({ ritual, text }) => {
        const dest = ritual.destination;
        if (!dest?.connector) return { ok: false, error: "aucune destination" };
        try {
          publishInternal(
            makeEnvelope({
              from: HUB_SLUG,
              to: dest.connector,
              type: "channel-out",
              payload: {
                channel: "telegram",
                chat_id: dest.conversation_id,
                action: "message",
                text,
              },
            })
          );
          return { ok: true };
        } catch (e) {
          // la diffusion a echoue : le marqueur NE DOIT PAS avancer, sinon
          // la periode disparait en silence.
          return { ok: false, error: String(e?.message || e) };
        }
      },
      manuel: manuel ?? false,
    }),

  // ---------- automatisations (mission libre -> agents) ----------
  // Refonte Rituels->automatisations (30/08). Store UNIFIE (rituals.json + kind
  // "mission"), meme moteur de planification. La mission est dispatchee comme un
  // ORDER sur le bus (approche A) ; le marqueur avance a l'order-done (branche
  // dans onPublish). Verbes distincts du bloc ritual.* ci-dessus.
  "automation.list": () => listAutomations(WORKSPACE),
  "automation.due": () => dueAutomations(WORKSPACE),
  "automation.create": (params) => createAutomation(WORKSPACE, params),
  "automation.toggle": ({ slug, actif }) => toggleAutomation(WORKSPACE, slug, actif),
  "automation.update": ({ slug, ...patch }) => updateAutomation(WORKSPACE, slug, patch),
  "automation.delete": ({ slug }) => deleteAutomation(WORKSPACE, slug),
  // manuel:true declenche a la demande (ignore actif/echeance) ; sinon le
  // planificateur (Lot R2) n'appelle que sur les dues.
  "automation.run": async ({ slug, manuel }) =>
    runAutomation(WORKSPACE, slug, { dispatch: dispatchAutomation, manuel: manuel ?? false }),
  // INTERPRETATION du francais (R1) : l'IA PROPOSE horaire+mission (query()
  // headless one-shot, 0 session agent) SANS rien creer. La creation reste
  // automation.create, appelee APRES confirmation de l'utilisateur -> la
  // confirmation est bloquante par construction (deux verbes distincts).
  "automation.interpret": async ({ texte, agents }) =>
    interpreterTexte(WORKSPACE, { texte, agents }),

  "agent.observe": ({ agent }) => publicView(obsState(agent)),
  "agent.observe.all": () =>
    [...observed.keys()].map((slug) => publicView(obsState(slug))),

  // ETAT DU QUOTA D'ABONNEMENT, global. Il faut un verbe de LECTURE en plus de
  // l'evenement : l'evenement SDK n'est emis qu'au CHANGEMENT, donc une fenetre
  // qui s'ouvre apres coup n'en verrait aucun et resterait aveugle sur une
  // valeur pourtant deja connue du moteur.
  "quota.get": () => vueQuota(),

  // JOURNAL D'ACTIVITE d'un agent. `mesure:false` quand aucun journal n'existe :
  // un agent qui n'a jamais rien fait qu'on ait observe ne se rend pas comme un
  // agent au repos.
  "agent.activite": ({ agent, depuis = null, max = 500 }) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(agent ?? "")) throw new Error(`slug invalide: ${agent}`);
    return lireActivite(path.join(WORKSPACE, "agents", agent), { depuis, max });
  },
  // PONT declare-vs-reel (condition 3). Rend le verdict par dimension : match /
  // divergence / non-mesure. L'appelant (UI, juge) ne recoit jamais un verdict
  // sans savoir de quelle dimension et sur quel reel il porte.
  "agent.reconcilier": ({ agent }) => construireReconciliation(agent),
  "approval.list": ({ status }) => hub.list({ status }),
  // Depose une demande sans passer par un tour d'agent. Utile a l'UI (action
  // demandee manuellement) et aux tests du relais, qui n'ont pas a rejouer
  // le gate deja couvert par A1-A6. Ne court-circuite rien : la demande
  // suit exactement le meme chemin (file, push canal, audit).
  "approval.seed": ({ agent, tool, target, title, risk, context }) =>
    hub.request({ agent, tool, target, title, risk, context }),
  "approval.decide": ({ approval_id, decision, by, scope, note }) => {
    const entry = hub.decide({ approval_id, decision, by, scope, note });
    // le tool call suspendu reprend (ou apprend le refus)
    const relay = relayDecision(
      approval_id,
      decision,
      decision === "denied" ? `refuse par ${by}${note ? ` : ${note}` : ""}` : null
    );
    return { ...entry, relayed: relay.relayed };
  },
  // ---------- arbitrages (chantier 4.0, lot 1) ----------
  //
  // LECTURE SEULEMENT, et deux verbes, pas plus. L'ECRITURE n'a volontairement
  // pas de verbe RPC : le seul chemin d'emission est celui de l'agent
  // (`arbitrage-out`, hors bus). Ouvrir une seconde porte ici donnerait a un
  // vecteur un chemin plus facile que celui de la production, et c'est cette
  // facilite qui fait qu'on finit par ne mesurer que la doublure.
  //
  // LA CONSEQUENCE, ecrite le 02/08 a 22h30 parce qu'elle manquait ici : SEUL
  // UN AGENT HEBERGE PEUT POSER. Un agent non heberge - Jarvis et Claudette
  // aujourd'hui - n'a aucun chemin, donc le mecanisme n'a aucun producteur
  // avant la migration. J'avais ecrit le motif du refus sans ecrire ce qu'il
  // coute : « ne pas donner au vecteur un chemin plus facile » n'est pas « ne
  // donner de chemin a personne d'autre », et j'ai livre le second en croyant
  // n'avoir choisi que le premier. Voir BACKLOG 4.0bis - la voie a ouvrir est
  // un arbitrage de Matteo, et le piege a eviter est un `agent` lu dans la
  // charge utile, qui rouvrirait l'usurpation que le canal IPC ferme.
  // ---------- identites des agents non heberges ----------
  //
  // ENREGISTRER ECRIT LE SECRET CHEZ L'AGENT et ne garde que l'empreinte. Le
  // verbe rend le CHEMIN, jamais le secret : le faire transiter par une
  // reponse RPC le deposerait dans un journal d'evenements et dans l'ecran qui
  // l'affiche.
  "identite.enregistrer": ({ agent, machine }) =>
    enregistrerIdentite(WORKSPACE, { agent, machine }),
  "identite.revoquer": ({ agent, machine }) => revoquerIdentite(WORKSPACE, { agent, machine }),
  "identite.list": () => listeIdentites(WORKSPACE),

  "arbitrage.list": ({ statut = null } = {}) => arbitrages.liste({ statut }),
  "arbitrage.compte": () => arbitrages.compte(),

  /**
   * REPONDRE - le second etat du meme objet (lot 3).
   *
   * `par` est impose par l'ORIGINE de l'appel, jamais lu de la charge utile :
   * meme regle que `decided_by` du hub, et pour la meme raison - « d'ou est
   * venue cette reponse » doit rester une question a laquelle on peut repondre.
   *
   * IL N'Y A AUCUNE CONSIGNATION ICI, et c'est le point de conception. La
   * decision de projet n'est pas ECRITE au moment de repondre : elle est LUE
   * depuis le magasin par la vue projet (`decisionsDepuisArbitrages`). Recopier
   * creerait deux registres du meme fait, donc un jour deux verites.
   *
   * LE PROJET S'ATTACHE ICI, si Matteo le donne, et avec sa trace. Jamais
   * devine : un arbitrage souleve avant que le projet soit connu ne porte pas
   * forcement sur celui que l'agent aura ensuite, et le rattacher au premier
   * venu rangerait la question au mauvais endroit avec l'apparence d'avoir bien
   * fait. Sans projet, il reste consigne sans projet - donc absent des vues
   * projet, present sur l'accueil qui ne filtre pas.
   */
  "arbitrage.repondre": ({ id, reponse, projet = null }) =>
    repondre({ id, reponse, projet }, { origine: "ui" }),


  "approval.expire": ({ approval_id }) => {
    const e = hub.expire(approval_id);
    relayDecision(approval_id, "denied", "demande expiree");
    return e;
  },
  // Always-on (lot B) : un canal cree ECOUTE aussitot, best-effort. Le corps est
  // dans creerCanalEtDemarrer, partage avec la completion Managed Bots (lot C).
  "channel.create": ({ name, agent, token, emoji_vu }) =>
    creerCanalEtDemarrer({ name, agent, token, emojiVu: emoji_vu }),
  // Managed Bots (lot C) : cree un canal par un TAP Telegram, sans coller de
  // jeton. Rend un deep-link + memorise une INTENTION {username, slug, agent,
  // displayName} ; le poller manager la consomme a la reception de l'update
  // managed_bot. username CONFIGURABLE (le front D pourra l'ajuster) ; defaut
  // berlioz_<agent>_<suffixe>_bot (doit finir par "bot", contrainte Telegram).
  "channel.createViaManaged": ({ agent, displayName = null, username = null }) => {
    if (!fs.existsSync(path.join(WORKSPACE, "agents", agent))) throw new Error(`agent inconnu: ${agent}`);
    if (!manager || !manager.username)
      throw new Error("bot manager non configure (aucun manager/token lu au demarrage)");
    const suffixe = suffixeCourt();
    const slugAgent = slugifie(agent) || "agent";
    const slug = `${slugAgent}-${suffixe}`;
    const uname = username || `berlioz_${slugAgent.replace(/-/g, "_")}_${suffixe}_bot`;
    const intents = lireIntentions();
    intents[uname] = { username: uname, slug, agent, displayName, created: new Date().toISOString() };
    ecrireIntentions(intents);
    const deepLink =
      `https://t.me/newbot/${manager.username}/${uname}` +
      (displayName ? `?name=${encodeURIComponent(displayName)}` : "");
    return { deep_link: deepLink, username: uname, slug, manager: manager.username };
  },
  "manager.status": () => ({
    configured: Boolean(manager),
    username: manager?.username ?? null,
    running: Boolean(manager?.running),
  }),
  // Point deterministe des tests (comme channel.poll pour les connecteurs) : un
  // tour de poll manager pilote a la main.
  "manager.poll": () => managerPollOnce(),
  // REBIND : deplace un connecteur EXISTANT vers un autre agent, sans recreer le
  // bot ni retoucher le token. Aucun verbe ne le faisait (create/start/stop/info
  // seulement), donc l'UI ne pouvait pas passer @Roster3Bot de `dev` a `jarvis`.
  // On REFUSE si le connecteur tourne : rebinder a chaud laisserait la boucle de
  // poll delivrer a l'ancien agent tant qu'elle n'a pas ete relancee - un etat
  // qui survit a l'evenement. L'appelant fait channel.stop -> channel.rebind ->
  // channel.start. L'agent cible doit EXISTER (dossier), sinon on lie a un trou.
  "channel.rebind": ({ connector, agent }) => {
    const dir = connectorDir(stripSlug(connector));
    if (!fs.existsSync(dir)) throw new Error(`connecteur inconnu: ${connector}`);
    if (!fs.existsSync(path.join(WORKSPACE, "agents", agent)))
      throw new Error(`agent inconnu: ${agent}`);
    const cfgPath = path.join(dir, "connector.json");
    const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    if (connectors.has(cfg.slug))
      throw new Error(`arrete le connecteur avant de le rebinder (channel.stop d'abord)`);
    cfg.agent = agent;
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");
    write({ event: "channel.rebound", params: { connector: cfg.slug, agent } });
    return { connector: cfg.slug, agent, redemarrage_requis: true };
  },
  "channel.list": () => listConnectors(),
  "channel.start": ({ connector }) => startConnector(stripSlug(connector)),
  "channel.stop": ({ connector }) => {
    const conn = getConnector(connector);
    // sabotage wizard-etat-fantome : l'arret devient une FACADE - il declare
    // stopped sans arreter la boucle. C'est l'etat fantome exact que
    // l'abandon du wizard doit interdire : un ecran qui croit avoir nettoye
    // pendant qu'un poller tourne toujours. E3 (test-channel-ecoute) et le
    // controle d'abandon du vecteur wizard doivent rougir sous ce levier.
    if (!sabotaged("wizard-etat-fantome")) conn.stop();
    tokenLocks.delete(conn.api.hash);
    connectors.delete(conn.slug);
    bus.unsubscribe(conn.slug);
    return { stopped: true };
  },
  // Identite du bot d'un canal DEMARRE, mesuree en direct aupres de l'API
  // (go Jarvis 22/07). {username, first_name} SEULEMENT - jamais le jeton ni
  // son empreinte. Canal non demarre = erreur nommee (getConnector) : le nom
  // appartient a la mesure, il ne survit pas en cache a un canal mort.
  "channel.info": async ({ connector }) => {
    const conn = getConnector(connector);
    const me = await conn.api.getMe();
    return { username: me?.username ?? null, first_name: me?.first_name ?? null };
  },
  // Nom d'AFFICHAGE editable du bot (setMyName). Trois identites a ne pas
  // confondre : le slug interne du canal (le champ "nom" de la creation, fige),
  // le @username (fige A VIE), et ce nom d'affichage - le SEUL editable. On
  // applique PUIS on rend la MESURE getMe qui suit, jamais le nom demande : la
  // preuve que le nom a change appartient a l'API, pas a notre optimisme (meme
  // honnetete que channel.info). Canal non demarre = erreur nommee
  // (getConnector). Le token ni son empreinte ne sortent d'ici.
  "channel.setName": async ({ connector, name }) => {
    const conn = getConnector(connector);
    // sabotage nommage-sans-effet : l'appel reel est saute -> getMe rendra
    // l'ancien nom et le temoin "le nom rendu == le nom demande" rougit.
    if (!sabotaged("nommage-sans-effet")) await conn.api.setMyName({ name });
    const me = await conn.api.getMe();
    return { username: me?.username ?? null, first_name: me?.first_name ?? null };
  },
  "channel.poll": async ({ connector }) => ({
    delivered: await getConnector(connector).pollOnce(),
  }),
  "channel.pairing.list": ({ connector }) => getConnector(connector).allowlist,
  "channel.pairing.approve": ({ connector, chat_id, user_id }) =>
    getConnector(connector).approvePairing(chat_id, { userId: user_id }),
  "channel.approver.add": ({ connector, user_id }) => ({
    approvers: getConnector(connector).addApprover(user_id),
  }),
  "channel.approver.list": ({ connector }) => ({
    approvers: getConnector(connector).allowlist.approvers ?? [],
  }),
  "channel.status": ({ connector }) => etatCanal(getConnector(connector)),
  "bus.subscribe": ({ agent }) => bus.subscribe(agent),
  "bus.unsubscribe": ({ agent }) => bus.unsubscribe(agent),
  "bus.ack": ({ agent, id }) => bus.ack(agent, id),
};

// LOCK SINGLE-INSTANCE : deux supervisors sur le meme workspace = deux
// pollers possibles sur le meme token, donc du double-polling interne. On le
// rend impossible ici (spec v0.1, section Sante).
/**
 * Nom du verrou dans l'espace ABSTRAIT des sockets Unix (Linux) : le NUL de
 * tete le distingue d'un chemin de fichier. Derive du chemin reel de
 * l'espace de travail, donc deux chemins menant au meme dossier partagent
 * bien le meme verrou.
 */
function nomVerrou(dossier) {
  let reel = dossier;
  try {
    reel = fs.realpathSync(dossier);
  } catch {
    /* pas encore cree : le chemin resolu suffit */
  }
  const h = createHash("sha256").update(reel).digest("hex").slice(0, 16);
  return `\0roster-workspace-${h}`;
}

/** Demande au detenteur qui il est. Sa reponse est la mesure. */
function interrogerDetenteur(nom, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const sock = net.connect(nom);
    let recu = "";
    const fini = (v) => {
      sock.destroy();
      resolve(v);
    };
    const t = setTimeout(() => fini(null), timeoutMs);
    sock.on("data", (d) => (recu += d));
    sock.on("end", () => {
      clearTimeout(t);
      try {
        fini(JSON.parse(recu));
      } catch {
        fini(null);
      }
    });
    sock.on("error", () => {
      clearTimeout(t);
      fini(null);
    });
  });
}

/**
 * VERROU SINGLE-INSTANCE, TENU PAR LE NOYAU.
 *
 * Deux superviseurs sur un meme espace de travail, c'est deux pollers sur le
 * meme jeton, donc du double-polling interne. On le rend impossible.
 *
 * POURQUOI PLUS UN FICHIER DE PID (mesure du 22/07, deux occurrences en deux
 * jours) : un fichier survit a son proprietaire. Il restait en place avec un
 * pid mort a chaque fermeture non ordonnee, et la reprise reposait alors sur
 * un test de vivacite du pid - lequel ment des qu'un pid est reutilise par
 * un process quelconque, auquel cas Roster refuse de demarrer en accusant un
 * detenteur qui n'a jamais existe.
 *
 * Un nom de socket ABSTRAIT n'a pas ce defaut : il n'existe que tant que le
 * process qui l'a lie existe, et le noyau le libere a sa mort quelle qu'en
 * soit la cause - y compris SIGKILL, panne de courant du process, tout. Il
 * n'y a plus d'etat a nettoyer, donc plus d'etat qui puisse survivre a
 * l'evenement qu'il decrit. Et le detenteur repond lui-meme son pid : on
 * n'affiche plus un pid lu dans un fichier, on affiche celui que le
 * detenteur vivant vient de donner.
 *
 * Le fichier `supervisor.lock` demeure, mais UNIQUEMENT comme trace lisible
 * par un humain. Il n'est plus jamais consulte pour decider.
 */
async function acquireWorkspaceLock() {
  const nom = nomVerrou(WORKSPACE);
  const lockFile = path.join(WORKSPACE, "supervisor.lock");
  const depuis = new Date().toISOString();

  const serveur = net.createServer((c) => {
    c.end(JSON.stringify({ pid: process.pid, since: depuis }) + "\n");
  });

  const pris = await new Promise((resolve) => {
    serveur.once("error", (e) => resolve(e.code !== "EADDRINUSE" ? e.code : false));
    serveur.listen(nom, () => resolve(true));
  });

  if (pris !== true && !sabotaged("lock-no-single-instance")) {
    const detenteur = await interrogerDetenteur(nom);
    const pid = detenteur?.pid ?? null;
    write({
      event: "supervisor.locked",
      params: {
        message: pid
          ? `Une instance Roster tourne deja sur ce workspace (pid ${pid}).`
          : `Une instance Roster tourne deja sur ce workspace.`,
        pid,
      },
    });
    process.exit(2);
  }
  // Le verrou ne doit pas maintenir le process en vie a lui seul.
  serveur.unref?.();

  // Trace lisible, jamais autoritaire.
  try {
    fs.writeFileSync(
      lockFile,
      JSON.stringify({
        pid: process.pid,
        since: depuis,
        note: "trace lisible ; le verrou reel est un socket abstrait tenu par le noyau",
      }) + "\n"
    );
  } catch {
    /* la trace est un confort, jamais une condition */
  }
  const release = () => {
    try {
      const cur = JSON.parse(fs.readFileSync(lockFile, "utf8"));
      if (cur.pid === process.pid) fs.unlinkSync(lockFile);
    } catch {
      /* deja libere, ou jamais ecrit */
    }
  };
  process.on("exit", release);
  return release;
}

/**
 * SORTIE ORDONNEE. `process.on("exit")` seul ne suffisait pas : il ne part
 * ni sur SIGTERM ni sur SIGINT, et c'est ce qui laissait un verrou perime
 * derriere chaque fermeture (deux fois en deux jours, pid mort dans le
 * fichier). On arrete la flotte AVANT de relacher, dans cet ordre : un
 * verrou relache devant des enfants encore vivants inviterait un second
 * superviseur a demarrer par-dessus eux.
 */
function sortieOrdonnee(signal) {
  sortieDemandee = true; // C3 : plus aucun drain de file pendant l'arret
  const arretes = sabotaged("flotte-sans-arret-ordonne") ? [] : stopAllAgents();
  // LEVIERS C ET D : le qmd http partage et le pont mcp-proxy du vault sont nos
  // enfants. UNE seule fonction les arrete, sur les trois voies de sortie : ici,
  // a la fin de stdin, et dans le handler exit (retouches R3 du lot 4, 15/09).
  // mcp-proxy propage SIGTERM au mcpvault qu'il a lance.
  const demonsArretes = arreterDemonsPartages(signal);
  // Lot 3 : le Playwright MCP du navigateur est notre enfant -> on le tue avec la
  // flotte pour ne pas laisser d'orphelin qui tiendrait le port (arreter() coupe
  // aussi la relance auto).
  try { backendNav.arreter(); } catch {}
  write({ event: "supervisor.stopping", params: { signal, agents: arretes, demons: demonsArretes } });
  // Laisse aux SIGTERM le temps de partir avant que le process ne s'en aille.
  setTimeout(() => process.exit(0), 200);
}
for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) {
  process.on(sig, () => sortieOrdonnee(sig));
}
// Une sortie par n'importe quelle autre voie ne doit pas non plus laisser la
// flotte derriere elle. Synchrone : c'est tout ce qu'un handler exit permet.
process.on("exit", () => {
  // Synchrone, comme tout ce qu'un handler exit permet : kill() envoie le signal
  // sans rien attendre. Idempotent : sortieOrdonnee ou la fin de stdin l'ont
  // peut-etre deja appelee, et un PID deja signale ne l'est jamais deux fois.
  arreterDemonsPartages("exit");
  for (const [, e] of registry) {
    if (e.child && e.status !== STATUS.STOPPED) {
      try {
        e.child.kill("SIGTERM");
      } catch {
        /* deja mort */
      }
    }
  }
});

// ---- CYCLE DE VIE DES DEMONS PARTAGES (retouches R3 du lot 4, ordre 2026-09-15-1108) ----
//
// DEUX DEFAUTS MESURES LE 15/09, un seul cycle de vie pour les corriger.
//  1. L'URL etait donnee AU SPAWN, avant toute liaison. Sur un port deja tenu
//     (qmd sort en 680 ms, mcp-proxy en 878 ms : sonde sur ports libres), un
//     agent forke dans cette fenetre recevait l'URL du demon d'un AUTRE. Et un
//     binaire introuvable (ENOENT) emet `error` puis `close`, jamais `exit`
//     (mesure sous node v20) : l'URL du vault restait posee pour toujours sur un
//     port mort, et `vault.http-ready` partait quand meme. C'est l'etat de la
//     prod le 15/09.
//  2. La fin de stdin ne tuait pas ces demons (voir le handler plus bas).
//
// L'URL n'est donc donnee qu'une fois le demon MESURE en ecoute : enfant vivant
// ET socket LISTEN du port tenue par cet enfant ou l'un de ses descendants
// (inode lu dans /proc/net/tcp[6], retrouve dans /proc/<pid>/fd). Instrument
// eprouve le 15/09 avant d'etre ecrit ici : le pont de prod tient bien 8790, le
// superviseur non, et un port sans ecoute ne rend aucun inode. Sans /proc, la
// propriete n'est pas mesurable : l'enfant vivant et le port ouvert suffisent
// alors, et l'evenement ready le dit (`propriete: "non-mesurable"`).
//
// LIMITE NOMMEE : un SIGKILL du superviseur ne passe par aucun handler, ses
// demons lui survivent. Les ponts de test gardent donc leur neutralisation
// (verify/pont-de-test.mjs, BINAIRE_ABSENT).

/** Inodes des sockets LISTEN sur `port`, ou null si /proc/net n'est pas lisible. */
function inodesEnEcoute(port) {
  let lu = false;
  const inodes = new Set();
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let txt;
    try {
      txt = fs.readFileSync(f, "utf8");
      lu = true;
    } catch {
      continue;
    }
    for (const ligne of txt.split("\n").slice(1)) {
      const c = ligne.trim().split(/\s+/);
      if (c.length >= 10 && c[3] === "0A" && parseInt(c[1].split(":").pop(), 16) === port) inodes.add(c[9]);
    }
  }
  return lu ? inodes : null;
}

/** Le PID et tous ses descendants, lus dans /proc/<pid>/stat. */
function pidsDescendants(racine) {
  let entrees;
  try {
    entrees = fs.readdirSync("/proc").filter((e) => /^\d+$/.test(e));
  } catch {
    return [String(racine)];
  }
  const parents = [];
  for (const e of entrees) {
    try {
      const st = fs.readFileSync(`/proc/${e}/stat`, "utf8");
      parents.push([e, st.slice(st.lastIndexOf(")") + 2).split(" ")[1]]);
    } catch {
      /* processus disparu entre deux lectures */
    }
  }
  const out = [String(racine)];
  for (let i = 0; i < out.length; i++) for (const [pid, ppid] of parents) if (ppid === out[i]) out.push(pid);
  return out;
}

/** true : `pid` (ou un descendant) tient l'ecoute de `port` ; false : non ; null : non mesurable. */
function portTenuPar(port, pid) {
  const inodes = inodesEnEcoute(port);
  if (inodes === null) return null;
  if (inodes.size === 0) return false;
  for (const p of pidsDescendants(pid)) {
    let fds;
    try {
      fds = fs.readdirSync(`/proc/${p}/fd`);
    } catch {
      continue;
    }
    for (const fd of fds) {
      let cible;
      try {
        cible = fs.readlinkSync(`/proc/${p}/fd/${fd}`);
      } catch {
        continue;
      }
      const m = cible.match(/^socket:\[(\d+)\]$/);
      if (m && inodes.has(m[1])) return true;
    }
  }
  return false;
}

/** Le port accepte-t-il une connexion locale ? (repli quand la propriete n'est pas mesurable) */
function portOuvert(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: "127.0.0.1", port });
    const fin = (ok) => {
      sock.destroy();
      resolve(ok);
    };
    sock.once("connect", () => fin(true));
    sock.once("error", () => fin(false));
    sock.setTimeout(500, () => fin(false));
  });
}

/** Borne de l'attente d'ecoute d'un demon partage (ms). Supposee : aucune mesure de liaison du vrai qmd. */
const DEMON_ECOUTE_MAX_MS = Number(process.env.ROSTER_DEMON_ECOUTE_MS) || 30_000;

/**
 * Appelle `onPret(propriete)` une fois que `d` ecoute SON port. Rien si l'enfant
 * meurt, si l'arret commence, ou si la borne passe (un echec est alors emis).
 * sabotage demons-ecoute-sans-proprietaire : un port ouvert suffit, qui qu'il soit.
 */
function attendreEcoutePropre(d, port, nom, onPret) {
  const debut = Date.now();
  const vivant = () => Boolean(d.pid) && d.exitCode === null && d.signalCode === null;
  const essayer = async () => {
    if (!vivant() || demonsEnArret) return;
    let propriete = null;
    if (sabotaged("demons-ecoute-sans-proprietaire")) {
      if (await portOuvert(port)) propriete = "non-verifiee";
    } else {
      const tenu = portTenuPar(port, d.pid);
      if (tenu === true) propriete = "mesuree";
      else if (tenu === null && (await portOuvert(port))) propriete = "non-mesurable";
    }
    if (!vivant() || demonsEnArret) return;
    if (propriete) return onPret(propriete);
    if (Date.now() - debut > DEMON_ECOUTE_MAX_MS) {
      write({
        event: `${nom}.http-echec`,
        params: { message: `aucune ecoute propre sur ${port} apres ${DEMON_ECOUTE_MAX_MS} ms`, pid: d.pid },
      });
      return;
    }
    setTimeout(essayer, 150).unref?.();
  };
  essayer();
}

/**
 * Suit la FIN d'un demon partage, par toutes ses voies. `terminer` ne court
 * qu'une fois : `exit` puis `close` sur une sortie ordinaire, `error` puis
 * `close` sur un binaire introuvable (pas de `exit` du tout, mesure du 15/09).
 * Pas de relance sur ENOENT : le binaire ne reapparaitra pas en une seconde.
 * `garderUrlSurErreur` rejoue l'etat d'avant le 15/09 (levier demons-ready-au-spawn).
 */
function suivreFinDeDemon(d, { nom, garderUrlSurErreur, liberer, relancer, relances }) {
  let fini = false;
  const terminer = (evenement, params, relancable) => {
    if (fini) return;
    fini = true;
    write({ event: `${nom}.${evenement}`, params });
    liberer();
    relancer(relancable);
  };
  d.on("error", (e) => {
    if (garderUrlSurErreur) {
      write({ event: `${nom}.http-echec`, params: { message: String(e?.message || e) } });
      return;
    }
    terminer("http-echec", { message: String(e?.message || e), code: e?.code ?? null }, e?.code !== "ENOENT");
  });
  d.on("exit", (code, signal) => terminer("http-exit", { code, signal, relances: relances() }, true));
  if (!garderUrlSurErreur) {
    d.on("close", (code, signal) => terminer("http-exit", { code, signal, relances: relances() }, false));
  }
}

/** Vrai des que l'arret a commence : plus aucune relance, plus aucune URL donnee. */
let demonsEnArret = false;
/** PID effectivement signales : la trace de ce qui a ete tue, et la garde contre un second signal. */
const demonsSignales = new Set();

/**
 * ARRETE LES DEMONS PARTAGES, par n'importe laquelle des trois voies de sortie
 * (signal, fin de stdin, exit). Relances coupees AVANT le kill ; idempotente ;
 * jamais de signal a un enfant deja mort, dont le PID pourrait avoir ete
 * reattribue ; rend la liste de ce qui a ete signale. Entierement synchrone.
 * sabotage demons-survivent-a-la-fermeture-stdin : la fin de stdin et le handler
 * exit n'arretent plus rien, seuls les signaux le font (l'etat d'avant le 15/09).
 */
function arreterDemonsPartages(voie) {
  try {
    if (sabotaged("demons-survivent-a-la-fermeture-stdin") && (voie === "stdin" || voie === "exit")) return [];
    demonsEnArret = true;
    qmdRelances = 99;
    vaultRelances = 99;
    const signales = [];
    for (const [nom, d] of [["qmd", qmdDaemon], ["vault", vaultDaemon]]) {
      if (!d?.pid || demonsSignales.has(d.pid)) continue;
      if (d.exitCode !== null || d.signalCode !== null) continue;
      if (d.kill("SIGTERM")) {
        demonsSignales.add(d.pid);
        signales.push({ nom, pid: d.pid, voie });
      }
    }
    qmdHttpUrl = null;
    vaultHttpUrl = null;
    return signales;
  } catch {
    // Handler exit appele avant la declaration des demons (sortie tres precoce) :
    // il n'y a alors rien a arreter.
    return [];
  }
}

// LEVIER C (mutualisation MCP, mesure 20/08) : UN seul serveur qmd en HTTP,
// partage par tous les agents, au lieu d'un qmd stdio par agent (~98 Mo/agent
// economises). qmd est READ-ONLY (recherche) -> multi-clients HTTP sans souci
// de concurrence ni d'isolation (tous lisent le meme index, deja le cas). Le
// daemon reste chaud -> supprime aussi le cold-start qmd de ~70s. Lance APRES
// le verrou (donc par la seule instance vivante), avant supervisor.ready.
// `qmdHttpUrl` reste null si le daemon n'a pas pu demarrer, ET tant que son
// ecoute n'est pas mesuree (retouches R3, 15/09) -> les agents forkes avant
// gardent leur qmd stdio (degradation gracieuse).
const QMD_HTTP_PORT = Number(process.env.ROSTER_QMD_HTTP_PORT) || 9800;
const QMD_BIN = process.env.ROSTER_QMD_BIN || "qmd";
let qmdHttpUrl = null;
let qmdDaemon = null;
let qmdRelances = 0;
function demarrerQmdPartage() {
  // Levier de falsif : pas de daemon -> chaque agent respawne son qmd stdio.
  if (sabotaged("qmd-http-partage-absent")) return;
  if (demonsEnArret) return;
  let d;
  try {
    d = spawn(QMD_BIN, ["mcp", "--http", "--port", String(QMD_HTTP_PORT)], {
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, ROSTER_MARQUE: MARQUE },
    });
  } catch (e) {
    write({ event: "qmd.http-echec", params: { message: String(e?.message || e) } });
    qmdHttpUrl = null;
    return;
  }
  qmdDaemon = d;
  const url = `http://127.0.0.1:${QMD_HTTP_PORT}/mcp`;
  d.stderr?.on("data", () => {}); // draine, ne bloque pas le pipe
  // sabotage demons-ready-au-spawn : l'URL et ready des le spawn (etat d'avant le 15/09).
  const auSpawn = sabotaged("demons-ready-au-spawn");
  if (auSpawn) {
    qmdHttpUrl = url;
    write({ event: "qmd.http-ready", params: { url, port: QMD_HTTP_PORT } });
  }
  suivreFinDeDemon(d, {
    nom: "qmd",
    garderUrlSurErreur: auSpawn,
    liberer: () => {
      if (qmdDaemon === d) {
        qmdDaemon = null;
        qmdHttpUrl = null;
      }
    },
    // Relance bornee : au-dela, on renonce et les agents retombent en stdio.
    relancer: (relancable) => {
      if (relancable && !demonsEnArret && qmdRelances < 5 && !sabotaged("qmd-http-partage-absent")) {
        qmdRelances++;
        setTimeout(() => demarrerQmdPartage(), 1000).unref?.();
      }
    },
    relances: () => qmdRelances,
  });
  if (!auSpawn) {
    attendreEcoutePropre(d, QMD_HTTP_PORT, "qmd", (propriete) => {
      if (qmdDaemon !== d) return;
      qmdHttpUrl = url;
      write({ event: "qmd.http-ready", params: { url, port: QMD_HTTP_PORT, pid: d.pid, propriete } });
    });
  }
}

// LEVIER D (mutualisation vault) : UN seul mcpvault READ-ONLY partage derriere
// mcp-proxy (stdio -> HTTP, multiplexeur), au lieu d'un mcpvault stdio par agent.
// Les agents LECTEURS pointent leur obsidian-vault sur cette URL ; l'ECRIVAIN
// designe (ROSTER_VAULT_WRITER, defaut "jarvis") garde son mcpvault stdio direct
// write-capable. Ecrivain unique GARANTI PAR CONSTRUCTION : le serveur partage
// est --read-only (outils de mutation absents ET mutations rejetees, prouve le
// 20/08 : 11 outils vs 18, write_note "disabled in read-only mode", 0 effet
// disque, controle positif inclus). `vaultHttpUrl` reste null si le pont n'a pas
// demarre, ET tant que son ecoute n'est pas mesuree (retouches R3, 15/09) -> les
// lecteurs forkes avant gardent leur mcpvault stdio (degradation gracieuse).
const VAULT_HTTP_PORT = Number(process.env.ROSTER_VAULT_HTTP_PORT) || 9810;
const MCP_PROXY_BIN = process.env.ROSTER_MCP_PROXY_BIN || "mcp-proxy";
const MCPVAULT_BIN =
  process.env.ROSTER_VAULT_BIN || "/home/matteo_linux/.nvm/versions/node/v22.22.1/bin/mcpvault";
const VAULT_PATH = process.env.ROSTER_VAULT_PATH || "/home/matteo_linux/obsidian-vault";
const VAULT_WRITER = process.env.ROSTER_VAULT_WRITER || "jarvis";
let vaultHttpUrl = null;
let vaultDaemon = null;
let vaultRelances = 0;
function demarrerVaultPartage() {
  // Levier de falsif : pas de daemon -> chaque lecteur respawne son mcpvault stdio.
  if (sabotaged("vault-partage-absent")) return;
  if (demonsEnArret) return;
  // Levier de falsif du PILIER : sans --read-only, le serveur partage accepte
  // les ecritures -> un LECTEUR pourrait ecrire -> l'ecrivain unique s'effondre.
  const readOnly = !sabotaged("vault-partage-ecriture-ouverte");
  const mcpvaultArgs = [VAULT_PATH, ...(readOnly ? ["--read-only"] : [])];
  let d;
  try {
    d = spawn(MCP_PROXY_BIN, ["--port", String(VAULT_HTTP_PORT), "--", MCPVAULT_BIN, ...mcpvaultArgs], {
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, ROSTER_MARQUE: MARQUE },
    });
  } catch (e) {
    write({ event: "vault.http-echec", params: { message: String(e?.message || e) } });
    vaultHttpUrl = null;
    return;
  }
  vaultDaemon = d;
  const url = `http://127.0.0.1:${VAULT_HTTP_PORT}/mcp`;
  d.stderr?.on("data", () => {}); // draine, ne bloque pas le pipe
  // sabotage demons-ready-au-spawn : l'URL et ready des le spawn (etat d'avant le 15/09).
  const auSpawn = sabotaged("demons-ready-au-spawn");
  if (auSpawn) {
    vaultHttpUrl = url;
    write({ event: "vault.http-ready", params: { url, port: VAULT_HTTP_PORT, readOnly } });
  }
  suivreFinDeDemon(d, {
    nom: "vault",
    garderUrlSurErreur: auSpawn,
    liberer: () => {
      if (vaultDaemon === d) {
        vaultDaemon = null;
        vaultHttpUrl = null;
      }
    },
    // Relance bornee : au-dela, on renonce et les lecteurs retombent en stdio.
    relancer: (relancable) => {
      if (relancable && !demonsEnArret && vaultRelances < 5 && !sabotaged("vault-partage-absent")) {
        vaultRelances++;
        setTimeout(() => demarrerVaultPartage(), 1000).unref?.();
      }
    },
    relances: () => vaultRelances,
  });
  if (!auSpawn) {
    attendreEcoutePropre(d, VAULT_HTTP_PORT, "vault", (propriete) => {
      if (vaultDaemon !== d) return;
      vaultHttpUrl = url;
      write({ event: "vault.http-ready", params: { url, port: VAULT_HTTP_PORT, readOnly, pid: d.pid, propriete } });
    });
  }
}

ensureWorkspace();
await acquireWorkspaceLock();
demarrerQmdPartage();
demarrerVaultPartage();
transportFactory = await loadTransportFactory();
fileTransportFactory = await loadFileTransportFactory();
// Sans cela, plus rien n'expire apres un restart du supervisor.
const restored = hub.restoreTimers();
if (restored.restored || restored.expired_at_boot) {
  write({ event: "approval.timers-restored", params: restored });
}
announceSabotage(write);
// C3 : DODO TEMPOREL - scan periodique qui endort les agents idle au-dela du seuil,
// meme si la RAM est OK (additif au filet RAM). unref() : ne retient pas le process.
const dodoTimer = setInterval(dodoScan, IDLE_SCAN_MS);
dodoTimer.unref();

// PLANIFICATEUR DES AUTOMATISATIONS (R2). Tick periodique qui declenche les
// automatisations DUES (dueAutomations : mission + active + echeance passee +
// pas d'occurrence en vol). Chaque tir passe par le meme dispatchAutomation que
// le declenchement manuel (reveil Opt2 + order.dispatch), le marqueur avance a
// l'order-done.
//
// APP-OUVERTE-SEULEMENT, STRUCTUREL : unref() -> ce timer ne retient pas le
// process, et le moteur est l'enfant foreground de l'app (Lot 3) qui meurt a sa
// fermeture. Donc aucune automatisation ne peut tourner app fermee, sans aucune
// logique dediee - c'est une garantie de CONCEPTION (regle 9 : non sabotable
// sans reecrire le lancement ; verifiee autrement, le tick n'a aucun handle qui
// survive au process). Cadence >= la granularite honoree ; le plancher de 15 min
// vit cote schedule, pas ici.
const AUTOMATION_TICK_MS = Number(process.env.ROSTER_AUTOMATION_TICK_MS) || 60_000;
async function automationScan() {
  let dues;
  try {
    dues = dueAutomations(WORKSPACE);
  } catch {
    return; // une lecture de store qui echoue ne doit pas tuer le tick
  }
  for (const slug of dues) {
    try {
      await runAutomation(WORKSPACE, slug, { dispatch: dispatchAutomation });
    } catch (e) {
      write({ event: "automation.tick-echec", params: { slug, message: String(e?.message || e) } });
    }
  }
}
const automationTimer = setInterval(() => {
  void automationScan();
}, AUTOMATION_TICK_MS);
automationTimer.unref();
// QUOTA D'ABONNEMENT : mesure PULL de l'endpoint usage OAuth (usage-oauth.mjs),
// qui remplace le chemin rate_limit_event + amorce retire. Deux declencheurs,
// comme le contexte fenetre : un POLL de 60 s (une fenetre ouverte apres coup
// doit voir une valeur fraiche meme sans tour d'agent) et un appel EN FIN DE
// TOUR (handler `idle`). On n'emet `quota.observed` qu'au CHANGEMENT de la vue.
// unref() : meme garantie app-ouverte-seulement que les autres timers.
const QUOTA_POLL_MS = Number(process.env.ROSTER_QUOTA_POLL_MS) || 60_000;
async function declencherMesureQuota() {
  let change = false;
  try {
    change = await mesurerQuotaOAuth();
  } catch {
    return; // usage-oauth ne jette pas ; cette garde est une ceinture de plus
  }
  if (change) write({ event: "quota.observed", params: vueQuota() });
}
const quotaTimer = setInterval(() => {
  void declencherMesureQuota();
}, QUOTA_POLL_MS);
quotaTimer.unref();
// Premiere mesure au demarrage : ne pas attendre 60 s pour le premier chiffre.
void declencherMesureQuota();
// Reprise de la vue mobile si, et seulement si, l'utilisateur l'avait allumee.
reprendreMobile();
// Always-on : reprendre TOUS les canaux du disque (pas de condition, un canal
// existe pour ecouter). Avant ready, pour qu'ils soient joignables des l'annonce.
reprendreConnecteurs();
// Managed Bots (lot C) : demarrer le poller manager si un token est configure
// (~/AgentDesk/manager/token). Tolerant : pas de token -> pas de poller.
await demarrerManager();
write({ event: "supervisor.ready", params: { workspace: WORKSPACE, pid: process.pid } });
provoquerSiDemande("superviseur"); // vecteur test-journal-moteur seulement, inerte sinon
// Lot 3bis (correctif recette Matteo 07/09) : l'ecran = le disque DES LE DEMARRAGE,
// pas seulement apres le premier geste. On emet le journal du poste tout de suite ;
// le dev-bridge le RETIENT (comme supervisor.ready) et le re-envoie a chaque
// connexion, sinon la surface Actions machine ment ("aucune action") tant qu'aucun
// agent n'a bouge alors que poste-journal.ndjson a des lignes.
emettreJournalPoste();
// C3 (2c) : APRES ready, reconstruire les ENDORMIS depuis le disque et les
// RE-ABONNER au bus. Sans l'abonnement, apres un restart une publication vers un
// endormi ne notifierait PERSONNE (les abonnes vivent en memoire, vides au boot)
// et il ne se reveillerait pas - il redeviendrait indistinguable d'un agent
// arrete. L'abonnement redelivre aussi tout message deja en attente : l'agent se
// reveille alors immediatement pour le traiter. Eux seuls (pas les agents
// simplement arretes) sont re-abonnes -> eux seuls se reveillent sur message.
for (const slug of lireEndormis(WORKSPACE)) {
  suspendus.set(slug, null); // raison non gardee sur disque : non mesuree
  try {
    bus.subscribe(slug);
  } catch {
    /* participant non enregistre (dossier disparu) : on ignore */
  }
}

readJsonLines(
  process.stdin,
  async (msg) => {
    const { id, method, params } = msg;
    const fn = METHODS[method];
    if (!fn) {
      write({ id, ok: false, error: { message: `methode inconnue: ${method}` } });
      return;
    }
    try {
      write({ id, ok: true, result: await fn(params ?? {}) });
    } catch (e) {
      write({ id, ok: false, error: { message: String(e?.message || e) } });
    }
  },
  (err) => write({ event: "supervisor.log", params: { level: "warn", message: err.message } })
);

process.stdin.on("end", () => {
  if (manager) {
    manager.running = false;
    manager.pollAbort?.abort();
  }
  for (const conn of connectors.values()) conn.stop();
  for (const slug of registry.keys()) stopAgent(slug);
  assetWatcher.disarm();
  // LA VOIE PAR LAQUELLE TOUS LES TESTS ARRETENT LEUR SUPERVISEUR, et elle ne
  // tuait pas les demons partages : sonde du 15/09 sur ports libres, les memes
  // PID vivaient et ecoutaient 4 s apres la sortie. Environ 75 lanceurs de
  // test fuyaient ainsi sur 9800/9810.
  arreterDemonsPartages("stdin");
  process.exit(0);
});
