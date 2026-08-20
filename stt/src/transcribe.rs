//! Transcription via whisper-rs. Modele CHARGE A LA DEMANDE (chemin
//! parametrable) : le binaire ne fige aucun modele, c'est l'appelant qui
//! designe le fichier GGML. Chargement mesure a 188 ms pour small-q5_1
//! (2026-08-20, ce PC) -> le cout du chargement par vocal est negligeable.

use std::path::Path;

use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

pub struct Transcription {
    pub text: String,
    pub segments: usize,
}

#[derive(Debug)]
pub enum TranscribeError {
    ModelMissing(String),
    ModelLoad(String),
    Run(String),
}

impl std::fmt::Display for TranscribeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            TranscribeError::ModelMissing(p) => write!(f, "modele introuvable: {p}"),
            TranscribeError::ModelLoad(e) => write!(f, "chargement modele: {e}"),
            TranscribeError::Run(e) => write!(f, "transcription: {e}"),
        }
    }
}

/// Transcrit du PCM f32 16 kHz mono. `language` = "fr" (ou None pour
/// auto-detection). `threads` : coeurs alloues au decodage.
pub fn transcribe(
    model_path: &str,
    audio_16k_mono: &[f32],
    language: Option<&str>,
    threads: i32,
) -> Result<Transcription, TranscribeError> {
    // Falsification (regle 9) : un modele absent doit donner une erreur claire,
    // jamais un crash ni un transcript vide silencieux. On verifie AVANT de
    // demander a whisper.cpp, dont le message brut est moins lisible.
    if !Path::new(model_path).is_file() {
        return Err(TranscribeError::ModelMissing(model_path.to_string()));
    }

    let ctx = WhisperContext::new_with_params(model_path, WhisperContextParameters::default())
        .map_err(|e| TranscribeError::ModelLoad(e.to_string()))?;
    let mut state = ctx
        .create_state()
        .map_err(|e| TranscribeError::ModelLoad(e.to_string()))?;

    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(language);
    params.set_n_threads(threads);
    // Silence total sur stdout : ce flux porte le JSON, rien d'autre.
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);

    state
        .full(params, audio_16k_mono)
        .map_err(|e| TranscribeError::Run(e.to_string()))?;

    let n = state
        .full_n_segments()
        .map_err(|e| TranscribeError::Run(e.to_string()))?;
    let mut text = String::new();
    for i in 0..n {
        let seg = state
            .full_get_segment_text_lossy(i)
            .map_err(|e| TranscribeError::Run(e.to_string()))?;
        text.push_str(seg.trim());
        text.push(' ');
    }
    Ok(Transcription {
        text: text.trim().to_string(),
        segments: n as usize,
    })
}
