// La porte d'entree locale du service : `service.sock`, ou arrivent les signaux des agents.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

// Un service repond-il deja derriere cette porte ? Deux services sur un meme dossier
// reprendraient deux fois chaque conversation.
export function porteOccupee(chemin) {
  return new Promise((ok) => {
    const prise = net.connect(chemin);
    const dire = (v) => { prise.destroy(); ok(v); };
    prise.on("connect", () => dire(true)).on("error", () => dire(false));
  });
}

// `recevoir(enveloppe)` rend ce que l'agent doit lire en reponse, ou null.
export async function ouvrirPorte(chemin, recevoir, noter = () => {}) {
  if (Buffer.byteLength(chemin) > 100) {
    throw new Error(`The path of the Berlioz folder is too long: ${chemin} must fit in 100 characters. Choose a shorter folder with BERLIOZ_DOSSIER.`);
  }
  fs.rmSync(chemin, { force: true });
  const serveur = net.createServer((prise) => {
    let recu = "";
    prise.setEncoding("utf8");
    prise.on("error", () => {});
    prise.on("data", (d) => {
      recu += d;
      let n;
      while ((n = recu.indexOf("\n")) >= 0) {
        const ligne = recu.slice(0, n);
        recu = recu.slice(n + 1);
        let sortie = null;
        try {
          sortie = recevoir(JSON.parse(ligne)) ?? null;
        } catch (e) {
          noter(`ignored a signal: ${e.message}`);
        }
        // Une demande d'agent (allumer un equipier) prend quelques secondes ; un signal repond de suite.
        Promise.resolve(sortie).catch((e) => { noter(`ignored a request: ${e.message}`); return null; })
          .then((s) => { if (!prise.destroyed) prise.write(JSON.stringify({ sortie: s ?? null }) + "\n"); });
      }
    });
  });
  await new Promise((ok, non) => serveur.once("error", non).listen(chemin, ok));
  fs.chmodSync(chemin, 0o600);
  return { fermer: () => serveur.close() };
}

// La file d'attente : ce que les agents ont signale pendant que le service ne repondait pas.
// Le renommage la met de cote d'un geste ; ce qui arrive ensuite cree un nouveau fichier.
export function viderAttente(fichier) {
  const dossier = path.dirname(fichier);
  const base = path.basename(fichier, ".jsonl");
  if (fs.existsSync(fichier)) fs.renameSync(fichier, path.join(dossier, `${base}-${Date.now()}.jsonl`));
  const enveloppes = [];
  for (const nom of fs.readdirSync(dossier).filter((n) => n.startsWith(`${base}-`)).sort()) {
    const f = path.join(dossier, nom);
    for (const ligne of fs.readFileSync(f, "utf8").split("\n")) {
      if (!ligne) continue;
      try { enveloppes.push(JSON.parse(ligne)); } catch { /* ligne coupee par un arret brutal */ }
    }
    fs.rmSync(f);
  }
  return enveloppes.sort((a, b) => a.heure - b.heure);
}
