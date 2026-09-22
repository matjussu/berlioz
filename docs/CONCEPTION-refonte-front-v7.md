# Refonte du front Berlioz sur la maquette V7 - conception

Ecrit par Jarvis le 2026-09-10 au soir, apres cadrage en direct avec Matteo (brainstorming,
sections validees une a une sur Telegram entre 21h05 et 21h15). Ce document est la reference du
chantier ; chaque ordre de lot y renvoie. Les mesures citees sont celles de la soiree du 10/09 :
cartographie du front (`src/`, 68 fichiers, 23 691 lignes), 37 captures de la maquette,
inventaire fonctionnel de la maquette (`docs/conception/maquette-v7/INVENTAIRE.md`), sondage des
sources moteur.

## 0. En une phrase

Reprendre l'application bureau au pixel dans le langage visuel V7 (Claude Design, handoff
"Berlioz Console Setup" du 10/09), en place, surface par surface, sans perdre un geste, sans
inventer une donnee, et sans jamais avoir deux fronts.

## 1. Decisions prises le 10/09 (Matteo)

| # | Decision | Alternative ecartee |
|---|---|---|
| D1 | V7 remplace les choix visuels de juillet quand ils se contredisent : Archivo Black + Space Mono (en local), orange `#FF4A00`, papier `#ECECE8` / `#F5F5F2`, encre `#171614`, 5 onglets dont GRAPH, ciel, sismographe, ombres dures, hachures. Les regles produit de juillet survivent (section 2). | mono systeme, vermillon, 4 onglets |
| D2 | Les surfaces sans dessin V7 sont derivees directement en code par Claudette depuis le design system et les composants V7, sans maquette intermediaire. Recette a l'ecran par Matteo. | Claude Design d'abord ; mixte |
| D3 | Bascule EN PLACE : lot 0 = coquille + tokens + theme, puis une surface apres l'autre, chaque lot deploye. Jamais deux fronts. | nouveau front derriere un interrupteur jusqu'a parite |
| D4 | Panneau agent : dock jusqu'a 4 fiches cote a cote, memes animations et transitions que la maquette. Mitigation retenue par Jarvis, sans toucher au choix : la fiche lue garde sa largeur, les autres se replient en bande etroite (avatar, etat, dernier message) et se deplient au clic. | colonne d'avatars + une fiche (canva 1y, choix du 25/07) |
| D5 | Mobile HORS chantier. La PWA mobile (`sidecar/src/mobile/public/`, front separe, protocole REST) garde son apparence. Les fichiers mobile de la maquette sont ecartes de la copie epuree. | dernier lot ; chantier separe |
| D6 | Le rideau de chargement est pilote par les vrais evenements de demarrage, jamais par un timer ; si le moteur ne demarre pas, il devient l'ecran "moteur injoignable" avec la raison verbatim. | timer 4 x 750 ms de la maquette |
| D7 | Aucune fonctionnalite de l'app actuelle ne se perd. Un geste retire est une decision nommee dans ce document, jamais un oubli. | - |
| D8 | Le harnais de regression visuelle (casse depuis le 09/09, `BACKLOG.md` 0-vicies) n'est PAS un prerequis : pendant une refonte les references au pixel sont perimees par construction. Il est repare et les references regenerees AU LOT 7, sur le nouveau front. | reparer avant le lot 0 |

## 2. Invariants

**Produit (juillet 2026, reconduits).**
- L'interface ne ment jamais. `null` (pas mesure) se rend differemment de `0` et de vide
  (`src/hooks/useRoster.ts`, en-tete). Un rendu "non mesure" unique, dessine une fois comme
  element du systeme (hachure creuse, cf `NonMesure.tsx` et `JaugeQuota.tsx` etat perime), pas un
  cas particulier par ecran.
- Tout geste a une porte visible. Les raccourcis accelerent, ils ne remplacent pas.
- Fenetre de 1024 x 700 a 2560 de large, lisible a 1440 sans zoom. Chaque surface dit ce qui se
  comprime, ce qui defile, ce qui disparait en premier.
- Francais partout, aucun emoji, aucun tiret long.

**Technique (mesure du 10/09, rapport de cartographie).**
- Ne bougent pas : le transport double stdio / WebSocket (`src/lib/transport-ws.mjs`,
  `lanceur-moteur.mjs` (ex-`wsl-wake.mjs`) et leurs vecteurs), les 74 verbes RPC et les 32 evenements types dans
  `src/lib/agentHost.ts`, le reducteur `useRoster.ts` (24 champs, remise a zero sur `host.down`),
  les 30 selecteurs purs `src/lib/*.mjs` et leurs 24 tests.
- Les 36 valeurs `data-surface`, les 51 `data-testid` et la carte des portes `verify/portes.mjs`
  sont un contrat : chaque surface refaite garde ses portes, donc ses vecteurs. Les libelles
  francais des onglets sont des selecteurs (`button:text-is('Réglages')`) : ils ne changent pas.
- `verify:berlioz` (aucune surface injoignable, zero erreur console) reste vert a chaque lot.
- Le pont de dev est mono-client : les vecteurs montent leur propre pont, jamais 8790.

**Fluidite (demande Matteo 10/09 : "ultra fluide, professionnel").**
- Chaque animation porte une information d'etat. Les animations continues (sismographe, nuages,
  egaliseur, pulsation, paquets du graphe) s'arretent sous `prefers-reduced-motion` ET quand la
  fenetre est cachee (`visibilitychange`), sur toutes les surfaces (la maquette ne le fait que sur
  home, canvas et mobile ; projets, document et chargement sont a aligner).
- Coupe franc entre onglets : pas de fondu, c'est le langage.
- Budget de rendu mesure en WebView2 sur l'accueil (4 sismographes + ciel) au lot 1, avant
  recette : pas de saccade a 1440 en fenetre native, mesure par les outils de performance de la
  webview (methode a poser par Claudette, temoin positif obligatoire).

## 3. La maquette : ce qu'on garde, ce qu'on corrige, ce qu'on retire

Copie epuree dans `docs/conception/maquette-v7/` (16 fichiers, README dedans). Reference absolue :
`berlioz-home.html`. Le port React `nouveau-front/` du handoff n'est PAS importe (mono-theme
contredisant `berlioz-theme.js`, donnees mock en chaines preformatees, 4 pages placeholders) : les
composants sont ecrits contre les types reels de `agentHost.ts`.

**Options de la maquette, tranchees** : assets B "feuillets", tiroir fichiers B "planche" avec
recherche, langages A "barre segmentee", fil de conversation 1a "bulles", barre d'etat 1n
"segmentee", detail contexte 1q "damier" + 1r "compteurs", fond 1w "decalage + ombre dure",
reglages agent 2a "onglets". Dock 4 fiches (D4). Rideau : piste 05 (D6).

**Ou la maquette est en retrait de l'app** (on garde le moteur de l'app sous le style V7) :
- Graph : la maquette n'ouvre pas de fiche au clic et ne persiste pas les positions ; l'app fait
  les deux (`Graph.tsx`, localStorage par workspace) et pulse sur les vrais `bus.message`.
- Planning : la maquette n'a ni clore / rouvrir, ni badge "sur main" ; l'app les a
  (`Planning.tsx`, `colonnes-planning.mjs`).
  CORRECTION DU 12/09 (lot 3a). Cette ligne citait un TROISIEME geste, "glisser un chantier vers un
  ordre (decision du 26/07)", et affirmait que l'app l'avait. C'etait FAUX, et depuis toujours.
  Mesure : 0 occurrence de `draggable|onDragStart|onDrop|dataTransfer` dans `src/`, et le front
  n'appelle que `order.list`, `order.clore` et `order.rouvrir`. Le verbe moteur existait pourtant
  (`order.dispatch`, `supervisor.mjs` l.4700) : ce qui manquait etait la porte, jamais le moteur.
  La question est close et ne laisse pas d'orphelin : Matteo a RETIRE la fonctionnalite le 12/09
  ("je ne veux pas cette fonctionnalite, elle n'aurait pas de sens"). Ni l'app ne l'a, ni on ne la
  veut ; la decision d'interface du 26/07 qui la portait (`BACKLOG-Berlioz.md` §6) est caduque.
- Reglages agent : la maquette montre MCP / connecteurs / plugins a plat ; l'app a 4 sections par
  type avec cartes provider depliables, validation MCP par empreinte, connecteurs par agent
  (chantier du 09/09, PR #162). Tout est garde.
- Reglages hub : 4 tuiles inertes dans la maquette ; l'app a 7 sujets (nouvel agent, canaux,
  rituels et automatisations, vue mobile, intendance / import, actions machine, regles). 7 tuiles
  dans le meme style.
  CORRECTION DU 15/09 (cadrage du lot 6). Cette liste etait deja fausse le 10/09. Mesure sur `7b02b98`
  (dernier commit de `main` avant le 10/09 21h) et sur `3d07ce3` : le hub avait CINQ portes (agent,
  canaux, rituels, mobile, poste). "regles" n'existait plus : surface retiree le 04/09 par decision de
  Matteo (option B, `7b89008`, puis le moteur des regles durables en `4388e58`) ; elle n'a pas de tuile.
  "intendance / import" avait sa porte dans l'onglet Projets, pas dans le hub. Les 7 tuiles retenues
  (cadrage accepte par Jarvis le 15/09 a 17h32) : nouvel agent, canaux, automatisations, intendance
  (seconde porte, celle de Projets reste), actions machine, vue mobile, regie.

**Ecarts nommes au lot 0 (mesures Claudette 11/09 01h)** :
- Avatars : le generateur de `berlioz-avatars.js` est DEJA celui de l'app (porte le 26/07, meme FNV-1a,
  memes palettes et familles). Le filtre `trame: small:false` de la maquette n'est PAS applique : il
  changerait 3 avatars sur 7 (vigie, frontia, vera) et casserait "meme graine = meme image".
- Hachure : V7 remplit la jauge de quota mesuree en hachure, l'app reservait la hachure au
  "non mesure". Resolution : les deux sont hachures, la distinction passe par la FORME (une jauge
  mesuree a un niveau et un chiffre, le creux non mesure n'en a jamais). L'orange hachure est ecarte
  pour la jauge (2,85:1 sur papier, sous le 3:1 de WCAG 1.4.11 pour un graphique porteur) et sert au
  chip QUOTA ATTEINT. A re-arbitrer avec Matteo si la confusion se voit a la recette.
- Compteur de flotte en ENCRE avec denominateur ("0/2 actifs"), pas en orange : un compte informe,
  l'orange designe ce sur quoi on agit. Barre haute a 72 px (design system 5.1).

**Retire de la maquette, sans source cote moteur** (sondage du 10/09) :
- "12 fichiers · tests OK" du bandeau d'accord : la donnee tests n'existe pas (decision Matteo
  25/07). Remplace par le bloc "pourquoi maintenant" : commande exacte et dossier, etape du plan,
  4 a 6 derniers outils, niveau de risque et motif, autorisation permanente voisine s'il y en a
  une, expiration, relais telephone reussi ou non (`ApprovalEntry`, `agentHost.ts`).
- Lecteur Deezer (abandonne apres mesure le 08/09 : SDK en fin de vie).
- Auteur et dossiers des fichiers (options ecartees), nombre de commits par agent en session,
  sante de l'agent (erreurs 24 h, relances, derive de contexte).

**Donnees de la maquette qui ont deja une source** (sondage du 10/09, references dans le rapport) :
activite d'agent classee lecture / ecriture / delegation sur disque (`observability/activite.mjs`,
`BandeActivite.tsx`) ; langages en % (`projects/scan.mjs:330`) ; cout en dollars et compteurs de
jetons (`state.mjs:378-389`, `contexte-detail.mjs`) ; branche et commits d'un projet
(`aggregate.mjs:424`) ; etat "Endormi" distinct d'"Arrete" (`etat-agent.mjs`) ; quotas 5 h et
semaine avec etats perime et sans-objet (`JaugeQuota.tsx`) ; agenda, notes, Gmail (chantier du
08/09).

**Un seul manque moteur** : le motif COMMIT du sismographe. `git commit` tombe aujourd'hui en
"ecriture" (`sens-outil.mjs:76-93`). Micro-lot au lot 1 : `SENS.COMMIT`, detection dans
`sensCommande` (`commit`, `gh pr merge`, `git push` a trancher par Claudette, avec la mesure),
motif de rendu dedie, levier de falsification.

## 4. Les lots

Un lot = une branche, une PR, une verification, un deploiement (`/deploy-berlioz`, au fil de
l'eau, jamais consolide : lecon du 10/09 au matin). Un lot n'ouvre pas avant que le precedent soit
en production. Claudette travaille en worktree `berlioz-wt-*`, l'arbre de production ne bouge que
par avance rapide sur `main`.

**Mode nuit (decision Matteo 10/09 21h22).** Les lots s'enchainent en autonomie complete : Jarvis
verifie chaque lot de A a Z (diff lu, `verify:berlioz` vert, captures avant / apres, falsification),
merge et deploie, puis fait `/clear` a Claudette et lui repousse le contexte (spec, ordre du lot
suivant, residu du lot precedent). La recette en live par Matteo se fait au reveil, lot par lot, sur
ce qui est en production. Un lot que Jarvis ne peut pas verifier positivement ne se merge pas et
attend le matin. Risque nomme : la mise en veille de la machine (perte de 2 h le 10/09 au matin) ;
Matteo la desactive pour la nuit.

### Lot 0 - la coquille (valide section 2, 10/09 21h12)
- Tokens V7 dans `src/index.css` : remapper les `--rk-*` existants sur la palette V7 (36 tokens,
  47 hex en dur dans `src/components/` a resorber), derives `--ink-rgb`, `--shadow`, hachures.
  Zero rayon deja en place. Mode sombre : bloc `:root[data-theme="dark"]` ou classe `.dark`
  existante, un seul mecanisme, avec interrupteur dans la barre haute (libelle SOMBRE / CLAIR,
  Alt+T, memorise) en remplacement du seul `prefers-color-scheme` de `src/lib/mode.ts`.
- Typographie : `@fontsource/archivo-black` et `@fontsource/space-mono` en local (Tauri hors
  ligne, CSP). Retirer `@fontsource-variable/inter`, `lucide-react`, `shadcn` des dependances si
  toujours sans import (mesure du 10/09 : 0 import dans `src/components/`) : decision structurelle,
  a confirmer par Claudette avec la mesure dans l'ordre.
- Barre haute V7 : marque + logotype (composant unique, plus de SVG duplique), 5 onglets avec
  badge, interrupteur de theme, deux jauges hachurees avec leurs trois etats (mesure, perime,
  sans objet) plus "pas encore mesure", compteur d'agents actifs. A 1024 : jauges en carre compact
  (pourcentage seul), libelle du theme masque (carre seul), rien ne deborde. Portes conservees
  (`[data-surface="barre-haute"]`, libelles francais).
- Rideau (D6) : horloge geante + etapes CONNEXION / SYSTEME / AGENTS / PRET, chaque etape franchie
  sur un evenement reel (`connexion ouverte`, `supervisor.ready`, `agent.list` recu, premier
  `quota.observed` ou timeout declare) ; vol de l'horloge vers sa place ; echec = `states.tsx`
  moteur injoignable avec `hostReason` verbatim, dans la meme famille visuelle. Falsifiable : sous
  levier "moteur muet", le rideau doit afficher l'echec, jamais PRET.
- Composants de base codes une fois : carte (ombre dure), bouton outline / solid, chip d'etat
  (langage 1l), jauge hachuree, "non mesure", avatar V7 (`berlioz-avatars.js` porte en TS en
  remplacement de `src/lib/agentAvatar.ts`, meme graine = meme image), horloge, ciel (4 etats
  horaires, 2 couches de nuages, coupe si cache).
- Preuve : `verify:berlioz` vert, `verify:contraste` re-mesure sur la palette V7 (chaque token
  garde sa mesure AA dans `index.css`), captures avant / apres des 36 surfaces pour lecture.
- Effet attendu : des ce deploiement, toute l'app prend la palette et la typo V7 ; les anciennes
  surfaces suivent par les tokens, en attendant leur lot.

### Lot 1 - Accueil
Ciel + horloge + date + fuseau ; cartes Aujourd'hui (agenda reel, passe / en cours / a venir,
composeur note ou evenement), Emails (Gmail reel, non lus), Notes (store moteur) ; bandeau
d'accord "pourquoi maintenant" avec verbe (`verbeDecision.ts`), Autoriser, Detail ; arbitrages
sous le bandeau, meme forme, reponse libre ; accueil au repos (rien n'attend) : dernieres
livraisons, prochains rituels, agents silencieux, uniquement du mesure (decision du 26/07) ;
flotte avec sismographe V7 (4 motifs dont commit, micro-lot moteur) et coloration des lignes
selon l'etat (live / attente / endormi / arrete). Transitions d'etat : arrivee d'un accord,
accord autorise, agent qui s'arrete, agent qui se reveille. Budget de rendu mesure.

### Lot 2 - Panneau agent
Dock 4 fiches (D4) avec repli en bande ; fil 1a (me / vocal / photo / agent / a2a / outils /
reflexion / attente, medias sortants et entrants, bulles d'echec d'envoi) ; barre d'etat 1n
(contexte, modele, plan, sous-agents, canal, tour, chacune pouvant etre non mesuree) ; detail
contexte 1q + 1r (cout reel, cache lu et cree separes : derivable) ; reglages 2a en onglets avec
les 4 sections reelles, validation MCP, pairs, CLAUDE.md ; endormir / reveiller ; composeur avec
palette `/`. Redimensionnement et persistance (`berlioz.apanel`).

### Lot 3 - Planning
4 colonnes V7, cartes par agent, colonne Bloquee en orange, clore / rouvrir, badge sur main,
fiche d'ordre derivee (chronologie, livrables, dependances), cas laids (agent sans ordre, colonne
vide, vingt livres).

Le glisser un chantier vers un ordre a ete RETIRE du lot le 12/09 (decision Matteo). Feature
retiree, pas reportee : il n'y a pas de chantier a rouvrir. Ce que la mesure a etabli au passage,
et pourquoi §3 a du etre corrigee : le geste n'avait jamais existe au bureau.

Decoupe en sous-PR, contre-proposee sur mesure et acceptee le 12/09 (le perimetre fonctionnel du lot
etait deja livre pour l'essentiel, la decoupe d'origine decoupait du travail deja fait) : **3a**
socle restyle, **3b** fiche derivee et fin du gel (`RosterWindow.tsx` l.92, un `OrderView` fige dans
un `useState` jamais re-derive - defaut du bureau que le mobile a deja ferme), **3c** cas laids.

"livrables" dans la fiche = `summary` plus le badge `sur_main`, les seules donnees qui existent :
`OrderView` n'a pas de champ livrables (`agentHost.ts` l.204-249). Une vraie liste suivie par le
moteur serait un chantier moteur a part, hors de ce lot de front.

### Lot 4 - Projets
Vitrine a couvertures generees, fiche projet (hero, liens domaine / depot / prod, specs, langages
A, resume, backlog, assets B avec apercu et ouverture native existants, depot), tiroir fichiers B
avec recherche, vue Document (lecture, edition, remarques, diff, conflit : deja livre, restyle).

### Lot 5 - Graph
Style V7 (grille, cartes, fils orthogonaux, paquets) sur le moteur actuel : drag, clic vers la
fiche, pan / zoom, pulse des `bus.message`, positions memorisees.

### Lot 6 - Reglages
Hub a 7 tuiles ; surfaces derivees du design system (D2) : creation d'agent (fil Decrire /
Rediger / Relire avec l'intendant), canaux (creation, appairage, assistant, approbateurs),
rituels et automatisations, intendance / import de projet (journal en direct), actions machine
(poste-journal), regles permanentes ; reglages de regie (theme, version servie). Vue mobile :
surface conservee telle quelle sous les tokens (D5).

CORRECTION DU 15/09 (cadrage du lot). Trois elements de cette liste ne correspondent pas au code :
- "regles permanentes" : surface retiree le 04/09 (§3), pas de tuile ;
- "assistant" (canaux) : l'assistant separe a ete fondu dans la surface Canaux le 28/08 (0 occurrence
  dans `ChannelsPanel.tsx` le 15/09) ;
- "version servie" : le bureau ne la recoit par aucun verbe ni evenement (`supervisor.ready` porte
  `{workspace, pid}`, `agentHost.ts` l.716 ; seul le serveur mobile la recoit, `supervisor.mjs`
  l.1609). Matteo a tranche le 15/09 a 17h40 : pas de micro-lot moteur. La tuile Regie porte le theme
  seul, et la version servie est un manque moteur nomme au BACKLOG.
Decoupe en 5 sous-PR, un deploiement chacune : 6a hub, 6b creation d'agent, 6c canaux, 6d
automatisations et actions machine, 6e intendance, vue mobile et regression complete.

### Lot 7 - Familles et filet
Famille des etats degrades (moteur non demarre, connexion, agent arrete avec decision en attente,
canal coupe en bandeau, limite d'usage atteinte, premier lancement) ; finitions ; reduced-motion
et fenetre cachee verifies sur toutes les surfaces ; reparation du harnais visuel et regeneration
des references au pixel sur le nouveau front (D8).

## 5. Preuves, par lot

1. `verify:berlioz` vert : aucune surface injoignable, zero erreur console (le vecteur qui doit
   rester vert pendant toute la refonte).
2. Les vecteurs de la surface refaite passent par ses portes inchangees ; un vecteur qui ne peut
   plus atteindre sa porte est un defaut du lot, pas du vecteur.
3. Inventaire des gestes avant / apres de la surface (D7) dans la PR : chaque geste de la surface
   actuelle est retrouve ou nomme comme retire avec sa decision.
4. Captures avant / apres pour lecture (jeu `verify:berlioz:avant` / apres), sans assertion au
   pixel jusqu'au lot 7.
5. Recette en live par Matteo, sur l'application deployee (le headless vert n'est pas le live OK :
   lecon du 10/09).
6. Falsification : chaque garantie nouvelle (rideau qui sait echouer, non-mesure distinct de zero,
   commit distinct d'ecriture) a son levier `uiSabotage` ou `ROSTER_SABOTAGE` et rougit dessous.
7. Deploiement par `/deploy-berlioz` juste apres le merge, jamais consolide.
8. **Allegement decide par Matteo le 11/09 (12h41), a partir du lot 2** : quand un lot est decoupe en
   sous-PR, chaque sous-PR ne rejoue que les vecteurs du lot + `verify:berlioz` (aucune surface
   injoignable, zero erreur console) + `test:unit` ; la regression COMPLETE (tous les `verify:*`,
   falsifications comprises) tourne une fois par lot, a sa derniere PR, avant deploiement. Mesure qui
   a fonde la decision : 30 a 40 min de suites par sous-PR sur une heure de cycle, lots 1a a 1c.

## 6. Hors chantier, nomme

Mobile (D5). Bug tilde RidKod (`aggregate.mjs:689`, une ligne, hors lot). PR #178 (docs du
chantier precedent, a passer avec le lot 0). Sweep des vecteurs de verification morts (P0 du
carry-over du 10/09, chantier separe). Dette de regression visuelle anterieure (6 rouges, decor a
0 asset) : absorbee au lot 7 par la regeneration.

## 7. References

- Handoff complet : `Berlioz Console Setup-handoff.zip` (racine du depot, non versionne, fichier
  de Matteo). Copie epuree versionnee : `docs/conception/maquette-v7/`.
- Inventaire fonctionnel de la maquette : `docs/conception/maquette-v7/INVENTAIRE.md`.
- Analyse de juillet et prompts : `docs/conception/ANALYSE-Regie-vs-Roster.md`,
  `docs/conception/PROMPTS-CLAUDE-DESIGN.md` (regles produit reconduites, choix visuels remplaces).
- Decisions d'interface du 26/07 : `docs/conception/BACKLOG-Berlioz.md` section 9.
- Vault : `01-Projets/Actifs/Berlioz-Spec-Refonte-Front-V7-2026-09-10`, ADR du 10/09.
