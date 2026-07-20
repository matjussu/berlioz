# Acces mobile

CONSULTER depuis le mobile, EDITER depuis le bureau. La vue mobile ne peut
rien modifier : aucune route d'ecriture n'existe dans son serveur.

## Activation

Le serveur n'ecoute PAS par defaut. Il faut l'activer explicitement depuis
le bureau, et l'interface indique clairement quand il ecoute.

## Appairage (mecanisme valide par Matteo)

1. Le poste affiche un code court a usage unique (valable 5 minutes).
2. Le code est saisi une fois sur le telephone.
3. L'appareil reste autorise jusqu'a revocation depuis le bureau.

Pas de mot de passe, pas de compte. Le code est a USAGE UNIQUE : une
seconde saisie echoue, meme dans la fenetre de validite. Un code affiche
mais jamais saisi expire - il ne reste pas valable indefiniment.

Les appareils autorises sont listes au bureau et revocables un par un. Un
appareil revoque reste visible avec sa date : on garde la trace plutot que
de faire disparaitre.

Le jeton de l'appareil n'est jamais stocke en clair, seulement son
empreinte.

## Aucune donnee sans appairage

Meme sur le reseau local : le WiFi n'est pas une frontiere de confiance.
Seul l'etat du systeme est lisible sans appairage - sans cela, un telephone
non appaire ne pourrait pas distinguer "poste eteint" de "pas encore
appaire".

## Les trois etats

- **poste eteint** : meme la sentinelle ne repond pas. Rien ne peut etre
  relance a distance ; il faut allumer le poste.
- **Roster arrete, poste allume** : la sentinelle repond. C'est le seul
  etat ou une relance a distance a du sens.
- **en marche** : consultation normale.

Jamais d'ecran vide ni de chargement infini : chacun de ces etats porte un
message explicite.

## Acces depuis l'exterieur (documente, pas integre)

A domicile, rien a faire au-dela d'autoriser l'acces sur le reseau local.

Depuis l'exterieur, passer par un tunnel prive et chiffre entre le
telephone et le poste (reseau prive maille type WireGuard/Tailscale). Les
donnees ne transitent alors par aucun hebergeur tiers, ce qui preserve la
promesse local-first.

ETAPE OPTIONNELLE, jamais requise pour l'usage a domicile. Ne jamais
exposer directement le port sur Internet.
