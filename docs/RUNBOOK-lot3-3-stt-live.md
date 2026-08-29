# Runbook - Lot 3.3 STT-live (preuve live batchee, session PC Matteo)

Statut : EXECUTE LE 2026-08-30 (session PC Matteo, coord Jarvis). Redige le
2026-08-29 (Claudette, ordre `2026-08-29-2101-claudette-berlioz-lot3-3-stt-live`).
Resultats live consignes en section 6. Verdicts : 3.3 positive VERTE, 3.3 falsif
regle 9 VERTE, 3.2 forwarding VERT + finding IPv6/IPv4 (bind prod a trancher au
lot de code).

Base : `main` @ `ca38388` (Lot 0 + 1 + 2 + 3.1 mergés). Transport prod = flag,
chemin WSLg de main INTOUCHE tant que le cutover (3.4) n'est pas fait.

---

## 0. Ce qui est DEJA prouve headless (ne PAS rejouer en live)

Le live ne doit exercer QUE ce qui echappe au headless. Le reste est mesure et
date sur `ca38388` :

| Maillon | Preuve | Mesure (29/08, ca38388) |
|---|---|---|
| Front : merge de l'etat `error` dans la bulle vocale (regle 9) | `src/lib/chat-inbound.test.mjs` | `node --test` : 15/15 PASS |
| Routage `choisirCanalEnvoi` + `doitReconnecter` post-pivot | `src/lib/transport-ws.test.mjs` | idem, incl. "chemin B chaud (WS seul) -> RPC par le WS" et "rien demarre -> null" |
| Chaine emit -> projection : vocal -> `chat.inbound.update {state:"done"}` | `sidecar/test-messages-telegram-pipeline.mjs` (supervisor reel + boucle d'ecoute reelle + STT stub) | `node ...` : PASS ("PIPELINE vocal - transcription done via pipeline reel") |
| Falsif engine-side G-STT (modele absent, audio non-Opus -> `transcription.error`) | `sidecar/test-stt-e2e.mjs` cas 3 et 4 | trace du 29/08 ; code STT inchange depuis le 20/08 (dernier commit `stt.mjs` = 20/08) ; NON rejouable ici faute de fixture `.oga` |
| Rendu visuel des 3 bulles (texte/vocal "done"/photo) | `verify/visual-messages-telegram.spec.mjs` (pipeline reel + webview) | suite navigateur, tuee par WSL (ADR 25/08) -> recette live |

Conclusion d'audit : le chemin STT -> front TIENT apres le fix `choisirCanalEnvoi`
et le passage moteur-foreground. La transcription est un PUSH (moteur -> front,
`ws.onmessage -> onData`, `agentHost.ts:1116/1249-1250`), INDEPENDANT de
`choisirCanalEnvoi` qui ne route que les requetes sortantes (front -> moteur,
`agentHost.ts:1213`). Le fix mono-client (`doitReconnecter`) garantit une seule
socket, donc le push mono-client atteint le front.

Ce que le live doit prouver, et RIEN d'autre :
1. le VRAI binaire `berlioz-stt` + VRAI modele distil transcrivent une VRAIE
   note vocale (le stub/les mocks ne prouvent pas le binaire reel) ;
2. la transcription "done" s'AFFICHE dans le fil de l'app NATIVE Windows
   (chemin B, transport=ws, moteur foreground) ;
3. regle 9 au FRONT : STT indisponible -> "transcription impossible" VISIBLE a
   l'ecran, jamais un silence ni un "en cours" bloque.

---

## 1. Preconditions (a verifier AVANT de lancer)

1. Ressources STT bundlees, presentes le 29/08 (a re-confirmer sur le poste) :
   - `src-tauri/stt-resources/berlioz-stt` (binaire, ~1,9 Mo)
   - `src-tauri/stt-resources/ggml-distil-fr.bin` (modele, ~646 Mo)
   En chemin B c'est `sidecar/src/dev-bridge.mjs:29-36` qui pose
   `BERLIOZ_STT_BIN/MODEL` depuis ce dossier. Le script `deploy-stt.sh` (chemin A,
   GUI detachee) n'est PAS utilise ici.
2. Bot Telegram de l'agent cible actif et appaire (allowlist) au compte de Matteo.
3. Disque C: surveille : `tauri build` mange des Go (Jarvis suivait 6,8%).
4. Aucune session de verif navigateur lancee en parallele : les vecteurs
   verify-kit font `fuser -k 8790` et tueraient le moteur foreground (memoire
   `feedback_berlioz_verif_jamais_pendant_prod`).

---

## 2. Preuve POSITIVE live : note vocale -> transcription au front

Verdict : VERTE (2026-08-30) - voir section 6.

1. Construire le front + l'app en chemin B :
   ```
   VITE_BERLIOZ_TRANSPORT=ws pnpm build
   VITE_BERLIOZ_TRANSPORT=ws pnpm tauri build
   ```
   (`VITE_BRIDGE_PORT` optionnel, defaut 8790. Ne PAS poser `VITE_BERLIOZ_SKIP_WAKE`
   : le reveil WSL doit s'armer, `agentHost.ts:1025`.)
2. Lancer le `.exe` produit cote Windows. Au demarrage l'app reveille WSL, spawne
   `wsl.exe -e bash -lc "cd ~/projets/berlioz && exec node sidecar/src/dev-bridge.mjs"`
   en enfant foreground (`src-tauri/capabilities/default.json:32`), puis se
   connecte en WS avec backoff.
3. Attendre l'ecran "pret" (les agents peuples). Ouvrir la conversation de
   l'agent cible.
4. Depuis Telegram, envoyer une NOTE VOCALE (francais) au bot de l'agent.
5. OBSERVER, dans l'ordre :
   a. reaction 👀 sur le message Telegram (accuse reception, `connector.mjs:350`) ;
   b. AU FRONT : une bulle "Vous / via Telegram" apparait TOUT DE SUITE avec
      "transcription en cours" (`Conversation.tsx:72-74`) ;
   c. apres ~2,5 min (distil), la bulle se remplit du TEXTE transcrit
      (`Conversation.tsx:75`, etat "done").
6. ATTENDU : le texte affiche correspond a ce qui a ete dit (corrections de noms
   propres appliquees si dico present, `connector.mjs:700-709`).

Point de vigilance (Jarvis) : c'est ici que le push mono-client -> front est
exerce EN REEL. Si la bulle reste bloquee sur "transcription en cours" au-dela
de ~3-4 min sans passer a "done" ni "impossible", le push n'a pas atteint le
front -> capturer l'etat (voir section 4) et ne pas conclure au vert.

---

## 3. Falsification live (regle 9) : STT indisponible -> echec VISIBLE

Verdict : VERTE (2026-08-30) - voir section 6.

Objectif : prouver que la garantie SAIT rougir. On casse deliberement le STT par
un levier explicite (ressources absentes), PAS par une edition de code.

1. Rendre les ressources STT introuvables pour ce lancement. Deux leviers au
   choix, non destructifs :
   - renommer temporairement le dossier `src-tauri/stt-resources` avant le build,
     OU
   - lancer le moteur avec `BERLIOZ_STT_BIN`/`BERLIOZ_STT_MODEL` pointant sur un
     chemin inexistant (un env deja fourni est PRIORITAIRE sur le defaut du
     lanceur, `dev-bridge.mjs:34-35`).
2. Relancer l'app (chemin B), ouvrir la conversation, envoyer une note vocale.
3. ATTENDU (regle 9) :
   - la bulle vocale apparait ("transcription en cours"), PUIS passe RAPIDEMENT
     (pas de download, pas de 2,5 min) a "transcription impossible"
     (`Conversation.tsx:76-78`, etat "error") ;
   - cote moteur, `supervisor.mjs:3253-3256` a mis `stt=null` (existence
     re-verifiee), donc `connector.mjs:688-690` renvoie
     `{ok:false, error:"STT non configure..."}` -> `chat.inbound.update
     {transcription:{state:"error"}}` (`connector.mjs:745-755`).
4. FALSIF REUSSIE si l'ecran montre "transcription impossible". FALSIF ECHOUEE
   (donc alerte) si l'ecran reste muet, reste bloque sur "en cours", ou n'affiche
   aucune bulle : ce serait un vide silencieux, une violation de la regle 9.
5. Restaurer les ressources / retirer l'env de sabotage. Re-verifier que la
   preuve positive (section 2) repasse au vert.

---

## 4. Si un verdict est rouge (capture d'etat)

Ne pas diagnostiquer a l'aveugle. Capturer, dans l'ordre, ce que Matteo VOIT :
1. capture d'ecran de la conversation (bulle bloquee / muette) ;
2. cote WSL, l'etat du moteur foreground : `ss -ltnp | grep 8790` (le pont
   ecoute-t-il ?), `pgrep -af supervisor` (le supervisor tourne-t-il ?) ;
3. la sortie console de l'app (le child foreground envoie son stdout au log, pas
   a `onData`, `agentHost.ts:1051-1052`) ;
4. `~/projets/berlioz/<workspace>/connectors/<slug>/stt/queue.jsonl` : le job
   est-il encore en file (worker bloque) ou consomme (push perdu apres publish) ?

Le temoin doit mesurer ce que Matteo voit, pas la couche la plus proche
(`/verifier-wsl`, memoire `feedback_berlioz_verif_browser_mode`).

---

## 5. Hors perimetre de CE runbook

- Lot 3.2 (forwarding loopback) : batche dans la MEME session PC. La preuve
  positive de la section 2 suppose que l'app joint bien le moteur ; si le build
  bind loopback (`ROSTER_BRIDGE_HOST=127.0.0.1`), le forwarding loopback est un
  prealable (voir `docs/plan-phase0-migration-windows-native.md`, G-loopback).
- Lot 3.4 (cutover) : ne PAS basculer le defaut de Matteo dans cette session.
  Le transport reste un flag ; main reste WSLg jusqu'a decision cutover.

---

## 6. Resultats live (2026-08-30, session PC Matteo, coord Jarvis)

Reuse de l'etat chaud pour la positive (moteur foreground app-driven deja
connecte, 87474/87495), pre-flight headless vert avant le vocal (STT arme via
`/proc/87495/environ`, tg-test1 en poll actif, workspace `~/AgentDesk`, queue
STT vide) -> pas de faux negatif de setup. Falsif + 3.2 en down-first (kill
corrobore DOWN par Jarvis).

**3.3 positive : VERTE (triple temoin).** Vocal FR reel au bot tg-test1 (agent
`jarvis`) : (1) bus msg 111 `text="Et tu peux lire mon vocal ou pas aussi ?"` +
`transcription{engine:berlioz-stt, duration_s:2.65}` ; (2) push etabli headless
(emit `connector.mjs:741->745` deterministe + WS ESTAB) ; (3) rendu front
temoigne par SCREENSHOT Matteo (bulle transcrite, Roster.exe natif).

**3.3 falsif regle 9 : VERTE.** Moteur DOWN -> `mv stt-resources -> .OFF` ->
relance moteur FRAIS (100314/100337, G-wake re-prouve) -> `existsSync` echoue ->
`stt=null` -> vocal -> front "transcription impossible" (SCREENSHOT Matteo,
agent nomme "STT non configure"). Echec VISIBLE, causation tight.
`stt-resources` restaure apres, binaires intacts.

**3.2 forwarding loopback : VERT + FINDING IPv6/IPv4.** `ROSTER_BRIDGE_HOST=
127.0.0.1` (workspace temp) -> `ss` = `127.0.0.1:8790` (2 cotes) ;
`Test-NetConnection localhost -Port 8790` = `TcpTestSucceeded:True` sur
`127.0.0.1` : le forwarding Windows->WSL atteint le bind loopback. MAIS la meme
sortie porte "TCP connect to (::1:8790) failed" : l'app se connecte via
`ws://localhost:8790` qui resout `::1` d'abord (mesure : ESTAB
`[::1]:42564<->[::1]:8790`), et notre bind etait IPv4-SEUL. **Consequence : un
prod `ROSTER_BRIDGE_HOST=127.0.0.1` (IPv4 seul) casserait la connexion `::1` de
l'app.** "Bind loopback" prod = accord de famille d'adresse (dual-stack, ou
`::1`, ou forcer `BRIDGE_URL=ws://127.0.0.1` cote app, `agentHost.ts:851`) -> A
TRANCHER + retester live au lot de code. Forwarding prouve ; accord de famille
ouvert.

**Cleanup live :** temp bridge kill (no-orphelin verifie, ports libres),
`stt-resources` restaure, repo working-tree clean.

**Suite (lot de code, avec la preuve live du bind loopback) :** (a) trancher
l'accord de famille IPv6/IPv4 du bind loopback ; (b) folder les 2 correctifs
proposes (entete `dev-bridge.mjs`, ligne G-STT du plan) ; (c) retester le bind
loopback en live une fois l'accord de famille choisi.
