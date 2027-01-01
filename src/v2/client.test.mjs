import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { ClientService } from "./client.ts";

const tic = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// Un client qu'un test raté n'arrête pas réessaie sans fin, et le programme ne se termine jamais.
const clients = [];
afterEach(() => clients.splice(0).forEach((c) => c.arreter()));

function banc(options = {}) {
  const prises = [];
  const client = new ClientService({
    adresse: async () => `ws://essai/${prises.length}`,
    creer: (adresse) => {
      const p = { adresse, envoyes: [], send: (t) => p.envoyes.push(JSON.parse(t)), close() {} };
      prises.push(p);
      return p;
    },
    delais: [5],
    ...options,
  });
  clients.push(client);
  return { client, prises };
}

async function branche(options) {
  const b = banc(options);
  b.client.demarrer();
  await tic();
  b.prises[0].onopen();
  return b;
}

test("une demande part dans l'enveloppe du contrat et reçoit son résultat", async () => {
  const { client, prises } = await branche();
  const r = client.demander("agent.eteindre", { nom: "a" });
  const { id, ...reste } = prises[0].envoyes[0];
  assert.deepEqual(reste, { method: "agent.eteindre", params: { nom: "a" } });
  prises[0].onmessage({ data: JSON.stringify({ id, ok: true, result: { nom: "a" } }) });
  assert.deepEqual(await r, { nom: "a" });
  client.arreter();
});

test("deux demandes croisées reçoivent chacune leur réponse", async () => {
  const { client, prises } = await branche();
  const [a, b] = [client.demander("un"), client.demander("deux")];
  const [ia, ib] = prises[0].envoyes.map((e) => e.id);
  prises[0].onmessage({ data: JSON.stringify({ id: ib, ok: true, result: 2 }) });
  prises[0].onmessage({ data: JSON.stringify({ id: ia, ok: true, result: 1 }) });
  assert.deepEqual(await Promise.all([a, b]), [1, 2]);
  client.arreter();
});

test("un refus rejette avec le message du service", async () => {
  const { client, prises } = await branche();
  const r = client.demander("agent.ouvrir");
  prises[0].onmessage({ data: JSON.stringify({ id: prises[0].envoyes[0].id, ok: false, error: "Berlioz has no project called x." }) });
  await assert.rejects(r, { message: "Berlioz has no project called x." });
  client.arreter();
});

test("sans réponse, la demande finit par échouer", async () => {
  const { client } = await branche({ delaiReponse: 5 });
  await assert.rejects(client.demander("service.etat"), /too long to answer/);
  client.arreter();
});

test("un événement arrive aux abonnés, une ligne illisible est ignorée", async () => {
  const { client, prises } = await branche();
  const vus = [];
  client.ecouter((e) => vus.push(e));
  prises[0].onmessage({ data: "pas du json" });
  prises[0].onmessage({ data: JSON.stringify({ event: "agent.jauge", params: { nom: "a" } }) });
  assert.deepEqual(vus, [{ event: "agent.jauge", params: { nom: "a" } }]);
  client.arreter();
});

test("une coupure rejette les demandes en attente, puis se rebranche en relisant l'adresse", async () => {
  const { client, prises } = await branche();
  const etats = [];
  client.suivreLiaison((l) => etats.push(l));
  const r = client.demander("agents.lister");
  prises[0].onclose();
  await assert.rejects(r, /was lost/);
  await assert.rejects(client.demander("agents.lister"), /isn.t answering/);
  await tic(30);
  assert.equal(prises.length, 2);
  assert.equal(prises[1].adresse, "ws://essai/1");
  prises[1].onopen();
  assert.deepEqual(etats, ["coupe", "branche"]);
  client.arreter();
});

test("arrêté, le client ne se rebranche pas", async () => {
  const { client, prises } = await branche();
  client.arreter();
  prises[0].onclose();
  await tic(30);
  assert.equal(prises.length, 1);
});

test("arrêté puis relancé pendant la lecture de l'adresse, il n'ouvre qu'une prise", async () => {
  const { client, prises } = banc();
  client.demarrer();
  client.arreter();
  client.demarrer();
  await tic(5);
  assert.equal(prises.length, 1);
  client.arreter();
});

test("chaque essai raté se signale, la coupure d'une liaison établie non", async () => {
  let echecs = 0;
  const { client, prises } = await branche({ surEchec: () => (echecs += 1) });
  prises[0].onclose();
  assert.equal(echecs, 0);
  await tic(30);
  prises[1].onclose();
  assert.equal(echecs, 1);
  client.arreter();
});

test("une prise qui ne s'ouvre jamais est abandonnée, et l'essai suivant part", async () => {
  let echecs = 0;
  const { client, prises } = banc({ delaiOuverture: 10, surEchec: () => (echecs += 1) });
  client.demarrer();
  await tic(40);
  assert.ok(prises.length >= 2 && echecs >= 1, `${prises.length} prises, ${echecs} échecs`);
  prises.at(-1).onopen();
  await tic(30);
  assert.equal(client.liaison, "branche");
  client.arreter();
});
