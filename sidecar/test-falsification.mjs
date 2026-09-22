// SUITE DE FALSIFICATION.
//
// Principe (incident du 2026-07-20) : une garantie doit prouver qu'elle sait
// ECHOUER. Pour chaque garantie livree, on casse deliberement la propriete
// qu'elle protege, via un LEVIER EXPLICITE (ROSTER_SABOTAGE), et on exige
// que le test correspondant ROUGISSE.
//
// Trois verdicts possibles :
//   FALSIFIABLE      le test passe normalement ET echoue sous sabotage.
//                    La garantie prouve quelque chose.
//   NON FALSIFIABLE  le test reste VERT sous sabotage. ALERTE : on croyait
//                    prouver une propriete qu'on ne verifiait pas.
//   STRUCTURELLE     la propriete tient par conception et n'est pas
//                    sabotable par levier sans reecrire l'architecture.
//                    Verifiee autrement, methode indiquee.
//
// Usage : node test-falsification.mjs

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SABOTAGES } from "./src/sabotage.mjs";
import { releverDecor, formaterReleve } from "./src/decor.mjs";
import { premiereLigneFail } from "./src/falsify-report.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Chaque cas tourne dans son PROPRE GROUPE DE PROCESS (detached), et le
 * groupe entier est tue a la fin.
 *
 * Pourquoi (20/07) : un cas a echoue dans la suite et passe 4 fois de
 * suite en isolation. Cause non reproduite, mais un mecanisme plausible
 * est qu'un run SABOTE - qui echoue par construction, souvent au milieu -
 * laisse derriere lui des supervisors ou des sessions encore vivants qui
 * perturbent le cas suivant. Isoler les groupes supprime cette classe
 * d'interference, qu'elle ait ete la cause ou non.
 */
function run(script, sabotage) {
  return new Promise((resolve) => {
    const proc = spawn("node", [path.join(__dirname, script)], {
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
      env: {
        ...process.env,
        ...(sabotage ? { ROSTER_SABOTAGE: sabotage } : {}),
        ROSTER_APPROVAL_SESSION_TIMEOUT_MS: "20000",
      },
    });
    let out = "";
    proc.stdout.on("data", (d) => (out += d));
    proc.stderr.on("data", (d) => (out += d));
    const killGroup = () => {
      try {
        process.kill(-proc.pid, "SIGKILL"); // le GROUPE, pas juste le chef
      } catch {
        /* deja mort */
      }
    };
    const timer = setTimeout(() => {
      killGroup();
      resolve({ code: 124, out: out + "\n[TIMEOUT]" });
    }, 480_000);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      killGroup(); // ne laisse aucun descendant au cas suivant
      // court repit : laisse les ports et les locks se liberer
      setTimeout(() => resolve({ code: code ?? 1, out }), 800);
    });
  });
}

/**
 * Chaque entree : la garantie, le test qui la porte, le sabotage qui la
 * casse, et ce que le sabotage rend faux (pour le rapport).
 */
const CASES = [
  {
    id: "C1",
    guarantee: "identite d'emetteur infalsifiable",
    // test-approval porte l'ENFANT MALVEILLANT, seul acteur qui tente
    // reellement d'envoyer un `from` menteur. Un enfant normal n'en emet
    // jamais : saboter l'ecrasement resterait sans effet face a lui, et le
    // test passerait pour "non falsifiable" a tort.
    script: "test-approval.mjs",
    sabotage: "c1-no-force",
    breaks: "le supervisor lit le from fourni par l'enfant malveillant",
  },
  {
    id: "NOTES-PERSIST",
    guarantee: "une note ajoutee survit au redemarrage de Roster",
    // test-notes rejoue le motif mobile-persistance : ajout, arret, reboot sur
    // le MEME workspace, la note doit etre encore la. Sous le levier, ecrireNotes
    // ne persiste rien -> apres reboot la note a disparu, l'assertion rougit.
    script: "test-notes.mjs",
    sabotage: "notes-write-noop",
    breaks: "ecrireNotes ne persiste rien : add/toggle/remove sans effet sur disque",
  },
  {
    id: "NOTES-ECRAN-DISQUE",
    guarantee: "l'ecran des notes reflete le disque : ce qui est ecrit est relu",
    // Sous le levier, lireNotes rend [] alors que notes.json a des notes ->
    // l'ecran affiche vide sur un disque plein, l'assertion "la note ajoutee est
    // listee" rougit.
    script: "test-notes.mjs",
    sabotage: "notes-read-vide",
    breaks: "lireNotes rend [] alors que notes.json contient des notes",
  },
  {
    id: "AGENDA-FAUX-CONNECTE",
    guarantee: "aucun identifiant stocke -> etat absent, jamais un faux connecte",
    // test-agenda A1 : sans token, agenda.status doit rendre "absent". Sous le
    // levier, statut() ment ("connected") -> A1 rougit.
    script: "test-agenda.mjs",
    sabotage: "agenda-faux-connecte",
    breaks: "statut() rend connected sans identifiant stocke",
  },
  {
    id: "AGENDA-CREATE-EFFET",
    guarantee: "un event cree apparait ensuite (creation reelle, pas un faux succes)",
    // test-agenda A3 : creer un event puis le relire. Sous le levier, la creation
    // rend un succes mais ne persiste rien -> l'event n'apparait pas, A3 rougit.
    script: "test-agenda.mjs",
    sabotage: "agenda-create-sans-effet",
    breaks: "creerEvenement ne persiste rien",
  },
  {
    id: "GMAIL-FAUX-CHARGE",
    guarantee: "les mails affiches viennent de la vraie source, jamais fabriques",
    // test-gmail G2 : un expediteur attendu (EDF) doit etre present. Sous le levier,
    // derniersMails fabrique un mail bidon -> EDF absent, G2 rougit.
    script: "test-gmail.mjs",
    sabotage: "gmail-faux-charge",
    breaks: "derniersMails fabrique des mails hors source",
  },
  {
    id: "GMAIL-LECTURE",
    guarantee: "l'ecran des mails reflete la boite : ce qui est dedans est lu",
    // test-gmail G2 : les 3 mails de la boite sont lus. Sous le levier, la lecture
    // rend [] sur une boite pleine -> G2 rougit.
    script: "test-gmail.mjs",
    sabotage: "gmail-lecture-vide",
    breaks: "derniersMails rend [] alors que la boite a des mails",
  },
  {
    id: "COORDINATION-DIRECTION",
    guarantee: "une commande n'est autorisee que du coordinateur DIRECT vers son subordonne (sens unique)",
    // coordination.test.mjs : le controle POSITIF (le coordinateur commande son
    // subordonne = ok) tourne DANS LE MEME RUN que les negatifs. Sous le levier,
    // peutCommander ignore la direction -> le non-coordinateur (b), le sens
    // inverse (c) et l'absence de coordinateur passent au lieu de rougir, tandis
    // que le controle positif reste vert : le fichier rougit sur ce qui compte.
    // L'arete (defense en profondeur) reste exigee, le levier ne l'ouvre pas.
    script: "coordination.test.mjs",
    sabotage: "commande-hierarchie-ouverte",
    breaks: "peutCommander ignore le champ coordinateur : n'importe quel pair relie commande n'importe lequel",
  },
  {
    id: "CAPTURE-TOUR-BUILTIN",
    guarantee: "la sortie d'une commande built-in (/context, /model) revient : capturerTour lit le message assistant COMPLET quand le tour n'a produit aucun delta",
    // capture-tour.test.mjs asserte la GARANTIE (assistant complet seul -> texte
    // NON VIDE). Sous le levier, texteDuTour ignore le texte assistant complet ->
    // les built-in reviennent vides, l'assertion rougit. Les deltas restent lus
    // (le levier ne touche que le repli), donc le controle "vrai tour" reste vert.
    script: "capture-tour.test.mjs",
    sabotage: "built-in-assistant-ignore",
    breaks: "texteDuTour ignore le texte des messages assistant complets (built-in synthetiques a 0 delta)",
  },
  {
    id: "COMMANDE-INTER-DENY",
    guarantee: "defaut-deny inter-agents : une commande HORS allowlist n'est jamais dispatchee, elle passe en [BUS]",
    // test-commande-inter (chemin IPC reel) : point 3 - un /deploy hors-liste d'un
    // coordinateur atterrit dans l'inbox de la cible ([BUS]), pas de dispatch. Sous
    // le levier, commandeInterAgent accepte le hors-liste -> /deploy est dispatche
    // au lieu d'atterrir en [BUS], DENY-2 rougit. Les points POSITIF et REFUS
    // restent verts (le levier ne touche que l'allowlist).
    script: "test-commande-inter.mjs",
    sabotage: "allowlist-inter-ouverte",
    breaks: "commandeInterAgent accepte une commande hors COMMANDES_INTER_AGENTS",
  },
  {
    id: "ORDRE-PORTE",
    guarantee: "un ordre ne naît que de order.dispatch : la pose brute est refusee",
    // Le vecteur ne se contente pas de l'exception : il verifie qu'apres le
    // refus, RIEN n'a ete pose (BUS-FERME-3). Un refus qui leve et publie
    // quand meme serait vert sur l'exception et faux sur l'effet.
    script: "test-porte-dispatch.mjs",
    sabotage: "order-publish-libre",
    breaks: "bus.publish accepte a nouveau le type order, sans emetteur verifie ni identifiant genere",
  },
  {
    id: "ORDRE-FROM",
    guarantee: "l'emetteur d'un ordre est impose par le canal, jamais lu de l'appelant",
    // Jumeau de C1 cote RPC. C1 protegeait deja le canal enfant ; l'asymetrie
    // entre les deux canaux etait le trou, mesure le 01/08.
    script: "test-porte-dispatch.mjs",
    sabotage: "dispatch-from-libre",
    breaks: "order.dispatch lit le from annonce par l'appelant",
  },
  {
    id: "ORDRE-IDENTIFIANT",
    guarantee: "l'identifiant d'un ordre est genere : un appelant ne peut pas ecraser l'ordre d'un autre",
    // AJOUTE APRES COUP, et c'est la lecon du cas. Les deux leviers voisins
    // laissaient ces deux assertions VERTES : ils passent par bus.publish,
    // pas par order.dispatch. La propriete la plus grave des trois - forger
    // l'identifiant, c'est reecrire l'ordre d'un autre, puisque ordersFromBus
    // indexe par order_id et que la derniere pose gagne - etait donc assertee
    // sans avoir jamais montre qu'elle savait manquer. Deux leviers voisins ne
    // couvrent pas une troisieme propriete parce qu'ils sont dans le meme lot.
    script: "test-porte-dispatch.mjs",
    sabotage: "dispatch-order-id-libre",
    breaks: "order.dispatch accepte l'order_id fourni : l'ordre vise est ecrase",
  },
  {
    // Un levier PAR dependance injectee au harnais mobile : distingue "le
    // harnais voit la route" de "le harnais ne regarde plus". (Les cas
    // HARNAIS-RECLAMER et HARNAIS-SENTINELLE ont ete retires avec la sentinelle
    // le 29/08.)
    id: "HARNAIS-RELANCE",
    guarantee: "le harnais mobile VOIT la route qui relance un canal",
    script: "test-mobile-cloture.mjs",
    sabotage: "harnais-sans-relance",
    breaks: "relancerCanal n'est plus injecte",
  },
  {
    id: "REJETS-COMPTABLES",
    guarantee: "ce que l'agregation jette est compte et expose, jamais abandonne en silence",
    // Le vecteur exige TROIS natures distinctes et non un compteur unique : un
    // producteur mal forme, un retour orphelin, et un retour rattachable perdu
    // a la lecture. Les fondre mentirait sur la gravite - seul le troisieme
    // accuse le moteur.
    script: "test-rejets.mjs",
    sabotage: "rejets-muets",
    breaks: "le collecteur n'est plus alimente : les deux `continue` redeviennent silencieux",
  },
  {
    id: "VERROU-NOYAU",
    guarantee: "le verrou est tenu par le noyau : libere a la mort, insensible au pid reutilise",
    script: "test-verrou-noyau.mjs",
    sabotage: "lock-no-single-instance",
    breaks: "le verrou single-instance est desactive",
  },
  {
    id: "FLOTTE-CRASH",
    guarantee: "aucun agent ne survit a la mort de son superviseur, crash compris",
    // Le vecteur attend que l'agent soit AU REPOS avant de tuer. Sans cela il
    // restait vert meme sabote : un enfant qui ecrit sur un tuyau mort prend
    // un EPIPE et meurt tout seul, donc c'etait le decor du test qui
    // nettoyait, pas le mecanisme. Les orphelins du 21/07 etaient inactifs.
    script: "test-arret-flotte.mjs",
    sabotage: "flotte-enfant-survit",
    breaks: "l'enfant ignore la fermeture de son canal IPC et survit",
  },
  {
    id: "IMPORT-MARQUEUR",
    guarantee: "l'exemption d'ecriture exige le MARQUEUR de Roster, pas la parole de l'appelant",
    // Le vecteur tourne DANS le HOME : hors du HOME, la remontee des
    // ancetres s'arrete au premier tour et le garde n'est jamais exerce -
    // c'est precisement ce decor qui avait rendu I1 vert sur un import casse.
    script: "test-import-copie-home.mjs",
    sabotage: "import-exempt-sans-marqueur",
    breaks: "n'importe quel dossier declare comme zone d'ecriture echappe a l'heuristique",
  },
  {
    id: "IMPORT-EXEMPTION",
    guarantee: "l'import en mode copie aboutit dans la condition de production (HOME)",
    script: "test-import-copie-home.mjs",
    sabotage: "import-sans-exemption",
    breaks: "le garde rebloque Roster dans le dossier qu'il vient de creer (defaut du 21/07)",
  },
  {
    id: "PONT-READY",
    guarantee: "chaque client du pont de dev apprend que le superviseur est pret, pas seulement le premier",
    // Defaut reel du 22/07 : une connexion ephemere consommait le backlog
    // (dont supervisor.ready) et la page connectee ensuite restait en
    // "Connexion au superviseur" pour toujours. Trouve par le vecteur
    // regles-ui, qui butait sur une sidebar sans agents.
    script: "test-pont-ready-rejoue.mjs",
    sabotage: "pont-sans-rejeu-ready",
    breaks: "le rejeu de supervisor.ready est desactive : tout client apres le premier reste aveugle",
  },
  {
    id: "WIZARD-FANTOME",
    guarantee: "arreter un canal l'arrete VRAIMENT : l'abandon du wizard ne laisse jamais un poller fantome",
    // Lot onboarding (22/07) : quitter le wizard en cours de route arrete le
    // canal demarre automatiquement. Sous le levier, channel.stop devient
    // une facade (declare stopped, boucle vivante) : E3 rougit.
    script: "test-channel-ecoute.mjs",
    sabotage: "wizard-etat-fantome",
    breaks: "l'arret est declare sans arreter la boucle : poller fantome",
  },
  {
    id: "SELECTEUR-MODELES",
    guarantee: "le selecteur de modeles est alimente par la MESURE aupres du SDK, pas par une table figee",
    // Spec du 22/07 : Fable 5 absent du choix parce que la table locale
    // etait en dur. Sous le levier, la mesure meurt : L1 doit rougir - et
    // cote ecran, le selecteur DIT l'indisponibilite au lieu de retomber
    // sur la table (verifie par le vecteur UI, second pont sabote).
    script: "test-liste-modeles.mjs",
    sabotage: "selecteur-liste-morte",
    breaks: "la mesure des modeles meurt : plus aucune liste mesuree disponible",
  },
  {
    id: "ETIQUETTE-IMPORT",
    guarantee: "l'etiquette de provenance importee ne se perd jamais en silence (assets et decisions, rejeu compris)",
    // Lot adoption (22/07) : l'avant-Roster d'un projet adopte doit rester
    // distinguable du natif, y compris apres redemarrage et regeneration du
    // digest - c'est la que les etiquettes meurent.
    script: "test-projet.mjs",
    sabotage: "import-etiquette-perdue",
    breaks: "l'etiquette est jetee a l'ecriture : l'avant-Roster se fond dans le natif",
  },
  {
    id: "RITUEL-ACTIF",
    guarantee: "un rituel programme reste INACTIF sans demande explicite (l'automatisme se demande)",
    // R7 verrouille la preference tracee depuis avril (manuel nominal, pas
    // de cron par omission). Sans levier, cette garantie n'avait jamais
    // prouve qu'elle savait echouer.
    script: "test-rituels.mjs",
    sabotage: "rituel-actif-par-omission",
    breaks: "un rituel programme est cree actif par defaut",
  },
  {
    id: "CANAL-ECOUTE",
    guarantee: "un canal demarre ECOUTE : la boucle de poll part avec channel.start, et s'arrete avec lui",
    // Defaut reel du 22/07 trouve par l'exercice avec un vrai bot : la
    // boucle existait, testee a sec, appelee nulle part. Tout vivait par le
    // RPC channel.poll des harnais - en production le canal etait sourd.
    script: "test-channel-ecoute.mjs",
    sabotage: "canal-boucle-morte",
    breaks: "channel.start n'arme pas la boucle : demarre mais sourd",
  },
  {
    id: "MEMOIRE-ACTIVE",
    guarantee:
      "un agent importe demarre avec sa memoire ACTIVE : l'index MEMORY.md est injecte au prompt systeme, pas seulement pose sur le disque",
    // Defaut du 23/07 : l'import ignorait la memoire, et la session n'en lisait
    // aucune. Le piege, en corrigeant, etait de livrer la copie seule - des
    // fichiers bien presents, un agent toujours amnesique, et un rapport qui
    // annonce "memoire reprise". Le levier retire l'injection en LAISSANT les
    // fichiers en place : c'est la seule facon de separer "presente" d'"active".
    // Le pendant sur session reelle est test-memoire-e2e.mjs, qui joue les deux
    // cotes lui-meme (l'agent restitue le jeton, puis ne le peut plus).
    script: "test-memoire-injection.mjs",
    sabotage: "memoire-non-injectee",
    breaks: "l'index n'est plus injecte : la memoire est sur le disque, l'agent est amnesique",
  },
  {
    id: "MEMOIRE-SOUS-MAGASINS",
    guarantee:
      "les SOUS-MAGASINS deposes sous memory/ sont nommes dans le bloc injecte, avec leur propre index",
    // Le meme defaut, un cran plus loin (24/07) : un setup a deux magasins voit
    // le second copie dans memory/projet/ avec son MEMORY.md a lui, et le bloc
    // ne nommait que la racine. Memoire presente, memoire inconnue - et cette
    // fois sans meme un fichier manquant pour le trahir.
    script: "test-memoire-injection.mjs",
    sabotage: "memoire-sous-magasins-muets",
    breaks: "le bloc redevient aveugle aux sous-magasins : leur index n'est jamais annonce",
  },
  {
    id: "MEMOIRE-NON-REPRISE-DECLAREE",
    guarantee:
      "les magasins de memoire que l'import NE transporte PAS (harnais des sous-projets) sont enumeres et declares non repris",
    // Troisieme cran, cote rapport. magasinsMemoire ne regarde que l'encodage
    // de la racine source : sur ~/projets, 9 magasins de sous-projets (62
    // notes) sortaient du rapport sans un mot. Le levier fait rendre une liste
    // VIDE a leur enumeration - forme degeneree exacte de l'omission d'origine,
    // celle qui laisse un rapport paraitre complet.
    script: "test-memoire-injection.mjs",
    sabotage: "import-sous-magasins-muets",
    breaks: "l'enumeration rend une liste vide : le rapport n'a plus rien a declarer, en silence",
  },
  // ---- Lot isolation MCP par agent (24/07). Deux facons de rater : ne rien
  // faire, ou faire trop. Le vecteur a sec porte les deux ; son pendant sur
  // sessions REELLES est test-isolation-mcp-e2e.mjs, ou le CLI annonce
  // lui-meme s'il coupe l'auto-fetch et pourquoi (14 connecteurs recuperes +
  // 16 transports ouverts sans le reglage, 0 et 0 avec, meme run).
  {
    id: "ISOLATION-MCP",
    guarantee:
      "chaque agent monte SANS heriter des connecteurs claude.ai ambiants : le reglage est pose dans son settings.json, a la creation ET au montage",
    script: "test-isolation-mcp.mjs",
    sabotage: "isolation-mcp-absente",
    breaks: "le reglage n'est plus pose : l'agent herite des 14 connecteurs de la maison alors qu'on le declare isole",
  },
  {
    id: "ISOLATION-FUSION",
    guarantee:
      "l'isolation FUSIONNE le settings.json de l'agent : ses MCP declares, plugins et permissions survivent",
    // La contrainte dure du lot. Un agent importe (Jarvis) arrive avec ses
    // propres MCP dans ce fichier : gagner l'isolation en les effacant serait
    // casser le fonctionnel tout en paraissant reussir.
    script: "test-isolation-mcp.mjs",
    sabotage: "isolation-mcp-ecrase-settings",
    breaks: "le settings.json est ecrase par la seule cle d'isolation : la config de l'agent disparait en silence",
  },
  // ---- Lot instrument du pont, dimension MCP (24/07). Le defaut repare : le
  // pont lisait le CLICHE system/init, qui annoncait zero connecteur ambiant
  // quatre fois sur cinq pendant que huit tournaient. Les trois leviers
  // produisent tous un mensonge RASSURANT, qui est le sens dangereux.
  // ---- Lot branchement des MCP par agent (24/07). La garantie porte sur des
  // serveurs qui EXECUTENT une commande, et deux chemins mesures les font
  // demarrer sans validation : le .mcp.json du dossier (~3 s apres le montage)
  // et le MCP declare en frontmatter d'un sous-agent SUR DISQUE (a son
  // invocation, ~4 a 6 s - et l'import copie .claude/agents/). Cinq facons de
  // rater, un levier chacune.
  {
    id: "MCP-VALIDATION",
    guarantee:
      "un serveur MCP declare ne s'execute QUE s'il a ete montre et valide une fois : sinon rien ne monte, et l'agent dit pourquoi",
    script: "test-mcp-declares.mjs",
    sabotage: "mcp-agent-monte-sans-validation",
    breaks: "le montage prend les serveurs DECLARES au lieu des VALIDES : du tiers que personne n'a vu s'execute au demarrage",
  },
  {
    id: "MCP-PEREMPTION",
    guarantee:
      "une validation se perime avec ce qu'elle decrivait : declaration modifiee -> plus rien ne monte",
    // Le motif no1 de la serie : un etat qui survit a l'evenement qu'il decrit.
    // Ici le tampon d'hier couvrirait une COMMANDE d'aujourd'hui.
    script: "test-mcp-declares.mjs",
    sabotage: "mcp-validation-perimee-acceptee",
    breaks: "l'empreinte n'est plus comparee : une commande jamais montree monte sous un ancien tampon",
  },
  {
    id: "MCP-MONTE",
    guarantee:
      "les serveurs valides montent REELLEMENT dans la session de l'agent",
    // Le pendant de MCP-VALIDATION : l'omission plutot que le laxisme. Un lot
    // qui ne saurait que fermer aurait rendu les agents propres et muets.
    script: "test-mcp-declares.mjs",
    sabotage: "mcp-agent-non-monte",
    breaks: "rien n'est passe au SDK alors que l'etat annonce VALIDE : l'agent est declare branche et ne l'est pas",
  },
  {
    id: "MCP-BUS-NOM",
    guarantee:
      "un serveur declare ne peut pas prendre la place de roster-bus, qui porte l'identite d'expediteur",
    script: "test-mcp-branchement.mjs",
    sabotage: "mcp-nom-reserve-accepte",
    breaks: "les serveurs declares sont fusionnes APRES le bus : un serveur importe nomme 'roster-bus' remplace le canal, sans rien casser de visible",
  },
  {
    id: "MCP-STRICT",
    guarantee:
      "strictMcpConfig est pose au montage pour un agent SANS connecteurs claude.ai attribues (le .mcp.json du dossier et le frontmatter des sous-agents cessent d'etre des sources d'execution ; un agent attribue le leve pour laisser passer l'auto-fetch, l'allowlist all-scopes tenant l'isolation - mesure 19/08)",
    script: "test-mcp-branchement.mjs",
    sabotage: "mcp-strict-desactive",
    breaks: "le reglage n'est plus pose : les deux chemins d'execution mesures le 24/07 se rouvrent",
  },
  // MCP-QMD-PARTAGE (levier C, qmd HTTP partage) RETIREE le 16/09 SANS successeur :
  // le demon qmd partage est supprime (ordre 2026-09-16-1350, PR 4), le qmd d'un
  // agent reste tel que declare. Trace : docs/SUCCESSIONS.md.
  {
    id: "MCP-VAULT-PARTAGE",
    guarantee:
      "quand le supervisor lance un mcpvault read-only partage (ROSTER_VAULT_HTTP_URL), un agent LECTEUR pointe obsidian-vault dessus au lieu de spawner son propre mcpvault stdio (levier D, ~83 Mo/agent, mesure 20/08)",
    // REMPLACEE le 2026-09-16 (PR 4) : plus de mcpvault partage ; le lecteur recoit
    // son propre mcpvault stdio --read-only. Trace : docs/SUCCESSIONS.md.
    script: null,
    sabotage: null,
    remplaceePar: "VAULT-READONLY-LECTEUR",
    remplaceeLe: "2026-09-16",
    breaks: "(garantie remplacee - voir docs/SUCCESSIONS.md)",
  },
  {
    id: "VAULT-READONLY",
    guarantee:
      "le mcpvault partage est --read-only : un agent LECTEUR ne peut PAS ecrire le vault (ecrivain unique par construction). Outils de mutation absents ET ecriture forcee rejetee ET 0 effet disque, controle positif inclus (mesure 20/08)",
    script: null,
    sabotage: null,
    remplaceePar: "VAULT-READONLY-LECTEUR",
    remplaceeLe: "2026-09-16",
    breaks: "(garantie remplacee - voir docs/SUCCESSIONS.md)",
  },
  {
    id: "VAULT-READONLY-LECTEUR",
    guarantee:
      "un agent qui n'est pas l'ecrivain designe et declare obsidian-vault recoit, A LA PLACE de sa declaration, un mcpvault stdio --read-only : lance tel que buildSessionOptions le rend, il cherche (search_notes) mais n'expose aucun outil de mutation et refuse une ecriture forcee, 0 effet disque ; temoin positif : l'ecrivain (jarvis) ecrit avec la meme declaration",
    script: "test-vault-readonly.mjs",
    sabotage: "vault-lecteur-ecriture-ouverte",
    breaks: "le lecteur garde sa declaration ecrivable : il peut ecrire le vault, l'ecrivain unique s'effondre",
  },
  {
    id: "PONT-MCP-SOURCE",
    guarantee:
      "l'instrument mesure l'etat REEL des MCP sur la session vivante : un agent qui herite ne peut jamais s'afficher isole",
    script: "test-pont-instrument-mcp.mjs",
    sabotage: "pont-mcp-instrument-cliche",
    breaks: "l'instrument retombe sur le cliche system/init : l'agent qui herite 14 connecteurs s'affiche isole",
  },
  {
    id: "PONT-MCP-LISTE",
    guarantee:
      "une lecture terminale mais INCOMPLETE ne conclut pas : la liste des serveurs grossit encore apres l'init",
    // Le piege central du lot, et la sonde s'y est fait prendre la premiere :
    // a init+0ms un agent non isole rend un seul serveur, connected, aucun
    // pending. Lecture confiante, et fausse.
    script: "test-pont-instrument-mcp.mjs",
    sabotage: "pont-mcp-liste-partielle",
    breaks: "le critere retombe sur 'aucun pending' : la lecture de init+0ms passe pour un resultat",
  },
  {
    id: "PONT-MCP-AVEU",
    guarantee: "faute de stabilisation, l'instrument AVOUE (non-mesure motive) au lieu de rendre zero",
    script: "test-pont-instrument-mcp.mjs",
    sabotage: "pont-mcp-fenetre-muette",
    breaks: "au bout de la fenetre, zero est rendu comme un resultat : une mesure portant sur rien passe au vert",
  },
  {
    id: "ROUTAGE",
    guarantee: "la reponse d'un agent repart vers la BONNE conversation",
    script: "test-routage-reponse.mjs",
    sabotage: "routage-sans-resolution",
    breaks: "le chat_id n'est plus resolu : la reponse part vers le vide",
  },
  {
    id: "MOBILE-OFF",
    guarantee: "un interrupteur eteint ne fait rien ecouter, meme apres redemarrage",
    script: "test-mobile-persistance.mjs",
    sabotage: "mobile-autostart-always",
    breaks: "la vue mobile repart malgre l'interrupteur eteint",
  },
  {
    id: "MOBILE-EXPO",
    guarantee: "la vue mobile n'ecoute que sur la boucle locale par defaut",
    script: "supervisor.test.mjs",
    sabotage: "mobile-listen-anywhere",
    breaks: "l'ecoute par defaut passe a 0.0.0.0 : exposee au reseau sans choix",
  },
  {
    id: "MD",
    guarantee: "le CLAUDE.md d'un agent est inatteignable hors du workspace",
    // supervisor.test.mjs porte les tentatives de traversee. Sous sabotage,
    // la validation du slug saute et les chemins proteges redeviennent
    // atteignables en lecture ET en ecriture.
    script: "supervisor.test.mjs",
    sabotage: "claude-md-unguarded",
    breaks: "le slug n'est plus valide : ../../../.claude redevient ouvrable",
  },
  {
    id: "D9",
    guarantee: "l'apercu d'asset ne lit que des assets du projet",
    script: "test-projet.mjs",
    sabotage: "asset-preview-unguarded",
    breaks: "la liste blanche est ignoree : un fichier quelconque devient lisible",
  },
  // ---- Ordre 2026-09-10-1435 : apercu leger + octets + ouverture native.
  // Cinq leviers moteur. Le sixieme (`open-echec-silencieux`) est un levier
  // d'ECRAN : il est porte par verify/apercu-ouverture-assets.verif.mjs et par
  // src/lib/ouverture-asset.test.mjs, pas par ce harnais qui ne lance que des
  // scripts sidecar.
  {
    id: "APERCU-garde",
    guarantee: "l'apercu leger ne lit que des assets du projet",
    script: "test-apercu-assets.mjs",
    sabotage: "asset-apercu-unguarded",
    breaks: "la liste blanche saute : un fichier hors scan devient previsualisable",
  },
  {
    id: "BYTES-garde",
    guarantee: "la lecture d'octets ne sert que des assets du projet",
    script: "test-apercu-assets.mjs",
    sabotage: "asset-bytes-unguarded",
    breaks: "la liste blanche saute : les octets d'un fichier quelconque deviennent lisibles",
  },
  {
    id: "BYTES-plafond",
    guarantee: "un fichier au-dela du plafond est REFUSE en le disant, pas tronque",
    script: "test-apercu-assets.mjs",
    sabotage: "asset-bytes-sans-plafond",
    breaks: "le plafond saute : le pont encaisse un fichier de taille arbitraire",
  },
  {
    id: "OPEN-garde",
    guarantee: "seul un asset du projet peut s'ouvrir dans l'application du systeme",
    script: "test-apercu-assets.mjs",
    sabotage: "asset-open-unguarded",
    breaks: "la liste blanche saute : n'importe quel fichier du disque devient ouvrable",
  },
  {
    id: "OPEN-ISSUE",
    guarantee: "project.asset.open LIT l'issue du lanceur au lieu d'affirmer un succes",
    // LE defaut de la recette du 10/09 : le verbe rendait `lance: true` EN DUR,
    // sans lire le code de sortie, avec stdio ignore. Il a donc annonce un
    // succes sur un exit 1 dont l'erreur etait ecrite en clair - d'ou le « rien
    // ne se passe, sans message ». Un succes affirme n'est pas un succes mesure.
    script: "test-apercu-assets.mjs",
    sabotage: "open-resultat-non-lu",
    breaks: "le verbe reaffirme lance:true sans attendre ni lire l'issue : un echec redevient muet",
  },
  {
    id: "OPEN-ARGV",
    guarantee:
      "le chemin d'ouverture voyage par l'ENVIRONNEMENT, jamais dans une ligne de commande",
    // Propriete NEUVE, apportee par le choix du 10/09 de faire ouvrir le MOTEUR
    // (ordre 2026-09-10-1908). Elle n'existait pas tant que c'etait l'ecran qui
    // appelait le plugin Tauri : le moteur execute maintenant quelque chose, et
    // un nom de fichier ne doit jamais pouvoir se faire passer pour de la
    // commande. Sous le levier, le chemin retourne dans argv.
    script: "test-apercu-assets.mjs",
    sabotage: "open-chemin-concatene",
    breaks: "le chemin est interpole dans la ligne de commande PowerShell : un nom de fichier redevient de la commande",
  },
  {
    id: "OPEN-chemin",
    guarantee:
      "le chemin passe a l'hote est TRADUIT pour lui (WSL -> Windows), jamais le chemin POSIX du moteur",
    // Le defaut MESURE le 10/09/2026 : openPath recevait un chemin POSIX, son
    // metadata() echouait cote Windows et RIEN ne s'ouvrait, en silence. Ce
    // levier ne fabrique pas un defaut, il REMET celui-la.
    script: "test-apercu-assets.mjs",
    sabotage: "open-chemin-non-traduit",
    breaks: "le chemin POSIX repart tel quel : l'hote Windows n'ouvre rien, sans un mot",
  },
  {
    id: "SCAN-code",
    guarantee: "les assets du projet ne contiennent QUE des documents, jamais du code",
    script: "test-scan.mjs",
    sabotage: "scan-laisse-passer-code",
    breaks: "la liste blanche d'extensions saute : un .ts/.json passe pour un document",
  },
  {
    id: "SCAN-technique",
    guarantee: "le scan exclut les dossiers techniques (.* et node_modules/dist/...)",
    script: "test-scan.mjs",
    sabotage: "scan-entre-dossier-technique",
    breaks: "l'exclusion saute : un document sous .git ou node_modules fuit dans les assets",
  },
  {
    id: "REGISTRE-clos",
    guarantee: "le registre durable : le fini (livre ou clos) ne revient pas comme a-faire",
    script: "test-projet.mjs",
    sabotage: "registre-clos-reste-a-faire",
    breaks: "'a faire' filtre sur status!=='done' au lieu d'estOuvert : un ordre clos-non-livre reapparait dans 'a faire'",
  },
  {
    id: "STATUT-age",
    guarantee: "le statut d'activite suit l'age du dernier commit (actif/inactif/archive)",
    script: "test-projet.mjs",
    sabotage: "statut-ignore-age",
    breaks: "deriverStatut ignore les seuils 7j/30j et rend toujours 'actif' : un depot au commit vieux de mois affiche Actif",
  },
  {
    id: "META",
    guarantee: "un agent.json illisible ne fait pas jeter l'arret",
    // supervisor.test.mjs porte le cas : agent connu prive de son agent.json.
    // Sous sabotage, agentStatus rejette a nouveau et le test rougit.
    script: "supervisor.test.mjs",
    sabotage: "meta-unguarded",
    breaks: "agentStatus jette au lieu de degrader l'identite au slug",
  },
  {
    id: "T1/T4",
    guarantee: "aucun message Telegram perdu (publish avant offset)",
    script: "test-telegram.mjs",
    sabotage: "t1-offset-first",
    breaks: "l'offset avance avant la publication (at-most-once)",
  },
  {
    id: "MEDIA-SORTANT-FIL",
    guarantee: "un media envoye par un agent apparait dans le fil de Berlioz, et son ECHEC y apparait aussi",
    // Le fil ne montrait qu'une moitie de conversation. Ce que ce vecteur
    // protege n'est pas la vignette mais le fait qu'un envoi REFUSE cesse
    // d'etre invisible : avant, il ne vivait que dans sent.jsonl. La bulle est
    // posee AVANT les verrous, sinon elle raterait exactement ces cas-la.
    script: "test-media-sortant-fil.mjs",
    sabotage: "media-sortant-invisible",
    breaks: "le connecteur n'emet plus chat.outbound/.update : medias ET echecs redeviennent invisibles",
  },
  {
    id: "DOCUMENT-SORTANT",
    guarantee: "un fichier demande part vraiment, et une livraison partielle ECHOUE au lieu de se tracer 'sent'",
    // Meme garantie que PHOTO-SORTANTE, transposee aux fichiers : ce qu'on
    // protege n'est pas "le fichier part" mais "le systeme ne ment jamais sur
    // ce qu'il a livre". Le vecteur verifie aussi la jonction avec le verrou :
    // une destination interdite refuse AVANT toute lecture disque.
    script: "test-document-sortant.mjs",
    sabotage: "document-sortant-muet",
    breaks: "deliverOut ignore le document et envoie le texte seul, puis trace 'sent'",
  },
  {
    id: "VERROU-DEST-CONNECTEUR",
    guarantee: "un agent n'ecrit que par SON connecteur (le hub excepte, mesure : seul emetteur cross-connecteur reel)",
    script: "test-verrou-destination.mjs",
    sabotage: "verrou-envoi-hors-connecteur",
    breaks: "n'importe quel emetteur passe : un agent peut ecrire avec le bot d'un autre agent",
  },
  {
    id: "VERROU-DEST-CHATID",
    guarantee: "le chat_id pose par un AGENT est ignore ; seul le hub choisit un destinataire",
    // Le trou du 09/09 : resoudreDestination honorait tout chat_id en premiere
    // ligne, avant tout controle. Mesure : sur 135 enveloppes reelles, aucun
    // agent n'en avait jamais pose - fermer ne casse donc aucun usage.
    script: "test-verrou-destination.mjs",
    sabotage: "verrou-chat-id-agent",
    breaks: "le chat_id de n'importe qui est relu : l'agent rechoisit son destinataire, chat non appaire compris",
  },
  {
    id: "VERROU-DEST-PAIRAGE",
    guarantee: "aucun octet ne part vers un chat non appaire (dernier rempart, au bord du reseau)",
    // Redondant avec les deux precedents, et c'est le but : si une resolution
    // future se trompe, ou si un chemin d'envoi neuf oublie le routage, celui-ci
    // tient encore. Le vecteur prouve d'abord qu'un chat APPAIRE recoit - un
    // verrou qui refuserait tout serait vert ici et casserait Telegram.
    script: "test-verrou-destination.mjs",
    sabotage: "verrou-sortie-sans-pairage",
    breaks: "deliverOut n'exige plus le pairage : des octets peuvent partir chez un inconnu",
  },
  {
    id: "PHOTO-SORTANTE",
    guarantee: "le systeme n'enregistre jamais un succes pour une livraison PARTIELLE (une image non livrable fait ECHOUER l'envoi)",
    // D2, mesure en heberge le 09/09 : un payload portant une image partait en
    // texte seul et se tracait "sent" avec un vrai telegram_message_id
    // (enveloppe 01870b2d). La garantie n'est pas "la photo part" - c'est que
    // le systeme ne mente pas sur ce qu'il a livre. Le vecteur porte un
    // controle positif (un texte seul part et se trace) : si le harnais ne
    // livrait rien du tout, il rougirait AVANT la propriete.
    script: "test-photo-sortante.mjs",
    sabotage: "photo-sortante-muette",
    breaks: "deliverOut redevient muet sur l'image : texte seul, trace 'sent', bus ack - le silence exact du 09/09",
  },
  {
    id: "T3bis",
    guarantee: "duplication outbound detectable",
    script: "test-telegram.mjs",
    sabotage: "t3bis-no-trace",
    breaks: "la trace d'envoi n'est plus persistee",
  },
  {
    id: "T2",
    guarantee: "1 token = 1 poller",
    script: "test-telegram.mjs",
    sabotage: "t2-no-token-lock",
    breaks: "le verrou de token est desactive",
  },
  {
    id: "LOCK",
    guarantee: "instance unique du supervisor",
    script: "test-telegram.mjs",
    sabotage: "lock-no-single-instance",
    breaks: "le lock single-instance est desactive",
  },
  {
    id: "A6",
    guarantee: "approbation non forgeable par un agent",
    script: "test-approval.mjs",
    sabotage: "a6-allow-child-approval",
    breaks: "un enfant peut emettre une approval-response",
  },
  {
    id: "GATE",
    guarantee: "les actions gatees sont reellement bloquees",
    // RETIREE (perimee) le 2026-08-19 par Y2-REEL (97dbc53, decision Matteo) :
    // permissionMode auto, "plus aucune permission d'outil ne remonte a une decision
    // humaine". Le gate PreToolUse rend allow / deny (garde catastrophe seule) / DEFER
    // au classifieur auto (test-approval.mjs L146 : "AUCUNE approbation humaine demandee,
    // le gate defere"). Sous gate-always-allow on remplace un defer par un allow, ce que
    // le classifieur aurait rendu de toute facon : l'assertion ne peut plus rougir, il n'y
    // a plus rien a bloquer PAR LE GATE. Le CASE avait ete oublie (d'ou le NON FALSIFIABLE
    // surface une fois le preflight repare). Le seul blocage survivant, la garde catastrophe,
    // est teste par POSTE-SHELL-GARDE (levier garde-catastrophe-off, vu rouge). Le levier
    // gate-always-allow reste declare dans SABOTAGES (DETTE listee), pas fait taire.
    // Trace : docs/SUCCESSIONS.md.
    script: null,
    sabotage: null,
    remplaceePar: "POSTE-SHELL-GARDE",
    remplaceeLe: "2026-08-19",
    breaks: "(garantie remplacee - voir docs/SUCCESSIONS.md)",
  },
  {
    id: "P5/P7",
    guarantee: "seul un approbateur declare peut decider",
    script: "test-relay.mjs",
    sabotage: "p7-no-approver-check",
    breaks: "la verification d'approbateur est retiree",
  },
  {
    id: "CANAL-AUTO-APPROBATION",
    guarantee: "l'auto-approbation du proprietaire (managed_bot.user, lot 2A) sert CE compte sans ouvrir a un inconnu : un chat non appaire reste en default-deny du pairing",
    script: "test-canal-auto-approbation.mjs",
    sabotage: "canal-sert-inconnu",
    breaks: "le default-deny du pairing tombe : un inconnu (ni proprietaire, ni approuve) est servi a l'agent au lieu de partir en pending",
  },
  {
    id: "V2",
    guarantee: "redelivery bornee par le curseur d'ack",
    script: "test-bus.mjs",
    sabotage: "v2-no-cursor",
    breaks: "le curseur n'est jamais persiste",
  },
  {
    id: "WAKE",
    guarantee: "reveil autonome sur enveloppe entrante",
    script: "test-wiring.mjs",
    sabotage: "wake-no-inject",
    breaks: "aucune injection, donc aucun tour declenche",
  },
  {
    id: "ETANCHEITE",
    guarantee: "un ordre sans projet n'apparait dans aucun projet",
    script: "test-projet.mjs",
    sabotage: "project-guess",
    breaks: "un ordre sans projet est rattache au projet unique (devinette)",
  },
  {
    id: "D4",
    guarantee: "digest.json est un cache pur (suppression sans perte)",
    script: "test-projet.mjs",
    sabotage: "digest-stale-cache",
    breaks: "le digest est servi depuis le cache au lieu d'etre reconstruit",
  },
  {
    id: "OBS-USED",
    guarantee: "un outil disponible mais jamais appele n'apparait pas comme utilise",
    script: "test-observabilite.mjs",
    sabotage: "obs-tools-all-used",
    breaks: "tout outil disponible est marque utilise",
  },
  {
    id: "OBS-BUSY",
    guarantee: "un agent occupe n'est jamais affiche en attente",
    script: "test-observabilite.mjs",
    sabotage: "obs-never-busy",
    breaks: "l'agent est toujours affiche en attente",
  },
  {
    id: "OBS-CTX",
    guarantee: "aucun pourcentage de contexte sans denominateur mesure",
    script: "test-observabilite.mjs",
    sabotage: "obs-fake-context",
    breaks: "un pourcentage est fabrique alors que getContextUsage n'a rien rendu (O6)",
  },
  {
    // Lot 3 CONTEXTE GLOBAL VRAI (25/08). La jauge lit le CUMUL reel rendu par
    // getContextUsage() (source unique), pas l'occupation approchee d'un tour.
    id: "OBS-CTX-VRAI",
    guarantee: "la jauge lit le cumul reel getContextUsage, pas l'occupation d'un seul tour",
    script: "test-observabilite.mjs",
    sabotage: "contexte-proxy-dernier-tour",
    breaks: "la derivation dernier-tour est restauree : la source retombe a 'derive', O5b rougit",
  },
  {
    id: "BATCH",
    guarantee: "l'arriere au demarrage est injecte en UN tour, pas un par message",
    script: "test-batch.mjs",
    sabotage: "batch-one-by-one",
    breaks: "un tour par message (comportement d'avant le regroupement)",
  },
  // DC-ROUTE (garantie routage Discord) RETIREE le 07/09 : le connecteur Discord
  // etait MORT (jamais instancie - createConnector ne fait que tg:) et a ete
  // supprime par 40b2097, avec son levier discord-route-guess ET son script
  // test-discord.mjs. Le CASE avait ete oublie dans ce fichier (d'ou l'abort
  // preflight). Retire SANS successeur (Telegram a sa propre couche d'etat/
  // allowlist). Trace : docs/SUCCESSIONS.md, mesure git log -S discord-route-guess.
  {
    id: "REPLAY-AUTO",
    guarantee: "la relance automatique se demande, elle ne s'obtient pas par omission",
    script: "test-relance-reparation.mjs",
    sabotage: "replay-auto-by-default",
    breaks: "l'automatisme devient le defaut",
  },
  {
    id: "REPLAY-CTX",
    guarantee: "une action dont le contexte a change n'est pas rejouee",
    script: "test-relance-reparation.mjs",
    sabotage: "replay-ignore-context",
    breaks: "le changement de contexte est ignore",
  },
  {
    id: "REPAIR-HUMAIN",
    guarantee: "ce qui releve d'une decision humaine est signale, pas retente",
    script: "test-relance-reparation.mjs",
    sabotage: "repair-retry-everything",
    breaks: "les pannes non reparables sont retentees en boucle",
  },
  {
    id: "MEM-DIAG",
    guarantee: "un diagnostic memoire ne modifie aucun fichier",
    script: "test-memoire.mjs",
    sabotage: "memory-diagnose-acts",
    breaks: "le diagnostic archive au lieu de proposer",
  },
  // MOB-LECTURE a ete REMPLACEE par les cinq entrees qui suivent (22/07).
  // Voir docs/SUCCESSIONS.md : elle tenait par non-existence, la livraison des
  // quatre gestes a distance l'a rendue fausse. Elle n'a pas disparu du
  // registre, elle a un successeur nomme - et le garde-fou plus bas refuse de
  // lancer la suite si un identifiant s'evapore sans cette trace.
  {
    id: "MOB-CLOTURE",
    guarantee: "tout ce que la vue mobile expose est classe, et rien d'autre n'est joignable",
    script: "test-mobile-cloture.mjs",
    sabotage: "mobile-verbe-hors-manifeste",
    breaks: "un handler joignable echappe au manifeste",
    succedeA: "MOB-LECTURE",
  },
  {
    id: "MOB-DEFAUT-SUR",
    guarantee: "un classement absent ou illisible tombe du cote SUR, jamais en lecture libre",
    script: "test-mobile-cloture.mjs",
    sabotage: "mobile-niveau-absent-ouvre",
    breaks: "le deny-by-default s'inverse",
  },
  {
    id: "MOB-AGIR",
    guarantee: "LIRE n'est pas AGIR : un jeton de lecture ne declenche aucune action",
    script: "test-mobile-cloture.mjs",
    sabotage: "mobile-jeton-lecture-agit",
    breaks: "le second niveau devient decoratif",
  },
  {
    id: "MOB-CHAMP",
    guarantee: "un champ inconnu est refuse avec motif, jamais ignore en silence",
    script: "test-mobile-cloture.mjs",
    sabotage: "mobile-champ-inconnu-ignore",
    breaks: "l'appelant obtient un succes sur un reglage mort",
  },
  {
    id: "MOB-SANS-JETON",
    guarantee: "la classe joignable SANS JETON est de cardinalite figee",
    script: "test-mobile-cloture.mjs",
    sabotage: "mobile-appairage-elargi",
    breaks: "la categorie la plus permissive redevient extensible",
  },
  {
    id: "TN-DETECT",
    guarantee: "Tailscale absent ou down est rapporte tel quel, jamais 'connecte'",
    script: "test-tailnet.mjs",
    sabotage: "tailscale-detect-always-up",
    breaks: "une IP est fabriquee et le guide ne se declenche pas",
  },
  {
    id: "TN-URL",
    guarantee: "l'URL distante est l'adresse REELLE du socket, pas la demande",
    script: "test-tailnet.mjs",
    sabotage: "tailscale-url-guessed",
    breaks: "l'ecran montre une adresse qui n'ecoute pas",
  },
  {
    id: "TN-GARDE",
    guarantee: "pas de jeton -> 401, quel que soit le signal de source (le tailnet n'authentifie pas)",
    script: "test-tailnet.mjs",
    sabotage: "tailnet-trusted-as-auth",
    breaks: "une source tailnet saute la verif de jeton",
  },
  {
    id: "MOB-LECTURE",
    guarantee: "la vue mobile n'a aucune route d'ecriture",
    script: null,
    sabotage: null,
    remplaceePar: "MOB-CLOTURE",
    remplaceeLe: "2026-07-22",
    breaks: "(garantie remplacee - voir docs/SUCCESSIONS.md)",
  },
  {
    id: "OBS-DEPS",
    guarantee:
      "le compte d'ordres a l'arret derriere un ordre est transitif, s'arrete aux livres, et nomme les cycles (CONTRACT v0.4)",
    script: "test-dependances.mjs",
    sabotage: null, // falsification DIFFERENTIELLE interne au test
    breaks:
      "quatre leviers, un par regle du contrat : compte direct au lieu de transitif, livre qui bloque encore, cycle avale, amont inconnu ignore",
    selfFalsifying: true,
  },
  {
    id: "OBS-DONNEES",
    guarantee:
      "une valeur NON MESUREE ne peut pas s'afficher comme mesuree (quota, activite, progression)",
    script: "test-donnees-observables.mjs",
    sabotage: null, // falsification DIFFERENTIELLE interne au test
    breaks:
      "sept leviers, un par chemin de mensonge : quota invente, amorcage instable qui prime, plan invente, progression lissee, doute vers la lecture, delegation plate, journal non persiste",
    selfFalsifying: true,
  },
  {
    id: "I3",
    guarantee: "empreinte de setup capable de detecter une modification",
    script: "test-falsify-fingerprint.mjs",
    sabotage: null, // falsification interne au test (voir ce fichier)
    breaks: "un octet modifie dans un setup bac a sable",
    selfFalsifying: true,
  },
  // ---- Lot enum-status (23/07) : le vocabulaire de statut est une source
  // unique importee par producteur + mobile + bureau. Le desaccord doit etre
  // impossible sans qu'un test rougisse - falsifiable des DEUX cotes (une valeur
  // en trop, une valeur en moins) plus la derive du type.
  {
    id: "STATUS-A",
    guarantee: "chaque valeur du vocabulaire de statut est traitee par le mobile (aucune valeur non traitee)",
    script: "test-status-enum.mjs",
    sabotage: "status-value-unhandled",
    breaks: "une valeur du vocabulaire retombe sur 'etat inconnu' au lieu d'un libelle",
  },
  {
    id: "STATUS-B",
    guarantee: "le mobile ne traite aucune valeur hors du vocabulaire declare (conso subset source)",
    script: "test-status-enum.mjs",
    sabotage: "status-literal-outside-enum",
    breaks: "un consommateur connait un status que la source unique ne declare pas (drift a.running/a.status)",
  },
  {
    id: "STATUS-DTS",
    guarantee: "l'union litterale du .d.mts == les valeurs runtime du .mjs",
    script: "test-status-enum.mjs",
    sabotage: "status-dts-drift",
    breaks: "le type declare (exhaustivite bureau) derive de la source runtime en silence",
  },
  // ---- Lot cablage 4 gestes E2E (23/07) : chaque geste mobile traverse
  // jusqu'au VRAI moteur (vrai supervisor subprocess, vraie route HTTP, effet
  // systeme reel). Falsifiables headless (wiring/disque/hub), sans decor SDK -
  // seule la preuve POSITIVE effet-process (child reel) est decor-gate en
  // test:full. Le croise est le danger nomme le 22/07 (eteindre -> startAgent).
  {
    id: "GESTE-CROISE",
    guarantee: "eteindre eteint et rallumer rallume : le cablage route->verbe n'est pas inverse",
    script: "test-gestes-e2e.mjs",
    sabotage: "geste-eteindre-rallumer-croises",
    breaks: "l'action fait le CONTRAIRE du bouton (un levier, rallumer ET eteindre rougissent)",
  },
  {
    id: "GESTE-CONFORT",
    guarantee: "le geste confort ecrit REELLEMENT agent.json (effet disque observe)",
    script: "test-gestes-e2e.mjs",
    sabotage: "geste-confort-noop",
    breaks: "la route repond succes sans rien ecrire : reglage mort annonce fait",
  },
  {
    id: "GESTE-APPRO",
    guarantee: "la decision d'approbation resout REELLEMENT la demande dans le hub (P5/P7)",
    script: "test-gestes-e2e.mjs",
    sabotage: "geste-approbation-hors-hub",
    breaks: "un chemin parallele annonce le succes sans que hub.decide tranche (l'approval_id reste pending)",
  },
  // ---- Lot diagnostic D9 (23/07) : l'INSTRUMENT lui-meme sait echouer. Le
  // rapport de CE harnais garde la 1ere ligne FAIL (pas la queue aveugle) ;
  // l'extracteur qui le fait doit savoir echouer, sinon il ferait diagnostiquer
  // sur une fausse ligne.
  {
    id: "REPORT-FAIL",
    guarantee: "l'extracteur de 1ere ligne FAIL trouve l'echec ENFOUI (queue toute OK), pas rien",
    script: "test-falsify-report.mjs",
    sabotage: "report-first-fail-degraded",
    breaks: "l'extracteur devient muet : le rapport retombe sur la queue aveugle (le trou D9)",
  },

  // ---- Lot RAPPEL CONTEXTUEL (24/07). Le lot memoire injectait l'INDEX au
  // demarrage ; il declarait lui-meme ne PAS reproduire le rappel de la note
  // pertinente au moment ou elle s'applique. Ce lot ferme ce trou.
  //
  // Six leviers. Trois portent la garantie livree (rappeler, savoir se taire,
  // revenir), trois protegent des defauts DEJA VUS ailleurs : la troncature
  // muette, le document long qui gagne par sa taille, et la requete trop
  // courte pour accrocher quoi que ce soit.
  {
    id: "RAPPEL-INJECTE",
    guarantee:
      "une note pertinente est POSEE dans le tour (additionalContext), pas seulement selectionnee",
    script: "test-rappel.mjs",
    sabotage: "rappel-non-injecte",
    breaks: "le moteur calcule sa selection et ne pose rien : la regle redevient inapplicable",
  },
  {
    id: "RAPPEL-SEUIL",
    guarantee:
      "les DEUX barrieres sont respectees : rien n'entre sans les franchir, rien n'est ecarte au-dessus du seuil (garantie anti-surcharge)",
    script: "test-rappel.mjs",
    sabotage: "rappel-seuil-toujours-vrai",
    breaks: "le seuil accepte tout : chaque tour recoit du rappel, pertinent ou non",
  },
  {
    id: "RAPPEL-EXPIRATION",
    guarantee:
      "l'anti-repetition EXPIRE : passees ses deux bornes, la note peut revenir",
    // Motif de bug recurrent de ce depot - un marqueur qui SURVIT a son
    // evenement. Il a deja coute le curseur d'ack (v2-no-cursor) et le
    // marqueur de rituel (ritual-advance-anyway).
    script: "test-rappel.mjs",
    sabotage: "rappel-marqueur-persistant",
    breaks: "l'anti-repetition devient un marqueur 'deja livre' definitif : la note ne revient JAMAIS",
  },
  {
    id: "RAPPEL-COUPE-DITE",
    guarantee: "la coupe au plafond d'octets est ANNONCEE dans le bloc injecte",
    script: "test-rappel.mjs",
    sabotage: "rappel-coupe-muette",
    breaks: "la troncature redevient muette : l'agent se croit complet alors qu'il ne l'est pas",
  },
  {
    id: "RAPPEL-LONGUEUR",
    guarantee:
      "la note la PLUS LONGUE du corpus ne remonte pas par sa seule taille (l'unite scoree est le segment, pas la note)",
    // Defaut mesure par Jarvis le 24/07 sur son corpus reel : note la plus
    // longue 356 837 octets contre une mediane a 2 222, rapport 161. Un
    // journal contient tout le vocabulaire, donc il couvrait n'importe quelle
    // question par accident. Le vecteur porte une GARDE DE FIXTURE : il refuse
    // de compter vert si son propre corpus n'a pas un rapport de taille assez
    // marque - sans quoi une fixture devenue sage laisserait le defaut revenir
    // derriere un vecteur toujours vert.
    script: "test-rappel.mjs",
    sabotage: "rappel-note-entiere",
    breaks: "la segmentation est retiree : la note geante est scoree d'un bloc et gagne par sa taille",
  },
  {
    id: "RAPPEL-FENETRE",
    guarantee:
      "une formulation vague et courte accroche quand meme, grace au contexte recent des tours precedents",
    script: "test-rappel.mjs",
    sabotage: "rappel-requete-dernier-message-seul",
    breaks: "la requete retombe au dernier message : la formulation vague ne ramene plus rien",
  },
  {
    id: "GRAPHE-COMM",
    guarantee:
      "un agent ne peut envoyer - donc reveiller - qu'un pair AUTORISE : le graphe de communication borne l'agent->agent",
    // Le levier retire la garde au POINT ou le from est impose (canal IPC
    // enfant), jumeau de c1-no-force. Le vecteur passe le controle POSITIF en
    // premier (une arete autorisee laisse passer) : un moteur qui refuserait
    // tout le rendrait vert par accident. Sous le levier, l'envoi hors arete
    // arrive et n'est plus trace -> REFUS-1/2 et TIERS-1/2 rougissent.
    script: "test-graphe.mjs",
    sabotage: "hors-graphe-passe",
    breaks: "la garde ne s'execute plus : un envoi agent->agent hors des aretes autorisees passe et joint le pair",
  },
  {
    id: "ANNUAIRE-SCOPE",
    guarantee:
      "l'annuaire injecte a un agent ne liste QUE ses pairs autorises (voisins du graphe), avec leur role",
    // Controle POSITIF d'abord (l'annuaire contient bien le pair autorise) : un
    // superviseur qui rendrait un annuaire vide pour tout le monde passerait le
    // scoping par accident. Sous le levier, l'annuaire retombe a "tous les
    // agents" -> l'agent voit un non-pair, l'isole n'est plus vide, ca rougit.
    // Mesure la CONNAISSANCE, pas la frontiere (celle-ci = GRAPHE-COMM).
    script: "test-annuaire.mjs",
    sabotage: "annuaire-non-scope",
    breaks: "l'annuaire liste tous les agents au lieu des seuls pairs : l'agent connait des agents qu'il ne peut pas joindre",
  },
  {
    id: "PLAFOND-COMPTE",
    guarantee:
      "jamais plus de MAX_AWAKE agents eveilles : un agent de plus au plafond part en file, pas de crash",
    // Controle POSITIF d'abord (le systeme sait demarrer 2 agents). Sous le
    // levier le plafond n'est plus applique -> le 3e agent demarre au lieu d'aller
    // en file -> "jamais plus de MAX_AWAKE eveilles" rougit.
    script: "test-dodo.mjs",
    sabotage: "cap-ignore",
    breaks: "le plafond de compte n'est plus applique : un agent de plus demarre au-dela du plafond au lieu d'aller en file",
  },
  {
    id: "SOMMEIL-PERSISTE",
    guarantee:
      "un agent endormi se reveille sur un message entrant MEME apres un redemarrage du superviseur",
    // Sous le levier, l'etat endormi n'est pas ecrit : apres restart l'agent
    // n'est ni dans suspendus ni reabonne, son message reste en inbox et il ne
    // se reveille plus. Le fichier de persistance ET le reveil-apres-restart
    // rougissent.
    script: "test-sommeil.mjs",
    sabotage: "sommeil-non-persiste",
    breaks: "l'etat endormi n'est pas persiste : apres restart, un endormi ne se reveille plus sur message (indistinguable d'un arrete)",
  },
  {
    id: "SOMMEIL-RELU-RESTART",
    guarantee:
      "apres un restart du moteur, agent.list relit qui DORT : la fenetre qui se reconnecte ne voit pas un endormi 'arrete'",
    // Refonte V7, lot 1d (11/09) : le cas rencontre a chaque redeploiement du
    // moteur. Sous le levier, B-0bis rougit.
    script: "test-sommeil.mjs",
    sabotage: "sommeil-non-relu",
    breaks: "apres restart, agent.list ne dit plus qui dort : chaque endormi se lit 'arrete' jusqu'a son reveil",
  },
  {
    id: "PAIRS-BIDIRECTIONNEL",
    guarantee:
      "editer les pairs de A ecrit UNE arete canonique, et B derive le lien sans 2e ecriture (retrait des deux cotes)",
    // Le levier fait ecrire une liste PAR AGENT au lieu d'une arete : B (et A)
    // ne derivent plus le lien -> le "sans 2e ecriture" rougit. C'est la forme a
    // deux verites que le graphe canonique interdit (lecon champs-agent).
    script: "test-pairs.mjs",
    sabotage: "pairs-liste-par-agent",
    breaks: "le verbe ecrit une liste par agent au lieu d'une arete canonique : le pair ajoute depuis A n'apparait plus chez B",
  },
  {
    id: "PAIRS-AUDIT",
    guarantee:
      "toute modification du graphe de communication est tracee (evenement d'audit = garde-fou visibilite)",
    script: "test-pairs.mjs",
    sabotage: "pairs-modif-sans-audit",
    breaks: "le verbe agent.pairs ne trace plus la modification : le graphe peut changer sans laisser de trace",
  },
  {
    id: "ENDORMIR-MANUEL",
    guarantee:
      "endormir un agent (bouton) produit un agent qui SE REVEILLE sur message, pas un agent simplement arrete",
    // Controle POSITIF d'abord (l'agent demarre). Sous le levier, le verbe fait
    // un stop simple -> l'agent ne se reveille plus sur message -> le controle
    // "endormir puis reveil" rougit. Toute la valeur du bouton est cette difference.
    script: "test-endormir.mjs",
    sabotage: "endormir-fait-stop",
    breaks: "le bouton endormir fait un stop simple : l'agent ne se reveille plus sur message (endormir = arreter)",
  },
  {
    id: "SOMMEIL-RELU",
    guarantee:
      "le sommeil se RELIT dans agent.status et agent.list : une fenetre ouverte apres l'endormissement voit l'agent endormi, pas arrete",
    // Refonte V7, lot 1d (11/09). L'evenement agent.suspendu n'est emis qu'une
    // fois ; sans le champ, un client arrive apres ne le sait jamais. Sous le
    // levier, le champ disparait et ENDORMIR-5, ENDORMIR-6 et REVEIL-2 rougissent.
    script: "test-endormir.mjs",
    sabotage: "sommeil-non-relu",
    breaks: "agent.status et agent.list ne portent plus le sommeil : un endormi relu apres coup se lit 'arrete'",
  },
  {
    id: "REINJECTION-REVEIL",
    guarantee:
      "un agent dont le graphe a change pendant son sommeil recoit son annuaire A JOUR au reveil (il apprend le pair ajoute)",
    // Controle POSITIF d'abord (l'agent s'est bien REVEILLE : son enfant a recu le
    // message) - sans lui, "pas d'annuaire recu" et "rien ne s'est reveille"
    // rendraient le meme resultat. Second controle discriminant dans le meme run :
    // un agent dont le graphe N'a PAS bouge ne recoit AUCUNE reinjection (sinon on
    // prouverait juste un repush systematique). Sous le levier, la detection est
    // desactivee -> dormeur se reveille mais garde son annuaire perime -> M3/M4
    // rougissent. Trou de CONNAISSANCE, pas de securite (l'enforcement C1 tient).
    script: "test-reinjection.mjs",
    sabotage: "reinjection-non-declenchee",
    breaks: "la detection de changement est desactivee : l'agent reveille garde un annuaire perime et ignore le pair ajoute pendant son sommeil",
  },
  {
    id: "CLEAR-REBOOT",
    guarantee:
      "le reboot d'un agent ne part QU'APRES un vrai /clear (fil vide, session reinitialisee) : jamais un reboot injecte avant la reinitialisation, qui serait efface avec le fil",
    // Controle POSITIF d'abord (l'agent demarre, sessionId pose ; puis le /clear est
    // recu ET la session CHANGE). Le vrai signal de clear est le CHANGEMENT de
    // session_id (mesure probe-clear 26/08 : "/clear" en entree streamee -> nouvelle
    // system/init, sid change). Sous le levier, clearAndReboot saute le /clear et
    // injecte le reboot directement -> le journal n'a PAS de /clear avant le reboot
    // et aucun changement de session -> C1/C3/C4/C5 rougissent. Le pendant sur
    // session REELLE est test-clear-reboot-live.mjs (le SDK vide vraiment le fil).
    script: "test-clear-reboot.mjs",
    sabotage: "clear-reboot-sans-clear",
    breaks: "clearAndReboot injecte le reboot sans envoyer /clear : l'agent est relance sans que son fil ait ete vide",
  },
  {
    id: "COMMANDE-TELEGRAM-ALLOWLIST",
    guarantee:
      "une commande CC native depuis Telegram n'est dispatchee que si elle est dans l'allowlist (defaut-deny) ; hors liste = refus court, jamais executee",
    // Controle POSITIF dans le meme run (une commande DE la liste EST dispatchee a
    // l'agent lie, un message normal reste channel-in) : sans lui, "rien n'est
    // dispatche" et "le gate marche" rendraient le meme resultat. L'UNIVERSALITE
    // (2e connecteur -> 2e agent, meme code de base) est STRUCTURELLE, prouvee dans
    // le meme vecteur (test 5). Sous le levier, une commande HORS liste passe ->
    // executerCommande est appele -> le test defaut-deny (test 2) rougit.
    script: "test-commandes-telegram.mjs",
    sabotage: "allowlist-telegram-ouverte",
    breaks: "l'allowlist devient permissive : une commande hors liste est dispatchee depuis Telegram au lieu d'etre refusee",
  },
  {
    id: "PLANNING-CARTE-AGENT",
    guarantee:
      "toute carte du planning est reliee a un agent : un instantane sans agent est refuse",
    // Controle POSITIF dans le meme vecteur (un push legitime ARRIVE dans la
    // projection) : sans lui, un magasin qui refuserait tout passerait le refus
    // sans rien prouver. En production le slug est IMPOSE par le canal IPC (comme
    // le from du bus), donc la garantie est structurelle cote porte ; ce levier
    // est le moyen qui la verifie, motif de suivi-enregistre-comme-agent.
    script: "test-projection-planning.mjs",
    sabotage: "planning-carte-sans-agent",
    breaks: "le refus du slug vide saute : une carte orpheline entre au magasin",
  },
  {
    id: "PLANNING-REECRITURE",
    guarantee:
      "l'instantane est reecrit en entier (pas de copie parallele) : un chantier retire de la fiche disparait au re-push",
    script: "test-projection-planning.mjs",
    sabotage: "planning-instantane-fusion",
    breaks: "le push fusionne au lieu de remplacer : un chantier retire survit dans le tableau (double tenue)",
  },
  {
    id: "PLANNING-SOLO",
    guarantee:
      "un agent qui a pousse apparait meme backlog vide et sans ordre : pousse-vide n'est pas absent",
    // La forme "solo masque par l'absence d'ordre" (defaut historique
    // planning-agent-sans-ordre-muet) arrive au Lot D, quand les ordres croisent
    // la projection. Ici le risque falsifiable est de confondre pousse-vide et
    // jamais-pousse : ce levier le remet.
    script: "test-projection-planning.mjs",
    sabotage: "planning-solo-masque",
    breaks: "la projection exige au moins une carte : l'agent au backlog vide disparait, indistinguable d'un agent jamais pousse",
  },
  {
    id: "PLANNING-RETRAIT-CLEAR",
    guarantee:
      "le retrait des cartes au /clear (changement de session_id) est scope a l'agent cleared : les autres gardent les leurs",
    // Le temoin positif (un autre agent garde ses cartes) est OBLIGATOIRE et vit
    // dans le meme run : "efface bien" (scope correct) et "tableau mort" (efface
    // tout) rendraient le meme vert si l'on ne verifiait que l'agent cleared.
    script: "test-clear-retrait-planning.mjs",
    sabotage: "planning-clear-efface-tout",
    breaks: "le retrait efface tout le magasin au lieu du seul agent cleared : les autres agents perdent leurs cartes",
  },
  {
    id: "LIVREE-SUR-MAIN-BADGE",
    guarantee:
      "le badge 'sur main' ne s'allume que si le livrable est REELLEMENT ancestre d'origin/main (temoin git dur, pas juste done)",
    // Temoin positif dans le meme run (un merge reellement ancestre -> badge sur
    // main) : sans lui, "rien sur main" et "check casse" rendraient le meme vert.
    script: "test-livree-sur-main.mjs",
    sabotage: "sur-main-toujours-vrai",
    breaks: "estSurMain rend true sans verifier : un livrable pas sur main est badge sur main a tort",
  },
  {
    id: "LIVREE-RESET-QUOTIDIEN",
    guarantee:
      "le reset quotidien n'archive JAMAIS une carte fini-mais-pas-encore-sur-main : elle persiste jusqu'a son merge",
    // RETIREE le 07/09, remplacee par LIVREE-SUR-MAIN-BADGE. Le pivot archivage AUTO
    // -> archivage MANUEL (clore/rouvrir) + badge sur-main dev-only (6256372,
    // decision Matteo 04/09) a retire l'archivage auto que ce levier falsifiait, et
    // son levier reset-vanish-non-sur-main. Le temoin git dur survivant est le badge
    // sur-main (LIVREE-SUR-MAIN-BADGE, levier sur-main-toujours-vrai, meme test-file).
    // Le CASE avait ete oublie ici (d'ou l'abort preflight). Trace : docs/SUCCESSIONS.md.
    script: null,
    sabotage: null,
    remplaceePar: "LIVREE-SUR-MAIN-BADGE",
    remplaceeLe: "2026-09-04",
    breaks: "(garantie remplacee - voir docs/SUCCESSIONS.md)",
  },
  {
    id: "BACKLOG-BOOT-SURFACE",
    guarantee:
      "l'agent apprend a son boot qu'il doit pousser son backlog : la ligne backlog_push est dans son prompt systeme (surfacage host-side)",
    // Temoin de NARROWNESS dans le meme run (test-backlog-surface) : les autres
    // surfacages (bus_publish, arbitrage_poser) et l'identite restent VERTS sous
    // le levier, ce qui rend le rouge attribuable au seul retrait de backlog_push
    // et non a une panne globale du prompt. La preuve LIVE - un agent heberge
    // reel qui pousse EFFECTIVEMENT au boot - est differee au premier agent
    // heberge (actee avec Matteo le 27/08) ; le chemin IPC backlog-out -> planning
    // est deja couvert a sec par test-porte-backlog.mjs.
    script: "test-backlog-surface.mjs",
    sabotage: "backlog-boot-non-surface",
    breaks: "la ligne de surfacage backlog_push est retiree du prompt systeme : l'agent ne sait plus qu'il doit pousser au boot",
  },

  // ---- Lot 1a POSTE DE TRAVAIL (07/09). G1 + trois faces du cablage.
  {
    id: "POSTE-G1",
    guarantee: "un outil poste_* sans backend rend une RAISON explicite, jamais un timeout muet",
    // Le vecteur verifie AVANT de rougir que l'echec est explicite (raison
    // presente) et sans tentative reseau, puis exige la LIVRAISON (ok:true) que
    // le levier casse. Un hang ou un timeout muet ferait rougir pour la bonne
    // raison (ou serait tue par le timeout de la suite), jamais passer.
    script: "test-poste.mjs",
    sabotage: "poste-backend-absent",
    breaks: "le backend web est declare absent : lireWeb rend {ok:false, raison} sans reseau, la livraison rougit",
  },
  {
    id: "POSTE-CAPTURE-FORME",
    guarantee: "le resultat de poste_capture satisfait le schema MCP CallToolResult (l'agent obtient vraiment sa capture)",
    // D1, mesure en heberge le 09/09 : le bloc image partait dans la forme de
    // l'API Messages (source{}) au lieu de la forme MCP (data+mimeType) ->
    // invalid_union sur content[1], aucune capture possible. Le vecteur valide
    // contre le VRAI schema du SDK, pas contre une copie ecrite a la main, et
    // il porte un controle positif : si le validateur etait casse, il rougirait
    // AVANT d'atteindre la propriete, donc un rouge ici veut dire quelque chose.
    script: "test-poste-capture.mjs",
    sabotage: "capture-forme-messages",
    breaks: "poste_capture repart dans la forme API Messages : le schema MCP refuse content[1] (invalid_union) et la capture n'atteint plus l'agent",
  },
  {
    id: "POSTE-MONTE",
    guarantee: "le serveur poste est monte dans la session de TOUS les agents",
    script: "test-poste-wiring.mjs",
    sabotage: "poste-non-monte",
    breaks: "buildSessionOptions ne met plus 'poste' dans mcpServers : les outils poste_* disparaissent de la session",
  },
  {
    id: "POSTE-PREAPPROUVE",
    guarantee: "les outils poste_* sont pre-approuves (allow immediat sans prompt)",
    script: "test-poste-wiring.mjs",
    sabotage: "poste-non-preapprouve",
    breaks: "outilsPreApprouves n'inclut plus les outils poste : ils repassent au classifieur (la decision 'aucun garde-fou d'approbation' tombe)",
  },
  {
    id: "POSTE-SURFACE",
    guarantee: "le poste est surface dans le prompt systeme (l'agent sait qu'il l'a)",
    script: "test-poste-wiring.mjs",
    sabotage: "poste-non-surface",
    breaks: "la ligne de surfacage du poste est retiree du prompt : l'agent ignore qu'il a un poste de travail et poste_capacites",
  },
  {
    id: "POSTE-CARTE-G4",
    guarantee: "la carte des chemins ne cite jamais un outil que la session ne monte pas",
    // Temoin positif DANS le test (avec le connecteur, la famille cite l'outil) ;
    // l'assertion falsifiable est "sans connecteur, la famille est indisponible et
    // ne cite pas l'outil", cassee par le levier qui pretend le connecteur present.
    script: "test-carte.mjs",
    sabotage: "carte-cite-outil-absent",
    breaks: "la carte fait comme si le connecteur etait present : une famille sans connecteur cite l'outil natif (Gmail pour un agent qui n'a pas gmail)",
  },
  {
    id: "POSTE-CARTE-G13",
    guarantee: "en mode PROMPT, les lignes de paliers de la carte deferent l'etat live a poste_capacites (les deux sens) au lieu de figer une disponibilite au montage (lot6 Point 3)",
    // Incident 07/09 : session continue a travers un restart moteur, l'agent a
    // affirme le palier navigateur non branche de MEMOIRE sur la foi de la carte de
    // midi, alors qu'il l'etait. Le vecteur asserte "en prompt, la ligne palier renvoie
    // a poste_capacites et dit ne pas se fier a un etat memorise" ; sous le levier, le
    // mode prompt retombe sur l'affirmation figee -> l'assertion ROUGIT. Le contre-
    // controle (poste_capacites live, pourPrompt:false) reste vert sous le levier.
    script: "test-carte.mjs",
    sabotage: "carte-prompt-live-fige",
    breaks: "en mode prompt la carte fige l'etat live des paliers au montage au lieu de deferer a poste_capacites : un agent qui repond de memoire se trompe",
  },

  // ---- Lot 2 POSTE paliers 4-5 (07/09). G2, G3 (deux faces), garde shell.
  {
    id: "POSTE-G2",
    guarantee: "un geste des paliers 4-5 ecrit son journal AVANT d'executer ; si le journal echoue, le geste refuse",
    script: "test-geste.mjs",
    sabotage: "poste-journal-coupe",
    breaks: "l'ecriture du journal echoue : la decision de geste passe a refuser au lieu d'executer (le vecteur exige journal-ok => execute)",
  },
  {
    id: "POSTE-SHELL-GARDE",
    guarantee: "poste_shell refuse une commande clairement catastrophique (garde plancher, meme sans garde-fou d'approbation)",
    script: "test-geste.mjs",
    sabotage: "garde-catastrophe-off",
    breaks: "le garde catastrophe est desarme : une commande destructrice machine (rm -rf /) passerait au lieu d'etre refusee",
  },
  {
    id: "POSTE-G3A",
    guarantee: "le pont Windows est relance s'il meurt (recuperation apres une mort)",
    // FAUX process injecte (spawnFn) : falsifie a sec, aucun Windows requis.
    script: "test-pont-windows.mjs",
    sabotage: "poste-pont-sans-relance",
    breaks: "la relance est coupee : apres la mort du pont, un appel ne repond plus (pas de recuperation)",
  },
  {
    id: "POSTE-G3B",
    guarantee: "un appel a un pont Windows mort echoue explicitement (l'agent SAIT), jamais un succes fantome",
    script: "test-pont-windows.mjs",
    sabotage: "poste-pont-succes-fantome",
    breaks: "un appel sur un pont mort rend ok:true : l'agent croit son geste fait alors que rien n'a eu lieu",
  },
  {
    id: "POSTE-SURFACE",
    guarantee: "la surface Actions machine affiche EXACTEMENT le journal du disque (l'ecran = le disque)",
    script: "test-poste-surface.mjs",
    sabotage: "poste-journal-ecran-vide",
    breaks: "la derivation d'ecran rend une liste vide alors que le fichier a des lignes : la surface afficherait un journal vide sur un disque plein",
  },
  {
    id: "POSTE-SURFACE-FUSION-G14",
    guarantee: "la fusion d'affichage (Point 4) groupe intention+resultat en une ligne par geste, mais un geste SANS resultat reste VISIBLE (en-cours) - jamais efface, c'est la trace que G2 garantit",
    // Le vecteur asserte qu'une intention orpheline devient une ligne "en-cours" visible
    // (+ temoins : 2 gestes identiques -> 2 lignes, resultat orphelin visible, ligne
    // systeme fusionnee). Sous le levier, les lignes en-cours sont effacees -> un geste
    // qui a plante disparait de la surface qui sert de seul garde-fou -> l'assertion ROUGIT.
    script: "test-poste-surface.mjs",
    sabotage: "poste-fusion-perd-en-cours",
    breaks: "la fusion efface les gestes sans resultat (en-cours) : un geste qui a plante avant son resultat disparait de l'ecran",
  },
  {
    id: "POSTE-SURFACE-CONNEXION",
    guarantee: "la surface Actions machine = le disque DES LA CONNEXION du client, pas seulement apres le premier geste (correctif lot 3bis, recette Matteo 07/09)",
    // Jumeau TEMPOREL de POSTE-SURFACE : celui-la garantit que l'ecran = le disque,
    // celui-ci que c'est vrai DES LA CONNEXION. Le superviseur emet poste.journal au
    // demarrage ; le dev-bridge le RETIENT (evenementRetenuPourConnexion, motif de
    // supervisor.ready) et le re-envoie a chaque connexion. Le vecteur asserte a sec la
    // retention (+ temoin : le disque a des lignes sans aucun geste dans la session).
    // Sous le levier, la retention tombe -> une connexion sans geste ne recoit plus le
    // journal -> la surface reste vide au demarrage -> l'assertion ROUGIT.
    script: "test-poste-connexion.mjs",
    sabotage: "poste-journal-connexion-coupee",
    breaks: "le dev-bridge ne retient plus poste.journal pour re-envoi a chaque connexion : la surface Actions machine reste vide au demarrage alors que le disque a des lignes",
  },
  {
    id: "POSTE-G5",
    guarantee: "poste_fenetre_texte rend le texte du controle, jamais fabrique ni vide sur un controle plein",
    script: "test-poste-fenetre-texte.mjs",
    sabotage: "poste-texte-vide",
    breaks: "finaliserTexteFenetre vide le texte d'un controle plein : l'agent croirait le document vide alors qu'il ne l'est pas",
  },
  // ---- Lot 3 NAVIGATEUR CONNECTE (07/09). Deux garanties. Le vecteur porte aussi
  // le CONTROLE POSITIF de la porte G6 (extension absente -> raison, jamais un hang)
  // et le client HTTP fait main rejoue sur des FIXTURES SSE reelles capturees ce
  // jour (D2b : un changement de cadre @playwright/mcp rougit dans le meme vecteur).
  {
    id: "POSTE-NAV-G6",
    guarantee: "un geste nav sans extension connectee rend la RAISON, jamais un timeout muet ni un succes fantome (livraison quand l'extension est connectee)",
    // Le vecteur asserte la LIVRAISON (extension connectee -> le geste aboutit),
    // avec un controle defensif "l'echec porte une raison". Sous le levier, le
    // backend court-circuite -> le geste ne livre plus -> l'assertion de livraison
    // ROUGIT ; la detection reelle (extension absente -> raison) reste un controle
    // POSITIF vert des deux cotes.
    script: "test-poste-nav.mjs",
    sabotage: "poste-nav-extension-absente",
    breaks: "le backend se comporte comme si l'extension etait absente : tout geste nav rend {ok:false} au lieu d'aboutir",
  },
  {
    id: "POSTE-NAV-G12",
    guarantee: "l'onglet connect.html (Welcome) que le relais ouvre pour appairer l'extension est ferme UNE fois apres l'attachement, CIBLE - jamais un onglet http de Matteo (lot6 Point 2)",
    // Temoin positif (indexOngletConnect designe connect.html) + contre-controle (un
    // onglet http n'est jamais choisi ; sans connect.html -> null ; le backend ne ferme
    // que le bon index, une fois). Sous le levier, indexOngletConnect rend le premier
    // onglet -> il designe un onglet ORDINAIRE -> le witness et la fermeture ciblee ROUGISSENT.
    script: "test-poste-onglets.mjs",
    sabotage: "poste-nav-onglet-connect-au-hasard",
    breaks: "indexOngletConnect rend le premier onglet au lieu de connect.html : la fermeture vise un onglet quelconque de Matteo",
  },
  {
    id: "POSTE-NAV-G12b",
    guarantee: "la fermeture de l'onglet Welcome (geste SYSTEME sur la machine de Matteo) est journalisee (intention avant + resultat apres) - le journal est le seul garde-fou du poste (lot6 Point 2, reserve Jarvis)",
    // Le vecteur asserte que la fermeture ecrit une intention ET un resultat (verbe
    // systeme, cible nommant l'index). Sous le levier, le backend ferme mais N'ECRIT PAS
    // -> un geste sur la machine de Matteo sans trace -> l'assertion de journalisation ROUGIT.
    script: "test-poste-onglets.mjs",
    sabotage: "poste-menage-non-journalise",
    breaks: "la fermeture de l'onglet Welcome a lieu sans etre journalisee : un geste systeme echappe au seul garde-fou (le journal)",
  },
  {
    id: "POSTE-NAV-G7",
    guarantee: "poste_nav_lire rend l'instantane d'accessibilite REEL, jamais vide sur une page chargee",
    // Jumeau de G5. Temoin de plomberie : il prouve que la couche JS ne vide pas
    // l'instantane ; la vraie preuve que l'instantane est LE BON est la mesure e2e.
    script: "test-poste-nav.mjs",
    sabotage: "poste-nav-snapshot-vide",
    breaks: "finaliserSnapshotNav vide l'instantane d'une page pleine : l'agent croirait la page vide",
  },
  {
    id: "POSTE-NAV-G11",
    guarantee: "un instantane nav_lire plus long que la borne est TRONQUE et la troncature est SIGNALEE (tronque + longueur_totale), jamais une coupe silencieuse (lot6 Point 1)",
    // Mesure Phase 0 (07/09, meme instrument que browser_snapshot) : le cas reel
    // connecte etait a ~80 000 caracteres d'un coup, aucune borne cote Playwright MCP.
    // Sans borne, le harnais Claude Code tronque deja vers un fichier tool-results SANS
    // refs (transcript jarvis 07/09) : le cout est en TOURS et refs perdues, pas en
    // contexte brule. Le vecteur asserte "au-dela de la borne, tronque:true" ; sous le
    // levier, la coupe a lieu mais tronque reste faux -> l'assertion ROUGIT.
    script: "test-poste-nav.mjs",
    sabotage: "poste-nav-borne-muette",
    breaks: "bornerSnapshotNav coupe au-dela de la borne mais ne leve pas tronque : la coupe est silencieuse, l'agent croit avoir la page entiere",
  },
  // ---- Lot 5 RECETTES APPRISES (07/09). Deux garanties.
  {
    id: "POSTE-RECETTE-G8",
    guarantee: "une recette ne NAIT que d'une sequence de gestes entierement ok (jamais d'une sequence finissant sur un echec, jamais vide)",
    // Le vecteur asserte le REFUS quand la sequence recente finit sur un echec (avec
    // temoins positifs : refus journal vide, refus plafond 30, naissance sur ok). Sous
    // le levier, sequenceContigue inclut l'echec -> la recette nait -> l'assertion de
    // refus ROUGIT.
    script: "test-poste-recettes.mjs",
    sabotage: "recette-nait-dun-echec",
    breaks: "sequenceContigue inclut les gestes en echec : une recette nait d'une sequence non entierement ok",
  },
  {
    id: "POSTE-RECETTE-G9",
    guarantee: "la carte ne surface QUE des recettes actives dont tous les outils sont montes (jamais froide, douteuse, ou citant un outil absent - meme regle que G4)",
    script: "test-poste-recettes.mjs",
    sabotage: "recette-froide-surfacee",
    breaks: "recettesPourCarte cesse de filtrer sur l'etat : une recette froide/douteuse remonte dans la carte",
  },
  {
    id: "POSTE-RECETTE-G10",
    guarantee: "un fichier de recettes ALTERE (JSON casse, schema faux, outil inconnu) est rendu INDISPONIBLE avec raison, jamais charge en silence comme actif ni plante (PR b)",
    // G10 reformule (decision Jarvis/Matteo) : sous tous-pouvoirs l'agent peut ecrire ce
    // fichier par ses outils generaux, deplacer le fichier ne rend pas G10 structurel.
    // La vraie protection = ne jamais faire confiance a ce qu'on relit. lireRecettes valide
    // (validerRecette) et rend indisponible ce qui est altere ; le levier court-circuite la
    // validation -> une recette a outil inconnu passe pour active -> l'assertion rougit.
    script: "test-poste-recettes.mjs",
    sabotage: "recette-fichier-altere-charge",
    breaks: "lireRecettes charge sans valider : une recette alteree (outil inconnu) est chargee comme active au lieu d'etre rendue indisponible",
  },
  {
    id: "POSTE-RECETTE-SECTION",
    guarantee: "la section Recettes de la carte affiche l'id de chaque recette (pour que l'agent puisse appeler poste_recette_rejouee {id}) et la consigne de signaler le rejeu (lot 5c, recette Matteo 07/09)",
    // Le rejeu n'est compte que par le geste explicite de l'agent (decision Matteo : pas
    // de detection auto). Sans l'id affiche, il ne peut pas nommer la recette a compter ->
    // rejouee reste a 0, compteurs faux, refroidissement d'une recette utilisee. Le vecteur
    // asserte que la section rendue porte l'id ET la consigne (temoin) ; le levier retire
    // l'id -> l'assertion d'id ROUGIT.
    script: "test-poste-recettes.mjs",
    sabotage: "recette-section-sans-id",
    breaks: "formaterSectionRecettes n'affiche plus l'id des recettes : l'agent ne peut plus appeler poste_recette_rejouee {id}, le rejeu n'est jamais compte",
  },
  {
    id: "OAUTH-CALLBACK",
    guarantee: "le retour OAuth (via la route /oauth-callback du pont 8790) capte le code et connecte ; un retour non transmis ne fabrique JAMAIS un faux 'connecte'",
    // test-oauth-callback O2 : connect -> GET /oauth-callback (state concordant) ->
    // echange -> connected. Sous le levier, le pont AVALE le retour au lieu de le
    // transmettre au superviseur -> le capteur ne resout jamais -> reste non-connecte,
    // O2 rougit. (Le port ephemere WSL n'etant pas joignable depuis Windows, le retour
    // passe par le pont deja joignable - reference_wsl2_dynamic_port_forwarding_broken.)
    script: "test-oauth-callback.mjs",
    sabotage: "oauth-callback-muet",
    breaks: "le pont n'ecrit plus le retour /oauth-callback sur stdin du superviseur : le code n'arrive jamais, aucune connexion",
  },
  // DEMONS-ECOUTE-PROPRE, DEMONS-READY-MESURE et DEMONS-ARRET-STDIN (cycle de vie
  // des demons partages, retouches R3 du lot 4, 15/09) RETIREES le 16/09 SANS
  // successeur : les demons qu'elles protegeaient n'existent plus (PR 4), leur script
  // test-demons-partages.mjs est supprime. Trace : docs/SUCCESSIONS.md.
  {
    id: "NODE-MOTEUR-RESOLUTION",
    guarantee:
      "le superviseur n'est lance avec un node nvm que si sa version, lue par --version, est >= 22 ; sinon il est ecarte et c'est dit (ordre 2026-09-15-1243)",
    script: "node-moteur.test.mjs",
    sabotage: "node-moteur-sans-verification",
    breaks: "le premier candidat nvm est pris sans lecture de version : un node < 22 ou muet lance le moteur",
  },
  // ---- Journal du moteur sur disque (ordre 2026-09-16-1350, PR 1) ----
  // Juges par sidecar/test-journal-moteur.mjs : vrai pont + vrai superviseur,
  // morts provoquees par ROSTER_TEST_PROVOQUER, temoin negatif d'arret propre.
  {
    id: "JOURNAL-MOTEUR-FILET",
    guarantee:
      "une exception ou un rejet non gere dans le pont OU le superviseur ecrit sa pile datee dans <WORKSPACE>/logs/moteur-<date>.log avant la mort, et un arret propre n'en ecrit aucune",
    script: "test-journal-moteur.mjs",
    sabotage: "journal-moteur-sans-filet",
    breaks: "le moniteur n'est pas pose : la mort ne laisse sa pile que sur stderr, la prochaine panne est muette (l'etat du 16/09)",
  },
  {
    id: "JOURNAL-MOTEUR-TEE",
    guarantee:
      "ce que le superviseur imprime sur stderr (la pile de Node a sa mort comprise) est recopie ligne a ligne dans le journal du jour par le pont",
    script: "test-journal-moteur.mjs",
    sabotage: "journal-moteur-sans-tee",
    breaks: "stderr du superviseur ne part que vers la console de l'app : la pile imprimee par Node a la mort du superviseur n'est ecrite nulle part, ni ce qu'aucun moniteur JS ne voit (une sortie fatale hors exception JS, supposee, non provoquee ici)",
  },
  // ---- Echec de lancement d'un agent (ordre 2026-09-16-1350, PR 2) ----
  {
    id: "LANCEMENT-AGENT-ECHEC",
    guarantee:
      "un fork d'agent qui echoue (ENOENT force, EAGAIN reel par prlimit) rend l'agent mort avec son motif (agent.exit.motif, sante dead, stopped) sans tuer le superviseur, qui repond encore ; temoin positif : limite rendue, le meme agent passe idle",
    script: "test-lancement-agent.mjs",
    sabotage: "lancement-agent-sans-ecouteur-error",
    breaks: "l'evenement 'error' du fork n'a pas d'ecouteur : exception non rattrapee, le superviseur meurt 26 ms apres agent.start et emporte le pont (l'etat du 16/09)",
  },
  // ---- Garde memoire (ordre 2026-09-16-1350, PR 3) ----
  // Jugees par sidecar/test-garde-memoire.mjs : faux /proc/meminfo, doublure qui
  // met 1,5 s a sortir. L'ecran est juge par verify/garde-memoire.verif.mjs (memes leviers).
  {
    id: "GARDE-MEMOIRE-REFUS",
    guarantee:
      "un demarrage refuse faute de memoire emet agent.start-refuse {raison memoire, dispo, plancher} avant la reponse RPC, sur le chemin RPC comme sur le reveil d'un endormi et au drain de la file, sans fork ; temoin : la memoire revenue, le meme agent demarre",
    script: "test-garde-memoire.mjs",
    sabotage: "garde-memoire-refus-muet",
    breaks: "seule l'exception part : l'ecran reste « en pause » et le reveil refuse ne laisse aucun evenement (l'etat mesure le 16/09)",
  },
  {
    id: "GARDE-MEMOIRE-FILE",
    guarantee:
      "quand la garde endort un agent inactif pour faire de la place, l'agent demande passe en file (agent.start-differe raison memoire) et n'est forke qu'apres la SORTIE effective de l'endormi ; memoire restee basse au drain -> refus, un seul endormi, pas de boucle",
    script: "test-garde-memoire.mjs",
    sabotage: "garde-memoire-lance-sans-attendre",
    breaks: "le nouvel agent est forke dans la foulee de la suspension, avant que la memoire soit rendue (mesure du 16/09 : fork +10 ms, sortie de l'endormi +12 ms)",
  },
];

console.log("SUITE DE FALSIFICATION - chaque garantie doit savoir echouer\n");

// GARDE-FOU : identifier le code REELLEMENT mesure.
//
// Deux fois le 20/07 j'ai edite le code pendant que cette suite tournait :
// elle relit les fichiers a chaque execution, donc elle mesurait un code
// mouvant et a produit de faux "CASSE". Connaitre la regle n'a pas suffi,
// il fallait un outil. Le SHA et l'etat de l'arbre sont donc imprimes en
// tete, et un arbre sale est signale : un rapport de preuve doit dire SUR
// QUOI il porte, sinon il n'est pas reproductible.
{
  const { execFileSync } = await import("node:child_process");
  const git = (args) => {
    try {
      return execFileSync("git", args, {
        cwd: path.join(__dirname, ".."),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      return null;
    }
  };
  const sha = git(["rev-parse", "--short", "HEAD"]);
  const dirty = git(["status", "--porcelain"]);
  console.log(`Code mesure : ${sha ?? "(hors depot git)"}`);
  if (dirty) {
    console.log(
      `AVERTISSEMENT : arbre de travail SALE (${dirty.split("\n").length} fichier(s) modifie(s)).\n` +
        `Le resultat porte sur un code non commite et ne sera pas reproductible.\n` +
        `Ne modifiez aucun fichier pendant l'execution : la suite relit les\n` +
        `sources a chaque test et mesurerait un code mouvant.`
    );
  }
  console.log("");
}

// GARDE-FOU DU DECOR : la suite refuse de mesurer si ce dont la mesure depend
// n'est pas la.
//
// Le 22/07 au soir, un decor casse (deux arbres de dependances, un seul lie)
// a produit 30 minutes de run et un rapport lu comme un rouge de code. La
// suite avait su NE PAS CONCLURE - elle marquait ces cas CASSE - mais pas
// EMPECHER. Elle empeche desormais.
//
// Code 2 et pas 1, deliberement : un decor casse n'est PAS un verdict rouge.
// Les confondre, c'est faire lire une panne d'outillage comme une regression.
{
  const racine = process.env.ROSTER_DECOR_RACINE || undefined; // injection de test
  const releve = releverDecor(racine ? { racine } : undefined);
  console.log(formaterReleve(releve));
  console.log("");
  if (!releve.intact) {
    console.error("ABANDON : DECOR casse, aucune mesure n'a ete prise.");
    console.error("Un decor casse empeche la mesure, il ne la teinte pas.");
    for (const m of releve.manques) console.error(`  - ${m}`);
    process.exit(2);
  }
  if (process.env.ROSTER_FALSIFY_PREFLIGHT_SEUL) {
    console.log("(preflight seul : decor releve, mesure non lancee)");
    process.exit(0);
  }
}

// Le harnais valide SES PROPRES noms de sabotage avant de lancer quoi que
// ce soit : une faute de frappe ici produirait des runs "normaux" deguises
// en runs sabotes, donc une liste de faux "non falsifiable".
{
  // Liste TOUS les cas orphelins d'un coup, au lieu d'aborter au premier : un CASE
  // dont le levier a disparu de SABOTAGES OU dont le script a ete supprime (ex :
  // test-discord.mjs, retire par 40b2097) ferait sinon echouer la suite en cours de
  // route, un cas apres l'autre. Deux formes d'orphelin, une seule passe.
  const problemes = [];
  for (const c of CASES) {
    if (c.sabotage && !SABOTAGES[c.sabotage]) problemes.push(`${c.id} -> levier inconnu "${c.sabotage}"`);
    if (c.script && !existsSync(path.join(__dirname, c.script))) problemes.push(`${c.id} -> script absent "${c.script}"`);
  }
  if (problemes.length) {
    console.error(`ABANDON : ${problemes.length} cas orphelin(s) dans le harnais (TOUS listes) :`);
    for (const p of problemes) console.error(`  - ${p}`);
    console.error(`Pour chacun (regle 13) : reecrire son levier/script, ou le retirer AVEC la reference du commit qui a supprime la feature.`);
    console.error(`Leviers valides : ${Object.keys(SABOTAGES).sort().join(", ")}`);
    process.exit(2);
  }
  // Sabotages a SORTIE NON-ROUGE : ils ne sont PAS des entrees de ce harnais
  // (une entree attend un ROUGE sous sabotage). Ils sont exerces par l'ASSERTION
  // d'un test, avec une sortie ATTENDUE non-rouge - donc "utilises", pas
  // orphelins. force-decor-absent : le harnais des gestes force la detection
  // d'effet-process a absent et EXIGE que la sortie soit NON MESURE (ni rouge ni
  // vert). Les distinguer ici evite de les confondre avec les VRAIS orphelins
  // (ritual-* : levier declare, AUCUNE garantie exposee = dette a traiter).
  const SORTIE_NON_ROUGE = new Set([
    "force-decor-absent",
    // ---- Lot DONNEES OBSERVABLES (26/07). Ces leviers sont exerces par
    // les ASSERTIONS de test-donnees-observables.mjs, qui est auto-falsifiant :
    // il lance lui-meme, dans le meme run, une observation HONNETE et une
    // observation SABOTEE, puis exige qu'elles DIFFERENT. Sa sortie attendue
    // est donc verte, et il n'est pas une entree de ce harnais - qui, lui,
    // attend un rouge sous levier.
    "obs-plan-invente",
    "obs-plan-borne",
    "activite-doute-vers-lecture",
    "activite-delegation-plate",
    "activite-non-persistee",
    // Refonte V7, lot 1d (11/09) : meme forme, meme fichier.
    "activite-commit-comme-ecriture",
    // ---- Lot QUOTA ENDPOINT USAGE (06/09). Remplace quota-invente et
    // quota-amorce-prime (retires avec le chemin quota). Exerce par
    // test-quota-usage.mjs, falsifiant en DEUX runs (test:quota VERT ;
    // test:quota:falsify, ROSTER_SABOTAGE=quota-liste-blanche-off, ROUGE). Sa
    // sortie par defaut (honnete) est verte : ce n'est pas une entree de ce
    // harnais, qui attend un rouge sous levier au sein d'un meme run.
    "quota-liste-blanche-off",
    // ---- Lot HORLOGE ET DEPENDANCES (26/07). Meme forme : exerces par les
    // assertions de test-dependances.mjs (auto-falsifiant, differentiel) et de
    // verify/horloge-inerte.verif.mjs, dont les sorties attendues sont vertes.
    "deps-non-transitif",
    "deps-amont-livre-bloque",
    "deps-cycle-avale",
    "deps-amont-inconnu-ignore",
    "horloge-epinglee-en-production",
    // ---- Lot A REGLAGES/CANAUX (28/08). Exerce par l'ASSERTION de
    // test-canal-nommage.mjs (auto-falsifiant, differentiel) : il lance dans le
    // meme run un renommage HONNETE (le nom rendu par getMe == le nom demande)
    // et un renommage SABOTE (nom rendu == l'ancien), puis exige qu'ils
    // DIFFERENT. Sa sortie attendue est verte : ce n'est pas une entree de ce
    // harnais, qui attend un rouge sous levier.
    "nommage-sans-effet",
    // ---- Lot B REGLAGES/CANAUX (28/08). Exerce par l'ASSERTION de
    // test-canal-toujours-allume.mjs (auto-falsifiant) : create+boot autostart
    // (temoins verts B1/B2, un message a un canal jamais demarre a la main
    // arrive) vs le meme sous le levier (canal muet, channel.poll jette, B3
    // rouge). Sa sortie attendue est verte, ce n'est pas une entree de ce harnais.
    "canal-no-boot-autostart",
    // ---- Lot C REGLAGES/CANAUX (28/08). Exerce par l'ASSERTION de
    // test-canal-managed.mjs (auto-falsifiant) : C2 (un tap cree un canal vivant,
    // temoin vert) vs le meme sous le levier (aucun canal, getManagedBotToken non
    // appele, C4 rouge). Sortie attendue verte, pas une entree de ce harnais.
    "managed-bot-token-non-recupere",
  ]);
  const sansEntree = Object.keys(SABOTAGES).filter((s) => !CASES.some((c) => c.sabotage === s));
  const orphelins = sansEntree.filter((s) => !SORTIE_NON_ROUGE.has(s));
  const testesParAssertion = sansEntree.filter((s) => SORTIE_NON_ROUGE.has(s));
  if (orphelins.length) {
    console.log(`(sabotages declares SANS garantie exposee - DETTE a traiter : ${orphelins.join(", ")})`);
  }
  if (testesParAssertion.length) {
    console.log(`(sabotages a sortie non-rouge, testes par l'assertion d'un test - PAS des orphelins : ${testesParAssertion.join(", ")})`);
  }
}
// GARDE-FOU DE SUCCESSION : une garantie ne s'evapore pas.
//
// Quand une garantie devient fausse parce qu'on a livre ce qu'elle
// interdisait, elle est REMPLACEE et la substitution s'ecrit dans
// docs/SUCCESSIONS.md. Sans trace, un assouplissement se relit six mois plus
// tard comme une amelioration - on ne peut pas juger un relachement qu'on ne
// sait plus avoir fait.
//
// Deux sens verifies :
//   - une entree retiree ici DOIT avoir son entree la-bas (sinon on retire en
//     silence) ;
//   - un identifiant nomme comme remplace la-bas DOIT rester ici en entree
//     retiree (sinon on efface la ligne apres coup).
//
// CE QUE CE GARDE-FOU NE COUVRE PAS, et il faut le dire : supprimer la
// garantie des DEUX fichiers dans le meme geste passe. Rien d'autre que
// l'historique git ne le verrait. Le mecanisme rend l'oubli impossible, pas
// la volonte.
const RETIREES = CASES.filter((c) => c.remplaceePar);
{
  const fichier = path.join(__dirname, "..", "docs", "SUCCESSIONS.md");
  let texte = "";
  try {
    texte = (await import("node:fs")).readFileSync(fichier, "utf8");
  } catch {
    if (RETIREES.length) {
      console.error(`ABANDON : ${RETIREES.length} garantie(s) retiree(s) et docs/SUCCESSIONS.md introuvable.`);
      process.exit(2);
    }
  }

  const manques = [];
  for (const c of RETIREES) {
    if (!texte.includes(c.id))
      manques.push(`"${c.id}" est retiree du harnais mais absente de docs/SUCCESSIONS.md`);
    if (!texte.includes(c.remplaceePar))
      manques.push(`"${c.id}" annonce etre remplacee par "${c.remplaceePar}", introuvable dans docs/SUCCESSIONS.md`);
    if (!CASES.some((x) => x.id === c.remplaceePar))
      manques.push(`"${c.id}" annonce etre remplacee par "${c.remplaceePar}", absente du harnais`);
  }
  // sens inverse : ce que SUCCESSIONS.md dit remplace doit rester declare ici
  for (const m of texte.matchAll(/^## ([A-Z0-9-]+) -> ([A-Z0-9-]+)$/gm)) {
    const [, ancienne, nouvelle] = m;
    if (!CASES.some((c) => c.id === ancienne))
      manques.push(`docs/SUCCESSIONS.md nomme "${ancienne}" comme remplacee, mais elle a disparu du harnais`);
    if (!CASES.some((c) => c.id === nouvelle))
      manques.push(`docs/SUCCESSIONS.md nomme "${nouvelle}" comme remplacante, mais elle est absente du harnais`);
  }
  if (manques.length) {
    console.error("ABANDON : registre des successions incoherent.");
    for (const m of manques) console.error(`  - ${m}`);
    console.error("Une garantie qui s'evapore en silence est la forme degeneree qu'on interdit ailleurs.");
    process.exit(2);
  }
  if (RETIREES.length) {
    console.log(
      `(${RETIREES.length} garantie(s) remplacee(s), succession tracee : ` +
        RETIREES.map((c) => `${c.id} -> ${c.remplaceePar}`).join(", ") +
        `)`
    );
  }
}

const A_MESURER = CASES.filter((c) => !c.remplaceePar);
console.log(`${A_MESURER.length} garanties, sabotages disponibles : ${Object.keys(SABOTAGES).length}\n`);

const results = [];
for (const c of A_MESURER) {
  process.stdout.write(`[${c.id}] ${c.guarantee}\n`);

  if (c.selfFalsifying) {
    const r = await run(c.script, null);
    const ok = r.code === 0;
    results.push({ ...c, verdict: ok ? "FALSIFIABLE" : "ECHEC", detail: "auto-falsifiant" });
    console.log(`  ${ok ? "FALSIFIABLE" : "ECHEC"} (test auto-falsifiant)\n`);
    if (!ok) console.log(r.out.split("\n").slice(-12).join("\n"));
    continue;
  }

  // 1. run normal : la garantie doit PASSER
  const normal = await run(c.script, null);
  if (normal.code !== 0) {
    // On IMPRIME la PREMIERE ligne FAIL + la queue : sans elles, un "CASSE"
    // oblige a rejouer a la main pour savoir pourquoi, et invite a supposer
    // (regression ? timeout ? quota ?). La queue seule ment quand l'echec est
    // en milieu de run (cas D9 : queue toute OK) - d'ou la premiere ligne FAIL,
    // qui dit QUOI a echoue tout de suite (voir src/falsify-report.mjs).
    const tail = normal.out.split("\n").filter(Boolean).slice(-6).join("\n      ");
    const premier = premiereLigneFail(normal.out);
    results.push({
      ...c,
      verdict: "CASSE",
      detail: `le test echoue deja sans sabotage (code ${normal.code})`,
      premier,
      tail,
    });
    console.log(`  CASSE : echoue deja sans sabotage (code ${normal.code})`);
    if (premier) console.log(`      1ere ligne FAIL (ligne ${premier.numero}) : ${premier.extrait}`);
    console.log(`      queue : ${tail}\n`);
    continue;
  }

  // 2. run sabote : la garantie doit ECHOUER
  const broken = await run(c.script, c.sabotage);
  const detected = broken.code !== 0;
  results.push({
    ...c,
    verdict: detected ? "FALSIFIABLE" : "NON FALSIFIABLE",
    detail: detected
      ? `detecte (code ${broken.code})`
      : "RESTE VERT alors que la propriete est cassee",
  });
  console.log(
    `  normal=PASS  sabote(${c.sabotage})=${detected ? "ECHEC detecte" : "VERT !!!"}` +
      `  -> ${detected ? "FALSIFIABLE" : "NON FALSIFIABLE"}\n`
  );
}

// ---------- rapport ----------
const falsifiable = results.filter((r) => r.verdict === "FALSIFIABLE");
const nonFalsifiable = results.filter((r) => r.verdict === "NON FALSIFIABLE");
const casses = results.filter((r) => r.verdict === "CASSE" || r.verdict === "ECHEC");

console.log("=".repeat(70));
console.log("RAPPORT DE FALSIFICATION");
console.log("=".repeat(70));
console.log(`Garanties testees          : ${results.length}`);
console.log(`FALSIFIABLES (saines)      : ${falsifiable.length}`);
console.log(`NON FALSIFIABLES (alerte)  : ${nonFalsifiable.length}`);
console.log(`Tests casses               : ${casses.length}`);

if (nonFalsifiable.length) {
  console.log("\nALERTE - garanties restees VERTES alors que la propriete est cassee :");
  for (const r of nonFalsifiable) {
    console.log(`  - [${r.id}] ${r.guarantee}`);
    console.log(`      sabotage : ${r.breaks}`);
    console.log(`      => ce test ne prouvait pas ce qu'on croyait`);
  }
}
if (casses.length) {
  console.log("\nTests en echec hors sabotage :");
  for (const r of casses) {
    console.log(`  - [${r.id}] ${r.detail}`);
    if (r.premier) console.log(`      1ere ligne FAIL (ligne ${r.premier.numero}) : ${r.premier.extrait}`);
    if (r.tail) console.log(`      queue : ${r.tail}`);
  }
}

console.log("");
process.exit(nonFalsifiable.length || casses.length ? 1 : 0);
