// LA SOCKET DE LA PAGE, pour parler au moteur PENDANT qu'une page est ouverte.
//
// Le pont de dev est mono-client : chaque connexion devient LE client, et a sa
// fermeture le pont ne rend pas la main a la precedente
// (sidecar/src/dev-bridge.mjs l.78-79 et l.184-197, lu le 11/09). Un `rpc`
// ephemere appele pendant qu'une page est ouverte la rend donc SOURDE - plus
// d'evenement, plus de reponse - sans aucune erreur. Le decor passe par `rpc`
// AVANT chaque page ; pendant la page, on passe par SA socket.
//
// Deux pieces : un script d'init qui capture la socket de l'application, et un
// appel qui y envoie une requete puis lit la reponse dans les trames recues.
// Une reponse a un id que l'application n'a pas demande y est ignoree en
// silence (src/lib/agentHost.ts l.1338-1340). Premier usage : verify/accord.verif.mjs
// (qui garde sa copie) ; ce module sert les vecteurs du lot 1c.

/** Script d'init : garde la socket de l'application dans `window.__socketApp`. */
export const CAPTURE_SOCKET = () => {
  const Origine = window.WebSocket;
  window.WebSocket = class extends Origine {
    constructor(...a) {
      super(...a);
      window.__socketApp = this;
    }
  };
};

/** A appeler juste apres `launchPage`, AVANT `goto` : collecte les trames recues. */
export function suivreTrames(page) {
  const trames = [];
  page.on("websocket", (ws) => ws.on("framereceived", (f) => trames.push(String(f.payload))));
  return trames;
}

let idAppel = 800_000;

/**
 * Une requete au moteur par la socket de la PAGE ; sa reponse est lue dans les
 * trames. Rejette si le moteur repond une erreur, ou si rien ne vient.
 */
export async function parLaPage(page, trames, method, params, delaiMs = 10_000) {
  const id = ++idAppel;
  await page.evaluate(({ id, method, params }) => window.__socketApp.send(JSON.stringify({ id, method, params }) + "\n"), {
    id,
    method,
    params,
  });
  const fin = Date.now() + delaiMs;
  while (Date.now() < fin) {
    for (const t of trames)
      for (const l of t.split("\n")) {
        let m;
        try {
          m = JSON.parse(l);
        } catch {
          continue;
        }
        if (m.id === id) {
          if (!m.ok) throw new Error(`${method} : ${m.error?.message ?? "echec"}`);
          return m.result;
        }
      }
    await page.waitForTimeout(50);
  }
  throw new Error(`${method} : aucune reponse par la socket de la page`);
}
