# Réglages d'un agent : mapping provider (Lot 0)

Ordre `2026-09-09-0927-claudette-berlioz-refonte-reglages-connecteurs`. Ce document
est le livrable du Lot 0 : le mapping `id -> {provider, label lisible, source}` pour
les connecteurs, les plugins et les MCP, plus le jeu d'icônes. Il ne contient aucun
code appliqué : le Lot 1 l'applique après arbitrage de Jarvis sur les ambigus.

Toutes les attributions ci-dessous citent leur mesure (règle 13). Rien n'est déduit
du nom de l'item.

## 1. Périmètre mesuré

Ce qui alimente réellement les trois listes de la modale, lu dans le code le
09/09/2026 :

| Section | Source des items | Ouvert ou fermé |
|---|---|---|
| Connecteurs claude.ai | `CATALOGUE` de `sidecar/src/mcp/connecteurs-par-agent.mjs`, servi par le RPC `agent.connecteurs` (`supervisor.mjs:4564`) | **Fermé** : 5 entrées en dur |
| Plugins | `CATALOGUE_PLUGINS` de `sidecar/src/mcp/skills-plugins-par-agent.mjs`, servi par `agent.plugins` (`supervisor.mjs:4593`) | **Fermé** : 6 entrées en dur |
| Serveurs MCP | `vue.declares` du RPC `agent.mcp.etat` (`supervisor.mjs:4534`), soit le `mcp.json` du dossier de l'agent | **OUVERT** : tout `.mcp.json` importé y ajoute des noms (`sidecar/src/import/detect.mjs:216-230`) |
| Skills | pas de liste d'items : un booléen `disableBundled` + un compte `skillsOff` (`PluginsSkillsAgent.tsx`) | sans objet |

Conséquence de conception, et c'est le point dur du lot : **le mapping MCP ne peut
pas être un catalogue fermé.** Un id inconnu doit avoir un rendu défini et honnête,
pas un trou. Voir §5.

État mesuré des déclarations MCP réelles au 09/09/2026 (`~/AgentDesk/agents/*/mcp.json`) :
`jarvis` déclare `obsidian-vault` et `qmd` ; `claudette` déclare `{}` ; les quatre
autres agents (`agenttest`, `dev`, `intendance`, `main`) n'ont pas de `mcp.json`.
Le mapping doit donc couvrir bien plus large que ce qui est déclaré aujourd'hui,
sinon il sera vide au premier import.

## 2. Règle d'attribution proposée

Une seule règle, tirée de l'arbitrage déjà rendu par Matteo sur `obsidian-vault`
(« = Obsidian, PAS maison ») :

> **Le provider est la marque du SERVICE auquel l'item donne accès.** L'éditeur du
> paquet n'est retenu que lorsqu'il n'existe aucun service distinct derrière l'item.
> « Maison » est réservé à ce que Matteo a écrit lui-même.

`obsidian-vault` la valide : le paquet est publié par `bitbonsai`, mais sa propre
description dit « Universal AI bridge for **Obsidian** vaults » - le service est
Obsidian, l'éditeur ne l'est pas. C'est cette règle qui produit les ambiguïtés du
§4, parce que trois items ont un éditeur ET une marque produit distincts.

## 3. Mapping sûr (sourcé, sans ambiguïté)

### 3.1 Connecteurs claude.ai (5/5 sûrs)

Source pour les cinq : le champ `url` du `CATALOGUE`, dont le domaine nomme le
service. Aucune ambiguïté possible, le domaine est la marque.

| id | provider | label lisible | source |
|---|---|---|---|
| `google-drive` | Google | Google Drive | `drivemcp.googleapis.com` |
| `google-agenda` | Google | Google Agenda | `calendarmcp.googleapis.com` |
| `gmail` | Google | Gmail | `gmailmcp.googleapis.com` |
| `notion` | Notion | Notion | `mcp.notion.com` |
| `vercel` | Vercel | Vercel | `mcp.vercel.com` |

Le label perd le préfixe « claude.ai » du `nom` actuel : il est redondant dans une
section déjà intitulée « Connecteurs claude.ai ». Le groupe Google porte donc trois
items, ce qui est le premier vrai regroupement de l'écran.

### 3.2 Plugins (4/6 sûrs)

Source pour les six : le champ `author.name` du manifeste
`.claude-plugin/plugin.json` de la version active en cache, lu le 09/09/2026.

| id | provider | label lisible | source (author.name du manifeste) |
|---|---|---|---|
| `vercel` | Vercel | Vercel | `"Vercel"` - v0.48.0 |
| `frontend-design` | Anthropic | Frontend Design | `"Anthropic"` - version `unknown` |
| `claude-md-management` | Anthropic | CLAUDE.md management | `"Anthropic"` - v1.0.0 |
| `mattpocock-skills` | Matt Pocock | Matt Pocock - skills d'ingénierie | `"Matt Pocock"`, url `aihero.dev` - v1.2.3 |
| `superpowers` | **ambigu, cf §4.1** | Superpowers | `"Jesse Vincent"`, repo `github.com/obra/superpowers` - v6.3.0 |
| `context7` | **ambigu, cf §4.2** | Context7 | `"Upstash"` - version `unknown` |

Observation hors périmètre, à verser au backlog : le cache contient **19 plugins**
(`~/.claude/plugins/cache/claude-plugins-official/`) alors que `CATALOGUE_PLUGINS`
en expose **6**. Les 13 autres - dont `figma`, `github`, `playwright`, `posthog`,
`telegram`, `discord`, `firebase` - ne sont donc attribuables à aucun agent depuis
l'UI. Ce n'est pas un défaut d'affichage et ce lot n'y touche pas.

### 3.3 MCP (6 sûrs sur 10 recensés)

Il n'existe aucun catalogue MCP : j'ai donc recensé les serveurs réellement
déclarés sur la machine, qui sont l'univers de ce qu'un import peut faire entrer.
Sources : `~/.claude.json` (global + par projet), `~/.claude/.mcp.json`,
`~/projets/.mcp.json`, `~/projets/Picsou_back/.mcp.json`, lus le 09/09/2026.

| id | provider | label lisible | source |
|---|---|---|---|
| `obsidian-vault` | Obsidian | Obsidian - vault | paquet `@bitbonsai/mcpvault` v0.16.0, description « Universal AI bridge for **Obsidian** vaults » ; arbitrage Matteo déjà rendu |
| `claude-peers` | Maison | Peers - bus entre agents | `bun ~/claude-peers-mcp/server.ts`, script local de Matteo, aucun paquet publié |
| `claude_design` | Anthropic | Claude Design | url `api.anthropic.com/v1/design/mcp` |
| `supabase` | Supabase | Supabase | url `mcp.supabase.com` |
| `railway` | Railway | Railway | url `mcp.railway.com` |
| `telegram-jarvis` | Telegram | Telegram | le service est Telegram. **Non déclaré sur cette machine** : le nom n'apparaît que dans une allowlist de permissions (`~/.claude/settings.json:80-83`), aucun `.mcp.json` ne le déclare. Entrée conservée par anticipation, marquée non mesurée |
| `qmd` | **ambigu, cf §4.3** | qmd - recherche locale | paquet `@tobilu/qmd` v2.1.0, « Query Markup Documents - on-device hybrid search » |
| `pdf-reader` | **ambigu, cf §4.4** | Lecteur PDF | paquet `@sylphx/pdf-reader-mcp` v4.1.3, `mcpName: io.github.SylphxAI/...`, description « **Citra** - PDF evidence for agents (**Sylphx**) » |
| `whisper` | **ambigu, cf §4.5** | Whisper - transcription | paquet `whisper-mcp` v0.1.1, `mcpName: io.github.jwulff/whisper-mcp` ; appelle `whisper-cli` de whisper.cpp, modèles tirés de `huggingface.co/ggerganov/whisper.cpp` |
| `pencil` | **ambigu, cf §4.6** | Pencil | extension VS Code `highagency.pencildev-0.6.48`. **Le dossier de l'extension n'existe plus** : le serveur échoue au démarrage (ENOENT mesuré à l'ouverture de cette session) |

`context7` figure au §3.2 comme plugin. Il n'est pas déclaré comme MCP local sur
cette machine : il arrive par le plugin, sous le nom d'outil
`mcp__plugin_context7_context7__*`. Un seul groupe provider le porte donc.

## 4. Les six points d'arbitrage (POINT DE PAUSE)

Chacun oppose deux attributions également défendables. Aucune n'est tranchée ici.

### 4.1 `superpowers` : Superpowers, ou Jesse Vincent ?
Le manifeste ne donne qu'un nom de personne (`"Jesse Vincent"`, `github.com/obra`).
La règle du §2 cherche une marque de service : il n'y en a pas, l'item *est* sa
propre marque. Retenir « Jesse Vincent » crée un groupe nommé d'après un individu à
côté de groupes nommés d'après des entreprises ; retenir « Superpowers » crée un
groupe à un seul item dont le nom répète celui de l'item.
**Recommandation : Superpowers.** C'est ce que Matteo lit dans son terminal, et le
nom de l'auteur n'apporte rien à l'écran.

### 4.2 `context7` : Context7, ou Upstash ?
Le seed de l'ordre disait Context7 ; le manifeste dit `author.name: "Upstash"`.
Les deux sont vrais - Context7 est le produit, Upstash l'éditeur. C'est exactement
la forme d'`obsidian-vault`, et la règle du §2 y répond : le service est Context7.
**Recommandation : Context7**, cohérent avec le seed et avec l'arbitrage Obsidian.
Signalé quand même parce que le manifeste contredit le seed en toutes lettres.

### 4.3 `qmd` : Maison, ou @tobilu ?
Le paquet est publié sous `@tobilu`, un scope npm sans marque, sans site, sans
entreprise identifiable depuis les métadonnées locales. Ce n'est pas Matteo (donc
pas « Maison » au sens strict), mais « @tobilu » afficherait un scope npm comme
s'il était une marque.
**Recommandation : Maison**, au sens « outil local sans marque externe », et c'est
le seul des six où je propose de s'écarter de la lettre de la règle du §2. Si tu
préfères la lettre, `@tobilu` est défendable et je l'applique sans discuter.

### 4.4 `pdf-reader` : Sylphx, ou Citra ?
Sourcé et net : Sylphx est l'éditeur, **Citra** est le nom du produit, la
description le dit explicitement, et le paquet annonce lui-même son id comme
« transitional ». La règle du §2 donne Citra.
**Recommandation : Sylphx.** Contre la règle, pour une raison d'écran : personne
chez nous n'appelle cet outil Citra, et un groupe « Citra » contenant un item
« Lecteur PDF » serait illisible. À trancher, c'est le cas où la règle et l'usage
divergent le plus franchement.

### 4.5 `whisper` : OpenAI, whisper.cpp, ou Maison ?
Trois candidats, tous sourcés, et le piège est que le plus évident est faux :
le serveur **n'appelle jamais OpenAI**. Il exécute `whisper-cli` de whisper.cpp en
local et télécharge les modèles depuis le dépôt HuggingFace de ggerganov. Whisper
est bien un modèle OpenAI, mais aucun service OpenAI n'est joint. L'auteur du
paquet (`jwulff`) est un pseudonyme GitHub sans marque.
**Recommandation : OpenAI**, comme marque du *modèle* Whisper, à condition
d'accepter que le provider désigne ici l'origine du modèle et non un service
appelé. Si cette entorse te gêne, « Maison » est le repli honnête. Ne pas afficher
un logo OpenAI dans ce cas : il ferait croire à un appel qui n'a pas lieu.

### 4.6 `pencil` : Pencil, ou High Agency ?
L'extension est publiée par `highagency`, le produit s'appelle Pencil. Je n'ai pas
pu lire son manifeste : **le dossier de l'extension a disparu**, et c'est ce qui
fait échouer le serveur au démarrage (ENOENT, mesuré à l'ouverture de cette session
- le CLAUDE.md de Jarvis note déjà `pencil` comme désactivé). L'attribution repose
donc sur le seul identifiant `highagency.pencildev`, pas sur une métadonnée lue.
**Recommandation : ne pas mapper `pencil` du tout** et le laisser tomber dans le
défaut du §5. Mapper un item mort sur une source non lue serait exactement
l'affirmation non établie que la règle 13 interdit.

## 5. Le défaut, et pourquoi il n'est pas « Maison »

Le catalogue MCP étant ouvert, un id inconnu arrivera. Trois comportements
possibles, et le choix engage la lisibilité de l'écran :

1. le ranger sous « Maison » - **faux** : un `.mcp.json` importé d'un projet tiers
   n'a rien de maison, et cette erreur serait silencieuse ;
2. lui inventer un provider depuis son nom - c'est deviner, la règle 13 l'interdit ;
3. le ranger sous **« Non attribué »**, un groupe distinct de « Maison », déplié par
   défaut tant qu'il n'est pas vide.

**Proposition : (3).** « Maison » devient alors une attribution positive et rare
(`claude-peers`, et `qmd` si tu tranches §4.3 en ce sens), et « Non attribué » est
le signal qu'un item mérite une ligne de mapping. Un écran qui range l'inconnu dans
une catégorie vraie ne ment pas ; un écran qui le range dans « Maison » ment sans
jamais planter.

## 6. Jeu d'icônes provider

Contrainte mesurée, et elle décide de la forme : `AgentAvatar.tsx:41` injecte du
**SVG généré localement**, avec le commentaire « aucune donnée exterieure n'entre
dans cette chaine ». Le dépôt ne contient aujourd'hui aucun logo tiers
(`public/` : `tauri.svg`, `vite.svg` ; `src/assets/` : `react.svg`). Aller chercher
un logo sur un CDN romprait cette propriété pour de la décoration.

Donc : **SVG locaux, inline, monochromes**, teintés par les jetons `rk-*` existants,
dans `src/components/roster/icones-provider.tsx`. Monochromes et non aux couleurs de
marque, pour trois raisons : la palette Berlioz est étroite et un logo en couleur y
crie ; une icône monochrome traverse les états actif/inactif sans se refaire ; et
cela évite d'embarquer des logos de marque en couleur, dont la réutilisation est
encadrée par chaque marque.

Providers à dessiner, une fois le §4 tranché - au plus 11 : Google, Notion, Vercel,
Anthropic, Obsidian, Telegram, Supabase, Railway, Matt Pocock, Superpowers,
Context7, plus deux glyphes neutres pour « Maison » et « Non attribué ».

Chaque icône est un `<svg viewBox="0 0 24 24">` à `currentColor`, une seule forme,
sans texte - un texte SVG rétrécit avec son viewBox et deviendrait illisible aux
tailles visées (16-20 px). Pour les providers sans marque graphique simple
(Matt Pocock, Superpowers), un monogramme dessiné en tracés, pas en `<text>`.

## 7. Ce que le Lot 0 ne tranche pas

- **Le second bloc en lecture seule** (`AgentSettings.tsx:546-592`) reste une liste
  à plat, relabellée « vu en dernière session » et repliée. Il mélange outils,
  skills et MCP mesurés par `stream.mcpServerStatus()` (`agent-child.mjs:1178`),
  dont les connecteurs claude.ai sous des noms de session qui ne sont pas les ids
  du catalogue. Le regrouper par provider demanderait un second mapping, sur des
  noms qu'aucun catalogue ne gouverne. Hors périmètre sauf demande explicite.
- **Les skills** n'ont pas de mapping provider : l'ordre les met dans leur propre
  section, et le moteur n'expose qu'un booléen et un compte. Les nommer un par un
  supposerait la liste vivante des skills, qui n'est connue qu'après démarrage de
  session (`skills-plugins-par-agent.mjs`, note oeuf-et-poule) - donc pas ici.
