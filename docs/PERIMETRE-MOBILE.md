# Ce que le telephone permet, et ce qu'il ne permet pas

Etabli le 2026-07-31, apres la demande de Matteo : « il faut que j'aie tous les
droits pour mon telephone, en tout cas tous les droits qui me sont importants
dans l'application ».

**Pourquoi ce document existe.** « Tous les droits qui me sont importants » n'est
verifiable par personne sans une liste. Sans elle, chacun garde en tete un
perimetre different, et on decouvre le manque en usage - c'est exactement ce qui
s'est passe le 31/07 a 13h23, quand Matteo a constate qu'il pouvait regarder ses
agents sans jamais les allumer.

**Perimetre de ce document** : la vue mobile, c'est-a-dire `sidecar/src/mobile/`.
Il ne dit rien du bureau. Le tableau des routes est DERIVE du manifeste
(`expose.mjs`), pas recopie a la main : une route ajoutee sans mettre ce
document a jour se verra, parce que les deux comptes divergeront.

---

## Les 21 routes exposees, telles que le manifeste les declare

| route | niveau | jeton exige |
|---|---|---|
| `GET/HEAD /` | lecture | aucun |
| `GET/HEAD /index.html` | lecture | aucun |
| `GET/HEAD /style.css` | lecture | aucun |
| `GET/HEAD /manifest.json` | lecture | aucun |
| `GET/HEAD /icone-192.png` | lecture | aucun |
| `GET/HEAD /icone-512.png` | lecture | aucun |
| `GET/HEAD /status-agent.mjs` | lecture | aucun |
| `POST /api/appairage` | action | aucun |
| `GET/HEAD /api/etat` | lecture | aucun |
| `GET/HEAD /api/projets` | lecture | lecture |
| `GET/HEAD /api/projet` | lecture | lecture |
| `GET/HEAD /api/attente` | lecture | lecture |
| `GET/HEAD /api/agents` | lecture | lecture |
| `GET/HEAD /api/planning` | lecture | lecture |
| `GET/HEAD /api/confort` | lecture | lecture |
| `GET/HEAD /api/asset` | lecture | lecture |
| `GET/HEAD /api/sentinelle/lien` | action | action |
| `POST /api/agent/eteindre` | action | action |
| `POST /api/agent/rallumer` | action | action |
| `POST /api/agent/confort` | action | action |
| `POST /api/approbation` | action | action |

Trois niveaux d'acces, et ils ne se recouvrent pas :

- **aucun jeton** : la coquille et l'etat. Un telephone pas encore appaire doit
  pouvoir afficher la page qui lui demande un code, et distinguer « poste
  eteint » de « pas encore appaire ».
- **jeton de lecture** : obtenu par appairage (code a usage unique affiche sur
  le poste). Tout ce qui est donnee de travail.
- **jeton d'action** : accorde SEPAREMENT, et borne dans le temps ou permanent.
  Lire n'est pas agir.

---

## CE QUE LE TELEPHONE PERMET

**Voir**
- les projets de la machine, et le tableau de bord de chacun ;
- les agents, avec leur etat distingue en trois : au travail, au repos, arrete
  (plus demarrage et erreur) ;
- le planning, c'est-a-dire les ordres de la flotte, les bloques en tete avec
  leur raison ;
- ce qui attend un humain, sur l'accueil : les approbations en attente, **y
  compris celles d'agents sans ordre** ;
- les apercus d'assets d'un projet.

**Agir** (jeton d'action exige)
- allumer et eteindre un agent - avec confirmation en deux temps si l'agent
  travaille, parce qu'on interrompt alors un tour ;
- **repondre a une approbation**, approuver ou refuser, avec confirmation ;
- **regler le confort d'un agent** : modele et effort. Les valeurs proposees
  sont MESUREES par le serveur, jamais ecrites dans la page ;
- obtenir le lien de secours de la sentinelle, a mettre en favori.

---

## CE QUE LE TELEPHONE NE PERMET PAS, ET POURQUOI

**Les DROITS d'un agent** (`allowed_tools`). C'est la seule ligne de partage du
modele : `champs-agent.mjs` classe les champs en « confort » et « droits », et
le mobile n'atteint que le premier. Un `allowed_tools` elargi depuis un
telephone perdu changerait ce qu'un agent a le droit de faire sur la machine,
sans que personne soit devant. **Arbitrage Matteo du 22/07, non rouvert.**

**S'accorder a soi-meme le droit d'agir.** Le second niveau ne s'obtient
aujourd'hui que depuis le bureau. C'est un TROU CONNU sur une installation sans
ecran (voir plus bas), pas une decision - mais la forme de sa reparation est un
sujet de securite, pas d'ergonomie.

**Creer ou supprimer un agent, un projet, un ordre.** Aucune route. Le telephone
pilote ce qui existe, il ne fabrique pas la structure.

**Lire une conversation d'agent, ou lui ecrire.** Arbitrage Matteo : la
communication reste sur Telegram. Ce n'est pas un manque, c'est un partage
assume entre deux surfaces.

**Les commandes natives (`/clear`, etc.).** Meme arbitrage.

**Relancer Berlioz depuis la page.** Structurellement impossible : cette page
est servie PAR Berlioz. Ce qui existe a la place est le lien de secours vers la
sentinelle, a mettre en favori pendant que tout repond. Voir `NON-VERIFIE.md`.

---

## LE TROU CONNU : l'octroi du droit d'agir

`accorderAgir` n'est appelable que depuis `MobilePanel.tsx`, donc depuis le
bureau. Or **le bureau ne peut pas s'ouvrir sur une installation sans ecran** -
mesure du 31/07 : le gestionnaire systemd utilisateur ne porte ni `DISPLAY` ni
`WAYLAND_DISPLAY`. Sur cette installation-la, le droit d'agir ne s'obtenait donc
par aucun chemin, et Matteo a ete debloque a la main.

**Le defaut n'est PAS universel** : sur une machine avec ecran, le bureau existe
et l'octroi fonctionne. Ce qui est casse, c'est Berlioz sans ecran.

**Deux bornes de conception, etablies avant de chercher une forme** :

1. Le second niveau ne peut pas s'accorder par une route du MEME systeme de
   jetons. Classee `action`, elle est inutile - elle exige deja ce qu'elle
   accorde. Classee `lecture`, elle annule le second niveau - tout appareil
   appaire se l'accorderait.
2. Si le fondement du second niveau est une ASYMETRIE PHYSIQUE (accorder demande
   d'etre devant la machine), alors un mecanisme moins couteux est moins
   asymetrique, donc n'est plus un second niveau.

Ce qui reste entre les deux est etroit, et c'est une bonne nouvelle.

---

## Comment tenir ce document a jour

Il est verifie par `verify/mobile-droits.verif.mjs` pour les gestes, et le
tableau des routes se regenere par :

```
node -e 'import("./sidecar/src/mobile/expose.mjs").then(({EXPOSE}) =>
  EXPOSE.forEach(e => console.log(e.methodes.join("/"), e.chemin, e.niveau, e.jeton)))'
```

Une route ajoutee sans mise a jour d'ici laisse un ecart entre le manifeste et
ce document. C'est le seul endroit ou la liste est en francais et rangee par
intention plutot que par chemin - et c'est ce qui la rend lisible par quelqu'un
qui veut savoir ce qu'il peut faire, pas ce qui est joignable.
