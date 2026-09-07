# Mesures Lot 3 - navigateur connecte (07/09/2026)

Sondes reproductibles (jetables) + chiffres. Machine de Matteo, `@playwright/mcp`
**0.0.80**, serveur Playwright **1.63.0-alpha-2026-08-31**, protocolVersion
**2025-06-18**. Le moteur 8790 n'a jamais ete touche ; aucun geste dans le Chrome
de Matteo (GATE) ; toutes les sondes sur un Chrome/serveur a moi, nettoyes.

## Transport (phase 0)

`probe-mcp-stdio.mjs` : client MCP stdio fait main -> le cadre est du **newline-JSON**
(comme `pont.py`). initialize 1374-1539 ms a froid (surtout le demarrage npx+node,
one-time), tools/list 8-9 ms, **24 outils** presents en `--extension` sans navigateur.

Topologie (`probe-topo2.sh`, non conserve - resume) : en stdio `--extension` **0
listener** ouvert (9 s), et un appel browser_* rend une erreur explicite *"Playwright
Extension not found in ~/.config/google-chrome"* (il cherche un Chrome LOCAL). Donc
pour joindre une extension DISTANTE (Windows), `--port` (HTTP) est OBLIGATOIRE.

`probe-http-mcp.mjs` : client Streamable-HTTP fait main -> initialize **200**,
content-type **text/event-stream**, en-tete **Mcp-Session-Id** (78 ms) ;
notifications/initialized **202** ; tools/list **200** SSE, 24 outils (8 ms). Cadre
mesure : `event: message\ndata: {json-rpc}\n\n` (LF). Check DNS-rebinding : Host !=
localhost:P -> 403 ("Access is only allowed at localhost:P").

Decision : le superviseur SPAWNE le Playwright MCP `--extension --port P --host
127.0.0.1` (bind 127.0.0.1 d'abord, decision Jarvis) et en est CLIENT MCP HTTP fait
main (`src/poste/client-mcp-http.mjs`, **0 dep cliente**). Fixtures SSE reelles :
`sidecar/test/fixtures/mcp-sse-2026-09-07/` (`capture-sse-fixture.sh`) - rejouees par
`test-poste-nav.mjs` (D2b : un changement de cadre rougit dans le test, pas en prod).

## Dependance (D3)

`@playwright/mcp@0.0.80` (dep declaree, version exacte) tire `playwright` +
`playwright-core` 1.63.0-alpha. `.npmrc` du sidecar : `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`.
Mesure `pnpm -C sidecar install --ignore-workspace` : **2,5 s**, +3 paquets,
node_modules **295 -> 313 Mo (+18 Mo, source seule)**, cache `~/.cache/ms-playwright`
**inchange** (aucun navigateur telecharge - un navigateur ferait +150 Mo). Bin local :
`node_modules/.bin/playwright-mcp` -> `cli.js`.

## Mapping (schemas mesures, corrige vs l'ordre)

L'ordre supposait `browser_click(ref)` / `browser_type(ref)` ; l'API REELLE prend
`target` (le ref rendu par browser_snapshot) + `element` (description humaine
optionnelle) ; `browser_take_screenshot` exige `scale`.

| outil poste | outil browser | args mesures |
|---|---|---|
| poste_nav_ouvrir(url) | browser_navigate | {url} |
| poste_nav_lire(ref?) | browser_snapshot | {target?} -> refs [ref=eN] |
| poste_nav_capture() | browser_take_screenshot | {scale:"css"} sans filename -> image inline |
| poste_nav_cliquer(ref, element?) | browser_click | {target: ref, element} |
| poste_nav_saisir(ref, texte, valider?) | browser_type | {target, text, submit} |
| poste_nav_touche(touche) | browser_press_key | {key} |
| poste_nav_onglets(action, index?, url?) | browser_tabs | {action, index, url} |

## E2E - pipeline de bout en bout (`e2e-nav.mjs`)

Le VRAI client (`client-mcp-http.mjs`) contre un VRAI Playwright MCP pilotant MON
PROPRE Chrome Linux (`--browser chrome` = /usr/bin/google-chrome 147, `--headless
--isolated`, profil en memoire). Ce que ca prouve : client + mapping + extraction +
gestes reels sur pages reelles. La seule chose NON couverte est l'ATTACHEMENT par
extension (Windows Chrome -> relais WSL), gate au Chrome de Matteo.

| geste | resultat | temps |
|---|---|---|
| initialize | ok, serveur=Playwright | 974 ms (lancement Chrome + handshake) |
| browser_navigate example.com | ok | 1258 ms |
| browser_snapshot | ok, **5 refs**, 411 o | **13 ms** |
| browser_click ref=e6 (lien) | ok | 1428 ms |
| browser_navigate ddg-html | ok | 305 ms |
| browser_type ref=f2e8 | ok, **relecture identique** ("berlioz poste lot3") | 44 ms |
| browser_take_screenshot | ok, **22 386 o PNG** | 67 ms |

## Ce qui reste NON MESURE (gate Matteo)

- L'ATTACHEMENT de l'extension : le Chrome **Windows** de Matteo, extension
  "Playwright Extension" (id Chrome Web Store **mmlmfjhmonkocbjadbfplnigmagldckm**),
  joignant le relais WSL sur `127.0.0.1:P`. Le paquet npm ne livre PAS l'extension
  deballee (Web Store seulement) et l'appairage de son popup n'est pas scriptable :
  la mesure de l'attachement se fait a la recette de Matteo (`RECETTE-poste-lot3.md`),
  premiere chose de son retour. Le reste du pipeline (ci-dessus) est prouve.
