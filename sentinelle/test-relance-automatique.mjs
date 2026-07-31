// SENTINELLE : LA RELANCE AUTOMATIQUE, PROUVEE EN TUANT.
//
// Arbitrage Matteo du 31/07 a 13h20 : Berlioz doit se relever seul quand il
// tombe. `observer_seulement` passe a false.
//
// CE QUE CE VECTEUR REFUSE DE FAIRE : lire le drapeau. Verifier qu'un booleen
// vaut false ne mesure que le booleen - c'est du cablage constate, pas un
// comportement. La propriete est "il revient", et elle se prouve en TUANT.
//
// DEUX ETAGES, ET LE PREMIER EST LE PLUS IMPORTANT.
//
//   Etage 1, PROCESSUS REEL : une vraie sentinelle, lancee comme le service la
//   lance, sans qu'on lui demande RIEN. Elle doit lever Berlioz d'elle-meme,
//   puis le relever apres qu'on l'a tue. Cet etage coute 20 secondes d'attente
//   et il est non negociable : c'est le seul qui prouve que la BOUCLE appelle
//   `surveiller`. Un `surveiller` parfait que personne n'appelle serait un
//   verbe injoignable - le motif qu'on a paye quatre fois ailleurs.
//
//   Etage 2, EN PROCESSUS : la borne. `surveiller` est appele directement, sur
//   des processus reels mais sans attendre les tours de boucle. On y exerce ce
//   que l'etage 1 ne peut pas atteindre en un temps raisonnable : l'abandon
//   apres MAX_RELANCES, et l'etat de la sentinelle APRES avoir renonce.
//
// Usage : node sentinelle/test-relance-automatique.mjs

import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

const portLibre = () =>
  new Promise((res) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
  });

const vivant = (pid) => {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const dors = (ms) => new Promise((r) => setTimeout(r, ms));

/** Un "Berlioz" qui vit jusqu'a ce qu'on le tue. */
const COMMANDE_STABLE = [process.execPath, "-e", "setInterval(() => {}, 1000)"];
/** Un "Berlioz" qui meurt aussitot : de quoi epuiser la borne. */
const COMMANDE_QUI_MEURT = [process.execPath, "-e", "process.exit(1)"];

function ecrireConfig(dir, argv, port) {
  fs.writeFileSync(
    path.join(dir, "config.json"),
    JSON.stringify({ argv, cwd: RACINE, port, observer_seulement: false }, null, 2)
  );
}

// ============ ETAGE 1 : PROCESSUS REEL, PERSONNE NE LUI DEMANDE RIEN ========
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sentinelle-relance-"));
  const port = await portLibre();
  ecrireConfig(dir, COMMANDE_STABLE, port);

  const sentinelle = spawn(process.execPath, [path.join(RACINE, "sentinelle/sentinel.mjs")], {
    env: { ...process.env, SENTINEL_DIR: dir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const lireEtatDisque = () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(dir, "etat.json"), "utf8"));
    } catch {
      return {};
    }
  };
  /** Attend qu'un pid VIVANT et different de `sauf` apparaisse. Borne. */
  const attendrePid = async (sauf, msMax) => {
    const t0 = Date.now();
    while (Date.now() - t0 < msMax) {
      const p = lireEtatDisque().pid;
      if (p && p !== sauf && vivant(p)) return p;
      await dors(250);
    }
    return null;
  };

  try {
    // ---------- R0 : elle leve Berlioz TOUTE SEULE ----------
    // Aucun geste manuel, aucune requete. Si la boucle n'appelait pas
    // `surveiller`, ce controle resterait a null et rougirait.
    const premier = await attendrePid(null, 20_000);
    check(
      Boolean(premier),
      `R0: sans qu'on lui demande rien, la sentinelle a LEVE Berlioz (pid ${premier}) - donc la boucle appelle bien surveiller`
    );

    if (premier) {
      // ---------- R1 : ON LE TUE. Il doit revenir. ----------
      process.kill(premier, "SIGKILL");
      await dors(300);
      check(!vivant(premier), "R1: Berlioz est bien mort (la condition est reelle, pas supposee)");

      const second = await attendrePid(premier, 20_000);
      check(
        Boolean(second),
        `R1: il est RELEVE tout seul, sous un nouveau pid (${premier} -> ${second})`
      );
      check(second !== premier, "R1: et c'est bien un nouveau processus, pas un souvenir d'etat");

      // ---------- R2 : le compteur de relances CONSECUTIVES l'est ----------
      // Une observation de vivacite rompt la chaine. Sans ca, le compteur ne
      // redescendait jamais et un Berlioz qui tombe une fois par semaine
      // epuisait son budget en trois semaines.
      const t0 = Date.now();
      let remisAZero = false;
      while (Date.now() - t0 < 15_000) {
        if ((lireEtatDisque().relances ?? 0) === 0 && vivant(lireEtatDisque().pid)) {
          remisAZero = true;
          break;
        }
        await dors(250);
      }
      check(
        remisAZero,
        `R2: Berlioz vivant remet les relances CONSECUTIVES a zero (relances=${lireEtatDisque().relances})`
      );

      const dernier = lireEtatDisque().pid;
      if (vivant(dernier)) process.kill(dernier, "SIGKILL");
    }
  } finally {
    sentinelle.kill("SIGTERM");
    await dors(200);
    const reste = lireEtatDisque().pid;
    if (vivant(reste)) {
      try {
        process.kill(reste, "SIGKILL");
      } catch {
        /* deja mort */
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ============ ETAGE 2 : LA BORNE, ET CE QU'ELLE LAISSE DERRIERE ============
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sentinelle-borne-"));
  const port = await portLibre();
  ecrireConfig(dir, COMMANDE_QUI_MEURT, port);
  process.env.SENTINEL_DIR = dir;
  process.env.SENTINEL_MAX = "2";
  // Import APRES avoir pose l'environnement : le module lit DIR et MAX au
  // chargement.
  const S = await import(`./sentinel.mjs?borne=${port}`);

  try {
    check(S.MAX_RELANCES === 2, `B0: la borne du decor est bien 2 (lue: ${S.MAX_RELANCES})`);

    // Chaque tour : le processus est mort (il sort aussitot), donc c'est une
    // relance. On tourne jusqu'a l'abandon, en bornant la boucle du test
    // lui-meme - une boucle de test sans borne masquerait un abandon qui
    // n'arrive jamais.
    const actions = [];
    for (let i = 0; i < 6; i++) {
      const r = S.surveiller({ spawnFn: undefined });
      actions.push(r.action);
      if (r.action === "abandon") break;
      await dors(120); // laisser le fils sortir
    }
    check(
      actions.includes("relance"),
      `B1: elle a bien RELANCE avant d'abandonner (actions: ${actions.join(", ")})`
    );
    check(
      actions[actions.length - 1] === "abandon",
      `B1: et elle FINIT PAR RENONCER - s'acharner masquerait la panne (actions: ${actions.join(", ")})`
    );
    check(
      actions.filter((a) => a === "relance").length <= S.MAX_RELANCES,
      `B1: sans depasser sa borne (${actions.filter((a) => a === "relance").length} relance(s) pour un maximum de ${S.MAX_RELANCES})`
    );

    // ---------- B2 : APRES l'abandon, elle reste JOIGNABLE et HONNETE ----------
    // Une borne qui transforme le surveillant en mort silencieux serait pire
    // que l'acharnement qu'elle evite. Un abandon DIT vaut mieux qu'un abandon
    // subi - meme raisonnement que le rouge declare.
    const e = S.etat();
    check(e.abandonne === true, "B2: apres l'abandon, l'etat le DIT (abandonne=true)");
    check(e.roster === "arrete", "B2: et il ne pretend pas que Berlioz tourne");
    check(
      typeof e.relances_consecutives === "number" && e.relances_consecutives >= S.MAX_RELANCES,
      `B2: le compte des relances est lisible (${e.relances_consecutives})`
    );
    const suivant = S.surveiller({});
    check(
      suivant.action === "abandon" && /intervention/i.test(suivant.alerte ?? ""),
      "B2: et elle continue de repondre en nommant ce qu'elle attend - une intervention"
    );

    // ---------- B3 : le geste MANUEL n'est pas gate par tout ca ----------
    // Matteo a le lien en favori. Un abandon automatique ne doit pas lui
    // retirer le bouton : la borne protege de l'acharnement de la MACHINE, pas
    // de la volonte de l'humain.
    ecrireConfig(dir, COMMANDE_STABLE, port);
    const r = S.demarrer({ config: undefined });
    check(
      r.demarre === true && vivant(r.pid),
      `B3: apres l'abandon, le geste MANUEL releve toujours Berlioz (pid ${r.pid})`
    );
    if (vivant(r.pid)) process.kill(r.pid, "SIGKILL");
  } finally {
    const e = (() => {
      try {
        return JSON.parse(fs.readFileSync(path.join(dir, "etat.json"), "utf8"));
      } catch {
        return {};
      }
    })();
    if (vivant(e.pid)) {
      try {
        process.kill(e.pid, "SIGKILL");
      } catch {
        /* deja mort */
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

console.log(
  failures === 0
    ? "\nSENTINELLE RELANCE AUTO : PASS (processus reels tues et releves, borne exercee)"
    : `\nSENTINELLE RELANCE AUTO : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
