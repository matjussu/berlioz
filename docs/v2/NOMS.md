# Les noms qui passent en anglais (ordre 43, temps 1)

Validée le 02/01/2027 par Projet Berlioz, avec un changement de fond : **aucune conversion**, ni au démarrage, ni à l'installation, ni à la lecture. Le service ne connaît que les noms anglais. Appliquée ; provisoire, à retirer.
Relevé du 02/01/2027 dans le code de `v2` (8c5e6c0), par lecture du service, de ses commandes, de `paquet/` et de la coque, et par recherche dans `src/v2` et les recettes.

## Les quatre règles proposées

1. **Traduire** ce que l'utilisateur tape, ouvre ou modifie, et ce que l'agent lit ou écrit.
2. **Garder** ce qui ne sort pas du service : les verbes et les champs échangés avec la fenêtre, les états, les noms de signaux, le contenu des fichiers que Berlioz est seul à écrire et à lire.
3. **Tout nom de fichier ou de dossier sous `~/Berlioz/` et sous `.berlioz/` est anglais**, même si personne ne l'ouvre ; son contenu peut rester en français si Berlioz est seul à le lire. **La traduction se fait au bord du service.** `berlioz.json` et `project.json` portent des clés anglaises ; `reglages.lire` et `projet.lire` rendent les mêmes champs qu'aujourd'hui. La fenêtre n'a donc rien à changer pour les réglages.
4. **Un ancien nom n'est pas lu.** Une clé de `berlioz.json` que Berlioz ne connaît pas est signalée au journal du service et par `berlioz diagnostic`, sans bloquer.

Colonne « Lu par » : U l'utilisateur, A un agent, F la fenêtre, R les recettes, I une installation existante.

## 1. `~/Berlioz/`

| Aujourd'hui | Lu par | Proposition | Coût et reprise de l'existant |
|---|---|---|---|
| `berlioz.json` | U | garder le nom | clés : section 2 |
| `agents/`, `missions/` | U A | garder | déjà anglais. `missions/` est aussi le dossier de travail des agents sans projet : ne pas le déplacer |
| `persistants/<nom>/` | U A | `permanent/<name>/` | pour tous ; c'est le mot que la fenêtre montre |
| `courrier.jsonl` | U A (le principal a le droit de le lire) | `messages.jsonl` | champs : `heure` `time`, `de` `from`, `vers` `to`, `debut` `start`, `texte` `text`, `coupe` `truncated`, `refuse` `refused`, `remis` `delivered` ; F reçoit ceux d'aujourd'hui |
| `signaux/`, `signaux/attente.jsonl` | U (en cas de panne) | `signals/`, `signals/queue.jsonl` | contenu gardé. R : `outils.mjs` lit ce dossier, un seul endroit |
| `automatisations/<slug>.json` | U | `automations/<slug>.json` | contenu gardé (F le reçoit tel quel). Nom par défaut `automatisation` : `automation` |
| `graphe.json` | U | `graph.json` | |
| `notes.json`, `service.json`, `service.log`, `service.sock` | U | garder | |
| `agents/<nom>/reglages.json` | U (son chemin est dans la commande affichée par « Under the hood ») | `settings.json` | refait à chaque lancement |
| `agents/<nom>/agent.json`, `terminal.log`, `images/` | | garder | |
| `agents/<nom>/programme.json`, `accord.json`, `lancement.json` | le service | `process.json`, `trust.json`, `launch.json` | contenu gardé |
| `.copie` (suffixe demandé au principal quand il répare un fichier) | U A | `.copy` | R : `reparation.mjs`, `visite.mjs`. `presse-papiers.verif.mjs` des écrans emploie le même mot pour autre chose |

## 2. Les clés de `berlioz.json`

| Aujourd'hui | Proposition | Remarque |
|---|---|---|
| `dossier_projets` | `projects_folder` | |
| `projets` | `projects` | |
| `principal: { nom, dossier }` | `main_agent: { name, folder }` | |
| `liens: [{ nom, url }]` | `links: [{ name, url }]` | |
| `plein_ecran` | `full_screen` | |
| `reprise_limite` | `auto_resume` | le nom actuel est faux : la clé couvre aussi les pannes de Claude |
| `serveurs_refuses` | `disabled_mcp_servers` | le mot de Claude Code (`disabledMcpjsonServers`) |
| `greffons_refuses` | `disabled_plugins` | même famille |

Aussi, oubliée au premier relevé : `connexions: { agenda, emails }`, écrite par Berlioz, devient `connections: { calendar, emails }`.
Une clé inconnue, à la racine ou dans `main_agent`, `links` et `connections`, reste dans le fichier, ne compte pas et se dit. Pas couvert : un serveur ou un greffon mal nommé dans une liste bien nommée.

Coût : README (deux clés citées), contrat, dix-neuf recettes qui écrivent `dossier_projets`, les messages d'erreur de `reglages.mjs`. F : rien (règle 3).

## 3. `<projet>/.berlioz/`

| Aujourd'hui | Lu par | Proposition | Coût et reprise de l'existant |
|---|---|---|---|
| `projet.json` : `nom`, `description`, `etat: "actif"`, `liens`, `documents` | U A | `project.json` : `name`, `description`, `status: "active"`, `links`, `documents` | seul fichier de ce dossier que l'utilisateur complète à la main (description, documents clés). F reçoit les champs et la valeur d'aujourd'hui (`actif`), qu'elle sait déjà afficher |
| `ou-en-est-on.md` | U A | `status.md` | |
| `reste-a-faire.md`, titre « # Reste à faire » | U A | `todo.md`, « # To do » | |
| `decisions.md`, `missions/` | U A | garder | |
| `artefacts/` | U A | `artifacts/` | |
| `missions/<date>-<slug>/mission.md` | U A | garder le nom | titres : section 4 |
| `missions/<date>-<slug>/faits.json` | le service | `facts.json` | contenu gardé |

## 4. La fiche `mission.md`

Les titres anglais sont ceux que la fenêtre affiche déjà, mot pour mot : elle n'aura plus à les traduire.

| Aujourd'hui | Proposition |
|---|---|
| `# Mission` | garder |
| `## Objectif` | `## Goal` |
| `## Tâches`, marques `[ ] [~] [?] [x]` | `## Tasks`, mêmes marques |
| `## Attente` | `## Waiting for` |
| `Attente : un ordre` | `Waiting for: instructions` |
| `Attente : une réponse de l'utilisateur : « ta question »` | `Waiting for: an answer from the user: "your question"` |
| `Attente : un agent : <son nom>` | `Waiting for: an agent: <its name>` |
| `## Journal`, `JJ/MM HHhMM : …` | `## Log`, `YYYY-MM-DD HH:MM: …` (un jour et un mois en chiffres se lisent à l'envers en anglais) |
| `## Compte rendu` | `## Final report` |
| Ce que tu voulais / Ce qui est fait / Ce qui reste / Les difficultés / Les règles à revoir | What you wanted / What is done / What is left / Difficulties / Rules to review |
| Où en est-on (dans `manque`) | Where things stand |
| « Rien » sous « Ce qui reste » | `Nothing` |
| commentaires du gabarit | traduits avec les titres |

Écrits et lus en anglais seulement.
Coût : `mission.mjs`, le contrat, `missions.test.mjs` (une soixantaine de lignes), `missions.mjs`, `visiteur.mjs`, `endurance.mjs`, et la fenêtre (section 8).

## 5. Les commandes, options et variables

| Aujourd'hui | Lu par | Proposition | Coût et reprise de l'existant |
|---|---|---|---|
| `installer.sh` | U | `install.sh` | README, `construire.mjs`, deux recettes, et toi pour tes mises à jour |
| `--bureau DOSSIER` | U | `--desktop FOLDER` | n'est gardé nulle part : se retape à chaque fois. L'ancien nom est refusé avec la phrase « Unknown option » |
| `retirer.sh` | dans l'application, lancé par `berlioz uninstall` | `uninstall.sh` | remplacé avec l'application, d'un bloc |
| `lanceur.conf` | U | `launcher.conf` | l'ancien n'est pas lu |
| `BERLIOZ_DOSSIER` | U | `BERLIOZ_HOME` | lu par la commande, le service, la coque (Rust), les deux scripts, `vite.config.ts`, toutes les recettes et les vérifications des écrans |
| `BERLIOZ_FENETRE` | U (dans `lanceur.conf`) | `BERLIOZ_WINDOW` | même liste, plus courte |
| `BERLIOZ_PORT`, `BERLIOZ_NODE`, `BERLIOZ_SERVICE`, `BERLIOZ_CLAUDE`, `BERLIOZ_CLAUDE_ARGS` | U | garder | |
| `BERLIOZ_COMMANDE`, `_LANCEUR`, `_COQUE`, `_PORTE`, `_ATTENTE`, `_AGENT`, `_LANCEMENT`, `_LIGNE_ETAT`, `_SABOTAGE`, `RECETTE_*` | programmes et développeurs | garder | posées par Berlioz, jamais tapées |
| `node paquet/construire.mjs --avec-node --sortie` | U (README) | `node packaging/build.mjs --with-node --output` | README, workflow, `.gitignore`, recettes ; ses phrases à l'écran sont en français et se traduisent avec |
| `paquet/sortie/` | U (README) | `packaging/out/` | |
| `berlioz-<système>-avec-node.tar.xz` | U | `berlioz-<system>-with-node.tar.xz` | l'adresse de téléchargement d'une future version en dépend |
| `pnpm build:fenetre` | développeur (README) | `pnpm build:window` | `package.json`, README |
| `berlioz start, stop, status, diagnostic, session, uninstall, teammate, teammate dismiss` | U A | garder | déjà anglais |
| `berlioz-service status --json` : `marche`, `dossier`, `harnais`, `agents[].type`, `.etat`… | un script de l'utilisateur ; non cité au README | traduire les clés et les valeurs à la sortie : `running`, `folder`, `harness`, `type: main, permanent, work, teammate`, `state: starting, working, waiting, ready, off, interrupted` | trois tests |
| `berlioz-fenetre` (nom du programme dans le moniteur du système) | U | `berlioz-window` | construction, commande, diagnostic, entrée du menu |
| `eu.berlioz.fenetre` (identifiant d'application, dossier de la page, entrée du menu) | U : `berlioz uninstall` en montre les dossiers | `eu.berlioz.window` | le dossier de données (thème, disposition) n'est pas repris ; l'icône épinglée au dock est à refaire une fois |
| `app/fenetre/`, `pose`, `depot/`, `icone.png` | l'installateur | garder | |

## 6. Les valeurs

| Valeur | Proposition | Pourquoi |
|---|---|---|
| Types `principal`, `persistant`, `travail`, `equipier` | garder | seule la fenêtre les reçoit, et elle ne les montre pas |
| États `libre`, `travaille`, `eteint`…, états d'une mission, noms et causes des signaux, types d'alerte | garder | déjà traduits à l'affichage par la fenêtre et par `berlioz status` |
| Jours `lun`…`dim`, `interval`, `nouvel_agent` | garder | champs échangés avec la fenêtre |
| Noms fabriqués `main-agent`, `work-1`, `<projet>-1`, `teammate` | garder | déjà anglais |
| `relecteur`, `designer` | rien à faire dans le service | rôles choisis par l'agent, ou écrits dans les recettes ; avec une consigne anglaise, l'exemple devient `reviewer` |
| Auteurs `berlioz`, `utilisateur` du registre | garder | la fenêtre en fait « Berlioz » et « You » |

## 7. Les phrases (temps 2, commencé)

| Où | Lu par |
|---|---|
| `mission.mjs` : consigne de chaque type d'agent, rappels de fin de tour, demande du compte rendu | A |
| `courrier.mjs`, `regles.mjs` : refus (« Règle Berlioz : » devient « Berlioz rule: »), annonces au principal, reprise après une coupure, réponses de `berlioz teammate`, demande d'événement et de réparation | A, et U dans l'onglet Messages |
| `berlioz-demande.cjs` : usage et panne de la commande | A |
| `automatisations.mjs` : la consigne qui traduit une phrase en automatisation | un modèle ; U en voit le résultat |
| `session.mjs` : commentaires du fichier systemd | U, par `berlioz session show` |

Fait. Les noms que ces phrases citent sont réunis en tête de `mission.mjs`.

## 8. Ce que les écrans devront changer

1. `src/v2/mission.ts` : `TITRES` et `libelleTitre` ne traduisent plus, les cinq titres et « Where things stand » arrivent en anglais. `TITRES_COMPTE_RENDU` devient la liste anglaise.
2. `src/v2/mission.ts`, `ligneJournal` : lire `2027-01-02 17:45: …`.
3. `src/v2/exemple/service.ts` et les tests qui citent les titres français.
4. Vérifications des écrans qui posent `BERLIOZ_DOSSIER` et `BERLIOZ_FENETRE`, et `vite.config.ts`.

À livrer avec le service, d'un bloc.

## 9. Une question qui n'est pas un nom

Les titres passent en anglais, mais dans quelle langue l'agent écrit-il sous ces titres, et répond-il ? Une consigne et des messages anglais peuvent le faire changer de langue au milieu d'une conversation : c'est une partie du constat du 02/01. Retenu : une phrase dans la consigne, « écris dans la langue de l'utilisateur, garde les titres tels quels ».
