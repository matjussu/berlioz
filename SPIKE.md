# SPIKE (JETABLE) - Berlioz app Windows native WebView2, chemin B (WS vers moteur WSL)

Branche `spike/berlioz-windows-webview2-b`. NE PAS MERGER sur main. But : trancher 2 inconnues du
verdict de faisabilite (ordre 2026-08-28-2151) AVANT toute migration.

## Ce que ce spike PROUVE (les 2 mesures)
1. **Rendu WebView2** : le vrai front Berlioz (React 19 + Tailwind) s'affiche dans une fenetre
   Windows NATIVE (WebView2), sans WSLg.
2. **Forwarding localhost WSL2 -> Windows** : l'app Windows joint le moteur (sidecar) qui tourne dans
   WSL, en WebSocket, et recoit une VRAIE donnee (pas juste "connecte").

## Comment c'est cable (rappel mesure)
- agentHost.ts a deja 2 transports : stdio-Tauri (app native) OU WebSocket vers `ws://localhost:8790`
  (dev-bridge). Le flag `VITE_FORCE_WS=1` (spike) force le WS meme en Tauri, pour que l'app Windows
  parle au moteur WSL par le port (le stdio-Tauri spawnerait un node Windows, pas le moteur WSL).
- Le `SpikeBanner` (bandeau en haut) est un temoin AUTONOME : il ouvre sa propre WS, affiche l'etat +
  la donnee reelle recue (l'event `supervisor.ready` porte le pid + le workspace REELS du process WSL).

---

## PARTIE A - cote WSL (le moteur) : lancer le dev-bridge

Sur un workspace JETABLE (pour NE PAS entrer en conflit avec le verrou du moteur reel sur ~/AgentDesk).

A1. Dans WSL, terminal :
```
cd ~/projets/berlioz
ROSTER_WORKSPACE=/tmp/berlioz-spike node sidecar/src/dev-bridge.mjs
```
**Temoin de succes A1** : la ligne `[dev-bridge] ws://localhost:8790 -> supervisor pid <N>` s'affiche.
Laisser ce terminal OUVERT (le pont doit tourner pendant le test).

> Claudette peut lancer A1 elle-meme cote WSL au moment du test (elle est dans WSL) - a coordonner.

---

## PARTIE B - cote WINDOWS (la GUI) : builder + lancer l'app

### Prerequis Windows (a installer une fois)
B1. **Rust (toolchain MSVC)** : telecharger `rustup-init.exe` sur https://rustup.rs, l'executer,
    choisir l'installation par defaut (MSVC).
    **Temoin B1** : ouvrir un NOUVEAU terminal PowerShell et taper `rustc --version` -> une version
    s'affiche (ex: `rustc 1.8x.0`).
B2. **Node.js + pnpm** : installer Node LTS depuis https://nodejs.org, puis `npm i -g pnpm`.
    **Temoin B2** : `node --version` et `pnpm --version` affichent chacun une version.
B3. **WebView2 Runtime** : deja present sur Windows 10/11 a jour (fourni avec Edge). Si absent,
    installer l'"Evergreen Bootstrapper" de Microsoft (WebView2).
    **Temoin B3** : (implicite) l'app s'ouvrira a l'etape B7 ; si WebView2 manque, Tauri le dira.

### Recuperer le code du spike sur Windows
B4. Cloner la branche spike depuis GitHub (git for Windows requis) :
```
git clone -b spike/berlioz-windows-webview2-b https://github.com/matjussu/berlioz.git C:\berlioz-spike
cd C:\berlioz-spike
```
**Temoin B4** : le dossier `C:\berlioz-spike` existe et contient `src-tauri\` et `src\`.

B5. Installer les dependances front :
```
pnpm install
```
**Temoin B5** : se termine sans erreur, un dossier `node_modules` apparait.

### Lancer l'app (WebView2) avec le transport WS force
B6. **IMPORTANT** : le dev-bridge WSL (Partie A) doit deja tourner.
B7. Dans `C:\berlioz-spike`, PowerShell :
```
$env:VITE_FORCE_WS=1
pnpm tauri dev
```
(La 1re fois, la compilation Rust prend quelques minutes.)
**Temoin B7** : une fenetre Windows NATIVE titre "Roster" s'ouvre.

> Variante artefact durable (au lieu de B7) : `$env:VITE_FORCE_WS=1; pnpm tauri build` -> produit
> `src-tauri\target\release\berlioz.exe` (+ installeurs sous `bundle\`). Lancer le .exe.

---

## LIRE LES 2 MESURES (dans la fenetre ouverte)
- **Bandeau en HAUT de la fenetre** :
  - **MESURE 1 (rendu WebView2) VERTE** si : vous LISEZ le bandeau et voyez l'app en dessous.
    Un bandeau et une interface = WebView2 rend le front. OK.
  - **MESURE 2 (forwarding) VERTE** si : le bandeau passe au VERT et affiche
    `MOTEUR WSL JOINT : pid <N>, ws /tmp/berlioz-spike`. Ce pid vient du VRAI process WSL -> le
    forwarding localhost marche et une vraie donnee a traverse. Il montre aussi `agents recus : <N>`.
  - **ECHEC** : bandeau ROUGE `WS injoignable (ws://localhost:8790)...` -> voir "si le forwarding
    coince" ci-dessous.

## Si le forwarding coince (bandeau rouge)
1. Verifier que le dev-bridge WSL (A1) tourne toujours (son terminal).
2. WSL2 forwarde normalement localhost -> Windows. Si ce n'est pas le cas (config "mirrored" ou
   ancienne), recuperer l'IP WSL cote WSL : `hostname -I` (ex: 172.x.x.x), et remplacer
   `ws://localhost:8790` par `ws://<IP-WSL>:8790` dans `src/components/SpikeBanner.tsx` + le
   `BRIDGE_URL` d'agentHost, rebuilder. (A remonter comme mesure : localhost a-t-il suffi ?)
3. Pare-feu Windows : autoriser la connexion locale si une pop-up apparait.

## Ce qu'on REMONTE (a Jarvis)
- Mesure 1 : la fenetre native s'ouvre-t-elle et le front s'affiche-t-il ? (oui/non + capture)
- Mesure 2 : le bandeau devient-il VERT avec un pid ? `localhost` a-t-il suffi ou a-t-il fallu l'IP
  WSL ? (le detail du forwarding est une inconnue-cle du verdict)

## Nettoyage (spike jetable)
- Cote Windows : supprimer `C:\berlioz-spike`.
- Cote WSL : Ctrl-C sur le dev-bridge, `rm -rf /tmp/berlioz-spike`.
- La branche `spike/berlioz-windows-webview2-b` reste sur GitHub comme trace, jamais mergee ; a
  supprimer une fois le verdict tire.
