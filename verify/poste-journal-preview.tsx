// PREVIEW ISOLE du panneau PosteJournal (verify-web, Lot 4). Monte le composant
// SEUL avec des fixtures (etat peuple + etat vide via ?etat=vide), sans backend
// ni moteur (JAMAIS le 8790). Sert a la regression visuelle + oracle.
import React from "react";
import ReactDOM from "react-dom/client";
import { PosteJournal } from "../src/components/roster/PosteJournal";
import { appliquerMode } from "../src/lib/mode";
import "../src/index.css";

appliquerMode();

// Fixtures = ce que le MOTEUR emet APRES fusion (Point 4) : une ligne par geste. Le
// lancer (intention+ok au disque) est deja fusionne en UNE ligne ok. Montre les statuts
// ok / echec / en-cours (un geste sans resultat, ambre) + une ligne SYSTEME (fermeture
// de l'onglet Welcome, slug "systeme", pas un agent).
const LIGNES = [
  { ts: "2026-09-07T12:57:01Z", agent: "jarvis", palier: "windows", geste: "fenetres", cible: "", statut: "ok", detail: null },
  { ts: "2026-09-07T12:58:10Z", agent: "jarvis", palier: "windows", geste: "lancer", cible: "notepad.exe", statut: "ok", detail: null },
  { ts: "2026-09-07T12:59:30Z", agent: "jarvis", palier: "windows", geste: "arbre", cible: "hwnd=985268", statut: "ok", detail: null },
  { ts: "2026-09-07T13:00:02Z", agent: "jarvis", palier: "windows", geste: "saisir", cible: "hwnd=985268 (saisie)", statut: "ok", detail: null },
  { ts: "2026-09-07T13:00:40Z", agent: "jarvis", palier: "navigateur", geste: "nav_lire", cible: "instantane", statut: "en-cours", detail: null },
  { ts: "2026-09-07T13:01:00Z", agent: "cm", palier: "web", geste: "web_lire", cible: "https://exemple.test/page-longue-url-tronquee", statut: "echec", detail: "HTTP 500" },
  { ts: "2026-09-07T13:01:20Z", agent: "systeme", palier: "navigateur", geste: "nav_onglet_menage", cible: "onglet Welcome #1 (connect.html, menage systeme du poste)", statut: "ok", detail: null },
];

const vide = new URLSearchParams(location.search).get("etat") === "vide";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <div style={{ position: "relative", width: "100vw", height: "100vh" }} className="bg-rk-bg">
      <PosteJournal lignes={vide ? [] : LIGNES} onClose={() => {}} />
    </div>
  </React.StrictMode>,
);
