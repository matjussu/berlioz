// Vecteurs D1-D8 du tableau de bord projet + ETANCHEITE (CONTRACT v0.2).
// Aucune session SDK n'est lancee : cette suite tourne A SEC, sans quota.
// Usage : node test-projet.mjs

import { spawn, execFileSync, execSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-projet-"));
const REPO = fs.mkdtempSync(path.join(os.tmpdir(), "roster-repo-"));

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

// petit depot git local pour D5
execFileSync("git", ["init", "-q", REPO]);
execFileSync("git", ["-C", REPO, "config", "user.email", "t@t.t"]);
execFileSync("git", ["-C", REPO, "config", "user.name", "Test"]);
fs.writeFileSync(path.join(REPO, "a.txt"), "un\n");
execFileSync("git", ["-C", REPO, "add", "."]);
execFileSync("git", ["-C", REPO, "commit", "-q", "-m", "feat: premier commit du projet"]);

class Sup {
  constructor(env = {}) {
    this.extraEnv = env;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS, ...this.extraEnv },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
        return;
      }
      this.events.push(msg);
      for (const w of [...this.waiters]) {
        if (w.pred(msg)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
    });
    return this.wait((m) => m.event === "supervisor.ready", 10_000, "ready");
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  wait(pred, ms = 15_000, label = "") {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${label}`)), ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

// LES ORDRES PASSENT PAR LEUR PORTE (lot 1, 01/08). Ce test posait ses ordres
// par `bus.publish` en choisissant leur identifiant ; cette pose brute est
// desormais refusee, et l'identifiant est genere. Le test garde donc ses noms
// de travail (`o1`, `o2`...) dans une table locale et retient ce que le moteur
// lui a rendu. C'est plus fidele : il ne peut plus verifier un identifiant
// qu'il a lui-meme fabrique.
const ids = {};
const dispatch = async (cle, to, project, extra = {}) => {
  const r = await s.rpc("order.dispatch", {
    to,
    title: extra.title ?? `ordre ${cle}`,
    priority: extra.priority ?? "normal",
    ...(project ? { project } : {}),
  });
  ids[cle] = r.order_id;
  return r.order_id;
};

let s = new Sup();
await s.start();
// PREREQUIS EXPLICITES. L'espace neuf est desormais VIDE (plus d'agent
// `main` cree d'office), donc ce test declare les deux participants dont il a
// besoin : `dev` qui recoit les ordres, et `main` qui les emet et les recoit
// en retour. Un test qui comptait sur un agent implicite mentait sur ses
// prerequis - il passait grace a un effet de bord du demarrage.
await s.rpc("agent.create", { slug: "dev", name: "Dev" });
await s.rpc("agent.create", { slug: "main", name: "Main" });
await s.rpc("project.create", {
  slug: "roster",
  name: "Roster",
  repos: [REPO],
  links: { github: "https://github.com/x/y" },
});
await s.rpc("project.create", { slug: "orientai", name: "OrientAI" });

// ---------- D1 ordre dispatche puis livre, sans aucune saisie ----------
{
  await dispatch("o1", "dev", "roster", { title: "cabler le bus" });
  await s.rpc("bus.publish", {
    envelope: { from: "dev", to: "main", type: "order-ack", payload: { order_id: ids["o1"] } },
  });
  await s.rpc("bus.publish", {
    envelope: {
      from: "dev",
      to: "main",
      type: "order-done",
      payload: { order_id: ids["o1"], summary: "fait", artifacts: ["x.png"] },
    },
  });
  const d = await s.rpc("project.digest", { slug: "roster" });
  const o = d.orders.find((x) => x.order_id === ids["o1"]);
  check(Boolean(o), "D1: l'ordre apparait dans le projet");
  check(o?.status === "done", "D1: etat 'done' reconstruit depuis le bus");
  check(o?.title === "cabler le bus", "D1: titre repris de l'ordre");
  check(d.counts.done === 1, "D1: compteur alimente sans saisie");
}

// ---------- D2 order-blocked non resolu remonte ----------
{
  await dispatch("o2", "dev", "roster", { title: "deployer" });
  await s.rpc("bus.publish", {
    envelope: {
      from: "dev",
      to: "main",
      type: "order-blocked",
      payload: { order_id: ids["o2"], reason: "cle API manquante" },
    },
  });
  const d = await s.rpc("project.digest", { slug: "roster" });
  const b = d.blockers.find((x) => x.order_id === ids["o2"]);
  check(Boolean(b), "D2: le blocage remonte dans 'ce qui attend un humain'");
  check(b?.reason === "cle API manquante", "D2: raison affichee");
  // et il disparait une fois debloque
  await s.rpc("bus.publish", {
    envelope: {
      from: "main",
      to: "dev",
      type: "order-unblock",
      payload: { order_id: ids["o2"], resolution: "cle posee" },
    },
  });
  const d2 = await s.rpc("project.digest", { slug: "roster" });
  check(
    !d2.blockers.some((x) => x.order_id === ids["o2"]),
    "D2: le blocage disparait apres order-unblock"
  );
}

// ---------- D3 approbation en attente remonte ----------
{
  await s.rpc("approval.seed", {
    agent: "dev",
    tool: "Bash",
    target: "vercel --prod",
    title: "deployer en prod",
    risk: "high",
  });
  const d = await s.rpc("project.digest", { slug: "roster" });
  const a = d.blockers.find((x) => x.kind === "approbation-en-attente");
  check(Boolean(a), "D3: approbation en attente remonte au meme endroit");
  check(a?.risk === "high", "D3: risque affiche");
}

// ---------- D5 activite git locale ----------
{
  const d = await s.rpc("project.digest", { slug: "roster" });
  const repo = d.repos[0];
  check(repo?.available === true, "D5: depot git lu localement");
  check(
    repo?.commits?.[0]?.subject === "feat: premier commit du projet",
    "D5: commit visible dans l'activite"
  );
  check(repo?.clean === true, "D5: etat propre detecte");
  // un nouveau commit apparait
  fs.writeFileSync(path.join(REPO, "b.txt"), "deux\n");
  execFileSync("git", ["-C", REPO, "add", "."]);
  execFileSync("git", ["-C", REPO, "commit", "-q", "-m", "fix: deuxieme commit"]);
  const d2 = await s.rpc("project.digest", { slug: "roster" });
  check(
    d2.repos[0].commits[0].subject === "fix: deuxieme commit",
    "D5: le nouveau commit remonte sans configuration"
  );
}

// ---------- D6 projet vide s'affiche proprement ----------
{
  const d = await s.rpc("project.digest", { slug: "orientai" });
  check(d.counts.orders === 0, "D6: projet sans ordre, aucune erreur");
  check(Array.isArray(d.repos) && d.repos.length === 0, "D6: aucun depot lie, pas d'erreur");
  check(d.blockers.length === 0, "D6: etat vide propre");
}

// ---------- D7 ASSETS = REFLET DU DOSSIER + FRAICHEUR (chantier 27/08) ----------
// L'attache manuelle et la copie sont retirees : les assets sont SCANNES depuis
// la racine du projet (= repos[0] par defaut) et references en place. Un document
// pose dans le dossier apparait sans qu'on l'attache ; un document ajoute apres
// coup apparait au rendu suivant. Cette FRAICHEUR rougit sous digest-stale-cache
// (le digest servi en cache ne verrait pas le fichier neuf).
{
  const doc = path.join(REPO, "note-de-suivi.md");
  fs.writeFileSync(doc, "# note de suivi\n");
  const d = await s.rpc("project.digest", { slug: "roster" });
  const noms = d.assets.map((a) => path.basename(a.path));
  check(noms.includes("note-de-suivi.md"), "D7: un .md du dossier apparait dans les assets, SANS attache");
  check(
    d.assets.every((a) => a.path && a.kind && typeof a.bytes === "number" && typeof a.mtime === "string"),
    "D7: reference EN PLACE (chemin + type + taille + date), zero copie"
  );
  check(!d.assets.some((a) => a.kind === "ts" || a.kind === "js"), "D7: aucun fichier de CODE dans les assets");
  check(
    d.assets_scan?.disponible === true && d.assets_scan.racine === REPO,
    "D7: la racine refletee est le depot (defaut = repos[0])"
  );

  // FRAICHEUR : un document ajoute apparait au rendu suivant.
  const neuf = path.join(REPO, "ajoute-apres-coup.md");
  fs.writeFileSync(neuf, "# ajoute\n");
  const d2 = await s.rpc("project.digest", { slug: "roster" });
  check(
    d2.assets.some((a) => path.basename(a.path) === "ajoute-apres-coup.md"),
    "D7: FRAICHEUR - un document ajoute au dossier apparait au rendu suivant (rougit sous digest-stale-cache)"
  );
}

// ---------- D8 live : la vue change sans rafraichissement ----------
{
  const before = s.events.filter((e) => e.event === "project.changed").length;
  await dispatch("o3", "dev", "roster", { title: "live" });
  const evt = await s.wait(
    (m) => m.event === "project.changed" && m.params.order_id === ids["o3"],
    10_000,
    "project.changed"
  );
  check(evt.params.project === "roster", "D8: evenement live portant le bon projet");
  check(
    s.events.filter((e) => e.event === "project.changed").length > before,
    "D8: la vue est notifiee sans rafraichissement"
  );
}

// ---------- ETANCHEITE (CONTRACT v0.2) ----------
{
  // ordre SANS champ project, alors qu'il existe des projets
  await dispatch("o-orphelin", "dev", null, { title: "sans projet" });
  const d = await s.rpc("project.digest", { slug: "roster" });
  check(
    !d.orders.some((o) => o.order_id === ids["o-orphelin"]),
    "ETANCHEITE: un ordre sans projet n'apparait PAS dans roster"
  );
  const d2 = await s.rpc("project.digest", { slug: "orientai" });
  check(
    !d2.orders.some((o) => o.order_id === ids["o-orphelin"]),
    "ETANCHEITE: ni dans orientai"
  );
  const u = await s.rpc("project.unclassified", {});
  check(
    u.orders.some((o) => o.order_id === ids["o-orphelin"]),
    "ETANCHEITE: il est VISIBLE dans 'non classe'"
  );
  check(Boolean(u.hint), "ETANCHEITE: l'utilisateur sait quoi faire");

  // et un ordre d'un AUTRE projet ne fuit pas non plus
  await dispatch("o-oai", "dev", "orientai", { title: "autre projet" });
  const d3 = await s.rpc("project.digest", { slug: "roster" });
  check(
    !d3.orders.some((o) => o.order_id === ids["o-oai"]),
    "ETANCHEITE: aucun melange entre projets"
  );
}

// ---------- D4 digest.json = cache pur ----------
{
  const df = path.join(WS, "projects", "roster", "digest.json");
  const first = await s.rpc("project.digest", { slug: "roster" });
  check(fs.existsSync(df), "D4: digest.json ecrit");
  fs.unlinkSync(df); // suppression du cache
  const rebuilt = await s.rpc("project.digest", { slug: "roster" });
  // on compare tout sauf l'horodatage de generation
  const norm = (d) => JSON.stringify({ ...d, generated_at: null });
  check(norm(first) === norm(rebuilt), "D4: reconstruit A L'IDENTIQUE apres suppression");
  check(fs.existsSync(df), "D4: cache recree");
}

// ---------- D9 apercu d'asset : vignette reelle, lecture bornee et gardee ----------
// Les assets viennent du SCAN ; l'apercu previsualise le CONTENU REEL, et sa
// liste blanche = ce que le scan surface (scan.estAssetScanne). La garde rougit
// sous asset-preview-unguarded.
{
  // un document texte et une image, POSES DANS LE DOSSIER (pas attaches)
  const md = path.join(REPO, "changelog-0.4.2.md");
  fs.writeFileSync(md, "## 0.4.2\n- fix : file legacy retiree\n- feat : contexte 1 M\n");

  // PNG minimal valide (1x1), ecrit en binaire
  const png = path.join(REPO, "vignette.png");
  fs.writeFileSync(
    png,
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64"
    )
  );

  const d = await s.rpc("project.digest", { slug: "roster" });
  const mdEntry = d.assets.find((a) => path.basename(a.path) === "changelog-0.4.2.md");
  const pngEntry = d.assets.find((a) => path.basename(a.path) === "vignette.png");
  check(Boolean(mdEntry) && Boolean(pngEntry), "D9: le md et le png du dossier sont dans les assets scannes");

  const pText = await s.rpc("project.asset.preview", { slug: "roster", path: mdEntry.path });
  check(pText.mode === "text" && pText.text.includes("0.4.2"), "D9: apercu texte = contenu REEL du fichier");

  const pImg = await s.rpc("project.asset.preview", { slug: "roster", path: pngEntry.path });
  check(
    pImg.mode === "image" && pImg.data_url.startsWith("data:image/png;base64,"),
    "D9: apercu image = octets REELS en data URL"
  );

  // GARDE : un fichier du meme dossier HORS liste blanche du scan (du code) est
  // REFUSE, meme lisible. C'est la propriete que asset-preview-unguarded casse.
  const code = path.join(REPO, "outil.ts");
  fs.writeFileSync(code, "export const x = 1;\n");
  let refuse = false;
  try {
    await s.rpc("project.asset.preview", { slug: "roster", path: code });
  } catch {
    refuse = true;
  }
  check(refuse, "D9: apercu REFUSE pour un chemin hors liste blanche du scan (rougit sous asset-preview-unguarded)");

  // hors racine, meme banal, refuse aussi
  let refuseHors = false;
  try {
    await s.rpc("project.asset.preview", { slug: "roster", path: "/etc/hostname" });
  } catch {
    refuseHors = true;
  }
  check(refuseHors, "D9: apercu REFUSE pour un chemin hors racine du projet");

  // Un asset dont le fichier a disparu se dit introuvable, il n'invente rien.
  fs.rmSync(pngEntry.path);
  const pGone = await s.rpc("project.asset.preview", { slug: "roster", path: pngEntry.path });
  check(pGone.mode === "none" && pGone.missing === true, "D9: fichier disparu = introuvable, pas de vignette inventee");
}

// ---------- D11 provenance "importee" des DECISIONS, survie au rejeu ----------
// Lot adoption (22/07), recadre le 27/08 : les assets ne portent PLUS de
// provenance (ils sont scannes, plus attaches). Seules les DECISIONS gardent
// l'etiquette "importee" (une decision prise avant Berlioz). Deux garanties :
// (a) une decision de projet consignee est LISIBLE dans le digest ;
// (b) l'etiquette "importee" ne se perd pas en silence : posee au geste,
//     presente dans le digest, et SURVIT au rejeu complet (redemarrage +
//     regeneration du digest, cache supprime).
// Falsification : sous import-etiquette-perdue, l'etiquette est jetee a
// l'ecriture et le controle rougit.
{
  await s.rpc("project.decision", {
    slug: "roster",
    title: "choix du framework, decide avant Berlioz",
    rationale: "historique",
    by: "matteo",
    provenance: "importee",
  });
  await s.rpc("project.decision", {
    slug: "roster",
    title: "decision native du jour",
    by: "ui",
  });

  // provenance : ensemble FERME - une valeur inconnue est refusee, pas
  // stockee morte
  let refuse = false;
  try {
    await s.rpc("project.decision", { slug: "roster", title: "x", provenance: "ancienne" });
  } catch {
    refuse = true;
  }
  check(refuse, "D11: une provenance inconnue est REFUSEE a l'entree");

  const d1 = await s.rpc("project.digest", { slug: "roster" });
  check(Array.isArray(d1.decisions), "D11: le digest EXPOSE les decisions de projet");
  const imp = (d1.decisions ?? []).find((x) => x.provenance === "importee");
  const nat = (d1.decisions ?? []).find((x) => x.title === "decision native du jour");
  check(Boolean(imp), "D11: la decision importee est lisible, etiquette portee (rougit sous import-etiquette-perdue)");
  check(Boolean(nat) && nat.provenance === undefined, "D11: la native n'a PAS d'etiquette (absent = natif)");

  // LE REJEU : redemarrage complet + cache digest supprime + regeneration.
  await s.stop();
  fs.rmSync(path.join(WS, "projects", "roster", "digest.json"), { force: true });
  s = new Sup();
  await s.start();
  const d2 = await s.rpc("project.digest", { slug: "roster" });
  check(
    (d2.decisions ?? []).some((x) => x.provenance === "importee"),
    "D11: l'etiquette de la decision SURVIT au redemarrage + regeneration"
  );
}

// ---------- D12 chemin TILDE : la saisie humaine la plus naturelle ----------
// Recette du 22/07 : Matteo a lie ses depots en tapant "~/projets/..." et le
// lien etait MORT en silence (git cherchait un dossier litteralement nomme
// "~"). Le moteur developpe desormais ~/ a la frontiere ensureProject. Le
// depot de test vit sous le VRAI HOME (condition de production du tilde,
// meme justification que test-import-copie-home), dossier jetable nettoye.
{
  const repoHome = fs.mkdtempSync(path.join(os.homedir(), ".roster-test-tilde-"));
  try {
    execSync(
      `git init -q && git -c user.email=t@t -c user.name=Test commit -q --allow-empty -m "commit sous tilde"`,
      { cwd: repoHome }
    );
    const tilde = "~/" + path.relative(os.homedir(), repoHome);
    await s.rpc("project.create", { slug: "projet-tilde", name: "Tilde", repos: [tilde] });
    const pj = JSON.parse(
      fs.readFileSync(path.join(WS, "projects", "projet-tilde", "project.json"), "utf8")
    );
    check(
      pj.repos[0] === repoHome,
      `D12: le ~/ est developpe A L'ECRITURE (${pj.repos[0]})`
    );
    const d = await s.rpc("project.digest", { slug: "projet-tilde" });
    check(
      d.repos?.[0]?.available === true,
      "D12: le depot lie en tilde est JOIGNABLE (git le trouve)"
    );
    check(
      (d.repos?.[0]?.commits ?? []).length > 0,
      "D12: ses commits reels sont lus - le lien n'est pas mort en silence"
    );
  } finally {
    fs.rmSync(repoHome, { recursive: true, force: true });
  }
}

// ---------- D13 RACINE : defaut, saisie, reset (chantier 27/08) ----------
// La racine a scanner vaut repos[0] par defaut, mais elle est SAISISSABLE (un
// projet sans git, un dossier parent hors depot). Un projet sans racine ni depot
// n'a rien a refleter, et le dit (disponible=false), il n'affiche pas une grille
// vide qui ressemblerait a un projet sans documents.
{
  // un dossier hors du depot, avec un document, sert de racine saisie
  const horsRepo = fs.mkdtempSync(path.join(os.tmpdir(), "racine-saisie-"));
  fs.writeFileSync(path.join(horsRepo, "cahier.md"), "# cahier des charges\n");

  await s.rpc("project.create", { slug: "racinable", name: "Racinable", repos: [REPO] });
  // par defaut : racine = repos[0]
  const d0 = await s.rpc("project.digest", { slug: "racinable" });
  check(d0.assets_scan?.racine === REPO, "D13: sans saisie, la racine = repos[0]");

  // on FIXE une racine hors depot
  const rSet = await s.rpc("project.racine", { slug: "racinable", racine: horsRepo });
  check(rSet.racine === horsRepo, "D13: la racine saisie est prise en compte");
  const d1 = await s.rpc("project.digest", { slug: "racinable" });
  check(
    d1.assets_scan?.racine === horsRepo &&
      d1.assets.some((a) => path.basename(a.path) === "cahier.md"),
    "D13: le scan suit la racine saisie (hors depot)"
  );

  // on REMET le defaut avec racine=""
  const rReset = await s.rpc("project.racine", { slug: "racinable", racine: "" });
  check(rReset.racine === REPO, "D13: racine='' remet le defaut (repos[0])");

  // un projet SANS racine ni depot : rien a refleter, dit proprement
  await s.rpc("project.create", { slug: "sans-dossier", name: "Sans dossier" });
  const dv = await s.rpc("project.digest", { slug: "sans-dossier" });
  check(
    dv.assets_scan?.disponible === false && dv.assets.length === 0,
    "D13: projet sans racine ni depot -> disponible=false, aucune erreur"
  );

  fs.rmSync(horsRepo, { recursive: true, force: true });
}

// ---------- D14 REGISTRE (backlog durable, chantier 28/08) ----------
// La memoire longue du projet : deux faces (fait avec date / a-faire), groupees
// par agent, DERIVEES du bus durable + chantiers. DISTINCTE du planning ephemere.
{
  await s.rpc("project.create", { slug: "registre", name: "Registre" });
  // un ordre LIVRE, un ordre OUVERT, un ordre CLOS-NON-LIVRE (acked puis clos)
  await dispatch("r-done", "dev", "registre", { title: "livrer la base" });
  await s.rpc("bus.publish", {
    envelope: { from: "dev", to: "main", type: "order-done", payload: { order_id: ids["r-done"], summary: "ok" } },
  });
  await dispatch("r-open", "dev", "registre", { title: "cabler l'ecran" }); // reste dispatched
  await dispatch("r-clos", "dev", "registre", { title: "ranger le vieux" });
  await s.rpc("bus.publish", {
    envelope: { from: "dev", to: "main", type: "order-ack", payload: { order_id: ids["r-clos"] } },
  });
  await s.rpc("order.clore", { order_id: ids["r-clos"] }); // clos SANS avoir ete livre
  await s.rpc("project.chantier", { slug: "registre", title: "idee a creuser" });

  const d = await s.rpc("project.digest", { slug: "registre" });
  const fait = d.backlog.fait.flatMap((g) => g.items);
  const aFaire = d.backlog.a_faire.flatMap((g) => g.items);
  const titres = (l) => l.map((i) => i.title);

  check(titres(fait).includes("livrer la base"), "D14: un ordre LIVRE est dans 'fait'");
  check(Boolean(fait.find((i) => i.title === "livrer la base")?.at), "D14: 'fait' porte une DATE");
  check(titres(fait).includes("ranger le vieux"), "D14: un ordre CLOS (range par l'humain) est dans 'fait'");
  check(titres(aFaire).includes("cabler l'ecran"), "D14: un ordre OUVERT est dans 'a faire'");
  check(titres(aFaire).includes("idee a creuser"), "D14: un chantier sans ordre est dans 'a faire'");

  // LE FINI NE REVIENT PAS COMME A-FAIRE (rougit sous registre-clos-reste-a-faire)
  check(
    !titres(aFaire).includes("ranger le vieux"),
    "D14: le CLOS n'est PAS dans 'a faire' (rougit sous registre-clos-reste-a-faire)"
  );
  check(!titres(aFaire).includes("livrer la base"), "D14: le LIVRE n'est PAS dans 'a faire'");

  // groupe par agent (destinataire de l'ordre), titre lisible et non slug
  check(Boolean(d.backlog.fait.find((g) => g.agent === "dev")), "D14: registre groupe par agent");
  check(
    d.backlog.a_faire.some((g) => g.agent === null && g.items.some((i) => i.chantier_id)),
    "D14: les chantiers tombent dans le groupe sans agent"
  );

  // SEPARATION STRUCTURELLE AVEC LE PLANNING (temoin positif). Le magasin de
  // planning n'est JAMAIS passe a buildDigest ; le registre ne peut donc contenir
  // QUE des items du bus (order_id connu) ou des chantiers (chantier_id connu). Une
  // carte qui n'existerait que dans le planning n'a aucun chemin jusqu'ici - c'est
  // pourquoi aucun levier "montre-planning" n'existe (il serait artificiel).
  const bus = new Set(d.orders.map((o) => o.order_id));
  const chIds = new Set((d.chantiers ?? []).map((c) => c.id));
  check(
    [...fait, ...aFaire].every(
      (i) => (i.order_id && bus.has(i.order_id)) || (i.chantier_id && chIds.has(i.chantier_id))
    ),
    "D14: chaque item du registre vient du BUS ou d'un chantier, jamais du planning (separation structurelle)"
  );

  // COUVERTURE (Lot 3, retrait de la section Prevu). On PROUVE, avant de retirer
  // l'affichage, que tout ce que Prevu montrerait est deja dans le Backlog (en
  // "a faire" s'il est ouvert, en "fait" s'il a ete clos) : retirer la section ne
  // cree aucun trou (regle 13). La derivation digest.prevu, elle, RESTE - le brief
  // des rituels la lit encore (rituals/render.mjs) ; c'est l'ecran projet qui ne
  // l'affiche plus. Le cas revelateur est ici : "ranger le vieux" est clos-mais-
  // acked, donc Prevu le montrait (il filtre sur status, pas sur clos) ; le
  // Backlog le met correctement dans "fait", et la couverture tient quand meme.
  const dansBacklog = new Set([...fait, ...aFaire].map((i) => i.title));
  check(
    d.prevu.every((p) => dansBacklog.has(p.title)),
    "D14: tout item de Prevu est couvert par le Backlog (retrait de Prevu sans perte)"
  );
}

// ---------- D15 METADONNEES DERIVEES en-tete (chantier 27/08) ----------
// Statut d'activite (actif/inactif/archive) + langages (bytes) + derniere
// activite, tous DEDUITS - jamais saisis. Le statut suit l'age du dernier commit.
{
  // roster.racine = REPO, dont les commits ont ete crees a l'instant -> "actif".
  const dr = await s.rpc("project.digest", { slug: "roster" });
  check(Boolean(dr.metadonnees), "D15: le digest expose metadonnees");
  check(Boolean(dr.metadonnees.derniere_activite), "D15: derniere activite = dernier commit (REPO en a)");
  check(dr.metadonnees.statut === "actif", "D15: un depot au commit du jour est 'actif'");
  // REPO contient un .ts (outil.ts, pose en D9) -> TypeScript detecte au poids bytes
  check(dr.metadonnees.langages?.disponible === true, "D15: langages mesures depuis la racine");
  check(
    dr.metadonnees.langages.langages.some((l) => l.langage === "TypeScript"),
    "D15: le .ts du depot est compte en TypeScript"
  );

  // UN DEPOT AU DERNIER COMMIT VIEUX DE 60 JOURS -> "archive" (rougit sous
  // statut-ignore-age). On BACKDATE le commit (GIT_AUTHOR_DATE : %aI le lit).
  const OLD_REPO = fs.mkdtempSync(path.join(os.tmpdir(), "roster-vieux-"));
  execFileSync("git", ["init", "-q", OLD_REPO]);
  execFileSync("git", ["-C", OLD_REPO, "config", "user.email", "t@t.t"]);
  execFileSync("git", ["-C", OLD_REPO, "config", "user.name", "Test"]);
  fs.writeFileSync(path.join(OLD_REPO, "vieux.txt"), "un\n");
  execFileSync("git", ["-C", OLD_REPO, "add", "."]);
  const ilYA60j = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
  execFileSync("git", ["-C", OLD_REPO, "commit", "-q", "-m", "commit ancien"], {
    env: { ...process.env, GIT_AUTHOR_DATE: ilYA60j, GIT_COMMITTER_DATE: ilYA60j },
  });
  await s.rpc("project.create", { slug: "dormant", name: "Dormant", repos: [OLD_REPO] });
  const dd = await s.rpc("project.digest", { slug: "dormant" });
  check(
    dd.metadonnees.statut === "archive",
    "D15: depot au dernier commit > 30j est 'archive' (rougit sous statut-ignore-age)"
  );
  check(
    Boolean(dd.metadonnees.derniere_activite) &&
      dd.metadonnees.derniere_activite.startsWith(ilYA60j.slice(0, 10)),
    "D15: la derniere activite est bien la date du vieux commit"
  );
  fs.rmSync(OLD_REPO, { recursive: true, force: true });
}

// ---------- D16 lecture PLEIN-TEXTE d'un asset (project.asset.read, lot 1a) ----------
// La vue Document a besoin du CONTENU COMPLET : l'apercu plafonne a 2000 car et ne
// convient ni au rendu d'un document, ni a la relecture pour un diff. Nouveau verbe
// ADDITIF project.asset.read : plein-texte, lecture seule, MEMES gardes que l'apercu
// (liste blanche du scan, hors-racine refuse, introuvable gracieux). La garde rougit
// sous asset-read-unguarded. Le plafond 2000 de l'apercu reste INTACT.
{
  // un .md plus long que le plafond d'apercu (2000 car)
  const corps = "# Doc long\n\n" + "ligne de contenu reel numero repere\n".repeat(120);
  const gros = path.join(REPO, "doc-long.md");
  fs.writeFileSync(gros, corps);
  check(corps.length > 2000, "D16: prerequis - le doc depasse 2000 car");

  const d = await s.rpc("project.digest", { slug: "roster" });
  const entry = d.assets.find((a) => path.basename(a.path) === "doc-long.md");
  check(Boolean(entry), "D16: le doc long est un asset scanne");

  const full = await s.rpc("project.asset.read", { slug: "roster", path: entry.path });
  check(full.mode === "text" && full.text === corps, "D16: read rend le CONTENU COMPLET (non tronque)");
  check(full.text.length > 2000, "D16: le contenu depasse les 2000 car de l'apercu");

  // le plafond de l'APERCU reste intact
  const prev = await s.rpc("project.asset.preview", { slug: "roster", path: entry.path });
  check(
    prev.mode === "text" && prev.truncated === true && prev.text.length === 2000,
    "D16: project.asset.preview et son plafond 2000 NE SONT PAS touches"
  );

  // GARDE : un fichier hors liste blanche du scan (du code) est REFUSE (rougit sous asset-read-unguarded)
  const code2 = path.join(REPO, "outil2.ts");
  fs.writeFileSync(code2, "export const y = 2;\n");
  let refuse = false;
  try { await s.rpc("project.asset.read", { slug: "roster", path: code2 }); } catch { refuse = true; }
  check(refuse, "D16: read REFUSE un chemin hors liste blanche du scan (rougit sous asset-read-unguarded)");

  // GARDE (falsif nette) : un .md HORS racine ne doit jamais fuir en plein-texte
  const secret = path.join(os.tmpdir(), `secret-hors-projet-${Date.now()}.md`);
  fs.writeFileSync(secret, "# secret hors projet\ndonnees privees a ne jamais servir\n");
  let refuseHors = false;
  try { await s.rpc("project.asset.read", { slug: "roster", path: secret }); } catch { refuseHors = true; }
  check(refuseHors, "D16: read REFUSE un .md HORS racine (sous asset-read-unguarded il fuirait le contenu)");
  fs.rmSync(secret, { force: true });

  // fichier disparu -> introuvable, rien invente
  fs.rmSync(gros);
  const gone = await s.rpc("project.asset.read", { slug: "roster", path: entry.path });
  check(gone.mode === "none" && gone.missing === true, "D16: fichier disparu = introuvable");
}

// ---------- D17 LE VERBE `project.links.set` (chantier C3, 10/09) ----------
//
// LE VERBE EXISTE, DONC IL DOIT AVOIR UN VECTEUR QUI LE CHARGE. Il est appele
// depuis un seul ecran, et un verbe teste seulement par son ecran n'est teste que
// quand cet ecran marche : ici on passe par le RPC, comme le ferait le pont.
//
// Les trois proprietes qui comptent sont celles que l'ancienne forme ne savait
// PAS tenir : la liste REMPLACE (un lien retire ne revient pas), l'ordre est
// celui qu'on a donne, et une adresse au schema interdit fait ECHOUER l'ecriture
// au lieu de s'ecrire a moitie.
{
  await s.rpc("project.create", { slug: "liens", name: "Liens" });

  await s.rpc("project.links.set", {
    slug: "liens",
    links: [
      { label: "Site", url: "https://exemple.fr" },
      { label: "Doc", url: "https://doc.exemple.fr" },
    ],
  });
  const d1 = await s.rpc("project.digest", { slug: "liens", refresh: true });
  check(
    d1.links.length === 2 && d1.links[0].label === "Site" && d1.links[1].label === "Doc",
    `D17: la liste s'ecrit et garde son ORDRE (recu ${JSON.stringify(d1.links.map((l) => l.label))})`
  );

  // LE GESTE QUE LA MAP NE SAVAIT PAS FAIRE. `ensureProject` fusionnait, donc
  // aucune valeur passee ne retirait une cle : « supprimer un lien » etait
  // litteralement inexprimable avant ce chantier.
  await s.rpc("project.links.set", { slug: "liens", links: [{ label: "Doc", url: "https://doc.exemple.fr" }] });
  const d2 = await s.rpc("project.digest", { slug: "liens", refresh: true });
  check(
    d2.links.length === 1 && d2.links[0].label === "Doc",
    `D17: un lien RETIRE ne revient pas (recu ${JSON.stringify(d2.links.map((l) => l.label))})`
  );

  // Le refus est REEL : c'est le moteur qui rejette, pas le test qui l'annonce.
  let refuseSchema = false;
  try {
    await s.rpc("project.links.set", {
      slug: "liens",
      links: [{ label: "Piege", url: "javascript:alert(1)" }],
    });
  } catch {
    refuseSchema = true;
  }
  const d3 = await s.rpc("project.digest", { slug: "liens", refresh: true });
  check(refuseSchema, "D17: une adresse au schema interdit fait ECHOUER l'ecriture (rougit sous liens-schema-non-filtre)");
  check(
    d3.links.length === 1 && d3.links[0].label === "Doc",
    "D17: ... et l'ecriture refusee n'a RIEN change (pas de moitie ecrite)"
  );

  // LE DEPOT : stocke, il prime ; retire, la derivation reprend la main.
  //
  // CE VECTEUR MONTE SON PROPRE DEPOT, avec un remote. Le depot `REPO` du reste
  // du fichier n'en a pas (il est cree par `git init` sans `git remote add`), et
  // s'en servir aurait rendu « le stocke prime » vrai faute de concurrent - une
  // tautologie verte. Le remote est pose sous sa forme SSH : c'est celle que rend
  // `git remote get-url origin` sur un clone ssh, et elle n'est pas
  // interchangeable avec la forme https.
  const REPO_REMOTE = fs.mkdtempSync(path.join(os.tmpdir(), "roster-repo-remote-"));
  execFileSync("git", ["init", "-q", REPO_REMOTE]);
  execFileSync("git", ["-C", REPO_REMOTE, "config", "user.email", "t@t.t"]);
  execFileSync("git", ["-C", REPO_REMOTE, "config", "user.name", "Test"]);
  fs.writeFileSync(path.join(REPO_REMOTE, "a.txt"), "un\n");
  execFileSync("git", ["-C", REPO_REMOTE, "add", "."]);
  execFileSync("git", ["-C", REPO_REMOTE, "commit", "-q", "-m", "feat: initial"]);
  execFileSync("git", ["-C", REPO_REMOTE, "remote", "add", "origin", "git@github.com:matjussu/avec-remote.git"]);
  await s.rpc("project.create", { slug: "avec-remote", name: "Avec Remote", repos: [REPO_REMOTE] });

  // TEMOIN D'ABORD : la derivation doit exister, sinon la suite ne mesure rien.
  const avant = await s.rpc("project.digest", { slug: "avec-remote", refresh: true });
  check(
    avant.depot?.source === "derive" && avant.depot.url === "https://github.com/matjussu/avec-remote",
    `D17 (temoin): sans lien stocke, le depot est DERIVE du remote (recu ${JSON.stringify(avant.depot)})`
  );
  await s.rpc("project.links.set", {
    slug: "avec-remote",
    links: [{ label: "Dépôt", url: "https://git.interne.fr/roster", genre: "depot" }],
  });
  const apres = await s.rpc("project.digest", { slug: "avec-remote", refresh: true });
  check(
    apres.depot?.source === "stocke" && apres.depot.url === "https://git.interne.fr/roster",
    `D17: un depot STOCKE prend le pas sur le remote (recu ${JSON.stringify(apres.depot)})`
  );
  check(
    apres.liens_affiches.filter((l) => l.genre === "depot").length === 1,
    "D17: ... et il n'apparait qu'UNE fois dans la liste affichee"
  );
  await s.rpc("project.links.set", { slug: "avec-remote", links: [] });
  const rendu = await s.rpc("project.digest", { slug: "avec-remote", refresh: true });
  check(
    rendu.depot?.source === "derive",
    `D17: le lien retire, la derivation REPREND la main (recu ${rendu.depot?.source})`
  );
  fs.rmSync(REPO_REMOTE, { recursive: true, force: true });
}

// ---------- D18 NOMBRE TOTAL DE COMMITS (retouches R2 du lot 4, 15/09) ----------
// La liste `commits` est tronquee a 10 : un depot de 12 commits est le cas qui
// DISCRIMINE un total d'une longueur de liste. Un clone superficiel n'a pas son
// histoire : il rend null (non mesure). Un projet dont un depot n'est pas mesure
// n'a pas de total : jamais une somme partielle presentee comme un total.
// Falsification : ROSTER_SABOTAGE=commits-total-extrapole et
// ROSTER_SABOTAGE=commits-total-somme-partielle doivent chacun faire rougir ce
// bloc (BACKLOG, retouches R2, pour les verdicts exacts).
{
  const DOUZE = fs.mkdtempSync(path.join(os.tmpdir(), "roster-douze-"));
  execFileSync("git", ["init", "-q", DOUZE]);
  execFileSync("git", ["-C", DOUZE, "config", "user.email", "t@t.t"]);
  execFileSync("git", ["-C", DOUZE, "config", "user.name", "Test"]);
  for (let i = 1; i <= 12; i++) {
    fs.writeFileSync(path.join(DOUZE, "f.txt"), `${i}\n`);
    execFileSync("git", ["-C", DOUZE, "add", "."]);
    execFileSync("git", ["-C", DOUZE, "commit", "-q", "-m", `commit ${i}`]);
  }
  const SUPERFICIEL = path.join(os.tmpdir(), `roster-superficiel-${process.pid}`);
  fs.rmSync(SUPERFICIEL, { recursive: true, force: true });
  execFileSync("git", ["clone", "-q", "--depth", "1", `file://${DOUZE}`, SUPERFICIEL]);

  await s.rpc("project.create", { slug: "douze", name: "Douze", repos: [DOUZE] });
  await s.rpc("project.create", { slug: "superficiel", name: "Superficiel", repos: [SUPERFICIEL] });
  await s.rpc("project.create", { slug: "deux-complets", name: "Deux complets", repos: [DOUZE, REPO] });
  await s.rpc("project.create", { slug: "mixte", name: "Mixte", repos: [DOUZE, SUPERFICIEL] });

  const dz = await s.rpc("project.digest", { slug: "douze" });
  check(
    dz.repos[0]?.commits?.length === 10,
    `D18 (temoin): la liste de commits est bien tronquee a 10 (${dz.repos[0]?.commits?.length})`
  );
  check(
    dz.repos[0]?.commits_total === 12 && dz.metadonnees.commits_total === 12,
    `D18a: le total est l'histoire du depot, pas la liste : 12 au depot et au projet (${dz.repos[0]?.commits_total}, ${dz.metadonnees.commits_total})`
  );

  const ds = await s.rpc("project.digest", { slug: "superficiel" });
  check(
    ds.repos[0]?.available === true && ds.repos[0]?.commits?.length === 1,
    `D18b (temoin): le clone superficiel est lisible, 1 commit dans sa liste (${ds.repos[0]?.commits?.length})`
  );
  check(
    ds.repos[0]?.commits_total === null && ds.metadonnees.commits_total === null,
    `D18b: un depot superficiel n'a pas de total, il est non mesure et pas « 1 » (${ds.repos[0]?.commits_total}, ${ds.metadonnees.commits_total})`
  );

  const d2 = await s.rpc("project.digest", { slug: "deux-complets" });
  const attenduDeux =
    12 + Number(execFileSync("git", ["-C", REPO, "rev-list", "--count", "HEAD"], { encoding: "utf8" }).trim());
  check(
    d2.metadonnees.commits_total === attenduDeux,
    `D18c (temoin): deux depots complets, le total est leur somme (${d2.metadonnees.commits_total}, attendu ${attenduDeux})`
  );
  const dm = await s.rpc("project.digest", { slug: "mixte" });
  check(
    dm.metadonnees.commits_total === null,
    `D18c: un depot superficiel parmi deux, le projet n'a PAS de total, jamais une somme partielle (${dm.metadonnees.commits_total})`
  );

  const dv = await s.rpc("project.digest", { slug: "orientai" });
  check(
    dv.repos.length === 0 && dv.metadonnees.commits_total === null,
    `D18d: sans depot, pas de total (${dv.metadonnees.commits_total})`
  );

  fs.rmSync(DOUZE, { recursive: true, force: true });
  fs.rmSync(SUPERFICIEL, { recursive: true, force: true });
}

await s.stop();
fs.rmSync(WS, { recursive: true, force: true });
fs.rmSync(REPO, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nTABLEAU DE BORD PROJET : D1-D9 + etancheite + reflet (scan/racine) + registre (D14) + metadonnees (D15) + D11-D13 + commits (D18) = PASS"
    : `\nTABLEAU DE BORD PROJET : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
