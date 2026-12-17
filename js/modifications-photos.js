// modifications-photos.js — Nommage des fichiers et préparation des changements de photos.
// N'enregistre rien : prépare la liste de chemins pour le JSON et les fichiers à envoyer ou à supprimer.

import { verifierImageFinale, ErreurImage, EXTENSION_FINALE } from "./images.js";

export const MAX_NOUVELLES = 10; // nouvelles photos par sauvegarde

const TYPES_AVEC_PHOTOS = ["coquillages", "fossiles", "roches", "creatures", "lieux"];

/** Nom du champ du JSON : « photos » pour un lieu, « images » pour un spécimen. */
export const nomChampPhotos = (type) => (type === "lieux" ? "photos" : "images");

/** Chemins de photos d'une fiche existante (liste vide pour une création). */
export function listerPhotosExistantes(objet, type) {
  const brut = objet ? (type === "lieux" ? objet.photos : objet.images) : [];
  return (Array.isArray(brut) ? brut : []).filter((c) => typeof c === "string" && c.trim() !== "");
}

/**
 * Chemins de photos déjà utilisés (en minuscules). Vient du JSON.
 * `fichiersConnus` : liste des fichiers réellement présents dans le dépôt,
 * fournie par le backend (photos retirées d'une fiche comprises).
 */
export function collecterCheminsConnus(base, fichiersConnus = []) {
  const occupes = new Set();
  for (const type of TYPES_AVEC_PHOTOS) {
    for (const objet of base.liste(type)) {
      for (const chemin of listerPhotosExistantes(objet, type)) occupes.add(chemin.toLowerCase());
    }
  }
  for (const chemin of fichiersConnus) occupes.add(String(chemin).toLowerCase());
  return occupes;
}

/**
 * Donne un chemin à chaque nouvelle photo : images/<type>/<cle>_<n>.jpg
 * n commence au-dessus du plus grand numéro connu pour cette clé (fichiers présents ET numéros déjà
 * supprimés, retenus dans « compteurs »), donc un nom connu ou déjà utilisé n'est jamais réattribué.
 * compteurs = { "coquillages/buccin": 3, … } (clé « _compteurs » de collections.json).
 */
export function attribuerChemins({ type, cle, entrees, occupes, compteurs = {} }) {
  const prefixe = `images/${type}/${cle}_`;
  const retenu = compteurs?.[`${type}/${cle}`];
  let dernier = Number.isSafeInteger(retenu) ? retenu : 0;
  for (const chemin of occupes) {
    if (!chemin.startsWith(prefixe)) continue;
    const m = /^(\d+)\.[a-z0-9]+$/.exec(chemin.slice(prefixe.length));
    if (m) dernier = Math.max(dernier, Number(m[1]));
  }
  return entrees.map((entree) => {
    if (entree.genre !== "nouveau") return entree;
    dernier += 1;
    return { ...entree, chemin: `${prefixe}${dernier}.${EXTENSION_FINALE}` };
  });
}

/**
 * Prépare les photos pour la sauvegarde.
 * entrees = état du gestionnaire de photos ; initiales = liste de chemins de départ.
 * - Les photos « association » (déjà présentes dans un lieu) ne produisent AUCUN fichier à envoyer :
 *   leur chemin est simplement ajouté à la liste de la fiche.
 * - Une NOUVELLE photo peut être rattachée à des lieux (entree.lieux) : le fichier n'est envoyé qu'une fois,
 *   et chaque lieu choisi recevra seulement son chemin (voir fusionnerPhotos).
 * - Une photo supprimée « de cette fiche seulement » quitte simplement la liste ; le fichier reste.
 * - Une photo supprimée « de partout » est en plus placée dans `suppressionsFichiers` : le backend effacera
 *   le fichier et retirera son chemin de TOUTES les fiches et de TOUS les lieux.
 * Re-vérifie chaque nouvelle image (≤ 300 Ko, JPEG) : lève une ErreurImage sinon.
 */
export async function preparerPhotos({ base, type, cle, entrees, initiales, fichiersConnus = [], compteurs = {} }) {
  const nouvelles = entrees.filter((e) => e.genre === "nouveau");
  if (nouvelles.length > MAX_NOUVELLES) {
    throw new ErreurImage(`Trop de nouvelles photos (${MAX_NOUVELLES} maximum par sauvegarde).`);
  }
  for (const entree of nouvelles) await verifierImageFinale(entree.blob);

  const occupes = collecterCheminsConnus(base, fichiersConnus);
  const avecChemins = attribuerChemins({ type, cle, entrees, occupes, compteurs });
  const liste = avecChemins.filter((e) => !e.supprime).map((e) => e.chemin);
  const fichiers = avecChemins
    .filter((e) => e.genre === "nouveau")
    .map((e) => ({ chemin: e.chemin, blob: e.blob, tailleOctets: e.blob.size, type: e.blob.type }));

  // Rattachements : lieu → chemins des nouvelles photos qui lui sont aussi destinées.
  const parLieu = new Map();
  for (const entree of avecChemins) {
    if (entree.genre !== "nouveau") continue;
    for (const lieuCle of entree.lieux ?? []) {
      if (!parLieu.has(lieuCle)) parLieu.set(lieuCle, []);
      parLieu.get(lieuCle).push(entree.chemin);
    }
  }
  const rattachements = [...parLieu].map(([lieuCle, chemins]) => ({ lieuCle, chemins }));
  const nomLieu = (lieuCle) => base.obtenir("lieux", lieuCle)?.nom ?? lieuCle;

  const retirees = avecChemins.filter((e) => e.supprime && e.portee !== "partout");
  const supprimeesPartout = avecChemins.filter((e) => e.supprime && e.portee === "partout");
  const suppressionsFichiers = supprimeesPartout.map((e) => e.chemin);
  const associees = avecChemins.filter((e) => e.genre === "association" && !e.supprime);
  const resume = [];
  if (fichiers.length) resume.push(`Photos ajoutées : ${fichiers.map((f) => f.chemin).join(", ")}.`);
  if (rattachements.length) {
    resume.push(
      "Photos rattachées à des lieux (sans copie de fichier) : " +
      rattachements.map((r) => `${nomLieu(r.lieuCle)} ← ${r.chemins.join(", ")}`).join(" ; ") + "."
    );
  }
  if (associees.length) {
    resume.push(`Photos associées depuis des lieux (sans copie de fichier) : ${associees.map((e) => e.chemin).join(", ")}.`);
  }
  if (retirees.length) {
    resume.push(`Photos retirées de la fiche : ${retirees.map((e) => e.chemin).join(", ")} (les fichiers restent dans le dépôt).`);
  }
  if (supprimeesPartout.length) {
    resume.push(`Photos supprimées définitivement (fichier et toutes les associations) : ${suppressionsFichiers.join(", ")}.`);
  }
  if (!fichiers.length && !associees.length && !retirees.length && !supprimeesPartout.length
      && JSON.stringify(liste) !== JSON.stringify(initiales)) {
    resume.push("Ordre des photos modifié.");
  }
  return { champ: nomChampPhotos(type), liste, fichiers, rattachements, suppressionsFichiers, resume };
}

/**
 * Ajoute les changements de photos à la modification préparée par preparerModification().
 * Résultat : la fiche porte la nouvelle liste de chemins ; modification.fichiers contient les images ;
 * modification.suppressionsFichiers contient les photos à supprimer définitivement ;
 * chaque lieu choisi reçoit le chemin des photos rattachées dans sa liste « photos »
 * (opération « modifier » pour un lieu existant, ou ajout à la fiche d'un lieu en cours de création).
 */
export function fusionnerPhotos(modification, { type, cle, prep, base }) {
  let operation = modification.operations.find((o) => o.type === type && o.cle === cle);
  if (!operation) {
    operation = { action: "modifier", type, cle, valeurs: {} };
    modification.operations.push(operation);
  }
  if (operation.action === "creer") operation.fiche[prep.champ] = prep.liste;
  else operation.valeurs[prep.champ] = prep.liste;
  modification.fichiers = prep.fichiers;
  if (prep.suppressionsFichiers?.length) modification.suppressionsFichiers = prep.suppressionsFichiers;
  modification.resume.push(...prep.resume);

  for (const { lieuCle, chemins } of prep.rattachements ?? []) {
    let opLieu = modification.operations.find((o) => o.type === "lieux" && o.cle === lieuCle);
    if (!opLieu) {
      if (!base.obtenir("lieux", lieuCle)) {
        throw new ErreurImage(`Le lieu « ${lieuCle} » est introuvable : impossible d'y rattacher une photo. Décochez-le ou rechargez la page.`);
      }
      opLieu = { action: "modifier", type: "lieux", cle: lieuCle, valeurs: {} };
      modification.operations.push(opLieu);
    }
    const actuelles = opLieu.action === "creer"
      ? (opLieu.fiche.photos ?? [])
      : (opLieu.valeurs.photos ?? listerPhotosExistantes(base.obtenir("lieux", lieuCle), "lieux"));
    const fusionnees = [...new Set([...actuelles, ...chemins])];
    if (opLieu.action === "creer") opLieu.fiche.photos = fusionnees;
    else opLieu.valeurs.photos = fusionnees;
  }
}