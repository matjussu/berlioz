// SENTINELLE : ELLE SURVIT A UN LANCEMENT IMPOSSIBLE.
//
// LE DEFAUT QUI JUSTIFIE CE VECTEUR, mesure le 31/07 a 12h36. Matteo appuie
// sur Demarrer depuis la page de la sentinelle. La config portait un binaire
// nu (`pnpm`) que le PATH minimal d'un service systemd utilisateur ne resout
// pas. `spawn` a emis un `error` ENOENT de facon ASYNCHRONE, sur un
// ChildProcess sans ecouteur - exception non captee, et le processus PARENT
// est mort. Le parent, c'etait la sentinelle. Le seul geste qu'elle offre a
// distance etait celui qui la tuait, et sans `Restart=always` dans l'unite,
// Matteo perdait son surveillant en appuyant sur le bouton.
//
// POURQUOI CE VECTEUR N'EST PAS DANS test-sentinelle.mjs. Celui-la est A SEC :
// `spawn` y est injecte, aucun process reel n'est lance. Une doublure de spawn
// n'emet pas l'`error` du vrai, et un test dont le vert depend de la fidelite
// de sa doublure ne mesure que sa doublure. La propriete a prouver est "le
// PROCESSUS reste debout" : elle exige un vrai processus.
//
// FALSIFICATION PAR REJEU SUR LE COMMIT FAUTIF, et non par levier. Le meme
// scenario est rejoue sur la version de `sentinel.mjs` d'AVANT le correctif,
// extraite de git. On exige qu'elle MEURE. Ajouter un interrupteur de sabotage
// dans la sentinelle aurait ete pire que le defaut : ce fichier n'importe rien
// et ne doit rien porter qui puisse le faire tomber.
//
// Usage : node sentinelle/test-survie-lancement.mjs

import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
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
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/**
 * Monte une sentinelle REELLE, avec un binaire qui n'existe pas.
 *
 * `fichierSentinelle` permet de pointer une AUTRE version du programme -
 * c'est ce qui rend le rejeu sur le commit fautif possible.
 */
async function monter(fichierSentinelle) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sentinelle-survie-"));
  const port = await portLibre();
  fs.writeFileSync(
    path.join(dir, "config.json"),
    JSON.stringify(
      {
        // LE BINAIRE N'EXISTE PAS. C'est tout le scenario.
        argv: ["binaire-qui-nexiste-pas-31-07", "tauri", "dev"],
        cwd: RACINE,
        port,
        observer_seulement: true,
      },
      null,
      2
    )
  );
  const proc = spawn(process.execPath, [fichierSentinelle], {
    env: { ...process.env, SENTINEL_DIR: dir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let sorties = "";
  proc.stdout.on("data", (d) => (sorties += String(d)));
  proc.stderr.on("data", (d) => (sorties += String(d)));

  // On attend qu'elle ECOUTE, mesure sur le port et non sur un delai.
  const t0 = Date.now();
  let debout = false;
  while (Date.now() - t0 < 15_000) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/vivant`);
      if (r.ok) {
        debout = true;
        break;
      }
    } catch {
      /* pas encore */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  const secret = fs.existsSync(path.join(dir, "secret"))
    ? fs.readFileSync(path.join(dir, "secret"), "utf8").trim()
    : null;
  return { dir, port, proc, secret, debout, sorties: () => sorties };
}

async function appuyerSurDemarrer(port, secret) {
  try {
    return await fetch(`http://127.0.0.1:${port}/?s=${secret}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "a=demarrer",
      redirect: "manual",
    });
  } catch (e) {
    return { erreurReseau: String(e?.message ?? e) };
  }
}

// ===================== 1. LE CODE COURANT : ELLE SURVIT =====================
{
  const s = await monter(path.join(RACINE, "sentinelle/sentinel.mjs"));
  try {
    check(s.debout, "V0: la sentinelle est debout AVANT le geste (l'instrument part du bon etat)");
    check(Boolean(s.secret), "V0: elle a pose son secret");

    await appuyerSurDemarrer(s.port, s.secret);

    // LA PROPRIETE. On laisse passer largement le temps d'un `error`
    // asynchrone - il arrive au tour de boucle suivant, pas des secondes plus
    // tard, mais on ne mesure pas une survie sur une fenetre trop courte.
    await new Promise((r) => setTimeout(r, 1500));
    check(vivant(s.proc.pid), "V1: APRES un lancement impossible, la sentinelle est TOUJOURS VIVANTE");

    // Vivante ne suffit pas : elle doit encore SERVIR. Un processus qui existe
    // mais ne repond plus serait une survie de facade.
    let repond = false;
    try {
      const r = await fetch(`http://127.0.0.1:${s.port}/api/vivant`);
      repond = r.ok;
    } catch {
      /* ne repond pas */
    }
    check(repond, "V1: et elle REPOND encore (survie du processus, pas seulement du pid)");

    // L'ECHEC SE VOIT SUR LA PAGE. Matteo a appuye et n'a rien su.
    const page = await (await fetch(`http://127.0.0.1:${s.port}/?s=${s.secret}`)).text();
    check(
      /Le dernier lancement a echoue/i.test(page),
      "V2: la page DIT que le lancement a echoue"
    );
    check(
      /binaire-qui-nexiste-pas-31-07/.test(page),
      "V2: elle nomme le binaire cherche (une erreur qui ne nomme rien oblige a deviner)"
    );
    check(
      /chemins essayes/i.test(page),
      "V2: et elle montre OU elle a cherche"
    );

    // Le geste n'a pas menti sur son resultat.
    const etat = await (await fetch(`http://127.0.0.1:${s.port}/api/etat?s=${s.secret}`)).json();
    check(etat.roster === "arrete", "V3: l'etat ne pretend PAS que Berlioz tourne");
    check(
      etat.dernier_echec && typeof etat.dernier_echec.raison === "string",
      "V3: et il porte la raison de l'echec, pas seulement l'absence de pid"
    );
  } finally {
    s.proc.kill("SIGTERM");
    fs.rmSync(s.dir, { recursive: true, force: true });
  }
}

// ============ 2. REJEU SUR LE COMMIT FAUTIF : ELLE DOIT MOURIR ============
// Sans ce controle, V1 pourrait etre vert pour une raison etrangere au
// correctif - un scenario qui n'atteint jamais le spawn, par exemple. On exige
// donc que le MEME scenario tue la version d'avant.
{
  // LE NOM DU FICHIER EST LOAD-BEARING, et un premier jet l'a prouve. Le
  // programme ne se lance que si `process.argv[1].endsWith("sentinel.mjs")` -
  // ecrit dans un fichier autrement nomme, il ne servait RIEN, mourait
  // aussitot, et le controle "elle meurt" passait au vert sans avoir mesure
  // quoi que ce soit. D'ou le garde-fou juste avant : on exige qu'elle soit
  // DEBOUT avant de la pousser. Un rejeu qui ne demarre pas ne falsifie rien.
  const dirFautif = fs.mkdtempSync(path.join(os.tmpdir(), "sentinel-fautif-"));
  const fautif = path.join(dirFautif, "sentinel.mjs");
  let extrait = false;
  try {
    const source = execFileSync("git", ["show", "1f67dc5:sentinelle/sentinel.mjs"], {
      cwd: RACINE,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
    fs.writeFileSync(fautif, source);
    extrait = true;
  } catch (e) {
    check(false, `REJEU: impossible d'extraire la version fautive (${String(e?.message ?? e).split("\n")[0]})`);
  }

  if (extrait) {
    const s = await monter(fautif);
    try {
      check(s.debout, "REJEU: la version fautive demarre bien (elle part du meme etat)");
      await appuyerSurDemarrer(s.port, s.secret);
      await new Promise((r) => setTimeout(r, 1500));
      const survivante = vivant(s.proc.pid);
      check(
        !survivante,
        `REJEU: la version d'AVANT le correctif MEURT du meme geste (vivante=${survivante}) - le controle V1 sait donc rougir`
      );
      if (survivante) console.error(s.sorties().slice(-800));
      else check(/ENOENT|error/i.test(s.sorties()), "REJEU: et elle meurt bien sur l'erreur de spawn (cause attribuee)");
    } finally {
      s.proc.kill("SIGTERM");
      fs.rmSync(s.dir, { recursive: true, force: true });
      fs.rmSync(dirFautif, { recursive: true, force: true });
    }
  }
}

console.log(
  failures === 0
    ? "\nSENTINELLE SURVIE : PASS (processus reel, falsifie par rejeu sur le commit fautif)"
    : `\nSENTINELLE SURVIE : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
