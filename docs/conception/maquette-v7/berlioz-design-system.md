# BERLIOZ — Design System
### Régie · console de supervision d'agents IA autonomes
Version 1.0 — issue de la maquette `berlioz-home.html` (V7, août 2026)

---

## 1. Philosophie

Berlioz est une **console industrielle**, pas un dashboard SaaS. Références : signalétique d'usine, Swiss brutalism, culture terminal/DevOps, pixel-art 8-bit.

Trois principes non négociables :

1. **Tricolore strict pour le chrome UI.** Toute l'interface (cartes, boutons, textes, bordures) n'utilise que 3 couleurs : orange sécurité, encre, papier. Aucun dégradé, aucune ombre floue, aucun arrondi.
2. **Le ciel est une fenêtre, pas un composant.** Seul le fond du tableau de bord (ciel pixelisé) a droit à la polychromie. La tension entre la fenêtre vivante et la console austère EST l'identité.
3. **Minimalisme fonctionnel.** Pas de légende, pas de label redondant, pas de chrome décoratif. Si un élément se comprend en le regardant vivre, on ne l'explique pas.

---

## 2. Couleurs

### 2.1 Palette UI (chrome — strict)
| Token | Valeur | Usage |
|---|---|---|
| `--paper` | `#ECECE8` | Fond général |
| `--paper-2` | `#F5F5F2` | Fond des cartes / zones surélevées |
| `--ink` | `#171614` | Texte, bordures, événements |
| `--orange` | `#FF4A00` | Accent unique : alertes, commits, actions, focus |
| `--line` | `#171614` | Bordures 1px |

### 2.2 Textures (remplacent les nuances)
```css
--hatch: repeating-linear-gradient(45deg, transparent 0 4px, rgba(23,22,20,.5) 4px 5px);
--hatch-orange: repeating-linear-gradient(45deg, transparent 0 4px, #FF4A00 4px 6px);
```
Les hachures servent de "gris" : jauges de quota, vignette album, zones neutres.

### 2.3 Mode sombre (inversion tricolore)
Même système, deux modes. `berlioz-theme.js` (chargé dans le `<head>` de chaque page, après le `<style>`) pose `data-theme="dark"` sur `<html>` avant le premier rendu et injecte l'interrupteur dans `.head-right`. Choix mémorisé (`localStorage berlioz.theme`), propagé aux onglets ouverts, raccourci `Alt+T`.

| Token | Clair | Sombre | Usage |
|---|---|---|---|
| `--paper` | `#ECECE8` | `#0C0B0A` | Fond général — plus sombre que le ciel de nuit |
| `--paper-2` | `#F5F5F2` | `#171614` | Cartes, header, zones surélevées |
| `--ink` | `#171614` | `#EDEBE4` | Texte, pleins, événements |
| `--orange` | `#FF4A00` | `#FF4A00` | Inchangé — l'accent ne se négocie pas |
| `--line` | `#171614` | `#423E37` | Filets 1px : jamais du blanc pur en sombre |
| `--ink-rgb` | `23,22,20` | `237,235,228` | Alimente les `rgba()` (hachures, filets estompés) |
| `--shadow` / `--shadow-rgb` | encre | `#000` / `0,0,0` | Ombres dures — l'ombre reste une ombre |

Règles d'inversion :
- Les filets 1px passent par `--line`, jamais par `--ink` : sinon la grille devient une cage blanche.
- Un plein d'encre reste un plein (onglet actif, bouton solide, tick de sismographe) : il devient clair et lisible. Exception : les **grandes** surfaces d'encre (blocs de code, rideau de chargement, damier des réglages) sont ramenées à une valeur sombre — on ne peint pas un pavé blanc dans une console de nuit.
- Le ciel n'est pas inversé : il suit l'heure réelle dans les deux modes.
- Les visuels générés (couvertures de projet, avatars, pochettes) sont des images, pas du chrome : intouchés.

### 2.4 Ciels (hors système — polychromie autorisée, bandes dures uniquement)
Le ciel change selon l'heure réelle, sans commande visible. Dégradés en **bandes franches** (logique pixel-art, jamais de fondu lisse).

| État | Heures | Bandes (haut → bas) | Nuages |
|---|---|---|---|
| `dawn` | 6h–9h | `#38306A → #6A4480 → #A85C7E → #E08266 → #F5B06A` | crème/mauve |
| `day` | 9h–18h | `#5D9AE0 → #9CC9F4` | blancs |
| `dusk` | 18h–21h | `#1A1030 → #4A1A40 → #8E2A34 → #D8542A → #FF8C3C` | abricot |
| `night` | 21h–6h | anthracite `#1D1D1B` + variations | gris + étoiles |

Variables associées par état : `--skyfg` (texte sur ciel), `--skycolon` (deux-points horloge, toujours orange), `--cardshadow` (ombre des cartes posées sur le ciel), `--clockshadow` (ombre pixel de l'horloge + fond des puces date/fuseau).

---

## 3. Typographie

| Rôle | Fonte | Usage |
|---|---|---|
| Display | **Archivo Black** | Logo, horloge géante, titres. Jamais en petit corps. |
| Tout le reste | **Space Mono** | Corps, labels, données, boutons. |

Règles :
- Labels : uppercase, `letter-spacing: .12em–.2em`, 9–13px, `font-weight: 700`.
- Chiffres : `font-variant-numeric: tabular-nums` partout.
- Horloge : `clamp(76px, 9vw, 148px)`, `line-height: .88`, ombre pixel dure `6px 6px 0 var(--clockshadow)`.

Import : `https://fonts.googleapis.com/css2?family=Archivo+Black&family=Space+Mono:wght@400;700`

---

## 4. Formes & profondeur

- **Zéro border-radius.** Tout est rectangulaire.
- **Ombres dures uniquement** : `box-shadow: 6px 6px 0 var(--cardshadow)` — décalage net, pas de flou. Idem pour le texte : `text-shadow: 6px 6px 0`, jamais de blur.
- Bordures : `1px solid var(--ink)` (ou `var(--line)`).
- Cartes : fond `--paper-2` (ou `--paper` sur le ciel), bordure ink, ombre dure.
- Petits éléments lisibles sur fond mouvant → **puce sombre translucide** (fond `var(--clockshadow)`, padding 4–6px / 10px), pas d'ombre portée.

---

## 5. Composants clés

### 5.1 Header (72px)
`[✳ BERLIOZ] [ACCUEIL ①][GRAPH][PLANNING][PROJETS][RÉGLAGES] ─── [▪ SOMBRE] [5H ▨▨ 68%] [SEMAINE ▨ 24%] [2 ACTIFS]`
- Rosace ✳ (5 branches, réf. traité de direction d'orchestre de Berlioz 1855) sur pastille orange.
- Onglet actif : fond ink, texte paper, badge orange pour les notifications.
- Jauges de quota : barres hachurées `--hatch` dans un cadre ink, pourcentage mono à droite.
- Interrupteur de thème : première cellule de `.head-right`. Carré 10px rempli en `--ink` (aperçu du mode visé) + label du mode visé (`SOMBRE` / `CLAIR`). Hover = plein d'encre, comme un bouton.

### 5.2 Avatars d'agents
Grille 4×4 de pixels générés de façon **déterministe** depuis le nom de l'agent (mix ink / orange / vides). Chaque agent a une empreinte visuelle unique et reproductible. Taille 40–44px, bordure ink.

### 5.3 Bandeau d'accord (approval)
Position : **charnière entre le tableau de bord et la section agents**. Liseré orange vertical à gauche, avatar, label `[ ACCORD REQUIS ] — NOM` en orange, message en grand, métadonnées en mono dim, boutons `AUTORISER` (solid) + `DÉTAIL` (outline).

### 5.4 Boutons
- Outline : bordure ink, fond transparent, hover = fond ink texte paper.
- Solid : fond ink texte paper, hover = fond orange.
- Focus visible : `outline: 2px solid var(--orange); outline-offset: 2px`.

### 5.5 Planning (carte "Aujourd'hui")
Événements d'abord (heure en mono 10px, passés barrés + estompés, tag de lieu à droite), puis `NOTES · n` (checkboxes carrées), puis lien fantôme `+ NOUVELLE TÂCHE` qui déplie un composeur inline (champ souligné sans cadre, Échap referme).

---

## 6. Le sismographe (langage de signal des agents)

**C'est le composant signature du produit.** Chaque agent = une ligne de vie horizontale (les 10 dernières minutes).

### Vocabulaire
| Signe | Sens |
|---|---|
| Tick vers le **haut** (ink, 13px) | l'agent **écrit** (produit) |
| Tick vers le **bas** (ink, 13px) | l'agent **lit** (absorbe) |
| **Barre orange large** traversante (7×30px) | **commit** (jalon) |
| **Ondulation au bout droit** (~2 vagues, 95px max) | agent **actif** — la ligne vibre au présent |
| Ligne **plate + pulsation orange** qui se propage depuis la droite (période ~2.6s) | agent **en attente** d'accord |
| Ligne en **tirets + carré creux** en bout (prise débranchée), rangée estompée 50%, avatar en gris | agent **à l'arrêt** |

### Anatomie
- Axe : 2px, `rgba(23,22,20,.55)`, **carré pixel 5×5 à l'origine** (gauche).
- Graduations : 11 ticks verticaux fins (tous les 10%).
- L'onde : sinusoïde SVG en `background-image` répétée (48px de période), défilement `background-position` 1s linear infinite, masquée pour n'exister que sur les ~95 derniers px. L'axe droit s'estompe sous l'onde (masque inverse). Vitesse variable par agent (`animation-duration`) : rapide = travail intense, lent = veille.
- Format de données : `data-ev="POStype[largeur];…"` où pos = %, type = `u`(écrit)/`r`(lit)/`c`(commit), largeur optionnelle. Ex : `"2r2;5u3;24c"`. Plus `data-tracer="live|wait"` et `data-speed`.

### Règles
- **Aucune légende affichée.** Le système se comprend en le regardant vivre.
- Pas de mot "actif" dans les métriques (on écrit `4 min 30`, pas `4 min 30 actif`).
- Colonne de droite : jetons consommés en gras + durée/état en dim.

---

## 7. Animation

- **Fonctionnelle uniquement**, jamais décorative. Chaque mouvement porte une information d'état.
- Parallaxe du ciel : 2 couches de nuages, dérive très lente (90s / 140s).
- Transitions d'état du ciel : `transition: .6s` sur les couleurs.
- `prefers-reduced-motion: reduce` → toutes les animations coupées, états figés lisibles (pulsation fixée à droite, onde immobile).

---

## 8. Grille & responsive

- Cadre : `max-width` pleine largeur avec bordures verticales ink, sections séparées par des filets 1px.
- Section agents : `grid-template-columns: 260px 1fr 130px` (identité / sismographe / coût).
- Breakpoints : 1100px (colonnes réduites), 720px (empilement, header wrap, nav scrollable, une colonne).
- **Pas de bottom bar / footer.**

---

## 9. Ton rédactionnel

- Français. Sobre, technique, sans emphase. `[ ACCORD REQUIS ]`, `ATTEND VOTRE ACCORD`, `À L'ARRÊT`, `EN LECTURE`.
- Métadonnées séparées par `·` (point médian).
- Jamais de point d'exclamation dans l'UI.

---

## 10. État du fichier & chantiers

`berlioz-home.html` = maquette autonome (HTML + CSS + JS inline, Google Fonts en seule dépendance).

Fait : header, ciel 4 états auto, horloge live, planning + composeur, emails + lecteur Deezer, bandeau d'accord (clic AUTORISER → Claudette passe d'attente à active), 4 sismographes animés, responsive, a11y de base.

À construire :
1. **Page Détail d'un agent** (clic sur une ligne) : logs, fichiers touchés, historique commits, contrôles pause/stop — prochaine étape recommandée.
2. Pages Graph, Planning, Projets, Réglages.
3. Données réelles : WebSocket depuis les hooks Claude Code.
4. Mode compact (ciel réduit à une barre fine) + packaging desktop **Tauri**.

Agents de la flotte : **JARVIS** (orchestration, main), **CLAUDETTE** (backend), **FRONTIA** (frontend), **VIGIE** (veille et arbitrage).
