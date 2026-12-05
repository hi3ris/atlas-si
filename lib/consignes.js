/* Atlas — consignes pare-feu : les flux à ouvrir, écrits pour nftables, iptables, FortiGate ou pfSense.
   Même fichier pour le site (window.AtlasConsignes) et le serveur (require). Rien n'est appliqué : c'est un texte à relire.
   Une adresse inconnue donne le mot A_RENSEIGNER : la consigne ne passe pas tant qu'il reste. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.AtlasConsignes = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FORMATS = { nftables: 'nftables', iptables: 'iptables', fortigate: 'FortiGate (CLI)', pfsense: 'pfSense (easyrule)' };
  const STATUTS = ['prevu', 'demande', 'a-confirmer', 'a-definir', 'optionnel', 'repli'];
  const INCONNUE = 'A_RENSEIGNER';
  const octet = x => +x >= 0 && +x <= 255;
  // Adresse d'une carte : la première adresse IPv4 (avec ou sans masque) de son sous-titre, puis de sa fiche.
  function adresseDe(P, n) {
    const f = (P.D || {})[n.id] || {}, textes = [n.s, f.ip, f.adresse, f.role, f.note, f.ports];
    for (const t of textes) for (const m of String(t || '').matchAll(/(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(\/(\d{1,2}))?(?![\d.])/g)) if ([m[1], m[2], m[3], m[4]].every(octet) && (m[6] == null || +m[6] <= 32)) return m[0];
    return null;
  }
  const Internet = (P, n) => n.t === 'wan' || /internet/i.test(String(n.l || '')) || /internet/i.test(String(((P.TIER || {})[n.t] || {}).n || ''));
  const sigle = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'CARTE';
  const propre = t => String(t || '').replace(/[\r\n"\\]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Les flux retenus, un par règle, avec leurs adresses.
  function regles(P, statuts) {
    P = P || {}; const retenus = Array.isArray(statuts) && statuts.length ? statuts : ['prevu', 'demande'];
    const par = new Map((Array.isArray(P.N) ? P.N : []).filter(n => n && typeof n.id === 'string').map(n => [n.id, n])), noms = {};
    const cote = id => { const n = par.get(id), net = Internet(P, n), adresse = net ? '0.0.0.0/0' : adresseDe(P, n);
      let nom = sigle(n.l || n.id); if (noms[nom] && noms[nom] !== id) nom = sigle(n.id); noms[nom] = id;
      return { id, nom: n.l || n.id, objet: nom, adresse, partout: net }; };
    return (Array.isArray(P.E) ? P.E : []).filter(e => e && retenus.includes(e.statut) && e.interne !== true && e.mx !== false && par.has(e.s) && par.has(e.t)).map(e => {
      const ports = [...new Set(String(e.p || '').match(/\d{1,5}(?:\s*-\s*\d{1,5})?/g) || [])].map(x => x.replace(/\s/g, ''));
      const proto = /udp/i.test(e.proto || '') ? 'udp' : /icmp/i.test(e.proto || '') ? 'icmp' : 'tcp';
      return { flux: e.s + '>' + e.t, source: cote(e.s), destination: cote(e.t), ports, proto, raison: propre(e.r), statut: e.statut };
    });
  }
  const adr = c => c.adresse || INCONNUE;
  const titre = r => propre(r.source.nom + ' vers ' + r.destination.nom + (r.raison ? ' : ' + r.raison : ''));
  const masque = a => { const [ip, m] = a.split('/'), n = m == null ? 32 : +m, v = n ? (0xFFFFFFFF << (32 - n)) >>> 0 : 0; return ip + ' ' + [24, 16, 8, 0].map(d => (v >>> d) & 255).join('.'); };

  const ECRIRE = {
    nftables(L, o) {
      const objets = new Map(); L.forEach(r => [r.source, r.destination].forEach(c => { if (!c.partout) objets.set(c.objet, c); }));
      const lignes = [...objets.values()].map(c => `define ${c.objet} = ${adr(c)}` + (c.adresse ? '' : '   # adresse de « ' + propre(c.nom) + ' »'));
      if (lignes.length) lignes.push('');
      L.forEach(r => { const cote = (mot, c) => c.partout ? '' : `ip ${mot} $${c.objet} `;
        const quoi = r.proto === 'icmp' ? 'meta l4proto icmp' : r.ports.length ? `${r.proto} dport ${r.ports.length > 1 ? '{ ' + r.ports.join(', ') + ' }' : r.ports[0]}` : `meta l4proto ${r.proto}`;
        lignes.push(`add rule ${o.table} ${o.chaine} ${cote('saddr', r.source)}${cote('daddr', r.destination)}${quoi} accept comment "${titre(r).slice(0, 120)}"` + (r.proto !== 'icmp' && !r.ports.length ? '   # port à préciser' : '')); });
      return lignes;
    },
    iptables(L, o) {
      return L.map(r => { const cote = (drapeau, c) => c.partout ? '' : `${drapeau} ${adr(c)} `;
        const ports = r.proto === 'icmp' ? '' : r.ports.length > 1 ? `-m multiport --dports ${r.ports.map(p => p.replace('-', ':')).join(',')} ` : r.ports.length ? `--dport ${r.ports[0].replace('-', ':')} ` : '';
        return `iptables -A ${o.chaine.toUpperCase()} ${cote('-s', r.source)}${cote('-d', r.destination)}-p ${r.proto} ${ports}-m comment --comment "${titre(r).slice(0, 200)}" -j ACCEPT` + (r.proto !== 'icmp' && !r.ports.length ? '   # port à préciser' : ''); });
    },
    fortigate(L) {
      const objets = new Map(), services = new Map(), lignes = [];
      L.forEach(r => { [r.source, r.destination].forEach(c => { if (!c.partout) objets.set('ATLAS_' + c.objet, c); }); if (r.proto !== 'icmp') r.ports.forEach(p => services.set(`ATLAS_${r.proto.toUpperCase()}_${p}`, [r.proto, p])); });
      if (objets.size) { lignes.push('config firewall address'); objets.forEach((c, nom) => lignes.push(`    edit "${nom}"`, `        set subnet ${c.adresse ? masque(c.adresse) : INCONNUE}`, `        set comment "${propre(c.nom).slice(0, 200)}"`, '    next')); lignes.push('end'); }
      if (services.size) { lignes.push('config firewall service custom'); services.forEach(([proto, p], nom) => lignes.push(`    edit "${nom}"`, `        set ${proto}-portrange ${p}`, '    next')); lignes.push('end'); }
      lignes.push('config firewall policy');
      L.forEach(r => { const svc = r.proto === 'icmp' ? ['ALL_ICMP'] : r.ports.length ? r.ports.map(p => `ATLAS_${r.proto.toUpperCase()}_${p}`) : [INCONNUE];
        lignes.push('    edit 0', `        set name "${('Atlas ' + r.flux).slice(0, 35)}"`, `        set srcintf "${INCONNUE}"`, `        set dstintf "${INCONNUE}"`, `        set srcaddr "${r.source.partout ? 'all' : 'ATLAS_' + r.source.objet}"`, `        set dstaddr "${r.destination.partout ? 'all' : 'ATLAS_' + r.destination.objet}"`,
          '        set action accept', '        set schedule "always"', '        set service ' + svc.map(x => `"${x}"`).join(' '), '        set logtraffic all', `        set comments "${titre(r).slice(0, 200)}"`, '    next'); });
      lignes.push('end'); return lignes;
    },
    pfsense(L, o) {
      const lignes = [];
      L.forEach(r => { const debut = `easyrule pass ${o.interface} ${r.proto} ${r.source.partout ? 'any' : adr(r.source)} ${r.destination.partout ? 'any' : adr(r.destination)}`;
        lignes.push('# ' + titre(r));
        if (r.proto === 'icmp') lignes.push(debut); else if (!r.ports.length) lignes.push(debut + ' ' + INCONNUE + '   # port à préciser');
        else r.ports.forEach(p => lignes.push(p.includes('-') ? `# plage ${p} : à créer dans l’interface (easyrule ne prend qu’un port)` : debut + ' ' + p)); });
      return lignes;
    }
  };

  // Le texte complet, avec un en-tête qui dit ce qu'il reste à vérifier.
  function rendre(P, format, opts) {
    if (!ECRIRE[format]) return null;
    const o = Object.assign({ table: 'inet filter', chaine: 'forward', interface: 'lan', nom: '' }, opts || {}), L = regles(P, o.statuts);
    const manquantes = [...new Set(L.flatMap(r => [r.source, r.destination]).filter(c => !c.adresse).map(c => c.nom))], sansPort = L.filter(r => r.proto !== 'icmp' && !r.ports.length).length;
    const tete = [`# Atlas — ${L.length} règle${L.length > 1 ? 's' : ''} à créer` + (o.nom ? ' pour « ' + propre(o.nom) + ' »' : '') + ` · format ${FORMATS[format]}`, '# À relire avant d’appliquer. Rien n’est ouvert par Atlas.'];
    if (manquantes.length) tete.push(`# Adresses à renseigner (${INCONNUE}) : ${manquantes.map(propre).join(', ')}.`);
    if (sansPort) tete.push(`# ${sansPort} flux sans port : à préciser.`);
    if (format === 'fortigate') tete.push(`# Interfaces à renseigner (${INCONNUE}) dans chaque politique.`);
    if (format === 'pfsense') tete.push(`# Interface « ${o.interface} » : à adapter. À lancer dans Diagnostics > Command Prompt ou en SSH.`);
    if (format === 'nftables' || format === 'iptables') tete.push(`# Chaîne « ${format === 'nftables' ? o.table + ' ' + o.chaine : o.chaine.toUpperCase()} » : à adapter à votre jeu de règles.`);
    const corps = L.length ? ECRIRE[format](L, o) : ['# Aucun flux à ouvrir pour les statuts choisis.'];
    return { format, nom_format: FORMATS[format], regles: L.length, adresses_a_renseigner: manquantes, sans_port: sansPort, texte: tete.concat('', corps).join('\n') + '\n' };
  }
  return { FORMATS, STATUTS, INCONNUE, regles, rendre, adresseDe };
});
