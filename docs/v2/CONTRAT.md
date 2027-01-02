# Berlioz V1 : le contrat

État : VALIDÉ le 29/12/2026. Toute modification passe par Jarvis (session « Projet Berlioz »), jamais par un changement direct dans le code.
Ce document fixe ce sur quoi le moteur et les écrans s'accordent. Tout le reste est libre.
Contexte et décisions : `CADRAGE.md`.

Chaque mécanisme porte une mention : **prouvé** (essayé les 28 et 29/12 sur Claude Code 2.1.358) ou **à essayer** (avec le chantier où il le sera).

## 1. Vocabulaire

| Mot | Sens |
|---|---|
| Agent persistant | Un agent que l'utilisateur garde : un nom, un dossier à lui, ni mission ni compte rendu |
| Agent principal | Le seul persistant obligatoire. Unique, tient l'intendance et la mémoire partagée, reçoit les annonces de Berlioz |
| Agent de travail | Ouvert pour une mission, sur un projet ou sans projet |
| Équipier | Allumé par un agent de travail, ne parle qu'à lui |
| Mission | Ce qu'un agent de travail est venu faire, de son ouverture à son compte rendu |
| Fiche de mission | Le dossier de fichiers d'une mission |
| Projet | Un dossier où il y a tout |
| Courrier | Les messages entre agents |
| Harnais | Le programme qui fait tourner un agent (Claude Code en V1) |

## 2. Les lieux

### Le dossier de Berlioz : `~/Berlioz/`

```
~/Berlioz/
  berlioz.json            réglages de l'utilisateur, clés en anglais (ci-dessous)
  agents/<nom>/
    agent.json            fiche d'agent, écrite par Berlioz
    settings.json         réglages passés au harnais (signaux, ligne d'état), générés
    terminal.log          dernières lignes du terminal, ou sa dernière page en plein écran, pour le réafficher
    process.json          numéro du programme en cours : jamais deux programmes sur une même conversation ;
                          `tour` : un tour est commencé et pas fini ; `relance` : heure de la dernière relance
    trust.json            le dossier réel où l'utilisateur a accepté cet agent (section 12)
    images/               images collées par l'utilisateur, effacées après sept jours (section 12)
  missions/               missions sans projet
  permanent/<nom>/        le dossier neuf d'un persistant (le principal compris) ouvert sans en choisir un ; vide au départ, il est à l'agent
  messages.jsonl          une ligne par message vu
  signals/AAAA-MM-JJ.jsonl
  automations/<slug>.json
  graph.json              positions des cartes, posées à la main
  service.sock            porte d'entrée locale du service
```

**Les noms.** Tout nom de fichier ou de dossier sous `~/Berlioz/` et sous `.berlioz/` est en anglais, comme ce que l'utilisateur tape ou complète à la main et ce qu'un agent lit : `berlioz.json`, `project.json`, `mission.md`, `messages.jsonl`. Le contenu des fichiers que Berlioz est seul à lire, et les champs échangés avec la fenêtre (section 12), restent en français. Le service traduit en lisant et en écrivant, nulle part ailleurs.

**`berlioz.json`**, et le champ que la fenêtre reçoit par `reglages.lire` :

| Clé | Champ | Sens |
|---|---|---|
| `projects_folder` | `dossier_projets` | le dossier qui contient les projets |
| `projects` | `projets` | ceux qui sont ailleurs, par leur chemin |
| `main_agent: { name, folder }` | `principal: { nom, dossier }` | le nom et le dossier de l'agent principal |
| `links: [{ name, url }]` | `liens: [{ nom, url }]` | les liens de l'accueil |
| `full_screen` | `plein_ecran` | section 12 |
| `auto_resume` | `reprise_limite` | les relances après une limite d'usage ou une panne (section 5) |
| `disabled_mcp_servers`, `disabled_plugins` | `serveurs_refuses`, `greffons_refuses` | section 12 |
| `connections: { calendar, emails }` | `connexions: { agenda, emails }` | ce qui est branché ; écrit par Berlioz |

Une clé que Berlioz ne connaît pas, à la racine ou dans une de ces clés, ne compte pas, reste dans le fichier et se dit : `Unknown key "x" in berlioz.json, ignored`, dans `berlioz diagnostic` et au journal du service (au démarrage, puis à chaque lancement d'agent, une fois par clé). Sans cela, une faute de frappe dans `disabled_plugins` relancerait un greffon sans un mot. **Pas couvert** : un serveur ou un greffon mal nommé dans une liste bien nommée ; Berlioz ne sait pas lesquels existent.

**Écrire et relire.** Un fichier JSON de Berlioz est écrit à côté, forcé sur le disque, puis mis à la place de l'ancien, et le dossier est forcé à son tour : un arrêt brutal laisse l'ancien ou le nouveau, jamais un morceau. Une fiche d'agent, un `facts.json` ou une automatisation illisible n'arrête ni le service ni les autres : Berlioz n'écrit pas par-dessus, et l'annonce (`fichier.abime`, section 12). **Prouvé** par les tests ; une vraie coupure de courant : pas essayée.

**Le ménage.** Au démarrage du service, puis une fois par jour : `signals/` au-delà de 30 jours, `messages.jsonl` au-delà de 90 jours, `service.log` au-delà de 5 Mo (le précédent reste dans `service.log.1`), les images collées au-delà de 7 jours.
- Gardé quel que soit son âge : tout signal et tout message d'un agent dont la mission est ouverte, même éteint, et de ses équipiers ; ceux d'un agent dont la fiche ou les faits sont illisibles ; une ligne de courrier sans date lisible ; `signals/queue.jsonl`.
- La fenêtre ne relit que les signaux des dix dernières minutes (sismographe) et le courrier. Le courrier d'un agent permanent s'arrête donc à 90 jours.
- Un fichier qui résiste est dit au journal du service, et le reste est fait. Rien n'est touché hors du dossier de Berlioz, ni dans les missions, ni dans les conversations de Claude Code.

Berlioz n'écrit jamais dans `~/.claude/`. Seule exception, sur demande dans les Réglages : voir aussi les agents ouverts hors de Berlioz (section 9).

### Le dossier d'un projet : `<projet>/.berlioz/`

```
<projet>/
  ... le code, les documents du projet ...
  .berlioz/
    project.json          name, description, status, links: [{ name, url }], documents ; créé par Berlioz, complété à la main
    status.md             trois lignes au plus, datées et signées          (agents)
    todo.md               une ligne lisible par chose à faire              (agents)
    decisions.md          une ligne datée par décision de l'utilisateur    (agents)
    missions/
      AAAA-MM-JJ-<slug>/
        mission.md        le sens                                          (l'agent)
        facts.json        les faits                                        (Berlioz)
    artifacts/            maquettes, captures, prototypes
```

- `.berlioz/` est ajouté à `.git/info/exclude` à la création : rien ne part en ligne par accident. L'utilisateur peut lever l'exclusion.
- L'histoire du projet n'est pas un fichier : c'est la liste des dossiers de `missions/`.
- Commits et langages affichés en haut de la page viennent de git, lus à l'ouverture.

## 3. La fiche de mission

Deux fichiers, un seul auteur chacun, pour que personne n'écrase l'autre.

### `mission.md`, écrit par l'agent

```markdown
# Mission

## Goal
Une phrase, d'après le premier message de l'utilisateur.

## Tasks
- [x] faite
- [~] en cours
- [?] attend l'utilisateur
- [ ] à faire

## Waiting for
Waiting for: instructions
(ou) Waiting for: an answer from the user: "la question"
(ou) Waiting for: an agent: <son nom>

## Log
- 2026-12-29 20:00: décision, fait marquant ou difficulté, une ligne.
- 2026-12-29: la même chose, quand l'agent n'a pas l'heure.

## Final report
Vide tant que la mission est ouverte. À la clôture, cinq titres :
What you wanted / What is done / What is left / Difficulties / Rules to review
```

Une ligne du journal porte sa date, et l'heure seulement si l'agent la connaît : la consigne lui dit de ne jamais en inventer une. `sections.journal` rend chaque ligne telle qu'elle est écrite, sans sa puce.

Les titres et la ligne « Waiting for » sont en anglais, et lus en anglais seulement. L'agent écrit le reste dans la langue de l'utilisateur, et lui répond de même : sa consigne le lui dit.

Les quatre marques de tâche donnent les quatre colonnes du planning : À faire, En cours, T'attend, Fait.

### `facts.json`, écrit par Berlioz

```json
{
  "titre": "Reprise de Berlioz",
  "projet": "berlioz",
  "agent": "berlioz-1",
  "ouverte": "2026-12-28T15:10:00+01:00",
  "ouverte_par": "utilisateur",
  "dossier": "/home/.../projets/berlioz",
  "etat": "ouverte",
  "equipiers": [{ "nom": "berlioz-1.designer-1", "role": "prototype du terminal", "etat": "rendu" }],
  "coupures": [{ "heure": "2026-12-28T16:02:11+01:00", "reprise": "2026-12-28T16:02:40+01:00", "cause": "service" }],
  "close": null
}
```

`coupures` : ce qui a coupé un tour de l'agent de cette mission, du plus ancien au plus récent ; toujours une liste, vide pour une mission d'avant ce champ. Berlioz les note lui-même : l'agent est aussi invité à en dire un mot dans son journal, et rien ne s'appuie sur ce qu'il y écrit.
- `cause` : `service` (le service s'est arrêté), `limite-usage` ou `fournisseur` (Claude a coupé le tour, section 5). Absente d'une ligne écrite avant ce champ : c'est `service`.
- `heure` : celle de l'arrêt. `null` quand le service a été tué sans pouvoir la noter (coupure de courant, `kill -9`) : la fenêtre ne l'invente pas.
- `reprise` : quand Berlioz lui a dit de reprendre. `null` s'il ne l'a pas fait : quelqu'un lui avait déjà écrit, une relance datait de moins de dix minutes, elle n'a pas pu être remise, ou l'agent n'a pas pu être rallumé.
- Pour `service`, la ligne apparaît quand la reprise est jouée ou abandonnée, et les deux heures peuvent être `null` ensemble. Pour les deux autres, elle apparaît dès la coupure, et `reprise` se remplit quand Berlioz relance l'agent, seul ou par `agent.rallumer` ; après une panne (`fournisseur`), seulement quand Claude a répondu : un essai raté n'ajoute rien. Elle reste `null` si l'utilisateur lui a écrit lui-même. `mission.change` à chaque fois.

`etat` : `ouverte`, `en-cloture`, `close`, `interrompue`. `en-cloture` : l'utilisateur a demandé la fin, le compte rendu est attendu ; redevient `ouverte` si la clôture est abandonnée (compte rendu incomplet, demande non remise, agent éteint au milieu, service redémarré au milieu), et le bouton « Terminer la mission » réapparaît.

### Le contrôle de fin de tour

- Au démarrage, Berlioz glisse à l'agent une consigne en anglais (son rôle, où est sa fiche, les marques, la ligne « Waiting for »). **Prouvé** : avec la consigne, la fiche est remplie dès le premier tour.
- À chaque fin de tour, Berlioz relit `mission.md`. `Goal` vide ou ligne « Waiting for » absente : l'arrêt est refusé une fois, avec un rappel. **Prouvé**, sur un agent sans consigne.
- Une réponse qui finit par une question que la ligne « Waiting for » ne dit pas (l'agent a laissé « instructions ») : l'arrêt est refusé une fois. Sans cela l'agent s'affiche `libre` et une automatisation écrit par-dessus sa question. **Prouvé** (vu le 29/12 pendant la recette des automatisations).
- À la clôture, même contrôle sur les cinq titres du compte rendu. **À essayer** (chantier 2).
- La tenue de la fiche après un résumé de contexte : **prouvé** le 29/12 (`recette/endurance.mjs`), `/compact` en pleine mission. Après plusieurs heures : **à essayer**, à la bascule.

## 4. La fiche d'agent : `agent.json`

```json
{
  "nom": "berlioz-1",
  "nom_affiche": "berlioz-1",
  "type": "travail",
  "harnais": "claude-code",
  "dossier": "/home/.../projets/berlioz",
  "projet": "berlioz",
  "mission": "/home/.../projets/berlioz/.berlioz/missions/2026-12-28-reprise",
  "parent": null,
  "session": "0ce9562c-...",
  "cree": "2026-12-28T15:10:00+01:00",
  "etat": "travaille",
  "depuis": "2026-12-29T00:52:25+01:00",
  "question": null,
  "attend": null,
  "interruption": null,
  "origine": "berlioz"
}
```

- `question` : ce que l'agent attend de l'utilisateur quand l'état est `t-attend` (la question de la ligne « Waiting for », ou la permission demandée), sinon `null`.
- `attend` : le nom de l'agent qu'il attend, seulement quand son tour est fini (il reste `travaille`) et que cet agent est connu et allumé ; sinon `null`. Pendant un tour, la ligne « Waiting for » ne compte pas. `null` aussi quand il attend un de ses sous-agents. **Limite connue**, pas traitée en V1 : un agent qui attend son équipier au milieu de son tour (outil `Yield` de Claude Code) reste `travaille` avec `attend: null`, et rien ne dit qui il attend (vu le 02/01/2027, `recette/missions.mjs`).

- `type` : `principal`, `persistant`, `travail`, `equipier`. « Les persistants » désigne partout les deux premiers. `mission` est `null` pour eux. `parent` : le nom de celui qui l'a allumé (l'agent de travail pour un équipier).
- `nom` : l'identifiant, unique, fabriqué par Berlioz, jamais changé ensuite. Il sert aux dossiers, aux verbes, au harnais (`--name`) et aux messages entre agents ; la règle du courrier repose sur lui. Travail : tiré du nom affiché s'il y en a un, sinon `<projet>-<n>`, ou `work-<n>` sans projet (dossier : `missions/` du dossier de Berlioz). Équipier : `<parent>.<role>-<n>`. Principal : tiré du nom de `berlioz.json` (`main_agent: { name, folder }`), sinon `main-agent`, affiché `main` ; par défaut dans le dossier de Berlioz.
- `nom_affiche` : le nom à montrer, écrit librement par l'utilisateur (majuscules, espaces, accents, 40 caractères au plus) ; égal à `nom` quand il n'en a pas donné. Se donne à l'ouverture (`agent.ouvrir`) ou après (`agent.nommer`). Les phrases d'erreur citent ce nom-là.
- Un persistant garde son nom et sa place dans la liste même éteint. Un agent de travail ou un équipier éteint reste dans `agents.lister` (la page d'un projet s'en sert) : c'est la fenêtre qui ne le montre plus à l'accueil. Un `interrompu` se montre toujours.
- De l'un à l'autre : accents retirés, minuscules, tout le reste devient un tiret, 40 caractères au plus (« Community Manager » donne `community-manager`). Identifiant déjà pris, même par un agent éteint : `community-manager-2`. `main` n'est jamais un identifiant : pour Claude Code, c'est l'adresse de la conversation qui parle, et un message envoyé là ne part pas (mesuré le 29/12, 2.1.358). Un principal nommé « Main » a donc l'identifiant `main-agent` ; un agent de travail nommé « Main », `main-2`. Rien à en tirer (« 日本 ») : le nom fabriqué habituel.
- Doublon : un nom affiché déjà porté par un autre agent, ou égal à son identifiant, est refusé sans tenir compte des majuscules. Un agent de travail ou un équipier éteint ne garde pas le sien.
- `interruption` : pourquoi l'agent est `interrompu`, `null` dans tout autre état. Seulement ce que le service sait ; chaque champ vaut `null` quand il ne sait pas, et la fenêtre n'en dit alors rien :
  - `cause` : `programme-arrete` (le programme de l'agent s'est arrêté seul, le service l'a vu), `jamais-pret` (arrêté avant d'être prêt), `pas-repris` (le service redémarrait et n'a pas pu le rallumer), `memoire` (le système l'a tué faute de mémoire ; Linux seulement), `limite-usage` (la limite d'usage a coupé son tour), `fournisseur` (toute autre erreur de Claude a coupé son tour : injoignable, surchargé, compte à reconnecter...) ;
  - `quand` : l'heure de l'arrêt. Pour `pas-repris`, celle où le service s'est arrêté, `null` s'il a été tué sans pouvoir la noter. À montrer à la place de `depuis`, qui donne alors l'heure du redémarrage ;
  - `en_tour` : il travaillait encore à ce moment ;
  - `ordinateur_redemarre` : l'ordinateur a redémarré depuis que ce programme tournait. Vrai ne dit pas que c'est lui qui a arrêté l'agent : le service a pu s'arrêter avant ;
  - `code`, `signal` : ceux du programme, pour `programme-arrete` et `jamais-pret`. Un `signal` ne dit pas qui l'a envoyé ;
  - `erreur` : la phrase à montrer, pour `pas-repris` (« The folder … is gone. Put it back, then try again. »), `memoire`, `limite-usage` et `fournisseur` ;
  - `detail` : ce que Claude Code a écrit lui-même (« API Error: Connection refused … »), pour `limite-usage` et `fournisseur` ;
  - `expliquee` : l'explication est finie. Un tour coupé par Claude envoie deux `agent.change` : le premier au signal, `expliquee: false` (cause, raison), le second avec tout le reste, `expliquee: true`. **Tant qu'elle est fausse, « pas de reprise prévue » est provisoire.** De zéro à trois secondes pour une limite d'usage, le même instant pour une autre erreur. Vrai d'emblée pour les autres causes. Service arrêté entre les deux : il finit l'explication à son retour ; une limite retrouve son heure dans la conversation, une panne n'est alors pas relancée seule ;
  - `retour` : l'heure où la limite d'usage revient, telle que Claude Code l'enregistre. `null` s'il ne la donne pas ;
  - `reprise_prevue` : **l'heure à laquelle Berlioz relancera l'agent**, à montrer pendant l'attente. `null` : il ne repartira pas seul. Définitive quand `expliquee` est vrai ;
  - `essai`, `essais` : après une panne de Claude, le numéro de l'essai prévu et leur nombre (« essai 2 sur 3 »). Quand Berlioz a renoncé : `essai: null, essais: 3`, le nombre d'essais joués. Sinon `null` tous les deux si aucun essai n'est prévu, et toujours pour une limite d'usage. Pendant une panne, `quand` reste l'heure de la coupure, celle de la dernière ligne de `coupures` : ni un essai raté, ni le renoncement, ni `agent.rallumer` ne la changent. Elle change quand l'utilisateur écrit à l'agent, ou si Claude a répondu avant de couper de nouveau : c'est alors une autre coupure.
- Modèle, effort, contexte, MCP, skills ne sont PAS recopiés ici : ils se lisent dans le harnais au moment de l'affichage (onglet Sous le capot).

## 5. Les états

| État | Affiché | Vient de |
|---|---|---|
| `demarre` | Démarre | l'agent vient d'être lancé ou rallumé, son harnais n'a pas encore signalé l'ouverture de la session. Au bout de 5 secondes sans signal, l'agent passe en `t-attend` avec la question « Answer in the terminal » : une question du harnais y est sans doute ouverte. Si c'est celle de la confiance dans le dossier, la question le dit. À une reprise, où personne ne regarde ce terminal, l'alerte `bloque-au-depart` part aussi |
| `travaille` | Travaille | message reçu, outil utilisé |
| `t-attend` | T'attend, avec la question | fin de tour + ligne « Waiting for: an answer from the user », ou demande de permission. « T'attend » veut dire que l'utilisateur doit agir : un agent qui attend un autre agent (« Waiting for: an agent: <nom> ») reste `travaille`, sans question, et passe à `libre` si l'agent attendu s'éteint |
| `libre` | Attend un ordre | fin de tour + ligne « Waiting for: instructions ». Jamais pour un agent coupé en plein tour tant que sa relance est due : il se montre `demarre`, puis `travaille` ; si la relance n'est pas remise, son état vrai se montre à ce moment (section 12) |
| `eteint` | Éteint | session fermée proprement |
| `interrompu` | Mission interrompue (alerte) | le programme a disparu sans signal de fermeture, ou Claude a coupé le tour (limite d'usage, panne) : le programme vit alors encore |

Une permission donnée, refusée ou un tour interrompu ne produisent pas toujours de signal : le service les lit aussi dans les touches tapées par la fenêtre et, en dernier recours, dans le fichier de conversation du harnais (lecture seule). Un agent `interrompu` n'est jamais rallumé tout seul, sauf après une limite d'usage ou une panne de Claude (ci-dessous) : c'est l'utilisateur qui le rallume.

Un arrêt du service ou de l'ordinateur n'interrompt pas un agent : il est repris au retour du service. Il ne devient `interrompu` que si cette reprise échoue. `interruption` (section 4) dit ce que le service en sait.

**Un tour coupé par Claude** n'est pas une fin de tour : l'agent passe `interrompu`, jamais `libre`, avec sa raison, l'alerte `interrompu`, et la coupure aux faits de sa mission. L'agent principal n'est pas prévenu par un message : la même limite l'arrêterait. Tant qu'il est coupé, les messages de Berlioz attendent et les automatisations passent leur tour (section 10) ; l'utilisateur, lui, peut lui écrire, et l'agent repart. `agent.rallumer` le relance avec « [Berlioz] … had cut your turn short. Pick up where you left off, and check what is already done before you do it again. »
- **Limite d'usage** : Berlioz le relance seul, de la même façon, une minute après l'heure de retour. Seulement si Claude Code donne cette heure sous une forme exacte (`resetsAt`, dans la conversation) ; l'heure écrite dans sa phrase ne se lit pas. Un agent toutes les vingt secondes, une seule relance par coupure, et jamais deux du même agent en dix minutes. Un agent éteint entre-temps n'est pas relancé. Ordinateur éteint à l'heure dite : au retour du service. `"auto_resume": false` dans `berlioz.json` coupe ces relances, tout de suite. `berlioz.json` illisible : pas de relance, Berlioz ne sait plus ce que l'utilisateur a choisi.
- Claude Code (2.1.234 et suivantes) sait reprendre seul, chaque session de son côté. Berlioz le lui retire pour ses agents (`autoContinueAtUsageLimit: false`, dans leurs réglages seulement) : sinon le réglage ci-dessus ne couperait rien.
- **Panne de Claude** (`server_error` : injoignable, surchargé) : Claude Code a déjà réessayé dix fois, environ trois minutes, avant de rendre la main. Berlioz relance alors l'agent 5, 15 et 45 minutes après la coupure, puis renonce : `erreur` le dit, et l'agent attend l'utilisateur. Même réglage `auto_resume`, même écart entre agents, jamais deux relances en dix minutes, ni moins de cinq minutes après un essai coupé, jamais un agent éteint entre-temps.
  - Une alerte à la coupure, une au renoncement, aucune pour un essai raté. Un essai où Claude a répondu avant d'être coupé de nouveau est une autre coupure, avec son alerte, mais le compte continue.
  - Le compte repart de zéro quand un tour finit normalement, quand l'utilisateur écrit à l'agent ou l'interrompt, et à `agent.rallumer`. Il survit à un redémarrage du service.
- **Toute autre erreur** (compte à reconnecter, facturation, modèle introuvable, réponse trop longue, refus passager qui n'est pas la limite du compte...) : pas de relance seule, l'utilisateur doit agir.
- **Prouvé** le 29/12 (`recette/panne.mjs`, 2.1.358) avec un faux fournisseur local ; les essais après une panne y sont joués à 10, 30 et 90 secondes, les vraies durées ne sont que dans les tests. La forme d'une vraie limite (cinq heures, semaine, un modèle) a été lue dans des conversations réelles ; une vraie limite tombée sur un agent de Berlioz : **à essayer**.

Les cinq premiers signaux sont **prouvés**. La détection d'une mort sans signal (le service surveille le terminal qu'il tient) : **à essayer** (chantier 1).

## 6. Les signaux

Berlioz passe au harnais, pour cette session seulement, un fichier de réglages (`--settings`) qui lui fait appeler `berlioz-signal` à chaque moment clé. Le petit programme transmet au service par `service.sock` et rend sa réponse. Si le service ne répond pas, il laisse passer et note le signal dans un fichier d'attente : un agent n'est jamais bloqué par une panne de Berlioz.

| Signal Claude Code | Signal Berlioz | Contenu utile |
|---|---|---|
| SessionStart | `allume` | session, modèle, `source` (démarrage ou reprise) |
| UserPromptSubmit | `message` | début du texte ; auteur (utilisateur, ou agent nommé si le texte commence par `<cross-session-message … from-name="…">`) |
| PreToolUse | `outil` | nom de l'outil ; pour SendMessage : destinataire et début du texte |
| Stop | `fin-de-tour` | modèle, effort, dernière réponse ; réponse possible : refuser l'arrêt |
| StopFailure | `tour-coupe` | erreur, cause (`limite-usage` ou `fournisseur`), `passagere` (vrai pour `server_error` seulement), raison, phrase de Claude Code |
| Notification | `attend` | sans réponse depuis une minute |
| PermissionRequest | `demande` | l'agent demande une permission |
| SessionEnd | `eteint` | raison |
| ligne d'état | `jauge` | contexte en %, coût, quota |

Le journal des signaux porte en plus `outil-fini`, `reponse`, `interruption`, `fin-programme` et `confiance-rendue`. La jauge n'est pas journalisée. `eteindre` vide d'abord la saisie en cours avant de demander la sortie.

Tous **prouvés**. La ligne d'état de l'utilisateur est conservée : Berlioz se place devant et lui repasse la main (**prouvé**).

### Le sens d'un geste

Chaque outil utilisé est classé : `lecture` (il rapporte, il ne change rien), `ecriture` (il change quelque chose ; dans le doute, c'est une écriture), `delegation` (il lance un sous-agent dont on ne voit pas le détail), `commit` (un commit ou une fusion : le travail devient une trace). La règle est celle de l'ancien Berlioz (étiquette `v1-sdk`, `sidecar/src/observability/sens-outil.mjs`), recopiée dans `service/`. Le sismographe trace l'écriture vers le haut, la lecture vers le bas, le commit en barre orange, sur dix minutes.

## 7. Le courrier

Le courrier passe par l'outil natif du harnais (SendMessage entre sessions Claude Code). Berlioz ne le transporte pas : il le voit passer, l'inscrit, et refuse ce que la règle interdit. **Prouvé** : envoi, réveil en une seconde, refus.

| Qui écrit | À qui |
|---|---|
| Un persistant (le principal compris) | tout persistant, tout agent de travail |
| Un agent de travail | tout persistant, ses équipiers |
| Un équipier | son agent de travail, personne d'autre |
| L'utilisateur | tout le monde, dans le terminal de chacun |
| Berlioz | écrit dans le terminal du destinataire, préfixe `[Berlioz]` |

- Quand l'utilisateur écrit à un équipier, Berlioz en informe son agent de travail : `[Berlioz] The user wrote to <équipier>: "début"`. **À essayer** (chantier 2).
- La consigne donnée à l'allumage nomme les persistants du moment. Un agent arrivé depuis n'y est pas : le refus de Berlioz donne la liste à jour, et l'adresse exacte quand l'agent a employé un nom affiché (« Community Manager » n'est pas une adresse, `community-manager` en est une). **Prouvé** le 29/12 (`recette/persistants.mjs`).
- **Deux agents qui se répondent sans fin** : l'alerte `boucle` part après 12 réponses de suite entre les deux mêmes agents, puis à 24, 48... Rien n'est bloqué. Une réponse est un message remis dans l'autre sens que le précédent : plusieurs nouvelles de suite dans le même sens comptent pour une. La suite repart de zéro quand l'utilisateur écrit à l'un des deux, après dix minutes de silence, ou au redémarrage du service. Seuil réglé sur peu de mesures, le 29/12 : 2 réponses au plus dans les recettes de mission ; deux agents haiku mis en boucle exprès arrivent à 12 en 46 à 51 secondes, ou s'arrêtent d'eux-mêmes (vu une fois, à 8). À revoir à l'usage, dans `messages.jsonl`.
- `messages.jsonl`, une ligne par message, écrite une fois le résultat de l'envoi connu : `{ "time", "from", "to", "start", "text", "truncated"?, "refused", "delivered" }`, en anglais parce que l'agent principal la lit. `courrier.lister` et `courrier.nouveau` en rendent les champs de la fenêtre : `heure, de, vers, debut, texte, coupe?, refuse, remis`, ceux employés ici. `texte` : le message entier, retours à la ligne gardés, qu'il soit remis, refusé ou pas parti. Au-delà de 16 000 caractères il s'arrête là, et la ligne porte `coupe: true` ; sinon `coupe` est absent. `debut` : son début sur une ligne, 200 caractères au plus. Le texte entier ne va pas dans le journal des signaux ; seul `signals/queue.jsonl` peut le porter, le temps que le service revienne. **Prouvé** le 01/01/2027 avec de vrais agents (`recette/courrier.mjs`) : 5 049 caractères gardés en entier ; 18 029 envoyés, 16 000 gardés avec `coupe: true`, et le destinataire a reçu les 18 029 ; un message d'une session que Berlioz n'a pas lancée, gardé en entier. `remis: true` : arrivé dans la boîte du destinataire, pas forcément lu. Refusé par la règle : `refuse: true, remis: false`. Accepté mais pas parti : `refuse: false, remis: false`. Le graphe y lit ses carrés (messages remis seulement), l'onglet Courrier sa liste.
- La règle porte sur les envois vers une autre session. Un agent écrit librement à ses propres sous-agents (ceux qu'il a lancés lui-même, reconnus par la trace que le harnais en garde dans le dossier de sa session) ; ces envois ne vont pas au registre. **Prouvé** (ordre 03).
- Tout destinataire inconnu de Berlioz est refusé. L'envoi par un autre canal (`mcp__claude-peers__send_message`) est refusé dans un agent de Berlioz, avec un motif qui renvoie à SendMessage. **Prouvé** (ordre 03).
- Un agent de travail allume lui-même un équipier par la commande `berlioz teammate "<rôle>"`, que sa consigne lui présente et qui ne demande pas de permission. Refusée à un persistant, à un équipier et pendant une clôture. **Prouvé** (ordre 03). Il le rend par `berlioz teammate dismiss "<nom>"`, pour ses propres équipiers seulement. **Prouvé** (ordre 04).

### Les messages de Berlioz au principal

| Moment | Message |
|---|---|
| Objectif écrit | `[Berlioz] Mission opened: <agent> on <projet>. Goal: <objectif>. Mission sheet: <chemin>` |
| Clôture | `[Berlioz] Mission closed: <agent> on <projet>. Final report: <chemin>` |
| Mort d'un agent | `[Berlioz] Mission interrupted: <agent> on <projet>. Mission sheet: <chemin>` |

Les règles à retenir, l'agent de travail les envoie lui-même au principal, rédigées ; le principal les range sans les réécrire.

## 8. La vie d'une mission

1. **Ouverture.** L'utilisateur clique « Ouvrir un agent » (accueil ou page d'un projet). Berlioz crée le dossier de mission, `facts.json`, un `mission.md` vide, puis lance l'agent dans le dossier du projet. Le premier message de l'utilisateur dit la mission.
2. **Annonce.** Dès que l'objectif est écrit, Berlioz prévient le principal.
3. **Travail.** Avant de commencer, l'agent relit `status.md`, `decisions.md` et `todo.md` du projet (sa consigne le lui dit) ; il inscrit dans `decisions.md` chaque décision de l'utilisateur, et reste dans le dossier du projet. L'agent tient sa fiche. Il allume des équipiers par le bouton Équipiers ou en le demandant à Berlioz (**prouvé** : la commande `berlioz teammate`, section 7).
4. **Clôture.** C'est l'utilisateur qui la déclenche, par le bouton « Terminer la mission » ou en le disant à l'agent. Jamais l'agent seul. Berlioz réclame le compte rendu et, dans un projet, `status.md` réécrit pendant la mission et signé du nom de l'agent (sinon même traitement qu'un compte rendu incomplet, avec « Where things stand » dans `manque`), les contrôle, recopie « What is left » dans `todo.md`, prévient le principal, éteint l'agent et ses équipiers.
5. **Après.** La mission sort du graphe et de l'accueil. Sa fiche reste dans `missions/` du projet.
6. **Reprise d'un projet.** Toujours un agent neuf, qui relit `.berlioz/` du projet. Une mission close ne se rallume pas.
7. **Équipiers quand l'agent s'arrête.** Si l'agent de travail est éteint, ses équipiers s'éteignent avec lui. S'il meurt (mission interrompue), ils restent allumés : il les retrouve quand on le rallume.

## 9. Le service et le harnais

Le service est un programme Node toujours allumé (unité systemd de l'utilisateur sous Linux, launchd sous Mac), indépendant de la fenêtre.

Au démarrage il rallume chaque agent qui était allumé, par reprise de sa conversation. Un agent que l'utilisateur avait éteint, par le bouton ou en quittant Claude Code dans le terminal, le reste, le principal compris. **Prouvé** le 29/12 (`recette/persistants.mjs`).

Les cinq gestes qu'un harnais doit offrir :

| Geste | Claude Code |
|---|---|
| `lancer(agent, consigne)` | `claude --name … --settings … --append-system-prompt …` dans un terminal tenu par le service |
| `reprendre(agent)` | `claude --resume <session> …` |
| `ecrire(agent, texte)` | frappe dans le terminal, puis Entrée |
| `signaux(agent)` | section 6, déjà traduits |
| `eteindre(agent)` | `/exit`, puis arrêt du programme s'il ne répond pas |

Deux gestes de lecture, sans lesquels un harnais reste utilisable : `jauge(agent)` (contexte, modèle) et `decrire(agent)` (fichiers lus au démarrage, MCP, skills, pour Sous le capot).

**Agents ouverts hors de Berlioz** (depuis le téléphone) : s'il l'active dans les Réglages, Berlioz installe son signal au niveau de l'utilisateur ; ces agents apparaissent alors avec leur état, leur mission et leur courrier, sans terminal. `origine: "externe"`. **À essayer** (chantier 2), sur une machine de test avant celle de l'utilisateur.

## 10. Une automatisation : `automations/<slug>.json`

```json
{
  "slug": "veille-du-matin",
  "phrase": "tous les matins de semaine à 8h30, demande à actus la veille du jour",
  "horaire": { "type": "weekly", "jours": ["lun","mar","mer","jeu","ven"], "heure": "08:30" },
  "cible": { "agent": "actus" },
  "texte": "Fais-moi la veille du jour.",
  "active": true,
  "creee": "2026-12-29T11:38:00+01:00",
  "depuis": "2026-12-29T11:38:00+01:00",
  "dernier_succes": null,
  "passages": []
}
```

- `horaire` : `{ type: "interval", minutes }` (15 au moins), `{ type: "daily", heure }` ou `{ type: "weekly", jours, heure }`.
- `cible` : `{ "agent": "<nom>" }` (le texte est écrit dans son terminal ; s'il est éteint, il est rallumé d'abord avec sa conversation) ou `{ "nouvel_agent": { "projet": "<nom>" | null } }` (un agent de travail est ouvert, le texte est son premier message). Un équipier est refusé comme cible.
- `passages` : les vingt derniers, `{ heure, prevu, reussi, pourquoi, agent }`. `prevu` est `null` pour un lancement à la main, `reussi` est `null` pendant le passage. `reussi: true` veut dire texte remis, pas travail fait.
- `depuis` est interne (les échéances se comptent à partir de là) : il ne sort pas par les verbes.

**Les verbes**

- `automatisations.lister` → un tableau : le fichier sans `depuis`, plus `en_clair` (la phrase relue par Berlioz), `prochain` (heure ou `null`) et `en_cours`.
- `automatisations.interpreter { phrase }` → `{ nom, phrase, horaire, cible, texte, en_clair, problemes: [texte] }`. `horaire`, `cible` et `en_clair` sont `null` s'ils ne sont pas exploitables ; `problemes` dit ce qui manque. Ne crée rien. C'est le harnais qui traduit la phrase.
- `automatisations.creer { nom?, phrase?, horaire, cible, texte }` accepte tel quel le résultat d'`interpreter` ; `automatisations.modifier { slug, … }` prend `phrase`, `horaire`, `cible`, `texte` ou `active`. Les deux rendent la ligne de `lister`.
- `automatisations.supprimer { slug }` et `automatisations.lancer { slug }` rendent `null`. `lancer` est refusé si un passage est en cours.
- Événement `automatisations.change { automatisations }` : la liste entière, à chaque création, changement, suppression ou passage.

**Les garde-fous**

- Rien n'est créé sans confirmation de l'utilisateur : la fenêtre montre `en_clair`, il confirme.
- Le départ se fait dans les dix secondes qui suivent l'heure.
- Agent en « T'attend » ou saisie occupée : le texte attend, dix minutes au plus, puis le passage est abandonné avec sa trace (`reussi: false`, `pourquoi`). Jamais de texte écrit par-dessus une question.
- Après une absence, un seul rattrapage par automatisation, jamais de rafale.
- Un agent `interrompu` n'est pas rallumé par une automatisation (section 5). Le passage échoue avec sa trace, et `pourquoi` dit s'il attend la fin d'une limite d'usage ou d'une panne.

**Prouvé** le 29/12 par `recette/automatisations.mjs` (trois phrases claires et une floue, trois départs à l'heure à quatre secondes près, agent éteint rallumé avec sa conversation, agent neuf, trois jours d'absence et un seul rattrapage, « T'attend » respecté). L'abandon après dix minutes n'est essayé qu'avec un délai raccourci.

## 11. Aujourd'hui

L'accueil garde, dans le ciel à côté de l'horloge, les blocs du Berlioz actuel : Aujourd'hui (agenda), Emails, Notes, et dessous la barre de liens.

- Agenda : une adresse privée de calendrier (format ICS), lue par le service toutes les dix minutes.
- Emails : une boîte en lecture seule (IMAP, TLS direct, port 993 par défaut) avec un mot de passe d'application, relue toutes les cinq minutes. Berlioz montre le nombre de non lus et les derniers objets, jamais le corps d'un message, et ne marque rien comme lu. Une boîte qui n'accepte que STARTTLS (port 143) n'est pas gérée.
- Les secrets (adresse du calendrier, mot de passe) vont dans le trousseau du système, jamais dans un fichier. `berlioz.json` ne garde que `connexions: { agenda, emails }`, deux booléens. Sans trousseau, la connexion est refusée avec un message clair : aucun repli.
- Après un mot de passe refusé, le service n'insiste plus jusqu'à une nouvelle connexion ou un redémarrage.

**Les verbes**

- `aujourdhui.lire` → `{ agenda, emails }`, chacun `{ connecte: false }` ou :
  - agenda : `{ connecte: true, lu, erreur, erreur_code, evenements: [{ debut, fin, titre, lieu, journee }] }` ;
  - emails : `{ connecte: true, lu, erreur, erreur_code, compte, non_lus, derniers: [{ de, objet, heure, lu }] }`.
  - `erreur` : une phrase courte, ce qui s'est passé, sans conseil ; le détail technique va au journal du service. Ce qui avait été lu reste rendu à côté.
  - `erreur_code` : `null` sans erreur, sinon `"refuse"` (identifiant ou mot de passe refusé ; adresse de calendrier refusée, réponses 401, 403, 404 et 410), `"injoignable"` (délai dépassé, pas de réseau, nom de serveur introuvable, serveur arrêté ou en panne) ou `"autre"` (trousseau verrouillé, connexion sécurisée impossible, calendrier illisible ou trop gros...).
- `aujourdhui.relire { quoi: "agenda" | "emails" }` : relit tout de suite et rend la partie relue, même forme que dans `aujourdhui.lire`. Une seule lecture à la fois par source : un appel qui arrive pendant une lecture attend celle-là et rend son résultat. `aujourdhui.change` part si le contenu a changé. Source pas branchée : `{ connecte: false }`. Après un mot de passe de boîte refusé, rend l'erreur sans rien présenter au serveur ; une adresse de calendrier refusée, elle, est réessayée.
- `agenda.connecter { adresse }` et `emails.connecter { hote, port?, identifiant, mot_de_passe }` essaient d'abord : en cas d'échec l'erreur est lisible, suivie ici de quoi faire, et rien n'est gardé. Ils rendent la partie concernée, comme `agenda.deconnecter` et `emails.deconnecter` (qui retirent le secret du trousseau).
- `agenda.demander { texte }` → `{ agent }`, l'agent principal qui a reçu la demande. Berlioz lit l'agenda sans pouvoir y écrire : il tape au principal « Add this event to my calendar, with your own access: <texte> », puis une ligne qui lui demande de répondre dans la langue de l'utilisateur, comme un message de l'utilisateur, avec les garde-fous de `agent.ecrire`. Il ne vérifie pas que l'événement a été créé : la fenêtre dit « demandé », pas « ajouté ». Refus en clair : texte vide, pas d'agent principal, agent éteint, pas encore prêt, saisie occupée (après 15 secondes d'attente). L'agenda peut ne pas être branché.
- Événement `aujourdhui.change` : la même forme que `aujourdhui.lire`.

**Prouvé** le 01/01/2027 par la même recette : `aujourdhui.relire`, les trois codes, et rien de présenté au serveur après un mot de passe refusé. **Prouvé** le 29/12 par `recette/aujourdhui.mjs` sur un calendrier et un serveur IMAP d'essai, avec un vrai trousseau dans une session à part : aucune commande d'écriture reçue par le serveur, rien marqué lu, aucun secret dans le dossier de Berlioz, les réponses ou le journal. **À essayer** (chantier 8) : un vrai agenda, une vraie boîte, le trousseau de la session de l'utilisateur sous Linux. Même recette verte sur un Mac le 29/12, dans le vrai trousseau, sous le chemin du dossier d'essai, retirée ensuite, sans demande restée en attente. Supposé : avec le Node de Homebrew, non signé, une mise à jour de Node ferait redemander l'accès.

## 12. La fenêtre et le service

La fenêtre parle au service par un WebSocket local, `ws://127.0.0.1:8791/?jeton=<jeton>` par défaut. Le service écrit à son démarrage `service.json` dans le dossier de Berlioz, lisible par l'utilisateur seul : `{ "port": 8791, "jeton": "...", "pid": 1234 }`. Ce fichier survit au service : seule sa porte locale dit qu'il tourne. Le terminal circule en texte : `tampon` et `donnees` sont des chaînes. Plusieurs fenêtres peuvent être branchées en même temps. L'enveloppe est celle du moteur actuel (`sidecar/src/protocol.mjs`), donnée plus bas.

Le même port sert la fenêtre construite (`pnpm build`, dossier `dist-v2/`, déplacé par `BERLIOZ_WINDOW`) : `http://127.0.0.1:8791/?port=8791&jeton=<jeton>` ouvre `v2.html`. GET et HEAD seulement, extensions `html js css svg woff woff2`, aucun fichier caché, aucun lien symbolique ni chemin qui sort du dossier, écoute sur `127.0.0.1` seulement. Le service ne donne jamais le jeton par HTTP : qui ouvre la fenêtre le lit dans `service.json` et le met dans l'adresse. La page ne s'affiche pas dans un cadre (`X-Frame-Options: DENY`). Politique de contenu envoyée avec chaque réponse : `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src ws://127.0.0.1:<port>; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. Deux ouvertures, mesurées : les styles que xterm écrit dans la page, les images en `data:` (artefacts, nuages du ciel). Aucune pour les scripts.

**La fenêtre native** (`coque/`, Tauri) est un cadre autour de cette page. Elle joint le service par sa porte locale (`service.sock`, dans un dossier que l'utilisateur seul peut écrire : un programme qui aurait repris le port ne reçoit pas le jeton), le lance par le geste `start` s'il est absent, et dit en une phrase ce qui manque sinon. La page n'y a qu'un droit, lire l'image du presse-papiers (`lire_image`, « Coller une image ») : ni plugin, ni autre commande. Ce droit n'est donné qu'à la fenêtre de Berlioz et qu'à l'adresse exacte du service (`http://127.0.0.1:<port>`), une fois le service joint par sa porte locale ; ni un autre port, ni un autre site, ni les pages de la coque ne l'ont. Il existe parce que WebKitGTK prévient la page d'un collage d'image sans la lui donner (mesuré le 29/12 sur la 2.52.6, sous X11 et Wayland). Un lien `http` ou `https` vers une autre adresse est intercepté par la coque et confié au navigateur de l'utilisateur ; toute autre adresse est ignorée. Fermer la fenêtre n'arrête qu'elle. **Prouvé** le 29/12 sous Linux, sur un écran virtuel (`recette/fenetre.mjs`), et sur un Mac Intel, macOS 15.7 (`recette/installation-mac.mjs`) : ouverte, branchée, l'agent et son terminal affichés, une adresse extérieure confiée à `open`, quittée sans arrêter l'agent. Non vus sur le Mac : l'aspect (aucune capture, macOS la soumet à une autorisation) et un vrai clic.

**Le service qui dure** : `berlioz <geste>` une fois installé ; dans le dépôt, `node service/bin/berlioz-service.mjs <geste>`, avec `BERLIOZ_HOME` et `BERLIOZ_PORT`.

- sans geste : au premier plan. Sort en 2 si un service tourne déjà sur ce dossier ou si le port est pris.
- `start` : détaché de qui le lance, journal à la suite dans `service.log` du dossier de Berlioz. S'il tourne déjà, ne lance rien et le dit (code 0).
- `stop` : ferme aussi les agents, que le service tient. Leurs fiches gardent leur état : ils reprennent leur conversation au prochain démarrage. L'utilisateur lit leurs noms, et à part ceux qui sont coupés en plein travail.
- `status [--json]` : `{ running, folder, pid, port, version, harness: [{ name, version, minimum, supported }], agents: [{ name, display_name, type, state, question }] }`, pour un script de l'utilisateur. `type` : `main`, `permanent`, `work`, `teammate` ; `state` : `starting`, `working`, `waiting`, `ready`, `off`, `interrupted`. Code 0 s'il tourne, 3 sinon.
- Au retour du service, un agent dont le tour était commencé reçoit une fois : « [Berlioz] The service restarted during your turn. Pick up where you left off. Your last command may have stopped halfway: check what it really did before you run it again. », et on lui demande de noter la coupure au journal de sa fiche. Berlioz, lui, l'inscrit dans `coupures` (section 3). Une permission restée sans réponse compte comme un tour commencé : sa question ne survit pas au programme, l'agent la repose. Un agent `libre`, ou qui a fini son tour sur une question, ne reçoit rien. Rien non plus si quelqu'un lui a écrit avant, ni si une relance date de moins de dix minutes : un travail qui fait tomber le service ne doit pas être relancé sans fin. Un message de Berlioz ou une automatisation qui lui est destiné attend que cette relance soit remise ou abandonnée ; l'utilisateur, lui, passe devant. **Limite connue**, pas traitée en V1 : un `SendMessage` direct d'un agent à un autre peut aussi arriver avant la relance. **Prouvé** le 29/12 (`recette/durable.mjs`), sous Linux par systemd et sur un Mac par launchd.
- **Mémoire épuisée** (Linux) : l'unité porte `OOMPolicy=continue`. Le système ne tue que le programme trop gros ; le service et les autres agents continuent, l'agent tué est `interrompu` avec la cause `memoire`. Avec le réglage par défaut de systemd (`stop`), tout s'arrêtait. **Prouvé** le 29/12 (`recette/memoire.mjs`) dans une unité bornée à 700 Mo, avec un programme d'essai. Une unité posée avant ce réglage le prend à la prochaine installation. Ce qu'il n'empêche pas : `systemd-oomd`, présent sous Ubuntu, peut tuer l'unité entière quand toute la machine manque de mémoire ; systemd relancerait alors le service, et les agents avec lui (**pas essayé**).
- **La confiance d'un dépôt git** : ouvert dans un sous-dossier d'un dépôt, Claude Code demande « Trust this repository? », pour le dépôt entier. Berlioz montre cette question et n'y répond jamais, même à la reprise : l'accord serait plus large que le dossier de l'agent.
- **La confiance dans un dossier** se donne à Claude Code, dans le terminal de l'agent, et Berlioz n'y répond jamais à la première ouverture. Mais Claude Code perd parfois un accord quand plusieurs lui sont donnés au même instant (mesuré le 29/12 à quatre agents : 2 fois sur 11, jamais en 6 essais l'un après l'autre), et repose sa question à la reprise. Berlioz y répond alors, seulement si le dossier réel de l'agent est exactement celui où cet agent a déjà donné un premier signal, donc après l'accord de l'utilisateur ; et si l'écran est exactement la question simple, pour ce dossier. Il note ce dossier lui-même dans `trust.json`, à côté de la fiche : changer la fiche, ou le lien qu'elle suit, ne donne aucun accord. Une ligne de plus, comme des permissions accordées d'avance, et il laisse la question à l'utilisateur. Il la laisse aussi quand le `.claude/settings.json` du projet approuve des serveurs MCP d'avance : accepter le dossier les lancerait aussitôt, et l'écran n'en dit rien. **Prouvé** le 29/12 (`recette/confiance.mjs`) et le 02/01/2027 (`recette/serveurs.mjs`).
- **Les serveurs MCP d'un `.mcp.json`**, dans le dossier de l'agent ou plus haut : Claude Code demande lesquels lancer, dans le terminal, et Berlioz n'y répond jamais. Quand il y en a plusieurs, tous sont cochés d'avance : « Enable selected » les lance tous, Échap les refuse tous. `"disabled_mcp_servers": ["nom-du-serveur"]` dans `berlioz.json` les refuse une fois pour toutes, pour tous les agents de Berlioz : ni question, ni lancement, même dans un projet qui les approuve ou qui les avait acceptés. Les autres sessions Claude Code de l'utilisateur ne changent pas. Pas d'écran pour ce réglage.
  - Le refus va par nom : le même serveur sous un autre nom repasse par la question.
  - Il ne concerne que les serveurs déclarés par un `.mcp.json`, pas ceux du compte, des greffons ou des réglages de l'utilisateur.
  - Il prend au prochain lancement de chaque agent, sans redémarrer le service.
  - Sans refus, un accord donné dans un projet vaut pour tous les agents de ce projet, et chacun lance son propre exemplaire du serveur.
  - Si `berlioz.json` ou cette liste est illisible, Berlioz refuse pour ce lancement tous les serveurs déclarés par un `.mcp.json`, et l'écrit dans son journal : une faute de frappe ne relance pas un serveur refusé.
  - **Prouvé** le 02/01/2027 (`recette/serveurs.mjs`, 2.1.358, faux serveurs). Selon la documentation de Claude Code, pas essayé : il lance ces serveurs sans demander en mode `bypassPermissions`, quand `skipDangerousModePermissionPrompt` est réglé ; un refus tient dans tous les modes.
- **Les greffons (plugins) de l'utilisateur** se chargent chez les agents de Berlioz comme dans toute autre session, avec leurs serveurs MCP et leurs crochets, sans question. `"disabled_plugins": ["nom@place-de-marche"]` dans `berlioz.json` en éteint pour tous les agents de Berlioz, qu'ils soient allumés par l'utilisateur, par le projet ou par ses réglages locaux. Les autres greffons et les autres sessions Claude Code de l'utilisateur ne changent pas. Pas d'écran pour ce réglage.
  - Le nom est celui que Claude Code emploie, avec sa place de marché ; un nom bien formé mais mal écrit n'éteint rien et ne se signale pas.
  - Tout le greffon est éteint, ses skills et ses commandes compris, pas seulement son serveur.
  - Il prend au prochain lancement de chaque agent, sans redémarrer le service.
  - Il ne vaut que pour l'agent lancé par Berlioz : un `claude` que cet agent lancerait lui-même dans son terminal charge les greffons de l'utilisateur (déduit, pas essayé).
  - Un greffon imposé par les réglages gérés de la machine ne s'éteint pas ainsi, selon la documentation de Claude Code.
  - Si `berlioz.json` ou cette liste est illisible, Berlioz éteint pour ce lancement tous les greffons nommés dans les réglages de l'utilisateur et du projet, et l'écrit dans son journal.
  - **Prouvé** le 02/01/2027 (`recette/greffons.mjs`, 2.1.358, faux compte et faux greffons) : serveur et crochet d'un greffon refusé ne partent plus, allumé par le projet ou par l'utilisateur. Pas essayé : un greffon dont un autre, resté allumé, dépend.
- Version minimale de Claude Code : 2.1.232, la première où `SendMessage` remet à un nom seul, d'après son journal des versions. Elle accepte nos options de lancement (mesuré le 29/12). Les recettes n'ont tourné que sur la 2.1.358. La forme de réponse du signal Stop (`hookSpecificOutput.additionalContext`) date de la 2.1.163 d'après le même journal, et le programme de la 2.1.232 la porte ; aucun tour n'y a été joué.
- `session [install|remove|show]` : démarrer avec la session de l'utilisateur, une fois Berlioz installé. Linux : `berlioz.service` est écrit dans le dossier d'installation, et `systemctl --user enable` pose lui-même ses liens. Mac : `~/Library/LaunchAgents/eu.berlioz.service.plist`. L'unité ne lance que `berlioz service` et ne garde aucune valeur : elles sont dans `launcher.conf`. **Prouvé** le 29/12 dans un gestionnaire systemd à part (`recette/session.sh`) : poser, rouvrir la session, mettre à jour, refuser une version cassée, retirer. Tout tué d'un coup puis revenu sans doublon : `recette/durable.mjs`. Sur un Mac, même suite dans `recette/installation-mac.mjs`, le fichier chargé dans launchd sous une étiquette d'essai. Le vrai redémarrage du PC et l'ouverture d'une vraie session de Mac : **à essayer**.
- `diagnostic` : les valeurs figées, puis ce que Berlioz trouve vraiment avec elles (Node, Claude Code et sa version, compte connecté ou non, service, page, bibliothèques de la fenêtre, démarrage avec la session, trousseau). Code 1 s'il y a quelque chose à corriger. Ni jeton, ni adresse de compte, ni valeur ajoutée à la main : seuls les noms de celles-ci.

**L'affichage des agents**. Berlioz lance Claude Code en plein écran (`CLAUDE_CODE_NO_FLICKER=1`, dans l'environnement de l'agent seulement) : un clic place le curseur dans la saisie, sans rien avoir à taper. Rien n'est écrit chez l'utilisateur, ses autres sessions ne changent pas.

- `"full_screen": false` dans `berlioz.json` rend l'affichage classique, au prochain allumage de chaque agent. Pas d'écran pour ce réglage.
- S'il a déjà choisi, Berlioz ne pose rien : `tui` dans ses réglages Claude Code ou ceux du projet, `CLAUDE_CODE_NO_FLICKER` ou `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` dans son environnement ou dans la clé `env` de ces réglages.
- La souris est alors à Claude Code : un clic sur un choix de permission vaut réponse, aussitôt (mesuré le 29/12). Maj+glisser garde la sélection du terminal.
- En plein écran, un programme ne redessine que ce qui change, et efface tout en sortant. Le service rejoue donc une photo de l'écran : à une fenêtre qui s'attache quand le début de son tampon a été jeté, et pour un agent éteint, qui montre sa dernière page, sans l'historique au-dessus.
- Affichage en préversion chez Anthropic, déjà d'office pour qui a commencé Claude Code à partir du 6 mai 2026, d'après sa documentation lue le 29/12. Mac Intel : **prouvé** le 02/01/2027 (`recette/socle.mjs`, `recette/missions.mjs`).

**L'installation** (`packaging/`). Tout est sous `~/.local/share/berlioz/` :

```
launcher.conf         les valeurs figées ; se corrige à la main
pose                  ce qui est posé hors de ce dossier, pour le retirer
berlioz.service       seulement après `berlioz session install`
app/                  remplacé entier à chaque mise à jour
  berlioz             la commande, `~/.local/bin/berlioz` est un lien vers elle
  berlioz-window      la fenêtre native ; fenetre/ : la page
  service/            le service et ses dépendances d'exécution
  node/               Node, dans l'archive « with-node »
  version             version, commit, système, minimum de Node et de Claude Code
```

Et deux choses dehors : `~/.local/bin/berlioz` et `~/.local/share/applications/eu.berlioz.window.desktop`.

Sur un Mac (13.5 au moins, chiffre supposé d'après Node), trois différences :

- la fenêtre est une application, `app/Berlioz.app`, copiée dans `~/Applications/Berlioz.app` à la place de l'entrée de bureau. Ouverte depuis le Finder, elle passe la main à la commande `berlioz`, dont l'installation a écrit le chemin dans `Contents/Resources/commande`. Un `Berlioz.app` d'une autre origine n'est pas touché ;
- le démarrage avec la session est `~/Library/LaunchAgents/eu.berlioz.service.plist`. Une mise à jour décharge et recharge la tâche si elle tient le service ;
- la mémoire de la fenêtre est dans `~/Library/WebKit/eu.berlioz.window` et `~/Library/Caches/eu.berlioz.window`.

L'application n'est pas signée : Gatekeeper la refuserait si elle portait la marque de quarantaine (`spctl` : « no usable signature »). Par `curl` et `install.sh`, elle ne la porte pas, et elle s'ouvre. Même une archive prise par un navigateur la perd quand `install.sh` la déballe. Mesuré le 29/12 sur macOS 15.7. Reste refusée, supposé : une archive déballée d'un double-clic. L'archive « with-node » se fabrique avec le Node de nodejs.org, celui de Homebrew est refusé : il dépend des bibliothèques de Homebrew.

- `launcher.conf` : une ligne `NOM=valeur` par valeur, prise à la lettre, sans guillemets. `HOME`, `PATH`, `CLAUDE_CONFIG_DIR` s'il existait, `BERLIOZ_HOME`, `BERLIOZ_PORT`, `BERLIOZ_NODE`, `BERLIOZ_SERVICE`, `BERLIOZ_WINDOW`. Toute autre ligne en majuscules est passée au service. C'est la seule source : la fenêtre native, les gestes et la session passent par la commande `berlioz`, qui la lit. Le bureau peut avoir un autre `HOME` et un autre `PATH`, donc un autre compte Claude Code : ils ne comptent pas.
- La fenêtre native garde, elle, l'environnement du bureau, pour ouvrir les liens dans le bon navigateur.
- `berlioz` seul ouvre la fenêtre ; `berlioz <geste>` : les gestes ci-dessus ; `berlioz service` : le service au premier plan ; `berlioz uninstall`.
- Node, Claude Code ou le service déplacés : le geste et la fenêtre disent lequel, où il était, et de relancer l'installation ou de corriger `launcher.conf`.
- `sh install.sh ARCHIVE` : un fichier, une adresse `https`, ou l'adresse d'une version publiée (`…/releases/latest/download`, l'archive « with-node » du système y est prise). Une archive téléchargée est comparée à son `.sha256`. Tout ce qui manque est dit d'un coup, et rien n'est posé. Jamais de `sudo`.
- Une deuxième installation est une mise à jour : service arrêté, `app/` remplacé, service relancé s'il tournait. Agents, réglages et corrections de `launcher.conf` restent ; seule une valeur qui ne marche plus est refaite. Si la nouvelle version ne démarre pas, l'ancienne revient.
- `berlioz uninstall` enlève ce qui est listé plus haut et dit ce qui reste : le dossier de Berlioz, les `.berlioz/` des projets, la mémoire de la fenêtre (`eu.berlioz.window` dans les données et le cache de l'utilisateur), les accès du trousseau.
- L'installation n'écrit ni dans `~/.claude`, ni dans le dossier de Berlioz. **Prouvé** le 29/12 : Linux (`recette/installation.mjs`), Mac Intel (`recette/installation-mac.mjs`, rejouée le 02/01/2027 avec les noms anglais). Apple Silicon : rien n'a été fabriqué ni essayé.

**L'accès à distance de Claude Code**. Berlioz ne change pas ce réglage. S'il est actif pour toutes les sessions (`/config`, ou `remoteControlAtStartup` dans les réglages de l'utilisateur), chaque agent de Berlioz apparaît dans l'application Claude de l'utilisateur, sous son nom Berlioz (celui de `--name`), et seulement pour son compte. Un `false` dans les réglages d'un projet l'en retire. C'est ce que dit la documentation de Claude Code, lue le 29/12.

- Une permission acceptée dans l'application est suivie comme une réponse au terminal : l'agent reprend, la question disparaît (mesuré le 29/12, une fois).
- Un message écrit dans l'application devrait arriver comme un message de l'utilisateur, donc prévenir le principal (section 7). **À essayer**.
- Le renommer là-bas change le titre de la session, pas le nom de l'agent dans Berlioz. Ce que devient alors `SendMessage` vers son ancien nom : **à essayer**.

L'enveloppe des messages :

- requête : `{ "id", "method", "params" }`
- réponse : `{ "id", "ok": true, "result" }` ou `{ "id", "ok": false, "error" }`
- `error`, et tout texte que Berlioz affiche (`question` quand il la pose lui-même, `pourquoi`, `problemes`, `en_clair`, `erreur`, les sorties de la commande `berlioz` et de l'installation), est une phrase entière en anglais simple : ce qui ne va pas, puis quoi faire, sauf là où un bouton de la fenêtre fait le geste : une seule phrase alors, ce qui s'est passé. Ni nom de champ, ni mot interne. La fenêtre l'affiche telle quelle et ne lit rien dedans.
- événement poussé : `{ "event", "params" }`

| Requête | Rend | Chantier |
|---|---|---|
| `service.etat` | version, `commit` (celui de l'installation, `null` depuis les sources ; la fenêtre se recharge une fois quand `version` ou `commit` change à un rebranchement), dossier, `abimes` (les fichiers illisibles, même forme que `fichier.abime`), `harnais: [{ nom, version, minimum, convient }]`. `version` null : absent. `convient` faux avec une version : trop ancien. Relue à chaque appel tant qu'elle ne convient pas | 1 |
| `agents.lister` | un tableau de fiches d'agent (section 4), chacune avec `jauge` (même forme que l'événement `agent.jauge`, sans `nom`) ou `null`, et `activite` : les gestes des dix dernières minutes, `[{ heure, sens }]` | 1 |
| `agent.ouvrir { type, projet?, parent?, role?, nom_affiche?, dossier? }` | la fiche du nouvel agent, plus `avertissement` : une phrase à montrer quand un persistant et un agent de travail partagent un dossier, sinon `null` (dans cette réponse seulement). `dossier` ne vaut que pour un persistant ; Berlioz y lance l'agent tel quel, sans rien y écrire ni copier. `persistant` : `nom_affiche` obligatoire ; sans `dossier`, Berlioz en crée un neuf dans `~/Berlioz/permanent/`, au nom de l'agent, et refuse si ce dossier existe déjà (en donnant son chemin, pour le reprendre). Aucun agent neuf ne travaille à la racine de `~/Berlioz/` : Claude Code lit aussi les CLAUDE.md et les `.mcp.json` des dossiers plus hauts, et ceux de cet agent vaudraient pour tous les autres. C'est encore le cas là où le principal date d'avant. `principal` : `nom_affiche` et `dossier` à défaut ceux de `berlioz.json` ; sans dossier là non plus, un neuf comme les autres. Un principal créé avant le 29/12 garde le sien, la racine de `~/Berlioz/`. Le principal lit sans demander `missions/` et `messages.jsonl`, où il ne travaille plus. Refusé : deux persistants dans un même dossier réel, liens suivis | 1 |
| `dossier.examiner { chemin }` | avant d'ouvrir un persistant dans un dossier existant. Lecture seule : rien n'est lancé ni écrit, et rien ne sort du contenu des fichiers, que des noms et des chemins. `{ dossier, refus, agents, confiance, sessions, regles, reglages, mcp, greffons }`, détaillé sous ce tableau | 1 |
| `agent.retirer { nom }` | rien. Éteint un `persistant` et le retire de Berlioz, puis `agent.retire`. Son dossier n'est pas touché ; sa fiche reste dans `agents/<nom>/` avec `retire: <heure>`, et son identifiant ne ressert pas. Le même dossier peut être repris ensuite, avec une conversation neuve. Une automatisation qui visait cet agent échoue en le disant. Refusé pour le principal, un agent de travail, un équipier | 1 |
| `agent.nommer { nom, nom_affiche }` | la fiche à jour. Change le nom affiché seulement (section 4) ; `null` ou vide : il redevient égal à `nom` | 1 |
| `agent.eteindre { nom }`, `agent.rallumer { nom }` | la fiche à jour | 1 |
| `agent.ecrire { nom, texte, entree }` | rien | 1 |
| `image.coller { nom, base64 }` | `{ chemin }`, une fois l'image posée dans la saisie de l'agent (« Coller une image », plus bas) | 1 |
| `terminal.attacher { nom, colonnes, lignes }` | `{ tampon }`, puis des événements `terminal.sortie` | 1 |
| `terminal.frappe { nom, donnees }`, `terminal.taille { nom, colonnes, lignes }`, `terminal.detacher { nom }` | rien | 1 |
| `mission.lire { agent }` | `{ faits, texte, sections }` : `facts.json`, le texte de `mission.md`, et `sections` = `{ objectif, taches: [{ etat, texte }], attente, journal: [texte], compte_rendu: { titre: texte } }`. `taches[].etat` : `a-faire`, `en-cours`, `t-attend`, `fait`. `attente` : `null` ou `{ type: "ordre" \| "reponse" \| "agent", question, agent? }` | 2 |
| `mission.terminer { agent }` | rien, la clôture suit son cours | 2 |
| `courrier.lister { agent?, depuis? }` | les lignes de `messages.jsonl`, `texte` et `coupe` compris (section 7) | 2 |
| `projets.lister` | `[{ nom, dossier, missions_ouvertes, derniere_activite }]`, le plus récent d'abord. `missions_ouvertes` compte tout ce qui n'est pas `close`. `derniere_activite` : dernière écriture d'une fiche de mission, ou `null` | 5 |
| `projet.lire { nom }` | les quatre champs de la liste, plus `description, etat, liens`, `documents: [{ nom, chemin }]` (la liste de `project.json`, à défaut README.md et CLAUDE.md), `missions: [{ titre, agent, etat, ouverte, close, fiche }]` la plus récente d'abord (`titre` est `null` tant que l'objectif n'est pas écrit), `reste: { agent, lignes } \| null` (de la dernière mission close), `git: { commits: [{ sha, heure, auteur, sujet }], langages: [{ nom, pct }] } \| null` (dix commits, cinq langages au plus, `null` hors d'un dépôt), `ou_en_est_on: { texte, heure } \| null`, `decisions: [{ date, texte }]` (`date` en AAAA-MM-JJ ou `null`), `artefacts: [{ nom, chemin, type }]` le plus récent d'abord (`type` : `image`, `page`, `texte`, `document`, `video`, `dossier`, `autre`). Un document clé situé hors du dossier du projet n'est pas rendu | 5 |
| `projet.creer { dossier }` | crée `.berlioz/` (avec un `project.json` de départ) dans un dossier existant et rend sa ligne de `projets.lister`. Seule écriture hors de `.berlioz/` : la ligne `.berlioz/` dans `.git/info/exclude`. Un dossier hors de `projects_folder` est ajouté à `projects: [chemins]` de `berlioz.json`, et `reglages.change` part. Refusés : le dossier personnel et ses parents, un dossier caché, un nom déjà pris | 5 |
| `fichier.lire { chemin }` | `{ chemin, nom, taille, texte, tronque }`, lecture seule, texte coupé à 512 Ko. Fermé par défaut : ne s'ouvrent que les documents clés d'un projet, les fiches de mission, les fichiers posés directement dans `artifacts/`, les fichiers rendus par `capot.lire` (appelé depuis le dernier démarrage du service) et ceux signalés abîmés en ce moment (`service.etat.abimes`). Même désignés, restent refusés : fichiers cachés, réglages, clés, lien qui sort du projet, tout lien à la place d'un fichier abîmé, binaire (une image ne s'ouvre pas par ce verbe) | 5 |
| `dossiers.lister { chemin? }` | `{ chemin, parent, dossiers: [noms] }` : les sous-dossiers visibles, sous le dossier personnel seulement (sans `chemin` : le dossier personnel, `parent: null`). Ni fichiers, ni dossiers cachés, ni liens | 5 |
| `capot.lire { agent }` | lecture seule, aucun secret : `{ constate, harnais: { nom, version }, lance, commande: [mots], consigne, reglages: { fichier, signaux, permissions }, fichiers: [{ chemin, type, taille }], mcp: [{ nom, etat: "branche" \| "en-echec", outils }] \| null, skills: [noms] \| null }`. Fichiers, serveurs et skills sont ceux que la session a vraiment chargés, connus après son premier message (`constate: true` dès que la session les a rendus, même sans aucun fichier) ; avant, `constate: false`, `mcp` et `skills` à `null`, `fichiers` = les CLAUDE.md trouvés sur le disque. Dans `commande`, un argument qui commence par `{` est masqué | 6 |
| `automatisations.lister / interpreter / creer / modifier / supprimer / lancer` | section 10 | 6 |
| `artefact.image { chemin }` | `{ chemin, nom, taille, type, base64 }` : une image posée directement dans `artifacts/` d'un projet, PNG, JPEG, GIF ou WebP reconnus à leur contenu, 4 Mo au plus. Un SVG est refusé ici : `fichier.lire` le rend en texte | 5 |
| `graphe.lire`, `graphe.placer { nom, x, y }` | positions des cartes, une par nom d'agent, gardées dans `graph.json` ; un agent éteint garde sa place | 4 |
| `reglages.lire`, `reglages.ecrire` | `berlioz.json` (dont `liens: [{ nom, url }]`, la barre de liens de l'accueil). Tant que la clé `liens` est absente, trois liens neutres (GitHub, Vercel, Claude) ; une liste vide enregistrée reste vide. `principal.nom` est un nom affiché, libre. Changer ici le nom ou le dossier d'un principal déjà créé est refusé, avec la valeur actuelle dans l'erreur (son nom affiché se change par `agent.nommer`) | 1 |
| `notes.lister`, `notes.ajouter { texte }`, `notes.cocher { id }`, `notes.retirer { id }` | les notes de l'accueil, `[{ id, texte, fait, creee }]`, gardées dans `notes.json` du dossier de Berlioz | 1 |
| `aujourdhui.lire / relire`, `agenda.connecter / deconnecter / demander`, `emails.connecter / deconnecter` | section 11 | 3 |
| `fichier.reparer { fichier }` | rend `{ agent }` : l'agent principal, à qui Berlioz a tapé la demande de réparer ce fichier, comme un message de l'utilisateur (copie de l'original à côté, en `.copy`, rien d'inventé). `fichier` : un de ceux signalés par `fichier.abime`, tout autre est refusé. Mêmes garde-fous et mêmes refus que `agenda.demander`. Berlioz ne vérifie pas la réparation : la fenêtre dit « demandé », pas « réparé ». **Prouvé** le 01/01/2027 (`recette/reparation.mjs`) | 3 |

**Ce que rend `dossier.examiner`** (mesures du 29/12 sur la 2.1.358, `recette/persistants.mjs` et `test/dossier.test.mjs`) :
- `dossier` : le dossier réel, liens suivis. `refus` : la phrase que donnerait `agent.ouvrir` pour un persistant, ou `null`. `agents` : les agents de Berlioz qui s'en servent, `[{ nom, nom_affiche, type, etat }]`.
- `confiance` : `null` si Claude Code ne demandera rien ; sinon le dossier pour lequel il demandera la confiance dans le terminal. C'est le dépôt entier quand le dossier est dans un dépôt git (le dépôt principal pour un worktree).
- `sessions` : les Claude Code ouverts dans ce dossier hors de Berlioz, `[{ nom, depuis }]` ; les deux champs valent `null` quand Berlioz sait seulement qu'elle est ouverte. **Une session trouvée est sûre ; une liste vide ne prouve pas qu'il n'y en a pas.** Berlioz lit le registre de Claude Code et, sous Linux, les programmes en cours. Il ne voit pas : une session ouverte dans un autre dossier avec les mêmes serveurs, une autre machine ou un conteneur, une session lancée par un autre utilisateur, et sur un Mac une session d'un autre `CLAUDE_CONFIG_DIR` (Mac **pas essayé**). Ni un agent fermé que quelque chose relancera plus tard.
- `regles` : les CLAUDE.md, `[{ chemin, type }]`. `reglages` : les fichiers de réglages. `mcp` : `[{ nom, origine }]`, `origine` valant `utilisateur` ou `dossier` (un `.mcp.json`, y compris dans un dossier plus haut). `greffons` : les greffons allumés, qui peuvent apporter leurs propres serveurs, pas listés. Un serveur que l'utilisateur a désactivé dans Claude Code est listé quand même.
- Pas visible d'ici : les options avec lesquelles l'utilisateur lançait son agent à la main (`--mcp-config`, un canal de messagerie...). Berlioz ne les reprend pas.

- `agent.ecrire` ne tape jamais Entrée à l'aveugle : tant qu'une question du harnais ou une demande de permission est ouverte dans le terminal, il attend, puis rend une erreur. `terminal.frappe` passe toujours : c'est l'utilisateur qui tape.
- **Coller une image**. Quand l'utilisateur colle une image sans texte dans un terminal, la page envoie `image.coller { nom, base64 }` au lieu de la touche de Claude Code. Ni `xclip`, ni `wl-paste`, ni accès de l'agent à l'écran ne servent.
  - **Dans un navigateur**, l'événement `paste` porte le fichier. **Dans la fenêtre native sous Linux**, il arrive sans fichier, sans type et sans texte : la page appelle alors `window.__TAURI_INTERNALS__.invoke("lire_image")`, sans argument. Réponse : le PNG en base64, prêt pour `image.coller` ; `null` s'il n'y a pas d'image (la commande ne rend jamais un texte ni un fichier) ; ou un refus dont la valeur est la phrase à montrer, trop grande (« This image is too big… », la même que le service) ou illisible (« Berlioz can't read this image. Copy it again, then paste it. », dix secondes au plus). Une image copiée dans un autre format est rendue en PNG. Lecture mesurée : 0,15 s pour 8,3 Mo. **Prouvé** le 29/12 sous X11 (`recette/fenetre.mjs`) et sous Wayland, dans Weston (`recette/coller-wayland.mjs`). Pas essayé sous GNOME même. Sur un Mac la commande rend toujours `null`, et ce que son moteur donne à la page n'est pas mesuré.
  - `base64` : les octets du fichier tel quel, sans le préfixe `data:…;base64,`. PNG, JPEG, GIF ou WebP, reconnus à leur contenu ; 10 Mo (10 485 760 octets) au plus.
  - **La page contrôle la taille avant d'envoyer** (`file.size`), et dit alors la phrase du service : « This image is too big: Berlioz takes up to 10 MB. Make it smaller, then paste it again. » Un message de plus de 16 Mio coupe le WebSocket sans réponse.
  - Le service range l'image dans `agents/<nom>/images/` (dossier et fichier lisibles par l'utilisateur seul) et envoie son chemin au terminal comme un collage. Claude Code la montre en « [Image #1] » et la lit aussitôt. Rien n'est envoyé à l'agent : l'utilisateur écrit autour, puis appuie sur Entrée. La réponse prend 0,1 seconde pour une petite image et de 5 à 7 secondes pour 8,3 Mo, 15 au plus : montrer l'attente.
  - Un brouillon dans la saisie ou un agent au travail n'empêchent rien. Refus en clair, sans rien écrire : agent éteint ou pas prêt, question ou menu ouvert dans son terminal, message de Berlioz en train d'être tapé, type ou taille. Si Claude Code ne prend pas l'image (fichier abîmé), l'erreur le dit et le chemin peut rester dans la saisie.
  - Chaque image est effacée après sept jours, au prochain démarrage du service ou au prochain collage. Claude Code en garde sa propre copie dans la conversation ; le fichier sert à l'agent, qui en connaît le chemin, s'il doit la copier.
  - **Prouvé** le 29/12 (`recette/socle.mjs`, 2.1.358) : l'agent voit l'image sans demander de permission. Le même chemin tapé comme du texte lui en fait demander une. Mac : pas essayé.
- Quand un agent est rallumé, les fenêtres attachées restent attachées et reçoivent d'abord un vidage d'écran.

| Événement | Quand |
|---|---|
| `agent.change { agent }` | la fiche d'un agent change (état, session, création, extinction) |
| `agent.retire { nom }` | un persistant a quitté Berlioz : l'enlever partout |
| `agent.jauge { nom, contexte_pct, modele, effort, quota }` | la ligne d'état a parlé. `quota` : `{ cinq_heures_pct, semaine_pct }` ou `null` ; il vaut pour le compte entier, la fenêtre affiche le plus récent |
| `terminal.sortie { nom, donnees }` | le terminal a écrit |
| `mission.change { agent }` | `mission.md` ou `facts.json` a changé (dont chaque changement de `faits.etat`). `agent` est le nom |
| `courrier.nouveau { ligne }` | un message est passé ou a été refusé. `ligne` : celle de `messages.jsonl`, `texte` et `coupe` compris |
| `agent.activite { nom, heure, sens }` | l'agent vient d'utiliser un outil. `sens` : `lecture`, `ecriture`, `delegation` ou `commit` (un commit ou une fusion). C'est ce que trace le sismographe de l'accueil |
| `notes.change { notes }` | les notes ont changé |
| `projets.change { projets }` | un projet a été créé, une mission s'est ouverte ou close (la liste de `projets.lister`) |
| `graphe.change { positions }` | une carte du graphe a été placée |
| `automatisations.change { automatisations }` | une automatisation a été créée, changée, supprimée, ou un passage a commencé ou fini (section 10) |
| `aujourdhui.change { agenda, emails }` | l'agenda ou les emails ont été branchés, débranchés, ou relus avec un contenu différent (section 11) |
| `reglages.change { reglages }` | les réglages ont changé (réglages entiers, après chaque `reglages.ecrire`) |
| `fichier.abime { quoi, nom, fichier, message }` | Berlioz n'arrive pas à lire ce fichier. `quoi` : `agent` (il manque dans la liste), `mission`, `automatisation` ou `notes` (`nom` vaut alors `notes`) ; `message` : une phrase courte, ce qui s'est passé ; le chemin est dans `fichier`. Envoyé aussi à chaque fenêtre qui s'ouvre, tant que le service n'a pas redémarré. Les notes sont relues à chaque demande : réparées, elles reviennent au prochain `notes.lister` et leur signalement s'efface, sans redémarrage ni événement |
| `alerte { type, agent, … }` | `agent` est toujours la fiche complète, comme dans `agent.change`. Cinq types, liste entière |
| … `type: "bloque-au-depart"` | repris par le service, l'agent n'a pas démarré : une question l'arrête dans son terminal (`agent.question` dit laquelle, si Berlioz la reconnaît) |
| … `type: "interrompu"` | le programme de l'agent a disparu sans signal de fermeture, ou Claude a coupé son tour. `agent.interruption` dit pourquoi |
| … `type: "compte-rendu-incomplet"`, `manque` | clôture abandonnée, mission rouverte. `manque` : les titres restés vides, tels qu'écrits dans la fiche ; peut être vide si l'agent a été arrêté avant la fin de son tour |
| … `type: "boucle"`, `avec`, `reponses` | `agent` et `avec` (deux fiches) se répondent sans que l'utilisateur s'en mêle, `reponses` fois de suite (section 7) |
| … `type: "message-non-remis"`, `texte` | `agent` est le destinataire, `texte` le message entier (préfixe `[Berlioz]` compris). Part après 10 minutes sans saisie libre |

## 13. Dans le dépôt

- `service/` : le service (Node, son propre `package.json`). Voie moteur. Ce qui venait de l'ancien moteur (`sidecar/`, retiré de la branche le 02/01/2027, gardé sous l'étiquette `v1-sdk`) y a été recopié.
- `src/v2/` et `v2.html` : la fenêtre, servie par `pnpm dev:v2` à `http://localhost:1421/v2.html`. Voie écrans. Ce qu'elle empruntait aux anciens écrans vit dans `src/v2/lib/` ; les anciens écrans sont sous l'étiquette `v1-sdk`.
- `docs/v2/` : ce contrat et le cadrage.
- `coque/` : la fenêtre native. `pnpm build:window` construit la page et la coque.
- `packaging/` : la commande `berlioz`, l'installation, le retrait, et `node packaging/build.mjs [--with-node]`, qui fabrique l'archive du système où il tourne dans `packaging/out/` et refuse celle qui garde une trace de la machine. `.github/workflows/packages.yml` ferait de même pour Linux et Mac, à la main, sans rien publier ; jamais exécuté.
- Les recettes (`service/recette/`) tournent sur de vrais agents. Deux recettes en même temps : à chacune `RECETTE_PORT`, `RECETTE_DOSSIER` (hors du dossier personnel) et `RECETTE_NOM` (début du nom de ses agents), changés ensemble.
- Sur un Mac : `sh service/recette/mac.sh <commande>` depuis le PC la joue par launchd, dans la session graphique (par SSH, Claude Code n'est pas connecté). Un programme qui lance Claude Code y donne aussi `USER` : sans lui, l'agent se dit déconnecté.
- Le dossier de Berlioz se déplace par la variable `BERLIOZ_HOME`. Tout essai tourne sur un dossier de test, jamais sur `~/Berlioz` ni sur `~/AgentDesk`.

## 14. Ce que le contrat ne fixe pas

Le dessin des écrans (revu écran par écran), le découpage interne du service, le choix des bibliothèques.
