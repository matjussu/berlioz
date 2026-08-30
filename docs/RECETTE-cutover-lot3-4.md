# Recette-checklist du cutover (Lot 3.4) - le .exe fait TOUT ce que WSLg faisait

> Draft initial Claudette 2026-08-29, REVISE 2026-08-30 (Option A loopback livree
> + modele app-lifecycle foreground integre + plan de merge). Re-home sur branche
> propre `docs/cutover-lot3-4-recette` (off ca38388) : l'ancienne
> `docs/recette-cutover-lot3-4` portait du CODE pre-#114 (stale) - a retirer, voir
> plan de merge en fin de doc.
>
> Le cutover bascule le Berlioz quotidien de `pnpm tauri dev` (GUI via WSLg,
> chemin A stdio) vers Roster.exe (fenetre Windows native, chemin B WS). G-cutover
> = cette liste passe INTEGRALEMENT sur le .exe. Un item que WSLg faisait et que
> le .exe ne fait pas = cutover NON acquis (on ne bascule pas ; WSLg reste en
> repli). Chaque item est un TEMOIN a cocher en recette LIVE via Matteo ; les
> verdicts live ne se cochent pas sans lui. Ce doc EST la liste, pas la preuve.
>
> Modele acte (PR #114, 29/08) : le moteur est un ENFANT FOREGROUND MANAGE de
> l'app (parite chemin A stdio), PAS un detache durable hors session (le detache
> est reape par WSL2 sans systemd). "Rouvrir l'app relance le moteur" remplace
> "survie independante". Le pendant moteur-mort-au-crash est couvert par ce geste,
> pas par un daemon.

## Prealable transport (chemin B, Option A loopback)
- [ ] Le .exe est build avec `VITE_BERLIOZ_TRANSPORT=ws` (parle au moteur WSL en
      WS, pas de sidecar stdio). Temoin : au lancement moteur down, il tente le WS
      (etat "transport ferme"), pas un spawn node local.
- [ ] Build SANS `VITE_BRIDGE_HOST` -> l'app cible `ws://127.0.0.1` (defaut
      `PONT_LOOPBACK_HOST`, Option A / PR #115). Fin de l'ambiguite localhost->::1.
- [ ] Le launcher wake (Lot 3.1) reveille le moteur si down (wsl.exe) -> l'app se
      connecte (G-wake, deja prouve live 30/08, re-confirmer sur ce build).
- [ ] Le moteur tourne sur le VRAI workspace `~/AgentDesk` (pas un throwaway) ->
      les agents reels (agenttest/claudette/dev/jarvis/main) apparaissent.

## Gate loopback (Lot 3.2) - Option A LIVREE (PR #115), reste le re-test live
- [ ] `ss -ltnp | grep 8790` cote WSL = `127.0.0.1:8790` (PAS `*`, PAS `::`) ->
      le moteur foreground bind bien loopback IPv4 (fin de l'expo reseau WSL).
- [ ] L'app (ws://127.0.0.1) CONNECTE ce bind et PEUPLE (le finding IPv6/IPv4 du
      30/08 est corrige : plus de fige sur ::1). C'EST le re-test live du 3.2.
- Deja acquis headless (ne pas rejouer) : forwarding IPv4 prouve 30/08
      (TcpTestSucceeded 127.0.0.1) ; falsif famille `sidecar/test-bind-family.mjs`
      (bind ::1 -> app RATE ECONNREFUSED) ; accord de famille STRUCTUREL (source
      unique PONT_LOOPBACK_HOST). Falsif live optionnelle : relancer moteur avec
      `ROSTER_BRIDGE_HOST=::1` -> l'app IPv4 ne connecte pas ("injoignable").

## Agents (coeur)
- [ ] La liste des agents s'affiche avec leurs statuts reels (mesures du moteur).
- [ ] Ouvrir un agent : son fil de conversation se charge (historique).
- [ ] Envoyer un message a un agent -> il repond dans le fil.
- [ ] Piloter : demarrer / arreter / endormir ; "/clear" natif (clear-reboot) ;
      regler modele + effort. Chaque geste a son effet.
- [ ] Etats fins (suspendu / en file au plafond) affiches correctement.
- [ ] Cold-start : un message a un agent arrete le reveille.

## Telegram (connecteurs + manager)
- [ ] Les canaux actifs sont listes (Reglages > Canaux) avec leur etat MESURE
      (battement, dernier message), pas juste "configure".
- [ ] Un message Telegram entrant arrive dans le fil de l'agent.
- [ ] Le manager (BerliozAdminBot) tourne ; creation d'un canal par TAP (Managed
      Bots, deep-link) fonctionne de bout en bout.
- [ ] Nom d'affichage editable (setMyName) ; canal toujours allume.

## STT vocal (deja prouve live 30/08, re-confirmer sur le build Option A)
- [ ] Note vocale Telegram -> transcription AFFICHEE dans le fil (positif).
      Prouve live 30/08 sur le build 3.1 (bulle transcrite, triple temoin) ; ici
      on RE-CONFIRME que ca tient sur le build Option A (non-reg).
- [ ] STT casse (env absent) -> "transcription impossible" VISIBLE, pas un
      silence (regle 9 ; prouve live 30/08, connector.mjs:688-690 + rendu front).

## Vue mobile (telephone)
- [ ] Vue mobile depuis le bureau ; appairage par code ; le telephone LIT.
- [ ] Droit d'AGIR accorde/retire DEPUIS LE POSTE (bureau, Lot 0, plus de
      code-sentinelle).
- [ ] Ecran degrade honnete quand Berlioz est down ("injoignable, relancez depuis
      le poste").

## Arbitrages / approbations
- [ ] Un agent pose un arbitrage -> remonte au bureau ET a l'accueil mobile.
- [ ] Repondre / decider depuis le bureau -> effet.

## Surfaces produit
- [ ] Accueil, Planning (kanban + projection), Projets (reflet dossier +
      langages/statut derives), Backlog (registre durable), Reglages (canaux,
      graphe/roles, nouvel agent via l'intendant).
- [ ] Vision : une image entrante lue par l'agent + transmise sur le bus.

## Durabilite / relance (modele app-lifecycle foreground - REVISE 30/08)
- [ ] Fermer l'app -> le moteur foreground MEURT : `pgrep supervisor` cote WSL
      VIDE. C'est le temoin NO-ORPHELIN (prouve live 3x le 30/08). Remplace
      l'ancien item "le moteur detache survit hors session" (faux : reape WSL2).
- [ ] Rouvrir l'app -> elle REVEILLE le moteur (wake wsl.exe) et se reconnecte ->
      les agents reviennent. "Rouvrir relance" EST la relance prod durable
      (subsume le pendant moteur-mort-au-crash ; plus de daemon).
- [ ] Apres un crash/reboot WSL : lancer Roster.exe reveille le moteur -> agents
      de retour (meme geste).
- [ ] Edge crash-webview (self-heal) : si la webview crashe, le moteur foreground
      survit et la reouverture s'y reconnecte (try-connect-first + verrou noyau
      empechent le double). Etat honnete, pas un bug.

## Bascule effective (irreversible cote habitude)
- [ ] Raccourci Windows (menu/bureau) vers `target\release\Roster.exe` (build
      `--no-bundle`, PAS de .msi : C: ~96% plein, install 0-disque). Matteo lance
      l'app par ce raccourci.
- [ ] WSLg (`pnpm tauri dev`) reste DISPONIBLE en repli tant que Matteo n'a pas
      valide que TOUS les items ci-dessus passent. On ne retire le chemin A
      qu'apres validation explicite (non-destructif).

## Housekeeping post-cutover
- [ ] Nettoyage spike : branche `spike/berlioz-windows-webview2-b` +
      `/tmp/berlioz-spike` + `C:\berlioz-spike` (le C: cote Matteo).
- [ ] Re-sourcer `verify/fenetre-deploiement` sans la sentinelle (surete d'arbre
      prod, mise DORMANTE au Lot 0) - ou trancher son sort.

## Plan de merge des branches HOLD au cutover (mesure 30/08)

Ordre + methode. **Regle dure** : les branches doc lot-3 les plus anciennes
portent du CODE pre-#114 (stale) - un merge WHOLESALE regresserait la prod SANS
erreur (memoire `feedback_verify_prod_state_against_origin`). On extrait alors le
DOC seul.

1. **PR #115** `feat/berlioz-lot3-2-loopback-family` (off ca38388, code+docs
   PROPRES) : MERGE sur main le 30/08 apres re-test live loopback vert +
   merge-approval Matteo. SHA merge 1030aa4. (Automatisations #116 = 4fe71b2.)
2. **`docs/berlioz-lot3-3-stt-live-audit`** (pushe, off ca38388, docs-only :
   BACKLOG.md + docs/RUNBOOK-lot3-3-stt-live.md) : merge via gh apres resolution
   du conflit BACKLOG.md attendu avec l'ajout 3.2 de #115 (memes parages, section
   0-terdecies) - resolution triviale (garder les deux bullets).
3. **`docs/cutover-lot3-4-recette`** (CE doc, off ca38388, docs-only) : base
   propre -> mergeable. (Remplace l'ancienne recette stale.)
4. **`docs/recette-cutover-lot3-4`** (origin, forke a #113, STALE code) : NE PAS
   merger wholesale. Son doc est re-home en (3). A RETIRER apres cutover.
5. **`docs/conception-lot3-launcher-cutover`** (origin, forke a #112, STALE code) :
   NE PAS merger wholesale. Extraire le DOC seul :
   `git checkout origin/docs/conception-lot3-launcher-cutover -- docs/CONCEPTION-lot3-launcher-cutover.md`
   sur une branche off main, commit, merge. Puis retirer la branche stale.

Verification avant chaque merge (regle 13) : le diff doit partir du MERGE-BASE, PAS
de `origin/main..` - une fois que main a avance (ex: #115+#116 mergees), `origin/main..<branche>`
inclut l'AVANCE de main et ressort une fausse liste enorme de code (mesure du 30/08 :
`origin/main..docs/berlioz-lot3-3-stt-live-audit` sortait dev-bridge/supervisor/rituals...
alors que la branche ne contribue que 2 docs). Le bon critere, qui montre ce que la
branche CONTRIBUE :

    git diff --name-only "$(git merge-base origin/main <branche>)".."<branche>"

Il ne doit montrer QUE des fichiers attendus ; tout fichier CODE sur une branche
"doc" = signal stale -> extraire le doc, pas merger.
