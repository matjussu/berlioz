// LE MODE COURANT, tel qu'il est A L'ECRAN.
//
// La source de verite est la classe `dark` sur <html>, pas une copie React :
// le mode peut changer sans passer par un composant (Alt+T, un autre onglet,
// la preference du systeme au premier chargement). Ce hook ECOUTE, il ne
// decide pas - un second etat qui deciderait aussi finirait par diverger de la
// classe reellement posee, et c'est la classe qui peint.

import { useEffect, useState } from "react";
import { modeCourant, souscrireMode, type Mode } from "@/lib/mode";

export function useMode(): Mode {
  const [mode, setMode] = useState<Mode>(() => modeCourant());
  useEffect(() => souscrireMode(setMode), []);
  return mode;
}
