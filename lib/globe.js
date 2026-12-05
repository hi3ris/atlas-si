// Atlas — globe de la planche d'accueil : une sphère en projection orthographique, dessinée en SVG.
// Méridiens et parallèles tous les 15°, équateur et méridien d'origine plus marqués, trois nœuds reliés par une route.
// Décoratif : aucune donnée de l'utilisateur. tracer(lon, lat) calcule les tracés ; monter(svg) dessine et fait tourner.
(function (racine) {
  'use strict';
  const R = 480, C = 500, RAD = Math.PI / 180;
  // Trois villes reliées : la route ocre va de la première à la dernière, le trait fin passe par la deuxième.
  const NOEUDS = [[1.2, 6.1], [-17.4, 14.7], [2.3, 48.9]];

  // Outils de projection pour un globe centré sur (lon0, lat0), de rayon R et de centre (C, C).
  function projection(lon0, lat0, R, C) {
    const s0 = Math.sin(lat0 * RAD), c0 = Math.cos(lat0 * RAD);
    // Un point (longitude, latitude) → sa place sur le disque, et s'il est sur la face visible.
    const projeter = (lon, lat) => {
      const l = (lon - lon0) * RAD, p = lat * RAD;
      return { v: s0 * Math.sin(p) + c0 * Math.cos(p) * Math.cos(l) >= 0, x: C + R * Math.cos(p) * Math.sin(l), y: C - R * (c0 * Math.sin(p) - s0 * Math.cos(p) * Math.cos(l)) };
    };
    // Le crayon se lève quand la ligne passe derrière le globe.
    const chemin = points => { let d = '', pose = false; points.forEach(q => { if (q.v) { d += (pose ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1); pose = true; } else pose = false; }); return d; };
    const meridien = lon => { const a = []; for (let la = -90; la <= 90; la += 3) a.push(projeter(lon, la)); return chemin(a); };
    const parallele = lat => { const a = []; for (let lo = -180; lo <= 180; lo += 3) a.push(projeter(lo, lat)); return chemin(a); };
    // Arc de grand cercle entre deux points.
    const vecteur = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
    const arc = (A, B) => {
      const a = vecteur(A[0], A[1]), b = vecteur(B[0], B[1]), w = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), points = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40, k1 = Math.sin((1 - t) * w) / Math.sin(w), k2 = Math.sin(t * w) / Math.sin(w);
        const v = [k1 * a[0] + k2 * b[0], k1 * a[1] + k2 * b[1], k1 * a[2] + k2 * b[2]];
        points.push(projeter(Math.atan2(v[1], v[0]) / RAD, Math.asin(v[2]) / RAD));
      }
      return chemin(points);
    };
    const graticule = pas => { const l = []; for (let lo = -180 + pas; lo <= 180; lo += pas) if (lo !== 0) l.push(meridien(lo)); for (let la = -90 + pas; la < 90; la += pas) if (la !== 0) l.push(parallele(la)); return l; };
    return { projeter, meridien, parallele, arc, graticule };
  }

  function tracer(lon0, lat0) {
    const g = projection(lon0, lat0, R, C);
    const L = ((Math.round(lon0) % 360) + 540) % 360 - 180;
    return {
      lignes: g.graticule(15), forts: [g.meridien(0), g.parallele(0)],
      route: g.arc(NOEUDS[0], NOEUDS[2]), encre: g.arc(NOEUDS[0], NOEUDS[1]) + g.arc(NOEUDS[1], NOEUDS[2]),
      noeuds: NOEUDS.map(p => g.projeter(p[0], p[1])).map(q => ({ x: +q.x.toFixed(1), y: +q.y.toFixed(1), v: q.v })),
      releve: 'Centre ' + Math.abs(lat0) + '°' + (lat0 >= 0 ? 'N' : 'S') + ' · ' + Math.abs(L) + '°' + (L >= 0 ? 'E' : 'O')
    };
  }

  // Signe d'un projet : un point du globe tiré de son nom. Le même nom donne toujours le même point.
  function pointDe(nom) {
    let a = 2166136261;
    for (const c of String(nom || '').trim().toLowerCase()) { a ^= c.codePointAt(0); a = Math.imul(a, 16777619); }
    a >>>= 0;
    return { lat: (a % 121) - 60, lon: ((a >>> 8) % 360) - 180, cap: (a >>> 17) % 360 };
  }
  const coordonnees = ({ lat, lon }) => String(Math.abs(lat)).padStart(2, '0') + '°' + (lat >= 0 ? 'N' : 'S') + ' · ' + String(Math.abs(lon)).padStart(3, '0') + '°' + (lon >= 0 ? 'E' : 'O');
  // Petit globe centré sur ce point, avec une route vers un point voisin. Renvoie le SVG (décoratif) et les coordonnées écrites.
  // simple : le disque et le nœud seulement (vue liste).
  function vignette(nom, { taille = 150, simple = false } = {}) {
    const p = pointDe(nom), g = projection(p.lon, p.lat, 62, 75);
    const b = [p.lon + 38 * Math.cos(p.cap * RAD), Math.max(-80, Math.min(80, p.lat + 28 * Math.sin(p.cap * RAD)))], qb = g.projeter(b[0], b[1]);
    const corps = simple ? '<circle class="node" cx="75" cy="75" r="16"/>'
      : g.graticule(30).map(d => `<path class="grat" d="${d || 'M0 0'}"/>`).join('') + `<path class="grat-strong" d="${g.meridien(0) || 'M0 0'}"/><path class="grat-strong" d="${g.parallele(0) || 'M0 0'}"/>`
        + `<path class="route" d="${g.arc([p.lon, p.lat], b) || 'M0 0'}"/><circle class="node" cx="75" cy="75" r="6"/><circle class="node-hole" cx="75" cy="75" r="2.3"/><circle class="node" cx="${qb.x.toFixed(1)}" cy="${qb.y.toFixed(1)}" r="${qb.v ? 4 : 0}"/>`;
    return { point: p, coord: coordonnees(p), svg: `<svg class="globe" viewBox="0 0 150 150" width="${taille}" height="${taille}" aria-hidden="true" focusable="false"><circle class="limb" cx="75" cy="75" r="62"/>${corps}</svg>` };
  }

  // Dessine le globe dans un <svg class="globe"> et le fait tourner lentement.
  // Options : lon, lat (centre de départ), releve (élément qui affiche le centre), anime (false : image fixe).
  // Renvoie une fonction qui arrête l'animation. Sans animation si le système demande moins de mouvement.
  function monter(svg, { lon = 8, lat = 22, releve = null, anime = true } = {}) {
    const NS = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); svg.appendChild(e); return e; };
    svg.setAttribute('viewBox', '0 0 1000 1000'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    svg.textContent = '';
    el('circle', { class: 'limb', cx: C, cy: C, r: R });
    const g0 = tracer(lon, lat);
    const fins = g0.lignes.map(() => el('path', { class: 'grat' })), forts = g0.forts.map(() => el('path', { class: 'grat-strong' }));
    const encre = el('path', { class: 'route encre' }), route = el('path', { class: 'route' });
    const noeuds = g0.noeuds.map(() => [el('circle', { class: 'node' }), el('circle', { class: 'node-hole' })]);
    const dessiner = l => {
      const g = tracer(l, lat);
      g.lignes.forEach((d, i) => fins[i].setAttribute('d', d || 'M0 0')); g.forts.forEach((d, i) => forts[i].setAttribute('d', d || 'M0 0'));
      encre.setAttribute('d', g.encre || 'M0 0'); route.setAttribute('d', g.route || 'M0 0');
      g.noeuds.forEach((n, i) => { noeuds[i][0].setAttribute('cx', n.x); noeuds[i][0].setAttribute('cy', n.y); noeuds[i][0].setAttribute('r', n.v ? 9 : 0); noeuds[i][1].setAttribute('cx', n.x); noeuds[i][1].setAttribute('cy', n.y); noeuds[i][1].setAttribute('r', n.v ? 3.5 : 0); });
      if (releve) releve.textContent = g.releve;
    };
    dessiner(lon);
    const calme = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!anime || calme) return () => {};
    // Un tour en cinq minutes ; en pause quand l'onglet n'est pas visible ou que le globe a quitté la page.
    const minuteur = setInterval(() => { if (!svg.isConnected) { clearInterval(minuteur); return; } if (document.hidden) return; lon = (lon + 0.12) % 360; dessiner(lon); }, 100);
    return () => clearInterval(minuteur);
  }

  const API = { tracer, monter, vignette, pointDe, coordonnees, NOEUDS };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasGlobe = API;
})(typeof window !== 'undefined' ? window : globalThis);
