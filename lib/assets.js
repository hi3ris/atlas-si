// Icônes d'équipement en perspective isométrique (aspect 3D), dessinées en SVG : aucune image à charger.
// AtlasAssets.icone(type, x, y, couleur) renvoie le code SVG d'un groupe centré en (x, y), d'environ 40 × 40.
(function (racine) {
  'use strict';
  const NOMS = { serveur: 'Serveur', switch: 'Switch', parefeu: 'Pare-feu', routeur: 'Routeur', stockage: 'Stockage', hsm: 'HSM', autre: 'Autre équipement' };
  // Boîte isométrique : largeur l (axe droit), profondeur p (axe gauche), hauteur h. Origine : coin bas du milieu.
  const CX = 0.866, CY = 0.5;
  function boite(l, p, h, c) {
    const A = [0, 0], B = [l * CX, -l * CY], C = [-p * CX, -p * CY], D = [B[0] + C[0], B[1] + C[1]];
    const haut = pt => [pt[0], pt[1] - h], pts = L => L.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
    return `<polygon points="${pts([A, C, haut(C), haut(A)])}" fill="${c}" fill-opacity=".55" stroke="${c}" stroke-width=".8" stroke-linejoin="round"/>` +
      `<polygon points="${pts([A, B, haut(B), haut(A)])}" fill="${c}" fill-opacity=".8" stroke="${c}" stroke-width=".8" stroke-linejoin="round"/>` +
      `<polygon points="${pts([haut(A), haut(B), haut(D), haut(C)])}" fill="${c}" fill-opacity=".3" stroke="${c}" stroke-width=".8" stroke-linejoin="round"/>`;
  }
  // Point sur la face droite : u le long de la largeur (0..l), v en hauteur (0..h).
  const face = (u, v) => [(u * CX).toFixed(1), (-u * CY - v).toFixed(1)];
  const trait = (u1, v1, u2, v2, w) => { const a = face(u1, v1), b = face(u2, v2); return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#fff" stroke-opacity=".85" stroke-width="${w || 1.1}" stroke-linecap="round"/>`; };
  const point = (u, v, r) => { const a = face(u, v); return `<circle cx="${a[0]}" cy="${a[1]}" r="${r || 1.1}" fill="#fff" fill-opacity=".9"/>`; };
  const translater = (dx, dy, contenu) => `<g transform="translate(${dx},${dy})">${contenu}</g>`;

  const DESSINS = {
    serveur: c => translater(-3, 17, boite(18, 14, 26, c) + [5, 11, 17, 23].map(v => trait(3, v, 11, v) + point(15, v, 0.9)).join('')),
    switch: c => translater(-8, 12, boite(30, 16, 8, c) + [4, 8, 12, 16, 20, 24].map(u => point(u, 4, 1)).join('')),
    parefeu: c => translater(-3, 17, boite(20, 10, 24, c) + [8, 16].map(v => trait(1, v, 19, v, 0.9)).join('') + trait(7, 0.5, 7, 8, 0.9) + trait(13, 8, 13, 16, 0.9) + trait(7, 16, 7, 23.5, 0.9)),
    routeur: c => translater(-6, 12, boite(24, 20, 9, c) + trait(4, 4.5, 20, 4.5) + trait(16, 6.5, 20, 4.5) + trait(16, 2.5, 20, 4.5)),
    stockage: c => translater(-5, 17, [0, 9, 18].map(dy => translater(0, -dy, boite(22, 16, 7, c) + point(4, 3.5, 1) + trait(9, 3.5, 18, 3.5))).join('')),
    hsm: c => translater(-4, 14, boite(18, 14, 16, c) + `<g transform="translate(${face(9, 6)[0]},${face(9, 6)[1]})"><rect x="-3.2" y="-1" width="6.4" height="5" rx="1" fill="#fff" fill-opacity=".9"/><path d="M-2,-1 v-2 a2,2 0 0 1 4,0 v2" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.1"/></g>`),
    autre: c => translater(-2, 15, boite(18, 18, 18, c)),
  };
  function icone(type, x, y, couleur) {
    const d = DESSINS[type] || DESSINS.autre;
    return `<g class="asset" transform="translate(${x},${y})" aria-hidden="true">${d(couleur || 'var(--ad)')}</g>`;
  }
  const API = { icone, NOMS, TYPES: Object.keys(DESSINS) };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasAssets = API;
})(typeof window !== 'undefined' ? window : globalThis);
