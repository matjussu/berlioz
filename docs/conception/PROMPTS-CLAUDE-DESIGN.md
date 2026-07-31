# Berlioz - les 7 prompts pour claude.ai/design

Révisé le 2026-07-26, tous les arbitrages de Matteo intégrés. Aucun trou à combler.

**Mode d'emploi.** Une conversation Design par prompt. Le prompt 0 se colle en tête de
CHAQUE conversation, avant le prompt du jour : sans lui, Design réinvente le système à
chaque fois. Joins la charte de marque Berlioz à chaque conversation.

**Ordre conseillé.** 1 puis 2 en priorité (ils fixent la coquille et l'écran le plus
utilisé). 3 ensuite (les états dégradés portent la promesse du produit). 4, 5, 6, 7 dans
n'importe quel ordre.

---

## Prompt 0 - Brief commun, à coller en tête de CHAQUE conversation

Je conçois l'interface de **Berlioz**, une application de bureau locale qui pilote une
équipe d'agents IA autonomes. Un seul utilisateur, qui supervise de 3 à 8 agents
travaillant en parallèle sur ses projets. Usage quotidien, plusieurs heures par jour, sur
un poste de travail. La charte de marque Berlioz est jointe à cette conversation.

Ce que fait le produit, en une phrase : il répond en silence à deux questions, et il y
répond en permanence. Qu'est-ce qui attend ma décision. Où en sont mes agents. Le reste
est du décor.

Le système visuel est FIXÉ, ne le redéfinis pas :

- **Une seule famille typographique : la pile monospace système**
  (`ui-monospace, SFMono-Regular, Menlo, Consolas`). Aucune autre, aucune police à
  charger. C'est un parti pris d'identité assumé. La hiérarchie se fait par la taille, la
  graisse, l'interlettrage et la casse, jamais par un changement de famille.
  **Contrepartie obligatoire** : partout où il y a de la prose longue lue par un humain
  (fil de conversation avec un agent, message d'erreur verbatim du moteur, texte
  explicatif), compense la fatigue du monospace : taille 13 à 14 px au lieu de 12,
  interligne 1,7, et surtout largeur de colonne bloquée autour de 70 caractères. Ne
  jamais laisser un paragraphe courir sur toute la largeur de la fenêtre.
- **Fond clair : Feuille `#f3f2ef` en fond d'écran, Papier `#e4e3df` pour les panneaux et
  les surfaces surélevées.** Texte Encre `#131316`. Pas de dégradé, pas d'ombre, pas de
  relief, aucun angle arrondi. Bordures 1 px.
- **Le mode clair est le mode par défaut.** Le mode sombre est une préférence activable
  dans les réglages : il inverse Encre et Papier, il n'introduit aucune couleur nouvelle.
- **Le vermillon `#f24405` marque ce sur quoi l'utilisateur peut ou doit agir.** C'est le
  seul critère, et il se teste en une question devant chaque élément : est-ce que je peux
  faire quelque chose avec.
  Oui, donc vermillon : boutons d'action, compteur de décisions en attente, motif d'un
  blocage, valeur qui a rompu, jauge qui approche de sa limite.
  Non, donc pas de vermillon : "silencieux depuis 3 minutes", "en pause", jetons
  consommés, durées, tout ce qui est informatif et passif.
  Le vermillon n'entre jamais dans la marque Berlioz, dans aucun contexte.
- Libellés d'interface : majuscules, `letter-spacing` entre .14em et .24em, tailles 9 à
  11 px. Chiffres toujours en `tabular-nums`.
- Aucune icône dessinée, aucun pictogramme. Les seules images sont des avatars
  géométriques carrés générés algorithmiquement, un par agent. La marque Berlioz partage
  leur grammaire mais reste achromatique : elle n'est jamais attribuée à un agent.

Règles de conception non négociables :

1. **L'interface ne ment jamais.** Toute donnée affichée vient d'une mesure réelle. Quand
   une valeur n'a pas encore été mesurée, il faut un rendu "non mesuré" explicite,
   visuellement DISTINCT de zéro et distinct d'un état sain. Dessine ce rendu une fois,
   comme un élément du système, pas comme un cas particulier de chaque écran.
2. **Tout geste a une porte visible.** Aucune fonction accessible uniquement par raccourci
   clavier. Les raccourcis sont un accélérateur, jamais le seul chemin.
3. **Fenêtre redimensionnable, de 1024 x 700 à 2560 de large.** Pour chaque écran, dis
   explicitement ce qui défile, ce qui se comprime, ce qui passe au second rang. La
   densité doit rester lisible à 1440 sans zoom.
4. Français partout. Aucun emoji. Aucun tiret cadratin ni demi-cadratin : tiret simple,
   deux-points ou virgule.

Les écrans déjà validés sont : un accueil qui liste les décisions en attente avec le coût
de chaque blocage, et un planning en matrice agents par états d'avancement. Ce que je te
demande maintenant s'ajoute à ce système, dans le même langage.

---

## Prompt 1 - Coquille et navigation

Dessine la coquille de l'application et sa navigation.

L'application expose treize surfaces : accueil décisionnel, planning des ordres,
conversation avec un agent, réglages d'un agent, conformité d'un agent, création d'un
agent, tableau de bord d'un projet, canaux de messagerie, vue mobile, rituels programmés,
règles d'autorisation permanentes, import d'une configuration existante, premier
lancement.

La barre haute porte : la marque et le logotype Berlioz, les onglets de navigation, deux
jauges d'utilisation de quota, un compteur d'agents à l'arrêt, une horloge.

Quatre onglets, et pas un de plus : **Accueil**, **Planning**, **Projets**, **Réglages**.
Réglages est un écran unique à sections qui absorbe tout ce qui est rare mais
indispensable : canaux de messagerie, rituels programmés, règles d'autorisation, vue
mobile, import de configuration, création d'agent.

Livre :

1. La barre haute définitive, avec le placement de la marque et du logotype selon les
   verrouillages de la charte (l'espace qui les sépare vaut la moitié du côté de la
   marque, jamais moins).
2. Les quatre onglets, avec leur état actif, inactif, et porteur d'un compteur d'attente.
3. Les deux jauges de quota dans TROIS états : mesurée à 41 %, mesurée à 92 % (approche de
   la limite), et **pas encore mesurée** (l'application vient de démarrer, aucune mesure
   n'est encore arrivée). Ce troisième état est le plus important : il ne doit pas
   ressembler à 0 %. Ces jauges informent pour que j'arbitre, elles ne déclenchent aucune
   limitation automatique.
4. La barre haute à 1024, 1440 et 2560 de large : dis ce qui disparaît en premier.
5. L'équivalent bureau de l'inversion de favicone décrite dans la charte : comment l'icône
   de l'application dans le dock signale qu'une décision attend, sans couleur.

---

## Prompt 2 - Le panneau agent

Quand on clique sur un agent dans le registre de l'accueil, un panneau glisse depuis la
droite et occupe la majeure partie de la fenêtre. **Il ne couvre pas tout** : la colonne
de gauche reste visible, réduite à sa forme minimale, c'est-à-dire l'avatar de chaque
agent et un indicateur de son activité. Je dois pouvoir continuer à voir qui tourne et
passer d'un agent à l'autre sans fermer le panneau.

Ce panneau porte la relation avec UN agent. Deux niveaux :

- **La conversation, en direct.** C'est le même fil que celui que j'ai avec cet agent
  depuis mon téléphone : ce que j'écris ici arrive là-bas et réciproquement. Fil de
  messages, réponse en cours de génération (le texte s'écrit), et la trace des outils
  réellement appelés pendant le tour, dans l'ordre, chacun en cours ou terminé. Champ de
  saisie en bas. Barre d'état fine juste au-dessus, portant : remplissage du contexte,
  outil courant, nombre de sous-agents actifs, état du canal de messagerie, modèle
  utilisé. Chacune de ces cinq valeurs peut être "non mesurée".
  C'est l'écran de prose longue par excellence : applique la compensation typographique du
  brief (13-14 px, interligne 1,7, colonne bloquée vers 70 caractères).
- **Les réglages de l'agent**, accessibles depuis la conversation, qui montrent tout le
  détail de cet agent :
  - identité (nom, rôle, avatar, dossier de travail),
  - modèle et niveau de réflexion, avec côte à côte ce qui est **configuré** et ce qui est
    réellement **appliqué**. Les deux peuvent différer sans que je sois averti, et c'est
    précisément ce que l'écran doit rendre visible,
  - droits d'action et serveurs externes branchés,
  - **conformité** : cinq dimensions (modèle, niveau de réflexion, serveurs externes,
    outils, extensions), chacune portant un verdict parmi quatre : conforme, divergence,
    non mesuré, valeur par défaut. Une divergence porte un détail, soit une phrase, soit
    une liste d'éléments fautifs. **"Non mesuré" ne doit jamais ressembler à "conforme".**
    C'est la partie la plus singulière du produit, elle mérite une forme propre et pas un
    tableau générique.

Livre : la conversation dans ses trois états (agent qui répond, agent au repos, agent
arrêté), l'écran de réglages, la colonne de gauche en forme réduite, l'animation d'entrée
du panneau (décris-la), le geste de fermeture, et le comportement à 1024 de large où la
colonne réduite et le panneau ne peuvent plus cohabiter.

---

## Prompt 3 - La famille des états dégradés

Dessine six écrans qui doivent former une famille visuellement cohérente. Ce sont les
écrans qui portent la promesse de l'application : quand quelque chose ne va pas, elle le
dit précisément au lieu de faire tourner une roue.

1. **Le moteur local n'a pas démarré.** Il donne une raison exacte, en texte, de longueur
   variable (de 40 à 300 caractères), qui doit être affichée telle quelle sans être
   reformulée. Prose longue, donc compensation typographique. Plus une action de sortie.
2. **Connexion au moteur en cours.** Attente légitime, quelques secondes.
3. **Un agent est arrêté.** Sa mémoire et sa conversation sont conservées. Bouton pour le
   relancer. Cas particulier à traiter : une décision l'attend, mais elle ne peut pas être
   tranchée tant qu'il est arrêté. Il faut le dire, pas le taire.
4. **Le canal de messagerie d'un agent est coupé.** Bandeau, pas écran plein : le reste
   doit rester utilisable. Motif de la coupure, bouton de reconnexion.
5. **La limite d'usage du compte est atteinte.** Le message de l'utilisateur est gardé et
   sera traité à la reprise. L'heure de reprise n'est affichée QUE si elle a été mesurée,
   jamais inventée.
6. **Premier lancement, aucun agent n'existe.** Deux chemins : créer un agent, ou importer
   une configuration existante.

Contrainte de famille : ces six écrans doivent se reconnaître entre eux au premier coup
d'oeil, et ne jamais être confondus avec un écran sain.

---

## Prompt 4 - L'accueil au repos et le moniteur d'activité

Trois sujets liés.

**A. L'accueil quand rien n'attend.** La moitié haute de l'accueil est occupée par la
décision en tête de file. Quand aucune décision n'attend, cette moitié est vide et l'écran
ne montre plus que le registre des agents. C'est l'état le plus fréquent de la journée et
c'est aujourd'hui le plus pauvre. Propose ce que cette zone montre alors : dernières
livraisons des agents, prochains rituels programmés, agents silencieux depuis longtemps,
ordres proches de leur échéance. Choisis et justifie.

**B. Le moniteur d'activité, par agent.** C'est la bande horizontale à droite du nom de
chaque agent. Son but n'est PAS de mesurer du temps : c'est de voir d'un coup d'oeil quel
agent tourne, depuis quand, et ce qu'il fait. Grammaire à respecter :

- trait vers le HAUT = l'agent écrit (il modifie des fichiers, exécute des commandes)
- trait vers le BAS = l'agent lit (il consulte des fichiers, cherche, explore)
- **troisième motif à inventer** = l'agent a délégué à un sous-agent. Pendant ce temps le
  détail de l'activité n'est pas observable, seulement le fait qu'il y a délégation et
  combien. C'est le cas critique : une bande plate signifierait "arrêté" alors que l'agent
  travaille à plein régime. Ce motif doit dire "il se passe quelque chose que je ne peux
  pas détailler", et surtout pas "rien ne se passe".
- bande vide et grise = l'agent est réellement à l'arrêt.

Livre la bande dans cinq cas : agent qui lit beaucoup, agent qui écrit beaucoup, agent qui
délègue, agent qui vient de s'arrêter net (activité puis plus rien), agent à l'arrêt depuis
le début. Plus une version compacte pour quand l'écran manque de hauteur.

**C. La ligne d'état d'un agent.** À gauche de la bande, sous le nom de l'agent, une ligne
dit où il en est. Elle est alimentée par le plan que l'agent tient lui-même : l'étape en
cours, rédigée par lui en français, et sa position dans le plan. Par exemple "Câblage du
connecteur, étape 4 sur 9".

Trois cas à dessiner, et le troisième est obligatoire :

- l'agent tient un plan : libellé de l'étape courante et position,
- l'agent tient un plan qui vient de s'allonger : le total est passé de 7 à 9 étapes en
  cours de route, donc **la progression a reculé**. Ça n'est pas une anomalie, c'est le
  travail réel. Le dessin ne doit pas donner l'impression d'un bug,
- l'agent ne tient aucun plan : il travaille quand même. Rendu "non mesuré", surtout pas
  "0 sur 0" ni une barre vide qui ressemblerait à zéro avancement.

---

## Prompt 5 - La carte de décision, toutes ses variantes

L'accueil affiche la décision en tête de file en grand. Une décision, c'est une action
qu'un agent veut faire et qui exige mon accord : sa session est réellement suspendue tant
que je n'ai pas tranché.

Le bouton principal doit toujours nommer l'acte réel, jamais dire "Accepter" : Merger,
Autoriser, Publier, Installer, Supprimer, Envoyer, Retenir tel montant. À côté, deux
gestes : "faire, et ne plus me demander pour ce dépôt" (une autorisation permanente que je
pourrai reprendre ailleurs), et "demander des modifications".

Chaque décision porte : l'agent qui la demande et son avatar, la phrase en langage naturel
qui dit ce qu'il veut faire, depuis combien de temps il est bloqué, et le nombre d'autres
ordres qui sont eux-mêmes à l'arrêt derrière celui-ci.

Le bloc central de la carte répond à une seule question, la vraie : **pourquoi il me
demande ça, maintenant.** Il porte, par ordre d'importance :

- la commande exacte qu'il exécutera et dans quel dossier. C'est le fait qui engage, il
  occupe la place principale,
- l'étape de son plan en cours et sa position,
- les quatre à six derniers outils qu'il a appelés avant de buter, avec leur cible. C'est
  ce qui fait comprendre la demande en deux secondes,
- le niveau de risque, et en une ligne pourquoi il est à ce niveau,
- s'il existe déjà une autorisation permanente proche de celle-ci, pour que je voie que
  j'ai déjà tranché un cas voisin,
- dans combien de temps la demande expire, et si elle a bien été relayée sur mon téléphone
  (le relais peut avoir échoué : il faut pouvoir le dire).

Ne mets aucun résultat de tests : cette donnée n'existe pas dans le produit.

Dessine six variantes qui ne portent pas la même charge :

1. Fusion de code sur une branche protégée, risque élevé, trois ordres bloqués derrière.
2. Installation d'une dépendance externe, risque moyen, rien derrière.
3. Publication d'un contenu à l'extérieur, au nom de l'utilisateur, risque élevé.
4. Suppression de fichiers, risque élevé, irréversible.
5. Un arbitrage : l'agent a deux options contradictoires et me demande laquelle retenir.
   Il n'y a donc pas un bouton principal mais deux choix équivalents.
6. Une décision qui a expiré sans réponse de ma part.

Option à traiter dans la variante 1 seulement : pour une fusion de code, le contenu des
modifications est réellement lisible en local. Propose une version de la carte avec un
extrait de code de quatre à huit lignes, et une version sans. Je choisirai sur pièce.

---

## Prompt 6 - Le planning et la fiche d'un ordre

Le planning est une matrice : une ligne par agent, une colonne par état d'avancement.

Correction importante par rapport à la planche existante : les états réels sont au nombre
de quatre, pas cinq. Un ordre est **envoyé** (l'agent ne l'a pas encore accusé), **en
cours**, **bloqué** (avec un motif écrit par l'agent), ou **livré**. Il n'y a ni colonne
"backlog" ni colonne "mergé" : redessine la matrice sur quatre colonnes.

Chaque cellule porte une carte d'ordre : identifiant, titre, nature de la tâche, durée
depuis l'envoi, la progression de l'agent sur cet ordre (étape courante et position dans
son plan, avec le cas "aucun plan tenu" qui doit se lire comme non mesuré et non comme
zéro), et pour un ordre bloqué le motif plus le nombre d'ordres à l'arrêt derrière lui.

Ajoute ensuite un écran qui n'existe pas encore : **la fiche complète d'un ordre**, ouverte
au clic sur une carte. Elle porte le texte intégral de l'ordre, les livrables attendus, les
contraintes, l'échéance, la chronologie complète (envoyé, accusé, bloqué, débloqué, livré,
avec les horodatages), le résumé de livraison écrit par l'agent, et les ordres qui
dépendent de celui-ci.

Traite aussi les cas laids : un agent sans aucun ordre, une colonne entièrement vide, un
agent qui a vingt ordres livrés (la cellule ne peut pas grandir indéfiniment), et un ordre
sans projet rattaché.

---

## Prompt 7 - L'écran Réglages et ses sections

Un écran unique, à sections, qui absorbe tout ce qui est rare mais indispensable. Chaque
section est un sujet autonome, et l'écran doit rester lisible avec sept sections.

1. **Projets** : liste, et pour un projet ouvert son tableau de bord (vision, chantiers,
   décisions prises avec leur justification, livrables produits par les agents, activité
   des dépôts de code, ordres non rattachés à un projet).
2. **Canaux de messagerie** : liste des canaux avec leur état de connexion, assistant de
   création pas à pas, gestion des personnes autorisées à approuver depuis le téléphone.
3. **Vue mobile** : appairage d'un téléphone par code affiché à l'écran, exposition réseau,
   octroi et retrait du droit d'agir à distance. L'octroi est une décision de sécurité :
   elle doit peser visuellement.
4. **Rituels** : tâches programmées (brief du matin, digest du soir), création, prochaine
   échéance, exécution immédiate à la demande.
5. **Règles permanentes** : la liste de tout ce que j'ai autorisé "pour toujours", par
   agent et par type d'action, avec le moyen de reprendre chaque autorisation. Écran
   critique : distribuer des permissions sans pouvoir les retrouver serait pire que de ne
   pas les offrir.
6. **Import d'une configuration existante** : scan du poste, liste de ce qui a été trouvé,
   choix de ce qu'on importe, et garantie affichée que la source d'origine n'est jamais
   modifiée.
7. **Création d'un agent** : nom, rôle, modèle, dossier de travail, droits initiaux.

Ajoute la préférence de thème (clair par défaut, sombre en option) dans la section qui te
paraît la bonne, et dis laquelle.

Livre la navigation entre sections, puis les sections 3, 5 et 6 en détail (ce sont les
trois qui portent un enjeu de sécurité), les autres en cadrage.
