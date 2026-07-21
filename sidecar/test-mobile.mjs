// Vue mobile : vecteurs MOB1-MOB5. Suite A SEC, aucun reseau reel.
// Usage : node test-mobile.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ouvrirAppairage,
  appairer,
  appareilAutorise,
  listerAppareils,
  revoquer,
  codeValide,
} from "./src/mobile/pairing.mjs";
import {
  etatSysteme,
  ROUTES_LECTURE,
  METHODES_LECTURE,
  creerServeurMobile,
} from "./src/mobile/server.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-mobile-"));
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// ---------- MOB1 : AUCUNE route d'ecriture n'EXISTE ----------
{
  check(
    METHODES_LECTURE.every((m) => ["GET", "HEAD"].includes(m)),
    "MOB1: seules GET et HEAD sont acceptees"
  );
  check(
    !METHODES_LECTURE.some((m) => ["POST", "PUT", "PATCH", "DELETE"].includes(m)),
    "MOB1: aucune methode d'ecriture dans la liste"
  );
  check(
    ROUTES_LECTURE.every((r) => r.startsWith("/api/")),
    "MOB1: toutes les routes sont des lectures d'API"
  );
  check(
    !ROUTES_LECTURE.some((r) => /creer|modifier|supprimer|action|lancer|ecrire/i.test(r)),
    "MOB1: aucune route au nom d'ecriture"
  );

  // preuve sur le SOURCE : aucune primitive d'ecriture de donnees de travail
  const src = fs.readFileSync(new URL("./src/mobile/server.mjs", import.meta.url), "utf8");
  check(
    !/writeFileSync|appendFileSync|rmSync|unlinkSync|renameSync/.test(src),
    "MOB1: le serveur n'a AUCUNE primitive d'ecriture de fichier"
  );
  check(
    !/req\.method\s*===\s*["'](PUT|PATCH|DELETE)/.test(src),
    "MOB1: aucune methode d'ecriture cablee"
  );
}

// ---------- MOB2 : aucune donnee sans appairage ----------
{
  const r = ouvrirAppairage(WS);
  check(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(r.code), "MOB2: code court et saisissable");
  check(codeValide(WS) === true, "MOB2: code valide juste apres affichage");

  check(appareilAutorise(WS, "jeton-invente") === null, "MOB2: un jeton invente n'autorise rien");
  check(appareilAutorise(WS, null) === null, "MOB2: absence de jeton n'autorise rien");
  check(appareilAutorise(WS, "") === null, "MOB2: jeton vide n'autorise rien");

  const mauvais = appairer(WS, { code: "AAA-AAA", appareil: { nom: "faux" } });
  check(mauvais.ok === false, "MOB2: un mauvais code est refuse");
  check(listerAppareils(WS).length === 0, "MOB2: aucun appareil autorise apres echec");

  const bon = appairer(WS, { code: r.code, appareil: { nom: "iPhone Matteo" } });
  check(bon.ok === true && typeof bon.jeton === "string", "MOB2: appairage reussi, jeton emis");
  check(appareilAutorise(WS, bon.jeton) !== null, "MOB2: le jeton autorise l'appareil");

  // le jeton n'est jamais stocke en clair
  const brut = fs.readFileSync(
    path.join(WS, "services", "mobile", "appareils.json"),
    "utf8"
  );
  check(!brut.includes(bon.jeton), "MOB2: le jeton n'est PAS stocke en clair (hash seul)");
}

// ---------- MOB3 : les TROIS etats, pas deux ----------
{
  // poste eteint : la sentinelle ne repond pas
  const eteint = await etatSysteme({
    sentinelleUrl: "http://x/api/etat",
    fetchFn: async () => {
      throw new Error("injoignable");
    },
  });
  check(eteint.etat === "poste-eteint", "MOB3: sentinelle muette -> poste eteint");
  check(/hors ligne/i.test(eteint.message), "MOB3: le message le DIT explicitement");
  check(eteint.peut_relancer === false, "MOB3: rien a proposer quand le poste est eteint");

  // Roster arrete mais poste allume : un bouton relancer a du sens
  const arrete = await etatSysteme({
    sentinelleUrl: "http://x/api/etat",
    fetchFn: async () => ({ ok: true, json: async () => ({ roster: "arrete", abandonne: false }) }),
  });
  check(arrete.etat === "roster-arrete", "MOB3: sentinelle repond, Roster non -> roster-arrete");
  check(
    arrete.peut_relancer === true,
    "MOB3: c'est le SEUL etat ou une action a distance a du sens"
  );

  // tout tourne
  const ok = await etatSysteme({
    sentinelleUrl: "http://x/api/etat",
    fetchFn: async () => ({
      ok: true,
      json: async () => ({ roster: "en-marche", depuis: "2026-07-20T10:00:00.000Z" }),
    }),
  });
  check(ok.etat === "en-marche", "MOB3: tout tourne");
  check(ok.peut_relancer === false, "MOB3: rien a relancer quand tout va bien");

  // jamais d'ecran vide : les trois etats portent une information
  for (const e of [eteint, arrete, ok]) {
    check(
      typeof e.etat === "string" && e.etat.length > 0,
      `MOB3: l'etat "${e.etat}" est toujours nomme, jamais vide`
    );
  }
}

// ---------- MOB4 : code a USAGE UNIQUE et perissable ----------
{
  const r = ouvrirAppairage(WS);
  const un = appairer(WS, { code: r.code, appareil: { nom: "premier" } });
  check(un.ok === true, "MOB4: premiere saisie acceptee");
  const deux = appairer(WS, { code: r.code, appareil: { nom: "second" } });
  check(deux.ok === false, "MOB4: SECONDE saisie du meme code refusee");
  check(deux.raison === "code deja utilise", "MOB4: la raison est explicite");

  // code affiche mais jamais saisi : il perime
  const vieux = ouvrirAppairage(WS, { maintenant: Date.now() - 3 * 86_400_000 });
  check(
    codeValide(WS, { maintenant: Date.now() }) === false,
    "MOB4: un code vieux de 3 jours ne vaut plus rien"
  );
  const tard = appairer(WS, {
    code: vieux.code,
    appareil: { nom: "tardif" },
    maintenant: Date.now(),
  });
  check(tard.ok === false && tard.raison === "code expire", "MOB4: saisie tardive refusee");
}

// ---------- MOB5 : revocation depuis le bureau ----------
{
  const r = ouvrirAppairage(WS);
  const a = appairer(WS, { code: r.code, appareil: { nom: "a-revoquer" } });
  check(appareilAutorise(WS, a.jeton) !== null, "MOB5: appareil autorise");
  const cible = listerAppareils(WS).find((x) => x.nom === "a-revoquer");
  revoquer(WS, cible.id);
  check(appareilAutorise(WS, a.jeton) === null, "MOB5: apres revocation, le jeton ne vaut plus rien");
  const apres = listerAppareils(WS).find((x) => x.id === cible.id);
  check(apres.revoque === true, "MOB5: l'appareil reste VISIBLE, marque revoque");
  check(Boolean(apres.revoque_le), "MOB5: la date de revocation est tracee");
}

// ---------- Habillage separe de la logique ----------
{
  const pub = new URL("./src/mobile/public/", import.meta.url).pathname;
  check(fs.existsSync(path.join(pub, "style.css")), "HABILLAGE: une feuille de style unique");
  check(fs.existsSync(path.join(pub, "manifest.json")), "HABILLAGE: manifest pour l'ecran d'accueil");
  const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
  const script = html.slice(html.indexOf("<script"));
  check(
    !/style\s*=|\.style\.|#[0-9a-f]{6}|font-size|padding:/i.test(script),
    "HABILLAGE: AUCUNE regle de style dans le comportement - le rehabillage ne touchera pas la logique"
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(pub, "manifest.json"), "utf8"));
  check(manifest.display === "standalone", "HABILLAGE: affichage plein ecran (ressemble a une app)");
}

// ---------- MOB6 coquille servie, donnees toujours gardees ----------
{
  // La page doit s'afficher sur un telephone PAS ENCORE appaire (c'est elle
  // qui demande le code). Mais elle ne doit porter aucune donnee.
  const srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => [{ slug: "p", name: "P" }],
    digest: () => ({ orders: [], blockers: [] }),
    etatAgents: () => [],
    apercuAsset: () => ({ mode: "text", text: "secret" }),
  });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;

  const page = await fetch(`${base}/`);
  const html = await page.text();
  check(page.status === 200, "MOB6: la coquille est servie sans appairage");
  check(
    /class="/.test(html) && !/secret/.test(html),
    "MOB6: la coquille ne transporte AUCUNE donnee de travail"
  );
  const css = await fetch(`${base}/style.css`);
  check(css.status === 200, "MOB6: la feuille de style est servie");

  // La garde de donnees reste entiere : sans jeton, rien ne sort.
  const projets = await fetch(`${base}/api/projets`);
  check(projets.status === 401, "MOB6: les donnees restent refusees sans appairage");
  const asset = await fetch(`${base}/api/asset?slug=p&chemin=/etc/passwd`);
  check(asset.status === 401, "MOB6: l'apercu d'asset est garde par l'appairage");

  // Aucun chemin construit depuis l'URL : la traversee n'a pas de prise.
  const traversee = await fetch(`${base}/../../../../etc/passwd`);
  check(
    traversee.status !== 200 || !/root:/.test(await traversee.text()),
    "MOB6: aucune traversee de repertoire possible sur la coquille"
  );
  await new Promise((r) => srv.close(r));
}

// ---------- MOB7 aucun controle mobile ne promet une action ----------
{
  // Defaut reel constate le 21/07 : le bouton "Relancer Roster" de l'ecran
  // 6d appelait rafraichir(). Le libelle promettait une relance que la vue
  // mobile ne peut PAS faire (elle n'a aucun pouvoir d'action en V1), sur
  // l'ecran dont c'est la seule raison d'etre. Interface qui ment.
  const pub = new URL("./src/mobile/public/", import.meta.url).pathname;
  const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
  const script = html.slice(html.indexOf("<script"));

  // L'invariant est "aucune ecriture sur les DONNEES DE TRAVAIL", et il ne
  // bouge pas. Une seule exception existe, et elle est nommee : l'appairage
  // (POST /api/appairage), qui n'ecrit QUE la liste d'appareils autorises -
  // c'est le serveur lui-meme qui le garantit, aucune autre route d'ecriture
  // n'existe cote serveur (MOB1). Ajoutee le 21/07 avec la saisie du code :
  // sans elle, l'ecran demandait un code sans offrir de le saisir.
  //
  // On ne relache donc PAS le test en supprimant la regle : on exige que
  // CHAQUE requete d'ecriture vise cette route precise. Une seconde ecriture,
  // vers n'importe quoi d'autre, ferait rougir ce vecteur.
  {
    const morceaux = script.split("fetch(").slice(1);
    const ecritures = morceaux.filter((m) =>
      /method\s*:\s*["'](POST|PUT|PATCH|DELETE)/i.test(m.slice(0, 400))
    );
    const horsAppairage = ecritures.filter((m) => !m.slice(0, 400).includes("/api/appairage"));
    check(
      horsAppairage.length === 0,
      `MOB7: aucune ecriture hors appairage (${ecritures.length} ecriture(s), ${horsAppairage.length} hors appairage)`
    );
    check(
      ecritures.length === 1,
      `MOB7: l'appairage est la SEULE ecriture de la vue mobile (${ecritures.length})`
    );
  }
  // Un controle qui parle de relance doit etre un LIEN (navigation vers la
  // sentinelle), jamais un <button> tenu par un gestionnaire local.
  check(
    !/<button[^>]*>[^<]*[Rr]elanc/.test(script),
    "MOB7: aucun bouton ne promet une relance que la vue mobile ne peut pas faire"
  );
  check(
    /<a[^>]+href=[^>]*>[^<]*[Rr]elanc/.test(script),
    "MOB7: la relance est un lien vers la sentinelle (navigation, pas action)"
  );
  // Et l'etat sert bien l'adresse de la sentinelle, sans son secret.
  const et = await etatSysteme({
    sentinelleUrl: "http://192.168.1.20:7777/api/etat?s=SECRET",
    fetchFn: async () => ({ ok: true, json: async () => ({ roster: "arrete" }) }),
  });
  check(et.sentinelle_url === "http://192.168.1.20:7777", "MOB7: l'etat porte l'origine de la sentinelle");
  check(
    !JSON.stringify(et).includes("SECRET"),
    "MOB7: le secret de la sentinelle n'est JAMAIS expose a la vue mobile"
  );
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nVUE MOBILE : MOB1-MOB7 = PASS (a sec, consultation seule)"
    : `\nVUE MOBILE : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
