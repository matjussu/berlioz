# Plan Phase 0 - migration Berlioz en app Windows native (moteur en WSL)

> Ecrit par Claudette le 2026-08-29, en reponse a l'ordre
> 2026-08-29-1452-claudette-berlioz-migration-windows-native-phase0 (HARD-GATE,
> analyse-d'abord). Spec : `~/obsidian-vault/.../Berlioz-Spec-Migration-Windows-Native-2026-08-29.md`.
> Faisabilite : `docs/faisabilite-app-windows-native.md`.
>
> AUCUN code n'a ete ecrit. Ce plan est une ANALYSE : Jarvis verifie, Matteo
> valide, PUIS on code lot par lot. Regle 13 : chaque affirmation qui porte une
> decision cite sa mesure (fichier:ligne, ou trace). Ce qui n'est pas mesure est
> marque comme tel.

## Methode et sources

Analyse fondee sur la lecture du code reel (pas de supposition) :
- Transport : `src/lib/agentHost.ts` (2 voies, isTauri/FORCE_WS).
- Lancement actuel : capacite Tauri `src-tauri/capabilities/default.json` (spawn `node` seul) + `Command.create("node", [__SIDECAR_PATH__])` (agentHost.ts:923) + `__SIDECAR_PATH__` = chemin absolu resolu au build (vite.config.ts:15-16).
- Singleton moteur : verrou par socket Unix ABSTRAIT tenu par le noyau (supervisor.mjs:4702-4755), Linux-only.
- Garder le moteur up : app-driven (reveil + re-wake par l'app, Q4). La sentinelle existante (`sentinelle/`, systemd user) est SUPPRIMEE (decision Matteo 29/08, Lot 0) - pas de daemon.
- Precedent transport multi-client : serveur mobile 8792 = `sidecar/src/mobile/server.mjs` (voir Q2, nuance importante).
- STT : cartographie de bout en bout (agent Explore, 19 lectures) - voir Q5.
- Pont WS POC : `sidecar/src/dev-bridge.mjs` (mono-client, mesure live du 29/08).

---

## Q1 - Chemin A vs B pour le PRODUIT

**A** = l'app Windows lance le moteur via `wsl.exe` (single-entry). **B** = moteur
independant en WSL, l'app s'y connecte en WebSocket (voie prouvee au spike).

### Ce que le code impose (mesures)
- Le transport WS ne demande AUCUNE capacite Tauri : `new WebSocket(url)` est une
  API web disponible dans WebView2 (agentHost.ts:980, prouve au spike). Chemin B
  cote Tauri = zero config shell.
- Chemin A demande d'ETENDRE la capacite Tauri : aujourd'hui seul `node` est
  autorise au spawn (`default.json`, `shell:allow-spawn` name/cmd "node"). Lancer
  `wsl.exe` exige une nouvelle entree de capacite (changement de config shell).
- Chemin A demande de TRADUIRE le chemin du sidecar : `__SIDECAR_PATH__` est un
  chemin absolu resolu au build (vite.config.ts:16) - sur un build Windows il
  vaudrait `C:\...`, alors que le moteur tourne en WSL et attend un chemin Linux.
- Le moteur est DEJA un singleton, tenu par le noyau via un socket Unix abstrait
  (supervisor.mjs:4702-4755), **Linux-only**. Il reste valable puisque le moteur
  reste en WSL. Un 2e superviseur sur le meme workspace est refuse, avec
  interrogation du detenteur (supervisor.mjs:4722-4746).
- Cout de cycle de vie deja mesure cote A : un rechargement de page NE tue PAS le
  sidecar enfant, qui survit avec le verrou de workspace et fait refuser le
  superviseur suivant (agentHost.ts:954-966, constate le 21/07). Chemin A ajoute
  `wsl.exe` par-dessus : tuer l'enfant Tauri (wsl.exe) ne tue pas forcement le
  node A L'INTERIEUR de WSL -> risque d'orphelin qui garde le verrou. NON MESURE,
  mais c'est une aggravation d'un probleme deja constate.

### Recommandation : CHEMIN B, avec demarrage assiste (hybride)
Le chemin B est le choix architecturalement coherent :
1. Il epouse le singleton tenu par le noyau (le moteur EST deja fait pour etre un
   process independant, un par workspace).
2. Il resout STRUCTURELLEMENT le couplage cycle-de-vie qui mord deja en chemin A
   (rechargement -> orphelin -> verrou), parce que l'app n'est plus proprietaire
   du moteur : elle se reconnecte, elle ne respawn jamais un concurrent.
3. Transport prouve au spike, zero capacite shell cote Tauri pour le coeur.

Pour garder UN GESTE cote Matteo (sa priorite), on ajoute un **demarrage
assiste** : au lancement, l'app verifie que le moteur repond ; s'il ne repond
pas, elle "reveille" WSL via `wsl.exe` qui lance directement le moteur-seul (le
pont WS durci du Lot 1), puis se connecte avec re-essai. Ce `wsl.exe` est un tir
detache (fire-and-forget), SANS couplage stdio ni propriete du cycle de vie - il ne
recree pas le probleme du chemin A. Il demande la capacite `wsl.exe` (Lot 4),
mais le coeur (transport WS) n'en depend pas.

Chemin A reste le repli si une mesure du POC (voir fin) montre que le demarrage
assiste ne tient pas ; il reutilise le transport stdio existant, au prix de la
capacite wsl.exe + traduction de chemin + le risque d'orphelin ci-dessus.

> **MISE A JOUR 29/08 (fix du reap, Lot 3.1b - MESURE qui corrige ci-dessus).**
> Le "tir detache (fire-and-forget)" decrit ci-dessus NE MARCHE PAS : mesure
> reproduite, `wsl.exe -e bash -lc "setsid nohup node dev-bridge.mjs &"` est
> REAPE par WSL2 (sans systemd) au RETOUR de wsl.exe - setsid+nohup n'y
> echappent pas, le moteur meurt aussitot. La "survie independante hors session"
> est donc FAUSSE. Decision Matteo ("Go A") : moteur = CYCLE DE VIE DE L'APP -
> le wake lance le moteur en AVANT-PLAN comme ENFANT MANAGE
> (`wsl.exe -e bash -lc "cd <repo> && exec node dev-bridge.mjs"`, spawn tenu par
> l'app, tue a la fermeture), exactement comme le sidecar stdio du chemin A.
> Consequence : "moteur durable INDEPENDANT" tombe ; "ROUVRIR L'APP RELANCE LE
> MOTEUR" le remplace, et le pendant moteur-mort-au-crash est couvert par ce
> geste (pas par un daemon, exclu). Le transport WS + la reconnexion restent
> tels quels ; seul le mode de LANCEMENT change (avant-plan tenu, pas detache).

---

## Q2 - Pont WS de production (remplace le dev-bridge POC)

### Nuance mesuree, importante (regle 13)
La spec donne "le serveur mobile 8792 = precedent reutilisable". Mesure
(server.mjs:846 `http.createServer`) : le serveur mobile est un serveur **HTTP
requete/reponse**, PAS WebSocket. C'est un excellent precedent pour la
DISCIPLINE (multi-client par nature, appairage/jeton `x-roster-appareil`, tailnet
jamais frontiere d'auth server.mjs:880-901, routage verifie par manifeste au
demarrage server.mjs:837-844) - mais PAS pour la FORME du transport.

Or le bureau a besoin de PUSH plein-duplex : il recoit des evenements pousses
(supervisor.ready, host.down, sortie d'agent en flux via `onData`), pas seulement
des reponses a ses requetes (agentHost.ts:985, 1006-1010). Un modele HTTP-polling
comme le mobile ne convient donc PAS au bureau. Le pont de prod reste un **pont
WebSocket**, comme le dev-bridge, mais durci.

### Ce qu'il faut (et NE faut PAS) faire - portee resserree (arbitrage Matteo 29/08)
Le dev-bridge est mono-client par conception (dev-bridge.mjs:3, 33, 46) : il route
toute sortie du superviseur vers le SEUL dernier client connecte. Mesure du 29/08
(2 sondes) : A envoie `agent.list id=42` apres que B se branche -> B recoit la
reponse de A (+414ms). MAIS ce vol de reponses ne mord QU'AVEC une 2e connexion,
c'est-a-dire le banner du BANC de test - la vraie app n'a qu'UN client. Donc le
mono-client N'EST PAS un defaut de production, et **on ne durcit PAS le
multi-client** (ni auth : poste perso, loopback = meme frontiere de confiance que
la machine). Confirme code a l'appui a Jarvis le 29/08.

Ce que le pont de prod doit vraiment porter, et rien de plus :
1. **Reconnexion** cote app (backoff) : DEJA supportee cote serveur -
   `supervisor.ready` est rejoue a chaque nouvelle connexion (dev-bridge.mjs:41-43,
   fix 22/07) ; a la reconnexion l'app le recoit et relance loadLists
   (useRoster.ts:699-703). Cote app = le re-wake de Q4 (backoff).
2. **Bind loopback** : mesure du 29/08, le POC ecoute sur `*:8790` (toutes
   interfaces), ce qui expose le RPC superviseur sans auth au reseau WSL. En prod,
   binder `127.0.0.1`. **RESERVE / GATE DE LOT (regle 13)** : le spike a prouve le
   forwarding localhost WSL->Windows sur `*:8790`, PAS sur un port bound loopback.
   Il faut MESURER que le forwarding atteint bien `127.0.0.1:8790` avant de binder
   loopback ; si la mesure echoue, on tranche (garder `*` + parade). Ne pas
   supposer.
3. **Rester compatible dev** : le mode navigateur (`pnpm dev` + dev-bridge) marche
   a l'identique en client unique - inchange.

### Garantie falsifiable du lot (loopback)
Preuve POSITIVE : l'app Windows empaquetee joint le moteur WSL sur un port bound
`127.0.0.1` (pid reel recu). Falsification / bordure : si le forwarding
n'atteint PAS le loopback, la mesure ECHOUE explicitement et on ne bind pas
loopback en aveugle. (Le levier "pont-route-au-dernier-client" du multi-client
est ABANDONNE : sans durcissement multi-client, il n'a plus d'objet.)

---

## Q3 - Build EMPAQUETE (le point NON-VERIFIE du spike)

Le spike n'a prouve que `tauri dev` (URL servie par Vite + coquille Rust compilee
+ fenetre rendue). `tauri build` -> `.exe/.msi` n'a PAS ete produit. Le lot
correspondant (Lot 3) produit l'empaquete sur Windows et prouve qu'il se lance,
rend, joint le moteur WSL et recoit une VRAIE donnee (pid reel), comme le spike
mais empaquete.

Deux sous-risques distincts a decoupler :
- **3a - l'empaquete compile + se lance + rend** (risque toolchain/packaging pur,
  independant du moteur). Faible : le build dev a deja compile la coquille Rust.
  Candidat POC jetable early (voir fin), pour lever le plus gros inconnu tot.
- **3b - l'empaquete joint le moteur + vraie donnee** (depend du transport WS de
  prod, Lot 2). Preuve live via Matteo.

### Garantie falsifiable G-empaquete
Preuve POSITIVE live (Matteo) : le `.exe` empaquete affiche une donnee que seul le
vrai moteur WSL produit (pid reel, comme le spike). Falsification : moteur eteint
-> l'empaquete DIT "moteur injoignable" et ne feint pas une donnee (etat honnete,
pas d'ecran vert muet). C'est la meme dent que le spike (le pid reel traverse ou
rien).

---

## Q4 - Launcher / garantir le moteur up

> Decision Matteo 29/08 : **PAS de sentinelle**. Elle est supprimee
> definitivement du projet (voir Lot 0). Pas de daemon, pas de systemd, pas de
> relance auto en tache de fond. Le "moteur up" est porte par l'APP.

### La reponse : app-driven (reveil par l'app, pas de daemon)
Usage perso, un seul poste : c'est l'app qui garantit le moteur, en deux gestes
qu'elle porte elle-meme.

1. **Au lancement** - demarrage assiste (deja prevu chemin B, Q1) : l'app lance
   `wsl.exe` pour reveiller WSL et demarrer le moteur-seul (le pont WS durci du
   Lot 1), en tir detache, puis se connecte en WS avec re-essai (backoff). Si un
   moteur tourne deja, le verrou single-instance (supervisor.mjs:4702) refuse le
   doublon et l'app se connecte a l'existant - le reveil est donc idempotent et
   sans danger.
2. **A la perte de connexion WS** (moteur tombe, WSL endormi) - re-wake : l'app
   detecte la rupture (agentHost `host.down`, ws.onclose:986-990), relance le
   meme reveil `wsl.exe` et se reconnecte en backoff. Un moteur mort est donc
   relance au prochain evenement de connexion, sans qu'aucun daemon ne tourne.

**Le pendant "moteur mort au crash" est couvert par ce re-wake** : apres un crash
(comme cette nuit), l'app relance le moteur a son prochain lancement ou a la
reconnexion. Pas besoin de superviseur externe.

**Cas "moteur pas pret"** = fenetre d'attente bornee (latence de reveil WSL +
boot du moteur), geree par le backoff de reconnexion (Q2) + un etat clair a
l'ecran (states.tsx a deja ConnectingState). Jamais une roue muette : soit
"demarrage du moteur...", soit "moteur injoignable" si l'attente expire.

**Un seul moteur, garanti par le noyau** : le verrou abstrait (supervisor.mjs:4702)
reste le garant d'unicite cote WSL. L'app ne spawn jamais un moteur concurrent
(chemin B) ; son reveil `wsl.exe` ne peut pas creer un 2e moteur (le verrou
refuse). Le conflit de verrou du 21/08 (deux instances d'app, deux moteurs) est
donc structurellement impossible ici - et c'est justement parce qu'on ne remet
PAS un daemon qui lancerait une 2e app.

### Garantie falsifiable G-launcher
Moteur volontairement eteint au lancement de l'app -> l'app AFFICHE un etat clair
("demarrage du moteur..." puis "moteur injoignable" si l'attente expire) et se
RETABLIT quand le moteur remonte, sans redemarrage de l'app. Falsification :
neutraliser le re-essai -> l'app reste figee sur un ecran d'attente muet -> rouge.

---

## Q5 - STT front-Windows <-> STT-WSL

### Ce que la cartographie etablit (agent Explore, references verifiees)
- Il n'y a **AUCUNE capture audio cote front** : pas de getUserMedia /
  MediaRecorder / plugin micro (recherche exhaustive, zero resultat ;
  `Composer.tsx` sans bouton d'enregistrement ; la seule icone micro est
  decorative, `Conversation.tsx:38-56`). Le "vocal" = notes vocales TELEGRAM.
- L'audio n'origine ni ne transite JAMAIS par le front : le connecteur Telegram
  (WSL) telecharge le `.oga` sur le disque WSL (connector.mjs:685, 694-696), le
  binaire ELF `berlioz-stt` (Linux-only, confirme `file`) transcrit
  (stt.mjs:32-41), le TEXTE revient au front pour AFFICHAGE via l'evenement
  `chat.inbound.update` (connector.mjs:745-756, rendu Conversation.tsx:66-81).

### Verdict : le STT survit trivialement a une WebView2 Windows
Rien de vocal ne passe par le front, dans aucun sens. Le pipeline reste
integralement en WSL, indifferent au moteur d'affichage. **Un seul point a
recabler** : la resolution de `BERLIOZ_STT_BIN` / `BERLIOZ_STT_MODEL`.
Aujourd'hui le front les resout (`agentHost.ts:892-902`, `resolveResource` sur le
bundle Tauri) et les injecte au spawn du sidecar (agentHost.ts:922-925) - chemin
A only. En chemin B, le front ne spawn plus le sidecar : `resolveResource`
rendrait des chemins Windows sans sens pour l'ELF Linux. Ces deux variables
doivent etre posees par le LANCEUR WSL du moteur (le reveil `wsl.exe` de l'app,
qui lance le moteur-seul, Q4),
en chemins Linux. Bonne nouvelle : `supervisor.mjs:3301-3308` lit deja
`process.env` directement et reverifie l'existence des fichiers - il suffit de les
lui donner cote WSL. Corollaire : le bundle Tauri Windows n'embarque PAS les
ressources STT (ce que le spike a deja fait, 372b7e8 - ce n'etait pas qu'un hack).

### Garantie falsifiable G-STT
Preuve POSITIVE : une note vocale Telegram est transcrite (texte affiche cote
front Windows) alors que le front est l'app Windows et le STT en WSL. Levier
"stt-env-non-transmis-au-lanceur-wsl" : le lanceur ne pose pas
BERLIOZ_STT_BIN/MODEL -> `supervisor.mjs:3308` desactive le STT (stt=null) -> la
note vocale n'est pas transcrite (marqueur, pas de texte) -> rouge.

---

## Q6 - Transition / non-regression

Principe : la voie Windows-native est GATEE derriere une selection de transport,
comme le drapeau `FORCE_WS` du spike (agentHost.ts:855, 917) mais en forme de
prod (config baked au build Windows, ou env). Consequences :
- La prod actuelle (main 7bdec9c, native via WSLg, isTauri + stdio) reste
  INCHANGEE et verte pendant toute la migration. Aucun lot ne touche le chemin
  stdio existant tant que le cutover (Lot 6) n'est pas valide.
- Le travail Canaux (deja sur main) n'est jamais touche : la migration part de
  7bdec9c et le garde en entier.
- Berlioz reste utilisable a chaque etape (WSLg jusqu'au cutover, bascule propre
  ensuite).

### Garantie falsifiable G-transition
A chaque lot : `tsc --noEmit` 0 + `vite build` 0 + la suite `test:sec` du domaine
touche verte + la non-reg du chemin existant (le mode dev/stdio marche toujours).
Un lot qui casserait le chemin actuel rougit avant merge.

---

## Q7 - Plan incremental en lots (depuis main 7bdec9c)

Chaque lot : petit, verifiable par lecture + build (ADR 25/08), garantie regle 9
falsifiable quand une garantie est livree, PAS de code avant checkpoint + GO
Matteo. Pace petit a petit (demande Matteo).

- **Lot 0 - SUPPRESSION sentinelle + socle chemin B** (1er lot CODE, sous GO).
  Les 2 branches doc stables sont deja mergees (faisabilite #106 b6908c0 +
  backlog-pendants #107 c0f69ec, main = c0f69ec). Reste la suppression de la
  sentinelle (decision Matteo 29/08). SCOPE REEL, plus large qu'un dossier -
  cartographie a la main (grep "sentinelle" reconcilie avec Jarvis) :

  a. **Le daemon** : repertoire `sentinelle/` (`sentinel.mjs`, `install/`, ses
     tests `test-sentinelle`/`test-survie-lancement`/`test-relance-automatique`)
     + scripts `package.json` correspondants (dont `test:sec`) + docs
     (INSTALLATION.md ; refs dans SUCCESSIONS.md/NON-VERIFIE.md).

  b. **Le fallback "droit d'agir par code-sentinelle" - une FEATURE, pas juste un
     cablage** (point souleve par Jarvis). Le mobile obtient le droit d'AGIR de
     DEUX facons : le chemin BUREAU (`accorderAgir`, pairing.mjs:166, verbe
     supervisor.mjs:3944, UI MobilePanel.tsx:492-529) - PRIMAIRE ; et un FALLBACK
     par code emis sur la page de la sentinelle (`reclamerAgirAvecCode`,
     mobile/octroi.mjs ; verbe supervisor.mjs:1406 ; route mobile server.mjs:547-561).
     Ce fallback n'existe QUE parce que la GUI bureau ne pouvait pas s'ouvrir sur
     WSL headless (charte de sentinel.mjs : "le droit d'AGIR ne s'accordait que
     depuis le bureau, lequel ne peut pas s'ouvrir sans DISPLAY").
     **DECISION (regle 13, pas d'orphelin) : la migration Windows-native rend la
     GUI bureau TOUJOURS disponible (fenetre native, fin de WSLg) - la raison
     d'etre du fallback disparait. On RETIRE le fallback code-sentinelle ; le
     chemin bureau `accorderAgir` SURVIT et devient toujours atteignable.** La
     capacite "accorder le droit d'agir a un telephone" n'est donc pas perdue,
     elle repasse par le bureau. C'est la meme migration qui supprime le daemon
     ET la condition qui rendait son fallback necessaire.
     A retirer avec : `mobile/octroi.mjs`, le verbe `reclamerAgir` + la route
     mobile + le lien de secours (`lienSentinelle` supervisor.mjs:1458-1472,
     route `sentinelleLien` server.mjs:563-571, `diagnostic_secours`
     server.mjs:198), `sentinelleUrl` (supervisor.mjs:1445), `ROSTER_SENTINELLE_URL`
     (pose agentHost.ts:924 - chemin A only, lu supervisor.mjs:1445/1461),
     `SENTINEL_DIR`/`~/.roster-sentinelle`, et le levier falsif
     `harnais-sans-sentinelle` (sabotage.mjs:152) + son cas dans le test de
     cloture mobile. (Reconciliation : Jarvis avait raison, l'URL est lue a
     supervisor.mjs:1445/1461, PAS 597 - le "597" de NON-VERIFIE.md est perime,
     cette ligne parle aujourd'hui du bus.)

  c. **Commentaires devenus faux** : `version-arbre.mjs:1-20` contraste sa mission
     avec celle de la sentinelle ("LA REDONDANCE AVEC sentinelle/sentinel.mjs EST
     VOULUE...") - faux apres suppression. Le MODULE reste (il repond a "quelle
     version je sers", garde legitime) ; seul son commentaire est nettoye. Idem
     `mobile/pairing.mjs:8` : commentaire d'ANALOGIE ("meme motif que l'intention
     d'arret de la sentinelle") qui devient bancal - tidy leger (garder le sens,
     retirer la ref morte), sans toucher au code de `accorderAgir`/appairage.

  d. **GARDE ANTI-HOMONYME (ne PAS toucher)** : `src/lib/non-classe.mjs:34-35`
     dit "le sentinelle" au sens de VALEUR SENTINELLE (le null-sentinel que
     `aggregate.mjs` pose pour un ordre sans projet), AUCUN rapport avec le
     daemon. La suppression se fait PAR SENS, jamais par grep aveugle sur la
     chaine "sentinelle".

  Gate : tsc/build 0 + `test:sec` (ampute des tests sentinelle) vert + non-reg
  mobile (cloture + droits) verte. Falsif : le levier `harnais-sans-sentinelle`
  disparait avec sa route ; les leviers mobiles restants (droits bureau) restent
  verts.

> **DECOUPAGE RESSERRE (arbitrage Matteo 29/08)** : 7 lots etaient trop longs. On
> passe a Lot 0 + 3. Deux principes : (a) PAS de durcissement multi-client du
> pont - la vraie app n'a qu'UN client, le bug mono-client ne mordait qu'avec la
> 2e connexion du BANC de test (cf Q2 revu) ; (b) le seul lot a vrai risque, le
> build empaquete, reste ISOLE. Les petits lots qui vont ensemble sont fusionnes,
> sans perdre la verifiabilite lot par lot.

- **Lot 1 - pont (reconnexion) + transport Windows + STT WSL-side** (WSL + front
  gate, PAS de build empaquete). Trois choses qui vont ensemble :
  1. **Pont** : sur le dev-bridge existant, garder SEULEMENT reconnexion + rejeu
     `supervisor.ready` (deja la, dev-bridge.mjs:41-43) ; le re-wake est cote app
     (Q4). PAS de routage multi-client, PAS d'auth (Q2 revu). **Gate falsifiable
     du lot** : MESURER que le forwarding localhost WSL->Windows atteint un port
     bound `127.0.0.1` (le spike a prouve `*:8790`, PAS loopback). Bind loopback
     UNIQUEMENT si la mesure passe ; sinon on tranche (garder `*` + parade). On
     ne suppose pas (regle 13).
  2. **Transport Windows** : flag de prod pour que le build Windows parle au
     moteur WSL en WS ; le chemin stdio/WSLg de main reste INTOUCHE (transition
     gatee, Q6).
  3. **STT WSL-side** : deplacer la resolution `BERLIOZ_STT_BIN/MODEL` du front
     (agentHost.ts:892-925) vers le lanceur WSL (Q5).
  Gate : tsc/build 0 + test:sec vert + la mesure forwarding-loopback ci-dessus.

- **Lot 2 - build empaquete Windows (ISOLE - le seul vrai risque)** :
  `tauri build` -> `.exe/.msi` qui se lance, rend, joint le moteur, recoit une
  VRAIE donnee (pid reel). C'est LE point NON-VERIFIE du spike. G-empaquete live
  (Matteo). Pas de POC early (decision Matteo 29/08). Surveiller C: (6,8%) - un
  `tauri build` mange des Go.

- **Lot 3 - launcher + STT-live + cutover** (integration finale, preuves live) :
  capacite Tauri `wsl.exe` ; au lancement l'app reveille WSL + se connecte avec
  backoff + re-wake sur perte de WS ; etat clair "moteur pas pret". G-launcher
  falsifiable (moteur eteint -> etat clair + retablissement). G-STT live (note
  vocale Telegram transcrite, front Windows). Puis CUTOVER : Windows-native
  devient le defaut pour Matteo, fin de la dependance WSLg (le "moteur up" est
  porte par l'app, aucun daemon) ; nettoyage spike (`spike/berlioz-windows-webview2-b`
  + `/tmp/berlioz-spike` + `C:\berlioz-spike`) ; re-sourcer verify/fenetre-deploiement
  sans la sentinelle (surete d'arbre prod, mise DORMANTE au Lot 0) ; docs a jour.

---

## Garanties (regle 9) - recapitulatif
| Garantie | Preuve positive | Levier de falsification |
|---|---|---|
| G-loopback (Lot 1) | app joint le moteur sur 127.0.0.1 (pid reel) | forwarding n'atteint pas loopback -> mesure echoue, pas de bind aveugle |
| G-empaquete | .exe rend + vraie donnee (live) | moteur eteint -> "injoignable", pas d'ecran vert |
| G-launcher | etat clair + retablissement | re-essai neutralise -> figement muet |
| G-STT | note vocale transcrite AFFICHEE au front Win (bulle "done") | env STT non transmis -> stt=null -> `state:error` -> "transcription impossible" AFFICHE au front (jamais un vide muet, regle 9) ; prouve live 30/08 |
| G-transition | tsc+build+test:sec verts par lot | lot cassant le chemin actuel -> rouge |
| non-reg moteur | moteur inchange, reste WSL | (structurel : le moteur n'est pas touche) |

## Decisions de Matteo (29/08) - actees
1. **Chemin B** confirme (moteur WSL independant + WS + demarrage assiste).
2. **Sentinelle supprimee definitivement** (Lot 0) : plus de daemon, moteur up
   porte par l'app (Q4).
3. **Capacite Tauri `wsl.exe` autorisee** (au Lot 4, changement de config shell).
4. **Pas de POC empaquete early** : l'empaquete est prouve dans son Lot (3).

## NON-VERIFIE a ce stade (regle 13)
- Le build empaquete (Lot 3) : non produit.
- Le routage par connexion du pont durci : concu, pas encore code ni mesure.
- Le demarrage assiste + re-wake via `wsl.exe` (reveil WSL, backoff, re-wake sur
  perte de WS) : plausible, non mesure (le spike a lance le dev-bridge a la main,
  pas via l'app).
- Le risque d'orphelin du chemin A (tuer wsl.exe laisse le node WSL) : non mesure
  (argument pour B, pas contre A prouve). Sans objet en pratique puisque chemin B
  est retenu et le reveil est detache (pas de propriete de cycle de vie).
- Mode reseau WSL "mirrored" : non teste (le forwarding est prouve en config
  actuelle seulement).
