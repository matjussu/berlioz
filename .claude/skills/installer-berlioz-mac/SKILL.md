---
name: installer-berlioz-mac
description: Installe Berlioz sur le Mac de Matteo (portage macOS v1, sans STT) depuis un clone du depot, puis fait la recette de premiere ouverture. A invoquer par une session Claude Code ouverte dans ~/projets/berlioz SUR LE MAC. Produit Berlioz.app, prouve que le moteur demarre, cree un agent de test et obtient une reponse dans le chat, prend des captures, et rend un rapport a Matteo (qui le relaie a Jarvis). Ne PAS utiliser sur Windows/WSL.
---

# Installer Berlioz sur macOS (v1, sans STT)

Tu es la session Claude Code cote MAC. Ton but : installer Berlioz depuis ce
clone, verifier que le moteur demarre, faire une recette minimale, et rendre un
rapport avec captures. Francais, sobre, aucun emoji ni tiret long.

Contexte tranche par Matteo (22/09/2026) : STT hors v1 ; le Mac est deja prepare
(Homebrew, Claude Code connecte, Xcode Command Line Tools) ; depot dans
`~/projets/berlioz`. L'app est NON signee (pas de compte Apple Developer) : la
quarantaine se retire.

## Ce qu'il ne faut PAS faire

- Aucun import depuis un autre poste (pas de `/import`, pas de copie d'agents).
- Aucun connecteur claude.ai attribue a un agent.
- Pas de STT (aucun binaire ni modele a telecharger).
- Ne PAS copier `~/AgentDesk` ni `~/.claude` d'une autre machine. L'instance est
  vierge : zero agent au depart, tu en crees UN de test.

## Etapes

### 1. Installer

Depuis `~/projets/berlioz` :

```bash
scripts/mac/installer.sh
```

Le script est idempotent et relancable. Il verifie les prerequis (un manquant
l'arrete avec un message clair), installe les outils de build absents via
Homebrew, construit `Berlioz.app`, l'installe dans `/Applications`, retire la
quarantaine, lance l'app et attend le demarrage du moteur. Tout est journalise
dans `~/berlioz-install-<date>.log`.

### 2. Lire le journal

Ouvre `~/berlioz-install-<date>.log`. Releve : les versions mesurees (Xcode CLT,
brew, git, gh, claude, node, pnpm, rust), les chemins produits (`.app`, `.dmg`),
et la ligne finale `OK` ou `KO`. Un `KO` nomme l'etape qui a echoue : reporte-la
telle quelle, ne devine pas.

Si le temoin de fin echoue mais que l'app est installee, rejoue-le seul :

```bash
scripts/mac/verifier.sh
```

Il dit ce qui manque (port 8790 non en ecoute, ou `supervisor.ready` absent du
journal `~/AgentDesk/logs/moteur-<date>.log`).

### 3. Recette de premiere ouverture

L'app doit etre ouverte (l'installeur l'a lancee). Verifie, dans cet ordre :

1. L'ecran de premiere ouverture (FirstLaunch) est visible.
2. Depuis "Nouvel agent", cree un agent de test (un nom quelconque, role libre,
   sans connecteur, sans outil coche). Valide.
3. Ouvre le chat de cet agent, envoie `bonjour`, et attends une reponse. Une
   reponse recue = le moteur, le pont et une vraie session tournent.

### 4. Captures

Prends une capture a chaque etape visible (macOS) :

```bash
screencapture -x ~/berlioz-recette-<etape>.png
```

Au minimum : FirstLaunch, l'ecran Nouvel agent, le chat avec la reponse recue.

### 5. Rapport (a Matteo, qui relaie a Jarvis)

Format fixe :

- **Versions mesurees** : Xcode CLT, brew, git, gh, claude (+ auth), node, pnpm, rust.
- **Chemins produits** : le `.app`, le `.dmg`, le chemin d'installation dans `/Applications`.
- **OK/KO par etape** : prerequis, build, installation, temoin moteur (port 8790 +
  supervisor.ready), recette (FirstLaunch, creation agent, reponse chat). Pour chaque
  KO, la raison exacte tiree du journal.
- **Captures jointes** : les fichiers `~/berlioz-recette-*.png`.

Envoie ce rapport et les captures a Matteo. Il les relaie a Jarvis.

## Regle 13

Ce skill et les scripts ont ete ecrits depuis WSL le 22/09/2026 : le build macOS,
`open`, `xattr`, `screencapture`, `lsof` et le format de `claude auth status` cote
macOS n'ont PAS ete mesures avant cette recette. Si l'un se comporte autrement que
decrit, dis-le dans le rapport : c'est une mesure, pas un ecart a cacher.
