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

2. **Extension Chrome** (palier navigateur, Lot 3). Le backend (Playwright MCP en mode
   extension) est dans le moteur et démarre tout seul au premier geste nav ; il reste UNE
   chose manuelle : installer l'extension dans le Chrome de Matteo et la connecter.
   - Dans le Chrome de Matteo, installer **« Playwright Extension »** depuis le Chrome Web
     Store (id `mmlmfjhmonkocbjadbfplnigmagldckm`).
     `https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm`
   - Ouvrir le popup de l'extension et **connecter** au serveur du poste (relais WSL sur
     `127.0.0.1`, port par défaut 9333 ou `ROSTER_POSTE_NAV_PORT`). Un clic.
   - Vérifier avec **`poste_capacites`** (côté agent) : le palier « Paliers 2-3 - Chrome
     connecté » passe à **DISPONIBLE** (« extension connectée »). Tant que ce n'est pas
     fait, il affiche la raison (« extension Chrome non connectée ») — il ne pend pas (G6).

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
