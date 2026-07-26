import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { appliquerMode } from "./lib/mode";
import "./index.css";

// Pose le mode AVANT le premier rendu : sinon la fenetre s'ouvrirait en clair
// puis basculerait en sombre sous les yeux de l'utilisateur.
appliquerMode();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
