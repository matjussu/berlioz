# berlioz-stt

Transcription vocale FR embarquee pour Berlioz. Binaire Rust autonome,
**spawne par le connecteur Telegram (Node)** a chaque vocal. Decode l'Ogg/Opus
Telegram, transcrit avec whisper.cpp (via whisper-rs), rend le texte.

100% offline au runtime : le modele GGML et le code sont embarques, aucun appel
reseau. Le mode de chargement est "a la demande" (mode A) : le modele n'est
charge que pendant la transcription, zero RAM au repos entre deux vocaux.

## Pipeline

```
voix.oga (Ogg/Opus 48k mono)
  -> [decode.rs]  ogg (demux) + opus-rs (decode @16k direct) -> f32 16k mono
  -> [transcribe.rs] whisper-rs (modele GGML parametrable) -> texte
  -> stdout (texte, ou JSON avec --json)
```

Note decode : le decodeur Opus emet directement a 16 kHz (taux valide), donc
pas de resampler separe. Symphonia n'est PAS utilise : il demuxe l'Ogg mais ne
decode pas l'Opus (mesure 2026-08-20).

## Usage

```
berlioz-stt --model <ggml.bin> --input <voix.oga> [--language fr] [--threads 4] [--json]
```

Aucun modele n'est fige : `--model` est obligatoire. L'appelant choisit le
modele selon l'arbitrage (small-q5_1 rapide/leger, ou distil-fr qualite).

Codes de sortie (contrat falsification, regle 9) :

| code | sens |
|---|---|
| 0 | succes (transcript possiblement vide si pas de voix) |
| 2 | usage invalide |
| 3 | modele introuvable |
| 4 | audio illisible / non-Opus / decodage impossible |
| 5 | erreur de transcription |

## Build

Dependance de BUILD uniquement (pas de runtime) : `whisper-rs-sys` genere ses
bindings via bindgen, qui exige **libclang**. Sur une machine sans clang :

- `apt install libclang-dev` (ou `clang`), ou
- voie userspace sans root : `pip install libclang` dans un venv, puis
  `export LIBCLANG_PATH=<venv>/lib/pythonX/site-packages/clang/native`.

whisper.cpp est compile depuis les sources (cmake + cc). Le binaire produit est
autonome ; libclang ne sert qu'a la generation des bindings au build.

```
LIBCLANG_PATH=... cargo build --release
```

## Falsification

- Fidelite du decode pur-Rust : `scratchpad/stt-bench/falsif-decode.sh` compare
  notre transcript au decode ffmpeg de reference sur les memes vocaux. Un ecart
  large = infidelite du decodeur -> bascule libopus statique (changement isole
  dans `decode.rs`).
- Modele absent -> code 3 + message clair (pas de crash, pas de transcript vide
  silencieux).
- Audio non-Opus -> code 4.
