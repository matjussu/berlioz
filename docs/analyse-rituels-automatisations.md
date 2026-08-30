# Analyse - Réglages > Rituels refondus en sous-système d'automatisations

Ordre : `2026-08-30-1126-claudette2-berlioz-reglages-rituels-automatisations`
Auteur : Claudette 2 (worktree `berlioz-rituels`, branche `feat/berlioz-rituels-refonte` off `ca38388`)
Statut : **ANALYSE - hard-gate**. Aucune ligne de code produite. Ce document est le livrable de checkpoint avant validation Matteo.

Règle 13 appliquée partout : chaque affirmation porteuse cite le fichier:ligne qui l'établit. Une affirmation non vérifiée est marquée « supposé » ou « à vérifier ».

---

## 0. Ce qui est superséded consciemment, dit à voix haute

Le moteur actuel documente, depuis avril, une décision : **« déclenchement manuel, pas de cron ; rien ne part tout seul »** (`sidecar/src/rituals/engine.mjs:3-15`). Cette décision n'est pas contredite en silence : ce chantier la **supersède explicitement pour un nouveau type d'objet** (l'automatisation programmée, demandée par Matteo, page repensée), tout en la **conservant comme défaut** (une automatisation reste INACTIVE tant que l'automatisme n'est pas demandé - voir §8). La règle « relire sa propre mémoire fait partie de la spécification » (`engine.mjs:11-13`) est ici respectée : je cite la décision que je dépasse, et je dis pourquoi.

Élément de contexte qui va dans le même sens : le backlog porte déjà l'item ouvert **« 2.6 Remplacer les hooks shell par des rituels - OUVERT. Berlioz n'exécute aucun hook »** (`BACKLOG.md:1673`). La direction « rituels -> automatisations » est donc un chantier déjà anticipé, pas une invention.

---

## 1. Scout détaillé de l'existant

### 1.1 Les trois briques nommées dans l'ordre

**`sidecar/src/rituals/engine.mjs`** - le moteur. Store `services/rituals/rituals.json` (`engine.mjs:39-58`). Un rituel = `{slug, libelle, kind: "brief"|"digest", at (HH:MM|null), project, destination:{connector,conversation_id}|null, actif, last_success_at, seen_order_ids[]}` (`engine.mjs:60-95`). Points durs déjà résolus, et qui sont le capital de ce lot :

- **`actif` jamais par omission** : un rituel programmé est INACTIF par défaut ; l'automatisme se demande, il ne s'obtient pas par oubli (`engine.mjs:80-88`). Levier de sabotage câblé : `rituel-actif-par-omission` (`engine.mjs:84`).
- **Rattrapage = UNE exécution, pas une rafale, mais son contenu couvre TOUTE la période manquée** : `missedOccurrences()` (`engine.mjs:105-124`) énumère les occurrences ratées, `runRitual` n'en joue qu'une (`engine.mjs:147-155`), et le digest est recalculé à l'instant présent donc rien n'est perdu (`engine.mjs:148-156`).
- **Le marqueur `last_success_at` n'avance QU'APRÈS diffusion réussie** (`engine.mjs:181-187`). Un rituel manqué qui avancerait le marqueur dans le vide ferait disparaître la période en silence - « la pire des combinaisons » (`engine.mjs:27-30`). Levier de sabotage : `ritual-advance-anyway` (`engine.mjs:181`).
- `dueRituals()` (`engine.mjs:205-219`) calcule les rituels dont l'heure est passée et qui n'ont pas réussi. **C'est une fonction de lecture pure : rien ne l'appelle sur un timer aujourd'hui** (voir §1.3).

**`sidecar/src/rituals/render.mjs`** - le gabarit **déterministe, zéro appel LLM** (`render.mjs:1-13`). Il produit exactement ce que les données contiennent, donc un test peut prouver qu'il n'a rien inventé - garantie perdue dès qu'on génère un résumé (`render.mjs:3-8`). Séparation stricte FAITS (vérifiables) / BILANS d'agents (points de vue) (`render.mjs:19-36`, en-têtes exposés `render.mjs:203-204`). Une section vide n'est pas affichée (`render.mjs:38-43`). Leviers : `ritual-meuble` (`render.mjs:101`), `ritual-melange` (`render.mjs:177`).

**`src/components/roster/RitualsPanel.tsx`** - l'UI actuelle. Un panneau modal (`RitualsPanel.tsx:167-169`) avec formulaire de création (slug/libellé/kind/projet/heure/destination) et liste. Parle au moteur par `agentHost.request("ritual.list"|"ritual.due"|"ritual.create"|"ritual.run", …)` (`RitualsPanel.tsx:79-158`). Le choix rapide/complet se fait au déclenchement, jamais en config (`RitualsPanel.tsx:355-385`).

### 1.2 Nature du rituel actuel vs. nature de l'automatisation demandée - LA différence structurante

| | Rituel actuel | Automatisation demandée |
|---|---|---|
| Ce que ça produit | un **rapport** (brief/digest) rendu **sans agent**, à partir de `buildDigest()` du tableau de bord | une **mission libre** en français, exécutée **PAR un ou plusieurs agents** qui font le travail |
| Rôle des agents | aucun (sauf mode « complet » : un bilan de 3 lignes demandé à chaque agent, `askBilan`) | **central** : ce sont eux qui exécutent |
| Source du contenu | déterministe (`render.mjs`) | l'agent (indéterministe par nature) |
| Objet le plus proche dans le code | `render.mjs` + `diffuse` (channel-out) | **`order.dispatch`** (donner une mission à un agent) |

Conclusion de scout : **l'automatisation « mission libre -> agents » n'est PAS une extension du pipeline de rendu ; c'est un dispatch d'ordre sur planning.** Le rituel brief/digest déterministe reste un cas particulier (un « kind » parmi d'autres), mais le cœur du nouveau système emprunte au dispatch, pas au rendu. Cela oriente tout le §2.

### 1.3 Le planificateur n'existe pas encore

Recherche `setInterval|dueRituals|scheduler|planificat` sur `supervisor.mjs` : le **seul** timer périodique est `dodoTimer = setInterval(dodoScan, IDLE_SCAN_MS)` (`supervisor.mjs:4926-4927`, `unref()`), qui endort les agents idle. `dueRituals` n'est exposé que comme verbe de lecture `ritual.due` (`supervisor.mjs:4390`). **Aucune boucle ne déclenche un rituel.** Le planificateur (§5) est donc à construire - confirme que « pas de cron » est bien l'état réel, pas une intention.

### 1.4 Le bus : la colonne vertébrale native de la coordination

`sidecar/src/bus.mjs` - bus de fichiers **persist-then-notify** (`bus.mjs:1-7`) : l'enveloppe est écrite dans l'`inbox.jsonl` du destinataire AVANT toute notification (`bus.publish`, `bus.mjs:177-194`). Propriétés mesurées et déjà éprouvées par les vecteurs du CONTRACT :

- **At-least-once + redélivrance post-restart** : un message non acké est redélivré à chaque (re)subscribe (`bus.mjs:196-207`, `deliverPending` `bus.mjs:275-289`). Survit à un redémarrage du moteur.
- **Dédup par id déterministe** (uuid5) : le retraitement d'un update après crash ne crée pas de doublon (`bus.mjs:76-92`).
- **Participants** : `agent` (process fork), `connector` (`tg:`/`dc:`), `service` (hub/poste) (`bus.mjs:106-113`).
- **Types** dont `order`, `channel-in`, `channel-out` (`bus.mjs:15-31`). `order` est **DISPATCH_ONLY** : il ne peut naître que d'une porte de domaine, jamais d'une publication brute (`bus.mjs:41-58`) - protection contre l'usurpation d'émetteur / la réécriture d'ordre.

### 1.5 Les TROIS canaux natifs qui atteignent une session d'agent (cœur du §2)

Tous convergent vers **un même primitif IPC** : `entry.child.send({type:"send"|"bus-in", …})`, où `entry.child` est la session forkée (SDK) de l'agent (`agent-child.mjs:1189-1202` : `{type:"send"}` -> `enqueueUserText`, `{type:"bus-in"}` -> `injectEnvelopes`).

1. **`chat.send`** (la saisie de l'app). RPC `chat.send` -> `chatSend(slug,text)` (`supervisor.mjs:3987`, `2888-2899`). Texte BRUT, pousse `{type:"send"}`, met l'agent en WORKING. **Exige un enfant vivant** (jette si STOPPED, `supervisor.mjs:2890`). Le stream revient à l'app en events `chat.stream`.

2. **Le bus** (`order` / `channel-in` / messages de pairs). `bus.publish` -> `injectInbound` -> `entry.child.send({type:"bus-in", envelopes})` (`supervisor.mjs:886-928`), avec enrobage `[BUS]` par `envelopesToUserContent` (`agent-input.mjs:34-90`). **Peut réveiller un agent arrêté** via `maybeDemarrerParPair` **mais seulement si la source est un agent (graphe) ou un connecteur (binding)** - **pas un service/poste** (`supervisor.mjs:809-852`, exclusion explicite ligne 817). Ack à la FIN du tour, pas à la poussée (`supervisor.mjs:892-904`), donc pas de perte sur reset avant traitement. C'est le chemin d'un vocal Telegram -> jarvis : le connecteur pose un `channel-in`, le `to` est TOUJOURS `this.agent` fixé au binding (`supervisor.mjs:813-816`, `telegram/connector.mjs:49-52,297-316`), STT en tâche de fond (`telegram/connector.mjs:96-106`, `stt.mjs`).

3. **`capturerTour` / `askBilan`** (round synchrone). `entry.child.send({type:"send", text})` + capture du texte streamé jusqu'au `result`, résolu en Promise avec timeout dur (`supervisor.mjs:3009-3038` askBilan, `3061-3082` capturerTour généralisé). **Exige un enfant vivant**, aucune persistance, aucun dédup. C'est le mécanisme du mode « complet » des rituels (`supervisor.mjs:4396-4409`) et des commandes Telegram natives (`supervisor.mjs:3046-3056`).

**Fait qui débloque le §2** : **tout** tour d'agent, quelle que soit son origine (chat.send, bus-in, capturerTour), est émis à l'app en `chat.stream` ET journalisé dans l'activité (`supervisor.mjs:1975-1997`). Donc « le résultat apparaît dans la conversation de l'app » est satisfait par **n'importe quel** chemin de livraison - ce n'est pas un critère de choix entre les approches.

### 1.6 La diffusion sortante existe déjà

Le `diffuse` des rituels publie un `channel-out` vers le connecteur, jamais un appel direct (`supervisor.mjs:4412-4435`) ; le connecteur (telegram/discord) l'envoie (`telegram/connector.mjs`, `discord/connector.mjs:340`). Payload `channel-out` : `{channel, chat_id, action:"message", text}` (`bus.mjs`/CONTRACT `CONTRACT.md:38`). **Réutilisable tel quel** pour pousser un résultat d'automatisation sur Telegram.

---

## 2. QUESTION CENTRALE (/propose-dev) : comment une automatisation déclenchée livre-t-elle NATIVEMENT sa mission aux agents ?

**Le problème.** À l'échéance, le planificateur doit remettre une **mission libre en français** à **un ou plusieurs agents** pour qu'ils l'exécutent, avec les garanties que le moteur a déjà bâties (pas de rafale, pas de perte, marqueur qui n'avance qu'au succès), et un résultat qui remonte sur Telegram + dans la conversation de l'app.

Le canal natif existant est celui du §1.5 : la session forkée de chaque agent, atteignable par bus (`bus-in`) ou par round direct (`send`). Trois approches, mesurées.

### Approche A - Dispatch d'`order` sur le bus (RECOMMANDÉE)

À l'échéance, pour chaque agent cible, le planificateur publie un **`order`** via la porte de domaine `dispatcherOrdre` (`supervisor.mjs:4000`, `order.dispatch`). La mission française devient le `title`/`context` de l'ordre ; l'émetteur est le poste (`POSTE_SLUG`, imposé par le transport, `dispatcherOrdre` ligne `from` forcé).

**Ce que ça réutilise (mesuré) :**
- Toute la machinerie de dispatch native : persistance, at-least-once, redélivrance post-restart (`bus.mjs:196-207`), enrobage `[BUS]` (`agent-input.mjs`).
- **La sémantique « donner une mission à un agent » existe déjà** : c'est exactement ce verbe (Jarvis -> Claudette passe par là). Aligné règle 13 : on construit sur du mesuré, pas du neuf.
- Le **cycle de vie order-ack / order-done** (`CONTRACT.md:29-33`) donne une **traçabilité gratuite** dans le tableau de bord : on voit qu'une auto a été acquittée, livrée, ou est restée sans accusé. Le marqueur « avance au succès » du moteur (`engine.mjs:181-187`) se mappe naturellement sur « order-done reçu ».
- Résultat : l'agent poste lui-même sur Telegram (jarvis le fait nativement via son outil `bus_publish` -> `channel-out`, affordance décrite `agent-input.mjs:79-86`) ET son tour stream dans l'app (`supervisor.mjs:1975-1976`). Les deux exigences de sortie sont couvertes sans code de relais neuf.

**Tradeoffs / points à trancher, honnêtes :**
1. **Réveil d'un agent arrêté.** `maybeDemarrerParPair` **n'éveille PAS** sur une source service/poste (`supervisor.mjs:817`). Un `order` planifié vers un agent STOPPED se persiste dans l'inbox mais **attend**. Trois issues possibles, à arbitrer : (a) le planificateur ne cible que les agents joignables (running/résumables) et, pour un agent arrêté, enregistre « manqué, sera rejoué à la réouverture » exactement comme le rattrapage existant ; (b) démarrer l'agent (le moteur est enfant foreground de l'app, donc app ouverte = démarrage bon marché) ; (c) autoriser le poste comme source d'éveil pour ce cas précis (touche `maybeDemarrerParPair`, à peser). **Ma préférence : (a)**, parce qu'elle réutilise le marqueur de rattrapage déjà prouvé et n'ouvre aucun nouveau droit d'éveil.
2. **Identité d'ordre / dédup.** `order_id` est déterministe sur `(to,title)` (`dispatcherOrdre`, `genererOrderId`) et « la dernière pose gagne » (`bus.mjs:47-53`). Deux déclenchements de la même auto vers le même agent auraient le même id et s'écraseraient. **Il faut folder l'horodatage d'occurrence dans l'`order_id`** (un tir = un ordre distinct) - ce qui est de toute façon souhaitable pour le rattrapage (une occurrence = un ordre traçable).
3. **Poids sémantique.** L'ordre porte un cycle complet (ack, blockers, dépendances). Pour une mission « résume les news », c'est peut-être plus lourd que nécessaire - mais c'est un surplus inerte, pas un coût. Si le tableau de bord se retrouve pollué par des dizaines d'ordres d'automatisation, bascule vers l'approche C.

### Approche B - Round synchrone `capturerTour` puis `channel-out`

À l'échéance, `capturerTour(entry, mission)` sur chaque agent vivant (`supervisor.mjs:3061-3082`), on capture le texte du tour, puis on le `diffuse` via `channel-out` (réutilise `supervisor.mjs:4412-4435`) + il stream déjà dans l'app.

**Pour :** on RÉCUPÈRE le résultat dans le moteur, donc diffusion Telegram déterministe (pas dépendante de ce que l'agent choisit de poster). Miroir exact du mode « complet » existant (`askBilan`).

**Contre (rédhibitoire pour les garanties du lot) :**
- **Exige l'agent vivant** ; aucun réveil, aucune persistance ; un crash du moteur en cours de tour **PERD la mission** (aucune redélivrance) - casse frontalement « pas de perte » que `engine.mjs:27-30` a bâti.
- **Aucun dédup** -> casse « pas de rafale » au rattrapage.
- Bloque un tour en synchrone avec timeout 120 s (`supervisor.mjs:3036,3080`) : une mission réelle avec outils web prend des minutes -> fragile.

**Verdict : rejetée comme mécanisme général.** Elle SURVIT pour le cas déterministe brief/digest (le `kind` « rapport ») où il n'y a **pas** de travail d'agent et où le résultat doit être capturé pour être diffusé - c'est-à-dire le pipeline actuel, conservé tel quel.

### Approche C - Nouveau type d'enveloppe `automation` sur le bus

Ajouter un type dédié (comme `channel-in`) au bus, dispatché par une porte de domaine, livrant la mission avec enrobage `[BUS]`, et **autorisant explicitement le planificateur comme source d'éveil légitime**.

**Pour :** durabilité/dédup/at-least-once du bus SANS surcharger la sémantique `order` (pas de faux order-ack pour une tâche autonome). Séparation propre « une auto n'est pas un ordre humain ». Éveil du planificateur accordé explicitement plutôt que détourné.

**Contre :** nouveau type = nouvelle surface = nouveaux vecteurs de falsification à réécrire, touche `CONTRACT.md` (vocabulaire partagé, donc coordination avec Claudette 1), et doit **re-mériter** toutes les garanties que `order` a déjà prouvées. Va contre l'éthos « ne réimplémente aucune agrégation » (`engine.mjs:17`).

### Recommandation

**Approche A pour la mission-libre-vers-agents** (transport = `order` sur bus, `order_id` incluant l'horodatage d'occurrence, réveil résolu par l'option 1 = marqueur de rattrapage), **+ Approche B conservée pour le kind déterministe brief/digest** (aucun agent, capture-et-diffuse comme aujourd'hui). Approche C tenue en réserve si le cycle order pollue le tableau de bord.

Ce choix maximise la réutilisation du prouvé (bus + dispatch + marqueur), donne la traçabilité gratuitement, couvre les deux sorties (Telegram + app) sans relais neuf, et le seul vrai point neuf à concevoir - le réveil d'un agent arrêté - se résout en réemployant le rattrapage que le moteur porte déjà. **Point de checkpoint dur pour Matteo : valider A, et trancher l'option de réveil (a/b/c).**

---

## 3. Modèle de données de l'automatisation

**Décision recommandée : garder le SPINE de scheduling du moteur (générique et prouvé) et généraliser le `kind`.** Concrètement, soit un nouveau store `services/automations/automations.json`, soit une extension de `rituals.json` avec un champ discriminant. Je penche pour un **nouveau store `automations.json`** (le mot « rituel » et son schéma portent la sémantique brief/digest ; mélanger les deux objets dans un fichier rendrait les tests de l'un sensibles à l'autre), avec le moteur de scheduling **factorisé** et partagé.

Schéma proposé d'une automatisation :

```
{
  slug,                       // id stable
  mission,                    // TEXTE LIBRE français (le QUOI), tel que saisi
  agents: [slug, ...],        // multi-select 1+ (JAMAIS extrait du texte, cf Matteo)
  schedule: {                 // le QUAND, extrait du texte par l'IA (§4)
    type: "interval" | "daily" | "weekly",
    every_minutes?,           // interval
    at?,                      // daily/weekly "HH:MM"
    days?: [0..6],            // weekly
  },
  interpretation: {           // instantané CONFIRMÉ (§4) : ce que l'IA a compris
    horaire_humain,           // "toutes les 30 minutes"
    mission_resumee,
    modele, mesure_a,         // provenance de l'interprétation (règle 13)
  },
  actif,                      // INACTIF par défaut, jamais par omission (§8)
  last_success_at,            // marqueur : n'avance qu'au succès (réutilise engine)
  next_run,                   // dérivé, jamais saisi (affichage)
  seen_order_ids?,            // pour le kind rapport (dédup contenu)
  destination?,              // {connector, conversation_id} pour la sortie Telegram
}
```

Note : `schedule.type` généralise l'actuel `at` (qui ne gère que le daily HH:MM, `engine.mjs:107`). `missedOccurrences` (`engine.mjs:105-124`) devra être étendu à `interval` - c'est le seul point du moteur de scheduling qui ne couvre pas encore le cas « toutes les 30 min ».

---

## 4. Interprétation du français + confirmation

**Où tourne l'IA.** Le sidecar peut faire un appel SDK **headless one-shot** sans consommer de session d'agent : pattern mesuré dans `capabilities.mjs:60-80` (`query()` avec un générateur qui ne yield qu'une fois puis se ferme via `interrupt()`). L'interprétation utilise ce pattern : on yield le texte libre une fois, on lit la réponse structurée, on ferme. **Zéro session d'agent consommée, zéro quota d'agent.** (Déjà utilisé aussi par `mcp/statut-connecteurs.mjs:56`, `baseline.mjs:103`.)

**Ce qui est extrait :** uniquement le `schedule` (le QUAND) depuis le texte. Le `mission` reste le texte libre. Les `agents` viennent du multi-select, **jamais du texte** (contrainte Matteo). Sortie attendue : JSON `{schedule, horaire_humain, mission_resumee}`.

**Étape de confirmation (obligatoire, bloquante).** Le flux : saisie -> `Valider` -> appel interprétation -> l'UI affiche « J'ai compris : **{horaire_humain}**, mission **{mission_resumee}**, agents **{liste}** » -> **`Confirmer`** -> création native. Tant que l'utilisateur n'a pas confirmé, **rien n'est écrit dans `automations.json`**.

**Fiabilité / falsifiabilité (règle 9, voir §8) :** si l'interprétation est ambiguë ou échoue (modèle indisponible, JSON non parsable), l'UI affiche « je ne SAIS pas lire cet horaire » et **n'offre pas** le bouton Confirmer - jamais un horaire inventé (même exigence que `capacitesEffort` qui rend `mesure:false` plutôt qu'une capacité inventée, `capabilities.mjs:85-95`). Le levier de sabotage falsifiera : « interprétation fausse -> confirmation quand même » doit rougir.

---

## 5. Planificateur : tick, rattrapage, marqueur

**Le tick.** Un `setInterval` dans le supervisor, **modelé sur `dodoTimer`** (`supervisor.mjs:4926-4927`, `unref()`), qui appelle une fonction `automationScan()` sœur de `dodoScan` (`supervisor.mjs`, def courte). À chaque tick : lire les autos actives dues (généralisation de `dueRituals`), pour chacune déclencher l'effet (dispatch d'order pour le kind mission, render+diffuse pour le kind rapport).

**App ouverte seulement - garantie STRUCTURELLE, pas un réglage.** Le moteur est l'enfant foreground managé de l'app (Lot 3, mergé `ca38388` ; mémoire `berlioz-launcher-wsl-wake-windows-side`). Un `setInterval` non-ref'd **meurt avec le process** ; le process meurt à la fermeture de l'app. Donc « pas de 24/7, autos actives app ouverte seulement » est obtenu **par construction**, aucune logique dédiée. C'est une garantie structurelle au sens règle 9 : elle tient par conception, non sabotable sans réécrire l'architecture de lancement - je le dirai comme tel dans les tests, avec le moyen alternatif de vérification (le tick n'a pas de handle qui survit au process).

**Rattrapage app fermée -> rejoue à la réouverture, 1 fois, pas de rafale.** Réutilise **intégralement** `missedOccurrences` + la règle du marqueur (`engine.mjs:105-124,181-187`) : au premier tick après réouverture, une auto dont l'heure est passée est due une fois ; le marqueur n'ayant pas bougé, le contenu couvre toute la période ; il n'avance qu'au succès de la livraison/diffusion. Rien à réinventer, seulement à généraliser à `interval`.

**Marqueur « avance après diffusion réussie ».** Pour le kind rapport : inchangé (`engine.mjs:181-187`). Pour le kind mission : le succès = **order-done reçu** (ou au minimum order-ack, à trancher), pas « order dispatché ». Un dispatch qui n'aboutit pas ne doit pas avancer le marqueur, sinon la mission de la période disparaît en silence - même invariant que le rituel.

---

## 6. Refonte visuelle (langage Berlioz, cohérent Canaux / Nouvel agent)

Deux zones, comme le design agréé :

- **CRÉER** : un champ texte libre large (le QUAND+QUOI en français), un multi-select d'agents (jetons/chips, 1+), un bouton `Valider`. Après validation, un **encart d'interprétation** (l'IA montre horaire + mission + agents) avec `Confirmer` / `Corriger`. Registre éditorial/imprimé déjà en place (`RitualsPanel.tsx` : titres `uppercase tracking-[0.14em]`, classes `rk-*`, `rk-prose`, bordures `rk-line`) - je réemploie ces tokens, pas de nouveau système.
- **GÉRER** : liste de TOUTES les autos - horaire lisible, mission, agents, bascule ON/OFF, `Modifier`, `Supprimer`, et indicateur dernière/prochaine exécution (`last_success_at` / `next_run` dérivé). Le badge « En retard » existe déjà (`RitualsPanel.tsx:336-340`), réutilisable pour « rattrapage en attente ».

Détail design à faire au lot UI (context7 + `frontend-specialist` + skills de style Berlioz). **Hors périmètre de cette analyse** : je ne dessine pas les écrans ici, je cadre.

---

## 7. Découpage en lots depuis `ca38388`

Chaque lot est falsifiable et livrable seul. Ordre proposé :

- **Lot R0 - Moteur de scheduling généralisé.** Extraire le spine (`missedOccurrences` + marqueur) en un module partagé ; ajouter `schedule.type` interval/daily/weekly ; store `automations.json` ; verbes RPC `automation.list|create|toggle|update|delete|due`. Tests + leviers de falsif (actif-par-omission, advance-anyway généralisés). **Aucune UI, aucun dispatch encore.**
- **Lot R1 - Interprétation français headless.** `query()` one-shot d'extraction du schedule ; verbe `automation.interpret` ; falsif « interprétation fausse -> pas de Confirmer ».
- **Lot R2 - Livraison mission (approche A).** Planificateur tick + dispatch d'`order` par agent avec `order_id` horodaté + résolution du réveil (option validée en checkpoint). Falsif : pas de rafale, pas de perte sur restart, réveil correct.
- **Lot R3 - Kind rapport conservé.** Rebrancher brief/digest (render + diffuse) comme un kind d'automatisation via le spine partagé (approche B). Non-régression des vecteurs rituels existants.
- **Lot R4 - UI refondue.** Zones CRÉER (texte libre + multi-agents + confirmation) et GÉRER (liste ON/OFF/modifier/supprimer + dernière/prochaine). Vérif via `/verify-web` (règle 8).

Croisements à signaler à Jarvis AVANT : `package.json` (si nouvelle dep - a priori aucune, le SDK est déjà là), `BACKLOG.md` (item 2.6), et `CONTRACT.md` **seulement si** on part sur l'approche C (nouveau type de bus). Tant qu'on reste sur A/B, `CONTRACT.md` n'est pas touché.

---

## 8. Garanties règle 9 - falsifiables

Chaque garantie s'accompagne d'un levier de sabotage explicite (variable d'env / drapeau, jamais une édition manuelle) qui doit faire ROUGIR un test. Le projet a déjà l'infra `sabotaged()` (`sidecar/src/sabotage.mjs`, utilisée partout dans engine/render/bus/supervisor).

| Garantie | Levier de falsification | Test qui doit rougir |
|---|---|---|
| Auto INACTIVE par défaut, jamais par omission | `automation-actif-par-omission` (jumeau de `rituel-actif-par-omission`, `engine.mjs:84`) | création sans demande explicite -> auto active |
| Rattrapage = 1 exécution, pas une rafale | `automation-advance-anyway` (jumeau `ritual-advance-anyway`, `engine.mjs:181`) + un levier « rejoue chaque occurrence » | app fermée 3 jours -> 3 dispatches au lieu d'1 |
| Pas de perte de période | levier « avance le marqueur au dispatch, pas au order-done » | mission perdue quand la livraison échoue |
| Interprétation fausse -> confirmation bloque | `automation-interpret-force` (renvoie un horaire arbitraire accepté sans confirmation) | horaire inventé créé sans Confirmer |
| App fermée -> aucune auto (structurel) | garantie **structurelle** : pas de levier, mais tests que le tick n'a aucun handle survivant au process, et vérif que la fermeture app tue le moteur (mémoire Lot 3) | - (garantie de conception, moyen alternatif documenté) |

Interdits rappelés (règle 9) : pas de forme dégénérée silencieuse (liste vide/compteur zéro qui « passe »), une preuve sur zéro élément doit échouer. Distinguer garantie structurelle (app-open-only) de garantie non-falsifiable.

---

## 9. Points à trancher au checkpoint (Matteo, via Jarvis)

1. **Approche A validée ?** (dispatch d'`order` sur bus comme canal de livraison de mission.)
2. **Réveil d'un agent arrêté** : option (a) rattrapage à la réouverture [ma préférence], (b) démarrer l'agent au tick, ou (c) autoriser le poste comme source d'éveil ?
3. **Marqueur de succès pour le kind mission** : order-done (strict, mais dépend de l'agent) ou order-ack (livraison confirmée, exécution non garantie) ?
4. **Store** : nouveau `automations.json` [ma préférence] ou extension de `rituals.json` ?
5. **Fréquence min du tick / granularité** : « toutes les 30 min » demande un tick ≤ cette granularité. Quel plancher ? (impact quota si des autos « complet » tirent souvent.)

---

*Fin de l'analyse. Aucun code écrit (hard-gate respecté). En attente du checkpoint Jarvis + validation Matteo avant le Lot R0.*
