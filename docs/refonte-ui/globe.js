// Atlas — globe orthographique (graticule) pour la connexion et les vignettes de projet.
// Sans dépendance. Produit des chemins SVG ; aucun élément créé ici.
// Utilisé par : page de connexion (grand globe), cartes « Mes projets » (vignette), dialogue « Nouveau projet ».
(function (racine) {
  'use strict';
  var RAD = Math.PI / 180;

  /** Empreinte FNV-1a 32 bits d'une chaîne. */
  function empreinte(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /** Coordonnées stables d'un projet, tirées de son identifiant (pas du nom : un renommage ne doit pas déplacer la planche). */
  function coordonnees(id) {
    var h = empreinte(String(id));
    return { lat: (h % 1200) / 10 - 60, lon: ((h >>> 11) % 3600) / 10 - 180 };
  }

  /** « 48°51′N · 2°21′E » */
  function formater(lat, lon) {
    function dm(v) { var a = Math.abs(v), d = Math.floor(a), m = Math.round((a - d) * 60); if (m === 60) { d++; m = 0; } return d + '°' + (m < 10 ? '0' : '') + m + '′'; }
    return dm(lat) + (lat >= 0 ? 'N' : 'S') + ' · ' + dm(lon) + (lon >= 0 ? 'E' : 'O');
  }

  /**
   * Graticule d'un globe orthographique centré sur (lon0, lat0).
   * opts : { rayon, centre, pas (degrés entre lignes, 15 ou 30), finesse (degrés d'échantillonnage) }
   * Retour : { lignes: [d], fortes: [d équateur, d méridien 0], projeter(lon, lat) → {x, y, visible}, arc(A, B) → d }
   */
  function graticule(lon0, lat0, opts) {
    opts = opts || {};
    var R = opts.rayon || 100, C = opts.centre || R, pas = opts.pas || 30, fin = opts.finesse || 5;
    var sp0 = Math.sin(lat0 * RAD), cp0 = Math.cos(lat0 * RAD);
    function projeter(lon, lat) {
      var l = (lon - lon0) * RAD, p = lat * RAD;
      var cosc = sp0 * Math.sin(p) + cp0 * Math.cos(p) * Math.cos(l);
      return { visible: cosc >= 0, x: C + R * Math.cos(p) * Math.sin(l), y: C - R * (cp0 * Math.sin(p) - sp0 * Math.cos(p) * Math.cos(l)) };
    }
    function chemin(points) {
      var d = '', stylo = false;
      points.forEach(function (q) {
        if (q.visible) { d += (stylo ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1); stylo = true; } else stylo = false;
      });
      return d;
    }
    function meridien(lon) { var a = []; for (var la = -90; la <= 90; la += fin) a.push(projeter(lon, la)); return chemin(a); }
    function parallele(lat) { var a = []; for (var lo = -180; lo <= 180; lo += fin) a.push(projeter(lo, lat)); return chemin(a); }
    function vecteur(lon, lat) { return [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)]; }
    /** Arc de grand cercle entre A et B ([lon, lat]). */
    function arc(A, B, n) {
      n = n || 40;
      var a = vecteur(A[0], A[1]), b = vecteur(B[0], B[1]);
      var w = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      if (w < 1e-6) return '';
      var pts = [];
      for (var i = 0; i <= n; i++) {
        var t = i / n, s1 = Math.sin((1 - t) * w) / Math.sin(w), s2 = Math.sin(t * w) / Math.sin(w);
        var v = [s1 * a[0] + s2 * b[0], s1 * a[1] + s2 * b[1], s1 * a[2] + s2 * b[2]];
        pts.push(projeter(Math.atan2(v[1], v[0]) / RAD, Math.asin(v[2]) / RAD));
      }
      return chemin(pts);
    }
    var lignes = [];
    for (var lo = -180 + pas; lo <= 180; lo += pas) if (lo !== 0) lignes.push(meridien(lo));
    for (var la = -90 + pas; la < 90; la += pas) if (la !== 0) lignes.push(parallele(la));
    return { lignes: lignes.filter(Boolean), fortes: [parallele(0), meridien(0)].filter(Boolean), projeter: projeter, arc: arc };
  }

  /**
   * Remplit un <svg> existant (déjà en aria-hidden="true") avec le globe.
   * Classes CSS attendues (atlas-accueil.css) : .limb .grat .grat-strong .route .node .node-hole
   */
  function dessiner(svg, lon0, lat0, opts) {
    var NS = 'http://www.w3.org/2000/svg', g = graticule(lon0, lat0, opts), R = opts.rayon, C = opts.centre;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    function el(nom, attrs) { var e = document.createElementNS(NS, nom); for (var k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; }
    el('circle', { 'class': 'limb', cx: C, cy: C, r: R });
    g.lignes.forEach(function (d) { el('path', { 'class': 'grat', d: d }); });
    g.fortes.forEach(function (d) { el('path', { 'class': 'grat-strong', d: d }); });
    return g;
  }

  /** Rotation lente du grand globe. S'arrête si l'utilisateur préfère réduire les animations. */
  function animer(rappel) {
    if (racine.matchMedia && racine.matchMedia('(prefers-reduced-motion: reduce)').matches) return function () {};
    var lon = 8, dernier = 0, id = 0;
    function pas(t) { if (t - dernier > 50) { lon = (lon + 0.12) % 360; dernier = t; rappel(lon); } id = racine.requestAnimationFrame(pas); }
    id = racine.requestAnimationFrame(pas);
    return function arreter() { racine.cancelAnimationFrame(id); };
  }

  racine.AtlasGlobe = { empreinte: empreinte, coordonnees: coordonnees, formater: formater, graticule: graticule, dessiner: dessiner, animer: animer };
})(window);
