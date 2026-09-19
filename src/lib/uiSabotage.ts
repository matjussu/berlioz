// LEVIER DE SABOTAGE UI - reserve aux vecteurs verify (miroir cote navigateur de
// sidecar/src/sabotage.mjs).
//
// Principe (incident du 2026-07-20, generalise a l'UI) : une garantie doit
// prouver qu'elle sait ECHOUER. Exemple encore vivant, `barre-modele-echo` : la
// barre d'etat garantit qu'elle montre le modele REELLEMENT monte et non l'echo
// de la requete. Cette garantie de RENDU doit pouvoir etre CASSEE a la demande :
// sous le levier, l'ecran retombe sur l'echo, et le vecteur qui exige "la barre
// montre le modele reel" DOIT alors ROUGIR. S'il restait vert avec le levier
// actif, il ne mesurerait pas le RENDU, seulement le moteur.
//
// C'est "prove the proof" applique a la couche UI : sans levier, l'ecran est
// honnete ; avec levier, il ment, et le test le voit.
//
// ACTIF UNIQUEMENT si la cle localStorage `roster:ui-sabotage` est posee (le
// harnais verify la pose via initStorage avant chargement de la page). Inerte
// partout ailleurs : aucun effet en production, ou la cle n'existe pas.

const SABOTAGES_UI = {
  // Le levier `pont-ui-tout-vert` (fidelite du rendu des verdicts) a ete retire
  // le 2026-09-10 avec la surface Conformite : plus d'ecran a falsifier.
  // L'horloge epinglable (lib/horloge.ts) est INERTE hors harnais par
  // construction : sans la cle, elle rend Date.now(). C'est une garantie
  // STRUCTURELLE, donc non falsifiable telle quelle - et une garantie qu'on ne
  // sait pas casser est une garantie qu'on ne sait pas mesurer. Ce levier lui
  // retire son caractere structurel : sous ce reglage, une epoque fixe est
  // servie MEME sans cle, comme le ferait un epinglage qui aurait fuit en
  // production. Le vecteur doit alors rougir.
  "horloge-epinglee-en-production":
    "l'horloge de test cesse d'exiger la cle du harnais : un ecran qui doit afficher l'heure reelle sert l'heure du test",
  // --- commandes CC built-in dans le chat (Lot B, 2026-09-19) ---
  "assistant-complet-ignore":
    "le rendu du fil (useRoster) ignore le texte des messages assistant COMPLETS : la sortie des built-in synthetiques (/context, /model), qui arrive SANS text_delta (mesure Phase 0 sonde 2), n'affiche AUCUNE bulle -> la garantie 'la sortie s'affiche dans le chat' rougit.",
  // --- validation MCP (31/07) ---
  //
  // Le premier est le levier ordinaire de la porte : sans lui, "l'ecran appelle
  // le verbe" ne serait prouve par rien.
  "mcp-geste-debranche":
    "le bouton de validation MCP n'appelle plus agent.mcp.valider : la porte est peinte, elle ne s'ouvre pas",
  // Le deuxieme porte le FINDING du 31/07. `valider()` accepte
  // `empreinte_vue: null` et tamponne alors ce qui est AU DISQUE : sa garantie
  // est portee par son appelant, et l'unique appelant est cet ecran. Sous ce
  // levier, l'ecran cesse de citer ce qu'il a montre - et un serveur ajoute
  // derriere son dos se retrouve valide.
  "mcp-valide-sans-empreinte":
    "l'ecran valide sans citer l'empreinte qu'il a affichee : le moteur tamponne le disque au lieu de ce qu'un humain a vu",
  // Le troisieme protege une garantie faite de TEXTE, donc la plus fragile :
  // une peremption n'ETEINT PAS une session vivante, et sans cette phrase un
  // rouge "validation perimee" se lit "c'est coupe" alors que les commandes
  // tournent encore.
  "mcp-session-vivante-muette":
    "l'ecran cesse de dire qu'une peremption n'eteint pas les serveurs deja demarres",
  // Le quatrieme est ne d'une relecture a froid : les deux assertions de
  // VOCABULAIRE de ce lot n'avaient rien pour rougir. Elles gardent la
  // difference entre "je les ai vus" et "ils sont surs", et entre "plus rien
  // ne demarrera" et "c'est coupe" - la garantie de cet ecran EST son
  // vocabulaire, donc c'est lui qu'il faut savoir casser.
  "mcp-vocabulaire-affirmatif":
    "l'ecran affirme que les serveurs valides sont surs, et annonce un arret au lieu d'un non-demarrage",
  // --- acces distant / tailnet (31/07) ---
  "tailnet-sonde-debranchee":
    "l'ecran n'appelle plus mobile.joignable : il affiche l'adresse sans jamais l'avoir composee",
  // La portee est une garantie faite de TEXTE, et c'est la plus facile a perdre
  // en passant : sans elle, "a repondu depuis ce poste" se lit "le telephone y
  // accede", ce qui n'a jamais ete mesure.
  "tailnet-portee-muette":
    "l'ecran cesse de dire que sa verification part de ce poste et n'atteste pas l'acces du telephone",
  // --- les arbitrages (02/08, chantier 4.0 lot 2) ---
  //
  // LE TEMOIN OBLIGATOIRE DU LOT. La promesse est « l'accueil n'a pas de
  // trous » ; sans levier, un vert dirait « rien ne se perd » aussi bien que
  // « je ne compte rien ». Celui-ci laisse tomber a l'AFFICHAGE les arbitrages
  // qui n'ont pas de projet - donc exactement ceux que le chantier existe pour
  // ne pas perdre : ils restent enregistres, le magasin les compte, et l'ecran
  // ne les montre pas. Le compte affiche doit alors DIVERGER du compte
  // enregistre.
  //
  // Le meme nom est lu par la coquille du telephone (index.html), sur la meme
  // cle : un seul levier casse les deux surfaces, parce que c'est un seul
  // defaut a deux visages.
  // Le badge de version vit dans la coquille du telephone, qui lit la MEME
  // cle. Declare ici parce que cette liste est l'inventaire des leviers d'UI,
  // et qu'un levier absent de l'inventaire est un levier que personne ne
  // retrouve - meme s'il n'a pas de consommateur cote bureau aujourd'hui.
  "version-badge-ment":
    "le badge de version annonce `main` quelle que soit la branche servie : un temoin incapable de rougir",
  // Lu par la coquille du telephone comme par le bureau : le planning des deux
  // surfaces doit pouvoir perdre un agent sans ordre, sinon « il est visible »
  // n'est garde par rien.
  "planning-agent-sans-ordre-muet":
    "le planning ne groupe plus que par les ordres : un agent qui travaille sans ordre disparait de l'ecran fait pour voir qui travaille",
  "arbitrage-accueil-muet":
    "l'accueil laisse tomber les arbitrages sans projet a l'affichage : enregistres, comptes, et invisibles la ou Matteo regarde",
  // TRAFIC AGENT->AGENT DANS LE FIL (C6, deplace en bulles au Lot 7) : le reducer
  // cesse de capter les evenements bus.message. Aucune bulle agent->agent
  // n'apparait alors dans le fil alors qu'un echange a eu lieu - le vecteur qui
  // exige "l'echange apparait dans le fil" doit rougir. Sans ce levier, "le fil
  // montre le trafic agent->agent" ne serait garde par rien. La logique et sa
  // falsification node-testable vivent dans trafic-fil.mjs (capterTrafic).
  "trafic-non-capte":
    "le reducer ignore les evenements bus.message : aucune bulle agent->agent n'apparait dans le fil meme quand des agents s'ecrivent",
  // TRAFIC AGENT->AGENT, LE CORPS (refonte chat, lot A, 2026-09-17). La bulle
  // "peer" porte desormais le corps du payload (texte + indicateur image ; le
  // payload transite verbatim, mesure au gate du 17/09). Sans levier, le fil
  // MONTRE ce corps ; sous levier, la bulle est projetee SANS corps malgre un
  // payload reel -> le vecteur "l'inter-agent affiche son contenu" doit ROUGIR.
  // Logique + falsification node-testable dans trafic-fil.mjs (opt saboteCorps) ;
  // ici injecte par le reducer useRoster, et vu au rendu par le vecteur navigateur.
  "trafic-corps-vide":
    "la bulle d'echange agent->agent est projetee sans corps malgre un payload reel : le texte et l'indicateur d'image du message inter-agent disparaissent du fil",
  // MORT DU MOTEUR EN COURS DE SESSION (C6, 22/08). La garde d'affichage de
  // l'ecran de secours (RosterWindow) est elargie a `hostDown` pour rattraper
  // le cas ou le moteur tombe APRES que la fenetre a atteint "ready" : sans ca,
  // `phase` reste "ready", l'ecran de secours ne s'affiche pas, et le fil reste
  // affiche avec tous les agents faussement "arretes", le bouton Redemarrer
  // inatteignable. Ce levier retire la branche `hostDown` de la garde (elle
  // retombe a `phase !== "ready"` seule, l'etat fautif du 22/08) : le vecteur
  // qui exige "mort mid-session -> ecran de secours + bouton" doit alors
  // ROUGIR. Sans levier, aucun effet (prod). N'affecte QUE le cas mid-session :
  // le boot (phase "connecting") est deja pris par `phase !== "ready"`.
  "moteur-mort-session-muet":
    "la garde d'affichage retombe a `phase !== ready` seule : un moteur qui meurt en cours de session n'est plus surface, le fil reste affiche avec des agents faussement arretes et le bouton Redemarrer inatteignable",
  // MODELE : ECHO AFFICHE COMME REEL (D5, Lot 2 22/08). La barre d'etat et le
  // rappel de session des reglages doivent montrer le modele REELLEMENT monte
  // (model_usage.primary = cle primaire de result.modelUsage), pas l'ECHO de la
  // requete (st.model = system/init.model). Ce levier fait retomber les deux
  // surfaces sur l'echo : quand echo != reel, le vecteur qui exige "la barre
  // montre le modele reel" doit alors ROUGIR. Sans levier, aucun effet (prod).
  "barre-modele-echo":
    "la barre d'etat et le rappel de session des reglages affichent l'echo system/init au lieu du modele reellement monte (model_usage.primary)",
  // CONTEXTE : REPARTITION FABRIQUEE SANS MESURE (Lot 4, 25/08). Le panneau
  // detail-au-clic n'affiche une repartition /context que si getContextUsage l'a
  // mesuree (usage_detail present) ; sinon NonMesure. Ce levier fait fabriquer une
  // repartition alors qu'aucune mesure n'existe. La garantie est portee par le
  // selecteur pur repartitionContexte (contexte-detail.mjs), verifiee par le
  // vecteur unitaire contexte-detail.test.mjs (le levier y est injecte, car ce
  // module de sabotage est localStorage-only donc inerte en node).
  "contexte-detail-invente":
    "le panneau de detail du contexte fabrique une repartition alors que getContextUsage n'a rien mesure (usage_detail null), au lieu de rendre NonMesure",
  // LA PAUSE ENDORT, ELLE NE COUPE PAS (Lot 5 le 25/08, REDEFINI le 15/09, ordre
  // 2026-09-15-2053). Sens d'origine : un endormi s'affichait "Arrete", et la
  // distinction endormi / arrete disparaissait a l'ecran. Cette distinction a ete
  // RETIREE par decision de Matteo : endormi et arrete se lisent "En pause". Le
  // levier n'est pas laisse orphelin, il porte ce qui reste vrai et que la fusion
  // rend invisible : "Mettre en pause" doit ENDORMIR (agent.suspend, sommeil
  // persiste dans services/sommeil.json, reveil sur tout message), jamais COUPER
  // (agent.stop). Sous ce levier, le bouton de l'en-tete appelle l'arret : l'ecran
  // dit "En pause" dans les deux cas, seul le disque dit la difference.
  // Vecteur : verify/endormir-ui.verif.mjs, page temoin. SOMMEIL y rougit ; REVEIL
  // reste vert et ne discrimine pas (un pair redemarre aussi un arrete, 22/08).
  "endormi-comme-arrete":
    "le bouton Mettre en pause appelle agent.stop au lieu d'agent.suspend : l'agent s'affiche en pause mais son sommeil n'est pas persiste",
  // LA LIGNE D'HEURE DE L'ECRAN D'ETAT (15/09, ordre 2053). "En pause a HH:MM" et
  // "Erreur a HH:MM" ne lisent que stopped_at, stampe a la sortie reelle du
  // process ; sans lui, le creux NonMesure. Sous ce levier, l'heure manquante
  // devient celle du rendu, ce que stopped_at a ete cree pour eviter (elle
  // mentirait apres un rechargement). Vecteurs : etat-agent.test.mjs (heureEtat)
  // et verify/panneau-dock.verif.mjs (agent jamais demarre).
  "pause-heure-de-rendu":
    "sans instant d'arret mesure, l'ecran d'etat affiche l'heure du rendu au lieu du creux non mesure",
  // DOCK DES FICHES D'AGENT (refonte V7, lot 2a, 11/09). Une fiche repliee en
  // bande reste MONTEE sous sa bande : c'est ce qui garde son fil (meme noeud,
  // meme brouillon dans la saisie, meme position de lecture). Ce levier remet le
  // demontage : au depli, le fil est un noeud neuf et le brouillon est perdu.
  // Vecteur navigateur : verify/panneau-dock.verif.mjs (page temoin).
  "repli-demonte-la-fiche":
    "une fiche repliee en bande est demontee : a son depli, le fil est un noeud neuf et le brouillon de la saisie est perdu",
  // FIL : L'ACTIVITE EST HORS DU FIL (refonte chat, lot C, 17/09). Le levier
  // `ancrage-ignore-activite` (lot 2b) est RETIRE, pas laisse orphelin : il gardait
  // "le fil suit la trace d'outils qui grandit en plein tour", mais la trace
  // d'outils a QUITTE le fil pour la zone d'activite dockee - sa premisse ne peut
  // plus se produire, et un temoin dont le decor n'existe plus est un temoin qui ne
  // sait plus rougir. Ce qui reste vrai, et que CE levier garde : le fil ne porte
  // QUE des messages. Sous le levier, AgentPane injecte la zone d'activite DANS le
  // fil (Conversation.zoneEnFil) au lieu de la docker : le vecteur qui exige
  // [data-fil] SANS surface d'activite, et la zone dockee AVEC, doit alors ROUGIR.
  // L'observation de la hauteur du fil reste (media qui charge, fenetre qui
  // retrecit) mais devient un garde structurel : l'ancrage sur `messages` couvre le
  // flux du texte. Vecteur : verify/defilement-conversation.verif.mjs (page temoin).
  "activite-dans-le-fil":
    "l'activite (trace d'outils, etat courant, attente d'accord) est rendue DANS le fil defilant au lieu de la zone dockee : le fil ne porte plus seulement des messages, et sa croissance en plein tour rejoue le defaut du 26/07",
  // FIL ENRICHI : "ECRIT" LU COMME "REFLECHIT" (refonte chat, lot C, 17/09). La zone
  // d'activite distingue un agent qui REDIGE (dernier message en flux, !done) d'un
  // agent qui REFLECHIT (busy sans outil, sans flux) : la maquette leur donne deux
  // icones. Sous ce levier, l'ecriture retombe dans "reflechit", la distinction
  // s'efface. Logique dans le selecteur pur etatActivite (fil-enrichi.mjs), verifiee
  // par fil-enrichi.test.mjs (levier injecte via saboteEcrit / ROSTER_SABOTAGE).
  "ecrit-lu-comme-reflechit":
    "un agent qui redige (dernier message de l'agent en flux) se lit 'reflechit' au lieu de 'ecrit' : la distinction que la zone d'activite porte s'efface",
  // REPONSE D'AGENT EN MARKDOWN (refonte chat, lot B, 17/09). La bulle agent rend
  // desormais le Markdown (titres, listes, gras, code, liens) au lieu du texte
  // brut. Trois garanties, trois leviers, cables dans MessageMarkdown.tsx ; le
  // vecteur verify/messages-markdown.verif.mjs doit rougir sous chacun.
  //
  // (1) LE MARKDOWN EST RENDU. Sous ce levier on retombe sur le texte BRUT
  // (whitespace-pre-wrap, l'etat d'avant le lot B) : les titres et les listes ne
  // sont plus des elements structures, et le vecteur qui les exige rougit. Sans
  // lui, "le Markdown est rendu" ne serait garde par rien.
  "markdown-non-rendu":
    "la bulle agent retombe sur le texte brut (whitespace-pre-wrap) au lieu du Markdown rendu : titres et listes redeviennent des dieses et des tirets crus a l'ecran",
  // (2) AUCUNE INJECTION HTML. Le rendu passe par des enfants JSX, donc React
  // echappe le texte : un `<script>` / `<img onerror>` de la reponse d'agent reste
  // du texte. Garantie STRUCTURELLE ; ce levier lui retire son caractere structurel
  // en rendant le texte via dangerouslySetInnerHTML (le mode de regression le plus
  // probable : adopter un rendu HTML sans nettoyage). Sous lui, l'injection devient
  // un vrai element executable et le vecteur d'injection rougit.
  "markdown-echappement-desarme":
    "la bulle agent rend le texte via dangerouslySetInnerHTML au lieu des enfants JSX : une injection HTML de la reponse d'agent (script, img onerror, onclick) devient un vrai element au lieu d'etre echappee",
  // (3) LE SCHEMA D'UN LIEN EST FILTRE. Passe au parseur (markdown-agent.mjs) :
  // sous ce levier `[x](javascript:...)` redevient une ancre cliquable au lieu de
  // degrader en texte. Meme lecon que `liens-schema-non-filtre`, autre surface.
  // La falsification node-testable vit dans markdown-agent.test.mjs (C9).
  "markdown-lien-schema-non-filtre":
    "le schema d'un lien de la reponse d'agent n'est plus filtre : un `[clic](javascript:alert(1))` redevient une ancre executable dans le fil",
  // Le second mecanisme de l'ancrage, et la vraie cause du rouge de main (sonde
  // du 11/09) : l'evenement de defilement arrive une image apres le defilement,
  // quand le fil a deja grandi. Lu a la DISTANCE, notre propre descente se lit
  // "il est remonte" et l'ancrage se coupe. Le correctif lit l'intention au
  // MOUVEMENT (la vue a-t-elle monte ?) ; ce levier remet la lecture a la distance.
  "ancrage-intention-par-distance":
    "l'intention de rester en bas se relit a la distance au bord : un defilement rapporte en retard, apres que le fil a grandi, coupe l'ancrage sans que personne n'ait remonte",
  // BARRE D'ETAT 1n ET DETAIL 1r (refonte V7, lot 2c, 11/09). Les deux garanties
  // nouvelles du lot, un levier chacune, injectes dans le selecteur pur
  // barre-etat.mjs. Vecteurs : barre-etat.test.mjs, verify/barre-etat.verif.mjs.
  "barre-non-mesure-comme-zero":
    "une cellule non mesuree de la barre d'etat se rend 0, comme une mesure : l'invariant 'null n'est pas 0' est perdu",
  "cache-lu-cree-confondus":
    "le cache lu et le cache cree se rendent comme une seule somme dans les deux compteurs du detail : 1r ne les distingue plus",
  // VUE FACON /context (ordre 2026-09-15-2053, sous-lot C, 16/09). Le SDK exclut les
  // categories differees (isDeferred) du total et de la grille, et une categorie qu'on
  // ne connait pas doit s'ecrire sous son nom brut. Deux leviers, injectes dans le
  // selecteur pur vueContexte (contexte-detail.mjs) par ContexteDetail.tsx. Vecteurs :
  // contexte-detail.test.mjs et verify/barre-etat.verif.mjs (pages temoins).
  "contexte-differes-comptes":
    "la vue du contexte compte les categories differees comme occupees : la barre deborde la fenetre, contrairement au SDK",
  "contexte-categorie-inconnue-avalee":
    "une categorie de contexte hors de la liste connue disparait de la vue au lieu de s'ecrire sous son nom brut",
  // BARRE D'ETAT : CE QUI SE TAIT (ordre 2026-09-15-2053, sous-lot B, 15/09). Plan,
  // sous-agents et canal ne s'affichent que s'ils ont quelque chose a dire. Le defaut
  // que ce masquage rend possible est de taire une donnee PRESENTE : sous ce levier,
  // les trois cellules disparaissent meme remplies. Vecteurs : barre-etat.test.mjs
  // (B5) et verify/barre-etat.verif.mjs (page temoin).
  "barre-masque-le-rempli":
    "la barre d'etat masque le plan, les sous-agents et le canal meme quand ils sont mesures : une donnee presente disparait de l'ecran",
  // FIL ENRICHI : "REFLECHIT" AFFICHE A TORT (Lot 6, 25/08). L'indicateur
  // "réfléchit" ne doit apparaitre QUE si l'agent travaille vraiment sans outil
  // en cours (busy && current_tool===null). Ce levier le montre a tort - meme au
  // repos ou pendant qu'un outil tourne. La garantie vit dans le selecteur pur
  // activiteEnCours (fil-enrichi.mjs), verifiee par fil-enrichi.test.mjs (levier
  // injecte, uiSabotage etant localStorage-only donc inerte en node).
  "reflechit-ment":
    "l'indicateur 'réfléchit' est affiche alors que l'agent ne travaille pas (ou pendant qu'un outil tourne) : un temoin de reflexion qui ne s'eteint jamais",
  // PLANNING 4 COLONNES (Lot D, 26/08). La derivation des colonnes vit dans le
  // selecteur pur deriverColonnes (colonnes-planning.mjs), verifiee par
  // colonnes-planning.test.mjs (leviers injectes, uiSabotage etant
  // localStorage-only donc inerte en node). Trois proprietes, un levier chacune.
  "livree-ignore-done":
    "la colonne Livree ignore le filtre 'done ET !clos' : une carte non-livree (ou close/archivee) apparait en Livree a tort",
  "badge-sur-main-toujours":
    "le badge 'sur main' d'une carte Livree s'affiche quel que soit sur_main (y compris un projet NON-DEV sans depot, qui ne devrait porter AUCUN badge) : une carte pas encore sur main, ou non-dev, est badgee sur main",
  "carte-sans-agent-passe":
    "une carte ou une ligne sans agent cesse d'etre ecartee : une carte orpheline reapparait dans le planning (la couche non-attribuee que le Lot D retire)",
  // EN COURS / BLOQUEE HONORENT CLOS (04/09, chantier en-cours-orphelins). Clore
  // une carte En cours (un orphelin : order-ack sans order-done jamais) ou Bloquee
  // doit la RETIRER de sa colonne live, comme une Livree close. Ce levier fait
  // ignorer clos aux deux colonnes (l'ancien comportement) : une carte close y
  // resterait coincee. Le vecteur qui exige "close -> quitte la colonne" rougit.
  // Meme selecteur pur deriverColonnes, meme injection node que les trois ci-dessus.
  "en-cours-ignore-clos":
    "les colonnes En cours et Bloquee ignorent clos : une carte close (orpheline archivee) reste coincee dans sa colonne live au lieu d'en sortir",

  // --- ecran Reglages : groupement par provider (lot 2, 09/09) ---
  //
  // Les deux proprietes du groupement, et aucune n'est visible sur une capture :
  // elles se voient sur le GESTE. La premiere surtout - un tri qui suit les
  // cases fait sauter la carte sous le curseur au moment ou on decoche.
  "groupes-tri-suit-actifs":
    "l'ordre des cartes provider se met a dependre des cases cochees : la carte saute sous le curseur au clic, et le clic suivant tombe sur une autre carte",
  "groupes-tout-replie":
    "aucun groupe ne s'ouvre a l'arrivee, meme celui qui porte les items attribues a l'agent : ce que l'agent voit reellement est cache derriere un depli",
  // --- assets du tableau de bord projet (10/09, ordre 2026-09-10-0025) ---
  //
  // Deux proprietes, deux leviers, et aucune des deux ne se voit sur une
  // capture figee : elles se voient sur l'ORDRE des vignettes et sur ce qu'une
  // frappe laisse a l'ecran. Les deux sont INJECTES dans lib/assets-vue.mjs par
  // ProjectDashboard (uiSabotage est localStorage-only, donc inerte sous node) :
  // le selecteur reste mesurable par node --test.
  //
  // Le premier ne fabrique pas un defaut : il REMET celui qu'on vient de
  // corriger, l'ordre par chemin du moteur.
  "assets-tri-par-chemin":
    "les assets reprennent l'ordre par chemin du scan et les familles leur ordre fixe : le document modifie il y a deux minutes se retrouve en bas de page, exactement le defaut corrige le 10/09",
  "assets-recherche-inerte":
    "le filtre de la barre de recherche rend TOUT quoi qu'on tape : le champ est peint, il ne cherche pas - le defaut le plus probable d'un champ cable a la va-vite, et celui qu'aucun typecheck ne voit",
  // --- tiroir fichiers (refonte V7, lot 4c, 13/09) ---
  //
  // L'ARBITRAGE DE MATTEO EST « RECHERCHE UNIQUE DANS LE TIROIR » : la fiche
  // garde un apercu NON filtrable, la frappe ne vit que dans le tiroir. C'est
  // une garantie de NON-COEXISTENCE, et elle se perd par AJOUT - le geste le
  // plus naturel du monde etant de remettre un champ dans la fiche « puisqu'il
  // y en avait un avant ». Ce levier remet exactement ce second etat de requete
  // : le vecteur qui exige un seul champ de recherche sur toute la surface
  // projet, et un apercu insensible a la frappe, doit alors ROUGIR.
  "assets-recherche-double":
    "un second etat de requete reapparait dans la fiche : deux champs de recherche coexistent sur la surface projet et l'apercu se remet a filtrer sous la frappe, l'etat exact que l'arbitrage du 13/09 a ecarte",
  // LE COMPTE PAR FAMILLE DU PIED DU TIROIR. Ce levier ne fabrique pas un
  // defaut : il remet CELUI DE LA MAQUETTE (berlioz-projets.html l.905-906),
  // qui compte sur un echantillon et l'extrapole par k = total / echantillon,
  // puis donne la troisieme famille par soustraction - de sorte que toute
  // nature inconnue y devient du « code » sans que rien ne le dise.
  //
  // ATTENTION AU VECTEUR QUI LE SURVEILLE : sous ce levier la SOMME des
  // familles vaut toujours le total, parce que la soustraction la force. Un
  // controle qui ne verifierait que la somme resterait donc VERT. C'est la
  // comparaison famille par famille contre le tally reel qui mord.
  //
  // Injecte dans le module pur assets-vue.mjs par ProjectDashboard ;
  // assets-vue.test.mjs injecte le meme depuis ROSTER_SABOTAGE.
  "assets-compte-extrapole":
    "le compte par famille du pied du tiroir est extrapole depuis un echantillon au lieu d'etre compte document par document : les effectifs affiches ne sont plus ceux du dossier, et une nature inconnue disparait dans « code » par soustraction",
  // --- surface projets, retrait de la colonne laterale (lot 4, 15/09) ---
  //
  // La fiche porte LA porte de retour (sa plaque, `fiche-retour`) et la vitrine
  // n'en porte aucune. C'est une garantie d'UNICITE, et elle se perd par AJOUT :
  // un retour « en plus », hors de la fiche. Ce levier remet exactement la forme
  // retiree le 15/09, sans la colonne qui la portait : un bouton au libelle
  // canonique au-dessus du ternaire de Projets.tsx, donc sur les deux surfaces.
  // accueil-projets.verif.mjs doit alors rougir sur ses deux comptes (R1, R2).
  "projets-retour-double":
    "un second bouton « Revenir à tous les projets » vit hors de la fiche : sur la vitrine il ramene la ou l'on est deja, sur la fiche il double la plaque, et un selecteur par libelle se departage en silence par l'ordre du DOM",
  // LA VEILLE DE LA SURFACE PROJETS (lot 4e, 15/09). La pause des pulsations de
  // chargement depend d'UN attribut pose par UNE racine : c'est une garantie qui
  // se perd par OUBLI, pas par ajout. Le levier rejoue cet oubli, et
  // verify/animations-projets.verif.mjs doit rougir sur ses controles (b).
  "projets-animations-sans-veille":
    "la surface projets ne pose plus data-cache quand la fenetre est cachee : les pulsations de chargement tournent pour personne",
  // --- ouverture d'un asset dans l'application du systeme (ordre 2026-09-10-1435) ---
  //
  // Le defaut MESURE le 10/09 : le clic d'ouverture etait enveloppe dans un
  // `catch {}` vide et echouait de DEUX facons a la fois (commande open_path non
  // accordee par opener:default, et chemin POSIX de WSL non traduit, dont le
  // metadata() echoue cote Windows). Deux pannes, aucun message. Un echec muet
  // ressemble trait pour trait a un succes : c'est ce qui lui a permis de vivre.
  "open-echec-silencieux":
    "l'echec d'ouverture d'un asset redevient muet : le bouton est peint, il n'ouvre rien et ne le dit pas - le defaut exact d'avant le 10/09/2026",

  // --- liens utiles du projet (10/09) ---
  //
  // Miroir navigateur des quatre leviers de sidecar/src/sabotage.mjs. Le
  // comportement vit dans src/lib/liens-projet.mjs, module PUR qui ne lit aucun
  // des deux catalogues : l'appelant lit son levier et l'INJECTE. Sous node, le
  // vecteur (src/lib/liens-projet.test.mjs) lit ROSTER_SABOTAGE et injecte au
  // meme endroit ; ici c'est ProjectDashboard qui lit localStorage et injecte.
  // Le levier vit donc la ou le code s'execute.
  //
  // Le troisieme ne fabrique pas un defaut : il REMET celui qu'on vient de
  // corriger, la derivation seule du depot.
  "liens-url-brute":
    "une adresse saisie sans schema n'en recoit plus : « les-100.fr » reste un chemin relatif et la webview navigue dans l'application au lieu du site",
  "liens-schema-non-filtre":
    "tout schema d'URL est accepte, `javascript:` compris : un lien tire d'un dossier tiers par l'intendant devient une ancre cliquable dans la webview",
  "liens-depot-toujours-derive":
    "le depot redevient derive seulement (avant le 10/09) : un lien de depot stocke est ignore, et un projet sans remote git n'a plus aucun lien de depot",
  "liens-icone-toujours-neutre":
    "tous les hotes rendent le glyphe neutre : le bloc des liens perd ses logos sans qu'aucun typecheck ne voie qu'une icone a disparu",

  // --- consigne posee par le moteur (C6, 10/09) ---
  //
  // La bulle d'import porte un prompt technique que Matteo n'a pas tape. La
  // provenance ("via l'intendance") est ce qui empeche de la lire comme une
  // phrase de sa main - une garantie faite de TEXTE, donc la plus facile a
  // perdre en passant, et invisible a tout typecheck. Sous ce levier la bulle
  // reste et la provenance disparait : le vecteur qui exige "le fil dit d'ou
  // vient la consigne" doit alors ROUGIR. Injecte dans le module pur
  // chat-consigne.mjs par le reducer (uiSabotage est localStorage-only, donc
  // inerte sous node : le vecteur unitaire injecte le meme levier).
  "consigne-sans-provenance":
    "la consigne posee par le moteur est rendue comme une bulle « Vous » nue : un prompt compose par la machine se lit comme une phrase tapee par Matteo",
  // Les deux moities de l'arbitrage du 10/09 (option B), et il faut les DEUX :
  // le resume sans l'integrale ment par omission, l'integrale sans le resume
  // est le pave qu'on vient de retirer.
  //
  // Le premier ne fabrique pas un defaut : il REMET l'option A, vingt lignes de
  // prompt technique en tete de fil, qui poussaient meme l'attribution de la
  // bulle hors du cadre.
  "consigne-pave-verbatim":
    "la bulle ignore le resume court et rend la consigne verbatim : le pave technique de vingt lignes revient en tete de fil (l'option A, ecartee par Matteo le 10/09)",
  // Le second porte ce que le resume coute : l'ecran ne dit plus que le resume,
  // et ce qui est REELLEMENT parti a l'agent n'est plus consultable depuis la
  // conversation - la seule chose qui distingue un resume honnete d'un ecran
  // qui parle a la place du moteur.
  "consigne-repli-absent":
    "la consigne integrale n'est plus portee par la bulle : le fil montre un resume compose ailleurs, sans aucun moyen de verifier ce qui a ete dit a l'agent",

  // --- theme clair / sombre (refonte V7, lot 0a, 10/09) ---
  //
  // L'interrupteur porte DEUX garanties, et une seule des deux se voit sur une
  // capture. Un vecteur qui se contenterait de "le clic change la couleur"
  // resterait vert sous les deux leviers : c'est precisement pour ca qu'ils
  // existent.
  //
  // Le premier retire la MEMOIRE : l'ecran bascule, le choix ne survit pas au
  // rechargement. C'est le defaut le plus probable d'un interrupteur cable a la
  // va-vite, et le seul temoin qui le voit est celui qui RECHARGE la page.
  "theme-sans-memoire":
    "le choix de theme n'est plus ecrit : l'interrupteur bascule bien, et le rechargement suivant revient au theme du systeme comme si personne n'avait rien choisi",
  // Le second REMET le defaut d'avant le 10/09 : la preference du systeme
  // ecrase le choix de l'utilisateur. Avant la refonte ce n'etait pas un
  // defaut - il n'y avait aucun choix a ecraser. Depuis qu'il y a une porte,
  // c'en est un, et il ne se declenche que si le poste change d'avis : jamais
  // pendant une capture, seulement chez Matteo a 19 h.
  "theme-systeme-prime":
    "la preference systeme reprend la main sur le choix memorise : passer son poste en sombre rebascule l'application alors que l'utilisateur avait choisi clair",

  // --- barre haute V7 (refonte V7, lot 0b, 11/09) ---
  //
  // LA GARANTIE DE CETTE BARRE EST NEGATIVE : elle ne deborde a AUCUNE des
  // trois largeurs de l'invariant de fenetre. Une garantie negative est celle
  // qui se verifie le plus mal - un vecteur qui mesure "debord <= 0" est vert
  // aussi bien quand la barre tient que quand il regarde le mauvais element,
  // que la page n'a pas fini de peindre, ou qu'aucune barre n'existe. Il lui
  // faut donc un TEMOIN POSITIF : un etat ou l'on SAIT que ca deborde, et ou le
  // vecteur doit rougir.
  //
  // CE LEVIER A ETE CHOISI SUR MESURE, ET LE PREMIER CANDIDAT A ETE JETE.
  // Le candidat evident etait de retirer `min-w-0` de la cellule du quota - le
  // defaut mesure sur main le 10/09 avant le lot 0a (la barre reclamait 1507 px
  // pour 1024, avalees en silence par `overflow-hidden`). Mesure du 2026-09-11 :
  // ce levier ne fait RIEN, 0 px de debord aux trois largeurs. La raison est
  // que la cellule porte desormais `container-type: inline-size` (la requete de
  // conteneur qui decide de la forme compacte), et qu'un conteneur de ce type
  // ne tire plus sa largeur de son contenu : `min-w-0` y est devenu une
  // ceinture qui ne retient plus rien. Un levier inerte aurait donne un vecteur
  // vert des deux cotes - il aurait mesure sa propre presence, pas la propriete.
  //
  // Ce qui PORTE reellement "la barre ne deborde pas a 1024" est la FORME
  // COMPACTE elle-meme : sous 400 px de cellule (380 jusqu'au 15/09, et ce
  // commentaire disait 300), les jauges perdent leur barre
  // et leur libelle long. Ce levier la desactive - les jauges gardent leur forme
  // pleine quelle que soit la place - et c'est alors le libelle "Quota semaine"
  // coupe du 10/09 qui revient, avec le debord derriere lui.
  "barre-jauges-jamais-compactes":
    "les jauges de quota gardent leur forme pleine (libelles longs, barres, heure de reinitialisation) quelle que soit la place : a 1024 la barre haute redemande plus de largeur qu'elle n'en a, et le libelle « Quota semaine » redevient coupe comme avant le lot 0b",

  // --- rideau de chargement (refonte V7, lot 0b-2, 11/09) ---
  //
  // LA GARANTIE DU RIDEAU : il ne dit jamais PRET sans le moteur (D6). Chaque
  // etape est franchie par un fait ; sans moteur, le rideau se leve sur l'ecran
  // "moteur injoignable" et PRET n'est jamais peint.
  //
  // Ce levier REMET le defaut exact de la maquette (berlioz-home.html l.1492) :
  // le rideau cesse d'ecouter le moteur et franchit ses quatre etapes sur une
  // minuterie de 4 x 750 ms. Il est "muet" au sens de `moteur-mort-session-muet`
  // : c'est l'ecran qui se tait sur le moteur, pas le moteur qu'on fait taire.
  // Le vecteur verify/rideau.verif.mjs doit alors ROUGIR - sans moteur, PRET
  // apparait. Injecte dans le module pur lib/rideau.mjs par le composant ; le
  // vecteur unitaire src/lib/rideau.test.mjs injecte le meme levier depuis
  // ROSTER_SABOTAGE.
  "rideau-moteur-muet":
    "le rideau de chargement cesse d'ecouter le moteur et franchit ses quatre etapes sur la minuterie de la maquette (4 x 750 ms) : il annonce PRET a trois secondes, moteur demarre ou non",

  // --- ciel de l'accueil (refonte V7, lot 1a, 11/09) ---
  //
  // LE DEFAUT LE PLUS PROBABLE D'UN CIEL EST DE NE PAS BOUGER : calcule une fois,
  // ou fige par erreur sur l'etat du jour ou l'on a code. Ce levier le remet - le
  // ciel reste de jour quelle que soit l'heure du poste. Injecte dans le module
  // pur lib/ciel.mjs par le composant ; src/lib/ciel.test.mjs injecte le meme
  // levier depuis ROSTER_SABOTAGE, et le vecteur de l'accueil doit rougir sur une
  // heure de nuit.
  "ciel-toujours-jour":
    "le ciel de l'accueil reste de jour quelle que soit l'heure du poste : a 22 h, la fenetre montre encore un ciel bleu",

  // --- bandeau d'accord de l'accueil (refonte V7, lot 1b, 11/09) ---
  //
  // Deux garanties, un levier chacune, toutes deux injectees dans le module pur
  // lib/accord.mjs par BandeauAccord.tsx ; src/lib/accord.test.mjs injecte les
  // memes depuis ROSTER_SABOTAGE.
  //
  // Le premier remet le defaut le plus probable du bloc "pourquoi maintenant" :
  // une ligne remplie quand sa source manque. C'est ce que la maquette faisait
  // avec "tests OK", une donnee que le moteur n'a jamais eue.
  "pourquoi-invente":
    "le bloc « pourquoi maintenant » ecrit une etape du plan quand l'agent n'a aucun plan mesure : « etape 0 sur 0 », une ligne sans source",
  // Le second porte la verite de l'effacement : un accord s'efface avec la
  // decision que le MOTEUR a enregistree, pas avec le bouton qu'on a cru voir.
  "accord-issue-toujours-autorise":
    "un accord qui s'efface dit toujours « Autorise » : un refus pris sur le telephone, ou une demande expiree, s'efface comme un accord",
  // --- accueil au repos : LEVIER RETIRE LE 12/09/2026 ---
  //
  // Il portait `repos-non-mesure-silencieux` : la bande au repos rangeait parmi
  // les silencieux un agent sans journal d'activite. Le levier part avec la
  // surface qu'il sabotait - Matteo a retire la bande "au repos" le 12/09
  // (ordre "retouches accueil", point 1, decision D7), avec son composant, son
  // module pur lib/repos.mjs, son test et son vecteur verify:repos.
  //
  // C'est une garantie ENTIERE qui disparait, avec son temoin, et elle ne
  // disparait pas en silence : elle disparait parce que plus rien a l'ecran ne
  // peut commettre le defaut qu'elle surveillait. La regle qu'elle portait - un
  // agent dont l'activite n'est pas mesuree n'est pas un agent silencieux -
  // reste vraie ailleurs : la flotte la tient avec `.rk-sismo-nm` (hachure du
  // non-mesure) et son propre levier `flotte-arret-muet`.
  //
  // --- flotte de l'accueil (refonte V7, lot 1c, 11/09 ; REDEFINI le 15/09) ---
  //
  // La garantie de la ligne d'agent : elle dit l'etat REEL, et un agent en pause
  // (arrete, endormi ou en erreur) n'a jamais l'air disponible. Depuis la ligne
  // en pause (ordre 2026-09-15-2106, sous-lot 3), la prise et la ligne de silence
  // que ce texte citait n'existent plus ; ce qui reste vrai, c'est qu'une ligne en
  // pause porte un libelle d'etat et un geste, jamais l'axe d'un agent disponible.
  // Ce levier remet le defaut - un agent en pause dessine au repos, axe plein,
  // aucun libelle. Injecte dans le module pur lib/flotte.mjs par Flotte.tsx ;
  // src/lib/flotte.test.mjs injecte le meme depuis ROSTER_SABOTAGE.
  "flotte-arret-muet":
    "la flotte dessine un agent en pause ou en erreur comme un agent au repos : axe plein, aucun libelle d'etat, on le croirait pret",
  // --- avatar d'un agent en pause, sur toutes ses surfaces (micro-fix de l'ordre 2053, 16/09) ---
  //
  // La garantie : un agent en pause (arrete, endormi, en erreur) porte le MEME avatar
  // partout ou il est dessine - flotte, bande du dock, en-tete de fiche, ecran d'etat,
  // carte du graphe -, filet plein et image grise a .7, jamais celui d'un agent
  // disponible. Une seule regle (lib/etat-avatar.mjs), que chaque surface injecte. Ce
  // levier remet le defaut qui reste possible depuis le retrait des tirets : un agent
  // en pause dessine "actif". Vecteurs : etat-agent.test.mjs (FALSIFICATION) et
  // verify/panneau-dock.verif.mjs (temoin sur le style CALCULE du cadre).
  "avatar-pause-dessine-disponible":
    "l'avatar d'un agent en pause se dessine comme celui d'un agent disponible (filet d'encre, pleine couleur) : on le croirait pret",
  // --- reglages d'un agent dans la fiche (refonte V7, lot 2d, 11/09) ---
  //
  // Trois garanties neuves, un levier chacune, lues dans le rendu par
  // verify/reglages-agent.verif.mjs, qui doit rougir sous chacune.
  //
  // Le premier porte la decision qui fait tenir les reglages DANS la fiche : le
  // fil n'est pas demonte pendant qu'ils le couvrent (meme regle que le repli du
  // dock, `repli-demonte-la-fiche`). Sous le levier, ouvrir les reglages demonte
  // le fil et le composeur, et le brouillon en cours est perdu sans que rien ne
  // le dise.
  "reglages-demonte-le-fil":
    "ouvrir les reglages d'un agent demonte son fil et son composeur : a la fermeture, le brouillon en cours de saisie a disparu",
  // Le deuxieme porte la phrase du pied que la maquette affiche en permanence :
  // "Appliquees au prochain demarrage" n'est vraie que s'il y a une session
  // vivante ET au moins une ecriture qu'elle n'a pas recue.
  "reglages-note-toujours":
    "le pied des reglages dit « Appliquees au prochain demarrage » en permanence : sur un agent arrete, ou avant toute ecriture, la phrase promet un effet differe qui n'existe pas",
  // Le troisieme porte le point orange de l'onglet : un brouillon non enregistre
  // se signale sur son onglet, sinon on change d'onglet et on l'oublie.
  "reglages-point-muet":
    "l'onglet qui porte un brouillon non enregistre (droits, role, pairs, CLAUDE.md avant son enregistrement) ne le signale plus : on quitte l'onglet et le brouillon s'oublie",
  // LA FICHE D'ORDRE NE SE FIGE PAS (lot 3b). Elle se rend depuis la liste
  // d'ordres DU MOMENT, jamais depuis la copie posee au moment du clic. Sous ce
  // levier on remet exactement le comportement d'avant - un `OrderView` copie a
  // l'ouverture et jamais re-derive - et la fiche reste sur son souvenir
  // pendant que le reste de l'ecran a bouge : le pied propose encore "Marquer
  // clos" sur un ordre qui vient d'etre clos.
  "fiche-figee-a-l-ouverture":
    "la fiche d'ordre rend la copie posee a son ouverture au lieu de la liste du moment : un ordre clos, debloque ou livre pendant qu'elle est ouverte n'y change rien",
  // L'APLAT ORANGE DE LA COLONNE BLOQUEE (lot 3c). Il porte un etat - "quelque
  // chose attend une decision" - donc il doit se retirer quand cet etat n'existe
  // plus. Sous ce levier il reste peint a zero carte, c'est-a-dire l'etat
  // d'avant le lot 3c : une alerte affirmee pour rien.
  "bloquee-alerte-a-vide":
    "la colonne Bloquee garde son aplat orange alors qu'elle ne contient aucune carte : l'ecran signale une alerte pour zero element",
  // LES LIENS DU PROJET S'OUVRENT DEHORS (recette de Matteo du 15/09, ordre
  // 2026-09-15-1108). Sous ce levier un lien redevient ce qu'il etait avant :
  // une ancre `target="_blank"` sans geste, qui ne s'ouvrait pas au bureau
  // (cause lue, pas mesuree : aucun navigateur headless ne reproduit la webview).
  // liens-projet-geste.verif.mjs exige que le clic atteigne l'ouverture du
  // systeme ; sous le levier il ne l'atteint plus, et un onglet s'ouvre a la
  // place.
  "liens-ancre-seule":
    "un lien du projet redevient une ancre target=_blank sans geste : le clic ne passe plus par l'ouverture du systeme, la seule qui sorte de la webview du bureau",
  // --- la page GRAPHE (refonte V7, lot 5, 15/09) ---
  //
  // Quatre garanties neuves du lot, jugees par verify/graphe.verif.mjs. Chacune
  // se perd par un geste ordinaire, et son levier rejoue ce geste.
  //
  // LE PAQUET EST ADOSSE A UN VRAI ECHANGE. La maquette boucle deux paquets en
  // continu sur tout lien actif : la reprendre telle quelle serait le geste le
  // plus naturel du portage. Sous ce levier chaque fil declare fait courir un
  // paquet en boucle, qu'un message soit passe ou non.
  "graphe-paquets-sans-echange":
    "chaque fil du graphe fait courir un paquet en boucle, comme la maquette : l'animation ne dit plus qu'un message est passe",
  // LA VEILLE : paquets et clignotement du pip s'arretent quand la fenetre est
  // cachee. Une garantie qui se perd par OUBLI ; le levier ignore la visibilite.
  "graphe-animations-sans-veille":
    "le graphe ignore que la fenetre est cachee : le pip clignote et les paquets courent pour personne",
  // LE MOUVEMENT REDUIT : l'autre moitie de la meme verite (`data-anime`,
  // Graph.tsx). Le levier ignore le reglage du poste.
  "graphe-mouvement-reduit-ignore":
    "le graphe ignore prefers-reduced-motion : le pip clignote et les paquets courent chez qui a demande moins de mouvement",
  // LE NON-MESURE. Des liaisons que graphe.lire n'a pas rendues et un
  // deny-by-default se rendaient pareil, sans aucun fil. Sous ce levier le creux
  // disparait, et l'ecran redit « aucune liaison » quand il ne sait pas.
  "graphe-non-mesure-muet":
    "les liaisons non mesurees ne se disent plus : un graphe jamais lu se rend comme un graphe sans liaison",
  // --- le hub des REGLAGES (refonte V7, lot 6a, 15/09) ---
  //
  // UNE PORTE PEINTE QUI NE S'OUVRE PAS : l'incident du 22/07, rejoue sur la
  // tuile la plus exposee. L'intendance a DEUX portes (le hub et la vitrine des
  // projets), et une surface laissee ouverte par l'autre ferait passer une tuile
  // muette pour une tuile qui marche. verify/reglages-hub.verif.mjs exige la
  // surface absente AVANT le clic ; sous ce levier, la porte intendance rougit,
  // et elle seule.
  "reglages-porte-muette":
    "la tuile Intendance du hub des reglages ne fait plus rien au clic : la porte est peinte, elle ne s'ouvre pas",
  // --- la reglette de liens de l'accueil (ordre 2026-09-15-2106, sous-lot 2, 15/09) ---
  //
  // UNE PORTE PEINTE QUI NE S'OUVRE PAS, encore : c'est le defaut le plus probable
  // d'une rangee de liens, et aucun typecheck ne le voit. Sous ce levier les liens
  // restent dessines, logos et noms compris, et le clic ne va plus jusqu'a
  // ouvrirDehors. verify/reglette-liens.verif.mjs doit rougir sur son geste (D), et
  // sur lui seul.
  "reglette-lien-inerte":
    "les liens de la reglette de l'accueil sont dessines et ne font rien au clic : aucun service ne s'ouvre, et rien ne le dit",
} as const;

export type UiSabotage = keyof typeof SABOTAGES_UI;

// Lu UNE FOIS au chargement du module (comme sabotage.mjs) : un levier ne doit
// pas s'activer/desactiver en cours de vie de la page, sinon le rendu deviendrait
// non deterministe pendant un meme run de test.
const active: ReadonlySet<string> = (() => {
  try {
    if (typeof localStorage === "undefined") return new Set();
    const raw = localStorage.getItem("roster:ui-sabotage") ?? "";
    return new Set(raw.split(",").map((s) => s.trim()).filter(Boolean));
  } catch {
    // localStorage indisponible (SSR, sandbox) : aucun sabotage, comportement prod.
    return new Set();
  }
})();

export function uiSabotaged(name: UiSabotage): boolean {
  return active.has(name);
}

/** L'horloge est-elle forcee hors harnais ? Isole pour que lib/horloge.ts n'ait
 *  pas a connaitre le vocabulaire des sabotages. */
export function sabotageHorlogeActif(): boolean {
  return active.has("horloge-epinglee-en-production");
}

/** Trace visible : un run sabote ne doit jamais passer pour un run normal. */
export function activeUiSabotages(): string[] {
  return [...active];
}
