// Vecteur CHEMIN DU VERROU (portage macOS v1, lot 2 - spec Jarvis 22/09/2026).
//
// Fonction pure : chaque branche est le temoin positif de l'autre sur le meme
// run. Cas court -> socket DANS le workspace ; cas long -> repli dans tmpdir,
// avec derivation par realpath. La falsification est structurelle : on montre
// que la borne mord (le boundary bascule bien de direct a repli) et que sans
// normalisation par realpath le repli casserait le partage entre deux chemins
// menant au meme dossier.
//
// Usage : node --test sidecar/verrou-chemin.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cheminVerrou, LIMITE_SUN_PATH } from "./src/verrou-chemin.mjs";

const jetables = [];
const wsCourt = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "roster-vc-"));
  jetables.push(d);
  return d;
};
// Un workspace dont `<ws>/supervisor.sock` depasse LIMITE_SUN_PATH : on empile
// des segments longs sous tmpdir jusqu'a franchir la borne.
const wsLong = (prefixe = "seg") => {
  let d = fs.mkdtempSync(path.join(os.tmpdir(), "roster-vc-long-"));
  jetables.push(d);
  while (Buffer.byteLength(path.join(d, "supervisor.sock")) < LIMITE_SUN_PATH) {
    d = path.join(d, `${prefixe}-aaaaaaaaaaaaaaaaaaaa`);
    fs.mkdirSync(d);
  }
  return d;
};

test.after(() => {
  for (const d of jetables) {
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      /* jetable */
    }
  }
});

test("cas court : socket DANS le workspace, pas de repli", () => {
  const ws = wsCourt();
  const r = cheminVerrou(ws);
  assert.equal(r.replie, false, "un chemin court ne doit pas replier");
  assert.equal(
    r.chemin,
    path.join(fs.realpathSync(ws), "supervisor.sock"),
    "le socket vit dans le workspace"
  );
  assert.ok(
    Buffer.byteLength(r.chemin) < LIMITE_SUN_PATH,
    "et il tient dans sun_path"
  );
});

test("cas long : repli dans tmpdir, nom derive, sous la borne", () => {
  const ws = wsLong();
  const direct = path.join(fs.realpathSync(ws), "supervisor.sock");
  assert.ok(
    Buffer.byteLength(direct) >= LIMITE_SUN_PATH,
    "precondition : le chemin direct depasse bien la borne"
  );

  const r = cheminVerrou(ws);
  assert.equal(r.replie, true, "un chemin trop long DOIT replier");
  assert.equal(r.raison, "sun_path", "et dire pourquoi");
  assert.match(
    path.basename(r.chemin),
    /^roster-[0-9a-f]{16}\.sock$/,
    "le repli porte un nom derive du hash du chemin reel"
  );
  assert.equal(
    path.dirname(r.chemin),
    fs.realpathSync(os.tmpdir()),
    "le repli vit dans tmpdir, hors du workspace trop long"
  );
  assert.ok(
    Buffer.byteLength(r.chemin) < LIMITE_SUN_PATH,
    "le repli LUI-MEME tient dans sun_path (sinon il ne servirait a rien)"
  );
});

test("boundary : la borne mord exactement (< limite, pas <=)", () => {
  const ws = wsCourt();
  const direct = path.join(fs.realpathSync(ws), "supervisor.sock");
  const n = Buffer.byteLength(direct);
  // limite = n : n < n est faux -> repli. C'est la falsification du cas nominal :
  // si la comparaison etait <=, ce cas resterait direct et le test rougirait.
  assert.equal(
    cheminVerrou(ws, { limite: n }).replie,
    true,
    "a limite == longueur, on replie (comparaison stricte)"
  );
  // limite = n+1 : n < n+1 est vrai -> direct. Temoin positif.
  assert.equal(
    cheminVerrou(ws, { limite: n + 1 }).replie,
    false,
    "a limite == longueur+1, on garde le chemin direct"
  );
});

test("partage direct : deux chemins vers le meme dossier -> meme socket", () => {
  const ws = wsCourt();
  const lien = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "roster-vc-ln-")), "lien");
  jetables.push(path.dirname(lien));
  fs.symlinkSync(ws, lien, "dir");

  assert.equal(
    cheminVerrou(ws).chemin,
    cheminVerrou(lien).chemin,
    "le workspace et un lien vers lui pointent le meme socket"
  );
});

test("partage repli : realpath est LOAD-BEARING pour le hash", () => {
  // Un dossier reel long (donc repli) + un lien symbolique long qui pointe
  // dessus. Les deux replient ; leur nom derive du realpath, donc IDENTIQUE.
  // Sans realpath, le hash porterait sur deux chaines differentes -> deux
  // sockets -> deux instances cote a cote. C'est la falsification qui justifie
  // qu'on garde realpathSync malgre le passage au socket de fichier.
  const reel = wsLong("reel");
  const socleLien = fs.mkdtempSync(path.join(os.tmpdir(), "roster-vc-lnlong-"));
  jetables.push(socleLien);
  // un chemin de lien assez long pour replier lui aussi
  let lien = path.join(socleLien, "l-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  fs.symlinkSync(reel, lien, "dir");

  const rReel = cheminVerrou(reel);
  const rLien = cheminVerrou(lien);
  assert.equal(rReel.replie, true, "precondition : le reel replie");
  assert.equal(rLien.replie, true, "precondition : le lien replie aussi");
  assert.equal(
    rReel.chemin,
    rLien.chemin,
    "meme dossier reel -> meme socket de repli (realpath normalise le hash)"
  );
});
