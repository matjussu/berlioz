/** Le dossier personnel se lit « ~ ». */
export const court = (dossier: string) => dossier.replace(/^\/(?:home|Users)\/[^/]+(?=\/|$)/, "~");
