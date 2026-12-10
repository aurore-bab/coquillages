// schemas-formulaire.js — Description des champs du formulaire pour chaque type de fiche.
// Pour ajouter un champ plus tard, il suffit d'ajouter une ligne ici.
//
// genre  : "texte" | "texte-long" | "liens" | "relation" | "coordonnees"
// chemin : emplacement de la valeur dans la fiche du JSON,
//          ex. ["caracteristiques", "couleur"] → fiche.caracteristiques.couleur
// cible  : (relations) type des fiches que l'on peut associer
// permetCreation : (relations) autorise à créer une nouvelle fiche cible par son seul nom
// carte  : (coordonnees) affiche une carte cliquable pour choisir le point

const NOM = {
  id: "nom", label: "Nom", genre: "texte", chemin: ["nom"],
  obligatoire: true, aide: "Seul champ obligatoire.",
};

/** Champs communs aux coquillages, fossiles, roches et créatures (+ champs propres au type). */
function champsSpecimen(champsSpecifiques) {
  return [
    NOM,
    { id: "nom_scientifique", label: "Nom scientifique", genre: "texte", chemin: ["caracteristiques", "nom_scientifique"] },
    ...champsSpecifiques,
    { id: "couleur", label: "Couleur", genre: "texte", chemin: ["caracteristiques", "couleur"] },
    { id: "fun_facts", label: "Faits intéressants", genre: "texte-long", chemin: ["caracteristiques", "fun_facts"] },
    { id: "autre", label: "Autres caractéristiques", genre: "texte-long", chemin: ["caracteristiques", "autre"] },
    {
      id: "lieux", label: "Lieux associés", genre: "relation", chemin: ["lieux"], cible: "lieux",
      permetCreation: true,
      aide: "Cochez un ou plusieurs lieux, ou ajoutez-en un nouveau avec son seul nom.",
      vide: "Aucun lieu n'est enregistré pour le moment. Ajoutez-en un ci-dessous.",
    },
    {
      id: "wiki", label: "Liens Wikipédia ou autres sources", genre: "liens", chemin: ["wiki"],
      aide: "Seules les adresses commençant par https:// ou http:// sont acceptées.",
    },
  ];
}

export const SCHEMAS = {
  coquillages: {
    titreCreation: "Nouveau coquillage",
    pageCollection: "coquillages.html",
    champs: champsSpecimen([]),
  },
  fossiles: {
    titreCreation: "Nouveau fossile",
    pageCollection: "fossiles.html",
    champs: champsSpecimen([
      { id: "age", label: "Âge", genre: "texte", chemin: ["age"], aide: "Laissez vide si inconnu." },
    ]),
  },
  roches: {
    titreCreation: "Nouvelle roche",
    pageCollection: "roches.html",
    champs: champsSpecimen([
      { id: "composition", label: "Composition", genre: "texte", chemin: ["composition"], aide: "Laissez vide si inconnue." },
    ]),
  },
  creatures: {
    titreCreation: "Nouvelle créature",
    pageCollection: "creatures.html",
    champs: champsSpecimen([]),
  },
  // Lieu : nom, photos, coordonnées (carte cliquable) et commentaires.
  // Le lien avec les coquillages, roches, fossiles et créatures se gère depuis la fiche de ces éléments.
  lieux: {
    titreCreation: "Nouveau lieu",
    pageCollection: "carte-monde.html",
    champs: [
      NOM,
      {
        id: "coordonnees", label: "Coordonnées géographiques (facultatives)", genre: "coordonnees",
        chemin: ["coordonnees"], carte: true,
        aide: "Cliquez sur la carte pour placer le point : la latitude et la longitude se remplissent toutes seules. " +
              "Cliquez ailleurs pour le déplacer. Vous pouvez aussi saisir les valeurs à la main (degrés décimaux, ex. 12.345). " +
              "Laissez vide si vous ne les connaissez pas. Ces coordonnées seront publiques.",
      },
      { id: "commentaires", label: "Commentaires et anecdotes", genre: "texte-long", chemin: ["commentaires"] },
    ],
  },
};