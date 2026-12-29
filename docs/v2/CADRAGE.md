# Berlioz V1 : cadrage

État : VALIDÉ par Matteo le 29/12/2026.

## 1. Ce qu'est Berlioz

Berlioz ne remplace pas Claude Code : il lance de vrais Claude Code, les garde allumés, lit ce qu'ils signalent et range ce qu'ils produisent. Une équipe d'agents se pilote depuis une fenêtre.

Trois types d'agents :
- **Agent principal** : unique, toujours allumé, tient l'intendance et la mémoire partagée.
- **Agents de travail** : un par projet ou par mission, éphémères, ouverts en un clic.
- **Équipiers** : allumés par un agent de travail, ne parlent qu'à lui.

## 2. Les quatre morceaux

1. **La fenêtre** (Tauri + React) : une vue. On la ferme, rien ne s'arrête.
2. **Le service** (Node, toujours allumé) : lance chaque Claude Code dans un terminal qu'il garde, reçoit ses signaux, tient les fiches, applique la règle du courrier, déclenche les automatisations, relance les agents après un redémarrage.
3. **Les vrais Claude Code**, non modifiés. Berlioz leur passe ses réglages par `--settings` (signaux, ligne d'état), sans toucher aux réglages de l'utilisateur.
4. **Les fichiers** : tout l'état est en fichiers lisibles (fiche de mission, dossier du projet). Pas de base de données.

Couture « harnais » : le service parle aux agents par une interface de cinq gestes (lancer, reprendre, écrire dans le terminal, recevoir un signal, éteindre). Claude Code est le premier harnais ; Mistral Vibe viendra s'y brancher après la V1.

## 3. Ce qu'on garde, ce qu'on change, ce qu'on enlève

**Garde** : le dépôt `berlioz`, la coquille Tauri, la direction artistique (papier, encre, orange, horloge), les modules sans SDK (`schedule.mjs`, `graphe.mjs` pour les positions, `coordination.mjs`), les écrans existants comme point de départ, les tests.

**Change** : le cœur. La session par SDK (`agent-child.mjs`) laisse la place à un vrai Claude Code en terminal. Le service ne meurt plus avec la fenêtre. Les écrans lisent les fiches et les signaux.

**Enlève de la V1** : la conversation redessinée, les canaux Telegram (ils restent sur le Claude Code du principal), les pairs, le formulaire de création d'agent, la copie des réglages d'agent, le centre d'approbation (code mis de côté), la vue mobile.

## 4. Les écrans de la V1

| Écran | Contenu validé | Planche |
|---|---|---|
| Accueil | Agents allumés seulement, triés par attention, états travaille / t'attend / éteint, projet sur chaque ligne, horloge, bloc Aujourd'hui | à dessiner |
| Fiche d'agent | En-tête, Éteindre / Équipiers / Fermer, bande projet / en cours / ensuite, onglets Terminal / Mission / Courrier / Sous le capot, boutons contexte et modèle | 1 |
| Fiche de mission | Objectif, repères, tâches, équipiers, journal, courrier, compte rendu | 2 |
| Sous le capot | Fichiers lus au démarrage, MCP, skills, moteur ; un clic ouvre le fichier | 3 |
| Graphe | Liens automatiques, placement à la main, clic carte = fiche, clic trait = courrier | 5 (à alléger) |
| Planning | Une ligne par agent de travail, À faire / En cours / T'attend / Fait, lecture seule | 6 |
| Projet | Commits et langages en petit, où en est-on, reste à faire, décisions, histoire, liens, documents clés, artefacts, missions passées | 8 |
| Automatisations | Une phrase, Berlioz montre ce qu'il a compris, on confirme | existant, à reprendre |
| Réglages | Connexions (agenda, emails), liens, apparence, dossier des projets, démarrage | à dessiner |

## 5. Les chantiers, dans l'ordre

Chaque chantier se termine par une démonstration avec de vrais Claude Code, jamais avec des données inventées.

0. **Contrat.** Les formats écrits noir sur blanc : fiche de mission, fiche d'agent, dossier d'un projet, liste des signaux, règle du courrier, les cinq gestes du harnais. Validé par Matteo avant tout code.
1. **Socle.** Le service lance un vrai Claude Code dans un terminal et le garde. Fermer la fenêtre ne l'arrête pas. Après un redémarrage du PC, chaque agent reprend sa conversation. États lus par les signaux. Fiche d'agent avec son terminal, contexte et modèle.
2. **Missions.** Les trois types d'agents. Fiche de mission remplie par l'agent et contrôlée à chaque fin de tour. Annonce au principal au début, compte rendu à la fin, alerte si un agent meurt. Courrier avec sa règle. Bouton Équipiers.
3. **Accueil.** Liste triée par attention, horloge, bloc Aujourd'hui.
4. **Graphe et planning.**
5. **Projets.** Le dossier, la page, les missions passées, les documents clés.
6. **Sous le capot, réglages, automatisations.**
7. **Finition.** Direction artistique polie écran par écran, installation en une commande sur Linux et Mac, premier lancement qui vérifie Claude Code, README, courte vidéo de démonstration.
8. **Bascule.** Le principal, les Claudettes, Vera et la CM de Matteo tournent dans Berlioz. L'ancien démarrage n'est coupé que ce jour-là, avec le principal.

Deux voies avancent en même temps après le contrat : le moteur (1, 2, automatisations) et les écrans (3, 4, 5, 6), chacune par une Claudette dans son propre worktree. Jarvis à la demande tient le contrat, relit, teste et montre. Pendant toute la construction, le Berlioz en chantier tourne à côté de l'installation actuelle, dans un espace de travail séparé, sans la toucher.

## 6. Ce qui est prouvé, ce qui ne l'est pas

Prouvé par essai (28 et 29/12/2026, sur des prototypes jetables hors dépôt) :
- Un vrai Claude Code s'affiche et se pilote dans le cadre de Berlioz ; la session survit à six rechargements de la page.
- Berlioz lit de l'extérieur : allumé, travaille, a fini, t'attend, éteint, outil en cours.
- Un agent sans aucune consigne remplit sa fiche de mission quand le contrôle de fin de tour le lui demande.
- Un agent éteint puis relancé par `--resume` retrouve sa mission et sa question en attente.
- Modèle, effort, pourcentage de contexte et quota se lisent de l'extérieur, la ligne d'état de l'utilisateur restant intacte.
- Deux agents s'écrivent (réveil en une seconde) ; un envoi vers un destinataire non permis est refusé par Berlioz.
- Une phrase d'automatisation est traduite en horaire par Claude Code en 8 secondes (avec une erreur de sens sur l'exemple : la confirmation reste obligatoire).
- La fenêtre native compile sous Linux.

Pas encore prouvé :
- La tenue de la fiche sur une mission de plusieurs heures, après un résumé de contexte.
- Cinq agents ou plus en même temps (mémoire mesurée : environ 350 Mo par agent).
- Le Mac.
- L'installation chez quelqu'un d'autre (autre thème, autres réglages personnels).
- Mistral Vibe.

## 7. Après la V1

Mistral Vibe, Windows, vue mobile, habillage du terminal, centre d'approbation, déplacement de tâches à la main dans le planning.

## 8. Réponses de Matteo (29/12)

- Plateformes de la V1 : Linux et Mac. Windows après.
- Dépôt : le même, nouvelle version sur la branche `v2`, ancienne version étiquetée `v1-sdk`.
- Agents permanents (veille, marketing) : des agents de travail dont la mission n'a pas de fin.
- Agents ouverts depuis le téléphone : montrés sans leur terminal.
- Agenda par lien privé de calendrier, emails par mot de passe d'application.
- Mistral Vibe : après la V1, avec la prise prévue dès le socle.
