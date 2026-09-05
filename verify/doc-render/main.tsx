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

// Stub moteur : injecte la reponse project.asset.read, sans bridge ni 8790.
(agentHost as unknown as { request: (m: string, p?: unknown) => Promise<unknown> }).request = async (method) => {
  if (method === "project.asset.read") return f.payload;
  return {};
};

const root = createRoot(document.getElementById("root")!);
if (cas === "spike") {
  // Spike lot 1b : decorations Slate sur l'editeur readOnly reel (pas de fixture moteur).
  root.render(<Spike />);
} else {
  root.render(
    <div className="flex h-screen w-screen">
      <DocumentView projectSlug="demo" asset={f.asset} onBack={() => undefined} />
    </div>,
  );
}
