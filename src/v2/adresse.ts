/** Une adresse web, ou null : rien d'autre ne s'ouvre depuis la fenêtre. */
export const adresse = (url: string): URL | null => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
};
