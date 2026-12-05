// Export complet d'un diagramme vers un classeur : une feuille par sujet.
// feuilles(P) renvoie [{ nom, entete, largeurs, lignes }], la forme attendue par AtlasXlsx.ecrireXlsx.
// Les feuilles « Flux », « Équipements », « Câblage » et « À vérifier » reprennent les titres du modèle d'import.
// pointDe(x) lit un point ouvert, écrit comme un texte (ancienne forme) ou comme { t, clos }.
(function (racine) {
  'use strict';
  const net = s => String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const STATUT = { ferme: 'fermé', demande: 'demandé', 'a-confirmer': 'à confirmer', 'a-definir': 'à définir', optionnel: 'optionnel', repli: 'repli', prevu: 'prévu' };
  const TYPES = { serveur: 'Serveur', switch: 'Switch', parefeu: 'Pare-feu', routeur: 'Routeur', stockage: 'Stockage', hsm: 'HSM', autre: 'Autre' };
  const pointDe = x => (x && typeof x === 'object') ? { t: net(x.t), clos: x.clos === true } : { t: net(x), clos: false };
  const pointsDe = P => (Array.isArray(P && P.ecarts) ? P.ecarts : []).map(pointDe).filter(p => p.t);

  function feuilles(P, opts) {
    opts = opts || {};
    const R = racine.ArchRegles || (typeof require === 'function' ? require('./regles.js') : null);
    const N = P.N || [], E = P.E || [], TIER = P.TIER || {}, D = P.D || {}, PHYS = P.PHYS || {}, SCN = P.SCN || {};
    const nom = new Map(N.map(n => [n.id, net(n.l) || n.id]));
    const couche = t => net((TIER[t] || {}).n) || '';
    const categorie = c => { const f = (P.filtres || []).find(f => (f.cats || []).includes(c)); return f ? net(f.label) : (c || ''); };
    const deg = new Map(); E.forEach(e => [e.s, e.t].forEach(id => deg.set(id, (deg.get(id) || 0) + 1)));
    const points = pointsDe(P), ouverts = points.filter(p => !p.clos).length;
    const zooms = P.zooms && typeof P.zooms === 'object' ? Object.keys(P.zooms).length : 0;
    const F = [];
    F.push({ nom: 'Projet', largeurs: [28, 70], lignes: [
      ['Diagramme', net(P.nom)], ['État', { production: 'En production', cible: 'Architecture cible', archive: 'Archive' }[P.statut] || ''], ['Mise à jour', P.maj || ''],
      ['Exporté le', opts.date || new Date().toISOString().slice(0, 10)], ['Mention de diffusion', opts.diffusion || ''], [],
      ['Cartes', N.length], ['Liens', E.length], ['Couches', Object.keys(TIER).length], ['Simulations', Object.keys(SCN).length], ['Équipements', Object.keys(PHYS).length],
      ['Points ouverts', ouverts], ['Points clos', points.length - ouverts],
      ...(zooms ? [['Zones détaillées', zooms]] : []), [],
      ...(P.sources || []).map((s, i) => [i ? '' : 'Sources', net(s && typeof s === 'object' ? s.t + (s.url ? ' (' + s.url + ')' : '') : s)]),
      ...(P.ref && (P.ref.commit || P.ref.depot) ? [['Code décrit', [P.ref.depot, P.ref.branche, P.ref.commit].filter(Boolean).map(net).join(' · ')]] : []),
    ] });
    F.push({ nom: 'Flux', entete: 1, largeurs: [24, 24, 16, 14, 22, 50, 14], lignes: [['Source', 'Destination', 'Port(s)', 'Protocole', 'Catégorie', 'Usage', 'Statut'],
      ...E.map(e => [nom.get(e.s) || e.s, nom.get(e.t) || e.t, net(e.p), net(e.proto), categorie(e.c), net(e.r), STATUT[e.statut || (e.ferme ? 'ferme' : '')] || ''])] });
    F.push({ nom: 'Cartes', entete: 1, largeurs: [24, 28, 20, 44, 24, 20, 8, 40], lignes: [['Carte', 'Sous-titre', 'Couche', 'Rôle', 'Ports', 'Hébergée sur', 'Liens', 'Vigilance'],
      ...N.map(n => { const d = D[n.id] || {}; return [net(n.l), net(n.s), couche(n.t), net(d.role), net(d.ports), n.hote && PHYS[n.hote] ? net(PHYS[n.hote].name) : '', deg.get(n.id) || 0, d.note && d.note !== '—' ? net(d.note) : '']; })] });
    if (P.matrice && Array.isArray(P.matrice.sections) && P.matrice.sections.length)
      F.push({ nom: 'Matrice', entete: 1, largeurs: [26, 12, 10, 22, 22, 60], lignes: [['Section', 'Port', 'Proto', 'Source', 'Destination', 'Usage'],
        ...P.matrice.sections.flatMap(s => (s.lignes || []).map(l => [net(s.titre), ...[0, 1, 2, 3, 4].map(i => net(l[i]))]))] });
    if (Object.keys(SCN).length)
      F.push({ nom: 'Simulations', entete: 1, largeurs: [24, 8, 20, 60, 50, 30], lignes: [['Simulation', 'Étape', 'Date (UTC)', 'Ce qui se passe', 'Liens allumés', 'Cartes en alerte'],
        ...Object.values(SCN).flatMap(s => (s.steps || []).map((st, i) => [net(s.name), i + 1, st.t ? String(st.t).replace('T', ' ').slice(0, 16) : '', net(st.d),
          (st.e || []).map(k => { const [a, b] = String(k).split('>'); return (nom.get(a) || a) + ' → ' + (nom.get(b) || b); }).join(' ; '), (st.n || []).map(id => nom.get(id) || id).join(' ; ')]))] });
    if (Object.keys(PHYS).length) {
      const Ph = racine.AtlasPhysique || (typeof require === 'function' ? require('./physique.js') : null);
      const baies = Ph ? Ph.baies(P) : [], placeDe = new Map(baies.flatMap(b => b.equipements.map(e => [e.id, { baie: b.id, position: e.position, u: e.u }])));
      if (baies.length) F.push({ nom: 'Baies', entete: 1, largeurs: [10, 22, 20, 12], lignes: [['Baie', 'Nom', 'Salle', 'Hauteur (U)'], ...baies.map(b => [b.id, b.nom, b.salle || '', b.haut])] });
      F.push({ nom: 'Équipements', entete: 1, largeurs: [22, 12, 20, 8, 14, 40, 26, 8, 12, 12], lignes: [['Équipement', 'Type', 'Site', 'Ports', 'Ports occupés', 'Description', 'Modèle', 'Baie', 'Position (U)', 'Hauteur (U)'],
        ...Object.entries(PHYS).map(([id, S]) => { const pp = R ? R.portsDe(P, id) : { total: 0, occupes: 0 }, pl = placeDe.get(id) || {}; return [net(S.name) || id, (Ph ? Ph.TYPES[S.type] : TYPES[S.type]) || 'Serveur', couche(S.tier), pp.total || '', pp.total ? pp.occupes : '', net(S.sub), net(S.modele), pl.baie || '', pl.position || '', pl.u || '']; })] });
      // Chaque câble avec ses deux ports, tels que la baie les montre (un port non précisé reçoit le premier port libre).
      const cables = Ph ? Ph.cables(P).filter(c => PHYS[c.a] && PHYS[c.b]) : [];
      if (cables.length) F.push({ nom: 'Câblage', entete: 1, largeurs: [22, 8, 22, 8, 36, 12, 10], lignes: [['Équipement A', 'Port A', 'Équipement B', 'Port B', 'Usage', 'Type', 'Longueur'],
        ...cables.map(c => [net(PHYS[c.a].name), c.pa || '', net(PHYS[c.b].name), c.pb || '', c.note, Ph.TYPES_CABLE[c.type], c.longueur])] });
    }
    // Zones détaillées : les flux visibles en entrant dans une zone.
    if (zooms) F.push({ nom: 'Zones détaillées', entete: 1, largeurs: [22, 24, 24, 16, 14, 50], lignes: [['Zone', 'Source', 'Destination', 'Port(s)', 'Catégorie', 'Usage'],
      ...Object.entries(P.zooms).flatMap(([id, Z]) => { const nz = new Map((Z.N || []).map(n => [n.id, net(n.l) || n.id])), cat = c => { const f = (Z.filtres || []).find(f => (f.cats || []).includes(c)); return f ? net(f.label) : (c || ''); };
        return (Z.E || []).map(e => [net(Z.lib) || nom.get(id) || id, nz.get(e.s) || e.s, nz.get(e.t) || e.t, net(e.p), cat(e.c), net(e.r)]); })] });
    F.push({ nom: 'À vérifier', entete: 1, largeurs: [80, 12], lignes: [['Point', 'État'], ...points.map(p => [p.t, p.clos ? 'Clos' : 'Ouvert'])] });
    return F;
  }

  // ---------- Flux en CSV : une ligne par lien, séparateur « ; », lisible par un tableur ----------
  function versCsv(P) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    return '﻿' + feuilles(P).find(f => f.nom === 'Flux').lignes.map(l => l.map(q).join(';')).join('\r\n') + '\r\n';
  }

  // ---------- Mermaid : un organigramme, une couche par sous-graphe ----------
  const STATUT_LIB = STATUT;
  function versMermaid(P) {
    const N = P.N || [], E = P.E || [], TIER = P.TIER || {};
    const txt = s => net(s).replace(/["`]/g, "'").replace(/[\[\]{}|<>]/g, ' ').replace(/\s+/g, ' ').trim();
    const cle = new Map(N.map((n, i) => [n.id, 'n' + (i + 1)]));
    const L = ['%% ' + txt(P.nom || 'Atlas') + ' — exporté d\'Atlas', 'flowchart TB'];
    Object.entries(TIER).forEach(([t, c], i) => {
      const cartes = N.filter(n => n.t === t); if (!cartes.length) return;
      L.push('  subgraph c' + (i + 1) + ' ["' + (txt(c.n) || 'Couche') + '"]');
      cartes.forEach(n => L.push('    ' + cle.get(n.id) + '["' + (txt(n.l) || n.id) + (txt(n.s) ? '<br/>' + txt(n.s) : '') + '"]'));
      L.push('  end');
    });
    N.filter(n => !TIER[n.t]).forEach(n => L.push('  ' + cle.get(n.id) + '["' + (txt(n.l) || n.id) + '"]'));
    E.forEach(e => {
      if (!cle.has(e.s) || !cle.has(e.t)) return;
      const st = e.statut || (e.ferme ? 'ferme' : ''), eti = [txt(e.p), st ? STATUT_LIB[st] : ''].filter(Boolean).join(' · ');
      // Un flux qui n'est pas en service est tracé en pointillés, et son statut est écrit.
      L.push('  ' + cle.get(e.s) + (st ? ' -.->' : ' -->') + (eti ? '|"' + eti + '"|' : '') + ' ' + cle.get(e.t));
    });
    return L.join('\n') + '\n';
  }

  // ---------- draw.io : formes aux positions du schéma, couches en fond, liens avec leurs points de passage ----------
  const COULEURS = { '--internet': '#4D7BB0', '--edge': '#2F6FB5', '--app': '#156F69', '--data': '#2F7347', '--ad': '#5F6B7E', '--wan': '#8A6115', '--accent': '#8A6115', '--fw': '#B3323F', '--danger': '#B3323F', '--primary': '#1F5FAD' };
  const hexa = c => { const m = /var\((--[\w-]+)\)/.exec(String(c || '')); const v = m ? COULEURS[m[1]] : String(c || ''); return /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#5F6B7E'; };
  function versDrawio(P) {
    const N = P.N || [], E = P.E || [], TIER = P.TIER || {}, W = (P.view && P.view.w) || 1240;
    const x = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
    const C = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>'];
    (P.BANDS || []).forEach((b, i) => { const t = TIER[b.t]; if (!t) return;
      C.push(`<mxCell id="couche${i + 1}" value="${x(net(t.n))}" style="rounded=1;arcSize=3;dashed=1;fillColor=none;strokeColor=${hexa(t.c)};fontColor=${hexa(t.c)};align=left;verticalAlign=top;spacingLeft=10;spacingTop=4;fontStyle=1;fontSize=11;" vertex="1" connectable="0" parent="1"><mxGeometry x="20" y="${Math.round(b.y0)}" width="${Math.round(W - 40)}" height="${Math.round(b.y1 - b.y0)}" as="geometry"/></mxCell>`); });
    const ids = new Map(N.map((n, i) => [n.id, 'carte' + (i + 1)]));
    N.forEach(n => { const w = n.w || 150, h = n.h || 50, c = hexa((TIER[n.t] || {}).c);
      C.push(`<mxCell id="${ids.get(n.id)}" value="${x('<b>' + net(n.l).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</b>' + (net(n.s) ? '<br>' + net(n.s).replace(/&/g, '&amp;').replace(/</g, '&lt;') : ''))}" style="rounded=1;arcSize=12;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=${c};fontSize=11;" vertex="1" parent="1"><mxGeometry x="${Math.round(n.x - w / 2)}" y="${Math.round(n.y - h / 2)}" width="${Math.round(w)}" height="${Math.round(h)}" as="geometry"/></mxCell>`); });
    E.forEach((e, i) => { if (!ids.has(e.s) || !ids.has(e.t)) return;
      const st = e.statut || (e.ferme ? 'ferme' : ''), eti = [net(e.p), st ? STATUT[st] : ''].filter(Boolean).join(' · ');
      const points = Array.isArray(e.via) && e.via.length ? `<Array as="points">${e.via.map(p => `<mxPoint x="${Math.round(p[0])}" y="${Math.round(p[1])}"/>`).join('')}</Array>` : '';
      C.push(`<mxCell id="lien${i + 1}" value="${x(eti)}" style="edgeStyle=none;rounded=1;html=1;endArrow=block;strokeColor=#7F8EA3;fontSize=10;${st ? 'dashed=1;' : ''}" edge="1" parent="1" source="${ids.get(e.s)}" target="${ids.get(e.t)}"><mxGeometry relative="1" as="geometry">${points}</mxGeometry></mxCell>`); });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<mxfile host="Atlas"><diagram name="${x(net(P.nom) || 'Atlas')}" id="atlas"><mxGraphModel dx="0" dy="0" grid="1" gridSize="8" page="0"><root>\n${C.join('\n')}\n</root></mxGraphModel></diagram></mxfile>\n`;
  }

  // ---------- Géométrie commune : cadre du schéma, bord d'une carte vers une autre ----------
  const xml = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const boite = n => ({ x: n.x - (n.w || 150) / 2, y: n.y - (n.h || 50) / 2, w: n.w || 150, h: n.h || 50 });
  function cadre(P) {
    const N = P.N || [], W = (P.view && P.view.w) || 1240;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const voir = (a, b, c, d) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); };
    N.forEach(n => { const b = boite(n); voir(b.x, b.y, b.x + b.w, b.y + b.h); });
    (P.BANDS || []).forEach(b => { if ((P.TIER || {})[b.t]) voir(20, b.y0, W - 20, b.y1); });
    return isFinite(x0) ? { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) } : { x: 0, y: 0, w: W, h: 600 };
  }
  // Point où le segment centre → cible sort du rectangle de la carte.
  function bord(b, vx, vy) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = vx - cx, dy = vy - cy;
    if (!dx && !dy) return [cx, cy];
    const k = Math.min(dx ? (b.w / 2) / Math.abs(dx) : Infinity, dy ? (b.h / 2) / Math.abs(dy) : Infinity);
    return [cx + dx * k, cy + dy * k];
  }
  const etiquette = e => { const st = e.statut || (e.ferme ? 'ferme' : ''); return [net(e.p), st ? STATUT[st] : ''].filter(Boolean).join(' · '); };

  // ---------- Excalidraw : couches, cartes avec leur texte, flèches accrochées aux cartes ----------
  // Les identifiants et les graines sont stables : deux exports du même schéma donnent le même fichier.
  function versExcalidraw(P) {
    const N = P.N || [], E = P.E || [], TIER = P.TIER || {}, W = (P.view && P.view.w) || 1240, el = [];
    let graine = 1;
    const base = (id, type, x, y, w, h, o) => Object.assign({ id, type, x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h), angle: 0,
      strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100,
      groupIds: [], frameId: null, roundness: null, seed: graine++, version: 1, versionNonce: graine++, isDeleted: false, boundElements: [],
      updated: 1, link: null, locked: false }, o);
    const texte = (id, conteneur, t, x, y, w, h, taille, o) => base(id, 'text', x, y, w, h, Object.assign({ text: t, originalText: t, fontSize: taille, fontFamily: 2,
      textAlign: 'center', verticalAlign: 'middle', containerId: conteneur, lineHeight: 1.25, autoResize: true }, o));
    (P.BANDS || []).forEach((b, i) => { const t = TIER[b.t]; if (!t) return; const c = hexa(t.c);
      el.push(base('couche' + (i + 1), 'rectangle', 20, b.y0, W - 40, b.y1 - b.y0, { strokeColor: c, strokeStyle: 'dashed', roundness: { type: 3 }, locked: true }));
      el.push(texte('couche' + (i + 1) + '-nom', null, net(t.n), 32, b.y0 + 4, Math.max(60, net(t.n).length * 8), 18, 14, { strokeColor: c, textAlign: 'left', verticalAlign: 'top', locked: true })); });
    const ids = new Map(N.map((n, i) => [n.id, 'carte' + (i + 1)])), boites = new Map(N.map(n => [n.id, boite(n)]));
    const cartes = new Map();
    N.forEach(n => { const b = boites.get(n.id), id = ids.get(n.id), t = [net(n.l) || n.id, net(n.s)].filter(Boolean).join('\n');
      const r = base(id, 'rectangle', b.x, b.y, b.w, b.h, { strokeColor: hexa((TIER[n.t] || {}).c), backgroundColor: '#ffffff', roundness: { type: 3 }, boundElements: [{ id: id + '-texte', type: 'text' }] });
      const th = t.split('\n').length * 14 * 1.25;
      cartes.set(n.id, r); el.push(r, texte(id + '-texte', id, t, b.x + 4, b.y + (b.h - th) / 2, b.w - 8, th, 14)); });
    E.forEach((e, i) => { if (!ids.has(e.s) || !ids.has(e.t)) return;
      const a = boites.get(e.s), z = boites.get(e.t), via = Array.isArray(e.via) ? e.via : [];
      const p0 = bord(a, ...(via[0] || [z.x + z.w / 2, z.y + z.h / 2])), p1 = bord(z, ...(via[via.length - 1] || [a.x + a.w / 2, a.y + a.h / 2]));
      const pts = [p0, ...via, p1].map(p => [Math.round(p[0] - p0[0]), Math.round(p[1] - p0[1])]);
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), id = 'lien' + (i + 1), eti = etiquette(e), st = e.statut || (e.ferme ? 'ferme' : '');
      const f = base(id, 'arrow', p0[0], p0[1], Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), { strokeColor: '#7f8ea3', strokeStyle: st ? 'dashed' : 'solid',
        roundness: { type: 2 }, points: pts, lastCommittedPoint: null, startBinding: { elementId: ids.get(e.s), focus: 0, gap: 4 }, endBinding: { elementId: ids.get(e.t), focus: 0, gap: 4 },
        startArrowhead: null, endArrowhead: 'arrow', elbowed: false, boundElements: eti ? [{ id: id + '-texte', type: 'text' }] : [] });
      cartes.get(e.s).boundElements.push({ id, type: 'arrow' }); cartes.get(e.t).boundElements.push({ id, type: 'arrow' });
      el.push(f);
      if (eti) { const m = pts[Math.floor(pts.length / 2)], q = pts[Math.floor(pts.length / 2) - 1] || m;
        el.push(texte(id + '-texte', id, eti, p0[0] + (m[0] + q[0]) / 2 - eti.length * 3.5, p0[1] + (m[1] + q[1]) / 2 - 8, eti.length * 7, 16, 12, { strokeColor: '#5f6b7e' })); } });
    return JSON.stringify({ type: 'excalidraw', version: 2, source: 'Atlas', elements: el, appState: { viewBackgroundColor: '#ffffff', gridSize: null }, files: {} }, null, 1) + '\n';
  }

  // ---------- PowerPoint : une diapositive pour le schéma en formes natives, puis les flux en tableau ----------
  // Les cartes sont des rectangles arrondis, les liens des connecteurs accrochés aux cartes : ils suivent quand on déplace une carte.
  const EMU = 12700, LARG = 12192000, HAUT = 6858000;
  const OOXML = {
    p: 'http://schemas.openxmlformats.org/presentationml/2006/main', a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', rel: 'http://schemas.openxmlformats.org/package/2006/relationships'
  };
  const ENTETE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const espaces = `xmlns:a="${OOXML.a}" xmlns:r="${OOXML.r}" xmlns:p="${OOXML.p}"`;
  const couleur = c => hexa(c).replace('#', '').slice(0, 6).toUpperCase().padEnd(6, '0');
  const groupeVide = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const relations = l => ENTETE + `<Relationships xmlns="${OOXML.rel}">` + l.map(([id, type, cible]) => `<Relationship Id="${id}" Type="${OOXML.r}/${type}" Target="${cible}"/>`).join('') + '</Relationships>';
  const paragraphe = (t, o) => `<a:p><a:pPr algn="${o.algn || 'ctr'}"/><a:r><a:rPr lang="fr-FR" sz="${o.sz}"${o.b ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${o.c || '1A2230'}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xml(t)}</a:t></a:r></a:p>`;
  const zoneTexte = (id, nom, x, y, w, h, paras, o) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xml(nom)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.round(w)}" cy="${Math.round(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${(o && o.anchor) || 't'}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;

  function diapoSchema(P) {
    const N = P.N || [], E = P.E || [], TIER = P.TIER || {}, W = (P.view && P.view.w) || 1240, f = cadre(P);
    const marge = 380000, haut = 900000, s = Math.min((LARG - 2 * marge) / (f.w * EMU), (HAUT - haut - marge) / (f.h * EMU));
    const ox = (LARG - f.w * EMU * s) / 2, oy = haut;
    const X = v => ox + (v - f.x) * EMU * s, Y = v => oy + (v - f.y) * EMU * s, L = v => v * EMU * s;
    const taille = px => Math.round(Math.max(600, Math.min(1400, px * 75 * s)));
    const formes = [zoneTexte(2, 'Titre', marge, 300000, LARG - 2 * marge, 500000, paragraphe(net(P.nom) || 'Atlas', { sz: 2400, b: true, algn: 'l' }))];
    let id = 3;
    (P.BANDS || []).forEach(b => { const t = TIER[b.t]; if (!t) return; const c = couleur(t.c);
      formes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${xml('Couche ' + net(t.n))}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(X(20))}" y="${Math.round(Y(b.y0))}"/><a:ext cx="${Math.round(L(W - 40))}" cy="${Math.round(L(b.y1 - b.y0))}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 3000"/></a:avLst></a:prstGeom><a:noFill/><a:ln w="9525"><a:solidFill><a:srgbClr val="${c}"/></a:solidFill><a:prstDash val="dash"/></a:ln></p:spPr><p:txBody><a:bodyPr lIns="72000" tIns="36000" anchor="t"/><a:lstStyle/>${paragraphe(net(t.n), { sz: taille(11), b: true, algn: 'l', c })}</p:txBody></p:sp>`); });
    const nums = new Map(), boites = new Map(N.map(n => [n.id, boite(n)]));
    N.forEach(n => { const b = boites.get(n.id), c = couleur((TIER[n.t] || {}).c); nums.set(n.id, id);
      formes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${xml(net(n.l) || n.id)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(X(b.x))}" y="${Math.round(Y(b.y))}"/><a:ext cx="${Math.round(L(b.w))}" cy="${Math.round(L(b.h))}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="15875"><a:solidFill><a:srgbClr val="${c}"/></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="36000" tIns="18000" rIns="36000" bIns="18000" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphe(net(n.l) || n.id, { sz: taille(12), b: true })}${net(n.s) ? paragraphe(net(n.s), { sz: taille(10), c: '5F6B7E' }) : ''}</p:txBody></p:sp>`); });
    // Point d'accroche d'un rectangle : 0 haut, 1 gauche, 2 bas, 3 droite.
    const accroche = (b, vx, vy) => { const dx = vx - (b.x + b.w / 2), dy = vy - (b.y + b.h / 2);
      return Math.abs(dx) * b.h > Math.abs(dy) * b.w ? (dx > 0 ? [3, b.x + b.w, b.y + b.h / 2] : [1, b.x, b.y + b.h / 2]) : (dy > 0 ? [2, b.x + b.w / 2, b.y + b.h] : [0, b.x + b.w / 2, b.y]); };
    E.forEach(e => { if (!nums.has(e.s) || !nums.has(e.t) || e.s === e.t) return;
      const a = boites.get(e.s), z = boites.get(e.t), st = e.statut || (e.ferme ? 'ferme' : ''), eti = etiquette(e);
      const [ia, ax, ay] = accroche(a, z.x + z.w / 2, z.y + z.h / 2), [iz, zx, zy] = accroche(z, a.x + a.w / 2, a.y + a.h / 2);
      const x0 = X(Math.min(ax, zx)), y0 = Y(Math.min(ay, zy)), fl = (zx < ax ? ' flipH="1"' : '') + (zy < ay ? ' flipV="1"' : '');
      formes.push(`<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id++}" name="${xml('Lien ' + (eti || ''))}"/><p:cNvCxnSpPr><a:stCxn id="${nums.get(e.s)}" idx="${ia}"/><a:endCxn id="${nums.get(e.t)}" idx="${iz}"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${fl}><a:off x="${Math.round(x0)}" y="${Math.round(y0)}"/><a:ext cx="${Math.round(L(Math.abs(zx - ax)))}" cy="${Math.round(L(Math.abs(zy - ay)))}"/></a:xfrm><a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom><a:ln w="12700"><a:solidFill><a:srgbClr val="7F8EA3"/></a:solidFill>${st ? '<a:prstDash val="dash"/>' : ''}<a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`);
      if (eti) { const w = L(Math.max(40, eti.length * 6.5)), h = L(14);
        formes.push(zoneTexte(id++, 'Étiquette ' + eti, X((ax + zx) / 2) - w / 2, Y((ay + zy) / 2) - h / 2, w, h, paragraphe(eti, { sz: taille(9), c: '5F6B7E' }), { anchor: 'ctr' })); } });
    return formes;
  }

  function diapoTableau(titre, feuille, debut, fin) {
    const tete = feuille.lignes[0], lignes = feuille.lignes.slice(debut, fin), marge = 380000, larg = LARG - 2 * marge;
    const total = (feuille.largeurs || tete.map(() => 1)).reduce((a, b) => a + b, 0);
    const cols = (feuille.largeurs || tete.map(() => 1)).map(w => Math.round(larg * w / total));
    const cellule = (v, entete, pair) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="fr-FR" sz="${entete ? 1100 : 1000}"${entete ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${entete ? 'FFFFFF' : '1A2230'}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xml(v)}</a:t></a:r></a:p></a:txBody><a:tcPr marL="72000" marR="72000" marT="36000" marB="36000"><a:solidFill><a:srgbClr val="${entete ? '1F5FAD' : pair ? 'F3F5F8' : 'FFFFFF'}"/></a:solidFill></a:tcPr></a:tc>`;
    const rang = (l, entete, pair) => `<a:tr h="370840">${tete.map((x, j) => cellule(l[j] == null ? '' : l[j], entete, pair)).join('')}</a:tr>`;
    return [zoneTexte(2, 'Titre', marge, 300000, larg, 500000, paragraphe(titre, { sz: 2400, b: true, algn: 'l' })),
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="3" name="${xml(feuille.nom)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${marge}" y="950000"/><a:ext cx="${larg}" cy="${370840 * (lignes.length + 1)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${cols.map(w => `<a:gridCol w="${w}"/>`).join('')}</a:tblGrid>${rang(tete, true)}${lignes.map((l, i) => rang(l, false, i % 2 === 1)).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`];
  }

  // versPptx(P) renvoie les fichiers du paquet [[chemin, texte]…] ; AtlasXlsx.ecrireZip en fait le .pptx.
  function versPptx(P, opts) {
    const F = feuilles(P, opts), diapos = [diapoSchema(P)], PAR = 12, nom = net(P.nom) || 'Atlas';
    for (const [n, titre] of [['Flux', 'Flux'], ['À vérifier', 'Points à vérifier']]) {
      const f = F.find(x => x.nom === n); if (!f || f.lignes.length < 2) continue;
      const pages = Math.ceil((f.lignes.length - 1) / PAR);
      for (let k = 0; k < pages; k++) diapos.push(diapoTableau(titre + (pages > 1 ? ` (${k + 1}/${pages})` : ''), f, 1 + k * PAR, 1 + (k + 1) * PAR));
    }
    const types = 'application/vnd.openxmlformats-officedocument.presentationml.';
    const fichiers = [
      ['[Content_Types].xml', ENTETE + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        + `<Override PartName="/ppt/presentation.xml" ContentType="${types}presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${types}slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${types}slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`
        + diapos.map((d, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${types}slide+xml"/>`).join('') + '</Types>'],
      ['_rels/.rels', ENTETE + `<Relationships xmlns="${OOXML.rel}"><Relationship Id="rId1" Type="${OOXML.r}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${OOXML.r}/extended-properties" Target="docProps/app.xml"/></Relationships>`],
      ['docProps/core.xml', ENTETE + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(nom)}</dc:title><dc:creator>Atlas</dc:creator></cp:coreProperties>`],
      ['docProps/app.xml', ENTETE + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Atlas</Application><Slides>${diapos.length}</Slides></Properties>`],
      ['ppt/presentation.xml', ENTETE + `<p:presentation ${espaces} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${diapos.map((d, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${LARG}" cy="${HAUT}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`],
      ['ppt/_rels/presentation.xml.rels', relations([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'theme', 'theme/theme1.xml'], ...diapos.map((d, i) => ['rId' + (i + 3), 'slide', `slides/slide${i + 1}.xml`])])],
      ['ppt/slideMasters/slideMaster1.xml', ENTETE + `<p:sldMaster ${espaces}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${groupeVide}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`],
      ['ppt/slideMasters/_rels/slideMaster1.xml.rels', relations([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']])],
      ['ppt/slideLayouts/slideLayout1.xml', ENTETE + `<p:sldLayout ${espaces} type="blank" preserve="1"><p:cSld name="Vide"><p:spTree>${groupeVide}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`],
      ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', relations([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']])],
      ['ppt/theme/theme1.xml', ENTETE + `<a:theme xmlns:a="${OOXML.a}" name="Atlas"><a:themeElements><a:clrScheme name="Atlas">`
        + [['dk1', '1A2230'], ['lt1', 'FFFFFF'], ['dk2', '2B3442'], ['lt2', 'F3F5F8'], ['accent1', '1F5FAD'], ['accent2', '156F69'], ['accent3', '2F7347'], ['accent4', '8A6115'], ['accent5', 'B3323F'], ['accent6', '5F6B7E'], ['hlink', '1F5FAD'], ['folHlink', '5F6B7E']].map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join('')
        + '</a:clrScheme><a:fontScheme name="Atlas"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Atlas">'
        + '<a:fillStyleLst>' + '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3) + '</a:fillStyleLst><a:lnStyleLst>' + '<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)
        + '</a:lnStyleLst><a:effectStyleLst>' + '<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3) + '</a:effectStyleLst><a:bgFillStyleLst>' + '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3) + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>'],
    ];
    diapos.forEach((formes, i) => {
      fichiers.push([`ppt/slides/slide${i + 1}.xml`, ENTETE + `<p:sld ${espaces}><p:cSld><p:spTree>${groupeVide}${formes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`]);
      fichiers.push([`ppt/slides/_rels/slide${i + 1}.xml.rels`, relations([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']])]);
    });
    return fichiers;
  }

  const API = { feuilles, pointDe, pointsDe, versCsv, versMermaid, versDrawio, versExcalidraw, versPptx };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasExport = API;
})(typeof window !== 'undefined' ? window : globalThis);
