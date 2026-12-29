#!/usr/bin/env node
// Le service de Berlioz, au premier plan. BERLIOZ_DOSSIER et BERLIOZ_PORT le deplacent ; BERLIOZ_FENETRE
// designe la fenetre construite, `dist-v2` du depot par defaut.
import os from "node:os";
import path from "node:path";
import { demarrerService } from "../src/service.mjs";

const dossier = process.env.BERLIOZ_DOSSIER || path.join(os.homedir(), "Berlioz");
const port = Number(process.env.BERLIOZ_PORT || 8791);

// Le service tient les terminaux de tous les agents : une erreur isolee (disque plein, fenetre
// disparue) s'ecrit, elle ne les emporte pas.
const survivre = (e) => console.error(`Berlioz : ${e?.stack ?? e}`);

try {
  const service = await demarrerService({ dossier, port });
  console.log(`Berlioz : ws://127.0.0.1:${service.port}, dossier ${dossier}`);
  process.on("uncaughtException", survivre).on("unhandledRejection", survivre);
  let arret = null;
  const arreter = () => { arret ??= service.arreter().then(() => process.exit(0)); };
  process.on("SIGTERM", arreter).on("SIGINT", arreter).on("SIGHUP", arreter);
} catch (e) {
  console.error(e.code === "EADDRINUSE" ? `Berlioz : le port ${port} est déjà pris` : `Berlioz : ${e.message}`);
  process.exit(1);
}
