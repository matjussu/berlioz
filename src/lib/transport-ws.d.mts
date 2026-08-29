// Types du module de decisions transport WS. Module en .mjs pour rester
// chargeable par node (vecteur transport-ws.test.mjs), importe par agentHost.ts.
export declare function doitReconnecter(ouvert: boolean, arretVoulu: boolean): boolean;
export declare function choisirCanalEnvoi(
  aWs: boolean,
  aChild: boolean,
): "ws" | "child" | null;
