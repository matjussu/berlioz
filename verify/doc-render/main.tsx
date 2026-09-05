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

const FIXTURES: Record<string, { asset: AssetEntry; payload: unknown }> = {
  md: {
    asset: { path: "/projet/demo/rapport.md", kind: "md", bytes: MD_RICHE.length, mtime: new Date().toISOString() },
    payload: { mode: "text", kind: "md", size: MD_RICHE.length, text: MD_RICHE },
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
};
if (cas === "md" || cas === "spike") w.__docContent = MD_RICHE;
w.__chatSends = [];
w.__started = [];
w.__calls = [];
(agentHost as unknown as { request: (m: string, p?: unknown) => Promise<unknown> }).request = async (method, params) => {
  if (method === "project.asset.read") {
    if (w.__docContent !== undefined) {
      return w.__docContent === null
        ? { mode: "none", missing: true }
        : { mode: "text", kind: "md", size: w.__docContent.length, text: w.__docContent };
    }
    return f.payload;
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
