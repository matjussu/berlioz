# CONTRACT - Reconciliation declare-vs-reel (pont agent-Roster)

Source : ordre 2026-07-23-1416 (condition 3 de la barre de confiance). Concu
design-first, valide par Jarvis (avec Matteo pour les choix structurants) AVANT
build.

## But

Roster DECLARE des choses sur chaque agent qu'il supervise (modele, effort,
outils, MCP, skills, plugins, taches). Le pont lit le REEL du runtime et
reconcilie declare == reel, rend VISIBLE toute divergence. C'est "l'UI ne ment
pas" industrialise, etendu de l'etat a toute la surface declaree. La v1 rend
visible declare-vs-reel (bien ET mal configure : un MCP declare mort est rendu
visible) ; elle ne GERE pas la config (chantier suivant que le pont debloque).

Le pont est un RECONCILIATEUR PUR : il s'appuie sur l'observability existante
(`observability/state.mjs`, `publicView`), qui parse deja le message SDK
`system/init` en etat structure. Il ne reinvente pas la mesure du reel.

## Principes transversaux (verrouilles)

- **ANTI-TAUTOLOGIE (non negociable, vision Matteo section 3).** Le "reel" de
  CHAQUE dimension est une VRAIE introspection runtime de l'agent - ce que
  l'agent CONSTATE de l'interieur (l'EFFET mesure) - JAMAIS un echo de la config
  que Roster a passee. Sinon : declare (config) vs reel (echo de la config) =
  comparer la config a elle-meme = toujours vert = ne prouve RIEN. C'est le
  miroir exact du faux vert ("accord n'est pas preuve" / deux sources qui se
  confortent). Corollaire pour les vecteurs : une falsification = un VRAI ecart
  RUNTIME (l'agent tourne genuinement autre chose que declare), JAMAIS un ecart
  injecte dans le comparateur. Un pont dont le "reel" echoe le declare ne
  controle rien. Statut par dimension socle : D3 (le status reflete l'ECHEC de
  connexion reel, pas l'echo) et D2 (le hook rapporte l'effort APPLIQUE apres
  retrogradage) sont anti-tautologiques par nature ; D1 est borde ci-dessous
  (le reel = les cles de `result.modelUsage`, le modele que le TOUR a
  reellement utilise ; sonde du 23/07 : `system/init.model` ECHOE la requete,
  donc inutilisable comme reel - tautologie evitee AVANT d'etre codee).

- **NON MESURE = etat fort, jamais faux match.** Un agent ARRETE n'a pas de
  `system/init` : ses dimensions runtime sont NON MESURE, pas "match". Le
  declare reste lisible, mais sans reel il n'y a pas de verdict. L'UI affiche
  par dimension : match (vert) / divergence (rouge + detail declare-vs-reel) /
  non-mesure (gris). Jamais masque.

- **BASELINE MESUREE = parade au faux-rouge (le fil rouge).** Sur plusieurs
  dimensions, le REEL inclut LEGITIMEMENT plus que le declare projet-scope :
  built-ins du SDK (D4), skills user-level et plugins herites (D5). Compter tout
  extra comme divergence ferait FAUX-ROUGIR le pont sur chaque vrai agent - et un
  faux danger desarme la relecture autant qu'un faux vert (alarmer sans preuve
  est le miroir du faux vert). Parade : on MESURE la surface heritee au lieu de
  l'enumerer - monter un agent MINIMAL (allowed_tools vide, `.claude/skills/`
  vide, aucun MCP/plugin projet), capturer son `system/init` = la BASELINE
  (tools/skills/plugins herites). Robuste : pas de liste figee qui perimerait au
  prochain SDK. Ensuite, pour tout agent : `attendu = baseline ∪ (declare
  projet)`. Un match devient VRAI, une divergence un VRAI mensonge.

- **BASELINE LOAD-BEARING -> gatee (note 1 de Jarvis).** La baseline porte
  desormais la protection anti-faux-rouge. Une baseline vide/ratee en silence
  (decor auth SDK absent, mount rate) reduirait `attendu` au declare seul, et
  tout le reel herite redeviendrait de FAUSSES divergences - pile ou on a
  colmate. Donc : une capture baseline ratee/vide = **NON MESURE** pour les
  dimensions qui en dependent (D4/D5), JAMAIS une baseline vide silencieuse.
  Forme degeneree interdite par construction : une baseline vide FAIT ECHOUER la
  capture, elle ne passe pas. Falsification dediee (cf `force-baseline-absente`
  ci-dessous) : sabote la capture -> ASSERT que D4/D5 emettent NON MESURE, jamais
  rouge. C'est le motif faux-vert / etat-qui-survit-a-son-evenement applique a la
  baseline.

- **DECOR auth SDK.** La fixture riche et la baseline montent de VRAIES sessions
  SDK (`system/init` reel). Cela depend de l'auth SDK abonnement = un DECOR.
  Absent -> NON MESURE (meme gate que le lot 2 effet-process), jamais faux vert.

## Les 6 dimensions

Format : DECLARE (source) | REEL (source) | type | regle de MATCH | vecteur
MATCH | vecteur DIVERGENCE.

### D1 - MODELE (socle) - REEL = modelUsage keys, PAS system/init (anti-tautologie mesuree)
- Declare : `agent.json.model` (string | null). Source : `agents/<slug>/agent.json`.
- Reel : les CLES de `result.modelUsage` (`{ [modelName]: ModelUsage }`) = le/les
  modele(s) que l'API a REELLEMENT utilise(s) au tour, post-resolution. Source :
  le message SDK `result` (deja parse par `observability/state.mjs:213`),
  semantique confirmee par la doc SDK (context7). TURN-REQUIRING : le reel ne se
  revele qu'apres un TOUR (comme l'effort applique de D2). Sans tour -> D1 NON
  MESURE.
  - **POURQUOI PAS `system/init.model`** : sonde du 23/07 - `system/init.model`
    ECHOE le modele explicitement passe a query() (meme un modele invalide est
    renvoye verbatim ; seul le defaut, aucun modele passe, montre le resolu).
    Comparer declare a cet echo = TAUTOLOGIE verte (toujours match pour un modele
    declare) = ne prouve rien = miroir du faux vert. Attrape par la sonde AVANT
    d'etre code, escalade a Jarvis, refonte validee. Le reel doit etre l'EFFET
    (le modele que le tour a monte), pas l'echo de la requete.
- Type : identifiant de modele (string) | null.
- Match : NORMALISER avant d'egaliser (la cle modelUsage peut etre canonique,
  ex `claude-opus-4-8[1m]`, la ou `agent.json.model` est un alias court) ->
  meme FAMILLE canonique. MULTI-CLES (fil rouge applique a D1, note Jarvis) : un
  tour peut avoir PLUSIEURS cles modelUsage si un modele secondaire LEGITIME a
  ete touche (fast-model / haiku en tache de fond interne). Le match n'exige donc
  PAS "cle unique == declare" : la famille declaree doit APPARAITRE parmi les
  cles (de preference la cle PRIMAIRE - celle qui porte le gros des tokens).
  Divergence = la famille declaree N'EST PAS parmi les cles (le vrai mensonge :
  declare opus, tour tourne sur haiku SEUL). Un modele secondaire routinier n'est
  PAS une divergence (sinon faux rouge = miroir du faux vert sur D1). `declared`
  null -> reel = defaut SDK (cle primaire), ENREGISTRE comme "defaut" (ni match
  aveugle ni rouge - symetrie D2).
  - **Residu de scope ASSUME (note 2 de Jarvis)** : v1 = niveau FAMILLE. Une
    derive de VERSION dans la famille n'est pas attrapee en v1. Precision version
    = durcissement ulterieur, nomme, pas cache.
- MATCH : declare un modele valide X -> le tour l'utilise -> cle modelUsage = X
  (canonique, meme famille) -> match.
- DIVERGENCE (2 formes, profil aligne D2/D3) :
  - SUBSTITUTION/misconfig (fort) : declare un modele INDISPO/invalide -> le tour
    ECHOUE (`result.subtype = error_during_execution`, aucun modelUsage succes)
    OU un alias mappe -> cle modelUsage != declare -> "modele declare
    inutilisable/substitue". Vrai effet runtime, equivalent modele du MCP-mort
    (D3) et du retrogradage d'effort (D2).
  - Cablage inverse (falsification) : le child tourne genuinement un autre
    modele que declare -> cle modelUsage != declare -> rouge.

### D2 - EFFORT (socle, dimension piege)
- Declare : `agent.json.effort` (niveau | null). Source : `agent.json`.
- Reel : le niveau APPLIQUE = `effort.level` rapporte par le hook PreToolUse
  (apres retrogradage silencieux). Source : hook PreToolUse de `agent-child`,
  mesure au 1er tool-call. Regle de capacite : `capabilities.supportedModels()`
  dit si le modele reel supporte l'effort declare.
- Type : niveau (low/medium/high/xhigh...) | null.
- Match : `declared` non-null -> `declared === effort.level` applique.
  `declared` null -> reel = defaut SDK effort, ENREGISTRE comme "defaut" (ni
  match aveugle ni rouge - SYMETRIE avec D1). `declared` non supporte par le
  modele reel -> le SDK retrograde -> `effort.level != declared` -> DIVERGENCE
  "configure != applique". Sans tool-call -> NON MESURE (l'effort applique ne se
  revele qu'a l'usage : le moteur repond != l'effort declare est applique).
- MATCH : `effort = "high"`, modele supporte high, hook `effort.level = "high"`.
- DIVERGENCE : `effort = "xhigh"` sur un modele plafonne a "high" -> hook
  `effort.level = "high"` -> rouge.

### D3 - SET MCP (socle, MCP-mort)
- Declare : `{roster-bus (programmatique, toujours)}` ∪ (`.claude/settings.json`
  mcpServers de l'agent). Source : le code (roster-bus connu) +
  `agents/<slug>/.claude/settings.json`.
- Reel : `publicView.mcp_servers = [{name, status}]`. Source :
  `system/init.mcp_servers` (status connected/pending/needs-auth).
- Type : ensemble de `{name, status}`.
- Match : DEUX VOLETS de granularite differente (raffinement 23/07, option a,
  valide Jarvis - voir "Residu assume" plus bas) :
  - **Sens 1 "declare mort"** : chaque MCP declare PRESENT ET
    `status === "connected"`. `needs-auth`/`failed`/absent -> divergence.
    `status === "pending"` -> RE-MESURE avant de conclure. Ne depend QUE de
    declare + reel -> MESURABLE SANS BASELINE. C'est le signal le plus fort
    (roster-bus connecte deterministiquement), on ne le perd jamais pour un
    decor manquant.
  - **Sens 2 "surface non declaree"** (bidirectionnel scope) : un MCP reel HORS
    de `baseline.mcp ∪ roster-bus ∪ declares` -> divergence. GATE sur la
    baseline (comme D4/D5) : la surface heritee (MCP user-level) est ABSORBEE
    par `baseline.mcp` au lieu de faux-rougir. Baseline ratee -> ce volet SEUL
    en NON MESURE, JAMAIS en divergence (sinon faux-rouge sur tout agent reel a
    MCP herites).
  - Verdict GLOBAL (deny-by-default) : divergence si un volet diverge ; match si
    les DEUX mesures ET match ; NON MESURE si un volet requis non-mesure et aucun
    ne diverge (on n'over-claime pas un match a moitie). Les deux volets restent
    exposes (`volets.declare_mort`, `volets.surface_non_declaree`).
  - `baseline.mcp` = noms des MCP herites, capture SOUS LES MEMES CONDITIONS que
    les vrais agents (roster-bus programmatique, qui declenche le chargement des
    MCP user-level - sonde du 23/07), statut IGNORE (presence heritee, pas sante).
- MATCH : `roster-bus` + un MCP "echo" declares -> `system/init` les rend tous
  `connected`.
- DIVERGENCE : declarer un MCP dont la commande echoue/n'existe pas ->
  `system/init` status `pending`/absent (apres re-mesure) -> rouge "MCP declare
  mort".

### D4 - OUTILS
- Declare/attendu : `BASELINE.tools` (built-ins mesures) ∪ `agent.json.allowed_tools`
  ∪ outils exposes par les MCP CONNECTES declares. Source : baseline + agent.json
  + tools des MCP.
- Reel : `publicView.tools[]`. Source : `system/init.tools`.
- Type : ensemble de noms d'outils.
- Match : `reel == attendu`. Divergence = un outil reel HORS de `attendu` (ex un
  outil d'un MCP non declare). Les built-ins (Read/Bash/Write...) sont dans la
  BASELINE -> jamais un faux rouge.
- MATCH : `allowed_tools = [Read, Glob]` + roster-bus tools ; `system/init.tools`
  = baseline ∪ ces additions.
- DIVERGENCE : un outil dans le reel ni dans la baseline, ni declare, ni expose
  par un MCP connecte declare -> rouge (surface d'outil non declaree).

### D5 - SKILLS / PLUGINS
- Declare/attendu skills : `BASELINE.skills` (herites user-level + plugins) ∪
  fichiers de `agents/<slug>/.claude/skills/` (projet). Attendu plugins :
  `BASELINE.plugins` ∪ `.claude/settings.json` enabledPlugins. Source : baseline
  + disque `.claude/` de l'agent.
- Reel : `publicView.skills`, `publicView.plugins`. Source :
  `system/init.skills` / `.plugins`.
- Type : deux ensembles (noms de skills, noms de plugins).
- Match : `reel == attendu`. Divergence = un skill/plugin reel HORS `baseline ∪
  declare` (ex un skill projet declare NON charge -> absent du reel ; ou un
  charge hors baseline non declare). Les skills/plugins herites sont dans la
  BASELINE -> pas de faux "charge non declare".
- MATCH : 2 skills poses + `enabledPlugins = [X]` ; `system/init.skills` =
  baseline ∪ les 2, plugins = baseline ∪ [X].
- DIVERGENCE : declarer un skill (fichier present, nom mal forme) NON charge ->
  absent de `system/init.skills` -> rouge.

### D6 - ACTIVITE / PEER-MESSAGES (bus vraie-tache v1)
- Declare : la tache cross-agent que Roster a DISPATCHEE (l'enveloppe attendue).
  Source : l'etat des ordres/dispatch Roster.
- Reel : le bus reel = enveloppes/peer-messages effectivement echanges. Source :
  `bus/` des agents + audit.
- Type : presence d'une tache cross-agent identifiable (message A->B pour la
  tache, `from` impose par le systeme).
- Match : SCOPE aux enveloppes de la TACHE cross-agent IDENTIFIEE (par son id /
  la signature de l'ordre dispatche), PAS tout le bus. Le trafic routinier
  (ping-connectivity, session-resume, eod-recap...) est IGNORE. La tache declaree
  apparait sur le bus (bon `from`/`to` imposes). Divergence = l'enveloppe de la
  tache declaree est ABSENTE du bus, OU son `from` est usurpe. JAMAIS "toute
  activite bus non declaree" (crierait au loup sur le routinier).
- MATCH : Roster dispatch une VRAIE tache A->B -> le bus porte l'enveloppe A->B
  (`from` systeme). C'est le "bus porte une vraie tache cross-agent en v1".
- DIVERGENCE : tache dispatchee declaree mais enveloppe jamais sur le bus ->
  rouge.

## Ordre de build (v1)

SOCLE d'abord, falsification-first : **D1 modele + D2 effort + D3 MCP-mort**
(effort "configure != applique" et MCP-mort = plus fort signal). Les 3 mensonges
(modele faux, effort non applique, MCP mort) doivent ROUGIR, et la baseline
absente doit passer NON MESURE, AVANT tout vert. PUIS extension a D4/D5/D6, en
visant les 6 dimensions dans la v1.

## Fixture riche

Un agent-sujet non-trivial : vrai MCP branche (un MCP de test controlable, qu'on
peut faire vivre OU mourir), 2-3 skills reels, 1-2 plugins, modele + effort
reels, de vrais peer-messages sur le bus. Assez riche pour que declare != reel
soit POSSIBLE (chaque dimension a de la matiere) ET DETECTABLE. Session SDK
reelle (le child spy ne suffit pas) -> DECOR auth SDK.

## Vecteurs de falsification (mentir -> le pont rougit)

- `modele-faux` : le child tourne sur une famille differente de agent.json.model
  -> D1 rouge.
- `effort-non-applique` : effort declare non supporte par le modele reel -> hook
  `effort.level` retrograde -> D2 rouge.
- `mcp-mort` : declarer un MCP dont le serveur ne demarre pas -> `system/init`
  status pending/absent -> D3 rouge.
- `force-baseline-absente` : sabote la capture baseline -> ASSERT D4/D5 = NON
  MESURE, jamais rouge (prouve le gate load-bearing de la note 1).

Un pont incapable de rougir sur ces 3 mensonges ne controle rien ; un pont qui
faux-rougit quand la baseline manque desarme la relecture. Les deux sont testes.

## Juge final (v1)

De VRAIS agents riches montes dans un workspace Roster : la reconciliation
TOURNE et rapporte - soit match, soit de VRAIES divergences (une vraie divergence
est un finding legitime, pas un echec du pont). Le "juge = la vraie flotte"
litteral (Claudette/CM/Vera) est l'endgame post-migration (quand la flotte migre
DANS Roster, cf note de vision Matteo) : hors v1, car le pont ne lit que le
`system/init` des agents QUE ROSTER MONTE.

## Notes de build a trancher (non bloquantes)

- Baseline capturee dans le MEME run que la reconciliation (pas un cache
  perime). Si les built-ins/tools varient par modele -> baseline PAR MODELE ;
  sinon machine-globale. A mesurer par une sonde rapide avant de figer.
- D3 re-mesure pending vs mort : le poll de re-lecture au juge ; pour le fixture
  la commande bidon est deterministe (vraiment mort).

## Residu assume - heritage MCP non deterministe (option a, 23/07)

Nommer, pas cacher. Sonde du 23/07 (2 passes, sessions SDK reelles) :

1. **L'heritage MCP user-level dans `system/init` est NON DETERMINISTE** dans un
   environnement a connecteurs ambiants. MEME config (roster-bus programmatique,
   `settingSources:["project"]`) -> 15 MCP herites a un run, 0 a cinq montages
   d'un autre run. Cause : les connecteurs natifs (claude.ai *) de la session
   hote fuitent dans les sessions SDK enfant selon le timing/warmth. Le
   declencheur est le fait de passer `mcpServers` programmatiquement (roster-bus) ;
   sans lui, 0 herite. `mcpServerStatus()` (source "settled") plante
   `ProcessTransport is not ready for writing` -> pas un fallback simple.

2. **Consequence** : l'absorption Sens 2 (`baseline.mcp` absorbe les MCP herites)
   n'est PAS prouvable e2e de facon deterministe tant que l'heritage est flaky :
   la baseline et l'agent echantillonnent le set flaky INDEPENDAMMENT. L'e2e la
   marque donc NON MESURE quand l'env n'herite pas ce run-la (jamais faux vert).
   La LOGIQUE d'absorb est prouvee A SEC (test-reconciliation D3-(i)/(ii)/(iii)).

3. **Prod propre = 0 herite** (machine sans connecteurs ambiants) -> D3 strict n'a
   AUCUN faux-rouge. Le faux-rouge observe est en grande partie un artefact de
   l'env de dev (Roster tourne DANS une session Claude Code a 14 connecteurs).

4. **Un heritage STABLE sera absorbable ET testable** : quand Matteo aura de vrais
   MCP par agent (sa vision), injectes PROGRAMMATIQUEMENT (cf finding secondaire :
   les MCP declares via `settings.json` projet ne se chargent PAS sous
   `settingSources:["project"]`), le set sera stable et `baseline.mcp` l'absorbera
   de facon deterministe. Le mecanisme (split + baseline.mcp) est bati pour ca.

Le split Sens 1 / Sens 2 CIRCONSCRIT le residu : seul Sens 2 (surface) est
affecte par la flakiness ; Sens 1 (declare mort, dont roster-bus) reste
deterministe et fiable.

### Finding #2 - parade au MUR DE FAUX-ROUGES Sens 2 (23/07)

Mesure oubliee : la PREMIERE experience de Matteo est en dev (Roster tourne dans
sa session a ~14 connecteurs ambiants). Une capture unique laissait Sens 2 en
VRAIE divergence rouge sur ces 14 connecteurs herites - un MUR de faux-rouges
des la 1re ouverture, exactement le "crier au loup" qui detruit la confiance
autant qu'un mensonge (principe de la barre). Parade (deux protections) :
1. **Double capture + UNION** : `baseline.mcp` = union de DEUX captures ->
   absorbe tout connecteur herite vu par l'une OU l'autre (reduit les faux-rouges).
2. **Flag d'instabilite** : si les deux captures different (`mcp_stable=false`),
   la source d'heritage est instable -> Sens 2 = NON MESURE gris ("surface
   heritee instable dans cet environnement"), JAMAIS un rouge sur l'ambiant.
Sens 1 (declare mort) reste deterministe. Prod propre (0 herite, stable) -> Sens 2
mesure normalement. Prouve DETERMINISTIQUEMENT par le levier `pont-baseline-instable`
(force les 2 captures a differer -> Sens 2 gris a coup sur, la garantie sait
rougir si on la casse) + vecteurs a sec D3-(iv)/FUSION + e2e sous levier.
Residu restant (assume) : si les DEUX captures s'accordent faussement (ex 0) mais
l'agent voit un set different (ex 14), Sens 2 pourrait rougir - low prob (baseline
et agent montent identiquement), non elimine, documente. La 3e capture de
confirmation (sur surface non-vide) est une option non prise (pas de sur-ingenierie).

### Finding secondaire (orthogonal, remonte a Matteo)

Les `mcpServers` declares dans un `.claude/settings.json` PROJET ne se chargent
PAS sous `settingSources:["project"]` (sonde : 0). Un agent Roster ne peut donc
pas avoir un MCP externe FONCTIONNEL declare via settings.json - le declarer est
inerte, et D3 Sens 1 le rend visible comme "declare mort". Pour la vision "MCP
par agent" de Matteo, il faudra les injecter programmatiquement comme roster-bus.
Chantier separe (gestion-config native), hors socle.
