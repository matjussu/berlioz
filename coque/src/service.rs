//! Joindre le service de Berlioz, ou le lancer par son propre geste `demarrer`.
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpStream};
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;
use std::{env, fs};

/// Ce qui empeche d'ouvrir Berlioz, et le geste a faire.
#[derive(Debug, PartialEq)]
pub struct Panne {
    pub quoi: String,
    pub faire: String,
}

fn panne<T>(quoi: impl Into<String>, faire: impl Into<String>) -> Result<T, Panne> {
    Err(Panne { quoi: quoi.into(), faire: faire.into() })
}

pub struct Connexion {
    pub port: u16,
    pub jeton: String,
}

fn variable(nom: &str) -> Option<PathBuf> {
    env::var_os(nom).filter(|v| !v.is_empty()).map(PathBuf::from)
}

/// Le service qui tourne sur ce dossier. Sa porte locale fait foi : seul l'utilisateur ecrit dans ce
/// dossier, alors qu'un autre programme peut avoir repris le port ; le jeton ne lui serait pas donne.
pub fn joindre(dossier: &Path) -> Option<Connexion> {
    UnixStream::connect(dossier.join("service.sock")).ok()?;
    let lu: serde_json::Value = serde_json::from_slice(&fs::read(dossier.join("service.json")).ok()?).ok()?;
    let jeton = lu["jeton"].as_str().filter(|j| !j.is_empty() && j.bytes().all(|c| c.is_ascii_alphanumeric()))?;
    Some(Connexion { port: u16::try_from(lu["port"].as_u64()?).ok()?, jeton: jeton.into() })
}

/// Par la commande `berlioz`, qui connait seule Node, le service et leur environnement.
fn lancer(commande: &Path) -> Result<(), Panne> {
    match Command::new(commande).arg("demarrer").stdin(Stdio::null()).output() {
        Err(e) => panne("La commande de Berlioz ne se lance pas.", format!("{} : {e}. Relance l'installation de Berlioz.", commande.display())),
        Ok(s) if s.status.success() => Ok(()),
        Ok(s) => {
            let dit = String::from_utf8_lossy(&s.stderr);
            let phrase = dit.lines().rev().find_map(|l| l.strip_prefix("Berlioz : "));
            panne("Le service de Berlioz ne démarre pas.", phrase.or(dit.lines().last()).unwrap_or("Il n'a rien dit."))
        }
    }
}

fn page_servie(port: u16) -> bool {
    let essai = || -> std::io::Result<bool> {
        let mut prise = TcpStream::connect((Ipv4Addr::LOCALHOST, port))?;
        prise.set_read_timeout(Some(Duration::from_secs(5)))?;
        prise.write_all(b"HEAD / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")?;
        let mut debut = [0; 12];
        prise.read_exact(&mut debut)?;
        Ok(&debut == b"HTTP/1.1 200")
    };
    essai().unwrap_or(false)
}

pub fn rejoindre() -> Result<Connexion, Panne> {
    let (Some(commande), Some(dossier)) = (variable("BERLIOZ_COMMANDE"), variable("BERLIOZ_DOSSIER")) else {
        return panne("Berlioz ne trouve pas ses réglages de lancement.", "Ouvre-le par la commande « berlioz » ou par son entrée dans le menu. S'il ne s'ouvre toujours pas, relance son installation.");
    };
    let connexion = match joindre(&dossier) {
        Some(c) => c,
        None => {
            lancer(&commande)?;
            match joindre(&dossier) {
                Some(c) => c,
                None => return panne("Le service de Berlioz ne répond pas.", format!("Détail : {}", dossier.join("service.log").display())),
            }
        }
    };
    if !page_servie(connexion.port) {
        return panne("La page de Berlioz est introuvable.", "Relance l'installation de Berlioz, puis réessaie.");
    }
    Ok(connexion)
}
