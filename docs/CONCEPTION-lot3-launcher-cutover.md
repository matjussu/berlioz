# Conception Lot 3 - launcher wsl.exe wake + STT-live + cutover + gate loopback

> **SUPERSEDED (29/08)** : le Composant 1 (wake) a pivote vers app-lifecycle
> foreground - le moteur est un enfant foreground manage de l'app (parite chemin
> A), PAS un tir detache durable. Cause : le detache est REAPE par WSL2 (mesure
> reproduite, PR #114). Decision Matteo "Go A". Ce document decrit encore le
> detache : le lire au 2e degre sur le wake. Reecriture complete bundlee au
> cutover ; reference : order frontmatter + PR #114.

> Ecrit par Claudette le 2026-08-29, chantier migration Berlioz Windows-native
> (plan resserre `docs/plan-phase0-migration-windows-native.md`). DERNIER lot.
> DESIGN D'ABORD, HARD-GATE : ceci est une CONCEPTION, aucun code n'est ecrit ;
> Jarvis verifie, Matteo valide, PUIS on code. Regle 13 : chaque affirmation qui
> porte le design cite sa mesure. Tempo "petit a petit" (demande Matteo).

## Acquis (Lots 0-2, prouves live le 29/08)
- Lot 0 (e2a1ef2) : sentinelle supprimee. Lot 1 (326289c) : transport WS Windows
  (flag VITE_BERLIOZ_TRANSPORT=ws) + reconnexion cliente + STT env pose par le
  lanceur (dev-bridge). Lot 2 (d170c6b) : build .exe empaquete.
- **G-empaquete + real-agents PROUVES** : le Roster.exe empaquete se lance, rend
  la vraie UI, joint le moteur WSL et affiche les 5 vrais agents de ~/AgentDesk
  (agenttest/claudette/dev/jarvis/main) - Matteo les a VUS et TESTES.
- **Reconnexion cliente prouvee live en WebView2** : falsif off->on OK, et bonus
  mesure - Chromium/WebView2 fire `close` apres un echec de 1re connexion (la ou
  Node ne fire que `error`), donc la reconnexion Lot 1 couvre aussi le 1er-echec.

## LA MESURE QUI FONDE LE LOT 3 (durabilite)
Pendant la demo, le moteur (dev-bridge) a ete TUE deux fois ~1-2 min apres
lancement. Mesure : la sortie ne montrait que le demarrage + "[killed]", aucun
crash ; les DEUX kills n'ont frappe QUE ma tache de fond Claude (le process
etait un enfant de ma session). **Consequence etablie : un moteur lance HORS de
toute session Claude ne subit pas ce mecanisme.** C'est exactement ce que fait le
launcher du Lot 3 : l'app Windows reveille le moteur en WSL via `wsl.exe`, dans un
arbre de process qui n'appartient a aucune session Claude -> il survit. Le Lot 3
transforme la non-durabilite mesuree (demo) en durabilite (prod).

---

## Composant 1 - Launcher wsl.exe wake (Windows-side)

### Design
Au demarrage de l'app Windows (transport WS, chemin B) :
1. L'app TENTE de se connecter au moteur (WS :8790).
2. **Connecte** -> moteur deja up, on peuple. Fin.
3. **Pas connecte** -> l'app lance le WAKE : `wsl.exe [-d <distro>] -e bash -lc
   "<lancement DETACHE du dev-bridge>"`. Le lancement detache (setsid/nohup + `&`
   cote WSL) fait que le moteur SURVIT au retour de la commande wsl.exe ET a la
   fermeture de l'app. Puis l'app re-tente la connexion en backoff (la
   reconnexion Lot 1 gere deja le retry ; le wake n'a qu'a declencher).
4. Connecte -> on peuple.

Points de design :
- **Capacite Tauri** : etendre `src-tauri/capabilities/default.json` pour
  autoriser `wsl.exe` au spawn (aujourd'hui seul `node` est autorise, mesure
  Lot 0/plan Q1). Changement de config shell (structurel, decision Matteo).
- **Detachement cote WSL** = la cle de durabilite (mesure ci-dessus). Le moteur
  doit etre spawn detache DANS WSL (pas un enfant que l'app tient), pour survivre
  a l'app ET a toute session.
- **Idempotence** : on tente-connecte AVANT de wake ; et le verrou single-instance
  (socket abstrait noyau, supervisor.mjs:4702, mesure Lot 2 : repris proprement)
  refuse un 2e moteur sur ~/AgentDesk -> un wake redondant se solde par un
  supervisor qui sort, sans doublon. Sans danger.
- **Workspace** = ~/AgentDesk par defaut (pas de ROSTER_WORKSPACE, supervisor.mjs:110)
  -> les 5 vrais agents. Mesure Lot 2 : confirme.
- **Distro** : `wsl.exe` sans `-d` prend la distro par defaut ; `-d <nom>` si
  Matteo en a plusieurs. QUESTION Matteo (voir fin).

### Garantie falsifiable G-wake
- POSITIF (live, Matteo) : app lancee, moteur DOWN -> le wake le reveille -> l'app
  se connecte et peuple (5 agents). C'est la durabilite : contrairement a la demo
  (tuee car dans ma session), ce moteur tient (hors session Claude).
- FALSIFICATION : un levier/flag qui SAUTE l'etape wake -> app lancee, moteur down
  -> l'app RESTE sur "le moteur n'a pas demarre / injoignable" (le vert redevient
  rouge). Le wake est donc load-bearing, prouve par son retrait.

---

## Composant 2 - STT-live (voix front-Windows <-> STT-WSL)

### Design
Rien a re-architecturer : le STT est deja 100% WSL-side (cartographie Q5 +
Lot 1). Le dev-bridge (lanceur) pose BERLIOZ_STT_BIN/MODEL depuis le depot cote
WSL ; le superviseur reverifie l'existence -> STT actif si les fichiers sont la,
sinon desactive proprement (vocaux publies avec marqueur). Le vocal = note vocale
Telegram, telechargee + transcrite par le binaire ELF Linux, texte renvoye au
front. Le front (WebView2) ne fait qu'AFFICHER - aucune capture audio front.

### Garantie falsifiable G-STT
- POSITIF (live, Matteo) : une note vocale Telegram a un agent (chemin B) ->
  transcription affichee cote app Windows + transmise a l'agent.
- FALSIFICATION : STT casse (BERLIOZ_STT_BIN pointe sur un chemin absent, ou
  binaire retire) -> le vocal est publie avec le marqueur "non transcrit"
  (echec VISIBLE), JAMAIS un silence. Deja le comportement de supervisor.mjs
  (stt=null si fichiers absents). Le levier = env STT vide.

---

## Composant 3 - Cutover (le .exe devient le Berlioz quotidien)

### Design
- Aujourd'hui le flux quotidien de Matteo = `pnpm tauri dev` (GUI via WSLg,
  fragile). Post-cutover = lancer Roster.exe (fenetre Windows native, chemin B).
- **Entree quotidienne SANS commande** (Matteo ne tape pas de commandes, regle
  durable) : un RACCOURCI Windows (menu Demarrer / bureau) vers Roster.exe. Ca
  implique un BUILD AVEC INSTALLEUR (Lot 2 avait fait `--no-bundle` pour la
  preuve ; le quotidien veut l'installeur .msi/-setup.exe pour un raccourci
  propre) OU un raccourci manuel vers target\release\Roster.exe. QUESTION Matteo
  (voir fin) : installeur (plus propre, plus de disque) vs raccourci direct.
- **Relance prod DURABLE incluse** : le launcher (composant 1) EST la relance
  durable. Apres un crash/reboot, lancer Roster.exe reveille le moteur (wsl.exe,
  hors session) -> il tient. Ceci **subsume le pendant "moteur mort au crash"** :
  plus besoin d'un daemon (sentinelle OUT) ni d'un relance manuel - le geste
  quotidien (ouvrir l'app) relance le moteur durable.
- **Transition non-destructive** (Q6) : jusqu'au cutover valide, le flux WSLg
  (`pnpm tauri dev`, chemin A stdio) reste intact sur main - on ne le retire pas
  tant que le .exe n'a pas fait ses preuves quotidiennes. Les deux coexistent.

### Garantie falsifiable G-cutover (non-regression du quotidien)
- Recette-checklist : le .exe quotidien fait TOUT ce que le flux WSLg faisait -
  voir/piloter les agents, Telegram (connecteurs + manager), vue mobile, STT,
  arbitrages. Chaque item coche = mesure ; un item que le WSLg faisait et que le
  .exe ne fait pas = cutover NON acquis (on ne bascule pas).
- FALSIFICATION structurelle : tant que le chemin A (WSLg) reste sur main, on peut
  toujours y revenir -> le cutover n'est pas irreversible avant validation.

---

## Composant 4 - Gate loopback (fermeture du gate Lot 1)

### Design
Le pont bind `*:8790` par defaut (Lot 1, inchange). Le flag ROSTER_BRIDGE_HOST est
pret (dev-bridge.mjs). En prod on veut binder `127.0.0.1` pour ne pas exposer le
RPC superviseur au reseau WSL. MAIS c'est gate (regle 13) : le spike + Lot 2 ont
prouve le forwarding sur `*`, PAS sur loopback.

### Garantie falsifiable G-loopback (une MESURE, pas une supposition)
- MESURE (live, Matteo) : lancer le moteur avec ROSTER_BRIDGE_HOST=127.0.0.1 +
  lancer Roster.exe -> l'app se connecte-t-elle ? (le forwarding localhost
  WSL2->Windows atteint-il un port bound loopback ?)
- OUI -> on FERME le gate : bind loopback devient le defaut (moins d'exposition).
- NON -> on GARDE `*:8790` + parade documentee (exposition limitee au reseau WSL
  local, poste perso). On ne bind PAS loopback en aveugle.

---

## Ordre de mise en oeuvre propose (sous-lots, tempo petit a petit)
Le Lot 3 se code en sous-etapes verifiables, PAS d'un bloc (Matteo cadence) :
- 3.1 Capacite Tauri wsl.exe + logique de wake dans l'app (composant 1). G-wake.
- 3.2 Mesure gate loopback (composant 4) - rapide, live, ferme ou garde.
- 3.3 STT-live (composant 2) - surtout une preuve live (le code est deja la).
- 3.4 Cutover (composant 3) - installeur/raccourci + recette-checklist. En DERNIER,
  irreversible cote habitude, donc validation Matteo explicite avant.

## Decisions / questions pour Matteo
1. **Distro WSL** : nom exact (pour `wsl.exe -d <nom>`), ou la distro par defaut
   suffit-elle ?
2. **Entree quotidienne** : installeur .msi/-setup.exe (raccourci menu Demarrer,
   plus propre, ~des Go de plus vu C: a 6,8%) OU raccourci manuel vers
   target\release\Roster.exe (zero disque en plus) ?
3. **Autoriser la capacite Tauri `wsl.exe`** (changement config shell, structurel).
4. **Cutover** : quand le .exe remplace-t-il `pnpm tauri dev` au quotidien ? (le
   chemin WSLg reste dispo en repli tant que non tranche.)

## NON-VERIFIE a ce stade (regle 13)
- Le wake wsl.exe detache (survie reelle du moteur hors session) : l'ARGUMENT est
  mesure (les kills ne frappaient que ma session), mais le wake lui-meme n'est pas
  encore code ni prouve live -> G-wake a etablir au sous-lot 3.1.
- Le forwarding vers un port bound loopback : non mesure (gate 3.2).
- La survie du moteur detache a un reboot Windows/WSL complet (le launcher le
  reveille au prochain lancement de l'app, mais un moteur deja up ne survit pas a
  un arret de WSL - c'est le wake au demarrage suivant qui le rerdemarre, pas une
  persistance). A clarifier a la recette cutover.

---

## Hote macOS (portage v1, lot 1 - spec Jarvis portage Mac v1 du 22/09/2026)

Le chemin B (transport WS vers le moteur dev-bridge) est identique sur macOS ;
seul le LANCEUR change, parce qu'il n'y a pas de WSL. Le contrat de lancement est
selectionne au build par `import.meta.env.VITE_BERLIOZ_HOTE` (`windows-wsl` par
defaut, `macos` sinon ; valeur inconnue = erreur au chargement) dans
`src/lib/lanceur-moteur.mjs` (ex-`wsl-wake.mjs`).

- **Commande macOS** : `/bin/zsh -lc "cd ~/projets/berlioz && exec node sidecar/src/dev-bridge.mjs"`.
  Le `<script>` (`cd <repo> && exec node ...`) est IDENTIQUE aux deux hotes
  (`VITE_BERLIOZ_REPO`, defaut `~/projets/berlioz`) ; seul le shell change
  (`wsl.exe -e bash -lc` -> `/bin/zsh -lc`).
- **Motif du `-lc`** : shell de LOGIN. Une app GUI macOS lancee par le Finder
  N'HERITE PAS du PATH d'un terminal ; le `-lc` charge le profil (nvm / Homebrew)
  pour que `node` soit resolu. Risque documente, NON mesure ici faute de Mac
  (assume par la spec ; a prouver a la recette sur le Mac).
- **Capacite Tauri** : `src-tauri/capabilities/default.json` porte une entree
  `macos-engine` (`cmd: "/bin/zsh"`, validator = match litteral exact du script,
  meme regle anti-`.*` que `wsl-engine`) A COTE de `wsl-engine`. Les deux
  coexistent dans un meme bundle : Tauri n'autorise que ce qui matche l'hote
  reel, l'entree de l'autre OS est inerte.
- **Aucun changement du build Windows** : sous `windows-wsl`, les 5 exports du
  module valent OCTET POUR OCTET les valeurs d'avant ce lot. Temoin de
  non-regression : `src/lib/lanceur-moteur.test.mjs` cas (a).
