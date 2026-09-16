# CONTRACT v0 - bus de coordination Roster

Source : ordre Jarvis 2026-07-20-0800 (section CONTRACT), amende le meme jour
(bus promu reel). Implementation : `sidecar/src/bus.mjs` (persist-then-notify,
curseur acked_ids par agent, redelivery au subscribe). Vecteurs V1-V4 :
`sidecar/test-bus.mjs` (4/4 PASS, V2 avec restart reel du supervisor).

## Enveloppe

```json
{
  "id": "uuid-v4",
  "ts": "ISO-8601-UTC-ms",
  "from": "slug",
  "to": "slug",
  "type": "...",
  "reply_to": "id|null",
  "payload": {}
}
```

- Pas de champ hors `payload`.
- `to: "*"` interdit pour `order`.

## Types

| type | payload |
|---|---|
| `order` | `{order_id, title, context, deliverables[], constraints[], priority: low\|normal\|high\|urgent, deadline, project?, depends_on?: [order_id], preuve_attendue?: [string]}` |
| `order-ack` | `{order_id}` |
| `order-blocked` | `{order_id, reason}` |
| `order-unblock` | `{order_id, resolution}` |
| `order-done` | `{order_id, summary, artifacts[], preuve_livree?: [string]}` |
| `verdict` | `{order_id, statut: vert\|rouge\|non-concluant, preuves[], note?}` (de detclau vers telead ; `reply_to` = id de l'order-done juge) |
| `ping` / `pong` | `{}` (pong sous 30s, `reply_to` = id du ping) |
| `resume` | `{orders_active[], last_interactions[]}` |
| `info` | `{text}` |
| `channel-in` | `{channel, channel_id, chat_id, conversation_id?, message_id, user, ts_channel, text, attachments[], reply_to_message_id}` |
| `channel-out` | `{channel, chat_id, text, files[], reply_to_message_id, action: message\|reaction\|edit, emoji, target_message_id}` |
| `approval-request` | `{approval_id, action_kind, title, command, cwd, risk, context, expires_at, scope_suggestion}` |
| `approval-response` | `{approval_id, decision: approved\|denied\|expired, by: ui\|telegram, scope: once\|session\|always, note}` |

`order_id` = `YYYY-MM-DD-HHMM-<to>-<slug>`.

### Dependance entre ordres : `depends_on` (v0.4)

`depends_on` est un tableau d'`order_id` OPTIONNEL sur le payload `order`. Il
nomme les ordres que celui-ci ATTEND - l'amont, jamais l'aval.

**Absent par defaut.** Aucun ordre existant ne devient invalide, et un
producteur qui ignore ce champ reste conforme. Un consommateur qui ne le lit
pas se comporte comme avant.

**Ce que le bus en calcule.** L'inverse : pour un ordre donne, combien d'ordres
l'attendent, transitivement. C'est ce chiffre qui permet de dire "trois ordres
a l'arret derriere celui-ci", et c'est le seul interet du champ - un lien
declare que personne ne remonte ne sert a rien.

**Regles, et elles portent toutes sur des cas qui se produiront :**

1. **Un ordre livre ne bloque plus.** Des qu'un ordre passe `done`, il sort de
   l'ensemble bloquant et ses dependants ne le comptent plus. Sans cette regle
   le compteur ne redescend jamais, et l'ecran annonce une file qui n'existe
   plus. Un ordre `blocked` bloque toujours : il n'est pas livre.
2. **La fermeture est TRANSITIVE.** Si C attend B qui attend A, debloquer A
   libere deux ordres, pas un. Un compte non transitif sous-estime toujours, et
   il sous-estime le plus quand la chaine est longue - c'est-a-dire quand
   l'information compte le plus.
3. **Les cycles sont NOMMES, jamais avales.** Rien n'empeche A d'attendre B qui
   attend A : c'est une erreur de dispatch, pas une donnee. Le calcul TERMINE
   (marquage des visites) et rend le cycle en clair. Un cycle silencieux se
   traduirait par un compteur faux ou par une boucle infinie, et les deux sont
   pires que l'aveu. Une auto-dependance (`A` dans le `depends_on` de `A`) est
   un cycle de longueur un, traite pareil.
4. **Un amont INCONNU du bus est nomme, et il bloque.** Si `depends_on` cite un
   `order_id` que le bus n'a jamais vu, on ne peut pas prouver qu'il est livre :
   il est donc compte comme bloquant, et signale comme inconnu. Le sens prudent
   est de surestimer le blocage, jamais de le taire - un ordre dont l'amont a ete
   perdu ne doit pas paraitre libre.
5. **Le lien est declare a l'emission, jamais deduit apres coup.** Deviner une
   dependance a partir de titres ou d'horodatages fabriquerait une donnee ; le
   champ existe pour que l'emetteur la dise.

**Ce que le bus expose en retour**, pour que l'interface n'ait rien a
recalculer : `depends_on` verbatim, le compte d'ordres a l'arret en aval, le
cycle s'il y en a un, et la liste des amonts inconnus.

### Preuve et verdict (v0.5)

Trois evenements figes, trois auteurs, chacun ecrit UNE fois. Aucun mecanisme de
mise a jour : un evenement du bus est immuable, et l'etat courant se DERIVE de la
chronologie - exactement comme `order-ack`/`order-blocked`/`order-unblock`.

- **`preuve_attendue?: [string]` sur `order`** : la preuve attendue de chaque
  critere de done, ecrite par l'emetteur a la creation. Chaque entree = un critere
  et sa preuve attendue.
- **`preuve_livree?: [string]` sur `order-done`** : la preuve effectivement
  produite, ecrite par le destinataire a la livraison.
- **Type `verdict`** : `{order_id, statut, preuves[], note?}`, emis par detclau
  vers telead. `statut` = `vert` (critere prouve) \| `rouge` (critere refute) \|
  `non-concluant` (detclau n'a pas obtenu de temoin positif - regle 9 : une
  conclusion negative exige un temoin positif, l'absence de preuve n'est pas un
  rouge). `preuves` = ce que detclau a mesure, une ligne par point.

**Absents par defaut, additifs.** Un `order` ou un `order-done` qui ne les porte
pas se comporte EXACTEMENT comme avant, et rien de ce qui est deja sur le bus ne
devient invalide. Meme regle et meme precedent que `depends_on` (v0.4) et
`project` (v0.2) : optionnel, jamais devine, jamais rendu obligatoire.

**Le verdict NOMME la livraison qu'il juge.** Il porte `reply_to` = id d'enveloppe
de l'`order-done` juge (`reply_to` existe deja sur toute enveloppe, donc aucune
surface neuve). Sans ce lien, une re-livraison posterieure au verdict ferait
afficher un vert sur une livraison qui a change. **Un verdict SANS `reply_to`
(cible absente) ne se rattache a aucune livraison : il n'est JAMAIS courant, il
est retenu marque `perime`, jamais un vert courant** (regle 9 : on ne devine pas
la cible d'un verdict qui ne la nomme pas). Le `from` du verdict reste impose par
le canal (anti-usurpation) : il porte toujours l'identite reelle de detclau.

**Ce que le bus en projette** (`ordersFromBus`) : les trois champs poses sur
l'ordre. Le verdict COURANT est le dernier par `ts` PARMI ceux dont la cible
(`reply_to`) est la DERNIERE livraison (`done_id`) ; un verdict depasse par une
re-livraison est marque `perime`. Un `verdict` pour un `order_id` inconnu du bus
est compte en `retour-orphelin`, jamais jete en silence (il se comporte comme un
retour : il reference un ordre sans le creer).

**Vecteurs** (section "Vecteurs de test") : `VERDICT-TYPE`, `PROJECTION-TROIS`,
`PROJECTION-PREUVE-LIVREE`, `VERDICT-ORPHELIN`, `VERDICT-PERIME`,
`VERDICT-SANS-CIBLE`, `PARTITION-CLOSE`, `RETROCOMPAT`, `WHITELIST-ORDRE`.

### Types canal (v0.1)

Un connecteur est un consommateur du bus comme un autre (curseur, ack,
idempotence). Son slug est un pseudo-slug `tg:<nom>`.

- **Id deterministe obligatoire en inbound** : `uuid5(namespace_roster,
  "telegram:<token_hash>:<update_id>")`. Un id aleatoire casserait le dedup
  au retraitement apres crash.
- **Ordre d'ecriture inbound** : publier sur le bus (persistance) PUIS
  avancer l'offset getUpdates. L'inverse est de l'at-most-once.
- **Outbound** : `sendMessage` n'est pas idempotent, la fenetre de
  duplication (crash entre envoi et ack) est incompressible. Elle est
  minimisee par une trace d'envoi persistee AVANT l'appel ; un renvoi est
  marque `possible_duplicate`. La promesse est "jamais perdu", pas "jamais
  duplique".
- **1 token = 1 poller** : verrou par `token_hash` dans le supervisor, plus
  un lock single-instance du workspace (`supervisor.lock`).

## Garanties

- Ecriture `inbox.jsonl` AVANT notification (persist-then-notify).
- Curseur `bus/cursor.json` par agent.
- Redelivery post-restart (at-least-once).
- Consommateurs idempotents sur `id`.
- `order` sans ack sous 24h = alerte orchestrateur.

## Routage par conversation (v0.3)

`channel-in.payload.conversation_id` est OPTIONNEL et porte l'unite de
conversation de la plateforme :
- **Discord** : id du salon ou du thread. C'est le modele idiomatique -
  un seul bot sur le serveur, un agent par salon (#veille -> Vera,
  #marketing -> CM).
- **Telegram** : egal a `chat_id`. Telegram n'a ni serveur ni salons, donc
  la conversation EST le chat. Le champ devient uniforme sans rien casser.

Resolution du destinataire, dans cet ordre et sans aucune devinette :
1. regle de salon declaree pour cette `conversation_id` ;
2. sinon, agent par defaut DECLARE du connecteur ;
3. sinon, "non classe" VISIBLE - le message est conserve, expose, et
   n'atteint aucun agent.

Un agent par defaut declare n'est PAS une devinette : c'est une intention
exprimee par l'utilisateur a la creation du connecteur. La devinette
interdite est de deduire un destinataire sans declaration, y compris "il
n'existe qu'un seul agent donc c'est celui-la".

Vecteur ETANCHEITE-SALON : un message d'une conversation sans regle ET
sans defaut declare n'atteint AUCUN agent, meme s'il n'en existe qu'un.

## Rattachement a un projet (v0.2)

`order.payload.project` est un champ OPTIONNEL portant le slug d'un projet.
Il est la SEULE source de rattachement d'un ordre a un projet.

Regle dure, et c'est une garantie testee : un ordre qui ne porte pas ce
champ n'appartient a AUCUN projet. Il apparait dans un espace "non classe"
visible, jamais dans un projet. Aucune heuristique de rattachement n'est
autorisee - ni par agent, ni par depot lie, ni par titre, ni par "il n'y a
qu'un seul projet donc c'est forcement celui-la". Deviner reviendrait a
afficher un etat de projet faux, ce qui est pire que de ne rien afficher :
la valeur de cette vue tient a ce qu'on puisse la croire.

Consequence assumee : les ordres emis avant la v0.2 n'ont pas ce champ et
tombent donc tous en "non classe". C'est le comportement voulu, pas une
regression a rattraper par une migration devinette.

Vecteur : ETANCHEITE (un ordre sans projet n'apparait dans aucun projet,
meme quand un seul projet existe), avec sa falsification.

## Participants du bus

Le bus ne connait pas d'agents, il connait des **participants**. Un
participant est tout ce qui peut emettre et recevoir sur le bus :

| kind | exemple de slug | dossier |
|---|---|---|
| `agent` | `main` | `agents/main/` |
| `connector` | `tg:jarvis` | `connectors/tg-jarvis/` |
| `service` | `hub` (approbation) | `services/hub/` |

Chaque participant declare son dossier racine a l'enregistrement ; le bus y
gere un sous-dossier `bus/` (inbox, outbox, cursor). Le bus n'a aucune
connaissance de la disposition du workspace, et un connecteur n'a plus
besoin d'un faux dossier d'agent. Les regles (validation, persist-then-notify,
curseur, redelivery) sont identiques pour les trois kinds.

## Types reserves au hub (A6)

`approval-request` et `approval-response` ne peuvent naitre QUE du publisher
interne du supervisor, appele en process par le hub. Trois barrieres :

1. l'enum du tool `bus_publish` ne les propose pas a l'agent ;
2. le supervisor rejette et TRACE toute enveloppe de ce type venue d'un
   canal IPC enfant (evenement `security.forged-approval`) ;
3. le meme refus s'applique au canal RPC (defense en profondeur).

Le `from` restant impose par l'identite du canal emetteur, un agent ne peut
de toute facon jamais porter `from: "hub"`. Vecteur A6.

## Decider a distance : lire n'est pas decider

Un chat appaire peut etre un GROUPE. Verifier le seul `chat_id` laisserait
n'importe quel membre approuver une action sensible a la place du
proprietaire. Une decision d'approbation exige donc DEUX conditions :

1. le CHAT est appaire (`allowlist.chats`) — droit de lire ;
2. l'UTILISATEUR (`callback_query.from.id`, ou `message.from.id` pour le
   fallback mot-cle) figure dans `allowlist.approvers` — droit de decider.

Le premier utilisateur appaire devient approbateur par defaut ; les autres
sont ajoutes explicitement. Si aucun approbateur n'est declare, personne ne
decide a distance (refus par defaut plutot qu'ouverture). Tout tap non
autorise est refuse, explique a son auteur via `answerCallbackQuery`, et
trace en incident (`security.unauthorized-decision`). Vecteurs P5 (chat non
appaire) et P7 (groupe appaire, membre non approbateur).

## Confirmation des actions a risque eleve

Un `risk: "high"` exige deux taps. L'etat intermediaire vit COTE CONNECTEUR,
jamais dans le `callback_data` : ce dernier est fabricable par le client, et
un tap "confirmer" forge sans premiere etape serait sinon accepte. Il est
refuse et trace. Le message de confirmation reaffiche la commande exacte et
l'identifiant de la demande : aucune approbation a risque eleve sur un
acquiescement ambigu.

## Gate d'approbation : hook PreToolUse (et NON canUseTool)

Mesure du 20/07 qui corrige la spec : `canUseTool` n'est pas un gate fiable.
Le SDK ne l'invoque pas lorsqu'une allow rule court-circuite la decision, et
une simple entree "bare" dans `allowedTools` (ou une regle des settings)
suffit a le faire — le SDK emet lui-meme l'avertissement
`CLAUDE_SDK_CAN_USE_TOOL_SHADOWED`. Constate en modes `default`, `dontAsk`
et `acceptEdits` : callback jamais appele, outil execute.

Le gate retenu est le hook **PreToolUse**, avec `permissionMode: "auto"`
(chantier auto-mode 2.4 du 24/07 ; `"default"` auparavant, decision Matteo
2026-08-21 de tout aligner sur `"auto"`) : appele pour chaque outil, il attend
une decision asynchrone et sait `allow` comme `deny`. Sous `"auto"`, la garde
catastrophe (elle-meme un hook PreToolUse, `mcp/garde-catastrophe.mjs`) rend
`deny` sur une commande manifestement destructrice, sinon `defer`.

Consequence : le hook etant appele pour TOUT outil, c'est lui qui honore la
liste des pre-autorises de l'agent (`allowed_tools`), plus les outils
d'infrastructure (`ToolSearch`, `TodoWrite`). `ToolSearch` est
indispensable : les tools MCP etant differes, un agent prive de ToolSearch
ne peut meme pas charger le schema de `bus_publish`.

## Attente et timeout de session

Le gate est bloquant : la session de l'agent demandeur est suspendue dans
le tool call. Le parallelisme est au niveau de l'equipe (les autres agents
continuent), jamais dans la session bloquee.

- Timeout de session (defaut 15 min) : au dela, `deny` propre avec raison,
  l'agent conclut son tour.
- La demande RESTE dans la file jusqu'a `expires_at` (defaut 24h). Une
  decision tardive est enregistree, tracee, et relayee si la session vit
  encore.
- Les timers d'expiration sont RECONSTRUITS depuis `expires_at` au
  demarrage du supervisor, sinon plus rien n'expire apres un restart.

## Livraison a un agent (garantie de reveil)

Decision Jarvis 2026-07-20, implementee dans le cablage agent<->bus. C'est
une garantie produit, pas un detail d'implementation : un agent Roster ne
reste jamais assis sur un message non lu en attendant qu'un humain le
reveille (defaut vecu avec claude-peers, ou un peer idle au prompt ignore
ses notifications).

- **Agent vivant et au repos** : l'enveloppe declenche un NOUVEAU TOUR de sa
  session (injection comme message utilisateur). Aucune action humaine
  requise.
- **Agent vivant et en plein tour** : l'enveloppe est mise en file et
  injectee a la FIN du tour en cours. Un tour actif n'est jamais interrompu.
  La file est ordonnee (FIFO) et videe un message par tour.
- **Agent arrete** : rien n'est injecte, l'enveloppe reste non ackee dans
  `inbox.jsonl` et est redelivree au demarrage suivant (l'agent se reveille
  avec ses messages en attente).
- **Ack transport a l'INJECTION** : le curseur avance quand le message entre
  dans la session, pas quand l'agent a fini de le traiter. Consequence
  assumee : une panne pendant le traitement ne rejoue pas le message (la
  session en garde la trace via son transcript). L'alternative (ack au
  traitement) rejouerait indefiniment un message qui fait crasher l'agent.

## Identite de l'emetteur (anti-usurpation)

Un agent ne choisit JAMAIS son champ `from`. Il publie via un outil
(`bus_publish`) dont la surface n'expose pas d'expediteur ; le supervisor
construit l'enveloppe avec `from` = identite du canal IPC enfant qui a porte
la demande. Aucun chemin de code du supervisor ne lit un `from` fourni par
un client. Vecteur C1.

## Vecteurs de test (les deux cotes doivent les passer)

- **V1 round-trip** : order main->dev (id `11111111-1111-4111-8111-111111111111`,
  order_id `2026-07-20-0800-dev-hello-poc`) -> present dans inbox dev avant
  notif ; dev emet order-ack puis order-done avec reply_to ; visibles dans
  inbox main.
- **V2 redelivery** : publier V1, tuer dev avant ack transport, restart ->
  redelivre 1 fois visible (dedup sur id si duplicat).
- **V3 rejet** : order avec `to:"*"` -> refus supervisor, erreur explicite,
  aucune ecriture inbox.
- **V4 pong** : ping main->dev -> pong `reply_to` correct sous 30s.
- **A1-A6 approbation** : nominal (approve once, execute, audite) ; refus
  sans relance sauvage ; scope `always` -> regle creee puis auto-approbation
  hors file mais tracee ; expiration + rappel ; crash de l'agent pendant
  l'attente puis reponse retrouvee au restart ; **A6** approbation forgee
  impossible (RPC refuse, enfant IPC rejete et trace, `from` ecrase).
- **C1 anti-usurpation** : un agent tente de publier en se faisant passer
  pour un autre (`from: "hub"`) -> l'enveloppe persistee porte son identite
  reelle. Couvre les deux surfaces : arguments de l'outil (l'agent ne peut
  pas les utiliser pour cela) et chemin de code du supervisor (aucune
  lecture d'un `from` client).
- **V5 sans depends_on** : un ordre sans le champ -> `depends_on` vide, aucun
  ordre compte en aval, aucun cycle, aucun amont inconnu. C'est le cas par
  defaut et il doit rester exactement le comportement d'avant v0.4.
- **V6 chaine de trois** : A <- B <- C (C attend B, B attend A). L'aval de A
  vaut DEUX (fermeture transitive), celui de B vaut UN, celui de C vaut ZERO.
  Un calcul non transitif rendrait un pour A : c'est la valeur que ce vecteur
  refuse.
- **V7 cycle** : A attend B, B attend A. Le calcul TERMINE, le cycle est rendu
  en clair sur les deux ordres, et aucun compteur n'est invente. Inclut
  l'auto-dependance (A attend A) comme cycle de longueur un.
- **V8 amont livre** : A <- B, puis A passe `done`. L'aval de A retombe a ZERO
  et B n'est plus compte comme bloque par A. Le meme vecteur couvre l'amont
  INCONNU : un `depends_on` citant un ordre jamais vu bloque et est nomme,
  parce qu'on ne peut pas prouver sa livraison.
