// LEVIER DE SABOTAGE - reserve aux tests de falsification.
//
// Principe (incident du 2026-07-20) : une garantie doit prouver qu'elle
// sait ECHOUER. On casse volontairement la propriete qu'elle protege et on
// exige qu'elle rougisse. Si elle reste verte, elle ne prouvait rien.
//
// Le sabotage passe par UN SEUL point d'entree, une variable d'environnement
// lue au demarrage. Jamais d'edition manuelle du code de production : une
// falsification doit etre automatisee et rejouable.
//
// En l'absence de ROSTER_SABOTAGE, tout est inactif et le code se comporte
// exactement comme en production.

const active = new Set(
  (process.env.ROSTER_SABOTAGE ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);

/** Sabotages connus. Documente ce que chacun casse, donc ce qu'on teste. */
export const SABOTAGES = {
  "suspension-ne-libere-rien": "suspendAgent marque l'agent suspendu mais ne le stoppe pas -> la RAM n'est PAS rendue (levier E off)",
  "reveil-ne-reprend-pas": "un message pour un agent suspendu ne le respawn pas -> il reste bloque en inbox (reveil autonome E off)",
  // Successeur de vault-partage-ecriture-ouverte (ordre 2026-09-16-1350, PR 4 : plus de mcpvault partage).
  "vault-lecteur-ecriture-ouverte": "un agent LECTEUR garde le serveur obsidian-vault qu'il a declare au lieu du mcpvault stdio --read-only canonique -> il peut ecrire le vault (l'ecrivain unique s'effondre)",
  "c1-no-force": "le supervisor lit le champ from fourni par l'enfant au lieu de l'imposer",
  "t1-offset-first": "l'offset Telegram avance AVANT la publication (at-most-once)",
  "t3bis-no-trace": "aucune trace d'envoi outbound n'est persistee",
  "a6-allow-child-approval": "un enfant peut emettre une approval-response",
  "p7-no-approver-check": "la verification d'approbateur est desactivee",
  "v2-no-cursor": "le curseur d'ack n'est jamais persiste",
  "gate-always-allow": "le gate PreToolUse autorise tout sans demander",
  "wake-no-inject": "une enveloppe entrante ne declenche aucun tour",
  "cold-start-double-livraison": "publish relit l'abonnement APRES onPublish au lieu de l'avoir capture AVANT -> un destinataire arrete que le cold-start (onPublish -> startAgent -> subscribe) vient d'abonner est notifie EN PLUS de sa redelivrance : le message est livre 2x (le double du cold-start, mesure 17/09)",
  "t2-no-token-lock": "le verrou 1 token = 1 poller est desactive",
  "lock-no-single-instance": "le lock single-instance est desactive",
  "project-guess": "un ordre sans projet est rattache au projet unique (devinette interdite)",
  "clear-reboot-sans-clear": "clearAndReboot injecte le reboot SANS envoyer /clear ni attendre la reinitialisation : l'agent est relance sans que son fil ait ete vide (la garantie d'ordre clear-avant-reboot tombe)",
  "allowlist-telegram-ouverte": "l'allowlist Telegram devient permissive : une commande HORS liste est dispatchee au lieu d'etre refusee (le defaut-deny tombe)",
  // ---- Appairage Canaux : auto-approbation du proprietaire (lot 2A, 22/09).
  // Le default-deny du pairing (isPaired) garantit qu'un chat inconnu n'est PAS
  // servi a l'agent. L'auto-approbation du proprietaire (le compte authentifie qui
  // a confirme le tap) ne doit rien ouvrir de plus. Ce levier fait tomber le
  // default-deny : isPaired rend true pour n'importe quel chat -> un inconnu est
  // servi. Le vecteur qui exige "un inconnu n'est pas servi/auto-approuve" ROUGIT.
  "canal-sert-inconnu": "le default-deny du pairing tombe : un chat non appaire (ni proprietaire, ni approuve) est servi a l'agent au lieu de partir en pending - un inconnu franchit le rempart d'appairage.",

  // ---- Autorisation de commande inter-agents (ordre 2026-09-19-1927, Lot A).
  // Regle 9 : la direction coordinateur->subordonne doit prouver qu'elle sait
  // refuser le mauvais sens.
  "commande-hierarchie-ouverte": "peutCommander ignore le champ coordinateur : la direction tombe, n'importe quel pair relie par une arete commande n'importe lequel -> (b) un non-coordinateur ET (c) le sens inverse subordonne->coordinateur passent au lieu de rougir. Le levier ne touche QUE la direction ; l'arete de communication (C1) reste exigee.",

  // ---- Commandes CC inter-agents (ordre 2026-09-19-1927, Lot B). Regle 9.
  "built-in-assistant-ignore": "texteDuTour ignore le texte des messages assistant COMPLETS : la sortie des built-in synthetiques (/context, /model, Unknown command), qui n'arrive QUE la (0 text_delta, mesure Phase 0 sonde 2), est perdue -> le dispatch brut inter-agents rend VIDE et la garantie 'la sortie de /context revient' rougit.",
  "allowlist-inter-ouverte": "l'allowlist inter-agents devient permissive : commandeInterAgent accepte une commande HORS COMMANDES_INTER_AGENTS -> elle est interceptee et dispatchee au lieu d'etre laissee passer en [BUS], le defaut-deny inter-agents tombe.",

  // ---- Notes de l'accueil (lot 2, tableau de bord). Regle 9 : deux leviers,
  // l'un casse l'ecriture du store, l'autre la lecture.
  "notes-write-noop": "ecrireNotes ne persiste rien -> add/toggle/remove sans effet sur disque : la garantie 'une note ajoutee survit au redemarrage' tombe",
  "notes-read-vide": "lireNotes rend [] alors que notes.json contient des notes -> l'ecran affiche vide sur un disque plein (la garantie 'l'ecran reflete le disque' tombe)",

  // ---- Agenda Google (lot 3, tableau de bord). Regle 9.
  "agenda-faux-connecte": "statut() rend 'connected' sans identifiant stocke -> le faux connecte que la garantie interdit (aucun token != connecte)",
  "agenda-create-sans-effet": "creerEvenement rend un succes mais ne persiste rien -> l'event cree n'apparait pas ensuite",

  // ---- Gmail (lot 4, lecture seule). Regle 9.
  "gmail-lecture-vide": "derniersMails rend [] alors que la boite a des mails -> l'ecran ment (vide sur boite pleine)",
  "gmail-faux-charge": "derniersMails FABRIQUE des mails au lieu de lire la source -> les mails affiches ne sont pas les vrais",

  // ---- Providers de l'ecran Reglages (lot 1, 09/09). Regle 9 : deux leviers,
  // l'un casse le DEFAUT d'attribution, l'autre la garde de coherence.
  "providers-defaut-maison": "providerDeMcp range un serveur MCP inconnu sous \"Maison\" au lieu de \"Non attribue\" -> un import tiers passe pour du code de Matteo (la distinction tranchee le 09/09 tombe, et elle tombe en silence)",
  "providers-coherence-muette": "verifierCoherence rend toujours [] -> un provider mal orthographie dans un catalogue n'est plus signale et l'item perd son groupe sans que rien ne rougisse",

  // ---- Preuve et verdict sur l'ordre natif (CONTRACT v0.5, 16/09). Regle 9 :
  // un levier par garantie du lot, chacun nomme le vecteur qu'il fait rougir.
  "verdict-type-absent": "\"verdict\" quitte les TYPES acceptes du bus -> validateEnvelope le refuse au publish (levier VERDICT-TYPE)",
  "verdict-non-projete": "la branche verdict d'ordersFromBus est un no-op -> le verdict manque sur l'ordre projete (levier PROJECTION-TROIS)",
  "preuve-livree-non-projetee": "ordersFromBus ne lit pas preuve_livree sur order-done -> la preuve livree manque sur l'ordre projete (levier PROJECTION-PREUVE-LIVREE, reserve detclau R2)",
  "verdict-hors-retour": "\"verdict\" quitte TYPES_RETOUR -> un verdict pour un ordre inconnu disparait en silence au lieu d'etre compte en retour-orphelin (levier VERDICT-ORPHELIN)",
  "verdict-ignore-cible": "le calcul du verdict courant ignore reply_to (dernier par ts sans verifier la cible) -> faux vert sur une re-livraison non jugee (levier VERDICT-PERIME)",
  "dispatch-preuve-attendue-ignoree": "dispatcherOrdre ne pose pas preuve_attendue sur l'ordre -> le champ est absent de l'enveloppe publiee (levier WHITELIST-ORDRE)",
  "partition-oublie-verdict": "\"verdict\" quitte la partition mobile declaree -> une cle produite n'est ni servie ni ecartee, verifierProjectionOrdre doit la nommer (levier PARTITION-CLOSE)",

  // ---- Retour OAuth via le pont 8790 (fix loopback, 08/09). Regle 9.
  "oauth-callback-muet": "le pont avale le retour /oauth-callback au lieu de le transmettre au superviseur -> le capteur ne resout jamais -> reste non-connecte (jamais un faux 'connecte')",

  // ---- Brique 1 (creation d'agent par l'intendant). G1 : rien sur disque tant
  // que non valide. En clair, le handler brouillon-out n'ecrit RIEN : le
  // brouillon voyage par un evenement transient, et le fichier de l'agent
  // n'apparait qu'a agent.create (bouton Valider). Sous ce sabotage, le brouillon
  // MATERIALISE l'agent (agents/<slug>/, via ensureAgent) AVANT validation -
  // exactement le desastre que G1 interdit. Rien de simule : c'est la vraie
  // fonction de creation qu'on appelle trop tot. Le test exige alors que
  // l'assertion "agents/<slug> absent avant validation" ROUGISSE.
  "brouillon-ecrit-disque": "le brouillon de CLAUDE.md materialise l'agent sur disque avant validation (agents/<slug>/) -> G1 tombe : quelque chose est ecrit avant que l'utilisateur ait valide",

  // ---- Brique 1, G2 : l'agent porte le CLAUDE.md RELU, pas le template. En
  // clair, agent.create ecrit le claude_md que l'utilisateur a valide. Sous ce
  // sabotage, agent.create IGNORE le texte relu et retombe sur le template pauvre
  // - le defaut exact que G2 interdit. Le test exige que l'assertion "le CLAUDE.md
  // de l'agent contient le texte relu" ROUGISSE.
  "creation-ignore-claude-md": "agent.create ignore le claude_md relu et retombe sur le template pauvre -> G2 tombe : l'agent ne porte PAS ce que l'utilisateur a valide",

  // ---- Brique 2, G : la brique RECOMMANDE, elle ne BRANCHE JAMAIS. En clair, le
  // handler brouillon-out ne fait que transporter les recommandations vers l'ecran
  // (aucun appel a une fonction de branchement). Sous ce sabotage, une reco de
  // plugin BRANCHE reellement l'outil sur l'agent cible (la vraie ecrireAttributionSp)
  // -> G tombe : une recommandation a modifie le setup de l'agent. Le test exige
  // que l'assertion "le nouvel agent n'a rien de plus du fait des recos" rougisse.
  "reco-branche-outil": "une recommandation d'outil BRANCHE reellement le plugin sur l'agent cible (ecrireAttributionSp) au lieu de rester une simple recommandation a l'ecran -> G tombe : la brique a branche au lieu de recommander",

  // ---- Brique 3, G3 : rien branche SANS selection (subsume G2). En clair,
  // agent.create ne branche QUE les outils coches (outils_a_brancher). Sous ce
  // sabotage, brancherOutils branche EN PLUS un plugin NON selectionne (context7,
  // via la vraie ecrireAttributionSp) -> G3 tombe : l'agent porte un outil que
  // l'utilisateur n'a pas coche. Le test exige que le temoin "selection X =
  // exactement X, rien d'autre" rougisse.
  "branche-hors-selection": "agent.create branche un outil (plugin context7) qui n'etait PAS dans la selection cochee -> G3 tombe : un outil a ete branche sans selection",

  // ---- Lot DESTINATAIRE SUIVI (01/08). Un seul levier, et il ne fabrique
  // rien : il DEPLACE l'enregistrement.
  //
  // La propriete « un destinataire peut etre suivi sans jamais etre lance »
  // ne tient par aucune garde. Elle tient par un DOSSIER : `startAgent`
  // (supervisor.mjs) exige `WORKSPACE/agents/<slug>/` sur disque, et
  // `ensureWorkspace` enregistre en `kind: "agent"` tout dossier qu'il y
  // trouve. Un destinataire pose dans `services/` est donc structurellement
  // inlancable - c'est une bonne nouvelle, mais une garantie structurelle doit
  // dire par quel autre moyen elle a ete verifiee.
  //
  // Ce levier est ce moyen. Il enregistre le destinataire suivi comme un
  // AGENT COMPLET, dossier et agent.json compris, exactement comme le ferait
  // une main distraite qui range le dossier au mauvais endroit. Rien n'est
  // simule : sous ce sabotage le destinataire devient reellement lancable, et
  // c'est le seul etat dans lequel la propriete est fausse.
  //
  // Un levier qui se contenterait de creer le dossier sans `agent.json` ferait
  // echouer `startAgent` sur la lecture du fichier, donc le vecteur resterait
  // vert POUR UNE AUTRE RAISON que celle qu'il protege - un vert qui ne
  // mesure plus rien.
  // FORMULATION CORRIGEE PAR LA MESURE, et le premier jet est garde pour
  // memoire : il disait « un ordre qui lui est adresse est injecte dans une
  // vraie session AU DEMARRAGE ». C'est faux, et le vecteur l'a montre - `S4`
  // est reste vert sous sabotage. Rien ne demarre tout seul : `ensureWorkspace`
  // enregistre, il ne lance pas, et on ne s'abonne qu'en demarrant. Le danger
  // n'est pas automatique, il est A UN APPUI - et un appui suffit, depuis le
  // bureau comme depuis le telephone.
  "suivi-enregistre-comme-agent":
    "le destinataire suivi est enregistre comme un agent complet sous agents/ au lieu de services/ : il redevient LANCABLE et apparait dans agent.list, donc un humain peut le demarrer d'un bouton - et son arriere d'ordres part alors en un seul tour dans une vraie session",

  // ---- Lot COLD-START PAR MESSAGE (22/08). Deux leviers.
  "collision-service-ecrase-agent":
    "la garde skip-if-agent-dir est retiree : un slug a la fois destinataire-suivi ET agent heberge (agents/<slug>/ existe) est reenregistre en service, ce qui ECRASE l'agent dans la Map participants -> ses messages routent vers services/<slug> au lieu de agents/<slug> (le vecteur de routage rougit)",
  "demarrage-par-pair-inerte":
    "le cold-start d'un agent ARRETE par un message autorise (pair ou channel-in) ne se declenche pas : l'agent reste eteint, le message reste en inbox (le vecteur cold-start rougit). Distinct de reveil-ne-reprend-pas qui, lui, coupe le reveil d'un SUSPENDU",

  // ---- Lot BUS : etat CONSOMME persistant (22/08). Un levier.
  "consommation-a-l-injection":
    "on re-acke a l'INJECTION (ancien comportement) au lieu d'attendre la fin du tour : un message pousse-puis-non-traite (crash/reset avant idle) est marque consomme et n'est JAMAIS re-livre au reveil -> la PERTE de la recette reapparait (le vecteur no-loss rougit)",

  // ---- Lot PORTE DE L'ORDRE (01/08). Trois leviers, un par propriete.
  //
  // Ils ont ete ECRITS AVANT le correctif et exerces sur le code qui portait
  // encore le defaut : un levier ecrit apres coup connait la forme de la
  // solution, donc il la decrit au lieu de la contraindre.
  //
  // Etat mesure avant correctif, espace neuf, commit 5a9db39 : bus.publish
  // acceptait un `order` avec le from "jarvis" et l'order_id
  // "force-par-bus-publish", tous deux choisis par l'appelant, et l'ordre
  // apparaissait dans order.list. Les sabotages restaurent cet etat, chacun
  // par la face qu'il protege.
  "order-publish-libre":
    "bus.publish cesse de refuser le type order : la pose brute redevient possible, sans emetteur verifie ni identifiant genere",
  "dispatch-from-libre":
    "order.dispatch lit le from annonce par l'appelant au lieu de l'imposer - jumeau de c1-no-force, cote RPC",
  // Ajoute le 01/08 apres l'audit de Jarvis : les deux leviers ci-dessus ne
  // touchent pas le chemin de order.dispatch pour l'identifiant, donc la
  // propriete la PLUS GRAVE des trois - un order_id choisi ecrase l'ordre qui
  // le portait - etait assertee sans avoir jamais montre qu'elle savait
  // manquer. Presente n'est pas prouvee.
  "dispatch-order-id-libre":
    "order.dispatch accepte l'order_id fourni au lieu de le refuser : l'appelant peut ecraser un ordre existant",
  // ---- Lot HARNAIS MOBILE QUI VOIT (01/08). Trois leviers, un par dependance.
  //
  // Ils portent sur l'INSTRUMENT et non sur le produit, et c'est le point : un
  // harnais aveugle ne dit pas "je ne vois pas", il dit "ca ne repond pas". Le
  // 01/08, trois routes mobiles ont ete declarees muettes alors qu'elles
  // repondaient en production - seule la mesure hors harnais l'a montre.
  //
  // Un levier PAR dependance : un retrait au hasard prouverait que le harnais
  // reagit a quelque chose, pas qu'il voit chaque route branchee. (Les leviers
  // reclamerAgir et lienSentinelle ont ete retires avec la sentinelle le 29/08.)
  "harnais-sans-relance":
    "le harnais mobile n'injecte plus relancerCanal : la route redevient invisible pour lui",
  // Lot REJET SILENCIEUX (01/08). Restaure l'etat d'avant : les deux `continue`
  // d'ordersFromBus jettent sans rien compter. Le levier ne mime pas le defaut,
  // il le remet en place.
  "rejets-muets":
    "l'agregation cesse de collecter ce qu'elle jette : le compte des rejets retombe a zero",
  // Lot PROJECTION MOBILE (01/08). Un champ produit par le moteur cesse d'etre
  // transporte ET cesse d'etre declare : c'est l'etat EXACT dans lequel `clos`
  // s'est perdu le matin meme. Le levier ne mime pas le defaut, il le remet en
  // place - et il porte sur la seule chose que la cloture pretend voir.
  "projection-champ-retire":
    "un champ quitte la projection mobile sans etre declare ecarte : la cloture doit le nommer, sinon elle ne surveillait rien",
  // Lot DEMANDES SUR LA LIGNE D'AGENT (01/08). `approbations_mesurees` existe
  // depuis le 31/07 pour distinguer « la file a repondu, elle est vide » de
  // « aucune source n'est branchee ». Ce levier le fait mentir : il annonce
  // MESURE alors que rien ne l'est. Les deux etats rendent alors le meme vide,
  // c'est-a-dire exactement l'etat d'avant le 31/07 - et l'ecran conclut
  // « rien a decider » sur une absence de mesure.
  // Lot GESTES DE LA FICHE (01/08). Trois leviers, un par propriete livree.
  "cloture-origine-effacee":
    "la cloture jette l'origine et signe toujours « ui » : un geste fait depuis le telephone redevient indistinguable d'un geste fait au poste, dans le seul journal qui le consigne",
  "cloture-ordre-inconnu-accepte":
    "clore et rouvrir cessent d'exiger que l'ordre existe : un identifiant inconnu ecrit une ligne permanente que la lecture ne rencontrera jamais",
  "alertes-ignorent-la-cloture":
    "les listes d'alerte cessent de tenir compte de la cloture : un ordre que l'humain vient de declarer fini continue de reclamer son attention",
  "attente-mesure-toujours-vraie":
    "/api/attente annonce ses approbations comme MESUREES meme sans source branchee : « rien en attente » et « je n'ai pas su chercher » redeviennent indistinguables",
  "digest-stale-cache": "le digest est relu depuis le cache au lieu d'etre reconstruit",
  "obs-tools-all-used": "tout outil disponible est marque comme utilise",
  "obs-never-busy": "l'agent est toujours affiche en attente, meme occupe",
  "obs-fake-context":
    "un pourcentage de contexte est fabrique alors que getContextUsage n'a rien rendu d'exploitable (Lot 3 : la garde vit dans appliquerContexteUsage, plus dans la derivation dernier-tour retiree)",
  // ---- Lot 3 CONTEXTE GLOBAL VRAI (25/08). Un levier.
  //
  // La jauge lit desormais getContextUsage().totalTokens (cumul reel du
  // contexte, mesure SDK) au lieu de l'occupation approchee du dernier tour
  // (input+cache) qu'elle derivait. Ce levier RESTAURE la derivation
  // dernier-tour dans applyMessage ET fait taire appliquerContexteUsage : la
  // jauge affiche alors l'occupation d'UN tour, qui sous-estime le remplissage
  // reel. Le vecteur qui exige source "mesure" (getContextUsage) rougit.
  "contexte-proxy-dernier-tour":
    "la jauge de contexte retombe sur le proxy dernier-tour (input+cache d'un seul tour) au lieu du cumul reel getContextUsage : le remplissage ment, il sous-estime l'occupation reelle du contexte.",
  "batch-one-by-one": "l'arriere est injecte un message par tour au lieu d'un lot",
  "ritual-meuble": "un rituel sans contenu fabrique des sections de remplissage",
  "ritual-advance-anyway": "le marqueur avance meme si la diffusion a echoue",
  "ritual-melange": "les bilans d'agents sont fondus dans la section factuelle",
  "replay-auto-by-default": "la relance automatique s'obtient par omission",
  "replay-ignore-context": "le changement de contexte est ignore avant rejeu",
  "repair-retry-everything": "meme les pannes non reparables sont retentees",
  "memory-diagnose-acts": "le diagnostic archive les notes froides au lieu de proposer",
  // "mobile-open-writes" RETIRE le 22/07. Il cassait MOB-LECTURE ("la vue
  // mobile n'a aucune route d'ecriture"), garantie remplacee par MOB-CLOTURE
  // le jour ou les quatre gestes a distance ont ete livres. Un levier dont la
  // propriete n'existe plus ne protege rien. Trace : docs/SUCCESSIONS.md.
  "meta-unguarded": "agentStatus jette quand l'agent.json d'un agent connu est illisible",
  "asset-preview-unguarded": "l'apercu d'asset lit un chemin qui n'est pas un asset du projet",
  "asset-read-unguarded":
    "project.asset.read court-circuite la liste blanche du scan : un fichier hors liste blanche (par ex. un .md hors racine) devient lisible en PLEIN-TEXTE au lieu d'etre refuse (la garde de lecture tombe)",
  // ---- Ordre 2026-09-10-1435 (apercu leger + ouverture native). Un levier par
  // propriete des trois verbes additifs (regle 9). `readAsset` n'est pas touche.
  "asset-apercu-unguarded":
    "project.asset.apercu court-circuite la liste blanche du scan : un fichier hors liste blanche devient previsualisable au lieu d'etre refuse (la garde de l'apercu leger tombe)",
  "asset-bytes-unguarded":
    "project.asset.bytes court-circuite la liste blanche du scan : les OCTETS d'un fichier hors liste blanche deviennent lisibles au lieu d'etre refuses",
  "asset-bytes-sans-plafond":
    "project.asset.bytes rend les octets d'un fichier au-dela du plafond au lieu de dire qu'il est trop lourd : la borne memoire du pont tombe",
  "asset-open-unguarded":
    "project.asset.open court-circuite la liste blanche du scan : n'importe quel fichier du disque devient ouvrable dans l'application du systeme, pas seulement les assets du projet",
  "open-resultat-non-lu":
    "project.asset.open reaffirme un succes sans lire l'issue du lanceur : c'est LE defaut de la recette du 10/09/2026 - le verbe rendait lance:true EN DUR sur un exit 1 dont l'erreur etait ecrite en clair, et l'ecran n'avait donc rien a dire. Un succes affirme n'est pas un succes mesure",
  "open-chemin-concatene":
    "project.asset.open remet le chemin DANS LA LIGNE DE COMMANDE au lieu de le passer par l'environnement : un nom de fichier cesse d'etre une donnee et redevient de la commande. Propriete NEUVE apportee par le choix du 10/09 de faire ouvrir le MOTEUR (arbitrage Jarvis, ordre 2026-09-10-1908)",
  "open-chemin-non-traduit":
    "project.asset.open rend le chemin POSIX du moteur au lieu du chemin Windows traduit : c'est le defaut mesure le 10/09/2026, ou openPath echouait sur son metadata() et n'ouvrait RIEN, en silence",
  // Levier d'ECRAN, declare ici AUSSI pour que le harnais verify accepte
  // ROSTER_SABOTAGE et le relaie dans `roster:ui-sabotage` (meme patron que
  // liens-url-brute et arbitrage-accueil-muet). Il est LU par uiSabotage.ts.
  "open-echec-silencieux":
    "l'echec d'ouverture d'un asset redevient muet cote ecran : le bouton est peint, il n'ouvre rien et ne le dit pas - un echec muet est indistinguable d'un succes, c'est ce qui a permis au defaut du 10/09/2026 de vivre sans etre vu",
  // ---- Lot 2a (edition + sauvegarde). Trois leviers, un par propriete du verbe
  // d'ecriture et du watcher (regle 9).
  "asset-write-unguarded":
    "project.asset.write court-circuite la liste blanche du scan (miroir de asset-read-unguarded) : un chemin hors liste blanche (par ex. un .md hors racine) devient INSCRIPTIBLE au lieu d'etre refuse - la garde d'ecriture tombe",
  "write-throw-before-rename":
    "l'ecriture atomique est interrompue APRES le fichier temporaire, AVANT le rename : la cible doit rester intacte (si l'ecriture visait la cible en direct, elle serait corrompue)",
  "asset-origine-toujours-berlioz":
    "le watcher n'etiquette plus l'origine par comparaison d'empreinte : tout changement passe pour 'berlioz' -> une ecriture EXTERNE d'un agent est prise pour la sauvegarde de Berlioz, l'ecran manque le bandeau de conflit",
  "claude-md-unguarded": "le slug n'est plus valide avant d'ouvrir le CLAUDE.md d'un agent",
  "mobile-listen-anywhere": "la vue mobile ecoute sur toutes les interfaces par defaut",
  "routage-sans-resolution": "un channel-out sans chat_id part sans resolution du reply_to",
  "mobile-autostart-always": "la vue mobile redemarre meme quand l'interrupteur est eteint",
  "import-exempt-sans-marqueur":
    "la zone d'ecriture est exemptee de l'heuristique sur simple declaration, sans marqueur Roster",
  "flotte-enfant-survit":
    "l'enfant ignore la fermeture de son canal IPC : il survit a la mort du superviseur",
  "flotte-sans-arret-ordonne":
    "le superviseur n'arrete pas sa flotte a la sortie ordonnee",
  "import-sans-exemption":
    "l'exemption de la zone d'ecriture est retiree : le garde rebloque Roster dans son propre dossier",
  "pont-sans-rejeu-ready":
    "le pont de dev ne rejoue pas supervisor.ready : tout client apres le premier reste aveugle",
  "canal-boucle-morte":
    "channel.start n'arme pas la boucle d'ecoute : le canal est demarre mais sourd (defaut du 22/07)",
  "rituel-actif-par-omission":
    "un rituel programme est cree ACTIF sans demande explicite : l'automatisme s'obtient par omission",
  "import-etiquette-perdue":
    "l'etiquette de provenance importee est jetee a l'ecriture : l'avant-Roster se fond dans le natif en silence",
  "selecteur-liste-morte":
    "la mesure des modeles disponibles meurt : le selecteur doit le dire, jamais retomber sur une table locale",
  "wizard-etat-fantome":
    "channel.stop devient une facade : il declare l'arret sans arreter la boucle - l'abandon du wizard laisse un poller fantome",

  // ---- Lot RAPPEL CONTEXTUEL (24/07). Six leviers, un par propriete que le
  // moteur doit tenir. Trois portent la garantie livree (rappeler, se taire,
  // revenir), trois protegent des defauts DEJA VUS : la coupe muette
  // (injection.mjs), le defaut de longueur mesure par Jarvis sur son corpus
  // reel, et la requete trop courte pour accrocher quoi que ce soit.
  "rappel-non-injecte":
    "le moteur calcule sa selection mais ne pose RIEN en additionalContext : une regle qui ne vit que dans une note redevient inapplicable",
  "rappel-seuil-toujours-vrai":
    "les deux barrieres acceptent tout : la garantie anti-surcharge tombe, chaque tour recoit du rappel qu'il soit pertinent ou non",
  "rappel-marqueur-persistant":
    "l'anti-repetition cesse d'EXPIRER et devient un marqueur 'deja livre' definitif - motif de bug recurrent (curseur d'ack, marqueur de rituel)",
  "rappel-coupe-muette":
    "la coupe au plafond d'octets n'est plus annoncee : l'agent croit tenir tout ce qui etait pertinent",
  "rappel-note-entiere":
    "la segmentation est desactivee : une note entiere est scoree d'un bloc, donc la note la plus longue du corpus gagne par sa seule taille (defaut mesure par Jarvis le 24/07, rapport 161 entre la plus longue et la mediane)",
  "rappel-requete-dernier-message-seul":
    "la fenetre de requete retombe au dernier message : les formulations vagues et courtes n'accrochent plus rien",

  // ---- MOB-CLOTURE (22/07) : cinq leviers la ou MOB-LECTURE en avait un.
  // MOB-LECTURE tenait par NON-EXISTENCE ("aucune route d'ecriture n'existe"),
  // et un seul sabotage suffisait a la casser. Les verbes d'action l'ont
  // rendue fausse ; sa remplacante tient par ENUMERATION, ce qui offre
  // davantage de facons de mentir - donc davantage de facons de rougir.
  "mobile-verbe-hors-manifeste":
    "la verification de cloture devient decorative : le serveur se leve avec des handlers non classes, joignables hors de toute enumeration",
  "mobile-niveau-absent-ouvre":
    "le deny-by-default s'inverse : une route sans niveau valide est servie en lecture libre au lieu de tomber du cote ACTION",
  "mobile-jeton-lecture-agit":
    "le second niveau devient decoratif : un jeton de LECTURE suffit a agir",
  "mobile-champ-inconnu-ignore":
    "retour au comportement historique : un champ inconnu est ignore en silence au lieu d'etre refuse avec motif",
  "mobile-appairage-elargi":
    "la classe joignable SANS JETON s'elargit d'une route : la categorie la plus permissive redevient extensible",

  // ---- Volet A : acces distant Tailscale (23/07). Trois facons de mentir,
  // un levier chacune - detection, adresse, authentification.
  "tailscale-detect-always-up":
    "Tailscale absent est rapporte 'connecte' avec une IP fabriquee : le guide ne se declenche pas, on compose une adresse morte",
  "tailscale-url-guessed":
    "l'URL montree est construite depuis l'adresse DEMANDEE, pas depuis l'adresse REELLE du socket : elle peut ne pas repondre",
  "tailnet-joignable-suppose":
    "l'adresse distante est rapportee joignable sans avoir ete composee : on rededuit d'un drapeau ce qu'on pretendait mesurer",
  "tailnet-trusted-as-auth":
    "une requete dont la source est dans la plage tailnet saute la verif de jeton : le reseau devient une frontiere de confiance",

  // ---- Lot enum-status (23/07) : le vocabulaire de statut est une source
  // unique (src/lib/status-agent.mjs) importee par producteur + mobile + bureau.
  // Le desaccord doit etre impossible sans qu'un test rougisse. Ces leviers
  // sont appliques par le VECTEUR (sidecar/test-status-enum.mjs), qui tourne
  // sous Node - le module lui-meme reste pur et browser-safe. Chacun casse la
  // propriete dans un sens different, donc rougit pour une raison differente.
  "status-value-unhandled":
    "SENS A : le vocabulaire gagne une valeur qu'aucun consommateur ne traite. Le mobile retombe sur 'etat inconnu' (deny) au lieu d'un libelle - une valeur declaree que personne n'affiche.",
  "status-literal-outside-enum":
    "SENS B : le vocabulaire PERD une valeur qu'un consommateur traite encore. Le mobile connait un status ('error') que la source unique ne declare plus - derive consommateur -> source, exactement le drift a.running/a.status du 23/07.",
  "status-dts-drift":
    "DRIFT DE TYPE : l'union litterale du .d.mts diverge des valeurs runtime du .mjs. La 2e declaration (necessaire a l'exhaustivite TS du bureau) derive de la source runtime sans qu'un test le voie.",

  // ---- Lot cablage 4 gestes E2E (23/07) : chaque geste mobile doit traverser
  // jusqu'au VRAI moteur avec effet systeme reel. Ces leviers INVERSENT le
  // cablage dans supervisor.mjs (demarrerMobile) : la garantie doit rougir si
  // l'action fait autre chose que ce que le bouton annonce. Le seul danger nomme
  // le 22/07 : "eteindreAgent -> startAgent" passerait toutes les garanties par
  // doublure - ce croise le fait rougir pour de vrai.
  "geste-eteindre-rallumer-croises":
    "le cablage des gestes est INVERSE : eteindre demarre l'agent, rallumer l'arrete. L'action fait le CONTRAIRE du bouton. Un levier, deux gestes rougissent.",
  "geste-confort-noop":
    "le geste confort ne modifie RIEN : la route repond succes sans ecrire agent.json. Le reglage est mort mais annonce fait.",
  "geste-approbation-hors-hub":
    "la decision d'approbation CONTOURNE le hub : succes annonce sans que hub.decide tranche la demande reelle. La demande reste pending, P5/P7 n'ont pas garde.",
  // Ce levier agit dans le HARNAIS (test-gestes-e2e.mjs), pas le superviseur :
  // il force la DETECTION d'effet-process a "absent" pour prouver que la SORTIE
  // du garde-fou est alors NON MESURE, jamais un faux vert. Forcer -> NON MESURE
  // est honnete (la sortie est vraie pour l'entree forcee) ; forcer -> vert
  // serait le mensonge. On falsifie "le garde laisse-t-il fuiter un faux vert
  // quand le decor manque ?" - la reponse doit etre NON.
  "force-decor-absent":
    "la detection d'effet-process (le child persiste-t-il ?) est forcee a 'absent' : le harnais DOIT emettre NON MESURE, jamais compter vert.",
  // Lot diagnostic D9 (23/07) : l'extracteur de premiere ligne FAIL est un
  // instrument de mesure -> il doit savoir echouer. Ce levier le rend muet pour
  // prouver que son vecteur (test-falsify-report.mjs) rougit quand l'instrument
  // ne mesure plus. Un outillage qui rate en silence ferait diagnostiquer sur
  // une fausse ligne = pire que pas d'outillage.
  "report-first-fail-degraded":
    "l'extracteur de premiere ligne FAIL devient muet (rend null) : le rapport retombe sur la queue aveugle.",

  // ---- Lot pont reconciliation declare-vs-reel (23/07), condition 3.
  // La baseline mesuree porte la protection anti-faux-rouge de D4/D5
  // (attendu = baseline U declare). Ce levier CASSE la capture baseline (elle
  // rend une capture vide) pour prouver le gate load-bearing : D4/D5 doivent
  // tomber en NON MESURE, JAMAIS en divergence. C'est le motif faux-vert /
  // etat-qui-survit-a-son-evenement applique a la baseline (CONTRACT note 1).
  // Forcer la capture a vide -> exiger NON MESURE est honnete (la sortie est
  // vraie pour l'entree cassee) ; le mensonge serait un faux-rouge sur baseline
  // manquante, qui desarme la relecture autant qu'un faux vert.
  "pont-baseline-sabotee":
    "la capture de baseline rend une surface VIDE (sans built-ins) : le gate doit la refuser et mettre D4/D5 en NON MESURE, jamais en divergence.",
  // Anti-tautologie de D1, forme falsifiable : force le REEL du modele a echoer
  // system/init.model (l'echo de la requete) au lieu des cles modelUsage. Sur un
  // child qui MENT (tourne un autre modele que declare), ce levier ferait passer
  // D1 en faux MATCH -> il PROUVE que la source du reel (cles modelUsage, pas
  // l'echo) est ce qui donne au pont son pouvoir de detection. Applique par le
  // vecteur e2e, cote assemblage du reel.
  "pont-d1-reel-echo":
    "le reel de D1 echoe system/init.model au lieu des cles modelUsage : un modele menteur passerait alors en faux MATCH (demontre pourquoi l'echo est interdit).",
  // Cablage inverse D1 (CONTRACT, forme falsification) : le child tourne
  // GENUINEMENT un autre modele que agent.json.model. Ce n'est PAS un ecart
  // injecte dans le comparateur : le tour monte reellement l'autre modele, les
  // cles modelUsage refletent le REEL. D1 doit rougir (declare != tourne).
  "pont-child-modele-croise":
    "l'enfant tourne un modele d'une AUTRE famille que celui declare (haiku<->opus) : vrai ecart runtime, D1 doit rougir sur les cles modelUsage reelles.",
  // Finding #2 (mur de faux-rouges Sens 2 sur les MCP user-level herites). La
  // parade (double capture baseline + union + flag d'instabilite) doit prouver
  // qu'elle sait rougir si on la casse : ce levier FORCE les deux captures a
  // rendre des sets MCP DIFFERENTS -> mcp_stable=false a coup sur. Le vecteur
  // exige alors : D3 Sens 2 = NON MESURE (gris), JAMAIS un mur de rouge, et
  // Sens 1 declare-mort reste deterministe. Sans ce levier deterministe, on ne
  // prouverait "pas de cri au loup" que sur un run flaky qui a eu de la chance.
  // Lot memoire d'agent (23/07) : l'index MEMORY.md est injecte au prompt
  // systeme, sinon les notes importees restent des fichiers morts sur le
  // disque. Ce levier RETIRE l'injection. Un agent interroge sur une regle qui
  // ne vit QUE dans sa memoire doit alors echouer a repondre : c'est la seule
  // facon de distinguer "la memoire est active" de "la memoire est presente".
  "memoire-non-injectee":
    "l'index MEMORY.md n'est pas ajoute au prompt systeme : l'agent demarre amnesique alors que ses notes sont bien sur le disque.",
  // Meme defaut, un cran plus loin (24/07). Un import a DEUX magasins depose
  // le second dans memory/projet/ ; le bloc injecte ne nommait que la racine.
  // Le magasin etait donc copie et jamais annonce - memoire presente et
  // INCONNUE. Ce levier rend le bloc aveugle aux sous-magasins (comportement
  // d'avant correctif) : un vecteur qui reste vert sous ce levier ne mesure
  // pas leur annonce.
  "memoire-sous-magasins-muets":
    "le bloc injecte ignore les sous-magasins de memory/ : leur index n'est jamais nomme, alors que leurs notes sont sur le disque.",
  // Troisieme cran (24/07), cote RAPPORT d'import. magasinsMemoire ne regarde
  // que l'encodage de la RACINE source : les magasins harnais des sous-projets
  // (~/.claude/projects/<racine>-<sous-projet>/memory) ne sont pas transportes.
  // Les taire reproduirait l'omission silencieuse. Ce levier fait rendre une
  // liste VIDE a leur enumeration - forme degeneree exacte de l'ancien defaut.
  "import-sous-magasins-muets":
    "l'enumeration des magasins harnais de sous-projets rend une liste vide : le rapport n'a plus rien a declarer non repris, en silence.",
  // ---- Lot isolation MCP par agent (24/07). Deux facons de rater, un levier
  // chacune. La premiere est l'omission (la garantie ne fait rien) ; la seconde
  // est le zele (elle gagne l'isolation en detruisant la config de l'agent).
  // Le second compte autant que le premier : la contrainte dure du lot est
  // "ne casse pas le fonctionnel", et une isolation qui efface les MCP declares
  // d'un agent importe l'aurait cassee tout en paraissant reussie.
  "isolation-mcp-absente":
    "la garantie d'isolation ne pose plus le reglage : l'agent monte en heritant des connecteurs claude.ai ambiants, alors qu'on le declare isole.",
  "isolation-mcp-ecrase-settings":
    "l'isolation ECRASE le settings.json au lieu de le fusionner : mcpServers declares, plugins et permissions de l'agent disparaissent en silence.",
  "connecteurs-selectifs-absents":
    "le montage selectif (2.12) ne filtre plus les connecteurs par agent : un agent verrait les connecteurs des autres, la confidentialite tombe sans que rien ne rougisse.",
  "skills-selectifs-absents":
    "le montage selectif des skills (2.7) ne pose plus les reglages : le filtrage fin des skills par agent ne s'applique pas.",
  "mcp-log-inerte":
    "le rituel PostToolUse (2.6) ne journalise plus la mort d'un MCP : une vraie erreur de connecteur passe sans laisser de trace, elle ne se decouvre qu'en tombant dessus.",
  "garde-catastrophe-off":
    "le garde catastrophe (2.4, Y2-reel) ne rend plus deny : une commande clairement catastrophique (rm -rf /, mkfs, dd vers un disque) repasse en defer et s'execute sous permissionMode:auto. Levier de falsification - prouve que le garde fait qqch.",
  "disallowed-tools-ignore":
    "le montage IGNORE disallowed_tools (pont phase 2) : les outils d'ecriture (Bash/Write/Edit...) reapparaissent dans la dispo du modele, un agent en mode lecture-seule peut de nouveau ecrire. Levier de falsification de l'isolation structurelle.",
  // ---- Lot instrument du pont, dimension MCP (24/07). Trois facons de mentir
  // sur l'etat reel des MCP, une par levier. Les trois produisent un mensonge
  // RASSURANT, ce qui est le sens dangereux : un faux rouge se relit, un faux
  // vert ne se rouvre jamais.
  "pont-mcp-instrument-cliche":
    "l'instrument retombe sur le cliche system/init au lieu d'interroger la session vivante : un agent qui herite reellement peut s'afficher isole (le defaut d'origine).",
  "pont-mcp-liste-partielle":
    "le critere de stabilite se reduit a 'aucun pending', en oubliant que la LISTE grossit encore : la lecture terminale de init+0ms passe pour un resultat.",
  "pont-mcp-fenetre-muette":
    "au bout de la fenetre, l'instrument rend ZERO au lieu d'avouer non-mesure : une mesure portant sur rien devient un resultat.",
  "pont-baseline-instable":
    "la 2e capture baseline recoit un MCP herite synthetique que la 1re n'a pas : les deux sets different a coup sur -> mcp_stable=false -> Sens 2 doit tomber en NON MESURE, jamais rouge.",
  // ---- Lot branchement des MCP par agent (24/07). Le bus et les serveurs de
  // l'agent partagent un DICTIONNAIRE : c'est une collision de noms qui attend.
  // Les serveurs peuvent venir d'un import, donc d'un dossier qu'on ne controle
  // pas, et le bus porte l'identite d'expediteur (vecteur anti-usurpation C1).
  // Un vol de place ne casserait rien de visible - l'agent aurait toujours un
  // serveur nomme "roster-bus", avec les outils de quelqu'un d'autre derriere.
  "mcp-nom-reserve-accepte":
    "les serveurs declares sont fusionnes APRES le bus : un serveur importe nomme 'roster-bus' prend la place du canal qui porte l'identite d'expediteur.",
  // Les trois facons de rater le branchement lui-meme. L'omission (rien ne
  // monte alors qu'on l'annonce), le laxisme (du tiers jamais montre tourne),
  // et l'etat perime (un tampon d'hier couvre une commande d'aujourd'hui).
  "mcp-agent-non-monte":
    "les serveurs valides ne sont plus passes au SDK : l'agent est declare branche et ne l'est pas.",
  "mcp-agent-monte-sans-validation":
    "le montage prend les serveurs DECLARES au lieu des serveurs VALIDES : du tiers que personne n'a vu s'execute au demarrage de la session.",
  "mcp-validation-perimee-acceptee":
    "l'empreinte n'est plus comparee : une validation d'hier couvre une declaration modifiee depuis, donc une commande que personne n'a jamais vue.",
  // La garantie de fermeture. Sans ce reglage, deux chemins mesures demarrent
  // du tiers sans validation : le .mcp.json du dossier (~3 s apres le montage)
  // et le MCP declare en frontmatter d'un sous-agent sur disque (a son
  // invocation). Le second arrive avec tout dossier importe.
  "mcp-strict-desactive":
    "strictMcpConfig n'est plus pose : le .mcp.json du dossier et le frontmatter des sous-agents redeviennent des sources d'execution.",

  // ---- Lot DONNEES OBSERVABLES (26/07) : quota, bande d'activite,
  // progression d'ordre. Trois familles que le SDK emet deja et que le moteur
  // jetait. La garantie commune n'est pas "la valeur est juste" mais "une
  // valeur NON MESUREE ne peut pas s'afficher comme mesuree". Chaque levier
  // casse cette propriete par un chemin different, donc rougit pour une
  // raison differente.
  "obs-plan-invente":
    "un plan complet est fabrique pour un agent qui n'a jamais appele TodoWrite : l'absence de mesure se rend comme un travail acheve.",
  "obs-plan-borne":
    "la progression est bornee a son maximum passe, donc elle ne RECULE jamais. Un plan qui s'allonge (7 puis 9 etapes) est du travail reel ; le borner fabrique une progression monotone qui n'a jamais existe.",
  // ---- Lot QUOTA ENDPOINT USAGE (06/09). Remplace quota-invente et
  // quota-amorce-prime (retires avec le chemin rate_limit_event + amorce). La
  // propriete protegee : SEULS les kinds de la liste blanche (session ->
  // jauge 5 h, weekly_all -> jauge semaine, weekly_scoped -> survol) atteignent
  // l'ecran ; un compartiment opaque ne peut pas fabriquer une troisieme jauge.
  // Ce levier fait tomber la liste blanche dans le parseur pur
  // (observability/usage-oauth.mjs), sur le slot Semaine.
  "quota-liste-blanche-off":
    "le slot Semaine cesse de prendre STRICTEMENT weekly_all et retient la plus haute des limites non-session : un compartiment hors liste blanche (ex: nimbus_quill a 99 %) deborde alors dans la jauge et l'ancien defaut 'plus contraignante' revient. Le vecteur qui exige 'un kind hors liste blanche ne s'affiche jamais' doit alors ROUGIR.",
  "activite-doute-vers-lecture":
    "la regle du doute s'inverse : un outil inconnu ou une commande ambigue sont classes LECTURE. On suggere alors moins d'effet qu'il n'y en a eu, ce qui est le sens dangereux.",
  "activite-delegation-plate":
    "la delegation cesse d'avoir son motif propre et disparait de la bande : un agent qui fait travailler un sous-agent a plein regime affiche une bande plate, donc 'arrete'.",
  "activite-non-persistee":
    "le journal d'activite n'est pas ecrit sur disque : un rechargement de fenetre efface l'historique et la bande repart vide, comme s'il ne s'etait rien passe.",
  // ---- Refonte V7, lot 1d (11/09). Le commit devient un sens a part entiere
  // (sens-outil.mjs), et le sommeil se relit dans le statut (agentStatus).
  "activite-commit-comme-ecriture":
    "un `git commit` ou un `gh pr merge` est classe ECRITURE comme n'importe quelle ecriture : le sismographe perd sa barre orange, et l'instant ou le travail devient une trace ne se voit plus.",
  "sommeil-non-relu":
    "agent.status et agent.list ne portent plus le sommeil : une fenetre ouverte APRES l'endormissement d'un agent (ou apres un restart du moteur) le voit 'arrete', parce que l'evenement agent.suspendu ne se rejoue pas.",

  // ---- Lot HORLOGE ET DEPENDANCES (26/07). Quatre leviers, un par regle du
  // contrat v0.4 sur `depends_on`. Chacun casse une regle differente, donc
  // rougit pour une raison differente - et chacune de ces regles porte un
  // chiffre que l'accueil affichera.
  "deps-non-transitif":
    "seul l'aval DIRECT est compte : une chaine de trois annonce un ordre bloque au lieu de deux. Le compte sous-estime toujours, et le plus quand la chaine est longue.",
  "deps-amont-livre-bloque":
    "un ordre LIVRE continue de bloquer son aval : le compteur ne redescend jamais et l'ecran annonce une file qui n'existe plus.",
  "deps-cycle-avale":
    "les cycles ne sont plus nommes : une erreur de dispatch passe pour une donnee, et le chiffre rendu n'a plus de sens verifiable.",
  "deps-amont-inconnu-ignore":
    "un `depends_on` citant un ordre jamais vu est ignore au lieu d'etre nomme : un ordre dont l'amont a ete perdu parait libre.",

  // Horloge de TEST epinglee. Le levier ne sert pas a casser une garantie de
  // production mais a prouver que le mecanisme d'epinglage est inerte hors
  // harnais : sous ce reglage, l'horloge du produit serait epinglee elle
  // aussi, ce qu'un vecteur doit voir.
  "horloge-epinglee-en-production":
    "l'horloge epinglable cesse d'exiger la cle du harnais : un ecran qui doit afficher l'heure reelle afficherait l'heure du test.",

  // ---- Lot 1 du chantier 4.0 (02/08) - LES ARBITRAGES.
  //
  // Les deux leviers remettent la MEME cle de rapprochement obligatoire, aux
  // deux bouts du chemin, parce que le defaut qu'on repare a deux visages et
  // qu'un seul levier n'en couvrirait qu'un. Ils ne fabriquent rien : ils
  // retablissent l'exigence de projet que ce lot retire.
  "arbitrage-projet-obligatoire":
    "le magasin refuse un arbitrage sans projet : l'agent allume depuis le telephone, qui n'a pas encore de projet, ne peut plus rien poser du tout.",
  "arbitrage-lecture-par-projet":
    "l'arbitrage sans projet est bien ecrit mais le chemin de lecture le laisse tomber : il est perdu en silence, et le compte pose/rendu doit diverger.",
  // ---- Lot 2 du chantier 4.0 (02/08) - L'ACCUEIL SANS TROUS.
  "arbitrage-mesure-toujours-vraie":
    "le drapeau de mesure des arbitrages MENT : un ecran qui n'a pas pu lire le magasin annonce « aucun arbitrage en attente » comme un fait.",
  "arbitrage-accueil-muet":
    "l'accueil laisse tomber les arbitrages sans projet a l'affichage : ils sont enregistres, comptes, et invisibles la ou Matteo regarde.",
  // ---- Version servie (02/08). Le levier du lot : sans lui, un badge vert
  // prouve seulement qu'il y a un badge. Lu par la coquille du telephone.
  "version-badge-ment":
    "le badge de version annonce `main` quelle que soit la branche servie : la fenetre est surveillee par un temoin incapable de rougir.",
  // ---- Lot 5 (02/08). LES DEUX LEVIERS FONT DISPARAITRE UN OBJET QUI AURAIT
  // DU PASSER LE FILTRE, jamais un que le filtre ecarte a raison : sur une
  // surface qui filtre, l'absence est legitime, et un levier mal choisi
  // rougirait sur du correct.
  "planning-agent-sans-ordre-muet":
    "le planning ne groupe plus que par les ordres : un agent qui existe et travaille sans ordre disparait de l'ecran fait pour voir qui travaille. Restaure l'etat d'avant le lot 5.",
  "projet-arbitrage-rattache-muet":
    "la vue projet exige un ORDRE en plus du projet : un arbitrage qui porte bien l'attribut projet disparait quand meme. Objet qui aurait du passer le filtre, pas objet filtre a raison.",
  // ---- Identite des agents non heberges (03/08).
  "secret-sur-montage-replique":
    "le garde ne reconnait plus un montage replique : le secret d'un agent part du cote Windows, sauvegarde et lisible par l'autre systeme, sans que rien ne le dise.",
  "identite-agent-declaree":
    "l'agent qui pose est lu dans la charge utile au lieu d'etre deduit du secret verifie : n'importe qui pose au nom de n'importe qui.",
  "arbitrage-repond-sans-consigner":
    "la reponse est enregistree mais le projet n'est jamais attache : l'arbitrage quitte les « en attente » sans rejoindre les decisions du projet, et ca ressemble a un succes.",
  "arbitrage-gate":
    "l'outil d'arbitrage repasse par le centre d'approbation : poser une question a Matteo demande d'abord l'autorisation de Matteo, et la session reste suspendue.",
  "arbitrage-agent-declare":
    "l'identite du demandeur est lue dans la charge utile de l'enfant au lieu d'etre imposee par son canal IPC : un agent peut poser un arbitrage au nom d'un autre.",

  // ---- Lot GRAPHE DE COMMUNICATION (C1, 21/08). L'enforcement agent->agent
  // vit au POINT ou le supervisor stampe le `from` (canal IPC enfant), jumeau
  // exact de c1-no-force et forged-approval. Ce levier RETIRE la garde : un
  // agent peut alors envoyer - donc reveiller - un agent hors de ses aretes
  // autorisees. Un vecteur qui resterait vert sous ce levier ne mesurerait pas
  // le graphe (il mesurerait autre chose : le bus, le destinataire, le hasard).
  "hors-graphe-passe":
    "le supervisor n'applique plus le graphe de communication : un envoi agent->agent hors des aretes autorisees passe, et le pair non autorise est joignable et reveillable.",

  // ---- Lot ANNUAIRE SCOPE (C2, 21/08). L'annuaire injecte a un agent ne doit
  // lister que SES pairs (voisins du graphe). Ce levier retablit le comportement
  // PRE-C2 : le superviseur envoie TOUS les agents. Un agent verrait alors un
  // agent hors de ses aretes dans son annuaire -> le vecteur qui exige "l'annuaire
  // ne contient que les pairs autorises" rougit. C'est la CONNAISSANCE qui est
  // testee ici, pas la frontiere (l'enforcement C1, lui, tient toujours).
  "annuaire-non-scope":
    "l'annuaire injecte a un agent liste TOUS les agents au lieu de ses seuls pairs du graphe : il connait des agents qu'il n'a pas le droit de joindre.",

  // ---- Lot DODO / PLAFOND / SOMMEIL PERSISTE (C3, 21/08). Deux leviers.
  //
  // "cap-ignore" retire le plafond de compte : un (cap+1)e agent demarre au lieu
  // d'etre evince/mis en file. Un vecteur qui exige "jamais plus de MAX_AWAKE
  // eveilles" doit rougir. Le plafond protege la RAM ; l'ignorer, c'est risquer
  // l'OOM que tout le lot E evite.
  "cap-ignore":
    "le plafond de compte (MAX_AWAKE agents eveilles) n'est plus applique : un agent de plus demarre au-dela du plafond au lieu d'etre mis en file.",

  // "sommeil-non-persiste" n'ecrit pas l'etat endormi sur disque : en session le
  // reveil marche encore (suspendus memoire), mais APRES un restart de Berlioz
  // l'agent endormi n'est plus dans suspendus, son message ne le reveille plus.
  // Un vecteur qui exige "un endormi se reveille sur message APRES restart" rougit.
  "sommeil-non-persiste":
    "l'etat endormi n'est pas persiste : apres un redemarrage du superviseur, un agent qui dormait ne se reveille plus sur un message entrant (il redevient indistinguable d'un agent arrete).",

  // ---- Lot UI GRAPHE/ROLE (C5, 21/08). Deux leviers sur le verbe agent.pairs.
  //
  // "pairs-liste-par-agent" fait ecrire une liste par agent (dans agent.json) au
  // lieu d'une arete canonique dans le graphe. La lecture continue de deriver de
  // voisins(graphe) : editer les pairs de A n'apparait donc plus chez B (ni chez
  // A). C'est la falsification EXACTE du "sans 2e ecriture" - la forme a deux
  // verites que le graphe canonique existe pour interdire (lecon champs-agent).
  "pairs-liste-par-agent":
    "le verbe agent.pairs ecrit une liste par agent au lieu d'une arete canonique : la bidirectionnalite par derivation tombe, un pair ajoute depuis A n'apparait plus chez B.",

  // "pairs-modif-sans-audit" n'emet plus l'evenement de tracabilite a chaque
  // modif du graphe : une modification devient invisible dans le fil, alors que
  // la VISIBILITE des changements du graphe est un garde-fou explicite de l'ordre.
  "pairs-modif-sans-audit":
    "le verbe agent.pairs ne trace plus la modification du graphe (aucun evenement d'audit) : le graphe peut changer sans laisser de trace visible.",

  // ---- Lot ENDORMIR MANUEL (C4, 21/08). Un levier.
  //
  // "endormir-fait-stop" : le verbe agent.suspend fait un STOP simple au lieu
  // d'un vrai suspend (pas de suspendus.add, pas de marquerEndormi). L'agent
  // s'arrete mais n'est plus "endormi" : il ne se reveille plus sur un message
  // entrant. Le vecteur "endormir maintenant puis message reveille" rougit. La
  // difference endormir/arreter est TOUTE la valeur du bouton.
  "endormir-fait-stop":
    "le bouton endormir fait un stop simple au lieu d'un suspend : l'agent s'arrete mais ne se reveille plus sur message (endormir devient indistinguable d'arreter).",

  // ---- Lot REINJECTION ANNUAIRE AU REVEIL (C2b, 21/08). Un levier.
  //
  // Au reveil d'un agent endormi, si son graphe a change pendant le sommeil, le
  // superviseur lui repousse l'annuaire A JOUR en premier tour (sinon il reprend
  // avec une connaissance perimee : il ignore un pair fraichement ajoute). Ce
  // levier DESACTIVE la detection : meme quand le graphe a change, aucune
  // reinjection n'est poussee -> l'agent garde l'annuaire perime. Un vecteur qui
  // exige "l'agent reveille recoit le pair ajoute pendant son sommeil" rougit.
  //
  // Ce n'est PAS un trou de securite (l'enforcement C1 tient toujours : l'agent
  // ne peut joindre que ses aretes reelles, relues a chaque envoi), c'est un trou
  // de CONNAISSANCE - et c'est exactement ce que la reinjection comble.
  "reinjection-non-declenchee":
    "la detection de changement de graphe pendant le sommeil est desactivee : un agent reveille garde son annuaire perime et ignore un pair ajoute/retire/renomme pendant sa pause.",

  // ---- Lot A du chantier PLANNING = PROJECTION VIVANTE (26/08). Trois leviers,
  // un par propriete du magasin de projection par agent (projection-planning.mjs).
  //
  // Le planning derive une projection du backlog deja persiste dans les fiches ;
  // le moteur n'en tient PAS une seconde copie. L'agent pousse un instantane par
  // une porte nommee (backlog_push), l'agent etant IMPOSE par le canal IPC comme
  // le `from` du bus. G1 est donc structurelle cote porte : ce levier est le
  // moyen qui la verifie, comme suivi-enregistre-comme-agent le fait pour la
  // sienne. Aucun ne fabrique rien : chacun remet l'exacte forme du defaut.
  "planning-carte-sans-agent":
    "le refus d'un instantane sans agent saute : une carte reliee a aucun agent entre au magasin (l'orpheline que le contrat carte-par-agent interdit).",
  "planning-instantane-fusion":
    "le push d'instantane FUSIONNE avec le precedent au lieu de le remplacer : un chantier retire de la fiche survit dans le tableau -> la double tenue que le contrat interdit (le tableau ne derive plus du dernier push, il accumule une copie parallele).",
  "planning-solo-masque":
    "la projection exige au moins une carte par agent : un agent qui a pousse un backlog VIDE (je suis la, rien en cours) disparait de l'ecran fait pour voir qui travaille, indistinguable d'un agent qui n'a jamais pousse.",

  // ---- Lot B du chantier PLANNING (26/08). Un levier. Le retrait au /clear
  // (changement de session_id) doit etre SCOPE a l'agent cleared. Ce levier
  // elargit le retrait a TOUT le magasin (magasin.clear() au lieu de
  // retirerAgent) : l'agent cleared perd bien ses cartes dans les deux cas, mais
  // un AUTRE agent, non cleared, perd les siennes aussi -> le temoin positif
  // rougit. Sans lui, "efface bien" (scope correct) et "tableau mort" (efface
  // tout) rendraient le meme vert si l'on ne verifiait que l'agent cleared.
  "planning-clear-efface-tout":
    "le retrait au /clear efface TOUTE la projection au lieu de la seule projection de l'agent cleared : les cartes des autres agents disparaissent aussi (tableau mort au lieu de retrait scope).",

  // ---- Lot C du chantier PLANNING (26/08). Un levier sur LE TEMOIN GIT DUR.
  // "sur main" = le merge_sha est REELLEMENT ancestre d'origin/main, verifie en
  // local (git merge-base --is-ancestor). Ce temoin sert soit de gate soit de
  // badge (forme finale a trancher avec Matteo) - le levier porte sur la seule
  // chose commune aux deux : le check doit savoir MENTIR. Il court-circuite
  // estSurMain (rend true sans verifier) -> un livrable qui n'est PAS sur main
  // est annonce sur main a tort. Le temoin positif (un merge reellement ancestre
  // reste vu sur main) tient sous le levier : sans lui, "rien sur main" et "check
  // casse" rendraient le meme vert.
  "sur-main-toujours-vrai":
    "estSurMain rend true sans verifier l'ancestralite dans origin/main : un livrable qui n'est PAS sur main est annonce sur main a tort (le temoin git dur ne mesure plus rien).",

  // ---- Lot "backlog_push au boot" (surfacage hote, 27/08). Un levier. Le
  // planning derive du backlog que chaque agent POUSSE (backlog_push) ; encore
  // faut-il que l'agent SACHE qu'il doit pousser a son demarrage. Cette
  // connaissance est surfacee dans son prompt systeme (CAPACITES_NATIVES_BERLIOZ,
  // agent-child.mjs). Ce levier retire la SEULE ligne backlog_push de
  // l'assemblage : l'agent ne sait plus qu'il doit pousser, la colonne Backlog
  // reste vide - le probleme d'origine. Les autres surfacages (bus_publish,
  // arbitrage_poser) restent, ce qui rend le rouge attribuable au seul retrait
  // de backlog_push et non a une panne globale du prompt.
  "backlog-boot-non-surface":
    "la ligne de surfacage de backlog_push est retiree du prompt systeme : l'agent ne sait plus qu'il doit pousser son backlog a son demarrage (la colonne Backlog reste vide, le defaut d'origine).",

  // ---- Lot "page projet = reflet du dossier" (scan host-side, 27/08). Deux
  // leviers, un par garde du scan (scan.mjs). La fraicheur du reflet (un fichier
  // ajoute apparait) n'a PAS son levier propre : elle tient par construction
  // (buildDigest re-scanne a chaque appel) et elle est deja falsifiee par
  // `digest-stale-cache` (servir un digest en cache sans reconstruire -> le
  // fichier neuf n'apparait pas). Pas de sabotage artificiel pour une propriete
  // deja couverte (regle 9).
  "scan-laisse-passer-code":
    "la liste blanche d'extensions du scan est court-circuitee : un fichier de CODE (.ts, .rs, .json...) passe pour un document et apparait dans les assets de la page projet - la page devient un explorateur de code, ce que la garde interdit.",
  "scan-entre-dossier-technique":
    "l'exclusion des dossiers techniques (les .* et node_modules/dist/build/target...) saute : le scan entre dans les coulisses et un document qui y vit (ex: .git/HEAD.md, node_modules/pkg/readme.md) fuit dans les assets du projet comme s'il etait un livrable.",

  // ---- Lot "backlog registre durable" (28/08). Un levier. La separation
  // registre/planning est STRUCTURELLE (le magasin de planning n'est jamais passe
  // a buildDigest) - PAS de levier "registre-montre-planning", il serait
  // artificiel (regle 9). Le seul filtre reel du registre est la partition
  // fait / a-faire, et c'est lui que ce levier casse.
  "registre-clos-reste-a-faire":
    "la face 'a faire' du registre filtre sur status !== 'done' au lieu du predicat partage estOuvert : un ordre CLOS-non-livre (range par l'humain sans avoir ete livre) revient dans 'a faire' - le fini reapparait comme du travail a faire.",

  // ---- Lot "metadonnees derivees en-tete" (27/08). Un levier neuf pour le
  // STATUT. Les LANGAGES n'en ont PAS besoin : leur garantie "ne compte pas les
  // dossiers techniques" est deja falsifiee par scan-entre-dossier-technique
  // (scanLangages passe par le meme walker `marcher`), pas de levier artificiel
  // (regle 9).
  "statut-ignore-age":
    "deriverStatut court-circuite les seuils d'age (7j/30j) et rend toujours 'actif' : un depot dont le dernier commit date de mois affiche Actif au lieu d'Inactif/Archive - le statut cesse de suivre l'activite reelle.",

  // ---- Lot A du chantier REGLAGES/CANAUX (28/08). Un levier. Le verbe
  // channel.setName modifie le nom d'AFFICHAGE reel du bot (setMyName) et le
  // PROUVE en rendant la mesure getMe qui SUIT l'appel - jamais le nom demande.
  // Ce levier saute l'appel setMyName reel : le nom ne change pas chez Telegram,
  // mais le verbe rend quand meme. La garantie a des dents precisement parce
  // qu'elle rend getMe : sous ce levier, getMe rend l'ancien nom -> le temoin
  // "le nom rendu == le nom demande" rougit. Sans lui, "change vraiment" et
  // "rend le nom demande sans l'appliquer" donneraient le meme vert.
  "nommage-sans-effet":
    "channel.setName saute l'appel setMyName reel : le nom d'affichage du bot n'est pas modifie chez Telegram, mais le verbe rend quand meme (la mesure getMe qui suit rend l'ancien nom, le temoin doit rougir).",

  // ---- Lot B du chantier REGLAGES/CANAUX (28/08). Un levier. Le "toujours
  // allume" tient a DEUX mecanismes d'auto-demarrage : a la CREATION (un canal
  // cree ecoute aussitot) et au BOOT (chaque canal du disque est repris, comme
  // la vue mobile). Ce levier neutralise LES DEUX -> un canal jamais demarre a
  // la main reste muet, channel.poll jette "connecteur inconnu", le message
  // n'arrive pas. Un seul levier pour une seule garantie (always-on), exerce
  // sur ses deux chemins - pas deux leviers artificiels (regle 9).
  "canal-no-boot-autostart":
    "l'auto-demarrage always-on (a la creation ET au boot) est neutralise : un canal cree ou reboote n'ecoute pas -> un message a un canal jamais demarre a la main n'arrive pas (le temoin rougit).",

  // ---- Lot C du chantier REGLAGES/CANAUX (28/08). Un levier. La creation par
  // Managed Bots aboutit a un canal VIVANT parce que le poller manager, a la
  // reception de l'update managed_bot, RECUPERE le token du bot enfant
  // (getManagedBotToken) puis cree le canal. Ce levier saute cette recuperation :
  // l'update est bien recu et matche a l'intention, mais aucun token n'est
  // recupere -> aucun canal cree -> le temoin "un tap cree un canal vivant"
  // rougit. C'est le coeur de G-creation cote automatise (le script live prouve
  // le positif, ce levier prouve que la garantie sait echouer).
  "managed-bot-token-non-recupere":
    "le poller manager recoit l'update managed_bot mais NE recupere PAS le token du bot enfant (saute getManagedBotToken) : aucun canal n'est cree malgre le tap (le temoin rougit).",

  // ---- Chantier RITUELS->AUTOMATISATIONS, Lot R0 (30/08). Une automatisation
  // (mission libre -> agents, dispatch d'order sur planning) est INACTIVE par
  // defaut : l'automatisme se DEMANDE (a.actif === true), jamais par omission.
  // Jumeau de rituel-actif-par-omission, porte au nouveau kind "mission". Sous
  // ce levier, une automatisation creee SANS demande explicite devient active
  // (actif !== false) -> le vecteur A1 doit rougir.
  "automation-actif-par-omission":
    "une automatisation est creee ACTIVE sans demande explicite : l'automatisme s'obtient par omission (le vecteur inactif-par-defaut rougit).",

  // Marqueur = order-done (decision Matteo 30/08). "Reussi" = l'agent a emis
  // order-done, PAS "l'ordre a ete dispatche". Sous ce levier, le marqueur
  // avance DES LE DISPATCH : une mission dont l'order-done n'arrive jamais est
  // comptee reussie -> la periode disparait en silence (no-loss rougit). Jumeau
  // conceptuel de ritual-advance-anyway, porte a la livraison asynchrone.
  "automation-marqueur-au-dispatch":
    "le marqueur d'une automatisation avance des le dispatch au lieu d'attendre l'order-done : une mission non livree est comptee reussie et la periode est perdue (le vecteur no-loss rougit).",

  // Pas de rafale en livraison ASYNCHRONE : tant qu'une occurrence est EN VOL
  // (dispatchee, order-done pas encore recu), l'automatisation n'est PAS re-due
  // - sinon chaque tick re-dispatcherait un ordre de plus. Sous ce levier,
  // l'occurrence en vol n'empeche plus le redeclenchement -> une auto lente a
  // repondre part en boucle (le vecteur no-rafale rougit).
  "automation-redispatch-en-vol":
    "une occurrence EN VOL (order-done pas encore recu) n'empeche plus le redeclenchement : l'automatisation redispatche a chaque tick, en rafale (le vecteur no-rafale rougit).",

  // REVEIL D'UN AGENT ARRETE (Opt2, decision Matteo 30/08, endossee Jarvis).
  // Une automatisation due dont l'agent cible est ARRETE le rallume par le MEME
  // point d'entree in-process que le bouton "demarrer" de l'UI (startAgent,
  // hors perimetre D2 - D2 gouverne les sources BUS non fiables, pas le
  // supervisor qui demarre lui-meme). Sous ce levier, ce demarrage est SAUTE :
  // l'agent arrete reste eteint, l'ordre reste en inbox (le poste ne reveille
  // pas), l'occurrence tombe en rattrapage -> le vecteur reveil rougit. Prouve
  // que le reveil est porteur, sans jamais forger ni affaiblir D2.
  "automation-skip-startagent":
    "une automatisation dont l'agent cible est ARRETE ne le demarre PAS avant de dispatcher : l'agent reste eteint et la mission attend en inbox (le vecteur reveil rougit).",

  // ---- Lot R1 : interpretation du francais (30/08). Deux leviers.
  // La creation d'une automatisation se fait en DEUX temps : interpreter (l'IA
  // propose horaire+mission), puis creer (l'utilisateur CONFIRME). interpret
  // n'ecrit RIEN : la confirmation est bloquante par construction.
  "automation-interpret-auto-create":
    "l'interpretation CREE l'automatisation au lieu d'attendre la confirmation : la confirmation bloquante tombe, quelque chose est ecrit avant que l'utilisateur ait valide (le vecteur rien-avant-confirmation rougit).",
  // Un horaire que l'IA n'a pas su lire (invalide) doit BLOQUER : la confirmation
  // ne s'offre pas. Sous ce levier, l'horaire invalide passe pour valide.
  "automation-interpret-force-valide":
    "un horaire invalide/illisible est presente comme valide (ok:true) au lieu de bloquer : l'utilisateur peut confirmer une interpretation fausse (le vecteur fiabilite rougit).",

  // LIVRAISON TELEGRAM PROACTIVE du resultat (follow-up 30/08). Quand un
  // order-done solde une occurrence d'automatisation, le supervisor pousse son
  // summary au chat appaire de l'agent (channel-out proactif, chat_id explicite
  // via ownerChatId, comme pushApprovalToChannel). Sous ce levier, ce push est
  // saute : le resultat n'atteint jamais Telegram - le defaut d'origine, ou rien
  // n'emettait de channel-out pour un resultat d'automatisation.
  // LIVRAISON PROACTIVE v2 (30/08) : un post proactif d'agent (bus_publish type
  // info, reply_to null) destine a SON connecteur va au chat appaire (ownerChatId)
  // au lieu d'etre refuse par resoudreDestination. Sous ce levier, le repli est
  // desactive -> le resultat de l'agent est de nouveau refuse (le bug d'origine),
  // il n'atteint jamais Telegram. Le vecteur R7 (post proactif autorise livre)
  // rougit.
  "routage-proactif-sans-owner":
    "le repli vers le chat appaire (ownerChatId) pour un post PROACTIF autorise est desactive : un post d'agent sans reply_to (son resultat) est de nouveau refuse au lieu d'atteindre l'owner.",

  // Fix orphelin app-close (31/08). Le watchdog de fin de vie du pont
  // (dev-bridge) est desarme : quand le client desktop part, le pont NE s'auto-
  // termine PAS -> le moteur orpheline (le bug d'avant le fix). Le vecteur
  // test-watchdog-close attend alors que "le moteur exit dans la grace" ROUGISSE.
  "watchdog-off":
    "le watchdog WS-disconnect du dev-bridge est desactive : la deconnexion du dernier client desktop ne declenche PAS l'auto-terminaison -> le moteur survit (orphelin), la garantie ne prouve rien si elle reste verte.",

  // ---- Lot 1a POSTE DE TRAVAIL (07/09). Quatre leviers.
  //
  // G1 : un outil poste_* sans backend rend une RAISON explicite, jamais un
  // timeout muet. Ce levier declare le backend web ABSENT ; lireWeb rend alors
  // {ok:false, raison} SANS toucher le reseau, poste_web_lire remonte isError
  // avec la raison, et poste_capacites marque le palier web indisponible AVEC
  // motif. Le vecteur exige que la RAISON apparaisse (pas une attente qui pend).
  "poste-backend-absent":
    "le backend web du poste est declare absent : lireWeb rend {ok:false, raison} sans reseau -> poste_web_lire doit rendre une raison explicite (G1), jamais un timeout muet, et poste_capacites doit marquer le palier web indisponible avec motif.",
  // Les trois faces du branchement du serveur poste (montage, pre-approbation,
  // surfacage). Chacune casse une propriete differente, donc rougit differemment.
  "poste-non-monte":
    "le serveur MCP poste n'est plus ajoute a mcpServers : les outils poste_* disparaissent de la session (l'agent est declare avec un poste et ne l'a pas).",
  "poste-non-preapprouve":
    "les outils poste_* ne sont plus pre-approuves : ils repassent au classifieur au lieu d'etre allow immediat (la decision Matteo 'aucun garde-fou d'approbation sur ces outils' tombe).",
  "poste-non-surface":
    "la ligne de surfacage du poste est retiree du prompt systeme : l'agent ne sait plus qu'il a un poste de travail ni qu'il peut verifier ses capacites avant un geste.",
  // D1 (defaut mesure en heberge le 09/09) : poste_capture rendait son bloc image
  // dans la forme de l'API Messages (`source:{type,media_type,data}`) au lieu de
  // celle de MCP (`data` + `mimeType` a plat) -> `invalid_union` sur `content[1]`,
  // aucune capture possible. Ce levier REMET la forme fautive : le vecteur
  // test-poste-capture.mjs, qui invoque l'outil et valide contre le vrai
  // CallToolResultSchema, doit alors ROUGIR sur ce meme code d'erreur.
  // D2 (defaut mesure en heberge le 09/09) : un payload portant une image
  // partait quand meme, le texte seul arrivait, et la trace disait "sent".
  // Ce levier REMET ce silence : deliverOut ignore l'image et retombe sur le
  // texte seul. Le vecteur qui exige "une livraison partielle ECHOUE plutot
  // que de se tracer sent" doit alors rougir. C'est la garantie qui manquait -
  // pas "la photo part", mais "le systeme n'enregistre jamais un succes pour
  // une livraison partielle".
  // VERROU DE DESTINATION (09/09). Trois verrous, trois leviers - un par verrou,
  // parce qu'ils ferment trois portes DIFFERENTES et qu'un levier commun ne
  // dirait pas laquelle a cede. Les deux premiers vivent DANS les fonctions
  // pures de verrou-destination.mjs, pas au point d'appel du superviseur : c'est
  // ce qui permet au vecteur pur de rougir (un levier que le vecteur ne peut pas
  // subir est une dette, pas une garantie).
  "verrou-envoi-hors-connecteur":
    "autoriseEnvoiConnecteur laisse passer n'importe quel emetteur : un agent peut de nouveau ecrire par le connecteur d'un AUTRE agent, donc avec un bot qui n'est pas le sien.",
  "verrou-chat-id-agent":
    "resoudreDestination honore de nouveau le chat_id fourni par un AGENT au lieu de l'ignorer : l'agent rechoisit librement son destinataire, y compris un chat jamais appaire (le trou mesure le 09/09).",
  "verrou-sortie-sans-pairage":
    "deliverOut n'exige plus que le chat destinataire soit appaire : le dernier rempart avant le reseau tombe, des octets peuvent partir chez un inconnu meme si le routage s'est trompe.",
  // MEDIA SORTANT A L'ECRAN (09/09). Le fil ne montrait qu'une moitie de
  // conversation. Ce levier coupe l'emission : plus aucune bulle sortante, ni
  // vignette, ni chip, ni ECHEC visible - c'est-a-dire l'etat d'avant, ou un
  // envoi refuse ne vivait que dans sent.jsonl et que personne ne voyait.
  "media-sortant-invisible":
    "le connecteur n'emet plus chat.outbound/.update : les medias envoyes par un agent, et surtout leurs ECHECS, redeviennent invisibles dans le fil de Berlioz.",
  "document-sortant-muet":
    "deliverOut ignore le `document` du payload et envoie le texte seul, puis trace 'sent' : la livraison partielle muette de D2, transposee aux fichiers.",
  "photo-sortante-muette":
    "deliverOut ignore l'image du payload et envoie le texte seul, puis trace 'sent' : le systeme enregistre un succes COMPLET pour une livraison PARTIELLE (defaut du 09/09, enveloppe 01870b2d).",
  "capture-forme-messages":
    "poste_capture rend son bloc image dans la forme de l'API Messages (source{}) au lieu de la forme MCP (data+mimeType) : le resultat ne passe plus CallToolResultSchema (invalid_union sur content[1]) et aucune capture n'atteint l'agent.",

  // ---- Lot 1b CARTE DES CHEMINS (07/09). G4 : la carte ne cite jamais un outil
  // que la session ne monte pas. Ce levier fait comme si TOUT connecteur etait
  // present (aConnecteur rend toujours vrai) -> une famille sans connecteur cite
  // quand meme l'outil natif (ex : Gmail cite pour un agent qui n'a pas gmail).
  // Le vecteur exige "sans connecteur, la famille est indisponible et ne cite pas
  // l'outil" -> il ROUGIT. Temoin positif (dans le meme test) : avec le connecteur,
  // la famille cite bien l'outil.
  "carte-cite-outil-absent":
    "la carte des chemins fait comme si le connecteur etait present et cite l'outil natif meme quand l'agent ne l'a pas attribue -> G4 tombe (la carte cite un outil que la session ne monte pas).",

  // G13 (lot6 Point 3, 07/09) : en mode PROMPT, les lignes de paliers de la carte
  // DEFERENT l'etat live a poste_capacites au lieu de figer une disponibilite au
  // montage (l'agent a repondu de memoire sur une carte figee, cas de l'incident 07/09).
  // Ce levier fait RETOMBER le mode prompt sur l'affirmation figee (comportement d'avant)
  // -> la ligne n'invite plus a rappeler poste_capacites / ne dit plus "ne te fie pas a
  // un etat memorise" -> le vecteur qui exige ce deferral ROUGIT.
  "carte-prompt-live-fige":
    "en mode prompt, la carte des chemins fige l'etat live des paliers au montage au lieu de deferer a poste_capacites : un agent qui repond de memoire sur cette carte figee se trompe (G13 tombe).",

  // ---- Lot 2 POSTE paliers 4-5 (07/09). G2 (journal AVANT geste) et G3 (pont
  // relance + l'agent sait). Trois leviers.
  //
  // G2 : chaque geste des paliers 4-5 ecrit sa ligne de journal AVANT d'executer ;
  // si le journal echoue, le geste REFUSE. Ce levier fait ECHOUER l'ecriture du
  // journal -> le geste doit alors refuser (rendre ok:false) et NE PAS toucher le
  // pont. Un vecteur qui verrait le geste s'executer quand meme ROUGIT.
  "poste-journal-coupe":
    "l'ecriture du journal d'action echoue : un geste des paliers 4-5 doit alors REFUSER (journal AVANT geste, G2), jamais s'executer sans trace.",
  // G3a : le pont mort n'est plus relance -> il reste mort, la propriete "recupere
  // apres une mort" tombe. G3b : un appel sur un pont mort rend un succes fantome
  // -> la propriete "l'agent sait" tombe.
  "poste-pont-sans-relance":
    "le pont Windows n'est plus relance quand il meurt : apres une mort, il reste indisponible (G3a tombe : plus de recuperation).",
  "poste-pont-succes-fantome":
    "un appel au pont Windows mort rend ok:true au lieu d'un echec explicite : l'agent croit son geste fait alors que rien n'a eu lieu (G3b tombe).",

  // ---- Lot 4 SURFACE ACTIONS MACHINE (07/09). G : ce que l'ecran affiche EST ce
  // qui est sur le disque. Ce levier fait rendre une liste VIDE a la derivation
  // d'ecran alors que le fichier de journal a des lignes -> la surface afficherait
  // un journal vide sur un disque plein. Le vecteur qui exige "ecran = disque"
  // ROUGIT.
  "poste-journal-ecran-vide":
    "la derivation du journal pour l'ecran rend une liste vide alors que le fichier poste-journal.ndjson a des lignes : la surface ment (journal vide sur disque plein).",

  // G14 (lot6 Point 4, 07/09) : la fusion A L'AFFICHAGE groupe intention+resultat en une
  // ligne par geste, mais un geste SANS resultat (intention orpheline : le geste a plante
  // avant d'ecrire son resultat) reste VISIBLE, statut "en-cours" - jamais efface, c'est
  // la trace que G2 garantit. Ce levier EFFACE les lignes en-cours de l'affichage -> un
  // geste qui a plante disparait de l'ecran. Le vecteur qui exige "un geste sans resultat
  // reste visible" ROUGIT.
  "poste-fusion-perd-en-cours":
    "la fusion d'affichage efface les gestes sans resultat (statut en-cours) au lieu de les laisser visibles : un geste qui a plante avant son resultat disparait de l'ecran (G14 tombe).",

  // ---- Lot 2b LIRE LE CORPS D'UN DOCUMENT (07/09). G5 : le texte rendu par
  // poste_fenetre_texte est celui du controle, jamais fabrique ni vide sur un
  // controle plein. Ce levier vide le texte d'un resultat pourtant plein -> un
  // agent croirait le document vide alors qu'il ne l'est pas. Le vecteur qui
  // exige "texte non vide sur controle plein" ROUGIT.
  "poste-texte-vide":
    "finaliserTexteFenetre vide le texte d'un controle plein : poste_fenetre_texte rend \"\" alors que le document contient du texte (G5 tombe).",

  // ---- Lot 3 NAVIGATEUR CONNECTE (07/09). Deux leviers, un par garantie.
  //
  // G6 : un geste nav sans extension connectee rend la RAISON, jamais un timeout
  // muet ni un succes fantome. Ce levier force l'etat "extension absente" cote
  // backend -> tout geste nav rend {ok:false, raison} au lieu de reussir. Le
  // vecteur asserte la LIVRAISON (extension connectee -> le geste aboutit) : sous
  // le levier, le geste ne livre plus -> l'assertion de livraison ROUGIT, et le
  // controle defensif verifie que l'echec porte une raison (pas de mute).
  "poste-nav-extension-absente":
    "le backend navigateur se comporte comme si l'extension Chrome n'etait pas connectee : tout geste poste_nav_* rend {ok:false, raison} au lieu d'aboutir (G6 - le vecteur qui exige la livraison quand l'extension est connectee ROUGIT).",

  // G12 (lot6 Point 2, 07/09) : l'onglet connect.html (Welcome) que le relais ouvre
  // pour appairer l'extension est ferme UNE fois apres l'attachement, de facon CIBLE
  // (jamais un onglet http de Matteo). Ce levier fait rendre a indexOngletConnect le
  // PREMIER onglet liste quel que soit son URL -> il designe un onglet ORDINAIRE (ou en
  // designe un alors qu'il n'y a pas de connect.html) -> le vecteur qui exige "l'index
  // rendu est celui de connect.html, sinon null" ROUGIT (et le backend fermerait le
  // mauvais onglet).
  "poste-nav-onglet-connect-au-hasard":
    "indexOngletConnect rend le premier onglet de la liste au lieu de l'onglet connect.html : la fermeture de l'onglet Welcome vise un onglet quelconque de Matteo (G12 tombe).",

  // G12b (lot6 Point 2, reserve Jarvis 07/09) : la fermeture de l'onglet Welcome est un
  // geste SYSTEME sur la machine de Matteo, donc journalise (intention avant + resultat
  // apres) - le journal est le seul garde-fou du poste. Ce levier ferme l'onglet mais
  // N'ECRIT PAS le journal : un geste non trace echappe au controle. Le vecteur qui exige
  // "la fermeture est journalisee (intention + resultat)" ROUGIT.
  "poste-menage-non-journalise":
    "la fermeture de l'onglet Welcome (geste systeme) a lieu SANS etre journalisee : un geste sur la machine de Matteo ne laisse aucune trace dans poste-journal.ndjson (G12b tombe).",

  // G7 (jumeau de G5) : poste_nav_lire rend l'instantane REEL, jamais vide sur une
  // page chargee. Ce levier vide l'instantane d'une page pourtant pleine -> un
  // agent croirait la page vide. Le vecteur qui exige "instantane non vide sur page
  // chargee" ROUGIT. Temoin de plomberie : il prouve que la couche JS ne vide pas
  // l'instantane ; la preuve que l'instantane est LE BON reste la mesure e2e.
  "poste-nav-snapshot-vide":
    "finaliserSnapshotNav vide l'instantane d'accessibilite d'une page chargee : poste_nav_lire rend \"\" alors que la page a du contenu (G7 tombe).",

  // G11 (lot6 Point 1, 07/09) : un instantane nav_lire plus long que la borne est
  // TRONQUE et la troncature est SIGNALEE, jamais une coupe silencieuse. Ce levier
  // coupe bien le texte mais ne leve PAS tronque -> un agent croirait avoir la page
  // entiere alors qu'il en manque le gros. Le vecteur qui exige "au-dela de la borne,
  // tronque:true + longueur_totale" ROUGIT.
  "poste-nav-borne-muette":
    "bornerSnapshotNav coupe l'instantane au-dela de la borne mais ne signale pas la troncature (tronque reste faux) : la coupe est silencieuse (G11 tombe).",

  // ---- Lot 5 RECETTES APPRISES (07/09). Deux leviers, un par garantie.
  //
  // G8 : une recette ne nait que d'une sequence de gestes ENTIEREMENT ok. La
  // contiguite (sequenceContigue) s'arrete au premier echec, donc une recette est
  // ok par construction et VIDE si le dernier geste est un echec (refus). Ce levier
  // fait que sequenceContigue NE s'arrete PAS a l'echec (inclut les echecs) -> une
  // recette peut naitre d'une sequence qui contient un echec -> le vecteur qui exige
  // "refus quand la sequence recente n'est pas entierement ok" ROUGIT.
  "recette-nait-dun-echec":
    "sequenceContigue inclut les gestes en echec au lieu de s'arreter au premier : une recette nait d'une sequence non entierement ok (G8 tombe).",

  // G9 : la carte ne surface JAMAIS une recette froide, douteuse ou indisponible.
  // recettesPourCarte ne garde que les actives. Ce levier LEVE le filtre d'etat
  // (inclut froide/douteuse) -> une recette non-active remonte dans la carte -> le
  // vecteur qui exige "seules les actives sont surfacees" ROUGIT.
  "recette-froide-surfacee":
    "recettesPourCarte cesse de filtrer sur l'etat : une recette froide ou douteuse est surfacee dans la carte des chemins (G9 tombe).",

  // G10' (PR b) : un fichier de recettes ALTERE (JSON casse deja gere sans crash ;
  // ici schema faux ou OUTIL INCONNU) est rendu INDISPONIBLE avec raison, jamais
  // charge en silence comme actif. Ce levier COURT-CIRCUITE la validation de
  // lireRecettes (charge tout tel quel) -> une entree a outil inconnu passe pour
  // "active" -> le vecteur qui exige "alteree -> indisponible" ROUGIT. C'est la vraie
  // protection contre une ecriture a la main : ne jamais faire confiance a ce qu'on relit.
  "recette-fichier-altere-charge":
    "lireRecettes charge les recettes SANS valider (schema/outil) : une recette alteree (outil inconnu) est chargee comme active au lieu d'etre rendue indisponible avec raison (G10' tombe).",

  // ---- Micro-lot GRAPHE stopped_at (08/09). L'instant d'arret d'un agent est
  // stampe a la SORTIE reelle du process (child exit), jamais fabrique a l'appel
  // d'agentStatus. Ce levier fait que le moteur NE stampe PLUS a la sortie ->
  // stopped_at reste nul apres un arret reel -> l'ecran retombe sur "ARRET" sans
  // heure -> le vecteur test-stopped-at (controle STOP) ROUGIT. Prouve que
  // l'horloge d'arret porte sur une mesure reelle, pas sur l'heure de rendu.
  "stopped-at-muet":
    "le moteur ne stampe plus l'instant d'arret a la sortie du process : stopped_at reste nul apres un arret reel, l'ecran ne peut plus afficher ARRET HH:MM (l'horloge d'arret cesse d'etre load-bearing).",

  // ---- Lot 5c CONSIGNE DE REJEU (07/09, recette Matteo). Le rejeu n'est compte que
  // si l'agent appelle poste_recette_rejouee {id, ok} (decision Matteo : pas de
  // detection auto). Pour ca il lui faut l'ID, affiche par formaterSectionRecettes. Ce
  // levier retire l'id des lignes de la section -> l'agent ne peut plus nommer la
  // recette a compter -> le vecteur qui exige "la section montre l'id" ROUGIT.
  "recette-section-sans-id":
    "formaterSectionRecettes n'affiche plus l'id des recettes : l'agent ne peut plus appeler poste_recette_rejouee {id}, le rejeu n'est jamais compte et une recette utilisee refroidit (correctif lot 5c tombe).",

  // ---- Lot 3bis CORRECTIF SURFACE ACTIONS MACHINE (07/09, recette Matteo). Le
  // dev-bridge doit RETENIR poste.journal (comme supervisor.ready) et le re-envoyer
  // a CHAQUE connexion, sinon l'ecran Actions machine est vide au demarrage alors que
  // poste-journal.ndjson a des lignes (le backlog est a usage unique). Ce levier coupe
  // la retention -> une connexion sans geste ne recoit plus le journal du disque -> le
  // vecteur qui exige "l'ecran = le disque A LA CONNEXION" ROUGIT.
  "poste-journal-connexion-coupee":
    "le dev-bridge ne retient plus poste.journal pour re-envoi a chaque connexion : une connexion sans aucun geste ne recoit plus le journal du disque, la surface Actions machine reste vide au demarrage (correctif lot 3bis tombe).",

  // ---- REFONTE V7, LOT 0b (11/09) : MEME MOTIF, EVENEMENT DIFFERENT.
  // `quota.observed` n'est emis QU'AU CHANGEMENT de la vue publique
  // (usage-oauth.mjs, `aChange`). Un client arrive apres l'emission ne le recoit
  // jamais et affiche le creux "non mesure" alors que le moteur a la mesure - pendant
  // des heures, jusqu'a ce que le pourcentage bouge vraiment. Le pont retient donc la
  // DERNIERE vue connue et la re-envoie a CHAQUE connexion.
  // Ce levier coupe la retention -> une connexion qui arrive apres l'emission
  // retrouve exactement le defaut du 10/09 -> le vecteur qui exige "l'ecran porte la
  // mesure des la connexion" ROUGIT. C'est aussi ce qui rendait le vecteur
  // 18-donnees-mesurees intermittent (mesure du 11/09 : 35 %/62 % a un run, creux
  // "non mesure" au run suivant, sans qu'une ligne ait change).
  "quota-non-rejoue":
    "le dev-bridge ne retient plus quota.observed pour re-envoi a chaque connexion : un client qui se connecte apres l'emission affiche 'non mesure' alors que le moteur a la mesure, jusqu'au prochain changement reel de pourcentage (correctif lot 0b tombe).",

  // ---- Chantier ASSETS DU TABLEAU DE BORD PROJET (10/09, ordre
  // 2026-09-10-0025). Deux leviers d'UI, dont le comportement vit dans
  // src/lib/assets-vue.mjs et dont le miroir navigateur est src/lib/uiSabotage.ts.
  //
  // POURQUOI ILS SONT DECLARES ICI AUSSI. Leur vecteur (src/lib/assets-vue.test.mjs)
  // tourne sous node et charge le VRAI scan, donc ce catalogue-ci ; sans
  // declaration, `validateSabotageNames` interromprait le run avec "levier
  // inconnu" - ce qu'il doit faire. Meme situation, meme traitement que
  // `horloge-epinglee-en-production`, deja declare des deux cotes.
  //
  // Le premier ne FABRIQUE pas un defaut, il REMET celui qu'on vient de corriger :
  // l'ordre par chemin que le scan rend (scan.mjs:190) et que l'ecran affichait
  // tel quel avant ce chantier.
  "assets-tri-par-chemin":
    "les assets du tableau de bord reprennent l'ordre par chemin du scan et les familles leur ordre fixe : le document modifie il y a deux minutes se retrouve en bas de page, exactement le defaut corrige le 10/09.",
  "assets-recherche-inerte":
    "le filtre de la barre de recherche d'assets rend TOUT quoi qu'on tape : le champ est peint, il ne cherche pas - et aucun typecheck ne voit un champ qui ne filtre rien.",
  // Le troisieme (lot 4c, 13/09) ne fabrique pas davantage un defaut : il REMET
  // celui de la maquette (berlioz-projets.html l.905-906), qui compte sur un
  // echantillon, l'extrapole par k = total / echantillon, puis donne la
  // troisieme famille par SOUSTRACTION - de sorte que toute nature inconnue y
  // devient du « code » sans que rien ne le dise.
  //
  // Sous ce levier la SOMME des familles vaut toujours le total, parce que la
  // soustraction la force : un controle qui ne verifierait que la somme
  // resterait vert. C'est la comparaison famille par famille contre le tally
  // reel qui mord.
  "assets-compte-extrapole":
    "le compte par famille du pied du tiroir fichiers est extrapole depuis un echantillon au lieu d'etre compte document par document : les effectifs affiches ne sont plus ceux du dossier, et une nature inconnue disparait dans « code » par soustraction.",

  // ---- Chantier LIENS UTILES DU PROJET (10/09, ordre 2026-09-10-0045). Quatre
  // leviers, un par propriete, dont le comportement vit dans
  // src/lib/liens-projet.mjs et dont le miroir navigateur est src/lib/uiSabotage.ts.
  //
  // POURQUOI QUATRE ET NON UN. Un levier unique aurait rendu les quatre vecteurs
  // indistinguables : sous un « liens-casses » global, on ne saurait pas lequel
  // des quatre a rougi parce que sa propriete est mesuree, et lequel a rougi par
  // ricochet. Un levier par propriete est ce qui rend la falsification lisible.
  //
  // `liens-depot-toujours-derive` ne FABRIQUE pas un defaut, il REMET celui qu'on
  // vient de corriger : la derivation seule, telle qu'elle etait jusqu'au 10/09,
  // avec sa consequence mesurable - un projet sans remote git (memoire-m1) n'a
  // aucun lien de depot et personne ne peut lui en donner un.
  "liens-url-brute":
    "une adresse saisie sans schema n'en recoit plus : « les-100.fr » reste un chemin RELATIF, et la webview navigue dans l'application au lieu du site.",
  "liens-schema-non-filtre":
    "tout schema d'URL est accepte, `javascript:` compris : un lien tire d'un dossier tiers par l'intendant devient une ancre cliquable dans la webview.",
  "liens-depot-toujours-derive":
    "le depot redevient DERIVE seulement, comportement d'avant le 10/09 : un lien de depot stocke est ignore, et un projet sans remote git n'a plus aucun lien de depot.",
  "liens-icone-toujours-neutre":
    "tous les hotes rendent le glyphe neutre : le bloc des liens perd ses logos sans qu'aucun typecheck ne voie qu'une icone a disparu.",

  // --- consigne posee par le moteur (C6, 10/09) ---
  //
  // Les deux visages du meme defaut, et il faut les DEUX : une bulle qui
  // manque et une bulle qui double sont symetriques, et un seul levier
  // laisserait la moitie de la propriete sans temoin.
  //
  // Le premier remet l'etat d'avant le 10/09 : le moteur envoie la consigne a
  // l'enfant sans rien emettre, la fenetre de l'intendant s'ouvre sur un fil
  // vide, et on ne sait ni ce qui a ete demande ni que quelque chose se passe.
  "consigne-sans-bulle":
    "chatSend cesse d'emettre chat.consigne : un tour parti du moteur (import, creation) n'apparait NULLE PART dans le fil - l'etat d'avant le 10/09, ou la fenetre de l'intendant s'ouvrait vide.",
  // Le second est le risque que la correction elle-meme introduit, et c'est
  // pour ca qu'il ne peut pas etre laisse sans temoin : si le moteur posait la
  // bulle AUSSI sur la saisie locale, chaque message tape apparaitrait deux
  // fois - une fois par l'ecran (bulle optimiste), une fois par le moteur.
  "consigne-aussi-sur-saisie":
    "chatSend emet chat.consigne meme pour la saisie locale : l'ecran a deja pose sa bulle optimiste, donc chaque message tape apparait DEUX fois dans le fil.",
  // Les trois leviers d'INTERFACE de la meme bulle, declares ici comme
  // `assets-*` et `liens-*` : le comportement vit dans un module PUR
  // (src/lib/chat-consigne.mjs) que node exerce, et `validateSabotageNames`
  // interromprait tout run ROSTER_SABOTAGE portant un nom absent de ce
  // catalogue. Ils sont INJECTES par l'appelant (le reducer lit uiSabotaged,
  // le vecteur lit ROSTER_SABOTAGE), jamais lus par le module.
  "consigne-sans-provenance":
    "la bulle du moteur perd sa provenance : un prompt compose par la machine se lit comme une phrase tapee par Matteo.",
  "consigne-pave-verbatim":
    "la bulle ignore le resume court et rend la consigne verbatim : le pave de vingt lignes revient en tete de fil (option A, ecartee le 10/09).",
  "consigne-repli-absent":
    "la consigne integrale n'est plus portee : le fil montre un resume sans aucun moyen de verifier ce qui a ete dit a l'agent.",

  // --- nombre de commits d'un projet (retouches R2 du lot 4, 15/09) ---
  //
  // Deux visages du meme mensonge, un levier chacun. Le premier compte la liste
  // tronquee a 10 (`git log -10`) comme si c'etait l'histoire. Le second rend la
  // somme des seuls depots mesures comme le total d'un projet dont un depot
  // n'est pas lisible ou superficiel.
  "commits-total-extrapole":
    "gitActivity rend la longueur de la liste de commits (tronquee a 10) comme nombre total : un depot de 12 commits en affiche 10.",
  "commits-total-somme-partielle":
    "le total d'un projet ignore ses depots non mesures et rend la somme des autres comme un total : un depot superficiel disparait du compte sans que rien ne le dise.",

  // --- node du moteur (ordre 2026-09-15-1243) ---
  "node-moteur-sans-verification":
    "la resolution du node du moteur prend le premier candidat nvm sans lire sa version : un node < 22 ou muet lance le superviseur comme s'il etait >= 22.",
  // --- journal du moteur (ordre 2026-09-16-1350, PR 1) ---
  "journal-moteur-sans-filet":
    "le moniteur uncaughtExceptionMonitor n'est pas pose (pont ni superviseur) : une exception ou un rejet non gere tue le processus sans ecrire sa pile datee dans le journal disque.",
  "journal-moteur-sans-tee":
    "le pont n'ecrit plus dans le journal ce que le superviseur sort sur stderr et stdout : la pile imprimee par Node a la mort du superviseur ne part que vers la console de l'app.",
  // --- echec de lancement d'un agent (ordre 2026-09-16-1350, PR 2) ---
  "lancement-agent-sans-ecouteur-error":
    "startAgent ne pose pas d'ecouteur 'error' sur l'enfant : un fork qui echoue (EAGAIN, ENOENT) leve une exception non rattrapee et tue le superviseur, donc le pont (l'etat du 16/09).",
  // --- garde memoire (ordre 2026-09-16-1350, PR 3) ---
  "garde-memoire-refus-muet":
    "un demarrage refuse faute de memoire n'emet pas agent.start-refuse : seule l'exception part, et l'ecran reste « en pause » (l'etat mesure le 16/09).",
  "garde-memoire-lance-sans-attendre":
    "apres avoir endormi des agents pour faire de la place, la garde laisse lancer dans la foulee au lieu de mettre en file : le nouvel agent est forke avant que la memoire soit rendue.",
};

/**
 * VALIDATION AU CHARGEMENT - et non a l'usage.
 *
 * Incident du 20/07 (Jarvis) : une faute de frappe (`projet-guess` au lieu
 * de `project-guess`) laissait le run entierement VERT, car aucun appel
 * n'interrogeait ce nom-la. Le levier ne s'activait pas, le run passait
 * pour normal, et la conclusion aurait ete "garantie non falsifiable".
 * Une faute de frappe fabriquait donc un faux verdict, en silence.
 *
 * Un nom inconnu fait desormais ECHOUER le processus immediatement, avec la
 * liste des sabotages valides. Regle generale : un levier de test qui ne
 * s'active pas doit crier, jamais se taire - sinon il transforme une erreur
 * d'operateur en resultat de mesure.
 */
function validateSabotageNames() {
  const unknown = [...active].filter((n) => !SABOTAGES[n]);
  if (unknown.length) {
    const known = Object.keys(SABOTAGES).sort().join("\n  - ");
    throw new Error(
      `ROSTER_SABOTAGE : levier(s) inconnu(s) : ${unknown.join(", ")}\n` +
        `Le run est interrompu : un levier qui ne s'active pas produirait un ` +
        `faux verdict "non falsifiable".\nSabotages valides :\n  - ${known}`
    );
  }
}
validateSabotageNames();

export function sabotaged(name) {
  if (!SABOTAGES[name]) {
    // un nom code en dur et absent du catalogue est une faute de frappe
    // cote source : elle doit se voir tout de suite.
    throw new Error(`sabotage inconnu appele dans le code: ${name}`);
  }
  return active.has(name);
}

export function activeSabotages() {
  return [...active];
}

/** Trace visible : un run sabote ne doit jamais passer pour un run normal. */
export function announceSabotage(write) {
  if (active.size) {
    write({
      event: "sabotage.active",
      params: {
        sabotages: [...active],
        warning: "MODE FALSIFICATION : ce run est volontairement casse.",
      },
    });
  }
}
