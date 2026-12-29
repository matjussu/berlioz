fn main() {
    // Declaree ici, la commande est refusee a toute page qui n'en a pas recu le droit.
    let droits = tauri_build::AppManifest::new().commands(&["lire_image"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(droits)).expect("coque: build")
}
