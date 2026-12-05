// Atlas — faces d'équipements réalistes pour la vue physique (baie et topologie).
// Dessine en SVG la façade 19 pouces d'un switch, routeur, pare-feu, serveur, stockage,
// panneau de brassage, HSM ou passe-câbles, avec la position exacte de chaque port
// pour y accrocher les câbles. Aucune image, aucune dépendance.
//
//   const f = AtlasFaces.dessiner({ type: 'switch', nom: 'sw-core-01', ports: 48, sfp: 4 },
//                                 { face: 'cablage', etat: { '3': 'actif', '9': 'off' } });
//   f.svg   → '<g class="eq">…</g>' (origine en haut à gauche)
//   f.w, f.h → taille en px (1U = AtlasFaces.U px de haut, largeur AtlasFaces.L)
//   f.ports → { '3': { x, y, label: 'Gi0/3', cote: 'haut'|'bas' }, … }
//
// États de port : 'libre' (défaut), 'relie' (câble branché, LED verte), 'actif' (trafic, LED ambre
// clignotante), 'erreur' (LED rouge + croix), 'off' (désactivé). La couleur n'est jamais seule :
// 'erreur' et 'off' ajoutent un signe, et l'Inspecteur liste l'état en texte.
(function (racine) {
  'use strict';
  var U = 34, L = 600, OREILLE = 18;
  var C = {
    corps: '#2A313C', facade: '#1F252E', oreille: '#A7B1BF', vis: '#5E6876', trou: '#0D1015',
    bord: '#566173', cage: '#B9C2CE', texte: '#C9D2DE', texteDoux: '#8B97A8',
    vert: '#3DDC84', ambre: '#F5B83D', rouge: '#F0606D', eteint: '#3A424E', baie: '#3B4452', grille: '#252C36'
  };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function f(n) { return Math.round(n * 10) / 10; }
  function rect(x, y, w, h, fill, extra) { return '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(w) + '" height="' + f(h) + '" fill="' + fill + '"' + (extra || '') + '/>'; }
  function texte(x, y, t, taille, fill, extra) { return '<text x="' + f(x) + '" y="' + f(y) + '" font-family="JetBrains Mono, ui-monospace, monospace" font-size="' + taille + '" fill="' + (fill || C.texte) + '"' + (extra || '') + '>' + esc(t) + '</text>'; }

  // Châssis : façade, oreilles avec vis, poignée facultative.
  function chassis(u, nom, modele) {
    var h = u * U, s = '';
    s += rect(0, 0, L, h, C.corps, ' rx="2"');
    s += rect(OREILLE, 1, L - 2 * OREILLE, h - 2, C.facade, ' rx="1.5"');
    [0, L - OREILLE].forEach(function (x) {
      s += rect(x, 0, OREILLE, h, C.oreille, ' rx="2"');
      for (var i = 0; i < u; i++) s += '<circle cx="' + (x + OREILLE / 2) + '" cy="' + (i * U + U / 2) + '" r="3" fill="' + C.vis + '"/><path d="M' + (x + OREILLE / 2 - 1.8) + ' ' + (i * U + U / 2) + 'h3.6" stroke="' + C.trou + '" stroke-width=".8"/>';
    });
    s += texte(OREILLE + 8, 11, nom, 8, C.texte, ' font-weight="700"');
    if (modele) s += texte(OREILLE + 8, 21, modele, 6.5, C.texteDoux);
    return s;
  }
  function led(x, y, etat, r) {
    var col = etat === 'relie' ? C.vert : etat === 'actif' ? C.ambre : etat === 'erreur' ? C.rouge : C.eteint;
    return '<circle class="led' + (etat === 'actif' ? ' led-actif' : '') + '" cx="' + f(x) + '" cy="' + f(y) + '" r="' + (r || 1.6) + '" fill="' + col + '"/>';
  }
  // Prise RJ45 vue de face (encoche en haut ou en bas), LED au-dessus.
  function rj45(x, y, etat, retourne) {
    var w = 13, h = 10, s = '';
    s += rect(x, y, w, h, C.trou, ' rx="1" stroke="' + C.bord + '" stroke-width=".7"');
    s += rect(x + 4, retourne ? y + h - 2.2 : y, 5, 2.2, C.bord);
    if (etat === 'off') s += '<path d="M' + (x + 3) + ' ' + (y + 3) + 'l7 4M' + (x + 10) + ' ' + (y + 3) + 'l-7 4" stroke="' + C.texteDoux + '" stroke-width="1"/>';
    if (etat === 'erreur') s += '<path d="M' + (x + 3) + ' ' + (y + 2) + 'l7 6M' + (x + 10) + ' ' + (y + 2) + 'l-7 6" stroke="' + C.rouge + '" stroke-width="1.2"/>';
    s += led(x + w / 2, retourne ? y + h + 3 : y - 3, etat);
    return { svg: s, cx: x + w / 2, cy: y + h / 2 };
  }
  function sfp(x, y, etat) {
    var s = rect(x, y, 16, 11, C.cage, ' rx="1"') + rect(x + 2, y + 2, 12, 7, C.trou, ' rx=".5"') + led(x + 8, y - 3, etat);
    return { svg: s, cx: x + 8, cy: y + 5.5 };
  }
  function etatDe(opts, id) { return (opts.etat && opts.etat[id]) || 'libre'; }

  var DESSINS = {
    // Switch : ports par paires haut/bas comme sur un vrai switch, cages SFP à droite, console.
    'switch': function (eq, o) {
      var n = eq.ports || 24, nsfp = eq.sfp == null ? 4 : eq.sfp, u = 1, s = chassis(u, eq.nom, eq.modele), P = {};
      var x0 = 150, pas = 13.4, groupe = 12;
      s += led(OREILLE + 108, 10, 'relie', 1.8) + texte(OREILLE + 112, 12.5, 'SYS', 5.5, C.texteDoux);
      s += led(OREILLE + 108, 22, 'relie', 1.8) + texte(OREILLE + 112, 24.5, 'PWR', 5.5, C.texteDoux);
      for (var i = 1; i <= n; i++) {
        var col = Math.floor((i - 1) / 2), haut = i % 2 === 1;
        var x = x0 + col * pas + Math.floor(col / (groupe / 2)) * 6;
        var y = haut ? 6 : 18;
        var p = rj45(x, y, etatDe(o, String(i)), !haut);
        s += p.svg; P[String(i)] = { x: p.cx, y: haut ? 0 : U, label: 'Gi0/' + i, cote: haut ? 'haut' : 'bas' };
      }
      var xs = L - OREILLE - 12 - nsfp * 20;
      for (var k = 1; k <= nsfp; k++) {
        var q = sfp(xs + (k - 1) * 20, 14, etatDe(o, 'sfp' + k));
        s += q.svg; P['sfp' + k] = { x: q.cx, y: U, label: 'Te0/' + k + ' (SFP+)', cote: 'bas' };
      }
      return { u: u, svg: s, ports: P };
    },
    // Panneau de brassage : 24 prises numérotées sur une rangée.
    'brassage': function (eq, o) {
      var n = eq.ports || 24, s = chassis(1, eq.nom, eq.modele), P = {}, x0 = 120, pas = (L - OREILLE - 16 - x0) / n;
      for (var i = 1; i <= n; i++) {
        var x = x0 + (i - 1) * pas, p = rj45(x, 14, etatDe(o, String(i)), false);
        s += p.svg + texte(x + 6.5, 32, String(i), 5.5, C.texteDoux, ' text-anchor="middle"');
        P[String(i)] = { x: p.cx, y: 0, label: 'Prise ' + i, cote: 'haut' };
      }
      return { u: 1, svg: s, ports: P };
    },
    // Routeur : WAN (x2), LAN (x4), SFP, console, USB.
    'routeur': function (eq, o) {
      var s = chassis(1, eq.nom, eq.modele), P = {}, x = 230;
      s += led(OREILLE + 98, 10, 'relie', 1.8) + texte(OREILLE + 102, 12.5, 'PWR', 5.5, C.texteDoux);
      var liste = [['wan0', 'WAN 0'], ['wan1', 'WAN 1'], null, ['lan1', 'LAN 1'], ['lan2', 'LAN 2'], ['lan3', 'LAN 3'], ['lan4', 'LAN 4']];
      liste.forEach(function (d) {
        if (!d) { x += 14; return; }
        var p = rj45(x, 12, etatDe(o, d[0]), false); s += p.svg + texte(x + 6.5, 31, d[1], 5, C.texteDoux, ' text-anchor="middle"');
        P[d[0]] = { x: p.cx, y: 0, label: d[1], cote: 'haut' }; x += 26;
      });
      var q = sfp(x + 8, 12, etatDe(o, 'sfp1')); s += q.svg; P.sfp1 = { x: q.cx, y: U, label: 'SFP', cote: 'bas' };
      var c = rj45(L - OREILLE - 40, 12, etatDe(o, 'console'), false); s += c.svg + texte(L - OREILLE - 33.5, 31, 'CON', 5, C.texteDoux, ' text-anchor="middle"');
      P.console = { x: c.cx, y: 0, label: 'Console', cote: 'haut' };
      return { u: 1, svg: s, ports: P };
    },
    // Pare-feu : ports nommés par zone, HA et MGMT séparés, petit écran.
    'parefeu': function (eq, o) {
      var s = chassis(1, eq.nom, eq.modele), P = {}, x = 210;
      s += rect(OREILLE + 96, 7, 52, 20, '#0F2A1C', ' rx="2" stroke="' + C.bord + '" stroke-width=".6"') + texte(OREILLE + 100, 19.5, 'HA·OK', 7, C.vert);
      var liste = (eq.interfaces || ['wan', 'dmz', 'lan1', 'lan2', 'lan3', 'lan4']).concat([null, 'ha', 'mgmt']);
      var NOM = { wan: 'WAN', dmz: 'DMZ', ha: 'HA', mgmt: 'MGMT' };
      liste.forEach(function (id) {
        if (!id) { x += 16; return; }
        var lab = NOM[id] || id.toUpperCase().replace('LAN', 'LAN ');
        var p = rj45(x, 12, etatDe(o, id), false); s += p.svg + texte(x + 6.5, 31, lab, 5, C.texteDoux, ' text-anchor="middle"');
        P[id] = { x: p.cx, y: 0, label: lab, cote: 'haut' }; x += 26;
      });
      return { u: 1, svg: s, ports: P };
    },
    // Serveur : face avant = baies de disques ; face câblage (arrière) = cartes réseau, BMC, alimentations.
    'serveur': function (eq, o) {
      var u = eq.u || 1, h = u * U, s = chassis(u, eq.nom, eq.modele), P = {};
      if (o.face === 'avant') {
        var nb = u === 1 ? 8 : 12, larg = u === 1 ? 34 : 44, haut = u === 1 ? 24 : h - 12;
        if (u === 1) for (var i = 0; i < nb; i++) { var x = 140 + i * (larg + 4); s += rect(x, 5, larg, haut, '#323B48', ' rx="1.5" stroke="' + C.bord + '" stroke-width=".6"') + rect(x + 3, 8, larg - 6, 3, C.grille) + led(x + larg - 5, haut + 1, 'relie', 1.3); }
        else for (var j = 0; j < 4; j++) for (var r = 0; r < 3; r++) { var x2 = 140 + j * 98, y2 = 5 + r * ((h - 10) / 3); s += rect(x2, y2, 92, (h - 10) / 3 - 3, '#323B48', ' rx="1.5" stroke="' + C.bord + '" stroke-width=".6"') + led(x2 + 86, y2 + 5, 'relie', 1.3); }
        s += '<circle cx="' + (L - OREILLE - 22) + '" cy="' + (h / 2) + '" r="6" fill="' + C.trou + '" stroke="' + C.vert + '" stroke-width="1.4"/>';
        return { u: u, svg: s, ports: P };
      }
      var nic = eq.nic || 2, x0 = 150;
      for (var k = 0; k < nic; k++) {
        var id = 'eth' + k, p = rj45(x0 + k * 22, 8, etatDe(o, id), false);
        s += p.svg + texte(x0 + k * 22 + 6.5, 27, id, 5, C.texteDoux, ' text-anchor="middle"'); P[id] = { x: p.cx, y: 0, label: id, cote: 'haut' };
      }
      var b = rj45(x0 + nic * 22 + 18, 8, etatDe(o, 'bmc'), false);
      s += b.svg + texte(x0 + nic * 22 + 24.5, 27, 'BMC', 5, C.texteDoux, ' text-anchor="middle"'); P.bmc = { x: b.cx, y: 0, label: 'BMC (hors bande)', cote: 'haut' };
      for (var a = 0; a < 2; a++) { var xa = L - OREILLE - 150 + a * 70; s += rect(xa, 5, 62, h - 10, '#323B48', ' rx="1.5" stroke="' + C.bord + '" stroke-width=".6"') + rect(xa + 6, h / 2 - 5, 14, 10, C.trou, ' rx="1"') + led(xa + 52, h / 2, 'relie', 1.4) + texte(xa + 26, h / 2 + 2.5, 'PSU' + (a + 1), 5.5, C.texteDoux); }
      return { u: u, svg: s, ports: P };
    },
    // Stockage : face avant = 12 baies 3,5" ; arrière = deux contrôleurs avec ports 10 Gb/s.
    'stockage': function (eq, o) {
      var u = eq.u || 2, h = u * U, s = chassis(u, eq.nom, eq.modele), P = {};
      if (o.face === 'avant') {
        for (var j = 0; j < 4; j++) for (var r = 0; r < 3; r++) { var x = 140 + j * 98, y = 5 + r * ((h - 10) / 3); s += rect(x, y, 92, (h - 10) / 3 - 3, '#323B48', ' rx="1.5" stroke="' + C.bord + '" stroke-width=".6"') + led(x + 86, y + 5, 'relie', 1.3); }
        return { u: u, svg: s, ports: P };
      }
      for (var c = 1; c <= 2; c++) {
        var xc = 140 + (c - 1) * 200, yc = 6 + (c - 1) * 0;
        s += rect(xc, yc, 184, h - 12, '#323B48', ' rx="2" stroke="' + C.bord + '" stroke-width=".6"') + texte(xc + 6, yc + 11, 'CTRL ' + (c === 1 ? 'A' : 'B'), 6, C.texte);
        for (var k = 1; k <= 2; k++) { var q = sfp(xc + 70 + (k - 1) * 26, yc + 22, etatDe(o, 'c' + c + 'p' + k)); s += q.svg; P['c' + c + 'p' + k] = { x: q.cx, y: h, label: 'Contrôleur ' + (c === 1 ? 'A' : 'B') + ' · port ' + k, cote: 'bas' }; }
        var m = rj45(xc + 150, yc + 22, etatDe(o, 'c' + c + 'mgmt'), false); s += m.svg; P['c' + c + 'mgmt'] = { x: m.cx, y: 0, label: 'Contrôleur ' + (c === 1 ? 'A' : 'B') + ' · gestion', cote: 'haut' };
      }
      return { u: u, svg: s, ports: P };
    },
    // HSM : boîtier scellé, lecteur de carte, deux ports.
    'hsm': function (eq, o) {
      var s = chassis(1, eq.nom, eq.modele), P = {};
      s += rect(200, 10, 60, 14, C.trou, ' rx="2" stroke="' + C.bord + '" stroke-width=".6"') + texte(205, 20, 'CARTE', 6, C.texteDoux);
      ['eth0', 'eth1'].forEach(function (id, i) { var p = rj45(300 + i * 24, 12, etatDe(o, id), false); s += p.svg; P[id] = { x: p.cx, y: 0, label: id, cote: 'haut' }; });
      return { u: 1, svg: s, ports: P };
    },
    // Passe-câbles (organiseur 1U).
    'passecables': function (eq) {
      var s = chassis(1, eq.nom || 'Passe-câbles', '');
      for (var i = 0; i < 5; i++) s += rect(130 + i * 88, 7, 70, 20, C.grille, ' rx="4" stroke="' + C.bord + '" stroke-width=".6"');
      return { u: 1, svg: s, ports: {} };
    },
    // Emplacement vide (obturateur).
    'vide': function (eq) {
      var u = eq.u || 1, h = u * U;
      return { u: u, svg: rect(OREILLE, 0, L - 2 * OREILLE, h, '#171C23', ' stroke="' + C.grille + '" stroke-width="1"'), ports: {} };
    }
  };
  DESSINS.autre = DESSINS.serveur;

  /** Dessine un équipement. opts : { face: 'cablage' | 'avant', etat: { idPort: état } } */
  function dessiner(eq, opts) {
    opts = opts || {};
    var d = (DESSINS[eq.type] || DESSINS.autre)(eq, opts);
    return { svg: '<g class="eq eq-' + esc(eq.type) + '">' + d.svg + '</g>', w: L, h: d.u * U, u: d.u, ports: d.ports };
  }

  /**
   * Câble (cordon de brassage) entre deux ports, en coordonnées absolues.
   * Sort perpendiculairement à la façade et boucle vers le passe-câbles latéral (couloir « couloir »).
   */
  function cable(A, B, couloir, cote) {
    var sa = A.cote === 'bas' ? 1 : -1, sb = B.cote === 'bas' ? 1 : -1;
    var xc = cote === 'gauche' ? -24 - couloir * 7 : L + 24 + couloir * 7;
    var ya = A.y + sa * 10, yb = B.y + sb * 10;
    return 'M' + f(A.x) + ' ' + f(A.y) + ' C' + f(A.x) + ' ' + f(ya) + ' ' + f(xc) + ' ' + f(ya) + ' ' + f(xc) + ' ' + f((ya + yb) / 2) +
      ' S' + f(B.x) + ' ' + f(yb) + ' ' + f(B.x) + ' ' + f(B.y);
  }

  /** Baie : cadre, numéros d'unités, équipements placés par unité (u haute = 42). */
  function baie(def, opts) {
    var hautU = def.haut || 42, basU = def.bas || 1, n = hautU - basU + 1, marge = 30, H = n * U;
    var s = '<g class="baie">' + rect(-marge, -20, L + 2 * marge, H + 40, C.baie, ' rx="6"') + rect(-6, -2, L + 12, H + 4, '#14181E');
    for (var u = hautU; u >= basU; u--) { var y = (hautU - u) * U; s += texte(-marge + 6, y + U / 2 + 3, String(u).padStart(2, '0'), 7, C.texteDoux); s += texte(L + marge - 18, y + U / 2 + 3, String(u).padStart(2, '0'), 7, C.texteDoux); }
    s += texte(-marge + 6, -7, def.nom || 'Baie', 8, C.texte, ' font-weight="700"') + '</g>';
    var places = {}, occ = {};
    (def.equipements || []).forEach(function (eq) {
      var d = dessiner(eq, { face: opts && opts.face, etat: eq.etat });
      var y = (hautU - eq.position - d.u + 1) * U;
      s += '<g transform="translate(0,' + y + ')" data-eq="' + esc(eq.id) + '">' + d.svg + '</g>';
      var abs = {}; Object.keys(d.ports).forEach(function (k) { var p = d.ports[k]; abs[k] = { x: p.x, y: y + p.y, label: p.label, cote: p.cote }; });
      places[eq.id] = { y: y, h: d.h, ports: abs };
      for (var i = 0; i < d.u; i++) occ[eq.position + i] = true;
    });
    for (var v = basU; v <= hautU; v++) if (!occ[v]) s += '<g transform="translate(0,' + ((hautU - v) * U) + ')">' + DESSINS.vide({ u: 1 }).svg + '</g>';
    return { svg: s, w: L, h: H, places: places };
  }

  var API = { U: U, L: L, COULEURS: C, dessiner: dessiner, cable: cable, baie: baie, TYPES: Object.keys(DESSINS) };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasFaces = API;
})(typeof window !== 'undefined' ? window : globalThis);
