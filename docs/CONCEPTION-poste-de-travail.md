# Conception : le Poste de travail des agents Berlioz

Ordre : 2026-09-07-1031-claudette-berlioz-poste-lot0-sondes. Auteur : Claudette.
Base : main aeb1910. Statut : Lot 0 (sondes + plan re-valide), AVANT tout code moteur.

Ce document reprend la spec de cadrage (Jarvis/Matteo, 07/09) et la confronte aux
mesures S1-S5 + S2 et au code reel du moteur. Regle 13 : chaque chiffre porte sa
trace (script sous `docs/mesures/`, date, machine de Matteo).

---

## 1. Objectif et decisions cadre

Donner a TOUS les agents heberges par Berlioz un champ d'action complet : web
public, web connecte dans le VRAI Chrome Windows de Matteo, actions web, lecture
et action sur le bureau Windows, sur sa session ouverte meme quand il travaille.

Decisions Matteo (07/09, validees en chat) :
- Tous les agents, tous les pouvoirs.
- Aucun garde-fou d'approbation sur ces outils. SEUL un journal des actions.
- Tout local et gratuit. Jarvis heberge = cobaye.
- Conflits entre agents non problematiques : verrou minimal suffit.
- Firecrawl et Agent-Reach ecartes.

---

## 2. Mesures conditionnantes (07/09, machine de Matteo)

Toutes les sondes sont sous `docs/mesures/` (jetables). Environnement mesure :
WSL2 Ubuntu, python.exe Windows 3.13.12 (`C:\Users\MatteoLEPIETRE\AppData\Local\
Programs\Python\Python313\`), Chrome Windows, WSLInterop `enabled`, ecran unique
1920x1080 a 125% (GetDpiForSystem=120).

### S1 - Pont stdio python.exe via interop (sonde `s1-pont/`)
- Formes d'invocation : les QUATRE marchent (chemin WSL brut `/home/...`, chemin
  UNC `wslpath -w`, `-c` inline, script via stdin). Forme canonique retenue :
  UNC via `wslpath -w` (independante du cwd). Le chemin brut marche depuis un cwd
  WSL, mesure a l'appui, mais on ne s'y fie pas.
- Demarrage (spawn python.exe interop -> pont pret) : 157-179 ms (python.exe
  chaud). Un tout premier lancement a froid peut etre plus haut : NON MESURE a
  froid.
- Latence ping aller-retour NDJSON : mediane 0,19-0,21 ms, p90 0,31-0,34 ms, max
  0,63 ms. Sous la milliseconde sur le pipe stdio interop.
- Charge 2 Mo : 2 000 000 octets -> base64 2 666 668 -> redecode a 2 000 000
  exactement, sha256 IDENTIQUE des deux cotes (integre), aller-retour ~40 ms.
  Aucune corruption.
- Survie 30 min : OK. 08:40:26 -> 09:11:05 (30 min 39 s), ping/60s, 32 ticks,
  0 echec, pont vivant tout du long (jamais crashe), RTT 1-4 ms constant, arret
  propre. Trace `docs/mesures/s1-pont/s1-survie.log`.
- GOTCHA (condition de survie) : stdout python.exe est en cp1252 par defaut et
  CRASHE sur un caractere non-cp1252 (mesure : `UnicodeEncodeError` sur un titre
  de fenetre contenant U+200E). Le pont de prod DOIT forcer
  `sys.stdout.reconfigure(encoding="utf-8", newline="\n")`. Un pont qui manipule
  du texte d'UI et n'a pas ce reglage meurt en silence a la premiere chaine
  unicode. C'est un cas G3 (mort du pont).

### S3 - pip install sans admin (sonde `s3-pip.log`)
- `python.exe -m pip install --user pywinauto pyautogui mss` : OK, exit 0, 52,8 s
  (telechargements + build de 6 wheels depuis sdist). AUCUN admin requis.
- Installe : pywinauto 0.6.9, pyautogui 0.9.54, mss 10.2.0 + deps (comtypes
  1.4.16, pywin32 312, six 1.17.0, pymsgbox, pygetwindow, pyscreeze, pytweening,
  mouseinfo, pyrect, pyperclip). Cible : user-site
  `C:\Users\MatteoLEPIETRE\AppData\Roaming\Python\Python313\`.
- Warnings PATH (scripts .exe hors PATH) : benins, on importe les modules.
- NOTE : Pillow n'est PAS tire. `pyautogui.screenshot` l'exigerait -> on capture
  via `mss` (pixels bruts, pas de Pillow). Cadre le choix de mss.

### S4 - Capture ecran + arbre UIA (sonde `s4-uia/`)
- Capture `mss` plein ecran 1920x1080 : 6 220 800 octets bruts (BGRA), mediane
  32,9 ms (premier grab a froid 195 ms). Cheap en wall-clock.
- Arbre UIA (pywinauto) : import + codegen comtypes = 766 ms UNE fois par process
  pont ; `Desktop(uia)` negligeable ensuite.
- Explorer ("Explorateur de fichiers", ouvert puis referme par la sonde) : arbre
  UIA COMPLET = 183 noeuds, profondeur 8, 930 ms.
- Chrome : arbre coupe au cap de 400 noeuds a 640 ms, 33 encore en file
  (profondeur 17). L'arbre complet est bien plus grand (plusieurs secondes).
  -> VALIDE la separation d'archi : lire le contenu de page Chrome par UIA Windows
  serait couteux, d'ou le backend extension dedie (paliers 2-3).
- DEUX AXES de cout (a ecrire dans les descriptions d'outils) : en wall-clock la
  capture (33 ms) bat un arbre UIA complet (930 ms) ; mais l'arbre est moins cher
  pour l'AGENT (texte structure vs tokens vision d'une image 2,6 Mo, sous quota
  Max) et rend des cibles cliquables. L'ordre "arbre avant capture" est donc juste
  sur l'axe token/actionnabilite, pas sur l'axe wall-clock. Les deux sont vrais.

### S5 - Clic + saisie sur fenetre reelle (sonde `s5-notepad/`)
- Prise de focus depuis un process lance par l'interop WSL : ECHOUE
  (`foreground_est_notepad: false`). Foreground-lock Windows : un process en
  contexte d'arriere-plan ne peut pas voler le premier plan.
- Consequence mesuree, avec collateral REEL : la frappe globale (pyautogui,
  SendInput) est partie vers la fenetre qui ETAIT au premier plan (un dialogue
  "Securite Windows"), pas vers Notepad. Le nettoyage Ctrl+A/Suppr aussi. De plus,
  Notepad Win11 etant mono-instance, le `taskkill` de nettoyage a ferme le
  Bloc-notes existant de Matteo (contenu prive non sauvegarde ; recuperable par la
  restauration de session Notepad). INCIDENT documente, lecon actee.
- CONCLUSION S5 : l'input GLOBAL (SendInput) depuis l'interop est inutilisable ET
  dangereux (mauvaise fenetre, collateral sur la session vivante de Matteo).
- Contre-controle POSITIF, sur une fenetre Win32 isolee que la sonde possede
  (`s5-notepad/cible-win32.py`, controle EDIT natif) :
  - `WM_SETTEXT` cible sur le HWND du controle : ecrit et relu (WM_GETTEXT)
    a l'identique, 2,1 ms, focus INCHANGE.
  - `WM_CHAR` cible (frappe simulee vers le controle precis) : relu a l'identique,
    200 ms, focus INCHANGE.
  - UIA ValuePattern.SetValue : erreur de nom de methode dans la sonde (pas un
    echec du mecanisme). NON TESTE proprement, a valider en Lot 2.
- CORRECTION (reserve Jarvis 07/09) : S5 a mesure un echec de PRISE DE FOCUS
  PROGRAMMATIQUE (`SetForegroundWindow`, bloque par le foreground-lock), qu'il ne
  faut PAS generaliser a tout `SendInput`. Un CLIC souris `SendInput` aux
  coordonnees part vers la fenetre SOUS le curseur et l'active comme un humain -
  ce n'est pas soumis au meme verrou. Le mode pixel (dernier recours pour "toutes
  les apps" : canvas, jeux, Electron sans UIA) = clic aux coordonnees PUIS frappe.
- S5c (mode pixel, sur cible-win32 que la sonde possede, sans taskkill) - DEUX temps :
  - 1er passage (dialogue Securite Windows / secure desktop actif) : la regle de
    correctness a REFUSE de cliquer parce que la fenetre sous le curseur n'etait pas
    la cible attendue (`WindowFromPoint != hwnd cible`) -> la regle FONCTIONNE, et le
    refus a evite un clic hors cible.
  - 2e passage MESURE (07/09 18h33, bureau libre, `s5c-pixel.py`, Matteo devant
    l'ecran) : clic SendInput aux coordonnees du centre de la cible -> `clic_a_donne_
    focus_a_ma_fenetre = true` (`GetForegroundWindow` 853214 avant -> 4262156 apres =
    le HWND de la cible) PUIS frappe globale SendInput -> `frappe_ok = true` (le
    controle relu == le marqueur tape). Le clic prend donc le focus comme un humain
    (pas soumis au foreground-lock de `SetForegroundWindow`) et la frappe globale
    atteint alors la bonne fenetre. Erreur benigne WNDPROC/WPARAM au `WM_CLOSE` de
    nettoyage, sans effet sur la mesure. VERDICT : **pixel = clic + frappe** (etabli),
    ce qui corrige le defaut S5 "input global inutilisable" - il l'etait pour une
    PRISE DE FOCUS programmatique, pas pour un clic qui active la fenetre sous le
    curseur.
- CONSTAT bureau securise : un dialogue UAC/securite/Hello isole l'entree (secure
  desktop). `SendInput` ne le traverse pas (design Windows). Limite reelle pour
  "agir pendant que Matteo travaille" : quand un tel dialogue est actif, aucun
  agent ne peut agir sur le bureau. A signaler par `poste_capacites`.
- GOTCHA DPI (mesure S5c) : conscience DPI MELANGEE entre le pont et l'app cible
  corrompt les coordonnees. A 125%, un process per-monitor-v2 lisant le
  `GetWindowRect` d'une app DPI-unaware recoit des coordonnees virtualisees
  (centre calcule hors de la fenetre). Le pont DOIT etre per-monitor-v2 ET traiter
  les cibles a echelle differente ; sinon le clic pixel vise a cote.
- REGLE DE CORRECTNESS pour le backend (demande Jarvis, ce n'est PAS un garde-fou
  d'approbation) : avant toute frappe GLOBALE, verifier `GetForegroundWindow ==
  cible attendue` (et pour un clic, `WindowFromPoint(coord) == cible`), sinon
  REFUSER avec raison. But : ne pas taper dans la mauvaise fenetre. Deja prouve
  utile en S5c (le refus a evite un clic hors cible).
- VERDICT : (1) PRIMAIRE = ciblage par message sur un controle precis (UIA
  element -> HWND -> Post/SendMessage, ou UIA Invoke/ValuePattern) - mesure, ne
  vole pas le focus, compatible "agir pendant qu'il travaille". (2) REPLI PIXEL
  (canvas/jeux/Electron sans UIA) = clic SendInput aux coordonnees PUIS frappe,
  SOUS la regle de correctness ci-dessus. Statut clic->focus->frappe : **MESURE le
  07/09 18h33** (S5c 2e passage, bureau libre, `s5c-pixel.py`) : clic + frappe, les
  deux passent (focus 853214->4262156, controle relu == marqueur). Le repli pixel
  fonctionne sur bureau libre. LIMITE inchangee : sur bureau securise (dialogue
  UAC/securite/Hello), `SendInput` ne traverse pas le secure desktop - aucun agent
  n'agit alors, `poste_capacites` le signale. JAMAIS de frappe globale sans verifier
  la cible d'abord (regle de correctness ci-dessus).

### S2 - Chrome connecte -> port WSL (sonde `s2-navigateur/`)
- PORTEUR : un process Windows joint un listener WSL via `127.0.0.1:PORT` sur un
  port ARBITRAIRE (19878 teste, pas seulement le 8790 beni). Windows->127.0.0.1
  OK, Windows->localhost OK. C'est le sens "Windows -> WSL" (relais localhost
  WSL2) que berlioz.exe utilise deja pour 8790. Le transport de l'extension est
  donc viable.
- CDP sur profil par defaut : bloque (Chrome 136+, mesure Jarvis anterieure). Le
  flag `--cdp-endpoint` de Playwright MCP existe mais ne s'applique pas au vrai
  profil de Matteo -> le mode EXTENSION est le seul viable. Cela justifie l'archi.
- Playwright MCP `--extension` (v0.0.80) : tourne en WSL, "Listening on
  http://localhost:19879", endpoint `/mcp` (+ `/sse` legacy), bind 0.0.0.0 OK.
  Se connecte aux ONGLETS EXISTANTS via la "Playwright Extension" (sessions
  connectees). Fit MCP-natif, maintenu Microsoft.
- OpenCLI `@jackwener/opencli` (v1.8.7) : meme patron (extension Browser Bridge +
  micro-daemon local), oriente "drive ton Chrome connecte pour un agent IA", mais
  plus large (hub CLI) et moins aligne MCP.
- RECOMMANDATION : Playwright MCP `--extension` en primaire, OpenCLI en repli.
- GATE : les DEUX exigent le chargement d'une extension dans le VRAI Chrome de
  Matteo pour verification finale. NON FAIT (ordre : prevenir Jarvis avant de
  toucher son Chrome). Verification in-Chrome deferee au Lot 3.

---

## 3. Architecture, re-validee contre le code reel (agent-child.mjs @ aeb1910)

Architecture B : un serveur MCP EN-PROCESS `poste` dans le moteur, monte pour tout
agent, outils preapprouves, journalises, 3 backends. Confrontation au code :

### 3.1 Le montage (le seul qui marche, deja mesure dans le depot)
`agent-child.mjs:206-212` porte la mesure fondatrice (vecteur
`test-mcp-canal-e2e.mjs`, 24/07) : un MCP declare dans le `settings.json` d'un
agent n'est JAMAIS lu par le CLI ; la SEULE porte fonctionnelle est un serveur
`createSdkMcpServer` en-process. `poste` reprend donc le motif exact de
`roster-bus` (`agent-child.mjs:107`), y compris l'aller-retour IPC.

Point de montage : `buildSessionOptions` -> objet `mcpServers`
(`agent-child.mjs:780-797`). `poste` s'ajoute a cote de `berlioz-arbitrage` et
`roster-bus`, monte POUR TOUS LES AGENTS (decision "tous agents, tous pouvoirs"),
contrairement a `berlioz-projet`/`berlioz-agent` qui restent sous le gate
`outilsProjet` de l'intendant.

### 3.2 Aucune interference avec l'isolation des connecteurs
`poste` est un serveur en-process, pas un connecteur claude.ai ni un MCP local
declare. `strictMcpConfig` (`agent-child.mjs:818`) ne ferme que .mcp.json,
reglages, plugins et l'auto-fetch des connecteurs claude.ai : il ne touche PAS les
serveurs en-process (roster-bus/arbitrage montent quel que soit strict). Donc :
- monter `poste` n'affecte pas `reglagesConnecteurs`/`connecteursDe`
  (`mcp/connecteurs-par-agent.mjs:116,138`) ni le strict-leve-ou-garde ;
- reciproquement, un agent strict (sans connecteur attribue) voit quand meme
  `poste`. La propriete "strict leve pour agent a connecteurs, garde sinon" reste
  intacte. A confirmer a sec en Lot 2 (test d'assemblage buildSessionOptions).

### 3.3 Pre-approbation sans prompt (decision "aucun garde-fou")
Les outils `poste_*` rejoignent `outilsPreApprouves` (`agent-child.mjs:510-516`),
comme l'arbitrage : `decisionOutil` (`agent-child.mjs:531-540`) les rend alors
`allow` immediat, sans prompt humain, sous `permissionMode:"auto"`. Le garde
catastrophe (`estCatastrophe`) reste PLANCHER : un `poste_shell` recevant une
commande clairement catastrophique doit tout de meme etre deny (a cabler dans le
backend, pas contourne). DECISION Jarvis 07/09 : le plancher existant RESTE - c'est
un deny de commandes destructrices MACHINE, pas une approbation, donc il ne
contredit pas "aucun garde-fou d'approbation". Matteo tranchera s'il veut le lever.
Cablage Lot 2 : le garde catastrophe s'applique a l'argument d'un `poste_shell`
(par construction du backend), pas seulement au tool `Bash` natif.

### 3.4 Surfacage et ordre de cout
Chaque outil surface se declare dans `CAPACITES_NATIVES_BERLIOZ`
(`agent-child.mjs:600-628`), une entree par capacite, avec l'ordre de cout dans la
description (texte avant image, shell avant clic, arbre d'accessibilite avant
capture, recherche avant fetch, fetch avant navigateur) et un `levierFalsif`
optionnel pour les garanties (regle 9). Precision issue de S4 : dire les DEUX axes
(token/actionnabilite ET wall-clock) pour que l'agent ne lise pas "capture = plus
chere" comme une contre-verite quand elle est plus rapide en horloge.

### 3.5 Propriete du pont et de l'extension : le SUPERVISEUR, pas l'agent-child
Comme les canaux `projet-out`/`arbitrage-out`, le `poste-out` est traite cote
superviseur (`supervisor.mjs`, `child.on("message")` @ 2009, branches `else if`
@ 2258/2407/2441/2472). Le pont python longue-vie et la connexion navigateur sont
DETENUS PAR LE SUPERVISEUR (un seul pont partage par tous les agents heberges,
relance s'il meurt), l'outil en-process ne fait que l'IPC. Motif identique a
l'identite d'expediteur imposee : l'attribution du journal d'action reste posee
par le superviseur (l'agent ne choisit pas a qui ses actions sont imputees).

Insertion : une branche `else if (msg.type === "poste-out")` dans le handler
`supervisor.mjs:2009`, qui route vers le backend (web / windows / navigateur) et,
pour le backend windows, dialogue avec le pont python detenu par le superviseur.

---

## 4. Plan de lots 1-4 (re-valide)

- Lot 1a - Palier 1 (natif), LIVRE le 07/09. Serveur `poste` en-process monte
  pour TOUS les agents (mcpServers, hors champ strictMcpConfig) ; outils
  pre-approuves (`outilsPreApprouves` etendu) ; surface `CAPACITES_NATIVES_BERLIOZ`.
  `poste_capacites` (par palier : dispo ou non ET pourquoi), `poste_web_lire`
  (URL -> markdown, reducteur local sans dep), journal detenu par le superviseur
  (attribution imposee). Backends cote superviseur (`poste-out`). G1 falsifiable a
  sec (`test-poste.mjs`, levier `poste-backend-absent`) + 3 leviers de cablage
  (`test-poste-wiring.mjs` : montage/preapprobation/surfacage). Modules :
  `sidecar/src/poste/{serveur,capacites,journal,backend-web}.mjs`.
- Lot 1b - "Carte des chemins" (addendum Matteo 07/09), LIVRE le 07/09
  (`sidecar/src/poste/carte.mjs`, injectee dans agent-child, rendue par
  poste_capacites cote superviseur, `test-carte.mjs`). Calculee au montage de
  session depuis les registres (connecteurs-par-agent, skills-plugins-par-agent,
  mcp declares, capacites poste), injectee dans systemPrompt.append a cote de
  l'annuaire des pairs : une ligne par famille de tache avec le chemin exact
  (web public -> WebSearch/WebFetch/poste_web_lire ; mails -> Gmail natif ;
  Drive/Docs ; Agenda ; page connectee -> poste_nav_* au Lot 3 ; fichier/commande
  -> poste_shell ; app Windows -> fenetres/arbre/saisie ciblee/capture ; message a
  Matteo -> bus canal telegram). Une famille absente apparait "indisponible :
  <raison>", jamais omise. `poste_capacites` rend la meme carte a la demande. G4 :
  la carte ne cite jamais un outil que la session ne monte pas (levier : retirer
  un connecteur -> la ligne passe indisponible ; temoin positif : ajouter Gmail
  -> la ligne apparait). Lignes des paliers 2-5 ajoutees au fil des lots 2-3.

- Lot 2 - Paliers 4-5, LIVRE le 07/09. Pont Python longue vie detenu par le
  superviseur (`poste/windows/pont.py`, stdout UTF-8, DPI per-monitor-v2, verbes
  capture/fenetres/arbre/saisir/invoquer/lancer/shell) ; manager `poste/pont-
  windows.mjs` (spawn interop paresseux + relance sur mort = G3, `spawn` injectable
  pour falsifier a sec). Outils `poste_fenetres/arbre/saisir/invoquer/lancer/
  shell/capture` (`poste/serveur.mjs`), pre-approuves. Action CIBLEE par message
  (WM_SETTEXT/WM_CHAR/UIA), JAMAIS SendInput global (S5). `decisionGeste`
  (`poste/geste.mjs`) : garde catastrophe plancher sur shell + G2. Verifie en smoke
  live : ping/fenetres/arbre/saisir(focus inchange, relu==ecrit)/shell. Repli
  PIXEL : NON MESURE (bureau securise), defaut "clic seulement". Recette 3 gestes :
  `docs/RECETTE-poste-lot2.md`. Ci-dessous la description d'origine du plan.
  Pont python longue-vie detenu par
  le superviseur (stdio interop, relance sur mort), `poste_capacites`, journal,
  verrou ecran minimal. Outils : capture (mss), liste fenetres, arbre UIA borne,
  et action CIBLEE (WM_SETTEXT/WM_CHAR sur controle precis, UIA Invoke/ValuePattern),
  lancer/focus app, PowerShell. Reglages obligatoires du pont : stdout UTF-8
  (gotcha S1), DPI per-monitor-v2 (S4/S5). INTERDIT : input global SendInput
  (S5). Chiffres de reference S1/S4/S5 en budget.

- Lot 2b - LIRE le corps d'un document, LIVRE le 07/09 (trou du palier 4 revele
  par la recette live de Matteo : `poste_arbre` rend les onglets/barre d'etat, pas
  le corps). Verbe pont `fenetre_texte` + outil `poste_fenetre_texte` : trois voies
  dans l'ordre - (1) EDIT/RICHEDIT natif via WM_GETTEXT, (2) UIA TextPattern
  (DocumentRange.GetText, le corps d'un Document), (3) UIA ValuePattern. Plafond
  max_chars, rend voie + tronque + longueur_totale ; absence -> raison, jamais un
  vide muet. G5 (`finaliserTexteFenetre`, levier `poste-texte-vide`). MESURES sur
  une fenetre que je possede (cible-win32, EDIT natif ; JAMAIS le Bloc-notes de
  Matteo, ~60 onglets) : voie 1 (WM_GETTEXT) relit IDENTIQUE en 1 ms, plafond OK
  (cap 20 -> tronque, texte 20/192) ; voie 3 (ValuePattern via UIA) relit IDENTIQUE
  en 10,6 ms. Voie 2 (TextPattern) : MESUREE par Jarvis le 07/09 14h10 (je n'avais
  pas de cible sure - un EDIT natif ne supporte pas TextPattern, WordPad est retire
  de Win11, et le Bloc-notes de Matteo est interdit). Cible sure trouvee par
  Jarvis : une fenetre WPF qu'il a lancee (PowerShell Add-Type PresentationFramework,
  Window + TextBox multi-lignes, titre JARVIS-VOIE2-TEST, fermee par CloseMainWindow
  sur SON process) - une TextBox WPF expose TextPattern, c'est un Document-UIA qu'on
  possede. Avec le pont de cette branche : voie=uia_textpattern, 2640 caracteres lus
  = 2640 attendus, IDENTIQUE octet pour octet (accents compris, .ps1 en UTF-8 BOM ;
  sans BOM les accents etaient corrompus a la SOURCE par PowerShell 5, pas par le
  pont), 420-436 ms, cap 50 -> tronque:true, lu 50, total 2760. La voie 2 est donc
  ETABLIE. Regle 13.

- Lot 3 - Paliers 2-3 (navigateur, selon S2) : Playwright MCP `--extension` en WSL
  + extension dans le Chrome de Matteo (GATE Jarvis avant tout chargement).
  Outils : ouvrir, lire l'arbre d'accessibilite de la page, capture, cliquer,
  saisir. Verification in-Chrome = la premiere chose du lot, car c'est le seul
  inconnu restant (transport deja valide S2-A).

- Lot 4 - Surface Berlioz "Actions machine" (ecran) + script `scripts/poste-install`
  + doc. Portabilite : tout dans le depot ; restent manuels et signales par
  `poste_capacites` : Python Windows, extension Chrome, sessions connectees.

Arborescence cible (inchangee vs spec) :
`sidecar/src/poste/{serveur,capacites,journal,verrou,backend-web,backend-windows,
backend-navigateur}.mjs` + `poste/windows/{pont.py,requirements.txt}` +
`scripts/poste-install`.

---

## 5. Garanties (regle 9) et leurs leviers de falsification

Toutes sur le modele `sabotaged(<levier>)` deja utilise partout dans
`agent-child.mjs` (leviers vivant au point de decision, falsifiables a sec).

- G1 : un outil `poste_*` sans backend rend une RAISON explicite, jamais un
  timeout muet. Levier `poste-backend-absent` : on retire le backend, l'outil doit
  rendre "backend indisponible : <raison>" et `poste_capacites` doit marquer le
  palier indisponible AVEC motif. Rougit si l'outil rend un timeout nu.

- G2 (Lot 2, LIVRE ; precisee Lot 2b) : TOUT geste du poste (LECTURE ou action)
  ECRIT sa ligne de journal AVANT d'executer ; si le journal echoue, le geste
  REFUSE. Une seule regle pour les neuf gestes (decision Jarvis 07/09 : lire un
  document ou capturer l'ecran de Matteo est une lecture de SON poste, la
  journaliser avant coute 2 ms et vaut autant qu'une action ; une regle unique est
  plus lisible qu'une regle a deux branches). `decisionGeste` (`poste/geste.mjs`) +
  `journalAvantGeste` (`poste/journal.mjs`). Levier `poste-journal-coupe` :
  l'ecriture du journal echoue -> la decision passe a refuser -> `test-geste.mjs`
  rougit (vu rouge). Le palier 3 (navigateur) heritera du meme motif au Lot 3. GARDE SHELL PLANCHER (decision Matteo) : `poste_shell`
  ET `poste_lancer` refusent une commande catastrophique, falsifiable par
  `garde-catastrophe-off` (vu rouge). MESURE (regle 13, audit Jarvis 07/09 12h25) :
  `estCatastrophe` ne connaissait AVANT que les formes Linux ; les 7 formes
  Windows/PowerShell testees ("Remove-Item -Recurse -Force C:\\", "rm -r -fo
  C:\\Users", "Format-Volume", "Clear-Disk", "diskpart", "del /s /q C:\\*", "rd /s
  /q C:\\") passaient toutes, et `poste_lancer` n'etait pas garde du tout - le
  plancher etait affirme sans etre tenu (cas baseline.mjs). Corrige : formes
  litterales Windows ajoutees (racines de lecteur / profil, JAMAIS un sous-dossier),
  garde applique a `lancer` comme a `shell`. Mesure des 7 refus + des benins
  ("Get-ChildItem C:\\", "Remove-Item .\\tmp.txt", "Remove-Item -Recurse .\\build")
  dans `test-garde-catastrophe.mjs` et `test-geste.mjs`.

- G3 (Lot 2, LIVRE) : le pont Windows est relance s'il meurt ET l'agent le SAIT.
  `poste/pont-windows.mjs` : a la mort, toute requete en vol echoue explicitement,
  le pont est relance, un appel sur un pont mort declenche la relance ou echoue
  avec raison - jamais un succes fantome ni un hang. Deux leviers (deux faces), vus
  rouges dans `test-pont-windows.mjs` (faux process injecte, falsifiable a sec) :
  `poste-pont-sans-relance` (plus de recuperation apres une mort) et
  `poste-pont-succes-fantome` (un pont mort rend ok:true). Le gotcha S1 (mort sur
  une chaine unicode) est couvert par le stdout UTF-8 force du pont + ce meme motif.

- G4 (Lot 1b, LIVRE) : la carte des chemins ne cite JAMAIS un outil que la session
  ne monte pas. Une famille dont le moyen n'est pas branche apparait "indisponible :
  <raison>", jamais omise, jamais en citant l'outil absent. Levier
  `carte-cite-outil-absent` : la carte fait comme si le connecteur etait present et
  cite l'outil -> le vecteur `test-carte.mjs` rougit (vu rouge). Temoin positif dans
  le meme test : avec le connecteur, la famille cite l'outil. Falsifiable a sec
  (fonction pure sur les registres).

- G5 (Lot 2b, LIVRE) : `poste_fenetre_texte` rend le texte du controle, JAMAIS
  fabrique ni vide sur un controle plein. STRUCTURELLE COTE PONT, VERIFIEE PAR
  MESURE (reserve Jarvis 07/09) : la vraie preuve que le pont lit le BON controle
  est ecrit==relu - voie 1 (moi, 1 ms, identique) et voie 2 (Jarvis, uia_textpattern,
  2640 car identiques octet pour octet). Le levier JS `poste-texte-vide` vit dans
  `finaliserTexteFenetre` (un pass-through pur, `poste/geste.mjs`) : il est un TEMOIN
  DE PLOMBERIE - il prouve que la couche JS ne vide pas le texte
  (`test-poste-fenetre-texte.mjs` rougit sous le levier, vu rouge, temoin positif
  dans le meme test), PAS que le pont lit le bon controle. C'est cette MESURE, pas
  le levier, qui etablit G5.

Falsification structurelle vs non-falsifiable : chaque garantie doit se voir
ROUGIR quand on tire son levier. Une garantie restee verte sous sabotage est une
alerte, pas une bonne nouvelle. Suite `pnpm test:falsify` a etendre (le depot en a
deja une).

---

## 6. Hors perimetre / non verifie a ce stade

- Chargement de l'extension dans le Chrome de Matteo : GATE Jarvis, non fait.
- Verification in-Chrome de Playwright MCP / OpenCLI : deferee Lot 3.
- UIA ValuePattern.SetValue : sonde en erreur de methode, a valider Lot 2.
- Cold-start python.exe a tout premier lancement (cache froid) : non mesure.
- Survie 30 min : OK (32 ticks, 0 echec, voir `s1-survie.log`).
- Ecran verrouille, contournement anti-bot (X refuse la publication automatisee,
  mesure 25/06), backend Linux, agent operateur, navigateurs cloud, Firecrawl,
  Agent-Reach : hors perimetre par decision Matteo.

---

## 7. Lot 3 - Navigateur connecte (livre 07/09, GO valide D1-D3)

Chiffres et sondes : `docs/mesures/lot3/`. Rien touche au Chrome de Matteo (GATE) ;
moteur 8790 jamais touche.

### 7.1 Transport : le superviseur, client MCP HTTP fait main

Mesure (phase 0, `probe-mcp-stdio.mjs` + `probe-http-mcp.mjs`, @playwright/mcp 0.0.80,
protocolVersion **2025-06-18**) :

- Playwright MCP est **stdio par defaut**, HTTP avec `--port`. `--extension` est
  orthogonal au transport.
- MAIS en stdio `--extension` **0 listener** n'est ouvert (9 s), et un appel browser_*
  rend *"Playwright Extension not found in ~/.config/google-chrome"* : il cherche un
  Chrome LOCAL. Pour qu'une extension DISTANTE (le Chrome Windows de Matteo) joigne le
  serveur, `--port` (HTTP) est OBLIGATOIRE (D1, valide par Jarvis).
- Client HTTP fait main prouve : initialize 200 `text/event-stream` + `Mcp-Session-Id`
  (78 ms), notifications/initialized 202, tools/list 24 outils (8 ms). Cadre :
  `event: message\ndata: {json-rpc}\n\n` (LF). **ZERO dependance cliente** ;
  `@modelcontextprotocol/sdk` reste le repli nomme, non utilise (D2).

Le superviseur possede et relance un Playwright MCP `--extension --port P --host
127.0.0.1` (bind 127.0.0.1 D'ABORD, decision Jarvis : le Chrome de Matteo le joint par
localhost comme berlioz.exe joint 8790, sans exposer le pilotage au-dela de la machine ;
0.0.0.0 + `--allowed-hosts` seulement si la recette Matteo l'impose). Memes regles que le
pont Python (`backend-navigateur.mjs` : paresseux, relance sur mort, timeout, raison
explicite). Check DNS-rebinding mesure : le client tape `localhost:P` (Host != localhost
-> 403).

**D2b (garde anti-derive du format)** : le parseur SSE et le client sont rejoues sur des
fixtures REELLES capturees le 07/09 (`sidecar/test/fixtures/mcp-sse-2026-09-07/`,
`capture-sse-fixture.sh`). Le jour ou @playwright/mcp change de cadre SSE ou de
protocolVersion, `test-poste-nav.mjs` ROUGIT (a sec), pas la prod. Version + format
epingles dans le commentaire de tete de `client-mcp-http.mjs` avec leur mesure (regle 13).

### 7.2 Dependance (D3)

`@playwright/mcp@0.0.80` en dependance DECLAREE du sidecar (version exacte), tire
`playwright` + `playwright-core` 1.63.0-alpha. `.npmrc` du sidecar porte
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` (depuis le depot, pas la memoire de qui lance
l'install : le mode extension pilote le Chrome existant, aucun navigateur bundle requis).
Mesure `pnpm -C sidecar install --ignore-workspace` : **2,5 s**, +3 paquets, node_modules
**295 -> 313 Mo (+18 Mo, source seule)**, `~/.cache/ms-playwright` inchange (aucun
navigateur telecharge). Double filet : pnpm 11 ne lance pas les build-scripts des deps non
allowlistees (seul esbuild l'est au workspace).

### 7.3 Mapping (schemas MESURES, corrige vs l'ordre)

L'ordre supposait `browser_click(ref)` / `browser_type(ref)` ; l'API REELLE prend
`target` (le ref rendu par browser_snapshot) + `element` (description humaine
optionnelle), et `browser_take_screenshot` exige `scale`. Table complete :
`docs/mesures/lot3/README.md`. Les 7 outils `poste_nav_*` sont montes, pre-approuves
(OUTILS_POSTE = 17), decrits avec l'ordre de cout (instantane avant capture ; connecteur
natif > navigateur ; rythme humain sur les RS ; X refuse la publication automatisee,
mesure 25/06). La famille "page connectee" de la carte des chemins s'allume (G4 inchangee).

### 7.4 Garanties (regle 9)

- **G6** : un geste nav sans extension connectee rend la RAISON (browser_tabs sans
  extension rend une erreur d'outil explicite, mesure 07/09), jamais un timeout muet ni un
  succes fantome. Levier `poste-nav-extension-absente` : le vecteur asserte la LIVRAISON
  (extension connectee -> le geste aboutit) ; sous le levier le backend court-circuite ->
  l'assertion de livraison ROUGIT (mesure : `node test-poste-nav.mjs` exit 0 ;
  `ROSTER_SABOTAGE=poste-nav-extension-absente ...` exit 1). poste_capacites fait la sonde
  live browser_tabs(list) -> "extension connectee" ou la raison.
- **G7** (jumeau de G5) : poste_nav_lire rend l'instantane REEL, jamais vide sur une page
  chargee. Levier `poste-nav-snapshot-vide` (exit 1). TEMOIN DE PLOMBERIE (finaliserSnapshotNav
  ne fait que prouver que la couche JS ne vide pas l'instantane) ; la vraie preuve que
  l'instantane est LE BON est l'e2e ci-dessous (5 refs sur une vraie page).

Note harnais : `pnpm test:falsify` (suite entiere) ABORTE au preflight sur DEUX cas
PRE-EXISTANTS a main (DC-ROUTE/`discord-route-guess`, LIVREE-RESET-QUOTIDIEN/
`reset-vanish-non-sur-main`, sabotages absents de SABOTAGES - verifie a `git show
4ebc6a4`), hors de ce lot. La preuve par-levier ci-dessus (methode par-cas du depot) tient.

### 7.5 E2E - pipeline de bout en bout (`docs/mesures/lot3/e2e-nav.mjs`)

Le VRAI client contre un VRAI Playwright MCP pilotant MON PROPRE Chrome Linux
(/usr/bin/google-chrome 147, headless, profil isole). Prouve client + mapping + gestes
reels : navigate example.com 1258 ms ; **snapshot 5 refs / 411 o / 13 ms** ; click par ref
1428 ms ; navigate ddg-html 305 ms ; **type + relecture IDENTIQUE** ("berlioz poste lot3")
44 ms ; **screenshot 22 386 o PNG** 67 ms. La seule chose NON couverte est l'ATTACHEMENT
par extension.

### 7.6 Ce qui reste NON MESURE (gate Matteo)

- L'ATTACHEMENT de l'extension : le Chrome **Windows** de Matteo, extension "Playwright
  Extension" (id Chrome Web Store **mmlmfjhmonkocbjadbfplnigmagldckm**), joignant le relais
  WSL. Le paquet npm ne livre pas l'extension deballee (Web Store seulement) et l'appairage
  de son popup n'est pas scriptable : la mesure se fait a la recette de Matteo
  (`RECETTE-poste-lot3.md`), premiere chose de son retour. Le reste du pipeline est prouve
  (7.5). Si l'e2e Matteo montre que 127.0.0.1 ne suffit pas depuis Windows, repli
  `--host 0.0.0.0 --allowed-hosts <ip-wsl>`, avec la mesure ecrite.

### 7.7 Lot 3bis - appairage reel du Chrome de Matteo (07/09, ordre 2026-09-07-1830)

La recette de Matteo (07/09, retour devant l'ecran) a trouve trois manques entre l'e2e
prouve (7.5, mon Chrome Linux) et son Chrome Windows reel. Mesures : lecture de
`playwright-core` 1.63.0-alpha (`coreBundle.js`, extraits cites, 07/09).

- **Jeton d'appairage.** L'extension affiche un jeton `PLAYWRIGHT_MCP_EXTENSION_TOKEN`
  que le relais met dans l'URL de connexion (`coreBundle.js` : `if (token)
  url.searchParams.set("token", token)`). Sans lui, l'extension ne s'appaire pas. Le
  backend lit `WORKSPACE/poste-nav/extension-token` (`WORKSPACE = ROSTER_WORKSPACE ||
  ~/AgentDesk`) et le passe **en env** du process MCP (`PLAYWRIGHT_MCP_EXTENSION_TOKEN`),
  jamais en argv. SECRET : redacte du stderr avant tout log, jamais messagie ni commite.
  Fichier absent -> `poste_capacites` rend "jeton d'extension absent : <chemin>" (G6),
  avant meme de spawner. Vecteur : `test-poste-nav.mjs` (absent -> G6 nomme le fichier ;
  present + connecte -> ok).
- **Executable du navigateur.** En mode `--extension`, le relais **ouvre lui-meme un
  navigateur** sur `connect.html` (`coreBundle.js` : `spawn(executablePath, [href], {
  detached, ... })`) : c'est CE navigateur dont l'extension joint le relais. Sans
  `executablePath`, `registry.findExecutable` prend le Chrome LOCAL - mon Chrome Linux en
  e2e, pas celui de Matteo. Pour ouvrir son **Chrome Windows** (profil de Matteo,
  extension deja installee), le backend passe `--executable-path <chrome.exe Windows>`
  (lu dans `resolveExtensionOptions` : `cliOptions.executablePath ??
  PLAYWRIGHT_MCP_EXECUTABLE_PATH`). Resolution : `WORKSPACE/poste-nav/chrome-path` (une
  ligne) si present, sinon le defaut `/mnt/c/Program Files/Google/Chrome/Application/
  chrome.exe` **s'il existe** (verifie present 07/09), sinon rien (Chrome local). NON
  secret -> en argv. Vecteur : `test-poste-nav.mjs` capture les args du spawn (exe resolu
  -> `--executable-path` present ; null -> absent).
- **Relais WS, host de l'URL (mesure, regle 13).** Le relais fait `listen(0, void 0, "")`
  -> hostname resolu a `"localhost"` (`coreBundle.js` : `hostname ??= "localhost"`), et
  l'URL rendue est `ws://${urlHostFromAddress(address)}:<port>` ou `urlHostFromAddress`
  rend `127.0.0.1` (IPv4) ou `[::1]` (IPv6) selon la famille du bind. Si `127.0.0.1`,
  Windows->WSL forwarde (comme 8790, S2) : OK. Si `[::1]`, le forwarding IPv6 loopback
  Windows->WSL est l'inconnue (cf le pendant Windows-localhost=::1 deja rencontre). A
  CONFIRMER a la recette live : si l'extension ne joint jamais le relais, suspecter `[::1]`
  et relever le host reel de l'URL (`DEBUG=pw:mcp`). Aucun flag ne force ce host en mode
  extension (le relais fixe `listen(0, void 0, "")`).
- **Ecran "Actions machine" = le disque DES LA CONNEXION (correctif de la garantie Lot 4).**
  La recette de Matteo (mesure 18h40 : exe e92bb92 rouvert, panneau "Aucune action machine
  depuis le demarrage" alors que `poste-journal.ndjson` avait 14+ lignes) a montre que la
  garantie Lot 4 "l'ecran = le disque" n'etait tenue qu'APRES un geste : `emettreJournal
  Poste` n'etait appele qu'apres une action (supervisor.mjs 2712/2750/2780), jamais a la
  connexion. Correctif : le superviseur emet `poste.journal` des le `supervisor.ready` (au
  demarrage), et le dev-bridge le **retient** (`evenementRetenuPourConnexion`) pour le
  re-envoyer a CHAQUE connexion, exactement le motif de `supervisor.ready` (le backlog du
  pont est a usage unique, splice a la 1re connexion). Garantie (regle 9) : vecteur a froid
  `test-poste-connexion.mjs` (journal plein sur disque + aucun geste -> retention vraie ;
  temoin : le disque a des lignes) ; levier `poste-journal-connexion-coupee` coupe la
  retention -> une connexion sans geste ne recoit plus le journal -> rougit
  (`POSTE-SURFACE-CONNEXION` dans `test-falsification.mjs`, jumeau temporel de
  `POSTE-SURFACE`).

---

## 8. Lot 5 - Recettes apprises (PR (a) livree 07/09)

Chiffres et sonde : `docs/mesures/lot5/`. La carte (lot 1b) donne le savoir PAR FAMILLE ;
elle ne donne pas le savoir PAR TACHE. Une recette = une tache reussie consignee PAR GESTE
EXPLICITE de l'agent, pour REJOUER au lieu de re-raisonner. 4 decisions Matteo (14h40) :
naissance par geste explicite (pas de proposition auto), recettes PAR AGENT (pas de pot
commun), pas d'ecran (API + carte), seuils 30/10/30j/2echecs.

### 8.1 Modele et stockage

`WORKSPACE/poste-recettes/<slug>.json` (niveau WORKSPACE, comme le journal ; PAS dans
agentDir). ECRIT par le superviseur seulement (poste-out `recette_consigner`). Recette =
{id kebab de la tache, tache, declencheurs[], etapes[{outil, args GABARITS}], nee_le,
source_journal[ts], rejouee, dernier_rejeu, echecs, etat: active|froide|douteuse|indisponible}.
Les args sont des GABARITS ("<hwnd>"/"<ref>"/"<url>"...), derives du VERBE, jamais des valeurs
du jour (le journal ne stocke que le verbe + une cible-resume).

### 8.2 Naissance (`poste_recette_consigner {tache, declencheurs[], nb_gestes?}`)

Le superviseur lit `poste-journal.ndjson`, extrait la SEQUENCE CONTIGUE des derniers gestes
ok du slug (jusqu'au 1er echec ou debut, plafond nb_gestes||12), gabarise chaque verbe, ecrit
la recette. Refus EXPLICITE (regle 9, jamais de recette vide) si : sequence vide (dernier geste
en echec), verbe non gabarisable, ou plafond 30 atteint. Mesure sur le journal REEL du 07/09
(jarvis, 8 gestes ok) : recette `ouvrir-le-bloc-notes-y-ecrire-et-lire-son-contenu`, 8 etapes
gabarisees (poste_lancer(commande:<commande>), poste_arbre(hwnd:<hwnd>)...), voir mesures/lot5.

### 8.3 Surfacage (carte)

Nouvelle section "RECETTES DE CET AGENT" (titre + declencheurs + suite d'outils en une ligne),
injectee au montage (agent-child, lit son propre fichier read-only) ET rendue par poste_capacites
(superviseur), la MEME fonction pure `recettesPourCarte` + `formaterSectionRecettes`. carteDesChemins
reste pure. poste_capacites rend aussi la liste (id, tache, etat, rejouee). poste_recette_lire {id}
rend le detail. Extrait rendu : voir mesures/lot5.

### 8.4 Garanties (regle 9)

- **G8** : une recette ne nait que d'une sequence entierement ok. sequenceContigue s'arrete au 1er
  echec (ok par construction, vide si le dernier geste echoue -> refus). Levier
  `recette-nait-dun-echec` (inclut les echecs) -> une recette nait d'une sequence non-ok ->
  `test-poste-recettes.mjs` VERT, sous levier exit 1. Temoins : refus journal vide, refus plafond 30.
- **G9** : la carte ne surface que les actives dont TOUS les outils sont montes (jamais froide/
  douteuse/indisponible, meme regle que G4). Levier `recette-froide-surfacee` -> exit 1.
- **G10 reformule** (PR b) : le superviseur est le SEUL chemin d'ecriture du SYSTEME (aucun outil
  poste_* n'ecrit ce fichier, aucun verbe agent n'y touche). Sous "tous pouvoirs" (Write/Bash) un
  agent PEUT l'ecrire par ses outils generaux, cwd ou pas (decision Matteo) : a mesurer et dire en
  PR (b). La propriete falsifiable utile est **G10'** : un fichier de recettes ALTERE (JSON casse,
  schema faux, outil inconnu) est rendu INDISPONIBLE avec raison, jamais charge en silence ni
  plante. Fondation posee en PR (a) : `lireRecettes` DEFENSIF (fichier casse -> [] + invalide, pas
  de plantage du montage). Levier + mesure du Write hebergee : PR (b).

### 8.5 Cycle de vie (PR (b) livree 07/09)

- **Reserve mesuree integree** : la sequence contigue par defaut AVALE la tache precedente
  (ma propre mesure PR (a) : l'etape 1 `poste_fenetres` etait la reponse a "liste les fenetres"
  de 12h57, plus un doublon). Le journal ne connait pas les frontieres de tache -> c'est a
  l'AGENT de borner. `poste_recette_consigner` le dit dans sa description ("donne nb_gestes = le
  nombre de gestes de CETTE tache") et sa reponse rend la LISTE des gestes retenus pour que
  l'agent verifie ce qu'il consigne. PAS de detection automatique de frontiere (proposition auto
  refusee par Matteo).
- **Rejeu** : `poste_recette_rejouee {id, ok}` -> `rejouerRecette` : ok=true -> rejouee++,
  dernier_rejeu, echecs remis a 0, une froide REVIENT active ; ok=false -> echecs++, a
  MAX_ECHECS=2 une active passe DOUTEUSE (sort de la carte).
- **Refroidissement au montage** : le superviseur, au demarrage d'un agent (avant le message
  start), cool ses recettes (`refroidirRecettes`) : une active sans rejeu depuis REFROID_JOURS=30
  passe FROIDE (hors carte, GARDEE - rien n'est supprime). Ecrit seulement si un etat change,
  best-effort (ne bloque jamais un demarrage).
- **G10 reformule** (decision Jarvis/Matteo) : sous "tous pouvoirs" (Write/Bash/poste_shell) un
  agent peut ecrire N'IMPORTE quel fichier, cwd ou pas ; deplacer le fichier hors d'agentDir ne
  rend PAS G10 structurel. **Mesure code-side (07/09)** : `ecrireRecettes` n'est appele QUE dans
  supervisor.mjs (3 sites : consigner, rejouee, refroidissement) ; aucun outil poste_* ni verbe
  agent n'ecrit ce fichier ; il vit hors agentDir (WORKSPACE/poste-recettes/<slug>.json). Sous
  permissionMode auto (Y2-reel) le Write general de l'agent n'est PAS path-restreint (seule la
  garde catastrophe refuse rm -rf/mkfs, pas un JSON) : un agent hebergé POURRAIT donc l'ecrire a
  la main. Une tentative Write live depuis une session hebergée peut se faire a la recette de
  Matteo (comme l'e2e extension du Lot 3), la capacite est deja etablie code-side.
- **G10'** (la vraie protection, falsifiable) : `lireRecettes` VALIDE (`validerRecette` : schema +
  outils connus) ; un fichier absent -> [] ; JSON casse/non-tableau -> [] avec raison (jamais un
  plantage du montage) ; une entree de schema faux ou a OUTIL INCONNU -> chargee etat
  "indisponible" + raison, JAMAIS "active" en silence. Levier `recette-fichier-altere-charge`
  (charge sans valider) -> une alteree passe active -> `test-poste-recettes.mjs` sous levier
  exit 1. Ne jamais faire confiance a ce qu'on relit : c'est ca qui protege, pas d'empecher
  l'ecriture (impossible sous tous-pouvoirs).

### 8.6 Lot 5c - le rejeu se declare (07/09, recette Matteo)

La recette de Matteo (20h41-20h46, Jarvis hebergé) : consigner OK, carte OK, rejeu OK (profil
d'Ella ouvert en appliquant la recette), MAIS `rejouee` reste a 0 - l'agent avait applique la
recette SANS appeler `poste_recette_rejouee`. Consequence : compteurs faux, et a REFROID_JOURS=30
le refroidissement gelerait une recette pourtant utilisee. Cause : la section de la carte disait
"rejoue au lieu de re-raisonner" mais ne demandait PAS de signaler le rejeu, et n'affichait pas
l'id (l'agent ne pouvait meme pas nommer la recette a compter).

Correctif (decision Matteo : le rejeu se DECLARE, PAS de detection automatique) :
- `formaterSectionRecettes` affiche l'ID de chaque recette (`[<id>]`) et une CONSIGNE en tete :
  "Apres avoir rejoue une recette, appelle poste_recette_rejouee {id, ok} pour que je m'en
  souvienne ; sinon elle refroidira."
- Descriptions alignees : `poste_recette_lire` renvoie a `poste_recette_rejouee` (rejoue -> compte,
  sinon compteurs faux) ; `poste_recette_rejouee` se presente comme le pendant de
  `poste_recette_lire` et dit "je ne le detecte PAS tout seul, c'est ce geste qui compte le rejeu".
- **Pourquoi pas de detection auto** (regle 13) : le superviseur ne distingue pas "l'agent rejoue
  une recette" de "l'agent refait des gestes semblables par hasard" ; compter tout seul fabriquerait
  des rejeux faux. Le geste explicite de l'agent est la seule source honnete.

Garantie (regle 9) : **POSTE-RECETTE-SECTION** - la section porte l'id ET la consigne (temoin
`test-poste-recettes.mjs`) ; levier `recette-section-sans-id` retire l'id -> l'agent ne peut plus
appeler `poste_recette_rejouee {id}`, le rejeu n'est jamais compte -> exit 1.

Chiffres et sonde (PR a + b) : `docs/mesures/lot5/`. Recette de Matteo : `RECETTE-poste-lot5.md`
(3 gestes : consigner avec nb_gestes, relire la carte, rejouer).

---

*Checkpoint : Claudette rend mesures + plan. Jarvis verifie, Matteo valide, PUIS
code. Aucune ligne de moteur ecrite dans le lot 0. Lots 1-4 puis 2b puis 3 livres et
mesures.*
