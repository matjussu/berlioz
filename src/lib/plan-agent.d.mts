// Types de la lecture du plan d'un agent. Module en .mjs pour rester
// chargeable par node ET par le navigateur mobile (servi tel quel). Meme
// patron que status-agent.mjs et etat-ordre.mjs.

/**
 * La forme REELLE de ce que le moteur produit, et elle est plus large que ce
 * qu'on aimerait : `total`, `faits` et `etape` sont NULLABLES.
 *
 * La premiere version de cette declaration les disait `number`, et `tsc` l'a
 * refusee en confrontant le type au type reel de `ObservedState["plan"]` -
 * elle declarait ce qu'on souhaitait, pas ce qui existe. C'est le garde
 * `typeof plan.total !== "number"` de `lecturePlan` qui traite ce cas, en le
 * rendant « aucune tache annoncee » : un plan dont on ne sait pas compter les
 * etapes n'est pas un plan qu'on affiche a moitie.
 */
export interface PlanMesure {
  total: number | null;
  faits: number | null;
  en_cours: string | null;
  etape: number | null;
  mesure_a: string | null;
  sous_agent_masque: boolean;
}

/** Ce qu'un ecran a le droit de dire. `illisible` ne dit PAS qu'un plan a existe. */
export interface LecturePlan {
  genre: "plan" | "vide" | "illisible";
  plan: PlanMesure | null;
  phrase: string;
}

export declare function lecturePlan(
  statut: string | null | undefined,
  plan: PlanMesure | null | undefined,
): LecturePlan;
