// Types du module de lancement du moteur. Le module lui-meme est en .mjs pour
// rester chargeable par node : commande testable a sec et confrontable a la
// capacite Tauri (voir src/lib/lanceur-moteur.test.mjs).
export declare function contratLanceur(
  hote?: "windows-wsl" | "macos",
  repo?: string
): {
  ENGINE_SCRIPT: string;
  ENGINE_REF: string;
  ENGINE_CMD: string;
  ENGINE_ARGS: string[];
  ENGINE_VALIDATOR: string;
};
export declare const ENGINE_SCRIPT: string;
export declare const ENGINE_REF: string;
export declare const ENGINE_CMD: string;
export declare const ENGINE_ARGS: string[];
export declare const ENGINE_VALIDATOR: string;
