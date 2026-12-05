/* Atlas — analyses de sécurité d'un diagramme : chemins d'attaque, panne d'une carte, score d'exposition.
   Même fichier pour le site (window.AtlasAnalyse) et le serveur (require). Aucune écriture : tout est calculé. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.AtlasAnalyse = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // Un flux « ouvert » existe sur le terrain : en service (sans statut), optionnel ou de repli.
  // Les flux prévus, demandés, à confirmer ou à définir ne comptent que si on le demande. Un flux fermé ne compte jamais.
  const OUVERTS = [null, 'optionnel', 'repli'];
  const A_VENIR = ['prevu', 'demande', 'a-confirmer', 'a-definir'];
  const statutDe = e => e.statut || (e.ferme ? 'ferme' : null);
  const cle = e => e.s + '>' + e.t;
  // Ports d'administration ou de données : leur exposition pèse plus lourd.
  const SENSIBLES = { 22: 'SSH', 23: 'Telnet', 3389: 'RDP', 5900: 'VNC', 445: 'SMB', 135: 'RPC', 139: 'NetBIOS', 5985: 'WinRM', 5986: 'WinRM', 3306: 'MySQL', 5432: 'PostgreSQL', 1433: 'SQL Server', 1521: 'Oracle', 27017: 'MongoDB', 6379: 'Redis', 9200: 'Elasticsearch', 2375: 'Docker', 6443: 'Kubernetes', 161: 'SNMP', 389: 'LDAP' };
  const portsDe = e => { const m = String(e.p || '').match(/\d{1,5}/g) || []; return [...new Set(m.map(Number).filter(n => n > 0 && n < 65536))]; };

  function lire(P, opts) {
    const N = Array.isArray(P && P.N) ? P.N.filter(n => n && typeof n.id === 'string') : [];
    const noms = {}; N.forEach(n => { noms[n.id] = n.l || n.id; });
    const prevus = !!(opts && opts.prevus);
    const E = (Array.isArray(P && P.E) ? P.E : []).filter(e => e && noms[e.s] !== undefined && noms[e.t] !== undefined && e.s !== e.t);
    const actif = e => { const st = statutDe(e); return OUVERTS.includes(st) || (prevus && A_VENIR.includes(st)); };
    return { N, E, noms, actif, prevus };
  }
  const Internet = (P, n) => n.t === 'wan' || /internet/i.test(String(n.l || '')) || /internet/i.test(String(((P.TIER || {})[n.t] || {}).n || ''));

  // Chemins d'attaque : tout ce qu'une carte compromise peut joindre, saut par saut, en suivant le sens des flux.
  function atteignable(P, depart, opts) {
    const { E, noms, actif, prevus } = lire(P, opts);
    if (noms[depart] === undefined) return null;
    const sortants = {}; E.filter(actif).forEach(e => { (sortants[e.s] = sortants[e.s] || []).push(e); });
    const vus = { [depart]: { saut: 0, chemin: [depart], flux: [] } }, file = [depart], cartes = [];
    while (file.length) {
      const id = file.shift(), ici = vus[id];
      (sortants[id] || []).forEach(e => {
        if (vus[e.t]) return;
        vus[e.t] = { saut: ici.saut + 1, chemin: ici.chemin.concat(e.t), flux: ici.flux.concat(cle(e)) };
        cartes.push({ id: e.t, nom: noms[e.t], saut: ici.saut + 1, depuis: id, port: e.p || (e.interne ? 'appel interne' : ''), statut: statutDe(e), chemin: vus[e.t].chemin, flux: vus[e.t].flux });
        file.push(e.t);
      });
    }
    const sauts = cartes.reduce((m, c) => Math.max(m, c.saut), 0);
    return { depart: { id: depart, nom: noms[depart] }, prevus, total: cartes.length, sauts, cartes, flux: [...new Set(cartes.flatMap(c => c.flux))] };
  }

  // Panne : qui perd quelque chose si la carte tombe. Direct : les cartes qui l'appellent. Indirect : celles qui appellent ces cartes.
  // Un flux de repli partant d'une carte touchée est signalé : il peut prendre le relais.
  function panne(P, carte, opts) {
    const { E, noms, actif, prevus } = lire(P, opts);
    if (noms[carte] === undefined) return null;
    const entrants = {}; E.filter(e => actif(e) && statutDe(e) !== 'repli').forEach(e => { (entrants[e.t] = entrants[e.t] || []).push(e); });
    const vus = { [carte]: 0 }, file = [carte], cartes = [], flux = [];
    while (file.length) {
      const id = file.shift();
      (entrants[id] || []).forEach(e => {
        flux.push(cle(e));
        if (vus[e.s] !== undefined) return;
        vus[e.s] = vus[id] + 1;
        cartes.push({ id: e.s, nom: noms[e.s], rang: vus[e.s], direct: vus[e.s] === 1, perd: noms[id], port: e.p || (e.interne ? 'appel interne' : '') });
        file.push(e.s);
      });
    }
    const touchees = new Set(cartes.map(c => c.id));
    const replis = E.filter(e => statutDe(e) === 'repli' && e.t !== carte && (touchees.has(e.s) || e.s === carte)).map(e => ({ de: e.s, deNom: noms[e.s], vers: e.t, versNom: noms[e.t], port: e.p || '', flux: cle(e) }));
    return { carte: { id: carte, nom: noms[carte] }, prevus, total: cartes.length, directes: cartes.filter(c => c.direct).length, cartes, flux: [...new Set(flux)], replis };
  }

  // Score d'exposition : 0 à 100 par carte, avec ses raisons. Une aide au tri, pas une mesure de risque.
  const NIVEAUX = [[75, 'critique'], [50, 'élevée'], [25, 'moyenne'], [0, 'faible']];
  function exposition(P) {
    const { N, E, actif } = lire(P, {});
    const net = new Set(N.filter(n => Internet(P, n)).map(n => n.id));
    const ouverts = E.filter(actif), amont = {};
    ouverts.forEach(e => { (amont[e.t] = amont[e.t] || []).push(e.s); });
    const viennentDe = id => { const vus = new Set([id]), file = [id]; while (file.length) (amont[file.shift()] || []).forEach(s => { if (!vus.has(s)) { vus.add(s); file.push(s); } }); vus.delete(id); return vus; };
    const cartes = N.filter(n => !net.has(n.id)).map(n => {
      const ent = ouverts.filter(e => e.t === n.id), sor = ouverts.filter(e => e.s === n.id), raisons = []; let score = 0;
      const ajouter = (points, texte) => { score += points; raisons.push({ points, texte }); };
      const deNet = ent.filter(e => net.has(e.s) || e.c === 'wan');
      if (deNet.length) ajouter(35, 'joignable depuis Internet');
      else if ([...viennentDe(n.id)].some(id => net.has(id))) ajouter(15, 'atteignable depuis Internet par rebond');
      const sources = new Set(ent.map(e => e.s)).size;
      if (sources) ajouter(Math.min(20, sources * 4), sources + (sources > 1 ? ' cartes l’appellent' : ' carte l’appelle'));
      const sens = [...new Set(ent.flatMap(portsDe).filter(p => SENSIBLES[p]))];
      if (sens.length) ajouter(Math.min(20, sens.length * 10), 'port sensible en entrée : ' + sens.map(p => p + ' (' + SENSIBLES[p] + ')').join(', '));
      if (sor.some(e => net.has(e.t) || e.c === 'wan')) ajouter(10, 'sort vers Internet');
      const flous = E.filter(e => (e.s === n.id || e.t === n.id) && ['a-confirmer', 'a-definir'].includes(statutDe(e))).length;
      if (flous) ajouter(Math.min(15, flous * 5), flous + ' flux à confirmer ou à définir');
      const sansPort = ent.filter(e => !e.interne && !portsDe(e).length).length;
      if (sansPort) ajouter(Math.min(10, sansPort * 5), sansPort + (sansPort > 1 ? ' flux entrants sans port' : ' flux entrant sans port'));
      score = Math.min(100, score);
      return { id: n.id, nom: n.l || n.id, score, niveau: NIVEAUX.find(([seuil]) => score >= seuil)[1], raisons };
    }).sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom));
    return { total: cartes.length, cartes };
  }

  // Revue périodique : les flux jamais revus, ou revus il y a plus de « jours » jours. Un flux porte la date de sa dernière revue dans « revu » (AAAA-MM-JJ).
  // Les flux fermés et les appels internes ne sont pas à revoir.
  function revue(P, opts) {
    const { E, noms } = lire(P, {}), jours = Math.max(1, Math.min(3650, Math.round(Number(opts && opts.jours) || 180)));
    const jour = t => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(t || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
    const auj = jour(opts && opts.aujourdhui), ref = isNaN(auj) ? jour(new Date().toISOString().slice(0, 10)) : auj;
    const suivis = E.filter(e => statutDe(e) !== 'ferme' && e.interne !== true);
    const lignes = suivis.map(e => { const d = jour(e.revu), age = isNaN(d) ? null : Math.round((ref - d) / 86400000);
      return { flux: cle(e), source: noms[e.s], destination: noms[e.t], port: e.p || '', statut: statutDe(e), revu: isNaN(d) ? null : e.revu, age, motif: age == null ? 'jamais' : age > jours ? 'ancien' : null }; });
    const a_revoir = lignes.filter(l => l.motif).sort((a, b) => (a.age == null ? -1 : b.age == null ? 1 : b.age - a.age) || a.flux.localeCompare(b.flux));
    return { jours, aujourdhui: new Date(ref).toISOString().slice(0, 10), total: lignes.length, a_jour: lignes.length - a_revoir.length, jamais: a_revoir.filter(l => l.motif === 'jamais').length, anciens: a_revoir.filter(l => l.motif === 'ancien').length, a_revoir };
  }

  return { atteignable, panne, exposition, revue, SENSIBLES, portsDe };
});
