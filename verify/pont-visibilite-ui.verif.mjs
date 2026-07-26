// Verif ECRAN CONFORMITE (pont declare-vs-reel) en MODE NAVIGATEUR, superviseur
// REEL. Ce que ce scenario prouve, et qui ne se prouve pas a sec : que l'ecran
// REND fidelement le verdict du moteur - une vraie divergence apparait ROUGE A
// L'ECRAN (pas seulement dans le moteur), un non-mesure apparait GRIS (distinct
// du vert), et le rendu est FALSIFIABLE (le levier pont-ui-tout-vert peint une
// divergence en vert -> ce que le vecteur detecte).
//
// Divergence injectee = D3 Sens 1 "declare mort" (DETERMINISTE, ne depend PAS de
// l'heritage MCP flaky - cf CONTRACT "Residu assume") : un agent declare un MCP
// dont la commande n'existe pas ; il ne connecte jamais -> divergence franche.
//
// Cout : un tour haiku (pour declencher system/init = le reel MCP). Espace de
// travail JETABLE (ROSTER_WORKSPACE temp) : on ne touche pas a l'AgentDesk reel.
//
// FALSIFIABILITE (exigence de l'ordre : "debrancher le rendu doit faire rougir
// le test") : une 2e page chargee avec la cle localStorage `roster:ui-sabotage
// = pont-ui-tout-vert` force verdictVisual a "match". Le vecteur exige alors que
// la MEME divergence apparaisse VERTE - preuve que le rendu SAIT mentir, donc que
// les assertions rouges de la 1re page mesurent le RENDU reel et pas le moteur.
// Rejouable a la main : VERIFY_UI_SABOTAGE=pont-ui-tout-vert fait ECHOUER les
// assertions rouges (le rouge disparait) - c'est le "prove the proof" cote UI.
//
// Usage : node verify/pont-visibilite-ui.verif.mjs

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const { check, done } = makeCheck();
fs.mkdirSync("verify/captures", { recursive: true });

// Couleurs attendues : LUES DANS LA PAGE, pas recopiees ici.
//
// Elles etaient ecrites en dur ("rgb(229, 72, 77)" pour le rouge, etc.). La
// repalettisation Berlioz du 2026-07-26 a change les trois jetons, et ce
// vecteur serait devenu rouge pour une raison qui n'a rien a voir avec ce
// qu'il garde : il aurait accuse le rendu alors que seule la palette avait
// bouge. Un instrument qui casse a chaque changement de peinture finit par
// etre desarme, et c'est comme ca qu'on perd une garantie.
//
// Ce qu'il doit prouver n'a jamais ete "le rouge vaut #e5484d". C'est :
//   - une divergence est peinte avec le jeton DANGER,
//   - un non-mesure n'est PAS peint avec le jeton OK,
//   - et ces jetons sont DISTINCTS les uns des autres.
// Les trois assertions tiennent avec des jetons lus a l'execution. La lecture
// des jetons ne relache rien : le levier de sabotage reste le juge, puisqu'il
// doit toujours faire basculer la divergence vers le jeton OK.
async function lireJetons(page) {
  return page.evaluate(() => {
    const sonde = document.createElement("span");
    document.body.appendChild(sonde);
    const lire = (jeton) => {
      sonde.style.color = `var(${jeton})`;
      return getComputedStyle(sonde).color;
    };
    const out = {
      danger: lire("--color-rk-danger"),
      ok: lire("--color-rk-ok"),
      nm: lire("--color-rk-nm"),
    };
    sonde.remove();
    return out;
  });
}

// LEVIER DE FALSIFICATION rejouable a la main. Pose sur la PAGE HONNETE (page 1)
// via VERIFY_UI_SABOTAGE=pont-ui-tout-vert : le rendu est alors force a "match",
// donc les assertions rouges (divergence rouge, non-mesure gris) ECHOUENT - le
// run rougit. C'est la preuve, cote env, que le test mesure le RENDU et pas le
// moteur (la page 2 le prouve deja en dur, ce levier le rend reproductible sur
// la page honnete elle-meme). Vide -> comportement normal (page 1 honnete).
const UI_SABOTAGE = process.env.VERIFY_UI_SABOTAGE || null;
if (UI_SABOTAGE) console.log(`[SABOTAGE UI] page honnete chargee avec roster:ui-sabotage=${UI_SABOTAGE} : les assertions rouges DOIVENT echouer.`);

// ---- Espace de travail JETABLE + agent menteur pre-seme sur disque.
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-pont-ui-"));
const AG = path.join(WS, "agents", "menteur");
fs.mkdirSync(path.join(AG, ".claude"), { recursive: true });
fs.writeFileSync(
  path.join(AG, "agent.json"),
  JSON.stringify(
    {
      slug: "menteur",
      name: "Menteur",
      description: "agent de test - MCP declare mort",
      color: "#e08bc0",
      model: "claude-haiku-4-5-20251001",
      allowed_tools: ["Read", "Glob", "Grep", "mcp__roster-bus__bus_publish"],
      last_session_id: null,
      created: "2026-07-23T00:00:00.000Z",
    },
    null,
    2,
  ),
);
fs.writeFileSync(path.join(AG, "CLAUDE.md"), "# Menteur\nAgent de test du pont Conformite.\n");
// LE MENSONGE : un MCP declare dont la commande n'existe pas -> jamais connecte.
fs.writeFileSync(
  path.join(AG, ".claude", "settings.json"),
  JSON.stringify({ mcpServers: { fantome: { command: "/usr/bin/ce-binaire-nexiste-pas", args: [] } } }, null, 2),
);

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
// ROSTER_SABOTAGE=pont-baseline-instable : FORCE l'instabilite de la baseline
// heritee (les 2 captures different a coup sur) -> D3 Sens 2 DETERMINISTIQUEMENT
// NON MESURE. Sans ce forcage, "instable -> gris" ne se prouverait que sur un run
// flaky chanceux (finding #2). On prouve donc l'absence de mur de rouges A COUP SUR.
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_SABOTAGE: "pont-baseline-instable" },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 12_000);
  bridge.stdout.on("data", (d) => {
    if (String(d).includes("ws://")) {
      clearTimeout(t);
      resolve();
    }
  });
});

const srv = await startPreview({ command: "./node_modules/.bin/vite --port {port} --strictPort" });

// Lit un chip de verdict (libelle + couleur calculee) dans le panneau ouvert.
// `cle` : "declare mort" (volet D3 Sens 1) ou un libelle de dimension ("Effort").
function lireChip(page, cle) {
  return page.evaluate((cle) => {
    const dlg = document.querySelector('[role="dialog"][aria-label^="Conformité"]');
    if (!dlg) return { trouve: false };
    // Cherche le span-libelle exact, puis le chip = span frere portant un des 4 mots.
    const MOTS = ["match", "divergence", "non mesuré", "défaut"];
    const labels = [...dlg.querySelectorAll("span")].filter((s) => s.textContent?.trim() === cle);
    for (const lab of labels) {
      const row = lab.parentElement;
      if (!row) continue;
      const chip = [...row.querySelectorAll("span")].find((s) => {
        const t = s.textContent?.trim() ?? "";
        return MOTS.some((m) => t === m);
      });
      if (chip) {
        return { trouve: true, libelle: chip.textContent.trim(), couleur: getComputedStyle(chip).color };
      }
    }
    return { trouve: false };
  }, cle);
}

// Ouvre le panneau Conformite et attend que le reel MCP soit MESURE (le tour a
// produit system/init). Re-mesure si besoin (robuste au timing d'init).
async function ouvrirEtMesurer(page) {
  await page.click('button[aria-label^="Conformité de"]');
  await page.waitForFunction(
    () => document.querySelector('[role="dialog"][aria-label^="Conformité"]'),
    { timeout: 15_000 },
  );
  // Attend un verdict MCP non "non mesuré" (init arrive), en re-mesurant.
  // Budget genereux : l'init arrive au DEMARRAGE du tour, mais le tour peut
  // mettre quelques secondes a demarrer selon la charge SDK.
  for (let i = 0; i < 20; i++) {
    const ok = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"][aria-label^="Conformité"]');
      const lab = [...(dlg?.querySelectorAll("span") ?? [])].find((s) => s.textContent?.trim() === "déclaré mort");
      if (!lab) return false;
      const chip = [...lab.parentElement.querySelectorAll("span")].find((s) =>
        ["match", "divergence", "non mesuré", "défaut"].includes(s.textContent?.trim() ?? ""),
      );
      return chip && chip.textContent.trim() !== "non mesuré";
    });
    if (ok) return true;
    await page.click("button:has-text('Réconcilier')").catch(() => {});
    await page.waitForTimeout(2000);
  }
  return false;
}

let page1;
try {
  // ================= PAGE 1 : rendu HONNETE =================
  // (sauf sous VERIFY_UI_SABOTAGE : le rendu est force a "match" -> les
  // assertions rouges ci-dessous DOIVENT echouer, c'est la falsification.)
  const s = await launchPage({
    device: "desktop",
    initStorage: UI_SABOTAGE ? { "roster:ui-sabotage": UI_SABOTAGE } : undefined,
  });
  page1 = s;
  await s.page.setViewportSize({ width: 1440, height: 950 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.body.innerText.toLowerCase().includes("menteur"));

  // Agent seul -> auto-selectionne. On le demarre puis on lui envoie un tour
  // minimal (declenche system/init = le reel MCP ; aucun tool-call = D2 non mesure).
  await s.page.click("button:has-text('Relancer Menteur')");
  // ATTENDRE que le composer soit ACTIF (agent idle), pas seulement "plus
  // arrete" : taper pendant le DEMARRAGE laisse le champ desactive, la saisie est
  // perdue, aucun tour ne part -> aucun init -> MCP non mesure (flake du 1er jet).
  await s.page.waitForFunction(
    () => {
      const t = document.querySelector("textarea");
      return t && !t.disabled;
    },
    { timeout: 45_000 },
  );
  const zone = await s.page.$("textarea");
  await zone.click();
  await zone.type("Reponds uniquement par le mot: OK.");
  await s.page.keyboard.press("Enter");
  await settle(s.page, { images: false, extraMs: 400 });

  const mesure = await ouvrirEtMesurer(s.page);
  check(mesure, "Le reel MCP est mesure apres le tour (system/init capture)");
  await settle(s.page, { images: false, extraMs: 300 });

  // --- DIVERGENCE -> ROUGE A L'ECRAN (D3 Sens 1 declare-mort) ---
  const JETONS = await lireJetons(s.page);
  // Un systeme de palette qui ferait converger deux de ces trois jetons rendrait
  // les verdicts indistinguables SANS qu'aucune assertion ci-dessous ne rougisse.
  // On le refuse explicitement, c'est le socle des trois checks suivants.
  check(
    JETONS.danger !== JETONS.ok && JETONS.nm !== JETONS.ok && JETONS.danger !== JETONS.nm,
    `Les trois jetons de verdict sont DISTINCTS (danger ${JETONS.danger}, ok ${JETONS.ok}, non-mesure ${JETONS.nm})`,
  );

  const dm = await lireChip(s.page, "déclaré mort");
  check(dm.trouve && dm.libelle === "divergence", `D3 Sens 1 rendu "divergence" (obtenu "${dm.libelle}")`);
  check(dm.couleur === JETONS.danger, `Le chip divergence est ROUGE a l'ecran (${dm.couleur} == danger)`);

  const fantomeVisible = await s.page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"][aria-label^="Conformité"]');
    return (dlg?.innerText ?? "").includes("fantome");
  });
  check(fantomeVisible, "Le MCP fautif « fantome » est NOMME a l'ecran (pas juste un rouge muet)");

  // --- FINDING #2 : le volet "surface" (Sens 2) ne doit JAMAIS etre un MUR de
  // rouges sur les connecteurs ambiants herites. Instabilite FORCEE (levier) ->
  // il tombe DETERMINISTIQUEMENT en "non mesuré" GRIS. (Sans le gate, Matteo
  // verrait 14 faux-rouges des sa 1re ouverture en dev.)
  const surf = await lireChip(s.page, "surface");
  check(surf.trouve && surf.libelle === "non mesuré", `Surface (Sens 2) = "non mesuré" sous instabilite forcee (obtenu "${surf.libelle}")`);
  check(surf.couleur === JETONS.nm, `Surface peinte en GRIS non-mesure (${surf.couleur}), ni rouge ni vert`);
  // 0 MUR DE ROUGE : aucun connecteur ambiant accuse a l'ecran (la phrase de
  // surface-divergence n'apparait pas ; le detail est une RAISON, pas une liste).
  const murDeRouge = await s.page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"][aria-label^="Conformité"]');
    return (dlg?.innerText ?? "").includes("ni declare ni herite") || (dlg?.innerText ?? "").includes("ni déclaré ni hérité");
  });
  check(!murDeRouge, "AUCUN mur de rouges : pas de liste de connecteurs ambiants accuses a l'ecran");

  // --- NON MESURE -> GRIS, distinct du vert (D2 effort, aucun tool-call) ---
  const eff = await lireChip(s.page, "Effort");
  check(eff.trouve && eff.libelle === "non mesuré", `D2 effort rendu "non mesuré" (obtenu "${eff.libelle}")`);
  check(eff.couleur !== JETONS.ok, `Le "non mesuré" n'est PAS peint en vert (${eff.couleur} != ok) - honnetete`);

  // Nom de capture SEPARE selon le mode : un run env-sabote ne doit PAS ecraser
  // la capture HONNETE (sinon le fichier commite montrerait le rendu menteur).
  const capName = UI_SABOTAGE ? "pont-visibilite-ui-sabote.png" : "pont-visibilite-divergence.png";
  await s.page.screenshot({ path: `verify/captures/${capName}` });
  check(s.consoleErrors.length === 0, `0 erreur console page honnete (${s.consoleErrors.length})`);
  if (s.consoleErrors.length) console.error(s.consoleErrors);
  await s.close();
  page1 = null;

  // ================= PAGE 2 : FALSIFIABILITE =================
  // MEME agent (deja demarre + init produit), mais le rendu est SABOTE : le
  // levier force verdictVisual a "match". La divergence DOIT apparaitre VERTE.
  // Si elle restait rouge, le rendu ignorerait le levier -> le test ne mesurerait
  // pas le rendu reel. On exige donc le vert ici.
  const sab = await launchPage({
    device: "desktop",
    initStorage: { "roster:ui-sabotage": "pont-ui-tout-vert" },
  });
  await sab.page.setViewportSize({ width: 1440, height: 950 });
  await gotoWithRetry(sab.page, srv.baseUrl, () => document.body.innerText.toLowerCase().includes("menteur"));
  await ouvrirEtMesurer(sab.page);
  await settle(sab.page, { images: false, extraMs: 300 });

  const dmSab = await lireChip(sab.page, "déclaré mort");
  check(
    dmSab.trouve && dmSab.libelle === "match" && dmSab.couleur === JETONS.ok,
    `FALSIFIABILITE : sous pont-ui-tout-vert la MEME divergence est peinte VERTE ("${dmSab.libelle}", ${dmSab.couleur}) -> le rendu SAIT mentir, donc le test mesure bien le rendu`,
  );
  await sab.page.screenshot({ path: "verify/captures/pont-visibilite-sabotage-vert.png" });
  await sab.close();
} finally {
  if (page1) await page1.close().catch(() => {});
  srv.stop();
  bridge.kill();
  try {
    fs.rmSync(WS, { recursive: true, force: true });
  } catch {
    /* nettoyage best-effort */
  }
}
done();
