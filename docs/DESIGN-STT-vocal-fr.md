# Design - STT vocal FR natif embarqué (Berlioz)

Ordre : 2026-08-20-1300-claudette-stt-vocal-francais-natif-berlioz (Jarvis, high).
Statut : CHECKPOINT DESIGN - avant gros code. Rédigé par Claudette le 2026-08-20.

Exigences dures (rappel) : natif app, excellent français, 100% embarqué/offline
(dispo dès le download sur une autre machine, zéro cloud). Cible i3, ~6 Go, CPU.

## 1. État mesuré du code (pas supposé)

- Berlioz = POC "Roster". La coquille **Tauri/Rust** (`src-tauri/`) ne fait que
  spawn un **sidecar Node** (`sidecar/src/`) et parler stdio JSON-lines. Toute
  la logique de canaux vit côté Node.
- Le **connecteur Telegram est en Node** : `sidecar/src/telegram/connector.mjs`
  (810 l.) + `api.mjs` (150 l.). Transport HTTP **injectable** (mock en test,
  `test:telegram` = 0 réseau).
- Un vocal arrive déjà reconnu : `extractAttachments()` (api.mjs) rend
  `{kind:"voice", file_id, mime:"audio/ogg", size}` - **métadata seule, aucun
  byte téléchargé** (commentaire explicite "V1 : PAS de getFile").
- L'enveloppe bus construite (connector.mjs:229) porte
  `text: message.text ?? message.caption ?? ""` -> **vide pour un vocal pur** -
  et `attachments`. Elle part au bus, puis à l'agent.
- L'agent-child reçoit l'**enveloppe JSON entière** (`injectEnvelopes`,
  agent-child.mjs:83, `JSON.stringify(e)`). Il voit donc `payload.text` ET
  `payload.attachments`, mais pour un vocal : text vide + un file_id qu'il ne
  peut pas résoudre. **Aujourd'hui un vocal ne délivre rien d'exploitable.**
- Prod : sentinelle relance le **sidecar Node headless** depuis un clone
  `~/berlioz-production` (README). La coquille Tauri packagée est le PRODUIT
  distribuable, mais l'instance qui poll Telegram est du Node.
- Toolchain : cargo 1.97.1 présent. RAM machine : 5.8 Go total, ~3 Go dispo à
  l'instant (mesuré `free -h`, 2026-08-20).

## 2. Décision d'architecture à arbitrer (écart avec la reco)

La reco dit "whisper-rs dans le backend Rust". Or le connecteur qui reçoit le
vocal est en **Node**, et whisper-rs est un crate **Rust** : on ne l'appelle pas
directement depuis Node. Trois formes possibles :

- **(A) Binaire Rust autonome `berlioz-stt`** (symphonia + whisper-rs + VAD
  Silero), **spawné par le connecteur Node** à chaque vocal. Entrée : chemin
  OGG. Sortie : JSON `{text, duration_s, ...}` sur stdout.
  - + 0 RAM au repos (modèle déchargé entre deux vocaux) -> respecte le budget
    mémoire qu'on vient d'optimiser.
  - + marche en mode Node headless (prod) ET sous Tauri.
  - + testable via spawn injectable (mock en test, 0 chargement modèle, garde
    la propriété "0 réseau/0 modèle" de `test:sec`).
  - - ~1-2 s de chargement modèle par vocal (à mesurer). Acceptable pour des
    notes vocales humaines et occasionnelles.
- **(B) Démon STT persistant** (Rust, modèle résident) : transcription
  instantanée mais ~1 Go RAM **toujours résident** -> mord le budget juste
  réduit. Écarté par défaut, réservé si le chargement/vocal s'avère trop lent.
- **(C) Addon natif napi-rs** dans le process Node : couplage fort, builds
  cross-plateforme fragiles, modèle en marge du heap Node. Écarté.

**Reco Claudette : (A)**, chargement à la demande. C'est le seul choix qui tient
le "backend natif Rust" ET le budget mémoire ET les deux modes d'exécution.
"Backend Rust" devient "binaire Rust natif spawné par le connecteur", pas "code
dans la lib Tauri". -> **arbitrage Matteo/Jarvis demandé.**

## 2bis. Corrections MESURÉES pendant le préparatoire (règle 13)

- **Symphonia ne décode PAS l'Opus.** Doc symphonia 0.6 (context7,
  /pdeljanov/symphonia) : décodeurs = AAC-LC, ADPCM, ALAC, FLAC, MP1/2/3, PCM,
  Vorbis. Pas d'Opus. Symphonia démuxe le conteneur OGG mais pas le codec Opus
  des vocaux Telegram. La reco "symphonia OGG/Opus -> WAV16k" est donc fausse
  sur l'Opus. **Stack de décodage corrigé** : `ogg` (démux, pur Rust) +
  `audiopus`/`opus` (libopus **statiquement lié**, bundlé) + resampling 48k->16k
  (`rubato`, pur Rust). Reste 100% offline/embarqué/sans ffmpeg système ; seule
  la préférence "pur Rust" plie (libopus = C statiquement lié). Les 3 exigences
  dures de Matteo (natif, FR, offline) tiennent. Preuve empirique du besoin :
  `whisper-cli` sur un .oga rend `error: failed to read audio data as wav` +
  transcript vide (build sans support Opus) -> le décodage Opus est bien requis.
- **Load time modèle mesuré = 188 ms** (small-q5_1, ce PC, fichier en cache),
  pas 1-2 s. Le mode A (chargement par vocal) ne coûte donc que ~0,2 s de
  pénalité -> le "0 RAM au repos" est quasi gratuit. Décision A confortée.
- **Décodage benchmark via ffmpeg** (présent sur le PC) : uniquement pour
  mesurer la qualité/vitesse des modèles ; ffmpeg n'est PAS livré dans le
  produit (le produit décode via ogg+libopus). Séparation nette outil-de-mesure
  vs artefact livré.

## 3. Pipeline cible (mode A)

```
Telegram voice (OGG/Opus)
  -> [Node] getFile + download bytes (transport injectable, api.mjs étendu)
  -> fichier temp .ogg (workspace/connectors/tg-*/voice/)
  -> [Rust berlioz-stt] symphonia decode OGG/Opus -> PCM WAV 16k mono
  -> VAD Silero (whisper.cpp --vad) : coupe silence/non-voix
  -> whisper-rs (modèle GGML FR) -> texte
  -> stdout JSON {text, duration_s, model}
  -> [Node] injecte dans l'enveloppe AVANT publish :
        payload.text = transcript
        payload.transcription = {engine, model, duration_s, source:"voice"}
  -> bus.publish -> agent lit payload.text normalement (zéro changement agent-child)
```

Points de câblage Node (fichiers touchés, étroit) :
- `telegram/api.mjs` : ajouter `getFile()` + `downloadFile()` **injectables**
  (mock sert un OGG fixture en test -> conserve "0 réseau").
- `telegram/connector.mjs` : quand `attachments` contient un `voice` et que le
  chat est apparié, télécharger -> spawn `berlioz-stt` -> remplir
  `payload.text`/`payload.transcription` avant le `bus.publish`. Respecter
  l'ordre publish-avant-offset existant (sabotage `t1-offset-first`).
- Nouveau module `telegram/stt.mjs` : fonction pure `transcrire(oggPath)` avec
  binaire injectable (comme le transport), pour tests à sec.

Le binaire Rust : nouveau crate `src-tauri/stt/` ou crate séparé `stt/`
(à trancher au build) compilé en binaire statique, chemin résolu via env
`BERLIOZ_STT_BIN` (défaut : à côté du binaire, ou ressource Tauri).

## 4. Modèle & offline (distribution)

- Modèle candidat 1 : `ggml-small-q5_1` (~182 Mo, ~1 Go RAM transitoire).
- Modèle candidat 2 : distil-whisper FR (bofenghuang) converti CT2->GGML.
- **Bundling** : deux modes de consommation.
  - Produit Tauri : `bundle.resources` (tauri.conf.json) embarque le .bin ->
    présent dès l'install, offline.
  - Prod Node clone : le modèle matérialisé sur disque à l'install/build.
- 182 Mo **non commités** dans git (`.gitignore`). Récupérés **une fois au
  build** (machine de build a le réseau) ; l'artefact livré est 100% offline.
  Lecture proposée de "offline dès le download" : le paquet distribué CONTIENT
  le modèle ; seul le build peut fetch. -> **confirmer cette lecture.**

## 5. Benchmark (règle 13, avant de figer le modèle)

Sur CETTE machine (classe i3), sur de **VRAIS vocaux FR** :
- Qualité FR : comparaison manuelle transcript vs attendu (WER approché) sur
  3-5 vocaux représentatifs (longueur, débit, bruit de fond).
- Vitesse : RTF (temps transcription / durée audio) + s/vocal, chargement
  modèle inclus.
- RAM : pic mesuré (`/usr/bin/time -v` ou équivalent).
Choix figé sur la mesure, tracé dans BACKLOG.

**Dépendance Matteo** : il me faut 3-5 notes vocales FR réelles (via Telegram ou
fichiers) comme fixtures de benchmark ET de test. Sans elles, la qualité FR
reste supposée, pas mesurée. -> RÉSOLU : 186 vocaux FR locaux fournis par
Jarvis, échantillon de 10 (courts->longs) utilisé.

### Résultats MESURÉS (2026-08-20, ce PC ~i3 6Go, whisper-cli -l fr -t 4, décode ffmpeg)

Chargement modèle inclus (réaliste pour le mode A, par vocal). RTF régime =
hors s01 (démarrage à froid, cache disque, dominé par le warm-up).

| Modèle | Taille disque | RSS pic | RTF régime | 1 min de vocal | Qualité FR mesurée |
|---|---|---|---|---|---|
| small-q5_1 | 182 Mo | 460-580 Mo | ~0,7-0,8 | ~45 s | Bonne, mais artefacts sur chiffres/débit rapide ("ces trois mots"->"FC3 mots", "règle ça vite"->"Réglise de FSA vite") |
| small-f16 | 488 Mo | 750-866 Mo | ~0,9-1,0 | ~55 s | Un peu meilleure que q5_1, quelques hallucinations ("je sais pas qui tu es" inventé) |
| distil-fr dec8 q5_0 | 617 Mo | 960-1064 Mo | ~2,4-2,9 | ~2,5 min | Nettement meilleure : chiffres justes, ZÉRO hallucination sur l'échantillon, sémantique fidèle ("enlève ces 3 mots", "règle ça vite", "pour qu'on ait clôturé") |

Load time par vocal : small-q5_1 = 188 ms, distil ~0,5-1 s (poids disque).

Lecture : l'encodeur de distil est large-v3 (la distillation ne coupe que le
décodeur), donc sur CPU il domine -> distil est ~3,3x plus lent et ~2x plus
lourd que small-q5_1, pour un gain qualité réel et visible. Le speedup annoncé
de distil (1,9-5,8x) est vs large-v3 PLEIN, pas vs small ; small part déjà bien
plus petit. dec2/dec4 (moins de couches décodeur) n'accéléreraient quasiment
pas sur CPU, l'encodeur restant le goulot.

### Arbitrage modèle (Matteo) - la seule vraie décision restante

Exigence dure = "EXCELLENT français". Le gap qualité est réel : small mange les
chiffres et hallucine parfois. distil-fr rend le vrai sens. Coût : ~2,5 min de
calcul pour 1 min de vocal (async : Matteo envoie, l'agent transcrit puis agit,
ce n'est pas une conversation live) et ~1 Go RAM transitoire (dans le budget
reco, 0 au repos grâce au mode A).

**Reco Claudette : distil-fr dec8 q5_0 en primaire** (la qualité était
l'exigence dure, la latence est tolérable en asynchrone), avec **small-q5_1 en
repli rapide** si Matteo juge 2,5 min trop lent. Décision à Matteo : qualité
(distil) vs latence (small-q5_1).

### 3e piste testée (2026-08-20) : small fine-tuné FR - ÉCHEC

Hypothèse : un whisper-small fine-tuné FR (~182 Mo, vitesse small) donnerait la
précision au poids léger, résolvant le dilemme. Testé : bofenghuang/
whisper-small-cv11-french (seul candidat concret ; aucun GGML prêt -> converti
PyTorch->GGML via torch+transformers au build, quantifié q5_1 = 182 Mo).

Résultat : 182 Mo, RTF ~0,8, RSS ~562 Mo (identique au small générique côté
empreinte). Mais qualité FR PIRE que le small générique sur les vocaux
spontanés :
- s02 : "j'ai bloqué tu", "jusse-page", "Savit" (générique : "je sais pas qui
  tu es" ; distil : "je suis bloqué dessus... règle ça vite").
- s03 : invente "Jules Toulon-Lèves", "tout le match" (distil : "sans rien
  divulguer... enlève ces 3 mots").

Cause : cv11 = français LU/dicté, le modèle overfit ce registre et se dégrade
sur du spontané hésitant. Il n'existe pas de small fine-tuné sur du français
spontané diversifié ; la réponse "bon FR" de bofenghuang EST le distil (gros
encodeur large-v3). **Pas d'échappatoire légère au dilemme.** Le choix reste
distil-fr 617 Mo (qualité) vs small-générique-q5_1 182 Mo (vitesse).

## 6. Falsification (règle 9)

- Modèle absent (env de sabotage / fichier retiré) -> erreur claire remontée au
  chat ("transcription indisponible"), **pas de crash** connecteur.
- Réseau coupé -> transcription marche quand même (preuve offline) : test avec
  transport de download local + binaire local, 0 sortie réseau.
- Audio non-vocal / silence -> transcript vide géré proprement (l'agent reçoit
  un texte vide balisé, pas du charabia).
- Le binaire STT échoue (exit != 0) -> l'enveloppe part avec un marqueur
  d'échec, l'agent n'est pas privé du fait qu'un vocal est arrivé.

## 7. Ce qui N'EST PAS encore établi (à ne pas construire dessus)

- Le WER FR réel des deux modèles sur i3 (benchmark non fait).
- Le temps de chargement modèle/vocal en mode (A) (décide A vs B).
- La forme exacte du crate Rust (dans src-tauri vs séparé) et le mécanisme de
  résolution du chemin binaire+modèle sous Tauri packagé.
- La disponibilité de fixtures vocales FR réelles.

## 8. Questions ouvertes pour Matteo/Jarvis (checkpoint)

1. OK pour la forme (A) - binaire Rust natif spawné par le connecteur Node -
   plutôt que du code dans la lib Tauri ? (contrainte : le connecteur est Node,
   la prod est Node headless).
2. OK pour "offline dès le download = l'artefact contient le modèle, le build
   peut fetch une fois" ?
3. Peux-tu fournir 3-5 vocaux FR réels pour benchmark + fixtures de test ?
4. Chargement à la demande (0 RAM repos, ~1-2 s/vocal) validé comme défaut,
   quitte à passer en démon résident si la mesure montre que c'est trop lent ?
