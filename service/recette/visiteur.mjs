// Ce que les visites de la vraie fenetre ont en commun : la session a part, le decor pose sur le disque, et les gestes
// d'un visiteur, qui clique, attend, photographie, et releve les erreurs de la page.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { branchees, capturer, envX, lancer, vues, xdo } from "./ecran.mjs";
import { PORT, attendre, dors, poserLanceur, preparerDossier } from "./outils.mjs";
import { ici, journal, repere, toucher } from "./reperes.mjs";

const COQUE = fileURLToPath(new URL("../../coque/target/release/berlioz", import.meta.url));
export const deux = (n) => String(n).padStart(2, "0");

/** Relance la recette dans une session a part : un bus et un trousseau d'essai, dans un dossier vide. Eux seuls recoivent
 *  un autre dossier personnel : un agent qui l'aurait ne trouverait plus son compte, et Claude Code pourrait y poser une
 *  mise a jour. */
export function aPart(racine, recette) {
  if (process.env.RECETTE_A_PART === "1") return;
  fs.rmSync(racine, { recursive: true, force: true });
  for (const d of ["run", "maison"]) fs.mkdirSync(path.join(racine, d), { recursive: true, mode: 0o700 });
  const env = { ...process.env, RECETTE_A_PART: "1", XDG_RUNTIME_DIR: path.join(racine, "run"), HOME: path.join(racine, "maison"), XDG_DATA_HOME: path.join(racine, "maison"), VRAI_HOME: process.env.HOME, VRAI_RUN: process.env.XDG_RUNTIME_DIR ?? "" };
  for (const n of ["DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS"]) delete env[n];
  const r = spawnSync("dbus-run-session", ["--", "sh", "-c",
    'printf essai | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1; unset XDG_DATA_HOME; HOME="$VRAI_HOME" XDG_RUNTIME_DIR="$VRAI_RUN" exec "$0" "$1"', process.execPath, fileURLToPath(recette)], { env, stdio: "inherit" });
  process.exit(r.status ?? 1);
}

// ---- le decor ----

const jour = new Date();
const enIcs = `${jour.getFullYear()}${deux(jour.getMonth() + 1)}${deux(jour.getDate())}`;
const ev = (titre, debut, fin) => ["BEGIN:VEVENT", `UID:${titre}`, `SUMMARY:${titre}`, `DTSTART:${enIcs}T${debut}00`, `DTEND:${enIcs}T${fin}00`, "END:VEVENT"];
const ICS = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//essai", ...ev("Dentiste", "0930", "1000"), ...ev("Point hebdomadaire", "1400", "1500"), ...ev("Dernier train", "2300", "2359"), "END:VCALENDAR", ""].join("\r\n");

/** Un agenda de trois rendez-vous, servi par cette machine. `repond` : le code d'une panne, ou rien. */
export async function servirAgenda() {
  const s = http.createServer((q, r) => (s.repond ? r.writeHead(s.repond).end() : r.writeHead(200, { "content-type": "text/calendar" }).end(ICS)));
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  return s;
}

export function poserProjet(dossier) {
  preparerDossier(dossier);
  fs.writeFileSync(path.join(dossier, "README.md"), "# Site\n\nLe site de l'association.\n");
  const git = (...a) => execFileSync("git", ["-c", "user.name=essai", "-c", "user.email=essai@exemple.invalid", ...a], { cwd: dossier });
  git("init", "-q"); git("add", "README.md"); git("commit", "-q", "-m", "premier commit");
}

export const TACHES = ["[x] Relever les textes actuels", "[x] Choisir les images", "[~] Écrire la nouvelle page", "[?] Garder ou non le formulaire de contact", "[ ] Vérifier sur un téléphone"];

/** Une mission telle que Berlioz la range dans un projet, `close` ou ouverte. */
export function poserMission(projet, { agent, titre, taches, close = false, equipiers = [] }) {
  const quand = (h) => new Date(Date.now() - h * 3600_000).toISOString();
  const ouverte = quand(close ? 50 : 3);
  const mission = path.join(projet, ".berlioz", "missions", `${ouverte.slice(0, 10)}-${agent}`);
  fs.mkdirSync(mission, { recursive: true });
  const rendu = ["Ce que tu voulais", "Ce qui est fait", "Ce qui reste", "Les difficultés", "Les règles à revoir"].map((t) => `### ${t}\n${t === "Ce qui reste" ? "- Relire la page des horaires" : titre}\n`).join("\n");
  fs.writeFileSync(path.join(mission, "mission.md"), `# Mission

## Objectif
${titre}

## Tâches
${taches.map((t) => `- ${t}`).join("\n")}

## Attente
${close ? "Attente : un ordre" : "Attente : une réponse de l'utilisateur : « On garde le formulaire de contact ? »"}

## Journal
- 02/01 09h10 : textes relevés, quatre pages sur cinq encore utiles.

## Compte rendu
${close ? rendu : ""}`);
  fs.writeFileSync(path.join(mission, "faits.json"), JSON.stringify({
    projet: path.basename(projet), titre, agent, ouverte, ouverte_par: "utilisateur", dossier: projet, etat: close ? "close" : "ouverte", equipiers, coupures: [], close: close ? quand(49) : null,
  }));
  return { mission, quand: ouverte };
}

/** Un agent eteint, tel que Berlioz le range : de quoi remplir des ecrans sans rien allumer. */
export function poserAgent(berlioz, fiche) {
  const entiere = {
    nom_affiche: fiche.nom, harnais: "claude-code", projet: null, mission: null, parent: null, session: null, etat: "eteint", depuis: fiche.cree,
    question: null, attend: null, interruption: null, origine: "berlioz", ...fiche,
  };
  fs.mkdirSync(path.join(berlioz, "agents", fiche.nom), { recursive: true });
  fs.writeFileSync(path.join(berlioz, "agents", fiche.nom, "agent.json"), JSON.stringify(entiere));
}

// ---- les gestes ----

const ONGLETS = ["terminal", "mission", "courrier", "capot"];
/** Les reperes que toute visite suit. */
export const COMMUNS = {
  ...Object.fromEntries(["accueil", "planning", "graphe", "projets", "reglages"].flatMap((p) => [[`vers-${p}`, `nav [data-page="${p}"]`], [p, `main[data-surface="${p}"]`]])),
  ...Object.fromEntries(["general", "automatisations", "comptes"].flatMap((o) => [[`vers-${o}`, `button[data-onglet="${o}"]`], [o, `button[data-onglet="${o}"][aria-current="page"]`]])),
  ...Object.fromEntries(ONGLETS.flatMap((o) => [[`vers-${o}`, `#onglet-${o}`], [o, `#onglet-${o}[aria-selected="true"]`]])),
  fiche: ".v2-fiche", fermer: ".v2-fiche [data-fermer]",
};
export const versProjet = (nom) => ({ "vers-projet": `button[data-projet="${nom}"]`, projet: `main[data-surface="projet"][data-projet="${nom}"]` });

/** Un visiteur de la fenetre. `fenetre` rend la liaison de la recette avec le service, qui change s'il redemarre. */
export function visiteur({ banc: b, dossier, racine, page, captures, fenetre }) {
  const { verifier } = b;
  const env = { ...envX, BERLIOZ_DOSSIER: dossier, XDG_DATA_HOME: path.join(racine, "xdg", "data"), XDG_CACHE_HOME: path.join(racine, "xdg", "cache"),
    BERLIOZ_COMMANDE: poserLanceur(path.join(racine, "pose"), { BERLIOZ_DOSSIER: dossier, BERLIOZ_PORT: PORT, BERLIOZ_FENETRE: page }) };
  let ouverte, dites = 0, rang = 0;
  const v = {
    ici: (cle) => ici(fenetre(), cle, ouverte),
    la: (cle, ms) => repere(fenetre(), cle, ouverte, ms),
    touche: (cle) => toucher(fenetre(), cle, ouverte),
    suivis: (cle) => journal(fenetre(), "suivi", ouverte, cle),
    dernier: (cle) => v.suivis(cle).at(-1) ?? "",
    erreurs: () => journal(fenetre(), "erreur", ouverte),
    async ouvrir() {
      [ouverte, dites] = [Date.now(), 0];
      lancer("/usr/bin/dbus-run-session", ["--dbus-daemon=/usr/bin/dbus-daemon", "--", COQUE], env, "coque");
      return attendre(() => vues("Berlioz").length === 1 && branchees() >= 1, 15_000);
    },
    sansErreur(quoi) {
      const e = v.erreurs();
      verifier(e.length === dites, `aucune erreur dans la page, ${quoi}`, e.slice(dites).join(" ; "));
      dites = e.length;
    },
    aller: async (vers, la) => await v.touche(vers) && await v.la(la),
    /** La photo du moment. */
    prendre: (nom) => capturer(captures, `${deux(++rang)}-${nom}`),
    /** La photo de l'ecran pose, souris hors de tout bouton : pas de bulle d'aide. */
    async photo(nom) {
      xdo("mousemove", "--window", vues("Berlioz")[0], "4", "816");
      await dors(1500);
      v.prendre(nom);
    },
    async voir(vers, la, nom, suite = "") {
      verifier(await v.aller(vers, la), `${nom}${suite} : ouvert d'un clic`);
      await v.photo(`${nom}${suite}`);
      v.sansErreur(nom);
    },
    async ficheDe(qui, onglets, suite = "") {
      verifier(!v.ici("fiche") && await v.aller(qui, "fiche"), `fiche ${qui}${suite} : ouverte d'un clic`);
      for (const o of onglets) await v.voir(`vers-${o}`, o, `fiche-${qui}-${o}`, suite);
    },
    fermerFiche: async () => verifier(await v.touche("fermer") && await attendre(() => !v.ici("fiche"), 3000), "fiche fermée"),
  };
  return v;
}
