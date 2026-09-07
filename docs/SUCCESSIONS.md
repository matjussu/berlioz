# Successions de garanties

Une garantie livree ne disparait pas du registre. Quand elle devient fausse -
parce qu'on a livre ce qu'elle interdisait - elle est REMPLACEE, et la
substitution est ecrite ici : quand, par quoi, pourquoi, **et ce qu'on a
perdu**.

Sans cette trace, un assouplissement se relit six mois plus tard comme une
amelioration. On ne peut pas juger un relachement qu'on ne sait plus avoir
fait.

**Ce fichier n'est pas de la discipline.** `sidecar/test-falsification.mjs`
refuse de tourner si un identifiant de garantie a disparu du registre sans
entree ici. Une regle qui depend de la memoire de celui qui la suit n'est pas
une regle.

---

## MOB-LECTURE -> MOB-CLOTURE

- **Date** : 2026-07-22
- **Remplacee** : `MOB-LECTURE` - "la vue mobile n'a aucune route d'ecriture"
- **Remplacante** : `MOB-CLOTURE` - "tout ce que la vue mobile expose est
  classe LECTURE ou ACTION, et rien d'autre n'est joignable"
- **Test** : `sidecar/test-mobile.mjs` -> `sidecar/test-mobile-cloture.mjs`
- **Sabotages** : `mobile-open-writes` (retire) -> `mobile-verbe-hors-manifeste`,
  `mobile-niveau-absent-ouvre`, `mobile-jeton-lecture-agit`,
  `mobile-champ-inconnu-ignore`, `mobile-appairage-elargi`

### Pourquoi

Matteo a demande quatre gestes a distance : eteindre un agent, le rallumer,
modifier son modele ou son nom, repondre a une approbation. MOB-LECTURE
devient litteralement fausse le jour ou le premier est livre. La garder aurait
produit un vecteur rougissant pour de bonnes raisons, qu'on aurait "repare" en
le vidant - et qui aurait fini par ne plus rien dire tout en ayant l'air de
veiller.

### CE QU'ON PERD

MOB-LECTURE tenait par **NON-EXISTENCE** : la table de routes ne contenait que
des lectures, aucune methode d'ecriture n'etait cablee. On ne peut pas mal
utiliser ce qui n'existe pas. C'est la forme de garantie la plus solide qui
soit, et elle est detruite volontairement.

MOB-CLOTURE tient par **ENUMERATION**, ce qui est structurellement plus
faible : il faut que quelque chose reste exhaustif dans le temps. Une
enumeration verifie la coherence de ce qui est declare ; elle ne juge pas le
contenu de ce qu'on y declare.

Contreparties adoptees pour compenser, aucune ne rendant la force perdue :

- la cloture est verifiee **au demarrage** (le serveur ne se leve pas si un
  handler n'est pas classe, ou l'inverse) - un manque empeche, il ne teinte
  pas ;
- le classement est **deny-by-default** aux deux etages : route sans niveau
  reconnu -> ACTION ; champ d'agent non marque "confort" -> DROITS ;
- la classe la plus permissive (joignable **sans jeton**) est de **cardinalite
  figee**, confrontee a une liste litterale ecrite dans le test - et chacun de
  ses membres porte une **justification ecrite**, exigee mecaniquement ;
- **cinq** sabotages la ou il y en avait un.

### Ce que la succession NE couvre pas

`acces-sans-jeton-distant` en contexte reellement distant reste ouvert dans
`NON-VERIFIE.md`. MOB-CLOTURE porte sur ce qui est joignable, pas sur d'ou.

### Note sur le sabotage retire

`mobile-open-writes` est **retire**, pas orphelin : il cassait une propriete
qui n'existe plus. C'est la seule des trois issues acceptables pour un
sabotage sans garantie (ecrire le cas / retirer le levier / le supprimer pour
faire taire l'avertissement). La troisieme reste le pire choix, et ce n'est pas
celle-ci : la garantie a ete remplacee, pas l'avertissement fait taire.

---

## LIVREE-RESET-QUOTIDIEN -> LIVREE-SUR-MAIN-BADGE

- **Date** : pivot Matteo 2026-09-04 ; CASE retire du harnais le 2026-09-07
- **Remplacee** : `LIVREE-RESET-QUOTIDIEN` - "le reset quotidien n'archive JAMAIS
  une carte fini-mais-pas-encore-sur-main : elle persiste jusqu'a son merge"
- **Remplacante** : `LIVREE-SUR-MAIN-BADGE` - "le badge 'sur main' ne s'allume que
  si le livrable est REELLEMENT ancestre d'origin/main (temoin git dur)"
- **Test** : `sidecar/test-livree-sur-main.mjs` (les deux garanties vivaient dans
  le MEME fichier)
- **Sabotages** : `reset-vanish-non-sur-main` (retire) -> `sur-main-toujours-vrai`
- **Commit** : `6256372` refactor(planning): archivage Livree MANUEL (clore/rouvrir)
  + badge sur-main dev-only - lot 1/2

### Pourquoi

Decision Matteo du 04/09 : la colonne Livree passe de l'archivage AUTOMATIQUE
(Form 2 git+cutoff quotidien, merge PR #127 mais jamais deploye) a un archivage
MANUEL qui reutilise clore/rouvrir. Il n'y a plus de "reset quotidien" auto a
falsifier : le levier `reset-vanish-non-sur-main` a ete retire AVEC le mecanisme,
par 6256372. Le CASE, lui, a ete oublie dans `test-falsification.mjs` - d'ou
l'abort preflight du 07/09, corrige par ce lot.

### CE QU'ON PERD

La garantie retiree protegeait contre une VANISH AUTOMATIQUE (un fini-pas-merge du
jour precedent efface par le reset quotidien). L'archivage manuel ne peut plus faire
disparaitre une carte tout seul : c'est un geste humain REVERSIBLE (rouvrir). Ce qui
subsiste du besoin d'origine - "ne pas compter comme acquis un livrable qui n'est pas
reellement sur main" - est porte par le badge sur-main (`LIVREE-SUR-MAIN-BADGE`,
temoin git dur : `estSurMain`, ancestralite reelle dans origin/main) et par la garde
clos (Livree = done && !clos). On perd la falsification d'un reset qui n'existe plus,
pas la protection du fini-pas-merge.

---

## DC-ROUTE (retiree sans successeur)

- **Date** : retiree du harnais le 2026-09-07
- **Retiree** : `DC-ROUTE` - "un salon sans regle ni defaut declare n'atteint aucun agent"
- **Successeur** : AUCUN (voir Pourquoi)
- **Sabotage** : `discord-route-guess` (retire) ; script `test-discord.mjs` (supprime)
- **Commit** : `40b2097` refactor(discord): retire le connecteur Discord mort - lot 1/3

### Pourquoi

Le connecteur Discord n'a JAMAIS ete instancie (createConnector ne construit que
`tg:` ; `DiscordConnector` jamais construit - code mort). 40b2097 a supprime
`discord/connector.mjs`, `discord/api.mjs`, `channels/core.mjs`, le levier
`discord-route-guess`, le script `test-discord.mjs` et le maillon `test:sec` - mais a
OUBLIE le CASE DC-ROUTE dans `test-falsification.mjs`, d'ou l'abort preflight du 07/09.

### CE QU'ON PERD (rien de vif)

La garantie portait sur le routage salon->agent du connecteur Discord. Ce connecteur
n'a jamais tourne en production : la garantie ne protegeait aucun comportement vivant.
Telegram, le seul canal reel, a sa PROPRE couche (allowlist / isPaired / isApprover
internes, cf `COMMANDE-TELEGRAM-ALLOWLIST`). Il n'y a donc pas de successeur : rien a
reporter sur un autre CASE. Si Discord est un jour rebranche, la garantie sera
re-ecrite a neuf.

### Note format

Cet en-tete n'utilise PAS `## X -> Y` a dessein : le garde-fou de succession
(`test-falsification.mjs`) exige que les DEUX membres d'un `## ancienne -> nouvelle`
restent des CASES declares. DC-ROUTE etant retire SANS successeur, un tel en-tete
demanderait un successeur inexistant. L'entree reste documentee ici, hors du parseur.

---

## GATE -> POSTE-SHELL-GARDE

- **Date** : decision Matteo 2026-08-19 (Y2-REEL) ; CASE retire du harnais le 2026-09-07
- **Remplacee** : `GATE` - "les actions gatees sont reellement bloquees"
- **Remplacante** : `POSTE-SHELL-GARDE` - "poste_shell refuse une commande clairement
  catastrophique (garde plancher, meme sans garde-fou d'approbation)"
- **Test** : `sidecar/test-approval.mjs` (GATE) -> `sidecar/test-geste.mjs` (garde catastrophe)
- **Sabotages** : `gate-always-allow` (garde DETTE, plus de garantie) -> `garde-catastrophe-off`
- **Commit** : `97dbc53` feat(2.4): auto-mode Y2-reel (permissionMode auto + garde catastrophe falsifiable)

### Pourquoi

Y2-REEL (97dbc53, decision Matteo du 19/08) a fait passer les agents en
`permissionMode: auto` : "plus aucune permission d'outil ne remonte a une decision
humaine". Le gate PreToolUse (`agent-child.mjs`, `preToolUseGate`) rend desormais
`allow` / `deny` (garde catastrophe SEULE) / `DEFER` au classifieur auto -
`test-approval.mjs` L146 l'affirme : "Y2: AUCUNE approbation humaine demandee (le gate
defere)". La garantie GATE "les actions gatees sont reellement bloquees" est donc
retiree DELIBEREMENT ce jour-la : sous `gate-always-allow`, on remplace un `defer` par
un `allow`, ce que le classifieur auto aurait rendu de toute facon. L'assertion ne peut
plus rougir parce qu'il n'y a plus rien a bloquer PAR LE GATE. Le CASE avait ete oublie
dans `test-falsification.mjs` ; le NON FALSIFIABLE n'a fait surface qu'une fois le
preflight repare (07/09) - la suite ne s'executait plus avant.

### CE QU'ON PERD

On perd un **gate humain sur les outils** : avant Y2-reel, une commande hors-liste
pouvait remonter a une approbation de Matteo avant de s'executer. Decision Matteo (19/08) :
plus d'approbation humaine par outil, l'agent est autonome dans son mode auto. Ce qui
subsiste de "une action dangereuse est bloquee" : (1) la **garde catastrophe** en CODE,
un `deny` dur sur les commandes clairement destructrices machine (rm -rf /, mkfs, dd vers
un disque), falsifiable et vue rouge aujourd'hui via `POSTE-SHELL-GARDE` / `garde-catastrophe-off` ;
(2) le **classifieur auto** (PreToolUse defer) ; (3) l'**alignement du modele**. On perd la
falsification d'un blocage humain qui n'existe plus, pas la protection contre le catastrophique.

### Note sur le levier

`gate-always-allow` reste declare dans `SABOTAGES` (il decrit un chemin de code reel : le
gate rend allow au lieu de defer). Il n'a plus de garantie exposee -> il apparait dans la
DETTE des "sabotages sans CASE" du preflight, comme une cinquantaine d'autres. Pas
"supprime pour faire taire l'avertissement" (le pire des trois choix, cf MOB-LECTURE) :
la garantie est remplacee, le levier reste visible comme dette.
