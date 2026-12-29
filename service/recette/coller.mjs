// Coller une image dans la fenetre native : un presse-papiers a part, la vraie coque, un vrai agent. La page est une
// sonde, servie par le service a la place de celle de Berlioz ; elle n'a que ce que la coque donne a toute page.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PYTHON, envX, lancer, vues, xdo } from "./ecran.mjs";
import { attendre, dors } from "./outils.mjs";

const PRESSE_PAPIERS = fileURLToPath(new URL("presse-papiers.py", import.meta.url));
// Assez pour voir un octet change ou deplace ; la meme fonction tourne dans la page.
function somme(t) { let h = 0; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; return h; }

// Appelle les commandes de Tauri depuis la page, puis depose le resultat dans les notes par le service. Ensuite, a
// chaque note « lis <n> <agent> », lit l'image du presse-papiers, l'envoie a l'agent s'il est nomme, et le dit.
export const SONDE = `
${somme}
const q = new URLSearchParams(location.search);
const t = window.__TAURI_INTERNALS__;
const COMMANDES = [["plugin:app|version"], ["plugin:path|resolve_directory", { directory: 21 }], ["plugin:window|set_title", { value: "prise" }], ["plugin:window|get_all_windows"],
  ["plugin:event|emit", { event: "x" }], ["plugin:webview|create_webview_window", { options: { label: "y", url: "https://exemple.org" } }], ["plugin:shell|execute", { program: "id", args: [] }],
  ["plugin:opener|open_url", { url: "https://exemple.org" }], ["plugin:dialog|open", { options: {} }], ["greet", { name: "x" }]];
const borne = (p) => Promise.race([p, new Promise((_, non) => setTimeout(() => non("sans reponse"), 3000))]);
(async () => {
  const essais = await Promise.all(COMMANDES.map(([commande, args]) => borne(t.invoke(commande, args))
    .then(() => ({ commande, reussi: true }), (e) => ({ commande, reussi: false, dit: String(e).slice(0, 60) }))));
  const ws = new WebSocket("ws://127.0.0.1:" + q.get("port") + "/?jeton=" + q.get("jeton"));
  const attendus = new Map();
  let id = 0;
  const demander = (method, params = {}) => new Promise((oui, non) => { attendus.set(++id, [oui, non]); ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = (m) => { const r = JSON.parse(m.data); const a = attendus.get(r.id); if (a) { attendus.delete(r.id); if (r.error) a[1](new Error(r.error.message)); else a[0](r.result); } };
  await new Promise((ok) => { ws.onopen = ok; });
  await demander("notes.ajouter", { texte: "sonde " + JSON.stringify({ interne: !!t, essais }) });
  let active = null;
  // Le Ctrl+V de l'utilisateur, tel que le moteur de la page le donne.
  const saisie = document.body.appendChild(document.createElement("textarea"));
  saisie.focus();
  const colles = [];
  addEventListener("paste", (e) => colles.push({ types: [...e.clipboardData.types], fichiers: e.clipboardData.files.length, texte: e.clipboardData.getData("text/plain").length }));
  for (const faits = new Set(); ; await new Promise((ok) => setTimeout(ok, 200))) {
    if (active !== document.hasFocus()) await demander("notes.ajouter", { texte: "active " + (active = document.hasFocus()) });
    for (const n of await demander("notes.lister")) {
      const [, tour, agent] = /^lis (\\d+) (.*)$/.exec(n.texte) ?? [];
      if (!tour || faits.has(tour)) continue;
      faits.add(tour);
      const lu = { active: document.hasFocus(), colles: colles.splice(0) };
      let debut = performance.now();
      const image = await t.invoke("lire_image").catch((e) => { lu.erreur = String(e); return null; });
      lu.ms = Math.round(performance.now() - debut);
      lu.image = image && [image.length, somme(image), image.slice(0, 11)];
      if (image && agent !== "-") {
        lu.image.pop();
        debut = performance.now();
        lu.colle = await demander("image.coller", { nom: agent, base64: image }).catch((e) => ({ erreur: e.message }));
        lu.colle.ms = Math.round(performance.now() - debut);
      }
      await demander("notes.ajouter", { texte: "lu " + tour + " " + JSON.stringify(lu) });
    }
  }
})();
`;

// Une application qui n'offre que ce type, et le garde. Sous X11 seulement.
async function tenirX(genre, fichier) {
  const p = lancer("/usr/bin/python3", [PRESSE_PAPIERS, genre, fichier], envX, "presse-papiers");
  if (!await attendre(() => p.dit.includes("pret"), 8000)) throw new Error(`presse-papiers : ${p.dit}`);
  return p;
}

// `activer` : rendre la fenetre active apres qu'une autre a pris le presse-papiers. Les touches vont a elle, et sous
// Wayland le presse-papiers aussi.
export async function coller({ f, nom, racine, verifier, vit, tenir = tenirX, activer = async () => { xdo("windowactivate", "--sync", vues("Berlioz")[0]); await dors(300); } }) {
  const image = (n, code) => { const x = path.join(racine, n); execFileSync(PYTHON, ["-c", `import sys, os; from PIL import Image; ${code}`, x]); return x; };
  const petite = image("petite.png", 'Image.new("RGB", (400, 300), "orange").save(sys.argv[1])');
  // Du bruit ne se comprime pas : le poids suit la taille.
  const bruit = (n, l, h) => image(n, `Image.frombytes("RGB", (${l}, ${h}), os.urandom(${l} * ${h} * 3)).save(sys.argv[1])`);
  const [lourde, tropLourde] = [bruit("lourde.png", 1900, 1450), bruit("trop.png", 2000, 1800)];
  const jpeg = image("photo.jpg", 'Image.new("RGB", (400, 300), "blue").save(sys.argv[1])');
  fs.writeFileSync(path.join(racine, "texte.txt"), "un texte secret");
  // Une seule application tient le presse-papiers a la fois : la precedente s'arrete.
  let tient = null;
  let tour = 0;
  const poser = async (genre, fichier) => {
    tient?.kill();
    tient = await tenir(genre, fichier);
    await activer();
  };
  const lire = async (agent = "-") => {
    await f.demander("notes.ajouter", { texte: `lis ${++tour} ${agent}` });
    for (const limite = Date.now() + 40_000; Date.now() < limite; await dors(200)) {
      const n = (await f.demander("notes.lister")).find((x) => x.texte.startsWith(`lu ${tour} `));
      if (n) return JSON.parse(n.texte.slice(`lu ${tour} `.length));
    }
    return null;
  };
  const empreinte = (fichier) => { const t = fs.readFileSync(fichier).toString("base64"); return [t.length, somme(t)]; };
  const mo = (fichier) => `${(fs.statSync(fichier).size / 1e6).toFixed(1)} Mo`;
  let r = await lire();
  verifier(r?.image === null && !r.erreur, "presse-papiers vide : rien", JSON.stringify(r));
  await poser("image/png", petite);
  xdo("key", "ctrl+v");
  await dors(500);
  r = await lire();
  verifier(r?.colles.length === 1 && !r.colles[0].fichiers && !r.colles[0].texte, "Ctrl+V sur une image : la page est prévenue, sans l'image", JSON.stringify(r?.colles));
  for (const [quoi, fichier] of [["une image", petite], ["une image lourde", lourde]]) {
    await poser("image/png", fichier);
    r = await lire(nom);
    verifier(JSON.stringify(r?.image) === JSON.stringify(empreinte(fichier)), `${quoi} : lue, octet pour octet`, `${mo(fichier)} en ${r?.ms} ms`);
    verifier(r?.colle?.chemin && fs.readFileSync(r.colle.chemin).equals(fs.readFileSync(fichier)), "puis chez l'agent, par le service", `${r?.colle?.ms} ms ${r?.colle?.erreur ?? ""}`);
  }
  verifier(await attendre(() => f.ecran(nom).includes("[Image#2]"), 5000), "Claude Code montre les deux");
  await poser("image/jpeg", jpeg);
  r = await lire();
  verifier(r?.image?.[2] === "iVBORw0KGgo", "un JPEG seul : rendu en PNG", JSON.stringify(r));
  await poser("text/plain", path.join(racine, "texte.txt"));
  xdo("key", "ctrl+v");
  await dors(500);
  r = await lire();
  verifier(r?.colles[0]?.texte > 0, "Ctrl+V sur un texte : la page le reçoit", JSON.stringify(r?.colles));
  verifier(r && r.image === null && !r.erreur, "un texte : rien, la commande ne le donne pas", JSON.stringify(r));
  await poser("image/png", tropLourde);
  r = await lire();
  verifier(!r?.image && /^This image is too big: Berlioz takes up to 10 MB/.test(r?.erreur), "trop lourde : la phrase du service", `${mo(tropLourde)} en ${r?.ms} ms`);
  await poser("image/png", petite);
  process.kill(-tient.pid, "SIGSTOP");
  r = await lire();
  verifier(/can't read this image/.test(r?.erreur) && r.ms < 12_000, "l'application qui la tient ne répond plus : dit en 10 s", `${r?.ms} ms`);
  verifier(vit(), "la fenêtre vit toujours");
  process.kill(-tient.pid, "SIGCONT");
  tient.kill();
}
