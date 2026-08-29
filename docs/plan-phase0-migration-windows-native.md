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
- Garder le moteur up : sentinelle EXISTANTE (`sentinelle/`), service systemd user `Restart=always` (`sentinelle/install/roster-sentinelle.service`), relance au crash, page d'etat 8791, independante du moteur.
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
- L'infra "garder le moteur vivant" EXISTE deja et est concue pour un moteur
  INDEPENDANT, supervise de l'exterieur : la sentinelle (systemd user,
  `Restart=always`), qui "n'importe RIEN de Roster" par principe
  (sentinel.mjs:7-12). C'est exactement le modele du chemin B.
- Cout de cycle de vie deja mesure cote A : un rechargement de page NE tue PAS le
  sidecar enfant, qui survit avec le verrou de workspace et fait refuser le
  superviseur suivant (agentHost.ts:954-966, constate le 21/07). Chemin A ajoute
  `wsl.exe` par-dessus : tuer l'enfant Tauri (wsl.exe) ne tue pas forcement le
  node A L'INTERIEUR de WSL -> risque d'orphelin qui garde le verrou. NON MESURE,
  mais c'est une aggravation d'un probleme deja constate.

### Recommandation : CHEMIN B, avec demarrage assiste (hybride)
Le chemin B est le choix architecturalement coherent :
1. Il epouse le singleton + la sentinelle deja en place (le moteur EST fait pour
   etre independant et supervise de l'exterieur).
2. Il resout STRUCTURELLEMENT le couplage cycle-de-vie qui mord deja en chemin A
   (rechargement -> orphelin -> verrou), parce que l'app n'est plus proprietaire
   du moteur : elle se reconnecte, elle ne respawn jamais un concurrent.
3. Transport prouve au spike, zero capacite shell cote Tauri pour le coeur.

Pour garder UN GESTE cote Matteo (sa priorite), on ajoute un **demarrage
assiste** : au lancement, l'app verifie que le moteur repond ; s'il ne repond
pas, elle "reveille" WSL via `wsl.exe` (ce qui demarre systemd -> la sentinelle
-> le moteur) puis se connecte avec re-essai. Ce `wsl.exe` est un tir detache
(fire-and-forget), SANS couplage stdio ni propriete du cycle de vie - il ne
recree pas le probleme du chemin A. Il demande la capacite `wsl.exe` (Lot 4),
mais le coeur (transport WS) n'en depend pas.

Chemin A reste le repli si une mesure du POC (voir fin) montre que le demarrage
assiste ne tient pas ; il reutilise le transport stdio existant, au prix de la
capacite wsl.exe + traduction de chemin + le risque d'orphelin ci-dessus.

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

### Ce qu'il faut durcir (mesure live du 29/08, 2 sondes)
Le dev-bridge est mono-client par conception (dev-bridge.mjs:3, 33, 46) : il route
TOUTE sortie du superviseur vers le SEUL dernier client connecte. Mesure : A
envoie `agent.list id=42` apres que B se branche -> B recoit la reponse de A
(+414ms). `supervisor.ready`, lui, est deja rejoue a chaque client (dev-bridge.mjs:41-43).

Le pont de prod doit donc :
1. **Router les reponses RPC par connexion** (chaque reponse revient au client qui
   a emis la requete). C'est le defaut central mesure.
2. **Reconnexion** cote app (backoff) : une coupure WSL/reseau ne doit pas figer
   l'app ; a la reconnexion, rejeu de `supervisor.ready` (deja fait) + relecture
   des listes (loadLists, useRoster.ts:699-703).
3. **Rester compatible dev** : le mode navigateur (`pnpm dev` + dev-bridge) doit
   continuer a marcher a l'identique en client unique.

### Garantie falsifiable G-pont
Levier de sabotage "pont-route-au-dernier-client" (reintroduit le routage
mono-client) : sous levier, le test 2-clients (A et B recoivent CHACUN leur
reponse) rougit ; sans levier, il passe. C'est exactement la mesure du 29/08,
transformee en test permanent.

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

### La brique existe deja : la sentinelle (mesure)
`sentinelle/install/roster-sentinelle.service` : service systemd USER,
`Restart=always`, `WantedBy=default.target`, lance
`node .../sentinelle/sentinel.mjs`. La sentinelle surveille sa cible et la relance
si elle PLANTE (jamais apres un arret volontaire), sert une page d'etat sur 8791
meme cible morte, est independante par principe (sentinel.mjs:1-19).

### Reconciliation OBLIGATOIRE : pourquoi elle a ete retiree le 21/08 (regle 13)
Re-proposer une brique retiree sans traiter la raison du retrait serait un
comportement orphelin. Etat et cause, MESURES :
- **Etat actuel** : non installee. `systemctl --user is-active` = inactive,
  `is-enabled` = not-found ; `docs/NON-VERIFIE.md:734-736` note meme qu'elle n'a
  JAMAIS tourne sur ce poste (aucune unite installee). Le "retrait du 21/08" est
  donc une DECISION de ne pas l'activer, pas un changement de code (aucun commit
  sentinelle apres le 03/08, `git log -- sentinelle/`).
- **Ce qu'elle lance REELLEMENT** (correction d'une memoire fausse) : sa cible par
  defaut est `argv: ["pnpm", "tauri", "dev"]`, cwd `~/projets/berlioz`
  (sentinel.mjs:199, inchange depuis l'origine 7d6387d du 20/07 - seul le cwd a
  suivi le renommage). Elle ne lance NI un "dev-bridge" (memoire Jarvis
  `reference_berlioz_relevement_sentinelle` a corriger) NI un moteur nu : elle
  lance **l'APP ENTIERE**, qui spawn son moteur en enfant stdio.
- **Cause du conflit du 21/08, structurelle** : puisqu'elle lance une instance
  d'app complete, cette app spawn SON moteur, qui prend le verrou single-instance
  du workspace `~/AgentDesk` (supervisor.mjs:4702). Quand Matteo lance AUSSI son
  app, celle-ci veut spawn un 2e moteur -> refuse par le verrou. Deux instances
  d'app, deux moteurs, un seul verrou. La relance auto (`Restart=always`) rendait
  le blocage permanent.

### Pourquoi le chemin B LEVE la cause (argument fort, a acter)
En chemin B, l'app Windows est un CLIENT WS pur : elle ne spawn JAMAIS de moteur
(Q1). Et la sentinelle est **reconfiguree** - son `argv` est prevu configurable
(sentinel.mjs:206) - pour lancer non plus `pnpm tauri dev` mais le **moteur-seul**
(le pont WS durci du Lot 1, qui embarque le supervisor). Resultat : il existe
EXACTEMENT UN moteur, celui de la sentinelle ; l'app s'y connecte. Plus de 2e
moteur, donc plus de dispute de verrou. **La cause meme du retrait du 21/08
disparait par construction** - et ce n'est pas un contournement, c'est la
consequence directe de faire de l'app un client. C'est meme un argument DE PLUS
pour le chemin B.

### Sequencement (la parade contre une rechute pendant la transition)
Le danger : re-activer la sentinelle AVANT le cutover, alors que Matteo lance
encore l'app WSLg (qui spawn son moteur), rejouerait exactement le conflit du
21/08. Donc :
- La sentinelle reste DESACTIVEE pendant toute la transition (etat actuel, on n'y
  touche pas).
- Elle n'est installee + activee + lingered qu'au **cutover** (Lot 6), avec la
  cible reconfiguree sur le moteur-seul, jamais avant. C'est une decision qui
  modifie le demarrage machine : consentement EXPLICITE de Matteo (INSTALLATION.md
  l'exige), zone Matteo.
- Consequence sur le pendant du crash : le moteur mort au crash serait relance
  automatiquement UNE FOIS la sentinelle activee au cutover. Avant ca, la relance
  reste manuelle - re-activer la sentinelle actuelle (cible = app) pour "regler"
  le pendant tout de suite rejouerait le conflit. Le pendant est donc traite AU
  cutover, pas avant. (Corrige mon Lot 0 initial, qui proposait l'install trop tot.)

### Reveil de WSL
WSL2 ne "boote" pas seul ; systemd (donc la sentinelle) ne demarre qu'au premier
process WSL. Le demarrage assiste (Q1) couvre ca : l'app lance `wsl.exe` au
demarrage -> WSL + systemd + sentinelle + moteur montent -> l'app se connecte avec
re-essai. Cas "moteur pas pret" = fenetre d'attente bornee (latence de boot WSL),
geree par le backoff de reconnexion (Q2) + un etat clair a l'ecran (states.tsx a
deja ConnectingState).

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
doivent etre posees par le LANCEUR WSL du sidecar (la sentinelle / le service),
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

- **Lot 0 - socle (infra + docs, zero code produit)** : merger les 2 branches doc
  (bundle, merge-approval Matteo). On NE touche PAS a la sentinelle ici : son
  install/activation est repoussee au cutover (Lot 6) avec sa cible reconfiguree
  sur le moteur-seul - l'activer maintenant (cible = app entiere) rejouerait le
  conflit de verrou du 21/08 (voir Q4). Etat verifie : desactivee
  (`systemctl --user is-active` = inactive), on la laisse ainsi.

- **Lot 1 - pont WS de prod durci (WSL-side, backend-pur)** : routage des reponses
  par connexion + reconnexion + rejeu ready ; compatible dev (client unique
  inchange). G-pont falsifiable (levier mono-client -> test 2-clients rougit).
  main intouche.

- **Lot 2 - selection de transport Windows + STT WSL-side (front + lanceur,
  gate)** : flag de prod pour que le build Windows parle au moteur WSL en WS ;
  chemin stdio/WSLg de main intouche ; deplacer la resolution
  BERLIOZ_STT_BIN/MODEL vers le lanceur WSL. tsc/build 0.

- **Lot 3 - build empaquete Windows** : `tauri build` -> `.exe/.msi` qui se lance,
  rend, joint le moteur, recoit une vraie donnee. G-empaquete live (Matteo).
  (Sous-risque 3a - compile+lance+rend - candidat POC jetable early, voir ci-dessous.)

- **Lot 4 - launcher / demarrage assiste** : capacite `wsl.exe` ; au lancement,
  l'app reveille WSL + se connecte avec backoff ; etat clair "moteur pas pret" ;
  un geste. G-launcher falsifiable (moteur eteint -> etat clair + retablissement).

- **Lot 5 - validation STT** : G-STT live (note vocale Telegram transcrite, front
  Windows). Levier env-absent.

- **Lot 6 - cutover + nettoyage** : Windows-native devient le defaut pour Matteo,
  fin de la dependance WSLg. **Sentinelle** : reconfigurer son `argv` sur le
  moteur-seul (le pont durci du Lot 1, avec les env BERLIOZ_STT_BIN/MODEL du Q5),
  puis installer + activer + linger AVEC consentement explicite Matteo - c'est ici,
  et seulement ici, que "moteur toujours up" + la relance auto post-crash
  deviennent surs (la cause du 21/08 est levee, cf Q4). Preuve : la sentinelle
  relance le moteur apres un kill (tests existants
  `sentinelle/test-relance-automatique.mjs`, `test-survie-lancement.mjs`), ET
  l'app de Matteo lancee ensuite se connecte sans conflit de verrou (un seul
  moteur). Nettoyage spike (branche `spike/berlioz-windows-webview2-b` +
  `/tmp/berlioz-spike` + `C:\berlioz-spike`) ; docs a jour.

---

## Garanties (regle 9) - recapitulatif
| Garantie | Preuve positive | Levier de falsification |
|---|---|---|
| G-pont | 2 clients, chacun ses reponses | routage mono-client -> starvation |
| G-empaquete | .exe rend + vraie donnee (live) | moteur eteint -> "injoignable", pas d'ecran vert |
| G-launcher | etat clair + retablissement | re-essai neutralise -> figement muet |
| G-STT | note vocale transcrite (front Win) | env STT non transmis -> stt=null |
| G-transition | tsc+build+test:sec verts par lot | lot cassant le chemin actuel -> rouge |
| non-reg moteur | moteur inchange, reste WSL | (structurel : le moteur n'est pas touche) |

## Decisions qui appartiennent a Matteo
1. Confirmer **chemin B** (reco motivee ci-dessus) vs chemin A.
2. **Consentir a re-activer la sentinelle AU CUTOVER** (Lot 6), avec sa cible
   reconfiguree sur le moteur-seul - modifie le demarrage machine,
   INSTALLATION.md l'exige explicite. Zone Matteo. (La cause de son retrait du
   21/08 est levee par le chemin B, cf Q4.)
3. Autoriser (au Lot 4) l'ajout de la **capacite Tauri `wsl.exe`** (changement de
   config shell, structurel).

## POC jetable propose (ask-first, HARD-GATE)
Pour lever tot le plus gros inconnu (Q3, le build empaquete), je propose un POC
JETABLE : produire un `tauri build` empaquete sur Windows (sous-risque 3a), qui
confirme seulement que le `.exe` se compile + se lance + rend (sans moteur). Cout
faible (le build dev a deja compile la coquille), gain : le NON-VERIFIE le plus
lourd tombe avant d'engager les lots. **Je ne le lance PAS sans ton GO** (regle
HARD-GATE : POC seulement si je demande avant). Surveiller C: (6,8%) - un
`tauri build` empaquete mange des Go.

## NON-VERIFIE a ce stade (regle 13)
- Le build empaquete (Lot 3 / POC 3a) : non produit.
- Le routage par connexion du pont durci : concu, pas encore code ni mesure.
- Le demarrage assiste via `wsl.exe` (reveil WSL + backoff) : plausible, non
  mesure (le spike a lance le dev-bridge a la main, pas via l'app).
- Le risque d'orphelin du chemin A (tuer wsl.exe laisse le node WSL) : non mesure
  (argument pour B, pas contre A prouve).
- Mode reseau WSL "mirrored" : non teste (le forwarding est prouve en config
  actuelle seulement).
- Le conflit de verrou du 21/08 comme INCIDENT reel vecu vs RISQUE de conception :
  la cause structurelle est mesuree (la sentinelle lance `pnpm tauri dev` ->
  moteur -> verrou, sentinel.mjs:199 + supervisor.mjs:4702), mais `NON-VERIFIE.md`
  dit que la sentinelle n'a jamais tourne sur ce poste. Que le 21/08 ait ete un
  incident observe ou une decision preventive n'est pas tranche ici, et ne change
  pas la parade (chemin B leve la cause dans les deux cas).
