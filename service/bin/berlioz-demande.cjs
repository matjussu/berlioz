// La commande « berlioz » d'un agent : transmet sa demande au service et affiche la reponse.
const net = require("node:net");

const { BERLIOZ_PORTE, BERLIOZ_AGENT, BERLIOZ_LANCEMENT } = process.env;
const [verbe, ...reste] = process.argv.slice(2);
const role = reste.join(" ").trim();

const finir = (texte, code) => { console.log(texte); process.exit(code); };
if (verbe !== "equipier" || !role) finir('Usage : berlioz equipier "<rôle de l\'équipier>"', 2);
if (!BERLIOZ_PORTE || !BERLIOZ_AGENT) finir("Cette commande ne marche que dans un agent de Berlioz.", 2);

const muet = () => finir("Berlioz ne répond pas : aucun équipier confirmé. Dis-le à l'utilisateur.", 1);
setTimeout(muet, 40_000);
let recu = "";
const prise = net.connect(BERLIOZ_PORTE, () => prise.write(JSON.stringify({
  agent: BERLIOZ_AGENT, lancement: BERLIOZ_LANCEMENT, genre: "demande", charge: { verbe, role },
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
