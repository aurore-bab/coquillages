// confirmation-suppression.js — Fenêtre de confirmation avant de supprimer une photo ENREGISTRÉE.
//
//   const choix = await demanderSuppressionPhoto({ chemin, fiche, autres });
//   choix vaut "fiche" (retirer la photo de cette fiche seulement), "partout" (suppression définitive)
//   ou null (annulé).
//
// Rien n'est supprimé ici : la fenêtre ne fait que demander. La suppression est ensuite « en attente »
// dans le formulaire, jusqu'au clic sur « Sauvegarder ».

import { creerElement } from "./utils.js";
import { CATEGORIES, categorieOrigine } from "./photos-partagees.js";

// Mêmes règles que le backend : seules les images de images/<catégorie>/ peuvent être supprimées.
const CHEMIN_SUPPRIMABLE = /^images\/(coquillages|fossiles|roches|creatures|lieux)\/[^/\\:]+\.(jpe?g|png|webp|gif)$/i;

export function suppressionDefinitivePossible(chemin) {
  return typeof chemin === "string" && !chemin.includes("..") && CHEMIN_SUPPRIMABLE.test(chemin);
}

const nomCategorie = (type) => (CATEGORIES[type] ?? type).toLowerCase();
const decrire = (fiche) => `${fiche.nom} (${nomCategorie(fiche.type)})`;

/**
 * Phrase à ajouter pour l'option « de cette fiche seulement » quand la photo ne restera plus que dans des
 * lieux : ils afficheront alors la catégorie d'origine du fichier au lieu du nom de cette fiche.
 */
function phraseCategorieOrigine(fiche, autres, chemin) {
  if (fiche.type === "lieux") return null;
  const elements = autres.filter((f) => f.type !== "lieux");
  const lieux = autres.filter((f) => f.type === "lieux");
  const origine = categorieOrigine(chemin);
  if (elements.length || !lieux.length || !origine || origine === "lieux") return null;
  return lieux.length === 1
    ? `Dans ce lieu, elle n'affichera plus le nom de cette fiche, seulement « Catégorie d'origine : ${CATEGORIES[origine]} ».`
    : `Dans ces lieux, elle n'affichera plus le nom de cette fiche, seulement « Catégorie d'origine : ${CATEGORIES[origine]} ».`;
}

let ouvert = false;
let compteurFenetres = 0;

/**
 * chemin : chemin de la photo ; fiche : la fiche en cours d'édition (avec nom et type) ;
 * autres : les AUTRES fiches et lieux qui utilisent cette photo.
 */
export function demanderSuppressionPhoto({ chemin, fiche, autres = [] }) {
  if (ouvert) return Promise.resolve(null);
  ouvert = true;

  return new Promise((resoudre) => {
    const declencheur = document.activeElement;
    const numero = ++compteurFenetres;
    const idTitre = `suppression-titre-${numero}`;
    const idDescription = `suppression-description-${numero}`;
    const idCase = `suppression-case-${numero}`;
    let fini = false;

    const dialogue = creerElement("dialog", {
      classe: "dialogue-suppression",
      attrs: { "aria-labelledby": idTitre, "aria-describedby": idDescription },
    });

    // ----- Aperçu de la photo -----
    const cadre = creerElement("div", { classe: "photo-vignette" });
    const img = creerElement("img", { attrs: { src: chemin, alt: "Photo à supprimer" } });
    img.addEventListener("error", () => {
      cadre.replaceChildren(creerElement("span", { classe: "photo-indispo", texte: "Image indisponible" }));
    });
    cadre.append(img);
    const apercu = creerElement("div", { classe: "suppression-apercu" }, [
      cadre,
      creerElement("p", { classe: "suppression-chemin", texte: chemin }),
    ]);

    // ----- Où la photo est-elle utilisée ? -----
    const utilisateurs = [fiche, ...autres];
    const liste = creerElement("ul", { classe: "suppression-liste" },
      utilisateurs.map((f, i) => creerElement("li", { texte: i === 0 ? `Cette fiche : ${decrire(f)}` : decrire(f) })));

    // ----- Option 1 : cette fiche seulement -----
    const boutonFiche = creerElement("button", {
      classe: "bouton", texte: "Supprimer uniquement de cette fiche", attrs: { type: "button" },
    });
    boutonFiche.addEventListener("click", () => terminer("fiche"));

    const explicationFiche = [
      creerElement("p", {
        texte: autres.length
          ? `La photo disparaît de « ${fiche.nom} ». Le fichier est conservé et elle reste visible dans : ${autres.map(decrire).join(", ")}.`
          : "Plus aucune fiche n'utilisera cette photo : le fichier restera dans le dépôt, mais elle n'apparaîtra plus nulle part sur le site.",
      }),
    ];
    const phrase = phraseCategorieOrigine(fiche, autres, chemin);
    if (phrase) explicationFiche.push(creerElement("p", { texte: phrase }));

    const optionFiche = creerElement("section", { classe: "suppression-option" }, [
      creerElement("h3", { texte: "Supprimer uniquement de cette fiche" }),
      ...explicationFiche,
      boutonFiche,
    ]);

    // ----- Option 2 : de partout (suppression définitive) -----
    const optionPartout = creerElement("section", { classe: "suppression-option suppression-option--danger" }, [
      creerElement("h3", { texte: "Supprimer de partout" }),
    ]);
    if (suppressionDefinitivePossible(chemin)) {
      const coche = creerElement("input", { attrs: { type: "checkbox", id: idCase } });
      const boutonPartout = creerElement("button", {
        classe: "bouton bouton-danger-plein", texte: "Supprimer de partout", attrs: { type: "button" },
      });
      boutonPartout.disabled = true; // grisé tant que la case n'est pas cochée
      coche.addEventListener("change", () => { boutonPartout.disabled = !coche.checked; });
      boutonPartout.addEventListener("click", () => { if (coche.checked) terminer("partout"); });

      optionPartout.append(
        creerElement("p", {
          texte: autres.length
            ? `Le fichier est supprimé définitivement du dépôt et la photo disparaît de ${utilisateurs.length} fiches et lieux : ${utilisateurs.map(decrire).join(", ")}.`
            : `Le fichier est supprimé définitivement du dépôt et la photo disparaît de « ${fiche.nom} ».`,
        }),
        creerElement("label", { classe: "case", attrs: { for: idCase } }, [
          coche,
          creerElement("span", {
            texte: "Je comprends que cette suppression est définitive : le fichier sera effacé du site " +
                   "(il ne restera que dans l'historique Git).",
          }),
        ]),
        boutonPartout
      );
    } else {
      optionPartout.append(creerElement("p", {
        texte: "Ce fichier ne peut pas être supprimé depuis le site (emplacement ou format non pris en charge). " +
               "Vous pouvez seulement le retirer de cette fiche.",
      }));
    }

    const boutonAnnuler = creerElement("button", { classe: "bouton", texte: "Annuler", attrs: { type: "button" } });
    boutonAnnuler.addEventListener("click", () => terminer(null));

    dialogue.append(
      creerElement("h2", { texte: "Supprimer cette photo ?", attrs: { id: idTitre } }),
      creerElement("div", { attrs: { id: idDescription } }, [
        apercu,
        creerElement("p", { texte: "Cette photo est utilisée par :" }),
        liste,
        creerElement("p", {
          classe: "note",
          texte: "Rien n'est enregistré avant « Sauvegarder » : jusqu'à là, vous pourrez annuler cette suppression " +
                 "dans la liste des photos.",
        }),
      ]),
      optionFiche,
      optionPartout,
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