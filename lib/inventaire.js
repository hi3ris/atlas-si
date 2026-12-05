// Atlas — inventaire des équipements.
// Il est calculé à partir de l'architecture physique de chaque diagramme : rien n'est saisi en double.
// Chaque import ajoute un diagramme ; l'inventaire se met donc à jour tout seul, et compare avec le plus récent.
// construire(projets) renvoie { lignes, diagrammes, dernier } ; un équipement est reconnu par son nom.
(function (racine) {
  'use strict';
  const TYPES = { serveur: 'Serveur', switch: 'Switch', parefeu: 'Pare-feu', routeur: 'Routeur', stockage: 'Stockage', hsm: 'HSM', autre: 'Autre' };
  const ETATS = { nouveau: 'Nouveau', modifie: 'Modifié', absent: 'Absent du dernier import', stable: 'Inchangé', seul: '—' };
  const net = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  const cleDe = nom => net(nom).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // Les équipements d'un diagramme : serveurs et autres matériels (PHYS), puis pare-feu posés entre les couches.
  function equipementsDe(P) {
    const R = racine.ArchRegles || (typeof require === 'function' ? require('./regles.js') : null);
    const liste = [];
    Object.entries(P.PHYS || {}).forEach(([id, S]) => {
      const pp = R ? R.portsDe(P, id) : { total: null, occupes: 0, sature: false };
      liste.push({
        id, nom: net(S.name) || id, type: TYPES[S.type] ? S.type : 'serveur', role: net(S.sub),
        couche: net(((P.TIER || {})[S.tier] || {}).n) || '',
        total: pp.total, occupes: pp.occupes, sature: !!pp.sature,
        services: (S.rows || []).map(r => net(r[0]) + (net(r[1]) ? ' : ' + net(r[1]) : '')).filter(Boolean),
        composants: (P.N || []).filter(n => n.hote === id).map(n => net(n.l))
      });
    });
    (((P.physLayout || {}).FB) || []).forEach(fb => {
      const regles = (P.FWRULES || {})[fb.id] || {};
      liste.push({ id: 'fw:' + fb.id, nom: net(regles.name || fb.t) || fb.id, type: 'parefeu', role: net(regles.sub), couche: '', total: null, occupes: 0, sature: false,
        services: (regles.segs || []).map(s => net(s.h) + ' : ' + (s.rules || []).length + ' règle(s)'), composants: [] });
    });
    return liste;
  }
  const empreinte = e => JSON.stringify([e.type, e.total, e.occupes, e.services, e.composants]);

  function construire(projets) {
    // Du plus ancien au plus récent : date de mise à jour, puis ordre d'arrivée.
    const diagrammes = (projets || []).filter(P => P && !P._parent).map((P, i) => ({ P, i, slug: P.slug, nom: net(P.nom) || P.slug, maj: String(P.maj || ''), source: net((P.sources || [])[0]) }))
      .sort((a, b) => a.maj.localeCompare(b.maj) || a.i - b.i);
    const dernier = diagrammes[diagrammes.length - 1] || null, parCle = new Map();
    diagrammes.forEach(d => equipementsDe(d.P).forEach(e => {
      const k = cleDe(e.nom);
      if (!parCle.has(k)) parCle.set(k, []);
      parCle.get(k).push({ d, e });
    }));
    const lignes = [...parCle.values()].map(vus => {
      const { d, e } = vus[vus.length - 1], avant = vus.length > 1 ? vus[vus.length - 2].e : null;
      let etat = 'seul';
      if (diagrammes.length > 1) etat = d !== dernier ? 'absent' : !avant ? 'nouveau' : empreinte(avant) !== empreinte(e) ? 'modifie' : 'stable';
      return Object.assign({}, e, { etat, libelleEtat: ETATS[etat], libelleType: TYPES[e.type], ports: e.total ? e.occupes + '/' + e.total : (e.occupes ? e.occupes + ' câble(s)' : '—'),
        slug: d.slug, diagramme: d.nom, maj: d.maj, source: d.source, vuDans: vus.map(v => v.d.nom) });
    }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    return { lignes, diagrammes: diagrammes.map(d => ({ slug: d.slug, nom: d.nom, maj: d.maj, source: d.source })), dernier: dernier && dernier.slug };
  }

  const ENTETE = ['Équipement', 'Type', 'Rôle', 'Couche', 'Ports pris', 'Ports au total', 'Plus de port libre', 'Ce qui tourne dessus', 'Composants hébergés', 'État', 'Dernier diagramme', 'Mis à jour le', 'Fichier source', 'Vu dans'];
  const versLigne = l => [l.nom, l.libelleType, l.role, l.couche, l.occupes, l.total == null ? '' : l.total, l.sature ? 'oui' : 'non', l.services.join(' | '), l.composants.join(' | '), l.libelleEtat, l.diagramme, l.maj, l.source, l.vuDans.join(' | ')];
  const tableau = inv => [ENTETE, ...inv.lignes.map(versLigne)];
  function enCsv(inv) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    return '﻿' + tableau(inv).map(r => r.map(q).join(';')).join('\r\n');
  }
  const feuilles = inv => [{ nom: 'Inventaire', entete: 1, largeurs: [26, 12, 30, 20, 10, 12, 14, 60, 40, 22, 26, 14, 30, 40], lignes: tableau(inv) }];

  const API = { construire, equipementsDe, enCsv, feuilles, TYPES, ETATS };
  if (typeof module === 'object' && module.exports) module.exports = API;
  racine.AtlasInventaire = API;
})(typeof window !== 'undefined' ? window : globalThis);
