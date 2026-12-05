// Lit un dessin draw.io (diagrams.net) ou un organigramme Mermaid et le ramène à des feuilles de tableur,
// celles que lib/import.js sait déjà transformer en projet : « Flux » (Source, Destination, Port, Application)
// et « Zones » (une ligne par forme : son nom, son sous-titre, son groupe). Aucune dépendance.
//   drawioVersFeuilles(texteXml)  → Promise<{ feuilles, notes }>
//   mermaidVersFeuilles(texte)    → { feuilles, notes }
(function (racine) {
  'use strict';
  const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const sansEntites = s => String(s == null ? '' : s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
    return ENTITES[e.toLowerCase()] != null ? ENTITES[e.toLowerCase()] : m;
  });
  // Un libellé : sans balises, sans barre oblique ni virgule (l'import s'en sert pour séparer plusieurs noms).
  const libelle = s => sansEntites(String(s == null ? '' : s).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/[\/,]/g, ' ').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  // Une étiquette de trait qui ressemble à un port (443, TCP 5432, 80/443, :8080) va dans la colonne Port.
  const estPort = t => /^:?\s*((tcp|udp|icmp)\s*[\/ ]?\s*)?\d{1,5}(\s*[-\/,;]\s*\d{1,5})*(\s*\/\s*(tcp|udp))?$/i.test(String(t || '').trim());

  // « mot » : comment appeler une forme dans les notes (service, hôte, ressource…). Donné, la note sur les positions est omise.
  function versFeuilles(formes, traits, notes, avecPositions, mot) {
    // formes : Map id → { nom, groupe } ; traits : [{ s, t, texte }]
    const noms = new Map(), pris = new Map();
    for (const [id, f] of formes) {
      // Deux formes de même nom restent deux cartes : la seconde reçoit un numéro.
      let nom = f.nom || 'Forme', k = nom.toLowerCase(), n = (pris.get(k) || 0) + 1; pris.set(k, n);
      if (n > 1) nom = nom + ' (' + n + ')';
      noms.set(id, nom);
    }
    const flux = [['ID', 'Source', 'Destination', 'Port', 'Application']], relies = new Set();
    traits.forEach((e, i) => {
      if (!noms.has(e.s) || !noms.has(e.t)) return;
      relies.add(e.s); relies.add(e.t);
      // Un trait peut donner son port à part (« port ») : son texte reste alors la raison du lien.
      const brut = String(e.brut || '').replace(/\s+/g, ' ').trim(), port = estPort(brut);
      if (e.port != null) flux.push(['L' + String(i + 1).padStart(2, '0'), noms.get(e.s), noms.get(e.t), String(e.port) || '—', e.texte || '']);
      else flux.push(['L' + String(i + 1).padStart(2, '0'), noms.get(e.s), noms.get(e.t), port ? brut.replace(/^:/, '') : '—', port ? '' : e.texte]);
    });
    if (flux.length < 2) throw new Error(mot ? 'Aucun lien trouvé : il n’y a rien à importer.' : 'Aucun lien entre deux formes : il n’y a rien à importer.');
    const zones = [['Zone', 'Nom', 'Site', 'Contenu']];
    for (const [id, f] of formes) if (relies.has(id)) zones.push([noms.get(id), f.sous || '', f.groupe || 'Composants', f.role || '']);
    const seules = [...formes.keys()].filter(id => !relies.has(id)).length;
    if (seules) notes.push(mot ? seules + ' ' + mot + ' sans lien : hors du schéma.' : seules + ' forme' + (seules > 1 ? 's' : '') + ' sans lien : non reprise' + (seules > 1 ? 's' : '') + '.');
    // Positions du dessin, par nom de carte : l'import s'en sert pour garder l'ordre (haut en bas, gauche à droite).
    const positions = {};
    if (avecPositions) for (const [id, f] of formes) if (relies.has(id) && f.x != null) positions[noms.get(id)] = { x: f.x, y: f.y };
    if (!mot) notes.push(Object.keys(positions).length ? 'Les positions du dessin sont reprises dans leur ordre : couches de haut en bas, cartes de gauche à droite. Atlas aligne ensuite les cartes sur ses couches.'
      : 'Les positions du dessin ne sont pas reprises : Atlas range les cartes par couche.');
    return { feuilles: [{ nom: 'Flux', lignes: flux }, { nom: 'Zones', lignes: zones }], notes, positions };
  }

  // ---------------- draw.io ----------------
  async function degonfler(base64) {
    const bin = typeof atob === 'function' ? atob(base64) : Buffer.from(base64, 'base64').toString('binary');
    const octets = Uint8Array.from(bin, c => c.charCodeAt(0));
    const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return decodeURIComponent(await new Response(flux).text());
  }
  const attributs = txt => { const a = {}; String(txt).replace(/([\w:-]+)\s*=\s*"([^"]*)"/g, (m, k, v) => { a[k] = sansEntites(v); return m; }); return a; };

  async function drawioVersFeuilles(texte) {
    texte = String(texte || '');
    if (!/<mxfile|<mxGraphModel/.test(texte)) throw new Error('Ce fichier n’est pas un dessin draw.io.');
    const notes = [], pages = [];
    const re = /<diagram\b([^>]*)>([\s\S]*?)<\/diagram>/g;
    for (let m; (m = re.exec(texte));) pages.push({ nom: attributs(m[1]).name || 'Page', corps: m[2].trim() });
    if (!pages.length) pages.push({ nom: 'Page', corps: texte });
    let choisie = null;
    for (const p of pages) {
      if (p.corps && !p.corps.startsWith('<')) { try { p.corps = await degonfler(p.corps); } catch (x) { throw new Error('Page « ' + p.nom + ' » illisible (compression inconnue).'); } }
      p.cellules = cellules(p.corps);
      if (!choisie && p.cellules.some(c => c.edge)) choisie = p;
    }
    if (!choisie) throw new Error('Aucun lien entre deux formes dans ce dessin.');
    if (pages.length > 1) notes.push('Page lue : « ' + choisie.nom + ' ». ' + (pages.length - 1) + ' autre' + (pages.length > 2 ? 's pages ne sont pas reprises.' : ' page n’est pas reprise.'));
    const C = choisie.cellules, par = new Map(C.map(c => [c.id, c]));
    const sommets = C.filter(c => c.vertex && !(par.get(c.parent) || {}).edge);
    // Un conteneur (couloir, groupe) : une forme qui en contient d'autres. Il donne la couche, pas une carte.
    const conteneurs = new Set(sommets.filter(c => sommets.some(x => x.parent === c.id)).map(c => c.id));
    const groupeDe = c => { for (let p = par.get(c.parent), i = 0; p && i < 20; p = par.get(p.parent), i++) if (conteneurs.has(p.id) && libelle(p.value)) return libelle(p.value); return ''; };
    // Étiquettes posées sur un trait : des formes dont le parent est le trait.
    const etiquettes = new Map();
    C.filter(c => c.vertex && (par.get(c.parent) || {}).edge && libelle(c.value)).forEach(c => etiquettes.set(c.parent, ((etiquettes.get(c.parent) || '') + ' ' + c.value)));
    const traits = C.filter(c => c.edge && c.source && c.target).map(c => { const brut = sansEntites(String((c.value || '') + ' ' + (etiquettes.get(c.id) || '')).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')); return { s: c.source, t: c.target, brut, texte: libelle(brut) }; });
    const sansBout = C.filter(c => c.edge && !(c.source && c.target)).length;
    if (sansBout) notes.push(sansBout + ' trait' + (sansBout > 1 ? 's ne sont pas accrochés' : ' n’est pas accroché') + ' à deux formes : non repris.');
    const lies = new Set(); traits.forEach(e => { lies.add(e.s); lies.add(e.t); });
    const formes = new Map();
    // Position absolue du centre : la position d'une forme est donnée dans son conteneur.
    const centre = c => { let x = (c.x || 0) + (c.w || 0) / 2, y = (c.y || 0) + (c.h || 0) / 2; for (let p = par.get(c.parent), i = 0; p && i < 20; p = par.get(p.parent), i++) { x += p.x || 0; y += p.y || 0; } return { x, y }; };
    sommets.forEach(c => { if (conteneurs.has(c.id) && !lies.has(c.id)) return; const nom = libelle(c.value); if (!nom && !lies.has(c.id)) return; formes.set(c.id, Object.assign({ nom, groupe: groupeDe(c) }, c.x == null ? {} : centre(c))); });
    return versFeuilles(formes, traits, notes, true);
  }
  function cellules(xml) {
    const L = []; let enveloppe = null;
    const re = /<(mxCell|object|UserObject|mxGeometry)\b([^>]*?)(\/?)>|<\/(object|UserObject)>/g;
    for (let m; (m = re.exec(xml));) {
      if (m[4]) { enveloppe = null; continue; }
      const a = attributs(m[2]);
      // La géométrie suit sa cellule : position dans le parent, et taille.
      if (m[1] === 'mxGeometry') { const c = L[L.length - 1]; if (c && c.x == null) { c.x = +a.x || 0; c.y = +a.y || 0; c.w = +a.width || 0; c.h = +a.height || 0; } continue; }
      if (m[1] !== 'mxCell') { enveloppe = m[3] ? null : { id: a.id, value: a.label || a.value || '' }; continue; }
      L.push({ id: a.id || (enveloppe && enveloppe.id) || 'c' + L.length, value: a.value != null ? a.value : (enveloppe ? enveloppe.value : ''), parent: a.parent || '', vertex: a.vertex === '1', edge: a.edge === '1', source: a.source || '', target: a.target || '' });
    }
    return L;
  }

  // ---------------- Mermaid (organigrammes : graph, flowchart) ----------------
  const ID = '[\\p{L}\\p{N}_][\\p{L}\\p{N}_.]*';
  const FORME = '\\[\\[(.+?)\\]\\]|\\[\\((.+?)\\)\\]|\\(\\[(.+?)\\]\\)|\\(\\(\\((.+?)\\)\\)\\)|\\(\\((.+?)\\)\\)|\\{\\{(.+?)\\}\\}|\\[[\\/\\\\](.+?)[\\/\\\\]\\]|\\[(.+?)\\]|\\((.+?)\\)|\\{(.+?)\\}|>(.+?)\\]';
  const RE_NOEUD = new RegExp('^\\s*(' + ID + ')(?:' + FORME + ')?', 'u');
  const RE_LIEN = /^\s*[<xo]?(?:--\s+(.+?)\s+--+|==\s+(.+?)\s+==+|-\.\s+(.+?)\s+\.+-|--+|==+|-\.+-|~~~+)[>xo]?(?:\s*\|([^|]*)\|)?/;
  const texteMermaid = t => libelle(String(t == null ? '' : t).trim().replace(/^"([\s\S]*)"$/, '$1').replace(/^`+|`+$/g, '').replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, '$1'));

  function mermaidVersFeuilles(texte) {
    const lignes = String(texte || '').replace(/\r/g, '').split('\n').map(l => l.replace(/%%.*$/, '').trim());
    // Un fichier Markdown : on prend le premier bloc ```mermaid.
    const debut = lignes.findIndex(l => /^```\s*mermaid/i.test(l));
    const utiles = debut >= 0 ? lignes.slice(debut + 1, lignes.findIndex((l, i) => i > debut && l.startsWith('```')) > 0 ? lignes.findIndex((l, i) => i > debut && l.startsWith('```')) : undefined) : lignes;
    // Une instruction par ligne, ou plusieurs séparées par des points-virgules. La première dit le type de diagramme.
    const instructions = utiles.join('\n').split(/\n|;/).map(l => l.trim()).filter(l => l && !/^---/.test(l) && !/^(title|config)\b/i.test(l));
    const entete = instructions[0];
    if (!entete || !/^(graph|flowchart)\b/i.test(entete)) throw new Error('Seuls les organigrammes Mermaid sont lus : le texte doit commencer par « graph » ou « flowchart ».');
    const formes = new Map(), traits = [], groupes = [], notes = [];
    let ignorees = 0;
    const voir = (id, nom) => { const f = formes.get(id) || { nom: '', groupe: '' }; if (nom) f.nom = nom; if (!f.groupe && groupes.length) f.groupe = groupes[groupes.length - 1]; formes.set(id, f); return id; };
    const lireGroupe = reste => {
      const ids = [];
      for (;;) {
        const m = RE_NOEUD.exec(reste); if (!m) return null;
        ids.push(voir(m[1], texteMermaid(m.slice(2).find(x => x != null))));
        reste = reste.slice(m[0].length).replace(/^:::[\w-]+/, '');
        const et = /^\s*&/.exec(reste); if (!et) return { ids, reste }; reste = reste.slice(et[0].length);
      }
    };
    instructions.slice(1).forEach(l => {
      if (/^(classDef|class|style|linkStyle|click|direction|accTitle|accDescr)\b/.test(l)) return;
      if (/^end\b/i.test(l)) { groupes.pop(); return; }
      const sg = /^subgraph\s+(.*)$/i.exec(l);
      if (sg) { const t = /^[\w.-]+\s*\[(.+)\]$/.exec(sg[1].trim()); groupes.push(texteMermaid(t ? t[1] : sg[1]) || 'Groupe'); return; }
      let g = lireGroupe(l); if (!g) { ignorees++; return; }
      for (;;) {
        const m = RE_LIEN.exec(g.reste); if (!m) { if (g.reste.trim()) ignorees++; return; }
        const brut = String(m[1] || m[2] || m[3] || m[4] || '').trim().replace(/^"([\s\S]*)"$/, '$1');
        const suite = lireGroupe(g.reste.slice(m[0].length)); if (!suite) { ignorees++; return; }
        g.ids.forEach(s => suite.ids.forEach(t => traits.push({ s, t, brut, texte: texteMermaid(brut) })));
        g = suite;
      }
    });
    for (const [id, f] of formes) if (!f.nom) f.nom = libelle(id);
    if (ignorees) notes.push(ignorees + ' ligne' + (ignorees > 1 ? 's' : '') + ' Mermaid non comprise' + (ignorees > 1 ? 's' : '') + '.');
    return versFeuilles(formes, traits, notes);
  }

  const API = { drawioVersFeuilles, mermaidVersFeuilles, versFeuilles };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasDiagrammes = API;
})(typeof window !== 'undefined' ? window : globalThis);
