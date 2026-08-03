# Roster (POC)

App desktop locale (Tauri 2) qui transforme un setup multi-agents Claude Code
en produit cle en main. Cible V1 : power-users Claude Code. Voir
`docs/SPEC-v0.md` (architecture) et `CONTRACT.md` (bus de coordination).

## Architecture POC

```
Tauri 2 (Rust)  --spawn-->  sidecar Node "agent-host" (supervisor)
     |                            |  fork 1 process / agent
  React/TS UI  <--JSON-lines-->   +-- agent-child (session Agent SDK persistante)
```

- Etat agent = fichiers lisibles dans `~/AgentDesk/` (markdown + JSON,
  ouvrable comme vault Obsidian). L'app est une vue sur des fichiers.
- Auth : session Claude Code locale de l'utilisateur (abonnement), aucune
  cle API. Les variables `ANTHROPIC_*` sont retirees de l'env du SDK.
- Resume : le `session_id` SDK est persiste dans `agent.json` et repasse en
  `resume` au redemarrage -> la conversation survit aux restarts.

## Lancer

Prerequis : Node 22+, pnpm, Claude Code CLI authentifie. Pour l'app native :
toolchain Rust + libs Tauri Linux (webkit2gtk 4.1, gtk3,
libayatana-appindicator, librsvg).

```bash
pnpm install && cd sidecar && pnpm install && cd ..
pnpm tauri dev          # app native complete
```

Mode NAVIGATEUR (sans Rust, dev quotidien) : deux terminaux.

```bash
pnpm bridge             # pont WebSocket :8790 -> supervisor
pnpm dev                # puis ouvrir http://localhost:1420
```

Sidecar seul (sans fenetre, debug) :

```bash
node sidecar/test-drive.mjs "ta question"
```

## Tester

```bash
pnpm test:sec           # suite AUDITEE, a sec : 0 session SDK, 0 quota.
                        # C'est celle qu'on rejoue en continu et en audit.
pnpm test:full          # test:sec + tout le reste. A lancer AVANT une
                        # livraison importante, et au moins une fois avant
                        # de parler de merge sur main.
                        #   - a sec mais hors chaine : approval, relay,
                        #     import, bus, falsification
                        #   - consomment de VRAIES sessions SDK (donc du
                        #     quota) : wiring, multi, crash, telegram
                        # Pourquoi cette cible existe : ce qui vit hors de la
                        # suite auditee pourrit sans temoin. Le 21/07,
                        # test-relay a casse plusieurs heures sans que rien ne
                        # le dise, parce qu'il n'etait dans aucune chaine.
                        # (test-drive n'y est pas : c'est un driver manuel,
                        # pas un test - il n'affirme rien.)

pnpm test:unit          # unitaires bus + supervisor (cas laids), 23 tests
pnpm test:bus           # vecteurs CONTRACT V1-V4 (redelivery post-restart reel)
pnpm test:multi         # 2 agents en parallele (2 sessions SDK, personas)
pnpm test:crash         # SIGKILL d'un agent : isolation, statut UI, resume
pnpm test:wiring        # cablage agent<->bus : reveil inbound + C1 anti-usurpation
pnpm test:telegram      # connecteur Telegram T1-T6 + T3bis (API MOCKEE, 0 reseau)
pnpm test:discord       # connecteur Discord DC1-DC7, routage par salon (a sec)
pnpm test:approval      # centre d'approbation A1-A6 (A6 = approbation forgee impossible)
pnpm test:relay         # relais Telegram des approbations P1-P7 (boutons inline, API MOCKEE)
pnpm test:import        # import de setup Claude Code (I1-I5, source jamais modifiee)
pnpm test:obs           # observabilite agents O1-O7 (a sec)
pnpm test:batch         # regroupement des messages au demarrage B1-B3 (a sec)
pnpm test:projet        # tableau de bord projet D1-D8 + etancheite (a sec, sans quota)
pnpm test:sec           # TOUTES les suites A SEC : auditables sans quota
pnpm test:falsify       # SUITE DE FALSIFICATION : chaque garantie doit savoir echouer
pnpm verify:ui          # verify-kit : chat reel en navigateur + console
bash ~/projets/.claude/scripts/verify-web.sh   # gate statique
```

## Production : elle ne vit PAS dans cet arbre

Depuis le 03/08, la sentinelle relance Berlioz depuis un arbre a part -
`~/berlioz-production`, un **clone complet** sur `main`. Cet arbre-ci est
l'etabli : on y monte des branches, on y lance des vecteurs qui tuent le pont,
et **rien de tout ca n'atteint le telephone**.

Avant cette separation, la sentinelle relancait depuis l'arbre de travail :
toute branche montee pour une verification partait en production au relevement
suivant. Trois fois en deux jours, dont une le 02/08 **sans aucun geste
humain**. C'est le seul defaut du projet qui pouvait mettre du code non merge
sur le telephone de Matteo sans que personne le decide.

```bash
pnpm deployer          # met main en production (le SEUL geste qui le fait)
pnpm deployer --sans-relance   # pose le code sans le mettre en vigueur
pnpm verify:fenetre    # temoin : monter une branche ici ne deplace pas la production
```

**Merger sur `main` ne deploie plus.** C'est voulu. Si on oublie de deployer,
la production sert un commit plus ancien - et le badge de version sur la page
le dit en trois secondes (`<meta name="berlioz-version">`). Un oubli visible
vaut mieux qu'un accident invisible.

Deux pieges mesures, ecrits ici parce qu'ils se repayent sinon :

- **un worktree ne convient pas** : son `.git` est un *fichier*, et les deux
  releveurs de version lisent `.git/HEAD` en direct. `versionArbre(worktree)`
  rend `null`, donc le badge deviendrait muet. La production doit etre un clone.
- **`pnpm install` dans `<prod>/sidecar` exige `--ignore-workspace`** : sans le
  drapeau, pnpm remonte au `pnpm-workspace.yaml` de la racine, installe les 426
  paquets du front, laisse `ws`, `zod` et le SDK **absents**, et rend « done »
  sans erreur. `pnpm deployer` le fait pour vous et verifie la PRESENCE des
  trois, pas le succes de l'installation.

## Reperes code

| Chemin | Role |
|---|---|
| `sidecar/src/supervisor.mjs` | agent-host : registry d'agents, IPC stdio JSON-lines, bootstrap workspace |
| `sidecar/src/agent-child.mjs` | 1 process = 1 session Agent SDK (queue + AsyncGenerator, streaming, resume) + tool `bus_publish` et injection des enveloppes entrantes |
| `sidecar/src/approval/hub.mjs` | centre d'approbation : file, decisions, regles, audit, timers (service interne) |
| `sidecar/src/approval/rules.mjs` | regles d'autorisation en syntaxe permission rules Claude Code |
| `sidecar/src/bus.mjs` | bus de coordination reel (CONTRACT.md : persist-then-notify, curseur, redelivery) |
| `sidecar/test-bus.mjs` | vecteurs V1-V4 du CONTRACT (round-trip, redelivery post-restart, rejet broadcast, ping/pong) |
| `src/lib/agentHost.ts` | client du sidecar cote UI (plugin shell Tauri) |
| `src/App.tsx` | fenetre de chat agent Main |

Etude d'architecture prealable : opcode (AGPL, inspiration structurelle
uniquement, zero code copie) et claude-agent-sdk-starter (pattern session
SDK streaming input). Details dans le rapport d'ordre du 2026-07-20.
