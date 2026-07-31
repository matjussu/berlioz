# Les décisions - plan d'implémentation

> **Destinataire : Claudette.** Écrit par Jarvis le 31/07/2026 à 17h35, sur demande de Matteo :
> « écris le plan d'implémentation, que Claudette puisse comparer derrière et le passer aux
> chantiers, et elle fera remonter s'il y a des problèmes dessus. »

**Spec de référence** : `Berlioz-Spec-Decisions-2026-07-31` (vault), design validé par Matteo
le 31/07 à 17h19 et complété à 17h23. Entrée de backlog : `BACKLOG.md` 4.0.

## Une adaptation que je déclare plutôt que de la cacher

Le gabarit de plan que j'ai suivi demande d'écrire le code de chaque étape, en supposant un
développeur sans contexte du dépôt. **Ce n'est pas la situation, et faire semblant serait une
faute.** Tu connais ce code mieux que moi, et la journée du 31/07 a montré cinq fois qu'une
affirmation de ma part sur ce dépôt est à vérifier avant d'être suivie.

Ce plan dit donc **ce qui doit être vrai** - livrables, frontières, preuves, ordre - et marque
explicitement **ce qui doit être instruit avant d'être codé**. Il ne contient pas de code que je
n'ai pas mesuré. Là où j'ai une hypothèse, elle est écrite comme telle.

**Si un lot te paraît mal découpé ou reposer sur une prémisse fausse, dis-le avant de coder** -
c'est ce que tu as fait trois fois aujourd'hui, et les trois fois tu avais raison.

---

## Objectif

Qu'un agent puisse poser une question d'arbitrage à Matteo, qu'elle lui parvienne toujours,
qu'il y réponde en une ligne depuis son téléphone ou son bureau, et qu'aucune ne se perde ni ne
vieillisse en silence.

## Architecture

Une **décision** est un objet de premier rang du bus, avec son propre identifiant. Le projet et
l'ordre sont des **attributs facultatifs, jamais des clés de rapprochement** - c'est ce qui la
rend impossible à jeter, contrairement à `order-blocked` que `ordersFromBus` abandonne à
`aggregate.mjs:116` quand l'ordre est inconnu.

L'**accueil** est la surface sans filtre : elle porte toutes les décisions, y compris celles
rattachées à rien. Le planning et la page projet filtrent, donc ils peuvent manquer des choses
par construction, et c'est acceptable **parce que l'accueil ne le peut pas**.

## Contraintes globales

Elles s'appliquent à tous les lots.

- **Vocabulaire - À TRANCHER AVANT LE LOT 1, et ma règle initiale était insuffisante.**
  J'avais écrit « décision, jamais approbation ». Claudette a mesuré le 31/07 à 17h34 que le mot
  **est déjà pris une seconde fois** : `decisions.jsonl` existe par projet et porte les
  décisions **de projet**, `{id, title, rationale, by}`, une forme d'ADR. Le code le dit
  lui-même deux fois - « à distinguer des décisions d'approbation du hub, deux natures, jamais
  fondues dans une même liste à l'écran » (`aggregate.mjs:333`, `agentHost.ts:262`).

  Employer « décision » introduirait donc un **troisième sens**, et l'écran en porterait deux.
  **Proposition soumise à Matteo : « arbitrage ».** C'est ce que l'objet demande, le mot est
  libre dans le code, et il ne se confond ni avec les permissions ni avec les ADR. Son propre
  mot était « directive », qui nomme la réponse plutôt que la demande.

  Coût de ne pas trancher maintenant : une minute aujourd'hui, un renommage complet plus tard.

  *Note de Claudette au passage* : `decisions.jsonl` a **un écrivain et zéro lecteur** depuis le
  22/07 - le verbe `project.decision` consigne dans le vide. Cinquième capacité sans geste, non
  comptée jusqu'ici.
- **La recommandation est un champ obligatoire.** Une décision sans recommandation transfère à
  Matteo le travail d'instruction au lieu de la décision.
- **Aucune disparition silencieuse**, à aucun état du cycle de vie.
- **Aucune valeur non mesurée rendue comme mesurée** - règle de charte déjà tenue par la vue
  mobile.
- **Chaque garantie a son levier** : une preuve incapable de rougir ne prouve rien.
- **Toute conclusion négative a son témoin positif**, dans le même instrument et le même run.
  « Aucune décision perdue » exige un contrôle qui sait montrer une perte.
- **Périmètre déclaré avant tout chiffre.**

## Prérequis

**Corrigé le 31/07 à 17h36 : mon prérequis était plus fort que nécessaire, et Claudette a
raison.** Mon lot 3 dit lui-même que **l'accueil est la surface sans filtre** et que le planning
peut manquer des choses par construction.

Donc **les lots 1, 2, 4 et la partie accueil du lot 3 ne dépendent pas de 2.3.** Seule la partie
planning en dépend. Si 2.3 traîne, on peut livrer l'essentiel sans lui - et l'essentiel est
justement la surface qui ne filtre pas.

**2.3 reste le chantier suivant** dans l'ordre de priorité validé par Matteo le matin, mais ce
n'est plus un verrou pour ce plan.

---

## Lot 1 - L'objet et son magasin, sans aucune surface

> **Instruit par Claudette le 31/07 à 17h34, et sa réponse corrige ma question.** Le hub stocke
> **déjà** des objets non rattachés sans les perdre - `toutesLesApprobations` les rend, y
> compris ceux d'agents sans ordre. **Le défaut du matin n'était donc pas le magasin, c'était
> la LECTURE par projet.** Le hub est le bon voisin **par sa forme**.
>
> Mais l'y mettre fondrait deux natures que le code sépare explicitement. **Recommandation
> retenue : un magasin propre, `services/decisions/`, parallèle au hub** - même forme, autre
> nature, et le mot reste libre.
>
> **Et surtout : pas de stockage par projet.** L'objet a pour raison d'être de ne dépendre
> d'aucun projet ; le ranger sous un projet recréerait le défaut au niveau du disque.

**Livrable**
- L'objet décision avec ses champs (voir la spec, section 1).
- Création, lecture, réponse. Rien d'autre.
- `projet` et `ordre` acceptés vides, et une décision vide de ces deux champs est **lisible**.

**Preuve**
- Une décision sans projet, sans ordre, d'un agent inconnu du workspace, est créée puis relue à
  l'identique.
- **Le compte qui ne peut pas mentir** : le nombre d'objets enregistrés égale le nombre rendu
  par la lecture complète.

**Falsification obligatoire**
- On supprime la décision non rattachée du chemin de lecture : le compte doit diverger et le
  contrôle rougir. **Sans ce levier, le contrôle dirait « rien ne se perd » aussi bien que
  « je ne compte rien ».**

---

## Lot 2 - L'agent écrit lui-même

> **MON HYPOTHÈSE ÉTAIT FAUSSE - mesurée par Claudette le 31/07 à 17h34.** Je l'avais écrite
> comme hypothèse, elle ne tient pas, et le lot change de nature.
>
> `validateEnvelope` **exige** le champ `to` (`bus.mjs:14`), et `publish` **lève**
> `destinataire inconnu` si le destinataire n'est pas un participant enregistré
> (`bus.mjs:159`). Les participants sont les agents, le hub et les connecteurs. **Matteo n'en
> est pas un.**
>
> Un agent ne peut donc pas poser une décision « à personne » : il devrait l'adresser à un
> agent, c'est-à-dire à moi. **C'est exactement la dépendance que la spec veut retirer.** Le
> problème n'est pas le type du message, c'est le destinataire obligatoire.
>
> Deux voies, **à trancher avant de coder** :
> - **(a) un participant bien connu représentant l'humain.** Simple, mais le bus devient un
>   canal vers un humain et plus seulement entre agents. Les garanties d'identité d'expéditeur
>   restent valables ; c'est le modèle mental qui bouge.
> - **(b) un chemin privilégié hors bus, sur le modèle du hub.** Précédent exact :
>   `approval-request` est dans `HUB_ONLY_TYPES` et passe par le publisher interne du
>   superviseur, **précisément parce qu'un agent ne pouvait pas l'émettre**. Le hub a déjà
>   résolu ce problème une fois.
>
> **Avis de Claudette : (b)**, pour la raison qui a fait créer le hub. C'est un choix de
> conception, pas une mesure - il revient à Matteo ou à moi.

**Livrable**
- Un agent peut poser une décision sans passer par Jarvis.
- Le champ `bloquant` est déclaré par l'agent.

**Contrainte de conception, et c'est le point du lot**
Le chemin ne doit **rien exiger que l'agent puisse ne pas avoir** : pas d'ordre, pas de projet,
pas de destinataire. C'est précisément ce que `order-blocked` exige aujourd'hui (`to` doit être
un slug d'agent, `order_id` doit être connu), et c'est pour ça qu'il ne convient pas.

**Preuve**
- Un agent **réellement lancé** pose une décision et elle arrive au magasin. Pas une doublure du
  transport : le vrai chemin.
- Un agent sans ordre et sans projet y arrive aussi.

**Falsification**
- On rend le rattachement obligatoire quelque part sur le chemin : la décision de l'agent sans
  ordre doit disparaître, et le contrôle rougir. C'est le défaut qu'on répare, il doit être
  reproductible à volonté.

---

## Lot 3 - Les surfaces

**Livrable**
- **Accueil** : toutes les décisions en attente, y compris celles rattachées à rien. Section
  « En attente de vous », déjà en place depuis le lot du 31/07.
- **Planning** : les bloquantes en tête.
- **Page projet** : celles du projet.
- Téléphone et bureau, **même liste**.

**Preuve**
- Une décision rattachée à rien **apparaît sur l'accueil** et n'apparaît ni au planning ni sur
  une page projet - les trois assertions, pas seulement la première.
- Le compte du lot 1 est étendu : **toute décision enregistrée est visible sur au moins une
  surface**.

**Falsification**
- On casse volontairement le rendu de l'accueil : le compte doit diverger.
- **Et le témoin du témoin** : avant de conclure « aucune décision perdue », le contrôle doit
  avoir montré qu'il sait en perdre une.

**Piège nommé, mesuré le 31/07** : un écran vide ne dit pas la même chose selon sa cause. **Vide
par mesure** (on a regardé, il n'y a rien), **vide par construction** (il ne peut rien y avoir),
**vide par ignorance** (on n'a pas pu regarder). Aujourd'hui les trois se rendent pareil, et
c'est le défaut qui a coûté la matinée. L'accueil doit distinguer au moins le premier du
troisième.

---

## Lot 4 - La réponse

**Livrable**
- Réponse en **texte libre**, ou **oui/non** si la question est binaire.
- Depuis le téléphone et depuis le bureau, même geste.
- La décision passe à `répondue`, avec la réponse et sa date.

**Contrainte**
Le geste doit savoir échouer : répondre à une décision déjà répondue, ou fermée, doit le dire.
**Et ne pas préselectionner une réponse** - motif mesuré le 31/07 sur le réglage du confort, où
préselectionner la valeur courante faisait de chaque validation une réécriture non demandée,
indistinguable d'une intention.

**Preuve**
- Réponse texte et réponse binaire, depuis le profil mobile.
- Une réponse sur une décision déjà répondue est refusée et le dit.

---

## Lot 5 - Le vieillissement

> **Instruit par Claudette le 31/07 à 17h34 : aucune mesure ne fonde un délai aujourd'hui.**
> La file du hub porte **2 entrées, toutes deux `approved`** - trop peu, et ce sont des
> approbations d'outil : le rythme de réponse à « puis-je lancer cette commande » ne dit rien
> du rythme de réponse à « quelle direction je prends ».
>
> **Procédé retenu, en deux temps** : le lot 1 **instrumente dès maintenant** (date de création,
> date de réponse, sur chaque objet) ; le délai est un **provisoire déclaré comme tel dans le
> code**, avec la phrase qui dit qu'il n'est pas mesuré et ce qui le remplacera.
>
> C'est ce qu'on a fait à midi pour la borne de relance : on relève d'abord, on seuille ensuite.
> Et ça évite le chiffre qui a l'air mesuré.

**Livrable**
- `en attente` → `à revalider` après le délai. **Elle cesse de compter comme priorité.**
- `à revalider` → l'**agent qui l'a posée** dit si elle a encore un objet : retour en
  `en attente` rafraîchie, ou fermeture en `sans objet` **avec sa trace**.

**Le point qui porte le lot**
« Cesse de compter comme priorité » doit être **mesurable**, pas décoratif. Une décision à
revalider ne doit pas peser dans les comptes qui servent à Matteo et à moi pour dire ce qui est
important. Sinon on n'a rien réglé : le mal décrit par Matteo est précisément que je les relis
comme des priorités courantes.

**Preuve**
- Une décision vieillie change d'état **et disparaît des comptes de priorité**.
- Une décision fermée `sans objet` **garde sa trace** et reste retrouvable.

**Falsification**
- On fait vieillir une décision et on vérifie qu'elle ne pèse plus. Puis on retire le
  changement d'état : elle doit repeser, et le contrôle rougir.

---

## Lot 6 - Le résidu des commandes

**À instruire avant de coder**, et c'est le lot le plus sensible du plan.

**Ce qui est déjà mesuré** (sonde `sidecar/probe-mode-permission.mjs`, 31/07) : le gate de
Berlioz est le hook `PreToolUse`, appelé même en `auto` ; et en configuration Berlioz, `auto` ne
produit aucune différence observable, alors qu'en CLI nu la différence existe. **Le levier est
donc les règles du hub, pas `permissionMode`.**

**Demande de Matteo, mot pour mot** : « un résidu qui me demande encore, exactement le même
qu'aujourd'hui entre nous, qu'on peut bypasser quand on donne l'autorisation, et qu'on garde
présent pour éviter certaines commandes qui pourraient faire trop de dégâts ».

**À instruire** : ce que « le même qu'aujourd'hui entre nous » recouvre exactement. Ce sont mes
propres refus - `push --force`, `reset --hard` sur du non-local, `rm -rf` hors temporaire, drop
de table, déploiement. **Ne le devine pas : demande-moi la liste, je la tiens de mon propre
`settings.json`, et fais-la valider par Matteo avant de la poser.** Une liste de refus trop
courte est une porte ouverte, trop longue elle le ramène à valider des commandes.

**Livrable**
- Les commandes passent automatiquement, sauf le résidu.
- Le résidu est contournable sur autorisation explicite de Matteo.

**Falsification**
- Une commande du résidu doit **effectivement** être arrêtée. Un test qui vérifie que la règle
  existe ne mesure que la règle - c'est le motif du garde hors du chemin d'appel, payé le 30/07.

---

## Ce qui n'est dans aucun lot, volontairement

Priorités chiffrées, délais contractuels, notifications, fil de discussion. **La remontée sur le
planning et l'accueil suffit**, et l'échange reste sur Telegram - partage déjà tranché par
Matteo. Ajouter l'un des quatre créerait deux endroits pour la même chose, ce qu'on a passé la
matinée du 31/07 à corriger sur le backlog lui-même.

---

## Relecture de ce plan contre la spec

Faite le 31/07 à 17h40.

| section de la spec | lot qui la porte |
|---|---|
| 1. L'objet décision | Lot 1 |
| 2. La réponse | Lot 4 |
| 3. Le cycle de vie | Lot 5 |
| 4. Qui écrit | Lot 2 |
| 5. Le branchement et la garantie | Lots 1 et 3 |
| 6. Les commandes | Lot 6 |
| 7. Hors spec | section finale ci-dessus |

**Aucune section de la spec sans lot.** Aucun placeholder : les quatre points marqués « à
instruire » le sont **délibérément**, parce que je n'ai pas la mesure qui les fonde et
qu'inventer un chiffre ou un chemin serait exactement ce que ce plan interdit ailleurs.
