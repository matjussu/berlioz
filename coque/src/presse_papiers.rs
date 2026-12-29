//! L'image du presse-papiers, seul droit de la page. WebKitGTK previent la page d'un collage d'image mais ne lui donne ni
//! fichier ni type (mesure du 29/12/2026, 2.52.6) : la coque la lit a sa place, par GTK qui est deja la et qui sait le
//! faire sous X11 comme sous Wayland. Une image seulement : ni texte, ni fichier, ni ecriture.
use base64::Engine;

/// La limite du service (`COLLEE_MAX`, service/src/images.mjs), et sa phrase.
pub const MAX: usize = 10 << 20;
const TROP_GRANDE: &str = "This image is too big: Berlioz takes up to 10 MB. Make it smaller, then paste it again.";

/// Le PNG en base64, tel que `image.coller` l'attend, ou rien.
pub fn rendre(png: Option<Vec<u8>>) -> Result<Option<String>, String> {
    match png {
        Some(o) if o.len() > MAX => Err(TROP_GRANDE.into()),
        Some(o) if o.starts_with(b"\x89PNG\r\n\x1a\n") => Ok(Some(base64::engine::general_purpose::STANDARD.encode(o))),
        _ => Ok(None),
    }
}

/// `async` : hors du fil de l'interface, qui doit rester libre pour que GTK reponde.
#[tauri::command(async)]
pub fn lire_image(app: tauri::AppHandle) -> Result<Option<String>, String> {
    rendre(lire(&app)?)
}

#[cfg(target_os = "linux")]
fn lire(app: &tauri::AppHandle) -> Result<Option<Vec<u8>>, String> {
    use std::sync::mpsc::channel;
    use std::time::Duration;
    const MUET: &str = "Berlioz can't read this image. Copy it again, then paste it.";
    let (dire, entendre) = channel();
    app.run_on_main_thread(move || {
        let presse_papiers = gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD);
        // Le PNG tel que l'application l'a donne ; a defaut, GTK convertit ce qu'elle propose (JPEG, BMP...).
        presse_papiers.request_contents(&gtk::gdk::Atom::intern("image/png"), move |presse_papiers, recu| {
            let octets = recu.data();
            if !octets.is_empty() {
                let _ = dire.send(Some(octets));
                return;
            }
            presse_papiers.request_image(move |_, image| {
                let _ = dire.send(image.and_then(|i| i.save_to_bufferv("png", &[]).ok()));
            });
        });
    })
    .map_err(|_| MUET.to_string())?;
    // L'application qui tient l'image peut ne jamais repondre.
    entendre.recv_timeout(Duration::from_secs(10)).map_err(|_| MUET.to_string())
}

/// Ailleurs, la page n'a que ce que son moteur lui donne.
#[cfg(not(target_os = "linux"))]
fn lire(_: &tauri::AppHandle) -> Result<Option<Vec<u8>>, String> {
    Ok(None)
}
