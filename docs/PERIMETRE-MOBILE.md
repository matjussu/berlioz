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

## Les 24 routes exposees, telles que le manifeste les declare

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
| `GET/HEAD /api/canaux` | lecture | lecture |
| `GET/HEAD /api/asset` | lecture | lecture |
| `GET/HEAD /api/sentinelle/lien` | action | action |
| `POST /api/agir/reclamer` | action | **lecture** |
| `POST /api/agent/eteindre` | action | action |
| `POST /api/agent/rallumer` | action | action |
| `POST /api/agent/confort` | action | action |
| `POST /api/approbation` | action | action |
| `POST /api/canal/relancer` | action | action |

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
- les apercus d'assets d'un projet ;
- **l'etat REEL des canaux Telegram** : le verdict d'ecoute (vivante, endormie,
  arretee, non mesuree), la date du dernier message, la derniere erreur telle
  que le connecteur l'a nommee.

**Agir** (jeton d'action exige)
- allumer et eteindre un agent - avec confirmation en deux temps si l'agent
  travaille, parce qu'on interrompt alors un tour ;
- **repondre a une approbation**, approuver ou refuser, avec confirmation ;
- **regler le confort d'un agent** : modele et effort. Les valeurs proposees
  sont MESUREES par le serveur, jamais ecrites dans la page ;
- obtenir le lien de secours de la sentinelle, a mettre en favori ;
- **relancer un canal Telegram**. C'est le geste demande par Matteo le 31/07 :
  « Telegram est ma facon de communiquer avec l'agent, si ce dernier a un
  probleme je perds le contact sans rien pouvoir faire ». LE CANAL QUI REPARE
  NE DOIT PAS ETRE LE CANAL CASSE - cette page ne depend pas de Telegram.

---

## CE QUE LE TELEPHONE NE PERMET PAS, ET POURQUOI

**Les DROITS d'un agent** (`allowed_tools`). C'est la seule ligne de partage du
modele : `champs-agent.mjs` classe les champs en « confort » et « droits », et
le mobile n'atteint que le premier. Un `allowed_tools` elargi depuis un
telephone perdu changerait ce qu'un agent a le droit de faire sur la machine,
sans que personne soit devant.

**ETAT DE LA DECISION, ET IL N'EST PAS TRANCHE** - cette ligne a d'abord ete
ecrite « arbitrage Matteo du 22/07, non rouvert », et c'etait faux le jour meme
ou je l'ecrivais.

- Ce qui est VRAI : l'arbitrage du 22/07 existe, et le code s'y conforme
  aujourd'hui - aucune route mobile n'ecrit un champ classe « droits ».
- Ce qui etait FAUX : « non rouvert ». Le 31/07, Matteo a dit vouloir beaucoup
  plus de controle depuis son telephone, et le backlog l'inscrit en 7.3 sous
  **NE PAS DURCIR**.

**Deux questions distinctes, et les confondre serait ma propre imprecision.** Le
point 7.3 porte sur le fait de ne pas poser de GARDE contre la fuite de
`allowed_tools` en LECTURE - il constate qu'une telle fuite ne fait rougir aucune
suite, et refuse qu'on construise contre la direction annoncee. Il ne dit pas
que le telephone doit pouvoir ECRIRE les droits. La question ouverte est donc :
jusqu'ou va « plus de controle », et l'ecriture des droits en fait-elle partie.

**En attendant une reponse** : le comportement decrit ci-dessus est l'etat
courant, pas une decision definitive. Ne pas s'en servir pour refuser une
demande - la question est posee a Matteo depuis le 31/07.

**S'accorder le droit d'agir SANS second facteur.** Un appareil appaire ne peut
pas se donner l'action tout seul : il lui faut un code emis par la sentinelle
(voir plus bas). Le jeton de lecture ne suffit pas, et c'est la seule ligne du
tableau ou le jeton exige est plus faible que le niveau - lire la justification
dans le manifeste avant d'y toucher.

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

## L'OCTROI DU DROIT D'AGIR (trou ferme le 31/07 a 15h)

`accorderAgir` n'est appelable que depuis `MobilePanel.tsx`, donc depuis le
bureau. Or **le bureau ne peut pas s'ouvrir sur une installation sans ecran** -
mesure du 31/07 : le gestionnaire systemd utilisateur ne porte ni `DISPLAY` ni
`WAYLAND_DISPLAY`. Sur cette installation-la, le droit d'agir ne s'obtenait donc
par aucun chemin, et Matteo a ete debloque a la main.

**Le defaut n'est PAS universel** : sur une machine avec ecran, le bureau existe
et l'octroi fonctionne. Ce qui est casse, c'est Berlioz sans ecran.

**LA FORME RETENUE** (arbitrage Matteo, 31/07 14h42) : la sentinelle emet sur sa
page un code a usage unique et borne dans le temps, prefixe `AGIR-`. Le
telephone le saisit dans Berlioz, qui l'echange contre le droit d'agir.

Pourquoi ca tient, alors que les deux bornes ci-dessous ferment presque tout :
la sentinelle porte une asymetrie **d'une autre nature** que les jetons du
mobile - la possession de son secret, qui permet deja d'arreter et de relancer
Berlioz. **L'autorite existait ; elle etait mal cablee.** On n'en a pas fabrique
une, on a branche celle qui etait la.

Ce que la sentinelle NE FAIT PAS, et c'est ce qui garde son independance : elle
n'ecrit rien dans le workspace de Berlioz, ne connait aucun appareil, ne sait
pas ce qu'est un jeton mobile. Berlioz lit son dossier ; jamais l'inverse.
L'usage unique est tenu par Berlioz, sous forme d'empreinte.

**REVOCATION, et elle est DOUBLE** - le dire en une moitie serait faux :
- revoquer l'appareil retire la lecture ET l'action ;
- faire tourner le secret de la sentinelle (`rm ~/.roster-sentinelle/secret` puis
  redemarrage) retire le pouvoir de s'en re-accorder.

Le droit accorde est PERMANENT, delibere : borner dans le temps protegerait d'un
telephone vole qui garderait le droit, or ce meme telephone porte le lien de
secours et peut se re-emettre un code quand il veut. Borner ne couterait qu'a
l'utilisateur legitime. Ce serait du theatre.

**Les deux bornes de conception, etablies avant de chercher une forme, et que
la solution retenue respecte** :

1. Le second niveau ne peut pas s'accorder par une route du MEME systeme de
   jetons. Classee `action`, elle est inutile - elle exige deja ce qu'elle
   accorde. Classee `lecture`, elle annule le second niveau - tout appareil
   appaire se l'accorderait.
2. Si le fondement du second niveau est une ASYMETRIE PHYSIQUE (accorder demande
   d'etre devant la machine), alors un mecanisme moins couteux est moins
   asymetrique, donc n'est plus un second niveau.

Ce qui reste entre les deux est etroit, et c'est ce qui a permis de trouver vite.

**CE QUI RESTE OUVERT, plus large que l'octroi** : la creation d'un agent, d'un
projet ou d'un ordre n'existe toujours que sur le bureau, donc nulle part sur
une installation sans ecran. L'octroi etait le symptome le plus urgent, pas la
famille entiere. Enonce a traiter : « Berlioz doit etre pilotable sans ecran »,
au backlog.

---

## Ce qui est MESURE d'un canal, et ce qui ne l'est pas

**On n'affiche pas « canal configure ».** Ca ne veut rien dire au moment ou ca
casse. Le mode de panne classique d'un bot Telegram est une ECOUTE MORTE QUI
GARDE TOUTES LES APPARENCES D'UN CANAL CONFIGURE - deux causes vecues sur le
canal de Jarvis : une boucle qui s'endort sans que rien ne le signale, et deux
ecoutes concurrentes sur le meme jeton (409) ou les messages partent chez
l'autre. Dans les deux cas la configuration est parfaite et le contact est
perdu.

| ce qui est rendu | comment c'est obtenu |
|---|---|
| verdict d'ecoute | DERIVE du `lastHeartbeat`, reecrit a chaque tour de boucle reussi |
| date du dernier message | posee quand un tour livre au moins un message |
| derniere erreur | RETENUE par le connecteur (elle etait emise et perdue) |
| `running` | rendu, mais il ne fait PAS le verdict |

**`running` est le drapeau qui ment**, et c'est pourquoi il ne decide de rien :
pose a `true` au demarrage, il ne redescend que sur un arret explicite ou trois
erreurs d'affilee. Une boucle suspendue le laisse a `true` pour toujours - il
dirait « en marche » au moment precis ou le contact est perdu.

Le seuil de sommeil est **derive, pas choisi** : `getUpdates` est appele avec
`timeout = 25`, donc un tour sain dure au plus ~26 s ; le seuil vaut trois fois
ce plafond. Si le plafond change, le seuil doit changer avec.

**Ce qui a du etre AJOUTE pour tenir cette promesse** : la derniere erreur et la
date du dernier message etaient EMISES en evenements et retenues par personne.
Un ecran qui arrive apres la panne - c'est-a-dire toujours - ne pouvait donc pas
dire pourquoi. Retenir ce qui existait deja n'ajoute aucun comportement.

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
