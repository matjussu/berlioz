# Memoire d'agent : import et injection

Ordre 2026-07-23-2210. Design-first : ce document fige la conception AVANT le
build. Il porte la sonde, les decisions, et le vecteur de falsification exige.

## Le defaut

Un agent importe dans Roster demarre AMNESIQUE.

1. `sidecar/src/import/detect.mjs:8-11` - `SUPPORT.supported` liste
   `CLAUDE.md, skills, agents, commands, settings, mcp`. `SUPPORT.unsupported`
   liste `hooks, plugins, statusline, output-styles`. La memoire n'est dans
   NI L'UNE NI L'AUTRE : elle n'est ni reprise, ni declaree non reprise.
   C'est une **omission silencieuse**, la forme que ce depot refuse partout
   ailleurs.
2. `sidecar/src/import/importer.mjs:174` - la copie boucle sur
   `["skills", "agents", "commands"]`. Aucune memoire n'est copiee.
3. `sidecar/src/import/safety.mjs:271-280` - `SETUP_PATHS` (perimetre de
   l'empreinte d'immuabilite) n'inclut pas la memoire non plus. **Consequence
   non signalee dans l'ordre** : meme une fois la copie livree, la preuve
   "source intacte" ne porterait PAS sur les fichiers de memoire. Une preuve
   qui ne couvre pas ce qu'on vient de toucher est exactement le defaut du
   20/07. Corrige dans la phase A.
4. `sidecar/src/agent-child.mjs:280-289` - `systemPrompt.append` contient
   l'identite et la ligne des pairs. Rien de la memoire.
5. `sidecar/src/supervisor.mjs:450` - `ensureAgent` cree un `memory/` VIDE.

Roster a deja un module memoire (`sidecar/src/memory/diagnose.mjs`, jardinage
mecanique) qui traite `memory/` comme un dossier de notes markdown avec
`MEMORY.md` en index (`diagnose.mjs:257`). La cible est donc deja definie par
le depot : c'est ce dossier qu'il faut remplir, puis rendre actif.

## Sonde : ou vit reellement une memoire d'agent

Mesure sur les setups de production presents sur la machine (lecture seule).

| Convention | Chemin | Contenu mesure |
|---|---|---|
| Harnais (auto-injectee) | `~/.claude/projects/<cwd encode>/memory/` | Jarvis 103 notes, Claudette 55, ReadKode-CM 15 |
| Projet (par instruction) | `<setup>/.claude/memory/` | Claudette 21 notes, ReadKode-CM 13 |

Deux faits qui commandent la conception :

- **Ce sont deux magasins DISTINCTS, pas un alias.** Ni symlink, ni doublon :
  sur Claudette, 21 notes d'un cote, 55 de l'autre, **2 noms en commun**
  (`MEMORY.md`, `feedback_prompt_additive_vs_anchored.md`). Les fusionner a
  plat ecraserait silencieusement un `MEMORY.md` par l'autre.
- **Seul le magasin du harnais est REELLEMENT injecte** a chaque session
  (c'est le mecanisme de reference cite par l'ordre). Le magasin projet est
  lu parce que le `CLAUDE.md` dit a l'agent d'aller y ecrire : c'est une
  convention d'instruction, pas une injection.

Encodage du chemin harnais : `/` remplace par `-`
(`/home/matteo_linux/projets` -> `-home-matteo-linux-projets`). Le traitement
des points n'est pas observable sur cette machine (aucun dossier concerne).
On ne devine donc pas : on genere les variantes d'encodage plausibles et on
**ne retient que celles qui existent sur le disque**.

### Le passage de frontiere, assume et declare

`readOnlySource` est enracine sur le dossier source et refuse lexicalement
d'en sortir. Or le magasin harnais n'est DANS la racine que si la source est
le HOME (cas Jarvis). Pour une source a `~/projets`, les 55 notes de Claudette
sont **hors racine**.

Decision : on les lit quand meme, mais sans affaiblir aucune barriere.

- Un **second accesseur lecture seule** est enracine sur le dossier de memoire
  harnais. Il n'a, comme le premier, aucune primitive d'ecriture.
- Le chemin est **derive** de la source, jamais fourni par l'appelant : pas de
  surface de traversee.
- Il est **declare dans le rapport d'import** avec sa provenance. Un import qui
  ramene des fichiers venus d'ailleurs et se tait serait une surprise ; c'est
  la meme regle que les liens symboliques suivis, deja signales a la copie.
- Il entre dans l'**empreinte d'immuabilite** : sinon la preuve serait creuse
  exactement la ou on vient d'elargir la lecture.

Alternative ecartee : elargir `readOnlySource`. Elle donnerait la meme valeur
en abimant la barriere la plus forte du module. Refus.

## Phase A : importer la memoire

1. `SUPPORT.supported` gagne `memory`. Fin de l'omission silencieuse.
2. `inventory()` detecte les deux magasins et les remonte dans `inv.memory`,
   chacun etiquete par sa provenance, avec son nombre de notes et la presence
   ou non d'un `MEMORY.md`. `found` les annonce.
3. La copie ecrit :
   - le magasin **harnais** dans `<agent>/memory/` (racine), parce que c'est
     celui dont la semantique est "injecte a chaque session" ;
   - le magasin **projet** dans `<agent>/memory/projet/`, sous-dossier
     etiquete. `diagnose.mjs` le voit (sa marche est recursive), l'index
     racine reste unique, et **aucun fichier n'en ecrase un autre**.
   - Quand un seul magasin existe, il va a la racine.
4. `SETUP_PATHS` gagne `.claude/memory`, et l'empreinte de la source integre
   le magasin harnais hors racine. La preuve "source intacte" couvre alors ce
   qu'on lit vraiment.
5. Le rapport dit ce qui a ete repris ET d'ou. En mode `reference`, rien n'est
   copie : la memoire reste celle de la source, et le rapport le dit.

## Phase B : rendre la memoire ACTIVE

`buildSessionOptions` recoit l'index et l'ajoute a `systemPrompt.append` :

- resolution du dossier : `<agentDir>/memory/`, sinon `<agentDir>/.claude/memory/`
  (ce second cas couvre le mode `reference`, ou le dossier de travail EST le
  setup d'origine) ;
- l'index injecte est `MEMORY.md`, pas les notes : c'est le mecanisme du
  harnais, et c'est ce qui garde le cout de contexte borne ;
- le bloc dit a l'agent ou sont les notes completes, pour qu'il puisse en
  ouvrir une ;
- au-dela d'un plafond de taille, la coupe est **annoncee dans le bloc**
  lui-meme. Une troncature muette ferait croire l'agent complet alors qu'il
  ne l'est pas ;
- index absent ou vide : aucun bloc, et un evenement le trace. On n'injecte
  pas une section vide qui aurait l'air d'une memoire.

Invariants a ne pas casser : `roster-bus`, le `CLAUDE.md` projet
(`settingSources: ["project"]`), le modele et l'effort restent inchanges.
La memoire s'AJOUTE a l'append existant, elle ne le remplace pas.

## Falsification exigee

Levier : `memoire-non-injectee` - l'index n'est pas ajoute au prompt systeme.

**Vecteur a sec** (pur, sans session) : `buildSessionOptions` sur un dossier
portant un `MEMORY.md` a jeton aleatoire. Le jeton doit etre dans l'append ;
sous sabotage, il doit en etre absent. Garde anti-preuve-degeneree : le
vecteur refuse de compter vert si le jeton est vide ou le fichier absent -
sinon il prouverait "rien n'est present dans rien".

**Vecteur e2e** (session SDK reelle, decor-gate) : c'est celui que l'ordre
exige, parce que le vecteur a sec prouve la presence d'une chaine, pas
l'usage par l'agent.

- La memoire importee contient une regle a **jeton aleatoire par run**, donc
  ni devinable, ni memorisable d'un run a l'autre.
- L'agent est interroge sur cette regle. Aucun outil de lecture ne lui est
  pre-autorise, et le delai d'approbation est reduit : la seule route vers le
  jeton est le prompt systeme. Sans cela, un run sabote pourrait retrouver le
  fichier en explorant son dossier, et le vecteur mesurerait l'exploration au
  lieu de l'injection.
- Sans sabotage : la reponse DOIT porter le jeton.
- Avec `memoire-non-injectee` : la reponse NE DOIT PAS le porter.
- Auth SDK absente : **NON MESURE**, jamais fondu dans le vert.

## Ce que cette livraison ne prouve pas

- Le **rappel contextuel** des `feedback_*` (le harnais remonte la note
  pertinente en cours de session) n'est PAS reproduit. Seul l'index est
  injecte. Un agent importe saura donc qu'une note existe et pourra l'ouvrir ;
  il ne la recevra pas spontanement au bon moment. A declarer tel quel, pas a
  laisser croire.
- L'encodage des chemins harnais comportant un point n'est pas verifie faute
  de cas sur cette machine ; la parade est de n'accepter que les chemins qui
  existent, pas de deviner.
