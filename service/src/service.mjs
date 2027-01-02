// L'assemblage : la porte des signaux, les agents, les fenetres.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Abimes } from "./abimes.mjs";
import { Agents } from "./agents.mjs";
import { Aujourdhui } from "./aujourdhui.mjs";
import { Automatisations } from "./automatisations.mjs";
import { ouvrirFenetres } from "./fenetre.mjs";
import { ecrireJson, lieux, lireJson, preparerLieux } from "./fichiers.mjs";
import { ClaudeCode } from "./harnais/claude-code.mjs";
import { gestesImages } from "./images.mjs";
import { gestesLecture } from "./lecture.mjs";
import { gestesNotes } from "./notes.mjs";
import { gestesGraphe } from "./graphe.mjs";
import { gestesProjets } from "./projets.mjs";
import { Regles } from "./regles.mjs";
import { gestesReglages } from "./reglages.mjs";
import { ouvrirPorte, porteOccupee, viderAttente } from "./porte.mjs";
import { texte } from "./protocole.mjs";
import { PURGE_MS, purger } from "./purge.mjs";
import { ouvrirTerminal } from "./terminal.mjs";
import { Trousseau } from "./trousseau.mjs";

const VERSION = lireJson(new URL("../package.json", import.meta.url)).version;
// Pose a l'installation ; `null` depuis les sources. Lu au demarrage : la mise a jour remplace ce fichier.
const COMMIT = (() => { try { return /^commit=(.*)$/m.exec(fs.readFileSync(new URL("../../version", import.meta.url), "utf8"))?.[1] ?? null; } catch { return null; } })();

export async function demarrerService({ dossier, port, noter = console.log, sabotage = process.env.BERLIOZ_SABOTAGE ?? "", fenetre = process.env.BERLIOZ_WINDOW || undefined }) {
  const l = lieux(path.resolve(dossier));
  preparerLieux(l);
  if (await porteOccupee(l.porte)) throw Object.assign(new Error(`Berlioz is already running on ${l.dossier}`), { code: "DEJA" });

  const cc = new ClaudeCode({ lieux: l, ouvrirTerminal });
  const harnais = { [cc.nom]: cc };
  let fenetres = null;
  const emettre = (e, p) => fenetres?.emettre(e, p);
  const abimes = new Abimes({ emettre, noter });
  const agents = new Agents({ lieux: l, harnais, noter, abimes, sabotage, emettre });

  const regles = new Regles({ lieux: l, agents, emettre, noter, abimes, sabotage });
  agents.regles = regles;
  const aujourdhui = new Aujourdhui({ lieux: l, trousseau: new Trousseau(l.dossier), emettre, noter });
  const automatisations = new Automatisations({ lieux: l, agents, emettre, noter, abimes, sabotage, demander: (c, s) => cc.demander(c, s) });
  const gestesMission = {
    "mission.lire": (p) => regles.lireFiche(texte(p, "agent")),
    "mission.terminer": (p) => regles.terminer(texte(p, "agent")),
    "agenda.demander": (p) => regles.demanderEvenement(typeof p.texte === "string" ? p.texte : ""),
    "fichier.reparer": (p) => regles.demanderReparation(texte(p, "fichier")),
    "courrier.lister": (p) => regles.courrier.lister(p),
  };

  // Le jeton survit a un redemarrage : les fenetres ouvertes se rebranchent seules.
  let jeton = null;
  try { jeton = lireJson(l.service)?.jeton; } catch { /* illisible : on en refait un */ }
  if (typeof jeton !== "string" || jeton.length < 32) jeton = randomBytes(24).toString("hex");

  // Les notes se relisent a chaque demande : une fenetre qui s'ouvre apprend leur etat du moment, pas celui d'avant.
  const notes = gestesNotes(l, emettre, abimes);
  const abimesDuMoment = () => {
    try { notes["notes.lister"](); } catch { /* signale */ }
    return abimes.lister();
  };
  const etat = async () => ({
    version: VERSION, commit: COMMIT, dossier: l.dossier, abimes: abimesDuMoment(),
    harnais: await Promise.all(Object.values(harnais).map(async (h) => ({ nom: h.nom, ...(await h.exigence()) }))),
  });

  // Le port d'abord : s'il est pris, rien n'a encore ete lance.
  fenetres = await ouvrirFenetres({ port, jeton, agents, etat, fenetre, accueil: () => abimesDuMoment().map((x) => ["fichier.abime", x]), plus: { ...notes, ...gestesReglages(l, emettre, () => regles.principal(), (p) => { if ("reprise_limite" in p) agents.replanifier(); }), ...gestesGraphe(l, emettre), ...gestesProjets(l, emettre), ...gestesLecture({ lieux: l, agents, abimes: abimesDuMoment }), ...gestesImages({ lieux: l, agents }), ...aujourdhui.gestes(), ...automatisations.gestes(), ...gestesMission } });
  const vider = () => { for (const e of viderAttente(l.attente)) agents.recevoir(e, { retard: true }); };
  vider();
  // Avant la porte : qui la trouve ouverte lit ici l'adresse de ce service, jamais celle du precedent.
  ecrireJson(l.service, { port: fenetres.port, jeton, pid: process.pid });
  const porte = await ouvrirPorte(l.porte, (e) => (e.genre === "demande" ? regles.demander(e) : agents.recevoir(e)), noter);
  const minuterie = setInterval(vider, 5000);

  agents.signalerCles();
  regles.auDemarrage();
  const purge = () => {
    try {
      const tenus = regles.tenusParMission();
      purger({ lieux: l, noter, tenu: (nom) => tenus.has(nom) });
    } catch (e) { noter(`cleanup skipped: ${e.message}`); }
  };
  purge();
  const menage = setInterval(purge, PURGE_MS);
  const reprise = agents.reprendreTous();
  aujourdhui.demarrer();
  // Les agents d'abord : un rattrapage ne doit pas en rallumer un que la reprise allait rallumer.
  reprise.then(() => automatisations.demarrer());
  const limites = setInterval(() => agents.reprendreLimites(), 5000);
  return {
    port: fenetres.port, jeton, agents, reprise,
    async arreter() {
      clearInterval(minuterie);
      clearInterval(limites);
      clearInterval(menage);
      regles.arreter();
      aujourdhui.arreter();
      automatisations.arreter();
      await agents.arreter();
      porte.fermer();
      fenetres.fermer();
    },
  };
}
