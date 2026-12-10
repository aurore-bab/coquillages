// formulaire.js — Construit le formulaire à partir d'un schéma (voir schemas-formulaire.js).
// Il affiche des valeurs et les relit ; il ne décide de rien (validation et préparation
// des changements sont dans d'autres fichiers). Tout passe par creerElement/textContent :
// pas d'injection HTML.

import { creerElement, creerCle, afficherMessage } from "./utils.js";
import { convertirCoordonnees } from "./validation.js";
import { creerCarteSelection } from "./carte-selection.js";

const LONGUEUR_NOM_MAX = 150; // limite du nom d'une fiche (identique côté backend)
const LONGUEUR_CLE_MAX = 80;  // limite de la clé d'une fiche (identique côté backend)

const idDe = (champ) => `champ-${champ.id}`;

/** Zones d'aide et d'erreur communes à tous les genres de champs. */
function creerAideEtErreur(champ) {
  const id = idDe(champ);
  const aide = champ.aide
    ? creerElement("p", { classe: "champ-aide", texte: champ.aide, attrs: { id: `${id}-aide` } })
    : null;
  const erreur = creerElement("p", { classe: "champ-erreur", attrs: { id: `${id}-erreur`, hidden: "" } });
  const decrit = [aide ? `${id}-aide` : null, `${id}-erreur`].filter(Boolean).join(" ");
  return { aide, erreur, decrit };
}

/** Affiche (ou efface) un message d'erreur ; marque les champs concernés. */
function afficherErreurSur(erreur, champsMarques, message) {
  erreur.textContent = message || "";
  erreur.hidden = !message;
  for (const el of champsMarques) {
    if (message) el.setAttribute("aria-invalid", "true");
    else el.removeAttribute("aria-invalid");
  }
}

function creerLibelle(champ, cibleId) {
  const libelle = creerElement("label", { texte: champ.label, attrs: { for: cibleId } });
  if (champ.obligatoire) libelle.append(creerElement("span", { classe: "obligatoire", texte: " (obligatoire)" }));
  return libelle;
}

function creerGroupe(champ, aide) {
  const id = idDe(champ);
  const groupe = creerElement("fieldset", { classe: "champ-groupe", attrs: { id } }, [
    creerElement("legend", { texte: champ.label }),
  ]);
  if (aide) groupe.append(aide);
  return groupe;
}

// ---------- Un constructeur par genre de champ ----------
// Chacun renvoie { element, lire(), marquerErreur(message), focus() }
// (et, selon le genre : activer(), lireNouveaux(), lireSaisie()).

function champTexte(champ, valeur, multiligne) {
  const id = idDe(champ);
  const { aide, erreur, decrit } = creerAideEtErreur(champ);
  const entree = multiligne
    ? creerElement("textarea", { attrs: { id, rows: "4" } })
    : creerElement("input", { attrs: { id, type: "text", autocomplete: "off" } });
  entree.value = valeur ?? "";
  entree.setAttribute("aria-describedby", decrit);
  if (champ.obligatoire) entree.setAttribute("aria-required", "true");

  const element = creerElement("div", { classe: "champ" }, [creerLibelle(champ, id)]);
  if (aide) element.append(aide);
  element.append(entree, erreur);
  return {
    element,
    lire: () => entree.value.trim(),
    marquerErreur: (message) => afficherErreurSur(erreur, [entree], message),
    focus: () => entree.focus(),
  };
}

/**
 * Liste de cases à cocher vers des fiches existantes (ex. lieux d'un coquillage).
 * Si champ.permetCreation : un bloc permet aussi d'ajouter une NOUVELLE fiche par son seul nom.
 * Ces nouvelles fiches sont seulement mémorisées ici ; elles sont créées à l'enregistrement.
 */
function champRelation(champ, selection, base) {
  const id = idDe(champ);
  const { aide, erreur, decrit } = creerAideEtErreur(champ);

  // Options = toutes les fiches existantes du type visé,
  // plus les références du JSON qui ne correspondent à aucune fiche (à décocher pour nettoyer).
  const options = base.liste(champ.cible).map((o) => ({ valeur: o.cle, texte: o.nom }));
  for (const ref of selection) {
    if (!base.obtenir(champ.cible, ref)) {
      options.push({ valeur: ref, texte: `${ref} (introuvable dans collections.json)` });
    }
  }

  const groupe = creerGroupe(champ, aide);
  groupe.setAttribute("aria-describedby", decrit);
  const vide = creerElement("p", { classe: "message message--vide", texte: champ.vide || "Aucun élément disponible." });
  const liste = creerElement("ul", { classe: "liste-cases" });
  const cases = [];
  const nouveaux = new Map(); // clé → { cle, nom, entree } : fiches à créer à l'enregistrement
  let saisie = null;          // champ « nouveau lieu » (seulement si permetCreation)

  // Prévient le formulaire qu'il y a eu un changement (pour la détection des modifications).
  const notifier = () => groupe.dispatchEvent(new Event("change", { bubbles: true }));

  function ajouterCase(valeur, texteAffiche, coche, nouveau) {
    const caseId = `${id}-${cases.length}`;
    const entree = creerElement("input", { attrs: { type: "checkbox", id: caseId, value: valeur } });
    entree.checked = coche;
    cases.push(entree);
    const libelle = creerElement("label", { classe: "case", attrs: { for: caseId } }, [
      entree, creerElement("span", { texte: texteAffiche }),
    ]);
    if (nouveau) libelle.append(creerElement("span", { classe: "etiquette-nouveau", texte: "nouveau lieu" }));
    liste.append(creerElement("li", {}, [libelle]));
    vide.hidden = true;
    liste.hidden = false;
    return entree;
  }

  options.forEach((o) => ajouterCase(o.valeur, o.texte, selection.includes(o.valeur), false));
  vide.hidden = cases.length > 0;
  liste.hidden = cases.length === 0;
  groupe.append(vide, liste);

  // ----- Ajout d'une nouvelle fiche par son seul nom -----
  if (champ.permetCreation) {
    const idSaisie = `${id}-nouveau`;
    saisie = creerElement("input", {
      attrs: { id: idSaisie, type: "text", autocomplete: "off", "aria-describedby": `${idSaisie}-retour` },
    });
    const bouton = creerElement("button", { classe: "bouton", texte: "Ajouter ce lieu", attrs: { type: "button" } });
    const retour = creerElement("p", { classe: "champ-aide", attrs: { id: `${idSaisie}-retour`, "aria-live": "polite" } });

    const dire = (texteMessage, erreurMessage = false) => {
      retour.className = erreurMessage ? "champ-erreur" : "champ-aide";
      retour.textContent = texteMessage;
    };

    function ajouterNouveau() {
      const nom = saisie.value.trim().replace(/\s+/g, " ");
      if (!nom) { dire("Saisissez le nom du lieu.", true); saisie.focus(); return; }
      if (nom.length > LONGUEUR_NOM_MAX) { dire(`Ce nom est trop long (${LONGUEUR_NOM_MAX} caractères maximum).`, true); saisie.focus(); return; }
      const cle = creerCle(nom);
      if (!cle) { dire("Le nom doit contenir au moins une lettre ou un chiffre.", true); saisie.focus(); return; }
      if (cle.length > LONGUEUR_CLE_MAX) { dire("Ce nom est trop long : raccourcissez-le.", true); saisie.focus(); return; }

      // 1. Le lieu existe déjà (majuscules et accents ignorés) : on le coche, sans doublon.
      const existant = base.trouver(champ.cible, nom);
      if (existant) {
        let entree = cases.find((c) => c.value === existant.cle);
        const dejaCoche = Boolean(entree?.checked);
        if (!entree) entree = ajouterCase(existant.cle, existant.nom, true, false);
        entree.checked = true;
        dire(dejaCoche ? `« ${existant.nom} » est déjà coché.` : `« ${existant.nom} » existe déjà : il a été coché.`);
        saisie.value = "";
        notifier();
        saisie.focus();
        return;
      }

      // 2. Le lieu vient déjà d'être ajouté dans ce formulaire.
      if (nouveaux.has(cle)) {
        const deja = nouveaux.get(cle);
        deja.entree.checked = true;
        dire(`« ${deja.nom} » est déjà dans la liste : il a été coché.`);
        saisie.value = "";
        notifier();
        saisie.focus();
        return;
      }

      // 3. Nouveau lieu : case cochée, création à l'enregistrement.
      const entree = ajouterCase(cle, nom, true, true);
      nouveaux.set(cle, { cle, nom, entree });
      dire(`Nouveau lieu « ${nom} » ajouté et coché. Il sera créé à l'enregistrement.`);
      saisie.value = "";
      notifier();
      saisie.focus();
    }

    bouton.addEventListener("click", ajouterNouveau);
    saisie.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); ajouterNouveau(); } // Entrée = ajouter (pas sauvegarder)
    });

    groupe.append(creerElement("div", { classe: "nouveau-lieu" }, [
      creerElement("label", { texte: "Ajouter un nouveau lieu (son nom suffit)", attrs: { for: idSaisie } }),
      creerElement("p", {
        classe: "champ-aide",
        texte: "Une fiche lieu vide est créée à l'enregistrement ; vous pourrez la compléter plus tard (coordonnées, photos).",
      }),
      creerElement("div", { classe: "nouveau-lieu-ligne" }, [saisie, bouton]),
      retour,
    ]));
  }

  groupe.append(erreur);
  return {
    element: groupe,
    lire: () => cases.filter((c) => c.checked).map((c) => c.value),
    marquerErreur: (message) => afficherErreurSur(erreur, saisie ? [saisie] : [], message),
    focus: () => (saisie && saisie.value ? saisie : cases[0] ?? saisie)?.focus(),
    // Nouveaux lieux à créer : ceux qui sont encore cochés.
    lireNouveaux: () => [...nouveaux.values()].filter((n) => n.entree.checked).map(({ cle, nom }) => ({ cle, nom })),
    // Texte tapé dans « nouveau lieu » mais pas encore ajouté.
    lireSaisie: () => (saisie ? saisie.value.trim() : ""),
  };
}

function champLiens(champ, liens) {
  const { aide, erreur, decrit } = creerAideEtErreur(champ);
  const groupe = creerGroupe(champ, aide);
  groupe.setAttribute("aria-describedby", decrit);
  const liste = creerElement("ul", { classe: "liste-lignes" });
  const boutonAjout = creerElement("button", { classe: "bouton", texte: "Ajouter un lien", attrs: { type: "button" } });
  const lignes = [];

  // Prévient le formulaire qu'il y a eu un changement (pour la détection des modifications).
  const notifier = () => groupe.dispatchEvent(new Event("input", { bubbles: true }));

  function renumeroter() {
    lignes.forEach((ligne, i) => {
      ligne.titre.setAttribute("aria-label", `Titre du lien ${i + 1}`);
      ligne.url.setAttribute("aria-label", `Adresse du lien ${i + 1}`);
      ligne.supprimer.setAttribute("aria-label", `Supprimer le lien ${i + 1}`);
    });
  }

  function ajouterLigne(valeur = { titre: "", url: "" }) {
    const titre = creerElement("input", { attrs: { type: "text", placeholder: "Titre (ex. Wikipédia)", autocomplete: "off" } });
    const url = creerElement("input", { attrs: { type: "url", inputmode: "url", placeholder: "https://…", autocomplete: "off" } });
    titre.value = valeur.titre ?? "";
    url.value = valeur.url ?? "";
    const supprimer = creerElement("button", { classe: "bouton bouton-danger", texte: "Supprimer", attrs: { type: "button" } });
    const li = creerElement("li", { classe: "ligne-lien" }, [titre, url, supprimer]);
    const ligne = { titre, url, supprimer };
    supprimer.addEventListener("click", () => {
      lignes.splice(lignes.indexOf(ligne), 1);
      li.remove();
      renumeroter();
      notifier();
      boutonAjout.focus();
    });
    lignes.push(ligne);
    liste.append(li);
    renumeroter();
    return ligne;
  }

  liens.forEach((lien) => ajouterLigne(lien));
  boutonAjout.addEventListener("click", () => { ajouterLigne().titre.focus(); notifier(); });
  groupe.append(liste, boutonAjout, erreur);

  return {
    element: groupe,
    // Les lignes entièrement vides sont ignorées.
    lire: () => lignes
      .map((l) => ({ titre: l.titre.value.trim(), url: l.url.value.trim() }))
      .filter((l) => l.titre || l.url),
    marquerErreur: (message) => afficherErreurSur(erreur, [], message),
    focus: () => (lignes[0] ? lignes[0].url : boutonAjout).focus(),
  };
}

/**
 * Latitude / longitude, avec (si champ.carte) une carte cliquable pour choisir le point.
 * La carte est créée par activer(), à appeler UNE FOIS le formulaire inséré dans la page
 * (Leaflet a besoin de mesurer la zone d'affichage).
 */
function champCoordonnees(champ, valeur) {
  const id = idDe(champ);
  const { aide, erreur, decrit } = creerAideEtErreur(champ);
  const groupe = creerGroupe(champ, aide);
  groupe.setAttribute("aria-describedby", decrit);

  const creerSaisie = (suffixe, libelle, texteInitial) => {
    const entree = creerElement("input", {
      attrs: { id: `${id}-${suffixe}`, type: "text", inputmode: "decimal", autocomplete: "off", "aria-describedby": decrit },
    });
    entree.value = texteInitial;
    const bloc = creerElement("div", { classe: "champ-simple" }, [
      creerElement("label", { texte: libelle, attrs: { for: `${id}-${suffixe}` } }), entree,
    ]);
    return { entree, bloc };
  };
  const saisieLat = creerSaisie("lat", "Latitude (-90 à 90)", valeur.lat);
  const saisieLng = creerSaisie("lng", "Longitude (-180 à 180)", valeur.lng);
  groupe.append(creerElement("div", { classe: "champ-coordonnees" }, [saisieLat.bloc, saisieLng.bloc]));

  let activer = () => {};

  if (champ.carte) {
    const zone = creerElement("div", {
      classe: "carte carte--selection",
      attrs: { role: "region", "aria-label": "Carte pour choisir l'emplacement du lieu : cliquez pour placer le point" },
    });
    const boutonCentre = creerElement("button", { classe: "bouton", texte: "Placer le point au centre de la carte", attrs: { type: "button" } });
    const boutonEffacer = creerElement("button", { classe: "bouton", texte: "Effacer le point", attrs: { type: "button" } });
    const actions = creerElement("div", { classe: "carte-selection-actions" }, [boutonCentre, boutonEffacer]);
    const statut = creerElement("p", { classe: "champ-aide", attrs: { "aria-live": "polite" } });
    groupe.append(zone, actions, statut);

    let carteSel = null;
    // Prévient le formulaire qu'il y a eu un changement (pour la détection des modifications).
    const notifier = () => groupe.dispatchEvent(new Event("input", { bubbles: true }));

    function appliquer(latitude, longitude, message, majCarte) {
      saisieLat.entree.value = String(latitude);
      saisieLng.entree.value = String(longitude);
      if (majCarte) carteSel?.definirPosition(latitude, longitude);
      statut.textContent = message;
      notifier();
    }

    // Saisie à la main : le point suit les chiffres (et disparaît s'ils sont vides ou invalides).
    function suivreLaSaisie() {
      if (!carteSel) return;
      const lu = convertirCoordonnees({ lat: saisieLat.entree.value, lng: saisieLng.entree.value });
      if (lu.ok && lu.valeur) carteSel.definirPosition(lu.valeur.lat, lu.valeur.lng);
      else carteSel.retirerPosition();
    }
    saisieLat.entree.addEventListener("input", suivreLaSaisie);
    saisieLng.entree.addEventListener("input", suivreLaSaisie);

    boutonCentre.addEventListener("click", () => {
      if (!carteSel) return;
      const c = carteSel.centre();
      appliquer(c.lat, c.lng, `Point placé au centre de la carte : latitude ${c.lat}, longitude ${c.lng}.`, true);
    });
    boutonEffacer.addEventListener("click", () => {
      saisieLat.entree.value = "";
      saisieLng.entree.value = "";
      carteSel?.retirerPosition();
      statut.textContent = "Point effacé : les coordonnées sont vides.";
      notifier();
    });

    const carteIndisponible = (texteMessage) => {
      zone.classList.add("carte--vide");
      afficherMessage(zone, texteMessage, "info");
      actions.hidden = true;
    };

    activer = () => {
      if (carteSel) return;
      try {
        const depart = convertirCoordonnees(valeur);
        carteSel = creerCarteSelection(zone, {
          position: depart.ok ? depart.valeur : null,
          auChoix: (latitude, longitude) =>
            appliquer(latitude, longitude, `Point placé : latitude ${latitude}, longitude ${longitude}.`, false),
        });
        if (!carteSel) {
          carteIndisponible("La carte n'a pas pu être chargée (bibliothèque Leaflet indisponible). " +
            "Vérifiez votre connexion Internet : vous pouvez saisir les coordonnées à la main.");
        }
      } catch (erreurCarte) {
        console.error(erreurCarte);
        carteIndisponible("La carte n'a pas pu être affichée : vous pouvez saisir les coordonnées à la main.");
      }
    };
  }

  groupe.append(erreur);
  return {
    element: groupe,
    lire: () => ({ lat: saisieLat.entree.value.trim(), lng: saisieLng.entree.value.trim() }),
    marquerErreur: (message) => afficherErreurSur(erreur, [saisieLat.entree, saisieLng.entree], message),
    focus: () => saisieLat.entree.focus(),
    activer: () => activer(),
  };
}

const CONSTRUCTEURS = {
  "texte": (champ, valeur) => champTexte(champ, valeur, false),
  "texte-long": (champ, valeur) => champTexte(champ, valeur, true),
  "relation": champRelation,
  "liens": (champ, valeur) => champLiens(champ, valeur),
  "coordonnees": (champ, valeur) => champCoordonnees(champ, valeur),
};

/**
 * Crée le formulaire. `valeurs` = { idDuChamp: valeur } (voir lireValeursInitiales).
 * Renvoie { element, activer(), lireValeurs(), lireNouveauxLieux(), lireSaisieEnAttente(), afficherErreurs(erreurs) }.
 */
export function creerFormulaire(base, schema, valeurs) {
  const form = creerElement("form", { classe: "formulaire", attrs: { novalidate: "" } });
  const controles = new Map();
  for (const champ of schema.champs) {
    const controle = CONSTRUCTEURS[champ.genre](champ, valeurs[champ.id], base);
    controles.set(champ.id, controle);
    form.append(controle.element);
  }
  return {
    element: form,
    /** À appeler APRÈS l'insertion du formulaire dans la page : démarre la carte des coordonnées. */
    activer() {
      controles.forEach((controle) => { if (controle.activer) controle.activer(); });
    },
    lireValeurs() {
      const valeursLues = {};
      controles.forEach((controle, id) => { valeursLues[id] = controle.lire(); });
      return valeursLues;
    },
    /** Nouveaux lieux ajoutés dans ce formulaire et encore cochés : [{ cle, nom }]. */
    lireNouveauxLieux() {
      const resultat = [];
      controles.forEach((controle) => { if (controle.lireNouveaux) resultat.push(...controle.lireNouveaux()); });
      return resultat;
    },
    /** Premier texte saisi mais pas encore ajouté (« nouveau lieu ») : { id, texte } ou null. */
    lireSaisieEnAttente() {
      for (const [id, controle] of controles) {
        const texteSaisi = controle.lireSaisie ? controle.lireSaisie() : "";
        if (texteSaisi) return { id, texte: texteSaisi };
      }
      return null;
    },
    /** erreurs = { idDuChamp: "message" }. Efface les autres et place le focus sur la première erreur. */
    afficherErreurs(erreurs) {
      let premier = null;
      controles.forEach((controle, id) => {
        const message = erreurs[id] ?? null;
        controle.marquerErreur(message);
        if (message && !premier) premier = controle;
      });
      if (premier) premier.focus();
    },
  };
}