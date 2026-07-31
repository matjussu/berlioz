// VECTEUR DE L'ACCES DISTANT DE LA VUE MOBILE.
//
// La vue mobile parlait d'exposition reseau sans jamais rien mesurer. Elle
// proposait `http://<adresse du poste sur le WiFi>:8792` - un trou a remplir a
// la main - pendant que le moteur connaissait l'adresse et la jetait.
//
// ------------------------------------------------------------------------
// CE QUE CE VECTEUR PROTEGE, ET IL Y A TROIS DEGRES DE VERITE A NE PAS FONDRE
//
// 1. "Tailscale tourne, ce poste porte telle IP" - c'est `detecterTailnet()`,
//    et c'est un DRAPEAU. Vrai, utile, et insuffisant : il ne dit pas qu'une
//    requete arrive.
// 2. "Cette adresse a repondu depuis ce poste" - c'est la sonde, qui COMPOSE
//    l'adresse. Un 401 y est la meilleure reponse possible, pas un pis-aller :
//    il prouve d'un coup que le socket a repondu SUR CETTE ADRESSE et que la
//    garde d'authentification etait vivante.
// 3. "Le telephone peut s'y connecter" - JAMAIS MESURE ICI, et l'ecran doit le
//    dire. Une requete que le poste s'adresse a lui-meme peut boucler dans la
//    pile locale sans sortir : elle reussit la ou un pare-feu entrant ou une
//    ACL Tailscale bloquerait un vrai client.
//
// Le degre 3 est le plus dangereux parce que la sonde a l'air d'etre une
// mesure de bout en bout. C'est une garantie faite de TEXTE, donc elle a son
// levier (F3).
//
// ------------------------------------------------------------------------
// ET TROIS ETATS DE SONDE, PAS DEUX
//
// `repond` / `ne-repond-pas` / `non-mesure`. Un delai depasse n'est PAS un
// verdict negatif : ce peut etre un demarrage en cours ou une machine chargee.
// Le rendre negatif fabriquerait une certitude a partir d'une absence - le
// defaut qu'on repare, retourne.
//
// PERIMETRE : toutes les assertions portent sur `[data-surface="acces-distant"]`.
// Cinquieme famille (31/07) - un selecteur plus large que la propriete affirmee
// accuse le produit d'une faute qui n'existe pas.
//
// ZERO QUOTA : dev-bridge, aucune session SDK.

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { detecterTailnet } from "../sidecar/src/mobile/tailnet.mjs";

const { check, done } = makeCheck();
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

// Leviers, EXECUTES et pas seulement documentes (lecon du 23/07) :
//   VERIFY_UI_SABOTAGE=tailnet-sonde-debranchee  -> B rougit
//   VERIFY_UI_SABOTAGE=tailnet-portee-muette     -> D rougit
// Levier MOTEUR, pose par variable d'environnement du superviseur :
//   ROSTER_SABOTAGE=tailnet-joignable-suppose    -> C rougit
const UI_SABOTAGE = process.env.VERIFY_UI_SABOTAGE || null;
const MOTEUR_SABOTAGE = process.env.VERIFY_MOTEUR_SABOTAGE || null;
if (UI_SABOTAGE) console.log(`[SABOTAGE UI] roster:ui-sabotage=${UI_SABOTAGE}`);
if (MOTEUR_SABOTAGE) console.log(`[SABOTAGE MOTEUR] ROSTER_SABOTAGE=${MOTEUR_SABOTAGE}`);

const WS = path.join(os.tmpdir(), "berlioz-mobile-tailnet");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// ---------------------------------------------------------------------------
// GARDE DE DECOR, SUR LE DECOR - pas sur le produit.
//
// Ce vecteur mesure un ecran qui rend l'etat REEL du tailnet de la machine. Si
// Tailscale n'est pas monte ici, l'ecran a raison de dire "pas joignable", et
// les assertions sur l'adresse et la sonde ne mesureraient RIEN. On refuse
// alors de conclure au lieu de rendre un vert qui ne vaut rien.
//
// Une garde branchee sur le PRODUIT accuserait le harnais quand le produit
// casse (famille 1, 30/07) : celle-ci lit la CLI Tailscale, pas l'ecran.
// ---------------------------------------------------------------------------
const det = detecterTailnet();
if (!det.up || !det.ipv4) {
  console.log(
    `NON MESURE : le tailnet de cette machine n'est pas monte (${det.raison ?? "raison inconnue"}).\n` +
      "Ce vecteur mesure un ecran qui rend l'etat REEL : sans tailnet, il n'y a rien a rendre.\n" +
      "Ce n'est PAS un vert - relancer sur une machine connectee au tailnet.",
  );
  process.exit(2);
}

// LE DECOR SE NETTOIE AVANT DE MESURER, ET SUR LES DEUX PORTS.
//
// 8790 est le pont de dev, 8792 l'ecoute mobile. Un residu d'une execution
// precedente sur 8792 fait echouer `mobile.start` en EADDRINUSE - et le
// vecteur accuse alors le produit d'un defaut qui appartient au decor. C'est
// arrive au premier jet de ce fichier.
//
// On tue PAR PORT, jamais par un grep sur un nom de process : un grep se
// trouve lui-meme, et il tue ce qu'il ne visait pas.
const tuerPorts = () => {
  for (const port of [8790, 8792]) {
    try {
      execSync(`fuser -k ${port}/tcp 2>/dev/null`);
    } catch {
      /* port libre */
    }
  }
};
const tuerPont = tuerPorts;

tuerPorts();
const pont = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS,
    ...(MOTEUR_SABOTAGE ? { ROSTER_SABOTAGE: MOTEUR_SABOTAGE } : {}),
  },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 15_000);
  pont.stdout.on("data", (d) => {
    if (String(d).includes("ws://")) {
      clearTimeout(t);
      resolve();
    }
  });
});

async function rpc(method, params) {
  const ws = new WebSocket("ws://localhost:8790");
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 20_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({
  device: "desktop",
  reducedMotion: "reduce",
  initStorage: UI_SABOTAGE ? { "roster:ui-sabotage": UI_SABOTAGE } : undefined,
});
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

// PONT MONO-CLIENT : apres tout `rpc()`, la page est rechargee avant qu'on lui
// redemande quoi que ce soit (lecon du 30/07, famille 3).
const ouvrirVueMobile = async () => {
  await s.page.reload();
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
    null,
    { timeout: 20_000 },
  );
  await s.page.click('[data-surface="barre-haute"] button:has-text("Réglages")').catch(() => {});
  await s.page.waitForSelector('[data-porte="mobile"]', { timeout: 10_000 });
  await s.page.click('[data-porte="mobile"]');
  // ON ATTEND L'ETAT MESURE, pas la presence de la surface : elle existe des le
  // premier rendu (y compris pendant la mesure), donc l'attendre ne prouverait
  // rien sur ce qu'elle affiche.
  await s.page
    .waitForFunction(
      () => document.querySelector('[data-surface="acces-distant"] [data-tailnet]') !== null,
      null,
      { timeout: 15_000 },
    )
    .catch(() => {});
};

const surface = () =>
  s.page.evaluate(() => {
    const el = document.querySelector('[data-surface="acces-distant"]');
    if (!el) return null;
    return {
      texte: el.innerText,
      html: el.outerHTML,
      tailnet: el.querySelector("[data-tailnet]")?.dataset.tailnet ?? null,
      sonde: el.querySelector("[data-sonde]")?.dataset.sonde ?? null,
      url: el.querySelector("[data-url-distante]")?.textContent?.trim() ?? null,
    };
  });

const attendreSonde = async (etats) =>
  s.page
    .waitForFunction(
      (attendus) => {
        const v = document.querySelector('[data-surface="acces-distant"] [data-sonde]');
        return !!v && attendus.includes(v.dataset.sonde);
      },
      etats,
      { timeout: 20_000 },
    )
    .catch(() => {});

try {
  await s.page.setViewportSize({ width: 1440, height: 980 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
  );

  // -------------------------------------------------------------------
  // A. SANS ECOUTE : AUCUNE ADRESSE INVENTEE, ET LA SONDE NE CONCLUT PAS
  //
  // C'est l'etat de depart, et c'est celui ou il serait le plus tentant de
  // fabriquer : le tailnet est up, l'IP est connue, on POURRAIT composer une
  // adresse. Rien n'ecoute derriere, donc elle serait morte.
  // -------------------------------------------------------------------
  const avant = await rpc("mobile.status");
  check(
    avant.ecoute === false,
    `decor valide : aucune ecoute mobile au depart (${JSON.stringify(avant.ecoute)})`,
  );

  await ouvrirVueMobile();
  await attendreSonde(["repond", "ne-repond-pas", "non-mesure"]);
  const eteint = await surface();
  check(eteint !== null, "la surface d'acces distant existe dans la vue mobile");
  if (!eteint) throw new Error("porte absente : la suite ne mesurerait rien");

  check(
    eteint.url === null,
    eteint.url
      ? `une adresse est proposee alors que rien n'ecoute : elle est morte (${eteint.url})`
      : "aucune adresse n'est proposee tant que rien n'ecoute - on ne fabrique pas une adresse morte",
  );
  check(
    eteint.sonde === "non-mesure",
    `sans ecoute, la sonde rend NON MESURE et non un verdict negatif (${eteint.sonde})`,
  );

  // -------------------------------------------------------------------
  // B. AVEC ECOUTE : L'ADRESSE EST MESUREE, PLUS UN TROU A REMPLIR
  //
  // L'ancien ecran affichait `http://<adresse du poste sur le WiFi>:8792`.
  // L'adresse doit maintenant porter l'IP tailnet REELLE de cette machine,
  // celle que la CLI Tailscale rapporte - pas une supposition du vecteur.
  // -------------------------------------------------------------------
  await rpc("mobile.start", { host: "0.0.0.0" });
  await ouvrirVueMobile();
  await attendreSonde(["repond", "ne-repond-pas", "non-mesure"]);
  const allume = await surface();

  check(
    allume.tailnet === "up",
    `l'ecran rend l'etat REEL du tailnet mesure par la CLI (${allume.tailnet})`,
  );
  check(
    allume.texte.includes(det.ipv4),
    `l'adresse tailnet REELLE de ce poste est affichee (${det.ipv4})`,
  );
  check(
    allume.url === `http://${det.ipv4}:8792/`,
    allume.url
      ? `l'adresse a composer est MESUREE, plus un trou a remplir (${allume.url})`
      : "aucune adresse affichee alors que le tailnet est up et que l'ecoute est active",
  );
  check(
    !/adresse du poste sur le WiFi/i.test(allume.texte),
    "le gabarit a remplir a la main a disparu de cette surface",
  );

  // -------------------------------------------------------------------
  // C. LA SONDE A REELLEMENT COMPOSE L'ADRESSE
  //
  // On ne se contente pas de l'affichage : on verifie que le moteur a bien
  // recu une reponse HTTP, avec son code. 401 est l'attendu - le serveur
  // mobile refuse toute requete sans jeton, y compris sur une route inconnue.
  //
  // Sous levier moteur `tailnet-joignable-suppose`, le verbe rend "repond"
  // SANS composer : l'ecran affiche la meme chose, et c'est l'assertion sur le
  // CODE HTTP reellement obtenu qui doit tomber... sauf qu'un sabotage qui
  // fabrique aussi le code passerait. On mesure donc autrement : on ETEINT
  // l'ecoute et on exige que la sonde cesse de dire "repond". Un sabotage qui
  // suppose continuera de l'affirmer.
  // -------------------------------------------------------------------
  check(
    allume.sonde === "repond",
    `la sonde a compose l'adresse et une reponse est revenue (${allume.sonde})`,
  );
  const mesure = await rpc("mobile.joignable");
  check(
    mesure.etat === "repond" && mesure.code === 401 && mesure.url.startsWith(`http://${det.ipv4}:`),
    `le moteur a recu une VRAIE reponse HTTP sur l'adresse tailnet (${mesure.etat}, code ${mesure.code}, ${mesure.url})`,
  );
  check(
    /a répondu depuis ce poste/i.test(allume.texte) && /\d{2}:\d{2}:\d{2}/.test(allume.texte),
    "l'ecran dit que l'adresse A REPONDU, et il DATE la mesure - une reponse d'il y a dix minutes n'est pas une reponse maintenant",
  );

  await s.page.screenshot({ path: path.join(OUT, "mobile-tailnet-repond.png") });

  // -------------------------------------------------------------------
  // D. LA PORTEE DE LA MESURE EST DITE, ET ELLE S'ARRETE AVANT LE TELEPHONE
  //
  // L'assertion la plus importante du fichier. La sonde a l'air d'une mesure
  // de bout en bout et elle ne l'est pas : elle part de ce poste et y revient.
  // Sans cette phrase, "a repondu" se lit "le telephone y accede".
  //
  // Garantie faite de TEXTE, donc elle doit prouver qu'elle sait manquer.
  // -------------------------------------------------------------------
  const portee = await s.page.evaluate(
    () => document.querySelector('[data-surface="acces-distant"] [data-portee]')?.innerText ?? "",
  );
  check(
    /pas que votre téléphone/i.test(portee) && /part de ce poste/i.test(portee),
    portee
      ? `l'ecran DIT que la verification part de ce poste et n'atteste pas l'acces du telephone (lu : "${portee.replace(/\n/g, " ").slice(0, 130)}")`
      : "l'ecran ne dit PAS la portee de sa mesure : 'a repondu' se lira 'le telephone y accede', ce qui n'a pas ete mesure",
  );

  // VOCABULAIRE. La surface ne doit jamais affirmer un acces qu'elle n'a pas
  // mesure. On retire d'abord la phrase de portee - qui contient legitimement
  // "téléphone" dans une negation - puis on bannit l'affirmation.
  //
  // La forme compte : un motif tordu pour epargner sa propre phrase finit par
  // epargner la phrase fautive qui lui ressemble (defaut trouve ce matin sur
  // la validation MCP).
  const sansPortee = allume.texte.replace(portee, "");
  const affirme = sansPortee.match(/\b(joignable depuis|accessible depuis|votre téléphone (peut|accède))/gi) ?? [];
  check(
    affirme.length === 0,
    affirme.length === 0
      ? "hors de la phrase de portee, la surface n'affirme jamais que le telephone accede"
      : `la surface affirme un acces du telephone qu'elle n'a pas mesure (${affirme.join(", ")})`,
  );

  // -------------------------------------------------------------------
  // E. ON ETEINT : LA SONDE CESSE DE DIRE "REPOND"
  //
  // C'est l'assertion qui distingue une mesure d'un drapeau, et c'est elle qui
  // porte le levier moteur. Un `mobile.joignable` qui SUPPOSE continuera
  // d'affirmer "repond" alors que plus rien n'ecoute.
  // -------------------------------------------------------------------
  await rpc("mobile.stop");
  await ouvrirVueMobile();
  await attendreSonde(["repond", "ne-repond-pas", "non-mesure"]);
  const apresArret = await surface();
  check(
    apresArret.sonde !== "repond",
    apresArret.sonde === "repond"
      ? "l'ecoute est ETEINTE et la sonde affirme toujours que l'adresse repond : elle deduit au lieu de composer"
      : `l'ecoute eteinte, la sonde cesse d'affirmer une reponse (${apresArret.sonde})`,
  );
  check(
    apresArret.url === null,
    "et l'adresse a composer disparait avec l'ecoute - elle ne survit pas a ce qu'elle decrivait",
  );

  await s.page.screenshot({ path: path.join(OUT, "mobile-tailnet-eteint.png") });

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.kill();
  tuerPont();
}

done();
