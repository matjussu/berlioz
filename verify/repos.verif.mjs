// VECTEUR DE L'ACCUEIL AU REPOS - refonte V7, lot 1b.
//
// La zone a deja vecu : posee par db5c725 (31/07) avec son vecteur
// accueil-repos, retiree par b50680d (04/09), rappelee par la spec V7 du 10/09
// et rendue COMPACTE par l'arbitrage Jarvis du 11/09 (option A). Ce vecteur
// reprend le decor de l'ancien - ordres poses dans les fichiers de bus sous le
// validateur du produit, journaux d'activite a leur chemin reel - et juge la
// bande nouvelle.
//
// CE QU'IL JUGE, avec son temoin :
//  1. LA PLACE ET LA CONDITION : sous le ciel quand RIEN n'attend, et absente
//     des qu'un accord attend.
//  2. LES TROIS COLONNES, bornees : chacune a de la matiere ET un cas limite qui
//     doit etre exclu. Sans exclus, "la colonne ne retient que ce qu'il faut"
//     serait vrai faute de candidats.
//  3. TROIS LIGNES PUIS "+N".
//  4. NON MESURE N'EST PAS SILENCIEUX. Temoin : sous
//     `repos-non-mesure-silencieux`, l'agent sans journal passe parmi les
//     silencieux, et le check doit ROUGIR.
//  5. NI ORANGE, NI PROSE.
//  6. A 1024 x 700, rien ne deborde.
//
// L'HEURE EST EPINGLEE SUR L'HEURE REELLE DU DEPART : la `prochaine` d'une
// automatisation est calculee par le moteur a l'heure REELLE, et les ordres et
// journaux du decor sont poses relativement a la meme epoque.
// ZERO QUOTA : doublure d'enfant, fixture d'usage ; aucun rituel n'arrive a
// echeance pendant le vecteur (le plus proche est a +1 h).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { poserEnveloppe, enveloppe } from "./decor-ordres.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures/repos";
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".png")) fs.rmSync(path.join(OUT, f));

const EPOQUE = Math.floor(Date.now() / 60_000) * 60_000;
const EPINGLE = { "roster:horloge-epinglee": String(EPOQUE) };
const ilYA = (h) => new Date(EPOQUE - h * 3_600_000).toISOString();
const hhmm = (h) => {
  const d = new Date(EPOQUE + h * 3_600_000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-repos-"));
const USAGE = path.join(WS, "usage.json");
fs.writeFileSync(
  USAGE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-09-11T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
    ],
  }),
);
const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: USAGE } });

// ---------------------------------------------------------------------------
// LE DECOR - chaque colonne a de la matiere ET un cas qui doit etre exclu.
// ---------------------------------------------------------------------------
for (const [slug, name] of [
  ["vigie", "Vigie"],
  ["dormeur", "Dormeur"],
  ["inconnu", "Inconnu"],
]) {
  await pont.rpc("agent.create", { slug, name, description: "decor du repos", allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
await pont.rpc("project.create", { slug: "berlioz", name: "Berlioz", repos: [], links: [] });

// LIVRE : quatre livraisons recentes (trois lignes, puis "+ 1 autre") et une
// hors fenetre. Poses dans les fichiers de bus, sous le validateur du produit
// (verify/decor-ordres.mjs) : les ordres sont DERIVES du bus.
let rang = 0;
const env = (type, payload, at) =>
  enveloppe({
    id: `${type}-${payload.order_id}`,
    ts: at ?? new Date(EPOQUE - 72 * 3_600_000 + rang++ * 60_000).toISOString(),
    from: "jarvis",
    to: "vigie",
    type,
    payload,
  });
const livrer = async (id, titre, h) => {
  await poserEnveloppe(WS, env("order", { order_id: id, title: titre, project: "berlioz" }));
  await poserEnveloppe(WS, env("order-done", { order_id: id }, ilYA(h)));
};
await livrer("o-r1", "LIVRE-RECENT-1", 1);
await livrer("o-r2", "LIVRE-RECENT-2", 2);
await livrer("o-r3", "LIVRE-RECENT-3", 3);
await livrer("o-r4", "LIVRE-RECENT-4", 4);
await livrer("o-vieux", "LIVRE-TROP-VIEUX", 40);

// PROCHAINS RITUELS : un rituel quotidien a +1 h et une automatisation
// quotidienne a +2 h y sont ; un rituel MANUEL (sans heure) et un rituel
// INACTIF n'y sont pas.
await pont.rpc("ritual.create", { slug: "brief-prochain", libelle: "BRIEF-PROCHAIN", kind: "brief", at: hhmm(1), project: "berlioz", destination: null, actif: true });
await pont.rpc("ritual.create", { slug: "rituel-manuel", libelle: "RITUEL-MANUEL", kind: "digest", at: null, project: "berlioz", destination: null, actif: true });
await pont.rpc("ritual.create", { slug: "rituel-eteint", libelle: "RITUEL-ETEINT", kind: "brief", at: hhmm(3), project: "berlioz", destination: null, actif: false });
await pont.rpc("automation.create", { slug: "veille-auto", mission: "VEILLE-AUTO", agents: ["vigie"], schedule: { type: "daily", at: hhmm(2) }, horaire_humain: null, actif: true });

// SILENCIEUX : Vigie a bouge il y a 1 h, Dormeur il y a 30 h, Inconnu n'a AUCUN
// journal - c'est le cas "non mesure". Chemin reel : agents/<slug>/activite.jsonl
// (celui que l'ancien vecteur avait du corriger, sur un chemin suppose).
const journal = (slug, h) => {
  const d = path.join(WS, "agents", slug);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "activite.jsonl"), JSON.stringify({ at: ilYA(h), outil: "Read", sens: "lecture", id: "x" }) + "\n");
};
journal("vigie", 1);
journal("dormeur", 30);

const srv = await startPreview({ command: pont.viteCommand() });

async function ouvrir({ sabotage = null, taille = { width: 1440, height: 900 } } = {}) {
  const s = await launchPage({
    device: taille,
    reducedMotion: "reduce",
    initStorage: { ...EPINGLE, ...(sabotage ? { "roster:ui-sabotage": sabotage } : {}) },
  });
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
  await s.page.waitForFunction(
    () => !!document.querySelector('[data-surface="tableau-de-bord"]') && !document.querySelector('[data-surface="rideau"]'),
    null,
    { timeout: 30_000 },
  );
  return s;
}
const attendre = (s, fn, arg, ms = 15_000) =>
  s.page
    .waitForFunction(fn, arg, { timeout: ms })
    .then(() => true)
    .catch(() => false);
const bande = () => !!document.querySelector('[data-surface="accueil-repos"]');
const colonne = (s, id) =>
  s.page.evaluate((i) => document.querySelector(`[data-surface="accueil-repos"] [data-colonne="${i}"]`)?.innerText ?? "", id);
const LISTES = () => {
  const q = (v) =>
    [...document.querySelectorAll(`[data-surface="accueil-repos"] [data-colonne="silencieux"] [data-silence="${v}"]`)].map((e) =>
      e.innerText.split("\n")[0].trim(),
    );
  return { mesures: q("mesure"), nonMesures: q("non-mesure") };
};

// ---------------------------------------------------------------------------
// 1 a 5 - rien n'attend : la bande, ses colonnes, ses bornes
// ---------------------------------------------------------------------------
{
  const s = await ouvrir();
  try {
    const vue = await attendre(s, bande);
    const p = await s.page.evaluate(() => {
      const r = (el) => el?.getBoundingClientRect() ?? null;
      const legende = [...document.querySelectorAll('[data-surface="accueil"] .rk-libelle')].find((e) => /^Agents · \d+$/.test(e.textContent.trim()));
      return {
        ciel: r(document.querySelector('[data-surface="tableau-de-bord"]'))?.bottom ?? null,
        bande: r(document.querySelector('[data-surface="accueil-repos"]')),
        registre: r(legende)?.top ?? null,
        accords: !!document.querySelector("[data-bandeau-accords]"),
      };
    });
    check(
      vue && !p.accords && p.bande && p.bande.top >= p.ciel - 1 && p.bande.bottom <= p.registre + 1,
      `1 rien n'attend : la bande est sous le ciel (${Math.round(p.ciel)}), au-dessus du registre (${Math.round(p.registre)}), bande ${Math.round(p.bande?.top)}-${Math.round(p.bande?.bottom)}`,
    );

    const livre = await colonne(s, "livre");
    check(
      ["LIVRE-RECENT-1", "LIVRE-RECENT-2", "LIVRE-RECENT-3"].every((x) => livre.includes(x)),
      "2 livre : les trois livraisons les plus recentes sont montrees",
    );
    check(!livre.includes("LIVRE-TROP-VIEUX"), "2 livre : une livraison de 40 h n'y est pas - la fenetre est bornee et ecrite");
    check(
      !livre.includes("LIVRE-RECENT-4") && /\+ 1 autre/.test(livre),
      `3 trois lignes, puis "+ 1 autre" : la quatrieme livraison est comptee, pas montree`,
    );

    const rituels = await colonne(s, "rituels");
    check(rituels.includes("BRIEF-PROCHAIN") && rituels.includes("VEILLE-AUTO"), "2 rituels : le rituel quotidien et l'automatisation a venir sont montres");
    check(!rituels.includes("RITUEL-MANUEL") && !rituels.includes("RITUEL-ETEINT"), "2 rituels : un rituel manuel et un rituel inactif n'y sont pas");
    check(
      rituels.indexOf("BRIEF-PROCHAIN") < rituels.indexOf("VEILLE-AUTO"),
      "2 rituels : du plus proche au plus lointain (+1 h avant +2 h)",
    );

    const l = await s.page.evaluate(LISTES);
    check(l.mesures.includes("Dormeur"), `2 silencieux : l'agent muet depuis 30 h est parmi les silencieux MESURES (${l.mesures.join(", ") || "aucun"})`);
    check(!l.mesures.includes("Vigie") && !l.nonMesures.includes("Vigie"), "2 silencieux : l'agent actif il y a 1 h n'apparait nulle part");
    check(
      l.nonMesures.includes("Inconnu") && !l.mesures.includes("Inconnu"),
      `4 l'agent sans journal est NON MESURE, jamais silencieux (non mesures : ${l.nonMesures.join(", ") || "aucun"})`,
    );

    const couleurs = await s.page.evaluate(() => {
      const sonde = document.createElement("span");
      document.body.append(sonde);
      sonde.style.color = "var(--rk-accent)";
      const a = getComputedStyle(sonde).color;
      sonde.style.color = "var(--rk-accent-txt)";
      const b = getComputedStyle(sonde).color;
      sonde.remove();
      const vues = [...document.querySelectorAll('[data-surface="accueil-repos"], [data-surface="accueil-repos"] *')].flatMap((e) => {
        const cs = getComputedStyle(e);
        return [cs.color, cs.backgroundColor, cs.borderTopColor, cs.borderBottomColor];
      });
      return { a, b, touches: vues.filter((c) => c === a || c === b).length, total: vues.length };
    });
    check(
      couleurs.total > 20 && couleurs.a !== couleurs.b && couleurs.touches === 0,
      `5 aucun orange dans la bande (${couleurs.touches} sur ${couleurs.total} couleurs relevees ; oranges du systeme ${couleurs.a} et ${couleurs.b})`,
    );
    const proses = await s.page.evaluate(() => document.querySelectorAll('[data-surface="accueil-repos"] p').length);
    check(proses === 0, `5 aucune phrase : pas un paragraphe dans la bande (${proses})`);
    await s.page.screenshot({ path: path.join(OUT, "repos-1440.png") });
    check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// TEMOIN DE 4 : sous le levier, l'agent sans journal passe parmi les silencieux.
{
  const s = await ouvrir({ sabotage: "repos-non-mesure-silencieux" });
  try {
    await attendre(s, bande);
    const l = await s.page.evaluate(LISTES);
    check(
      l.mesures.includes("Inconnu"),
      `SOUS LEVIER repos-non-mesure-silencieux, l'agent sans journal est range parmi les silencieux (${l.mesures.join(", ")}) : le check de 4 SAIT ROUGIR`,
    );
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 6 - a 1024 x 700
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1024, height: 700 } });
  try {
    await attendre(s, bande);
    const g = await s.page.evaluate(() => {
      const b = document.querySelector('[data-surface="accueil-repos"]').getBoundingClientRect();
      const legende = [...document.querySelectorAll('[data-surface="accueil"] .rk-libelle')].find((e) => /^Agents · \d+$/.test(e.textContent.trim()));
      return {
        debord: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        droite: b.right,
        registre: legende?.getBoundingClientRect().top ?? null,
        vw: innerWidth,
        vh: innerHeight,
      };
    });
    check(g.debord <= 0 && g.droite <= g.vw, `6 a 1024 x 700, rien ne deborde (${g.debord} px, bande jusqu'a ${Math.round(g.droite)})`);
    check(g.registre !== null && g.registre < g.vh, `6 le registre commence encore dans la fenetre (${Math.round(g.registre)} sur ${g.vh})`);
    await s.page.screenshot({ path: path.join(OUT, "repos-1024x700.png") });
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 1 bis - des qu'un accord attend, la bande se retire
// ---------------------------------------------------------------------------
await pont.rpc("approval.seed", { agent: "vigie", tool: "Bash", target: "git push origin main", title: "pousser la branche", risk: "high", context: null });
{
  const s = await ouvrir();
  try {
    const accord = await attendre(s, () => !!document.querySelector("[data-accord]"));
    const encore = await s.page.evaluate(() => !!document.querySelector('[data-surface="accueil-repos"]'));
    check(accord && !encore, `1 un accord attend : le bandeau est la (${accord}), la bande au repos non (${encore})`);
  } finally {
    await s.close();
  }
}

srv.stop();
pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
