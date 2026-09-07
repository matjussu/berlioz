# Installation du Poste de travail des agents

Le Poste de travail donne aux agents hébergés : web public, bureau Windows (Lot 2),
et plus tard le Chrome connecté (Lot 3). Seul le **palier bureau Windows** demande
une installation ; le web (palier 1) est natif.

## Ce qui est automatique
- Serveur `poste` en-process, `poste_capacites`, `poste_web_lire`, carte des chemins,
  journal, outils Windows : dans le moteur, rien à installer.
- Le pont Python démarre tout seul au premier geste Windows et se relance s'il meurt.

## Ce qui reste manuel (signalé par `poste_capacites`)
1. **Dépendances Python Windows** (palier bureau Windows). Une commande, sans admin :
   ```bash
   bash scripts/poste-install.sh
   ```
   Le script vérifie que `python.exe` (Windows) est joignable via l'interop, installe
   `mss` / `pywinauto` / `pywin32` / `pyautogui` en `--user` (aucun admin), puis
   vérifie que les modules s'importent. Idempotent : relançable sans risque.

   Prérequis : Python pour Windows installé (python.org). Mesuré le 07/09 :
   Python 3.13.12, install `--user` en ~53 s la première fois, sans admin.

2. **Extension Chrome + appairage** (palier navigateur, Lot 3). Le backend (Playwright MCP
   en mode extension) est dans le moteur et démarre tout seul au premier geste nav. Il
   reste trois choses à poser une fois, côté Matteo.

   a. **Installer l'extension** « Playwright Extension » dans le Chrome de Matteo depuis le
      Chrome Web Store (id `mmlmfjhmonkocbjadbfplnigmagldckm`) :
      `https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm`

   b. **Poser le jeton d'appairage.** L'extension affiche un jeton
      (`PLAYWRIGHT_MCP_EXTENSION_TOKEN`) dans son popup. Le copier dans le fichier
      **`$WORKSPACE/poste-nav/extension-token`** (une seule ligne, le jeton), où
      `$WORKSPACE` = `ROSTER_WORKSPACE`, sinon `~/AgentDesk` par défaut. Hors dépôt,
      droits **600** :
      ```bash
      mkdir -p ~/AgentDesk/poste-nav
      printf '%s' 'LE-JETON-AFFICHE-PAR-L-EXTENSION' > ~/AgentDesk/poste-nav/extension-token
      chmod 600 ~/AgentDesk/poste-nav/extension-token
      ```
      Le moteur lit ce fichier et passe le jeton au Playwright MCP en variable
      d'environnement (jamais dans un log, un message, ni le dépôt). **Fichier absent ->
      `poste_capacites` affiche « jeton d'extension absent : <chemin> »** (G6) : rien ne
      pend, la raison nomme le fichier à poser.

   c. **(Chrome Windows) indiquer l'exécutable.** En mode extension, le relais Playwright
      **ouvre lui-même un navigateur** sur sa page de connexion : c'est CE navigateur dont
      l'extension joint le relais. Pour que ce soit le **Chrome Windows de Matteo** (son
      profil, l'extension déjà installée) et non un Chrome Linux du moteur, le moteur passe
      `--executable-path` au Playwright MCP. Par défaut il prend
      `/mnt/c/Program Files/Google/Chrome/Application/chrome.exe` **s'il existe**. Chemin
      différent (Chrome portable, autre disque) : le poser dans
      **`$WORKSPACE/poste-nav/chrome-path`** (une seule ligne = le chemin). Fichier absent
      ET défaut absent -> le moteur laisse Playwright ouvrir le Chrome **local** (cas Linux
      de l'e2e).

   d. **Vérifier** avec **`poste_capacites`** (côté agent) : le palier « Paliers 2-3 -
      Chrome connecté » passe à **DISPONIBLE** (« extension connectée »). Au premier geste
      nav, le Chrome Windows s'ouvre sur la page de connexion dans le profil de Matteo, et
      l'extension joint le relais WSL (`ws://localhost:<port>`, Windows -> WSL). Tant que ce
      n'est pas fait, `poste_capacites` affiche la raison — il ne pend pas (G6).

3. **Sessions connectées** (comptes Google, etc.) : attribuées par agent dans Réglages,
   hors périmètre de cette installation.

## Vérifier
- `poste_capacites` (côté agent) liste chaque palier : disponible ou non ET pourquoi.
- Le panneau **Réglages > Actions machine** montre le journal des actions du poste
  (lecture seule, dérivé du disque `poste-journal.ndjson`).

## Limites connues (mesurées)
- WSL -> port TCP Windows : bloqué (pare-feu). Le pont passe par stdio interop, pas
  par un port. (Le navigateur, lui, se connectera dans l'autre sens : Chrome Windows
  -> port WSL, qui marche.)
- Action sur le bureau : par **message ciblé** (sûr, même pendant que Matteo travaille),
  jamais par input global. Le repli pixel reste NON MESURÉ tant qu'un dialogue de bureau
  sécurisé est ouvert.
