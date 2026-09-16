# CONCEPTION - Preuve et verdict sur l'ordre natif

Auteur : telead. Date : 2026-09-16. Statut : BROUILLON, en attente de relecture Matteo.
Classification : architectural (change du contrat de message, interface partagee
par tous les agents et par les ecrans).

## 1. Intention et decision

Aujourd'hui la preuve attendue d'un ordre, la preuve livree et le verdict de
detclau vivent hors du bus (notes de depot, texte libre). L'ordre natif ne les
porte pas. Ce lot les promeut en donnees natives de Berlioz.

Modele tranche par Matteo (16/09, sur Telegram) : trois evenements figes, trois
auteurs, chacun ecrit UNE fois, aucun mecanisme de mise a jour d'un evenement
existant.

1. La PREUVE ATTENDUE est portee par l'ordre (`type: order`). C'est telead qui
   l'ecrit a la creation.
2. La PREUVE LIVREE est portee par `order-done`. C'est la claudette qui l'ecrit
   a la livraison.
3. Le VERDICT est un nouveau message natif (`type: verdict`) de detclau qui
   reference l'`order_id`.

Le Planning projette les trois sur l'ordre, exactement comme il projette deja
`order-ack` et `order-done` (aggregate.mjs `ordersFromBus`).

Contraintes de Matteo : que ca marche, que ce soit LEGER pour les agents (le but
n'est pas d'ajouter du travail), et le plus natif possible a l'application.
Consequence directe : les trois champs sont OPTIONNELS et ADDITIFS. Un ordre qui
ne les porte pas se comporte exactement comme avant, et rien de ce qui est deja
sur le bus ne devient invalide. Meme regle et meme precedent que `depends_on`
(CONTRACT v0.4) et `project` (v0.2) : absent par defaut, jamais devine.

## 2. Modele de donnees

Formes minimales. Une preuve est une ligne de texte (un critere et sa preuve),
pas un objet structure : c'est le choix leger demande.

- `order` gagne `preuve_attendue?: string[]`.
  Chaque entree = un critere de done avec la preuve attendue pour lui.
- `order-done` gagne `preuve_livree?: string[]`.
  Chaque entree = la preuve effectivement produite pour un critere.
- Nouveau type `verdict`, payload `{ order_id, statut, preuves: string[], note? }`.
  - `statut` : `vert` | `rouge` | `non-concluant`.
  - `vert` : critere prouve. `rouge` : critere refute. `non-concluant` : detclau
    n'a pas pu obtenir de temoin positif (regle 9 : une conclusion negative exige
    un temoin positif ; l'absence de preuve n'est pas un rouge).
  - `preuves` : ce que detclau a mesure, une ligne par point.
  - `note?` : commentaire libre optionnel.
  - `to` = telead (detclau rend son verdict au tech lead). Le `from` reste impose
    par le canal (anti-usurpation, bus.mjs, vecteur C1) : un verdict porte
    toujours l'identite reelle de son emetteur.
  - LE VERDICT NOMME LA LIVRAISON QU'IL JUGE (point porteur, relecture Jarvis
    16/09). Il porte `reply_to` = id d'enveloppe de l'`order-done` juge. Le champ
    `reply_to` existe deja sur toute enveloppe (bus.mjs:14 et :94), donc aucun
    ajout de surface : detclau repond a l'order-done, pas seulement a l'ordre.
    Sans ce lien, une re-livraison posterieure au verdict ferait afficher un vert
    sur une livraison qui a change. La projection (section 3, point 5) s'en sert
    pour marquer un verdict perime.

## 3. La chaine des surfaces

Les points EXACTS a toucher, dans l'ordre du flux. Chaque ancre est mesuree sur
le depot au 16/09.

1. `CONTRACT.md` (doc du contrat). Table des Types (ligne 27) : ajouter
   `preuve_attendue?` sur `order`, `preuve_livree?` sur `order-done`, et la ligne
   du type `verdict`. Ajouter une sous-section "Preuve et verdict (v0.5)" sur le
   modele additif, et les vecteurs (section 4 ci-dessous).

2. `sidecar/src/bus.mjs`, `TYPES` (ligne 15) : ajouter `"verdict"`. Ne PAS
   l'ajouter a `HUB_ONLY_TYPES` ni `DISPATCH_ONLY_TYPES` : un verdict n'est ni une
   decision du hub, ni un ordre ; il nait d'une publication normale. `validateEnvelope`
   reste generique (payload = objet), aucune validation structurelle nouvelle ici.

3. `sidecar/src/agent-child.mjs`, tool `bus_publish` (enum ligne 120, description
   du payload ligne 141) : ajouter `"verdict"` a l'enum ; etendre la description
   pour documenter `preuve_attendue` (sur `order`), `preuve_livree` (sur
   `order-done`) et la forme du payload `verdict`. Le payload reste
   `z.record(z.string(), z.unknown())` : le contrat vit dans la description, comme
   c'est deja le cas pour `title` (commentaire agent-child.mjs:135-140).

4. `sidecar/src/supervisor.mjs`, `dispatcherOrdre` (ligne 593). C'est le POINT
   PORTEUR : le type `order` est le SEUL a passer par une liste blanche. Le
   destructure ligne 594 (`{ to, title, project, priority, deadline, depends_on,
   ...reste }`) ecarte toute cle non nommee, et `...reste` sert au refus explicite
   (lignes 608-613). Sans ajout ici, `preuve_attendue` serait tout simplement
   IGNORE (jamais pose sur l'ordre). Il faut donc : l'ajouter au destructure, et le
   poser sur le payload construit (lignes 638-647) de facon conditionnelle, sur le
   modele de `depends_on` (ligne 646 : present seulement si tableau non vide).
   - `order-done` et `verdict` NE passent PAS par cette porte : ce sont des
     publications directes via `bus.publish`, dont le payload est ecrit VERBATIM
     (bus.mjs `publish`, ligne 177). Precedent qui le prouve : `head_sha` est deja
     lu verbatim sur `order-done` (aggregate.mjs:283) sans aucune liste blanche.
     Donc `preuve_livree` et le payload `verdict` transitent sans surface a
     modifier cote supervisor.

5. `sidecar/src/projects/aggregate.mjs`, `ordersFromBus` (ligne 194). La ou ack et
   done se posent sur l'ordre :
   - Objet ordre (branche `order`, lignes 219-250) : initialiser
     `preuve_attendue: Array.isArray(env.payload.preuve_attendue) ? env.payload.preuve_attendue : []`
     (meme forme que `depends_on` ligne 231), `preuve_livree: []`, `verdict: null`,
     et `done_id: null` (id d'enveloppe de la derniere livraison, cf perime).
   - Branche `order-done` (ligne 271) : `cur.preuve_livree = env.payload.preuve_livree ?? []`
     et `cur.done_id = env.id`. Le `done_id` est l'identite de LA livraison courante :
     une re-livraison (order-done posterieur) l'ecrase, et c'est ce qui permet de
     dire qu'un verdict anterieur ne juge plus la derniere livraison.
   - Nouvelle branche `verdict` : `cur.verdict = { statut, preuves, note, at: env.ts,
     by: env.from, cible: env.reply_to }`. `cible` = l'order-done juge.
   - LE PERIME (point porteur, relecture Jarvis 16/09). Un verdict est COURANT
     seulement si aucun order-done n'est plus recent que celui qu'il vise. La regle
     se derive de la chronologie : le verdict retenu est le dernier par `ts` PARMI
     ceux dont `cible === cur.done_id` (la derniere livraison). Un verdict dont la
     `cible` n'est pas le `done_id` courant est marque `verdict.perime = true`
     (livraison posterieure non jugee). Sans ce lien, "dernier verdict par ts"
     afficherait un vert sur une livraison qui a change. Le calcul se fait apres la
     boucle (le `done_id` final est alors connu), ou a chaque nouvel order-done.
   - Ensembles `TYPES_ORDRE` et `TYPES_RETOUR` (lignes 183-184) : ajouter
     `"verdict"`. Sans cela, un verdict pour un ordre inconnu du bus disparaitrait
     en SILENCE au lieu d'etre compte en `retour-orphelin` (le defaut nomme
     aggregate.mjs:976-996). Un verdict reference un ordre sans le creer : il se
     comporte comme un retour.

6. `sidecar/src/mobile/projection-ordre.mjs`. La partition declaree : toute cle
   posee sur l'ordre par le moteur doit etre SERVIE ou ECARTEE-avec-motif, sinon la
   cloture `verifierProjectionOrdre` rougit (mecanisme decrit en tete de fichier).
   Pour ce lot (donnee d'abord, UI ensuite) : declarer les QUATRE cles neuves -
   `preuve_attendue`, `preuve_livree`, `verdict`, `done_id` - dans `ECARTES`
   (lignes 119-174), chacune avec son motif ecrit ("ecarte tant que la surface
   mobile ne porte pas la preuve/le verdict ; a rouvrir avec la surface mobile" ;
   pour `done_id`, "id technique de la livraison courante, sert au calcul du
   verdict perime, sans usage a l'ecran"), exactement comme les champs du badge
   sur-main (Lot C, lignes 151-173).

7. Tests (section 4).

## 4. Vecteurs de test (falsification, regle 9)

Le depot teste par falsification : chaque garantie a un levier qui doit la faire
rougir. A ajouter (cote sidecar, suites `test-bus.mjs` / `test-projection-*` /
test de `aggregate`) :

- VERDICT-TYPE : une enveloppe `type: verdict` bien formee est acceptee et
  round-trip (comme V1). Levier : retirer `"verdict"` de `TYPES` -> refus au
  publish.
- PROJECTION-TROIS : un `order` avec `preuve_attendue`, un `order-done` avec
  `preuve_livree`, un `verdict` -> les trois apparaissent sur l'ordre projete.
  Levier : ne pas lire un des trois -> le champ manque.
- VERDICT-ORPHELIN : un `verdict` referencant un `order_id` jamais vu -> compte en
  `retour-orphelin` (aggregate `retoursRejetes`), pas jete en silence. Levier :
  omettre `"verdict"` de `TYPES_RETOUR` -> il disparait sans trace.
- VERDICT-PERIME : un `order-done` (A), un `verdict` vert visant A (`reply_to = id
  de A`), puis un SECOND `order-done` (B, re-livraison). Le verdict est marque
  `perime = true` : il ne juge plus la derniere livraison. Levier : ignorer
  `reply_to` (retenir le dernier verdict par `ts` sans verifier la cible) -> faux
  vert sur B, non juge.
- PARTITION-CLOSE : `verifierProjectionOrdre` sur un ordre reellement produit
  portant les trois nouveaux champs -> vert (les trois declares). Levier : oublier
  d'en declarer un -> rouge nommant le champ.
- RETROCOMPAT : un `order` et un `order-done` SANS les nouveaux champs ->
  `preuve_attendue = []`, `preuve_livree = []`, `verdict = null`, comportement
  identique a avant le lot. Meme role que V5 (sans `depends_on`).
- WHITELIST-ORDRE : un ordre dispatche avec `preuve_attendue` via `dispatcherOrdre`
  -> le champ est bien present sur l'enveloppe publiee. Levier : ne pas l'ajouter
  au destructure -> le champ est absent (le defaut que ce point porteur ferme).

## 5. Verdict : ecriture unique et chronologie

Matteo : "chacun ecrit une fois, aucun mecanisme de mise a jour". Respecte : on
ne mute jamais un evenement pose. Un evenement du bus est immuable.

Cas a nommer : detclau rend `rouge`, la claudette corrige, detclau re-verifie et
rend `vert`. Ce sont DEUX evenements verdict distincts, chacun vrai a son instant,
pas une modification du premier. La projection derive l'etat courant de la
CHRONOLOGIE, exactement comme `order-ack`/`order-blocked`/`order-unblock` derivent
deja l'etat du dernier evenement (aggregate.mjs:262-269). Ce n'est PAS un mecanisme
de mise a jour : c'est la semantique de projection deja en place.

PRECISION (relecture Jarvis 16/09, validee) : le dernier verdict par `ts` fait foi
PARMI ceux qui visent la DERNIERE livraison (`cible === done_id`, section 3 point 5).
Un verdict qui visait une livraison anterieure ne redevient pas courant du seul fait
qu'il est plus recent qu'un autre : il est perime des qu'une re-livraison l'a
depasse. C'est ce que ferme le champ `reply_to` du verdict.

## 6. Perimetre du lot et gate STOP

DANS le lot : la donnee native de bout en bout - contrat, `TYPES` du bus, schema
de l'outil `bus_publish`, liste blanche du dispatch, projection `ordersFromBus`,
declaration de la partition mobile, et les vecteurs.

HORS du lot : l'affichage de la preuve et du verdict dans les vues (fiche d'ordre
du bureau `src/lib/fiche-ordre.mjs` et `FicheOrdre.tsx`, colonnes du Planning,
surface mobile). C'est un 2e ordre. Le verdict ne change PAS l'etat d'ouverture
d'un ordre (`estOuvert`, src/lib/etat-ordre.mjs) : `done` reste `done`, le verdict
est une donnee consultative posee a cote.

GATE (regle 4, gate avant depense) : point STOP apres la donnee verte (vecteurs
section 4 au vert). On ne touche a aucune surface d'UI ni a aucun build front avant
ce point. Si le lot gonfle, on s'arrete a la donnee.

## 7. Interdits

- Aucune operation sur `.git` (rebase, reset, remote, init) sans annonce prealable
  a l'autre agent du depot (regle 14). Commit etroit : `git add <chemins>`, jamais
  `-A` (regle 14).
- Ne pas rendre les champs obligatoires : casser la retrocompat, c'est invalider
  tout le bus existant.
- Ne pas deviner un verdict ni une preuve depuis autre chose que l'evenement qui la
  porte (memes regles d'etancheite que `project` et `depends_on`).
- Ne pas toucher l'UID : l'`order_id` reste genere, jamais choisi (CHAMPS_REFUSES,
  supervisor.mjs:557).

## 8. Criteres de done, avec la preuve attendue pour chacun

1. `verdict` accepte par le bus et round-trip -> vecteur VERDICT-TYPE vert + son
   levier rouge.
2. Les trois champs projetes sur l'ordre -> vecteur PROJECTION-TROIS vert.
3. Un verdict orphelin est compte, pas perdu -> vecteur VERDICT-ORPHELIN vert.
4. Un verdict depasse par une re-livraison est marque perime -> vecteur
   VERDICT-PERIME vert + son levier (ignorer `reply_to`) rouge.
5. Partition mobile close -> `verifierProjectionOrdre` vert avec les quatre champs
   declares.
6. Retrocompat -> vecteur RETROCOMPAT vert (ordre/done sans champs inchanges).
7. La preuve attendue passe le dispatch -> vecteur WHITELIST-ORDRE vert.
8. Suite de tests sidecar complete au vert, avant toute UI (gate section 6).
9. Verdict de detclau attache avant merge (regle 7).
