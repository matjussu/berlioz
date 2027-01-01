#!/usr/bin/env node
// Appele par le harnais a chaque moment cle, et par sa ligne d'etat (argument « ligne-etat »).
// Transmet au service ce qu'il recoit sur son entree et rend la reponse du service.
// Il tourne a chaque outil : aucune dependance, et il ne bloque jamais l'agent. Si le service
// ne repond pas, il laisse passer et range le signal dans la file d'attente.
const fs = require("node:fs");
const net = require("node:net");

const DELAI = 1000;
const LONGUEUR = 4000;
const MESSAGE = 20_000; // un message entre agents va entier au courrier, qui le borne lui-meme (TEXTE_MAX)
const ligneEtat = process.argv[2] === "ligne-etat";
const { BERLIOZ_PORTE, BERLIOZ_AGENT, BERLIOZ_LANCEMENT, BERLIOZ_ATTENTE, BERLIOZ_LIGNE_ETAT } = process.env;

let brut = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (brut += d)).on("end", () => {
  // La ligne d'etat de l'utilisateur ne depend pas du service : elle part en premier.
  if (ligneEtat && BERLIOZ_LIGNE_ETAT) rendreLaMain();
  if (BERLIOZ_PORTE && BERLIOZ_AGENT) transmettre();
});

function rendreLaMain() {
  const { spawn } = require("node:child_process");
  const f = spawn(BERLIOZ_LIGNE_ETAT, { shell: true, stdio: ["pipe", "inherit", "inherit"] });
  f.on("error", () => {});
  f.stdin.on("error", () => {});
  f.stdin.end(brut);
}

function transmettre() {
  let charge;
  try {
    charge = JSON.parse(brut);
  } catch {
    return;
  }
  const message = charge?.tool_name === "SendMessage" ? charge.tool_input?.message
    : /^\s*<cross-session-message\b/.test(charge?.prompt) ? charge.prompt : null;
  const enveloppe = JSON.stringify({
    agent: BERLIOZ_AGENT,
    lancement: BERLIOZ_LANCEMENT,
    heure: Date.now(),
    genre: ligneEtat ? "ligne-etat" : "signal",
    charge,
    // Un fichier entier ecrit par un outil n'a rien a faire dans un signal.
  }, (_, v) => (typeof v === "string" ? v.slice(0, v === message ? MESSAGE : LONGUEUR) : v)) + "\n";

  let reponse = "";
  let fini = false;
  const finir = (recu) => {
    if (fini) return;
    fini = true;
    clearTimeout(minuterie);
    prise.destroy();
    if (!recu && !ligneEtat && BERLIOZ_ATTENTE) {
      try { fs.appendFileSync(BERLIOZ_ATTENTE, enveloppe, { mode: 0o600 }); } catch {}
    }
  };
  const minuterie = setTimeout(() => finir(false), DELAI);
  const prise = net.connect(BERLIOZ_PORTE, () => prise.write(enveloppe));
  prise.setEncoding("utf8");
  prise.on("error", () => finir(false));
  prise.on("close", () => finir(false));
  prise.on("data", (d) => {
    reponse += d;
    const n = reponse.indexOf("\n");
    if (n < 0) return;
    let sortie = null;
    try { sortie = JSON.parse(reponse.slice(0, n)).sortie; } catch {}
    if (sortie && !ligneEtat) process.stdout.write(JSON.stringify(sortie));
    finir(true);
  });
}
