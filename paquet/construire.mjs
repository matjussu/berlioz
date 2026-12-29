// Fabrique l'archive que `installer.sh` pose, pour le systeme de cette machine.
//   node paquet/construire.mjs [--avec-node] [--sortie DOSSIER]
// La page et la coque sont construites, le service garde ses seules dependances d'execution, puis l'archive
// est fouillee : rien de la machine qui l'a fabriquee ne doit y rester.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NODE_MIN } from "../service/src/diagnostic.mjs";
import { VERSION_MIN } from "../service/src/harnais/claude-code.mjs";

const DEPOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const options = process.argv.slice(2);
const avecNode = options.includes("--avec-node");
const sortie = path.resolve(options.includes("--sortie") ? options[options.indexOf("--sortie") + 1] : path.join(DEPOT, "paquet", "sortie"));
const lancer = (c, a, o = {}) => execFileSync(c, a, { cwd: DEPOT, stdio: ["ignore", "inherit", "inherit"], ...o });
const lire = (c, a) => { try { return execFileSync(c, a, { cwd: DEPOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };

const { version } = JSON.parse(fs.readFileSync(path.join(DEPOT, "service", "package.json"), "utf8"));
const systeme = `${process.platform}-${process.arch}`;
// Sans la version, qui est dedans : l'adresse de la derniere version publiee reste la meme.
const nom = `berlioz-${systeme}${avecNode ? "-avec-node" : ""}`;
const atelier = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-paquet-"));
const app = path.join(atelier, "app");

function assembler() {
  console.log("1. La page");
  lancer(path.join(DEPOT, "node_modules", ".bin", "tsc"), []);
  lancer(path.join(DEPOT, "node_modules", ".bin", "vite"), ["build", "--mode", "v2", "--logLevel", "warn"]);

  console.log("2. La coque");
  // Rust garde dans le programme le chemin de chaque fichier source : on les remplace.
  const cible = path.join(DEPOT, "coque", "target", "paquet");
  const cargo = process.env.CARGO_HOME || path.join(os.homedir(), ".cargo");
  lancer("cargo", ["build", "--release", "--locked", "--quiet", "--manifest-path", "coque/Cargo.toml", "--target-dir", cible], {
    env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: [`--remap-path-prefix=${cargo}=/cargo`, `--remap-path-prefix=${DEPOT}=/berlioz`].join("\x1f") },
  });

  console.log("3. Le service et ses dépendances d'exécution");
  const service = path.join(app, "service");
  fs.mkdirSync(service, { recursive: true });
  for (const f of ["bin", "src", "package.json", "pnpm-lock.yaml"]) fs.cpSync(path.join(DEPOT, "service", f), path.join(service, f), { recursive: true });
  lancer("pnpm", ["install", "--prod", "--frozen-lockfile", "--ignore-workspace", "--ignore-scripts", "--config.node-linker=hoisted", "--reporter=silent"], { cwd: service });
  // Les notes de pnpm sur cette machine, et ce qui ne sert qu'a installer.
  for (const f of ["node_modules/.modules.yaml", "node_modules/.pnpm-workspace-state-v1.json", "node_modules/.pnpm", "node_modules/.bin", "pnpm-lock.yaml"]) fs.rmSync(path.join(service, f), { recursive: true, force: true });

  console.log("4. Le reste");
  fs.cpSync(path.join(DEPOT, "dist-v2"), path.join(app, "fenetre"), { recursive: true });
  for (const [de, vers, mode] of [[path.join(cible, "release", "berlioz"), "berlioz-fenetre", 0o755], ["paquet/berlioz", "berlioz", 0o755], ["paquet/retirer.sh", "retirer.sh", 0o644], ["coque/icons/128x128@2x.png", "icone.png", 0o644]]) {
    fs.copyFileSync(path.resolve(DEPOT, de), path.join(app, vers));
    fs.chmodSync(path.join(app, vers), mode);
  }
  if (avecNode) {
    const racine = path.dirname(path.dirname(process.execPath));
    fs.mkdirSync(path.join(app, "node", "bin"), { recursive: true });
    fs.copyFileSync(process.execPath, path.join(app, "node", "bin", "node"));
    fs.chmodSync(path.join(app, "node", "bin", "node"), 0o755);
    fs.copyFileSync(path.join(racine, "LICENSE"), path.join(app, "node", "LICENSE"));
  }
  const modifie = lire("git", ["status", "--porcelain"]) ? "-modifie" : "";
  fs.writeFileSync(path.join(app, "version"), [`version=${version}`, `commit=${lire("git", ["rev-parse", "--short", "HEAD"])}${modifie}`, `systeme=${systeme}`, `node=${NODE_MIN}`, `node_fourni=${avecNode ? process.versions.node : "non"}`, `claude=${VERSION_MIN}`, ""].join("\n"));
}

// Sans date ni proprietaire : la meme source rend la meme archive.
const empaqueter = (vers) => execFileSync(process.platform === "darwin" ? "gtar" : "tar", ["--sort=name", "--owner=0", "--group=0", "--numeric-owner", `--mtime=@${lire("git", ["log", "-1", "--format=%ct"])}`, "-cf", vers, "-C", atelier, "app"]);

// Tout dossier personnel, sauf les exemples de la page et ceux de tiers dans leurs propres fichiers, vus le
// 29/12/2026 : `runner` (la fabrique de @napi-rs/keyring), `chalker` (la notice de safer-buffer),
// `iojs` (la fabrique de Node).
const PERSONNES = new Set(["toi", "exemple", "runner", "chalker", "iojs"]);
// Ce qui trahirait la machine ou la personne, cherche dans les octets de l'archive : noms, entetes et contenus.
const TRACES = [...new Set([atelier, DEPOT, os.homedir(), os.userInfo().homedir, os.userInfo().username, os.hostname(),
  lire("git", ["config", "user.email"]), lire("git", ["config", "user.name"]), ...(process.env.PAQUET_TRACES ?? "").split(",")].filter((t) => t.length > 2 && !PERSONNES.has(path.basename(t))))];
function fouiller(archive) {
  const octets = fs.readFileSync(archive);
  const personnes = [...octets.toString("latin1").matchAll(/\/(?:home|Users)\/([\w.-]+)/g)].filter(([, p]) => !PERSONNES.has(p)).map(([t]) => t);
  return [...new Set([...TRACES.filter((t) => octets.includes(t)), ...personnes])].map((t) => {
    const ou = fs.readdirSync(app, { recursive: true }).filter((f) => { const c = path.join(app, f); return f.includes(t) || (fs.statSync(c).isFile() && fs.readFileSync(c).includes(t)); });
    return { trace: t, ou };
  });
}

try {
  assembler();
  console.log("5. La fouille");
  const tar = path.join(atelier, "a.tar");
  // Temoin : une trace de chaque sorte, posee expres, est trouvee.
  const temoin = path.join(app, "temoin.txt");
  const posees = [...TRACES, "/home/quelquun", "/Users/quelquun"];
  fs.writeFileSync(temoin, posees.join("\n"));
  empaqueter(tar);
  const trouvees = fouiller(tar).map((x) => x.trace);
  const vues = posees.filter((t) => trouvees.includes(t)).length;
  fs.rmSync(temoin);
  if (vues !== posees.length) throw new Error(`la fouille est aveugle : ${vues} traces vues sur ${posees.length} posées`);
  empaqueter(tar);
  const restes = fouiller(tar);
  console.log(`   ${posees.length} sortes de traces cherchées dans ${(fs.statSync(tar).size / 1e6).toFixed(1)} Mo ; témoin : ${vues} sur ${posees.length} trouvées ; archive : ${restes.length}`);
  if (restes.length) throw new Error(`l'archive garde des traces de cette machine :\n${restes.map((r) => `  « ${r.trace} » dans ${r.ou.slice(0, 5).join(", ") || "les entêtes"}${r.ou.length > 5 ? ` et ${r.ou.length - 5} autres` : ""}`).join("\n")}`);

  fs.mkdirSync(sortie, { recursive: true });
  const archive = path.join(sortie, `${nom}.tar.xz`);
  fs.writeFileSync(archive, execFileSync("xz", ["-9e", "-T0", "-c", tar], { maxBuffer: 1 << 30 }));
  const empreinte = createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
  fs.writeFileSync(`${archive}.sha256`, `${empreinte}  ${nom}.tar.xz\n`);
  fs.copyFileSync(path.join(DEPOT, "paquet", "installer.sh"), path.join(sortie, "installer.sh"));
  const mo = (f) => `${(f / 1e6).toFixed(1)} Mo`;
  console.log(`${archive}\n   ${mo(fs.statSync(archive).size)} à télécharger, ${mo(fs.statSync(tar).size)} une fois posée, sha256 ${empreinte}`);
} catch (e) {
  console.error(`Paquet : ${e.message}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(atelier, { recursive: true, force: true });
}
