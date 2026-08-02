# Les arbitrages - plan d'implémentation

> Écrit par Jarvis le 31/07/2026 à 17h35, **repris d'un seul coup par Claudette le 02/08 en
> livrant le lot 1**. La version d'origine reste lisible dans l'historique git : une trace se
> déplace, elle ne se supprime pas.
>
> **Ce que la reprise change, et pourquoi elle ne pouvait pas attendre.** Le plan portait mes cinq
> remontées du 31/07 mais **ni la correction de conception de Matteo** (un seul objet à deux
> états) **ni sa conséquence structurelle** (le magasin ne peut pas être le fichier par projet).
> Le dépôt et le vault disaient donc deux choses différentes - le défaut même que ce chantier
> répare. Le découpage en lots a été refait avec eux.

**Spec de référence** : `Berlioz-Spec-Decisions-2026-07-31` (vault), refondue le 02/08. Entrée de
backlog : `BACKLOG.md` 4.0.

## Une adaptation déclarée plutôt que cachée (Jarvis, 31/07)

Le gabarit de plan suivi demande d'écrire le code de chaque étape, en supposant un développeur
sans contexte du dépôt. **Ce n'est pas la situation.** Ce plan dit donc **ce qui doit être vrai** -
livrables, frontières, preuves, ordre - et marque explicitement **ce qui doit être instruit avant
d'être codé**. Là où il y a une hypothèse, elle est écrite comme telle.

---

## Objectif

Qu'un agent puisse poser une question d'arbitrage à Matteo, qu'elle lui parvienne toujours, qu'il
y réponde en une ligne depuis son téléphone ou son bureau, et qu'aucune ne se perde ni ne
vieillisse en silence.

## Architecture

### Un seul objet, deux états - correction de Matteo du 31/07 à 17h41

Un **arbitrage** est une décision **qui n'est pas encore prise**. Une **décision de projet** est la
même **une fois répondue**, avec le motif qui l'a produite. **Un seul cycle de vie, un seul
magasin, pas deux registres.**

Cette correction a rendu inutile le renommage que Jarvis proposait. Ce qui reste de la règle de
vocabulaire, dans sa moitié dure : **« arbitrage », jamais « approbation »**. Une approbation
autorise, un arbitrage tranche.

### Le projet est un attribut, jamais une clé de rapprochement

C'est ce qui rend l'objet impossible à jeter, contrairement à `order-blocked` que `ordersFromBus`
abandonne quand l'ordre est inconnu. Le projet est **tardif, pas absent** : un agent commence sans
projet, jusqu'au moment où Matteo lui dit sur quoi on travaille. Attachable à tout moment, avec une
trace, **jamais par inférence**.

### Le magasin ne peut pas être le fichier par projet

`decisions.jsonl` vit dans le dossier d'un projet (`projects/<slug>/decisions.jsonl`). L'arbitrage
d'un agent sans projet **n'a aucun dossier où être écrit** : c'est une impossibilité d'écriture,
pas un avis d'architecture. **Retenu : `services/decisions/`, parallèle au hub** - même forme,
autre nature - indépendant du projet, avec le projet en attribut. La vue projet filtrera dessus.

### L'accueil est la surface sans filtre

Elle porte tous les arbitrages, y compris ceux rattachés à rien. Le planning et la page projet
filtrent, donc ils peuvent manquer des choses par construction, et c'est acceptable **parce que
l'accueil ne le peut pas**.

## Contraintes globales

- **La recommandation est un champ obligatoire.** Une question sans recommandation transfère à
  Matteo le travail d'instruction au lieu de la décision.
- **Aucune disparition silencieuse**, à aucun état du cycle de vie.
- **Aucune valeur non mesurée rendue comme mesurée.**
- **Chaque garantie a son levier** : une preuve incapable de rougir ne prouve rien.
- **Toute conclusion négative a son témoin positif**, dans le même instrument et le même run.
- **Périmètre déclaré avant tout chiffre.**

## Prérequis - il n'y en a plus

La dépendance à 2.3 est **levée le 02/08**. La vraie dépendance était le rejet silencieux
d'`aggregate.mjs`, fermée par 2.3 lot 3 (PR #5). 2.3 lot 6 reste ouvert et ne bloque rien.

---

## Lot 1 - Le magasin et le chemin d'émission - **LIVRÉ le 02/08**

**Livré**

- `sidecar/src/decisions/magasin.mjs` : l'objet, ses champs, `poser` / `liste` / `lire` /
  `rattacher` / `repondre` / `compte`. Magasin dans `services/decisions/`, parallèle au hub.
- **Le chemin d'émission, voie (b)** : outil MCP `arbitrage_poser` monté pour **tous** les agents,
  message IPC `arbitrage-out`, demandeur **imposé par le canal** comme le `from` du bus. Hors bus :
  Matteo ne devient pas un participant, donc pas une entité adressable.
- **Les dates instrumentées** : création et réponse. **Aucun seuil posé**, aucune mesure ne le
  fonde (file du hub relevée le 02/08 : 6 entrées, toutes des approbations d'outil).
- Vecteur `sidecar/test-arbitrages.mjs`, quatre bras (magasin à sec / vrai chemin IPC / gate /
  agent réel sous décor).

**Ce que le lot a trouvé, et qui n'était pas dans le plan.** L'outil montait, le modèle l'appelait
correctement, et l'appel partait au **centre d'approbation** où il attendait une décision humaine :
**poser une question à Matteo demandait l'autorisation de Matteo**. Mesuré sur une session réelle,
workspace conservé. L'outil est désormais hors du gate, et la propriété est mesurée **à sec** (bras
D) pour ne pas dépendre du quota.

**Preuve** : un arbitrage sans projet, sans ordre, d'un agent inconnu, créé puis relu à
l'identique ; **le compte qui ne peut pas mentir** (journal append-only contre chemin de lecture).

**Falsification** : `arbitrage-projet-obligatoire` (la clé redevient obligatoire à l'écriture),
`arbitrage-lecture-par-projet` (le chemin de lecture jette l'orphelin), `arbitrage-agent-declare`
(l'identité vient de l'enfant), `arbitrage-gate` (l'arbitrage repasse par l'approbation). Les
quatre rougissent, exercés le 02/08.

---

## Lot 2 - L'accueil, les deux surfaces, et le compte qui ne peut pas mentir

**Livrable**
- **Accueil** : tous les arbitrages en attente, y compris ceux rattachés à rien. Sur le **bureau et
  sur le téléphone**, même liste.
- **Les deux trous mesurés le 02/08 entrent ici**, parce qu'ils ont la même forme que le défaut que
  ce chantier répare - un objet dont la clé de rapprochement est absente disparaît :
  1. le bloc « Non rattaché » **n'existe que sur le bureau** (zéro occurrence de `rejets` dans la
     page mobile et le manifeste, huit côté `ProjectDashboard.tsx`) ;
  2. **un agent sans ordre n'apparaît pas du tout sur le planning**, qui groupe par agent à partir
     des ordres.

  Les deux se corrigeront probablement du même geste.

**Preuve**
- Un arbitrage rattaché à rien **apparaît sur l'accueil**, sur les **deux** surfaces.
- Le compte du lot 1 est étendu : **tout arbitrage enregistré est visible sur au moins une
  surface**.

**Falsification, et c'est le témoin obligatoire**
- On casse volontairement le rendu de l'accueil : le compte doit **diverger**. Sans lui, un vert
  dirait « rien ne se perd » aussi bien que « je ne compte rien ».

**Piège nommé, mesuré le 31/07** : un écran vide ne dit pas la même chose selon sa cause. **Vide
par mesure**, **vide par construction**, **vide par ignorance**. L'accueil doit distinguer au moins
le premier du troisième.

---

## Lot 3 - La réponse, et la consignation en décision de projet

**Livrable**
- Réponse en **texte libre**, ou **oui/non** si la question est binaire, **depuis les deux
  surfaces, même geste**.
- L'arbitrage passe à `repondu`, avec la réponse et sa date - le magasin sait déjà le faire, ce
  lot lui donne ses appelants.
- **Le répondu est consigné comme décision de projet**, avec sa question, son contexte, sa
  recommandation, la réponse et la date. C'est ici que `decisions.jsonl` **devient une vue** : le
  lecteur existant sert la vue projet en lisant le magasin filtré sur l'attribut.

**Contrainte**
Le geste doit savoir échouer : répondre à un arbitrage déjà répondu, ou fermé, doit le dire (tenu
côté magasin depuis le lot 1). **Et ne pas présélectionner une réponse** - motif mesuré le 31/07
sur le réglage du confort, où présélectionner la valeur courante rendait chaque validation
indistinguable d'une intention.

---

## Lot 4 - Le cycle de vie et le seuil

**Livrable**
- `en attente` → `à revalider` après le délai. **Elle cesse de compter comme priorité.**
- `à revalider` → l'**agent qui l'a posée** dit si elle a encore un objet : retour en `en attente`
  rafraîchie, ou fermeture en `sans objet` **avec sa trace**.
- Le seuil, **posé à partir du relevé** que le lot 1 a rendu possible. Tant qu'il n'est pas fondé,
  il est **provisoire et déclaré tel quel dans le code**.

**Le point qui porte le lot**
« Cesse de compter comme priorité » doit être **mesurable**, pas décoratif : un arbitrage à
revalider ne doit plus peser dans les comptes qui servent à dire ce qui est important. Sinon on n'a
rien réglé - le mal décrit par Matteo est précisément qu'on les relit comme des priorités
courantes.

**Falsification**
- On fait vieillir un arbitrage et on vérifie qu'il ne pèse plus. Puis on retire le changement
  d'état : il doit repeser, et le contrôle rougir.

---

## Lot 5 - Les surfaces filtrantes

**Livrable**
- **Planning** : les bloquants en tête.
- **Page projet** : ceux du projet.

**Preuve**
- Un arbitrage rattaché à rien **n'apparaît ni au planning ni sur une page projet** - et apparaît
  quand même sur l'accueil. Les trois assertions, pas seulement la première.

---

## Le résidu des commandes - HORS DES CINQ LOTS, à replacer

**Signalé par Claudette le 02/08 : ce point de la spec (section 8) n'a de lot dans aucun des cinq
découpages, et il n'a pas été écarté non plus.** Il est écrit ici pour ne pas disparaître entre
deux versions du plan ; **c'est à Jarvis ou à Matteo de dire s'il devient le lot 6 ou s'il sort du
chantier**.

**Ce qui est déjà mesuré** (sonde `sidecar/probe-mode-permission.mjs`, 31/07) : le gate de Berlioz
est le hook `PreToolUse`, appelé même en `auto` ; et en configuration Berlioz, `auto` ne produit
aucune différence observable. **Le levier est donc les règles du hub, pas `permissionMode`.**

**Demande de Matteo, mot pour mot** : « un résidu qui me demande encore, exactement le même
qu'aujourd'hui entre nous, qu'on peut bypasser quand on donne l'autorisation, et qu'on garde
présent pour éviter certaines commandes qui pourraient faire trop de dégâts ».

**À instruire avant de coder** : la liste exacte des refus. **Ne pas la deviner** - Jarvis la tient
de son propre `settings.json`, et elle doit être validée par Matteo. Une liste trop courte est une
porte ouverte, trop longue elle le ramène à valider des commandes.

**Falsification** : une commande du résidu doit **effectivement** être arrêtée. Un test qui vérifie
que la règle existe ne mesure que la règle - c'est le motif du garde hors du chemin d'appel, payé
le 30/07.

---

## Ce qui n'est dans aucun lot, volontairement

Priorités chiffrées, délais contractuels, notifications, fil de discussion. **La remontée sur
l'accueil et le planning suffit**, et l'échange reste sur Telegram - déjà tranché par Matteo.
Ajouter l'un des quatre créerait deux endroits pour la même chose.

---

## Relecture de ce plan contre la spec refondue

Faite le 02/08 en livrant le lot 1.

| section de la spec | lot qui la porte |
|---|---|
| 1. L'objet, et il n'y en a qu'un | Lot 1 |
| 1.1 Le projet est tardif | Lot 1 (magasin) et Lot 3 (rattachement en répondant) |
| 2. La réponse | Lot 3 |
| 3. Le cycle de vie | Lot 4 |
| 4. Qui écrit, et 4.1 le chemin d'émission | Lot 1 |
| 5. Le magasin | Lot 1, sa mise en vue projet au Lot 3 |
| 6. Les surfaces et la garantie contre les trous | Lots 2 et 5 |
| 7. Le délai du vieillissement | instrumenté au Lot 1, seuillé au Lot 4 |
| 8. Les commandes | **aucun lot** - voir la section « résidu » ci-dessus |
| 9. Hors spec | section « ce qui n'est dans aucun lot » |

**Une seule section de la spec est sans lot, et elle est nommée** plutôt que passée sous silence.
