// Test de l'import d'une matrice de flux (aucune dépendance). Usage : node tests/import.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const ici = dirname(fileURLToPath(import.meta.url));
const { lireXlsx, lireCsv } = require('../lib/xlsx.js');
const { tableurVersProjet } = require('../lib/import.js');
const { controler } = require('../lib/regles.js');

const feuilles = await lireXlsx(readFileSync(join(ici, 'fixtures/matrice-exemple.xlsx')));
assert.deepEqual(feuilles.map(f => f.nom), ['Zones', 'Flux', 'À vérifier']);
const { projet: P, rapport } = tableurVersProjet(feuilles, { nom: 'Hôpital exemple', fichier: 'matrice-exemple.xlsx' });
assert.equal(P.slug, 'hopital-exemple');
assert.equal(rapport.flux, 11);
assert.deepEqual(rapport.sansLien, ['D05', 'B01'], "flux interne à une zone et flux sans destination : pas de trait dans la vue d'ensemble");
const ids = P.N.map(n => n.id);
for (const id of ['Z_WEB', 'Z_APP', 'Z_DATA', 'Z_ADM', 'Z_LABO', 'EXT_PAT', 'EXT_ADM', 'SOC', 'TOUTES_ZONES']) assert.ok(ids.includes(id), 'nœud ' + id);
const lien = k => P.E.find(e => e.s + '>' + e.t === k);
assert.ok(lien('Z_ADM>Z_WEB') && lien('Z_ADM>Z_APP'), 'zone composée « Z-WEB / Z-APP » : un lien par zone');
assert.equal(lien('Z_ADM>Z_DATA').p, '22/5432');
assert.equal(lien('Z_LABO>Z_APP').statut, 'a-confirmer', 'feuille « À vérifier » : D04');
assert.equal(lien('EXT_ADM>Z_ADM').statut, 'a-confirmer', 'plage A01–A02');
assert.equal(lien('EXT_PAT>Z_WEB').statut, undefined);
assert.equal(Object.keys(P.SCN).length, 4, 'une simulation par plan');
assert.equal(P.SCN.pl_data.steps.length, 5);
assert.ok(!JSON.stringify(P).includes('<HL7>'), 'les chevrons sont neutralisés');
assert.equal(Object.keys(P.PHYS).length, 5, 'un serveur par hôte');
assert.equal(P.ecarts.length, 2);
const r = controler(JSON.parse(JSON.stringify(P)), {});
assert.deepEqual(r.erreurs, []);
assert.deepEqual(r.avertissements, []);

// Zooms : l'intérieur d'une zone montre ses composants, ses flux internes et ses zones voisines
const { deplier } = require('../lib/regles.js');
assert.deepEqual(rapport.jamaisTraces, ['B01'], 'D05 (interne à Z-APP) est tracé dans le zoom');
const zs = deplier(JSON.parse(JSON.stringify(P)));
const zApp = zs.find(z => z.slug === 'hopital-exemple~Z_APP');
assert.ok(zApp, 'zoom de Z-APP');
assert.ok(zApp.N.some(n => n.l === 'Moteur de règles') && zApp.N.some(n => n.id === 'X_Z_DATA'));
assert.ok(zApp.E.some(e => e.p === '9000'), 'flux interne D05 tracé');
assert.equal(zApp.voisins.X_Z_DATA, 'Z_DATA');
for (const z of zs) { const rz = controler(z, {}); assert.deepEqual(rz.erreurs, [], z.slug); assert.deepEqual(rz.avertissements, [], z.slug); }

// Modèle à remplir : il s'écrit en .xlsx, se relit et s'importe sans erreur ; équipements, ports et câblage sont repris
const { ecrireXlsx } = require('../lib/xlsx.js');
const { feuillesModele } = require('../lib/import.js');
const { portsDe } = require('../lib/regles.js');
const relu = await lireXlsx(ecrireXlsx(feuillesModele()));
assert.deepEqual(relu.map(f => f.nom), ['Lisez-moi', 'Flux', 'Zones', 'Baies', 'Équipements', 'Câblage', 'À vérifier']);
const M = tableurVersProjet(relu, { nom: 'Modèle' });
const rm = controler(JSON.parse(JSON.stringify(M.projet)), {});
assert.deepEqual(rm.erreurs, []); assert.deepEqual(rm.avertissements, []);
const parNom = n => Object.keys(M.projet.PHYS).find(k => M.projet.PHYS[k].name === n);
assert.equal(M.projet.PHYS[parNom('SW-CORE')].type, 'switch'); assert.equal(M.projet.PHYS[parNom('SW-CORE')].ports, 8);
assert.equal(M.projet.PHYS[parNom('FW-EDGE')].type, 'parefeu');
assert.equal(M.rapport.cables, 4);
// Baie : placement, ports, câbles, états, chemin physique
const Ph = require('../lib/physique.js');
const baieM = Ph.baies(M.projet)[0];
assert.deepEqual(baieM.equipements.map(e => e.nom + ':' + e.type + '@U' + e.position), ['FW-EDGE:parefeu@U42', 'SW-CORE:switch@U41', 'SRV-FRONT:serveur@U40', 'SRV-APP:serveur@U39', 'SRV-DATA:serveur@U38'], 'chaque équipement est à la position donnée par le classeur');
assert.deepEqual(M.projet.BAIES, [{ id: 'A', nom: 'Baie A', salle: 'Salle A', haut: 42 }]); assert.equal(M.projet.PHYS[parNom('SW-CORE')].modele, 'Switch 8 ports'); assert.equal(M.projet.PHYS[parNom('SW-CORE')].baie, 'A');
{ const sansPos = JSON.parse(JSON.stringify(M.projet)); Object.values(sansPos.PHYS).forEach(S => { delete S.position; }); assert.ok(Ph.baies(sansPos)[0].equipements.every(e => e.auto), 'sans position, les équipements sont rangés de haut en bas'); }
assert.equal(baieM.haut, 42); assert.ok(baieM.bas <= 35 && baieM.bas >= 1);
const cabM = Ph.cables(M.projet);
assert.deepEqual(cabM.map(c => c.pa + '>' + c.pb), ['wan>1', '2>eth0', '3>eth0', '4>eth0'], 'un numéro de port devient le port de la façade : port 1 d’un pare-feu = WAN, port 1 d’un serveur = eth0');
const swId = parNom('SW-CORE'), rs = Ph.resume(M.projet, swId);
assert.equal(rs.type, 'Switch'); assert.equal(rs.relies, 4); assert.equal(rs.libres, 4); assert.equal(rs.position.texte, 'Baie A · U41 · 1U'); assert.equal(rs.position.auto, false); assert.deepEqual(rs.alertes, []);
assert.deepEqual(rs.cables.map(c => c.libelle + ' → ' + c.nomAutre + ' ' + c.libelleAutre), ['Gi0/1 → FW-EDGE WAN', 'Gi0/2 → SRV-FRONT eth0', 'Gi0/3 → SRV-APP eth0', 'Gi0/4 → SRV-DATA eth0']);
assert.deepEqual(Ph.etats(M.projet, new Set([cabM[1].i]))[swId], { '1': 'relie', '2': 'actif', '3': 'relie', '4': 'relie' });
assert.deepEqual(Ph.chemin(M.projet, parNom('FW-EDGE'), parNom('SRV-DATA')).map(x => x.portDe + '>' + x.portVers), ['wan>1', '4>eth0'], 'chemin physique : du pare-feu au serveur par le switch');
assert.equal(Ph.chemin(M.projet, parNom('SRV-APP'), parNom('SRV-APP')).length, 0);
const flux = Ph.cheminFlux(M.projet, ['Z_WEB>Z_APP']);
assert.equal(flux.sauts.length, 2); assert.equal(flux.actifs.size, 2); assert.deepEqual(Ph.cheminFlux(M.projet, ['EXT_CLI>Z_WEB']).sans, ['EXT_CLI>Z_WEB'], 'une carte sans équipement : pas de chemin, et on le dit');
// Positions demandées, baies déclarées, ports nommés, états de port
const pb = JSON.parse(JSON.stringify(M.projet));
pb.BAIES = [{ id: 'B1', nom: 'Baie 1', haut: 20 }, { id: 'B2', nom: 'Baie 2', salle: 'Salle B' }];
Object.assign(pb.PHYS[swId], { baie: 'B1', position: 10, ports: 24, sfp: 2, etatPorts: { 12: 'erreur', 13: 'off' } });
Object.assign(pb.PHYS[parNom('SRV-DATA')], { baie: 'B1', position: 10, u: 2 }); Object.assign(pb.PHYS[parNom('SRV-APP')], { baie: 'B2' });
pb.physLayout.liens.push({ a: parNom('SRV-DATA'), b: swId, k: 'cable', pa: 'eth1', pb: 'sfp1', type: 'fibre', longueur: '3 m' });
const [b1, b2] = Ph.baies(pb);
assert.equal(b1.equipements.find(e => e.id === swId).position, 10); assert.ok(b1.equipements.find(e => e.id === parNom('SRV-DATA')).position !== 10, 'deux équipements à la même place : le second est déplacé, pas perdu');
assert.equal(b1.equipements.length + b2.equipements.length, 5); assert.ok(b2.equipements.some(e => e.id === parNom('SRV-APP')));
assert.equal(Ph.etats(pb)[swId]['12'], 'erreur'); assert.deepEqual(Ph.resume(pb, swId).alertes, ['Gi0/12 en erreur', 'Gi0/13 désactivé']);
assert.ok(Ph.resume(pb, swId).cables.some(c => c.libelle === 'Te0/1 (SFP+)' && c.typeNom === 'Fibre' && c.longueur === '3 m'));
assert.deepEqual(controler(JSON.parse(JSON.stringify(pb)), { corriger: false }).erreurs, []);
pb.physLayout.liens.push({ a: swId, b: parNom('SRV-FRONT'), k: 'cable', pa: 'sfp9', pb: 'eth0' });
assert.ok(controler(JSON.parse(JSON.stringify(pb)), { corriger: false }).erreurs.some(e => /le port « sfp9 » n'existe pas sur SW-CORE/.test(e)), 'un port inconnu de la façade est refusé');
// Le modèle montre ce que la plate-forme sait faire : statuts de flux, points ouverts et clos
const statutDe = (a, b) => (M.projet.E.find(e => e.s === a && e.t === b) || {}).statut;
assert.equal(statutDe('EXT_CLI', 'Z_WEB'), undefined, 'statut vide : flux en service');
assert.equal(statutDe('Z_WEB', 'Z_APP'), 'a-confirmer', 'cité dans « À vérifier » : à confirmer, même s’il est prévu');
assert.equal(statutDe('EXT_ADM', 'Z_ADM'), 'demande'); assert.equal(statutDe('Z_ADM', 'Z_DATA'), 'prevu');
assert.deepEqual(M.projet.ecarts, ['Le port de l’API est-il définitif ?', { t: 'Le bastion est-il le seul point d’entrée d’administration ?', clos: true }]);
assert.deepEqual(M.rapport.ignorees, []); assert.ok(relu[0].lignes.some(l => /Tout en Excel/.test(l[0])) && relu[0].lignes.some(l => /Prévu, Demandé, Optionnel/.test(l[0])));
assert.deepEqual(M.projet.physLayout.liens.find(l => l.a === parNom('SW-CORE') && l.b === parNom('SRV-APP')), { a: parNom('SW-CORE'), b: parNom('SRV-APP'), k: 'cable', longueur: '2 m', pa: 3, pb: 'eth0', note: 'Réseau de production' });
assert.equal(M.projet.N.find(n => n.id === 'Z_ADM').hote, parNom('SRV-APP'), 'un composant sait sur quel équipement il tourne');
const sw = portsDe(M.projet, parNom('SW-CORE'));
assert.equal(sw.occupes, 4); assert.equal(sw.disponibles, 4); assert.deepEqual(sw.libres, [5, 6, 7, 8]); assert.equal(sw.sature, false);
assert.equal(portsDe(M.projet, parNom('SRV-APP')).disponibles, 1);
// Saturation et erreurs de câblage
const plein = JSON.parse(JSON.stringify(M.projet)); plein.PHYS[parNom('SW-CORE')].ports = 4;
assert.equal(portsDe(plein, parNom('SW-CORE')).sature, true);
assert.ok(controler(JSON.parse(JSON.stringify(plein)), {}).infos.some(m => /tous les ports sont pris \(4\/4\)/.test(m)));
const fm = feuillesModele(); fm.find(f => f.nom === 'Équipements').lignes[4][3] = '4';
assert.deepEqual(tableurVersProjet(fm, { nom: 'Plein' }).rapport.satures, ['SW-CORE (4/4)'], "l'import signale l'équipement sans port libre");
const ko = JSON.parse(JSON.stringify(M.projet));
ko.physLayout.liens.push({ a: parNom('SW-CORE'), b: parNom('FW-EDGE'), k: 'cable', pa: 2, pb: 9 });
const rk = controler(ko, {}).erreurs.join(' | ');
assert.match(rk, /SW-CORE » : le port 2 porte 2 câbles/); assert.match(rk, /FW-EDGE » : le port 9 n'existe pas \(4 ports\)/);
const trop = JSON.parse(JSON.stringify(M.projet)); trop.PHYS[parNom('SRV-DATA')].ports = 1;
trop.physLayout.liens.push({ a: parNom('SRV-DATA'), b: parNom('FW-EDGE'), k: 'cable' });
assert.match(controler(trop, {}).erreurs.join(' | '), /SRV-DATA » : 2 câbles pour 1 ports — il n'y a plus de port libre/);
const fleche = JSON.parse(JSON.stringify(M.projet)); fleche.physLayout.liens.push({ a: parNom('SRV-APP'), b: parNom('SRV-DATA'), k: 'down' });
assert.equal(portsDe(fleche, parNom('SRV-APP')).occupes, 1, 'un lien logique (flèche) ne prend pas de port, seul un câble en prend un');
const egare = JSON.parse(JSON.stringify(M.projet)); egare.N[0].hote = 'H99';
assert.match(controler(egare, {}).erreurs.join(' | '), /hébergé sur un équipement inconnu/);

// CSV sans colonnes de zone : un composant par nom
const csv = 'Source;Destination;Port;Usage\nPortail;API;443;"appels ; lecture"\nAPI;Base;5432;requêtes\n';
const c = tableurVersProjet(lireCsv(csv, 'essai'), { nom: 'Essai CSV' });
assert.equal(c.projet.N.length, 3);
assert.equal(c.projet.E.length, 2);
assert.deepEqual(controler(JSON.parse(JSON.stringify(c.projet)), {}).erreurs, []);
assert.throws(() => tableurVersProjet([{ nom: 'x', lignes: [['a', 'b']] }], {}), /Aucune feuille de flux/);
await assert.rejects(lireXlsx(new Uint8Array(100)), /pas un classeur/);

// Inventaire : calculé à partir des diagrammes, comparé au plus récent
const { construire, enCsv, feuilles: feuillesInv } = require('../lib/inventaire.js');
const seul = construire([M.projet]);
assert.equal(seul.lignes.length, Object.keys(M.projet.PHYS).length + ((M.projet.physLayout || {}).FB || []).length);
assert.ok(seul.lignes.every(l => l.etat === 'seul'), 'un seul diagramme : pas d’état');
const swInv = seul.lignes.find(l => l.nom === 'SW-CORE');
assert.equal(swInv.libelleType, 'Switch'); assert.equal(swInv.ports, '4/8'); assert.equal(swInv.sature, false);
const ancien = JSON.parse(JSON.stringify(M.projet)), recent = JSON.parse(JSON.stringify(M.projet));
Object.assign(ancien, { slug: 'ancien', nom: 'Ancien', maj: '2026-01-10' }); Object.assign(recent, { slug: 'recent', nom: 'Récent', maj: '2026-03-02' });
const idSw = Object.keys(recent.PHYS).find(k => recent.PHYS[k].name === 'SW-CORE'), idFw = Object.keys(recent.PHYS).find(k => recent.PHYS[k].name === 'FW-EDGE');
recent.PHYS[idSw].ports = 24;                                             // modifié
delete recent.PHYS[idFw]; recent.physLayout.liens = recent.physLayout.liens.filter(l => l.a !== idFw && l.b !== idFw);   // absent du dernier
recent.N.forEach(n => { if (n.hote === idFw) delete n.hote; });
recent.PHYS.NOUV = { tier: recent.PHYS[idSw].tier, name: 'SRV-NEUF', sub: 'ajouté', rows: [['Service', 'tcp 443']], type: 'serveur', ports: 2 };   // nouveau
const inv = construire([recent, ancien]);   // l'ordre d'arrivée ne compte pas : la date décide
assert.equal(inv.dernier, 'recent');
const etat = n => inv.lignes.find(l => l.nom === n).etat;
assert.equal(etat('SW-CORE'), 'modifie'); assert.equal(etat('FW-EDGE'), 'absent'); assert.equal(etat('SRV-NEUF'), 'nouveau');
assert.ok(inv.lignes.some(l => l.etat === 'stable'));
assert.equal(inv.lignes.find(l => l.nom === 'SW-CORE').ports, '3/24');
assert.equal(inv.lignes.find(l => l.nom === 'FW-EDGE').diagramme, 'Ancien');
assert.deepEqual(inv.lignes.find(l => l.nom === 'SW-CORE').vuDans, ['Ancien', 'Récent']);
const csvInv = enCsv(inv).split('\r\n');
assert.equal(csvInv.length, inv.lignes.length + 1); assert.ok(csvInv[0].includes('"Équipement";"Type"'));
const reluInv = await lireXlsx(ecrireXlsx(feuillesInv(inv)));
assert.equal(reluInv[0].nom, 'Inventaire'); assert.equal(reluInv[0].lignes.length, inv.lignes.length + 1);

// Code QR de la double authentification : forme, et empreinte d'une matrice relue par un lecteur indépendant
const { matrice: qr, svg: qrSvg } = require('../lib/qr.js');
const { createHash } = await import('node:crypto');
const adresse = 'otpauth://totp/Atlas:alice%40exemple.tg?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Atlas&algorithm=SHA1&digits=6&period=30';
const mq = qr(adresse);
assert.equal(mq.length, 41, 'version 6 pour une adresse otpauth courante'); assert.ok(mq.every(l => l.length === 41));
const repereQr = (x, y) => [0, 1, 2, 3, 4, 5, 6].every(d => mq[y][x + d] && mq[y + 6][x + d] && mq[y + d][x] && mq[y + d][x + 6]) && mq[y + 3][x + 3] && !mq[y + 1][x + 1];
assert.ok(repereQr(0, 0) && repereQr(34, 0) && repereQr(0, 34), 'trois repères de position');
assert.equal(createHash('sha256').update(mq.map(l => l.map(b => b ? 1 : 0).join('')).join('\n')).digest('hex'), '30b2c15746b217cd11cb2c04ca6cdf0ea533f73a323c233764471e1529c2e49b');
assert.equal(qr('Atlas').length, 21); assert.equal(qr('x'.repeat(250)).length, 57);
assert.throws(() => qr('x'.repeat(300)), /trop long/);
assert.match(qrSvg('Atlas'), /^<svg [^>]*viewBox="0 0 29 29"/);

// Globe de la planche d'accueil : tracés stables, nœuds cachés derrière la sphère
const { tracer } = require('../lib/globe.js');
const face = tracer(8, 22);
assert.equal(face.lignes.length, 33, '23 méridiens et 10 parallèles, hors équateur et méridien d’origine');
assert.equal(face.forts.length, 2); assert.equal(face.releve, 'Centre 22°N · 8°E');
assert.deepEqual(face.noeuds, [{ x: 443.5, y: 630.2, v: true }, { x: 300.9, y: 544.2, v: true }, { x: 468.7, y: 282.2, v: true }]);
assert.match(face.route, /^M443\.5 630\.2L/); assert.ok(face.lignes.every(d => /^(M[\d. -]+(L[\d. -]+)*)*$/.test(d)));
const dos = tracer(188, 22);
assert.ok(dos.noeuds.every(n => !n.v), 'les trois villes passent derrière'); assert.equal(dos.route, ''); assert.equal(dos.releve, 'Centre 22°N · 172°O');
assert.equal(tracer(0, -10).releve, 'Centre 10°S · 0°E');
const borne = tracer(8, 22).lignes.join('').match(/-?\d+(\.\d+)?/g).map(Number);
assert.ok(Math.min(...borne) >= 19.9 && Math.max(...borne) <= 980.1, 'tout reste dans le disque');

// Guide des agents : son exemple doit rester valide, sans erreur ni avertissement
const { readFileSync: lireFichier } = await import('node:fs');
for (const fichier of ['../docs/agents.md']) {
  const guideAgents = lireFichier(new URL(fichier, import.meta.url), 'utf8');
  const exempleAgent = JSON.parse(guideAgents.match(/```json\n([\s\S]*?)\n```/)[1]);
  const ra = controler(Object.assign({ nom: 'Exemple', titre: 'Exemple' }, exempleAgent, { slug: 'exemple' }), { corriger: false });
  assert.deepEqual(ra.erreurs, []); assert.deepEqual(ra.avertissements, []);
  assert.ok(exempleAgent.N.every(n => n.x % 8 === 0 && n.y % 8 === 0), 'l’exemple suit la grille de 8 px qu’il recommande');
}
assert.match(lireFichier(new URL('../agents/atlas/SKILL.md', import.meta.url), 'utf8'), /^---\nname: atlas\ndescription: .{40,}\n---\n/);

// Signe d'un projet : tiré de son nom, stable, sans tenir compte de la casse ni des espaces autour
const { vignette, pointDe } = require('../lib/globe.js');
const signe = vignette('Réseau du siège');
assert.equal(signe.coord, '17°S · 028°E'); assert.deepEqual(vignette(' réseau du SIÈGE ').point, signe.point);
assert.notEqual(vignette('Agence du nord').coord, signe.coord);
assert.match(signe.svg, /^<svg class="globe" viewBox="0 0 150 150" width="150" height="150" aria-hidden="true"/);
assert.ok((signe.svg.match(/class="grat"/g) || []).length >= 14); assert.ok(!vignette('x', { simple: true }).svg.includes('grat'));
for (const nom of ['', 'a', 'Projet', '日本', 'x'.repeat(200)]) { const p = pointDe(nom); assert.ok(p.lat >= -60 && p.lat <= 60 && p.lon >= -180 && p.lon < 180); }
// Aperçu d'import : colonnes comprises, colonnes non lues, lignes sans port, noms fusionnés
const ap = tableurVersProjet([{ nom: 'Flux', lignes: [
  ['Source', 'Destination', 'Port', 'Proto', 'Couleur'],
  ['Serveur Web', 'Base', '5432', 'TCP', 'bleu'],
  ['serveur web', 'Cache', '', 'TCP', ''],
  ['Client', 'Serveur Web', '443', 'TCP', ''],
] }], { nom: 'Aperçu' }).rapport;
assert.deepEqual(ap.colonnes, [{ titre: 'Source', role: 'Source' }, { titre: 'Destination', role: 'Destination' }, { titre: 'Port', role: 'Port' }, { titre: 'Proto', role: 'Protocole' }]);
assert.deepEqual(ap.ignorees, ['Couleur']);
assert.deepEqual(ap.sansPort, [3], 'numéro de ligne du tableur');
assert.deepEqual(ap.fusions, [['Serveur Web', 'serveur web']]);
assert.equal(ap.noeuds, 4); assert.equal(ap.couches >= 1, true);
assert.deepEqual(rapport.fusions, [], 'la matrice d’exemple n’a pas de doublon');
// Infrastructures : Docker Compose, Kubernetes, Nmap et Terraform ramenés aux mêmes feuilles
{
  const I = require('../lib/infra.js'), lire = f => readFileSync(join(ici, 'fixtures/infra-' + f), 'utf8');
  const liens = r => r.feuilles[0].lignes.slice(1).map(l => l.slice(1).join('|')), cartes = r => r.feuilles[1].lignes.slice(1).map(l => l[0] + ' [' + l[1] + '] @' + l[2]);
  // YAML : blocs, listes au même retrait que leur clé, tables en ligne, commentaires, plusieurs documents
  assert.deepEqual(I.lireYaml('a: 1 # c\nb:\n- x\n- {k: "v # non", l: [1, 2]}\nc:\n  d: |\n    texte\n    libre\n  e: \'f: g\'\n---\n- un\n- deux: 2\n  trois: 3\n'), [{ a: '1', b: ['x', { k: 'v # non', l: ['1', '2'] }], c: { d: 'texte\nlibre', e: 'f: g' } }, ['un', { deux: '2', trois: '3' }]]);
  assert.equal(Object.prototype.hasOwnProperty.call(I.lireYaml('__proto__: {x: 1}\na: b')[0], '__proto__'), false); assert.equal({}.x, undefined);
  assert.deepEqual(['a.yml', 'b.yaml', 's.xml', 's.gnmap', 'm.tf', 'e.tfstate', 'x.json', 'd.xml'].map((n, i) => I.detecter(n, [lire('compose.yml'), lire('k8s.yaml'), lire('scan.xml'), lire('scan.gnmap'), lire('main.tf'), lire('etat.tfstate'), '{"N":[]}', '<mxfile/>'][i])), ['compose', 'kubernetes', 'nmap', 'nmap', 'terraform', 'terraform', null, null]);
  const co = I.versFeuilles('compose', lire('compose.yml'));
  assert.deepEqual(liens(co), ['web|api|8000|dépend de', 'Extérieur|web|443, 8080|port publié', 'api|db|5432|dépend de', 'api|cache|6379|appelle']);
  assert.deepEqual(cartes(co), ['web [nginx:1.27] @Réseau front', 'api [construit sur place] @Réseau front', 'db [postgres:16] @Réseau back', 'cache [redis:7] @Réseau back', 'Extérieur [ports publiés] @Extérieur']);
  assert.ok(co.notes.some(n => /^5 services lus, 2 ports publiés/.test(n))); assert.ok(co.notes.some(n => /^1 service\(s\) sans lien/.test(n)));
  const ku = I.versFeuilles('kubernetes', lire('k8s.yaml'));
  assert.deepEqual(liens(ku), ['Extérieur|entree|443|entrée', 'entree|portail|80|route', 'portail|api|9000|appelle', 'api|base|5432|appelle']);
  assert.deepEqual(cartes(ku).sort(), ['Extérieur [hors de la grappe] @Extérieur', 'api [StatefulSet · api:2] @Espace boutique', 'base [Service · pg.exemple.tg] @Espace donnees', 'entree [Ingress · boutique.exemple.tg] @Espace boutique', 'portail [Deployment · portail:1.4] @Espace boutique']);
  const nx = I.versFeuilles('nmap', lire('scan.xml'));
  assert.deepEqual(liens(nx), ['Scanner|web.exemple.tg|22, 443|ssh https', 'Scanner|192.0.2.20|5432|postgresql']); assert.ok(nx.notes.some(n => /1 hôte sans port ouvert non repris/.test(n)));
  assert.deepEqual(liens(I.versFeuilles('nmap', lire('scan.gnmap'))), ['Scanner|web.exemple.tg|22, 443|ssh https']);
  const tf = I.versFeuilles('terraform', lire('main.tf'));
  assert.deepEqual(liens(tf), ['Sous-réseau privé|principal|—|dépend de', 'web · instance|Sous-réseau privé|—|dépend de', 'web · instance|base|—|dépend de', 'web · instance|web · security group|—|dépend de', 'web · security group|principal|—|dépend de', 'journal|web · instance|—|dépend de']);
  assert.deepEqual(cartes(tf).map(c => c.split('@')[1]).sort(), ['Calcul', 'Données', 'Modules', 'Réseau', 'Réseau', 'Réseau']);
  assert.deepEqual(liens(I.versFeuilles('terraform', lire('etat.tfstate'))), ['Serveur web|base|—|dépend de']);
  // Aucun secret ne passe : ni dans les feuilles, ni dans le projet
  for (const [fmt, f] of [['compose', 'compose.yml'], ['kubernetes', 'k8s.yaml'], ['terraform', 'main.tf'], ['terraform', 'etat.tfstate']]) {
    const r = I.versFeuilles(fmt, lire(f)), pr = tableurVersProjet(r.feuilles, { nom: 'Infra', dessin: I.FORMATS[fmt], notes: r.notes });
    assert.doesNotMatch(JSON.stringify([r, pr.projet]), /NE-PAS-REPRENDRE/, fmt + ' : aucune valeur secrète reprise'); assert.equal(pr.rapport.origine, I.FORMATS[fmt]); assert.ok(pr.projet.E.length >= 1);
  }
  const pc = tableurVersProjet(co.feuilles, { nom: 'Compose', dessin: 'Docker Compose', notes: co.notes });
  assert.equal(pc.projet.N.length, 5); assert.equal(pc.projet.E.length, 4); assert.deepEqual(Object.values(pc.projet.TIER).map(t => t.n).sort(), ['Extérieur', 'Réseau back', 'Réseau front']);
  assert.equal(pc.projet.N.find(n => n.l === 'db').s, 'postgres:16'); assert.match(pc.projet.D[pc.projet.N.find(n => n.l === 'db').id].role, /Image : postgres:16/);
  // Refus clairs
  assert.throws(() => I.versFeuilles('compose', 'volumes: {}'), /table « services »/); assert.throws(() => I.versFeuilles('kubernetes', 'a: b'), /« kind » et « metadata »/);
  assert.throws(() => I.versFeuilles('nmap', '<nmaprun></nmaprun>'), /Aucun hôte/); assert.throws(() => I.versFeuilles('terraform', 'variable "x" {}'), /Aucun bloc/);
  assert.throws(() => I.versFeuilles('terraform', '{ pas du json'), /JSON valide/); assert.throws(() => I.versFeuilles('ansible', 'x'), /Format inconnu/); assert.throws(() => I.versFeuilles('compose', ''), /vide/);
  assert.throws(() => I.versFeuilles('compose', 'services:\n  seul:\n    image: x\n'), /Aucun lien trouvé/);
}
// Dessins : draw.io et Mermaid ramenés à des feuilles, puis au même import
const { drawioVersFeuilles, mermaidVersFeuilles } = require('../lib/diagrammes.js');
const mm = mermaidVersFeuilles(readFileSync(join(ici, 'fixtures/dessin-exemple.mmd'), 'utf8'));
assert.deepEqual(mm.feuilles[0].lignes.slice(1).map(l => l.slice(1).join('|')), [
  'Clients|Pare-feu|443|', 'Pare-feu|Portail web|—|', 'Portail web|API REST|TCP 8443|', 'API REST|PostgreSQL|—|lecture et écriture', 'Administrateurs|Pare-feu|—|', 'Clients|Pare-feu|—|']);
assert.deepEqual(mm.feuilles[1].lignes.slice(1).map(l => l[0] + '@' + l[2]).sort(), ['API REST@Salle A', 'Administrateurs@Internet', 'Clients@Internet', 'Pare-feu@Salle A', 'Portail web@Salle A', 'PostgreSQL@Salle A']);
assert.ok(mm.notes.some(n => n.startsWith('1 forme sans lien')), 'la forme isolée est signalée');
const pm = tableurVersProjet(mm.feuilles, { nom: 'Dessin', dessin: 'Mermaid', notes: mm.notes });
assert.equal(pm.projet.N.length, 6); assert.equal(pm.projet.E.length, 5); assert.deepEqual(Object.values(pm.projet.TIER).map(t => t.n).sort(), ['Internet', 'Salle A']);
assert.equal(pm.rapport.origine, 'Mermaid'); assert.equal(pm.rapport.colonnes, null); assert.deepEqual(pm.rapport.sansPort, []);
assert.deepEqual(controler(JSON.parse(JSON.stringify(pm.projet)), { corriger: false }).erreurs, []);
assert.throws(() => mermaidVersFeuilles('sequenceDiagram\n A->>B: salut'), /organigrammes/);
assert.throws(() => mermaidVersFeuilles('flowchart TD\n A[Seule]'), /Aucun lien/);
assert.equal(mermaidVersFeuilles('# Titre\n```mermaid\ngraph TD; A-->B; B==>C\n```\nsuite').feuilles[0].lignes.length, 3, 'bloc Mermaid dans un fichier Markdown');
const dx = await drawioVersFeuilles(readFileSync(join(ici, 'fixtures/dessin-exemple.drawio'), 'utf8'));
assert.deepEqual(dx.feuilles[0].lignes.slice(1).map(l => l.slice(1).join('|')), ['Clients|Portail web|443|', 'Portail web|Base & cache|—|lecture']);
assert.deepEqual(dx.feuilles[1].lignes.slice(1).map(l => l[0] + '@' + l[2]), ['Clients@Composants', 'Portail web@Salle A', 'Base & cache@Salle A']);
assert.ok(dx.notes.some(n => n.includes('« Réseau »')) && dx.notes.some(n => n.includes('pas accroché')) && dx.notes.some(n => n.startsWith('1 forme sans lien')));
// Page compressée, comme draw.io l'enregistre par défaut
const { deflateRawSync } = require('node:zlib');
const page = '<mxGraphModel><root><mxCell id="0"/><mxCell id="x" value="A" vertex="1" parent="0"/><mxCell id="y" value="B" vertex="1" parent="0"/><mxCell id="z" edge="1" source="x" target="y" parent="0"/></root></mxGraphModel>';
const compresse = '<mxfile><diagram name="P">' + deflateRawSync(Buffer.from(encodeURIComponent(page))).toString('base64') + '</diagram></mxfile>';
assert.deepEqual((await drawioVersFeuilles(compresse)).feuilles[0].lignes[1].slice(1, 3), ['A', 'B']);
await assert.rejects(() => drawioVersFeuilles('<html></html>'), /draw\.io/);
// Export complet en classeur, puis retour par l'import : les points gardent leur état
const { feuilles: feuillesExport, pointsDe } = require('../lib/export.js');
const PX = JSON.parse(JSON.stringify(P)); PX.ecarts = ['Port de l’API à confirmer', { t: 'Sauvegarde hors site', clos: true }];
assert.deepEqual(controler(JSON.parse(JSON.stringify(PX)), { corriger: false }).erreurs, []);
assert.ok(controler(Object.assign(JSON.parse(JSON.stringify(PX)), { ecarts: [{ clos: true }] }), { corriger: false }).erreurs.some(e => e.includes('point ouvert')));
assert.deepEqual(pointsDe(PX), [{ t: 'Port de l’API à confirmer', clos: false }, { t: 'Sauvegarde hors site', clos: true }]);
const FX = feuillesExport(PX, { date: '2026-01-02', diffusion: 'INTERNE' });
assert.deepEqual(FX.map(f => f.nom), ['Projet', 'Flux', 'Cartes', 'Matrice', 'Simulations', 'Baies', 'Équipements', 'Zones détaillées', 'À vérifier']);
const feuille = n => FX.find(f => f.nom === n).lignes;
assert.equal(feuille('Flux').length, PX.E.length + 1); assert.equal(feuille('Cartes').length, PX.N.length + 1);
assert.deepEqual(feuille('À vérifier').slice(1), [['Port de l’API à confirmer', 'Ouvert'], ['Sauvegarde hors site', 'Clos']]);
assert.ok(feuille('Projet').some(l => l[0] === 'Points ouverts' && l[1] === 1) && feuille('Projet').some(l => l[0] === 'Mention de diffusion' && l[1] === 'INTERNE'));
assert.ok(feuille('Flux').slice(1).every(l => l[0] && l[1]), 'chaque flux a une source et une destination nommées');
const reluX = await lireXlsx(ecrireXlsx(FX));
assert.deepEqual(reluX.map(f => f.nom), FX.map(f => f.nom));
assert.deepEqual(reluX.find(f => f.nom === 'À vérifier').lignes[2], ['Sauvegarde hors site', 'Clos']);
// Le modèle, exporté en classeur puis réimporté, garde sa baie : positions, ports nommés, type et longueur des câbles
{ const FM = feuillesExport(M.projet), retour = tableurVersProjet(await lireXlsx(ecrireXlsx(FM)), { nom: 'Retour' }).projet;
  assert.deepEqual(FM.find(f => f.nom === 'Câblage').lignes[1], ['FW-EDGE', 'wan', 'SW-CORE', '1', 'Lien montant', 'Cuivre', '1 m']);
  assert.deepEqual(FM.find(f => f.nom === 'Baies').lignes[1], ['A', 'Baie A', 'Salle A', 42]);
  const places = P2 => Ph.baies(P2)[0].equipements.map(e => e.nom + '@U' + e.position + '/' + e.u);
  assert.deepEqual(places(retour), places(M.projet)); assert.deepEqual(Ph.cables(retour).map(c => c.pa + '>' + c.pb + ' ' + c.longueur), Ph.cables(M.projet).map(c => c.pa + '>' + c.pb + ' ' + c.longueur)); }
// Un port qui n'existe pas sur la façade : l'import garde le câble et le signale
{ const fmp = feuillesModele(); fmp.find(f => f.nom === 'Câblage').lignes[2][3] = 'eth9'; fmp.find(f => f.nom === 'Câblage').lignes[3][5] = 'Fibre';
  const r = tableurVersProjet(fmp, { nom: 'Ports' });
  assert.ok(r.rapport.notes.some(n => /le port « eth9 » n'existe pas sur SRV-FRONT/.test(n))); assert.equal(r.rapport.cables, 4);
  assert.equal(Ph.cables(r.projet)[2].type, 'fibre'); assert.deepEqual(controler(JSON.parse(JSON.stringify(r.projet)), { corriger: false }).erreurs, []); }
// Formats ouverts : CSV, Mermaid et draw.io. Les deux derniers se relisent par l'import.
const { versCsv, versMermaid, versDrawio } = require('../lib/export.js');
const csvFlux = versCsv(PX).replace(/^﻿/, '').trim().split('\r\n');
assert.equal(csvFlux[0], '"Source";"Destination";"Port(s)";"Protocole";"Catégorie";"Usage";"Statut"'); assert.equal(csvFlux.length, PX.E.length + 1);
const mmd = versMermaid(PX);
assert.match(mmd, /^%% .*\nflowchart TB\n/); assert.equal((mmd.match(/subgraph /g) || []).length, Object.keys(PX.TIER).length);
const rmm = mermaidVersFeuilles(mmd);
assert.equal(rmm.feuilles[0].lignes.length - 1, PX.E.length, 'Mermaid : chaque lien revient');
assert.equal(new Set(rmm.feuilles[1].lignes.slice(1).map(l => l[2])).size, new Set(PX.N.filter(n => PX.E.some(e => e.s === n.id || e.t === n.id)).map(n => n.t)).size, 'Mermaid : les couches reviennent');
const dio = versDrawio(PX);
assert.match(dio, /^<\?xml[^>]*>\n<mxfile host="Atlas">/); assert.equal((dio.match(/ edge="1"/g) || []).length, PX.E.length);
const rdx = await drawioVersFeuilles(dio);
assert.equal(rdx.feuilles[0].lignes.length - 1, PX.E.length, 'draw.io : chaque lien revient');
const piege = JSON.parse(JSON.stringify(PX)); piege.N[0].l = 'A & B <script> "x"'; piege.nom = 'Test "guillemets" & <balises>';
assert.ok(!/<script>/.test(versDrawio(piege)) && !/<script>/.test(versMermaid(piege)), 'les noms sont échappés dans les exports');
assert.equal((await drawioVersFeuilles(versDrawio(piege))).feuilles[0].lignes.length - 1, PX.E.length);
// Excalidraw : une forme par carte, une flèche par lien, chaque liaison désigne un élément présent.
const { versExcalidraw, versPptx } = require('../lib/export.js');
const exd = JSON.parse(versExcalidraw(PX)), exIds = new Set(exd.elements.map(e => e.id));
assert.equal(exd.type, 'excalidraw'); assert.equal(exIds.size, exd.elements.length, 'Excalidraw : identifiants uniques');
assert.equal(exd.elements.filter(e => e.type === 'rectangle' && /^carte/.test(e.id)).length, PX.N.length);
assert.equal(exd.elements.filter(e => e.type === 'arrow').length, PX.E.length);
assert.ok(exd.elements.every(e => (e.boundElements || []).every(b => exIds.has(b.id)) && (!e.containerId || exIds.has(e.containerId)) && (e.type !== 'arrow' || (exIds.has(e.startBinding.elementId) && exIds.has(e.endBinding.elementId)))), 'Excalidraw : liaisons cohérentes');
assert.equal(versExcalidraw(PX), versExcalidraw(PX), 'Excalidraw : même schéma, même fichier');
assert.ok(JSON.parse(versExcalidraw(piege)).elements.some(e => e.text && e.text.startsWith('A & B')) && !versExcalidraw(piege).includes('<script>'), 'Excalidraw : le nom est gardé, sans balise');
// PowerPoint : paquet complet, schéma en formes natives, connecteurs accrochés aux cartes, flux en tableau.
const ppt = versPptx(PX), part = n => (ppt.find(f => f[0] === n) || [])[1] || '';
for (const n of ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml', 'ppt/slides/slide1.xml', 'ppt/slides/slide2.xml']) assert.ok(part(n), 'PowerPoint : ' + n);
const d1 = part('ppt/slides/slide1.xml'), formes = new Set([...d1.matchAll(/<p:cNvPr id="(\d+)"/g)].map(m => m[1]));
assert.equal((d1.match(/<p:cxnSp>/g) || []).length, PX.E.filter(e => e.s !== e.t).length, 'PowerPoint : un connecteur par lien');
assert.ok([...d1.matchAll(/<a:(?:st|end)Cxn id="(\d+)"/g)].every(m => formes.has(m[1])), 'PowerPoint : chaque connecteur est accroché à une carte');
const nbDiapos = ppt.filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f[0])).length;
assert.equal((part('ppt/presentation.xml').match(/<p:sldId /g) || []).length, nbDiapos); assert.equal((part('[Content_Types].xml').match(/slide\+xml/g) || []).length, nbDiapos);
assert.match(part('ppt/slides/slide2.xml'), /<a:tbl>/); assert.ok(part('ppt/slides/slide2.xml').includes('<a:t>Source</a:t>'));
assert.ok(!versPptx(piege).some(f => f[1].includes('<script>')), 'PowerPoint : les noms sont échappés');
const { ecrireZip } = require('../lib/xlsx.js'), zip = ecrireZip(ppt);
assert.equal(zip[0], 0x50); assert.equal(zip[1], 0x4b); assert.ok(zip.length > 5000);
// Un dessin draw.io garde son ordre : ici, les couches du bas vers le haut et les cartes de droite à gauche
const cel = (id, nom, x, y, parent = '1') => `<mxCell id="${id}" value="${nom}" vertex="1" parent="${parent}"><mxGeometry x="${x}" y="${y}" width="100" height="40" as="geometry"/></mxCell>`;
const trait = (id, a, b) => `<mxCell id="${id}" edge="1" parent="1" source="${a}" target="${b}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
const dessin = `<mxfile><diagram name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
${cel('haut', 'Zone haute', 0, 0)}${cel('bas', 'Zone basse', 0, 400)}
${cel('a', 'Alpha', 300, 30, 'bas')}${cel('b', 'Bravo', 40, 30, 'bas')}${cel('c', 'Charlie', 40, 30, 'haut')}
${trait('e1', 'a', 'b')}${trait('e2', 'b', 'c')}</root></mxGraphModel></diagram></mxfile>`;
const lp = await drawioVersFeuilles(dessin);
assert.deepEqual(lp.positions, { Alpha: { x: 350, y: 450 }, Bravo: { x: 90, y: 450 }, Charlie: { x: 90, y: 50 } }, 'centre absolu : la position dans le conteneur s’ajoute à celle du conteneur');
assert.ok(lp.notes.some(n => n.includes('dans leur ordre')));
const pp = tableurVersProjet(lp.feuilles, { nom: 'Ordre', dessin: 'draw.io', notes: lp.notes, positions: lp.positions }).projet;
assert.deepEqual(Object.values(pp.TIER).map(t => t.n), ['Zone haute', 'Zone basse'], 'couches dans l’ordre du dessin, de haut en bas');
const xDe = nom => pp.N.find(n => n.l === nom).x;
assert.ok(xDe('Bravo') < xDe('Alpha'), 'cartes d’une couche dans l’ordre du dessin, de gauche à droite');
const sansOrdre = tableurVersProjet(lp.feuilles, { nom: 'Ordre', dessin: 'draw.io' }).projet;
assert.deepEqual(Object.values(sansOrdre.TIER).map(t => t.n), ['Zone basse', 'Zone haute'], 'sans les positions, c’est l’ordre de lecture du fichier');
// Zones détaillées : leurs flux sont dans le classeur
assert.ok(Object.keys(PX.zooms || {}).length > 0); const zd = feuillesExport(PX).find(f => f.nom === 'Zones détaillées');
assert.ok(zd && zd.lignes.length > 1 && zd.lignes[0][0] === 'Zone');
// Le modèle d'import comprend la colonne « État » de la feuille « À vérifier »
const fmEtat = feuillesModele(); fmEtat.find(f => f.nom === 'À vérifier').lignes = [['Point', 'État', 'Flux'], ['Encore ouvert', 'Ouvert', 'D02'], ['Déjà réglé', 'Clos', '']];
assert.deepEqual(tableurVersProjet(fmEtat, { nom: 'États' }).projet.ecarts, ['Encore ouvert', { t: 'Déjà réglé', clos: true }]);
console.log('import : OK');
