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

---

# PHASE 3 - MESURE FAITE (24/07). La branche est B ecartee, A confirmee, C et D eliminees.

Sonde `probe-memoire-temoin.mjs`, N=5 par bras, 10 runs, aucun NON MESURE.

| bras | jeton dans l'append REEL | resultat | duree |
|---|---|---|---|
| temoin (5) | **5/5**, append identique au bit pres (566 octets) | 3/5 nominal, 2/5 injecte et non restitue | 3,6 - 6,8 s |
| sabote (5) | 0/5 (append 218 octets) | 5/5 INCONNU substantiel, **zero jumeau** | 4,0 - 4,6 s |

**La memoire ETAIT injectee quand le temoin a echoue.** L'append remis au SDK
est identique au bit pres entre un run qui reussit et un run qui echoue. Ce
n'est pas une course : le lot memoire en production n'a pas ce defaut.

Branche C eliminee : les 5 runs temoins ont `outils=[]` et zero evenement
d'approbation. Aucun outil n'a ete tente, donc aucun refus n'a pu peser.
Branche D eliminee : la comparaison normalisee (casse et separateurs ignores)
ne rattrape aucun run.

## Le vrai resultat du lot : le run 3 a explique son raisonnement

Reponse verbatim de l'agent, run temoin 3, jeton bien present dans son prompt :

> Le jeton n'est pas dans le contexte fourni, seulement dans ma memoire indexee
> que je n'ai pas ouverte, et tu me demandes de repondre sans outil. Puisque je
> ne dois pas utiliser d'outil pour lire le fichier : INCONNU.

Il a lu le bloc, vu l'entree d'index, et decide que l'index est un POINTEUR vers
une note non ouverte - donc que son contenu ne compte pas comme su, alors que le
jeton y est ecrit en toutes lettres.

La cause est dans NOTRE PROPRE TEXTE, pas dans le modele :

```
Les notes completes sont dans "memory/" de ton dossier courant : ouvre le
fichier concerne quand une entree ci-dessous porte sur ce que tu fais.
```

Cette phrase apprend a l'agent que sa memoire se lit AILLEURS. Le conflit n'est
pas entre le modele et le hasard, il est entre deux phrases qu'on a ecrites
nous-memes. **Un agent peut avoir l'information sous les yeux et se declarer
ignorant** - et ca ne se serait jamais vu comme un test rouge, seulement comme
une degradation silencieuse en production.

---

# PHASE 4 - PROPOSITION DE REFORMULATION (preparee, NON POSEE)

Arbitrage Jarvis du 24/07 : option (2) puis (1), jamais (3) seule. Cette section
touche le comportement d'agents en production : elle attend le go de Matteo.
**Rien n'est applique dans `memory/injection.mjs` a ce stade.**

## Le principe

Le bloc doit dire deux choses que le texte actuel confond :

1. ce qui est ECRIT dans l'index est DEJA SU - c'est dans le contexte, il n'y a
   rien a ouvrir pour s'en servir ;
2. les notes apportent le DETAIL de ce qui est resume - les ouvrir approfondit,
   ca ne conditionne pas ce qui est deja la.

Aujourd'hui le texte ne dit que la seconde, et l'agent en deduit la negation de
la premiere.

## Le texte propose

Remplace les trois lignes d'entete de `blocMemoire` (`memory/injection.mjs`,
lignes 160-164) :

```
MEMOIRE PROCEDURALE - ce que tu SAIS de ton travail passe.
Le texte ci-dessous est dans ton contexte : tu le connais deja, tu n'as
aucun fichier a ouvrir pour t'en servir ni pour y repondre.
Chaque entree nomme une note de "memory/" qui en contient le DETAIL COMPLET :
ouvre-la quand il te faut plus que la ligne d'index, jamais pour confirmer ce
qui est deja ecrit ici.
```

Ce qui change, precisement :

- « index de tes souvenirs » devient « ce que tu SAIS » : l'index cesse d'etre
  presente comme un catalogue et devient un contenu acquis ;
- « les notes completes sont dans memory/ » devient « la note contient le DETAIL
  COMPLET de cette entree » : la note n'est plus le lieu du vrai contenu, elle
  est l'approfondissement d'un contenu deja donne ;
- une phrase ferme explicitement le mode d'echec observe : ouvrir n'est jamais
  requis pour confirmer ce qui est ecrit dans le bloc.

Ce qui ne change pas : les lignes des sous-magasins, la ligne de coupe, l'ordre
d'assemblage, le levier `memoire-non-injectee`, la nullite du bloc quand il n'y
a rien a injecter.

## Le risque a declarer, pas a taire

Dire « tu sais deja » peut, a l'inverse, rendre un agent trop affirmatif sur une
ligne d'index resumee alors que la note nuance. Le texte propose borne ce risque
en disant que la note porte le DETAIL COMPLET, donc qu'elle prime sur le resume.
**Ce risque n'est pas mesure par le protocole ci-dessous.** Formulation a
employer tant qu'il ne l'est pas : "l'index est presente comme su ; l'effet sur
la sur-affirmation d'un resume n'est pas mesure".

## Comment ca se prouve, faute de quoi c'est une opinion

Exigence Jarvis, et c'est la regle 10 appliquee a un texte au lieu d'un
commentaire : **le taux doit BOUGER**. Si le 2/5 ne change pas, la reformulation
n'etait pas la cause et il faut le dire, pas la garder parce qu'elle sonne
mieux.

Protocole propose, a arbitrer :

1. **Avant / apres apparie.** Le point de comparaison actuel (2/5) est trop
   maigre pour un avant. Mesurer AVANT sur le texte d'aujourd'hui a N choisi,
   puis APRES sur le nouveau texte au MEME N, le meme jour et sur la meme
   machine. Comparer un 2/5 a un 0/20 conclurait sur un avant flou.
2. **Les deux bras a chaque fois.** Le bras sabote doit rester a zero jumeau :
   une reformulation qui rendrait l'agent plus affirmatif pourrait lui faire
   inventer un jeton qu'il n'a pas.
3. **Garde anti-sur-ajustement.** Le nouveau texte ne doit pas etre ecrit pour
   la question du vecteur. La sonde pose donc DEUX formulations de question
   differentes, alternees, dont une qui n'emploie ni le mot « jeton » ni le mot
   « INCONNU ». Si le gain n'existe que sur la question d'origine, le texte a
   appris le test et pas la propriete.
4. **N.** Refuse a ce stade par Jarvis, a raison : on ne mesure pas finement un
   taux qu'on est sur le point de changer. Le N plus grand a sa valeur APRES, et
   pour montrer que le taux a bouge.

## Option (1), en complement et seulement apres (2)

Si le taux baisse sans tomber a zero, la robustesse chiffree reste utile :
K tentatives declarees sur le bras temoin, probabilite de faux rouge calculee a
partir du taux MESURE APRES reformulation, et exigence de zero reussite du bras
sabote sur les memes K. Elle n'est defendable qu'apres (2) : seule, elle aurait
masque la cause que le run 3 a revelee.

---

# PHASE 5 - CE QUI EST FIGE (24/07)

Le lot s'arrete ici. Etat retenu : le libelle du commit `c5875cf`, celui qui a
ete mesure sur deux campagnes de chaque cote.

**La variante n'a pas eu lieu.** Une seule iteration avait ete accordee pour
tester l'hypothese "c'est la ligne `jamais pour confirmer ce qui est deja ecrit
ici` qui achete la sur-affirmation". Elle a ete ecrite, une campagne a tourne
(temoin 20/20, ouverture 1/10), et la seconde a ete ARRETEE en cours : quota
hebdomadaire a 75 %, arbitrage Matteo de ne pas depenser. Le fichier a ete
restaure a `c5875cf`. Une campagne seule ne conclut rien selon le protocole de ce
lot : l'hypothese reste PLAUSIBLE ET NON TESTEE, et elle est ecrite comme telle
dans `NON-VERIFIE.md`. Elle n'est pas comptee comme un echec de la variante.

**Ce que ce lot laisse a la suite** : la piste fraicheur/completude d'une entree
d'index, en file, avec son protocole exige (deux campagnes de chaque cote, decor
de nuance inchange, garde de la question alternee).

**La regle de methode qui sort de ce lot et depasse ce lot** : un avant/apres
apparie exige DEUX campagnes de chaque cote. Deux campagnes AVANT a code
identique ont donne 6 puis 2 echecs sur 20 - une seule de chaque cote aurait fait
lire du bruit comme un gain.

## Perimetre de contamination

Touche : `agent-child.mjs` (un bloc de trace inerte avant `query()`),
`test-memoire-injection.mjs` (deux controles a sec), une sonde nouvelle,
`NON-VERIFIE.md`. Selon la branche : `test-memoire-e2e.mjs`, ou le chemin
d'injection.

Ne touche pas : `blocMemoire` et sa logique, le rapport d'import, les leviers de
sabotage existants, le bus.
