# Installer Berlioz sur macOS (v1, sans STT)

Portage macOS v1 (lot 6, spec Jarvis du 22/09/2026). Cette page decrit
l'installation pour un humain. Une session Claude Code sur le Mac peut aussi la
conduire seule : voir le skill `installer-berlioz-mac`.

## Prerequis (deja en place sur le Mac de Matteo)

- Xcode Command Line Tools (`xcode-select --install`).
- Homebrew (https://brew.sh).
- Git et GitHub CLI authentifie (`gh auth login`) : le depot est prive.
- Claude Code CLI connecte a l'abonnement (`claude auth login`).

Le script installe via Homebrew ce qui manque parmi node@22, pnpm et rust.
`cmake` n'est PAS requis (STT hors v1).

## Installation

Depuis un clone du depot (ou le script le clone dans `~/projets/berlioz`) :

```bash
scripts/mac/installer.sh
```

Le script est idempotent et relancable. Il :

1. verifie et affiche les prerequis (un manquant l'arrete, aucun outil non liste
   n'est installe en silence) ;
2. installe les outils de build absents (Homebrew) ;
3. clone ou met a jour le depot (`git pull --ff-only`) ;
4. installe les dependances : `pnpm install` a la racine, puis
   `pnpm install --ignore-workspace` dans `sidecar/` (installation standalone) ;
5. construit l'app :
   `VITE_BERLIOZ_TRANSPORT=ws VITE_BERLIOZ_HOTE=macos pnpm tauri build --config src-tauri/tauri.macos.conf.json --target aarch64-apple-darwin` ;
6. installe `Berlioz.app` dans `/Applications` (l'app precedente est sauvegardee
   avec un suffixe date) et retire la quarantaine (`xattr -dr com.apple.quarantine`) ;
7. lance l'app et attend jusqu'a 60 s que le moteur demarre (port 8790 en ecoute
   ET `supervisor.ready` dans `~/AgentDesk/logs/moteur-<date>.log`), puis imprime
   `OK` ou `KO` avec la raison.

Tout est journalise dans `~/berlioz-install-<date>.log`.

Pour rejouer seulement le temoin de fin (recette, re-tests) :

```bash
scripts/mac/verifier.sh
```

## Si la quarantaine revient (app non signee)

Berlioz n'est pas signee (pas de compte Apple Developer). Si macOS refuse de
l'ouvrir apres coup :

- clic droit sur `Berlioz.app` dans `/Applications` > **Ouvrir**, puis confirmer ;
- ou en terminal : `xattr -dr com.apple.quarantine "/Applications/Berlioz.app"`.

## La variante de build macOS

`src-tauri/tauri.macos.conf.json` est une surcharge `--config` (Windows strictement
inchange, comme `tauri.windows-ws.conf.json`). Elle :

- vide `bundle.resources` : les ressources STT (`stt-resources/berlioz-stt`,
  `ggml-distil-fr.bin`) sont hors v1, absentes d'un clone neuf, et le binaire est
  un ELF Linux ;
- fixe `bundle.targets` a `["app", "dmg"]` ;
- met `productName` a `Berlioz` (l'app par defaut s'appelle `Roster`, nom legacy) ;
- reprend `app.windows[0]` avec le titre `Berlioz` : le `--config` de Tauri REMPLACE
  le tableau `windows` (les tableaux ne sont pas fusionnes element par element), donc
  `width`/`height` y sont repetes (1100 x 750). A re-synchroniser si la taille change
  dans `tauri.conf.json`.

## Non mesure depuis WSL (regle 13)

Ces scripts ont ete ecrits et vus depuis WSL/Linux le 22/09/2026. Ont un temoin
cote Linux : le parsing, les gardes de prerequis, les messages KO (`bash -n` +
`shellcheck` verts). N'ont PAS ete executes ici et restent a confirmer sur le Mac :
`brew install`, `pnpm tauri build --target aarch64-apple-darwin`, `open`, `xattr`,
`screencapture`, `lsof`, et le format exact de `claude auth status` sous macOS.
