//! berlioz-stt : transcription vocale FR embarquee, binaire autonome.
//!
//! Usage :
//!   berlioz-stt --model <ggml.bin> --input <voix.oga> [--language fr] \
//!               [--threads 4] [--json]
//!
//! Sortie : le transcript sur stdout. Avec --json, un objet stable pour le
//! connecteur Node : {"text","segments","duration_s","model"}.
//!
//! Codes de sortie (contrat pour l'appelant, falsification regle 9) :
//!   0  succes (transcript possiblement vide si le vocal ne contient pas de voix)
//!   2  usage invalide
//!   3  modele introuvable
//!   4  audio illisible / non-Opus / decodage impossible
//!   5  erreur de transcription
//!
//! Aucun modele n'est fige : --model est obligatoire, l'appelant choisit
//! small-q5_1 ou distil-fr selon l'arbitrage.

mod decode;
mod transcribe;

use std::process::exit;

struct Args {
    model: String,
    input: String,
    language: Option<String>,
    threads: i32,
    json: bool,
}

fn parse_args() -> Result<Args, String> {
    let mut model = None;
    let mut input = None;
    let mut language = Some("fr".to_string());
    let mut threads = 4i32;
    let mut json = false;

    let mut it = std::env::args().skip(1);
    while let Some(a) = it.next() {
        match a.as_str() {
            "--model" | "-m" => model = Some(it.next().ok_or("--model attend un chemin")?),
            "--input" | "-i" => input = Some(it.next().ok_or("--input attend un chemin")?),
            "--language" | "-l" => {
                let v = it.next().ok_or("--language attend un code (ex: fr)")?;
                language = if v == "auto" { None } else { Some(v) };
            }
            "--threads" | "-t" => {
                threads = it
                    .next()
                    .ok_or("--threads attend un entier")?
                    .parse()
                    .map_err(|_| "--threads doit etre un entier")?;
            }
            "--json" => json = true,
            "--help" | "-h" => return Err("aide".into()),
            other => return Err(format!("argument inconnu: {other}")),
        }
    }

    Ok(Args {
        model: model.ok_or("--model est obligatoire")?,
        input: input.ok_or("--input est obligatoire")?,
        language,
        threads,
        json,
    })
}

fn main() {
    let args = match parse_args() {
        Ok(a) => a,
        Err(e) => {
            eprintln!("berlioz-stt: {e}");
            eprintln!(
                "usage: berlioz-stt --model <ggml.bin> --input <voix.oga> [--language fr] [--threads 4] [--json]"
            );
            exit(2);
        }
    };

    // Decodage Ogg/Opus -> f32 16k mono.
    let audio = match decode::decode_ogg_opus_16k_mono(&args.input) {
        Ok(a) => a,
        Err(e) => {
            eprintln!("berlioz-stt: {e}");
            exit(4);
        }
    };
    let duration_s = audio.len() as f64 / decode::TARGET_RATE as f64;

    // Transcription.
    let res = match transcribe::transcribe(
        &args.model,
        &audio,
        args.language.as_deref(),
        args.threads,
    ) {
        Ok(r) => r,
        Err(transcribe::TranscribeError::ModelMissing(p)) => {
            eprintln!("berlioz-stt: modele introuvable: {p}");
            exit(3);
        }
        Err(e) => {
            eprintln!("berlioz-stt: {e}");
            exit(5);
        }
    };

    if args.json {
        let obj = serde_json::json!({
            "text": res.text,
            "segments": res.segments,
            "duration_s": (duration_s * 100.0).round() / 100.0,
            "model": args.model,
        });
        println!("{obj}");
    } else {
        println!("{}", res.text);
    }
}
