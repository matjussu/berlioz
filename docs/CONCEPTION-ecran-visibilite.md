# CONCEPTION - Ecran de visibilite declare-vs-reel (pont, condition 3)

Ordre : 2026-07-23-1519-claudette-ecran-visibilite-declare-vs-reel. DESIGN-FIRST :
ce document est le livrable de la PHASE 1, a valider (Jarvis + Matteo pour les
choix visuels structurants) AVANT tout build. Repart de main 3faf727 (moteur
`reconciliation.mjs` + RPC `agent.reconcilier` deja merges).

## But

Rendre VISIBLE, par agent, l'etat declare-vs-reel dimension par dimension. C'est
le morceau visible du pont - le point noir de Matteo dans Claude Code : l'usage
reel des MCP/skills/plugins/modele/effort etait tres peu lisible. Le moteur
calcule la verite (5 verdicts par dimension) ; cet ecran la MONTRE, honnetement,
sans jamais crier au loup ni peindre en vert ce qui n'est pas verifie.

Discipline reprise du bureau ("l'interface ne ment jamais", cf `states.tsx`,
`ConnectingState`) : le rendu est une PURE FONCTION du verdict moteur, jamais un
etat choisi a la main. Un etat non prevu tombe du cote honnete (non-mesure),
jamais du cote rassurant (deny-by-default).

## Ce que le moteur fournit deja (pas a rebatir)

`agent.reconcilier({agent})` retourne :
```
{ slug, dimensions: [
    { dimension:"modele",         verdict, declare, reel, detail },
    { dimension:"effort",         verdict, declare, reel, detail },
    { dimension:"mcp",            verdict, declare, reel, volets:{declare_mort:{verdict,detail}, surface_non_declaree:{verdict,detail}}, needsRemesure },
    { dimension:"outils",         verdict, declare, reel, detail },
    { dimension:"skills-plugins", verdict, declare, reel, detail },
  ],
  declare, baseline_mesuree:bool, baseline_erreur }
```
`verdict` ∈ { `match`, `divergence`, `non-mesure`, `defaut` } (source unique
`VERDICT` dans `reconciliation.mjs`). L'ecran ne fait que RENDRE ces 4 etats.

## 1. Layout

Un panneau **"Conformite"** par agent (nom de travail - cf question ouverte Q2),
ouvert depuis l'en-tete de `AgentPane` a cote de l'engrenage Reglages (meme
patron de volet lateral qu'`AgentSettings`). Il NE remplace pas la conversation :
c'est une vue de VERIFICATION, distincte des Reglages (qui EDITENT la config).

```
┌─ Conformite · Nora ───────────────────────  [Reconcilier]  mesure il y a 12 s ─┐
│                                                                                │
│  MODELE            ● match        declare opus  ·  tour claude-opus-4-8[1m]    │
│  EFFORT            ● match        declare high  ·  applique high               │
│  MCP               ▲ divergence   1 declare mort, 0 surface       [deplier ▸]  │
│      declare mort      ▲ divergence   « fantome » declare mais absent          │
│      surface           ○ non mesure   surface heritee non mesuree (baseline)   │
│  OUTILS            ○ non mesure   baseline absente (decor SDK ?)               │
│  SKILLS / PLUGINS  ◇ defaut       aucun skill projet declare                  │
│                                                                                │
│  Agent arrete → tout non mesure. D1/D2 se revelent au tour/tool-call.         │
└────────────────────────────────────────────────────────────────────────────────┘
```

- **Une ligne par dimension** (D1 modele, D2 effort, D3 MCP, D4 outils, D5
  skills/plugins), dans cet ordre (celui du moteur).
- Chaque ligne : `[glyphe+libelle du verdict]` `[resume declare · reel]`
  `[deplier si detail]`.
- **D3 est depliable** en ses DEUX volets (`declare_mort`, `surface_non_declaree`),
  chacun avec SON propre glyphe de verdict et son detail. Le volet est le coeur
  de l'honnetete D3 : le signal fort (declare mort) reste visible meme quand la
  surface est non mesuree.
- **Glyphe = FORME + couleur + libelle** (jamais couleur seule, a11y) :
  - `match` : ● plein, vert sobre (`--color-rk-ok`) + "match"
  - `divergence` : ▲ plein, rouge (`--color-rk-danger` = destructive existant
    `#e5484d`) + "divergence" + detail toujours visible
  - `non-mesure` : ○ creux, gris (`--color-rk-ghost/mute`) + "non mesure" + LA
    RAISON (agent arrete / aucun tour / baseline absente)
  - `defaut` : ◇ losange, neutre (`--color-rk-neutral`, bleu-gris sobre) +
    "defaut" + "aucun X declare, le SDK a applique Y"
- Sobriete : pas d'emoji, glyphes = petites formes CSS (dot/triangle/ring/diamond),
  tirets simples. Coherent palette `rk-*` sombre.

## 2. Declenchement (quand/comment la reconciliation est appelee)

- **A l'ouverture du panneau** : un appel `host.request("agent.reconcilier",
  {agent})`. La reconciliation est une MESURE A UN INSTANT (turn-requiring pour
  D1/D2, baseline capturee dans le run) - PAS un flux live. On la traite comme
  telle : horodatage "mesure il y a X" affiche, jamais presentee comme la verite
  courante permanente.
- **Bouton "Reconcilier"** explicite pour re-mesurer (la baseline est cachee cote
  superviseur -> re-mesure peu couteuse apres la premiere).
- **Agent ARRETE** (`status === stopped`) : pas de `system/init`, pas de tour.
  TOUTES les dimensions runtime tombent en `non-mesure` avec raison "agent
  arrete". Le declare reste lisible (il vient du disque), mais sans reel il n'y a
  pas de verdict. Symetrique du bureau : le corps est fonction du statut reel.
- **Pas d'auto-refresh silencieux** : afficher une verite qui a bouge sans le dire
  serait un mensonge par fraicheur (cf `feedback` etat-qui-survit-a-son-evenement).
  On montre la fraicheur, l'utilisateur re-mesure. (Option live encadree = Q3.)
- Etat de chargement honnete : pendant l'appel, un spinner "reconciliation en
  cours" (comme `ConnectingState`) ; si le RPC ECHOUE, on affiche l'echec du
  moteur mot pour mot, jamais une roue infinie.

## 3. Rendu turn-requiring (honnete, jamais faux vert)

- **D1 modele** non mesure tant qu'aucun tour joue : "Non mesure - aucun tour
  joue (le modele reel se revele a l'usage)". `model_usage === null` -> gris.
- **D2 effort** non mesure tant qu'aucun tool-call : "Non mesure - aucun tool-call
  (l'effort applique se revele a l'usage)". `effort_applied === null` -> gris.
- JAMAIS de vert pour une dimension pas encore mesuree. Le gris "non mesure" +
  raison est un ETAT FORT, distinct visuellement du vert ET du rouge, jamais
  collapse dans l'un ou l'autre.
- `defaut` (rien de declare) est DISTINCT de `non-mesure` : le reel EST mesure
  mais il n'y a pas d'affirmation a comparer -> on l'enregistre ("le SDK a
  applique Y par defaut"), ni match aveugle ni rouge.

## 4. Volets D3 + detail des divergences

- La ligne D3 porte le verdict GLOBAL (regle moteur : divergence si un volet
  diverge ; match si les DEUX mesures+match ; non-mesure sinon). Depliable ->
  deux sous-lignes :
  - `declare mort` : chaque MCP declare present+connecte. Divergence -> liste les
    MCP fautifs par NOM + probleme ("declare mais absent", "status pending",
    "status needs-auth"). Rouge.
  - `surface non declaree` : gate baseline. Baseline ratee -> "surface heritee
    non mesuree" (gris, non-mesure) ; sinon liste les MCP reels hors declare U
    baseline (rouge).
- **Detail des divergences** (toutes dimensions) : sous la ligne depliee, la
  liste concrete ("declare opus, tour tourne sur haiku SEUL", "effort configure
  xhigh != applique high (modele plafonne)", "outil `mcp__secret__x` hors
  baseline U declare"). Le detail vient du champ `detail` du moteur, mot pour mot
  quand c'est une chaine, formate en liste quand c'est un tableau.
- `needsRemesure` (MCP pending) : petit indicateur "connexion en cours, re-mesure"
  plutot qu'un rouge sec - le moteur signale qu'un poll est du au juge.

## 5. Vecteurs verify prevus (l'UI ne ment JAMAIS, falsifiable)

Harnais NATIF Roster : `verify/pont-visibilite-ui.verif.mjs` sur le verify-kit
partage (`~/projets/.claude/verify-kit/harness.mjs`, `makeCheck`/`launchPage`),
chaine reelle, zero simulation, zero interaction, 0 erreur console (regle 8 de
mon CLAUDE.md : toute verif web passe par verify-kit).

- **Divergence -> ROUGE A L'ECRAN** : monter un vrai agent avec une divergence
  injectee (mcp-mort via settings.json fantome, OU modele-croise via le levier
  `pont-child-modele-croise`), ouvrir le panneau Conformite, declencher
  reconcilier, ASSERTER que la ligne concernee est rendue ROUGE dans le DOM +
  nomme le fautif (pas seulement le verdict dans le moteur - le ROUGE doit etre A
  L'ECRAN). Capture visuelle a l'appui.
- **Non-mesure -> GRIS** : une dimension non mesuree (agent sans tour, ou baseline
  sabotee via `pont-baseline-sabotee`) est rendue GRISE "non mesure" + raison,
  JAMAIS collapse en vert.
- **FALSIFIABILITE DU RENDU** (exigence de l'ordre : "debrancher le rendu doit
  faire rougir le test") : un levier UI `pont-ui-tout-vert` (nouveau sabotage)
  qui force le rendu du verdict a "match" quelle que soit la valeur moteur. Le
  vecteur, LEVIER ACTIF, doit alors ECHOUER (la divergence injectee apparait
  faussement verte a l'ecran) -> prouve que le test mesure le RENDU reel, pas le
  moteur. Sans levier : vert. Avec levier : rouge. C'est le "prove the proof"
  applique a la couche UI (cf CLAUDE.md regle 9).
- Residu D3 flakiness (heritage MCP non-deterministe, cf CONTRACT "Residu
  assume") : le vecteur cible D3 **Sens 1** (declare mort, deterministe) pour le
  rouge, PAS le Sens 2 (surface, flaky) - meme discipline que test-pont-e2e.

## Notes de build (phase 2, apres validation)

- **Type `ObservedState`** (`agentHost.ts`) : ajouter `model_usage`,
  `effort_applied`, `plugins_names` (deja produits par `state.mjs`/publicView,
  pas encore dans le type TS). + un type `Reconciliation` pour la reponse RPC.
- **Wiring** : `host.request("agent.reconcilier", {agent})` depuis le hook
  (nouvel etat `reconciliation[slug]`), rendu dans un nouveau composant
  `ConformitePanel.tsx` (patron slide-over d'`AgentSettings`).
- **Tokens** : ajouter `--color-rk-ok` (vert sobre desature, ex `#3fb27f`),
  `--color-rk-danger` (alias du destructive `#e5484d`), `--color-rk-neutral`
  (bleu-gris sobre pour defaut). Valeurs a caler sur le canvas claude.ai/design
  de Matteo (Q4).
- Direction visuelle fine (spacing, micro-interactions) : v1 fonctionnelle +
  honnete d'abord ; le poli suivra le gout de Matteo.

## Questions ouvertes (a trancher avec Matteo)

- **Q1 - Emplacement** : panneau lateral dedie ouvert depuis l'en-tete (ma reco,
  distinct des Reglages) ? OU une section dans l'ecran Reglages ? OU un onglet ?
- **Q2 - Nom** : "Conformite" (ma reco) / "Pont" / "Declare vs reel" /
  "Verification" ?
- **Q3 - Cadence** : on-demand + bouton re-mesurer (ma reco, honnete sur la
  fraicheur) ? OU rafraichi a chaque fin de tour (plus vivant mais D1/D2 bougent,
  et la baseline se re-capture) ?
- **Q4 - Couleurs des 4 etats** : je propose vert sobre / rouge destructive / gris
  / neutre bleu-gris. Matteo cale les hex exacts sur son canvas design ?
- **Q5 - Portee v1** : les 5 dimensions D1-D5 dans l'ecran des la v1 (le moteur
  les fournit toutes) ? D6 (activite/bus) arrive avec son lot moteur, hors cet
  ecran pour l'instant.

Un mockup HTML statique autonome accompagne ce doc
(`docs/mockup-ecran-visibilite.html`) : il montre le panneau avec les 4 etats +
les volets D3 dans la palette Roster, pour que Matteo VOIE le rendu honnete
(gris non-mesure vs rouge divergence vs vert match) avant le build.
