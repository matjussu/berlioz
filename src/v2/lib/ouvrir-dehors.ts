/** Ouvre une adresse dans le navigateur de l'utilisateur, jamais dans la fenêtre de Berlioz : la coque
 *  refuse la nouvelle fenêtre et passe l'adresse au système. */
export function ouvrirDehors(url: string): void {
  window.open(url, "_blank", "noopener");
}
