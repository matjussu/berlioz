// La commande « berlioz » d'un agent : transmet sa demande au service et affiche la reponse.
const net = require("node:net");

const { BERLIOZ_PORTE, BERLIOZ_AGENT, BERLIOZ_LANCEMENT } = process.env;
const [commande, ...reste] = process.argv.slice(2);
const rendre = reste[0] === "dismiss";
const objet = reste.slice(rendre ? 1 : 0).join(" ").trim();

const finir = (texte, code) => { console.log(texte); process.exit(code); };
if (commande !== "teammate" || !objet) {
  finir('Usage: berlioz teammate "<role of the teammate>" to start one, berlioz teammate dismiss "<its name>" to turn it off.', 2);
}
if (!BERLIOZ_PORTE || !BERLIOZ_AGENT) finir("This command only works inside a Berlioz agent.", 2);

const muet = () => finir("Berlioz doesn't answer: nothing is confirmed. Tell the user.", 1);
setTimeout(muet, 40_000);
let recu = "";
const prise = net.connect(BERLIOZ_PORTE, () => prise.write(JSON.stringify({
  agent: BERLIOZ_AGENT, lancement: BERLIOZ_LANCEMENT, genre: "demande", charge: rendre ? { verbe: "rendre", nom: objet } : { verbe: "allumer", role: objet },
}) + "\n"));
prise.setEncoding("utf8");
prise.on("error", muet).on("close", muet).on("data", (d) => {
  recu += d;
  const n = recu.indexOf("\n");
  if (n < 0) return;
  const { sortie } = JSON.parse(recu.slice(0, n));
  if (!sortie) return muet();
  finir(sortie.texte, sortie.ok ? 0 : 1);
});
