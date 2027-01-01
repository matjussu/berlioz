// Recette d'Aujourd'hui : un calendrier et une boite servis sur cette machine, et un vrai trousseau
// (gnome-keyring), dans une session a part. Ni les comptes ni le trousseau de l'utilisateur ne sont
// touches, aucun agent n'est lance. Environ dix secondes.
// Un Mac n'a pas de trousseau a part : les entrees d'essai vont dans celui de l'utilisateur, sous le chemin
// du dossier d'essai, et en sont retirees a la fin, meme si la recette echoue.
//
//   node service/recette/aujourdhui.mjs
//
// Elle vide et reutilise /tmp/berlioz-essais-moteur/recette-aujourdhui, sur le port 8792 (RECETTE_DOSSIER, RECETTE_PORT).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AsyncEntry } from "@napi-rs/keyring";
import { PORT, attendre, banc, lieu } from "./outils.mjs";

const RACINE = lieu("recette-aujourdhui");
const DOSSIER = path.join(RACINE, "berlioz");

const MAC = process.platform === "darwin";
if (MAC) {
  fs.rmSync(RACINE, { recursive: true, force: true });
} else if (process.env.RECETTE_A_PART !== "1") {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of ["run", "maison"]) fs.mkdirSync(path.join(RACINE, d), { recursive: true, mode: 0o700 });
  const env = { ...process.env, RECETTE_A_PART: "1", XDG_RUNTIME_DIR: path.join(RACINE, "run"), HOME: path.join(RACINE, "maison"), XDG_DATA_HOME: path.join(RACINE, "maison") };
  // Sans ecran : rien ne peut s'ouvrir sur le bureau de l'utilisateur.
  for (const n of ["DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS"]) delete env[n];
  const r = spawnSync("dbus-run-session", ["--", "sh", "-c",
    'printf essai | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1; exec "$0" "$1"', process.execPath, fileURLToPath(import.meta.url)], { env, stdio: "inherit" });
  process.exit(r.status ?? 1);
}

const JETON = "jeton-prive-du-calendrier-7f3a";
const MOT_DE_PASSE = "motdepasse-application-9c2e";
const COMPTE = "essai@exemple.invalid";
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;

const deux = (n) => String(n).padStart(2, "0");
const enIcs = (d) => `${d.getFullYear()}${deux(d.getMonth() + 1)}${deux(d.getDate())}`;
const cejour = new Date();
const ilYA = (j) => new Date(cejour.getFullYear(), cejour.getMonth(), cejour.getDate() - j);
const ev = (titre, ...l) => ["BEGIN:VEVENT", `UID:${titre}`, `SUMMARY:${titre}`, ...l, "END:VEVENT"];
const ICS = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//essai",
  ...ev("Point hebdomadaire", `DTSTART:${enIcs(ilYA(21))}T140000`, `DTEND:${enIcs(ilYA(21))}T150000`, "RRULE:FREQ=WEEKLY"),
  ...ev("Dentiste", `DTSTART:${enIcs(cejour)}T093000`, `DTEND:${enIcs(cejour)}T100000`, "LOCATION:12 rue des Lilas"),
  ...ev("Hier", `DTSTART:${enIcs(ilYA(1))}T093000`, `DTEND:${enIcs(ilYA(1))}T100000`),
  "END:VCALENDAR", ""].join("\r\n");

const ecouter = (s) => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s.address().port)));

function serveurImap() {
  const messages = Array.from({ length: 12 }, (_, i) => ({
    raw: `From: Expediteur ${i + 1} <e${i + 1}@exemple.invalid>\r\nTo: ${COMPTE}\r\nSubject: =?UTF-8?Q?Objet_num=C3=A9ro_${i + 1}?=\r\nDate: Tue, 29 Dec 2026 ${deux(8 + (i % 10))}:00:00 +0100\r\n\r\nCORPS-CONFIDENTIEL-${i + 1}\r\n`,
    flags: i < 7 ? ["\\Seen"] : [],
  }));
  const s = createRequire(import.meta.url)("hoodiecrow-imap")({ users: { [COMPTE]: { password: MOT_DE_PASSE } }, storage: { INBOX: { messages } } });
  // Le serveur travaille sur sa copie des messages : c'est elle qu'il faut regarder.
  const aLui = () => s.folderCache.INBOX.messages;
  s.recus = [];
  s.changerMotDePasse = (p) => { s.users[COMPTE].password = p; };
  s.marquerLu = () => { aLui().at(-1).flags.push("\\Seen"); };
  const chercher = s.getCommandHandler.bind(s);
  s.getCommandHandler = (c) => { s.recus.push(c.toUpperCase()); return chercher(c); };
  s.lus = () => aLui().filter((m) => m.flags.includes("\\Seen")).length;
  return s;
}

function fichiersAvec(texte, racine) {
  const oui = [];
  for (const e of fs.readdirSync(racine, { recursive: true, withFileTypes: true })) {
    const f = path.join(e.parentPath, e.name);
    if (e.isFile() && fs.readFileSync(f).includes(texte)) oui.push(f);
  }
  return oui;
}

const entree = (nom, store = "secret-service") => new AsyncEntry("Berlioz", `${nom} (${DOSSIER})`, { linux: { store } });

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    if (MAC) for (const nom of ["agenda", "emails"]) await entree(nom).deletePassword().catch(() => {});
  }
});

async function jouer() {
  fs.mkdirSync(DOSSIER, { recursive: true });
  const calendrier = http.createServer((q, r) => {
    if (q.url !== `/${JETON}/agenda.ics`) { r.writeHead(404).end(); return; }
    calendrier.lectures = (calendrier.lectures ?? 0) + 1;
    if (calendrier.repond) { r.writeHead(calendrier.repond).end("<html>"); return; }
    r.writeHead(200, { "content-type": "text/calendar" }).end(ICS);
  });
  const boite = serveurImap();
  const [portIcs, portImap] = [await ecouter(calendrier), await ecouter(boite)];
  const adresse = `http://127.0.0.1:${portIcs}/${JETON}/agenda.ics`;
  const connexion = { hote: "127.0.0.1", port: portImap, identifiant: COMPTE, mot_de_passe: MOT_DE_PASSE };
  const refus = (f, verbe, p) => f.demander(verbe, p).then(() => null, (e) => e.message);
  const auTrousseau = (nom) => entree(nom).getPassword();
  const deconnecte = (x) => JSON.stringify(x) === '{"connecte":false}';

  console.log("\n1. Rien n'est branché, et un essai raté ne laisse rien");
  b.lancerService();
  let f = await b.ouvrirFenetre();
  let lu = await f.demander("aujourdhui.lire");
  verifier(deconnecte(lu.agenda) && deconnecte(lu.emails), "{ connecte: false } des deux côtés");
  const rates = [
    await refus(f, "agenda.connecter", { adresse: `http://127.0.0.1:${portIcs}/faux-${JETON}` }),
    await refus(f, "agenda.connecter", { adresse: "http://exemple.fr/agenda.ics" }),
    await refus(f, "emails.connecter", { ...connexion, mot_de_passe: `faux-${MOT_DE_PASSE}` }),
    await refus(f, "emails.connecter", { ...connexion, port: 1 }),
    await refus(f, "emails.connecter", { ...connexion, hote: "absent.invalid" }),
  ];
  verifier(rates.every(Boolean), "cinq erreurs lisibles", `\n${rates.map((r) => `             ${r}`).join("\n")}`);
  lu = await f.demander("aujourdhui.lire");
  verifier(deconnecte(lu.agenda) && deconnecte(lu.emails) && !await auTrousseau("agenda") && !await auTrousseau("emails"), "toujours rien de branché, rien au trousseau");

  console.log("\n2. L'agenda");
  const agenda = await f.demander("agenda.connecter", { adresse });
  console.log(JSON.stringify(agenda, null, 1));
  verifier(agenda.evenements.map((e) => e.titre).join() === "Dentiste,Point hebdomadaire", "les événements du jour, le récurrent compris");
  verifier(new Date(agenda.evenements[0].debut).getHours() === 9 && agenda.evenements[0].lieu, "heure et lieu");

  console.log("\n3. Les emails");
  const emails = await f.demander("emails.connecter", connexion);
  console.log(JSON.stringify({ ...emails, derniers: emails.derniers.slice(0, 2) }, null, 1));
  verifier(emails.non_lus === 5 && emails.derniers.length === 10 && emails.derniers[0].objet === "Objet numéro 12", "cinq non lus, les dix derniers, le plus récent d'abord");
  verifier(boite.recus.includes("EXAMINE") && !boite.recus.some((c) => ["SELECT", "STORE", "UID STORE", "MOVE", "COPY", "EXPUNGE"].includes(c)), "le serveur n'a reçu aucune commande d'écriture", [...new Set(boite.recus)].join(" "));
  verifier(boite.lus() === 7, "rien n'est marqué lu", `${boite.lus()} lus, comme au départ`);
  verifier(f.evenements.filter((e) => e.event === "aujourdhui.change").length === 2, "chaque branchement est annoncé aux fenêtres");

  console.log("\n4. Le redémarrage relit les secrets au trousseau");
  verifier((await auTrousseau("agenda"))?.includes(JETON) && (await auTrousseau("emails"))?.includes(MOT_DE_PASSE), "les deux secrets sont au trousseau");
  b.service.kill("SIGTERM");
  await b.service.sorti;
  const lectures = calendrier.lectures;
  b.lancerService();
  const f2 = await b.ouvrirFenetre();
  verifier(await attendre(() => calendrier.lectures > lectures, 10_000), "le service a relu seul");
  await attendre(() => f2.evenements.length >= 2, 3000);
  lu = await f2.demander("aujourdhui.lire");
  verifier(lu.agenda.evenements.length === 2 && lu.emails.derniers.length === 10 && !lu.agenda.erreur && !lu.emails.erreur, "agenda et emails de retour");

  console.log("\n   Relire tout de suite, et les trois codes d'erreur");
  const relire = (quoi) => f2.demander("aujourdhui.relire", { quoi });
  const annonces = () => f2.evenements.filter((e) => e.event === "aujourdhui.change").length;
  let n = annonces();
  const avantAppuis = calendrier.lectures;
  const appuis = await Promise.all([relire("agenda"), relire("agenda"), relire("agenda")]);
  verifier(calendrier.lectures === avantAppuis + 1 && appuis.every((a) => a.evenements.length === 2 && a.erreur_code === null), "trois appuis à la fois : une seule lecture, trois réponses");
  verifier(annonces() === n, "même contenu : rien d'annoncé");
  boite.marquerLu();
  const relue = await relire("emails");
  verifier(relue.non_lus === 4 && await attendre(() => annonces() === n + 1, 3000), "contenu changé : rendu tout de suite et annoncé", `${relue.non_lus} non lus`);
  verifier(boite.lus() === 8, "témoin : un message marqué lu se voit bien dans le compte du point 3");
  for (const [repond, code] of [[503, "injoignable"], [404, "refuse"], [200, "autre"]]) {
    calendrier.repond = repond;
    const a = await relire("agenda");
    verifier(a.erreur_code === code && a.evenements.length === 2, `agenda, réponse ${repond} : ${code}, ce qui était lu reste`, a.erreur);
  }
  calendrier.repond = null;
  const gueri = await relire("agenda");
  verifier(gueri.erreur === null && gueri.erreur_code === null, "l'agenda répond de nouveau : plus d'erreur");
  await new Promise((ok) => boite.close(ok));
  let e = await relire("emails");
  verifier(e.erreur_code === "injoignable" && e.derniers.length === 10, "serveur de courrier arrêté : injoignable", e.erreur);
  await new Promise((ok) => boite.listen(portImap, "127.0.0.1", ok));
  e = await relire("emails");
  verifier(e.erreur_code === null, "revenu : plus d'erreur");
  boite.changerMotDePasse("un-autre");
  e = await relire("emails");
  verifier(e.erreur_code === "refuse", "mot de passe refusé", e.erreur);
  const essais = boite.recus.length;
  const encore = [await relire("emails"), await relire("emails")];
  verifier(encore.every((x) => x.erreur_code === "refuse") && boite.recus.length === essais, "deux appuis de plus : l'erreur, sans rien présenter au serveur", `${boite.recus.length - essais} commande reçue de plus`);
  n = boite.recus.length;
  boite.changerMotDePasse(MOT_DE_PASSE);
  verifier((await f2.demander("emails.connecter", connexion)).erreur_code === null && boite.recus.length > n, "rebranché : lu de nouveau");

  console.log("\n5. Aucun secret en clair");
  const temoin = path.join(DOSSIER, "temoin.txt");
  fs.writeFileSync(temoin, `${JETON} ${MOT_DE_PASSE}`);
  verifier([JETON, MOT_DE_PASSE].every((s) => fichiersAvec(s, RACINE).join() === temoin), "témoin : la recherche trouve un secret posé exprès, et lui seul");
  fs.rmSync(temoin);
  verifier([JETON, MOT_DE_PASSE].every((s) => !fichiersAvec(s, RACINE).length), "aucun fichier de Berlioz ni du trousseau ne porte un secret", `${fs.readdirSync(DOSSIER, { recursive: true }).length} entrées dans le dossier de Berlioz`);
  const dit = f.recu + f2.recu + b.sortie;
  verifier(dit.includes(COMPTE) && ![JETON, MOT_DE_PASSE, "CORPS-CONFIDENTIEL"].some((s) => dit.includes(s)), "ni dans les réponses, ni dans le journal du service ; aucun corps de message", `${dit.length} caractères relus`);

  console.log("\n6. Déconnecter");
  verifier(deconnecte(await f2.demander("agenda.deconnecter")) && deconnecte(await f2.demander("emails.deconnecter")), "{ connecte: false }");
  verifier(!await auTrousseau("agenda") && !await auTrousseau("emails"), "les secrets ont quitté le trousseau");

  if (MAC) {
    console.log("\n7. Sans trousseau : sans objet sur un Mac");
    calendrier.close();
    boite.close();
    return;
  }
  console.log("\n7. Sans trousseau");
  b.service.kill("SIGTERM");
  await b.service.sorti;
  const vide = path.join(RACINE, "vide");
  fs.mkdirSync(vide, { mode: 0o700 });
  b.lancerService({ DBUS_SESSION_BUS_ADDRESS: `unix:path=${vide}/absent`, XDG_RUNTIME_DIR: vide });
  f = await b.ouvrirFenetre();
  const sans = await refus(f, "agenda.connecter", { adresse });
  verifier(/keychain/i.test(sans ?? "") && deconnecte((await f.demander("aujourdhui.lire")).agenda), "refus clair, rien de branché", sans);
  const noyau = await entree("agenda", "keyutils").getPassword().catch(() => null);
  verifier(!noyau && !fichiersAvec(JETON, RACINE).length, "aucun repli : ni fichier, ni mémoire du noyau");
  calendrier.close();
  boite.close();
}
