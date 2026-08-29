// Types du module de lancement du moteur WSL. Le module lui-meme est en .mjs
// pour rester chargeable par node : commande testable a sec et confrontable a
// la capacite Tauri (voir src/lib/wsl-wake.test.mjs).
export declare const ENGINE_SCRIPT: string;
export declare const ENGINE_REF: string;
export declare const ENGINE_CMD: string;
export declare const ENGINE_ARGS: string[];
export declare const ENGINE_VALIDATOR: string;
