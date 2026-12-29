// La coque dit ce qui manque dans l'adresse de la page : du texte, jamais du HTML.
const dit = new URLSearchParams(location.search);
for (const id of ["quoi", "faire"]) {
  if (dit.get(id)) document.getElementById(id).textContent = dit.get(id);
}
