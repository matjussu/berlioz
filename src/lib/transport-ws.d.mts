// Types du module de decisions transport WS. Module en .mjs pour rester
// chargeable par node (vecteur transport-ws.test.mjs), importe par agentHost.ts.
export declare function doitReconnecter(ouvert: boolean, arretVoulu: boolean): boolean;
export declare function choisirCanalEnvoi(
  aWs: boolean,
  aChild: boolean,
): "ws" | "child" | null;
// Hote loopback du pont (Lot 3.2, accord de famille). Source unique app+moteur.
export declare const PONT_LOOPBACK_HOST: string;
export declare function clientAtteintBind(
  clientHost: string,
  bindHost: string | undefined,
): boolean;
