// confirmation-fiche.js — Fenêtre de confirmation avant de supprimer une FICHE ENTIÈRE
// (coquillage, roche, fossile, créature ou lieu).
//
//   const choix = await demanderSuppressionFiche({ fiche, photos, liens, modificationsEnAttente });
//   choix vaut "supprimer" (la fiche ET ses photos : fichiers effacés définitivement),
//   "conserver" (la fiche seulement : les fichiers des photos restent dans le dépôt) ou null (annulé).
//   Une fiche sans photo n'a qu'un choix : « Supprimer la fiche » (renvoie "conserver", il n'y a rien à effacer).
//
// Rien n'est supprimé ici : la fenêtre ne fait que demander. Le formulaire envoie ensuite la demande au backend.

import { creerElement } from "./utils.js";
import { CATEGORIES } from "./photos-partagees.js";
import { suppressionDefinitivePossible } from "./confirmation-suppression.js";

const MAX_PHOTOS_SUPPRESSION = 50; // même limite que le backend (photos supprimées par sauvegarde)

const nomCategorie = (type) => (CATEGORIES[type] ?? type).toLowerCase();
const decrire = (fiche) => `${fiche.nom} (${nomCategorie(fiche.type)})`;
const nbPhotos = (n) => `${n} ${n > 1 ? "photos" : "photo"}`;

/** Fiches uniques (par type + clé), dans l'ordre d'apparition. */
function uniques(fiches) {
  const vues = new Map();
  for (const f of fiches) vues.set(`${f.type}/${f.cle}`, f);
  return [...vues.values()];
}

let ouvert = false;
let compteurFenetres = 0;

/**
 * fiche : la fiche à supprimer (avec nom, type, clé) ;
 * photos : [{ chemin, autres }] — les photos de la fiche ; autres = AUTRES fiches et lieux qui utilisent cette photo ;
 * liens : fiches liées dont le lien sera retiré (lieux d'un élément, ou éléments d'un lieu) ;
 * modificationsEnAttente : vrai s'il reste des modifications non enregistrées dans le formulaire.
 */
export function demanderSuppressionFiche({ fiche, photos = [], liens = [], modificationsEnAttente = false }) {
  if (ouvert) return Promise.resolve(null);
  ouvert = true;

  return new Promise((resoudre) => {
    const declencheur = document.activeElement;
    const numero = ++compteurFenetres;
    const idTitre = `suppr-fiche-titre-${numero}`;
    const idDescription = `suppr-fiche-description-${numero}`;
    const idCase = `suppr-fiche-case-${numero}`;
    let fini = false;

    const dialogue = creerElement("dialog", {
      classe: "dialogue-suppression dialogue-fiche",
      attrs: { "aria-labelledby": idTitre, "aria-describedby": idDescription },
    });

    // ----- Calculs -----
    const total = photos.length;
    const partagees = photos.filter((p) => p.autres.length > 0);
    const orphelines = photos.filter((p) => p.autres.length === 0);
    const impossibles = photos.filter((p) => !suppressionDefinitivePossible(p.chemin));
    const fichesPerdantPhotos = uniques(partagees.flatMap((p) => p.autres));
    const estLieu = fiche.type === "lieux";
    const fichesLiees = uniques(liens);

    // ----- Description : ce que contient la fiche -----
    const description = [
      creerElement("p", { classe: "suppression-nom", texte: `Fiche concernée : ${decrire(fiche)}` }),
    ];
    if (modificationsEnAttente) {
      description.push(creerElement("p", {
        classe: "message message--info",
        texte: "Vous avez des modifications non enregistrées dans ce formulaire : elles seront abandonnées.",
      }));
    }

    description.push(creerElement("h3", { texte: estLieu ? "Éléments associés à ce lieu" : "Lieux associés" }));
    if (fichesLiees.length) {
      description.push(
        creerElement("p", {
          texte: estLieu
            ? "Leur lien vers ce lieu sera retiré (les fiches elles-mêmes ne sont pas supprimées) :"
            : "Cette fiche sera retirée de leurs listes (les lieux eux-mêmes ne sont pas supprimés) :",
        }),
        creerElement("ul", { classe: "suppression-liste" }, fichesLiees.map((f) => creerElement("li", { texte: decrire(f) })))
      );
    } else {
      description.push(creerElement("p", {
        classe: "note",
        texte: estLieu ? "Aucun élément n'est associé à ce lieu." : "Aucun lieu n'est associé à cette fiche.",
      }));
    }

    description.push(creerElement("h3", { texte: `Photos de cette fiche (${total})` }));
    if (!total) {
      description.push(creerElement("p", { classe: "note", texte: "Cette fiche n'a aucune photo." }));
    } else {
      const liste = creerElement("ul", { classe: "suppression-photos" });
      for (const { chemin, autres } of photos) {
        const cadre = creerElement("div", { classe: "photo-vignette" });
        const img = creerElement("img", { attrs: { src: chemin, alt: "", loading: "lazy" } });
        img.addEventListener("error", () => {
          cadre.replaceChildren(creerElement("span", { classe: "photo-indispo", texte: "Indisponible" }));
        });
        cadre.append(img);

        const partage = autres.length > 0;
        const infos = creerElement("div", { classe: "suppression-photo-infos" }, [
          creerElement("p", { classe: "suppression-chemin", texte: chemin }),
          creerElement("p", {
            classe: partage ? "suppression-partage" : "note",
            texte: partage
              ? `Partagée : aussi utilisée par ${uniques(autres).map(decrire).join(", ")}`
              : "Utilisée seulement par cette fiche",
          }),
        ]);
        if (!suppressionDefinitivePossible(chemin)) {
          infos.append(creerElement("p", {
            classe: "note",
            texte: "Ce fichier ne peut pas être supprimé depuis le site (emplacement ou format non pris en charge).",
          }));
        }
        liste.append(creerElement("li", {
          classe: partage ? "suppression-photo suppression-photo--partagee" : "suppression-photo",
        }, [cadre, infos]));
      }
      description.push(liste);
    }

    // ----- Option 1 : la fiche ET ses photos (seulement s'il y a des photos) -----
    let optionSupprimer = null;
    if (total) {
      optionSupprimer = creerElement("section", { classe: "suppression-option suppression-option--danger" }, [
        creerElement("h3", { texte: "Supprimer la fiche et ses photos" }),
      ]);
      if (impossibles.length) {
        optionSupprimer.append(creerElement("p", {
          texte: `Impossible depuis le site : ${nbPhotos(impossibles.length)} ne peut pas être supprimée ` +
                 `(emplacement ou format non pris en charge) : ${impossibles.map((p) => p.chemin).join(", ")}. ` +
                 "Vous pouvez choisir « Supprimer la fiche mais conserver les photos ».",
        }));
      } else if (total > MAX_PHOTOS_SUPPRESSION) {
        optionSupprimer.append(creerElement("p", {
          texte: `Impossible depuis le site : cette fiche a ${total} photos, et ${MAX_PHOTOS_SUPPRESSION} au maximum peuvent être ` +
                 "supprimées d'un coup. Vous pouvez choisir « Supprimer la fiche mais conserver les photos ».",
        }));
      } else {
        optionSupprimer.append(creerElement("p", {
          texte: `La fiche est supprimée, et ses ${nbPhotos(total)} sont supprimées définitivement : fichiers effacés du dépôt, ` +
                 "et photos retirées de toutes les fiches et de tous les lieux.",
        }));
        if (partagees.length) {
          optionSupprimer.append(creerElement("p", {
            classe: "suppression-partage",
            texte: `Attention : ${nbPhotos(partagees.length)} ${partagees.length > 1 ? "sont aussi utilisées" : "est aussi utilisée"} ` +
                   `par d'autres fiches ou lieux, qui les perdront aussi : ${fichesPerdantPhotos.map(decrire).join(", ")}. ` +
                   "Pour les garder, choisissez « Supprimer la fiche mais conserver les photos ».",
          }));
        }
        const coche = creerElement("input", { attrs: { type: "checkbox", id: idCase } });
        const boutonSupprimer = creerElement("button", {
          classe: "bouton bouton-danger-plein", texte: "Supprimer la fiche et ses photos", attrs: { type: "button" },
        });
        boutonSupprimer.disabled = true; // grisé tant que la case n'est pas cochée
        coche.addEventListener("change", () => { boutonSupprimer.disabled = !coche.checked; });
        boutonSupprimer.addEventListener("click", () => { if (coche.checked) terminer("supprimer"); });
        optionSupprimer.append(
          creerElement("label", { classe: "case", attrs: { for: idCase } }, [
            coche,
            creerElement("span", {
              texte: "Je comprends que les fichiers de ces photos seront supprimés définitivement du site " +
                     "(ils ne resteront que dans l'historique Git)" +
                     (partagees.length ? " et qu'elles disparaîtront aussi des autres fiches et lieux concernés." : "."),
            }),
          ]),
          boutonSupprimer
        );
      }
    }

    // ----- Option 2 : la fiche seulement, photos conservées -----
    const optionConserver = creerElement("section", { classe: "suppression-option" }, [
      creerElement("h3", { texte: total ? "Supprimer la fiche mais conserver les photos" : "Supprimer la fiche" }),
      creerElement("p", {
        texte: `La fiche « ${fiche.nom} » (son texte, ses caractéristiques et ses liens) est supprimée. ` +
               "Elle reste dans l'historique Git.",
      }),
    ]);
    if (total) {
      optionConserver.append(creerElement("p", { texte: `Les fichiers des ${nbPhotos(total)} sont conservés dans le dépôt.` }));
      if (partagees.length) {
        optionConserver.append(creerElement("p", {
          texte: `${nbPhotos(partagees.length)} ${partagees.length > 1 ? "restent visibles" : "reste visible"} ` +
                 `là où ${partagees.length > 1 ? "elles sont" : "elle est"} encore utilisée${partagees.length > 1 ? "s" : ""} : ` +
                 `${fichesPerdantPhotos.map(decrire).join(", ")}.`,
        }));
      }
      if (orphelines.length) {
        optionConserver.append(creerElement("p", {
          classe: "suppression-partage",
          texte: `${nbPhotos(orphelines.length)} ne ${orphelines.length > 1 ? "seront plus liées" : "sera plus liée"} à aucune fiche : ` +
                 `${orphelines.length > 1 ? "leurs fichiers restent" : "son fichier reste"} dans le dépôt, mais ` +
                 `${orphelines.length > 1 ? "elles n'apparaîtront" : "elle n'apparaîtra"} plus nulle part sur le site.`,
        }));
      }
    }
    const boutonConserver = creerElement("button", {
      classe: "bouton bouton-danger",
      texte: total ? "Supprimer la fiche mais conserver les photos" : "Supprimer la fiche",
      attrs: { type: "button" },
    });
    boutonConserver.addEventListener("click", () => terminer("conserver"));
    optionConserver.append(boutonConserver);

    const boutonAnnuler = creerElement("button", { classe: "bouton", texte: "Annuler", attrs: { type: "button" } });
    boutonAnnuler.addEventListener("click", () => terminer(null));

    dialogue.append(
      creerElement("h2", { texte: "Supprimer cette fiche ?", attrs: { id: idTitre } }),
      creerElement("div", { attrs: { id: idDescription } }, description),
      creerElement("p", {
        classe: "note",
        texte: "La suppression est immédiate après votre confirmation : elle n'attend pas « Sauvegarder ».",
      }),
      ...(optionSupprimer ? [optionSupprimer] : []),
      optionConserver,
      creerElement("div", { classe: "suppression-actions" }, [boutonAnnuler])
    );

    // ----- Fermeture -----
    function terminer(choix) {
      if (fini) return;
      fini = true;
      if (dialogue.open) dialogue.close();
      dialogue.remove();
      ouvert = false;
      declencheur?.focus?.();
      resoudre(choix);
    }
    dialogue.addEventListener("cancel", (e) => { e.preventDefault(); terminer(null); }); // touche Échap
    dialogue.addEventListener("close", () => terminer(null));

    document.body.append(dialogue);
    dialogue.showModal();
    boutonAnnuler.focus(); // le choix le plus sûr est sélectionné d'emblée
  });
}