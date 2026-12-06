// Transforme une matrice de flux (feuilles d'un tableur) en projet Atlas : schéma, simulations, matrice,
// vues Architecture logique et physique. tableurVersProjet(feuilles, { nom }) renvoie { projet, rapport }.
// Feuilles reconnues par leurs en-têtes : flux (Source, Destination, Port…), zones (Zone, Nom, Site, Hôte…),
// points à vérifier (une colonne « Flux » qui cite des identifiants).
(function (racine) {
  'use strict';
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const net = s => String(s == null ? '' : s).replace(/</g, '‹').replace(/>/g, '›').replace(/\s+/g, ' ').trim();
  const court = (s, n) => { s = net(s); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const vide = s => !s || /^[—–-]+$/.test(s);
  const COULEURS = ['var(--internet)', 'var(--app)', 'var(--edge)', 'var(--data)', 'var(--ad)', 'var(--accent)', 'var(--fw)', '#7b5ea7', '#b0703c', '#3c8fa3'];

  const ROLES_FLUX = [
    ['sz', /^(zone.*source|source.*zone)/], ['dz', /^(zone.*dest|dest.*zone)/],
    ['s', /^(source|origine|emetteur|depuis|src)/], ['d', /^(dest|cible|vers|dst)/],
    ['port', /^port/], ['proto', /^proto/], ['id', /^(id|n°|no|num|ref\b)/], ['plan', /^(plan|categorie|type|famille|domaine)/],
    ['app', /^(application|usage|description|role|objet|service|libelle)/], ['chemin', /^chemin/],
    ['statut', /^(statut|etat)/], ['rem', /^(remarque|commentaire|note|observation)/],
  ];
  const NOM_ROLE = { sz: 'Zone source', dz: 'Zone de destination', s: 'Source', d: 'Destination', port: 'Port', proto: 'Protocole', id: 'Identifiant', plan: 'Catégorie', app: 'Usage', chemin: 'Chemin', statut: 'Statut', rem: 'Remarque' };
  const ROLES_ZONES = [['zone', /^zone/], ['nom', /^(nom|libelle|designation)/], ['site', /^(site|lieu|emplacement)/], ['hote', /^(hote|serveur|machine|equipement)/], ['contenu', /^(contenu|description|composant)/], ['conf', /^(confiance|exposition)/]];

  const ROLES_EQUIP = [['nom', /^(equipement|materiel|machine|nom)/], ['type', /^type/], ['site', /^(site|lieu|emplacement|salle)/], ['baie', /^baie/], ['position', /^(position|unite)/], ['hauteur', /^hauteur/], ['modele', /^(modele|reference)/], ['sfp', /^sfp/], ['ports', /^(ports?\b|nombre de ports|nb)/], ['desc', /^(description|role|contenu|note|remarque)/]];
  const ROLES_BAIE = [['id', /^(baie|id)/], ['nom', /^(nom|libelle)/], ['salle', /^(salle|site|lieu)/], ['haut', /^hauteur/]];
  const ROLES_CABLE = [['a', /^(equipement a|extremite a|cote a|a$)/], ['pa', /^port a/], ['b', /^(equipement b|extremite b|cote b|b$)/], ['pb', /^port b/], ['type', /^type/], ['longueur', /^longueur/], ['note', /^(usage|note|remarque|description|cable)/]];
  const AtlasType = t => ({ serveur: 'Serveur', switch: 'Switch', parefeu: 'Pare-feu', routeur: 'Routeur', stockage: 'Stockage', hsm: 'HSM', autre: 'Équipement' }[t] || 'Équipement');
  const typeEquipement = t => { const n = norm(t); return /brassage|patch/.test(n) ? 'brassage' : /passe.?cable/.test(n) ? 'passecables' : /switch|commutateur/.test(n) ? 'switch' : /pare.?feu|firewall|forti/.test(n) ? 'parefeu' : /routeur|router/.test(n) ? 'routeur' : /stockage|nas\b|san\b|sauvegarde|baie/.test(n) ? 'stockage' : /hsm/.test(n) ? 'hsm' : /serveur|server|hote|hyperviseur|vm\b/.test(n) ? 'serveur' : 'autre'; };
  // Statut d'un flux, tel que la plate-forme le connaît. Un mot inconnu (« conservé », « nouveau »…) ne donne pas de statut.
  const statutFlux = t => { const n = norm(t); return /^ferm|^refus|^interdit/.test(n) ? 'ferme' : /^demand/.test(n) ? 'demande' : /confirm|^a verifier/.test(n) ? 'a-confirmer' : /^a defin|^inconnu/.test(n) ? 'a-definir' : /^option/.test(n) ? 'optionnel' : /^repli|^secours|^fallback|^de secours/.test(n) ? 'repli' : /^prevu|^planif|^futur|^cible/.test(n) ? 'prevu' : null; };
  const entier = v => { const m = /\d+/.exec(String(v == null ? '' : v)); return m ? parseInt(m[0], 10) : null; };

  function enTete(lignes, roles, requis) {
    for (let i = 0; i < Math.min(lignes.length, 25); i++) {
      const col = {};
      (lignes[i] || []).forEach((c, j) => { const n = norm(c); if (!n) return; for (const [r, re] of roles) if (col[r] == null && re.test(n)) { col[r] = j; break; } });
      if (requis.every(r => col[r] != null)) return { ligne: i, col };
    }
    return null;
  }

  // Deux composants d'un même rang, non voisins : le trait passe au-dessus du rang au lieu de traverser les composants.
  function contourner(E, N, pas) {
    const par = {}; N.forEach(n => { par[n.id] = n; });
    E.forEach(e => { const a = par[e.s], b = par[e.t]; if (!a || !b || a.y !== b.y || Math.abs(a.x - b.x) <= pas + 1) return; const d = a.x < b.x ? 1 : -1; e.via = [[a.x + d * 70, a.y - 40], [b.x - d * 70, a.y - 40]]; });
    return E;
  }

  function tableurVersProjet(feuilles, opts) {
    opts = opts || {};
    const rapport = { feuilleFlux: null, flux: 0, noeuds: 0, liens: 0, simulations: 0, serveurs: 0, sansLien: [], notes: [] };
    // --- repérage des feuilles
    let F = null, Z = null;
    for (const f of feuilles) {
      const h = enTete(f.lignes, ROLES_FLUX, ['port']);
      if (h && (h.col.s != null || h.col.sz != null) && (h.col.d != null || h.col.dz != null) && !F) F = { f, h };
      const z = enTete(f.lignes, ROLES_ZONES, ['zone', 'nom']);
      if (z && !(h && F && F.f === f) && !Z) Z = { f, h: z };
    }
    let Q = null, K = null, BA = null;
    for (const f of feuilles) {
      if ((F && F.f === f) || (Z && Z.f === f)) continue;
      const ba = /baie/.test(norm(f.nom)) ? enTete(f.lignes, ROLES_BAIE, ['id']) : null; if (ba && !BA) { BA = { f, h: ba }; continue; }
      const q = enTete(f.lignes, ROLES_EQUIP, ['nom', 'type']); if (q && !Q) { Q = { f, h: q }; continue; }
      const k = enTete(f.lignes, ROLES_CABLE, ['a', 'pa', 'b', 'pb']); if (k && !K) K = { f, h: k };
    }
    if (!F) throw new Error('Aucune feuille de flux trouvée : il faut des colonnes Source, Destination et Port.');
    rapport.feuilleFlux = F.f.nom;
    const C = F.h.col, lire = (l, r) => C[r] == null ? '' : net(l[C[r]]);
    // Pour l'aperçu d'import : colonnes comprises, colonnes non lues, lignes sans port.
    const titres = F.f.lignes[F.h.ligne] || [], lues = new Set(Object.values(C));
    rapport.colonnes = Object.entries(C).sort((a, b) => a[1] - b[1]).map(([r, j]) => ({ titre: net(titres[j]), role: NOM_ROLE[r] || r }));
    rapport.ignorees = titres.map((c, j) => lues.has(j) ? '' : net(c)).filter(Boolean);
    rapport.sansPort = [];
    if (!opts.dessin) F.f.lignes.forEach((l, i) => { if (i > F.h.ligne && l && (lire(l, 's') || lire(l, 'sz')) && (lire(l, 'd') || lire(l, 'dz')) && vide(lire(l, 'port'))) rapport.sansPort.push(i + 1); });
    const lignes = F.f.lignes.slice(F.h.ligne + 1).filter(l => l && (lire(l, 's') || lire(l, 'sz')) && (lire(l, 'd') || lire(l, 'dz')));
    if (!lignes.length) throw new Error('La feuille « ' + F.f.nom + ' » ne contient aucun flux.');
    const parZone = C.sz != null && C.dz != null;
    if (!parZone) rapport.notes.push('Pas de colonnes de zone : un composant par source ou destination.');

    // --- zones décrites
    const zones = new Map();
    if (Z) {
      const c = Z.h.col, g = (l, r) => c[r] == null ? '' : net(l[c[r]]);
      Z.f.lignes.slice(Z.h.ligne + 1).forEach(l => { const k = g(l || [], 'zone'); if (k && !zones.has(norm(k))) zones.set(norm(k), { code: k, nom: g(l, 'nom'), site: g(l, 'site'), hote: g(l, 'hote'), contenu: g(l, 'contenu'), conf: g(l, 'conf') }); });
    }
    // --- identifiants à confirmer
    const aConfirmer = new Set(), ecarts = [];
    for (const f of feuilles) {
      if (f === F.f || !/verifier|confirmer|ouvert/.test(norm(f.nom))) continue;
      const hi = f.lignes.findIndex(l => (l || []).some(c => norm(c) === 'flux'));
      if (hi < 0) continue;
      const cf = f.lignes[hi].findIndex(c => norm(c) === 'flux'), ce = f.lignes[hi].findIndex(c => /^(etat|statut)$/.test(norm(c)));
      f.lignes.slice(hi + 1).forEach(l => {
        if (!l || !net(l[0])) return;
        const texte = court(l[0], 300), clos = ce >= 0 && /^(clos|ferme|resolu|traite|termine)/.test(norm(l[ce]));
        ecarts.push(clos ? { t: texte, clos: true } : texte);
        String(l[cf] || '').split(/[,;]/).forEach(x => {
          const m = /^\s*([A-Za-z]+)(\d+)\s*[–—-]\s*([A-Za-z]*)(\d+)\s*$/.exec(x);
          if (m) { for (let n = +m[2]; n <= +m[4] && n < +m[2] + 200; n++) aConfirmer.add(norm(m[1] + String(n).padStart(m[2].length, '0'))); }
          else if (net(x)) aConfirmer.add(norm(x));
        });
      });
    }

    // --- composants : une zone (ou un nom) = un nœud
    const seuls = new Set();
    if (parZone) lignes.forEach(l => ['sz', 'dz'].forEach(r => { const v = lire(l, r); if (v && !/[\/,]/.test(v)) seuls.add(norm(v)); }));
    const connu = k => zones.has(k) || seuls.has(k);
    const noeuds = new Map();
    const idLibre = base => { let id = base || 'N', i = 2; const pris = new Set([...noeuds.values()].map(n => n.id)); while (pris.has(id)) id = base + '_' + i++; return id; };
    const noeud = lib => {
      const k = norm(lib);
      if (!noeuds.has(k)) noeuds.set(k, { id: idLibre(norm(lib).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24)), lib: zones.has(k) ? zones.get(k).code : net(lib), z: zones.get(k) || null, cites: new Set(), internes: [], n: 0 });
      return noeuds.get(k);
    };
    // Deux écritures d'un même nom (casse, accents) donnent une seule carte : l'aperçu le dit.
    const ecritures = new Map(), ecrit = brut => { const k = norm(brut); if (!ecritures.has(k)) ecritures.set(k, new Set()); ecritures.get(k).add(net(brut)); };
    const extremites = v => {
      if (vide(v)) return [];
      if (!parZone) { ecrit(v); return [noeud(v)]; }
      const out = [];
      v.split(/\s*[\/,]\s*/).filter(x => !vide(x)).forEach(part => {
        const k = norm(part); ecrit(part);
        if (connu(k)) { out.push(noeud(part)); return; }
        if (k.endsWith('*')) { const pre = k.slice(0, -1); const ks = [...new Set([...zones.keys(), ...seuls])].filter(z => z.startsWith(pre)); if (ks.length) { ks.forEach(z => out.push(noeud(zones.has(z) ? zones.get(z).code : z))); return; } }
        out.push(noeud(part.charAt(0).toUpperCase() + part.slice(1)));
      });
      return [...new Set(out)];
    };

    // --- flux
    const liens = new Map(), plans = new Map(), sections = new Map(), FL = [];
    const planDe = lib => { const k = norm(lib) || 'flux'; if (!plans.has(k)) plans.set(k, { cle: 'pl_' + (k.replace(/[^a-z0-9]+/g, '_') || 'flux'), lib: lib || 'Flux', etapes: [], n: 0 }); return plans.get(k); };
    lignes.forEach((l, i) => {
      const id = lire(l, 'id') || String(i + 1), plan = planDe(lire(l, 'plan'));
      const S = extremites(lire(l, parZone ? 'sz' : 's')), D = extremites(lire(l, parZone ? 'dz' : 'd'));
      const sNom = lire(l, 's') || lire(l, 'sz'), dNom = lire(l, 'd') || lire(l, 'dz');
      const port = lire(l, 'port') || '—', proto = lire(l, 'proto') || '—', app = lire(l, 'app'), stat = lire(l, 'statut');
      const doute = aConfirmer.has(norm(id));
      const desc = `${id} · ${sNom} → ${dNom} · ${port}${app ? ' · ' + app : ''}${stat ? ' (' + stat.toLowerCase() + ')' : ''}${doute ? ' — à confirmer' : ''}`;
      S.forEach(n => { n.n++; if (parZone && sNom) n.cites.add(sNom); });
      D.forEach(n => { n.n++; if (parZone && dNom) n.cites.add(dNom); });
      const cles = [];
      S.forEach(a => D.forEach(b => {
        if (a === b) { a.internes.push(court(desc, 150)); return; }
        const k = a.id + '>' + b.id;
        if (!liens.has(k)) liens.set(k, { s: a.id, t: b.id, plan, ids: [], ports: [], brut: port, app, doute: false, statuts: [] });
        const L = liens.get(k);
        L.ids.push(id); L.doute = L.doute || doute; L.statuts.push(statutFlux(stat));
        (port.match(/\d{2,5}/g) || []).forEach(p => { if (!L.ports.includes(p)) L.ports.push(p); });
        if (!cles.includes(k)) cles.push(k);
      }));
      if (!cles.length) rapport.sansLien.push(id);
      FL.push({ id, plan, S, D, sNom, dNom, port, proto, app, desc, doute });
      plan.n++;
      plan.etapes.push({ e: cles, d: court(desc + (cles.length ? '' : ' (sans trait sur le schéma)'), 320) });
      if (!sections.has(plan.lib)) sections.set(plan.lib, []);
      sections.get(plan.lib).push([court(port, 15), court(proto, 8), court(lire(l, 'sz') || sNom, 17), court(lire(l, 'dz') || dNom, 17), court(`${id} · ${sNom} → ${dNom}${app ? ' · ' + app : ''}`, 200)]);
    });

    // --- couches (par site) et mise en page
    const LN = [...noeuds.values()].filter(n => n.n);
    const couches = new Map();
    const coucheDe = n => { const lib = n.z ? (n.z.site || 'Zones') : (parZone ? 'Autres' : 'Composants'); const k = norm(lib); if (!couches.has(k)) couches.set(k, { lib, ns: [] }); return couches.get(k); };
    [...zones.values()].forEach(z => { const n = noeuds.get(norm(z.code)); if (n && n.n) coucheDe(n).ns.push(n); });
    LN.filter(n => !n.z).forEach(n => coucheDe(n).ns.push(n));
    const W = 1240, PAR_RANG = 6, PAS = 190, LARG = 170;
    const TIER = {}, BANDS = [], N = [], ARCH = [], D = {};
    let y = 14, ci = 0;
    // Un dessin importé donne ses positions : on garde son ordre, couches de haut en bas et cartes de gauche à droite.
    const POS = opts.positions && typeof opts.positions === 'object' ? new Map(Object.entries(opts.positions).map(([k, v]) => [norm(k), v])) : null;
    const ordreCouches = [...couches.values()];
    if (POS && POS.size) {
      const de = n => POS.get(norm(n.lib));
      ordreCouches.forEach(c => { const vus = c.ns.map(de).filter(Boolean); c.yMoyen = vus.length ? vus.reduce((t, p) => t + p.y, 0) / vus.length : Infinity;
        c.ns.sort((a, b) => { const p = de(a), q = de(b); if (!p || !q) return (p ? -1 : 0) + (q ? 1 : 0); return Math.round(p.y / 80) - Math.round(q.y / 80) || p.x - q.x; }); });
      ordreCouches.sort((a, b) => a.yMoyen - b.yMoyen);
    }
    for (const c of ordreCouches) {
      const t = 't' + ci, rangs = Math.ceil(c.ns.length / PAR_RANG);
      TIER[t] = { c: COULEURS[ci % COULEURS.length], n: court(c.lib, 60) };
      BANDS.push({ t, y0: y, y1: y + 28 + rangs * 80 });
      c.ns.forEach((n, i) => {
        const r = Math.floor(i / PAR_RANG), dansRang = Math.min(PAR_RANG, c.ns.length - r * PAR_RANG);
        n.t = t;
        N.push({ id: n.id, l: court(n.lib, 22), s: court(n.z ? n.z.nom : `${n.n} flux`, 27), t, x: Math.round(W / 2 - (dansRang - 1) * PAS / 2 + (i % PAR_RANG) * PAS), y: y + 54 + r * 80, w: LARG });
        const cites = [...n.cites];
        D[n.id] = {
          role: (n.z && n.z.contenu) || (n.z && n.z.nom) || 'Composant cité dans la matrice.',
          flux: `${n.n} flux dans la matrice.` + (cites.length ? ' Composants cités : ' + court(cites.join(' ; '), 400) : ''),
          note: [n.z && n.z.conf, n.z && n.z.hote && !vide(n.z.hote) ? 'Hôte : ' + n.z.hote : '', n.internes.length ? 'Flux internes à la zone : ' + n.internes.join(' | ') : ''].filter(Boolean).join(' — ') || '—',
        };
      });
      const groupes = new Map();
      c.ns.forEach(n => { const g = n.z && !vide(n.z.hote) ? court(n.z.hote, 48) : 'Zones'; if (!groupes.has(g)) groupes.set(g, []); groupes.get(g).push(n.id); });
      ARCH.push({ tier: t, title: court(c.lib, 60), groups: [...groupes].map(([n, ids]) => ({ n, ids })) });
      y += 28 + rangs * 80 + 20; ci++;
    }
    // --- liens
    const E = [...liens.values()].map(L => {
      const e = { s: L.s, t: L.t, c: L.plan.cle, p: L.ports.length ? L.ports.slice(0, 3).join('/') + (L.ports.length > 3 ? '…' : '') : court(L.brut, 14), r: court(L.ids.join(', ') + (L.app ? ' · ' + L.app : ''), 180) };
      // Plusieurs lignes peuvent donner un même lien : il prend leur statut si elles sont d'accord. Un doute l'emporte.
      const commun = L.statuts.length && L.statuts.every(x => x && x === L.statuts[0]) ? L.statuts[0] : null;
      if (L.doute) e.statut = 'a-confirmer'; else if (commun) e.statut = commun;
      return e;
    });
    contourner(E, N, PAS);
    const filtres = [], SCN = {};
    [...plans.values()].forEach((p, i) => {
      const couleur = COULEURS[(i + 1) % COULEURS.length];
      if (E.some(e => e.c === p.cle)) filtres.push({ f: p.cle, label: court(p.lib, 30), color: couleur, cats: [p.cle] });
      SCN[p.cle] = { name: court(p.lib, 30) + ' · ' + p.n + ' flux', icon: '▶', steps: p.etapes };
    });
    // --- vue physique : un équipement par hôte, complété par les feuilles « Équipements » et « Câblage »
    const PHYS = {}, S = {}, hoteDe = {}, parNom = new Map();
    const equipement = (nom, tier) => {
      const k = norm(nom);
      if (!parNom.has(k)) { const id = 'H' + (parNom.size + 1); parNom.set(k, id); PHYS[id] = { tier: tier || Object.keys(TIER)[0], name: court(nom, 38), sub: '', rows: [], type: typeEquipement(nom) }; }
      return parNom.get(k);
    };
    LN.filter(n => n.z && !vide(n.z.hote)).forEach(n => {
      const id = equipement(n.z.hote, n.t);
      if (!PHYS[id].sub) PHYS[id].sub = court(n.z.site, 44);
      PHYS[id].rows.push([n.lib, court([n.z.nom, n.z.contenu].filter(Boolean).join(' — '), 160)]);
      hoteDe[n.id] = id;
    });
    if (Q) {
      const c = Q.h.col, g = (l, r) => c[r] == null ? '' : net(l[c[r]]);
      Q.f.lignes.slice(Q.h.ligne + 1).forEach(l => {
        const nom = g(l || [], 'nom'); if (!nom) return;
        const E2 = PHYS[equipement(nom)];
        E2.type = typeEquipement(g(l, 'type') || nom);
        if (g(l, 'site')) E2.sub = court(g(l, 'site'), 44);
        const np = entier(g(l, 'ports')); if (np != null && np <= 512) E2.ports = np;
        // Place dans la baie : baie, unité basse, hauteur. Sans position, l'équipement est rangé automatiquement.
        if (g(l, 'modele')) E2.modele = court(g(l, 'modele'), 60);
        if (g(l, 'baie')) E2.baie = court(g(l, 'baie'), 20);
        const pu = entier(g(l, 'position')); if (pu != null && pu >= 1 && pu <= 52) E2.position = pu;
        const hu = entier(g(l, 'hauteur')); if (hu != null && hu >= 2 && hu <= 4) E2.u = hu;
        const ns = entier(g(l, 'sfp')); if (ns != null && ns <= 4) E2.sfp = ns;
        if (g(l, 'desc')) E2.rows.unshift(['Description', court(g(l, 'desc'), 160)]);
      });
    }
    const liensPhys = [];
    if (K) {
      const c = K.h.col, g = (l, r) => c[r] == null ? '' : net(l[c[r]]);
      K.f.lignes.slice(K.h.ligne + 1).forEach(l => {
        const a = g(l || [], 'a'), b = g(l || [], 'b'); if (!a || !b || norm(a) === norm(b)) return;
        // Un port est un numéro (3) ou un nom de port de la façade (eth0, sfp1, WAN).
        const portDe = v => { const t = norm(v).replace(/\s+/g, ''); return !t ? null : /^\d+$/.test(t) ? +t : /^(port|p)\d+$/.test(t) ? +t.replace(/\D/g, '') : t; };
        const lien = { a: equipement(a), b: equipement(b), k: 'cable' }, pa = portDe(g(l, 'pa')), pb = portDe(g(l, 'pb'));
        const tc = norm(g(l, 'type')); if (/fibre|optique|sfp/.test(tc)) lien.type = 'fibre'; else if (/admin|hors.?bande|oob|gestion|bmc/.test(tc)) lien.type = 'admin';
        if (g(l, 'longueur')) lien.longueur = court(g(l, 'longueur'), 20);
        if (pa != null) lien.pa = pa; if (pb != null) lien.pb = pb;
        if (g(l, 'note')) lien.note = court(g(l, 'note'), 120);
        liensPhys.push(lien);
      });
    }
    const etage = t => (t === 'parefeu' || t === 'routeur') ? 0 : t === 'switch' ? 1 : 2;
    let rangPhys = 0;
    const parEtage = [[], [], []];
    Object.keys(PHYS).forEach(id => parEtage[(K || Q) ? etage(PHYS[id].type) : 2].push(id));
    parEtage.forEach(liste => {
      for (let i = 0; i < liste.length; i += 3) {
        const ligne = liste.slice(i, i + 3);
        ligne.forEach((id, j) => { if (!PHYS[id].sub) PHYS[id].sub = AtlasType(PHYS[id].type); S[id] = { cx: Math.round(470 - (ligne.length - 1) * 155 + j * 310), cy: 56 + rangPhys * 124, w: 290, h: 64 }; });
        rangPhys++;
      }
    });
    // Sans feuille de câblage, les liens physiques sont déduits des flux entre zones hébergées.
    if (!K) { const vus = new Set(); E.forEach(e => { const a = hoteDe[e.s], b = hoteDe[e.t]; if (!a || !b || a === b) return; const k = [a, b].sort().join('|'); if (vus.has(k)) return; vus.add(k); const haut = S[a].cy <= S[b].cy; if (S[a].cy !== S[b].cy) liensPhys.push({ a: haut ? a : b, b: haut ? b : a, k: 'down' }); }); }
    N.forEach(n => { if (hoteDe[n.id]) n.hote = hoteDe[n.id]; });
    const rangsPhys = Math.max(1, rangPhys);

    // --- zooms : l'intérieur de chaque zone (ses composants, ses flux internes, ses échanges avec les zones voisines)
    const zooms = {}, vusEnZoom = new Set();
    if (parZone) LN.forEach(n => {
      const fl = FL.filter(f => f.S.includes(n) || f.D.includes(n));
      const comps = new Map(), ext = new Map(), zl = new Map(), zplans = new Map(), zsec = new Map();
      const comp = lib => { const k = norm(lib); if (!comps.has(k)) comps.set(k, { id: 'C' + (comps.size + 1), l: lib, n: 0 }); const c = comps.get(k); c.n++; return c; };
      const voisin = m => { if (!ext.has(m.id)) ext.set(m.id, { id: 'X_' + m.id, l: m.lib, s: m.z ? m.z.nom : 'zone voisine', de: m.id, n: 0 }); const x = ext.get(m.id); x.n++; return x; };
      let internes = 0;
      fl.forEach(f => {
        const A = f.S.includes(n) ? [comp(f.sNom)] : f.S.map(voisin), B = f.D.includes(n) ? [comp(f.dNom)] : f.D.map(voisin);
        const cles = [];
        A.forEach(a => B.forEach(b => {
          if (a === b) return;
          const k = a.id + '>' + b.id;
          if (!zl.has(k)) zl.set(k, { s: a.id, t: b.id, plan: f.plan, ids: [], ports: [], brut: f.port, app: f.app, doute: false });
          const L = zl.get(k); L.ids.push(f.id); L.doute = L.doute || f.doute;
          (f.port.match(/\d{2,5}/g) || []).forEach(p => { if (!L.ports.includes(p)) L.ports.push(p); });
          if (!cles.includes(k)) cles.push(k);
        }));
        if (f.S.includes(n) && f.D.includes(n)) internes++;
        if (cles.length) vusEnZoom.add(f.id);
        if (!zplans.has(f.plan.cle)) zplans.set(f.plan.cle, { plan: f.plan, etapes: [] });
        zplans.get(f.plan.cle).etapes.push({ e: cles, d: court(f.desc + (cles.length ? '' : ' (sans trait)'), 320) });
        if (!zsec.has(f.plan.lib)) zsec.set(f.plan.lib, []);
        zsec.get(f.plan.lib).push([court(f.port, 15), court(f.proto, 8), court(f.sNom, 17), court(f.dNom, 17), court(`${f.id} · ${f.sNom} → ${f.dNom}${f.app ? ' · ' + f.app : ''}`, 200)]);
      });
      if (!internes && comps.size < 2) return;
      const zT = {}, zB = [], zN = [], zD = {}, zA = [];
      let zy = 14;
      [['ext', 'Zones voisines', 'var(--ad)', [...ext.values()]], ['int', n.lib + (n.z && n.z.nom ? ' · ' + n.z.nom : ''), TIER[n.t].c, [...comps.values()]]].forEach(([t, lib, c, items]) => {
        if (!items.length) return;
        const rangs = Math.ceil(items.length / PAR_RANG);
        zT[t] = { c, n: court(lib, 60) }; zB.push({ t, y0: zy, y1: zy + 28 + rangs * 80 });
        items.forEach((it, i) => {
          const r = Math.floor(i / PAR_RANG), dansRang = Math.min(PAR_RANG, items.length - r * PAR_RANG);
          zN.push({ id: it.id, l: court(it.l, 22), s: court(it.s || `${it.n} flux`, 27), t, x: Math.round(W / 2 - (dansRang - 1) * PAS / 2 + (i % PAR_RANG) * PAS), y: zy + 54 + r * 80, w: LARG });
          zD[it.id] = t === 'ext' ? { role: 'Zone voisine : ' + it.l + (it.s ? ' (' + it.s + ').' : '.'), flux: `${it.n} flux avec ${n.lib}.`, note: '—' } : { role: it.l, flux: `${it.n} flux. Composant de la zone ${n.lib}.`, note: '—' };
        });
        zA.push({ tier: t, title: court(lib, 60), groups: [{ n: t === 'ext' ? 'Zones' : 'Composants', ids: items.map(it => it.id) }] });
        zy += 28 + rangs * 80 + 60;
      });
      const zE = [...zl.values()].map(L => { const e = { s: L.s, t: L.t, c: L.plan.cle, p: L.ports.length ? L.ports.slice(0, 3).join('/') + (L.ports.length > 3 ? '…' : '') : court(L.brut, 14), r: court(L.ids.join(', ') + (L.app ? ' · ' + L.app : ''), 180) }; if (L.doute) e.statut = 'a-confirmer'; return e; });
      contourner(zE, zN, PAS);
      const zF = [], zS = {};
      [...zplans.values()].forEach(({ plan, etapes }) => {
        if (zE.some(e => e.c === plan.cle)) zF.push({ f: plan.cle, label: court(plan.lib, 30), color: COULEURS[([...plans.values()].indexOf(plan) + 1) % COULEURS.length], cats: [plan.cle] });
        zS[plan.cle] = { name: court(plan.lib, 30) + ' · ' + etapes.length + ' flux', icon: '▶', steps: etapes };
      });
      const voisins = {}; ext.forEach(x => { voisins[x.id] = x.de; });
      zooms[n.id] = { lib: n.lib, sousTitre: `Intérieur de ${n.lib} · ${comps.size} composants · ${fl.length} flux dont ${internes} internes`, view: { w: W, h: Math.max(300, zy - 40) }, filtres: zF, TIER: zT, N: zN, E: zE, D: zD, BANDS: zB, SCN: zS, ARCH: zA, voisins,
        caption: 'Double-clic sur une zone voisine pour y entrer', physLayout: { viewBox: '0 0 940 200', S: {}, FB: [], liens: [] }, matrice: { sections: [...zsec].map(([titre, rows]) => ({ titre, lignes: rows })) } };
      D[n.id].flux += ' Double-clic ou bouton « Zoomer » pour voir l’intérieur.';
    });
    rapport.zooms = Object.keys(zooms).length;
    rapport.jamaisTraces = rapport.sansLien.filter(id => !vusEnZoom.has(id));

    const nom = court(opts.nom || F.f.nom || 'Import', 60), jour = new Date().toISOString().slice(0, 10);
    const slug = (opts.slug || norm(nom).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'import').slice(0, 48);
    const projet = {
      slug: slug === 'dependances' ? 'import-dependances' : slug, nom, titre: nom.replace(/&/g, '&amp;'),
      sousTitre: `${lignes.length} flux · ${N.length} composants · importé de ${court(opts.fichier || 'tableur', 60)}`,
      statut: 'cible', maj: jour, sources: [court(opts.fichier || nom, 120)], ecarts: ecarts.slice(0, 30),
      view: { w: W, h: Math.max(300, y) }, filtres, accentLabel: 'Sélection',
      TIER, N, E, D, BANDS, FW: [], SCN, caption: 'Schéma calculé à partir de la matrice de flux importée',
      ARCH, PHYS, FWRULES: {}, physLayout: { viewBox: `0 0 940 ${rangsPhys * 124 + 20}`, S, FB: [], liens: liensPhys },
      matrice: { sections: [...sections].map(([titre, rows]) => ({ titre, lignes: rows })) },
    };
    if (Object.keys(zooms).length) projet.zooms = zooms;
    // Équipements sans port libre, ou avec plus de câbles que de ports
    const Rg = racine.ArchRegles || (typeof require === 'function' ? require('./regles.js') : null);
    // Baies : la feuille « Baies », ou celles que citent les équipements.
    const baies = new Map();
    if (BA) { const c = BA.h.col, g = (l, r) => c[r] == null ? '' : net(l[c[r]]);
      BA.f.lignes.slice(BA.h.ligne + 1).forEach(l => { const id = court(g(l || [], 'id'), 20); if (!id || baies.has(norm(id))) return; const b = { id, nom: court(g(l, 'nom') || 'Baie ' + id, 40) }; if (g(l, 'salle')) b.salle = court(g(l, 'salle'), 40); const hb = entier(g(l, 'haut')); if (hb != null && hb >= 4 && hb <= 52) b.haut = hb; baies.set(norm(id), b); }); }
    Object.values(PHYS).forEach(E2 => { if (!E2.baie) return; const k = norm(E2.baie); if (!baies.has(k)) baies.set(k, { id: E2.baie, nom: /^baie/i.test(E2.baie) ? E2.baie : 'Baie ' + E2.baie }); E2.baie = baies.get(k).id; });
    if (baies.size) projet.BAIES = [...baies.values()];
    // Un port cité qui n'existe pas sur la façade : le câble est gardé, sans ce port, et l'aperçu le dit.
    const Ph = racine.AtlasPhysique || (typeof require === 'function' ? require('./physique.js') : null);
    if (Ph) liensPhys.forEach(l => { [['a', 'pa'], ['b', 'pb']].forEach(([e, p]) => { if (l[p] == null) return; const ports = Ph.portsDe(projet, l[e]), ok = Ph.resoudre(Object.fromEntries(Object.entries(ports).map(([k, v]) => [k, { label: v }])), l[p]);
      if (!ok) { rapport.notes.push(`Câblage : le port « ${l[p]} » n'existe pas sur ${PHYS[l[e]].name} (${Ph.TYPES[PHYS[l[e]].type] || 'Serveur'}). Le câble est gardé, sur le premier port libre.`); delete l[p]; } }); });
    rapport.cables = liensPhys.filter(l => l.k === 'cable').length;
    rapport.satures = Rg ? Object.keys(PHYS).map(id => [PHYS[id].name, Rg.portsDe(projet, id)]).filter(([, pp]) => pp.sature).map(([n, pp]) => `${n} (${pp.occupes}/${pp.total})`) : [];
    if (rapport.satures.length) rapport.notes.push('Plus de port libre sur : ' + rapport.satures.join(', ') + '.');
    if (opts.dessin) { rapport.origine = opts.dessin; rapport.colonnes = null; rapport.ignorees = []; (opts.notes || []).forEach(n => rapport.notes.push(n)); }
    rapport.fusions = [...ecritures.values()].filter(e => e.size > 1).map(e => [...e]);
    rapport.couches = Object.keys(TIER).length;
    Object.assign(rapport, { flux: lignes.length, noeuds: N.length, liens: E.length, simulations: Object.keys(SCN).length, serveurs: Object.keys(PHYS).length });
    if (rapport.sansLien.length) rapport.notes.push(`${rapport.sansLien.length} flux n'ont pas de trait dans la vue d'ensemble : ${rapport.sansLien.length - rapport.jamaisTraces.length} sont tracés en zoomant dans leur zone` + (rapport.jamaisTraces.length ? `, ${rapport.jamaisTraces.length} restent sans trait (${rapport.jamaisTraces.join(', ')}).` : '.'));
    return { projet, rapport };
  }

  // Modèle à remplir : un classeur d'exemple (données fictives). Seule la feuille « Flux » est obligatoire.
  function feuillesModele() {
    return [
      { nom: 'Lisez-moi', entete: 1, largeurs: [120], lignes: [
        ['Modèle Atlas : matrice de flux, architecture physique et points à suivre'], [],
        ['Comment faire'],
        ['1. Remplacez les lignes d’exemple par les vôtres. Gardez les titres de colonnes.'],
        ['2. Dans Atlas, cliquez « Importer ». Un aperçu montre ce qui a été compris avant de créer quoi que ce soit.'],
        ['3. Retouchez le résultat sur le schéma avec « Modifier », puis enregistrez une version.'], [],
        ['Ce que chaque feuille produit'],
        ['Flux (obligatoire) : une ligne par flux. Source, Destination et Port suffisent. Atlas en tire le schéma, la matrice, la synthèse et une simulation par catégorie.'],
        ['Zones : le nom lisible de chaque zone, son site (une couche du schéma par site) et l’équipement qui l’héberge. Une zone qui contient plusieurs composants s’ouvre d’un double-clic.'],
        ['Baies : les baies de la salle, avec leur hauteur en unités (42 U par défaut).'],
        ['Équipements : serveurs, switchs, pare-feu… avec leur type, leur modèle, leur baie, leur position (unité basse) et leur hauteur. Chacun est dessiné comme le vrai dans la baie. Sans position, il est rangé de haut en bas.'],
        ['Câblage : un câble par ligne, du port d’un équipement au port d’un autre, avec son type. Atlas refuse un port qui n’existe pas sur la façade et signale un port utilisé deux fois.'],
        ['À vérifier : les points ouverts du dossier. Ils s’affichent sur la fiche du diagramme et se cochent « clos » ensuite.'], [],
        ['Valeurs comprises'],
        ['Statut d’un flux : vide (en service), Prévu, Demandé, Optionnel, À confirmer, À définir, Fermé. Chaque statut a son signe sur le schéma et son filtre.'],
        ['Catégorie d’un flux : texte libre (DATA, ADM…). Chaque catégorie devient un filtre, un style de trait et une simulation.'],
        ['Type d’équipement : Serveur, Switch, Pare-feu, Routeur, Stockage, HSM, Panneau de brassage, Passe-câbles.'],
        ['Port d’un câble : un numéro (3) ou le nom du port. Switch : 1 à 48, sfp1 à sfp4. Serveur : eth0, eth1…, bmc. Pare-feu : wan, dmz, lan1 à lan4, ha, mgmt. Routeur : wan0, wan1, lan1 à lan4, sfp1. Stockage : c1p1, c1p2, c2p1, c2p2.'],
        ['Type de câble : Cuivre (par défaut), Fibre, Hors bande (réseau d’administration).'],
        ['État d’un point : Ouvert ou Clos.'], [],
        ['Astuces'],
        ['Plusieurs zones dans une case : « Z-WEB / Z-APP » crée un flux vers chacune. « Z-* » désigne toutes les zones qui commencent par Z-.'],
        ['Dans « À vérifier », la colonne Flux cite des identifiants (D04) ou une plage (A01–A03) : ces flux passent « à confirmer » sur le schéma.'],
        ['Une colonne vide ou absente ne gêne pas. Supprimez les feuilles dont vous ne vous servez pas, sauf « Flux ».'],
        ['N’inventez pas un port ou un nom : laissez le statut « À définir » et ajoutez un point dans « À vérifier ».'],
        ['Le menu ⋯ d’Atlas, « Tout en Excel », rend un classeur de la même forme : vous pouvez le corriger et le réimporter.'],
      ] },
      { nom: 'Flux', largeurs: [8, 12, 16, 26, 18, 26, 16, 16, 40, 14, 40], lignes: [
        ['ID', 'Catégorie', 'Source (zone)', 'Source', 'Destination (zone)', 'Destination', 'Port(s)', 'Protocole', 'Application', 'Statut', 'Remarque'],
        ['D01', 'DATA', 'EXT-CLI', 'Client', 'Z-WEB', 'Portail web', 'TCP 443', 'HTTPS', 'Navigation et commandes', '', 'En service'],
        ['D02', 'DATA', 'Z-WEB', 'Portail web', 'Z-APP', 'API', 'TCP 8443', 'HTTPS', 'Appels de l’API', 'Prévu', 'Port cité dans « À vérifier »'],
        ['D03', 'DATA', 'Z-APP', 'API', 'Z-DATA', 'PostgreSQL', 'TCP 5432', 'PostgreSQL TLS', 'Lecture et écriture', '', ''],
        ['D04', 'DATA', 'Z-APP', 'API', 'Z-APP', 'File de tâches', 'TCP 6379', 'Redis', 'Tâches en attente', 'Optionnel', 'Flux interne à la zone : visible en ouvrant Z-APP'],
        ['A01', 'ADM', 'EXT-ADM', 'Administrateur', 'Z-ADM', 'Bastion', 'TCP 22', 'SSH', 'Administration', 'Demandé', 'Ouverture demandée à l’équipe réseau'],
        ['A02', 'ADM', 'Z-ADM', 'Bastion', 'Z-WEB / Z-APP / Z-DATA', 'Serveurs', 'TCP 22', 'SSH', 'Rebond vers les serveurs', 'Prévu', 'Une case, trois zones'],
      ] },
      { nom: 'Zones', largeurs: [12, 26, 20, 16, 40], lignes: [
        ['Zone', 'Nom', 'Site', 'Hôte', 'Contenu'],
        ['Z-WEB', 'Portail', 'Salle A', 'SRV-FRONT', 'Portail web'],
        ['Z-APP', 'Applications', 'Salle A', 'SRV-APP', 'API, file de tâches'],
        ['Z-DATA', 'Données', 'Salle A', 'SRV-DATA', 'PostgreSQL'],
        ['Z-ADM', 'Administration', 'Salle A', 'SRV-APP', 'Bastion'],
        ['EXT-CLI', 'Clients', 'Internet', '', 'Navigateurs'],
        ['EXT-ADM', 'Administrateurs', 'Internet', '', 'Postes d’administration'],
      ] },
      { nom: 'Baies', largeurs: [10, 20, 20, 14], lignes: [
        ['Baie', 'Nom', 'Salle', 'Hauteur (U)'],
        ['A', 'Baie A', 'Salle A', '42'],
      ] },
      { nom: 'Équipements', largeurs: [16, 12, 14, 8, 36, 30, 8, 14, 14], lignes: [
        ['Équipement', 'Type', 'Site', 'Ports', 'Description', 'Modèle', 'Baie', 'Position (U)', 'Hauteur (U)'],
        ['SRV-FRONT', 'Serveur', 'Salle A', '2', 'Serveur frontal', 'Serveur 1U', 'A', '40', '1'],
        ['SRV-APP', 'Serveur', 'Salle A', '2', 'Serveur applicatif', 'Serveur 1U', 'A', '39', '1'],
        ['SRV-DATA', 'Serveur', 'Salle A', '2', 'Serveur de bases de données', 'Serveur 1U', 'A', '38', '1'],
        ['SW-CORE', 'Switch', 'Salle A', '8', 'Commutateur de la salle', 'Switch 8 ports', 'A', '41', '1'],
        ['FW-EDGE', 'Pare-feu', 'Salle A', '4', 'Pare-feu d’entrée', 'Pare-feu 6 ports', 'A', '42', '1'],
      ] },
      { nom: 'Câblage', largeurs: [16, 8, 16, 8, 30, 12, 10], lignes: [
        ['Équipement A', 'Port A', 'Équipement B', 'Port B', 'Usage', 'Type', 'Longueur'],
        ['FW-EDGE', 'wan', 'SW-CORE', '1', 'Lien montant', 'Cuivre', '1 m'],
        ['SW-CORE', '2', 'SRV-FRONT', 'eth0', 'Réseau de production', 'Cuivre', '2 m'],
        ['SW-CORE', '3', 'SRV-APP', 'eth0', 'Réseau de production', 'Cuivre', '2 m'],
        ['SW-CORE', '4', 'SRV-DATA', 'eth0', 'Réseau de production', 'Cuivre', '3 m'],
      ] },
      { nom: 'À vérifier', largeurs: [50, 20, 14, 10], lignes: [
        ['Point', 'Avec qui', 'Flux', 'État'],
        ['Le port de l’API est-il définitif ?', 'Équipe applicative', 'D02', 'Ouvert'],
        ['Le bastion est-il le seul point d’entrée d’administration ?', 'Équipe sécurité', '', 'Clos'],
      ] },
    ];
  }

  // Navigateur : lit un fichier choisi par l'utilisateur (.xlsx, .csv ou .json) et renvoie un projet contrôlé.
  const enJSON = p => JSON.stringify(p, (k, v) => k.startsWith('_') || typeof v === 'function' ? undefined : v);
  // Un dossier choisi dans le navigateur (liste de fichiers) : un dépôt de code, lu ici, jamais envoyé tel quel.
  const nomDossier = L => { const c = (L[0] && (L[0].webkitRelativePath || L[0].name)) || ''; return c.includes('/') ? c.split('/')[0] : 'dossier'; };
  async function dossierVersProjet(L) {
    const D = racine.AtlasDepot;
    if (!D) throw new Error('Lecture des dépôts de code indisponible.');
    const gardes = L.filter(f => D.garder(f.webkitRelativePath || f.name, f.size));
    if (!gardes.length) throw new Error('Aucun fichier de code dans ce dossier (JavaScript, TypeScript, Python ou Go), hors dépendances et tests.');
    const fichiers = await Promise.all(gardes.map(async f => ({ chemin: f.webkitRelativePath || f.name, texte: await f.text() })));
    const lu = D.versFeuilles(fichiers);
    return tableurVersProjet(lu.feuilles, { nom: lu.nom, fichier: nomDossier(L), dessin: 'Dépôt de code', notes: lu.notes });
  }
  async function fichierVersProjet(f) {
    const X = racine.AtlasXlsx, R = racine.ArchRegles;
    const dossier = f && typeof f.length === 'number' && f.name === undefined;
    if (!dossier && f.size > 30 * 1024 * 1024) throw new Error('Fichier trop volumineux (30 Mo au plus).');
    const base = dossier ? nomDossier([...f]) : f.name.replace(/\.[^.]+$/, '');
    let projet, rapport = null, texteInfra = '', formatInfra = null;
    if (dossier) ({ projet, rapport } = await dossierVersProjet([...f]));
    else if (/\.json$/i.test(f.name)) projet = JSON.parse(await f.text());
    else if (racine.AtlasInfra && /\.(ya?ml|tf|tfstate|hcl|nmap|gnmap|xml)$/i.test(f.name) && (texteInfra = await f.text(), formatInfra = racine.AtlasInfra.detecter(f.name, texteInfra))) {
      // Docker Compose, Kubernetes, Nmap ou Terraform : ramené à des feuilles, puis même chemin qu'un tableur.
      const lu = racine.AtlasInfra.versFeuilles(formatInfra, texteInfra);
      ({ projet, rapport } = tableurVersProjet(lu.feuilles, { nom: base.replace(/[_-]+/g, ' '), fichier: f.name, dessin: racine.AtlasInfra.FORMATS[formatInfra], notes: lu.notes }));
    }
    else if (/\.(ya?ml|tf|tfstate|hcl|nmap|gnmap)$/i.test(f.name)) throw new Error('Fichier non reconnu : Atlas lit un fichier Docker Compose (table « services »), des manifestes Kubernetes (« kind », « apiVersion »), une sortie Nmap (-oX ou -oG) ou du Terraform (.tf, .tfstate).');
    else if (/\.(drawio|xml|mmd|mermaid|md)$/i.test(f.name)) {
      // Dessin draw.io ou organigramme Mermaid : ramené à des feuilles, puis même chemin qu'un tableur.
      const G = racine.AtlasDiagrammes, texte = await f.text(), drawio = /\.(drawio|xml)$/i.test(f.name);
      const lu = drawio ? await G.drawioVersFeuilles(texte) : G.mermaidVersFeuilles(texte);
      ({ projet, rapport } = tableurVersProjet(lu.feuilles, { nom: base.replace(/[_-]+/g, ' '), fichier: f.name, dessin: drawio ? 'draw.io' : 'Mermaid', notes: lu.notes, positions: lu.positions }));
    }
    else {
      const feuilles = /\.csv$/i.test(f.name) ? X.lireCsv(await f.text(), base) : await X.lireXlsx(await f.arrayBuffer());
      ({ projet, rapport } = tableurVersProjet(feuilles, { nom: base.replace(/[_-]+/g, ' '), fichier: f.name }));
    }
    if (!projet || typeof projet !== 'object' || Array.isArray(projet)) throw new Error('Ce fichier JSON ne décrit pas un projet.');
    projet = JSON.parse(enJSON(projet));
    const r = R.controler(JSON.parse(enJSON(projet)), { corriger: false });
    R.deplier(JSON.parse(enJSON(projet))).forEach(z => r.erreurs.push(...R.controler(z, { corriger: false }).erreurs));
    if (r.erreurs.length) throw new Error('Données refusées :\n· ' + r.erreurs.slice(0, 8).join('\n· '));
    return { projet, rapport, avertissements: r.avertissements };
  }

  const API = { tableurVersProjet, fichierVersProjet, feuillesModele, nomDossier };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasImport = API;
})(typeof window !== 'undefined' ? window : globalThis);
