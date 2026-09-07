# Micro-lot test:falsify preflight (07/09/2026)

Ordre 2026-09-07-1552. Objectif : que `pnpm test:falsify` tourne de bout en bout et
rende un resultat honnete pour chaque CASE, apres l'abort preflight releve au lot 3.

## Ce qui abortait (2 CASES orphelins, pre-existants a main)

Tracage `git log -S <levier> -- sidecar/src/sabotage.mjs` :

- **DC-ROUTE / `discord-route-guess`** : ajoute par 9feff3b, RETIRE par **40b2097**
  ("refactor(discord): retire le connecteur Discord mort"). Le connecteur Discord n'a
  jamais ete instancie (code mort) ; 40b2097 a supprime connector/api/channels-core, le
  levier, le script `test-discord.mjs` et le maillon test:sec - mais a OUBLIE le CASE.
  Issue (b) : CASE **retire**, SANS successeur (Telegram a sa propre couche). Trace
  `docs/SUCCESSIONS.md`.
- **LIVREE-RESET-QUOTIDIEN / `reset-vanish-non-sur-main`** : ajoute par 89ee0a6, RETIRE
  par **6256372** ("refactor(planning): archivage Livree MANUEL (clore/rouvrir) + badge
  sur-main dev-only"). Pivot Matteo 04/09 : archivage AUTO -> MANUEL, le reset quotidien
  auto (que le levier falsifiait) a disparu. Issue (b/supersession) : CASE marque
  `remplaceePar: LIVREE-SUR-MAIN-BADGE` (temoin git dur survivant, meme test-file), trace
  `docs/SUCCESSIONS.md` (`## LIVREE-RESET-QUOTIDIEN -> LIVREE-SUR-MAIN-BADGE`).

## Garde preflight durci

`test-falsification.mjs` liste desormais TOUS les cas orphelins d'un coup - levier inconnu
ET script absent (`existsSync`) - au lieu d'aborter au premier. `test-discord.mjs` absent
aurait sinon fait echouer la suite en cours de route.

## Run complet (sortie : `falsify-run-2026-09-07.txt`)

`pnpm test:falsify` depuis un worktree dedie (berlioz-wt-microlot-falsify @ 83c090b + ce
lot), node_modules symlinke sur l'arbre principal. Moteur 8790/8792 vivant AVANT, PENDANT
et APRES (aucun test ne touche la prod ; garde `test-pont-de-test.mjs`).

- **Duree : 1693 s (~28 min)**.
- Preflight : PASSE (0 orphelin). Succession tracee : `MOB-LECTURE -> MOB-CLOTURE`,
  `LIVREE-RESET-QUOTIDIEN -> LIVREE-SUR-MAIN-BADGE`.
- **115 garanties testees : 114 FALSIFIABLES, 1 NON FALSIFIABLE, 0 CASSE.**

## Un 3e CASE perime, surface par la reparation du preflight, RETIRE ici

Faire tourner la suite a REVELE une garantie non-falsifiable que l'abort preflight
masquait (la suite ne s'executait plus) :

- **[GATE] "les actions gatees sont reellement bloquees"** : `normal=PASS
  sabote(gate-always-allow)=VERT` -> NON FALSIFIABLE (run complet ci-dessus). Pas un
  artefact de decor : C1, A6, P5/P7 (meme fichier `test-approval.mjs`, MEME run) sont
  FALSIFIABLES. Le levier `gate-always-allow` ne casse pas l'assertion GATE.

Mesure (Jarvis + moi) : c'est un CASE PERIME, meme nature que les deux autres. Y2-REEL
(**97dbc53**, decision Matteo 19/08) a fait passer les agents en `permissionMode: auto` -
"plus aucune permission d'outil ne remonte a une decision humaine". Le gate PreToolUse rend
desormais allow / deny (garde catastrophe SEULE) / DEFER au classifieur auto
(`test-approval.mjs` L146 : "Y2: AUCUNE approbation humaine demandee, le gate defere").
Sous `gate-always-allow` on remplace un defer par un allow, ce que le classifieur aurait
rendu : l'assertion ne peut plus rougir, il n'y a plus rien a bloquer PAR LE GATE.

**Retire dans cette PR** : GATE `remplaceePar: POSTE-SHELL-GARDE` (le seul blocage survivant,
la garde catastrophe, teste par `garde-catastrophe-off` - vu rouge dans le run complet),
`remplaceeLe: 2026-08-19`, trace `docs/SUCCESSIONS.md` (`## GATE -> POSTE-SHELL-GARDE`, CE
QU'ON PERD : le gate humain sur les outils, decision Matteo). Verifie apres le retrait :
`test-approval.mjs` normal VERT (Y2 defer + H manuel + A6 + timers), garde de succession
PASSE (3 successions tracees), header = **114 garanties** (GATE exclu de A_MESURER). Deduit
du run complet (GATE etait le seul NON FALSIFIABLE, 0 CASSE) : la suite passe a **114
falsifiables, 0 NON FALSIFIABLE -> exit 0** (non rejoue les 28 min, deduit de la mesure).

## Reproduire

```bash
git worktree add ../berlioz-wt-x -b tmp origin/main
ln -s "$PWD/sidecar/node_modules" ../berlioz-wt-x/sidecar/node_modules
cd ../berlioz-wt-x && pnpm test:falsify
```
