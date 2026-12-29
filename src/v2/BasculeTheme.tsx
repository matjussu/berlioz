// Le bouton du mode clair ou sombre, au dessin de l'app actuelle. Il dit le mode où il mène.

import { useMode } from "@/hooks/useMode";
import { basculerMode } from "@/lib/mode";

export function BasculeTheme() {
  const mode = useMode();
  const sombre = mode === "sombre";
  return (
    <button
      type="button"
      onClick={() => basculerMode()}
      data-action="basculer-theme"
      data-mode={mode}
      aria-pressed={sombre}
      aria-label="Dark mode"
      title={`Switch to ${sombre ? "light" : "dark"} mode - Alt+T`}
      className="group flex flex-none items-center gap-2.5 self-stretch border-l border-rk-rule px-4 text-[10px] font-bold tracking-[0.14em] uppercase text-rk-text transition-colors duration-100 hover:bg-rk-act hover:text-rk-act-fg"
    >
      <span aria-hidden className="block size-[10px] flex-none bg-rk-text transition-colors duration-100 group-hover:bg-rk-act-fg" />
      <span className="hidden min-[1200px]:inline">{sombre ? "Light" : "Dark"}</span>
    </button>
  );
}
