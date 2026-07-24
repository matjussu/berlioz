# CONCEPTION - Branchement des MCP fonctionnels par agent

Ordre : 2026-07-24-1758-claudette-branchement-mcp-par-agent. DESIGN-FIRST.
Ce document est le livrable de la PHASE 1, a relire (Jarvis, puis Matteo sur les
points d'arbitrage) AVANT que j'ecrive le moteur. Repart de `main` 09f9c9a.

Formulation de reference, a ne pas deformer : **l'agent n'herite plus de
l'ambiant ; ses propres MCP declares restent a cabler.** Le lot isolation a
coupe l'heritage, il n'a rien branche.

---

## 1. But

Qu'un MCP declare pour un agent Roster soit REELLEMENT connecte dans sa session,
que l'ambiant reste coupe, et qu'un import ne fasse jamais tourner du tiers sans
l'avoir montre une fois.

C'est le dernier verrou entre un Jarvis-dans-Roster et la lecture de son vault :
aujourd'hui, seul `roster-bus` est vivant dans une session Roster.

---

## 2. Etat des mesures

Trois niveaux, tenus separes expres : ce qui est MESURE, ce qui est LU dans une
doc ou un code (donc etabli sur un autre registre), ce qui est SUPPOSE.

### 2.1 MESURE - la sonde a trois bras du 24/07 (ponctuelle, NON versionnee)

Meme serveur MCP stdio minimal, montage identique aux vrais agents, isolation
active dans les trois bras :

| ou le MCP est declare | resultat mesure |
|---|---|
| `.claude/settings.json` -> `mcpServers` | JAMAIS lu : aucune mention dans le journal du CLI |
| `.mcp.json` a la racine du dossier de l'agent | `connected`, outil expose a l'agent, AUCUNE approbation |
| `.mcp.json` + `enableAllProjectMcpServers` | identique |

Trace : `docs/NON-VERIFIE.md`, section "Isolation MCP", lignes 1908-1937.

**Statut : sonde ponctuelle, aucune regression ne la protege.** C'est
l'avertissement que j'ai pose moi-meme le 24/07 et il passe en premier dans ce
lot : tout ce qui suit repose sur cette mesure, donc elle doit devenir un
vecteur AVANT le moteur. Une mesure non portee se perime SANS BRUIT.

### 2.2 LU dans le code (relecture de ce jour, verifiable a la ligne)

- `sidecar/src/agent-child.mjs:327` : `mcpServers: { "roster-bus": busServer }`.
  L'injection programmatique est le seul canal vivant, et il ne porte que le bus.
- `sidecar/src/import/importer.mjs:332-343` : la config MCP detectee est ecrite
  dans `<agentDir>/mcp-imported.json` avec `activated:false` + un avertissement.
  **Aucun lecteur** : `grep` ne trouve que `test-import.mjs:193`, qui verifie le
  fichier lui-meme. Comportement orphelin caracterise (regle 10).
- `sidecar/src/import/detect.mjs:216-231` : la detection ramasse deja les deux
  sources dans `inv.mcp`. La matiere d'entree existe.
- `sidecar/src/mcp/isolation.mjs` : fusionne le reglage, PRESERVE les
  `mcpServers` du settings, ne les rend pas vivants.
- **L'import ne copie NI `.mcp.json` NI `settings.json` dans le dossier de
  l'agent** (`importer.mjs:178-196` : seulement `CLAUDE.md`, `.claude/{skills,
  agents,commands}` et la memoire). Consequence : le trou "un import fait
  demarrer ses serveurs" n'est PAS ouvert aujourd'hui par le mode `copy`. Il le
  deviendrait le jour ou on ecrirait nous-memes un `.mcp.json`. C'est une raison
  de plus de ne pas prendre ce canal (section 4.1).

### 2.3 LU dans les types SDK 0.3.215 (verbatim, avec la ligne)

- `sdk.d.ts:1681` - `mcpServers?: Record<string, McpServerConfig>`, ou
  `McpServerConfig = McpStdioServerConfig | McpSSEServerConfig |
  McpHttpServerConfig | McpSdkServerConfigWithInstance` (`sdk.d.ts:1049`).
  Un serveur stdio externe (`{command, args, env}`) est donc une valeur LEGALE
  de la meme option qui porte deja `roster-bus`.
- `sdk.d.ts:1926` - `strictMcpConfig` : *"Only use MCP servers passed via the
  `mcpServers` option (and servers declared by explicitly-passed agent
  definitions in `agents`), ignoring all other MCP configurations: project
  `.mcp.json`, user settings, plugins, and on-disk agent frontmatter."*
- `sdk.d.ts:1148-1160` - stdio : `{type?:'stdio', command, args?, env?, timeout?,
  alwaysLoad?}`. `alwaysLoad` bloque le demarrage jusqu'a connexion (plafond 5 s)
  au lieu du non-bloquant par defaut.
- `sdk.d.ts:2523` - `setMcpServers()` sur la session vivante, avec une reserve
  ecrite noir sur blanc : les serveurs venus des fichiers de reglages et des
  plugins ne sont PAS affectes.

### 2.4 SUPPOSE - et c'est la premisse qui PORTE le lot

**Que l'option `mcpServers` connecte un serveur stdio EXTERNE n'est pas mesure.**
Ce qui est mesure, c'est qu'elle connecte `roster-bus`, qui est un serveur SDK
**en-process** (`createSdkMcpServer`) : pas de commande lancee, pas de transport
de process. En deduire que le canal marche pour un `npx @machin/serveur`, c'est
exactement l'erreur du 24/07 sur `baseline.mjs` - une affirmation porteuse sans
sa mesure. Idem pour `strictMcpConfig` : la doc dit ce qu'il fait, personne ne
l'a vu le faire ici.

Ces deux points sont l'objet de la **sonde S1** (section 6). Rien ne s'ecrit
dans le moteur avant qu'elle ait rendu.

### 2.5 Trouve en chemin, hors perimetre mais nomme

`agent.json.working_dir` (`importer.mjs:299`) n'est **lu par personne** : ni le
sidecar, ni l'interface. Le montage prend toujours `cwd: agentDir`
(`agent-child.mjs:289`). Un agent importe en mode `reference` ne travaille donc
pas dans sa source, contrairement a ce que le champ annonce. Je ne le traite pas
ici (ce serait elargir le lot) : il part dans `docs/NON-VERIFIE.md`.

---

## 3. Ce que je livre en premier, avant le moteur

**V0 - le contraste porte en vecteur versionne.** Deux bras, meme run, meme
serveur temoin : declare dans `settings.json` -> jamais lu ; declare dans
`.mcp.json` -> connecte et sans approbation.

Ce vecteur n'est PAS un garde du chemin de production, et je ne le presenterai
pas comme tel. C'est un **temoin de premisse** : il tient en vie le fait sur
lequel repose l'arbitrage de securite. Il rougit dans les deux sens utiles - si
le CLI se met a lire les settings (une source qu'on croit morte redevient
vivante), et si `.mcp.json` cesse de se connecter tout seul (la protection qu'on
construit devient sans objet, et il faut le savoir plutot que de garder un
verrou sur une porte qui n'existe plus).

Comme les vecteurs e2e du repo, il sort en **NON MESURE** avec la raison exacte
quand l'environnement ne permet pas la mesure - jamais un vert de circonstance.

---

## 4. Conception

### 4.1 Le canal : injection programmatique + `strictMcpConfig`

Trois canaux possibles, un seul tenable :

| canal | verdict |
|---|---|
| `mcpServers` du `settings.json` | **mort** (mesure 2.1). Ecarte par le fait. |
| `.mcp.json` dans le dossier de l'agent | **fonctionne, et c'est le probleme** : il se connecte sans que personne ait valide. Prendre ce canal, c'est ecrire nous-memes le trou que l'arbitrage refuse. |
| option SDK `mcpServers` | **retenu**. Meme porte que `roster-bus`, Roster decide ce qui monte, la donnee reste dans le workspace. |

Et j'ajoute **`strictMcpConfig: true`** au montage. Ce n'est pas un confort :
c'est ce qui transforme "on ne lit pas le `.mcp.json`" en "le CLI ne peut pas le
lire". Sans lui, un `.mcp.json` depose dans le dossier d'un agent - par un import
futur, par un utilisateur, par un agent qui ecrit dans son propre dossier -
demarre ses serveurs au montage suivant. Avec lui, la seule liste qui compte est
celle que Roster passe.

**Le geste garde doit etre le DEMARRAGE, pas l'appel d'outil.** Un serveur stdio
execute une commande a l'ouverture de la session, avant tout tour, donc avant
tout passage par le centre d'approbation. Un gate au niveau des outils
n'empecherait rien : la commande aurait deja tourne. C'est pour cela que la
validation est cote donnees, en amont du montage.

### 4.2 La source lue au montage, et la fin du comportement orphelin

`mcp-imported.json` / `activated:false` ne reste pas la avec une justification
tombee. Deux sorties possibles, je recommande la premiere :

- **(A) Il devient la source lue, sous un nom qui dit ce qu'il est.** Un fichier
  par agent, `mcp.json` dans `<agentDir>`, ecrit par Roster, forme :

  ```json
  {
    "declares": { "obsidian-vault": { "command": "npx", "args": ["..."] } },
    "valides": ["obsidian-vault"],
    "empreinte_validee": "sha256:...",
    "valide_le": "2026-07-24T18:12:00.000Z"
  }
  ```

  L'import ecrit `declares` et laisse `valides` VIDE. Le montage ne monte que
  l'intersection `declares` x `valides`, et seulement si l'empreinte concorde
  (4.4). L'ancien nom `mcp-imported.json` est lu une fois puis remplace, pour ne
  pas perdre les dossiers deja importes sur la machine de Matteo.

- **(B) Il disparait** et tout vit dans `agent.json`. Moins de fichiers, mais je
  n'aime pas y mettre des `env` porteurs de jetons a cote de champs que deux
  verbes d'ecriture manipulent deja.

Dans les deux cas : `agent.json.mcp_declared` (les noms seuls) reste un
renseignement de rapport, il ne decide rien.

### 4.3 Le geste de validation : un pour l'ensemble

- L'import DECLARE au rapport, comme aujourd'hui, en disant la phrase juste :
  ces serveurs ne tourneront pas tant qu'ils n'auront pas ete montres et valides
  une fois.
- Un verbe dedie - `agent.mcp.valider {slug, empreinte}` - bascule **tout
  l'ensemble** d'un coup. Pas de validation serveur par serveur : c'est la
  demande de Matteo, et c'est aussi ce qui evite la fatigue de clic qui fait
  approuver sans lire.
- Le verbe prend l'**empreinte de ce qui a ete montre**. Valider une empreinte
  qui ne correspond plus a ce qui est au disque est refuse, avec la raison.
  Sans cela, on validerait un ecran et on monterait un fichier.
- Ce verbe n'est **ni un champ de confort ni un champ de droits** au sens de
  `champs-agent.mjs` : il ne passe par aucun des deux verbes d'ecriture de la
  fiche, donc il n'est pas atteignable depuis le telephone. Un serveur MCP
  execute ; il est au moins aussi sensible que `allowed_tools`, qui est deja
  classe "droits".
- **Forme degeneree interdite** : valider un ensemble VIDE n'est pas une
  validation. Le verbe refuse, et le compteur "N serveurs valides" ne peut pas
  valoir 0 en se presentant comme un succes (rappel du 20/07 : une preuve
  portant sur zero element doit echouer, pas passer).

L'ecran de gestion des connecteurs est **hors perimetre** (lot distinct). Ce lot
livre la donnee, le verbe et le rapport ; l'interface viendra se brancher dessus.

### 4.4 La validation se perime avec ce qu'elle decrivait

Motif deja paye quatre fois en une journee (`feedback_state_outliving_its_event`)
: un etat qui survit a l'evenement qu'il decrit. Ici, ce serait une validation
qui reste valable apres que la config a change - donc un serveur jamais montre
qui monte sous le tampon d'un autre.

Regle : l'empreinte de `declares` est calculee au montage et comparee a
`empreinte_validee`. Discordance -> **rien ne monte**, et l'ecart est RAPPORTE
(meme traitement que le `settings.json` illisible de l'isolation : un montage
qui n'a pas pu tenir sa garantie doit se voir). Deux declencheurs de liberation
plutot qu'un : la validation tombe quand la config change ET quand un
re-import ecrit `declares`.

### 4.5 Le nom d'un serveur est un point de securite, pas un detail

Le bus s'appelle `roster-bus` et ses outils s'appellent
`mcp__roster-bus__bus_publish`. Un import qui apporte un serveur nomme
`roster-bus` ecraserait le bus dans le meme dictionnaire - c'est-a-dire
prendrait la place du canal qui porte l'identite d'expediteur, celui-la meme que
le vecteur anti-usurpation C1 protege cote IPC.

Donc : les noms reserves sont refuses a la validation, et au montage le bus
gagne toujours. Un nom qui ne produit pas un identifiant d'outil exploitable est
refuse aussi.

### 4.6 Les outils montes ne sont pas pre-approuves

Les serveurs valides sont montes, leurs outils **ne sont pas** ajoutes a
`allowedTools` : chaque appel traverse le centre d'approbation. Defense en
profondeur, et coherent avec le refus de reprendre les permissions a l'import.
`ToolSearch` etant deja un outil d'infrastructure, l'agent peut decouvrir les
schemas differes sans demander l'autorisation de chercher.

---

## 5. Falsification prevue (regle 9)

Un levier explicite par garantie, dans `ROSTER_SABOTAGE`, branches dans
`test:falsify` selon la convention du repo.

| levier | ce qu'il casse | vecteur qui doit rougir |
|---|---|---|
| `mcp-agent-non-monte` | les serveurs valides ne sont plus passes au SDK : l'agent est declare branche et ne l'est pas | vecteur de montage (a sec + e2e) |
| `mcp-agent-monte-sans-validation` | le montage prend `declares` au lieu de `declares x valides` : du tiers jamais montre tourne | vecteur du geste |
| `mcp-validation-perimee-acceptee` | l'empreinte n'est plus comparee : une validation d'hier couvre une config d'aujourd'hui | vecteur de peremption |
| `mcp-strict-desactive` | `strictMcpConfig` retombe : un `.mcp.json` depose dans le dossier de l'agent redemarre tout seul | vecteur du serveur hostile |
| `mcp-nom-reserve-accepte` | un serveur importe peut s'appeler `roster-bus` | vecteur d'usurpation de canal |

**Le vecteur du serveur hostile mesure l'EXECUTION, pas un statut.** La garantie
est "rien ne s'execute sans avoir ete montre une fois" : le temoin depose donc un
fichier marqueur des son demarrage, et le vecteur exige l'ABSENCE de ce fichier.
Un statut `connected` absent prouverait seulement que le CLI n'a pas fini de se
connecter ; un marqueur absent prouve que la commande n'a pas tourne.

Et, avant tout comptage : le vecteur tourne **A VIDE d'abord** - aucun serveur
valide, le montage doit rendre zero. Un compteur qui n'a jamais rendu zero ne
compte rien (`feedback_process_cleanup_explicit_marking`).

Le serveur temoin sera un stdio ecrit a la main, en JSON-RPC brut sur ~60
lignes, sans nouvelle dependance : il repond `initialize`, `tools/list`,
`tools/call`, et ecrit son marqueur au demarrage.

---

## 6. Sonde S1 - ce qu'il faut mesurer avant d'ecrire le moteur

Trois bras, sessions SDK reelles, montage identique aux vrais agents :

1. serveur stdio externe passe par l'option `mcpServers` -> connecte ? outil
   appelable ? (la premisse 2.4)
2. `strictMcpConfig: true` + `.mcp.json` hostile dans le dossier -> le marqueur
   est-il absent ?
3. sans `strictMcpConfig`, meme decor -> le marqueur est-il present ? (c'est le
   controle : sans lui, le bras 2 pourrait etre vert parce que le temoin ne
   demarre jamais, pas parce que la protection tient)

### Cout en sessions, annonce AVANT lancement

- S1 : **3 sessions** par execution, disons **~15** en comptant les mises au
  point.
- Vecteurs e2e ensuite : **5 a 7 sessions** par run complet, et l'ordre de
  grandeur du developpement du lot est **~40 sessions au total**.

Pour comparaison, la campagne du lot memoire etait de 160 sessions appariees.
Je considere donc que ce lot n'est PAS une campagne au sens de la contrainte, et
je n'ai rien lance a ce stade. **Si tu lis la contrainte autrement, dis-le
maintenant** : c'est exactement l'arbitrage qui n'est pas parvenu le 24/07 et qui
a coute 75 % du quota hebdomadaire. Je ne relancerai pas la question apres coup.

---

## 7. Ce que ce lot ne fait PAS

- Pas d'ecran de gestion des connecteurs (lot distinct, explicitement).
- Pas de declaration de MCP depuis l'interface : le seul producteur de
  `declares` reste l'import. Le modele de donnees le permet, rien ne l'expose.
- Pas de reparation de `working_dir` (2.5) : nomme dans `NON-VERIFIE.md`.
- Pas de chiffrement des `env` des serveurs importes. Les jetons d'un
  `.mcp.json` source sont recopies en clair dans le workspace, comme
  aujourd'hui. Ce n'est pas une aggravation, mais ce n'est pas une bonne
  nouvelle : ca part dans `NON-VERIFIE.md`, pas dans le silence.

---

## 8. Questions ouvertes

- **Q1 - `strictMcpConfig` au montage : oui ?** Ma reco : oui, c'est ce qui rend
  la garantie structurelle plutot que declarative. Contrepartie a accepter : un
  `.mcp.json` legitime depose a la main dans un dossier d'agent cessera d'etre lu
  (aujourd'hui il serait lu - sans validation).
- **Q2 - stockage : (A) fichier `mcp.json` par agent, ou (B) tout dans
  `agent.json` ?** Ma reco : (A), avec lecture unique de l'ancien
  `mcp-imported.json` pour ne pas perdre les dossiers deja importes.
- **Q3 - qui peut valider ?** Ma reco : verbe dedie, bureau seulement, jamais le
  telephone. Confirmes-tu, ou veux-tu que ce soit atteignable depuis le mobile
  appaire "agir" ?
- **Q4 - peremption stricte ?** Ma reco : oui, discordance d'empreinte = rien ne
  monte + rapport. L'alternative douce (monter ce qui n'a pas change) fabrique un
  etat partiel difficile a lire ; je la deconseille.
- **Q5 - un serveur valide qui ne demarre pas** (commande absente, jeton mort) :
  je propose de le RAPPORTER et de laisser la session monter sans lui, plutot que
  de refuser le montage. Un agent inutilisable parce qu'un connecteur secondaire
  est casse serait un remede pire que le mal - meme regle que l'instrument MCP.
  Tu confirmes ?
- **Q6 - lecture du budget de sessions (section 6)** : mon compte te va, ou tu
  veux le go explicite de Matteo avant la sonde S1 ?

---

## 9. Ordre d'execution propose

1. V0, le temoin de premisse versionne (section 3). **Avant tout le reste.**
2. Sonde S1 (section 6), et je rends compte de ce qu'elle a mesure.
3. Moteur : source de donnees, verbe de validation, peremption, montage.
4. Vecteurs a sec + e2e, leviers de falsification, `test:falsify`.
5. `NON-VERIFIE.md`, PR, `pnpm test:sec` vert, SHA a l'`order-done`.

Je m'arrete ici et j'attends ta relecture avant l'etape 1.
