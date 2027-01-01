// Les fenetres branchees au service : la page elle-meme, et un WebSocket local protege par un jeton.
import { timingSafeEqual } from "node:crypto";
import http from "node:http";
import { WebSocketServer } from "ws";
import { PERDU, echec, evenement, lireRequete, reussite, taille, texte } from "./protocole.mjs";
import { FENETRE, servir } from "./servir.mjs";

// Une image collee de 10 Mo, en base64, et son enveloppe.
const RECU_MAX = 16 * 1024 * 1024;
const RETARD_MAX = 16 * 1024 * 1024;

function jetonJuste(recu, attendu) {
  const a = Buffer.from(recu ?? "");
  const b = Buffer.from(attendu);
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export async function ouvrirFenetres({ port, jeton, agents, etat, plus = {}, fenetre = FENETRE, accueil = () => [] }) {
  const fenetres = new Map(); // ws -> noms des terminaux attaches
  const serveur = http.createServer(servir(fenetre));
  const wss = new WebSocketServer({ noServer: true, maxPayload: RECU_MAX });

  serveur.on("upgrade", (req, prise, tete) => {
    let recu = null;
    try { recu = new URL(req.url, "http://127.0.0.1").searchParams.get("jeton"); } catch { /* refuse plus bas */ }
    if (!jetonJuste(recu, jeton)) {
      prise.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, prise, tete, (ws) => wss.emit("connection", ws));
  });

  const nom = (p) => texte(p, "nom");
  const methodes = {
    ...plus,
    "service.etat": () => etat(),
    "agents.lister": () => agents.lister(),
    "agent.ouvrir": (p) => agents.ouvrir(p),
    "dossier.examiner": (p) => agents.examiner(texte(p, "chemin")),
    "agent.nommer": (p) => agents.nommer(nom(p), p.nom_affiche),
    "agent.retirer": async (p) => { await agents.retirer(nom(p)); },
    "agent.eteindre": (p) => agents.eteindre(nom(p)),
    "agent.rallumer": (p) => agents.rallumer(nom(p)),
    "agent.ecrire": async (p) => { await agents.ecrire(nom(p), texte(p, "texte"), { entree: p.entree !== false, devant: true }); },
    // Le tampon et l'inscription se font dans le meme geste : ni trou, ni doublon.
    "terminal.attacher": (p, attaches) => {
      agents.tailler(nom(p), taille(p, "colonnes"), taille(p, "lignes"));
      const tampon = agents.tampon(p.nom);
      attaches.add(p.nom);
      return { tampon };
    },
    "terminal.detacher": (p, attaches) => { attaches.delete(nom(p)); },
    "terminal.frappe": (p) => { agents.frapper(nom(p), texte(p, "donnees")); },
    "terminal.taille": (p) => { agents.tailler(nom(p), taille(p, "colonnes"), taille(p, "lignes")); },
  };

  wss.on("connection", (ws) => {
    const attaches = new Set();
    // Ce qui a ete dit avant qu'elle s'ouvre, et qui vaut toujours. Lu avant de l'inscrire : elle ne l'a pas deux fois.
    const dits = accueil();
    fenetres.set(ws, attaches);
    ws.on("close", () => fenetres.delete(ws));
    for (const [event, params] of dits) ws.send(evenement(event, params));
    ws.on("error", () => ws.terminate());
    ws.on("message", (brut) => {
      let requete;
      try {
        requete = lireRequete(brut.toString());
        const { id, method, params } = requete;
        if (!Object.hasOwn(methodes, method)) throw new Error(PERDU);
        const r = methodes[method](params, attaches);
        // Une reponse immediate part avant tout evenement qui la suit.
        if (r instanceof Promise) r.then((v) => ws.send(reussite(id, v)), (e) => ws.send(echec(id, e)));
        else ws.send(reussite(id, r));
      } catch (e) {
        ws.send(echec(requete?.id ?? e.id, e));
      }
    });
  });

  await new Promise((ok, non) => serveur.once("error", non).listen(port, "127.0.0.1", ok));

  return {
    port: serveur.address().port,
    emettre(event, params) {
      const message = evenement(event, params);
      for (const [ws, attaches] of fenetres) {
        if (event === "terminal.sortie" && !attaches.has(params.nom)) continue;
        // Une fenetre qui ne lit plus ne doit pas faire gonfler le service : elle se rebranchera.
        if (ws.bufferedAmount > RETARD_MAX) ws.terminate();
        else ws.send(message);
      }
    },
    fermer() {
      for (const ws of fenetres.keys()) ws.terminate();
      serveur.close();
    },
  };
}
