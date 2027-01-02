// Ce que les recettes ont en commun : lancer le service, ouvrir une fenetre, attendre, constater.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const PROGRAMME = fileURLToPath(new URL("../bin/berlioz-service.mjs", import.meta.url));
// Deux recettes peuvent tourner en meme temps : a chacune son port, son dossier et le debut des noms de
// ses agents (deux sessions du meme nom brouilleraient SendMessage).
//   RECETTE_PORT=8795 RECETTE_DOSSIER=/tmp/relecture RECETTE_NOM=relecture node service/recette/missions.mjs
export const PORT = Number(process.env.RECETTE_PORT || 8792);
const NOM = process.env.RECETTE_NOM || "moteur";
const LIEU = path.resolve(process.env.RECETTE_DOSSIER || "/tmp/berlioz-essais-moteur");
// L'affichage de Claude Code chez les agents d'essai : « plein » (celui de Berlioz) ou « classique ».
export const AFFICHAGE = process.env.RECETTE_AFFICHAGE || "plein";
if (!["plein", "classique"].includes(AFFICHAGE)) throw new Error("RECETTE_AFFICHAGE : plein ou classique");
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw new Error("RECETTE_PORT : un port est attendu");
if (!/^[a-z][a-z0-9-]*$/.test(NOM)) throw new Error("RECETTE_NOM : minuscules, chiffres et tirets attendus");
// Le vrai chemin, liens suivis, meme si la fin n'existe pas encore.
const vrai = (d) => { try { return fs.realpathSync(d); } catch { return d === path.dirname(d) ? d : path.join(vrai(path.dirname(d)), path.basename(d)); } };
// Un agent lance sous le dossier personnel chargerait les reglages et les serveurs de l'utilisateur. Celui du compte et
// HOME peuvent differer : aucun des deux.
if ([os.userInfo().homedir, os.homedir()].some((d) => `${vrai(LIEU)}/`.startsWith(`${vrai(d)}/`))) throw new Error("RECETTE_DOSSIER : hors du dossier personnel, par exemple sous /tmp");
export const nommer = (x) => `${NOM}-${x}`;
export const lieu = (recette) => path.join(LIEU, recette);
export const dors = (ms) => new Promise((r) => setTimeout(r, ms));
export async function attendre(f, ms = 30_000) {
  for (const t = Date.now(); Date.now() - t < ms; await dors(50)) { const v = f(); if (v) return v; }
  return null;
}

// Sans ce reglage, l'agent d'essai s'affiche dans l'application Claude de l'utilisateur, qui recoit ses permissions.
export function preparerDossier(dossier, reglages = {}) {
  fs.mkdirSync(path.join(dossier, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dossier, ".claude", "settings.json"), JSON.stringify({ remoteControlAtStartup: false, ...reglages }));
}

// Le courrier qui n'est pas arrive, trie. Un envoi refuse rend sa raison a l'agent, qui renvoie souvent aussitot : si
// un message du meme agent arrive ensuite au meme destinataire, ou avec le meme texte, rien n'est perdu (vu le
// 02/01/2027, renvoye en six secondes). Un envoi accepte et pas arrive est toujours en cause.
export function trierCourrier(lignes) {
  const renvoye = (l, i) => l.refuse && lignes.slice(i + 1).some((m) => m.remis && m.de === l.de && (m.vers === l.vers || m.texte === l.texte));
  const absents = lignes.map((l, i) => ({ ...l, renvoye: renvoye(l, i) })).filter((l) => !l.remis);
  return { remis: lignes.filter((l) => l.remis), renvoyes: absents.filter((l) => l.renvoye), perdus: absents.filter((l) => !l.renvoye) };
}

// Ce que Claude Code a repondu a l'agent pour cet envoi : le registre ne garde pas la raison d'un refus.
export function reponseEnvoi(conversation, ligne) {
  const blocs = conversation.flatMap((l) => (Array.isArray(l.message?.content) ? l.message.content : []));
  const reponses = blocs.filter((x) => x.type === "tool_use" && x.name === "SendMessage" && String(x.input?.message ?? "").startsWith(ligne.texte))
    .map((x) => blocs.find((r) => r.type === "tool_result" && r.tool_use_id === x.id)).filter(Boolean)
    .map((r) => (Array.isArray(r.content) ? r.content.map((c) => c.text ?? "").join(" ") : String(r.content)));
  return reponses.find((t) => !/"success"\s*:\s*true/.test(t)) ?? "aucune réponse gardée";
}

let montrees = false;
// La commande `berlioz` telle qu'une installation la pose, sur le service de ce depot. Rend son chemin.
export function poserLanceur(base, valeurs) {
  const commande = path.join(base, "app", "berlioz");
  fs.mkdirSync(path.dirname(commande), { recursive: true });
  fs.copyFileSync(new URL("../../packaging/berlioz", import.meta.url), commande);
  fs.chmodSync(commande, 0o755);
  // Les trois qui decident du compte Claude Code des agents : montrees avant chaque essai.
  const v = { HOME: process.env.HOME, PATH: process.env.PATH, ...(process.env.CLAUDE_CONFIG_DIR ? { CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR } : {}), BERLIOZ_NODE: process.execPath, BERLIOZ_SERVICE: PROGRAMME, ...valeurs };
  fs.writeFileSync(path.join(base, "launcher.conf"), Object.entries(v).map(([n, x]) => `${n}=${x}\n`).join(""));
  if (!montrees) console.log(`     lanceur : HOME=${v.HOME} CLAUDE_CONFIG_DIR=${v.CLAUDE_CONFIG_DIR ?? "(absent)"} PATH=${v.PATH}`);
  montrees = true;
  return commande;
}

// Le terminal deplace le curseur au lieu d'ecrire des espaces : on compare sans blancs.
export const lisible = (t) => t.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;?<>=]*[a-zA-Z]/g, "").replace(/\s+/g, "");

export function banc({ dossier, port, permission, args = [] }) {
  const t0 = Date.now();
  const b = { service: null, echecs: 0, sortie: "", affichages: new Set() };

  b.verifier = (vrai, quoi, detail = "") => {
    if (!vrai) b.echecs++;
    console.log(`${vrai ? "OK " : "KO "} ${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} s  ${quoi}${detail ? ` : ${detail}` : ""}`);
    return vrai;
  };

  b.lancerService = (env = {}) => {
    if (AFFICHAGE === "classique") {
      const reglages = path.join(dossier, "berlioz.json");
      fs.mkdirSync(dossier, { recursive: true });
      fs.writeFileSync(reglages, JSON.stringify({ ...(fs.existsSync(reglages) ? JSON.parse(fs.readFileSync(reglages, "utf8")) : {}), full_screen: false }));
    }
    b.service = spawn(process.execPath, [PROGRAMME], {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env, BERLIOZ_HOME: dossier, BERLIOZ_PORT: String(port),
        BERLIOZ_CLAUDE_ARGS: JSON.stringify(["--strict-mcp-config", "--model", "haiku", "--setting-sources", "project,local", "--permission-mode", permission, ...args]),
        ...env,
      },
    });
    for (const flux of [b.service.stdout, b.service.stderr]) flux.on("data", (d) => { b.sortie += d; process.stdout.write(d); });
    b.service.sorti = new Promise((ok) => b.service.on("exit", ok));
  };

  // Une fenetre : requetes, evenements recus, texte de chaque terminal attache.
  b.ouvrirFenetre = async () => {
    const f = { evenements: [], ecrans: {}, attentes: new Map(), n: 0, recu: "" };
    f.ws = await attendre(() => {
      f.essai ??= (() => {
        let jeton;
        try { jeton = JSON.parse(fs.readFileSync(path.join(dossier, "service.json"), "utf8")).jeton; } catch { return null; }
        const ws = new WebSocket(`ws://127.0.0.1:${port}/?jeton=${jeton}`);
        ws.on("open", () => { ws.pret = true; }).on("error", () => { f.essai = null; });
        return ws;
      })();
      return f.essai?.pret && f.essai;
    }, 10_000);
    if (!f.ws) throw new Error("le service ne répond pas");
    f.ws.on("message", (m) => {
      const o = JSON.parse(m);
      if (o.event !== "terminal.sortie") f.recu += m;
      if (o.event === "terminal.sortie") f.ecrans[o.params.nom] = (f.ecrans[o.params.nom] ?? "") + o.params.donnees;
      else if (o.event) f.evenements.push(o);
      else { f.attentes.get(o.id)?.(o); f.attentes.delete(o.id); }
    });
    f.demander = (method, params = {}) => new Promise((ok, non) => {
      const id = ++f.n;
      f.attentes.set(id, (r) => (r.ok ? ok(r.result) : non(new Error(`${method} : ${r.error}`))));
      f.ws.send(JSON.stringify({ id, method, params }));
    });
    f.attacher = async (nom) => { f.ecrans[nom] = (await f.demander("terminal.attacher", { nom, colonnes: 100, lignes: 30 })).tampon; };
    f.ecran = (nom) => lisible(f.ecrans[nom] ?? "");
    f.fiches = (nom) => f.evenements.filter((e) => e.event === "agent.change" && e.params.agent.nom === nom).map((e) => e.params.agent);
    f.etats = (nom) => f.fiches(nom).map((a) => a.etat);
    f.attendreEtat = (nom, etat, ms) => attendre(() => f.etats(nom).at(-1) === etat, ms);
    return f;
  };

  b.signaux = (nom) => {
    const d = path.join(dossier, "signals");
    return fs.readdirSync(d).filter((n) => /^\d/.test(n)).sort()
      .flatMap((n) => fs.readFileSync(path.join(d, n), "utf8").trim().split("\n").map((l) => JSON.parse(l)))
      .filter((s) => !nom || s.agent === nom);
  };

  // La reponse d'un tour : le premier `fin-de-tour` accepte apres l'envoi.
  b.dire = async (f, nom, texte, ms = 45_000) => {
    const avant = b.signaux(nom).length;
    await f.demander("agent.ecrire", { nom, texte, entree: true });
    const fin = await attendre(() => {
      const s = b.signaux(nom).slice(avant);
      const i = s.findIndex((x) => x.signal === "message" && x.auteur === "utilisateur");
      return i >= 0 && s.slice(i).find((x) => x.signal === "fin-de-tour");
    }, ms);
    await dors(100);
    return fin?.reponse ?? "";
  };

  // Un dossier jamais ouvert demande la confiance de l'utilisateur ; la recette repond a sa place.
  b.attendrePret = async (f, nom, avant = 0) => {
    const allume = () => b.signaux(nom).slice(avant).find((s) => s.signal === "allume");
    await attendre(() => allume() || f.ecran(nom).includes("Trustthisfolder"), 15_000);
    if (!allume()) {
      await dors(500);
      await f.demander("terminal.frappe", { nom, donnees: "\x1b[B" });
      await dors(300);
      await f.demander("terminal.frappe", { nom, donnees: "\r" });
    }
    const signal = await attendre(allume, 15_000);
    // Sans ce controle, une recette « en plein ecran » pourrait etre jouee en classique sans que rien le dise.
    const vu = await attendre(() => f.ecrans[nom]?.includes("\x1b[?1049h"), AFFICHAGE === "plein" ? 10_000 : 1) ? "plein" : "classique";
    if (signal && vu !== AFFICHAGE) b.verifier(false, `affichage ${AFFICHAGE}`, `${nom} : ${vu}`);
    b.affichages.add(vu);
    return signal;
  };

  b.jouer = async (recette, limite = 230_000) => {
    const garde = setTimeout(() => { console.log("KO  recette trop longue"); b.service?.kill("SIGTERM"); process.exit(1); }, limite);
    try {
      await recette();
    } catch (e) {
      b.verifier(false, "recette interrompue", e.stack);
    }
    clearTimeout(garde);
    b.service?.kill("SIGTERM");
    await b.service?.sorti;
    console.log(`\n${b.echecs ? `${b.echecs} échec(s)` : "Tout est vert"}, ${((Date.now() - t0) / 1000).toFixed(0)} s, affichage ${[...b.affichages].join(" et ") || "non regardé"}`);
    process.exit(b.echecs ? 1 : 0);
  };
  return b;
}
