// Le fuseau du poste et les créneaux du jour, sous l'horloge de l'accueil.

const fuseauDuPoste = (): string | undefined => Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;

/** « Europe/Paris » rend « PARIS » ; un fuseau sans ville (« UTC », « Etc/GMT+3 ») n'en reçoit pas. */
function villeDuFuseau(fuseau: string | undefined): string | null {
  if (!fuseau?.includes("/") || fuseau.startsWith("Etc/")) return null;
  return fuseau.slice(fuseau.lastIndexOf("/") + 1).replace(/_/g, " ").toUpperCase();
}

/** Le décalage de ce fuseau à cet instant : « +2 », « +5:30 », « +0 ». */
function decalageDuFuseau(ms: number, fuseau: string | undefined): string {
  const nom = new Intl.DateTimeFormat("en-US", { timeZone: fuseau, timeZoneName: "shortOffset" })
    .formatToParts(new Date(ms))
    .find((p) => p.type === "timeZoneName")?.value;
  return nom?.match(/^GMT([+-]\d{1,2}(?::\d{2})?)$/)?.[1] ?? "+0";
}

/** « PARIS · UTC+2 » : la ville et le décalage du même fuseau, été comme hiver. */
export function libelleFuseau(ms: number, fuseau = fuseauDuPoste()): string {
  const ville = villeDuFuseau(fuseau);
  return `${ville ? `${ville} · ` : ""}UTC${decalageDuFuseau(ms, fuseau)}`;
}

/** Où en est un créneau à cet instant. Sans fin, il est passé dès qu'il commence ; début illisible, on ne
 *  devine pas. */
export function statutCreneau(
  e: { debut: string | null; fin: string | null; tout_le_jour: boolean },
  ms: number,
): "journee" | "a-venir" | "en-cours" | "passe" | "indetermine" {
  if (e.tout_le_jour) return "journee";
  const debut = Date.parse(e.debut ?? "");
  if (Number.isNaN(debut)) return "indetermine";
  if (ms < debut) return "a-venir";
  return ms < Date.parse(e.fin ?? "") ? "en-cours" : "passe";
}
