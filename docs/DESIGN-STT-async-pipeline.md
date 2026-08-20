# Design - Pipeline STT vocal ASYNC (connecteur Telegram Berlioz)

Suite de DESIGN-STT-vocal-fr.md. Modèle tranché par Matteo : **distil-fr dec8
q5_0** (617 Mo, qualité). Ce document = la structure d'intégration au connecteur,
à valider au CHECKPOINT avant branchement complet (demande Jarvis 2026-08-20).

## Contrainte mesurée qui commande tout

distil transcrit un vocal d'1 min en ~2,5 min. Or `sante.mjs` déclare le
connecteur MORT si aucun battement depuis `SEUIL_SOMMEIL_MS = 3 x 26 s = 78 s`
(mesure : `verdictEcoute`). Donc **await-dans-le-handler = no-go** : bloquer
`pollOnce` 150 s ferait passer le connecteur pour mort ET raterait les autres
messages. La transcription DOIT sortir de la boucle de poll.

## Structure : job async, worker single-flight, queue persistée

### Réception (boucle de poll, reste rapide)
Quand un message vocal apparié arrive, `handleUpdates` :
1. **Ack immédiat** : réaction 👀 sur le message (reçu + en traitement). Réutilise
   le `setMessageReaction` existant. UX : l'expéditeur sait que ce n'est pas
   perdu ; un silence de 2,5 min ressemblerait à un bug (demande Jarvis).
2. **Enqueue durable** : append d'un job dans `<connector>/stt/queue.jsonl`
   {update_id, chat_id, message_id, file_id, user, ts_channel, reply_to},
   flush AVANT d'avancer l'offset.
3. **Avance l'offset**.

Point de correction subtil (le seul) : pour un vocal, l'ancre de durabilité
passe de "publié sur le bus avant l'offset" à "**durablement mis en file avant
l'offset**". Le worker garantit la publication éventuelle. Les messages TEXTE
gardent le chemin publish-avant-offset existant, inchangé.

### Worker (une seule instance, un job à la fois)
Boucle async démarrée dans `start()`, **concurrence 1** (un seul modèle chargé à
la fois -> RAM plafonnée à ~1 Go, pas 2x sur machine tendue - demande Jarvis).
Pour chaque job, FIFO :
1. `getFile(file_id)` -> file_path ; `downloadFile(file_path)` -> octets ->
   `<connector>/stt/tmp/<update_id>.oga`.
2. spawn `berlioz-stt --model <distil> --input <tmp> --json` (via `stt.mjs`,
   single-flight).
3. Construit l'enveloppe channel-in (même forme que le texte) avec
   `payload.text = transcript` + `payload.transcription = {engine, model,
   source:"voice", duration_s}`.
4. `bus.publish(envelope)` (id déterministe depuis update_id -> dedup sûr).
5. Retire le job de la queue, supprime le .oga temp.

Sécurité crash : le job reste en file jusqu'à APRÈS publish. Crash en cours ->
au restart, job rejoué. L'id d'enveloppe déterministe -> le dedup du
consommateur empêche une double livraison si crash entre publish et retrait.

### Échecs (règle 9, jamais de payload.text vide silencieux)
- STT échoue (code != 0) -> publie l'enveloppe avec `payload.text = ""` +
  `payload.transcription = {error, source:"voice"}` : l'agent SAIT qu'un vocal
  est arrivé et n'a pas pu être transcrit. Retire de la queue (pas de retry
  infini). Réaction changée en ⚠️ (optionnel).
- Modèle absent -> code 3 remonté comme erreur claire (le binaire ne crashe
  pas), même chemin.
- Audio non-Opus -> code 4, même chemin.

### Concurrence multi-vocaux
2 vocaux coup sur coup -> les deux enfilés (offset avance dès l'enqueue), traités
séquentiellement par le worker unique. RAM reste ~1 Go (un modèle à la fois).

## Config (modèle non figé, gracieux si absent)
Opts connecteur : `stt: {model, bin}`, threadés depuis le supervisor via env
`BERLIOZ_STT_MODEL` / `BERLIOZ_STT_BIN`. Si non configuré -> les vocaux sont
publiés avec un marqueur "STT non configuré" (pas de crash) : les setups
existants sans STT continuent de tourner.

## Bundling (offline dès le download)
Modèle distil (617 Mo) hors git. Ressource Tauri (`bundle.resources`) pour le
produit packagé ; matérialisé sur disque pour la prod Node clone. Résolution du
chemin : env `BERLIOZ_STT_MODEL` (défaut : à côté du binaire / dossier ressource).

## Falsification à livrer au checkpoint (règle 9)
- Réseau coupé -> la transcription (décode + whisper) marche : le binaire est
  100% local, le seul réseau est le download Telegram (transport du message).
  Preuve : transcrire un .oga local binaire+modèle en place, sortie réseau
  coupée.
- Modèle absent -> erreur claire, pas de crash (code 3).
- Audio non-Opus -> géré (code 4).
- Échec transcription -> pas de payload.text vide silencieux (marqueur d'erreur).

## Ce qui est déjà fait (pièces feuilles, pré-approuvées)
- `api.mjs` : `getFile` + `downloadFile` (transport fichier INJECTABLE -> 0
  réseau en test).
- `stt.mjs` : `makeTranscriber` (spawn du binaire INJECTABLE -> 0 modèle en test).

## Ce qui attend le GO du checkpoint
- Le câblage `connector.mjs` (enqueue + worker) et le threading config supervisor.
- Le bout-en-bout sur un VRAI vocal Telegram.
