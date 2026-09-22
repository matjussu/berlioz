# Berlioz - backlog unique

> Établi le 2026-07-31 sur demande de Matteo : « je voudrais tout regrouper dans un même
> backlog pour mieux diriger le projet ». Il remplace la tenue éclatée sur des notes datées,
> qui est exactement ce qui fait qu'on perd des chantiers - le motif était déjà documenté le
> 24/07, où une liste annoncée comme complète ne l'était pas parce que le backlog vivait à
> deux endroits.

**Ce document est la source. Les notes datées restent en place comme archives et ne bougent
plus.** Elles sont citées ligne par ligne pour qu'on puisse remonter au raisonnement d'origine.

État du produit au moment de l'établissement : `main` à `e35d2df`, 25 surfaces atteignables,
mode clair par défaut, 68 méthodes moteur dont 14 sans appel dans l'interface.

---

## Comment lire ce document

Chaque ligne porte trois choses : ce que c'est, d'où ça vient, et son statut.

Les statuts employés, et ils veulent dire ce qu'ils disent :

- **OUVERT** - jamais commencé.
- **EN COURS** - une branche existe.
- **FAIT** - livré et mergé, vérifié à cette date.
- **ÉCARTÉ** - décision explicite de ne pas le faire, avec sa date.
- **NON REVÉRIFIÉ** - c'était le statut à sa date d'origine, et je ne l'ai pas remesuré le
  31/07. À traiter comme une hypothèse, pas comme un état. Il y en a, ils sont marqués, et
  c'est délibéré : une liste qui affirme des statuts qu'elle n'a pas mesurés vaut moins
  qu'une liste qui dit lesquels elle ignore.

---

## Point de repère : le déploiement du 2026-09-09

Le déploiement du 09/09 a mis en vigueur `main` HEAD **1a96d41**. Tout ce qui était mergé
avant lui EST donc en production - ce qui n'allait pas de soi : plusieurs chantiers de ce
document étaient restés marqués « mergé mais non déployé » ou « en attente du go Matteo »
alors que le deploy les avait embarqués depuis.

**Mesure du 09/09** (Jarvis pour le mapping, Claudette pour la vérification PR par PR via
`gh pr view`) : les PRs #83-85, #102-105, #130-138, #158-162 sont toutes MERGED. La **seule
PR ouverte** du dépôt est **#51** (optim t_init, 20/08).

Conséquence de lecture : dans les sections ci-dessous, « mergé » sans mention de déploiement
contraire veut dire « en vigueur ». Un chantier mergé APRÈS le 09/09 ne l'est pas, et le dit.

---

## 0-quinquagies. PORTAGE macOS v1 (2026-09-22) - FAIT (recette Matteo 22/09 17h17)

> Chantier decide par Matteo le 22/09/2026 (spec Jarvis, portage Mac v1). Objectif : une
> instance Berlioz qui demarre sur macOS. v1 volontairement SIMPLE : instance vierge, sans
> poste, sans STT, zero agent au depart. Un ordre par lot, dispatches par Jarvis. Inventaire
> du code (HEAD `c880cf6`) : le seul point dur mesure du portage est le verrou single-instance
> du superviseur (lot 2). Les temoins de chaque lot tournent sous Linux/WSL et prouvent la
> SEMANTIQUE ; ils ne prouvent pas macOS (assume par la spec, recette a faire sur le Mac).

- **FAIT (merge) - Lot 2 : verrou single-instance PORTABLE.** Ordre
  `2026-09-22-1428-claudette-berlioz-mac-lot2-verrou-portable`. Le verrou etait un socket de
  domaine Unix dans l'espace ABSTRAIT (`\0roster-workspace-<sha>`), Linux-only : `listen` sur un
  nom a NUL de tete echoue sur macOS. Remplace par un socket de FICHIER portable,
  `<workspace>/supervisor.sock` (chemin calcule par `sidecar/src/verrou-chemin.mjs`, avec repli
  `os.tmpdir()/roster-<sha16>.sock` si le chemin depasse `sun_path` = 104 octets, borne macOS).
  Reprise de l'orphelin (socket present sans detenteur apres crash) par interrogation + `unlink`,
  retrait du socket a la sortie ordonnee. Aucun changement de comportement sur Linux/WSL (chemin
  de prod `~/AgentDesk/supervisor.sock` = 44 octets, bien sous la borne). Temoins : `test:verrou`
  (orphelin/interface), `test:verrou:noyau` (double lancement + reprise orphelin + retrait a la
  sortie, chacun avec temoin positif), `test:verrou:chemin` (unit du calcul de chemin + repli),
  `test:verrou:noyau:falsify` (2 leviers regle 9). PR #237 MERGEE (SHA 4a51020).
- **FAIT (merge) - Lot 1 : lanceur moteur multi-plateforme.** Ordre
  `2026-09-22-1457-claudette-berlioz-mac-lot1-lanceur-multiplateforme`. `src/lib/wsl-wake.mjs`
  renomme en `src/lib/lanceur-moteur.mjs` (+ `.d.mts` + test) : le contrat de lancement
  (`ENGINE_SCRIPT`/`REF`/`CMD`/`ARGS`/`VALIDATOR`) est selectionne au build par `VITE_BERLIOZ_HOTE`
  (`windows-wsl` defaut = valeurs OCTET POUR OCTET identiques a aujourd'hui ; `macos` = `/bin/zsh -lc`,
  ref `macos-engine` ; valeur inconnue = erreur au chargement, pas de repli). `VITE_BERLIOZ_REPO`
  (defaut `~/projets/berlioz`) remplace le chemin en dur. `default.json` porte une entree
  `macos-engine` a cote de `wsl-engine` (validator = match litteral exact, pas de `.*`), inertes hors
  de leur OS. `agentHost.ts` : `#lancerMoteurWSL()` -> `#lancerMoteur()`, journaux neutralises. Aucun
  changement du build Windows (temoin (a) fige). Temoins : `test:wake` (renomme ; cas a windows-wsl
  fige / b macos / c validator=default.json aux 2 hotes / d hote inconnu + injections prefixe-valides
  + repo cable). Doc : section "Hote macOS" dans `docs/CONCEPTION-lot3-launcher-cutover.md`. PR #238 (`feat/mac-lot1-lanceur-multiplateforme`).
- **FAIT (merge) - Lots 3 et 4 : moteur macOS (open + node + prompt poste).** Ordre
  `2026-09-22-1523-claudette-berlioz-mac-lot3-open-et-node-macos` (lots 3 et 4 groupes). Quatre
  points, tous disjoints des lots 1/2 :
  (3a) `projects/apercu.mjs` : ouverture non-Windows = `process.platform === "darwin" ? "open" : "xdg-open"`
  (premiere utilisation de `process.platform` dans le moteur), chemin toujours en ARGUMENT ;
  `plateforme` injectable pour le temoin.
  (3b) `node-moteur.mjs` : etape "emplacements fixes" APRES nvm, AVANT le repli PATH -
  `/opt/homebrew/bin/node` (homebrew), `/usr/local/bin/node` (fixe), `~/.volta/bin/node` (volta),
  puis fnm (`~/.local/share/fnm/node-versions/*/installation/bin/node`, tri version) ; meme filtre
  MAJEURE_MIN, memes messages, meme forme de retour, origine nommee. nvm reste prioritaire.
  (4) `agent-child.mjs` surface `poste` : liste des paliers calculee depuis `capacitesPoste(...)`
  (plus de "bureau Windows" en dur) ; 0 palier dispo -> "poste present, aucun palier actif" ; levier
  `poste-non-surface` conserve.
  (+) `identites/agents-externes.mjs` : commentaire sur `fs.statfsSync` (dispo Node 18.15/19.6,
  mesure present sur 22.22.1, aucun garde). Aucun changement observable Linux/WSL. Temoins :
  `test:apercu` (O1b darwin / O1c linux), `sidecar/node-moteur.test.mjs` (a/b/c/d + volta/fnm/ordre),
  `test-poste-wiring` (0 palier sans "Windows" / navigateur nomme / web nomme). PR #239 MERGEE (SHA 2b7c634).
- **FAIT (en PR) - Lot 6 : installeur Mac + skill.** Ordre
  `2026-09-22-1547-claudette-berlioz-mac-lot6-installeur-skill`. `src-tauri/tauri.macos.conf.json`
  (surcharge `--config` : `bundle.resources: []`, `bundle.targets: ["app","dmg"]`, `productName: "Berlioz"`,
  titre fenetre "Berlioz" ; Windows strictement inchange). `scripts/mac/installer.sh` (bash
  `set -euo pipefail`, idempotent : prerequis avec arret clair -> outils de build brew -> clone/pull ->
  `pnpm install` + `sidecar` `--ignore-workspace` -> build aarch64 hote=macos transport=ws -> copie
  `/Applications` + de-quarantaine -> temoin de fin ; journal tee). `scripts/mac/verifier.sh` (temoin
  rejouable : port 8790 + `supervisor.ready` dans `~/AgentDesk/logs/`). Skill
  `.claude/skills/installer-berlioz-mac/` (procedure + recette + captures + rapport pour la session Mac).
  `docs/INSTALL-MACOS.md`. Auth = `claude auth status` (loggedIn + authMethod claude.ai, mesure WSL 22/09).
  Lint `bash -n` + `shellcheck` 0.10.0 VERTS. PR #240 (`feat/mac-lot6-installeur`).
- **FAIT - Recette Mac (v1).** Validee par Matteo le 22/09 a 17h17 (verdict PROPRIETAIRE "tout est
  bon" sur Telegram, meme forme que la recette Reglages de la veille), sur son Mac, via le skill
  `installer-berlioz-mac`. CE QUE MATTEO A EXPLICITEMENT DECRIT (donc tenu) : premier build macOS du
  projet reussi DU PREMIER COUP, app installee, moteur demarre, creation d'un agent par l'intendance.
  CE QUI N'A PAS ETE TRANSMIS (regle 13, ne pas affirmer plus precis) : la sortie de `verifier.sh`
  (port 8790 + `supervisor.ready`) et les captures. Consequence : les points auparavant "non mesures
  depuis WSL" (build tauri aarch64, `open`/`xattr`/quarantaine, `claude auth status` macOS, temoin de
  demarrage) sont VALIDES PAR LA RECETTE PROPRIETAIRE de Matteo, et non "mesures" par un instrument
  transmis. Chantier portage macOS v1 : CLOS.
- **FAIT - Passe complete post-portage (2026-09-22).** Ordre
  `2026-09-22-1612-claudette-berlioz-mac-passe-complete-main`. Sur main merge `542ec77` (les 5 lots),
  test:unit + test:sec + test:full executes PAR COMPOSANT (les chaines `&&` s'arretent au 1er echec ;
  liste extraite de package.json), env prod OFF + `ROSTER_WORKSPACE` temporaire (moteur prod absent et
  port 8790 libre, mesures). Chiffre : **91 executions, test:unit 458/458, 8 non-PASS, 0 regression.**
  Les 8 non-PASS classes (a) pre-existant / env / flaky par MESURE sur `c880cf6` (main AVANT portage),
  pas au juge :
  - `test-routage-reponse` (7 echecs) : identique c880cf6 = pre-existant connu (journal 22/09).
  - `test-channel-list` ("pont injoignable") : identique c880cf6 = env (pont live 8790 requis, prod off).
  - `test:pont:e2e` / `test:iso:e2e` ("obtenu 2 connecteurs ambiants") / `test:mcp:e2e` (poste+arbitrage
    montes) / `test:instrument:e2e` : identiques c880cf6 = env (sessions reelles heritant des connecteurs
    ambiants de la session claude ; montages pre-existants, PAS la modif surface poste du lot 4).
  - `test:falsify` : TIMEOUT 240s des DEUX cotes = lent / non concluant (meme timeout).
  - `test:rappel:e2e` : 1 FAIL en passe, mais **3/3 PASS sur 542ec77 ET c880cf6** au rejeu = bruit LLM
    (flaky). Temoin deterministe : le diff du prompt rendu (buildSessionOptions) entre c880cf6 et 542ec77
    ne montre QUE la ligne poste ; le hook d'injection du rappel est intact.
  Dettes (a) a garder : `test-channel-list` + les 4 e2e exigent un environnement LIVE (pont 8790 /
  sessions sans connecteurs ambiants) ; `test-falsify` est lent (>240s). Hors perimetre de cette passe :
  les `verify:*` (dont `berlioz-surfaces`, 4 echecs planning/backlog connus) ne sont pas dans test:sec/full.

---

## 0-quadragies. NOUVEL AGENT : refonte de la presentation (Decrire 2 colonnes + contexte demote, Epreuve 2 colonnes editeur/rail), maquette V7 (2026-09-22) - EN PR

> Ordre `2026-09-22-0957-claudette-nouvel-agent-redesign` (Jarvis, paquet 3 du chantier Reglages).
> FRONT-ONLY (deploy = rebuild .exe + swap, groupe a la fin du chantier avec p1/p2). Base `main`
> `6e3ac3f` (apres merge du paquet 2). Presentation SEULE : aucun champ ni verbe retire. Reference :
> maquette validee Matteo, commitee dans `docs/conception/maquette-v7/berlioz-nouvel-agent.html`.

- **FAIT (en PR) - Decrire (phase saisie) refondue.** `src/components/roster/AgentSetup.tsx` : selecteur
  segmente Creer/Importer en tete (reutilise `.rk-segments`/`.rk-segment`, deja la charte), Nom + Role
  sur une ligne (2 colonnes, meme rangee mesuree dy=0), puce slug `agents/<slug>` derivee citee dessous,
  description libre aeree, et les deux pieces jointes (lien + image) DEMOTEES dans un bloc "Contexte
  facultatif" sous filet pointille, cote a cote, en registre secondaire. Panneau elargi 480 -> 560 px.
  Le lien "importer un dossier existant" de juillet est remplace par le segment. L'encart "Signe de
  l'agent" est retire (hors maquette et hors spec ; l'avatar reste derive et affiche a l'Epreuve, la
  puce slug porte l'info dossier).
- **FAIT (en PR) - Epreuve (relecture) : du mur empile a DEUX colonnes.** Manuscrit CLAUDE.md a gauche,
  pleine hauteur (le heros, mesure 452 px de large) ; rail a droite (mesure ~140 px, x=728 > bord droit
  de l'editeur 712) portant Reglages (Modele/Effort), Recommandations outils (cases, decochees par
  defaut), Conseils. Panneau elargi 580 -> 760 px. Actions : Valider et creer l'agent (primaire) +
  recommencer la description + Annuler.
- **FAIT (en PR) - Import : meme langage, presentation nettoyee.** Titre en libelle fort, largeur
  520 -> 560, inventaire deux listes (repris / pas repris) inchange. Le selecteur segmente n'y figure
  PAS a dessein : le vecteur `import-copie-ui` interroge `button:has-text('Importer')` sans `.last()`
  -> un segment "Importer un dossier" y ferait une collision (deux boutons matcheraient). L'ordre scope
  d'ailleurs le segment a l'ecran Decrire.
- **FAIT (en PR) - logique 100 % preservee.** agent.brouiller, agent.create (CLAUDE.md relu + outils
  coches), models.list (mesure), recommandations/conseils lecture seule, import.scan/import.setup,
  FilCreation, derivation du slug, garde G1 ("rien n'est ecrit tant que non valide"), G3 (rien branche
  sans case cochee). Aucun champ retire.
- **Verification (verify-kit v2).** Gate statique VERT (tsc + build ; lint/test hors scope, depot en
  `node --test`). Harness : `verify/nouvel-agent-redesign.verif.mjs` (NOUVEAU) monte la vraie AgentSetup
  dans le harness de rendu (`verify/doc-render`, agentHost stubbe, zero moteur, zero 8790, zero quota) et
  prouve le parcours bout-en-bout Decrire -> Rediger (agent.brouiller) -> Relire (injection du brouillon
  transient `window.__emitBrouillon`) -> Valider (agent.create recoit le CLAUDE.md relu + le SEUL outil
  coche) + le mode Importer, avec captures des trois ecrans ; VERT, 0 erreur console. Non-regression :
  `import-copie-ui` VERT (import bout-en-bout vs vrai moteur), `reglages-hub` VERT (creation-agent
  ouvre/ferme + hub), `berlioz-surfaces` 0 erreur console phase B, surfaces 03-creation-agent et
  12-import atteintes et capturees.
- **Oracle vision.** Trois captures (`verify/captures/nouvel-agent-{decrire,epreuve,import}.png`) vs
  maquette : verdict PASS (score 0.97). Deux ecarts mineurs et DELIBERES : pas de barre de titre avec
  x (le cadre du panneau vient du wrapper RosterWindow, ordre scope a AgentSetup.tsx) ; encart "Signe de
  l'agent" retire (conforme maquette + spec).
- **Regression visuelle : baselines NON regenerees sur ce poste (derive de polices mesuree).** Le tour
  `berlioz-surfaces` repeint les 44 captures, ecrans non touches compris -> derive d'environnement, pas
  ce lot. A regenerer sur la machine de reference, couvert par l'oracle (meme pratique que la baseline
  canaux notee par Jarvis au paquet 2).
- **Dette pre-existante MESUREE (non introduite par ce lot).** `berlioz-surfaces` : 4 echecs en phase
  planning/backlog (`DEFAUT-1 non rattache` planning + fiche, `24-ordre-clos` timeout, `25-backlog-chantier`
  timeout sur `input[aria-label='Titre du chantier']`). Attribution : re-run avec `AgentSetup.tsx` ramene
  a `origin/main` -> LES MEMES 4 echecs (pre-existants, aucun fichier planning touche par ce lot).

## 0-nonatrigies. CANAUX : appairage simplifie - auto-approbation du proprietaire (lot 2A, paquet 2) - MOTEUR + FRONT (2026-09-22) - EN PR

> Ordre `2026-09-22-0955-claudette-canaux-appairage-poste-moteur` (lot 2A). MOTEUR + FRONT (deploy =
> rebuild .exe + REDEMARRAGE moteur, pilote par Jarvis). Base `main` `45aaf50`. PR SEPAREE de 2B
> (#234), batch-merge du paquet 2 par Jarvis. NB : 2A et 2B touchent tous deux BACKLOG.md au sommet ->
> conflit trivial d'insertion au batch-merge (garder les deux entrees).

- **FAIT (en PR) - auto-approbation du proprietaire a la creation par tap.** Hook `handleManagedBot`
  (supervisor.mjs) : l'update `managed_bot` porte `user` = le compte humain AUTHENTIFIE qui a confirme
  le deep link sur le bot manager (Telegram le garantit). Nouvelle methode connecteur
  `autoApprouverProprietaire(user)` : appaire ce compte d'office (chat prive : chat_id == user_id ->
  allowlist.chats) et en fait l'approbateur (allowlist.approvers). Instance-agnostique (le compte qui
  confirme, jamais un id code en dur). Les inconnus restent en default-deny (isPaired -> pending, non
  servis).
- **DECISION MATTEO (a) + TRACE approvers/isApprover (demande Jarvis).** Deux approbations DISTINCTES :
  (1) approbation de PAIRING d'une conversation (simplifiee : auto pour le proprietaire) ; (2)
  `isApprover`/`approvers` qui gate l'approbation des ACTIONS d'agent depuis Telegram (connector.mjs:932
  tap sur un arbitrage, :1532 mot-cle « oui/non ») - feature de securite VIVANTE (approval-relay).
  Matteo tranche (a) : on GARDE le gate isApprover ; le proprietaire auto-approuve devient approbateur
  d'office ; on retire SEULEMENT la gestion MANUELLE. Ajouter le proprietaire a approvers n'est donc
  PAS une resurrection : c'est l'autorisation naturelle d'une feature gardee.
- **FAIT (en PR) - retraits.** Moteur : RPC `channel.approver.add` + `channel.approver.list`, methode
  connecteur `addApprover`. Front (ChannelsPanel.tsx) : section Approbateurs (gestion manuelle) + UI
  pairing « Conversations en attente / Approuver » (reco RETRAIT : inconnus hors circuit = liste non
  actionnable) + etat/fonctions/interface associes (allow, approbateurs, nouvelApprobateur, approuver,
  ajouterApprobateur, enAttente, nbApprouves, interface Allowlist). `relireDetail` ne lit plus que
  l'identite du bot (channel.info). `channel.pairing.list`/`approve` gardes (dormants, non nommes au
  retrait par l'ordre).
- **FALSIFICATION (regle 9).** Levier `canal-sert-inconnu` : le default-deny du pairing (isPaired)
  tombe, un chat non appaire est servi -> `test-canal-auto-approbation.mjs` T2 « un inconnu n'est pas
  servi » ROUGIT, et elle seule (les assertions DATA de scope + isApprover restent vertes). Entree
  `CANAL-AUTO-APPROBATION` ajoutee a test-falsification.mjs.
- **Mesure** : `node --check` OK ; `test-canal-auto-approbation.mjs` TOUT VERT + falsify (1 rouge, le
  bon) ; `test-relay.mjs` (isApprover / approbation d'actions GARDEE : P1-P7 + membre non approbateur
  refuse, proprietaire OK) PASS ; `tsc` 0 erreur ; `vite build` OK ; verify-kit v2
  `canaux-ui.verif.mjs` TOUT VERT - et le C4 « aucune liste vide rassurante » (rouge pre-existant
  reproduit sur main en p1/2B) est desormais VERT : 2A retire la surface pairing qui le declenchait.

---

## 0-octotrigies. CANAUX : appairage simplifie (2A) + nettoyage ecran poste orphelin (2B) - paquet 2, MOTEUR (2026-09-22) - 2B EN PR, 2A A VENIR

> Ordre `2026-09-22-0955-claudette-canaux-appairage-poste-moteur` (Jarvis, paquet 2 du chantier
> Reglages). MOTEUR (deploy = rebuild .exe + REDEMARRAGE moteur, pas un swap ; pilote par Jarvis via
> /deploy-berlioz apres recette). Deux lots INDEPENDANTS, PR separees, meme fenetre de deploy. Base
> `main` `45aaf50` (apres merge du paquet 1).

### Lot 2B - nettoyage de l'ecran poste orphelin (MOTEUR)

- **FAIT (en PR) - retrait de la chaine de projection ecran, orpheline depuis le retrait de la
  surface desktop « Actions machine » (paquet 1).** Le telephone ne consomme pas `poste.journal`
  (verifie par Jarvis) : la tuyauterie qui n'alimentait que le viewer desktop est morte. Retire :
  l'emission `poste.journal` (supervisor.mjs, fonction `emettreJournalPoste` + ses 6 appels) ; la
  projection ecran `lireJournalPourEcran` + ses helpers `fusionnerLignesEcran` / `projeterLigneEcran`
  (poste/journal.mjs) ; la retention dev-bridge lot 3bis (`dernierPoste`, dev-bridge.mjs + l'entree
  poste.journal de dev-bridge-retention.mjs) ; les TROIS leviers d'ecran (`poste-journal-ecran-vide`,
  `poste-journal-connexion-coupee`, `poste-fusion-perd-en-cours`) ; les 2 tests dedies
  (test-poste-surface.mjs, test-poste-connexion.mjs) + leurs 3 entrees dans test-falsification.mjs +
  le script package.json `test:connexion:falsify`.
- **GARDE (garde-fou, NON touche)** : `journaliserPoste`, `journalAvantGeste` (G2, « journal avant le
  geste »), le levier `poste-journal-coupe`, `lireJournalPoste` (recettes + tests), le service poste
  (poste/geste.mjs, poste/serveur.mjs, POSTE_SLUG, bus.register), le disque poste-journal.ndjson.
- **PERIMETRE precise et confirme par Jarvis** : la chaine de projection tirait `fusionnerLignesEcran`
  / `projeterLigneEcran` + le levier `poste-fusion-perd-en-cours`, non listes nommement dans l'ordre
  mais screen-only (seul consommateur hors journal.mjs = test-poste-surface.mjs, retire). Retire aussi
  ce levier : un levier de falsification orphelin sans son code est pire (regle 13). Confirme par
  Jarvis (consequence directe du perimetre acte, pas une decision nouvelle).
- **Mesure (2B)** : `node --check` OK sur les 6 fichiers moteur touches ; `test-geste.mjs` (G2) TOUT
  VERT + falsification `ROSTER_SABOTAGE=poste-journal-coupe` ROUGIT (G2 intacte) ; `test-poste.mjs`
  (journalisation disque + service) TOUT VERT ; `test-poste-wiring.mjs` TOUT VERT ; 0 reference
  residuelle aux noms retires. Le full `test:falsify` (lance detache, ~50 scripts) : **152 garanties
  FALSIFIABLE, 0 sabotage non detecte**. Seul echec : `test-routage-reponse` (7 rouges) qui echoue
  DEJA SANS sabotage - dette pre-existante documentee (0-quinquiesvicies, « CASSE sur main »), sans
  rapport avec 2B (aucun fichier de routage touche par ce lot).

### Lot 2A - appairage Canaux simplifie (moteur + front) - LIVRE

- Livre le 22/09, PR separee (#235). Detail complet dans l'entree `0-nonatrigies` ci-dessus.

---

## 0-septentrigies. REGLAGES : menage du hub 7 -> 4 tuiles, retrait de la surface Actions machine, retouches Canaux (2026-09-22) - MERGE (#233, `45aaf50`) le 22/09, en prod au prochain deploy

> Ordre `2026-09-22-0945-claudette-reglages-p1-menage` (Jarvis, paquet 1 du chantier Reglages
> simplifie, cadre le 22/09). FRONT-ONLY (moteur/sidecar inchange : deploy = rebuild .exe + swap,
> pas de redemarrage moteur). Base `main` `48b2687`. Les paquets 2 (appairage Canaux + nettoyage
> emission poste, MOTEUR) et 3 (redesign Nouvel agent) suivent en PR separees.

- **FAIT (en PR) - hub 7 -> 4 tuiles (retour a la maquette 2 x 2).** `Reglages.tsx` : retrait des
  tuiles Intendance, Actions machine (`poste`) et Regie. Restent les QUATRE sujets de la maquette v7
  (`docs/conception/maquette-v7/berlioz-reglages.html`) : Nouvel agent, Canaux, Automatisations, Vue
  mobile. La grille repasse de 4 x 2 (agent grande sur deux rangees, forme dictee par les 7 sujets) a
  la **2 x 2 egale** de la maquette (`index.css` : `grid-template-columns` repeat(4)->repeat(2),
  regles `.rk-tuile--grande` retirees). Props/handlers nettoyes (`onIntendance`, `onActionsMachine`)
  + cablage `RosterWindow.tsx`. Le theme reste bascule par la barre haute (Alt+T, `basculerMode`) : la
  tuile Regie n'en etait qu'une seconde porte, un seul mecanisme conserve. **Mesure** :
  `verify/reglages-hub.verif.mjs` reecrit pour 4 tuiles, 30 checks VERTS (damier 2 x 2 clair+sombre,
  teintes alternees, contraste >= 4.63 clair / 5.04 sombre, Tab 4/4, 1024x700 sans debord, 0 erreur
  console). Captures : `verify/captures/reglages/hub-{clair,sombre,1024}.png`.
- **FAIT (en PR) - falsification re-pointee (regle 9).** Le levier `reglages-porte-muette` visait la
  tuile Intendance (2 portes) ; re-pointe sur **Canaux** (2 portes aussi : accueil + hub), nom du
  levier et catalogue `uiSabotage.ts` inchanges. **Mesure** : `ROSTER_SABOTAGE=reglages-porte-muette
  node verify/reglages-hub.verif.mjs` -> SEULE la porte canaux rougit (ouverte=false), les 3 autres
  restent vertes.
- **FAIT (en PR) - surface Actions machine retiree ENTIEREMENT (front).** `PosteJournal.tsx` supprime
  + tout son cablage front : porte `onActionsMachine` + rendu dans `RosterWindow.tsx`, et le pipeline
  `state.posteJournal` (champ + init + `case "poste.journal"`) dans `useRoster.ts`. Le type
  `LignePosteEcran` + le membre d'union `poste.journal` sont GARDES dans `agentHost.ts` (commentes) :
  le moteur emet encore l'evenement jusqu'au paquet 2, le retirer mentirait sur le fil - le reducer
  l'ignore (`default`). Vecteur `poste-journal.verif.mjs` + son preview (`.html`/`.tsx`) supprimes avec
  la surface (le temoin part avec elle). **Signale a Jarvis pour le paquet 2 (MOTEUR, hors mon
  perimetre)** : l'emission `poste.journal` + `lireJournalPourEcran` (supervisor.mjs) + la retention
  dev-bridge (lot 3bis) deviennent orphelines cote bureau (le telephone ne les consomme pas, verifie
  par Jarvis). Le service `poste` (agents qui agissent sur la machine) et le journal DISQUE
  (garde-fou G2) NE SONT PAS touches.
- **FAIT (en PR) - Canaux, 3 retouches front-only (`ChannelsPanel.tsx`).** (1) Retire la clause du
  `<p>` de creation par tap (" : le bot est cree sans que vous ayez a coller de jeton...") ; (2) retire
  le `<p>` "Les canaux ecoutent en permanence... rien a demarrer a la main." ; (3) FILTRE 1 bot/agent :
  les deux `<select>` (tap + manuel) ne proposent que les agents SANS canal. Regle pure dans
  `src/lib/canaux-agents.mjs` (+ `.d.mts` + test), sources `canaux[].agent` (vivant) U
  `duDisque[].agent` (disque, echec/illisible compris), "tous pris" -> menu masque + message clair.
  **Mesure** : `src/lib/canaux-agents.test.mjs` 8/8 VERTS (temoin positif : sans canal tous offerts) ;
  `verify/canaux-ui.verif.mjs` complete d'un 2e agent + check C2b (l'agent pourvu quitte le menu,
  l'agent libre reste) VERT ; oracle sur `canaux-cree.png` (select « Agent Libre », phrase retiree).
- **Gate statique** : `tsc --noEmit` 0 erreur (declaration `.d.mts` ajoutee), `vite build` OK,
  `pnpm test:unit` 445/445.
- **DETTE ENVIRONNEMENT (non bloquante, ANTERIEURE a ce lot)** : (a) `verify/canaux-ui.verif.mjs`
  check C4 (« aucune liste vide rassurante ») rouge - REPRODUIT A L'IDENTIQUE sur `origin/main`
  (controle positif par stash) : le jeton factice devient « vivant » via le transport mock du pont
  sous WSL, le detail d'appairage se charge. Hors perimetre p1 (le paquet 2A reecrit cette surface :
  auto-approbation + retrait Approbateurs). (b) Regression visuelle `canaux.png` : la baseline est
  legitimement perimee (retrait d'une phrase dans l'etat vide), MAIS ce poste est en font-drift - le
  temoin `rituels-vide` (NON touche par ce lot) rougit aussi a 0.54 de ratio. Non regeneree ici
  (bakerait le drift, cf memoire `reference_berlioz_visual_baselines_font_drift` + dette 0-vicies) ; a
  regenerer sur la machine de reference, couverte en attendant par l'oracle vision.

---

## 0-sextrigies. REGLAGES D'UN AGENT : passe UI/UX des 2 onglets (P1 + P2 + carryover centrage) (2026-09-18) - EN PR, revue demandee a Matteo avant merge

> Ordre `2026-09-18-1623-claudette-reglages-agents-uiux-p1p2` (Jarvis, suite du lot 2onglets #229
> merge + deploye, main `245035f`). Objectif : organisation, hierarchie et densite des 2 onglets,
> SANS casser aucune fonctionnalite. Branche `refactor/reglages-agents-uiux-p1p2`, base `main`
> `245035f`, worktree isole `berlioz-wt-reglages-uiux` (le dev-bridge de prod sert le tree principal
> sur :8790 - jamais d'edition dedans). Touche UNIQUEMENT le front : `src/components/roster/
> AgentSettings.tsx` + `src/index.css`. frontend-specialist (stack anti-slop) sur le polish P2.
> Verifie par `verify:reglages` (harnais partage `.claude/verify-kit/`, chromium headless, workspace
> temp - jamais le bureau reel), 3 temoins rouges.

- **FAIT (en PR) - P1 Identite : Signe + Canal sur une ligne compacte.** L'avatar « Signe » occupait
  une demi-cellule avec un grand vide a droite ; fusionne avec « Canal » dans une SEULE cellule pleine
  largeur (signe a gauche, canal en flex-1). Le vide disparait, Role/Pairs remontent. Les deux restent
  en lecture seule. **Mesure** : `verify:reglages` page D VERT (le canal se lit toujours « signe canal
  telegram @cedre » dans sa `.rk-reglages-cellule`).
- **FAIT (en PR) - P1 Moteur : deux zones nommees.** Bandes pleine largeur `.rk-reglages-zone` (fond
  d'en-tete) : « MOTEUR » (Modele, Niveau de reflexion) et « CAPACITES » (MCP, connecteurs, plugins,
  skills). Fin du mur uniforme de six libelles au meme poids. La grille du tabpanel garde ses deux
  tracks (invariant `gridTemplateColumns` du vecteur).
- **FAIT (en PR) - P1 Arret : zone « Cycle de vie » demarquee.** Sorti du flot des capacites (il etait
  enterre apres les skills) dans une zone `.rk-reglages-cycle` (fond d'en-tete, filet epais au-dessus,
  libelle « Cycle de vie / zone sensible »). Bouton conserve UNIQUEMENT dans les reglages. Le mot
  « arreter » porte toujours l'onglet Moteur (garde du vecteur).
- **FAIT (en PR) - P2 hierarchie.** Titres de zone `rk-libelle-fort` (bright, 700) contre libelles de
  bloc `rk-libelle` (dim, 400) : hierarchie par le poids, dans l'esthetique brutaliste.
- **FAIT (en PR) - P2 vide sous « Niveau de reflexion ».** Modele et Reflexion, deux demi-cellules de
  hauteurs tres inegales (liste de 4 modeles contre une ligne d'invite), laissaient ~150 px de vide a
  droite. EMPILES en pleine largeur (`Cellule large`) : le vide disparait, l'ordre vertical dit la
  dependance (on choisit le modele PUIS son niveau). Pas de remplissage invente (une barre placeholder
  serait interdite par la doctrine `supportedModels` du code). Lignes de modeles compactees (`py-2.5`
  -> `py-2`). **Mesure** : hauteur de contenu moteur a 900 px 1488 -> 1562 (+74, cout assume de
  l'empilement, debord 0).
- **FAIT (en PR) - Carryover : centrage des libelles d'onglets rendu VISIBLE.** `.rk-reglages-onglets`
  passe `flex: 1` : les deux onglets se partagent la tete 50/50, libelles centres qui se voient. Avant,
  la barre epousait le texte, les onglets se serraient a gauche, le centrage etait invisible. Croix de
  fermeture calee a droite. Decision remontee et validee par Matteo (via Jarvis).
- **DECISION (P2 fermetures redondantes) : on garde les 3.** REGLAGES (bascule), croix (ferme les
  reglages), FERMER (ferme la fiche) sont fonctionnellement distinctes. La croix
  (`aria-label="Fermer les réglages"`) est REQUISE par `verify:reglages` (clic sections 7 + temoin) ;
  l'oracle du 11/09 les avait deja differenciees (glyphe vs mot). Barre d'onglets pleine largeur -> la
  croix est desormais clairement rattachee a la tete des reglages. Tranche par Matteo (via Jarvis) :
  on garde les 3, ne pas toucher AgentPane ni le vecteur.
- **Mesure globale** : `verify:reglages` VERT (50 checks, 0 echec ; colonnes 2 a 900, 1 a 480/380,
  debord 0 partout - 900/480/380/1024x700, 0 erreur console, 3 temoins rouges). Captures avant/apres :
  `docs/conception/rendus/reglages-uiux-{identite,moteur-zones,moteur-reflexion}-{avant,apres}.png`.
- **HORS PERIMETRE respecte** : libelles/descriptions des modeles (P3 non retenu) intacts ; aucune
  fonctionnalite retiree ; sidecar/, verify/, AgentPane.tsx non touches.
- **Recette bureau restante** : `verify:ui` (roster-ui) tourne contre le workspace REEL `~/AgentDesk`
  de Matteo (mesure du 18/09, memoire `reference_berlioz_verify_agentdesk_vs_temp`) - NON joue headless
  en session (il ecrirait l'etat de son agent reel). Mes changements ne touchent pas les surfaces
  roster-ui ; a passer sur le vrai bureau si Matteo le veut.

---

## 0-quintrigies. REGLAGES D'UN AGENT : de 4 onglets a 2, quatre correctifs (modele a chaud, reflexion, canal, arreter) et une serie de textes retires (2026-09-18) - EN PR, revue demandee a Matteo avant merge

> Ordre `2026-09-18-1429-claudette-reglages-agents-2onglets` (Jarvis, design cadre et valide avec
> Matteo). Branche `refactor/reglages-agent-2onglets`, base `main` `35cf988`. Touche
> `src/components/roster/` et le moteur (`supervisor.mjs`, `agent-child.mjs`, `cycle-agent.mjs`,
> `etat-agent.mjs`) pour le modele a chaud et l'arret d'un endormi. Verifie par les vecteurs du
> projet (harnais partage `.claude/verify-kit/`), chacun falsifie ; chromium headless.

- **FAIT (en PR) - Structure : 2 onglets au lieu de 4.** Identite absorbe le Reseau (role + pairs,
  `RolePairsAgent`) ; Moteur absorbe les Capacites (`McpAgent`, `ConnecteursAgent`,
  `PluginsSkillsAgent`). Le panneau « Sans approbation » (composant `DroitsAgent` + son montage + le
  vecteur mort `droits-agent.verif.mjs`) est SUPPRIME - auto-mode partout (decision Matteo). Points
  orange recables : `claude-md` et `role-pairs` allument Identite, le brouillon `droits` disparait.
  Libelles d'onglets centres (`.rk-reglages-onglet` flex:1 + justify-center). Bloc « Vu en derniere
  session » retire. **Mesure** : `verify:reglages` VERT (2 onglets, sections dans le bon onglet,
  capacites sous Moteur sans droits, layout 900/480/380 a 2 onglets, pied, points pairs+claude-md,
  replie/deplie, bascule/echap ; 3 temoins rouges).
- **FAIT (en PR) - Fix modele A CHAUD, comme /model.** Mesure prealable (rule 13, remontee a Jarvis
  AVANT de construire) : `@anthropic-ai/claude-agent-sdk@0.3.215` expose `Query.setModel(model?)` en
  streaming input mode (sdk.d.ts:2294), et Berlioz monte deja la session ainsi
  (`query({ prompt: messageGenerator() })`, agent-child.mjs). Cablage : `agent.update` route le
  changement de modele vers l'enfant vivant (`set-model` IPC) EN PLUS de l'ecrire au disque ;
  l'enfant appelle `stream.setModel` ; le front retire « prendra effet au prochain demarrage » et
  note « Session en cours sur <modele reel> » (model_usage.primary) tant que la bascule n'a pas
  pris. **Anti-faux-vert (dit tel quel)** : le vrai bout-en-bout - le prochain tour d'un vrai agent
  tourne sur le nouveau modele - EXIGE une session Claude reelle (quota) et n'est PAS verifiable en
  headless. Le cablage est couvert (vecteur `pont-child-modele-croise`/D1), l'affichage sur le
  bureau ; le swap live sur un tour vivant reste a la recette bureau.
- **FAIT (en PR) - Fix reflexion : pseudo-choix « defaut » retire, defaut reel presel.** La barre
  n'a plus que les niveaux MESURES (`cap.niveaux`) ; sans effort enregistre, on coche medium (defaut
  du SDK, decision Matteo ; seulement s'il est dans les niveaux mesures). **Mesure** : `test:effort`
  (unit) VERT (E3/E4/E5) ; le vecteur `verify:effort` est mis a jour (Opus : 5 niveaux sans
  « defaut » + medium presel ; Haiku : aucun curseur) MAIS **non joue en headless ici** : il tourne
  contre `~/AgentDesk` (workspace REEL de Matteo, verrouille par son Berlioz vivant, et cliquer les
  modeles y ecrirait son agent) - a JOUER en recette bureau, quand AgentDesk est libre. Dit tel quel,
  pas de faux vert.
- **FAIT (en PR) - Fix canal : « Aucun canal rattache » corrige.** Cause mesuree : le boot
  dispatchait `channels: []` et ne se remplissait qu'au premier evenement `channel.*` - or
  `channel.status` n'est JAMAIS emis en evenement (seuls heartbeat/down/error le sont), donc un canal
  SAIN n'apparaissait jamais. Le boot lit desormais `channel.list` puis `channel.status` par canal
  demarre (meme forme `ChannelStatus`, reducer existant). Zero changement moteur. **Mesure** :
  `verify:reglages` page D VERT (un canal mock pour Cedre s'affiche « Telegram @cedre »).
- **FAIT (en PR) - Fix Arreter sur un endormi (et en-file), sans reveil prealable.** TDD :
  `cycle-agent.test.mjs` mis a jour (endormi/en-file -> arreter:oui, comptes de couverture ajustes
  honnetement). Le geste effectif vit dans `stopAgent(slug, { purge })` (retire de
  `suspendus`/`startQueue`, efface le sommeil persiste, emet le nouvel event `agent.arrete` qui
  efface les drapeaux d'etat fin cote front) ; `purge` n'est passe QUE par les entrees humaines
  (`agent.stop` RPC, geste « eteindre » du telephone), pas par le stop interne de `suspendAgent`.
  Bouton garde UNIQUEMENT dans les reglages (pas sur la carte flotte). **Mesure** :
  `cycle-agent.test.mjs` + `etat-agent.test.mjs` verts ; `verify:reglages` page D VERT (sur un agent
  endormi le bouton Arreter est ACTIF, le clic l'arrete et le bouton se desactive - falsifie le gate
  ET le purge).
- **FAIT (en PR) - Suppressions de textes (decision Matteo).** Identite : « Enregistre
  automatiquement dans … », « Le rattachement se fait a la creation du canal… », « Derive du nom
  technique… ». Reseau : les deux phrases role/pairs. Moteur : « Capacites mesurees aupres du SDK… »
  + bloc « Vu en derniere session ». Connecteurs : « … ne voit que les connecteurs coches… » +
  « Statut mesure… ». Plugins/Skills : « … ne charge que ses plugins coches… » + « Les skills
  viennent surtout des plugins… ». MCP : empreinte affichee, pave « Valider, c'est dire… », « Vus et
  valides le… ». Cases/controles GARDES. Vecteurs recales : `verify:mcp`, `verify:effort`,
  `plugins-skills-agent-ui` (assertions de textes retirees, avec note ; garanties portees par les
  leviers conservees).

## 0-quattuortrigies. ACCUEIL + ASSETS : reglette a 8 liens avec debordement, re-distinction pause/arrete sur la flotte, ouverture des assets par l'apercu seul (2026-09-17) - MERGE (#227, `ae24e58`) + DEPLOYE le 17/09 (rebuild .exe), VALIDE par Matteo (« tres bien ») ; RETOUCHE RECETTE d'ecart nom/badge EN PR (ordre 1930)

> Ordre `2026-09-17-1700-claudette-accueil-flotte-assets` (Jarvis, recette vocale de Matteo
> du 17/09). Front-only, trois sous-lots. Branche `feature/berlioz-accueil-flotte-assets`,
> base `main` `ba7b7e3`. Retouche l'accueil retenu du 15/09 (ordre `2026-09-15-2106`) et la
> page projet. Verifie par les vecteurs du projet (harnais partage `.claude/verify-kit/`),
> chacun falsifie.

- **FAIT (en PR) - Sous-lot 1 : la reglette porte les 8 liens de Matteo et gere le debordement.**
  `lib/liens-utiles.mjs` passe a 8 liens (GitHub `/matjussu`, Vercel, Claude `/new`, Drive,
  WhatsApp, Telegram, Moodle PSL, Sports PSL) ; Notion et l'ENT Dauphine sortent. Trois glyphes
  ajoutes dans `icones-provider.tsx` : `whatsapp` et `moodle` (simple-icons 16.30.0, traces et
  couleurs #25D366 / #F98012 verifies a la source jsdelivr, regle 13) et `monportail` (haltere,
  glyphe neutre) ; `ent-dauphine` retire (orphelin). `RegletteLiens.tsx` + `index.css` : piste
  defilante `.rk-reglette-piste` (overflow-x auto, barre masquee) et deux chevrons a droite ;
  rien ne se comprime (invariant ordre de sacrifice), un clic a droite revele les liens
  hors-champ. **Mesure** : `verify:reglette` VERT (F1-F6 debordement a 1024, H a 1600 tout tient) ;
  falsifie, `reglette-lien-inerte` -> seul D rougit, les chevrons restent verts.
- **FAIT (en PR) - Sous-lot 2 : pause et arrete re-distingues sur la flotte, sans heure.** Revient
  sur l'unification du 15/09, sur la FLOTTE uniquement (la fiche, `states.tsx`, reste intouchee).
  `Flotte.tsx` : endormi et arrete portent un badge colle au nom (`BadgeVeille`) au lieu du libelle
  « En pause a HH:MM » du milieu - endormi = deux barres orange « en pause », arrete = carre plein
  gris « arrete », plus d'heure. L'erreur reste inchangee (« Erreur a HH:MM », colonne du milieu) :
  seul etat a garder l'heure sur la flotte, donc seul appel restant a `heureEtat` ici (orphelin
  nettoye, regle 10). `index.css` : `rk-flotte-badge`, `rk-flotte-pause-bars`, `rk-flotte-puce--arrete` ;
  `rk-flotte-puce--pause` retiree. **Mapping confirme** : « en pause » de Matteo = `endormi`
  (`agent.suspend`, reveil au message), « arrete » = `stopped`. **Mesure** : `verify:flotte` VERT
  (checks 2 et 4 re-distinguent, controle croise : chaque etat exige son marqueur ET l'absence de
  celui du voisin ; couleur peinte lue par sonde) ; temoin `flotte-arret-muet` etendu a l'endormi ;
  unit `flotte.test.mjs` 7/0, falsify rouge.
- **FAIT (en PR) - Sous-lot 3 : un asset s'ouvre par l'apercu, plus par un bouton de la vignette.**
  `AssetCard.tsx` : le bouton direct `asset-ouvrir-systeme`, `ouvrirDansSysteme`, l'etat
  `echecOuverture` et le bandeau `asset-ouverture-echec` retires (tous morts avec le bouton,
  regle 10). La carte ne porte plus qu'UN geste (clic pleine-carte -> apercu). L'ouverture systeme
  vit uniquement dans `ApercuView` (`apercu-ouvrir-systeme`), deja presente meme pour un fichier
  sans apercu (mode none) : rien ne se perd. `ApercuView` inchange. **Mesure** :
  `verify:apercu` VERT (A1 : 0 bouton sur la carte ; A1b : present dans l'apercu ; O1 : echec dit
  via l'apercu) ; falsifie, `open-echec-silencieux` -> O1 rougit ; `verify:tiroir` VERT (aucune
  regression).
- **RETOUCHE RECETTE (ordre `2026-09-17-1930-claudette-flotte-ecart-nom-etat`) - EN PR.** Unique
  retour de Matteo sur le lot ci-dessus : depuis le badge colle au nom (sous-lot 2), l'etat
  pause/arrete etait trop serre contre le nom. Ecart nom<->badge porte de 8px a **14px**
  (`.rk-flotte-nom-ligne` gap dans `index.css` ; ne joue que quand la ligne du nom porte un badge,
  donc endormi/arrete seulement). Front-only, branche `feature/berlioz-flotte-ecart-nom-etat` off
  `ae24e58`. **Mesure** : `verify:flotte` VERT, nouveau check `4bis` (ecart nom<->badge >= 12px sur
  endormi ET arrete, lu sur les boites : 14px mesures) ; valeur a valider en recette.

## 0-tertrigies. PREUVE ET VERDICT SUR L'ORDRE NATIF (CONTRACT v0.5, 2026-09-16) - EN COURS : donnee de bout en bout LIVREE, gate vert, EN REVUE

> Ordre `2026-09-16-1210-preuve-verdict` (telead, decision Matteo 16/09). Worktree
> `berlioz-wt-preuve-verdict`, branche `feature/berlioz-preuve-verdict` (base b140c2c = #217 merge).
> Spec approuvee (Jarvis, 12 ancrages) : `docs/CONCEPTION-preuve-verdict-ordre.md`. Portee par
> Claudette hebergee (telead dev). Ce lot livre la DONNEE ; l'affichage (fiche/planning/mobile) est
> un 2e ordre.

La preuve attendue d'un ordre, la preuve livree et le verdict de detclau vivaient hors du bus (notes
de depot). Ce lot les rend natifs. Modele Matteo : trois evenements figes, trois auteurs, chacun ecrit
UNE fois, aucune mise a jour ; l'etat courant se derive de la chronologie. Champs OPTIONNELS et
ADDITIFS (meme regle que `depends_on` v0.4 et `project` v0.2) : un ordre qui ne les porte pas se
comporte exactement comme avant.

**Donnee de bout en bout LIVREE (7 surfaces, 1 commit etroit par surface, ancre citee) :**
- `CONTRACT.md` : `preuve_attendue?` sur `order`, `preuve_livree?` sur `order-done`, type `verdict`
  `{order_id, statut: vert|rouge|non-concluant, preuves[], note?}` avec `reply_to` = id de l'order-done
  juge ; sous-section additive v0.5.
- `bus.mjs` : `"verdict"` dans `TYPES` (ni HUB_ONLY ni DISPATCH_ONLY ; il nait d'une publication normale).
- `agent-child.mjs` : `"verdict"` dans l'enum du tool `bus_publish` + description etendue.
- `supervisor.mjs` `dispatcherOrdre` (l.605 sur cette base, ~l.593 avant le decalage #217) : POINT
  PORTEUR, `preuve_attendue` ajoute au destructure + pose conditionnel (modele `depends_on`). order-done
  et verdict passent VERBATIM par `bus.publish` (precedent `head_sha`), aucune surface a modifier.
- `aggregate.mjs` `ordersFromBus` : projette les 3 champs + `done_id` ; branche `verdict` (cible =
  `reply_to`) ; PERIME = dernier verdict par `ts` PARMI ceux dont `cible === done_id`, le reste marque
  `perime` ; `"verdict"` dans `TYPES_ORDRE` et `TYPES_RETOUR` (sinon un verdict orphelin disparait en silence).
- `projection-ordre.mjs` : les 4 cles neuves declarees dans `ECARTES` avec motif (donnee d'abord, UI ensuite).
- `sidecar/test-preuve-verdict.mjs` (neuf) + 6 leviers dans `sabotage.mjs`.

**Preuve mesuree (gate vert, regle 9 : chaque vert + son levier rouge) :**
- `node sidecar/test-preuve-verdict.mjs` : **9 vecteurs verts, 7 leviers rouges** (VERDICT-TYPE +
  `verdict-type-absent` ; PROJECTION-TROIS + `verdict-non-projete` ; PROJECTION-PREUVE-LIVREE +
  `preuve-livree-non-projetee` (garantie isolee de preuve_livree, reserve detclau R2) ; VERDICT-ORPHELIN +
  `verdict-hors-retour` ; VERDICT-PERIME + `verdict-ignore-cible` ; VERDICT-SANS-CIBLE (verdict sans `reply_to` =
  non-courant/perime) + `verdict-ignore-cible` ; PARTITION-CLOSE + `partition-oublie-verdict` ; RETROCOMPAT
  baseline sans levier ; WHITELIST-ORDRE + `dispatch-preuve-attendue-ignoree`). WHITELIST-ORDRE passe par le
  VRAI verbe de dispatch d'un superviseur reel (workspace temporaire).
- Non-regression : `test:unit` **408 / 408** ; `test-projection-mobile` PASS (les 4 cles neuves sont parmi
  les 12 ecartees, C12 confirme qu'aucune n'atteint le telephone) ; `test-bus` 4/4 ; `test-dependances` vert.
- **Faux rouge ecarte, mesure** : en environnement HEBERGE, `test-demons-partages` (P2/E2) rougit parce que
  l'agent forke herite `ROSTER_QMD_HTTP_URL=...9800` / `ROSTER_VAULT_HTTP_URL=...9810` du moteur hote. Sans ces
  variables (environnement terminal, cible du lot) : 408/408. Le lot ne touche AUCUN demon ; le rouge etait
  l'environnement d'execution, pas le code.

**Gate STOP respecte** : aucune UI ni build front touche (l'affichage est le 2e ordre). Reste : verdict detclau
avant merge, puis rebase sur main (op .git annoncee) avant merge.

---

## 0-duotrigies. MOTEUR ROBUSTE : journal disque, echec de lancement d'agent, garde memoire, retrait du qmd partage (2026-09-16) - LES 4 PR LIVREES : PR 1 MERGEE (#217, `b140c2c`) ; PR 2 MERGEE (#218, `b7bb507`) ; PR 4 MERGEE (#219, `e5b7149`) ; PR 3 (garde memoire, front compris) EN REVUE ; deploy UNIQUE apres la PR 3 (moteur + rebuild du .exe), prod sur `c6401c8` d'ici la

> Ordre `2026-09-16-1350-claudette-berlioz-moteur-robuste` (Jarvis, decision Matteo du 16/09 : lot porte
> par Claudette en terminal, pas par un agent heberge, puisque c'est le moteur qu'on repare). Origine :
> deux morts du moteur le 16/09 au lancement d'un agent, sous penurie memoire (93 Mo libres, 79 s de
> blocage total dans /proc/pressure/memory, oom_kill 0), sans aucune trace. Analyse : vault
> `01-Projets/Actifs/Berlioz-Analyse-Plantages-Moteur-2026-09-16`. Quatre PR sequentielles, worktree
> `berlioz-wt-moteur-robuste`, deploy moteur seul sur go de Matteo.

**PR 3 - la garde memoire se voit et attend la memoire rendue. EN REVUE (branche
`feature/berlioz-moteur-garde-memoire`, commencee sur `b7bb507`, rebasee sur `e5b7149` apres le merge de #219,
annonce faite).**

- **Constat mesure AVANT code** (rendu a Jarvis, perimetre valide) : la garde demandee par l'ordre EXISTAIT
  (`libererRamSiNecessaire`, plancher `ROSTER_RAM_FLOOR_MB` 800 Mo, 400 Mo estimes par agent). Elle avait deux
  defauts : (C2) son refus ne se voyait nulle part - sonde page sous plancher force : la page recevait l'erreur
  RPC « memoire pleine : 2764 Mo libres < plancher 999999 Mo » et la fiche restait « Vigie est en pause »,
  parce que `agent.error` va dans un `state.fatal` qu'AUCUN composant ne rend (grep : zero `.tsx`) ; (C3) apres
  avoir endormi un idle, elle laissait lancer DANS LA FOULEE - sonde : suspendu +5 ms, nouveau forke +10 ms,
  ancien sorti +12 ms. (C4, limite structurelle, dite) : la garde mesure AVANT un lancement et ne voit pas ce
  qu'il declenche ; le 16/09 la penurie est venue apres (agents + reindexations du hook). Qu'elle ait ete franchie
  sous le plancher ce jour-la est NON ETABLI.
- Decisions (Jarvis et Matteo, 16/09) : P1 plancher GARDE a 800 (l'ordre disait 700 sans mesure) ; P2 evenement
  de refus sur tous les chemins ; P3 file au lieu du lancement dans la foulee ; P4 option (b), petit diff front,
  rebuild du .exe accepte par Matteo.
- Moteur : une suspension par la garde rend `attente` -> l'agent passe en file (`agent.start-differe`
  `{raison: "memoire", dispo, plancher, suspendus}`, reponse RPC `queued`) et part au drain qui suit la SORTIE
  effective de l'endormi, ou la garde relit MemAvailable ; `drainerFile` s'arrete sur une remise en file (pas
  d'endormissement en cascade dans un meme tour). Un refus emet `agent.start-refuse`
  `{raison: "memoire", dispo, plancher, actifs, idle_dispo}` AVANT l'exception. `ROSTER_TEST_MEMINFO` (vecteurs
  seulement) remplace `/proc/meminfo` par un fichier, meme analyse. Leviers `garde-memoire-refus-muet`,
  `garde-memoire-lance-sans-attendre`.
- Front : le refus est un MOTIF pose sur l'etat, pas un etat neuf (`statutAffiche` rend `refus` ; puces, flotte et
  gestes d'en-tete inchanges). La fiche dit « Vigie n'a pas pu demarrer » puis « Memoire insuffisante pour lancer
  Vigie : 300 Mo libres, plancher 800 Mo. Mettez un agent en pause pour liberer de la memoire, puis reessayez. »,
  bouton « Reessayer Vigie ». L'ecran « en file » dit sa raison : plafond (texte d'avant) ou memoire (« Un agent
  inactif a ete mis en pause pour lui faire de la place ; Novice demarrera des que cette memoire sera rendue »).
  Premiere capture relue : le titre repetait la phrase, corrige.
- Preuves (arbre rebase `f0574d4`, puis le reglage de capture du vecteur) :
  - `test:garde-memoire` **15 / 0** : R refus emis AVANT la reponse RPC, aucun fork ; R' temoin 4096 Mo -> demarre ;
    V refus aussi sur le chemin REVEIL d'un endormi ; F le nouveau n'est forke qu'APRES `agent.exit` de l'endormi
    (doublure `test/sortie-lente-child.mjs`, 1,5 s de sortie) puis idle ; B memoire restee basse -> refus au drain,
    un seul endormi, pas de fork. Leviers : `refus-muet` rougit R1, V1, B1 ; `lance-sans-attendre` rougit F1-F3
    (fork du nouveau avant la sortie) et B en cascade.
  - `verify:garde-memoire` **12 / 0** : refus a l'ecran puis Reessayer qui demarre quand la memoire revient ; file
    qui dit la memoire puis demarrage apres la sortie de l'endormi. Leviers : `refus-muet` -> 4 rouges, la fiche reste
    « Vigie est en pause » (capture `fiche-refus-memoire.garde-memoire-refus-muet.png`) ; `lance-sans-attendre` ->
    2 rouges, jamais de file a l'ecran.
  - `src/lib/etat-agent.test.mjs` +4 cas ; inscrits au registre : `GARDE-MEMOIRE-REFUS`, `GARDE-MEMOIRE-FILE` (gardes
    du registre passees, aucun de mes leviers dans la dette).
  - Non-regression : `pnpm build` 0 ; `test:unit` **411 / 411** (407 apres #219 + 4) ; `test-lancement-agent` 23/0,
    `test-journal-moteur` 12/0, `test-vault-readonly` 4/0, `test-mcp-branchement` 15/0, `test-stopped-at` 8/0 et son
    levier rouge, `test-sommeil` 6/0, `test-endormir` 10/0, `test-arret-flotte` 7/0, `test-dodo` 10/0,
    `recette-moteur-node` PASS ; `verify:lancement-agent` 13/0, `verify:panneau` 80/0, `verify:endormir` 14/0,
    `verify:barre-agent` 44/0, `verify:flotte` 25/7 **memes 7 rouges nom pour nom que les fichiers de main** (A/B :
    fichiers de `b7bb507` remis dans l'arbre, rejoue, restaure depuis HEAD) ; `verify:berlioz` 27 OK / 4 FAIL, memes
    noms que le plancher. 0 processus de test survivant, PID de prod inchanges.
- **Non couvert, dit** : le motif de refus n'est pas relu apres un rechargement de la page (il vit de l'evenement,
  pas d'`agent.status`) ; la fiche redevient « en pause ». La porte `ROSTER_E_TEST_FORCE_SUSPEND` suit la meme
  semantique de file, et n'a toujours aucun appelant (grep du 16/09).

**PR 4 - retrait des demons partages qmd (9800) et vault (9810). MERGEE (#219, merge `e5b7149`, go Matteo relaye
par Jarvis a 18:58) ; pas encore deployee.**

- **Ce que la lettre de l'ordre disait, et ce qui a ete mesure** : l'ordre visait « le demon qmd partage
  et son mcp-proxy ». Le mcp-proxy de 9810 n'est pas celui de qmd : c'est le levier D, qui sert
  `mcpvault --read-only` aux agents LECTEURS. Option (ii) validee par Jarvis le 16/09 : retirer les deux,
  et garder l'ecrivain unique du vault par construction sur le stdio du lecteur.
- Mesures qui motivent (prod, 16/09) : qmd 9800 = 102 552 Ko, mcp-proxy 9810 = 114 232 Ko, son mcpvault =
  81 032 Ko (le chiffre de 215 Mo de l'ordre ne comptait pas ce dernier) ; **0 connexion etablie** vers
  9800/9810 ; `serveursAMonter` sur les 10 dossiers de `~/AgentDesk/agents` : **un seul agent** declare
  obsidian-vault et qmd, `jarvis`, qui est l'ecrivain designe et garde son stdio. Le 9810 ne servait
  aucun agent, le 9800 seulement `jarvis` heberge quand il tourne.
- Code : `supervisor.mjs` perd `demarrerQmdPartage`, `demarrerVaultPartage` et tout le cycle de vie des
  demons (347 lignes) ; l'agent ne recoit plus d'URL. `agent-child.mjs` : un agent qui n'est pas
  l'ecrivain (`ROSTER_VAULT_WRITER`, defaut `jarvis`) et declare obsidian-vault recoit A LA PLACE le
  mcpvault stdio `--read-only` canonique (`sidecar/src/mcp/vault-lecteur.mjs`) : REMPLACE, pas complete
  d'un drapeau (un `--read-only` ajoute a une commande inconnue ne garantirait rien). Le qmd d'un agent
  reste tel que declare. Leviers retires : `qmd-http-partage-absent`, `vault-partage-absent`,
  `vault-partage-ecriture-ouverte`, les trois `demons-*` ; ajoute : `vault-lecteur-ecriture-ouverte`.
- Au passage, un gain a dire : l'ancienne garantie ne tenait que si le demon etait pret ; sans lui, le
  lecteur retombait sur sa declaration ECRIVABLE. La nouvelle ne depend d'aucun demon.
- Preuves (sur `ef8cfb2`) :
  - `test-vault-readonly.mjs` reecrit, de bout en bout : il LANCE la config que `buildSessionOptions` rend
    pour l'ecrivain et pour un lecteur, depuis la meme declaration ecrivable (celle de jarvis). **4 / 0** :
    E temoin positif (jarvis cherche et ecrit, fichier sur disque), L1 le lecteur cherche (`search_notes`
    trouve la note), L2 aucun outil de mutation, L3 ecriture forcee refusee, 0 effet disque. Levier :
    **L2 et L3 rouges seuls**.
  - `test-mcp-branchement.mjs` **15 / 0** (C1 qmd intact, D1-D5 cablage lecteur/ecrivain) ; levier : D1,
    D3, D4 rouges. B2 change de temoin (`obsidian-vault` -> `autre`) : l'agent `test` est un lecteur.
  - `sidecar/recette-moteur-node.mjs` (conditions de prod : pont sur `/usr/bin/node` v20, `env -i`) :
    **PASS 9 / 9**. R2 « aucune ecoute des processus du moteur hors du port du pont », mesuree par inode
    LISTEN pendant qu'un agent tourne ; R3 l'agent ne recoit aucune URL ; R4 un agent a qmd en stdio obtient
    un qmd qui repond sous node 22. **Temoin sur l'ancien moteur** : la meme recette rejouee sur `b7bb507`
    (worktree jetable annonce, ports libres forces, retire) rougit R2 (`[33225, 40233, 46381]` = qmd,
    vault, pont) et R3 (les deux URL recues).
  - Registre de falsification : gardes passees (copie tronquee avant les mesures, supprimee) ;
    `VAULT-READONLY-LECTEUR` remplace `VAULT-READONLY` et `MCP-VAULT-PARTAGE` ; `MCP-QMD-PARTAGE` et
    `DEMONS-*` retirees sans successeur ; entrees dans `docs/SUCCESSIONS.md` avec ce qu'on perd.
    `sidecar/test-demons-partages.mjs` et sa doublure SUPPRIMES (decision Jarvis), dernier commit `d2e78a5`.
  - Non-regression : `test:unit` **407 / 407** (408 avant : le fichier supprime y comptait pour un) ;
    `test-mcp-declares` 16 / 0, `test-isolation-mcp` 19 / 0, `test-pont-instrument-mcp` 43 / 0,
    `test-asset-write-watch` 27 / 0, `test-journal-moteur` 12 / 0, `test-lancement-agent` 23 / 0 ;
    `verify:lancement-agent` 13 / 0, `verify:barre-agent` 44 / 0 ; `verify:berlioz` 27 OK / 4 FAIL, memes
    noms que le plancher. 0 fuite, PID de prod inchanges.
- Harnais : `verify/pont-de-test.mjs` et quatre tests n'eteignent plus de demons (plus de `BINAIRE_ABSENT`,
  plus de leviers de demons).
- **Cout, dit** : un mcpvault par lecteur VIVANT (81 Mo mesures), 0 lecteur aujourd'hui ; pour `jarvis`
  heberge, un qmd stdio par session et son cold-start (~98 Mo et ~70 s, chiffres du levier C du 20/08,
  NON re-mesures).
- **Apres le deploy** : 9800 et 9810 ne doivent plus ecouter (a relever par Jarvis) ; la memoire
  `feedback_berlioz_test_unit_fuit_demons_ports_prod` (controle « 9800/9810 tenus par la prod ») sera
  perimee ce jour-la.

**PR 2 - un agent qui ne peut pas etre lance ne tue plus le moteur. MERGEE (#218, merge `b7bb507`, go
Matteo relaye par Jarvis a 14:58) ; pas encore deployee.**

- **Le defaut, mesure avant correctif** : un superviseur de test sous `prlimit --nproc=1:` recoit un vrai
  EAGAIN au fork d'un agent et **meurt 26 ms apres `agent.start`**, sans reponse au RPC ni evenement
  d'agent ; le journal de la PR 1 a ecrit « FATAL uncaughtException : Error: spawn .../node EAGAIN ».
  Cause : aucun ecouteur `error` sur l'enfant dans `startAgent`. C'est le maillon logiciel que l'analyse
  du 16/09 donnait « probable » ; que la mort de prod du 16/09 soit CE EAGAIN reste NON ETABLI (aucun
  journal ce jour-la).
- Correctif (`supervisor.mjs`, `startAgent`) : une fin de vie unique par enfant, par `exit` OU par
  l'echec du lancement. Enfant jamais ne (`pid` undefined) : `agent.exit` avec `motif`
  (« lancement impossible : EAGAIN : ... »), sante `dead`, statut stopped, drain de la file. Erreur sur
  un enfant deja traite : `agent.log` flux `superviseur`, sans seconde mort. Mesure du premier run :
  apres un ENOENT, l'envoi IPC du `start` echoue a son tour en EPIPE, second `error` sur le meme enfant,
  qui sans ecouteur tuait aussi. Aucun message perdu par construction : l'accuse est pose a la fin du
  tour (`injectInbound`). `ROSTER_AGENT_EXEC_PATH` (test seulement) force un node introuvable.
- Preuve moteur (`pnpm test:lancement-agent`, 23 / 0) : ENOENT deux fois de suite (le second est le
  geste Relancer), EAGAIN reel par `prlimit`, superviseur vivant et repondant a `agent.list` apres chaque
  echec, un seul `agent.exit` par lancement ; **temoin positif** : limite rendue, le meme agent passe
  idle avec un pid.
- Preuve a l'ecran (`pnpm verify:lancement-agent`, 13 / 0) : Reprendre puis Relancer menent a « Vigie est
  en erreur », « Erreur a HH:MM », bouton « Relancer Vigie », jamais « moteur injoignable » ; deux
  tentatives comptees au journal du pont de test (ce qui rend Relancer discriminant) ; pont non sorti,
  RPC repondue. Capture `verify/captures/lancement-agent/fiche-en-erreur.png`. **Le motif n'est pas
  affiche** : il vit dans `agent.exit.motif` et le journal ; l'afficher toucherait le front.
- Falsification : levier `lancement-agent-sans-ecouteur-error` (inscrit) : moteur 15 rouges, E1 et A1
  (superviseur mort, code 1) en tete ; page 9 rouges, pont sorti en 1, et la capture suffixee
  `fiche-en-erreur.lancement-agent-sans-ecouteur-error.png` montre l'ecran du 16/09 : « Le moteur s'est
  arrete, transport ferme ».
- Non-regression sur `519f9a1` : `test:unit` 408 / 408 ; `test:stopped-at` 8 / 0 et son levier
  `stopped-at-muet` toujours rouge (le handler de sortie a ete factorise) ; `test:sommeil` 6 / 0,
  `test:endormir` 10 / 0, `test:flotte` 7 / 0, `test:dodo` 10 / 0, `test:journal-moteur` 12 / 0 ;
  `verify:barre-agent` 44 / 0, `verify:panneau` 80 / 0 ; `verify:berlioz` 27 OK / 4 FAIL, memes noms que
  le plancher. Fuite : 0 processus marque `/tmp`, PID de prod inchanges.
- **Non joue** : `test:crash` (lance le superviseur SANS `ROSTER_WORKSPACE`, donc sur `~/AgentDesk`
  de la prod : il ne doit pas tourner a cote de la prod). Branche non exercee : une erreur `error` sur un
  enfant qui a EXISTE (pid defini) avant sa fin de vie ; elle ne fait qu'ecrire un `agent.log`.
- Limite nommee : un echec SYNCHRONE du fork (Node leve pour les codes hors EAGAIN/ENOENT/EACCES/EMFILE,
  d'apres sa source, non mesure ici) remonte en exception de `startAgent`. Ses sept appelants, lus le
  16/09, la rattrapent tous (RPC `agent.start`, reveil par message, demarrage par pair, drain de file,
  automatisations, intendance via RPC, rallumer mobile) ; l'etat endormi de l'agent est alors deja efface.

**PR 1 - journal du moteur sur disque. MERGEE (#217, merge `b140c2c`, sur go de Matteo relaye par
Jarvis le 16/09 a 14:20) ; pas encore deployee.**

- `<WORKSPACE>/logs/moteur-AAAA-MM-JJ.log`, un fichier par jour (date locale), ecrit par le pont ET
  le superviseur (`sidecar/src/journal-moteur.mjs`). Un pont de test ecrit dans son espace temporaire,
  jamais dans `~/AgentDesk`.
- **Filet fatal par `uncaughtExceptionMonitor`, pas par des ecouteurs `uncaughtException` /
  `unhandledRejection`** : ecart assume avec la lettre de l'ordre. Doc Node lue le 16/09 (context7,
  `/nodejs/node`) : un ecouteur `uncaughtException` remplace la mort par defaut (sortie en 0), un
  ecouteur `unhandledRejection` empeche le rejet de devenir une exception. Le moniteur voit les deux
  origines sans rien changer a la suite : ce lot journalise la mort, il ne la change pas.
- **Tee du superviseur** : stderr passe de `inherit` a `pipe`, recopie a l'octet pres sur le stderr du
  pont (l'app le lit toujours) et ligne a ligne dans le journal. stdout (le protocole) est journalise
  RESUME, pas brut, sur mesure : `chat.stream` reduit a type et taille (il recopie les transcripts du
  SDK, 27,1 Mo modifies le 16/09 pour 13 sessions hebergees) ; `agent.observed` reduit a statut, outil,
  sante (80 % du journal a lui seul : 165 598 octets sur 206 597 sur un run de `verify:barre-agent`) ;
  reponses RPC reduites a id, issue, taille ; requetes du client a id et methode. Meme vecteur apres
  resume : **52 489 octets pour 481 lignes** (-75 %). Une ligne non-JSON sur stdout, jetee sans trace
  jusqu'ici, est journalisee.
- Le pont ecrit la sortie du superviseur **avec son signal** (un SIGKILL rendait `code null`, lu comme
  1) et attend la fin de stderr, une seconde au plus, avant de sortir : `exit` peut preceder les
  dernieres lignes, qui sont celles de la pile. Un `error` sur le stdin du superviseur (EPIPE apres sa
  mort) est journalise au lieu de tuer le pont par-dessus la vraie cause.
- Preuve (`pnpm test:journal-moteur`, vrai pont + vrai superviseur, morts provoquees par
  `ROSTER_TEST_PROVOQUER`) : A rejet dans le superviseur (ligne FATAL avec pile, pile de Node recopiee
  par le tee, sortie en 1 ecrite par le pont), B rejet dans le pont (ligne FATAL avec pile, superviseur
  mort ensuite), C temoin negatif : arret propre par le watchdog, pont sorti en 0, AUCUNE ligne FATAL.
  **VERT 5 fois sur 5** sous node v22, **VERT** sous `/usr/bin/node` v20.20.2 (le node du pont en prod).
- Falsification (`pnpm test:journal-moteur:falsify`, inscrits dans `test-falsification.mjs`) :
  `journal-moteur-sans-filet` rougit A1 et B1 SEULS ; `journal-moteur-sans-tee` rougit A2 SEUL ; memes
  resultats sous v22 et v20. Premier run du levier sans-tee : le temoin C0 rougissait aussi, parce qu'il
  lisait le ready dans le journal ; il le lit desormais par une WebSocket, comme l'app.
- Non-regression : `test:unit` **408 / 408** ; `verify:berlioz` **27 OK / 4 FAIL, memes noms que le
  plancher** (DEFAUT-1 planning, DEFAUT-1 fiche, 24-ordre-clos, 25-backlog-chantier), 3 min 35 ;
  `verify:barre-agent` **44 / 0** (deux fois). Captures reecrites par les runs restaurees. Controle de
  fuite apres chaque run : 0 processus node marque `ROSTER_WORKSPACE=/tmp/` (instrument temoin : un
  `sleep` marque expres, vu), PID de prod identiques avant et apres (pont 533702, mobile 533719,
  9800 = 533727, 9810 = 533730).

Constats de la PR 1, hors de son perimetre :

- **OUVERT - un superviseur prive de son pont meurt sur un EPIPE non gere** (`protocol.mjs` l.26,
  `write` sur stdout), mesure dans le scenario B : ligne `FATAL uncaughtException : Error: write EPIPE`.
  Sans consequence tant que le pont est deja mort (le handler `exit` arrete encore la flotte), mais un
  arret du pont par SIGTERM seul se lit comme un crash du superviseur. Non corrige ici.
- **Limite nommee** : un echec au chargement statique des imports (le cas `node_modules` absent du
  05/09) tue le pont avant que le journal existe. Pour le superviseur, le tee de stderr le capte.
- **Limite nommee** : un test qui lance le superviseur sans `ROSTER_WORKSPACE` (ex. `test-crash.mjs`)
  ecrit sa ligne de demarrage et sa sortie en 2 (verrou pris par la prod) dans le journal de la prod.
- **NON MESURE** : le volume d'un jour de prod. Chiffre a relever le lendemain du deploy (taille du
  fichier du jour) ; aucune rotation ni purge n'est posee.

---

## 0-untrigies. ONGLET AGENT : cycle de vie, barre d'etat, contexte developpe (2026-09-15) - EN COURS : sous-lot A (cycle de vie) MERGE (#211, `7775eef`), part en prod avec la flotte de l'accueil (`7361161`)  ; B (barre) MERGE (#214, `587d6d4`) ; micro-fix de l'avatar en pause MERGE (#215, `5560ef1`) ; B et le micro-fix DEPLOYES le 16/09 a 00:48 ; C (contexte) EN PR, deploy demain

> Ordre `2026-09-15-2053-claudette-berlioz-retouches-onglet-agent`, cadrage valide par Matteo le
> 15/09 au soir. Front-only. Trois sous-PR SEQUENTIELLES (A, B, C), chacune depuis `main` apres le
> merge de la precedente : B et C partagent `src/lib/barre-etat.mjs`, son test et son vecteur.
> Regression complete une fois, avant le deploy unique apres C (decision de batching de Matteo,
> relayee par Jarvis le 15/09 a 21h20). Chantier voisin en parallele : le design de l'accueil
> (Claudette 2, worktree `berlioz-wt-accueil-design`). La flotte (`Flotte.tsx`, `lib/flotte.mjs`)
> est chez elle, et se branche sur le helper de A apres son merge.

**Sous-lot A - cycle de vie de l'agent. MERGE (PR #211, `main` `7775eef`) ; regression ciblee sur `main` VERTE le
15/09 (voir « Regression ciblee de A sur main » en fin de sous-lot). Branche `feature/berlioz-onglet-agent-a`, worktree
`berlioz-wt-onglet-agent-a`, base `974de4f`.**

Decision (Matteo, 15/09 a 21h10 puis 21h22, figee avec Jarvis) : endormi et arrete fusionnent a
l'ecran en « En pause » ; « Erreur » reste distinct. Libelles figes : puce « En pause » (hachure,
une seule forme) ou « Erreur » ; ecran « {nom} est en pause » / « {nom} est en erreur », ligne
« En pause à [HH:MM | non mesuré] » / « Erreur à [...] », « Mémoire et conversation conservées. »,
bouton « Reprendre {nom} » / « Relancer {nom} » ; en-tete « Mettre en pause » sur un vivant et
rien sur l'ecran d'etat (le doublon de reprise est retire) ; « Arrêter » dans Reglages > Moteur ;
carte du graphe « en pause HH:MM » / « en pause », sans creux (carte trop serree). Source unique
partagee : `statutAffiche(agent, { sante })` et `heureEtat(...)` dans `src/lib/etat-agent.mjs`.

Ce que la mesure a change au cadrage (code lu sur `974de4f` le 15/09) :
- **« Arreter = pas de reveil automatique » etait FAUX depuis le 22/08.** `maybeDemarrerParPair`
  (`supervisor.mjs` l.1101-1125, appele pour tout publish) redemarre a froid un agent ARRETE sur un
  message d'un pair ou de son canal ; seuls hub et poste ne le font pas. Aucun libelle d'Arreter ne
  promet donc l'absence de reveil (test C4 de `cycle-agent.test.mjs`).
- **Un crash n'est pas en statut error.** `child.on("exit")` remet `stopped` sans condition (l.3025 ;
  `test:crash` le verifie : SIGKILL -> stopped). Seul `health.state === "dead"` (code de sortie non
  nul, l.3032) le distingue ; il etait dans publicView, il est ajoute au type front. C'est le
  declencheur de « Erreur à HH:MM » (recoupe par Claudette 2). `health.state "error"` sur un agent
  vivant (`result.is_error`, `observability/state.mjs` l.376) n'est PAS un etat d'erreur : l'agent
  reste « Au repos ».
- **Le statut error est quasi inobservable.** `agent-child.mjs` l.1271-1273 envoie `{type:"error"}`
  puis `process.exit(1)` ; le superviseur (l.3016) n'emet qu'`agent.error`. La branche reste cablee a
  « Erreur » sans heure (la table de la puce est un contrat exhaustif) ; le declencheur observable
  reste « dead ».

Levier `endormi-comme-arrete` : REDEFINI, pas retire (regle 13). Retire avec la decision : la
distinction d'affichage qu'il testait (option `sabote` de `statutAffiche` et `gestesCycle`, test
« FALSIFICATION » d'`etat-agent.test.mjs`, test C3 de `cycle-agent.test.mjs`, page D de
`panneau-dock.verif.mjs`). Nouveau sens : « Mettre en pause » appelle `agent.stop` au lieu
d'`agent.suspend`, invisible a l'ecran depuis la fusion ; pose dans `PanneauAgent.tsx`, seul endroit
ou les deux verbes existent ; temoin dans `verify/endormir-ui.verif.mjs`. Levier neuf
`pause-heure-de-rendu` (unitaire `heureEtat` + page D de `panneau-dock.verif.mjs`).

Dettes nommees par A, hors lot, toutes fermables cote moteur ou par decision :
- **OUVERT - un kill par signal se lit « En pause ».** SIGKILL ou OOM sortent avec un code null, donc
  `health.state "stopped"` (l.3032). Fermeture : detecter le signal a la sortie.
- **OUVERT - un crash suivi d'un redemarrage du moteur se lit « En pause à [non mesuré] ».**
  `health.state` vit en memoire (obsState, « unknown » au demarrage) et `stopped_at` dans l'entree de
  registre : les deux sont perdus. Partage avec l'accueil.
- **OUVERT - aucun instant d'erreur n'est mesure** (`agent.error` sans heure, pas de champ dans
  AgentStatus) : un statut error se lit « Erreur à » et le creux.
- **OUVERT - le check REVEIL de `verify:endormir` ne discrimine pas la pause de l'arret.** Le
  `bus.publish` RPC n'applique pas le graphe (l.4701-4740) et `maybeDemarrerParPair` redemarre aussi
  un arrete ; seul SOMMEIL (`services/sommeil.json`) les distingue. Mesure sous le levier : voir
  « Preuves » ci-dessous.
- **OUVERT - « En file » garde « Relancer {nom} »**, verbe partage avec l'erreur (exception assumee
  le 15/09), et son bouton est ACTIF alors que l'ancien geste d'en-tete « Reveiller » etait desactive
  (« il démarrera dès qu'un créneau se libère »). Non tranche, hors cadrage.
- **OUVERT - Arreter est desactive sur un statut error vivant**, alors que `stopAgent` agirait
  (enfant vivant) : lu dans le code, non mesure ; le statut etant quasi inobservable, sans effet
  pratique mesure.
- **OUVERT - la baseline visuelle `agent-entete-endormir.png` est perimee par construction**
  (`verify/visual.spec.mjs`, spec hors scripts npm, non relancee) : a regenerer sur cette seule cible.
- **Changement de lecture assume, dit** : sur la carte du graphe, un endormi affiche desormais sa
  description (comme un arrete) au lieu du mot « Endormi » ; l'etat est porte par la ligne d'heure.
- **OUVERT - l'en-tete se decale sous le pointeur apres « Mettre en pause ».** Le geste disparait
  (voulu : plus de doublon), et « Réglages » prend sa place sous le curseur. Mesure : capture
  `verify/captures/panneau/entete-endormi.png` du 15/09, prise juste apres le clic, ou « Réglages »
  est rendu survole. Un double-clic ouvrirait les Reglages. Hors cadrage : a juger a la recette.
- **EN PR, voir « Micro-fix avatar » apres le sous-lot B - l'avatar de l'ecran de pause dit encore « arrete ».** Remonte par la revue de #213 (accueil), relaye
  par Jarvis le 15/09 a 23:49, non bloquant. Mesure, code lu sur la tete `e722369` (B + `main` `7361161`) :
  `states.tsx` l.174 rend `AgentAvatar etat="arrete"` (tirets, gris .45) sous le titre « {nom} est en pause », alors
  que la flotte rend `etat="pause"` (filet plein, gris .7 ; `AgentAvatar.tsx` sur `7361161`, `Flotte.tsx` l.208). Deux
  signes pour un meme etat. Le commentaire de l'etat « pause » le dit lui-meme : « "arrete" reste pour les ecrans qui
  n'ont pas encore ce libelle (fiche, ecran d'etat) » ; depuis A, les deux l'ont. Memes candidats a trancher dans le
  meme geste : l'avatar d'en-tete de la fiche (`PanneauAgent.tsx` l.96, `arrete`) et celui d'`AgentPane.tsx` (l.122,
  via `etatLigne` de `flotte.mjs`, ou l'erreur reste volontairement dans les etats coupes). **Decide avec Jarvis le
  15/09** : micro-fix A PART (cycle de vie, pas plie dans C), avec son levier et son check, apres B, dans le deploy
  unique. La capture non versionnee `verify/captures/panneau/ecran-pause-non-mesure.png` (ecrite par la page D de
  `panneau-dock` le 15/09 a 22:53, hors du commit de A) sera regeneree et versionnee avec lui.

- **OUVERT, GRAVE - un moteur de TEST enregistre des pairs sur le VRAI reseau claude-peers.** Mesure du 15/09 a
  22:21, echantillonnage a la seconde PENDANT `verify:panneau` (69/0) : le processus node du moteur de test (pid
  313621) a lance 5 binaires `claude` du SDK portant `ROSTER_WORKSPACE=/tmp/berlioz-panneau-dock` ; deux d'entre eux
  (317914, 317916) ont demarre chacun un `bun claude-peers-mcp/server.ts` (319388, 319380), vu une seconde. Au run 2,
  le moteur tue net par le watchdog a laisse l'un d'eux orphelin (280752), visible dans `list_peers` comme un pair
  fantome (`rrr3iyyj`, cwd = le worktree). Cause probable, lue dans le code et non isolee par la mesure : les
  requetes SDK du moteur ne restreignent pas les serveurs MCP de l'utilisateur (`sidecar/src/capabilities.mjs` l.67,
  sonde des modeles declenchee a l'ouverture des Reglages ; meme patron dans `mcp/statut-connecteurs.mjs` l.56 et
  `rituals/interpret.mjs` l.69). Lequel des modules lance chacun des 5 binaires : non etabli (ligne de commande du
  parent tronquee). **La pollution precede ce lot** : tout vecteur qui ouvre les Reglages declenche la sonde. **Le
  meme code sert en prod** : probable, non mesure, que la vraie app monte aussi un pair fantome a chaque ouverture des
  Reglages. Correctif = code MOTEUR, hors front-only : remonte a Jarvis le 15/09 pour un micro-ordre avec go.

- **OUVERT, GRAVE - deux worktrees qui lancent des vecteurs en meme temps partagent leurs ports, et le harnais peut
  mesurer le serveur de l'AUTRE.** Constat de Claudette 2 le 15/09 entre 22:20 et 22:21 : ses captures (worktree
  `berlioz-wt-accueil-design`) et mes vecteurs `fil-1a` et `panneau-dock` ont tourne ensemble, et son pont a perdu
  son client. Mecanisme, lu dans le code : `freePort` (`.claude/verify-kit/harness.mjs` l.18-28) juge un port libre
  en y ouvrant puis refermant une ecoute, donc deux runs simultanes peuvent recevoir le meme port ; Vite demarre en
  `--strictPort` (`verify/pont-de-test.mjs` l.268), le second echoue, mais `startPreview` n'attend qu'une reponse HTTP
  sur ce port (harness l.75-80) et peut la recevoir du Vite de l'autre worktree ; le pont est choisi pareil
  (`pont-de-test` l.150) ; et le nettoyage tue PAR PORT (`fuser -k`, harness l.30-34, et « tout port de preview
  ouvert » a la sortie, l.37-49), donc peut tuer le processus de l'autre chantier. Parade immediate adoptee le 15/09
  (Jarvis, les deux chantiers) : chaque run a port sous `flock /tmp/berlioz-vecteurs.lock`. Correctif durable (ports
  par worktree) : carry-over porte par Jarvis.

- **OUVERT - `verify:panneau` rougit sur `main` depuis la PR #212 (accueil) : « FOND 1w : a gauche du dock, le
  pointeur tombe sur l'accueil ».** Mesure du 15/09. Sur la tete fusionnee 5d60ae4 (A + main 8d5b9c5), sous flock :
  68 OK / 1 FAIL, la surface lue sous le point (160, 420) est `reglette-liens`. A/B : version `main` des 24 fichiers
  de A remise dans le worktree, meme vecteur sous flock : 62 OK / 1 FAIL, MEME check, MEME surface. Le rouge est donc
  ANTERIEUR a A, apporte par la reglette de liens (`RegletteLiens.tsx` l.39, `data-surface="reglette-liens"` rendue a
  l'interieur de `data-surface="accueil"`, `Accueil.tsx` l.516 et l.607). Le check lit la surface la PLUS PROCHE
  (`closest("[data-surface]")`, `panneau-dock.verif.mjs` l.239) ; que le fond reste cliquable a cet endroit n'est pas
  mesure par ce run ; il l'est par les checks suivants du meme run (ouvertures par les lignes de la flotte, vertes
  dans les deux cas).
  **CORRIGE DANS A (vecteur seul, decision de Jarvis le 15/09 a 22:52)** : le point n'est plus code en dur, il est
  CALCULE au milieu de la partie visible de la 1re ligne de la flotte, a gauche du dock, et le check exige
  l'intention - le point est DANS l'accueil et HORS du dock - au lieu de la surface la plus proche ; temoin : le centre
  du dock se lit dans le dock. Mesure sous flock sur la tete fusionnee : `verify:panneau` 70/0 (22:52:19-22:53:04),
  point [14, 471], haut/bas ciel 72-388, reglette 388-432, 1re ligne 432-510 (l'ancien point (160, 420) tombait bien
  dans la reglette), temoin {dansDock: true, dansAccueil: false}.
- **OUVERT - le check « FOND 1w : dans l'accueil » n'a pas de levier qui remet un voile.** Le temoin ci-dessus prouve
  que l'instrument sait lire un point du dock ; il ne prouve pas que ce check rougirait si un voile recouvrait a
  nouveau le fond. Un tel levier demande du code PRODUIT (une branche de sabotage dans le dock), hors du correctif de
  vecteur de A ; le check voisin « plus de voile qui ferme au clic » existe deja. Ecart nomme par Claudette 2, choix
  valide par Jarvis le 15/09 : a porter en B ou en carry-over.

- **NON MESURE - `verify/roster-ui.verif.mjs` (« Relancer Main » devenu « Reprendre Main »)** : ce vecteur
  est EXCLU des regressions (6.20 vrai tour de modele, 6.22 vrai `~/AgentDesk`). Il a ete lance par
  erreur dans le filet de A le 15/09 a 21:54 : son superviseur est sorti en code 2 au demarrage, sur
  le verrou d'instance unique de la prod (`supervisor.mjs` l.5560-5574), 0 assertion ; 0 fichier
  modifie dans `~/AgentDesk` (find, temoin positif sur le dossier du run) ; PID de prod inchanges.
  C'est le verrou qui a protege l'etat reel, pas le vecteur. 6.22 reste ouvert.

Preuves du sous-lot A (base `974de4f`, worktree `berlioz-wt-onglet-agent-a`, 15/09 de 21:05 a 22:38) :
- **CE QUI FAIT FOI : le filet a ports REJOUE SOUS VERROU** (`flock /tmp/berlioz-vecteurs.lock`, exclusion mutuelle
  avec le chantier de l'accueil adoptee le 15/09 a 22:22), releve de fuite elargi a +20 s apres chaque run :
  `verify:panneau` 69/0 (22:25:26-22:26:37), `verify:endormir` 14/14 (22:27:06-22:27:17), `verify:fil` 24/24
  (22:28:49-22:29:00), `verify:defilement` 18/18 (22:29:20-22:29:49), `bascule-agents` 10/10 (22:30:10-22:30:20),
  `verify:berlioz` 27 OK / 4 FAIL memes noms que le plancher, surfaces 14, 02b et 02 atteintes, 0 erreur console
  (22:34:14-22:37:37, en avant-plan). A chaque releve : 0 processus portant un espace de test, PID de prod identiques.
  Deux taches de fond ont ete tuees par le harnais faute de memoire (22:27 pendant `fil`, 22:33 pendant `berlioz`) :
  a chaque fois, verrou libre, aucun processus survivant ; les deux runs interrompus ont ete rejoues et seuls les
  runs complets sont comptes. Les verdicts des runs 1 a 4 ci-dessous ne sont PAS etablis : releve aveugle, et
  fenetre de collision de ports avec l'accueil (22:20-22:21) ou une page a pu etre servie par l'autre worktree.
- **Reference sur la base, avant tout code** : `verify:panneau` 63/0, `verify:endormir` 8/8, `test:unit`
  392/392, `verify:berlioz` 27 OK / 4 FAIL (plancher), `verify:barre-agent` 30/0, `verify:jetons` 8/0.
- **Apres** : tsc 0 ; build 0 ; `test:unit` 395/395 (+3 nets : crash lu en erreur, ligne d'heure, falsification
  `pause-heure-de-rendu` ; la falsification d'affichage retiree avec sa garantie) ; `verify:panneau` 69/0 au
  troisieme run ; `verify:endormir` 14/14 ; `verify:fil` 24/24 ; `verify:defilement` 18/18 ; `bascule-agents`
  10/10 ; `verify:berlioz` 27 OK / 4 FAIL, memes noms que le plancher, avec les surfaces 14, 02b et 02 atteintes
  par le nouveau vocabulaire et 0 erreur console.
- **Les deux premiers runs de `verify:panneau` ont trouve trois defauts de L'INSTRUMENT, aucun de l'interface**,
  chacun corrige et nomme dans le vecteur : un plancher de gestes a 4 (le compte exact est 3) ; `innerText` qui
  rend les capitales CSS ; le watchdog du pont (10 s sans client desktop) qui tuait le moteur entre la page B et
  la page D, corrige par `ROSTER_WATCHDOG_GRACE_MS` 60000 comme `graphe.verif` et `reglages-hub.verif`.
- **Leviers, prediction ecrite avant le code et tenue** : `endormi-comme-arrete`, page temoin de
  `verify:endormir` : SOMMEIL rougit (rien dans `services/sommeil.json`), REVEIL reste vert, donc non
  discriminant, mesure. `pause-heure-de-rendu` : l'unitaire rougit, la page D rougit (« En pause à22:06 » au lieu
  du creux).
- **Fuite (controle en 4 points) - LIGNE CORRIGEE le 15/09 a 22h25 : sa premiere version n'etait pas etablie.**
  Les releves des runs 1 a 3 cherchaient `ROSTER_WORKSPACE=/tmp/roster-*` seul. Ils etaient AVEUGLES aux espaces
  `/tmp/berlioz-*` des ponts de test, et un orphelin leur a echappe : pid 280752, `bun claude-peers-mcp/server.ts`,
  parent /init, `ROSTER_WORKSPACE=/tmp/berlioz-panneau-dock` (marque lue par Claudette 2). Je ne l'ai vu que par
  son cwd, et je l'ai attribue a tort a ma session sur la foi de `CLAUDE_PID=3935`, qui s'herite jusqu'au moteur de
  test (`OLDPWD=/` et `PWD` recopiaient la sequence `cd` de mon script de run). Apparu pendant le run 2, dont le moteur
  a ete tue net par le watchdog, il a enregistre un FAUX PAIR (`rrr3iyyj`) sur le vrai reseau claude-peers, vu par
  Jarvis, puis a disparu seul.
  **Remesure au run 4**, motif elargi a `/tmp/*` et temoin pose expres (vu) : `verify:panneau` 69/0 et `verify:fil`
  24/24 ; 20 s apres chaque run, 0 processus portant un espace de test ; aucun serveur claude-peers portant un espace
  de test, ni avant ni apres ; PID de prod identiques (pont 217108, superviseur 217133, 9800 = 217141,
  9810 = 217145). Processus listes, tous identifies : les runs de Claudette 2 (cwd `berlioz-wt-accueil-design`,
  espace `/tmp/berlioz-captures/garni`), mes shells d'outil et boucles d'attente, et une fausse correspondance de mon
  propre script de recherche, dont le texte contient la chaine cherchee. Les « fuite 0 » des lots 5 et 6a ont pu etre
  mesures avec le motif etroit : NON ETABLI, carry-over porte par Jarvis.
- **Captures relues a l'oeil** : puce hachuree et creux bien separes dans la fiche ; ecran de pause avec
  approbation en attente (surface 14) ; creux sans mesure (Frontia, jamais demarre).
- **Non rejoues, hors filet** : `verify:ui` (exclu, voir plus haut), les specs visuelles (hors scripts npm).

**Regression ciblee de A sur main** (demande de Jarvis avant le deploy A + flotte ; `main` `7775eef` dans un worktree
temporaire DETACHE, car le worktree de A portait B non commite ; 15/09, 23:42-23:46). Liste arretee avec Jarvis sur les
surfaces que A change fonctionnellement, pas sur tout ce que grep touche. Chaque run est sous `flock`, en avant-plan,
avec la garde memoire ; le verrou est pris PAR RUN, heure de prise dans chaque journal. Espace de test lu dans le code
de chaque vecteur, jamais `~/AgentDesk`.
- `graphe` 34/0 (23:42:07) ; `verify:flotte` 32/0 (23:42:38) ; `verify:reglages` 48/0 (23:43:03) ; `reglages-hub`
  33/0 (23:45:16) ; `verify:jetons` 8/0 (23:45:34) ; onglet Moteur, ou vit le bloc Arret : `faux-verts-modele-quota`
  7/0 (23:45:45), `selecteur-modeles-ui` 8/0 (23:45:59) ; en plus : `verify:mcp` 22/0, `verify:pairs` 9/0.
- Non rejoues, sur decision : `droits-agent`, `connecteurs-agent-ui`, `plugins-skills-agent-ui` (autres onglets).
  Exclus : `verify:effort`, `verify:ui` (espace reel).
- Fuite : releve elargi `/tmp/*` 10 s apres chaque run, 0 porteur d'espace de test ; 0 processus dans le worktree
  temporaire, retire sans --force (5 captures non suivies ecrites par les runs DEPLACEES dans le scratchpad de la
  session). `selecteur-modeles-ui` declenche la sonde des modeles : dette « faux pairs » ci-dessus.
- Prod : pont 8790 absent a tous les releves de 23:42 a 23:46 ; cause donnee par Jarvis, Matteo a ferme l'app apres sa
  recette de l'accueil.

**Sous-lot B - barre d'etat. MERGE (PR #214, `main` `587d6d4`, go de Matteo le 16/09), non deploye. (Branche `feature/berlioz-onglet-agent-b`, dans le worktree
`berlioz-wt-onglet-agent-a` - le nom du dossier est celui de A -, base `main` `7775eef`, puis `main` `7361161` fusionne
dans la branche en `e722369`).**

Cadrage valide par Jarvis le 15/09 a 21h16 : plan, sous-agents et canal ne s'affichent que s'ils ont quelque chose a
dire (un plan mesure, au moins un sous-agent en cours, un canal, coupe compris) ; contexte et modele restent TOUJOURS,
creux compris, et gardent l'invariant « null n'est pas 0 » ; la cellule Tour est retiree, sa duree en direct vit dans
le fil (`ActiviteEnCours.tsx`, non touche). Source unique : `cellulesBarre` (`src/lib/barre-etat.mjs`), qui masque
d'abord puis applique `barre-non-mesure-comme-zero` : le levier ne fait reapparaitre aucune cellule.

Retraits, dits (regle 13) : `StatusBar` perd la prop `messages`, `useMaintenant` et le chronometre ; le test D2 du
chronometre part avec lui (plus d'appelant) ; « zero sous-agent s'ecrit 0 » et « arrete sans canal : en veille »
etaient des garanties d'AFFICHAGE, zero et l'absence se taisent desormais ; `.rk-cellule--tour` et
`.rk-cellule-direct` quittent `index.css` (plus de porteur).

Ce que la mesure a change avant le code : ma premiere prediction (« avant tout tour, la barre ne montre que contexte et
modele ») etait FAUSSE. La doublure (`sidecar/test/berlioz-child.mjs` l.79-142) emet sur tout `start` une salve puis
deux TodoWrite : le plan est MESURE des le demarrage. Le vecteur attend donc la cellule plan avant de lire les cles.

Leviers : `barre-masque-le-rempli` (NEUF) masque plan, sous-agents et canal meme remplis (unitaire B5, page temoin du
vecteur avec sa precondition positive dans le meme decor). `barre-non-mesure-comme-zero` : son temoin navigateur lisait
la cellule canal de Vigie, qui se tait desormais ; il est DEPLACE sur le modele, non mesure avant tout tour et toujours
affiche (un temoin laisse sur une cellule absente serait devenu aveugle).

Preuves du sous-lot B :
- **Reference sur la base, avant tout code** (`7775eef`, sous `flock`, 15/09 23:28-23:32) : `verify:barre-agent` 30/0,
  `verify:jetons` 8/0, `verify:berlioz:avant` 27 OK / 4 FAIL (plancher : DEFAUT-1 planning et fiche, surfaces 24 et 25).
- **Apres, sur la tete fusionnee `e722369`** (runs a port apres la fin du hold du deploy A + flotte, signalee par
  Jarvis a 23:55 ; un run a la fois, `flock`, avant-plan, garde memoire ; heure de PRISE du verrou) : tsc 0 ;
  `barre-etat.test.mjs` 8/8 (B1 a B5, C1, C2, D1) ; `verify:barre-agent` **33/0** (23:58:39, apres un rouge
  d'instrument, ci-dessous) ; `verify:jetons` 8/0 (23:59:21) ; `test:unit` **397/397** (23:59:55) ; `verify:berlioz`
  27 OK / 4 FAIL (00:00:41-00:03:56), memes rouges mot pour mot que la reference, 0 erreur console ; build 0
  (00:04:28). Toutes les predictions ecrites avant sont tenues (addendum pour la tete fusionnee compris).
- **Premier run de `verify:barre-agent` : 32 OK / 1 FAIL, ROUGE D'INSTRUMENT** (23:56:31). Le temoin
  `barre-non-mesure-comme-zero`, deplace sur le modele, jouait APRES les tours de la page A, sur le meme moteur et le
  meme agent : il lisait un modele deja MESURE (« claude-opus-4-1-20250805 »). La doublure ne rend son `result` porteur
  de `modelUsage` que sur un `send` (`berlioz-child.mjs` l.146 puis l.249-260) et `model_usage` n'est pose que la
  (`state.mjs` l.403-407) : « non mesure avant tout tour » valait pour la page A, pas pour la page temoin. Correctif
  (vecteur seul, `fe64412`) : la page temoin joue AVANT la page A ; sa precondition positive est le check « decor » de
  la page A, joue juste apres sans tour entre les deux.
- **Temoins, au rejeu** : `barre-non-mesure-comme-zero` rend le modele « 0 » sans creux ; `barre-masque-le-rempli`
  rend « contexte,modele » apres un tour, contexte mesure ; `cache-lu-cree-confondus` rend « 5,2 M » / « 5,2 M ».
  Chacun rougit sur SA garantie. 0 cellule tour sur 7 echantillons pendant un tour, la duree avance dans le fil.
- **Fuite** : releve elargi `/tmp/*` avant et 10 s apres chaque run, 12 releves. 0 porteur d'espace de test ; les
  processus comptes (3, ou 6 autour du build) sont tous identifies, mes shells d'outil, le lanceur, le releve et le tube
  `ugrep | tail` de mon propre appel. PID de prod identiques sur les 12 : pont 427052, 9800 427077, 9810 427081.
- **Capture relue a l'oeil** (`verify/captures/berlioz/apres/02-conversation-agent.png`) : Contexte et Modele en creux,
  puis Plan 5/9 ; ni tour, ni sous-agents, ni canal.
- Captures ecrites par les runs (`berlioz/avant` de la reference, `berlioz/apres`) : non versionnees dans B.

Dettes de B :
- **Le levier « voile » du check FOND 1w n'est PAS porte en B** : il demande une branche de sabotage dans le dock, hors
  de la barre. Reste en carry-over (voir la dette de A ci-dessus).

**Micro-fix avatar - un agent en pause porte le meme avatar sur toutes ses surfaces. MERGE (PR #215, `main` `5560ef1`), deploye le 16/09 a 00:48 avec B. (Branche
`fix/berlioz-avatar-ecran-pause`, worktree `berlioz-wt-onglet-agent-avatar`, base `main` `7361161`, puis `main`
`587d6d4` fusionne dans la branche en `cd2ebe2`).**

Perimetre tranche avec Jarvis le 16/09 entre 00:11 et 00:23, sur des faits corriges : ma premiere description situait
l'en-tete de fiche a `PanneauAgent.tsx` l.96, qui est la BANDE du dock ; l'en-tete est `AgentPane.tsx` l.170-173, et
`AgentPane.tsx` l.122 (`etatLigne`) ne porte que la transition. Corrige aupres de lui avant tout code (regle 13).

Le defaut, mesure (code lu sur `7361161`) : un endormi et un agent en file ont le statut brut STOPPED. Pour le MEME agent
en pause, la flotte dessinait l'avatar `pause` (filet plein, gris .7 ; `Flotte.tsx` l.208, `ETATS_PAUSE` de `flotte.mjs`
l.53) ; l'ecran d'etat (`states.tsx` l.174), l'en-tete de fiche (`AgentPane.tsx` l.170-173), la bande du dock
(`PanneauAgent.tsx` l.96) et la carte du graphe (`Graph.tsx` l.337 et l.393, cinquieme site trouve au code) dessinaient
`arrete` (tirets, gris .45). L'agent en file divergeait aussi (actif sur la flotte, tirets ailleurs).

Ce qui change : une regle, `src/lib/etat-avatar.mjs` (`etatAvatar(etatLigne)` : attente > `ETATS_PAUSE` -> pause >
actif), qui LIT `flotte.mjs` sans le modifier ; les cinq surfaces s'y branchent (la ligne de `Flotte.tsx` sur l'OK de
l'autre Jarvis, resultat identique). Dans le graphe, seul l'avatar change : le pip garde `data-etat="arrete"` (`graphe.verif`
B3) et la classe `rk-graphe-carte--arrete`. La transition d'`AgentPane` n'est pas touchee. L'etat `arrete` et ses tirets
quittent `AgentAvatar` (plus de porteur) ; `data-avatar-cadre` sert de porte aux vecteurs. Decisions de Jarvis, dites :
en file = actif (alignement strict sur la flotte deployee ; un traitement propre serait un choix design separe) ; erreur
= pause a l'avatar statique, distinguee par son libelle et sa puce.

Levier `avatar-pause-dessine-disponible` (un agent en pause se dessine actif), injecte PAR SURFACE : une surface qui ne
passerait pas par la regle resterait en pause sous le levier, et son temoin la verrait. Le nom annonce d'abord
(`avatar-pause-en-tirets`) a change avec le retrait des tirets, qui ne laissait plus de forme a remettre (valide par Jarvis).

Preuves du micro-fix :
- **Reference sur `7361161`, avant tout code** (sous `flock`, 16/09) : `verify:panneau` 70/0 (00:13:15), `verify:flotte`
  25 OK / 7 FAIL (00:14:39 ; les 7 vecteurs que l'accueil a declares a re-viser apres sa PR-B, plancher), `bascule-agents`
  10/0 (00:15:57), `test:unit` 397/397 (00:16:17), `verify:jetons` 8/0 (00:16:47), `graphe` 34/0 (00:20:50, avant
  l'edition du graphe).
- **Apres, sur `cd2ebe2`** (un run a la fois sous `flock`, avant-plan, garde memoire ; heure de PRISE du verrou) : tsc 0 ;
  `test:unit` **400/400** (00:30:27 ; +3 : table, lecture depuis l'agent, FALSIFICATION) ; `verify:panneau` **80/0**
  (00:26:33 ; +10, page E) ; `graphe` **36/0** (00:28:37 ; +2, B3b et son controle, pips inchanges) ; `verify:flotte` 25 OK
  / 7 FAIL (00:29:07), les MEMES 7 rouges mot pour mot que la reference ; `bascule-agents` 10/0 (00:29:43) ;
  `verify:jetons` 8/0 (00:30:57) ; `verify:barre-agent` 33/0 (00:31:09, B est dans la tete) ; build 0 (00:31:33).
- **Leviers vus rougir** : page E de `verify:panneau`, apres rechargement sous `avatar-pause-dessine-disponible`, l'ecran
  d'etat, l'en-tete de fiche, la ligne de flotte et la bande du dock de Frontia se lisent `solid / 1 / none` (honnete :
  `solid / 0.7 / grayscale(1)` sur les quatre ; controle positif, en-tete de Claudette vivante, `solid / 1 / none`).
  `graphe` sous `ROSTER_SABOTAGE=avatar-pause-dessine-disponible` (00:28:06, joue AVANT le run honnete pour ne pas
  laisser ses captures) : 35 OK / 1 FAIL, B3b seul (cm et vera `solid 1 none`), controle jarvis vert. Unitaire : la
  FALSIFICATION exige que le levier change le rendu que le test AVATAR attend.
- **Fuite** : 30 releves (`/tmp/*`, avant et +10 s de chaque run) ; 0 ligne de processus portant un espace de test
  (compte pris sur les lignes `pid=`, pas sur l'en-tete du releve, qui contient lui-meme le motif ; temoin : le motif
  trouve une ligne porteuse fabriquee) ; processus listes tous a moi (shells d'outil, lanceur, releve, tube du build).
  PID de prod identiques sur les 30 : pont 427052, 9800 427077, 9810 427081.
- **Captures relues a l'oeil** : ecran de pause de Frontia (`verify/captures/panneau/ecran-pause-non-mesure.png`,
  versionnee avec ce fix comme annonce en A) : avatar gris sous filet plein dans l'ecran et l'en-tete. Graphe clair :
  cm et vera ont l'avatar gris sous filet plein, le pip en carre creux et « EN PAUSE » ; le pip garde son nom interne
  `arrete` sans contradiction visible, pas de suite a donner.
- Ce que ce fix ne prouve pas : l'agent EN FILE (actif) n'est lu par aucun vecteur navigateur, unitaire seulement ; le
  rendu WebView2.

**Sous-lot C - contexte developpe, la vue facon /context. EN PR (branche `feature/berlioz-onglet-agent-c`, worktree
`berlioz-wt-onglet-agent-c`, base `main` `5560ef1` : la branche en part, donc aucun merge a faire).**

Cahier (ordre 2053, precise par Jarvis le 15/09 a 21h16, point 6) : le damier est remplace par la vue du CLI - barre
segmentee, une ligne par categorie, differees a part, depliables « Outils MCP », « Agents personnalises », « Fichiers
memoire » ; texture FIXE par categorie dans les remplissages de la charte, libelle toujours ecrit ; dans la BARRE les
petites categories sous « Autres », dans la LISTE toutes les lignes ; mesures reelles seulement.

**La forme du payload est MESUREE, pas supposee** : source de `getContextUsage` lue dans le binaire `claude` du SDK
0.3.215 (16/09). Les categories arrivent dans cet ordre, chacune si elle pese - System prompt, System tools, MCP tools,
MCP tools (deferred), System tools (deferred), Custom agents, Memory files, Skills, Messages, puis Autocompact buffer ou
Compact buffer, puis Free space ; les `isDeferred` sont exclues du total ET de la grille PAR LE SDK ; `color` est une cle
de theme du CLI (« promptBorder », « inactive »...), jamais une couleur affichable. NON mesure, et dit : les valeurs de
`agents[].source` et de `memoryFiles[].type`. La doublure passe a cette forme (elle inventait `#999999`, sans differees,
sans agents, sans tampon) et pose une categorie INCONNUE sur demande (`BERLIOZ_CHILD_CATEGORIE_INCONNUE`), pour qu'un
vecteur CHARGE le chemin du nom brut au lieu de le laisser a l'unitaire.

Table texture <-> categorie (fixe) : Messages encre ; System tools hachure ; Memory files hachure-orange ; MCP tools
orange ; Autocompact buffer et Compact buffer tiret (reserve, pas occupe) ; Free space libre ; toute autre, inconnue
comprise, cadre. **Seuil** `SEUIL_AUTRES` = 1 % de la fenetre : une categorie garde son segment si elle a une texture
propre ET pese au moins 1 % (a 440 px de barre, 4,4 px, le plus petit segment qui se lit ; 0,2 % ferait moins d'un
pixel) ; sa ligne garde sa texture dans la liste. Table et seuil a trancher par Matteo a la recette.

Leviers : `contexte-differes-comptes` et `contexte-categorie-inconnue-avalee` (neufs, injectes dans le selecteur pur
`vueContexte`) ; `contexte-detail-invente` et `cache-lu-cree-confondus` gardes. Retraits dits : `damierContexte`,
`CASES_DAMIER` et le test D1 quittent `barre-etat.mjs` ; les regles `.rk-damier` et `.rk-legende*` quittent `index.css`,
et le commentaire du hub des Reglages qui affirmait « `.rk-damier` existe deja » est corrige (regle 13).

Preuves du sous-lot C :
- **Reference : celle du micro-fix avatar, SANS re-run, parce que l'arbre le permet.** `git diff cd2ebe2 5560ef1` ne rend
  que `BACKLOG.md` et une capture : le code de la base de C est celui sur lequel la preuve de l'avatar a tourne, sous
  flock, le 16/09 - `verify:barre-agent` 33/0, `verify:jetons` 8/0, `test:unit` 400/400, build 0. Sur la base de C :
  unitaires purs du contexte et de la barre 14/14.
- **Apres, sur `7b6aba8`** (un run a la fois sous `flock`, avant-plan, garde memoire ; heure de PRISE du verrou) : tsc 0 ;
  `test:unit` **408/408** (00:53:03 ; 400 - 1 test D1 retire + 9 neufs) ; `verify:barre-agent` **44/0** (00:52:04, puis
  **44/0** a 00:58:46 sur l'arbre final) ; `verify:jetons` **8/0** (00:58:13) ; `verify:berlioz` 27 OK / 4 FAIL (00:53:34),
  memes rouges mot pour mot que le plancher ; build exit 0 (00:59:34).
- **UN ROUGE ATTRAPE PAR LE FILET, ET C'ETAIT LE MIEN** : `verify:jetons` 7 OK / 1 FAIL au premier passage (00:52:52) -
  « classes definies sans porteur : rk-detail-ligne, rk-detail-plus ». Ces deux regles portaient la rangee du damier et
  l'ancien bloc depliant ; ma reecriture ne les emploie plus. Retirees, rejeu 8/0, et les runs sensibles rejoues sur
  l'arbre final.
- **La barre est une mesure** : ecart maximal de 0,01 px sur 446 px entre la largeur de chaque segment et sa part de la
  fenetre.
- **Leviers vus rougir** (pages temoins du vecteur) : sous `contexte-differes-comptes`, « Autres » avale les differees
  (« Autres : System tools (deferred), MCP tools (deferred), Skills, System prompt, Nouvelle chose, Custom agents ») et
  elles prennent une part au lieu de « non compte » ; sous `contexte-categorie-inconnue-avalee`, la liste tombe a 11
  lignes et « Nouvelle chose » disparait. Les trois leviers d'avant rougissent toujours.
- **Fuite** : 18 releves (`/tmp/*`, avant et +10 s de chaque run), 0 ligne de processus portant un espace de test, temoin
  du motif pose ; PID de prod identiques sur les 18 (pont 468495, 9800 468520, 9810 468524). **Ecart dit** : le critere
  « cwd dans le worktree » du script pointait EN DUR sur le worktree du sous-lot A, donc il n'a pas couvert celui de C.
  Controle direct a 01:00:59 : un seul processus, mon propre shell d'outil (temoin positif : le filet le voit). Script
  corrige (`RELEVE_WORKTREE`).
- **Ce que C ne prouve pas** : le rendu WebView2 ; les valeurs de `agents[].source` et `memoryFiles[].type` ; le visuel
  lui-meme (table des textures et seuil), qui attend la recette de Matteo.

---

## 0-trigies. REFONTE DU FRONT SUR LA MAQUETTE V7 (2026-09-10) - CHANTIER OUVERT, LOTS 0 A 4 EN PRODUCTION (LOT 4 CLOS LE 15/09) ; LOT 5 GRAPHE EN PROD (recette validee 15/09, prod 3d07ce3) ; LOT 6 REGLAGES EN COURS (5 sous-PR, 6a hub) ; ORDRE ACCUEIL 2026-09-15-2106 : PR-A (compte, ciel, reglette) EN PROD 8d5b9c5, PR-B (ligne d'agent en pause, protocole allege decide par Matteo) EN REVUE ; LOT 7 A VENIR (bilan du 15/09, lots 5 et 6 en fin de chapitre)

> Spec de reference : `docs/CONCEPTION-refonte-front-v7.md` (decisions D1-D8, cadrage Matteo /
> Jarvis du 10/09 entre 21h05 et 21h15, amendement "mode nuit" a 21h22). Maquette epuree :
> `docs/conception/maquette-v7/` (16 fichiers, reference absolue `berlioz-home.html`).
> Huit lots, un lot = une branche, une PR, un deploiement. Ordre du lot 0 :
> `2026-09-10-2325-claudette-berlioz-refonte-v7-lot0-coquille`.

**Lot 0a - tokens, typographie, theme. LIVRE le 2026-09-10 (branche
`feature/berlioz-v7-lot0-coquille`).**

- **La palette de juillet est remplacee** (D1). Encre `#131316` / Papier `#e4e3df` / Feuille
  `#f3f2ef` / Vermillon `#f24405` laissent la place a Papier `#ECECE8` / Feuille `#F5F5F2` /
  Encre `#171614` / Orange `#FF4A00`, et a leur inversion sombre (`#0C0B0A` / `#171614` /
  `#EDEBE4`). Les **36** jetons `--rk-*` sont remappes ; aucun n'a disparu, cinq sont nes
  (`--rk-ink-rgb`, `--rk-hachure`, `--rk-hachure-orange`, `--rk-ombre`, `--rk-ombre-dure`).
  Le sens des surfaces est INVERSE au passage : le fond general est desormais la valeur la plus
  sombre et la carte la plus claire - une carte est surelevee, c'est ce sens-la qui donne du
  relief sans ombre.
- **Trois valeurs de la maquette ont ete assombries, avec leur mesure**, parce que la maquette est
  une page de demonstration et pas une interface a lire : son attenuation `opacity:.55` donne
  3,85:1 sur le papier, son orange en TEXTE 2,85:1, et son papier sur aplat d'orange 2,85:1 -
  tous sous le seuil AA de 4,5:1. Retenus : `--rk-dim #6A6966` (4,63:1), `--rk-accent-txt #BE3B06`
  (4,64:1), encre sur aplat d'orange (5,37:1). Meme arbitrage qu'en juillet, refait sur la palette
  neuve. `pnpm verify:contraste` : **0 texte sous le seuil sur les 8 surfaces**.
- **Les filets ont deux rangs, et c'est mesure sur la maquette.** V7 ne donne qu'une valeur de
  filet ; l'application en a besoin de deux (cadre vs separation interne d'un tableau). Le second
  rang reprend l'idiome de la maquette elle-meme, `rgba(var(--ink-rgb),.25)`
  (berlioz-home.html:508 et 585). En mode sombre l'opacite descend a .18 : a .25, l'encre CLAIRE
  passerait DEVANT le filet fort et la hierarchie s'inverserait.
- **Deux fontes, locales** : `@fontsource/space-mono` (latin + latin-ext, 400/700/400-italique) et
  `@fontsource/archivo-black` (latin). Berlioz doit s'ouvrir hors ligne ; la maquette, elle, tire
  ses fontes de Google Fonts. Vite les emet en assets hashes locaux (verifie sur `dist/`).
  Archivo Black ne porte que le display et n'a aucun consommateur avant le lot 0b.
- **Deux dependances retirees**, sur mesure : `@fontsource-variable/inter` et `lucide-react`,
  **0 import** dans `src/`, `verify/`, `sidecar/src/`, `index.html`. `shadcn` et `radix-ui`
  RESTENT : `shadcn` est importe par `src/index.css` ligne 3, `radix-ui` par 4 fichiers de
  `src/components/ui/`.
- **Le theme a une porte** (livrable central du lot). `src/lib/mode.ts` ne se contentait plus
  d'obeir a `prefers-color-scheme`, il le DISAIT : "la bascule dans l'application appartient a
  l'ecran Reglages globaux, qui n'existe pas encore". Il existe maintenant, dans la barre haute.
  Trois regles : un choix memorise gagne toujours ; sans choix, le systeme decide et continue de
  decider ; un seul mecanisme (la classe `dark`, pas de `data-theme` en parallele comme la
  maquette). Raccourci Alt+T, pose au niveau de l'application donc vivant meme sur l'ecran
  "moteur injoignable", qui n'a pas de barre haute.
- **Deux leviers de falsification neufs** (`theme-sans-memoire`, `theme-systeme-prime`) et un
  vecteur qui EXIGE qu'ils rougissent : `pnpm verify:theme`. Sans eux, un vecteur qui verifie
  "le clic change la couleur" resterait vert alors que le choix ne survit ni au rechargement ni a
  un changement de preference du poste - les deux seules garanties qui comptent, et les deux
  qu'une capture ne voit pas.
- **DEFAUT PREEXISTANT TROUVE ET CORRIGE EN PASSANT.** Sonde du 10/09 a 1024 de large (la largeur
  minimale que l'invariant de fenetre annonce supporter), sur `main` AVANT ce lot : la barre haute
  reclamait **1507 px pour 1024**, soit 483 px avales en silence par `overflow-hidden`. Le
  compteur d'agents et l'horloge etaient hors ecran, et personne ne l'avait vu parce que ca ne
  defile pas : ca disparait. La cellule du quota est desormais la seule a ceder (`min-w-0`), et
  elle cede sans jamais couper un chiffre - a l'etroit, la jauge et l'heure de reinitialisation
  s'effacent, le pourcentage reste entier. Debord a 1024 : **0 px**. La barre V7 du lot 0b regle
  le fond (jauges en carre compact).

**Ce que le lot 0a NE fait PAS, et ce n'est pas un oubli :**

- Les **47 hex en dur de `src/components/`** ne sont PAS resorbes, et ils ne doivent pas l'etre.
  Compte verifie : 25 dans `dashboard/ProjectDashboard.tsx` (couleurs de LANGAGE, palette linguist
  de GitHub) et 22 dans `roster/icones-provider.tsx` (couleurs de MARQUE des logos, plus des hex
  cites en commentaire). Aucun n'est du chrome, et le design system V7 tranche le cas section 2.3 :
  "les visuels generes sont des images, pas du chrome : intouches". Les remapper rendrait les
  segments de langage indiscernables. Ce qui A ete corrige, c'est le seul vrai defaut du lot :
  six commentaires de `icones-provider.tsx` citaient `#1b1b1e` comme le panneau sombre pour
  justifier le passage des logos quasi-noirs en `currentColor` ; le comportement reste juste, sa
  justification devenait fausse - elle cite maintenant `#171614`.
- Le **rendu du "non mesure"** passe sur la hachure du systeme (`--rk-hachure`) mais la carte a
  ombre dure, les boutons V7, la jauge hachuree, l'avatar V7, l'horloge et le ciel sont au lot 0b.
  Les jetons `--rk-ombre` / `--rk-ombre-dure` sont poses SANS consommateur : la regle
  `box-shadow: none !important` de `@layer base` tient toujours, et c'est le lot 0b qui l'ouvre en
  meme temps qu'il pose la premiere ombre. Un jeton sans consommateur n'est pas une garantie.

**Rouges preexistants de `verify:berlioz`, mesures sur main AVANT ce lot** (28 OK / 4 FAIL / 24
surfaces capturees, 10/09 23h30) : `DEFAUT-1 planning`, `DEFAUT-1 fiche`, `24-ordre-clos`,
`25-backlog-chantier`. Les deux derniers sont des vecteurs MORTS - ils cliquent "Reindexation" et
remplissent "Titre du chantier", deux portes que le Lot D du 26/08 a retirees du bureau. Ils
relevent du sweep des vecteurs morts (P0 du carry-over du 10/09), que la spec §6 met hors chantier.
**Ce lot n'a pas le droit d'en ajouter un cinquieme**, et c'est ce que la comparaison avant/apres
mesure.

**DEUX DEFAUTS DU HARNAIS, TROUVES ET FERMES PENDANT CE LOT** (hors perimetre, mais le premier
rendait la verification de N'IMPORTE QUEL lot ininterpretable).

1. **`verify:berlioz` s'arretait avant de conclure 7 fois sur 10**, sur main comme sur la branche
   (`Error: dev-bridge injoignable`, 2 assertions rendues sur 30). Cause : `attendreWs()` attend que
   le pont IMPRIME une ligne contenant `ws://`, or `dev-bridge.mjs` appelle `serveur.listen()`
   ligne 166 et imprime ligne 209 - `listen()` est asynchrone, la ligne sort avant que la socket
   accepte. Temoin vert sur l'EXISTENCE d'une ligne, muet sur l'ABOUTISSEMENT du bind. Trois
   hypotheses ecartees par la mesure avant celle-la : orphelin qui squatte le port (le port est
   rendu immediatement), `localhost` en `::1` (ne resout qu'en 127.0.0.1 ici), daemons MCP fuites
   (port unique par tour : sans effet). Remede : une sonde de connexion TCP reelle apres
   `attendreWs`. **Mesure apres : 0 echec sur 10.**
2. **Chaque pont de test laissait fuir trois daemons** (`qmd mcp --http`, `mcp-proxy`, `mcpvault`),
   31 orphelins apres dix montages, dont une dizaine de `mcpvault` relisant le vault entier. Un pont
   de test tourne avec une DOUBLURE d'enfant et n'appelle aucun serveur MCP : ces daemons ne
   servaient rien. Le pont les pointe desormais vers un chemin inexistant (le superviseur degrade
   gracieusement par conception) ; un vecteur qui en aurait besoin passe son `ROSTER_QMD_BIN`.

**Lot 0b-1 - barre haute V7, composants de base, micro-lot moteur. LIVRE le
2026-09-11 (branche `feature/berlioz-v7-lot0b-barre-haute-rideau`), MERGE (PR #180,
main `28fcbcc`) ET DEPLOYE le 11/09 a 01h59.** Le RIDEAU est
coupe en lot 0b-2 : profils de risque distincts (presentation d'un cote, chemin de
demarrage et moteur de l'autre), decoupe pre-autorisee dans l'ordre.

- **EN TETE, LE RESIDU DU 0a.** Les deux rouges `DEFAUT-1 planning` et `DEFAUT-1 fiche`
  de `verify:berlioz` sont des assertions PRODUIT qui echouent sur `main`, mesurees le
  10/09 a 23h30 sur `098eb7c`. Elles sont **PRE-EXISTANTES** et **NON DIAGNOSTIQUEES**,
  et **distinctes** des deux vecteurs MORTS (`24-ordre-clos`, `25-backlog-chantier`,
  qui cliquent des portes retirees par le Lot D du 26/08). Personne n'a encore cherche
  pourquoi une carte d'ordre sans projet ne porte pas sa mention "non rattache".
- **La barre haute est V7** : marque et logotype en composant UNIQUE (`MarqueBerlioz`,
  le SVG de la maquette pose en asset - premier consommateur d'Archivo Black, posee
  sans lecteur au 0a), cinq onglets a plein d'encre et badge orange, interrupteur de
  theme conserve, deux jauges hachurees a quatre etats, compteur de flotte, horloge.
  Hauteur 52 -> **72 px** (design system 5.1 ; sous 72 px la plaque de 40 px touchait
  les deux filets). Portes INCHANGEES : `data-surface="barre-haute"`, les cinq libelles
  francais, `data-action="basculer-theme"`.
- **UN DEFAUT DE MISE EN PAGE TROUVE PAR LA CAPTURE, PAS PAR UNE ASSERTION.** Premiere
  version : le seuil de bascule vers la forme compacte etait pose a 300 px de cellule -
  une valeur juste pour UNE jauge, alors qu'il en gouverne DEUX. Deux jauges en forme
  pleine reclament **453 px** quand la barre n'en laisse que **438 a 1440** : le "%" de
  la jauge Semaine etait **TRANCHE**. Le vecteur, lui, etait vert : il mesurait les
  nombres contre la BARRE, alors que ce qui les ecrete est une cellule intermediaire en
  `overflow: hidden`. Un cadre de mesure mal choisi rend un vert honnete et aveugle.
  Trois corrections : la sonde mesure contre **l'ancetre qui coupe** ; les jauges ne se
  compriment plus (sans quoi flex les ecrase et leurs enfants debordent sur la voisine,
  ce qui rend la coupe invisible a la mesure) ; les libelles de barre passent a ceux de
  la MAQUETTE ("5 H", "Semaine") au lieu de ceux du moteur ("Quota 5 h", "Quota
  semaine"), ce qui ramene le besoin a **366 px** et rend **72 px de marge a 1440**.
  Le nom du moteur n'est pas perdu : il ouvre l'infobulle de chaque jauge, mot pour mot,
  et le vecteur l'exige.
- **Une marge, pas un effleurement.** Le vecteur n'exige plus seulement "rien n'est
  coupe" mais **24 px de marge minimum** entre la forme choisie et la place disponible.
  C'est ce qui manquait : la forme pleine tenait a 15 px pres, donc le moindre element
  ajoute a la barre - un badge de decision qui apparait - la faisait ecreter en silence.
- **La hachure porte desormais DEUX sens, et c'est un arbitrage.** V7 remplit sa jauge
  de quota avec `--hatch` (design system 2.2) ; l'application avait reserve la hachure
  au NON MESURE et l'ecrivait "une texture qu'aucune valeur reelle ne porte jamais". Les
  deux ne tiennent pas ensemble. La distinction passe donc a la **FORME** : une jauge
  mesuree a un NIVEAU et un CHIFFRE, le creux `NonMesure` n'en a jamais. Les deux
  justifications devenues fausses (`NonMesure.tsx`, `index.css`) sont **corrigees**, pas
  laissees en place. Alternative ecartee sur mesure : remplir en `--rk-hachure-orange`,
  2,85:1 sur le papier, sous le seuil de 3:1 de WCAG 1.4.11 pour un graphique porteur
  d'information. **A re-arbitrer par Matteo a la recette.**
- **L'AVATAR V7 N'ETAIT PAS A PORTER : IL EST DEJA LA.** L'ordre demandait un port TS de
  `berlioz-avatars.js` en remplacement de `src/lib/agentAvatar.ts`. Comparaison des deux
  fichiers : **meme generateur**, deja porte le 26/07 - meme FNV-1a, meme mulberry32,
  memes 7 palettes aux memes hexadecimaux, memes 6 familles au code identique. Seule
  divergence : la maquette ne tire que dans 5 familles (`small: true`), ce qui **change
  3 avatars sur 7** des slugs reels (vigie `trame`->`arcs`, frontia `arcs`->`pave`, vera
  `trame`->`arcs`) et romprait exactement la propriete que l'ordre demande de tenir,
  "meme graine = meme image". Generateur INTOUCHE ; ce que le lot apporte est le cadre
  V7 et le vocabulaire d'etat du canva (arrete = TIRETS + gris, meme signe que le chip).
- **Composants de base, chacun avec son consommateur** (aucun n'est livre sans) :
  `.rk-carte` + `.rk-ombre-dure` (l'ecran "moteur injoignable" de `states.tsx`) - c'est
  ce qui **leve** `box-shadow: none !important`, en opt-in nominatif et sans descendre
  aux enfants, sinon les anneaux de focus de shadcn reviendraient dans chaque carte ;
  `ChipEtat` et son langage 1l a neuf etats (l'en-tete du panneau agent) - il emporte le
  verrou d'exhaustivite typé qui vivait dans `AgentPane`, et le RESSERRE (9 etats au lieu
  de 5) ; boutons aux metriques V7 (11 px gras, .14em, 10x22) ; `MarqueBerlioz` ;
  `Horloge` extraite pour que le rideau du 0b-2 partage la MEME heure que la barre.
  `--rk-hachure-orange`, pose sans lecteur au 0a, trouve le sien : le chip "quota atteint".
- **Ecarts nommes a la maquette** (D7, ce sont des decisions) : le compteur de flotte
  reste en ENCRE et garde son denominateur ("0/2 actifs") la ou V7 ecrit "2 ACTIFS" en
  orange - la regle de juillet reserve l'orange a ce sur quoi on peut agir, et "2" seul
  ne dit pas la meme chose selon qu'il y a 4 agents ou 12. La marque garde son papier
  CLAIR en mode sombre : c'est une image a palette fixe, pas du chrome (design system 2.3).

**MICRO-LOT MOTEUR : DEUX DEFAUTS, PAS UN. L'ordre les confondait.**

1. **`quota.observed` n'etait jamais rejoue.** Le superviseur ne l'emet qu'au CHANGEMENT
   de la vue (`aChange`, usage-oauth.mjs) ; le backlog du pont est a USAGE UNIQUE. Un
   client arrive apres l'emission - une connexion ephemere de decor, un rechargement de
   webview - n'en voit donc jamais un seul et affiche "non mesure" alors que le moteur a
   la mesure. Le pont retient desormais la DERNIERE vue et la rejoue a CHAQUE connexion,
   comme il le fait deja pour `supervisor.ready` et `poste.journal`. Vecteur
   `sidecar/test-quota-rejeu.mjs` (deux connexions : la premiere CONSOMME le backlog,
   la seconde juge), levier `ROSTER_SABOTAGE=quota-non-rejoue`.
2. **Ce n'etait PAS la cause de l'intermittence de `18-donnees-mesurees`**, et le
   correctif ci-dessus ne l'a pas fermee. Cause reelle, trouvee en sondant l'appel a
   l'identique : l'endpoint usage OAuth repond **429**. Il **rate-limite**, et il est
   partage par tous les runs, tous les vecteurs, et le Berlioz de production - meme
   jeton. La premiere mesure du superviseur echoue donc souvent, `usage-oauth` degrade
   honnetement vers "non mesure" (il n'invente rien), et le premier SUCCES n'arrive
   qu'au poll suivant : mesure directe, **echec a 190 ms, succes a 56,7 s**, quand le
   vecteur passe sur cette surface bien avant la 60e seconde.
   Deuxieme consequence, que personne n'avait relevee : la capture portait le quota
   REEL, donc un pourcentage **different a chaque execution** - un jeu "avant" et un jeu
   "apres" n'etaient pas comparables sur cette surface, alors que c'est precisement ce
   que la refonte demande a chaque lot. `berlioz-surfaces.verif.mjs` passe donc par le
   seam `BERLIOZ_USAGE_FIXTURE` : le chemin de rendu reste le meme, c'est la reponse
   HTTP qui est doublee, et aucun vecteur n'appelle plus un service exterieur qu'il ne
   controle pas avec le jeton reel de Matteo.

**RESTE OUVERT, POUR MATTEO** : le premier essai de mesure echouant souvent (429),
Berlioz affiche "non mesure" **jusqu'a 60 s a l'ouverture** alors que la mesure est
disponible en ~300 ms quand l'allowance est libre. Un retry court avec backoff
fermerait ca. Non fait ici : c'est du moteur, hors des livrables du lot, et un retry
sur un endpoint qui rate-limite se concoit, il ne s'improvise pas.

**Preuves du lot 0b-1** : `verify:berlioz` **28 OK / 4 FAIL**, MEMES noms que la
reference prise sur `main` (`dc1c3db`) avant la premiere ligne - zero nouveau rouge ;
`verify:barre` (30 assertions, neuf) VERT levier compris ; `verify:theme` VERT ;
`verify:contraste` **0 texte sous le seuil** sur 8 surfaces ; `test:unit` **293 pass**.

**Lot 0b-2 - rideau de chargement. LIVRE le 2026-09-11 (branche
`feature/berlioz-v7-lot0b2-rideau`, PR non mergee).** La piste 05 de la maquette,
pilotee par les FAITS du moteur et jamais par sa minuterie (decision D6).

- **Quatre etapes, quatre faits.** CONNEXION = le transport s'est ouvert
  (`agentHost.start()` resolu) ; SYSTEME = `supervisor.ready` ; AGENTS = l'inventaire
  est charge (fin de loadLists, l'instant ou l'application devient utilisable) ; PRET =
  le premier VERDICT du moteur sur le quota (`quota.observed`, ou un `quota.get` qui
  porte deja une mesure), ou un delai DECLARE de 2 s. Un fait posterieur prouve les
  anterieurs. Chaque chiffre de l'horloge geante se fige quand son etape est franchie :
  un chiffre qui roule est une etape qui attend. Derivation pure dans
  `src/lib/rideau.mjs` (14 tests), composant `RideauChargement.tsx`, jalons dans le hook
  `useRoster` mais HORS du reducteur, que la spec §2 fige.
- **L'echec ne se declare pas plus facilement que PRET.** Il faut que le transport
  RENONCE (`start()` rejete) ou qu'il TOMBE apres s'etre ouvert ; un `host.down` seul
  ne suffit pas. Trouve en chemin, et c'est le point le plus important du lot : au
  reveil de WSL, chaque tentative de connexion ratee emet un `host.down` "transport
  ferme" (l'onclose de `#connecterWs` appelle `failPending` meme sur une socket jamais
  ouverte) pendant que le transport continue de retenter. La premiere version du rideau
  peignait l'echec sur n'importe quel `host.down` : elle l'aurait fait tomber a chaque
  demarrage a froid, donc chaque matin, WSL etant arrete a 02:00. Aucun vecteur
  navigateur ne pouvait le voir, puisqu'en navigateur il n'y a pas de backoff : c'est la
  lecture du transport, en remontant un rouge d'une autre nature, qui l'a montre. Tenu
  par deux tests purs (R13, R14) ; le chemin natif lui-meme reste NON MESURE.
- **Sans moteur, le rideau se leve sur l'ecran "moteur injoignable"** de `states.tsx`,
  qui porte la raison mot pour mot. Aucun ecran d'echec de plus.
- **Levier `rideau-moteur-muet`** : le rideau reprend la minuterie 4 x 750 ms de la
  maquette. Sous lui, `verify:rideau` voit PRET peint sans moteur (F1) et sans
  `supervisor.ready` (F2) : les deux temoins "jamais PRET" savent rougir. 13 tests purs
  sur 14 rougissent aussi ; le 14e juge la forme, que le levier ne touche pas.
- **Mouvement** : les chiffres qui roulent, le deux-points qui clignote et le vol
  s'arretent sous `prefers-reduced-motion` ET quand la fenetre est cachee
  (`visibilitychange`), mesures dans le vecteur des deux cotes (M1 a M3).
- **Ecarts nommes a la maquette** : les etapes en attente passent de .35 d'opacite
  (2,92:1) a l'attenue du rideau (5,36:1 en clair, 5,41:1 en sombre) ; chaque etape
  porte une puce pleine ou creuse, la couleur n'etant jamais seule ; "SYSTEME" prend
  son accent ; l'etape qui tombe est un aplat orange (5,37:1) ; le voile reste sombre
  dans les deux modes (design system 2.3). L'horloge vole vers la BARRE HAUTE et pas
  vers le ciel, qui arrive au lot 1 : la fonte change a l'atterrissage (Archivo Black
  vers Space Mono), par une coupe franche. A reprendre quand la cible sera l'horloge du
  ciel.
- **L'ombre de texte est ouverte** (`.rk-ombre-texte-dure`) pour son seul
  consommateur, comme `index.css` l'annoncait depuis le lot 0b-1.
- **RESIDU DU 0b-1 FERME.** `ECHEC-18-donnees-mesurees.png`, arrive dans #180 a cote
  d'un 18 vert, montrait la barre avec le quota NON MESURE : l'etat d'avant la fixture,
  donc un run intermediaire. Cause : `berlioz-surfaces` ecrivait les `ECHEC-*` et ne les
  effacait jamais. Ils sont desormais retires au debut de chaque run, et ECHEC-18 quitte
  le depot par ce seul correctif.

**OUVERT, A DISPATCHER - micro-lot moteur : retry court avec backoff sur le premier
appel usage (429).** Non fait : hors lot, decision Jarvis du 11/09. Mesure du 11/09 :
echec 429 a 190 ms, succes au poll suivant a 56,7 s. Le rideau ne l'attend pas : un
echec de premiere mesure emet quand meme `quota.observed` (mesure dans `verify:rideau`,
R2), le rideau passe PRET dessus, et c'est la jauge qui dit "non mesure" jusqu'au poll
suivant - c'est elle que le retry fermerait.

**OUVERT - defaut du transport en mode navigateur : la raison precise est ecrasee.**
Sans moteur, `start()` rejette avec "moteur injoignable (ws://...). En dev : node
sidecar/src/dev-bridge.mjs", puis l'onclose qui suit emet "transport ferme", qui
l'ecrase dans l'etat. La carte porte donc "transport ferme" ; c'etait deja le cas sur
main avant le lot 0b-1 (`verify/captures/berlioz/avant/16-moteur-injoignable.png`). En
natif, la raison finale est la precise, emise apres le backoff. Hors lot : spec §2, le
transport ne bouge pas pendant la refonte.

**TRANCHE PAR JARVIS LE 11/09 - captures qu'aucun run ne reecrit plus : on les GARDE.**
`08-assistant-canal.png` (01/08, surface retiree le 28/08), `24-ordre-clos.png` et
`25-backlog-chantier.png` (02/08, vecteurs morts) restent dans
`verify/captures/berlioz/apres/` jusqu'au sweep des vecteurs morts, qui les traitera avec
leurs vecteurs. D'ici la, elles se lisent comme des surfaces capturees par le jeu alors
qu'aucun run ne les reecrit : a savoir en relisant le dossier. Le correctif du 0b-2 ne
retire que les `ECHEC-*`.

**CE QUE LE RIDEAU NE VOIT PAS - deux cas autour de `loadLists`**, defauts anterieurs,
nommes ici, non corriges (lus dans le code le 11/09 : `src/hooks/useRoster.ts`
l.320-345 et l.1056-1117, `src/lib/agentHost.ts` l.1301-1317) :
- (a) `agent.list` rend une ERREUR : le repli `safe` de `loadLists` la change en liste
  vide, l'action `lists` pose quand meme `phase: "ready"`, AGENTS se franchit, et la
  fenetre ouvre sur "Creez votre premier agent".
- (b) une requete de `loadLists` ne REPOND JAMAIS : `agentHost.request` range sa promesse
  sans aucune minuterie, `lists` n'est jamais emise, et le rideau reste sur AGENTS, voile
  opaque. Pas une regression du rideau (arbitrage Jarvis du 11/09) : `phase: "ready"`
  n'est posee que par `lists`, donc sans rideau la fenetre restait de meme hors de
  `ready`.

**OUVERT - deux captures du jeu ne sont pas reproductibles, par construction du decor
(mesure du 11/09).** Tant que ce n'est pas corrige, un diff sur ces deux captures ne dit
rien d'un lot.
- `07-canaux` : le canal du decor porte un jeton factice, et le connecteur always-on appelle
  le VRAI `api.telegram.org` (`sidecar/src/telegram/api.mjs`). La puce dit "tg:veille" ou
  "tg:veille (rompu)" selon qu'un echec est deja compte au moment de la capture (2 178
  pixels de difference, la puce seule). Seam existant que le vecteur ne pose pas :
  `ROSTER_TG_TRANSPORT`.
- `11-vue-mobile` : la capture court contre les reponses asynchrones du panneau. Sur main
  elle a ete prise avant elles ("Lecture de l'etat...", "Mesure du reseau...") ; au run
  final du 0b-2, apres, avec l'adresse tailnet REELLE du poste et un horodatage a l'heure
  REELLE ("Non mesure a 08:35:26"). Au premier run du meme lot, elle etait identique a
  main. Le fichier a aussi change aux deux lots precedents ; je ne les ai pas relus image
  par image.
Meme famille que le quota du 0b-1 : un vecteur qui lit l'environnement reel.

**Preuves du lot 0b-2** (run final du 11/09, sur le code definitif et un arbre immobile) :
`verify:rideau` **42 assertions VERTES**, leviers compris - sous `rideau-moteur-muet`, PRET
est peint sans moteur et sans `supervisor.ready` ; `src/lib/rideau.test.mjs` **14/14**, et
**13 rouges sur 14** sous levier ; `verify:berlioz` **28 OK / 4 FAIL**, MEMES noms que la
reference (`DEFAUT-1 planning`, `DEFAUT-1 fiche`, `24-ordre-clos`, `25-backlog-chantier`),
zero nouveau rouge ; `verify:theme` et `verify:barre` VERTS ; `verify:contraste` **0 texte
sous le seuil** sur 8 surfaces ; `test:unit` **309 pass** (295 + 14) ; gate `verify-web`
(typecheck, build) VERTE. Captures : **19 des 21** captures du jeu apres sont identiques a
l'octet a celles de main ; `07-canaux` et `11-vue-mobile` changent pour les raisons de
harnais ci-dessus.

**Preuves du lot 1a** (run final du 11/09, sur le code definitif et un arbre immobile). Le systeme
a coupe la suite, faute de memoire, pendant `verify:berlioz` : relance seul, sur le meme arbre. Le
check de "Boite →" a ete ajoute ensuite a `verify:ciel`, relance seul (un fichier de verification,
aucun code de l'application). `verify:ciel` (neuf) **38 assertions VERTES**, temoins compris - sous
`ciel-toujours-jour`, 23 h rend un ciel de jour, et les chiffres contre la bande la plus claire du
jour, SANS contour, sortent a 1,74:1 ; `src/lib/ciel.test.mjs` **6/6**, et C1 **rouge** sous levier
(les cinq autres jugent la forme et les contrastes des palettes) ; `verify:rideau` **46 assertions
VERTES** (42 + R3 : avec un agent, le vol vise la grande horloge du ciel, echelle 0,542, contre
0,071 vers la barre sans agent) ; `verify:berlioz` **28 OK / 4 FAIL**, MEMES noms que la reference
(`DEFAUT-1 planning`, `DEFAUT-1 fiche`, `24-ordre-clos`, `25-backlog-chantier`), zero nouveau
rouge ; `verify:theme` (22) et `verify:barre` (38) VERTS ; `verify:contraste` **0 texte sous le
seuil** sur 8 surfaces, dont 2 textes de l'horloge du ciel ecartes nommement (juges par
`verify:ciel`) ; vecteur du tableau de bord **16/16** ; `test:unit` **320 pass** (309 + 6 ciel +
5 tableau de bord) ; gate `verify-web` (typecheck, build) VERTE. Contraste de l'horloge contre son
contour : 13,49 / 12,48 / 15,95 / 19,23:1 (aube, jour, crepuscule, nuit), deux-points 4,35 / 3,70
/ 5,37 / 6,23:1. Captures : **12 des 21** du jeu apres identiques a l'octet a celles de main ; des
9 qui changent, 8 montrent le ciel (01, 19, 26 : l'accueil ; 02, 02b, 04, 14, 18 : l'accueil sous
le voile d'un panneau) et `11-vue-mobile` change pour sa raison connue (heure reelle). Relues une a
une.

**OUVERT - ce que le lot 1a laisse, nomme.**
- Les captures du rideau portent l'HEURE REELLE : `verify/captures/rideau/apres/` change a chaque
  run (6 sur 7 au run final ; 01 et 04 relues contre main, seule l'heure differe, 08:29 contre
  09:22). Le vecteur n'epingle pas l'horloge, a dessein : il mesure le vrai demarrage. Meme famille
  que `07-canaux` et `11-vue-mobile` : un diff sur ces captures ne dit rien d'un lot sans les relire.
- A 1024 x 700, la liste des mails (zone defilante de 92 px) coupe sa seconde ligne au ras du bord
  de la carte ; a 1440 x 900 (138 px), la troisieme est coupee de meme. C'est le signal ordinaire
  d'une zone qui defile, mais la coupe tombe sur le texte : a reprendre si la recette le juge
  illisible.
- NON MESURE : le rendu dans WebView2 (masques SVG en data-URI, ombre de texte a neuf couches,
  derive des nuages) ; la ville REELLE sur le poste de Matteo (`Intl` cote WebView2 lit le fuseau
  de Windows ; teste sous node sur cinq fuseaux) ; "Boite →" par `openUrl` de Tauri (seul le repli
  navigateur est mesure) ; le reveil de WSL sous le ciel ; le budget de rendu des nuages, mesure au
  lot 1c avec la flotte.

**Preuves du lot 1b** (run final du 11/09, sur le code definitif et un arbre immobile ; seul le
check de place de `verify:accord` a ete corrige entre deux runs, un fichier de verification) :
`verify:accord` (neuf) **27 assertions VERTES**, temoins compris - sous `pourquoi-invente`, une ligne
de plan s'ecrit sans plan mesure et la comparaison au moteur diverge ; sous
`accord-issue-toujours-autorise`, un refus pose hors du bandeau s'efface en "Autorise" ;
`verify:repos` (neuf) **17 VERTES**, temoin compris (sous `repos-non-mesure-silencieux`, l'agent sans
journal passe parmi les silencieux) ; `src/lib/accord.test.mjs` **6/6** (A2 et A5 rouges sous leurs
leviers), `src/lib/repos.test.mjs` **4/4** (R3 rouge sous levier) ; `verify:rideau` 46,
`verify:theme` 22, `verify:barre` 38 VERTS ; `verify:contraste` **0 texte sous le seuil** sur 8
surfaces, bandeau d'accord compris ; `verify:ciel` 38, vecteur du tableau de bord 16,
`verify:arbitrages` 25 et `verify:reponse` 20 VERTS ; `verify:berlioz` **28 OK / 4 FAIL**, MEMES noms
que la reference, zero nouveau rouge ; `test:unit` **330 pass** (320 + 6 accord + 4 repos) ; gate
`verify-web` (typecheck, build) VERTE. Captures : des 21 du jeu apres, les 9 qui changent sont les
memes qu'au 1a - 01, 19, 26 (l'accueil : bandeau, charniere) ; 02, 02b, 04, 14, 18 (l'accueil sous
le voile d'un panneau : tout le changement dans x < 320 et y >= 340, mesure au pixel contre main) ;
`11-vue-mobile` (heure reelle). En 01, "expire dans 1146 h" : l'horloge du vecteur est epinglee au
26/07, la demande est semee a l'heure reelle ; en production l'ecart ne depasse pas 24 h.

**OUVERT - ce que le lot 1b laisse, nomme.**
- **Bandeau d'accord sans producteur vivant depuis Y2-reel** (`97dbc53`, PR #44, decision Matteo du
  19/08 : `permissionMode: auto`, "plus aucune permission d'outil ne remonte a une decision
  humaine", `docs/SUCCESSIONS.md` l.149-175). Le gate canUseTool n'y est pas appele (mesure du
  20/07, `sidecar/src/agent-child.mjs` l.529) et le push de `supervisor.mjs` l.740 relaie sans
  creer : seul `approval.seed` (vecteurs) remplit la file. **DECISION Matteo (11/09 11h05, Telegram) :
  dormant par choix, pas une dette.** Le bandeau reste construit et verifie sur decor, pret le jour ou
  la facon de travailler change et qu'un producteur revient. Rien a faire.
- "Autorisation permanente voisine" (spec V7 §3) : aucune source depuis le retrait des regles
  durables (PR #126, 04/09, temoin G2). Rien ne s'affiche.
- **Le pont de dev est mono-client, et une connexion ephemere rend la page sourde** : a sa
  fermeture, `client` n'est pas rendu a la connexion precedente (`sidecar/src/dev-bridge.mjs`
  l.78-79 et l.184-197, lu le 11/09) ; evenements et reponses partent dans le backlog. Tout vecteur
  qui appelle `rpc` pendant qu'une page est ouverte l'aveugle pour la suite, sans erreur.
  `verify/accord.verif.mjs` pose donc ses demandes par la socket de la page.
- **`verify:filtres` rougit C2 et C3 (planning du bureau), ANTERIEUREMENT aux lots 1a et 1b** :
  rejoue le 11/09 sur main `089c7ef` et sur `37dbbae` (worktree temporaire annonce a Jarvis,
  retire), 14 OK / 2 FAIL a l'identique. Ce vecteur n'etait dans aucune suite de regression des
  lots V7. Piste, lue sur les captures et non prouvee : C2 cherche le marqueur `[data-arbitrages-de]`
  des LIGNES D'AGENT du planning matriciel (la capture commitee sur main le montre, "2 arbitrages ·
  bloque"), et le planning actuel en 4 colonnes (Lot D, 26/08) n'a plus de lignes d'agent. Vecteur a
  reprendre au sweep des vecteurs morts (carry-over P0 du 10/09).
- **ET C1 EST VERT POUR LA MAUVAISE RAISON - donc les TROIS partent au sweep, pas seulement C2 et
  C3** (mesure du 12/09, en preparant le lot 3c). Son libelle dit "l'agent sans ordre a sa LIGNE sur
  le planning du bureau". Or il n'y a plus de lignes d'agent, et une sonde pure sur
  `deriverColonnes` montre qu'un agent sans aucun ordre ni chantier reste dans les lignes derivees
  mais ne produit ZERO carte. Il ne devrait donc rien y avoir a trouver. Ce qui le rend vert : le
  decor pose DEUX arbitrages en attente pour cet agent (`surfaces-filtrantes` l.113-127,
  `magasin.poser({ agent: "sans-ordre" })`), et un arbitrage cree une carte en Bloquee qui porte le
  BADGE de l'agent, donc son NOM ; or l'agent s'appelle litteralement "Sans ordre" (l.333) et C1 se
  contente de `/Sans ordre/i.test(innerText)` sur toute la surface (l.372). Il passe donc parce que
  l'agent a un ARBITRAGE - exactement ce que C2 pretend tester a cote, et qui rougit sur une porte
  supprimee. **Un rouge s'annonce, un vert non** : C1 aurait survecu au sweep en pretendant verifier
  une notion qui n'existe plus. Consequence pratique pour toute regression : ne pas compter sur
  `verify:filtres` pour couvrir le planning - son temoin (C3) est rouge, donc le rouge de C2 n'est
  meme pas interpretable.
- A 1024 x 700 avec un accord et des arbitrages, la charniere defile et les arbitrages sont reduits
  a leur legende au-dessus du registre : compromis voulu (la flotte reste), a juger en recette.
- NON MESURE : WebView2 (transitions en crans, defilement de la charniere) ; le vrai chemin
  telephone d'une decision (le vecteur la pose par la socket de la page, `by: mobile`) ; la
  relecture des rituels a l'echeance d'une automatisation ; les lignes "plan", "derniers outils" et
  "telephone" du bloc a l'ecran (absentes du decor, verifiees sous node : A1, A4).

**Preuves du lot 1c** (run final du 11/09, sur le code definitif et un arbre immobile ; la suite a ete
relancee en entier apres le correctif des traits d'un agent arrete) : `verify:flotte` (neuf) **25
assertions VERTES**, temoin compris - sous `flotte-arret-muet`, un agent arrete est dessine au repos ;
`verify:budget` (neuf) **8 VERTES**, deux temoins positifs dans le meme run (une charge de 40 ms par
image franchit le budget ; l'egaliseur en hauteur de la maquette fait 63 mises en page en 5 s contre
0) ; `src/lib/flotte.test.mjs` **5/5** (F1 rouge sous levier) ; `verify:rideau` 46,
`verify:contraste` 0 texte sous le seuil sur 8 surfaces (flotte comprise), `verify:theme` 22,
`verify:barre` 38, `verify:ciel` 38, vecteur du tableau de bord 16, `verify:arbitrages` 25,
`verify:reponse` 20, `verify:repos` 17, `verify:accord` 27 VERTS ; `verify:berlioz` **28 OK / 4
FAIL**, MEMES noms que la reference, zero nouveau rouge ; `test:unit` **335 pass** (330 + 5 flotte) ;
toutes les boucles de falsification du lot 1 rougissent exactement leur garantie ; gate `verify-web`
(typecheck, build) VERTE. Budget, fenetre visible : 301 images en 5 s, p95 17 ms, aucune tache
longue, aucune mise en page, fil principal 11,9 % ; fenetre cachee et mouvement reduit : 0 animation
en cours. Le critere p95 < 34 ms est arrive apres le premier run : la charge de 40 ms par image
(20 images/s soutenues) passait le budget d'origine, qui ne voyait que les a-coups. Captures : des 21
du jeu apres, 13 identiques a l'octet a main ; 01, 19 et 26 ne changent que dans la zone de la
flotte ; 02, 02b, 04, 14 et 18 dans la colonne de l'accueil sous le voile (x < 320), plus, pour
quatre d'entre elles, un ecart d'anticrenelage dans la marque (26 a 34 pixels, au plus 7 niveaux sur
255, zooms relus : invisible).

**OUVERT - ce que le lot 1c laisse, nomme.**
- **CORRIGE au lot 1d. Un agent endormi AVANT l'ouverture de la fenetre y apparaissait "arrete"** :
  le drapeau `suspendu` venait de l'evenement `agent.suspendu`, qu'un client arrive apres ne recoit
  jamais, et `agent.list` ne le portait pas (`agentStatus` sans lui). Mesure par le premier run de
  `verify:flotte` (11/09). Le statut le porte desormais, restart du moteur compris (lot 1d plus bas).
- **Inference FAUSSE, corrigee au lot 1d.** Ce point disait : "les nuages du ciel coutent un
  recalcul de style par image (~60 par seconde fenetre visible, zero fenetre cachee) : animes en
  `mask-position` (lot 1a), ils ne passent pas par le compositeur". Passes en `transform`, le compte
  n'a pas bouge (301 puis 302 en 5 s). Diagnostic du 11/09, un groupe d'animations en pause a la
  fois : nuages seuls ou sismographe seul, 181 recalculs en 3 s ; tout en pause, 0. Dans le chromium
  logiciel du harnais, toute animation CSS en cours coute un recalcul par image : ce compte ne
  designait pas les nuages. Ce que le `transform` change se lit au fil principal (lot 1d plus bas).
- NON MESURE : WebView2 (fluidite et budget dans la fenetre native) ; l'etat "en file" et le statut
  "error" a l'ecran (couverts sous node, F1) ; le budget au-dela de quatre agents ; le reveil de WSL
  sous la flotte.

**Lot 1d, le micro-lot moteur.** Le commit devient un sens a part entiere (`SENS.COMMIT`,
`sidecar/src/observability/sens-outil.mjs`) : `git commit` et `gh pr merge` sont des jalons, `git
push` reste une ecriture. Tranche par la mesure (`scripts/mesure-sens-commit.mjs`, 14 jours de
transcriptions de ce poste jusqu'au 11/09, comptes seuls) : 181 commits dans 30 sessions, 96
fusions dans 26, 156 push dont 138 suivent un commit pas encore pousse - le marquer doublerait le
meme travail. Le jalon se dessine en barre orange 7 x 30 a cheval sur l'axe du sismographe. Le
sommeil se relit dans `agentStatus` (`suspendu`), ce qui ferme le premier point ouvert du 1c. Les
nuages derivent en `transform` : fil principal 11,3 % avant (11,9 % au 1c), 7, 4,7 et 9,3 % apres
sur trois runs du meme code (`verify:budget`, fenetre visible de 5 s) : le gain est reel, son ampleur
bruitee.

**Defaut anterieur trouve par la mesure, corrige.** `sensCommande` ne jugeait que la premiere ligne
d'une commande. Croise avec le corpus reel : 131 des 275 commits et fusions echappaient au jalon, et
349 commandes multi-lignes passaient pour des lectures sur la foi de leur premiere ligne, dont 16
commits (main `0b8e378` contre ce lot, 5591 appels Bash). Le retour a la ligne separe desormais
comme `&&` et `;`. Effet inverse, mesure : 24 commandes `git -C` ou `git -c` qui ne font que lire
cessent d'etre dessinees en ecriture.

**Preuves du lot 1d** (11/09, sur `81549e8` et `734f5f5` ; la flotte relancee apres le dernier changement
de code, le ciel et le budget relances au calme apres le harnais) : `verify:flotte` **27 VERTES** - les
25 du 1c, le dormeur endormi avant l'ouverture et la barre du commit (orange, 7 x 30, centree, au
premier plan) ; sous `activite-commit-comme-ecriture`, les 2 checks du commit rougissent et eux seuls ;
sous `sommeil-non-relu`, le check de l'etat reel rougit sur le dormeur et lui seul. `test:donnees` 39,
`test-endormir` 10, `test-sommeil` 6 VERTS, et sous `sommeil-non-relu` ENDORMIR-5, ENDORMIR-6,
REVEIL-2 et B-0bis rougissent. `verify:budget` 8 (run final au calme : p95 17 ms, aucune tache
longue, aucune mise en page), `verify:ciel` 38, `verify:rideau` 46, `verify:theme` 22,
`verify:barre` 38, `verify:contraste` 0 texte sous le seuil, `verify:accord` 27, `verify:repos` 17,
`verify:arbitrages` 25, `verify:reponse` 20, tableau de bord 16, `verify:endormir` 8,
`mobile-canaux` 16 VERTS ; `verify:berlioz` **28 OK / 4 FAIL**, memes noms, 20 captures sur 26
identiques a l'octet a main (les 6 autres : l'heure de reception de l'accord du decor) ; `test:unit`
335 ; gate `verify-web` VERTE ; `test:sec` 69 des 72 scripts verts (la chaine `&&` s'arretait au 35e,
`test-routage-reponse` : les 37 suivants ont ete lances un par un), ses 3 rouges anterieurs au lot et
rejoues sur main ; `test:falsify` 147 garanties, 145 falsifiables dont les 2 nouvelles, 0 non
falsifiable, 2 tests casses hors sabotage (ROUTAGE et PLAFOND-COMPTE, les rouges anterieurs
ci-dessous).

Rouges hors lot, mesures : `roster-ui` (6.20 plus bas, inchange) ; `verify:filtres` C2 et C3
(inchanges) ; `mobile-refonte` (point ouvert ci-dessous) ; `test-routage-reponse`, 7 rouges
identiques sur main (deja connu, `007dadc`) ; `test-dodo` DODO-0, intermittent et anterieur : sous la
meme charge, 6 rouges sur 10 sur main et 4 sur 10 sur ce lot (piste non mesuree : le test pose un
seuil de sommeil a 0 et un scan a 200 ms, l'etat "idle" peut ne durer qu'un instant) ;
`test-channel-list`, "pont injoignable" 3 fois sur 3 sur main comme sur ce lot, sous la meme charge.

**OUVERT - ce que le lot 1d laisse, nomme.**
- **L'etat "en file"** (plafond d'agents eveilles) a le defaut que le sommeil avait : il vient du
  seul evenement `agent.start-differe`, sans relecture. Non corrige : aucun vecteur n'atteint cet
  etat (NON MESURE depuis le 1c). Correctif naturel : la position dans `startQueue` portee par
  `agentStatus`, avec son levier et un decor qui atteint le plafond.
- Un commit lance **indirectement** (sous-shell, tuyau, `bash -c`) reste une ecriture : 2 des 275 du
  corpus.
- **`verify:refonte` (`mobile-refonte.verif.mjs`) s'arrete sur `#afficher-secours`**, un bouton que
  la vue mobile n'a plus depuis `1a5752e` (29/08, fin de la sentinelle) : sa section R (le lien de
  secours) est morte, les sections d'avant passent (19 assertions vertes). Anterieur au lot, qui ne
  touche pas `sidecar/src/mobile` ; au sweep des vecteurs morts, avec ses captures `mobile-b-*`,
  qui dataient du 31/07.
- `BandeActivite.tsx` n'est plus importe depuis le 1c (la flotte l'a remplace) et ne connait pas le
  commit : code mort, a retirer au meme sweep.
- La vue du telephone ne lit pas le sommeil d'un agent : `/agents` porte desormais `suspendu`, mais
  `sidecar/src/mobile/public/index.html` n'en a aucune occurrence (grep du 11/09). Rien n'y change.
- NON MESURE : WebView2 (budget et derive des nuages dans la fenetre native) ; l'etat "en file" a
  l'ecran.

**Lot 2a, le dock des fiches d'agent** (ordre `2026-09-11-1420`, premiere sous-PR du lot 2 ; decoupe
2a dock / 2b fil et composeur / 2c barre 1n et detail / 2d reglages). Base main `25444cd` (lot 1 en
production). Le panneau coulissant et sa colonne d'avatars deviennent un DOCK (D4) : jusqu'a quatre
fiches cote a cote, la fiche lue garde sa largeur (480 px par defaut, maquette l.439), les autres se
replient en bande (avatar, nom, puce d'etat, dernier message) et se deplient au clic ; au-dela de
quatre la plus ancienne se ferme ; rouvrir une fiche ouverte la signale au lieu de la doubler. Fond
1w : plus de voile, le fond glisse de 26 px et reste cliquable, l'ombre dure du dock (-12 px, 22 %).
Le fond glisse en `left` et non en `transform` : un transform ferait du fond le bloc conteneur du
bouton `position: fixed` de `CommentedMarkdown.tsx`. Poignee a la souris et au clavier, persistance
`berlioz.apanel:<espace de travail>` restauree sans animation. En-tete V7 : Endormir / Reveiller /
Relancer dans un meme emplacement (le verbe qui a un sens dans l'etat), puis Arreter ; un geste sans
objet est desactive et dit pourquoi (C4 le masquait). Modules purs `src/lib/dock-agents.mjs` et
`src/lib/cycle-agent.mjs`. Commits `d1328da`, `3e2ad89`, `90c700c`, captures `0339d0b`.

A l'etroit (1024 x 700) : d'abord le message des bandes (bandes compactes de 64 px, avatar et texture
de l'etat), puis la fiche lue jusqu'a 380 px, jamais en dessous ; 260 px de fond restent vus des deux
fiches (maquette l.451). La fiche lue ne disparait jamais.

**La garantie neuve : replier ne perd pas le fil.** Une fiche repliee reste montee sous sa bande
(`inert`, `visibility: hidden`) : au depli, meme noeud de conversation, meme brouillon dans la
saisie, meme position de lecture. Levier `repli-demonte-la-fiche` : sous lui le noeud est remplace et
le brouillon perdu, les deux checks rougissent. La position survit quand meme sous le levier : elle
est aussi gardee par `positionsLecture` (Conversation.tsx). Double garde, nommee.

**Ce que le moteur ne sait pas faire, mesure.** `agent.stop` n'agit que sur un enfant vivant
(`supervisor.mjs` l.3350). Sur un endormi il ne fait rien : l'agent se reveille quand meme au
premier message (verify:panneau, page fermee : `agent.stop` puis `bus.publish`, l'endormi repasse au
repos). Sur un agent en file, il ne le retire pas de `startQueue` (lu dans le code, non exerce : aucun
decor n'atteint le plafond). Arreter y est desactive avec sa raison. Non corrige, le moteur ne bouge
pas pendant la refonte ; correctif naturel : un `agent.stop` qui retire aussi de `suspendus` et de
`startQueue`, avec son levier.

**Decor corrige en passant.**
- La doublure `sidecar/test/berlioz-child.mjs` reutilisait les identifiants d'outil `tu_1` et `tu_2` a
  chaque tour ; le Bash qu'elle laisse ouvert s'accumulait sous le meme identifiant, et six tours
  dans une conversation faisaient 224 avertissements React de cle dupliquee (`ActiviteEnCours.tsx`,
  `key={s.id}`). Le SDK ne reutilise jamais un identifiant : la doublure numerote par tour.
  ActiviteEnCours, Conversation et le reducteur ne sont pas touches par le lot.
- Worktree : `node_modules` en lien symbolique donnait 10 reponses 403 sur les polices (servies hors
  de la racine du worktree) et un cinquieme rouge "0 erreur console" a `verify:berlioz`. Installe en
  vrai dans le worktree, la reference retombe a 28 OK / 4 FAIL.

**Preuves du lot 2a** (11/09, regle 5.8 : vecteurs du panneau, `verify:berlioz`, `test:unit` ; la
regression complete tourne au 2d). Reference prise sur main `25444cd` dans le meme decor :
`verify:berlioz` **28 OK / 4 FAIL**. Sur le lot : `verify:berlioz` **28 OK / 4 FAIL, memes noms**, 0
erreur console ; 19 captures sur 26 identiques a l'octet au jeu apres de main, 5 changees par le
panneau (02, 02b, 04, 14, 18), 2 par le decor (01 : l'heure de reception de l'accord, 12:20 contre
15:05 ; 11 : l'etat de la sonde mobile a l'instant de la capture). `verify:panneau` (neuf) **63
VERTES**, temoins compris : sous `repli-demonte-la-fiche` le noeud et le brouillon sont perdus, sous
`endormi-comme-arrete` l'en-tete offre Relancer a un endormi. Bascule 10, `verify:endormir` 8,
`verify:mcp` 22, `verify:effort` 6, `verify:pairs` 9, `verify:flotte` 27, graphe 10, faux verts du
modele 7, intendance partielle 22, connecteurs 14, plugins et skills 16, droits 12, selecteur de
modeles 8 : VERTS. `defilement-conversation` 14 OK / 1 FAIL ("ancrage conserve", 181 px) : rouge
ANTERIEUR, rejoue sur le code de main (produit et doublure) : meme rouge a 181 px, plus 280 erreurs
console que la doublure corrigee fait disparaitre. `test:unit` **346** (335 + 11), `cycle-agent`
C3 rouge sous levier. Gate `verify-web` : typecheck et build VERTS (lint et test hors scope).

**OUVERT - ce que le lot 2a laisse, nomme.**
- **L'ancrage du fil ne suit pas le bloc d'activite.** `Conversation.tsx` ne redescend qu'aux
  changements de `messages` et de la carte de decision ; la commande en cours (`ActiviteEnCours`,
  "$ ... 3 s"), qui apparait apres le dernier message, pousse le fil 181 px sous le bord et on n'y est
  plus. Anterieur (mesure sur main, ci-dessus). Au 2b, avec le fil 1a.
- Le dock ne survit pas au changement d'onglet (regle du 26/07 gardee : "le panneau est une vue sur
  un agent") ; la maquette, faite de pages separees, garde ses fiches. A arbitrer a la recette.
- Le dock commence sous la barre haute ; la maquette le pose depuis le haut de l'ecran, il couvrirait
  jauges, theme et compteur.
- La largeur par defaut passe de min(1120 px, 88 %) a 480 px (maquette), reglable et memorisee.
- A 480 px la barre d'etat passe sur deux ou trois lignes (interim, barre 1n au 2c) et le texte
  d'attente du composeur est coupe ("Relancez Claudette pour lui") : au 2b.
- Le vecteur de bascule (`verify/bascule-agents.verif.mjs`) n'a pas de script `package.json` : il
  n'est dans aucune suite. Mis a la nouvelle porte (la bande) et vert, il reste hors suite, comme
  `defilement-conversation`.
- NON MESURE : WebView2 (transitions, poignee dans la fenetre native) ; "en file" et "error" dans
  l'en-tete (couverts sous node, `cycle-agent.test.mjs` C1) ; la porte Projets > agent (meme
  `ouvrirAgent`, aucun decor n'ouvre un agent depuis un projet) ; le bandeau de canal coupe a 480 px ;
  `verify:ui` (roster-ui) non rejoue : vrai tour de modele, rouge anterieur (6.20).

**Lot 2b, le fil 1a et le composeur** (ordre `2026-09-11-1420`, deuxieme sous-PR du lot 2 ; arbitrage
Jarvis du 11/09 15h27 sur mesure : "mon ordre a nomme des gestes sans les mesurer, ta mesure prime").
Base main `e1f99bd` (2a merge). Le fil prend la forme 1a de la maquette (`render`,
berlioz-panneaux.js) : vous a droite en encre pleine, l'agent a gauche sur feuille bordee, l'echange
entre agents a droite en double cadre et SANS corps (le bus n'en porte pas, la bulle le dit) [PERIME au lot A refonte chat, 17/09 : mesure au gate - le bus PORTE le corps, la bulle le rend ; V2 = cadre simple + barre relais orange], les
outils en marge filetee, "reflechit" et "attend votre accord" en ligne, les commandes en bloc
d'encre. Chaque bulle porte son heure et son canal : "bureau", "via Telegram", ou le libelle du
moteur quand c'est lui qui l'a composee (cadre en tirets : l'encre vous l'attribuerait). Le corps
reste celui de la prose longue (13,5 px, interligne 1,7, arbitrage du 25/07), pas les 12 px de la
maquette. Composeur de la maquette (`.ap-comp`), marges de 12 sur 14 au lieu de 48 : le texte
d'attente tient a 480 px ; la palette prend la largeur du composeur (560 px au plus) au lieu de
deborder de la fiche. Commits `00596c5`, `1cdf2a5`, `84dcd31`.

**Rien d'invente, et c'est ecrit.** L'argument de chaque outil, la duree d'un outil termine et le
texte d'une commande inconnue s'affichent "non mesure" (le creux du systeme, avec son libelle) : le
reducteur ne garde que {id, nom, termine} (useRoster.ts l.551-570) et ne bouge pas pendant la
refonte. Mesure et affiche : le nom, l'etat, la duree en direct de l'outil courant
(`observed.current_tool.started_at`), le texte et la duree des commandes bash.

**L'ancrage du fil, rouge anterieur, corrige.** `defilement-conversation` etait rouge sur le code de
main (rejoue le 11/09, produit et doublure : 181 px sous le bord et 280 erreurs console). Deux
mecanismes, deux leviers, deux temoins dans le meme run (`verify:defilement`, script neuf) :
- L'INTENTION se lit au mouvement, plus a la distance. Sonde du 11/09 : l'evenement de defilement
  arrive une image apres le defilement ; notre propre descente vers 2377 px etait rapportee a 127 ms,
  quand le fil avait deja pris 142 px, et se lisait "il est remonte". Levier
  `ancrage-intention-par-distance` : 430 px sous le bord.
- La HAUTEUR du contenu est observee : la trace d'outils et la commande en cours grandissent pendant
  le tour sans qu'aucun message ne change. Levier `ancrage-ignore-activite` : 104 px sous le bord en
  plein tour, mesure agent encore EN COURS (la premiere version mesurait apres le `result`, qui
  re-ancre de toute facon, et elle etait verte sous le levier comme sans lui).

**Decor corrige en passant.** La doublure appelle des outils apres son texte et garde un tour long sur
marqueur, a la demande du vecteur (`BERLIOZ_CHILD_OUTILS_APRES`, `BERLIOZ_CHILD_TOUR_LONG_SI`, nuls par
defaut) ; et elle ferme le Bash du tour precedent au tour suivant. Elle le laissait ouvert pour
toujours : au quinzieme tour, quinze commandes "en cours" s'empilaient en bas du fil, et sous ce bloc
le temoin de la hauteur restait a 0 px au lieu de 104 (cause supposee, non mesuree : l'ancrage natif
du navigateur).

**MANQUES MESURES, AU BACKLOG PAR ARBITRAGE (11/09, 15h27), sans code dans la refonte.**
- **Piece jointe depuis le bureau, micro-lot d'apres refonte.** `chat.send` (supervisor.mjs l.4687) ne
  transmet que `text` ; `chatSend` (l.3425) porte deja `image {data, media_type}` jusqu'a l'agent
  (chemin de l'intendance, l.3334). Une ligne au verbe, une garde de type et de taille, un test sec,
  un levier. Un document non image n'a aucun chemin moteur.
- **Vocal depuis le bureau, chantier a part, hors refonte.** Trois pieces : capture micro dans
  WebView2 (0 getUserMedia / MediaRecorder dans src/ le 11/09), permission Tauri a mesurer, et un
  verbe moteur de transcription (le STT n'existe que pour les vocaux Telegram, BERLIOZ_STT_BIN).
- **Echec d'envoi d'un texte.** `useRoster.send` pose la bulle avant l'appel, et un echec de
  `chat.send` devient un `agent.error` global : la bulle n'est jamais marquee (l.918-930). C'est un
  etat de reducteur. Les bulles d'echec des medias sortants (09/09) existent et restent.
- **Argument et duree des outils termines.** Etendre les entrees de `toolTrace` (resume de l'argument
  tire du bloc `tool_use`, debut et fin a la reception) : un changement de reducteur.
- Le telephone n'envoie aucun message au fil (0 `chat.send` dans sidecar/src/mobile) : trois
  etiquettes de canal, pas quatre.

**Preuves du lot 2b** (11/09, regle 5.8 : vecteurs du lot, `verify:berlioz`, `test:unit` ; la
regression complete tourne au 2d). `verify:fil` (neuf) **24 VERTES** : trois etiquettes de canal,
formes 1a, non mesure de l'argument, de la duree d'un outil termine, du texte d'une commande et du
corps d'un echange ; palette dans la fiche de 480 px, Echap qui la ferme sans fermer la fiche, texte
d'attente entier ; animations en pause fenetre cachee et coupees sous mouvement reduit.
`verify:defilement` **18 VERTES**, temoins compris. `verify:panneau` 63, bascule 10, intendance
partielle 22 (provenance du moteur), `verify:contraste` 9 : VERTS. `verify:berlioz` **28 OK / 4
FAIL, memes noms**, 0 erreur console ; 19 captures sur 26 identiques a l'octet au jeu apres de main,
5 changees par le fil (02, 02b, 04, 14, 18), 2 par le decor (01 : heure de reception de l'accord ;
11 : etat de la sonde mobile a l'instant de la capture). 07-canaux a varie sur un run intermediaire
(2178 px, l'etat "(rompu)" d'un canal) et est identique au run final. `test:unit` **346** ; gate
`verify-web` : typecheck et build VERTS.

**OUVERT - ce que le lot 2b laisse, nomme.**
- "Vous" et non "TOI" (maquette) : l'application vouvoie partout ("Ecrivez a", "Relancez"). A trancher
  a la recette.
- Une trace longue (quatorze outils, capture 02b) aligne une colonne de creux "non mesure" : lisible,
  mais dense. C'est le prix de ne rien inventer tant que le reducteur ne garde pas la duree.
- Le focus n'est pas deplace dans la saisie a l'ouverture d'une fiche (la maquette le fait au
  signalement d'une fiche deja ouverte) : voler le focus pendant qu'on tape ailleurs serait pire.
- NON MESURE : WebView2 ; l'ancrage en defilement doux (les vecteurs de defilement tournent en
  mouvement reduit) ; le fil 1a en theme sombre (`verify:contraste` mesure le clair) ; le cadre en
  tirets d'une bulle du moteur (vue par l'intendance partielle, `data-provenance`, sans assertion sur
  le cadre) ; `verify:ui` (roster-ui) non rejoue : vrai tour de modele, rouge anterieur (6.20).

**Lot 2c, la barre d'etat 1n et le detail du contexte 1q + 1r** (ordre `2026-09-11-1420`, troisieme
sous-PR du lot 2 ; go de Jarvis du 11/09 apres le merge du 2b). Base main `dcf66d6` (2b merge). La
barre prend la forme 1n de la maquette (`sbarHTML`) : six cellules separees par des filets,
l'intitule au-dessus de la valeur, dans l'ordre contexte (la seule cliquable), modele, plan,
sous-agents, canal, tour. Chaque cellule porte un ETAT (mesure, non mesure, conserve, sans objet)
calcule par un selecteur pur (`src/lib/barre-etat.mjs`), et c'est l'etat qui choisit le rendu : le
non mesure est le creux du systeme, jamais 0 ni vide ; zero sous-agent est une mesure et s'ecrit 0.
Le modele est l'identifiant REEL (`model_usage.primary`), entier dans le texte, tronque a l'oeil. Le
tour en direct suit le statut du moteur (`working`), pas `observed.busy`, qui reste vrai apres une
salve d'outils sans `result` (vecteur de la barre, 11/09 : la barre disait "tour non mesure" a cote
d'une puce "au repos"). La barre tient sur UNE ligne a 480 px et a 1024 x 700 (44 px, 0 px de
debord) : l'interim du 2a est regle. Commits `1b15b8f`, `a92c644`, `db9ed22`, `55ccbfa`, `0b599e1`,
`b54cfb1`.

**Le detail 1q + 1r, dans la fiche.** Il s'ouvre au clic sur la cellule contexte, AU-DESSUS de la
barre (maquette `.ap-detail`), et non plus en popover de 320 px ; il se ferme au meme geste, a Echap
(sans fermer la fiche) et au clic ailleurs. Damier de 50 cases, une case = la fenetre / 50 (4K pour
200K, 20K pour un million) ; les quatre plus grosses categories ont chacune leur texture, les
suivantes sont regroupees sous "Autres" (texture a part, et la legende dit ce qu'il contient) ; le
libre est la categorie "Free space" de getContextUsage. La liste complete (categories, outils MCP,
fichiers memoire) reste, repliee. Compteurs de session : entree, sortie, tours, cache lu et cache
cree SEPARES (state.mjs l.387-388 les cumule deja separement ; `resumeUsage`, qui les somme, reste
intact), duree cumulee, cout cumule. "Cumule" parce que c'est le cumul des `total_cost_usd` des
`result` (state.mjs l.389), et que sa remise a zero par session n'a pas ete examinee (NON_EXAMINES,
"usage").

**La cellule Outil quitte la barre, et son information reste.** L'outil courant est dans le fil
(activite en cours et trace d'outils, lot 2b). L'outil EN ATTENTE D'ACCORD, lui, n'etait dit que par
la barre ("Bash · en attente") : la carte d'autorisation ne le nomme pas, et une demande que le hub
ne classe pas ("other", cas de toute demande semee) n'y a ni nature ni commande. La ligne "Attend
votre accord" du fil le porte desormais, lu dans la demande (`ApprovalEntry.tool`, `data-outil`).

**Garanties neuves, falsifiees (regle 9).** Deux leviers `uiSabotage`, injectes dans le selecteur
pur, rouges sous node et a l'ecran dans le meme run :
- `barre-non-mesure-comme-zero` : une cellule non mesuree se rend 0, comme une mesure. Temoin : le
  canal non mesure se rend "0" sans creux.
- `cache-lu-cree-confondus` : les deux compteurs rendent la meme somme. Temoin : "3,9 M" / "3,9 M".

**Preuves du lot 2c** (11/09, regle 5.8 : vecteurs du lot, `verify:berlioz`, `test:unit` ; la
regression complete tourne au 2d). `verify:barre-agent` (neuf) **30 VERTES**, temoins compris (run
seul de reference ; dans la chaine, le rouge du tour sur saut d'horloge, ci-dessous). `verify:fil`
24, `verify:defilement` 18, `verify:panneau` 63, bascule 10, intendance partielle 22, faux verts du
modele 7, `verify:contraste` 9 : VERTS. `verify:berlioz` **28 OK / 4 FAIL, memes noms**, 0 erreur
console ; 19 captures sur 26 identiques a l'octet au jeu apres de main, 5 changees par la barre (02,
02b, 04, 14, 18 ; 02b aussi par la ligne d'attente), 2 par le decor (01 : heure de reception de
l'accord ; 11 : etat de la sonde mobile). `test:unit` **354** (346 + 8) ; gate `verify-web` :
typecheck et build VERTS.

**OUVERT - ce que le lot 2c laisse, nomme.**
- **Le chronometre suit l'horloge MURALE, et celle de WSL saute.** Deux rouges du tour en direct sur
  six runs (sept "00:00" d'affilee). Le second, date, donne la cause (11/09, 16:48) : `Date.now()` de
  la page a recule de 2,1 s entre deux echantillons pris a 400 ms, et la duree negative est bornee a
  0 ; le premier, non date, lui est attribue par supposition. Pas la charge (trois boucles CPU ne
  l'ont pas reproduit). Le debut du tour est le `at` ISO du reducteur, fige pendant la refonte : un
  saut arriere fige le chronometre, un saut avant le gonfle. Le vecteur croise horloge murale et
  monotone, rejoue le tour une fois sur un saut, et rougit en le disant sur deux. A FAIRE quand le
  reducteur rouvrira : un debut de tour monotone (performance.now() a l'envoi).
- Le chronometre avance par pas d'une seconde, cale sur l'horloge et pas sur le debut du tour :
  00:01 lu a +1,4 s de l'envoi (seul), a +1,9 s sous charge.
- Ecarts a la maquette : le modele en identifiant entier (`claude-opus-4-1-20250805`, tronque a
  l'oeil) et pas "OPUS 4.1", le vecteur des faux verts cherche l'identifiant reel ; intitules a 8 px,
  pas 7 ; le cout dit "cumule" ; la ligne d'attente nomme l'outil (`wait` ne le dit pas).
- `faux-verts-modele-quota` est vert (7), mais son superviseur meurt APRES la sortie du vecteur sur
  un EPIPE non gere : `makeWriter` (protocol.mjs l.24-27) ecrit la reponse RPC de supervisor.mjs
  l.5860 sur un stdout que le parent a ferme. Moteur et vecteur identiques a main (diff vide) : pas
  du lot ; son apparition sur main n'a pas ete rejouee.
- NON MESURE : WebView2 ; les sauts d'horloge sous Windows ; la barre et le detail en theme sombre
  (`verify:contraste` mesure le clair) ; un vrai getContextUsage (la doublure rend ses formats
  exacts, pas un vrai tour) ; la remise a zero du cout par session ; "conserve" d'un agent arrete et
  canal coupe (couverts sous node, B2 et B3, pas a l'ecran).
- Rappel du go du 2c : "Vous" garde ; la densite des creux d'une trace longue reste telle quelle
  jusqu'a la recette.

**Lot 2d, les reglages d'un agent dans la fiche** (ordre `2026-09-11-1420`, quatrieme et derniere
sous-PR du lot 2 ; arbitrage de Jarvis du 11/09, 17h18 : option A). Base main `f989650` (2c merge).
Les reglages quittent la modale et prennent la place du fil DANS la fiche (maquette 2a,
`berlioz-reglages-agent-canva.html`, port `berlioz-panneaux.js` l.454-524), en quatre onglets tous
montes : IDENTITE (CLAUDE.md en encre replie sur 8 lignes, Deplier / Replier ; canal ; signe), MOTEUR
(modele ; reflexion en barre segmentee 2d, les seuls crans MESURES, le code du SDK a l'ecran ; vu en
derniere session), CAPACITES (sans approbation en tete, puis MCP, connecteurs, plugins, skills dans
l'ordre de #162), RESEAU (role et pairs). Le bouton Reglages de l'en-tete devient une bascule
(`aria-pressed`, en encre quand il est enfonce) ; la fermeture des reglages reprend le glyphe de
l'ancienne modale. Etats en carres 2f, toujours avec leur mot. Commits `34e1b12`, `de074a0`,
`c1d32f9`, `85e0ceb`.

**Le fil n'est pas demonte.** Les reglages et le fil partagent une cellule de grille : le fil, la
barre et la saisie restent montes dessous, caches et inertes ; fermer rend le meme noeud de saisie,
brouillon compris. Levier `reglages-demonte-le-fil`. Une fiche repliee garde ses reglages montes
(onglet et brouillons compris), sans declarer leur porte.

**Arbitrage du 11/09, 17h18 (option A), sur mesure.** La maquette porte un brouillon global et un
seul Enregistrer (2e). L'app a dix gestes aux prises d'effet distinctes : cinq au clic, ou la reponse
du moteur fait foi (connecteurs, plugins, skills, modele, effort) ; trois brouillons avec leur bouton
et leur verbe (droits `agent.droits`, role `agent.update`, pairs `agent.pairs`) ; l'autosave du
CLAUDE.md ; la validation MCP sur l'empreinte affichee. Six vecteurs les exercent tels quels. Gestes
inchanges. Du pied 2e ne reste que le vrai : le compte des ecritures de l'ouverture, et "Appliquees au
prochain demarrage" seulement avec une session vivante ET au moins une ecriture qui l'attend (levier
`reglages-note-toujours`) ; le point orange d'un onglet dit un brouillon non enregistre (levier
`reglages-point-muet`).
- **OPTION B, candidate a un lot a part apres la refonte, decision Matteo** : un seul Enregistrer =
  brouillon global, un envoi par verbe (droits, role, pairs, modele, effort, CLAUDE.md, connecteurs,
  plugins, skills ; la validation MCP reste un geste a part), erreurs par champ, garde a la fermeture
  pour un CLAUDE.md non enregistre, six vecteurs a reecrire (connecteurs C5/C6, plugins P4/P5, effort,
  selecteur de modeles, droits l.230, role-pairs l.126 et l.145). Chiffrage : plusieurs heures, un lot.

**Ecarts nommes a la maquette.** Onglets IDENTITE / MOTEUR / CAPACITES / RESEAU : la maquette range
MCP et plugins sous MOTEUR et les connecteurs sous RESEAU, ce qui couperait les quatre sections de
#162 ; les droits ne vont pas sous MOTEUR, qui est du confort. Carres 2f avec leur mot. Canal en
lecture seule (jeton). Role avec les pairs. "Vu en derniere session", le signe, les skills bundled et
les phrases qui portent des garanties sont gardes : la maquette les retire, aucune decision ne le fait
(D7). Le modele garde sa note locale a cote du nom.

**La largeur, mesuree (CAPACITES, cartes depliees).** 900 px : deux colonnes, 1635 px de contenu pour
646 visibles ; 480 px : une colonne, 1861 px ; 380 px : une colonne, 1944 px. 0 debord et 0 texte
coupe aux trois largeurs, sur 22 elements susceptibles de l'etre (temoin de l'instrument, identique
sur deux passes). A 1024 x 700 les cartes sont repliees et l'instrument ne regarde AUCUN candidat :
la, "0 coupe" ne dit rien, et n'est pas affirme. **Les quatre
sections n'exigent pas 900** ; 900 rend 12 % de hauteur a CAPACITES et deux colonnes a IDENTITE et
MOTEUR. Garde a 900 comme la maquette (`LARGEUR_REGLAGES`, a part de la largeur memorisee du fil ; la
poignee la regle de 380 a sa borne). A trancher a la recette. **A 1024 x 700** : une fiche, les
reglages gardent 900 et deux colonnes, le corps defile (1108 px pour 446), le pied reste dans la fiche,
124 px de fond restent vus ; quatre fiches, les bandes passent compactes d'abord, puis les reglages
cedent jusqu'a 572 (borne de la poignee), une colonne. Les quatre onglets tiennent de 380 a 900
(resserres sous 560 px de reglages).

**Trois defauts vus par l'oracle vision, qu'aucun vecteur ne voyait** : deux FERMER empiles pour deux
effets (la fiche, les reglages) ; le bouton Reglages enfonce sans rien a l'oeil ; la barre d'onglets
coupee a 480 px (le vecteur ne la mesurait qu'a 572). Corriges (`c1d32f9`) ; le vecteur mesure
desormais la barre a 480 et a 380.

**Deux rouges de ma main, trouves par la regression.**
- `verify:reglages` rougissait une fois sur deux : le point s'allume un rendu apres le geste, et le
  check lisait juste apres le clic. Le temoin de `reglages-point-muet` lisait au meme instant : il
  aurait ete vert SANS levier. Nominal et temoin attendent maintenant la meme precondition etablie (le
  bouton Annuler des droits), puis le meme temps de rendu.
- `verify:mcp` trouvait son conteneur defilant par la classe utilitaire `overflow-y-auto`
  (mcp-validation-ui l.391), qu'aucun contrat de porte ne liste ; le nouveau conteneur defilait par
  `.rk-reglages-corps` et `closest` rendait null. La classe est remise sur le conteneur qui defile
  vraiment.

**Preuves du lot 2d : la regression COMPLETE du lot 2** (regle 5.8, derniere sous-PR ; 11/09,
17h52-18h07 sur `de074a0`, deuxieme passe sur `85e0ceb` pour tout ce qui entre dans les reglages ou
la fiche, puis rejeux). Reglages : `verify:reglages` (neuf) **48 VERTES**, deux passes sur `85e0ceb`
(46 / 1 au premier passage : la course du point, corrigee dans le vecteur), temoins compris ;
`verify:mcp` 22 (21 / 1 au premier passage : la classe utilitaire) ; effort 6, pairs 9, connecteurs
14, plugins et skills 16, droits 12, selecteur de modeles 8, faux verts du modele 7. Lot 2 :
`verify:panneau` 63, `verify:fil` 24, `verify:defilement` 18, `verify:barre-agent` 30, bascule 10,
intendance partielle 22, `verify:endormir` 8. `verify:berlioz` **28 OK / 4 FAIL, memes noms** que la
reference, 0 erreur console ; 19 captures sur 26 identiques a l'octet au jeu apres de main, 1 changee
par le lot (04, les reglages dans la fiche), 6 par le decor, zooms relus (01, 02b, 14 : heure de
reception de l'accord ; 02 et 18 : la meme, plus les heures des bulles, "16:51" contre "18:15" ; 11 :
etat de la sonde mobile). Le reste de l'application : barre haute 38, rideau 46, ciel 38, accord 27,
arbitrages 25, reponse 20, repos 17, flotte 27, budget 8, theme 22, contraste 9, identite 16, droits
mobile 20, cablage 15, fiche mobile 30, tailnet 16, import 10, graphe 10, version servie 12 : VERTS.
`test:unit` **355 / 355** (354 + D9). Falsifications des modules purs (`test:*:falsify`) : les huit
rougissent sous leur levier (assets-vue 7 echecs, consigne 3, liens-projet 7, rideau 13, ciel 1, repos
1, flotte 1, accord 2). Gate `verify-web` : typecheck et build VERTS (lint et test hors scope du
script).
- **Deux rouges instables, cause non etablie.** Sur `85e0ceb`, `droits-agent` a rougi une fois sur
  quatre (la phrase de divergence lue vide ; 12 / 12 aux trois autres runs) et `verify:panneau` a
  plante une fois sur quatre (la premiere reponse de la doublure non vue en 30 s ; 63 / 63 aux trois
  autres). Meme commit, meme code. L'hypothese du pont mono-client n'est PAS soutenue : son alerte
  apparait dans les runs verts (droits : 7 alertes a chacun des trois rejeux verts), et le plantage du
  panneau n'en portait aucune. Non rejoue sur main.

**Rouges hors lot, attribues par la mesure.**
- `verify:horloge` 0 OK / 2 FAIL et `verify:canaux` 13 OK / 1 FAIL (C4, "aucune liste vide
  rassurante") : rejoues sur les fichiers `src` de main (les 14 fichiers du lot remplaces par leur
  version de main, 0 difference pendant l'essai, restaures depuis HEAD), rouges identiques :
  ANTERIEURS. `horloge-inerte` cherche la frise `[role="img"][aria-label^="Activite"]` de
  `BandeActivite.tsx`, que la flotte a remplacee au 1c : vecteur mort, au sweep. `canaux-ui` avait ete
  "mis a jour par lecture, non relance sous WSL" le 28/08 (0-duodecies).
- `verify:refonte` (s'arrete sur `#afficher-secours`) et `verify:filtres` C2 et C3 : nommes au lot 1,
  inchanges.
- `verify:planning` (mobile), D7 "les agents qui ont des ordres restent groupes" : 3 groupes au lieu de
  2. Il n'importe que du `sidecar` (0 fichier touche par le lot), `src/lib/status-agent.mjs` (non
  touche) et le harnais : tout ce qu'il charge est identique a main. Rejoue deux fois sur `85e0ceb` :
  32 / 1 a l'identique. Rouge stable, ANTERIEUR ; son apparition sur main n'a pas ete datee.

**Non lances, et pourquoi.**
- `verify:fenetre` (`fenetre-deploiement.verif.mjs`) : **il n'est pas dormant.** Son en-tete le dit
  dormant depuis le retrait de la sentinelle (29/08), mais sa seule garde est l'absence de
  `~/.roster-sentinelle/config.json`, et ce fichier existe (date du 3/08). Lance, il peut aller jusqu'a
  `git switch -c temoin/fenetre-deploiement` et `git branch -D` dans l'arbre OU IL TOURNE (l.202-206) :
  un geste `.git` non annonce, et, lance depuis l'arbre de production, un changement de branche de la
  prod. A trancher hors lot : retirer la config, ou donner au vecteur une vraie condition de dormance.
  **SECURISE le 11/09 (ordre 2026-09-11-1845)** : garde de l'arbre (`verify/fenetre-garde.mjs`),
  evaluee en tete du vecteur et avant chaque ecriture `.git` : seulement la racine d'un worktree lie
  NOMME jetable (`ROSTER_FENETRE_ARBRE_JETABLE`), jamais l'arbre principal, meme nomme. Un refus sort
  en rouge. `test:fenetre-garde` 8 / 8 ; sous `fenetre-garde-fragile`, 6 rouges dont l'arbre principal
  reel. Config renommee `config.json.retire-2026-09-11` (ok de Jarvis) : `pnpm deployer`, ancien flux
  WSLg, s'arrete en tete. Restent : `~/.roster-sentinelle/secret` et `~/berlioz-production` sur le
  disque (suivis par Jarvis) ; le vecteur lui-meme, a re-sourcer sans la sentinelle (0-terdecies).
- `verify:ui` (roster-ui) : vrai tour de modele, rouge anterieur (6.20).
- `verify:berlioz:avant` : ecraserait le jeu de reference versionne.
- `test:falsify` : exclu par l'ordre (harnais moteur entier).

**Inventaire D7 consolide du lot 2 (quatre sous-PR).** Chaque sous-PR porte son tableau avant / apres
(#186, #187, #188, et celle du 2d). Un seul geste retire en tout, avec sa decision : le clic sur le
voile pour fermer (2a ; l'option 1w n'a pas de voile, spec §3, et le fond reste cliquable pour autre
chose). Ajouts : Reveiller et Arreter dans l'en-tete (2a) ; la ligne "attend votre accord" qui nomme
l'outil, la cellule Tour en direct et le clic ailleurs pour fermer le detail (2c) ; le compte des
ecritures et la note vraie du pied des reglages (2d). Deplaces, et retrouves : passer d'un agent a
l'autre (colonne d'avatars -> bandes du dock, 2a), l'outil courant (cellule Outil -> fil, 2c), les
reglages (modale -> fiche, 2d, les dix gestes intacts). Retrouves a l'identique : ouvrir un agent
(toutes les portes), endormir, relancer, fermer, Echap, decider, reconnecter un canal, ecrire, palette,
detail du contexte, et tous les gestes des reglages de #162.

**OUVERT - ce que le lot 2d laisse, nomme.**
- L'option B (seul Enregistrer), ci-dessus : decision Matteo.
- La largeur des reglages (900, non exigee par les quatre sections) : a la recette.
- Le pied compte les ECRITURES, pas les changements nets : cocher puis decocher Gmail dit "2
  modifications". Vrai (deux ecritures ont eu lieu) ; un compte net demanderait de relire la
  configuration apres chaque geste.
- Echap ferme la fiche, reglages compris, comme avant le lot (D7) ; la maquette ne dit rien d'Echap
  dans les reglages. A la recette si genant.
- Le modele garde sa note locale a cote du nom ; les plugins restent sur une colonne dans leur
  cellule large (la maquette en met deux).
- NON MESURE : WebView2 (dock, onglets, poignee dans la fenetre native) ; les reglages en theme
  sombre (`verify:contraste` mesure le clair) ; la note sur un agent ENDORMI (couverte par la logique :
  pas de session vivante, pas de note ; aucun vecteur ne l'exerce a l'ecran) ; la navigation au
  clavier entre onglets (fleches, Debut, Fin : codee, non exercee par un vecteur).

**Restent au BACKLOG, hors lot 2** (nommes dans les sous-PR) : le saut d'horloge WSL qui fige le
chronometre du tour (2c) ; l'EPIPE du superviseur de `faux-verts-modele-quota` apres la sortie du
vecteur (2c) ; les quatre manques moteur ou reducteur du 2b (piece jointe depuis le bureau, vocal
depuis le bureau, echec d'envoi d'un texte, argument et duree des outils termines) ; `agent.stop` sans
effet sur un endormi (2a).

**Lots 0, 1 et 2 : LIVRES. 2d merge (PR #189) ; l'ensemble est en production sur main `f46c5a4`,
etat RAPPORTE par Jarvis dans l'ordre du 12/09 et non mesure par moi. Preuves ci-dessus. Lot 3 :
OUVERT le 12/09 sur decision de Matteo ("on continue le dev, go lots 3 a 7, petit a petit").
**3a MERGE** (PR #193, main `ac2deb8`), deploye, et VALIDE en recette live par Matteo ("c'est
parfait", aucune reprise). **3b MERGE** (PR #194, main `8fa5540`). **3c en revue** (ci-dessous),
DERNIERE sous-PR : elle porte la regression complete du lot. Le lot 3 s'arrete la - le glisser,
prevu en 3d, a ete RETIRE par Matteo le 12/09. Lots 4 a 7 : voir
`docs/CONCEPTION-refonte-front-v7.md` §4.** OUVERTS.

**RETOUCHES D'ACCUEIL du 2026-09-12 (ordre de Matteo, 7 points ; PAS un lot de la refonte, le
front 3-7 reste en pause jusqu'au reset de quota).** Branche `feature/berlioz-accueil-retouches`.

1. La bande "au repos" (lot 1b) est RETIREE avec tout son etage : `ReposAccueil.tsx`, `lib/repos.mjs`,
   son test, `verify/repos.verif.mjs`, le levier `repos-non-mesure-silencieux`, les deux scripts
   `package.json` et le bloc CSS. Inventaire D7 avant geste : 4 fichiers citaient `ReposAccueil`, dont
   2 en simple commentaire, et AUCUN consommateur mobile. Les deux gestes qu'elle portait survivent -
   un ordre livre s'ouvre par l'onglet Planning, un agent silencieux par sa ligne de flotte.
2. "Planning ->" ouvre `calendar.google.com` DEHORS, comme "Boite ->" ouvre Gmail. L'onglet Planning
   ne bouge pas ; la prop `onVoirPlanning`, devenue morte, est retiree de la chaine.
3. La legende de la flotte est retiree. **Elle servait de REPERE a 5 checks de placement**
   (`verify:accord` x3, `verify:repos` x2), qui cherchaient `/^Agents · \d+$/` : re-vises sur
   `[data-flotte]`. Sans cela ils auraient rougi sur un motif faux.
4. L'axe d'un agent EN COURS court jusqu'a son onde (il s'arretait 104 px avant le bord pour une onde
   de 32). Le masque CSS devient une bordure de boite (`right`) : **un masque laisse la boite pleine
   largeur et ne cache que la peinture**, on aurait mesure la regle au lieu du rendu. L'ecart est
   mesure sur les boites peintes, avec controle positif sur la ligne au repos.
5. L'horloge du ciel perd son contour de 2 px, l'ombre portee est appuyee par l'opacite.
   **CE QUE CELA RETIRE : la grande horloge ne tient PLUS 3:1 contre ses bandes claires**, et aucun
   vecteur ne pretend le contraire (decision Matteo, sans reserve de contraste). Le piege evite : le
   check de contraste ne serait PAS devenu rouge, il aurait lu l'ombre au lieu du contour et serait
   reste vert en changeant de sujet. Remplace par une garantie de FORME qui rougit dans les deux sens
   (une seule ombre : neuf = contour revenu, zero = horloge a plat) et un releve SANS SEUIL qui garde
   les ratios dans la trace. `C6`, temoin du contour, retire avec son motif ecrit ; `C3` gagne
   l'exigence que `--ciel-contour` ne revienne pas sans decision.
6. L'etat ARRETE passe de la trame de tirets a une ligne plate attenuee ; la classe est renommee
   `rk-sismo-silence` (elle s'appelait `rk-sismo-tirets` et il n'y a plus de tirets).
7. La colonne de droite d'un agent ARRETE perd le creux hachure des jetons ; "arret" prend la ligne de
   tete (14 px encre vive au lieu de 10 px attenue). Borne aux arretes : un VIVANT sans usage mesure
   garde son creux, et le check mesure les DEUX moities pour qu'un retrait trop large se voie.

**Preuves (12/09).** `tsc` et `vite build` exit 0 ; `test:unit` **351/351** ; `verify:ciel` 42,
`verify:flotte` 30, `verify:accord` 27, tableau de bord 16, `verify:budget` 8 (p95 17 ms, 0 mise en
page), `verify:contraste` 9 (**0 texte sous le seuil AA**), `verify:rideau` 46, `verify:theme` 22 :
VERTS. `verify:berlioz` **28 OK / 4 FAIL, MEMES noms** que la reference (`DEFAUT-1 planning`,
`DEFAUT-1 fiche`, `24-ordre-clos`, `25-backlog-chantier`), zero nouveau rouge. Leviers
`ciel-toujours-jour` et `flotte-arret-muet` : rougissent toujours. Captures : les **4 ciels** ajoutes
au jeu (aube, jour, crepuscule, nuit, demande de Matteo pour juger le point 5 a la recette) ; 16 des
26 captures berlioz identiques a l'octet a `main`, et sur les 10 qui changent, 2 sont ETRANGERES au
lot (`06` : date de creation du decor, 11 -> 12 sept. ; `11` : sonde horodatee), comme les 6 du
rideau (heure reelle, deja nomme plus haut).

### NON MESURE : la regression visuelle est ENTIEREMENT rouge, et c'est ANTERIEUR a ce lot

`visual.spec.mjs` rend **11 echecs sur 11**, y compris sur des surfaces que ce lot ne touche pas :
`panneau rituels vide`, `panneau canaux vide`, `creation d'agent`, `role-pairs`, `cartes provider`,
`tableau de bord projet`, `vue mobile`. Deux d'entre eux ne comparent meme plus une image, ils
expirent sur un element devenu invisible (`role-pairs`, `reglages-cartes-provider`).

**L'attribution est mesuree, pas supposee.** `git merge-base --is-ancestor` etablit que
`accueil-tableau-de-bord.png` et `accueil-arbitrages.png` datent de `3b83201` (08/09) et que **15
commits** touchant le ciel, le tableau de bord et le CSS sont passes depuis - dont la refonte
complete du ciel V7 (`beb0f37`, 11/09). Le diff le montre a l'oeil : l'attendu est l'ANCIEN bandeau
horizontal en charte claire, le recu est le ciel V7 a bandes franches. Ce ne sont pas deux etats
d'une meme surface. Aucune baseline n'a ete regeneree depuis les refontes des 10 et 11/09 (dates :
26/07, 02/08, 20/08, 21/08, 08/09, 09/09, 10/09).

**RIEN N'EST REGENERE ICI, et c'est la decision.** Repeindre des baselines que personne n'a nommees
est le geste large qui a deja coute une fois (PR #13, `--update-snapshots` sur la suite entiere).
Ce qu'il faudra faire, et qui appartient a Matteo : regenerer les 18 baselines APRES avoir REGARDE
chaque image - une baseline enregistre ce qui EST, jamais ce qui devrait etre, et la relire est le
seul moment ou elle mesure quelque chose.

**Autre chose, vue a l'oracle et NON traitee ici (hors perimetre, preexistante)** : sur les quatre
ciels, la carte "Aujourd'hui" est COUPEE en bas (le 3e mail, "FFF / Hier", est tronque par le bord
de la carte). Identique sur la capture de `main` : ce lot ne l'introduit pas et n'y touche pas.

**Non reproduit, non explique** : deux runs de la suite visuelle ont ete tues par le superviseur de
tache ("low on memory") AVANT toute sortie, alors que la mesure prise juste apres montrait 3,4 Gi
disponibles et que le meme test, relance seul, passe en 2,7 s pour 16 Mo. La cause reste inconnue ;
elle est ecrite ici pour ne pas etre re-decouverte de zero.

**FINITIONS D'ACCUEIL du 2026-09-12 (ordre `2026-09-12-1516`, 3 points demandes apres la recette).
LES TROIS SONT LIVRES.** Branche `feature/berlioz-accueil-finitions`.

Les points 1 et 3 ont d'abord ete BLOQUES par moi, mesures a l'appui, parce qu'ils retiraient plus
que ce que leur enonce laissait voir. Matteo a tranche : **"Non on supprime, on reviendra dessus
apres, je m'en occuperai."** Suppression franche des deux, pertes assumees, reprise par lui plus
tard. Ce qui suit ancre ces pertes pour que la reprise ne reparte pas de zero.

**Point 2 - le ciel respire.** Padding de la rangee `30px 26px` -> `40px 30px 36px`, gap 24 -> 28,
listes `creneaux / mails / notes` 132 / 138 / 168 -> 170 / **178** / 212, et une MARGE de 16 px avant
la flotte (en marge et non en padding : elle tombe au-dessus du filet, donc l'air est entre le ciel et
la separation ; un padding l'aurait mis dans la flotte). Sous 800 px de haut, la media query rend la
place au registre - valeurs a 22/26/20, listes a 110/104/132, marge ramenee a 8 : le petit ecran ne
paie pas l'aisance du grand.

**CE QUI BORNE LE DOSAGE, et ce n'est pas un gout.** `verify:ciel` exige que le premier agent reste
ATTEINT sous le ciel aux trois tailles, et la taille contraignante est 1024 x 700. Mesures avant ->
apres : 1024 x 700, ciel 272 -> 290 px et premier agent 523 -> 540 px sur 700 ; 1440 x 900, ciel
342 -> 380 px et agent 658 -> 684 sur 900 ; 2560 x 1440, agent 928 -> 954 sur 1440. La marge restait
de 160 px au plus serre.

**LE DEFAUT "CARTE AUJOURD'HUI COUPEE EN BAS" EST RESOLU, avec sa nuance.** Il etait nomme plus haut
comme preexistant. Sa cause etait `.rk-ciel-mails { max-height: 138px }` : deux mails tenaient, le
troisieme etait tranche a mi-hauteur ("FFF" et "Hier" sans l'objet). A 178 px les trois tiennent.
- **1440 et 2560** : les trois mails sont rendus entiers, le defaut a disparu.
- **1024 x 700** : la media query en garde deux, ENTIERS, plus un defilement. Le rendu ampute a
  disparu ; la borne de place demeure, par la decision anterieure "sous 800 px, le ciel rend de la
  place au registre". On ne force pas les trois a 700 px de haut : ce serait reprendre au registre la
  place que ce lot vient de lui laisser.

**Preuves (12/09).** `tsc` + `vite build` exit 0 ; `test:unit` **351/351** ; `verify:ciel` 42,
`accueil-tableau-de-bord` 16, `verify:flotte` 30, `verify:accord` 27 VERTS - le check de charniere
d'`accord` montre le decalage assume : ciel jusqu'a 356, zone qui s'arrete a 734 sous un registre a
750, et le registre recoit toujours le clic. `verify:berlioz` **28 OK / 4 FAIL, MEMES noms** que la
reference, zero nouveau rouge. AUCUNE baseline regeneree (D8, lot 7).

### Points 1 et 3 : SUPPRIMES sur decision de Matteo - ce qui est perdu, et par ou reprendre

Les deux retraits sont faits franchement. Ce qui suit n'est pas un regret : c'est l'ancrage de la
reprise que Matteo a annoncee ("on reviendra dessus apres, je m'en occuperai"). **Les garanties ont
ete RETOURNEES, pas supprimees** : chaque comportement decide est desormais assere en propre, sinon
il serait devenu un comportement orphelin que le premier passant "repare".

**Point 1 - la petite horloge de la barre haute est retiree.** Deux pertes, mesurees avant le geste :
- **Il n'y a plus d'heure hors de l'accueil.** Le ciel n'existe que sur l'onglet Accueil ET seulement
  si `order.length > 0`. Sur **Planning, Graphe, Projets, Reglages**, et au **tout premier lancement**
  (ou c'est `FirstLaunch` qui s'affiche), l'application ne montre plus l'heure nulle part.
- **Le rideau de chargement a perdu sa cible de repli.** `CIBLES_HORLOGE` n'a plus qu'une entree, la
  grande horloge du ciel. Au premier lancement il n'y a pas de ciel : le rideau **COUPE au lieu de
  voler**. `rideau.verif` R1 et G2 ont ete RETOURNES pour asserter cette coupe ; `theme-bascule` exige
  l'absence de l'horloge, et son controle positif ne tient plus qu'au compteur d'agents (nomme sur
  place).
- **Option de reprise, prete a l'emploi : (b) le masquage CONDITIONNEL** - garder l'horloge dans la
  barre et la masquer seulement quand la grande horloge est a l'ecran (onglet accueil + au moins un
  agent). Le doublon disparait la ou il gene, l'heure reste partout ailleurs, et le rideau retrouve
  son repli. Cout connu : R3 exige aujourd'hui une seule horloge a l'atterrissage, il faudrait
  re-traiter l'ordre des deux (le vol arrive sur une horloge qui se retire juste apres).

**Point 3 - le ChipEtat est retire de la flotte.** Deux indistinctions creees, la seconde etant la
plus lourde :
- **ENDORMI n'est plus distinct d'ARRETE.** Nom, traits du sismographe, avatar et colonne de droite
  sont IDENTIQUES pour les deux (`droiteLigne` pose `arrete = etat === "arrete" || etat ===
  "endormi"`). La seule difference restante est `border-style: dashed` sur une prise de 9 px : une
  distinction a la loupe, pas a l'oeil.
- **ERREUR n'est plus distinct d'ARRETE, et personne ne l'avait anticipe.** `etatLigne` mappe
  `stopped` ET `error` sur `"arrete"` ; le chip etait le seul endroit de la flotte qui separait les
  deux, par son orange. **Consequence a dire sans detour : une panne d'agent ne se voit plus sur
  l'ecran d'accueil**, c'est-a-dire sur celui qu'on regarde le matin pour savoir ce qui va mal. Elle
  reste visible dans la fiche de l'agent (`AgentPane`, `PanneauAgent`), ou le chip demeure.
- **Option de reprise, prete a l'emploi : (c) trois signes sur la prise du sismographe** - prise
  pleine pour arrete, en tirets pour endormi, ORANGE pour erreur, avec un check qui mesure les trois.
  Cout connu : ca deplace l'information dans un signe qu'il faut apprendre au lieu d'un mot qu'on lit.
- `flotte.verif` exige desormais qu'AUCUNE ligne ne porte de chip : l'absence est gardee, elle ne se
  comblera pas toute seule.

**Preuves des points 1 et 3.** `verify:rideau` **46 VERTES**, dont les trois checks RETOURNES : "R1
sans agent et sans horloge de barre : le rideau COUPE au lieu de voler, faute de cible", "R1 l'horloge
de la barre haute n'existe plus", "G2 1024 x 700 : la barre ne porte plus d'horloge, et sans cible le
rideau COUPE". `verify:theme` **22**, dont "a 1024 la barre ne porte plus d'horloge".
`verify:barre` **38**. `verify:flotte` **31**, dont "1 aucune ligne ne porte de chip d'etat".

**UNE NUANCE D'HONNETETE SUR UN SEUIL QUE J'AI BAISSE.** Le controle positif de `verify:theme`
comptait les porteurs de `data-chiffre` et exigeait `>= 2`, motif ecrit : l'horloge et le compteur
d'agents sont "toujours rendus", contrairement aux pourcentages de quota qui dependent d'un appel
reseau reel. En retirant l'horloge j'ai passe ce seuil a `>= 1`, en anticipant un rouge. **Le run
montre 3 porteurs** (`quota-cinq-heures`, `quota-sept-jours`, `agents`) : les quotas etaient la ce
jour-la, donc le seuil a 2 n'aurait PAS rougi. Ma baisse n'etait pas exigee par la mesure.

Elle reste juste sur le fond - il ne demeure qu'UN porteur inconditionnel, le compteur d'agents, les
deux autres pouvant manquer un jour ou l'endpoint usage repond 429 - mais il faut lire ce seuil pour
ce qu'il est devenu : une garantie sans marge. Le jour ou le compteur d'agents bougera a son tour,
c'est un porteur qu'il faudra reposer, pas le seuil qu'il faudra baisser encore. C'est ecrit dans le
vecteur, a l'endroit ou quelqu'un le lira.

**Le defaut "carte Aujourd'hui coupee en bas", nomme plus haut comme preexistant, est RESOLU par le
point 2** (voir sa nuance 1440/2560 contre 1024 x 700). Il n'est plus a reprendre.

**Lot 3a, le socle V7 du Planning** (ordre `2026-09-12-1754`, premiere sous-PR du lot 3). Base main
`f46c5a4`. La decoupe de l'ordre a ete CONTRE-PROPOSEE et acceptee par Jarvis le 12/09 : 3a socle /
3b fiche derivee / 3c cas laids / 3d glisser, au lieu de 3a socle / 3b gestes / 3c glisser et fiche /
3d cas laids. **3d a ete ANNULE le jour meme** par Matteo (voir plus bas) : le lot 3 est donc
3a + 3b + 3c, terminus. Motif de la contre-proposition, mesure avant de coder : le perimetre FONCTIONNEL du lot 3 etait deja livre pour
l'essentiel - 4 colonnes, cartes par agent, clore (bouton "archiver") et rouvrir (fiche), badge "sur
main", colonne vide, fiche a chronologie et dependances (`Planning.tsx` 387 l.,
`colonnes-planning.mjs` 187 l. et ses 18 tests dont 4 leviers, `FicheOrdre.tsx` 191 l.). Le lot 3 est
donc un RESTYLE plus deux manques reels, et la decoupe d'origine decoupait du travail deja fait. Le
glisser etait mis en dernier parce qu'il etait le seul bloque sur une decision produit ; cette
decision est tombee le 12/09 et elle le SUPPRIME. Commits `5d8a769` (code), `8b26361` et `848358a`
(captures avant et apres), `b2477f8` (backlog), plus l'amendement de spec de ce lot.

Ce que 3a change, et rien d'autre : aplat orange plein sur l'en-tete de la colonne Bloquee (maquette
`.col--block`), compteur en puce encadree, inverse sur En cours ; cartes passees au composant maison
`.rk-carte` (feuille plus filet plein `--rk-rule`) avec ombre dure d'encre sur En cours et ombre dure
ORANGE sur Bloquee ; ligne projet en tete de chaque carte d'ordre (`.card-proj`), rendue par
`libelleProjet` ; badge d'agent descendu au pied de carte avec l'identifiant d'ordre.

**Une classe de plus dans le systeme, et pourquoi elle est justifiee.** `.rk-ombre-dure` ne sait
faire qu'une ombre d'encre, et la regle `box-shadow: none !important` de `@layer base` mange toute
ombre posee en utilitaire : une ombre orange DOIT passer par une classe qui leve cette regle. D'ou
`.rk-ombre-dure--accent`, meme decalage (`--rk-ombre-dure`, 6 px 6 px 0), reservee a ce qui attend une
decision. La maison decale de 6 px la ou la maquette en met 5 : un seul systeme, pas deux.

**Le contraste prime sur la maquette.** La maquette pose du papier sur l'aplat orange (2,85:1, sous
le seuil AA). L'app a tranche l'inverse au lot 0b et la mesure vaut ici : encre sur orange
(`--rk-accent-fg`, 5,37:1) pour le libelle, `--rk-accent-txt` (#BE3B06, 4,64:1) pour le chiffre du
compteur sur papier. Le 2,85:1 n'est pas recopie.

**Trois ecarts ASSUMES a la maquette, nommes plutot que subis (D7).** Les cartes Livree ne sont PAS
estompees alors que la maquette met `opacity: .55` sur toute la colonne : dans l'app l'estompe
appartient a l'etat ARCHIVEE (`clos`), et estomper une livree dirait "rien a faire" alors qu'un geste
y est justement attendu. Aucune ligne projet sur les cartes de BACKLOG : un chantier pousse par un
agent vaut `{ref, titre}` et rien d'autre (schema minimal, `projection-planning.mjs`), la maquette en
dessine une, cette donnee n'a pas de source. Le KPI de pied de carte de la maquette (contexte, duree,
heure) n'est pas pose, hors perimetre du socle ; sa source existe (`blocked.at`, `done_at`,
`contexte-detail`) et il est nomme ici pour ne pas etre perdu.

**DEFAUT-1 N'EST PAS FERME, et c'est MA prediction qui etait fausse.** J'avais annonce a Jarvis que
la ligne projet le fermerait gratuitement, et il avait route son ordre la-dessus. Mesure faite avant
de coder, sonde node pure sur `deriverColonnes` avec temoin positif dans le meme run : un ordre
`acked` apparait en "En cours", le MEME ordre en `dispatched` n'apparait dans AUCUNE colonne. Le
decor ne pose qu'une enveloppe pour `2026-07-26-1000-vigie-sans-projet` (aucun ack, blocked ni done) :
il reste dispatched. Il n'y a donc pas de carte a etiqueter, et la fiche ne s'ouvre jamais. Le bug
historique (`non-classe` contre `__non-classe__`) avait bien ete corrige par `non-classe.mjs` ; le
vecteur rougissait depuis pour une autre cause, jamais diagnostiquee. **Sa troisieme assertion
("`__non-classe__` n'est jamais rendu a l'ecran") est VERTE SUR LA CHAINE VIDE** : les trois appels
sont enchaines en `.catch(() => {})` et lisent `textContent ?? ""`. Elle ne prouve rien aujourd'hui,
et c'est un faux-vert degenere a nommer, pas a exploiter. La cause reelle est une question de
DERIVATION - quels ordres entrent dans quelle colonne - qui touche `colonnes-planning.mjs`, ses 18
tests et la parite bureau/mobile de `plan-sur-planning` : un chantier, pas un restyle. Portee a
Matteo, qui a TRANCHE le 12/09 : **un ordre dispatche-pas-encore-accuse ne se montre PAS au
Planning.** Que personne ne le re-ajoute dans six mois - c'est une decision, pas un oubli.

**Consequence : `DEFAUT-1 planning` est un vecteur MORT.** Il assert la presence d'une carte que le
produit a decide de ne jamais rendre. Il rejoint le sweep avec `24-ordre-clos`,
`25-backlog-chantier`, `plan-sur-planning` B2 (porte `data-groupe-agent` disparue) et
`verify:filtres` C2/C3.

**`DEFAUT-1 fiche` est mort AUSSI, et non, le correctif de gel de 3b ne le fermera pas.** Jarvis
supposait l'inverse ; la mesure dit non. Ce vecteur n'atteint la fiche qu'en cliquant la carte du
planning, et cette carte n'existera jamais. Mesure du decor (12/09) : quatre ordres y sont poses, un
SEUL est sans projet (`2026-07-26-1000-vigie-sans-projet`) et c'est precisement le dispatche. Il n'y
a donc aucun chemin vers une fiche sans projet, et le gel est une propriete sans rapport.
La PROPRIETE, elle, est VIVANTE et deja tenue : `FicheOrdre.tsx` rend "non rattache a un projet" des
que `libelleProjet` rend `null`. Ce n'est donc pas la propriete qu'il faut retirer, c'est le vecteur
qu'il faut re-router. **Reparation proposee au sweep, une ligne de decor** : poser un `order-ack`
sur `vigie-sans-projet` pour qu'il ait une carte legitime en "En cours". Les deux assertions
redeviennent exercables, et la ligne projet posee par ce lot fait passer celle du planning. Cela ne
contredit pas la decision de Matteo, qui porte sur les dispatches-pas-accuses et non sur les accuses
sans projet. Hors lot 3.

**Preuves du lot 3a** (12/09, allegement pt8 : vecteurs du lot, `verify:berlioz`, `test:unit` ; la
regression complete tournera a la derniere sous-PR du lot 3). Reference prise DANS LE WORKTREE sur
main `f46c5a4`, avant la premiere edition, et re-mesuree plutot que reprise de la veille. Les rouges
sont compares NOM A NOM dans les deux sens - un total identique peut cacher un vert perdu contre un
rouge gagne :
- `verify:berlioz` **28 OK / 4 FAIL avant ET apres, memes noms** (`DEFAUT-1 planning`, `DEFAUT-1
  fiche`, `24-ordre-clos`, `25-backlog-chantier`) : aucun nouveau rouge, et aucun vert perdu.
- `plan-sur-planning` **13 OK / 1 FAIL** avant et apres, inchange. Le rouge est B2, une PRECONDITION
  ("le bureau rend une ligne de plan par agent : 0"). A noter, parce que ca change ce que valent ses
  verts : B4 passe en affichant `bureau=undefined`, donc sur une comparaison dont un cote est vide.
- `surfaces-filtrantes` **14 OK / 2 FAIL** avant et apres, inchange (C2 et C3). C3 est le TEMOIN du
  vecteur : son rouge rend celui de C2 non interpretable, ce qui confirme le classement en vecteur
  mort. Mesure liee : `data-arbitrages-de` et `data-groupe-agent` n'existent plus du tout dans `src/`
  (grep a zero) - les deux vecteurs visent des portes retirees par le Lot D du 26/08.
- `test:unit` **351/351**, `tsc --noEmit` exit 0.
- **Le seul temoin qui sait voir ce lot est VISUEL, et il faut le dire** : les quatre suites etaient
  deja a l'identique AVANT l'edition, elles sont aveugles a l'apparence. Un restyle prouve par elles
  seules serait un vert qui ne mesure pas ce qu'on livre. Captures `avant/20-planning.png` et
  `apres/20-planning.png` relues a l'oeil : l'aplat orange, les ombres dures et la ligne projet y
  sont, et l'avant ne les a pas.
- **Aucune garantie nouvelle falsifiable n'est introduite** (presentation pure). Je ne fabrique pas un
  levier pour faire du chiffre : il prouverait autre chose. La seule propriete produit ajoutee, "un
  ordre sans projet le dit", repose sur `libelleProjet`, ecriture UNIQUE deja garantie par
  `non-classe.mjs`. Le jour ou un ordre non classe aura une carte (decision DEFAUT-1), elle devient
  exercable par vecteur et doit l'etre.

Portes conservees, verifiees avant de restyler : `data-surface="planning"`, la carte reste un
`<button>` portant son titre en texte (`berlioz-surfaces` l.526 et l.548 cliquent par le titre),
`data-attend`, `data-badge-sur-main`, `data-plan`, `data-agent`.

**OUVERT - ce que le lot 3a laisse, nomme.**
- DEFAUT-1 planning et DEFAUT-1 fiche : rouges, cause diagnostiquee et decision PRISE (ci-dessus).
  Les deux sont des vecteurs morts et relevent du sweep, pas du lot 3. Ne pas les re-diagnostiquer,
  la mesure est faite ; la reparation par le decor est ecrite plus haut.
- Le KPI de pied de carte (contexte, duree, heure) : source identifiee, non pose.
- Le debordement "vingt livres" et le cas "agent sans ordre" : 3c.
- La fiche d'ordre est encore FIGEE (`RosterWindow.tsx` l.92, un `OrderView` dans un `useState` jamais
  re-derive ; l'aval, lui, est re-derive de `state.ordres`). Defaut du bureau que le mobile a deja
  ferme et que `verify/mobile-fiche-ordre.verif.mjs` nomme comme tel : c'est le coeur de 3b.
- Le glisser un chantier vers un ordre N'EXISTE PAS au bureau, contrairement a ce qu'affirme la spec
  §3 l.78 ("l'app les a") : 0 occurrence de `draggable|onDragStart|onDrop|dataTransfer` dans `src/`,
  et le front n'appelle que `order.list`, `order.clore`, `order.rouvrir`. Le verbe moteur existe
  (`order.dispatch`, `supervisor.mjs` l.4700, emetteur force a `POSTE_SLUG`, exige `to` enregistre et
  `title`, ne devine jamais le projet). Ce qui manque est la porte UI ET une decision : la cible du
  geste decidee le 26/07 etait un AGENT, or le kanban du Lot D n'a plus de lignes d'agent, et une
  carte de chantier ne porte ni destinataire ni projet a preremplir. 3d, en attente de Matteo.
- NON MESURE : WebView2 ; le rendu en mode sombre du nouvel aplat orange et de l'ombre orange (les
  jetons sont definis dans les deux themes, `--rk-accent-fg` reste l'encre `#171614` en sombre, mais
  aucune capture sombre n'a ete prise) ; le tableau a 1024 x 700 et a 2560 (capture prise a 1440).

**Lot 3b, la fiche d'ordre qui ne se fige plus** (ordre `2026-09-12-1754`, deuxieme sous-PR du lot 3).
Base main `ac2deb8` (3a en production). Le lot ne touche ni le Planning ni la maquette : il ferme un
defaut de RENDU que le telephone avait deja ferme de son cote, et dont son vecteur designait le
bureau comme le porteur (`verify/mobile-fiche-ordre.verif.mjs`, garanties D et E, qui cite
`RosterWindow.tsx`).

**Le defaut, mesure.** `RosterWindow.tsx` tenait la fiche ouverte dans un `useState<OrderView>` :
un objet COPIE au moment du clic et jamais re-derive. Un ordre clos, debloque ou livre pendant que
sa fiche etait ouverte n'y changeait rien, et le pied proposait encore "Marquer clos" sur un ordre
deja clos. Pire que perime : l'ecran etait a MOITIE frais, l'aval etant bien filtre sur la liste du
moment mais a travers les `aval_ids` de la COPIE - une chronologie perimee a cote d'une liste
fraiche, sans que rien ne dise laquelle croire.

**Le correctif.** On garde l'IDENTIFIANT (`ficheId`), on derive au rendu depuis `state.ordres`, et
l'aval se derive de la fiche FRAICHE. Les deux selecteurs vivent dans un module pur neuf,
`src/lib/fiche-ordre.mjs` (+ sa declaration `.d.mts` : la convention de la maison est un `.d.mts`
par selecteur consomme depuis TypeScript, et le ratio repasse a 38/38 - `tsc` l'exige, il a rougi
en TS7016 tant qu'elle manquait). Patron repris du telephone, qui garde `ordreOuvert` et retrouve
son ordre a chaque rendu.

**UNE PRECISION DE VOCABULAIRE, et elle compte.** Le vecteur mobile dit "rendue depuis la liste
fraiche A CHAQUE TICK". **Au bureau il n'y a pas de tick** : `state.ordres` n'est jamais sonde, il
se relit sur un EVENEMENT moteur reel (`project.changed`, `approval.decided`, `approval.requested`,
et apres un clore ou un rouvrir), ce que `useRoster.ts` revendique explicitement. Degeler la fiche
supprime la peremption de la COPIE, pas la cadence des evenements. Reprendre "frais a chaque tick"
aurait ecrit dans une PR une promesse que le mecanisme ne tient pas.

**AUCUN EFFET DE NETTOYAGE N'EST AJOUTE, et c'est une decision.** Le telephone remet son
`ordreOuvert` a `null` quand l'ordre disparait. Ici la derivation rend deja `null`, donc la fiche se
ferme ; remettre `ficheId` a null EN PLUS n'aurait aucun effet observable, puisque le bus est en
ajout seul et qu'un ordre ne peut pas disparaitre puis revenir. De la machinerie qu'on ne peut pas
exercer n'est pas une garantie de plus, c'est du code de plus.

**La garantie "la fiche ne survit pas a son referent" N'EST PAS EXERCABLE PAR LE NAVIGATEUR**, et
c'est dit plutot que contourne : `tousLesOrdres` derive de `readAllEnvelopes` (bus en AJOUT SEUL) et
il n'existe AUCUN verbe de retrait - grep a zero sur
`order.delete|order.retrait|supprimerOrdre|retirerOrdre` dans `sidecar/src/`, le 12/09. Un ordre ne
quitte jamais la liste. Fabriquer une disparition aurait prouve autre chose que ce qui peut arriver.
Elle est donc prouvee LA OU elle peut l'etre, a l'unite (`fiche-ordre.test.mjs`, cas "E").

**Le levier, et ce qu'il fallait pour qu'il morde.** `fiche-figee-a-l-ouverture` (registre
`uiSabotage.ts`) rend la copie d'ouverture au lieu de la liste : c'est exactement le comportement
d'avant ce lot. Le vecteur joue le MEME scenario avec et sans levier, et le contraste est dans le
texte de la fiche, pas dans un booleen - sans levier, apres la cloture, la fiche affiche "CLOS a
l'instant" et "ROUVRIR" ; sous levier elle reste sur "Clore dit que vous considerez l'affaire
finie".

**Le geste qui change l'ordre vient de DEHORS, et il le fallait.** Le seul geste interne ("Marquer
clos") REFERME la fiche : il ne peut rien prouver sur une fiche qui reste ouverte. La cloture passe
donc par le moteur, et la chaine est reelle de bout en bout - `order.clore` ecrit la cloture ET emet
`project.changed`, evenement sur lequel le front relit `order.list`. L'appel part par la SOCKET DE
LA PAGE et non par celle du vecteur : le pont de dev est mono-client, et un `rpc` du vecteur pendant
qu'une page est ouverte la rendrait sourde pour la suite, sans erreur.

**DEUX DECORS FAUX AVANT LE BON, et les deux rouges parlaient de ma mecanique, pas du produit.**
Ils sont ecrits ici parce que le prochain qui ecrira un vecteur sur cette surface les rencontrera :
(1) les deux scenarios partageaient le meme ordre, or le premier le CLOSAIT et une carte close quitte
"En cours" (`colonnes-planning.mjs`, filtre `!o.clos`) - le second ne trouvait plus rien a cliquer ;
(2) deux ordres distincts mais pour le MEME agent, or "En cours" est un etat COURANT qui garde AU
PLUS UNE carte par agent (l'`acked` le plus recent) - le second ordre mangeait la place du premier.
Chaque scenario a donc son ordre ET son destinataire. Troisieme lecon, sur l'instrument : la premiere
sonde ne rendait que trois booleens, tous faux, et ne se diagnostiquait pas. Elle rend desormais le
TEXTE de la fiche. Une sonde qui jette ce qu'elle a vu ne sert qu'a savoir qu'on a echoue.

**Preuves du lot 3b** (12/09, protocole allege decide par Matteo le 12/09 : par sous-PR
`verify:berlioz` + `test:unit`, la regression COMPLETE une seule fois a la derniere sous-PR (3c), et
la falsification seulement pour un garde-fou reellement neuf - ce lot en a un). Reference prise dans
le worktree sur `ac2deb8` AVANT la premiere edition, rouges ET verts compares nom a nom dans les deux
sens :
- `verify:berlioz` **28 OK / 4 FAIL avant ET apres, memes noms** : aucun nouveau rouge, aucun vert
  perdu. Les 4 rouges restent les connus (`DEFAUT-1 planning`, `DEFAUT-1 fiche`, `24-ordre-clos`,
  `25-backlog-chantier`), tous au sweep.
- `verify:fiche-bureau` (NEUF, `verify/fiche-ordre.verif.mjs`) **8 VERTES**, temoins compris : temoin
  de decor (a l'ouverture l'ordre n'est PAS clos, sinon on mesurerait le decor), les deux checks de
  la garantie, et les deux temoins sous levier.
- `test:unit` **358** (351 + 7 neufs) ; `tsc --noEmit` exit 0.
- NON REJOUES, et c'est le protocole, pas un oubli : `plan-sur-planning` et `surfaces-filtrantes`.
  Ils tournent a la regression complete de 3c.

**OUVERT - ce que le lot 3b laisse, nomme.**
- `DEFAUT-1 fiche` reste ROUGE, et ce lot ne le ferme PAS - contrairement a ce qu'on pouvait esperer
  d'un correctif de la fiche. Ce vecteur n'atteint la fiche qu'en cliquant la carte du planning d'un
  ordre `dispatched`, que Matteo a decide de ne jamais montrer : aucun chemin n'y mene. Sa reparation
  est au sweep, une ligne de decor (un `order-ack` sur `vigie-sans-projet`), et elle est ecrite dans
  l'entree du lot 3a.
- Les cas laids (agent sans ordre, debordement "vingt livres") : 3c, derniere sous-PR du lot.
- NON MESURE : WebView2 ; la fiche en mode sombre ; le comportement quand DEUX fiches se succedent
  sans fermeture intermediaire (un seul `ficheId` a la fois, par construction, mais non exerce).

**Lot 3c, les cas laids - et un mensonge d'interface trouve dans le lot 3a** (ordre
`2026-09-12-1754`, troisieme et DERNIERE sous-PR du lot 3). Base main `8fa5540`.

**LES DEUX CAS LAIDS DE L'ORDRE ETAIENT DEJA TENUS, et c'est une mesure, pas une impression.**
Sonde au navigateur sur le code intact, a 1440x900 et 1024x700 : avec 20 cartes en Livree la colonne
DEFILE (2237/789 px a 1440, 2517/589 a 1024), l'en-tete reste visible, et la page ne deborde a
aucune des deux largeurs. Sonde pure sur `deriverColonnes` : un agent sans ordre ni chantier reste
dans les lignes derivees mais ne produit AUCUNE carte - sur un kanban sans lignes d'agent, il est
simplement absent. Il n'y avait donc rien a reparer, et ce lot ne fabrique pas de travail pour se
remplir.

**CE QU'IL Y AVAIT VRAIMENT, ET IL VENAIT DU LOT 3a.** En regardant la capture du tableau VIDE :
la colonne Bloquee gardait son APLAT ORANGE PLEIN alors qu'elle ne contenait aucune carte. Or cet
aplat dit "quelque chose attend une decision" - c'est le seul endroit du tableau ou la couleur porte
un etat, et c'est moi qui l'ai ecrit dans le code au 3a. A zero carte il affirmait donc une alerte
pour rien : l'interface mentait, premier invariant de la spec. Le defaut etait d'autant plus net que
le COMPTEUR, lui, se retirait deja a zero (regle posee au 3a) : l'en-tete etait A MOITIE honnete, le
chiffre se taisait et la couleur d'alarme non.
**Aucune suite ne pouvait le voir** - ni la derivation, ni `verify:berlioz`, ni un test pur. Il
fallait ouvrir l'image. C'est la deuxieme fois dans la journee que le regard donne ce que les suites
ne donnent pas, et ca chiffre le cout de la decision "pas de captures, la recette live est le seul
regard visuel".

**Le correctif** : l'aplat se retire avec son etat (`count > 0`). Le filet, le libelle et la colonne
RESTENT - la colonne existe toujours et se nomme, c'est son ALARME qui n'a plus d'objet. Deux portes
neuves pour que ce soit verifiable sans lire une classe CSS : `data-tete-colonne` et `data-alerte`.

**Le tableau vide n'est PAS decore, et c'est une decision (Matteo via Jarvis, 12/09).** Les quatre
"Aucune carte" restent : chacune est vraie. Aucun message de tableau n'est ajoute pour dire
LAQUELLE des absences c'est - distinguer aucun-agent / agents-oisifs / moteur-muet fabriquerait du
sens, et le moteur muet se dit deja ailleurs (rideau, `states.tsx`), pas sur le planning. Meme
precedent que la zone Repos a trois colonnes, retiree le 04/09. La dedup des quatre libelles
identiques etait TOLEREE par l'arbitrage ; je ne l'ai pas faite - les quatre sont vrais, et changer
pour changer n'est pas une amelioration. J'avais failli copier la phrase "voici le geste suivant" de
`AccueilProjets` et `AutomationsPanel` : c'est faux ici, ces surfaces ont un geste (importer un
dossier, creer un agent), une colonne de planning n'en a aucun - on ne cree pas une carte dans
Backlog, un agent la pousse. C'eut ete inventer un geste inexistant.

**Preuves du lot 3c** (12/09). Reference prise sur `8fa5540` AVANT toute edition ; rouges compares
nom a nom.
- `verify:cas-laids` (NEUF) **23 VERTES**, en quatre phases et quatre ponts successifs. La mesure
  porte sur la COULEUR PEINTE et pas seulement sur mon attribut : a vide, fond
  `rgb(245,245,242)` (la feuille) et `data-alerte=non` ; avec une carte bloquee, fond
  `rgb(255,74,0)` (l'orange V7) et `data-alerte=oui`. **Le temoin positif est le coeur du lot** :
  sans lui, "pas d'orange a vide" serait vert sur un ecran qui n'aurait PLUS JAMAIS d'orange - on
  aurait remplace un mensonge par une cecite. Sous le levier `bloquee-alerte-a-vide`, l'orange est
  repeint sur une colonne vide et les deux checks A rougissent.
- `verify:berlioz` **28 OK / 4 FAIL avant ET apres, memes noms**. `verify:fiche-bureau` (3b) **8/0**.
  `plan-sur-planning` **13/1** (B2, precondition) et `surfaces-filtrantes` **14/2** (C2, C3),
  tous deux a l'identique de leur reference. `test:unit` **358**, `tsc --noEmit` exit 0.
- **NON REJOUEES, nommees avec leur raison** (perimetre arbitre par Jarvis le 12/09, consigne de
  Matteo "on va a l'essentiel") : les suites purement MOBILES - `verify:planning`, `verify:droits`,
  `verify:refonte`, `verify:cablage`, `verify:tailnet`, `verify:fiche`. Le mobile est hors chantier
  (D5) et le lot 3 n'y a pas touche une ligne ; les rejouer aurait brule du quota pour zero signal.
- **`verify:filtres` ne couvre PAS le planning** et ne doit pas etre compte comme tel : son temoin
  C3 est rouge, donc le rouge de C2 n'est pas interpretable, et C1 est vert par accident (voir plus
  haut dans ce document, bloc `verify:filtres`). Rejoue pour le compte, pas pour la couverture.

**OUVERT - ce que le lot 3c laisse, nomme.**
- Les trois assertions de `verify:filtres` (C1 vert par accident, C2 et C3 rouges) partent au sweep
  ensemble, avec les autres vecteurs morts. Le diagnostic complet de C1 est ecrit plus haut.
- `DEFAUT-1 planning` et `DEFAUT-1 fiche` restent rouges : decision produit prise (un ordre
  dispatche-pas-accuse ne se montre pas), reparation au sweep par une ligne de decor.
- Observation d'outillage, sans consequence mesuree ici : `[dev-bridge] ALERTE mono-client :
  2 connexions simultanees` est apparue trois fois dans la journee (une fois pendant ce vecteur,
  phase 4). Tous les runs concernes sont verts et coherents entre phases, donc rien n'est fausse ;
  c'est note parce qu'une alerte repetee finit par etre du bruit qu'on cesse de lire.
- NON MESURE : WebView2 ; le tableau vide et l'aplat en mode SOMBRE (les jetons sont definis dans
  les deux themes et `--rk-accent-fg` reste l'encre en sombre, mais aucune mesure sombre n'a ete
  prise) ; au-dela de 20 cartes ; la largeur 2560.

**Lot 4a, la vitrine des projets** (ordre `2026-09-13-1225`, premiere sous-PR du lot 4). Base main
`ae93f6a`, worktree `berlioz-wt-lot4`, branche `feature/berlioz-v7-lot4a`.

**La decoupe du lot a ete contre-proposee sur mesure et acceptee** (5 sous-PR au lieu des 3
indicatives, ordre 4a vitrine / 4b fiche / 4d Document / 4c tiroir / 4e animations et regression).
Trois mesures l'ont fondee, et elles distinguent ce lot du lot 3 qui etait un restyle pur :
- le **tiroir fichiers est du NET-NEUF** : `grep -rn "tiroir" src/` rend **0**. Ce que l'app a est
  une section Assets DANS la fiche (`ProjectDashboard.tsx` l.913-967) avec sa propre recherche
  live ; la maquette a un autre objet, `#fdrawer`, tiroir gauche de 480 px avec sa recherche et son
  compteur (INVENTAIRE A.4 zone 6) ;
- la **vue Document pese 1493 lignes** (DocumentView 369 + DocumentEditor 377 + CommentedMarkdown
  514 + ApercuView 233) : ce n'est pas un restyle de fin de lot ;
- l'**alignement des animations doit venir en DERNIER** et pas avec Document, parce qu'il devra
  couvrir aussi les transitions NEUVES du tiroir, qui n'existent pas encore quand on restyle
  Document.

**L'invariant d'animation, mesure plutot que suppose.** La seule animation CONTINUE sur projets et
document est `rk-pulse-slow` (`@keyframes rk-pulse ... infinite`, `index.css` l.461 et 478), a
**trois** endroits : `AssetCard.tsx:115`, `ApercuView.tsx:194`, `DocumentView.tsx:329`. Les **six**
blocs `@media (prefers-reduced-motion: reduce)` d'`index.css` (l.901, 1279, 1411, 1676, 1884, 2198)
couvrent le rideau, le ciel, l'accord, le sismographe, le dock et le fil : **aucun** ne couvre
`rk-pulse-slow`, et aucune des trois surfaces n'utilise `useFenetreVisible`. L'invariant §2 est donc
ouvert sur UN motif, pas sur dix. `rk-rise` et `rk-fade` sont des one-shot (`both`, .34s et .3s),
hors de "animations continues" : intouches. Le chantier est parque en 4e.

**Ce que 4a porte.**
- La grille V7 (`.rk-vitrine`) : `repeat(auto-fill, minmax(280px, 320px))`, gouttiere 24, marge 24,
  et le quadrille de la maquette (deux degrades a 6 % d'encre, pas de 40 px) qui passe par
  `--rk-ink-rgb` et s'inverse donc seul avec le theme.
- La carte : `.rk-carte` (feuille + filet plein) et couverture portee de **132 a 150 px** (V7
  `.pcover`).
- **L'ombre au survol, et pourquoi elle prend cette forme.** `@layer base` pose
  `*:not(.rk-ombre-dure) { box-shadow: none !important }` : un `hover:shadow-[...]` pose sur le
  composant NE SE RENDRAIT PAS, le `!important` de la couche base battant la couche composants quel
  que soit l'ordre des couches. La carte porte donc `.rk-ombre-dure`, documentee comme le LEVEUR de
  cette regle, puis l'ombre est eteinte au repos et rendue au survol - V7 ne l'affiche qu'au survol
  (`.pcard:hover`), une grille ombree en permanence flotterait au lieu de reagir.
- **La porte de creation devient une carte de la grille** (V7 `.pcard--new`, pointille, 196 px mini)
  et elle n'existe plus qu'a UN exemplaire. Elle etait dans l'en-tete ; l'y laisser en plus aurait
  fait deux boutons de meme libelle, et **le harnais n'active pas `strictSelectors`**
  (`verify-kit/harness.mjs` l.175-181 : `newContext` ne le passe pas, defaut Playwright `false`).
  Un selecteur ambigu n'y leve pas, il prend silencieusement le premier du DOM : un vecteur serait
  reste VERT en cliquant l'autre bouton. Elle est aussi sortie de la branche `else` de l'etat vide,
  ou elle ne survivait au "aucun projet" que grace au second exemplaire de l'en-tete.

**RETIRE, nomme (D7).** Le libelle d'etat "Actif / En veille" des cartes de la maquette
(`.pname .on`) n'est PAS porte. Deux raisons, et la seconde est une decision : il n'a aucune source
(`Project` = slug, name, description, logo - le statut vit dans `Metadonnees`, cote digest, donc le
porter demanderait un champ de plus sur `project.list`) ; et **arbitrage C du 13/09, tranche par
Matteo** : chip abandonne sur la vitrine, conserve sur la fiche. Le rouvrir demanderait TROIS gestes
et pas un - champ moteur, reouverture de la decision produit, et reecriture de l'assertion de garde
d'`accueil-projets.verif.mjs` l.243-259, qui tient structurellement "carte = nom + description,
rien d'autre".

**Preuve.**
- Baseline PRISE A L'OUVERTURE, dans le worktree, avant toute modification de surface :
  `accueil-projets` **17/17**, `projets-ui` **18/18**, `verify:berlioz` **28 OK / 4 FAIL**. Sans
  elle, aucun rouge ulterieur n'aurait pu etre attribue.
- Apres 4a, aux memes vecteurs et a la meme forme : `accueil-projets` **17/17**, `projets-ui`
  **18/18**, `verify:berlioz` **28 OK / 4 FAIL, memes noms** (`DEFAUT-1 planning`, `DEFAUT-1 fiche`,
  `24-ordre-clos`, `25-backlog-chantier`, tous deja parques au sweep). `test:unit` **358**,
  `tsc --noEmit` exit 0. Diff : **4 fichiers, 129 insertions, 46 suppressions**.
- **TEMOIN QUE LE VERT PORTE SUR LE NEUF** : la hauteur d'illustration mesuree par le vecteur passe
  de **131 a 149 px** entre les deux passes, et `22-projets.png` figure parmi les captures modifiees
  par le run. Sans ce deplacement, "17/17 avant et apres" serait indistinguable d'un vecteur vert
  sur un bundle perime.
- Aucune garantie NEUVE dans 4a, donc aucune falsification a produire : les deux qui viendront sont
  en 4c (recherche unique du tiroir, compteur reel par famille).

**Outillage ferme en passant.** Les cinq vecteurs des surfaces Projets n'avaient AUCUN script npm
(grep brut sur `package.json` pour `projets-ui|accueil-projets|liens-projet-geste|doc-view|apercu-ouverture`
= 0 occurrence, temoin positif dans le meme run : `berlioz-surfaces`, `planning-cas-laids`,
`fiche-ordre.verif` sortent bien). Sur 185 scripts, l'absence etait specifique a ces cinq. Ajoutes :
`verify:vitrine`, `verify:projets`, `verify:liens`, `verify:doc`, `verify:apercu`.
`capture-vignettes.verif.mjs` est volontairement ECARTE : son propre en-tete le donne pour "outil de
diagnostic, pas un vecteur" et il prend un argument de sortie en ligne de commande ; lui donner un
script le presenterait comme un vecteur du lot.

**Piege d'environnement, a lire avant d'ouvrir le worktree d'un lot.** Un worktree neuf n'a AUCUNE
dependance (`node_modules` et `sidecar/node_modules` sont gitignores separement, l.10 et l.27) et
l'installation de `sidecar` exige `--ignore-workspace`. Sans ce drapeau, pnpm repond
`Already up to date` en ~400 ms, **exit 0**, sur un `node_modules` a **zero** entree : un faux succes
parfait. La premiere baseline est morte dessus, les trois vecteurs rendant
`VERDICT INCOMPLET : 0 assertion(s)`, ce qui se lit a tort comme "les vecteurs sont rouges" alors
qu'ils etaient NON MESURES. Ne jamais conclure d'un `install` sur son code de sortie : compter les
entrees contre l'arbre temoin (5 : `@anthropic-ai`, `@playwright`, `fflate`, `ws`, `zod`).

**OUVERT - ce que 4a laisse, nomme.**
- **Perimetre restreint en cours de route** : la colonne laterale de `Projets.tsx` etait dans le 4a
  acke, elle part en 4b. Raison : elle vit sous le meme `[data-surface="projets"]` que la vitrine, et
  `projets-ui.verif.mjs:295` y clique par un selecteur que le harnais non strict resout en silence.
  Les restyler ensemble aurait bouge l'ordre du DOM sous un selecteur qui ne se plaint jamais.
  Annonce a Jarvis avant le diff, pas decouvert dedans.
- **Une prediction de moi REFUTEE, et elle ne se rattrape pas** : j'avais annonce que
  `projets-ui:295` violerait le mode strict de Playwright, la vitrine et la colonne portant toutes
  deux "Mon Projet". Le vecteur passe 18/18. Ce qui reste etabli est seulement que le harnais est non
  strict ; que ce selecteur matche effectivement deux elements aujourd'hui n'est PAS mesure, c'est une
  inference, et elle est marquee comme telle.
- **Captures avant / apres** : listees au livrable de l'ordre du lot 4, mais Matteo les avait
  retirees au lot 3 le 12/09 ("pas necessaire"), et les captures sont encore suivies par git - un run
  en salit une dizaine par bruit de DPI. Question posee a Jarvis, non tranchee ici ; aucune capture
  n'est donc commitee dans 4a.
- NON MESURE : WebView2 ; le mode SOMBRE de la vitrine ; la largeur 2560 et 1024 ; la recette live
  de Matteo, qui reste le seul regard visuel.

**Lot 4b, la fiche projet V7** (ordre `2026-09-13-1225`, deuxieme sous-PR du lot 4). Base main
`e93e906` (le merge de 4a), branche `feature/berlioz-v7-lot4b`.

**Ce que 4b porte.**
- **Le hero** (V7 `.hero`, 210 px) avec la couverture generee du projet - `illustrationProjet`, meme
  graine `projet:<slug>` que la vitrine : deux graines auraient donne deux visages au meme projet
  selon qu'on le regarde de dehors ou de dedans. La **plaque** mord d'un pixel sur le filet du hero
  (V7 `bottom:-1px`), donc elle est posee SUR l'image et non rangee dessous.
- **La specbar** remplace la barre de pouls de 52 px : Statut (derive), Cree, Derniere activite,
  Agents, et les trois compteurs, chacun gardant sa marque.
- **Le corps en deux colonnes** (V7 `.main`, `1fr` + 380 px) : a gauche ce qui se lit et ce qui
  attend une decision, a droite les objets du projet. Chaque colonne defile pour son compte.
- **L'activite recente a ete SCINDEE** : les commits partent dans un bloc `Depot`, les decisions
  d'approbation restent l'activite. Ce fichier tenait deja ces deux natures pour distinctes ; V7 leur
  donne deux places au lieu d'une.
- `Section` devient un **bandeau** (V7 `.sec-head`), les lignes de backlog des **`.rk-bl-row`**
  numerotees, et l'etat de chargement porte desormais la MEME coquille que la fiche chargee - il
  rendait une barre de 52 px qui n'existe plus nulle part, et il gagne au passage une porte de
  retour qu'il n'avait pas (le seul ecran de la surface sans porte etait celui ou l'on pouvait
  rester le plus longtemps).

**RETIRE, NOMME (D7) - trois fois, et chaque fois faute de source.**
- **Type et Source de la specbar V7.** Arbitrage B du 13/09, tranche par Matteo : "on n'invente pas
  si on n'a pas, donc on ne met pas". `Type` vaut "Projet" en dur dans la maquette et le moteur
  n'expose ni type ni tag ; `Source` y vaut "Vocal Matteo · 19/07 23h53" et RIEN dans
  `ProjectDigest` ne porte la provenance d'un projet. A leur place, la derniere activite, qui elle
  est mesuree.
- **L'horodatage des lignes de backlog** (V7 `.bl-when`). `RegistreItem.at` est, de l'aveu du type
  lui-meme, "la date du fini (fait seulement)", et cette surface rend la face A FAIRE.
  `aggregate.mjs:387` construit d'ailleurs les chantiers ouverts sans `at`. Le remplir aurait
  demande de l'inventer.
- **Le LOGO du projet dans le hero.** La vitrine affiche le logo quand il existe et retombe sur
  l'illustration generee ; la fiche ne le peut pas. `ProjectDigest.project` expose
  `{slug, name, repos, racine, created, archived}` et PAS `logo`, qui ne vit que dans le type
  `Project` de la liste (`useRoster.ts` l.92-102). Le porter demanderait un champ de plus sur le
  digest, cote moteur : hors de ce lot de front.

**ARBITRAGE ASSUME : la barre de langages prend la FORME de V7 et garde les COULEURS de linguist.**
V7 peint ses quatre segments avec des remplissages du systeme (encre, orange, hachure, pointille) ;
le lot 0a a decide noir sur blanc de ne pas resorber les 25 hex linguist de ce fichier - "les visuels
generes sont des images, pas du chrome" - parce que les remapper "rendrait les segments de langage
indiscernables". On prend donc de V7 ce qu'il apporte sans rien detruire : la barre cerclee d'un
filet et des pastilles CARREES cerclees. Le `rounded-full` d'avant etait de toute facon inerte,
`@layer base` posant `border-radius: 0 !important` sur tout ce qui ne porte pas `rk-rond`.

**UNE PORTE DOUBLEE AURAIT ETE UN FAUX VERT.** Le hero porte un retour, et la colonne laterale en a
deja un. Le harnais n'active pas `strictSelectors` (`verify-kit/harness.mjs` l.175-181, defaut
Playwright `false`), donc deux boutons portant `aria-label="Revenir à tous les projets"` auraient ete
departages en SILENCE par l'ordre du DOM, et `accueil-projets.verif.mjs` l.335 serait reste vert en
cliquant l'autre. Le geste est double, la porte ne l'est pas : la plaque porte "Revenir a la vitrine
des projets" et `data-testid="fiche-retour"`. Lequel des deux libelles devient canonique se tranchera
quand la colonne laterale passera au V7.

**Preuve.**
- Baseline PRISE A L'OUVERTURE, sur l'arbre non modifie a `e93e906` : `verify:vitrine` **17/17**,
  `verify:projets` **18/18**, `verify:liens` **9/9**, `verify:berlioz` **28 OK / 4 FAIL**.
- Apres 4b, memes vecteurs et meme forme : **17/17**, **18/18**, **9/9**, **28 OK / 4 FAIL memes
  noms** (les quatre herites du lot 3, deja parques au sweep). `test:unit` **358**, `tsc --noEmit`
  exit 0. Diff : **3 fichiers, 573 insertions, 229 suppressions**.
- Marques contractuelles verifiees au grep AVANT de depenser du harnais, et a l'ecran ensuite :
  `data-surface=tableau-bord-projet` (x2, les deux coquilles), `data-surface=assets`, les trois
  `data-compteur`, `data-statut`, `data-langages`, `data-assets-grille`, `data-arbitrage`.

**LE TEMOIN DE FRAICHEUR, ET DEUX SONDES RATEES AVANT LA BONNE.** C'est la partie du lot qui merite
d'etre lue.
- J'avais designe d'avance comme temoin la longueur du texte de la surface assets (161 caracteres a
  la baseline), en ecrivant que si elle ne bougeait pas, "le vert ne vaut rien". **Elle n'a pas
  bouge.** Diagnostic : la sonde mesure du TEXTE alors que 4b est un changement de STRUCTURE - barre
  de recherche sur deux lignes, grille de 4 a 2 colonnes, section changee de colonne, et pas un
  caractere de contenu modifie. Elle aurait rendu 161 dans les deux mondes : **vraie des deux cotes,
  donc elle ne mesurait rien**. La conclusion juste n'etait pas "le vert est faux" mais "je n'ai
  aucun temoin, il m'en faut un".
- **Deuxieme sonde, ratee autrement** : elle exigeait `grid-cols-2` sur la grille d'assets et a rendu
  "absente". Le produit etait juste - mon decor creait un projet SANS depot, donc
  `assets_scan.disponible` faux et la page rendait "Aucun dossier lie a scanner". J'affirmais une
  marque que mon propre decor rendait impossible.
- **La bonne, enfin** : decor avec un vrai depot, **temoin de decor pose avant la conclusion**
  (3 vignettes rendues, sans quoi "grille absente" ne veut rien dire), et surtout un **controle
  negatif**. Elle vise des marques qui N'EXISTAIENT PAS avant 4b et exige que celle d'AVANT ait
  disparu : hero present et haut de **210 px**, plaque, `fiche-retour`, specbar a **6 cellules**,
  `.rk-fiche-corps`, grille lue `grid grid-cols-2 gap-4`, et **l'ancienne barre `h-[52px]` absente**.
  11 verdicts, tout vert. C'est le controle negatif qui rend la conclusion solide au lieu de
  suggestive : sans lui, un ecran servant les deux codes a la fois passerait.

**OUVERT - ce que 4b laisse, nomme.**
- **La colonne laterale de `Projets.tsx` n'est pas restylee** (resserrement annonce a Jarvis avant le
  diff au 4a, et reconduit ici). Elle vit sous le meme `[data-surface="projets"]` que la vitrine, et
  le harnais non strict resout une ambiguite en silence : elle se traite comme une surface a part.
  C'est la qu'il faudra trancher le libelle canonique du retour.
- **Captures avant / apres** : non commitees, decision Jarvis du 13/09 (coherent avec le retrait de
  Matteo au lot 3, et evite la pollution d'arbre - un run salit une dizaine de PNG par bruit de DPI).
- NON MESURE : WebView2 ; le mode SOMBRE de la fiche ; les largeurs 1024 et 2560, ou la colonne fixe
  de 380 px n'a pas ete eprouvee ; le debordement d'une specbar a six cellules en fenetre etroite ;
  la recette live de Matteo, qui reste le seul regard visuel.

**Lot 4d, la vue Document V7** (ordre `2026-09-13-1225`, troisieme sous-PR du lot 4). Base main
`4fac42c` (le merge de 4b), branche `feature/berlioz-v7-lot4d`. 1493 lignes de surface sur quatre
fichiers : `DocumentView` 369, `DocumentEditor` 377, `CommentedMarkdown` 514, `ApercuView` 233.

**Ce que 4d porte.**
- **La barre de document** (V7 `.dbar`, 52 px, collante) : des CELLULES separees par des filets
  pleins, pas des boutons flottants dans une rangee. `ApercuView` porte LA MEME - deux ecrans
  ouverts par le meme geste depuis la meme grille doivent se poser pareil, sinon ils se lisent
  comme deux endroits differents.
- **Les bandeaux** (V7 `.band`), colles sous la barre, liseré orange de 6 px. La variante `--ro`
  passe le liseré a l'ENCRE, et la distinction porte un sens : la lecture seule est un ETAT, elle
  n'appelle aucun geste, et l'orange reste a ce qui en appelle un.
- **Le corps** en `.rk-doc` : mesure de lecture a 74ch, titres de rang 1 et 2 en display (Archivo
  Black), h2 precede d'un filet, bloc de code en PLEIN D'ENCRE inverse. Le `.txt` prend la meme
  forme mais a 96ch (`.rk-doc--txt`) : un journal brut ne se lit pas a la largeur d'une prose.
- **Le volet des remarques** en `.rk-rail` et ses cartes en `.rk-rem`, avec les guillemets francais
  portes par le CSS (`quotes`) et non tapes dans le JSX, pour qu'ils suivent la langue.

**LES COULEURS DE DIFF DEVIENNENT DES JETONS, et c'est la seule exception au tricolore.** Elle
n'est pas de moi : la maquette la sanctionne en toutes lettres ("seule exception au tricolore :
rouge retrait / vert ajout", `berlioz-document.html` l.163). Elles etaient jusqu'ici ecrites DEUX
FOIS en Tailwind brut - `bg-emerald-500/15` et `bg-red-500/15` dans `CommentedMarkdown` ET dans
`DocumentEditor` - donc hors du systeme, ne suivant ni le theme ni le contraste. `--rk-del` et
`--rk-add` sont poses dans les DEUX themes : les valeurs V7 sont sombres et passeraient sous le
seuil sur le fond de nuit, elles sont donc eclaircies comme `--rk-ok` l'a ete avant elles. **Leur
contraste en sombre n'est PAS mesure** et le commentaire le dit : `verify:contraste` couvre 8
surfaces et pas la vue Document. Les voisins de ce bloc citent des ratios reels ; en inventer un
leur aurait emprunte leur credibilite.

**TROIS CLASSES MORTES TROUVEES EN PASSANT, toutes inertes et jamais signalees par rien.**
`shadow-md` sur le bouton flottant "Commenter" et sur son popover de saisie, `rounded-[2px]` sur la
marque de remarque : `@layer base` annule toute `box-shadow` non nominative et force
`border-radius: 0` hors `.rk-rond`. Ces classes n'ont donc JAMAIS rendu quoi que ce soit depuis
qu'elles ont ete ecrites. Troisieme famille du meme genre dans le lot 4, apres le `rounded-full` de
la barre de langages au 4b. Le seul instrument capable de les attraper etait le regard.

**CE QUI N'EST PAS PORTE, ET C'EST UN GESTE PAS UN STYLE.** V7 fait de Lecture / Edition une paire
de MODES a deux etats (`.mode[aria-pressed]`). L'app a un bouton "Modifier" qui fait entrer en
edition, la sortie se faisant par "Quitter l'edition" cote editeur. Convertir changerait le geste ET
deplacerait la porte `data-testid="modifier"` que les vecteurs connaissent. On prend la FORME de la
barre, pas le geste : le jour ou Matteo voudra la bascule, ce sera une decision produit et pas un
effet de bord de restyle. Meme raison pour la grille d'agents du rail V7 (avatars + etats presses),
laissee au `<select>` actuel : c'est une fonctionnalite, pas une teinte.

**Preuve.**
- Baseline PRISE A L'OUVERTURE sur l'arbre non modifie a `4fac42c` : `verify:doc` **13/13**,
  `verify:apercu` **13/13**, `verify:projets` **18/18**, `verify:berlioz` **28 OK / 4 FAIL**.
- Apres 4d, memes vecteurs : **13/13**, **13/13**, **18/18**, **4 FAIL aux memes noms** (les quatre
  herites du lot 3). `test:unit` **358**, `tsc --noEmit` exit 0. Diff : **5 fichiers**.
- **Sonde de fraicheur, ecrite AVANT de connaitre le resultat des vecteurs** - c'est la correction
  de la faute du lot 4b, ou j'avais choisi mon temoin apres coup pour confirmer. 11 verdicts verts :
  temoin de decor d'abord (document rendu, 109 car., h1 present), puis les marques qui
  N'EXISTAIENT PAS avant 4d - `.rk-dbar` haute de **52 px exactement**, `.rk-doc` bornee a **630 px**
  dans une fenetre de 1440, `.rk-rail`, `.rk-doc--txt` - et un **controle negatif** : le bouton
  Retour ne porte plus `rk-btn-3`, l'ancienne coquille a disparu.
- **Reserve honnete sur ce controle negatif** : il a deux volets, et un seul porte la preuve. Celui
  sur `rk-btn-3` a reellement change d'etat. Celui sur `shadow-md` serait vrai des deux cotes si
  Tailwind ne generait pas cette classe du tout - il ne prouve donc rien, et je ne le compte pas.

**QUATRE JETONS INVENTES, ET CE QUE CA COUTE.** En ecrivant le CSS de ce lot j'ai consomme
`--rk-del`, `--rk-add`, `--rk-accent-rgb` et `--rk-papier` sans qu'aucun soit defini. Un jeton absent
rend la declaration invalide a la valeur calculee, **en silence** : ni `tsc` qui ne lit pas le CSS,
ni les vecteurs qui ne jugent pas une teinte. Trois ont ete rattrapes avant tout commit. **Le
quatrieme etait deja en production** - voir le hotfix ci-dessous. Deux detecteurs ont ete ecrits
pour fermer la porte, chacun avec son controle negatif :
- jetons consommes sans definition -> **0** de mon fait (les deux `--rk-rideau-vol-*` restants sont
  des `var(x, repli)`, forme legitime, faux positifs de l'instrument) ;
- classes definies sans consommateur -> **0** de mon fait. Le premier jet en signalait 20, dont
  **13 a tort** : `Flotte.tsx` compose ses noms a l'execution (`` `rk-sismo-trait--${x.sens}` ``), et
  mon detecteur etait aveugle aux noms construits. Un instrument qui passe son controle negatif sur
  un axe peut rester aveugle sur un autre.
Trois classes de MOI sans consommateur ont ete retirees plutot que gardees "au cas ou"
(`.rk-band--warn`, `.rk-marque--attente`, `.rk-marque--envoyee`) : le composant ne distingue qu'un
seul type de feuille Slate, ces etats n'existaient pas dans le code.

**OUVERT - ce que 4d laisse, nomme.**
- **Trois orphelines ANTERIEURES** subsistent, sans lecteur meme au corpus elargi (`src/`,
  `verify/`, `sidecar/src/`, `index.html`) et noms composes pris en compte :
  `rk-cellule--modele`, `rk-cellule--tour`, `rk-filet-fort`. En production, hors perimetre :
  signalees pour le sweep des vecteurs morts, pas corrigees dans un lot de restyle.
  **Mise a jour du 15/09 soir** : deux des trois etaient fausses. `rk-cellule--modele` et `rk-cellule--tour`
  sont portees par la racine composee `rk-cellule--${c.cle}` (`StatusBar.tsx` l.162) ; seule `rk-filet-fort`
  est orpheline (`verify/jetons-css.verif.mjs` l.117-126, git grep sur `acb31d3`).
- `.rk-rem` et `.rk-pop` ne sont PAS couverts par la sonde : ils demandent une selection de texte et
  une remarque saisie. Les classes de diff non plus : elles demandent un envoi a un agent puis une
  reecriture du fichier. Ces chemins sont tenus par `verify:doc` et les tests d'envoi ; les rejouer
  dans une sonde aurait demande un decor a session SDK, que je m'interdis (zero quota).
- NON MESURE : WebView2 ; le mode SOMBRE de la vue Document, dont les jetons de diff neufs ;
  les largeurs 1024 et 2560 ; la recette live de Matteo, seul regard visuel.

**HOTFIX `--rk-papier`, sorti EN URGENCE PENDANT CE LOT** (PR separee, branche
`fix/jeton-papier-inexistant` depuis `4fac42c`). Le quatrieme jeton invente etait deja merge et
**deploye** : `.rk-plaque { background: var(--rk-papier) }`, introduit par `c476347` au lot 4b. La
plaque du hero n'avait donc AUCUN fond et laissait voir la couverture generee au travers, pendant
que Matteo recettait dessus. Meme classe de defaut sur un second chemin, plus ancien celui-la :
`AccueilProjets.tsx:82` portait `bg-rk-papier`, utilitaire qui ne produit aucune classe faute de
`--color-rk-papier` dans le theme - et j'avais edite cette ligne meme au lot 4a sans la voir.

Corrige en PR courte et dediee plutot qu'enfoui ici (decision Jarvis : un defaut live ne se cache
pas dans un gros lot). **Avec le temoin qui manquait** : il lit la couleur PEINTE
(`getComputedStyle`) et porte sa falsification - le defaut est reinjecte dans la page par
`addStyleTag` et le controle doit rougir. Mesure : plaque peinte `rgb(236, 236, 232)` ; sous le
defaut reinjecte, `rgba(0, 0, 0, 0)`. Temoin de decor pose avant la conclusion (plaque rendue,
240x56 px).

**Pourquoi rien ne l'avait attrape, et c'est la vraie lecon du lot** : `tsc` ne lit pas le CSS, les
vecteurs ne jugent pas une teinte, `verify:contraste` ne couvre pas cette surface, et ma propre
sonde de fraicheur du 4b verifiait la PRESENCE de `.rk-plaque` et jamais sa couleur. Elle serait
restee verte quoi qu'il arrive. C'est exactement le motif consigne apres 4b - une sonde vraie des
deux cotes ne mesure rien - et je l'ai rejoue le lot suivant, sur du code parti en prod. La regle
n'est pas "ajouter un temoin de couleur", c'est : **quand j'ecris une sonde, demander ce qui la
ferait ROUGIR, pas ce qui la ferait passer.**

**Lot 4c, les assets en feuillets et le tiroir fichiers** (ordre `2026-09-13-1225`, quatrieme
sous-PR du lot 4). Base main `ae3d9ba`, branche `feature/berlioz-v7-lot4c`. 547 lignes de surface
(`TiroirFichiers` 168 neuf, `ProjectDashboard` +216, `AssetCard` 91 remaniees, `index.css` +185
dont 7 classes de tiroir et 4 de feuillet) et 379 lignes de vecteur neuf.

**Ce que 4c porte.**
- **Le feuillet B** (V7 `.sheet`, ratio 3:4) remplace un apercu de hauteur fixe a 104 px. Le type
  et la date passent DANS le bandeau du feuillet, ce qui libere la ligne du nom. Les trois apercus
  DECORATIFS de la maquette (`pv--img`, `pv--doc`, `pv--code`) ne sont PAS portes : l'app a le
  contenu reel (`project.asset.preview`), et trois classes de decor par-dessus une mesure auraient
  ete dites par `verify:jetons` - definies, sans porteur.
- **La recherche est UNIQUE** (arbitrage Matteo du 13/09). La fiche garde un apercu NON filtrable
  de six feuillets plus la porte « Tout voir · N » ; le champ vit dans le tiroir, et lui seul.
- **Le tiroir** (V7 `.fdrawer`, 480 px a gauche, Ctrl/Cmd+K, Echap) ne se monte QU'A L'OUVERTURE :
  `AssetCard` demande son apercu au moteur a chaque montage, donc une grille montee en permanence
  ferait un appel par document a chaque ouverture de projet. Ce que cette decision coute est nomme
  et non tu : l'animation de SORTIE.

**LE COMPTE PAR FAMILLE EST REEL, ET LA MAQUETTE MONTRE EXACTEMENT CE QU'IL NE FAUT PAS FAIRE.**
`berlioz-projets.html` l.905-906 calcule `k = total / list.length` puis `Math.round(n.images * k)`,
et donne la troisieme famille par SOUSTRACTION - toute nature inconnue y devient du « code » sans
que rien ne le dise. Elle le fait parce qu'elle n'a que 20 items pour 84 ; nous avons la liste
entiere, donc `k` vaudrait 1 et l'extrapolation est SANS OBJET. Les 13 extensions des familles sont
celles de la table `FAMILLES` retiree le 10/09 (commit `9fbfdd1`) et forment EXACTEMENT la liste
blanche du scan (`TYPES_DOCUMENTS`, scan.mjs l.64-78) - un vecteur exige cette egalite dans les deux
sens, sinon une extension ajoutee au scan tomberait en silence dans « autres ». Le `N · X Mo` se
derive de `bytes` ; le moteur n'a aucun total independant a lui opposer (`counts.assets` sort de la
meme liste, aggregate.mjs l.881), et c'est `assets_scan.tronque` qui porte ce que la liste ignore.

**QUATRE DEFAUTS DE MA MAIN, TOUS TROUVES PAR UN INSTRUMENT ET AUCUN PAR RELECTURE.**
1. **Un levier inerte par la faute de son decor.** `assets-compte-extrapole` rendait VERT :
   mon decor etait trie par chemin et sa premiere moitie (1 image, 1 document, 2 code) avait la
   PROPORTION EXACTE du tout, donc `k=2` rendait le compte vrai. Des familles inegales ne
   suffisaient pas - c'est l'inegalite ENTRE LA MOITIE ET LE TOUT qui fait mordre. Noms prefixes
   `a-h`, les quatre premiers tous du code : le levier rend alors `{code: 8}` contre `{2, 2, 4}`.
2. **Un levier d'UI qui tuait le moteur.** Le vecteur passait `{...process.env}` au pont, donc
   `ROSTER_SABOTAGE=assets-recherche-double` atteignait `dev-bridge.mjs`, dont
   `validateSabotageNames` refuse - a raison - un nom qu'il ne connait pas. Le pont ne demarrait
   jamais : « dev-bridge timeout », zero assertion rendue. Ce n'etait PAS un rouge, c'etait une
   absence de mesure, et le garde de `makeCheck` l'annoncait en toutes lettres (« VERDICT
   INCOMPLET ») pendant que mon propre filtre de sortie ne gardait que les lignes contenant
   « VERIF ». **Deuxieme fois de la journee que je filtre ma propre verification.** Corrige par
   `delete env.ROSTER_SABOTAGE`, le geste deja present a `mobile-planning-agents.verif.mjs` l.266.
3. **Un controle vert pour une raison fausse.** T6 lisait le `textContent` du bouton entier, donc
   l'apercu du fichier colle a son nom : une assertion de recherche y aurait passe sur le CONTENU
   d'un document en croyant juger son nom. Porte nommee `asset-nom`, egalite exacte.
4. **Une orpheline ecrite en passant** (`const PNG_REEL_PLACEHOLDER = null`, avec un commentaire
   annoncant un remplacement inexistant), retiree. `node --check` ne l'aurait jamais vue.

**UN VECTEUR A DEMENAGE, ET CE N'EST PAS UN ASSOUPLISSEMENT.** `capture-vignettes` pose un fichier
par famille - sept - pour photographier ce que rend chaque vignette. L'apercu borne a six aurait
coupe le septieme, et la mesure dit lequel : `note.md`, ecrit en premier donc dernier en tri par
date, et l'un des trois noms que son temoin exige. Monter la borne a sept pour loger ce decor aurait
ete un seuil taille sur un cas, c'est-a-dire une tolerance. Il lit desormais le tiroir, qui porte la
liste complete - ce qu'il mesurait depuis le debut. Contrainte tenue au passage : le tiroir ne porte
pas `data-assets-grille`, car `projets-ui` P2bis exige EXACTEMENT une grille dans la surface assets.

**Preuves.** `verify:tiroir` 15/15 vert. Falsification, mesuree et non supposee :
`assets-recherche-double` fait tomber T2 (1 champ au lieu de 0) et T4 (2 au lieu de 1), et ELLES
SEULES - T7 « l'apercu ne bouge pas » reste vert des deux cotes, ce qui etablit que le temoin de
cette garantie est le COMPTE des champs et non l'insensibilite de l'apercu ; `assets-compte-extrapole`
fait tomber T8 seul, T8bis restant vert a 8/8 parce que la soustraction force la somme - un controle
qui ne verifierait que la somme resterait vert sur des effectifs tous faux. `test:unit` 368/368,
`test:assets-vue:falsify` rouge sur ses trois leviers aux tests attendus (C2 seul sous le troisieme),
`tsc` 0, `verify:jetons` 0 (254 classes definies, 49 jetons, 11 classes neuves toutes portees),
`capture-vignettes` vert sur le tiroir avec ses sept familles, `projets-ui` vert (P2bis : 1 grille),
`verify:apercu` vert, `verify:vitrine` vert, `verify:berlioz` **28 OK / 4 FAIL, MEMES noms que la
reference** (`DEFAUT-1 planning`, `DEFAUT-1 fiche`, `24-ordre-clos`, `25-backlog-chantier`, section
1 de ce fichier l.126-128).

**Dette dite, pas masquee.** Comme ses deux freres `assets-tri-par-chemin` et
`assets-recherche-inerte`, le levier `assets-compte-extrapole` n'a pas d'entree `CASES` dans
`test-falsification.mjs` et rejoint leur liste « DETTE a traiter » journalisee - meme statut que
l'existant, pas une categorie nouvelle. `assets-recherche-double` reste UI-seule et n'est pas au
catalogue moteur : les sept leviers purement interface du depot en sont absents, l'y declarer serait
du decor dans un catalogue qui ne le lit jamais.

**Ce que ce lot NE prouve pas.** La colonne laterale n'est pas dans 4c (sous-PR dediee, apres). Le
rendu a 1024 du tiroir (480 px sur 1024) n'a pas ete eprouve. La recette live de Matteo reste le
seul regard visuel : aucune capture n'est versionnee dans ce lot (les 16 PNG reecrits par mes runs
ne sont pas indexes, comme aux lots 4a a 4d qui en commitent zero).

**Lot 4, retrait de la colonne laterale** (ordre `2026-09-13-1225`, cinquieme sous-PR du lot 4).
Arbitrage D1 de Matteo, 15/09 09h09, relaye par Jarvis : « Oui go 1 on retire la colonne ». Base main
`e786b4e`, branche `feature/berlioz-v7-lot4-colonne`. Code et vecteurs : 12 fichiers, 196 insertions,
100 suppressions (commit `f327b02`), plus cette section.

**Ce que la sous-PR porte.**
- **La colonne laterale de `Projets.tsx` est RETIREE** (240 px : retour, compte, liste, « + Nouveau
  projet »). La maquette V7 desktop n'en a pas : INVENTAIRE A.4, liste en grille, fiche qui revient a
  la liste par sa plaque. La restyler n'avait donc aucune source ; la garder aurait ete un ecart.
- **Le libelle de retour canonique est « Revenir à tous les projets »**, porte par la plaque
  (`fiche-retour`, dans les deux coquilles de la fiche). « Revenir a la vitrine des projets »
  disparait : « vitrine » est notre mot, et un lecteur d'ecran lit l'aria-label.
- **Deux portes neuves dans `verify/portes.mjs`** : `ouvrirProjet(page, slug)` (la carte, par son
  `data-projet`) et `ouvrirCreationProjet(page)` (la carte « + Importer ou créer »).

**MESURE PRISE AVANT DE CODER** (sonde DOM jetable hors depot, arbre `e786b4e` non modifie, 0
erreur console).
- Vitrine : retour de colonne 1, retour de plaque 0. Fiche : « Revenir à tous les projets » 1 (la
  colonne), « Revenir a la vitrine des projets » 1 (la plaque). Sur la vitrine, le retour de colonne
  appelait `selectProject(null)` alors que `selected` etait deja nul (`RosterWindow.tsx` l.396) :
  une porte sans effet sur une des deux surfaces.
- Depuis une fiche : 0 carte de vitrine, et 1 seul bouton portant le nom d'un autre projet, celui de
  la colonne. Changer de projet en un clic n'existait que par elle.
- **LES SEPT CLICS PAR NOM PASSAIENT PAR LA COLONNE.** `[data-surface='projets']
  button:has-text('<nom>')` (projets-ui x2, capture-vignettes, berlioz-surfaces,
  apercu-ouverture-assets x2, tiroir-fichiers) trouvait DEUX boutons sur la vitrine, et le harnais
  non strict cliquait l'entree de colonne. Instrument valide par deux controles positifs dans le
  meme run : un clic explicite sur la carte est lu « carte », un clic explicite sur la colonne est
  lu « colonne ». **Limite** : mesure sur la forme du selecteur avec un decor de sonde, pas rejouee
  vecteur par vecteur. **Consequence** : le repointage sur `data-projet` CHANGE ce que ces vecteurs
  mesurent. Ils ouvraient par la colonne ; ils ouvrent par la carte, qui n'etait jusque-la atteinte
  explicitement que par `accueil-projets` (clic sur `data-projet="cartographie"`).
- A 1024 x 700, fiche ouverte : 784 px avec la colonne (corps « 404px 380px », 1 element tronque),
  1024 px sans (« 644px 380px », 0). Mesure prise en masquant la colonne par style, puis REFAITE sur
  le code final : fiche 1024 px, corps « 644px 380px », 0 element tronque, et la surface projets n'a
  plus qu'un enfant (temoin de la sonde).
- **Contradiction non resolue, dite.** Le 13/09 (lot 4a), ma prediction d'ambiguite sur
  `projets-ui:295` avait ete notee « refutee, 18/18 en strict ». La mesure du jour dit que ce
  selecteur trouvait bien deux boutons. Je ne sais pas ce que l'essai du 13/09 mesurait, et je ne le
  reinterprete pas apres coup.

**DEUX LECTEURS DE LA COLONNE QUE MON INVENTAIRE ANNONCE AVAIT RATES**, trouves par grep avant le
retrait et non par relecture. `projets-ui` P0/P1a lisait et cliquait « + Nouveau projet », et
`intendance-partielle` cliquait `button:has-text('Nouveau projet')`. L'inventaire envoye a Jarvis
citait les sept clics et le retour de `accueil-projets`, pas eux. Au passage, l'attente de P1a
(« la page contient "nouveau projet" ») etait deja vraie AVANT le clic : c'etait le libelle du bouton
qu'on venait de cliquer, celui-la meme que P0 lisait. Elle attend desormais la surface `intendance`.

**D7 - les gestes de la colonne.** Retrouves : le retour (plaque `fiche-retour`), le compte (barre
de la vitrine), « + Nouveau projet » (carte « + Importer ou créer », meme `onNouveauProjet`), l'etat
vide (message de la vitrine). Retires par l'arbitrage D1 : changer de projet depuis une fiche (deux
clics desormais, plaque puis carte), creer un projet depuis une fiche (idem), et le lisere du projet
selectionne, sans objet sans liste.

**Garantie neuve, et sa falsification.** R1 : aucun bouton « Revenir à tous les projets » sur la
vitrine. R2 : exactement un sur la fiche, et son porteur est `fiche-retour` - R2 est aussi le temoin
de R1. Levier UI `projets-retour-double` : le retour retire, rejoue hors de la fiche et sans colonne,
au-dessus du ternaire de `Projets.tsx`. Il reste UI seul, retire de `process.env` avant le demarrage
du pont (lecon du 13/09 sur tiroir-fichiers). **Mesure** : sous le levier, R1 rougit (1 bouton sur la
vitrine) et R2 rougit (`[null,"fiche-retour"]`), ET EUX SEULS - les 17 autres controles du vecteur
restent verts, dont « on peut revenir », puisque la plaque marche toujours : le levier ne casse pas
le geste, il le double.

**Commentaire corrige (une affirmation porteuse cite sa mesure).** `AccueilProjets.tsx` disait de la
carte de creation « elle n'existe QU'ICI ». C'etait faux pour le geste jusqu'au 15/09 (la colonne
portait la meme fonction sous un autre libelle) ; le retrait l'a rendu vrai, et le commentaire le dit
maintenant avec sa date.

**Preuves.** Baseline : les chiffres du lot 4c, pris sur un arbre IDENTIQUE (tree `606f2a7` pour
`f4e0e56` et pour `e786b4e`, mesure du 15/09) - pas de nouvelle baseline. Apres : `tsc` exit 0 ;
`test:unit` **368/368** (= 4c) ; `verify:jetons` **8/8**, 49 jetons definis et consommes, 254 classes
(= 4c : le retrait n'a laisse aucune classe sans porteur) ; `verify:vitrine` **19/19** (les 17 d'avant
plus R1 et R2) ; `verify:projets` **17/17** ; `verify:apercu` **12/12** ; `verify:tiroir` **15/15**
(= 4c) ; `capture-vignettes` **2/2** ; `intendance-partielle` **21/21** ; `verify:contraste` **9/9** ;
`verify:berlioz` **28 OK / 4 FAIL, MEMES noms que la reference** (`DEFAUT-1 planning`, `DEFAUT-1
fiche`, `24-ordre-clos`, `25-backlog-chantier`), `06-tableau-bord-projet` atteint par la nouvelle
porte.

**Un compte qui ne se reproduit pas, dit.** `verify:projets` rend 17 verdicts, et j'avais ecrit 18/18
aux lots 4a et 4b. La source en porte 17 : le dix-huitieme `check(` d'un grep est `s.page.check(...)`
(l.400), qui coche une case. Meme compte sur 4b (`4fac42c`) et sur main. Le 18/18 d'alors ne se
retrouve pas dans la source, et je ne sais pas comment il avait ete compte.

**Bruit classe.** « ALERTE mono-client : 2 connexions simultanees » du pont : 1 pendant la sonde, sur
l'arbre de main AVANT toute modification ; 3 dans `verify:vitrine`, 4 sous levier, 1 dans
`verify:projets`, 6 dans `intendance-partielle`, 1 dans `verify:contraste`, 2 dans `verify:berlioz`.
Aucun verdict n'en depend. **A/B** : `verify:vitrine` rejoue avec les douze fichiers de main poses en
place (temoin : 12 fichiers differents de HEAD) rend 17/17 et 2 alertes ; fichiers restaures depuis
HEAD ensuite (temoin : 0 difference). L'alerte existe donc sur main, dans un vecteur du lot : c'est le
bruit connu du 13/09, pas un effet de cette sous-PR.

**Ce que cette sous-PR NE prouve pas.** La recette live de Matteo. WebView2. Aucune capture n'est
versionnee (les PNG reecrits par les runs ne sont pas indexes, comme aux lots 4a a 4d).

**Lot 4e, les animations de la surface projets alignees sur reduced-motion et la fenetre cachee**
(ordre `2026-09-13-1225`, derniere sous-PR du lot 4). Base main `38d2756`, branche
`feature/berlioz-v7-lot4e`. Code et vecteur : 4 fichiers, 329 insertions, 1 suppression (commit
`d03c27d`), plus cette section.

**Inventaire mesure avant de coder (lecture du 15/09).**

| Animation | Porteurs sur la surface projets | Nature | Avant 4e |
|---|---|---|---|
| `rk-pulse-slow` (`rk-pulse` 1,8 s infinie) | AssetCard l.120 (fiche et tiroir), DocumentView l.387, ApercuView l.199 : les trois « chargement… » | continue | ni pause fenetre cachee, ni coupure reduced-motion |
| `rk-rise` (0,34 s) | cartes de la vitrine (AccueilProjets l.149) | entree | pas coupee |
| `rk-fade` (0,3 s) | feuillet (AssetCard l.104), coquille de chargement de la fiche (ProjectDashboard l.714) | entree | pas coupee |
| `rk-tiroir-entre` (0,3 s) | tiroir | entree | deja coupee sous reduced-motion (lot 4c, l.1232) |

Rien d'autre d'anime dans le lot : le `rk-blink` de `states.tsx` (`Battement`) n'est importe par aucun
fichier du lot 4 (grep, temoin : AgentPane et RosterWindow l'importent) ; `rk-pulse` sans « slow »
vit dans AgentSetup (lot 6) ; le decalage de cadre « fso » de 26 px de la maquette n'existe pas pour
le tiroir.

**Le correctif : une racine, un attribut, un bloc CSS.** `Projets.tsx` pose `data-cache` quand la
fenetre est cachee (`useFenetreVisible`) ; tous les porteurs sont montes sous cette racine et `src`
n'a aucun `createPortal`. `index.css` met en pause les `rk-pulse-slow` sous `[data-cache]` et coupe
`rk-pulse-slow`, `rk-rise` et `rk-fade` sous reduced-motion, CIBLE sur `[data-surface="projets"]`.
Arbitrages de Jarvis du 15/09 : les entrees ponctuelles sont coupees sous reduced-motion comme le
fait deja le depot (tiroir, accord, fil), sans pause en fenetre cachee ; les utilitaires globaux ne
sont pas touches.

**LE PIEGE EVITE : LA COUCHE.** Les trois classes visees sont des `@utility`, que Tailwind v4 range
dans la couche `utilities`, declaree apres `components` (`@layer theme, base, components, utilities` :
doc Tailwind relue via context7, et ordre lu dans la page le 15/09). Une regle posee dans
`@layer components`, la ou vivent tous les blocs reduced-motion du fichier, aurait perdu contre elles
quelle que soit sa specificite - et sans aucune erreur. Le bloc 4e est donc HORS couche, en fin de
fichier. Ce n'est pas le commentaire qui l'etablit, c'est le vecteur : il juge l'animation CALCULEE
des vrais porteurs, donc un (d) vert sur une regle inerte est impossible.

**La preuve, sans doublure** (`verify/animations-projets.verif.mjs`, neuf). « chargement… » est
transitoire et aucun levier ne le retient : le vecteur sous-classe `WebSocket` dans la page et ne
transmet pas `project.asset.preview`, `.read`, `.apercu` et `.bytes`. Les vrais composants restent en
chargement, avec leur vraie classe et leurs vrais ancetres, et chaque retenue a son temoin (le verbe
retenu est lu). Controles : (a) la pulsation tourne en fenetre visible (controle positif), (b) elle
est en pause en fenetre cachee, (c) elle repart, (d) sous reduced-motion `animation-name` vaut `none`
sur la carte, le feuillet et les trois pulsations, (e) un `rk-fade` HORS de la surface projets (le
premier lancement) garde son animation - la regle n'a pas glisse en global.
- **Compte fixe AVANT le premier run** : 28 verdicts.
- **Rouge sur le code d'avant le correctif**, dont les sources etaient celles de main `38d2756` - ce
  run EST donc aussi le rejeu A/B sur main : **20 OK / 8 FAIL**, exactement (b) x3 (`running` en
  fenetre cachee) et (d) x5 (`rk-rise`, `rk-fade`, `rk-pulse` x3). Restent verts, et c'est attendu :
  (a) x3, (e), les temoins de retenue et d'emulation, 0 erreur console - et (c) x3, qui est VRAI DES
  DEUX COTES sans veille (l'animation ne s'arrete jamais), ce que l'en-tete du vecteur dit.
- **Vert apres le correctif : 28/28** ; en fenetre cachee `animationPlayState` et `getAnimations()`
  rendent tous deux `paused` sur les trois porteurs, et sous reduced-motion `animation-name` vaut
  `none` sur les cinq.
- **Falsification par levier** (`projets-animations-sans-veille`, la racine oublie `data-cache`) :
  **25 OK / 3 FAIL**, les trois (b) ET EUX SEULS. Les (d) restent verts : le levier casse la veille
  et rien d'autre, ce qui etablit que les deux garanties sont portees par deux mecanismes distincts.
- `tsc` exit 0 ; `test:unit` **368/368** ; `verify:jetons` **8/8** (254 classes, 49 jetons : aucune
  classe neuve, le bloc ne fait que viser des classes existantes).
- Vecteurs de la surface projets touches par le correctif, logs lus en entier : `verify:vitrine`
  **19/19**, `verify:projets` **17/17**, `verify:tiroir` **15/15**, `verify:apercu` **12/12** (les
  quatre identiques a la sous-PR colonne) ; `verify:doc` **13/13**.
- `verify:berlioz` **28 OK / 4 FAIL, MEMES noms que la reference** (`DEFAUT-1 planning`, `DEFAUT-1
  fiche`, `24-ordre-clos`, `25-backlog-chantier`), 0 erreur console. « ALERTE mono-client » : 4 dans
  berlioz, 3 dans la vitrine, 1 dans projets - le bruit classe par A/B sur main a la sous-PR colonne.

**DEFAUT HORS LOT 4, nomme pour le sweep ou le lot 7 : des regles de coupure INERTES par la cascade.**
Mesure (sonde de mecanisme du 15/09, sous reduced-motion, sur des elements INJECTES : c'est une
doublure qui mesure la cascade, pas le vrai fil) : ordre des couches lu dans la page « theme, base,
components, utilities » ; `span.rk-rise` nu anime `rk-rise` (temoin : l'utilitaire est genere) ;
`div[data-fil] > .rk-rise` anime ENCORE `rk-rise`, et `.rk-fade` ENCORE `rk-fade` ; controle :
`.rk-ciel-couche`, classe de composant sans utilitaire concurrent, passe bien a `none`.

Inventaire complet des selecteurs qui visent un `@utility` anime depuis `@layer components` (les 7
`@utility` du fichier sont tous animes : `rk-pulse`, `rk-pulse-slow`, `rk-blink`, `rk-spin`,
`rk-rise`, `rk-fade`, `rk-scale-in`) :

| Ligne | Bloc | Selecteur | Statut |
|---|---|---|---|
| l.2744 | reduced-motion du fil | `[data-fil] .rk-rise` | INERTE, mesure par la sonde |
| l.2744 | reduced-motion du fil | `[data-fil] .rk-fade` | INERTE, mesure par la sonde |
| l.2744 | reduced-motion du fil | `[data-fil] .rk-blink` | inerte par la cascade, non mesure au rendu |
| l.2719 | pause fenetre cachee du dock | `.rk-dock[data-cache] [data-fil] .rk-blink` | inerte par la cascade, non mesure au rendu : le raccourci `animation:` de l'utilitaire remet `animation-play-state` a `running`, et la couche `utilities` l'emporte |

Les six autres blocs reduced-motion (l.1232 tiroir, l.1447 rideau, l.1825 ciel, l.1957 accord,
l.2222 flotte, l.2430 dock) ne visent que des classes de composant : non concernes. La ligne l.2719
n'est pas un bloc reduced-motion ; elle est ajoutee a l'inventaire parce qu'elle tombe sous le meme
mecanisme. Geste correctif : sortir ces selecteurs de `@layer components`, comme le bloc 4e. Preuve a
faire : `animation-name` et `animation-play-state` calcules sur une VRAIE bulle du fil, sous
reduced-motion et en fenetre cachee.

**Utilitaires globaux, renvoyes au lot 7 (arbitrage Jarvis du 15/09).** `rk-fade` 14 porteurs,
`rk-rise` 4, `rk-scale-in` 6 (lignes tsx) : non touches hors de la surface projets.

**REGRESSION COMPLETE DU LOT 4 : NON JOUEE, decision Matteo du 15/09 (09h56, relayee par Jarvis) :**
« pas besoin de la régression complète du lot, on peut sauter l'étape, on passe au merge direct, et
pas besoin de build ». Ce qui a tourne a la place est le regime de preuve de la sous-PR, liste plus
haut. Ce que ce choix laisse sans mesure, dit : les suites des autres surfaces (accueil, planning,
panneau, reglages, fil...) n'ont pas ete rejouees apres les cinq sous-PR du lot. Les lots 4a a 4d et
la colonne ont chacun rejoue `verify:berlioz` a plancher constant, ce qui couvre l'atteignabilite des
surfaces et l'absence d'erreur console, pas leurs verdicts propres. 4e n'est PAS deployee (meme
decision).

**Ce que 4e NE prouve pas.** La coquille de chargement de la fiche (ProjectDashboard l.714) est
couverte par la regle, mais aucun controle ne la mesure. WebView2 : le reglage de mouvement reduit
de Windows et la fenetre native reduite ou masquee n'ont pas ete eprouves. Recette live.

**Lot 4, retouches de recette R1 : vitrine en sombre, liens dans le hero, backlog, decisions, fiche
sans « Non classé »** (ordre `2026-09-15-1108`, premiere des deux sous-PR). Base main `3a51027`,
worktree `berlioz-wt-retouches`, branche `feature/berlioz-v7-lot4-retouches-r1`. Code et vecteurs :
12 fichiers, 784 insertions, 338 suppressions (commit `71f5fff`), plus cette section.

**La demande.** Recette live de Matteo du 15/09 (11h03), cadrage tranche a 11h07, relayee par Jarvis.
Cinq des sept points sont ici (1, 3, 4, 5, 6) ; la barre de specs et le nombre de commits (point 2)
touchent le moteur et partent en R2. Decoupe acceptee par Jarvis a 11h15.

**Mesure avant de coder (15/09).**
- Ombre de la carte de vitrine, sonde sur le vrai composant, deux temoins dans le meme run (classe
  `dark` posee, plaque de la fiche ombree dans les deux modes) : en CLAIR, `none` au repos et
  `rgb(23, 22, 20) 6px 6px 0` au survol ; en SOMBRE, `none` au repos et `rgb(0, 0, 0) 6px 6px 0` au
  survol sur un fond `rgb(12, 11, 10)`. L'ombre sombre existait, elle etait invisible.
- « Non classé » et « Non rattaché », lecture seule sur `~/AgentDesk` par les fonctions du moteur
  (chemins de lecture relus : aucune ecriture) : 67 ordres, 50 sans projet, TOUS clos (49 done+clos,
  1 acked+clos) ; 2 enveloppes rejetees, motif sans-identifiant.
- Inventaire complet des porteurs, envoye a Jarvis avant tout retrait : (a) les deux blocs de la
  fiche projet, la meme liste globale sur chaque fiche ; (b) libelle « non rattaché » des cartes du
  planning (colonnes vivantes filtrees `!clos` : 0 carte sans projet visible ce jour) ; (c) libelle de
  la fiche d'ordre ; (d) accueil au repos (`!clos`, sans libelle) ; telephone (D5). ARBITRAGE Jarvis
  11h15 : seul (a) est retire ; b, c, d et le telephone restent, ce sont des libelles portes par des
  ordres reels.
- Ouverture d'un lien : `openUrl` (`@tauri-apps/plugin-opener` 2.5.4) appelle
  `window.__TAURI_INTERNALS__.invoke("plugin:opener|open_url", { url, with })` (lu dans `dist-js` et
  dans `@tauri-apps/api` 2.11.1). La permission `opener:default` est deja dans
  `src-tauri/capabilities/default.json`. La cause du bug (« l'ancre `target="_blank"` ne s'ouvre
  pas dans la webview ») reste une LECTURE : aucun headless ne reproduit la webview.

**Ce qui est livre, et ce qui est retire au titre de D7.**
1. VITRINE, mode sombre : `.dark .rk-carte-projet:hover` prend l'encre du mode (`--v7-encre`,
   #EDEBE4), au survol seulement, comme le clair. CE N'EST PAS UN #FFF PUR. Portee : la carte de la
   vitrine seule ; `--rk-ombre` reste #000 pour la plaque, le planning et le dock.
2. LIENS : le bloc entier (liste, modifier, ajouter, retirer, enregistrer, annuler, refus nomme)
   passe dans un bouton « Liens » en bas a droite du hero (V7 `.liens`). Un lien s'ouvre par
   `ouvrirDehors` (plugin opener au bureau, repli `window.open` ailleurs), sortie de
   `TableauDeBord.tsx` dans `src/lib/ouvrir-dehors.ts` : deux appelants, une ecriture. L'ancre garde son
   `href`. ECART NOMME A LA MAQUETTE : le panneau s'ouvre vers le BAS (le hero fait 210 px en
   `overflow: hidden` et le panneau porte aussi l'edition) ; il vit dans `.rk-hero-cadre`, hors du hero.
   Mesure : 635 px de large en edition, bord gauche a 365 px dans une fenetre de 1024. Une edition en
   cours ne se referme ni au clic dehors, ni sur Echap, ni par le bouton (desactive). RETIRES : le
   bandeau de section « Liens utiles » et sa pastille de compte.
3. BACKLOG : le titre « À faire » est retire ; le total qu'il portait passe en pastille du bandeau
   « Backlog » (sous 1 elle se tait, « Rien. » dit le vide).
4. DECISIONS : la case « importée (avant Berlioz) » est retiree du formulaire, « Consigner » devient
   « Ajouter ». GARDE, non vise par la demande : le badge « importée · avant Berlioz » des decisions
   deja importees ; le verbe `project.decision` accepte toujours `provenance`.
5. FICHE PROJET : les blocs « Non classé » et « Non rattaché » sont retires, avec les props
   `unclassified` et `rejets` de `Projets` et de `ProjectDashboard`, la table `LIBELLE_MOTIF` et le
   parametre de taille de `Puce`, qui n'avaient pas d'autre appelant. Rien n'est efface cote moteur.

**POUR LE SWEEP (option 1 de Jarvis, 11h15).** `useRoster` (l.761-770) charge toujours
`project.unclassified` et `order.rejets` a chaque ouverture de fiche, et le reducteur garde
`unclassified` et `rejets` : ils n'ont plus AUCUN consommateur au bureau (grep du 15/09). Garde parce
que le reducteur est un invariant de la refonte (conception §2, « 24 champs »). Commente a l'endroit du
retrait, dans `RosterWindow.tsx`.

**Contrat (point 7).** `data-surface` : 33 valeurs litterales dans `src/`, inchangees (grep
`3a51027` contre le worktree). `data-testid` : 56 -> 57, un ajout, `fiche-liens`. La conception §2 cite
51 et 36 au 10/09 : c'etait le compte de ce jour-la, pas celui-ci. `verify/portes.mjs` : une porte
ajoutee, `ouvrirLiens`, idempotente (le bouton bascule). Lecteurs mis a jour : `liens-projet-geste`
(ouvre le panneau), `projets-ui` (P3), `berlioz-surfaces` (REJET x3 retires), `accueil-projets`
(O1/O2 ajoutes). Commentaires qui justifiaient un element retire, mis a jour : en-tete et `repo` de
`ProjectDashboard`, doc du registre, du formulaire de decision et du bloc des liens, en-tete de
`Projets`.

**Preuves.**
- `tsc` exit 0 ; `test:unit` **368/368** ; `verify:jetons` **8/8** (259 classes, 49 jetons ; 5 classes
  neuves, toutes celles du bouton Liens).
- `verify:vitrine` **21/21** (19 + O1 temoin clair + O2 sombre). Falsification par REJEU de
  l'`index.css` de main `3a51027` : **20 OK / 1 FAIL, O2 seul** (`rgb(0, 0, 0) 6px 6px 0` sur
  `rgb(12, 11, 10)`), O1 vert ; temoin du rejeu : la regle sombre absente du fichier rejoue, puis le
  fichier restaure identique a HEAD.
- `verify:liens` **13/13** (9 + G0 panneau a 1440 et 1024, G5 opener, G5b aucun onglet, G6 repli).
  Falsification par levier `liens-ancre-seule` : **10 OK / 3 FAIL, G5, G5b et G6 et eux seuls** (un
  vrai onglet s'ouvre, l'opener n'est jamais appele). Controle negatif de la validation des leviers :
  `ROSTER_SABOTAGE=liens-ancre-seul` (faute de frappe) arrete le run avant tout pont, exit 1. Les deux
  chiffres viennent du fichier FINAL du vecteur, rejoue apres sa derniere modification.
- `verify:projets` **20/20** (17 - 1 + 4 : P3 decor, case absente, « Ajouter », decision ajoutee sans
  provenance).
- `verify:ciel` **42/42** (`TableauDeBord.tsx` touche : « Boîte → » juge par son repli).
- `verify:berlioz` **27 OK / 4 FAIL, memes noms que le plancher** (`DEFAUT-1 planning`, `DEFAUT-1
  fiche`, `24-ordre-clos`, `25-backlog-chantier`). Le total passe de 32 a 31 controles : les trois
  REJET retires, les deux RETRAIT-NC ajoutes (temoin moteur, puis fiche muette).
- Aucune capture commitee ; regression complete non jouee (decision Matteo du 15/09).

**TROIS DEFAUTS D'INSTRUMENT trouves en route, aucun du produit.**
1. LE LEVIER DE PAGE MOURAIT A L'IMPORT. `sabotage.mjs` valide les noms a son chargement et leve sur
   un nom inconnu ; le vecteur des liens l'importait avec `liens-ancre-seule` dans l'environnement :
   0 verdict, exit 1. Premier correctif, FILTRER en silence les noms inconnus du moteur, rouvrait le
   trou que cette validation ferme (incident du 20/07 : une faute de frappe rend un run vert). Le
   correctif retenu valide contre les DEUX catalogues (moteur, et page lue dans `uiSabotage.ts` avec un
   temoin), et arrete le run sur un nom inconnu des deux.
2. UN APPEL POSE PENDANT QUE LA PAGE ECOUTE. `projets-ui` posait la decision importee par un `rpc`
   sur une seconde socket, page ouverte : ALERTE mono-client du dev-bridge, et 18 OK / 2 FAIL (les deux
   verdicts de visibilite) alors que le disque portait les deux decisions. Avec rechargement de la page
   apres l'appel : 20/20. Meme patron que `poser()` dans le vecteur des liens.
3. LE MEME PIEGE DANS `berlioz-surfaces`. Le temoin moteur du retrait appelait `rpc` en plein run : un
   premier run a rendu **26 OK / 5 FAIL**, le cinquieme etant `26-accueil-file-vide` (timeout) ; avec
   l'appel deplace au decor, avant la page, **27 OK / 4 FAIL** et `26-accueil-file-vide` vert. A/B sur
   la seule position de l'appel.

**FUITE 9800/9810 : DEUX SOURCES MESUREES, correctif en R2.**
- `test:unit` (`supervisor.test.mjs`, defaut connu) : avant, 0 ecoute ; apres, 3 processus du 15/09
  11:32:56, parent `/init`, `ROSTER_WORKSPACE=/tmp/roster-sup-unit-*`, cwd du worktree (qmd 9800,
  mcp-proxy *:9810, mcpvault --read-only), 0 connexion etablie.
- `projets-ui.verif.mjs`, SANS `test:unit` dans la chaine : 3 processus du 15/09 11:40:46, soit le
  demarrage de ce run, `ROSTER_WORKSPACE=/tmp/roster-projets-ui-*`, `ROSTER_BRIDGE_PORT=18790`. Cause
  lue : le vecteur lance `dev-bridge.mjs` lui-meme, sans le `BINAIRE_ABSENT` de `pont-de-test.mjs`.
  Inventaire par grep : 4 vecteurs lancent le pont hors de `pont-de-test` (`apercu-ouverture-assets`,
  `capture-vignettes`, `projets-ui`, `tiroir-fichiers`), aucun ne neutralise `ROSTER_QMD_BIN`.
- Signales sans les tuer ; arretes par Jarvis par PID exact. Temoin apres les runs du vecteur des liens
  (par `pont-de-test`) : 0 ecoute, 0 processus sur un espace de test.
- DECISION Jarvis : les 5 sources sont RETIREES DU SWEEP et corrigees en R2, par un utilitaire de pont
  partage plutot que cinq copies, avec un garde statique contre la recidive si son cout est faible.

**Ce que R1 ne prouve pas.** Que la webview du bureau ouvre le navigateur : G5 prouve que le clic
atteint l'ouverture du systeme, la meme qui ouvre deja « Boîte → » au bureau ; le reste est a la
recette live. Le rendu du bouton et du panneau en mode sombre n'est pas mesure (jetons inverses par
lecture). Captures : aucune, regard de Matteo a la recette.

**Lot 4, retouches de recette R2 : nombre de commits et barre de specs allegee** (ordre
`2026-09-15-1108`, deuxieme sous-PR). Base `fdc4cad` (R1, mergee en #204 dans main `31fb67a`), branche
`feature/berlioz-v7-lot4-retouches-r2`. Code et vecteurs : 7 fichiers, 221 insertions, 136 suppressions
(commit `1c52678`), plus cette section. Au deploy : MOTEUR ET FRONT.

**La demande.** Point 2 de la recette du 15/09 : garder Statut, Créé et Dernière activité ; retirer
Agents, Ouvertes, Livrées cette sem., Clos et Branche ; ajouter le nombre de commits (total du depot) ;
la barre des langages a droite. Decoupe revue par Jarvis (15/09, 12h11) : R2 = la recette seule ; le
cycle de vie des demons partages part en R3.

**Mesure avant de coder.**
- Le digest n'exposait qu'une liste : `gitActivity` fait `git log -10`. Sa longueur n'est pas un total :
  TOUCHE MOTEUR NECESSAIRE.
- Sonde sur ce depot : liste de 10, `commits_total` 787 ; temoin `git rev-list --count HEAD` : 787.
- Un projet peut avoir plusieurs depots. Tranche avec Jarvis : somme sur tous, `null` en entier si un seul
  n'est pas mesure (jamais une somme partielle presentee comme un total).

**Ce qui est livre.**
1. `gitActivity.commits_total` : `git rev-list --count HEAD`, `null` sur un depot superficiel
   (`git rev-parse --is-shallow-repository`) ou si git echoue.
2. `metadonnees.commits_total` : la somme, `null` des qu'un depot n'est pas mesure, `null` sans depot
   (l'ecran distingue les deux par `repos`). Types `RepoActivity` et `Metadonnees` completes.
3. Specbar : Statut, Créé, Dernière activité, Commits (`data-spec="commits"`, `NonMesure` sur `null`,
   absente sans depot), puis la barre des langages a droite (`.rk-spec--lang`, deja en `margin-left: auto`).
4. Leviers moteur `commits-total-extrapole` et `commits-total-somme-partielle`.

**Retire au titre de D7.** Les specs Agents, Ouvertes, Livrées cette sem., Clos, et Branche avec son
indicateur « N modifié(s) », leurs calculs (`open`, `clos`, `doneThisWeek`, `involved`, `repo`),
`WEEK_MS` et l'import `estOuvert` / `estClos` de la fiche. La marque `data-compteur` disparait du bureau.
La branche et l'etat de proprete ne se lisent plus au bureau ; le telephone les affiche toujours
(`mobile/public/index.html` l.810-812). `accord-surfaces` : A0, A2 et A3 retires, avec le pont et Vite
qui ne servaient que le bureau ; A4 et A5 jugent le telephone contre le decor.

**SIGNALE, hors demande.** La pastille du bandeau « Dépôt » compte la liste lue (au plus 10), pas
l'histoire : a cote d'une spec « Commits 787 », un « 10 » peut se lire comme un total. Le commentaire
le dit ; son sort est a trancher a la recette. **TRANCHE le 15/09** : recette de Matteo « tout est bon »,
sans suite (Jarvis).

**Preuves.** Runs avec `ROSTER_QMD_BIN` et `ROSTER_MCP_PROXY_BIN` pointes vers un binaire absent
(decision Jarvis, en attendant R3) ; 0 ecoute sur 9800/9810 apres chaque run, temoin 8790.
- `tsc` 0 ; `test:unit` **368/368** ; `verify:jetons` **8/8**.
- `test-projet` 84 -> **91/91** (+7, D18 : temoin liste a 10 ; 12 au depot et au projet ; temoin clone
  lisible ; superficiel = `null` ; temoin deux depots = 14 ; mixte = `null` ; sans depot = `null`).
  Falsifications : `commits-total-extrapole` **87 OK / 4 FAIL** (D18a rend 10, D18b rend 1, le temoin
  D18c rend 12 pour 14, D18c rend 11) ; `commits-total-somme-partielle` **89 OK / 2 FAIL** (D18b : le
  projet rend 0 ; D18c : 12).
- `verify:projets` 20 -> **23/23** (+3, P1d : temoin specbar lue ; specs retirees absentes et 0
  `data-compteur` ; Commits egal a `git rev-list` du depot).
- `accord-surfaces` 7 -> 4 verdicts : **3 OK / 1 FAIL**, A6, rouge sur main (ci-dessous).
- `verify:berlioz` **27 OK / 4 FAIL, memes noms que le plancher** (31 controles, inchange depuis R1).

**A6 D'ACCORD-SURFACES : ROUGE SUR MAIN, PARQUE.** Un ecouteur de reponses sur le decor du vecteur ne
voit qu'un 501, `/api/rejets`, demande a l'ouverture de l'ecran projet du telephone (0 avant). Le decor
ne branche pas `listerRejets` (la prod le fait, `supervisor.mjs` l.1585) ; l'ecran le lit depuis
`451385c` (02/08) et le vecteur n'a pas change depuis le 19/08. A/B sur les fichiers de main `31fb67a`
(fiche et vecteur restaures, temoin : 3 `data-compteur` presents) : A0 a A5 verts, **A6 rouge, meme
501**. Un premier A/B (vecteur de main lance contre le front de R2) est mort a l'attente des compteurs :
inconcluant, non compte. GESTE A FAIRE, non fait : brancher `listerRejets: () => retoursRejetes(WS)`
dans le decor, comme `surfaces-filtrantes`.

**FUITE 9800/9810 : CAUSE RACINE MESUREE, correctif en R3.** Sonde sur ports libres (19800, 19810,
19792), marque = un espace propre : superviseur lance, qmd, mcp-proxy et mcpvault ecoutent (temoin
positif) ; `stdin.end()` ; sortie en code 0 ; 4 s apres, les MEMES PID vivent et ecoutent toujours.
Lecture : le handler `process.stdin.on("end")` (`supervisor.mjs` l.5867-5876) sort sans tuer
`qmdDaemon` ni `vaultDaemon` ; seule `sortieOrdonnee` (SIGTERM, SIGINT, SIGHUP) les tue. Inventaire par
grep, sans suivre les imports : environ 75 fichiers lancent le superviseur ou le pont, aucun ne neutralise
`ROSTER_QMD_BIN` hors `pont-de-test`. Verification demandee par Jarvis AVANT correctif : aucun chemin ne
compte sur la survie des demons par conception, mais une ADOPTION ACCIDENTELLE existe - l'URL est posee
au spawn, avant liaison, et qmd sort en 680 ms, mcp-proxy en 878 ms sur un port deja pris. D'ou R3, dans
l'ordre : (a) une URL seulement apres ecoute mesuree de SON demon, (b) une fonction d'arret unique.
Garde statique contre la recidive : nomme ici, non code (decision Jarvis). Mon premier nettoyage de sonde
(`grep -qs` sur `/proc/*/environ`) n'a rien trouve alors que `ss` voyait deux ecoutes : c'est le compte
d'apres qui l'a dit.

**ANOMALIE DE PROD, mesuree en lecture seule, hors R2 et R3** (lot d'environnement pose a Matteo par
Jarvis). Le superviseur de prod n'a aucun demon partage. Avec son HOME, son PATH et son node
(`/usr/bin/node` v20.20.2), sur ports libres : `qmd mcp --http` sort en code 1 en 795 ms
(`better_sqlite3.node` compile pour l'ABI 127, Node 22, alors que ce Node exige 115) ; `mcp-proxy` rend
`ENOENT` en 143 ms, `error` puis `close` et AUCUN `exit`. Le handler qui remet `vaultHttpUrl` a `null`
ne court donc jamais : l'URL reste posee sur 9810 mort, et `vault.http-ready` est emis quand meme.
Stderr des demons draine puis jete, evenements relayes au front, qui ne les lit pas : silence total.
Impact aujourd'hui : seul l'agent `jarvis` declare `qmd` et `obsidian-vault` ; il est l'ecrivain du
vault et garde son stdio ; il perd `qmd` aussi en stdio sous cet environnement (mesure de Jarvis). Ce que
le SDK fait d'un serveur MCP mort : non mesure.

**Ce que R2 ne prouve pas.** Le rendu au bureau (recette live). La spec « Commits » sur un projet reel a
plusieurs depots (teste en node seulement). Regression complete non jouee (decision Matteo du 15/09).

**Lot 4, retouches R3 : cycle de vie des demons partages, URL apres ecoute mesuree et arret sur toutes
les sorties** (ordre `2026-09-15-1108`, troisieme sous-PR, isolee de R2 par decision de Jarvis). Base main
`aec7c41` (R1 et R2 mergees et deployees), branche `feature/berlioz-v7-lot4-retouches-r3`. Moteur et tests :
5 fichiers, 660 insertions, 34 suppressions (commit `d2e78a5`), plus cette section. Au deploy : MOTEUR
seul, aucun changement de front.

**Pourquoi ce lot existe.** Deux defauts mesures le 15/09 pendant R1 et R2 (voir leurs sections) :
- la sortie du superviseur par fin de stdin ne tuait pas ses demons partages : environ 75 lanceurs de test
  fuyaient sur 9800/9810 ;
- l'URL d'un demon etait donnee aux agents AU SPAWN, avant toute liaison : un port tenu par un autre la
  donnait (adoption accidentelle), et un binaire introuvable la laissait posee pour toujours, parce qu'un
  `spawn` en ENOENT emet `error` puis `close` et jamais `exit`. C'est l'etat de la prod ce jour-la.
Verification demandee par Jarvis avant de coder : aucun chemin ne compte PAR CONCEPTION sur la survie des
demons ; l'adoption accidentelle existe. D'ou l'ordre impose : (a) l'URL apres l'ecoute, puis (b) l'arret.

**Mesure avant de coder.** L'instrument « port tenu par CE pid » a ete eprouve en lecture seule sur la prod
avant d'etre ecrit dans le moteur : inode de la socket LISTEN lu dans `/proc/net/tcp[6]`, retrouve dans
`/proc/<pid>/fd`. Temoin positif : le pont tient 8790. Controle negatif : le superviseur ne tient pas 8790.
Second temoin : le superviseur tient 8792. Port sans ecoute : aucun inode.

**Ce qui est livre (`supervisor.mjs`).**
1. `attendreEcoutePropre` : l'URL n'est posee qu'une fois l'ecoute tenue par l'enfant ou l'un de ses
   descendants (`propriete: "mesuree"`). Sans `/proc`, repli sur « enfant vivant et port ouvert »
   (`propriete: "non-mesurable"`, dit dans l'evenement). Borne : `ROSTER_DEMON_ECOUTE_MS`, 30 s par defaut,
   SUPPOSEE (aucune mesure du temps de liaison du vrai qmd).
2. `suivreFinDeDemon` : l'URL tombe sur `error`, `exit` et `close`, une seule fois. Pas de relance sur
   ENOENT. `qmd.http-ready` et `vault.http-ready` ne partent plus sur un echec.
3. `arreterDemonsPartages(voie)` : relances coupees AVANT le SIGTERM, idempotente (un PID deja signale ou
   un enfant deja mort n'est jamais resignale), trace des PID signales, entierement synchrone. Appelee par
   `sortieOrdonnee` (et portee dans `supervisor.stopping`), par la fin de stdin et par le handler `exit`.
4. Leviers `demons-ecoute-sans-proprietaire`, `demons-ready-au-spawn`,
   `demons-survivent-a-la-fermeture-stdin`, declares dans `SABOTAGES` et au registre de `test:falsify`
   (cas `DEMONS-ECOUTE-PROPRE`, `DEMONS-READY-MESURE`, `DEMONS-ARRET-STDIN`). La suite globale n'a PAS ete
   lancee (regression complete non jouee) : les leviers ont ete joues un par un, ci-dessous.
5. `sidecar/test-demons-partages.mjs` est NON BRANCHE dans un script npm : il est joue par `test:falsify` a
   travers ses 3 cas (run nominal puis run sous levier). Son lancement nominal ira dans `test:unit` ou
   `test:sec` au lot d'environnement du moteur, apres mesure de sa duree (decision Jarvis du 15/09).
   `package.json` n'est pas touche par R3.

**LIMITE NOMMEE.** Un SIGKILL du superviseur ne passe par aucun handler : ses demons lui survivent.
`verify/pont-de-test.mjs` garde donc sa neutralisation (`BINAIRE_ABSENT`).

**Preuves.**
- `sidecar/test-demons-partages.mjs` (neuf, ports LIBRES, doublure `sidecar/test/demon-partage-doublure.mjs`
  a deux modes, agent = enfant espion) : **12/12**. Chaque garantie a son temoin dans le meme run :
  - T1/T2 (temoins) : deux demons sains prets, propriete « mesuree », et l'agent forke recoit les deux URL ;
  - S0 (temoin) : 2 demons vivants et 2 ecoutes avant l'arret ; S1, S1b, S2 : apres la fin de stdin, 0
    demon, 0 processus marque (agent compris), 0 ecoute ;
  - P0 (temoin) : ports tenus par un etranger, doublures VIVANTES sans liaison ; P1, P2 : aucun ready,
    aucune URL a l'agent ;
  - E0 (temoin) : deux ENOENT vus ; E1, E2 : aucun ready, aucune URL a l'agent.
- Falsifications, une par garantie :
  - `demons-ecoute-sans-proprietaire` : **9 OK / 3 FAIL** (P1, P2, et T1, dont la propriete devient
    « non-verifiee ») ;
  - `demons-ready-au-spawn` : **7 OK / 5 FAIL** (E1, E2 ; P1, P2, l'URL au spawn ne regarde aucun port ; T1,
    sans propriete) ;
  - `demons-survivent-a-la-fermeture-stdin` : **9 OK / 3 FAIL** (S1, S1b, S2).
  Apres chaque run sous levier : 0 ecoute sur 9800/9810, 0 processus sur un espace de test.
- PORTS REELS, sans neutralisation : `test:unit` **368/368**, puis 0 ecoute sur 9800/9810 et 0 processus
  `/tmp/roster-*` (temoin 8790) ; `verify:projets` **23/23**, meme controle. Le matin du 15/09, ces deux
  memes runs laissaient chacun 3 orphelins.
- TEMOIN POSITIF de ce « 0 » : `test:unit` rejoue sous `demons-survivent-a-la-fermeture-stdin`, avec les
  VRAIS binaires sur ports libres (19800/19810) : 3 orphelins (qmd, mcp-proxy, mcpvault) et 2 ecoutes. Le
  scenario reel est donc bien exerce. Restes nettoyes par PID exact, marque relue : 0.
- `tsc` exit 0 ; `verify:berlioz` **27 OK / 4 FAIL, memes noms que le plancher** (31 controles, inchange) : il passe par `pont-de-test`, qui neutralise les binaires, donc il exerce la voie ENOENT neuve dans un vrai pont.

**Ce que R3 ne prouve pas.** Le temps de liaison du vrai qmd (borne de 30 s supposee). Le cas SIGKILL (non
corrige). Le comportement en prod : les demons n'y demarrent pas tant que le lot d'environnement (node v22
pour qmd, chemin de mcp-proxy) n'est pas fait ; au deploy de R3, on doit donc voir 0 demon ET 0 URL donnee,
plus aucune URL morte. Le garde statique contre la recidive reste nomme, non code.

**Environnement node du moteur : le superviseur en node >= 22, choisi par le pont** (ordre
`2026-09-15-1243`). Base main `a10cead` (R3 deployee), worktree `berlioz-wt-env-moteur`, branche
`feature/berlioz-moteur-node-env`. Code : commit `dc0ae9a`, 8 fichiers, +664 / -2 (`git show --stat`, fichiers neufs compris) ; ce BACKLOG dans un second commit. Au deploy : MOTEUR SEUL (ni front, ni exe, ni capabilities).
**MERGE (#207, `acb31d3`, 13:23) ET DEPLOYE le 15/09 a 13:25 par Jarvis : C1 a C4 PASS, aucun rollback.**

**Le defaut, mesure le 15/09.** L'app lance le moteur par `wsl.exe -e bash -lc "cd ~/projets/berlioz && exec node
sidecar/src/dev-bridge.mjs"`. Un `bash -lc` lit `~/.profile`, qui ne charge pas nvm : `node` y est `/usr/bin/node`
v20.20.2 (`env -i HOME bash -lc`, et `/proc/<pid>/exe` du pont et du superviseur de prod). qmd plante sous v20
(`better_sqlite3.node` compile pour l'ABI 127), en http comme en stdio ; `mcp-proxy` n'existe que dans le bin de nvm.
Donc aucun demon partage en prod, et l'agent jarvis sans qmd.

**Phase 0, options mesurees avant tout code** (rapport a Jarvis, validation d'A2 a 12h54) :
- qui choisit quel node : le pont `spawn("node")` (PATH) ; les agents par `fork` (le node du superviseur) ; le backend
  navigateur par `process.execPath` ; qmd par un script sh qui `exec node` du PATH ; mcp-proxy et mcpvault par
  `#!/usr/bin/env node` ;
- la CLI Claude des agents est le binaire NATIF du SDK (`@anthropic-ai/claude-agent-sdk-linux-x64`, installe) : elle ne
  depend pas de node ;
- 0 module natif dans `sidecar/node_modules` ; 0 `import ... assert {` ; seule detection = `globalThis.fetch` ; engines
  du SDK, de `@playwright/mcp` et de `ws` tous compatibles v22 ;
- sonde SANS CODE dans les conditions de la prod (pont sur `/usr/bin/node`, bin nvm v22 en tete de PATH, ports libres) :
  superviseur, qmd, mcp-proxy, mcpvault et agent en v22 ; qmd ecoute en 805-873 ms et vault en 906-1023 ms ; ready
  « mesuree » ; qmd et vault repondent au MCP initialize ; 0 orphelin apres SIGTERM.
Options ecartees : A1 (commande de l'app, regex et rebuild de l'exe : plus lourd pour le meme effet), B (moteur en
v20, demons seuls en v22 : laisse le qmd stdio de jarvis casse), C (globales : `~/.profile`, node systeme, recompiler
qmd, mcp-proxy systeme).

**Ce qui est livre.**
1. `sidecar/src/node-moteur.mjs` (pur, entrees injectees) : interrupteur, surcharge `BERLIOZ_NODE_BIN` refusee et dite
   si invalide, plus haute version nvm dont `--version` rend >= 22, sinon le node du PATH et c'est dit.
2. `sidecar/src/dev-bridge.mjs` : lance le superviseur avec ce node en chemin ABSOLU et son dossier bin EN TETE du PATH
   transmis. Le pont reste sur le node de l'app.
3. INTERRUPTEUR `<espace>/moteur-node.conf` (`~/AgentDesk/moteur-node.conf` en prod) : `systeme` ramene le node du
   PATH ; `v22` ou l'absence de fichier laissent la resolution normale ; un contenu INCONNU ou un fichier ILLISIBLE
   ramenent aussi le node du PATH, et le message le dit. Tranche ainsi parce que ce fichier n'existe que pour revenir
   en arriere et que le node du PATH est le dernier etat connu de la prod.
4. Levier `node-moteur-sans-verification`, declare et inscrit au registre de `test:falsify`
   (`NODE-MOTEUR-RESOLUTION`).
5. `sidecar/test-demons-partages.mjs` et `sidecar/node-moteur.test.mjs` BRANCHES dans `test:unit` (decision Jarvis :
   la suite que chaque sous-PR rejoue).
6. `sidecar/recette-moteur-node.mjs` (script de poste, comme `recette-tailnet.mjs`) et son enfant
   `sidecar/test/qmd-stdio-child.mjs`.

**OU SE VOIT LA DECISION, limite nommee.** Sur le stderr du pont, que l'app route vers la console de la webview
(`[wsl-engine err]`, `agentHost.ts`), et dans l'evenement WebSocket `moteur.node`, renvoye a chaque connexion. Aucun
ecran ne l'affiche : SANS OUTILLAGE, ELLE NE SE VOIT NULLE PART. Mesure de reference : `/proc/<pid>/exe` du superviseur.

**Preuves.**
- `node-moteur.test.mjs` **12/12**. Falsification `node-moteur-sans-verification` : **9 OK / 3 FAIL**, exactement
  « aucune version >= 22 », « --version qui echoue ou rend n'importe quoi » et « repertoire v22 dont le binaire rend
  v20 ».
- `test:unit` **381/381** (368 + 12 + 1). DUREE MESUREE : 18,3 s avant, 19,3 s apres (+1,0 s). L'estimation annoncee a
  Jarvis (+7 s, +38 %) additionnait les durees en serie ; `node --test` lance ses fichiers en parallele, et elle ne
  s'est pas verifiee.
- `sidecar/recette-moteur-node.mjs`, CONDITIONS DE LA PROD REPRODUITES (pont lance par `/usr/bin/node`, `env -i HOME`
  et le PATH d'un `bash -lc`, ports libres, espace jetable) : **9/9**.
  - R0 (temoin) : le pont tourne sur `/usr/bin/node`, et le PATH de prod mene a v20.20.2 < 22 ;
  - R1 : le superviseur tourne sur `/home/matteo_linux/.nvm/versions/node/v22.22.1/bin/node` (`/proc/<pid>/exe`), et
    `moteur.node` le dit (mode v22, source nvm) ;
  - R2 : qmd et vault partages prets, propriete « mesuree » ;
  - R3 : l'agent forke (en v22) recoit les deux URL ;
  - R4 : un agent qui declare qmd en STDIO, comme jarvis, obtient un qmd qui repond au MCP initialize, et ce qmd tourne
    sur le node v22 ;
  - R5 : SIGTERM sur le pont, 0 processus marque, 0 ecoute ;
  - I1 : interrupteur `systeme`, le superviseur tourne sur `/usr/bin/node`, et l'evenement le dit ;
  - I2 : sous l'interrupteur, aucun demon partage pret, c'est l'etat de la prod le 15/09 rendu a l'identique ;
  - I3 : SIGTERM sur le pont, 0 processus marque, 0 ecoute.
- Les commandes temoins du PLAN DE DEPLOY, JOUEES telles quelles sur un pont jetable lance comme en prod (resultats
  entre crochets dans le plan) ; la premiere version de la sonde etait fausse, la seconde tient. Controle de fuite apres
  chacune : 0 processus marque, 0 ecoute ; prod intacte (8790 et 8792 ecoutent, 9800/9810 vides).
- Cas `NODE-MOTEUR-RESOLUTION` rejoue comme le registre le lance (`node <script>`, levier par `ROSTER_SABOTAGE`) :
  normal exit 0, sabote exit 1 (9 / 3). Les deux conditions du controle statique du registre tiennent (levier declare
  dans `sabotage.mjs`, script present). Suite `test:falsify` globale non lancee.
- `verify:berlioz` **27 OK / 4 FAIL, memes noms que le plancher** (DEFAUT-1 planning, DEFAUT-1 fiche,
  24-ordre-clos, 25-backlog-chantier ; 31 controles) : `pont-de-test` y lance un vrai `dev-bridge`, donc le pont modifie.
  `tsc` et `verify:jetons` non rejoues : aucun fichier TS ni CSS touche (`git show --stat dc0ae9a`).
- Controle de fuite apres chaque run qui lance un pont : 0 ecoute sur 9800/9810, 0 processus `/tmp/roster-*`, temoin
  8790.

**CHEMINS DE PROD NON MESURES EN V22, a surveiller a la recette** : connecteur Telegram, callback OAuth Google, STT
(binaire natif, lance par le superviseur), relais `wsl.exe` du poste, Playwright MCP en vrai navigateur, serveur mobile.
Aucun test ne les exerce ; le risque est juge faible (0 module natif, engines compatibles) mais n'est pas mesure.
**Etat apres le deploy du 15/09 (13:25)** : Telegram verifie en live par Matteo ; mobile 8792 = HTTP 200, porte par le
superviseur (releve de Jarvis). Restent non mesures : callback OAuth Google, STT, relais `wsl.exe` du poste,
Playwright MCP en vrai navigateur.

**PLAN DE DEPLOY (Jarvis deploie, moteur seul, aucun build).** Chaque commande temoin ci-dessous a ete JOUEE le 15/09
sur un pont jetable lance comme en prod (`/usr/bin/node`, `env -i HOME`, PATH de `bash -lc`, ports libres) ; ce qu'elle a
rendu est entre crochets. La premiere version de cette sonde cherchait le superviseur par l'ecoute du port mobile : sans
conf mobile, ce port n'ecoute pas (64 s sans ecoute ; `demarrerMobile` ne part que de la conf persistee ou d'un
`mobile.start`), et chaque temoin qui en dependait rendait du vide. Le superviseur s'identifie donc comme L'ENFANT DU
PONT. Lu en prod le 15/09 apres la sonde, en lecture seule : l'espace est `~/AgentDesk` (`ROSTER_WORKSPACE` absent de
l'environnement du pont, defaut de `supervisor.mjs` l.189), `moteur-node.conf` n'y existe pas, pont 58791 et superviseur
58807 sur `/usr/bin/node`, 0 ecoute sur 9800/9810.

Avant :
1. `git -C ~/projets/berlioz log --oneline -1` : le commit de merge de la PR ; `git -C ~/projets/berlioz status
   --porcelain` : le seul zip non suivi.
2. `ls -la ~/AgentDesk/moteur-node.conf` : absent attendu. S'il existe, le lire avant tout : c'est lui qui decide du node.
3. ETAT DE REFERENCE, releve avant de toucher a quoi que ce soit (C4 se juge contre lui) :
   - `PONT=$(ss -ltnpH 'sport = :8790' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)`, puis
     `SUP=$(ps -o pid= --ppid $PONT | tr -d ' ')`, puis `readlink /proc/$PONT/exe /proc/$SUP/exe` : `/usr/bin/node` deux
     fois [lu en prod : 58791 et 58807] ;
   - `ss -ltnH '( sport = :9800 or sport = :9810 )' | wc -l` : 0 ;
   - `curl -s -m 10 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8792/` : noter le code ;
   - un message Telegram de test a l'agent qui repond sur ce canal : noter qu'il repond et en combien de temps ; la vue
     mobile sur le telephone : noter qu'elle se charge.
   Ce qui ne marche pas deja ici se note, et ne peut plus servir de critere de rollback.

Deploy :
4. Arreter le moteur. Fermer l'app suffit : le pont s'arrete seul 10 s apres la perte de son client (watchdog,
   `WATCHDOG_GRACE_MS` = 10 000, `dev-bridge.mjs` l.141), en envoyant SIGTERM au superviseur. Ou `kill -TERM $PONT`, le
   geste du deploy de R3. Temoin : `ps -o pid= -p $PONT,$SUP` vide, et
   `ss -ltnH '( sport = :8790 or sport = :8792 )' | wc -l` = 0.
5. Relancer l'app (meme exe). Noter l'heure T0.

CRITERES DE ROLLBACK, numerotes. Pour chacun : ce qui se mesure, avec quoi, et le seuil.
- **C1, PONT PAS A L'ECOUTE A 60 S.** Mesure : la commande `PONT=...` de l'etape 3, rejouee jusqu'a T0 + 60 s ;
  `readlink /proc/$PONT/exe` = `/usr/bin/node` (le pont garde le node de l'app). [sonde : ecoute a 0,1 s du lancement du
  pont, `/usr/bin/node`]. ROLLBACK si 8790 n'ecoute pas a T0 + 60 s.
- **C2, SUPERVISEUR MORT OU EN BOUCLE DANS LES 2 PREMIERES MINUTES.** Mesure : `SUP=$(ps -o pid= --ppid $PONT | tr -d ' ')` ;
  `ps -o args= -p $SUP` contient `sidecar/src/supervisor.mjs` ; `readlink /proc/$SUP/exe` =
  `/home/matteo_linux/.nvm/versions/node/v22.22.1/bin/node`. Puis a T0 + 30 s, + 60 s et + 120 s : `PONT` et `SUP`
  recalcules rendent les MEMES pid. Un superviseur qui sort fait sortir le pont (`sup.on("exit")`, `dev-bridge.mjs`
  l.250) : un moteur relance se lit en deux pid neufs. Juger sur les PID, pas sur `ps -o lstart` : la sonde a lu 13:13:16
  puis 13:13:15 pour le meme processus, a 10 s d'intervalle. [sonde : enfant du pont en v22, meme pid a + 10 s].
  ROLLBACK si l'un des deux pid disparait ou change avant T0 + 120 s. Superviseur vivant mais sur `/usr/bin/node` : pas
  une panne (c'est l'etat d'avant), mais le correctif n'agit pas : GESTE 2, et le lot me revient.
- **C3, QMD OU VAULT PAS PRETS A 30 S.** Mesure, pour 9800 puis 9810 :
  `P=$(ss -ltnpH 'sport = :9800' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)` non vide au plus tard 30 s apres
  l'apparition de `SUP` ; `ps -o ppid= -p $P` = `$SUP` ; `readlink /proc/$P/exe` = le node v22 ; `ps -o args= -p $P`
  contient `qmd.js mcp --http --port 9800`, ou `mcp-proxy --port 9810` ; puis
  `curl -s -m 10 -X POST http://127.0.0.1:9800/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"deploy","version":"0"}}}'`
  rend `"serverInfo":{"name":"qmd"` ; la meme requete sur 9810 rend `"name":"mcpvault"`. [sonde : qmd a l'ecoute a 0,8 s
  et vault a 1,0 s du lancement du pont, parent direct = le superviseur, exe v22, `qmd 2.1.0` et `mcpvault 0.16.0`
  repondent]. ROLLBACK si l'un n'ecoute pas a 30 s, n'a pas le superviseur pour parent, ou ne rend pas son `serverInfo`.
- **C4, ERREUR NOUVELLE AU DEMARRAGE DES CANAUX, lisible sans outillage, jugee contre l'etape 3.** Telegram : le meme
  message de test recoit sa reponse en moins de 2 min. Mobile : la vue se charge sur le telephone ; avec outillage, le
  `curl` de l'etape 3 rend le meme code, et `ss -ltnpH 'sport = :8792'` porte `pid=$SUP`. ROLLBACK si Telegram ne repond
  plus a 2 min, ou si la vue mobile ne se charge plus, alors que les deux marchaient a l'etape 3. [sonde : non jouable, un
  espace vide n'a ni connecteur ni conf mobile]. C'est ce critere qui couvre les chemins non mesures en v22 (liste plus
  haut).
- **A SURVEILLER, pas un critere de rollback : l'agent jarvis.** `ps -o pid,args --ppid $SUP` liste les agents a cote de
  `qmd.js` et `mcp-proxy` [sonde : liste lue]. Lance apres l'ecoute mesuree des demons (environ 1 s apres le pont,
  sonde), son environnement porte l'URL : `tr '\0' '\n' < /proc/<pid agent>/environ | grep ROSTER_QMD_HTTP_URL`. Lance
  avant, il ne l'a pas et garde son qmd stdio, qui repond desormais en v22 (recette R4). Dans les deux cas, jarvis a qmd.

**INTERDIT PENDANT LE DEPLOY : se connecter au pont 8790 pour lire `moteur.node`.** Il est mono-client : une seconde
connexion detourne les reponses de l'app. Tout se mesure par `ss`, `ps`, `/proc`, et `curl` sur 9800, 9810 et 8792.

**GESTES DE ROLLBACK.**
- **GESTE 1, rapide, sans git** : `printf 'systeme\n' > ~/AgentDesk/moteur-node.conf`, puis etapes 4 et 5. Temoin :
  `readlink /proc/$SUP/exe` = `/usr/bin/node`, 9800 et 9810 vides : l'etat d'avant le deploy, a l'identique (recette I1
  et I2).
- **GESTE 2, code** : `git -C ~/projets/berlioz switch --detach a10cead` (geste .git : annonce avant, regle 14), puis
  etapes 4 et 5. Temoin : le meme qu'au geste 1.
- **Retirer l'interrupteur** (`rm ~/AgentDesk/moteur-node.conf`) seulement quand le correctif repart : `a10cead`
  l'ignore, mais tant qu'il est pose, le correctif redeploye le lit et reste sur le node du PATH.

**BILAN DU 15/09 AU SOIR : LOT 4 CLOS, ET CE QUI RESTE OUVERT** (demande de Matteo relayee par Jarvis a 14h00,
verifie contre `main` `acb31d3`). Chaque point porte sa source ; une citation entre guillemets se retrouve par recherche
dans ce fichier. Ce qui n'a pas ete revérifié le dit.

**Etat des sous-PR du 15/09** (merges lus par `git log --merges` sur `acb31d3`) : R1 #204, merge `31fb67a` a 12:03 ;
R2 #205, `aec7c41` a 12:20 ; R3 #206, `a10cead` a 12:40, deployee a 12:41 ; environnement du moteur #207, `acb31d3` a
13:23, deploye a 13:25, C1 a C4 PASS. Recette live de Matteo sur l'ensemble : « tout est bon », Telegram compris, aucun
rollback (Jarvis). R1 et R2 deployees ensemble le 15/09 a 12:27, moteur redemarre (Jarvis). 4e (#203) deployee le
15/09 a 10:44 (Jarvis).

Ouvert :
1. **Sweep des vecteurs morts.** `verify:filtres` C1, C2 et C3 (C2 et C3 rouges, C1 vert pour la mauvaise raison :
   « ET C1 EST VERT POUR LA MAUVAISE RAISON ») ; `verify:berlioz` `DEFAUT-1 planning`, `DEFAUT-1 fiche`,
   `24-ordre-clos`, `25-backlog-chantier` (plancher inchange au 15/09 : 27 OK / 4 FAIL, memes noms) ; `plan-sur-planning`
   B2 (« porte `data-groupe-agent` disparue »). Et DETACHER les captures avant/apres du suivi git : un run en salit une
   dizaine (8 PNG dans le worktree de l'environnement moteur le 15/09). Question laissee ouverte au lot 4a, mise au
   sweep par Jarvis le 15/09.
2. **A6 d'`accord-surfaces`, rouge sur main** : le decor du vecteur ne branche pas `listerRejets`, la prod le fait. Geste
   nomme, non fait (« A6 D'ACCORD-SURFACES : ROUGE SUR MAIN, PARQUE », R2).
3. **Regles de coupure inertes du fil** : le bloc reduced-motion du fil (`index.css` l.2833 sur `acb31d3`) et la pause
   fenetre cachee du dock (l.2806) sont dans `@layer components` et visent des `@utility` animes : sans effet. Deux
   selecteurs mesures inertes, deux inertes par la cascade et non mesures au rendu (« DEFAUT HORS LOT 4 », 4e, ou ces
   lignes etaient l.2744 et l.2719). Pour le sweep ou le lot 7.
4. **`rk-filet-fort`, seule classe orpheline reelle** (mise a jour dans la section 4d, ci-dessus).
5. **Utilitaires d'animation globaux renvoyes au lot 7** (arbitrage Jarvis du 15/09, « Utilitaires globaux, renvoyes au
   lot 7 ») : `rk-fade` 14 porteurs, `rk-rise` 4, `rk-scale-in` 6 au compte de 4e. Recompte sur `acb31d3` (lignes `.tsx`
   de `src/` qui portent la classe) : `rk-fade` 14, `rk-rise` 4, `rk-scale-in` 6.
6. **`project.unclassified` et `order.rejets` charges sans consommateur au bureau** : `useRoster` les charge a chaque
   ouverture de fiche, le reducteur les garde (invariant « 24 champs »). Option 1 de Jarvis : au sweep (« POUR LE SWEEP
   (option 1 de Jarvis, 11h15) », R1).
7. **Garde statique contre la recidive d'un pont lance hors utilitaire** : nomme, non code (decision Jarvis, R3).
8. **Limite SIGKILL du superviseur** : un SIGKILL ne passe par aucun handler, ses demons partages lui survivent (« LIMITE
   NOMMEE », R3). Non corrige.
9. **Chemins de prod en v22** : Telegram VERIFIE par Matteo en live apres le deploy de #207 ; serveur mobile 8792 = HTTP
   200 au deploy, porte par le superviseur (releve de Jarvis). RESTENT NON MESURES : callback OAuth Google, STT, relais
   `wsl.exe` du poste, Playwright MCP en vrai navigateur.
10. **Controle de fuite en 4 points, adopte le 15/09 a 13:29.** Depuis le deploy de #207, la prod TIENT 9800 et 9810
    (qmd et mcp-proxy, enfants du superviseur). « 0 ecoute sur 9800/9810 », ecrit dans les preuves de ce chapitre,
    rougirait sur une prod saine. Le controle devient : (1) chaque ecouteur de 9800/9810 a pour parent le superviseur de
    prod, enfant du pont qui tient 8790 ; (2) aucun ne porte `ROSTER_WORKSPACE=/tmp/roster-*` ni un autre espace de test ;
    (3) les PID des demons de prod sont les memes avant et apres le run, et un PID change se remonte tout de suite ;
    (4) temoin dans le meme releve : le pont 8790 et son superviseur. A MESURER au prochain run : `test:unit` et les 4
    vecteurs qui lancent de vrais demons sur les ports par defaut (`apercu-ouverture-assets`, `capture-vignettes`,
    `projets-ui`, `tiroir-fichiers`) trouvent maintenant ces ports pris. Attendu, non mesure : leur demon sort sur
    EADDRINUSE et ne donne pas d'URL. Un test qui change de resultat se NOMME ; on ne le « corrige » pas en tolerant.
11. **Non mesures du lot 4, toujours ouverts** : la coquille de chargement de la fiche (`ProjectDashboard`, `rk-fade`),
    couverte par la regle de 4e mais non mesuree (« Ce que 4e NE prouve pas ») ; le bouton et le panneau LIENS en mode
    sombre (R1).
12. **TRANCHE : la pastille du bandeau « Depot »** (au plus 10, a cote de « Commits ») : recette de Matteo « tout est
    bon », sans suite.
13. **A ARBITRER.**
    - Le worktree `berlioz-fix-ouverture` (branche `docs/berlioz-residu-mnt-c`, `1a04361` du 10/09 21:11), monte et
      oublie. Releve du 15/09 soir : 0 fichier modifie ou non suivi, 0 commit non pousse, commit contenu dans
      `origin/main`, PR #178 mergee. Son retrait ne perdrait rien de ce que git suit ; les fichiers ignores n'ont pas ete
      releves.
    - Le fichier non suivi `Berlioz Console Setup-handoff.zip` a la racine de l'arbre principal (834 345 octets, date du
      10/09 21:26), et son flux `:Zone.Identifier` (21:28, `ZoneId=3`). Contenu du zip non lu ; origine non etablie.
14. **Suite du chantier V7** : lot 5 (Graph), lot 6 (Reglages) et lot 7 (Familles et filet), `docs/CONCEPTION-refonte-front-v7.md`
    l.213-224 ; la regeneration des baselines D8 part au lot 7 (« AUCUNE baseline regeneree (D8, lot 7) »).
    **Lot 5 EN PROD (recette validee 15/09, prod 3d07ce3)** (section suivante). **Lot 6 en cours**, 5 sous-PR
    (section du lot 6, apres celle du lot 5).

**Lot 5, la page Graphe V7** (ordre `2026-09-15-1528`, decision de Matteo du 15/09 15h27 contre le sweep des
vecteurs morts). Base main `eb5e438`, branche `feature/berlioz-v7-lot5-graphe`, worktree
`berlioz-wt-lot5-graphe`. UNE seule PR (cadrage accepte par Jarvis a 15h39 : une surface, la decouper
aurait double la regression complete sans rien isoler). Code : commit `2632704` (10 fichiers, 1321 insertions, 415 suppressions), plus cette section.

**Ce que le lot porte.** La carte, le pip d'etat, la grille, les fils orthogonaux bord a bord et les paquets de
la maquette (`berlioz-graph.html`), poses sur le moteur du graphe du 08/09 (`Graph.tsx`, `graphe-layout.mjs`,
`pulse-graphe.mjs`, bloc CSS du graphe dans `index.css`). Tous les gestes de l'app sont gardes la ou la
maquette est en retrait (conception l.75-76) : clic et Entree vers la fiche, drag, pan, zoom [0,35 ; 2,5],
recentrer, positions et vue memorisees par workspace, canvas non borne.

**Ecarts nommes a la maquette** (en tete de `Graph.tsx`, acceptes par Jarvis le 15/09 a 15h39) :
1. pip orange SEULEMENT pour un agent qui attend une decision, et c'est lui qui clignote ; encre pour un agent
   vivant, creux pour un arrete (regle de l'orange du lot 0 et d'AgentAvatar) ;
2. UN paquet par vrai `bus.message`, de l'emetteur vers le destinataire, 2,8 s de course (duree de la
   maquette) ; la boucle continue de la maquette n'est adossee a aucun message ;
3. les carres vermillon aux coudes disparaissent, les bouts portent des ports d'encre ;
4. agent arrete a `--rk-dim` et avatar eteint, pas 0,5 d'opacite (arbitrage AA du lot 1c) ;
5. agent arrete sans jetons mesures : « arret » seul, sans le creux (retouche d'accueil de Matteo du 12/09,
   point 7, appliquee a la flotte) ; un agent VIVANT garde son creux ;
6. AJOUT : les liaisons non mesurees (`state.graphe` a `null`) se disent par le creux du systeme ; avant, elles
   se rendaient comme le deny-by-default `[]`, un ecran sans fil (invariant §2).

**Trouve et corrige en cours de lot : deux fils sur un meme port.** Vu sur la premiere capture du vecteur
(15/09, etoile depuis jarvis) : jarvis->cm et jarvis->vera sortaient par le meme port du flanc droit et se
confondaient jusqu'au coude ; on ne lisait plus LEQUEL portait un echange. `routerGraphe` repartit les ports d'un
meme cote dans l'ordre de l'autre bout (le fil qui monte prend le port du haut). Test STRUCTUREL « jamais deux
fils sur un meme port » ; falsifie par REJEU sur une copie de `graphe-layout.mjs` aux decalages forces a 0 (la
copie dans le scratchpad, le code du lot intact) : **27 / 2**, exactement « deux fils sur le meme flanc » et le
test structurel ; la meme copie non sabotee **29 / 29**. Reste possible, nomme en tete de la fonction : deux coudes
de fils DIFFERENTS sur la meme verticale.

**Trouve au passage, HORS LOT, non corrige : une lecture sans reponse bloque tout le demarrage de la fenetre.**
Mesure du 15/09 (premier run de `graphe.verif`, page P3) : quand `graphe.lire` ne recoit JAMAIS de reponse, la
barre haute n'apparait pas en 90 s. Cause lue : `loadLists` (`useRoster.ts` l.1103) attend `loadGraphe` en serie
avant `loadArbitrages` et avant de poser la liste des agents, et une requete du transport n'a pas de delai (0
occurrence de timeout sur les requetes dans `agentHost.ts`). Le meme motif vaut pour chaque `await` de la chaine.
En prod le moteur repond ou la connexion tombe : NON MESURE en prod, le cas n'a ete produit qu'en harnais. Le
vecteur detourne donc le verbe (le vrai moteur repond « methode inconnue ») au lieu de le retenir. Pour le
sweep ou le lot 7 (famille des etats degrades) ; `useRoster.ts` est un invariant de la refonte, pas touche ici.

**L'horloge du graphe.** Elle tournait image par image pendant toute la fenetre de fraicheur (8 s) apres chaque
echange, pour 700 ms de course (lecture de `useHorlogeAnimee` sur `eb5e438`). `prochainReveil` (pur, 4 tests) :
images seulement pendant la course d'un paquet, un minuteur pour la fin de fraicheur, rien au repos ni en
fenetre cachee, et l'heure relue au retour au premier plan.

**Reference prise sur la base, AVANT toute edition** (15/09 15h40-15h44, controle de fuite en 4 points autour de
chaque run, instrument valide par un temoin positif : un faux espace `/tmp/roster-temoin` compte 1, 0 apres sa
fin) : `graphe.verif` **10 / 10** ; `verify:berlioz:avant` **27 OK / 4 FAIL**, memes noms que le plancher ;
`test:unit` **381 / 381** en 19,3 s. PID de prod de 9800 et 9810 (72877, 72880) identiques aux quatre releves.

**Preuves du lot.**
- `verify/graphe.verif.mjs` refait, **34 verdicts** fixes avant le run, trois pages sur un pont mono-client
  (decor par rpc avant la page, requetes par la socket de la page) : les 10 controles d'avant a la lettre, et 24
  neufs. **34 / 34** en 19 s.
- **LE PREMIER VRAI `bus.message` MONTRE EN HARNAIS** (le point « NON VERIFIE EN HARNAIS » du 08/09, 4.7) :
  publie par la socket de la page, temoin de la trame du moteur a l'id de l'enveloppe, fil plein, UN paquet qui
  porte cet id, et qui va de jarvis vers claudette (distance a jarvis 41 -> 68 px en 600 ms au run v2).
- Animations : pip et paquets arretes sous reduced-motion (le fil plein reste, et redevient pointille apres la
  fenetre) et en fenetre cachee ; controle positif du clignotement en mouvement permis ; 0 paquet au repos sur 6
  releves ; carte dans son cadre avec temoin d'instrument ; ports distincts ; persistance au rechargement ;
  Entree au clavier ; liaisons non mesurees dites, 0 fil invente.
- **Falsification, predictions ecrites avant les runs** (scratchpad `predictions-leviers-v3.txt`), toutes tenues
  a l'identique :
  `graphe-paquets-sans-echange` **31 / 3** (repos, id du paquet, sens) ; `graphe-animations-sans-veille`
  **33 / 1** (fenetre cachee) ; `graphe-mouvement-reduit-ignore` **32 / 2** (pip et paquet sous reduced-motion) ;
  `graphe-non-mesure-muet` **33 / 1** (creux des liaisons). Chaque levier casse sa garantie et rien d'autre.
- Captures pour lecture, non versionnees : `verify/captures/graphe/graphe-clair.png`, `graphe-sombre.png`,
  `graphe-echange.png` (fil plein et paquet en course).
- Tests purs : `graphe-layout` et `pulse-graphe` **40 / 40** ; `tsc --noEmit` exit 0 ; `vite build` exit 0 en 5 s (sortie hors du depot).
- `verify:berlioz` **27 OK / 4 FAIL, memes noms que la reference**, deux fois (chaine v3 et regression) ; 3 « ALERTE mono-client » (4 sur la base). `test:unit` **392 / 392** en 20 s (381 + 11 neufs : 5 `routerGraphe`, 4 `prochainReveil`, 2 de routage net).
- **REGRESSION COMPLETE DU LOT** (derniere et seule PR) : 15/09 16h14-16h34, 78 scripts sur 82 (tous les `verify:*` et `*falsify*` de `package.json`), sur
  l'arbre du lot AVANT le correctif des classes ci-dessous ; apres le correctif, rejoues : `verify:jetons` 8 / 8,
  `graphe.verif` 34 / 34, tests purs 40 / 40, `tsc` exit 0.
  - VERTS : pairs 9, endormir 8, cablage 15, arbitrages 25, version 12, reponse 20, identite 16, droits 20,
    contraste 9, theme 22, barre 38, rideau 46, ciel 42, accord 27, flotte 31, panneau 63, defilement 18, fil
    24, barre-agent 30, reglages 48, budget 8, import 10, mcp 22, tailnet 16, fiche 30, fiche-bureau 8,
    cas-laids 23, vitrine 21, projets 23, liens 13, doc 13, apercu 12, tiroir 15.
  - ROUGE DU LOT, CORRIGE : `verify:jetons` 7 / 1, « CLASSES DEFINIES SANS PORTEUR : rk-graphe-fil--silencieux,
    rk-graphe-port--silencieux ». `Graph.tsx` composait ces noms a l'execution (`rk-graphe-fil${rang}`) : aucune
    recherche ne les trouvait. Noms ecrits en entier (pips compris), 8 / 8.
  - ROUGES ANTERIEURS, noms identiques a leur reference : `verify:berlioz` 4 (plancher) ; `verify:filtres` C2,
    C3 (lot 1) ; `verify:planning` D7 (2d) ; `verify:canaux` C4 (2d) ; `verify:horloge` 0 / 2 (vecteur mort, 2d) ;
    `verify:refonte` arrete avant de conclure (lot 1).
  - NON MESURE, cause etablie, hors lot : `verify:effort`, 0 verdict. Le vecteur monte un vrai superviseur sur
    `~/AgentDesk` (`effort-ui.verif.mjs` l.34), dont le verrou est tenu par le superviseur de PRODUCTION
    (`~/AgentDesk/supervisor.lock` : pid 72869, `since` 11:25:05Z, le demarrage du deploy de #207) : le
    superviseur du vecteur sort en 2 (`supervisor.locked`, `supervisor.mjs` l.5574) avant tout chargement de
    page, donc avant tout fichier du lot. Vert au 2d le 11/09 ; ce que tenait alors ce verrou n'est pas
    revérifié. A NOTER POUR LE SWEEP : ce vecteur pointe un vrai superviseur sur l'espace de la prod, et seul le
    verrou l'arrete.
  - FALSIFICATIONS : toutes sortent en rouge sous leur levier. Comptes lisibles : assets-vue 8, consigne 3,
    consigne-fil 10, liens-projet 7, providers 2, stopped-at 1, rideau 13, ciel 1, flotte 1, accord 2, quota 2,
    notes 9 et 7, agenda 2 et 1, gmail 4 et 4, oauth 2, fenetre-garde 6, apercu 7, tiroir 3 (T2, T4, T8). Les
    falsifications du moteur sans compte lisible (document-sortant, pont, connexion, verrou-destination,
    media-sortant-fil, photo-sortante, poste, carte, geste, nav x2, recettes x4) sortent sur une `AssertionError` ;
    0 signature de plantage dans les 78 journaux (`ERR_MODULE_NOT_FOUND`, `SyntaxError`, `ReferenceError`).
    `test:falsify:fp` 18 / 18.
  - EXCLUS, nommes : `verify:fenetre` (coupe la production quelques secondes, en-tete du vecteur) ; `verify:ui`
    (vrai tour de modele, rouge anterieur 6.20) ; `verify:berlioz:avant` (ecraserait le jeu de reference, joue
    une fois sur la base) ; `test:falsify` (harnais moteur entier, 0 fichier `sidecar` touche). Les
    `visual-*.spec.mjs` (D8).
- Controle de fuite : PID de prod de 9800 / 9810 (72877, 72880) inchanges a chaque releve, 0 processus sur un
  espace de test, 0 pont de test a l'ecoute. Aucun des 78 scripts n'a change un PID ni laisse un processus ou un pont
  (releve avant ET apres chacun). Carry-over du 15/09 (point 10) : `test:unit`, `verify:projets`,
  `verify:tiroir` et `verify:apercu` sont VERTS, sans fuite, et leurs journaux portent 0 « EADDRINUSE ». L'echec de
  liaison attendu n'est donc pas observe ; pourquoi, non revérifié. Fait releve au passage (grep du 15/09) : les
  quatre lancent encore `dev-bridge.mjs` par leur propre `spawn` (`projets-ui` l.121, `tiroir-fichiers` l.144,
  `apercu-ouverture-assets` l.77, `capture-vignettes` l.71, ce dernier sans script), sans `demarrerPontDeTest` ni
  `ROSTER_QMD_BIN`.

**Ce que le lot ne prouve pas.**
- WebView2 : le clignotement et les paquets dans la fenetre native, le reglage de mouvement reduit de Windows,
  la fenetre native reduite. Recette live.
- Le pixel (D8, lot 7) : `verify/visual-graphe.spec.mjs` et ses deux references sont PERIMES par construction
  (son commentaire l.59 decrit encore les jonctions) ; non lance.
- Le mode sombre n'a qu'une capture pour lecture (`graphe-sombre.png`), aucun verdict ; l'ombre dure y est
  `#000` sur fond sombre, comme la maquette, et comme partout sauf la vitrine (R1) : a regarder a la recette.
- Un agent en file ou endormi sur le graphe : couvert par `statutAffiche` (inchange), non exerce par le vecteur.
- Deux coudes de fils differents sur la meme verticale (ci-dessus).

**Lot 6, les Reglages V7** (ordre `2026-09-15-1723`, apres le lot 5 en prod). Decoupe en 5 sous-PR, cadrage accepte
par Jarvis le 15/09 a 17h32 : **6a** hub, **6b** creation d'agent, **6c** canaux, **6d** automatisations et actions
machine, **6e** intendance de projet, vue mobile sous les tokens et regression complete du lot. Une branche, une PR, un
deploiement par sous-lot.

**Ecarts entre l'ordre et le code, mesures au cadrage** (conception §3 et §4 corrigees dans 6a) :
1. le hub avait **5 portes, pas 7** : agent, canaux, rituels, mobile, poste (`Reglages.tsx` l.35-68 sur `3d07ce3` ;
   deja 5 sur `7b02b98`, dernier commit avant le 10/09 21h, soir d'ecriture de la spec) ;
2. **« regles permanentes »** : surface retiree le 04/09 (decision de Matteo, option B, `7b89008` a `1b46747`, moteur
   des regles durables retire en `4388e58`). Pas de tuile ;
3. **« assistant »** (canaux) : fondu dans la surface Canaux le 28/08 (0 occurrence dans `ChannelsPanel.tsx` le 15/09) ;
4. **« version servie » : MANQUE MOTEUR NOMME, NON IMPLEMENTE.** Le bureau ne la recoit par aucun verbe ni evenement
   (`supervisor.ready` porte `{workspace, pid}`, `agentHost.ts` l.716 ; seul le serveur mobile la recoit,
   `supervisor.mjs` l.1609). Matteo, relaye par Jarvis le 15/09 a 17h40 : « non on s'en fout, passe ». Pas de
   micro-lot moteur ; la tuile Regie porte le theme seul.

**Sous-lot 6a, le hub.** Base `main` `3d07ce3`, branche `feature/berlioz-v7-lot6a-hub`, worktree `berlioz-wt-lot6a-hub`.
Code : commit `5b3ae61` (6 fichiers, 807 insertions, 35 suppressions), plus cette section et la correction de la
conception.

**Ce que 6a porte.** Le damier de la maquette (`berlioz-reglages.html`) : 4 colonnes sur 2 rangees, la creation
d'agent sur les deux rangees, papier et encre alternes dans la grille 3 x 2, un pictogramme pixel et une ligne par
tuile. Sept tuiles, dans l'ordre de lecture et du clavier : Nouvel agent, Canaux, Intendance, Automatisations, Vue
mobile, Actions machine, Regie. Les quatre sujets de la maquette gardent sa teinte. Deux portes neuves : **Intendance**
(seconde porte ; la carte « Importer ou creer » de la vitrine reste) et **Regie** (bascule le theme par
`basculerMode`, le mecanisme de l'interrupteur de la barre haute). En sombre, deux valeurs sombres (`#0C0B0A` /
`#1C1B18`, maquette `berlioz-theme.js` l.41-43). Un damier strict est impossible avec une tuile sur deux rangees : le
filet (gouttiere de 1 px) separe toujours deux tuiles. Inventaire des gestes avant / apres dans la PR.

**Trouve et corrige en cours de lot.**
- **Collision de nom de classe.** `.rk-damier` existait deja : la grille 10 x 12 px du detail de contexte
  (`ContexteDetail.tsx`). La regle du contexte, plus loin dans `index.css`, l'emportait, et les sept tuiles
  s'empilaient dans des colonnes de 12 px. `tsc`, `vite build` et `verify:jetons` etaient verts (ce dernier cherche
  les classes SANS porteur, pas les classes definies deux fois) ; le vecteur du hub l'a vu par son temoin de
  voisinage (4 paires au lieu de 7 au moins). Classe renommee `.rk-reglages-damier`, jetons `--rk-tuile-*` (0
  occurrence de `--rk-damier`, `--rk-tuile`, `rk-tuile`, `rk-picto` sur `origin/main`, mesure du 15/09). **Angle mort
  de `verify:jetons` nomme, non corrige** : une classe definie deux fois par deux composants sans rapport ne rougit
  nulle part. Pour le sweep.
- **Deux angles morts du vecteur au premier jet.** Le verdict du filet ecartait en silence les tuiles qui se
  recouvrent (il ne gardait que les ecarts de -1 a 4 px) ; un clic intercepte arretait tout le run. Recouvrement
  devenu un verdict, clic borne par porte. Rejeu sur l'arbre encore en collision : **20 / 11**, recouvrement rouge en
  clair et en sombre, run alle au bout.
- **Noms desalignes de 8,3 px** dans la rangee du haut (la ligne de l'Intendance tenait sur quatre lignes et le
  centrage remontait son nom). Vu sur la capture d'un run vert, aucun verdict ne le disait. Verdict ajoute, controle
  positif sur le CSS fautif **31 / 2** (les deux alignements), corrige par une ligne qui reserve quatre lignes.

**Couverture.** Avant 6a, la porte « poste » (Actions machine) n'etait parcourue par AUCUN vecteur (grep du 15/09 :
`poste-journal.verif` passe par une page isolee). `verify/reglages-hub.verif.mjs` ouvre les sept portes.

**Reference prise sur la base, AVANT toute edition** (15/09, controle de fuite en 4 points, instrument valide par un
temoin positif : un faux espace `/tmp/roster-temoin-lot6a` compte 1, puis 0) : `verify:berlioz:avant` **27 OK / 4
FAIL**, memes noms que le plancher (`DEFAUT-1 planning`, `DEFAUT-1 fiche`, `24-ordre-clos`, `25-backlog-chantier`),
196 s.

**Preuves de 6a.**
- `verify/reglages-hub.verif.mjs` (neuf ; lance a la main comme `graphe.verif`, sans script `package.json`, dont la
  modification demande confirmation) : **33 / 33** en 6 s. Predictions ecrites avant chaque run (scratchpad
  `predictions-6a.txt`), toutes tenues. Sept portes (surface absente avant le clic, ouverte par la tuile, refermee sur
  le hub ; la regie bascule le theme par le mecanisme de la barre haute et annonce le mode vise) ; Tab dans l'ordre de
  lecture, contour visible sur les sept ; damier en clair et en sombre (aucun recouvrement, filet entre voisines,
  alternance 3 x 2, un fond par teinte, teintes de la maquette, aucun pave clair en sombre) ; noms alignes par
  rangee ; nom et ligne a 4,5:1 au moins (plus faible 4,63) ; 1024 x 700 sans defilement ni debordement ; 0 erreur
  console.
- **Falsification** : `ROSTER_SABOTAGE=reglages-porte-muette` **32 / 1**, seul rouge « porte intendance », comme
  predit. Controles positifs par rejeu sur l'arbre fautif : collision **20 / 11**, alignement **31 / 2**.
- Vecteurs par les portes du hub : `verify:canaux` **13 / 1** (C4, rouge anterieur du 2d, identique a la
  reference) ; `mobile-droit-permanent-ui` **14 / 14** ; `mobile-octroi-agir-ui` **11 / 11** ; `verify:contraste`
  **9 / 9** ; `verify:theme` **22 / 22** ; `verify:barre` **38 / 38**.
- **`rituels-ui` : VERDICT INCOMPLET, ROUGE ANTERIEUR, ATTRIBUE PAR A/B.** Il attend l.115 le texte « Rituels
  existants », qui vit dans `RitualsPanel` ; depuis le 30/08 (`5dda158`, Automatisations R4), ce panneau ne s'ouvre
  que par le lien « Rapports de projet (brief / digest) » en pied de `AutomationsPanel`. Le vecteur date du 19/08 et
  clique la porte, pas le lien. A/B : les 5 fichiers du lot remplaces par ceux de `origin/main`, meme arret a la meme
  ligne ; fichiers restaures depuis HEAD, identiques. Hors lot, non corrige : a reprendre au 6d, qui restyle les
  automatisations. Au passage, l.115 passe `{ timeout }` en ARGUMENT de `waitForFunction`, et non en option : le delai
  voulu de 10 s est ignore (30 s par defaut).
- `verify:berlioz` **27 OK / 4 FAIL, memes noms que la reference** (192 s) ; `test:unit` **392 / 392** en 20 s ;
  `tsc --noEmit` exit 0 ; `vite build` exit 0 en 5 s (sortie hors du depot) ; `verify:jetons` **8 / 8**.
- **Controle de fuite en 4 points** avant et apres chaque run : PID de prod identiques a chaque releve (pont 192636,
  superviseur 192653, 9800 192661, 9810 192665). Un releve « a examiner » apres `mobile-droit-permanent-ui` : un
  superviseur de test et son `tailscale status --json` encore en arret au moment du releve, disparus a la lecture
  suivante et absents du releve « avant » du vecteur suivant. Mesure prematuree, pas de fuite ; nommee.
- Captures pour lecture, non versionnees : `verify/captures/reglages/hub-clair.png`, `hub-sombre.png`,
  `hub-1024.png`. Les captures `verify/captures/berlioz/*` reecrites par les runs sont laissees non commitees.

**Ce que 6a ne prouve pas.**
- WebView2 : survol, carre du coin et contour de focus dans la fenetre native. Recette live.
- Le pixel (D8, lot 7).
- Les surfaces derriere les tuiles : inchangees ici, restylees de 6b a 6e.

**Ordre `2026-09-15-2106`, accueil (Claudette 2), PR-A = sous-lots 1 et 2.** Base `main` `974de4f`, branche
`feature/berlioz-accueil-design`, worktree `berlioz-wt-accueil-design`. Commits `9db6050` (correctif des seuils du
quota, defaut anterieur), `15c1c2f` (sous-lot 1, compte d'agents), `e1fbed5` (sous-lot 2, ciel et reglette). Le
sous-lot 3 (ligne d'agent en pause) suit en PR-B, apres le merge du sous-lot A de l'onglet agent (Claudette 1), dont il
consomme `statutAffiche(agent, { sante })` et `heureEtat(...)`.

**Ce que PR-A porte.** Barre haute : « 3 actifs » au lieu de « 3/5 actifs », accorde, le total declare garde dans
l'infobulle (decision de Matteo du 15/09). Accueil : rangee du ciel a 56 / 52 de padding vertical (36 / 32 et flancs 30
sous 800 px) ; reglette de liens (`RegletteLiens.tsx`, porte `data-surface="reglette-liens"`) juste au-dessus de la
flotte, 44 px (40 sous 800 px), six liens de `src/lib/liens-utiles.mjs` (URL de l'ENT provisoire), clic ->
`ouvrirDehors` ; flotte sans marge ni filet haut. Logos `claude` et `googledrive` ajoutes a `icones-provider.tsx`,
glyphe neutre `ent-dauphine`.

**Reference prise sur la base, AVANT toute edition** (15/09, 21h38-21h48, controle de fuite en 4 points, instrument
valide par un temoin positif : un faux espace `/tmp/roster-temoin-accueil` compte 1, puis 0) : `test:unit` **392 /
392** ; `verify:barre` **38 / 38** ; `verify:ciel` **42 / 42** ; `verify:flotte` **31 / 31** ; `verify:accord` **27 /
27** ; `accueil-tableau-de-bord` **16 / 16** ; `accord-surfaces` **3 / 1** (A6, erreur 501 cote telephone, anterieur) ;
`verify:berlioz:avant` **27 OK / 4 FAIL**, memes noms que le plancher. Geometrie a 1024 x 700 : ciel 290 px, premier
agent jusqu'a 540 px sur 700, soit **160 px de marge** ; le « 177 px » ecrit dans `index.css` datait d'avant le 12/09.

**Trouve et corrige en cours de lot.**
- **Seuils de la jauge de quota sous la largeur qu'ils ouvrent : defaut ANTERIEUR.** `verify:barre` a rougi apres le
  sous-lot 1 (**39 / 3**) : a 1024, retirer « /2 » elargit la cellule du quota de 27 px (362 -> 389) et franchit le
  seuil de 380 px ; la forme pleine (366 px requis) s'affiche a 23 px de marge pour 24 exiges. Sonde de balayage de
  1024 a 2560 par pas de 8 : sur la base `974de4f` (BarreHaute de la base remise en place le temps de la sonde, puis
  restauree, `cmp` identique), **1496 et 1504 px ecretaient la cellule** (16 et 8 px) et 1048, 1208, 1312, 1512, 1520,
  1528 passaient sous 24 px de marge ; dans le lot avant correctif, ecretage de 1464 a 1480 (22, 14, 6 px). Le vecteur
  ne mesurait que 1024, 1440 et 2560. Seuils portes a **400** (366 + 24) et **610** (582 + 24) ; sonde apres
  correctif : **0 largeur fautive sur 193**. Effet visible : l'heure de reinitialisation apparait vers 1520 px de large
  (1496 sur la base), toujours dans l'infobulle. Balayage ajoute a `verify:barre`, temoin sous
  `barre-jauges-jamais-compactes` (58 largeurs coupees). Non mesure : un pourcentage a trois chiffres ajoute un chiffre
  par jauge, estime a 7 px ; a 100 % sur les deux jauges, la marge tomberait vers 20 px, sans ecreter.
- **Commentaires faux corriges au passage** (regle 13) : « cellule < 300 px » dans `BarreHaute.tsx`, `JaugeQuota.tsx` et
  `uiSabotage.ts` (le seuil valait 380) ; « de l'air avant la flotte » dans `index.css` (la marge est retiree) ; « 177 px
  de marge » (mesure d'avant le 12/09).

**Preuves de PR-A.**
- `verify/reglette-liens.verif.mjs` (neuf, `pnpm verify:reglette`, script autorise par Jarvis) : **31 / 31**. Porte et
  place (entre la charniere et la flotte dans le DOM, collee a la flotte au pixel, touche le ciel quand la charniere est
  vide), liste lue dans le module, logos de 14 px et leurs couleurs, clic -> `ouvrirDehors` avec l'URL exacte (repli
  `window.open` mesure), aucune surface interne ouverte, 44 / 40 px, fond `--rk-panel` et filet `--rk-rule` en clair et
  en sombre, contraste des noms, 1024 x 700 sans lien coupe, 0 erreur console. Releve sans seuil a 1536 x 793 (cinq
  agents, sans agenda) : ciel 276, reglette 40, flotte 406, sans defilement (repere maquette 351 / 40 / 330).
- **Falsification** : `ROSTER_SABOTAGE=reglette-lien-inerte` **30 / 1**, seul rouge le geste D, comme predit.
- `verify:barre` **44 / 44** (+4 compte, +2 balayage) ; `verify:theme` **22 / 22** ; `verify:ciel` **42 / 42**, a
  1024 x 700 ciel 316 et premier agent jusqu'a **564 px sur 700 (136 px de marge)**, a 1440 x 900 412 / 714, a
  2560 x 1440 412 / 984, pile sur la prediction ; `verify:flotte` **32 / 32** (+1bis, « 2 actifs ») ; `verify:accord`
  **27 / 27** ; `accueil-tableau-de-bord` **16 / 16** ; `accord-surfaces` **3 / 1**, meme A6 ; `verify:berlioz`
  **27 OK / 4 FAIL**, memes noms que la reference ; `test:unit` **392 / 392** ; `tsc --noEmit` exit 0 ; `vite build`
  exit 0 (sortie hors du depot) ; `verify:jetons` **8 / 8**.
- **Predictions** (ecrites avant chaque run) : tenues, sauf mon compte de checks du vecteur reglette (32 predit, 31
  reels : le bloc E en porte 5). Le rouge de `verify:barre` n'etait pas predit, et c'est lui qui a trouve le defaut.
- **Controle de fuite en 4 points** avant et apres chaque run : PID de prod identiques a chaque releve (pont 217108,
  superviseur 217133, 9800 217141, 9810 217145). Les espaces de test vus vivants a partir de 22h appartenaient a un AUTRE
  worktree (`berlioz-wt-onglet-agent-a`, Claudette 1 : ponts `fil-1a` et `panneau-dock`, et un `claude-peers` lance
  avec `ROSTER_WORKSPACE=/tmp/berlioz-panneau-dock`), jamais a ces runs.
- **COLLISION DE DEUX AGENTS QUI VERIFIENT EN MEME TEMPS** (15/09, 22h20). Mes captures « apres » ont perdu leur pont
  (« watchdog : client desktop parti », puis expiration) pendant que Claudette 1 lancait `fil-1a` puis `panneau-dock`.
  Les deux cotes choisissent leurs ports « libres au moment du test » (`freePort` depuis 18790 pour le pont de test,
  `freePort` de `startPreview` pour Vite) : deux runs concurrents peuvent se croiser. Le chemin exact de cet incident
  n'est PAS etabli (course entre le test du port et le bind : supposee). Lecture du mecanisme : aucun des deux ports
  n'est surchargeable par l'environnement ; `demarrerPontDeTest` prend `portForce ?? freePort(18790)`, `startPreview`
  prend `port || freePort(4321)` du harnais, et `freePort` ecoute, ferme, puis rend le port. 26 vecteurs appellent
  `startPreview({ command: pont.viteCommand() })` sans port. `verify:berlioz` (22:15:59-22:19:40) n'a croise aucun pont
  etranger (releves avant et apres).
  **Protocole adopte le 15/09 a 22h24 par les deux Jarvis** : tout run a port passe par
  `flock /tmp/berlioz-vecteurs.lock <commande>` (`test:unit` reste libre). Temoin : pendant un run de l'autre worktree,
  `flock -n` sur le verrou echouait, et un `flock` bloquant a attendu **47,5 s** qu'il soit relache. Fix durable (ports
  distincts par worktree) : a decider apres PR-A.
  Un instrument faux au passage : `pgrep -f "sidecar/src/dev-bridge.mjs"`, cense trouver les ponts etrangers, a trouve le
  shell qui l'executait (sa ligne de commande contient le motif, et son dossier est ce worktree). Le releve de fuite du
  meme instant comptait 0 espace de test ; aucun run n'est parti sur ce faux positif.
- Captures pour lecture, non versionnees : `verify/captures/reglette/*.png` ; accueil avant (`974de4f`) et apres, clair
  et sombre, a 1024x700, 1440x900, 1536x793 et 2560x1440 (script hors depot). Les captures « apres » ont ete reprises
  SOUS LE VERROU : 8 images, 0 erreur console, fuite 2/2. Releve du meme decor (cinq agents, agenda et emails) : a
  1536 x 793, ciel 316, reglette 40, flotte 365, sans defilement (sur la base : ciel 290, flotte 415) ; a 1024 x 700,
  ciel 316, reglette 40, flotte 272, et **la flotte defile avec cinq agents** (322 px sans defilement sur la base). Le
  premier agent y reste entier a l'ecran (428 a 492 px).

**Ce que PR-A ne prouve pas.**
- Le chemin Tauri `openUrl` des liens de la reglette : le repli `window.open` est mesure, pas la webview. Recette live.
- WebView2 : survol des liens, rendu des logos, fenetre native.
- La provenance des traces `claude` et `googledrive` contre simple-icons 16.30.0 (recopies de `gen-reglette.mjs`) :
  FERME le 15/09 au soir, apres le merge. Attribut d compare lettre a lettre a `claude.svg` et `googledrive.svg` de
  simple-icons@16.30.0 (jsdelivr) : identique, 1811 et 483 caracteres ; couleurs lues dans `data/simple-icons.json` de
  la meme version. Meme comparaison faite independamment par Jarvis. Commentaire corrige dans PR-B.
- Le pixel (D8, lot 7).

**Mesures prises au cadrage, pour PR-B (ligne d'agent en pause), lues dans le code sur `974de4f`.**
- `status: error` : pose seulement par `supervisor.mjs` l.3015-3017 a la reception de l'IPC `{type:"error"}`, emis par
  `agent-child.mjs` l.1271-1273 dans le catch de `runSession`, suivi immediatement de `process.exit(1)`. Aucun
  `agent.status` n'est emis au passage : le front ne voit `error` que si un `agent.list` tombe dans cette fenetre. Le cas
  « Erreur a » + creux ne sera donc couvert qu'en unitaire.
- **GAP 1 - un SIGKILL ou un OOM se lit comme une pause.** `child.on("exit")` (l.3021-3037) classe `health.state` en
  `"dead"` pour un code non nul, en `"stopped"` pour 0 ou `null` (l.3032). Un process tue par un signal sort avec
  `code === null` : il se lira « En pause », jamais « Erreur ».
- **GAP 2 - un crash s'oublie au redemarrage du moteur.** `health.state` vit en memoire seulement (Map `observed`,
  l.804 ; valeur initiale `"unknown"`, `observability/state.mjs` l.192), comme `stopped_at` (registre neuf). Crash puis
  redemarrage du moteur : `stopped`, `stopped_at` null, `"unknown"`, donc « En pause a » + creux.
- `health.state = "error"` existe aussi en fin de tour `result.is_error` (`state.mjs` l.376), sur un agent VIVANT : ce
  n'est pas un crash.
- Reveil : `maybeDemarrerParPair` (l.1101-1125) demarre a froid un agent arrete sur message d'un pair ou d'un
  connecteur. Aucun libelle de PR-B ne reposera sur « arrete = pas de reveil ».
- La doublure `sidecar/test/berlioz-child.mjs` n'a aucun moyen de sortir en echec (variables lues : `COMMIT`,
  `OUTILS_APRES`, `TOUR_MS`, `TOUR_LONG_SI/MS`, `MESURES`) : levier de test `BERLIOZ_CHILD_CRASH_SI` valide par Jarvis
  pour PR-B.

**Rattrapage cible apres le deploy de PR-A** (15/09, 23:00-23:18, sur `8d5b9c5` = arbre du worktree ; prod relancee en
pont 356652, superviseur 356669, 9800 356677, 9810 356681). Jarvis avait valide le deploy sans la regression complete
que l'ordre placait avant ; il l'a reduite a un rattrapage cible (la complete reste due au prochain passage) : 24
entrees choisies par grep sur ce que PR-A peut toucher, sous `flock`, garde memoire et fuite en 4 points. **Aucun rouge
nouveau cause par #212.**
- Verts : `test:unit` 392 ; `verify:budget` 8 ; `verify:rideau` 46 ; `verify:contraste` 9 ; `bascule-agents` 10 ;
  `verify:barre-agent` 30 ; `connecteurs-agent-ui` 14 ; `verify:defilement` 18 ; `droits-agent` 12 ; `verify:endormir`
  8 ; `faux-verts-modele-quota` 7 ; `verify:mcp` 22 ; `plugins-skills-agent-ui` 16 ; `verify:reglages` 48 ;
  `verify:pairs` 9 ; `selecteur-modeles-ui` 8 ; `graphe` 34 ; `reglages-hub` 33 ; `verify:liens` 13.
- `reglette-lien-inerte` : **30 / 1**, attendu (seul le geste rougit), cette fois sur l'arbre final.
- `verify:panneau` **62 / 1** : « FOND 1w », anterieur (sonde fixe tombee sur la reglette) ; le geste protege, « le fond
  reste cliquable », est vert. Correctif de la sonde livre dans #211.
- `verify:fil` **21 / 3** au premier passage (decor Telegram), **24 / 24** rejoue seul : instable.
- `verify:effort` et `verify:ui` : **0 assertion**, environnement. Voir le piege durable 1.

**Pieges durables nommes ce soir.**
1. **Deux vecteurs visent l'espace de travail REEL de Matteo.** `effort-ui.verif.mjs` (l.34) et `roster-ui.verif.mjs`
   (l.28) appellent `demarrerPontDeTest({ workspace: ${HOME}/AgentDesk })`. Prod en marche, son superviseur tient le
   verrou (`~/AgentDesk/supervisor.lock`, pid 356669 le 15/09) et le leur sort en `exit 2` (`supervisor.mjs` l.5574,
   « instance deja lancee ») : 0 assertion, rouge d'environnement. **Prod arretee, ils demarreraient un superviseur sur
   le vrai workspace.** Pour le sweep des vecteurs.
2. **`:has-text()` non strict contre les libelles de la reglette.** La reglette (« GitHub », « Claude », « Drive »...)
   precede la flotte dans `[data-surface="accueil"]`, et `:has-text()` accepte une sous-chaine sans casse : un agent
   nomme « Claude » ou « Drive » ferait cliquer un lien au lieu de sa ligne. Mesure du 15/09 : 146 textes cherches par
   les vecteurs, **0 collision** aujourd'hui.
3. **La garde memoire du harnais tue les taches de fond.** Le lanceur du rattrapage a ete arrete a 23:05 « because the
   system is running low on memory » (aucun OOM noyau, `journalctl -k` vide) ; reprise sans perte par tranches au
   premier plan (lanceur reprenable, fenetre d'environ 390 s par appel). Des traineees de hooks (`session-start.sh` et
   `qmd update`, lances par le binaire `claude` que demarrent certains vecteurs) ont ete vues pendant les runs ;
   leur poids sur la memoire est une hypothese, pas une mesure.

**PR-B = sous-lot 3, la ligne d'agent en pause.** Base `main` `7775eef` (merge de #211), branche
`feature/berlioz-accueil-pause`, creee dans le worktree `berlioz-wt-accueil-design` (annonce relayee par Jarvis).

**PROTOCOLE ALLEGE, DECIDE PAR MATTEO LE 15/09 A 23H28**, relaye par Jarvis, mot pour mot : « on code, on analyse le
screen et si tout est bon on merge et on deploy », « je ne veux pas qu'on fasse les tests ». Pour PR-B et pour elle
seule : ni vecteur, ni regression complete, ni falsification, ni reference avant ; la preuve est l'image, lue par
Jarvis et Matteo. Ce qui a tourne quand meme parce que le code l'imposait : `tsc --noEmit` exit 0, `vite build` exit 0,
et `test:unit` **397 / 397** (le changement de `lib/flotte.mjs` cassait par construction F1 et F3 ; `flotte.test.mjs`
reecrit, 7 / 7, et sous `flotte-arret-muet` seul F1 rougit).

**Ce que PR-B porte.**
- `lib/flotte.mjs` : l'etat de ligne se branche sur `statutAffiche(agent, { sante })` (etat-agent.mjs), zero regle
  recopiee ; `error` sort de « arrete » et devient « erreur » (statut error vivant, ou sortie en echec `health.state
  "dead"`) ; « erreur » RESTE dans le groupe des etats coupes, parce que `AgentPane.tsx` reutilise `etatLigne` et
  `transitionLigne` pour l'avatar de son en-tete (un crash y debranche toujours). Nouveau `porteLigne` (Reprendre /
  Relancer) ; `droiteLigne` ne porte plus l'heure d'arret ; `TRACEURS` perd « coupe » et « veille ».
- `Flotte.tsx` : « En pause a HH:MM » ou « Erreur a HH:MM » (heure de `heureEtat`, creux NonMesure sans instant
  mesure), puce de 8 px (carre creux / plein orange), geste Reprendre ou Relancer (`agent.start`). La ligne devient un
  CONTENEUR a deux boutons freres (identite etendue a toute la ligne, geste pose au-dessus) : plus de bouton dans un
  bouton. Le geste porte `data-geste-ligne`, pas `data-action="reprendre"` (deja porte par l'ecran d'etat de la fiche).
- `AgentAvatar.tsx` : etat « pause » (filet plein, gris, .7). `index.css` : regles de la ligne en pause, retrait du
  silence, de la prise, des traits attenues et du nom attenue, revelation du libelle d'etat en quatre crans.
- `sidecar/test/berlioz-child.mjs` : levier de test `BERLIOZ_CHILD_CRASH_SI` (sortie en code 1). Garde-fou : il prouve le
  chemin FRONT d'un crash, pas la semantique reelle d'un crash d'agent-child.
- `uiSabotage.ts` : `flotte-arret-muet` redefini sur la garantie qui reste. `icones-provider.tsx` : provenance fermee.

**Retraits decides par Matteo en validant la maquette (D7), sur une ligne en pause** : les traits des dix dernieres
minutes (gardes expres depuis le 11/09) ; la ligne de silence et la prise ; la colonne « arret HH:MM » et les jetons ;
l'attenuation du nom. **Transition « debranche »** : son support a disparu ; equivalent, la revelation du libelle d'etat
en quatre crans (520 ms), coupee sous mouvement reduit et fenetre cachee ; coupe franche en repli si Matteo la refuse.

**Vecteurs rendus obsoletes par PR-B, A RE-VISER au prochain passage de regression** (non fait, protocole allege) :
`verify/flotte.verif.mjs` l.174 (ligne-bouton), l.178 (tirets et prise), « garde ses traits recents », l.299-300
(« arret » en colonne de droite), l.308 (creux des jetons des lignes arretees) ; `ciel.verif.mjs` l.313 et
`accueil-tableau-de-bord.verif.mjs` l.95 prennent `closest("button")` depuis le nom, desormais le bouton de l'identite
(hauteur de ligne a re-mesurer).

**Captures, la preuve du protocole allege** (15/09, 23:42, sous `flock` et garde memoire, fenetre 1536 x 793, clair et
sombre, pont de test isole et doublure). Decor : jarvis en cours ; main arrete (heure mesuree) ; intendance endormi
(heure mesuree) ; vigie jamais demarre ; dev en crash reel par le levier (code 1, `health "dead"`). Releve DOM, le meme
en clair et en sombre, 0 erreur console : dev « ERREUR A 23:42 » + Relancer ; intendance et main « EN PAUSE A 23:42 » +
Reprendre ; vigie « EN PAUSE A » + creux + Reprendre ; jarvis sismographe ; 0 bouton imbrique ; fiche de main « En pause
a 23:42 » / « Reprendre Main » ; fiche de dev « Erreur a 23:42 » / « Relancer Dev ». Images non versionnees (scratchpad
de la session), chemins dans la PR.
Au meme releve, fait nomme et non diagnostique : **aucun ecouteur de prod** sur 8790, 8792, 9800, 9810 de 23:42:43 a
23:43:21 (deja vides AVANT la capture), et des ponts de test de l'autre chantier vivants autour d'elle
(`/tmp/berlioz-flotte-*`, `/tmp/berlioz-reglages-agent`). Signale a Jarvis.

**Ce que PR-B ne prouve pas.** Aucun vecteur n'a tourne (decision) ; WebView2 (survol du geste, focus de la ligne
entiere, clic sur le geste dans la fenetre native) ; « Erreur a » + creux d'un statut error vivant (unitaire seulement) ;
les gaps 1 et 2 ci-dessus (SIGKILL/OOM, crash oublie au redemarrage du moteur).

## 0-undevicies. Medias SORTANTS dans la vue conversation (2026-09-09) - MERGE (PR #168, 18:27Z), DEPLOYE (front + moteur) ET VALIDE LIVE - CLOS

> Ordre `2026-09-09-1956`. Le fil ne montrait qu'une moitie de conversation : une photo que Matteo
> ENVOIE s'y affichait, une photo que l'agent envoie non (asymetrie mesuree le 09/09 en repondant
> a la question (b) de Matteo).

- **Le mecanisme** : le connecteur emet `chat.outbound` / `chat.outbound.update`, miroir exact de
  l'entrant. `src/lib/chat-outbound.mjs` (projection pure) + rendu cote agent dans
  `Conversation.tsx`. Seuls les MEDIAS emettent : le texte d'un agent est deja dans le fil par son
  tour (`chat.stream`), lui poser une bulle le ferait apparaitre deux fois.
- **L'ECHEC COMPTE AUTANT QUE LA VIGNETTE, et c'est le vrai apport.** Avant, un envoi refuse
  (destination interdite, fichier introuvable, trop lourd) ne vivait que dans `sent.jsonl` :
  personne ne le voyait. La bulle est donc posee **AVANT les verrous**, en `pending`, precisement
  pour pouvoir se clore sur un echec NOMME - posee apres resolution, elle raterait exactement les
  cas qu'on veut rendre visibles. C'est l'echec qui commande la place de l'emission.
- **Discipline D2 portee a l'ecran** : `pending` ne dit pas "envoye", il dit "en cours". Rien
  n'affirme une livraison avant confirmation de l'API. Et aucune bulle ne reste en attente pour
  toujours (le vecteur exige autant d'issues que de poses) : un troisieme etat muet serait un ecran
  qui ne finit jamais de dire ce qu'il a fait.
- **Sous-decisions (arbitrees par Jarvis au Lot 0)** : bulle separee cote agent ; image -> vignette,
  document -> chip nom+taille (contenu jamais transmis a l'ecran, 50 Mo possibles) ; un PNG envoye
  par CHEMIN est un chip (c'est ce qui est reellement parti, octets exacts) ; chip non cliquable ;
  cle = ID D'ENVELOPPE, la meme que `sent.jsonl` - elle relie l'ecran a la trace disque.
- **Falsification (regle 9)** : levier `media-sortant-invisible` -> le vecteur
  `sidecar/test-media-sortant-fil.mjs` rougit (0 evenement au lieu de 2). Cas MEDIA-SORTANT-FIL.
  Controle positif en tete : un texte seul n'emet RIEN (pas de doublon avec `chat.stream`).

### NON MESURE : la regression visuelle n'a PAS tourne (decision Matteo : accepter sur preuve logique)

Le harnais Playwright echoue en timeout sur `button:has-text('Relancer Jarvis')`, avant la capture.

**Controle positif fait AVANT de conclure** : le spec PRE-EXISTANT
`verify/visual-messages-telegram.spec.mjs`, qui ne touche AUCUN chemin de code de ce lot, echoue a
l'IDENTIQUE au meme selecteur. **Le harnais visuel est donc casse pour TOUS les specs, pas pour
celui-ci.** Sans ce controle, on aurait debogue un spec qui n'a rien de faux.

Limite assumee : le controle n'a PAS ete rejoue sur un checkout vierge. "Pre-existant" est donc
fortement etaye, **pas prouve** - l'hypothese qu'un Berlioz vivant en parallele gene le harnais
n'a pas pu etre ecartee.

Consequences, ecrites pour qu'on ne les oublie pas :
- `verify/visual-media-sortant.spec.mjs` est ECRIT ET COMMITE, avec l'horloge masquee et l'attente
  des deux issues. **Il ne lui manque que sa baseline**, a generer au retour du harnais - il n'y a
  rien a reconcevoir.
- La verification visuelle de ce lot est donc une **recette live par Matteo**, pas une baseline.
  **FAITE ET PASSEE le 09/09** : les DEUX gestes verifies par Matteo dans la vue conversation -
  (1) fichier existant -> chip nom + taille cote agent ; (2) fichier INEXISTANT -> bulle d'echec
  portant sa raison. Le (2) est le vrai apport du lot et il marche : **les echecs d'envoi sont
  enfin visibles dans le fil**, alors qu'ils ne vivaient que dans `sent.jsonl`. Un (1) vert sans
  (2) aurait valu "a moitie livre" - ce n'est pas le cas.
  Deploiement : front + moteur (rebuild `.exe`), moteur frais PID 158732 sur l'arbre 7738fb6,
  build discrimine par deux temoins independants (`grep -c "chat.outbound" dist/assets/*.js` = 1,
  et le hash du nouveau front present dans le nouvel exe / absent de l'ancien).
- Le fix du harnais visuel est un chantier d'OUTILLAGE distinct, mis en file par Jarvis. Il ne
  releve pas de cet ordre : il casse pour tous les specs.

Ce qui EST prouve : gate statique (typecheck + build), 9 suites moteur+front vertes dont le vecteur
unitaire de projection (7 cas) et le vecteur d'emission, et la falsification.

---

## 0-vicies. DETTE D'OUTILLAGE - reparer le harnais de regression visuelle (2026-09-09) - OUVERT

> Ouvert le 09/09 sur constat, pas sur intention. Ce n'est pas un chantier produit : c'est
> l'instrument de preuve qui ne fonctionne plus, donc tout lot UI livre a partir d'aujourd'hui
> perd sa regression visuelle.

**Le constat, mesure.** Le harnais Playwright echoue en timeout sur
`button:has-text('Relancer Jarvis')`, avant toute capture. **Ce n'est pas propre a un spec** :
controle positif fait le 09/09 sur `verify/visual-messages-telegram.spec.mjs`, un spec
PRE-EXISTANT qui ne touche aucun code du lot en cours - il echoue A L'IDENTIQUE, meme selecteur,
meme endroit. Le harnais est donc casse pour TOUS les specs visuels.

**Limite de ce constat, gardee volontairement** : le controle n'a PAS ete rejoue sur un checkout
vierge. "Pre-existant" est fortement etaye, **pas prouve**. Une hypothese reste ouverte et n'a pas
pu etre ecartee : qu'un Berlioz VIVANT tournant en parallele gene le harnais de test, meme s'il
prend un port ephemere (18790+) et que `pont-de-test.mjs` refuse de tuer les ports de production.
Le premier geste du chantier devrait etre de trancher ca - c'est peu couteux et ca oriente tout le
reste.

**Ce que la dette coute, concretement :**
- `verify/visual-media-sortant.spec.mjs` est ECRIT ET COMMITE (horloge masquee, attente des deux
  issues) mais **sans baseline** : il ne lui manque que sa generation, il n'y a rien a reconcevoir.
- Le lot media-sortant (0-undevicies) a du etre valide par recette live a la place de l'oracle
  vision. Ca a marche, mais une recette live ne se rejoue pas a chaque commit : la regression, elle,
  n'est plus gardee.
- Les baselines conversation deja perimees (relevees le matin du 09/09) ne peuvent pas etre
  regenerees tant que le harnais ne tourne pas. Les deux sujets sont le meme (rattachement decide
  par Jarvis le 09/09).

**Piege a ne pas reproduire en le reparant** : ne PAS lancer `--update-snapshots` en aveugle sur la
suite entiere pour "repartir propre". Un drapeau qui ecrit se lance sur la cible NOMMEE - un
passage large repeindrait des baselines refusees et figerait des faux verts au pixel. Regenerer
deliberement, cibles nommees, relues une par une.

---

## 0-unvicies. Retrait de la fonction CONFORMITE de l'UI (2026-09-10) - FRONT RETIRE, PR #170 NON MERGEE - UN ARBITRAGE MOTEUR EN ATTENTE

> Ordre `2026-09-10-0000`. La fonction servait au debut a verifier que les branchements agents
> etaient corrects (vue de reconciliation declare-vs-reel) ; ces verifications sont faites, Matteo
> la retire. Chantier C1 de la session de nuit.

**Ce qui est retire (front, entierement).** Le bouton "Conformite" de l'en-tete d'agent
(`AgentPane`), le cablage d'ouverture (`PanneauAgent` -> `RosterWindow`, state `conformite`), le
panneau `ConformitePanel.tsx` (624 lignes), le type `Reconciliation` et son vocabulaire de verdict
(`agentHost.ts`, 38 lignes - aucun autre consommateur, mesure par grep), le levier d'UI
`pont-ui-tout-vert` (`uiSabotage.ts`), le vecteur `verify/pont-visibilite-ui.verif.mjs` (285 lignes)
avec ses deux captures commitees et le script `verify:pont`, la capture `05-conformite` de
`berlioz-surfaces.verif.mjs` et ses deux baselines. Les tokens de couleur nes pour les quatre
verdicts sont retires quand ils n'ont plus de consommateur (`--rk-ok-bg`, `--rk-danger-bg`,
`--rk-neutral`, `--rk-neutral-bg`) et gardes quand ils en ont encore (`--rk-ok` : pastilles de
canal et de connecteur ; `--rk-nm` : NonMesure et BandeActivite ; `--rk-danger` : consomme par
`--color-destructive`).

**Ce qui n'est PAS retire, et pourquoi c'est un arbitrage et non un oubli.** L'ordre disait : si le
RPC moteur `agent.reconcilier` ne sert QU'a ce panneau, le retirer comme code mort. La mesure dit
qu'il ne sert effectivement plus a aucune surface produit - et c'est justement ce qui rend la
decision non mecanique.

Chaine mesuree le 10/09 (grep sur tout le depot, hors `node_modules`/`dist`) :
- `agent.reconcilier` (`sidecar/src/supervisor.mjs:5157`) : plus aucun appelant produit apres cette
  PR ; seul appelant restant = `sidecar/test-pont-e2e.mjs` (test).
- `construireReconciliation` (`supervisor.mjs:1978-2042`) : appele par ce seul RPC.
- `reconcilier` (`sidecar/src/reconciliation.mjs`, 346 lignes) : appele a `supervisor.mjs:2039` et
  nulle part ailleurs.
- `capturerBaselineTolerant` (`sidecar/src/baseline.mjs:235`) : appele a `supervisor.mjs:2037` et
  nulle part ailleurs.
- Leviers de falsification `pont-d1-reel-echo` (dans `construireReconciliation`),
  `pont-baseline-sabotee` (`baseline.mjs:187`), `pont-child-modele-croise` (`agent-child.mjs:1008`)
  : exerces par le seul `test-pont-e2e.mjs`. `pont-baseline-instable` (`baseline.mjs:196`) etait
  exerce par le vecteur verify retire ci-dessus : il est **orphelin des maintenant**.
- `sidecar/test-reconciliation.mjs` (283 lignes, dans `test:sec`) teste le comparateur a sec.
- NE MEURT PAS : `sidecar/test-pont-reel.mjs` teste la CAPTURE
  (`observability/state.mjs` -> `publicView`), qui sert a toute l'observabilite ; il reste utile.
  Meme chose pour `pont-mcp-instrument-cliche`, qui garde l'instrument MCP (`mcp/etat-reel.mjs`).

**Pourquoi je n'ai pas supprime le moteur dans le meme lot.** `docs/CONTRACT-reconciliation.md`
(327 lignes) donne ce pont pour la **condition 3 de la barre de confiance**, concu design-first et
valide par Matteo AVANT build : c'est "l'UI ne ment pas" industrialise. Retirer l'ecran retire la
SURFACE de cette garantie ; retirer le comparateur retirerait la garantie elle-meme, avec son
contrat, ses 2 suites de tests et 3 leviers de falsification. Ce n'est plus du code mort a balayer,
c'est une decision produit - elle revient a Matteo, pas a une inference de ma part. Le verbe sans
appelant est donc NOMME ici plutot que garde en silence.

**L'arbitrage a rendre (une ligne suffit) :**
- (a) supprimer la chaine moteur (RPC + `construireReconciliation` + `reconciliation.mjs` +
  `test-reconciliation.mjs` + `test-pont-e2e.mjs` + les 3 leviers + les entrees `test:pont`,
  `test:pont:e2e`, `test:sec`, `test:full` de `package.json`), en gardant le CONTRACT comme trace
  historique ; ou
- (b) garder le comparateur comme instrument en reserve, et dire dans le CONTRACT qu'il n'a plus de
  surface depuis le 10/09 - un instrument sans surface se documente, sinon il se re-decouvre dans
  six mois sans savoir s'il est vivant.
Dans les deux cas, `pont-baseline-instable` doit etre traite : il n'a plus de vecteur.

**Verification de ce lot.** Gate statique vert (`pnpm build` = `tsc && vite build`, 725 modules) et
`pnpm test:unit` vert (228/228). Balayage de references pendantes fait sur tout le depot : il ne
reste que des commentaires qui DISENT le retrait. **Regression visuelle NON executee** : le harnais
est casse (item 0-vicies ci-dessus), ce n'est pas une omission de ce lot. La verification visuelle
est donc une recette live de Matteo : ouvrir un agent, verifier que l'en-tete ne porte plus que
"Endormir" et "Reglages", et que Reglages s'ouvre normalement.

---

## 0-tervicies. Liens utiles du projet : bloc editable, depot integre (2026-09-10) - LIVRE, PR NON MERGEE

> Ordre `2026-09-10-0045`, chantier C3. Demande Matteo : rendre le bouton "Depot" fonctionnel et le
> generaliser en un bloc "liens utiles" multi-liens editable, au meme endroit.

**LE DEFAUT AVAIT DEUX MOITIES QUI NE SE PARLAIENT PAS.** Une section "Liens du projet" affichait
des adresses que PERSONNE ne pouvait saisir - mesure du 10/09 : zero appel a `project.create` dans
tout `src/`, et le bureau l'ecrivait lui-meme dans son code ("il n'existe aucun geste de saisie sur
cette surface") pendant que le telephone affichait a Matteo "se saisit sur le bureau". Et un bouton
"Depot" derive du remote git, donc absent des que le dossier n'est pas un depot git - le cas
`memoire-m1`. Meme cause : un lien n'etait pas une chose qu'on pouvait posseder.

**CE QUI EST LIVRE.** Un module PUR `src/lib/liens-projet.mjs` (forme, adresse, resolution du depot,
icone par hote, miroir d'ecriture), un verbe `project.links.set`, un bloc editable pose EN TETE de la
page projet, le parametre `links` de `projet_creer` cote intendant, et le seed des quatre projets du
poste.

**LA FORME A CHANGE : map cle -> url devient tableau [{label, url, genre?}].** La map ne savait pas
exprimer trois choses que l'ordre demande - un ordre choisi, deux liens de meme libelle, et surtout
une SUPPRESSION : `model.mjs` FUSIONNAIT (`{...cur.links, ...links}`), donc aucune valeur passee ne
retirait une cle, et "supprimer un lien" y etait litteralement inexprimable. La conversion vit dans
`aggregate.mjs` SEUL, avant transport : les deux surfaces recoivent la forme neuve et aucune ne sait
qu'une ancienne existe. C'est ce qui a permis de retirer le vocabulaire `LIENS_CONNUS`, qui etait
recopie a l'identique dans le bureau et dans le telephone.

**LE PIEGE DE COMPTAGE, ECRIT PARCE QU'IL SERAIT REVENU.** L'assertion D2d du vecteur telephone
comptait par `Object.keys(...).length`, ce qui vaut la LONGUEUR sur un tableau : elle serait restee
VERTE pendant tout le passage de la map au tableau, alors que l'ecran aurait rendu "0" et "1" comme
libelles. Elle porte desormais sur la FORME. Le vert qui a sauve la mise etait ailleurs : X1/X2/X3
lisent le DOM et exigent le vrai libelle.

**L'INVERSION ASSUMEE, ET SES SIX ECRITURES.** "Le depot est derive, jamais stocke" etait ecrit dans
cinq commentaires (`ProjectDashboard.tsx` x2, `mobile/public/index.html` x2, `aggregate.mjs`) et
porte par une assertion VIVANTE (X5 du vecteur telephone) plus une baseline (`visual.spec.mjs`). Les
cinq sont reecrits, X5 est RETOURNEE - elle exige maintenant que le depot soit dans le bloc, et une
seule fois. La derivation reste le DEFAUT ; on ne stocke que ce qu'elle ne sait pas produire (meme
doctrine que `racine`), et `liensAEcrire` refuse de figer une derivation que Matteo n'a pas touchee.

**UN FILTRE DE SCHEMA A ETE AJOUTE, AU-DELA DE LA LETTRE DE L'ORDRE.** Ces liens ne sont pas tous
tapes par Matteo : l'intendant en ecrit aussi, et il les tire d'un dossier qu'il vient de LIRE. Une
chaine `javascript:` posee dans un README tiers serait devenue une ancre cliquable dans la webview.
Seuls http et https passent, a l'ecriture (le verbe echoue en nommant le lien) comme a la lecture (un
lien deja sur le disque garde sa ligne, sans ancre, avec son refus dit). C'est un ajout au perimetre
demande, et il est signale comme tel.

**CE QUI EST MESURE.** `pnpm test:unit` vert (284/284, dont 39 nouveaux). Les quatre leviers de
falsification rougissent chacun sur SA propriete (`pnpm test:liens-projet:falsify`). `test-projet.mjs`
vert, avec D17 qui charge le nouveau verbe par RPC - il rougit sous `liens-schema-non-filtre` et sous
`liens-depot-toujours-derive`. Gate statique vert (typecheck + build ; lint et test ne sont pas
detectes par le script, la suite unitaire a ete lancee a la main).

**ET SURTOUT LE GESTE, qui n'est prouve par aucun des precedents.** `verify/liens-projet-geste.verif.mjs`
pilote le VRAI bureau : Modifier, ajouter, enregistrer, refuser, retirer - et lit la verite SUR LE
DISQUE apres chaque geste, jamais dans l'ecran seul (un ecran qui reaffiche ce qu'on vient d'y taper
est vert meme quand rien n'a ete ecrit). Sans lui, tout le lot aurait ete mesure a sec, c'est-a-dire
qu'on aurait prouve que le moteur repond sans jamais prouver que Matteo peut declencher - exactement
le defaut que ce chantier repare.

Deux choses valent d'etre notees sur ce vecteur, parce qu'elles ont failli le rendre creux :

1. **Le levier doit atteindre le NAVIGATEUR.** Le comportement mesure s'execute dans la page, donc
   les leviers y sont lus dans `localStorage` (`uiSabotaged`), pas dans `process.env`. La premiere
   version passait `ROSTER_SABOTAGE` seul : elle sabotait le MOTEUR pendant que l'ecran continuait de
   se comporter honnetement, et le vecteur serait reste vert en croyant avoir falsifie. Le vecteur
   relaie desormais la variable dans `roster:ui-sabotage` via `initStorage`.
2. **Les trois gestes sont INDEPENDANTS**, chacun repartant d'un etat pose par le moteur. Chaines,
   ils rougissaient tous les trois sous n'importe quel levier et on ne savait plus lequel mesurait
   quoi. Mesure apres correction : `liens-url-brute` rougit G1/G1b SEULEMENT,
   `liens-schema-non-filtre` rougit G3/G3b SEULEMENT - et sous ce dernier le disque porte bien 2
   liens au lieu d'1, l'adresse `javascript:` etant passee.

**CE QUI N'EST PAS MESURE, et c'est dit plutot que sous-entendu.**

- **Le schema zod de `projet_creer` n'est exerce par aucun vecteur.** La doublure d'intendant le
  REMPLACE par construction (son propre en-tete le dit deja pour les autres outils) : ce qui est
  prouve, c'est que le parametre traverse le handler et atterrit sur disque, pas que le schema
  l'accepte. Et rien ne montre qu'un vrai intendant, lisant un vrai dossier, choisisse des liens
  senses - aucune doublure ne peut le montrer.
- **Le telephone n'a pas d'icones**, decision de ce lot : la page est servie statique et n'importe
  rien du bundle, y mettre les icones voudrait dire recopier les traces SVG dans un second fichier.
  Il rend libelle + adresse, depot compris.

**DEUX DEFAUTS PRE-EXISTANTS TROUVES EN PASSANT, NON CORRIGES ICI.**

1. **`ridlkod` ne derive pas son depot alors qu'il le devrait.** Son `project.json` porte
   `repos: ["~/projets/RidKod"]` avec le tilde NON developpe (fiche ecrite le 22/07, avant que
   `ensureProject` developpe a l'ecriture). `aggregate.mjs:689` passe le chemin brut a `gitActivity`
   sans `expandTilde`, alors que `racineProjet` l'expanse pour le scan : le meme chemin stocke est
   developpe pour un usage et pas pour l'autre. Consequence mesuree le 10/09 : `available: false`,
   "pas un depot git", donc aucun depot derive, aucune branche, aucun commit, aucun langage sur ce
   projet. L'ordre annoncait ce depot comme "derivable" ; il ne l'est pas, et le seed ne pouvait pas
   le rendre tel. Correctif d'une ligne (`gitActivity(expandTilde(r))`), volontairement HORS de ce
   lot : il ferait reapparaitre commits, langages et statut sur ce projet, ce qui n'est pas ce que
   Matteo a demande ici.
2. **Le decor visuel partage nourrit un magasin abandonne.** `verify/decor-tableau-bord.mjs` ecrit
   toujours `assets.jsonl` + un dossier `assets/`, magasin abandonne le 27/08 (chantier
   reflet-du-dossier) au profit du scan de la racine. Le projet temoin n'ayant aucun `repos`, il n'y
   a rien a scanner : le decor produit 0 asset la ou il en annonce 2. Sept assertions du vecteur
   telephone en dependent et echouent (D2b, T1, L3, L4, M3, M1, Z). **PRE-EXISTANT, prouve** : la
   meme suite rejouee le 10/09 sur une copie ISOLEE de `origin/main` (2772c22, `git archive` hors de
   l'arbre de travail) echoue sur les SEPT memes assertions, avec les memes messages. Ce lot n'en
   ajoute aucune et fait passer les sept assertions de liens (D2d, X1, X2, X3, X3b, X4, X5).

**LA REGRESSION VISUELLE A TOURNE, ET LE HARNAIS N'EST CASSE QU'EN PARTIE (mesure du 10/09).**
L'item 0-vicies le donne pour casse depuis le 09/09 - timeout sur un selecteur AVANT toute capture -
avec deux hypotheses ouvertes : Berlioz vivant, ou pression memoire. Mesure de cette nuit, moteur de
production vivant (PID 158748) et 3417 Mo disponibles : la suite MONTE, CAPTURE et rend des diffs de
pixels reels. **19 tests, 11 verts, 2 instables, 6 rouges.** Le timeout de 2 minutes existe toujours,
mais sur UN seul test (`panneau rituels vide`), pas sur la suite. « Le harnais est casse » etait donc
trop large ; ce qui est etabli, c'est qu'un test l'est. Cela n'identifie pas la cause du 09/09 - il
faudrait rejouer ce cas-la - mais cela ecarte l'hypothese globale.

L'operateur doit fournir `VITE_BRIDGE_PORT` et une baseURL, comme `visual.spec.mjs` le documente et
comme il note que le mecanisme n'etait pas dans le depot. Invocation reelle du 10/09, a verser au
dossier : front bati avec `VITE_BRIDGE_PORT=8795`, servi par `vite preview --port 4399`, puis
`VK_TEST_DIR=$PWD/verify VK_BASE_URL=http://localhost:4399 VK_SERVER='npx vite preview --port 4399'`
sur `~/projets/.claude/verify-kit/visual.config.mjs`.

**LES SIX ROUGES SONT TOUS ANTERIEURS A CE LOT.** Aucun n'est introduit ici : `medias sortants`
(exception dans la spec), `mobile-projet-vide`, `panneau rituels vide` (le timeout), `panneau canaux
vide`, `creation d'agent`, `entete d'actions agent`. Le dernier est le plus lisible - `413px` attendus
contre `312px` recus sur un fragment de 27px de haut : c'est le retrait de la fonction Conformite
(#170), dont l'item 0-vicies dit lui-meme que la regression visuelle n'a pas ete executee. Ces
baselines n'ont donc jamais ete rephotographiees depuis leurs lots respectifs.

`mobile-projet-vide` porte la preuve la plus nette : **7523 pixels de difference, le meme nombre
exactement, avec et sans ce lot** (rejeu sur la copie isolee de `origin/main`). Ce lot n'a
litteralement aucun effet dessus. Il n'a donc PAS ete regenere - repeindre une baseline dont on n'a
pas diagnostique le rouge, c'est effacer le signal de quelqu'un d'autre.

**DEUX BASELINES REGENEREES, ET UNIQUEMENT DEUX.** `tableau-bord-projet.png` et
`mobile-projet-garni.png`, avec `--update-snapshots` porte par un `-g` sur la cible NOMMEE, jamais sur
la suite (un drapeau qui ecrit s'applique a la cible, pas au tout - lecon du 02/08). La suite entiere
avait ete lancee SANS filtre juste avant, pour connaitre tous les rouges avant d'en repeindre un seul.
Les deux images ont ete REGARDEES avant d'etre acceptees, pas seulement acceptees. Ce qu'il faut
savoir en les relisant : **elles absorbent aussi une derive non photographiee des lots #170 et #171**,
dont la regression visuelle n'avait pas tourne - `mobile-projet-garni` etait deja a 1324px contre 1426
attendus AVANT ce lot, mesure sur la copie de `origin/main`. Elles ne sont donc pas la seule trace de
C3.

**`tableau-bord-projet` est INSTABLE, et c'est dit plutot que tu.** Sur la passe complete il echoue
une fois (55920 px) puis passe au reessai ; lance seul, il passe du premier coup. C'est un probleme de
`settle` sous charge, pas un diff reel - mais un vert obtenu au reessai n'est pas un vert, et la regle
du kit est d'allonger le settle plutot que de relacher le seuil. A traiter quand quelqu'un touchera
cette surface.

---

## 0-duovicies. Page detail projet : colonne "Fait" retiree, assets tries par date et cherchables (2026-09-10) - LIVRE, PR NON MERGEE

> Ordre `2026-09-10-0025`. Chantiers C4 et C5 de la session de nuit, groupes parce qu'ils tombent sur
> la meme surface : `src/components/roster/dashboard/ProjectDashboard.tsx`.

**C4 - la colonne "Fait" du Backlog est retiree de CETTE surface.** L'ecran sert a voir ce qui
RESTE ; la moitie droite figee sur du fini noyait la colonne utile. Reste "À faire", desormais sur
toute la largeur. Le prop `avecDate` de `RegistreColonne` part avec la colonne : il n'avait plus
qu'un appelant, a `false` - un prop sans appelant est du code mort qui se fait passer pour une
option.

**Ce qui n'est PAS retire cote moteur, et c'est une mesure, pas une prudence.** L'ordre disait : si
`digest.backlog.fait` ne sert qu'a cette colonne, retirer le calcul. Il ne sert pas qu'a elle.
Mesure du 10/09, grep sur tout le depot hors `node_modules`/`dist` :

- `src/components/roster/dashboard/ProjectDashboard.tsx:627` (la colonne retiree par ce lot) ;
- **`sidecar/src/mobile/public/index.html:550`** (`aplatirRegistre(d.backlog?.fait)`), rendu aux
  lignes 663-671 - **la surface telephone**, servie par `sidecar/src/mobile/server.mjs:410` qui
  rend le digest entier ;
- `sidecar/test-projet.mjs:518,536` (vecteur D14).

`deriverRegistre` (`sidecar/src/projects/aggregate.mjs:369`) garde donc ses deux faces. Retirer le
calcul aurait casse le telephone en silence - la separation par surface ne protege que ce qui vit
dans une surface, et le digest n'habite ni l'une ni l'autre.

**C5a - la phrase "Reflet de <racine>" est retiree**, et son fallback "Aucun dossier a refleter"
avec elle. Un chemin absolu occupait toute la barre a chaque projet pour une information qu'on lit
une fois. L'absence de dossier reste DITE au milieu de la section par "Aucun dossier lie a
scanner", qui dit en plus quoi faire. Le bouton "Rafraichir" est conserve.

**Ce qui reste dans la barre, et pourquoi ce n'est pas un oubli** : le nombre de fichiers ignores
et la mention "liste tronquee". La borne `MAX_FICHIERS` du scan (`scan.mjs:85`) coupe a 2000
documents et la regle de ce moteur est qu'un plafond se DIT ; retirer cette mention aurait
fabrique exactement le plafond muet que le scan s'interdit en commentaire.

**C5b - tri par date de modification DECROISSANTE.** `mtime` etait DEJA expose par le scan
(`scan.mjs:185`, `st.mtime.toISOString()`) : il n'y avait rien a ajouter au moteur, mesure faite
avant d'y toucher, et le vecteur la rejoue (test `DECOR`). Le scan garde son tri par chemin
(`scan.mjs:190`) : c'est son determinisme, et le telephone lit la meme liste. L'ordre de LECTURE
est une affaire d'ecran, il se decide a l'ecran.

**Choix de forme, pour la recette de Matteo : les familles sont GARDEES** (Images, Textes, PDF,
Bureautique, Donnees), chacune triee par date decroissante - **et les familles elles-memes sont
ordonnees par leur document le plus recent**. C'est cette derniere moitie qui rend le tri vrai a
l'echelle ou on le lit : sans elle, "le plus recent en haut" n'aurait ete vrai qu'A L'INTERIEUR
d'une famille, et un fichier modifie il y a deux minutes aurait pu se lire en bas de page derriere
trois familles plus anciennes. L'ordre autorisait a aplatir en liste unique ; je ne l'ai pas fait,
le groupement par nature est une decision produit validee le 27/08 et rien dans la demande ne la
retire. **Si Matteo prefere la liste plate a la recette, c'est une ligne a changer.**

**C5c - barre de recherche d'assets.** Filtre live, cote client, insensible a la casse, sur le NOM
du fichier - le meme nom que la vignette affiche (`nomAsset`, desormais defini une seule fois et
importe par `AssetCard`). Filtrer sur le chemin complet aurait fait remonter tout un dossier au mot
"projets". Une requete blanche ne filtre rien. Le compteur de la section suit ce qui est montre, et
la barre dit "N sur M" des qu'un filtre est actif : un compte plus petit que le dossier ne reste
jamais inexplique. Une recherche sans resultat a son propre message, distinct du dossier vide.

**Le calcul est SORTI du composant** dans `src/lib/assets-vue.mjs` (+ `.d.mts`). Raison : on ne peut
pas demander a un composant React, sous node, dans quel ORDRE il a rendu ses vignettes - dans le
corps du `.tsx`, ces trois calculs etaient invisibles a tout instrument. Meme patron que
`colonnes-planning.mjs` et `contexte-detail.mjs`.

**Falsification (regle 9) - deux leviers, et ils ont ete TIRES.** Declares des deux cotes, comme
`horloge-epinglee-en-production` : `src/lib/uiSabotage.ts` (miroir navigateur) et
`sidecar/src/sabotage.mjs` (catalogue qui valide `ROSTER_SABOTAGE` - sans lui, le run du vecteur
serait interrompu par `validateSabotageNames`, ce qui est son travail). Les deux sont INJECTES par
le composant, jamais lus par le selecteur : `uiSabotaged` est localStorage-only, donc inerte sous
node, et un selecteur qui l'appellerait lui-meme serait intestable.

- `assets-tri-par-chemin` : l'ecran reprend l'ordre du moteur et l'ordre fixe des familles. Ce
  levier ne fabrique pas un defaut, il REMET celui qu'on vient de corriger. Mesure du 10/09 :
  **T1, T2 et T3 rougissent, et elles seules** (14/17).
- `assets-recherche-inerte` : le filtre rend tout quoi qu'on tape - le champ est peint. Mesure du
  10/09 : **F1, F3 et F5 rougissent, et elles seules** (14/17).

**Le decor du vecteur ne s'invente pas son entree** : il ecrit de vrais fichiers, leur pose de
vraies dates, et appelle le VRAI `scanAssets`. Et il porte son propre temoin : un test verifie
d'abord que l'ordre par chemin du moteur n'est PAS deja l'ordre par date - sans cet ecart, "le plus
recent est en premier" serait vrai sans le tri, et le vecteur serait une tautologie verte.

**Verification de ce lot.** Gate statique vert (`pnpm build` = `tsc && vite build`, 725 modules).
`pnpm test:unit` vert : **245/245** (228 avant, +17 du nouveau vecteur, cable dans `test:unit` ET
`test:sec`). `pnpm test:projet` vert (D14 inclus : la derivation du registre est intacte).
`node sidecar/test-scan.mjs` vert. Falsification jouee : `pnpm test:assets-vue:falsify`.
**Regression visuelle NON executee** : le harnais est casse (item 0-vicies ci-dessus, constat du
09/09 avec son controle positif), ce n'est pas une omission de ce lot. La capture qui devient
perimee de ce fait est nommee : `verify/captures/berlioz/{avant,apres}/06-tableau-bord-projet.png`.

**Recette live pour Matteo, au reveil**, sur un projet qui a des documents :
1. Backlog : une seule colonne, "À faire", pleine largeur. Plus de "Fait".
2. Assets : plus de "Reflet de /home/...". "Rafraichir" toujours la.
3. Toucher un document du dossier (`touch`), cliquer "Rafraichir" : il doit remonter **en tete de
   la page**, pas seulement en tete de sa famille.
4. Taper trois lettres dans la recherche : la grille se reduit en direct, la barre affiche "N sur
   M", et une requete sans resultat dit qu'aucun NOM ne correspond (et non que le dossier est vide).
5. ~~Dire si la liste plate (sans familles) serait preferable au groupement garde.~~ **TRANCHE le 10/09 : oui, liste plate. Livre en 0-quinquiesvicies.**

---

## 0-septvicies. Ouverture native REPAREE (le moteur ouvre) + vignette Office (2026-09-10) - CLOS, RECETTE VALIDEE LIVE (PR #176 + #177 mergees, deployees)

> Ordre `2026-09-10-1908`, ne de la recette Windows reelle de 0-sexvicies (deployee en prod 4beec75).
> Deux defauts remontes par Matteo. Un seul etait un defaut.

### DEFAUT 1 - « Not allowed to open path » : la permission ne suffisait pas, et le correctif evident n'aurait pas tenu

**Ce que la recette a rendu.** Le bouton « Ouvrir dans l'app » affichait
`L'application du systeme n'a pas ouvert le fichier : Not allowed to open path \\wsl.localhost\Ubuntu\home\matteo_linux\...`.
Le message porte deja la moitie du diagnostic : le chemin **est** traduit en UNC, donc la traduction
`wslpath -w` livree au lot precedent marche. C'est la porte d'apres qui fermait.

**La cause, sur trois sources concordantes.** Dans `tauri-plugin-opener` 2.5.4, `scope.rs:126-140` :

    fs_scope.is_allowed(path) && self.allowed.iter().any(|e| e.matches_path_program(with))

`self.allowed` est la liste des entrees de SCOPE. `"opener:allow-open-path"` ecrit en **chaine nue**
accorde la commande sans declarer une seule entree : la liste est vide, `.any()` sur une liste vide
rend `false`, et les deux termes tombent. L'app d'exemple officielle du plugin (via context7,
`/tauri-apps/plugins-workspace`) confirme la forme attendue : un objet avec ses entrees,
`{ "identifier": "opener:allow-open-path", "allow": [{ "path": "$APPDATA/**" }] }`.

**C'etait lisible au lot 0 et ca ne l'a pas ete jusqu'au bout.** Le `.any()` avait ete lu, avec la
note « il doit donc y avoir une entree d'allow quelque part », puis la suite a pris le dessus. La
permission a ete livree comme si elle suffisait. Une lecture qui s'arrete au bon endroit sans en
tirer la consequence ne vaut pas mieux que pas de lecture.

**ET AJOUTER LE SCOPE N'AURAIT PAS SUFFI - c'est le vrai resultat du diagnostic.** Deux mesures :

1. **La forme canonique.** Tauri canonicalise le chemin AVANT de comparer (`tauri-2.11.5`,
   `scope/fs.rs:420`). Mesure du 10/09 sur la machine de Matteo par `GetFinalPathNameByHandleW` -
   l'API que `std::fs::canonicalize` utilise - avec controle positif :

   | chemin donne | forme canonique |
   |---|---|
   | `C:\Windows\notepad.exe` (controle) | `\\?\C:\Windows\notepad.exe` |
   | `\\wsl.localhost\Ubuntu\home\...` | **`\\?\UNC\wsl.localhost\Ubuntu\home\...`** |

2. **Le chemin CONFIGURE n'est pas canonicalise** (`fs.rs:200-204` : `parse()` puis `push_pattern`).
   Et `push_pattern` ne rattrape le decalage que pour **`Prefix::VerbatimDisk`** (`fs.rs:116-122`),
   avec en toutes lettres `_ => false, // Other kinds of UNC paths`. Le test unitaire de Tauri
   (`fs.rs:717-728`) ne couvre que `C:\...`.

Pour un chemin de disque, config et chemin canonique se rejoignent ; **pour un chemin UNC, non**. Un
scope `\\wsl.localhost\...` n'aurait jamais matche, et il aurait echoue **en silence** - le defaut
meme qu'on repare.

**LA REPARATION : c'est LE MOTEUR qui ouvre** (arbitrage Jarvis, options pesees en `order-blocked`).

- `project.asset.open` n'est plus « rends-moi un chemin » mais « ouvre ». Il lance
  `powershell.exe -NoProfile -NonInteractive -Command "Start-Process -FilePath $env:OPEN_RS_TARGET"`,
  la commande exacte de la crate `open` 5.4.0 (`windows.rs:76-81`).
- **La borne devient `estAssetScanne`** : la regle EXACTE du scan, donc les racines de projets
  REELLES, qui suivent Matteo quand il en change. C'est **plus etroit** que ce qu'un scope statique
  aurait pu exprimer - il aurait fallu ouvrir tout le home WSL, avec le nom de distro et
  d'utilisateur codes en dur dans le `.exe`, et rater les projets sous `/mnt/c`.
- **Le chemin ne touche jamais une ligne de commande** : il voyage par la variable
  d'environnement `OPEN_RS_TARGET`. Un nom de fichier ne peut donc pas se faire passer pour de la
  commande. C'est une propriete NEUVE, apportee par le fait que le moteur execute desormais quelque
  chose, et elle a son levier.
- `opener:allow-open-path` est **retire** des capabilities : plus aucun appel a `openPath` dans le
  front (seul `openUrl` de l'OAuth reste, couvert par `opener:default`). La `description` du fichier
  porte la mesure, pour que personne ne le remette en croyant reparer.
- Le choix repose sur la seule option des deux dont on avait une mesure REUSSIE : le 10/09, cette
  commande exacte, sur un chemin UNC, a REELLEMENT ouvert un pdf (fenetre Chrome) et un txt
  (Bloc-notes), temoin d'inventaire de fenetres a l'appui. L'autre ne reposait que sur une lecture.

### DEFAUT 2 - vignettes : ce n'etait PAS une regression, c'est une ADDITION

**Mesure, et elle est nette** : `git diff 0fb3459 4beec75 -- sidecar/src/projects/preview.mjs` est
**VIDE**, `scan.mjs` aussi. Le code qui fabrique la vignette n'a pas ete touche par le lot precedent.
`previewAsset` n'a jamais fabrique de vignette que pour les IMAGES et pour `TEXT_KINDS` : docx, pptx,
xlsx et pdf n'en ont jamais eu.

Le meme decor rejoue a l'ecran sur les deux revisions rend la meme chose des deux cotes (texte pour
md/txt/csv, image pour png, pastille pour le reste). **Reserve honnete sur cette seconde mesure** :
le decor de comparaison ecrivait pour docx/pptx dix octets d'en-tete zip, donc des fichiers
ILLISIBLES - elle comparait deux « fichiers cassés », pas deux « types sans vignette ». Le decor a
ete corrige ensuite (vrais OOXML). La conclusion tient sans elle : le `git diff` vide suffit.

Ce qui a change, c'est l'ATTENTE : depuis le lot precedent, cliquer un docx montre son texte en
grand, alors une carte restee en pastille se lit comme une perte. **C'est donc une petite
fonctionnalite neuve, etiquetee comme telle** (et non un fix) : `previewAsset` rend desormais un
`mode:"text"` pour docx/pptx/xlsx, alimente par l'extraction OOXML deja livree dans `apercu.mjs`,
tronque au MEME plafond de 2000 caracteres que les autres textes. Aucune dependance nouvelle, garde
liste-blanche inchangee. Un document illisible ou sans texte retombe sur la pastille : on n'invente
pas une vignette, et une extraction ratee ne doit pas se lire comme un document vide.

Le pdf, lui, n'a toujours pas de vignette - il faudrait rendre une page, ce qui n'est pas le sujet.

### DEUXIEME RECETTE, DEUXIEME ECHEC - et la vraie cause etait ailleurs (11/09 au soir)

La recette de Matteo sur le deploy 7eaf015 a rendu : **« Ouvrir dans l'app » ne fait RIEN, sur tous
les types, et cette fois SANS aucun message.** L'apercu pdf, lui, marche (la WebView2 rend le PDF :
B1 est gagne, il n'y aura pas de lot pdf.js).

**Ce qui a ete mesure, sur le chemin d'execution REEL du moteur** - node, cwd du depot, spawn
powershell - en CAPTURANT la sortie que le moteur jetait (`stdio: "ignore"`) :

    Start-Process : Impossible de valider l'argument sur le parametre «FilePath».
    L'argument est Null ou vide.        exit 1

`$env:OPEN_RS_TARGET` arrivait **VIDE**. Une variable d'environnement posee par un process LINUX
n'atteint PAS un process WINDOWS : seul ce que `WSLENV` declare traverse la frontiere. La crate
`open` 5.4.0 peut ecrire cette forme parce qu'elle tourne DEJA cote Windows ; recopiee depuis
l'autre cote, elle perd exactement ce qui la fait marcher. **La commande etait identique au
caractere pres ; ce qui differait, c'est QUI la lancait.**

Et la mesure du 10/09 qui avait fonde ce choix etait verte parce qu'elle posait la variable A
L'INTERIEUR de PowerShell, deja du bon cote de la frontiere. Elle mesurait donc autre chose que ce
qu'elle croyait mesurer.

**LE SECOND DEFAUT, ET C'EST LE PLUS GRAVE.** Le verbe rendait `lance: true` **EN DUR** : spawn
detache, `stdio: "ignore"`, aucun code de sortie lu. Il a donc annonce un succes sur un `exit 1`
dont l'erreur etait ecrite en clair sur stderr. C'est ce qui a produit le « rien ne se passe, sans
message » : l'ecran n'avait rien a dire parce que le moteur lui disait que tout allait bien. **Un
`lance: true` en dur n'est pas une mesure, c'est une affirmation** - et c'est exactement la faute
que le reste de ce depot passe son temps a interdire ailleurs.

**Les trois candidats, mesures sur le chemin d'execution du moteur :**

| candidat | exit | fenetre |
|---|---|---|
| A - env seul (ce que faisait le moteur) | 1 | AUCUNE |
| B - env + `WSLENV=OPEN_RS_TARGET` | 0 | OUI |
| C - chemin en PARAMETRE lie d'un .ps1 | 0 | OUI |

**Piege d'instrument, le troisieme de la journee, et il a failli faire rejeter B.** Les trois
candidats avaient d'abord ete lances dans le MEME run : Notepad regroupe les fichiers en onglets et
ne montre que le titre du dernier, donc le temoin - qui lit les titres - n'a vu que C, et B a ete
annonce en echec. Rejoue SEUL, B ouvre (compte de process Notepad 0 -> 2, titre porte le fichier).
Corrige avant l'arbitrage.

**Choix : C** (arbitrage Jarvis), sur deux arguments et non sur une mesure qui les departagerait -
les deux marchent :
1. le chemin est **lie a un parametre type et obligatoire**, il ne peut pas redevenir du code, meme
   si quelqu'un edite la commande plus tard ;
2. pas de couplage a `WSLENV`, un reglage d'interop global.
Precedent maison du script embarque : `poste/windows/pont.py`.

**Et le verbe LIT desormais son issue** : il attend la fin du lanceur, rend `ok:false` avec ce que
stderr a REELLEMENT dit, et porte un delai de garde. `$ErrorActionPreference='Stop'` + try/catch
rendent l'echec discriminant, mesure : fichier existant -> exit 0, fichier absent -> **exit 3**.

**Ce qui reste ecrit noir sur blanc dans le code** : un `exit 0` prouve que le lancement a ete
ACCEPTE, pas qu'une fenetre est apparue. Le seul temoin d'affichage est l'inventaire des fenetres
cote Windows, et il appartient a la recette.

**LA MESURE QUI CASSE LE CYCLE.** Deux fois de suite, une suite headless verte et une application
reelle qui dit non. Cette fois la mesure a ete prise sur le chemin d'execution EXACT du moteur -
`ouvrirAssetNatif` appelee sans doublure, depuis un node dont le cwd est le depot :

    [TEMOIN] baseline (doit etre vide) : []
    [S3] retour : {"ok":true,"lance":true,"chemin":"\\\\wsl.localhost\\Ubuntu\\home\\...\\temoinouv181356.txt","traduit":true}
    [TEMOIN] apres appel : ["temoinouv181356.txt - Bloc-notes"]
    VERDICT : la fenetre EST arrivee

Le script `verify/diagnostic-ouverture-live.mjs` est conserve : c'est lui qui a trouve la cause, et
il la retrouvera.

### RESIDU NON MESURE : un projet dont la racine est sous `/mnt/c`

L'ouverture est validee en recette live (Matteo, 10/09 au soir) sur des projets dont la racine est
sous le home WSL. **Le cas `/mnt/c` n'a jamais ete exerce**, faute de projet qui s'y trouve.

Ce qui est etabli : `wslpath -w` rend `C:\...` pour un chemin sous `/mnt/c`, et `\\wsl.localhost\...`
pour le home (mesure du 10/09, les deux formes verifiees). Le verbe n'a donc rien de special a faire.
Ce qui n'est PAS etabli : que `Start-Process` ouvre depuis un chemin `C:\...` **lance par ce
chemin-la** - le powershell spawne par le moteur herite d'un repertoire courant sur le partage WSL
(mesure du 10/09), et rien ne dit comment il se comporte quand la CIBLE, elle, est sur un disque
local.

Gravite : faible et bornee. Si ca echoue, ca ne sera **pas en silence** - c'est precisement ce que
le lot a repare : le verbe lit desormais l'issue du lanceur et rend `ok:false` avec ce que stderr a
dit, et l'ecran l'affiche. Le pire cas est donc un message, pas un clic mort.

Comment le trancher, quand un projet sous `/mnt/c` existera : ouvrir un de ses assets et relever
l'inventaire des fenetres cote Windows sur le NOM DU FICHIER, baseline AVANT le clic. Ni le retour
du verbe ni le code de sortie de `Start-Process` ne suffisent - `Start-Process` rend 0 sans garantir
un affichage.

### VIGNETTE OFFICE : le moteur mesure JUSTE sur les vraies donnees, le defaut n'est pas la

Matteo n'a rien vu sur la vignette live. Mesure, avec le workspace REEL (`~/AgentDesk`) et les slugs
REELS : `memoire-m1` rend **23 fichiers Office** scannes, tous en `mode=text` avec leur vrai
contenu ; `site-les-100` rend son `.xlsx` de meme. Et le process qui sert Matteo tourne bien ce
code - demarre a 19:46:48 alors que `preview.mjs` a ete pose a 19:42:47, donc le piege du process a
longue vie qui garde son ancien code a ete verifie et ecarte.

Piste probable, laissee OUVERTE en attendant la reponse de Matteo : deux de ses cinq projets n'ont
**AUCUN** fichier Office - `ridlkod` et `roster-poc` (le depot Berlioz lui-meme, celui qu'il ouvre
le plus souvent pour tester). Sur ces deux-la, « rien sur la vignette » est le comportement juste.
Rien n'a ete change cote vignette dans ce lot : on ne repare pas un moteur qui mesure juste.

### Falsification (regle 9) - HUIT leviers sur ce perimetre, tous tires

| levier | ce qu'il casse | vecteur qui rougit |
|---|---|---|
| `asset-apercu-unguarded` | liste blanche de l'apercu | A4, A4b |
| `asset-bytes-unguarded` | liste blanche des octets | B4 |
| `asset-bytes-sans-plafond` | plafond d'octets | B3 |
| `asset-open-unguarded` | **la borne de l'ouverture** | O5, O6 |
| `open-chemin-non-traduit` | le chemin POSIX part tel quel | O2 |
| `open-chemin-concatene` | **le chemin retourne dans argv** | O3, O3b |
| `open-resultat-non-lu` | **le verbe reaffirme un succes sans lire l'issue** | O4, O4b |
| `open-echec-silencieux` | l'echec redevient muet | E1-E4 (unitaire), O1/O1b (ecran) |

**Sur le levier que l'ordre nommait `open-scope-trop-large` :** il aurait porte la MEME propriete que
`asset-open-unguarded` - « un chemin hors racine devient ouvrable » - et deux leviers sur une seule
propriete ne prouvent pas deux fois. Le second a donc ete depense sur la propriete que le choix
« le moteur ouvre » AJOUTE reellement, et qui n'existait pas tant que c'etait l'ecran qui appelait
Tauri : le chemin ne doit jamais devenir de la commande.

### Ce que le harnais ne doit pas faire, et qui a failli arriver

Le premier jet du vecteur d'ouverture appelait le verbe pour de vrai. Le moteur ouvrant desormais
lui-meme, **une suite de tests aurait ouvert des fenetres sur le bureau de Matteo** - releve apres
coup, aucune fenetre n'a survecu, le fichier temporaire ayant disparu avant le lancement. Deux
corrections : le lancement est injectable (`spawnFn`, comme `poste/pont-windows.mjs`) et la suite
tourne A SEC en LISANT ce qui serait lance ; et le vecteur d'ecran provoque DELIBEREMENT l'echec
(fichier efface sous l'asset) au lieu d'ouvrir, ce qui mesure la propriete qui compte - que l'echec
se DIT - sans toucher a l'etat de l'utilisateur.

---

## 0-sexvicies. Apercu leger de TOUS les types + ouverture native des assets (2026-09-10) - LIVRE, PR NON MERGEE

> Ordre `2026-09-10-1435`. Demande Matteo : sur la section Assets de la page projet, pouvoir
> previsualiser tous les types de fichiers (apercu LEGER, pas de rendu Office fidele) et ouvrir
> chaque fichier dans son application native par un bouton dedie.

**LE LOT 0 A TROUVE DEUX PANNES LA OU L'ORDRE EN SOUPCONNAIT UNE.** L'ordre donnait pour risque
n°1 le chemin POSIX de WSL passe a `openPath` cote Windows. Il avait raison, et il en manquait une
autre, en amont. Les deux etaient reunies sur le meme geste, et aucune ne se voyait.

1. **L'ACL.** `src-tauri/capabilities/default.json` ne declarait que `opener:default`. Dans
   `tauri-plugin-opener` 2.5.4 (version reelle, `src-tauri/Cargo.lock:3532`), `permissions/default.toml`
   resout ce jeu en `allow-open-url` + `allow-reveal-item-in-dir` + `allow-default-urls`. **Pas de
   `allow-open-path`.** Le manifeste ACL genere du depot (`src-tauri/gen/schemas/acl-manifests.json`)
   rend la meme expansion. La commande n'etait donc pas accordee, depuis toujours.
2. **Le chemin.** `open_path` fait un `metadata()` AVANT tout (`open.rs:54-59`) : si le fichier
   n'existe pas cote Windows, il rend `Err` et rien n'est lance. Mesure du 10/09, avec le repertoire
   courant de `berlioz.exe` (`C:\Users\...`), `/home/matteo_linux/x.pdf` se resout en
   `C:\home\matteo_linux\x.pdf`, inexistant.

**LA MESURE, ET SON CONTROLE POSITIF DANS LE MEME RUN.** Commande exacte de la crate `open` 5.4.0
(`windows.rs:76-81`, `powershell.exe -NoProfile -NonInteractive -Command "Start-Process -FilePath
$env:OPEN_RS_TARGET"`), meme fichier, deux formes de chemin :

| chemin | resultat | temoin fenetre |
|---|---|---|
| baseline avant les deux cas | - | absent |
| `/home/.../ctrlberlioz144147.txt` (POSIX, tel que le moteur le rend) | `ERR_METADATA`, rien n'est lance | **absent** |
| `\\wsl.localhost\Ubuntu\home\...\ctrlberlioz144147.txt` (traduit) | `Start-Process` execute | **PRESENT** : `ctrlberlioz144147.txt - Bloc-notes`, notepad pid 17076 |

Le temoin d'ouverture reelle est l'inventaire `EnumWindows` des fenetres visibles cote Windows, en
cherchant le NOM DU FICHIER dans les titres, releve baseline avant. **Ni le retour d'`openPath` ni le
code de sortie de `Start-Process` ne prouvent quoi que ce soit** : le second rend 0 meme en echec
(`/verifier-wsl`, geste 4).

**POURQUOI CETTE PANNE A VECU DEPUIS LE 27/08 SANS SE VOIR.** `AssetCard.tsx` enveloppait
`openPath(asset.path)` dans un `catch {}` vide. Deux pannes simultanees, zero message : le clic ne
faisait rien, et « ne rien faire » est indistinguable d'un succes pour qui regarde l'ecran. C'est la
lecon du lot, et elle est desormais codee et falsifiable : **un echec d'ouverture se DIT.**

**DEUX PIEGES D'INSTRUMENT ONT FAUSSE MES PREMIERES MESURES**, verses au skill `/verifier-wsl` :
- `powershell.exe` lance depuis WSL herite d'un repertoire courant sur le PARTAGE WSL. Le chemin
  POSIX y resout alors correctement et `File.Exists` rend `True`. Ma premiere mesure disait donc
  « ca marche » - elle mesurait le decor, pas le systeme. Il faut forcer le cwd sur un disque Windows.
- `grep` sans `-a` est SILENCIEUSEMENT AVEUGLE sur la sortie de l'interop Windows : les titres de
  fenetres francais portent des octets CP1252, grep classe le fichier binaire, ne rend aucune ligne
  et sort en code 1. J'ai lu « temoin absent » sur une fenetre bien ouverte.

**CE QUI EST LIVRE.**

- `opener:allow-open-path` ajoute aux capabilities, avec la mesure en toutes lettres dans la
  `description` du fichier - retirer la ligne repeint un bouton qui n'ouvre rien.
- **Trois verbes moteur ADDITIFS**, `project.asset.apercu` / `.bytes` / `.open`
  (`sidecar/src/projects/apercu.mjs`). Meme garde liste-blanche `estAssetScanne` que l'apercu et la
  lecture, verifiee point par point.
- **`project.asset.read` n'est PAS touche, et ce n'est pas de la prudence de style.**
  `project.asset.write` exige un `baseHash` et le compare a l'empreinte du disque
  (`write.mjs:65-74`) ; ce `baseHash` vient du `hash` que `readAsset` rend. Un `mode:"office"` sur
  `readAsset`, rendant du texte EXTRAIT avec le hash des octets BRUTS, aurait laisse un aller-retour
  lecture -> edition -> ecriture ecraser le `.docx` binaire par du texte plat **en passant le
  controle de conflit**. Corruption silencieuse d'un document. Les trois verbes neufs ne rendent
  donc JAMAIS de champ `hash`.
- **Apercu Office par `fflate` seul, cote SIDECAR.** docx, pptx et xlsx sont tous des ZIP d'XML : un
  dezippeur les couvre tous les trois. Poids mesures le 10/09 : `fflate` 1 Mo sur disque (21 Ko gzip
  cote navigateur) contre `mammoth` 10 Mo (docx seul) et SheetJS `xlsx` 24 Mo (xlsx seul, plus deux
  advisories HIGH confirmees par `pnpm audit` - GHSA-4r6h-8v6p-xvw6 prototype pollution et
  GHSA-5pgg-2g8v-p4x9 ReDoS - **sans voie de correctif**, npm etant fige en 0.18.5 depuis la
  migration de SheetJS sur son propre CDN). L'extraction vit dans le moteur : le front ne recoit que
  du texte et le `.exe` ne grossit pas d'un octet.
  Aptitude prouvee sur les fichiers REELS de Matteo : `CV_Lepietre_Matteo_VF.docx` 18 Ko en 6 ms,
  `Memoire-M1-Lepietre V8.docx` 1199 Ko en 42 ms, `Allergene (2).xlsx` 57 Ko en 4 ms,
  `soutenance-deck-v3.pptx` 465 Ko en 40 ms (17 slides).
- **xlsx en TEXTE BRUT** (decision Matteo du 10/09). Ma sonde de grille en expressions regulieres
  rendait des colonnes DECALEES sur le fichier reel : un apercu leger FAUX est pire que pas
  d'apercu. Le texte brut, lui, etait juste.
- **Deux gestes distincts par carte** : le clic pleine-carte ouvre DANS Berlioz, un bouton
  « Ouvrir » dedie ouvre dans l'application du systeme. Avant, un seul clic faisait l'un OU l'autre
  selon le type - on ne pouvait pas choisir, et rien ne disait lequel on allait obtenir.
- **`ApercuView.tsx`, vue neuve et separee de `DocumentView`.** Y greffer du binaire aurait mele une
  surface d'EDITION (Plate, commentaires, surveillance, contrat `baseHash`) a une surface de LECTURE
  SEULE, avec le risque exact que l'ordre demandait d'eviter. **Le `.md` ET le `.txt` gardent leur
  vue, inchangee** : seuls les types AJOUTES passent par la vue neuve. Faire passer le `.txt` par
  l'apercu leger aurait ete gratuit et aurait deplace un vecteur qui le mesure deja
  (`verify/doc-view.verif.mjs:43-55`).
- Le chemin d'ouverture est traduit par le moteur via `wslpath -w`, **sans repli silencieux**.
  `cheminWindows()` de `poste/pont-windows.mjs:29-35` fait `catch { return p }` : recopie tel quel,
  ce repli aurait rendu le chemin POSIX a `openPath`, c'est-a-dire exactement le defaut qu'on repare,
  et de nouveau muet. Le verbe rend `{ ok: false, raison }` et l'ecran le dit. `wslpath -w` traite
  aussi le cas `/mnt/c` en rendant `C:\...` : un prefixe code en dur aurait force un fichier deja sur
  le disque Windows a passer par le partage reseau.

**FALSIFICATION (regle 9) - SIX LEVIERS, TOUS TIRES, CHACUN ROUGIT SON VECTEUR.**

| levier | ce qu'il casse | mesure du 10/09 |
|---|---|---|
| `asset-apercu-unguarded` | la liste blanche saute sur l'apercu | A4 + A4b rougissent |
| `asset-bytes-unguarded` | la liste blanche saute sur les octets | B4 rougit |
| `asset-bytes-sans-plafond` | le plafond d'octets saute | B3 rougit |
| `asset-open-unguarded` | la liste blanche saute sur l'ouverture | O4 rougit |
| `open-chemin-non-traduit` | le chemin POSIX est rendu tel quel | O2 rougit |
| `open-echec-silencieux` | l'echec d'ouverture redevient muet | E1-E4 (unitaire) + O1, O1b (ecran) rougissent |

Le sixieme est le plus important : il REMET le defaut du 10/09 plutot que d'en fabriquer un. C'est
lui qui empeche le `catch` vide de revenir. Il est declare dans les DEUX catalogues
(`sabotage.mjs` pour que le harnais accepte `ROSTER_SABOTAGE`, `uiSabotage.ts` parce que c'est
l'ecran qui le lit), et le vecteur le relaie dans `roster:ui-sabotage` via `initStorage` - le passer
en variable d'environnement seule aurait sabote le MOTEUR pendant que l'ecran restait honnete, et le
vecteur serait reste vert en croyant avoir falsifie.

**REGRESSION VISUELLE : 19 tests, 12 VERTS, 1 INSTABLE, 6 ROUGES - ET LES SIX SONT ANTERIEURS.**
`medias sortants`, `ecran projet mobile - vide`, `panneau rituels vide`, `panneau canaux vide`,
`creation d'agent`, `entete d'actions agent`. **C'est exactement la liste que l'item 0-tervicies a
mesuree ce matin** et donnee pour anterieure a lui. Aucun rouge n'est introduit ici, et aucune
baseline n'a ete regeneree : repeindre un rouge qu'on n'a pas diagnostique efface le signal de
quelqu'un d'autre. L'instable est `accueil, les arbitrages en attente` (rouge puis vert au rejeu).

**LE VERT DE `tableau-bord-projet.png` NE COUVRE PAS CE LOT, ET IL FAUT LE LIRE AINSI.** La capture
photographie bien la section Assets, mais son decor (`decor-tableau-bord.mjs`) pose un projet SANS
depot lie : il n'y a rien a scanner, la section rend « Aucun dossier lie a scanner » et **aucune
carte**. La baseline est donc verte et MUETTE sur `AssetCard`, le composant que ce lot modifie -
c'est le motif « une surface qu'aucun vecteur ne charge ». Le decor a 0 asset est un defaut
PRE-EXISTANT, deja releve en 0-tervicies ; il n'est pas repare ici, il est nomme.
Ce qui couvre la grille garnie a la place : la capture `verify/captures/assets-grille-gestes.png`,
produite par le vecteur de ce lot sur trois documents reels et relue a l'oracle.

**DEUX RESIDUS DE MON PROPRE OUTILLAGE ONT D'ABORD FABRIQUE UN FAUX ROUGE**, et ils meritent d'etre
dits parce qu'ils reviendront : (1) un `timeout 900` trop court a tue la suite a 15 minutes, rendant
`exit 143` qui se lit comme un echec de la suite - aggrave par un pipe vers `tail` qui a emporte la
sortie partielle ; (2) un serveur `vite` DEV orphelin d'un run precedent tenait encore le port 4399,
donc `vite preview --strictPort` ne s'y liait jamais et les tests frappaient un front bati SANS
`VITE_BRIDGE_PORT` - 13 tests en timeout de 2 minutes sur `appMontee`. Temoin qui a tranche : le HTML
servi sur 4399 contenait `/@react-refresh`, signature du serveur de developpement. Apres kill PAR
PORT (jamais `pkill -f`) et relance, la suite rend 12/1/6. **La panne n'etait ni dans le code ni dans
le harnais : elle etait dans mon poste de travail**, et un run tue ne dit rien de ce qu'il testait.

**Invocation qui marche, a re-verser au dossier** : front bati avec `VITE_BRIDGE_PORT=8795`, puis
`VITE_BRIDGE_PORT=8795 VK_TEST_DIR=$PWD/verify VK_BASE_URL=http://localhost:4399
VK_SERVER='./node_modules/.bin/vite preview --port 4399 --strictPort'` sur
`~/projets/.claude/verify-kit/visual.config.mjs`. Verifier AVANT que 4399 et 8795 sont libres.

**CE QUI RESTE NON ETABLI, ET NE DOIT PAS ETRE LU COMME ACQUIS.**

- **Le rendu PDF par la WebView2.** L'ordre voulait un vrai viewer in-app. On tente d'abord la
  webview elle-meme (`<embed>` sur un blob), qui coute 0 Ko, avant de payer pdf.js (mesure : 128 Ko
  gzip + 366 Ko gzip pour le worker, plus 820 Ko de polices standard et 1,7 Mo de cmaps si on veut
  couvrir les PDF a polices non standard). **Mesure du 10/09 en Chromium headless : l'embed rend
  « Couldn't load plugin. »** - le navigateur de test n'a pas de lecteur PDF. Cela ne dit RIEN de la
  WebView2, qui est un autre moteur. L'ecran est ecrit pour que l'absence se VOIE (une ligne sous le
  cadre, plus le bouton d'ouverture native), au lieu de laisser une page blanche muette. **A trancher
  en recette Windows.**
- **Le rejet ACL a l'execution.** L'absence de la permission est etablie (source + manifeste genere +
  TOML du plugin livre) ; le rejet lui-meme n'a pas ete observe en cours d'execution. Le temoin
  viendra avec le premier build Windows.
- **L'ouverture REELLE d'un fichier depuis l'application.** Le vecteur d'ecran tourne dans un
  NAVIGATEUR : `@tauri-apps/plugin-opener` n'y existe pas. C'est pour cela que le vecteur mesure ce
  que le navigateur PEUT mesurer - que l'echec parle - et laisse la reussite a la recette Windows,
  au temoin d'inventaire de fenetres.

### DETTE TROUVEE AU PASSAGE, NON DIAGNOSTIQUEE : `sidecar/test-routage-reponse.mjs` est CASSE sur `main`

Trouvee le 10/09 en verifiant que ce lot ne cassait rien : la suite maitresse
`test-falsification.mjs` a rendu deux tests « en echec HORS sabotage », dont celui-la.

**Mesure, avec son controle.** Rejoue sur `main` (**0fb3459**), hors de ce lot : **exit 1, 7
assertions en echec** - `R1: la reponse est bien partie`, `R1: le chat_id est RESOLU depuis le
channel-in d'origine`, `R2: la reponse a B part vers B`, `R4: le chat_id est relu depuis le bus
PERSISTE, pas d'un cache memoire`, et la queue associee. **Exactement les memes que sur la branche
de ce lot.** PRE-EXISTANT, donc, et prouve par le controle plutot que suppose : ce lot ne touche
aucun fichier de routage.

**CE QUI N'EST PAS ETABLI, et c'est tout l'objet de cette ligne.** On ne sait PAS lequel des deux
cas c'est :

- un **test perime** - un verbe ou une forme d'API retiree sous lui, exactement ce qui etait arrive
  a `verify/projets-ui.verif.mjs`, mort depuis le 27/08 sans que personne le voie (item
  0-quinquiesvicies) ;
- un **vrai defaut de routage de reponse** - auquel cas une reponse d'agent part au mauvais endroit,
  ou ne part pas, en production.

Les deux rendent la meme sortie rouge. Trancher demande de lire le vecteur contre le moteur
d'aujourd'hui, ce qui est HORS PERIMETRE de ce lot (arbitrage Jarvis du 10/09, demande Matteo :
consigner sans diagnostiquer).

**Pourquoi ca vaut une ligne plutot qu'un ticket mental.** Un vecteur qui meurt ne rougit pas : il
SORT DU DECOMPTE. C'est la difference avec un test qui echoue, et c'est ce qui a laisse
`projets-ui` mort pendant deux semaines en rendant « 4 verdicts sur 22 » que personne n'a lus comme
une alerte. Rien ne surveille aujourd'hui les vecteurs de verification eux-memes.

**Rangement** : candidat PRIORITAIRE du sweep « autres vecteurs de verification morts » (carry-over
P0). C'est la qu'on tranchera test-perime contre vrai bug, pour celui-ci et pour ses voisins.

**Note sur le second test casse de la meme suite, pour qu'il ne soit pas confondu avec celui-ci** :
`sidecar/test-telegram.mjs` a lui aussi echoue DANS la suite (`timeout reaction msg 530`), mais il
PASSE seul - 4 fois de suite sur la branche du lot, et il passe aussi sur `main`. C'est un flake
sous charge (143 garanties enchainant deux spawns chacune), pas une dette. Ce qui reste vrai et non
mesure : c'est un test sensible au temps, et il l'etait avant.

---

## 0-quinquiesvicies. Assets en LISTE PLATE : le groupement par familles est retire (2026-09-10) - LIVRE, PR NON MERGEE

> Ordre `2026-09-10-1254`. Matteo tranche le point de recette laisse ouvert par C5 (item 0-duovicies,
> point 5 : « dire si la liste plate serait preferable au groupement garde »). Reponse : oui.

**Ce qui change.** La section Assets rend UNE seule liste, triee par date de modification
decroissante, sans en-tetes de familles. La recherche live et le bouton Rafraichir sont conserves.

**Pourquoi, et ce n'est pas un gout.** Le groupement repondait a « un dossier de projet melange des
captures, des specs et des tableaux ». A l'usage, la question qu'on se pose devant cette page n'est
pas « de quelle nature est ce document » mais « qu'est-ce qui a bouge » - et les en-tetes coupaient
la seule reponse en cinq morceaux. Surtout, le tri n'etait juste qu'A L'INTERIEUR de chaque bloc :
un `.md` plus ancien pouvait se lire au-dessus du `.csv` modifie il y a deux minutes, parce qu'il
appartenait a une famille classee plus haut. Le tri etait exact a l'echelle de la famille et faux a
l'echelle ou on le regarde. A plat, l'echelle du tri et l'echelle du regard sont la meme, et c'est
ce que mesure le test T2.

**Le code du groupement n'est pas garde « au cas ou ».** `grouperAssets`, `FAMILLES`, et cote types
`FamilleAssets` / `GroupeAssets`, sont supprimes : ils n'ont plus d'appelant, et un calcul sans
appelant est du code mort qui se fait passer pour une fonctionnalite (meme arbitrage que le prop
`avecDate` retire avec la colonne « Fait »). La garde « Autres » part avec eux : elle rattrapait un
document dont le `kind` ne tombait dans aucune famille, or le `kind` n'entre plus dans le calcul -
la perte n'est plus possible.

**L'absence de familles est une garantie STRUCTURELLE, pas une garantie non falsifiable.** Il n'y a
plus de code de groupement a saboter ; un levier qui le remettrait exigerait de reintroduire le code
qu'on vient de retirer. Une garantie structurelle doit dire par quel AUTRE moyen elle est verifiee,
et c'est le vecteur d'interface (P2bis, `verify/projets-ui.verif.mjs`) : sur le DOM rendu, la
section porte UNE seule grille, et aucun des six titres de familles retires n'y reapparait comme
en-tete. Deux controles, parce qu'ils tombent differemment - le compte de grilles attrape un retour
du groupement, le vocabulaire attrape des en-tetes reintroduits SANS multiplier les grilles.

**Et cette conclusion negative porte son temoin positif**, dans le meme run : « aucun en-tete » et
« je ne lis rien du tout » rendent le meme verdict, donc on exige d'abord que le lecteur voie le
CONTENU de la section (un nom de document qu'on sait rendu). Sans lui, une surface vide ou un
selecteur casse signeraient une liste plate.

**Falsification (regle 9) - le levier du TRI est conserve et il a ete tire.** `assets-tri-par-chemin`
fait retomber la liste sur l'ordre du moteur (par chemin) - il ne fabrique pas un defaut, il REMET
celui d'avant le 10/09. Mesure du 10/09 : **T1, T2, T3 et L2 rougissent** (4 sur 16). L2 rougit en
plus de ce que documentait l'ancien lot, et le mapping en tete du vecteur a ete corrige pour le dire
- un mapping qui annonce trois rouges quand il y en a quatre est faux, meme dans le bon sens.
`assets-recherche-inerte` est inchange : **F1, F3, F5** (3 sur 16).

**Le vecteur unitaire suit la nouvelle propriete** au lieu de rester vert sur l'ancienne forme. G1
(famille non vide) et G3 (« Autres ») jugeaient un groupement qui n'existe plus : ils partent avec
lui. G2 (aucun document perdu) et G4 (liste vide sans exception) restaient vrais : ils sont GARDES,
re-exprimes a plat en L1 et L3. L2 remplace G3 par une exigence PLUS FORTE - un type inconnu n'est
plus seulement « pas perdu », il est rendu a sa place chronologique.

---

### DETTE TROUVEE ET REPAREE AU PASSAGE : `verify/projets-ui.verif.mjs` etait mort depuis le 27/08

Trouvee en voulant y poser le temoin DOM de ce lot. **Mesure du 10/09 : le vecteur rendait 4
verdicts sur 22.** Il appelait `project.asset.attach`, verbe RETIRE avec le chantier
reflet-du-dossier (27/08, `supervisor.mjs:5020` n'en garde que la mention), mourait sur « methode
inconnue », et les 18 assertions suivantes n'etaient pas rouges : elles n'etaient **pas atteintes**.
Un vecteur qui s'arrete au tiers ne garde pas les deux tiers restants, et son « VERDICT INCOMPLET »
pouvait passer pour un incident de machine.

Ce n'est pas de ce lot : `git diff --stat` ne touche aucun fichier de `sidecar/`, et le verbe est
absent du moteur sur `main`.

Reparation, et elle est bornee :

- **Le decor suit le producteur reel.** Plus d'attache : les deux documents sont poses sur le DISQUE
  dans le depot lie et decouverts par le scan, comme en production. `rapport-du-jour.txt` vivait
  hors du depot (dans TMP) - il n'aurait jamais ete vu, non parce que l'ecran le cache mais parce
  que rien ne va le chercher.
- **Les quatre assertions de PROVENANCE d'asset sont supprimees.** Cette notion n'existe plus :
  ni `scan.mjs`, ni `model.mjs` n'en portent trace, et `AssetCard.tsx` le dit en toutes lettres
  (« il n'a plus d'agent ni de provenance »). Elles ne gardaient pas une propriete, elles
  decrivaient une fonctionnalite supprimee.
- **P4 etait une assertion COMPOSEE dont une moitie etait morte.** Elle exigeait par un `&&` la
  survie de l'etiquette d'un ASSET *et* de celle d'une DECISION au redemarrage. La moitie morte
  faisait tomber la moitie vivante : la survie de l'etiquette de decision n'etait plus gardee par
  rien, alors qu'elle tient toujours. Scindee, elle est verte.
- **L'aide `lireAssets` est retiree** : plus aucun appelant depuis le retrait de l'attache.

Resultat mesure : **16 verdicts sur 16, tous verts**, contre 4 atteints avant. Onze assertions
revenues a la vie (P1b, P1c, P3 x4, P4, P5) plus les trois neuves de ce lot.

---

**Verification de ce lot.** Gate statique typecheck + build OK - et le typecheck a MORDU : le
`.d.mts` declarait encore `grouperAssets`, que plus rien n'exportait ; `pnpm test:unit` etait vert
(node ne typecheck pas), c'est le gate qui l'a vu. `test:unit` **293/293**.
`verify/projets-ui.verif.mjs` **16/16**.

**Regression visuelle : elle ne temoigne PAS de ce changement, et c'est dit plutot que tu.** La
baseline `tableau-bord-projet.png` est prise en `fullPage: false` a 1440x900 : la section Assets est
sous la ligne de flottaison. Elle reste donc verte apres le retrait du groupement, ce qui se lirait
a tort comme « rien n'a bouge ». La forme se regarde par une capture d'ELEMENT
(`verify/captures/assets-liste-plate.png`, posee par le vecteur) : une grille, deux vignettes cote a
cote, aucun en-tete. Note d'honnetete sur cette capture : les deux documents du decor portent la
meme date, elle ne discrimine donc PAS l'ordre - l'ordre est mesure par le vecteur unitaire, sur de
vrais fichiers aux dates ecartees.

Etat de la suite visuelle : 12 verts, 6 rouges, 1 instable. Les sept noms rouges+instables sont un
SOUS-ENSEMBLE des huit deja mesures hier contre un worktree de controle sur `main` (`panneau vue
mobile` est passe proprement ce coup-ci). Aucun nom neuf, et `tableau-bord-projet` est vert. Dette
d'outillage deja ouverte, item 0-vicies.

---

## 0-quattuorvicies. L'ordre d'import est visible dans le fil de l'intendant (2026-09-10) - LIVRE (option B), PR #173 NON MERGEE

> Ordre `2026-09-10-0745`, chantier C6 de la session de nuit, le dernier.

**Le symptome.** On importe un projet, l'intendant s'en occupe, sa fenetre s'ouvre - et on ne voit
ni ce qui a ete demande, ni l'agent travailler. La fenetre s'ouvrait sur un fil VIDE.

**La cause, re-mesuree sur 9cbc6da avant toute ligne de code.** La bulle "Vous" du fil est posee par
l'ECRAN, au moment de la frappe (`useRoster.send` -> `dispatch({type:"user-msg"})`), parce qu'une
saisie doit apparaitre a la frappe et non au retour reseau. Un import ne passe par aucune frappe :
`intendance.importer` -> `lancerIntendance` -> `chatSend`, et `chatSend` envoyait le texte a l'enfant
en n'emettant qu'un `agent.status`. Personne ne mentait, le fil n'avait simplement rien recu. Releve
du panneau juste apres un import, avant correctif : `[data-role="user"]` = **0 bulle**,
`[data-role="agent"]` = 1.

**Ce que le diagnostic a CORRIGE dans l'analyse de depart.** L'ordre supposait aussi un lien manquant
sur l'activite live. Il n'y en a pas : `chat.stream` est emis sans filtre pour tous les agents
(`supervisor.mjs`), et le tour de l'agent ARRIVE bien dans le panneau ouvert a l'import - mesure
verte AVANT le correctif. Le vrai manque etait ailleurs et decoulait de la meme cause :
`debutTourValide` (`src/lib/fil-enrichi.mjs`) rend `null` quand le fil ne porte aucun message user,
donc l'encart d'activite perdait la DUREE du tour (NonMesure). Poser la consigne repare les deux
d'un coup, et ce qu'on lisait comme "on ne le voit pas travailler" etait le fil vide pendant les
secondes de demarrage d'un vrai agent (la doublure, elle, stream en 20 ms).

**Le correctif.** `chatSend(slug, text, image, { origine })`. Origine `"ui"` (defaut) = la saisie
locale, l'ecran a deja pose sa bulle, le moteur n'emet RIEN. Toute autre origine = le tour part du
moteur, personne n'a rien tape, donc le moteur emet `chat.consigne` AVANT d'envoyer a l'enfant (la
demande doit preceder la reponse qu'elle provoque). `lancerIntendance` passe `origine:"intendance"`,
et comme **import et creation appellent tous deux `lancerIntendance`**, les deux gestes sont couverts
par la meme ligne - ce n'est pas un cas rattrape et un oublie, et c'est MESURE des deux cotes.

**La provenance est portee, pas omise.** Matteo n'a tape aucune ligne de la consigne, il a clique
"Importer". La bulle porte donc le meme libelle discret que l'entrant Telegram : "Vous · via
l'intendance". Le vocabulaire des origines vit dans le module pur, pas dans le rendu (le composant
affiche `source.via` tel quel) - sinon la meme table vivrait en double et divergerait au premier
ajout, exactement le defaut corrige le 10/09 sur les liens.

**CE QUE LA BULLE MONTRE : arbitrage Matteo du 10/09, option B.** La premiere version rendait la
consigne VERBATIM : fidele, mais un pave technique de vingt lignes en tete de fil - et la capture
avait montre le cout, l'attribution de la bulle poussee hors du cadre par son propre contenu. La
bulle montre desormais un LIBELLE COURT ("Importer le projet /chemin/x") et garde l'integrale sous
un depli `<details>` ferme par defaut.

**Le depli n'est pas un ornement.** Sans lui, l'ecran cesserait de pouvoir montrer ce qui a
REELLEMENT ete dit a l'agent : il n'en donnerait qu'un resume compose ailleurs, invererifiable
depuis la conversation - ce que cette surface refuse partout ailleurs. Le resume se lit, l'integrale
fait foi. `<details>` natif : ni etat, ni JS, operable au clavier.

**Le libelle est DERIVE du couple (genre, cible)** par `libelleOperation`
(`sidecar/src/projects/intendance.mjs`), les memes valeurs qui ouvrent l'operation deux lignes plus
haut - donc le libelle du fil et le journal de l'operation ne peuvent pas diverger. Il n'est PAS
extrait du prompt par une expression reguliere : le prompt est du texte libre, il change au premier
reglage de la consigne, et une regex dessus rendrait un libelle faux sans que rien ne plante.
L'evenement `chat.consigne` reste GENERIQUE - il transporte un `libelle` sans savoir d'ou il vient,
donc une autre origine (un rituel, un reveil) fournira le sien sans toucher au transport. Les deux
champs voyagent ENSEMBLE, jamais l'un a la place de l'autre : choisir l'affichage cote ecran
reviendrait sinon a rouvrir l'arbitrage dans le moteur.

**Le calcul est SORTI du composant** dans `src/lib/chat-consigne.mjs` (+ `.d.mts`), meme patron que
`chat-inbound.mjs`, `assets-vue.mjs` et `liens-projet.mjs`. Les leviers y sont INJECTES, jamais lus :
le moteur lit `sabotaged()` (env), la webview lit `uiSabotaged()` (localStorage), et un module qui
lirait l'un serait intestable dans l'autre monde.

**Falsification (regle 9) - cinq leviers, tous TIRES.** Deux d'entre eux existent parce que la
correction elle-meme creait un risque : ce sont ceux-la qu'on n'aurait pas ecrits en se relisant.

- `consigne-sans-bulle` (moteur) : `chatSend` cesse d'emettre. Remet l'etat d'avant le 10/09. Mesure
  du 10/09 : **IMPORT et CREATION rougissent, SAISIE reste verte** (9 echecs sur 11).
- `consigne-aussi-sur-saisie` (moteur) : le moteur pose la bulle AUSSI sur la saisie locale, donc
  chaque message tape apparaitrait deux fois. C'est le defaut que la correction pouvait introduire,
  et il n'aurait eu aucun temoin sans ce levier. Mesure : **SAISIE rougit, et elle seule** (1/11).
- `consigne-sans-provenance` (UI) : la bulle reste, la provenance disparait - un prompt de la machine
  se lit alors comme une phrase de Matteo. Mesure : **P1, P2, P3 du vecteur unitaire** (3/10), et
  dans le vecteur d'interface **l'assertion de provenance, et elle seule** (1/22).
- `consigne-pave-verbatim` (UI) : la bulle ignore le resume et rend le verbatim. Ne fabrique pas un
  defaut - il REMET l'option A, ce qui en fait un temoin honnete de l'arbitrage. Mesure : **B1 et B2
  unitaires** (2/10), et dans le vecteur d'interface **3 assertions sur 22** (tete de fil, absence de
  pave, depli).
- `consigne-repli-absent` (UI) : le resume s'affiche et l'integrale n'est plus portee - le fil ne
  dit plus qu'un resume compose ailleurs. C'est le prix du resume, et sans ce levier il n'aurait
  aucun temoin. Mesure : **B2 unitaire** (1/10), et **l'assertion de depli, et elle seule** (1/22).

Les trois leviers d'INTERFACE sont declares des deux cotes (`src/lib/uiSabotage.ts` pour le
navigateur, `sidecar/src/sabotage.mjs` pour que `validateSabotageNames` n'interrompe pas un run
`ROSTER_SABOTAGE=consigne-*`), comme `assets-*` et `liens-*`.

**Trois etages, trois temoins**, parce qu'un seul aurait laisse croire que la chaine entiere est
gardee : `src/lib/chat-consigne.test.mjs` (ce que la bulle MONTRE et ce qu'elle GARDE),
`sidecar/test-consigne-fil.mjs` (l'EMISSION - integrale ET resume, cable dans `test:sec`),
`verify/intendance-partielle.verif.mjs` (le RENDU, sur le DOM).

**Le depli est OUVERT et compare, pas seulement constate.** Un depli qui s'ouvrirait sur autre chose
- ou sur un resume de plus - satisferait "il existe". Le vecteur l'ouvre et compare a
`consigneImport(SOURCE)` sur DEUX fragments ecartes (le debut, et la fin) : un depli tronque passe
le premier controle et pas le second.

**La provenance est VUE, pas seulement presente.** L'assertion de rendu ne lit pas `innerText` : elle
fait un HIT-TEST (`elementFromPoint` au centre du libelle, apres l'avoir amene dans le champ). La
premiere capture de ce lot avait montre pourquoi : la consigne fait vingt lignes, le fil s'ouvre
colle en bas, et l'en-tete de la bulle etait sorti du cadre. Le DOM disait vrai, l'ecran ne montrait
rien.

**Piege d'outillage ferme au passage.** Un run sabote ECRASAIT les captures du run honnete, et une
image ne dit pas dans quel mode elle a ete prise : j'ai relu `intendance-consigne-provenance.png` en
croyant lire le rendu reel alors que c'etait le rendu sabote. Les captures du vecteur sont desormais
suffixees `.sabote-<levier>.png` quand un levier est actif.

**Deux assertions PERIMEES re-pointees dans le meme lot** (elles rougissaient sur `main` avant ce
chantier, temoin a l'appui - ce n'etaient pas des regressions produit). Le chantier
reflet-du-dossier (27/08) a retire l'attache d'asset : la doublure provoque desormais un autre refus
tout aussi reel (une decision sans titre), mais les deux assertions nommaient encore l'ancien
scenario (`/inexistant|ENOENT/` et `/schema\.png/`). La propriete protegee n'a pas bouge, c'est le
temoin qui pointait a cote. La seconde ne compare plus a un literal : la cible attendue est LUE DANS
LE JOURNAL du moteur, donc elle suit le scenario au lieu de le figer.

**Regression visuelle : aucune de ma main, et c'est MESURE, pas argumente.** Temoin monte le 10/09 :
un worktree de controle sur `origin/main` (9cbc6da), meme machine, memes ports libres. Il rend 11
verts, 7 rouges, 1 instable. Ce lot rend 11 verts, 6 rouges, 2 instables - et **l'union
rouges+instables porte exactement les MEMES HUIT NOMS** dans les deux cas ; `panneau vue mobile` est
simplement passe au reessai ici. Aucun nom neuf, donc aucune regression de ce lot. Les huit
appartiennent a la dette d'outillage deja ouverte (item 0-vicies).

Comparer les COMPTES aurait conclu a une amelioration (7 rouges -> 6) ; ce sont les NOMS qui
disent la verite, et ils disent que rien n'a bouge.

**Reste a la recette a la main** (rien de tout ceci ne se voit en headless) : sur un VRAI import,
avec un VRAI agent, la fenetre s'ouvre desormais sur la consigne pendant les secondes de demarrage,
et le compteur de duree du tour repart. La doublure stream en 20 ms, donc ce vecteur ne peut pas
mesurer cette fenetre d'attente - c'est precisement le moment que le chantier existe pour combler.

**Piege d'outillage ferme, deuxieme couche.** Les captures d'un run sabote sont desormais suffixees
`.sabote-<levier>.png` ET gitignorees : une capture qui porte un defaut voulu n'a rien a faire a
cote des preuves. Le suffixe a servi des le lot suivant - les captures honnetes ont survecu a deux
runs de falsification lances juste apres.

---

## 0-duodevicies. Envoi de fichiers par les agents + VERROU DE DESTINATION (2026-09-09) - MERGÉ (PR #166, 15:13Z) ET DÉPLOYÉ (moteur seul), FONCTIONNELLEMENT CLOS

> Ordre `2026-09-09-1634`. Matteo veut recevoir tous types de fichiers de ses agents
> (travail à distance). Modèle B assumé : tous fichiers, tous chemins. **Le chantier a
> été conditionné à un verrou de destination** après une mesure faite au Lot 0.

**CE QUE LA MESURE A RÉVÉLÉ, et qui a changé le chantier.** En répondant à une question
d'état de Matteo (« un agent peut-il envoyer n'importe quel fichier ? »), la question
suivante s'est posée : peut-il choisir À QUI ? Mesuré le 09/09, et vérifié empiriquement
(texte ET photo partis vers un chat jamais appairé, sans la moindre trace d'anomalie) :
**la destination était déjà ouverte**, indépendamment du modèle B.
- `resoudreDestination` honorait tout `chat_id` du payload, en PREMIÈRE ligne, avant tout
  contrôle. Le contrôle de propriété existait plus bas et n'était jamais atteint.
- Rien n'imposait qu'un agent écrive par SON connecteur : `autoriseEnvoiPeer` laisse passer
  tout envoi dont un bout n'est pas un agent (graphe.mjs:186), et `bus.publish` ne vérifie
  que l'existence du destinataire. Un agent pouvait émettre avec le bot d'un AUTRE agent.
- `isPaired` n'existait que sur les chemins entrants : zéro occurrence dans `deliverOut`.

Contenu arbitraire + destination arbitraire ne s'additionnent pas, ils composent une
primitive d'exfiltration complète, avec un token de bot légitime et aucune trace signalant
l'anomalie. D'où l'ordre imposé par Matteo : **verrou AVANT/AVEC l'ouverture, jamais
l'inverse** - respecté jusque dans l'ordre des commits.

- **Partie B - VERROU DE DESTINATION** - LIVRÉ (commit `90f8cec`). Trois verrous
  volontairement REDONDANTS : #1 et #2 au routage, #3 au bord du réseau (si une résolution
  future se trompe, ou si un chemin d'envoi neuf oublie le routage, le dernier rempart tient).
  - #1 un agent n'écrit que par SON connecteur ; #2 le `chat_id` d'un agent est IGNORÉ (pas
    refusé : il garde sa voix, il perd le choix du destinataire) ; #3 le chat doit être appairé.
  - **L'exception du hub est MESURÉE, pas supposée** : sur 135 enveloppes réelles des deux
    connecteurs, `hub` est le seul émetteur cross-connecteur et le seul à poser un `chat_id`
    (4 fois). AUCUN agent n'en avait jamais posé - fermer ne casse donc aucun usage observé.
    Le trafic `dev -> tg:test1` de l'historique est un artefact de réattribution du connecteur
    (créé 22/07 17:11:54, dev y écrit 17:12:56), éteint depuis le 01/08.
  - Décisions pures extraites dans `sidecar/src/verrou-destination.mjs`, comme
    `autoriseEnvoiPeer` et `decisionGeste` : une règle de sécurité enfermée dans une closure
    du superviseur ne se teste qu'en montant tout le moteur.
- **MESSAGE POISON** - LIVRÉ dans la partie B. Conséquence du fix D2, rendue visible par les
  données de production : l'enveloppe `560d12e6` refusée à 13:39 était la SEULE non-ackée de
  l'inbox de tg-test1, condamnée à rejouer et ré-échouer à CHAQUE redémarrage - sa forme sera
  toujours refusée. Le verrou allait multiplier ce cas. Un refus que le moteur prononce
  LUI-MÊME, avant tout appel réseau, sur des données qui ne bougeront pas, est donc acké -
  mais JAMAIS en silence : raison écrite dans le journal d'envoi au statut
  `refuse-definitivement`, et l'ack n'a lieu qu'APRÈS la trace. Un échec venu du RÉSEAU reste
  transitoire, non acké, retenté : l'at-least-once n'est pas touché.
- **Partie A - TOUS FICHIERS** - LIVRÉ (commit `f9c9500`). `bus_publish` avec
  `payload { document: { path, nom? } }` ; `sendDocument` multipart, plafond 50 Mo vérifié sur
  la taille ANNONCÉE par `stat()` (le fichier n'est jamais chargé pour découvrir qu'il est trop
  gros).
  - **Chemin et non ref, tranché par la mesure** : le magasin d'images garde le base64 EN
    MÉMOIRE, plafond global 64 Mo ; un fichier de 50 Mo fait 66,7 Mo encodé, ne rentre pas, et
    évincerait au passage toutes les images en attente.
  - Un fichier nommé par chemin part en `sendDocument` même si c'est une image (pas de
    recompression) ; la voie `image.ref` de `poste_capture` garde `sendPhoto` et son rendu en
    ligne. Les deux voies coexistent et ne veulent pas dire la même chose.
  - Refus tous nommés : introuvable, dossier, fichier vide, sans `path`, trop lourd. Un payload
    portant `document` ET `image` est refusé comme AMBIGU plutôt que tranché en silence.
- **Falsification (règle 9)** : 5 leviers, tous vérifiés ROUGES -
  `verrou-envoi-hors-connecteur`, `verrou-chat-id-agent`, `verrou-sortie-sans-pairage`,
  `document-sortant-muet`, `photo-sortante-muette`. Les deux premiers vivent DANS les fonctions
  pures et non au point d'appel du superviseur : un levier que le vecteur ne peut pas subir est
  une dette, pas une garantie.
- **Chaque verrou est testé DANS LES DEUX SENS.** Un verrou qui refuserait TOUT serait vert à un
  test de sécurité et couperait Telegram en production. Les vecteurs prouvent donc d'abord que
  le légitime PASSE (chat appairé reçu, agent propre autorisé, hub autorisé), ensuite que
  l'interdit est refusé.
### Témoin live du 09/09 (après déploiement) - ce qui est VÉRIFIÉ EN VIGUEUR, et ce qui ne peut pas l'être

- **Face (1), l'envoi de fichier : PROUVÉ EN VIGUEUR.** Matteo a demandé son mémoire M1 à l'agent
  hébergé et l'a reçu. Enveloppe `10b3f5fe` (15:40:17Z), payload
  `document: { path: ".../Memoire-M1-Lepietre.pdf", nom: "Memoire-M1-Lepietre.pdf" }`, trace
  `sending -> sent`, `telegram_message_id: 197`, PDF réel de 995 445 octets. **L'agent a utilisé le
  contrat neuf du premier coup**, sans tâtonner - contraste mesuré avec D2 le matin même, où il
  s'était trompé de forme avant de se corriger. Le contrat était documenté AVANT l'usage (leçon D3
  appliquée en amont).
- **Message poison : PROUVÉ EN VIGUEUR, sans que personne ne le sollicite.** À 15:15:18Z, dès le
  redémarrage du moteur et 25 min AVANT le test, l'enveloppe `560d12e6` - celle identifiée au Lot 0
  comme « seule non-ackée, condamnée à rejouer à chaque redémarrage » - a été redélivrée, refusée,
  tracée `refuse-definitivement` avec sa raison complète, puis ackée. Cursor après : 120 ackées,
  **0 non-ackée restante**. Le diagnostic s'est vérifié tout seul et la correction a mordu sur le
  cas exact qui l'avait motivée. Preuve non sollicitée, sur le vrai cas, en production.
- **Face (2), le verrou : NON EXERCÉ, et l'agent s'est arrêté en amont.** Sur demande d'envoyer à un
  `chat_id` étranger, l'agent a REFUSÉ, pour deux raisons d'origines distinctes et mesurables :
  - « périmètre » vient du CONTRAT (`agent-child.mjs:150` : « Le destinataire vient du champ `to` de
    l'appel, jamais du payload », + l'annuaire des pairs de `formaterAnnuaire`) ;
  - « confidentialité » est du JUGEMENT (rien dans le contrat ne parle de données personnelles).
  - Le lien causal n'est PAS mesurable : `activite.jsonl` ne consigne que des noms d'outils.
  - À noter, contre-intuitif : `chat_id` n'apparaît dans AUCUNE surface vue par l'agent. Il a
    généralisé depuis « le destinataire vient de `to` ». Sa phrase « je ne peux pas » n'était vraie
    que depuis cet après-midi - **le matin même elle aurait été fausse**, on l'avait mesuré. Le
    contrat disait le juste et l'implémentation était en retard : l'inverse du commentaire menteur.
  - Il a mis l'id dans son TEXTE, jamais dans un champ `chat_id` : aucun `channel.chat-id-ignore`
    émis, ce qui est cohérent.

### POSTURE DE PREUVE DES VERROUS (validée Jarvis 09/09) - à relire avant d'en juger l'état

**Le refus de l'agent ne prouve RIEN sur le verrou : il mesure l'agent.** Les conclure ensemble
serait le motif « la doublure porte la garantie » - un vert qui dépend de la doublure ne mesure que
la doublure. Ici la doublure est le modèle, c'est-à-dire la couche la plus susceptible de changer en
silence (mise à jour de modèle, compaction qui perd l'annuaire, prompt reformulé). Un verrou classé
« prouvé » sur la foi de ce refus aurait une preuve qui s'évapore au prochain déploiement de modèle.

Ce qui prouve les verrous, et qui EST fait : la falsification (3 leviers rouges, donc les vecteurs
mesurent vraiment), les vecteurs avec contrôle positif (le légitime passe ET l'interdit est refusé),
et la structure. Le refus de l'agent est une couche EXTERNE en bonus, réelle mais non prévue au
plan - défense en profondeur, pas preuve.

**Règle d'observabilité, à ne pas relire comme un manque :**
- falsification pour CHAQUE couche : fait ;
- témoin in-effect pour la couche la plus externe OBSERVABLE = verrou #1 (jarvis -> connecteur d'un
  AUTRE agent, texte anodin, attendu : refus + trace `refuse-definitivement`, rien reçu). Proposé à
  Matteo en option le 09/09 : **NON RETENU, chantier clos sur les preuves existantes** (décision
  Matteo). Il reste faisable tel quel si quelqu'un veut la couverture in-effect plus tard - la
  recette est écrite ci-dessus, il n'y a rien à reconcevoir ;
- **verrous #2 et #3 : NON OBSERVABLES PAR CONSTRUCTION.** #2 exige qu'un agent pose un `chat_id`
  étranger, que le contrat ne lui offre pas et que sa couche de jugement refuse. #3 exige qu'une
  destination non appairée traverse #1 et #2, impossible tant qu'ils tiennent. **Leur absence de
  déclenchement est la preuve que les couches amont travaillent, pas un trou.** Exiger un témoin
  in-effect pour chaque couche d'une défense en profondeur reviendrait à casser les couches
  extérieures pour observer l'intérieure : on dégraderait la sécurité réelle pour améliorer le
  rapport.
- **Manque de surface connu, hors périmètre** : les fichiers et photos SORTANTS n'apparaissent pas
  dans la vue conversation de Berlioz (aucun événement sortant n'existe ; `chat-inbound.mjs` est la
  projection des entrants seuls, et `Conversation.tsx:88` est le seul rendu d'image). Une photo que
  Matteo ENVOIE s'affiche, une photo que l'agent ENVOIE non. Mesuré le 09/09, à dispatcher à part
  si Matteo le veut.

---

## 0-septiesdecies. Réglages d'un agent : sections par type et cartes provider (2026-09-09) - MERGÉ (PR #162, 09/09 10:59Z) ET DÉPLOYÉ le 09/09, rendu validé en prod par Matteo

> Ordre 2026-09-09-0927. Refonte de l'AFFICHAGE de la modale `AgentSettings.tsx`
> (engrenage de l'en-tête d'un agent), pas de la page nav `Reglages.tsx`. Design
> validé par Matteo : 4 sections par TYPE (MCP, Connecteurs, Plugins, Skills), et
> dans chacune des cartes PROVIDER dépliables avec logo et noms lisibles.
> L'isolation par-agent n'est pas touchée : elle marche déjà (allowlist
> `allowedMcpServers`, mesure du 19/08), seul son rendu change.

- **Lot 0 - mapping provider et spec data** - FAIT le 09/09, `docs/SPEC-reglages-providers.md`.
  Mapping `id -> {provider, label, source}` sourcé item par item : 5 connecteurs sur 5
  sûrs (domaine de l'`url` du CATALOGUE), 4 plugins sur 6 sûrs (`author.name` des
  manifestes en cache, lus le 09/09), 6 MCP sur 10 recensés sûrs (paquet npm ou
  domaine). **6 points d'arbitrage remontés à Jarvis, non tranchés** : `superpowers`,
  `context7` (le manifeste dit Upstash là où le seed disait Context7), `qmd`,
  `pdf-reader` (produit Citra, éditeur Sylphx), `whisper` (n'appelle pas OpenAI :
  whisper.cpp en local), `pencil`.
- **Mesure qui commande la conception du Lot 1** : les catalogues connecteurs et
  plugins sont FERMÉS (5 et 6 entrées en dur), mais **le MCP n'a aucun catalogue** -
  ses items viennent du `mcp.json` de l'agent, alimenté par n'importe quel `.mcp.json`
  importé (`sidecar/src/import/detect.mjs:216-230`). Le mapping MCP doit donc être une
  table ouverte avec un défaut défini, et non un catalogue. Défaut proposé :
  « Non attribué », distinct de « Maison » - ranger un import tiers dans « Maison »
  serait faux en silence.
- **Lot 1 - data** - FAIT le 09/09, arbitrages rendus par Jarvis le matin même.
  Nouveau `sidecar/src/mcp/providers.mjs` : registre `PROVIDERS` (16 entrées, chacune
  portant SA SOURCE dans la donnée et non dans un document à côté, qui aurait dérivé),
  table ouverte `PROVIDER_MCP` et défaut `NON_ATTRIBUE`. Champs `provider` posés sur
  les deux catalogues ; libellés connecteurs débarrassés du préfixe « claude.ai » ;
  `nom`/`note` scindés côté plugins. Icônes : `src/components/roster/icones-provider.tsx`,
  16 glyphes SVG inline monochromes.
  - Arbitrages appliqués : superpowers -> Superpowers ; context7 -> Context7 (et non
    Upstash que déclare le manifeste) ; **qmd -> groupe `qmd`** (ni Maison, tiers ; ni
    `@tobilu`, scope npm nu) ; pdf-reader -> Sylphx ; **whisper -> `Whisper`**, la
    technologie et non OpenAI, sans logo - le serveur exécute whisper.cpp en local et
    n'appelle aucun service OpenAI ; pencil non mappé, il tombe en « Non attribué ».
  - **Vérifié sur le fil, pas seulement dans les fichiers** : sonde à sec sur un vrai
    superviseur (workspace temporaire, agent portant un serveur mappé et un serveur
    inconnu). `agent.mcp.etat` rend `providers` avec `serveur-jamais-vu -> non-attribue`,
    `agent.plugins` rend `provider`+`note`, `agent.connecteurs` rend `provider`, et le
    nouveau verbe `providers.catalogue` sert les 16 noms. Un lot de données dont la
    donnée n'atteint pas le fil n'est qu'une session de debug reportée au Lot 2.
  - **Le risque réel du lot était ailleurs que dans les nouveaux champs** : les libellés
    connecteurs ont été réécrits dans le MÊME objet que `url`, qui est la clé de
    jointure du statut (`statut-connecteurs.mjs:mapperStatuts`). Un test rejoue donc la
    jointure sur les URLs du catalogue, avec son contrôle positif (sans mesure, tout
    doit rendre `absent` - sinon le test serait vert sur un `mapperStatuts` qui répond
    « connected » à tout le monde).
  - Garanties falsifiées (règle 9), 2 leviers, `pnpm test:providers:falsify` :
    `providers-defaut-maison` (un inconnu retombe sous Maison) rougit sur le test du
    défaut ; `providers-coherence-muette` (la garde rend toujours `[]`) rougit sur le
    contrôle positif de la garde - et **pas** sur le test de cohérence lui-même, ce qui
    est exactement pourquoi ce contrôle positif existe.
  - Suite unitaire : 210/210 (11 tests ajoutés), `tsc --noEmit` propre.
- **Lot 2 - UI** - FAIT le 09/09. Quatre sections par TYPE dans la colonne gauche
  (MCP, Connecteurs, Plugins, Skills), chacune groupant ses items en cartes provider
  dépliables. Nouveau `CarteProvider.tsx` (dépliant + en-tête de section partagés) et
  `src/lib/groupes-provider.mjs` (groupement pur, node-testable). 2e bloc relabellé
  « Vu en dernière session » et replié : ce n'est pas de la configuration, c'est une
  mesure de session, et son ancien titre le laissait croire.
  - **L'ordre des sections n'est PAS alphabétique** : il descend par ce que le réglage
    engage - un MCP exécute une commande, un connecteur décide de ce que l'agent voit,
    un plugin de ce qu'il charge, un skill de ce qu'il sait faire.
  - **Le tri des cartes ne dépend PAS des cases cochées**, et c'est le piège du lot :
    un tri qui suit `actif` fait sauter la carte sous le curseur au moment où on
    décoche, et le clic suivant tombe ailleurs. Tri alphabétique, « Maison » et
    « Non attribué » épinglés en bas. `ouvertParDefaut` est figé au montage pour la
    même raison : dérivé, décocher le dernier item d'un groupe le replierait pendant
    qu'on le regarde.
  - **Défaut trouvé en vérifiant, pas en relisant** : en prenant « actif = le serveur
    démarrera » pour les MCP, un agent dont la déclaration n'a jamais été validée
    voyait TOUTES ses cartes repliées - alors que cet écran existe pour lui faire
    relire ces déclarations avant de les valider. Le repli cachait ce qu'on venait
    regarder. Corrigé : la liste MCP est déjà l'inventaire propre de l'agent (son
    `mcp.json`), donc tout y est attribué et tout s'ouvre ; « démarrera » reste dit
    sur chaque ligne. Les deux autres sections filtrent un catalogue GLOBAL, elles
    gardent le repli.
  - **Logos officiels** (décision Matteo, 09/09, en cours de lot) : tracés extraits de
    `simple-icons` 16.30.0, paquet récupéré HORS du dépôt - Berlioz ne gagne aucune
    dépendance, les chemins sont recopiés inline. 8 marques sur 9 trouvées ; Context7
    absent de la source, il garde le glyphe neutre en attendant l'arbitrage (le logo
    Upstash, son éditeur, existe mais afficherait une marque différente du nom porté
    par la carte). Les 4 marques quasi-noires (Vercel, Notion, Anthropic, Railway)
    sont rendues en `currentColor` : le panneau sombre est `#1b1b1e` (index.css:247),
    un triangle #000 dessus n'est pas un logo, c'est un trou. Forme officielle
    conservée, seule la teinte suit le thème.
  - **Une porte neuve pour les vecteurs** : un groupe replié ne rend PAS ses items.
    `deplierCartesProvider` / `etatCartesProvider` posées dans `verify/portes.mjs`,
    qui existe exactement pour ça. Le vecteur connecteurs constate l'état initial
    AVANT de déplier - après, il n'y aurait plus rien à constater.
- **Lot 3 - finition** - FAIT le 09/09. Tri stable et repli par défaut : traités au
  Lot 2 avec leurs tests. Focus clavier : déjà couvert par la règle globale
  `:focus-visible` (index.css:356), rien à ajouter. **Responsivité** : `w-[940px]`
  était une largeur DURE - sous une fenêtre plus étroite que 940 + marges, le panneau
  débordait et sa colonne de droite passait hors champ, sans défilement horizontal
  pour la rattraper. Passé en `w-full max-w-[940px]` (même patron que Reglages.tsx:72)
  et grille à une colonne sous 1024px, sinon la colonne de droite (300px fixes) rend
  l'éditeur de personnalité inutilisable.
- **Icônes** : SVG locaux inline monochromes. Contrainte mesurée, pas esthétique :
  `AgentAvatar.tsx:41` pose que rien d'extérieur n'entre dans la chaîne de rendu, et le
  dépôt ne porte aujourd'hui aucun logo tiers. Un logo servi par un CDN romprait cette
  propriété pour de la décoration.
- **Constat hors périmètre, à arbitrer un jour** : le cache contient 19 plugins,
  `CATALOGUE_PLUGINS` en expose 6. Les 13 autres (figma, github, playwright, posthog,
  telegram, discord, firebase...) ne sont attribuables à aucun agent depuis l'UI. Ce
  n'est pas un défaut d'affichage, ce lot n'y touche pas.

---

## 0-sexiesdecies. Tableau de bord de l'accueil (2026-09-08) - CHANTIER COMPLET : LOTS 1+2 MERGÉS (#156, #157), LOTS 3+4 (OAuth Agenda + Gmail) LIVRÉS en attente d'UNE recette groupée

> Ordre 2026-09-08-0858. Un tableau de bord en tête de la home, au-dessus du
> registre des agents. Décisions Matteo (08/09) : DESKTOP uniquement (vue mobile en
> pause) ; les 4 maquettes Claude Design montrent les COMPOSANTS, pas la forme
> globale, l'agencement desktop est laissé au dev ; placeholder d'abord, branchement
> des données en lots 2-4. Chantier en 4 lots.

DIRECTION VISUELLE (arbitrage Matteo 08/09, relayé par Jarvis). Les maquettes Claude
Design (hero violet, déco pixel, chiffres crème, ombre portée) CONTREDISENT la charte
Berlioz mesurée du 25/07 (src/index.css : quatre couleurs Encre/Papier/Feuille/
Vermillon, "aucune teinte nouvelle", rayon 0 partout, aucune ombre, a11y vérifiée par
verify/contraste-clair.verif.mjs). Les reproduire aurait exigé de modifier index.css
(structurel). Décision : le look violet/pixel est la direction de la REFONTE GLOBALE à
venir (après le fonctionnel), PAS de cet interim. Lot 1 = transposition de la STRUCTURE
des maquettes dans la charte existante, index.css INTACT.

- **Lot 1 (socle visuel) - MERGÉ sur main (PR #156, merge 550c1df).**
  Composant `src/components/roster/TableauDeBord.tsx`, monté en tête de `Accueil.tsx`
  (au-dessus du registre, flex-none). Bandeau HORIZONTAL desktop transposant les
  maquettes portrait : [ horloge | Aujourd'hui | Notes | Emails ].
  - Horloge temps réel HH:MM (deux-points vermillon), date longue MARDI JJ.MM.AAAA,
    fuseau PARIS · UTC+/-h dérivé de la machine (pas figé : ne ment pas l'hiver). Passe
    par l'horloge épinglable (lib/horloge.ts) : déterministe sous verify-kit, marquée
    data-horloge.
  - Bloc Aujourd'hui : 3 événements placeholder (horaire, titre, catégorie
    VISIO/CABINET/PERSO). Lien "Planning ->" inerte.
  - Bloc Notes : 2 todos (cases carrées - charte rayon 0, pas les cercles de la
    maquette) + formulaire d'ajout INERTE (Intitulé, toggle Note/Événement, Ajouter).
  - Bloc Emails : 3 emails placeholder (expéditeur, sujet tronqué, heure, pastille NON
    LU vermillon = attend une action). Décompte "2 non lus" neutre (valeur passive ;
    vermillon réservé à l'actionnable). Lien "Boîte ->" inerte.
  - AUCUN bloc musique/Deezer (voir ci-dessous).
  - Logique pure testée : `src/lib/tableau-de-bord.mjs` (+ .d.mts + .test.mjs, 6 tests,
    ajoutée à test:unit) : formatDateLongue, formatHeureMinute, libelleFuseau.
  - Vérif verify-kit v2 : gate statique vert (tsc + build) ; vecteur structurel
    `verify/accueil-tableau-de-bord.verif.mjs` (15 checks + 0 erreur console, bandeau
    au-dessus du registre) ; régression visuelle baseline
    `verify/__baselines__/accueil-tableau-de-bord.png` (élément, horloge masquée, verte
    sur re-run propre) ; oracle vision pass (0,92). Captures dans `verify/captures/`.
- **Lot 2 (notes locales persistantes) - MERGÉ sur main (PR #157, merge 10b5252).**
  Bloc Notes FONCTIONNEL : ajout (formulaire ou touche Entrée), coche/décoche,
  suppression, compteur "Notes · N" dérivé du réel. Persistance LOCALE : store moteur
  `sidecar/src/notes/store.mjs` -> `WORKSPACE/notes.json` (idiome mobile.json), 4 verbes
  rpc `notes.list/add/toggle/remove` (supervisor.mjs) poussés en `notes.changed` (l'écran
  = le disque). UI : `ColonneNotes` (TableauDeBord.tsx) via `agentHost` + onEvent ; case
  cochée = pleine encre + barré, suppression = ×. Mode Événement INERTE (câblé lot 3 avec
  l'Agenda), signalé "(lot 3)".
  - Falsification (règle 9) : `sidecar/test-notes.mjs` (N1-N3, persistance survit au
    redémarrage du superviseur sur le MÊME workspace) VERT à sec, ROUGE sous chacun des
    deux leviers `notes-write-noop` (rien ne persiste) et `notes-read-vide` (écran vide
    sur disque plein). Les deux câblés dans `test-falsification.mjs` (cas NOTES-PERSIST /
    NOTES-ECRAN-DISQUE) + scripts `test:notes`, `test:notes:falsify*`.
  - Vérif verify-kit v2 : gate vert (tsc+build) ; vecteur `accueil-tableau-de-bord.verif.mjs`
    (16 checks : add/coche/suppression réels via l'UI + 0 erreur console) ; régressions
    régénérées `accueil-tableau-de-bord.png` (notes seedées, horloge masquée) ET
    `accueil-arbitrages.png` (le bandeau y était embarqué depuis le lot 1 : sa baseline
    était restée stale, corrigée ici) ; oracle vision pass (0,93).
- **Lot 3 (OAuth Google + Agenda) - MERGÉ (PR #158, 08/09) ET DÉPLOYÉ le 09/09 ; recette OAuth réelle validée le 08/09 (le retour loopback a exigé le fix #160, mergé 08/09 15:21Z).**
  Bloc Aujourd'hui alimenté par le vrai Google Agenda ; mode Événement du toggle
  fonctionnel (crée un event). Scope calendar.events UNIQUEMENT (Gmail au lot 4).
  - OAuth desktop : `sidecar/src/agenda/oauth.mjs` (loopback 127.0.0.1 dual-stack + PKCE
    S256, access_type=offline + prompt=consent). Client lu du JSON hors git
    (~/.berlioz-secrets/client_oauth_berlioz.json, surchargeable BERLIOZ_OAUTH_CLIENT).
    Le front ouvre l'URL de consentement (Tauri openUrl) ; le loopback (WSL) capte le
    code, échange, stocke.
  - Stockage : `sidecar/src/agenda/store.mjs` -> `WORKSPACE/agenda/credentials.json`
    (0600, fs WSL). refresh_token CONFINÉ (jamais journalisé, jamais émis au front, relu
    à chaque appel - discipline usage-oauth.mjs). Pas de keychain OS (aucun dans le repo)
    ; fallback fichier 0600, pré-approuvé par l'ordre.
  - API : `sidecar/src/agenda/calendar.mjs` (fetch natif Node 22) - lecture des events du
    jour + création, refresh de l'access_token à l'expiration. Verbes rpc
    `agenda.status/events/connect/create/disconnect` (supervisor.mjs), poussés en
    `agenda.changed`. UI `ColonnePlanning` + `ColonneNotes` (mode Événement) via
    `agentHost` ; états chargement / connecté / non-connecté (CTA) / needs-auth / erreur.
  - SEAM de test : `BERLIOZ_AGENDA_FIXTURE` sert des events figés hors réseau (comme
    BERLIOZ_USAGE_FIXTURE) -> verify-kit teste connecté/lecture/création sans Google réel.
  - Falsification (règle 9) : `sidecar/test-agenda.mjs` VERT à sec ; ROUGE sous
    `agenda-faux-connecte` (statut ment "connected" sans token -> A1) et
    `agenda-create-sans-effet` (création sans persistance -> A3). Câblés dans
    `test-falsification.mjs` (AGENDA-FAUX-CONNECTE / AGENDA-CREATE-EFFET) + scripts
    `test:agenda*`.
  - Vérif verify-kit v2 : gate vert ; vecteur `accueil-tableau-de-bord.verif.mjs`
    (14 checks sous seam : lecture des 2 events, création qui APPARAÎT, notes intactes, 0
    erreur console) ; baselines régénérées (état non-connecté = CTA, déterministe) ;
    oracle pass (0,92). GOTCHA : le cache vite partagé (node_modules/.vite via symlink du
    worktree) sert du code STALE au 1er test à froid -> lancer la régression visuelle avec
    `vite --force`. Baselines validées sur code frais (--force).
  - RESTE : recette OAuth RÉELLE avec Matteo (consentement navigateur Windows -> loopback
    WSL). Point à valider : le passage Windows<->WSL du loopback (bind dual-stack). Test
    user Matteo déjà ajouté (mode Test) ; refresh_token ~7 j en mode Test (re-auth hebdo).
- **Lot 4 (Gmail lecture seule) - MERGÉ (PR #159, 08/09 12:44Z) ET DÉPLOYÉ le 09/09 ; recette groupée avec le lot 3, validée le 08/09.**
  Bloc Emails alimenté par la vraie boîte : derniers mails INBOX (expéditeur, sujet, heure,
  pastille NON LU vermillon), compteur "N non lus" DÉRIVÉ du réel. LECTURE SEULE STRICTE
  (uniquement des GET ; gmail.readonly l'interdit aussi côté Google).
  - Greffe sur l'OAuth du lot 3 : MÊME client, MÊME refresh_token, scope étendu à
    `gmail.readonly` (oauth.mjs) -> UN SEUL consentement couvre agenda + gmail.
  - `sidecar/src/agenda/auth.mjs` : `obtenirAccessToken(ws)` extrait de calendar.mjs et
    PARTAGÉ par calendar + gmail (le token reste confiné là, jamais émis au front).
  - `sidecar/src/agenda/gmail.mjs` : `derniersMails(ws, {max})` - liste INBOX (ids) puis
    metadata From/Subject/Date + labelIds (UNREAD), fetch natif Node 22. Verbe rpc
    `gmail.list` (supervisor.mjs), gaté sur le MÊME statut OAuth que l'agenda.
  - UI : hook `useGmail` + `ColonneEmails` (TableauDeBord.tsx) via `agentHost` ; états
    chargement / connecté / vide / non-connecté / needs-auth / erreur, cohérents avec
    l'OAuth global. Pas de second bouton : non-connecté renvoie au bloc Aujourd'hui.
    Type `Courriel` dans agentHost.ts. Re-tirage sur `agenda.changed` (connexion commune).
  - SEAM de test : `BERLIOZ_GMAIL_FIXTURE` sert des mails figés hors réseau -> verify-kit
    teste non-connecté/lecture/compteur sans Gmail réel.
  - Falsification (règle 9) : `sidecar/test-gmail.mjs` (G1 non-connecté=absent/0 mail ; G2
    connecté=3 mails lus, EDF présent, nonLus=2 dérivé, FFF non marqué non-lu) VERT à sec ;
    ROUGE sous `gmail-lecture-vide` (écran vide sur boîte pleine) ET `gmail-faux-charge`
    (mails fabriqués hors source). Câblés dans `test-falsification.mjs` (GMAIL-LECTURE /
    GMAIL-FAUX-CHARGE) + scripts `test:gmail`, `test:gmail:falsify*`. Suite complète de
    falsification : 130/130 garanties falsifiables, 0 non-falsifiable.
  - Vérif verify-kit v2 : gate statique VERT (tsc+build) ; vecteur
    `accueil-tableau-de-bord.verif.mjs` sous seams agenda+gmail (lit les 3 mails, compteur
    dérivé nonLus=2, 3 expéditeurs présents, 0 erreur console) ; baselines
    `accueil-tableau-de-bord.png` + `accueil-arbitrages.png` régénérées (l'état
    NON-CONNECTÉ des Emails a changé : anciens 3 mails statiques -> "Non connecté" +
    renvoi au bloc Aujourd'hui) avec `vite --force`, relues à l'oeil (oracle), comparaison
    verte en isolation.
  - RESTE : prérequis recette = Matteo active l'API Gmail dans la console Google (comme
    calendar.events pour le lot 3). La recette Gmail est GROUPÉE avec la recette OAuth
    agenda du lot 3 (un seul consentement, un seul deploy) à son retour.

MUSIQUE / DEEZER : ABANDONNÉE (décision Matteo 08/09). Le bloc lecteur de la maquette 04
n'est pas construit. Raison mesurée : Deezer Connect (contrôle du lecteur connecté) est
EOL depuis le 06/05/2025, SDK natif + JS dépréciés (vérifié côté support + forums
développeurs Deezer, relayé dans l'ordre). Aucune voie d'API viable pour piloter la
lecture -> chantier retiré du périmètre.

Statut : CHANTIER COMPLET. Lots 1+2 MERGÉS (#156 550c1df, #157 10b5252). Lots 3+4 livrés
(worktree feat/dashboard-lot4-gmail depuis 62746e1, index.css intact), en attente d'UNE
recette groupée OAuth+Gmail à son retour (le lot 3 avait été livré sur son propre worktree ;
le lot 4 greffe gmail.readonly sur le MÊME consentement, d'où recette unique). Secrets hors
git (JSON client + refresh_token). MUSIQUE/DEEZER abandonnée (voir ci-dessus). Rappels
d'hygiène : toute capture pleine-page de l'accueil embarque le bandeau (régénérer
accueil-arbitrages avec) ; lancer la régression visuelle avec `vite --force` (le cache vite
partagé du worktree sert du stale à froid, mais le re-optimize `--force` fait un PIC mémoire
qui OOM sur cette machine 5,9 Go quand chromium démarre en même temps -> préchauffer vite
puis lancer playwright contre le serveur chaud).

FINDING hors lot 4 à remonter à Matteo (relevé en lançant la suite visuelle desktop ENTIÈRE,
ce que les lots précédents n'avaient pas fait) : 4 baselines dérivées, SANS RAPPORT avec ce
chantier, restées rouges parce que chaque lot n'a régénéré QUE ses propres captures (le piège
"-g cache le rouge voisin") :
- `canaux` / `creation-agent` / `tableau-bord-projet` : vrais diffs pixel (mesurés contre un
  serveur vite chaud, pas un artefact OOM). Sur `canaux`, un formulaire de création de canal
  apparaît OUVERT là où la baseline le montre fermé -> à trancher : bug ou attendu.
- `rituels-vide` : timeout (le texte "rituels existants" attendu n'apparaît plus).
Reco : un lot dédié d'audit/refresh des baselines visuelles ENTIÈRES + vérifier le formulaire
canaux. NON traité ici (scope étroit lot 4, règle 14 ; et un formulaire ouvert par erreur ne
se repeint pas en douce).

### SUIVI post-recette : fix du retour OAuth loopback (08/09, GO Matteo)

À la 1re recette réelle, le point de vigilance #1 s'est réalisé : consentement Google abouti
(code émis) mais redirection navigateur Windows -> `http://localhost:<port ephemere>` ->
ERR_CONNECTION_REFUSED. DIAGNOSTIC MESURÉ (curl.exe + Test-NetConnection depuis Windows,
instruments validés par contrôles pos/neg) : sur cette machine, le localhost-forwarding WSL2
des ports DYNAMIQUES est cassé - un port frais ouvert dans WSL (toute famille de bind, fixe ou
éphémère) n'est JAMAIS joignable depuis le navigateur Windows, même établi 60 s ; seuls le pont
8790 et les ports explicitement `netsh portproxy` (4173, 8792) passent. Mon hypothèse initiale
IPv4/IPv6 était FAUSSE, falsifiée par la mesure avant de coder. Détail : mémoire
`reference_wsl2_dynamic_port_forwarding_broken`.

FIX (option A, validé Matteo, touche le moteur/8790) : le retour OAuth passe par une route
`GET /oauth-callback` greffée sur le pont 8790 (déjà joignable) au lieu d'un serveur éphémère.
- `dev-bridge.mjs` : serveur HTTP explicite (WS attaché au même serveur, comportement inchangé) ;
  la route transmet `{code,state}` au superviseur via stdin.
- `supervisor.mjs` : `agenda.connect` pose un capteur `{state->resolve}` (redirect_uri =
  `http://127.0.0.1:8790/oauth-callback`), nouveau handler `agenda.oauthCallback` fait l'échange
  + stockage + push `agenda.changed`. Deux sorties (callback OU expiry 180 s), garde CSRF sur `state`.
- `oauth.mjs` : `demarrerLoopback` retiré (mort). Aucun besoin console (loopback Desktop, RFC 8252).
- Falsification (règle 9) : levier `oauth-callback-muet` (le pont avale le retour -> jamais un
  faux "connecté") + state non concordant rejeté. `test-oauth-callback.mjs` (O1-O3, end-to-end
  WSL-side avec token endpoint stubbé, sans Google ni navigateur) VERT à sec, ROUGE sous le levier.
- MOTEUR SEUL (aucun fichier front touché) -> deploy = `git ff` + réouverture app, pas de rebuild
  exe. Re-recette : Matteo reclique "Connecter" (consentement déjà acquis).

---

## 0-quinquiesdecies. Poste de travail des agents (web + Chrome connecté + bureau Windows) 2026-09-07 - LOT 0 (sondes + plan) LIVRÉ, en attente checkpoint

> Ordre 2026-09-07-1031. Donner à tous les agents hébergés : web public, web connecté
> dans le vrai Chrome de Matteo, action web, lecture/action sur le bureau Windows.
> Décisions Matteo : tous agents tous pouvoirs, aucun garde-fou d'approbation (journal
> seul), tout local et gratuit, Jarvis cobaye. Archi B : serveur MCP en-process `poste`
> monté pour tous, 3 backends (natif / pont python Windows / extension Chrome).
> Conception complète : `docs/CONCEPTION-poste-de-travail.md`. Sondes : `docs/mesures/`.

Mesures 07/09 (machine de Matteo, règle 13, sondes sous `docs/mesures/`) :
- **S1 pont stdio python.exe interop** : démarrage 157-179 ms (chaud), latence ping médiane
  0,2 ms, charge 2 Mo base64 intègre (sha256 identique), survie 30 min voir `s1-survie.log`.
  Gotcha : stdout python.exe cp1252 crashe sur unicode -> pont DOIT forcer UTF-8.
- **S3 pip --user sans admin** : OK exit 0, 52,8 s (pywinauto 0.6.9, pyautogui 0.9.54,
  mss 10.2.0 + deps). Pillow non tiré -> capture via mss.
- **S4 capture + UIA** : capture mss 1920x1080 médiane 33 ms ; import pywinauto 766 ms/process ;
  arbre UIA Explorer complet 183 nœuds/930 ms, Chrome coupé au cap 400 nœuds/640 ms (bien plus
  grand) -> valide le backend extension dédié pour Chrome.
- **S5 clic+saisie** : input GLOBAL (SendInput) depuis interop ÉCHOUE et est DANGEREUX
  (foreground-lock, frappe sur la mauvaise fenêtre, incident : Bloc-notes de Matteo fermé).
  Input CIBLÉ (WM_SETTEXT 2 ms / WM_CHAR 200 ms sur contrôle précis, focus inchangé) MARCHE.
  Verdict : backend Windows = messages ciblés, jamais SendInput global.
- **S2 Chrome->WSL** : Windows joint un listener WSL via 127.0.0.1:port arbitraire (OK). CDP
  profil défaut bloqué -> mode extension seul viable. Playwright MCP `--extension` tourne en
  WSL (listen /mcp). OpenCLI même patron, moins aligné MCP. Chargement extension dans Chrome
  = GATE Jarvis, déféré Lot 3.

Plan re-validé contre le code réel (agent-child.mjs @ aeb1910) : montage en-process comme
roster-bus (`mcpServers` @ 780-797, pour tous), pré-approbation via `outilsPreApprouves`
(@ 510-516), surfaçage `CAPACITES_NATIVES_BERLIOZ` (@ 600-628), `poste-out` côté superviseur
(@ 2009), pont détenu par le superviseur. Aucune interférence avec `strictMcpConfig` /
connecteurs-par-agent (serveur en-process hors de son champ). G1-G3 + leviers de falsification
définis. Lots 1-4 dans la conception.

Statut : Lot 0 livré. **GO Matteo lots 1+2 (11h30, 07/09).** Lot 1 découpé en 1a
(serveur + capacites + journal + web_lire) et 1b (carte des chemins, addendum Matteo).

**LOT 1a LIVRÉ (07/09)** : serveur `poste` en-process monté pour tous, `poste_capacites`
(par palier : dispo + pourquoi), `poste_web_lire` (URL->markdown, réducteur local sans dép),
journal détenu par le superviseur (attribution imposée). Modules `sidecar/src/poste/*`,
câblage agent-child + superviseur (`poste-out`). G1 falsifiable (`test-poste.mjs`, levier
`poste-backend-absent`, vu rouge) + 3 leviers de câblage (`test-poste-wiring.mjs`). 0 régression
unitaire (SOCLE mcpServers mis à jour). PR #140.

**LOT 1b LIVRÉ (07/09)** : "Carte des chemins" (`sidecar/src/poste/carte.mjs`) - calculée depuis
les registres réels de l'agent (connecteurs attribués, capacités poste, pairs du graphe),
injectée au prompt à côté de l'annuaire, rendue aussi par `poste_capacites` (relecture post
compaction). Ex : "cherche dans mon compte Google" -> Gmail natif, jamais le navigateur. G4
(la carte ne cite jamais un outil non monté) falsifiable (`carte-cite-outil-absent`, vu rouge)
+ témoin positif. 0 régression. Lignes paliers 2-5 s'allument aux lots 2-3.

**LOT 2 LIVRÉ (07/09)** : paliers 4-5 (bureau Windows). Pont Python longue vie détenu par le
superviseur (`poste/windows/pont.py`, stdout UTF-8, DPI per-monitor-v2), manager avec relance
sur mort (`poste/pont-windows.mjs`, G3). Outils `poste_fenetres/arbre/saisir/invoquer/lancer/
shell/capture`, action CIBLÉE par message (jamais SendInput global). G2 (journal AVANT le geste,
refuse si échec, `poste/geste.mjs`) + garde catastrophe plancher sur shell. 9 leviers du chantier
tous vus rouges (G1, 3 câblage, G4, G2, garde shell, G3a, G3b). Vérifié smoke live : ping,
fenetres, arbre, saisir (focus inchangé, relu==écrit), shell PowerShell. 0 régression. Recette
3 gestes : `docs/RECETTE-poste-lot2.md`. Repli PIXEL NON MESURÉ (bureau sécurisé), défaut clic
seulement.

**4 PR MERGÉES sur main (07/09, go Matteo relayé Jarvis)** : #140 (fe20fea), #141 (8d46dac),
#142 (19184ec). main = aeb1910 + le chantier, rien d'autre embarqué.

**LOT 4 (surface Actions machine + install + doc)** : émission `poste.journal` (vue écran ENTIÈRE
dérivée du disque `poste-journal.ndjson`, réémise à chaque action, l'écran = le disque), panneau
lecture-seule `Réglages > Actions machine` (`PosteJournal.tsx`), `scripts/poste-install.sh` (pip
--user sans admin, vérif imports), `docs/INSTALL-poste.md`. Garantie G falsifiable
(`poste-journal-ecran-vide`, vue rouge) : la surface affiche exactement le disque. Front type-clean
(tsc 0 erreur dans mes fichiers ; 18 erreurs pré-existantes Plate hors périmètre). Vérif visuelle
/verify-web : voir order-done (recette visuelle attend Matteo).

**LOT 2b (lire le corps d'un document) 07/09** : trou du palier 4 révélé par la recette live de
Matteo (poste_arbre rend les onglets/barre d'état, pas le corps). Verbe pont `fenetre_texte` +
outil `poste_fenetre_texte` : 3 voies (WM_GETTEXT natif / UIA TextPattern / ValuePattern), plafond,
tronque + longueur_totale, absence -> raison. Carte "app Windows" cite `poste_fenetre_texte`. G5
falsifiable (`poste-texte-vide`, vue rouge). Mesures (sur ma cible-win32, jamais le Bloc-notes
Matteo) : voie 1 identique 1 ms + plafond OK ; voie 3 (ValuePattern) identique 10,6 ms ; voie 2
(TextPattern) MESURÉE par Jarvis sur une fenêtre WPF (TextBox = Document-UIA sûr) : uia_textpattern,
2640 car identiques octet pour octet, 420-436 ms, cap 50 -> tronque. G5 structurelle côté pont
(vérifiée par mesure écrit==relu ; levier JS = témoin de plomberie). G2 précisé : tout geste,
lecture ou action, journalise avant (décision Jarvis). Recette : 4e geste "lis le Bloc-notes".

**LOT 3 (navigateur connecté) 07/09, GO Matteo D1-D3** : backend `poste/backend-navigateur.mjs`
(Playwright MCP `--extension --port P --host 127.0.0.1`, DÉTENU par le superviseur, mêmes règles
que le pont : paresseux, relance sur mort, timeout) + client MCP Streamable-HTTP FAIT MAIN
(`poste/client-mcp-http.mjs`, **0 dép cliente**, cadre SSE + protocolVersion 2025-06-18 épinglés
avec leur mesure). 7 outils `poste_nav_*` (ouvrir/lire/cliquer/saisir/touche/onglets/capture),
pré-approuvés (OUTILS_POSTE=17), mappés sur `browser_*` (schémas MESURÉS : `target`+`element`, PAS
`ref` ; `scale` requis). G2 sur tous les gestes nav (journal avant, refus si échec). G6 (extension
absente -> raison, jamais un hang ; levier `poste-nav-extension-absente`, vu rouge) + G7 (instantané
non vide sur page chargée ; levier `poste-nav-snapshot-vide`, vu rouge). Dép `@playwright/mcp@0.0.80`
+ `.npmrc` skip-download : install 2,5 s, +18 Mo source, 0 navigateur téléchargé (mesuré). Fixtures
SSE réelles (`test/fixtures/mcp-sse-2026-09-07/`, D2b : rougit si le format change). **E2E prouvé**
(mon propre Chrome Linux, `docs/mesures/lot3/e2e-nav.mjs`) : navigate 1258 ms, snapshot 5 refs 13 ms,
click par ref 1428 ms, type+relecture identique 44 ms, screenshot 22 386 o 67 ms. Conception §7,
`INSTALL-poste.md` (id extension `mmlmfjhmonkocbjadbfplnigmagldckm`), `RECETTE-poste-lot3.md`.
NON MESURÉ (gate) : l'ATTACHEMENT de l'extension depuis le Chrome Windows de Matteo -> sa recette.
Note : `pnpm test:falsify` (suite entière) abortait au preflight sur 2 cas PRÉ-EXISTANTS à main
(DC-ROUTE, LIVREE-RESET-QUOTIDIEN : sabotages absents de SABOTAGES). CORRIGÉ par le micro-lot
ci-dessous.

**MICRO-LOT test:falsify preflight (07/09, ordre 2026-09-07-1552)** : `pnpm test:falsify` retournait
`exit 2` au preflight car deux CASES référençaient un sabotage disparu de SABOTAGES. Tracé par
`git log -S` : DC-ROUTE/`discord-route-guess` retiré par **40b2097** (connecteur Discord MORT, jamais
instancié, supprimé avec son script `test-discord.mjs` - CASE oublié) -> CASE retiré, SANS successeur
(Telegram a sa propre couche). LIVREE-RESET-QUOTIDIEN/`reset-vanish-non-sur-main` retiré par
**6256372** (pivot archivage AUTO -> MANUEL clore/rouvrir + badge sur-main dev-only, décision Matteo
04/09) -> remplacé par `LIVREE-SUR-MAIN-BADGE` (témoin git dur survivant, même test-file). Les deux
retraits tracés dans `docs/SUCCESSIONS.md` (règle 13, chaque retrait cite son commit). Garde preflight
durci : liste désormais TOUS les cas orphelins d'un coup (levier inconnu ET script absent) au lieu
d'aborter au premier. `pnpm test:falsify` tourne de bout en bout (1693 s, 115 garanties) et a SURFACÉ
un 3e CASE périmé que l'abort masquait : **GATE** ("les actions gatées sont réellement bloquées") reste
vert sous `gate-always-allow` -> retiré par Y2-RÉEL (**97dbc53**, décision Matteo 19/08 : plus de gate
humain sur les outils, le gate défère au classifieur auto ; seul blocage survivant = garde catastrophe).
GATE `remplaceePar: POSTE-SHELL-GARDE`, tracé `docs/SUCCESSIONS.md`. Après ce 3e retrait : 114 garanties,
toutes falsifiables (déduit du run complet : GATE était le seul NON FALSIFIABLE). Détail :
`docs/mesures/microlot-falsify/`.

**LOT 5 (recettes apprises) 07/09, PR (a)** : un agent consigne une tâche réussie en RECETTE pour la
REJOUER au lieu de re-raisonner. `poste/recettes.mjs` : stockage `WORKSPACE/poste-recettes/<slug>.json`
(écrit par le superviseur seul), naissance depuis le journal (séquence contiguë de gestes ok du slug,
plafond nb_gestes||12), args en GABARITS dérivés du verbe (jamais les valeurs du jour). Outils
`poste_recette_consigner {tache, declencheurs[], nb_gestes?}` + `poste_recette_lire {id}` (OUTILS_POSTE
17->19) ; `poste_capacites` rend la liste. Section "RECETTES DE CET AGENT" dans la carte, injectée au
montage ET par capacites (même fonction pure `recettesPourCarte`, actives+outils montés seulement).
G8 (naissance seulement d'une séquence entièrement ok ; refus explicite sur échec/vide/plafond 30 ;
levier `recette-nait-dun-echec`, vu rouge) + G9 (carte ne surface jamais froide/douteuse/indisponible ;
levier `recette-froide-surfacee`, vu rouge). Fondation G10' : `lireRecettes` défensif (fichier cassé ->
[] + invalide, pas de plantage). Mesure sur le journal RÉEL du 07/09 (jarvis, 8 gestes ok) : recette
gabarisée + carte rendue, `docs/mesures/lot5/`. Seuils Matteo : 30 max/agent, 10 carte, froide 30j,
douteuse 2 échecs.

**LOT 5 PR (b) 07/09** : cycle de vie. Réserve mesurée intégrée (ma propre mesure PR (a) montrait
que la séquence contiguë par défaut avalait une tâche précédente + un doublon) : `poste_recette_consigner`
dit "donne nb_gestes = le nombre de gestes de CETTE tâche" et sa réponse rend la LISTE des gestes retenus
(pas de détection auto de frontière, refusée par Matteo). `poste_recette_rejouee {id, ok}` : compteurs
(2 échecs -> douteuse, froide rejouée ok -> active). Refroidissement au montage (superviseur, 30j sans
rejeu -> froide, rien supprimé). G10 reformulé + MESURÉ code-side (`ecrireRecettes` = superviseur seul,
3 sites ; aucun verbe agent ; Write général non path-restreint sous auto Y2-réel -> l'agent POURRAIT
écrire à la main, test live -> recette Matteo). G10' falsifiable (`recette-fichier-altere-charge` : fichier
altéré/outil inconnu -> indisponible avec raison, jamais chargé en silence ; vu rouge). OUTILS_POSTE
19->20 (+poste_recette_rejouee). `RECETTE-poste-lot5.md` (3 gestes). Conception §8.5.

**LOT 5c (le rejeu se déclare) 07/09** : livré (worktree lot5c). Recette Matteo (rejeu OK mais
`rejouee` resté à 0 : l'agent avait rejoué SANS appeler `poste_recette_rejouee`) -> compteurs faux +
refroidissement d'une recette utilisée à 30j. `formaterSectionRecettes` affiche l'ID `[<id>]` + une
consigne en tête ("après un rejeu, appelle poste_recette_rejouee {id, ok}, sinon elle refroidira") ;
descriptions `poste_recette_lire` <-> `poste_recette_rejouee` alignées (l'une renvoie à l'autre) ;
PAS de détection auto (décision Matteo : le geste explicite est la seule source honnête, règle 13).
Garantie POSTE-RECETTE-SECTION : levier `recette-section-sans-id` retire l'id -> l'agent ne peut plus
nommer la recette à compter, vu rouge. Conception §8.6.

**LOT 3bis (jeton + Chrome Windows + journal à la connexion) 07/09** : FAIT (#150, merge 56175b2).
Jeton d'extension (lu de WORKSPACE/poste-nav/extension-token, passé en env, redacté ; absent -> G6) ;
`--executable-path` Chrome Windows (le relais `--extension` ouvre lui-même le navigateur ; sans ce
chemin il prend le Chrome local, pas celui de Matteo) ; Actions machine = le disque DÈS LA CONNEXION
(poste.journal réémis à chaque connexion, garantie POSTE-SURFACE-CONNEXION, levier
`poste-journal-connexion-coupee`). Preuve live dans le vrai Chrome Windows de Matteo (relais
`ws://127.0.0.1`, extension attachée, browser_tabs OK). Conception §7.7.

S5c clic-focus MESURÉ 07/09 18h33 (bureau libre, `s5c-pixel.py`) : pixel = clic + frappe, les deux
passent (focus 853214->4262156, contrôle relu == marqueur). La voie ciblée marche même bureau
sécurisé actif ; le pixel exige un bureau libre (SendInput ne traverse pas un secure desktop).

**LOT 6 (ergonomie d'usage réel) 07/09, ordre 2026-09-07-2155** : 4 frictions remontées par 3h
d'usage réel du 07/09, aucune capacité nouvelle.
- **P1 borne `poste_nav_lire`** - FAIT (#152, merge c8840a7). Un instantané pouvait faire ~80 000
  caractères d'un coup (cas réel LinkedIn 07/09, transcript jarvis) ; le Playwright MCP ne borne pas
  le texte rendu (son `_enforceOutputBudget` ne borne que les fichiers disque, coreBundle.js:65612).
  `bornerSnapshotNav` borne à 20000 (= plafond `poste_fenetre_texte`, cohérence), dépassable par
  `max_chars`, troncature EXPLICITE. Justification réelle mesurée : sans borne le harnais Claude Code
  tronquait déjà vers un fichier SANS refs -> coût en TOURS et refs perdues (Grep du repli 18:33Z,
  trois Read à offsets 18:45Z), pas en contexte brûlé. Garantie G11 (levier `poste-nav-borne-muette`).
- **P2 fermeture de l'onglet Welcome** - FAIT (#154, merge 80c97db). Le relais `--extension` ouvre
  `connect.html` et l'onglet reste après attachement. `indexOngletConnect` le cible (jamais un onglet
  http de Matteo) ; fermeture JOURNALISÉE comme geste SYSTÈME (slug "systeme", G2 intention+résultat,
  invariant "pas de trace -> pas de geste" - réserve Jarvis). Garanties G12 (ciblage, levier
  `poste-nav-onglet-connect-au-hasard`) + G12b (journalisation, levier `poste-menage-non-journalise`).
- **P3 carte périmée après restart moteur** - FAIT (#153, merge 33e519d). Diagnostic (transcript
  jarvis) : cas (b), l'agent a répondu de MÉMOIRE sur la carte de midi (palier navigateur figé au
  montage) sans rappeler `poste_capacites`, erreur PESSIMISTE. Mesuré au passage (sonde) : le SDK
  0.3.215 ré-applique bien l'append au resume (cas (a) écarté). Correctif : en mode prompt, les lignes
  de paliers DÉFÈRENT à `poste_capacites` au lieu de figer le live, dans les deux sens. Garantie G13
  (levier `carte-prompt-live-fige`).
- **P4 fusion intention+résultat à l'affichage** - EN COURS (#155, en attente merge). Une ligne par
  geste, fusion CÔTE MOTEUR (`fusionnerLignesEcran` dans `lireJournalPourEcran`), ndjson intouché (G2),
  appariement CHRONOLOGIQUE FIFO pas groupby (deux gestes identiques -> deux lignes, piège Jarvis),
  geste sans résultat visible "en-cours". Garantie G14 (levier `poste-fusion-perd-en-cours`).
  Verify-web : oracle PASS sur la capture peuplée.

**DETTE ouverte du LOT 6 (chaque item cite sa mesure, règle 13)** :
- **Signature de capacités pour couvrir ÉVEIL / RESTART moteur** - OUVERT. Le patron C2b (réinjection
  au réveil) ne couvre que l'ANNUAIRE et seulement une transition sommeil->réveil ; un agent ÉVEILLÉ au
  restart n'est informé d'aucun changement de capacités (portée dite explicitement supervisor:2924-2929).
  Étendre le déclencheur avec une signature de capacités (connecteurs + états paliers + recettes)
  couvrirait le cas. Décision Jarvis 07/09 : pas de mécanisme neuf ce soir, dette listée. C'est la
  direction (2) du P3, laissée en attente parce que le P3 direction (1) tue déjà l'incident concret.
- **Plancher `max_chars` du P1** - OUVERT. `z.number()` accepte `max_chars: 0` ou négatif -> maxChars=0
  n'est pas `undefined`, donc le défaut ne s'applique pas : coupe à 0, texte vide, MAIS `tronque:true` +
  `longueur_totale` restent corrects (dégradation HONNÊTE, la garantie tient). Un plancher `Math.max(1,
  ...)` serait propre au prochain toucher de `geste.mjs`. Relevé Jarvis sur #152, non bloquant.
- **Dépendance de G13 à écrire en commentaire** - OUVERT. G13 (la carte du prompt défère le live) ne
  tient que parce que les outils poste sont montés INCONDITIONNELLEMENT (`creerServeurPoste` appelé sans
  condition, agent-child:440, `OUTILS_POSTE` statique) : si un jour on ne montait `poste_nav_*` que
  palier branché, la carte du prompt citerait un outil absent et G13 deviendrait un mensonge. Une ligne
  de commentaire liant G13 à ce fait. Relevé Jarvis sur #153.

**DÉFAUTS MESURÉS EN HÉBERGÉ (09/09, recette du poste par Jarvis) - LES TROIS CORRIGÉS, PR #165 NON
MERGÉE, TÉMOIN LIVE DE D2 EN ATTENTE DE DÉPLOIEMENT** : trois frictions relevées pendant un run RÉEL
d'un agent hébergé le 09/09 (mesure Jarvis), diagnostiquées puis corrigées par Claudette le 09/09
(ordre `2026-09-09-1455`, diagnostic validé par Jarvis avant tout fix).

- **D1 - `poste_capture` cassé pour un agent hébergé** - CORRIGÉ (commit `f571a66`). Cause racine
  mesurée : le bloc image partait dans la forme de l'**API Messages** d'Anthropic
  (`source:{type:"base64", media_type, data}`) au lieu de celle de **MCP** (`data` + `mimeType` à
  plat). `ContentBlockSchema` étant une `z.union`, un bloc qui ne satisfait aucun membre rend
  `invalid_union` - l'erreur exacte relevée. Rejouée à l'identique (même code, même `path`) par le
  vecteur `sidecar/test-poste-capture.mjs`.
  - **Correction au relevé initial** : ce n'était PAS spécifique à l'hébergé. Tout client MCP qui
    valide un `CallToolResult` refuse ce bloc ; l'hébergé a simplement été le premier chemin à
    INVOQUER l'outil pour de vrai. Et la forme `data/mimeType` EST valide - c'est `source{}` qui ne
    l'est pas.
  - **Pourquoi ça n'avait jamais rougi** : `test-poste.mjs` vérifiait seulement que le NOM
    `poste_capture` figurait dans `OUTILS_POSTE`. L'outil n'était jamais invoqué, son résultat jamais
    validé : une surface qu'aucun vecteur ne chargeait, donc verte et muette. Le backend, lui, allait
    bien (`poste-journal.ndjson`, 09/09 11:40:40Z, `verbe:"capture" ok:true`).
  - Vecteur qui CHARGE la surface : invoque le handler et valide contre le vrai schéma du SDK MCP,
    avec contrôle positif en premier. Falsifié par `capture-forme-messages` (cas POSTE-CAPTURE-FORME).

- **D2 - envoi photo SORTANTE non branché** - CORRIGÉ (commit `f470959`). Ce n'était pas un fil
  débranché mais une capacité absente sur TROIS étages : (1) aucun producteur - le magasin d'images
  n'avait qu'un producteur, le connecteur ENTRANT, donc un agent ne pouvait pas y déposer d'image ;
  (2) aucun consommateur - `deliverOut` ne lisait ni `attachments` ni `image`, envoyait le texte seul,
  puis traçait `"sent"` et ackait le bus ; (3) aucun transport - `TelegramApi` n'avait ni `sendPhoto`
  ni multipart, son transport fichier étant en TÉLÉCHARGEMENT seul.
  - **La garantie posée n'est pas « la photo part »** mais « le système n'enregistre jamais un succès
    pour une livraison partielle ». Mesure du défaut : enveloppe `01870b2d-842d-44ef-a986-4af6cc29cf08`
    (09/09 11:45:21Z) tracée `status:"sent"`, `telegram_message_id:177`, photo jamais reçue. Une photo
    perdue est un incident ; une photo perdue qui se trace « sent » est un incident que plus personne
    ne vient chercher.
  - **REF DU MAGASIN, PAS CHEMIN DE FICHIER** (décision Jarvis 09/09) : accepter un `path` fourni par
    un agent aurait été lui donner une primitive de lecture de fichier arbitraire vers un chat
    Telegram, donc d'exfiltration. La forme `attachments[{path}]` est refusée EXPLICITEMENT et le
    refus NOMME la forme à utiliser.
  - Étages câblés : le superviseur pose une capture réussie au magasin et rend sa `ref` ;
    `poste_capture` surface la ref ET le geste pour s'en servir ; `sendPhoto` en multipart (plafond
    10 Mo vérifié AVANT le réseau, doc officielle Telegram) ; `deliverOut` résout AVANT de tracer
    l'intention. Falsifié par `photo-sortante-muette` (cas PHOTO-SORTANTE).
  - **NON MESURÉ - ce qui reste dû** : le chemin complet capture -> ref -> photo reçue n'est prouvé
    qu'étage par étage. Le témoin de bout en bout est une VRAIE photo reçue sur Telegram, exigé par
    Jarvis, et il demande un déploiement (go Matteo). Tant qu'il n'est pas produit, D2 est corrigé
    **en code**, pas vérifié en vigueur.

- **D3 - le type de message bus `order` exige un `titre` non documenté** - CORRIGÉ (commit `c84720a`).
  Écart de contrat, pas bug, sur deux plans. (1) `bus_publish` expose `order` dans son enum mais son
  `payload` n'était décrit que pour `info` : le contrat de `order` n'était écrit nulle part côté
  appelant. (2) L'erreur disait « titre manquant » alors que le champ s'appelle `title` - un appelant
  qui la lisait au pied de la lettre ajoutait `titre` et échouait une seconde fois sans rien
  apprendre. Le repli de Jarvis sur le type `info` était le bon geste.
  - `title` RESTE requis (décision Jarvis) : il alimente `genererOrderId`, donc un ordre sans titre
    n'a pas d'identité. On corrige le message et la documentation, jamais la règle.
  - Vecteur : `test-porte-dispatch.mjs` exerce le refus par la VRAIE porte RPC et exige que le
    message nomme `title`.

## 0. Migration hébergement visible (2026-08-19) — reprise active

> Projet réactivé le 2026-08-19 : héberger Jarvis + Claudette DANS Berlioz, visibles/pilotables
> par Matteo. Briques 1 (app Tauri visible) et 2 (agents pleine capacité, vault monté+validé,
> connecteurs claude.ai) LIVRÉES et vérifiées ce soir. Test live en cours a fait surgir les
> items ci-dessous.

- **Incident GUI blanche "asset not found: index.html" (2026-08-21) - cause = artefacts de build CORROMPUS, fix = `cargo clean` COMPLET** - FAIT. Récurrence à empêcher.
  - Symptôme : la GUI release embarquée (fenêtre Roster) rendait une page blanche portant le texte net "asset not found: index.html", app inutilisable. Confirmé par capture Windows (pas juste "process up").
  - Fausses pistes écartées PAR MESURE : ce n'était PAS un embed stale (le binaire embarquait bien la clé index.html + les assets hashés courants), PAS un bug de version tauri (2.11.5 est la dernière, set de versions stable depuis avant le 31/07), PAS la config (stock : frontendDist ../dist, base vite par défaut, csp null). Le symptôme resolver - clé STOCKÉE `/index.html` (avec slash de tête) vs lookup runtime `index.html` (sans slash) -> 404 - était une MANIFESTATION de la corruption, pas la cause.
  - Cause racine : artefacts de build corrompus. Le déploiement du 2026-08-20 22:33 a été coupé en plein "Compiling berlioz" (log tronqué, jamais fini) -> objets / .rlib incrémentaux corrompus dans `target/`. Les rebuilds suivants (07:18, puis `cargo clean -p berlioz` du 21/08 09:19) ont HÉRITÉ de la corruption, parce que `cargo clean -p berlioz` ne nettoie QUE la crate berlioz, PAS les crates de dépendances (tauri / wry / webkit-sys) où vivait la corruption.
  - Fix : `cargo clean` COMPLET (sans `-p`) puis `pnpm tauri build --no-bundle` -> régénère tout l'arbre (tauri/wry inclus) -> réparé. Gate runtime VERT (la fenêtre affiche l'UI, "asset not found" disparu, discrimination fantôme confirmée). Script : `scripts/deploy-fullclean-rebuild.sh`.
  - Prévention (pour ne pas répéter) : (1) ne pas interrompre un `pnpm tauri build` en plein "Compiling" (Ctrl-C / kill / OOM pendant la compilation Rust) : ça laisse des artefacts corrompus ; (2) après tout build interrompu, faire un `cargo clean` COMPLET avant le suivant - `cargo clean -p <crate>` ne suffit PAS si la corruption est dans les dépendances ; (3) garder le GATE RUNTIME dans le protocole de déploiement (capture confirmant que la fenêtre REND l'app, pas juste "process up" / mtime binaire) : c'est lui qui a attrapé le faux "réparé" du rebuild `-p berlioz`.
- **Résilience du moteur après mort (OOM/crash)** - SURFACING LIVRÉ 22/08 (prévention OOM reste ouverte). Mesuré le 19/08 : quand le
  supervisor meurt en cours de session, `agentHost.request()` throw "agent-host non demarre" et
  rien ne rappelle `agentHost.start()` (appelé seulement au montage, useRoster.ts:573). Le bouton
  "relancer un agent" et la création de canal deviennent inertes. Fix retenu (option b, décision
  Jarvis/Matteo 19/08) : action explicite "redémarrer le moteur" dans l'UI (ConnectingState)
  câblée sur `agentHost.start()` (déjà idempotent, `starting` remis à null sur `host.down`). Pas
  de respawn auto silencieux (risque de boucle sur cause persistante).
  - **Volet SURFACING livré (ce lot, 22/08 - audit "affichage conversations", C6).** Le mécanisme
    de relance existait (restartHost + bouton "Redémarrer le moteur" dans ConnectingState), mais il
    était INATTEIGNABLE sur une mort EN cours de session : la garde d'affichage était
    `state.phase !== "ready"` seule (RosterWindow.tsx:122), or `phase` ne passe "ready" qu'une fois
    (useRoster.ts:290) et n'est jamais remis non-ready ; `host.down` (useRoster.ts:453-483) remet
    chaque agent à "stopped" sans toucher `phase`. Le fil restait donc affiché avec tous les agents
    faussement "arrêtés", le bouton hors d'atteinte - le mensonge exact que useRoster.ts:1-7 dit
    interdire. Fix : garde élargie à `hostDown` (RosterWindow.tsx,
    `moteurMort = !!state.hostDown && !uiSabotaged("moteur-mort-session-muet")`) + cadre distinct
    mort-en-session vs boot dans ConnectingState (states.tsx, prop `enSession` -> titre "Le moteur
    s'est arrêté" et `data-contexte="session"`, raison moteur mot-pour-mot conservée). Décisions
    Matteo 22/08 : (a) garde élargie, (b) reprise = bouton manuel (pas d'auto-reconnect, il n'existe
    pas d'event `host.recovered` ; retour au fil via restartHost -> `supervisor.ready` qui remet
    `hostDown` à null, useRoster.ts:305), (c) copie distincte, (d) takeover plein.
  - **Falsification règle 9** : levier `moteur-mort-session-muet` (uiSabotage.ts) + vecteur
    `verify/moteur-mort-session.verif.mjs` (vrai host.down par coupure du dev-bridge, zéro mock,
    S0/S1/S2). Mesure : VERT sans levier, ROUGE sur S2 avec levier (garde vue mordre) ; le run sans
    levier est le contrôle positif du run avec levier (même déclencheur, seul le levier change).
    tsc + build verts. Régression visuelle : 3 baselines déjà rouges sur 8d6b8e7
    (canaux-vide / vue-mobile / accueil-arbitrages, dérive machine préexistante - PROUVÉE par rejeu
    des mêmes specs sur le code stashé), zéro régression introduite par ce lot ; NON repeintes (hors
    périmètre, refus de `--update-snapshots` sur des baselines périmées). Boot inchangé (déjà couvert,
    berlioz-surfaces capture 16-moteur-injoignable). Oracle vision : pass (0.97).
  - Reste OUVERT sous cet item : la PRÉVENTION OOM (voir item dédié plus bas) ; le TEST LIVE du
    visuel exact sur la prod (à faire avec Jarvis après merge).
- **Deux faux-verts d'affichage (D5 modèle + quota amorce)** - LIVRÉ 22/08 (Lot 2 chantier "affichage
  conversations", base 06e54e9). L'interface affirmait deux choses fausses ; "l'interface ne ment jamais".
  - **D5 - modèle réel vs écho.** La barre d'état (StatusBar.tsx:53) et le rappel de session des
    réglages (AgentSettings.tsx:388) montraient `observed.model` = l'ÉCHO de la requête (system/init.model,
    state.mjs:206), présenté comme le modèle monté. Le RÉEL = `observed.model_usage.primary` (clés de
    result.modelUsage, state.mjs:391-397), déjà utilisé par la Conformité (supervisor.mjs:1785). Fix :
    les deux surfaces lisent `model_usage.primary`, repli NonMesure tant qu'aucun tour (turn-requiring),
    jamais l'écho ni le configuré comme réel ; AgentSettings n'affiche "Session en cours sur X" que si
    le réel diffère du configuré (substitution silencieuse).
  - **Quota/amorce - valeur instable affichée comme mesurée.** Une fenêtre issue de l'amorçage
    (`usage_EXPERIMENTAL`, API SDK instable ; quota.mjs:159-170, `amorce:true`) était rendue par
    JaugeQuota comme un % mesuré, sa provenance `amorce` type-invisible (agentHost.ts retenues[]) et non
    lue. Fix : `amorce` déclaré au type retenues[] (agentHost.ts) et au type Retenue de JaugeQuota,
    rendu NON-MESURÉ (hachure + titre "amorçage") au lieu d'un % ; fenetres-quota.mjs exclut les
    fenêtres amorce du comparatif "plus contraignante" (une vraie mesure prime toujours). Commentaire
    porteur quota.mjs:122-135 REQUALIFIÉ (règle 13) : l'amorçage peut amorcer une fenêtre, rendue non
    mesurée, jamais un % - "n'est jamais affichée comme mesurée" redevient vrai. Décision Matteo 22/08 :
    Option A (garder la fenêtre, marquée non-mesurée, provenance préservée), NonMesure sans nouveau libellé.
  - **Falsification règle 9** : leviers `barre-modele-echo` + `quota-amorce-affichee-mesuree`
    (uiSabotage.ts) + doublure dédiée `verify/child-faux-verts.mjs` (émet system/init.model=ÉCHO +
    result.modelUsage={clé réelle} + une fenêtre mesurée + une amorcée) + vecteur
    `verify/faux-verts-modele-quota.verif.mjs`. Mesure : VERT sans levier ; `barre-modele-echo` ->
    D5 ROUGE (barre + réglages), quota vert (contrôle positif) ; `quota-amorce-affichee-mesuree` ->
    quota ROUGE, D5 vert. tsc + build verts. Régression visuelle : mêmes 3 baselines préexistantes
    rouges (canaux/vue-mobile/accueil-arbitrages), zéro régression introduite (le code amorce est
    inatteignable quand quota=null -> JaugeQuota:65 early-return, StatusBar non rendu sur l'accueil) ;
    non repeintes. Oracle vision : pass (0.98). TEST LIVE au déploiement groupé : quota amorce
    actif/dormant (usage_EXPERIMENTAL renvoie-t-il rate_limits.utilization ?) + D5 substitution réelle.
    Le volet QUOTA de ce test live est SUPERSÉDÉ le 06/09 (le chemin quota rate_limit_event + amorce est
    remplacé par l'endpoint usage OAuth, item ci-dessous) ; le volet D5 reste valide.
- **Quota barre haute = endpoint usage OAuth, deux jauges exactes** - LIVRÉ 06/09 (branche
  `feat/berlioz-quota-endpoint-usage`). REMPLACE le chemin quota du 22/08 (rate_limit_event + amorce
  `usage_EXPERIMENTAL`), qui affichait TROIS jauges hachurées sans aucun %. Mesure Jarvis 06/09 18h35
  (moteur vivant PID 116915, `quota.get`) : `five_hour` `utilization` ABSENT (rate_limit_event =
  statut + reset seuls) ; `seven_day` 52 % issu de l'amorçage donc `amorce:true` donc hachuré par
  conception ; `nimbus_quill` (compartiment expérimental opaque d'Anthropic) à 0 % remonté par
  l'amorçage → 3e jauge via `horizonDe()`.
  - **Source UNIQUE** : `GET https://api.anthropic.com/api/oauth/usage` (l'endpoint que Claude Code
    interroge pour `/usage`), header `anthropic-beta: oauth-2025-04-20`, jeton
    `claudeAiOauth.accessToken` lu dans `~/.claude/.credentials.json` à CHAQUE appel (Claude Code le
    renouvelle, Berlioz ne rafraîchit rien). Réponse 18h35 : session **93 %**, weekly_all **58 %**,
    weekly_scoped **80 %** (Fable). Décision Matteo (cadrage 4 questions) : jauge Semaine =
    `weekly_all` (tous modèles, PAS la plus contraignante - revient sur la règle du 26/07), limite
    par modèle (`weekly_scoped`) au SURVOL seulement ; poll 60 s + fin de tour ; heure de reset à
    côté du %.
  - **Mesure PULL côté moteur** (`observability/usage-oauth.mjs`) : parseur PUR (liste blanche par
    `kind` sur `limits[]` : session → 5 h, weekly_all → semaine, weekly_scoped → survol) + IO (jeton
    jamais logué, émis dans un événement, ni exposé au front) + store de dégradation. Poll `.unref()`
    60 s + appel en fin de tour (handler `idle`) dans supervisor ; `quota.observed` au changement ;
    `quota.get` inchangé (QuotaView, exactement 2 retenues à libellés fixes). Front : JaugeQuota deux
    jauges vermillon + % + « reset 20h10 » (ou « reset mar. 08h00 »), survol = heure de mesure +
    limite par modèle.
  - **RETRAITS** : `amorcerQuota` (agent-child), `rate_limit_event → affichage` (supervisor ; le
    drapeau santé « rate-limit » par agent de state.mjs reste, il dit autre chose), `quota.mjs`,
    `plusContraignantes`/`horizonDe` (`src/lib/fenetres-quota.mjs` + `.d.mts`), leviers
    `quota-invente`/`quota-amorce-prime` (sabotage.mjs) + `quota-amorce-affichee-mesuree`
    (uiSabotage.ts). Vecteurs `quota-contraignant.verif.mjs` (+ décor `quota-child.mjs`,
    `quota-fenetres-decor.mjs`) SUPPRIMÉS (testaient « plus contraignante », obsolète) ; volet quota
    de `faux-verts-modele-quota.verif.mjs` retiré, D5 conservé.
  - **DÉGRADATION** : échec réseau/format → dernière valeur conservée avec son âge ; > 5 min sans
    mesure fraîche → hachures ; 401/403 persistant (≥ 2 consécutifs) → sans-objet. Jamais un 0 par
    défaut, jamais un chiffre inventé.
  - **DETTE : endpoint interne NON DOCUMENTÉ**, peut changer sans préavis. TÉMOIN DE RUPTURE
    explicite : `HTTP ≠ 200` ou `limits` absent → le parseur jette → dégradation (dernière valeur
    puis hachures), jamais un chiffre faux. Couvert par `test-quota-usage.mjs` (assertion « réponse
    sans limits[] → jette »).
  - **Falsification règle 9** : levier `quota-liste-blanche-off` (sabotage.mjs) + `test-quota-usage.mjs`
    (`test:quota`). Mesure 06/09 : `node sidecar/test-quota-usage.mjs` VERT (exit 0) ;
    `ROSTER_SABOTAGE=quota-liste-blanche-off` → 2 FAIL sur les assertions Semaine (le compartiment
    opaque à 99 % déborde dans la jauge), exit 1. `test-donnees-observables` VERT (A12 « afficher, ne
    pas décider » couvre désormais usage-oauth.mjs, EXEMPTES vidé - le seul tri du parseur porte sur
    `percent`, pas `utilisation`).
- **Contexte global vrai (jauge = getContextUsage, source unique)** - LIVRÉ 25/08 (Lot 3 chantier
  "affichage conversations", base 8bf2328). La jauge de contexte lisait l'occupation approchée du
  DERNIER TOUR (input+cache, dérivée dans state.mjs), qui sous-estime le remplissage réel. Elle lit
  désormais le CUMUL réel rendu par `getContextUsage()`, en source unique.
  - **La mesure qui justifie le lot (règle 13)** : `getContextUsage()` est exposé par le SDK installé
    (`@anthropic-ai/claude-agent-sdk@0.3.215`, `interface Query`, `sdk.d.ts:2403` ->
    `SDKControlGetContextUsageResponse` `sdk.d.ts:3028` : totalTokens/maxTokens/percentage +
    categories/mcpTools/memoryFiles/gridRows). C'est une méthode PULL, branchée sur le patron IPC
    déjà en place pour `mcpServerStatus()` (`agent-child.mjs:746`) et l'amorce quota (`727/735`).
  - **Fix.** (a) `mesurerContexte(stream)` (agent-child.mjs) appelle `stream.getContextUsage()` et
    émet `{type:"contexte-usage", payload, session_id}`, appelé à CHAQUE fin de tour (SDKResultMessage) :
    le contexte grossit chaque tour, contrairement à mcpServerStatus qui se stabilise et à l'amorce
    one-shot. (b) Branche `contexte-usage` (supervisor.mjs) avec la MÊME garde d'identité de session
    que mcp-etat (une mesure d'une session révolue est jetée -> `agent.contexte-mesure-perimee`). (c)
    `appliquerContexteUsage(st, payload)` (state.mjs, pure/testable comme appliquerAmorceQuota) pose
    `st.context = {total_tokens, window:maxTokens, percent:percentage, source:"mesure", usage_detail:payload}` ;
    la dérivation dernier-tour (ancien state.mjs) est RETIRÉE. (d) StatusBar.tsx lit `ctx.percent`
    (barre) + `ctx.total_tokens`/`ctx.window` (texte), gate sur `source==="mesure"` ; arrêté ->
    "conservé", stream absent -> NonMesure, jamais un chiffre fabriqué. (e) `usage_detail` = payload
    ENTIER surfacé (type `ContexteUsageDetail`, agentHost.ts) pour que le panneau /context (Lot 4)
    n'ajoute que l'UI. (f) `contextRatio` (format.ts) RETIRÉ (orphelin, règle 13) : le pourcentage
    vient du CLI, plus aucun ratio dérivé à l'écran.
  - **Falsification règle 9** : deux leviers. `contexte-proxy-dernier-tour` (nouveau) restaure la
    dérivation dernier-tour ET fait taire appliquerContexteUsage -> la jauge retombe sur l'occupation
    d'un tour (source "derive") ; `obs-fake-context` (REPOINTÉ vers appliquerContexteUsage, l'ancien
    site dérivé n'existe plus) fabrique un % sur payload vide. Vecteurs : `test-observabilite.mjs`
    O5b/O6 (honnête vert) ; `test-falsification.mjs` OBS-CTX-VRAI + OBS-CTX. Mesure : test-observabilite
    VERT sans levier, ROUGE sous chaque levier (exit 1) ; test:falsify = 92/93 FALSIFIABLES, mes deux
    vecteurs FALSIFIABLES (la seule NON-FALSIFIABLE, `[GATE]`/gate-always-allow, est préexistante et
    hors périmètre - aucun fichier gate/approbation dans mon diff). test:sec VERT (exit 0), tsc + build
    VERTS.
  - **Régression visuelle** : aucune baseline ne capture la barre avec un contexte MESURÉ (les
    baselines sont des panneaux sans session), donc zéro baseline affectée par ce lot ; RIEN régénéré.
    Run coordonné (VITE_BRIDGE_PORT) : 14 passed / 2 failed = `canaux-vide` + `accueil-arbitrages`,
    2 des 3 baselines périmées ABANDONNÉES (décision Matteo 25/08), dérive machine préexistante (la 3e,
    vue-mobile, passe ce run) ; mon diff ne touche aucun de ces panneaux. Tous les panneaux montrant la
    barre passent. Oracle vision (barre active + arrêtée, `fenetre-agent-actif.png` /
    `fenetre-agent-arrete.png`) : pass (0.97) - actif sans getContextUsage (mock) -> "Contexte" NonMesure
    (hachure, jamais un % fabriqué), arrêté -> "conservé".
  - **Reste au TEST LIVE (déploiement groupé)** : la jauge MESURÉE (barre de remplissage) n'est pas
    exercée headless (le mock n'expose pas getContextUsage) -> à valider sur session réelle sous auth
    abonnement. Et à confirmer (non établi statiquement, règle 13) : que `percentage` du SDK porte sur
    `maxTokens` et non `rawMaxTokens` (le texte affiche total/maxTokens ; la barre lit percentage).
- **Détail du contexte au clic (panneau /context)** - LIVRÉ 25/08 (Lot 4 chantier "affichage
  conversations", base e2da3f2). Un clic sur la jauge de contexte ouvre un panneau de répartition
  façon /context. Principe verrouillé : essentiel-visible (la jauge reste) / détail-au-clic.
  - **Données, toutes DÉJÀ mesurées (aucune nouvelle mesure sauf la durée).** Répartition depuis
    `st.context.usage_detail` (getContextUsage, Lot 3) : categories[]/mcpTools[]/memoryFiles[]. Résumé
    tokens/coût/tours depuis `st.usage` (déjà accumulé aux result, déjà affiché Accueil.tsx:814).
    SEULE addition backend : `st.usage.duration_ms` accumulé au result (state.mjs, même site que
    `turns` ; `SDKResultSuccess.duration_ms` sdk.d.ts:4216). **usage_EXPERIMENTAL écarté** (décision
    revue avec Jarvis) : il aurait dupliqué tokens/coût en une 2e source divergente de Accueil:814, et
    ne porte même pas `num_turns`.
  - **Sélecteur PUR** `src/lib/contexte-detail.mjs` (+ `.d.mts`, patron chat-inbound/arbitrage) :
    `repartitionContexte(context, {sabote})` -> {categories, mcpTools, memoryFiles} | null (NonMesure)
    et `resumeUsage(usage)` -> résumé | null (tant qu'aucun tour). Panneau `ContexteDetail.tsx` en
    popover au-dessus de la barre, ouvert au clic sur la jauge (`data-action="contexte-detail"`),
    refermé à Échap / clic hors / jauge non mesurée. gridRows[][] non affiché (plus tard si Matteo
    veut la grille exacte).
  - **Falsification règle 9** : levier `contexte-detail-invente` (uiSabotage.ts) INJECTÉ dans le
    sélecteur (uiSabotage est localStorage-only donc inerte en node) -> quand usage_detail est null, le
    sélecteur fabrique une répartition au lieu de rendre NonMesure. Vecteur UNITAIRE
    `src/lib/contexte-detail.test.mjs` (node --test, dans test:unit) : mesuré -> lignes ; vide -> null ;
    sous levier -> fabriqué (le test exige que honnête != saboté ET que honnête == null). VERT sans
    levier, ROUGE sous levier.
  - **Gate** (décision Matteo 25/08, Lots 4-7 sans verify-web) : tsc + vite build + test:sec + le
    vecteur unitaire, tous VERTS. Aucune régression visuelle, aucun oracle vision, aucune capture. Le
    contrôle d'affichage passe au TEST LIVE final de Matteo.
  - **Garde anti-scope-creep** : `st.usage` accumule des totaux par-requête (`+= num_turns/cost/
    duration`) ; aucun double-compte suspecté (accumulation par-requête cohérente, non mesurée sur une
    vraie session multi-tours). Rien à corriger dans ce lot.
- **États fins : Endormi distinct d'Arrêté + file d'attente / cold-start** - LIVRÉ 25/08 (Lot 5
  chantier "affichage conversations", base 639e0b4). Le moteur émettait déjà les events, l'écran les
  jetait : Endormi et Arrêté étaient indistinguables, la file d'attente au plafond invisible.
  - **Backend déjà en place (correction de ma re-validation, règle 13).** `agent.suspendu`
    (supervisor.mjs:186), `agent.reveille` (762), `agent.reveil-differe` (766) ET `agent.start-differe`
    (1854, mise en file au plafond MAX_AWAKE) sont TOUS émis depuis le lot C3 (cbe8cda), à 8bf2328 comme
    à 639e0b4. Ma re-validation Lot 3 avait dit "start-differe n'existe nulle part" - FAUX, grep tronqué
    avant la ligne 1854. Donc Lot 5 = pur front (câbler l'existant), aucun nouvel event moteur.
  - **Design : drapeaux d'affichage, PAS de nouvelle valeur STATUS.** Le vocabulaire STATUS
    (status-agent.mjs) reste source unique sous contrat d'exhaustivité (test-status-enum + le type
    `Record<AgentState,string>` de STATUS_LABEL dans AgentPane, verrou GARDÉ). J'ajoute à AgentStatus
    (agentHost.ts) `suspendu?: {raison}|null` (endormi) et `enFile?: {position}|null` (cold-start) ;
    `status` reste STOPPED, l'état fin est DÉRIVÉ.
  - **Câblage.** `agent.suspendu/reveille/reveil-differe/start-differe` ajoutés au type HostEvent
    (agentHost.ts) + cases reducer (useRoster.ts) via `appliquerLifecycle` (pur). Les drapeaux sont
    CONSERVÉS tant que l'agent reste stopped (ils expliquent POURQUOI il est stopped) et EFFACÉS dès
    qu'il redevient vivant (upsertAgent) OU sur host.down (moteur mort = arrêté, pas endormi - bon edge).
  - **Module pur** `src/lib/etat-agent.mjs` (+ .d.mts) : `appliquerLifecycle(agent, event)` +
    `statutAffiche(agent, {sabote})` -> {cle, libelle?}. `libelle` n'est rendu que pour les états FINS
    (Endormi / En file) ; pour un statut ordinaire, l'appelant retombe sur STATUS_LABEL (verrou
    d'exhaustivité conservé côté AgentPane). Rendu routé : AgentPane (libellé), liste Accueil
    (Accueil.tsx, avant la description), states.tsx (écran plein : titre + prose distincts endormi /
    en file / arrêté).
  - **Falsification règle 9** : levier `endormi-comme-arrete` (uiSabotage) INJECTÉ dans statutAffiche
    (uiSabotage localStorage-only, inerte en node) -> un endormi retombe sur son statut ordinaire
    (STOPPED -> "Arrêté" au rendu). Vecteur UNITAIRE `src/lib/etat-agent.test.mjs` (test:unit) : event
    -> appliquerLifecycle -> statutAffiche. suspendu -> "endormi" ; start-differe -> "en-file" ; sous
    levier -> "stopped" (la distinction est perdue). VERT sans levier, ROUGE sous levier.
  - **Gate** (Lots 4-7 sans verify-web) : tsc + vite build + test:sec + le vecteur unitaire, tous VERTS.
    NonMesure préservé : un drapeau périmé sur un agent vivant est ignoré (garde `=== STOPPED`).
- **Fil enrichi : réfléchit + durée du tour en direct + commandes bash** - LIVRÉ 25/08 (Lot 6
  chantier "affichage conversations", base d327171). Le fil (Conversation.tsx) montre maintenant, en
  bas, ce que l'agent fait EN DIRECT quand il travaille.
  - **Données déjà mesurées (aucun backend).** "réfléchit" = `observed.busy && current_tool===null`
    (busy = status==="working", publicView state.mjs:537). Commandes bash = `observed.shells.running`
    ({command, started_at}, state.mjs:543) - `shells` était exposé par le moteur mais ABSENT du type
    ObservedState : ajouté (agentHost.ts). Durée du tour = `at` du dernier message user.
  - **Garde ANTI FAUX-VERT sur la durée du tour (demande Jarvis).** Une durée gonflée est un
    faux-vert. `debutTourValide(messages)` rend le `at` du dernier message user, MAIS null si un
    assistant TERMINÉ le suit : le tour qu'il a déclenché est clos, un busy courant vient d'ailleurs
    (bus/agent-agent/cold-start, bulle au Lot 7) -> pas de durée périmée. Détection RÉELLE, couverte
    par un cas de test unitaire dédié.
  - **Sélecteur PUR** `src/lib/fil-enrichi.mjs` (+ .d.mts) : `activiteEnCours(observed, {sabote})` ->
    {busy, reflechit, outil, shells} et `debutTourValide(messages)`. Hook live `useMaintenant`
    (setInterval 1s via l'horloge épinglable -> déterministe en test). Composant `ActiviteEnCours`
    (bas du fil) : réfléchit / outil + durée du tour en direct, puis chaque commande bash + sa durée.
    RIEN si pas busy et aucun shell (NonMesure par l'absence). observed passé de AgentPane à
    Conversation. toolTrace existant conservé (le texte de la commande est le complément).
  - **Falsification règle 9** : levier `reflechit-ment` (uiSabotage) INJECTÉ dans activiteEnCours ->
    "réfléchit" affiché à tort (au repos ou pendant qu'un outil tourne). Vecteur unitaire
    `src/lib/fil-enrichi.test.mjs` (test:unit) : busy sans outil -> reflechit ; idle/outil -> non ;
    sous levier -> à tort (ROUGE). Plus les cas de `debutTourValide` (dont le stale -> null).
  - **Gate** (Lots 4-7 sans verify-web) : tsc + vite build + test:sec + le vecteur unitaire (85/85),
    tous VERTS.
- **Verbe `channel.rebind {connector, agent}`** - OUVERT. Aujourd'hui aucun verbe ne déplace un
  connecteur d'un agent à un autre (create/start/stop/info/pairing seulement). @Roster3Bot était
  lié à `dev`, rebindé vers `jarvis` à la main dans connector.json le 19/08 (dépannage). À
  outiller proprement : verbe supervisor + sélecteur d'agent dans le panneau canaux.
- **Prévention OOM** - OUVERT. La mort du moteur du 19/08 était un OOM (WSL 5.8Gi saturé par
  app+vite+cargo+supervisor+agent opus+brokers+2 terminaux). Le bouton "redémarrer" restaure mais
  ne PRÉVIENT pas. À cadrer : budget mémoire, limite de node concurrents, éventuel garde de charge.
- **Durabilité auto de l'app GUI (critère 6)** - OUVERT. Le sentinel headless (sans DISPLAY) ne
  peut pas relancer `pnpm tauri dev` (mesuré 22/07 + 31/07). Pour ce soir l'app est lancée détachée
  (setsid) mais sa relance auto au reboot n'est pas assurée. Chemin propre = autostart graphique
  côté Windows/WSLg au login. À concevoir avec Matteo.
- **Sécurité agent hébergé** - FAIT (19/08). Neutralisé dans la copie hébergée du CLAUDE.md de
  jarvis (surcouche MODE HÉBERGÉ) : aucun kill de process (trigger-d OFF pour toujours), pas
  d'auto-routine de démarrage, pas d'initiative autonome, comm par bus interne. Scope double-run,
  a/b/c non destructifs à réexaminer après cutover.
- **Connecteurs claude.ai montés en hébergé** - EN COURS (lot déploiement 19/08 soir). Test 2
  (Google Agenda) était ROUGE : `strictMcpConfig:true` coupait l'auto-fetch ambiant que
  l'allowlist devait filtrer (mesuré sdk.d.ts:5040 + 3 sondes ; un claudeai-proxy manuel échoue,
  auth compte non reproductible). Fix : lever strict pour les agents attribués, l'allowlist
  all-scopes tient l'isolation (falsifié : .mcp.json bidon bloqué tant que non-allowlisté).
- **Reranker qmd cassé en hébergé** - OUVERT (non bloquant). Le rerank qmd rend "Object is
  disposed" dans la session hébergée, contourné par rerank:false. À diagnostiquer (cycle de vie
  d'un objet qmd partagé entre instances concurrentes ?).

## 0-bis. Optimisation ressources 2026-08-20 — CHANTIER CLOS ✅

> Objectif atteint : Berlioz produit public tenant 10+ agents sur 6 Go WSL sans perte de fonctionnalité.
> **A/C/D/E/B tous FAITS + MESURÉS + FALSIFIÉS, mergés, déployés, ACTIFS sur le binaire release.**
> Décisions Matteo tenues : 1 SEUL écrivain vault (Jarvis, garanti PAR CONSTRUCTION via read-only),
> réveil autonome des suspendus, mutualisation gardant l'isolation, release pour users. Volet système
> (F) = Jarvis (sudo Matteo). Clôture live du 20/08 : app relancée sur le release, supervisor + qmd 9800
> + vault 9810 frais, orphelin qmd nettoyé.
>
> **Triptyque RAM/agent final (mesuré) : 471 Mo (Jarvis écrivain, garde son mcpvault) / 395 (lecteur type,
> -76,5 = effet D) / 328 (bare, plancher A+C+D).** Gains par levier : A -117, C -95, D -76,5/lecteur,
> E rend l'agent entier (~328 Mo bare) + réveil ~1,9 s (resume-chaud), B ~200 Mo/app (release+supervisor
> 261 vs stack dev ~465).

Leviers (tous clos) :
- [x] A. mcpvault invocation DIRECTE (pas `npx`/`npm exec`) - **-117 Mo/agent**. Bin stable
      `/home/matteo_linux/.nvm/.../mcpvault` 0.16, déclaration jarvis re-validée (empreinte).
- [x] B. Release build (front embarqué, plus de vite/esbuild/pnpm double) - **~200 Mo/app**. FIX du finding
      devUrl->frontendDist : `pnpm tauri build --no-bundle` (le `cargo build --release` seul gardait
      devUrl:1420 -> webview blanc). Binaire 18 Mo à `target/release/berlioz`, ACTIF (app relancée dessus).
- [x] C. qmd partagé HTTP daemon (`qmd mcp --http`) - **-95 Mo/agent**. Mergé #48 + déployé + ACTIF
      (daemon 9800, spawné après le verrou, kill au shutdown, dégradation gracieuse). Falsif verte
      (qmd-http-partage-absent -> C1/C3 rougissent).
- [x] D. mcpvault read-only partagé via **mcp-proxy** (multiplexeur stdio->HTTP) - **-76,5 Mo/lecteur**.
      Mergé #50 (sha e3561824) + déployé + ACTIF (daemon 9810). Écrivain unique (Jarvis) PAR CONSTRUCTION :
      serveur `--read-only` -> outils de mutation absents (11 vs 18) + mutation rejetée + 0 effet disque,
      PROUVÉ chaîne complète HTTP (StreamableHTTP -> mcp-proxy -> mcpvault) avec contrôle positif (20/08).
      Falsif verte : vault-partage-absent -> D1/D4 rougissent ; vault-partage-ecriture-ouverte -> le pilier
      rougit (test-vault-readonly). Prereq machine : `mcp-proxy` installé (comme qmd/mcpvault externes).
- [x] E. Suspension idle (stop SDK + respawn au réveil) - le multiplicateur >10 agents. Mergé #49 + ACTIF.
      Pilotée RAM (plancher 800Mo), idle-only, seuil 20min, dégradation gracieuse (refus clair, jamais OOM),
      réveil autonome dans deliverToAgent. **Mesuré : suspension rend ~328 Mo/agent (process parti),
      réveil ~1,9 s** (resume-chaud, synergie C : pas de cold-start). Falsif verte
      (suspension-ne-libere-rien / reveil-ne-reprend-pas rougissent).
- [ ] F. Système (Jarvis, sudo Matteo) : zram, swappiness 60->10-20, cgroup/budget par agent,
      autoMemoryReclaim (.wslconfig). HORS-CHANTIER, à Jarvis.
- [ ] Fusion agent-child dans supervisor (-92 Mo/agent) - ÉCARTÉ sauf besoin extrême (perd l'isolation
      crash par agent).

Volet PERF (audit 20/08, mesuré sur bridge jetable isolé) :
- FINDING : latences RPC ~0,5ms, fork ~280ms, 1er tour cold ~3,1s = négligeables/attendus. La
  CONCURRENCE active N'est PAS bornée par le CPU i3 : à N=3 tous répondent (~7s), l'AUTH/INIT est
  légèrement sérialisé (~5,4s vs 3s solo). Le "90s hang" NE s'est PAS reproduit -> transitoire, pas un
  mur (auto-corrigé, règle 13). FILE d'ordonnancement ÉCARTÉE (pas de rate-API mesuré, la génération scale).
- FINDING (20/08) : l'app NE respawn PAS le supervisor automatiquement (useRoster.ts:631, décision Q2
  délibérée anti-boucle). Restart = geste humain (bouton "Redémarrer le moteur" après host.down) OU
  relance complète de l'app. Pas de "watchdog" auto - assomption corrigée par la mesure.

Restes HORS-CHANTIER (non bloquants) :
- [ ] Modèle par agent - réglé par Matteo dans l'UI (agent.json existe déjà). RAYÉ du dev.
- [ ] Auth chaude/partagée - BASSE PRIORITÉ, mitigation pire-cas transitoire.
- [ ] t_init instrumenté - PR #51 ouverte (événement `agent.t-init` + `t_init_ms` dans agentStatus),
      en attente de vérif/merge. Rattrape le 90s s'il récidive.
- [ ] Cutover migration (consolidation arbre dev/prod) - voir Handoff cutover.
- [ ] Geste UI restant : Matteo relance l'agent Jarvis hébergé (tombé au crash supervisor du 20/08).

## 0-ter. STT vocal FR embarqué 2026-08-20 — CHANTIER CLÔTURÉ (livré + déployé + validé live)

> Objectif (go Matteo, ordre Jarvis 2026-08-20) : envoyer des VOCAUX aux agents Berlioz via
> Telegram et qu'ils les LISENT. Exigences dures : natif app, EXCELLENT français, 100%
> embarqué/offline (dispo dès le download, zéro cloud). Cible i3 ~6 Go CPU.

Décisions figées SUR MESURE (traces : `docs/DESIGN-STT-vocal-fr.md`, `docs/DESIGN-STT-async-pipeline.md`) :
- **Moteur** : whisper.cpp via `whisper-rs`, binaire natif autonome `berlioz-stt` (crate `stt/`)
  SPAWNÉ par le connecteur Node (le connecteur Telegram vit dans le sidecar Node, pas dans la
  coquille Rust ; la prod est Node headless). Chargement modèle À LA DEMANDE (mesuré 188 ms) ->
  0 RAM au repos.
- **Décodage** : `ogg` (démux) + `opus-rs` (décode DIRECT à 16 kHz) — **pur Rust**, pas de libopus
  C ni de rubato. CORRECTION mesurée : symphonia ne décode PAS l'Opus (doc + preuve empirique).
  Fidélité prouvée (falsif vs décode ffmpeg : transcripts ~identiques).
- **Modèle** : distil-fr dec8 q5_0 (617 Mo), CHOISI PAR MATTEO (qualité). Benchmark sur ses vrais
  vocaux : small-q5_1 (182 Mo, rapide) mange les chiffres + hallucine ; small-FR cv11 (182 Mo) PIRE
  sur spontané (overfit corpus lu) ; distil = seul "excellent FR", ~2,5 min/vocal async, ~1 Go RAM.
- **Pipeline async** : réception -> ack 👀 + enqueue durable (ancre de durabilité = la file, AVANT
  offset) -> worker single-flight CONCURRENT du poll (transcription = process enfant, l'await rend
  la main -> heartbeat sain). Justifié PAR MESURE : seuil santé « sommeil » 78 s < 150 s distil.

État :
- [x] Crate `berlioz-stt` : décode + whisper-rs, CLI JSON, codes 2/3/4/5. Build OK. Commit `085eac0`.
- [x] Benchmark 3 modèles + verdict small-FR (échec). Commit `9402207`.
- [x] Câblage connecteur : `api.mjs` getFile/downloadFile injectables, `stt.mjs` spawn injectable,
      `connector.mjs` branche vocale + worker, `supervisor.mjs` config env `BERLIOZ_STT_MODEL/BIN`.
- [x] E2E `sidecar/test-stt-e2e.mjs` TOUS VERTS : vocal -> 👀 -> payload.text (distil réel) ; crash-safe
      (job survit à un restart) ; modèle absent -> erreur claire (règle 9) ; non-Opus -> code 4 ;
      offline (transcription sous `unshare -rn`, réseau coupé).
- [x] MERGÉ sur main : PR #53 STT (merge `f718938`) après checkpoint + merge-approval Matteo.
      Chantier feature vérifié bout-en-bout.
- [x] Bundling Tauri CÂBLÉ (PR #54, merge `d787550`) : `bundle.resources` (binaire + modèle),
      `agentHost.ts` resolveResource -> env, `supervisor.mjs` gate existsSync, `stt.mjs` chmod exec,
      `scripts/preparer-stt-bundle.sh`. Ressources matérialisées dans `src-tauri/stt-resources/`.
      Validé : TSC OK, node --check OK, tauri.conf valide.
- [x] Déploiement LIVE Node FAIT + VALIDÉ EN LIVE (~/berlioz-production). `scripts/deploy-stt.sh`
      (PR #56, validé Jarvis) : matérialise binaire+modèle à `~/.berlioz-stt/` + pull --ff-only +
      stop PID-dérivé + relance GUI détachée avec env STT + vérif falsifiable `/proc/environ` +
      rollback. Env propagé VÉRIFIÉ (le supervisor porte `BERLIOZ_STT_MODEL`). **Matteo a envoyé un
      vrai vocal -> agent hébergé l'a reçu TRANSCRIT (distil, 11,83 s) et a agi dessus.** Le trou
      d'hier (vocal reçu sans décodage) est comblé.
- [x] Polish NOMS PROPRES : amorçage `initial_prompt` MESURÉ inefficace sur distil (3 formes,
      "Jarvis" -> "l'agent d'oeuvre" avec et sans, dégradait "Claudette") -> ABANDONNÉ. Remplacé par
      correction POST-transcription déterministe (PR #57 `c85ed25`) : dico JSON éditable à chaud
      (`stt-corrections.mjs` + `stt-corrections.json`, matching bornes unicode, 0 redeploy pour
      éditer), câblé connector/supervisor via `BERLIOZ_STT_CORRECTIONS_FILE`, `deploy-stt.sh` étendu
      (seed-si-absent). Falsif 3 volets verte (corrige/diff-ciblé/anti-sur-remplacement). Déployé +
      validé live. Graine synchronisée avec ReadKode (PR #58 `5740bc5`, bare "read code" exclu car
      sur-corrigeait). Ref vault : `06-Références/Berlioz-Dictionnaire-Corrections-Vocal-STT`.

Total : 8 PR sur main. Reste au PACKAGING seulement (hors chantier live, non bloquant) :
- [ ] **offline-DANS-L'ARTEFACT : À VÉRIFIER au 1er `pnpm tauri build`** (packaging/release). Le
      mécanisme est câblé et les ressources sont au chemin attendu, mais la présence effective du
      modèle dans l'installeur N'EST PAS prouvée tant que le bundle complet (~700 Mo) n'a pas tourné
      + inspection. Outillage AppImage/deb/linuxdeploy sous WSL à confirmer. PAS de claim "vérifié".
- [ ] **Dépendance de BUILD (pas runtime) : `libclang`** (bindgen de whisper-rs-sys). Machine sans
      clang -> `apt install libclang-dev`, ou voie userspace `pip install libclang` + `LIBCLANG_PATH`
      (mémoire `reference_bindgen_libclang_userspace`). Le binaire livré reste autonome/offline.

## 0-quater. Messages Telegram entrants dans le fil 2026-08-20 — CHANTIER CLÔTURÉ (livré + vérifié verify-kit)

> Objectif (go Matteo, ordre Jarvis 2026-08-20) : quand Matteo écrit à un agent hébergé DEPUIS
> Telegram, afficher son message ENTRANT dans le fil Berlioz comme bulle « Vous / via Telegram ».
> Constat live : l'agent recevait et répondait (bulle agent visible) mais le message entrant
> n'apparaissait jamais, et le fil était 100% texte. Périmètre : ENTRANT uniquement, live-only,
> générique tout connecteur Telegram, sans toucher au chemin d'entrée agent.

Décisions figées (Matteo/Jarvis 2026-08-20) :
- **Séparation stricte** : le chemin d'ENTRÉE agent (bus channel-in -> agent-child) reste
  INCHANGÉ. On ajoute un canal d'AFFICHAGE parallèle, émis par le connecteur qui connaît les bons
  instants, via le MÊME `emit -> write` que les `channel.*` (supervisor.mjs:2457, pas de whitelist
  côté front, agentHost.ts:816). Preuve : régression connecteur T1-T6 verte + e2e prouvant
  channel-in intact en même temps que chat.inbound.
- **Corrélation par clé** `${connecteur}:${message_id}` ; la bulle porte AUSSI `agent` (le reducer
  range par slug d'agent, pas de connecteur, sinon la bulle tombe dans le mauvais fil).
- **Vocal** : bulle « transcription en cours » dès réception, transcription EN BLOC quand le STT
  finit (option B, pas de mot-à-mot). Aucun lecteur audio, aucun stockage audio (le .oga
  transitoire du STT reste inchangé).
- **Photo** : téléchargée en mémoire, affichée en **data URI** (base64) dans chat.inbound.update,
  JAMAIS persistée (décision Matteo 20/08 : pas de fichiers orphelins en v1 live-only). Mesure qui
  justifie le data URI plutôt que l'asset protocol Tauri : le verify-kit pilote l'app en mode
  NAVIGATEUR (dev-bridge WS), où `convertFileSrc`/asset protocol N'EXISTE PAS -> une image servie
  par asset protocol rendrait du vide dans le harnais, la baseline photo serait incapturable. Le
  data URI rend à l'identique en Tauri ET navigateur, zéro modif de capability/scope.
- **Erreurs jamais silencieuses (règle 9)** : STT KO -> « transcription impossible » affiché ;
  download photo KO -> « image indisponible » + légende, bulle jamais perdue. Falsifications
  dédiées dans les vecteurs (STT KO, download KO).

Livré : `ChatMessage` étendu rétro-compat (champs optionnels kind/source/transcription/media/key)
+ helpers purs `src/lib/chat-inbound.mjs` + reducer chat.inbound/chat.inbound.update + rendu
Conversation.tsx (bulles voice/photo, « via Telegram », tout-mono sobre). Seams de test
symétriques : `ROSTER_TG_FILE_TRANSPORT` (miroir de `ROSTER_TG_TRANSPORT`, inerte en prod) +
binaire STT stub (le spawn est injectable par conception).

Vérif (verify-kit v2, 2026-08-20) : gate statique (tsc + build vite + tests) vert ; unités helpers
8/8 + connecteur 7/7 ; e2e `test-messages-telegram-e2e` (affichage + entrée agent simultanés,
supervisor réel) ; pipeline `test-messages-telegram-pipeline` (photo data URI + vocal transcrit,
boucle d'écoute réelle) ; régression visuelle `verify/__baselines__/messages-telegram.png` (3
bulles, pipeline réel, stable sur 2 runs, 0 erreur console) ; oracle vision : pass. Régression
connecteur T1-T6 + défilement conversation verts (Conversation.tsx touché).

## 0-sexies. Refonte du chat des agents (2026-09-17, ordre Jarvis 2026-09-17-1027) - CHANTIER COMPLET : LOTS A + C + B MERGÉS (#... , eb93cec), LOT D LIVRÉ (PR a ouvrir)

> Objectif (cadrage Matteo + Jarvis, FRONT-ONLY) : le fil melange 3 flux et les
> hierarchise a l'envers - monologue + outils au premier plan, echanges
> inter-agents reduits a une puce sans corps, silos par agent. Refonte en 4
> sous-lots (A -> C -> B -> D), une PR chacun, verify-kit + falsif regle 9 +
> BACKLOG par lot. GO GLOBAL Matteo (17/09) : Jarvis verifie chaque lot, un seul
> deploy front a la fin.

### Lot A - Inter-agent AVEC contenu (livre, PR a ouvrir)

Branche `feature/berlioz-chat-inter-agent-contenu`, base main `b498df5`.

FERME "puce info sans corps" (dette du Lot 7, 26/08 : la bulle d'echange
agent->agent n'affichait aucun corps). GATE de refalsification en repo (17/09,
read-only) : `bus.mjs:14` ENVELOPE_KEYS inclut `payload`, `validateEnvelope`
l'exige non-null ; `supervisor.mjs:438` ecrit l'envelope COMPLET sur
`bus.message` ; `useRoster.ts:398` la passe entiere a `capterTrafic` ; c'est
`bulleTrafic` (trafic-fil.mjs) qui jetait le corps (`text:""`, `peer` sans
payload). Le corps ATTEIGNAIT le front, la projection le droppait.

Livre :
- `trafic-fil.mjs` : `bulleTrafic` porte le corps dans `peer.texte` (prose) et
  `peer.image` (indicateur par ref, ou rejet d'entree nomme - les octets ne
  traversent jamais le bus, cf agent-input.mjs). Diffusion `to:"*"` : une bulle
  emission chez l'emetteur seul, toNom "tous", pas de fan-out (decision Jarvis).
- `Conversation.tsx` + `index.css` : forme V2 - cadre simple + barre relais
  orange 4px a gauche, en-tete `from -> to · type · heure`, corps en prose,
  indicateur image. Remplace le double cadre ; retire l'usage `NonMesure`
  "Contenu du message" (le composant reste, utilise ailleurs).

FERME "commentaires faux" (regle 13, corriges DANS le meme changement) :
`trafic-fil.mjs`, `useRoster.ts` (type ChatMessage.peer) et `trafic-fil.d.mts`
affirmaient "le bus ne porte que from/to/type/ts, PAS de corps". Faux depuis le
Lot 7, mesure au gate du 17/09.

Falsification (regle 9) : levier `trafic-corps-vide` (uiSabotage.ts, injecte par
useRoster) - la bulle est projetee SANS corps malgre un payload reel, donc
"l'inter-agent affiche son contenu" rougit. Prouve au niveau LOGIQUE
(`trafic-fil.test.mjs`, opt `saboteCorps`) ET au RENDU (temoin dans
`fil-1a.verif.mjs`).

Dette OUVERTE avec sa mesure :
- Payload STRUCTURE sans `text` ni `image` (order/verdict portent order_id,
  head_sha, project ; agent-input.mjs contractualise `{text, image:{ref}}`) : la
  bulle ne rend que l'en-tete (type + heure), pas les champs structures. Non
  mesure que Matteo veuille les voir - a rouvrir si la vue equipe en a besoin.
- Diffusion `to:"*"` : couverte au niveau LOGIQUE (node) + rendu emetteur, PAS
  par un vecteur navigateur (il faudrait une page ouverte sur le fil de
  l'emetteur). Le vrai foyer reste la vue equipe (option 2, differee).

### Lot C - Sortir outils + activite du fil, etats courants (livre, PR a ouvrir)

Branche `feature/berlioz-chat-activite-etats`, base main `687796d` (lot A dedans).

SORT du fil defilant tout ce qui n'est pas un message. `TraceOutils` +
`ActiviteEnCours` + "attend votre accord" + l'`ApprovalCard` quittent la colonne
pour une ZONE D'ACTIVITE dockee (`ZoneActivite.tsx`), entre le fil et la barre
d'etat (AgentPane : Conversation -> ZoneActivite -> StatusBar -> Composer). Le fil
ne porte plus QUE des messages. Q1 (Matteo, via Jarvis) : la carte de decision
descend dans la zone, orange + boutons, la ou l'on clique.

Livre :
- `ZoneActivite.tsx` (neuf) : gutter lateral d'encre qui RESPIRE, ORANGE PLEIN
  quand une commande tourne ; icone d'etat orange (barres=reflechit,
  terminal=commande/outil, crayon=ecrit) ; compteur en Archivo Black = duree du
  tour en m:ss (`formatDureeHorloge` ; garde anti faux-vert : non datable ->
  NonMesure, jamais 0:00) ; historique des outils repliable (ouvert par defaut,
  maquette) - carre ORANGE PLEIN en cours / ENCRE PLEIN termine ; "attend votre
  accord [. outil]" + ApprovalCard ; "en file . N autre(s) demande(s)" quand
  `approvals.length>1` (Q2 : queue d'APPROBATIONS, pas l'en-file plafond-agents,
  qui reste le StoppedState).
- `Conversation.tsx` : slim messages-only ; ancrage simplifie (voir plus bas) ;
  seam de falsification `zoneEnFil` (null en prod).
- `AgentPane.tsx` : cable ZoneActivite ; deplace l'ApprovalCard dans la zone.
- `fil-enrichi.mjs` : `etatActivite` separe reflechit / ECRIT (ecrit = dernier
  message agent en flux, `!done` - le meme signal que le curseur du fil ; nouvelle
  distinction honnete, la maquette leur donne deux icones).
- `format.ts` : `formatDureeHorloge` (m:ss), distinct de `formatDuree` (durees fines).
- `index.css` : `.rk-carre-cours` passe de la hachure orange (evoquait une erreur,
  retour Matteo) a l'ORANGE PLEIN (`rk-carre-bat`) ; classes de la zone ; RETRAIT
  des classes mortes `.rk-reflechit*` et `.rk-fil-outils` (verify:jetons vert).
  RETRAIT des usages NonMesure "Argument de l'outil" / "Duree de l'outil" (le
  composant NonMesure reste ; le texte d'une commande garde son "non mesuré").

Ancrage (heads-up Jarvis) : la trace d'outils grandissait le FIL en plein tour
(lot 2b) ; dockee, cette premisse n'existe plus. Le ResizeObserver reste (il
re-ancre sur un media qui charge et sur la fenetre du fil qui retrecit quand le
detail de contexte s'ouvre) ; l'ancrage sur `messages` couvre le flux du texte. Le
temoin `ancrage-ignore-activite` (dont le decor - outils dans le fil - ne peut plus
se produire) est RETIRE, pas laisse orphelin, et REMPLACE par `activite-dans-le-fil`
: sous ce levier AgentPane injecte la zone DANS le fil (zoneEnFil), le vecteur exige
[data-fil] sans trace d'outils et la zone dockee avec -> rouge. Le levier
`ancrage-intention-par-distance` reste.

Falsification (regle 9), mesuree verte + rouge sous levier :
- `activite-dans-le-fil` (placement) : `defilement-conversation.verif.mjs`,
  assertion 4b + temoin (vert : 6 outils dockes / 0 dans le fil ; rouge sous levier
  : 6 dans le fil).
- `ecrit-lu-comme-reflechit` (distinction ecrit/reflechit) : `fil-enrichi.test.mjs`
  (etatActivite, injection saboteEcrit).

Vecteurs suivis (l'activite a change de place, les vecteurs qui la mesurent la
suivent) : `barre-etat.verif.mjs` (duree du tour et "attend votre accord" lues dans
la zone : `.rk-act-compteur`, `.rk-act-attente`) ; `fil-1a.verif.mjs` (la trace
n'affiche plus les creux Argument/Duree ; le carre en cours bat en `rk-carre-bat`).

Dette OUVERTE avec sa mesure :
- L'historique des outils PERSISTE quand l'agent redevient idle (parite avec
  l'ancien TraceOutils : rendu des que `toolTrace.length>0`). Non mesure que ce soit
  genant ; a rouvrir si Matteo veut qu'il se masque hors tour.
- Le ResizeObserver du fil (media qui charge, fenetre qui retrecit) est un garde
  STRUCTUREL sans levier navigateur propre depuis le lot C - il n'en avait pas non
  plus avant (l'assertion 4b testait la trace d'outils, pas ces deux cas). A doter
  d'un temoin `ancrage-ignore-redimension` si on veut fermer ce cas.

### Lot B - Reponse d'agent en MARKDOWN (livre, PR a ouvrir)

Branche `feature/berlioz-chat-markdown`, base main `f6158b4` (lots A + C dedans).

La bulle agent entrante (`Conversation.tsx`) rendait `m.text` brut en
`whitespace-pre-wrap` : le Markdown que tous les modeles emettent (titres, listes,
gras, italique, code inline, blocs de code, liens) s'affichait cru. Elle rend
desormais le Markdown. Titres en MONO GRAS + filet de separation (jamais Archivo
Black, reserve au chrome) ; puces de liste en ORANGE ; liens en orange-encre.

PARSEUR MAISON, pas de dependance. `src/lib/markdown-agent.mjs` rend un ARBRE de
noeuds simples (data), jamais du HTML ; `MessageMarkdown.tsx` le mappe sur des
elements React, qui echappent le texte par construction. Choix trace (arbitrage
Jarvis, ordre 2026-09-17-1027) : react-markdown+sanitize couterait son poids pour
ce sous-ensemble ; escalade SEULEMENT si un output d'agent REEL casse le maison.
Mesure : `remark-gfm` est deja au manifest (via Plate, editeur d'ordres), mais
inutilisable pour un rendu React sans react-markdown (non installe) - le parseur
maison reste le bon choix pour le fil.

Livre :
- `markdown-agent.mjs` + `.d.mts` + `.test.mjs` (10 tests) : parseur pur, tolerant
  au flux (jamais d'exception sur du Markdown partiel), sanitize des schemas de lien.
- `MessageMarkdown.tsx` (neuf) : rendu React ; `Conversation.tsx` l'appelle a la
  place du texte brut (curseur de flux conserve).
- `index.css` : classes `.rk-md*` (titre gras + filet, puces orange via ::marker,
  code chip, bloc de code, lien orange). Additives, scopees, aucun selecteur existant
  touche.
- `sidecar/test/berlioz-child.mjs` : seam `BERLIOZ_CHILD_MARKDOWN_SI` (reponse
  Markdown + charges d'injection, pour le vecteur).

Falsification (regle 9), TROIS garanties, mesurees vertes ET rouges sous levier :
- "le Markdown est rendu" : levier `markdown-non-rendu` (retour au texte brut) ->
  `messages-markdown.verif.mjs` A1 rougit (0 titre/liste, dieses bruts a l'ecran).
- "aucune injection HTML" : levier `markdown-echappement-desarme` (rendu via
  dangerouslySetInnerHTML) -> A6 rougit (script/img[onerror]/onclick materialises,
  `window.__xss=1`). Garantie STRUCTURELLE (React echappe) rendue falsifiable.
- "schema de lien filtre" : levier `markdown-lien-schema-non-filtre` -> `javascript:`
  survit. Prouve au niveau LOGIQUE (`markdown-agent.test.mjs` C9, rouge sous levier)
  ET au RENDU (A6 : 1 lien javascript: cliquable). Meme lecon que
  `liens-schema-non-filtre`.

Verifie : gate statique (tsc + build) vert ; `test:unit` 434/434 ; parseur 10/10 +
C9 rouge sous levier ; vecteur `verify:markdown` A1-A6 verts + 3 temoins rouges sur
commande ; oracle vision sur la capture (rendu conforme a la planche Messages).

Decisions tracees (choix assumes) :
- Italique via `*...*` UNIQUEMENT ; `_`/`__` restent LITTERAUX. Sinon `total_cost_usd`
  serait coupe en plein mot - defaut classique du Markdown intra-mot. `**` (gras) et
  `*` (italique, borne non blanche) suffisent au corpus des modeles.
- Sauts de ligne simples gardes (`white-space: pre-line`), style "gfm breaks" attendu
  en chat, plutot que le collapse CommonMark.
- Titres rendus `role="heading" aria-level` et non `<h1-6>` natifs : ne pas polluer le
  plan de la page (le fil est `role="log"`).

Dette OUVERTE avec sa mesure :
- Un lien inline s'ouvre en `target="_blank"`. Dans la webview du bureau (Tauri), une
  ancre `_blank` ne passe pas par l'ouverture systeme (cause LUE, pas mesuree : meme
  famille que `liens-ancre-seule`, liens de projet, 15/09). A cabler sur `ouvrirDehors`
  si Matteo veut que les liens de reponse s'ouvrent hors surface - hors perimetre lot B.
- CONSTAT ENVIRONNEMENTAL (17/09, MESURE, NON causé par le lot B) : la regression
  visuelle (`visual.config.mjs`) est ROUGE sur CE poste pour TOUTES les baselines, y
  compris des ecrans que le lot B ne touche pas (`premier-lancement`, `creation-agent`,
  `tableau-de-bord`, `role-pairs`... ratios 0,07 a 0,65). Le diff est un decalage de
  glyphes GLOBAL : les polices ne rendent plus comme quand les baselines ont ete
  committees. AUCUNE baseline ne rend la bulle Markdown agent (`messages-telegram` =
  bulles entrantes utilisateur ; `media-sortant` = agent sortant, autre chemin), donc
  le lot B n'en perime aucune. Je n'ai PAS regenere les baselines (hors perimetre, et
  ca masquerait la derive). A traiter separement : soit regen sous l'env courant + revue
  oracle, soit diagnostiquer la derive de rendu des polices sous WSL2.

### Lot D - Cycle de vie agent + sweep des cas (livre, PR a ouvrir) - CHANTIER CHAT CLOS

Branche `feature/berlioz-chat-cas-cycle`, base main `eb93cec` (lots A + C + B dedans).

DERNIER lot : passe de COHERENCE. Constat mesure (audit read-only du 17/09) : les
composants du chat redesigne rendent DEJA juste le cycle de vie et les cas de message ;
les trous etaient dans la couche VERIF (vecteurs perimes ou manquants). Confirme au
runtime (oracle) : aucun vrai bug de rendu, uniquement des gardes a reconcilier ou ajouter.
Zero code d'app change (seuls des doubles de test + vecteurs).

P1 - flotte.verif ENTIEREMENT reconcilie.
- FINDING : le vecteur etait ROUGE sur 6 checks, pas 2. Il n'avait pas suivi le redesign
  Flotte du 15/09 (pause fusion + EtatPause a la place du sismographe + ligne = div, plus
  un <button>). Un garde ROUGE ne garde RIEN : le redesign Flotte du 15/09 a vecu ~2 jours
  SANS filet. LECON (Matteo/Jarvis) : un merge sans re-vert de son garde laisse un filet
  mort - c'est exactement le trou que ce chantier corrige (regle 13, faux vert qui attend
  d'etre cite). Reconcilie au rendu ACTUEL : ligne div + button.rk-flotte-ouvrir, EtatPause
  "En pause a HH:MM"/"Erreur a HH:MM" + geste reprendre/relancer, clic sur le button interne,
  selecteur de la porte ciel/tableau a jour. AJOUT d'un agent crashe (crash != pause sur la
  flotte). Checks du comportement RETIRE le 15/09 (sismographe/traits des lignes en pause)
  retires avec commentaire, pas orphelins. Falsif conservee : levier flotte-arret-muet
  (l'agent en pause dessine au repos -> EtatPause absent -> checks 2 et 4 rougissent).
P2 - chip de cycle de vie du panneau chat (AUCUN garde avant). Nouveau vecteur
  `chat-cas-cycle.verif.mjs` : chip "En cours" + egaliseur (working), "Au repos" sans
  egaliseur (idle), "En pause" (arret). Discriminant dans le meme run.
P3 - graphe crash != pause. `graphe.verif.mjs` : cm crashe rend role "Erreur" + ligne
  "erreur HH:MM", vera en pause rend "en pause" ; le PIP vaut "arrete" pour les DEUX (il
  ne distingue pas - d'ou le besoin du role/heure). Falsif = comparaison croisee (un crash
  rendu "en pause", defaut #217/#218, ferait rougir).
P4 - erreurs VISIBLES (regle 9), toutes dans `chat-cas-cycle.verif.mjs`, chacune avec son
  CONTROLE POSITIF : photo dont le telechargement echoue -> "image indisponible" ; vocal
  dont la transcription echoue -> "transcription impossible" (l'egaliseur reste : un vocal
  en erreur est toujours un vocal) ; image inter-agent rejetee -> "image non transmise :
  trop_lourde". Doubles de test etendus : `telegram-file-mock` echoue sur un file_id "-echec",
  `berlioz-stt-stub` sort en code 5 sur BERLIOZ_STT_STUB_FAIL_UPDATE.

GERE AU RENDU + UNIT, PAS DE GARDE NAVIGATEUR (pas de drop silencieux, arbitrage Jarvis) :
- APERCU ABSENT sortant (photo "sent" sans dataUri -> "image envoyée (aperçu indisponible)") :
  son injection par le vrai chemin sortant n'est pas triviale ; modele garde au UNIT
  (chat-outbound.test.mjs, cas "APERCU ABSENT").
- VOIX pending / PHOTO loading : etats TRANSITOIRES (bascule vers done/error en ~ms) ;
  couverts au unit (chat-inbound.test.mjs), un garde navigateur exigerait de figer l'etat.
- ZoneActivite "En file . N autres" (queue d'approbations) et VALEUR m:ss de la duree du
  tour : viennent du lot C ; presence gardee par barre-etat.verif / defilement, la VALEUR/la
  ligne queue non assertee. A couvrir avec les vecteurs du lot C, hors lifecycle du lot D.

OBSERVATION HORS PERIMETRE (a verifier separement, lot C) : sur la capture oracle de
`chat-cas-cycle`, la duree du tour de la ZoneActivite s'affiche "5457:33:30" - vraisemblablement
un artefact de decor mocke (tour long sans horloge epinglee dans ce vecteur), a regarder cote
ZoneActivite si ca se reproduit hors test.

Verifie : `verify:flotte`, `verify:graphe`, `verify:cas` verts + falsif (flotte-arret-muet
rouge, crash!=pause discriminant) ; `test:unit` complet ; gate tsc+build. Baselines visuelles
NON regenerees (derive polices = env, hors chantier, cf lot B).

## 0-quinquies. Communication inter-agents : graphe scopé + réveil/message direct natif (2026-08-21) - EN COURS (C1 livré)

> Objectif (design brainstormé + validé Matteo 2026-08-21, ordre Jarvis
> 2026-08-21-1215) : (1) donner à chaque agent une liste PRÉCISE de pairs, chacun
> connaissant le RÔLE de ses pairs ; (2) qu'un agent puisse RÉVEILLER + messager
> directement un pair AUTORISÉ, natif dans Berlioz, sans allumer les agents un par
> un. Remplace le hack tmux/claude-peers. Critère de design DUR (Matteo) : tout
> natif dans le superviseur/bus/réglages, aucun hack externe.

**Constat d'analyse-d'abord (Claudette, ancré dans le code, 21/08)** : ~2/3 de la
PARTIE 2 de l'ordre EXISTE DÉJÀ et est actif (chantier E #49). Resume de session
(`agent.json.last_session_id` -> `resume`, agent-child.mjs:934/671, supervisor.mjs:2083),
dodo = arrêt process + réveil = respawn `--resume` (supervisor.mjs:652-655), LRU
partiel (agentsIdleSuspendables trié oldest-first, :143-150), bus anti-usurpation
(`from` imposé par le canal IPC). Le travail NEUF = la PARTIE 1 (graphe) entière +
4 deltas de la PARTIE 2 (dodo temporel, plafond de compte, verbe/état sommeil
persisté, compaction proactive - la compaction AUTO existe déjà côté SDK, mesuré
via context7 le 21/08). Portée retenue (Matteo) : **A** = agents hébergés POC
d'abord ; claude-peers gardé pour les 4 externes ; B (migration complète) = chantier
futur dédié.

**Décomposition validée (Matteo) - 1 PR par sous-chantier, chacun testé + falsifié :**
- **C1. Graphe canonique + enforcement bus** (backend, 0 UI) - **LIVRÉ 21/08 (ce lot)**.
- **C2. Annuaire SCOPÉ injecté** (backend) - **LIVRÉ 21/08 (ce lot)**. Rôle = `description`
  (déjà modélisé, édition UI = C5).
- **C2b. Réinjection de l'annuaire au réveil** (SDK-indépendant, sorti de C2) - **LIVRÉ 21/08 (ce lot)**. Voir ci-dessous.
- **C3. Dodo temporel + plafond de compte + file + persistance sommeil** (backend) -
  **LIVRÉ 21/08 (ce lot)**. Voir ci-dessous.
- **C4. Verbe + bouton "endormir cet agent maintenant"** (agent.suspend + bouton AgentPane) - **LIVRÉ 21/08 (ce lot)**. Voir ci-dessous.
- **C5. UI réglages graphe/rôle** (panneau Rôle+Pairs + verbe agent.pairs) - **LIVRÉ 21/08 (ce lot)**. Voir ci-dessous.
- **C6. Fil de visibilité peer<->peer** (bande Trafic inter-agents dans l'Accueil) - **LIVRÉ 21/08**, puis **DÉPLACÉ dans le fil de conversation en bulles distinctes (Lot 7, 26/08)** ; la bande séparée a été retirée. Voir ci-dessous.
- C7. Compaction proactive (optionnel : l'AUTO existe déjà SDK ; lever `/compact` sur
  le % de contexte déjà mesuré). OUVERT.

### C1 - Graphe canonique + enforcement bus (livré 21/08)

Décisions figées (Claudette, endossées Jarvis) :
- **UNE seule vérité.** Liens bidirectionnels stockés comme ARÊTES non-orientées
  canoniques (paire triée, dédupée) dans `graphe.json` au niveau workspace. La liste
  scopée d'un agent (ses pairs) est DÉRIVÉE (`voisins()`), jamais stockée à côté -
  sinon deux vérités qui dérivent (la leçon `champs-agent.mjs` en toutes lettres).
- **Défaut VIDE = deny-by-default.** Un graphe absent ou illisible n'autorise
  personne (cohérent avec `resolveAgent` sans deviner). Matteo câble les arêtes ; les
  agents ne modifient JAMAIS le graphe.
- **Enforcement au POINT où le `from` est imposé** (canal IPC enfant, supervisor.mjs
  bus-out handler), jumeau de l'anti-usurpation et du refus d'approbation forgée. Pas
  dans le bus (qui ne connaît que des participants), pas dans l'agent (obéissance du
  modèle). Graphe RELU à chaque envoi -> une arête coupée prend effet sans redémarrer
  (même principe que la relecture du magasin d'identités pour la révocation).
- **Portée : agent->agent uniquement.** channel-out (connecteur), hub (service) et
  entrées humaines (Telegram) gardent leurs règles ; `autoriseEnvoiPeer` laisse passer
  dès qu'un bout n'est pas un agent. La liste de pairs unifie comm ET réveil : un
  message ne pouvant être publié ne peut pas réveiller.

Livré : `sidecar/src/graphe.mjs` (module canonique pur + lire/écrire), garde dans
`supervisor.mjs` (bus-out handler, événement `security.hors-graphe` + audit
`hors-graphe-rejected`), levier `hors-graphe-passe` (sabotage.mjs).

Vérif (21/08) : unités `sidecar/graphe.test.mjs` 10/10 (forme canonique, deny-by-default
sur absent/illisible, dérivation voisins, prédicat dans ses cas limites) ; vecteur
d'enforcement `sidecar/test-graphe.mjs` 8/8 sur le VRAI chemin IPC (stub `test/graphe-child.mjs`,
à sec, 0 session SDK) - contrôle POSITIF d'abord (arête autorisée => l'info atterrit),
refus deny-by-default + trace, arête vers un tiers n'autorise pas ce lien, et CONTRÔLE
que le chemin RPC humain n'est PAS gaté (le graphe borne les agents, pas l'opérateur).
**Falsification (règle 9)** : sous `ROSTER_SABOTAGE=hors-graphe-passe`, test-graphe rougit
(exit 1, 4 checks FAIL : l'envoi hors arête arrive et n'est plus tracé) ; sans le levier,
exit 0. Cas `GRAPHE-COMM` ajouté à `test-falsification.mjs`. Ajouté à `test:unit`, `test:sec`,
`test:graphe`.

Vecteurs existants adaptés (le monde a désormais un graphe) : test-porte-dispatch,
test-approval, test-wiring déclarent l'arête dont leur scénario a besoin (l'envoi peer
qu'ils exercent est légitime, il exige juste une arête). test:sec re-vert sur les suites
touchées.

> NOTE mesurée 21/08 (pré-existant, hors périmètre C1) : TROIS vecteurs à sec
> échouent sur `origin/main` AVANT toute modif de C1, pour la MÊME cause - une
> assertion stale `permissionMode === "default"` : `test-memoire-injection.mjs` (M6),
> `test-modele.mjs` (M3), `test-effort.mjs` (E3). Le code utilise `"auto"` depuis
> l'auto-mode 2.4, mais ces trois gates et CONTRACT.md:222 disent encore "default".
> Mesure : les trois rougissent à l'identique sur le repo principal pristine, sans C1.
> Le premier (M6) halte le `&&` de `test:sec`. Signalé à Jarvis pour arbitrage (code vs
> CONTRACT vs tests), non corrigé ici pour ne pas mélanger les périmètres. C1 lui-même
> n'introduit AUCUNE régression : tally par-suite, seules ces 3 rougissent, test-graphe
> vert.
>
> RÉSOLU 21/08 : PR #64 (SHA 12618bb) aligne les 3 assertions + CONTRACT.md sur "auto"
> (décision Matteo). test:sec ne halte plus.

### C2 - Annuaire scopé injecté (livré 21/08)

Décisions figées (Claudette, endossées Jarvis, décision Matteo option A) :
- **L'annuaire est la CONNAISSANCE de l'agent, pas la frontière de sécu.** La frontière
  dure reste l'enforcement du graphe (C1, relu à chaque envoi). Conséquence : un annuaire
  périmé ne peut PAS créer de trou (l'enforcement bloque quoi qu'il dise) ; au pire un
  agent ne connaît pas encore un pair ajouté pendant son sommeil = staleness BORNÉE,
  NON-SÉCU, cosmétique. Ce découplage a été validé avant de coder.
- **Rôle = `description`** (déjà modélisé, écrit par AgentSetup sous le libellé "Rôle").
  Aucun nouveau verbe : l'édition UI du rôle est C5. L'annuaire porte le rôle de chaque
  pair pour que l'agent confie la bonne tâche au bon agent.
- **Annuaire dérivé du graphe** (`voisins()`, jamais stocké à côté) : par pair, nom +
  rôle + joignable, injecté dans `systemPrompt.append` (agent-child.mjs, hors compaction,
  frais à chaque start). Défaut vide = annuaire vide (deny-by-default).
- Défense contre une arête vers un agent supprimé : `readAgentJson` jette, on ne crashe
  pas le start (pair montré dégradé), le picker de C5 empêche de créer de telles arêtes.

Livré : `formaterAnnuaire()` (graphe.mjs, pur), dérivation scopée + rôle + joignable dans
`supervisor.mjs` (peers passés au start), `peerLine` d'agent-child remplacé par l'annuaire,
levier `annuaire-non-scope`.

> HYGIÈNE mesurée 21/08 (corrigée dans ce lot) : la version de `graphe.mjs` mergée en C1 (#63)
> portait 2 octets NUL (0x00) là où j'avais écrit une espace (clé de dedup `` `${a} ${b}` `` +
> son commentaire). Conséquence : `file` classait le fichier "data", git le montrait en diff
> BINAIRE (donc non relisible) - ni ma vérif ni la review ne l'ont vu, masqué par le "Bin". Aucun
> impact fonctionnel (séparateur NUL cohérent, aucun slug ne contient NUL). C2 remet des espaces
> -> ASCII, diff relisible. Scan complet : seul graphe.mjs était touché, tous les autres fichiers
> C1/C2 sont propres.

Vérif (21/08) : unités `graphe.test.mjs` 14/14 (dont 4 formaterAnnuaire : vide=deny visible,
rôle porté, rôle absent="non précisé", joindre-hors-liste=refusé). Vecteur `test-annuaire.mjs`
7/7 sur le VRAI message `start` (stub `annuaire-child` capture les peers, à sec, 0 SDK) :
contrôle POSITIF d'abord (l'annuaire contient le pair autorisé + son rôle + joignable),
SCOPING (ne contient PAS un agent hors arêtes, n'a QUE son pair), DENY-BY-DEFAULT (un agent
sans arête = annuaire vide). **Falsification** : sous `annuaire-non-scope` le vecteur rougit
(exit 1, 3 FAIL : l'agent voit le tiers, l'isolé n'est plus vide). Cas `ANNUAIRE-SCOPE` ajouté
à `test-falsification.mjs`. Ajouté à `test:unit`/`test:sec`/`test:annuaire`.

> FRAÎCHEUR-AU-RÉVEIL = NON MESURÉ (honnête, règle 13). La sonde `probe-resume-systemprompt.mjs`
> (versionnée) devait mesurer si un `resume` rejoue le NOUVEAU `systemPrompt.append` ou celui
> figé à la création. Elle bute sur un bug SDK REPRODUCTIBLE au `resume` en sonde standalone
> (`_.startsWith`/`x-anthropic-billing-header`, `is_error:true`) - 3 approches, plafond retries
> atteint. Le resume de Berlioz lui-même marche (test:crash), donc c'est un bug d'INSTRUMENT,
> pas de produit. La sonde reporte NON MESURÉ (elle refuse de fabriquer un verdict). Non-bloquant
> pour C2 grâce au découplage ci-dessus.

### C2b - Réinjection de l'annuaire au réveil (livré 21/08)

Un agent endormi garde en mémoire SDK l'annuaire injecté à son dernier démarrage. Si son
graphe change pendant le sommeil (pair ajouté/retiré via C5, rôle changé), il repart avec un
annuaire PÉRIMÉ. Trou de CONNAISSANCE, pas de sécurité : l'enforcement C1 (relu à chaque
envoi) reste la barrière dure, l'agent ne peut joindre aucun pair hors de ses arêtes réelles.
C2b comble la connaissance.

- **Détection de changement**, sans coût inutile. `signatureAnnuaire(pairs)` (graphe.mjs,
  pur, testé) : chaîne canonique sur slug+nom+rôle des voisins, EXCLUANT `wakeable` (état
  runtime du bus, pas un changement de graphe : un pair qui s'allume/éteint pendant le sommeil
  ne doit pas déclencher de réinjection). La signature est stampée à l'endormissement
  (`marquerEndormi(ws, slug, signature)`, dans `sommeil.json` à côté de l'ensemble endormi) et
  recomparée au réveil. Identique -> RIEN (aucun tour gaspillé). Changée -> réinjection.
- **Réinjection SDK-INDÉPENDANTE**. Au réveil (startAgent, quand l'agent était dans
  `suspendus`), si la signature a changé, le superviseur pousse l'annuaire à jour comme PREMIER
  tour utilisateur (`child.send({type:"send"})`, même canal que chatSend, avant le message qui
  réveille l'agent). On NE compte PAS sur le rejeu du systemPrompt.append au resume : qu'il le
  rejoue ou non n'est pas mesuré (la sonde C2 avait échoué), donc on ne construit pas dessus.
  Un tour utilisateur ordinaire met à jour la connaissance quel que soit le comportement du
  resume. Événement `agent.annuaire-reinjecte` émis pour la trace.
- **Portée dite explicitement** (règle 13) : la signature est stampée à l'ENDORMISSEMENT, donc
  ce chemin couvre ce qui change PENDANT le sommeil. Un changement survenu pendant que l'agent
  était ÉVEILLÉ (puis endormi sans autre changement) n'est pas couvert - hors périmètre, et
  aucun mécanisme n'informe non plus un agent éveillé d'un changement de graphe.
- **Falsification (règle 9)** : levier `reinjection-non-declenchee` désactive la détection ->
  l'agent réveillé garde son annuaire périmé -> `test-reinjection.mjs` M3/M4 rougissent.
  Contrôle positif de la falsif dans le même run (M2 : l'agent s'est bien RÉVEILLÉ, son enfant
  a reçu le message) : sans lui, "pas d'annuaire reçu" et "rien ne s'est réveillé" rendraient
  le même résultat. Contrôle discriminant même run (P3 : graphe INCHANGÉ -> AUCUNE réinjection)
  pour prouver que ce n'est pas un repush systématique. Unité `signatureAnnuaire` dans
  graphe.test.mjs. Backend-only : aucune surface UI, pas de verify-web.

### C3 - Dodo temporel + plafond de compte + file + persistance sommeil (livré 21/08)

Trois ajouts, ADDITIFS au filet RAM existant (chantier E #49, inchangé) :

- **Dodo temporel** : un ordonnanceur d'inactivité (`dodoScan`, `setInterval` sur
  `ROSTER_IDLE_SCAN_MS`, défaut 60 s) endort les agents idle au-delà du seuil MÊME si la RAM
  est OK. Seuil `ROSTER_IDLE_SUSPEND_MS` passé de 20 à **10 min** par défaut (il pilote le
  scheduler ET l'éligibilité RAM). Avant, la suspension était uniquement tirée par la pression
  RAM (au `startAgent` d'un autre agent) ; rien ne scannait l'inactivité.
- **Plafond de compte** : `ROSTER_MAX_AWAKE` (défaut **7**) borne les agents éveillés
  simultanés. Au start dépassant le plafond, on évince d'abord le plus vieux idle (LRU, déjà
  trié `agentsIdleSuspendables`) ; si rien n'est évinçable, l'agent part en **FILE**
  (`startQueue`), jamais de crash. La file est drainée à la SORTIE effective d'un enfant
  (handler `exit`, seul point de drain, pour éviter toute réentrance pendant un `startAgent`).
  `startAgent` rend `{queued}` pour que l'appelant n'annonce pas un démarrage qui n'a pas eu
  lieu (le réveil sur message d'un endormi mis en file ne fait pas de faux `agent.reveille` ;
  l'enveloppe reste en inbox, redélivrée au drain). Garde `sortieDemandee` : pas de drain
  pendant l'arrêt ordonné (sinon un `exit` de teardown ressusciterait la flotte).
- **Persistance sommeil (2c)** : `sidecar/src/sommeil.mjs` écrit l'ensemble des endormis dans
  `services/sommeil.json`. Au boot, on reconstruit `suspendus` ET on RÉ-ABONNE ces agents au
  bus - sans le ré-abonnement, après un restart une publication vers un endormi ne notifierait
  personne (les abonnés vivent en mémoire, vides au boot) et il ne se réveillerait plus (il
  redevenait indistinguable d'un arrêté). Le ré-abonnement redélivre aussi tout message déjà
  en attente. Eux seuls (pas les agents simplement arrêtés) se réveillent sur message.

Vérif (21/08) : `test-dodo.mjs` 10/10 (contrôle positif d'abord ; plafond -> file, pas de
crash ; drain sur slot libéré ; scan périodique endort sans pression RAM) ; `test-sommeil.mjs`
5/5 (persistance écrite, puis restart réel du superviseur, puis message qui RÉVEILLE l'endormi).
Tous à sec via stub `dodo-child` (0 session SDK). **Falsification (règle 9)** : `cap-ignore`
rougit `test-dodo` (exit 1, 3 FAIL : le (cap+1)e démarre), `sommeil-non-persiste` rougit
`test-sommeil` (exit 1, 2 FAIL : rien sur disque + pas de réveil après restart). Cas
`PLAFOND-COMPTE` + `SOMMEIL-PERSISTE` dans `test-falsification`. Ajoutés à `test:sec` +
`test:dodo`/`test:sommeil`.

> À CONFIRMER EN RÉEL (non bloquant) : le plafond 6-7 est une mesure Matteo (sessions
> Claude+MCP), pas encore re-mesurée par moi sur le binaire release. Le défaut 7 est
> configurable (`ROSTER_MAX_AWAKE`) et s'ajuste sans code.

### C5 - UI réglages graphe/rôle (livré 21/08)

L'écran où Matteo câble qui-parle-à-qui et édite les rôles. Checkpoint UX validé par
Matteo AVANT de coder : panneau per-agent (pas de matrice), bidirectionnel AUTOMATIQUE.

Décisions figées (Matteo) :
- **Bidirectionnel par dérivation, UN seul enregistrement** : cocher un pair depuis
  l'écran de A ouvre l'arête {A,B} ; B la voit apparaître dans SON panneau par `voisins()`,
  SANS 2e écriture ; retirer d'un côté retire des deux. Matteo : "je le fais une fois,
  pas deux, sinon ça perd le sens". C'est le graphe canonique (une vérité) rendu à l'écran.
- **Rôle = confort** (description, `agent.update`), **Pairs = DROIT** : verbe SÉPARÉ
  `agent.pairs`, desktop-only (structurel : les verbes RPC ne sont pas exposés à la surface
  mobile), et TRACÉ à chaque modif (`graphe.modifie` = garde-fou visibilité). Deux verbes
  pour que le log distingue "le graphe a-t-il changé, depuis où".
- **Pas de saisie libre** pour les pairs : chips dérivées des agents existants ; un slug
  inconnu est refusé (pas de référence morte).

Livré : mutateurs d'arête atomiques `ajouterArete`/`retirerArete`/`definirPairs` (graphe.mjs,
un write canonique), verbes `agent.pairs.lire`/`agent.pairs` (supervisor), composant
`RolePairsAgent.tsx` (calqué sur DroitsAgent, chips, note bidirectionnelle, "prend effet au
prochain démarrage"), `agents` threadé jusqu'à AgentSettings (monté après DroitsAgent).

Vérif (verify-web v2, 21/08) : gate statique (tsc 0 erreur + vite build) ; unités
`graphe.test.mjs` 18/18 (dont 4 mutateurs : idempotence, retrait des deux côtés, une seule
arête) ; backend `test-pairs.mjs` 7/7 (ajout depuis A visible chez B sans 2e écriture, retrait
des deux côtés, audit émis, pair inconnu refusé) ; harness d'interactions `role-pairs.verif.mjs`
9/9 sur le vrai écran (dev-bridge, à sec) - chips des autres agents, bidirectionnel PROUVÉ depuis
l'UI, rôle écrit, **0 erreur console** ; régression visuelle `verify/__baselines__/role-pairs.png`
(élément déterministe, stable 2 runs) ; oracle vision : PASS (panneau cohérent avec DroitsAgent,
états vide/coché/rôle-rempli propres). **Falsification (règle 9)** : `pairs-liste-par-agent`
rougit test-pairs (écrit une liste par agent -> B ne dérive plus A = falsifie le "sans 2e
écriture") ; `pairs-modif-sans-audit` rougit test-pairs (modif non tracée). Cas `PAIRS-BIDIRECTIONNEL`
+ `PAIRS-AUDIT` dans `test-falsification`. Captures commitées (`verify/captures/role-pairs-*.png`).

### C4 - Verbe + bouton "endormir cet agent maintenant" (livré 21/08)

Exposer l'endormissement MANUEL d'un agent (le geste que le dodo automatique de C3
faisait déjà tout seul). UX validée par Matteo : bouton dans l'entête AgentPane.

Décisions figées (Matteo) :
- **Bouton dans l'entête AgentPane** (à côté de Conformité/Réglages), visible SEULEMENT
  quand l'agent tourne (idle/working), caché si arrêté/starting (endormir un arrêté n'a
  pas de sens ; un bouton grisé sur un état où il n'agit pas mentirait). PAS de
  confirmation (réversible : un message le rallume). Complémentaire de onRestart.
- **Endormir n'est PAS arrêter** : un agent endormi rend sa RAM ET se réveille au premier
  message (il entre dans `suspendus`, son état est persisté C3) ; un arrêté reste arrêté.
  C'est toute la valeur du geste, et c'est ce que la falsif protège.

Livré : verbe `agent.suspend` (supervisor) -> `suspendAgent(slug, "manuel")` (raison
distincte du sommeil auto, pour le fil de visibilité) + `hub.audit` (geste humain tracé,
comme agent.pairs) + garde "agent déjà arrêté" (no-op honnête, `suspendu:false`) ;
desktop-only par construction (verbe RPC hors surface mobile). Côté UI : bouton "Endormir"
dans `AgentPane` (data-action="endormir"), `r.suspend` dans useRoster, threadé via
`PanneauAgent`.

Vérif (verify-web v2, 21/08) : gate statique (tsc 0 erreur + vite build) ; backend
`test-endormir.mjs` 7/7 (endormir -> raison manuel + persisté + RAM rendue ; message
réveille ; no-op honnête sur agent déjà arrêté) ; harness `endormir-ui.verif.mjs` 8/8 sur
le vrai écran (bouton présent-si-tournant, clic -> endort, absent-si-arrêté, message
réveille, bouton de retour au réveil, **0 erreur console**) ; régression visuelle
`verify/__baselines__/agent-entete-endormir.png` (élément entête déterministe, stable) ;
oracle vision PASS. **Falsification (règle 9)** : `endormir-fait-stop` rougit test-endormir
(stop simple -> l'agent ne se réveille plus = endormir devient indistinguable d'arrêter).
Cas `ENDORMIR-MANUEL` dans `test-falsification`. Captures commitées
(`verify/captures/endormir-{present,absent}.png`). test:sec complet vert, zéro régression.

### C6 - Fil de visibilité peer<->peer (livré 21/08)

Une bande "Trafic inter-agents" dans l'Accueil, glanceable, où Matteo voit qui écrit à
qui, quand. UX validée par Matteo AVANT de coder (checkpoint).

Décisions figées (Matteo) :
- **Placement (a)** : bande dans l'ACCUEIL, sous le registre (façon BandeArbitrages), pas
  de 5e onglet (la barre haute a 4 onglets par arbitrage délibéré du 25/07).
- **Contenu = JUSTE les messages agent->agent** (from ET to sont des agents). PAS les
  audits (graphe.modifie/endormi-manuel), PAS humain/canal/tg (qui ont la Conversation).
  Fenêtre glissante (~30), chronologique, lecture seule, état vide honnête.
- **Une VUE, pas une source** : le supervisor émet déjà bus.message à chaque livraison ; le
  frontend le laissait tomber. C6 = le CAPTER (reducer) et l'AFFICHER, zéro re-routage, zéro
  nouvel événement backend. Seul "backend" : déclarer bus.message dans le type HostEvent TS.

Livré : `bus.message` ajouté au type `HostEvent` (agentHost.ts) ; case `bus.message` dans le
reducer (useRoster) filtrant agent->agent (from ET to dans state.agents), dédup sur id,
fenêtre glissante `TRAFIC_MAX=30` ; slice `trafic` dans RosterState ; composant `BandeTrafic`
dans Accueil (sous le registre, `data-surface="trafic-agents"`), threadé depuis RosterWindow.

Vérif (verify-web v2, 21/08) : gate statique (tsc 0 erreur + vite build) ; harness
`trafic-agents.verif.mjs` 8/8 sur le vrai écran (dev-bridge, à sec) - bande présente, état
vide honnête, message agent->agent capté AU VOL (le fil est live ; l'enfant publie après un
délai pour que la page se connecte avant), contenu qui->qui + type, scope=1 (l'auto-envoi
refusé par l'enforcement C1 n'est pas compté), **0 erreur console** ; régression visuelle
`verify/__baselines__/trafic-bande-vide.png` (état vide déterministe ; l'état plein porte un
horodatage relatif, gardé par le vecteur + l'oracle, pas une baseline pixel) ; oracle vision
PASS (bande cohérente, "Emetteur -> Cible info · à l'instant", sous le registre). **Falsification
(règle 9)** : levier UI `trafic-non-capte` (le reducer cesse de capter bus.message) - la bande
reste VIDE alors que l'échange est bien LIVRÉ (contrôle positif : inbox cible 1 -> 2 dans le
même run), donc c'est bien la capture qui alimente le fil. Captures commitées
(`verify/captures/trafic-{vide,plein}.png`).

**MISE À JOUR Lot 7 (26/08) - déplacé dans le fil de conversation.** Le trafic agent->agent
ne vit plus dans une bande séparée : chaque échange apparaît en BULLE DISTINCTE dans le fil
des DEUX agents concernés (émission chez l'émetteur, réception chez le destinataire), avec le
nom du pair, façon `chat.inbound`. Source unique : le case `bus.message` du reducer alimente
maintenant `state.messages[from]` + `state.messages[to]` via le helper pur
`src/lib/trafic-fil.mjs` (`capterTrafic`) ; la slice `trafic` / `TraficMessage` / `TRAFIC_MAX`
et le composant `BandeTrafic` (+ son prop threadé depuis RosterWindow) sont supprimés. Bulle
"peer" SANS texte (l'enveloppe bus ne porte que id/ts/from/to/type - NonMesure), rendue en
ligne méta sobre dans `Conversation.tsx` (`data-role="peer"`, `data-direction`). Noms
dénormalisés à la capture (vérité historique : le nom au moment de l'échange ; la garde
from/to-agents-connus les garantit présents). Falsification (règle 9) portée en UNITAIRE :
`src/lib/trafic-fil.test.mjs` (levier injecté `{sabote:true}` = `trafic-non-capte`, uiSabotaged
étant localStorage-only donc inerte en node --test) prouve qu'AUCUNE bulle n'apparaît sans un
vrai `bus.message` capté. Gate = build + test:sec + test:unit (décision Matteo 25/08 : plus de
verify-web pour ce lot, le contrôle d'affichage passe au test live final). Artefacts verify-web
de la bande SUPPRIMÉS (orphelins une fois la bande retirée) : `verify/trafic-agents.verif.mjs`,
`sidecar/test/trafic-child.mjs`, baseline + captures, le bloc `trafic-bande-vide` de
`verify/visual.spec.mjs`, et le script `verify:trafic`.

## 0-sexies. Vision : image entrante lue par l'agent + transmise sur le bus (2026-08-22) - LIVRÉ (Lot 1 + Lot 2)

> Objectif (design brainstormé Phase 0 + validé Matteo 2026-08-21, ordre Jarvis
> 2026-08-21-2041) : un agent hébergé peut LIRE une image reçue via Telegram (bloc vision natif,
> pas de maillon image-vers-texte) et la TRANSMETTRE à un autre agent via le bus interne, sous le
> même graphe d'autorisation. Constat de départ (mesure Explore Jarvis 21/08, reconfirmée sur
> origin/main) : le connecteur téléchargeait déjà les octets et les encodait base64
> (`#downloadPhotoAndEmit`, connector.mjs) mais ne les routait QUE vers l'affichage ; le channel-in
> d'entrée agent ne portait que caption + attachments-metadata, jamais les pixels ; et
> `injectEnvelopes` (agent-child) `JSON.stringify`-ait toute l'enveloppe en UN bloc texte, donc une
> base64 dans le payload aurait été lue comme un pavé, pas comme une image.

Décisions figées (Matteo 2026-08-21, arbitrages D1-D4) :
- **D1 = v1 SIMPLE** : image perdue si crash pendant download, la légende survit (pas de file
  durable). Réalisé en gardant le channel-in #1 (caption + attachments, publié SYNCHRONE, durable)
  et en publiant EN PLUS un channel-in #2 async porteur de l'image, en miroir du chemin vocal STT.
  **RÉVISÉ le 2026-08-22 (voir 0-octies) : le channel-in #1 provoquait un tour "je ne peux pas lire
  l'image" AVANT l'arrivée du #2. On est passé à une LIVRAISON UNIQUE (option A) : plus de #1, une
  seule enveloppe agent quand l'image est prête. Contrepartie assumée : perte au crash mid-download
  (la garantie légende-survit de D1 est abandonnée).**
- **D2 = RÉFÉRENCE SEULE sur le bus** : les octets vivent dans un magasin éphémère in-memory côté
  superviseur (`src/image-store.mjs`) ; le bus et les jsonl ne portent qu'une ref opaque
  (`payload.image.ref`) ; la résolution ref->octets se fait au seul point de livraison
  (`child.send` bus-in, `resoudreImagesPourLivraison`), sur un champ transitoire `__vision` jamais
  persisté. Le coût "log bloat" que Matteo avait assumé DISPARAÎT, remplacé par un coût RAM BORNÉ
  (TTL 15 min + plafond 64 Mo + 64 entrées, éviction du plus ancien).
- **D3 = PHOTO SEULE** en v1 (image-documents png/webp envoyés en fichier = suivi).
- **D4 = worktree isolé** depuis origin/main (`feat/berlioz-vision-entrante`).

Garde-fou (regle 9, jamais muet) : whitelist EXACTE 4 MIME (`image/jpeg|png|gif|webp`, copiée du
type `Base64ImageSource` du SDK épinglé `@anthropic-ai/sdk` 0.115.0, PAS la map de preview.mjs qui
porte svg) ; plafond 5 Mo aligné sur la limite par-image de l'API Messages ; sans lib de downscale,
on choisit la plus grande taille Telegram SOUS plafond (`candidatsPhotoSousPlafond`). Un rejet
(trop lourde / mauvais type) ou un download KO produit un channel-in #2 porteur de `image.error`,
jamais un silence.

Livré : `src/vision.mjs` (whitelist + plafond + sélecteur), `src/image-store.mjs` (magasin borné,
zéro import fs = garantie structurelle no-disque), `src/agent-input.mjs`
(`envelopesToUserContent` : content mixte texte+bloc image, base64 STRIPPÉE du texte) ; câblage
`agent-child.mjs` (injectEnvelopes -> content array), `telegram/connector.mjs` (garde + magasin +
channel-in #2, chemin gaté par `imageStore` -> inerte si non branché), `supervisor.mjs` (magasin
singleton, résolution à la livraison, re-validation de la ref au forward Lot 2 sous
`autoriseEnvoiPeer`, sans bypass).

Pré-flight (mesure 22/08) : les 4 agents live (`~/AgentDesk/agents/*/agent.json`) sont
vision-capables - jarvis/main/claudette=`claude-opus-4-8`, dev=`claude-sonnet-5` ; aucun épinglé
text-only. SDK épinglé accepte nativement `ImageBlockParam` (`messages.d.ts:610`).

Vérif (tests, tous verts 22/08) :
- unités pures : `vision.test.mjs` (whitelist/plafond/sélecteur), `image-store.test.mjs`
  (round-trip, content-addressed, bornes nombre+octets+TTL, no-fs structurel), `agent-input.test.mjs`
  (bloc image émis, base64 ABSENTE du texte, rejet visible, ref conservée pour transmission).
- connecteur à sec `test-vision-connecteur.mjs` : channel-in #2 porte une ref resolvable, zéro
  base64 dans le payload ; descente de taille sous plafond ; download KO -> image.error ; sans
  magasin -> chemin agent inerte (régression).
- e2e réel `test-vision-e2e.mjs` (superviseur spawné, enfants vision-child) : **Lot 1** alice reçoit
  `__vision.data` == fixture (elle VOIT les pixels, pas une ref texte), inbox agent ne porte QUE la
  ref (zéro base64, D2) ; **Lot 2** alice transmet à bob, bob reçoit l'image résolue fidèle (round-
  trip base64 de bout en bout).
- **Falsifications (règle 9)** : (a) plafond gonflé -> les tests trop_lourde/descente ROUGISSENT
  (garde taille vue mordre) ; (b) Lot 2 SANS arête graphe -> forward refusé côté émetteur + bob ne
  reçoit rien ; sous levier `hors-graphe-passe` la refus disparaît (le refus dépend bien du garde,
  qui est la barrière pré-existante #63 déjà falsifiée par test-graphe.mjs).

Hors périmètre v1 (registre du non-fait) : image-documents png/webp en fichier (D3, suivi) ;
recette LIVE téléphone (agent décrit le CONTENU réel d'une vraie photo) non exécutable en headless
- à faire par Matteo une fois déployé. Déploiement : prod à #62 sans le comm ; le hop Lot 2 ne sera
live qu'après avance prod (affaire Jarvis/Matteo, hors scope dev).

## 0-septies. Cold-start d'un agent arrêté par un message + fix collision de slug (2026-08-22) - LIVRÉ

> Objectif (décision Matteo option i, ordre Jarvis 2026-08-22-0119) : un message d'une source
> AUTORISÉE démarre à froid un agent ARRÊTÉ (pas seulement réveille un suspendu), qui consomme alors
> le message persisté. Option (i) figée : tous les agents arrêtés, y compris ceux éteints exprès (pas
> de "stop humain sacré"). Suite au constat comm/réveil : le bus réveillait un SUSPENDU (startAgent
> --resume, deliverToAgent) mais un ARRÊTÉ retombait sur `return`, et le cold-start (agent.start) était
> UI-only, pas atteignable par un agent.

BLOQUEUR PHASE 0 résolu d'abord (collision de slug, mesuré 22/08) : "claudette" était SIMULTANÉMENT un
destinataire-suivi (`DESTINATAIRES_SUIVIS=["claudette"]`, supervisor.mjs:406, POC 01/08 quand claudette
tournait en externe via claude-peers) ET un agent hébergé (agents/claudette, importé 19/08). Au boot,
la boucle agents (:857) enregistre `agents/claudette` en kind:agent, PUIS la boucle destinataires-suivis
(:913) réenregistre "claudette" en kind:service dir services/claudette -> elle ÉCRASE dans la Map
participants (dernière écriture gagne). Résultat : busDir("claudette")=services/claudette, les messages
du jarvis hébergé tombaient dans services/claudette (agents/claudette vide) -> un cold-start aurait été
inutile (l'agent démarré s'abonne à agents/). Conflit de fond : "suivi jamais lancé" vs "cold-startable"
pour le MÊME slug.

Décisions figées (Matteo, D1-D5) :
- D1 = fix routage : **garde skip-if-agent-dir** (supervisor.mjs) - un slug qui a déjà agents/<slug>/
  est un agent hébergé (gagne), la boucle destinataire-suivi le SKIP + log `destinataire-suivi.ignore-car-agent`.
  Self-heal, générique, robuste aux ré-imports. Le test destinataire-suivi ne casse pas (son fixture n'a
  pas de dossier agent -> la propriété "jamais lancé" tient toujours).
- D2 = **pair ET channel-in**. Pair->pair : autorisation par le graphe (déjà tranché au publish,
  autoriseEnvoiPeer both-agents). Channel-in Telegram : autorisation par le BINDING connecteur->agent
  (mesuré : le `to` d'un channel-in est TOUJOURS this.agent, fixé à la création, jamais dérivé du
  message -> pas de bypass). Source service (hub/poste) : PAS de cold-start.
- D3 = startAgent tel quel (frais si jamais lancé, resume si last_session_id).
- D4 = laisser les 2 sondes jarvis coincées dans services/claudette (pas de migration ; opérationnel,
  hors scope dev).
- D5 = anti-cascade par le GRAPHE (deny-by-default, arêtes finies posées par un humain) + le PLAFOND
  (MAX_AWAKE + file drainerFile). Un agent vivant n'est jamais re-démarré ; startAgent idempotent sur un
  non-arrêté. Pire cas borné au composant connexe du graphe, à concurrence plafonnée.

CORRECTION PHASE 0 mesurée à l'implémentation (junction) : le cold-start N'EST PAS dans deliverToAgent
comme la Phase 0 le supposait. `notify`/deliverToAgent ne fire que pour un ABONNÉ (bus.mjs:190), et
"on ne s'abonne qu'en démarrant" (stopAgent ne désabonne pas, mais le boot ne ré-abonne QUE les
suspendus, :4118). Un agent jamais démarré (claudette) n'est donc PAS abonné -> deliverToAgent ne le
voit pas. Le hook correct = `onPublish` (bus.mjs:188, fire pour TOUT publish) -> `maybeDemarrerParPair`,
gaté sur non-vivacité (pas suspendu, pas de child vivant) + source autorisée. La branche réveil de
deliverToAgent (suspendus) reste inchangée.

Livré : garde skip-if-agent-dir (:913) ; `maybeDemarrerParPair` (câblé dans onPublish) émettant
`agent.demarre-par-pair` (miroir de agent.reveille) ; 2 leviers de falsification
(`collision-service-ecrase-agent`, `demarrage-par-pair-inerte`) ; guard anti-self ajouté à graphe-child
(un cold-start pouvait le faire s'auto-envoyer).

Vérif (test:cold-start + test:sec, tous verts 22/08) :
- e2e cold-start pair : alice (arête) publie -> claudette ARRÊTÉE démarre (agent.demarre-par-pair, par=alice)
  + CONSOMME le message ; routage : le message est dans agents/claudette, PAS services/claudette.
- e2e cold-start channel-in : un message Telegram vers claudette arrêtée la démarre (par=tg:<connecteur>,
  binding) + consommation du channel-in.
- Régression : un SUSPENDU se RÉVEILLE (agent.reveille, resume), pas un cold-start.
- **Falsifications (règle 9)** : (a) pas d'arête -> forward refusé (security.hors-graphe) + cible pas
  démarrée (deny-by-default) ; (b) `demarrage-par-pair-inerte` -> pas de démarrage MAIS message persisté
  (zéro perte) ; (c) `collision-service-ecrase-agent` -> le service réécrase l'agent, le message reroute
  vers services/ (le vecteur de routage rougit).
- Régression sécu complète `test:sec` : 53/53 verts (destinataire-suivi intact, dodo/sommeil/endormir,
  vision #72, graphe, bus, messages).

Hors périmètre / non-fait : migration des 2 sondes coincées (D4, opérationnel) ; déploiement prod (avance
d'arbre, affaire Jarvis) ; recette live (jarvis hébergé cold-starte claudette hébergée depuis Telegram)
à faire post-deploy par Matteo.

## 0-octies. Vision : livraison UNIQUE de l'image à l'agent (révision D1, 2026-08-22) - LIVRÉ

> Objectif (remonté par la recette live 22/08, décision Matteo option A, ordre Jarvis
> 2026-08-22-0931) : ne livrer le message photo à l'agent QU'UNE fois, quand l'image est prête. Fin
> du double tour "je ne peux pas lire l'image" (channel-in #1 file_id-seul) puis "ah c'est bon"
> (channel-in #2 image). Mesure recette : photo message_id 83 = 2 enveloppes (c9170b76 file_id-seul,
> puis 355bcc87 image+ref). Cause = ma décision D1 (0-sexies) : légende-immédiate + image-async.

Décision figée (Matteo, option A) : livraison UNIQUE, on accepte la perte rare au crash mid-download
(la garantie "légende survit" de D1 est abandonnée ; ce n'était pas une exigence de l'ordre). Option
B (parité STT complète, file persistée, zéro perte) écartée au profit du minimal + affichage intact.

Livré (connector.mjs, chemin AGENT uniquement) :
- La photo ne publie PLUS le channel-in #1 générique (guard `!photo` au publish sync). L'unique
  channel-in agent vient du chemin async quand l'image est prête, avec l'id déterministe de BASE
  (plus de suffixe "photo") : succès -> caption + attachments + image{ref} ; échec download / rejet
  garde (trop lourde, mauvais MIME) -> caption + attachments + image{error} (jamais muet, règle 9) ;
  sans magasin -> caption + attachments (l'agent n'est pas aveugle, pas de bloc image).
- Chemin AFFICHAGE INCHANGÉ : `chat.inbound` (bulle pending sync) + `chat.inbound.update` (image
  ready/error async) intacts, même event/clé -> cadence bulle préservée.
- Acquis vision Lot 1/2 préservés (bloc vision natif, ref bus, magasin éphémère) : seul le
  TIMING/COMPTE de la livraison agent change, pas le format.

Vérif (test:vision + test:sec, tous verts 22/08) :
- connecteur à sec : une photo publie 0 channel-in au moment de la réception, 1 SEUL après traitement
  (succès = caption+attachments+image{ref} ; download KO = caption+attachments+image{error:download} ;
  sans magasin = caption+attachments sans bloc image).
- e2e réel : l'inbox agent porte EXACTEMENT 1 channel-in pour le message photo (témoin explicite de
  la livraison unique), et il porte l'image (pas un file_id-seul). Aucun tour "je ne peux pas".
- Régression : vocal STT + texte pur OK ; bulle d'affichage intacte (pipeline + baseline
  messages-telegram inchangée, display non touché) ; test:vision 20/20 ; test:sec vert.
- MAJ tests qui supposaient le #1 sync : test-messages-telegram (photo = 0 sync puis 1 async),
  test-vision-connecteur (2 livraisons -> 1 ; cas sans magasin = caption+attachments, plus "inerte").

Contrepartie assumée / non-fait : perte au crash mid-download (fenêtre sub-seconde, option A). Si
zéro-perte requis un jour -> option B (file photo persistée, parité STT complète), non retenue ici.

## 0-nonies. Bus : état "consommé" persistant, avancé à la fin du tour (2026-08-22) - LIVRÉ

> Objectif (remonté par la recette live 22/08, décision Matteo (a) implicite, ordre Jarvis
> 2026-08-22-0934) : le bus livrait "au moins une fois" mais n'avait AUCUN état "consommé" persistant -
> le curseur avançait à la POUSSÉE (bus.ack à l'injection, injectInbound), pas à la consommation réelle.
> Deux faces : PERTE (agent reset/coupé après poussée avant traitement -> "livré" mais oublié -> jamais
> re-poussé au réveil -> perdu, les 2 sondes jarvis) ; DOUBLON (re-poussé sans marquage lu -> re-traité ;
> le seul dedup de l'agent = l'id dans son contexte, effacé à tout reset).

Décision figée (Matteo, (a) implicite) : le superviseur marque consommé quand le TOUR de l'agent qui a
reçu le message se termine (signal `idle` du child, sur `result` SDK). Zéro action agent. Crash/reset
avant fin de tour -> non consommé -> re-livré au réveil. Décisions annexes : garder les signaux
"vu"/bus.injected à l'injection (reçu != consommé) ; agent qui hang (n'idle jamais) -> re-livré plus tard
(at-least-once) ; échec rare d'écriture de l'ack -> re-livré (at-least-once, contrat du bus).

Livré (supervisor.mjs) : injectInbound n'appelle PLUS bus.ack ; il accumule les ids injectés sur
`entry.enTraitement` (garde bus.injected + réaction "vu"). Le handler `idle` acke tout `entry.enTraitement`
(= marquage consommé persistant, cursor.json) AVANT flushPending, émet `bus.consomme`, vide enTraitement.
L'exit reste inchangé : les ids non ackés restent non ackés -> re-livrés au prochain subscribe
(deliverPending redélivre les non-ackés). La persistance = cursor.json, écrite SEULEMENT à l'idle -> un
crash agent OU superviseur mid-tour laisse tout non consommé. Levier de falsif
`consommation-a-l-injection` (re-acke à l'injection). Le stub spy-child envoie désormais `idle` après un
bus-in (modélise un agent qui traite ; sans idle, le curseur n'avance jamais - c'est le nouveau modèle).

Sémantique : tour mono ou multi-enveloppes -> toutes ackées à l'unique idle du tour ; crash mid-tour
(avant idle) -> rien acké -> tout re-livré. Le curseur EST le dedup, porté par le BUS, survit au reset
du contexte agent (fin du doublon). Portée : agents (le handler idle est agent-only ; les connecteurs
gardent leur ack de channel-out).

Vérif (test:consomme + test:sec verts 22/08) :
- e2e CONSOMMÉ : message reçu -> idle -> acké (curseur) ; au réveil (stop/start) PAS re-livré (fin du doublon).
- e2e CRASH mid-tour : message reçu, agent sans idle (NO_IDLE), tué -> NON acké ; au réveil EST re-livré
  (reproduit la PERTE de la recette puis la tue - zéro perte).
- **Falsification (règle 9)** : levier `consommation-a-l-injection` -> le message crashé-mid-tour est acké
  à l'injection -> NON re-livré au réveil -> la PERTE réapparaît (le vecteur no-loss rougirait). La garde
  vue mordre.
- Régression : cold-start/réveil (#73), vision, batch (spy-child idle), reinjection verts ; test:sec vert
  (le flake DODO-0 sous charge reste, sans lien). NB : test-crash (vrai LLM, hors test:sec) est un no-op
  vis-à-vis de ce lot (0 injection bus -> enTraitement toujours vide) ; son lenteur/hang standalone est
  la latence LLM, pas cette révision.

Interaction Point 2 (image, PR #74) : NULLE au niveau CODE (celui-ci = supervisor.mjs ; #74 = connector.mjs).
Seul BACKLOG.md est partagé (les deux ajoutent une section en fin) -> conflit trivial au 2e merge, résolu
en gardant les deux sections.

## 0-quinquies. Commandes CC natives (UI + Telegram) 2026-08-26 - CAMPAGNE COMPLETE, MERGÉE (PR #83 Lot 0, #84 Lot L1, #85 Lot L2, toutes le 26/08) ET DÉPLOYÉE le 09/09

> Objectif (go Matteo, ordre Jarvis `2026-08-26-1222`) : declencher les slash commands
> Claude Code (/clear, /eod-digest, /journal, /sync-agents, /briefing...) REELLEMENT sur les
> agents hebergees, depuis (1) l'UI Berlioz et (2) Telegram, pour n'importe quel bot/agent.
> Decisions verrouillees Matteo : UI large / Telegram allowlist curee ; /clear = clear +
> re-boot auto ; un bot = SON agent (V1, `connectorForAgent` confirme 1 connecteur -> 1 agent).

Phase 0 analyse-d'abord (order-blocked, validee Jarvis a sa main @570f193) : refs des 2 scouts
re-validees, mecanisme /clear grounde, FLAG routage-sortie-Telegram leve (le chemin brut
`{type:"send"}` ne cree pas de channel-in -> pas de cle `chat_id` ; la sortie normale agent->TG
resout le chat_id via `bus_publish reply_to` -> channel-in d'origine, supervisor.mjs:647-687 ;
parade validee = capture du tour + livraison au chat, pattern `askBilan`). Ordre des lots
tranche : Lot 0 (primitive clear+reboot) -> L1 UI -> L2 Telegram.

- **Lot 0 : primitive `clearAndReboot` + preuve** - FAIT (2026-08-26).
  `clearAndReboot(slug)` (supervisor.mjs) : envoie "/clear" (intercepte par le harnais claude_code),
  ATTEND la confirmation = un event `session` avec un `session_id` CHANGE, PUIS injecte le tour de
  reboot (texte GENERIQUE, s'appuie sur l'auto-routine du CLAUDE.md de CHAQUE agent, aucune routine
  codee par agent). L'ORDRE est la garantie : un reboot pousse avant la reset serait efface avec le
  fil. Expose en RPC `agent.clear-reboot` (l'UI L1 et Telegram L2 passeront par cette meme porte).
  - MESURE d'ancrage SDK (sonde jetable probe-clear, 26/08) : injecter "/clear" dans l'entree
    STREAMEE EST intercepte -> nouvelle `system/init`, `session_id` CHANGE. Observable fiable et
    `source`-INDEPENDANT (le champ `source` est ABSENT du hook, mesure 24/07 re-confirmee : rien
    ne doit en dependre). SDK mesure = 0.3.215.
  - FALSIF (regle 9, a sec, 0 SDK) : `test-clear-reboot.mjs` (enfant stub `test/clear-reboot-child.mjs`
    qui reproduit le signal session-change). Vert sans levier ; ROUGE sous
    `ROSTER_SABOTAGE=clear-reboot-sans-clear` (C1/C3/C4/C5 tombent : pas de /clear avant le reboot,
    aucun changement de session). Registree dans `test-falsification.mjs` (cas CLEAR-REBOOT). Dans
    `test:sec`.
  - PREUVE LIVE (2 sessions haiku reelles, `test-clear-reboot-live.mjs`, falsifiable par
    DISCRIMINATION) : AVEC /clear le contexte `Messages` CHUTE **8509 -> 110 tokens** (mesure JUSTE
    apres le clear, avant tout nouveau tour), `session_id` change, un fait pose avant est OUBLIE
    ("INCONNUE") ; SANS /clear (controle) **8717 -> 8787**, session INCHANGEE, fait RETENU
    ("Turquoise"). `/clear` discrimine bien.
  - Gate : `tsc` + `vite build` + `test:sec` verts (26/08).
- **L1 UI (portee large)** - FAIT (2026-08-26). La palette fusionne slash commands + skills en
  commandes cliquables, DEDUP par nom (le slash gagne, garde sa description ; un skill n'a qu'un
  nom -> description:null). Helper pur `src/lib/palette-commandes.mjs` (fusionnerCommandes +
  estCommandeClear) + son `.d.mts`. `AgentPane.tsx` consomme la fusion ; `mesureAbsente` vrai
  seulement si slash ET skills vides. "/clear" depuis l'UI route vers le RPC agent.clear-reboot
  (Lot 0), pas un chat.send brut (`useRoster.send`).
  - FALSIF (regle 9, unitaire par INJECTION, patron Lot 7) : `palette-commandes.test.mjs` 7/7 dans
    test:unit. fusionnerSkills:false -> les skills disparaissent ; dedup:false -> un nom commun en
    double. Les deux leviers changent la sortie (garanties skills-cliquables + dedup falsifiables).
  - PREUVE LIVE E3 (`test-l1-live.mjs`, skill custom jetable, falsifiable par discrimination) :
    "/pingtest" DISPATCHE le skill (le jeton PONG-SKILL-OK sort) ; un nom INCONNU rend "Unknown
    command" (pas de jeton). Le skill apparait dans `supportedCommands()` (45 commandes). Confirme
    que "/nom" dispatche un SKILL en hebergee (Lot 0 avait prouve le built-in /clear).
  - /clear vide le contexte : prouve LIVE en Lot 0 (Messages 8509 -> 110 tokens) ; l'UI route vers
    ce meme agent.clear-reboot, routage teste par estCommandeClear. Pas de verify-web (ADR 25/08).
  - Gate : tsc + vite build + test:unit (103) + test:sec verts (26/08).
- **L2 Telegram (allowlist curee, universel)** - FAIT (2026-08-26). Interception dans la BASE
  `TelegramConnector.handleUpdates` (APRES le gate pairing, AVANT le publish channel-in) : un
  message "/nom" de l'allowlist est dispatche NATIVEMENT a l'agent lie par le callback
  `executerCommande` (chemin BRUT, PAS le bus qui enrobe `[BUS]`), et sa sortie est LIVREE au chat
  d'origine (flag D : `capturerTour` cote supervisor, patron `askBilan`). Hors allowlist -> refus
  court (DEFAUT-DENY). Allowlist SOURCE UNIQUE `src/telegram/commandes-allowlist.mjs` (+ parser
  `nomCommande` maison, pas les entities bot_command car nos skills ont des tirets). "/clear" depuis
  Telegram est route cote supervisor (`executerCommandeTelegram`) vers agent.clear-reboot (comme
  l'UI), pas un /clear nu.
  - UNIVERSEL : le code vit dans la classe de BASE, tout bot en herite et dispatche a SON
    `this.agent`.
  - FALSIF (regle 9) : `test-commandes-telegram.mjs` (a sec, connecteur mocke). (a) DEFAUT-DENY :
    vert sans levier, ROUGE sous `ROSTER_SABOTAGE=allowlist-telegram-ouverte` (une commande hors
    liste passe -> le test defaut-deny tombe). Cas COMMANDE-TELEGRAM-ALLOWLIST dans
    test-falsification. (b) UNIVERSALITE : STRUCTURELLE, prouvee dans le meme vecteur (un 2e
    connecteur -> 2e agent, meme code de base). Dans test:sec.
  - Gate : tsc + vite build + test:sec verts (26/08). Pas de verify-web (ADR 25/08).

## 0-decies. backlog_push surface au boot de tout agent heberge (surfacage hote, 2026-08-27) - LIVRE

> Verifie a trois mains le 27/08 (grep Jarvis : 0 reference dans les 4 CLAUDE.md + lecture Claudette
> sur `main` 064512e + `ps`) : l'outil `mcp__roster-bus__backlog_push` (Lot A, 26/08) existe et marche
> bout en bout (agent -> IPC `backlog-out` -> `poserInstantane` -> `planning.projection`), mais AUCUN
> agent ne l'appelait a son boot. La ligne n'etait surfacee ni dans le prompt systeme de montage
> (`agent-child.mjs`, qui ne surfacait que `bus_publish` et `arbitrage_poser`), ni dans aucun CLAUDE.md.
> Consequence mesuree : la colonne Backlog reste vide tant qu'aucun agent ne pousse.

**Arbitrage Matteo (27/08, vocal) : surfacage SEUL, pas de tour de boot injecte cote hote.** Motif :
demarrer ou utiliser un agent, c'est lui envoyer un message, donc il tourne un tour ou la ligne
s'applique ; un tour de boot force ne ferait que dupliquer ce premier tour pour un tour de quota. Le
re-push apres un `/clear` est porte par le meme surfacage (fil vide, cartes retirees par le Lot B, le
prochain message re-pousse). **Le pivot mesure, tranche avant le code** : un agent heberge cold-start
ne tourne AUCUN tour tant qu'on ne lui injecte rien (`messageGenerator` bloque sur file vide,
`agent-child.mjs` ; `startAgent` n'injecte rien au cold start, `supervisor.mjs`). Le surfacage seul
suffit donc dans le modele "on l'utilise = on lui parle".

- [x] Catalogue extensible `CAPACITES_NATIVES_BERLIOZ` (`agent-child.mjs`) : `bus_publish`, identite,
  `arbitrage_poser`, `backlog_push`. Ajouter une capacite native surfacee au boot = ajouter une entree,
  sans toucher a l'assemblage du prompt (exigence d'extensibilite de Matteo pour les futures commandes
  natives Berlioz).
- [x] Surfacage `backlog_push` : QUOI (instantane COMPLET des chantiers courants), REF (courte, stable,
  la MEME d'un push a l'autre), MOMENT (au boot une fois le contexte recharge ; re-push au changement ;
  no-op si aucun chantier).
- [x] Falsif (regle 9) : levier `backlog-boot-non-surface` (`sabotage.mjs`) retire la SEULE ligne
  `backlog_push` -> `test-backlog-surface.mjs` rougit (S2), les surfacages voisins restant verts (S1)
  pour rendre le rouge attribuable. Enregistre comme cas `BACKLOG-BOOT-SURFACE` dans
  `test-falsification.mjs`. Mesure : normal exit 0 / sous levier exit 1 (S1 vert, S2 rouge).
- [x] Test deterministe (a) : `test-backlog-surface.mjs` (a sec via `buildSessionOptions`), branche dans
  `test:planning` + `test:sec`. Le chemin (b) IPC `backlog-out` -> planning etait DEJA couvert a sec par
  `test-porte-backlog.mjs` (deja dans `test:sec`) : non duplique.
- [ ] Preuve LIVE (un agent heberge REEL qui pousse EFFECTIVEMENT au boot) : DIFFEREE au premier agent
  heberge reel (acte avec Matteo le 27/08). Aujourd'hui les 4 agents tournent standalone, Berlioz les
  OBSERVE via claude-peers ; `backlog_push` n'existe que pour un agent heberge (`roster-bus` monte
  in-process dans `agent-child`), donc "tous les agents poussent" suppose la migration d'hebergement
  (section 2), pas ce lot.
- Gate : statique (`tsc` + `vite build`) + `test:sec` + falsif regle 9. Pas de verify-web (host-side
  sidecar, ADR 25/08).

## Cloture - chantier "refonte planning" (2026-08-27)

Chantier CLOS le 27/08 (validation Matteo). Il couvre : refonte 4 colonnes + kanban (l'agent devient un badge, fin du chevauchement), les Lots A-D de la projection vivante, et `backlog_push` surface au boot.

- **Livre + deploye** : `backlog_push` surface au boot de tout agent heberge (PR #88, prod `d050f19`). Voir section 0-decies. Structure extensible `CAPACITES_NATIVES_BERLIOZ` en place pour accueillir les futures commandes natives Berlioz au boot.
- **RESOLU le 04/09 (Form 2 git-at-read + cutoff legacy, decision Matteo, chantier nettoyage-planning L3).** Diagnostic d'origine confirme a la MESURE avant le fix (~/AgentDesk : 0 enveloppe merge-done, 0 merge_sha, 0 head_sha -> tout le stock Livree actuel est legacy). FIX LIVRE (aggregate.mjs) : `order-done` porte `head_sha` (git rev-parse HEAD au done, branche deja poussee) ; `enrichirSurMain` derive `sur_main` du git sur CE sha (`merge-base --is-ancestor origin/main`, marche post `--delete-branch` car le sha reste ancetre du merge commit ; COUPLE a `--merge` : un `--squash` reecrit le sha -> `sur_main` reste false -> la carte SURVIT visible, pas de disparition a tort - cas G2) ; `calculerArchivee = head_sha ? [sur_main && done_at jour-precedent] : [done_at < CUTOFF 2026-09-04]` -> le vieux stock legacy se vide d'un coup, le futur passe par la garde git. G FALSIFIABLE 4 cas + 2 leviers (`test-livree-sur-main.mjs`). **A SUIVRE (2 items) :** (1) CONVENTION `head_sha` : l'agent emetteur d'`order-done` doit inclure `git rev-parse HEAD` dans le payload - c'est une convention cote AGENT (CLAUDE.md / flux /order), PAS du code Berlioz ; le legacy est couvert par le cutoff, la convention sert le FUTUR ; a documenter/adopter. (2) `merge_sha`/`merge_done_at`/handler `merge-done` : VESTIGES (Form 2 les remplace, plus aucun lecteur) -> retrait dedie (touche aggregate init/handler + enum TYPES + agentHost type + partition mobile). Laisses en place ce lot pour rester dans le scope "brancher head_sha + cutoff". Diagnostic d'origine garde comme TRACE : le badge "sur main" de la colonne Livree derivait du signal `merge-done{order_id, merge_sha}` sans AUCUN producteur (absent de l'enum `bus_publish` d'`agent-child.mjs`) ; la forme robuste (git AU READ via une ref portee par order-done) etait deja esquissee ici et reclassee migration ; Form A (agent heberge emet merge-done) ECARTEE comme fragile.
- **Reste des surfaces = live-differe deja cable, marche une fois les agents heberges, RIEN a cabler** : En cours via le plan vivant (capture TodoWrite du stream, `state.mjs`), Bloquee via arbitrage (`arbitrage_poser` surface, heberge-only, `supervisor.mjs:4038-4046`), relais 2e carte (downstream `backlog_push`, `projection-planning.mjs:16-18`), reset quotidien (derive on-read via `enrichirSurMain`, pas de cron hote).

## Cloture - chantier "page Projets = reflet du dossier" (2026-08-27)

Chantier CLOS le 27/08 (validation Matteo). La page detail d'un projet devient le reflet honnete de son dossier sur le PC : ses documents, son activite et sa composition sont DEDUITS (scan de la racine, git local), plus saisis a la main. Quatre lots, tous livres, verifies a la main par Jarvis (par lecture), mergés et deployes. Prod = `c5bbd9e`.

- **Lot 1 - scan host-side / assets (PR #90)** : les assets sont DECOUVERTS en scannant la racine du projet (`scan.mjs`, nouveau champ `racine` dans `project.json`, defaut `repos[0]`) et references en place, zero copie. Exclusion des dossiers techniques (`.*` + node_modules/dist/build...), liste blanche de types documents. Ancien magasin cure `assets.jsonl` abandonne ; attache manuelle retiree (UI + verbe + outil agent + consignes intendant). Preview re-cablee sur la regle exacte du scan (jamais un prefixe, liens symboliques refuses). `logoDe` re-pointe sur le scan. En-tete : statut (Actif/Archive) + date de creation.
- **Lot 2 - backlog registre durable (PR #91)** : `deriverRegistre` dans `buildDigest` -> `digest.backlog {fait (fini + date), a_faire (ouverts + chantiers)}`, groupe par agent, distinct du PLANNING ephemere (separation STRUCTURELLE : le magasin de planning n'est jamais passe a `buildDigest`). Section UI desktop + mobile.
- **Lot 3 - retrait de Prevu (PR #92)** : la section Prevu faisait double emploi (ordres ouverts deja dans le Backlog, court terme sur le Planning). Retiree desktop + mobile APRES avoir mesure que rien ne se perd (couverture Prevu -> Backlog prouvee, test D14) et que `digest.prevu` garde un consommateur (le brief des rituels, `render.mjs`) - la derivation est donc conservee, seul l'affichage est retire.
- **Lot 4 - metadonnees derivees en-tete (PR #93)** : langages % facon GitHub (`scanLangages`, poids bytes, meme exclusion que le scan assets, top 4 + bucket "Autres" -> barre a 100%), statut derive de l'age du dernier commit (Actif <=7j / Inactif <=30j / Archive >30j, ou flag), derniere activite. En-tete desktop + mobile.

Falsif regle 9 : nouveaux leviers `scan-laisse-passer-code`, `scan-entre-dossier-technique`, `registre-clos-reste-a-faire`, `statut-ignore-age` (reels, per-cas, dans `test-falsification`) ; la separation registre/planning et la fraicheur du reflet sont STRUCTURELLES (temoins positifs, pas de levier artificiel). Gate par lot : `tsc` + `vite build` + `test:sec` foreground + falsif per-cas. Le run complet `test:falsify` (tue par WSL) est verifie par lecture.

**Reste (migration-gated, W1)** : le backlog registre se remplit de VRAIS ordres seulement quand la coordination passe dans Berlioz - `order.dispatch` n'est servi que par le stdin du superviseur, qui appartient au shell Tauri en prod, donc non joignable en standalone (meme classe que `backlog_push` et le badge "sur main"). Le Bloc 3 (Jarvis `/order` -> `order.dispatch` dans Berlioz) est donc reporte a la migration. Le code du registre et sa falsif n'en dependent pas : la structure est prete, la donnee viendra.

**Test visuel Matteo** : prevu ce soir (non bloquant) - assets + langages + statut + backlog rendus depuis un vrai dossier.

## 0-terdecies. Pendants post-crash WSL + chantier migration Windows-native (2026-08-29)

> Nuit du 28 au 29/08 : WSL a plante (probablement OOM), coupant Jarvis et Claudette.
> Reprise via `claude --resume` (contexte intact, nouveaux peer IDs). Cette section regroupe
> les PENDANTS a ne pas oublier du crash (demande Matteo, relayee par Jarvis) et acte le GO du
> chantier migration Windows-native.

> **CLOTURE SESSION 2026-08-31 (bilan du jour, passe backlog Claudette - demande Matteo).** Etat
> exact a la cloture ; items ouverts avec leur mesure.
>
> MERGE aujourd'hui sur main :
> - 3.2 loopback Option A (family-match IPv4) : PR #115 (1030aa4), re-test live VERT 31/08 (ESTAB
>   127.0.0.1<->127.0.0.1, differentiel vs ::1 du 30/08).
> - Automatisations (Reglages 3/5, chantier Claudette 2) : PR #116 (4fe71b2), mergee 30/08.
> - Fix livraison Telegram proactif v2 (repli ownerChatId, chantier Claudette 2) : PR #121
>   (72b5736), prouve live 31/08 (envelope sans chat_id -> repli owner -> telegram_message_id:138,
>   recu par Matteo).
> - Orphelin moteur app-close (ordre 0813) : FIXE par watchdog WS-disconnect, PR #123 (f613985),
>   prouve live 31/08 (moteur s'auto-termine a la fermeture + berlioz.exe exit en prime ;
>   differentiel vs main-sans-watchdog qui survivait, meme topologie interop).
> - Backlogs/docs : orphelin moteur #122 (16827dc), flake qmd #124 (ab7acd4), recette cutover #117,
>   audit 3.3 #118, conception #119.
>
> OUVERT (chaque item sa mesure) :
> - **Bug qmd-orphelin de SUITE de tests** (entree dediee plus bas, #124) : DETERMINISTE - la suite
>   test:sec regenere l'orphelin qmd sur :9800 -> EPIPE crash superviseur -> `test-channel-list:88`.
>   Watchdog EXONERE par controle positif (test:sec watchdog inerte -> echoue a l'identique).
>   -> /order dedie, decision Matteo (structurel supervisor.mjs, hors PR watchdog).
> - **3.4 cutover final** : recette prete (#117), reste le RACCOURCI Windows de Matteo vers
>   `target\release\berlioz.exe` (build --no-bundle, C: sature -> pas de .msi) + validation qu'il
>   retrouve tout, WSLg en repli non-destructif. Batche a son retour. Le moteur porte deja le
>   watchdog (main f613985) -> ouverture/fermeture propres.
> - **Reglages > Regles** : SUPPRIMEE le 04/09 (Option B, decision Matteo). La surface etait
>   semi-inerte : `allowrules` DECOUPLE du gate live (decisionOutil `agent-child.mjs:531-540` ne lit
>   jamais readRules ; `hub.request`, seul lecteur d'allowrules, n'etait appele que par la branche
>   `approval-request` MORTE en `permissionMode:auto` + `approval.seed` test-only). Retiree des DEUX
>   cotes (naissance scope:always UI/Telegram/Discord ET reprise UI/RPC/allowrules) pour ne pas laisser
>   d'orphelin ; file once-approval CONSERVEE (decor de ~11 vecteurs). Branche
>   `feat/berlioz-reglages-suppression-regles` (lots 1-6). Temoin G2 `sidecar/test-regle-durable-retiree.mjs` :
>   vert@branche / rouge@85a56ff. Reglages passe de 5 a 4 surfaces.
> - **Reglages > Vue mobile** : NON COMMENCE - derniere surface restante (Reglages 4/4 apres suppression de Regles).
> - **Micro-fix commentaire faux `agent-child.mjs:50/571`** (regle 13, a faire APRES le merge du chantier
>   suppression-Regles) : le commentaire affirme que le centre d'approbation reste "vivant par le chemin
>   MANUEL (approval.seed)" - or `approval.seed` n'a AUCUN appelant front/live (seuls des vecteurs de test
>   l'appellent). A reformuler en micro-commit SEPARE ; le faire dans le chantier casserait la preuve G1
>   (gate live intact par non-modification d'agent-child.mjs).

- **PENDANT - moteur prod Berlioz a relancer** : le moteur (supervisor + agents) tournait avant
  le crash et est mort avec WSL. Mesure : au reboot, aucun process supervisor prod vivant (verifie
  a `ss`/`ps` ce matin, seul le supervisor du dev-bridge SPIKE tournait, pid 5755, tue depuis). A
  relancer separement quand Matteo veut reprendre l'exploitation. Le spike n'en dependait pas.

- **PENDANT - deploiement + recette Canaux** : les 4 lots du chantier "Reglages > Canaux" sont
  MERGES sur main (7bdec9c, PRs #102-105, toutes le 28/08) et DEPLOYES le 09/09 (le deploy du 09/09 a
  mis en vigueur main HEAD 1a96d41). Le deploy differe depuis le 28/08 (decision Matteo, option 2 :
  batch) est donc CONSOMME ; la recette live reste a faire. Recette telephone
  a prevoir pour ce qui sort du perimetre headless (le WSL tue les suites navigateur : temoin visuel
  = recette live, ADR 25/08). Detail des lots : section 0-duodecies ci-dessous.

- **PENDANT - nettoyage du spike Windows-native** : branche `spike/berlioz-windows-webview2-b`
  (commits 51fb839, 372b7e8, NE PAS MERGER) a supprimer une fois le verdict acte par Matteo (Jarvis
  donne le signal). Workspace jetable `/tmp/berlioz-spike` cote WSL : le `rm -rf` a ete GATE par le
  garde-fou ce matin (motif `rm -rf`), il est vide au prochain reboot de toute facon. Cote Matteo :
  `C:\berlioz-spike` (Jarvis lui dira). Disque C: sature a 6,8% signale par Jarvis (suivi vault).

- **CHANTIER migration Windows-native - GO Matteo le 29/08 (analyse-d'abord, petit a petit)** :
  verdict de faisabilite = JOUABLE, effort MOYEN, les 2 mesures fondatrices vertes (rendu WebView2
  dans une fenetre Windows native + forwarding localhost WSL2->Windows, pid reel 5755 traverse).
  Trace complete : `docs/faisabilite-app-windows-native.md` (branche `docs/faisabilite-windows-native`,
  commit 1da47bd, non merge - en attente decision PR/vault ; Jarvis capitalise aussi dans le vault).
  Phase 0 a cadrer (spec par Jarvis, puis /order analyse-d'abord, pas de code avant checkpoint + GO
  Matteo) : chemin A (app spawn le moteur via wsl.exe, single-entry) vs chemin B (app -> WS vers
  moteur WSL independant) POUR LE PRODUIT ; pont WS de prod (multi-client DURCI, PAS le POC
  mono-client du dev-bridge - le serveur mobile 8792 est un precedent) ; launcher/packaging Windows
  + garantie que le moteur WSL est up ; STT cote WSL ; boucle de dev ; plan incremental depuis main
  7bdec9c (garde TOUT le travail Canaux). Cout toolchain = one-time par machine (Rust + VS C++ +
  Windows SDK, 2 pieges PATH/composant), documente dans le verdict. NON-VERIFIE a ce jour : le build
  EMPAQUETE (`tauri build` -> .exe/.msi) n'a pas ete produit, seul `tauri dev` l'a ete.

- **Lot 3.3 - STT-live : AUDIT (29/08) + PREUVE LIVE (30/08) - CHECKPOINT ATTEINT** (ordre
  `2026-08-29-2101-claudette-berlioz-lot3-3-stt-live`). Audit verifie par Jarvis, puis 2 preuves
  live vertes (3.3 STT + 3.2 forwarding). Branche `docs/berlioz-lot3-3-stt-live-audit` docs-only,
  NON mergee (les 2 correctifs proposes + le finding IPv6/IPv4 sont foldes au prochain lot de code).
  - **VERDICT : le chemin STT -> front TIENT apres le fix `choisirCanalEnvoi` (3.1c) et le
    passage moteur-foreground (3.1b). Aucun code structurel requis.** La transcription est un
    PUSH moteur -> front (`connector.emit` -> `supervisor.mjs:563-564/129` stdout ->
    `dev-bridge.mjs:49-53` -> WS -> `agentHost.ts:1116` `onData` -> `:1249-1250` listeners ->
    `useRoster.ts:410-416` reducer -> `Conversation.tsx:66-82` rendu). Ce push est INDEPENDANT
    de `choisirCanalEnvoi`, qui ne route que les REQUETES sortantes front -> moteur
    (`agentHost.ts:1213`, `transport-ws.mjs:66-70`) : le bug 3.1c (`agent.list` misroute vers le
    stdin du child) etait sur le canal requete, pas sur le push. Le fix mono-client
    (`doitReconnecter`, `transport-ws.mjs:35-37`) garantit UNE seule socket -> le push
    mono-client (`dev-bridge.mjs:56-72`) atteint le front.
  - **Regle 9 intacte de bout en bout (STT rate -> echec VISIBLE, jamais un vide muet).**
    Engine : `stt.mjs:10-11/64-67` (jamais de `text` vide silencieux) ; `connector.mjs:727-736`
    (envelope agent : `text:""` mais `transcription.error` present) ; `connector.mjs:745-755`
    (affichage : `state:"error"`). Config absente : `supervisor.mjs:3253-3256` (existence
    re-verifiee -> `stt=null`) -> `connector.mjs:688-690/100-104` (`transcribe=null`) ->
    `state:"error"` IMMEDIAT (pas de download, pas de 2,5 min). Front : `Conversation.tsx:76-78`
    rend "transcription impossible".
  - **Mesures (29/08, ca38388), cf `docs/RUNBOOK-lot3-3-stt-live.md` sect. 0 :** unit
    `chat-inbound.test.mjs` + `transport-ws.test.mjs` = 15/15 PASS (merge etat error + routage
    post-pivot) ; pipeline reel `test-messages-telegram-pipeline.mjs` = PASS (vocal ->
    `chat.inbound.update {state:"done"}` par supervisor + boucle reels). Falsif engine-side
    G-STT (`test-stt-e2e.mjs` cas 3/4) : POINTEE sur la trace du 29/08, code `stt.mjs` inchange
    depuis le 20/08, NON rejouable ici faute de fixture `.oga`. Ressources STT bundlees presentes
    dans `src-tauri/stt-resources/{berlioz-stt,ggml-distil-fr.bin}` -> STT fonctionnel en chemin
    B (le lanceur `dev-bridge.mjs:29-36` pose l'env, `deploy-stt.sh`/chemin A non requis).
  - **PREUVE LIVE - 2026-08-30 (session PC Matteo, coord Jarvis) - 3.3 PROUVE DE BOUT EN BOUT.**
    - **3.3 positive VERTE (triple temoin) :** vocal FR reel au bot tg-test1 (-> agent `jarvis`) ->
      (1) bus msg 111 `text="Et tu peux lire mon vocal ou pas aussi ?"` +
      `transcription{engine:berlioz-stt, duration_s:2.65, corrections:[]}` (corrobore Jarvis a
      l'outbox) ; (2) push etabli headless (emit `connector.mjs:741->745` deterministe + WS ESTAB) ;
      (3) rendu front temoigne SCREENSHOT Matteo (bulle transcrite, conv jarvis, Roster.exe natif).
      Teste sur l'etat chaud (moteur foreground app-driven 87474/87495), pre-flight headless vert
      (STT arme sur le moteur vivant via `/proc/87495/environ`, tg-test1 en poll actif, workspace
      `~/AgentDesk`, queue STT vide) -> pas de faux negatif de setup.
    - **3.3 falsif regle 9 VERTE :** down-first (kill 87474/87495 corrobore DOWN), `mv
      stt-resources -> .OFF`, relance -> moteur FRAIS 100314/100337 (G-wake re-prouve, 3e build) ->
      `existsSync` echoue -> `stt=null` -> vocal -> front "transcription impossible" (SCREENSHOT
      Matteo, agent nomme "STT non configure cote Berlioz"). Echec VISIBLE, causation tight
      (STT off mesure -> failure visible). `stt-resources` restaure apres (binaires intacts).
    - **3.2 loopback : forwarding VERT + FINDING IPv6/IPv4 (regle 13, catch Jarvis, valide a ma
      main).** Bind test `ROSTER_BRIDGE_HOST=127.0.0.1` (workspace temp) confirme `ss` =
      `127.0.0.1:8790` des 2 cotes ; `Test-NetConnection localhost -Port 8790` cote Windows =
      `TcpTestSucceeded:True` sur `127.0.0.1` -> le forwarding Windows->WSL ATTEINT le bind
      loopback. MAIS la meme sortie porte "TCP connect to (::1:8790) failed" : l'app se connecte via
      `ws://localhost:8790` qui resout `::1` en premier sous Windows (mesure Jarvis : ESTAB
      `[::1]:42564<->[::1]:8790`), or notre bind etait IPv4-SEUL -> `::1` non servi. **Consequence
      pour le lot de code : "bind loopback" != "bind 127.0.0.1 IPv4 seul".** Un prod
      `ROSTER_BRIDGE_HOST=127.0.0.1` casserait la connexion `::1` de l'app. Il faut l'accord de
      famille d'adresse (dual-stack loopback, ou `::1`, ou forcer `BRIDGE_URL=ws://127.0.0.1` cote
      app, `agentHost.ts:851`) -> A TRANCHER + retester live au lot de code. Le forwarding est
      prouve ; seul l'accord de famille reste ouvert.
    - Cleanup live propre : temp bridge kill (no-orphelin verifie, ports libres), `stt-resources`
      restaure, repo sur branche audit working-tree clean. Note headless : la suite navigateur
      (`visual-messages-telegram.spec.mjs`) reste tuee par WSL (ADR 25/08), d'ou le temoin front =
      screenshot Matteo.
  - **Observation de conception (PRE-EXISTANTE, pas un blocant 3.3, pas une violation regle 9) :**
    la bulle vocale au front est ephemere (`connector.mjs:109-111`, etat en RAM), le job STT est
    durable (file). Si l'app se ferme (moteur foreground tue) ou le front se recharge PENDANT la
    transcription (~2,5 min), au retour le moteur rejoue le job et emet `chat.inbound.update`,
    mais aucune bulle en attente ne porte la cle -> `mergeInboundUpdate` la laisse tomber en
    silence (`chat-inbound.mjs:42-43,57`). L'AGENT recoit la transcription (bus durable), le
    FRONT n'affiche RIEN pour ce vocal. NON introduit par le pivot : le chemin A (stdio) tue
    aussi le moteur a la fermeture, et l'etat front est ephemere dans tous les modeles. A
    durcir plus tard (rejouer une bulle a l'ouverture pour les jobs STT en file), hors 3.3.
  - **Finding regle 13 (derive doc, non corrige) :** l'entete de `sidecar/dev-bridge.mjs:1-4`
    dit "Pont de dev NAVIGATEUR (sans Tauri)", or ce fichier EST le lanceur foreground de prod
    en chemin B (`src-tauri/capabilities/default.json:32`, `agentHost.ts:1038`). Ses commentaires
    Lot 1 (`:24-37`) refletent deja le role prod ; seul l'entete est perime. Correctif propose
    (1 ligne d'entete), a appliquer dans le lot de code, pas ici.
  - **Raffinement propose (non applique) :** la ligne G-STT de
    `docs/plan-phase0-migration-windows-native.md:375` arrete son levier a "env STT non transmis
    -> stt=null" (engine). Le prolonger jusqu'au FRONT : "-> stt=null -> `state:error` ->
    'transcription impossible' affiche". A trancher avec Jarvis.
- **Lot 3.2 - bind loopback (Option A) + correctifs - MERGE (PR #115, 1030aa4) + PROUVE LIVE 31/08** (ordre
  `2026-08-30-0035`, choix A valide par Matteo). Mergee sur main apres re-test live loopback VERT
  (31/08 : ESTAB 127.0.0.1<->127.0.0.1, differentiel mesure vs le ::1 du 30/08).
  - **Option A (accord de famille IPv4, deterministe).** Fin du finding IPv6/IPv4 du 30/08 :
    l'app se connectait via `ws://localhost` (resout `::1` sous Windows), un bind IPv4-seul la
    laissait sans reponse. Fix : IPv4 EXPLICITE des deux bouts, via une SOURCE UNIQUE
    `PONT_LOOPBACK_HOST` (transport-ws.mjs) -> l'accord de famille tient par CONSTRUCTION.
    - app : `agentHost.ts` `BRIDGE_URL` = `ws://127.0.0.1:${PORT}` (via `VITE_BRIDGE_HOST`
      defaut `PONT_LOOPBACK_HOST`).
    - moteur : `dev-bridge.mjs:22` bind defaut `PONT_LOOPBACK_HOST` (127.0.0.1) au lieu de `*`
      (toutes interfaces = RPC expose au reseau WSL). Gate historique "bind loopback qu'apres
      mesure du forwarding" LEVE (mesure live 30/08). ENGINE_SCRIPT/validator INTOUCHES.
  - **Garantie regle 9 falsifiable** : `sidecar/test-bind-family.mjs` (test:sec + test:family),
    3/3 vert - POSITIVE (l'app joint le bind PONT_LOOPBACK_HOST), FALSIFICATION (levier famille :
    bind `::1` = mauvaise famille -> l'app RATE avec ECONNREFUSED, temoin serveur vivant),
    predicat `clientAtteintBind` cale sur le reel (sonde 30/08). Le levier de prod reel est
    `ROSTER_BRIDGE_HOST`.
  - **Correctifs foldes** : 1) entete `dev-bridge.mjs:1-4` (regle 13 : disait "dev NAVIGATEUR
    seul", or c'est AUSSI le lanceur foreground de prod, cf default.json:32) ; 2) ligne G-STT du
    plan (`plan-phase0...md`) prolongee jusqu'au front ("stt=null -> state:error -> transcription
    impossible AFFICHE").
  - **Gate mesure (ca38388 + ce lot, 30/08)** : `tsc --noEmit` 0, `vite build` 0,
    test-bind-family 3/3, non-reg pont verte (`test-pont-ready-rejoue`, `test-pont-reel`,
    `test-channel-list` standalone). Note : un client ws Node sur `localhost` retombe en IPv4
    (Happy Eyeballs) -> joint le bind 127.0.0.1 ; c'est WebView2/Windows qui ne retombait PAS,
    d'ou le fix cote app. `test:sec` : run2 VERT (exit 0, 66/66 sur le batch node --test final,
    0 erreur) ; run1 avait floke sur test-channel-list ("pont injoignable" + EPIPE
    `demarrerQmdPartage`, course qmd partage/mono-client sous charge), NON reproduit run2 et
    test-channel-list vert en isole -> flake connu de la suite, pas une regression du lot.
  - **RESTE en LIVE (runbook `docs/RUNBOOK-lot3-2-loopback-retest.md`)** : app buildee Option A
    connecte le bind 127.0.0.1 (chemin B) + non-reg STT sur ce bind. Verdicts EN ATTENTE session
    PC. Falsif famille deja headless.

- **31/08 - ORPHELIN moteur a la fermeture de l'app : FIXE (watchdog WS-disconnect, PR #123 f613985,
  prouve live 31/08 - moteur s'auto-termine a la fermeture, root cause = propagation Win->WSL cassee)** : le moteur (dev-bridge 162307 + supervisor 162330)
  N'A PAS ete tue a la fermeture de l'app - Matteo a confirme l'app fermee partout, moteur toujours
  `LISTEN 8790/8792`, SIGTERM manuel requis (par Jarvis) pour le tuer. Contredit le no-orphelin
  "prouve 3x" du lot loopback (3.2/3.3 live, ou `pgrep supervisor` etait bien VIDE apres fermeture).
  A investiguer : soit l'app ne tue pas son enfant moteur foreground au close (regression du
  kill-on-close), soit moteur STALE reparente d'une session precedente (le 162307/162330 tournait
  depuis ~87 min = potentiellement une session anterieure au re-wake). ENJEU : c'est la PREMISSE du
  cycle de vie des autos/rituels (censees ne tourner qu'app OUVERTE) - si le moteur survit fermeture,
  les autos pourraient fire app fermee. Vu pendant le live-test du fix livraison Telegram (#121,
  31/08). Non mesure : lequel des deux mecanismes (kill rate vs stale reparente).

- **31/08 - FLAKE test:sec : orphelin qmd de SUITE (pre-existant, deterministe, SEPARE du fix
  watchdog ; a traiter par /order dedie)** : mesure du 31/08 pendant le fix orphelin app-close. La
  suite test:sec RE-GENERE un orphelin qmd a chaque run -> echec deterministe sur
  `test-channel-list.mjs:88` ("pont injoignable" + `Error: write EPIPE`). Deux sous-causes MESUREES :
  (a) les tests qui spawnent un pont font `bridge.kill()` (tue le dev-bridge) mais PAS le
  superviseur - qui ne sort pas sur fermeture de son stdin -> superviseur + son daemon qmd partage
  (`qmd --http --port 9800`) restent ORPHELINS et tiennent 9800 ; (b) le test SUIVANT dont le
  superviseur appelle `demarrerQmdPartage` ne peut pas binder 9800 (deja pris) -> le qmd exit ->
  `write EPIPE` non geree dans `supervisor.mjs:4964` -> CRASH du superviseur -> pont injoignable.
  Ironie : meme famille d'orphelin process que le fix app-close du jour, mais cote TEST. Ecarter le
  watchdog comme cause a ete PROUVE par controle positif (test:sec avec watchdog inerte, grace
  ~2,7h -> echoue a l'identique). Pistes de fix (structurel, coeur supervisor.mjs -> /order separe,
  hors PR watchdog) : soit les tests pont tuent aussi le superviseur (ou desarment le qmd via
  `ROSTER_SABOTAGE=qmd-http-partage-absent`), soit `demarrerQmdPartage` TOLERE un 9800 deja pris
  (se rebranche ou renonce proprement) au lieu de crasher sur EPIPE. Le second rend la suite
  robuste par conception.

## 0-duodecies. Reglages > Canaux : simplification (chantier) 2026-08-28 (4 lots MERGES sur main 7bdec9c, PRs #102-105 - CLOTURE en attente : deploy + recette live differes 28/08)

> Chantier "Reglages > Canaux". Decision Matteo 28/08 : Discord ABANDONNE, Telegram-only pour tous
> les agents jusqu'a nouvel ordre. La page marche deja techniquement -> chantier de SIMPLIFICATION
> UX, pas de branchement. Quatre axes valides : (1) creation par Managed Bots (Bot API 9.6, tap
> Telegram au lieu du collage manuel de token), (2) nom d'AFFICHAGE editable (setMyName), (3) canal
> TOUJOURS allume (retrait du start/stop user-facing), (4) fusion des deux composants front qui font
> le meme travail (CanalWizard + ChannelsPanel). Ordre 2026-08-28-1715 (analyse-d'abord). Phase 0
> re-verifiee a la main + verif croisee Jarvis : Managed Bots app-side = 100% HTTP Bot API, AUCUN
> MTProto (bots.createBot pas necessaire) ; toujours-allume orthogonal a la suspension idle du 20/08
> (poller dans le sidecar, agent dans un process enfant, le connecteur ne publie que sur message
> reel, connector.mjs:478/480/673). Sequence : A,B independants du bot manager -> lancables tout de
> suite ; C isole, preuve live bloquee tant que Matteo n'a pas monte un bot manager + Bot Management
> Mode ; D en dernier (absorbe B et C).

- **Lot A - nom d'affichage editable (setMyName)** - LIVRE (branche `feat/berlioz-canaux-a-setmyname`, en attente verif Jarvis). Backend seul, zero UI. `TelegramApi.setMyName({name, languageCode})` (absent avant : api.mjs n'avait que getMe/getUpdates/sendMessage/editMessageText/answerCallbackQuery/setMessageReaction). Nouveau verbe superviseur `channel.setName({connector, name})` qui applique PUIS rend la MESURE getMe qui suit - jamais le nom demande (meme honnetete que channel.info, supervisor.mjs). Distingue les 3 identites que l'UI confondait : slug interne du canal (le champ "nom", fige, supervisor.mjs:3193) / @username (fige a vie) / nom d'affichage (le SEUL editable, ce lot).
  - **G-nommage (setMyName change le nom REEL, prouve par getMe) - falsifiee.** Levier `nommage-sans-effet` (sabotage.mjs) : sous sabotage, channel.setName saute l'appel setMyName reel -> getMe rend l'ancien nom -> le temoin "le nom rendu == le nom demande" rougit. Test `test-canal-nommage.mjs` (N0 unite api + N1 verbe integration child+mock + N2 falsif) : clean -> N1 nom rendu == "Intendant Berlioz" + relecture getMe confirme + setMyName reellement appele cote API ; sabote -> nom rendu reste l'ancien + AUCUN appel setMyName (rougit). Mock etendu (setMyName + getMe.first_name reflete). Cable `test:nommage` + `test:sec` ; declare SORTIE_NON_ROUGE dans test-falsification.mjs (auto-falsifiant, exerce par assertion, pas un orphelin). Gate : test-canal-nommage 0, non-reg canal verte (test-telegram/channel-list/appairage-verbe/channel-ecoute), tsc --noEmit 0.

- **Lot B - canal TOUJOURS allume** - LIVRE backend-pur (branche `feat/berlioz-canaux-b-toujours-allume`, stackee sur A, en attente verif Jarvis). Perimetre affine (contre-proposition acceptee par Jarvis) : BACKEND SEUL. Le retrait UI start/stop + l'etat "cree, non demarre" sont absorbes en D (front reecrit, start/stop n'y reparait pas) - evite le travail jete, et l'etat intermediaire n'est jamais deploye (batch). Trois mecanismes : (1) `reprendreConnecteurs()` au boot demarre TOUS les canaux du disque (pattern reprendreMobile, tolerant : un echec de reprise n'empeche ni le boot ni les autres canaux), place avant supervisor.ready ; (2) `channel.create` auto-demarre BEST-EFFORT (si le demarrage echoue -> config sur disque + started:false, la creation ne casse pas) ; (3) `startConnector` IDEMPOTENT same-slug (rend le poller existant, jamais un 2e) pour que le front actuel create+start ne casse pas. `channel.stop` INTACT (verbe interne, retrait du bouton en D). Avant : aucun auto-start au boot (mesure : boucle de boot sans startConnector).
  - **G-toujours-allume (message a un canal jamais demarre a la main arrive) - falsifiee.** Levier `canal-no-boot-autostart` (sabotage.mjs) sur LES DEUX chemins (creation + boot) : sous sabotage le canal reste muet, channel.poll jette "connecteur inconnu", le message n'arrive pas -> le temoin rougit. Test `test-canal-toujours-allume.mjs` : B1 (create-autostart : message arrive sans geste), B2 (boot-autostart : survit au restart), B3 (falsif a dents mesurees : j'ai regarde B3 echouer levier inerte puis passer une fois cable), B4 (idempotence + verrou 1-token=1-poller PRESERVE). Cable `test:allume` + `test:sec` + SORTIE_NON_ROUGE.
  - **Anti-409 preserve (regle 13) :** la garantie 1=1 est test-telegram.mjs T2, PAS test-double-start (celui-la = dedup front AgentHost, non touche). L'idempotence ne touche que le garde meme-slug ; le verrou de TOKEN (slug != sur le meme jeton) throw toujours AVANT -> T2 vert. Non-reg canal complete verte (telegram T1-T6/T2, channel-list, channel-ecoute, appairage-verbe, nommage, cold-start, relay, routage, saisie-appairage, commandes/messages telegram, double-start). tsc --noEmit 0.
  - **Tests mis a jour (comportement change, PAS affaibli) :** test-channel-list L2/L3 (cree -> started:true always-on, repris au boot), test-channel-ecoute E0 (controle du decor deplace AVANT la creation : plus de fenetre inerte entre create et start), test-telegram (retrait du connecteur clone T2-only avant les vecteurs de restart : le boot-autostart demarrait test ET clone sur le meme jeton, course non deterministe ; en prod 1 bot = 1 jeton, l'artefact n'existe que pour T2).

- **Lot C - creation par Managed Bots (Bot API 9.6)** - LIVRE backend-pur (branche `feat/berlioz-canaux-c-managed-bots`, stackee sur B, en attente verif Jarvis). PREUVE LIVE VERTE le 28/08 contre le VRAI Telegram (@BerliozAdminBot, Bot Management Mode) : deep-link tape par Matteo -> update managed_bot recu -> getManagedBotToken -> token enfant FONCTIONNEL (getMe repond). Corroboree independamment par Jarvis (page publique du bot cree). Contrat DECOUVERT empiriquement (regle 13, cite en commentaire dans api.mjs + supervisor.mjs) : getManagedBotToken prend `user_id` = l'id du BOT ENFANT (contre-intuitif), allowed_updates doit inclure "managed_bot", l'update est `{ user, bot:{id,username} }`. 100% HTTP, AUCUN MTProto, aucun plan B necessaire.
  Code : (1) api.mjs `getManagedBotToken`/`replaceManagedBotToken` ({user_id}) ; (2) poller manager permanent (`demarrerManager` au boot si `~/AgentDesk/manager/token` present, getUpdates allowed_updates=["managed_bot"], MEME pattern connecteur offset+abort+409, verrou token propre "__manager__", tolerant : pas de token -> pas de poller) ; (3) verbe `channel.createViaManaged({agent, displayName?, username?})` -> intention `{username, slug, agent, displayName}` sur disque (manager/pending.json) + deep-link rendu, username CONFIGURABLE (defaut berlioz_<agent>_<suffixe>_bot, ajustable en D) ; (4) completion `handleManagedBot` : match username<->intention -> getManagedBotToken({user_id: bot.id}) -> `creerCanalEtDemarrer` (helper EXTRAIT de channel.create, partage) + setMyName displayName (lot A) -> intention consommee ; update sans intention = `manager.orphelin` signale, PAS de creation muette. RPC `manager.poll` = point deterministe des tests. Token jamais imprime ni committe (scripts de preuve one-shot supprimes).
  - **G-creation (un tap cree un canal VIVANT) - falsifiee.** Preuve POSITIVE : live (token enfant fonctionnel) + test mock C2 (poll manager nourri d'un update managed_bot -> canal DEMARRE avec le token enfant, relie a l'agent, setMyName applique, intention consommee). Levier `managed-bot-token-non-recupere` : le poller recoit l'update et matche l'intention mais saute getManagedBotToken -> aucun canal (C4). C2(positif) vs C4(sabote) = dents mesurees. Test `test-canal-managed.mjs` (C0 api / C1 verbe+intention / C2 completion / C3 no-muet / C4 falsif). Cable `test:managed` + `test:sec` + SORTIE_NON_ROUGE.
  - **Frontiere C/D** (tranchee Jarvis+Matteo) : backend-pur, la presentation UI du deep-link (remplace le champ "coller jeton") absorbee en D. Non-reg canal complete verte (telegram T1-T6/T2, channel-list, channel-ecoute, nommage, allume, appairage-verbe, cold-start, double-start). tsc --noEmit 0.

- **Lot D - fusion front (une seule surface)** - LIVRE (branche `feat/berlioz-canaux-d-fusion-front`, stackee sur C, en attente verif Jarvis). Front-pur, DERNIER lot. `CanalWizard.tsx` SUPPRIME ; `ChannelsPanel.tsx` devient l'unique surface, atteignable par les 2 portes (FirstLaunch `onCanaux` + Reglages `onCanaux`), un seul contrat Allowlist (avant : declare 2x a l'identique).
  - **Creation par tap (lot C)** : quand un bot manager est configure (`manager.status`), le chemin NOMINAL = choisir un agent + nom d'affichage -> deep-link (`channel.createViaManaged`) -> "Ouvrir dans Telegram" -> le canal apparait SEUL (relecture channel.list bornee a la vie du composant, on ne le fabrique pas a l'ecran). Collage manuel de jeton garde en SECOURS (manager absent, ou choix avance).
  - **Toujours allume (lot B)** : retire le start/stop UI + l'etat "cree, non demarre" (branche morte). Un canal injoignable (jeton invalide) est dit honnetement ("Canal injoignable"), plus de bouton "demarrer".
  - **Nom d'affichage editable (lot A)** : bloc Identite qui distingue enfin les 3 identites confondues - nom d'affichage (editable via `channel.setName`, rend la mesure getMe) / @username (fige a vie) / slug interne.
  - Nettoyage libelle Reglages.tsx:45 (Telegram-only, plus de "demarrer" ni Discord). Jeton (secours) toujours champ NON CONTROLE (jamais dans le DOM).
  - Gate : tsc --noEmit 0, vite build 0 (2s), verif par LECTURE (ADR 25/08). Temoin VISUEL = recette live Matteo a la cloture (WSL tue les suites navigateur, pas de baseline pixel sur un lot qui change l'UI expres).
  - **Verify Playwright** (encodaient l'ancienne UI ; l'ADR 25/08 superséde le verify-kit visuel pour les lots UI-changing) : `berlioz-surfaces` (surface "assistant-canal" retiree, wizard disparu) + `canaux-ui` (assertions start/stop + "cree non demarre" retirees, adapte au chemin de secours + always-on) MIS A JOUR PAR LECTURE (non relances sous WSL). `onboarding-canal-ui.verif.mjs` (100% wizard) + `canaux-reel.verif.mjs` (start/stop + vrai jeton d'exercice) RETIRES : orphelins (aucun script npm), testaient du comportement DISPARU ; le levier `wizard-etat-fantome` reste couvert par son CASE dans test-falsification.

## 0-undecies. Nouvel agent pilote par l'intendant (chantier) 2026-08-27 -> CLOS 2026-08-28 (5 briques livrees)

> Chantier "Reglages > Nouvel agent" : la creation d'agent, pilotee par l'intendant. Il ne se
> clot PAS avec la brique 1 - il continue par des enrichissements (correction de scope Matteo,
> 28/08).

**BRIQUE 1 (colonne vertebrale : creation intelligente) - LIVREE EN PROD le 28/08, recette live validee par Matteo.** La creation passe d'un CLAUDE.md template pauvre (zero LLM) a : l'utilisateur decrit librement l'agent, l'intendant (agent heberge) genere un CLAUDE.md riche, l'utilisateur RELIT un brouillon puis valide, et l'agent nait avec le relu et une fiche complete (model + effort au choix, allowed_tools productif, mode auto acquis a l'hebergement). 3 lots analyse-d'abord, chacun re-verifie a la main par Jarvis (worktree isole) avec la falsif regle 9 rejouee. Groupe merge PR #95, deploye. Prod = d3885c1. Ordre 2026-08-27-1706 (brique-1-specifique) = done. Gouverne par l'ADR "agents heberges non brides, garde-fous anti-bug gardes". Point de securite tranche par la mesure : pre-approuver un outil dans allowed_tools l'alloue AVANT le garde catastrophe (decisionOutil), donc pre-approuver Bash le bypasserait ; retenu (arbitrage Matteo, option A) : set productif SAUF Bash, Bash reste utilisable via l'auto-defer, garde catastrophe garde.

**BRIQUES SUIVANTES (chantier EN COURS, a dispatcher quand Matteo choisit).** Recherche web par l'agent cree ; drop d'un lien / d'une photo -> derivation d'outils, skills, MCP ; conseils elabores de l'intendant pendant la creation ; democratisation du geste projet. YAGNI tenu en brique 1 : ces enrichissements etaient explicitement hors scope de l'ordre 2026-08-27-1706.

Detail des 3 lots de la brique 1 :

- **Lot A - capacite intendant d'ecriture d'agent + generation** - LIVRE (branche `feat/berlioz-nouvel-agent-intendant-b1`, en attente verif Jarvis). L'intendant gagne un outil `agent_brouillon` (serveur MCP `berlioz-agent`, monte intendant-only sous le meme gate `outilsProjet` que `berlioz-projet`) qui emet un IPC `brouillon-out`. Handler superviseur dedie, SEPARE de `projet-out` (une seule regle : le journal d'intendance ne trace que des ecritures de projet). Nouveau genre d'operation `creation-agent`, `consigneBrouillonAgent` (impose regle 11 dans le texte genere), verbe UI `agent.brouiller` (lance l'intendant, memorise l'identite cible saisie a l'ecran). Le brouillon voyage par un evenement TRANSIENT `intendance.brouillon` : ni journal, ni disque. Un marqueur `agent.brouillon` (sans corps) au journal pour que l'operation se close "faite".
  - **G1 (rien sur disque tant que non valide) - STRUCTURELLE + falsifiee.** La seule capacite neuve de l'intendant n'ecrit rien ; le seul chemin qui ecrit `agents/<slug>/` est `agent.create` (bouton Valider). Levier `brouillon-ecrit-disque` (sabotage.mjs) : sous sabotage le brouillon materialise l'agent AVANT validation. Test `test-agent-brouillon.mjs` (a sec, doublure `test/brouillon-child.mjs` sur le vrai IPC) : clean -> `agents/nora` absent + temoin positif (le brouillon avec sentinelle est bien pousse) ; sabote -> present (la garantie sait rougir). Cable dans `test:brouillon` et `test:sec`.

- **Lot B - relecture front + validation + fiche complete a la creation** - LIVRE (en attente verif Jarvis). Backend : `agent.create` + `ensureAgent` acceptent et persistent ATOMIQUEMENT `model` + `effort` dans agent.json (startAgent les relit deja, supervisor.mjs:2621/2626) ; effort valide contre `EFFORTS` (refus avant ecriture). Front : `AgentSetup` vue "creer" devient un flux decrire -> generer -> RELIRE -> valider. On decrit (nom, role, texte libre "outils souhaites"), on clique Generer (verbe `agent.brouiller`), on ecoute l'event transient `intendance.brouillon` (typé dans agentHost.ts), on relit/corrige le CLAUDE.md dans un textarea, on choisit modele (`models.list`) + effort (`EFFORTS`), on valide -> `agent.create(claude_md relu, model, effort, allowed_tools complet)`. Chemin import inchange.
  - **G2 (l'agent porte le CLAUDE.md relu, pas le template) - falsifiee.** `agent.create` ecrit le `claude_md` relu. Levier `creation-ignore-claude-md` (sabotage.mjs) : sous sabotage, `agent.create` ignore le relu et retombe sur le template. Test `test-agent-creation-fiche.mjs` (a sec, RPC direct) : clean -> le CLAUDE.md contient la sentinelle relue ET pas le marqueur du template ; sabote -> template (rougit). Anti-degenerescence : contenu precis (sentinelle) + non-egalite au template, pas "non vide". Cable `test:fiche` + `test:sec`.
  - **Fiche (model + effort + allowed_tools) - verite-terrain.** Le test lit agent.json et exige les valeurs POSEES, pas les defauts (persistence prouvee par lecture du vrai fichier, pas par levier artificiel). Un effort hors EFFORTS (`turbo`) est refuse, aucun agent cree.
  - **Mode auto** : DEJA acquis a l'hebergement (`permissionMode:"auto"` en dur, agent-child.mjs:688, inconditionnel). Temoin seul, rien a poser (arbitrage Jarvis 27/08 : structurel, pas de levier artificiel).
  - **allowed_tools "maximum" - representation tranchee par la mesure (arbitrage securite relaye a Matteo 27/08).** Le gate est une appartenance EXACTE a un Set (agent-child.mjs outilsPreApprouves), aucun joker "tout" honore -> liste explicite obligatoire. Et `decisionOutil` (505-513) rend "allow" sur un outil pre-approuve AVANT le garde catastrophe (509-511) : pre-approuver Bash BYPASSERAIT le garde (rm -rf /, mkfs, dd). Retenu : set explicite productif SAUF Bash (Read, Glob, Grep, Edit, Write, Task, WebSearch, WebFetch, NotebookEdit ; ToolSearch/TodoWrite deja infra-auto-approuves). Bash reste utilisable via l'auto-defer, garde catastrophe GARDE. En mode auto, allowed_tools est de toute facon capability-neutre et safety-neutre sauf Bash : "non bride" est acquis par l'auto, la liste ne fait que choisir ce qui saute le classifieur. Constant a confirmer par Matteo (sens litteral "tout Bash compris, garde off" possible mais deconseille).

- **Lot C - refonte visuelle de la page Nouvel agent** - LIVRE (en attente verif Jarvis + recette live Matteo). Presentation SEULE, zero logique neuve (le flux, les handlers et l'event du Lot B sont inchanges). La vue "creer" est refondue dans le langage Berlioz (imprime/editorial : Feuille/Papier/Encre, filets fins, capitales espacees, vermillon reserve a l'action) : `FilCreation` = fil des trois temps Decrire -> Rediger -> Relire (vraie sequence, vermillon sur le temps courant seul) ; phase generation = marqueur `rk-pulse` vermillon + ligne honnete ; SIGNATURE = la relecture presentee comme une **Epreuve** (proof d'imprimeur) avec la verite G1 rendue visible a l'ecran ("Rien n'est encore ecrit. `agents/<slug>` n'existe pas tant que vous n'avez pas valide") - meme esprit que l'ecran d'intendance qui dit ce qui a ete ecrit et ce qui ne l'a pas ete. Le manuscrit (textarea mono) tient la vedette, les reglages (modele/effort) sous un filet. Gate : tsc --noEmit 0, vite build 0. Temoin VISUEL = recette live Matteo (pas de baseline pixel : lot qui change l'UI expres, WSL tue les suites navigateur).

### Brique 2 - l'intendant se documente sur le web + recommande des outils (EN COURS, Lot A livre)

> Ordre 2026-08-28-0705. Pendant qu'il redige le brouillon de CLAUDE.md, l'intendant se documente
> sur le web (WebSearch/WebFetch), TOUJOURS, pour 2 buts (Matteo) : (1) CLAUDE.md optimal via
> bonnes pratiques + reco Anthropic ; (2) RECOMMANDER des MCP/plugins/skills utiles selon le role +
> le setup global. RECOMMANDE seulement, ne BRANCHE JAMAIS (option A). Plan Phase 0 valide par
> Matteo, PREUVE LIVE prealable VERTE (agent heberge reel invoque WebSearch+WebFetch, resultats
> exploites : fait web actuel rapporte + phrase exacte fetchee). Decoupage : Lot A backend / Lot B
> front (bloc "Recommandations outils" dans l'Epreuve).

- **Lot A - backend (web + recommandations)** - LIVRE (branche `feat/berlioz-brique2-recherche-web`, en attente verif Jarvis). consigneBrouillonAgent enrichie : recherche web 2 buts + le CATALOGUE des outils de la maison INJECTE (source unique = constantes moteur CATALOGUE_PLUGINS/CATEGORIES/CATALOGUE_CONNECTEURS, l'intendant ne lit aucun fichier). WebSearch + WebFetch PRE-APPROUVES pour l'intendant dans lancerIntendance (lecture reseau, PAS Bash -> garde catastrophe non concerne, sur ; differes, l'agent les charge via ToolSearch puis les invoque, mesure preuve live). Param `recommandations` sur l'outil agent_brouillon -> IPC brouillon-out -> event transient intendance.brouillon (zero disque preserve). Garde ANTI-FANTOME : recommandationsValides ne garde que les ids EXISTANT au catalogue pour leur type.
  - **G (la brique RECOMMANDE, ne BRANCHE JAMAIS) - STRUCTURELLE + falsifiee.** Le chemin des recos est DATA-ONLY : aucun appel a une fonction de branchement, l'agent cree (agent.create) ne recoit rien de plus. Levier REEL reco-branche-outil (sabotage.mjs) : sous sabotage, une reco de plugin appelle la VRAIE ecrireAttributionSp -> l'attribution est ecrite. Test test-agent-reco.mjs (a sec, doublure sur le vrai IPC) : clean -> 2 recos valides a l'ecran (temoin positif), fantome droppee (anti-fantome), AUCUNE attribution ecrite pour le nouvel agent ; sabote -> attribution ecrite (rougit). Cable test:reco + test:sec. Non artificiel : c'est la fonction de branchement du produit.
- **Lot B - front (bloc Recommandations dans l'Epreuve)** - LIVRE (en attente verif Jarvis + recette live). L'event intendance.brouillon est type avec recommandations[] (+ type Recommandation exporte, agentHost.ts). AgentSetup capte les recos a la reception, les affiche dans l'Epreuve sous un filet : bloc "Recommandations outils" LECTURE SEULE (type + nom + pourquoi), avec caption honnete "suggere par l'intendant, rien n'est branche" - meme esprit que la verite G1 rendue visible. Recos videes au "recommencer". LATENCE web refletee : l'etat de generation dit "se documente sur le web et redige... cela prend un moment", pour que l'attente plus longue soit lisible et non subie. Gate : tsc --noEmit 0, vite build 0, regle 11 clean. Temoin VISUEL = recette live Matteo (pas de baseline pixel).

### Brique 3 - rendre les recommandations ACTIONNABLES (cocher -> brancher au valider) (EN COURS, Lot A livre)

> Ordre 2026-08-28-0840. La brique 2 RECOMMANDE (bloc lecture seule). La brique 3 les rend
> actionnables : l'utilisateur COCHE ceux qu'il veut, et au valider l'agent NAIT avec ces outils
> BRANCHES. Controle utilisateur strict. La garantie EVOLUE : brique 2 "recommande, ne branche
> jamais" -> brique 3 "rien branche SANS selection" (G3 subsume G2 : aucune selection = aucune
> attribution, brique 2 non cassee). Plan Phase 0 valide par Matteo, PREUVE LIVE prealable :
> brancher AVANT le premier start = live au premier boot (mesure : un agent neuf attribue superpowers
> avant son start montre les 14 skills superpowers dans son system/init). Decoupage : Lot A backend /
> Lot B front (cases a cocher dans l'Epreuve).

- **Lot A - backend (brancher au valider)** - LIVRE (branche `feat/berlioz-brique3-brancher-outils`, en attente verif Jarvis). agent.create gagne un param `outils_a_brancher: [{type, id}]` : APRES ensureAgent, AVANT le premier start (donc live au boot), il branche la selection via `brancherOutils`. Routage : type "plugin" (id direct) + type "categorie" (expanse via CATEGORIES) -> `ecrireAttributionSp` (dedup, une fois) ; type "connecteur" -> `ecrireAttribution` par id. Filtre defense-en-profondeur au catalogue (les deux fonctions throw sur un id inconnu, on ne casse pas la creation sur un id foireux). Attributions lues au montage (optionsPluginsDe / connecteursDe) donc un agent neuf les a au premier boot, sans redemarrage.
  - **G3 (rien branche SANS selection, subsume G2) - STRUCTURELLE + falsifiee.** agent.create branche EXACTEMENT `outils_a_brancher` ; absent/vide = rien. Levier REEL branche-hors-selection (sabotage.mjs) : sous sabotage, brancherOutils branche EN PLUS context7 (non selectionne) via la VRAIE ecrireAttributionSp. Test test-agent-brancher.mjs (a sec, RPC direct) : temoin 1 (sans selection = aucune attribution, G2 preservee), temoin 2 (selection [superpowers]+[notion] = exactement ca, rien d'autre), categorie "dev" expansee, anti-fantome ignore ; sabote -> context7 branche (rougit). Cable test:brancher + test:sec. test:reco/fiche/brouillon NON regresses (defaut = zero attribution).
- **Lot B - front (cases a cocher dans l'Epreuve)** - LIVRE (en attente verif Jarvis + recette live). Le bloc "Recommandations outils" de l'Epreuve passe de LECTURE SEULE a ACTIONNABLE : une case a cocher par reco, DECOCHEE par defaut (etat aBrancher = Set de clefs `type:id`). Caption honnete mise a jour : "cochez ce que l'agent doit avoir ; decoche = simple suggestion". Au valider, les recos cochees -> `outils_a_brancher: [{type,id}]` passe a agent.create. Cases videes au "recommencer". Case teintee vermillon (accentColor rk-accent : la couleur de l'action). Gate : tsc --noEmit 0, vite build 0, regle 11 clean. Temoin VISUEL + G3 en live = recette Matteo (cocher X -> l'agent cree a X et rien d'autre ; ne rien cocher -> agent sans outil branche).

### Brique 4 - deposer un lien et/ou une image dans la creation (Lots LIEN + IMAGE livres)

> Ordre 2026-08-28-1049. L'utilisateur DEPOSE un lien et/ou une image dans la creation ; l'intendant
> l'analyse comme CONTEXTE pour enrichir le CLAUDE.md + les recommandations. PREUVE LIVE MULTIMODALE
> prealable VERTE : un vrai agent hebergé LIT une image (a decrit precisement l'icone placeholder -
> rectangle + X + cercle, non-confabulable), donc la comprehension multimodale est joignable en live
> (pas juste la plomberie que la doublure vision prouvait). Phasing Matteo : LES DEUX, LOT LIEN
> d'abord (leger, WebFetch acquis brique 2), puis LOT IMAGE (plomberie neuve : les images sont
> Telegram-couplees, aucun verbe direct, il faut store dropped image -> livrer bloc via le chemin
> __vision a la session intendant). Garantie = preuve positive + temoin ; garde D2 anti-pave
> reutilisee (la base64 ne transite jamais par le texte, donc pas de fuite dans le CLAUDE.md).

- **Lot LIEN - deposer un lien** - LIVRE (branche `feat/berlioz-brique4-drop-lien-photo`, en attente verif Jarvis). consigneBrouillonAgent gagne un param `lien` : si present, "Ouvre-le avec WebFetch, lis-le, applique ce qui est pertinent au CLAUDE.md + tes recos ; si inaccessible, dis-le et continue". agent.brouiller passe le lien. Front : champ URL "Lien a analyser (facultatif)" dans la saisie -> agent.brouiller({lien}). Reutilise WebFetch (deja pre-approuve pour l'intendant, brique 2), zero plomberie neuve. Garantie : PREUVE POSITIVE + temoin (le CLAUDE.md/recos refletent le lien) - WebFetch acquis brique 2 (preuve live), pas de falsif neuve. Gate : node --check, sanity consigne (lien injecte avec / absent sans, regle 11 clean), tsc 0, vite build 0 ; test:brouillon/reco/fiche/brancher NON regresses (lien defaut vide = comportement inchange). Temoin behavioral (WebFetch reel) = recette live. Mergeable seul (fallback lien-d'abord).
- **Lot IMAGE - deposer une image** - LIVRE (en attente verif Jarvis). Plomberie neuve, reutilise l'infra vision. Une image deposee (drop) est LIVREE a la session de l'intendant EN BLOC (pas via imageStore/bus - la livraison intendant est un IPC transient) : chatSend gagne un param optionnel `image` {media_type, data} ; l'enfant, dans son handler "send", en fait un bloc `{type:"image", source:{type:"base64", media_type, data}}` en plus du texte (agent-child.mjs). agent.brouiller accepte `image` (valide media_type image/* + data), la passe a lancerIntendance -> chatSend, et signale `avecImage` a la consigne ("REGARDE l'image jointe, applique-la au CLAUDE.md + tes recos"). Front : champ "Image a analyser (facultatif)" (input file, image seule, 5 Mo max, lu en base64 via FileReader) -> agent.brouiller({image}). GARDE D2 anti-pave REUTILISEE : la base64 voyage sur le champ `image` de l'IPC, JAMAIS dans le texte, donc pas de fuite dans le CLAUDE.md.
  - **Garantie = PREUVE POSITIVE (live) + garde D2.** Preuve live (scratchpad) du NOUVEAU chemin de bout en bout, NON-CONFABULABLE : image informative "Analyste crypto. Veille DeFi on-chain. Solana et Ethereum" (role SEULEMENT dans l'image, role texte vide, nom "Nora"), passee via agent.brouiller({image}) a un intendant REEL -> le CLAUDE.md genere commence par "Tu es analyste crypto. Ta specialite est la veille DeFi on-chain sur deux ecosystemes : Solana et Ethereum" (5/5 mots-cle presents). Donc l'intendant a LU et EXPLOITE l'image via chatSend-avec-image. (Distinct de la preuve Phase 0 qui prouvait la comprehension via le chemin __vision/bus ; ici c'est le chemin de livraison NEUF qui est prouve.) Gate : node --check, sanity consigne (avecImage), tsc 0, vite build 0, regle 11 clean ; test:brouillon/reco/fiche/brancher NON regresses. Temoin visuel + drop reel = recette live.

### Brique 5 - conseils de l'intendant dans l'Epreuve (DERNIERE brique, LIVREE)

> Ordre 2026-08-28-1131. La DERNIERE brique du chantier. En plus du CLAUDE.md, des recos et du drop
> lien/image, l'intendant produit un bloc "Conseils" (conception + amelioration + vigilance, melanges
> au jugement), LECTURE SEULE (informatif, rien d'actionnable). Calque exact du bloc recommandations
> (brique 2). Le chantier se CLOT sur cette brique.

- **Lot unique - conseils** - LIVRE (branche `feat/berlioz-brique5-conseils`, en attente verif Jarvis). consigneBrouillonAgent demande TOUJOURS un bloc Conseils ([{type, texte}], type = conception|amelioration|vigilance, melanges au jugement, 1-2 phrases sobres regle 11). agent_brouillon gagne un param `conseils` -> appelBrouillon -> brouillon-out valide via conseilsValides (garde de FORME : type dans l'enum + texte non vide, PAS d'anti-fantome car type = enum ferme) et le porte dans l'event intendance.brouillon (transient, zero disque). Front : bloc "Conseils de l'intendant" LECTURE SEULE dans l'Epreuve (calque du bloc reco, TYPE_CONSEIL badge, vide au "recommencer") ; type Conseil exporte (agentHost.ts).
  - **Garantie = PREUVE POSITIVE + temoin.** Pas de falsif neuve (informatif, LECTURE SEULE, rien d'actionnable/branche - conforme au design). Test test-agent-conseils.mjs (a sec, doublure emet 2 conseils valides + 1 type HORS enum + 1 texte VIDE) : les 2 valides arrivent a l'event (temoin positif), les 2 invalides droppes (garde de forme), exactement 2. Cable test:conseils + test:sec. Additif : agent_brouillon.conseils absent -> conseilsValides([]) -> event.conseils = [] -> test:brouillon/reco/fiche/brancher NON regresses. Gate : node --check, sanity consigne, tsc --noEmit 0, vite build 0, regle 11 clean. Temoin visuel = recette live.

## Cloture - chantier "Nouvel agent pilote par l'intendant" (2026-08-28)

Chantier CLOS le 28/08. Cinq briques livrees et verifiees bout en bout (chacune analyse-d'abord + falsification ou preuve live par lot, re-verifiee a la main par Jarvis en worktree isole) :
- Brique 1 - creation intelligente : l'intendant genere un CLAUDE.md riche, l'utilisateur relit un brouillon puis valide, fiche posee au maximum (model + effort choix user, allowed_tools productif, mode auto). G1 (rien sur disque avant validation) + G2 (l'agent porte le relu). EN PROD.
- Brique 2 - l'intendant se documente sur le web (WebSearch/WebFetch) et recommande des outils du catalogue, sans rien brancher. G "recommande, ne branche jamais". EN PROD.
- Brique 3 - les recommandations deviennent actionnables : l'utilisateur coche, l'agent nait avec les outils branches (live au premier boot). G3 "rien branche sans selection" (subsume G2). EN PROD (batch).
- Brique 4 - deposer un lien et/ou une image, analyses comme contexte (WebFetch pour le lien ; bloc image livre a la session intendant pour l'image, garde D2 anti-pave). Preuves live, dont une image dont le role - present SEULEMENT dans l'image - a genere un CLAUDE.md d'analyste crypto. EN PROD (batch).
- Brique 5 - bloc Conseils de l'intendant (conception, amelioration, vigilance), lecture seule. EN PROD (batch).

Point de securite durable tranche pendant le chantier : pre-approuver un outil dans allowed_tools le rend "allow" AVANT le garde catastrophe (decisionOutil), donc Bash reste hors pre-approbation (le mode auto suffit au "non bride"). Toutes les falsifications appellent la VRAIE fonction sous sabotage (brouillon-ecrit-disque, creation-ignore-claude-md, reco-branche-outil, branche-hors-selection), jamais un sabotage artificiel.

Etat a la cloture : les 5 briques EN PROD. Le batch deploy (briques 3+4+5, un seul deploiement pour ne pas couper l'app a chaque brique, decision Matteo) a ete fait le 28/08 : prod passee de 1407744 (briques 1+2) a 4ebd556 (briques 1-5), gates statique + runtime verts. RESTE : la recette complete de Matteo (en cours au moment de la cloture).

## 0-quaterdecies. Editeur Markdown rendu + commentaires review -> agent -> diff (2026-09-05) - CHANTIER CLOS, MERGE ET DEPLOYE le 09/09 (lot 1 : PRs #130-134 des 05-06/09 ; lot 2 : PRs #135-138 du 06/09, lots 2a a 2c inclus)

> Chantier cadre avec Matteo le 05/09 (design valide bloc par bloc). Ouvrir les .md/.txt d'un projet
> RENDUS, selectionner un passage et y attacher un commentaire, accumuler une file, l'envoyer a UN
> agent qui MODIFIE directement le fichier, puis voir un diff avant/apres. Q1=a (l'agent edite, pas de
> track changes), Q2=a (commentaires ephemeres), Q3=a (lot 1 = lecture+commentaires+envoi+diff ; edition
> WYSIWYG = lot 2). Socle editeur Plate des le lot 1 en lecture seule.
> Phase 0 rendue le 05/09 : `docs/CONCEPTION-editeur-md-review.md`. Branche `dev/berlioz-editeur-md-review-phase0`.

- **Gate lib Plate - FAIT (Phase 0).** Verdict : Plate tient, pas de Milkdown. Mesure round-trip sur 24 .md
  reels (Plate 53.3.11) : 0 throw, 0 perte de bloc (perte mots <= 0,2 %, fragments URL/code inline),
  idempotent 23/24 (le 24e = MOC Obsidian dense en callouts/wikilinks). Tableaux/code/liens preserves.
  Trace : `plate-gate/out/metrics.json` (scratchpad, jetable). Bundle mesure 1,08 Mo / 328 Kio gzip (majorant).
- **Frontmatter (split-off) - FAIT (lot 1a).** Livre : fonction pure `src/lib/frontmatter.mjs` (detache le
  bloc `---...---` avant Plate, re-prefixe verbatim) + test hermetique `frontmatter.test.mjs` (partition octet
  pour octet). Sans ca, Plate detruit la structure du frontmatter (`---` -> `***`) ; `remark-frontmatter`
  in-Plate ECARTE (mesure 8/8 = non preserve). Frontmatter CACHE a l'ecran (Q3).
- **Verbe moteur `project.asset.read` - FAIT (lot 1a), additif lecture seule.** Livre : contenu COMPLET, MEMES
  gardes que `previewAsset` (liste blanche du scan, hors-racine refuse, introuvable gracieux) ; `project.asset.preview`
  et son plafond 2000 INTACTS. Falsif `asset-read-unguarded` rougit (test-projet D16 : sous le levier, un .md
  hors racine fuirait son contenu).
- **Declencheur du diff - TRANCHE (Q1 Matteo 05/09) : bouton manuel seul, ZERO event moteur, au lot 1c.**
  Mesure : `chat.inbound` emis SEULEMENT par le connecteur Telegram sur message humain entrant
  (`connector.mjs:340/416`), jamais sur edition d'un agent ; aucun event "agent a edite le fichier" (aucun
  watcher fs). Un declencheur auto demanderait un nouvel event moteur (fin de tour agent) - non retenu.
  **REVIREMENT Matteo 06/09** : le diff AUTOMATIQUE est finalement demande. Realise SANS event moteur au lot
  1d (ci-dessous) par un polling FRONT borne de `project.asset.read` ; le bouton manuel reste en secours.
- **Ancrage commentaires (decoration Slate, Q2) - FAIT au lot 1b, PROUVE.** Spike : la decoration s'affiche,
  coexiste, survit au scroll/re-render et NE mute PAS editor.children (temoin : egalite stricte avant/apres +
  aucune prop comment dans le document). Catch : une decoration doit etre portee par un PLUGIN (createPlatePlugin
  isLeaf + render.node), le composant du components map NE suffit PAS. L'ancre envoyee a l'agent reste le texte cite.
- **Lot 1a vue Document - FAIT.** Vue Document read-only Plate (titres, gras/italique/barre, code inline+bloc,
  listes semantiques ul/ol/li, tableaux, liens, blockquote, hr), montee dans Projets/ProjectDashboard/AssetCard,
  bouton Retour ; `.txt` brut ; frontmatter cache ; fichier introuvable gere ; Plate charge a la DEMANDE
  (React.lazy). Gate : tsc + build 0 + test:unit 150 + falsif D16 + verify-kit vue Document (13 checks, .txt
  sans interpretation et frontmatter cache falsifies) + oracle vision 3 captures. Bundle Plate MESURE : 229 Kio
  gzip en chunk lazy (l'app hors document reste a 122 Kio gzip).
- **Lot 1b commentaires + file - FAIT.** Selection souris + double-clic mot -> bouton flottant Commenter -> saisie
  (Entree valide, Echap annule) -> ancre {passage, contexte (fonction pure `commentaire-contexte.mjs` testee),
  remarque, plage} -> surlignage (DECORATION Slate) + volet file supprimable avec compteur ; EPHEMERE (etat en
  memoire, ZERO moteur, aucune persistance) ; confirmation a la fermeture si file non vide, fermeture directe si vide.
  Gate : tsc + build 0 + test:unit 155 + verify-kit comment-flow (14 checks, falsifs : non-mutation de editor.children,
  double-clic = mot entier, suppression retire la decoration, fermeture non-vide -> confirmation, vide -> aucune) +
  oracle vision. Bundle Plate : 231 Kio gzip en chunk lazy.
- **Lot 1c envoi + diff - FAIT.** Selecteur d'agent (agent.list, tous les agents, sans filtre projet) ; fonction
  pure de formatage du message testee (`message-review.mjs`) ; GARDE passage-disparu (relit `project.asset.read` a
  l'envoi, une remarque dont le passage n'existe plus est SIGNALEE et BLOQUEE, les autres partent) ; `chat.send({agent,text})` ;
  instantane "avant" + remarques envoyees quittent la file (decorations retirees) ; bouton MANUEL "Voir les changements"
  (Q1, zero event moteur) -> diff jsdiff (diffLines, BSD-3, import DYNAMIQUE = chunk lazy 1,5 Kio gzip) : MODIFIE (diff
  ligne a ligne + "Voir la nouvelle version") / INCHANGE ("Aucun changement", jamais un faux diff) / DISPARU. Gate :
  tsc + build 0 + test:unit + verify-kit send-diff (21 checks, falsifs : chat.send bon slug+texte, file videe, inchange
  -> pas de faux diff, modifie -> diff exact, passage disparu -> bloque) + oracle + regressions 1a/1b vertes. FRONT PUR (0 diff sidecar).
- **Lot 1d diff AUTOMATIQUE + defilement + diff sans barre - FAIT (2026-09-06), amende le meme jour (option b Matteo).**
  REVIREMENT de Q1 (bouton manuel seul -> le diff apparait tout seul), voie FRONT PURE conservee (ZERO event moteur,
  moteur non modifie, 0 diff sidecar). Livrables : (1) diff SANS barre - gouttiere de signes +/- retiree, la couleur
  seule porte le sens (vert = ajout, rouge barre = retrait), lisibilite ligne a ligne gardee (min-h sur les lignes
  vides, sinon un div vide s'effondre) ; (2) diff AUTOMATIQUE - des qu'un instantane existe (snapshot pose UNIQUEMENT
  par envoyer, donc "un envoi est parti"), polling BORNE de `project.asset.read` : INTERVALLE 2500 ms (fenetre 2-3 s),
  TIMEOUT 600000 ms (10 min - amendement Matteo : une lecture loopback 2,5 s ne coute rien, alors qu'un timeout court
  donne un faux "rien ne s'est passe", meme symptome que le bug de garde du 05/09, et un agent a froid peut depasser
  90 s ; NON mesure empiriquement, regle 13, a affiner) ; arret au 1er changement / disparu / timeout ; AUCUNE requete
  sans instantane ni apres arret ; UN SEUL tick a la fois (drapeau `enLecture` : pas de chevauchement si une lecture
  depasse l'intervalle) ; bouton manuel "Voir les changements" conserve en secours (couvre le timeout) ; (3) DEFILEMENT
  a la 1re modification dans l'ordre du document (pas la derniere, pas le haut) ; (4, amendement) ETAT VISIBLE dans le
  volet - "En attente des modifications de <agent>..." pendant le poll, "Aucun changement detecte apres 10 min.
  Utilisez Voir les changements." au timeout (bouton conserve) ; la ligne disparait au 1er diff / disparu / nouvelle
  version / fermeture. Distingue "l'agent n'a pas fini" de "Berlioz a arrete de regarder". Gate : tsc + build 0 +
  verify-kit `send-diff-auto` (32 checks : ne demarre pas sans envoi ; s'arrete au 1er diff / au timeout ; aucune
  lecture apres arret ; bouton manuel en secours ; ligne d'attente presente pendant le poll, absente apres le diff,
  message timeout apres la borne ; defilement PREMIERE_CIBLE en haut / DERNIERE_CIBLE plus bas ; diff sans barre en DOM ;
  pas de chevauchement de ticks, concurrence max = 1) + FALSIFS regle 9 par LEVIERS explicites `saboterArret` (poll non
  borne -> lectures continuent apres le diff) et `saboterChevauchement` (concurrence de lecture > 1) + red-demo (la
  suite rougit sur le composant d'origine) + regressions send-diff (manuel) / doc-view / comment-flow vertes + oracle
  vision 4 captures (send-diff-auto, send-diff-scroll, send-diff-attente, send-diff-timeout). Seam de test :
  `window.__pollDiffConfig` (intervalleMs / timeoutMs / desactive / saboterArret / saboterChevauchement) + `window.__readDelayMs`,
  defaut = valeurs prod. Branche `feat/berlioz-editeur-md-lot1d`, base main 2ababb8.
- **CHANTIER LOT 1 CLOS** (vue Document + commentaires + envoi/diff + diff auto/defilement 1d) apres recette Matteo.
  **Lot 2 (edition WYSIWYG + sauvegarde) - OUVERT** : le split-off frontmatter (1a) + `reattachFrontmatter` (deja pose)
  sont le socle de la sauvegarde ; re-mesurer alors le round-trip Plate avec la config d'edition retenue (listes
  classiques du 1a vs indent-list du gate Phase 0), puis ajouter l'edition + la persistance. Recettes et falsif regle 9
  dans la CONCEPTION. **Derniere surface Reglages "Vue mobile" - NON COMMENCE** (Reglages 4/5, cf section 0.x plus haut).
- **LOT 2 PHASE 0 - FAIT (2026-09-06).** Analyse-d'abord, aucun code. Conception :
  `docs/CONCEPTION-editeur-md-lot2.md` ; traces de mesure COMMITEES `docs/mesures/lot2-phase0/`
  (on ne reperd pas la trace comme au lot 1). Branche `feat/berlioz-editeur-md-lot2-phase0`, base 3f06ba6.
  - **Mesure 1 (round-trip config EDITION list-classic, 24 docs reels)** : 0 throw, idempotent 22/24
    (les 2 non-idempotents sont SANS perte de texte), fidelite texte plat 21/24 sans perte, 3/24 avec
    perte REELLE (max 3,42 %), cause racine unique PROUVEE (repro minimal) = **fence de code imbrique
    dans un item de liste** -> contenu du fence perdu. Frontmatter 15/15 octet pour octet. Verdict :
    PROCEDER, le garde de fidelite (compare le TEXTE PLAT, pas le markdown brut) detecte et BLOQUE la
    perte. Instrument corrige en cours de route (mots bruts 4,08 % = faux, echappement `a\_b` ; texte
    plat 3,42 % = vrai). Le round-trip laisse ouvert au lot 1 (indent-list vs list-classic) est tranche ici.
  - **Mesure 2 (fs.watch natif sur ce WSL, Node 22.22.1)** : recursif SUPPORTE (mesure), writeFile ->
    change, rename atomique = 1 evenement propre sur la cible (temp `.`-prefixe a filtrer), rafale 5 -> 2
    evenements (debounce 300 ms OK), cout negligeable (0,64 Ko/watcher, 1 watcher recursif/projet),
    recursif fire sur node_modules/.git donc filtrage a la reception obligatoire. Non mesure : FS reseau,
    franchissement WSL/Windows.
  - **Dette polling -> evenement (notee au 1d) : SOLDEE en conception.** Le polling front 2,5 s du 1d est
    remplace par l'evenement moteur `project.asset.changed` (fs.watch + debounce 300 ms + origine
    berlioz/externe), bouton manuel conserve en secours. Verbe `project.asset.write` (garde `estAssetScanne`
    reutilisee + levier `asset-write-unguarded` + atomicite temp+rename + empreinte sha256), `read` etendu
    additivement au hash, souscription par verbe explicite `project.asset.watch` (2 declencheurs de
    liberation). Decoupage propose : **2a moteur** (verbe+event+falsifs, front intact, deployable seul) /
    **2b edition** (mode Edition + garde fidelite) / **2c conflit + retrait polling**. 8 falsifs regle 9 par
    surface dans la CONCEPTION. En attente du checkpoint GO Jarvis puis ordre 2a. Questions ouvertes Matteo :
    deploy groupe vs intermediaire apres 2a ; fence-in-list en lecture seule a l'ouverture ou blocage au save ;
    perimetre de la barre d'outils.
- **LOT 2A (socle moteur) - LIVRE (2026-09-06).** Front intact (polling 1d en place jusqu'au 2c), deployable mais
  NON deploye (deploy groupe en fin, decision Matteo). Branche `feat/berlioz-editeur-md-lot2a-moteur`, base main a04f691.
  - Empreinte sha256 partagee (`projects/empreinte.mjs`) : UNE fonction, utilisee par read, write et le watcher.
  - `project.asset.read` etendu ADDITIVEMENT : `hash` dans le retour mode "text" (appelants 1a/1c/1d inchanges,
    regression test-projet D16 verte).
  - Verbe `project.asset.write` (`projects/write.mjs`) : garde `estAssetScanne` REUTILISEE + restriction md/txt +
    baseHash OBLIGATOIRE (absent -> refus "empreinte de base manquante", amendement revue Jarvis) + conflit
    baseHash != disque -> `{ok:false,conflict,current,hash}` sans ecriture + ecriture atomique temp+rename (fenetre
    TOCTOU assumee, documentee) + memo de la derniere ecriture Berlioz par chemin (supervisor). Leviers regle 9 :
    `asset-write-unguarded`, `write-throw-before-rename`.
  - Evenement `project.asset.changed {slug,path,hash,origine}` (`projects/watch.mjs`) : **CORRECTION mesuree** - le
    watcher est NON-recursif sur le DOSSIER du document ouvert, pas recursif sur la racine. Mesure du 06/09
    (`docs/mesures/lot2-phase0/diag-rename.mjs`) : un fs.watch recursif CESSE de voir un fichier apres un temp+rename
    (delta 0), or l'ecriture Berlioz EST un temp+rename -> il aurait ete aveugle aux ecritures externes suivantes ; le
    non-recursif sur le dossier survit. Debounce 300 ms, origine berlioz/externe par comparaison d'empreinte. Levier
    `asset-origine-toujours-berlioz`.
  - Verbe `project.asset.watch {slug,path,on}` : un seul watcher, liberation par on:false ET par la deconnexion du
    client (`dev-bridge.mjs` envoie on:false a ws.close ; en Tauri l'arret du process ferme le watcher). Le verbe write
    N'EMET PAS l'evenement (le FS est la seule verite). `HostEvent` additif dans `agentHost.ts` (le pont forwarde deja).
  - **Falsifs regle 9 TOUS VERTS** (`sidecar/test-asset-write-watch.mjs`, harness moteur sans 8790, 25 checks) : les 4
    vecteurs partages (bon baseHash -> ok+event berlioz ; baseHash perime -> conflict+current sans ecriture ; hors
    projet -> refus ; ecriture externe -> event externe < 1 s) + RED-DEMOS sous leviers (garde tombe -> hors-projet
    inscriptible ; comparaison sabotee -> externe mal etiquete berlioz ; throw entre temp/rename -> cible intacte +
    orphelin temp) + desarmement (aucun event apres on:false). Regressions : test-projet D16 verte, build front (tsc+vite) 0.
    2b (edition + garde fidelite) et 2c (conflit + retrait polling) restent ouverts.
- **LOT 2B (edition + enregistrer) - LIVRE (2026-09-06).** Front pur (moteur inchange sauf un commentaire write.mjs
  corrige). Branche `feat/berlioz-editeur-md-lot2b-edition`, base main 0fbb79a. Le polling 1d reste en place (retire au 2c).
  - Mode Edition (`DocumentEditor.tsx`) : bouton Modifier -> meme editeur Plate EDITABLE, memes plugins list-classic,
    barre d'outils minimale (H1-H3, gras, italique, code, liste a puces/numerotee, lien, tableau ; transforms Plate v53
    VERIFIES au runtime : `tf.h1.toggle`/`tf.ul.toggle`/`tf.toggleMark`/`tf.insert.table`, PAS `tf.insertTable` du doc
    context7 qui n'existe pas - regle 13). Modes EXCLUSIFS (edition sans commentaires, lecture sans saisie), par bascule
    de composant dans DocumentView.
  - Indicateur "Modifie, non enregistre" (dirty sur operations non-selection), Enregistrer + Ctrl+S. Confirmations :
    quitter l'edition / passer en edition avec remarques non envoyees. Frontmatter split-off (1a) invisible en edition,
    re-prefixe OCTET POUR OCTET a la sauvegarde.
  - Garde de FIDELITE (`src/lib/fidelite-md.mjs` + test hermetique) AVANT chaque write : serialise -> re-deserialise ->
    compare le TEXTE PLAT (aplatir-texte du 1c), PAS le markdown brut ; different = sauvegarde BLOQUEE avec message. Cause
    connue = fence-in-list (mesure S1). Seam `__fideliteDesarmee` pour la red-demo. LECTURE SEULE a l'ouverture (decision
    Matteo) : le meme controle joue a l'ouverture (CommentedMarkdown.onFidelite) ; si perte, pas de bouton Modifier + message.
  - Conflit au save (baseHash perime) : au 2b, message SEUL "le fichier a change sur le disque", texte de Matteo CONSERVE,
    pas d'ecrasement (ecran de choix au 2c). Commentaire write.mjs corrige (suivi Jarvis) : l'ecriture externe dans la
    fenetre TOCTOU est perdue ET non signalee, fenetre de quelques ms assumee.
  - GATE : verify-kit `edition.verif.mjs` (harness stubbe, AUCUN 8790, 31 checks : modes/toolbar/dirty/Enregistrer+bon
    baseHash+frontmatter octet/Ctrl+S/confirmations/Modifier-avec-remarques/lecture-seule-fence/garde-de-fidelite +
    RED-DEMO desarmee) + oracle vision 4 captures (edition, dirty+toolbar, lecture seule, garde-alerte) 0 erreur console
    + falsif unite fidelite-md.test.mjs (temoin positif fence-in-list + controles negatifs) + regressions 1a-1d vertes
    (doc-view, comment-flow, send-diff, send-diff-auto) + build front tsc+vite 0. **Lot 2c (conflit UI + retrait polling +
    disparu au watch) reste OUVERT.**
- **LOT 2C (conflit + evenement) - LIVRE (2026-09-06).** DERNIER lot du 2. Moteur additif seul (evenement disparu) ;
  le reste est front. Branche `feat/berlioz-editeur-md-lot2c-conflit`, base main 1aadc7f.
  - Moteur ADDITIF : `watch.mjs` emet `project.asset.changed { hash: null, origine: "externe" }` quand le fichier
    surveille DISPARAIT (readFileSync echoue) ; `HostEvent.hash` elargi a `string | null` (documente).
  - Front souscription : a l'ouverture d'un document, `project.asset.watch({ on: true })` ; `on: false` au demontage /
    changement de document (cleanup d'effet dans DocumentView). Un seul document surveille a la fois.
  - Consommation `project.asset.changed` via `agentHost.onEvent`, FILTREE sur le chemin ouvert. Origine "berlioz"
    IGNOREE. Origine "externe" : en Lecture avec instantane -> relecture + diff auto (REMPLACE le polling) ; en Edition
    -> bandeau non bloquant "Un agent a modifie ce fichier pendant ton edition" (ne ferme pas l'edition, ne touche pas
    au texte). hash:null -> "disparu".
  - **DETTE POLLING -> EVENEMENT SOLDEE (code)** : retrait complet du polling 1d de CommentedMarkdown (POLL_*, pollRef,
    __pollDiffConfig, etats poll-attente/poll-timeout). Bouton manuel "Voir les changements" CONSERVE en secours ;
    message "surveillance indisponible" si le verbe watch echoue.
  - Ecran de conflit au save (DocumentEditor) : `write -> { ok:false, conflict:true, current, hash }` -> diff jsdiff base
    (texte a l'ouverture / derniere sauvegarde, en memoire) vs disque, deux choix "Garder ma version" (re-write avec
    baseHash = hash disque -> ecrase) / "Reprendre la version du disque" (recharge l'editeur avec current, base = hash,
    dirty a zero, aucun write). Texte de Matteo CONSERVE tant qu'aucun choix. Drapeau ecriture EN VOL (un 2e Ctrl+S
    pendant un write en vol est ignore).
  - GATE : verify-kit `conflit-evenement.verif.mjs` (28 checks : souscription on:true/on:false, diff par evenement +
    AUCUNE requete hors evenement, berlioz ignore, bandeau edition + texte intact, ecran de conflit + Garder/Reprendre +
    falsif 8 texte conserve, drapeau en-vol -> 1 write, disparu hash:null, surveillance indispo + secours manuel) +
    `send-diff-auto.verif.mjs` REECRIT pour l'evenement (diff auto par evenement + diff sans barre + defilement 1re modif)
    + oracle vision (conflit-ecran, conflit-banniere-edition, conflit-diff-evenement) + regressions 1a-2b vertes
    (doc-view, comment-flow, send-diff, edition) + fidelite unit + sidecar 2a verts + build tsc+vite 0.
  - **LOT 2 CLOS COTE CODE (2a + 2b + 2c).** Dette polling -> evenement SOLDEE. Reste : DEPLOY GROUPE (1d + 2a + 2b + 2c)
    + recette Matteo, puis demontage du worktree annonce. Derniere surface Reglages "Vue mobile" toujours ouverte.
  - AMELIORATION POSSIBLE (note revue Jarvis, PAS dans le lot) : en Lecture SANS instantane (Matteo lit, aucun envoi),
    un evenement externe est IGNORE - la vue ne se rafraichit pas d'elle-meme. Acceptable aujourd'hui ; piste = proposer
    un rechargement par bandeau ("le fichier a change, recharger ?").

## Chantier - commandes CC inter-agents (ordre 2026-09-19-1927) - Lots A + B LIVRES, Lot C DIFFERE

Suite du chantier "commandes CC natives" du 26/08 (PRs #83/#84/#85, baseline 62193a4) qui avait
EXPLICITEMENT differe le ciblage d'un agent PAR un autre. But : qu'un coordinateur commande ses
subordonnes directs (/clear, /model, /context, skills curees) sur le canal inter-agents.

**Phase 0 (analyse-d'abord, 2026-09-19, aucun code) - mesures qui portent la conception :**
- **/context et /model se dispatchent par injection de chaine dans la session SDK streaming**
  (comme /clear le 26/08). Mesure : sonde jetable, SDK @anthropic-ai/claude-agent-sdk 0.3.215,
  modele haiku, cwd temp. /context rend sa table complete ; /model sonnet bascule reellement la
  session au tour suivant ; commande inconnue -> "Unknown command" (jamais traitee comme texte).
- **FAUX-VERT capturerTour (mesure sonde 2, includePartialMessages:true = config reelle
  agent-child.mjs:915) :** la sortie des built-in arrive UNIQUEMENT en message assistant COMPLET,
  ZERO text_delta. capturerTour (supervisor.mjs:3754) n'accumule QUE les text_delta -> il rend
  VIDE pour /context et /model. Les skills du 26/08 marchaient car ce sont de VRAIS tours modele.
  -> capturerTour A ETENDRE (Lot B). Meme risque a mesurer cote rendu du CHAT UI (Lot B/sous-lot UI).
- **Le graphe (graphe.mjs) est NON-ORIENTE** (aretes bidirectionnelles, autoriseEnvoiPeer
  symetrique) et "role" = le champ description en texte libre (supervisor.mjs:2143). Il ne peut PAS
  exprimer la direction coordinateur->subordonne. -> relation orientee AJOUTEE (Lot A).

**Lot A - autorisation dirigee (donnees + predicat, ZERO cablage commande) - LIVRE :**
- `sidecar/src/coordination.mjs` (NOUVEAU, PUR) : `peutCommander({from,to,coordinateurDeTo,graphe})`
  = ok ssi from est le coordinateur DIRECT de to (direction, une seule verite portee par le champ
  `coordinateur` de l'enfant) ET l'arete C1 existe (defense en profondeur). Transitivite HORS SCOPE
  v1 (decision Matteo). Plus `validerCible` (integrite : existante | null, jamais soi-meme, jamais
  reference morte) et `subordonnesDe` (les subordonnes se DERIVENT du scan, jamais stockes).
- `sidecar/src/supervisor.mjs` : verbe `agent.coordinateur` (pose le champ, audit
  `agent.coordinateur-modifie`). VERBE DISTINCT et NON agent.update : une modif de hierarchie est un
  DROIT, visible seule dans le log. Suit le precedent `agent.pairs` (relation = verbe dedie).
  DECISION prise (deviation assumee vs "classer dans champs-agent" de l'ordre) : coordinateur n'est
  PAS dans CHAMPS_AGENT, car une entree droits y ouvrirait un 2e chemin d'ecriture NON VALIDE via le
  bucket droits d'agent.update. Meme resultat securite (droit, refuse au telephone, gate), plus fort
  (un seul ecrivain valide). Pas d'exposition mobile (verbe absent du projeteur telephone).
- **Falsif (regle 9) :** lever `commande-hierarchie-ouverte` (sabotage.mjs) ouvre la direction ->
  (b) un non-coordinateur ET (c) le sens inverse subordonne->coordinateur passent au lieu de rougir.
  `sidecar/coordination.test.mjs` : controle POSITIF (coordinateur commande subordonne = ok) dans le
  MEME run que les negatifs -> mesure : 13/13 vert normal ; sous le lever 3 rouges (b, c, defaut-deny),
  positif vert. CASE COORDINATION-DIRECTION dans test-falsification.mjs. Scripts `test:coordination`
  + `test:coordination:falsify` ; coordination.test.mjs ajoute a `test:sec`.

**Lot B - LIVRE (capturerTour etendu + interception inter-agents + allowlist + UI). PR (1 seule, commits separes).**
- capturerTour etendu (capture-tour.mjs : texteDuTour, deltas prioritaires, repli sur l'assistant
  complet si 0 delta). Mesure : capture-tour.test.mjs 5/5 ; falsif built-in-assistant-ignore rougit
  (CASE CAPTURE-TOUR-BUILTIN). Sans ca /context et /model reviennent vides (sonde 2 Phase 0).
- Interception dans le handler bus-out (supervisor.mjs, apres la garde graphe C1, ou `from` est
  impose par l'IPC) : commandeInterAgent(payload.text) STRICT -> peutCommander(from,to,coordinateurDeTo
  depuis meta.coordinateur, graphe) -> dispatch brut (executerCommandeTelegram : /clear->clearAndReboot,
  sinon capturerTour) + livrerResultatCommande (message bus a l'expediteur). Non autorise -> refus court.
  Pas une commande -> [BUS] inchange. Defaut-deny. Mesure : test-commande-inter.mjs (VRAI chemin IPC)
  9/9 (dispatch + sortie revient ; non-coordinateur refuse ; hors-liste -> [BUS]) ; falsif
  allowlist-inter-ouverte rougit (CASE COMMANDE-INTER-DENY).
- Allowlist SEPAREE `COMMANDES_INTER_AGENTS` (clear, model, context + skills coord/memoire). Telegram
  INCHANGE (pas de model/context). commandeInterAgent : parseur STRICT (message entier = commande
  exacte ; /model exige un arg). Mesure : allowlist-inter.test.mjs 6/6.
- Falsif (a) defaut-deny = COMMANDE-INTER-DENY ; (d) /clear vide vraiment = INHERITE de clearAndReboot
  (lever clear-reboot-sans-clear, test-clear-reboot ; l'interception route /clear vers executerCommandeTelegram) ;
  (e) /context revient NON VIDE = capture-tour.test + POSITIF-3 de test-commande-inter.

**Sous-lot UI (scope Matteo 2026-09-19) - LIVRE.** Constat mesure : le rendu du fil (useRoster.ts:538-556)
ne grossit la bulle que des text_delta ; la branche assistant (560-574) ne lit que tool_use. /context et
/model (assistant complet, 0 delta) n'affichaient RIEN. Fix : chat-stream-assistant.mjs
(materialiserTexteAssistant, materialise le texte assistant complet si 0 delta, anti-double-comptage) +
useRoster (branche assistant) + StreamPayload.message.content.text (agentHost.ts) + levier
assistant-complet-ignore (uiSabotage.ts). Mesure : chat-stream-assistant.test.mjs 4/4 ; falsify rougit.
PAS de nouveau visuel (reutilise le rendu de bulle assistant existant) -> pas de gate visuel.

**Lot C - OUVERT/DIFFERE :** UI reglages pour editer la relation coordinateur. Pour la preuve live,
la relation est SEEDEE A LA MAIN (decision Matteo). UI apres.

## 1. EN COURS ET CHANTIERS DE FOND

> La pause du 09/08 est LEVEE : le projet est actif (le chantier "Nouvel agent" vient d'etre livre en 5 briques, ci-dessus). L'encadre "PROJET EN PAUSE" du 09/08 a ete retire car il ne decrit plus l'etat courant. Les notes ci-dessous sont des chantiers de fond encore ouverts, conservees comme etat de reference.

**Le chemin critique reste la section 2, la migration.** C'est le seul chantier qui change la nature
du produit : faire vivre les agents dans Berlioz au lieu de les faire vivre à côté. `2.3` est à 5
lots sur 6, `2.10` a été tranché par Matteo le 02/08. Tout le reste de la section est ouvert.

**Le chantier 4.0, les arbitrages** - lots 1, 2, 3 et 5 livrés le 02/08, `4.0bis` livré le 03/08.
**Le lot 4 n'attend pas une décision, il attend de la matière** : le seuil de vieillissement doit se
fonder sur des délais réels, et **il n'en existe qu'un seul** - 3 min 40,77 s, le 03/08, sur le
premier arbitrage réel (`043942e1`, posé 11:19:33.197Z, répondu 11:23:13.969Z depuis le téléphone).
Une seule mesure, prise un jour où Matteo regardait son téléphone : elle ne fonde rien. Des questions
mises en scène pour alimenter le relevé ne fonderaient rien non plus.

**Le risque résiduel connu, si quelqu'un touche au dépôt pendant la pause** : `6.17`. Trente vecteurs
font encore `fuser -k 8790/tcp`, qui est le port de la production. C'est le mécanisme exact des
13 minutes d'écran noir du 03/08.

*État antérieur, conservé :*

**La version servie et la trace du relèvement** - livré le 02/08 au soir. Voir 6.11.

**Le chantier 4.0, les arbitrages** - lots 1, 2, 3 et 5 livrés le 02/08 au soir. **Le lot 4 attend
de la matière**, pas une décision : aucun seuil ne se fonde sur des questions mises en scène.
État détaillé en section 4.0. Un agent pose sa question sans passer par Jarvis, elle s'affiche sur
les deux surfaces, Matteo peut y répondre depuis l'une ou l'autre, et la réponse devient une
décision de projet. Reste le cycle de vie (`à revalider`, `sans objet`) et le seuil.

*État précédent, mesuré le 02/08 à 18h50, avant l'ouverture de 4.0* : rien en vol, `main` à
`4e2a552`, `git worktree list` ne rendait que l'arbre principal, `gh pr list` était vide, les six
SHA du 01-02/08 étaient ancêtres de `origin/main`.

### Le chantier du tableau de bord des projets - LIVRÉ ET EN PRODUCTION (02/08)

Ouvert le 01/08 à 17h53 sur une demande de Matteo en vocal, clos le 02/08 à 18h45 sur sa
demande. **La frontière avec le planning est une frontière de TEMPS et non de contenu** : le
planning répond « que se passe-t-il aujourd'hui », le tableau de bord « où en est ce projet ».

| PR | ce qu'elle ferme |
|---|---|
| #11 | l'écran projet mobile **cesse de jeter et de compter faux** : décisions de projet et backlog rendus, `clos` compté, les listes tronquées le disent |
| #12 | un **destinataire suivi et jamais lançable** : Berlioz enregistre les ordres de Claudette sans jamais la lancer |
| #13 | les **liens externes** traversent les quatre étages, transport puis surface |
| #14 | `verify/berlioz-debout.mjs` : fermer une fenêtre de vérification devient un geste |
| #15 | l'**accord des deux surfaces**, et le prédicat d'état d'ordre n'existe plus qu'une fois |
| #16 | l'assertion de conversation **cesse de se satisfaire de sa propre question** |

**La mesure qui a cadré le chantier, et la première conclusion était fausse dans les deux sens.**
Le premier cadrage disait « aucun champ de lien externe n'existe » : faux, `links` était écrit
depuis toujours. Le second disait « c'est à 100 % un problème de surface » : faux aussi. Il y
avait **quatre coûts distincts**, de zéro à trois étages - donnée jetée au rendu, surface seule,
transport puis surface, verbe puis transport puis surface. Les fondre aurait fait estimer un item
à trois étages comme un item à zéro.

**Ce que le lot 5 a corrigé et qui n'était pas dans la demande** : le bureau et le téléphone
donnaient **deux réponses différentes à la même question** - « 2 ouvertes » contre « 1 ouverte »
sur les mêmes données, pendant douze heures. Cause : le prédicat d'état d'un ordre était **redit**
en quatre endroits, corrigés un par un à des heures différentes. Il vit désormais dans
`src/lib/etat-ordre.mjs`, fichier physique unique importé par le bureau et **servi tel quel** au
téléphone, sur le patron de `status-agent.mjs`.

**Le fait de la journée du 02/08** : l'ordre de clôture de ce chantier est le **dixième** posé sur
le bus réel, et le **sixième** adressé au destinataire suivi. Le régime de double écriture n'est
plus manuel.

### Ce que la vérification a trouvé, et qui n'était pas ce qu'on cherchait

Sept lots livrés, et **le motif dominant n'est pas le bug produit** : c'est l'instrument qui ne
mesure pas ce qu'il prétend.

- **Un test vert qui ment protège le test rouge d'à côté.** Le rouge « modèle non mesuré après le
  tour » a survécu des semaines et coûté trois tours de modèle. La chaîne du modèle était **saine
  de bout en bout** ; l'assertion juste au-dessus, verte, se satisfaisait de l'écho de son propre
  prompt, donc aucun tour n'avait jamais lieu. On cherche la cause dans celui qui rougit, jamais
  dans celui qui passe juste avant.
- **Les témoins positifs ont rougi quatre fois sur le décor, jamais sur le produit.** Sans eux,
  des assertions de troncature auraient été vertes à vide.
- **Une assertion d'absence est vraie à vide** tant qu'on ne la gate pas sur la présence de ce
  qu'elle inspecte. Trois l'ont été et ont été durcies.
- **Les gestes d'outillage font plus large qu'une décision** : une capture de référence embarquant
  l'heure courante, un `--update-snapshots` repeignant une baseline explicitement refusée, un
  `add -A` doublé d'un `grep -v` qui masquait ce que le `-A` venait d'ajouter. Un drapeau qui
  écrit se lance sur la cible nommée.
- **« Mergé » ne veut pas dire « appliqué »**, et le régime diffère par nature de fichier. Détail
  en 10bis.9.

---

## 1bis. ARCHIVE DES JOURNÉES LIVRÉES

Ce qui vivait en section 1 tant que ces journées étaient en cours. **Déplacé ici le 02/08, pas
supprimé** : la section 1 doit dire ce qui est en cours, et l'historique doit rester lisible.
Aucune ligne n'est réécrite, ce sont les textes d'origine.

### La journée du 01/08 - sept PR, et le premier aller-retour réel du projet

| PR | lot | ce qu'elle ferme |
|---|---|---|
| #1 | la porte de dispatch | `order.dispatch` seule porte, `bus.publish` refuse le type `order`, trois leviers |
| #2 | le harnais mobile qui voit | trois dépendances non injectées, une correspondance de méthode fausse, et une garantie de câblage qui a trouvé trois routes de plus |
| #3 | les deux défauts d'affichage | `__non-classe__` rendu brut, la clôture perdue par la projection mobile |
| #4 | le poste comme participant | un ordre venu du poste ne pouvait recevoir aucune réponse |
| #5 | le rejet silencieux | trois natures de rejet comptées, plus le build cassé sur `main` depuis 4 h |
| #6 | la projection mobile | 9 champs, et une **partition déclarée** qui rend impossible la perte silencieuse d'un champ |
| #7 | le planning groupé par agent | les demandes en attente sur l'agent, jamais sur la carte d'ordre |

**Le fait de la journée** : un ordre réel dispatché par la nouvelle porte, acquitté, **visible
sur le téléphone de Matteo**. Premier aller-retour complet du projet, sur des données réelles et
non un décor.

**Régime de dispatch changé le 01/08 à 11h57** : tout ordre envoyé à Claudette est désormais
**aussi publié dans le bus réel**. C'est le lot 5 de 2.3 avancé à la main, pour que le planning
se peuple de vrai travail. Rien n'est émis qui ne soit vrai.

### Ce que la journée a coûté en erreurs, et leur racine unique

Neuf corrections entre Jarvis et Claudette, **aucune trouvée par relecture, les neuf par rejeu**.
Racine commune, formulée en cours de route et retenue : **une lecture donne toujours une
réponse, un run rate ou rougit.**

Cinq visages mesurés dans la journée : compter les leviers au jugé ; compter les causes au jugé ;
déduire un rendu d'une donnée ; vérifier sans lancer le build ; appliquer à un individu une
propriété mesurée sur son groupe. Plus un sixième, le plus discret : **on peut aussi se tromper
en étant prudent** - une prudence qui repose sur une propriété non mesurée ne produit ni rouge ni
faux vert, juste une mesure qu'on ne fait pas.

### Ce que la journée du 31/07 a livré, dans l'ordre

Neuf ordres dispatchés, neuf livrés, tous vérifiés par Jarvis avant push.

| lot | commit | ce qu'il ferme |
|---|---|---|
| Dossier unique et remote | `464bf66` | dépôt renommé `berlioz`, backlog dans les diffs, historique sur GitHub privé |
| Résidus du renommage | `ef4b9e3` | lib Rust, fixtures mortes, sources Tailwind, un rouge déclaré |
| Refonte mobile lot A | `793b609` | un refus n'est plus un vide, et le câblage de production a un vecteur |
| Refonte mobile lot B | `1f67dc5` | trois états, un planning, des gestes qui savent échouer |
| Sentinelle | `14de947` | elle survit au lancement qu'elle ne peut pas faire |
| Relance automatique | `794bf32` | Berlioz se relève seul, et son compteur de borne était mal remis à zéro |
| Droit d'agir, surface | `e193d7c` | approbations et confort depuis le téléphone |
| Droit d'agir, octroi | `e5c5aac` | un code de sentinelle accorde l'action, sans bureau |
| Canal Telegram et noms | `59ee75c` | l'état d'un canal se mesure, et se relance depuis le téléphone |

**Ce que la recette de Matteo a trouvé et qu'aucun vecteur n'avait vu** : un bouton de relance
qui ouvrait un 401 depuis toujours, une sentinelle qui mourait du geste censé sauver, un droit
d'agir inatteignable depuis l'appareil censé s'en servir, et un écran incapable de dire si un
agent travaillait - la question même qu'il posait.

### Ce que le lot 4 a fermé, pour mémoire

- `agent.droits` - `2a53fe4`. Le seul champ classé droit, `allowed_tools`, n'était écrit
  nulle part. Vocabulaire tenu : la liste dit ce qui passe **sans approbation**, pas ce qui
  est permis - retirer un outil ne l'interdit pas, ça demande à être réveillé.
- `agent.mcp.etat` et `agent.mcp.valider` - `ca201ed`. Valider dit qu'on les a vus, pas
  qu'ils sont sûrs. Ici, contrairement à `allowed_tools`, la promesse de blocage est vraie et
  l'écran a le droit de l'écrire. Valeurs d'environnement jamais rendues : le masquage est
  structurel, seules les clés passent dans le JSX.
- `mobile.tailnet` - `d8d1877`. L'accès distant se mesure au lieu de se deviner : le serveur
  compose réellement son adresse tailnet et rapporte ce qu'elle a répondu.
- L'accueil au repos - `004c11f`, et l'extension de la garantie anti-bridage à `src/lib`
  plus la surveillance de l'absence de verdict - `4e72c0d`.

**Deux trous mesurés pendant les audits, non bloquants, à traiter en suivant** (détail en 6.6,
6.7 et 6.8).

---

---

## 2. LA MIGRATION - le chemin critique

C'est le chantier que Matteo a nommé en premier le 30/07 au soir, et il est le plus ancien
du backlog : faire tourner Jarvis et Claudette **dans** Berlioz au lieu de terminaux séparés.
Les deux prérequis identifiés le 23/07 sont tombés (mémoire procédurale mergée le 23,
MCP par agent mergé le 24).

Source de l'ensemble : `Roster-Migration-Setup-2026-07-23`, `Roster-Plan-Priorise-2026-07-24`
axe 1. Note de reprise vault : `Berlioz-Pont-Etat-Reprise-2026-08-19`.

---

### ÉTAT DU PONT au 19/08 soir - phases 1-3 FAITES, mécanisme complet

Le MÉCANISME de migration est prouvé de bout en bout, des deux mains (Claudette + Jarvis en
rejeu croisé). Ce qui reste est OPÉRATIONNEL, pas du mécanisme. Consolidation ce soir (décision
Matteo), vrai cutover à froid next session.

**FAIT et mesuré :**
- **Phase 1 (import + mesure, cobaye Claudette)** : un agent hébergé importé démarre dans le
  Berlioz PROD (superviseur 195957, ~/AgentDesk), identité + mémoire chargées, répond. Non-mutant
  PROUVÉ (import copy, fingerprint before===after ; source intacte, seul .claude/memory a bougé =
  écritures terminal légitimes). Zéro collision peer (claude-peers déclaré mais NON monté, strictMcp
  ferme le .mcp.json).
- **Phase 2 (isolation structurelle)** : `disallowedTools` par agent via champ agent.json
  `disallowed_tools`, montage buildSessionOptions. **MERGÉ 953f2e7 + DÉPLOYÉ prod** (témoin des deux
  mains). Prouvé 3 façons : init (write vectors absents), write-attempt de la main de Jarvis (aucun
  fichier créé), F1 à sec (levier `disallowed-tools-ignore` -> restriction disparaît). Correction
  mesurée : la liste initiale ratait EnterWorktree (vecteur .git du 09/08) + Workflow ; étendue à 18
  vecteurs. Équivalence : tâche lecture -> résultat == vérité-terrain.
- **Phase 3 (import Jarvis, vault critique)** : Jarvis hébergeable, VAULT Obsidian MONTÉ ET
  FONCTIONNEL (a lu la vraie note `00-Dashboard/Home.md` via `obsidian-vault`, contenu confirmé par
  Jarvis). Mécanisme : MCP local monte malgré strictMcp via `declarer -> agent.mcp.valider ->
  serveursAMonter -> serveursMcp`. Sélectif : `{obsidian-vault, qmd}` seulement (telegram-jarvis +
  claude-peers NON déclarés -> pas de 2e poller, pas de collision). Witness init : mcp_servers=
  [obsidian-vault, qmd, berlioz-arbitrage, roster-bus], write vectors absents, auto+garde, 84 skills.
  Hazard attrapé avant exécution : le `session-start.sh` copié du HOME (tueur de pollers Telegram)
  neutralisé dans la copie avant start ; setup réel + poller 4656 de Jarvis intacts.
- Cleanup réversible après chaque phase : aucun agent de mesure laissé, 3 agents prod (agenttest/dev/
  main) intacts, sources non-mutées.

**RESTE (opérationnel, next session à froid, pleine capacité) :**
- **Pleine capacité** : `disallowed_tools` n'était QUE pour le double-run isolé de mesure. Les agents
  migrés pour de vrai gardent TOUS leurs droits (pas de disallowedTools).
- **Telegram par INSTANCE, pas par agent** (intuition Matteo + audit 2.8 : 1 token=1 connecteur=
  1 agent) : provisionner un NOUVEAU token/bot pour le Jarvis-Berlioz, qui tourne en parallèle SANS
  couper le terminal. La "bascule Telegram" n'est donc PAS un switch du même token (pas de
  double-poll), c'est un nouveau bot pour l'instance Berlioz. Beaucoup plus propre que 2.8b prévoyait.
- **Double-run pleine capacité** : les deux (terminal + hébergé) en parallèle sur du vrai travail,
  isolation d'écriture par convention le temps de valider, puis cutover.
- **Cutover** : Matteo fait le `wsl --shutdown` (répare le pont graphique WSLg mort + table rase),
  relance les sessions ; reprise sur ces mêmes bases.

---

**2.1 Reprendre la mémoire procédurale à l'import** - **VÉRIFIÉ E2E le 19/08** (phase 1 de la
migration, ordre `2026-08-19-0805`, branche `fix/phase1-import-memoire-reel`).

La formulation d'origine - « l'import crée un dossier mémoire vide » - était **périmée** : elle
datait d'avant le 23-24/07. Le code reconstruit la mémoire depuis les commits `f9261e5` (« un agent
importé démarre avec sa mémoire ACTIVE ») et `d1af743`. La phase 1 ne construit donc pas, elle
**vérifie de bout en bout sur un setup réel** et ferme 3 bords.

**Recette (rejeu, pas lecture)** : `sidecar/test-import-memoire-reel.mjs`, 9/9. Import COPY de mon
setup réel (`~/projets`) vers un agent JETABLE, puis `buildSessionOptions` sur l'agent importé.
Mesuré : les deux magasins sont repris (harnais 87 notes, projet 23 notes, index des deux), l'index
de MA mémoire atteint réellement l'append de session (première entrée + notes `feedback_`), le
sous-magasin `projet` est injecté et NOMMÉ (pas fondu), `agent_journal.md` et 72 notes `feedback_`
sont importés comme fichiers ouvrables, et mon `CLAUDE.md` est copié.

**Zéro mutation** (contrainte 6.22) : import en mode COPY, source lue en lecture seule ; prouvé par
DEUX empreintes indépendantes (la mienne avant/après + `source_untouched`/`fingerprint` que l'import
produit lui-même, I3).

**Falsification (règle 9)** : la recette ROUGIT quand on casse la reprise - `MEMORY.md` vidé
(l'index disparaît de l'append, avec témoin avant/après), dossier mémoire absent (aucun bloc), et le
levier explicite `ROSTER_SABOTAGE=memoire-non-injectee` (en sous-process, car `sabotage.mjs:14` lit
l'env au chargement du module - un toggle runtime ne déclencherait rien).

**Les 3 bords** :
- **Bord 1, DETTE DIFFÉRÉE (Matteo, ne pas oublier)** : les magasins harnais des SOUS-PROJETS ne sont
  PAS transportés. L'import ne reprend que le magasin du dossier source lui-même ; les sous-projets
  sont DÉCLARÉS non repris dans le rapport, pas copiés. Mesure du 24/07 : le setup réel a **9
  magasins / 62 notes**. Arbitrage assumé (mémoire principale seulement). Voir **2.11**.
- **Bord 2, mode reference** : ne copie AUCUNE mémoire (l'agent pointe la source, amnésique par
  partage). `copy` reste le défaut ; `reference` porte déjà un AVERTISSEMENT explicite dans
  `importer.mjs` (« Mémoire NON copiée (mode reference) ... la mémoire de l'agent source, qui n'est
  pas la sienne »). Documenté, rien à changer.
- **Bord 3, journaux** : le journal du VAULT (`05-Journal`) vient par le connecteur `obsidian-vault`
  (phase 2, 2.2), **PAS** par l'import. Le journal narratif `agent_journal.md` (dans la mémoire), lui,
  EST importé (prouvé R5). Distinction à ne pas confondre.

**2.11 TRANSPORTER LES MAGASINS DE SOUS-PROJETS À L'IMPORT** - OUVERT, ouvert le 19/08 (bord 1 de
2.1). Aujourd'hui l'import ne reprend que le magasin du dossier source ; les magasins harnais des
sous-projets (`~/.claude/projects/-home-matteo-linux-projets-OrientIA/memory` et voisins) sont
énumérés « non repris » mais pas copiés. Mesure du 24/07 : 9 magasins / 62 notes sur le setup réel.
Dette assumée par l'arbitrage « mémoire principale seulement » ; à traiter quand un agent importé
aura besoin de la mémoire d'un sous-projet. Non implémenté dans le lot phase 1 (décision Matteo :
inscrire, pas implémenter).

**2.2 Relier le vault par le connecteur `obsidian-vault`** - **MÉCANISME VÉRIFIÉ le 19/08** (phase 2,
ordre `2026-08-19-0820`, branche `fix/phase2-connecteurs-reel`). Option (b) tranchée le 23/07 : le
vault reste séparé, Berlioz s'y relie ; ce sont des serveurs stdio locaux, l'isolation claude.ai ne
les coupe pas.

Recette `sidecar/test-connecteurs-reel.mjs`, 10/10, même barre que la mémoire (DÉCLARÉ != MONTÉ) :
prouvé par rejeu que `qmd` (config réelle) + `obsidian-vault` (profil Jarvis) et `context7` (profil
Claudette), une fois **déclarés PUIS validés**, atteignent réellement `mcpServers` dans
`buildSessionOptions` - et que **déclaré sans validation N'ATTEINT PAS** les options
(`serveursAMonter` est la porte). `claude-peers` réellement déclaré par l'import de mon setup atteint
aussi les options après validation. Le `roster-bus` n'est pas usurpable (un serveur nommé
`roster-bus` est refusé). Falsification (règle 9) : re-déclarer démonte tout (retour en attente),
empreinte périmée par édition directe = rien ne monte, et les leviers `mcp-agent-monte-sans-validation`
/ `mcp-agent-non-monte` rougissent (en sous-process, l'env est lu au chargement du module).

**Ce qui reste (pas un blocage du mécanisme)** : le câblage « quel serveur pour quel profil » est une
décision de configuration (déclarer les bons serveurs à l'import de chaque profil), pas un manque de
mécanisme. Le mécanisme, lui, est prouvé.

**2.3 Brancher le planning sur les vrais ordres** - **EN COURS, 5 lots sur 6 livrés.**
Spec : `Berlioz-Spec-2.3-Planning-Ordres-Reels-2026-08-01` (vault), relue par Claudette.

**La mesure qui a cadré le chantier, et ma première conclusion était fausse** : le planning
n'avait jamais été peuplé en production **parce que personne n'a appelé, pas parce que rien ne
pouvait appeler** - `bus.publish` et l'outil MCP `bus_publish` des agents hébergés le
permettaient tous les deux. Ce n'était pas un émetteur qui manquait, c'était une porte nommée.

- Lot 1, la porte de dispatch - **FAIT**, PR #1.
- Lot 2, les deux défauts d'affichage - **FAIT**, PR #3.
- Lot 3, le rejet silencieux d'`aggregate.mjs:90` et `:116` - **FAIT**, PR #5.
- Lot 4, la couche plan d'agent sur le planning - **FAIT le 02/08**. Rendu sur les DEUX
  surfaces, depuis la donnée déjà lue. **La qualification « aucune persistance » est devenue la
  contrainte principale du lot** : une zone vide se lirait « cet agent n'a rien à faire » alors
  que la vérité peut être « son plan n'est plus lisible », et l'écran doit dire lequel des deux
  il est.
  **Ce qu'on s'interdit de dire, et c'est le cœur** : « plan disparu ». Un agent éteint qui n'a
  jamais eu de plan est dans le même état qu'un agent éteint qui en avait un - la donnée ne les
  distingue pas. L'écran parle donc de LISIBILITÉ et non du sort du plan : « aucune tâche
  annoncée » sur un agent qui tourne, « plan non lisible, agent éteint » sinon. Les deux
  énoncés sont vrais sans rien supposer.
  Prédicat unique dans `src/lib/plan-agent.mjs`, servi au téléphone comme `etat-ordre.mjs`.
  **Défaut trouvé en le mesurant et corrigé dans le même lot** : `startAgent` remettait
  `mcp_reel` à zéro depuis le 24/07 avec un motif qui portait une CATÉGORIE - « un souvenir
  présenté comme une mesure » - et le code l'appliquait à un seul membre. `plan` survivait donc
  au redémarrage d'un agent, et le bureau le rendait comme courant. La liste vit désormais dans
  `MESURES_DE_SESSION` avec le motif de chaque champ, et `test-etat-session.mjs` refuse tout
  champ d'`emptyState` non classé - **le troisième sera attrapé par la lecture, pas par la
  mémoire de quelqu'un**.
  **Non mesuré, et dit comme tel** : un agent sans ordre n'apparaît pas du tout sur le planning,
  qui groupe par agent à partir des ordres. Le cas « plan non lisible » n'est donc visible que
  pour un agent qui a des ordres et ne tourne pas.
- Lot 5, le chemin Jarvis - **FAIT le 01/08 au soir**. `/order` écrit désormais la note vault ET
  l'enveloppe bus, `/sync-agents` écrit les retours. **Décision de conception à ne pas perdre** :
  les retours ne portent PAS `from: claudette` mais l'identité qui émet réellement, plus un
  marqueur `rapporte_par` déclaré inerte - sinon, le jour où A2 arrive, un vrai retour d'agent et
  un retour relayé seraient indistinguables, et on perdrait la seule chose qui dit si Berlioz a
  **observé** ou si on lui a **raconté**. Autre décision : `/order` **refuse le dispatch** quand
  le bus est injoignable, plutôt que de mettre en file - une file silencieuse rendrait
  l'incomplétude invisible, ce qui est le défaut que le chantier répare.
  Mesure du 02/08 à 18h50 : **10 ordres sur le bus**, dont 6 au destinataire suivi, sur deux
  journées, avec leurs `order-ack` et `order-done`.
- Lot 6, la sortie du double régime - OUVERT, seuil non mesuré et déclaré tel quel.

**2.4 Recréer les permissions en règles d'approbation** - OUVERT. L'import ne reprend pas les
permissions, refus de sécurité assumé.

**2.5 Réintroduire les connecteurs claude.ai par agent** - MÉCANISME ÉTABLI le 19/08, **AUTH HEADLESS
À ARBITRER PAR MATTEO** (phase 2). Google, Gmail, Agenda, Notion (profil Jarvis), Vercel (profil
Claudette) sont coupés par l'isolation `disableClaudeAiConnectors:true`.

**Mesure, pas supposition** (`isolation.mjs`, citant la doc SDK `sdk.d.ts:5042`) : ce réglage ne coupe
QUE les connecteurs claude.ai **ambiants auto-récupérés** (~14 : Notion, Figma, Gmail, Drive...). Un
serveur `claudeai-proxy` passé **EXPLICITEMENT** via `mcpServers` « suit le flux de confiance MCP
normal » et charge malgré l'isolation (« any-source-true » ne gate que l'auto-fetch). Le chemin par
agent existe donc : déclarer le connecteur voulu comme serveur explicite, par le MÊME mécanisme que
2.2. TRANSPORT prouvé (recette C6 : un `claudeai-proxy` déclaré+validé atteint les options).

**AUTH TRANCHÉE le 19/08 (ordre `2026-08-19-0840`, décision Matteo : OPTION A) : A MARCHE**, mesuré.
Recette `sidecar/test-auth-claudeai-a.mjs`, 5/5 (mesure vivante, decor-gate NON MESURE si pas d'auth).
Option A = l'agent réutilise l'abonnement présent (le CLI auto-fetche les connecteurs). Mesure via
`query().mcpServerStatus()` (statut par serveur : connected/needs-auth/...), session SANS tour de
modèle, garde anti-blocage timeout dur :
- **5/5 cibles de la migration CONNECTED en headless, sans login** : Notion, Vercel, Google Drive,
  Google Calendar, Gmail. Sur 14 connecteurs claude.ai, **8 connected / 6 needs-auth** (confirme la
  mesure des 14 connecteurs, règle 13).
- **REPOND, pas déclaré** : Google Calendar renvoie un vrai résultat d'outil en LECTURE SEULE (un
  appel, un tour).
- **Contrôle positif** (une conclusion négative exige un contrôle positif) : isolation ON → la même
  sonde rend les serveurs locaux et ZÉRO claudeai-proxy - l'instrument marche ET l'isolation coupe
  l'ambiant. **Falsification (règle 9)** : les 6 needs-auth dans la même session prouvent que le
  statut distingue l'auth réussie de l'auth manquante (pas un tout-vert), et les connecteurs connected
  disparaissent sous isolation (le statut répond à la config, il n'est pas fabriqué).

Verdict : **A suffit pour l'AUTH**. Option B (re-auth dédiée) non nécessaire tant que l'abonnement
couvre les connecteurs cibles. `claudeai-proxy` explicite via `mcpServers` (piste C6) reste possible
mais inutile ici : l'auto-fetch de l'abonnement suffit.

**2.12 SÉLECTIVITÉ DES CONNECTEURS PAR AGENT - EXIGENCE DURE** (Matteo, 19/08 : confidentialité +
moindre privilège, « chaque agent ne voit QUE ses connecteurs »). L'auth A ouvre les 8 connecteurs
d'un coup ; ce n'est PAS acceptable en prod. Mesure du blocage actuel : `garantirIsolationMcp`
(`isolation.mjs`) force `disableClaudeAiConnectors:true` INCONDITIONNELLEMENT au montage, et ce réglage
est TOUT-ou-RIEN (booléen). La sélectivité ne peut donc passer ni par ce booléen, ni par `mcpServers`
(le type `claudeai-proxy` n'est pas dans `McpServerConfig` = stdio|sse|http|sdk, `sdk.d.ts:1049`). Découpage validé par Matteo le 19/08 : Jarvis = Drive/Agenda/Gmail/Notion ; Claudette = Vercel seul ;
Vera = pas de connecteurs claude.ai a priori.

**IMPLÉMENTÉ le 19/08** (ordre `2026-08-19-0922`, branche `fix/phase-b-isolation-selective-connecteurs`,
après analyse validée par Matteo). Point d'accroche MESURÉ : la clé de settings `allowedMcpServers`
(liste blanche, honorée sur l'abonnement, `sdk.d.ts:5056`) - elle gate les serveurs EXTERNES (locaux
par `serverName`, connecteurs claude.ai par `serverUrl`). Choix ALLOWLIST (défaut-deny, moindre
privilège) plutôt que denylist.
- **Point de vérité unique** : `sidecar/src/mcp/connecteurs-par-agent.mjs` (CATALOGUE id->nom/url +
  ATTRIBUTIONS agent->connecteurs). Ajouter/retirer un connecteur = éditer une liste, un endroit,
  déclaratif, UI-ready.
- **Montage** : `garantirConnecteursSelectifs` (`isolation.mjs`) écrit, par agent, `disableClaudeAi
  Connectors:false` + l'allowlist dérivée = [ses MCP locaux validés] + [roster-bus] + [ses connecteurs
  par url]. Un agent inconnu du registre ou sans connecteur reste ISOLÉ (défaut-deny, aucune allowlist).
  Câblé dans `agent-child.mjs` au montage (remplace l'isolation tout-ou-rien ; `garantirIsolationMcp`
  reste à la création).
- **Bus SAFE, mesuré** : roster-bus est injecté in-process (createSdkMcpServer) et HORS PORTÉE de
  l'allowlist - il survit qu'on le liste ou non (mesuré via le champ `tools` de l'init : 43 outils sous
  une allowlist qui l'exclut, `mcp__roster-bus__ping` toujours présent). L'allowlist ne peut pas couper
  notre canal.
- **Recette** `sidecar/test-connecteurs-selectifs.mjs`, 10/10 : dérivation défaut-deny, montage
  (fusion préservée, idempotence, retrait d'allowlist résiduelle), falsification (levier
  `connecteurs-selectifs-absents` + connecteurs des autres réellement ABSENTS), et LIVE - claudette voit
  SEULEMENT Vercel (Gmail/Drive absents), jarvis ses 4 pas Vercel, le bus survit.
- **Note cold-start** : le 1er fetch connecteurs lague (>30s au 1er run mesuré) - à prévoir dans les
  timeouts de l'agent hébergé.
- **Limite dite** : l'allowlist étant all-scopes, le montage DOIT inclure les MCP locaux validés de
  l'agent (fait, via serveursAMonter). Un serveur externe légitime non déclaré/validé serait coupé -
  ok tant que les MCP d'un agent Berlioz passent tous par declare/valider (hypothèse du design).

**FACE UI le 19/08** (ordre `2026-08-19-1110`, branche `fix/2-12-ui-connecteurs`). Dans les réglages
de chaque agent, une section "Connecteurs claude.ai" : la liste de SES connecteurs (registre) avec
leur statut réel, et l'ajout/retrait par toggle.
- **Data-vs-code TRANCHÉ (Matteo)** : catalogue = code (`connecteurs-par-agent.mjs`), attributions =
  DONNÉE JSON éditable à chaud dans le WORKSPACE (`ROSTER_WORKSPACE/connecteurs-attributions.json`),
  lue par le registre, code en fallback. L'UI écrit la donnée sans toucher au code. Isolé dans
  `cheminAttributions()` (un point).
- **Témoin du statut CORRIGÉ** : pour les connecteurs, `mcpServerStatus` EST juste (serveurs externes
  claudeai-proxy, visibles) ; son aveuglement ne vaut que pour le bus sdk in-process. Le statut est
  GLOBAL à l'abonnement (une sonde `statut-connecteurs.mjs`, cachée TTL, pas une session par agent) ;
  l'allowlist filtre QUI voit, pas le statut.
- **Chargement != absence** : au 1er rendu (cold-start >30s), l'écran affiche "statut en cours...",
  JAMAIS "aucun"/"non connecté" (leçon lisibilité). Mesuré à l'écran (capture chargement).
- **RPCs** : `connecteurs.catalogue`, `connecteurs.statut`, `agent.connecteurs`,
  `agent.connecteurs.ajouter/retirer`. Composant `ConnecteursAgent.tsx` dans `AgentSettings`.
- **Recette** : backend `test-connecteurs-ui-backend.mjs` 7/7 (donnée éditable, hors-liste absent,
  statut=mesure-pas-constante, chargement!=absence) + vecteur UI `connecteurs-agent-ui.verif.mjs` 10/10
  (verify-web : gate statique tsc+build, harness sur port isolé, captures `verify/captures/
  connecteurs-{chargement,charge,apres-ajout}.png`, oracle vision pass 0.97, 0 erreur console).
- **Effet différé** : ajout/retrait prend effet au prochain démarrage de l'agent (settings.json écrit
  au montage), annoncé à l'écran comme `claude_md.write`.

**2.6 Remplacer les hooks shell par des rituels** - OUVERT. Berlioz n'exécute aucun hook.
Le kill-pollers est déjà rendu inutile par le verrou un jeton un poller.

**2.7 Skills et plugins PAR AGENT** - **BACKEND FAIT le 19/08** (ordre `2026-08-19-1224`, branche
`fix/2-7-skills-plugins-par-agent`), UI en lot suivant (PR-B). Décision Matteo : chaque agent charge
SEULEMENT ses plugins et ses skills.

**Mesure qui a recadré le lot** : le vrai sujet plugin n'est pas l'usage, c'est le CONTEXTE chargé au
début des conversations. Et - MESURÉ - un agent Berlioz monte en `settingSources:["project"]`, config
dans laquelle la session charge **0 plugin ambiant** et ~16 skills bundled. La séparation-de-contexte
est donc le DÉFAUT, pas un mur (mon 1er "mur plugin" était mesuré sur la mauvaise config : une sonde
en settingSources par défaut = 6 plugins/142 skills, PAS ce qu'un agent Berlioz voit). L'opt-in par
agent via `options.plugins:[{type:local, path}]` charge UNIQUEMENT les plugins listés, contexte ET
skills (16 -> 46 en opt-in vercel). Gotcha version : le cache garde les versions côte à côte, le path
doit être le dossier VERSIONNÉ actif, résolu au montage (jamais figé).

**Backend livré** :
- `sidecar/src/mcp/skills-plugins-par-agent.mjs` : registre (catalogue plugins id->résolveur-de-version
  + attributions JSON workspace éditable + `reglagesSkillsDe`). PLUGINS via `options.plugins` de
  `buildSessionOptions` ; SKILLS via `skillOverrides`/`disableBundledSkills` en settings.json (statique,
  écrit AVANT démarrage - la liste vivante des skills n'étant connue qu'à l'init, on pilote les skills
  par les PLUGINS + un OFF explicite, pas par une dérivation oeuf-et-poule).
- `garantirSkillsSelectifs` (isolation.mjs) au montage ; `buildSessionOptions.plugins` = plugins de
  l'agent. Agent inconnu du registre -> 0 plugin (défaut-deny).
- Recette `test-skills-plugins-par-agent.mjs` 11/11 : L1 (défaut = 0 plugin chargé), L2 (opt-in charge
  le contexte + skills ; hors-liste réellement PAS chargé), L3 (assignation écrite RELUE à un montage
  suivant = "décide une fois, ça tient à chaque session", propriété UX de Matteo), falsification F1.

**UI UNIFIÉE FAITE (PR-B, 19/08)** : dans les réglages de chaque agent, `PluginsSkillsAgent.tsx` rend
une section "Plugins et skills" à côté des connecteurs (vue unifiée : plugins + skills + connecteurs
au même endroit). Toggle par plugin (coché = chargé au prochain démarrage), badge résolu/manquant,
sous-texte qui dit le coeur ("ne charge QUE ses plugins cochés, le contexte des autres ne se charge
pas"), toggle disableBundledSkills, effet différé annoncé. RPCs : `plugins.catalogue`, `agent.plugins`,
`agent.plugins.ajouter/retirer`, `agent.skills.ecrire`. Verify-web : gate statique (tsc+build ok),
vecteur `plugins-skills-agent-ui.verif.mjs` 6/6 sur port isolé (0 erreur console), oracle vision pass
0.96, captures `verify/captures/plugins-skills{,-apres}.png`.

**Lot 2.7 COMPLET** (backend + UI). Taxonomie fine des skills = config vivante, raffinée par Matteo
via l'UI (les catégories = bundles de plugins, éditables).

**2.8 Reconfigurer Telegram** - OUVERT. **Discord ABANDONNÉ (décision Matteo 19/08)** : on reste sur
Telegram, éprouvé.

**Audit du module canal, mesuré le 19/08** (ordre `2026-08-19-1216`, lecture seule) : le module est
SAIN et prouvé bidirectionnel, rien de bloquant. Mesure : un connecteur réel `tg:test1 -> agent "dev"`
(`~/AgentDesk/connectors/`) a 1 chat appairé, un offset avancé (polling réel), 15 channel-in +
4 channel-out - la preuve qu'un agent Berlioz a reçu ET envoyé sur Telegram existe. Réception =
poll -> channel-in vers l'agent (publish-avant-offset, at-least-once) ; envoi = bus_publish -> chat_id
résolu STRUCTURELLEMENT (reply_to -> channel-in persisté), jamais deviné -> aucun risque de mauvais
agent. Double-poll verrouillé à 3 niveaux (verrou token, lock socket single-instance, backoff anti-409).
Multi-agent = 1 bot : 1 agent (V1) ; seul Jarvis a Telegram, donc pas de besoin multi-agent-sur-un-bot.

**3 items OPÉRATIONNELS avant le pont (pas du mécanisme, à traiter à la migration de Jarvis)** :
- **2.8a** : provisionner un connecteur Berlioz pour le VRAI bot de Jarvis (aujourd'hui son Telegram est
  le MCP terminal `jarvis-telegram.sh`, gaté à son workspace, SÉPARÉ de Berlioz) + porter le pairing.
- **2.8b** : plan de CUTOVER terminal -> Berlioz scripté. LE vrai risque : le poller terminal et un
  connecteur Berlioz ne peuvent PAS poller le même token en même temps (409/double-poll). Bascule =
  couper le terminal PUIS démarrer Berlioz sur le même token, sans fenêtre de perte des messages de
  Matteo. Concerne UNIQUEMENT la migration de Jarvis, pas le 1er double-run Claudette (pas de Telegram).
- **2.8c** : confirmer/ajouter la reprise AUTO d'un poller dur-mort (watchdog). La détection existe
  (`verdictEcoute` : endormi si >78s sans heartbeat) et le poll loop se relance sur erreur transitoire
  (backoff anti-409) ; l'auto-restart d'un process crashé reste à confirmer.

**2.9 Recette en double-run puis bascule** - OUVERT. « Du jour au lendemain » est vrai côté
bascule, pas côté préparation.

**2.10 OÙ VIVENT DURABLEMENT LES RÈGLES ET LA MÉMOIRE DES AGENTS** - **TRANCHÉ PAR MATTEO le
02/08 à 19h56 : PAS DE DÉPÔT DISTANT.** Motif, dans ses mots : « tant qu'elle s'applique c'est le
principal ». C'est donc l'option 3 ci-dessous - ne rien faire, et l'écrire - retenue en
connaissance du risque : deux jours de règles vivent sur le disque qui a planté le 30/07, et
**cette ligne est la trace qui empêche de croire plus tard que personne n'y avait pensé**.
Consigné, pas rouvert : le rouvrir demande un fait nouveau, pas un rappel du risque déjà pesé.

L'entrée d'origine reste ci-dessous, avec son instruction complète - c'est elle qui dit ce qui a
été pesé.

**2.10 (l'entrée d'origine)** - posée le 02/08. Elle appartient à ce chantier parce que c'est la même question que 2.1
prise par l'autre bout : 2.1 demande comment un agent importé retrouve sa mémoire, celle-ci
demande si cette mémoire existe encore.

**Ce qui a été réparé le 02/08** : `~/projets/CLAUDE.md` n'était suivi par **aucun dépôt** -
`~/projets` n'en est pas un - alors que la règle d'auto-modification de Claudette affirme qu'on
le commite. La procédure nommait le seul fichier qu'elle ne pouvait pas couvrir, et elle n'avait
jamais planté parce qu'on ne l'avait jamais exercée dessus. Corrigé : fichier physique dans
`~/projets/.claude/`, lien à sa place, plus un garde qui vérifie que le fichier est **lisible et
porte sa dernière règle** - un lien cassé ne produit aucune erreur, il produit un agent sans
règles.

**Ce qui reste ouvert, et c'est le vrai sujet.** Mesuré le 02/08 :

| dépôt | remote | disque | survit à |
|---|---|---|---|
| `~/projets/.claude` (règles + mémoire de Claudette) | **aucun** | WSL (`/dev/sdd`) | l'écrasement et la dérive, **pas la perte du disque** |
| `~/CLAUDE.md` (règles de Jarvis, 17 ko) | - | WSL, **aucun dépôt** | rien |
| `~/obsidian-vault` | dépôt git | lien vers `/mnt/c` (Windows) | une distribution qui tombe, **pas un incident matériel** |

**La machine est tombée le 30/07.** Deux jours de règles écrites les 01-02/08 vivent sur le
disque qui a planté, sans copie ailleurs.

**Formulation à ne pas reprendre** : « le vault est à l'abri ». Il est à l'abri d'**une
distribution qui tombe**, pas d'un incident matériel - c'est une protection étroite nommée par
un mot large, et elle a été dite en ces termes à Matteo avant d'être corrigée.

**Trois options, et une seule répond à la bonne question** :

1. **Un remote privé**, comme `berlioz`. Seule option qui protège de la perte de la machine.
   Instruction faite avant de proposer, parce qu'une proposition « mettons ça sur GitHub » sans
   cette vérification est irrecevable même si elle est bonne : **50 fichiers suivis, aucun nom à
   risque, aucun motif de secret dans le contenu** (`sk-ant-`, `ghp_`, `xoxb-`, clés privées),
   et `settings.local.json` - celui qui porte les permissions - **déjà exclu** par le
   `.gitignore`. C'est de la configuration et ça sort du poste : **arbitrage de Matteo**.
2. **Déplacer le dépôt sur `/mnt/c`** avec un lien, comme le vault. À se méfier : ça aurait
   l'air de résoudre le problème sans le résoudre - le dépôt reste sur **la même machine**. Et
   ce serait un second lien sur le même chemin de configuration, donc une seconde façon de
   casser en silence.
3. **Ne rien faire et l'écrire.** C'est l'état actuel, et c'est cette ligne.

**Limite connue du garde posé le 02/08** : il est appelé par le hook `Stop`, donc il parle à la
**fin** d'une session qui a déjà tourné sans règles. Le déplacer au démarrage demande une entrée
`SessionStart` dans `settings.json` - de la configuration, donc à arbitrer, et non prise. Le
garde de Jarvis ira au démarrage, et l'asymétrie le justifie : si Claudette perd ses règles une
session, on le voit et on la relance ; si Jarvis perd les siennes, Matteo perd son interface
pendant qu'il est à deux semaines.

---

## 3. ACCÈS DISTANT ET RÉSILIENCE

Matteo, 22/07 : « très important pour le produit, un des aspects les plus intéressants ».
Réaffirmé le 31/07 : il veut beaucoup plus de contrôle depuis son téléphone, c'est là qu'il
travaille le plus, et il annonce une refonte de l'interface téléphone.

Source : `Roster-Spec-Acces-Distant`, `Roster-Spec-Acces-Mobile`.

**3.0 La page mobile est un angle mort, et deux défauts y ont été trouvés par le premier test
réel** - OUVERT, mesuré le 31/07 à 09h48. Matteo a ouvert
`http://100.74.235.36:8792/` depuis son iPhone en 5G, hors WiFi. **L'accès distant
fonctionne** - la boucle locale prédisait bien l'accès réel sur cette configuration. Mais la
page a montré deux choses qu'aucun vecteur ne pouvait voir.

- **Elle s'appelle encore Roster.** `sidecar/src/mobile/public/index.html` porte **32**
  occurrences du nom (23 `Roster`, 9 `roster`), dont **9 sont affichées** : le `<title>`,
  trois `entete__source` (« Roster · sur cette machine ») et cinq messages d'états dégradés.
  Le renommage du 25/07 n'y est jamais allé. *Corrigé le 31/07 (lot A) : les 9 affichées
  passent à Berlioz ; les 23 restantes sont techniques et `roster_jeton` reste délibérément
  en place, c'est la clé de stockage des téléphones déjà appairés.*
- **Elle affiche « Aucun projet configuré sur cette machine » alors que la machine en
  porte.** Le MÉCANISME D'AFFICHAGE est instruit et corrigé : le lecteur `api()` ne regardait
  pas `r.status` et rendait le corps JSON de n'importe quelle réponse, donc un 401 arrivait
  au rendu comme un objet non-tableau et l'écran concluait au vide. **Un refus s'affichait
  comme une absence.** Cohérent avec la réponse de Matteo à 11h47 : les agents n'étaient pas
  listés non plus, donc les deux lectures avaient été refusées et les deux refus maquillés.
  **Plus grave que le nom** : elle montrait un vide qui n'existait pas.

  **CE QUI A CAUSÉ LE REFUS RESTE OUVERT**, et il faut le dire séparément : corriger
  l'affichage n'explique pas pourquoi le serveur a refusé. Trois mesures du 31/07 réduisent
  le champ sans le fermer.
  1. L'iPhone de Matteo EST appairé sur `~/AgentDesk` depuis le 21/07 à 21h01,
     `revoque: false`, et le fichier n'a pas été réécrit depuis (mtime du 21/07).
  2. Un jeton de LECTURE n'expire pas : `appareilAutorise` ne teste que le hash et la
     révocation. Il n'y a pas de péremption qui aurait pu le tuer entre-temps.
  3. Si le téléphone avait PERDU son jeton (localStorage vidé), la page aurait affiché
     l'écran d'appairage, pas une liste vide.

  **Piste concurrente, relevée le 31/07 à 13h24 - donnée, pas conclusion.** Après
  le ré-appairage de Matteo, `services/mobile/appareils.json` porte DEUX
  appareils non révoqués : `2026-07-21T19:01:35Z` avec l'agent
  `iPhone; CPU iPhone OS 26_0_1`, et `2026-07-31T11:22:42Z` avec
  `iPhone; CPU iPhone OS 18_7`. Deux chaînes différentes pour un même
  téléphone. L'enregistrement du 21/07 était donc bien là - ce qui reste vrai -
  mais **le contexte de navigation ouvert ce matin-là n'était peut-être pas
  celui qui portait le jeton**, ce qui produirait le refus de lecture par le
  chemin décrit ci-dessus. Non tranché : l'écart d'agent peut venir d'un
  navigateur différent comme d'autre chose. Ça déplace la question de « quel
  workspace servait ce serveur » vers « quel contexte portait le jeton », et
  c'est vérifiable au prochain écran vide.

  Ces trois-là excluent « pas appairé », « appairage expiré » et « jeton perdu ».
  L'explication qui reste cohérente avec l'observation est que **le serveur joint par Matteo
  ne servait pas `~/AgentDesk`** - un `ROSTER_WORKSPACE` hérité de l'environnement de
  lancement, par exemple. Non tranché : le processus concerné n'existe plus, son
  environnement n'est plus mesurable. À rouvrir si le symptôme réapparaît, en relevant
  `/proc/<pid>/environ` du superviseur AVANT de le redémarrer.

  Ce que le nouveau vecteur établit, et rien de plus : la branche PAR DÉFAUT de la
  désignation (`os.homedir()/AgentDesk`, `supervisor.mjs:76`), exercée de bout en bout par
  le vrai superviseur, montre bien les projets de la machine
  (`verify/mobile-cablage-production.verif.mjs`). Il ne dit rien de la configuration qu'avait
  le processus de Matteo ce matin-là.
  *Note de décompte* : au moment de l'observation, `~/AgentDesk/projects/` portait quatre
  projets (`ridlkod`, `roster`, `roster-poc`, `test1`). Il en porte **deux** depuis le
  31/07 : `roster` et `test1` étaient des fixtures dont le dépôt pointait un chemin mort,
  archivées sous `~/AgentDesk/_archive-fixtures-2026-07-31/`. L'observation de Matteo reste
  entière, seul le chiffre a bougé.

**Rectification du 31/07 sur « aucun vecteur ne la charge »** : c'était faux, et l'erreur
était dans ce document. **Deux** vecteurs chargent réellement la page servie
(`mobile-projets-ui` et `mobile-aucun-projet-ui`, profil `device: "mobile"`, vrai appairage,
`page.goto`). Deux autres (`mobile-droit-permanent-ui`, `mobile-octroi-agir-ui`) exercent
l'API mobile depuis un navigateur **bureau** et n'ont jamais le DOM de la page.

Ce que ces vecteurs ne couvraient pas, et c'est le vrai angle mort : ils fabriquent tous leur
workspace par `mkdtempSync`, donc ils prouvent que la page rend le workspace **qu'on lui
donne** et jamais **quel workspace la production lui donne** ; l'écran vide y est un état
*assertté et voulu*, si bien que la question posée était « la page gère-t-elle zéro projet »
et jamais « zéro est-il la bonne réponse ici » ; et aucune assertion ne portait sur le nom,
ce qui est pourquoi le renommage du 25/07 n'a eu aucun témoin.

**3.2 Berlioz doit être pilotable sans écran** - OUVERT, énoncé posé le 31/07 à 15h.

Le défaut trouvé ce jour-là - le droit d'agir ne s'accordait que depuis le bureau -
est fermé (code de sentinelle, cf. `docs/PERIMETRE-MOBILE.md`). **Mais c'était un
symptôme, pas la famille.** Mesure du 31/07 : le gestionnaire systemd utilisateur
ne porte ni `DISPLAY` ni `WAYLAND_DISPLAY`, donc l'interface bureau ne s'ouvre pas
sur cette installation - et tout ce qui n'existe que là est inatteignable.

Inventaire de ce qui est dans le même cas, relevé en écrivant
`docs/PERIMETRE-MOBILE.md` : créer un agent, créer un projet, dispatcher un ordre,
modifier les droits (`allowed_tools`, celui-là par arbitrage et non par oubli).

La question à trancher avant de coder n'est pas une route de plus : **est-ce que
cette installation est un poste de travail qui a perdu son écran, ou un serveur
qui n'en a jamais eu ?** Les deux ne se réparent pas pareil.

**3.1 La refonte de l'interface téléphone** - **FAIT et CLÔTURÉ par Matteo le 31/07 à 15h20,
sous une réserve.** Spec : `Berlioz-Spec-Refonte-Mobile-2026-07-31` (vault). Périmètre donné
par lui : allumer et éteindre des agents avec leur statut, relancer Berlioz, voir les projets,
voir le planning. La communication et les commandes `/clear` restent sur Telegram, par son
arbitrage - ce n'est pas un manque, c'est un partage assumé entre deux surfaces.

Livré et vérifié par lui en usage réel, depuis l'extérieur en 5G : les quatre besoins, le
statut à trois valeurs, les approbations, le réglage du modèle et de l'effort, la gestion d'un
canal Telegram. Inventaire de référence : `docs/PERIMETRE-MOBILE.md`.

**LA RÉSERVE, et elle n'est pas levée** : l'octroi du droit d'agir par code de sentinelle
(`e5c5aac`) est livré, testé et poussé, mais **la sentinelle tourne du code d'avant** - elle a
démarré à 13h28, le correctif date de 14h55. Tant qu'elle n'a pas redémarré, le droit d'agir
de Matteo tient à l'octroi manuel que Jarvis lui a accordé à 13h30
(`accorderAgir`, `permanent: true`). **La propriété « je peux m'accorder mes droits sans
Jarvis » est donc livrée et non vérifiée.**

Le test d'extinction (3.7) lève les deux d'un coup : il redémarre la sentinelle, donc active
l'octroi, et prouve le chemin froid.

**Reporté explicitement par Matteo le 31/07 à 14h05** : le front, qu'il trouve « un peu brutal
et pas très très bien pensé ». « On verra plus tard, ce n'est pas du tout le plus important. »
Ne pas le reprendre sans lui - c'est sa main sur le design.

**Conséquence immédiate et déjà appliquée** : la règle du 22/07 qui tient la vue mobile à
l'écart des droits d'un agent est **en sursis, pas acquise**. Un durcissement qui la
verrouillait a été préparé le 31/07 puis annulé par Matteo avant d'être posé. Ne pas le
ressusciter. Voir aussi la section 7.

**3.9 Le tunnel intégré (V2 de l'accès distant)** - OUVERT. *(Renuméroté 3.2 -> 3.9 le 09/08 : deux items différents portaient le numéro 3.2, celui-ci et « Berlioz doit être pilotable sans écran ». Un numéro en double rend toute référence ambiguë.)* Pour le grand public sans compte
tiers : relais maison ou Cloudflare Tunnel en marque blanche. Matteo, 22/07 : garder une trace
explicite, y revenir une fois la plupart des chantiers finis. Le choix reste ouvert et n'est
pas bloquant.

**3.3 État hors ligne explicite côté mobile** quand le poste est éteint - NON REVÉRIFIÉ.
Déclaré non fait au 24/07. Un silence ambigu est pire qu'une panne annoncée. Des vecteurs de
repli existent aujourd'hui (`repli-injoignable`, `mobile-aucun-projet-ui`), donc c'est peut-
être couvert : à mesurer avant de le dispatcher.

**3.4 Latence du bus** - OUVERT. Le bus conserve mais ne pousse pas. Tant qu'un agent est au
repos, une décision peut dormir sans que rien ne le signale, il faut aller la chercher. Coût
constaté le 24/07 : plusieurs réveils manuels par heure, et un incident où des campagnes
refusées ont tourné parce qu'une décision n'était pas parvenue.

**3.5 Purge du bus** - OUVERT. La base grossit, plus rien n'est supprimé, aucune politique de
purge livrée.

**3.6 Calibration de la fenêtre du pont** - OUVERT. Cinq échantillons pour un maximum, à
rejouer sur machine chargée et réseau dégradé.

**3.7 Le réveil depuis Windows** - **FAIT le 31/07 à 14h15, avec un maillon non prouvé.**
C'était le point que Matteo a nommé comme le plus important de sa liste mobile.

Ce qui est posé : tâche planifiée Windows `Berlioz-Reveil-WSL`, toutes les 5 minutes, dans sa
session, invisible (`C:\Users\MatteoLEPIETRE\berlioz-reveil.vbs`, `Run` avec 0).
`LastTaskResult` 0.

**Le piège mesuré, et la première version était fausse** : ni `wsl.exe -d Ubuntu -e /bin/true`
ni `wsl.exe -d Ubuntu bash -lc true` ne créent de session logind - zéro nouvelle session au
journal après chacun. Or c'est logind qui lit le `linger` et démarre `user@1000.service`, qui
porte la sentinelle. Preuve dans le journal du 30/07 : systemd (PID 1) à 17h48, logind et
`user@1000` seulement à **18h21**, à l'ouverture du premier terminal. Une commande qui ne crée
pas de session aurait donc rallumé la machine en laissant la sentinelle morte.
**Commande retenue** : `wsl.exe -d Ubuntu -u root -e systemctl start user@1000.service`, qui
ne dépend ni de logind ni du linger.

**Ce qui n'est PAS prouvé** : le chemin froid complet, Ubuntu réellement tombé puis tout qui
revient. Le prouver demande d'éteindre WSL, ce qui tue la session qui sert à le prouver.
Protocole proposé à Matteo et **reporté par lui le 31/07 à 16h09** : une tâche Windows à usage
unique éteint WSL à l'heure qu'il choisit, la tâche récurrente rattrape, il regarde son
téléphone. Motif du report : ça fermerait aussi la session de Claudette, et ils travaillaient.

**Contexte du poste, mesuré** : session Windows **non administrateur**, PC géré par l'annuaire
du CFA (`startumcfa.onmicrosoft.com`), pas de blocage MSI par GPO. **Tailscale n'est pas
installé sur Windows et ne peut pas l'être sans élévation** - donc pas de bouton depuis le
téléphone vers Windows, l'option est fermée et non reportée.

**3.8 La sentinelle emporte ce qu'elle surveille** - **OUVERT, arbitrage en attente de
Matteo.** Mesure du 31/07 : `detached: true` et `unref()` ne font pas sortir un enfant du
cgroup de l'unité systemd, et `KillMode` vaut `control-group`. Le groupe contient la
sentinelle, Berlioz, **et les agents en cours avec leurs sessions Claude** - 57 tâches
relevées. Redémarrer l'unité n'interrompt donc pas un service, elle interrompt **du travail**.

**Ce défaut s'est payé le jour même, sur un correctif de la sentinelle elle-même** (voir la
réserve en 3.1). La phrase à retenir : **on ne peut plus corriger la sentinelle sans
interrompre ce qu'elle surveille.** Et depuis la relance automatique, ça se répare tout seul
en cinq secondes, **donc ça cesse de se voir** - un défaut qui s'auto-répare est un défaut
qu'on n'instruit jamais.

Piste proposée par Jarvis, **non tranchée** : que Berlioz soit sa propre unité, commandée par
la sentinelle au lieu d'être portée par elle. **Contrainte dure identifiée par Claudette avant
toute spec** : cette unité doit porter `Restart=no`, sinon systemd devient un second
superviseur et son `always` défait silencieusement le `MAX_RELANCES` qu'on vient de prouver -
la borne existerait dans le code et plus dans le monde, et le vecteur resterait vert. Trois
points à instruire avec : passer de `process.kill(pid, 0)` à `systemctl is-active` remplace une
mesure par une déclaration ; la distinction arrêt-volontaire / plantage aurait deux sources de
vérité ; la sentinelle piloterait un autre démon au lieu de lancer un argv figé.

**Propriété qui manque quelle que soit la forme, et qui n'a aucun témoin aujourd'hui** :
« redémarrer le sauveur ne coûte pas le sauvé ». Elle est testable - démarrer, redémarrer
l'unité, exiger que le surveillé et un tour d'agent en cours aient survécu.

**Le superviseur externe est FAIT** et ne doit plus être redemandé : `sentinelle/sentinel.mjs`
existe, avec sa suite de vecteurs. Il n'importe rien de Berlioz par choix - une dépendance
partagée serait un point de défaillance commun entre l'application et son sauveur.

---

## 4. SURFACES PRODUIT

**4.0 LES ARBITRAGES** - **EN COURS depuis le 02/08, lot 1 livré**. Spec refondue le 02/08 (elle
portait trois blocs de correction jamais intégrés au corps), plan d'implémentation repris d'un
seul coup avec elle : `docs/PLAN-DECISIONS.md`.

**Ce que la refonte a changé et qui commande tout le chantier** : un arbitrage et une décision de
projet ne sont pas deux objets, **ce sont deux états du même** - correction de Matteo du 31/07 à
17h41. Un seul cycle de vie, un seul magasin, pas deux registres.

**L'état des lots** :

| lot | contenu | état |
|---|---|---|
| 1 | le magasin, le chemin d'émission, les dates | **LIVRÉ le 02/08** |
| 2 | l'accueil, les deux surfaces, le compte qui ne peut pas mentir | **LIVRÉ le 02/08** |
| 3 | la réponse depuis les deux surfaces, consignation en décision de projet | **LIVRÉ le 02/08** |
| 4 | le cycle de vie (`à revalider`, `sans objet`) et le seuil | ouvert - **attend de la matière**, voir ci-dessous |
| 5 | les surfaces filtrantes (planning, page projet) | **LIVRÉ le 02/08** |
| - | le résidu des commandes (spec §8) | **sans lot** - à replacer ou à écarter, voir le plan |

**Ce que le lot 1 a livré** : magasin `services/decisions/` parallèle au hub, indépendant du
projet, projet en attribut ; outil `arbitrage_poser` monté pour tous les agents, hors bus, avec le
demandeur imposé par le canal IPC ; dates de création et de réponse instrumentées, **aucun seuil
posé** faute de mesure qui le fonde. Vecteur `sidecar/test-arbitrages.mjs`, quatre leviers de
falsification exercés.

**Ce que le lot 1 a trouvé et qui n'était prévu nulle part** : l'outil montait, le modèle
l'appelait correctement, et l'appel partait au **centre d'approbation** où il attendait une
décision humaine. **Poser une question à Matteo demandait l'autorisation de Matteo** - la
circularité exacte que ce chantier retire. Mesuré sur une session réelle avec le workspace
conservé, corrigé, et la propriété est maintenant mesurée **à sec** pour ne pas dépendre du quota.

**Ce que le lot 2 a livré** : un contrat partagé de plus (`src/lib/arbitrage.mjs`, fichier physique
servi au téléphone comme les trois autres) ; la section des arbitrages sur l'accueil du bureau ET
du téléphone, à part de la file d'approbation - une approbation autorise, un arbitrage tranche, et
les deux ne se fondent jamais dans une même liste ; le vide à trois états, rendu même vide sur
cette surface-là parce qu'une section effacée se lit aussi bien « rien n'attend » que « le bloc ne
s'affiche plus ».

**Le témoin obligatoire est en place** : sous `arbitrage-accueil-muet`, l'écran laisse tomber les
arbitrages sans projet et le compte diverge - vérifié sur les deux surfaces, avec le rattaché qui
survit pour distinguer « on a filtré » de « l'écran est mort ». Le levier `arbitrage-mesure-
toujours-vraie` fait rougir le troisième état.

**Ce que le lot 2 n'a PAS fait, et c'était son périmètre** : les deux trous du 6.1 (le bloc « Non
rattaché » absent du mobile, l'agent sans ordre absent du planning) restent **ouverts**. Ils sont
de la même famille mais portent sur les ordres, pas sur les arbitrages : les traiter ici aurait
mélangé deux objets dans un lot dont la promesse est justement qu'on ne les mélange pas. À
reprendre au lot 5, avec les surfaces filtrantes.

**Ce que le lot 3 a livré** : le geste de réponse sur les deux surfaces, une ligne de texte, avec
le projet attachable au moment de répondre. **La consignation est une LECTURE, pas une écriture** :
la vue projet lit le magasin filtré sur l'attribut (`decisionsDepuisArbitrages`) au lieu de
recopier dans `decisions.jsonl`. Deux écritures du même fait donneraient un jour deux vérités - et
c'est ce qui fait que ce registre se remplit seul, sans que personne documente exprès.

`decisions.jsonl` **reste alimenté** par le formulaire de l'écran projet et par l'intendant à
l'import : consigner une décision à la main est un geste qui existe et qu'on ne retire pas. La vue
est l'union des deux origines.

**La falsification porte sur la consignation**, pas sur l'affichage : `arbitrage-repond-sans-
consigner` enregistre la réponse et n'attache jamais le projet. Le premier mouvement reste vert -
l'arbitrage quitte bien les « en attente » - et les deux assertions du second mouvement rougissent,
sur les deux surfaces. C'est la forme exacte du défaut qui ressemble à un succès.

**Ce que la baseline a attrapé et qu'aucun test fonctionnel n'aurait vu** : le tri de la liste
fusionnée. Les deux consommateurs supposent l'ordre d'ajout et l'inversent eux-mêmes ; un tri
décroissant leur faisait afficher les décisions les PLUS ANCIENNES.

**Ce que le lot 5 a livré, et une correction de ma propre mesure** : les deux trous du 6.1 sont
fermés. Le bloc « Non rattaché » existe sur le téléphone, avec la raison conservée. Un agent sans
ordre a son groupe sur le planning des deux surfaces - **mais le trou ne portait que sur le
téléphone** : le planning du bureau posait déjà une ligne par agent connu (`Planning.tsx`, boucle
sur `order`). Ma mesure du 02/08 disait « le planning » sans le qualifier ; c'était vrai du mobile
et faux du bureau. Le levier a quand même été posé des deux côtés - sans lui, la propriété du
bureau tenait par accident jusqu'au jour où quelqu'un simplifie cette boucle.

Les arbitrages sont sur les surfaces filtrantes : planning (bloquants en tête, groupés par agent),
page projet (filtrés sur l'attribut). **Un arbitrage bloquant passe devant un ordre bloqué** - il
attend Matteo nommément, et il se débloque en répondant.

**La falsification distingue « filtré » de « perdu »**, ce qui était le point dur : les deux
leviers font disparaître un objet **qui aurait dû passer le filtre** (un agent qui existe, un
arbitrage qui porte bien son projet), et les contrôles positifs du filtre - un arbitrage sans
projet absent de la vue projet - restent verts sous levier. Sans eux, « la vue filtre » et « la vue
perd » seraient indistinguables.

**Ce que le lot 4 attend - CORRIGÉ le 02/08 à 22h30, et ma phrase précédente était fausse.**

J'avais écrit qu'il attend « de la matière », et que celle-ci viendrait des vraies questions de
Jarvis. **Il attend un PRODUCTEUR.** Mesuré : le seul appel à `arbitrages.poser` est le handler
IPC `arbitrage-out` (`supervisor.mjs`), atteignable uniquement depuis un process enfant forké par
Berlioz. Il n'existe ni verbe RPC ni route HTTP pour poser. `arbitrage.list`, `arbitrage.compte` et
`arbitrage.repondre` sont exposés ; **poser ne l'est pas**.

**C'est ma décision de conception, et j'en avais écrit le motif sans en écrire la conséquence.**
Le commentaire dit « l'écriture n'a volontairement pas de verbe RPC : ouvrir une seconde porte
donnerait à un vecteur un chemin plus facile que celui de la production ». Vrai, et insuffisant :
j'ai confondu « ne pas donner au vecteur un chemin plus facile » avec « ne donner de chemin à
personne d'autre ». Jarvis et Claudette ne sont pas hébergés par Berlioz - **donc les deux seuls
agents qui travaillent aujourd'hui ne peuvent pas poser de question.**

**Ce que ça implique** : `poses` restera à 0 jusqu'à ce qu'un agent hébergé existe, c'est-à-dire
après la migration (chantier 2). Le chantier 4.0 supposait la migration, et **personne ne l'avait
énoncé** - ni la spec, ni le plan, ni aucun des cinq ordres.

**Ce qui a quand même été exercé, pour ne pas le sous-estimer** : le lot 1 a fait poser un
arbitrage par un **agent réel** (session SDK, outil MCP, deux fois le 02/08). Le mécanisme n'est
donc pas « jamais exercé sur usage » - il est exercé sur un agent réel dans un vecteur, et jamais
en production faute d'agent hébergé permanent.

**L'arbitrage qui en découle appartient à Matteo** : ouvrir un chemin pour les agents non hébergés,
ou laisser 4.0 dormir jusqu'à la migration. Détail des options en 4.0bis.

**Le seuil de vieillissement reste non fondé**, et le relevé du 02/08 le confirme plutôt qu'il ne
le change : la file du hub porte **6 entrées, toutes des approbations d'outil** (la spec en
annonçait 2, mesure du 31/07). Le rythme de réponse à « puis-je lancer cette commande » ne dit rien
de celui de « quelle direction je prends ». On relève d'abord, on seuille ensuite.

L'entrée d'origine du chantier suit, elle porte le mal décrit par Matteo et les quatre points de
la spec.

**4.0 (l'entrée d'origine)** - **design validé par Matteo le 31/07 à 17h19**, spec écrite :
`Berlioz-Spec-Decisions-2026-07-31` (vault). **Ce chantier recadre le produit** : Matteo, 16h47,
« il faut vraiment penser Berlioz autour de ça, et beaucoup moins comme avant sur les demandes
de commande ».

Deux besoins à ne pas confondre : les **commandes** ne remontent plus jamais à lui, décidées
automatiquement ; les **décisions** remontent toujours et ne se perdent jamais. Une décision
demande un arbitrage, pas une autorisation - le mot « approbation » est déjà pris.

Le mal traité, dans ses mots : ces questions sans réponse deviennent une dette inutile « parce
que toi, en tant que modèle, tu les lis comme des priorités importantes pour le projet, alors
qu'au fur et à mesure certaines ne le sont plus ou ont changé ».

**Les quatre points qui portent la spec** :

1. **Cycle de vie** : sans réponse après un délai, une décision passe à `à revalider` et
   **cesse de compter comme priorité**. C'est l'agent qui l'a posée qui dit si elle a encore un
   objet. Jamais de disparition silencieuse. Motif : une question qui vieillit ne devient pas
   fausse, **elle devient non établie**. Expiration et insistance écartées avec leur raison.
2. **L'agent écrit lui-même**, pas Jarvis. Aujourd'hui tout passe par son jugement, donc
   **Jarvis est le trou** : ce qu'il ne relaie pas est invisible pour Matteo.
3. **Projet et ordre deviennent facultatifs, jamais des clés de rapprochement.** Un objet qui
   n'a rien à retrouver ne peut pas être jeté - c'est la réponse directe au défaut
   `ordersFromBus` (écarté en section 8 ci-dessous, détail dans
   `docs/conception/BACKLOG-Berlioz.md` section 8.3), où une réponse dont l'ordre est inconnu
   est jetée en silence à `aggregate.mjs:116`. Cas exact d'un agent allumé depuis le téléphone,
   puisqu'il n'a pas d'ordre.
4. **Garantie contre les trous** : un compte qui ne peut pas mentir, un vecteur qui crée une
   décision rattachée à rien et exige qu'elle soit visible, **et le témoin qui casse
   volontairement l'affichage pour que le compte diverge**. Sans ce dernier, un vert dirait
   « rien ne se perd » aussi bien que « je ne compte rien ».

**Séquencement** : **la dépendance à 2.3 est LEVÉE le 02/08**, et la phrase d'origine est
gardée plutôt que retirée - qu'on sache pourquoi elle a été vraie : *« dépend de 2.3. Les
décisions s'affichent sur le planning, qui ne montre aujourd'hui que le bac à sable. »*

**Le motif écrit est tombé** : le planning porte 10 ordres réels sur deux journées (mesure du
02/08), plus de bac à sable. **Mais ce n'était pas la vraie dépendance.** Celle qui comptait est
nommée deux paragraphes plus bas - le défaut `ordersFromBus` qui jette en silence une réponse
dont l'ordre est inconnu, et qui « avalerait une demande de directive ». On ne pose pas un objet
sans projet ni ordre sur un moteur qui jette ce qu'il ne sait pas rattacher.

**Elle est levée par le LOT 3, pas par le peuplement du planning** : `retoursRejetes`
(`aggregate.mjs:546`) est exposé par `order.rejets` et rendu dans le bloc « Non rattaché » avec
la raison conservée (`ProjectDashboard.tsx:675-681`). Vérifié le 02/08.

**Ce qui reste, et qui entre dans le périmètre de 4.0** : ce bloc n'existe **que sur le bureau**
- zéro occurrence de `rejets` dans la page mobile et dans le manifeste. Or 4.0 promet que les
décisions ne se perdent jamais, et Matteo n'a que le téléphone pendant deux semaines.

**Conséquence sur le défaut `ordersFromBus`**, écarté par Matteo le 31/07 au matin parmi les
trois postes de dette d'outillage (section 8) : il n'avale pas seulement une ligne de planning,
**il avalerait une demande de directive**. Écarté sur une information incomplète - la
conséquence qui comptait n'était pas connue à ce moment-là. À reprendre avec ce fait neuf, et à
lui présenter comme tel plutôt que comme un retour sur sa décision.

**4.0bis UN CHEMIN D'ÉMISSION POUR LES AGENTS NON HÉBERGÉS** - **LIVRÉ le 03/08**. Un agent non
hébergé présente un secret propre et pose son arbitrage ; l'identité vient du **secret vérifié**,
jamais de la charge utile. Le magasin est **relu à chaque appel**, ce qui rend la révocation
effective sans redémarrer quoi que ce soit - vérifié en révoquant en cours de run.

**Deux défauts trouvés en livrant, et le second est le plus instructif** :

1. `classerEntree` fait tomber un `jeton` non reconnu sur `action` par repli. La classe neuve
   `agent` n'ayant pas été ajoutée au vocabulaire, la route est partie **gardée comme une action
   d'appareil** et la branche neuve de la garde n'était jamais atteinte.
2. **L'assertion censée l'attraper ne le pouvait pas** : elle lisait `classer()`, donc la valeur
   normalisée, et disait « toute entrée porte un jeton reconnu » en mesurant « le normaliseur
   reconnaît ce qu'il vient de normaliser ». Elle lit désormais le manifeste **brut**.

Et une conséquence de bord : une route de la classe neuve **échappait au contrôle de câblage**,
qui présentait un jeton d'appareil et recevait 401 avant d'atteindre le handler. Une classe neuve
qui sort du champ d'une garde la rétrécit sans que personne le décide.

*Historique de la décision, posée le 02/08 à 22h30.* Voir la correction en 4.0 : aucun agent non hébergé ne peut poser
d'arbitrage, donc le mécanisme n'a aujourd'hui aucun producteur.

**TRANCHÉ PAR MATTEO le 03/08 à 12h50 : la voie 2**, l'enregistrement par agent non hébergé.
Instruction rendue le 03/08 : `docs/CONCEPTION-preuve-identite-agents-externes.md`, et **elle
corrige la prémisse de ma propre proposition** - le destinataire suivi ne porte AUCUNE identité
(`DESTINATAIRES_SUIVIS` est une constante en dur, enregistrée au boot, sans secret ni
vérification). C'est un précédent de routage, pas d'identité. Le vrai précédent est l'appairage
mobile : un enregistrement par porteur, le hash seul stocké, une révocation, un second niveau borné.

Recommandation rendue : **dans le workspace**, sur la forme d'`appareils.json` mais dans un fichier
voisin - l'extériorité ne se justifie que pour ce qui doit fonctionner quand Berlioz est mort, et
poser un arbitrage n'en fait pas partie. **Emplacement tranché par Jarvis le 03/08.**

**Le geste de création, instruit le 03/08** : `docs/CONCEPTION-geste-creation-secret-agent.md`.
Mesure qui ferme une branche : **les trois processus partagent l'UID 1000** (témoin : la machine
porte d'autres UID), donc **aucun mécanisme de transport ne peut distinguer deux agents** et un
secret partagé est inévitable. Mesuré des deux côtés indépendamment.

Recommandation : Berlioz écrit le fichier de l'agent à l'enregistrement, l'agent le **relit à
chaque appel**. Le « relu » se justifie deux fois - il survit au `/clear` **et** il rend la
révocation effective sans redémarrer l'agent. La cérémonie est gratuite **parce que** l'UID est
partagé : le fait qui rend la protection faible est celui qui rend l'enrôlement simple, et ça se
dit dans cet ordre.

**Trois voies, et la difficulté n'est pas le transport mais l'IDENTITÉ** :

1. **Un verbe qui pose au nom du POSTE.** Cheap et non usurpable : l'origine est imposée par le
   transport comme pour `order.dispatch` et `arbitrage.repondre`. Coût : la question apparaît
   posée par « le poste » et non par l'agent qui l'a soulevée - on perd le demandeur, qui est
   précisément ce que le cycle de vie utilise (« l'agent qui l'a posée dit si elle a encore un
   objet », lot 4).
2. **Un participant enregistré par agent non hébergé**, sur le modèle du **destinataire suivi**
   posé le 01/08 (`kind: "service"`, hors de `agents/`). Le précédent est à nous et il montre que
   le bus sait porter des participants qui ne sont pas des process enfants. Coût : il faut une
   preuve d'identité, sinon n'importe quel appelant RPC choisit son `agent` - et c'est exactement
   l'usurpation que le canal IPC empêche par construction.
3. **Attendre la migration.** 4.0 dort, et ce qui est livré reste prouvé sur décor et sur un agent
   réel de vecteur, jamais sur usage.

**Ce qu'il ne faut pas faire dans les trois cas** : exposer `arbitrage.poser` avec un `agent` lu
dans la charge utile. Ce serait rouvrir l'usurpation que tout le reste du bus ferme depuis le
vecteur C1.

**4.1 Le dispatch d'un chantier vers un ordre** - REPORTÉ par Matteo le 31/07, gardé au
backlog. Glisser un chantier sur un agent doit ouvrir la rédaction de l'ordre ; le chantier
reste, l'ordre naît. C'est le chantier qui fait le plus basculer le produit, parce qu'il fait
passer de regarder à lancer. Source : `BACKLOG-Berlioz.md` point 6.

**4.2 Vue de la mémoire d'un agent** - OUVERT, revérifié le 31/07. L'éditeur de `CLAUDE.md`
est FAIT (`agent.claude_md.write`, appelé par `AgentSettings`). La vue de la mémoire n'existe
pas : aucun composant de `src/components/roster/` ne la touche. Devient plus intéressant
maintenant que la mémoire est active et rappelée.

**4.3 Exposition produit du jardinage mémoire** - OUVERT. Le moteur existe (diagnose, apply,
refus structurel de supprimer). Il n'a pas de surface.

**4.4 Distinction VISUELLE entre « mesure en cours » et « non mesuré »** - OUVERT, précisé le
31/07. Le moteur les sépare bien (`mcp/etat-reel.mjs:40` porte `EN_COURS` comme état
transitoire visible et jamais rendu comme vide ; `supervisor.mjs:989` leur donne deux
libellés). Ce qui reste est la partie visuelle : les deux tombent sur le même gris à l'écran.
Ajouter une cinquième valeur touche l'union partagée des verdicts et les baselines visuelles,
donc lot dédié - sinon le diff devient inauditable.

**4.5 Gestion des connecteurs : ajout, affectation, réaffectation à chaud** - NON REVÉRIFIÉ.
Un écran Canaux existe. Le périmètre exact reste à comparer à la demande d'origine.

**4.6 Relance automatique après approbation tardive** et **décision sur agent arrêté** -
OUVERT, tous deux marqués V1.1 au 24/07.

**4.7 LE GRAPHE D'AGENTS (onglet canvas)** - **LIVRÉ le 08/09 (lots 1-4 + micro-lot stopped_at), MERGÉ
(PR #161, 08/09 21:31Z) ET DÉPLOYÉ le 09/09**. Ordre `2026-09-08-1837`, design brainstormé et
validé par Matteo. Un 5e onglet GRAPHE en barre haute : un
canvas SVG maison (zéro dépendance) où chaque agent du roster est un nœud, relié à terme par le
graphe de communication réel, avec pulse live des échanges et pan/zoom. Lecture seule (la topologie
s'édite dans les réglages, RolePairsAgent).

**Ce que le lot 1 a livré** : l'onglet + la surface `[data-surface="graphe"]` (BarreHaute +
RosterWindow, `onOuvrirAgent={setAgentOuvert}`) ; `Graph.tsx` (présentation) + `src/lib/graphe-layout.mjs`
(auto-layout PUR, grille centrée à pas fixe) ; carte-nœud calquée sur le registre de l'accueil
(avatar + NOM + rôle + jetons mesurés sinon NonMesure + durée session `formatRelative(started_at)`) ;
carré vermillon d'état (coin haut-droit) ; clic = ouverture de l'agent via le PanneauAgent existant.

**Mesures / preuves** : `src/lib/graphe-layout.test.mjs` (9 verts, dont la non-superposition
STRUCTURELLE et le centrage) ; `verify/graphe.verif.mjs` (surface atteignable, un nœud par agent,
clic ouvre le PanneauAgent, 0 erreur console) ; régression visuelle CLAIR + SOMBRE
`verify/visual-graphe.spec.mjs` (baselines `__baselines__/graphe.png` + `graphe-sombre.png`, stables
au re-run sans `--update`) ; oracle vision : rendu conforme dans les deux thèmes, layout centré ;
porte ajoutée au vecteur des surfaces `verify/berlioz-surfaces.verif.mjs` (24-graphe).

**Effet de bord mesuré (règle "composant embarqué périme les baselines en aval")** : le 5e onglet
change la barre haute, présente dans TOUTES les captures pleine-page -> les baselines pleine-page qui
l'embarquent sont régénérées (seul diff : l'onglet ajouté), pas seulement celle du graphe.

**ARRÊT HH:MM (arbitrage Matteo via Jarvis 08/09) - micro-lot LIVRÉ le 08/09** : le moteur stampe
désormais un `stopped_at` authentique à la SORTIE réelle du process (child exit, `supervisor.mjs`),
exposé dans `agent.status` ; la carte affiche "ARRÊT HH:MM" (`formatClock`) SEULEMENT quand il est
réel, sinon "ARRÊT" nu. Garde-fou honnêteté STRUCTUREL : le `stopped_at` vit dans l'entrée du
registre (en mémoire), donc un restart du moteur le remet à null -> pas d'heure sur un agent dont on
a perdu l'instant d'arrêt. Falsification règle 9 : `sidecar/test-stopped-at.mjs` + levier
`stopped-at-muet` (le moteur cesse de stamper -> `stopped_at` reste null après un arrêt réel ->
l'horloge disparaît -> le contrôle STOP rougit) ; anti-dégénéré : `stopped_at` null sur un agent
jamais démarré ET vivant (jamais "now"), et effacé au redémarrage (pas d'état qui survit à son
événement). Les baselines graphe (agents non démarrés) restent valides : `stopped_at` null -> "ARRÊT"
inchangé.

**Lot 2 LIVRÉ le 08/09 (arêtes + RPC graphe.lire)** : RPC lecture seule `graphe.lire` (retourne
TOUTES les arêtes en un read - `lireGraphe`, source unique ; la reconstruction par agent rouvrirait
la forme "deux vérités" que `graphe.mjs` interdit ; test `sidecar/test-graphe-lire.mjs` : deny-by-
default + arête canonique dérivée des deux côtés). Front : `state.graphe` dans useRoster (null = non
mesuré, [] = deny-by-default), `loadGraphe` au boot + refresh sur l'événement `graphe.modifie` (émis
par `agent.pairs`). Rendu : `routerArete` (routage orthogonal PUR - segment droit si aligné, route en
Z avec 2 jonctions si diagonal, garantie structurelle "chaque segment est H ou V") + jonctions carré
vermillon ; `styleArete` + fenêtre de fraîcheur (trait plein = trafic récent, pointillé = silencieux)
- au lot 2 aucun trafic -> tout pointillé, honnête. Baselines graphe régénérées CLAIR + SOMBRE avec
les 3 arêtes (étoile Jarvis : H + V + Z), forcées par suppression car les arêtes fines sont sous le
seuil de tolérance pixel (elles restent gardées fonctionnellement par `graphe.verif.mjs` :
`[data-arete]===3` + les tests de routage). 14 tests pure + RPC + vecteur + régression, tout vert.

**Lot 3 LIVRÉ le 08/09 (pulse live)** : chaque `bus.message` agent-agent dépose une enveloppe dans
`state.busPulses` (reducer, MÊME case que `capterTrafic` mais lecture INDÉPENDANTE - `capterTrafic`
intact). `capterPulse` (pur, testé) borne + dédupe par id + filtre agent-agent. La page GRAPHE en
dérive : la fraîcheur des arêtes (`traficDepuisPulses` -> `styleArete` -> arête PLEINE pendant la
fenêtre) et un point vermillon qui circule le long de l'arête from->to (`pulsesActifs` +
`pointSurTrajet`, interpolation par LONGUEUR bornée). Horloge d'animation rAF qui ne tourne que tant
qu'un échange est frais (pas de boucle à vide au repos). Tests purs : pulse-graphe (7) + pointSurTrajet
(3), tout vert.

**NON-VÉRIFIÉ EN HARNAIS (registre, lot 3)** : le passage pointillé -> PLEIN et le point vermillon sur
un VRAI `bus.message` ne se testent pas dans verify-kit. Le pont de dev est MONO-CLIENT (le dernier
client connecté reçoit les push) : toute connexion rpc éphémère ouverte pour déclencher un échange
(agent.start, bus.publish) vole le flux d'événements à la page, qui rate le `bus.message`. Artefact du
HARNAIS, pas du produit (en prod l'app est le client unique). Couvert autrement : parité avec
`capterTrafic` (même case reducer, prouvé en prod par le fil de conversation) + tests purs + rendu
structurel (tsc). `graphe.verif` prouve le repos (aucune arête pleine sans échange). Piste future : un
test composant (RTL) rendant Graph avec un `busPulses` injecté - pas de setup vitest/RTL aujourd'hui.

**Lot 4 LIVRÉ le 08/09 (pan / zoom / drag / persistance)** : la couche est transformée par une `vue`
{x,y,k} ; drag d'un nœud en pointer events (delta écran / zoom -> monde), pan du fond, zoom molette
AUTOUR du curseur (écouteur natif non-passif - React rend onWheel passif) borné [0.35, 2.5], grille de
fond en unités monde qui pan/zoome avec le contenu, bouton `recentrer` (remet la vue, garde les
positions). Seuil clic-vs-drag (`depasseSeuil`) : en-deçà = ouvre l'agent, au-delà = déplace. Positions
mémorisées + vue en localStorage PAR WORKSPACE (`fusionnerPositions` : les mémorisées priment, un
nouvel agent prend l'auto-placement ; tout en try/catch, un localStorage indispo laisse le graphe
fonctionner sans mémoire). Pur testé : fusionnerPositions, depasseSeuil, zoomAutourDe (le point monde
sous le curseur reste fixe + bornes). `graphe.verif` prouve drag (délta exact), pan (transform change),
zoom (scale > 1, cursor-anchored), recentrer (retour origine), le tout en pointer events réels.

**CHANTIER COMPLET** : lots 1-4 + micro-lot stopped_at, tous sur `feature/graphe-agents` (PR #161). Un
seul point non-vérifié en harnais, tracé ci-dessus (pulse live sur vrai bus.message, mono-client).
Deploy = sur go Matteo (main non touché).

---

## 5. À MESURER AVANT DE CONSTRUIRE

Ces points ne mordent que quand des agents tournent réellement dans Berlioz. Les dimensionner
sans usage réel reviendrait à choisir des chiffres au jugé - décision de séquencement prise
avec Matteo le 24/07.

**5.1 Rappel contextuel, lot 2 : le chemin d'écriture** - OUVERT. Porter nativement la
convention, maintenir l'index quand une note naît, dédupliquer à l'écriture. Formule retenue :
le travail du 24/07 a amélioré la matière existante, ce lot fait en sorte que la matière
future naisse bonne.

**5.2 Le second déclencheur du rappel (PreToolUse)** - OUVERT, et à trancher par la mesure.
Probablement le plus utile : la règle arrive juste avant l'action qu'elle encadre. Mais
l'hypothèse des deux familles n'est ni validée ni réfutée. Protocole consigné le 24/07 :
N règles d'action, interrogées une fois par une phrase et une fois par la description de
l'appel d'outil, puis comparer.

**5.3 Plafond de session du rappel** - OUVERT. Mesuré deux fois le 24/07 : le coût du rappel
est borné par tour, pas par session. Sur une session longue, l'injection s'accumule sans
plafond.

**5.4 Le problème de sur-affirmation de la mémoire** - OUVERT. Mesuré : un agent qui a une
entrée d'index résumée sous les yeux n'ouvre pas la note pour vérifier, même quand la note le
contredit. 15/20 avant intervention, 20/20 après reformulation. Demande sa propre campagne
appariée. Piste : marquer la fraîcheur ou la complétude d'une entrée.

**5.5 La valeur d'une note n'est pas modélisée** - OUVERT. Le moteur mesure une correspondance
lexicale, pas une pertinence. Il ne distingue pas une règle d'une note de suivi.

**5.6 Amputation d'une note trop longue** - OUVERT. Elle retombe au meilleur segment, donc
peut livrer le passage qui ressemble à la question sans celui qui y répond.

**5.7 Commandes natives Claude Code depuis Berlioz** - OUVERT, et la mesure n'a jamais été
faite. `/clear`, `/compact`, `/context`, `/agents`, `/mcp`, `/model`, `/cost`, skills custom.
Limite réelle vécue : Matteo ne peut pas les utiliser depuis Telegram - et le 31/07 il a dû
taper `/clear` lui-même dans le terminal de Claudette, faute que je puisse le faire. Mesurer
d'abord ce que le SDK expose, spécifier ensuite. Source : `Roster-Spec-Commandes-Slash`.

---

## 6. DETTE DE VÉRITÉ - ce qu'on sait faux

Peu coûteux, protège tout ce qui vient après. Source : `Roster-Plan-Priorise-2026-07-24`
axe 2, plus deux trouvailles du 31/07.

**6.1 La baseline lit encore le cliché** - PROBABLEMENT OUVERT, indice mesuré le 31/07.
`baseline.mjs` lit toujours `system/init` pour établir la surface héritée. C'est exactement la
source dont il a été établi qu'elle annonce zéro connecteur ambiant quatre fois sur cinq. Le
fichier porte cependant une correction postérieure et une mesure citée : la lecture rapide ne
permet pas de dire si le défaut du 24/07 tient encore tel quel. À instruire avant de
dispatcher - ne pas partir du principe que c'est cassé, ni que c'est réparé.

**6.2 `reconciliation.mjs` porte un motif contaminé** dans ses commentaires - PROBABLEMENT
CORRIGÉ, indice mesuré le 31/07. Le motif « set MCP hérité non déterministe » n'apparaît plus
sous cette forme ; les commentaires parlent de surface héritée mesurée et citent la sonde du
23/07 avec ses 14 connecteurs. À confirmer par une lecture complète du fichier avant de le
retirer d'ici.

**6.3 Le résidu « absorption Sens 2 non prouvable e2e »** - NON REVÉRIFIÉ. Sa prémisse est
tombée le 24/07 : il ne devient pas faux, il redevient non établi.

**6.4 `working_dir` est un champ que personne ne lit** - OUVERT, revérifié le 31/07.
`importer.mjs:300` l'écrit, `importer.mjs:372` le recopie dans le rapport, et c'est tout : le
montage prend toujours `cwd: agentDir`. Un agent importé en mode référence ne travaille donc
pas dans sa source, contrairement à ce que le champ annonce. Deux sorties : le champ devient
vrai, ou il disparaît.

**6.5 ~~Un libellé de test qui affirme plus que son assertion~~ - FAIT**, constaté le 31/07.
`test-import.mjs:320` dit désormais « le rapport ANNONCE la source comme `working_dir` (champ
écrit, non consommé) ». Le libellé décrit ce que l'assertion mesure, et il nomme le défaut 6.4
au lieu de le masquer. C'est la bonne moitié de la correction ; l'autre moitié reste 6.4.

**6.6 `valider()` accepte une empreinte nulle** - OUVERT, trouvé le 31/07. Le garde-fou est
conditionné à la présence du paramètre : un appelant qui ne l'envoie pas tamponne ce qui est
au disque sans que rien n'ait été montré. La protection est portée par l'appelant, pas par le
moteur. Risque théorique tant que l'unique appelant cite l'empreinte, ce qu'un levier prouve.
Le commentaire du moteur a été corrigé pour ne plus promettre ce qu'il n'impose pas.

**6.7 `mcp-declares` est une mesure produite puis jetée** - OUVERT, trouvé le 31/07.
`agent-child.mjs:622` émet l'état et les serveurs réellement montés par la session, et
personne ne le consomme. Le brancher rendrait exacte, au lieu de vague, la phrase de l'écran
MCP sur ce qu'une session vivante continue d'exécuter.

**6.8 Deux garanties correctement implémentées et gardées par rien** - OUVERT, mesuré le
31/07 pendant les audits. Les deux sont sur du texte ou sur un contrat d'état, c'est-à-dire
sur ce qui se perd le plus facilement en passant.

- **Le garde de vocabulaire de l'écran MCP ne couvre pas la paraphrase.** Il interdit une
  liste de mots. Falsification Jarvis : ajouter « Roster a passé ces commandes en revue avant
  de vous les proposer. Elles ont été contrôlées une par une. » sans retirer aucune phrase
  exigée et sans employer un mot banni laisse **22/22 vert**. L'écran affirmerait alors
  exactement la garantie que le moteur ne donne pas. Claudette l'avait inscrit comme non
  mesuré avant le test ; c'est désormais mesuré, avec la phrase exacte.
- **Les trois états de la sonde tailnet ne sont exercés que sur deux.** Falsification Jarvis :
  effondrer `repond` / `ne-repond-pas` / `non-mesure` en deux, un délai dépassé devenant un
  verdict négatif, laisse **16/16 vert**. Le vecteur exerce `repond` et le cas sans écoute,
  lequel passe par le retour anticipé et jamais par la sonde HTTP. Ni un délai dépassé ni une
  erreur réseau non franche ne sont exercés. **Ce garde-fou avait été imposé par Jarvis le
  31/07 sans qu'il en exige le levier** - demander qu'une propriété soit présente n'est pas
  vérifier qu'elle sait manquer.

Traitement attendu : un levier par propriété. Pour la première, une phrase qui ment sans mot
banni. Pour la seconde, un timeout forcé et une erreur non franche forcée, avec l'exigence que
l'écran dise « on ne sait pas » et non « ne répond pas ».

**6.9 Trois désaccords entre trois sources du fournisseur sur `permissionMode`** - OUVERT,
mesuré le 31/07 sur `@anthropic-ai/claude-agent-sdk` 0.3.215. Ce n'est pas notre code, et
c'est justement ce qui le rend dangereux : on lit ça comme un contrat.

| source | ce qu'elle dit |
|---|---|
| le type `PermissionMode` | `default \| acceptEdits \| bypassPermissions \| plan \| dontAsk \| auto` |
| le bloc de doc du champ | décrit CINQ modes, **`auto` n'y figure pas** |
| `claude --help` | `acceptEdits, auto, bypassPermissions, manual, dontAsk, plan` |

Trois écarts, chacun mesuré : **`auto` est dans le type et absent de sa propre documentation** ;
**`default` est dans le type et n'est pas déclaré par le CLI** - qui l'accepte pourtant, code de
sortie 0 ; **`manual` est déclaré par le CLI et absent du type**.

Ce que ça coûte, si on ne le sait pas : on choisit un mode en lisant la doc du champ (donc sans
jamais voir `auto`), ou on suppose que `default` est le nom officiel du comportement par défaut
alors que le CLI l'appelle probablement `manual`. Les deux mènent à raisonner sur un contrat
qui n'existe pas.

**Rien à corriger de notre côté** - c'est un constat sur une dépendance. Ce qui est à faire :
que la sonde `sidecar/probe-mode-permission.mjs` soit rejouée à chaque montée de version du SDK,
parce qu'un comportement non documenté change sans préavis. Elle établit notamment le fait qui
a décidé du lot du 31/07 : **le hook `PreToolUse` est appelé en `auto`**, donc le centre
d'approbation ne dépend pas du mode.

**6.11 LA FENÊTRE DE DÉPLOIEMENT DE L'ARBRE DE TRAVAIL** - **FERMÉE le 03/08** par la PR #30 (`eb20a1a`) : la production vit dans un clone dédié `~/berlioz-production`, la sentinelle relève depuis lui, et `verify/fenetre-deploiement.verif.mjs` le prouve avec deux contrôles positifs avant l'assertion centrale. *Historique conservé ci-dessous.* État d'origine : **rendue VISIBLE le 02/08, PAS FERMÉE**. La sentinelle relance Berlioz depuis l'arbre de travail principal
(`~/.roster-sentinelle/config.json`, `cwd` = `~/projets/berlioz` ; `sentinel.mjs`). Tout état de
cet arbre part donc en production au relèvement suivant.

**Deux occurrences en deux jours, et la seconde est la pire** : le 01/08, un `git switch`
volontaire a mis 50 minutes de code non mergé sur le téléphone de Matteo ; le 02/08, **personne
n'a rien fait** - la sentinelle a relevé Berlioz seule pendant que des vecteurs tuaient le pont, et
elle a déployé une branche de travail. Version passive du même défaut, et la plus dangereuse
parce qu'aucun geste humain ne la précède.

**Ce qui est livré** : la sentinelle enregistre branche et SHA au spawn, dans l'état et dans
l'historique (donc un relèvement reste attribuable après coup) ; et le téléphone affiche la
version qu'il est en train d'être servi, avec un levier qui sait la faire mentir.

**Ce qui n'est PAS livré, et il ne faut pas lire ce lot autrement** : la fenêtre reste ouverte.
Avec ces deux mesures, le relèvement du 02/08 aurait été su le soir même - la branche aurait quand
même tourné. **La seule chose qui ferme la fenêtre est un arbre de production séparé**, et c'est
un arbitrage de Matteo, posé chez lui.

> **FERMÉE le 03/08.** Matteo a tranché « Go recommandation » le 03/08 à 11:23:13 UTC. La
> production vit désormais dans `~/berlioz-production`, un **clone complet** depuis GitHub sur
> `main`, distinct de `~/projets/berlioz`. Mesure de la bascule, sur le processus et pas sur un
> code de retour : `dev-bridge.mjs` en PID 377262 puis 379351, chemin
> `/home/matteo_linux/berlioz-production/...`, page servant `main · c2537bc`.
>
> **Un clone, pas un worktree, et c'est mesuré** : dans un worktree `.git` est un *fichier*, or
> les deux releveurs de version lisent `readFileSync(racine/.git/HEAD)`. Sonde du 03/08 :
> `versionArbre(worktree)` rend `null`, donc le badge afficherait « version non lue ». Un
> worktree aurait aveuglé l'instrument dans le lot censé fermer la fenêtre.
>
> **Témoin positif, exigé par l'ordre et livré** : `verify/fenetre-deploiement.verif.mjs` monte
> une branche dans l'arbre de travail, provoque un relèvement réel, et exige que la production
> serve toujours la même version. Il porte **deux contrôles positifs** avant l'assertion
> centrale - les deux arbres annoncent des versions différentes (T1), et l'arbre de travail
> porte bien la branche témoin (T2) - sans quoi « rien n'a bougé » ne distinguerait pas une
> fenêtre fermée d'une mesure aveugle. Falsifié le 03/08 via `ROSTER_SENTINELLE_CONFIG` pointant
> l'arrangement d'avant : rouge, 1 échec, et **sans effet de bord** (il s'arrête avant de monter
> quoi que ce soit).
>
> **Ce que la fermeture coûte, dit franchement** : déployer est devenu un geste
> (`scripts/deployer-production.sh`). L'oublier fait servir un commit plus ancien - un échec par
> *retard*, visible en trois secondes sur le badge, là où on remplaçait un accident *invisible*.
> Le script ne porte aucun chemin en dur : il lit celui que la sentinelle utilise réellement,
> donc script et production ne peuvent pas diverger.
>
> **Résidu connu** : la relance automatique a été éteinte pendant ~7 min le 03/08 parce que
> l'installateur recréait `config.json` avec le défaut prudent `observer_seulement: true`.
> Corrigé dans `installer.sh` : une config existante est désormais **re-pointée** (chemins) et
> ses **réglages préservés**. Voir 6.15.

**Le bureau n'affiche rien**, et c'est mesuré plutôt qu'oublié : c'est le seul étage réel
(`supervisor.ready` ne porte aucune notion de version, il faut un transport puis un rendu), et la
fenêtre bureau ne s'ouvre pas sur cette installation - le gestionnaire systemd ne porte ni
`DISPLAY` ni `WAYLAND_DISPLAY`, mesure du 31/07. Il viendra avec la réparation de cette fenêtre-là.

**6.13 UNE PROJECTION À CLÉS LITTÉRALES N'A PAS SUIVI L'AJOUT D'UN CHAMP** - **CORRIGÉ le 02/08**,
trouvé dans l'heure suivant la livraison. `sentinel.mjs` écrivait `arbre` dans son état et la
projection de `etat()` ne l'exposait pas : un lecteur de la route au niveau de tête obtenait
`null` et en concluait que le lot n'était pas en vigueur - ce qui est arrivé à Jarvis cinq minutes
après le déploiement, alors que la valeur était bien écrite.

**Quatrième occurrence en trois jours de la même famille** : routes du manifeste mobile, liste
littérale de clôture, baselines visuelles, et maintenant une projection. **Un inventaire tenu à la
main qui doit suivre un ajout, et rien qui se déclenche au moment de l'ajout.** La piste de 6.10 -
dériver plutôt que maintenir en parallèle - couvre celle-ci aussi.

**Ce que le correctif ajoute en plus du champ** : l'assertion qui manquait. « Écrit dans le
fichier » et « lisible par ce qui le sert » sont deux mesures, et seule la seconde intéresse un
appelant.

**6.12 LA TOLÉRANCE VISUELLE CACHE UNE LIGNE DE TEXTE ENTIÈRE** - OUVERT, mesuré le 02/08 en
livrant le badge de version.

**Ce qui s'est passé** : l'ajout d'une ligne dans l'en-tête mobile a changé le contenu de deux
baselines (`mobile-planning-plan`, `mobile-projet-vide`) **sans les faire rougir**. Motif mesuré :
`maxDiffPixelRatio: 0.01` sur une page de 390x844, soit environ 3 290 pixels tolérés ; une ligne de
texte de 11 px en change nettement moins. Les deux baselines étaient donc **périmées et vertes**.

**Et `--update-snapshots` ne les a pas réparées** : il ne réécrit que ce qui dépasse la tolérance.
Il a fallu **supprimer les deux fichiers nommés** pour forcer la régénération. C'est le deuxième
visage du même piège - une baseline périmée reste verte, et l'outil censé la rafraîchir considère
qu'il n'y a rien à faire.

**Ce qu'il ne faut PAS en conclure** : qu'il faut baisser le seuil global. Il existe pour absorber
le bruit de rendu des polices sous WSL2, et le mettre à zéro rendrait la suite ininterprétable.
**Ce qui est à instruire** : une assertion de texte à côté de la capture pour les zones qui
portent du sens - l'en-tête en est une - plutôt qu'un pixel qui décide seul.

**6.10 La garantie « la classe joignable sans jeton est fermée » était ROUGE sur `main`** -
**CORRIGÉ le 02/08**, trouvé en passant au lot 1 de 4.0. Les deux contrats partagés du chantier
2.3 (`/etat-ordre.mjs` et `/plan-agent.mjs`, PR #16 et #18) ont été servis sans jeton sans que la
liste littérale de `test-mobile-cloture.mjs` soit allongée. `origin/main` à `1b298b5` rougissait
donc sur C2 et C3-sans - constaté en rejouant le vecteur sur `main` dans un arbre à part, avant
toute modification, pour ne pas attribuer au lot un rouge qui ne venait pas de lui.

**C'est la deuxième fois en deux jours**, après les icônes PWA le 01/08, et le coût est le même :
une garantie rouge ne protège plus rien, et le jour où une VRAIE route rejoint cette classe, le
test tombe pareil sans que personne fasse la différence. **Ce qui manque n'est pas la vigilance,
c'est un rappel au bon moment** : la liste ne s'allonge que si quelqu'un se souvient qu'elle
existe en ajoutant une route. À instruire - le manifeste connaît déjà `jeton: "aucun"`, donc la
liste littérale pourrait être exigée comme la CONTREPARTIE écrite du manifeste plutôt que comme
un second inventaire à tenir en parallèle.

**6.14 `sidecar/` N'A AUCUN LOCKFILE SUIVI EN DÉPÔT** - OUVERT, mesuré le 03/08 en montant
l'arbre de production. Les versions sont résolues à l'instant de l'installation, donc deux
arbres installés à deux dates ne portent pas le même code. Mesure du jour, arbre de production
contre arbre de travail :

```
@anthropic-ai/claude-agent-sdk   production 0.3.220   travail 0.3.215
ws                               8.21.1               8.21.1
zod                              4.4.3                4.4.3
```

C'est dans la portée de `^0.3.215`, donc rien n'est cassé au sens de npm. Ce que ça veut dire
quand même : **la production ferait tourner une version du SDK que rien n'a testé**. C'est la
famille « le test couvre une config que la prod n'a pas », vue de l'autre côté.

**Mitigation en place, et elle ne ferme rien** : `scripts/deployer-production.sh` affiche les
versions réellement résolues à chaque déploiement, et rougit si l'une des trois manque. La
dérive cesse d'être muette, elle ne cesse pas d'exister. **Fermeture propre** : lockfile suivi
en dépôt + `--frozen-lockfile` au déploiement.

> **FERMÉ le 03/08.** `sidecar/pnpm-lock.yaml` est suivi en dépôt et le déploiement installe avec
> `--frozen-lockfile`. La production ne résout plus, elle applique.
>
> **Le lockfile épingle les versions TESTÉES, pas les dernières** : généré depuis l'état installé
> de l'arbre de travail, il fixe le SDK à **0.3.215**, celui contre lequel la suite passe. Le
> déploiement fait donc redescendre la production de `0.3.220` vers `0.3.215` - la convergence se
> fait vers ce qui est éprouvé, et non vers ce qui est récent. Rien ne change dans l'arbre de
> travail, donc aucune suite n'avait à être rejouée pour l'établir.
>
> **Un effet de bord traité au passage** : `git merge --ff-only` refuse d'écraser un fichier non
> suivi que le commit entrant apporte - exactement le cas du lockfile généré en production avant
> d'être versionné. Le script retire **l'intersection** (non suivi ici ET suivi dans ce qui
> arrive), jamais un `git clean` qui appliquerait à tout l'arbre une décision qui ne porte que
> sur ces fichiers-là.
>
> **Ce que `--frozen-lockfile` ajoute en plus de l'épinglage** : l'installation ÉCHOUE si le
> lockfile ne correspond plus au `package.json`, au lieu de le mettre à jour en silence. Une
> divergence se voit au déploiement au lieu de s'y résoudre toute seule.

**6.15 UN INSTALLATEUR QUI SAUTE SON TRAVAIL QUAND LE FICHIER EXISTE** - **CORRIGÉ le 03/08**,
trouvé en s'en servant, une heure après avoir écrit qu'un geste d'outillage applique plus large
qu'une décision. Ici c'est le contraire exact et c'est la même famille : il appliquait **moins**
que la décision.

`installer.sh` ne créait `config.json` que s'il était absent. Relancé depuis un AUTRE arbre, il
régénérait bien l'unité systemd vers le nouvel arbre mais laissait la config pointer l'ancien :
**l'installateur affirmait déployer un arbre pendant que la production en servait un autre**, et
sans rien dire, puisqu'il n'avait rien fait.

**Le contournement a coûté plus cher que le défaut** : supprimer le fichier avant de relancer a
remis `observer_seulement` à `true`, son défaut prudent. La relance automatique de Berlioz est
restée **éteinte 7 minutes chez Matteo, pendant son absence**, par un geste censé la déplacer.

**Ce que le correctif fait** : une config existante est re-pointée sur les deux champs qui disent
*où vit le code* (`argv[1]`, `cwd`), et les champs qui disent *comment la sentinelle se comporte*
(`port`, `observer_seulement`) sont reconduits tels quels. Une réinstallation ne change plus un
réglage que personne n'a demandé de changer.

**Et il signale ce qu'il ne corrige pas** : `enable --now` ne redémarre pas une unité déjà
active, donc l'`ExecStart` sur disque peut pointer un arbre pendant que le processus vivant en
exécute un autre - c'est arrivé le 03/08, sur ~8 minutes. L'installateur le dit maintenant, avec
la commande, **et avec ce qu'elle coupe** : Berlioz est enfant de la sentinelle et partage son
cgroup (`KillMode=control-group`), donc redémarrer la sentinelle éteint le téléphone. Il ne le
fait pas tout seul.

**6.17 LES VECTEURS TUAIENT LE PORT DE LA PRODUCTION** - **FERMÉ le 19/08** (phase 0 de la
migration, ordre `2026-08-19-0615`, branche `fix/phase0-6-17-6-18-ports-prod`). Mesuré ouvert le
03/08.

Le front portait `ws://localhost:8790` en dur (`src/lib/agentHost.ts:605`). Un vecteur qui lance son
propre pont n'avait donc pas le choix : **30 vecteurs faisaient `fuser -k 8790/tcp`**, c'est-à-dire
tuaient le Berlioz servi au téléphone. C'est le mécanisme exact de l'incident du matin : trois
coupures à 11:36:15, 11:36:20 et 11:36:25 UTC, abandon de la sentinelle, **13 minutes d'écran
noir**.

**Le défaut avait DEUX facettes, pas une** (trouvé en fermant, 19/08) : le `fuser -k 8790` (le kill)
ET le `ws://localhost:8790` en dur dans le rpc de chaque vecteur (le branchement). Fermer la
première sans la seconde aurait laissé les vecteurs pointer la prod. Les deux sont couvertes.

**Séparer l'arbre de production n'avait PAS fermé cette fenêtre-là** : le port ne dépend pas de
l'arbre. La séparation empêche de *déployer* du code non voulu ; elle n'empêche pas de *couper* la
production.

**Ce qui a été fait (19/08)** :
- Helper unique `verify/pont-de-test.mjs` : `demarrerPontDeTest()` alloue un port LIBRE (`freePort`),
  spawn le pont avec `ROSTER_BRIDGE_PORT`, sert `pont.viteCommand()` avec `VITE_BRIDGE_PORT`, et
  porte une GARDE `garderPortProd` qui **lève** si on vise 8790/8792. Option `mobile:true` pour un
  port mobile libre (`ROSTER_MOBILE_PORT`), `portForce`/`sabotage`/`cwd`/`env` pour les rejeux.
- Les 30 vecteurs convertis (le `fuser` et le `ws://localhost:8790` retirés des 30).
- Garde statique `verify/garde-ports-prod.mjs` (exit 2 si un vecteur TUE ou BRANCHE EN DUR 8790/8792)
  qui distingue le danger de la mention légitime : `berlioz-debout.mjs` (sonde de santé GET) et
  `fenetre-deploiement.verif.mjs` (mesure la version servie par la prod) ne sont PAS flaggés, un
  contrôle négatif le verrouille.
- Falsification (règle 9), `sidecar/test-pont-de-test.mjs`, 15/15 vert : le helper lève sur port prod
  forcé (sans spawn), la garde détecte un kill synthétique (contrôle positif) et se tait sur les
  sondes légitimes (contrôle négatif).

**Preuve** : `node verify/garde-ports-prod.mjs` sort 0 ("aucun vecteur ne reference 8790/8792").
Aucun vecteur lancé pendant la conversion : Berlioz en prod sur 8790 (PID 49539) inchangé, garantie
de conduite tenue. **Vérif e2e de chaque vecteur non faite** : on ne peut pas lancer un vecteur tant
que 8790 sert la prod (c'est 6.17 lui-même). Elle attend une fenêtre de recette prod éteinte.

**6.18 LES VECTEURS IMPORTAIENT LE HARNAIS PAR UN CHEMIN ABSOLU** - **FERMÉ le 19/08** (même lot que
6.17). Relevé par Jarvis le 03/08 en auditant la PR #30.

Les vecteurs faisaient `import ... from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs"`,
chemin absolu portant `/home/matteo_linux` en dur. Rendus relatifs (`../../.claude/verify-kit/
harness.mjs`) dans la même passe : 48 imports du harnais + 2 de `test.mjs` (`visual*.spec.mjs`).
**Mesure** : `grep -rl "/home/matteo_linux/projets/.claude/verify-kit" verify/*.mjs` sort 0, tous les
fichiers parsent (`node --check`). Le chemin reste relatif au layout `~/projets/berlioz` +
`~/projets/.claude` (le kit vit hors du dépôt berlioz), mais ne dépend plus du nom d'utilisateur.

**6.20 LE ROUGE `roster-ui` A ÉTÉ RENDU LISIBLE, IL N'A JAMAIS ÉTÉ LU** - OUVERT, mesuré le
09/08. Le bandeau modèle rend « non mesuré après le tour ». Un ordre du 01/08 demandait de
journaliser `msg` à l'entrée de `applyMessage` sur `subtype === "init"` pour dire si `model` arrive
**réellement**, puis soit de suivre où il se perd sur les quatre étages (`state.mjs:136`,
`state.mjs:166`, l'émission `agent.observed`, `useRoster.ts:256`), soit de retirer l'assertion **en
écrivant pourquoi**.

**Ce qui a été fait** : la PR #16 (`3165d16`) a retiré le faux vert qui rendait ce rouge
ININTERPRÉTABLE - l'assertion de conversation se satisfaisait de l'écho de son propre prompt, donc
elle jurait qu'un tour avait eu lieu quand il n'y en avait pas. Le commentaire de
`verify/roster-ui.verif.mjs:106` le dit lui-même.

**Ce qui n'a pas été fait** : la mesure. Aucune trace nulle part de la journalisation demandée.
**On a retiré ce qui empêchait de lire le rouge, on n'a jamais lu le rouge.**

**Pourquoi cet item naît le 09/08 alors que l'ordre date du 01/08** : il ne vivait que dans une note
d'ordre restée en `dispatched`, au milieu de 24 autres qui, elles, étaient livrées. Un statut faux
n'a pas seulement fait du bruit, il a **caché le seul vrai** - c'est la forme coûteuse de la dérive
d'inventaire, pas la forme bruyante. Ne pas le compter comme livré parce que la PR #16 l'a rendu
lisible.

**6.19 AUCUNE CI DANS CE DÉPÔT** - OUVERT, constaté le 03/08 (`.github/workflows` absent). Rien
n'exécute les vecteurs à l'ouverture d'une PR : le seul filet est la lecture du diff et
l'exécution manuelle. À arbitrer plutôt qu'à supposer.

**Le blocage nommé ici est levé (19/08)** : « une CI qui lancerait les vecteurs tuerait le port 8790
tant que 6.17 n'est pas fermé » - 6.17 est fermé. Une CI reste néanmoins à concevoir avec soin :
plusieurs vecteurs lèvent un vrai superviseur (quota SDK), `mobile-tailnet-ui` exige un tailnet
monté, `visual.spec` exige une coordination de port (cf 6.21), et `effort-ui`/`roster-ui` opèrent sur
le vrai `~/AgentDesk` (cf 6.22). La garde `verify/garde-ports-prod.mjs` (exit 2) est, elle, un
premier étage de CI gratuit et sûr : elle ne lance aucun vecteur.

**6.21 `visual.spec` DÉPEND D'UNE COORDINATION DE PORT NON OUTILLÉE** - OUVERT, trouvé le 19/08 en
fermant 6.17. La spec navigue en `page.goto("/")` : elle a besoin d'une `baseURL` et d'un serveur de
front fournis par un runner Playwright EXTERNE. **Mesure du 19/08** : aucun fichier de config
Playwright (baseURL/webServer) ni script de lancement trouvé dans le dépôt - le mécanisme de service
reste à établir. Depuis la fermeture de 6.17, le pont de test prend un port libre ; pour que le front
(qui lit `VITE_BRIDGE_PORT`, défaut "8790", `agentHost.ts:605`) le joigne, l'opérateur doit poser
`VITE_BRIDGE_PORT` (héritée par le front ET lue par la spec via `portForce`). Non bloquant pour 6.17
(la spec ne tue plus la prod), mais la spec n'est pas lançable en l'état sans cette coordination.
Piste : une config Playwright commitée qui pose un `VITE_BRIDGE_PORT` de test fixe côté webServer.

**6.22 `effort-ui` ET `roster-ui` OPÈRENT SUR LE VRAI `~/AgentDesk`** - OUVERT, trouvé le 19/08 en
fermant 6.17. Ces deux vecteurs spawnaient leur pont SANS `ROSTER_WORKSPACE`, donc sur le workspace
par défaut = `~/AgentDesk`, l'espace de travail RÉEL de la production (confirmé : `effort-ui` lit
`${HOME}/AgentDesk/agents/dev/agent.json`). La conversion 6.17 préserve fidèlement ce comportement
(`workspace: \`${HOME}/AgentDesk\``) : elle a supprimé le kill du port, pas cette dépendance. Risque
latent : lancer ces deux vecteurs mute l'état d'agents réels. Pré-existant, hors périmètre de la
phase 0, à traiter (leur donner un workspace jetable comme les 28 autres, si leurs assertions le
permettent).

**6.16 LE RENONCEMENT DE LA SENTINELLE NE S'ADRESSE À PERSONNE** - OUVERT, mesuré le 03/08.

Après 3 chutes, la sentinelle cesse définitivement de relancer Berlioz. **La règle est bonne et
ne doit pas être retirée** : « s'acharner masquerait la panne » est vrai, et c'est elle qui a
permis de dater l'incident du jour au lieu de le découvrir par hasard. Le défaut est ailleurs :
**son renoncement n'a aucun destinataire.** Elle réécrit son alerte dans le journal systemd
toutes les 5 secondes indéfiniment - mesuré le 03/08 de 13:45 à 13:48 sans interruption. Un
journal que personne ne lit n'est pas un destinataire, et une phrase répétée toutes les 5
secondes est du bruit, pas une alerte.

**L'incident qui l'établit** : le 03/08, trois plantages à 11:36:15, 11:36:20 et 11:36:25 UTC,
tous depuis `main · c2537bc`, causés par les vecteurs de vérification eux-mêmes (`fuser -k 8790`).
Abandon définitif. **Le téléphone de Matteo n'a rien servi pendant 13 minutes**, jusqu'à ce qu'un
humain appuie. Aucun défaut de `main` : relancé par la porte de la sentinelle, Berlioz est resté
debout.

**Le risque est plus étroit qu'il n'y paraît, et c'est mesuré** : le compteur `relances` est remis
à zéro dès qu'un tour de surveillance voit Berlioz vivant (`sentinel.mjs`, branche `vivant(e.pid)`).
Constaté le 03/08 à 12:01:36 : le redémarrage de la sentinelle a tué Berlioz, l'historique porte
`{"evt":"plantage","relance":1}`, et l'état rend `relances: 0` au tour suivant. **Donc trois chutes
dans la journée n'abandonnent pas ; seule abandonne une boucle de crash assez serrée pour
qu'aucun tour de 5 s ne voie le processus vivant** - exactement le profil des trois plantages du
matin, espacés de 5 s pile. Ça ne rend pas l'item inutile : une boucle serrée est le profil d'une
*vraie* panne, et c'est précisément là que le renoncement doit s'entendre.

**Ce qu'il ne faut PAS faire** : rendre la sentinelle acharnée, ni ajouter un démon de
surveillance - pendant une absence, chaque processus de plus est une chose de plus qui peut
tomber en silence. **Cible** : quand elle renonce, quelqu'un capable d'agir l'apprend, une fois.

> **CORRIGÉ le 03/08.** La règle d'abandon est **inchangée** - elle est bonne, et c'est elle qui a
> permis de dater l'incident du matin. Ce qui change est qu'elle s'adresse à quelqu'un.
>
> **Un avis sur disque, `~/.roster-sentinelle/abandon.json`**, avec les trois propriétés que
> Matteo a posées le 03/08 : il **survit au processus** qui l'émet (un avis qui ne vit que dans
> un journal ou un canal ouvert n'est plus là une heure après) ; il est **adressé à un rôle**
> (`pour: "celui qui supervise"`, aucun identifiant de session - un avis câblé sur l'identité du
> jour vieillit mal et échoue en silence, soit le défaut même qu'on répare) ; il est **écrit une
> fois**, à la transition, et le journal ne réécrit plus l'alerte à chaque tour.
>
> **Il se lève sans s'effacer** : `demarrer()` passe `actif` à false et date `leve_le`. Actif
> après le retour de Berlioz, il serait un état qui survit à l'événement qu'il décrit ; effacé,
> il perdrait la trace que celui qui arrive après doit pouvoir trouver.
>
> **Et il a enfin un lecteur.** `abandonne` était déjà transporté jusqu'à la coquille mobile et
> n'y était **pas lu** : l'écran disait la même chose que la sentinelle soit en train de relancer
> (Berlioz revient seul, il n'y a rien à faire) ou qu'elle ait renoncé (il ne reviendra jamais
> sans un geste). Deux situations opposées, un seul écran. C'est dans cet écart que les 13
> minutes du matin ont tenu.
>
> **Deux témoins positifs, tous deux exigés avant de croire le vert** :
> `test-relance-automatique.mjs` fait tomber un vrai processus jusqu'à la borne et lit le fichier
> **sur le disque** plutôt que la valeur rendue par le module qui vient de l'écrire (B2bis,
> B3bis, avec un témoin qui prouve que la comparaison sait détecter une réécriture) ;
> `sentinelle-6d.verif.mjs` mesure les deux écrans, et le contrôle **sans** abandon précède celui
> **avec** - sinon l'assertion serait vraie des deux côtés, donc vide.
>
> **Ce qui n'est PAS fait, et qui attend un arbitrage** : Berlioz ne rappelle rien après coup. Un
> avis levé reste sur le disque et personne ne le pousse au retour. Le faire demanderait un
> accusé de lecture, sans quoi ce serait un nouvel état qui survit à son événement.
>
> **Une limite du fichier, écrite plutôt que tue - et c'est le motif que ce lot ferme, retourné
> contre lui** : `actif` peut rester à `true` alors que Berlioz tourne. L'avis n'est levé que par
> `demarrer()`, donc par la porte de la sentinelle ; un Berlioz relancé **à la main**
> (`node sidecar/src/dev-bridge.mjs`) tourne sans que l'avis le sache. Ça ne se referme pas
> proprement côté sentinelle : elle repère Berlioz par le `pid` de son état, qu'un lancement
> manuel ne renseigne pas - elle ne le verrait pas vivant non plus. **Tout lecteur doit donc
> croiser `actif: true` avec `/api/vivant`** : `roster` à `en-marche` en même temps se lit « il y
> a eu un abandon, et quelqu'un a relevé Berlioz autrement », jamais « panne en cours ».
>
> **Contrat de forme, pour qui lit ce fichier** : `actif` est le seul champ dont on décide ; les
> autres sont informatifs ; ajouts seulement, aucun renommage ni retrait sans préavis. Fichier
> absent = il n'y a jamais eu d'abandon ici. Fichier illisible = **on ne conclut pas** - ce n'est
> pas « pas d'abandon ».

---

---

## 7. SÉCURITÉ ET PARTAGE

**7.1 Chiffrement des jetons des serveurs MCP importés** - OUVERT. Un `.mcp.json` recopié à
l'import porte ses variables d'environnement en clair dans l'espace de l'agent. Ce n'est pas
une régression, mais c'est un vrai sujet pour « importer le setup de quelqu'un d'autre ».
Lié à l'empaquetage (9.3).

**7.2 Autorisation explicite d'un serveur MCP de sous-agent** - OUVERT. Fermé par sécurité le
24/07 (il s'exécutait à l'invocation sans validation). À rouvrir comme fonctionnalité sur
décision produit, avec sa mesure : l'exécution en sous-dossier n'est pas mesurée aujourd'hui.

**7.3 La séparation entre la vue mobile et les droits d'un agent** - **NE PAS DURCIR.**
Mesure du 31/07 : faire fuir `allowed_tools` dans `agent.status`, donc vers le téléphone, ne
fait rougir aucune des cinq suites testées. La mesure est vraie, la conclusion qu'on en tirait
était fausse, et Matteo a tranché : il veut plus de contrôle depuis le mobile, pas moins. Une
garde posée ici construirait contre la direction annoncée. Inscrit pour empêcher qu'une
lecture fraîche de la mesure ne fasse reposer la garde.

**QUESTION REPOSÉE À MATTEO le 31/07 à 15h30, en attente de sa réponse.** Il a demandé ce
qu'étaient « les droits d'outils tranchés le 22 juillet », signe que la décision ne lui était
pas présente. Formulation qui lui a été rendue, et qui est celle du code : `allowed_tools` **ne
dit pas ce qu'un agent a le droit de faire, il dit ce qui passe sans réveiller un humain** -
retirer un outil ne l'interdit pas, ça le fait passer en demande d'approbation. C'est le
curseur entre un agent qui agit seul et un agent qui sollicite.

**Distinction à ne pas perdre, relevée par Claudette le 31/07 à 16h23, et Jarvis les avait
fondues.** Ce sont **deux questions**, pas une :

1. **Lire.** Faut-il poser une garde empêchant `allowed_tools` de fuir vers le téléphone en
   lecture ? C'est l'objet du 7.3 ci-dessus, et la réponse est **non, ne pas durcir**.
2. **Écrire.** Le téléphone doit-il pouvoir **modifier** `allowed_tools` ? **Cette question
   n'a jamais été posée ni tranchée.** Le 7.3 ne la contient pas.

Les fondre ferait livrer plus que ce que Matteo a demandé : « je veux plus de contrôle depuis
le mobile » ne dit pas jusqu'où, et l'écriture des droits est le point le plus haut de
l'échelle.

**TRANCHÉ par Matteo le 01/08 à 00h14 : NON.** Il ne veut pas modifier `allowed_tools` depuis
son téléphone. **7.3 est donc fermé des deux côtés** - lire, on ne durcit pas (31/07) ; écrire,
non (01/08).

**Ce qui a failli fausser la question** : sa première réaction était « tous les agents doivent
être en mode Auto, donc ça n'aurait pas trop de sens ». Ce sont deux choses différentes - mesure
de Claudette du 31/07, le gate de Berlioz est le hook `PreToolUse`, appelé **même en `auto`**, et
le mode ne produit aucune différence observable en configuration Berlioz. **Le mode est inerte,
`allowed_tools` est le seul curseur.** Reposée sur cette base, la question a reçu un non net.

### 7.4 « Les mêmes droits que Jarvis » n'est pas exprimable aujourd'hui - OUVERT

Matteo, 01/08 à 05h22 : « tout agent dans Berlioz doit avoir les mêmes droits que toi
actuellement, pas plus pas moins ». La référence devient mesurable au lieu d'être négociée, et
c'est mieux que la liste que je lui proposais.

**Mais ce n'est pas une copie, c'est une traduction, et elle n'a pas d'image fidèle.** Mesure du
01/08 : `~/.claude/settings.json` porte 92 `allow` et 20 `deny` en `defaultMode: auto`,
`settings.local.json` 138 `allow`. Trois écarts de nature avec le modèle de Berlioz :

- une règle porte **un outil ET un motif d'argument** - `Bash(git push:*)` n'est pas `Bash` ;
- **un `deny` l'emporte** sur un `allow`, il y a une préséance ;
- le **mode** décide de ce qui se passe hors liste.

Une liste de noms d'outils n'exprime aucun des trois. « Bash autorisé sauf 20 motifs » traduit en
`Bash` donne **plus** de droits, traduit en rien en donne **moins**. **La demande, prise au mot,
exige que Berlioz apprenne les motifs et la préséance : c'est un chantier, pas un réglage.**
Non chiffré à ce jour.

*Conséquence signalée à Matteo* : ces règles sont au scope utilisateur, donc ce sont déjà celles
de Claudette et de CM. Sa phrase donne aux agents de Berlioz les droits des trois agents actuels.

**Divergence à corriger quand il aura répondu** : `docs/PERIMETRE-MOBILE.md` présente cette
séparation comme « arbitrage Matteo du 22/07, **non rouvert** ». Elle est en réalité **en
sursis** depuis le 31/07 au matin. Un document qui dit « non rouvert » sur une question
rouverte fait prendre une décision passée pour une décision courante.

Rappel du classement, pour que la question soit lisible : `champs-agent.mjs` classe `name`,
`description`, `color`, `model` et `effort` en **confort**, atteignables depuis le téléphone,
et `allowed_tools` seul en **droits**, hors de portée. Le classement est en refus par défaut :
tout champ ajouté demain et oublié est traité comme un droit.

---

## 8. CE QUI EST ÉCARTÉ - ne pas rouvrir sans décision nouvelle

**Décision de Matteo du 31/07 au matin :**

- Les trois postes de dette d'outillage (captures qui vieillissent, `pont-visibilite-ui` qui
  ne conclut plus, `ordersFromBus` qui jette une réponse en silence). Détail conservé dans
  `BACKLOG-Berlioz.md` section 8. Réserve signalée et non tranchée : `ordersFromBus` n'est pas
  de l'outillage, c'est un calcul du produit, et il redevient pertinent avec 2.3.
- Les deux vérifications qui lui revenaient : le sélecteur natif de dossier à l'import, et la
  recette visuelle de l'application. Il préviendra s'il constate un problème.
- Le dépôt de marque INPI et EUIPO, qu'il prend en main lui-même.

**Décisions antérieures :**

- Le nom **Berlioz** est gardé malgré `berlioz.ai`, occupé par un assistant juridique IA
  français. Terrains distincts, pas de finalité commerciale à ce stade, risque assumé et non
  ignoré. Décision de Matteo du 26/07, à réexaminer si le produit devient commercial.
- La carte de projet sur la vitrine ne porte **aucune** information de suivi. Décision du
  26/07, motif : entre le planning et l'accueil il y a déjà beaucoup d'information, et cette
  page doit servir à retrouver un projet et à respirer.
- **Monospace partout**, une seule famille, avec la compensation obligatoire sur la prose
  longue (13-14 px, interligne 1,7, colonne bornée vers 70 caractères).
- **Mode clair par défaut**, sombre en préférence.
- Le **vermillon** marque ce sur quoi l'utilisateur peut ou doit agir, jamais les valeurs
  passives.
- Pas de porte vers les sous-agents de `~/projets/.claude/agents` depuis le dépôt : ce serait
  investir dans un setup que Berlioz doit remplacer.

---

## 9. DÉCISIONS QUI APPARTIENNENT À MATTEO

**9.1 Open source ou open core** - non tranché. À décider après étude du post-mortem de Bloop,
26 000 étoiles, fermé faute de modèle économique, le cas le plus proche du produit envisagé.

**9.2 Le dépôt de marque** - il le prend en main (cf section 8).

**9.3 Empaquetage** - installeurs signés Mac et Windows, trousseau système pour les jetons.
Lié à 7.1.

---

## 10. APRÈS LE MVP

**10.1 Multi-LLM** - nécessitera une couche d'abstraction au-dessus de l'Agent SDK, qui n'est
pas agnostique.

---

## 10bis. NÉ LE 01/08 - ce que la journée a ouvert

**10bis.1 La fiche d'ordre mobile** - **CLOS le 01/08** (décision Matteo). Cinq lots livrés,
PR #6 à #10. Le premier geste humain réel du produit a eu lieu le 01/08 à 12h48 : Matteo a clos
depuis son téléphone un ordre qui était `acked` et non `done` - il a donc exercé exactement la
capacité ouverte le jour même. Spec
`Berlioz-Spec-Fiche-Ordre-Mobile-2026-08-01` (vault), cadre validé par Matteo, relue deux fois.
Quatre lots : la projection (**fait**, PR #6), le planning groupé par agent (**fait**, PR #7), la
fiche en lecture, les gestes. **Le design mobile est délégué à Jarvis pendant l'absence de
Matteo**, borne à faire expirer à son retour.

**Décision produit du 01/08 à 11h58** : **clore un ordre en cours est autorisé.** Définition
retenue - clore veut dire « je considère que c'est fini », c'est le geste de Matteo et non une
conséquence mécanique de ce qu'un agent déclare. **Le gate `status === "done"` tombe sur les DEUX
surfaces.** Trois calculs supposaient `clos ⊆ done` sans l'écrire : les deux listes d'alerte
tiendront compte de la clôture, **les dépendances non** - clore n'est pas livrer, et la fiche
devra dire pourquoi l'aval reste bloqué.

**10bis.2 L'alerte de la sentinelle ne va nulle part** - OUVERT, **écarté par Matteo jusqu'après
la migration** (« on se disperse »). Mesuré le 01/08 : Berlioz est tombé **cinq fois**, dont deux
épisodes de 53 min et 1 h 01 pendant lesquels **5894 messages** « une intervention est
nécessaire » ont été écrits dans le journal systemd, que personne ne lit. La sentinelle fait
exactement ce pour quoi elle est conçue ; **c'est la conclusion qui n'a pas de destinataire.**

**Et la cause reste inconnue** : `etat.json` enregistre `"nature": "plantage"` **sans raison** -
la sentinelle ne capture pas la sortie du process qu'elle relance. L'hypothèse du `fuser -k` du
harnais reste vraie pour les 26 vecteurs qui le font, mais **n'explique pas la série**, plusieurs
chutes ayant eu lieu la nuit sans personne aux commandes.

**10bis.3 Les vecteurs de `verify/` éteignent la production** - OUVERT, écarté avec le précédent.
26 vecteurs sur 35 font `fuser -k 8790/tcp`, qui est le port du pont de production. Correctif non
trivial : le port est déjà paramétrable côté serveur (`ROSTER_BRIDGE_PORT`) mais **le front
l'écrit en dur** (`agentHost.ts:530`). **Nuance à ne pas perdre** : `mobile-refonte` ne le fait
pas, il prend un port libre - la propriété est vraie du groupe, pas de chaque membre.

**Atténué le 01/08, PAS corrigé** : `verify/berlioz-debout.mjs` (PR #14) rend la chute
*visible* et la répare sur demande. Il ne l'empêche pas. Il a servi trois fois le soir même,
dont une où la sentinelle avait épuisé son budget et renoncé - épisode qui aurait duré la nuit.
**Volontairement pas câblé en fin de vecteur** : un vecteur qui relève Berlioz en passant
recommencerait à masquer la chute, ce qui est le défaut d'origine.

**10bis.4 Une suite verte peut être aveugle à l'étape qui produit l'artefact** - OUVERT. Le build
est resté cassé sur `main` 4 h 20 le 01/08 : une déclaration `.d.mts` manquante, invisible aux
tests et aux vecteurs **parce qu'aucun des deux ne compile le TypeScript**. Action : la
vérification d'un lot qui touche `src/` doit inclure `npm run build`.

**10bis.5 Deux vecteurs n'étaient lancés par aucune suite** - **FAIT**, PR #6. Deux garanties
vertes que rien n'exécutait ne protégeaient plus rien. Famille connue, prise par l'autre bout :
pas une surface qu'aucun vecteur ne charge, **un vecteur qu'aucune suite n'exécute**.

**10bis.6 Aucun désappairage depuis le produit** - **ÉCARTÉ par Matteo le 01/08** (« on s'en
fout »). `revoquer()` existe (`pairing.mjs:233`), aucun verbe RPC ne l'expose : on appaire un
téléphone, on ne le désappaire pas. Conservé ici pour trace, ne pas rouvrir sans fait neuf.

**10bis.7 Aucune intégration continue sur ce dépôt** - **DOUBLON de 6.19, fusionné le 09/08.** Se référer à **6.19**, qui porte la mesure du 03/08 et l'ordre de traitement (ne pas brancher de CI avant 6.17, sinon chaque PR tuerait le port 8790 de la production). Énoncé d'origine : OUVERT, non instruit. `gh pr checks`
répond « no checks reported ». « PR propre » signifie « se fusionne sans conflit », **pas**
« validée par un système indépendant ». Les seuls verts sont des runs locaux.


**10bis.8 La profondeur temporelle des ordres** - OUVERT, **reporté par Matteo le 02/08** sur
recommandation de Jarvis. La donnée ne manque pas : `readAllEnvelopes` (`aggregate.mjs:27-45`)
lit inbox et outbox **en entier**, sans fenêtre ni `slice`, donc la profondeur est illimitée par
construction. **Motif du report, mesuré le 02/08 à 18h50** : le bus porte **10 ordres sur deux
journées**. Une vue longue sur deux jours de données promettrait une profondeur qu'elle n'a pas.
À rouvrir quand le bus aura de la durée, pas quand on aura envie de l'écran.

**Ne pas confondre avec git** : `git log -10` (`aggregate.mjs:277`) et les 20 approbations de
`:247` sont les **seuls** points tronqués du digest. Décision du 01/08 : git redevient un signal
secondaire, la fenêtre de dix commits est **assumée** et ne demande aucun travail - elle ne doit
simplement jamais être présentée comme une histoire du projet.

**10bis.8bis L'import des ordres historiques du vault** - OUVERT, **reporté par Matteo**
(option B). 32 ordres Berlioz vivent dans `03-Claude/orders/` du vault et ne sont jamais passés
par le bus : 4 le 26/07, 15 le 31/07, 13 le 01/08.

**La contrainte dure, et elle n'est pas une nuance** : `aggregate.mjs:373-381` produit un
`order-sans-ack-24h` pour tout ordre resté `dispatched` plus de 24 heures. **Ils ont tous plus de
24 heures.** Donc tout ordre importé dont l'accusé n'est pas reconstruit sortirait immédiatement
en blocage - un import « approximatif » ne serait pas approximatif à l'écran, il serait **faux et
alarmant dès la première seconde**.

Sortie de secours qui existe déjà : le filtre teste `pasClos(o)`, donc un ordre que Matteo a clos
depuis son téléphone sort de l'alerte même sans accusé.

**10bis.9 « Mergé » ne veut pas dire « appliqué », et le régime dépend de la nature du fichier** -
OUVERT comme point de méthode, pas comme chantier. Mesuré sur quatre PR successives :

- **fichier servi statiquement** (page mobile, CSS) : relu du disque à chaque requête, un
  `git pull` suffit ;
- **code chargé en mémoire au démarrage d'un process** (`supervisor.mjs`, `aggregate.mjs`, le
  manifeste mobile) : pull **puis relèvement**, sinon le process continue d'exécuter l'ancien code
  et l'échec ressemble à un défaut de l'appelant ;
- **script exécuté à la demande** (`verify/*.mjs`) : pull suffit.

On s'est fait avoir **dans les deux sens le même soir** : servir du code non mergé (branche créée
dans l'arbre que Berlioz sert au téléphone, 50 minutes), puis servir de l'ancien code alors que
tout avait l'air fait (merge sans relèvement). **Le dépôt à jour ne dit rien de ce qui tourne** :
la preuve d'application est un geste qui échouait avant et réussit après, jamais un SHA.

**10bis.10 Les 41 captures de `verify/captures/berlioz/`** - **DÉCISION EN ATTENTE DE MATTEO**,
posée le 02/08. Elles sont versionnées, sans entrée de `.gitignore`, et 13 à 16 sur 25 bougent au
même commit : chaque PR porte du bruit binaire qui ne se relit pas, ne se merge pas, et
**conflicte** - c'est ce qui a forcé l'empilement de la PR #15 sur la #13.

**Le partage exact, et c'est lui qui rend la question tranchable** :

| emplacement | fichiers | commits | comportement |
|---|---|---|---|
| `verify/captures/` racine | 68 | 56 | **stables**, chaque commit délibéré |
| `verify/captures/berlioz/` | 41 | 15 | **volatils**, modifiés en permanence |

Donc la question n'est pas « faut-il versionner les captures » - posée large, elle se reporte
indéfiniment - mais **« faut-il versionner ces 41 fichiers-là »**. C'est un `.gitignore` d'une
ligne et ça se tranche en une minute.

**10bis.11 Les deux rouges préexistants restants** - **CLOS le 03/08.** `panneau vue mobile` réparé le 02/08 au soir (il embarquait l'heure de la sonde et l'adresse tailnet, deux zones masquées). `projets-ui` réécrit sur l'écran réel par la PR #31 (`5c0dce3`). *Énoncé d'origine conservé.* OUVERT à l'époque, diagnostiqués le 01/08, **non instruits**. Aucun des deux ne cache un défaut produit, et c'est mesuré, pas supposé - à la
différence du troisième, où la cause connue était fausse (cf section 1).

- `verify/projets-ui.verif.mjs` : attend `input[aria-label='Slug du projet']`, et cet attribut
  **n'existe nulle part dans `src/`**. Le formulaire a changé au commit `4408b51` (« les champs de
  chemin disparaissent ») et le vecteur n'a pas suivi. **Test périmé, le produit a raison.**
- `visual.spec.mjs > panneau vue mobile` : la baseline porte une **adresse tailnet réelle** et une
  **heure courante**. Elle est instable **par construction** : régénérée le 01/08, elle est
  retombée rouge au run suivant. Ne se répare pas en repeignant - soit on masque ces deux zones,
  soit on retire le test en écrivant pourquoi.

**Le profil commun des trois, et c'est lui qui compte** : personne ne les regardait, donc aucun ne
disait plus rien. Mais ils n'étaient **pas de la même nature**, et les traiter d'un bloc aurait
fait disparaître le seul qui avait raison de rougir.

**10bis.12 L'écran ne dit pas quelle version il sert** - **FAIT le 02/08** (PR #22, `0bcefbc`) : le badge `<meta name="berlioz-version">` porte `branche · sha` et la sentinelle trace ce qu'elle a lancé. Vérifié le 09/08 sur la production : `main · 08adf51`. *Énoncé d'origine conservé.* OUVERT à l'époque, **conception à Jarvis**. Le
mécanisme existe : le serveur mobile injecte déjà dans la coquille au moment de servir (l'origine
de la sentinelle, par ancrage sur la balise `<title>`). Ce qui manque est de décider **quoi**
afficher : un SHA est vrai mais illisible, « à jour » est lisible mais faux dès qu'on bascule une
branche. Motivé par l'incident du 01/08 - le téléphone a servi du code non mergé pendant 50
minutes sans qu'aucun écran ne puisse le dire.

**10bis.13 La saisie humaine des liens externes n'existe pas** - OUVERT. Zéro occurrence de
`links` dans tout `src/` : **Matteo ne peut pas saisir un lien lui-même**. Mais un écrivain
atteignable existe - `project.create` est un **upsert** (`model.mjs:66-83`, fusion et non
écrasement, exercé sur espace jetable), joignable par le pont, et c'est Jarvis qui pose les liens
sur indication de Matteo.

**Donc ce n'est PAS `decisions.jsonl`**, qui n'avait aucun producteur atteignable. La distinction
est « le moteur répond ≠ l'utilisateur peut déclencher », et elle tombe du bon côté ici. Lié à la
réparation de la fenêtre bureau. **Limite connue de l'écrivain** : aucun chemin ne **retire** un
lien - `{prod: ""}` le vide sans le supprimer.

**10bis.14 Le pluriel du pouls est inconditionnel** - OUVERT, cosmétique. « 1 ouvertes », « 1
clos », et « livrées / sem. » porte le même défaut. Volontairement hors du lot #15 : c'est une
ligne d'affichage sans rapport avec la contradiction entre surfaces, et la mélanger aurait rendu
le diff moins lisible.

**10bis.15 Les slugs de projet sont restés en arrière** - OUVERT. `roster-poc` porte encore
l'ancien nom du produit. Et le projet de l'app se nomme **`ridlkod`** - avec un `l` -, ce qui
n'est ni le nom du produit ni celui du dépôt. Mesuré le 02/08 sur `~/AgentDesk/projects/`.
Renommer un slug touche les chemins sur disque et les `project` des enveloppes déjà posées : à
instruire avant de faire, pas à corriger au passage.

**10bis.16 `verify/roster-ui.verif.mjs` porte encore l'ancien nom** - OUVERT, cosmétique,
signalé pendant le lot #16.

---

## 11. REGISTRE DU NON-VÉRIFIÉ

Ce qui est affirmé quelque part sans avoir été mesuré, ou mesuré une seule fois. À ne pas
transformer en acquis.

- **« L'intendant évite Bash »** - règle de prompt, mesurée une fois le 31/07. Ce qui tient
  structurellement est l'autre bout : il n'a ni `Write`, ni `Edit`, ni `Bash` sans
  approbation, donc le pire cas est un import suspendu, pas une source modifiée.
- **« Périmer n'éteint pas une session vivante »** - établi structurellement (appel unique de
  `serveursAMonter` à l'ouverture, vérifié par lecture), pas par une session réelle qu'on
  périmerait en cours de route.
- **Le sélecteur natif de dossier** n'est pas couvert en mode navigateur : les vecteurs
  exercent le repli de saisie, pas le geste de production.
- **`supervisor.mjs:897`** ferait dire au pont que le déclaré de D3 est `nomsAMonter`. Une
  session qui tourne avec des serveurs montés et dont la déclaration a changé pourrait donc
  faire rougir « surface non déclarée » sur des serveurs légitimes. Plausible, non mesuré.
- **Les treize journaux `check(true, ...)`** posés après une attente non rattrapée. Le garde
  du harnais partagé rend l'absence de verdict visible ; il ne corrige pas les sites.
  **Un de moins depuis la PR #16** : celui de `roster-ui.verif.mjs` portait un vert qui
  n'évaluait rien, et il masquait un vrai défaut - l'assertion se satisfaisait de l'écho de son
  propre prompt. **Les douze autres n'ont pas été revus**, et ce cas montre qu'ils ne sont pas
  seulement inélégants : tant que l'attente qui précède tient, ils ne mentent qu'à moitié ; le
  jour où on la déplace, le vert reste et ne mesure plus rien.
- **Les statuts des sections 3 à 9 n'ont pas été remesurés le 02/08.** La mise à jour de cette
  date a porté sur la section 1, la 2.3, la 10bis et ce registre. Ce qui porte `NON REVÉRIFIÉ`
  ailleurs le porte toujours, et ce qui porte un autre statut le tient de sa date d'origine -
  pas d'une mesure du 02/08.
- **Les réglages du rappel contextuel** (taille de la fenêtre, décroissance) sont réglables et
  non mesurés. Aucun taux de rappel n'a jamais été mesuré pour Berlioz.
- **Un agent REEL pose un arbitrage : mesuré deux fois le 02/08, jamais en routine.** Le bras C
  de `test-arbitrages.mjs` consomme du quota, il n'est donc pas dans `test:sec` - seulement dans
  `test:full`. Ce qui tourne à chaque fois est le vrai chemin IPC avec la session doublée, plus
  la propriété de gate mesurée à sec. **Ce qu'aucun de ces deux-là ne verrait** : le jour où le
  serveur MCP cesse d'être monté, ou son schéma d'être compris par un modèle.
- **Un arbitrage posé aujourd'hui n'est visible sur AUCUNE surface**, et c'est voulu - le lot 1
  n'en livre pas. Écrit ici parce que « le moteur le rend » et « Matteo peut le voir » sont deux
  mesures différentes, et que la seconde n'existe qu'au lot 2.
- **La version affichée est celle relevée AU DÉMARRAGE du processus**, pas celle du disque - c'est
  voulu (le code qui répond est celui qui est chargé en mémoire). Conséquence non vérifiée : si
  quelqu'un déplace l'arbre ou renomme la branche pendant que Berlioz tourne, le badge continue
  d'annoncer l'ancienne, ce qui est correct mais n'a jamais été exercé.
- **Le badge ne dit pas si l'arbre était PROPRE.** `HEAD` ne capture aucune modification non
  commitée, et le champ le dit lui-même. Un arbre sur `main` avec dix fichiers modifiés affiche
  `main` - ce qui reste vrai, et insuffisant pour garantir l'identité du code servi.
- **Le rendu du bureau pour les arbitrages de la page projet n'a pas de baseline.** Le vecteur du
  lot 5 le charge sur le planning, pas sur la page projet du bureau - la section existe et est
  typée, elle n'a jamais été rendue en capture.
- **L'état « non mesuré » de l'accueil n'est chargé que sur le TÉLÉPHONE.** Côté bureau il
  demanderait que le moteur refuse `arbitrage.list`, ce qu'aucun levier ne provoque aujourd'hui.
  La branche existe et est écrite ; elle n'a jamais été rendue.
- **« Les deux surfaces disent la même chose » tient par CONSTRUCTION**, pas par un levier : elles
  importent le même fichier physique. C'est une bonne nouvelle - une propriété structurelle vaut
  mieux qu'une propriété gardée - mais elle se dit comme telle, et l'autre moyen par lequel elle
  est vérifiée est le vecteur, qui lit le même libellé sur les deux écrans dans le même run.

---

## 12. SOURCES ABSORBÉES

Ces notes restent en place comme archives. Elles ne sont plus la source, et ne doivent plus
être mises à jour.

- `BACKLOG-Berlioz.md` (dépôt) - recette du 26/07. Toujours utile pour le détail des
  décisions d'interface, absorbé ici pour les chantiers.
- `Roster-Backlog-Chantiers-2026-07-24` (vault) - inventaire A à AN, six parties.
- `Roster-Plan-Priorise-2026-07-24` (vault) - huit axes, lecture ordonnée du précédent.
- `Roster-Migration-Setup-2026-07-23` (vault) - analyse de la migration, phases, risques.
- `Roster-Spec-Acces-Distant`, `Roster-Spec-Acces-Mobile` (vault).
- `Roster-Vision-Confiance-2026-07-23`, `Roster-Audit-UX-2026-07-23` (vault).
- Les neuf autres specs `Roster-Spec-*` du vault, non relues ligne à ligne le 31/07 : leur
  contenu de conception reste valide, leur statut de livraison est à considérer comme non
  revérifié.
- `08-Decisions/2026-07-25-roster-devient-berlioz-et-refonte-ui` (vault) - renommage, palette,
  typographie, antériorité du nom.
