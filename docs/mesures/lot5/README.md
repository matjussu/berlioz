# Mesures Lot 5 - recettes apprises, PR (a) (07/09/2026)

But du lot : la carte des chemins donne le savoir PAR FAMILLE ("mail -> Gmail natif") ;
elle ne donne pas le savoir PAR TACHE. Mesure du 07/09 (recette Matteo) : lire un onglet
du Bloc-notes a demande 3 outils et deux tours de raisonnement. Le lot 5 fait que la 2e
fois, l'agent REJOUE une recette au lieu de re-raisonner.

## Naissance depuis le journal REEL (`measure-recette.mjs`)

`consignerRecette` est PUR (aucune ecriture) ; le script lit le vrai
`~/AgentDesk/poste-journal.ndjson` en LECTURE SEULE (verifie : aucun
`~/AgentDesk/poste-recettes/` cree). Reproductible : `node docs/mesures/lot5/measure-recette.mjs`.

- Journal reel : jarvis a **8 gestes ok** (fenetres, lancer, fenetres, arbre, invoquer,
  saisir, fenetres, fenetre_texte).
- Recette consignee (sequence contigue ok, plafond 12) : id
  `ouvrir-le-bloc-notes-y-ecrire-et-lire-son-contenu`, etat `active`, **8 etapes
  GABARISEES** (les valeurs du jour effacees) :
  ```
  1. poste_fenetres()
  2. poste_lancer(commande: <commande>)
  3. poste_fenetres()
  4. poste_arbre(hwnd: <hwnd>)
  5. poste_invoquer(hwnd: <hwnd>, nom: <nom>)
  6. poste_saisir(hwnd: <hwnd>, texte: <texte>)
  7. poste_fenetres()
  8. poste_fenetre_texte(hwnd: <hwnd>)
  ```
  Le `<hwnd>` d'une recette = "le hwnd que tu obtiens de poste_fenetres", pas celui d'hier.

## Carte rendue (extrait, section Lot 5)

```
RECETTES DE CET AGENT (rejoue au lieu de re-raisonner ; les <...> sont a remplir) :
- Ouvrir le Bloc-notes, y ecrire et lire son contenu (quand : lis ce document, qu'y
  a-t-il d'ecrit, ouvre le bloc-notes) : poste_fenetres -> poste_lancer -> poste_fenetres
  -> poste_arbre -> poste_invoquer -> poste_saisir -> poste_fenetres -> poste_fenetre_texte
```
Sortie complete : `mesure-lot5.txt` (via le script). La section est injectee au montage
(agent-child) ET rendue par poste_capacites (superviseur), la MEME fonction pure.

## Garanties (regle 9), vues rouges

- **G8** : une recette ne nait que d'une sequence ENTIEREMENT ok. `node test-poste-recettes.mjs`
  VERT ; `ROSTER_SABOTAGE=recette-nait-dun-echec` -> exit 1 (sequenceContigue inclut un
  echec -> une recette nait d'une sequence qui finit sur un echec, l'assertion de refus
  rougit). Temoins verts inclus : refus journal vide, refus plafond 30, naissance sur ok.
- **G9** : la carte ne surface que les actives dont TOUS les outils sont montes (jamais
  froide/douteuse/indisponible, meme regle que G4). `ROSTER_SABOTAGE=recette-froide-surfacee`
  -> exit 1. Temoins : l'active montee est surfacee, l'active a outil absent est ecartee.

## Fondation G10' (PR b)

`lireRecettes` est DEFENSIF : fichier absent -> [] ; JSON casse / schema faux -> [] AVEC
`invalide:true` et une raison, JAMAIS une exception (le montage lit ce fichier ; un
plantage casserait la session). La propriete falsifiable complete (G10' + levier
recette-fichier-altere-charge + mesure code-side du Write) est LIVREE en PR (b) - voir la
section "PR (b) - cycle de vie" plus bas.

## Seuils (decision Matteo 14h40)

PLAFOND_RECETTES=30 (max/agent), CARTE_MAX=10 (surfacees), CAP_GESTES=12 (par recette).
Froide apres 30j sans rejeu, douteuse apres 2 echecs : cycle de vie en PR (b).

## PR (b) - cycle de vie (07/09)

- **Réserve mesurée** (ma propre mesure PR (a) la montrait) : la séquence contiguë par
  défaut a avalé la tâche "liste les fenêtres" de 12h57 + un doublon `poste_fenetres`.
  Parade : `poste_recette_consigner` demande `nb_gestes` = le nombre de gestes de CETTE
  tâche et rend la liste des gestes retenus (pas de détection auto de frontière).
- **Rejeu / refroidissement** : `test:recettes:falsify` reste vert en normal ; blocs rejeu
  (2 échecs -> douteuse, froide rejouée ok -> active) et refroidissement (30j -> froide,
  rien supprimé) verts. `pnpm test:poste` : 9x TOUT VERT.
- **G10 mesuré code-side** : `grep ecrireRecettes sidecar/src` -> 3 appels, TOUS dans
  supervisor.mjs (consigner, rejouee, refroidissement) ; 0 verbe agent, 0 outil poste_*
  n'écrit ce fichier ; il vit hors agentDir. Sous permissionMode auto (Y2-réel) le Write
  général de l'agent n'est pas path-restreint (garde catastrophe = rm -rf/mkfs seulement) :
  un agent hébergé POURRAIT l'écrire à la main. Test Write live -> recette Matteo.
- **G10' vu rouge** : `ROSTER_SABOTAGE=recette-fichier-altere-charge node test-poste-recettes.mjs`
  -> exit 1 (une recette à outil inconnu chargée "active" au lieu d'"indisponible").
