// Où est le service, et avec quel jeton. Deux sources, dans cet ordre :
//   1. l'adresse de la page (?port=8793&jeton=...), posée à la main ou par le
//      formulaire de l'écran « service injoignable » ;
//   2. en développement, service.json, que le service écrit à son démarrage (lu par vite).
// La fenêtre construite ne va pas chercher le jeton : qui l'ouvre le met dans l'adresse. Son port
// est celui d'où elle vient, quand c'est le service qui la sert.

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
  if (import.meta.env.DEV && (page.port === undefined || page.jeton === undefined)) {
    try {
      const r = await fetch("/__berlioz/service.json");
      if (r.ok) fichier = await r.json();
    } catch {
      // Pas de service.json : le formulaire prend le relais.
    }
  }
  return {
    port: page.port ?? fichier.port ?? ((!import.meta.env.DEV && Number(window.location.port)) || PORT_DEFAUT),
    jeton: page.jeton ?? fichier.jeton ?? "",
  };
}

/** Pourquoi la liaison ne se fait pas : personne au bout, ou quelqu'un qui refuse ce jeton. Le
 *  navigateur ne le dit pas d'un WebSocket refusé ; la page servie sur le même port, si. */
export type Motif = "absent" | "refuse" | "sans-jeton";

export async function motifCoupure(): Promise<Motif> {
  const { port, jeton } = await lireConnexion();
  try {
    await fetch(`http://127.0.0.1:${port}/`, { method: "HEAD", mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(3000) });
  } catch {
    return "absent";
  }
  return jeton ? "refuse" : "sans-jeton";
}

export async function adresseService(): Promise<string> {
  const { port, jeton } = await lireConnexion();
  return `ws://127.0.0.1:${port}/?jeton=${encodeURIComponent(jeton)}`;
}
