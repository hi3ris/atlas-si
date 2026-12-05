// Pare-feu et référentiel : ce que le terrain dit, comparé à ce que le schéma dit.
//  - lireRegles : un export de règles (ou de journaux) en CSV générique → des règles regroupées.
//  - comparerRegles : les écarts entre ces règles et les flux d'un diagramme. Propose, ne modifie rien.
//  - actifsCommuns : les cartes d'un projet, tous diagrammes confondus, et ce qui ne concorde pas de l'un à l'autre.
// Fonctions pures : aucune ne touche la base.

const sansAccent = t => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const MAX_CSV = 500000, MAX_LIGNES = 5000;

// ---------- Lecture du CSV ----------
const COLONNES = {
  source: ['source', 'src', 'from', 'origine', 'ip source', 'adresse source', 'source address', 'srcaddr', 'srcip'],
  destination: ['destination', 'dest', 'dst', 'to', 'cible', 'ip destination', 'adresse destination', 'destination address', 'dstaddr', 'dstip'],
  port: ['port', 'ports', 'port(s)', 'service', 'services', 'dport', 'port destination', 'destination port', 'dstport'],
  proto: ['protocole', 'proto', 'protocol'],
  action: ['action', 'decision', 'verdict'],
  nom: ['nom', 'name', 'regle', 'rule', 'commentaire', 'comment', 'description', 'raison'],
};
const SERVICES = { http: 80, https: 443, ssh: 22, dns: 53, smtp: 25, smtps: 465, ldap: 389, ldaps: 636, rdp: 3389, mysql: 3306, postgres: 5432, postgresql: 5432, mssql: 1433, ntp: 123, syslog: 514, snmp: 161, smb: 445, kerberos: 88, redis: 6379 };
const AUTORISE = ['allow', 'accept', 'permit', 'pass', 'ok', 'autoriser', 'autorise', 'accepter', 'accepte', 'ouvert'];
const REFUSE = ['deny', 'drop', 'reject', 'block', 'refuser', 'refuse', 'bloquer', 'bloque', 'rejeter', 'rejete', 'interdit'];
const JOKERS = new Set(['any', 'all', '*', 'tous', 'tout', '0.0.0.0/0', '::/0', 'any4', 'any6']);

function lignesCsv(texte, sep) {
  const lignes = []; let champ = '', ligne = [], guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) { if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guillemets = false; } else champ += c; continue; }
    if (c === '"' && champ === '') guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && texte[i + 1] === '\n') i++; ligne.push(champ); champ = ''; if (ligne.some(x => x.trim() !== '')) lignes.push(ligne); ligne = []; }
    else champ += c;
  }
  ligne.push(champ); if (ligne.some(x => x.trim() !== '')) lignes.push(ligne);
  return lignes;
}
// « 443 », « 443, 8443 », « 8000-8100 », « tcp/443 », « https », « any » → { proto?, tous, plages: [[a, b]] }
function lirePorts(v) {
  const r = { proto: '', tous: false, plages: [], illisible: false }, t = sansAccent(v);
  if (t === '') { r.tous = true; return r; }
  for (const brut of t.split(/[,\s]+/).filter(Boolean)) {
    let m = brut; const p = /^(tcp|udp|icmp)[/:_-]?(.*)$/.exec(m) || /^(.*?)[/:_](tcp|udp)$/.exec(m);
    if (p) { const proto = /^(tcp|udp|icmp)$/.test(p[1]) ? p[1] : p[2]; r.proto = r.proto || proto.toUpperCase(); m = /^(tcp|udp|icmp)$/.test(p[1]) ? p[2] : p[1]; }
    if (m === '' || JOKERS.has(m)) { r.tous = true; continue; }
    if (SERVICES[m]) { r.plages.push([SERVICES[m], SERVICES[m]]); continue; }
    const n = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(m);
    if (!n) { r.illisible = true; continue; }
    const a = +n[1], b = n[2] == null ? a : +n[2];
    if (a > 65535 || b > 65535 || b < a) { r.illisible = true; continue; }
    r.plages.push([a, b]);
  }
  return r;
}
const ecrirePlages = (plages, tous) => tous ? 'tous' : plages.map(([a, b]) => a === b ? String(a) : a + '-' + b).join(', ');
function fusionner(plages) {
  const t = plages.slice().sort((x, y) => x[0] - y[0] || x[1] - y[1]), r = [];
  for (const [a, b] of t) { const d = r[r.length - 1]; if (d && a <= d[1] + 1) d[1] = Math.max(d[1], b); else r.push([a, b]); }
  return r;
}

// Rend { regles, lignes, ignorees: [{ ligne, raison }], colonnes }. Les règles de même source, destination, protocole et action sont regroupées.
export function lireRegles(csv) {
  const texte = String(csv == null ? '' : csv).replace(/^﻿/, '');
  const premiere = texte.split(/\r?\n/).find(l => l.trim() !== '') || '';
  const sep = [';', '\t', ',', '|'].map(s => [s, premiere.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const lignes = lignesCsv(texte, sep), ignorees = [];
  if (!lignes.length) return { regles: [], lignes: 0, ignorees, colonnes: [] };
  // En-tête reconnu : on suit ses noms. Sinon : source, destination, port, protocole, action, dans cet ordre.
  const tete = lignes[0].map(sansAccent), col = {};
  for (const [cle, noms] of Object.entries(COLONNES)) { const i = tete.findIndex(x => noms.includes(x)); if (i >= 0) col[cle] = i; }
  const avecTete = col.source != null && col.destination != null;
  if (!avecTete) Object.assign(col, { source: 0, destination: 1, port: 2, proto: 3, action: 4 }), delete col.nom;
  const groupes = new Map(); let lues = 0;
  lignes.slice(avecTete ? 1 : 0).forEach((l, i) => {
    const n = i + (avecTete ? 2 : 1), v = k => col[k] == null ? '' : String(l[col[k]] == null ? '' : l[col[k]]).trim();
    const source = v('source'), destination = v('destination');
    if (!source || !destination) { ignorees.push({ ligne: n, raison: 'source ou destination vide' }); return; }
    const ports = lirePorts(v('port'));
    if (ports.illisible && !ports.plages.length && !ports.tous) { ignorees.push({ ligne: n, raison: 'port illisible : ' + v('port').slice(0, 40) }); return; }
    const a = sansAccent(v('action')), action = a === '' || AUTORISE.includes(a) ? 'autorise' : REFUSE.includes(a) ? 'refuse' : null;
    if (!action) { ignorees.push({ ligne: n, raison: 'action inconnue : ' + v('action').slice(0, 40) }); return; }
    const p = sansAccent(v('proto')), proto = /^(tcp|udp|icmp)$/.test(p) ? p.toUpperCase() : ports.proto || (p === '' || JOKERS.has(p) || p === 'ip' ? '' : p.toUpperCase().slice(0, 12));
    lues++;
    const cle = [sansAccent(source), sansAccent(destination), proto, action].join('|');
    const g = groupes.get(cle) || { source, destination, proto, action, tous: false, plages: [], noms: [], lignes: 0 };
    g.tous = g.tous || ports.tous; g.plages.push(...ports.plages); g.lignes++;
    const nom = v('nom').slice(0, 120); if (nom && g.noms.length < 5 && !g.noms.includes(nom)) g.noms.push(nom);
    groupes.set(cle, g);
  });
  const regles = [...groupes.values()].map(g => { const plages = fusionner(g.plages); return { source: g.source, destination: g.destination, protocole: g.proto || 'tous', action: g.action, ports: ecrirePlages(plages, g.tous), tous_ports: g.tous, plages, noms: g.noms, lignes: g.lignes }; });
  return { regles, lignes: lues, ignorees: ignorees.slice(0, 50), ignorees_total: ignorees.length, colonnes: avecTete ? Object.keys(col) : ['source', 'destination', 'port', 'proto', 'action'] };
}

// ---------- Exports natifs des pare-feu (JSON de leur API) ----------
// Chaque lecteur rend des lignes [source, destination, port, protocole, action, nom] ; lireRegles fait le reste.
// Les règles désactivées sont comptées et laissées de côté.
export const FORMATS = ['auto', 'csv', 'fortigate', 'opnsense', 'pfsense'];
const liste = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const nomsDe = v => liste(v).map(x => (x && typeof x === 'object' ? x.name ?? x.q_origin_key ?? '' : x)).map(x => String(x).trim()).filter(Boolean);
// Services prédéfinis FortiGate absents de SERVICES : [protocole, ports].
const SERVICES_FORTI = { all: ['', ''], all_tcp: ['TCP', ''], all_udp: ['UDP', ''], all_icmp: ['ICMP', ''], ping: ['ICMP', ''], samba: ['TCP', '139, 445'], ftp: ['TCP', '21'], telnet: ['TCP', '23'], imap: ['TCP', '143'], imaps: ['TCP', '993'], pop3: ['TCP', '110'], pop3s: ['TCP', '995'], 'ms-sql': ['TCP', '1433'], dns: ['', '53'], ntp: ['UDP', '123'], snmp: ['UDP', '161-162'], syslog: ['UDP', '514'], radius: ['UDP', '1812-1813'], dhcp: ['UDP', '67-68'] };

// FortiGate : GET /api/v2/cmdb/firewall/policy. Les services personnalisés (firewall.service/custom) résolvent les noms maison.
function lireFortigate(json) {
  const politiques = json.politiques || json.policies || json.policy || json;
  const regles = liste(politiques.results || politiques), services = new Map();
  for (const s of liste((json.services || json.service || {}).results || json.services || [])) {
    if (!s || !s.name) continue;
    const parts = [];
    for (const [cle, proto] of [['tcp-portrange', 'TCP'], ['udp-portrange', 'UDP']]) {
      // « 443 8000-8100:1024-65535 » : seuls les ports de destination (avant « : ») comptent.
      const ports = String(s[cle] || '').trim().split(/\s+/).filter(Boolean).map(x => x.split(':')[0]).join(', ');
      if (ports) parts.push([proto, ports]);
    }
    if (!parts.length && /icmp/i.test(String(s.protocol || ''))) parts.push(['ICMP', '']);
    if (parts.length) services.set(sansAccent(s.name), parts);
  }
  const lignes = []; let desactivees = 0;
  for (const r of regles) {
    if (!r || typeof r !== 'object') continue;
    if (String(r.status || 'enable').toLowerCase() === 'disable') { desactivees++; continue; }
    const nom = r.name || (r.policyid != null ? 'Règle ' + r.policyid : '');
    const action = String(r.action || 'accept').toLowerCase();
    const parts = [];
    for (const svc of nomsDe(r.service).length ? nomsDe(r.service) : ['ALL']) {
      const k = sansAccent(svc);
      if (services.has(k)) parts.push(...services.get(k));
      else if (SERVICES_FORTI[k]) parts.push(SERVICES_FORTI[k]);
      else parts.push(['', svc]);   // « HTTPS », « TCP-8443 » : lirePorts sait les lire.
    }
    for (const src of nomsDe(r.srcaddr)) for (const dst of nomsDe(r.dstaddr)) for (const [proto, ports] of parts) lignes.push([src, dst, ports || 'any', proto, action, nom]);
  }
  return { lignes, desactivees };
}

// OPNsense : GET /api/firewall/filter/searchRule (ou un tableau de règles).
function lireOpnsense(json) {
  const lignes = []; let desactivees = 0;
  for (const r of liste(json.rows || json.rules || json)) {
    if (!r || typeof r !== 'object') continue;
    if (String(r.enabled ?? '1') === '0') { desactivees++; continue; }
    const proto = /^tcp\/udp$/i.test(r.protocol || '') ? '' : r.protocol || '';
    lignes.push([r.source_net || r.source || 'any', r.destination_net || r.destination || 'any', String(r.destination_port || 'any').replace(/:/g, '-'), proto, r.action || 'pass', r.description || r.descr || '']);
  }
  return { lignes, desactivees };
}

// pfSense (paquet REST API) : GET /api/v2/firewall/rules ; la forme v1 range adresse et port dans des objets.
function lirePfsense(json) {
  const bout = v => {
    if (v == null || v === '') return { adresse: 'any', port: '' };
    if (typeof v !== 'object') return { adresse: String(v), port: '' };
    return { adresse: 'any' in v ? 'any' : v.address || v.network || 'any', port: v.port || '' };
  };
  const lignes = []; let desactivees = 0;
  for (const r of liste(json.data || json.rules || json)) {
    if (!r || typeof r !== 'object') continue;
    if (r.disabled === true || r.disabled === '' || r.disabled === 'true') { desactivees++; continue; }
    const s = bout(r.source), d = bout(r.destination);
    const port = String(r.destination_port || d.port || 'any').replace(/:/g, '-');
    const proto = /^tcp\/udp$/i.test(r.protocol || '') || r.protocol === 'any' ? '' : r.protocol || '';
    lignes.push([s.adresse, d.adresse, port, proto, r.type || 'pass', r.descr || '']);
  }
  return { lignes, desactivees };
}
const LECTEURS = { fortigate: lireFortigate, opnsense: lireOpnsense, pfsense: lirePfsense };

// Reconnaît un export natif d'après sa forme. Rend '' si rien ne correspond.
export function detecterFormat(json) {
  if (!json || typeof json !== 'object') return '';
  const premier = v => liste(v).find(x => x && typeof x === 'object') || {};
  const forti = premier((json.politiques || json.policies || json.policy || json).results || json);
  if ('policyid' in forti || 'srcaddr' in forti) return 'fortigate';
  const opn = premier(json.rows || json.rules || json);
  if ('source_net' in opn || 'destination_net' in opn) return 'opnsense';
  const pf = premier(json.data || json.rules || json);
  if ('type' in pf && ('source' in pf || 'destination' in pf)) return 'pfsense';
  return '';
}

const champCsv = v => '"' + String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').replace(/"/g, '""') + '"';

// Lit ce que le terrain envoie : un CSV, ou l'export JSON natif d'un pare-feu (détecté si format vaut « auto »).
// Rend ce que rend lireRegles, plus { format, desactivees }, ou { erreur }.
export function lireTerrain(texte, format = 'auto') {
  let f = format == null || format === '' ? 'auto' : String(format).toLowerCase();
  if (!FORMATS.includes(f)) return { erreur: 'Format inconnu : ' + FORMATS.join(', ') + '.' };
  const brut = String(texte == null ? '' : texte).replace(/^﻿/, '').trim();
  let json = null;
  if (f !== 'csv' && /^[[{]/.test(brut)) {
    try { json = JSON.parse(brut); } catch (x) { if (f !== 'auto') return { erreur: 'JSON illisible.' }; }
  }
  if (f === 'auto') f = json ? detecterFormat(json) : 'csv';
  if (!f) return { erreur: 'JSON non reconnu. Formats lus : FortiGate (firewall/policy), OPNsense (searchRule), pfSense (firewall/rules).' };
  if (f === 'csv') return { format: 'csv', desactivees: 0, ...lireRegles(texte) };
  if (!json) return { erreur: 'Export ' + f + ' attendu en JSON.' };
  const { lignes, desactivees } = LECTEURS[f](json);
  // Une règle à plusieurs sources et destinations donne plusieurs lignes : on s'arrête au-delà de la limite.
  if (lignes.length > MAX_LIGNES) return { erreur: 'Trop de lignes : ' + MAX_LIGNES + ' au plus une fois les règles dépliées.' };
  const csv = 'source;destination;port;protocole;action;nom\n' + lignes.map(l => l.map(champCsv).join(';')).join('\n');
  return { format: f, desactivees, ...lireRegles(csv) };
}

// ---------- Rapprochement avec un diagramme ----------
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const enNombre = ip => { const p = ip.split('.').map(Number); return p.length === 4 && p.every(n => n >= 0 && n <= 255) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null; };
// Chaque carte répond à son id, à son nom, et aux adresses IPv4 écrites dans son sous-titre ou sa fiche.
function indexCartes(P) {
  const noms = new Map(), ips = new Map(), cartes = (Array.isArray(P.N) ? P.N : []).filter(n => n && n.id);
  const poser = (m, k, id) => { if (k === '' || k == null) return; m.set(k, m.has(k) && m.get(k) !== id ? null : id); };   // null : ambigu
  for (const n of cartes) {
    poser(noms, sansAccent(n.id), n.id); poser(noms, sansAccent(n.l), n.id);
    const f = (P.D || {})[n.id] || {};
    for (const ip of [n.s, f.role, f.note, f.ports].join(' ').match(IPV4) || []) { const v = enNombre(ip); if (v != null) poser(ips, v, n.id); }
  }
  return { noms, ips, cartes };
}
// Une extrémité de règle → { joker } ou { ids: [cartes] }. Une plage CIDR désigne toutes les cartes dont l'adresse y tombe.
function resoudre(index, valeur) {
  const t = sansAccent(valeur);
  if (JOKERS.has(t)) return { joker: true, ids: [] };
  const m = /^((?:\d{1,3}\.){3}\d{1,3})(?:\/(\d{1,2}))?$/.exec(t);
  if (m) {
    const base = enNombre(m[1]), bits = m[2] == null ? 32 : +m[2]; if (base == null || bits > 32) return { ids: [] };
    if (bits === 0) return { joker: true, ids: [] };
    const masque = bits === 32 ? 0xffffffff : (~((1 << (32 - bits)) - 1)) >>> 0, ids = new Set();
    for (const [ip, id] of index.ips) if (id && ((ip & masque) >>> 0) === ((base & masque) >>> 0)) ids.add(id);
    return { ids: [...ids] };
  }
  const id = index.noms.get(t);
  return { ids: id ? [id] : [] };
}
const portsDuFlux = e => fusionner((String(e.p || '').match(/\d{1,5}(?:\s*-\s*\d{1,5})?/g) || []).map(x => x.replace(/\s/g, '').split('-').map(Number)).map(([a, b]) => [a, b == null ? a : b]).filter(([a, b]) => a <= 65535 && b <= 65535 && a <= b));
const contient = (plages, [a, b]) => plages.some(([x, y]) => x <= a && b <= y);

// Rend les écarts, et des « propositions » : des opérations de retouche prêtes à l'emploi.
// Aucune ne change un statut : un flux vu sur le pare-feu mais absent du schéma est proposé « à confirmer », le reste devient un point ouvert.
export function comparerRegles(contenu, lu, origine = 'parefeu') {
  const P = contenu || {}, index = indexCartes(P), nom = id => (index.cartes.find(n => n.id === id) || {}).l || id;
  const journaux = origine === 'journaux', ou = journaux ? 'les journaux' : 'les règles du pare-feu';
  const flux = (Array.isArray(P.E) ? P.E : []).filter(e => e && e.interne !== true && e.mx !== false && index.cartes.some(n => n.id === e.s) && index.cartes.some(n => n.id === e.t));
  const non_reconnues = new Map(), regles = lu.regles.map(r => {
    const s = resoudre(index, r.source), t = resoudre(index, r.destination);
    for (const [x, v] of [[s, r.source], [t, r.destination]]) if (!x.joker && !x.ids.length) non_reconnues.set(sansAccent(v), v);
    return { r, s, t };
  });
  const touche = (x, id) => x.joker || x.ids.includes(id), memeProto = (r, e) => r.protocole === 'tous' || r.protocole === String(e.proto || 'TCP').toUpperCase();
  const pour = (e, action) => regles.filter(({ r, s, t }) => r.action === action && touche(s, e.s) && touche(t, e.t) && memeProto(r, e));
  const R = { confirmes: [], sans_regle: [], deja_ouverts: [], ouverts_a_tort: [], refuses: [], hors_schema: [] };
  for (const e of flux) {
    const ports = portsDuFlux(e), oui = pour(e, 'autorise'), non = pour(e, 'refuse');
    const couvre = p => oui.some(({ r }) => r.tous_ports || contient(r.plages, p));
    const manquants = ports.filter(p => !couvre(p)), couvert = ports.length ? !manquants.length : oui.length > 0;
    const partiel = ports.length ? manquants.length < ports.length : false;
    const f = { flux: e.s + '>' + e.t, source: nom(e.s), destination: nom(e.t), ports: e.p || '', protocole: e.proto || 'TCP', statut: e.statut || '' };
    const attendu = !e.statut || e.statut === 'repli' || e.statut === 'optionnel';
    const barre = non.filter(({ r }) => r.tous_ports || !ports.length || ports.some(p => contient(r.plages, p)));
    if (barre.length && !couvert && e.statut !== 'ferme') R.refuses.push({ ...f, regle: barre[0].r.noms[0] || barre[0].r.source + ' → ' + barre[0].r.destination });
    else if (e.statut === 'ferme') { if (couvert || partiel) R.ouverts_a_tort.push(f); }
    else if (attendu) { if (couvert) R.confirmes.push(f); else R.sans_regle.push({ ...f, ports_manquants: ports.length ? ecrirePlages(manquants) : '' }); }
    else if (couvert) R.deja_ouverts.push(f);
  }
  // Ce que le terrain laisse passer entre deux cartes connues, et que le schéma ne dessine pas.
  const dessines = new Set((Array.isArray(P.E) ? P.E : []).filter(Boolean).map(e => e.s + '>' + e.t)), vus = new Map();
  for (const { r, s, t } of regles) {
    if (r.action !== 'autorise' || s.joker || t.joker || s.ids.length !== 1 || t.ids.length !== 1 || s.ids[0] === t.ids[0]) continue;
    const k = s.ids[0] + '>' + t.ids[0]; if (dessines.has(k)) continue;
    const v = vus.get(k) || { flux: k, source: nom(s.ids[0]), destination: nom(t.ids[0]), tous: false, plages: [], protocole: r.protocole };
    v.tous = v.tous || r.tous_ports; v.plages.push(...r.plages); if (v.protocole !== r.protocole) v.protocole = 'tous'; vus.set(k, v);
  }
  R.hors_schema = [...vus.values()].map(v => ({ flux: v.flux, source: v.source, destination: v.destination, ports: ecrirePlages(fusionner(v.plages), v.tous), protocole: v.protocole }));

  const propositions = [];
  for (const h of R.hors_schema.slice(0, 20)) { const [source, cible] = h.flux.split('>'); propositions.push({ op: 'ajouter_flux', source, cible, port: h.ports === 'tous' ? '' : h.ports, ...(h.protocole === 'tous' ? {} : { proto: h.protocole }), statut: 'a-confirmer', raison: 'Vu dans ' + ou }); }
  const point = texte => { if (propositions.length < 50) propositions.push({ op: 'ajouter_ecart', texte: texte.slice(0, 300) }); };
  for (const f of R.sans_regle.slice(0, 10)) point(`${f.source} → ${f.destination}${f.ports ? ' (' + (f.ports_manquants || f.ports) + ')' : ''} : en service sur le schéma, ${journaux ? 'jamais vu dans les journaux' : 'sans règle sur le pare-feu'}.`);
  for (const f of R.refuses.slice(0, 10)) point(`${f.source} → ${f.destination}${f.ports ? ' (' + f.ports + ')' : ''} : le schéma le montre, ${journaux ? 'les journaux le montrent refusé' : 'une règle le refuse'}.`);
  for (const f of R.ouverts_a_tort.slice(0, 10)) point(`${f.source} → ${f.destination}${f.ports ? ' (' + f.ports + ')' : ''} : fermé sur le schéma, ${journaux ? 'encore vu dans les journaux' : 'encore autorisé par le pare-feu'}.`);
  for (const f of R.deja_ouverts.slice(0, 10)) point(`${f.source} → ${f.destination}${f.ports ? ' (' + f.ports + ')' : ''} : « ${f.statut} » sur le schéma, ${journaux ? 'déjà vu dans les journaux' : 'déjà autorisé par le pare-feu'}. Statut à revoir.`);
  return {
    origine: journaux ? 'journaux' : 'parefeu', lignes: lu.lignes, regles: lu.regles.length, ignorees: lu.ignorees, ignorees_total: lu.ignorees_total || 0,
    resume: { confirmes: R.confirmes.length, sans_regle: R.sans_regle.length, deja_ouverts: R.deja_ouverts.length, ouverts_a_tort: R.ouverts_a_tort.length, refuses: R.refuses.length, hors_schema: R.hors_schema.length, non_reconnues: non_reconnues.size },
    ...R, non_reconnues: [...non_reconnues.values()].slice(0, 50), propositions,
    limites: 'L’ordre des règles n’est pas rejoué : une règle large placée avant une règle fine peut la masquer. Une extrémité est reconnue par l’id ou le nom de la carte, ou par une adresse IPv4 écrite dans son sous-titre ou sa fiche.',
  };
}

// ---------- Référentiel d'actifs d'un projet ----------
// diagrammes : [{ id, nom, contenu }]. Un actif est une carte, reconnue d'un diagramme à l'autre par son id.
export function actifsCommuns(diagrammes) {
  const parId = new Map(), parNom = new Map(), parFlux = new Map();
  for (const d of diagrammes) {
    const P = d.contenu || {}, ici = { id: d.id, nom: d.nom };
    for (const n of (Array.isArray(P.N) ? P.N : []).filter(n => n && n.id)) {
      const a = parId.get(n.id) || { id: n.id, noms: [], couches: [], diagrammes: [] };
      const couche = ((P.TIER || {})[n.t] || {}).n || n.t || '';
      if (n.l && !a.noms.includes(n.l)) a.noms.push(n.l); if (couche && !a.couches.includes(couche)) a.couches.push(couche);
      a.diagrammes.push(ici); parId.set(n.id, a);
      const k = sansAccent(n.l); if (k) { const m = parNom.get(k) || new Map(); m.set(n.id, [...(m.get(n.id) || []), ici]); parNom.set(k, m); }
    }
    for (const e of (Array.isArray(P.E) ? P.E : []).filter(e => e && e.s && e.t)) {
      const k = e.s + '>' + e.t, l = parFlux.get(k) || []; l.push({ diagramme: ici, ports: String(e.p || ''), statut: e.statut || '', interne: e.interne === true }); parFlux.set(k, l);
    }
  }
  const incoherences = [];
  for (const a of parId.values()) {
    if (a.noms.length > 1) incoherences.push({ type: 'nom_different', id: a.id, texte: `La carte ${a.id} porte ${a.noms.length} noms : ${a.noms.map(x => '« ' + x + ' »').join(', ')}.`, diagrammes: a.diagrammes });
    if (a.couches.length > 1) incoherences.push({ type: 'couche_differente', id: a.id, texte: `La carte ${a.id} est rangée dans ${a.couches.length} couches : ${a.couches.join(', ')}.`, diagrammes: a.diagrammes });
  }
  for (const [, m] of parNom) if (m.size > 1) { const ids = [...m.keys()]; incoherences.push({ type: 'id_different', id: ids[0], texte: `« ${parId.get(ids[0]).noms[0]} » existe sous ${ids.length} identifiants : ${ids.join(', ')}.`, diagrammes: [...m.values()].flat() }); }
  const nomDe = id => (parId.get(id) || { noms: [] }).noms[0] || id, norme = p => (p.match(/\d{1,5}(?:\s*-\s*\d{1,5})?/g) || []).map(x => x.replace(/\s/g, '')).sort().join(',');
  for (const [k, l] of parFlux) {
    if (l.length < 2) continue; const [s, t] = k.split('>');
    if (new Set(l.map(x => x.interne ? 'interne' : norme(x.ports))).size > 1) incoherences.push({ type: 'ports_differents', id: k, texte: `${nomDe(s)} → ${nomDe(t)} : ports différents selon le diagramme (${l.map(x => x.interne ? 'appel interne' : x.ports || 'aucun').join(' / ')}).`, diagrammes: l.map(x => x.diagramme) });
    if (new Set(l.map(x => x.statut)).size > 1) incoherences.push({ type: 'statut_different', id: k, texte: `${nomDe(s)} → ${nomDe(t)} : statuts différents selon le diagramme (${l.map(x => x.statut || 'en service').join(' / ')}).`, diagrammes: l.map(x => x.diagramme) });
  }
  const actifs = [...parId.values()].sort((a, b) => b.diagrammes.length - a.diagrammes.length || a.id.localeCompare(b.id));
  return { diagrammes: diagrammes.length, actifs, communs: actifs.filter(a => a.diagrammes.length > 1).length, incoherences };
}
