// Où est le service, et avec quel jeton. Deux sources, dans cet ordre :
//   1. l'adresse de la page (?port=8793&jeton=...), posée à la main ou par le
//      formulaire de l'écran « service injoignable » ;
//   2. service.json, que le service écrit à son démarrage (lu par vite).

const PORT_DEFAUT = 8791;

export type Connexion = { port: number; jeton: string };

export function connexionDeLaPage(recherche = window.location.search): Partial<Connexion> {
  const q = new URLSearchParams(recherche);
  const port = Number(q.get("port"));
  return { port: port > 0 ? port : undefined, jeton: q.get("jeton") ?? undefined };
}

export async function lireConnexion(): Promise<Connexion> {
  const page = connexionDeLaPage();
  let fichier: Partial<Connexion> = {};
  if (page.port === undefined || page.jeton === undefined) {
    try {
      const r = await fetch("/__berlioz/service.json");
      if (r.ok) fichier = await r.json();
    } catch {
      // Pas de service.json : le formulaire prend le relais.
    }
  }
  return {
    port: page.port ?? fichier.port ?? PORT_DEFAUT,
    jeton: page.jeton ?? fichier.jeton ?? "",
  };
}

export async function adresseService(): Promise<string> {
  const { port, jeton } = await lireConnexion();
  return `ws://127.0.0.1:${port}/?jeton=${encodeURIComponent(jeton)}`;
}
