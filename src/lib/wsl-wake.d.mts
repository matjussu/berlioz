// Types du module de reveil WSL. Le module lui-meme est en .mjs pour rester
// chargeable par node : c'est ce qui rend la commande wake testable a sec et
// confrontable a la capacite Tauri (voir src/lib/wsl-wake.test.mjs).
export declare const WAKE_SCRIPT: string;
export declare const WAKE_REF: string;
export declare const WAKE_CMD: string;
export declare const WAKE_ARGS: string[];
export declare const WAKE_VALIDATOR: string;
