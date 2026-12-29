#!/usr/bin/env node
// Le service de Berlioz.
//   berlioz-service                      au premier plan (c'est ce que lancent les gestes ci-dessous)
//   berlioz-service demarrer             detache ; ne lance rien s'il tourne deja
//   berlioz-service arreter
//   berlioz-service etat [--json]        code 0 s'il tourne, 3 sinon
//   berlioz-service session [poser|retirer|voir]   demarrer avec la session de l'utilisateur
//   berlioz-service diagnostic           ce qu'il lui faut et ce qu'il trouve ; code 1 si un point est a corriger
// BERLIOZ_DOSSIER et BERLIOZ_PORT le deplacent ; BERLIOZ_FENETRE designe la fenetre construite, `dist-v2`
// du depot par defaut. Installe, il se lance par la commande `berlioz` (paquet/berlioz), qui les fixe.
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dossier = process.env.BERLIOZ_DOSSIER || path.join(os.homedir(), "Berlioz");
const port = Number(process.env.BERLIOZ_PORT || 8791);
const [geste, option] = process.argv.slice(2);

// Le service tient les terminaux de tous les agents : une erreur isolee (disque plein, fenetre
// disparue) s'ecrit, elle ne les emporte pas.
const survivre = (e) => console.error(`Berlioz: ${e?.stack ?? e}`);

async function premierPlan() {
  const { demarrerService } = await import("../src/service.mjs");
  const service = await demarrerService({ dossier, port });
  console.log(`Berlioz: ws://127.0.0.1:${service.port}, folder ${dossier}`);
  process.on("uncaughtException", survivre).on("unhandledRejection", survivre);
  let arret = null;
  const arreter = () => { arret ??= service.arreter().then(() => process.exit(0)); };
  process.on("SIGTERM", arreter).on("SIGINT", arreter).on("SIGHUP", arreter);
}

const session = async () => (await import("../src/session.mjs")).gestesSession({ dossier });
const dire = (r) => console.log(option === "--json" ? JSON.stringify({ ...r, texte: undefined }) : r.texte);

const gestes = {
  demarrer: async () => dire(await (await import("../src/gestes.mjs")).demarrer({ dossier, port })),
  arreter: async () => dire(await (await import("../src/gestes.mjs")).arreter({ dossier })),
  async etat() {
    const r = await (await import("../src/gestes.mjs")).etat({ dossier });
    dire(r);
    if (!r.marche) process.exitCode = 3;
  },
  async diagnostic() {
    const r = await (await import("../src/diagnostic.mjs")).diagnostic({ dossier, port });
    console.log(r.texte);
    // Un trousseau verrouille laisse une demande en suspens.
    process.exit(r.defauts ? 1 : 0);
  },
  async session() {
    const s = await session();
    if (option === "poser") return console.log(s.poser().texte);
    if (option === "retirer") return console.log(s.retirer().texte);
    if (option === "voir") return process.stdout.write(s.contenu);
    if (option) throw new Error("Use session poser (start at login), session retirer (stop doing so) or session voir (show the file).");
    console.log(s.posee() ? "Berlioz starts when you log in." : "Berlioz doesn't start when you log in.");
  },
};

try {
  if (parseInt(process.versions.node, 10) < 22) throw new Error(`Node ${process.versions.node} is too old (${process.execPath}). Install Node 22 or later.`);
  if (geste && !Object.hasOwn(gestes, geste)) throw new Error(`Unknown command: ${geste}. Use demarrer (start), arreter (stop), etat (status), session (start at login) or diagnostic (check-up).`);
  await (geste ? gestes[geste]() : premierPlan());
} catch (e) {
  const service = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  console.error(`Berlioz: ${e.code === "EADDRINUSE" ? `Port ${port} is already used by another program. Stop it, or set another port in BERLIOZ_PORT.`
    : e.code === "ERR_MODULE_NOT_FOUND" ? `Its libraries are missing. Run npm install in ${service}.` : e.message}`);
  process.exit(["EADDRINUSE", "DEJA"].includes(e.code) ? 2 : 1);
}
