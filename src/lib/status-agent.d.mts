// Types du contrat d'etat d'un agent. Le module lui-meme est en .mjs pour
// rester chargeable par node (le producteur/le vecteur) ET par le navigateur
// mobile (servi tel quel). Meme patron que hostReason.mjs / hostReason.d.mts.
//
// L'union litterale ci-dessous est une SECONDE declaration des valeurs (le
// runtime les tient dans status-agent.mjs). Cette dualite est gardee : le
// vecteur (sidecar/test-status-enum.mjs) exige que les litteraux de `AgentState`
// declares ici soient EXACTEMENT les valeurs runtime de STATUS. Une derive
// entre le type et le runtime rougit.

export type AgentState = "starting" | "idle" | "working" | "stopped" | "error";

export declare const STATUS: {
  readonly STARTING: "starting";
  readonly IDLE: "idle";
  readonly WORKING: "working";
  readonly STOPPED: "stopped";
  readonly ERROR: "error";
};

export declare const STATUS_VALUES: readonly AgentState[];

export declare function estStatusConnu(v: unknown): v is AgentState;
