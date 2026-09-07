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

## Resultat honnete : UN cas surface (etait masque par l'abort)

Faire tourner la suite a REVELE une garantie non-falsifiable qui etait cachee derriere
l'abort preflight (la suite ne s'executait plus) :

- **[GATE] "les actions gatees sont reellement bloquees"** : `normal=PASS
  sabote(gate-always-allow)=VERT` -> NON FALSIFIABLE. La proprete du meme fichier
  (`test-approval.mjs`) est prouvee ailleurs : C1, A6, P5/P7 sont FALSIFIABLES dans le
  MEME run (meme decor). Ce n'est donc pas un artefact de decor : le levier
  `gate-always-allow` ne casse pas l'assertion du test GATE - le test ne prouve pas que le
  gate bloque vraiment.

C'est une dette SEPAREE, hors du perimetre de ce micro-lot (le gate est une autre
garantie, non touchee ici). A traiter dans un micro-lot dedie : soit l'assertion GATE ne
dependait pas du gate (a re-cabler pour exercer le vrai chemin PreToolUse), soit le levier
gate-always-allow ne s'applique pas au chemin teste. `exit 1` de `test:falsify` est donc le
resultat HONNETE : la suite fait desormais son travail et attrape ce cas.

## Reproduire

```bash
git worktree add ../berlioz-wt-x -b tmp origin/main
ln -s "$PWD/sidecar/node_modules" ../berlioz-wt-x/sidecar/node_modules
cd ../berlioz-wt-x && pnpm test:falsify
```
