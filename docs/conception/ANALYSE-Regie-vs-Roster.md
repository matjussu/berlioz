# Berlioz - analyse du front proposé, écarts avec le moteur, prompts pour Claude Design

Auteur : Jarvis. Créé le 2026-07-25, révisé le 2026-07-26 après les arbitrages de Matteo
et deux mesures qui ont corrigé les conclusions initiales.

Objet : confronter la direction visuelle des planches "Régie" (`~/projets/UI-roster/`) au
moteur réellement livré (`~/projets/roster-poc/`, HEAD `e050a1e`), dire ce qui est bon, ce
qui manque, ce qui n'est pas alimentable, et fournir les prompts qui permettent de
produire le design complet sur claude.ai/design.

Le produit s'appelle désormais **Berlioz** (charte de marque livrée le 25/07). "Régie"
reste le nom de travail des planches d'origine, et a été écarté comme nom de produit :
regie.ai existe, même secteur, avec un brevet sur les workflows agentiques.

---

## 0. Ce que j'ai regardé, et comment

Côté design : les 7 planches de `Régie.dc.html` et la planche interactive de
`Régie Prototype.dc.html`, rendues en PNG avec Playwright (chromium, viewport 1600,
sélecteur `[data-screen-label]`) et lues en image. Plus `faces/*.svg` et
`Illustration_Agents/agent-avatar.js`.

Note : le dossier `Capture d'écran/` est vide.

Côté moteur : `README.md`, `docs/SPEC-v0.md`, `CONTRACT.md`, l'inventaire des 59 méthodes
IPC du superviseur, le contrat de données de l'interface (`src/lib/agentHost.ts`), la
couche d'état (`src/hooks/useRoster.ts`), les 21 composants de `src/components/roster/`,
l'agrégation projet (`sidecar/src/projects/aggregate.mjs`), l'observabilité
(`sidecar/src/observability/state.mjs`) et `docs/NON-VERIFIE.md`.

Toutes les affirmations "le moteur ne produit pas X" ci-dessous portent leur référence.
Là où je n'ai pas mesuré, c'est écrit.

---

## 1. Verdict

La direction visuelle est bonne et elle est meilleure que l'actuelle sur le point qui
compte : elle sait ce qu'elle veut faire regarder. Le problème n'est pas le style, il est
de périmètre et d'alimentation. Régie couvre 2 surfaces sur les 13 que l'app expose
aujourd'hui, et un quart des chiffres qu'elle affiche n'a aucun chemin vers une donnée
réelle. Reproduire le visuel à 100 % est facile ; le remplir sans mentir demande quatre
petits lots moteur, dont deux dont la source est déjà établie. C'est la ligne rouge que le
projet tient depuis une semaine : "l'interface ne ment jamais sur l'état réel"
(`useRoster.ts:1-7`).

---

## 2. Ce que Régie réussit

**La hiérarchie de l'accueil.** L'app actuelle ouvre sur une conversation avec un agent.
Régie ouvre sur "qu'est-ce qui est bloqué et attend une décision de moi". C'est le bon
sujet : dans un poste multi-agents, la ressource rare est l'arbitrage humain, pas le chat.
La file triée par ancienneté de blocage, avec le compteur "3/5 agents à l'arrêt" en barre
haute, dit en une seconde ce que le tableau de bord actuel dit en trois blocs.

**Le coût du blocage rendu visible.** "47 min", "3 ordres à l'arrêt", "OR-118 · OR-124 ·
OR-125 débloqués par ce merge" : ça transforme une décision en dette mesurable. C'est
l'idée la plus forte de la planche et elle n'existe pas du tout dans l'app actuelle.

**Les verbes à la place des boutons génériques.** La planche prototype est nettement
supérieure à la planche 3d sur ce point : `MERGER`, `AUTORISER`, `PUBLIER`,
`RETENIR 410 000 €` au lieu de quatre fois `ACCEPTER`. Un bouton qui nomme l'acte réel
empêche l'approbation réflexe. À garder, c'est la bonne version.

**"Merger et ne plus me demander pour ce dépôt"** posé à côté de "Merger", pas caché dans
un réglage. Le moteur sait déjà le faire (`approval.decide` avec `scope: "always"`, plus
`approval.rules` / `approval.revoke`, et l'écran Règles existe) : c'est un des rares
endroits où le design demande une capacité déjà livrée.

**La densité mono.** Elle convient à un poste de pilotage, elle vieillit bien, elle ne
dépend d'aucune police à charger, et elle est honnête : rien n'est joli pour cacher un
vide.

**Les avatars.** `agent-avatar.js` est déterministe (FNV-1a + mulberry32), sans
dépendance, sortie SVG. Il remplace la pastille de couleur actuelle sans coût et il est
portable tel quel. Bonus : il rend les agents identifiables du coin de l'oeil dans une
liste, ce que six pastilles colorées ne font pas.

---

## 3. Ce qui ne va pas, côté adaptation à une application de bureau

**Les planches sont des canevas à taille fixe.** 1440 x 1280 pour l'accueil plein, 1440 x
1100 pour les ordres. Une fenêtre Tauri est redimensionnable et démarre souvent plus
petite. Sur un 13 pouces (1280 x 800 utiles), l'accueil ne tient pas : il manque 480 px de
haut. Rien dans la planche ne dit ce qui se comprime, ce qui défile, ce qui disparaît. À
trancher avant l'implémentation, sinon c'est le développeur qui tranchera au hasard.

**Deux entrées de navigation pour treize surfaces.** Accueil et Planning. Or l'app expose
aujourd'hui, tous atteignables : conversation agent, création d'agent, réglages agent
(modèle, effort, droits), conformité déclaré/réel, projets, canaux, assistant de canal,
règles permanentes, rituels, vue mobile, import de setup, premier lancement. Il n'y a
aucune place pour ça dans la barre de Régie. Ce n'est pas un détail de maquette : la
leçon du 22/07 sur ce projet, c'est qu'un moteur entier sans geste d'interface est un
moteur mort (le connecteur Telegram et les rituels étaient testés et non déclenchables).

**Aucun état dégradé n'est dessiné.** Pas de "moteur non démarré", pas de "connexion en
cours", pas de "canal Telegram coupé", pas de "agent arrêté", pas de "limite d'usage
atteinte", pas de premier lancement sans aucun agent. L'app en a cinq de dessinés et
câblés (`src/components/roster/states.tsx`), plus la bannière canal. Sur ce projet
précisément, ce sont les écrans qui portent la promesse de non-mensonge. Une refonte qui
les oublie les fera réapparaître improvisés.

**La barre haute est chargée.** Deux jauges de quota, un compteur d'agents à l'arrêt, une
horloge, plus le titre et la navigation. Les jauges sont alimentables (section 4), mais
elles ont besoin d'un état "pas encore mesuré" que la planche ne prévoit pas, et
l'indicateur "68 % quota 5 h" apparaît deux fois sur la planche 3d.

**La timeline occupe la moitié basse en permanence.** Six minutes glissantes par agent,
donc un rafraîchissement continu et une zone qui ne se replie jamais. Sur la planche "file
vide" elle prend tout l'écran : quand rien n'attend, l'app ne montre plus que des barres
qui bougent. Comme moniteur d'activité c'est justifié (section 4), mais il lui faut un
second registre au repos (dernières livraisons, prochains rituels, agents silencieux) ou
un mode compact, sinon l'écran le plus fréquent de l'app est aussi le plus vide.

**Un détail de cohérence.** Les deux versions du même écran ne proposent pas la même
action pour la même carte (`ACCEPTER` en 3d, `MERGER` en prototype) : c'est le prototype
qui a raison.

---

## 4. Le vrai sujet : ce que Régie affiche et que le moteur ne sait pas produire

Tableau des données visibles sur les planches, confrontées au contrat réel
(`src/lib/agentHost.ts`, `sidecar/src/**`).

| Donnée affichée | Source dans le moteur | Verdict |
|---|---|---|
| Horloge, nom d'agent, avatar | trivial / `agent.list` / à porter depuis `agent-avatar.js` | disponible |
| "3/5 agents à l'arrêt" | `AgentStatus.status` | disponible |
| File des décisions + ancienneté | `approval.list {status:"pending"}` -> `created_at` | disponible |
| Motif de blocage d'un ordre | enveloppe `order-blocked`, champ `reason` (CONTRACT.md:31) | disponible |
| Jetons et durée par agent | `ObservedState.usage` + `started_at` | disponible |
| "Merger et ne plus me demander" | `approval.decide {scope:"always"}` + `approval.rules` | disponible |
| Temps passé sur un ordre | dérivable de `dispatched_at` / `acked_at` | dérivable |
| "silencieux depuis 3 min" | dérivable du dernier événement reçu | dérivable, à définir |
| **Jauges quota 5 h et semaine** | **la source EXISTE, elle n'est pas captée.** Voir l'encadré ci-dessous. | **à brancher, petit lot** |
| **Timeline d'activité par agent** | les `tool_use` passent déjà dans `chat.stream` avec leur nom (consommés dans `useRoster.ts:234-251`), mais rien n'est persisté : `toolTrace` est vidé à chaque nouveau message et `tooling.tools_used` ne garde que des compteurs. | **à construire, petit lot** |
| **Diff de code dans la carte de décision** | le hub capture `tool`, `command`, `cwd`, `risk`, pas de contenu de diff (`ApprovalEntry`, agentHost.ts:262-287). Récupérable en local via git sur le dépôt de l'ordre. | **dérivable, à spécifier** |
| **"tests 45 passés · 0 échec · 3 min 12"** | **aucune.** Rien dans le moteur ne connaît un run de tests. | **absent** |
| **"OR-118 · OR-124 · OR-125 débloqués par ce merge"** et **"2 en aval"** | **aucune.** `OrderView` n'a aucun champ de dépendance et `CONTRACT.md` n'en définit pas dans le type `order`. | **absent** (c'est la meilleure idée de la maquette, et elle demande un lot moteur) |
| **Progression d'un ordre : "18/45 sessions", "9/14 composants"** | **disponible sans rien construire**, par lecture des appels `TodoWrite`. Voir l'encadré ci-dessous. | **à lire, aucun lot** |
| **Jetons par ordre ("1,28 M consommés sur cet ordre")** | l'usage est mesuré **par agent et par session**, pas par ordre. | **partiel, trompeur en l'état** |
| **Colonnes "Backlog" et "Mergé"** de la matrice | le bus connaît 4 états : `dispatched`, `acked`, `blocked`, `done` (aggregate.mjs:70-100). Pas de backlog, pas de merge. Les PR GitHub sont lues (`ghPullRequests`) mais désactivées par défaut (`withGh = false`). | **partiel** |

Décompte après les deux vérifications du 25/07 : sur les 16 familles d'information
affichées, 7 sont directement disponibles, 3 sont dérivables sans nouveau moteur, 2
demandent un petit lot dont la source est établie, 2 sont partielles, 1 demande une
décision de contrat (dépendances entre ordres) et 1 seule n'a aucun chemin (les résultats
de tests, retirés du design le 25/07).

### Le quota : mesure du 2026-07-25, la source existe

Correction d'une première version de ce document qui concluait "aucune source". C'était
faux, et l'erreur venait de ne pas avoir ouvert les types du SDK.

Mesuré le 25/07 dans `sidecar/node_modules/@anthropic-ai/claude-agent-sdk` version
`0.3.215`, fichier `sdk.d.ts` :

- `SDKRateLimitEvent` (ligne 4181) porte un `rate_limit_info` dont les champs sont
  `status`, `utilization` (pourcentage), `rateLimitType`
  (`five_hour | seven_day | seven_day_opus | seven_day_sonnet | overage`), `resetsAt`,
  plus l'état de dépassement. Cet événement **arrive déjà** jusqu'au moteur : c'est
  `msg.type === "rate_limit_event"` dans `observability/state.mjs:295-299`, qui en jette
  tout le contenu pour ne pousser qu'un drapeau `"rate-limit"` dans les issues de santé.
- Il existe aussi une méthode de contrôle rendant les quatre fenêtres d'un coup
  (`rate_limits.five_hour.utilization`, `resets_at`, etc., ligne 3168), mais elle est
  nommée `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET` et documentée comme
  instable. À ne pas mettre en dépendance ; utilisable au mieux comme amorçage, jamais
  comme source unique.

Le lot est donc petit : propager `rate_limit_info` depuis `agent-child`, l'exposer dans
la vue publique de l'observabilité, l'afficher. Trois contraintes qui doivent apparaître
dans le dessin :

1. L'événement n'est émis **que quand l'information change**. Au démarrage, avant tout
   tour, il n'y a rien. La jauge a besoin d'un rendu "pas encore mesuré" distinct de 0 %.
2. `rate_limits_available` est faux hors abonnement claude.ai (clé API, Bedrock, Vertex).
   L'écran doit savoir dire "sans objet".
3. Le quota est celui de l'abonnement, donc **partagé par tous les agents**. C'est un
   indicateur global de barre haute, jamais une valeur par agent. Et il informe pour que
   l'humain arbitre : aucun code ne doit lire ce chiffre pour brider un agent de lui-même
   (`observability/state.mjs:5-11` documente déjà cet arbitrage, après l'incident du 20/07
   où un agent avait vu "77 %" sans base de comparaison).

### La timeline : moniteur d'activité, pas chronomètre

Intention précisée par Matteo le 25/07 : le but n'est pas de mesurer du temps, mais de
voir d'un coup d'oeil quel agent tourne, depuis quand, et ce qu'il fait. Trait vers le
haut = l'agent écrit, trait vers le bas = l'agent lit.

C'est faisable et ce n'est pas cher : les blocs `tool_use` arrivent déjà nommés dans le
flux. Il faut une table de classement lecture/écriture et un journal horodaté sur disque
(sans persistance, un rechargement de fenêtre efface l'historique et la barre repart vide).

Deux pièges à traiter dès le dessin, pas après :

- **La délégation.** Quand un agent lance un sous-agent, les outils du sous-agent ne
  remontent pas un par un : le moteur ne voit qu'un compteur de sous-agents actifs
  (`ObservedState.subagents`). La barre serait donc plate pendant qu'un agent travaille à
  plein régime, et une barre plate signifie "arrêté" dans le langage visuel de Régie.
  Il faut un troisième motif, distinct de lit et d'écrit, pour "délègue". Sans lui, on
  refabrique exactement le faux vert que le projet traque depuis une semaine.
- **Bash.** `ls` est une lecture, `rm -rf` une écriture, et c'est le même outil.
  Classement par le verbe de la commande, avec écriture par défaut quand c'est incertain :
  se tromper vers "il écrit" est le sens prudent.

### La progression d'un ordre : mesure du 2026-07-25, elle est déjà là

Seconde correction d'une première version qui concluait "absent, suppose que l'agent
publie son avancement". Intuition de Matteo le 25/07 : les agents découpent spontanément
leur tâche en sous-points, et c'est ce découpage qu'il veut afficher. Elle est juste, et
la donnée circule déjà.

Mesuré le 25/07 dans le SDK `0.3.215` :

- `TodoWriteInput` (`sdk-tools.d.ts:813`) porte `todos[]`, chaque entrée ayant `content`,
  `status` (`pending | in_progress | completed`) et `activeForm`, la formulation en cours
  d'action rédigée par l'agent lui-même.
- Ces appels arrivent intacts jusqu'au moteur : `agent-child.mjs:570` fait un passe-plat
  du message SDK complet (`process.send({type:"stream", payload: msg})`). Le sous-ensemble
  déclaré dans `StreamPayload` (agentHost.ts:299-322) est ce que l'UI consomme
  aujourd'hui, pas ce qui transite.

Donc : aucune convention à imposer aux agents, aucun nouveau type d'enveloppe, aucun lot
de transport. C'est de la lecture. Et le gain dépasse le compteur : `activeForm` du todo
`in_progress` donne le libellé de l'étape courante, en français, écrit par l'agent. La
ligne d'un agent peut afficher "Câblage du connecteur, étape 4 sur 9" au lieu de
"en cours".

Trois limites à porter dans le dessin :

1. `TodoWrite` n'est pas obligatoire. Un agent peut travailler sans jamais en appeler :
   la progression est donc présente ou absente, jamais `0/0`. État "non mesuré" requis.
2. La liste est **réécrite en entier** à chaque appel. Le total peut passer de 7 à 9 en
   cours de route, donc une barre de progression peut **reculer**. Le dessin doit encaisser
   ça sans avoir l'air cassé.
3. Les sous-agents tiennent leur propre plan, invisible depuis le parent. Même angle mort
   que le moniteur d'activité.

### Le reste

- Le graphe de dépendances entre ordres ("débloqués par ce merge") vaut le coup d'être
  construit : c'est ce qui donne son sens à toute la colonne de gauche. Techniquement
  c'est un champ `depends_on: [order_id]` dans le payload `order` du CONTRACT, plus le
  calcul de fermeture transitive dans `aggregate.mjs`. Lot petit, valeur haute. C'est
  désormais le SEUL lot de contrat qui reste.
- Les résultats de tests dans la carte de décision restent le seul élément sans aucun
  chemin : rien dans Roster ne lance ni n'observe une suite de tests aujourd'hui.
  Décision Matteo du 25/07 : retirés, remplacés par le bloc "pourquoi maintenant"
  (prompt 5).

---

## 5. Les surfaces de Roster que Régie ne couvre pas

À dessiner, ou à assumer comme volontairement absentes :

1. **Conversation avec un agent** (streaming, historique, trace d'outils, composer). C'est
   le coeur de l'app actuelle et la seule façon de parler à un agent depuis le poste.
2. **Création d'un agent** (`AgentSetup`, 358 lignes) et **premier lancement** sans aucun
   agent.
3. **Réglages d'un agent** : modèle, niveau d'effort (avec la nuance configuré vs
   appliqué), droits, branchement MCP par agent.
4. **Conformité déclaré vs réel** : 5 dimensions, 4 verdicts possibles dont "non mesuré"
   qui ne doit jamais être rendu en vert. C'est la fonctionnalité la plus originale du
   produit et elle n'a aucune place dans Régie.
5. **Tableau de bord projet** : vision, chantiers, décisions, assets produits, activité
   des dépôts git, ordres non classés.
6. **Canaux** Telegram et Discord : liste, état, assistant de création, appairage,
   approbateurs.
7. **Vue mobile** : appairage par code, exposition tailnet, droit d'agir accordé ou retiré.
8. **Rituels** : brief et digest, programmés ou à la demande.
9. **Règles permanentes** : ce qui a été autorisé pour toujours, et comment le reprendre.
10. **Import d'un setup Claude Code existant** : scan, choix, mode copie, garantie de
    non-modification de la source.
11. **États dégradés** (cf. section 3).

Régie n'est donc pas une refonte de l'application : c'est une refonte de l'accueil et du
suivi des ordres. C'est très bien, à condition de le dire, parce que le reste doit
cohabiter avec, dans le même langage visuel.

**Direction retenue par Matteo le 25/07** pour combler ce périmètre : la barre haute
accueille d'autres onglets (elle n'est pas figée à deux), et le clic sur un agent ouvre un
panneau qui glisse de la droite vers la gauche en prenant une large part de la fenêtre,
portant le chat et, derrière, les réglages de cet agent. Les questions ouvertes sur ce
parti sont listées en section 9.

---

## 6. Reproductible à 100 % ?

**Visuellement, oui, sans réserve technique.** Les planches n'utilisent que : du HTML et
du CSS statique, la pile monospace du système, des bordures 1 px, des à-plats, aucune
image raster, aucune police à charger, aucun effet composite, aucun dégradé. Les avatars
sont des SVG générés localement. Il n'y a rien là-dedans qu'un React + Tailwind v4 ne
reproduise au pixel.

Ce qu'il faut faire pour l'obtenir, concrètement :

- Remplacer la palette dans `src/index.css`. Les tokens sont déjà centralisés
  (`--color-rk-*`) et les composants n'utilisent aucun hex en dur : c'est un
  remplacement de valeurs, pas une réécriture. Palette Berlioz : Encre `#131316`,
  Papier `#e4e3df`, Feuille `#f3f2ef`, Vermillon `#f24405`.
- Passer le rayon de bordure à 0 partout, et répartir les deux familles typographiques
  selon la règle de la charte (humaniste pour ce qui s'adresse à une personne, monospace
  pour ce que la machine rapporte). L'app est aujourd'hui en Inter partout, donc ce n'est
  pas un remplacement mais un tri, fichier par fichier.
- **Inverser le thème par défaut** : l'application est actuellement sombre uniquement,
  Berlioz est clair par défaut avec le sombre en préférence. Le travail réel est là :
  les tokens existent, mais aucun composant n'a jamais été vu en clair.

**Fonctionnellement, non, pas en l'état**, mais l'écart est plus court qu'il n'y paraît :
deux familles de données demandent un petit lot dont la source est déjà établie (quota,
timeline), deux demandent une décision de contrat (dépendances entre ordres, progression),
et une seule n'a aucun chemin (les résultats de tests). Ce sont ces lots qui décident du
calendrier, pas le CSS.

---

## 7. Suite proposée

**Lot A - visuel, sans nouveau moteur.** Repalettiser l'app existante dans le langage
Régie (tokens, mono, rayon 0, avatars déterministes). Aucun écran nouveau, aucune donnée
nouvelle. On voit tout de suite si la direction tient sur les 13 surfaces réelles, y
compris les moches. C'est aussi le meilleur test de la maquette.

**Lot B - accueil décisionnel, avec les données qui existent déjà.** La file des
décisions, les verbes contextuels, "ne plus me demander", le registre des agents avec
jetons et durée. Sans le diff, sans les tests, sans la progression. Ça reste un très bon
écran, et il ne ment pas.

**Lot C - les quatre lots moteur**, par rapport valeur sur coût décroissant :

1. **Quota** (source établie, cf. section 4) : propager `rate_limit_info` depuis
   `agent-child`, l'exposer, l'afficher. Le plus petit des quatre, et il débloque
   l'élément le plus visible de la barre haute.
2. **Journal d'activité horodaté** : persistance des `tool_use` avec classement
   lecture / écriture / délégation. Débloque la timeline, qui est la moitié de l'accueil.
3. **Dépendances entre ordres** : champ `depends_on` au CONTRACT plus fermeture
   transitive. Débloque "3 ordres à l'arrêt derrière celui-ci", qui est l'argument
   central de l'écran.
4. **Lecture des plans d'agent** pour la progression d'ordre. Techniquement le plus petit
   des quatre (aucun transport à modifier, aucune convention à imposer), mais il vient
   après parce qu'il enrichit un écran plutôt qu'il n'en débloque un.

Chacun est un lot séparé, avec sa mesure et son test de falsification, selon la règle
maison : une garantie doit savoir échouer.

---

## 8. Les prompts à donner à claude.ai/design

Sept prompts, à jouer dans l'ordre, chacun dans sa propre conversation Design. Le prompt 0
est le brief commun : il se colle en tête de chaque conversation, sinon Design réinvente
le système à chaque fois.

Les passages entre crochets `[...]` attendent une décision de Matteo (section 9). Tant
qu'ils ne sont pas remplis, Design comblera le vide par un défaut générique.

---

### Prompt 0 - Brief commun, à coller en tête de CHAQUE conversation

> Je conçois l'interface de **Berlioz**, une application de bureau locale qui pilote une
> équipe d'agents IA autonomes. Un seul utilisateur, qui supervise de 3 à 8 agents
> travaillant en parallèle sur ses projets. Usage quotidien, plusieurs heures par jour,
> sur un poste de travail. Joins la charte de marque Berlioz à la conversation.
>
> Ce que fait le produit, en une phrase : il répond en silence à deux questions, et il y
> répond en permanence. Qu'est-ce qui attend ma décision. Où en sont mes agents. Le reste
> est du décor.
>
> Le système visuel est FIXÉ par la charte, ne le redéfinis pas :
>
> - **Une seule famille typographique : la pile monospace système**
>   (`ui-monospace, SFMono-Regular, Menlo, Consolas`). Aucune autre, aucune police à
>   charger. C'est un parti pris d'identité assumé. La hiérarchie se fait par la taille,
>   la graisse, l'interlettrage et la casse, jamais par un changement de famille.
>   **Contrepartie obligatoire** : partout où il y a de la prose longue lue par un humain
>   (fil de conversation avec un agent, message d'erreur verbatim du moteur, texte
>   explicatif), il faut compenser la fatigue du monospace : taille 13 à 14 px au lieu de
>   12, interligne 1,7, et surtout largeur de colonne bloquée autour de 70 caractères.
>   Ne jamais laisser un paragraphe courir sur toute la largeur de la fenêtre.
> - **Fond clair : Feuille `#f3f2ef` en fond d'écran, Papier `#e4e3df` pour les panneaux
>   et les surfaces surélevées.** Texte Encre `#131316`. Pas de dégradé, pas d'ombre,
>   pas de relief, aucun angle arrondi. Bordures 1 px.
> - **Le mode clair est le mode par défaut.** Le mode sombre est une préférence, activable
>   dans les réglages : il inverse Encre et Papier, il n'introduit aucune couleur nouvelle.
> - **Le vermillon `#f24405` marque ce sur quoi l'utilisateur peut ou doit agir.**
>   C'est le seul critère, et il se teste en une question devant chaque élément : est-ce
>   que je peux faire quelque chose avec.
>   Oui, donc vermillon : boutons d'action, compteur de décisions en attente, motif d'un
>   blocage, valeur qui a rompu, jauge qui approche de sa limite.
>   Non, donc pas de vermillon : "silencieux depuis 3 minutes", "en pause", jetons
>   consommés, durées, tout ce qui est informatif et passif.
>   Le vermillon n'entre jamais dans la marque Berlioz, dans aucun contexte.
> - Libellés d'interface : majuscules, `letter-spacing` entre .14em et .24em, tailles 9 à
>   11 px. Chiffres toujours en `tabular-nums`.
> - Aucune icône dessinée, aucun pictogramme. Les seules images sont des avatars
>   géométriques carrés générés algorithmiquement, un par agent. La marque Berlioz partage
>   leur grammaire mais reste achromatique : elle n'est jamais attribuée à un agent.
>
> Règles de conception non négociables :
>
> 1. **L'interface ne ment jamais.** Toute donnée affichée vient d'une mesure réelle.
>    Quand une valeur n'a pas encore été mesurée, il faut un rendu "non mesuré" explicite,
>    visuellement DISTINCT de zéro et distinct d'un état sain. Dessine ce rendu une fois,
>    comme un élément du système, pas comme un cas particulier de chaque écran.
> 2. **Tout geste a une porte visible.** Aucune fonction accessible uniquement par
>    raccourci clavier. Les raccourcis sont un accélérateur, jamais le seul chemin.
> 3. **Fenêtre redimensionnable, de 1024 x 700 à 2560 de large.** Pour chaque écran, dis
>    explicitement ce qui défile, ce qui se comprime, ce qui passe au second rang. La
>    densité doit rester lisible à 1440 sans zoom.
> 4. Français partout. Aucun emoji. Aucun tiret cadratin ni demi-cadratin : tiret simple,
>    deux-points ou virgule.
>
> Les écrans déjà validés sont : un accueil qui liste les décisions en attente avec le
> coût de chaque blocage, et un planning en matrice agents par états d'avancement.
> Ce que je te demande maintenant s'ajoute à ce système, dans le même langage.

---

### Prompt 1 - Coquille et navigation

> Dessine la coquille de l'application et sa navigation.
>
> L'application expose treize surfaces : accueil décisionnel, planning des ordres,
> conversation avec un agent, réglages d'un agent, écran de conformité d'un agent,
> création d'un agent, tableau de bord d'un projet, canaux de messagerie, vue mobile,
> rituels programmés, règles d'autorisation permanentes, import d'une configuration
> existante, et premier lancement.
>
> La barre haute porte : la marque et le logotype Berlioz, les onglets de navigation, deux
> jauges d'utilisation de quota, un compteur d'agents à l'arrêt, une horloge.
>
> Quatre onglets, et pas un de plus : **Accueil**, **Planning**, **Projets**, **Réglages**.
> Réglages est un écran unique à sections qui absorbe tout ce qui est rare mais
> indispensable : canaux de messagerie, rituels programmés, règles d'autorisation, vue
> mobile, import de configuration, création d'agent.
>
> Livre :
> 1. La barre haute définitive, avec le placement de la marque et du logotype selon les
>    verrouillages de la charte (l'espace qui les sépare vaut la moitié du côté de la
>    marque, jamais moins).
> 2. Les quatre onglets, avec leur état actif, inactif, et porteur d'un compteur
>    d'attente.
> 3. Les deux jauges de quota dans TROIS états : mesurée à 41 %, mesurée à 92 %
>    (approche de la limite), et **pas encore mesurée** (l'application vient de démarrer,
>    aucune mesure n'est encore arrivée). Ce troisième état est le plus important : il ne
>    doit pas ressembler à 0 %. Rappel : ces jauges informent pour que j'arbitre, elles
>    ne déclenchent aucune limitation automatique.
> 4. La barre haute à 1024, 1440 et 2560 de large : dis ce qui disparaît en premier.
> 5. L'équivalent bureau de l'inversion de favicone décrite dans la charte : comment
>    l'icône de l'application dans le dock signale qu'une décision attend, sans couleur.

---

### Prompt 2 - Le panneau agent

> Quand on clique sur un agent dans le registre de l'accueil, un panneau glisse depuis la
> droite et occupe la majeure partie de la fenêtre. **Il ne couvre pas tout** : la colonne
> de gauche reste visible, réduite à sa forme minimale, c'est-à-dire l'avatar de chaque
> agent et un indicateur de son activité. Je dois pouvoir continuer à voir qui tourne et
> passer d'un agent à l'autre sans fermer le panneau.
>
> Ce panneau porte la relation avec UN agent. Deux niveaux :
>
> - **La conversation, en direct.** C'est le même fil que celui que j'ai avec cet agent
>   depuis mon téléphone : ce que j'écris ici arrive là-bas et réciproquement. Fil de
>   messages, réponse en cours de génération (le texte s'écrit), et la trace des outils
>   réellement appelés pendant le tour, dans l'ordre, chacun en cours ou terminé. Champ de
>   saisie en bas. Barre d'état fine juste au-dessus, portant : remplissage du contexte,
>   outil courant, nombre de sous-agents actifs, état du canal de messagerie, modèle
>   utilisé. Chacune de ces cinq valeurs peut être "non mesurée".
> - **Les réglages de l'agent**, accessibles depuis la conversation, qui montrent tout le
>   détail de cet agent :
>   - identité (nom, rôle, avatar, dossier de travail),
>   - modèle et niveau de réflexion, avec côte à côte ce qui est **configuré** et ce qui
>     est réellement **appliqué**. Les deux peuvent différer sans que je sois averti, et
>     c'est précisément ce que l'écran doit rendre visible,
>   - droits d'action et serveurs externes branchés,
>   - **conformité** : cinq dimensions (modèle, niveau de réflexion, serveurs externes,
>     outils, extensions), chacune portant un verdict parmi quatre : conforme, divergence,
>     non mesuré, valeur par défaut. Une divergence porte un détail, soit une phrase, soit
>     une liste d'éléments fautifs. **"Non mesuré" ne doit jamais ressembler à
>     "conforme".** C'est la partie la plus singulière du produit, elle mérite une forme
>     propre et pas un tableau générique.
>
> Livre : la conversation dans ses trois états (agent qui répond, agent au repos, agent
> arrêté), l'écran de réglages, la colonne de gauche en forme réduite, l'animation
> d'entrée du panneau (décris-la), le geste de fermeture, et le comportement à 1024 de
> large où la colonne réduite et le panneau ne peuvent plus cohabiter.

---

### Prompt 3 - La famille des états dégradés

> Dessine six écrans qui doivent former une famille visuellement cohérente. Ce sont les
> écrans qui portent la promesse de l'application : quand quelque chose ne va pas, elle le
> dit précisément au lieu de faire tourner une roue.
>
> 1. **Le moteur local n'a pas démarré.** Il donne une raison exacte, en texte, de longueur
>    variable (de 40 à 300 caractères), qui doit être affichée telle quelle sans être
>    reformulée. Plus une action de sortie.
> 2. **Connexion au moteur en cours.** Attente légitime, quelques secondes.
> 3. **Un agent est arrêté.** Sa mémoire et sa conversation sont conservées. Bouton pour
>    le relancer. Cas particulier à traiter : une décision l'attend, mais elle ne peut pas
>    être tranchée tant qu'il est arrêté. Il faut le dire, pas le taire.
> 4. **Le canal de messagerie d'un agent est coupé.** Bandeau, pas écran plein : le reste
>    doit rester utilisable. Motif de la coupure, bouton de reconnexion.
> 5. **La limite d'usage du compte est atteinte.** Le message de l'utilisateur est gardé
>    et sera traité à la reprise. L'heure de reprise n'est affichée QUE si elle a été
>    mesurée, jamais inventée.
> 6. **Premier lancement, aucun agent n'existe.** Deux chemins : créer un agent, ou
>    importer une configuration existante.
>
> Contrainte de famille : ces six écrans doivent se reconnaître entre eux au premier coup
> d'oeil, et ne jamais être confondus avec un écran sain.

---

### Prompt 4 - L'accueil au repos et le moniteur d'activité

> Deux sujets liés.
>
> **A. L'accueil quand rien n'attend.** La moitié haute de l'accueil est occupée par la
> décision en tête de file. Quand aucune décision n'attend, cette moitié est vide et
> l'écran ne montre plus que le registre des agents. C'est l'état le plus fréquent de la
> journée et c'est aujourd'hui le plus pauvre. Propose ce que cette zone montre alors :
> dernières livraisons des agents, prochains rituels programmés, agents silencieux depuis
> longtemps, ordres proches de leur échéance. Choisis et justifie.
>
> **B. Le moniteur d'activité, par agent.** C'est la bande horizontale à droite du nom de
> chaque agent. Son but n'est PAS de mesurer du temps : c'est de voir d'un coup d'oeil
> quel agent tourne, depuis quand, et ce qu'il fait. Grammaire à respecter :
>
> - trait vers le HAUT = l'agent écrit (il modifie des fichiers, exécute des commandes)
> - trait vers le BAS = l'agent lit (il consulte des fichiers, cherche, explore)
> - **troisième motif à inventer** = l'agent a délégué à un sous-agent. Pendant ce temps
>   le détail de l'activité n'est pas observable, seulement le fait qu'il y a délégation
>   et combien. C'est le cas critique : une bande plate signifierait "arrêté" alors que
>   l'agent travaille à plein régime. Ce motif doit dire "il se passe quelque chose que je
>   ne peux pas détailler", et surtout pas "rien ne se passe".
> - bande vide et grise = l'agent est réellement à l'arrêt.
>
> Livre la bande dans cinq cas : agent qui lit beaucoup, agent qui écrit beaucoup, agent
> qui délègue, agent qui vient de s'arrêter net (activité puis plus rien), agent à l'arrêt
> depuis le début. Plus une version compacte pour quand l'écran manque de hauteur.
>
> **C. La ligne d'état d'un agent.** À gauche de la bande, sous le nom de l'agent, une
> ligne dit où il en est. Elle est alimentée par le plan que l'agent tient lui-même :
> l'étape en cours, rédigée par lui en français, et sa position dans le plan. Par exemple
> "Câblage du connecteur, étape 4 sur 9".
>
> Trois cas à dessiner, et le troisième est obligatoire :
> - l'agent tient un plan : libellé de l'étape courante et position,
> - l'agent tient un plan qui vient de s'allonger : le total est passé de 7 à 9 étapes en
>   cours de route, donc **la progression a reculé**. Ça n'est pas une anomalie, c'est le
>   travail réel. Le dessin ne doit pas donner l'impression d'un bug,
> - l'agent ne tient aucun plan : il travaille quand même. Rendu "non mesuré", surtout
>   pas "0 sur 0" ni une barre vide qui ressemblerait à zéro avancement.

---

### Prompt 5 - La carte de décision, toutes ses variantes

> L'accueil affiche la décision en tête de file en grand. Une décision, c'est une action
> qu'un agent veut faire et qui exige mon accord : sa session est réellement suspendue
> tant que je n'ai pas tranché.
>
> Le bouton principal doit toujours nommer l'acte réel, jamais dire "Accepter" :
> Merger, Autoriser, Publier, Installer, Supprimer, Envoyer, Retenir tel montant.
> À côté, deux gestes : "faire, et ne plus me demander pour ce dépôt" (une autorisation
> permanente que je pourrai reprendre ailleurs), et "demander des modifications".
>
> Chaque décision porte : l'agent qui la demande et son avatar, la phrase en langage
> naturel qui dit ce qu'il veut faire, depuis combien de temps il est bloqué, et le nombre
> d'autres ordres qui sont eux-mêmes à l'arrêt derrière celui-ci.
>
> Le bloc central de la carte répond à une seule question, la vraie : **pourquoi il me
> demande ça, maintenant.** Il porte, par ordre d'importance :
>
> - la commande exacte qu'il exécutera et dans quel dossier. C'est le fait qui engage,
>   il occupe la place principale,
> - l'étape de son plan en cours et sa position,
> - les quatre à six derniers outils qu'il a appelés avant de buter, avec leur cible.
>   C'est ce qui fait comprendre la demande en deux secondes,
> - le niveau de risque, et en une ligne pourquoi il est à ce niveau,
> - s'il existe déjà une autorisation permanente proche de celle-ci, pour que je voie que
>   j'ai déjà tranché un cas voisin,
> - dans combien de temps la demande expire, et si elle a bien été relayée sur mon
>   téléphone (le relais peut avoir échoué : il faut pouvoir le dire).
>
> Ne mets aucun résultat de tests : cette donnée n'existe pas dans le produit.
>
> Dessine six variantes qui ne portent pas la même charge :
> 1. Fusion de code sur une branche protégée, risque élevé, trois ordres bloqués derrière.
> 2. Installation d'une dépendance externe, risque moyen, rien derrière.
> 3. Publication d'un contenu à l'extérieur, au nom de l'utilisateur, risque élevé.
> 4. Suppression de fichiers, risque élevé, irréversible.
> 5. Un arbitrage : l'agent a deux options contradictoires et me demande laquelle retenir.
>    Il n'y a donc pas un bouton principal mais deux choix équivalents.
> 6. Une décision qui a expiré sans réponse de ma part.
>
> Option à traiter dans la variante 1 seulement : pour une fusion de code, le contenu des
> modifications est réellement lisible en local. Propose une version de la carte avec un
> extrait de code de quatre à huit lignes, et une version sans. Je choisirai sur pièce.

---

### Prompt 6 - Le planning et la fiche d'un ordre

> Le planning est une matrice : une ligne par agent, une colonne par état d'avancement.
>
> Correction importante par rapport à la planche existante : les états réels sont au
> nombre de quatre, pas cinq. Un ordre est **envoyé** (l'agent ne l'a pas encore accusé),
> **en cours**, **bloqué** (avec un motif écrit par l'agent), ou **livré**. Il n'y a ni
> colonne "backlog" ni colonne "mergé" : redessine la matrice sur quatre colonnes.
>
> Chaque cellule porte une carte d'ordre : identifiant, titre, nature de la tâche, durée
> depuis l'envoi, la progression de l'agent sur cet ordre (étape courante et position dans
> son plan, avec le cas "aucun plan tenu" qui doit se lire comme non mesuré et non comme
> zéro), et pour un ordre bloqué le motif plus le nombre d'ordres à l'arrêt derrière lui.
>
> Ajoute ensuite un écran qui n'existe pas encore : **la fiche complète d'un ordre**,
> ouverte au clic sur une carte. Elle porte le texte intégral de l'ordre, les livrables
> attendus, les contraintes, l'échéance, la chronologie complète (envoyé, accusé, bloqué,
> débloqué, livré, avec les horodatages), le résumé de livraison écrit par l'agent, et les
> ordres qui dépendent de celui-ci.
>
> Traite aussi les cas laids : un agent sans aucun ordre, une colonne entièrement vide, un
> agent qui a vingt ordres livrés (la cellule ne peut pas grandir indéfiniment), et un
> ordre sans projet rattaché.

---

### Prompt 7 - L'écran Réglages et ses sections

> Un écran unique, à sections, qui absorbe tout ce qui est rare mais indispensable. Chaque
> section est un sujet autonome, et l'écran doit rester lisible avec sept sections.
>
> 1. **Projets** : liste, et pour un projet ouvert son tableau de bord (vision, chantiers,
>    décisions prises avec leur justification, livrables produits par les agents, activité
>    des dépôts de code, ordres non rattachés à un projet).
> 2. **Canaux de messagerie** : liste des canaux avec leur état de connexion, assistant de
>    création pas à pas, gestion des personnes autorisées à approuver depuis le téléphone.
> 3. **Vue mobile** : appairage d'un téléphone par code affiché à l'écran, exposition
>    réseau, octroi et retrait du droit d'agir à distance. L'octroi est une décision de
>    sécurité : elle doit peser visuellement.
> 4. **Rituels** : tâches programmées (brief du matin, digest du soir), création,
>    prochaine échéance, exécution immédiate à la demande.
> 5. **Règles permanentes** : la liste de tout ce que j'ai autorisé "pour toujours", par
>    agent et par type d'action, avec le moyen de reprendre chaque autorisation. Écran
>    critique : distribuer des permissions sans pouvoir les retrouver serait pire que de
>    ne pas les offrir.
> 6. **Import d'une configuration existante** : scan du poste, liste de ce qui a été
>    trouvé, choix de ce qu'on importe, et garantie affichée que la source d'origine n'est
>    jamais modifiée.
> 7. **Création d'un agent** : nom, rôle, modèle, dossier de travail, droits initiaux.
>
> Livre la navigation entre sections, puis les sections 3, 5 et 6 en détail (ce sont les
> trois qui portent un enjeu de sécurité), les autres en cadrage.

---

## 9. Décisions

### Tranchées par Matteo le 25/07, intégrées aux prompts

1. **Nom et marque : Berlioz.** Charte complète livrée (nom, marque de la battue à cinq
   temps, logotype, verrouillages, palette, texte de présentation, code de génération).
   Vérification restante côté Matteo : antériorité INPI et EUIPO, classes 9 et 42.
2. **Onglets : Accueil, Planning, Projets, Réglages**, ce dernier absorbant les surfaces
   rares.
3. **Panneau agent** : glisse depuis la droite, laisse la colonne de gauche visible sous
   forme réduite (avatars et indicateur d'activité). Contient la conversation en direct,
   qui est le même fil que celui du téléphone, plus l'accès au détail complet de l'agent.
4. **Mode clair par défaut**, mode sombre en préférence dans les réglages globaux.
5. **Diff et tests dans la carte de décision** : venaient de Claude Design, pas d'une
   intention. Remplacés par le bloc "pourquoi maintenant" (prompt 5). Les tests sont
   retirés définitivement. L'extrait de code reste une option pour la seule variante
   fusion, à choisir sur pièce.
6. **Progression d'ordre** : conservée, et obtenue par lecture des plans que les agents
   tiennent déjà. Aucune contrainte nouvelle imposée aux agents.

### Les trois écarts de charte, tranchés le 25/07 au soir

1. **Typographie : monospace partout.** Aucune humaniste ne convenait à Matteo, et la
   mono porte une identité qu'il veut garder. Décision prise en connaissance du coût :
   la mono fatigue sur la prose longue, et il y en a à trois endroits (fil de
   conversation, message d'erreur verbatim du moteur qui peut atteindre 300 caractères,
   textes explicatifs). La compensation est écrite dans le prompt 0 et n'est pas
   optionnelle : taille 13-14 px, interligne 1,7, largeur de colonne bloquée vers 70
   caractères.

   **Conséquence à traiter côté charte** : la charte Berlioz écrit la règle inverse
   ("composé dans la typographie humaniste du produit, celle réservée à ce qui s'adresse
   à une personne ; le monospace reste pour ce que la machine rapporte"). Ce paragraphe
   doit être corrigé, sinon il reste une règle fausse qui attend d'être citée.

2. **Fond clair : Feuille `#f3f2ef` en écran, Papier `#e4e3df` en panneaux.** `#cfcec9`
   abandonné, ce n'était que le fond du canevas de présentation.

3. **Portée du vermillon : ce sur quoi l'utilisateur peut ou doit agir.** Formulation
   retenue pour rendre la règle applicable et falsifiable, plutôt que "ce qui est
   important", qui aurait fini par tout couvrir. Le silence d'un agent et les valeurs
   passives sortent du vermillon.

Point mineur relevé au passage : la charte traite la signalisation par le titre d'onglet
et l'inversion de la favicone, qui sont des mécanismes web. En application de bureau,
l'équivalent est l'icône du dock et son badge. Même intention, autre support.

### Questions moteur, non bloquantes, avec un défaut proposé

- Classement de `Bash` dans le moniteur d'activité : par verbe de commande, écriture par
  défaut si incertain.
- Nombre de fenêtres de quota affichées : les deux principales (5 h et 7 jours) plutôt que
  les quatre disponibles.
- Lien entre ordres : déclaré à l'émission (`depends_on`) plutôt que déduit après coup.
  C'est le seul lot de contrat qui reste après les mesures du 25/07.
