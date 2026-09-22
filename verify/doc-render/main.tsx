// HARNESS DE RENDU (lot 1a, verify-kit). Monte la VRAIE vue Document avec le
// VRAI CSS de l'app, mais stubbe agentHost.request : aucune connexion moteur,
// aucun port 8790. On verifie ainsi le RENDU (le morceau non couvert par les
// tests unitaires) sur des fixtures : .md riche (+ frontmatter, cache), .txt brut,
// fichier introuvable. ?case=md|txt|missing.
import { createRoot } from "react-dom/client";
import { MarkdownPlugin } from "@platejs/markdown";
import "./harness.css";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { DocumentView } from "@/components/roster/dashboard/DocumentView";
import { AgentSetup } from "@/components/roster/AgentSetup";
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

// Fixture EDITION (lot 2b) : frontmatter + contenu riche PROPRE (titres, marques,
// lien, liste, tableau) SANS fence-in-list -> editable. Le frontmatter sert a prouver
// la recopie octet pour octet a la sauvegarde. La fixture porte ce que les vrais docs
// portent (lecon faux-vert-de-fixture 05/09).
const EDITION_FM = `---
title: Document editable
tags:
  - lot2b
---
`;
const EDITION_MD = `${EDITION_FM}
# Titre du document

Un paragraphe avec **gras**, *italique*, du \`code\` et un [lien](https://example.com).

- puce un
- puce deux

1. premier
2. deuxieme

| A | B |
|---|---|
| 1 | 2 |
`;

// Fixture FENCE-IN-LIST (lot 2b) : un bloc de code fence IMBRIQUE dans un item de
// liste -> le round-trip PERD son contenu (mesure S1). Doit ouvrir en LECTURE SEULE.
const FENCE_MD = `# Rapport avec exemple

1. Etape avec un exemple de code :
   \`\`\`
   CONTENU_QUE_PLATE_PERD
   deuxieme ligne du fence
   \`\`\`
2. Etape suivante
`;

const FIXTURES: Record<string, { asset: AssetEntry; payload: unknown }> = {
  edition: {
    asset: { path: "/projet/demo/editable.md", kind: "md", bytes: EDITION_MD.length, mtime: new Date().toISOString() },
    payload: { mode: "text", kind: "md", size: EDITION_MD.length, text: EDITION_MD },
  },
  fence: {
    asset: { path: "/projet/demo/avec-fence.md", kind: "md", bytes: FENCE_MD.length, mtime: new Date().toISOString() },
    payload: { mode: "text", kind: "md", size: FENCE_MD.length, text: FENCE_MD },
  },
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
  // Lot 2b : ecritures enregistrees (falsif "write appele avec bon baseHash + texte"),
  // dernier hash rendu par read (baseHash attendu), seam de conflit au prochain write.
  __writes?: Array<{ path: string; text: string; baseHash: string }>;
  __lastReadHash?: string;
  __conflictNext?: boolean;
  // Lot 2c : appels project.asset.watch (on:true/false), seam d'echec du watch,
  // injecteur d'evenements project.asset.changed.
  __watchCalls?: Array<{ on: boolean }>;
  __watchFails?: boolean;
  __writeDelayMs?: number;
  __emitAssetChanged?: (params: { slug: string; path: string; hash: string | null; origine: string }) => void;
  // Redesign Nouvel agent (p3) : injecter le brouillon transient de l'intendant
  // pour atteindre la phase de relecture sans moteur (zero quota), et observer
  // ce que l'ecran envoie a la creation.
  __emitBrouillon?: (params: {
    operation: string;
    slug: string;
    nom: string;
    role: string;
    claude_md: string;
    recommandations: unknown[];
    conseils: unknown[];
  }) => void;
  __created?: unknown;
  __done?: string;
  __cancelled?: boolean;
};
if (cas === "md" || cas === "spike") w.__docContent = MD_RICHE;
if (cas === "long") w.__docContent = LONG_MD;
if (cas === "edition") w.__docContent = EDITION_MD;
if (cas === "fence") w.__docContent = FENCE_MD;
w.__writes = [];
w.__watchCalls = [];
// Seam d'echec du watch (lot 2c) : ?watchfail=1 -> le verbe watch rend ok:false ->
// surveillance indisponible. Pose AVANT le montage (l'effet watch tourne au mount).
if (new URLSearchParams(location.search).get("watchfail")) w.__watchFails = true;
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
    const contenu = w.__docContent;
    let res: unknown;
    if (contenu !== undefined) {
      if (contenu === null) {
        res = { mode: "none", missing: true };
      } else {
        // hash STUB deterministe (le vrai est sha256 cote moteur ; ici il suffit qu'il
        // soit stable et memorise pour la falsif "write appele avec le bon baseHash").
        const hash = "H-" + contenu.length + "-" + (contenu.charCodeAt(0) || 0);
        w.__lastReadHash = hash;
        res = { mode: "text", kind: "md", size: contenu.length, text: contenu, hash };
      }
    } else {
      res = f.payload;
    }
    w.__readConc -= 1;
    return res;
  }
  if (method === "project.asset.write") {
    // Stub d'ecriture (aucun disque, aucun 8790) : enregistre l'appel, et selon le
    // seam de conflit rend un conflit OU applique l'ecriture a __docContent.
    const p = params as { path: string; text: string; baseHash: string };
    const d = w.__writeDelayMs ?? 0;
    if (d) await new Promise((r) => setTimeout(r, d)); // seam : garder le write EN VOL (falsif in-flight)
    w.__writes!.push({ path: p.path, text: p.text, baseHash: p.baseHash });
    if (w.__conflictNext) {
      w.__conflictNext = false;
      return { ok: false, conflict: true, current: w.__docContent ?? "", hash: "DISQUE-" + Date.now() };
    }
    w.__docContent = p.text; // le "disque" devient le texte ecrit
    return { ok: true, hash: "H-" + p.text.length + "-" + (p.text.charCodeAt(0) || 0) };
  }
  if (method === "project.asset.watch") {
    const p = params as { on: boolean };
    w.__watchCalls!.push({ on: p.on });
    return w.__watchFails ? { ok: false } : { ok: true, armed: !!p.on };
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
  // --- Redesign Nouvel agent (p3). Stubs deterministes, aucun moteur. ---
  if (method === "models.list") {
    // Meme contrat que models.list du SDK (mesure), deux modeles dedoublonnes.
    return {
      mesure: true,
      modeles: [
        { id: "claude-opus-4-8", alias: "opus", display_name: "Opus 4.8", description: null },
        { id: "claude-sonnet-4-5", alias: "sonnet", display_name: "Sonnet 4.5", description: null },
      ],
    };
  }
  if (method === "agent.brouiller") {
    // Rend la main tout de suite : le brouillon arrive par l'evenement transient
    // intendance.brouillon, injecte par le test via window.__emitBrouillon.
    const p = params as { slug: string };
    w.__calls!.push({ m: "agent.brouiller", agent: p.slug });
    return {};
  }
  if (method === "agent.create") {
    // On memorise ce que l'ecran envoie a la creation (falsif : CLAUDE.md relu +
    // outils coches), et on laisse onDone se declencher.
    w.__created = params;
    return { ok: true };
  }
  if (method === "import.scan") {
    // Inventaire realiste : ce qui SERA repris et ce qui ne le sera PAS, pour que
    // l'ecran d'import rende ses deux listes (oracle vision).
    return {
      inventory: {
        root: (params as { source: string }).source,
        is_claude_setup: true,
        skills: ["revue", "deploiement"],
        agents: ["testeur"],
        commands: ["build"],
        mcp: { context7: {} },
        unsupported: ["permissions (.claude/settings.json) : refus de securite"],
        ignored: ["hooks/ : non repris"],
        claude_md: {},
      },
      report: "Rapport de scan (stub harness).\nCLAUDE.md detecte, 2 skills, 1 sous-agent, 1 commande.",
    };
  }
  if (method === "import.setup") {
    return { imported: true };
  }
  return {};
};

// Lot 2c : capturer les handlers agentHost.onEvent pour pouvoir INJECTER des
// evenements project.asset.changed dans les tests (aucun moteur, aucun 8790).
const evHandlers: Array<(m: unknown) => void> = [];
const origOnEvent = agentHost.onEvent.bind(agentHost);
(agentHost as unknown as { onEvent: (fn: (m: unknown) => void) => () => void }).onEvent = (fn) => {
  evHandlers.push(fn);
  return origOnEvent(fn as never);
};
w.__emitAssetChanged = (p) => evHandlers.forEach((h) => h({ event: "project.asset.changed", params: p }));
// p3 : injecter le brouillon transient (l'ecran de creation ecoute cet event en
// phase generation et bascule alors en relecture). Aucun moteur, aucun 8790.
w.__emitBrouillon = (p) => evHandlers.forEach((h) => h({ event: "intendance.brouillon", params: p }));

// Helper de test (lot 2b) : injecter du markdown dans l'editeur d'edition pour
// eprouver la garde de fidelite (ex. faire apparaitre un fence-in-list qui perd du
// contenu). Disponible une fois qu'on est passe en mode Edition (__docEditorEdition pose).
(window as unknown as { __setEditionMarkdown?: (md: string) => void }).__setEditionMarkdown = (md) => {
  const ed = (window as unknown as { __docEditorEdition?: { tf: { reset: () => void; setValue: (v: unknown) => void }; getApi: (p: unknown) => { markdown: { deserialize: (m: string) => unknown } } } }).__docEditorEdition;
  if (ed) {
    ed.tf.reset();
    ed.tf.setValue(ed.getApi(MarkdownPlugin).markdown.deserialize(md));
  }
};

const root = createRoot(document.getElementById("root")!);
if (cas === "spike") {
  // Spike lot 1b : decorations Slate sur l'editeur readOnly reel (pas de fixture moteur).
  root.render(<Spike />);
} else if (cas.startsWith("agent")) {
  // Redesign Nouvel agent (p3) : la VRAIE AgentSetup dans le MEME cadre modal que
  // RosterWindow (voile + panneau + p-6), pour que la capture reflete ce que
  // l'utilisateur voit. ?case=agent-decrire (creer) ou ?case=agent-import.
  const depart = cas === "agent-import" ? "importer" : "creer";
  root.render(
    <div className="flex min-h-screen w-screen items-center justify-center bg-rk-voile p-8">
      <div className="rk-scale-in border border-rk-rule bg-rk-panel p-6">
        <AgentSetup
          depart={depart}
          onDone={(s) => {
            w.__done = s;
          }}
          onCancel={() => {
            w.__cancelled = true;
          }}
        />
      </div>
    </div>,
  );
} else {
  root.render(
    <div className="flex h-screen w-screen">
      <DocumentView projectSlug="demo" asset={f.asset} cheminRelatif="docs/rapport.md" onBack={() => undefined} />
    </div>,
  );
  // Lot 2c : demonter a la demande pour observer le cleanup (watch on:false) - la
  // navigation de page ne declenche PAS les cleanups React, root.unmount() SI.
  (window as unknown as { __unmount?: () => void }).__unmount = () => root.unmount();
}
