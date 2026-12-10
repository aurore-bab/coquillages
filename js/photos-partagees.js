// photos-partagees.js — Photos partagées entre plusieurs fiches (LECTURE SEULE).
//
// Une photo est un FICHIER, identifié par son chemin (ex. "images/coquillages/buccin_1.jpg").
// Une fiche « utilise » cette photo quand son chemin figure dans sa liste :
//   - champ « images » d'un coquillage, d'une roche, d'un fossile ou d'une créature ;
//   - champ « photos » d'un lieu.
// Plusieurs fiches peuvent donc partager le même fichier, sans aucune copie.
// Ici, on construit seulement un index « chemin → fiches qui l'utilisent » et des légendes.

import { creerElement, urlFiche } from "./utils.js";
import { TYPES_SPECIMENS } from "./relations.js";

/** Nom de chaque catégorie, au singulier. */
export const CATEGORIES = {
  coquillages: "Coquillage",
  fossiles: "Fossile",
  roches: "Roche",
  creatures: "Créature",
  lieux: "Lieu",
};

const nettoyerChemin = (chemin) => (typeof chemin === "string" ? chemin.trim() : "");

/** Chemins de photos d'une fiche (propre, sans entrée vide). */
export function photosDeLaFiche(fiche) {
  const liste = fiche.type === "lieux" ? fiche.photos : fiche.images;
  return (Array.isArray(liste) ? liste : []).map(nettoyerChemin).filter(Boolean);
}

/**
 * Index « chemin → liste des fiches qui utilisent ce fichier » (lieux compris).
 * À construire une fois par page, après le chargement des données.
 */
export function construireIndexPhotos(base) {
  const index = new Map();
  for (const type of [...TYPES_SPECIMENS, "lieux"]) {
    for (const fiche of base.liste(type)) {
      for (const chemin of new Set(photosDeLaFiche(fiche))) {
        if (!index.has(chemin)) index.set(chemin, []);
        index.get(chemin).push(fiche);
      }
    }
  }
  return index;
}

const memeFiche = (a, b) => a.type === b.type && a.cle === b.cle;

/** Les AUTRES fiches qui utilisent ce fichier (la fiche courante est exclue). */
export function autresFichesUtilisant(index, chemin, courante) {
  return (index.get(nettoyerChemin(chemin)) ?? []).filter((fiche) => !memeFiche(fiche, courante));
}

/**
 * Catégorie d'origine d'une photo, déduite du dossier du fichier
 * (images/coquillages/… → "coquillages"). Null si le chemin est inhabituel.
 */
export function categorieOrigine(chemin) {
  const m = /^images\/(coquillages|fossiles|roches|creatures|lieux)\//.exec(nettoyerChemin(chemin));
  return m ? m[1] : null;
}

/** Liste de liens vers des fiches. avecCategorie : ajoute « (coquillage) » après chaque nom. */
function creerListeFiches(fiches, avecCategorie) {
  const conteneur = creerElement("span");
  fiches.forEach((fiche, i) => {
    if (i > 0) conteneur.append(", ");
    conteneur.append(creerElement("a", { texte: fiche.nom, attrs: { href: urlFiche(fiche.type, fiche.cle) } }));
    if (avecCategorie) conteneur.append(` (${CATEGORIES[fiche.type].toLowerCase()})`);
  });
  return conteneur;
}

function creerLigne(...morceaux) {
  return creerElement("p", { classe: "legende-ligne" }, morceaux);
}

/**
 * Légende d'une photo, vue depuis la fiche `courante`.
 * Renvoie un élément HTML, ou null s'il n'y a rien à dire.
 * Les textes passent par textContent et les noms par des liens créés avec creerElement :
 * aucune injection HTML possible.
 */
export function creerLegendePhoto({ index, chemin, courante }) {
  const autres = autresFichesUtilisant(index, chemin, courante);
  const elements = autres.filter((fiche) => fiche.type !== "lieux");
  const lieux = autres.filter((fiche) => fiche.type === "lieux");
  const lignes = [];

  if (courante.type === "lieux") {
    // Vue depuis un lieu : à quels éléments la photo est-elle encore associée ?
    if (elements.length) {
      lignes.push(creerLigne("Photo associée à : ", creerListeFiches(elements, true)));
    } else {
      // Plus aucun élément : on affiche la catégorie d'origine (sauf si le fichier appartient au lieu lui-même).
      const origine = categorieOrigine(chemin);
      if (origine && origine !== "lieux") {
        lignes.push(creerLigne(`Catégorie d'origine : ${CATEGORIES[origine]}`));
      }
    }
    if (lieux.length) {
      lignes.push(creerLigne(lieux.length === 1 ? "Aussi dans le lieu : " : "Aussi dans les lieux : ", creerListeFiches(lieux, false)));
    }
  } else {
    // Vue depuis un élément : où cette photo apparaît-elle aussi ?
    if (lieux.length) {
      lignes.push(creerLigne(lieux.length === 1 ? "Aussi dans le lieu : " : "Aussi dans les lieux : ", creerListeFiches(lieux, false)));
    }
    if (elements.length) {
      lignes.push(creerLigne("Aussi associée à : ", creerListeFiches(elements, true)));
    }
  }

  return lignes.length ? creerElement("div", { classe: "legende-photo" }, lignes) : null;
}