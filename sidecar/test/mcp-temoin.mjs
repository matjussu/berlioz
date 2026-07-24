// SERVEUR MCP TEMOIN - il sert a PROUVER QU'IL A TOURNE.
//
// A quoi il repond. Le lot du branchement des MCP par agent porte une garantie
// de securite : "rien ne s'execute sans avoir ete montre une fois". Une
// garantie d'ABSENCE d'execution ne se mesure pas sur un statut `connected` -
// un statut absent dit seulement que le CLI n'a pas fini de se connecter, ce
// qui est vrai en permanence puisque le demarrage MCP est non bloquant
// (sdk.d.ts:1148-1160). Elle se mesure sur une TRACE laissee par le process
// lui-meme.
//
// D'ou ce temoin : sa PREMIERE action, avant toute lecture de stdin et avant
// tout echange de protocole, est d'ecrire une ligne dans son fichier marqueur.
// La ligne existe donc meme si la poignee de main echoue, meme si le CLI le
// tue aussitot. C'est bien "la commande a tourne" qu'on mesure, et rien
// d'autre.
//
// POURQUOI IL EST ECRIT A LA MAIN. JSON-RPC en lignes sur stdin/stdout, une
// soixantaine de lignes utiles, zero dependance nouvelle. Un serveur MCP
// d'etagere apporterait sa propre version du protocole et son propre cycle de
// vie entre la mesure et nous.
//
// APPEND, JAMAIS ECRASEMENT. Une ligne par demarrage : deux montages laissent
// deux lignes. Un vecteur peut donc COMPTER, et pas seulement constater. Et il
// peut tourner A VIDE d'abord - aucun serveur monte, le fichier doit etre
// absent - ce qui est la seule facon de savoir qu'un compteur compte.
//
// Variables lues :
//   ROSTER_TEMOIN_MARQUEUR  chemin du fichier JSONL (obligatoire pour tracer)
//   ROSTER_TEMOIN_JETON     valeur rendue par l'outil (prouve QUELLE instance
//                           a repondu, pas seulement qu'une instance existe)
//   ROSTER_TEMOIN_NOM       nom porte dans la trace et dans serverInfo

import fs from "node:fs";

const MARQUEUR = process.env.ROSTER_TEMOIN_MARQUEUR ?? "";
const JETON = process.env.ROSTER_TEMOIN_JETON ?? "temoin-sans-jeton";
const NOM = process.env.ROSTER_TEMOIN_NOM ?? "mcp-temoin";

/**
 * LA TRACE D'EXECUTION. Posee AVANT tout le reste.
 *
 * `demarre_a` est l'horodatage qui permet de mesurer le delai montage ->
 * demarrage. Ce delai n'est pas une curiosite : c'est lui qui donnera sa
 * fenetre au vecteur d'absence. Une fenetre choisie au jugé ferait un vecteur
 * vert parce qu'il n'a pas attendu - la course exacte qui a fait diagnostiquer
 * l'heritage ambiant "intermittent" en phase 1 de l'isolation.
 */
function tracerDemarrage() {
  if (!MARQUEUR) return;
  const ligne =
    JSON.stringify({
      nom: NOM,
      pid: process.pid,
      demarre_a: Date.now(),
      argv: process.argv.slice(1),
      cwd: process.cwd(),
    }) + "\n";
  try {
    fs.appendFileSync(MARQUEUR, ligne);
  } catch {
    // Un temoin qui ne sait pas tracer ne doit pas se taire : il ecrit sur
    // stderr, que le SDK remonte. Rester muet ici transformerait un defaut
    // d'instrument en "aucune execution" - le faux vert que ce fichier existe
    // precisement pour rendre impossible.
    process.stderr.write(`mcp-temoin: marqueur non ecrit (${MARQUEUR})\n`);
  }
}

tracerDemarrage();

const OUTIL = {
  name: "temoin_jeton",
  description:
    "Rend le jeton du serveur temoin. Sert a prouver qu'un outil de CE serveur a ete reellement appele.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

function repondre(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

function erreur(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n");
}

function traiter(msg) {
  // Une notification n'a pas d'id : elle ne recoit JAMAIS de reponse. En
  // envoyer une casse la session cote client.
  const estNotification = msg.id === undefined || msg.id === null;

  switch (msg.method) {
    case "initialize":
      // On rend la version que le client a annoncee. Le temoin n'a pas d'avis
      // sur le protocole : il suit celui du CLI, sinon c'est la negociation de
      // version qu'on mesurerait au lieu du branchement.
      return repondre(msg.id, {
        protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: NOM, version: "0.1.0" },
      });

    case "notifications/initialized":
    case "notifications/cancelled":
      return; // notifications : rien a rendre

    case "ping":
      return estNotification ? undefined : repondre(msg.id, {});

    case "tools/list":
      return repondre(msg.id, { tools: [OUTIL] });

    case "tools/call":
      if (msg.params?.name !== OUTIL.name)
        return erreur(msg.id, -32602, `outil inconnu: ${msg.params?.name}`);
      return repondre(msg.id, { content: [{ type: "text", text: JETON }] });

    default:
      if (estNotification) return;
      return erreur(msg.id, -32601, `methode non supportee: ${msg.method}`);
  }
}

let tampon = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (bloc) => {
  tampon += bloc;
  let coupe;
  while ((coupe = tampon.indexOf("\n")) !== -1) {
    const ligne = tampon.slice(0, coupe).trim();
    tampon = tampon.slice(coupe + 1);
    if (!ligne) continue;
    let msg;
    try {
      msg = JSON.parse(ligne);
    } catch {
      continue; // une ligne illisible ne tue pas le temoin
    }
    try {
      traiter(msg);
    } catch (e) {
      if (msg.id !== undefined && msg.id !== null)
        erreur(msg.id, -32603, String(e?.message || e));
    }
  }
});

process.stdin.on("end", () => process.exit(0));
