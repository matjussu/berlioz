# CONCEPTION - Editeur Markdown rendu + commentaires review -> agent -> diff

Phase 0 (analyse d'abord, aucun code de production). Ordre `2026-09-05-2022-claudette-editeur-md-review-phase0`.
Base mesuree : `main` = `7f399f5` (verifie == `origin/main` le 2026-09-05). Toutes les affirmations
porteuses de ce document citent leur mesure (regle 13). Rien n'est encore code cote produit.

Rappel du cadrage (decisions Matteo, design valide bloc par bloc) : l'agent edite directement le
fichier (pas de track changes, Q1=a) ; commentaires ephemeres, aucune persistance (Q2=a) ;
lot 1 = lecture + commentaires + envoi + diff, l'edition WYSIWYG par Matteo est le lot 2 (Q3=a).
Approche 1 retenue : socle editeur Plate des le lot 1 en lecture seule, pour ne pas refaire
l'ancrage au lot 2.

---

## 1. GATE LIB - verdict : PLATE TIENT, pas de bascule Milkdown

Mesure jetable hors chemin de prod (scratchpad, `plate-gate/`). Versions installees et mesurees :
`platejs` 53.3.11, `@platejs/markdown` 53.3.3, `remark-gfm` 4.0.1 (Plate v53, courant).
API headless confirmee par context7 puis mesuree sur les exports reels des paquets (pas des noms
de doc) : `createSlateEditor` (paquet `platejs`), `deserializeMd(editor, md)` / `serializeMd(editor,
{ value })` (paquet `@platejs/markdown`), plugins headless `Base*` (`BaseBasicBlocksPlugin`,
`BaseBasicMarksPlugin`, `BaseTablePlugin` + row/cell/header, `BaseLinkPlugin`, `BaseListPlugin`),
GFM via `MarkdownPlugin.configure({ options: { remarkPlugins: [remarkGfm] } })`.

Corpus : 24 `.md` reels selectionnes pour couverture sur 700 classes (300 projets + 400 vault),
avec tableaux, blocs de code, liens, HTML brut, frontmatter, callouts Obsidian, wikilinks.
Round-trip mesure = `deserializeMd` puis `serializeMd`, compare a l'original.

Resultats (metriques dans `plate-gate/out/metrics.json`) :

| Mesure | Resultat |
|---|---|
| Deserialize+serialize qui plante (throw) | 0 / 24 |
| Perte de contenu visible (mots) | max 0,2 % ; residu = fragments d'URL / code inline (`pdf`, `class`, `le`), aucun bloc perdu |
| Idempotence (r2 == r1) | 23 / 24. Le seul non-idempotent est un MOC Obsidian (callouts + 14 wikilinks), pas un doc projet |
| Tableaux preserves | 24 / 24 en nombre ; reformatage = padding d'alignement des colonnes, contenu identique |
| Blocs de code preserves | oui, y compris langages inconnus (```dataview) |
| HTML brut preserve | oui (comptes html raw==r1) |

L'egalite octet a octet est nulle (0/24), et c'est attendu : un serialiseur Markdown reformate
toujours (alignement des tableaux, style des marqueurs, echappements). **Le bon critere n'est pas
octet==octet mais : aucun contenu perdu + reformatage STABLE.** L'idempotence (23/24) prouve que le
reformatage converge : une deuxieme edition ne fait pas re-churner le fichier. C'est exactement la
propriete dont le lot 2 (sauvegarde WYSIWYG) a besoin.

### 1.1 Le seul point dur : le frontmatter (mitige, mesure)

Sans handler dedie, Plate detruit la STRUCTURE du frontmatter YAML : `---` d'ouverture devient `***`
(thematic break) et le YAML est parse comme du Markdown (`## description:`, `* Projets`). Les mots
survivent, la structure non. Sur une sauvegarde (lot 2) cela corromprait le frontmatter. Ca touche
aussi des docs projet (`.claude/commands/claudette-retro.md`), donc ce n'est pas optionnel.

Mitigation MESUREE (pas supposee, regle 9), deux pistes testees sur 8 fichiers a frontmatter :

- **A. Split-off (RETENUE)** : retirer le bloc `^---...---` avant de donner le corps a Plate, garder
  la chaine frontmatter, la re-prefixer verbatim a la serialisation. Mesure : frontmatter re-attache
  OCTET POUR OCTET (8/8), 0 perte sur le corps. Le frontmatter n'entre jamais dans Plate, il ne peut
  donc pas etre mute. Bonus : l'editeur n'affiche que le corps (la metadonnee reste cachee), ce qui
  est de toute facon le bon comportement.
- **B. `remark-frontmatter` dans Plate (ECARTEE)** : ajouter le plugin remark ne suffit PAS -
  `fmLead` preserve = non sur 8/8. Le serialiseur Plate ne remappe pas le noeud yaml. Il faudrait un
  handler custom, plus de travail et incertain.

### 1.2 Caveats Obsidian (hors perimetre produit, documentes)

Callouts `> [!info]` -> blockquote avec `[!info]` echappe (`\[!info]`) ; wikilinks `[[x]]` -> texte
brut. Ces syntaxes sont propres a Obsidian. La page Projets ouvre les fichiers du DOSSIER d'un projet
(READMEs, specs, BACKLOG, docs), pas des notes de vault. Donc hors perimetre. A ne traiter (remark
plugins dedies) que si un jour on ouvre des notes de vault - non demande.

### 1.3 Bundle ajoute par Plate (mesure, pas estime)

esbuild, imports de l'ensemble editeur React + markdown + basic-nodes + table + link + list,
`react`/`react-dom` externalises (deja livres par Berlioz), minifie :
**1,08 Mo brut / 328 Kio gzip**. C'est un MAJORANT (imports d'espaces de noms complets ; le lot 1
read-only tree-shake en dessous). Pour une app Tauri desktop chargee depuis le disque local (pas de
transfert reseau), c'est acceptable et comparable a tout editeur ProseMirror/Slate. Ne change pas le
verdict.

### 1.4 Lib de diff pour le Bloc 4 (mesure)

`diff` (jsdiff) : v9.0.0, licence **BSD-3-Clause** (permissive), 816 Kio installe. `diffLines`
convient au diff ligne a ligne. Retenue sous reserve du gate statique au lot de code.

---

## 2. RE-VALIDATION DES POINTS D'ACCROCHE (contre `main` a jour)

Verifie a la main sur `7f399f5`. Quatre points confirmes tels que decrits, DEUX corrections
porteuses.

| Point | Verdict | Emplacement |
|---|---|---|
| `chat.send` = `({agent,text}) => chatSend(agent,text)` | CONFIRME | `sidecar/src/supervisor.mjs:4072`, appele `src/hooks/useRoster.ts:747`. Texte seul suffit au Bloc 3 (le message review est du texte structure). `chatSend(slug,text,image)` a un 3e param image NON transmis par ce handler - sans effet pour nous |
| `agent.list` = readdir agents -> agentStatus | CONFIRME | `supervisor.mjs:4068`. Chaque entree porte `{slug, name, status, model, effort, pid, ...}`. Le selecteur du Bloc 3 a slug + statut |
| `project.changed` business-event only, aucun watcher fs | CONFIRME | 6 emits business (`supervisor.mjs:373/3755/3770/4330/4417/4427`). Aucun `fs.watch`/`chokidar` dans `sidecar/src` (commentaire explicite `aggregate.mjs:694`) |
| Aucune lib Markdown dans les package.json | CONFIRME | racine + sidecar. Plate est une dependance genuinement neuve |

### 2.1 CORRECTION 1 (porteuse) - `chat.inbound` n'est PAS le declencheur du diff

Mesure : `chat.inbound` est emis UNIQUEMENT par le connecteur Telegram (`sidecar/src/telegram/connector.mjs:340` et `:416`), quand un message HUMAIN arrive pour un agent. Payload
`{ agent, key, kind:"text"|"voice"|"photo", text, at, via }` ; `agent` = l'agent DESTINATAIRE du
message Telegram. Consomme a `useRoster.ts:398`. **Il n'est jamais emis quand un agent finit un tour
ou ecrit un fichier.** Aucun evenement n'existe pour "l'agent X a edite le fichier Y" (aucun watcher
fs, cf ci-dessus).

Consequence : le "declencheur chat.inbound filtre sur l'agent" du Bloc 4 ne fait pas ce que l'ordre
suppose. Options :
- **MVP retenu : bouton manuel "Voir les changements"** (l'ordre le prevoit deja en parallele). Zero
  evenement requis, zero modif moteur. Matteo clique quand il juge l'agent parti au travail.
- Un declencheur AUTO necessiterait un NOUVEL evenement moteur (fin de tour d'agent, ou signal
  d'ecriture fichier). C'est une modif moteur -> a trancher avec Matteo, hors lot 1 par defaut.

### 2.2 CORRECTION 2 (porteuse) - `project.asset.preview` plafonne a 2000 caracteres

Mesure : `previewAsset` (`sidecar/src/projects/preview.mjs`, `MAX_TEXT_CHARS = 2000`) lit le fichier
en entier puis TRONQUE l'affichage aux 2000 premiers caracteres (`truncated:true` au-dela). Donc ce
chemin ne peut NI rendre un document complet (Bloc 1) NI relire un fichier pour le diff (Bloc 4).

Consequence : il faut un NOUVEAU verbe moteur de lecture plein-texte (lecture seule, additif), par
ex. `project.asset.read` (contenu complet, sans troncature) ou une option `full:true` sur le verbe
existant. C'est le seul besoin moteur du lot 1 cote lecture. A signaler (fait ici), pas a faire en
silence.

### 2.3 Points de montage UI (confirmes)

`src/components/roster/Projets.tsx` (deux volets, liste 240px) monte `ProjectDashboard` quand un
projet est selectionne. `src/components/roster/dashboard/ProjectDashboard.tsx` rend la grille Assets
(`:636`) via `AssetCard` (`:638`). `src/components/roster/dashboard/AssetCard.tsx` appelle
`project.asset.preview` et rend `preview.text` dans un `<pre>`. La vue Document se monte a partir de
l'ouverture d'un asset `.md`/`.txt` depuis cette grille.

---

## 3. CONCEPTION DES BLOCS

### Bloc 1 - vue Document (read-only)
- Point de montage : ouverture d'un asset texte depuis la grille Assets -> le volet detail de
  `Projets.tsx` bascule sur une vue Document (retour vers le dashboard projet).
- Lecture : nouveau verbe plein-texte (correction 2.2) -> split-off frontmatter (1.1) -> `deserializeMd`
  du corps -> editeur Plate `readOnly`. `.txt` : rendu tel quel (pas d'interpretation Markdown, editeur
  en mode texte brut). Fichier introuvable : `previewAsset` rend deja `{mode:"none",missing:true}` ->
  etat "fichier introuvable".
- Bundle : cf 1.3 (mesure).

### Bloc 2 - commentaires (ephemeres, sur editeur read-only)
Ecart de conception A SIGNALER (l'ordre/recherche partait sur le mark `comment_<id>`) : le mark
`comment` de Plate MUTE le document (mark sur la feuille de texte), ce qui entre en tension avec (a)
le read-only du lot 1 et (b) l'ephemere du Q2. Recommandation : ancrer le surlignage par DECORATION
Slate (plage calculee, ne mute pas le document) - compatible read-only, ephemere par nature. L'ancre
DURABLE envoyee a l'agent reste le TEXTE (passage cite + contexte), captee au moment du commentaire,
donc la derive d'une decoration apres edition (lot 2) n'affecte pas la charge utile. A verifier en
spike lot-1b dans l'app reelle : application d'un surlignage (decoration ou mark) sur un editeur
Plate read-only. Si le mark s'avere requis pour le lot 2, le trancher a ce moment.
- Selection souris + double-clic mot -> bouton flottant "Commenter" -> volet file a droite (passage
  cite + contexte + remarque, supprimable). Etat en memoire uniquement. Confirmation a la fermeture si
  file non vide.

### Bloc 3 - envoi
- Selecteur = TOUS les agents de `agent.list` (decision Matteo, pas de filtre projet). Statut affiche
  (l'entree porte `status`) pour savoir si l'agent est arrete.
- "Envoyer" unitaire + "Tout envoyer" -> `chat.send` ({agent, text}) avec le message texte structure
  (format ci-dessous). Capture de l'INSTANTANE "avant" du fichier (plein-texte) au moment de l'envoi.
  Les remarques envoyees sortent de la file.
- Format (reference ordre) : `Review du fichier <chemin relatif> (N remarque(s)). Modifie directement
  le fichier.` puis liste numerotee `Passage: "<texte exact>" / Contexte: "<phrase autour>" /
  Remarque: <remarque>`.

### Bloc 4 - diff
- Declencheur : bouton manuel "Voir les changements" (cf 2.1 ; PAS chat.inbound). Un declencheur auto
  est un item moteur separe a trancher.
- Relecture : nouveau verbe plein-texte (2.2), comparaison a l'instantane "avant" via `diff`
  (jsdiff, 1.4), rendu ajouts/suppressions ligne a ligne.
- Etats : modifie (diff exact) / inchange ("Aucun changement", jamais un faux diff) / fichier disparu.
  Bouton "Voir la nouvelle version".

---

## 4. FALSIFICATION (regle 9) - par surface, chaque garantie doit rougir sous levier

| Garantie | Levier de falsification | Rouge attendu |
|---|---|---|
| Passage cite disparu du fichier -> envoi bloque et signale | injecter un fichier ou le passage capte n'existe plus au moment de l'envoi | l'envoi refuse ; sans le garde, il partirait |
| Agent arrete -> demarre et recoit | cibler un agent STOPPED | sans le start (param `agent`, pas `slug`), le message n'arrive pas |
| Fichier inchange -> "Aucun changement", jamais un faux diff | instantane == relecture | sans le predicat d'egalite, un diff vide s'afficherait comme un faux changement |
| Fichier modifie -> diff exact | agent ecrit une modif connue | le diff doit refleter exactement la modif |
| `.md` tableau+code+liens -> rendu sans casse | doc a features | perte de bloc = rouge (mesure gate = 0 perte) |
| `.txt` -> aucune interpretation | doc avec syntaxe Markdown-like | rendu brut ; si interprete, rouge |
| Frontmatter -> preserve a la sauvegarde (lot 2) | doc a frontmatter, save | split-off re-attache octet pour octet (mesure 1.1) ; sans split-off, corrompu |
| Fermeture avec file non vide -> confirmation | file non vide + fermeture | sans le garde, perte silencieuse des commentaires |

Chaque levier appelle la vraie fonction du produit, pas un sabotage artificiel (patron Berlioz).

---

## 5. BESOINS MOTEUR SURFACES EN PHASE 0 (a signaler, pas faits en silence)

1. **Verbe de lecture plein-texte** (correction 2.2). Additif, lecture seule. Necessaire au Bloc 1
   (rendu complet) ET Bloc 4 (relecture pour diff). Le seul besoin moteur du lot 1.
2. **Declencheur diff auto** (correction 2.1). OPTIONNEL. `chat.inbound` ne convient pas ; un auto
   demanderait un nouvel evenement moteur (fin de tour agent). MVP = bouton manuel, zero moteur.
   A trancher avec Matteo.

Hors ces deux points, le moteur n'est pas modifie au lot 1.

---

## 6. DECOUPAGE EN LOTS (propose, recettes intermediaires)

- **Lot 1a - vue Document.** Verbe plein-texte moteur (1 ci-dessus) + split-off frontmatter + editeur
  Plate read-only monte dans le volet detail + `.txt` brut + fichier introuvable + mesure bundle
  reelle tree-shakee. Recette : ouvrir un `.md` reel d'un projet, il s'affiche rendu ; un `.txt`
  s'affiche brut ; un fichier retire montre "introuvable". Gate statique (tsc/lint/tests) + falsif
  rendu/`.txt`. verify-kit v2 (baseline + oracle) sur la surface.
- **Lot 1b - commentaires + file.** Spike d'abord : surlignage (decoration vs mark) sur editeur
  read-only, tranche. Puis selection + bouton flottant + volet file + confirmation fermeture. Recette :
  commenter 3 passages, les voir dans la file, en supprimer un, fermer avec file non vide -> confirmation.
  Falsif fermeture-file-non-vide.
- **Lot 1c - envoi + diff.** `chat.send` texte structure + instantane avant + sortie de file ;
  bouton "Voir les changements" + relecture + diff + etats. Recette finale (Matteo) : ouvrir un vrai
  `.md`, commenter 3 passages, envoyer a un agent, voir le diff. Falsif passage-disparu, agent-arrete,
  fichier-inchange.

---

## 7. QUESTIONS OUVERTES POUR MATTEO

1. **Declencheur du diff** : bouton manuel "Voir les changements" seul (MVP, zero moteur) suffit-il,
   ou veut-il un declenchement AUTO (= nouvel evenement moteur "fin de tour agent", modif moteur) ?
2. **Ancrage des commentaires** : OK pour la decoration ephemere (recommandee, read-only + ephemere)
   plutot que le mark `comment` mutant le document ? L'ancre envoyee a l'agent reste le texte cite.
3. **Frontmatter a l'ecran** : le cacher (split-off, recommande) ou l'afficher en tete de la vue
   Document en lecture seule ?
4. **Verbe plein-texte** : nouveau verbe `project.asset.read` dedie, ou option `full` sur
   `project.asset.preview` existant (je penche pour un verbe dedie, le plafond 2000 existe pour une
   raison d'affichage qu'on ne veut pas relacher globalement) ?

---

Ce document est la sortie de la Phase 0. Aucun code de production n'a ete ecrit. Le gate lib est vert
(Plate, avec split-off frontmatter mesure). Les mesures brutes sont dans `plate-gate/` (scratchpad,
jetable). En attente du checkpoint GO de Jarvis avant le lot 1a.
