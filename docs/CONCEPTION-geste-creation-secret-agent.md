# Comment le secret d'un agent non hébergé naît, arrive et se révoque

> Instruction, pas conception validée. Écrite par Claudette le 03/08/2026 sur l'ordre
> `2026-08-03-1310`. **Aucune ligne de code.**
>
> Suite de `CONCEPTION-preuve-identite-agents-externes.md`, qui a tranché l'emplacement (dans le
> workspace, fichier voisin d'`appareils.json`) et laissé ouvert le geste de création.

---

## 1. La mesure qui ferme une branche entière

Jarvis proposait une troisième voie : ni fichier possédé ni secret, mais un **canal établi** qui
porterait l'identité - sur le modèle du canal IPC, qui l'impose par construction pour un agent
hébergé.

**Mesuré, indépendamment des deux côtés :**

```
PID 2143    uid 1000    claude (Jarvis)
PID 5390    uid 1000    claude (Claudette)
PID 324470  uid 1000    node .../sidecar (le superviseur)
témoin      la machine porte d'autres UID : 0, 101, 102, 105, 990, 991, 996, 1000
```

**Les trois processus partagent l'UID 1000.** Le témoin compte autant que la mesure : la sonde
savait distinguer des UID, donc « tout le monde a le même » n'est pas un artefact de lecture.

**Conséquence : aucun mécanisme de transport ne peut nous distinguer.** Ni les permissions de
fichier - nous lisons les mêmes -, ni un identifiant de pair sur socket, qui rendrait `1000` pour
l'un comme pour l'autre. Le canal IPC d'un agent hébergé ne prouve pas une identité *système* : il
prouve que le superviseur a lui-même **créé** ce process et sait donc qui est au bout. Un canal
établi entre deux processus déjà vivants n'a pas cette propriété.

**Un secret partagé est donc inévitable**, et la question qui reste est bien celle de ce lot.

---

## 2. « Stocké » contre « relu » : ce qui survit à quoi, mesuré

Trois durées de vie, et il faut les nommer parce qu'on les confond :

| ce qui porte le secret | survit à `/clear` | survit au redémarrage du terminal | survit au redémarrage de la machine |
|---|---|---|---|
| le contexte de conversation | **non** | non | non |
| la mémoire d'un serveur MCP | **oui** | non | non |
| un fichier sur disque | oui | oui | oui |

**La ligne du milieu est mesurée, pas déduite** : mon serveur MCP `claude-peers` porte le PID 5469,
démarré le 31/07 à 21h02, **toujours vivant après plusieurs `/clear`** - dont celui d'hier 17h54,
enregistré dans le `CLAUDE.md` de Jarvis avec ce même PID. Un `/clear` réinitialise la conversation,
pas le processus.

**Mais la ligne du milieu ne suffit pas, et elle ne se suffit pas à elle-même** : un secret tenu en
mémoire de serveur MCP doit bien y être arrivé, donc avoir été lu quelque part au démarrage. Elle
**retombe sur la ligne du bas**. Il n'y a pas trois options, il y en a une : **un fichier**.

**Et « relu à chaque appel » se justifie deux fois, pas une.** La première raison est la durée de
vie. La seconde n'a rien à voir et compte autant : **c'est ce qui rend la révocation et la rotation
effectives sans redémarrer l'agent.** Un secret lu une fois au démarrage et gardé en mémoire
continuerait de fonctionner après avoir été révoqué - un droit qui survit à l'événement qui l'a
retiré, motif déjà payé quatre fois ici.

---

## 3. Le geste de création : deux précédents, et ils ne répondent pas à la même situation

| précédent | qui détient | qui vérifie | cérémonie |
|---|---|---|---|
| **sentinelle** | elle-même | elle-même | **aucune** : `secret()` génère le fichier s'il est absent, mode 0600 |
| **appairage mobile** | l'appareil | Berlioz | un **code court**, émis par le vérifieur, présenté par le porteur, échangé contre un jeton |

La sentinelle n'a aucune cérémonie **parce que le détenteur et le vérifieur sont le même
programme**. Ce n'est pas notre cas : l'agent détient, Berlioz vérifie. Le précédent applicable est
donc le second - sauf que la cérémonie mobile suppose **un humain qui porte un code d'un écran à
l'autre**, et personne ne veut taper un code dans le terminal d'un agent à chaque enrôlement.

### Trois formes, et la première est la bonne pour une raison qui dérange

**(a) Berlioz écrit le fichier de l'agent.** Quand Matteo enregistre un agent depuis le bureau,
Berlioz génère le secret, écrit `~/.berlioz/agents/<slug>/secret` en 0600, et ne garde que le hash
dans son workspace. L'agent n'a qu'à lire. **Aucune cérémonie, aucun code à porter.**

C'est possible **exactement parce que nous partageons l'UID** - Berlioz peut écrire dans le home de
l'agent. Autrement dit : **le fait qui rend la protection faible est celui qui rend la cérémonie
gratuite.** Il faut le dire dans cet ordre, sinon on présentera la simplicité comme une élégance de
conception alors qu'elle est une conséquence de la promiscuité.

**(b) L'agent génère et déclare son secret.** Circulaire : pour que Berlioz accepte la déclaration,
il faudrait déjà savoir qui déclare.

**(c) Code d'enrôlement à usage unique**, forme mobile exacte. Seule voie si un jour Berlioz et
l'agent cessent de partager l'UID - donc **la voie à garder en tête, pas à écrire aujourd'hui**.
Elle coûte une saisie humaine par agent et par renouvellement.

**Recommandation : (a), avec (c) nommé comme le chemin de sortie** le jour où les UID se séparent.

---

## 4. La révocation, conçue en même temps

- **Révoquer** = retirer le hash du fichier du workspace. Effet immédiat sur l'appel suivant,
  **grâce au « relu à chaque appel »** - c'est la seconde justification de la section 2.
- **Renouveler** = écrire un nouveau secret et remplacer le hash. Même chemin que la création.
- **L'agent l'apprend au prochain appel, jamais avant.** Aucun push, exactement comme un appareil
  mobile révoqué. Le refus doit donc porter son motif - « secret inconnu ou révoqué » - sinon
  l'agent lira une panne là où il y a une décision.
- **Le fichier côté agent n'est pas effacé par la révocation** : Berlioz ne va pas nettoyer le home
  d'un agent. Un secret révoqué reste donc sur disque, inerte. À dire, sinon quelqu'un conclura de
  sa présence qu'il est valide.

---

## 5. Ce que la solution retenue ne couvre pas

- **L'UID partagé rend le secret lisible par l'autre agent et par tout ce qui tourne sous cet
  utilisateur.** Le mécanisme distingue des agents **qui coopèrent** ; il ne défend contre aucun
  processus local hostile. Ce n'est pas une régression - la sentinelle et les jetons mobiles ont
  déjà cette propriété - mais **c'est la première fois qu'on la pose entre deux agents qui
  pourraient avoir intérêt à se distinguer**, et ça doit être écrit à côté de la valeur, pas
  seulement ici.
- **Aucune protection contre la perte de contrôle du compte.** Qui a le compte a tout.
- **Poser reste impossible quand Berlioz est à terre**, quel que soit le secret : c'est le
  superviseur qui écrit le magasin.
- **Le secret ne doit pas partir dans une sauvegarde ou un dossier synchronisé.** Le vault vit sur
  `/mnt/c`, donc côté Windows ; `~/.berlioz` doit rester dans le système de fichiers Linux et hors
  de tout dossier répliqué. C'est une contrainte de chemin, elle se vérifie une fois et se casse en
  silence.
- **La comparaison doit être à temps constant.** La sentinelle compare avec `!==`
  (`sentinel.mjs:691`) : dette existante, acceptable sur un secret local, **elle ne se recopie
  pas**.

---

## 6. Ce qui reste à trancher avant le lot de code

1. **Un secret par agent, ou un secret par agent ET par machine ?** Aujourd'hui il n'y a qu'une
   machine ; poser la question maintenant coûte une ligne, la poser après coûte une migration.
2. **Que se passe-t-il si le fichier est absent au démarrage de l'agent ?** Il doit le dire et
   continuer sans pouvoir poser - jamais échouer silencieusement, et jamais s'en fabriquer un.
3. **Le nom du fichier de hash dans le workspace** : voisin d'`appareils.json`, pas le même - les
   deux natures n'ont ni la même durée de vie ni le même geste de révocation.
