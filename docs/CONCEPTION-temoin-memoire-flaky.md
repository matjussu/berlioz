# CONCEPTION - le temoin de `test-memoire-e2e` echoue 1 fois sur 4

Lot priorite 1 du 24/07, dispatche apres le merge de la livraison fiable du bus
(claude-peers `5e54ba5`). PHASE 1 : conception seule. Aucune ligne de production
ecrite, rien a merger avant arbitrage.

Ce lot n'a PAS de sonde prealable, contrairement au lot precedent, et c'est le
coeur du probleme : **l'observable qui trancherait n'existe pas**. La sonde EST
l'objet a construire.

## But

Trancher, sur mesure, une question a deux reponses opposees : quand le temoin
echoue, la memoire etait-elle INJECTEE dans le prompt systeme, oui ou non ?

- Si OUI : le bras temoin depend d'une reponse de modele qui varie. La
  robustesse doit devenir EXPLICITE et declaree, jamais obtenue en relancant
  jusqu'au vert.
- Si NON : c'est une COURSE dans l'injection, donc un vrai defaut du lot memoire
  DEJA EN PRODUCTION (merge `27749db`).

Conclure sans mesurer choisirait au hasard entre deux reparations qui n'ont rien
en commun.

## Pourquoi ca compte au-dela du vecteur

Ce temoin est le bras qui PORTE la preuve du lot memoire. Un bras temoin qui
peut echouer spontanement a un jumeau : un bras sabote qui peut REUSSIR
spontanement. Le second serait un faux vert - et un vert ne se rouvre jamais.
La campagne mesure donc les DEUX bras, pas seulement celui qui a rougi.

## Ce qui est etabli, et ce qui ne l'est pas

Etabli (mesure, 24/07, trace `docs/NON-VERIFIE.md`) : le temoin a repondu
`INCONNU` une fois sur quatre, puis juste aux trois runs suivants, et une fois
sur `main` sans le lot isolation. Les temoins de decor (memoire sur le disque,
index porteur du jeton) etaient VERTS au run rate.

NON etabli, et actuellement affirme dans `NON-VERIFIE.md` : "aucun mecanisme
reliant l'isolation a cet echec n'a ete trouve". Cette phrase ne dit pas ce qui
a ete cherche. Au titre de la regle 10, apres ce lot elle disparait ou elle cite
sa recherche.

Egalement non etabli, et c'est la question du lot : rien, nulle part, n'a
observe le contenu reellement injecte au run qui a echoue.

## Le trou, verifie dans le code

`test-memoire-e2e.mjs` observe exactement trois choses :

| observable | ligne | ce qu'il prouve |
|---|---|---|
| `surDisque` | 171 | le fichier existe apres l'import |
| `porteLeJeton` | 172 | le fichier CONTIENT le jeton |
| `texte` | 183-192 | ce que l'agent a repondu |

Aucune ne regarde le prompt systeme. Le vecteur est donc **structurellement
incapable** de distinguer "l'agent n'a pas recu sa memoire" de "l'agent l'a
recue et n'a pas repondu avec".

Le niveau A SEC couvre l'autre bout de la chaine :
`test-memoire-injection.mjs` prouve que `blocMemoire` atterrit dans
`buildSessionOptions(...).systemPrompt.append`. Mais c'est une fonction PURE
appelee sur un decor fabrique. Elle ne dit rien du processus enfant reel, monte
apres un vrai `import.setup`, avec sa vraie temporisation. **Le trou est
exactement entre les deux : ce que l'enfant a REELLEMENT construit, ce run-la.**

## Causes candidates - aucune n'est retenue avant mesure

Lues dans le code, pas devinees. Elles sont listees pour dimensionner
l'instrument, pas pour choisir a l'avance.

1. **Course d'injection.** `blocMemoire(agentDir)` est evalue au montage de
   l'enfant (`agent-child.mjs:284`). Le test attend le retour RPC de
   `import.setup` avant `agent.start`, donc une course exige une ecriture non
   encore visible au retour de l'appel. Plausible, non verifie.
2. **Variance du modele.** Le bloc est injecte, le modele repond `INCONNU`
   quand meme. C'est le mode d'echec OBSERVE (reponse `INCONNU`, pas une panne).
3. **Le decor du test se met en travers.** Le test force `allowed_tools = []`
   (ligne 179) et un delai d'approbation de 8 s (ligne 71). Un modele qui tente
   `Read` avant de repondre part au hub, n'obtient rien, recoit un refus, et
   peut conclure `INCONNU` alors que le jeton etait sous ses yeux dans son propre
   prompt. Cette branche n'etait pas dans l'ordre ; elle sort de la lecture du
   code, et la meme mesure la couvre sans surcout.
4. **Le jeton ne survit pas au format.** `RCT-` + 13 caracteres d'UUID en
   majuscules. `texte.includes(jeton)` est sensible a la casse. Un modele qui
   rend le jeton en minuscules echouerait le controle en connaissant la reponse.
   Le run rate a rendu `INCONNU`, ce qui rend cette branche peu probable - mais
   elle coute une comparaison a mesurer, donc elle est mesuree.

## PHASE 2 - rendre l'injection observable

### Le point de trace

Dans `agent-child.mjs`, JUSTE AVANT `query()` (ligne 425), et en lisant l'objet
d'options REELLEMENT passe au SDK, pas la valeur de retour de `blocMemoire`.
Ecrire le second prouverait que la fonction sait calculer ; ecrire le premier
prouve ce que l'enfant a remis au SDK. C'est un cran de plus, et c'est le cran
qui separe "calcule" de "transmis".

Forme : les options sont extraites dans une const, tracees, puis passees.

### Ce que la trace contient

Un fichier JSON par montage, chemin donne par `ROSTER_TRACE_PROMPT_SYSTEME` :

```
{ slug, pid, ts, append, sha256, bytes, bloc_memoire_present, cwd }
```

`append` en clair (le decor de test est synthetique, le jeton doit pouvoir y
etre cherche). Consequence a dire noir sur blanc : **cette variable ne doit
jamais etre posee en production** - elle ecrit le prompt systeme d'un agent, donc
l'index de sa memoire, dans un fichier. Elle est inerte par defaut, et le code
se comporte exactement comme aujourd'hui quand elle est absente.

### Trois etats, jamais deux

Une trace ABSENTE n'est pas une injection absente. Si le fichier n'a pas pu etre
ecrit, le run est **NON MESURE**, jamais compte comme "non injecte" : ce serait
imputer a l'injection la panne de l'instrument, exactement l'erreur que le lot
combat.

### La falsifiabilite de l'instrument lui-meme

L'instrument doit prouver qu'il sait DIRE NON. Deux controles a sec, ajoutes a
`test-memoire-injection.mjs` (deterministes, aucun cout de session) :

- montage normal : la trace existe, et `bloc_memoire_present` est vrai ;
- sous levier `memoire-non-injectee` : la trace existe, et
  `bloc_memoire_present` est FAUX, `append` sans le bloc.

Un instrument qui rendrait "injecte" dans les deux cas ne mesurerait rien - et
c'est precisement le defaut qu'on repare.

## PHASE 3 - la campagne de mesure

Une sonde `sidecar/probe-memoire-temoin.mjs`, sur le modele de
`probe-isolation-mcp.mjs` : elle MONTRE, elle n'asserte pas. Elle rejoue le run
de l'e2e N fois par bras et capture, pour chaque run :

- la trace d'injection (jeton present dans l'`append`, oui / non / non mesure) ;
- la reponse complete de l'agent ;
- **toute tentative d'outil et son verdict** (deja visible dans le flux
  `chat.stream` et les evenements d'approbation : aucune plomberie nouvelle) ;
- la duree, et la condition de sortie du tour.

### La table qui tranche

| injection | reponse | lecture |
|---|---|---|
| jeton dans l'append | jeton restitue | run nominal |
| jeton dans l'append | `INCONNU` | **branche A** : variance du modele |
| jeton dans l'append | `INCONNU` + outil tente puis refuse | **branche C** : le decor du test se met en travers |
| jeton dans l'append | jeton restitue mais casse differente | **branche D** : le controle est trop strict |
| pas de jeton dans l'append | quoi que ce soit | **branche B** : COURSE, defaut en production |
| trace absente | quoi que ce soit | NON MESURE, run rejoue et compte a part |

Le bras sabote est mesure avec la meme table, a la recherche du jumeau : un run
sabote qui restituerait le jeton.

### Taille de l'echantillon

Un taux, pas une anecdote : "1 sur 4" ne distingue pas 25 % de 5 %. Je propose
**N = 20 par bras**, sequentiel. A 20 runs, un taux reel de 20 % se mesure a
environ +/- 9 points - assez pour separer "rare" de "un run sur quatre", pas
assez pour un chiffre fin, et le rapport le dira ainsi.

Cout : 40 sessions SDK reelles sur le quota Max PARTAGE avec Jarvis et CM. La
duree par run n'est pas connue avant le premier montage ; je la mesure sur les
trois premiers et je previens si le total depasse 30 minutes. **C'est le point
de cout du lot, et il appelle un arbitrage.**

## PHASE 4 - les reparations, choisies par la mesure

**Branche B (course).** Vrai defaut en production. La reparation est dans le code
d'injection ou dans l'ordre des operations de `import.setup` / `agent.start`, pas
dans le vecteur. La trace d'injection devient alors le controle de non-regression
- deterministe, sans session.

**Branche A (variance du modele).** Interdiction explicite de relancer jusqu'au
vert : un vecteur qui reussit a la troisieme tentative ne prouve rien. La forme
que je propose, a arbitrer :

1. la garantie se SCINDE. L'injection devient une assertion DETERMINISTE (le
   jeton est dans l'`append` du run reel), falsifiable par le levier existant ;
   la restitution reste une assertion COMPORTEMENTALE ;
2. l'assertion comportementale devient K tentatives avec K DECLARE et une
   probabilite de faux rouge CALCULEE a partir du taux mesure, ecrite dans le
   code a cote du chiffre et de sa date. Ce n'est pas "relancer jusqu'au vert" :
   c'est une robustesse chiffree qui dit son taux. Elle n'est defendable que si
   le bras sabote, lui, exige zero reussite sur les memes K - sinon la
   robustesse du temoin achete un faux vert cote sabote ;
3. si le taux mesure du bras sabote n'est pas nul, K ne sauve rien et il faut
   revenir au decor. A dire, pas a contourner.

**Branche C (le decor se met en travers).** La reparation est dans le decor du
test, et elle est plus honnete que la robustesse statistique : rendre l'echec
d'outil non ambigu pour le modele, ou retirer la tentation. A concevoir sur la
mesure, pas maintenant.

**Branche D (controle trop strict).** Comparaison normalisee, et le vecteur DIT
qu'il normalise.

## Ce qui change dans `NON-VERIFIE.md`

Regle 10, exigence de Jarvis :

- l'affirmation "aucun mecanisme reliant l'isolation a cet echec n'a ete trouve"
  disparait, ou cite ce qui a ete cherche (les quatre candidats ci-dessus, la
  trace d'injection, les N runs) ;
- le TAUX mesure apparait avec son ECHANTILLON et sa date, par bras ;
- si branche A : la robustesse et son K sont declares, avec la probabilite de
  faux rouge ;
- si branche B : le residu change de nature - ce n'est plus une observation sur
  un vecteur, c'est un defaut repare en production, avec sa date.

## Questions ouvertes, a trancher avant que je code

1. **N = 20 par bras (40 sessions reelles) est-il accorde ?** C'est le cout du
   lot. Un N plus petit rend un taux plus flou, et je le dirai tel quel.
2. **La trace ecrit l'`append` EN CLAIR dans un fichier.** Inerte sans la
   variable d'environnement. Acceptable, ou faut-il n'ecrire qu'un hachage plus
   un booleen "le jeton y est" (moins diagnostique, plus discret) ?
3. **Le point de trace est dans `agent-child.mjs`, code de production.** C'est
   le seul endroit d'ou l'objet remis au SDK est visible. Confirme-t-on ce
   principe : instrument gate par variable d'environnement, jamais une branche
   de test dans le chemin normal ?
4. **La branche C n'etait pas dans l'ordre.** Je l'ajoute a la table de decision
   parce qu'elle sort de la lecture du code et ne coute rien de plus a mesurer.
   Confirmes-tu qu'elle reste dans le perimetre ?

## Perimetre de contamination

Touche : `agent-child.mjs` (un bloc de trace inerte avant `query()`),
`test-memoire-injection.mjs` (deux controles a sec), une sonde nouvelle,
`NON-VERIFIE.md`. Selon la branche : `test-memoire-e2e.mjs`, ou le chemin
d'injection.

Ne touche pas : `blocMemoire` et sa logique, le rapport d'import, les leviers de
sabotage existants, le bus.
