// Clair ou sombre. Un choix mémorisé gagne toujours ; sans lui, la fenêtre suit le système, et continue de
// le suivre. Un seul mécanisme : la classe `dark` sur <html>, que base.css lit.
import { useEffect, useState } from "react";

export type Mode = "clair" | "sombre";

const CLE = "berlioz.theme";

/** Le choix mémorisé, ou `null` si l'utilisateur n'a jamais tranché ou si le stockage manque. */
function memorise(): Mode | null {
  try {
    const v = localStorage.getItem(CLE);
    return v === "clair" || v === "sombre" ? v : null;
  } catch {
    return null;
  }
}

function systeme(): Mode {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "sombre" : "clair";
  } catch {
    return "clair";
  }
}

/** Ce qui est à l'écran : la classe posée, pas une variable à côté. */
function modeCourant(): Mode {
  return document.documentElement.classList.contains("dark") ? "sombre" : "clair";
}

const abonnes = new Set<(m: Mode) => void>();

function poser(m: Mode): void {
  document.documentElement.classList.toggle("dark", m === "sombre");
  for (const fn of abonnes) fn(m);
}

/** Écrit le choix de l'utilisateur et l'applique. */
export function poserMode(m: Mode): void {
  try {
    localStorage.setItem(CLE, m);
  } catch {
    // Un stockage qui refuse n'empêche pas de basculer pour cette fois.
  }
  poser(m);
}

export function basculerMode(): void {
  poserMode(modeCourant() === "sombre" ? "clair" : "sombre");
}

/** Le mode à l'écran. Il peut changer sans passer par un composant : Alt+T, un autre onglet, le système. */
export function useMode(): Mode {
  const [mode, setMode] = useState<Mode>(modeCourant);
  useEffect(() => {
    abonnes.add(setMode);
    return () => void abonnes.delete(setMode);
  }, []);
  return mode;
}

/** Pose le mode avant le premier rendu, puis suit le système et les autres onglets. */
export function appliquerMode(): void {
  poser(memorise() ?? systeme());
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (memorise() === null) poser(systeme());
  });
  window.addEventListener("storage", (e) => {
    if (e.key === CLE) poser(memorise() ?? systeme());
  });
}

/** Alt+T, en plus du bouton. `code` désigne la touche : sous Alt, `key` peut porter un caractère composé. */
export function installerRaccourciMode(): void {
  window.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code !== "KeyT" && e.key !== "t" && e.key !== "T") return;
    e.preventDefault();
    basculerMode();
  });
}
