import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Fontes locales, mêmes sous-ensembles que src/main.tsx (raisons là-bas).
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import "@fontsource/space-mono/latin-400-italic.css";
import "@fontsource/space-mono/latin-ext-400.css";
import "@fontsource/space-mono/latin-ext-700.css";
import "@fontsource/archivo-black/latin-400.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "../index.css";
import "./v2.css";
import { appliquerMode, installerRaccourciMode } from "@/lib/mode";
import { Fenetre } from "./Fenetre";
import type { Prise } from "./client";

appliquerMode();
installerRaccourciMode();

// ?exemple : des données enregistrées, pour dessiner. Jamais dans une version livrée.
let prise: ((adresse: string) => Prise) | undefined;
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("exemple")) {
  prise = (await import("./exemple/service")).priseExemple;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Fenetre prise={prise} />
  </StrictMode>,
);
