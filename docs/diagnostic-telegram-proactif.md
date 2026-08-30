# Diagnostic + /propose-dev : livraison Telegram proactive du résultat d'une automatisation

Ordre : `2026-08-30-1846-claudette2-berlioz-fix-livraison-telegram-proactive`
Base : main `2fef5a9` (inclut #116 automatisations + #115 loopback). Branche `fix/berlioz-telegram-proactive`.
DIAGNOSTIC-FIRST : aucun code de fix écrit. Règle 13 : chaque affirmation cite fichier:ligne.

---

## 1. Symptôme (recette live Matteo)

Le cœur marche : automatisation -> l'agent reçoit la mission par le bus -> exécute -> résultat **dans la conversation de l'app** (chat.stream), le marqueur avance. MAIS le résultat n'atteint **pas** le Telegram de Matteo proactivement. Le repli "réponse directe" (agent qui répond à un message Telegram) fonctionne.

## 2. Diagnostic - où EXACTEMENT ça tombe

**Ce n'est pas un drop, c'est une absence d'émission.** Le résultat d'une mission n'est JAMAIS publié comme `channel-out`.

- Le dispatch d'une automatisation ne fait QUE poser un `order` : `dispatchAutomation` (supervisor.mjs) appelle `dispatcherOrdre(POSTE_SLUG, ...)` et rien d'autre - aucun `channel-out`.
- L'arrivée du résultat (`order-done`) ne fait QU'avancer le marqueur : hook `automationOnOrderDone` dans onPublish (supervisor.mjs, branche `envelope.type === "order-done"`) -> `onOrderDone` (rituals/automations.mjs) qui coche l'occurrence et pose `last_success_at`. **Grep mesuré : `rituals/automations.mjs` ne contient AUCUNE référence `channel-out` / `telegram` / `diffuse`** - le module n'émet rien vers un connecteur.
- `createAutomation` pose `destination: null` par défaut (rituals/automations.mjs) : contrairement aux rituels brief/digest (qui ont une `destination` et un `diffuse`), une automatisation-mission n'a pas de canal de sortie configuré.

**Pourquoi le repli "réponse directe" marche, lui.** Une réponse d'agent à un message de canal porte un `reply_to` qui pointe le `channel-in` d'origine ; `resoudreDestination` (supervisor.mjs:759-793) relit ce `channel-in` dans l'inbox persistée et en tire le `chat_id` (:772-791). Le routage est donc résolu. Un push PROACTIF n'a pas de `reply_to` : sans `chat_id` explicite ET sans `reply_to`, `resoudreDestination` refuse par conception (:775-780, « channel-out sans chat_id ni reply_to : destination inconnue »). C'est le garde lié - un push proactif DOIT porter un `chat_id` explicite.

**Le pattern proactif qui MARCHE existe déjà** (et prouve le chemin) : `pushApprovalToChannel` (supervisor.mjs:653-681) publie un `channel-out` avec `chat_id: conn.ownerChatId()` (le chat appairé), `reply_to` null implicite -> délivré, car `resoudreDestination:761` laisse passer un payload qui porte déjà son `chat_id`. `ownerChatId()` (telegram/connector.mjs:791-793) = premier chat appairé (l'approver = Matteo). `connectorForAgent(agent)` (supervisor.mjs:646-651) donne le connecteur lié à un agent. Le send bas-niveau est OK (`api.sendMessage`, telegram/api.mjs ; `pushApproval`, connector.mjs:807).

**Conclusion diagnostic** : il MANQUE l'émission d'un `channel-out` pour le résultat d'une automatisation. Tout le nécessaire existe et est éprouvé (connectorForAgent, ownerChatId, publishInternal, le pattern pushApprovalToChannel). Le résultat (le texte à pousser) est le `summary` de l'`order-done` (CONTRACT : `order-done | {order_id, summary, artifacts[]}`).

## 3. /propose-dev du fix

**Objectif** : sur l'arrivée du résultat d'une automatisation, pousser ce résultat au chat appairé de l'agent, proactivement.

### Approche A - push du summary d'order-done (RECOMMANDÉE)

Dans la branche `order-done` de onPublish (supervisor.mjs), là où `automationOnOrderDone` est déjà appelé : si cet `order-done` appartient à une occurrence d'automatisation (info que `onOrderDone` peut rendre), publier un `channel-out` vers `connectorForAgent(envelope.from)` avec `chat_id: conn.ownerChatId()`, `text: envelope.payload.summary`, `reply_to` null - EXACTEMENT le pattern `pushApprovalToChannel:653-681`.

- **Pour** : réutilise le chemin proactif prouvé ; scopé aux order-done d'automatisations (un order-done de peer normal ne pousse rien) ; le `summary` est l'artefact naturel de complétion ; le `channel-out` hérite persistance + redelivery du bus.
- **Tradeoffs / points à trancher** :
  1. Le `summary` d'order-done peut être BREF (résumé de l'agent, pas le résultat complet). Si Matteo veut le résultat entier (« le résumé des news »), il faut un capture plus riche (approche B). **Choix conception -> escalade Matteo.**
  2. Plusieurs agents sur une auto = plusieurs order-done = plusieurs messages Telegram (un par agent). Acceptable en V1 ; agrégation possible plus tard.
  3. Connecteur non lié à l'agent OU pas de chat appairé (`ownerChatId()===null`) -> pas de push, tracé (comme `pushApproval` connector.mjs:799-805), jamais un crash.

### Approche B - capture du tour complet de l'agent

Capturer la sortie complète du tour (patron `capturerTour`) et la pousser. Résultat riche mais lourd (capture synchrone en plus de l'order-done). À réserver si le `summary` ne suffit pas.

### Approche C - destination explicite par automatisation

Donner à l'automatisation une `destination {connector, chat}` (comme les rituels) et diffuser dessus. Plus de config, moins automatique que A (qui déduit le chat via ownerChatId). Utile si on veut cibler un chat autre que l'owner.

**Recommandation : A**, avec le texte poussé = `summary` (option d'enrichir d'un en-tête nommant l'automatisation). Escalade Matteo sur le seul point de conception : summary bref vs résultat complet.

## 4. Garantie règle 9 falsifiable

- **Levier** `automation-resultat-non-pousse` : la branche order-done saute le `channel-out` du résultat -> le résultat n'atteint jamais Telegram.
- **Vecteur** (E2E, connecteur telegram-mock + chat appairé) : automatisation -> agent complète (order-done avec summary) -> ASSERTE que le mock a envoyé le summary au `chat_id` appairé. Sous le levier -> rien envoyé -> rougit.
- **Repro headless du bug (= ce vecteur, RED sur le code actuel)** : sur main, cet E2E échoue déjà (aucun channel-out émis) - c'est la preuve runtime du diagnostic. Le fix le fait passer ; le levier le refait rougir.

## 5. Runbook re-test live (après fix + checkpoint)

1. App ouverte, un canal Telegram lié à l'agent cible (ex jarvis), le chat de Matteo appairé (approver).
2. Créer une automatisation « toutes les 15 minutes, résume les news tech » sur cet agent, l'activer (ou automation.run manuel).
3. À l'échéance (ou au run manuel) : l'agent exécute, et **le résumé arrive sur le Telegram de Matteo** (message proactif, pas une réponse), en plus de la conversation app.
4. Vérifier qu'aucun message parasite ne part si l'agent n'a pas de canal lié / pas de chat appairé (pas de crash, trace).

---

## Points de checkpoint (Jarvis + Matteo si conception)

1. Approche A validée (push du summary via ownerChatId, pattern pushApprovalToChannel) ?
2. **Conception (Matteo)** : pousser le `summary` d'order-done (bref) suffit-il, ou faut-il le résultat complet (approche B) ?
3. V1 = un message par agent (pas d'agrégation) : OK ?

*Diagnostic-first respecté. Aucun code de fix. En attente checkpoint Jarvis + arbitrage Matteo sur le point 2.*
