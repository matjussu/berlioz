# Les noms qui passent en anglais (ordre 43, temps 1)

Provisoire : à valider par Projet Berlioz, puis retiré. Rien n'est renommé tant que cette table n'est pas validée.
Relevé du 02/01/2027 dans le code de `v2` (8c5e6c0), par lecture du service, de ses commandes, de `paquet/` et de la coque, et par recherche dans `src/v2` et les recettes.

## Les quatre règles proposées

1. **Traduire** ce que l'utilisateur tape, ouvre ou modifie, et ce que l'agent lit ou écrit.
2. **Garder** ce qui ne sort pas du service : les verbes et les champs échangés avec la fenêtre, les états, les noms de signaux, le contenu des fichiers que Berlioz est seul à écrire et à lire.
3. **La traduction se fait au bord du service.** `berlioz.json` et `project.json` portent des clés anglaises ; `reglages.lire` et `projet.lire` rendent les mêmes champs qu'aujourd'hui. La fenêtre n'a donc rien à changer pour les réglages.
4. **Un ancien nom se convertit une fois, il ne vit pas à côté du nouveau.** Au démarrage du service, les fichiers de l'utilisateur sont renommés et les clés réécrites. La conversion s'enlève avant la première version publiée : il n'y a pas d'autre installation à convertir que celles d'avant. Une seule exception, sans date de fin : les titres français des fiches de mission déjà écrites restent lus, parce qu'une mission close doit s'afficher et que Berlioz ne réécrit pas l'histoire d'un projet.

Colonne « Lu par » : U l'utilisateur, A un agent, F la fenêtre, R les recettes, I une installation existante.

## 1. `~/Berlioz/`

| Aujourd'hui | Lu par | Proposition | Coût et reprise de l'existant |
|---|---|---|---|
| `berlioz.json` | U | garder le nom | clés : section 2 |
| `agents/`, `missions/` | U A | garder | déjà anglais. `missions/` est aussi le dossier de travail des agents sans projet : ne pas le déplacer |
| `persistants/<nom>/` | U A | `workspaces/<name>/`, **pour les nouveaux agents seulement** | un agent existant reste où il est : son dossier est écrit dans sa fiche. Le déplacer changerait le chemin auquel tiennent la confiance donnée à Claude Code et, à vérifier, la reprise de sa conversation. L'ancien dossier reste donc tant que ces agents vivent. Contrôle à adapter : `reglages.mjs` compare le dossier du principal à celui que Berlioz lui a donné, il doit accepter les deux |
| `courrier.jsonl` | U A (le principal a le droit de le lire) | `messages.jsonl` | renommé au démarrage. Champs des lignes gardés (`de`, `vers`, `texte`…) : F les reçoit par `courrier.lister`, et les anciennes lignes les portent |
| `signaux/`, `signaux/attente.jsonl` | U (en cas de panne) | `signals/`, `signals/queue.jsonl` | renommé au démarrage, avant de vider la file. Contenu gardé. R : `outils.mjs` lit ce dossier, un seul endroit |
| `automatisations/<slug>.json` | U | `automations/<slug>.json` | renommé au démarrage. Contenu gardé (F le reçoit tel quel). Nom par défaut `automatisation` : `automation` |
| `graphe.json` | U | `graph.json` | renommé au démarrage |
| `notes.json`, `service.json`, `service.log`, `service.sock` | U | garder | |
| `agents/<nom>/reglages.json` | U (son chemin est dans la commande affichée par « Under the hood ») | `settings.json` | refait à chaque lancement ; l'ancien est effacé |
| `agents/<nom>/agent.json`, `terminal.log`, `images/` | | garder | |
| `agents/<nom>/programme.json`, `accord.json`, `lancement.json` | personne d'autre que le service | garder | les renommer risque de perdre un accord de confiance ou un tour coupé, pour un fichier que personne n'ouvre |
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

Reprise : au démarrage, le fichier est réécrit une fois avec les nouvelles clés, l'original gardé à côté (`berlioz.json.before-english`). Une clé inconnue est laissée telle quelle. Chaque lecture passe par la même conversion : une ancienne clé ajoutée à la main pendant que le service tourne compte aussi. Si les deux noms sont là, le nouveau l'emporte, sauf pour les deux listes de refus, qui s'additionnent.
Après le retrait de la conversion, un ancien nom ne doit pas être ignoré sans un mot : un refus oublié relance un serveur ou un greffon. Proposition : une ancienne clé devient alors une erreur qui donne le nouveau nom.
Limite : revenir à une version d'avant demande de remettre l'original à la main, sinon elle ne voit plus ni les projets ni les refus.

Coût : README (deux clés citées), contrat, dix-neuf recettes qui écrivent `dossier_projets`, les messages d'erreur de `reglages.mjs`. F : rien (règle 3).

## 3. `<projet>/.berlioz/`

| Aujourd'hui | Lu par | Proposition | Coût et reprise de l'existant |
|---|---|---|---|
| `projet.json` : `nom`, `description`, `etat: "actif"`, `liens`, `documents` | U A | `project.json` : `name`, `description`, `status: "active"`, `links`, `documents` | seul fichier de ce dossier que l'utilisateur complète à la main (description, documents clés). F reçoit les champs et la valeur d'aujourd'hui (`actif`), qu'elle sait déjà afficher |
| `ou-en-est-on.md` | U A | `status.md` | renommé |
| `reste-a-faire.md`, titre « # Reste à faire » | U A | `todo.md`, « # To do » | renommé, titre d'un fichier existant laissé |
| `decisions.md`, `missions/` | U A | garder | |
| `artefacts/` | U A | `artifacts/` | renommé. Un lien écrit dans un document du projet vers `artefacts/…` casserait |
| `missions/<date>-<slug>/mission.md` | U A | garder le nom | titres : section 4 |
| `missions/<date>-<slug>/faits.json` | le service | garder, contenu compris | écrit et lu par Berlioz seul ; le renommer toucherait toutes les missions passées |

Reprise : quand le service démarre, puis quand un projet est ajouté, et jamais par-dessus un fichier qui existe déjà sous le nouveau nom. Un projet dont le disque est absent ce jour-là est converti quand il revient. Si l'utilisateur a mis `.berlioz/` dans git, il verra ces renommages.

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

Reprise : lus sous les deux langues, rendus sous un seul nom (l'anglais). Une mission ouverte aujourd'hui garde sa fiche française : l'agent peut finir dans l'une ou l'autre langue, même mélangées. Écrits en anglais seulement. Lecture du français : sans date de fin (règle 4).
Coût : `mission.mjs`, le contrat, `missions.test.mjs` (une soixantaine de lignes), `missions.mjs`, `visiteur.mjs`, `endurance.mjs`, et la fenêtre (section 8).

## 5. Les commandes, options et variables

| Aujourd'hui | Lu par | Proposition | Coût et reprise de l'existant |
|---|---|---|---|
| `installer.sh` | U | `install.sh` | README, `construire.mjs`, deux recettes, et toi pour tes mises à jour |
| `--bureau DOSSIER` | U | `--desktop FOLDER` | n'est gardé nulle part : se retape à chaque fois. L'ancien nom est refusé avec la phrase « Unknown option » |
| `retirer.sh` | dans l'application, lancé par `berlioz uninstall` | `uninstall.sh` | remplacé avec l'application, d'un bloc |
| `lanceur.conf` | U | `launcher.conf` | l'installateur lit l'ancien une dernière fois et écrit le nouveau ; l'ancien revient si la nouvelle version ne démarre pas |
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
| `eu.berlioz.fenetre` (identifiant d'application, dossier de la page, entrée du menu) | U : `berlioz uninstall` en montre les dossiers | `eu.berlioz.window` | l'installateur déplace le dossier de données (thème, disposition) et enlève l'ancienne entrée ; l'icône épinglée au dock est à refaire une fois |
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

Les noms que ces phrases citent restent français jusqu'à la validation, réunis dans une seule table de `mission.mjs`.

## 8. Ce que les écrans devront changer

1. `src/v2/mission.ts` : `TITRES` et `libelleTitre` ne traduisent plus, les cinq titres arrivent en anglais, pour une fiche ancienne comme pour une neuve. `TITRES_COMPTE_RENDU` devient la liste anglaise.
2. `src/v2/mission.ts`, `ligneJournal` : lire aussi `2027-01-02 17:45: …`, en gardant `02/01 17h45 : …` pour les anciennes fiches.
3. `src/v2/exemple/service.ts` et les tests qui citent les titres français.
4. Vérifications des écrans qui posent `BERLIOZ_DOSSIER` et `BERLIOZ_FENETRE`, et `vite.config.ts`.

À livrer avec le service ou juste avant : les points 1 et 2 peuvent accepter les deux langues, l'ordre d'arrivée n'a alors plus d'importance.

## 9. Une question qui n'est pas un nom

Les titres passent en anglais, mais dans quelle langue l'agent écrit-il sous ces titres, et répond-il ? Une consigne et des messages anglais peuvent le faire changer de langue au milieu d'une conversation : c'est une partie du constat du 02/01. Proposition : une phrase dans la consigne, « écris dans la langue de l'utilisateur, garde les titres tels quels ».
