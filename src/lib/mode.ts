// MODE CLAIR PAR DEFAUT, SOMBRE EN PREFERENCE.
//
// Decision Matteo du 25/07 : Berlioz est clair par defaut ; le sombre est une
// preference, il inverse Encre et Papier et n'introduit aucune couleur
// nouvelle. L'application etait jusqu'ici sombre EN DUR (`<html class="dark">`),
// ce qui n'est pas une preference mais un choix impose.
//
// La preference lue ici est celle du SYSTEME. Ce n'est pas un pis-aller : la
// regle "tout geste a une porte visible" est respectee, la porte etant le
// reglage d'apparence du poste. La bascule DANS l'application appartient a
// l'ecran "Reglages globaux", qui n'existe pas encore (cf. ANALYSE section 9,
// point 2 : les onglets Accueil / Planning / Projets / Reglages) ; ce lot
// n'ajoute aucun ecran. Tant que cet ecran n'existe pas, une bascule interne
// serait une fonction sans porte.

export function appliquerMode(): () => void {
  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  const poser = () =>
    document.documentElement.classList.toggle("dark", preference.matches);
  poser();
  preference.addEventListener("change", poser);
  return () => preference.removeEventListener("change", poser);
}
