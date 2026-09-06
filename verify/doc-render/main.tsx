// HARNESS DE RENDU (lot 1a, verify-kit). Monte la VRAIE vue Document avec le
// VRAI CSS de l'app, mais stubbe agentHost.request : aucune connexion moteur,
// aucun port 8790. On verifie ainsi le RENDU (le morceau non couvert par les
// tests unitaires) sur des fixtures : .md riche (+ frontmatter, cache), .txt brut,
// fichier introuvable. ?case=md|txt|missing.
import { createRoot } from "react-dom/client";
import "./harness.css";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { DocumentView } from "@/components/roster/dashboard/DocumentView";
import { Spike } from "./spike";

const MD_RICHE = `---
title: Fixture riche
tags:
  - demo
  - lot1a
---

# Rapport de demonstration

## Section deux

Paragraphe avec **gras**, *italique*, ~~barre~~, \`code inline\` et un [lien](https://example.com).

> Une citation
> sur deux lignes.

- puce a
- puce b
  - sous-puce indentee

1. premier point
2. deuxieme point

- [ ] tache a faire
- [x] tache faite

\`\`\`js
function salut(nom) {
  return "bonjour " + nom;
}
\`\`\`

| Colonne A | Colonne B |
|-----------|-----------|
| valeur 1  | valeur 2  |
| valeur 3  | valeur 4  |

---

Fin du document.

Aller sur [analytics.google.com](https://analytics.google.com) puis **Admin** puis *Gestion des acces* et valider.
`;

const TXT_BRUT = `# Ceci n'est pas un titre
**ceci n'est pas du gras** et | ceci | n'est | pas | un tableau |
- ceci n'est pas une puce, juste un tiret
Ligne finale en texte brut.
`;

// Fixture LONGUE (lot 1d) : un rapport realiste assez haut pour DEBORDER le
// conteneur de diff (viewport desktop 1280x800, ~35 lignes visibles), avec deux
// cibles uniques - PREMIERE_CIBLE bien SOUS le premier ecran (ligne ~47),
// DERNIERE_CIBLE tout en bas - pour prouver que le defilement vise la PREMIERE
// modification dans l'ordre du document, pas la derniere ni le haut. Formatage
// riche (gras, italique, liens) comme les vrais docs (lecon faux-vert-de-fixture
// du 05/09 : la fixture porte ce que le vrai document porte).
const paraLong = (n: number) =>
  `Paragraphe de contexte numero ${n} avec un **terme en gras**, un mot en *italique* et un [lien](https://example.com/${n}) pour tenir la densite d'un vrai rapport.`;
const AVANT_CIBLE = Array.from({ length: 20 }, (_, i) => paraLong(i + 1)).join("\n\n");
const ENTRE_CIBLES = Array.from({ length: 8 }, (_, i) => paraLong(i + 21)).join("\n\n");
const LONG_MD = `# Rapport trimestriel de la plateforme

## Contexte general

${AVANT_CIBLE}

## Point d'attention principal

PREMIERE_CIBLE originale : ce point demande une decision rapide avant la fin du mois.

## Chantiers en cours

${ENTRE_CIBLES}

## Prochaines etapes

DERNIERE_CIBLE originale : action a mener en toute derniere position du document.

Fin du rapport.
`;

const FIXTURES: Record<string, { asset: AssetEntry; payload: unknown }> = {
  md: {
    asset: { path: "/projet/demo/rapport.md", kind: "md", bytes: MD_RICHE.length, mtime: new Date().toISOString() },
    payload: { mode: "text", kind: "md", size: MD_RICHE.length, text: MD_RICHE },
  },
  long: {
    asset: { path: "/projet/demo/rapport-long.md", kind: "md", bytes: LONG_MD.length, mtime: new Date().toISOString() },
    payload: { mode: "text", kind: "md", size: LONG_MD.length, text: LONG_MD },
  },
  txt: {
    asset: { path: "/projet/demo/notes.txt", kind: "txt", bytes: TXT_BRUT.length, mtime: new Date().toISOString() },
    payload: { mode: "text", kind: "txt", size: TXT_BRUT.length, text: TXT_BRUT },
  },
  missing: {
    asset: { path: "/projet/demo/disparu.md", kind: "md", bytes: 0, mtime: new Date().toISOString(), missing: true },
    payload: { mode: "none", missing: true },
  },
};

const cas = new URLSearchParams(location.search).get("case") ?? "md";
const f = FIXTURES[cas] ?? FIXTURES.md;

// Stub moteur : project.asset.read (contenu MUTABLE via window.__docContent, pour
// simuler l'edition d'un agent ou un passage disparu), agent.list, chat.send (enregistre
// l'appel dans window.__chatSends). Aucun bridge, aucun 8790.
const w = window as unknown as {
  __docContent?: string | null;
  __chatSends?: Array<{ agent: string; text: string }>;
  __started?: string[];
  __calls?: Array<{ m: string; agent: string }>;
  __reads?: Array<{ at: number }>;
  __readConc?: number;
  __readConcMax?: number;
  __readDelayMs?: number;
};
if (cas === "md" || cas === "spike") w.__docContent = MD_RICHE;
if (cas === "long") w.__docContent = LONG_MD;
w.__chatSends = [];
w.__started = [];
w.__calls = [];
// __reads : chaque lecture project.asset.read (lot 1d) - compte les polls du diff
// automatique pour falsifier "ne demarre pas sans envoi / s'arrete au 1er diff /
// s'arrete au timeout / aucune requete apres arret".
w.__reads = [];
// __readConc / __readConcMax : concurrence des lectures (falsif chevauchement). Avec
// __readDelayMs (seam), on ralentit chaque lecture pour depasser l'intervalle du poll.
w.__readConc = 0;
w.__readConcMax = 0;
(agentHost as unknown as { request: (m: string, p?: unknown) => Promise<unknown> }).request = async (method, params) => {
  if (method === "project.asset.read") {
    w.__reads!.push({ at: Date.now() });
    w.__readConc = (w.__readConc ?? 0) + 1;
    w.__readConcMax = Math.max(w.__readConcMax ?? 0, w.__readConc);
    const delai = w.__readDelayMs ?? 0;
    if (delai) await new Promise((r) => setTimeout(r, delai));
    const res =
      w.__docContent !== undefined
        ? w.__docContent === null
          ? { mode: "none", missing: true }
          : { mode: "text", kind: "md", size: w.__docContent.length, text: w.__docContent }
        : f.payload;
    w.__readConc -= 1;
    return res;
  }
  if (method === "agent.list") {
    const demarres = w.__started ?? [];
    return [
      { slug: "claudette", name: "Claudette", status: "running" },
      { slug: "vera", name: "Vera", status: "running" },
      { slug: "agenttest", name: "AgentTest", status: demarres.includes("agenttest") ? "running" : "stopped" },
    ];
  }
  if (method === "agent.start") {
    const p = params as { agent: string };
    w.__started!.push(p.agent);
    w.__calls!.push({ m: "agent.start", agent: p.agent });
    return { ok: true };
  }
  if (method === "chat.send") {
    const p = params as { agent: string; text: string };
    w.__chatSends!.push(p);
    w.__calls!.push({ m: "chat.send", agent: p.agent });
    return { ok: true };
  }
  return {};
};

const root = createRoot(document.getElementById("root")!);
if (cas === "spike") {
  // Spike lot 1b : decorations Slate sur l'editeur readOnly reel (pas de fixture moteur).
  root.render(<Spike />);
} else {
  root.render(
    <div className="flex h-screen w-screen">
      <DocumentView projectSlug="demo" asset={f.asset} cheminRelatif="docs/rapport.md" onBack={() => undefined} />
    </div>,
  );
}
