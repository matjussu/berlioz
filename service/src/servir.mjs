// La fenetre construite par `pnpm build`, servie en HTTP sur le port du service. Ce port repond a tout
// compte de la machine : le jeton n'y est jamais donne. Qui ouvre la fenetre le lit dans service.json
// et le passe dans l'adresse (?jeton=...), que la page seule relit.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FENETRE = fileURLToPath(new URL("../../dist-v2", import.meta.url));
const PAGE = "v2.html";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".woff": "font/woff", ".woff2": "font/woff2",
};

// Le fichier demande, ou null. Le chemin reel tranche : ni « .. », ni encodage, ni lien ne sort du dossier.
export function fichierDemande(dossier, adresse) {
  try {
    // Lu tel quel : `URL` prendrait « //a.js » pour un nom de machine et effacerait les « .. ».
    const chemin = decodeURIComponent(adresse.split("?")[0]);
    if (!chemin.startsWith("/")) return null;
    const nom = chemin === "/" ? PAGE : chemin.slice(1);
    if (!Object.hasOwn(TYPES, path.extname(nom)) || nom.split("/").some((n) => !n || n.startsWith("."))) return null;
    const racine = fs.realpathSync(dossier);
    const vrai = fs.realpathSync(path.join(racine, nom));
    return vrai === path.join(racine, nom) && fs.statSync(vrai).isFile() ? { fichier: vrai, type: TYPES[path.extname(vrai)], page: !nom.startsWith("assets/") } : null;
  } catch {
    return null; // absent, adresse illisible, octet nul
  }
}

// Rien que ce service. Deux ouvertures, mesurees le 29/12/2026 sur tous les ecrans : le terminal (xterm)
// ecrit ses styles dans la page ; les images d'artefact et les nuages du ciel sont en `data:`.
const politique = (port) => [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data:",
  `connect-src ws://127.0.0.1:${port} http://127.0.0.1:${port}`, "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");

export const servir = (dossier) => (req, res) => {
  const rendre = (code, corps = "", entetes = {}) => {
    res.writeHead(code, {
      "content-type": "text/plain; charset=utf-8", "content-length": Buffer.byteLength(corps), "cache-control": "no-store",
      "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-frame-options": "DENY",
      "content-security-policy": politique(req.socket.localPort), ...entetes,
    });
    res.end(req.method === "HEAD" ? undefined : corps);
  };
  if (req.method !== "GET" && req.method !== "HEAD") return rendre(405, "", { allow: "GET, HEAD" });
  const f = fichierDemande(dossier, req.url);
  if (!f) {
    const construite = fs.existsSync(path.join(dossier, PAGE));
    return rendre(404, construite ? "Not found.\n" : "The Berlioz window is missing. Run the Berlioz installer again. From the sources: pnpm build.\n");
  }
  fs.readFile(f.fichier, (e, corps) => {
    if (e) return rendre(404, "Not found.\n");
    // Les noms de `assets/` portent leur empreinte ; la page, elle, change a chaque construction.
    rendre(200, corps, { "content-type": f.type, ...(f.page ? {} : { "cache-control": "max-age=31536000, immutable" }) });
  });
};
