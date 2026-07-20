# Roster - SPEC v0 (resume operationnel)

Source : ordre Jarvis 2026-07-20-0800-claudette-poc-agent-desk-scaffold.

## Architecture

Tauri 2 (Rust) + fenetres React/TS -> spawn 1 sidecar Node "agent-host"
(supervisor) -> le supervisor spawn 1 process enfant PAR agent (session
Agent SDK). Isolation crash, restart individuel. Le bus de coordination vit
DANS le supervisor (persist-then-notify, at-least-once, ack + curseur par
agent, redelivery apres restart). Tout l'etat agent = fichiers lisibles
(markdown/JSON) dans le workspace utilisateur. L'app est une vue sur des
fichiers. Compatibilite Obsidian par construction (markdown standard,
dossier ouvrable comme vault) sans dependance a Obsidian.

## Layout workspace

`~/AgentDesk/` (nom workspace a revoir) :

```
workspace.json
agents/<slug>/
  agent.json
  CLAUDE.md
  .claude/
  memory/
  bus/inbox.jsonl
  bus/outbox.jsonl
orders/
```

POC : JSON, pas de SQLite.

## IPC shell <-> supervisor

stdio JSON-lines. Familles :

- `agent.*` : start / stop / status / list
- `chat.*` : send / stream / history
- `bus.*` : publish / subscribe

POC minimal : agent.start / agent.status + chat.send / chat.stream.

Framing retenu (implementation) : requete `{id, method, params}`, reponse
`{id, ok, result|error}`, events pousses `{event, params}` (dont
`chat.stream` porteur des messages SDK et `agent.status`).

## Contraintes POC

- Auth : session Claude Code locale (abonnement). Aucune cle API en dur.
- Aucun code AGPL copie depuis opcode (inspiration architecture seulement).
- Bus de coordination : initialement mocke, PROMU implementation reelle par
  amendement Jarvis du 2026-07-20 (`sidecar/src/bus.mjs`, vecteurs V1-V4
  passants dans `sidecar/test-bus.mjs`).
- Claude-only jusqu'au MVP.

## Contrat bus

Voir CONTRACT.md a la racine du repo.
