// Les icônes : un trait, un seul style, dessinées ici ; et les logos de marque, tels quels.
// Toujours à côté du mot qu'elles illustrent, donc muettes pour un lecteur d'écran.

import type { ReactNode } from "react";
import type { Trait } from "./dessins";
import { MARQUES, type Marque } from "./marques";

const TRAITS: Record<Trait | "croix" | "lien", ReactNode> = {
  agenda: <><rect x="3.5" y="4.5" width="17" height="16" /><path d="M16 2.5v4M8 2.5v4M3.5 10h17" /></>,
  code: <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />,
  commit: <><circle cx="12" cy="12" r="3.5" /><path d="M2.5 12h6M15.5 12h6" /></>,
  couches: <path d="m12 2.5 9.5 5-9.5 5-9.5-5zM2.5 12.5l9.5 5 9.5-5M2.5 17l9.5 5 9.5-5" />,
  croix: <path d="m5.5 5.5 13 13M18.5 5.5l-13 13" />,
  dossier: <path d="M2.5 5h7l2 3h10v12h-19z" />,
  eclair: <path d="M13 2.5 4 14h7.5l-1 7.5 9-11.5H12z" />,
  envoi: <path d="M12 16.5V3M6.5 8.5 12 3l5.5 5.5M4.5 21h15" />,
  essai: <path d="m8 12 3 3 6-7M3.5 3.5h17v17h-17z" />,
  etiquette: <><path d="M12 2.5H2.5V12l9.5 9.5 9.5-9.5z" /><path d="M7 7h.01" /></>,
  fichier: <><path d="M14 2.5H5.5v19h13V7zM14 2.5V7h4.5" /><path d="M9 13h6M9 17h6" /></>,
  lien: <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.1-3.1a4.5 4.5 0 0 0-6.4-6.4L12 5.6M14 10a4.5 4.5 0 0 0-6.4 0l-3.1 3.1a4.5 4.5 0 0 0 6.4 6.4L12 18.4" />,
  livre: <path d="M5 3.5h14v17H5zM9 3.5v17M12.5 8h3.5M12.5 12h3.5" />,
  mail: <><rect x="2.5" y="4.5" width="19" height="15" /><path d="m3 7 9 6 9-6" /></>,
  micro: <><rect x="9" y="2.5" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V22" /></>,
  personne: <><circle cx="12" cy="8" r="4" /><path d="M4 21.5a8 8 0 0 1 16 0" /></>,
  prise: <path d="M9 2.5v5M15 2.5v5M6.5 7.5h11V12a5.5 5.5 0 0 1-11 0zM12 17.5V22" />,
  relecture: <path d="m4 15 5-11 5 11M6 11h6M14.5 18.5l2.5 2.5 4.5-5" />,
  tableau: <path d="M3.5 4.5h17v15h-17zM3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" />,
};

const estMarque = (nom: string): nom is Marque => nom in MARQUES;

export function Icone({ nom, taille }: { nom: keyof typeof TRAITS | Marque; taille: number }) {
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} aria-hidden="true" focusable="false" className="flex-none" data-icone={nom}>
      {estMarque(nom) ? (
        <path fill={MARQUES[nom].couleur} d={MARQUES[nom].d} />
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" strokeLinejoin="miter">{TRAITS[nom]}</g>
      )}
    </svg>
  );
}
