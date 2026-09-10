# Inventaire fonctionnel de la maquette Berlioz (handoff Claude Design)

Source : `/tmp/claude-1000/-home-matteo-linux/9e955638-17fc-44fc-b8fb-436d0ce1c47e/scratchpad/handoff/berlioz-console-setup/project/`
Méthode : lecture directe du HTML/CSS/JS/TSX (12 556 lignes hors uploads). Les numéros de ligne renvoient aux fichiers originaux. Lecture seule, aucun jugement esthétique. `berlioz-design-system.md` et `tokens.css` ne sont pas résumés (déjà connus).

Conventions de ce rapport : "en dur" = valeur codée dans le HTML ou un objet JS, sans source de données ; "absent" = état qu'aucun code ne prévoit ; les textes mockés contenant un tiret long sont recopiés tels quels entre guillemets.

Fait structurant à retenir avant tout : le logo SVG du header (environ 4 000 caractères) et le générateur d'avatars (environ 320 lignes) sont dupliqués dans chaque page HTML (home l.1141-1465, graph l.263-586, planning l.159-482, projets l.552-876). Seuls `berlioz-mobile.html` et `berlioz-mobile-options.html` chargent `berlioz-avatars.js`.

---

## A. Écrans principaux

### A.1 berlioz-home.html (1518 lignes) : Accueil / régie, V7 validée, référence absolue

Rôle : tableau de bord de supervision, un seul écran vertical : rideau de chargement, header, fenêtre ciel (horloge + planning + notes), bandeau d'accord, flotte d'agents. Le panneau agent est injecté par `berlioz-panneaux.js`.

Zones (haut en bas) :

1. Rideau de chargement `.boot` (HTML l.748-754, CSS l.720-743, script l.1477-1515). Données : marque "BERLIOZ" avec carré orange, date du jour en toutes lettres FR majuscules (`toLocaleDateString('fr-FR', {weekday, day, month})`), horloge 4 chiffres + deux-points orange, 4 étapes "CONNEXION / SYSTEME / AGENTS / PRÊT". Aucune de ces étapes ne correspond à une mesure réelle : le script attend 750 ms par étape (l.1492).
2. Header (l.758-785, 72 px) : logo SVG inline (l.760) + "BERLIOZ" ; nav 5 onglets ACCUEIL (badge orange "1", id `badge`), GRAPH, PLANNING, PROJETS, RÉGLAGES ; à droite : quota "5H" barre hachurée `scaleX(.68)` + "68%", quota "Semaine" `scaleX(.24)` + "24%", flotte "2 actifs". Tout est en dur. `berlioz-theme.js` insère un bouton "Sombre/Clair" en tête de `.head-right` (theme.js l.112).
3. Ciel `.sky` (l.788-892) : 3 couches de masques SVG (étoiles, nuages l2, nuages l1) recolorées par `data-sky` ; grille 3 colonnes `.row--top` (1.1fr / 1.2fr / 1fr, l.302) :
   - Horloge (l.796-800) : "HH:MM" (colon orange), date "Mardi 18.08.2026" remplacée au tick par `jours[d.getDay()] + ' ' + JJ.MM.AAAA` (l.988), fuseau "Paris · UTC+2" en dur.
   - Carte "Aujourd'hui" (l.803-860) : lien "Planning →" (`href="#"`, aucun handler) ; 3 créneaux `li.slot` avec `data-start`/`data-end` : "10:00–11:00 / RDV — point alternance / Visio", "14:00–15:30 / Kiné / Cabinet", "20:00 (fin 22:00) / Resto — Ella / Perso". Sous-section Emails (l.827-858) : "Emails · 2 non lus" (compteur en dur), lien "Boîte →" (`#`) ; 3 mails : EDF "Votre nouveau contrat d'électricité est disponible" 14:32 non lu ; Dauphine-PSL "Calendrier M2 ID — rentrée et soutenances" 11:07 non lu ; FFF "Convocation — match de dimanche" Hier, lu (`.mail--read`, point creux).
   - Carte "Notes · 2" (l.863-890) : 2 cases à cocher "Répondre au mail EDF", "MàJ du CV — ajouter Berlioz" ; pied : bouton fantôme "+ Nouvelle tâche" et composeur masqué (input "Intitulé…", bouton "Ajouter", radios Note / Événement, champs `date` + `time` masqués, "Fermer ×").
   - Lecteur Deezer : le CSS existe (`.player`, `.cover`, `.transport`, `.prog`, l.526-577) mais aucun bloc HTML dans le body. Le lecteur n'apparaît que dans le port React (`ecrans/Accueil.tsx` l.199-222).
4. Bandeau d'accord `.approval` (l.895-906) : avatar `data-seed="Claudette"`, label orange "[ Accord requis ] — Claudette", message display "Pousser la branche de correctif sur main", meta "Reçu 15:58 · branche fix/retry-handler · 12 fichiers · tests OK", boutons "Autoriser" (solid) et "Détail".
5. Flotte (l.909-962) : 4 lignes `.agent` (grille 260px / 1fr / 130px) : avatar, nom, rôle, sismographe `.tl`, coût.
   - JARVIS, "Orchestration · main", `data-ev="2r2;5u3;9u2;13r3;18u2;24c;29u3;34r2;40u2;45u3;52r2;58c;64u2;70r3;77u2;83u3;88r2;93u2"`, `data-tracer="live"`, coût "210K" / "4 min 30".
   - CLAUDETTE, "Attend votre accord" (`.agent-role--alert`, id `claudette-status`), `data-tracer="wait"`, "110K" / "1 min 50".
   - FRONTIA, "Frontend · à l'arrêt", `.agent--off`, `.tl-idle` avec `title="À l'arrêt depuis 12:40"`, "—" / "arrêt 12:40".
   - VIGIE, "Veille et arbitrage", tracer live, `data-speed="1.8s"`, "38K" / "continu".
   Format `data-ev` (parse l.1106-1115) : `position%` + type `u` (écrit, tick vers le haut) / `r` (lit, vers le bas) / `c` (commit, barre orange 7 px) + largeur optionnelle (x3 px).

Interactions :
- Composeur (l.1018-1096) : clic "+ Nouvelle tâche" ouvre et focus ; "Fermer ×" ou Escape ferme et vide ; radio Événement affiche date + heure et préremplit la date du jour ; "Ajouter" ou Entrée : Note -> nouvelle `li` cochable et compteur mis à jour (compte les `li`, pas les cochées) ; Événement -> nouveau `li.slot` inséré chronologiquement parmi les créneaux du jour (fin = début + 1 h plafonné 23 h, tag "Ajouté") ou ajouté en fin de liste avec `data-date` et tag "JJ/MM" si autre jour (l.1057-1085).
- Case à cocher : texte barré via CSS ; `change` recalcule le compteur.
- "Autoriser" (l.1126-1137) : bandeau `.done` (opacité .45, message barré), bouton devient "Autorisé" désactivé, badge de l'onglet supprimé, statut Claudette devient "Backend · push en cours" sans alerte, la pulsation d'attente est remplacée par l'égaliseur live.
- "Détail" : aucun handler.
- Clic sur une ligne de la flotte (l.1470-1475) : `BerliozPanels.open(seed.toUpperCase())`.
- Nav : liens relatifs vers les 4 autres pages. Alt+T bascule le thème (theme.js).
- Persistance localStorage : `berlioz.theme` (theme.js) et `berlioz.apanel` (panneaux.js). Rien pour les notes, événements ajoutés, accord : tout est perdu au rechargement.

États couverts : créneau passé (barré, opacité .35) / en cours (liseré orange, tag "En cours") / à venir, recalcul toutes les 30 s (l.995-1005) ; agent live / wait / off ; accord fait ; ciel dawn 6-9 h, day 9-18 h, dusk 18-21 h, night sinon (l.971-978), recalcul chaque minute. `.slots-empty` (l.390) est défini en CSS mais jamais rendu. États absents : aucun agent, aucun mail, agent en erreur, quota atteint, agent en pause, chargement ou erreur de données, "non mesuré" (le tiret "—" de Frontia tient lieu d'absence de coût).

Animations : nuages `driftA` 90 s linear infinite et `driftB` 55 s (l.244-245), coupés en `prefers-reduced-motion` (l.246-248) ; `background` du ciel transition .6 s ; égaliseur `.tl-eq` 5 barres `eqA/eqB/eqC` .8 s `steps(2, jump-none)` décalées de .15 s, 5e barre orange (l.632-639) ; pulsation d'attente `pulse` 2.6 s ease-in-out (l.647-654) ; reduced motion : égaliseur et pulsation figés, pulsation posée à 88 % (l.655-658) ; boutons `.btn` transition .12 s ; rideau : chiffres aléatoires toutes les 55 ms, 4 étapes x 750 ms, pause 380 ms, rideau `translateY(-100%)` .7 s `steps(14, end)`, horloge `.fly` .75 s `cubic-bezier(.3,0,0,1)` vers la position réelle de `.clock-time` (mesure `getBoundingClientRect`, échelle = ratio des font-size), 780 ms puis `boot.remove()` ; deux-points clignotant `bootblink` 1 s ; reduced motion : rideau et vol sans transition (l.740-743). Horloge tick 1 s.

Navigation : onglets vers graph / planning / projets / reglages ; panneau agent (dock) ; "Planning →" et "Boîte →" inactifs.

Dépendances : Google Fonts Archivo Black + Space Mono (l.9), `berlioz-theme.js` (l.745), `berlioz-panneaux.js` (l.1467) ; logo SVG et générateur d'avatars inlinés.

Mock en dur : quotas 68 % / 24 %, "2 actifs", badge "1", 3 créneaux, 3 mails, 2 notes, accord Claudette (branche fix/retry-handler, 12 fichiers, tests OK, 15:58), 4 agents avec traces d'événements, coûts et durées, "Paris · UTC+2", heure d'arrêt 12:40.

### A.2 berlioz-graph.html (590 lignes) : carte des agents et de leurs liaisons

Rôle : vue spatiale des agents sous forme de nœuds déplaçables reliés par des fils orthogonaux.

Zones :
1. Header identique à l'accueil (GRAPH actif, badge ACCUEIL "1", quotas 68 / 24, "2 actifs").
2. Viewport (l.102-130) : grille de fond 40 px, monde 2000 x 1200 px, SVG `.wires`. 4 nœuds (222 px) positionnés en dur : JARVIS "Boss" "210K · 4 min 30" pip live (470, 540) ; CLAUDETTE "Tech Leader" "110K · 1 min 50" pip wait (938, 370) ; FRONTIA "Frontend Expert" "— · arrêt 12:40" `.node--off` (898, 730) ; VIGIE "CM" "38K · continu" pip live (1328, 590). Les rôles diffèrent de l'accueil (Orchestration · main, etc.).
3. Liaisons `LINKS` (l.142-146) : jarvis-claudette active ; jarvis-frontia inactive ; frontia-vigie inactive. Pas de lien jarvis-vigie.

Interactions (l.205-259) : molette = zoom .4 à 2 par pas x1.12 centré sur le curseur, la grille de fond suit ; pointer sur le fond = pan ; pointer sur un nœud = drag (borné au monde), les fils sont redessinés à chaque déplacement (routage bord à bord, l.152-168) ; `resize` recentre. Aucun clic n'ouvre de panneau agent (`berlioz-panneaux.js` est chargé l.588 mais `BerliozPanels` n'est jamais appelé dans ce fichier). Positions non persistées.

États : lien actif (trait plein 2 px, ports carrés pleins, 2 paquets orange en `animateMotion` 2.8 s, le second démarre à 1.4 s en sens inverse `keyPoints 1;0`) ; lien inactif (pointillé 5 6, ports à 45 %) ; pip live orange fixe, pip wait `blink` 1.1 s `steps(2, jump-none)`, pip off contour ; nœud off grisé. Reduced motion : pip wait figé, paquets masqués (l.77). Absents : sélection, ajout ou suppression de nœud ou de lien, agent en pause, vue vide, plus de 4 agents.

Navigation : header uniquement. Dépendances : fonts, theme.js (l.79), panneaux.js (l.588), avatars inlinés.

### A.3 berlioz-planning.html (542 lignes) : kanban des tâches

Rôle : 4 colonnes de cartes (tâches d'agents) et une boîte de dialogue de détail.

Zones :
1. Header (PLANNING actif).
2. Board (l.108-142) : Backlog (compteur 4), En cours (`.col--live`, compteur inversé, 3), Bloquée (`.col--block`, en-tête orange, 2), Livrée (4). Chaque carte : projet (label), titre, avatar 20 px + nom d'agent, KPI à droite.
   - Backlog : Facturation "Migration du schéma de facturation" Jarvis ; Plateforme "Audit des dépendances npm" Claudette ; API "Spécification des webhooks sortants" Vigie ; Marketing "Refonte des e-mails transactionnels" Frontia. Pas de KPI.
   - En cours (`.card--live`, ombre dure) : Backend "Correctif du retry-handler" Claudette "110K · 1 min 50" (`b.dur data-s="110"`) ; Release "Orchestration de la release 2.7" Jarvis "210K · 4 min 30" (`data-s="270"`) ; Veille "Surveillance des flux concurrents" Vigie "38K · continu".
   - Bloquée (`.card--block`, bord et ombre orange) : Backend "Push du correctif sur main" Claudette "15:58" raison "Attend votre réponse" ; Frontend "Intégration de la maquette panier" Frontia "12:40" raison "Attend votre réponse".
   - Livrée (`.card--done` opacité .55) : Veille "Rapport quotidien" Vigie 14:02 ; Ops "Nettoyage des logs S3" Jarvis 11:47 ; Frontend "Tests e2e du checkout" Frontia 10:12 ; Doc "Note de synthèse sprint 41" Claudette 09:38.
3. `dialog#detail` (l.144-157) : état, projet, titre, raison (si bloquée), description (`DESC` l.489-503, texte par titre), agent (avatar 28 px + nom), KPI avec libellé selon l'état (`KPI` l.504 : "Contexte · durée" scindé en "Contexte" + "Durée" pour En cours, "Reçu à" pour Bloquée, "Livrée à" pour Livrée, masqué pour Backlog).

Interactions (l.485-538) : clic, Entrée ou Espace sur une carte ouvre `showModal()` ; "Fermer" ou clic sur le backdrop ferme ; les durées `.dur` s'incrémentent chaque seconde au format "m min ss" (l.487-488). Pas de glisser-déposer, pas de changement d'état, pas d'action sur une tâche bloquée (pas d'"Autoriser" ici), pas de création ni de filtre.

États : 4 statuts de tâche ; bloquée avec raison. Absents : colonne vide, chargement, tâche sans agent, tâche assignée à plusieurs agents, priorité, échéance.

Animations : aucune `@keyframes` ; hover carte ; dialog natif ; pas de règle reduced-motion nécessaire. Dépendances : fonts, theme.js (l.85), panneaux.js (l.540), avatars inlinés.

### A.4 berlioz-projets.html (927 lignes) : projets, fiche projet, tiroir Fichiers, vue Document

Rôle : liste des projets, fiche détaillée par projet, tiroir latéral gauche des fichiers, et vue Document intégrée (même code que A.6).

Zones :
1. Header (PROJETS actif).
2. `#v-liste` (l.342-354) : grille de cartes (280-320 px, fond quadrillé) : BERLIOZ (couverture générée `data-cover="Berlioz"`, "Actif" orange), RIDKOD ("En veille" atténué), carte pointillée "+ Importer ou créer" (aucun handler).
3. `#v-berlioz` (l.357-405) : hero 210 px avec couverture générée, plaque "← PROJETS" + h1 ; `details` "Liens" (Domaine, Dépôt, Prod, tous `href="#"`) ; barre de specs : Type "Projet", Statut "Actif", Créé "20/07/2026", Source "Vocal Matteo · 19/07 23h53", barre de langages segmentée JavaScript 64 % (ink) / HTML 21 % (orange) / CSS 11 % (hachure) / Rust 4 % (pointillé) ; colonne gauche : résumé (texte), "Backlog" avec lien "Ouvrir le planning" (`berlioz-planning.html`) et 4 lignes numérotées (titre + `time` "05/09 · 15h58", "05/09 · 15h12", "05/09 · 09h12", "04/09 · 18h40") ; colonne droite : "Assets" + lien "Tout voir · 84" (`.files-open data-project="Berlioz"`), 6 vignettes 3:4 (extension, date relative, nom : maquette-home.jpeg 2 h, brief-produit.pdf hier, design-system.md hier [ouvrable, `data-file`], spec-fonctionnelle.docx 19/08, pitch-produit.pptx 18/08, logo-condense.png 18/08) ; "Dépôt" "main · 128" et 3 commits (hash orange, message, temps : a41f2c "feat: page planning" 2 h ; 9d03b7 "fix: retry-handler" hier ; c7e881 "chore: tokens" 19/08).
4. `#v-ridkod` (l.408-450) : même structure : En veille, créé 02/05/2026, source "Vocal Matteo · 01/05 22h10", TypeScript 71 / Swift 18 / JSON 11, résumé escalade, backlog 2 lignes (03/05 · 14h20, 03/05 · 10h02), assets 3 ("Tout voir · 9", notes-produit.md ouvrable), dépôt "main · 12", 2 commits (4be2a1 "init: squelette expo", 77c0d3 "docs: notes produit").
5. `#v-doc` (l.452-511) : vue Document, identique à A.6.
6. `#fdrawer` (l.524-529, script l.879-923) : tiroir gauche 480 px : "FICHIERS", compteur "84 · 212 Mo" (ou "9 · 14 Mo"), "Fermer ✕", champ `search` "Rechercher un fichier", grille 4 colonnes, pied "N images / N documents / N code" extrapolé à partir de l'échantillon (`k = total / list.length`, l.905-906). Données `FILES` (l.882-895) : Berlioz 20 fichiers listés sur 84 (JPEG, PDF, MD, DOCX, PPTX, PNG, SVG, JSON, CSV, HTML : nom, date relative, type img/doc/code), Ridkod 9 sur 9.

Interactions :
- Clic, Entrée ou Espace sur une carte projet -> `show(id)` : masque les autres vues, `history.replaceState('#v-berlioz')`, scroll en haut ; au chargement la vue est restaurée depuis le hash (l.547-548) ; "← PROJETS" revient à la liste.
- "Tout voir" (l.915) ouvre le tiroir : `body.fso` (frame translatée de 26 px vers la droite, sauf si un panneau agent est ouvert `.apo`), `aria-hidden=false`, focus du champ après 300 ms. Cmd/Ctrl+K ouvre le tiroir du projet visible (l.919) ; Escape le ferme en phase de capture (l.920) ; "Fermer ✕". La recherche filtre par sous-chaîne du nom, affiche "Aucun fichier" si zéro résultat (l.908-912).
- Clic sur un asset `.md` ou `.txt` (fiche ou tiroir, `data-file`) ouvre la vue Document (document.js l.96-97) ; le tiroir est refermé (document.js l.108). Un fichier absent de `FILES` de document.js (`notes-produit.md`) reçoit un contenu par défaut "# nom / Contenu du fichier." (document.js l.93). Les autres types (JPEG, PDF, DOCX, PPTX, PNG) n'ont aucun handler.
- Persistance : hash de vue uniquement ; `berlioz.apanel`, `berlioz.theme`.

États : projet Actif / En veille ; tiroir sans résultat. Absents : aucun projet, projet en cours de création ou d'import, erreur, chargement, plus de 2 projets, projet sans dépôt.

Animations : hover carte (ombre dure 6 px), tiroir `transform .3s`, frame `.3s`, chevron des liens `.15s` ; aucune `@keyframes` propre ; pas de règle reduced-motion dans ce fichier.

Dépendances : fonts, theme.js (l.318), panneaux.js (l.924), document.js (l.925) ; générateur avatars + couvertures inliné (l.552-876 ; les couvertures utilisent les 6 familles dont Trame et `preserveAspectRatio="xMidYMid slice"`).

### A.5 berlioz-reglages.html (137 lignes) : hub des réglages

Rôle : 4 tuiles plein écran (grille 2 x 2) menant, en principe, à des sous-écrans.

Zones : header (RÉGLAGES actif) ; tuiles : "Nouvel agent" (papier), "Messages" (encre), "Rituels" (encre), "Vue mobile" (papier), chacune avec un pictogramme SVG inline `crispEdges` (l.80-130).

Interactions : aucune. Les tuiles ont `tabindex="0"` et `role="button"` mais aucun handler ni lien. Hover : carré orange en coin + nom orange (l.51-53). Alt+T.

États : aucun. Absents : contenu réel des réglages (quotas, notifications, thème, version n'existent que sur mobile A.9), création d'agent, gestion des rituels.

Dépendances : fonts, theme.js (l.55), panneaux.js (l.135, pour restaurer les fiches ouvertes).

### A.6 berlioz-document.html (405 lignes) + berlioz-document.js (322 lignes) : vue Document

Rôle : lecture et édition d'un fichier Markdown ou texte d'un projet, remarques ciblées envoyées à un agent, diff après réécriture par l'agent, gestion des conflits. Le HTML est une fiche projet réduite (BERLIOZ) + la vue Document ; le même bloc est intégré dans `berlioz-projets.html`.

Zones :
1. Header (PROJETS actif).
2. `#v-fiche` (l.307-329) : hero 150 px (rayures ink/orange), plaque "← PROJETS" + "BERLIOZ", résumé, backlog 3 lignes, "Assets" "Tout voir · 84" (`#`, inactif ici), 6 vignettes dont 3 ouvrables : design-system.md, notes-recherche.md, journal-nuit.txt.
3. `#v-doc` (l.331-390) :
   - `.dbar` 52 px sticky : "← BERLIOZ" (nom du h1 de la fiche d'origine, js l.108), nom du fichier + meta "MD · 12 Ko · hier 18h40" ; barre d'outils d'édition masquée en lecture (H1 H2 H3 | B I code | liste, liste numérotée, lien, tableau) ; statut ("Non enregistré" orange avec carré, ou "Enregistré · HHhMM") ; boutons "Changements" et "Enregistrer" (masqués selon le mode) ; modes "Lecture" / "Édition" (`aria-pressed`).
   - Bandeaux sticky : `#band-agent` "Document modifié / JARVIS / N modification(s) · HHhMM · avant à gauche, après à droite / ↑ ↓ / Changements / Nouvelle version" ; `#band-conflict` hachuré orange "Modifié sur le disque / JARVIS / pendant votre édition · votre texte est intact, rien n'a été écrasé / Comparer" ; `#band-ro` "Lecture seule / Un bloc de code dans un item de liste ne se réécrit pas sans perte. Les remarques restent possibles." L'agent modificateur est JARVIS en dur (l.359, 367).
   - `.dbody` : `article#doc` (frontmatter en `details` replié "Frontmatter · N champs · conservé tel quel", corps rendu par un mini-parseur Markdown : h1-h3, code fences, tableaux, listes, paragraphes, inline `code`, gras, italique, liens) et `#diff` ; `aside.rail` "Remarques N · éphémères", 4 boutons agents (avatar 4 x 4, nom, sous-état : JARVIS actif, CLAUDETTE actif, FRONTIA veille, VIGIE arrêté `.off`), bouton "Envoyer tout" (libellé dynamique "Envoyer à X" / "Envoyer les N à X"), file `#queue` (vide : "Sélectionnez un passage ou double-cliquez un mot").
4. Popover fixe `#pop` "+ Remarque" ; modale `#veil/#modal` (titre orange, sous-titre, corps HTML, boutons).
5. Trois dispositions codées par `body[data-v]` : a = rail droit 380 px (défaut) ; b = marge type Docs (remarques positionnées en face de leur marque, `layoutMargin` js l.183-188) ; c = console basse 232 px avec file horizontale. Le sélecteur `.vsw` n'existe qu'en CSS (l.252-256) : aucun élément dans le body, donc b et c ne sont pas atteignables sans modifier le HTML.

Interactions (document.js) :
- Ouverture (l.96-110) : clic, Entrée ou Espace sur `.asset[data-file]` ; remise à zéro de l'état, meta, bouton Édition désactivé si `editable:false` (notes-recherche.md), bandeau lecture seule ; la fiche d'origine est masquée.
- Retour "←" (l.111-122) : si édition non enregistrée -> modale "Fermer sans enregistrer" ; si remarques non envoyées -> modale "Fermer et perdre les remarques" ; sinon fermeture.
- Remarque : sélection de texte dans le document (hors frontmatter, `selectionchange` débouncé 120 ms, ou double-clic) affiche "+ Remarque" au-dessus de la sélection ; clic -> `mark` numéroté (pending, contour pointillé), sélection multi-nœuds tronquée au premier nœud texte, remarque ajoutée à la file avec textarea auto-agrandie, contexte = titre de section précédent + phrase du bloc (l.141-145). Entrée valide, Shift+Entrée saut de ligne, Escape supprime, "Valider", "✕" supprime, clic sur la remarque ou sur la marque focalise et scrolle en douceur.
- Cible : clic sur un agent change `S.agent` et le libellé du bouton d'envoi.
- Envoi (l.213-233) : vérifie que chaque passage existe encore dans `S.disk`, sinon marque `lost` et modale "Envoi bloqué" (avec option d'envoyer les autres) ; modale "Envoi à X · N remarque(s)" affichant le message composé (l.208-212 : en-tête "[Remarques du reviewer humain — ...]", "Fichier : ", liste numérotée Section / Passage / Contexte tronqué à 140 c / Remarque) ; si l'agent est `.off` : mention "X est à l'arrêt : Berlioz le démarre avant d'envoyer" et bouton "Démarrer et envoyer", l'agent passe "actif" à l'envoi (l.229). Après envoi : marques `.sent`, "Envoyée à X · HHhMM". Simulation : 4 s plus tard l'agent réécrit le fichier (`applyRems` l.234-239 : ajoute le texte de la remarque en fin de ligne du passage, et "- Vue Document dans la page Projets" sous "## Chantiers"). En lecture : bandeau "Document modifié" + diff affiché automatiquement ; en édition : bandeau conflit.
- Diff (l.69-84, 247-254) : comparaison par blocs (LCS) puis par mots, cartes numérotées avec section et nature "Modifié / Retiré / Ajouté", ancien à gauche (liseré rouge `--del #B3111F`) / nouveau à droite (liseré vert `--add #1E7F3F`, seule entorse au tricolore, l.164) ; "Changements" bascule ; ↑ ↓ navigation cyclique avec scroll ; clic sur une carte la sélectionne ; "Nouvelle version" adopte le disque, supprime les remarques envoyées, renumérote.
- Édition (l.257-309) : "Édition" (si remarques non envoyées -> modale "Abandonner et éditer") passe `contentEditable`, masque le rail, élargit le document ; toolbar via `execCommand` (formatBlock, bold, italic, insertHTML code, createLink avec `prompt`, insertion d'un tableau 2 x 2, listes) ; toute saisie -> statut "Non enregistré" ; Ctrl/Cmd+S ou "Enregistrer" -> `save()` : sérialisation HTML -> Markdown (`toMd`), frontmatter réinjecté tel quel, garde de fidélité (texte visible vs relecture du Markdown, comparaison alphanumérique) sinon modale "Sauvegarde bloquée · Garde de fidélité" ; si le disque a changé (`S.disk !== S.base`) -> modale large "Conflit · Deux versions du même fichier" avec diff et choix "Reprendre la version du disque" / "Garder ma version" (puis confirmation "Écraser la version de JARVIS") ; `write` met à jour `FILES[..].src` en mémoire et affiche "Enregistré · HHhMM". "Lecture" pendant une édition sale -> modale Annuler / "Enregistrer puis quitter" / "Quitter sans enregistrer". "Comparer" (bandeau conflit) -> modale "Modifié sur le disque · JARVIS · non bloquant" avec diff.
- Escape ferme la modale ; clic sur le voile ferme.
- Fichiers `.txt` : rendu `pre-wrap`, pas de toolbar.

États couverts : lecture, édition, diff, lecture seule, document modifié par l'agent, conflit disque, remarque en saisie / validée / envoyée / perdue (passage introuvable), agent à l'arrêt, sauvegarde bloquée. Absents : erreur d'écriture réelle, fichier binaire ou image, chargement, agent modificateur autre que JARVIS, historique de versions, plusieurs documents ouverts.

Animations : aucune `@keyframes` ; `rem` transition `top .18s` (variante b) ; scroll `behavior: smooth`. Pas de règle reduced-motion.

Dépendances : fonts, theme.js (l.287), document.js (l.403). Pas de panneaux.js dans cette page.

Mock en dur : `FILES` (document.js l.3-10) : design-system.md (12 Ko, hier 18h40, éditable, contenu Markdown complet avec frontmatter title/version/statut), notes-recherche.md (4 Ko, 16/08, non éditable), journal-nuit.txt (2 Ko, 20/07 06h12, éditable, journal horodaté de la nuit du 19 au 20 juillet) ; `AGENTS` (l.11) : JARVIS actif, CLAUDETTE actif, FRONTIA veille, VIGIE arrêté ; avatar 4 x 4 propre (`av`, l.13, hash FNV, différent du générateur atelier).

### A.7 berlioz-panneau-agent-canva.html (853 lignes) : planche d'options du panneau agent

Rôle : document de conception (`<meta name="design_doc_mode" content="canvas">`), pas un écran produit. Sections identifiées par ids à citer en réponse ("1b + 1d + 1n + 1v"). Aucune interaction ; ancres internes seulement.

Contenu montré :
- Assemblages complets `1x` (l.245-300) et `1y` (l.302-368) : en-tête agent (avatar, "CLAUDETTE", "BACKEND · API & DONNÉES", chip "EN COURS" ou "ATTEND VOTRE ACCORD"), boutons "ENDORMIR / RÉGLAGES / FERMER ✕", fil, barre d'état, composeur "ÉCRIRE À CLAUDETTE…" + "ENVOYER". `1y` ajoute une colonne d'avatars à gauche (bascule d'agent sans fermer, actif détouré orange) et un bandeau hachuré "▪ CANAL TELEGRAM COUPÉ · RECONNEXION 00:14".
- Fil `1a` bulles asymétriques (toi = encre à droite, agent = fiche bordée à gauche, outils en marge filetée, agent→agent centré double cadre), `1b` rail charpenté (colonne vertébrale, marqueurs carrés), `1c` fiches à barre (carte par message, barre d'identité). Même conversation : "TOI · 09:41 VIA TELEGRAM" "Le webhook Stripe renvoie un 400 depuis ce matin. Trouve la cause." ; vocal 09:42 avec égaliseur et transcription en cours ; photo 09:43 "IMG_2841" "Le log complet en capture." ; "RÉFLÉCHIT" ; outils "Read api/webhooks.ts 0,8 s", "Grep « signature » 0,3 s / en cours", bash "$ npm run test:webhooks 00:12" ; "TOUR EN COURS · 02:41" ; réponse agent "IL Y A 2 MIN" + "TOUR · 03:12" ; a2a "CLAUDETTE → JARVIS 09:44 Il me faut la clé de test Stripe." et "JARVIS → CLAUDETTE 09:44 Déposée dans le vault, entrée « stripe-test »."
- Micro-éléments : `1d` réfléchit trois carrés clignotants, `1e` réfléchit onde sismographe miniature (`wv` 1 s), `1f` bash bloc encre (disparaît en fin de commande), `1g` bash ligne hachurée, `1h` vocal transcription en direct avec curseur, `1i` vocal séquencé (puce "TRANSCRIPTION… 0:07" puis texte), `1j` durée du tour orange vif pendant / gris après, `1k` compteur charpente (cadran Archivo + carré d'activité).
- États `1l` badges typographiques et `1m` avatar porteur d'état, 9 états : démarrage, au repos, en cours, erreur, arrêté, moteur non démarré, quota atteint, endormi (distinct d'arrêté), en file (position, "2E").
- Barre d'état `1n` segmentée (OUTIL Grep, PLAN 3/7, SOUS-AG 2, TG ▪, MODÈLE OPUS 4.1, CONTEXTE 62 %, TOUR 02:41) et `1o` double ligne (ligne 1 outil courant + chrono, ligne 2 plan en carrés avec étape courante orange, sous-agents, TG, modèle, contexte).
- Détail `1p` barres par catégorie et `1q` damier 1 carré = 4K (CONTEXTE 124K / 200K : SYSTÈME 8 % 16K, OUTILS 14 % 28K, MÉMOIRE 9 % 18K, MESSAGES 31 % 62K, LIBRE 38 % 76K), `1r` tokens et coût (INPUT 182K, OUTPUT 24,3K, CACHE LU 1,2M, CACHE CRÉÉ 96K, TOURS 37, DURÉE DU TOUR 12:04, COÛT DE LA CONVERSATION 4,82 $ en orange), `1s` santé (ERREURS 24H 0, RELANCES 2 orange, DÉRIVE CONTEXTE 12 %).
- En-tête `1t` (colonne d'avatars + bandeau canal coupé).
- Fond derrière le panneau `1u` voile encre translucide, `1v` hachures, `1w` décalage + ombre dure (le fond glisse de 14 px, panneau ≈ 40 % de l'écran).

Animations : `eqk`, `tk`, `bk`, `wv`, clignotement erreur ; `prefers-reduced-motion` coupe toutes les animations (l.71). Avatar `av()` symétrique 4 x 4 (l.832-843), différent du générateur. Dépendances : fonts, theme.js.

Ce que `berlioz-panneaux.js` a retenu : fil `1a`, barre `1n` (ordre différent : CONTEXTE cliquable, MODÈLE, PLAN, SOUS-AG, TELEGRAM handle, TOUR ; pas de cellule OUTIL), détail `1q` + `1r`, fond `1w` (frame décalée de 26 px), en-tête sans colonne d'avatars ni bandeau canal, états limités à on / wait / off. Non repris : `1b`, `1c`, `1e`, `1g`, `1h`, `1i`, `1k`, les 9 états de `1l`/`1m`, `1o`, `1p`, `1s`, `1t`, `1u`, `1v`.

### A.8 berlioz-reglages-agent-canva.html (475 lignes) : planche des réglages d'un agent

Rôle : document de conception, 3 charpentes du même contenu (`2a` onglets, `2b` colonne unique avec sommaire, `2c` tuiles) + 3 détails communs (`2d`, `2e`, `2f`). Aucune interaction.

Contenu montré : en-tête (avatar JARVIS, "JARVIS / RÉGLAGES", chemin "~/AgentDesk/agents/jarvis", "Fermer ✕") ; 9 sections : Personnalité CLAUDE.md (bloc encre 8 lignes sur 212, "▾ DÉPLIER", "ÉCRIT DANS CLAUDE.md", contenu "# JARVIS — MODE HÉBERGÉ (Berlioz) ... 4. Scope 2026-08-19 : phase hébergé-aux-côtés-du-terminal."), Rôle "Boss", Canal Telegram "Aucun", Modèle (Opus 4.8 coché, Fable 5, Sonnet 5, Haiku 4.5), Réflexion barre segmentée (SDK, LOW, MED, HIGH, XHIGH, MAX), Pairs "écrire et réveiller" (agenttest, claudette coché, Dev, Intendance, Main), Serveurs MCP 2 "VUS ET VALIDÉS LE 20/08 · 09:17" (obsidian-vault `~/.nvm/versions/node/v22.22.1/bin/mcpvault ~/obsidian-vault`, qmd `~/.bun/bin/qmd mcp`), Connecteurs claude.ai 3 / 4 (Gmail, Google Calendar, Google Drive connectés carré encre ; Notion déconnecté carré orange), Plugins 2 / 6 (CLAUDE.md management, Context7 coché, Frontend Design, Matt Pocock, Superpowers coché, Vercel). Pied : "N MODIFICATIONS" (orange) ou "À JOUR" (boutons désactivés, `2e`), "Appliquées au prochain démarrage" (uniquement si l'agent tourne), "Annuler", "Enregistrer". `2a` : point orange sur l'onglet modifié ; `2b` : sommaire avec valeur courante par section ("212 l.", "Opus", "SDK", "1", "—", "2", "3/4", "2/6") ; `2c` : carré orange en coin des tuiles modifiées, modèle en Archivo. `2f` : légende des carrés (encre = connecté / validé / démarrera, orange = déconnecté / à valider, tiret = aucun / non rattaché).

Ce que `berlioz-panneaux.js` a retenu : `2a` (onglets IDENTITÉ / MOTEUR / RÉSEAU, panneau élargi à 900 px), `2d`, `2e`, `2f`. Pairs = les autres agents de `AGENTS` (pas agenttest / Dev / Intendance / Main) ; chemin `~/AgentDesk` non affiché ; note "Appliquées au prochain démarrage" masquée pour un agent off.

Dépendances : fonts, theme.js. Avatar `av()` symétrique.

### A.9 berlioz-mobile.html (927 lignes) : application mobile complète (version B "Console")

Rôle : PWA iPhone 390 x 844 (`apple-mobile-web-app-capable`, `viewport-fit=cover`, safe-area), 5 écrans à onglets, fiche agent plein écran, détail de tâche en demi-feuille, toasts. Mode sombre géré en interne (script inline l.13 lit `berlioz.theme`, tokens `:root[data-theme="dark"]` l.24), sans theme.js.

Zones :
1. Barre d'état simulée (heure live, 3 barres + 1 hachurée) ; header 48 px : rosace "✳" orange + "BERLIOZ", "5H" 68 %, "Sem" 24 %, compteur flotte `#fleet-n` calculé = nombre d'agents `live` (l.742).
2. Écran Accueil (l.452-485) : ciel en bande 96 px (horloge 48 px, chip date, chip "Paris · UTC+2") ; accord (label, message, meta "15:58 · fix/retry-handler · 12 fichiers · tests OK", "Autoriser", "Détail" -> ouvre la fiche CLAUDETTE) ; flotte rendue depuis `AG` (4 lignes glissables : avatar 32 px, nom, rôle ou état, coût, sismographe) ; "Aujourd'hui" 3 créneaux + "Planning →" (`#planning`) ; "Notes · 2" + "+ Nouvelle tâche" + formulaire (note seulement, pas d'événement).
3. Écran Graph (l.488-501) : monde 440 px : JARVIS `node--main` "Boss 210K · 4 min 30" (95, 28), CLAUDETTE "Tech Leader 110K" (12, 270), FRONTIA "Frontend Expert —" off (139, 270), VIGIE "CM 38K" (266, 270) ; fils orthogonaux Jarvis -> chacun (coordonnées fixes l.790) ; paquets orange `offset-path` ; liste "Échanges · 4 aujourd'hui" : 4 messages agent à agent (route, heure, texte : VIGIE → JARVIS 09:40 changelog Stripe ; JARVIS → CLAUDETTE 09:13 webhook 400 ; JARVIS → FRONTIA 12:31 pause ; CLAUDETTE → JARVIS 15:58 correctif prêt).
4. Écran Planning (l.504-507, données `COLS` l.804-808) : contrôle segmenté 4 boutons (compteur + nom, "Bloquée" en orange) ; colonnes en scroll horizontal `scroll-snap` ; cartes (projet, titre, avatar + agent, KPI ou alerte). Différences avec le desktop : Bloquée affiche "Accord requis" et "Agent à l'arrêt" comme KPI orange ; Livrée "07:05 / hier / hier / 03/09".
5. Écran Projets (l.510-574) : liste (BERLIOZ "B" Actif, RIDKOD "R" En veille, "+ Importer ou créer" -> toast "Import de projet — à venir") ; fiches `#pv-berlioz` / `#pv-ridkod` : "← Projets", hero lettre, specbar horizontale (Statut, Type, Créé, Source, Dépôt "main · 128"), résumé, "Langages" barre sans légende, Backlog 3 / 2 lignes + "Planning →", Assets 4 / 2 (dont note-sprint-41.pdf 03/09, absent du desktop) + "Tout voir · 84" (`#projets/berlioz`, revient sur la même fiche), Dépôt 3 / 2 commits (dont "c17e40 chore: tokens sombre hier", différent du desktop "c7e881 chore: tokens 19/08").
6. Écran Réglages (l.577-602) : 4 tuiles : "Nouvel agent / 4 dans la flotte" (toast "à venir"), "Messages / Telegram · connecté" (toast), "Rituels / 3 actifs" (toast), "Thème / Clair|Sombre" (bascule réelle) ; section "Agents · réglages individuels" : 4 lignes (avatar, nom, "MODÈLE · @handle") -> fiche onglet Réglages ; section "Régie" : "QUOTAS / 5H 68% · Semaine 24%", "NOTIFICATIONS / Accords · arrêts d'agent", "VERSION / Mobile 0.1 · Régie 7" (toasts).
7. Tabbar 5 onglets (hash), badge "1" sur Accueil (vidé après accord).
8. Fiche agent `#ap` (l.613-628) : "✕", avatar, nom, état "DESC · ÉTAT" (orange si attente), boutons Pause/Play "‖/▶" et Stop "■" (désactivé si off) ; barre d'état scrollable (Contexte %, Modèle, Plan, Sous-ag, Telegram, Tour live) ; onglets "Fil / Contexte / Réglages" ; composeur (input "Message…", bouton vocal "●" sans handler, envoi "→") visible seulement sur Fil.
   - Fil : me (Toi · heure, "via Telegram", "vocal 0:07"), ag, a2a (bulle pointillée), tools (carré + libellé + durée, bash), think (compteur live, uniquement si live), wait (uniquement si wait).
   - Contexte : damier 10 colonnes, légende, grille stats + coût.
   - Réglages (l.876-893) : Modèle (Opus 4.8, Fable 5, Sonnet 5, Haiku 4.5, présélection par préfixe du modèle courant), Effort (6 crans, HIGH présélectionné), Plugins 5 cases (3 premières cochées), Connecteurs 4 interrupteurs (Gmail, Google Calendar, Google Drive on, Notion off), CLAUDE.md surcouche en lecture, pied "Appliquées au prochain démarrage" (ou "au démarrage" si off) + "Enregistrer".
9. Détail de tâche `#kd` demi-feuille (l.631-643) : poignée, colonne, titre, Projet, Agent, libellé "Durée / Blocage / Livrée / Planifiée" + valeur, "Ouvrir l'agent", "Fermer" ; scrim.
10. Toast bas (1,8 s).

Interactions :
- Routage par hash (l.912-921) : `#accueil`, `#graph`, `#planning` (scroll sur la 2e colonne "En cours"), `#projets`, `#projets/berlioz`, `#projets/ridkod`, `#reglages` ; tout changement ferme la fiche et le détail.
- Flotte : glissement horizontal d'une ligne (seuil 6 px, verrou si mouvement vertical, l.744-759) révèle "Pause + Stop", "Reprendre + Stop" ou "Lancer" (72 px par bouton, une seule ligne ouverte à la fois) ; tap simple ouvre la fiche. `act()` (l.760-766) : stop -> état off, coût "—", durée "arrêt HH:MM", toast ; pause -> état pause (sismographe `.tl-pause` avec "‖", pip encre) ; resume / start -> live (si coût "—" : "0K", "0 min 00", trace "96u1") ; re-rend la flotte, le graph, le compteur, la fiche si ouverte.
- "Autoriser" (l.769-773) : accord fait, Claudette passe live avec rôle "Backend · push en cours", son fil perd `wait` et gagne "Accord reçu. Push sur main en cours." + `think` à 0, badge vidé, toast.
- Notes : soumission ajoute une case, Escape ferme.
- Planning : bouton du segment -> `scrollTo` de la colonne ; le scroll met à jour le segment ; tap carte -> demi-feuille ; "Ouvrir l'agent".
- Graph : tap nœud -> fiche ; ni drag ni zoom.
- Thème : tuile bascule `data-theme` et écrit `berlioz.theme`.
- Fiche : onglets ; envoi = `fil.push({t:'me'})` + re-rendu ; Pause / Stop appellent `act` ; Réglages : sélection exclusive dans chaque groupe, "Enregistrer" met le modèle choisi dans la barre d'état + toast. Escape non géré.
- Persistance : `berlioz.theme` uniquement ; `AG` vit en mémoire.

États : live / wait / off / pause (le seul écran avec "pause"), accord fait, toasts "à venir". Absents : erreur, quota, vide, chargement, hors ligne.

Animations : feuille `transform .3s cubic-bezier(.2,.7,.2,1)`, scrim `.2s`, toast `.2s`, ligne glissée `.2s`, `pw` 1.6 s linear (réfléchit), égaliseur / pulsation / nuages identiques au desktop, `blink` pip attente, paquets `pk` (3 + 0,7 i) s linear (VIGIE en sens inverse). Reduced motion : nuages, égaliseur, pulsation, paquets (l.189, l.797).

Dépendances : fonts, `berlioz-avatars.js` (l.648).

### A.10 berlioz-chargement.html (388 lignes) et berlioz-chargement-05.html (166 lignes) : écrans de chargement

`berlioz-chargement.html` : banc d'essai de 6 pistes de mise en route, scène 1440 x 900 mise à l'échelle (`fit`, 96 % du viewport), barre de pilotage hors produit (onglets 01-06, touches 1 à 6, R pour rejouer, hash `#n`).
- 01 Régie : journal fond encre, lignes horodatées (timestamp relatif) "sidecar / connexion 127.0.0.1:4817 / OK", "moteur / claude-code · hooks · 4 sessions / OK", "flotte / JARVIS CLAUDETTE FRONTIA VIGIE / 4/4", "quotas / 5H 68% · SEMAINE 24% / OK", "ciel / état horaire · nuages · horloge / OK" ; barre de progression orange par crans ; "PRÊT" en display 96 px ; pied "JARVIS · CLAUDETTE · FRONTIA · VIGIE". Délais aléatoires 380-640 ms + 320 ms par ligne.
- 02 Lever : 5 bandes de ciel apparaissent du haut vers le bas (.15 s à 1.75 s), nuages en carrés à 2 s, horloge 164 px et puce "BERLIOZ · CONNEXION -> MOTEUR -> FLOTTE -> PRÊT", règle orange `grow` 4.2 s `steps(28)`. Couleurs de ciel selon l'heure réelle (`sky()` l.271-277, jeu de bandes différent de la home, nuit en gris chauds).
- 03 Rosace : 4 anneaux concentriques (orange, encre, hachure, papier) à .45 / 1.3 / 2.15 / 3 s, compteur "N / 4" + étape, nom "BERLIOZ" en 44 px.
- 04 Flotte : 4 lignes agents (avatar 4 x 4 pseudo-aléatoire l.279-283, nom, rôle orchestration / backend / frontend / veille) qui passent de "— / À L'ARRÊT" (axe pointillé, prise) à "0 / EN LIGNE" (onde SVG défilante `scroll` à vitesse propre .7 / 1 / 1.3 / 1.9 s) à 600 puis 800 ms d'intervalle, compteur "N / 4" puis "PRÊT" orange.
- 05 Horloge : fond encre, 4 chiffres 240 px roulent (aléatoire toutes les 55 ms) et se figent à 900 / 1700 / 2500 / 3300 ms, ombre orange 12 px, sous-étapes "CONNEXION MOTEUR FLOTTE PRÊT" (active inversée, faite opaque), date locale FR en haut à droite.
- 06 Partition : battue à 4 temps dessinée (`draw` 4.4 s `steps(88)`), baguette orange sur `offset-path`, numéros 1-4, portée 5 lignes avec curseur et zone jouée hachurée, mesures "1 CONNEXION / 2 MOTEUR / 3 FLOTTE / 4 PRÊT", pied "4/4 · ANDANTE" puis "PRÊT".
Aucune règle `prefers-reduced-motion`, pas de theme.js, police Space Mono 400/700 seulement.

`berlioz-chargement-05.html` : prototype d'intégration de la piste 05 dans l'accueil réel. La home est chargée dans un `iframe` (l.74) ; le splash (marque, date, horloge 240 px, sous-étapes) roule 3 s (figé à 750 / 1500 / 2250 / 3000 ms), attend 380 ms, puis l'horloge du splash EST l'horloge de l'accueil : mesure de `.clock-time` dans le document de l'iframe (masqué pendant le vol), échelle = font-size / 240, ombre recalculée, vol .75 s `cubic-bezier(.3,0,0,1)`, puis affichage de l'horloge réelle. 3 variantes de rideau (touches A / B / C, R rejoue) : A "Rideau" nappe entière `translateY(-100%)` .7 s `steps(14, end)` ; B "Store" 6 lames s'éteignent de haut en bas (`visibility` décalée de .09 s) ; C "Coupe" extinction franche.

En quoi 05 diffère du catalogue : c'est l'unique piste transposée dans la home (`berlioz-home.html` l.720-743 et l.1477-1515 reprennent la variante A, avec des étapes renommées "CONNEXION / SYSTEME / AGENTS / PRÊT", 4 x 750 ms, et le vol de l'horloge sans iframe). Les pistes 01 à 04 et 06 restent au stade d'exploration.

### A.11 atelier-avatars.html (588 lignes) : générateur d'avatars déterministes

Rôle : outil de conception (style propre : papier `#e6e5e1`, `ui-monospace`, pas de Google Fonts, pas de theme.js) qui produit des SVG carrés à partir d'une graine texte.

Zones : header (titre, sous-titre, compteur "N agents · série V") ; contrôles : textarea "Agents, un par ligne" (12 noms par défaut : Jarvis, Claudette, Frontia, CM, Vigie, Archiviste, Analyste, Rapporteur, Veilleur, Traducteur, Planificateur, Éclaireur), select Famille (Automatique + Noyau, Tunnel, Croix, Pavé, Arcs, Trame), select Palette (Automatique + Brasier, Drapeau, Lavande, Oliveraie, Mousse, Néon, Graphite), Rayon 0-50, Vignette 72-320 px, boutons "Autre série" / "Série 0" ; grille de figures (SVG, nom, "famille · palette") ; dialog détail (grand rendu, tailles 96 / 48 / 32 / 20 px, "Variante −/+", code SVG, "Copier", "Télécharger" en data URI, meta famille / palette / variante / poids Ko).

API (l.485-503) : `agentAvatar(seed, {family, palette, size, variant, rounded})` -> `{svg, family, palette}` ; graine `fnv1a(seed + '#' + variant)` -> `mulberry32` ; famille et palette tirées si non imposées.

Interactions : tout contrôle re-rend ; clic, Entrée ou Espace sur une figure ouvre le dialog ; copie presse-papiers ; téléchargement.

Différences avec `berlioz-avatars.js` : la version embarquée fixe `variant` à 0, exclut la famille Trame (`small:false`), n'offre ni `rounded` ni `size`, et marque le SVG `aria-hidden` au lieu de `role="img"`. Les 7 palettes et 5 familles retenues sont identiques.

---

## B. Variantes non tranchées

### B.1 option-assets-a/b/c (bloc "Assets" de la fiche projet, 380 px)
- A "Timbres" : grille 3 colonnes à filets, carré 1:1 par fichier avec l'extension en Archivo, teinte par type (image = encre, code = orange, document = hachure), nom et date dessous, survol inversé.
- B "Feuillets" : grille 3 colonnes espacées, portrait 3:4 avec aperçu stylisé par type (image = cadre sur fond encre, document = lignes, code = barres hachurées), pied "EXT · date", ombre dure au survol, nom dessous.
- C "Journal" : lignes de 40 px, extension en colonne fixe teintée par type, nom en gras, taille et date à droite, pied "78 autres fichiers". Seule option qui affiche la taille.
Retenu dans `berlioz-projets.html` : B (mêmes classes `.sheet`, `.pv--img/doc/code`).

### B.2 option-fenetre-a/b/c (tiroir "Fichiers" 480 px, gauche)
Tronc commun : en-tête "FICHIERS 84 · 212 Mo / Fermer ✕", recherche "Rechercher un fichier" avec raccourci "⌘ K", fond décalé de 26 px.
- A "Journal" : filtres par type (Tous 84, Images 31, Docs 29, Code 24), lignes groupées par période (Aujourd'hui, Hier, Août) avec auteur (Claudette, Matteo, Frontia, Jarvis, Vigie) et taille. Seule option qui affiche l'auteur.
- B "Planche" : grille 4 colonnes de feuillets 3:4 triés du plus récent, pied "31 images / 29 documents / 24 code".
- C "Explorateur" : arborescence à gauche (Tous 84, design 18 [maquettes 11, logos 7], docs 29, recherche 13, exports 16, telegram 8), lignes à droite avec date. Seule option qui suppose des dossiers.
Retenu dans `berlioz-projets.html` : B, avec recherche câblée et compteurs de pied extrapolés.

### B.3 option-langages-a/b/c (barre de specs de la fiche projet)
Données identiques : JavaScript 64, HTML 21, CSS 11, Rust 4.
- A : barre segmentée 10 px (encre / orange / hachure / pointillé), légende inline "64% JavaScript ...".
- B : 4 colonnes verticales 64 x 60 px, valeur en tête, nom en pied.
- C : grands chiffres avec "%" en exposant, jauge de 10 blocs par langage (dominant en orange), nom à droite.
Retenu dans `berlioz-projets.html` : A. La version mobile affiche la barre A sans légende.

### B.4 berlioz-mobile-options.html (3 homes mobiles, 605 lignes)
Tronc commun : ciel horaire, accord Claudette, flotte 4 agents avec sismographes, planning 3 créneaux, notes 2, tabbar 5 ; "Autoriser" par téléphone indépendant (l.568-576).
- A "Fenêtre" : ciel plein écran 440 px avec marque, "2 actifs", horloge 104 px, date, fuseau et quotas en chips sur le ciel ; barre d'état transparente sur le ciel ; agents en lignes aérées 44 px ; tap uniquement.
- B "Console" : barre d'état + header compact (rosace, quotas, flotte), ciel en bande 96 px avec horloge 48 px ; lignes d'agents denses, glissement horizontal révèle "Pause / Stop" (ou "Lancer" si arrêté, 144 px) ; listes resserrées.
- C "Pilotage" : header sans barres de quota (chiffres seuls), accord avec "Glisser pour autoriser" (curseur 52 px, validation à 80 % de course, l.590-601) et "Voir le détail →", agents d'abord avec avatars 48 px, boutons Pause / Stop visibles (44 px), pied "tokens · durée · commits / branche" ; ciel en bas de page avec planning et notes en cartes posées sur le ciel.
Retenu : `berlioz-mobile.html` est la version B (titre l.436 "version B · Console · application complète"), enrichie des états pause / lancer.

### B.5 chargement vs chargement-05
Voir A.10 : le catalogue explore 6 langages de mise en route ; `-05` isole la piste "Horloge" et prototype sa fusion avec l'accueil (3 rideaux A / B / C). La home embarque la piste 05 + rideau A.

---

## C. Scripts partagés

### C.1 berlioz-theme.js (133 lignes)
Rôle : bascule clair / sombre par inversion tricolore. Chargé dans `<head>` après le `<style>` (home l.745, graph l.79, planning l.85, reglages l.55, projets l.318, document l.287, panneau-canva l.229, reglages-canva l.145). Non chargé par mobile, mobile-options, chargement, chargement-05, atelier.
- Injecte une feuille `#berlioz-theme` (l.19-65) : tokens `:root[data-theme="dark"]` (`--paper #0C0B0A`, `--paper-2 #171614`, `--ink #EDEBE4`, `--line #423E37`, `--shadow #000`, `--del #F06A72`, `--add #59C47F`, `color-scheme: dark`), règles spécifiques `.doc pre`, `.pv--img`, `::selection`, `.tile`, `.boot*`, style du bouton `.thsw` (et `.thsw--float` fixe en haut à droite si aucun header), fondu `[data-theming] *` .18 s coupé en reduced-motion.
- État : `localStorage['berlioz.theme']` = `'sombre'` | `'clair'` ; appliqué avant le premier rendu (`data-theme="dark"` sur `<html>`).
- Bouton : inséré en tête de `header .head-right` (sinon dans `header`, sinon flottant), libellé "Sombre" / "Clair", `aria-pressed`, title "... — Alt+T".
- Raccourci Alt+T (sans Ctrl / Meta). Synchronisation multi-onglets via l'événement `storage`.
- API : `window.berliozTheme = { get(), set(m), toggle() }`. Note : `set(m)` inverse la valeur passée avant d'appeler `toggle()` (l.132), donc `set('sombre')` aboutit à `'sombre'` seulement si l'état courant est `'clair'`.

### C.2 berlioz-panneaux.js (653 lignes)
Rôle : dock de fiches agents (jusqu'à 4 côte à côte), persistant entre pages, avec réglages intégrés. Chargé par home, graph, planning, reglages, projets (jamais par document.html ni mobile). Seule la home l'appelle (`BerliozPanels.open`) ; les autres pages ne font que restaurer l'état.
- Bloc 1 (l.5-327) : copie du générateur d'avatars exposée sous `window.berliozAvatarPanel(seed)`.
- Données `AGENTS` (l.339-389) : JARVIS, CLAUDETTE, FRONTIA, VIGIE avec `name`, `seed`, `desc`, `state {txt, cls: on|wait|off, eq}`, `sbar {plan, sub, handle, model, ctx %, live s|null}`, `used`, `ctx[4]` (libellé, %, tokens, swatch k|h|ho|o), `stats[6]`, `cost`, `fil[]` (types me, voc, photo, ag, a2a, tools, think, wait). `CFG` (l.461-466) : par agent `model`, `effort`, `role`, `canal`, `peers[]`, `conn[]`, `plugins[]`, `mcp[[nom, commande]]`, `mcpAt`. Listes `MODELS`, `EFFORTS`, `PLUGINS`, `CONNECTORS` (nom + connecté), `MD_DEFAULT` (CLAUDE.md hébergé avec `{N}`).
- CSS injecté (l.432-434) : dock fixe droit 480 px (`.apdock`), `body.apo .frame { translateX(-26px) }`, panneaux absolus positionnés par `slots(n)` (1 : plein ; 2 : deux colonnes ; 3 : gauche pleine + droite scindée ; 4 : quadrants, l.441-446), sous 720 px empilés verticalement en pleine largeur ; largeur du dock = 480 (ou 900 si un panneau est en réglages), doublée si plusieurs fiches (l.447-452).
- Rendu d'une fiche (l.542-552) : en-tête (avatar, nom, desc, badge d'état avec égaliseur si `eq`), actions "Endormir" (aucun handler), "Réglages", "Fermer ✕" ; fil ; zone réglages ; détail (masqué) ; barre d'état (CONTEXTE bouton `aria-expanded`, MODÈLE, PLAN, SOUS-AG, TELEGRAM, TOUR live orange ou "—") ; composeur "ÉCRIRE À X…" + "Envoyer".
- Réglages (l.454-524) : onglets IDENTITÉ (CLAUDE.md textarea repliable 8 / N lignes, Rôle, Canal Telegram) / MOTEUR (Modèle, Réflexion, Serveurs MCP lecture seule avec date de validation, Plugins) / RÉSEAU (Pairs en chips avec avatar, Connecteurs avec état connecté / déconnecté) ; brouillon vs sauvegardé, point orange sur l'onglet modifié, pied "N MODIFICATION(S)" / "À JOUR", "Annuler", "Enregistrer" (met à jour `sbar.model` et la barre d'état), note "Appliquées au prochain démarrage" masquée si agent off.
- Interactions : `openAgent(key, still, settings)` (focus flash `apfocus` .9 s si déjà ouverte ; ferme la plus ancienne au-delà de 4 ; scroll du fil en bas) ; `closeAgent` ; clic sur CONTEXTE ouvre / ferme le détail (damier 50 cases 1 carré = 4K, légende avec LIBRE, grille stats + coût) ; Entrée ou "Envoyer" ajoute un message `me` horodaté au fil (aucune réponse simulée) ; Escape ferme la dernière fiche ; poignée gauche `.ap-grip` redimensionne (pointer, min 380, max 92 % du viewport, divisé par 2 si plusieurs fiches) ; `resize` re-dispose ; compteurs `[data-live]` +1 s tant qu'une fiche est ouverte.
- Persistance `localStorage['berlioz.apanel']` (l.588-590) : `{agents: [clés ouvertes], settings: [clés en réglages], agent: dernière clé, width: 'Npx'}` ; restauré au chargement sans animation (`.apdock--still`, l.637-649).
- Animations : dock `transform .3s`, panneaux `left/top/width/height .38s cubic-bezier(.2,.7,.2,1)`, `opacity .22s`, égaliseur `apeq`, réfléchit `aptk` 1.2 s, curseur bash / carré en cours `apbk`, anneaux `apring` 1.1 s, onde `appw` 2.6 s ; reduced-motion coupe égaliseur, réfléchit, curseur, carré, anneaux, onde (pas les transitions de disposition).
- API : `window.BerliozPanels = { open(key), close(key), settings(key), list() }`.

### C.3 berlioz-avatars.js (325 lignes)
Rôle : générateur d'avatars déterministes (FNV-1a + mulberry32, 7 palettes, 6 familles dont 5 "small"). Au chargement remplit tout `.avatar[data-seed]` ; expose `window.berliozAvatar(seed)` -> chaîne SVG `viewBox 0 0 100 100`, `shape-rendering crispEdges`, `aria-hidden`. Chargé par mobile et mobile-options uniquement ; les pages desktop embarquent une copie identique (et projets y ajoute `draw(seed, fams)` pour les couvertures `[data-cover]` avec Trame).

### C.4 berlioz-document.js (322 lignes)
Rôle : logique de la vue Document (voir A.6). Chargé par document.html et projets.html. Attend dans le DOM les ids `doc`, `queue`, `pop`, `diff`, `veil`, `modal`, `md-k`, `md-sub`, `md-b`, `md-f`, `f-name`, `f-meta`, `band-agent`, `band-agent-txt`, `band-conflict`, `band-ro`, `btn-diff`, `btn-save`, `btn-band-diff`, `btn-newver`, `btn-conflict-diff`, `chg-nav`, `m-read`, `m-edit`, `etools`, `status`, `agents`, `btn-send-all`, `q-count`, `back`, `v-doc`, et une section `section[id^="v-"]` visible comme fiche d'origine (l.98). Attributs : `.asset[data-file]` déclenche l'ouverture, `.avatar[data-av]` reçoit l'avatar 4 x 4, `body[data-v]` choisit la disposition, `body.diffing` masque le document, `body.fso` est retiré à l'ouverture. Raccourcis : Ctrl/Cmd+S (sauvegarde en édition), Escape (modale). Aucune clé localStorage ; `FILES` est mutée en mémoire. Aucune API `window`.

---

## D. Port React nouveau-front/

Fichiers : `RegieBerlioz.tsx` (55), `composants/Avatar.tsx` (11), `Ciel.tsx` (28), `Entete.tsx` (62), `Horloge.tsx` (23), `PanneauAgent.tsx` (314), `Sismographe.tsx` (52), `ecrans/Accueil.tsx` (269), `lib/avatar.ts` (324), `lib/donnees.ts` (202), `berlioz.css` (842, CSS V7 + Tailwind v4 `@theme`), `assets/berlioz-logo.svg`.

Composants et props :
- `RegieBerlioz()` : racine ; état `onglet: Onglet`, `accordFait: boolean`, `agentOuvert: string | null` (initialisé depuis `localStorage['berlioz.apanel'].agent`) ; rend `Entete`, `Accueil` ou `AVenir({nom})` (placeholder "X — TRANSPOSITION À VENIR"), `PanneauAgent`.
- `Entete({ actif: Onglet, badge: number, quota5h: number, quotaSemaine: number, actifs: number, onNaviguer(o) })` ; `Quota({libelle, pct, titre})` interne ; logo via `<img src={logoUrl}>`.
- `Ciel({ children })` : `data-sky` recalculé chaque minute ; exporte `cielPourHeure(h)` et `EtatCiel`.
- `Horloge()` : tick 1 s, "Paris · UTC+2" en dur.
- `Sismographe({ ev?: string, tracer?: 'live'|'wait', speed?: string, idle?: boolean, idleTitle?: string })`.
- `Avatar({ seed: string, off?: boolean })` : `dangerouslySetInnerHTML` avec `berliozAvatar(seed)`.
- `Accueil({ accordFait, onAutoriser(), onOuvrirAgent(cle), onVoirPlanning?() })` : état local `creneaux`, `notes`, composeur (note / événement, même logique que la home), lecteur (`enLecture`, position `t` incrémentée chaque seconde modulo durée), mails ; flotte depuis `FLOTTE` ; Claudette forcée à "Backend · push en cours" + tracer live après accord.
- `PanneauAgent({ agentCle: string | null, onFermer() })` : un seul panneau (pas de dock 4 fiches), largeur redimensionnable (380 à 92 % du viewport), `elapsed` +1 s, messages `me` ajoutés localement, détail contexte, Escape ferme ; écrit `localStorage['berlioz.apanel'] = {agent, width}` (sans `agents[]` ni `settings[]`) ; boutons "Endormir" et "Réglages" sans handler.

Contrat de données implicite (`lib/donnees.ts`) :
- `Creneau { debut: 'HH:MM', fin: 'HH:MM', nom, tag, affichage, date?: 'AAAA-MM-JJ' }` ; `CRENEAUX[3]`.
- `Note { id: number, texte, fait: boolean }` ; `NOTES[2]`.
- `Mail { de, sujet, a: 'HH:MM'|'Hier', lu: boolean }` ; `MAILS[3]`.
- `PISTE { titre: 'Symphonie fantastique — IV. Marche au supplice', artiste: 'Hector Berlioz · Orch. National de France', duree: 392, position: 127, file: 12 }`.
- `Tracer = 'live' | 'wait'` ; `AgentLigne { cle, nom, seed, role, alerte?, off?, ev?, tracer?, speed?, idleTitle?, coutTokens: string, coutTemps: string }` ; `FLOTTE[4]`.
- `ClefSwatch = 'k'|'h'|'ho'|'o'` ; `OutilLigne { x?, d?, run?, bash?, s? }` ; `FilItem` union : `me {at, tg?, x}`, `voc {at, len, x}`, `photo {at, tg?, ref, x}`, `ag {at, dur?, x}`, `a2a {from, to, at, x}`, `tools {rows}`, `think {s}`, `wait`.
- `FicheAgent { name, seed, desc, state {txt, cls: 'on'|'wait'|'off', eq?}, sbar {plan, sub, handle, model, ctx: number, live: number|null}, used, ctx: [string, number, string, ClefSwatch][], stats: [string, string][], cost, fil: FilItem[] }` ; `AGENTS: Record<string, FicheAgent>` (4 entrées, identiques à panneaux.js).
Toutes les grandeurs numériques affichées (tokens, coûts, durées) sont des chaînes préformatées ("210K", "6,40 $", "4 min 30") ; seuls `ctx`, `live`, `s`, `duree`, `position`, `file` et les pourcentages de quota sont des nombres.

Écarts avec les HTML :
- Mono-thème : `berlioz.css` ne contient ni `data-theme` ni `prefers-color-scheme` ni `.thsw` ; le README (l.21-22) demande de retirer `appliquerMode()` alors que `berlioz-theme.js` et `tokens.css` définissent un mode sombre sur toutes les pages HTML.
- Pas de rideau de chargement (`.boot` absent du CSS et du TSX).
- Lecteur Deezer présent dans le port et absent du HTML de la home.
- Panneau unique au lieu du dock 4 fiches ; pas de réglages d'agent, pas d'"Endormir" ; clé `berlioz.apanel` compatible en lecture (champ `agent`) mais le format écrit diffère.
- Écrans Graph, Planning, Projets, Réglages : placeholders `AVenir`.
- "Planning →" navigue vers l'onglet planning (placeholder) ; "Boîte →" inerte ; "Détail" sans handler.
- Logo en `<img>` (fichier `assets/berlioz-logo.svg`) au lieu du SVG inline.
- Le responsive < 720 px est conservé en CSS mais le README renvoie aux surfaces mobiles existantes du repo pour le mobile.
- Table de correspondance repo (github.md) : `RegieBerlioz.tsx` -> `src/App.tsx`, `berlioz.css` -> `src/index.css`, `Accueil.tsx` -> `src/components/roster/Accueil.tsx`, `PanneauAgent.tsx` -> `roster/PanneauAgent.tsx` + `AgentPane.tsx`, `Entete.tsx` -> `roster/BarreHaute.tsx` + `StatusBar.tsx`.

---

## E. Tableau récapitulatif des données attendues

| Entité | Champs affichés quelque part dans la maquette | Écran(s) et références |
|---|---|---|
| Régie / quotas | quota fenêtre 5 h (%), quota semaine (%), nombre d'agents actifs, nombre d'accords en attente (badge), fuseau horaire ("Paris · UTC+2"), état du canal Telegram (connecté / coupé + chrono de reconnexion), version (mobile 0.1, régie 7), notifications (accords, arrêts) | Header de toutes les pages ; mobile Réglages (l.599-601) ; canva panneau `1t`/`1y` ; chargement 01 (sidecar `127.0.0.1:4817`, moteur claude-code, nombre de sessions) |
| Agent (flotte) | nom, graine d'avatar, rôle court, état {live, wait (attend accord), off (arrêté), pause}, heure d'arrêt, trace d'activité sur 10 min (liste d'événements position % + type écrit / lit / commit + largeur), vitesse d'égaliseur, tokens consommés ("210K"), durée du tour courant ("4 min 30", "continu"), nombre de commits (mobile-options C), branche courante (mobile-options C) | home l.912-961 ; mobile `AG` l.658-695 ; mobile-options C l.456-477 ; `FLOTTE` donnees.ts |
| Agent (graph) | rôle affiché différent (Boss, Tech Leader, Frontend Expert, CM), position x/y dans le monde, KPI tokens + durée, pip d'état, liaisons {source, cible, active} | graph l.106-146 ; mobile graph l.489-500 |
| Agent (fiche / panneau) | description (desc), badge d'état texte, modèle ("OPUS 4.1"), plan "N/T", nombre de sous-agents, handle Telegram, contexte utilisé (%) et "utilisé / total" ("142K / 200K"), répartition du contexte en 4 catégories (SYSTÈME, OUTILS, MÉMOIRE, MESSAGES : %, tokens) + LIBRE, stats (INPUT, OUTPUT, CACHE LU, CACHE CRÉÉ, TOURS, DERNIER TOUR ou DURÉE DU TOUR), coût de la conversation ("6,40 $"), chrono du tour en cours (s), outil courant (canva `1n`/`1o`), santé (erreurs 24 h, relances, dérive contexte, canva `1s`), position en file, 9 états possibles (canva `1l`) | panneaux.js `AGENTS` l.339-389 ; mobile l.658-695 ; canva panneau l.285-293, 696-755 ; donnees.ts `FicheAgent` |
| Agent (réglages) | modèle (parmi Opus 4.8, Fable 5, Sonnet 5, Haiku 4.5), effort de réflexion (SDK, LOW, MED, HIGH, XHIGH, MAX), rôle (texte libre), canal Telegram (handle ou aucun), pairs (liste d'agents), connecteurs claude.ai (nom + connecté / déconnecté), plugins (liste + activés), serveurs MCP (nom, commande, date de validation), CLAUDE.md hébergé (texte, nombre de lignes), chemin de l'agent ("~/AgentDesk/agents/jarvis"), compteur de modifications non enregistrées, "appliqué au prochain démarrage" | panneaux.js `CFG` l.462-466, `MODELS`/`EFFORTS`/`PLUGINS`/`CONNECTORS`/`MD_DEFAULT` l.456-460 ; canva réglages l.161-409 ; mobile l.874-893 |
| Message de fil (conversation agent) | type parmi {me, voc, photo, ag, a2a, tools, think, wait} ; me : heure, via Telegram (bool), texte ; voc : heure, longueur "0:07", transcription ; photo : heure, via Telegram, référence "IMG_2841", légende ; ag : heure, durée du tour, texte ; a2a : émetteur, destinataire, heure, texte ; tools : lignes {libellé outil, durée, en cours} ou {commande bash, secondes écoulées} ; think : secondes écoulées ; wait : aucun champ | panneaux.js `fil` + `render` l.391-406 ; mobile l.853-864 ; donnees.ts `FilItem` ; canva panneau sections A |
| Échange agent à agent (journal) | émetteur, destinataire, heure, texte, compteur du jour | mobile graph l.496-500 |
| Décision / accord | agent demandeur, action (message display), heure de réception, branche, nombre de fichiers, état des tests, statut {en attente, autorisé}, lien vers le détail | home l.895-906 ; mobile l.461-466 ; mobile-options (3 variantes dont "glisser pour autoriser") ; planning carte bloquée "Attend votre réponse" |
| Ordre / tâche (kanban) | projet (label), titre, agent assigné, état {Backlog, En cours, Bloquée, Livrée}, tokens + durée live (En cours), heure de réception + raison de blocage (Bloquée : "Attend votre réponse", "Accord requis", "Agent à l'arrêt"), heure ou date de livraison, description longue | planning l.108-141, `DESC` l.489-503, `KPI` l.504 ; mobile `COLS` l.804-808 ; fiche projet "Backlog" (n°, titre, date + heure) |
| Projet | nom, statut {Actif, En veille}, graine de couverture, type ("Projet"), date de création, source ("Vocal Matteo · date heure"), liens (domaine, dépôt, prod), langages (nom + %), résumé, backlog (n°, titre, horodatage), nombre total d'assets, taille totale ("212 Mo"), dépôt (branche, nombre de commits), commits (hash court, message, temps relatif) | projets l.344-450 ; mobile l.511-573 ; option-langages ; option-fenetre |
| Asset / fichier | nom, extension, type {img, doc, code}, date relative ou absolue, taille (option-assets C, option-fenetre A), auteur (option-fenetre A), dossier (option-fenetre C), ouvrable (md / txt) | projets `FILES` l.882-895 ; document.js `FILES` l.3-10 ; options assets / fenêtre |
| Document | nom, meta (type MD / TXT, taille, date de modification), éditable (bool) + motif de lecture seule, contenu source, frontmatter (nombre de champs), version disque vs version affichée vs base d'édition, agent modificateur, nombre de modifications, statut d'enregistrement + heure | document.js `FILES`, `S` l.87 ; document.html bandeaux l.357-374 |
| Remarque (revue) | id, numéro, passage cité, section, contexte (phrase), texte, statut {en saisie, validée, envoyée, perdue}, agent destinataire, heure d'envoi ; message composé (fichier + liste) | document.js l.155-233 |
| Modification (diff) | numéro, section, nature {Modifié, Retiré, Ajouté}, bloc avant, bloc après, mots supprimés / ajoutés, compteurs +/- | document.js l.69-84 |
| Événement agenda | heure de début, heure de fin, libellé, tag (Visio, Cabinet, Perso, Ajouté, JJ/MM), date si autre jour, statut calculé {passé, en cours, à venir} | home l.809-824, 1057-1085 ; mobile l.472-476 ; donnees.ts `Creneau` |
| Note / tâche perso | id, texte, fait (bool), compteur | home l.865-870 ; mobile l.477-483 ; donnees.ts `Note` |
| Mail | expéditeur, sujet, heure ou "Hier", lu (bool), nombre de non lus | home l.827-858 ; donnees.ts `Mail` (React seulement pour le compteur calculé) |
| Piste Deezer (React seulement) | titre, artiste, durée (s), position (s), nombre en file, lecture / pause | Accueil.tsx l.85-92, 199-222 ; donnees.ts `PISTE` |
| Rituels (mobile) | nombre actifs ("3 actifs") | mobile l.589 |
| Chargement / boot | étapes (CONNEXION, SYSTEME ou MOTEUR, AGENTS ou FLOTTE, PRÊT), date, heure ; chargement 01 : adresse du sidecar, moteur, nombre de sessions, résultat par étape | home l.748-754 ; chargement l.288-294 |
| Ciel | état horaire {dawn 6-9, day 9-18, dusk 18-21, night} dérivé de l'heure locale (aucune donnée externe) | home l.971-977 ; mobile l.699 ; Ciel.tsx |

Fin de l'inventaire.
