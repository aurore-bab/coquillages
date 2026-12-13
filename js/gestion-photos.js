// gestion-photos.js — Section « Photographies » du formulaire (interface seulement).
//
// Chaque photo est une « entrée » :
//   { id, genre: "existant", chemin, supprime, portee }  photo déjà dans le JSON ; si supprime : portee = "fiche"
//                                                         (retirée de cette fiche seulement) ou "partout" (suppression définitive)
//   { id, genre: "nouveau", blob, url, original, lieux } photo temporaire (navigateur uniquement) ;
//                                                        lieux = clés des lieux auxquels elle sera AUSSI rattachée
//   { id, genre: "association", chemin, depuis }         photo déjà présente dans un LIEU, reliée à cette fiche
//                                                        (le fichier n'est pas copié)
// Rien n'est envoyé nulle part ici. Le fichier original est gardé en mémoire
// pour pouvoir « refaire le recadrage ».

import { creerElement } from "./utils.js";
import { recadrerPhoto } from "./recadrage.js";
import { ErreurImage, formaterTaille } from "./images.js";
import { MAX_NOUVELLES, listerPhotosExistantes } from "./modifications-photos.js";
import { demanderSuppressionPhoto } from "./confirmation-suppression.js";

/**
 * `objet` = fiche modifiée, ou null pour une création.
 * `fichesUtilisant(chemin)` = les AUTRES fiches et lieux qui utilisent cette photo (pour la fenêtre de confirmation).
 */
export function creerGestionPhotos({ type, objet, fichesUtilisant = () => [] }) {
  const peutRattacher = type !== "lieux"; // une fiche lieu n'a pas de rattachement à d'autres lieux
  const initiales = listerPhotosExistantes(objet, type);
  let compteur = 0;
  const nouvelId = () => `p${++compteur}`;
  const entrees = initiales.map((chemin) => ({ id: nouvelId(), genre: "existant", chemin, supprime: false }));
  const boutonsAjout = [];

  // Lieux auxquels on peut rattacher une nouvelle photo : les lieux cochés dans la fiche.
  let lieuxDispo = [];      // [{ cle, nom }]
  let signatureLieux = "";  // pour ne rien redessiner quand la liste est identique

  const liste = creerElement("ul", { classe: "liste-photos" });
  const vide = creerElement("p", { classe: "message message--vide", texte: "Aucune photo pour le moment." });
  const messageAjout = creerElement("div", { attrs: { "aria-live": "polite" } });
  const annonce = creerElement("p", { classe: "sr-seulement", attrs: { "aria-live": "polite" } });

  const signalerChangement = () => groupe.dispatchEvent(new Event("input", { bubbles: true }));
  const annoncer = (texte) => { annonce.textContent = texte; };
  const nouvelles = () => entrees.filter((e) => e.genre === "nouveau");

  function afficherErreur(erreur, defaut) {
    console.error(erreur);
    const texte = erreur instanceof ErreurImage ? erreur.message : defaut;
    messageAjout.replaceChildren(creerElement("p", { classe: "message message--erreur", texte, attrs: { role: "alert" } }));
  }

  // ---------- Ajout ----------
  function creerSelecteur(texte, camera, principal) {
    // accept="image/*" : sur téléphone, galerie, fichiers et appareil photo sont proposés.
    const attrs = { type: "file", accept: "image/*", hidden: "", tabindex: "-1" };
    if (camera) attrs.capture = "environment";
    const entree = creerElement("input", { attrs });
    const bouton = creerElement("button", {
      classe: principal ? "bouton bouton-principal" : "bouton", texte, attrs: { type: "button" },
    });
    bouton.addEventListener("click", () => entree.click());
    entree.addEventListener("change", () => {
      const fichier = entree.files?.[0];
      entree.value = ""; // permet de rechoisir la même photo
      if (fichier) ajouterPhoto(fichier);
    });
    boutonsAjout.push(bouton);
    return [bouton, entree];
  }

  async function ajouterPhoto(fichier) {
    messageAjout.replaceChildren();
    if (nouvelles().length >= MAX_NOUVELLES) {
      afficherErreur(null, `${MAX_NOUVELLES} nouvelles photos maximum par sauvegarde.`);
      return;
    }
    try {
      const resultat = await recadrerPhoto(fichier);
      if (!resultat) return; // annulé
      const entree = {
        id: nouvelId(), genre: "nouveau", original: fichier,
        blob: resultat.blob, url: URL.createObjectURL(resultat.blob),
        largeur: resultat.largeur, hauteur: resultat.hauteur,
        lieux: [], // aucun lieu par défaut : la photo n'est liée qu'à la fiche
      };
      entrees.push(entree);
      rendre(entree.id);
      annoncer(`Photo ajoutée, position ${entrees.length} sur ${entrees.length}. Elle n'est pas encore enregistrée.`);
      signalerChangement();
    } catch (erreur) {
      afficherErreur(erreur, "La photo n'a pas pu être ajoutée. Réessayez.");
    }
  }

  // ---------- Lieux disponibles pour le rattachement ----------
  /**
   * Met à jour la liste des lieux auxquels on peut rattacher une nouvelle photo
   * (les lieux cochés dans le formulaire). Sans effet si la liste est identique.
   * Un lieu qui n'est plus disponible est retiré du rattachement des photos qui le choisissaient.
   */
  function definirLieuxDisponibles(lieux) {
    if (!peutRattacher) return;
    const propres = (Array.isArray(lieux) ? lieux : []).filter((l) => l && l.cle);
    const signature = propres.map((l) => `${l.cle}=${l.nom}`).sort().join("|");
    if (signature === signatureLieux) return;
    signatureLieux = signature;
    lieuxDispo = propres;

    const cles = new Set(propres.map((l) => l.cle));
    let retire = false;
    for (const entree of nouvelles()) {
      const avant = entree.lieux.length;
      entree.lieux = entree.lieux.filter((cle) => cles.has(cle));
      if (entree.lieux.length !== avant) retire = true;
    }
    if (retire) annoncer("Un lieu décoché a été retiré du rattachement de certaines photos.");
    rendre();
  }

  const nomDuLieu = (cle) => lieuxDispo.find((l) => l.cle === cle)?.nom ?? cle;

  function texteRattachement(entree) {
    return entree.lieux.length
      ? `Cette photo sera aussi rattachée à : ${entree.lieux.map(nomDuLieu).join(", ")} (le fichier n'est pas copié).`
      : "Cette photo sera liée à cette fiche seulement.";
  }

  /** Bloc « Associer aussi cette photo à un lieu » d'une nouvelle photo. */
  function creerChoixLieux(entree, numero) {
    if (!lieuxDispo.length) {
      return creerElement("p", {
        classe: "note photo-lieux-aide",
        texte: "Cette photo sera liée à cette fiche seulement. Pour la rattacher aussi à un lieu, " +
               "cochez d'abord ce lieu dans « Lieux associés ».",
      });
    }
    const etat = creerElement("p", { classe: "note photo-lieux-etat", texte: texteRattachement(entree) });
    const cases = creerElement("ul", { classe: "liste-cases" });
    lieuxDispo.forEach((lieu, i) => {
      const idCase = `${entree.id}-lieu-${i}`;
      const coche = creerElement("input", { attrs: { type: "checkbox", id: idCase, value: lieu.cle } });
      coche.checked = entree.lieux.includes(lieu.cle);
      coche.addEventListener("change", () => {
        if (coche.checked) {
          if (!entree.lieux.includes(lieu.cle)) entree.lieux.push(lieu.cle);
        } else {
          entree.lieux = entree.lieux.filter((cle) => cle !== lieu.cle);
        }
        etat.textContent = texteRattachement(entree);
        annoncer(coche.checked
          ? `Photo ${numero} rattachée au lieu ${lieu.nom}.`
          : `Photo ${numero} détachée du lieu ${lieu.nom}.`);
        signalerChangement();
      });
      cases.append(creerElement("li", {}, [
        creerElement("label", { classe: "case", attrs: { for: idCase } }, [
          coche,
          creerElement("span", { texte: lieu.nom }),
          creerElement("span", { classe: "sr-seulement", texte: ` (rattacher la photo ${numero})` }),
        ]),
      ]));
    });
    return creerElement("fieldset", { classe: "photo-lieux" }, [
      creerElement("legend", { texte: "Associer aussi cette photo à un lieu (facultatif)" }),
      cases,
      etat,
    ]);
  }

  // ---------- Associations avec des photos de lieux (section « Photos des lieux sélectionnés ») ----------
  /** Relie à cette fiche une photo déjà présente dans un lieu. Renvoie false si elle figure déjà dans la liste. */
  function ajouterAssociation(chemin, nomLieu) {
    if (entrees.some((e) => e.chemin === chemin)) return false;
    entrees.push({ id: nouvelId(), genre: "association", chemin, depuis: nomLieu });
    rendre();
    annoncer(`Photo du lieu ${nomLieu} associée à cette fiche, position ${entrees.length} sur ${entrees.length}. Association non enregistrée.`);
    signalerChangement();
    return true;
  }

  function retirerAssociation(chemin) {
    const entree = entrees.find((e) => e.genre === "association" && e.chemin === chemin);
    if (!entree) return false;
    entrees.splice(entrees.indexOf(entree), 1);
    rendre();
    annoncer("Association annulée.");
    signalerChangement();
    return true;
  }

  const aAssociation = (chemin) => entrees.some((e) => e.genre === "association" && e.chemin === chemin);

  // ---------- Actions sur une photo ----------
  function deplacer(id, sens) {
    const i = entrees.findIndex((e) => e.id === id);
    const j = i + sens;
    if (i < 0 || j < 0 || j >= entrees.length) return;
    [entrees[i], entrees[j]] = [entrees[j], entrees[i]];
    rendre(id, sens < 0 ? "monter" : "descendre");
    annoncer(`Photo déplacée en position ${j + 1} sur ${entrees.length}.`);
    signalerChangement();
  }

  async function supprimerOuRestaurer(id) {
    const entree = entrees.find((e) => e.id === id);
    if (!entree) return;

    if (entree.genre === "nouveau") {
      // Nouvelle photo : abandonnée tout de suite (elle n'a jamais été enregistrée).
      URL.revokeObjectURL(entree.url);
      entrees.splice(entrees.indexOf(entree), 1);
      rendre();
      boutonsAjout[0]?.focus();
      annoncer("Nouvelle photo supprimée.");
    } else if (entree.genre === "association") {
      // Association non enregistrée : annulée tout de suite (le fichier du lieu n'est pas concerné).
      entrees.splice(entrees.indexOf(entree), 1);
      rendre();
      boutonsAjout[0]?.focus();
      annoncer("Association annulée : la photo n'est plus sélectionnée pour cette fiche.");
    } else if (entree.supprime) {
      // Suppression en attente : on la rétablit (aucune confirmation nécessaire pour annuler).
      entree.supprime = false;
      delete entree.portee;
      rendre(id, "supprimer");
      annoncer("Suppression annulée.");
    } else {
      // Photo enregistrée : fenêtre de confirmation, puis suppression EN ATTENTE jusqu'à « Sauvegarder ».
      const choix = await demanderSuppressionPhoto({ chemin: entree.chemin, fiche: objet, autres: fichesUtilisant(entree.chemin) });
      if (!choix || !entrees.includes(entree)) return; // annulé : rien ne change
      entree.supprime = true;
      entree.portee = choix; // "fiche" ou "partout"
      rendre(id, "supprimer");
      annoncer(choix === "partout"
        ? "Suppression définitive en attente : le fichier sera effacé de partout à l'enregistrement."
        : "Retrait de cette fiche en attente : le fichier sera conservé.");
    }
    signalerChangement();
  }

  async function refaireRecadrage(id) {
    const entree = entrees.find((e) => e.id === id);
    if (!entree || entree.genre !== "nouveau") return;
    messageAjout.replaceChildren();
    try {
      const resultat = await recadrerPhoto(entree.original);
      if (!resultat || !entrees.includes(entree)) return;
      URL.revokeObjectURL(entree.url);
      Object.assign(entree, { // les lieux choisis sont conservés
        blob: resultat.blob, url: URL.createObjectURL(resultat.blob),
        largeur: resultat.largeur, hauteur: resultat.hauteur,
      });
      rendre(id, "recadrer");
      annoncer("Photo recadrée à nouveau.");
      signalerChangement();
    } catch (erreur) {
      afficherErreur(erreur, "Le recadrage a échoué. Réessayez.");
    }
  }

  // ---------- Affichage ----------
  function creerBouton(texte, action, libelle, auClic, { desactive = false, danger = false } = {}) {
    const bouton = creerElement("button", {
      classe: danger ? "bouton bouton-danger" : "bouton",
      texte,
      attrs: { type: "button", "data-action": action, "aria-label": libelle },
    });
    bouton.disabled = desactive;
    bouton.addEventListener("click", auClic);
    return bouton;
  }

  function creerVignette(entree, numero) {
    const cadre = creerElement("div", { classe: "photo-vignette" });
    const src = entree.genre === "nouveau" ? entree.url : entree.chemin;
    const img = creerElement("img", { attrs: { src, alt: `Aperçu de la photo ${numero}`, loading: "lazy" } });
    img.addEventListener("error", () => {
      cadre.replaceChildren(creerElement("span", { classe: "photo-indispo", texte: "Image indisponible" }));
    });
    cadre.append(img);
    return cadre;
  }

  function creerLigne(entree, index) {
    const numero = index + 1;
    const nouvelle = entree.genre === "nouveau";
    const association = entree.genre === "association";
    let badge;
    let detail;
    if (nouvelle) {
      badge = "Nouvelle — non enregistrée";
      detail = `${entree.largeur} × ${entree.hauteur} px · ${formaterTaille(entree.blob.size)} · JPEG`;
    } else if (association) {
      badge = "Association non enregistrée";
      detail = `Photo du lieu « ${entree.depuis} » · ${entree.chemin} (le fichier n'est pas copié)`;
    } else if (entree.supprime && entree.portee === "partout") {
      badge = "Suppression définitive en attente — le fichier sera effacé de partout";
      const autres = fichesUtilisant(entree.chemin);
      detail = `${entree.chemin} · ` + (autres.length
        ? `sera aussi retirée de : ${autres.map((f) => f.nom).join(", ")}`
        : "aucune autre fiche ne l'utilise");
    } else if (entree.supprime) {
      badge = "Retrait de cette fiche en attente — le fichier reste dans le dépôt";
      detail = entree.chemin;
    } else {
      badge = "Enregistrée";
      detail = entree.chemin;
    }

    const infos = creerElement("div", { classe: "photo-infos" }, [
      creerElement("p", { classe: "photo-titre", texte: `Photo ${numero} sur ${entrees.length}` }),
      creerElement("span", { classe: "photo-badge", texte: badge }),
      creerElement("p", { classe: "note photo-detail", texte: detail }),
    ]);

    const actions = creerElement("div", { classe: "photo-actions" }, [
      creerBouton("Monter", "monter", `Monter la photo ${numero}`, () => deplacer(entree.id, -1), { desactive: index === 0 }),
      creerBouton("Descendre", "descendre", `Descendre la photo ${numero}`, () => deplacer(entree.id, 1), { desactive: index === entrees.length - 1 }),
    ]);
    if (nouvelle) {
      actions.append(creerBouton("Refaire le recadrage", "recadrer", `Refaire le recadrage de la photo ${numero}`, () => refaireRecadrage(entree.id)));
    }
    const libelleSupp = association ? "Annuler l'association" : entree.supprime ? "Annuler la suppression" : "Supprimer cette photo";
    actions.append(creerBouton(
      libelleSupp, "supprimer", `${libelleSupp} (photo ${numero})`,
      () => supprimerOuRestaurer(entree.id).catch((erreur) => console.error(erreur)),
      { danger: !association && !entree.supprime }
    ));

    // Choix des lieux : seulement pour une NOUVELLE photo d'une fiche qui n'est pas un lieu.
    const choixLieux = nouvelle && peutRattacher ? creerChoixLieux(entree, numero) : null;

    const classes = ["photo", `photo--${entree.genre}`];
    if (entree.supprime) classes.push("photo--supprimee");
    return creerElement("li", {
      classe: classes.join(" "),
      attrs: { "data-id": entree.id, tabindex: "-1" },
    }, [creerVignette(entree, numero), infos, ...(choixLieux ? [choixLieux] : []), actions]);
  }

  /** Redessine la liste. Si idFocus est donné, redonne le focus à cette photo (et à ce bouton). */
  function rendre(idFocus, actionFocus) {
    liste.replaceChildren(...entrees.map(creerLigne));
    vide.hidden = entrees.length > 0;
    const complet = nouvelles().length >= MAX_NOUVELLES;
    boutonsAjout.forEach((b) => { b.disabled = complet; });
    if (idFocus) {
      const ligne = liste.querySelector(`[data-id="${idFocus}"]`);
      const cible = (actionFocus && ligne?.querySelector(`[data-action="${actionFocus}"]:not([disabled])`)) || ligne;
      cible?.focus();
    }
  }

  // ---------- Assemblage ----------
  const elementsAjout = [];
  elementsAjout.push(...creerSelecteur("Ajouter une photo", false, true));
  // Bouton appareil photo : seulement sur écran tactile (sur ordinateur, « capture » est ignoré).
  if (window.matchMedia?.("(pointer: coarse)").matches) {
    elementsAjout.push(...creerSelecteur("Prendre une photo", true, false));
  }
  const ajout = creerElement("div", { classe: "photos-ajout" }, [
    creerElement("div", { classe: "photos-ajout-boutons" }, elementsAjout),
  ]);

  const groupe = creerElement("fieldset", { classe: "champ-groupe photos" }, [
    creerElement("legend", { texte: "Photographies" }),
    creerElement("p", {
      classe: "champ-aide",
      texte: "Les nouvelles photos restent dans votre navigateur tant que vous n'avez pas cliqué sur « Sauvegarder ». " +
             `Elles sont recadrées en carré et limitées à 300 Ko (${MAX_NOUVELLES} nouvelles photos maximum par sauvegarde). ` +
             "Supprimer une photo enregistrée demande une confirmation, puis reste en attente jusqu'à « Sauvegarder »." +
             (type === "lieux"
               ? ""
               : " Une nouvelle photo peut aussi être rattachée à un ou plusieurs lieux cochés (sans être copiée), " +
                 "et vous pouvez associer des photos déjà présentes dans les lieux cochés (section « Photos des lieux sélectionnés », plus bas)."),
    }),
    vide, liste, ajout, messageAjout, annonce,
  ]);
  rendre();

  return {
    element: groupe,
    initiales,
    /** Copie de l'état actuel (liste d'entrées, avec une copie des lieux de chaque nouvelle photo). */
    lireEtat: () => entrees.map((e) => ({ ...e, ...(Array.isArray(e.lieux) ? { lieux: [...e.lieux] } : {}) })),
    /** Vrai si photos ajoutées ou associées, retraits en attente ou ordre modifié. */
    aDesChangements() {
      if (entrees.some((e) => e.genre === "nouveau" || e.genre === "association" || e.supprime)) return true;
      return JSON.stringify(entrees.map((e) => e.chemin)) !== JSON.stringify(initiales);
    },
    ajouterAssociation,
    retirerAssociation,
    aAssociation,
    definirLieuxDisponibles,
    /** Abandonne les photos temporaires (annulation). Les photos existantes restent inchangées. */
    abandonner() {
      nouvelles().forEach((e) => URL.revokeObjectURL(e.url));
      entrees.splice(0, entrees.length);
    },
  };
}