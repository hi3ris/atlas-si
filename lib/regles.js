// Règles de contrôle des fichiers projets/*.js — partagées par le moteur (navigateur) et tools/validate.mjs (Node).
// controler(P, {corriger}) renvoie {erreurs, avertissements, infos}. Avec corriger:true, les entrées invalides
// sont retirées de P (le moteur peut alors afficher le reste au lieu d'une page vide).
(function (racine) {
  'use strict';
  const ICONES = racine.AtlasIcones || (typeof require === 'function' ? require('./icones.js') : null);
  const HTML = /<[a-zàâçéèêëîïôûù]/i;
  const STATUTS = ['ferme', 'demande', 'a-confirmer', 'a-definir', 'optionnel', 'repli', 'prevu'];
  // Échec d'un flux à une étape de simulation.
  const ECHECS = ['perdu', 'refuse'];
  const STATUTS_PROJET = ['production', 'cible', 'archive'];

  function chainesHorsTitre(P) {
    const out = [];
    (function marche(v, chemin) {
      if (typeof v === 'string') { out.push([chemin, v]); return; }
      if (Array.isArray(v)) { v.forEach((x, i) => marche(x, chemin + '[' + i + ']')); return; }
      if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (k === 'titre' || k.startsWith('_')) continue; marche(v[k], chemin + '.' + k); }
    })(P, P.slug || '?');
    return out;
  }

  // Vues « zoom » d'un projet (P.zooms) : chacune devient un sous-projet affichable à l'adresse #<slug>~<id du nœud>.
  function deplier(P) {
    if (!P || !P.zooms || typeof P.zooms !== 'object') return [];
    const e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return Object.keys(P.zooms).filter(id => P.zooms[id] && typeof P.zooms[id] === 'object' && /^[A-Za-z0-9_-]+$/.test(id)).map(id => {
      const z = P.zooms[id], lib = z.lib || id;
      return Object.assign({ statut: P.statut, maj: P.maj, sources: P.sources, diffusion: P.diffusion, accentLabel: P.accentLabel }, z,
        { slug: P.slug + '~' + id, nom: P.nom + ' › ' + lib, titre: e(P.nom) + ' › <b>' + e(lib) + '</b>', _parent: P.slug, _zone: id, _local: P._local });
    });
  }

  const TYPES_EQUIPEMENT = ['serveur', 'switch', 'parefeu', 'routeur', 'stockage', 'hsm', 'brassage', 'passecables', 'autre'];

  // Ports d'un équipement de la vue physique : total déclaré, ports pris par un câble, ports libres.
  // Un câble sans numéro de port compte quand même pour un port occupé.
  function portsDe(P, id) {
    const S = (P.PHYS || {})[id] || {}, total = Number.isInteger(S.ports) && S.ports > 0 ? S.ports : null;
    const cables = [], pris = new Map(); let sansNumero = 0;
    (((P.physLayout || {}).liens) || []).forEach(l => {
      if (l.k !== 'cable' || (l.a !== id && l.b !== id)) return;
      const port = l.a === id ? l.pa : l.pb, autre = l.a === id ? l.b : l.a, portAutre = l.a === id ? l.pb : l.pa;
      cables.push({ port: port == null ? null : port, autre, portAutre: portAutre == null ? null : portAutre, note: l.note || '' });
      if (port == null) sansNumero++; else pris.set(port, (pris.get(port) || 0) + 1);
    });
    const occupes = pris.size + sansNumero;
    const libres = [];
    if (total) for (let i = 1; i <= total; i++) if (!pris.has(i)) libres.push(i);
    // Les câbles sans numéro prendront des ports libres : on les retire du compte disponible.
    // Un port nommé (« eth0 ») occupe lui aussi un des ports déclarés.
    const nommes = [...pris.keys()].filter(p => typeof p !== 'number').length;
    const disponibles = total ? Math.max(0, libres.length - sansNumero - nommes) : null;
    return { total, occupes, cables, pris, libres, disponibles, sature: total != null && occupes >= total };
  }

  function boite(n) { const w = n.w || 150, h = n.h || 50; return { x0: n.x - w / 2, x1: n.x + w / 2, y0: n.y - h / 2, y1: n.y + h / 2 }; }

  // Matrice sans code : reprise de P.matrice.sections si présent (import d'un tableur), sinon calculée à partir des flux.
  // Une section par couple de couches ; sont exclus : mx:false, télémétrie, flux locaux, flux prévus, même couche.
  function matriceAuto(P) {
    return function (h) {
      const nd = id => P.N.find(n => n.id === id) || {};
      const nom = t => (P.TIER[t] || {}).n || t;
      const secs = new Map();
      P.E.forEach(e => {
        if (e.mx === false || e.interne === true || ['tel', 'intra', 'local'].includes(e.c) || e.statut === 'prevu') return;
        const a = nd(e.s), b = nd(e.t);
        if (a.t === b.t) return;
        const k = nom(a.t).toUpperCase() + '  →  ' + nom(b.t).toUpperCase();
        if (!secs.has(k)) secs.set(k, []);
        const st = e.statut && e.statut !== 'ferme' ? ' (' + e.statut + ')' : '';
        secs.get(k).push([String(e.p), e.proto || 'TCP', String(a.l).slice(0, 17), String(b.l).slice(0, 17), e.r + st]);
      });
      if (P.matrice && Array.isArray(P.matrice.sections)) {
        let o = h.MXB + '\n   MATRICE DES FLUX — ' + String(P.nom).toUpperCase() + '\n' + h.MXB + '\n\n';
        P.matrice.sections.forEach(sec => { o += h.mxSec(String(sec.titre).toUpperCase(), sec.lignes || []); });
        return o;
      }
      let out = h.MXB + '\n   MATRICE DES FLUX — ' + String(P.nom).toUpperCase() + '\n   Calculée à partir des flux du schéma\n' + h.MXB + '\n\n';
      secs.forEach((rows, k) => { out += h.mxSec(k, rows); });
      return out;
    };
  }

  function controler(P, opts) {
    const corriger = !!(opts && opts.corriger);
    const erreurs = [], avertissements = [], infos = [];
    const err = m => erreurs.push(m), av = m => avertissements.push(m), info = m => infos.push(m);
    const s = P && P.slug ? P.slug : '(sans slug)';
    if (!P || typeof P !== 'object') { err('projet illisible'); return { erreurs, avertissements, infos }; }
    for (const k of ['slug', 'nom', 'titre', 'TIER', 'N', 'E', 'filtres', 'view']) if (P[k] == null) err(`${s} : champ obligatoire « ${k} » absent`);
    if (erreurs.length) return { erreurs, avertissements, infos };
    if (/[\/#?&\s]/.test(P.slug)) err(`${s} : le slug ne doit contenir ni « / », ni « # », ni espace`);
    if (P.slug === 'dependances') err(`${s} : le slug « dependances » est réservé à la vue transverse`);
    if (P.statut != null && !STATUTS_PROJET.includes(P.statut)) err(`${s} : statut de projet « ${P.statut} » inconnu (${STATUTS_PROJET.join(', ')})`);
    if (P.maj != null && !/^\d{4}-\d{2}-\d{2}$/.test(P.maj)) err(`${s} : maj doit être au format AAAA-MM-JJ`);
    if (P.statut == null || P.maj == null) av(`${s} : renseigner statut (${STATUTS_PROJET.join(' | ')}) et maj (AAAA-MM-JJ) du projet`);
    P.D = P.D || {}; P.SCN = P.SCN || {}; P.ARCH = P.ARCH || []; P.BANDS = P.BANDS || []; P.FW = P.FW || [];
    P.PHYS = P.PHYS || {}; P.FWRULES = P.FWRULES || {}; P.physLayout = P.physLayout || { viewBox: '0 0 940 600', S: {}, FB: [], liens: [] };

    // nœuds
    const ids = new Set();
    P.N = P.N.filter(n => {
      if (!n || !n.id) { err(`${s} : nœud sans id`); return !corriger; }
      if (ids.has(n.id)) { err(`${s} : id de nœud en double « ${n.id} »`); return !corriger; }
      if (!P.TIER[n.t]) { err(`${s} : nœud ${n.id} : tier « ${n.t} » inconnu`); return !corriger; }
      if (n.ic != null && !(ICONES && ICONES.connue(n.ic))) { av(`${s} : nœud ${n.id} : icône « ${n.ic} » inconnue (elle sera devinée d'après le nom)`); if (corriger) delete n.ic; }
      ids.add(n.id); return true;
    });
    // flux
    const vus = new Set();
    P.E = P.E.filter(e => {
      if (!ids.has(e.s) || !ids.has(e.t)) { err(`${s} : flux ${e.s}>${e.t} : extrémité inconnue`); return !corriger; }
      const k = e.s + '>' + e.t;
      if (vus.has(k)) { err(`${s} : flux en double ${k} (les scénarios ne peuvent pas les distinguer)`); return !corriger; }
      vus.add(k);
      if (e.revu != null && !(typeof e.revu === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.revu) && !isNaN(Date.parse(e.revu)))) { err(`${s} : flux ${k} : « revu » doit être une date AAAA-MM-JJ`); if (corriger) delete e.revu; }
      if (e.statut != null && !STATUTS.includes(e.statut)) err(`${s} : flux ${k} : statut « ${e.statut} » inconnu (${STATUTS.join(', ')})`);
      if (e.via != null && !(Array.isArray(e.via) && e.via.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))) { err(`${s} : flux ${k} : via doit être une liste de points [x, y]`); if (corriger) delete e.via; }
      if (e.interne != null && typeof e.interne !== 'boolean') { err(`${s} : flux ${k} : « interne » vaut true ou false`); if (corriger) delete e.interne; }
      if (e.fw != null && P.FWRULES && !P.FWRULES[e.fw]) av(`${s} : flux ${k} : pare-feu « ${e.fw} » absent de FWRULES`);
      return true;
    });
    // scénarios
    for (const [k, sc] of Object.entries(P.SCN)) {
      (sc.steps || []).forEach((st, i) => {
        const ok = (st.e || []).filter(x => vus.has(x));
        if (ok.length !== (st.e || []).length) err(`${s} : scénario ${k}, étape ${i + 1} : flux inconnu (${(st.e || []).filter(x => !vus.has(x)).join(', ')})`);
        if (corriger) st.e = ok;
        // Cartes mises en alerte à cette étape (facultatif).
        if (st.n != null) { const connus = (Array.isArray(st.n) ? st.n : []).filter(x => P.N.some(m => m.id === x)); if (!Array.isArray(st.n) || connus.length !== st.n.length) err(`${s} : scénario ${k}, étape ${i + 1} : carte en alerte inconnue`); if (corriger) { if (connus.length) st.n = connus; else delete st.n; } }
        // Libellé propre à l'étape (l) et échec (x), par flux : les clés sont des flux de l'étape.
        for (const [champ, nom] of [['l', 'libellé'], ['x', 'échec']]) {
          if (st[champ] == null) continue;
          const o = st[champ], bon = o && typeof o === 'object' && !Array.isArray(o);
          const hors = bon ? Object.keys(o).filter(x => !(st.e || []).includes(x)) : [];
          const faux = bon ? Object.keys(o).filter(x => champ === 'x' ? !ECHECS.includes(o[x]) : typeof o[x] !== 'string') : [];
          if (!bon) { err(`${s} : scénario ${k}, étape ${i + 1} : « ${champ} » doit être un objet { "SRC>CIBLE": … }`); if (corriger) delete st[champ]; }
          else if (hors.length) { err(`${s} : scénario ${k}, étape ${i + 1} : ${nom} pour un flux absent de l'étape (${hors.join(', ')})`); if (corriger) hors.forEach(x => delete o[x]); }
          else if (faux.length) { err(`${s} : scénario ${k}, étape ${i + 1} : ${nom} invalide pour ${faux.join(', ')}${champ === 'x' ? ' (' + ECHECS.join(' ou ') + ')' : ''}`); if (corriger) faux.forEach(x => delete o[x]); }
        }
        // Techniques MITRE ATT&CK de l'étape (m) : une liste d'identifiants « T1234 » ou « T1234.001 ».
        if (st.m != null) { const bons = (Array.isArray(st.m) ? st.m : []).filter(x => typeof x === 'string' && /^T\d{4}(\.\d{3})?$/.test(x)); if (!Array.isArray(st.m) || bons.length !== st.m.length) err(`${s} : scénario ${k}, étape ${i + 1} : « m » doit lister des techniques ATT&CK (T1190, T1566.001…)`); if (corriger) { if (bons.length) st.m = [...new Set(bons)]; else delete st.m; } }
        if (st.t != null && isNaN(Date.parse(st.t))) err(`${s} : scénario ${k}, étape ${i + 1} : horodatage t invalide (${st.t})`);
        if (st.t != null && i > 0 && sc.steps[i - 1].t && Date.parse(st.t) < Date.parse(sc.steps[i - 1].t)) av(`${s} : scénario ${k}, étape ${i + 1} : horodatage antérieur à l’étape précédente`);
      });
    }
    // Ancrage au code : le dépôt et le commit que le diagramme décrit. Sources : textes, ou { t, url }.
    const web = u => typeof u === 'string' && /^https:\/\/[^\s<>"']+$/.test(u);
    if (P.ref != null) {
      const r = P.ref;
      if (!r || typeof r !== 'object' || Array.isArray(r)) { err(`${s} : « ref » doit être un objet { depot, commit, branche }`); if (corriger) delete P.ref; }
      else {
        if (r.depot != null && !web(r.depot)) { err(`${s} : ref.depot doit être une adresse https`); if (corriger) delete r.depot; }
        if (r.commit != null && !/^[0-9a-f]{7,40}$/i.test(String(r.commit))) { err(`${s} : ref.commit doit être l'empreinte d'un commit (7 à 40 chiffres hexadécimaux)`); if (corriger) delete r.commit; }
        if (r.branche != null && (typeof r.branche !== 'string' || r.branche.length > 120)) { err(`${s} : ref.branche doit être un texte court`); if (corriger) delete r.branche; }
      }
    }
    if (Array.isArray(P.sources)) P.sources.forEach((x, i) => {
      if (typeof x === 'string') return;
      if (!x || typeof x !== 'object' || typeof x.t !== 'string' || !x.t.trim()) err(`${s} : source ${i + 1} : un texte, ou { t, url }`);
      else if (x.url != null && !web(x.url)) err(`${s} : source ${i + 1} : « url » doit être une adresse https`);
    });
    // vue logique
    P.ARCH.forEach(L => {
      if (L.fw) return;
      if (!P.TIER[L.tier]) { err(`${s} : couche ARCH « ${L.title} » : tier « ${L.tier} » inconnu`); if (corriger) L._ko = true; return; }
      (L.groups || []).forEach(g => {
        const bad = g.ids.filter(i => !ids.has(i));
        if (bad.length) { err(`${s} : ARCH « ${g.n} » : ids inconnus ${bad.join(', ')}`); if (corriger) g.ids = g.ids.filter(i => ids.has(i)); }
      });
    });
    if (corriger) P.ARCH = P.ARCH.filter(L => !L._ko);
    const nbFwArch = P.ARCH.filter(L => L.fw).length;
    if (nbFwArch && nbFwArch !== P.FW.length) av(`${s} : ${nbFwArch} bandeaux pare-feu dans ARCH pour ${P.FW.length} dans FW (sous-titres repris dans l'ordre)`);
    P.ARCH.filter(L => L.fw && L.sub != null).forEach(L => av(`${s} : ARCH « ${L.fw} » recopie un sous-titre : le supprimer, il est repris de FW`));
    P.BANDS.forEach(b => { if (!P.TIER[b.t]) err(`${s} : bande de tier inconnu « ${b.t} »`); });
    // vue physique
    const S = P.physLayout.S || {};
    for (const k of Object.keys(S)) {
      if (!P.PHYS[k]) { err(`${s} : physLayout.S.${k} sans fiche PHYS`); if (corriger) delete S[k]; }
      else if (!P.TIER[P.PHYS[k].tier]) { err(`${s} : PHYS.${k} : tier « ${P.PHYS[k].tier} » inconnu`); if (corriger) delete S[k]; }
    }
    P.physLayout.FB = (P.physLayout.FB || []).filter(f => { if (!P.FWRULES[f.id]) { err(`${s} : pare-feu physique ${f.id} sans FWRULES`); return !corriger; } return true; });
// Câbles de la baie : chaque port nommé existe sur la façade de son équipement.
    { const Ph = racine.AtlasPhysique || (typeof require === 'function' ? require('./physique.js') : null); if (Ph) { const r = Ph.controler(P); r.erreurs.forEach(m => err(`${s} : ${m}`)); r.infos.forEach(m => info(`${s} : ${m}`)); } }
    if (P.BAIES != null) { if (!Array.isArray(P.BAIES)) err(`${s} : « BAIES » doit être une liste`); else P.BAIES.forEach((b, i) => { if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !b.id) err(`${s} : baie n° ${i + 1} sans identifiant`); }); }
// Points ouverts : un texte, ou { t, clos }.
    if (P.ecarts != null) { if (!Array.isArray(P.ecarts)) err(`${s} : « ecarts » doit être une liste`); else P.ecarts.forEach((x, i) => { const ok = typeof x === 'string' || (x && typeof x === 'object' && typeof x.t === 'string' && (x.clos === undefined || typeof x.clos === 'boolean')); if (!ok) err(`${s} : point ouvert n° ${i + 1} mal formé (un texte, ou { t, clos })`); }); }
        P.physLayout.liens = (P.physLayout.liens || []).filter(l => { if (!S[l.a] || !S[l.b]) { err(`${s} : lien physique ${l.a}>${l.b} vers un serveur inconnu`); return !corriger; } return true; });
    // équipements : type, ports, câblage port à port, hébergement des composants
    for (const k of Object.keys(P.PHYS)) {
      const E = P.PHYS[k];
      if (E.type != null && !TYPES_EQUIPEMENT.includes(E.type)) { av(`${s} : équipement « ${E.name} » : type « ${E.type} » inconnu (${TYPES_EQUIPEMENT.join(', ')})`); if (corriger) E.type = 'autre'; }
      if (E.ports != null && !(Number.isInteger(E.ports) && E.ports >= 0 && E.ports <= 512)) { err(`${s} : équipement « ${E.name} » : nombre de ports invalide`); if (corriger) delete E.ports; }
      if (!S[k]) continue;
      const pp = portsDe(P, k);
      for (const [port, n] of pp.pris) {
        // Un port nommé (« eth0 », « sfp1 ») est contrôlé sur la façade, plus haut. Ici : les numéros.
        if (typeof port === 'string' && /[a-z]/i.test(port)) { if (n > 1) err(`${s} : équipement « ${E.name} » : le port ${port} porte ${n} câbles`); continue; }
        if (!Number.isInteger(port) || port < 1) err(`${s} : équipement « ${E.name} » : numéro de port invalide (${port})`);
        else if (pp.total && port > pp.total) err(`${s} : équipement « ${E.name} » : le port ${port} n'existe pas (${pp.total} ports)`);
        if (n > 1) err(`${s} : équipement « ${E.name} » : le port ${port} porte ${n} câbles`);
      }
      if (pp.total && pp.occupes > pp.total) err(`${s} : équipement « ${E.name} » : ${pp.occupes} câbles pour ${pp.total} ports — il n'y a plus de port libre`);
      else if (pp.sature) info(`${s} : équipement « ${E.name} » : tous les ports sont pris (${pp.occupes}/${pp.total})`);
    }
    P.N.forEach(n => { if (n.hote != null && !P.PHYS[n.hote]) { err(`${s} : nœud ${n.id} : hébergé sur un équipement inconnu (${n.hote})`); if (corriger) delete n.hote; } });
    // filtres
    const cats = new Set(P.filtres.flatMap(f => f.cats || []));
    [...new Set(P.E.map(e => e.c))].filter(c => c !== 'wan' && c !== 'tel' && !cats.has(c)).forEach(c => av(`${s} : catégorie de flux « ${c} » sans filtre`));
    // fiches
    P.N.filter(n => !P.D[n.id]).forEach(n => av(`${s} : nœud ${n.id} sans fiche D`));
    // HTML dans les données (seul « titre » peut en contenir)
    chainesHorsTitre(P).forEach(([ch, v]) => { if (HTML.test(v)) av(`${s} : ${ch} contient « ${v.match(HTML)[0]}… » — échappé à l'affichage, mais préférer « ‹ › » ou une autre notation`); });
    // géométrie
    const bandeDe = {}; P.BANDS.forEach(b => { (bandeDe[b.t] = bandeDe[b.t] || []).push(b); });
    P.N.forEach((n, i) => {
      const a = boite(n);
      P.N.slice(i + 1).forEach(m => {
        const b = boite(m);
        if (a.x0 < b.x1 + 8 && b.x0 < a.x1 + 8 && a.y0 < b.y1 + 8 && b.y0 < a.y1 + 8) av(`${s} : nœuds ${n.id} et ${m.id} se chevauchent ou sont à moins de 8 px`);
      });
      if (n.t !== 'wan' && bandeDe[n.t] && !bandeDe[n.t].some(b => n.y >= b.y0 && n.y <= b.y1)) av(`${s} : nœud ${n.id} hors de la bande de son tier (${n.t})`);
      P.FW.forEach(f => { if (a.y0 < f.y + 24 && f.y < a.y1) av(`${s} : nœud ${n.id} posé sur le bandeau pare-feu « ${f.n} »`); });
    });
    // matrice
    let txt = '';
    if (typeof P.matrix !== 'function') P.matrix = matriceAuto(P);
    else {
      try {
        const mrow = c => c.join('  '), mxSec = (t, r) => t + '\n' + r.map(mrow).join('\n') + '\n';
        txt = P.matrix({ mrow, mxSec, MXL: '-', MXB: '=' }) || '';
        if (typeof txt !== 'string' || !txt.trim()) err(`${s} : matrix() renvoie un texte vide`);
      } catch (x) { err(`${s} : matrix() lève une erreur : ${x.message}`); }
    }
    if (txt) {
      const tierOf = id => (P.N.find(n => n.id === id) || {}).t;
      P.E.forEach(e => {
        if (e.mx === false || e.interne === true || ['tel', 'intra', 'local'].includes(e.c) || e.statut === 'prevu') return;
        if (tierOf(e.s) === tierOf(e.t)) return; // même couche : en général local, pas de règle pare-feu
        const ports = String(e.p || '').match(/\d{2,5}/g);
        if (!ports) return;
        const manquants = ports.filter(p => !new RegExp('(^|[^0-9])' + p + '([^0-9]|$)').test(txt));
        if (manquants.length) av(`${s} : flux ${e.s}>${e.t} (${e.p}) : port ${manquants.join(', ')} absent de la matrice (ajouter la ligne, ou mx:false si voulu)`);
      });
    }
    // infos
    const dansArch = new Set(P.ARCH.flatMap(L => (L.groups || []).flatMap(g => g.ids)));
    const horsArch = P.N.filter(n => !dansArch.has(n.id)).map(n => n.id);
    if (horsArch.length) info(`${s} : hors vue logique (choix de conception) : ${horsArch.join(', ')}`);
    return { erreurs, avertissements, infos };
  }

  const API = { controler, deplier, portsDe, TYPES_EQUIPEMENT, matriceAuto, STATUTS, STATUTS_PROJET, ECHECS };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.ArchRegles = API;
})(typeof window !== 'undefined' ? window : globalThis);
