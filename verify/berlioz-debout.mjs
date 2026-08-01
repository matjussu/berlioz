// FERMETURE DE FENETRE DE VERIFICATION - Berlioz est-il debout, et si non,
// le relever en le DISANT.
//
// POURQUOI CET OUTIL EXISTE. Les vecteurs de `verify/` font `fuser -k
// 8790/tcp` pour monter leur propre pont : chaque run tue le Berlioz qui
// tourne. C'est permis - Berlioz est l'etabli, arbitrage Matteo du 01/08 - mais
// une serie de runs epuise le budget de relance de la sentinelle
// (`MAX_RELANCES`), et elle renonce. Berlioz reste alors a terre sans que
// personne le sache.
//
// Deux fois le 01/08 : 53 minutes l'apres-midi, 10 minutes le soir. Les deux
// decouvertes PAR ACCIDENT. La seconde alors que la note decrivant la premiere
// avait ete relue une heure plus tot - j'en avais tire le geste de relevement
// et pas la precaution. Une regle qu'on n'applique que quand on la rappelle
// n'est pas une regle : d'ou cet outil, qui ne se souvient pas mais qui
// mesure.
//
// CE QU'IL NE DOIT SURTOUT PAS FAIRE, et c'est le point de conception :
//
//   RELEVER EN SILENCE. Un outil qui repare sans le dire ferait disparaitre le
//   signal - on ne saurait plus qu'un run a fait tomber Berlioz, ni combien de
//   fois. On aurait remplace une panne visible par une panne invisible, ce qui
//   est strictement pire que la panne. La sortie distingue donc « il etait
//   debout » de « il etait a terre, je l'ai releve », et porte TOUJOURS le
//   budget de relance deja consomme.
//
//   RELEVER DEUX FOIS. Si Berlioz retombe aussitot apres son relevement, le
//   relever encore transformerait un defaut REPRODUCTIBLE en bruit de fond -
//   le genre de panne qu'on ne diagnostique jamais parce qu'elle ne se
//   presente jamais comme une panne. Une tentative, une seule, et l'echec est
//   dit.
//
// JAMAIS `systemctl`. L'unite `roster-sentinelle` emporte tout son groupe de
// controle. La porte de la sentinelle est aussi ce qui REMET LE BUDGET A ZERO,
// la ou un `kill` le consomme.
//
// Usage :
//   node verify/berlioz-debout.mjs           # mesure, releve si besoin, dit
//   node verify/berlioz-debout.mjs --mesure  # mesure seulement, ne releve pas
//
// Sortie : 0 si Berlioz est debout a la fin, 1 sinon.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORTE = "http://127.0.0.1:8791";
const SECRET_FICHIER = path.join(os.homedir(), ".roster-sentinelle", "secret");

/**
 * LES DEUX PORTS ET LEUR CODE ATTENDU, et c'est volontairement un code exact.
 *
 * `426 Upgrade Required` est la reponse SAINE du pont : c'est un WebSocket
 * interroge en HTTP. Accepter « n'importe quelle reponse » rendrait l'outil
 * vert sur un pont qui rend 500, c'est-a-dire sur un Berlioz malade - un
 * instrument qui ne distingue pas vivant de malade ne sert qu'a rassurer.
 */
const PORTS = [
  { nom: "pont", url: "http://127.0.0.1:8790/", attendu: 426 },
  { nom: "mobile", url: "http://127.0.0.1:8792/", attendu: 200 },
];

/**
 * PORT TEMOIN. Il doit etre ferme, et la sonde doit y rendre 0.
 *
 * Sans lui, « le pont repond 426 » et « ma sonde rend toujours le code que
 * j'attends » sont indistinguables. Le temoin vit dans le MEME run et le MEME
 * instrument : c'est la seule forme qui prouve quelque chose.
 */
const TEMOIN = { nom: "temoin", url: "http://127.0.0.1:8797/" };

/** Code HTTP, ou 0 si personne ne repond. Jamais d'exception vers l'appelant. */
async function sonder(url, ms = 4000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal });
    return r.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(t);
  }
}

function lireSecret() {
  return fs.readFileSync(SECRET_FICHIER, "utf8").trim();
}

/**
 * L'etat de la sentinelle, en LECTURE SEULE.
 *
 * `/api/etat` et non `/api/vivant` : la seconde est ouverte sans secret mais
 * ne porte PAS `relances_consecutives`, or c'est precisement le compteur qui
 * distingue « debout » de « debout et a un plantage du silence ». La route
 * ouverte suffit a savoir si Berlioz vit ; elle ne suffit pas a savoir s'il
 * tient.
 */
async function etatSentinelle() {
  try {
    const s = lireSecret();
    const r = await fetch(`${PORTE}/api/etat?s=${encodeURIComponent(s)}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return { erreur: `porte HTTP ${r.status}` };
    return await r.json();
  } catch (e) {
    return { erreur: String(e?.message ?? e) };
  }
}

/** Relevement par la PORTE, jamais par systemctl. Une seule tentative. */
async function relever() {
  let secret;
  try {
    secret = lireSecret();
  } catch (e) {
    return { ok: false, raison: `secret illisible : ${e?.message ?? e}` };
  }
  try {
    const r = await fetch(`${PORTE}/?s=${encodeURIComponent(secret)}`, {
      method: "POST",
      body: "a=redemarrer",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    // La porte repond 303 sur succes (elle redirige vers sa page).
    return r.status === 303 || r.status === 200
      ? { ok: true, code: r.status }
      : { ok: false, raison: `porte HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, raison: String(e?.message ?? e) };
  }
}

/** Mesure complete : les deux ports plus le temoin. */
async function mesurer() {
  const ports = [];
  for (const p of PORTS) {
    const code = await sonder(p.url);
    ports.push({ ...p, code, ok: code === p.attendu });
  }
  const temoin = await sonder(TEMOIN.url);
  return { ports, temoin, debout: ports.every((p) => p.ok) };
}

function direMesure(m, prefixe) {
  for (const p of m.ports) {
    console.log(
      `${prefixe} ${p.nom.padEnd(7)} ${String(p.code).padStart(3)} ` +
        `(attendu ${p.attendu}) ${p.ok ? "ok" : "NON"}`
    );
  }
  console.log(`${prefixe} temoin  ${String(m.temoin).padStart(3)} (attendu   0) ${m.temoin === 0 ? "ok" : "NON"}`);
}

const mesureSeule = process.argv.includes("--mesure");

const avant = await mesurer();
direMesure(avant, "  ");

// LE TEMOIN EST UNE CONDITION DE VALIDITE, pas une ligne d'information. S'il
// repond, quelque chose ecoute sur un port cense etre ferme : la sonde ne
// mesure plus ce qu'elle croit, et son verdict ne vaut rien - ni le vert ni le
// rouge. On s'arrete plutot que de rendre un avis sur un instrument casse.
if (avant.temoin !== 0) {
  console.log(
    `\nINSTRUMENT NON VALIDE : le port temoin repond ${avant.temoin}. ` +
      `La sonde ne sait pas distinguer une reponse d'une absence, donc aucun ` +
      `verdict n'est rendu.`
  );
  process.exit(1);
}

const sentinelle = await etatSentinelle();
const budget = sentinelle.erreur
  ? `sentinelle injoignable (${sentinelle.erreur})`
  : `relances consecutives ${sentinelle.relances_consecutives}` +
    (sentinelle.abandonne ? " - ELLE A RENONCE, plus de relance automatique" : "") +
    (sentinelle.dernier_echec ? ` - dernier echec : ${JSON.stringify(sentinelle.dernier_echec)}` : "");

if (avant.debout) {
  // ON DIT LE BUDGET MEME QUAND TOUT VA BIEN. Debout avec 0 relance et debout
  // avec 3 sont deux mondes : le second est a un plantage du silence. Taire le
  // compteur quand c'est vert, c'est ne le montrer qu'une fois qu'il est trop
  // tard.
  console.log(`\nBERLIOZ DEBOUT - rien fait. ${budget}`);
  process.exit(0);
}

console.log(`\nBERLIOZ A TERRE. ${budget}`);

if (mesureSeule) {
  console.log("--mesure : aucun relevement tente.");
  process.exit(1);
}

console.log("Relevement par la porte de la sentinelle (jamais systemctl)...");
const r = await relever();
if (!r.ok) {
  console.log(`ECHEC DU RELEVEMENT : ${r.raison}`);
  process.exit(1);
}

// Laisser le temps au pont et au superviseur de se lever avant de re-mesurer :
// mesurer trop tot fabriquerait un faux echec, et on releverait une seconde
// fois un Berlioz qui etait simplement en train de demarrer.
await new Promise((r) => setTimeout(r, 6000));

const apres = await mesurer();
direMesure(apres, "  ");

if (!apres.debout) {
  // UNE SEULE TENTATIVE. Relever a nouveau transformerait un defaut
  // reproductible en bruit de fond - la panne qu'on ne diagnostique jamais
  // parce qu'elle ne se presente jamais comme une panne.
  console.log(
    "\nRELEVE ET RETOMBE - aucune seconde tentative. Reparer deux fois de " +
      "suite, c'est masquer. A diagnostiquer."
  );
  process.exit(1);
}

const apresSentinelle = await etatSentinelle();
console.log(
  `\nBERLIOZ ETAIT A TERRE, JE L'AI RELEVE. ` +
    `Budget avant : ${sentinelle.relances_consecutives ?? "?"} relance(s)` +
    (sentinelle.abandonne ? " (elle avait renonce)" : "") +
    `. Apres relevement : ${apresSentinelle.relances_consecutives ?? "?"}.`
);
process.exit(0);
