// INSTRUMENT MCP DU PONT - vecteurs A SEC.
//
// Les entrees ne sont pas inventees : ce sont les TRAJECTOIRES REELLEMENT
// MESUREES le 24/07 (sonde probe-pont-instrument.mjs), rejouees telles quelles.
// Un vecteur nourri de donnees plausibles prouverait que le code tient face a
// ce que son auteur imagine ; celui-ci le confronte a ce que la machine fait.
//
// Ce qui est prouve ici :
//   P1  la lecture terminale de init+0ms (1 serveur, aucun pending) ne suffit
//       PAS a conclure - c'est le piege central du lot
//   P2  la trajectoire complete conclut, et sur le bon set
//   P3  le monde ISOLE est reconnu isole, mais seulement apres le plancher
//   P4  aucune forme degeneree : rien a mesurer -> NON MESURE, jamais zero
//   P5  fenetre ecoulee sans stabilite -> NON MESURE motive
//   P6  une session muette -> NON MESURE, jamais une liste vide
//   P7  SENS RASSURANT : sans mesure, "isole" ne peut PAS etre prononce
//   P8  needs-auth compte comme herite, et se distingue quand meme
//   P9  la boucle notifie l'attente (elle doit se VOIR, pas paraitre vide)
//
// Usage : node test-pont-instrument-mcp.mjs

import {
  trancher,
  releverEtat,
  ambiants,
  verdictIsolation,
  signature,
  ETAT,
  BORNES,
} from "./src/mcp/etat-reel.mjs";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

// ---- Les vraies lectures, montage non isole (sonde du 24/07) ----
const BUS = { name: "roster-bus", status: "connected" };
const ambiant = (n, status) => ({ name: `claude.ai S${n}`, status });
const LOT_COMPLET = (statutsConnectes) => [
  BUS,
  ...Array.from({ length: 8 }, (_, i) => ambiant(i, statutsConnectes ? "connected" : "pending")),
  ...Array.from({ length: 6 }, (_, i) => ambiant(100 + i, "needs-auth")),
];
// init+0ms : la liste ne contient QUE roster-bus. Terminale. Fausse.
const LECTURE_1MS = [BUS];
// init+1s a init+2s : 15 serveurs, encore du pending. init+3s : stabilise.
const TRAJECTOIRE_REELLE = [
  { tMs: 0, serveurs: LECTURE_1MS },
  { tMs: 1002, serveurs: [BUS, ...LOT_COMPLET(false).slice(1)] },
  { tMs: 2005, serveurs: [BUS, ...LOT_COMPLET(false).slice(1)] },
  { tMs: 3008, serveurs: LOT_COMPLET(true) },
  { tMs: 4012, serveurs: LOT_COMPLET(true) },
  { tMs: 5018, serveurs: LOT_COMPLET(true) },
  { tMs: 6024, serveurs: LOT_COMPLET(true) },
];

// ---------- P1 : LE PIEGE. La lecture a 1 ms ne conclut pas ----------
{
  const v = trancher([{ tMs: 0, serveurs: LECTURE_1MS }]);
  check(
    v.etat === ETAT.EN_COURS,
    `P1: la lecture de init+0ms (1 serveur, AUCUN pending) reste EN COURS (obtenu ${v.etat})`
  );
  check(v.serveurs === null, "P1: aucun serveur n'est rendu tant qu'on ne conclut pas");

  // Le meme piege, aggrave : la lecture tient meme un QUORUM, tot.
  const quorumTot = [0, 1000, 2000].map((tMs) => ({ tMs, serveurs: LECTURE_1MS }));
  const v2 = trancher(quorumTot);
  check(
    v2.etat === ETAT.EN_COURS,
    "P1: meme repetee 3 fois AVANT le plancher, cette lecture ne conclut pas (le plancher porte)"
  );
}

// ---------- P2 : la trajectoire complete conclut, sur le bon set ----------
{
  const v = trancher(TRAJECTOIRE_REELLE);
  check(v.etat === ETAT.MESURE, `P2: la trajectoire reelle aboutit a MESURE (obtenu ${v.etat})`);
  check(v.serveurs?.length === 15, `P2: 15 serveurs mesures (obtenu ${v.serveurs?.length})`);
  const amb = ambiants(v.serveurs);
  check(amb.tous.length === 14, `P2: 14 ambiants identifies (obtenu ${amb.tous.length})`);
  check(amb.connectes.length === 8, `P2: 8 ambiants CONNECTES (obtenu ${amb.connectes.length})`);
  check(
    v.stabiliseAMs === 3008,
    `P2: la stabilisation est datee du 1er releve de la serie finale (obtenu ${v.stabiliseAMs})`
  );
  const iso = verdictIsolation(v);
  check(iso.isole === false, "P2: SENS RASSURANT - cet agent herite, il n'est PAS declare isole");
}

// ---------- P3 : le monde isole, reconnu - mais pas avant le plancher ----------
{
  const isole = [0, 1000, 2000, 3000, 4000, 5000].map((tMs) => ({ tMs, serveurs: [BUS] }));
  const avant = trancher(isole);
  check(
    avant.etat === ETAT.EN_COURS,
    `P3: a 5 s, le monde isole n'est pas encore AFFIRME (obtenu ${avant.etat})`
  );
  const apres = trancher([...isole, { tMs: 6000, serveurs: [BUS] }]);
  check(apres.etat === ETAT.MESURE, `P3: au plancher, il l'est (obtenu ${apres.etat})`);
  const iso = verdictIsolation(apres);
  check(iso.isole === true, "P3: et il est declare ISOLE (0 ambiant mesure)");
  check(iso.ambiants.tous.length === 0, "P3: aucun ambiant dans la mesure");
}

// ---------- P4 : aucune forme degeneree ----------
{
  const v = trancher([]);
  check(v.etat === ETAT.NON_MESURE, "P4: aucun releve -> NON MESURE (jamais 'zero serveur')");
  check(v.serveurs === null, "P4: et surtout PAS une liste vide qui se lirait 'rien n'herite'");
  const iso = verdictIsolation(v);
  check(
    iso.isole === null,
    "P4: sans mesure, 'isole' n'est ni vrai ni faux - l'absence de mesure n'est pas une innocence"
  );
}

// ---------- P5 : fenetre ecoulee sans stabilite ----------
{
  const instable = [];
  for (let t = 0; t <= BORNES.FENETRE_MS; t += 1000)
    instable.push({ tMs: t, serveurs: [BUS, ambiant(t, "connected")] }); // signature qui bouge a chaque fois
  const v = trancher(instable);
  check(v.etat === ETAT.NON_MESURE, `P5: jamais stabilise dans la fenetre -> NON MESURE (obtenu ${v.etat})`);
  check(/stabilisation/.test(v.raison ?? ""), `P5: la raison est DITE (obtenu: ${v.raison})`);
}

// ---------- P6 : session muette ----------
{
  const v = trancher([{ tMs: 0, erreur: "ProcessTransport is not ready for writing" }]);
  check(v.etat === ETAT.NON_MESURE, "P6: session qui ne repond pas -> NON MESURE");
  check(
    /ProcessTransport/.test(v.raison ?? ""),
    "P6: l'erreur reelle est rapportee, pas remplacee par un zero"
  );
}

// ---------- P7 : un agent ARRETE ne garde pas sa derniere valeur ----------
{
  // Cas Q3 de la conception : etat-qui-survit-a-son-evenement. Le verdict se
  // calcule a partir de la mesure COURANTE ; absente, il ne se souvient de rien.
  const iso = verdictIsolation(null);
  check(iso.isole === null, "P7: agent sans mesure courante -> 'isole' indeterminable");
  check(iso.etat === ETAT.NON_MESURE, "P7: et l'etat est NON MESURE, pas la derniere valeur connue");
}

// ---------- P8 : needs-auth compte, et se distingue ----------
{
  const v = trancher(TRAJECTOIRE_REELLE);
  const amb = ambiants(v.serveurs);
  check(
    amb.aAuthentifier.length === 6,
    `P8: les 6 needs-auth sont nommes a part (obtenu ${amb.aAuthentifier.length})`
  );
  check(
    amb.tous.length === amb.connectes.length + amb.aAuthentifier.length,
    "P8: ils sont COMPTES dans l'heritage (un connecteur present herite, meme non authentifie)"
  );
  const decl = ambiants(v.serveurs, [v.serveurs[1].name]);
  check(
    decl.tous.length === 13,
    "P8: un MCP DECLARE par l'agent n'est pas compte comme ambiant (c'est le sien)"
  );
}

// ---------- P9 : la boucle notifie l'attente, et conclut ----------
{
  // Horloge et attente injectees : le vecteur tourne en quelques ms, pas en 6 s.
  let t = 0;
  const etapes = [];
  const suite = [...TRAJECTOIRE_REELLE];
  const v = await releverEtat({
    lire: async () => suite[Math.min(etapes.length ? t / 1000 : 0, suite.length - 1)]?.serveurs ?? [BUS],
    maintenant: () => t,
    dormir: async (ms) => {
      t += ms;
    },
    surEtape: (etat) => etapes.push(etat.etat),
  });
  check(etapes[0] === ETAT.EN_COURS, "P9: la boucle annonce EN COURS des le premier releve (l'attente se VOIT)");
  check(v.etat === ETAT.MESURE, `P9: puis conclut (obtenu ${v.etat})`);
  check(v.releves >= 7, `P9: elle a bien releve plusieurs fois (obtenu ${v.releves})`);
}

// ---------- P11 : LE VECTEUR DU SENS RASSURANT ----------
// La session dit la verite (14 ambiants), le cliche system/init ment (rien).
// L'instrument doit suivre la SESSION. Sous le levier qui le fait retomber sur
// le cliche, cet agent s'afficherait isole : c'est le defaut d'origine, et ce
// vecteur est ce qui l'empeche de revenir.
{
  let t = 0;
  const v = await releverEtat({
    lire: async () => LOT_COMPLET(true),
    cliche: [BUS], // ce que system/init annoncait 4 fois sur 5 : rien d'ambiant
    maintenant: () => t,
    dormir: async (ms) => {
      t += ms;
    },
  });
  const iso = verdictIsolation(v);
  check(
    iso.isole === false,
    `P11: un agent qui herite 14 connecteurs ne peut PAS s'afficher isole (obtenu isole=${iso.isole})`
  );
  check(
    (iso.ambiants?.connectes.length ?? 0) === 8,
    `P11: et ses 8 ambiants connectes sont rapportes (obtenu ${iso.ambiants?.connectes.length ?? 0})`
  );
}

// ---------- P12 : une liste VIDE n'est pas une mesure ----------
// Trouve par le levier du cliche, qui restait vert en rendant []. Un agent
// Roster a toujours roster-bus : une liste vide ne decrit aucun monde reel,
// elle decrit un instrument aveugle.
{
  const tot = trancher([{ tMs: 0, serveurs: [] }]);
  check(tot.etat === ETAT.EN_COURS, `P12: liste vide tot -> EN COURS (obtenu ${tot.etat})`);
  const tard = trancher([
    { tMs: 0, serveurs: [] },
    { tMs: BORNES.FENETRE_MS, serveurs: [] },
  ]);
  check(tard.etat === ETAT.NON_MESURE, `P12: liste vide jusqu'au bout -> NON MESURE (obtenu ${tard.etat})`);
  check(
    /aveugle/.test(tard.raison ?? ""),
    `P12: la raison nomme l'instrument aveugle, elle ne conclut pas "rien n'herite" (obtenu: ${tard.raison})`
  );
  check(
    verdictIsolation(tard).isole === null,
    "P12: et surtout, un instrument aveugle ne prononce pas 'isole'"
  );
}

// ---------- P13 : UN ECHEC DE LECTURE CASSE LA SERIE ----------
// Cas exact remonte par l'audit du 24/07 : le quorum portait sur les 3
// dernieres lectures EXPLOITABLES, donc une suite ok/ECHEC/ok/ECHEC/ok
// concluait MESURE alors que la session avait echoue deux fois. Le code
// implementait "3 lectures exploitables, eventuellement espacees par des
// pannes" pendant que la conception annoncait "stable sur 3 releves".
{
  const STABLE = [BUS, ambiant(1, "connected")];
  const boiteux = [
    { tMs: 6000, serveurs: STABLE },
    { tMs: 7000, erreur: "ProcessTransport is not ready for writing" },
    { tMs: 8000, serveurs: STABLE },
    { tMs: 9000, erreur: "ProcessTransport is not ready for writing" },
    { tMs: 10000, serveurs: STABLE },
  ];
  const v = trancher(boiteux);
  check(
    v.etat !== ETAT.MESURE,
    `P13: une session qui echoue par intermittence ne fait PAS conclure (obtenu ${v.etat})`
  );
  check(v.echecs === 2, `P13: les echecs sont COMPTES (obtenu ${v.echecs})`);
  check(
    /interrompue par un releve en echec/.test(v.raison ?? ""),
    `P13: et la raison nomme la cause, sans la confondre avec "la liste bouge" (obtenu: ${v.raison})`
  );

  // Meme suite, poussee jusqu'au bout de la fenetre : ca devient un aveu.
  const jusquAuBout = [...boiteux, { tMs: BORNES.FENETRE_MS, erreur: "toujours mort" }];
  check(
    trancher(jusquAuBout).etat === ETAT.NON_MESURE,
    "P13: au bout de la fenetre, une session qui ne repond plus -> NON MESURE"
  );

  // Un echec ANCIEN, suivi d'une serie propre, laisse conclure - mais il est dit.
  const cahote = [
    { tMs: 0, erreur: "boom" },
    { tMs: 6000, serveurs: STABLE },
    { tMs: 7000, serveurs: STABLE },
    { tMs: 8000, serveurs: STABLE },
  ];
  const w = trancher(cahote);
  check(w.etat === ETAT.MESURE, `P13: une serie propre APRES un echec conclut (obtenu ${w.etat})`);
  check(
    w.echecs === 1,
    "P13: et l'echec traverse est rapporte quand meme - une lecture agitee ne se presente pas comme une lecture calme"
  );
  check(
    w.stabiliseAMs === 6000,
    `P13: la serie finale demarre APRES l'echec, il ne s'efface pas (obtenu ${w.stabiliseAMs})`
  );
}

// ---------- P10 : la signature distingue composition ET statuts ----------
{
  check(
    signature([BUS, ambiant(1, "pending")]) !== signature([BUS, ambiant(1, "connected")]),
    "P10: un changement de STATUT change la signature (sinon un pending qui se connecte passerait pour stable)"
  );
  check(
    signature([BUS]) !== signature([BUS, ambiant(1, "connected")]),
    "P10: un serveur qui APPARAIT change la signature (c'est ce qui detecte la liste qui grossit)"
  );
}

console.log(failures === 0 ? "\nTOUS LES VECTEURS PASSENT" : `\n${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
