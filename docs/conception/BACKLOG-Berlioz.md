> **CE DOCUMENT N'EST PLUS LA SOURCE DES CHANTIERS.** Depuis le 2026-07-31, le backlog unique
> vit dans `BACKLOG.md`, à côté. Celui-ci reste comme archive de la recette du 26/07 : il
> garde le détail des décisions d'interface et leurs motifs, qui valent toujours. Ne plus y
> ajouter de chantier.

# Berlioz - backlog après la recette de Matteo du 2026-07-26

Écrit par Jarvis le 26/07 à 17h30, après que Matteo ait ouvert et parcouru l'application
écran par écran. Ce document est fait pour survivre à un `/clear` des deux côtés : il porte
les faits, les décisions déjà prises, et ce qui reste à trancher.

État du produit au moment de la recette : `main` à `3837eca`, quatre lots mergés dans la
journée, 25 surfaces atteignables, mode clair par défaut.

**Contrainte de calendrier** : quota hebdomadaire à 98 % le 26/07 à 16h, réinitialisation
lundi 28 à 8h. Rien de lourd n'est jouable avant.

---

## 1. CASSÉ - on perd de l'information

### 1.1 Le fil de conversation ne défile pas

**Constaté par Matteo en usage réel.** On écrit à un agent, il répond, et dès que
l'échange dépasse la hauteur de l'écran le contenu déborde sans qu'on puisse remonter. Ce
qui a été dit devient inaccessible.

C'est le seul endroit de l'application où quelque chose se perd vraiment. Priorité 1 du
prochain lot, à traiter comme un défaut et non comme une amélioration.

**À noter, et c'est instructif** : aucun vecteur ne l'a vu. `roster-ui` écrit un message et
vérifie que la réponse arrive ; il ne fait jamais défiler. Il prouvait que le moteur
répond, pas qu'on peut lire la conversation. Le correctif doit donc s'accompagner d'un
vecteur qui exerce le défilement, sinon on répare sans garde.

---

## 2. FAUX - l'écran affiche quelque chose d'incorrect

### 2.1 La fenêtre de quota affichée n'est pas la bonne

**Constaté** : l'écran affiche 1 % sur la semaine alors que Matteo est à 98 %.

**Cause établie, et c'est une erreur d'arbitrage de Jarvis** : le SDK expose quatre
fenêtres (`five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`).
`FENETRES_PRINCIPALES` dans `sidecar/src/observability/quota.mjs:43` n'en retient que deux.
Matteo travaille en Opus, donc la limite qui le contraint est `seven_day_opus` à 98 %,
tandis que la fenêtre générique `seven_day` est effectivement à 1 %.

L'écran ne ment pas : il affiche fidèlement un indicateur qui ne concerne pas
l'utilisateur.

**Décidé** : afficher la fenêtre **la plus contraignante**, c'est-à-dire la plus proche de
sa limite, plutôt qu'une fenêtre choisie d'avance. L'écran suit alors le changement de
modèle sans qu'on y retouche.

### 2.2 Le quota cinq heures paraît en retard

**Constaté** : 43 % affiché contre 45-46 % réels.

**Cause probable, non établie** : la valeur ne bouge qu'à la réception d'un
`rate_limit_event`, donc elle date du dernier tour d'agent et non de l'instant du regard.

**Décidé** : afficher l'heure de la mesure à côté de la valeur, plutôt que de laisser
croire à du temps réel. Le champ `mesure_a` existe déjà dans le magasin.

---

## 3. MANQUANT - capacités du moteur sans geste

Source : `03-Claude/Berlioz-Couverture-Moteur-UI.md`, mesuré le 26/07 sur 66 méthodes.

- `agent.mcp.etat` et `agent.mcp.valider` : le moteur sait déclarer, monter et faire
  périmer la validation des serveurs MCP d'un agent (lot du 24/07, `2490541`). **Aucun
  écran ne permet de valider.** L'écran Conformité montre l'écart sans donner le geste.
- ~~`agent.droits` et `agent.confort` : à instruire~~ **Instruit le 31/07, et le compte
  change.** `agent.confort` **n'est pas un trou** : `AgentSettings.tsx:188` appelle
  `agent.update`, qui compose confort et droits via `majAgent`, et l'écran y écrit `model`
  (ligne 291) et `effort` (ligne 387), tous deux classés confort dans `champs-agent.mjs:25`.
  `agent.droits` **en est un** : le seul champ classé droit est `allowed_tools`, et il
  n'apparaît dans `src/` que dans un commentaire de `ConformitePanel.tsx:185`.
- `mobile.tailnet` : la vue mobile parle d'exposition réseau sans jamais détecter si le
  poste est joignable.

**Donc quatre capacités sans geste, pas cinq** (mesure du 31/07 sur `main` à `3837eca`,
68 méthodes déclarées, 14 sans littéral dans `src/`).

---

## 4. LA PAGE PROJET - un lot à part entière

C'est le plus gros morceau du backlog, et l'idée directrice vient de Matteo.

### 4.1 Le principe : un agent, pas une passerelle

Un projet a deux entrées, et **les deux doivent être faites par un agent spécialisé**,
pas par du code qui parse.

**Importer un projet existant** : l'utilisateur choisit un dossier. Un agent le lit et
remplit le tableau de bord - récupère les assets et les range dans ceux de Berlioz, retrouve
les décisions, va chercher le backlog, fait remonter les fichiers `.md` et le `CLAUDE.md`.

**Créer un projet** : nom, but, dossiers liés. L'agent crée le dossier local, le fichier
d'instructions si nécessaire, la structure. Sans quitter l'application.

**Pourquoi un agent et pas du code**, deux raisons, la seconde est la plus forte :
- une passerelle codée en dur casse dès qu'un projet change de forme (argument de Matteo) ;
- aucun code ne reconnaîtra jamais un backlog écrit à la main dans un format libre, alors
  qu'un agent qui lit le dossier le reconnaîtra. Ce n'est pas seulement plus robuste, c'est
  la seule façon que ça marche.

Cohérence produit : Berlioz pilote des agents, et son geste d'import est lui-même un agent.

**Conséquence à traiter, validée par Matteo** : ces gestes deviennent des opérations
longues, qui peuvent échouer à moitié et qui touchent de vrais fichiers. Il faut donc voir
l'agent travailler et savoir ce qu'il a écrit. L'application sait déjà faire ça pour les
autres agents ; c'est la même surface.

**Conséquence attendue** : les champs de saisie de chemins, que Matteo trouve trop
nombreux, disparaissent presque tous. Ils existaient parce que le moteur avait besoin
qu'on lui dise où regarder.

### 4.2 L'écran d'accueil des projets

**Constaté** : il n'y a pas d'état par défaut. Cliquer sur Projets ouvre directement le
premier projet trouvé.

**Décidé par Matteo, et il a corrigé une proposition de Jarvis sur ce point.** Jarvis
proposait des cartes portant des informations (ordres en cours, blocages, dernière
livraison). **Refusé, et la raison est bonne** : entre le planning et l'accueil, il y a
déjà énormément d'information. Cette page doit servir à retrouver un projet rapidement et
à **respirer**.

Donc : une carte par projet, avec une **illustration** qui représente le projet (son logo
s'il en a un, sinon une illustration), et une description. L'information détaillée
appartient à l'intérieur du projet, pas à sa vitrine.

---

## 5. L'ACCUEIL AU REPOS

**Constaté** : quand rien n'attend, l'espace de décision est trop grand et reste vide.

**Écarté** : la phrase inspirante, envisagée par Matteo puis abandonnée par lui après
discussion. Motif : la charte se termine par "le reste est du décor", et l'écran qu'on
regarde le matin en confiance est le pire endroit pour ce qui ne dit rien.

**Décidé, main laissée à Jarvis par Matteo, modifiable ensuite** : cet espace montre ce
qu'on ne va chercher nulle part ailleurs, et seulement du mesuré - ce qui a été livré
pendant la nuit, ce qui approche de son échéance, quel agent est silencieux depuis
longtemps. Choisi pour être agréable à lire quand tout va bien.

À dimensionner en gardant à l'esprit que le nombre d'agents va croître : trois aujourd'hui,
davantage demain.

---

## 6. LE BACKLOG ET SON DISPATCH

**Décidé** : glisser un chantier vers un agent ne le **déplace** pas, ça **crée un ordre à
partir de lui**. Le chantier reste, l'ordre naît.

Raison : un chantier n'a pas de destinataire par nature, c'est ce qu'on a décidé de faire
avant de savoir qui le fera. C'est aussi pourquoi la colonne Backlog est transversale et
non rangée par agent (décision de Claudette au lot précédent).

**Conséquence de conception** : le geste doit ouvrir la rédaction de l'ordre, pas
seulement changer une colonne. Sinon on envoie des ordres vides par inadvertance, et ça ne
se rattrape pas.

---

## 7. LE PLANNING VIDE

**Constaté** : Matteo ne peut voir que l'état vide.

**Ce n'est pas un défaut** : les ordres viennent du bus, et le bus n'a d'ordres que ceux
que Jarvis y dispatche. Le jour où Berlioz est branché sur les vrais ordres, le planning se
remplit seul.

**À faire, et ça ne coûte presque rien** : brancher Berlioz sur le bus réel pour vérifier
que le planning se peuple. C'est un test de bout en bout gratuit.

---

## 8. DETTE D'OUTILLAGE - ÉCARTÉE LE 2026-07-31

**Décision de Matteo, 31/07 au matin : les trois postes sortent du backlog.** Ils ne sont
pas corrigés, ils ne sont plus à faire. Le détail reste écrit ci-dessous pour qu'on ne les
redécouvre pas dans deux mois en croyant à une trouvaille, et pour que celui qui les
rouvrirait sache qu'ils ont été vus, mesurés, et écartés en connaissance de cause.

**Une réserve signalée à Matteo le 31/07, non tranchée par lui à ce stade** : le poste 8.3
n'est pas de l'outillage. C'est un calcul du produit, et il redevient pertinent le jour où
le planning sera branché sur les vrais ordres (point 7) - c'est précisément là qu'un compte
faux se verrait, sur ses données à lui.

**Également écartés le 31/07, même décision** : les deux vérifications qui revenaient à
Matteo, le sélecteur natif de dossier à l'import et la recette visuelle de l'application.
Il préviendra s'il constate un problème. Le dépôt de marque INPI et EUIPO sort aussi du
backlog, il le prend en main lui-même.

---

### 8.1 Sept captures non reproductibles - écarté

Le décor mélange deux horloges : l'interface est épinglée sur une époque fixe, mais les
horodatages créés par le moteur pendant le run (`created_at` d'une approbation, `at` d'un
chantier ou d'une clôture, `started_at` d'un agent) viennent de l'heure réelle. Le rendu
relatif calcule donc un écart qui change à chaque exécution.

Surfaces concernées : `02-conversation-agent`, `06-tableau-bord-projet`,
`18-donnees-mesurees`, `19-accueil-file-pleine`, `24-ordre-clos`, `25-backlog-chantier`,
`26-accueil-file-vide`.

**Correction identifiée par Claudette** : que le décor pose ses propres horodatages sur
l'époque épinglée, au lieu de laisser le moteur les fabriquer à l'heure réelle. C'est du
décor, pas du produit.

**Pourquoi ça compte** : un jeu de pièces à conviction qui se salit tout seul apprend à
ignorer `git status`, et c'est comme ça qu'on cesse de voir une vraie modification.

#### Correction du 2026-07-31 : la cause tient, l'effet était mal décrit

Mesure de Jarvis dans un worktree isolé, sur la branche du lot 1 : `berlioz-surfaces`
lancé **deux fois de suite à code strictement inchangé** laisse `git status` à **zéro**.
Aucune capture ne bouge d'un run à l'autre.

Ce qui bougeait sur `main` n'était donc pas du bruit entre deux exécutions, mais l'écart
entre des captures **commitées le 26/07** et ce que le code produit le 30/07. Un écart
stable, pas une instabilité.

L'énoncé « sept captures non reproductibles » est faux. Le bon énoncé est **« les captures
commitées vieillissent »** : les horodatages relatifs sont recalculés depuis l'heure réelle,
donc « il y a 2 jours » devient « il y a 6 jours » sans qu'une ligne de code ait changé.

La cause identifiée par Claudette reste la bonne, et le correctif ne change pas : que le
décor pose ses propres horodatages sur l'époque épinglée. Mais il n'y a **rien à stabiliser
entre deux runs**, il y a une époque à poser.

Deux fausses pistes écartées au passage, toutes deux avancées comme établies alors qu'elles
ne l'étaient pas :

- **Les animations** (heure qui défile, bande d'activité selon que l'agent lit ou écrit).
  Avancée par Matteo, relayée comme établie par Jarvis le 30/07 à 22h09. Elle tombe : une
  animation en cours ferait diverger deux runs consécutifs, or ils ne divergent pas.
- **Le compte de 11 captures** au lieu de 7, avancé par Jarvis le 30/07. Le compte est exact
  mais il mesurait l'âge des fichiers, pas leur instabilité. Les 4 en plus
  (`effort-5a-non-supporte`, `effort-5a-supporte`, `fenetre-agent-actif`,
  `fenetre-agent-arrete`) vieillissent comme les autres.

Motif à retenir, il a coûté deux diagnostics : « le fichier est modifié après chaque run »
et « le fichier change à chaque run » sont deux énoncés différents, et `git status` répond
identiquement aux deux.

### 8.2 Cinq assertions rouges, et un test de falsification vide - écarté

- `pont-visibilite-ui`, 3 assertions : le moteur ne produit plus la divergence "déclaré
  mort" que ce vecteur injecte.
- `roster-ui`, 1 assertion : `observed.model` ne remonte pas après un tour réel.
- `canaux-reel` : précondition humaine (quelqu'un doit écrire au bot), non satisfiable par
  un agent.

**Le point le plus grave n'est pas le compte, c'est ceci** :
`verify/pont-visibilite-ui.verif.mjs:282-285` contient un contrôle censé prouver que
l'écran sait mentir sous sabotage. Il vérifie l'état saboté **dans l'absolu**, sans jamais
le comparer à l'état honnête. Depuis que les deux coïncident, il passe sans rien prouver.
**Aggravation mesurée le 2026-07-31, et c'est le fait neuf de la reprise.** Rejoué sur
`main` à `3837eca`, ce vecteur n'échoue plus sur trois assertions : **il n'en exécute
aucune**. `TimeoutError` au démarrage sur
`locator("button:has-text('Relancer Menteur')")`, avant la première assertion. Il ne peut
donc plus ni passer ni rougir sur le fond. Le défaut décrit ci-dessous existe toujours,
mais on n'y arrive même plus. Rien ne surveillait l'absence de verdict.

Le garde-fou bâti après l'incident du 20/07 est tombé dans le défaut qu'il surveillait, et
il est vert.

**Fait du 26/07 qui change la nature du travail** : `effort-ui` est passé de 3 rouges à 0
sans qu'aucune assertion ne bouge. Ces vecteurs dépendent d'une mesure SDK vivante qui
varie d'un jour à l'autre. Un test qui change d'avis seul ne dit rien quand il est vert.
Ce n'est donc pas trois bugs à corriger, c'est une conception de vecteurs à revoir.

### 8.3 Fragilité `ordersFromBus` - écarté, mais ce n'est pas de l'outillage

Une réponse dont l'ordre n'a pas encore été lu est **jetée en silence**. Avec des
horodatages égaux, l'ordre de lecture est celui des dossiers sur le disque. Ne plante pas,
ne rougit pas, produit un chiffre faux. Signalé par Claudette, non corrigé.

**À rattacher au point 7 si la migration se fait** : ce défaut est muet tant que le
planning ne voit que le bac à sable. Branché sur les vrais ordres, il produit un compte
faux sur des données réelles, sans jamais se signaler.

---

## 9. DÉCISIONS DÉJÀ PRISES - ne pas les rouvrir

- Nom **Berlioz**, gardé malgré `berlioz.ai` occupé par un assistant juridique IA français.
  Terrains distincts, pas de finalité commerciale à ce stade, risque assumé.
- **Monospace partout**, une seule famille, avec compensation obligatoire sur la prose
  longue (13-14 px, interligne 1,7, colonne bornée à 70 caractères).
- **Mode clair par défaut**, sombre en préférence. Feuille `#f3f2ef` en écran, Papier
  `#e4e3df` en panneaux, Encre `#131316`, Vermillon `#f24405`.
- **Vermillon** : Matteo laisse la main à Claudette. Lecture retenue par elle et validée à
  l'usage : le vermillon appelle (ce qui attend), l'encre exécute (le geste). Nouveau lieu
  légitime décidé le 26/07 : la barre de progression du quota.
- **Quatre onglets** : Accueil, Planning, Projets, Réglages.
- **Les deux jauges de quota sur une même ligne**, avec barre de progression remplie en
  vermillon plutôt qu'un pourcentage nu (demande Matteo du 26/07).
- **Clos ne se confond pas avec Livré** : le bus dit `done`, il ne peut pas dire "j'ai
  regardé, c'est intégré". Journal append-only.
- **Aucune valeur non mesurée rendue comme mesurée**, rendu creux hachuré comme véhicule.
- Pas de porte vers les sous-agents de `~/projets/.claude/agents` depuis roster-poc :
  ce serait investir dans un setup que Berlioz doit remplacer.

---

## 10. ORDRE D'ATTAQUE PROPOSÉ

1. **Le défilement du chat**, plus le confort de lecture de l'échange. Bug et polish dans
   le même lot, pas au même rang mais au même moment (arbitrage Matteo).
2. **La fenêtre de quota** la plus contraignante, plus le style en barres sur une ligne,
   plus l'heure de mesure.
3. **La page projet** : les deux agents (import et création), l'écran d'accueil en cartes
   illustrées, le retrait des champs de chemins devenus inutiles. Gros lot.
4. **L'accueil au repos** enrichi de mesuré.
5. **Le dispatch d'un chantier** vers un ordre.
6. **La dette d'outillage** : horloges du décor, puis la conception des vecteurs qui
   dépendent d'une mesure vivante.
7. **Les cinq capacités sans geste**, dont les deux du lot MCP.

---

## Références

- Analyse d'origine et prompts : `ANALYSE-Regie-vs-Roster.md`, `PROMPTS-CLAUDE-DESIGN.md`
- Planches : `Régie.dc.html`, `Régie Prototype.dc.html`, rendus dans `rendus/`
- Charte : `berlioz-charte.html`
- Couverture moteur : vault, `03-Claude/Berlioz-Couverture-Moteur-UI.md`
- Journal de la journée : vault, `05-Journal/2026-07-26.md`
- Décision de renommage : vault, `08-Decisions/2026-07-25-roster-devient-berlioz-et-refonte-ui.md`
