import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { appliquerMode, installerRaccourciMode } from "./lib/mode";

// LES FONTES SONT LOCALES, ET C'EST UNE CONTRAINTE, PAS UN GOUT.
//
// Berlioz est une application Tauri : elle doit s'ouvrir hors ligne, et sa CSP
// n'a aucune raison d'autoriser fonts.googleapis.com. La maquette V7, elle,
// tire ses deux fontes de Google Fonts - ce qui est bon pour une page de
// demonstration et inacceptable ici. @fontsource emet les .woff2 dans le
// bundle, Vite les sert en assets locaux hashes.
//
// SOUS-ENSEMBLES CHOISIS, PAS PAR DEFAUT :
//   Space Mono porte TOUT le texte, y compris des noms de fichiers et des
//   chemins lus sur le disque, qui peuvent contenir n'importe quoi -> latin ET
//   latin-ext, en 400 et 700, plus l'italique 400 (le rendu Markdown en a
//   besoin, sinon la webview fabrique un oblique).
//   Archivo Black ne porte que le display (logotype, horloge, grands titres),
//   des chaines que nous ecrivons -> latin seul.
//
// Mesure du 2026-09-10 sur node_modules/@fontsource/space-mono/unicode.json :
// le sous-ensemble `latin` couvre U+0000-00FF ET U+0152-0153, donc tous les
// accents francais ET la ligature oe. Le francais seul n'aurait pas eu besoin
// de latin-ext ; ce sont les donnees venues du disque qui l'exigent.
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import "@fontsource/space-mono/latin-400-italic.css";
import "@fontsource/space-mono/latin-ext-400.css";
import "@fontsource/space-mono/latin-ext-700.css";
import "@fontsource/archivo-black/latin-400.css";

import "./index.css";

// Pose le mode AVANT le premier rendu : sinon la fenetre s'ouvrirait en clair
// puis basculerait en sombre sous les yeux de l'utilisateur.
appliquerMode();
// ALT+T. Pose ici, donc vivant sur TOUTES les surfaces - y compris l'ecran
// "moteur injoignable", qui ne rend pas la barre haute et n'aurait donc aucune
// autre facon de changer de theme.
installerRaccourciMode();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
