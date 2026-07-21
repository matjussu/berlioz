// Types du module de raison de fermeture. Le module lui-meme est en .mjs
// pour rester chargeable par node : c'est ce qui rend sa logique testable a
// sec, avec la vraie ligne emise par un superviseur bloque (voir
// sidecar/test-verrou-orphelin.mjs).
export declare const RAISON_GENERIQUE: string;
export declare function lireBlocage(
  ligne: string,
): { message: string; pid: number | null } | null;
export declare function raisonFermeture(
  blocage: { message: string; pid: number | null } | null,
): string;
