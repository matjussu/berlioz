# SONDE + CONCEPTION - reparer l'INSTRUMENT du pont (dimension MCP)

Lot priorite 1 du 24/07, dispatche apres le merge de l'isolation MCP (main
a65013a). PHASE 1 : sonde + conception. Aucune ligne de production ecrite, rien
a merger avant arbitrage.

## But

Le pont mesure la dimension MCP du REEL en lisant `system/init.mcp_servers`.
C'est un cliche pris trop tot. Il faut lire l'ETAT REEL, et quand il n'est pas
encore stabilise, le DIRE - jamais rendre 0.

Perimetre : l'instrument de mesure, dimension MCP. Pas la source de l'heritage
(traitee par le lot isolation cote agents Roster), pas les autres dimensions.

## Le defaut, rappel chiffre

Mesure du 24/07, agents NON isoles, session tenue ouverte apres l'init :

| montage | `system/init.mcp_servers` | etat reel apres stabilisation |
|---|---|---|
| 1 | 0 ambiant | 14 (8 connected, 6 needs-auth) |
| 2 | 0 ambiant | 14 (8 connected, 6 needs-auth) |
| 3 | 0 ambiant | 14 (8 connected, 6 needs-auth) |
| 4 | 14 (tous pending/needs-auth) | 14 (8 connected, 6 needs-auth) |
| 5 | 0 ambiant | 14 (8 connected, 6 needs-auth) |

Quatre fois sur cinq, l'init annonce ZERO connecteur ambiant alors que huit
tournent. Et la seule fois ou il les liste, aucun n'y est `connected`. L'init ne
dit donc jamais l'etat final : il RASSURE a tort quatre fois sur cinq. Un faux
vert est pire qu'un faux rouge, parce qu'un vert ne se rouvre jamais.

## SONDE (`sidecar/probe-pont-instrument.mjs`)

### 1. `mcpServerStatus()` n'est PAS cassee - elle etait interrogee sur une session MORTE

La note du 23/07 la disait inutilisable (`ProcessTransport is not ready for
writing`). Mesure : **utilisable sur 9 montages sur 9**, avant l'init comme
apres, TANT QUE LA SESSION EST OUVERTE. L'erreur reapparait a l'identique des
qu'on ferme le flux : le canal de controle est ferme avec lui. Le premier run de
cette sonde l'a reproduite en sortant de sa boucle a la fin du tour, puis elle a
disparu en gardant la boucle ouverte.

C'est structurellement favorable : un agent Roster TIENT sa session ouverte,
c'est sa definition meme. La source settled existe donc, et le probleme de
stabilisation ne se contourne pas, il se LIT.

Ce qu'elle rend, par serveur : `name`, `status` parmi `connected | failed |
needs-auth | pending | disabled`, plus `serverInfo`/`error`. **`pending` est
expose explicitement** : c'est ce qui permet de distinguer "pas encore
stabilise" de "zero", exactement ce que l'init ne permettait pas.

### 2. LE PIEGE, et il est le coeur du lot : la liste GROSSIT

Ma propre sonde s'est fait avoir au premier run, ce qui vaut mieux qu'un vecteur
qui se ferait avoir en silence.

Critere naif : "tous les serveurs listes sont dans un etat terminal". Au montage
2, a `init+0ms`, `mcpServerStatus()` rendait **un seul serveur** (roster-bus,
`connected`). Aucun `pending`. Le critere se declarait satisfait en 1 ms - et
huit connecteurs ambiants se sont branches ensuite.

Trajectoire mesuree d'un montage non isole :

```
init+0ms      1 serveur    connected=1                        <- la liste est INCOMPLETE
init+1002ms  15 serveurs   pending=4 needs-auth=6 connected=5
init+2005ms  15 serveurs   pending=2 needs-auth=6 connected=7
init+3008ms  15 serveurs   connected=9 needs-auth=6           <- stabilise
... inchange jusqu'a init+19105ms
```

Donc : **l'absence de `pending` ne prouve rien si la liste n'est pas complete**.
C'est la meme faute que celle qu'on repare, un cran plus haut - conclure sur un
etat qu'on a regarde trop tot. Un instrument qui ne s'en premunit pas
remplacerait un mensonge par un autre.

Aggravant, mesure aussi : la lecture `1 serveur connected` a `init+0ms` d'un
agent NON isole est **identique, octet pour octet**, a celle d'un agent isole
correctement mesure. Une lecture unique ne peut donc PAS distinguer les deux
cas. Il faut du temps, ou une connaissance de l'attendu - voir Q2.

### 3. Stabilisation : MESUREE, pas devinee

Cinq montages non isoles, releve chaque seconde, "stabilise" = signature
(noms + statuts) inchangee jusqu'a la fin de la fenetre :

**3008, 3008, 3010, 3012, 4016 ms apres l'init.** Maximum observe : 4016 ms.

Deux montages ISOLES (apres le lot isolation) : liste complete et terminale des
`init+0ms`, un seul serveur (roster-bus, connected), aucun ambiant a aucun
moment, journal du CLI : 0 connexion ambiante. Le monde isole est donc
immediatement stable - mais, cf ci-dessus, il n'est pas DISTINGUABLE d'un monde
non stabilise sur une lecture unique.

### 4. `system/status` : candidat ferme

Le message posterieur a l'init ne porte rien sur les MCP :
`{"type":"system","subtype":"status","status":"requesting",...}`. Ce n'est pas
une source. Verifie sur 9 montages, gratuit comme prevu.

### 5. HORS PERIMETRE mais mesure, et il faut le dire : une justification ECRITE dans `baseline.mjs` est fausse

`sidecar/src/baseline.mjs` justifie sa forme ainsi : "passer `mcpServers`
programmatiquement DECLENCHE le chargement des MCP user-level ; un agent SANS
`mcpServers` en voit 0". La baseline monte donc un roster-bus local pour etre
"representative".

Mesure : une session montee SANS AUCUN `mcpServers` voit **14 connecteurs
ambiants, dont 8 `connected`**. Son `system/init.mcp_servers` vaut `[]` - ce qui
est tres probablement ce que la sonde du 23/07 avait lu et interprete comme "il
n'herite rien".

La meme erreur d'instrument a donc contamine une JUSTIFICATION DE CONCEPTION
dans du code de production. Le comportement de la baseline n'est pas
necessairement a changer (monter roster-bus reste representatif des vrais
agents) ; sa RAISON ECRITE, elle, est fausse et doit etre corrigee, sinon elle
servira d'appui a une decision future. Je ne touche a rien : c'est signale, a
arbitrer (Q5).

## CONCEPTION

### Source

`mcpServerStatus()` sur la session vivante de l'agent, plus jamais
`system/init.mcp_servers` pour la dimension MCP du REEL. L'init reste utilise
pour ce qu'il porte legitimement (tools, skills, plugins).

### Trois etats, jamais deux (condition posee par Jarvis)

- **`mesure-en-cours`** : la fenetre d'observation court. Transitoire, VISIBLE,
  et ca se resoudra. Ne jamais laisser paraitre "vide" pendant ce temps.
- **`mesure`** : la lecture est stabilisee au sens du critere ci-dessous.
- **`non-mesure`** : la fenetre est ecoulee sans stabilisation, ou la session
  est morte, ou l'appel a echoue. C'est un AVEU, avec sa raison, jamais un 0.

### Critere de stabilisation (les trois conditions ensemble)

1. `mcpServerStatus()` repond (session vivante) ;
2. aucun serveur en `pending` ;
3. la SIGNATURE (noms + statuts tries) est identique sur `K` releves
   CONSECUTIFS de la suite brute - tous exploitables - espaces de `PAS`, ET
   l'observation a dure au moins `PLANCHER`.

**Precision apportee par l'audit du 24/07, et elle change le sens de la
garantie** : "consecutifs de la suite brute" veut dire qu'un releve EN ECHEC
casse la serie. La premiere implementation comptait les 3 dernieres lectures
EXPLOITABLES, ce qui laissait conclure sur une suite `ok / ECHEC / ok / ECHEC /
ok` : la session avait echoue deux fois et l'instrument concluait quand meme. Le
code disait alors "3 lectures exploitables, eventuellement espacees par des
pannes" pendant que ce document disait "stable sur 3 releves" - l'ecart exact
que la regle 10 interdit, dans le lot qui repare un instrument.

Arbitrage retenu : l'echec casse la serie, plutot que d'affaiblir la garantie
ecrite. Une session qui repond par intermittence est instable, et c'est
precisement le cas ou l'aveu vaut mieux que la conclusion. Cout mesure : nul -
`mcpServerStatus()` a repondu 9 fois sur 9 sur session vivante (sonde du 24/07),
donc la regle stricte ne mord que la ou on veut qu'elle morde. Les echecs
traverses sont COMPTES et rapportes meme quand la mesure aboutit : une lecture
agitee ne doit pas se presenter comme une lecture calme.

La condition 3 est ce qui protege du piege de la liste incomplete. Les deux
premieres seules laisseraient passer la lecture `1 serveur connected` a
`init+0ms`, qui est un mensonge confiant.

Valeurs proposees, chacune adossee a une mesure :

| borne | valeur | justification |
|---|---|---|
| `PAS` | 1000 ms | granularite a laquelle les arrivees ont ete observees |
| `K` | 3 releves | couvre les 2 s de brassage observees (pending 4 -> 2 -> 0) |
| `PLANCHER` | 6000 ms | 1,5 x le maximum observe (4016 ms), marge assumee |
| `FENETRE` | 20000 ms | 5 x le maximum observe ; au-dela -> `non-mesure` |

Consequence assumee, et c'est le compromis valide par Jarvis : un agent isole
mettra environ 6 s a pouvoir AFFIRMER "0 ambiant", la ou l'instrument actuel le
dit en 0 ms et se trompe 4 fois sur 5. Pendant ces 6 s, l'ecran dit "mesure en
cours", pas "vide".

### Ou ca vit

- `agent-child` detient l'objet `query` : lui seul peut appeler
  `mcpServerStatus()`. Il pilote la boucle de releve apres l'init et emet un
  message IPC (`mcp-etat`) portant `{etat, serveurs, raison}`.
- `supervisor` range cet etat dans l'observabilite de l'agent, a cote de ce qui
  vient de `system/init` mais SANS le melanger : deux origines, deux champs.
- `reconciliation` (D3) consomme le champ SETTLED. Un etat `mesure-en-cours` ou
  `non-mesure` gate D3 exactement comme la baseline absente gate D4/D5
  aujourd'hui - le motif existe deja, on le reutilise.

### Ce qui ne change pas

L'union + le flag d'instabilite livres avec l'ecran de visibilite restent en
place. Ils deviennent une defense en profondeur, plus la parade principale.

## Falsifiabilite prevue (PHASE 2)

Trois leviers, trois facons de mentir differentes :

- **`pont-mcp-instrument-cliche`** : l'instrument retombe sur
  `system/init.mcp_servers` au lieu de la lecture settled. LE vecteur du sens
  rassurant doit rougir : un agent qui herite REELLEMENT ne doit jamais pouvoir
  s'afficher isole. Deterministe des que le decor ambiant est la (sinon NON
  MESURE, jamais vert de circonstance).
- **`pont-mcp-liste-partielle`** : le critere de stabilite est reduit a "aucun
  pending" (la faute exacte que ma sonde a commise). Le vecteur doit rougir sur
  la lecture `init+0ms`, qui est terminale et incomplete.
- **`pont-mcp-fenetre-muette`** : au-dela de la fenetre, l'instrument rend 0 au
  lieu de `non-mesure`. Le vecteur doit rougir - c'est la forme degeneree
  interdite : une mesure portant sur zero serveur echoue, elle ne passe pas au
  vert.

Vecteur POSITIF exige par l'ordre, sur session reelle : agent non isole, ambiant
reellement connecte -> l'instrument doit rapporter au moins un ambiant
`connected`, et le pont ne doit JAMAIS afficher "isole".

## Questions ouvertes (a trancher avant que je code)

- **Q1 - Quand mesure-t-on ?** Ma reco : au demarrage de session (une passe
  jusqu'a stabilisation ou fenetre ecoulee), puis a la demande (ouverture de
  l'ecran du pont). PAS de sondage permanent : ce sont des requetes de controle,
  gratuites en tokens mais pas en bruit.
- **Q2 - Faut-il AUSSI comparer a un attendu ?** Pour un agent Roster isole,
  l'attendu est connaissable (roster-bus + declares). Verifier
  `observe ⊇ attendu` donnerait une detection immediate, sans attendre la
  fenetre. Ma reco : NON dans ce lot. Ca ne remplace pas la fenetre (au montage
  2, l'attendu etait satisfait des `init+0ms` alors que 14 serveurs
  manquaient), et ca ajouterait un second critere a maintenir.
- **Q3 - Que devient un agent ARRETE ?** Pas de session, donc pas de lecture
  possible. Ma reco : `non-mesure` avec la raison "agent arrete", jamais la
  derniere valeur connue - un etat qui survit a son evenement est exactement ce
  qu'on traque ailleurs.
- **Q4 - Les 6 `needs-auth`.** Ils sont configures et non fonctionnels. Comptent-
  ils comme "herite" pour le pont ? Ma reco : OUI, ils sont dans la surface
  reelle de la session et un `needs-auth` peut devenir `connected` apres une
  authentification faite ailleurs. Mais ils sont a AFFICHER distinctement.
- **Q5 - La justification fausse dans `baseline.mjs` (point 5 de la sonde).**
  Correction du commentaire seul dans ce lot, ou lot separe avec re-examen de la
  forme de la baseline ? Ma reco : corriger le commentaire ici, puisque c'est ma
  mesure qui l'invalide et que la laisser serait laisser un piege ; re-examiner
  la baseline ailleurs.

## PERIMETRE DE CONTAMINATION (exigence Jarvis, 24/07)

"Une erreur d'instrument ne se limite jamais a l'endroit ou on l'a trouvee."
Voici ce qui a ete CONCLU a partir du comptage de `system/init.mcp_servers`.
Inventaire, pas correction - sauf le point 2, arbitre en Q5.

**1. `docs/CONTRACT-reconciliation.md`, section "Residu assume" - 4 affirmations,
dont 2 MESUREMENT FAUSSES.**

- "L'heritage MCP dans `system/init` est NON DETERMINISTE (15 a un run, 0 a cinq
  montages)" -> ce n'est pas l'HERITAGE qui est non deterministe, c'est le
  CLICHE. L'heritage, lui, est stable : 14 serveurs, 8 connected, sur 5
  montages sur 5.
- "Le declencheur est le fait de passer `mcpServers` programmatiquement
  (roster-bus) ; sans lui, 0 herite" -> **FAUX, mesure**. Sans aucun
  `mcpServers` : 14 connecteurs, 8 connected. Le declencheur reel est
  l'eligibilite de la session (auth abonnement), pas roster-bus.
- "`mcpServerStatus()` plante `ProcessTransport is not ready for writing` -> pas
  un fallback simple" -> **FAUX, mesure**. Elle fonctionne sur session vivante,
  9 montages sur 9 ; elle ne plante que sur session fermee.
- "L'absorption Sens 2 n'est PAS prouvable e2e tant que l'heritage est flaky, la
  baseline et l'agent echantillonnant le set flaky INDEPENDAMMENT" -> la premisse
  tombe avec le reste. Si le set est stable quand on le mesure settled, alors
  cette absorption redevient probablement prouvable e2e. **C'est la ou la
  contamination cesse d'etre une erreur de doc et devient une occasion** : un
  residu declare impossible depuis le 23/07 ne l'est peut-etre plus.

**2. `sidecar/src/baseline.mjs` - la justification de la forme du code.**
Lignes ~34-36 et ~100 : le motif "sans `mcpServers`, 0 herite" justifie le
montage d'un roster-bus local pour la representativite. Lignes ~146-153 : la
double capture + union est justifiee par "le set MCP herite de `system/init` est
NON DETERMINISTE". Corrige DANS CE LOT (commentaire seul, comportement inchange,
arbitrage Q5).

**3. `sidecar/src/reconciliation.mjs`, lignes ~180-182 et ~227-229.** Le meme
motif "non deterministe" justifie le passage de Sens 2 en NON MESURE via le flag
d'instabilite. La parade reste bonne en defense en profondeur ; sa RAISON est a
reecrire une fois cet instrument livre. Hors de ce lot.

**4. `docs/NON-VERIFIE.md`, entree "Pont D3"** - deja corrigee le 24/07 avec les
mesures (MAJ isolation MCP).

**5. `docs/CONCEPTION-isolation-mcp.md`, phase 1 sections 3 et 4** - deja
annotees "RESOLU EN PHASE 2", l'ancien texte laisse en l'etat avec son renvoi.

**Ce que l'inventaire ne couvre pas** : les conclusions tirees ORALEMENT ou dans
des rapports peers a partir de la meme sonde, qui ne laissent pas de trace dans
l'arbre. Il n'y a pas de mecanisme pour les retrouver.

## Cout

Sonde : 11 montages de session reelle, tours "ping" interrompus, aucune sortie
modele significative. L'instrument propose n'ajoute aucun token : `mcpServerStatus()`
est une requete de controle. Il ajoute de la LATENCE d'affichage (~6 s au
demarrage), et c'est le compromis explicitement valide : un panneau qui met six
secondes a dire vrai vaut mieux qu'un panneau qui ment tout de suite.
