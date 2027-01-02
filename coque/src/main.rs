//! La fenetre native de Berlioz : un cadre autour de la page que sert le service.
//!
//! La page vient d'une adresse, pas du paquet. Elle n'a qu'un droit sur la machine : lire l'image du presse-papiers
//! (presse_papiers.rs). Aucun plugin n'est charge. Fermer la fenetre n'arrete que la fenetre.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod presse_papiers;
mod service;

use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU16, Ordering};
use std::sync::Arc;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};

const FENETRE: &str = "berlioz";

#[derive(Debug, PartialEq)]
enum Destination {
    Ici,
    Reessayer,
    Navigateur,
    Nulle,
}

/// Ou mene une adresse demandee par la page. `port` : celui du service, 0 tant qu'il n'est pas joint.
fn destination(url: &Url, port: u16) -> Destination {
    let interne = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
    match url.scheme() {
        _ if interne && url.path() == "/reessayer" => Destination::Reessayer,
        _ if interne => Destination::Ici,
        "http" if port != 0 && url.host_str() == Some("127.0.0.1") && url.port_or_known_default() == Some(port) => Destination::Ici,
        "http" | "https" => Destination::Navigateur,
        _ => Destination::Nulle,
    }
}

/// Dans le navigateur de l'utilisateur. L'adresse est un argument, jamais une ligne de commande.
fn ouvrir_dehors(url: &Url) {
    let programme = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    if let Ok(mut enfant) = Command::new(programme).arg(url.as_str()).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() {
        std::thread::spawn(move || enfant.wait());
    }
}

/// Le seul droit de la page, pour la seule adresse du service : ni les pages de la coque, ni un autre port.
fn droit(port: u16) -> String {
    serde_json::json!({
        "identifier": format!("page-{port}"), "windows": [FENETRE], "local": false,
        "remote": { "urls": [format!("http://127.0.0.1:{port}")] }, "permissions": ["allow-lire-image"],
    })
    .to_string()
}

/// Hors du fil de l'interface : le service peut mettre plusieurs secondes a demarrer.
fn rejoindre(app: AppHandle, port: Arc<AtomicU16>) {
    std::thread::spawn(move || {
        let Some(fenetre) = app.get_webview_window(FENETRE) else { return };
        let page = match service::rejoindre() {
            Ok(c) => {
                if port.swap(c.port, Ordering::Relaxed) != c.port {
                    // Sans ce droit, la page marche : elle ne pourra pas coller d'image, et le dira.
                    let _ = app.add_capability(droit(c.port));
                }
                Url::parse(&format!("http://127.0.0.1:{0}/?port={0}&jeton={1}", c.port, c.jeton)).ok()
            }
            Err(p) => fenetre.url().ok().and_then(|u| u.join("/panne.html").ok()).map(|mut u| {
                u.query_pairs_mut().append_pair("quoi", &p.quoi).append_pair("faire", &p.faire);
                u
            }),
        };
        if let Some(page) = page {
            let _ = fenetre.navigate(page);
        }
    });
}

/// Ouverte depuis le Finder, l'application d'un Mac n'a aucun des reglages de Berlioz : elle passe la main a
/// la commande `berlioz`, dont l'installation a ecrit le chemin dans l'application, et qui la relance avec eux.
#[cfg(target_os = "macos")]
fn par_la_commande() {
    use std::os::unix::process::CommandExt;
    if std::env::var_os("BERLIOZ_COMMANDE").is_some() {
        return;
    }
    let Ok(moi) = std::env::current_exe() else { return };
    let Some(commande) = moi.ancestors().nth(2).and_then(|c| std::fs::read_to_string(c.join("Resources/commande")).ok()) else { return };
    // Ne revient qu'en cas d'echec : la fenetre dit alors ce qui manque.
    let _ = Command::new(commande.trim_end_matches('\n')).env("BERLIOZ_COQUE", moi).exec();
}

fn main() {
    #[cfg(target_os = "macos")]
    par_la_commande();
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![presse_papiers::lire_image])
        .setup(|app| {
            let port = Arc::new(AtomicU16::new(0));
            let (poignee, port_nav, port_neuve) = (app.handle().clone(), port.clone(), port.clone());
            WebviewWindowBuilder::new(app, FENETRE, WebviewUrl::App("index.html".into()))
                .title("Berlioz")
                .inner_size(1280.0, 820.0)
                .min_inner_size(720.0, 480.0)
                // Un lien suivi dans la page, puis un lien qui demande une nouvelle fenetre : meme tri.
                .on_navigation(move |url| match destination(url, port_nav.load(Ordering::Relaxed)) {
                    Destination::Ici => true,
                    Destination::Reessayer => {
                        rejoindre(poignee.clone(), port_nav.clone());
                        false
                    }
                    Destination::Navigateur => {
                        ouvrir_dehors(url);
                        false
                    }
                    Destination::Nulle => false,
                })
                // La page du service, elle, ne sort jamais : son adresse porte le jeton.
                .on_new_window(move |url, _| {
                    if destination(&url, port_neuve.load(Ordering::Relaxed)) == Destination::Navigateur {
                        ouvrir_dehors(&url);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            rejoindre(app.handle().clone(), port);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the Berlioz window can't open");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chaque_adresse_a_sa_destination() {
        let vers = |u: &str, port| destination(&Url::parse(u).unwrap(), port);
        for u in ["http://127.0.0.1:8791/?port=8791&jeton=x", "http://127.0.0.1:8791/v2.html", "tauri://localhost/panne.html?quoi=x"] {
            assert_eq!(vers(u, 8791), Destination::Ici, "{u}");
        }
        assert_eq!(vers("tauri://localhost/reessayer", 0), Destination::Reessayer);
        for u in ["https://github.com/", "http://127.0.0.1:3000/", "https://127.0.0.1:8791/", "http://127.0.0.1.exemple.org:8791/", "http://exemple.org/reessayer", "http://127.0.0.1:8791@exemple.org/"] {
            assert_eq!(vers(u, 8791), Destination::Navigateur, "{u}");
        }
        for u in ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "about:blank", "ssh://x", "mailto:a@b"] {
            assert_eq!(vers(u, 8791), Destination::Nulle, "{u}");
        }
        // Avant d'avoir joint le service, aucune adresse locale n'est la sienne.
        assert_eq!(vers("http://127.0.0.1:80/", 0), Destination::Navigateur);
    }

    /// Un dossier a ce test, retire meme s'il echoue.
    struct Jetable(std::path::PathBuf);
    impl Drop for Jetable {
        fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
    }

    /// Un repondeur qui accepte toute commande : ce qui est refuse l'est par le controle des droits de Tauri.
    #[test]
    fn seule_la_page_du_service_lit_une_image() {
        let app = tauri::test::mock_builder().invoke_handler(|demande| { demande.resolver.resolve("image"); true }).build(tauri::generate_context!()).unwrap();
        // Sans lui, Tauri cree le dossier de la fenetre dans le vrai dossier de donnees de l'utilisateur.
        let donnees = Jetable(std::env::temp_dir().join(format!("bz-coque-donnees-{}", std::process::id())));
        let fenetre = |nom: &str| WebviewWindowBuilder::new(&app, nom, WebviewUrl::App("index.html".into())).data_directory(donnees.0.clone()).build().unwrap();
        let (la_notre, une_autre) = (fenetre(FENETRE), fenetre("autre"));
        assert!(donnees.0.is_dir(), "le dossier jetable sert");
        let demander = |fenetre: &tauri::WebviewWindow<tauri::test::MockRuntime>, commande: &str, page: &str| {
            let (rappel, erreur) = (tauri::ipc::CallbackFn(0), tauri::ipc::CallbackFn(1));
            tauri::test::get_ipc_response(fenetre, tauri::webview::InvokeRequest {
                cmd: commande.into(), callback: rappel, error: erreur, url: page.parse().unwrap(),
                body: Default::default(), headers: Default::default(), invoke_key: tauri::test::INVOKE_KEY.into(),
            }).is_ok()
        };
        let page = "http://127.0.0.1:8791/?port=8791&jeton=x";
        assert!(!demander(&la_notre, "lire_image", page), "avant d'avoir joint le service");
        app.add_capability(droit(8791)).unwrap();
        assert!(demander(&la_notre, "lire_image", page));
        assert!(demander(&la_notre, "lire_image", "http://127.0.0.1:8791/v2.html#accueil"));
        for u in ["http://127.0.0.1:8792/", "http://127.0.0.1/", "https://127.0.0.1:8791/", "http://localhost:8791/", "http://exemple.org:8791/", "tauri://localhost/panne.html"] {
            assert!(!demander(&la_notre, "lire_image", u), "{u}");
        }
        assert!(!demander(&une_autre, "lire_image", page), "une autre fenetre");
        for c in ["autre", "plugin:app|version", "plugin:event|emit"] {
            assert!(!demander(&la_notre, c, page), "{c}");
        }
    }

    #[test]
    fn une_image_png_de_dix_mo_au_plus() {
        let png = |taille: usize| { let mut o = b"\x89PNG\r\n\x1a\n".to_vec(); o.resize(taille, 7); Some(o) };
        assert_eq!(presse_papiers::rendre(png(9)).unwrap().unwrap(), "iVBORw0KGgoH");
        assert!(presse_papiers::rendre(png(presse_papiers::MAX)).unwrap().is_some());
        assert!(presse_papiers::rendre(png(presse_papiers::MAX + 1)).unwrap_err().starts_with("This image is too big"));
        assert_eq!(presse_papiers::rendre(None), Ok(None));
        assert_eq!(presse_papiers::rendre(Some(b"<svg/>".to_vec())), Ok(None));
    }

    /// Un port tenu par un autre programme, un ancien service.json : sans porte, rien n'est joint.
    #[test]
    fn sans_porte_locale_pas_de_jeton() {
        let d = std::env::temp_dir().join(format!("bz-coque-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("service.json"), r#"{"port":8791,"jeton":"abc123","pid":1}"#).unwrap();
        assert!(service::joindre(&d).is_none());
        let porte = std::os::unix::net::UnixListener::bind(d.join("service.sock")).unwrap();
        let c = service::joindre(&d).unwrap();
        assert_eq!((c.port, c.jeton.as_str()), (8791, "abc123"));
        std::fs::write(d.join("service.json"), r#"{"port":8791,"jeton":"a&b=c"}"#).unwrap();
        assert!(service::joindre(&d).is_none());
        drop(porte);
        assert!(service::joindre(&d).is_none());
        std::fs::remove_dir_all(&d).unwrap();
    }
}
