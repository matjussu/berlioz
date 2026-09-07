# Recette Lot 3 - Poste de travail (paliers 2-3, navigateur connecté)

Scénario de 3 gestes que Matteo demande à **Jarvis hébergé** (le cobaye) sur son
écran, dans **son propre Chrome connecté** (ses sessions, ses logins). But : voir
Jarvis ouvrir une page connectée, la lire par l'instantané d'accessibilité, et y agir.

Cette recette est la **première chose du retour de Matteo** : c'est elle qui mesure
l'ATTACHEMENT de l'extension (Chrome Windows -> relais WSL), la seule partie du lot
laissée NON MESURÉE (GATE). Tout le reste du pipeline est déjà prouvé (voir
`CONCEPTION-poste-de-travail.md` 7.5 : e2e sur un Chrome à moi, refs/clic/saisie/capture).

## Prérequis (installation, une fois)
1. Installer **« Playwright Extension »** dans le Chrome de Matteo (Web Store, id
   `mmlmfjhmonkocbjadbfplnigmagldckm`), cf `INSTALL-poste.md`.
2. Ouvrir le popup de l'extension et **connecter** au relais du poste (127.0.0.1, port
   par défaut 9333). Un clic.
3. Vérifier côté Jarvis : `poste_capacites` -> « Paliers 2-3 - Chrome connecté :
   DISPONIBLE (extension connectée) ». Si ça dit « extension Chrome non connectée », la
   connexion n'est pas faite (G6 : la raison est explicite, pas un blocage muet).

   Si le popup ne joint pas `127.0.0.1:P` depuis Windows : c'est le seul point à mesurer.
   Repli documenté : relancer le backend en `--host 0.0.0.0 --allowed-hosts <ip-wsl>`
   (à décider avec la mesure écrite, cf conception 7.6).

## Les 3 gestes

1. **Ouvrir une page connectée** - Matteo : « ouvre mon LinkedIn » (ou « ouvre Reddit »,
   où il est connecté). Jarvis : `poste_nav_ouvrir` avec l'URL. Attendu : la page s'ouvre
   dans SON Chrome, avec SA session (il est déjà loggé, pas d'écran de connexion).

2. **Lire l'instantané** - Matteo : « qu'est-ce qu'il y a sur la page ? ». Jarvis :
   `poste_nav_lire` (instantané d'accessibilité, texte + refs `[ref=eN]` - la voie
   préférée, moins chère qu'une capture). Attendu : Jarvis décrit le contenu réel de la
   page connectée (fil, boutons, liens), avec des refs actionnables. `poste_nav_capture`
   seulement si un rendu visuel est explicitement demandé.

3. **Agir** - Matteo : « clique sur [tel lien/bouton] » ou « écris [tel texte] dans la
   recherche ». Jarvis : `poste_nav_cliquer` (ref du geste 2) ou `poste_nav_saisir` (ref +
   texte). Attendu : l'action se produit dans la page ; un `poste_nav_lire` de contrôle
   confirme l'effet (lien suivi, texte saisi relu à l'identique). Rythme humain sur les
   réseaux sociaux ; **X refuse la publication automatisée** (mesure 25/06) - ne pas
   insister si c'est X.

## Ce que la recette prouve
- L'extension ATTACHE le Chrome connecté de Matteo au poste (le point NON MESURÉ jusqu'ici).
- Une page connectée s'ouvre AVEC la session de Matteo (`poste_nav_ouvrir`).
- On la lit par l'instantané d'accessibilité (`poste_nav_lire`), avec des refs.
- On y agit par ref (`poste_nav_cliquer` / `poste_nav_saisir`), effet confirmé.
- Chaque geste est journalisé AVANT exécution (G2), attribution `jarvis` imposée par le
  canal - vérifiable dans `~/AgentDesk/poste-journal.ndjson` et le panneau Réglages >
  Actions machine.

## Hors périmètre de cette recette
- La **publication** sur un réseau social gaté (X) : hors périmètre, décision Matteo.
- Le nettoyage : ne PAS demander à Jarvis de fermer des onglets qu'il n'a pas ouverts
  (règle : aucun état de Matteo touché sans raison). Matteo garde la main sur son Chrome.
