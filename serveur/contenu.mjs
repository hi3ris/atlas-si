// Travail sur le contenu d'un diagramme, côté serveur, pour les agents :
//  - placer(contenu)      : met en page un contenu écrit à la main (couches en bandes, cartes en rangées) ;
//  - conseils(contenu)    : remarques qui ne bloquent pas l'enregistrement (texte long, cartes serrées, fiche absente) ;
//  - retoucher(contenu, opérations) : modifications fines (une carte, un flux, une fiche, un point ouvert) ;
//  - differ(a, b)         : ce qui a changé entre deux versions.
// Fonctions pures : elles ne touchent ni à la base ni au réseau.
import { createRequire } from 'node:module';
const { STATUTS, ECHECS } = createRequire(import.meta.url)('../lib/regles.js');
const ICONES = createRequire(import.meta.url)('../lib/icones.js');
const ANIME = createRequire(import.meta.url)('../lib/anime.js');
const ICONES3D = createRequire(import.meta.url)('../lib/icones-3d.js');
// Une icône du pack, par son identifiant. La liste est dans le guide des agents.
const icone = v => { if (!ICONES.connue(v)) throw new Error('« icone » inconnue. Exemples : serveur, base-de-donnees, pare-feu, application-web, utilisateur. La liste complète est dans le guide.'); return v; };

const copie = v => JSON.parse(JSON.stringify(v));
const ID = /^[A-Za-z0-9_]{1,40}$/;
const PAS = 192, LARGEUR = 150, MARGE = 110, BANDE = 108, ENTRE = 28, HAUT = 16, PAR_RANG = 6;
const grille = v => Math.round(v / 8) * 8;
const txt = (v, champ, max, { requis = false } = {}) => {
  if (v == null || v === '') { if (requis) throw new Error(`« ${champ} » manquant.`); return ''; }
  if (typeof v !== 'string' && typeof v !== 'number') throw new Error(`« ${champ} » doit être un texte.`);
  const t = String(v).trim();
  if (t.length > max) throw new Error(`« ${champ} » : ${max} caractères au plus.`);
  return t;
};

// ---------- Mise en page ----------
// Une bande par couche, dans l'ordre de TIER. Dans une bande, les cartes sont rangées pour suivre leurs voisines
// de la couche du dessus (moins de croisements). Les points de passage des flux sont retirés : ils ne valent plus.
export function placer(contenu) {
  const P = copie(contenu);
  if (!P || typeof P !== 'object' || !P.TIER || typeof P.TIER !== 'object' || !Array.isArray(P.N)) throw new Error('Pour placer : « TIER » et « N » sont attendus.');
  // L'ordre des couches : celui des bandes déjà posées s'il y en a (la base ne garde pas l'ordre des clés), sinon celui de TIER.
  const dejaLa = Array.isArray(P.BANDS) ? P.BANDS.filter(b => b && P.TIER[b.t]).sort((x, y) => x.y0 - y.y0).map(b => b.t) : [];
  const couches = [...new Set([...dejaLa, ...Object.keys(P.TIER)])], inconnue = P.N.find(n => !n || !couches.includes(n.t));
  if (inconnue) throw new Error(`Carte « ${inconnue && inconnue.id} » : couche « ${inconnue && inconnue.t} » inconnue (${couches.join(', ')}).`);
  const E = Array.isArray(P.E) ? P.E : [], rang = new Map();
  const voisins = id => E.filter(e => e && (e.s === id || e.t === id)).map(e => (e.s === id ? e.t : e.s));
  const parCouche = couches.map(t => P.N.filter(n => n.t === t));
  parCouche.forEach((cartes, i) => {
    if (i > 0) {
      const poids = n => { const v = voisins(n.id).filter(x => rang.has(x)).map(x => rang.get(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : Infinity; };
      const p = new Map(cartes.map((n, k) => [n.id, [poids(n), k]]));
      cartes.sort((a, b) => (p.get(a.id)[0] - p.get(b.id)[0]) || (p.get(a.id)[1] - p.get(b.id)[1]));
    }
    // Rang relatif au centre, pour comparer des couches de tailles différentes.
    cartes.forEach((n, k) => rang.set(n.id, cartes.length > 1 ? k / (cartes.length - 1) : 0.5));
  });
  const plusLarge = Math.max(1, ...parCouche.map(c => Math.min(c.length, PAR_RANG)));
  const w = grille(Math.max(900, 2 * MARGE + LARGEUR + (plusLarge - 1) * PAS));
  let y = HAUT; P.BANDS = [];
  parCouche.forEach((cartes, i) => {
    const rangs = Math.max(1, Math.ceil(cartes.length / PAR_RANG)), h = BANDE + (rangs - 1) * 72;
    P.BANDS.push({ t: couches[i], y0: y, y1: y + h });
    for (let r = 0; r < rangs; r++) {
      const ligne = cartes.slice(r * PAR_RANG, (r + 1) * PAR_RANG), x0 = w / 2 - ((ligne.length - 1) * PAS) / 2;
      ligne.forEach((n, k) => { n.x = grille(x0 + k * PAS); n.y = grille(y + 56 + r * 72); });
    }
    y += h + ENTRE;
  });
  P.view = { w, h: y - ENTRE + HAUT + 8 };
  E.forEach(e => { if (e && e.via) delete e.via; });
  return P;
}

// ---------- Conseils (non bloquants) ----------
export function conseils(contenu) {
  const r = [], N = Array.isArray(contenu && contenu.N) ? contenu.N.filter(n => n && typeof n === 'object') : [], E = Array.isArray(contenu && contenu.E) ? contenu.E : [], D = (contenu && contenu.D) || {};
  for (const n of N) {
    if (String(n.l || '').length > 20) r.push(`Carte ${n.id} : nom de ${String(n.l).length} caractères, il sera coupé au-delà de 20.`);
    if (String(n.s || '').length > 28) r.push(`Carte ${n.id} : sous-titre de ${String(n.s).length} caractères, il sera coupé au-delà de 28.`);
    if (D[n.id] && !String(D[n.id].role || '').trim()) r.push(`Carte ${n.id} : fiche sans rôle.`);
    if (!E.some(e => e && (e.s === n.id || e.t === n.id))) r.push(`Carte ${n.id} : aucun flux ne la touche.`);
  }
  for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
    const a = N[i], b = N[j];
    if (Number.isFinite(a.x) && Number.isFinite(b.x) && Math.abs(a.y - b.y) < (a.h || 50) && Math.abs(a.x - b.x) < ((a.w || LARGEUR) + (b.w || LARGEUR)) / 2 + 24)
      r.push(`Cartes ${a.id} et ${b.id} : trop proches (${Math.abs(a.x - b.x)} px d'écart, 190 conseillés).`);
  }
  const ouverts = (Array.isArray(contenu && contenu.ecarts) ? contenu.ecarts : []).filter(p => !(p && typeof p === 'object' && p.clos)).length;
  const incertains = E.filter(e => e && (e.statut === 'a-confirmer' || e.statut === 'a-definir')).length;
  if (incertains && !ouverts) r.push(`${incertains} flux à confirmer ou à définir, mais aucun point ouvert ne le dit.`);
  return r.slice(0, 40);
}

// ---------- Retouches ----------
const point = p => (p && typeof p === 'object') ? { t: String(p.t || ''), clos: p.clos === true } : { t: String(p || ''), clos: false };
const ecrirePoint = p => (p.clos ? { t: p.t, clos: true } : p.t);
const fiche = (avant, f) => {
  if (f == null) return avant;
  if (typeof f !== 'object' || Array.isArray(f)) throw new Error('« fiche » : un objet { role, ports, flux, note }.');
  const r = Object.assign({ role: '', ports: '', flux: '', note: '' }, avant || {});
  for (const k of ['role', 'ports', 'flux', 'note']) if (f[k] !== undefined) r[k] = txt(f[k], 'fiche.' + k, 600);
  return r;
};
const OPERATIONS = {
  ajouter_carte(P, o) {
    const id = String(o.id || '');
    if (!ID.test(id)) throw new Error('« id » : lettres, chiffres et « _ », 40 caractères au plus.');
    if (P.N.some(n => n.id === id)) throw new Error(`La carte ${id} existe déjà : utilisez modifier_carte.`);
    const couches = Object.keys(P.TIER || {});
    if (!couches.includes(o.couche)) throw new Error(`« couche » inconnue. Couches du diagramme : ${couches.join(', ')}.`);
    const n = { id, l: txt(o.nom, 'nom', 60, { requis: true }), s: txt(o.sous_titre, 'sous_titre', 80), t: o.couche };
    if (o.x != null || o.y != null) {
      if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) throw new Error('« x » et « y » : deux nombres, ou aucun (la carte est alors placée seule).');
      n.x = grille(o.x); n.y = grille(o.y);
    } else {
      // Sans position : à droite de la dernière carte de sa couche. Le schéma s'élargit si besoin.
      const memes = P.N.filter(m => m.t === o.couche && Number.isFinite(m.x)), bande = (P.BANDS || []).find(b => b.t === o.couche);
      n.x = grille(memes.length ? Math.max(...memes.map(m => m.x)) + PAS : MARGE + LARGEUR / 2);
      n.y = grille(memes.length ? memes.reduce((a, m) => (m.x > a.x ? m : a)).y : bande ? (bande.y0 + bande.y1) / 2 : Math.max(0, ...P.N.map(m => m.y || 0)) + 136);
      P.view = P.view || { w: 900, h: 420 };
      if (n.x + LARGEUR / 2 + MARGE > P.view.w) P.view.w = grille(n.x + LARGEUR / 2 + MARGE);
      if (n.y + 60 > P.view.h) P.view.h = grille(n.y + 60);
    }
    if (o.icone != null && o.icone !== '') n.ic = icone(o.icone);
    if (o.hote != null && o.hote !== '') n.hote = String(o.hote);
    P.N.push(n);
    if (o.fiche != null) { P.D = P.D || {}; P.D[id] = fiche(null, o.fiche); }
    return `carte ${id} ajoutée`;
  },
  modifier_carte(P, o) {
    const n = P.N.find(m => m.id === o.id);
    if (!n) throw new Error(`Carte ${o.id} introuvable.`);
    if (o.nom !== undefined) n.l = txt(o.nom, 'nom', 60, { requis: true });
    if (o.sous_titre !== undefined) n.s = txt(o.sous_titre, 'sous_titre', 80);
    if (o.icone !== undefined) { if (o.icone === '' || o.icone === null) delete n.ic; else n.ic = icone(o.icone); }
    if (o.couche !== undefined) { if (!Object.keys(P.TIER || {}).includes(o.couche)) throw new Error(`« couche » inconnue. Couches du diagramme : ${Object.keys(P.TIER || {}).join(', ')}.`); n.t = o.couche; }
    if (o.x !== undefined || o.y !== undefined) { if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) throw new Error('« x » et « y » se donnent ensemble.'); n.x = grille(o.x); n.y = grille(o.y); }
    if (o.hote !== undefined) { if (o.hote == null || o.hote === '') delete n.hote; else n.hote = String(o.hote); }
    return `carte ${n.id} modifiée`;
  },
  ajouter_flux(P, o) {
    const ids = new Set(P.N.map(n => n.id));
    if (!ids.has(o.source)) throw new Error(`« source » : carte ${o.source} introuvable.`);
    if (!ids.has(o.cible)) throw new Error(`« cible » : carte ${o.cible} introuvable.`);
    if (o.source === o.cible) throw new Error('Un flux relie deux cartes différentes.');
    if (P.E.some(e => e.s === o.source && e.t === o.cible)) throw new Error(`Le flux ${o.source}>${o.cible} existe déjà : utilisez modifier_flux (un seul flux par couple, ports regroupés).`);
    P.filtres = Array.isArray(P.filtres) ? P.filtres : [];
    const connues = P.filtres.flatMap(f => f.cats || []);
    const c = o.categorie == null || o.categorie === '' ? (connues[0] || 'flux') : txt(o.categorie, 'categorie', 40);
    if (!connues.includes(c)) P.filtres.push({ f: c, label: c.charAt(0).toUpperCase() + c.slice(1), cats: [c] });
    const e = { s: o.source, t: o.cible, c, p: txt(o.port, 'port', 120), r: txt(o.raison, 'raison', 200) };
    if (o.proto != null && o.proto !== '') e.proto = txt(o.proto, 'proto', 20);
    if (o.interne === true) e.interne = true;
    if (o.statut != null && o.statut !== '') { if (!STATUTS.includes(o.statut)) throw new Error(`« statut » : ${STATUTS.join(', ')}, ou rien pour un flux en service.`); e.statut = o.statut; }
    P.E.push(e);
    return `flux ${e.s}>${e.t} ajouté`;
  },
  modifier_flux(P, o) {
    const e = P.E.find(x => x.s === o.source && x.t === o.cible);
    if (!e) throw new Error(`Flux ${o.source}>${o.cible} introuvable.`);
    if (o.port !== undefined) e.p = txt(o.port, 'port', 120);
    if (o.raison !== undefined) e.r = txt(o.raison, 'raison', 200);
    if (o.revu !== undefined) { if (o.revu == null || o.revu === '' || o.revu === false) delete e.revu; else if (o.revu === true) e.revu = new Date().toISOString().slice(0, 10); else if (typeof o.revu === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.revu) && !isNaN(Date.parse(o.revu))) e.revu = o.revu; else throw new Error('« revu » : true (aujourd’hui), une date AAAA-MM-JJ, ou null pour l’effacer.'); }
    if (o.interne !== undefined) { if (o.interne === true) e.interne = true; else delete e.interne; }
    if (o.proto !== undefined) { if (o.proto == null || o.proto === '') delete e.proto; else e.proto = txt(o.proto, 'proto', 20); }
    if (o.categorie !== undefined) {
      const c = txt(o.categorie, 'categorie', 40, { requis: true }); P.filtres = Array.isArray(P.filtres) ? P.filtres : [];
      if (!P.filtres.some(f => (f.cats || []).includes(c))) P.filtres.push({ f: c, label: c.charAt(0).toUpperCase() + c.slice(1), cats: [c] });
      e.c = c;
    }
    if (o.statut !== undefined) { if (o.statut == null || o.statut === '') delete e.statut; else if (!STATUTS.includes(o.statut)) throw new Error(`« statut » : ${STATUTS.join(', ')}, ou vide pour un flux en service.`); else e.statut = o.statut; }
    return `flux ${e.s}>${e.t} modifié`;
  },
  modifier_fiche(P, o) {
    if (!P.N.some(n => n.id === o.id)) throw new Error(`Carte ${o.id} introuvable.`);
    P.D = P.D || {}; P.D[o.id] = fiche(P.D[o.id], { role: o.role, ports: o.ports, flux: o.flux, note: o.note });
    return `fiche de ${o.id} modifiée`;
  },
  ajouter_ecart(P, o) {
    const t = txt(o.texte, 'texte', 400, { requis: true });
    P.ecarts = (Array.isArray(P.ecarts) ? P.ecarts : []).map(point);
    if (P.ecarts.some(p => p.t === t)) throw new Error('Ce point ouvert existe déjà.');
    P.ecarts.push({ t, clos: false }); P.ecarts = P.ecarts.map(ecrirePoint);
    return 'point ouvert ajouté';
  },
  clore_ecart(P, o) {
    const L = (Array.isArray(P.ecarts) ? P.ecarts : []).map(point);
    let i = -1;
    if (Number.isInteger(o.numero)) i = o.numero - 1;
    else if (typeof o.texte === 'string' && o.texte.trim()) {
      const q = o.texte.trim().toLowerCase(), trouves = L.map((p, k) => [p, k]).filter(([p]) => p.t.toLowerCase().includes(q));
      if (trouves.length > 1) throw new Error(`« texte » désigne ${trouves.length} points : donnez « numero » (${trouves.map(([, k]) => k + 1).join(', ')}).`);
      i = trouves.length ? trouves[0][1] : -1;
    } else throw new Error('Donnez « numero » (à partir de 1) ou « texte ».');
    if (!L[i]) throw new Error(`Point ouvert introuvable. Le diagramme en compte ${L.length}.`);
    L[i].clos = o.rouvrir === true ? false : true; P.ecarts = L.map(ecrirePoint);
    return `point ${i + 1} ${L[i].clos ? 'clos' : 'rouvert'}`;
  },
  // Simulations : retoucher le nom, le texte, la date ou les flux d'une étape, sans renvoyer le diagramme.
  modifier_simulation(P, o) {
    const k = String(o.simulation || ''), sc = simulation(P, k), faits = [];
    if (o.nom !== undefined) { sc.name = txt(o.nom, 'nom', 80, { requis: true }); faits.push('nom'); }
    if (o.icone !== undefined) { sc.icon = txt(o.icone, 'icone', 8); faits.push('icône'); }
    sc.steps = Array.isArray(sc.steps) ? sc.steps : [];
    if (o.remplacer !== undefined) {
      if (!Array.isArray(o.remplacer) || !o.remplacer.length || o.remplacer.length > 30) throw new Error('« remplacer » : une liste de 1 à 30 { de, par }.');
      o.remplacer.forEach((r, i) => {
        const de = r && typeof r.de === 'string' ? r.de : '', par = r && typeof r.par === 'string' ? r.par : null;
        if (!de || de.length > 300 || par == null || par.length > 300) throw new Error(`« remplacer » ${i + 1} : « de » (non vide) et « par » sont deux textes de 300 caractères au plus.`);
        let vu = 0; const rem = t => { if (typeof t !== 'string' || !t.includes(de)) return t; vu += t.split(de).length - 1; return t.split(de).join(par); };
        sc.name = rem(sc.name);
        sc.steps.forEach(st => { st.d = rem(st.d); if (st.l && typeof st.l === 'object') for (const f of Object.keys(st.l)) st.l[f] = rem(st.l[f]); });
        if (!vu) throw new Error(`« remplacer » ${i + 1} : « ${de.slice(0, 60)} » ne figure ni dans le nom, ni dans le texte, ni dans les libellés des étapes.`);
        faits.push(`${vu} remplacement${vu > 1 ? 's' : ''}`);
      });
    }
    if (o.etapes !== undefined) {
      if (!Array.isArray(o.etapes) || !o.etapes.length || o.etapes.length > 50) throw new Error('« etapes » : une liste de 1 à 50 étapes à retoucher.');
      o.etapes.forEach((m, i) => {
        if (!m || typeof m !== 'object' || !Number.isInteger(m.numero) || m.numero < 1 || m.numero > sc.steps.length + 1) throw new Error(`« etapes » ${i + 1} : « numero » va de 1 à ${sc.steps.length + 1} (${sc.steps.length + 1} ajoute une étape à la fin).`);
        const nouvelle = m.numero === sc.steps.length + 1;
        if (nouvelle && (m.texte == null || m.flux == null)) throw new Error(`« etapes » ${i + 1} : une étape ajoutée demande « texte » et « flux ».`);
        const st = nouvelle ? {} : sc.steps[m.numero - 1];
        try { etape(P, st, m); } catch (x) { throw new Error(`étape ${m.numero} : ${x.message}`); }
        if (nouvelle) sc.steps.push(st);
        faits.push(nouvelle ? `étape ${m.numero} ajoutée` : `étape ${m.numero}`);
      });
    }
    if (o.retirer_etapes !== undefined) {
      const L = o.retirer_etapes;
      if (!Array.isArray(L) || !L.length || !L.every(x => Number.isInteger(x) && x >= 1 && x <= sc.steps.length) || new Set(L).size !== L.length) throw new Error(`« retirer_etapes » : des numéros distincts, de 1 à ${sc.steps.length}.`);
      if (L.length >= sc.steps.length) throw new Error('Une simulation garde au moins une étape.');
      sc.steps = sc.steps.filter((_, i) => !L.includes(i + 1)); faits.push(`${L.length} étape${L.length > 1 ? 's' : ''} retirée${L.length > 1 ? 's' : ''}`);
    }
    if (!faits.length) throw new Error('Rien à changer : donnez « nom », « icone », « remplacer », « etapes » ou « retirer_etapes ».');
    return `simulation ${k} modifiée (${faits.join(', ')})`;
  },
  ajouter_simulation(P, o) {
    const k = String(o.simulation || '');
    if (!ID.test(k)) throw new Error('« simulation » (la clé) : lettres, chiffres et « _ », 40 caractères au plus.');
    P.SCN = P.SCN && typeof P.SCN === 'object' && !Array.isArray(P.SCN) ? P.SCN : {};
    if (Object.hasOwn(P.SCN, k)) throw new Error(`La simulation ${k} existe déjà : utilisez modifier_simulation.`);
    if (!Array.isArray(o.etapes) || !o.etapes.length || o.etapes.length > 50) throw new Error('« etapes » : une liste de 1 à 50 étapes.');
    const sc = { name: txt(o.nom, 'nom', 80, { requis: true }), icon: txt(o.icone, 'icone', 8) || '▶', steps: [] };
    o.etapes.forEach((m, i) => { if (!m || m.texte == null || m.flux == null) throw new Error(`étape ${i + 1} : « texte » et « flux » sont demandés.`); const st = {}; try { etape(P, st, m); } catch (x) { throw new Error(`étape ${i + 1} : ${x.message}`); } sc.steps.push(st); });
    P.SCN[k] = sc;
    return `simulation ${k} ajoutée (${sc.steps.length} étape${sc.steps.length > 1 ? 's' : ''})`;
  },
};
const simulation = (P, k) => {
  const L = P.SCN && typeof P.SCN === 'object' && !Array.isArray(P.SCN) ? P.SCN : {};
  if (!k || !Object.hasOwn(L, k) || !L[k] || typeof L[k] !== 'object') throw new Error(`Simulation « ${k} » introuvable. Simulations : ${Object.keys(L).join(', ') || 'aucune'}.`);
  return L[k];
};
// Une étape : seuls les champs donnés changent. null ou vide retire un champ facultatif.
function etape(P, st, m) {
  const flux = new Set(P.E.map(e => e.s + '>' + e.t)), cartes = new Set(P.N.map(n => n.id)), vide = v => v === null || v === '';
  const parFlux = (v, champ, ok) => { if (v == null || typeof v !== 'object' || Array.isArray(v)) throw new Error(`« ${champ} » : un objet { "SRC>CIBLE": … }.`); for (const [f, x] of Object.entries(v)) { if (!(st.e || []).includes(f)) throw new Error(`« ${champ} » : le flux ${f} n'est pas dans l'étape.`); ok(x, f); } return v; };
  if (m.texte !== undefined) st.d = txt(m.texte, 'texte', 1000, { requis: true });
  if (m.flux !== undefined) {
    if (!Array.isArray(m.flux) || !m.flux.every(f => typeof f === 'string')) throw new Error('« flux » : une liste de flux « SRC>CIBLE ».');
    const inconnus = m.flux.filter(f => !flux.has(f)); if (inconnus.length) throw new Error(`flux inconnu : ${inconnus.join(', ')}.`);
    st.e = [...new Set(m.flux)];
    for (const c of ['l', 'x']) if (st[c]) { for (const f of Object.keys(st[c])) if (!st.e.includes(f)) delete st[c][f]; if (!Object.keys(st[c]).length) delete st[c]; }
  }
  if (m.date !== undefined) { if (vide(m.date)) delete st.t; else if (typeof m.date !== 'string' || isNaN(Date.parse(m.date))) throw new Error('« date » : une date ISO (2026-12-09T18:57:00Z), ou vide pour la retirer.'); else st.t = m.date; }
  if (m.alertes !== undefined) { if (vide(m.alertes) || (Array.isArray(m.alertes) && !m.alertes.length)) delete st.n; else { if (!Array.isArray(m.alertes)) throw new Error('« alertes » : une liste d\'identifiants de cartes.'); const hors = m.alertes.filter(i => !cartes.has(i)); if (hors.length) throw new Error(`carte inconnue : ${hors.join(', ')}.`); st.n = [...new Set(m.alertes)]; } }
  if (m.libelles !== undefined) { if (vide(m.libelles)) delete st.l; else st.l = parFlux(m.libelles, 'libelles', (x, f) => { if (typeof x !== 'string' || x.length > 120) throw new Error(`« libelles » : texte de 120 caractères au plus pour ${f}.`); }); }
  if (m.echecs !== undefined) { if (vide(m.echecs)) delete st.x; else st.x = parFlux(m.echecs, 'echecs', (x, f) => { if (!ECHECS.includes(x)) throw new Error(`« echecs » : ${ECHECS.join(' ou ')} pour ${f}.`); }); }
  if (m.mitre !== undefined) { if (vide(m.mitre) || (Array.isArray(m.mitre) && !m.mitre.length)) delete st.m; else { if (!Array.isArray(m.mitre) || !m.mitre.every(x => typeof x === 'string' && /^T\d{4}(\.\d{3})?$/.test(x))) throw new Error('« mitre » : des techniques ATT&CK (T1190, T1566.001).'); st.m = [...new Set(m.mitre)]; } }
}
export const NOMS_OPERATIONS = Object.keys(OPERATIONS);
// Applique les opérations dans l'ordre, sur une copie. Renvoie le contenu et le résumé de ce qui a été fait.
export function retoucher(contenu, operations) {
  if (!Array.isArray(operations) || !operations.length || operations.length > 50) throw new Error('« operations » : une liste de 1 à 50 opérations.');
  const P = copie(contenu); P.N = Array.isArray(P.N) ? P.N : []; P.E = Array.isArray(P.E) ? P.E : [];
  const faits = [];
  operations.forEach((o, i) => {
    const fn = o && typeof o === 'object' ? OPERATIONS[o.op] : null;
    if (!fn) throw new Error(`Opération ${i + 1} : « op » inconnu. Opérations : ${NOMS_OPERATIONS.join(', ')}.`);
    try { faits.push(fn(P, o)); } catch (x) { throw new Error(`Opération ${i + 1} (${o.op}) : ${x.message}`); }
  });
  return { contenu: P, faits };
}

// ---------- Différences entre deux versions ----------
export function differ(a, b) {
  const liste = (P, k) => (Array.isArray(P && P[k]) ? P[k].filter(x => x && typeof x === 'object') : []);
  const champs = (x, y, noms) => { const r = {}; for (const [k, nom] of noms) if (JSON.stringify(x[k] ?? null) !== JSON.stringify(y[k] ?? null)) r[nom] = [x[k] ?? null, y[k] ?? null]; return r; };
  const comparer = (A, B, cle, noms, decrire, extra) => {
    const ma = new Map(A.map(x => [cle(x), x])), mb = new Map(B.map(x => [cle(x), x])), r = { ajoutes: [], supprimes: [], modifies: [] };
    for (const [k, y] of mb) if (!ma.has(k)) r.ajoutes.push(decrire(y));
    for (const [k, x] of ma) {
      if (!mb.has(k)) { r.supprimes.push(decrire(x)); continue; }
      const c = champs(x, mb.get(k), noms); if (extra) Object.assign(c, extra(x, mb.get(k)));
      if (Object.keys(c).length) r.modifies.push(Object.assign(decrire(mb.get(k)), { champs: c }));
    }
    return r;
  };
  const cartes = comparer(liste(a, 'N'), liste(b, 'N'), n => n.id, [['l', 'nom'], ['s', 'sous_titre'], ['t', 'couche'], ['hote', 'hote'], ['ic', 'icone']], n => ({ id: n.id, nom: n.l }),
    (x, y) => (x.x !== y.x || x.y !== y.y ? { position: [[x.x, x.y], [y.x, y.y]] } : {}));
  const flux = comparer(liste(a, 'E'), liste(b, 'E'), e => e.s + '>' + e.t, [['p', 'port'], ['r', 'raison'], ['c', 'categorie'], ['statut', 'statut'], ['proto', 'proto'], ['interne', 'interne'], ['revu', 'revu']], e => ({ flux: e.s + '>' + e.t, port: e.p || '' }));
  const fiches = { modifiees: [...new Set([...Object.keys((a && a.D) || {}), ...Object.keys((b && b.D) || {})])].filter(k => JSON.stringify(((a && a.D) || {})[k] ?? null) !== JSON.stringify(((b && b.D) || {})[k] ?? null)) };
  const pa = (Array.isArray(a && a.ecarts) ? a.ecarts : []).map(point), pb = (Array.isArray(b && b.ecarts) ? b.ecarts : []).map(point);
  const ecarts = { ajoutes: pb.filter(p => !pa.some(q => q.t === p.t)).map(p => p.t), supprimes: pa.filter(p => !pb.some(q => q.t === p.t)).map(p => p.t),
    clos: pb.filter(p => p.clos && pa.some(q => q.t === p.t && !q.clos)).map(p => p.t), rouverts: pb.filter(p => !p.clos && pa.some(q => q.t === p.t && q.clos)).map(p => p.t) };
  const cles = (P, k) => Object.keys((P && P[k] && typeof P[k] === 'object' && !Array.isArray(P[k]) ? P[k] : {}));
  const objets = k => ({ ajoutes: cles(b, k).filter(x => !cles(a, k).includes(x)), supprimes: cles(a, k).filter(x => !cles(b, k).includes(x)), modifies: cles(b, k).filter(x => cles(a, k).includes(x) && JSON.stringify(a[k][x]) !== JSON.stringify(b[k][x])) });
  const cab = P => (Array.isArray(P && P.physLayout && P.physLayout.liens) ? P.physLayout.liens.filter(l => l && l.k === 'cable').map(l => `${l.a}:${l.pa}>${l.b}:${l.pb}`) : []);
  const cables = { ajoutes: cab(b).filter(x => !cab(a).includes(x)), supprimes: cab(a).filter(x => !cab(b).includes(x)) };
  const r = { cartes, flux, fiches, ecarts, simulations: objets('SCN'), equipements: objets('PHYS'), cables };
  const n = x => (Array.isArray(x) ? x.length : 0), parts = [];
  const dire = (nom, o) => { const m = [n(o.ajoutes) && `+${n(o.ajoutes)}`, n(o.supprimes) && `−${n(o.supprimes)}`, n(o.modifies) && `~${n(o.modifies)}`].filter(Boolean); if (m.length) parts.push(`${nom} ${m.join(' ')}`); };
  dire('cartes', cartes); dire('flux', flux); if (fiches.modifiees.length) parts.push(`fiches ~${fiches.modifiees.length}`);
  dire('points ouverts', ecarts); if (ecarts.clos.length) parts.push(`points clos ${ecarts.clos.length}`); if (ecarts.rouverts.length) parts.push(`points rouverts ${ecarts.rouverts.length}`);
  dire('simulations', r.simulations); dire('équipements', r.equipements); dire('câbles', cables);
  r.resume = parts.length ? parts.join(' · ') : 'Aucune différence dans les cartes, les flux, les fiches, les points ouverts, les simulations ni la vue physique.';
  r.identiques = JSON.stringify(a) === JSON.stringify(b);
  return r;
}

// ---------- Aperçu : un dessin simple du schéma, et ce qui s'y lit mal ----------
const echap = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const boite = n => ({ x0: n.x - (n.w || LARGEUR) / 2, x1: n.x + (n.w || LARGEUR) / 2, y0: n.y - (n.h || 50) / 2, y1: n.y + (n.h || 50) / 2 });
// Le trait d'un flux : du bord d'une carte au bord de l'autre, par ses points de passage s'il en a.
// Avec « icones », le trait s'arrête au bord de l'icône et de son nom (gauche, droite, haut, bas), comme sur le site.
const EMPRISE_ICONE = { g: 22, d: 22, h: 31, b: 25 };
function trace(e, parId, icones = false) {
  const a = parId.get(e.s), b = parId.get(e.t); if (!a || !b) return null;
  const bord = (n, vers) => { const dx = vers[0] - n.x, dy = vers[1] - n.y; if (!dx && !dy) return [n.x, n.y];
    const w = (n.w || LARGEUR) / 2, h = (n.h || 50) / 2, m = icones ? EMPRISE_ICONE : { g: w, d: w, h, b: h }, r = icones ? 3 : 0;
    const k = Math.min(dx ? ((dx > 0 ? m.d : m.g) + r) / Math.abs(dx) : Infinity, dy ? ((dy > 0 ? m.b : m.h) + r) / Math.abs(dy) : Infinity); return [n.x + dx * k, n.y + dy * k]; };
  const via = Array.isArray(e.via) ? e.via.filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : [];
  const milieu = [...via];
  return [bord(a, milieu[0] || [b.x, b.y]), ...milieu, bord(b, milieu[milieu.length - 1] || [a.x, a.y])];
}
const coupe = (p, q, r, s) => { const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]); if (!d) return false; const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d; return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98; };
// Ce qu'un œil verrait tout de suite : flux qui se croisent, flux qui passent sous une carte, cartes qui se chevauchent.
export function lisibilite(contenu) {
  const N = (Array.isArray(contenu && contenu.N) ? contenu.N : []).filter(n => n && Number.isFinite(n.x) && Number.isFinite(n.y)), parId = new Map(N.map(n => [n.id, n]));
  const T = (Array.isArray(contenu && contenu.E) ? contenu.E : []).map(e => ({ k: e.s + '>' + e.t, e, pts: trace(e, parId) })).filter(t => t.pts);
  const croisements = [], traversees = [], chevauchements = [];
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    const a = T[i], b = T[j]; if ([a.e.s, a.e.t].some(x => x === b.e.s || x === b.e.t)) continue; // deux flux d'une même carte se touchent, ils ne se croisent pas
    let vu = false;
    for (let x = 0; x < a.pts.length - 1 && !vu; x++) for (let y = 0; y < b.pts.length - 1 && !vu; y++) vu = coupe(a.pts[x], a.pts[x + 1], b.pts[y], b.pts[y + 1]);
    if (vu) croisements.push([a.k, b.k]);
  }
  for (const t of T) for (const n of N) {
    if (n.id === t.e.s || n.id === t.e.t) continue; const c = boite(n), coins = [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]];
    let vu = false;
    for (let x = 0; x < t.pts.length - 1 && !vu; x++) for (let y = 0; y < 4 && !vu; y++) vu = coupe(t.pts[x], t.pts[x + 1], coins[y], coins[(y + 1) % 4]);
    if (vu) traversees.push({ flux: t.k, carte: n.id });
  }
  for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) { const a = boite(N[i]), b = boite(N[j]); if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) chevauchements.push([N[i].id, N[j].id]); }
  const n = croisements.length + traversees.length + chevauchements.length;
  return { croisements, traversees, chevauchements, resume: n ? `${croisements.length} croisement${croisements.length > 1 ? 's' : ''} de flux, ${traversees.length} flux passant sous une carte, ${chevauchements.length} chevauchement${chevauchements.length > 1 ? 's' : ''} de cartes.` : 'Rien à signaler : aucun croisement, aucun flux sous une carte, aucun chevauchement.' };
}
const COULEURS_APERCU = { 'var(--internet)': '#4A7AB5', 'var(--edge)': '#B5651D', 'var(--app)': '#1F7A6B', 'var(--data)': '#2E7D4F', 'var(--ad)': '#6B5BB5', 'var(--accent)': '#B8862B' };
const SIGNES = { ferme: '✕', demande: '!', 'a-confirmer': '?', 'a-definir': '?', optionnel: '○', repli: '↺', prevu: '+' };
// Un dessin fidèle aux positions, pas au style du site : il sert à vérifier une mise en page, pas à être publié.
// Avec « simulation » (la clé d'une simulation de SCN), le dessin la rejoue en boucle : flux allumés étape par étape, paquets, cartes en alerte, texte de l'étape.
// « habillage » reprend le mode icônes du site : 'cartes' (défaut), 'icones' (au trait) ou '3d' (isométriques).
export const HABILLAGES_APERCU = ['cartes', 'icones', '3d'];
export function apercuSvg(contenu, simulation, habillage = 'cartes') {
  const hab = HABILLAGES_APERCU.includes(habillage) ? habillage : 'cartes', symboles = new Set();
  const sc = simulation != null ? ((contenu || {}).SCN || {})[simulation] : null, pl = sc ? ANIME.plan(sc) : null;
  const quand = {}, alertes = {}, cartesVues = {}; // flux → première étape ; carte → étapes en alerte ; carte → première étape
  if (pl) pl.etapes.forEach(e => { e.flux.forEach(k => { if (!quand[k]) quand[k] = e; const [a, b] = k.split('>'); [a, b].forEach(i => { if (!cartesVues[i]) cartesVues[i] = e; }); }); e.alertes.forEach(i => { (alertes[i] = alertes[i] || []).push(e); if (!cartesVues[i]) cartesVues[i] = e; }); });
  const P = contenu || {}, N = (Array.isArray(P.N) ? P.N : []).filter(n => n && Number.isFinite(n.x) && Number.isFinite(n.y)), parId = new Map(N.map(n => [n.id, n]));
  const w = Math.max(320, Math.min(6000, (P.view && P.view.w) || 900)), h = Math.max(200, Math.min(6000, (P.view && P.view.h) || 420)), H = h + (pl ? ANIME.HAUT_BANDEAU : 0);
  const couleur = t => { const c = (P.TIER && P.TIER[t] && P.TIER[t].c) || '#666'; return COULEURS_APERCU[c] || (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#666'); };
  const paquets = [], nomsCouches = [];
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" font-family="sans-serif">`, pl ? ANIME.description(pl) + ANIME.horloge(pl.duree) : '', `<rect width="${w}" height="${H}" fill="#F3F5F9"/>`,
    '<defs><marker id="f" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#66758C"/></marker></defs>'];
  for (const b of Array.isArray(P.BANDS) ? P.BANDS : []) if (b && Number.isFinite(b.y0) && Number.isFinite(b.y1)) { o.push(`<rect x="24" y="${b.y0}" width="${w - 48}" height="${b.y1 - b.y0}" rx="14" fill="none" stroke="${couleur(b.t)}" stroke-dasharray="2 5"/>`);
    // Le nom de la couche est posé après les flux, détouré : un trait ne le barre pas.
    nomsCouches.push(`<text x="52" y="${b.y0 + 16}" font-size="11" font-weight="700" fill="#44546A" stroke="#F3F5F9" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${echap(((P.TIER || {})[b.t] || {}).n || b.t).toUpperCase()}</text>`); }
  for (const e of Array.isArray(P.E) ? P.E : []) {
    const pts = e && trace(e, parId, hab !== 'cartes'); if (!pts) continue;
    const m = pts.length % 2 ? pts[(pts.length - 1) / 2] : [(pts[pts.length / 2 - 1][0] + pts[pts.length / 2][0]) / 2, (pts[pts.length / 2 - 1][1] + pts[pts.length / 2][1]) / 2];
    const st = e.statut || (e.ferme ? 'ferme' : ''), eti = [e.p || (e.interne ? 'appel interne' : ''), SIGNES[st] ? SIGNES[st] + ' ' + st : ''].filter(Boolean).join(' · ');
    const cle = e.s + '>' + e.t, points = pts.map(p => p.map(v => Math.round(v * 10) / 10).join(',')), ici = quand[cle];
    // Simulation : tout est atténué ; un flux s'allume à sa première étape, en rouge pointillé s'il échoue (et aucun paquet ne passe).
    let anime = '';
    if (pl && ici) { const ko = ici.echecs[cle];
      anime = ANIME.pose('opacity', '1', ici.debut) + ANIME.pose('stroke', ko ? '#B3261E' : '#1F5FBF', ici.debut) + ANIME.pose('stroke-width', '2.6', ici.debut) + (ko ? ANIME.pose('stroke-dasharray', '3 5', ici.debut) : '');
      pl.etapes.forEach(x => { if (x.flux.includes(cle) && !x.echecs[cle]) paquets.push(ANIME.paquet('M' + points.join(' L'), x.debut, '#1F5FBF')); }); }
    o.push(`<polyline data-flux="${echap(cle)}" points="${points.join(' ')}" fill="none" stroke="${st === 'ferme' ? '#B3261E' : '#66758C'}" stroke-width="1.5"${st || e.interne ? ' stroke-dasharray="5 4"' : ''} marker-end="url(#f)"${pl ? ' opacity="0.15"' : ''}>${anime}</polyline>`);
    if (eti) o.push(`<text x="${Math.round(m[0])}" y="${Math.round(m[1]) - 4}" font-size="10" text-anchor="middle" fill="#15243B" stroke="#F3F5F9" stroke-width="3" paint-order="stroke"${pl ? ' opacity="0"' : ''}>${pl && ici ? ANIME.pose('opacity', '1', ici.debut) : ''}${echap(eti)}</text>`);
  }
  o.push(...nomsCouches);
  for (const n of N) { const c = boite(n);
    const vue = pl && cartesVues[n.id], al = (pl && alertes[n.id]) || [];
    if (hab !== 'cartes') { o.push(carteIcone(n, c, couleur(n.t), ((P.TIER || {})[n.t] || {}).n || n.t, hab, symboles, !!pl, vue, al)); continue; }
    o.push(`<g data-carte="${echap(n.id)}"${pl ? ' opacity="0.3"' : ''}>${vue ? ANIME.pose('opacity', '1', vue.debut) : ''}<rect x="${c.x0}" y="${c.y0}" width="${c.x1 - c.x0}" height="${c.y1 - c.y0}" rx="8" fill="#FFFFFF" stroke="#C5CEDB">${al.map(x => ANIME.pose('stroke', '#B3261E', x.debut, x.fin) + ANIME.pose('stroke-width', '3', x.debut, x.fin)).join('')}</rect>${al.length ? `<text x="${c.x1 - 6}" y="${c.y0 + 15}" font-size="14" font-weight="700" text-anchor="end" fill="#B3261E" visibility="hidden">${al.map(x => ANIME.pose('visibility', 'visible', x.debut, x.fin)).join('')}!</text>` : ''}<rect x="${c.x0}" y="${c.y0}" width="5" height="${c.y1 - c.y0}" fill="${couleur(n.t)}"/>`,
      `<text x="${n.x}" y="${n.y - 2}" font-size="13" font-weight="700" text-anchor="middle" fill="#15243B">${echap(String(n.l || n.id).slice(0, 24))}</text><text x="${n.x}" y="${n.y + 14}" font-size="10" text-anchor="middle" fill="#55627A">${echap(String(n.s || '').slice(0, 32))}</text></g>`); }
  if (pl) o.push(paquets.join(''), ANIME.bandeau(pl, { x: 0, y: h, w, noms: k => { const [a, b] = k.split('>'); return ((parId.get(a) || {}).l || a) + ' → ' + ((parId.get(b) || {}).l || b); } }));
  if (symboles.size) o.splice(3, 0, '<defs>' + [...symboles].map(i => `<symbol id="ic3d-${i}" viewBox="0 0 64 64">${ICONES3D.SERIE[i][1]}</symbol>`).join('') + '</defs>');
  o.push('</svg>');
  return o.join('');
}
// Une carte en mode icônes : l'icône (au trait sur une pastille, ou isométrique) et le nom dessous, comme sur le site.
function carteIcone(n, c, teinte, couche, hab, symboles, anime, vue, al) {
  const ic = ICONES.pourCarte(n, couche);
  let dessin;
  if (hab === '3d') { const i3 = ICONES3D.pour(ic); symboles.add(i3); dessin = `<use href="#ic3d-${i3}" x="${n.x - 19}" y="${n.y - 28}" width="38" height="38"/>`; }
  else dessin = `<circle cx="${n.x}" cy="${n.y - 8}" r="17" fill="${teinte}" opacity="0.16"/><path d="${ICONES.TRACES[ic]}" transform="translate(${n.x - 13.2} ${n.y - 21.2}) scale(1.1)" fill="none" stroke="#15243B" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  const alerte = al.length ? `<rect x="${c.x0}" y="${c.y0}" width="${c.x1 - c.x0}" height="${c.y1 - c.y0}" rx="8" fill="none" stroke="none">${al.map(x => ANIME.pose('stroke', '#B3261E', x.debut, x.fin) + ANIME.pose('stroke-width', '3', x.debut, x.fin)).join('')}</rect>` : '';
  return `<g data-carte="${echap(n.id)}" data-icone="${echap(ic)}"${anime ? ' opacity="0.3"' : ''}>${vue ? ANIME.pose('opacity', '1', vue.debut) : ''}${alerte}${dessin}`
    + `<text x="${n.x}" y="${n.y + 20}" font-size="11.5" font-weight="700" text-anchor="middle" fill="#15243B" stroke="#F3F5F9" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${echap(String(n.l || n.id).slice(0, 24))}</text></g>`;
}
// Ce qu'une simulation animée contient : de quoi l'annoncer sans lire le dessin.
export function resumeSimulation(contenu, simulation) {
  const sc = ((contenu || {}).SCN || {})[simulation]; if (!sc) return null;
  const pl = ANIME.plan(sc); return { cle: simulation, nom: pl.nom, etapes: pl.etapes.length, duree_s: pl.duree };
}

// ---------- Règles à créer : ce que les flux prévus et demandés exigent du pare-feu ----------
export function reglesACreer(contenu, statuts = ['prevu', 'demande']) {
  const P = contenu || {}, nom = new Map((Array.isArray(P.N) ? P.N : []).filter(Boolean).map(n => [n.id, n])), couche = id => { const n = nom.get(id); return n ? (((P.TIER || {})[n.t] || {}).n || n.t) : ''; };
  const regles = (Array.isArray(P.E) ? P.E : []).filter(e => e && statuts.includes(e.statut) && e.interne !== true && e.mx !== false && nom.has(e.s) && nom.has(e.t)).map(e => {
    const ports = [...new Set(String(e.p || '').match(/\d{1,5}(?:\s*-\s*\d{1,5})?/g) || [])].map(x => x.replace(/\s/g, ''));
    return { source: nom.get(e.s).l, zone_source: couche(e.s), destination: nom.get(e.t).l, zone_destination: couche(e.t), ports: ports.length ? ports.join(', ') : String(e.p || ''), protocole: e.proto || 'TCP', raison: e.r || '', statut: e.statut, flux: e.s + '>' + e.t, a_preciser: !ports.length };
  });
  const q = v => /[";\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  const csv = ['Source;Zone source;Destination;Zone destination;Port(s);Protocole;Raison;Statut', ...regles.map(r => [r.source, r.zone_source, r.destination, r.zone_destination, r.ports, r.protocole, r.raison, r.statut].map(q).join(';'))].join('\r\n');
  return { regles, csv, sans_port: regles.filter(r => r.a_preciser).length };
}

// ---------- Recherche : cartes, flux, ports, fiches, points ouverts ----------
const sansAccent = t => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function chercher(contenu, question) {
  const q = sansAccent(question).trim(), P = contenu || {}, r = []; if (!q) return r;
  const nom = new Map((Array.isArray(P.N) ? P.N : []).filter(Boolean).map(n => [n.id, n.l || n.id]));
  for (const n of Array.isArray(P.N) ? P.N : []) { if (!n) continue; const f = (P.D || {})[n.id] || {};
    if (sansAccent([n.id, n.l, n.s].join(' ')).includes(q)) r.push({ type: 'carte', id: n.id, texte: [n.l, n.s].filter(Boolean).join(' — ') });
    else if (sansAccent([f.role, f.ports, f.flux, f.note].join(' ')).includes(q)) r.push({ type: 'fiche', id: n.id, texte: n.l + ' : ' + [f.role, f.ports, f.note].filter(Boolean).join(' · ').slice(0, 160) }); }
  // Un nombre cherche un port exact : « 443 » ne trouve pas « 8443 ».
  const port = /^\d{1,5}$/.test(q) ? new RegExp('(^|[^0-9])' + q + '([^0-9]|$)') : null;
  for (const e of Array.isArray(P.E) ? P.E : []) { if (!e) continue;
    if (port ? port.test(String(e.p || '')) : sansAccent([e.p, e.r, e.proto, e.statut, e.c].join(' ')).includes(q)) r.push({ type: 'flux', id: e.s + '>' + e.t, texte: `${nom.get(e.s) || e.s} → ${nom.get(e.t) || e.t} · ${e.p || (e.interne ? 'appel interne' : '')} · ${e.r || ''}${e.statut ? ' · ' + e.statut : ''}` }); }
  (Array.isArray(P.ecarts) ? P.ecarts : []).map(point).forEach((p, i) => { if (port ? port.test(p.t) : sansAccent(p.t).includes(q)) r.push({ type: 'point', id: String(i + 1), texte: p.t + (p.clos ? ' (clos)' : '') }); });
  for (const [k, e] of Object.entries(P.PHYS && typeof P.PHYS === 'object' ? P.PHYS : {})) if (e && sansAccent([k, e.name, e.sub, e.modele].join(' ')).includes(q)) r.push({ type: 'equipement', id: k, texte: [e.name, e.modele || e.sub].filter(Boolean).join(' — ') });
  return r;
}
