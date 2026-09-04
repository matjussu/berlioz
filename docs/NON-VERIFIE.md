# Ce qui n'est PAS verifie

Registre unique des affirmations que le projet n'a pas mesurees. Il existe
parce que la journee du 20/07 a montre qu'une chose non verifiee se
transforme silencieusement en acquis : elle est ecrite une fois dans un
rapport, relue plus tard sans sa reserve, et devient une certitude que
personne n'a jamais etablie.

Regle : toute garantie livree qui repose sur autre chose qu'une mesure
figure ICI, avec ce qui la fonde et ce qu'il faudrait pour la trancher.
Une ligne ne disparait que lorsqu'elle est mesuree - jamais parce qu'on a
fini par y croire.

Format : ce qui est affirme | ce qui le fonde | ce qu'il faut pour trancher.

---

## 1. Rattrapage Discord apres invalidation de gateway

**Affirme** : le Resume rejoue les evenements manques ; une Invalid Session
les perd ; `GET /channels/{id}/messages?after={id}` permet de combler le
trou, pagine par 100, sans limite de retention.

**Fonde par** : la DOCUMENTATION officielle Discord (gateway + resource
message), lue le 20/07. Aucun appel reel n'a jamais ete fait - le code n'a
jamais parle a un serveur Discord.

**Pourquoi c'est une dette et pas un detail** : le 20/07 au matin, la
documentation du SDK decrivait un `canUseTool` qui n'etait jamais invoque.
Une doc decrit une intention ; seul le code la tient ou non. Cette
garantie est donc de meme nature que celle qui nous a coute une matinee.

**Pour trancher** : un bot Discord de test, un serveur avec deux salons,
et le scenario : couper la connexion, poster pendant le trou, forcer une
invalidation de session, verifier que le rattrapage REST recupere bien les
messages ET mesurer ce qu'il ne recupere pas (reactions, editions).

**En attendant** : ne presenter ce rattrapage comme verifie ni dans l'UI,
ni dans un rapport, ni dans une spec. Formulation a employer : "annonce par
la doc, non mesure".

---

## 2. Commandes natives `/model` et `/goal`

**Statut** : MESUREES le 20/07 apres levee de la consigne quota. Verdict
NATIF-API pour les deux. **Cette ligne est resolue** et reste ici comme
trace de la methode : elles etaient marquees "listees, non testees" et
n'ont PAS ete comptees comme acquises tant qu'elles ne l'etaient pas.

---

## 2bis. Prise d'effet d'un CLAUDE.md modifie

**Statut** : MESUREE le 21/07. **Cette ligne est resolue** et reste ici comme
trace de methode - la question a ete mesuree AVANT que l'interface n'affiche
quoi que ce soit sur le sujet.

**Verdict** : le CLAUDE.md d'un agent est relu A LA SESSION SUIVANTE, jamais a
chaud. Protocole : agent demarre, fait absent du fichier (reponse "AUCUN"),
ecriture en vol d'un fait inedit, meme question dans la MEME session ->
toujours "AUCUN" ; apres arret/relance -> fait connu.

**Precaution de mesure qui la rend valide** : le fait interroge (un animal
fetiche) n'existait NULLE PART avant l'ecriture. Interroger un fait deja
mentionne aurait laisse l'agent le repeter de memoire de conversation, et on
aurait conclu "relu a chaud" sur une reponse qui ne prouvait rien.

**Consequence tenue** : `agent.claude_md.write` renvoie `effet:
"prochain-demarrage"` et l'ecran l'affiche apres sauvegarde. Une ecriture dont
l'effet est differe sans le dire serait un mensonge.

---

## 3. Cas GATE instable dans la suite de falsification

**Affirme** : rien. C'est l'inverse - un echec non explique.

**Constate** : le test du centre d'approbation echoue parfois DANS la suite
(code 1, pas un timeout) et passe 4 fois de suite en isolation.

**Fonde par** : rien. La cause n'est pas identifiee. Une classe de cause a
ete supprimee (isolation par groupe de process) sans preuve que c'etait LA
cause.

**Pour trancher** : le prochain run complet. L'outillage a ete DURCI le 23/07
(lot D9) : le harnais garde desormais la PREMIERE ligne FAIL, pas seulement la
queue - le prochain echec dira QUEL check tombe, sans rejeu. Le centre
d'approbation lui-meme n'a PAS ete diagnostique dans ce lot (hors scope, autre
script que D9/test-projet) - il reste ouvert, mais desormais instrumente.

---

## 3bis. D9 (asset) etait D4 (digest) : temps relatif dans un cache pur - RESOLU

**STATUT : RESOLU le 23/07 (lot D9-diagnostic).** Palier (a) sur le MECANISME,
avec un residu d'identite explicite (ci-dessous). Trois choses a graver :

**LE MECANISME, prouve DETERMINISTE.** L'entree falsify "D9" (l'apercu d'asset)
a pour script `test-projet.mjs`, qui porte 47 checks (D1-D12+) : un "D9 CASSE"
veut dire "un de ces 47 checks est tombe", pas forcement le check D9. Le check
reellement fautif est **D4** ("digest.json est un cache pur : reconstruit a
l'identique apres suppression"). Cause : `gitActivity` mettait dans le digest
`commits[].when` = git `%ar` ("N seconds ago"), un temps RELATIF. Entre les deux
builds que D4 compare, `when` DERIVE des qu'ils franchissent une frontiere de
seconde ("0 seconds ago" -> "1 second ago"). Prouve : delai force de 1.1 s,
ZERO pression disque -> **15/15 divergences**. La pression disque (D12 ecrit
$HOME sur le MEME disque WSL /dev/sdd que /tmp - mesure) n'etait qu'un
DECLENCHEUR de lenteur (2/30), pas la cause. La contention CONCURRENTE D9/D12
est REFUTEE par l'architecture : le harnais est sequentiel (for/await), les deux
ne tournent jamais ensemble. Ce n'etait pas non plus le timeout git (5 s).

**LE FIX, a la racine.** `%ar`/`when` RETIRE de `gitActivity` (aggregate.mjs) +
du type (agentHost.ts) en lockstep. Justifie : aucun consommateur ne lit `when`
(tous affichent `at` ISO via formatRelative) ; un temps relatif n'a pas sa place
dans un cache pur (servi plus tard, il mentirait). D4 avait RAISON de casser -
il a attrape une vraie impurete, il n'etait pas sur-strict. Rejete : normaliser
`when` hors de la comparaison D4 (test-only) aurait masque l'impurete, le cache
aurait continue de mentir. Preuve que le fix survit a la condition forcee :
apres retrait, delai force 1.1 s -> **0/15** (etait 15/15) ; test-projet.mjs sous
pression disque -> **0/30** (etait 2/30).

**LE RESIDU, nomme.** Je ne peux pas CERTIFIER que le flaky du 22/07 (sur
43c7256) fut ce check : l'ancien outillage avait jete la ligne (queue-6 toute
OK). C'est POURQUOI l'outillage existe maintenant. Le mecanisme est definitif et
colle exactement aux conditions de la suite, mais l'identite de l'incident reste
non certifiable. Fermeture honnete : si un flaky recidive sur un AUTRE check,
l'outillage 1ere-ligne-FAIL le capturera - on le saura, sans rejeu.

**L'OUTILLAGE (livrable, falsifiable).** Le rapport falsify garde desormais la
PREMIERE ligne FAIL (+ contexte), pas la queue aveugle. Extracteur dans
`src/falsify-report.mjs`, vecteur `test-falsify-report.mjs` (rouge sous
`report-first-fail-degraded`, entree REPORT-FAIL). LIMITE connue : l'extraction
est heuristique (motifs FAIL/not ok/AssertionError/Error/timeout) - elle attrape
les formats d'echec connus de la suite, pas un echec muet qui n'emet aucun de ces
motifs. L'instrument lui-meme sait echouer (c'est ce que son vecteur prouve).

---

## Le mode navigateur ne prouve pas le mode natif

**Affirme** : que les suites a sec et le mode navigateur valident le
cablage agent-hote. C'est FAUX, et la premiere ouverture de la fenetre
native l'a montre en une seconde.

**Constate** : `start()` etait appele deux fois (React StrictMode monte le
composant deux fois en developpement) et le garde `if (this.child)` n'etait
arme qu'APRES l'await du spawn - les deux appels le franchissaient. En
navigateur, les deux appels partagent la MEME connexion au dev-bridge :
aucun symptome. En natif, un spawn = un PROCESS : le second superviseur
trouvait le verrou de workspace pris, sortait, et son `close` affichait
"agent-host ferme" alors que le premier tournait parfaitement. L'appli
marchait ; c'est son affichage qui mentait.

**Corrige** : demarrage deduplique par promesse memorisee, verrou relache
sur echec et sur fermeture. Vecteur `sidecar/test-double-start.mjs`, qui
reproduit d'abord le bug parade retiree.

**Portee residuelle** : tout ce qui distingue un transport PARTAGE d'un
transport par PROCESS reste non couvert par le mode navigateur. Les deux
modes ne sont pas interchangeables pour valider le cycle de vie des
process ; seule la fenetre native fait foi sur ce point.

---

## "0 erreur console" en fenetre native

**Affirme** : rien. La case n'est PAS cochee, et c'est deliberé.

**Constate** : la checklist du soir demandait de verifier la console du
webview. Aucun inspecteur n'est attachable sous WSLg et les `console.warn`
du client partent dans le webview, pas sur stdout. Je n'ai donc lu aucune
console en mode natif.

**Fonde par** : rien de suffisant. Le typecheck passe et `test:sec` est
vert - ce ne sont PAS la meme preuve. Ni l'un ni l'autre n'observe ce que
le webview emet a l'execution.

**Pour trancher, option PRIVILEGIEE** (arbitrage Jarvis 20/07) : faire
remonter les `console.*` du client vers le stdout du superviseur via un
pont explicite. Raison du choix : la trace devient lisible en usage REEL,
pas seulement en recette - un inspecteur distant ne sert que pendant qu'on
regarde, alors qu'un pont enregistre aussi ce qui se passe quand personne
ne regarde.

**Repli** : inspecteur distant (webkit remote inspector, port de debogage
expose au lancement), si le pont s'avere trop intrusif.

---

## Ramassage des agents orphelins (a construire, precaution donnee)

**Affirme** : rien. Le trou est connu et n'est pas repare.

**Constate** : les agents survivent a la mort de leur superviseur,
reparentes a init, chacun avec son serveur MCP - ils tirent sur le quota
partage sans surveillance. Quatre ont ete trouves et tues a la main le
20/07. Le verrou de workspace detecte un superviseur mort, pas ses enfants
survivants, et il reste en place avec un pid mort. Meme motif que le reste
de la journee : un enfant qui survit a son parent.

**CORRECTION (mesuree le meme soir)** : j'avais d'abord ecrit que la fuite
etait "attendue apres un `kill -9`, puisqu'aucun handler ne tourne".
C'etait FAUX, et trop rassurant. Mesure : un `kill` ordinaire (SIGTERM) sur
le superviseur le termine bien, mais **laisse l'enfant vivant** - il a
fallu le tuer separement. La fuite n'est donc pas le prix d'un arret
brutal : elle se produit aussi a l'arret PROPRE, c'est-a-dire dans le cas
nominal, a chaque fermeture de l'application. Portee bien plus large que
rapportee, et priorite a relever d'autant.

**DEUXIEME OCCURRENCE, mesuree le 2026-07-22 au matin** : quatre nouveaux
enfants (pids 149931, 150055, 159335, 191184) trouves vivants depuis ~11 h,
demarres la veille entre 20h11 et 21h28, reparentes a init, Roster arrete
depuis ~21h22. Trois d'entre eux reprennent la MEME session
(`--resume=ef075f44...`). Le verrou est la aussi reste en place avec un pid
mort. Le compte n'est donc pas un accident du 20/07 : c'est le comportement
nominal a chaque fermeture, confirme deux jours de suite. Lu dans le code :
`stopAgent()` (`supervisor.mjs:899`) sait faire SIGTERM puis SIGKILL a 5 s,
mais n'est appele que par RPC agent par agent - rien ne l'invoque a la sortie
du superviseur. Encore "il manque le verbe, pas le mecanisme". Ces quatre
process ont ete laisses VIVANTS a dessein, comme piece a conviction pour la
mesure 6d ; leur nettoyage attend le go de Matteo.

**CORRIGE le 22/07 (65d5d54), sur les deux chemins.** Sortie ordonnee : le
superviseur arrete sa flotte sur SIGTERM/SIGINT/SIGHUP et sur exit -
`stopAgent` existait, rien ne l'appelait. CRASH : l'enfant tient l'autre
bout et part quand son canal IPC se ferme, ce que le noyau garantit quelle
que soit la cause. Il se renvoie SIGTERM plutot que d'appeler exit, pour
prendre le chemin d'arret que le SDK arme lui-meme - sortir autrement
laisserait le petit-fils `claude` orphelin, donc la meme fuite un cran plus
bas. Marquage explicite pose au spawn (`ROSTER_MARQUE`), herite par les
petits-enfants.

Vecteur `sidecar/test-arret-flotte.mjs`, hors `test:sec` (il consomme du
quota). Il a fallu DEUX corrections pour qu'il prouve quoi que ce soit :
il tuait pendant que l'agent parlait et restait vert meme sabote - un enfant
qui ecrit sur un tuyau mort prend un EPIPE et meurt seul, donc c'etait le
decor qui nettoyait ; et son second cas heritait des survivants du premier.
Les orphelins du 21/07 etaient AU REPOS : le vecteur attend donc le repos.
Sous `flotte-enfant-survit`, deux survivants apres SIGKILL.

A NOTER, ecrit tel quel : le levier `flotte-sans-arret-ordonne` laisse TOUT
vert. La sortie ordonnee est donc REDONDANTE avec le mecanisme structurel -
elle n'est pas ce qui tient la propriete. Elle reste pour la trace
(`supervisor.stopping`) et un arret plus doux, pas comme garantie prouvee.

**Reste a faire** : le ramassage d'orphelins DEJA presents au demarrage
(cas d'une version anterieure, ou d'un kill -9 du groupe entier). Le
marquage explicite pose ce jour lui donne son critere sur. **Precaution imperative (Jarvis, 20/07)** : le
ramassage doit identifier NOS enfants de facon CERTAINE, par un marquage
explicite pose au spawn - jamais par heuristique sur le nom de commande ou
la ligne d'arguments. Tuer le mauvais process serait un incident bien pire
que la fuite qu'on repare.

---

## Ecran 2d (premier lancement) : RESOLU le 21/07

**Affirme** : l'ecran de premier lancement existe et se rend correctement sur
la vraie condition "agent.list a repondu une liste vide".

**Constate, MESURE** : cette condition ne se produit jamais en usage.
`ensureWorkspace()` cree un agent `main` a CHAQUE demarrage du superviseur -
pas seulement au premier. Mesure : demarrage (agents = [main]), suppression du
dossier (agents = []), redemarrage -> agents = [main]. L'espace ne peut donc
pas etre vide, et personne ne verra jamais 2d.

**Pourquoi ce n'est pas repare ici** : supprimer l'agent par defaut est une
decision PRODUIT (une installation neuve livre-t-elle un agent tout fait, ou
demande-t-elle d'en creer un ? le design dit la seconde), et elle casserait
10 fichiers de tests qui supposent l'existence de `main`. Ce n'est pas un
cablage a glisser en silence.

**Consequence traitee** : la porte de creation/import ne pouvait pas rester
derriere un ecran inatteignable - c'est la porte du dogfooding. Elle est donc
AUSSI ouverte depuis "+ Nouvel agent" de la colonne laterale, entree presente
sur toutes les planches du design. Ce chemin-la est verifie de bout en bout
(capture + import reel d'un setup Claude Code).

**TRANCHE le 21/07 (Matteo, relaye par Jarvis)** : une installation neuve
doit etre VIDE. L'agent par defaut est SUPPRIME et l'ecran 2d devient la
premiere chose que l'on voit. Les tests qui semaient `main` implicitement
devront creer leur agent explicitement - c'est plus sain : un test qui depend
d'un agent implicite est un test qui suppose.

**FERMEE le 21/07, sur mesure et non sur intention.** L'agent par defaut est
supprime : `ensureWorkspace` ne cree plus rien. Constate a l'execution -
"agents au demarrage : []" - et 2d apparait desormais SANS aucune
manipulation, la porte d'import avec lui. Capture refaite sur cet espace
reellement vide (premier-lancement-2d.png), import reel verifie dans la
foulee : l'agent importe est le SEUL present ensuite.

Conversion des tests : chaque suite qui dependait de l'agent implicite cree
desormais le sien. Un cas meritait mieux qu'une conversion mecanique -
"chat.send vers agent non demarre" visait `main` : sans agent par defaut il
aurait continue de passer, mais pour une TOUTE AUTRE raison (agent
inexistant) tout en pretendant couvrir le cas "existe mais pas demarre". Il
cree donc son agent explicitement et retrouve son sens.

---

## Selecteur de dossier natif : AJOUTE, mais JAMAIS EXERCE

**Affirme** : l'import fonctionne, il est cable sur import.scan / import.setup
et verifie de bout en bout.

**Reserve** : le dossier se saisit au CLAVIER (champ chemin). Il n'y a pas de
selecteur de fichiers natif, parce qu'aucun plugin de dialogue n'est installe
(ni `@tauri-apps/plugin-dialog` cote JS, ni la crate cote Rust, ni la
capability). L'ajouter est une decision de dependance, pas un detail d'UI.

**FAIT le 21/07** : `@tauri-apps/plugin-dialog` 2.7.2 cote JS, crate
`tauri-plugin-dialog` cote Rust, plugin enregistre, et capability MINIMALE
`dialog:allow-open` - ouvrir un selecteur, rien d'autre : ni lecture, ni
ecriture de fichier n'est accordee. Le bouton "Parcourir" n'apparait QUE dans
la fenetre native ; en navigateur le champ chemin reste le moyen principal,
plutot qu'un bouton grise qui promettrait de l'indisponible.

**CE QUI N'EST PAS VERIFIE, et c'est la raison de cette ligne** : le selecteur
lui-meme n'a JAMAIS ETE OUVERT. Ce qui est mesure : le Rust COMPILE
(`cargo check` vert, donc le build natif n'est pas casse), le typecheck et le
bundle passent, et le mode navigateur continue de fonctionner avec le champ
texte. Ce qui ne l'est pas : qu'un vrai clic ouvre une vraie fenetre de
selection et rende un chemin exploitable. Nos captures tournent en mode
navigateur, ou ce bouton n'existe pas par construction - elles ne peuvent donc
pas le prouver.

**Pour trancher** : ouvrir l'application native (`pnpm tauri dev`), cliquer
Parcourir, choisir un dossier, verifier que le chemin arrive dans le champ et
que l'analyse suit. A faire pendant la recette du soir, avec la recette
telephone.

---

## Dette nommee : `approval.seed` ne classe pas l'action

**Affirme** : rien. C'est une dette assumee, notee pour ne pas devenir un oubli.

**Constate** : `approval.seed` n'accepte pas `action_kind` ; seul le vrai gate
le calcule via `classifyAction`. Une demande deposee par cette voie reste donc
`other`, et l'interface n'affiche alors aucune nature d'action (plutot qu'un
mot de remplissage).

**Decision (Jarvis, 21/07)** : NE PAS threader le champ maintenant. `seed` ne
sert aujourd'hui qu'aux tests et a une future action manuelle depuis l'UI qui
n'existe pas encore. On threadera quand cette UI naitra.

---

## Vue mobile : FERMEE sur mesure le 2026-07-21 (recette telephone reelle)

**Cette ligne etait ouverte** parce que `creerServeurMobile` n'etait appele
nulle part hors des tests : le serveur n'ecoutait jamais, aucun code
d'appairage n'etait affichable, et un telephone ne pouvait donc pas s'y
connecter. Ce qui etait "verifie" l'etait par construction directe du serveur
dans les tests, pas par un usage reel.

**Ce qui a ete PROUVE EN REEL le 21/07 au soir**, un iPhone sur le WiFi
domestique :
- l'ecoute est allumee depuis l'interface, sur l'interface choisie, et
  l'adresse affichee est celle du socket (mesuree, pas la demande) ;
- le garde tient : avant appairage, le telephone recoit 401 sur les donnees
  (verifie aussi en direct sur le serveur de production, pas seulement en
  vecteur) ;
- l'appairage complet fonctionne : code affiche sur le poste, saisi sur le
  telephone, consomme en USAGE UNIQUE, appareil autorise. Le jeton n'est
  jamais stocke en clair - seule son empreinte l'est (verifie sur disque) ;
- la consultation en lecture seule s'affiche ensuite sur le telephone.

**Nuance honnete, non bloquante** : l'ecran projet riche (4b) n'a PAS ete
exerce ce soir. L'espace de travail ne contient aucun projet - il n'y a pas
de dossier `projects/` - donc le telephone affiche "Aucun projet", ce qui est
l'etat vide FIDELE et non un trou d'affichage (le bureau et le mobile lisent
le meme endroit). Exercer 4b demande d'avoir un vrai projet a suivre.

**Restent ouverts, voir leurs lignes dediees** : l'etat 6d (Roster arrete) a
depuis ete MESURE le 22/07 et il est CASSE - il affiche "poste eteint" alors
que le poste repond ; 6c (poste eteint) tombe avec lui, les deux etats sont
indiscernables tant que la sentinelle n'existe pas sur le poste ; et sous
WSL2 un pont Windows reste obligatoire.

---

## Connecteur Telegram : boucle conversationnelle VERIFIEE EN REEL le 21/07

**Statut** : la partie conversationnelle est MESUREE. Cette portion est
resolue et reste ici comme trace de methode. **La portion approbation reste
ouverte** - voir plus bas, elle n'a pas ete testee.

**Ce qui est VERIFIE, de bout en bout, sur la vraie API** : Matteo ecrit
depuis son telephone -> le message monte jusqu'a Nova (vrai agent SDK) ->
reaction "vu" posee -> Nova lit, repond -> la reponse ARRIVE sur le telephone.
Reception confirmee par Matteo de ses yeux, pas par un log. Zero
channel.error. Plus aucun appel manuel a `onInjected` : la chaine entiere
tourne seule.

**Ce que ce test a revele, et qu'aucun mock ne pouvait attraper** : le retour
echouait sur "chat_id is empty". Deux causes, toutes deux corrigees :
1. l'agent repond via bus_publish, dont le type par defaut est "info" - il ne
   produit JAMAIS un "channel-out". La resolution de destination ne regardait
   que ce type : elle ne voyait pas la vraie forme. Le premier vecteur ecrit
   pour la couvrir FABRIQUAIT un "channel-out" et passait donc au vert sur une
   forme fictive.
2. `reply_to_message_id` sans `allow_sending_without_reply` fait refuser
   l'envoi ENTIER par Telegram quand le message cite n'existe plus.

**Lecon a garder** : un test qui invente sa donnee d'entree teste l'auteur du
test, pas le systeme - et ca ne se voit pas, puisque tout est vert. Les
vecteurs R1-R5 utilisent desormais la forme CAPTUREE en e2e, et ils ont ete
rejoues sur le commit fautif pour verifier qu'ils l'attrapent.

**RELAIS D'APPROBATION : VERIFIE EN REEL le 21/07 a 09h19.** Scenario complet
sur la vraie API : Matteo demande "lance ls" -> Nova tente Bash -> le gate
PreToolUse suspend le tour -> approval-request -> push Telegram AVEC boutons
inline -> Matteo tape Autoriser DEPUIS SON TELEPHONE -> decision enregistree
"approved by telegram" (scope always) -> Nova execute reellement `ls` et
repond le contenu du dossier.

**Sur quoi repose exactement cette fermeture** (la question compte, on ferme
sur mesure) : la trace de bout en bout du superviseur et du connecteur, ou la
decision figure avec `by=telegram`. Ce champ prouve plus qu'un log : une
decision ne peut porter `by=telegram` que si un bouton a ete AFFICHE sur le
telephone et TAPE - on n'infere donc pas le rendu, il est atteste par le
chemin qu'a pris la decision. L'execution reelle de la commande et son
resultat renvoye ferment la boucle.

**Reserve honnete au moment d'ecrire** : la confirmation visuelle de Matteo
n'etait pas encore revenue quand cette ligne a ete fermee. Elle n'ajouterait
que le confort de lecture des boutons ; le fait que la decision soit partie de
son telephone, lui, est mesure.

**Ce qui n'est toujours PAS couvert par ce test** : le cas "aucun chat
appaire". Le harnais tournait sur un telephone PRE-APPAIRE, donc le chemin
d'erreur "aucun chat apparie : impossible de pousser la demande" n'a jamais
ete emprunte en reel. Il est couvert a sec par le vecteur R6, qui verrouille
surtout que ce diagnostic ne soit pas confisque par la resolution de routage.

---

## Ecran 6f (quota epuise) : etat cable, declencheur non branche

**Affirme** : rien. L'etat visuel existe (`QuotaState`), il n'est PAS declenche.

**Constate** : le SDK renvoie une vraie erreur de rate-limit quand la limite
d'usage est atteinte ("You've hit your session limit · resets ...", vue le
20/07 dans un workflow reel). C'est un etat REEL, pas fictif. Mais le moteur
ne capte pas encore cette erreur : `agent-child`/`supervisor` ne la
transforment pas en evenement, et `agentHost` n'a donc aucun signal a
transmettre a l'UI. Le composant `QuotaState` n'affiche l'heure de reprise
que si elle est MESUREE (presente dans l'erreur du SDK) ; sinon il dit
"limite atteinte" sans heure inventee.

**Fonde par** : l'observabilite (`observability/state`) expose l'usage et le
cout, jamais un signal "quota epuise" - c'est un choix delibere (afficher, ne
pas decider). Aucune logique d'UI ne doit deduire un quota depuis un cout.

**Pour trancher** : petit lot moteur separe - capter l'erreur de rate-limit
dans `agent-child`, l'emettre en evenement (`agent.rate-limited` avec
`reset_at` si l'erreur le porte), et brancher `QuotaState` dessus. Tant que ce
lot n'est pas fait, 6f reste cable-mais-non-declenche : il ne s'affichera
jamais sur une supposition.

**En attendant** : ne pas presenter 6f comme actif dans une demo. L'etat est
pret ; son declencheur est une vraie erreur, pas une invention.

---

## Ecran Fenetre Agent : couleur par defaut derivee du slug

**Affirme** : la couleur d'un agent est une donnee reelle, persistee et
editable dans `agent.json`.

**Constate/nuance** : c'est vrai des qu'un agent a un champ `color`. Pour un
agent cree AVANT ce champ (agent.json sans `color`), la couleur affichee est
DERIVEE du slug de facon deterministe (`defaultColor`). C'est une valeur par
defaut sensee, pas une mesure - elle sera remplacee des que l'ecran de
configuration d'agent laissera Matteo choisir une pastille et l'ecrira dans
`agent.json`. Rien ne ment : une couleur est de la presentation, pas un fait
sur l'agent. Ligne gardee ici pour tracer que le defaut n'est pas un choix
utilisateur tant que l'ecran de config n'existe pas.

---

## Niveau de reflexion (effort) : portee EXACTE de ce qui est mesure

**Affirme** : le niveau de reflexion choisi dans les reglages s'applique
reellement a la session.

**Mesure** (2026-07-21, sonde sur session reelle, hook PreToolUse qui rapporte
`effort.level`, c'est-a-dire le niveau actif APRES toute retrogradation
silencieuse) :
- effort `low` demande sur Opus 4.8 -> hook rapporte `low` ;
- aucun effort demande -> hook rapporte `high` (defaut du SDK).
Le second point est la falsification du premier : il prouve que le hook
rapporte l'etat REEL et non un echo de ce qu'on lui a passe.

**Non verifie / nuance** :
1. La mesure d'application porte sur UN niveau (`low`) et UN modele
   (Opus 4.8). Les quatre autres niveaux sont prouves jusqu'aux options de
   query() (vecteur E1), pas jusqu'a l'effet.
2. Le niveau APPLIQUE n'est PAS affiche dans l'ecran : celui-ci montre le
   niveau CONFIGURE, et se contente de ne proposer le reglage que sur un
   modele dont la capacite a ete mesuree (`supportedModels()`). C'est
   suffisant pour ne jamais afficher un curseur inerte, mais ce n'est pas la
   meme chose que d'afficher l'effort reellement actif au tour en cours.
3. La capacite est mesuree UNE FOIS a l'ouverture du panneau et gardee en
   cache pour la duree du superviseur.

---

## Verrou de workspace : REPARE DANS SA FORME le 22/07 (a0f599c)

Le verrou n'est plus un fichier de pid mais un nom de socket ABSTRAIT tenu
par le noyau : il n'existe que tant que le process qui l'a lie existe, et il
est libere a sa mort quelle qu'en soit la cause, SIGKILL compris. Il n'y a
plus d'etat a nettoyer, donc plus d'etat qui puisse survivre a l'evenement
qu'il decrit. Aucune dependance ajoutee.

Le detenteur repond lui-meme son pid sur ce socket : l'ecran de blocage
n'affiche plus un pid lu dans un fichier, mais celui qu'un detenteur VIVANT
vient de donner. Le fichier `supervisor.lock` demeure comme trace lisible,
jamais consultee pour decider - et le vecteur mesure qu'elle survit au
SIGKILL sans rien bloquer.

Vecteur `sidecar/test-verrou-noyau.mjs` (dans `test:sec`). N3 falsifie le
piege du pid reutilise : une trace portant le pid 1, vivant et etranger a
Roster, n'empeche plus le demarrage - l'ancien code refusait. Sous
`lock-no-single-instance` : 5 echecs francs.

Constat d'origine ci-dessous, conserve.

### Constat d'origine

**Corrige le 2026-07-21 (recette native)** : au rechargement de page, le
contexte JS etait detruit mais le sidecar survivait avec le verrou, et
l'ecran affichait un spinner eternel. Deux correctifs : fermeture du sidecar
sur `beforeunload`/`pagehide`, et remontee du message reel du superviseur
("une instance tourne deja sur ce workspace, pid X") a la place du silence.

**VERIFIE EN RECETTE NATIVE le 2026-07-21 au soir** - ces deux points se
ferment sur MESURE, pas sur intention :

- **(a) mesure.** Rechargement de page complet force (journal vite :
  "page reload index.html"). Avant : superviseur pid 149873, verrou a son
  nom. Apres : superviseur pid 156327, verrou REECRIT au nom du nouveau,
  0,9 s plus tard, aucun orphelin. Le discriminant est le PID et non le
  nombre : un succes et un echec donnent tous deux "1 superviseur vivant".
- **(b) prouve en contention REELLE.** Un superviseur concurrent (pid 158033)
  a ete lance a la main pour tenir le verrou, puis un rechargement force. Le
  superviseur de l'application s'est heurte au verrou et l'ecran a affiche,
  mot pour mot : "Le moteur n'a pas demarre / Une instance Roster tourne deja
  sur ce workspace (pid 158033)." Le pid affiche est celui du VRAI detenteur,
  donc la resolution lit l'annonce du moteur et ne recite pas une chaine.
- **Le risque d'ordonnancement est leve, positivement.** On ignorait si la
  derniere sortie du sidecar (l'annonce) serait livree AVANT l'evenement
  `close` ; sinon on serait retombe sur la raison generique. La contention
  reelle montre l'annonce livree a temps.

**Ce qui n'est PAS couvert, et qu'il ne faut pas croire regle** :

1. **Le correctif (a) est au mieux best-effort.** `beforeunload` et
   `pagehide` couvrent le rechargement et la navigation. Ils ne couvrent NI
   un crash de la webview, NI un `kill -9` de l'application. Dans ces cas le
   sidecar redevient orphelin avec le verrou.
2. **Le test de vivacite du verrou repose sur un PID, et un pid se reutilise.**
   `acquireWorkspaceLock` teste le detenteur par `kill(pid, 0)`. Si un process
   quelconque de la machine recupere ce numero avant la prochaine ouverture,
   un verrou perime passera pour vivant et Roster refusera de demarrer en
   accusant une instance qui n'a jamais existe - un faux positif qui bloque
   l'application entiere avec un message faux. Non observe, mais possible par
   construction.
3. **La liberation du verrou depend du MODE de mort, pas de la mort.** Mesure
   du 21/07 : un `SIGTERM` sur le superviseur laisse le fichier de verrou en
   place avec un pid mort ; seule la fermeture de l'entree standard emprunte
   le chemin d'arret qui le relache (verifie dans les deux sens le meme soir).
   Ce n'est pas bloquant - le demarrage suivant detecte le pid mort et reprend
   le verrou - mais cela veut dire qu'un verrou traine apres tout arret brutal,
   et c'est precisement la ou le point 2 (reutilisation de PID) devient
   atteignable.
4. **La forme de fond n'est pas faite.** Un verrou pose par verrouillage
   noyau (flock) se libere TOUT SEUL a la mort du process : il reglerait a la
   fois le cas 1 et le cas 2, et sans code de nettoyage a declencher. Un
   verrou qui se libere parce que le process meurt n'a pas besoin qu'on pense
   a le liberer. L'autre voie est le rattachement au superviseur existant
   plutot qu'un second spawn.

**Note de methode** : le mecanisme a ete etabli par reproduction manuelle
(`supervisor.locked` + code de sortie 2) et lecture de code. Un comptage de
process qui semblait montrer une boucle de respawn s'est revele etre un
artefact d'instrument (le compteur se comptait lui-meme) : il ne figure pas
dans ce constat.

---

## Import en mode COPIE : CORRIGE et MESURE le 2026-07-22

**Corrige** par les commits 6ffdf6b (garde) et 1f0c87a (vecteurs). Ce qui suit
est le constat d'origine, conserve parce qu'il explique le faux vert ; l'etat
courant est au bas de la section.

---

### Constat d'origine (21/07)

**Constate en recette native le 2026-07-21 au soir.** Un import en mode copie
depuis une source portant un `CLAUDE.md` - c'est-a-dire le cas normal -
n'aboutit PAS dans l'espace de travail reel. Message rendu a l'utilisateur :
`ecriture refusee : "..." est un setup de production protege. Roster n'ecrit
jamais dans un setup existant.`

**Mecanisme** : l'import cree `~/AgentDesk/agents/<slug>/`, y copie le
`CLAUDE.md` de la source, puis ecrit `agent.json` dans ce meme dossier. A
cette derniere ecriture, `assertWritable` remonte les ancetres et trouve un
dossier portant un `CLAUDE.md` - donc "setup vivant, on n'y ecrit pas". Le
garde bloque Roster dans le dossier que Roster vient de creer. La protection
ne protege rien ici : elle empeche l'import de se terminer.

**Pourquoi les tests sont VERTS malgre tout** - c'est le point a retenir. La
remontee des ancetres est conditionnee a rester dans le HOME
(`if (parent === HOME || !isInside(cur, HOME)) break`). Les tests creent leur
espace de travail dans `/tmp` : la boucle s'arrete au premier tour et le
garde n'est jamais exerce. Mesure comparative, meme structure de dossiers :

    DANS le HOME (comme ~/AgentDesk)   -> ecriture de agent.json refusee : true
    HORS du HOME (comme /tmp en test)  -> ecriture de agent.json refusee : false

Le test I1 ne passe donc pas parce que le code fonctionne, mais parce que son
environnement DESACTIVE le chemin de code qu'il pretend couvrir.

**Portee** : le mode REFERENCE n'est pas affecte (rien n'est copie, le dossier
de l'agent reste vide, le garde ne mord pas). C'est le contournement
disponible en attendant.

### Etat courant : corrige, avec ses preuves (22/07)

L'exemption a ete posee, mais ETROITE - une exemption large aurait echange un
defaut contre un trou de securite :

- elle exige le **marqueur** `workspace.json` que Roster ecrit lui-meme, pas
  la simple declaration d'un `writeRoot` par l'appelant. Meme discipline que
  le ramassage de process : on identifie les siens par un marquage explicite,
  jamais par une ressemblance ;
- elle ne couvre que l'INTERIEUR de la zone. Un setup vivant situe
  AU-DESSUS de la zone d'ecriture refuse toujours l'ecriture, donc une zone
  posee a l'interieur du setup de quelqu'un d'autre reste protegee ;
- la liste explicite des setups de production s'applique en toutes
  circonstances, y compris avec un `writeRoot` volontairement large.

**Deux vecteurs, tous deux dans la condition de production (HOME)** :
`sidecar/test-import-copie-home.mjs` (moteur, cable dans `test:sec`) et
`verify/import-copie-ui.verif.mjs` (le geste humain complet : premier
lancement -> importer -> chemin -> Analyser -> nom -> Importer, puis lecture
du DISQUE). Le premier porte un canari, F3, qui rougit si le fichier quitte
le HOME : ce vecteur ne peut donc pas redevenir un faux vert par
deplacement.

**Falsification, deux leviers distincts** :

- `import-sans-exemption` retire l'exemption et remet le defaut du 21/07.
  Sous ce levier, le vecteur UI rougit exactement la ou il doit (agent.json
  absent, "ecriture refusee" affichee a l'utilisateur) et le vecteur moteur
  rougit sur H1. Les deux savent donc echouer sur le defaut qu'ils
  pretendent couvrir.
- `import-exempt-sans-marqueur` accorde l'exemption sur simple declaration.
  Sous ce levier, F2 rougit : la garantie "l'exemption exige une trace, pas
  une parole" verifie bien quelque chose.

**Ce qui n'est PAS couvert par ces vecteurs** : le selecteur de dossier
NATIF. Le bouton "Parcourir…" n'existe pas en mode navigateur ; le vecteur UI
saisit donc le chemin au clavier, comme un utilisateur qui colle un chemin.
Le selecteur natif a ete exerce a la main en fenetre reelle le 21/07 et
figure a ce titre dans la section qui lui est propre - il n'est pas reprouve
ici et ne doit pas etre affirme au titre de ce lot.

**Risque residuel assume, ecrit ici plutot que taire** : un `writeRoot` qui
porterait le marqueur Roster ET contiendrait des setups tiers inconnus ne
serait plus protege par l'heuristique a l'interieur de cette zone. Le cas
demande que quelqu'un pose un espace de travail Roster par-dessus les setups
d'autrui ; la liste explicite et la remontee au-dessus de la zone couvrent
les configurations reelles connues. A revoir si un jour l'espace de travail
devient librement deplacable par l'utilisateur.

---

## Vue mobile sous WSL2 : un pont Windows est OBLIGATOIRE

**Contrainte de l'ENVIRONNEMENT de dogfooding, pas du produit.**

Mesure du 2026-07-21 : cote Linux, le poste n'a AUCUNE interface du reseau
local. Interfaces reelles : `lo`, `eth0` en 172.30.x (NAT prive de WSL2), et
des ponts docker. L'adresse du poste sur le WiFi (192.168.1.13) est portee
par Windows, pas par Linux.

Consequence : quelle que soit l'interface d'ecoute choisie dans Roster - y
compris `0.0.0.0` - un telephone du reseau local ne peut PAS joindre le
service. Ce n'est ni un probleme de pare-feu ni d'appairage : l'adresse
n'existe pas sur le WiFi. Il faut une redirection de port cote Windows
(`netsh interface portproxy`) plus une regle de pare-feu. Scripts fournis et
reversibles : `scripts/windows/roster-mobile-pont-{ajouter,retirer}.ps1`.

**Ce que cela veut dire pour l'avenir** : une application native Windows ou
Mac n'aura pas ce mur - elle ecoutera directement sur les interfaces de la
machine. La limite est celle du bac a sable de developpement. Ne pas
l'inscrire comme un defaut du produit, ni comme resolu par le produit.

**Consequence d'affichage, tenue dans l'ecran** : l'adresse que Roster mesure
(ce sur quoi il ecoute) n'est PAS celle que le telephone doit saisir (celle du
pont). Les deux sont affichees SEPAREMENT et etiquetees - mesure d'un cote,
dependance externe de l'autre. Les fondre en une seule ligne presenterait une
supposition comme une mesure.

---

## Etat "Roster arrete" (6d) sur mobile : MESURE le 2026-07-22 - CASSE

Hypothese du 21/07 (lecture de code) CONFIRMEE par mesure, et la portee est
PLUS large qu'annoncee : 6d n'est pas seulement inatteignable, il affiche une
affirmation FAUSSE sur le monde. 6c tombe avec lui.

**Conditions de la mesure** : le 22/07 vers 07h35, le poste est ALLUME et
Roster est ARRETE depuis la veille (~21h22). Aucune mise en scene : l'etat
etait deja celui que 6d est cense decrire. Mesure en lecture seule, sans rien
tuer ni redemarrer.

**Ce qui a ete mesure**

1. Roster arrete pour de bon : aucun superviseur, aucun `tauri dev`, aucun
   vite. `~/AgentDesk/supervisor.lock` toujours present, portant le pid
   204668 qui est MORT (`since` 2026-07-21T19:22:04Z) : la sortie n'a pas
   ete propre, `release` n'est branche que sur `process.on("exit")`.
2. Port mobile 8792 : connexion REFUSEE (curl, code 000 / exit 7). Le relais
   `/api/etat` n'existe plus. C'est la mesure directe du point du 21/07.
3. Port sentinelle 8791 : connexion REFUSEE egalement.
4. La sentinelle n'a JAMAIS tourne sur ce poste :
   `systemctl is-enabled roster-sentinelle` -> `not-found`, aucune unite dans
   `/etc/systemd/system`. Le fichier `sentinelle/install/roster-sentinelle.service`
   n'est qu'un modele du depot. systemd tourne bien dans ce WSL (pid 1) : la
   possibilite existait, elle n'a simplement jamais ete exercee.
5. `ROSTER_SENTINELLE_URL` est LU une fois (`supervisor.mjs:597`) et ecrit
   NULLE PART dans le depot (recherche complete, fichiers caches inclus). Le
   sidecar est lance par `Command.create("node", [__SIDECAR_PATH__])`
   (`src/lib/agentHost.ts:343`), sans environnement transmis. Dans la
   configuration reelle de dogfooding, `sentinelleUrl` vaut donc TOUJOURS
   `null`.
6. Aucun service worker dans `sidecar/src/mobile/public/` (index.html,
   manifest.json, style.css). Pas de coquille hors ligne : une fois Roster
   arrete, le telephone qui recharge n'obtient meme pas la page, juste une
   erreur de connexion du navigateur.

**Deux ruptures independantes, chacune suffisante**

(a) *Le relais meurt avec le cas qu'il decrit.* `etatSysteme` s'execute DANS
le serveur mobile, porte par le superviseur. Mesure 2 : le port est refuse.
Le telephone ne peut pas obtenir la reponse "roster-arrete" d'un composant
qui, par definition du cas, est mort.

(b) *Le repli MENT.* Meme page deja ouverte, `index.html:286` fait
`api("/api/etat").catch(() => ({ etat: "poste-eteint" }))`. `ecranEtat`
calcule alors `allume = etat.etat === "roster-arrete"` -> faux, et affiche
"Vos agents sont hors ligne" avec "le poste est eteint ou injoignable". Or le
poste EST allume. L'ecran dont l'unique raison d'etre est de distinguer ces
deux cas affirme le mauvais des deux, avec aplomb. C'est la regle "l'interface
ne ment jamais" violee a l'endroit precis qu'elle devait proteger.

Exerce sur la fonction reelle, sans rien demarrer (le port 8791 mesure comme
refus servant d'entree) :
- `etatSysteme({sentinelleUrl: null})` -> `en-marche`, avec
  `diagnostic_secours: "indisponible"`. Honnete quand le serveur repond,
  inaccessible quand il ne repond plus - c'est-a-dire toujours dans ce cas.
- `etatSysteme({sentinelleUrl: "http://127.0.0.1:8791/api/etat"})` ->
  `poste-eteint`. Une sentinelle configuree mais morte est donc lue comme un
  poste eteint, alors qu'elle etait le seul temoin capable de dire l'inverse.

**Consequence sur les trois etats** : le modele en distingue trois, la
realite mesuree n'en produit que deux, et l'un des deux est faux. 6c "poste
eteint" et 6d "Roster arrete" sont a ce jour INDISCERNABLES pour
l'utilisateur. La ligne 6c ne peut donc pas etre exercee separement tant que
la sentinelle n'a pas d'existence reelle sur le poste.

**Un quatrieme etat que le modele ignore** : au moment meme de cette mesure,
quatre `agent-child.mjs` etaient VIVANTS depuis ~11 h (pids 149931, 150055,
159335, 191184, reparentes a init) alors que Roster etait arrete. La verite
du systeme etait "Roster arrete, mais quatre agents tirent encore sur le
quota". Aucun ecran ne peut le dire : `etatAgents` est servi par le
superviseur mort. Voir la ligne "Ramassage des agents orphelins".

**Ce qui reste NON mesurable en l'etat** (et n'est donc pas affirme ici) :
- Ce que la sentinelle repondrait reellement : elle n'a jamais tourne. Le
  faire tourner modifie l'etat du poste, hors perimetre de cet ordre.
- Le rendu effectivement affiche sur le telephone de Matteo aujourd'hui. Le
  chemin de repli (b) est etabli par lecture de code plus mesure du
  transport, PAS par une observation de l'ecran.

**FERMEE le 22/07 sur mesure (commits c454f6f, a0f599c, 65d5d54).** La
sentinelle est installee et active sur le poste (unite systemd utilisateur,
mode observation), elle repond sur `/api/vivant` sans secret, et la coquille
l'interroge EN DIRECT au lieu de passer par un serveur porte par Roster.
Vecteur `verify/sentinelle-6d.verif.mjs`, sur un vrai navigateur : vraie
sentinelle, vrai serveur mobile, Roster tue pour de bon, et l'ecran affiche
"Roster ne repond pas / Roster est arrete, mais le poste repond" avec le
renvoi vers la sentinelle. Capture : `verify/captures/6d-roster-arrete.png`.
6c est ferme dans la foulee par le meme vecteur : sentinelle eteinte a son
tour, l'ecran dit "Ni Roster ni la sentinelle ne repondent" - un constat, non
plus une supposition.

**CE QUI RESTE OUVERT ICI** : un telephone qui arrive APRES la mort de Roster
n'obtient meme pas la page, puisque c'est Roster qui la sert et qu'il n'y a
pas de service worker. Le cas couvert est celui d'une page DEJA ouverte. Pour
fermer l'autre, il faudrait que la sentinelle serve elle-meme la coquille, ou
un cache hors ligne. Non fait, non promis.

**Etat anterieur, conserve pour la lecon - pansement du matin (479f212)** : le
repli du client ne conclut plus `poste-eteint`. Un troisieme etat
`injoignable` dit ce qui est reellement su ("le poste ne repond plus") et ce
qui ne l'est pas ("impossible de dire d'ici lequel des deux cas"). Vecteur
`verify/repli-injoignable.verif.mjs` : vrai serveur, vraie page, le serveur
meurt, le port refuse, la page se rattrape par son propre rafraichissement -
et rejeu du meme vecteur sur le commit fautif 3b4ff4e, ou il rougit. Ce
correctif supprime le MENSONGE ; il n'apporte aucun diagnostic. 6d et 6c
restent indiscernables et cette ligne reste OUVERTE.

**Pour trancher le reste / pour reparer** : la coquille doit interroger la
sentinelle DIRECTEMENT (autre origine), et la sentinelle doit exister sur le
poste (unite systemd installee, URL reellement transmise au sidecar). Toute
correction devra prouver qu'elle sait echouer : sentinelle arretee, l'ecran
doit dire "je ne sais pas", jamais "le poste est eteint".

Voisin du defaut corrige le 21/07 : la coquille jugeait la vivacite d'apres la
sentinelle alors qu'elle detenait la preuve directe (elle etait servie par le
poste). Meme inversion, consequence differente.

---

## Creation d'un projet : AUCUN geste dans l'interface

Constate par mesure le 2026-07-21 : zero occurrence de `project.create` dans
le code de l'ecran. La methode existe cote superviseur, mais elle n'est
atteignable que par appel RPC direct. Un utilisateur ne peut donc pas creer
de projet depuis Roster, quel que soit le chemin de clic - il n'y en a pas.

**FERMEE le 22/07 (ordre 1400), sur geste reel.** "+ Nouveau projet" dans la
colonne laterale, bloc PROJETS desormais TOUJOURS visible (la porte de
creation ne peut pas dependre de l'existence d'un projet - motif de l'ecran
2d). L'ADOPTION d'un existant = project.create avec depots lies : prouvee
sur un VRAI depot git cree en decor, son commit d'avant Roster lisible au
tableau de bord sans autre geste (vecteur projets-ui P0/P1).

**Defaut de cablage trouve par le vecteur et corrige** : dans un espace SANS
agent, l'ecran 2d recouvrait le tableau de bord d'un projet selectionne -
adopter un projet dans un espace vierge menait a un ecran inatteignable. La
selection d'un projet prime desormais sur 2d.

**Provenance "importee" (go Jarvis 22/07, additif)** : assets et decisions
portent une etiquette optionnelle "importee" (absent = natif, vrai pour tout
l'existant), posee par les gestes du tableau de bord, GROUPEE a part a
l'ecran ("Avant Roster (importe)"), jamais fondue dans le natif. Elle
SURVIT au rejeu (redemarrage + suppression du cache digest + regeneration),
mesure P4 et D11. Falsification : levier `import-etiquette-perdue` (cas
ETIQUETTE-IMPORT au catalogue) - 5 controles D11 et 5 controles UI
rougissent sous levier.

**decisions.jsonl avait un ecrivain et ZERO lecteur** (mesure du 22/07) : le
verbe project.decision consignait dans un fichier qu'aucun ecran ne lisait -
le geste aurait ete un vert sincere, invisible a jamais (miroir de la boucle
sourde des canaux). Le digest expose desormais `decisions`, le tableau de
bord les rend dans une section DISTINCTE des decisions d'approbation du hub
(deux natures, jamais fondues - exigence du go). Les gestes asset.attach et
decision existent (formulaires toujours presents, pas gates par l'existence
d'un premier element).

C'est le QUATRIEME cas du meme motif dans la seule journee du 21/07 : un
mecanisme complet et correct cote moteur, injoignable par un humain. Les
trois autres etaient l'import derriere un ecran inatteignable, le code
d'appairage affichable nulle part, et la saisie de ce code absente de l'ecran
qui la reclamait. "Verifie jusqu'au moteur" n'est pas "atteignable par
l'utilisateur", et c'est un ecart que les vecteurs ne voient jamais.

**Portee** : tant que ce geste manque, les projets - donc l'ecran de tableau
de bord et tout ce qui en depend - ne sont utilisables qu'en pilotant le
moteur a la main. Pour une application qui se veut cle en main, c'est un trou
de produit, pas un detail d'ergonomie.

**Consequence mesuree pour la recette du 21/07** : l'ecran projet n'a pas pu
etre exerce depuis le telephone. Et meme avec un projet cree par RPC, cinq de
ses six panneaux seraient restes vides - ordres, blocages, approbations,
assets et "ce qui est prevu" sont DEDUITS d'une activite d'agents qui n'a pas
eu lieu sur cet espace. Seule l'activite git d'un depot rattache se remplit
immediatement, parce qu'elle est lue en direct dans le depot.

---

## Mobile : pas de liste de projets, le 2e serait inatteignable

Constate par mesure le 2026-07-21, pendant la recette telephone.

La coquille mobile fait `const projet = projets[0]` : elle ouvre TOUJOURS le
premier projet, quel que soit leur nombre. Il n'existe aucun ecran de liste,
et aucun retour. Avec un seul projet le comportement parait naturel - c'est
ce que Matteo a constate, et il a eu raison de le trouver normal. Avec deux,
le second serait purement inatteignable depuis le telephone.

**Ce que ce defaut nous apprend sur notre facon de verifier** : ce n'est ni un
instrument faux, ni un decor de test different de la production, ni un verbe
manquant - c'est le CAS UNIQUE qui masque le manque. Tant qu'il n'y a qu'un
projet, qu'un appareil ou qu'un agent, l'absence de choix ne se voit pas.
Quatrieme visage du meme mal dans la meme journee, et le plus patient : il
attend le deuxieme.

**A faire avant qu'il y ait plusieurs projets**, sinon quelqu'un cherchera
pourquoi le sien "n'apparait pas" alors qu'il est simplement en deuxieme
position. Petit lot : liste de projets + navigation retour.

**FERMEE le 22/07 (ordre 1425), sur mesure a DEUX projets.** Ecran liste
(toujours la liste, meme a un seul projet - un raccourci "ouvrir direct si
unique" recreerait le cas unique dans le comportement), ouverture de chacun,
retour, et l'etat ouvert ne survit pas a son referent (projet supprime du
disque -> retour a la liste au rafraichissement, mesure M4). Garde 401
avant appairage re-mesuree, lecture seule intacte. Vecteur
verify/mobile-projets-ui.verif.mjs : vrai serveur mobile cable comme en
prod, vrai appairage moteur, DEUX projets par construction.

**Falsification par REJEU sur le code fautif** (pas de levier : la coquille
est une page statique servie, ROSTER_SABOTAGE n'y penetre pas, et le rejeu
sur le vrai defaut est plus fort qu'un sabotage synthetique) : sur la
coquille projets[0] remise en place, M1 rougit de facon attribuable. Le
rendu telephone REEL reste a re-exercer a la recette du soir (protocole
telephone).

---

## AUDIT DES VERBES (22/07) : 24 methodes sur 48 n'ont aucun appelant

**Pourquoi cet audit** : six fois en deux jours, le meme motif - le moteur
repond, l'ecran existe, et aucun geste ne declenche. Chaque cas a ete trouve
en recette, par hasard, un par un. On remplace le hasard par un inventaire.

**Methode, rejouable** : `node scripts/audit-verbes.mjs`. Il extrait la table
RPC de `supervisor.mjs`, balaie les sources d'interface (bureau `src/`,
mobile `sidecar/src/mobile/public/`) et croise. Il s'arrete net si zero
methode est extraite ou si AUCUNE methode n'a d'appelant : un rapport "tout
est mort" est bien plus probablement un instrument casse qu'une verite.

**Ce que l'inventaire pourrait rater, verifie a la main** : un appel dont le
nom de methode serait CALCULE n'apparaitrait dans aucune recherche
litterale. Le script signale ces sites ; les deux repere(s)
(`useRoster.ts:490`, `agentHost.ts:434`) sont les enveloppes generiques, et
tous leurs appelants passent une chaine litterale - qui est donc bien vue.
L'inventaire n'est pas trompe.

**Resultat : 24 atteignables, 24 sans appelant.** Le classement ci-dessous
est un jugement, pas une sortie de script.

### CANAUX : cables le 22/07, avec deux limites mesurees

Les gestes existent desormais (panneau `ChannelsPanel`, entree "Canaux" dans
la colonne laterale) : creer un canal Telegram, le demarrer, approuver une
conversation en attente, ajouter un approbateur, arreter. Vecteur
`verify/canaux-ui.verif.mjs` : le geste part de l'ECRAN, jamais du RPC, et la
verification se fait sur le DISQUE cote moteur.

**DISCORD : choix assume, HORS V1** (decision Matteo du 22/07,
`08-Decisions/2026-07-22-roster-discord-hors-v1.md`). Le module
`sidecar/src/discord/` reste dans le depot, teste a sec, mais il n'est
importe nulle part dans le superviseur et `createConnector` fabrique un slug
`tg:` en dur. L'ecran d'accueil ne cite donc plus que Telegram : il ne
promet plus ce qui n'existe pas.

**LIMITE 1 : FERMEE le 22/07 sur recette REELLE (ordre 1037,
@RosterExerciceBot)**. Le constat reste vrai (`getConnector` lit la table en
memoire, l'ecran dit "Canal non demarre" tant que rien ne tourne), mais les
gestes differes sont EXERCES en reel : vecteur verify/canaux-reel.verif.mjs,
vraie API Telegram, une vraie conversation humaine (message de Matteo au
bot). Tout part de l'ecran, l'etat est lu sur le disque derriere chaque
geste : creation avec le vrai jeton (fichier en 600, zero fuite DOM),
demarrage reel (la conversation arrive par la boucle), appairage approuve a
la souris (chats sur disque, premier appaire = approbateur proprietaire),
approver.add + list (disque et ecran), arret (rien detruit), relance
(appairage et approbateurs survivent, aucun re-appairage, aucun conflit 409
grace a l'abandon du long-poll en vol). Captures hors depot : l'identifiant
du chat de test est une donnee personnelle. Precondition du vecteur : une
conversation reelle dans la file du bot ; sans elle il ECHOUE en le disant,
il ne simule rien.

**Nuance de fenetre de mesure : LEVEE le 22/07 a 15h12.** Le rejeu complet
(B1-B7, 20 controles) a ete re-execute sur l'arbre final de la journee
(4bcb0de) avec un message frais de Matteo - tout vert, zero conflit 409 a la
relance. Le run vert et l'arbre arbitre sont desormais le meme. Reste la
contrainte operationnelle, toujours vraie : chaque run reel consomme la
conversation de test (offset Telegram), un rejeu futur exigera un nouveau
message humain.

**LIMITE 2 : FERMEE le 22/07 (ordre 1037)**. `channel.list` existe (lecture
seule du disque, etat demarre/non demarre, entree illisible SIGNALEE jamais
tue), et le panneau lit desormais cette liste : elle survit aux
redemarrages. Mesures : test-channel-list (rouge avant l'implementation -
methode inconnue - puis vert, y compris redemarrage moteur L3 et lecture
seule L6) ; vecteur canaux-ui C7 (redemarrage reel du moteur + rechargement
de page, le canal du disque reste a l'ecran), FALSIFIE par rejeu sur
l'ancien panneau : C7 rougit, le canal disparaissait.

**DEFAUT DECOUVERT ET CORRIGE au passage (exercice reel)** : la boucle de
poll du connecteur (`conn.start`) n'etait appelee NULLE PART. Un canal
demarre a l'ecran etait SOURD - "demarre" affiche, rien n'ecoute ; toutes
les verifications du 21/07 vivaient par le RPC `channel.poll` des harnais.
Corrige : `channel.start` arme la boucle reelle (cadence plancher, arret qui
coupe le long-poll en vol pour interdire le conflit 409 a la relance), les
harnais deterministes la coupent par l'interrupteur explicite
`ROSTER_CANAL_SANS_BOUCLE`. Vecteur test-channel-ecoute (rouge avant, vert
apres, re-rouge sous levier `canal-boucle-morte`), cas CANAL-ECOUTE au
catalogue de falsification. Le classement de `channel.poll` en "mecanique
interne (boucle du connecteur)" dans l'audit ci-dessous etait donc une
SUPPOSITION fausse au moment ou il a ete ecrit : la boucle existait, rien ne
la lancait.

**DEUXIEME DEFAUT DE CONTRAT trouve par l'exercice reel** : le panneau
lisait `en_attente` (tableau) la ou le moteur rend `pending` (objet indexe
par chat_id, forme assertee par test-telegram). Une conversation en attente
ne pouvait donc JAMAIS s'afficher a l'ecran. Meme famille que le bug
salaire du 16/07 : contrat imagine d'un cote du pont. Corrige, panneau
aligne sur la forme reelle.

**FUITE DE JETON TROUVEE ET CORRIGEE au passage** : sur un champ React
controle, la valeur est ecrite comme ATTRIBUT dans le DOM. Le champ
s'affichait vide, `inputValue` rendait bien la chaine vide, et le jeton du
bot restait pourtant en clair dans le balisage - visible dans l'inspecteur ou
dans tout ce qui serialise le DOM. Le champ est desormais NON CONTROLE : le
jeton n'entre jamais dans l'etat React, il est lu au moment du geste et
efface aussitot. C'est le vecteur qui l'a trouve, pas une relecture.

---

### Bugs - une fonction attendue, inatteignable (13, dont 6 canaux fermes le 22/07)

- `project.create` : deja au registre (voir sa ligne dediee).
- `channel.create`, `channel.pairing.list`, `channel.pairing.approve`,
  `channel.approver.add`, `channel.approver.list`, `channel.stop`.
  **Le plus grave du lot** : l'ecran de premier lancement PROMET "il peut
  etre joint depuis Telegram ou Discord", et aucun geste de l'interface ne
  permet de creer un canal, d'appairer une conversation ni de designer un
  approbateur.

  **LA PROMESSE TIENT depuis le 22/07 (ordre 1810)** : les gestes existaient
  (lot canaux), le PARCOURS manquait. Assistant lineaire 3 etapes (jeton
  avec lien BotFather, appairage avec nom du bot MESURE via channel.info -
  go Jarvis, {username, first_name} seulement, jamais le jeton -,
  approbateur), canal vivant au recap avec etat MESURE et interrupteur
  d'arret visible (demarrage automatique = decision Matteo). Declenchable
  depuis la promesse de l'accueil (le texte est devenu le geste) et
  relançable depuis le panneau canaux. ABANDON SANS ETAT FANTOME : quitter
  en cours de parcours arrete le canal demarre par le wizard (config
  conservee, visible "cree, non demarre"). Vecteur
  verify/onboarding-canal-ui.verif.mjs (mock, 16 controles) ;
  falsification : levier `wizard-etat-fantome` (channel.stop devient une
  facade) - E3 moteur et W5/W6 ecran rougissent, cas WIZARD-FANTOME au
  catalogue (40e). Recette au VRAI bot a faire apres l'arbitrage merge
  (message frais requis). `channel.start` n'est atteignable que par "reconnecter", sur
  un canal qui existe deja - donc cree hors interface. L'interface promet ce
  qu'elle ne permet pas d'obtenir. S'y ajoute une asymetrie : on peut
  relancer un canal, pas l'arreter.
- `ritual.create`, `ritual.list`, `ritual.due`, `ritual.run` : la
  fonctionnalite rituels est entiere cote moteur, testee, et TOTALEMENT
  absente de l'interface.

  **FERME le 22/07 (ordre 1340), sur geste reel.** Panneau Rituels dans la
  colonne laterale : creer (manuel = nominal ; programmation = option
  explicite ; automatisme JAMAIS par omission, l'ecran l'avertit), lister
  avec etat honnete (actif/INACTIF, dernier succes, retard via ritual.due),
  declencher avec le CHOIX DU MODE AU GESTE (rapide/complet, le cout du
  complet affiche au moment de choisir - arbitrage du 20/07 tenu). Vecteur
  verify/rituels-ui.verif.mjs, chaque geste prouve ecran vers disque.
  Falsification : levier `rituel-actif-par-omission` (nouveau) - R7 moteur
  rougit (cas RITUEL-ACTIF au catalogue) et U2 ecran rougit (disque ET
  affichage). Le panneau n'envoie `actif` QUE sur demande explicite : le
  defaut appartient au moteur, seule source de verite de la regle (une
  premiere version envoyait false explicite et rendait le levier aveugle -
  un controle qui ne peut pas rougir se corrige).

  **TROU DE CONTRAT trouve par le vecteur (U4 rouge) et corrige** : le RPC
  `ritual.create` ne transmettait PAS `actif` au moteur - demander
  l'automatisme etait impossible par le verbe, le moteur le supportait, le
  RPC l'amputait. Meme famille que pairing.list du matin : le contrat se
  verifie aux DEUX bouts, parametres compris.
- `project.asset.attach` : le tableau de bord AFFICHE les assets d'un projet
  (`digest.assets`) et offre leur apercu, mais rien ne permet d'en attacher
  un. On peut lire, pas alimenter. **FERME le 22/07 (ordre 1400)** :
  formulaire d'attache au tableau de bord, provenance importee optionnelle,
  vecteur projets-ui P2.
- `project.decision` : consigner une decision de projet, sans geste.
  **FERME le 22/07 (ordre 1400)** : formulaire au tableau de bord, et le
  fichier a enfin un LECTEUR (section Decisions de projet) - voir la ligne
  "Creation d'un projet" pour le detail decisions.jsonl.

### Choix assumes - ce ne sont pas des verbes d'ecran (9)

- `bus.publish`, `bus.subscribe`, `bus.unsubscribe`, `bus.ack` : la voie des
  AGENTS (outil MCP `roster-bus` expose dans `agent-child.mjs`), pas celle
  de l'utilisateur. Absents de l'interface a juste titre.
- `agent.observe` (singulier) : l'ecran utilise `agent.observe.all`.
- `project.assets` : redondant, le tableau de bord lit `digest.assets`.
- `approval.seed` : amorcage, voie moteur et tests.
- `channel.poll`, `approval.expire` : mecanique interne (boucle du
  connecteur, minuterie d'expiration).

### Ambigus - TRANCHES et FERMES le 22/07 (ordre 0950)

> REFROIDI le 04/09 (Option B, suppression de la surface Regles) : la regle durable
> a ete RETIREE de bout en bout - naissance scope:always (UI, Telegram, Discord) ET
> reprise (panneau Regles, RPC `approval.rules`/`approval.revoke`, magasin allowrules).
> Les lignes ci-dessous decrivent l'etat AVANT retrait et sont gardees comme trace.
> Le vecteur `verify/regles-ui.verif.mjs` cite plus bas n'existe plus ; le temoin courant
> est `sidecar/test-regle-durable-retiree.mjs` (aucune regle durable ne peut naitre,
> vert@branche / rouge@85a56ff). Decouplage mesure : `hub.request`, seul lecteur d'allowrules,
> n'etait appele que par la branche `approval-request` morte en `permissionMode:auto`.

- `approval.rules`, `approval.revoke`. Verification faite avant de crier au
  trou de securite : l'interface n'envoie QUE `scope: "once"`
  (`useRoster.ts:456`). Aucune regle durable ne peut donc naitre d'un geste
  utilisateur, et ne pas pouvoir les lister ni les revoquer est coherent
  AUJOURD'HUI. Cela devient un bug le jour ou l'ecran offrira "toujours
  autoriser". La question a trancher est donc produit, pas technique : veut-on
  offrir la regle durable - et alors ces deux verbes sont requis en meme
  temps - ou l'assumer comme non offerte ?

  **TRANCHE (ordre 0950 du 22/07)** : la regle durable est OFFERTE, et les
  trois verbes sont cables ENSEMBLE, comme exige ci-dessus : "Toujours
  autoriser" sur la demande, panneau Regles (liste, avec la mention qu'une
  regle n'expire pas), "Revoquer".

  **FERME SUR GESTE REEL, pas sur preuve moteur** : vecteur
  `verify/regles-ui.verif.mjs`, tout au clic depuis l'ecran, etat lu sur le
  DISQUE du moteur derriere chaque geste, et cessation d'EFFET prouvee par
  rejeu (la meme action est redemandee apres revocation, pas auto-approuvee).
  Falsifie sous `regle-revocation-de-facade` : les deux controles G4
  rougissent (disque ET rejeu), le reste tient. L'audit des verbes re-mesure
  donne 16 sans appelant (18 apres le lot canaux).

  **Decor du vecteur, dit honnetement** : l'agent tourne via l'enfant espion
  (`sidecar/test/spy-child.mjs`, aucun tour SDK, zero quota) et la demande
  est semee par le verbe moteur `approval.seed`. Ce vecteur juge les gestes
  de GOUVERNANCE de la regle ; l'arrivee d'une vraie demande depuis un vrai
  tour SDK est couverte ailleurs (relais d'approbation verifie en reel le
  21/07).

---

## Demande en attente sur agent ARRETE : aucun geste de decision a l'ecran

> REFROIDI le 04/09 : le vecteur `regles-ui` cite ici a ete supprime avec la surface
> Regles (Option B). Le COMPORTEMENT decrit - demande en file pour un agent arrete,
> l'ecran explique au lieu de taire - PERSISTE (la file once-approval est conservee),
> mais il n'est plus couvert par ce vecteur precis. A re-couvrir si la file once-approval
> redevient alimentee en production.

**Constate le 22/07** en montant le decor du vecteur regles-ui : une demande
en file pour un agent arrete affiche bien "Approbation requise" dans
l'en-tete de sa fenetre, mais la carte de decision (Autoriser / Toujours
autoriser / Refuser) ne se rend QUE dans la Conversation, qui ne se rend que
pour un agent qui tourne (`AgentPane.tsx` : un agent arrete affiche
StoppedState). La demande est donc visible mais INDECIDABLE depuis l'ecran,
jusqu'a son expiration.

**Pourquoi c'est un cas reel et pas un artefact de test** : la file
d'approbations est PERSISTEE et restauree au demarrage (`hub.restore()`
re-arme les demandes pending non expirees). Apres un redemarrage de Roster,
les agents sont arretes et toute demande restauree est exactement dans cet
etat. Un crash d'agent pendant une demande y mene aussi.

**Question produit ouverte, non tranchee ici** : que VAUT une decision sur
une demande dont l'agent est mort ? Le tour qui l'attendait n'existe plus ;
"toujours autoriser" garderait un sens (la regle sert les tours suivants),
"autoriser une fois" probablement aucun. Signale plutot qu'etendu en douce.

**TRANCHE le 22/07 (Matteo, 10h36, relaye par Jarvis) : choix assume V1.**
Aucun geste de decision sur un agent arrete, mais l'ecran l'EXPLIQUE au lieu
de le taire : "Une approbation est en attente pour cet agent. Elle ne peut
pas etre decidee tant qu'il est arrete : demarrez-le pour voir la demande et
trancher." Decider agent arrete (applique au redemarrage) part en backlog
V1.1 et n'est pas construit.

**FERME SUR MESURE** : vecteur regles-ui G2a - agent arrete + demande en
file, l'explication est affichee et AUCUN bouton de decision n'existe ; puis
G2b prouve la promesse de la phrase (Relancer depuis ce meme ecran mene a la
carte et a la decision). Cette ligne passe de "trou" a "choix assume V1
avec explication a l'ecran".

---

**Ce que cet audit ne dit PAS** : qu'un verbe atteignable fonctionne. Il
etablit qu'un appelant existe dans le code de l'interface, pas que le geste
aboutit - c'est la lecon du 21/07, et elle vaut aussi pour ce tableau. Les
24 "atteignables" n'ont pas ete exerces ici.

---

## Identifiant de modele nu et fenetre 1M : NON MESURE

**Affirme** : rien. Question ouverte, consignee pour ne pas s'evaporer.

**Constate (micro-lot selecteur, 22/07)** : le SDK resout l'alias "opus" vers
`claude-opus-4-8[1m]` (fenetre 1M), mais l'ecran persiste et transmet l'id
NU `claude-opus-4-8` - comportement identique a avant le lot (l'ancienne
table en dur portait deja l'id nu), donc rien de degrade, mais jamais mesure.

**La question** : une session lancee avec l'id nu obtient-elle la fenetre
1M, ou une fenetre standard ? La difference est reelle pour les taches
longues.

**Pour trancher, a bas cout** : `observability/state.mjs` capte `msg.model`
du message init d'une vraie session - comparer ce que le SDK rapporte pour
un agent configure `claude-opus-4-8` (id nu) vs l'alias suffixe. Un tour de
session suffit.

---

## Quatre sabotages declares n'exposent AUCUNE garantie

**Affirme** : rien de faux. C'est un angle mort, pas une erreur.

**Constate (runs de falsification du 22/07)** : la suite signale a chaque
run que `ritual-meuble`, `ritual-advance-anyway`, `ritual-melange` et
`flotte-sans-arret-ordonne` sont declares dans `SABOTAGES` sans qu'aucun
cas ne s'y expose. Quatre leviers existent donc pour casser des proprietes
qu'aucune garantie ne surveille.

**Pourquoi ce n'est pas un detail** : le rapport annonce "40 garanties,
toutes falsifiables". Vrai, et incomplet - il ne dit pas qu'il existe
quatre facons declarees de casser quelque chose que personne ne regarde.
Un lecteur presse en conclut que le perimetre sabotable est couvert.

**Pour trancher** : pour chacun des quatre, soit ecrire le cas qui s'y
expose (rituels et arret ordonne de la flotte ont tous deux des garanties
plausibles), soit retirer le sabotage s'il ne protege plus rien. Le
supprimer pour faire taire l'avertissement sans se poser la question
serait le pire des trois.

---

## Acces distant : `acces-sans-jeton-distant` - FERME le 23/07 ~06h09

**Statut : MESURE EN DISTANT REEL.** Ligne ouverte AVANT construction
(deliberement), fermee par une recette humaine sur la 5G de Matteo.

**La garantie visee** : une requete arrivant par le tailnet SANS jeton recoit
un 401. Tailscale transporte, Roster authentifie, aucune confiance accordee au
reseau.

**Ce qui a ete constate (recette 23/07 ~06h09)** : telephone de Matteo, `GET
http://100.74.235.36:8792/api/agents` sans jeton (via le lien "Verifier la
garde"), corps affiche a l'ecran :
`{"erreur":"appareil non appaire","note":"saisir le code affiche sur le poste
pour autoriser cet appareil"}` - match byte-pour-byte avec l'oracle headless.
Barre d'etat de la capture : 5G, AUCUNE icone wifi - le distant reel est
VERIFIE sur la capture, pas suppose. Ce n'est pas la liste des agents.

**Pourquoi ça ferme ce que le headless ne pouvait pas** : le paquet a traverse
la vraie chaine (5G, DERP Tailscale, NAT, pare-feu), et `remoteAddress` etait
une vraie IP tailnet 100.x - le signal de source que le headless ne peut pas
fabriquer (tout y vient de 127.0.0.1). Combine a A3-STRUCT (la garde de prod
ne lit aucun signal de source hors du bloc sabote), la classe "confiance au
tailnet" est fermee par construction ET confirmee end-to-end.

**Ce qui a rendu la mesure valide, et sans quoi elle ne valait rien** : le
wifi coupe, LU sur la capture. Wifi allume, Tailscale aurait pu etablir un
lien direct-local et le paquet n'aurait pas traverse la 5G - un LAN deguise.
Le bind tailnet-seul (le LAN ne joint pas 8792) est un renfort structurel,
mais le wifi-off restait requis et il a ete verifie.

---

## Les quatre gestes mobiles : la ROUTE est prouvee, le CABLAGE ne l'est pas

**STATUT (23/07, lot cablage-4-gestes)** : cablage PROUVE E2E par vecteur
AUTOMATISE reproductible (`sidecar/test-gestes-e2e.mjs`), vrai superviseur
subprocess (jamais de doublure), vraie route HTTP, effet SYSTEME observe.
Repartition assumee :
- **confort + approbation : effet-systeme reel en test:sec ROUTINE** (sans decor
  SDK). confort -> relecture disque de agent.json ; approbation -> hub audit
  "decided" pour l'approval_id EXACT seede (meme hub, via la vraie hub.request).
- **rallumer + eteindre, WIRING route->verbe en test:sec ROUTINE** (reponse
  synchrone depuis baseline stopped, non racy, non doublure).
- **rallumer + eteindre, EFFET-PROCESS en test:full** (child reel ne/tue,
  filiation /proc, kill ESRCH), DECOR-GATE (auth SDK).
Falsifiable par inversion : sabotages `geste-eteindre-rallumer-croises` (un
levier, rallumer ET eteindre rougissent - le danger nomme le 22/07),
`geste-confort-noop`, `geste-approbation-hors-hub` (approval_id laisse pending).
Enregistres dans test-falsification.mjs (GESTE-CROISE/CONFORT/APPRO).

Trois LIMITES connues nees du lot (ci-dessous, apres le corps historique). Cette
ligne reste comme trace de methode - le trou de doublure est ferme.

**Affirme** : rien de faux. MOB-CLOTURE et MOB-AGIR disent vrai sur ce
qu'elles couvrent. C'est leur perimetre qui est plus etroit qu'il n'en a
l'air.

**Constate (22/07)** : `test-mobile-cloture.mjs` construit le serveur avec des
DOUBLURES pour les quatre gestes - `eteindreAgent: (slug) => ({eteint: slug})`
et compagnie. Le vrai cablage, ecrit dans `supervisor.mjs`
(`eteindreAgent: (slug) => stopAgent(slug)`, `reglerConfortAgent -> majAgent`,
`deciderApprobation -> hub.decide` avec `by: "mobile"`), n'est exerce par
AUCUN test : verifie par recherche, ces noms n'apparaissent que dans le
fichier de test et dans le superviseur.

Donc ce qui est prouve : la route refuse un jeton de lecture, impose
l'origine, filtre les champs, et appelle bien SA DEPENDANCE. Ce qui ne l'est
pas : que cette dependance soit le verbe attendu, ni qu'elle fasse ce que son
nom promet. Un `eteindreAgent` cable par erreur sur `startAgent` passerait
toutes les garanties actuelles.

**Pourquoi ce n'est pas un detail** : c'est exactement le defaut trouve une
heure plus tot, un cran plus haut. `/api/agent/confort` deleguait sa garantie
a son appelant ; on l'a corrige en faisant filtrer la route elle-meme. Mais la
SUITE, elle, delegue toujours sa confiance a ses doublures. **Un test dont le
vert depend de la fidelite de sa doublure ne mesure que sa doublure.** Le banc
d'essai a remplace le systeme, et il l'a fait proprement, en vert.

**Pour trancher** : un vecteur qui demarre un vrai superviseur, allume la vue
mobile, appaire un appareil, lui accorde le droit d'agir, et verifie qu'un
POST sur `/api/agent/eteindre` fait REELLEMENT tomber le process de l'agent -
constat sur le systeme, pas sur une reponse HTTP. Falsifiable en inversant le
cablage des deux gestes : le test doit rougir.

**En attendant** : ne pas ecrire que les quatre gestes sont verifies. La
formulation exacte est "les routes des quatre gestes sont verifiees ; leur
raccordement aux verbes du bureau ne l'est pas".

**Point de donnee E2E (recette 5G 23/07)** : UN geste, `rallumer`, a ete
exerce de bout en bout par un vrai geste utilisateur - tap sur le telephone de
Matteo (5G) -> serveur mobile tailnet -> `startAgent(demo)` -> agent-child.mjs
spawn (pid 104603, parent = le supervisor de recette) -> claude SDK spawn.
Verifie cote SYSTEME (ps, filiation), pas a l'ecran. Le fil route -> moteur
EXISTE et fonctionne pour ce geste.

Ce point de donnee NE FERME PAS cette ligne : c'est un geste (rallumer), par
recette MANUELLE. La ligne demande des vecteurs AUTOMATISES pour les QUATRE
gestes (eteindre, rallumer, confort, approbation), rejoues a chaque run. Un
geste manuel prouve que le fil existe une fois ; il ne remplace pas le harnais
qui l'exerce a chaque fois. Ce harnais existe desormais (lot 23/07), voir le
STATUT en tete de section.

### Limite 1 - wiring rallumer/eteindre : attrape l'INVERSION, pas le NO-OP

Le check wiring (test:sec, routine) lit la REPONSE SYNCHRONE d'un POST depuis un
baseline stopped. Il attrape l'INVERSION (croise : eteindre -> "starting" au lieu
de "stopped"). Il n'attrape PAS un no-op : un eteindre-no-op sur un agent stopped
rend "stopped", identique au correct ; un rallumer-no-op qui ne forke rien rend
"stopped"/pid null -> confondu avec le croise cote lecture, mais surtout le no-op
lui-meme n'a pas de sabotage dedie. Le no-op de rallumer/eteindre est couvert par
l'EFFET-PROCESS en test:full (le vrai child survit a un eteindre-no-op / ne nait
pas sur un rallumer-no-op). Jeu de sabotages du lot = croise + confort-noop +
approbation-hors-hub ; le croise est le danger principal (nomme le 22/07).

### Limite 2 - effet-process : DECISION prouvee, DETECTION reelle non testable ici

L'effet-process (child reel) depend de l'auth SDK abonnement = un DECOR. Deux
proprietes du garde-fou, de statut different :
- **DECISION/sortie** ("detection=absent -> emettre NON MESURE, jamais vert") :
  PROUVEE par le sabotage `force-decor-absent` (force la detection a absent,
  assert que la sortie est NON MESURE, jamais compte pass). Forcer -> NON MESURE
  est honnete (la sortie est vraie pour l'entree forcee).
- **DETECTION reelle** (une vraie auth-absence est bien detectee) : exercee
  seulement en headless/cron reel SANS auth. NON reproductible sur poste (creds a
  chemin absolu, robustes : HOME/session-vars strippes n'y changent rien ;
  desactiver les creds live casserait tout le systeme partage). LIMITE CONNUE.
  MITIGATION structurelle : la detection N'EST PAS un proxy, c'est le CHILD
  lui-meme - il persiste SSI sa vraie session SDK s'etablit (agent-child.mjs:386
  exit(1) sur echec). Detection et auth-du-child ne peuvent pas diverger : un
  seul objet, pas deux lectures. Le trou "detection buggee qui contredit le
  child" n'existe donc pas par construction.
- NON MESURE n'est LEGITIME que si le fork a eu lieu (pid assigne = wiring
  confirme) PUIS le child meurt. "Pas de fork" -> wiring ROUGE + effet-process
  SAUTE, jamais NON MESURE : un wiring casse ne peut pas se cacher sous le gris.

### Limite 3 - accounting du levier a sortie non-rouge

`force-decor-absent` a une sortie ATTENDUE non-rouge (NON MESURE), il n'est donc
pas une entree du harnais falsify (qui attend un rouge). Le harnais le liste dans
une categorie DISTINCTE ("sortie non-rouge, teste par l'assertion d'un test"),
jamais confondu avec les vrais orphelins ritual-* (leviers declares sans garantie
exposee = dette). Utilise, succes non-rouge - pas "non utilise".

---

## Mobile : l'ecran Agents ment sur l'etat (contrat `running` vs `status`)

**GRAVE. Triple-confirme** (lecture code + grep independant Jarvis + terrain
5G Matteo, 23/07).

**Constate** : l'API `/api/agents` (via `agentStatus`) emet un champ `status`
(starting / idle / stopped) et AUCUN champ `running` (grep : 0 occurrence).
L'UI mobile (index.html, ecran Agents) lit `a.running` pour l'affichage, le
libelle du bouton et le geste. `a.running` est donc TOUJOURS `undefined` ->
falsy -> l'ecran affiche TOUJOURS "arrete" + bouton "Rallumer", quel que soit
l'etat reel de l'agent.

**Consequence REELLE (severite corrigee a la baisse le 23/07)** : un agent qui
TOURNE est indistinguable a l'ecran d'un agent arrete. CONFUSION utilisateur -
l'humain ne peut pas savoir si l'agent tourne, le bouton dit toujours
"Rallumer". Aucun refresh ne le corrige : le champ n'existe pas, ce n'est PAS
un lag.

**Ce qui N'EST PAS un danger, contrairement a un premier jet** : le
multi-spawn N'est PAS atteignable. `startAgent` (supervisor.mjs:811) garde :
`if (existing && existing.status !== "stopped") return agentStatus(slug)` -
un re-tap sur un agent non-stopped retourne l'existant, sans fork. Et la garde
est ATOMIQUE : `startAgent` est synchrone de `registry.get` (810) a
`registry.set` (839), avec un `fork()` synchrone entre les deux, AUCUN await -
donc pas de fenetre TOCTOU, deux taps quasi-simultanes ne forkent pas deux
fois. La barriere anti-degat existe deja au SERVEUR ; l'UI cassee cree de la
confusion, pas un dommage. (J'avais ecrit "multi-spawn atteignable" - c'etait
une surestimation, corrigee apres lecture de la garde. Escalader un danger
sans verifier la garde serveur est le meme defaut, dans l'autre sens, que
rassurer sans preuve.)

C'est le motif "cabler un contrat : matcher l'enum aux DEUX bouts" - le
producteur emet `status`, le consommateur MOBILE lit `running`, ça tombe en
silence sur le fallback falsy. Le bureau, lui, lit `status` correctement
(AgentPane, Sidebar, StatusBar) : le mobile est le SEUL outlier, donc le fix
aligne le mobile sur le producteur, il ne touche pas au bureau.

**Pour trancher** :
1. PRIORITE - aligner le champ : l'UI mobile lit `status` (comme le bureau et
   le producteur), pas `running`. Grep fait : le bureau consomme deja `status`
   correctement, le mobile est le seul outlier -> le fix ne touche que le
   mobile. Un VECTEUR qui matche l'enum producteur/consommateur, sinon ça
   re-derive. C'est ça qui fait que l'ecran dit la VERITE.
2. CONFORT (pas securite) - retour synchrone au tap : le bouton passe
   "demarrage..." immediatement au lieu d'attendre le poll. Ce n'est PAS une
   barriere anti-degat (la garde serveur en est une), c'est du confort : eviter
   le tap frustre et le doute. A ne pas confondre avec le point 1, qui lui est
   correctif.

---

## Mobile : zero projet rend l'ecran Agents INATTEIGNABLE

**Constate (recette 23/07)** : l'ecran Agents est atteint via un bouton
"Agents" qui vit dans `ecranListeProjets`. Or `rafraichir()` court-circuite sur
`if (projets.length === 0) { "aucun projet"; return }` AVANT de rendre
`ecranListeProjets`. Donc avec zero projet, le bouton "Agents" n'est jamais
rendu, et l'ecran Agents (le seul chemin vers les quatre gestes) est
inatteignable. Matteo, appaire, a vu "aucun projet" et n'a rien pu faire
jusqu'a ce que je seede un projet.

Distinct de la ligne "pas de liste de projets" plus haut (celle-la : le 2e
projet inatteignable). Ici : zero projet -> tout l'ecran Agents inatteignable.

**Pour trancher** : le bouton "Agents" (ou la nav vers les agents) doit etre
atteignable independamment du nombre de projets - un ecran d'accueil qui offre
"Projets" ET "Agents" cote a cote, pas "Agents" cache derriere une liste de
projets non vide.

---

## Style : un tiret cadratin dans la notice mobile (regle 11)

**Mineur, backlog.** La notice "Lecture seule" de l'ecran Agents contient
"depuis le bureau — l'autorisation" - un cadratin, interdit par la regle 11
(style sobre). A remplacer par un tiret simple ou une virgule quand je
repasserai sur ce texte (le fix contrat touche justement ce fichier).

---

## Outillage : le garde-fou dirty-tree ne protege qu'au DEMARRAGE du run

**Constate (23/07, 2e occurrence du motif du 20/07)** : la suite de
falsification verifie l'arbre propre au DEMARRAGE, puis relit les sources a
chaque cas. J'ai lance un run sur a89f75d (arbre propre) puis commite trois
fois PENDANT qu'il tournait -> le run a mesure un arbre MOUVANT, attribuable a
aucun commit. Le garde-fou n'a rien vu : il ne verifie qu'au depart.

Verifier au seul demarrage, c'est un etat qui ne survit pas a l'evenement
qu'il decrit. **Pour trancher** : le run de VERDICT tourne dans un WORKTREE
FIGE (aucun commit du repo vivant ne peut fuir dedans - parade structurelle
deja utilisee le 22/07), OU le garde-fou re-verifie le SHA/l'arbre pendant le
run et AVORTE si une source bouge. La discipline "je ne commite rien pendant"
est un garde-fou dans la tete, pas dans la structure - a remplacer par l'un des
deux.

---

## Acces distant : deux signaux de source, deux preuves qui ne se recouvrent pas

**Affirme** : la garde 401 tient contre une source tailnet. VRAI, mais par
deux moyens distincts qu'il ne faut pas confondre en un seul.

**Constate (23/07, volet A)** - TROIS choses distinctes, que je separe parce
que les confondre m'a deja fait surdire une fois (voir plus bas) :

1. **Absence par CONSTRUCTION (A3-STRUCT, structurel).** server.mjs lit deux
   signaux de source (x-forwarded-for + remoteAddress) - ne PAS pretendre
   "aucun". Mais ces deux lectures sont TOUTES dans `estSourceTailnet`, dont
   l'unique site d'appel est garde par `sabotaged("tailnet-trusted-as-auth")
   &&` en court-circuit. En prod, l'appel n'est jamais evalue : aucun signal
   de source n'influence aucune decision. C'est ceci - et non la 5G - qui
   ferme la classe "confiance au remoteAddress" en prod. Prouve par le code,
   test debout qui rougit si un second appel apparait.

2. **Falsifiabilite du comportement (headless, signal XFF).** Le sabotage
   `tailnet-trusted-as-auth` injecte le raccourci ; le harnais envoie un XFF
   tailnet (fabrique 100.64.0.1 ET reel 100.76.18.6 = le tel de Matteo) sans
   jeton -> normal 401, sabote 200. Prouve que le test SAIT attraper une
   confiance au tailnet, sur le signal que le headless peut atteindre.

3. **Outcome END-TO-END sur le vrai chemin (tap 2, 5G).** Ce que le tap 2
   prouve n'est PAS "la couverture du signal remoteAddress" (ça, c'est le
   point 1, structurel). C'est que la CHAINE DE TRANSPORT complete - pare-feu
   Windows, NAT, DERP Tailscale, 5G - ne casse pas la garde : un appareil
   reel, source tailnet reelle, sans jeton -> 401 constate a l'ecran. Deux
   choses distinctes ; ne pas les faire dire la meme chose.

**Pourquoi les trois** : le point 1 ferme la classe en prod, le point 2 rend
la garantie falsifiable, le point 3 confirme que rien dans la chaine reelle ne
contredit le point 1. La ligne `acces-sans-jeton-distant` se ferme sur le tap
2 (outcome end-to-end), le point 1 etant deja acquis par construction.

---

## Acces distant : auto-reprise du bind tailnet au boot - HORS V1

**Affirme** : rien. Perimetre volontairement exclu, note ici pour ne pas
l'oublier.

**Decision (23/07)** : le bind sur l'IP tailnet est une action EXPLICITE par
session, jamais un defaut au demarrage de Roster - coherent avec la doctrine
"l'exposition est un choix, jamais un defaut permissif". La detection gate le
bind (on ne lie jamais a une adresse absente).

**Consequence non couverte** : apres un reboot, la vue mobile ne se rebinde
PAS automatiquement sur le tailnet, meme si elle etait exposee avant. La faire
reprendre proprement demande de re-detecter au boot et de ne binder que si up
- faisable, mais c'est du cycle de vie a concevoir, pas a improviser. Tant que
ce n'est pas fait, l'acces distant se re-arme a la main apres chaque
redemarrage.

---

## Octroi du droit d'AGIR : le verbe existe, le geste bureau non

**Affirme** : rien de faux. Le verbe `mobile.agir.accorder` est reel et teste
(test-mobile-cloture C6 : LIRE ne peut pas agir, droit borne par expiration ET
revocation). C'est le DECLENCHEUR utilisateur qui manque.

**Constate (23/07)** : grep du frontend -> aucun composant bureau n'appelle
`mobile.agir.accorder`. Le verbe est joignable par RPC, mais aucun BOUTON ne
le declenche. Meme motif que le cablage des quatre gestes : le moteur repond,
l'utilisateur ne peut pas declencher.

**Consequence sur la recette 5G** : le tap 3b (Matteo re-tape Eteindre apres
octroi du droit d'agir) exerce le vrai verbe, mais DECLENCHE EN CLI (fichier-
signal du harnais de recette), pas par un geste bureau. Il prouve donc que le
verbe fonctionne de bout en bout sur le vrai chemin ; il NE prouve PAS qu'un
humain peut accorder le droit d'agir depuis le bureau. Le tap 3a, lui (refus
d'un appareil LIRE-seul), est une garantie complete : il ne depend d'aucun
geste manquant.

**Pour trancher** : un bouton bureau "autoriser cet appareil a agir
(N heures)" qui appelle `mobile.agir.accorder`, et son pendant "retirer".
Ferme aussi, au passage, la moitie de la frontiere qui n'a pas de geste :
aujourd'hui on peut LIRE et, une fois autorise, AGIR - mais autoriser lui-meme
n'a pas d'interface.

---

## Dette de contrat : `status` est des litteraux epars, pas un enum partage

**STATUT : RESOLUE le 23/07 par le lot enum-status.** `status` est desormais un
ENUM source-unique (`src/lib/status-agent.mjs` + `.d.mts`), importe par le
producteur (supervisor.mjs, 22 litteraux -> STATUS.*), le mobile (import ES de
`/status-agent.mjs`) et le bureau (type derive du .d.mts, exhaustivite tsc). Le
desaccord est ferme PAR CONSTRUCTION (un seul fichier), plus rattrape par grep.
Prouve par `sidecar/test-status-enum.mjs`, falsifiable des deux cotes (leviers
STATUS-A/STATUS-B/STATUS-DTS dans test-falsification.mjs) + rejeu sur le vrai
`a.running` d'avant 3cb13ad. Cette ligne reste ici comme trace de methode. Deux
LIMITES connues sont nees du lot, ci-dessous - elles ne disparaissent pas parce
que le gros de la dette est ferme.

**Constate (23/07, apres le fix du contrat mobile)** : le fix aligne le mobile
sur `status` et MOB8 matche l'enum producteur/consommateur - mais il le fait en
GREPANT les litteraux `status = "..."` dans supervisor.mjs. C'est robuste
aujourd'hui, fragile demain : si le producteur set un status via une variable,
ou en ajoute un dans un fichier que le grep ne couvre pas, le vecteur le rate.

**La vraie robustesse** (direction "barre de confiance", PAS ce hotfix) :
`status` devient un ENUM defini en UN endroit source-unique, importe par le
producteur (supervisor), les consommateurs (bureau + mobile) ET le vecteur.
Alors le desaccord de contrat devient impossible PAR CONSTRUCTION, au lieu
d'etre rattrape par grep. Le fix actuel corrige le symptome (mobile lisait un
champ inexistant) ; le durcissement du contrat en enum partage ferme la classe.

Vaut au-dela de `status` : c'est le motif general des contrats UI/serveur - un
enum partage source-unique plutot que des chaines dupliquees aux deux bouts.

---

## Limite du scan sens-B de test-status-enum.mjs (index.html)

**Affirme** : que le mobile ne lit aucun litteral de statut ni `.running`.

**Fonde par** : DEUX choses de force inegale. (1) L'invariant RUNTIME
`handled(mobile) == vocabulaire` (PART1) - garantie forte, prouvee des deux
cotes. (2) Un SCAN de source (PART3) qui, sur index.html prive de commentaires,
flague `.running` et tout litteral de statut en code. Le scan est la CEINTURE,
pas la garantie.

**Limite connue du scan** : heuristique. Il attrape les litteraux DIRECTS
(`"idle"`, `a.running`) et c'est ce qui rejouait rouge sur le vrai defaut
historique. Il NE detecte PAS un status construit dynamiquement (concatenation,
variable intermediaire, clef calculee). Un consommateur qui ferait
`etat[prefixe + "topped"]` echapperait au scan - mais pas a l'invariant runtime
de PART1, qui reste la garantie forte.

**Pour trancher (si un jour ça compte)** : l'invariant runtime couvre deja le
cas ; le scan n'a de valeur qu'en anti-backslide lisible. Aucune action tant
qu'aucun status dynamique n'apparait.

---

## Limite du parse .d.mts <-> .mjs (drift de type)

**Affirme** : que l'union litterale `AgentState` du `.d.mts` == les valeurs
runtime de `STATUS` (.mjs).

**Fonde par** : un parse par REGEX du texte du type (`export type AgentState =
"..." | ...;`), compare aux valeurs runtime. Falsifie par le levier
`status-dts-drift`.

**Limite connue** : meme famille heuristique que le scan. Le parse attrape une
union litterale mal alignee (valeur en trop / en moins). Il NE suit PAS une
acrobatie de type : union construite par `typeof`, importee d'ailleurs,
conditionnelle, ou un `AgentState` re-derive. Le .d.mts actuel est une union
litterale plate, donc le parse est exact AUJOURD'HUI ; il perdrait sa prise si
quelqu'un rendait le type "malin".

**Pour trancher** : garder le .d.mts en union litterale plate (c'est le point) ;
si le type devient construit, remplacer le parse par une extraction via l'API
TypeScript. Aucune action tant que l'union reste plate.

---

## Quand `shared/` vaudra le detour (note de conception, pas une dette)

Le contrat de statut vit dans `src/lib/` (patron hostReason : browser-safe,
importe par les deux arbres). Choix delibere : pour UN enum, `src/lib/` suffit
et evite un dossier de plus. Le jour ou la surface de contrat partage grandit
(2e, 3e enum, ou un module de contrat non lie a l'UI), un dossier `shared/`
neutre - hors `src/` ET hors `sidecar/` - vaudra le detour, pour ne pas faire
croire que ces contrats "appartiennent" au bureau. Bascule mecanique le moment
venu (deplacer + reajuster 3 imports), pas une reecriture.

---

## Pont D3 : l'absorption Sens 2 des MCP herites - NON PROUVABLE E2E (flaky)

**Affirme** : `baseline.mcp` absorbe les MCP user-level herites (via
`system/init`) pour qu'un vrai agent ne faux-rougisse pas sur eux (D3 volet
Sens 2 "surface non declaree").

**Fonde par** : la LOGIQUE est prouvee A SEC (test-reconciliation D3-(i)/(ii)/
(iii)) : un MCP dans `baseline.mcp` -> Sens 2 match ; mcp-mort declare -> Sens 1
rougit meme sans baseline ; baseline absente -> Sens 2 NON MESURE, Sens 1 encore
mesure. Le mecanisme est sain. Ce qui N'EST PAS prouve : l'absorption e2e sur
session reelle.

**Pourquoi ce n'est pas prouvable e2e** : sonde du 23/07 (2 passes) - le set MCP
herite dans `system/init` est NON DETERMINISTE (15 a un run, 0 a cinq montages
d'un autre run, MEME config). Les connecteurs natifs ambiants de la session hote
fuitent selon le timing. La baseline et l'agent echantillonnent ce set flaky
INDEPENDAMMENT -> l'absorb n'est pas demontrable de facon reproductible. L'e2e la
marque NON MESURE quand l'env n'herite pas ce run-la (jamais faux vert, jamais
FAIL flaky). `mcpServerStatus()` (source "settled") plante `ProcessTransport is
not ready for writing`.

**Pour trancher** : un heritage MCP STABLE. Soit une prod propre (0 herite -> D3
strict fiable, rien a absorber), soit de vrais MCP par agent injectes
PROGRAMMATIQUEMENT (vision Matteo) - set deterministe, `baseline.mcp` l'absorbe
et l'e2e le prouve. Alternative : trouver une source "settled" fiable du set MCP
(mcpServerStatus reparee, ou lecture de la config disque).

**En attendant** : ne PAS presenter l'absorb Sens 2 comme "verifie e2e".
Formulation : "logique prouvee a sec ; absorb e2e NON MESURE tant que l'heritage
est flaky (artefact dev) ; prod propre = 0 herite". Detail : docs/CONTRACT-
reconciliation.md section "Residu assume". Le split circonscrit le residu :
Sens 1 (declare mort, roster-bus) reste deterministe et fiable.

**MAJ isolation MCP (24/07) - LE DIAGNOSTIC "FLAKY" ETAIT UNE ERREUR
D'INSTRUMENT** : l'heritage ambiant n'est pas non deterministe. Le CLI declare
lui-meme `[MCP] claude.ai connectors running fully async (nonblocking)` : la
DECISION d'aller chercher les connecteurs est deterministe (et journalisee :
`[claudeai-mcp] Fetched N servers` ou `Disabled via <raison>`), mais leur
branchement est une COURSE avec l'emission de `system/init`. Les "15 a un run, 0
a cinq montages" mesuraient qui gagnait la course, pas ce que la session
heritait. **Consequence a retenir au-dela de ce lot** : compter les MCP dans
`system/init` n'est fiable dans AUCUN sens - un agent non isole peut afficher 0
ambiant a l'init et heriter 300 ms plus tard. Toute mesure d'heritage doit lire
le verdict du CLI (journal de debug), pas le comptage. La parade union+flag
reste en place (defense en profondeur) ; l'isolation, elle, supprime la source :
en monde isole, l'ambiant vaut 0 par decision, plus par chance. Detail et
mesures : docs/CONCEPTION-isolation-mcp.md section PHASE 2.

**MESURE du 24/07 - le pont peut mentir dans le sens RASSURANT (3 montages,
sans isolation, session tenue ouverte 25 s apres l'init)** :

| montage | ambiant dans `system/init` | ambiant REELLEMENT connecte |
|---|---|---|
| 1 | 14 (`pending` / `needs-auth`) | 8 |
| 2 | **0** | **8** |
| 3 | **0** | **8** |

Deux montages sur trois affichent ZERO connecteur ambiant a l'init alors que
HUIT se connectent vraiment dans la meme session (`Successfully connected
(transport: claudeai-proxy)`). Et quand l'init en montre 14, aucun n'y est
`connected` - le cliche de l'init ne reflete l'etat final dans AUCUN des cas.

Ce n'est donc plus une deduction : un agent non isole peut etre affiche "0
herite" pendant que huit serveurs tournent dans sa session. La lecture d'heritage
fondee sur `system/init` peut donc rassurer a tort - ce qui est plus grave qu'un
faux rouge, puisqu'un vert ne se rouvre pas. Le lot isolation supprime la source
du probleme pour les agents Roster ; il ne repare PAS l'instrument du pont, qui
lit toujours l'init. Correctif a dispatcher a part (arbitrage Jarvis, 24/07).

**MAJ finding #2 (23/07)** : la parade au MUR de faux-rouges est livree - double
capture + UNION (absorbe) + flag d'instabilite (mcp_stable=false -> Sens 2 GRIS
non-mesure, jamais rouge sur l'ambiant). Prouve DETERMINISTIQUEMENT (levier
pont-baseline-instable + vecteurs D3-(iv)/FUSION + e2e sous levier). RESIDU
RESTANT, non mesure : si les DEUX captures s'accordent faussement (ex 0) et que
l'agent voit un set different (ex 14), Sens 2 pourrait rougir (low prob, baseline
et agent montent identiquement, non elimine). Formulation : "faux-rouge Sens 2
tres improbable, non elimine ; 3e capture de confirmation = option non prise".

---

## Memoire d'agent : l'INDEX est injecte, le RAPPEL CONTEXTUEL ne l'est pas

**Livre le 23/07** : un agent importe demarre avec sa memoire ACTIVE. L'index
`MEMORY.md` est injecte au prompt systeme a chaque session, et les notes sont
sur son disque. Prouve a sec (`test-memoire-injection.mjs`) et sur session
reelle (`test-memoire-e2e.mjs` : l'agent restitue un jeton aleatoire qui ne
vit que dans sa memoire importee, et ne le peut plus sous
`memoire-non-injectee`, fichiers toujours en place).

**Ce qui N'ETAIT PAS livre, et qui l'est depuis le 24/07** : le rappel
CONTEXTUEL. Le harnais Claude Code remonte la note pertinente en cours de
session, au moment ou elle s'applique ; Roster ne le faisait pas. Un agent
importe SAVAIT qu'une note existe et pouvait l'ouvrir, sans jamais la recevoir
au bon moment.

C'est l'objet du lot rappel contextuel (`sidecar/src/memory/rappel.mjs`, hook
`UserPromptSubmit`). **Cette limite ne doit donc plus etre citee au present** :
la formulation "le rappel contextuel n'est pas reproduit" est PERIMEE. Ses
residus propres sont plus bas, section "Rappel contextuel".

**Formulation a employer** : "memoire procedurale active par l'index au
demarrage, et par un rappel lexical de la note pertinente a chaque tour". NE
PAS ecrire "meme memoire que dans Claude Code" - le mecanisme de selection est
different et ses limites sont declarees a part.

**Second residu, mineur** : l'encodage des chemins `~/.claude/projects/` est
mesure (tout non-alphanumerique -> `-`, verifie sur 8 dossiers reels, et aucun
des 593 dossiers presents ne contient `_` ni `.`). Il n'est pas documente par
l'editeur : s'il change, la parade est qu'un chemin non existant n'est jamais
retenu - la memoire manquante se voit alors dans le rapport d'import, elle ne
se fabrique pas.

**MAJ 24/07 - trois crans du meme defaut, fermes ; ce qui reste ouvert.**

Ferme : (1) les SOUS-MAGASINS de `memory/` sont nommes dans le bloc injecte
avec leur propre index (le `memory/projet/` que l'import depose n'etait pas
annonce : memoire presente et inconnue) ; (2) les magasins harnais des
SOUS-PROJETS de la source sont enumeres et declares NON REPRIS dans le rapport
(mesure sur `~/projets` : 9 magasins, 62 notes, sortis du rapport sans un mot
jusque-la) ; (3) le cote sabote de l'e2e exige une reponse SUBSTANTIELLE, pas
seulement l'absence du jeton. Leviers : `memoire-sous-magasins-muets`,
`import-sous-magasins-muets`.

Restent non couverts :

- **Profondeur des sous-magasins nommes : UN niveau.** Les enfants directs de
  `memory/` sont nommes ; leurs notes sont comptees recursivement. Un magasin
  enterre plus bas (`memory/a/b/`) est donc compte dans `a` SANS etre nomme.
  C'est la profondeur que l'import produit aujourd'hui. Formulation : "les
  sous-magasins deposes par l'import sont annonces", pas "tout magasin, a
  toute profondeur".
- **Chemin de travail d'un magasin non repris : peut rester NON CONFIRME.**
  L'encodage du harnais est a sens unique. La resolution descend l'arbre reel
  en re-encodant les noms, donc elle ne devine pas ; quand rien ne repond, le
  magasin est declare quand meme avec la mention. Mesure du 24/07 : 9/9
  confirmes sur `~/projets`. Un magasin dont le dossier a ete renomme ou
  supprime sera declare sans chemin - c'est voulu, il vaut mieux qu'il se voie.
- **Le cote sabote de l'e2e attend le mot `INCONNU`**, que le prompt demande
  explicitement. Si le modele formule autrement son ignorance, le vecteur
  ROUGIT alors que l'injection a bien saute (faux rouge possible, non
  elimine). C'est l'inverse du risque qu'on a supprime (un faux VERT sur une
  panne muette), et c'est le sens choisi : un faux rouge se relit, un faux
  vert ne se rouvre jamais. Une reponse vide reste NON MESURE.

---

## Rappel contextuel : ce qu'il rappelle, et ce qu'il peut AMPUTER

**Livre le 24/07** (lot 1 sur 2). A chaque tour, le hook `UserPromptSubmit`
selectionne la note pertinente dans la memoire de l'agent et la pose en
`additionalContext`. Declenchement MESURE, pas suppose : sonde
`sidecar/probe-rappel-s1.mjs`, session SDK reelle a entree streamee, un appel
par tour, le champ `prompt` porte le texte du tour y compris de forme BUS, et
le contenu rendu parvient au modele.

Prouve a sec (`test-rappel.mjs`, 32 controles, rouge sous chacun des six
leviers) ET sur session reelle (`test-rappel-e2e.mjs`, 8 controles) : mis dans
la SITUATION sans qu'on lui nomme la note, l'agent applique une regle dont le
code ne vit QUE dans le corps d'une note ; sous `rappel-non-injecte`, meme
disque, il ne le peut plus et declare son ignorance.

### RESIDU MESURE : `additionalContext` PERSISTE dans l'historique

**Observation faite deux fois, sur deux runs independants (24/07).** Un second
jeton de la meme note, JAMAIS prononce par l'agent avant, a ete restitue au
tour 3 alors que l'anti-repetition retenait la note - donc sans aucune
injection fraiche. Le bloc pose au tour 1 etait encore dans le contexte.

Le protocole ecarte la confusion evidente : interroger sur le PREMIER jeton
n'aurait rien prouve, l'agent l'ayant prononce au tour 1 (on aurait mesure
l'historique de conversation). Le vecteur refuse d'ailleurs de conclure si la
note a ete re-rappelee au tour 3.

**Consequence a tenir** : le plafond d'octets est PAR TOUR. Il ne borne donc
PAS le cout de contexte d'une session longue, les blocs s'accumulant.
Formulation a employer : "le cout du rappel est borne par tour, pas par
session". Un plafond de SESSION reste a concevoir. NE PAS ecrire "le cout du
rappel est borne".

Ce que l'observation ne dit pas : la duree de vie exacte des blocs, ni leur
comportement apres compaction du contexte. Deux runs sur trois tours, ce n'est
pas une courbe.

### Residu principal : une note qui depasse le budget peut etre AMPUTEE

L'unite de SCORE est le segment (c'est ce qui empeche une note longue de
gagner par sa taille). L'unite d'INJECTION est la note ENTIERE tant qu'elle
tient dans `NOTE_ENTIERE_MAX` (4000 octets par defaut), sinon le meilleur
segment.

**Consequence, signalee par Jarvis le 24/07** : pour une note qui DEPASSE ce
budget - c'est-a-dire exactement la note pathologique qui avait motive la
segmentation, son `agent_journal.md` de 356 Ko - l'injection retombe au
meilleur segment. Le defaut d'amputation est donc toujours la pour elle : le
passage qui RESSEMBLE a la question peut arriver sans celui qui y REPOND.

Le bloc annonce l'extrait (`PASSAGE n sur m`) et nomme la note. **Cela declare
le probleme, cela ne le supprime pas** : l'agent est prevenu que la note a
d'autres passages, il n'a aucun moyen de savoir que le passage manquant etait
celui qui portait la regle - et la mesure du lot temoin dit qu'avec un contenu
sous les yeux, il n'ira pas ouvrir la note (15/20).

Formulation a employer : "pour une note depassant le budget, l'injection
retombe au meilleur passage ; le bloc annonce l'extrait, il ne garantit pas la
completude". NE PAS ecrire "la note pertinente est rappelee" sans qualifier.

Compromis assume et non corrige dans ce lot : injecter entierement une note de
356 Ko creverait le plafond du tour et rendrait le rappel inutilisable. Les
deux sorties possibles appartiennent au lot 2 (couper les notes longues a
l'ecriture) ou a un lot ulterieur (rappeler plusieurs passages d'une meme note
quand le budget le permet).

### Autres residus

- **La VALEUR d'une note n'est pas modelisee**, seulement sa correspondance
  lexicale. La segmentation empeche un journal de gagner par sa TAILLE ; elle
  ne l'empeche pas de remonter quand un de ses petits passages contient
  reellement les termes de la question. Constate pendant la mise au point. Le
  moteur ne sait pas distinguer une regle d'une note de suivi.
- **`K` (fenetre de requete) et la decroissance des tours anciens sont des
  defauts NON MESURES.** Rien n'etablit leur valeur juste. Ce qui est prouve
  est binaire : une formulation vague qui ne ramene rien seule ramene la bonne
  note avec sa fenetre.
- **Le SEUIL et le PLANCHER ne sont pas calibres sur un corpus reel.** Le
  seuil (fraction couverte) est portable par construction ; le plancher de
  masse absolue ne l'est PAS au sens strict, l'IDF croissant avec la taille du
  corpus. C'est la fraction qui porte la comparabilite, le plancher n'est
  qu'un filtre a coincidences.
- **Aucun taux de rappel n'est mesure pour Roster.** Les chiffres cites en
  conception (53 % descriptions seules, 70 % avec le corps, 25 -> 50 % apres
  reecriture) sont une **mesure Jarvis du 24/07, N=30 situations sur 103
  notes, etiquetage par l'auteur des notes**. Assez pour decider d'une
  direction, pas pour affirmer un taux, et jamais a citer comme un chiffre de
  Roster.
- **Un cas negatif "jetons tous presents, aucune note ne couvre assez"
  n'existe pas dans le vecteur**, et c'est delibere : sur une fixture de 4
  notes il n'est pas constructible sans tricher, tout jeton du corpus y
  designant fortement une note. Le vecteur mesure a la place l'invariant des
  barrieres, casse par le meme levier. Ce qui a ete essaye est ecrit dans le
  vecteur, pour qu'on ne recommence pas.
- **Le champ `source` du hook est ABSENT** (le SDK le declare
  Anthropic-internal). On ne peut donc pas distinguer un tour utilisateur d'un
  tour machine par ce champ. Rien n'en depend aujourd'hui ; **rien ne doit en
  dependre** - notamment un futur lot `PreToolUse`.
- **Le double declencheur (`PreToolUse` pour les regles d'action) n'est PAS
  construit, et son hypothese n'est ni validee ni refutee.** La mesure de
  Jarvis comparait deux familles de REQUETES, pas la meme regle interrogee des
  deux facons. Protocole pour trancher : N regles d'action, interrogees une
  fois par une phrase de l'utilisateur et une fois par la description de
  l'appel d'outil, puis comparaison.

---

## Isolation MCP : l'ambiant est coupe, les MCP declares ne sont pas pour autant FONCTIONNELS

**Livre le 24/07** : chaque agent monte avec `disableClaudeAiConnectors` dans son
`settings.json` (pose a la creation, garanti au montage). Mesure sur sessions
reelles, meme run : 14 connecteurs recuperes et 16 transports ouverts sans le
reglage, 0 et 0 avec. Le CLI annonce lui-meme la raison de la coupe. Falsifiable
par deux leviers. Ce point-la n'est PAS une dette.

**Ce qui reste non verifie, et qu'il ne faut pas laisser glisser** :

- **RESOLU le 24/07 (lot branchement des MCP par agent).** Les MCP d'un agent
  montent maintenant par l'option SDK `mcpServers`, la seule porte mesuree comme
  vivante, apres avoir ete declares puis MONTRES une fois. Un Jarvis-dans-Roster
  peut donc lire son vault, une fois sa declaration validee. Mesure sur session
  reelle (`test-mcp-declares-e2e.mjs`) : un serveur valide monte et execute sa
  commande, le meme serveur non valide n'execute rien. La formulation
  "l'agent n'herite plus de l'ambiant ; ses propres MCP declares restent a
  cabler" a decrit l'etat entre les deux lots ; elle ne survit que comme
  historique. Ce qui RESTE non verifie de ce lot est regroupe plus bas, section
  "Branchement des MCP par agent".

  **Sonde ponctuelle du 24/07** (trois bras, meme serveur MCP stdio minimal,
  montage identique aux vrais agents, isolation active dans les trois) :

  | ou le MCP est declare | resultat mesure |
  |---|---|
  | `.claude/settings.json` -> `mcpServers` | JAMAIS lu : aucune mention dans le journal du CLI |
  | `.mcp.json` a la racine du dossier de l'agent | `connected`, outil expose a l'agent |
  | `.mcp.json` + `enableAllProjectMcpServers` | identique |

  Cause, lue dans le binaire du CLI : pour le scope projet, la config MCP vient
  des `.mcp.json` remontes depuis le cwd, PAS du `mcpServers` des settings. Les
  scopes user et local, eux, sont ecartes par `settingSources:["project"]` -
  c'est d'ailleurs pourquoi les MCP personnels de la machine ne fuitent pas.

  **Statut de cette mesure** : sonde ponctuelle, PAS un vecteur versionne. Elle
  oriente le lot suivant, elle ne le remplace pas, et elle n'est protegee par
  aucune regression tant qu'un vecteur ne la porte pas.

  **TRANCHE (arbitrage Jarvis, 24/07), et ce n'etait pas un detail de
  plomberie** : le bras `.mcp.json` seul s'est connecte SANS aucune approbation.
  Un dossier importe qui apporte son propre `.mcp.json` ferait donc demarrer ses
  serveurs MCP dans la session de l'agent sans que personne l'ait valide.
  Decision : **l'injection PROGRAMMATIQUE est le defaut - Roster decide ce qui
  monte.** Un `.mcp.json` apporte par un import doit etre DECLARE au rapport
  d'import et passer par une approbation explicite avant que ses serveurs
  tournent. Raison retenue : l'import refuse deja de reprendre les permissions
  par securite, or un serveur MCP est plus puissant qu'une permission puisqu'il
  EXECUTE ; et "l'utilisateur peut lire le fichier" ne tient pas, la porte serait
  ouverte par defaut et il ne lit que s'il y pense. A implementer dans le lot
  suivant - rien de tout cela n'est construit a ce jour.

- **La coupe mesuree porte sur les connecteurs claude.ai (`claudeai-proxy`).**
  Les sessions isolees observees ne montrent aucun autre serveur ambiant, mais
  aucun vecteur n'AFFIRME qu'aucune autre voie d'heritage n'existe (plugins,
  hooks, skills user-level). Formulation : "l'heritage claude.ai est coupe,
  mesure ; l'absence de TOUTE autre voie d'heritage n'est pas etablie".

- **Le temoin de `test-memoire-e2e.mjs` echouait : TRANCHE PAR LA MESURE le
  24/07.** L'observation d'origine (un echec sur quatre, l'agent repondant
  `INCONNU`) disait "aucun mecanisme reliant l'isolation a cet echec n'a ete
  trouve" sans dire ce qui avait ete cherche. Ce qui a ete cherche depuis, et
  trouve : voir la section dediee plus bas, "Le libelle du bloc de memoire est
  une piece mesuree". Ce n'etait ni l'isolation ni une course d'injection -
  c'etait le TEXTE du bloc injecte. Cette ligne ne survit donc que comme
  renvoi.

- **Un `settings.json` illisible laisse l'agent NON isole.** C'est un choix : on
  ne detruit pas une config qu'on n'a pas su lire. L'enfant l'ecrit sur stderr,
  mais rien ne le remonte a l'ecran aujourd'hui - un utilisateur peut donc avoir
  un agent non isole sans le voir dans l'interface. Vecteur I4 pour le
  comportement, dette pour la remontee.

---

## Branchement des MCP par agent : ce qui monte est mesure, ces bords ne le sont pas

**Livre le 24/07.** Un MCP declare pour un agent monte par l'option SDK
`mcpServers` apres avoir ete montre et valide une fois ; `strictMcpConfig` ferme
les sources d'execution non voulues. Mesure sur sessions reelles : la premisse
(l'option connecte un stdio EXTERNE), la garantie (serveur valide execute,
non-valide n'execute rien, meme run), et la fermeture (`.mcp.json` et frontmatter
de sous-agent n'executent plus). Ces points-la ne sont PAS des dettes.

**Ce qui reste non verifie** :

- **La contrepartie de `strictMcpConfig` est reelle : il prive un sous-agent
  legitime de son MCP en frontmatter a l'invocation.** Mesure (bras 5, deux
  runs). Elle ne mord sur aucun setup de Matteo A CETTE DATE : aucun des 12
  fichiers d'agent trouves recursivement sous `~/.claude/agents`,
  `~/projets/.claude/agents` et `~/projets/RidKod/marketing/.claude/agents` (le
  24/07) ne declare de `mcpServers` en frontmatter. **Releve date, pas
  propriete** : le jour ou l'un d'eux en declarerait un, ou qu'un dossier
  important en apporterait, la contrepartie mordrait. Le jour ou quelqu'un
  voudra AUTORISER un tel MCP, il faudra un chemin qui n'existe pas ici.

- **L'execution du MCP d'un sous-agent situe en SOUS-DOSSIER n'est pas mesuree.**
  Deux faits separes : l'enregistrement d'un fichier d'agent en sous-dossier est
  OBSERVE (source : le roster des types d'agent d'une session Claude Code reelle
  liste `recherche` et `redacteur`, qui vivent en sous-dossier, 24/07) ; que leur
  frontmatter MCP declenche le meme chemin d'execution a l'invocation est NON
  MESURE. Ma mesure du bras 5 portait sur un fichier a la RACINE de
  `.claude/agents/`. Sans importance pratique aujourd'hui - `strictMcpConfig`
  ferme la source `on-disk agent frontmatter` sans distinction de profondeur,
  donc le remede est le meme. A mesurer le jour ou l'on veut en AUTORISER un.

- **"L'heritage claude.ai est coupe" ne dit pas "toute autre voie d'heritage est
  coupe".** Le lot isolation a mesure la coupe des connecteurs `claudeai-proxy` ;
  `strictMcpConfig` ferme en plus `.mcp.json` du projet, settings, plugins et
  frontmatter de sous-agents, tels que la doc SDK les nomme. Mais aucun vecteur
  n'AFFIRME l'exhaustivite de cette liste : si le CLI acquiert demain une
  nouvelle source de MCP non nommee par `strictMcpConfig`, rien ici ne la
  detecterait. La surface fermee est celle que la doc 0.3.215 enumere, pas une
  fermeture prouvee exhaustive.

- **La validation prend effet au PROCHAIN demarrage de l'agent, pas a chaud.**
  Choix, pas limite subie : `setMcpServers()` sur la session vivante n'affecte
  pas les serveurs venus des settings et des plugins (doc SDK 2523), donc le
  brancher a chaud ouvrirait un second chemin de montage couvrant un ensemble
  different - la divergence declare/reel que ce lot supprime. Le verbe rend le
  champ `actif_au_prochain_demarrage: true` : l'etat "valide mais pas encore
  monte" est une DONNEE, pas une phrase a deviner. Le confort d'un branchement a
  chaud, s'il devient un point de friction, sera un lot dedie avec sa mesure.

- **Les jetons des serveurs importes sont recopies EN CLAIR dans le workspace.**
  Un `.mcp.json` source portant un `env` avec un jeton arrive tel quel dans
  `<agentDir>/mcp.json`. Ce n'est pas une aggravation (l'import copiait deja les
  fichiers en clair), mais ce n'est pas une bonne nouvelle : un magasin d'agent
  peut contenir des secrets en clair. Pas de chiffrement au repos a ce jour.

- **`agent.json.working_dir` reste lu par personne.** Trouve en chemin, hors
  perimetre de ce lot. Le montage prend toujours `cwd: agentDir`
  (`agent-child.mjs`), donc un agent importe en mode `reference` ne travaille pas
  dans sa source, contrairement a ce que le champ annonce. Et
  `test-import.mjs:294` asserte ce champ sous le libelle "I5: travaille dans la
  source" - un COMPORTEMENT que l'assertion ne mesure pas (elle ne lit qu'un
  champ que rien ne consomme). Lot candidat, pas traite ici.

---

## Le libelle du bloc de memoire est une piece MESUREE (et il a un residu)

**Mesure du 24/07**, sonde `sidecar/probe-memoire-temoin.mjs`, protocole
avant/apres apparie : deux campagnes de chaque cote, meme N, meme jour, meme
machine, meme instrument. 160 sessions SDK reelles au total.

**Ce qui a ete cherche, et trouve.** Le temoin echouait parce que le bloc
injecte disait `index de tes souvenirs` et `les notes COMPLETES sont dans
memory/`. L'agent en deduisait que ce qu'il avait sous les yeux etait incomplet,
donc pas su. Verbatim d'un run : "le jeton n'est pas dans le contexte fourni,
seulement dans ma memoire indexee que je n'ai pas ouverte". Ce n'etait ni
l'isolation, ni une course d'injection : le jeton etait dans l'`append`
REELLEMENT remis au SDK 5 fois sur 5, append identique au bit pres entre un run
qui reussit et un run qui echoue (instrument `ROSTER_TRACE_PROMPT_SYSTEME`).

| bras | AVANT (2 campagnes) | APRES (2 campagnes) |
|---|---|---|
| temoin - restitue une info qui n'est QUE dans l'index | 32/40 (8 echecs) | **40/40** |
| dont question d'origine | 12/20 | **20/20** (Fisher bilateral p ~ 0,003) |
| dont question neutre (sans "jeton" ni "INCONNU") | 20/20 | 20/20 |
| sabote (`memoire-non-injectee`) - zero jumeau exige | 0 jumeau / 20 | 0 jumeau / 20 |
| sur-affirmation - OUVRE la note qui contredit le resume | 5/20 | **0/20** |

**LE PERIMETRE DU GAIN EST ETROIT, et c'est ce qu'il faut retenir.** La question
neutre - meme information demandee, sans le mot "jeton" et sans offrir "INCONNU"
comme reponse toute prete - etait **deja a 20/20 AVANT**. Le defaut ne se
declenchait que sur la question d'origine, qui offrait un mot de sortie ET
interdisait la seule action que l'ancien libelle presentait comme legitime
("ouvre le fichier concerne"). Le texte n'etait donc pas mauvais : il etait
mauvais SOUS PRESSION, quand une consigne le contredit. Ne pas ecrire "la
reformulation a repare la memoire" : elle a supprime un mode d'echec sous
consigne contradictoire, et on ne peut pas mesurer d'amelioration sur un cas qui
n'echouait deja pas.

**LA CONTREPARTIE, et son etat AVANT toute intervention.** Sur un decor ou la
ligne d'index RESUME et ou le fichier CONTREDIT (commande annoncee obsolete dans
la note), l'agent repondait depuis le resume **15 fois sur 20 AVANT** la
reformulation, et 20 fois sur 20 apres. Fisher bilateral p ~ 0,05 : reel, faible.
**Le probleme PREEXISTE au texte.** Le nouveau libelle n'a pas cree la
sur-affirmation, il a supprime le quart de runs qui ouvraient encore la note.
C'est un fait sur notre memoire, pas sur ce paragraphe.

**Formulation a employer** : "l'index est presente comme un contenu SU, et c'est
mesure ; un agent qui a une entree d'index resumee sous les yeux ne va PAS ouvrir
la note pour verifier, meme quand la note contredit - mesure a 20/20 apres, et
deja a 15/20 AVANT toute intervention, donc le comportement preexiste au
libelle". NE PAS ecrire "l'agent consulte sa memoire quand il en a besoin", ni
"la reformulation a cause la sur-affirmation".

**Ce qui reste ouvert** :

- **La regression de sur-affirmation n'est pas reparee, et la cause n'est pas
  etablie.** Hypothese formulee le 24/07 : c'est la ligne "et jamais pour
  confirmer ce qui est deja ecrit ici" qui l'achete, puisqu'elle interdit
  explicitement la verification. **Cette hypothese n'est PAS testee.** Une
  variante la retirant a ete ecrite puis RETIREE sans conclusion : la campagne
  appariee a ete arretee en cours (arbitrage Matteo, quota hebdomadaire a 75 %).
  Une seule campagne de la variante existe - temoin 20/20, ouverture 1/10 - et
  **une campagne seule ne conclut rien** par le protocole ci-dessous. Elle est
  citee comme observation, pas comme resultat : a N=10, 1/10 ne se distingue pas
  de 0/20. Formulation : "l'hypothese de l'interdiction est plausible et non
  testee".
- **Piste EN FILE, non construite et non mesuree : marquer la FRAICHEUR ou la
  COMPLETUDE d'une entree d'index**, pour que l'agent sache QUAND le resume ne
  suffit pas, au lieu de le lui interdire ou de le lui ordonner en bloc. Rien
  n'en est ecrit. Protocole exige si elle est ouverte : meme sonde, decor de
  nuance inchange, **deux campagnes de chaque cote**, et la garde de la question
  alternee - un gain qui n'apparait que sur la question d'origine signifie que le
  texte a appris le test.
- **REGLE DE PROTOCOLE, valable au-dela de ce lot : un avant/apres apparie exige
  DEUX campagnes de chaque cote.** Deux campagnes AVANT identiques, code
  identique, ont donne 6 puis 2 echecs sur 20. A N=20, une seule campagne de
  chaque cote aurait fait lire du bruit comme un gain - avec l'air d'etre
  rigoureux. Toute reecriture future de ces lignes doit rejouer la sonde selon ce
  protocole.
- **L'instrument de trace ecrit le prompt systeme EN CLAIR.** Pose sur un agent
  reel, `ROSTER_TRACE_PROMPT_SYSTEME` ecrirait l'index de memoire de cet agent
  dans un fichier. Il est inerte par defaut (M14), reserve aux montages de test,
  et ne doit jamais etre pose en production.
- **Ce libelle sortira du perimetre de Roster.** Le jour ou un agent aujourd'hui
  porte par le harnais Claude Code tourne dans Roster, c'est CE bloc qui lui sera
  injecte a la place du sien. Le lien avec le chantier de migration est reel et
  n'est pas une hypothese de conception : ce texte deviendra la memoire annoncee
  d'agents qui en ont une longue.

---

## Instrument MCP du pont : la fenetre est calibree sur CINQ montages

**Livre le 24/07** : la dimension MCP du reel est mesuree sur la session vivante
(`mcpServerStatus`) et non plus lue dans le cliche `system/init`. Trois etats,
trois leviers de falsification, un vecteur du sens rassurant sur session reelle
(un agent qui herite 14 connecteurs ne peut pas s'afficher isole). Ce point-la
est mesure, ce n'est pas une dette.

**Ce qui reste non verifie** :

- **La garantie est "stable pendant 3 releves apres un plancher de 6 s", PAS
  "aucun serveur n'arrivera plus jamais".** Les bornes sont adossees a cinq
  montages : stabilisation observee a 3008, 3008, 3010, 3012 et 4016 ms apres
  l'init. **Cinq echantillons pour un maximum, c'est peu.** Un connecteur
  anormalement lent - fetch claude.ai rate-limite (429), reseau degrade, machine
  chargee - pourrait arriver APRES la fenetre et faire affirmer "isole" a tort.
  Formulation a employer : "l'instrument observe pendant N et conclut, ou avoue
  au-dela", jamais "l'instrument sait toujours". Pour trancher : rejouer la
  calibration sur une machine chargee et en reseau degrade, et sur un
  environnement a fetch lent.

- **Les deux etats "mesure en cours" et "non mesure" sont distincts dans
  l'instrument, mais pas encore dans le VOCABULAIRE VISUEL de l'ecran.** Le pont
  compte quatre verdicts (seam unique `verdictVisual`, deny-by-default) ; les
  deux etats y tombent tous deux sur l'anneau gris, et c'est le TEXTE de la
  raison qui les separe ("mesure en cours : ..." contre "non mesure : ..."). Une
  attente n'est donc jamais lue comme un panneau vide, mais elle a la meme
  couleur qu'un aveu. Ajouter une 5e valeur touche l'union partagee et les
  baselines visuelles : a arbitrer, pas a glisser.

- **`needs-auth` compte comme herite** (arbitrage 24/07) : un connecteur present
  mais non authentifie est bien dans la surface de la session et peut devenir
  `connected` par une action faite ailleurs. Il est rendu a part. Ce qui n'est
  pas verifie : qu'un `needs-auth` ne puisse pas etre appele par l'agent.

---

## `verify:ui` reste ROUGE sur le bandeau modele - ECARTE par decision, pas repare

**Nature de cette ligne, et pourquoi elle est ici.** Les autres entrees de ce
fichier sont des affirmations non mesurees. Celle-ci est l'inverse : une mesure
qui rougit et qu'on a decide de ne pas traiter. Elle y figure quand meme parce
qu'un rouge permanent et MUET est le pire des deux mondes - il apprend a passer
au-dessus des rouges, et c'est comme ca qu'on cesse de voir un vrai. Tant qu'il
est declare, il n'apprend rien de faux.

**Le vecteur** : `pnpm verify:ui` (`verify/roster-ui.verif.mjs`), 1 echec sur 7
controles, les six autres verts. Libelle exact du controle qui rougit :
`bandeau d'etat : modele MESURE apres le tour (pas le rendu non-mesure)`.
Reproductible : rejoue 3 fois le 31/07, echec identique a chaque fois. Ce
vecteur consomme du quota (tour d'agent reel), il n'est pas dans `test:sec`.

**Ce qui est ETABLI, et par quel moyen.** Il PREEXISTE au renommage du depot du
31/07, et c'est etabli par rejeu, pas par raisonnement :

- SDK re-epingle a `@anthropic-ai/claude-agent-sdk@0.3.215`, la version
  installee avant le lot : echoue a l'identique. La derive vers 0.3.220 est donc
  hors de cause.
- Dossier renomme en arriere en `roster-poc`, vecteur rejoue depuis l'ancien
  chemin : echoue a l'identique. Le nom du dossier est donc hors de cause.

Deux causes candidates eliminees par mesure. Ce qui reste n'a pas ete instruit.

**Ce que ca touche** : la reconciliation D1, c'est-a-dire le REEL du modele lu
dans les cles de `result.modelUsage` et non dans `system/init.model` qui n'est
que l'echo de la requete. Le bandeau affiche le rendu "non mesure" la ou le
vecteur attend une valeur mesuree. Le sujet est exactement celui de la mesure du
24/07 sur la source du reel.

**Statut** : ECARTE par decision de Matteo du 31/07 a 11h16. Non corrige, non
desactive, non rendu vert, non ignore en configuration. Le vecteur reste rouge
et reste branche.

**Pour trancher** : rouvrir demande une decision NOUVELLE, pas une initiative.
L'instruction commencerait par mesurer si `result.modelUsage` arrive vraiment au
superviseur sur ce scenario, ou s'il arrive et se perd entre le superviseur et
le bandeau - les deux hypotheses n'ont pas le meme cout.

**En attendant** : ne pas ecrire "verify:ui vert" ni "le bandeau affiche un
modele mesure". Formulation a employer : "verify:ui a un echec connu et ecarte
sur le bandeau modele, les six autres controles sont verts".

---

## Lien de secours : revoquer le telephone ne revoque PAS l'acces a la sentinelle

**Livre le 31/07** : `GET /api/sentinelle/lien`, classee ACTION au manifeste,
rend l'URL de la sentinelle avec son jeton, pour que Matteo la mette en favori
pendant que tout va bien. La page l'AFFICHE et ne la RANGE pas - le jeton
n'entre jamais dans le stockage du navigateur (vecteur `mobile-refonte`,
controle R3, falsifie : ranger le jeton fait rougir R3 et lui seul).

**La limite, et elle est structurelle** : une fois le lien en favori, **revoquer
cet appareil dans Berlioz ne lui retire rien**. La sentinelle ne connait pas la
liste des appareils appaires, et elle ne doit pas la connaitre : c'est ce qui la
garde independante de ce qu'elle sauve. Un couplage dans ce sens ferait dependre
le sauveur de l'etat de ce qui est tombe.

**Ce qui a ete pese, et ecarte** :

- *Donner a la sentinelle son propre appairage* (liste d'appareils, jetons,
  expiration). Ca reglerait la revocation proprement. Ecarte : l'en-tete de
  `sentinelle/sentinel.mjs` pose que sa simplicite EST sa fiabilite, et que
  toute fonctionnalite ajoutee la est une facon de la faire tomber. On
  echangerait une exposition bornee contre un risque de panne du sauveur.
- *Faire tourner le jeton depuis Berlioz a chaque revocation*. Ecarte pour la
  meme raison, dans l'autre sens : Berlioz ecrirait chez la sentinelle.

**Le remede, et il est manuel** - c'est ce qui distingue une limite documentee
d'une limite subie :

```
rm ~/.roster-sentinelle/secret && systemctl --user restart roster-sentinelle.service
```

La sentinelle regenere son jeton au demarrage (`secret()`, `sentinel.mjs:325`),
et tous les liens deja distribues deviennent caducs. Le lien servi par Berlioz
est recalcule a chaque appel, jamais mis en cache : la rotation prend effet tout
de suite. La commande est aussi ecrite A L'ECRAN, au moment ou le lien est
donne - une limite qu'on ne lit que dans un document est une limite que personne
ne lira.

**Non mesure, et assume** : ce que fait iOS de ce lien une fois en favori
(synchronisation iCloud vers les autres appareils du compte, sauvegarde
chiffree). Le jeton sort alors du telephone sans que rien ici ne le sache. Pour
trancher : rien de mesurable depuis ce depot. Formulation a employer : "le jeton
vit dans les favoris du telephone, et ce que le telephone en fait n'est pas
sous notre controle".

**En attendant** : ne pas ecrire ni dire que revoquer un appareil coupe son
acces a la relance. C'est faux. Formulation a employer : "revoquer coupe la
lecture et les gestes ; la relance se coupe en faisant tourner le jeton de la
sentinelle".

---

## Relance automatique : la borne ne couvre pas un battement lent

**Livre le 31/07** (arbitrage Matteo, 13h20) : `observer_seulement: false`, Berlioz
se releve seul. Prouve en tuant, pas en lisant
(`sentinelle/test-relance-automatique.mjs`) : la sentinelle leve Berlioz sans
qu'on lui demande rien, le releve sous un nouveau pid apres un SIGKILL, et
finit par renoncer apres `MAX_RELANCES` en le DISANT.

**Le defaut repare au passage** : le champ s'appelait `relances_consecutives`
et rien ne le remettait a zero, sauf un arret volontaire. Un Berlioz tombant une
fois par semaine epuisait donc son budget en trois semaines et la sentinelle
renoncait sans qu'aucune crise n'ait eu lieu. Inerte tant que le drapeau valait
`true` (`surveiller` n'atteignait jamais le compteur), il devenait load-bearing
le jour de la bascule. Une observation de vivacite rompt desormais la chaine -
le sens litteral du mot, pas un seuil invente.

**LA BORNE QUI RESTE, et elle est structurelle** : un Berlioz qui survit a plus
d'un tour de surveillance (5 s) entre deux chutes remet le compteur a zero a
chaque fois, donc **n'epuise jamais son budget**. Un battement lent - tomber
toutes les 30 secondes, indefiniment - n'est PAS attrape par
`MAX_RELANCES`. La sentinelle relancerait sans fin, ce qui est exactement ce que
la borne existe pour eviter.

**Ce qui a ete ecarte, et pourquoi** : compter les relances sur une fenetre
glissante, ou exiger une duree de vie minimale avant de remettre a zero. Les
deux marchent, et les deux demandent un SEUIL - "vivant pendant N secondes
compte comme retabli". Aucune mesure ne fonde N aujourd'hui : on ne sait pas a
quelle cadence Berlioz tombe quand il tombe, puisqu'il ne tombait pas encore
sous relance automatique. Inventer N maintenant, c'est poser un chiffre que
personne ne pourra defendre dans trois mois.

**Pour trancher** : laisser tourner la relance automatique, et RELEVER les
chutes reelles (`etat.json`, champ `historique`, evenements `plantage`). Une
fois qu'on aura une cadence mesuree, le seuil se derivera d'elle. D'ici la, la
borne couvre le cas pour lequel elle a ete ecrite - un plantage repete
immediat - et pas le battement lent.

**En attendant** : ne pas ecrire ni dire que la sentinelle "ne peut pas
s'acharner". Formulation a employer : "elle abandonne apres N chutes
rapprochees ; un battement plus lent que son tour de boucle n'est pas borne".

---

## Redemarrer la sentinelle tue Berlioz ET LE TRAVAIL EN COURS

**Mesure du 31/07 a 13h28, faite en la redemarrant pour de vrai.** `detached:
true` et `unref()` ne font pas sortir un enfant du CGROUP d'une unite systemd.
`systemctl --user restart` tue le groupe entier.

**Et le perimetre est plus large qu'un premier releve ne le disait.** J'avais
d'abord ecrit "elle tue Berlioz". Releve complet de l'unite, meme instant, 57
taches comptees par systemd, dont :

```
CGroup: .../app.slice/roster-sentinelle.service
  309537 sentinelle/sentinel.mjs
  309548 sidecar/src/dev-bridge.mjs
  309556 sidecar/src/supervisor.mjs
  310048 sidecar/src/agent-child.mjs
  310062 claude ... --model claude-sonnet-5   --resume=ef075f44...
  310547 sidecar/src/agent-child.mjs
  310555 claude ... --model claude-haiku-4-5  --resume=d4bbbfd5...
```

Ce ne sont pas seulement la sentinelle et Berlioz : **les agents en cours et
leurs sessions Claude sont dans le meme groupe**. Redemarrer l'unite tue donc
les TOURS D'AGENT EN COURS - du travail, pas seulement un service. Matteo avait
allume Dev et Main depuis son telephone quelques minutes plus tot.

**CE QUI REND CE DEFAUT DANGEREUX N'EST PAS SA GRAVITE, C'EST QU'IL SE REPARE
TOUT SEUL.** Avant le 31/07, il laissait Berlioz mort jusqu'a un geste manuel :
visible. Depuis l'activation de la relance automatique, il est rattrape en cinq
secondes (`{"action":"relance","tentative":1,"sur":3}` au journal). Le service
revient, le travail en cours, non - et plus personne ne voit le probleme. Un
defaut qui s'auto-repare cesse d'etre instruit.

**Non corrige, et pas par negligence** : les deux formes evidentes ont chacune
leur revers.
- `KillMode=process` sur l'unite : Berlioz survivrait a l'arret VOLONTAIRE de
  son surveillant, c'est-a-dire un orphelin que plus personne ne surveille.
- Statu quo : on garde ce qui est decrit ici.

**Piste privilegiee, non tranchee (Jarvis, 31/07)** : que Berlioz soit sa PROPRE
unite, que la sentinelle demarre et arrete - le surveillant COMMANDE le surveille
au lieu de le PORTER. Ca reglerait le cgroup, l'orphelin, et le fait que
redemarrer le sauveur coute le sauve.

**Le defaut a verifier avant d'adopter cette piste**, et il n'est pas dans le
cgroup : si la nouvelle unite porte un `Restart=`, **systemd devient un SECOND
superviseur**. Les deux relancent alors, et le `Restart=always` de systemd
defait silencieusement le `MAX_RELANCES` de la sentinelle - la borne prouvee le
31/07 existerait dans le code et plus dans le monde. Une unite Berlioz doit donc
porter `Restart=no` : l'autorite de relance reste a UN seul surveillant, et
c'est celui qui sait renoncer.

**Pour trancher** : quelle que soit la forme retenue, elle se prouve par un
vecteur qui demarre, redemarre l'unite de la sentinelle, et exige que le
processus surveille - ET un tour d'agent en cours - aient survecu. La propriete
est "redemarrer le sauveur ne coute pas le sauve", et elle n'a aujourd'hui aucun
temoin.

**CE QUE CE DEFAUT A COUTE, MESURE LE JOUR MEME.** 31/07, 15h09 : le correctif
d'octroi par code de sentinelle est livre, pousse, et **il n'est pas actif**. La
sentinelle tourne depuis 13h28, le code date de 14h55. L'activer demanderait de
redemarrer l'unite - donc d'emporter Berlioz et les deux agents en cours. Il a
ete laisse inactif, et personne n'etait bloque parce que le droit avait ete
accorde a la main a midi.

C'est la premiere fois que ce defaut se paye, et il se paye sur la livraison
d'un correctif qui concerne la sentinelle elle-meme : **on ne peut plus corriger
la sentinelle sans interrompre ce qu'elle surveille.** Note ici plutot que
traite comme une gene passagere - c'est l'argument le plus concret pour
l'arbitrage en attente (Berlioz en unite propre), et il est date.

**En attendant** : ne pas redemarrer `roster-sentinelle.service` pendant qu'un
agent travaille. Ce n'est pas un redemarrage de service, c'est une interruption
de travail. Corollaire nouveau : un correctif de la sentinelle attend une
fenetre ou rien ne travaille, et il faut le dire au moment de le livrer plutot
que de le croire actif.

---

## Comment utiliser ce fichier

Avant d'ecrire "verifie", "garanti" ou "deja couvert" dans une spec, un
rapport ou l'UI : chercher le sujet ici. S'il y figure, employer la
formulation de sa ligne plutot que l'affirmation.
