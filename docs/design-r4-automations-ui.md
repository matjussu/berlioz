# R4 - Design de l'UI Automatisations (DESIGN-FIRST, à valider avant code)

Chantier Rituels -> automatisations. Dernier lot. Refonte visuelle de la page, langage Berlioz imprimé/editorial, cohérent avec Canaux (`ChannelsPanel.tsx`) et Nouvel agent.

Backend déjà livré et prouvé (R0-R2) : verbes `automation.list|create|toggle|update|delete|due|interpret|run`, marqueur order-done, réveil Opt2, tick, interprétation français. Ce lot est **UI + un petit ajout backend** (champ dérivé `prochaine`).

Hard-gate : Jarvis valide ce design AVANT toute ligne de JSX.

---

## 1. Langage visuel repris tel quel (de ChannelsPanel)

- Coquille modale : `absolute inset-0 z-20 flex items-center justify-center bg-rk-voile p-8` ; panneau `border border-rk-line bg-rk-panel w-[600px] flex-col overflow-hidden`.
- En-tête : `border-b border-rk-line px-6 py-4`, titre `text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright`, fermeture `×`.
- Corps : `flex flex-col gap-6 overflow-y-auto px-6 py-5`.
- En-têtes de section : `text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong`.
- Prose : `rk-prose`. Champs : `rk-champ`. Boutons : `rk-btn` (primaire), `rk-btn-3` (petit/secondaire).
- Sous-bloc encadré (confirmation) : `border border-rk-line-soft px-3.5 py-3` — le patron exact du bloc "Confirmez dans Telegram" de Canaux.
- Honnêteté d'état : `text-[12.5px] text-rk-ghost` "État non lu" tant que le moteur n'a pas répondu ; erreur `text-rk-accent-txt`. **Ce qui n'est pas mesuré ne s'affiche pas** (null, jamais liste vide rassurante).

---

## 2. Structure de la page (nouveau composant `AutomationsPanel.tsx`)

Titre : **Automatisations**. Ouvert depuis l'entrée où vivait "Rituels" dans Réglages (label à trancher : "Automatisations" recommandé ; Matteo peut préférer garder "Rituels").

Deux zones, dans l'ordre, plus un accès au rapport.

### Zone CRÉER (missions uniquement)

```
NOUVELLE AUTOMATISATION
  Décris en français QUAND et QUOI. Ex : « toutes les 30 minutes, résume les news tech ».
  [ textarea libre, pleine largeur, 2-3 lignes ]                         <- le QUAND+QUOI
  Agents          [ jarvis ✕ ] [ claudette ✕ ] [ + ajouter ▾ ]           <- multi-select chips, 1+
  [ Interpréter ]                                                        <- appelle automation.interpret
```

Après `Interpréter` -> sous-bloc de CONFIRMATION (patron Canaux), qui montre l'interprétation :

```
  ┌ CE QUE J'AI COMPRIS ──────────────────────────────┐
  │  Horaire : toutes les 30 minutes                   │   <- interpretation.horaire_humain
  │  Mission : résume les news tech                    │   <- interpretation.mission (texte libre)
  │  Agents  : jarvis, claudette                       │   <- interpretation.agents (multi-select)
  │  [ Confirmer et créer ]   [ Corriger ]             │
  └────────────────────────────────────────────────────┘
```

- `Confirmer et créer` -> `automation.create` avec l'interprétation. **RIEN n'est créé avant ce clic** (la confirmation est bloquante par construction, déjà prouvé I1).
- `Corriger` -> ferme le bloc, revient au texte éditable.
- Si `automation.interpret` rend `ok:false` (horaire illisible) : on affiche la **raison** (`text-rk-ghost`) et **PAS de bouton Confirmer** — la confirmation ne s'offre pas (prouvé I2). Message type : « Je n'ai pas compris l'horaire : {raison}. Reformule le QUAND. »
- États : `Interpréter` désactivé si texte vide ou 0 agent. Pendant l'appel LLM : bouton `…` + texte "j'interprète…". Le slug de l'automatisation est dérivé du texte/mission (ou demandé ? -> voir §5 Q1).

### Zone GÉRER (liste des automatisations)

```
AUTOMATISATIONS EXISTANTES
  ┌────────────────────────────────────────────────────────────┐
  │ résume les news tech                          [ ON ●─ ]     │  <- mission + toggle actif (automation.toggle)
  │ toutes les 30 min · jarvis, claudette                       │  <- horaire humain + agents
  │ Dernière : 14:30 · Prochaine : 15:00       éditer  suppr.   │  <- last_success_at + prochaine (dérivé)
  └────────────────────────────────────────────────────────────┘
  (répété par automatisation)
```

- Chaque ligne : mission (titre `text-rk-bright`), horaire humain + agents (`text-rk-dim`), dernière/prochaine exécution, toggle ON/OFF, `éditer`, `supprimer`.
- Toggle ON/OFF = `automation.toggle`. INACTIVE affichée clairement (« éteinte », l'automatisme se demande).
- `éditer` -> édition inline (mission, agents, horaire re-interprété si le texte change) = `automation.update`. Réutilise le bloc de confirmation si l'horaire est modifié.
- `supprimer` -> `automation.delete` (confirmation légère inline « supprimer ? oui/non »).
- `Dernière` = `last_success_at` (déjà dans la donnée). `Prochaine` = **champ dérivé à ajouter** (voir §4).
- Empty : "Aucune automatisation pour l'instant." (`text-rk-ghost`). Null (non lu) : "État non lu."
- Indicateur "en retard" : optionnel (le tick déclenche tout seul quand actif) — je propose de NE PAS mettre de badge "en retard" (il n'a plus de sens fort avec le tick), mais d'afficher "occurrence en cours…" quand `en_vol` non vide (une mission dispatchée attend son order-done).

### Accès au RAPPORT (brief/digest) — préservé, séparé

Voir §3. Un lien discret en pied de panneau, pas une fusion.

---

## 3. Où vit brief/digest (arbitrage Jarvis : garde SA surface, PAS fondu)

**Recommandation : Option B - surface existante INTOUCHÉE, accès par un lien séparé.**

- `RitualsPanel.tsx` (brief/digest) reste **inchangé** (R1-R8 verts, zéro régression). C'est la surface "Rapports de projet".
- Le nouveau `AutomationsPanel` porte un lien discret en pied : « Rapports de projet (brief/digest) → » qui ouvre `RitualsPanel` (surface distincte). Réglages garde donc deux entrées, ou l'Automations panel sert de porte vers les deux.
- Pourquoi B : mission (dispatch libre aux agents) et rapport (rendu déterministe sans agent) sont deux concepts distincts (Jarvis). Les séparer physiquement = zéro risque sur le brief/digest prouvé, et une UI mission propre.

**Alternative A** (si Matteo préfère tout au même endroit visuellement) : une seule modale "Automatisations" avec, tout en bas, une section clairement démarquée « Rapports de projet » qui embarque le contenu de RitualsPanel. Coût : extraire le contenu interne de RitualsPanel en sous-composant (refacto, risque léger de régression). Je déconseille pour ce dernier lot, mais c'est jouable si tu préfères.

---

## 4. Petit ajout backend (additif, testable)

Le seul manque pour l'UI : l'indicateur **Prochaine exécution**. `prochaineOccurrence(schedule, last_success_at, maintenant)` existe déjà dans `schedule.mjs` (pur). Deux options :
- (recommandé) enrichir `automation.list` pour que chaque automatisation rende un champ dérivé `prochaine` (calculé côté moteur, source unique). Additif, un test unitaire "list rend prochaine cohérente avec le schedule".
- ou un verbe `automation.next` dédié. Plus lourd, je déconseille.

Aucun autre backend. Pas de nouveau levier de falsification pour l'UI (le visuel se recette, il ne se prouve pas headless).

---

## 5. Questions à trancher avant code

1. **Slug de l'automatisation** : dérivé automatiquement du texte/mission (ex : slugify des 40 premiers chars, comme genererOrderId) — OU champ visible ? Je recommande **dérivé** (l'utilisateur écrit une mission, pas un slug ; cohérent avec le "texte libre"). Le slug reste unique (createAutomation refuse un doublon -> on suffixe si collision).
2. **Placement brief/digest** : Option B (surface intouchée + lien) [recommandé] ou A (section embarquée) ?
3. **Label de l'entrée Réglages** : "Automatisations" [recommandé] ou garder "Rituels" ?
4. **`prochaine`** : enrichir `automation.list` [recommandé] ou verbe dédié ?

---

## 6. Vérification (recette)

- Jarvis (à sa main) : structure/tsc/build, cohérence tokens, scope additif, non-régression RitualsPanel intact, le petit ajout `prochaine` testé unitairement.
- Le RENDU visuel ne se prouve pas headless (WSL tue les suites navigateur) -> **recette live avec Matteo** : ouvrir la page, créer une automatisation en français, voir l'étape de confirmation, gérer (ON/OFF, éditer, supprimer), vérifier dernière/prochaine. Cette recette clôt le chantier.

---

*Design-first. Aucune ligne de JSX écrite. En attente de la validation Jarvis + des 4 arbitrages.*
