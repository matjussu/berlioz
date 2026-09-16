# [2026-09-16-1210] Preuve et verdict sur l'ordre natif

- to : claudette
- worktree : berlioz-wt-preuve-verdict
- branche : feature/berlioz-preuve-verdict
- pr : (a ouvrir)
- verdict_detclau : (en attente)

Statut : NON DISPATCHE. Sequence APRES le merge du lot moteur-journal de claudette
(worktree berlioz-wt-moteur-robuste, branche feature/berlioz-moteur-journal). Une
seule claudette a la fois ; son lot merge d'abord (il journalise les morts du
moteur). Merge order impose par Matteo/Jarvis le 16/09.

## Contexte

La preuve attendue d'un ordre, la preuve livree et le verdict de detclau vivent
hors du bus. Ce lot les rend natifs a Berlioz. Spec complete et approuvee :
`docs/CONCEPTION-preuve-verdict-ordre.md` (relue par Jarvis, 12 ancrages verifies).

## Livrables

Suivre la chaine des surfaces de la spec (section 3), donnee de bout en bout :
1. `CONTRACT.md` : `preuve_attendue?` sur `order`, `preuve_livree?` sur
   `order-done`, type `verdict` `{order_id, statut, preuves[], note?}` avec
   `reply_to` = id de l'order-done juge. Sous-section additif v0.5 + vecteurs.
2. `sidecar/src/bus.mjs` : `"verdict"` dans `TYPES` (ni HUB_ONLY ni DISPATCH_ONLY).
3. `sidecar/src/agent-child.mjs` : `"verdict"` dans l'enum du tool `bus_publish` ;
   description du payload etendue (preuve_attendue, preuve_livree, forme verdict).
4. `sidecar/src/supervisor.mjs`, `dispatcherOrdre` (l.593) : `preuve_attendue`
   ajoute au destructure et pose sur le payload construit, modele `depends_on`.
   Point porteur : seul `order` filtre par liste blanche ; order-done et verdict
   passent verbatim.
5. `sidecar/src/projects/aggregate.mjs`, `ordersFromBus` : projeter
   `preuve_attendue`, `preuve_livree`, `verdict`, `done_id` ; branche `verdict`
   avec `cible = reply_to` et calcul du perime ; `"verdict"` dans `TYPES_ORDRE` et
   `TYPES_RETOUR`.
6. `sidecar/src/mobile/projection-ordre.mjs` : declarer les 4 cles neuves dans
   `ECARTES` avec motif (donnee d'abord, UI ensuite).
7. Vecteurs de falsification (spec section 4).

Chaque surface porte, dans son commit, l'ancre citee ; commit etroit par surface.

## Criteres de done, avec preuve attendue

1. VERDICT-TYPE vert + levier rouge (verdict accepte, round-trip).
2. PROJECTION-TROIS vert (les trois champs projetes sur l'ordre).
3. VERDICT-ORPHELIN vert (verdict sur ordre inconnu compte en retour-orphelin).
4. VERDICT-PERIME vert + levier rouge (re-livraison depasse le verdict).
5. `verifierProjectionOrdre` vert avec les 4 cles declarees.
6. RETROCOMPAT vert (ordre/done sans champs inchanges).
7. WHITELIST-ORDRE vert (preuve_attendue passe le dispatch).
8. Suite de tests sidecar complete au vert AVANT toute UI (gate).
Preuve pour chacun : la sortie du runner de tests citee (nom du vecteur, vert, et
son levier au rouge). Un test vert sans son levier rouge ne prouve rien (regle 9).

## Enjeu

Sans ces champs natifs, le verdict de detclau et les preuves restent dans des notes
hors bus : le Planning ne peut pas afficher l'etat de verification d'un ordre, et le
merge se decide sur du texte non trace. C'est la brique qui permet a Berlioz de
porter preuve et verdict, et de faire maigrir la note d'ordre.

## Interdits

- Aucune op sur `.git` (rebase, reset, remote, init) sans annonce prealable a
  telead ET a l'autre agent du depot (regle 14). Commit etroit, jamais `git add -A`.
- Ne pas toucher l'UI ni un build front avant le gate (donnee verte). Si le lot
  gonfle, STOP a la donnee.
- Champs OPTIONNELS : ne jamais les rendre obligatoires (casse la retrocompat).
- Ne rien deviner : verdict et preuve viennent de l'evenement qui les porte, jamais
  d'une heuristique.
- Ton edit de supervisor.mjs est en l.593. Le lot moteur-journal (merge AVANT ce
  lot) touchait supervisor.mjs a ~l.15 (import), ~l.189 (CHILD_PATH) et ~l.6086
  (mesure claudette 16/09, mes chiffres l.3021/5871 etaient faux) - loin de ta
  zone. Rester sur ta zone.
