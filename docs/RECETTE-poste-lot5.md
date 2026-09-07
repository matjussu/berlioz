# Recette Lot 5 - recettes apprises

Scénario de 3 gestes que Matteo demande à **Jarvis hébergé** (le cobaye). But : voir
une tâche réussie devenir une RECETTE, la retrouver dans la carte, et la REJOUER au lieu
de re-raisonner. Pas d'exécution automatique de macro : Jarvis rejoue avec ses outils
normaux, il peut dévier. Pas de partage entre agents. Pas d'écran (API + carte).

Prérequis : le pont Windows disponible (paliers 4-5, Lot 2) pour l'exemple Bloc-notes.
Rien à installer pour les recettes elles-mêmes (dans le moteur).

## Les 3 gestes

1. **Consigner AVEC nb_gestes** - Matteo, après que Jarvis a réussi une tâche (ex : ouvrir
   le Bloc-notes, lire son contenu en 3 gestes `poste_fenetres` -> `poste_arbre` ->
   `poste_fenetre_texte`) : « garde ça en recette ». Jarvis : `poste_recette_consigner` avec
   `tache` = "lire le contenu du Bloc-notes", `declencheurs` = ["lis ce document", "qu'y
   a-t-il d'écrit"], et **`nb_gestes` = 3** (le nombre de gestes de CETTE tâche). Attendu :
   la réponse rend la LISTE des 3 gestes retenus ; Jarvis vérifie qu'elle ne contient que
   sa tâche (sans `nb_gestes`, les gestes d'une tâche précédente peuvent entrer - mesure
   07/09 : la séquence contiguë par défaut avait avalé un "liste les fenêtres" antérieur).

2. **Relire la carte** - Matteo : « qu'est-ce que tu sais faire par cœur ? ». Jarvis :
   `poste_capacites`. Attendu : la section **"RECETTES DE CET AGENT"** apparaît avec la
   recette (titre + déclencheurs + suite d'outils en une ligne). C'est la même carte
   injectée à son démarrage : la 2e fois, il n'a pas à re-raisonner.

3. **Rejouer** - Matteo, une autre fois : « lis ce document » (un déclencheur de la recette).
   Jarvis : reconnaît la recette dans sa carte, la rejoue avec ses outils normaux
   (`poste_fenetres` -> `poste_arbre` -> `poste_fenetre_texte`, en remplissant les `<hwnd>`
   du jour), puis **`poste_recette_rejouee {id, ok:true}`**. Attendu : le compteur `rejouee`
   monte, la recette reste vivante. Si un rejeu échoue 2 fois, elle devient `douteuse` et
   sort de la carte (sans être supprimée).

## Ce que la recette prouve
- Une tâche réussie se consigne (`poste_recette_consigner`), bornée par l'agent (`nb_gestes`),
  args gabarisés (les valeurs du jour effacées).
- Elle revient dans la carte (`poste_capacites`), actives seulement.
- Elle se rejoue et ses compteurs vivent (`poste_recette_rejouee`) : 2 échecs -> douteuse,
  30 jours sans rejeu -> froide (refroidissement au démarrage de l'agent).
- Le superviseur est le seul écrivain du système ; l'agent ne touche jamais le fichier.

## Hors périmètre / mesuré et dit
- **G10 (tous-pouvoirs)** : sous Write/Bash, Jarvis PEUT écrire `WORKSPACE/poste-recettes/
  <slug>.json` par ses outils généraux (décision Matteo). Le SYSTÈME ne l'écrit jamais par
  l'agent (seul le superviseur : consigner/rejouee/refroidissement). La protection réelle est
  **G10'** : un fichier altéré (outil inconnu, schéma faux) est rendu INDISPONIBLE avec raison,
  jamais chargé en silence. Une tentative de Write live depuis une session hébergée peut se
  faire à cette recette (comme l'extension du Lot 3) ; la mesure code-side est dans la conception §8.
- Pas de détection automatique de frontière de tâche (proposition auto refusée par Matteo) :
  c'est `nb_gestes`, donné par l'agent, qui borne.
