# Recette Lot 2 - Poste de travail (paliers 4-5, bureau Windows)

Scénario de 3 gestes que Matteo demande à **Jarvis hébergé** (le cobaye) sur son
écran. But : voir Jarvis ouvrir une app, lire sa fenêtre, y écrire une valeur, par
la voie CIBLÉE (message, sans voler le focus).

Prérequis : un bureau Windows utilisable (PAS de dialogue de sécurité en cours -
un bureau sécurisé gèle l'entrée, cf S5). Le pont Python démarre tout seul au
premier geste et se relance s'il meurt.

## Les 3 gestes

1. **Ouvrir une app** - Matteo : « ouvre le Bloc-notes ».
   Jarvis : `poste_lancer` avec `notepad.exe`, puis `poste_fenetres` pour retrouver
   son hwnd. Attendu : une fenêtre Bloc-notes apparaît, Jarvis rend son hwnd.

2. **Lire sa fenêtre** - Matteo : « qu'est-ce qu'il y a dans cette fenêtre ? ».
   Jarvis : `poste_arbre` sur le hwnd (arbre d'accessibilité, texte structuré -
   la voie préférée, moins chère qu'une capture). Attendu : Jarvis décrit les
   contrôles de la fenêtre. `poste_capture` seulement si un rendu visuel est
   demandé.

3. **Écrire une valeur ciblée** - Matteo : « écris "bonjour Matteo" dedans ».
   Jarvis : `poste_saisir` avec le hwnd et le texte. Attendu : le texte apparaît
   dans le Bloc-notes, `focus_inchange` vrai (Jarvis n'a pas volé le premier plan),
   la relecture confirme le texte écrit. Matteo peut continuer à travailler dans
   une autre fenêtre pendant ce temps.

4. **Lire le corps d'un document** (Lot 2b) - Matteo : « lis ce qu'il y a écrit
   dans le Bloc-notes ». Jarvis : `poste_fenetre_texte` avec le hwnd. Attendu :
   Jarvis rend le CORPS du document (pas seulement l'onglet ou la barre d'état que
   donne `poste_arbre`), avec la voie utilisée et la longueur. C'est ce geste qui
   exerce la voie 2 (UIA TextPattern) sur le Bloc-notes Win11 (RichEditD2DPT), la
   seule que je n'ai pas pu mesurer sur une fenêtre à moi (voir conception, règle 13).

## Ce que la recette prouve
- L'app se lance (`poste_lancer`), on la retrouve (`poste_fenetres`).
- On lit son contenu par l'arbre d'accessibilité (`poste_arbre`).
- On y écrit par message CIBLÉ (`poste_saisir`, WM_SETTEXT/UIA), sans voler le focus.
- Chaque geste est journalisé AVANT exécution (G2), attribution `jarvis` imposée
  par le canal - vérifiable dans `~/AgentDesk/poste-journal.ndjson`.

## Hors périmètre de cette recette (NON MESURÉ)
- Le repli PIXEL (clic aux coordonnées puis frappe globale) : NON MESURÉ tant qu'un
  dialogue de bureau sécurisé est ouvert (mesure S5/S5c). Défaut : « pixel = clic
  seulement ». À mesurer (S5c, `docs/mesures/s5-notepad/s5c-pixel.py`) quand le
  bureau est libre. La voie CIBLÉE ci-dessus, elle, marche même bureau sécurisé
  actif (message, pas d'input global) - vérifiée en smoke le 07/09.
- Le nettoyage : ne PAS demander à Jarvis de tuer le Bloc-notes s'il ne l'a pas
  lancé lui-même (règle : aucun process tué qu'on n'a pas lancé). Matteo ferme la
  fenêtre à la main.
