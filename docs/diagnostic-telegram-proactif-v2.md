# Diagnostic v2 (sur le MOTEUR RÉEL) : livraison Telegram proactive du résultat

Ordre `2026-08-30-1846`. Re-test live RED (mesuré par Jarvis sur le moteur 162330). Ma v1 (#120) ne délivre pas en réel. DIAGNOSTIC-FIRST, aucun code de fix.

## 0. Ce que ma v1 a raté (honnêteté, règle 13)

Mon E2E de #120 a fait exactement l'erreur que le code met en garde. Le docstring de `resoudreDestination` (supervisor.mjs:782-788) dit noir sur blanc : « l'agent répond via bus_publish, type par défaut 'info', il ne produit JAMAIS un 'channel-out' [...] Un premier vecteur qui fabriquait un 'channel-out' à la main testait une forme que le vrai agent ne produit pas. » Mon test-child fabriquait un `order-done` avec le contenu dans le `summary` - une forme que le vrai agent ne produit pas. Le mock a donc validé mon hypothèse, pas le réel. **Le témoin doit reproduire ce que le vrai agent produit, pas ce que mon fix attend.**

## 1. Ce que la mesure de Jarvis établit (moteur réel)

- Les autos ont tourné (rituals.json last_success 20:46/20:57 UTC), order-dones reçus, marqueur avancé.
- Le CONTENU vit dans des `type:info` de l'AGENT dans tg-test1/bus/inbox.jsonl (« News tech, point de 21h57 : ... »). L'agent PRODUIT le résumé et le poste lui-même en `type:info`, reply_to:null.
- Ces `type:info` reply_to:null ne partent PAS (sent.jsonl : rien après 19:33 UTC).
- Aucun `channel-out action:message` (le format de mon fix #120) n'a été émis.

## 2. Cause racine (citée)

Le seul geste de sortie qu'un agent PEUT faire est `bus_publish` (type `info` par défaut, JAMAIS `channel-out` - supervisor.mjs:782-784, mesuré 21/07). Quand l'agent poste son résultat proactivement, c'est un `info`/message destiné au connecteur, **sans reply_to** (aucun message déclencheur) et **sans chat_id** (l'agent ne connaît pas les chat_id).

`deliverToConnector` (supervisor.mjs:834-869) applique `resoudreDestination` à TOUT message destiné à un connecteur, quel que soit son type (:838-841). `resoudreDestination` : `chat_id` présent -> passe (:761) ; sinon résout via reply_to (:772-791) ; **sinon REFUSE** (:775-780, « channel-out sans chat_id ni reply_to : destination inconnue »), par la règle dure « on ne DEVINE jamais » (:790-795).

Donc : **un post PROACTIF d'agent n'a aucun chemin de livraison.** Ce n'est pas mon fix qui manque, c'est que resoudreDestination refuse par conception tout ce qui n'a pas de reply_to résolvable. Mon fix #120 (push du summary d'order-done) visait le mauvais artefact (le contenu n'est pas dans le summary) ET n'a probablement pas émis (connectorForAgent(order-done.from) rend null si l'agent de l'auto n'est pas l'agent lié au connecteur -> return silencieux ; à confirmer par un event resultat-pousse/resultat-sans-chat côté moteur).

## 3. La tension de conception (pourquoi ce n'est PAS un simple bug)

La règle « on ne DEVINE jamais » (supervisor.mjs:790-795) est DÉLIBÉRÉE et a un vrai fondement : un agent suit plusieurs conversations sur le même canal ; router une RÉPONSE vers « la dernière vue » l'enverrait à la MAUVAISE personne - pire qu'un échec. Cette règle protège les RÉPONSES.

MAIS elle attrape aussi les posts PROACTIFS, qui n'ont pas d'origine conversationnelle. Un post proactif n'est une réponse à personne : la question « quelle conversation ? » ne se pose pas. Le destinataire naturel d'un résultat d'automatisation = le PROPRIÉTAIRE du canal (le chat appairé approver, `ownerChatId` - un destinataire UNIQUE et DÉFINI, pas une devinette parmi plusieurs).

## 4. /propose-dev revisité

**Objectif inchangé** : le contenu réel (le résumé que l'agent produit) arrive proactivement sur le Telegram de Matteo.

### Approche retenue - repli ownerChatId pour les posts PROACTIFS, sans toucher au routage des réponses

Dans `resoudreDestination`, quand il n'y a NI chat_id NI reply_to (donc un post proactif, pas une réponse), replier sur `connectors.get(slug)?.ownerChatId()` au lieu de refuser. Si ownerChatId est aussi null (aucun chat appairé), alors refuser (on ne peut rien inventer).

- Ce qui NE change PAS : un message AVEC reply_to reste résolu vers son origine (jamais vers l'owner) - la sécurité « bonne personne pour une réponse » est intacte.
- Ce qui change : un post SANS reply_to (proactif) obtient une destination définie (l'owner) au lieu d'être refusé.
- **SCOPE « autorisé » (précision Jarvis)** : le repli owner ne s'applique QU'À un proactif LÉGITIME pour ce connecteur, c.-à-d. `envelope.from === conn.agent` (l'agent lié au canal) OU `envelope.from === HUB_SLUG`. Un post proactif d'un agent TIERS vers un connecteur qui n'est pas le sien -> refusé (pas de repli owner). Ça empêche un agent quelconque de spammer l'owner via un canal qui n'est pas à lui.
- **Pourquoi ce n'est pas violer « on ne DEVINE jamais »** : ownerChatId n'est pas une devinette (« la dernière conversation vue », interdit :794), c'est le chat appairé unique du canal (connector.mjs:791-793). Le fondement de la règle (plusieurs conversations -> ambiguïté) ne s'applique qu'aux réponses, pas aux posts proactifs.
- **REVERT #120 (confirmé par FAIT 2)** : Jarvis mesure qu'AUCUN channel-out action:message n'a jamais été émis -> `pousserResultatAutomation` est mort (return early : connectorForAgent=null au moment de l'order-done, à tracer). Il vise de toute façon le mauvais artefact. Décision : **revert** (commit forward qui retire pousserResultatAutomation + le wire dans la branche order-done + le levier `automation-resultat-non-pousse` + son E2E fabriqué ; `onOrderDone.matched` retiré s'il n'a plus d'usage). Pas de garder-amputé : le code mort qui vise le mauvais artefact ne mérite pas de rester.

### Tradeoff / point de conception (Matteo)
Ce fix relâche une garantie de sécurité délibérée, SCOPÉE aux posts proactifs. Conséquence à valider : TOUT post proactif d'agent vers un connecteur (pas seulement les résultats d'auto) irait alors à l'owner. C'est cohérent (l'agent adresse le connecteur = il veut joindre l'owner), mais c'est un changement de sémantique du connecteur, pas seulement des automatisations. Matteo tranche : OK pour que « proactif vers connecteur -> owner » soit la règle générale ?

### Alternative (plus étroite, plus complexe)
Ne replier sur owner que pour les posts issus d'une automatisation. Mais resoudreDestination ne sait pas qu'un message vient d'une auto -> il faudrait marquer l'envelope. Plus de surface, gain de sûreté discutable (un post proactif d'agent hors-auto est tout aussi « destiné à l'owner »). Déconseillé.

## 5. Garantie règle 9 falsifiable - avec le VRAI geste d'agent

- Le témoin doit reproduire ce que le vrai agent produit : `bus_publish` type `info`, reply_to:null, texte = le contenu (PAS un order-done fabriqué). Le test-child poste un `info` au connecteur.
- Levier `routage-proactif-sans-owner` (ou réutiliser `routage-sans-resolution`) : désactive le repli ownerChatId -> le post proactif est refusé -> le vecteur rougit.
- E2E : auto -> agent poste son résultat en `info` reply_to:null -> le connecteur mock l'envoie à ownerChatId. C'est la forme RÉELLE, pas ma forme fabriquée de #120.
- Tests à réconcilier : `test-routage-reponse.mjs` (l'assertion « sans reply_to -> refusé » devient « sans reply_to -> owner si appairé, refusé sinon »).

## 6. 2 faits du moteur réel à confirmer (Jarvis)
1. Slug de l'agent qui a tourné l'auto (= order-done.from) vs conn.agent de tg-test1 : si différents, gap 1 (mon push n'a pas fired) = connectorForAgent ne matchait pas.
2. Un event `automation.resultat-pousse` / `resultat-sans-chat` a-t-il été écrit ? Aucun -> pousserResultatAutomation est retourné sur connectorForAgent=null.

## 7. Checkpoint
- Approche retenue (repli ownerChatId pour proactifs, réponses inchangées, revert #120) validée ?
- **Conception Matteo** : « proactif d'agent vers connecteur -> owner » comme règle générale du connecteur, OK ?

*Diagnostic-first. Aucun code de fix. HOLD jusqu'à checkpoint Jarvis + arbitrage Matteo sur la sémantique du connecteur.*
