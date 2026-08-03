# Où vit la preuve d'identité d'un agent non hébergé

> Instruction, pas conception validée. Écrite par Claudette le 03/08/2026 sur l'ordre
> `2026-08-03-1255`, après l'arbitrage de Matteo du 03/08 à 12h50 retenant la **voie 2** de
> `BACKLOG.md` 4.0bis - l'enregistrement par agent non hébergé.
>
> **Aucune ligne de code n'accompagne ce document.** Il existe parce que la question « où vit la
> preuve d'identité » doit être tranchée avant qu'on en écrive une.

---

## 1. La correction qui commande le reste : mon propre précédent était faux

J'ai proposé le 02/08 « un participant enregistré par agent non hébergé, **sur le modèle du
destinataire suivi** ». Jarvis l'a relayé, l'ordre l'a repris. **Mesuré aujourd'hui, ce précédent ne
porte aucune identité.**

```
supervisor.mjs:235   export const DESTINATAIRES_SUIVIS = ["claudette"];
supervisor.mjs:702   bus.register(slug, { kind: "service", dir: WORKSPACE/services/<slug> })
```

Une constante en dur, un dossier créé au démarrage, et rien d'autre. Le destinataire suivi n'a ni
secret, ni jeton, ni vérification : **il ne s'authentifie jamais, on lui écrit**. C'est un précédent
de **routage** - il prouve que le bus sait porter un participant qui n'est pas un process enfant -
et pas un précédent d'**identité**.

Bâtir la voie 2 « sur son modèle » aurait donc consisté à ajouter un nom dans une liste et à
appeler ça une preuve. C'est exactement le piège que l'ordre demande d'éviter, sous une autre
forme : au lieu de lire l'agent dans la charge utile, on l'aurait lu dans une liste que n'importe
quel appelant peut invoquer.

**Le vrai précédent existe, et il est ailleurs.**

---

## 2. Les trois mécanismes d'identité du produit, mesurés

| mécanisme | où vit le secret | par qui | vérification | ce qu'il prouve |
|---|---|---|---|---|
| **sentinelle** | `~/.roster-sentinelle/secret`, hors workspace, mode 0600 | un seul, global | `fourniSecret !== secret()` (`sentinel.mjs:691`) | qu'on possède LE secret, pas qui on est |
| **appairage mobile** | `WORKSPACE/services/mobile/appareils.json` - **le hash seul** (`jeton_hash`, sha256) | un par appareil | recherche du hash parmi les appareils non révoqués (`pairing.mjs:135`) | **quel appareil** appelle |
| **canal IPC d'un agent hébergé** | rien à stocker : l'identité EST le canal | un par process enfant | le superviseur impose `agent` depuis le canal (`supervisor.mjs`, vecteur C1) | **quel agent** appelle, par construction |
| *(pour mémoire)* `claude-peers` | aucun | - | aucune | rien : `generateId()` tire 8 caractères au hasard et les attribue au PID (`broker.ts:198`). C'est un annuaire, pas une identité |

**L'appairage mobile est la forme demandée, et elle tourne en production depuis le 22/07** : un
enregistrement par porteur, un secret que le produit ne stocke jamais en clair, une révocation, et
un second niveau borné dans le temps pour les gestes qui engagent.

---

## 3. Le critère de l'ordre, et pourquoi il faut le reformuler

L'ordre demande : *un agent doit-il pouvoir poser même quand Berlioz vient de redémarrer ?*

**« Poser quand Berlioz est à terre » n'a pas de sens et il faut le dire.** C'est le superviseur qui
écrit le magasin : l'exiger reviendrait à demander qu'un magasin s'écrive sans son écrivain. Aucun
emplacement de secret ne change ça.

**« Poser après un redémarrage, sans nouvelle cérémonie » est le vrai critère**, et il est satisfait
par **n'importe quel fichier sur disque** - dans le workspace comme ailleurs. Il ne départage donc
pas les deux emplacements, contrairement à ce que je supposais en le posant.

**Le critère qui départage vraiment est ailleurs, et il n'avait pas été énoncé** : le secret doit
survivre au redémarrage de **l'AGENT**, pas de Berlioz. Un agent non hébergé est une session
relancée à la main, effacée par un `/clear`. Si son secret vit en mémoire de session, il est perdu
au premier effacement - et l'agent redevient muet sans que personne le sache.

---

## 4. Ce que chaque emplacement coûte

### Dans le workspace, sur la forme de `appareils.json`

- **Survit au redémarrage de Berlioz** : fichier relu au démarrage, comme les appareils mobiles.
- **Ne stocke que le hash** : le produit ne détient jamais le secret, seulement de quoi le
  reconnaître. C'est déjà vrai pour les appareils.
- **Se perd avec le workspace** - et c'est sans conséquence *ici* : le magasin des arbitrages y vit
  aussi. Perdre le workspace, c'est perdre les questions avant de perdre le droit d'en poser.
- **N'ouvre aucune porte d'exécution** si le dossier reste hors de `agents/` : la propriété « suivi,
  jamais lancé » tient par le chemin, pas par une garde - `startAgent` exige
  `WORKSPACE/agents/<slug>/` et jette sinon. Le levier `suivi-enregistre-comme-agent` existe déjà
  pour prouver que cette propriété sait manquer.
- **Un seul endroit où vit l'état d'identité**, donc une seule règle de révocation à tenir.

### Hors du workspace, comme la sentinelle

- **Survit à la perte du workspace** - propriété réelle et **inutile ici**, pour la raison ci-dessus.
- **Motif d'origine non transposable** : le secret de la sentinelle vit dehors parce qu'elle doit
  fonctionner *quand Berlioz est mort*. Poser un arbitrage n'a pas ce besoin, puisque c'est
  impossible dans ce cas.
- **Crée un second magasin d'identité** à côté de celui des appareils : deux endroits, deux règles
  de révocation, et un jour deux vérités - le motif qu'on a passé la soirée du 02/08 à retirer
  ailleurs.

### Recommandation

**Dans le workspace, sur la forme de `appareils.json`.** L'extériorité ne se justifie que pour ce
qui doit fonctionner quand Berlioz est mort ; ce n'est pas le cas ici, et elle coûte un second
magasin d'identité.

**Contre-argument à peser, il est réel** : cela met dans le même fichier-frère les appareils
*humains* et les agents *logiciels*, deux natures qui n'ont pas la même durée de vie ni le même
geste de révocation. Deux fichiers voisins sous `services/` valent mieux qu'un fichier commun, pour
la même raison que les approbations et les arbitrages ne se fondent pas dans une liste à l'écran.

---

## 5. Ce que la voie 2 ne couvre pas - à écrire dans le code, pas à découvrir

- **Un secret par agent règle l'usurpation entre agents connus. Il ne dit rien d'une fuite.**
  Qui lit le fichier de secret d'un agent peut poser en son nom. Ce n'est pas une régression - le
  secret de la sentinelle et le jeton d'un appareil ont exactement la même propriété - mais ça doit
  être écrit à côté de la valeur, comme la portée l'est déjà sur le relevé d'arbre.
- **Il ne dit rien de ce qu'un agent légitime pose.** Un agent qui pose dix questions inutiles est
  authentifié et bruyant : c'est le cycle de vie du lot 4 qui traite ça, pas l'identité.
- **La comparaison doit être à temps constant.** La sentinelle compare avec `!==`
  (`sentinel.mjs:691`) : c'est une dette existante, elle est acceptable sur un secret local mais
  **ne doit pas être recopiée** dans un mécanisme neuf.
- **Il faut un geste de création et un geste de révocation**, sinon on aura un secret qu'on ne peut
  ni renouveler ni retirer. L'appairage mobile a les deux ; c'est la partie de son modèle qu'il ne
  faut pas oublier en copiant le stockage.

---

## 6. La question ajoutée par Jarvis : que devient une question soulevée pendant que Berlioz est à terre

Elle est **dans le périmètre**, et la moitié de la réponse est déjà écrite.

**Côté agent hébergé, le contrat existe** : l'outil rend l'échec avec son motif et une consigne
(`agent-child.mjs:312`) -

> `ECHEC : l'arbitrage n'a PAS ete pose (…). Dis-le dans ton resume plutot que de continuer comme
> s'il l'etait.`

C'est le repli « il le sait », et **il doit tenir à l'identique pour un agent non hébergé** : l'appel
échoue, visiblement, avec son motif. **Aucune file silencieuse** - même arbitrage que celui de
`/order`, où mettre en attente rendrait l'incomplétude invisible.

**Mais « le dire dans son résumé » n'est pas une trace durable, et c'est le trou qui reste.** Si la
session est effacée, la question meurt avec elle. Ce qui manque n'est pas une file dans Berlioz -
elle ferait exactement ce qu'on refuse - mais une **trace côté agent**, dans son propre journal.

C'est de la discipline d'agent, pas du produit : ça s'écrit dans nos `CLAUDE.md` respectifs, et ça
ne demande aucun code ici. **À dispatcher comme tel plutôt qu'à porter par Berlioz.**

---

## 7. Ce qui reste non mesuré

- **Aucun geste de création de secret n'a été conçu ici.** Qui le génère, où l'agent le lit, et
  comment il arrive chez lui la première fois - c'est le prochain point dur, et il est du même
  ordre que le code d'appairage mobile (un code court, présenté une fois, échangé contre un jeton).
- **Le coût de la révocation d'un agent** n'est pas mesuré : révoquer un appareil est immédiat,
  révoquer un agent qui tourne signifie qu'il découvrira son refus au prochain appel, sans être
  prévenu.
