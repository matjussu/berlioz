#!/usr/bin/env bash
# CAPTURE la trame SSE RÉELLE de @playwright/mcp@0.0.80 (07/09) pour la fixture
# du test à sec du client HTTP (D2b). Bind 127.0.0.1 (D3 réseau). Sauve les corps
# bruts (event:/data:) tels quels.
set -u
PORT=9767
OUT=/tmp/claude-1000/-home-matteo-linux-projets/66043ea1-1053-4215-917b-33a41790e318/scratchpad/sse
mkdir -p "$OUT"

setsid npx -y @playwright/mcp@0.0.80 --extension --port "$PORT" --host 127.0.0.1 >/dev/null 2>/dev/null </dev/null &
PG=$!
sleep 9

# quel Host passe le check DNS-rebinding ?
HOST="localhost:$PORT"
code=$(curl -s -o /dev/null -w '%{http_code}' -m4 -H "Host: $HOST" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":0,"method":"ping"}' "http://127.0.0.1:$PORT/mcp")
if [ "$code" = "403" ]; then HOST="127.0.0.1:$PORT"; fi
echo "Host retenu : $HOST"

COMMON=(-s -m6 -H "Host: $HOST" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream')

echo "=== initialize (headers + body bruts) ==="
curl "${COMMON[@]}" -D "$OUT/initialize.headers" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"berlioz-poste","version":"0.1.0"}}}' \
  "http://127.0.0.1:$PORT/mcp" | tee "$OUT/initialize.body"
SID=$(grep -i '^mcp-session-id:' "$OUT/initialize.headers" | tr -d '\r' | awk '{print $2}')
echo; echo "Mcp-Session-Id: $SID"

echo "=== notifications/initialized (statut) ==="
curl "${COMMON[@]}" -o /dev/null -w 'status %{http_code}\n' -H "Mcp-Session-Id: $SID" \
  -d '{"jsonrpc":"2.0","method":"notifications/initialized"}' "http://127.0.0.1:$PORT/mcp"

echo "=== tools/list (body brut) ==="
curl "${COMMON[@]}" -H "Mcp-Session-Id: $SID" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' "http://127.0.0.1:$PORT/mcp" | tee "$OUT/tools-list.body"

echo; echo "=== tools/call browser_tabs list (body brut = erreur extension absente, utile G6) ==="
curl "${COMMON[@]}" -H "Mcp-Session-Id: $SID" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"browser_tabs","arguments":{"action":"list"}}}' \
  "http://127.0.0.1:$PORT/mcp" | tee "$OUT/tabs-noext.body"

echo; echo "=== fichiers capturés ==="
ls -la "$OUT"
echo "=== xxd tete initialize.body (voir le cadre event:/data:) ==="
head -c 200 "$OUT/initialize.body" | cat -A | head -5

kill -TERM -"$PG" 2>/dev/null; sleep 1; kill -KILL -"$PG" 2>/dev/null
echo "=== 9767 libéré ? ===" ; ss -ltn 2>/dev/null | grep ":$PORT " || echo "libre"
