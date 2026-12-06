// Test de bout en bout avec le serveur : premier compte, import, zoom, lien de partage public, historique, suppression.
// Usage : DATABASE_URL_TEST=postgres://… node tests/serveur.e2e.mjs   (la base est vidée)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import postgres from 'postgres';
import { totp } from '../serveur/securite.mjs';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.DATABASE_URL_TEST;
if (!base) throw new Error('DATABASE_URL_TEST manquant (base réservée aux tests : elle est vidée).');
const port = 8799, url = `http://127.0.0.1:${port}`;

const sql = postgres(base, { onnotice: () => {} });
await sql.unsafe('drop schema public cascade; create schema public;');
await sql.end();

// Faux serveur SMTP : garde les messages au lieu de les envoyer. Chaque message : { a, texte }.
const { createServer } = await import('node:net');
const courriels = [];
const smtp = createServer(prise => {
  let donnees = false, tampon = '', a = '', lignes = [];
  prise.write('220 faux ESMTP\r\n');
  prise.on('data', d => { tampon += d.toString(); let i;
    while ((i = tampon.indexOf('\r\n')) >= 0) { const l = tampon.slice(0, i); tampon = tampon.slice(i + 2);
      if (donnees) { if (l === '.') { donnees = false; const brut = lignes.join('\n'); courriels.push({ a, texte: Buffer.from(brut.split('\n\n')[1].replace(/\n/g, ''), 'base64').toString() }); lignes = []; prise.write('250 OK\r\n'); } else lignes.push(l); continue; }
      if (/^RCPT TO:<(.+)>/.test(l)) a = /^RCPT TO:<(.+)>/.exec(l)[1];
      if (/^AUTH/.test(l)) prise.write('235 OK\r\n'); else if (/^DATA/.test(l)) { donnees = true; prise.write('354 Envoyez\r\n'); } else if (/^QUIT/.test(l)) prise.end('221 Au revoir\r\n'); else prise.write('250 OK\r\n'); } });
  prise.on('error', () => {});
});
// Faux fournisseur de modèle, compatible OpenAI : au premier appel il demande un outil, au second il conclut.
const { createServer: serveurHttp } = await import('node:http');
const demandesModele = [];
const fauxModele = serveurHttp((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => {
  const j = JSON.parse(b || '{}'); demandesModele.push({ chemin: req.url, autorisation: req.headers.authorization, corps: j });
  const dernier = j.messages[j.messages.length - 1];
  const message = Array.isArray(dernier.content) ? { role: 'assistant', content: 'Image reçue : je lis le schéma.' } : dernier.role === 'tool' ? { role: 'assistant', content: 'Le projet « Paie » est créé. Vous pouvez l’ouvrir : ' + JSON.parse(dernier.content).lien }
    : { role: 'assistant', content: 'Je crée le projet.', tool_calls: [{ id: 'appel_1', type: 'function', function: { name: 'creer_projet', arguments: JSON.stringify({ nom: 'Paie', description: 'Créé par l’assistant.' }) } }] };
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ finish_reason: message.tool_calls ? 'tool_calls' : 'stop', message }] })); }); });
const portModele = await new Promise(f => fauxModele.listen(0, '127.0.0.1', () => f(fauxModele.address().port)));
const portSmtp = await new Promise(f => smtp.listen(0, '127.0.0.1', () => f(smtp.address().port)));
const courrielPour = async (adresse, motif) => { for (let i = 0; i < 50; i++) { const m = courriels.find(x => x.a === adresse && motif.test(x.texte)); if (m) { courriels.splice(courriels.indexOf(m), 1); return m.texte; } await new Promise(f => setTimeout(f, 100)); } throw new Error('courriel attendu pour ' + adresse); };
const serveur = spawn(process.execPath, ['serveur/index.mjs'], { cwd: racine, env: { ...process.env, DATABASE_URL: base, PORT: String(port), ATLAS_ORIGINE: url, ATLAS_COOKIE_SECURE: '0', ATLAS_INSCRIPTION: 'ouverte', ATLAS_SMTP_HOTE: '127.0.0.1', ATLAS_SMTP_PORT: String(portSmtp), ATLAS_SMTP_TLS: '0', ATLAS_SMTP_UTILISATEUR: 'atlas@exemple.tg', ATLAS_SMTP_MOT_DE_PASSE: 'mot-de-passe-de-test', ATLAS_SUPPORT_WHATSAPP: '+228 90 00 00 00', ATLAS_ASSISTANT_CLE_API: 'cle-de-test-du-modele', ATLAS_ASSISTANT_ADRESSE: 'http://127.0.0.1:' + portModele + '/v1' }, stdio: ['ignore', 'inherit', 'inherit'] });
let echecs = 0;
const verifier = (cond, msg) => { if (!cond) { echecs++; console.error('  ✗ ' + msg); } else console.log('  ✓ ' + msg); };
const navigateur = await chromium.launch();
try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(url + '/sante')).ok) break; } catch (x) {} await new Promise(f => setTimeout(f, 200)); }
  // La politique de contenu, appliquée pour de vrai : la page se charge sans aucun refus.
  // Les autres contextes la contournent, car waitForFunction de Playwright évalue du code dans la page.
  { const strict = await navigateur.newContext({ viewport: { width: 1400, height: 1000 } }), p = await strict.newPage(), refus = [];
    p.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) refus.push(m.text()); });
    p.on('pageerror', e => refus.push(e.message));
    const r = await p.goto(url + '/');
    verifier(/default-src 'self'/.test(r.headers()['content-security-policy'] || ''), 'politique de contenu : envoyée avec la page');
    await p.waitForSelector('#aecran h1'); await p.waitForLoadState('networkidle');
    verifier(refus.length === 0, 'politique de contenu : la page se charge sans refus' + (refus.length ? ' (' + refus.join(' | ') + ')' : ''));
    await strict.close(); }
  const contexte = await navigateur.newContext({ viewport: { width: 1400, height: 1000 }, bypassCSP: true });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  // Un refus de la politique de contenu (script, style, image venus d'ailleurs) compte comme une erreur.
  page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) erreurs.push('CSP : ' + m.text()); });
  page.on('dialog', d => d.accept());

  await page.goto(url);
  await page.waitForSelector('#aecran h1');
  verifier((await page.textContent('#aecran h1')) === 'Créez le compte administrateur', 'première visite : création du compte administrateur');
  verifier(await page.evaluate(() => { const l = document.getElementById('lienDepotCx'); return !!l && l.href === 'https://github.com/hi3ris/atlas-si' && l.target === '_blank' && /noopener/.test(l.rel) && l.textContent.includes('Code source sur GitHub'); }), 'code source : lien vers le dépôt GitHub sur l’écran de connexion');
  const logos = await page.evaluate(async () => ({ favicon: (await fetch('/assets/favicon.svg')).headers.get('content-type'), icone: (await fetch('/assets/atlas-icone-180.png')).status, barre: !!document.querySelector('#aecran .auth-marque img') && document.querySelector('#aecran .auth-aside').getAttribute('aria-hidden') === 'true' && document.querySelectorAll('#aecran .auth-aside svg.globe path.grat').length === 33 && !document.getElementById('abarre'), docs: (await fetch('/docs/refonte-ui/HANDOVER.md')).status }));
  verifier(/svg/.test(logos.favicon) && logos.icone === 200 && logos.barre && logos.docs === 404, 'logo : favicon et icônes servis ; connexion en deux volets, panneau de marque décoratif avec son globe ; la documentation n’est pas servie');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/connexion.png' });
  const planche = await page.evaluate(() => ({ etiquette: document.querySelector('#aecran .tag.acc')?.textContent, pied: document.getElementById('cx-version').textContent, releve: document.querySelector('#aecran .auth-pied .coord').textContent, accroche: document.getElementById('cx-accroche').textContent, apercu: document.querySelectorAll('#aecran .mock .mock-card').length, atouts: document.querySelectorAll('#aecran .feat').length, titre: document.querySelector('#aecran h1').textContent, bascule: !!document.getElementById('btnBasculeCompte'), aide: document.getElementById('cx-motDePasse').getAttribute('aria-describedby'), debord: document.documentElement.scrollWidth > innerWidth }));
  verifier(planche.etiquette === 'Premier lancement' && planche.titre === 'Créez le compte administrateur' && /^Atlas 0\.1 · logiciel libre \(AGPL-3\.0\)$/.test(planche.pied) && /^Centre 22°N · \d+°[EO]$/.test(planche.releve) && !planche.bascule && planche.aide === 'cx-motDePasse-aide' && !planche.debord, 'connexion : premier lancement, pied de page, relevé du globe');
  verifier((await page.textContent('#aecran .auth-pied .asigne')) === 'Conçu par hibris · ramses.dagban.tg · Code source sur GitHub', 'connexion : la signature est dans le pied de page, avec le code source');
  verifier(planche.accroche === 'Votre SI, cartographié.' && planche.apercu === 6 && planche.atouts === 3, 'connexion : panneau de marque avec accroche, aperçu du produit et trois atouts');
  // Adaptatif : sous 860 px, le panneau disparaît et le formulaire prend toute la largeur
  await page.setViewportSize({ width: 800, height: 900 });
  const etroit = await page.evaluate(() => ({ panneau: getComputedStyle(document.querySelector('#aecran .auth-aside')).display, largeur: document.querySelector('#aecran .auth-form').getBoundingClientRect().width, debord: document.documentElement.scrollWidth > innerWidth }));
  verifier(etroit.panneau === 'none' && etroit.largeur > 780 && !etroit.debord, 'connexion : sous 860 px, le panneau de marque disparaît');
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.fill('input[name=motDePasse]', 'secret-visible');
  await page.click('#aecran .pw-toggle');
  verifier((await page.getAttribute('#cx-motDePasse', 'type')) === 'text' && (await page.textContent('#aecran .pw-toggle')) === 'Masquer' && (await page.getAttribute('#aecran .pw-toggle', 'aria-pressed')) === 'true', 'planche : « Afficher » montre le mot de passe');
  await page.click('#aecran .pw-toggle');
  verifier((await page.getAttribute('#cx-motDePasse', 'type')) === 'password', 'planche : « Masquer » le cache de nouveau');
  await page.fill('input[name=nom]', 'Alice'); await page.fill('input[name=email]', 'alice@exemple.tg'); await page.fill('input[name=motDePasse]', 'un-mot-de-passe-long');
  await page.click('#aecran button[type=submit]');
  // Double authentification obligatoire : configuration à la première connexion
  await page.waitForSelector('#cleA2f');
  const secretA2f = await page.getAttribute('#cleA2f', 'data-secret');
  const qr = await page.evaluate(() => ({ modules: document.querySelector('#qrA2f svg path')?.getAttribute('d').length > 500, titre: document.querySelector('#aecran h1').textContent }));
  verifier(/^[A-Z2-7]{32}$/.test(secretA2f) && qr.modules && qr.titre === 'Protégez votre compte', 'double authentification : code QR et clé affichés à la première connexion');
  verifier((await page.evaluate(async () => (await fetch('/api/projets')).status)) === 403, 'double authentification : rien n’est accessible avant le second facteur');
  await page.fill('#champCodeA2f', '000000'); await page.click('#aecran button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#aecran .alert.dng')?.textContent.includes('Code incorrect'));
  await page.fill('#champCodeA2f', totp(secretA2f)); await page.click('#aecran button[type=submit]');
  await page.waitForSelector('#codesSecours li');
  const codesSecours = await page.$$eval('#codesSecours li', l => l.map(x => x.textContent));
  verifier(codesSecours.length === 10 && (await page.isDisabled('#btnSuiteA2f')), 'double authentification : dix codes de secours, à confirmer avant de continuer');
  await page.check('#cocheCodes'); await page.click('#btnSuiteA2f');
  await page.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Mes projets');
  verifier(!/null|undefined/.test(await page.textContent('#aecran')) && !(await page.$('#abarre')) && (await page.textContent('#pj-vide')) === 'Créez votre premier projet' && (await page.textContent('#aecran .pj-tuile.pri .reco')) === 'Recommandé', 'connecté : aucun projet, « Créez votre premier projet », import recommandé, sans texte parasite');

  // Premier usage : la démonstration crée un projet fictif, puis trois repères guident le premier schéma
  verifier((await page.textContent('#aecran .pj-vide')).includes('Rien ne part ailleurs') && (await page.isVisible('#btnDemo')) && (await page.isVisible('#btnModeleProjets')), 'premier usage : importer, modèle ou démonstration');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/premier-usage.png' });
  await page.click('#btnDemo');
  await page.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length > 5);
  await page.waitForSelector('#repere');
  const repere1 = await page.evaluate(() => ({ t: document.querySelector('#repere small').textContent, h: document.querySelector('#repere h2').textContent, focus: document.activeElement.id, role: document.getElementById('repere').getAttribute('role') }));
  verifier(repere1.t === 'Repère 1 sur 3' && repere1.h === 'Cliquez une carte pour lire sa fiche' && repere1.focus === 'btnRepereSuivant' && repere1.role === 'dialog', 'repères : le premier désigne une carte, le focus est sur « Suivant »');
  verifier((await page.textContent('#rienSelectionne')).includes('Rien de sélectionné'), 'état vide : l’Inspecteur dit quoi faire quand rien n’est sélectionné');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/repere.png' });
  await page.click('#btnRepereSuivant'); await page.click('#btnRepereSuivant');
  verifier((await page.textContent('#btnRepereSuivant')) === 'Terminer' && (await page.textContent('#repere h2')).includes('Modifier'), 'repères : le troisième désigne « Modifier »');
  await page.click('#btnRepereSuivant');
  verifier(!(await page.$('#repere')) && !(await page.$('.repere-anneau')) && (await page.evaluate(() => localStorage.getItem('atlas.reperes'))) === 'vus', 'repères : terminés, ils ne reviendront pas');
  // Recherche sans résultat
  await page.fill('#q', 'zzzintrouvable');
  await page.waitForSelector('#btnEffacerRecherche');
  verifier((await page.textContent('#sres')).includes('Aucun résultat pour « zzzintrouvable »'), 'état vide : la recherche nomme ce qui a été cherché');
  await page.dispatchEvent('#btnEffacerRecherche', 'mousedown');
  verifier((await page.inputValue('#q')) === '' && (await page.isHidden('#sres')), 'état vide : « Effacer la recherche » vide le champ');
  const demoSupprimee = await page.evaluate(async () => { const l = await (await fetch('/api/projets')).json(); const d = l.projets.find(p => p.nom === 'Démonstration'); return d ? (await fetch('/api/projets/' + d.id, { method: 'DELETE' })).status : 0; });
  verifier(demoSupprimee === 204, 'démonstration : projet créé dans le compte, supprimable');
  await page.goto(url + '/#projets');
  await page.waitForSelector('#btnDemo');

  // Import d'un dépôt de code : le dossier choisi est lu dans le navigateur, sans rien envoyer avant la confirmation
  const dossierDepot = join(mkdtempSync(join(tmpdir(), 'atlas-')), 'boutique');
  for (const [chemin, texte] of [['package.json', '{"name":"boutique"}'], ['src/api/index.js', "import { lire } from '../db/client.js';"], ['src/db/client.js', "import pg from 'pg';"], ['node_modules/pg/index.js', 'module.exports = {};']]) {
    mkdirSync(join(dossierDepot, dirname(chemin)), { recursive: true }); writeFileSync(join(dossierDepot, chemin), texte);
  }
  await page.setInputFiles('#aecran input[webkitdirectory]', dossierDepot);
  await page.waitForSelector('#dlgApercu #btnCreerImport');
  const apDepot = await page.evaluate(() => ({ fichier: document.getElementById('ap-fichier').textContent, compte: [...document.querySelectorAll('#ap-compte li')].map(li => li.textContent), nom: document.getElementById('ap-nom').value }));
  verifier(apDepot.fichier === 'boutique' && apDepot.compte[0] === '2flux' && apDepot.compte[1] === '3cartes' && apDepot.nom === 'boutique', 'import d’un dépôt : dossiers, imports et base reconnue, sans les dépendances');
  await page.click('#dlgApercu .tete button');
  verifier((await page.evaluate(() => fetch('/api/projets').then(r => r.json()).then(l => l.projets.length))) === 0, 'import d’un dépôt : fermer l’aperçu ne crée rien');

  // Import : Atlas montre ce qu'il a compris avant de créer le projet
  await page.setInputFiles('#aecran input[type=file]', join(racine, 'tests/fixtures/matrice-exemple.xlsx'));
  await page.waitForSelector('#dlgApercu #btnCreerImport');
  const apImport = await page.evaluate(() => ({ fichier: document.getElementById('ap-fichier').textContent, compte: [...document.querySelectorAll('#ap-compte li')].map(li => li.textContent), colonnes: document.getElementById('ap-colonnes').textContent, nom: document.getElementById('ap-nom').value, focus: document.activeElement.id }));
  verifier(apImport.fichier === 'matrice-exemple.xlsx' && apImport.compte[0] === '11flux' && apImport.compte[1] === '9cartes' && /couche/.test(apImport.compte[2]) && /à vérifier$/.test(apImport.compte[3]) && apImport.colonnes.includes('Port') && apImport.nom === 'matrice exemple' && apImport.focus === 'btnCreerImport', 'aperçu d’import : fichier, compteurs, colonnes reconnues, nom proposé');
  verifier((await page.evaluate(() => fetch('/api/projets').then(r => r.json()).then(l => l.projets.length))) === 0, 'aperçu d’import : rien n’est créé avant la confirmation');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/apercu-import.png' });
  await page.click('#btnCreerImport');
  await page.waitForFunction(() => window.__arch && document.querySelector('#loaderr.info'));
  verifier(!(await page.$('#repere')), 'repères : pas de second passage');
  const vue = await page.evaluate(() => ({ noeuds: document.querySelectorAll('#svg .node').length, hash: location.hash, barre: document.getElementById('appbar').textContent, info: document.getElementById('loaderr').textContent, importer: !document.getElementById('btnImport').hidden, suppr: !document.getElementById('btnSuppr').hidden, local: localStorage.getItem('atlas.projets.v1') }));
  verifier(vue.noeuds === 9 && /^#[0-9a-f-]{36}/.test(vue.hash), 'import : le diagramme est enregistré sur le serveur et affiché');
  verifier(vue.barre.includes('matrice exemple') && vue.barre.includes('Propriétaire') && vue.barre.includes('Alice'), 'barre : projet, rôle et utilisateur');
  verifier(vue.info.includes('enregistré dans le projet') && vue.local === null, 'rien n’est gardé dans le navigateur');
  verifier(vue.importer && vue.suppr, 'un propriétaire peut importer et supprimer');
  await page.click('#menuCompte > summary');
  verifier(await page.isVisible('#menuCompte button:has-text("Déconnexion")') && !(await page.isVisible('#btnImport')), 'le menu du compte s’ouvre ; les actions rares sont rangées dans le menu ⋯');
  await page.keyboard.press('Escape');
  await page.click('#menuPlus > summary');
  verifier(await page.isVisible('#btnImport') && await page.isVisible('#btnModele'), 'menu ⋯ : importer, modèle');
  await page.keyboard.press('Escape');
  await page.click('#menuExport > summary');
  verifier(await page.isVisible('#btnPng') && await page.isVisible('#btnPrint') && !(await page.isVisible('#btnImport')), 'menu Exporter : schéma, données, impression ; le menu ⋯ est refermé');
  await page.keyboard.press('Escape');
  await page.click('#menuPlus > summary');
  await page.keyboard.press('Escape');
  verifier(!(await page.isVisible('#btnImport')), 'Échap referme le menu');
  // Menus au clavier : Entrée ouvre et place le focus, flèches, Fin, Échap rend le focus au bouton
  const actif = () => page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName));
  await page.focus('#menuPlus > summary'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'btnImport');
  await page.keyboard.press('ArrowDown'); const deuxieme = await actif();
  await page.keyboard.press('End'); const dernier = await actif();
  await page.keyboard.press('ArrowDown'); const boucle = await actif();
  await page.keyboard.press('Escape');
  verifier(deuxieme === 'btnImportDepot' && dernier === 'btnSuppr' && boucle === 'btnImport' && (await actif()) === 'SUMMARY' && !(await page.isVisible('#btnImport')), 'menu au clavier : Entrée, flèches, Fin, retour au début, Échap rend le focus');
  await page.click('#menuPlus > summary'); await page.click('#btnHistorique');
  await page.waitForSelector('.adlg .aligne');
  verifier((await page.textContent('.adlg .corps')).includes('Version 1'), 'menu ⋯ : historique des versions');
  await page.click('.adlg .tete button');
  await page.keyboard.press('Control+k');
  verifier((await actif()) === 'q', 'Ctrl K place le curseur dans la recherche');
  await page.keyboard.press('Escape');
  // Échap remonte d'un niveau : la sélection d'abord, puis la zone
  await page.click('#svg .node[data-id="Z_WEB"] rect.box');
  await page.waitForFunction(() => window.__arch.ST.sel === 'Z_WEB');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__arch.ST.sel);
  await page.click('#svg .node[data-id="Z_APP"] .nzoom');
  await page.waitForFunction(() => window.__arch && window.__arch.P._zone === 'Z_APP' && document.querySelector('#svg .node'));
  const fil = await page.evaluate(() => ({ zone: document.getElementById('nomZone').textContent, lien: document.getElementById('filRetour').textContent, selecteur: document.getElementById('projSel').hidden }));
  verifier(fil.zone === 'Z-APP' && fil.lien === 'matrice exemple' && fil.selecteur, 'fil d’Ariane dans une zone : diagramme › zone');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__arch && !window.__arch.P._parent && document.querySelectorAll('#svg .node').length === 9);
  verifier(true, 'Échap : sélection retirée, puis sortie de la zone');
  const diagId = vue.hash.slice(1).split('/')[0];

  await page.dblclick('#svg .node[data-id="Z_APP"]');
  await page.waitForFunction(() => window.__arch && window.__arch.P._zone === 'Z_APP' && [...document.querySelectorAll('#svg .node .nl')].some(t => t.textContent === 'Moteur de règles'));
  verifier(true, 'zoom dans une zone');
  await page.click('#filRetour');
  await page.waitForFunction(() => window.__arch && !window.__arch.P._parent && document.querySelectorAll('#svg .node').length === 9);

  // ----- Modification directe sur le schéma, sans passer par le bouton « Modifier » -----
  // Édition sur place : un champ de l'Inspecteur s'enregistre dès qu'il change, sans bouton « Appliquer ».
  const saisir = async (sel, valeur) => { await page.fill(sel, valeur); await page.locator(sel).evaluate(e => e.dispatchEvent(new Event('change', { bubbles: true }))); await page.waitForTimeout(80); };
const centre = sel => page.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  const tirer = async (de, vers) => { await page.mouse.move(de.x, de.y); await page.mouse.down(); await page.mouse.move((de.x + vers.x) / 2, (de.y + vers.y) / 2, { steps: 4 }); await page.mouse.move(vers.x, vers.y, { steps: 4 }); await page.mouse.up(); };
  await page.click('#svg .node[data-id="Z_APP"] .nzoom');
  await page.waitForFunction(() => window.__arch && window.__arch.P._zone === 'Z_APP' && document.querySelector('#svg .node'));
  await page.click('#filRetour');
  await page.waitForFunction(() => window.__arch && !window.__arch.P._parent && document.querySelectorAll('#svg .node').length === 9);
  verifier(true, 'la loupe d’une carte est un bouton : un clic ouvre son intérieur');
  verifier(!(await page.$('#btnEnregistrer')) && !(await page.$('.poignee')), 'avant tout geste : pas de mode modification, pas de poignées');
  const labo = await centre('#svg .node[data-id="Z_LABO"] rect.box');
  await tirer(labo, { x: labo.x + 60, y: labo.y + 20 });
  await page.waitForSelector('#btnEnregistrer');
  verifier((await page.textContent('#etatEdition')) === 'Brouillon · 1 modification' && (await centre('#svg .node[data-id="Z_LABO"] rect.box')).x > labo.x + 20 && !!(await page.$('.poignee-lien')), 'glisser une carte ouvre le mode modification tout seul');
  const aretes = () => page.evaluate(() => document.querySelectorAll('#svg path.edge').length);
  const n0 = await aretes();
  await tirer(await centre('#svg .poignee-lien[data-id="EXT_PAT"] circle'), await centre('#svg .node[data-id="Z_DATA"] rect.box'));
  await page.waitForSelector('#formFlux');
  verifier((await aretes()) === n0 + 1 && (await page.evaluate(() => window.__arch.ST.selE)) === 'EXT_PAT>Z_DATA', 'tirer la flèche d’une carte vers une autre crée un lien et ouvre son formulaire');
  const milieu = await centre('#svg .poignee.milieu[data-k="EXT_PAT>Z_DATA"]');
  await tirer(milieu, { x: milieu.x + 70, y: milieu.y + 10 });
  await page.waitForFunction(() => (window.__arch.P.E.find(e => e.s === 'EXT_PAT' && e.t === 'Z_DATA') || {}).via);
  verifier((await page.evaluate(() => window.__arch.P.E.find(e => e.s === 'EXT_PAT' && e.t === 'Z_DATA').via.length)) === 1, 'glisser le rond d’un trait le plie');
  await page.dblclick('#svg .poignee[data-k="EXT_PAT>Z_DATA"]:not(.milieu)');
  await page.waitForFunction(() => !window.__arch.P.E.find(e => e.s === 'EXT_PAT' && e.t === 'Z_DATA').via);
  const boiteSvg = await page.evaluate(() => { const r = document.getElementById('svg').getBoundingClientRect(); return { x: r.right - 60, y: r.top + 60 }; });
  await page.mouse.dblclick(boiteSvg.x, boiteSvg.y);
  await page.waitForSelector('#formNoeud');
  verifier((await page.evaluate(() => document.querySelectorAll('#svg .node').length)) === 10, 'double-clic dans le vide : un composant est ajouté à cet endroit');
  await page.click('#btnQuitterEdition');
  await page.click('#finAbandonner');
  await page.waitForFunction(() => document.getElementById('btnModifier') && document.querySelectorAll('#svg .node').length === 9);

  // ----- Éditeur -----
  const compte = () => page.evaluate(() => ({ n: document.querySelectorAll('#svg .node').length, e: document.querySelectorAll('#svg path.edge').length, etat: document.getElementById('etatEdition')?.textContent || '' }));
  await page.click('#btnModifier');
  await page.waitForSelector('#btnAjoutNoeud');
  // Outil Carte : un clic sur le schéma pose la carte à cet endroit
  await page.click('#btnAjoutNoeud');
  const vide = await page.evaluate(() => { const r = document.getElementById('svg').getBoundingClientRect(); return { x: r.right - 60, y: r.top + 60 }; });
  await page.mouse.click(vide.x, vide.y);
  await page.waitForSelector('#formNoeud');
  verifier((await compte()).n === 10 && (await page.getAttribute('#btnOutilSelection', 'aria-pressed')) === 'true', 'éditeur : composant posé avec l’outil Carte, retour à la sélection');
  await saisir('#formNoeud input[name=l]', 'Pare-feu test'); await saisir('#formNoeud textarea[name=role]', 'Filtre <b>tout</b>');
  await page.waitForFunction(() => [...document.querySelectorAll('#svg .node .nl')].some(t => t.textContent === 'Pare-feu test'));
  verifier((await page.textContent('#panel')).includes('Filtre <b>tout</b>') && !(await page.$('#panel .ptxt b')), 'éditeur : nom et fiche modifiés, le texte saisi reste du texte');
  await page.selectOption('#formLien select[name=autre]', 'Z_WEB'); await page.fill('#formLien input[name=p]', '8443'); await page.fill('#formLien input[name=r]', 'filtrage');
  await page.click('#btnAjoutLien');
  await page.waitForSelector('#formFlux');
  verifier((await compte()).e === 12, 'éditeur : lien créé, formulaire du lien ouvert');
  // Inspecteur : plus de bouton « Appliquer », statut segmenté, sections repliables avec résumé
  const brouillonAvant = await page.textContent('#etatEdition');
  verifier(!(await page.$('[id^=btnAppliquer]')) && (await page.$$('#formFlux .eseg input[type=radio]')).length === 8 && (await page.$$('#formFlux details.esec')).length === 4, 'inspecteur : aucun bouton « Appliquer », statut en choix segmenté, quatre sections');
  // Le formulaire est plus long que le panneau : le clic passe par le DOM, pas par des coordonnées.
  await page.evaluate(() => document.querySelector('#formFlux input[name=statut][value="a-confirmer"]').click());
  await page.waitForFunction(() => window.__arch.P.E.find(e => e.s === 'N1' && e.t === 'Z_WEB')?.statut === 'a-confirmer');
  verifier((await page.textContent('#etatEdition')) !== brouillonAvant && (await page.isChecked('#formFlux input[name=statut][value="a-confirmer"]')) && !!(await page.$('#svg .estat')), 'inspecteur : choisir un statut l’enregistre aussitôt dans le brouillon');
  await page.click('#formFlux details[data-sec="lien.statut"] > summary');
  verifier((await page.textContent('#formFlux details[data-sec="lien.statut"] .resume')) === 'à confirmer' && !(await page.evaluate(() => document.querySelector('#formFlux details[data-sec="lien.statut"]').open)), 'inspecteur : une section fermée affiche son résumé');
  await saisir('#formFlux input[name=p]', '9443');
  await page.waitForFunction(() => window.__arch.P.E.find(e => e.s === 'N1' && e.t === 'Z_WEB')?.p === '9443');
  verifier(!(await page.evaluate(() => document.querySelector('#formFlux details[data-sec="lien.statut"]').open)) && (await page.evaluate(() => document.activeElement?.name)) === 'p', 'inspecteur : après un redessin, la section reste fermée et le focus reste sur le champ');
  await page.click('#formFlux details[data-sec="lien.statut"] > summary');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  await page.waitForFunction(b => document.getElementById('etatEdition').textContent === b, brouillonAvant);
  verifier(!(await page.evaluate(() => window.__arch.P.E.find(e => e.s === 'N1' && e.t === 'Z_WEB').statut)), 'inspecteur : Ctrl Z annule une saisie sur place');
  // Revue périodique : marquer le flux comme revu aujourd'hui, puis annuler
  await page.evaluate(() => document.getElementById('btnRevuAujourdhui').click());
  await page.waitForFunction(() => window.__arch.P.E.find(e => e.s === 'N1' && e.t === 'Z_WEB')?.revu === new Date().toISOString().slice(0, 10));
  verifier(/^revu le \d\d\/\d\d\/\d{4}$/.test(await page.textContent('#formFlux details[data-sec="lien.revue"] .resume')) && !!(await page.$('#btnRevuEffacer')), 'revue : « Marquer comme revu » date le flux');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+z');
  await page.waitForFunction(b => document.getElementById('etatEdition').textContent === b, brouillonAvant);
  verifier(!(await page.evaluate(() => window.__arch.P.E.find(e => e.s === 'N1' && e.t === 'Z_WEB').revu)) && !(await page.$('#btnRevuEffacer')), 'revue : Ctrl Z retire la date');
  // Renommer une carte sur place : double-clic sur son nom, ou F2
  await page.dblclick('#svg .node[data-id="N1"] .nl');
  await page.waitForSelector('#renommeCarte');
  verifier((await page.inputValue('#renommeCarte')) === 'Pare-feu test' && (await page.evaluate(() => document.activeElement.id)) === 'renommeCarte', 'renommer sur place : le champ s’ouvre sur la carte, avec son nom');
  await page.fill('#renommeCarte', 'Nom abandonné'); await page.keyboard.press('Escape');
  verifier(!(await page.$('#renommeCarte')) && (await page.textContent('#svg .node[data-id="N1"] .nl')) === 'Pare-feu test', 'renommer sur place : Échap annule');
  await page.focus('#svg .node[data-id="N1"]'); await page.keyboard.press('F2');
  await page.fill('#renommeCarte', 'Pare-feu renommé'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#svg .node[data-id="N1"] .nl')?.textContent === 'Pare-feu renommé');
  verifier((await page.inputValue('#formNoeud input[name=l]')) === 'Pare-feu renommé', 'renommer sur place : F2 ouvre le champ, Entrée valide, l’Inspecteur suit');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => document.querySelector('#svg .node[data-id="N1"] .nl')?.textContent === 'Pare-feu test');
  await page.click('#btnAnnuler'); await page.waitForFunction(() => document.querySelectorAll('#svg path.edge').length === 11);
  await page.click('#btnRefaire'); await page.waitForFunction(() => document.querySelectorAll('#svg path.edge').length === 12);
  verifier(true, 'éditeur : annuler puis rétablir');
  const avant = await page.evaluate(() => { const r = document.querySelector('#svg .node[data-id="N1"] rect').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(avant.x, avant.y); await page.mouse.down(); await page.mouse.move(avant.x + 60, avant.y + 30, { steps: 5 }); await page.mouse.up();
  const apres = await page.evaluate(() => { const r = document.querySelector('#svg .node[data-id="N1"] rect').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  verifier(apres.x > avant.x + 20 && (await compte()).etat.startsWith('Brouillon · '), 'éditeur : glisser-déposer');
  // Simulation : une étape datée qui allume un lien
  await page.keyboard.press('Escape');
  await page.waitForSelector('#btnAjoutSimulation');
  await page.click('#btnAjoutSimulation');
  await page.waitForSelector('#editeurSimulation');
  // Techniques ATT&CK : saisie libre, identifiants mal formés écartés
  await page.fill('#editeurSimulation input[name=m]', 't1190, injection ; T1566.001'); await page.locator('#editeurSimulation input[name=m]').blur();
  await page.waitForSelector('#editeurSimulation .aideAttack');
  verifier(await page.evaluate(() => document.querySelector('#editeurSimulation input[name=m]').value === 'T1190, T1566.001' && /T1190 : Exploit Public-Facing Application \(Accès initial\)/.test(document.querySelector('#editeurSimulation .aideAttack').textContent) && document.querySelector('#editeurSimulation input[name=m]').getAttribute('list') === 'listeAttack' && document.querySelectorAll('#listeAttack option').length > 100), 'éditeur : techniques ATT&CK d’une étape, avec liste de suggestions');
  await page.fill('#editeurSimulation input[name=name]', 'Incident test'); await page.locator('#editeurSimulation input[name=name]').blur();
  await page.waitForFunction(() => [...document.querySelectorAll('.sbtn[data-k]')].some(b => b.textContent.includes('Incident test')));
  await page.fill('#editeurSimulation [data-etape="0"] textarea[name=d]', 'Le pare-feu laisse passer la requête'); await page.locator('#editeurSimulation [data-etape="0"] textarea[name=d]').blur();
  await page.fill('#editeurSimulation [data-etape="0"] input[name=t]', '2026-03-10T08:40:05'); await page.locator('#editeurSimulation [data-etape="0"] input[name=t]').blur();
  await page.selectOption('#editeurSimulation [data-etape="0"] select[name=lien]', 'N1>Z_WEB');
  await page.waitForSelector('#editeurSimulation [data-etape="0"] .epuce');
  await page.click('#btnAjoutEtape');
  await page.waitForSelector('#editeurSimulation [data-etape="1"]');
  await page.fill('#editeurSimulation [data-etape="1"] input[name=t]', '2026-03-09T10:00:07'); await page.locator('#editeurSimulation [data-etape="1"] input[name=t]').blur();
  await page.click('#btnTrierEtapes');
  await page.waitForFunction(() => document.querySelector('#editeurSimulation [data-etape="0"] input[name=t]')?.value.startsWith('2026-03-09'));
  verifier((await page.inputValue('#editeurSimulation [data-etape="1"] textarea[name=d]')) === 'Le pare-feu laisse passer la requête', 'éditeur : simulation créée, étapes datées triées');
  // Simulation composée sur le schéma : un clic sur un lien l'allume à l'étape choisie, un clic sur une carte la met en alerte
  await page.click('#editeurSimulation [data-choisir="0"]');
  await page.waitForFunction(() => document.querySelector('#editeurSimulation [data-choisir="0"]')?.getAttribute('aria-pressed') === 'true');
  const cliquer = quoi => page.evaluate(q => { const A = window.__arch, cible = q.flux ? A.P.E.find(e => e.s + '>' + e.t === q.flux)._h : document.querySelector(`#svg .node[data-id="${q.noeud}"]`); cible.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, quoi);
  const autreLien = await page.evaluate(() => { const e = window.__arch.P.E.find(e => e.s + '>' + e.t !== 'N1>Z_WEB'); return e.s + '>' + e.t; });
  const etape = i => page.evaluate(n => { const st = Object.values(window.__arch.P.SCN).find(x => x.name === 'Incident test').steps[n]; return { e: st.e || [], n: st.n || [], d: st.d }; }, i);
  await cliquer({ flux: autreLien });
  await page.waitForFunction(k => Object.values(window.__arch.P.SCN).find(x => x.name === 'Incident test').steps[0].e.includes(k), autreLien);
  await page.waitForFunction(k => window.__arch.P.E.find(e => e.s + '>' + e.t === k)._p.classList.contains('hi'), autreLien);
  verifier(!(await page.evaluate(() => window.__arch.ST.selE)) && (await page.$$('#editeurSimulation [data-etape="0"] .epuce')).length === 1, 'simulation : un clic sur un lien du schéma l’allume à l’étape choisie, sans le sélectionner');
  await cliquer({ noeud: 'Z_DATA' });
  await page.waitForFunction(() => document.querySelector('#svg .node[data-id="Z_DATA"]')?.classList.contains('alerte'));
  verifier((await etape(0)).n.join() === 'Z_DATA' && (await page.textContent('#editeurSimulation [data-etape="0"] .epuce.alerte')).includes('Z-DATA'), 'simulation : un clic sur une carte la met en alerte à cette étape');
  await cliquer({ flux: autreLien });
  await page.waitForFunction(() => !Object.values(window.__arch.P.SCN).find(x => x.name === 'Incident test').steps[0].e.length);
  await cliquer({ flux: autreLien });
  await page.waitForFunction(() => Object.values(window.__arch.P.SCN).find(x => x.name === 'Incident test').steps[0].e.length === 1);
  verifier(true, 'simulation : un second clic éteint le lien');
  await page.click('#btnAjoutEtape');
  await page.waitForSelector('#editeurSimulation [data-etape="2"]');
  verifier((await page.getAttribute('#editeurSimulation [data-choisir="2"]', 'aria-pressed')) === 'true', 'simulation : la nouvelle étape devient l’étape choisie');
  await cliquer({ flux: 'N1>Z_WEB' });
  await page.waitForFunction(() => Object.values(window.__arch.P.SCN).find(x => x.name === 'Incident test').steps[2].e.length === 1);
  await page.fill('#editeurSimulation [data-etape="2"] textarea[name=d]', 'Troisième étape'); await page.locator('#editeurSimulation [data-etape="2"] textarea[name=d]').blur();
  await page.fill('#editeurSimulation [data-etape="0"] textarea[name=d]', 'Alerte sur la base'); await page.locator('#editeurSimulation [data-etape="0"] textarea[name=d]').blur();
  await page.waitForFunction(() => Object.keys(sessionStorage).some(k => k.startsWith('atlas.brouillon.') && sessionStorage.getItem(k).includes('Alerte sur la base') && sessionStorage.getItem(k).includes('Troisième étape')));
  verifier((await page.$$('#editeurSimulation [data-etape]')).length === 3 && (await page.evaluate(() => location.hash.includes('/flux'))), 'simulation de trois étapes créée sans quitter le schéma');
  // Accessibilité du mode modification, dans les deux thèmes : chaque contrôle a un nom, chaque texte est lisible (4.5:1)
  const auditer = () => page.evaluate(() => {
    const vu = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden'; };
    const sansNom = [...document.querySelectorAll('button,a[href],summary,input,select,textarea,[role=tab],[role=switch],[role=radio]')].filter(e => vu(e) && e.type !== 'file' && e.type !== 'hidden'
      && !((e.getAttribute('aria-label') || '') + (e.getAttribute('aria-labelledby') || '') + (e.textContent || '').trim() + (e.title || '') + (e.placeholder || '')).trim() && !e.closest('label') && !(e.id && document.querySelector('label[for="' + e.id + '"]'))).map(e => e.outerHTML.slice(0, 90));
    const rgb = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const v = m[1].split(/[, /]+/).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] == null || isNaN(v[3]) ? 1 : v[3] }; };
    const lum = ({ r, g, b }) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const sur = (h, f) => ({ r: h.r * h.a + f.r * (1 - h.a), g: h.g * h.a + f.g * (1 - h.a), b: h.b * h.a + f.b * (1 - h.a), a: 1 });
    const fond = e => { const pile = []; for (let x = e; x && x.nodeType === 1; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c && c.a > 0) { pile.push(c); if (c.a === 1) break; } } let f = { r: 255, g: 255, b: 255, a: 1 }; for (let i = pile.length - 1; i >= 0; i--) f = sur(pile[i], f); return f; };
    const faibles = new Set(), marche = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = marche.nextNode(); n; n = marche.nextNode()) {
      const e = n.parentElement; if (!n.textContent.trim() || !e || e.closest('svg,script,style,[hidden],.sr-only,[disabled],option') || !vu(e)) continue;
      let op = 1; for (let x = e; x && x.nodeType === 1; x = x.parentElement) op *= +getComputedStyle(x).opacity; if (op < 0.99) continue;
      const c = rgb(getComputedStyle(e).color); if (!c) continue;
      const f = fond(e), t = sur(c, f), a = lum(t), b = lum(f), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (k < 4.5) faibles.add(k.toFixed(2) + ' ' + (e.className || e.tagName) + ' « ' + n.textContent.trim().slice(0, 24) + ' »');
    }
    return { sansNom, faibles: [...faibles] };
  });
  const clair = await auditer();
  verifier(clair.sansNom.length === 0 && clair.faibles.length === 0, 'accessibilité, mode modification en clair : ' + [...clair.sansNom, ...clair.faibles].join(' | '));
  await page.evaluate(() => document.body.classList.add('dark'));
  await page.waitForTimeout(400); // les transitions de couleur doivent être finies avant de mesurer
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/edition-sombre.png' });
  const sombreEd = await auditer();
  verifier(sombreEd.sansNom.length === 0 && sombreEd.faibles.length === 0, 'accessibilité, mode modification en sombre : ' + [...sombreEd.sansNom, ...sombreEd.faibles].join(' | '));
  await page.evaluate(() => document.body.classList.remove('dark'));
  await page.click('#btnRetourSimulations');
  // Couche : ajout et renommage, puis le composant y est déplacé
  await page.waitForSelector('#btnAjoutCouche');
  const couchesAvant = await page.evaluate(() => document.querySelectorAll('#listeCouches [data-couche]').length);
  await page.click('#btnAjoutCouche');
  await page.waitForFunction(n => document.querySelectorAll('#listeCouches [data-couche]').length === n + 1, couchesAvant);
  const nomCouche = page.locator('#listeCouches [data-couche]').last().locator('input[name=n]');
  await nomCouche.fill('Zone de test'); await nomCouche.blur();
  await page.waitForFunction(() => [...document.querySelectorAll('#svg .bandlabel')].some(t => t.textContent === 'Zone de test'));
  await page.click('#svg .node[data-id="N1"]'); await page.waitForSelector('#formNoeud');
  await page.selectOption('#formNoeud select[name=t]', { label: 'Zone de test' }); await page.waitForTimeout(80);
  await page.waitForFunction(() => document.querySelector('#panel .ptier')?.textContent === 'Zone de test');
  verifier(true, 'éditeur : couche ajoutée, renommée, composant déplacé dedans');

  // Architecture physique : serveur, lien, glisser-déposer, pare-feu
  await page.keyboard.press('Escape');
  await page.click('#tab-merged'); await page.click('.avbtn[data-av="phy"]');
  await page.waitForSelector('#btnAjoutServeur');
  const phys = () => page.evaluate(() => ({ s: document.querySelectorAll('#archPhy .pnode').length, l: window.__arch.P.physLayout.liens.length, f: document.querySelectorAll('#archPhy .pfw').length }));
  const p0 = await phys();
  await page.click('#btnAjoutServeur');
  await page.waitForSelector('#formServeur');
  await saisir('#formServeur input[name=name]', 'SRV-TEST'); await saisir('#formServeur textarea[name=rows]', 'Entrant | tcp 443\nSortant | tcp 5432');
  await page.waitForFunction(() => [...document.querySelectorAll('#archPhy .pnode')].some(t => t.getAttribute('aria-label').startsWith('SRV-TEST, Serveur, U')) && document.querySelector('#panel .pname')?.textContent === 'SRV-TEST');
  verifier((await phys()).s === p0.s + 1 && (await page.textContent('#panel')).includes('tcp 5432'), 'physique : serveur ajouté, fiche modifiée, sélection conservée');
  await page.click('#btnAjoutLienPhys');
  await page.waitForFunction(n => window.__arch.P.physLayout.liens.length === n + 1, p0.l);
  await page.waitForSelector('#archPhy .cab');
  const baie = await page.evaluate(() => ({ cables: document.querySelectorAll('#archPhy .cab:not(.cab-deduit)').length, deduits: document.querySelectorAll('#archPhy .cab-deduit').length, sel: document.querySelector('#archPhy .ph-dev.sel')?.getAttribute('aria-label') || '', texte: document.getElementById('phCables').textContent, lignes: [...document.querySelectorAll('#panel .ph-row')].filter(r => !r.querySelector('.ph-sw.deduit')).length }));
  verifier(baie.cables === 1 && baie.sel.startsWith('SRV-TEST') && baie.texte === 'Câbles · 1' && baie.lignes === 1, 'physique : câble créé, tracé de port à port dans la baie et listé dans l’Inspecteur');
  verifier(baie.deduits > 0, 'physique : les équipements dont les cartes échangent sans câble décrit sont reliés par des liens déduits (' + baie.deduits + ')');
  // Clavier : les flèches passent d'un équipement à l'autre
  await page.focus('#archPhy .ph-dev.sel'); const depuis = await page.evaluate(() => document.activeElement.dataset.phys);
  await page.keyboard.press('ArrowUp');
  verifier((await page.evaluate(() => document.activeElement.classList.contains('ph-dev') && document.activeElement.dataset.phys)) !== depuis, 'physique : la flèche haut passe à l’équipement du dessus');
  // Place dans la baie : une position choisie, puis le retour au rangement automatique
  await page.click('#archPhy .ph-dev[aria-label^="SRV-TEST"]');
  await page.waitForSelector('#formServeur input[name=position]', { state: 'attached' });
  const ouvrirSections = () => page.evaluate(() => document.querySelectorAll('#formServeur details').forEach(d => { d.open = true; }));
  await ouvrirSections();
  await saisir('#formServeur input[name=position]', '20');
  await page.waitForFunction(() => [...document.querySelectorAll('#archPhy .pnode')].some(b => b.getAttribute('aria-label') === 'SRV-TEST, Serveur, U20'));
  verifier((await page.textContent('#phPosition')).includes('U20 · 1U') && !(await page.textContent('#phPosition')).includes('automatiquement'), 'baie : la position saisie place l’équipement à cette unité');
  await ouvrirSections();
  await saisir('#formServeur input[name=u]', '2');
  await page.waitForFunction(() => document.getElementById('phPosition')?.textContent.includes('U20–U21 · 2U'));
  verifier((await page.getAttribute('#archPhy .ph-dev.sel', 'aria-label')) === 'SRV-TEST, Serveur, U20 à U21', 'baie : un serveur de 2U occupe deux unités, et son bouton le dit');
  await ouvrirSections();
  await saisir('#formServeur input[name=u]', '1'); await page.waitForFunction(() => document.getElementById('phPosition')?.textContent.includes('U20 · 1U'));
  await ouvrirSections();
  await saisir('#formServeur input[name=position]', '');
  await page.waitForFunction(() => document.getElementById('phPosition')?.textContent.includes('placé automatiquement'));
  verifier(true, 'baie : sans position, l’équipement est de nouveau rangé automatiquement');
  // Ports : un équipement à 1 port, déjà câblé, refuse un second câble
  await page.selectOption('#formServeur select[name=type]', 'switch'); await page.waitForTimeout(80);
  await saisir('#formServeur input[name=ports]', '1');
  await page.waitForFunction(() => document.getElementById('phCompteurs')?.textContent.replace(/\s+/g, '') === 'Portsreliés1Portslibres0');
  verifier(!!(await page.$('#alertePorts')) && (await page.$$('#archPhy svg [data-eq]')).length >= 1 && (await page.textContent('#panel .ptier')) === 'Switch', 'ports : équipement typé avec sa façade, saturation dite en texte (1 relié, 0 libre)');
  const facade = await page.evaluate(() => ({ ports: document.querySelectorAll('#facadePorts .eport').length, pris: document.querySelectorAll('#facadePorts .eport.pris').length, texte: document.querySelector('#facadePorts .eport').getAttribute('aria-label'), resume: document.querySelector('#formServeur details[data-sec="equip.ports"] .resume').textContent }));
  verifier(facade.ports === 1 && facade.pris === 1 && /^Port 1 : câblé vers /.test(facade.texte) && facade.resume === '1 pris sur 1 · plus de port libre', 'inspecteur : face avant des ports, port câblé nommé');
  const avantRefus = (await phys()).l;
  await page.click('#btnAjoutLienPhys');
  await page.waitForFunction(() => document.getElementById('errLienPhys')?.textContent.includes('Plus de port libre'));
  verifier((await phys()).l === avantRefus, 'ports : plus de port libre, le nouveau câble est refusé');
  await saisir('#formServeur input[name=ports]', '0');
  await page.waitForFunction(() => document.querySelector('#formServeur .err')?.textContent.includes('déjà câblés'));
  verifier(true, 'ports : on ne peut pas descendre sous le nombre de ports câblés');
  await page.click('#phScene', { position: { x: 5, y: 5 } });
  await page.waitForSelector('#btnAjoutPareFeu');
  await page.click('#btnAjoutPareFeu');
  await page.waitForSelector('#formPareFeu');
  await saisir('#formPareFeu textarea[name=regles]', '# Entrant\nSRV-TEST :443/tcp — clients');
  await page.waitForFunction(() => document.querySelector('#panel .fwseg:not(#phCables)')?.textContent === 'Entrant');
  verifier((await phys()).f === p0.f + 1 && (await page.textContent('#panel')).includes('clients'), 'physique : pare-feu ajouté avec ses règles');
  await page.click('#tab-flux');

  await page.reload();
  await page.waitForFunction(() => window.__arch && document.getElementById('btnEnregistrer'));
  verifier((await compte()).n === 10, 'éditeur : le brouillon survit à un rechargement de la page');
  await page.click('#btnQuitterEdition');
  await page.click('#finEnregistrer');
  await page.waitForSelector('#btnModifier');
  await page.reload();
  await page.waitForFunction(() => window.__arch && document.getElementById('btnModifier'));
  const sauve = await compte();
  verifier(sauve.n === 10 && sauve.e === 12, 'éditeur : enregistré sur le serveur');
  verifier(await page.evaluate(() => Object.values(window.__arch.P.PHYS).some(x => x.name === 'SRV-TEST' && x.rows.length === 2) && window.__arch.P.physLayout.FB.length === 1), 'architecture physique enregistrée');
  await page.click('#btnSimuler');
  await page.click('.sbtn[data-k]:has-text("Incident test")');
  await page.waitForSelector('#lecteurSim:not([hidden])');
  await page.evaluate(() => { const b = document.querySelector('#lecteurSim [data-s=play]'); if (b.getAttribute('aria-label') === 'Pause') b.click(); });
  for (let i = 0; i < 4; i++) await page.evaluate(() => { const b = document.querySelector('#lecteurSim [data-s=prec]'); if (b && !b.disabled) b.click(); });
  await page.waitForFunction(() => document.getElementById('lecteurEtape')?.textContent === 'Alerte sur la base');
  const lecteur = await page.evaluate(() => ({ titre: document.querySelector('#lecteurSim .ltexte b').textContent, alerte: document.querySelector('#svg .node[data-id="Z_DATA"]').classList.contains('alerte'), points: document.querySelectorAll('#lecteurSim .lfrise i').length, prec: document.querySelector('#lecteurSim [data-s=prec]').disabled }));
  verifier(/^Incident test · étape 1 sur 3 · \d\d\/\d\d \d\d:\d\d UTC$/.test(lecteur.titre) && lecteur.alerte && lecteur.points === 3 && lecteur.prec, 'lecteur flottant : étape, date, chronologie, carte en alerte');
  await page.click('#lecteurSim [data-s=suiv]');
  await page.waitForFunction(() => document.querySelector('#lecteurSim .ltexte b')?.textContent.includes('étape 2 sur 3'));
  verifier(!(await page.evaluate(() => document.querySelector('#svg .node[data-id="Z_DATA"]').classList.contains('alerte'))) && (await page.evaluate(() => document.activeElement?.dataset.s)) === 'suiv', 'lecteur flottant : « suivant » avance, l’alerte ne vaut que pour son étape, le focus reste sur le bouton');
  await page.waitForSelector('#panel .sstep');
  verifier((await page.textContent('#panel')).includes('Le pare-feu laisse passer la requête') && (await page.textContent('#panel')).includes('10/03'), 'la simulation enregistrée se rejoue, avec ses dates');
  await page.keyboard.press('Escape');
  await page.click('#btnModifier'); await page.waitForSelector('#btnAjoutNoeud');
  await page.click('#svg .node[data-id="N1"]'); await page.waitForSelector('#btnSupprNoeud');
  await page.click('#btnSupprNoeud');
  await page.waitForFunction(() => document.querySelectorAll('#svg .node').length === 9);
  verifier((await compte()).e === 11, 'éditeur : supprimer un composant retire aussi ses liens');
  await page.click('#btnQuitterEdition');
  await page.click('#finAbandonner');
  await page.waitForFunction(() => document.getElementById('btnModifier') && document.querySelectorAll('#svg .node').length === 10);
  verifier(true, 'éditeur : quitter sans enregistrer abandonne les modifications');

  await page.click('#abtnVersions');
  await page.waitForSelector('.adlg .aligne');
  verifier((await page.textContent('.adlg .corps')).includes('Version 2 (actuelle)'), 'historique : version 2 après enregistrement');
  // Commentaires : épingler sur une carte, voir la bulle, résoudre, retrouver
  await page.click('.adlg .tete button');
  await page.waitForSelector('#blocNotes');
  verifier(/Aucun commentaire sur ce diagramme/.test(await page.textContent('#blocNotes')), 'commentaires : le panneau du diagramme invite à en épingler');
  const carteNote = await page.evaluate(() => { const A = window.__arch, n = A.P.N[0]; A.selectionnerNoeud(n.id); return n.id; });
  await page.waitForSelector('#blocNotes #noteTexte');
  await page.fill('#noteTexte', 'Qui exploite cette carte ?');
  await page.click('#noteEnvoyer');
  await page.waitForSelector('#blocNotes .note');
  const note1 = await page.evaluate(id => ({ titre: document.getElementById('titreNotes').textContent, texte: document.querySelector('#blocNotes .note p').textContent, bulle: document.querySelector(`#svg .node[data-id="${id}"] .cbadge text`)?.textContent, info: document.querySelector(`#svg .node[data-id="${id}"] .cbadge title`)?.textContent, vide: document.getElementById('noteTexte').value }), carteNote);
  verifier(note1.titre === 'Commentaires · 1' && note1.texte === 'Qui exploite cette carte ?' && note1.bulle === '1' && note1.info === '1 commentaire ouvert' && note1.vide === '', 'commentaires : épinglé sur la carte, une bulle le signale sur le schéma');
  await page.click('#blocNotes [data-resoudre]');
  await page.waitForSelector('#notesTous');
  verifier(await page.evaluate(id => !document.querySelector(`#svg .node[data-id="${id}"] .cbadge`) && !document.querySelector('#blocNotes .note') && /Tous les commentaires sont résolus/.test(document.getElementById('blocNotes').textContent), carteNote), 'commentaires : résolu, la bulle disparaît');
  await page.click('#notesTous');
  await page.waitForSelector('#blocNotes .note.resolue');
  verifier(/Rouvrir/.test(await page.textContent('#blocNotes .note.resolue')), 'commentaires : « Voir les résolus » le retrouve');
  await page.evaluate(id => window.__arch.selectionnerNoeud(id), carteNote);
  await page.click('#abtnVersions');
  await page.waitForSelector('.adlg .aligne');
  // Changements entre versions : le calque marque le schéma et liste le détail
  verifier((await page.$$('.adlg [data-diff]')).length === 2, 'historique : un bouton de comparaison par version');
  await page.click('.adlg [data-diff="2"]');
  await page.waitForSelector('#titreAnalyse');
  const calque = await page.evaluate(() => ({ titre: document.getElementById('titreAnalyse').textContent, genre: document.querySelector('#panel .ptier').textContent, marques: [...document.querySelectorAll('#svg .nbadge.marque text')].map(t => t.textContent), listes: [...document.querySelectorAll('#panel .plab')].map(x => x.textContent), ferme: !document.querySelector('dialog.adlg[open]') }));
  verifier(calque.titre === 'Version 1 → version 2' && calque.genre === 'Changements' && calque.marques.length > 0 && calque.marques.every(m => m === '+' || m === '~') && calque.listes.length > 0 && calque.ferme, 'historique : « Voir ses changements » marque le schéma (' + calque.listes.join(', ') + ')');
  await page.keyboard.press('Escape');
  verifier(!(await page.$('#titreAnalyse')) && !(await page.$('#svg .nbadge.marque')), 'calque des changements : Échap le ferme');

  // Dérive : un dépôt de journaux montre un flux non dessiné ; le bouton apparaît et détaille l'écart
  verifier(!(await page.$('#abtnDerive')), 'dérive : pas de bouton tant que rien n’est déposé');
  const depot = await page.evaluate(async () => { const P = window.__arch.P, pris = new Set(P.E.map(e => e.s + '>' + e.t)); let paire = null;
    for (const a of P.N) { for (const b of P.N) if (a.id !== b.id && !pris.has(a.id + '>' + b.id)) { paire = [a, b]; break; } if (paire) break; }
    const r = await fetch('/api/diagrammes/' + P.slug + '/derive', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ csv: 'source;destination;port;protocole;action\n' + paire[0].id + ';' + paire[1].id + ';2222;tcp;allow' }) });
    const j = await r.json(); return { statut: r.status, derive: j.derive && j.derive.derive, nouveau: j.nouveau, texte: paire[0].l + ' → ' + paire[1].l + ' · 2222' }; });
  verifier(depot.statut === 201 && depot.derive === true && depot.nouveau === true, 'dérive : le dépôt de journaux détecte un flux absent du schéma');
  await page.reload(); await page.waitForFunction(() => window.__arch && document.getElementById('abtnDerive'));
  verifier(/Dérive · 1/.test(await page.textContent('#abtnDerive')), 'dérive : le bouton annonce un écart');
  await page.click('#abtnDerive');
  await page.waitForSelector('.adlg #deriveEtat');
  const dlgDerive = await page.evaluate(() => ({ etat: document.getElementById('deriveEtat').textContent, blocs: [...document.querySelectorAll('.adlg [data-derive] h3')].map(x => x.textContent), ligne: document.querySelector('.adlg [data-derive] li')?.textContent, commande: document.getElementById('deriveCommande').textContent }));
  verifier(/Dérive détectée/.test(dlgDerive.etat) && dlgDerive.blocs[0] === 'Vus sur le terrain, absents du schéma · 1' && dlgDerive.ligne === depot.texte && /curl -sS -X POST http.*\/derive/.test(dlgDerive.commande) && /\$ATLAS_JETON/.test(dlgDerive.commande) && !/Bearer [A-Za-z0-9_-]{20,}/.test(dlgDerive.commande), 'dérive : le détail liste l’écart et donne la commande à planifier, sans secret');
  await page.click('.adlg .tete button');

  // Points ouverts : ajouter, cocher « clos », puis tout exporter en Excel
  await page.click('#btnModifier');
  await page.waitForSelector('#nouveauPoint');
  const np = await page.evaluate(() => document.querySelectorAll('#listePoints [data-point]').length);
  await page.fill('#nouveauPoint', 'Port de l’API à confirmer'); await page.keyboard.press('Enter');
  await page.waitForSelector(`#listePoints [data-point="${np}"]`);
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'nouveauPoint');
  verifier(true, 'points ouverts : après l’ajout, le focus revient au champ pour en saisir un autre');
  await page.fill('#nouveauPoint', 'Sauvegarde hors site'); await page.keyboard.press('Enter');
  await page.waitForSelector(`#listePoints [data-point="${np + 1}"]`);
  await page.check(`#point-clos-${np + 1}`);
  await page.waitForFunction(() => document.getElementById('pointsOuverts')?.textContent.includes('1 clos'));
  const fichePoints = await page.evaluate(k => ({ titre: document.querySelector('#pointsOuverts .plab').textContent, clos: document.querySelector('#pointsOuverts .pclos').textContent, ouverts: document.querySelector('#pointsOuverts .pnote').textContent, coche: document.getElementById('point-clos-' + k).checked }), np + 1);
  verifier(fichePoints.titre === `Points ouverts · ${np + 1} · 1 clos` && fichePoints.clos.includes('Sauvegarde hors site') && fichePoints.clos.includes('clos') && fichePoints.ouverts.includes('Port de l’API') && fichePoints.coche, 'points ouverts : un point coché passe dans les points clos, barré et nommé « clos »');
  await page.fill(`#point-${np}`, 'Port de l’API : 8443 ou 443 ?'); await page.locator(`#point-${np}`).blur();
  await page.waitForFunction(() => document.querySelector('#pointsOuverts .pnote')?.textContent.includes('8443 ou 443'));
  // Dupliquer, copier-coller, guides d'alignement : chaque geste est ensuite annulé
  const etatCartes = () => page.evaluate(() => ({ n: window.__arch.P.N.length, e: window.__arch.P.E.length, sel: window.__arch.ST.sel, multi: [...window.__multi.ids].length, noms: window.__arch.P.N.map(x => x.l) }));
  const avantGestes = await etatCartes();
  await page.evaluate(() => { document.activeElement.blur(); window.__arch.selectionnerNoeud('Z_WEB'); });
  await page.keyboard.press('Control+d');
  await page.waitForFunction(n => window.__arch.P.N.length === n + 1, avantGestes.n);
  const apresDup = await etatCartes();
  verifier(apresDup.noms.includes('Z-WEB 2') && apresDup.sel && apresDup.sel !== 'Z_WEB' && apresDup.e === avantGestes.e, 'éditeur : Ctrl D duplique la carte choisie, la copie est sélectionnée et porte un nom distinct');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(n => window.__arch.P.N.length === n, avantGestes.n);
  await page.evaluate(() => { const A = window.__arch; window.__multi.ids.clear(); ['Z_WEB', 'Z_APP'].forEach(id => window.__multi.ids.add(id)); A.ST.sel = null; A.render(); });
  await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v');
  await page.waitForFunction(n => window.__arch.P.N.length === n + 2, avantGestes.n);
  const apresColle = await etatCartes(), liensEntre = await page.evaluate(() => window.__arch.P.E.filter(e => (e.s === 'Z_WEB' && e.t === 'Z_APP') || (e.s === 'Z_APP' && e.t === 'Z_WEB')).length);
  verifier(apresColle.multi === 2 && apresColle.e === avantGestes.e + liensEntre && liensEntre > 0, 'éditeur : copier-coller de deux cartes reprend aussi le lien entre elles ; les copies sont sélectionnées');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(n => window.__arch.P.N.length === n, avantGestes.n);
  await page.evaluate(() => { window.__multi.ids.clear(); window.__arch.render(); });
  const boites = await page.evaluate(() => { const b = id => { const r = document.querySelector(`#svg .node[data-id="${id}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }; return { a: b('EXT_PAT'), c: b('Z_WEB'), x0: window.__arch.P.N.find(n => n.id === 'EXT_PAT').x, xc: window.__arch.P.N.find(n => n.id === 'Z_WEB').x }; });
  await page.mouse.move(boites.a.x, boites.a.y); await page.mouse.down();
  await page.mouse.move(boites.a.x + 20, boites.a.y, { steps: 3 }); await page.mouse.move(boites.c.x + 3, boites.a.y, { steps: 6 });
  const guideVu = await page.evaluate(() => ({ trait: document.querySelectorAll('#guidesAlignement .guide').length, x: window.__arch.P.N.find(n => n.id === 'EXT_PAT').x }));
  await page.mouse.up();
  verifier(guideVu.trait >= 1 && guideVu.x === boites.xc && boites.x0 !== boites.xc && !(await page.$('#guidesAlignement')), 'éditeur : en glissant une carte près de l’axe d’une autre, elle s’y aligne et un guide le montre ; le guide disparaît au lâcher');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(x => window.__arch.P.N.find(n => n.id === 'EXT_PAT').x === x, boites.x0);
  await page.click('#btnQuitterEdition'); await page.click('#finEnregistrer');
  await page.waitForSelector('#btnModifier');
  verifier((await page.textContent('#pointsOuverts')).includes('8443 ou 443'), 'points ouverts : texte modifié sur place et enregistré');
  await page.click('#menuExport > summary');
  const nbLiens = await page.evaluate(() => window.__arch.P.E.length);
  const [classeur] = await Promise.all([page.waitForEvent('download'), page.click('#btnXlsx')]);
  const { lireXlsx } = createRequire(import.meta.url)('../lib/xlsx.js');
  const octets = readFileSync(await classeur.path());
  const lu = await lireXlsx(octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength));
  const aVerifier = lu.find(f => f.nom === 'À vérifier').lignes;
  verifier(/^matrice-exemple-\d{4}-\d\d-\d\d\.xlsx$/.test(classeur.suggestedFilename()) && ['Projet', 'Flux', 'Cartes', 'À vérifier'].every(n => lu.some(f => f.nom === n)) && lu.find(f => f.nom === 'Flux').lignes.length === nbLiens + 1
    && aVerifier.some(l => l[0].includes('8443 ou 443') && l[1] === 'Ouvert') && aVerifier.some(l => l[0] === 'Sauvegarde hors site' && l[1] === 'Clos'), 'export Excel complet : flux, cartes et points avec leur état');
  // Page HTML autonome : un seul fichier, ouvert hors ligne, qui affiche le même diagramme sans rien demander au serveur.
  await page.click('#menuExport > summary');
  const [pageHtml] = await Promise.all([page.waitForEvent('download'), page.click('#btnHtml')]);
  // Le fichier téléchargé n'a pas d'extension : on l'enregistre en .html pour que le navigateur l'ouvre comme une page.
  const cheminHtml = (await pageHtml.path()) + '.html'; await pageHtml.saveAs(cheminHtml);
  const texteHtml = readFileSync(cheminHtml, 'utf8');
  const horsLigne = await (await navigateur.newContext({ viewport: { width: 1200, height: 800 }, offline: true })).newPage(), erreursHtml = [], requetes = [];
  horsLigne.on('pageerror', e => erreursHtml.push(e.message));
  horsLigne.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) requetes.push(r.url()); });
  await horsLigne.goto('file://' + cheminHtml);
  await horsLigne.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length > 0);
  const vuHtml = await horsLigne.evaluate(() => ({ cartes: document.querySelectorAll('#svg .node').length, liens: window.__arch.P.E.length, autonome: window.ATLAS_AUTONOME === true }));
  verifier(/^matrice-exemple-\d{4}-\d\d-\d\d\.html$/.test(pageHtml.suggestedFilename()) && vuHtml.autonome && vuHtml.liens === nbLiens && !erreursHtml.length && !requetes.length
    && !/AtlasClient|\/api\/|atlas_[A-Za-z0-9_-]{20}/.test(texteHtml), 'page HTML autonome : le diagramme s’ouvre hors ligne, sans erreur ni requête, sans trace du serveur (' + (texteHtml.length / 1e6).toFixed(1) + ' Mo)');
  await horsLigne.close();
  await page.keyboard.press('Escape');

  await page.click('#abtnPartage');
  await page.waitForSelector('#ong-liens');
  const onglets = await page.evaluate(() => ({ membres: document.getElementById('ong-membres').getAttribute('aria-selected'), cache: document.getElementById('pan-liens').hidden, texte: document.getElementById('pan-membres').textContent, tout: document.querySelector('.adlg .corps').textContent }));
  verifier(onglets.membres === 'true' && onglets.cache && onglets.texte.includes('alice@exemple.tg'), 'partage : onglet « Membres » ouvert, liste des membres');
  verifier(!onglets.tout.includes('Supprimer le projet') && !onglets.tout.includes('Zone sensible'), 'partage : la suppression du projet n’est plus dans ce dialogue');
  await page.focus('#ong-membres');
  await page.keyboard.press('ArrowRight');
  await page.waitForSelector('.adlg select[name=portee]', { state: 'visible' });
  verifier((await page.getAttribute('#ong-liens', 'aria-selected')) === 'true' && (await page.evaluate(() => document.activeElement.id)) === 'ong-liens' && (await page.isHidden('#pan-membres')), 'partage : flèche droite ouvre « Liens publics »');
  await page.selectOption('#choixLecture', { label: 'Jouer « Incident test »' });
  await page.click('.adlg form:has(select[name=portee]) button[type=submit]');
  await page.waitForSelector('#aurl');
  const lien = await page.textContent('#aurl');
  verifier(lien.startsWith(url + '/?partage='), 'lien de partage créé');
  verifier((await page.textContent('#listeLiens')).includes('joue « Incident test » à l’arrivée') && (await page.getAttribute('#ong-liens', 'aria-selected')) === 'true', 'partage : le lien annonce la simulation jouée à l’arrivée, l’onglet reste ouvert');

  const anonyme = await navigateur.newContext({ viewport: { width: 1400, height: 1000 }, bypassCSP: true });
  const pub = await anonyme.newPage();
  pub.on('pageerror', e => erreurs.push('public : ' + e.message));
  await pub.goto(lien);
  await pub.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length === 10);
  const p = await pub.evaluate(() => ({ barre: document.getElementById('appbar').textContent, importer: document.getElementById('btnImport').hidden, suppr: document.getElementById('btnSuppr').hidden, modifier: !!document.getElementById('btnModifier') }));
  verifier(p.barre.includes('lecture seule') && p.importer && p.suppr && !p.modifier, 'lien public : diagramme visible sans compte, en lecture seule');
  await pub.waitForSelector('#lecteurSim:not([hidden])');
  verifier((await pub.textContent('#lecteurSim .ltexte b')).startsWith('Incident test · étape'), 'lien public : la simulation choisie se joue à l’arrivée');
  // Démonstration publique : le projet fictif, sans compte, en lecture seule ; l'adresse peut viser une vue.
  await pub.goto(url + '?demo#demo/architecture/physique');
  await pub.waitForFunction(() => window.__arch && document.querySelector('#lectureSeule'));
  const demo = await pub.evaluate(() => ({ tag: document.getElementById('lectureSeule').textContent, compte: document.getElementById('demoCompte')?.getAttribute('href'), modifier: !!document.getElementById('btnModifier'), baie: !!document.querySelector('#viewMerged svg, .baie, [data-baie]'), hash: location.hash }));
  verifier(demo.tag === 'Démonstration · lecture seule' && demo.compte === '/' && !demo.modifier && demo.hash === '#demo/architecture/physique', 'démonstration : visible sans compte, en lecture seule, avec la vue demandée et un lien pour créer un compte');
  await pub.goto(url);
  await pub.waitForSelector('#aecran h1');
  verifier((await pub.textContent('#aecran h1')) === 'Connectez-vous à Atlas', 'sans lien : écran de connexion');
  // Langue : la bascule de l'écran de connexion passe l'interface en anglais, puis la ramène en français.
  await pub.click('#btnLangueCx'); await pub.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Sign in to Atlas');
  const anglais = await pub.evaluate(() => ({ lang: document.documentElement.lang, garde: localStorage.getItem('atlas.langue'), bascule: document.getElementById('btnLangueCx').textContent, masque: document.documentElement.classList.contains('langue-attente') }));
  verifier(anglais.lang === 'en' && anglais.garde === 'en' && anglais.bascule === 'FR · Français' && !anglais.masque, 'langue : connexion en anglais ' + JSON.stringify(anglais));
  await pub.click('#btnLangueCx'); await pub.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Connectez-vous à Atlas');
  verifier((await pub.evaluate(() => document.documentElement.lang + ' ' + localStorage.getItem('atlas.langue'))) === 'fr fr', 'langue : retour au français');
  verifier((await pub.evaluate(id => fetch('/api/diagrammes/' + id).then(r => r.status), diagId)) === 401, 'sans compte : API fermée');
  await pub.goto(url + '/?partage=' + 'x'.repeat(43));
  await pub.waitForSelector('#aecran h1');
  verifier((await pub.textContent('#aecran h1')) === 'Lien de partage indisponible', 'lien invalide : message clair');
  // Lien protégé par un mot de passe
  await page.fill('#mdpLien', 'sésame-du-lien');
  await page.click('.adlg form:has(select[name=portee]) button[type=submit]');
  await page.waitForFunction(ancien => document.getElementById('aurl') && document.getElementById('aurl').textContent !== ancien, lien);
  const lienProtege = await page.textContent('#aurl');
  verifier((await page.textContent('#listeLiens')).includes('protégé par mot de passe'), 'partage : la liste signale le lien protégé');
  await pub.goto(lienProtege);
  await pub.waitForSelector('#mdpPartage');
  verifier((await pub.textContent('#aecran h1')) === 'Lien protégé' && !(await pub.textContent('body')).includes('Réseau du siège') && (await pub.evaluate(() => document.activeElement.id)) === 'mdpPartage', 'lien protégé : le mot de passe est demandé, rien du projet n’est montré');
  await pub.fill('#mdpPartage', 'mauvais'); await pub.keyboard.press('Enter');
  await pub.waitForFunction(() => document.querySelector('#aecran .aerr')?.textContent.includes('incorrect'));
  await pub.fill('#mdpPartage', 'sésame-du-lien'); await pub.keyboard.press('Enter');
  await pub.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length === 10);
  await pub.reload();
  await pub.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length === 10);
  verifier(!(await pub.$('#mdpPartage')), 'lien protégé : le bon mot de passe ouvre le schéma, sans le redemander au rechargement');
  // Changer le mot de passe d'un lien, sans changer le lien
  await page.click('#listeLiens .aligne:has-text("protégé par mot de passe") [data-action=mdp-lien]');
  await page.fill('#listeLiens input[name=mdp]', 'nouveau-sésame');
  await page.click('#listeLiens form button[type=submit]');
  await page.waitForFunction(() => document.getElementById('zoneLienCree')?.textContent.includes('changé'));
  await pub.reload();
  await pub.waitForSelector('#mdpPartage');
  await pub.fill('#mdpPartage', 'nouveau-sésame'); await pub.keyboard.press('Enter');
  await pub.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length === 10);
  verifier(true, 'lien protégé : mot de passe changé depuis la liste ; l’ancien est redemandé au visiteur, le nouveau ouvre');

  await page.click('.adlg .tete button');
  // En direct : un enregistrement fait ailleurs met le schéma à jour tout seul
  await page.waitForFunction(() => document.getElementById('presence')?.getAttribute('aria-label') === 'Vous êtes seul sur ce diagramme');
  const ailleurs = await page.context().newPage();
  await ailleurs.goto(page.url());
  await ailleurs.waitForFunction(() => window.__arch && document.getElementById('btnModifier'));
  const enregistre = await ailleurs.evaluate(async id => { const d = (await (await fetch('/api/diagrammes/' + id)).json()).diagramme; return (await fetch('/api/diagrammes/' + id, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contenu: d.contenu, version: d.version, commentaire: 'Depuis une autre fenêtre' }) })).status; }, diagId);
  await page.waitForSelector('#avisDirect');
  verifier(enregistre === 200 && (await page.textContent('#avisDirect')).includes('enregistré la version') && (await page.textContent('#avisDirect')).includes('mis à jour'), 'en direct : un enregistrement fait dans une autre fenêtre recharge le schéma et le dit');
  await ailleurs.close();
  await page.click('#avisDirect button[aria-label="Fermer ce message"]');
  await page.waitForFunction(() => window.__arch && document.getElementById('btnModifier'));
  // Diagrammes du projet : renommer sur place
  await page.click('#abtnDiagrammes');
  await page.waitForSelector('#listeDiagrammes input');
  const unSeul = await page.evaluate(() => ({ n: document.querySelectorAll('#listeDiagrammes li').length, fleches: [...document.querySelectorAll('#listeDiagrammes li button[data-sens]')].every(b => b.disabled), ouvert: !!document.querySelector('#listeDiagrammes .tag') }));
  verifier(unSeul.n === 1 && unSeul.fleches && unSeul.ouvert, 'diagrammes : liste du projet, flèches inactives quand il n’y en a qu’un');
  await page.fill('#listeDiagrammes input', 'Schéma principal'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('messageDiagrammes')?.textContent.includes('Schéma principal'));
  // Mode icônes : un bouton habille chaque carte de son icône, sans redessiner ; le choix est gardé
  await page.click('.adlg .tete button');
  await page.waitForFunction(() => window.__arch && document.getElementById('projSel')?.selectedOptions[0]?.textContent.includes('Schéma principal') && !document.querySelector('.adlg') && document.querySelectorAll('#svg .node').length > 0);
  const avantIcones = await page.evaluate(() => ({ mode: document.body.classList.contains('mode-icones'), n: document.querySelectorAll('#svg .node').length, ic: document.querySelectorAll('#svg .node .nicone path').length, vues: [...document.querySelectorAll('#svg .node .nicone')].filter(g => getComputedStyle(g).display !== 'none').length }));
  await page.evaluate(() => document.querySelector('#habillage button[data-habillage="oui"]').click());
  const enIcones = await page.evaluate(() => ({ mode: document.body.classList.contains('mode-icones'), presse: document.querySelector('#habillage button[data-habillage="oui"]').getAttribute('aria-pressed'), vues: [...document.querySelectorAll('#svg .node .nicone')].filter(g => getComputedStyle(g).display !== 'none').length, sous: [...document.querySelectorAll('#svg .node .ns')].filter(t => getComputedStyle(t).display !== 'none').length, garde: localStorage.getItem('atlas.icones'), connues: [...document.querySelectorAll('#svg .node .nicone')].every(g => window.AtlasIcones.connue(g.dataset.icone)) }));
  verifier(!avantIcones.mode && avantIcones.vues === 0 && avantIcones.ic === avantIcones.n && enIcones.mode && enIcones.presse === 'true' && enIcones.vues === avantIcones.n && enIcones.sous === 0 && enIcones.garde === 'oui' && enIcones.connues, 'mode icônes : chaque carte montre une icône du pack, sous-titres masqués, choix gardé');
  await page.evaluate(() => document.querySelector('#habillage button[data-habillage="3d"]').click());
  const en3d = await page.evaluate(() => { const vus = c => [...document.querySelectorAll('#svg .node ' + c)].filter(g => getComputedStyle(g).display !== 'none').length; return { mode: document.body.classList.contains('mode-icones-3d'), trait: vus('.nicone'), d3: vus('.nicone3d'), n: document.querySelectorAll('#svg .node').length, garde: localStorage.getItem('atlas.icones'), poses: [...document.querySelectorAll('#svg .nicone3d use')].every(u => { const s = document.querySelector('#svg #defs3d ' + u.getAttribute('href')); return s && s.children.length > 0; }), taille: document.querySelector('#svg .nicone3d use').getBoundingClientRect().width }; });
  verifier(en3d.mode && en3d.trait === 0 && en3d.d3 === en3d.n && en3d.garde === '3d' && en3d.poses && en3d.taille > 10, 'icônes 3D : un deuxième appui remplace le trait par la série 3D, dessins posés dans le schéma');
  await page.evaluate(() => document.querySelector('#habillage button[data-habillage="non"]').click());
  verifier(await page.evaluate(() => !document.body.classList.contains('mode-icones') && !document.body.classList.contains('mode-icones-3d') && document.querySelector('#habillage button[data-habillage="non"]').getAttribute('aria-pressed') === 'true' && !!document.querySelector('#zoomCtl #habillage')), 'mode icônes : un troisième appui revient aux cartes');
  await page.click('#abtnDiagrammes'); await page.waitForSelector('#listeDiagrammes input');
  // Pare-feu : le schéma face à un export de règles ; référentiel du projet
  const paire = await page.evaluate(() => { const P = window.__arch.P, e = P.E.find(x => !x.statut && !x.interne && /\d/.test(x.p || '')), pris = new Set(P.E.map(x => x.s + '>' + x.t)); let libre = null; for (const a of P.N) for (const b of P.N) if (!libre && a.id !== b.id && !pris.has(a.id + '>' + b.id)) libre = [a.id, b.id]; return { s: e.s, t: e.t, p: (e.p.match(/\d+/) || [''])[0], libre }; });
  await page.click('#listeDiagrammes button[data-action="parefeu"]');
  await page.waitForSelector('#pfCsv');
  await page.fill('#pfCsv', `source;destination;port;protocole;action\n${paire.s};${paire.t};1-65535;;allow\n${paire.libre[0]};${paire.libre[1]};4444;tcp;allow\nINCONNU;${paire.t};1;tcp;allow`);
  await page.click('#pfComparer');
  await page.waitForFunction(() => /règle\(s\) après regroupement/.test(document.getElementById('pfEtat')?.textContent || ''));
  const pf = await page.evaluate(() => ({ texte: document.getElementById('pfResultat').textContent, cases: document.querySelectorAll('#pfResultat input[type=checkbox]').length, bouton: !!document.getElementById('pfAppliquer') }));
  verifier(/Hors schéma \(1\)/.test(pf.texte) && /Confirmés \(/.test(pf.texte) && /Extrémités non reconnues \(1\)/.test(pf.texte) && /4444/.test(pf.texte) && pf.cases >= 1 && pf.bouton, 'pare-feu : écarts rangés, hors schéma proposé, extrémité inconnue signalée');
  await page.evaluate(() => [...document.querySelectorAll('.adlg')].pop().close());
  await page.click('#btnActifs');
  await page.waitForSelector('#tableActifs tbody tr');
  verifier(await page.evaluate(id => [...document.querySelectorAll('#tableActifs tbody tr td:first-child')].some(td => td.textContent === id), paire.s), 'référentiel : les cartes du projet, avec leurs diagrammes');
  await page.evaluate(() => [...document.querySelectorAll('.adlg')].pop().close());
  await page.click('.adlg .tete button');
  await page.waitForFunction(() => window.__arch && document.getElementById('projSel')?.selectedOptions[0]?.textContent.includes('Schéma principal') && !document.querySelector('.adlg'));
  verifier(true, 'diagrammes : le nouveau nom est dans le sélecteur après la fermeture');
  await page.click('#menuPlus > summary');
  await page.click('#btnSuppr');
  await page.waitForFunction(() => document.querySelector('#aecran .pj-vide p')?.textContent.includes('pas encore de diagramme'));
  verifier(true, 'suppression du diagramme : projet vide');
  // Renommer le projet, depuis le projet vide puis depuis la liste
  const nomAvant = await page.textContent('#aecran h1');
  await page.click('#btnRenommerProjet');
  await page.fill('#champNomProjet', 'Projet renommé');
  await page.click('.adlg button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Projet renommé');
  await page.waitForSelector('.adlg', { state: 'detached' }); // la fenêtre se retire à son événement « close », juste après
  verifier(nomAvant !== 'Projet renommé' && !(await page.$('.adlg')), 'projet renommé depuis l’écran du projet');
  await page.evaluate(() => { location.hash = 'projets'; });
  await page.waitForSelector('#aecran .plcard a.plname');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/projets.png' });
  const liste = await page.evaluate(() => { const c = document.querySelector('#aecran .plcard'); return { titres: [...document.querySelectorAll('#aecran .plcard a.plname')].map(a => a.textContent), globe: c.querySelectorAll('.vignette svg.globe path.grat').length > 8, planche: c.querySelector('.vignette .pl').textContent, coord: c.querySelector('.vignette .coord').textContent,
    entete: document.querySelector('#aecran .pj-head h1').textContent + '|' + document.getElementById('compteurProjets').textContent, modele: !!document.getElementById('btnModeleProjets2'), anciens: document.querySelectorAll('#aecran .stamp, #aecran .scale-rule, #aecran .cartouche, #aecran .plate').length,
    filtres: [...document.querySelectorAll('#barreLaterale [data-filtre]')].map(b => b.textContent + ':' + b.getAttribute('aria-pressed')).join('|'), cote: document.getElementById('barreLaterale').getBoundingClientRect().width, segFiltres: getComputedStyle(document.querySelector('#aecran .pj-filtres')).display, compte: document.querySelector('#barreLaterale .side-user .qui').textContent,
    avatars: c.querySelector('.avatars').getAttribute('aria-label') + '|' + [...c.querySelectorAll('.avatars span')].map(x => x.textContent).join(','), pastilles: [...c.querySelectorAll('.chipm')].map(x => x.textContent).join('|'), ctx: getComputedStyle(document.getElementById('appbar')).display, ajout: !!document.querySelector('#aecran .plcard.add'), debord: document.documentElement.scrollWidth > innerWidth }; });
  verifier(liste.titres.includes('Projet renommé') && liste.globe && liste.planche === '01' && /^\d{2}°[NS] · \d{3}°[EO]$/.test(liste.coord), 'mes projets : carte avec son globe, son numéro et ses coordonnées');
  verifier(liste.entete === 'Mes projets|1 projet' && liste.modele && liste.ctx === 'none' && liste.ajout && !liste.debord && !liste.anciens, 'mes projets : en-tête, compteur, modèle, tuile d’ajout, aucune barre du schéma, plus de planche ni de tampon');
  verifier(liste.filtres === 'Tous les projets1:true|Les miens1:false|Partagés avec moi0:false' && liste.cote === 248 && liste.segFiltres === 'none' && liste.compte.includes('Alice'), 'mes projets : barre latérale avec filtres comptés et carte du compte');
  verifier(/^1 membre : Alice\|A/.test(liste.avatars) && /^\d+ diagrammes?\|Modifié le /.test(liste.pastilles), 'mes projets : avatars des membres et pastilles de la carte');
  // Filtre « Partagés avec moi » : rien, puis retour ; Ctrl K mène à la recherche
  await page.click('#barreLaterale [data-filtre=partages]');
  verifier((await page.textContent('#aucunProjet h2')) === 'Aucun projet dans ce filtre.' && (await page.getAttribute('#barreLaterale [data-filtre=partages]', 'aria-pressed')) === 'true', 'mes projets : filtre « Partagés avec moi »');
  await page.click('#barreLaterale [data-filtre=tous]');
  await page.keyboard.press('Control+k');
  verifier((await page.evaluate(() => document.activeElement.id)) === 'rechercheProjets', 'mes projets : Ctrl K mène à la recherche');
  // Sous 900 px : la barre latérale devient une barre du haut, les filtres un contrôle segmenté
  await page.setViewportSize({ width: 800, height: 900 });
  const etroitP = await page.evaluate(() => ({ cote: getComputedStyle(document.getElementById('barreLaterale')).display, haut: getComputedStyle(document.querySelector('#aecran .topbar')).display, seg: getComputedStyle(document.querySelector('#aecran .pj-filtres')).display, debord: document.documentElement.scrollWidth > innerWidth }));
  verifier(etroitP.cote === 'none' && etroitP.haut === 'flex' && etroitP.seg !== 'none' && !etroitP.debord, 'mes projets : sous 900 px, barre du haut et filtres segmentés');
  await page.setViewportSize({ width: 1400, height: 1000 });
  // Renommer sur place : menu de la carte, puis Entrée
  await page.click('#aecran .plcard .plmenu summary');
  await page.click('#aecran .plcard [data-action=renommer]');
  await page.fill('#aecran .plcard .fld input', 'Réseau du siège');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#aecran .plcard a.plname')?.textContent === 'Réseau du siège');
  const coordApres = await page.textContent('#aecran .plcard .vignette .coord');
  verifier(coordApres === liste.coord, 'renommer sur place : Entrée valide, les coordonnées du projet ne changent pas');
  await page.click('#aecran .plcard .plmenu summary');
  await page.click('#aecran .plcard [data-action=renommer]');
  await page.fill('#aecran .plcard .fld input', 'Nom abandonné');
  await page.keyboard.press('Escape');
  verifier((await page.textContent('#aecran .plcard a.plname')) === 'Réseau du siège', 'renommer sur place : Échap annule');
  // Paramètres du projet : description et mention de diffusion, en tampon sur la carte
  await page.click('#aecran .plcard .plmenu summary');
  await page.click('#aecran .plcard [data-action=parametres]');
  verifier(await page.isDisabled('#btnSupprimerProjet'), 'paramètres du projet : la suppression attend le nom du projet');
  await page.fill('#confirmeSuppression', 'Réseau du siège');
  verifier((await page.isEnabled('#btnSupprimerProjet')) && (await page.isEnabled('#btnViderProjet')), 'paramètres du projet : le nom saisi active « Vider » et « Supprimer »');
  await page.fill('#confirmeSuppression', '');
  await page.fill('.adlg input[name=description]', 'Flux et architecture du siège');
  await page.fill('.adlg input[name=diffusion]', 'DIFFUSION RESTREINTE');
  await page.click('.adlg button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#aecran .plcard .pldesc')?.textContent === 'Flux et architecture du siège');
  verifier((await page.textContent('#aecran .plcard .vignette .badge-dif')) === 'DIFFUSION RESTREINTE' && !!(await page.$('#aecran .plcard .badge-dif svg')) && (await page.textContent('#aecran .plcard .sr-only')).includes('DIFFUSION RESTREINTE'), 'paramètres du projet : description mise à jour, mention de diffusion en badge avec cadenas, lisible par un lecteur d’écran');
  // Recherche, vue liste, thème sombre
  await page.fill('#rechercheProjets', 'introuvable');
  verifier((await page.textContent('#aucunProjet h2')) === 'Aucun projet ne correspond à « introuvable ».' && !(await page.$('#aecran .plcard')), 'mes projets : recherche sans résultat');
  await page.fill('#rechercheProjets', 'siege');
  verifier((await page.$$eval('#aecran .plcard:not(.add)', l => l.length)) === 1, 'mes projets : recherche sans tenir compte des accents');
  await page.fill('#rechercheProjets', '');
  await page.click('#aecran .seg [data-v=liste]');
  verifier((await page.$$eval('#tableProjets tbody tr', l => l.length)) === 1 && (await page.$$eval('#tableProjets thead th[scope=col]', l => l.length)) === 6 && !!(await page.$('#tableProjets caption')) && (await page.getAttribute('#aecran .seg [data-v=liste]', 'aria-checked')) === 'true', 'mes projets : vue liste');
  await page.reload();
  await page.waitForSelector('#tableProjets tbody tr');
  verifier((await page.textContent('#tableProjets tbody a')) === 'Réseau du siège', 'le nouveau nom est enregistré ; la vue liste est retenue');
  await page.click('#aecran .seg [data-v=cartes]');
  await page.click('#menuCompte summary'); await page.click('#btnTheme');
  await page.waitForFunction(() => document.body.classList.contains('dark') && document.querySelector('#aecran .plcard'));
  const sombre = await page.evaluate(() => ({ fond: getComputedStyle(document.querySelector('#aecran .plcard')).backgroundColor, texte: getComputedStyle(document.querySelector('#aecran .plname')).color }));
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/projets-sombre.png' });
  verifier(sombre.fond === 'rgb(14, 23, 38)' && sombre.texte === 'rgb(238, 242, 248)', 'thème sombre : activé depuis le menu du compte');
  await page.click('#menuCompte summary');
  verifier((await page.getAttribute('#btnTheme', 'aria-checked')) === 'true', 'thème sombre : l’interrupteur dit son état');
  verifier((await page.getAttribute('.adlg, #menuCompte', 'id')) === 'menuCompte', 'menu du compte ouvert');
  await page.click('#btnTheme');
  await page.waitForFunction(() => !document.body.classList.contains('dark'));
  // Nouveau projet : fenêtre avec aperçu du signe
  await page.click('#btnNouveauProjet');
  await page.fill('#np-nom', 'Agence du nord'); await page.fill('#np-desc', 'Liaisons entre le siège et les agences.');
  const apercu = await page.evaluate(() => ({ legende: document.querySelector('#dlgNouveauProjet .signe b').textContent, compteur: document.querySelector('#np-desc-aide').textContent, max: document.getElementById('np-desc').maxLength }));
  verifier(/^Planche 02 · \d{2}°[NS] · \d{3}°[EO]$/.test(apercu.legende) && apercu.compteur.includes('39 / 160') && apercu.max === 160, 'nouveau projet : aperçu du signe, compteur de la description');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('dlgNouveauProjet'));
  await page.click('#menuCompte summary');
  await page.click('#btnDeconnexion');
  await page.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Connectez-vous à Atlas');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/connexion.png' });
  await page.fill('input[name=email]', 'alice@exemple.tg'); await page.fill('input[name=motDePasse]', 'mauvais-mot-de-passe');
  await page.click('#aecran button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#aecran .alert.dng[role=alert]')?.textContent.includes('incorrect'));
  verifier(!(await page.isDisabled('#cx-motDePasse')) && !!(await page.$('#btnBasculeCompte')) && !!(await page.$('#btnOubli')), 'déconnexion, puis mauvais mot de passe refusé : bandeau d’erreur, champs de nouveau actifs ; inscription et mot de passe oublié proposés');
  await page.fill('input[name=motDePasse]', 'un-mot-de-passe-long');
  await page.click('#aecran button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Code de vérification');
  await page.fill('#champCodeA2f', '123456'); await page.click('#aecran button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#aecran .alert.dng')?.textContent.includes('Code incorrect'));
  verifier((await page.evaluate(async () => (await fetch('/api/projets')).status)) === 403, 'reconnexion : le mot de passe seul ne suffit pas');
  await page.fill('#champCodeA2f', codesSecours[0]); await page.click('#aecran button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Mes projets');
  verifier((await page.evaluate(async () => (await fetch('/api/projets')).status)) === 200, 'reconnexion : un code de secours ouvre la session');
  // Comptes : l'administrateur crée un compte valable 30 jours, puis le voit dans la liste
  await page.click('#btnComptes');
  await page.waitForSelector('#listeComptes .aligne');
  await page.fill('.adlg input[name=nom]', 'Invité'); await page.fill('.adlg input[name=email]', 'invite@exemple.tg'); await page.fill('.adlg input[name=motDePasse]', 'mot-de-passe-provisoire');
  await page.selectOption('.adlg select[aria-label="Durée de validité"]', '30');
  await page.click('.adlg form button[type=submit]');
  await page.waitForSelector('#listeComptes [data-compte="invite@exemple.tg"]');
  const invite = await page.evaluate(() => ({ ligne: document.querySelector('#listeComptes [data-compte="invite@exemple.tg"]').textContent, message: document.querySelector('.adlg .aok').textContent, moi: document.querySelector('#listeComptes [data-compte="alice@exemple.tg"]').textContent }));
  verifier(/Valide jusqu’au \d{2}\/\d{2}\/\d{4}/.test(invite.ligne) && invite.ligne.includes('à configurer') && invite.message.includes('valide jusqu’au') && invite.moi.includes('Votre compte') && invite.moi.includes('Sans limite'), 'comptes : compte créé avec une validité de 30 jours, visible dans la liste');
  const inv = '#listeComptes [data-compte="invite@exemple.tg"]';
  await page.click(inv + ' > summary');
  await page.click(inv + ' button:has-text("Désactiver")');
  await page.waitForFunction(() => document.querySelector('#listeComptes [data-compte="invite@exemple.tg"]')?.textContent.includes('Désactivé'));
  verifier(await page.evaluate(() => document.querySelector('#listeComptes [data-compte="invite@exemple.tg"]').open), 'comptes : désactivation depuis la liste, la fiche reste ouverte');
  await page.click(inv + ' button:has-text("Réactiver")');
  await page.waitForSelector(inv + ' button:has-text("Désactiver")');
  // Plafonds de ce compte : la consommation s'affiche, l'administrateur fixe un plafond, le mot « Plein » le dit
  verifier(await page.evaluate(() => { const f = document.querySelector('#listeComptes [data-compte="invite@exemple.tg"] [data-plafonds]'); return !!f && f.querySelectorAll('[data-quota]').length === 4 && f.querySelector('input[data-plafond=projets]').placeholder === '10'; }), 'plafonds : consommation et valeurs de l’instance affichées pour un compte');
  await page.fill(inv + ' input[data-plafond=projets]', '0');
  await page.click(inv + ' [data-action=plafonds]');
  await page.waitForFunction(() => document.getElementById('messageComptes')?.textContent.includes('Plafonds de invite@exemple.tg enregistrés'));
  verifier(await page.evaluate(() => { const f = document.querySelector('#listeComptes [data-compte="invite@exemple.tg"]'); return f.querySelector('[data-quota=projets]').textContent.includes('Plein') && f.querySelector('input[data-plafond=projets]').value === '0' && f.textContent.includes('Plafond proche'); }), 'plafonds : un plafond fixé par l’administrateur, signalé par un mot et pas seulement une couleur');
  // Rôle d'administrateur, mot de passe provisoire, suppression
  await page.click(inv + ' [data-action=admin]');
  await page.waitForFunction(() => document.querySelector('#listeComptes [data-compte="invite@exemple.tg"] .tag')?.textContent === 'Administrateur');
  await page.click(inv + ' [data-action=admin]');
  await page.waitForFunction(() => ![...document.querySelectorAll('#listeComptes [data-compte="invite@exemple.tg"] .tag')].some(t => t.textContent === 'Administrateur'));
  verifier(true, 'comptes : rôle d’administrateur donné puis retiré');
  await page.fill(inv + ' input[type=text]', 'nouveau-provisoire-1');
  await page.click(inv + ' [data-action=mdp]');
  await page.waitForFunction(() => document.getElementById('messageComptes')?.textContent.includes('remplacé'));
  const inviteConnecte = await page.evaluate(async () => (await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ email: 'invite@exemple.tg', motDePasse: 'nouveau-provisoire-1' }) })).status);
  verifier(inviteConnecte === 200, 'comptes : le mot de passe provisoire fixé par l’administrateur ouvre la connexion');
  await page.click(inv + ' [data-action=supprimer]');
  await page.waitForFunction(() => !document.querySelector('#listeComptes [data-compte="invite@exemple.tg"]'));
  verifier((await page.textContent('#messageComptes')).includes('supprimé'), 'comptes : compte supprimé');
  await page.click('.adlg .tete button');
  // Mon compte : mot de passe et codes de secours
  await page.click('#menuCompte summary'); await page.click('#btnMonCompte');
  await page.waitForSelector('.adlg input[name=actuel]');
  verifier((await page.textContent('.adlg')).includes('Compte administrateur : aucun plafond.'), 'plafonds : « Mon compte » dit qu’un administrateur n’en a pas');
  await page.fill('.adlg input[name=actuel]', 'pas-le-bon-mot-de-passe'); await page.fill('.adlg input[name=nouveau]', 'un-nouveau-mot-de-passe');
  await page.click('.adlg form:has(input[name=actuel]) button[type=submit]');
  await page.waitForFunction(() => document.querySelector('.adlg form .aerr')?.textContent.includes('actuel incorrect'));
  verifier(!!(await page.$('#codeRenouveler')), 'mon compte : le mot de passe actuel est exigé ; les codes de secours peuvent être refaits');
  await page.click('.adlg .tete button');

  // ----- Aide : le guide d'utilisation, mis en page dans le site -----
  await page.evaluate(() => { location.hash = 'aide'; });
  await page.waitForSelector('#aide article h1');
  const aide = await page.evaluate(() => ({ titre: document.querySelector('#aide h1').textContent, sommaire: document.querySelectorAll('#aide nav a').length, sections: document.querySelectorAll('#aide article h2').length, tableaux: document.querySelectorAll('#aide table').length, codes: document.querySelectorAll('#aide code').length,
    brut: /\*\*|^\s*#|\|---/m.test(document.querySelector('#aide article').textContent), entetes: [...document.querySelectorAll('#aide th')].every(th => th.getAttribute('scope') === 'col') }));
  verifier(aide.titre === "Guide d'utilisation d'Atlas" && aide.sommaire === aide.sections && aide.sections >= 10 && aide.tableaux >= 8 && aide.codes > 10 && !aide.brut && aide.entetes, 'aide : le guide est mis en page (titres, sommaire, tableaux), sans marque Markdown visible');
  await page.click('#aide nav a:nth-of-type(3)');
  verifier((await page.evaluate(() => document.activeElement.tagName + '|' + location.hash)) === 'H2|#aide', 'aide : un lien du sommaire mène à sa section sans quitter la page');
  verifier((await fetch(url + '/guide.md')).status === 200, 'aide : le guide est servi par le site');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/aide.png' });
  await page.evaluate(() => { location.hash = 'projets'; });
  await page.waitForSelector('#aecran .plcard');
  // ----- Agents : prompt à copier, jeton d'accès, puis un « agent » crée un diagramme par l'API -----
  await page.click('#lienAgents');
  await page.waitForSelector('#promptAgent');
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/agents.png', fullPage: true });
  const prompt = await page.textContent('#promptAgent');
  verifier(prompt.includes(url + '/agents.md') && prompt.includes('ATLAS_JETON') && !/atlas_[A-Za-z0-9_-]{20}/.test(prompt) && (await page.textContent('#listeJetons')).includes('Aucun jeton'), 'agents : le prompt porte l’adresse du site et aucun secret');
  await page.fill('#aecran input[name=nom]', 'Robot de test');
  await page.selectOption('#aecran select[name=ecriture]', '1');
  await page.click('#aecran form button[type=submit]');
  await page.waitForSelector('#secretJeton');
  const secret = await page.textContent('#secretJeton');
  verifier(/^atlas_[A-Za-z0-9_-]{43}$/.test(secret) && (await page.textContent('#listeJetons')).includes('Robot de test') && !(await page.textContent('#listeJetons')).includes(secret), 'agents : jeton créé, affiché une seule fois, absent de la liste');
  const agent = async (methode, chemin, corps) => { const r = await fetch(url + chemin, { method: methode, headers: { authorization: 'Bearer ' + secret, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps ? JSON.stringify(corps) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (x) {} return { statut: r.status, corps: j, texte: t }; };
  verifier((await fetch(url + '/agents.md')).status === 401, 'agents : sans jeton, le guide n’est pas servi');
  const guide = await fetch(url + '/agents.md', { headers: { authorization: 'Bearer ' + secret } });
  const texteGuide = await guide.text();
  verifier(guide.status === 200 && /markdown/.test(guide.headers.get('content-type')) && texteGuide.startsWith('# Atlas pour les agents'), 'agents : le guide est servi par le site');
  const exemple = JSON.parse(texteGuide.match(/```json\n([\s\S]*?)\n```/)[1]);
  const droits = await agent('GET', '/api/session');
  verifier(droits.corps.jeton.ecriture === true && droits.corps.jeton.projet === null && droits.corps.utilisateur.admin === false, 'agent : il connaît ses droits');
  const cible = (await agent('GET', '/api/projets')).corps.projets[0];
  const controle = await agent('POST', '/api/diagrammes/controler', { nom: 'Exemple du guide', contenu: exemple });
  const cree = await agent('POST', `/api/projets/${cible.id}/diagrammes`, { nom: 'Exemple du guide', contenu: exemple, commentaire: 'créé par un agent' });
  verifier(controle.corps.valide === true && cree.statut === 201, 'agent : l’exemple du guide est contrôlé puis enregistré');
  verifier((await agent('DELETE', `/api/diagrammes/${cree.corps.diagramme.id}`)).statut === 403, 'agent : il ne peut rien supprimer');
  await page.evaluate(id => { location.hash = id; }, cree.corps.diagramme.id);
  await page.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length === 4);
  const vu = await page.evaluate(() => ({ liens: document.querySelectorAll('#svg path.edge').length, simulations: document.querySelectorAll('#menuSim .sbtn[data-k]').length, nom: window.__arch.P.nom }));
  verifier(vu.liens === 3 && vu.simulations === 1 && vu.nom === 'Exemple du guide', 'le diagramme créé par l’agent s’affiche : 4 cartes, 3 liens, 1 simulation');
  await page.evaluate(() => { location.hash = 'agents'; });
  await page.waitForSelector('#listeJetons [data-jeton="Robot de test"]');
  verifier(/dernier usage/.test(await page.textContent('#listeJetons')), 'agents : la liste montre le dernier usage du jeton');
  await page.click('#listeJetons [data-jeton="Robot de test"] button');
  await page.waitForFunction(() => document.getElementById('listeJetons')?.textContent.includes('Aucun jeton'));
  verifier((await agent('GET', '/api/projets')).statut === 401, 'agents : un jeton révoqué est refusé tout de suite');
  // ----- Connecteur MCP : l'application s'inscrit, la personne accorde l'accès sur le site, l'application appelle /mcp -----
  verifier((await page.textContent('#adresseMcp')) === url + '/mcp', 'agents : l’adresse du connecteur MCP est donnée');
  const { createHash, randomBytes } = await import('node:crypto');
  const retourOAuth = url + '/sante', verificateurOAuth = randomBytes(40).toString('base64url');
  const inscrit = await (await fetch(url + '/oauth/clients', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude de test', redirect_uris: [retourOAuth] }) })).json();
  const demandeOAuth = new URLSearchParams({ response_type: 'code', client_id: inscrit.client_id, redirect_uri: retourOAuth, code_challenge: createHash('sha256').update(verificateurOAuth).digest('base64url'), code_challenge_method: 'S256', state: 'etat-42' });
  await page.goto(url + '/oauth/autoriser?' + demandeOAuth);
  await page.waitForSelector('#btnAutoriser');
  const accord = await page.evaluate(() => ({ titre: document.getElementById('oa-titre').textContent, retour: document.getElementById('oa-retour').textContent, droit: document.querySelector('input[name=oa-droit]:checked').value, debord: document.documentElement.scrollWidth > innerWidth }));
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/connecteur-accord.png' });
  verifier(accord.titre.includes('« Claude de test »') && accord.retour === new URL(url).host && accord.droit === 'lecture' && !accord.debord, 'connecteur : l’écran d’accord nomme l’application et son adresse de retour ; lecture seule par défaut');
  await page.check('input[name=oa-droit][value=ecriture]');
  await page.click('#btnAutoriser');
  await page.waitForURL(u => u.pathname === '/sante');
  const revenu = new URL(page.url());
  verifier(revenu.searchParams.get('state') === 'etat-42' && !!revenu.searchParams.get('code'), 'connecteur : après l’accord, retour à l’application avec un code');
  const jetonsOAuth = await (await fetch(url + '/oauth/jeton', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: revenu.searchParams.get('code'), redirect_uri: retourOAuth, client_id: inscrit.client_id, code_verifier: verificateurOAuth }) })).json();
  const mcp = async (methode, params) => (await fetch(url + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + jetonsOAuth.access_token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: methode, params }) }));
  const outilsMcp = (await (await mcp('tools/list')).json()).result.tools.map(o => o.name);
  const projetsMcp = JSON.parse((await (await mcp('tools/call', { name: 'lister_projets', arguments: {} })).json()).result.content[0].text);
  verifier(outilsMcp.length === 38 && projetsMcp.projets.length > 0, 'connecteur : le jeton obtenu ouvre /mcp (trente-huit outils, projets lus)');
  // Refus : retour à l'application avec une erreur, sans code
  await page.goto(url + '/oauth/autoriser?' + demandeOAuth);
  await page.waitForSelector('#btnRefuser'); await page.click('#btnRefuser');
  await page.waitForURL(u => u.pathname === '/sante');
  verifier(new URL(page.url()).searchParams.get('error') === 'access_denied' && !new URL(page.url()).searchParams.get('code'), 'connecteur : un refus renvoie « access_denied », sans code');
  // Une demande vers une adresse non inscrite n'est jamais suivie
  const pirate = await fetch(url + '/oauth/autoriser?' + new URLSearchParams({ ...Object.fromEntries(demandeOAuth), redirect_uri: 'https://pirate.exemple.tg/' }), { redirect: 'manual' });
  verifier(pirate.status === 400, 'connecteur : pas de redirection vers une adresse non inscrite');
  // La page « Agents » liste le connecteur ; le révoquer coupe l'accès
  // Tableau de bord : un tableau par projet, des totaux, le nom des projets jamais traduit
  await page.goto(url + '/#projets'); await page.click('#lienTableau'); await page.waitForSelector('#ecranTableau table');
  const tdb = await page.evaluate(() => ({ h: document.querySelector('#ecranTableau h1').textContent, tables: document.querySelectorAll('#ecranTableau table').length, totaux: document.querySelectorAll('.tdb-chiffre').length, liens: [...document.querySelectorAll('#ecranTableau tbody a')].every(a => /^#[0-9a-f-]{36}$/.test(a.getAttribute('href'))) }));
  verifier(tdb.h === 'Tableau de bord' && tdb.tables >= 1 && tdb.totaux === 6 && tdb.liens, 'tableau de bord : un tableau par projet, six totaux, chaque diagramme mène à son éditeur ' + JSON.stringify(tdb));
  await page.goto(url + '/#agents');
  await page.waitForSelector('#listeJetons [data-jeton="Connecteur · Claude de test"]');
  await page.click('#listeJetons [data-jeton="Connecteur · Claude de test"] button');
  await page.waitForFunction(() => document.getElementById('listeJetons')?.textContent.includes('Aucun jeton'));
  verifier((await mcp('ping')).status === 401, 'connecteur : révoqué depuis la page « Agents », il est refusé tout de suite');
  // ----- Assistant : réglé par l'administrateur, il crée un projet en conversation -----
  await page.goto(url + '/#projets'); await page.waitForSelector('#btnReglagesAssistant');
  verifier(!(await page.$('#btnAssistant')), 'assistant : absent tant qu’il n’est pas activé');
  await page.click('#btnReglagesAssistant'); await page.waitForSelector('#asFournisseur');
  verifier(/fournie par la configuration du serveur \(…dele\)/.test(await page.textContent('#asEtatCle')) && (await page.isDisabled('#asCle')), 'assistant : la clé du serveur est signalée par ses derniers caractères, jamais affichée');
  await page.selectOption('#asFournisseur', 'compatible'); await page.fill('#asModele', 'modele-de-test'); await page.check('#asActif');
  await page.click('.adlg button[type=submit]');
  await page.waitForFunction(() => document.getElementById('messageAssistant')?.textContent.includes('L’assistant est actif'));
  await page.reload(); await page.waitForSelector('#btnAssistant');
  await page.click('#btnAssistant'); await page.waitForSelector('#assistantSaisie');
  verifier((await page.evaluate(() => document.activeElement.id)) === 'assistantSaisie' && (await page.getAttribute('#btnAssistant', 'aria-expanded')) === 'true' && /ne peut rien supprimer/.test(await page.textContent('#assistantFil')) && (await page.isVisible('#assistantNouveau')) && (await page.isVisible('#assistantPanneau [aria-label="Fermer l’assistant"]')), 'assistant : le panneau s’ouvre sur la saisie, dit ses limites, et montre son en-tête (nouvelle conversation, fermer)');
  await page.fill('#assistantSaisie', 'Crée un projet pour la paie.'); await page.keyboard.press('Enter');
  await page.waitForSelector('#assistantRecharger');
  const convo = await page.evaluate(() => ({ bulles: [...document.querySelectorAll('#assistantFil .as-msg')].map(b => b.className.replace('as-msg ', '') + ':' + b.textContent), actions: [...document.querySelectorAll('#assistantFil .as-action')].map(a => a.textContent), liens: [...document.querySelectorAll('#assistantFil a')].map(a => a.getAttribute('href')), html: document.querySelectorAll('#assistantFil script, #assistantFil img').length }));
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/assistant.png' });
  verifier(convo.bulles[0] === 'moi:Vous : Crée un projet pour la paie.' && convo.bulles[1] === 'lui:Assistant : Je crée le projet.' && /Le projet « Paie » est créé/.test(convo.bulles[2]) && convo.actions[0].startsWith('✓ Projet créé') && convo.liens.every(l => l.startsWith(url + '/#projet/')) && convo.liens.length === 2 && !convo.html, 'assistant : la conversation montre le texte, l’action faite et le lien du projet');
  const paie = await page.evaluate(async () => (await (await fetch('/api/projets')).json()).projets.find(p => p.nom === 'Paie'));
  verifier(paie && paie.role === 'proprietaire' && paie.description === 'Créé par l’assistant.', 'assistant : le projet existe et appartient à la personne');
  const premier = demandesModele[0];
  verifier(premier.chemin === '/v1/chat/completions' && premier.autorisation === 'Bearer cle-de-test-du-modele' && premier.corps.model === 'modele-de-test' && premier.corps.tools.some(t => t.function.name === 'ajouter_carte') && !premier.corps.tools.some(t => /avis/.test(t.function.name)) && premier.corps.messages[0].role === 'system' && /Écran de la personne/.test(premier.corps.messages[1].content) === false, 'assistant : le fournisseur reçoit le modèle choisi, les outils d’Atlas et les consignes');
  // Un schéma depuis une photo : l'image est réduite dans le navigateur, jointe au message, puis oubliée
  const tableau = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2400, 1200); g.lineWidth = 6; g.strokeRect(200, 300, 600, 300); g.strokeRect(1500, 300, 600, 300); g.beginPath(); g.moveTo(800, 450); g.lineTo(1500, 450); g.stroke(); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await page.setInputFiles('#assistantFichier', { name: 'tableau-blanc.png', mimeType: 'image/png', buffer: tableau });
  await page.waitForSelector('#assistantImage:not([hidden])');
  verifier(/Image jointe : tableau-blanc\.png/.test(await page.textContent('#assistantImage')) && (await page.getAttribute('#assistantJoindre', 'aria-label')).startsWith('Joindre une image'), 'assistant : l’image choisie est annoncée, avec un bouton pour la retirer');
  await page.click('#assistantRetirer');
  verifier(await page.isHidden('#assistantImage'), 'assistant : « Retirer » enlève l’image');
  await page.setInputFiles('#assistantFichier', { name: 'tableau-blanc.png', mimeType: 'image/png', buffer: tableau });
  await page.waitForSelector('#assistantImage:not([hidden])');
  const avantImage = demandesModele.length;
  await page.click('#assistantEnvoyer');
  await page.waitForFunction(() => [...document.querySelectorAll('#assistantFil .as-msg.lui')].some(b => /Image reçue/.test(b.textContent)));
  const photo = demandesModele[avantImage].corps.messages.at(-1), dims = await page.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, photo.content[1].image_url.url);
  verifier(photo.role === 'user' && photo.content[0].text.startsWith('Dessine ce schéma dans Atlas.') && /^data:image\/jpeg;base64,/.test(photo.content[1].image_url.url) && dims[0] === 1568 && dims[1] === 784, 'assistant : la photo part au modèle en JPEG réduit (' + dims.join(' × ') + '), avec une demande par défaut');
  verifier(await page.evaluate(() => document.getElementById('assistantImage').hidden && [...document.querySelectorAll('#assistantFil .as-msg.moi .as-joint')].length === 1 && !/base64/.test(sessionStorage.getItem(Object.keys(sessionStorage).find(k => k.startsWith('atlas.assistant.'))))), 'assistant : la bulle signale l’image jointe ; rien n’en est gardé dans le navigateur');
  await page.waitForSelector('#assistantSaisie:not([disabled])');
  await page.focus('#assistantSaisie');
  await page.keyboard.press('Escape');
  verifier((await page.isHidden('#assistantPanneau')) && (await page.evaluate(() => document.activeElement.id)) === 'btnAssistant', 'assistant : Échap ferme le panneau et rend le focus au bouton');
  await page.evaluate(async id => { await fetch('/api/projets/' + id, { method: 'DELETE' }); }, paie.id);
  // ----- TLP:RED : filigrane nominatif sur le schéma -----
  const rougeId = await page.evaluate(async () => { const p = (await (await fetch('/api/projets')).json()).projets.find(x => x.diagrammes > 0); await fetch('/api/projets/' + p.id, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ diffusion: 'TLP:RED' }) }); return p.id; });
  await page.goto(url + '/#projet/' + rougeId); await page.waitForFunction(() => window.__arch && document.getElementById('afiligrane'));
  const fili = await page.evaluate(() => { const f = document.getElementById('afiligrane'), s = getComputedStyle(f); return { texte: f.dataset.texte, clics: s.pointerEvents, cache: f.getAttribute('aria-hidden'), fond: s.backgroundImage.startsWith('url("data:image/svg+xml') }; });
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/filigrane.png' });
  verifier(/^Alice · alice@exemple\.tg · \d{2}\/\d{2}\/\d{4} · TLP:RED$/.test(fili.texte) && fili.clics === 'none' && fili.cache === 'true' && fili.fond, 'TLP:RED : filigrane au nom de la personne, sans gêner les clics ni le lecteur d’écran');
  const partageRouge = await page.evaluate(async id => (await fetch('/api/projets/' + id + '/partages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, rougeId);
  verifier(partageRouge === 403, 'TLP:RED : pas de lien de partage');
  await page.evaluate(async id => { await fetch('/api/projets/' + id, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ diffusion: '' }) }); }, rougeId);
  await page.goto(url + '/#projets'); await page.waitForSelector('#aecran .plcard');
  verifier(!(await page.$('#afiligrane')), 'TLP:RED : le filigrane disparaît hors du projet');
  // ----- Support et avis : un bouton en bas de chaque écran -----
  await page.goto(url + '/#projets'); await page.waitForSelector('#btnSupport');
  const bas = await page.evaluate(() => { const r = document.getElementById('btnSupport').getBoundingClientRect(); return { bas: innerHeight - r.bottom, droite: innerWidth - r.right, fixe: getComputedStyle(document.getElementById('asupport')).position }; });
  await page.click('#btnSupport');
  const wa = await page.getAttribute('#lienWhatsapp', 'href');
  verifier(bas.fixe === 'fixed' && bas.bas < 30 && bas.droite < 30 && wa.startsWith('https://wa.me/22890000000?text=') && (await page.getAttribute('#lienWhatsapp', 'rel')).includes('noopener'), 'support : bouton en bas de l’écran, lien WhatsApp vers le numéro configuré');
  const signe = await page.evaluate(() => ({ bas: document.querySelector('#apied .asigne')?.textContent, lien: document.querySelector('#apied .asigne a')?.href, menu: document.querySelector('#signatureMenu .asigne')?.textContent, rel: document.querySelector('#apied .asigne a')?.rel, depot: document.querySelector('#apied .asigne a.lien-depot')?.href }));
  verifier(signe.bas === 'Conçu par hibris · ramses.dagban.tg · Code source sur GitHub' && signe.depot === 'https://github.com/hi3ris/atlas-si' && signe.lien === 'https://ramses.dagban.tg/' && signe.rel === 'noopener' && signe.menu === signe.bas, 'signature : en bas du site et dans le menu « Aide et avis », avec son lien');
  await page.keyboard.press('Escape');
  verifier(!(await page.evaluate(() => document.getElementById('asupport').open)) && (await page.evaluate(() => document.activeElement.id)) === 'btnSupport', 'support : Échap ferme le menu et rend le focus au bouton');
  await page.click('#btnSupport'); await page.click('#btnDonnerAvis');
  await page.waitForSelector('#avisTexte');
  await page.selectOption('#avisGenre', 'idee'); await page.fill('#avisTexte', 'Un raccourci pour dupliquer un projet.');
  await page.click('.adlg button[type=submit]');
  await page.waitForFunction(() => document.getElementById('messageAvis')?.textContent.includes('Merci'));
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/avis.png' });
  await page.keyboard.press('Escape'); await page.waitForSelector('.adlg', { state: 'detached' });
  await page.click('#btnAvisRecus');
  await page.waitForSelector('#listeAvis [data-avis]');
  verifier(/1 avis à traiter/.test(await page.textContent('.adlg h3')) && /Idée/.test(await page.textContent('#listeAvis')) && /Un raccourci pour dupliquer un projet\./.test(await page.textContent('#listeAvis')) && /depuis #projets/.test(await page.textContent('#listeAvis')), 'avis : enregistré, visible par l’administrateur avec son genre et sa page');
  await page.fill('#listeAvis [data-avis] input', 'Noté.'); await page.click('#listeAvis [data-avis] [data-action=traiter]');
  await page.waitForFunction(() => /0 avis à traiter · 1 déjà traité/.test(document.querySelector('.adlg h3')?.textContent || ''));
  verifier(/Traité/.test(await page.textContent('#listeAvis')), 'avis : marqué traité avec une note');
  await page.keyboard.press('Escape'); await page.waitForSelector('.adlg', { state: 'detached' });
  // Dans l'éditeur aussi, sans recouvrir un bouton
  await page.click('#aecran .plcard a.plname'); await page.waitForFunction(() => window.__arch);
  await page.waitForSelector('#btnSupport');
  const gene = await page.evaluate(() => { const r = document.getElementById('btnSupport').getBoundingClientRect(); return [...document.querySelectorAll('button, a, input, select, summary')].filter(e => !e.closest('#asupport') && e.offsetParent).filter(e => { const b = e.getBoundingClientRect(); return b.width && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; }).map(e => e.id || e.className || e.tagName); });
  if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/support-editeur.png' });
  verifier(gene.length === 0, 'support : dans l’éditeur, le bouton ne recouvre aucune commande' + (gene.length ? ' (' + gene.join(', ') + ')' : ''));
  // ----- Inscription libre : confirmation de l'adresse par courriel, validation par l'administrateur, mot de passe oublié -----
  const visiteur = await (await navigateur.newContext({ viewport: { width: 1400, height: 1000 }, bypassCSP: true })).newPage();
  visiteur.on('pageerror', e => erreurs.push(e.message));
  await visiteur.goto(url); await visiteur.waitForSelector('#btnBasculeCompte'); await visiteur.click('#btnBasculeCompte');
  await visiteur.fill('input[name=nom]', 'Karim'); await visiteur.fill('input[name=email]', 'karim@exemple.tg'); await visiteur.fill('input[name=motDePasse]', 'premier-mot-de-passe');
  await visiteur.click('#aecran button[type=submit]');
  await visiteur.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Confirmez votre adresse');
  verifier((await visiteur.evaluate(() => document.activeElement.tagName)) === 'H1' && !(await visiteur.evaluate(async () => (await fetch('/api/session')).ok)), 'inscription : la personne est invitée à confirmer son adresse, aucune session n’est ouverte');
  const lienConf = /http\S+\?confirmer=\S+/.exec(await courrielPour('karim@exemple.tg', /confirmer=/))[0];
  await visiteur.goto(lienConf);
  await visiteur.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Adresse confirmée');
  verifier(!visiteur.url().includes('confirmer') && /validation d’un administrateur/.test(await visiteur.textContent('#aecran')), 'inscription : adresse confirmée par le lien, le compte attend la validation ; le lien quitte la barre d’adresse');
  verifier(/Karim \(karim@exemple\.tg\)/.test(await courrielPour('alice@exemple.tg', /a créé un compte/)), 'inscription : l’administrateur est prévenu par courriel');
  await visiteur.click('#btnRetourConnexion');
  await visiteur.fill('input[name=email]', 'karim@exemple.tg'); await visiteur.fill('input[name=motDePasse]', 'premier-mot-de-passe'); await visiteur.click('#aecran button[type=submit]');
  await visiteur.waitForFunction(() => document.querySelector('#aecran .alert')?.textContent.includes('attend la validation'));
  verifier(true, 'inscription : pas de connexion avant la validation');
  // L'administrateur valide la demande depuis « Comptes »
  await page.goto(url + '/#projets'); await page.waitForSelector('#btnComptes'); await page.click('#btnComptes');
  await page.waitForSelector('#listeComptes [data-compte="karim@exemple.tg"]');
  const demandeK = await page.evaluate(() => ({ premier: document.querySelector('#listeComptes > *').dataset.compte, texte: document.querySelector('#listeComptes [data-compte="karim@exemple.tg"]').textContent, titre: [...document.querySelectorAll('.adlg h3')].pop().textContent }));
  verifier(demandeK.premier === 'karim@exemple.tg' && /En attente/.test(demandeK.texte) && /Adresse confirmée, à valider/.test(demandeK.texte) && /1 en attente de validation/.test(demandeK.titre), 'comptes : la demande est en tête de liste, marquée « En attente »');
  await page.click('#listeComptes [data-compte="karim@exemple.tg"] summary');
  await page.click('#listeComptes [data-compte="karim@exemple.tg"] [data-action=valider]');
  await page.waitForFunction(() => document.getElementById('messageComptes')?.textContent.includes('validé'));
  verifier(/validé votre compte/.test(await courrielPour('karim@exemple.tg', /validé/)), 'comptes : compte validé, la personne en est informée par courriel');
  // L'administrateur envoie un lien de réinitialisation ; la personne choisit son mot de passe
  await page.click('#listeComptes [data-compte="karim@exemple.tg"] [data-action=lien-mdp]');
  await page.waitForFunction(() => document.getElementById('messageComptes')?.textContent.includes('Lien de réinitialisation envoyé'));
  const lienAdmin = /http\S+\?reinitialiser=\S+/.exec(await courrielPour('karim@exemple.tg', /reinitialiser=/))[0];
  verifier(!!lienAdmin, 'comptes : lien de réinitialisation envoyé par l’administrateur');
  await page.keyboard.press('Escape');
  // Mot de passe oublié, par la personne elle-même
  await visiteur.goto(url); await visiteur.waitForSelector('#btnOubli'); await visiteur.click('#btnOubli');
  await visiteur.fill('input[name=email]', 'karim@exemple.tg'); await visiteur.click('#aecran button[type=submit]');
  await visiteur.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Vérifiez votre boîte');
  const lienMdp = /http\S+\?reinitialiser=\S+/.exec(await courrielPour('karim@exemple.tg', /reinitialiser=/))[0];
  await visiteur.goto(lienAdmin);
  await visiteur.waitForSelector('#cx-motDePasse'); await visiteur.fill('#cx-motDePasse', 'un-mot-de-passe-perdu'); await visiteur.click('#aecran button[type=submit]');
  await visiteur.waitForFunction(() => document.querySelector('#aecran .alert')?.textContent.includes('plus valable'));
  verifier(true, 'mot de passe oublié : un nouveau lien annule le précédent');
  await visiteur.goto(lienMdp);
  await visiteur.waitForSelector('#cx-motDePasse'); await visiteur.fill('#cx-motDePasse', 'second-mot-de-passe'); await visiteur.click('#aecran button[type=submit]');
  await visiteur.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Mot de passe changé');
  if (process.env.ATLAS_CAPTURES) await visiteur.screenshot({ path: process.env.ATLAS_CAPTURES + '/mot-de-passe-change.png' });
  await visiteur.click('#btnRetourConnexion');
  await visiteur.fill('input[name=email]', 'karim@exemple.tg'); await visiteur.fill('input[name=motDePasse]', 'second-mot-de-passe'); await visiteur.click('#aecran button[type=submit]');
  await visiteur.waitForFunction(() => document.querySelector('#aecran h1')?.textContent === 'Protégez votre compte');
  verifier(true, 'mot de passe oublié : le nouveau mot de passe ouvre la connexion, la double authentification reste à faire');
  await visiteur.close();
  verifier(erreurs.length === 0, 'aucune erreur JS' + (erreurs.length ? ' : ' + erreurs.join(' | ') : ''));
} finally {
  await navigateur.close();
  serveur.kill(); smtp.close(); fauxModele.close();
}
console.log(echecs ? `\n${echecs} échec(s)` : '\nserveur de bout en bout : OK');
process.exit(echecs ? 1 : 0);
