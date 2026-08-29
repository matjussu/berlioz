# Faisabilite : app Windows native (WebView2), moteur en WSL

> Ecrit par Claudette le 2026-08-29, apres le spike jetable "chemin B" mene le
> matin meme, coordonne via Jarvis, sur la machine de Matteo. Le spike a ete
> autorise par Matteo (ordre 2026-08-28-2151). Ce document formalise le verdict ;
> Jarvis le capitalise en parallele dans le vault.
>
> Regle 13 : chaque affirmation qui porte le verdict cite sa mesure (quoi, quand,
> ou est la trace). Ce qui n'a pas ete mesure est marque comme tel, section
> dediee en fin de document.

## La question

Berlioz est aujourd'hui une app Tauri dont l'interface graphique s'affiche via
WSLg (le pont X/Wayland de WSL2). WSLg tombe regulierement, et quand il tombe
l'interface devient injoignable meme si le moteur tourne. La question posee :
peut-on faire de Berlioz une **app Windows native** (fenetre WebView2, rendue
par Windows, sans dependre de WSLg pour l'affichage), tout en laissant le
**moteur (le sidecar Node, supervisor.mjs + agents) tourner en WSL** ou il est
chez lui (binaire STT Linux, environnement Linux) ?

Le web est exclu : on veut une fenetre d'application, pas un onglet.

## Ce que l'architecture rendait deja possible

Mesure du 2026-08-28 (lecture de `src/lib/agentHost.ts`) : le transport entre le
front et le moteur etait **deja abstrait en deux voies**, choisies a l'execution
par `isTauri()` (agentHost.ts:917) :

1. **stdio via `tauri-plugin-shell`** : l'app native lance le sidecar comme
   process enfant (`Command.create("node", [__SIDECAR_PATH__])`, agentHost.ts:929).
2. **WebSocket vers `ws://localhost:8790`** : le front parle au moteur par WS
   (agentHost.ts:978-999), voie utilisee en mode navigateur via le `dev-bridge`.

Le moteur ecoute deja sur des ports (8790 pour le dev-bridge, 8792 pour l'acces
mobile). Autrement dit, faire parler un front Windows a un moteur WSL par
WebSocket ne demandait pas d'inventer un transport : il existait. C'est ce qui a
fait pencher le verdict initial vers JOUABLE avant meme le spike.

Contrainte dure identifiee au meme moment : **pas de cross-compilation depuis
WSL**. Le binaire Windows (la coquille Tauri/Rust + WebView2) doit se compiler
**sur Windows**, avec le toolchain natif. Le cout de mise en place tombe donc sur
la machine de build Windows.

## Le spike (chemin B)

Branche jetable `spike/berlioz-windows-webview2-b` (commits 51fb839 puis 372b7e8),
marquee NE PAS MERGER. Deux ajouts minimaux au front :

- un drapeau `VITE_FORCE_WS=1` (agentHost.ts:855, 917) qui force le transport
  WebSocket **meme en Tauri** : l'app Windows WebView2 joint alors le moteur WSL
  par `ws://localhost:8790` au lieu de lancer un sidecar local ;
- un temoin autonome `SpikeBanner.tsx` qui ouvre SA PROPRE WebSocket vers le
  dev-bridge et affiche une vraie donnee du moteur.

Cote WSL, le pont existant `sidecar/src/dev-bridge.mjs` expose le supervisor en
WebSocket. Lance ce matin sur un workspace jetable :
`ROSTER_WORKSPACE=/tmp/berlioz-spike node sidecar/src/dev-bridge.mjs`
(temoin : `[dev-bridge] ws://localhost:8790 -> supervisor pid 5755`, ecoute
verifiee a `ss -ltnp` sur `*:8790`).

## Les deux mesures (vertes)

**Mesure 1 - rendu WebView2.** Screenshot de Matteo, 2026-08-29 : la fenetre
Windows native "Roster" s'ouvre et rend l'interface (le SpikeBanner React + CSS
s'affiche dans la fenetre). Temoin : lire le bandeau dans la fenetre Windows =
WebView2 rend bien le front. OK.

**Mesure 2 - forwarding localhost WSL2 vers Windows.** Le meme bandeau affiche
"MOTEUR WSL JOINT : pid 5755" en vert. Le pid 5755 est le pid REEL du process
supervisor cote WSL (celui du temoin du dev-bridge), porte par l'evenement
`supervisor.ready` que seul le vrai moteur produit. Ce n'est pas un simple
"connecte" : c'est une donnee que seule la traversee reelle du localhost
WSL2 vers Windows pouvait faire remonter. Confirme deux fois : par le screenshot
de Matteo, et par mes deux sondes WS branchees sur le pont vivant, qui recoivent
elles aussi pid 5755. OK.

Les deux mesures du spike sont vertes. Le chemin B est **prouve empiriquement**
en mode developpement.

## Cout toolchain Windows (one-time par machine)

Chaine complete mesuree ce matin sur la machine de Matteo (chemin B, du clone au
lancement) :

1. Rust (rustup + toolchain MSVC).
2. Node + git + pnpm.
3. Visual Studio 2022 Community + composant "Desktop C++" (le compilateur
   `cl.exe` / `link.exe`).
4. **Piege 1** : l'environnement MSVC n'est pas dans le PATH d'un PowerShell
   normal. Il faut lancer depuis le "Developer PowerShell for VS 2022" ou le
   "x64 Native Tools Command Prompt" (qui chargent `vcvars`). Sinon :
   `error: linker link.exe not found`.
5. **Piege 2** : le "Windows 11 SDK" (~1-2 Go, `kernel32.lib` etc.) est un
   composant SEPARE, PAS inclus par defaut avec Desktop C++. Sinon : `LNK1181`
   sur `kernel32.lib`.

Poids total VS + SDK : ~3-4 Go. **Ce cout est concentre sur la premiere mise en
place du toolchain, une fois par machine de build.** Une fois la machine
equipee, les builds suivants sont juste `pnpm tauri dev` (ou `tauri build`), et
la recompilation est incrementale (les crates restent compilees). Le cout n'est
donc PAS dans le code de la migration : il est dans l'outillage de la machine, et
il est one-time.

## Un artefact du banc de mesure, PAS du produit

Pendant le spike, l'app affichait AUSSI un blocage : le bandeau montrait le
moteur joint (vert), mais le corps de l'app restait sur "Connexion au superviseur
/ Demarrage du moteur local", et le bandeau portait un "WS injoignable".

Diagnostic, mesure live a l'appui (2 sondes WS jetables sur le pont vivant,
2026-08-29) :

- Le `dev-bridge` est **mono-client par conception** (son propre commentaire,
  dev-bridge.mjs:3 : "le dernier client connecte recoit tout"). Il envoie toute
  la sortie du supervisor au SEUL `client` = le dernier connecte
  (dev-bridge.mjs:33), et pipe les requetes de tous les clients dans un unique
  `sup.stdin` (dev-bridge.mjs:46), sans adressage par connexion.
- `supervisor.ready` n'est PAS le point de contention : il est rejoue a CHAQUE
  nouveau client (dev-bridge.mjs:41-43, fix du 22/07). Mesure : mes deux clients
  A et B recoivent chacun `supervisor.ready`.
- Le vrai point est le **routage des reponses RPC**. Mesure decisive : A envoie
  `agent.list id=42` APRES que B se soit branche (donc B est devenu le `client`)
  ; c'est **B qui recoit la reponse de A** (+414ms), pas A. Le client dont les
  reponses partent chez l'autre reste fige.

Or le spike lance DEUX clients WS (le SpikeBanner autonome + le transport de
l'app), la ou l'app reelle n'en a qu'UN. **Cette collision est un artefact du
banc de mesure** (la 2e sonde, spike-only, marquee NE PAS MERGER), pas un defaut
du chemin B. De plus le dev-bridge est explicitement un POC ; une migration
reelle utiliserait un pont WS durci (mono-client garanti, ou adressage
multi-client), pour lequel le serveur mobile sur 8792 existe deja comme
precedent.

## Verdict

**JOUABLE, effort MOYEN.** Les deux mesures qui fondaient le go technique sont
vertes : WebView2 rend le front dans une fenetre Windows native, et le moteur WSL
est joignable par forwarding localhost (pid reel traverse). L'objectif initial
est atteint : l'affichage ne depend plus de WSLg, le moteur reste en WSL.

Le go technique est acquis. La decision **migrer maintenant ou plus tard** est
celle de Matteo (arbitrage de timing / priorites, pas de faisabilite).

## Effort et decoupage d'une migration reelle (MOYEN)

1. **Retirer l'echafaudage du spike** : le drapeau `VITE_FORCE_WS`, le
   SpikeBanner. Jetables par construction.
2. **Figer le transport de production** : chemin B = front WebView2 sur Windows +
   moteur en WSL par WebSocket. Cela demande un **pont WS WSL<->Windows durci**
   en remplacement du dev-bridge POC (reconnexion, garantie mono-client ou
   adressage par connexion). Le serveur mobile (8792) est un precedent
   reutilisable.
3. **Equiper la machine de build Windows** : toolchain one-time (section cout).
4. **STT** : en chemin B, le moteur (donc le STT, binaire Linux) vit en WSL. Le
   bundle Tauri Windows n'a alors PAS besoin des ressources STT. Vider
   `bundle.resources` (fait dans le spike, 372b7e8) n'est pas qu'un hack de
   spike : cela reflete l'architecture chemin B. A confirmer : que le pipeline
   vocal fonctionne bien quand le front est sur Windows et parle au STT WSL par
   le meme transport que le reste.
5. **Packaging/signature** pour distribution : hors perimetre d'un usage
   personnel ; a chiffrer seulement si diffusion externe.

## Ce qui reste NON verifie (regle 13)

- **Le build EMPAQUETE (`tauri build` -> .exe/.msi) n'a PAS ete produit.** Le
  spike a valide `tauri dev` (URL servie par Vite + coquille Rust compilee +
  fenetre rendue). Une migration reelle doit mener un `tauri build` complet sur
  Windows pour confirmer l'artefact empaquete. Prouve a ce jour : rendu et
  forwarding en mode dev, compile Rust jusqu'a "Compiling berlioz v0.1.0".
- **La productionisation du pont WS** (multi-client sur / reconnexion) n'est pas
  faite : le dev-bridge est un POC mono-client, suffisant pour le spike, pas pour
  le produit.
- **Le forwarding localhost** est prouve pour ce port dans la config WSL2
  actuelle. Un changement de mode reseau WSL (mirrored networking) n'a pas ete
  teste.
- **Le trigger exact du "WS injoignable"** du bandeau (onerror pendant le
  double-montage React StrictMode en dev) n'a pas ete epingle au pixel : il ne
  change ni la cause racine (routage RPC mono-client) ni le verdict.

## References et traces

- Architecture 2 transports : `src/lib/agentHost.ts` (isTauri/FORCE_WS:855,917 ;
  stdio:929 ; WS:978-999). Mesure 2026-08-28 (lecture).
- Spike : branche `spike/berlioz-windows-webview2-b`, commits 51fb839, 372b7e8 ;
  `src/components/SpikeBanner.tsx` ; `SPIKE.md`.
- Blocage STT au build : `tauri_build::build()` valide `bundle.resources` ;
  `stt-resources/` gitignore (`.gitignore:35`) ; `ggml-distil-fr.bin` = 646 Mo,
  absent du clone Windows. Corrige dans le spike (372b7e8).
- Mesures live du 2026-08-29 : screenshot Matteo (fenetre native + bandeau vert
  pid 5755) ; 2 sondes WS jetables (A/B recoivent supervisor.ready ; reponse de A
  volee par B, +414ms) ; toolchain observe (Rust + VS C++ + Windows SDK, 2
  pieges PATH/composant) ; pont tue proprement (SIGTERM, port 8790 libere).
- Ordre : 2026-08-28-2151 (analyse de faisabilite puis GO spike chemin B),
  coordonne via Jarvis.
