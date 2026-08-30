# Runbook - Lot 3.2 : re-test live du bind loopback (Option A)

Statut : PRET A BATCHER (session PC Matteo). Fait suite a la preuve 3.2 du 30/08
(forwarding IPv4 prouve, finding IPv6/IPv4) et a l'implementation Option A.

## Ce que ce lot a change (Option A, accord de famille IPv4)

- App : `agentHost.ts` `BRIDGE_URL` = `ws://127.0.0.1:${PORT}` (via
  `VITE_BRIDGE_HOST` defaut `PONT_LOOPBACK_HOST` = `127.0.0.1`), au lieu de
  `ws://localhost` (qui resolvait `::1` sous Windows).
- Moteur : `dev-bridge.mjs` bind par defaut `PONT_LOOPBACK_HOST` (127.0.0.1)
  au lieu de `*` (toutes interfaces). Loopback-seul -> RPC superviseur plus
  expose au reseau WSL. Source UNIQUE partagee (transport-ws.mjs) -> l'accord
  de famille tient par construction.
- Les deux bouts en IPv4 explicite : deterministe, sur le seul forwarding
  prouve live (127.0.0.1).

## Deja prouve headless (ca38388 + ce lot)

- `sidecar/test-bind-family.mjs` (dans test:sec + test:family) : POSITIVE (l'app
  joint le bind 127.0.0.1), FALSIFICATION regle 9 (bind ::1 = mauvaise famille ->
  l'app RATE avec ECONNREFUSED, temoin serveur vivant), predicat cale sur le reel.
- `tsc --noEmit` 0, `vite build` 0.
- Non-reg pont : `test-pont-ready-rejoue.mjs`, `test-pont-reel.mjs` verts (le
  client ws Node sur `localhost` retombe en IPv4 -> joint le bind 127.0.0.1 ;
  c'est WebView2/Windows qui ne retombait PAS, d'ou le fix cote app).

## Ce que le live doit prouver (EN ATTENTE session PC)

1. L'app buildee avec l'Option A (ws://127.0.0.1) CONNECTE bien le moteur
   foreground qui bind 127.0.0.1 (le chemin corrige), et l'ecran peuple.
2. Non-regression STT : une note vocale se transcrit toujours au front sur ce
   bind loopback.

## Etapes (session PC Matteo, coord Jarvis)

Pre-requis : moteur DOWN + port 8790 libre (corrobore Jarvis). Ressources STT
presentes (src-tauri/stt-resources).

P1 [WIN Matteo] rebuild chemin B avec l'Option A :
   `VITE_BERLIOZ_TRANSPORT=ws pnpm build` puis `VITE_BERLIOZ_TRANSPORT=ws pnpm tauri build`
   (cote Windows, toolchain MSVC ; PAS de VITE_BRIDGE_HOST -> defaut 127.0.0.1).
P2 [WIN] lancer le .exe. L'app reveille WSL + spawn le moteur foreground.
E1 [WSL, Jarvis/Claudette] corroborer `ss -ltnp | grep 8790` = `127.0.0.1:8790`
   (PAS `*`, PAS `::`) -> le moteur bind bien loopback IPv4.
E2 [OBS] l'app passe "moteur pas pret" -> peuple les agents = **l'app connecte
   le bind 127.0.0.1** (le finding est corrige : plus de fige sur ::1).
   VERDICT G-loopback A. EN ATTENTE.
E3 [WIN] envoyer une note vocale (bot tg-test1 -> agent jarvis).
E4 [OBS] bulle "transcription en cours" puis le texte -> non-reg STT sur le
   bind loopback. VERDICT. EN ATTENTE.

Falsif (deja headless via test-bind-family ; en live si Matteo veut la voir) :
relancer avec `ROSTER_BRIDGE_HOST=::1` cote moteur -> l'app (IPv4) NE connecte
PAS (etat "moteur injoignable"), preuve que l'accord de famille est load-bearing.

## Si un verdict est rouge
Capturer : ss (quelle IP/famille le moteur bind), l'etat de l'app (peuple vs
"injoignable"), la console de l'app. Le temoin mesure ce que Matteo voit.

## Apres les verts + checkpoint
merge-approval Matteo -> merge de la PR. Puis 3.4 cutover (bascule du defaut).
