// carte-selection.js — Carte Leaflet pour CHOISIR un point (coordonnées d'un lieu).
// Leaflet est chargé par un <script> dans editer.html (variable globale « L »).
// Aucune barre de recherche : on déplace la carte, on zoome, on clique.
//
// Utilisation :
//   const carte = creerCarteSelection(conteneur, { position, auChoix });
//   - position : { lat, lng } de départ, ou null
//   - auChoix(lat, lng) : appelée à chaque clic, avec des nombres arrondis et normalisés
//   Renvoie null si Leaflet n'est pas disponible, sinon un objet :
//   { definirPosition(lat, lng), retirerPosition(), centre(), invalider() }

const URL_FOND = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const borner = (valeur, min, max) => Math.min(max, Math.max(min, valeur));
const arrondir = (n) => Number(n.toFixed(6)); // 6 décimales ≈ 10 cm

/** La carte se répète à l'infini horizontalement : on ramène la longitude entre -180 et 180. */
const normaliserLongitude = (lng) => ((((lng + 180) % 360) + 360) % 360) - 180;

export function creerCarteSelection(conteneur, { position = null, auChoix } = {}) {
  const L = window.L;
  if (!L) return null;

  const carte = L.map(conteneur, { worldCopyJump: true, minZoom: 1 });
  L.tileLayer(URL_FOND, { maxZoom: 19, attribution: CREDIT }).addTo(carte);

  let repere = null;
  // Le repère n'est pas interactif : un clic dessus compte comme un clic sur la carte.
  function placerRepere(lat, lng) {
    if (repere) repere.setLatLng([lat, lng]);
    else repere = L.marker([lat, lng], { interactive: false, keyboard: false }).addTo(carte);
  }

  if (position) {
    placerRepere(position.lat, position.lng);
    carte.setView([position.lat, position.lng], 8);
  } else {
    carte.setView([20, 0], 2); // vue monde
  }

  carte.on("click", (e) => {
    // Le repère reste à l'endroit cliqué ; les coordonnées enregistrées sont normalisées.
    placerRepere(borner(e.latlng.lat, -90, 90), e.latlng.lng);
    if (typeof auChoix === "function") {
      auChoix(arrondir(borner(e.latlng.lat, -90, 90)), arrondir(normaliserLongitude(e.latlng.lng)));
    }
  });

  // La carte est créée dans un formulaire : on recalcule sa taille si l'affichage change.
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => carte.invalidateSize()).observe(conteneur);
  }
  requestAnimationFrame(() => carte.invalidateSize());

  return {
    /** Place (ou déplace) le repère ; recentre la carte seulement si le point est hors de la vue. */
    definirPosition(lat, lng) {
      placerRepere(lat, lng);
      if (!carte.getBounds().contains([lat, lng])) carte.panTo([lat, lng]);
    },
    retirerPosition() {
      if (repere) { repere.remove(); repere = null; }
    },
    /** Centre actuel de la carte (alternative au clic, utilisable au clavier). */
    centre() {
      const c = carte.getCenter();
      return { lat: arrondir(borner(c.lat, -90, 90)), lng: arrondir(normaliserLongitude(c.lng)) };
    },
    invalider() { carte.invalidateSize(); },
  };
}