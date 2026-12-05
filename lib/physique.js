// Atlas — architecture physique : de la donnée du diagramme à la baie dessinée par lib/faces.js.
// Rien n'est dessiné ici : ce fichier range les équipements dans leur baie, donne à chaque câble ses deux ports,
// calcule l'état de chaque port et le chemin physique d'un flux. Navigateur et Node, sans dépendance.
//   AtlasPhysique.baies(P)            → [{ id, nom, haut, bas, salle, equipements: [eq pour AtlasFaces] }]
//   AtlasPhysique.cables(P)           → [{ i, a, pa, b, pb, type, note, longueur }] (ports résolus)
//   AtlasPhysique.etats(P, actifs)    → { idEquipement: { idPort: 'relie' | 'actif' | 'erreur' | 'off' } }
//   AtlasPhysique.resume(P, id)       → compteurs, alertes et câbles d'un équipement, en texte
//   AtlasPhysique.chemin(P, a, b)     → les câbles à suivre de l'équipement a à l'équipement b, ou null
//   AtlasPhysique.portsDe(P, id)      → { idPort: libellé } : les ports de la façade
(function (racine) {
  'use strict';
  const Faces = () => racine.AtlasFaces || (typeof require === 'function' ? require('./faces.js') : null);
  const TYPES = { serveur: 'Serveur', switch: 'Switch', parefeu: 'Pare-feu', routeur: 'Routeur', stockage: 'Stockage', hsm: 'HSM', brassage: 'Panneau de brassage', passecables: 'Passe-câbles', autre: 'Équipement' };
  const TYPES_CABLE = { cuivre: 'Cuivre', fibre: 'Fibre', admin: 'Hors bande' };
  const FACE = { serveur: 'serveur', switch: 'switch', parefeu: 'parefeu', routeur: 'routeur', stockage: 'stockage', hsm: 'hsm', brassage: 'brassage', passecables: 'passecables', autre: 'serveur' };
  const net = s => String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const liensCable = P => (((P.physLayout || {}).liens) || []).map((l, i) => ({ l, i })).filter(x => x.l && x.l.k === 'cable');
  const estFw = id => String(id).startsWith('fw:');

  // Un équipement, tel que lib/faces.js l'attend. Un pare-feu posé entre deux couches (FWRULES) devient une façade de pare-feu.
  function fiche(P, id) {
    if (estFw(id)) { const F = (P.FWRULES || {})[id.slice(3)]; return F ? { type: 'parefeu', name: 'fw-' + id.slice(3).toLowerCase().replace(/_/g, '-'), sub: F.name, pos: ((P.physLayout || {}).FB || []).find(f => f.id === id.slice(3)) || {} } : null; }
    return (P.PHYS || {})[id] || null;
  }
  function versEq(P, id, portsCites) {
    const S = fiche(P, id); if (!S) return null;
    const type = FACE[S.type] || 'serveur', pos = estFw(id) ? (S.pos || {}) : S;
    const court = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
    // La façade a peu de place à gauche des ports : le nom et le modèle y sont abrégés. L'Inspecteur les donne en entier.
    const eq = { id, type, nom: court(net(S.name), 20) || id, modele: court(net(S.modele || S.sub), 24), u: borne(Math.round(+pos.u) || (type === 'stockage' ? 2 : 1), 1, 4) };
    if (Number.isInteger(pos.position)) eq.position = pos.position;
    const cites = portsCites || [];
    if (type === 'switch') { eq.ports = borne(Math.round(+S.ports) || 24, 1, 48); eq.sfp = S.sfp == null ? (eq.ports >= 48 ? 4 : eq.ports >= 24 ? 2 : 0) : borne(Math.round(+S.sfp) || 0, 0, 4); }
    else if (type === 'brassage') eq.ports = borne(Math.round(+S.ports) || 24, 1, 24);
    else if (type === 'serveur') {
      // Assez de cartes réseau pour tous les câbles déclarés (ports numériques d'un ancien diagramme compris).
      const maxCite = Math.max(0, ...cites.map(p => typeof p === 'number' ? p : (/^eth(\d+)$/.exec(String(p)) ? +RegExp.$1 + 1 : 0)));
      eq.nic = borne(Math.max(Math.round(+S.nic) || 0, Math.round(+S.ports) || 0, maxCite, 2), 1, 8);
    }
    else if (type === 'parefeu' && Array.isArray(S.interfaces) && S.interfaces.length) eq.interfaces = S.interfaces.slice(0, 8).map(x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean);
    if (type !== 'stockage' && type !== 'serveur') eq.u = 1;
    return eq;
  }
  function facade(P, id, portsCites) { const F = Faces(), eq = versEq(P, id, portsCites); return eq && F ? { eq, ports: F.dessiner(eq, { face: 'cablage' }).ports } : null; }
  function portsDe(P, id) { const f = facade(P, id, citesDe(P)[id]); const o = {}; if (f) Object.keys(f.ports).forEach(k => { o[k] = f.ports[k].label; }); return o; }
  const citesDe = P => { const o = {}; liensCable(P).forEach(({ l }) => { [[l.a, l.pa], [l.b, l.pb]].forEach(([e, p]) => { if (p != null) (o[e] = o[e] || []).push(p); }); }); return o; };

  // Port déclaré → identifiant de port sur la façade. Un numéro (ancien diagramme) vaut le port de ce numéro, ou le n-ième de la façade.
  function resoudre(ports, brut) {
    if (brut == null || brut === '') return null;
    const cles = Object.keys(ports), s = String(brut).trim().toLowerCase();
    if (ports[s]) return s;
    if (/^\d+$/.test(s)) { const n = +s; return cles[n - 1] || null; }
    const parLibelle = cles.find(k => String(ports[k].label).toLowerCase().replace(/\s+/g, '') === s.replace(/\s+/g, ''));
    return parLibelle || null;
  }

  // Les câbles, chacun avec ses deux ports. Un câble sans port déclaré prend le premier port libre de la façade.
  function cables(P) {
    const cites = citesDe(P), fac = {}, pris = {};
    const F = id => fac[id] || (fac[id] = facade(P, id, cites[id]) || { ports: {} });
    const liste = liensCable(P).filter(({ l }) => fiche(P, l.a) && fiche(P, l.b)).map(({ l, i }) => ({ i, a: l.a, b: l.b, pa: resoudre(F(l.a).ports, l.pa), pb: resoudre(F(l.b).ports, l.pb), brutA: l.pa, brutB: l.pb,
      type: TYPES_CABLE[l.type] ? l.type : 'cuivre', note: net(l.note), longueur: net(l.longueur) }));
    liste.forEach(c => { [['a', 'pa'], ['b', 'pb']].forEach(([e, p]) => { if (c[p]) (pris[c[e]] = pris[c[e]] || new Set()).add(c[p]); }); });
    const reseau = k => !/^(console|bmc|ha|mgmt|c\dmgmt)$/.test(k);
    liste.forEach(c => { [['a', 'pa', 'brutA'], ['b', 'pb', 'brutB']].forEach(([e, p, brut]) => {
      if (c[p] || c[brut] != null) return;
      const occ = pris[c[e]] = pris[c[e]] || new Set(), libre = Object.keys(F(c[e]).ports).filter(reseau).find(k => !occ.has(k));
      if (libre) { c[p] = libre; occ.add(libre); c.auto = true; }
    }); });
    return liste;
  }

  // Baies : celles du diagramme (BAIES), ou une baie par défaut. Un équipement sans position est rangé de haut en bas,
  // dans l'ordre vertical de l'ancienne vue quand il y en a un.
  function baies(P) {
    const F = Faces(), declarees = Array.isArray(P.BAIES) && P.BAIES.length ? P.BAIES.filter(b => b && b.id) : [];
    const liste = (declarees.length ? declarees : [{ id: 'A', nom: 'Baie A' }]).map(b => ({ id: String(b.id), nom: net(b.nom) || 'Baie ' + b.id, salle: net(b.salle), haut: borne(Math.round(+b.haut) || 42, 4, 52), bas: Number.isInteger(b.bas) ? b.bas : null, equipements: [] }));
    const parId = new Map(liste.map(b => [b.id, b])), cites = citesDe(P), L = (P.physLayout || {}), S = L.S || {};
    const ids = [...Object.keys(P.PHYS || {}), ...(L.FB || []).filter(f => (P.FWRULES || {})[f.id]).map(f => 'fw:' + f.id)];
    const ordre = id => estFw(id) ? ((L.FB || []).find(f => 'fw:' + f.id === id) || {}).y : (S[id] || {}).cy;
    ids.map((id, i) => ({ id, i, y: ordre(id) })).sort((a, b) => (a.y == null ? 1e9 : a.y) - (b.y == null ? 1e9 : b.y) || a.i - b.i).forEach(({ id }) => {
      const eq = versEq(P, id, cites[id]); if (!eq) return;
      const S0 = estFw(id) ? {} : P.PHYS[id];
      (parId.get(String(S0.baie)) || liste[0]).equipements.push(eq);
    });
    liste.forEach(b => {
      const occ = new Set(), tient = (p, u) => { if (p < 1 || p + u - 1 > b.haut) return false; for (let k = 0; k < u; k++) if (occ.has(p + k)) return false; return true; }, poser = (p, u) => { for (let k = 0; k < u; k++) occ.add(p + k); };
      // D'abord les positions demandées (la première arrivée garde la place), puis le reste, de haut en bas.
      b.equipements.forEach(eq => { if (eq.position != null && tient(eq.position, eq.u)) poser(eq.position, eq.u); else { if (eq.position != null) eq.deplace = true; eq.position = null; } });
      let curseur = b.haut;
      b.equipements.forEach(eq => { if (eq.position != null) return; let p = curseur - eq.u + 1; while (p >= 1 && !tient(p, eq.u)) p--; if (p < 1) { eq.horsBaie = true; return; } eq.position = p; eq.auto = true; poser(p, eq.u); curseur = p - 1; });
      b.equipements = b.equipements.filter(eq => !eq.horsBaie).sort((x, y) => y.position - x.position);
      const plusBas = b.equipements.length ? Math.min(...b.equipements.map(e => e.position)) : b.haut;
      // On ne dessine pas quarante unités vides : la baie s'arrête trois unités sous le dernier équipement.
      if (b.bas == null) b.bas = Math.max(1, Math.min(plusBas - 3, b.haut - 11));
      b.bas = borne(b.bas, 1, Math.min(plusBas, b.haut));
      void F;
    });
    return liste;
  }
  const baieDe = (P, id) => baies(P).find(b => b.equipements.some(e => e.id === id)) || null;

  // État de chaque port : relié s'il a un câble, « actif » si le câble porte le flux rejoué, puis ce que dit le diagramme (erreur, désactivé).
  function etats(P, actifs) {
    const o = {}, A = actifs instanceof Set ? actifs : new Set(actifs || []);
    cables(P).forEach(c => { [['a', 'pa'], ['b', 'pb']].forEach(([e, p]) => { if (!c[p]) return; const m = o[c[e]] = o[c[e]] || {}; m[c[p]] = A.has(c.i) ? 'actif' : (m[c[p]] === 'actif' ? 'actif' : 'relie'); }); });
    Object.entries(P.PHYS || {}).forEach(([id, S]) => { Object.entries(S.etatPorts || {}).forEach(([p, e]) => { if (e === 'off' || e === 'erreur') (o[id] = o[id] || {})[String(p).toLowerCase()] = e; }); });
    return o;
  }

  // Tout ce que les LED montrent, en texte : compteurs, alertes, câbles triés par port.
  function resume(P, id) {
    const S = fiche(P, id); if (!S) return null;
    const tous = cables(P), f = facade(P, id, citesDe(P)[id]) || { ports: {}, eq: {} }, cles = Object.keys(f.ports);
    const nom = x => { const s = fiche(P, x); return s ? net(s.name) : x; }, lib = (x, p) => { if (!p) return ''; const g = facade(P, x, citesDe(P)[x]); return g && g.ports[p] ? g.ports[p].label : String(p); };
    const miens = tous.filter(c => c.a === id || c.b === id).map(c => { const ici = c.a === id; return { i: c.i, port: ici ? c.pa : c.pb, libelle: lib(id, ici ? c.pa : c.pb), autre: ici ? c.b : c.a, nomAutre: nom(ici ? c.b : c.a), portAutre: ici ? c.pb : c.pa, libelleAutre: lib(ici ? c.b : c.a, ici ? c.pb : c.pa), type: c.type, typeNom: TYPES_CABLE[c.type], note: c.note, longueur: c.longueur }; })
      .sort((x, y) => cles.indexOf(x.port) - cles.indexOf(y.port));
    const reseau = cles.filter(k => !/^(console)$/.test(k)), relies = new Set(miens.map(c => c.port).filter(Boolean));
    const etat = (S.etatPorts && typeof S.etatPorts === 'object') ? S.etatPorts : {};
    const alertes = Object.entries(etat).filter(([p, e]) => (e === 'erreur' || e === 'off') && f.ports[String(p).toLowerCase()]).map(([p, e]) => f.ports[String(p).toLowerCase()].label + (e === 'erreur' ? ' en erreur' : ' désactivé'));
    const doubles = [...relies].filter(p => miens.filter(c => c.port === p).length > 1).map(p => f.ports[p].label + ' reçoit plusieurs câbles');
    const sansPort = miens.filter(c => !c.port).length;
    const b = baieDe(P, id), eq = b && b.equipements.find(e => e.id === id);
    return { id, nom: net(S.name), type: TYPES[S.type] || TYPES[f.eq.type] || 'Équipement', modele: net(S.modele || S.sub), total: reseau.length, relies: relies.size + sansPort, libres: Math.max(0, reseau.length - relies.size - sansPort),
      alertes: [...(eq && eq.deplace ? ['La position demandée est déjà prise : équipement placé ailleurs'] : []), ...alertes, ...doubles, ...(sansPort ? [sansPort + ' câble' + (sansPort > 1 ? 's' : '') + ' sans port libre sur cette façade'] : [])], cables: miens,
      position: eq ? { baie: b.nom, u: eq.u, bas: eq.position, haut: eq.position + eq.u - 1, auto: !!eq.auto, texte: b.nom + ' · U' + eq.position + (eq.u > 1 ? '–U' + (eq.position + eq.u - 1) : '') + ' · ' + eq.u + 'U' } : null };
  }

  // Chemin physique d'un flux : parcours en largeur du graphe des câbles, de l'équipement a à l'équipement b.
  function chemin(P, a, b, liste) {
    if (!a || !b || !fiche(P, a) || !fiche(P, b)) return null;
    if (a === b) return [];
    const C = liste || cables(P), vu = new Map([[a, null]]), file = [a];
    while (file.length) {
      const x = file.shift();
      for (const c of C) { const y = c.a === x ? c.b : c.b === x ? c.a : null; if (y == null || vu.has(y)) continue; vu.set(y, { c, de: x }); if (y === b) { file.length = 0; break; } file.push(y); }
    }
    if (!vu.has(b)) return null;
    const sauts = []; for (let x = b; vu.get(x); x = vu.get(x).de) { const { c, de } = vu.get(x); sauts.unshift({ cable: c, de, vers: x, portDe: c.a === de ? c.pa : c.pb, portVers: c.a === de ? c.pb : c.pa }); }
    return sauts;
  }
  // Les sauts physiques d'une étape de simulation : chaque flux « carte source > carte cible » passe par les équipements qui hébergent ces cartes.
  function cheminFlux(P, cles) {
    const hote = new Map((P.N || []).filter(n => n.hote).map(n => [n.id, n.hote])), C = cables(P), sauts = [], sans = [];
    (cles || []).forEach(k => { const [s, t] = String(k).split('>'), a = hote.get(s), b = hote.get(t); if (!a || !b) { sans.push(k); return; } const ch = chemin(P, a, b, C); if (!ch) { sans.push(k); return; } ch.forEach(x => sauts.push(x)); });
    return { sauts, actifs: new Set(sauts.map(x => x.cable.i)), sans };
  }

  // Contrôle des câbles : chaque port nommé existe sur la façade ; un port ne reçoit qu'un câble.
  function controler(P) {
    const erreurs = [], infos = [], cites = citesDe(P), vus = new Map();
    liensCable(P).forEach(({ l }) => {
      [[l.a, l.pa], [l.b, l.pb]].forEach(([e, p]) => {
        if (p == null || p === '' || !fiche(P, e)) return;
        const f = facade(P, e, cites[e]); if (!f) return;
        const r = resoudre(f.ports, p), nom = net(fiche(P, e).name) || e;
        if (!r) { erreurs.push(`câble : le port « ${p} » n'existe pas sur ${nom} (${TYPES[fiche(P, e).type] || 'Serveur'}). Ports : ${Object.keys(f.ports).slice(0, 12).join(', ')}${Object.keys(f.ports).length > 12 ? '…' : ''}`); return; }
        const k = e + '|' + r; vus.set(k, (vus.get(k) || 0) + 1); if (vus.get(k) === 2) infos.push(`${nom} : le port ${f.ports[r].label} reçoit plusieurs câbles`);
      });
      if (l.type != null && !TYPES_CABLE[l.type]) erreurs.push(`câble ${l.a} ↔ ${l.b} : type « ${l.type} » inconnu (cuivre, fibre, admin)`);
    });
    return { erreurs, infos };
  }

  // Ports encore libres d'un équipement, dans l'ordre de la façade : [[idPort, libellé], …]
  function portsLibres(P, id) {
    const f = facade(P, id, citesDe(P)[id]); if (!f) return [];
    const pris = new Set(cables(P).flatMap(c => [c.a === id ? c.pa : null, c.b === id ? c.pb : null]).filter(Boolean));
    return Object.keys(f.ports).filter(k => !pris.has(k) && k !== 'console').map(k => [k, f.ports[k].label]);
  }

  // Liens déduits des flux : deux équipements sont liés dès qu'une carte hébergée par l'un échange avec une carte hébergée
  // par l'autre. « cable » dit si un chemin de câbles les relie déjà : sinon, le lien n'existe que dans les flux.
  function liensDeduits(P) {
    const hote = {}; (P.N || []).forEach(n => { if (n && n.hote && fiche(P, n.hote)) hote[n.id] = n.hote; });
    const C = cables(P), m = new Map();
    (P.E || []).forEach(e => {
      const a = hote[e.s], b = hote[e.t]; if (!a || !b || a === b) return;
      const x = a < b ? a : b, y = a < b ? b : a, k = x + '|' + y;
      if (!m.has(k)) m.set(k, { a: x, b: y, flux: [] });
      m.get(k).flux.push(e.s + '>' + e.t);
    });
    return [...m.values()].map(l => Object.assign(l, { cable: !!chemin(P, l.a, l.b, C) }));
  }
  const API = { liensDeduits, portsLibres, TYPES, TYPES_CABLE, baies, baieDe, cables, etats, resume, chemin, cheminFlux, portsDe, versEq, controler, resoudre };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasPhysique = API;
})(typeof window !== 'undefined' ? window : globalThis);
