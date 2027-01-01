import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import test from "node:test";
import { lireBoite } from "../src/emails.mjs";
import { adresseCalendrier, evenementsDuJour, telechargerCalendrier } from "../src/agenda.mjs";
import { Aujourdhui } from "../src/aujourdhui.mjs";
import { ErreurRequete, panne } from "../src/protocole.mjs";
import { attendre, neuf } from "./faux.mjs";

process.env.TZ = "Europe/Paris";

const NEW_YORK = `BEGIN:VTIMEZONE
TZID:America/New_York
BEGIN:DAYLIGHT
TZOFFSETFROM:-0500
TZOFFSETTO:-0400
DTSTART:20070311T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:-0400
TZOFFSETTO:-0500
DTSTART:20071104T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
END:STANDARD
END:VTIMEZONE`;
const ev = (uid, ...lignes) => ["BEGIN:VEVENT", `UID:${uid}`, `SUMMARY:${uid}`, ...lignes, "END:VEVENT"].join("\n");
const cal = (...evs) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//essai", NEW_YORK, ...evs, "END:VCALENDAR"].join("\n").replaceAll("\n", "\r\n");
const titres = (ics, quand) => evenementsDuJour(ics, quand).map((e) => e.titre);
const MARDI = new Date(2026, 11, 29, 10);

test("agenda : les evenements du jour, dans le fuseau de la machine", () => {
  const ics = cal(
    ev("simple", "DTSTART:20261229T080000Z", "DTEND:20261229T090000Z", "LOCATION:Salle 2"),
    ev("new-york", "DTSTART;TZID=America/New_York:20261229T100000", "DTEND;TZID=America/New_York:20261229T110000"),
    ev("hier-soir", "DTSTART:20261228T200000Z", "DTEND:20261228T230000Z"),
    ev("a-cheval", "DTSTART:20261228T220000Z", "DTEND:20261229T010000Z"),
    ev("demain", "DTSTART:20261229T230000Z", "DTEND:20261230T000000Z"),
    ev("journee", "DTSTART;VALUE=DATE:20261229", "DTEND;VALUE=DATE:20261230"),
    ev("journee-d-hier", "DTSTART;VALUE=DATE:20261228", "DTEND;VALUE=DATE:20261229"),
    ev("annule", "DTSTART:20261229T080000Z", "DTEND:20261229T090000Z", "STATUS:CANCELLED"),
    ev("casse", "DTSTART:n'importe quoi"),
  );
  assert.deepEqual(titres(ics, MARDI), ["journee", "a-cheval", "simple", "new-york"]);
  const [j, , s, n] = evenementsDuJour(ics, MARDI);
  assert.deepEqual([j.journee, s.journee, s.lieu, n.lieu], [true, false, "Salle 2", null]);
  assert.equal(Date.parse(s.debut), Date.UTC(2026, 11, 29, 8));
  assert.equal(Date.parse(n.debut), Date.UTC(2026, 11, 29, 15));
});

test("agenda : les recurrents, leurs exceptions, le changement d'heure", () => {
  const ics = cal(
    ev("hebdo", "DTSTART;TZID=America/New_York:20260106T090000", "DTEND;TZID=America/New_York:20260106T100000", "RRULE:FREQ=WEEKLY;BYDAY=TU", "EXDATE;TZID=America/New_York:20261222T090000"),
    // L'occurrence du mardi 15 est passee au mercredi 16.
    ev("hebdo", "RECURRENCE-ID;TZID=America/New_York:20261215T090000", "DTSTART;TZID=America/New_York:20261216T140000", "DTEND;TZID=America/New_York:20261216T150000").replace("SUMMARY:hebdo", "SUMMARY:deplace"),
    ev("fini", "DTSTART:20260101T080000Z", "DTEND:20260101T090000Z", "RRULE:FREQ=DAILY;UNTIL=20261228T235959Z"),
  );
  const le = (j, mois = 11) => titres(ics, new Date(2026, mois, j, 10));
  assert.deepEqual([le(29), le(22), le(15), le(16)], [["hebdo"], ["fini"], ["fini"], ["fini", "deplace"]]);
  // New York est a cinq heures de Paris le 17 mars, a six le 29 decembre.
  const heureDe = (d) => new Date(evenementsDuJour(ics, d).find((e) => e.titre === "hebdo").debut).getHours();
  assert.deepEqual([heureDe(new Date(2026, 2, 17, 10)), heureDe(MARDI)], [14, 15]);
});

test("agenda : l'adresse ne voyage pas en clair", () => {
  assert.equal(adresseCalendrier(" webcal://exemple.fr/a.ics "), "https://exemple.fr/a.ics");
  for (const a of ["http://exemple.fr/a.ics", "file:///etc/passwd", "bonjour"]) assert.throws(() => adresseCalendrier(a), ErreurRequete);
});

function monterAujourdhui({ l = neuf(), coffre = new Map(), cadences } = {}) {
  const pousses = [];
  const trousseau = {
    lire: async (n) => coffre.get(n) ?? null, effacer: async (n) => coffre.delete(n),
    ecrire: async (n, v) => { if (coffre.ferme) throw new ErreurRequete("keychain locked"); coffre.set(n, v); },
  };
  const a = new Aujourdhui({ lieux: l, trousseau, emettre: (e, p) => pousses.push([e, p]), cadences });
  const lus = { emails: 0, agenda: 0 };
  a.sources = {
    agenda: async () => { lus.agenda++; return cal(); },
    emails: async (s) => { lus.emails++; if (a.panne) throw a.panne; return { non_lus: lus.emails, derniers: [{ de: "Alix", objet: "x", heure: null, lu: false }], s: s.hote }; },
  };
  return { l, a, coffre, pousses, lus, g: a.gestes() };
}
const BOITE = { hote: "imap.exemple.fr", identifiant: "essai@exemple.invalid", mot_de_passe: "abcd efgh ijkl mnop" };

test("aujourd'hui : connecter essaie d'abord, garde au trousseau, ne rend jamais le secret", async () => {
  const m = monterAujourdhui();
  assert.deepEqual(m.g["aujourdhui.lire"](), { agenda: { connecte: false }, emails: { connecte: false } });
  m.a.panne = new ErreurRequete("refused");
  await assert.rejects(m.g["emails.connecter"](BOITE), /refused/);
  assert.deepEqual([m.coffre.size, m.pousses.length, m.g["aujourdhui.lire"]().emails], [0, 0, { connecte: false }]);
  m.a.panne = null;
  m.coffre.ferme = true;
  await assert.rejects(m.g["emails.connecter"](BOITE), /locked/);
  assert.deepEqual(m.g["aujourdhui.lire"]().emails, { connecte: false });
  m.coffre.ferme = false;
  const rendu = await m.g["emails.connecter"](BOITE);
  await m.g["agenda.connecter"]({ adresse: "https://exemple.fr/jeton-prive.ics" });
  assert.deepEqual([rendu.connecte, rendu.compte, rendu.derniers.length, rendu.erreur], [true, BOITE.identifiant, 1, null]);
  assert.equal(JSON.parse(m.coffre.get("emails")).mot_de_passe, "abcdefghijklmnop");
  const visible = JSON.stringify([rendu, m.pousses, m.g["aujourdhui.lire"]()]) + fs.readFileSync(m.l.reglages, "utf8");
  assert.ok(visible.includes(BOITE.identifiant));
  assert.doesNotMatch(visible, /abcd|jeton-prive/);
  assert.deepEqual(await m.g["emails.deconnecter"](), { connecte: false });
  assert.deepEqual([...m.coffre.keys()], ["agenda"]);
  for (const p of [{ ...BOITE, port: 0 }, { ...BOITE, hote: "a b" }, { ...BOITE, mot_de_passe: "" }]) assert.throws(() => m.g["emails.connecter"](p), ErreurRequete);
});

test("aujourd'hui : relecture, erreur dite sans perdre ce qui etait lu, arret sur un mot de passe refuse", async () => {
  const avant = monterAujourdhui();
  await avant.g["emails.connecter"](BOITE);
  const m = monterAujourdhui({ l: avant.l, coffre: avant.coffre, cadences: { agenda: 20, emails: 20 } });
  const lire = () => m.g["aujourdhui.lire"]().emails;
  m.a.demarrer();
  try {
    await attendre(() => m.lus.emails >= 3);
    assert.equal(m.lus.agenda, 0);
    assert.ok(m.pousses.length >= 2 && m.pousses.every(([e]) => e === "aujourdhui.change"));
    m.a.panne = new ErreurRequete("le serveur n'a pas répondu à temps");
    await attendre(() => lire().erreur);
    assert.equal(lire().derniers.length, 1);
    const dits = m.pousses.length;
    const lus = m.lus.emails;
    await attendre(() => m.lus.emails > lus + 2);
    assert.equal(m.pousses.length, dits, "la meme erreur ne se repete pas");
    assert.equal(lire().erreur_code, "autre");
    m.a.panne = panne("password refused", { code: "refuse", arret: true });
    await attendre(() => /refused/.test(lire().erreur));
    const essais = m.lus.emails;
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(m.lus.emails, essais);
    // Le bouton ne contourne pas la regle : il rend l'erreur sans rien presenter au serveur.
    const rendu = await m.g["aujourdhui.relire"]({ quoi: "emails" });
    assert.deepEqual([rendu.erreur, rendu.erreur_code, rendu.derniers.length, m.lus.emails], ["password refused", "refuse", 1, essais]);
    m.a.panne = null;
    await m.g["emails.connecter"](BOITE);
    await attendre(() => m.lus.emails > essais + 2);
  } finally {
    m.a.arreter();
  }
});

test("aujourd'hui : relire tout de suite, une lecture a la fois, annoncee si le contenu change", async () => {
  const m = monterAujourdhui();
  const relire = (quoi) => m.g["aujourdhui.relire"]({ quoi });
  assert.deepEqual(await relire("emails"), { connecte: false });
  for (const quoi of [undefined, "notes", "constructor"]) await assert.rejects(relire(quoi), ErreurRequete);
  await m.g["emails.connecter"](BOITE);
  await m.g["agenda.connecter"]({ adresse: "https://exemple.fr/a.ics" });
  const [lus, dits] = [m.lus.emails, m.pousses.length];
  const rendus = await Promise.all([relire("emails"), relire("emails"), relire("emails")]);
  assert.equal(m.lus.emails, lus + 1, "trois appuis, une lecture");
  for (const r of rendus) assert.deepEqual([r.non_lus, r.erreur, r.erreur_code], [lus + 1, null, null]);
  assert.equal(m.pousses.filter(([e]) => e === "aujourdhui.change").length, m.pousses.slice(0, dits).filter(([e]) => e === "aujourdhui.change").length + 1);
  assert.deepEqual(m.pousses.at(-1)[1].emails, rendus[0]);
  // L'agenda rend la meme chose : rien a annoncer.
  const avant = m.pousses.length;
  assert.equal((await relire("agenda")).erreur_code, null);
  assert.deepEqual([m.lus.agenda, m.pousses.length], [2, avant]);
  // Une panne passagere se dit, puis s'efface a l'appui suivant.
  m.a.panne = panne("The mail server isn't answering.", { code: "injoignable", conseil: "Try again." });
  const rate = await relire("emails");
  assert.deepEqual([rate.erreur, rate.erreur_code, rate.derniers.length], ["The mail server isn't answering.", "injoignable", 1]);
  assert.equal(m.pousses.at(-1)[1].emails.erreur_code, "injoignable");
  // La ou l'utilisateur vient d'ecrire ses acces, le conseil suit.
  await assert.rejects(m.g["emails.connecter"](BOITE), /^Error: The mail server isn't answering\. Try again\.$/);
  m.a.panne = new Error("interne");
  assert.deepEqual([(await relire("emails")).erreur, m.g["aujourdhui.lire"]().emails.erreur_code], ["Berlioz couldn't read the mailbox.", "autre"]);
  m.a.panne = null;
  assert.deepEqual([(await relire("emails")).erreur, m.g["aujourdhui.lire"]().emails.erreur_code], [null, null]);
});

test("agenda : une adresse refusee et un calendrier en panne ne se disent pas pareil", async () => {
  let code = 200;
  const MUET = { message: "The calendar isn't answering.", panne: "injoignable" };
  const serveur = http.createServer((_, r) => r.writeHead(code).end("x")).listen(0, "127.0.0.1");
  await new Promise((ok) => serveur.once("listening", ok));
  const adresse = `http://127.0.0.1:${serveur.address().port}/a.ics`;
  try {
    for (const c of [401, 403, 404]) { code = c; await assert.rejects(telechargerCalendrier(adresse), { message: "The calendar refused this address.", panne: "refuse", arret: false }, String(c)); }
    for (const c of [500, 503, 429]) { code = c; await assert.rejects(telechargerCalendrier(adresse), MUET, String(c)); }
    code = 200;
    await assert.rejects(telechargerCalendrier(adresse), { message: "This address doesn't lead to a calendar.", panne: "autre" });
  } finally {
    serveur.close();
    serveur.closeAllConnections();
  }
  await assert.rejects(telechargerCalendrier(adresse), MUET);
});

test("emails : un acces refuse, un serveur en panne et un serveur absent ne portent pas le meme code", async () => {
  let refus = null;
  const serveur = net.createServer((s) => {
    s.on("error", () => {});
    if (!refus) return s.destroy();
    s.write("* OK [CAPABILITY IMAP4rev1] essai\r\n");
    s.on("data", (d) => { for (const l of String(d).split("\r\n").filter(Boolean)) { const [n, c] = l.split(" "); s.write(c === "LOGIN" ? `${n} NO [${refus}] non\r\n` : `${n} OK fait\r\n`); } });
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => serveur.once("listening", ok));
  const { port } = serveur.address();
  const lire = (p = port) => lireBoite({ hote: "127.0.0.1", port: p, identifiant: "essai", mot_de_passe: "x" });
  try {
    refus = "AUTHENTICATIONFAILED";
    await assert.rejects(lire(), { message: "The mail server refused the sign-in.", panne: "refuse", arret: true });
    refus = "UNAVAILABLE";
    await assert.rejects(lire(), { message: "The mail server isn't answering.", panne: "injoignable", arret: false });
    refus = null;
    await assert.rejects(lire(), { message: "Berlioz can't reach the mail server.", panne: "injoignable", arret: false });
  } finally {
    serveur.close();
  }
  await assert.rejects(lire(), { panne: "injoignable", detail: "ECONNREFUSED" });
});
