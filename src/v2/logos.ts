// Le dessin d'un lien, reconnu à son adresse. Les liens, eux, viennent des réglages du service.

import { adresse } from "./adresse.ts";

/** Des services publics, connus de tous : aucune adresse personnelle n'a sa place ici. */
const LOGOS: [RegExp, string][] = [
  [/^github\.com$/, "github"],
  [/^vercel\.com$/, "vercel"],
  [/^claude\.ai$/, "claude"],
  [/^drive\.google\.com$/, "googledrive"],
  [/^web\.whatsapp\.com$/, "whatsapp"],
  [/^web\.telegram\.org$/, "telegram"],
  [/^moodle\./, "moodle"],
];

export const logoDe = (url: string): string | undefined => {
  const hote = adresse(url)?.host;
  return hote ? LOGOS.find(([forme]) => forme.test(hote))?.[1] : undefined;
};
