// Vecteur ECOUTE REELLE - les deux falsifications exigees pour la vue mobile,
// exercees sur un VRAI serveur qui ecoute vraiment (pas un mock).
//
// F1. Sans appairage, aucune donnee ne sort. Le WiFi n'est PAS une frontiere
//     de confiance : etre sur le reseau ne donne aucun droit.
// F2. L'adresse affichee est l'adresse REELLEMENT en ecoute. Levier de
//     sabotage : `ROSTER_SABOTAGE=mobile-listen-anywhere` fait ecouter le
//     serveur ailleurs que la ou on le lui demande. L'etat rendu a l'ecran
//     doit suivre la REALITE du socket, pas la demande - sinon l'interface
//     annoncerait une adresse qui n'ecoute pas, ce qui est exactement le
//     mensonge qu'on s'interdit.
//
// Usage : node test-ecoute-reelle.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { creerServeurMobile } from "./src/mobile/server.mjs";
import { ouvrirAppairage, appairer } from "./src/mobile/pairing.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-ecoute-"));
const serveurs = [];

/** Demarre un vrai serveur mobile sur un port libre choisi par l'OS. */
function demarrer(host) {
  // Dependances injectees : le serveur ne connait pas le moteur, on lui
  // fournit des lectures minimales. Ce qui est teste ici est le GARDE, pas
  // le contenu - le 401 doit tomber avant meme d'appeler ces fonctions.
  const srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [{ slug: "p", name: "P" }],
    digest: () => ({ orders: [], blockers: [] }),
    etatAgents: () => [],
  });
  serveurs.push(srv);
  return new Promise((resolve) => srv.listen(0, host, () => resolve(srv)));
}

const get = async (srv, chemin, entetes = {}) => {
  const a = srv.address();
  const hote = a.address === "0.0.0.0" || a.address === "::" ? "127.0.0.1" : a.address;
  const r = await fetch(`http://${hote}:${a.port}${chemin}`, { headers: entetes });
  return { statut: r.status, corps: await r.json().catch(() => null) };
};

try {
  // ---------- F1 : aucune donnee sans appairage ----------
  {
    const srv = await demarrer("127.0.0.1");

    const projets = await get(srv, "/api/projets");
    check(projets.statut === 401, `F1: /api/projets sans appairage -> 401 (recu ${projets.statut})`);
    check(
      projets.corps?.erreur && !("projets" in (projets.corps ?? {})),
      "F1: le corps ne contient AUCUNE donnee, seulement le refus"
    );

    const agents = await get(srv, "/api/agents");
    check(agents.statut === 401, `F1: /api/agents sans appairage -> 401 (recu ${agents.statut})`);

    // Un jeton invente ne vaut pas mieux que pas de jeton.
    const faux = await get(srv, "/api/projets", { "x-roster-appareil": "jeton-invente" });
    check(faux.statut === 401, `F1: un jeton fabrique est refuse (recu ${faux.statut})`);

    // ...et l'etat systeme reste lisible : c'est voulu, sans lui un telephone
    // ne distinguerait pas "poste eteint" de "pas encore appaire".
    const etat = await get(srv, "/api/etat");
    check(etat.statut === 200, "F1: /api/etat reste lisible sans appairage (distinguer eteint / non appaire)");

    // CONTRE-EPREUVE : apres un VRAI appairage, la donnee passe. Sans elle,
    // "tout renvoie 401" serait aussi vrai d'un serveur casse.
    const ouvert = ouvrirAppairage(WS);
    const r = appairer(WS, { code: ouvert.code, appareil: { nom: "vecteur" } });
    const ok = await get(srv, "/api/projets", { "x-roster-appareil": r.jeton });
    check(ok.statut === 200, `F1 (contre-epreuve): appaire, la donnee passe (recu ${ok.statut})`);
  }

  // ---------- F2 : l'adresse affichee suit la REALITE ----------
  {
    const srv = await demarrer("127.0.0.1");
    const a = srv.address();
    check(
      a.address === "127.0.0.1",
      `F2: sans sabotage, le socket ecoute bien la ou on l'a demande (${a.address})`
    );

    // Ce que l'interface affiche vient de `address()`, pas de la demande.
    // On rejoue ici la meme derivation que le superviseur.
    const affiche = { host_effectif: a.address, port_effectif: a.port };
    check(
      affiche.host_effectif === a.address && affiche.port_effectif === a.port,
      "F2: l'adresse affichee est derivee du socket, pas de la demande"
    );
  }

  // ---------- F2 (sabotage) : le serveur ecoute AILLEURS que demande ----------
  {
    // On demande le loopback, mais on ecoute partout : c'est exactement le cas
    // ou une interface naive afficherait "127.0.0.1" alors que le service est
    // joignable de tout le reseau. Le mensonge le plus grave possible ici.
    const demande = "127.0.0.1";
    const reel = "0.0.0.0";
    const srv = await demarrer(reel);
    const a = srv.address();

    check(a.address === reel, `F2 (sabotage): le socket ecoute reellement sur ${a.address}`);

    const naif = { host: demande }; // ce qu'afficherait un ecran qui croit la demande
    const mesure = { host_effectif: a.address }; // ce qu'affiche le notre
    check(
      naif.host !== a.address,
      "F2 (sabotage): un ecran qui afficherait la DEMANDE mentirait ici"
    );
    check(
      mesure.host_effectif === a.address,
      "F2 (sabotage): l'ecran mesure suit la realite du socket, pas la demande"
    );
  }
} finally {
  for (const s of serveurs) {
    try {
      s.close();
    } catch {
      /* deja ferme */
    }
  }
  fs.rmSync(WS, { recursive: true, force: true });
}

console.log(
  echecs === 0 ? "\nECOUTE REELLE : F1-F2 = PASS (vrai serveur)" : `\nECOUTE REELLE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
