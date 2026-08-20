//! Decodage Ogg/Opus -> PCM f32 16 kHz mono, pret pour whisper.
//!
//! Les vocaux Telegram sont de l'Ogg/Opus mono 48 kHz. Symphonia demuxe l'Ogg
//! mais ne decode PAS l'Opus (mesure du 2026-08-20, doc symphonia 0.6 : ses
//! decodeurs sont AAC/ADPCM/ALAC/FLAC/MP1-3/PCM/Vorbis). On demuxe donc avec
//! `ogg` et on decode les paquets Opus avec `opus-rs`, en demandant DIRECTEMENT
//! 16 kHz en sortie (taux valide du decodeur Opus) : pas de resampler separe.
//!
//! La fonction est volontairement isolee derriere une seule entree publique
//! (`decode_ogg_opus_16k_mono`). Si la fidelite pure-Rust s'avere insuffisante
//! (falsification), on remplace l'implementation par libopus statique sans
//! toucher au reste du binaire.

use std::io::Cursor;
use std::path::Path;

use ogg::PacketReader;
use opus_rs::OpusDecoder;

/// Taux de sortie impose a whisper.
pub const TARGET_RATE: i32 = 16000;

#[derive(Debug)]
pub enum DecodeError {
    Io(String),
    NotOpus,
    Decode(String),
}

impl std::fmt::Display for DecodeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DecodeError::Io(e) => write!(f, "lecture audio: {e}"),
            DecodeError::NotOpus => write!(f, "le flux n'est pas de l'Ogg/Opus (pas d'en-tete OpusHead)"),
            DecodeError::Decode(e) => write!(f, "decodage Opus: {e}"),
        }
    }
}

/// Decode un fichier Ogg/Opus en PCM f32 mono 16 kHz.
///
/// Retourne les echantillons dans [-1.0, 1.0]. Un flux sans voix produit un
/// vecteur (quasi) silencieux mais valide : c'est whisper qui decidera qu'il
/// n'y a rien a transcrire, pas nous.
pub fn decode_ogg_opus_16k_mono<P: AsRef<Path>>(path: P) -> Result<Vec<f32>, DecodeError> {
    let bytes = std::fs::read(path).map_err(|e| DecodeError::Io(e.to_string()))?;
    decode_bytes(&bytes)
}

/// Variante sur octets en memoire (utile aux tests et a un futur pipeline sans
/// fichier temporaire).
pub fn decode_bytes(bytes: &[u8]) -> Result<Vec<f32>, DecodeError> {
    let mut reader = PacketReader::new(Cursor::new(bytes));

    // 1er paquet : OpusHead. On y lit le nombre de canaux et le pre-skip.
    let head = reader
        .read_packet()
        .map_err(|e| DecodeError::Io(e.to_string()))?
        .ok_or(DecodeError::NotOpus)?;
    if head.data.len() < 12 || &head.data[0..8] != b"OpusHead" {
        return Err(DecodeError::NotOpus);
    }
    let channels = head.data[9] as usize;
    // pre-skip : echantillons a jeter en tete, exprimes a 48 kHz. On les
    // ramene au taux de sortie (division par 3 pour 48k -> 16k).
    let pre_skip_48k = u16::from_le_bytes([head.data[10], head.data[11]]) as usize;
    let pre_skip_out = pre_skip_48k * (TARGET_RATE as usize) / 48000;

    // On decode toujours en mono : la parole Telegram est mono, et si un flux
    // arrivait en stereo le decodeur mono d'opus-rs downmixe deja.
    let dec_channels = if channels >= 2 { 1 } else { 1 };
    let mut decoder = OpusDecoder::new(TARGET_RATE, dec_channels)
        .map_err(|e| DecodeError::Decode(e.to_string()))?;

    let mut pcm: Vec<f32> = Vec::new();
    // Buffer de sortie : 120 ms a 16 kHz = 1920 echantillons/canal, marge x3.
    let mut frame = vec![0f32; 5760];

    let mut header_packets_seen = 1; // OpusHead deja consomme
    loop {
        let pkt = match reader.read_packet() {
            Ok(Some(p)) => p,
            Ok(None) => break,
            Err(e) => return Err(DecodeError::Io(e.to_string())),
        };
        // 2e paquet d'en-tete : OpusTags. On le saute.
        if header_packets_seen < 2 {
            header_packets_seen += 1;
            continue;
        }
        if pkt.data.is_empty() {
            continue;
        }
        match decoder.decode(&pkt.data, frame.len(), &mut frame) {
            Ok(n) => pcm.extend_from_slice(&frame[..n]),
            // Un paquet corrompu isole ne doit pas faire echouer tout le vocal.
            Err(_) => continue,
        }
    }

    if pcm.is_empty() {
        return Err(DecodeError::Decode("aucun echantillon decode".into()));
    }
    // Jeter le pre-skip en tete.
    if pre_skip_out < pcm.len() {
        pcm.drain(0..pre_skip_out);
    }
    Ok(pcm)
}
