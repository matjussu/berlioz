# SONDE + CONCEPTION - Isolation MCP par agent

Ordre : 2026-07-23-1649-claudette-isolation-mcp-par-agent. DESIGN-FIRST + SONDE
d'abord. Ce document est le livrable de la PHASE 1, a valider (Jarvis + Matteo)
AVANT tout build. Repart de main 2a8eca8 (ecran de visibilite merge).

## But

Monter chaque agent avec SEULEMENT ses propres MCP (roster-bus + declares), ZERO
heritage des connecteurs user-level ambiants (~14 : claude.ai Notion, Figma,
Gmail...). C'est la RACINE du mur de faux-rouges D3 Sens 2 (l'ecran l'a colmate
avec union+flag ; l'isolation le supprime a la source).

## SONDE (mesure, pas suppose)

### 1. La source du declenchement - CONFIRMEE (types SDK + sondes)

Les connecteurs ambiants sont des serveurs **`type: "claudeai-proxy"`** (config
`McpClaudeAIProxyServerConfig`) : les connecteurs natifs claude.ai de la session
hote, AUTO-FETCHES et proxifies. Ils ne viennent PAS de `settingSources` (ils
apparaissaient sous `["project"]`), mais de l'auto-fetch de la session.

### 2. LE MECANISME D'ISOLATION - TROUVE dans les types SDK 0.3.215

`disableClaudeAiConnectors?: boolean` (champ de SETTINGS, sdk.d.ts:5042). Doc
verbatim :

> "When true in any settings source, claude.ai MCP cloud connectors are not
> auto-fetched or connected. **Only gates auto-fetched connectors — a
> claudeai-proxy server passed explicitly (e.g. via --mcp-config or the SDK
> mcpServers option) still follows the normal MCP config trust flow.** Any-source-
> true wins: a project can opt out, but a project-level false cannot override a
> user-level true."

C'est EXACTEMENT ce qu'on veut : couper l'auto-fetch de l'ambiant, garder les
serveurs passes EXPLICITEMENT (roster-bus via l'option SDK mcpServers, et tout
MCP declare). C'est un champ de SETTINGS -> il va dans le `.claude/settings.json`
de l'agent (deja charge par `settingSources: ["project"]` cote agent-child).

### 3. Sonde sur sessions SDK REELLES (verification, pas doc seule)

Montage identique aux vrais agents (preset claude_code, settingSources project,
roster-bus programmatique) :
- **ISOLE** (`.claude/settings.json` = `{disableClaudeAiConnectors: true}`) :
  ambient=0, roster-bus connecte -> **5 montages, tous 0 ambiant + roster-bus OK**.
- **CONTROLE** (sans le flag) ce run : ambient=0 aussi (8 montages).

### 4. HONNETETE sur la sonde - le contraste "avant" n'a PAS pu etre reproduit ce run

L'heritage ambiant est INTERMITTENT AU NIVEAU DE L'ENVIRONNEMENT : mesure a 14/15
le 23/07 (probe-mcp-source, e2e mcp-mort de l'ecran), mais **0 sur TOUS les
montages controle de ce run** (14 tentatives cumulees). Je n'ai donc PAS pu
montrer, dans un meme run, "controle=14 vs isole=0" - l'ambiant ne s'est pas
declenche du tout ce run. Ce que j'ai : (a) le mecanisme documente noir sur
blanc, (b) isole=0 + roster-bus OK confirme, (c) preuve anterieure que l'ambiant
PEUT charger (14/15). Ce qui MANQUE : le contraste deterministe dans un run
14-mode. C'est un point a trancher pour la falsifiabilite (ci-dessous), pas une
supposition cachee.

## CONCEPTION du montage isole

### Ce qui change

Chaque agent monte avec `disableClaudeAiConnectors: true` dans son
`.claude/settings.json`. Deux points d'application possibles (Q1) :
- **(A)** `ensureAgent` (supervisor) ecrit/fusionne le flag dans le settings.json
  a la creation de l'agent. Simple, mais un agent cree AVANT ce lot n'a pas le
  flag (migration a prevoir).
- **(B)** agent-child GARANTIT le flag au montage (ecrit/fusionne le settings.json
  de l'agent juste avant `query()` s'il manque). Robuste (couvre tout agent,
  ancien comme neuf), idempotent. Ma reco : (B), avec (A) aussi a la creation
  pour que le fichier soit propre et lisible par l'utilisateur.

### Ce qui reste (contrainte dure : ne pas casser le fonctionnel)

- roster-bus : passe explicitement via l'option SDK `mcpServers` -> reste
  connecte (confirme par la sonde, la doc l'exclut explicitement du gate).
- MCP declares : ceux passes explicitement suivent le flux normal. (Rappel du
  finding secondaire de l'ecran : les mcpServers d'un settings.json projet ne se
  chargent PAS sous settingSources:project -> pour de vrais MCP par agent
  FONCTIONNELS, il faudra les injecter programmatiquement comme roster-bus. C'est
  un sujet CONNEXE, hors de CE lot qui vise l'ISOLATION de l'ambiant, mais a
  garder en tete - Q3.)
- union+flag de l'ecran : CONSERVE (defense en profondeur). En monde isole,
  baseline = 0 ambiant stable -> Sens 2 mesure proprement ; si un heritage
  reapparait (regression), le filet grise honnetement.

## Falsifiabilite prevue (PHASE 2) - le point a trancher

Contrainte de l'ordre : "debrancher l'isolation fait re-apparaitre l'heritage
(le test rougit)". Defi : l'ambiant est FLAKY a declencher (0-mode ce run).
Options a arbitrer avec toi :
- **(F1)** Vecteur deterministe cote SETTINGS : prouver que le flag est bien
  ECRIT et CHARGE (settings.json de l'agent contient disableClaudeAiConnectors,
  et system/init le reflete si le SDK l'expose). Deterministe mais indirect (ne
  mesure pas l'effet ambiant).
- **(F2)** Vecteur d'EFFET, gate sur 14-mode : quand l'env charge l'ambiant
  (detecte : un montage temoin SANS flag montre >0), alors ASSERTER qu'AVEC le
  flag l'ambiant tombe a 0. Si l'env est en 0-mode (comme ce run) -> NON MESURE
  (honnete, pas de faux vert), jamais un vert de circonstance. C'est le motif
  decor-gate deja eprouve (effet-process, baseline). Ma reco : F2 (+ F1 en
  complement deterministe). L'effet ne se prouve que quand l'ambiant existe ; on
  le dit, on ne fabrique pas.
- **(F3)** Trouver comment FORCER l'ambiant a charger (rendre 14-mode
  deterministe) - je n'ai pas la source du declenchement intermittent (a sonder
  plus si tu juges F2 insuffisant). Risque : sur-ingenierie sur un comportement
  hote qu'on ne controle pas.

## Questions ouvertes (a trancher avec Jarvis + Matteo)

- **Q1** Point d'application : (A) ensureAgent, (B) agent-child, ou les deux (ma reco : les deux) ?
- **Q2** Falsifiabilite : F1 (settings deterministe) + F2 (effet gate 14-mode NON MESURE si 0-mode) - ma reco. OU exiges-tu F3 (forcer l'ambiant) ?
- **Q3** Les MCP declares FONCTIONNELS par agent (injection programmatique, pas settings.json) : dans CE lot ou un suivant ? Ma reco : suivant (ce lot = isolation de l'ambiant ; le "vrais MCP par agent" est un chantier a part).
- **Q4** Migration des agents existants (sans flag) : agent-child garantit au montage (B) suffit-il, ou un balayage one-shot des settings.json existants ?

## Note d'etat (transparence)

Session tres longue (socle pont + ecran + cette sonde d'affilee). La PHASE 1
(sonde + conception) est complete et fiable - mecanisme trouve et confirme. La
PHASE 2 (build + vecteur falsifiable, precision sur signal flaky) beneficierait
d'une session fraiche (cf feedback_context_saturation_handoff). A ton appel : je
peux enchainer, ou repartir propre apres validation - tout est ecrit ici, zero
perte.
