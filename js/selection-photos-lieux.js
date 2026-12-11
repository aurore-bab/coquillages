// selection-photos-lieux.js — Section « Photos des lieux sélectionnés » du formulaire d'une fiche
// (coquillage, roche, fossile ou créature).
//
// On choisit des photos DÉJÀ présentes dans les lieux cochés. Choisir une photo, ce n'est pas
// la copier : le CHEMIN du fichier est simplement ajouté à la liste de photos de la fiche
// (une « association »). Le fichier reste unique et partagé avec le lieu.
// Rien n'est enregistré avant le clic sur « Sauvegarder ».

import { creerElement } from "./utils.js";
import { photosDeLaFiche } from "./photos-partagees.js";

/** Mêmes règles que le backend : sinon l'association serait refusée à l'enregistrement. */
function cheminAssociable(chemin) {
  return /^images\/(coquillages|fossiles|roches|creatures|lieux)\/[^/]+$/.test(chemin)
    && chemin.length <= 300
    && !chemin.includes("..")
    && !chemin.includes("\\")
    && !chemin.includes(":");
}

function creerVignette(chemin, alt) {
  const cadre = creerElement("div", { classe: "photo-vignette" });
  const img = creerElement("img", { attrs: { src: chemin, alt, loading: "lazy" } });
  img.addEventListener("error", () => {
    cadre.replaceChildren(creerElement("span", { classe: "photo-indispo", texte: "Image indisponible" }));
  });
  cadre.append(img);
  return cadre;
}

let compteurCases = 0;

/**
 * base : toutes les données lues dans le dépôt.
 * photos : le gestionnaire de photos de la fiche (voir gestion-photos.js).
 * fichiersDuDepot : fonction qui renvoie la liste réelle des fichiers d'images du dépôt.
 * Renvoie { element, rafraichir(clesDesLieuxCoches), synchroniser() }.
 */
export function creerSelectionPhotosLieux({ base, photos, fichiersDuDepot }) {
  const dejaDansLaFiche = new Set(photos.initiales);
  const contenu = creerElement("div", { classe: "selection-lieux" });
  const groupe = creerElement("fieldset", { classe: "champ-groupe", attrs: { id: "champ-photos-lieux" } }, [
    creerElement("legend", { texte: "Photos des lieux sélectionnés" }),
    creerElement("p", {
      classe: "champ-aide",
      texte: "Cochez un lieu dans « Lieux associés » pour voir ses photos. Une photo choisie est ajoutée à cette fiche " +
             "sans être copiée : c'est le même fichier, partagé avec le lieu. Rien n'est enregistré avant « Sauvegarder ».",
    }),
    contenu,
  ]);

  let signature = null; // lieux actuellement affichés (pour ne pas tout redessiner à chaque événement)
  let cases = [];       // [{ entree, chemin, item }]
  let fichiersDepot = new Set();

  /** Met les cases en accord avec la liste de photos de la fiche (sans redessiner). */
  function synchroniser() {
    for (const c of cases) {
      const choisie = photos.aAssociation(c.chemin);
      c.entree.checked = choisie;
      c.item.classList.toggle("selection-photo--choisie", choisie);
    }
  }

  function creerItem(lieu, chemin, numero, total) {
    const item = creerElement("li", { classe: "selection-photo" });
    item.append(creerVignette(chemin, `Photo ${numero} sur ${total} du lieu ${lieu.nom}`));

    const statut = (texte) => {
      item.append(creerElement("p", { classe: "note selection-statut", texte }));
      return item;
    };
    if (dejaDansLaFiche.has(chemin)) return statut("Déjà dans cette fiche");
    if (!cheminAssociable(chemin)) return statut("Association impossible : emplacement du fichier non pris en charge");
    if (!fichiersDepot.has(chemin)) return statut("Association impossible : fichier introuvable dans le dépôt");

    const id = `photo-lieu-${++compteurCases}`;
    const entree = creerElement("input", { attrs: { type: "checkbox", id } });
    entree.checked = photos.aAssociation(chemin);
    item.classList.toggle("selection-photo--choisie", entree.checked);
    item.append(creerElement("label", { classe: "case", attrs: { for: id } }, [
      entree,
      creerElement("span", { texte: "Associer à cette fiche" }),
      creerElement("span", { classe: "sr-seulement", texte: ` (photo ${numero} du lieu ${lieu.nom})` }),
    ]));
    cases.push({ entree, chemin, item });

    entree.addEventListener("change", () => {
      if (entree.checked) {
        if (!photos.aAssociation(chemin)) photos.ajouterAssociation(chemin, lieu.nom);
      } else {
        photos.retirerAssociation(chemin);
      }
      synchroniser(); // la même photo peut figurer dans deux lieux : on met tout à jour
    });
    return item;
  }

  function creerBlocLieu(lieu) {
    const bloc = creerElement("div", { classe: "selection-lieu" }, [
      creerElement("h3", { texte: `Lieu : ${lieu.nom}` }),
    ]);
    const chemins = [...new Set(photosDeLaFiche(lieu))];
    if (!chemins.length) {
      bloc.append(creerElement("p", { classe: "note", texte: "Aucune photo n'est enregistrée dans ce lieu." }));
      return bloc;
    }
    const liste = creerElement("ul", { classe: "liste-selection" });
    chemins.forEach((chemin, i) => liste.append(creerItem(lieu, chemin, i + 1, chemins.length)));
    bloc.append(liste);
    return bloc;
  }

  /** À appeler quand la liste des lieux cochés change (clesDesLieux : clés des lieux cochés). */
  function rafraichir(clesDesLieux) {
    const cles = [...new Set(clesDesLieux)].sort();
    const nouvelleSignature = cles.join("|");
    if (nouvelleSignature === signature) return; // rien n'a changé : on ne redessine pas
    signature = nouvelleSignature;
    cases = [];
    fichiersDepot = new Set(fichiersDuDepot());

    if (!cles.length) {
      contenu.replaceChildren(creerElement("p", {
        classe: "message message--vide",
        texte: "Aucun lieu n'est coché : cochez un lieu dans « Lieux associés » pour voir ses photos.",
      }));
      return;
    }
    const lieux = cles.map((cle) => base.obtenir("lieux", cle)).filter(Boolean);
    if (!lieux.length) {
      contenu.replaceChildren(creerElement("p", {
        classe: "message message--vide",
        texte: "Les lieux cochés n'ont pas encore de photos (un nouveau lieu est créé vide).",
      }));
      return;
    }
    contenu.replaceChildren(...lieux.map(creerBlocLieu));
  }

  return { element: groupe, rafraichir, synchroniser };
}   