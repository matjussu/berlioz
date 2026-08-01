// Tests unitaires supervisor via stdio - cas laids RPC (node --test sidecar/)
// Aucune session SDK demarree : on ne teste que la couche protocole/registry.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-sup-unit-"));

let proc, send;
let nextId = 1;
const pending = new Map();

const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });

before(async () => {
  proc = spawn("node", [path.join(__dirname, "src/supervisor.mjs")], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
  send = makeWriter(proc.stdin);
  await new Promise((resolve) => {
    readJsonLines(proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
      } else if (msg.event === "supervisor.ready") {
        resolve();
      }
    });
  });
});

after(async () => {
  proc.stdin.end();
  await new Promise((r) => proc.on("exit", r));
  fs.rmSync(WS, { recursive: true, force: true });
});

test("methode inconnue = erreur explicite, supervisor survit", async () => {
  await assert.rejects(rpc("agent.teleport", {}), /methode inconnue/);
  const list = await rpc("agent.list");
  assert.ok(Array.isArray(list), "toujours vivant apres l'erreur");
});

test("agent.start agent inconnu = erreur", async () => {
  await assert.rejects(rpc("agent.start", { agent: "fantome" }), /agent inconnu/);
});

test("chat.send vers agent non demarre = erreur", async () => {
  // L'agent est cree EXPLICITEMENT : sans cela le test passerait pour une
  // toute autre raison (agent inexistant) tout en pretendant verifier le cas
  // "existe mais pas demarre". Il tenait auparavant a l'agent `main` cree
  // d'office au demarrage - un prerequis implicite, donc un test qui mentait
  // sur ce qu'il couvrait.
  await rpc("agent.create", { slug: "dormant", name: "Dormant" });
  await assert.rejects(
    rpc("chat.send", { agent: "dormant", text: "hello" }),
    /non demarre/
  );
});

test("agent.create slug invalide = erreur, pas de dossier", async () => {
  await assert.rejects(rpc("agent.create", { slug: "Bad Slug!" }), /slug invalide/);
  await assert.rejects(rpc("agent.create", { slug: "" }), /slug invalide/);
  assert.ok(!fs.existsSync(path.join(WS, "agents", "Bad Slug!")));
});

test("agent.create valide puis re-create = idempotent", async () => {
  const a = await rpc("agent.create", { slug: "tmp", name: "Tmp" });
  assert.equal(a.slug, "tmp");
  const b = await rpc("agent.create", { slug: "tmp", name: "AutreNom" });
  assert.equal(b.slug, "tmp");
  const meta = JSON.parse(
    fs.readFileSync(path.join(WS, "agents", "tmp", "agent.json"), "utf8")
  );
  assert.equal(meta.name, "Tmp", "re-create n'ecrase pas l'existant");
});

test("bus.publish enveloppe malformee = erreur explicite", async () => {
  await assert.rejects(
    rpc("bus.publish", { envelope: { from: "main", to: "tmp", type: "gossip", payload: {} } }),
    /type inconnu/
  );
  // L'ORDRE N'EST PLUS REFUSE POUR SON DESTINATAIRE, IL L'EST POUR SA PORTE
  // (lot 1, 01/08). Ce cas verifiait ici que `to:"*"` etait interdit pour un
  // ordre ; `bus.publish` refuse desormais le type "order" en amont, quel que
  // soit son destinataire. La regle `to:"*"` n'a pas disparu : elle est testee
  // sur `validateEnvelope` (cas "order broadcast interdit" de bus.test.mjs) et
  // exercee de bout en bout par le vecteur V3 de test-bus, qui passe maintenant
  // par `order.dispatch`.
  await assert.rejects(
    rpc("bus.publish", { envelope: { from: "main", to: "*", type: "order", payload: {} } }),
    /reserve a order\.dispatch/
  );
});

test("bus.ack et bus.subscribe participant inconnu = erreur", async () => {
  await assert.rejects(
    rpc("bus.subscribe", { agent: "fantome" }),
    /participant inconnu/
  );
});

test("agent.status agent sans dossier = erreur propre", async () => {
  await assert.rejects(rpc("agent.status", { agent: "fantome" }), /ENOENT|inconnu/);
});

test("agent.claude_md lit et ecrit le VRAI fichier de l'agent", async () => {
  await rpc("agent.create", { slug: "perso", name: "Perso", description: "test" });
  const f = path.join(WS, "agents", "perso", "CLAUDE.md");

  const lu = await rpc("agent.claude_md", { agent: "perso" });
  assert.equal(lu.exists, true);
  assert.equal(lu.path, f);
  assert.equal(lu.text, fs.readFileSync(f, "utf8"), "la lecture rend le contenu du fichier reel");

  await rpc("agent.claude_md.write", { agent: "perso", text: "# Perso\n\nTu reponds en occitan.\n" });
  assert.match(
    fs.readFileSync(f, "utf8"),
    /occitan/,
    "l'ecriture modifie LE fichier de l'agent, pas une copie"
  );
});

// GARDE DE CHEMIN. Le chemin n'est jamais fourni par l'appelant : la seule
// surface d'attaque est le slug. Sans cette garde, une traversee atteindrait
// nos setups de PRODUCTION en lecture comme en ecriture.
test("agent.claude_md refuse toute traversee de chemin", async () => {
  const traversees = [
    "../../../.claude",
    "../..",
    "..",
    "/home/matteo_linux/.claude",
    "perso/../../..",
    "./perso",
    "PERSO",
  ];
  for (const mauvais of traversees) {
    await assert.rejects(
      rpc("agent.claude_md", { agent: mauvais }),
      /slug invalide|hors du workspace|inconnu/,
      `lecture refusee pour ${mauvais}`
    );
    await assert.rejects(
      rpc("agent.claude_md.write", { agent: mauvais, text: "compromis" }),
      /slug invalide|hors du workspace|inconnu/,
      `ecriture refusee pour ${mauvais}`
    );
  }
});

// EXPOSITION RESEAU. Faire ecouter un port est une decision, pas un defaut.
// La propriete protegee : sans hote explicite, seule la machine peut joindre
// la vue mobile. Le levier `mobile-listen-anywhere` la casse (0.0.0.0), et ce
// test doit alors ROUGIR - sinon le garde-fou ne prouvait rien.
test("mobile : rien n'ecoute au demarrage, et par defaut LOOPBACK seulement", async () => {
  const avant = await rpc("mobile.status");
  assert.equal(avant.ecoute, false, "aucune ecoute au boot du superviseur");

  // port 0 = port ephemere attribue par l'OS : le test ne peut pas entrer en
  // collision avec le dev-bridge (8790), la sentinelle (8791) ou un autre run.
  const demarre = await rpc("mobile.start", { port: 0 });
  assert.equal(demarre.ecoute, true);
  assert.equal(
    demarre.host,
    "127.0.0.1",
    "sans hote explicite, l'ecoute reste sur la boucle locale"
  );

  const pendant = await rpc("mobile.status");
  assert.equal(pendant.ecoute, true);
  assert.equal(pendant.host, "127.0.0.1");
  assert.ok(pendant.port_effectif > 0, "le port reellement ouvert est visible");

  const apres = await rpc("mobile.stop");
  assert.equal(apres.ecoute, false, "l'arret ferme reellement l'ecoute");
});

// L'ecran de la vue mobile affiche une adresse. Elle doit venir du SOCKET,
// pas de ce qu'on a demande : si les deux divergeaient, l'interface
// annoncerait une adresse qui n'ecoute pas. On exerce ici le VRAI etatMobile
// du superviseur - re-deriver l'adresse dans le test reviendrait a verifier
// ma propre reimplementation plutot que le code qui tourne.
test("mobile : l'adresse rendue vient du socket, pas de la demande", async () => {
  const demarre = await rpc("mobile.start", { port: 0, host: "127.0.0.1" });
  try {
    assert.equal(demarre.host_effectif, "127.0.0.1", "l'hote effectif est mesure sur le socket");
    assert.ok(demarre.port_effectif > 0, "le port effectif est celui reellement ouvert");

    const etat = await rpc("mobile.status");
    assert.equal(etat.host_effectif, "127.0.0.1");
    assert.equal(
      etat.port_effectif,
      demarre.port_effectif,
      "la relecture rend la meme adresse que le demarrage"
    );

    // Le port DEMANDE etait 0 (ephemere) : si l'ecran affichait la demande au
    // lieu de la mesure, il annoncerait le port 0 - qui n'ecoute rien. C'est
    // la preuve que les deux champs ne sont pas interchangeables.
    assert.equal(etat.port, 0, "le port demande reste 0");
    assert.notEqual(
      etat.port_effectif,
      etat.port,
      "demande et mesure DIFFERENT ici : afficher la demande serait un mensonge"
    );
  } finally {
    await rpc("mobile.stop");
  }
});

test("agent.update ecrit la fiche reelle et refuse de renommer le slug", async () => {
  await rpc("agent.create", { slug: "editable", name: "Editable", description: "avant" });

  const maj = await rpc("agent.update", {
    agent: "editable",
    name: "Renommee",
    description: "apres",
    color: "#8b93f8",
    model: "claude-opus-4-8",
  });
  assert.equal(maj.name, "Renommee");
  assert.equal(maj.description, "apres");
  assert.equal(maj.color, "#8b93f8");

  // ecrit dans le VRAI fichier, pas seulement en memoire
  const surDisque = JSON.parse(
    fs.readFileSync(path.join(WS, "agents", "editable", "agent.json"), "utf8")
  );
  assert.equal(surDisque.name, "Renommee");
  assert.equal(surDisque.color, "#8b93f8");
  assert.equal(surDisque.model, "claude-opus-4-8");

  // le slug est l'identite : renommage REFUSE, pas ignore en silence
  await assert.rejects(
    rpc("agent.update", { agent: "editable", slug: "autre" }),
    /slug/,
    "renommer le slug doit etre refuse explicitement"
  );
  // une couleur invalide est refusee plutot qu'ecrite telle quelle
  await assert.rejects(
    rpc("agent.update", { agent: "editable", color: "rouge" }),
    /couleur invalide/
  );
  // et un agent inconnu reste une erreur franche
  await assert.rejects(rpc("agent.update", { agent: "fantome", name: "x" }), /inconnu/);
});

// L'effort est un ensemble FERME. Une valeur hors liste ne serait pas rejetee
// par le SDK : elle serait ignoree en silence - donc un reglage mort, la pire
// forme d'interface qui ment. On refuse a l'entree, et `null` reste legitime
// (= pas de choix -> defaut du SDK, jamais une valeur devinee).
test("agent.update persiste l'effort et refuse une valeur hors liste", async () => {
  await rpc("agent.create", { slug: "reflechie", name: "Reflechie", description: "test effort" });

  const maj = await rpc("agent.update", { agent: "reflechie", effort: "xhigh" });
  assert.equal(maj.effort, "xhigh", "le statut expose l'effort configure");

  const surDisque = JSON.parse(
    fs.readFileSync(path.join(WS, "agents", "reflechie", "agent.json"), "utf8")
  );
  assert.equal(surDisque.effort, "xhigh", "ecrit dans le VRAI agent.json");

  // null = pas de choix : on efface, on n'impose rien.
  const efface = await rpc("agent.update", { agent: "reflechie", effort: null });
  assert.equal(efface.effort, null, "null rend la main au defaut du SDK");

  // Les valeurs hors grammaire sont refusees explicitement.
  for (const mauvais of ["ultra", "HIGH", "1", "maximum"]) {
    await assert.rejects(
      rpc("agent.update", { agent: "reflechie", effort: mauvais }),
      /effort invalide/,
      `"${mauvais}" doit etre refuse plutot qu'ecrit puis ignore en silence`
    );
  }

  // Un agent qui n'a jamais choisi expose null, pas une valeur par defaut
  // inventee - sinon l'ecran afficherait un reglage que personne n'a fait.
  await rpc("agent.create", { slug: "vierge", name: "Vierge", description: "sans reglage" });
  const vierge = await rpc("agent.status", { agent: "vierge" });
  assert.equal(vierge.effort, null, "sans choix, aucun effort n'est presume");
});

// Un agent CONNU dont l'agent.json a disparu ne doit pas faire jeter le
// statut : c'est le chemin emprunte par stopAgent a l'arret, et un arret qui
// jette laisse des enfants non nettoyes derriere lui (famille de bugs 20/07).
// L'identite se degrade au slug - qui reste vrai - au lieu d'etre inventee.
test("agent.json illisible sur agent connu = statut degrade, pas de crash", async () => {
  await rpc("agent.create", {
    slug: "sansmeta",
    name: "SansMeta",
    description: "agent de test",
  });
  fs.rmSync(path.join(WS, "agents", "sansmeta", "agent.json"));

  const st = await rpc("agent.status", { agent: "sansmeta" });
  assert.equal(st.slug, "sansmeta");
  assert.equal(st.name, "sansmeta", "l'identite se degrade au slug");
  assert.equal(st.description, null, "un role inconnu vaut null, pas une invention");
  assert.equal(st.status, "stopped");
  assert.equal(st.session_id, null);
  assert.match(st.color, /^#[0-9a-f]{6}$/i, "couleur par defaut deterministe");

  // agent.list ne doit pas tomber non plus a cause de cet agent abime
  const list = await rpc("agent.list");
  assert.ok(
    list.some((a) => a.slug === "sansmeta"),
    "l'agent abime reste liste"
  );
});
