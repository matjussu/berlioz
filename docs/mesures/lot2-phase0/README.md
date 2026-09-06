# Traces de mesure - Editeur MD lot 2, Phase 0 (2026-09-06)

Trace des mesures de la Phase 0 (conception : `docs/CONCEPTION-editeur-md-lot2.md`).
Commitees ici EXPRES : au lot 1, le banc `plate-gate/` n'avait pas ete commite et le
corpus etait irrecuperable (ecart signale S1 du doc). On ne reperd pas la trace.

## Contenu
- `corpus-manifest.json` : les 24 docs du corpus (chemin source + sha256 + zone + features).
  Pas de copie du contenu (docs reels de ~/projets et ~/obsidian-vault).
- `mesure1-roundtrip-metrics.json` : resultats round-trip Plate config EDITION (list-classic).
- `mesure2-fswatch.json` : resultats fs.watch natif sur ce WSL.
- `*.mjs` : les bancs, jetables mais conserves pour reproductibilite.
- `diag-rename.mjs` / `diag-nonrecursive.mjs` : diagnostics du lot 2a. Le premier montre
  qu'un `fs.watch` RECURSIF cesse de voir un fichier apres un temp+rename (delta 0) ; le
  second qu'un `fs.watch` NON-recursif sur le dossier survit (1 evenement par ecriture).
  C'est ce qui a fait passer le watcher de recursif-sur-racine a non-recursif-sur-le-dossier
  (correction S2 de la conception, regle 13 : la sequence reelle a corrige la mesure isolee).

## Reproduire (deps front installees : pnpm install)
- Corpus : `node select-corpus.mjs` (re-selectionne par la MEME methode ; le manifeste
  pinne les 24 par sha256 pour verifier l'identite).
- Mesure 1 : `node mesure1-roundtrip.mjs` (attend le corpus dans `../../plate-edition-gate/corpus`).
- Repro cause perte : `node repro-fence-in-list.mjs` (fence dans liste -> contenu perdu).
- Mesure 2 : `node mesure2-fswatch.mjs` (dossier de test jetable dans os.tmpdir()).

Note : les scripts lisent/ecrivent dans le banc jetable `plate-edition-gate/` a la racine
du worktree ; les copies ici sont la trace figee, pas le banc vivant.
