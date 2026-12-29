// DONNÉES D'EXEMPLE, pour dessiner la fenêtre sans le service (?exemple). Elles
// ne prouvent rien : la jauge est relevée sur un vrai Claude Code (essai du
// 28/12/2026, statut-essai-b.json), les fiches et le terminal sont écrits à la main.

import type { Prise } from "../client";
import type { FicheAgent, Jauge } from "../types";

const JAUGE: Jauge = {
  contexte_pct: 9,
  modele: "Opus 5.6",
  effort: "high",
  quota: { cinq_heures_pct: 0, semaine_pct: 90 },
};

const ilYA = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function fiche(nom: string, plus: Partial<FicheAgent>): FicheAgent {
  return {
    nom,
    type: "travail",
    dossier: "/home/exemple",
    projet: null,
    mission: null,
    parent: null,
    etat: "libre",
    depuis: ilYA(3),
    question: null,
    jauge: JAUGE,
    ...plus,
  };
}

const AGENTS = (): FicheAgent[] => [
  fiche("ridkod-1", { projet: "ridkod", etat: "travaille", depuis: ilYA(12), jauge: { ...JAUGE, contexte_pct: 61 } }),
  fiche("berlioz-1", { projet: "berlioz", etat: "travaille", depuis: ilYA(4), jauge: { ...JAUGE, contexte_pct: 38 } }),
  fiche("jarvis", { type: "principal", depuis: ilYA(26) }),
  fiche("berlioz-1.claudette-1", { type: "equipier", parent: "berlioz-1", projet: "berlioz", depuis: ilYA(8) }),
  fiche("clairiere-2", {
    projet: "clairiere",
    etat: "t-attend",
    depuis: ilYA(41),
    question: "Je fusionne la branche des prépas, ou tu veux la relire avant ?",
  }),
  fiche("sans-projet-3", { depuis: ilYA(95) }),
];

const G = "\x1b[38;5;246m";
const N = "\x1b[0m";
const ecran = (colonnes: number) =>
  [
    `\x1b[48;5;237m❯ on passe à la fiche d'agent, donne-moi ton avis${" ".repeat(Math.max(0, colonnes - 50))}${N}`,
    "",
    "● Je relis les captures de la fiche, puis je te réponds.",
    `  ${G}Read 3 files (ctrl+o to expand)${N}`,
    "",
    "● Mon avis en trois points :",
    "",
    "  1. \x1b[1mGarder l'en-tête\x1b[0m, il dit qui travaille et sur quoi.",
    "  2. \x1b[1mRemplacer la conversation par le terminal\x1b[0m : rien à redessiner, rien à perdre.",
    "  3. \x1b[1mAlléger les réglages\x1b[0m, ils se lisent dans Claude Code.",
    "",
    `${G}✻ Worked for 41s${N}`,
    "",
    `${G}${"─".repeat(colonnes)}${N}`,
    "❯\u00a0",
    `${G}${"─".repeat(colonnes)}${N}`,
    `  \x1b[33m⏵⏵ auto mode on${N} ${G}(shift+tab to cycle)${N}`,
  ].join("\r\n") + "\x1b[2A\r\x1b[2C";

export function priseExemple(): Prise {
  let agents = AGENTS();
  const prise: Prise = { onopen: null, onmessage: null, onclose: null, onerror: null, close() {}, send };
  const dire = (m: unknown) => prise.onmessage?.({ data: JSON.stringify(m) });

  function repondre(method: string, p: Record<string, unknown>): unknown {
    const poser = (nom: unknown, plus: Partial<FicheAgent>) => {
      agents = agents.map((a) => (a.nom === nom ? { ...a, ...plus, depuis: ilYA(0) } : a));
      return agents.find((a) => a.nom === nom);
    };
    switch (method) {
      case "agents.lister":
        return agents;
      case "agent.ouvrir": {
        const neuf = fiche(`sans-projet-${agents.length}`, { depuis: ilYA(0), jauge: null });
        agents = [...agents, neuf];
        return neuf;
      }
      case "agent.eteindre":
        return poser(p.nom, { etat: "eteint" });
      case "agent.rallumer":
        return poser(p.nom, { etat: "libre" });
      case "terminal.attacher":
        return { tampon: ecran(Number(p.colonnes)) };
      case "terminal.frappe":
        dire({ event: "terminal.sortie", params: { nom: p.nom, donnees: p.donnees === "\x7f" ? "\b \b" : p.donnees } });
        return null;
      default:
        return null;
    }
  }
  function send(texte: string) {
    const { id, method, params } = JSON.parse(texte);
    setTimeout(() => dire({ id, ok: true, result: repondre(method, params) }), 60);
  }
  setTimeout(() => prise.onopen?.(), 30);
  return prise;
}
