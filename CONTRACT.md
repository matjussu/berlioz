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
| `order` | `{order_id, title, context, deliverables[], constraints[], priority: low\|normal\|high\|urgent, deadline}` |
| `order-ack` | `{order_id}` |
| `order-blocked` | `{order_id, reason}` |
| `order-unblock` | `{order_id, resolution}` |
| `order-done` | `{order_id, summary, artifacts[]}` |
| `ping` / `pong` | `{}` (pong sous 30s, `reply_to` = id du ping) |
| `resume` | `{orders_active[], last_interactions[]}` |
| `info` | `{text}` |

`order_id` = `YYYY-MM-DD-HHMM-<to>-<slug>`.

## Garanties

- Ecriture `inbox.jsonl` AVANT notification (persist-then-notify).
- Curseur `bus/cursor.json` par agent.
- Redelivery post-restart (at-least-once).
- Consommateurs idempotents sur `id`.
- `order` sans ack sous 24h = alerte orchestrateur.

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
