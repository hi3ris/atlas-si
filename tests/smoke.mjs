// Test de bout en bout (CI) : chaque projet s'affiche sans erreur JS et ses vues répondent.
// Usage : npm i --no-save playwright@1.49.1 && npx playwright install --with-deps chromium && node tests/smoke.mjs
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(join(racine, 'index.html')).href;
const navigateur = await chromium.launch();
const page = await navigateur.newPage({ viewport: { width: 1400, height: 1000 } });
const erreurs = [];
page.on('pageerror', e => erreurs.push(e.message));
page.on('console', m => { if (m.type() === 'error') erreurs.push(m.text()); });

await page.goto(url);
const slugs = await page.evaluate(() => window.PROJETS.map(p => p.slug));
let echecs = 0;
const verifier = (cond, msg) => { if (!cond) { echecs++; console.error('  ✗ ' + msg); } };

for (const slug of slugs) {
  erreurs.length = 0;
  // Page vierge puis URL du projet : un changement d'ancre vers un autre projet recharge déjà la page.
  await page.goto('about:blank');
  await page.goto(`${url}#${slug}`);
  await page.waitForFunction(() => window.__arch);
  const r = await page.evaluate(async () => {
    const A = window.__arch, q = s => document.querySelectorAll(s).length, r = {};
    r.alerte = !document.getElementById('loaderr').hidden;
    r.noeuds = q('#svg .node'); r.flux = q('#svg path.edge');
    const n = document.querySelector('#svg .node'); A.selectionnerNoeud(n.dataset.id); r.listeFlux = q('#panel .frow');
    const k = document.querySelector('#svg .ehit').dataset.k; A.selectionnerFlux(k); r.ficheFlux = !!document.querySelector('#panel .pname');
    const scn = document.querySelector('.sbtn[data-k]'); if (scn) { scn.click(); await new Promise(f => setTimeout(f, 300)); r.simulation = !!document.querySelector('#panel .sstep'); A.clearScenario(); } else r.simulation = true;
    A.choisirOnglet('merged'); A.dessinerSurcouche(); r.cartes = q('#viewMerged .acard');
    A.choisirVue('phy'); r.serveurs = q('#archPhy .pnode');
    A.choisirVue('log'); A.choisirOnglet('matrix'); r.matrice = document.getElementById('mxPre').textContent.length;
    A.choisirOnglet('flux'); A.reinitialiser();
    return r;
  });
  console.log(`${slug} : ${JSON.stringify(r)}`);
  verifier(!r.alerte, `${slug} : bandeau d'erreur affiché`);
  verifier(r.noeuds > 0 && r.flux > 0, `${slug} : schéma vide`);
  verifier(r.listeFlux > 0, `${slug} : l'Inspecteur ne liste pas les flux du composant`);
  verifier(r.ficheFlux, `${slug} : pas de fiche de flux`);
  verifier(r.simulation, `${slug} : la simulation ne s'affiche pas`);
  verifier(r.cartes > 0 && r.serveurs > 0, `${slug} : vue Architecture vide`);
  verifier(r.matrice > 100, `${slug} : matrice vide`);
  verifier(erreurs.length === 0, `${slug} : erreurs JS : ${erreurs.join(' | ')}`);
}

// Barre de contexte : un motif de trait par catégorie, le statut en menu, les simulations en menu
erreurs.length = 0;
await page.goto('about:blank'); await page.goto(`${url}#demo`);
await page.waitForFunction(() => window.__arch && window.__arch.P.slug === 'demo');
const ctx = await page.evaluate(() => {
  const A = window.__arch, motif = c => { const e = A.P.E.find(x => x.c === c); return e ? getComputedStyle(e._p).strokeDasharray + '/' + getComputedStyle(e._p).strokeWidth : null; };
  const cats = [...new Set(A.P.filtres.flatMap(f => f.cats || []))];
  return { cats: cats.length, motifs: new Set(cats.map(motif)).size, echantillons: document.querySelectorAll('#controls .chip svg path[stroke-dasharray]').length,
    pastillesStatut: document.querySelectorAll('#controls > .chip[data-f^="st:"]').length, menuStatut: document.querySelectorAll('#menuStatut [data-f^="st:"]').length,
    signes: document.querySelectorAll('#svg .estat').length, simulations: document.querySelectorAll('#menuSim .sbtn[data-k]').length, barre: !!document.querySelector('body > .scenariobar'),
    legende: [...document.querySelectorAll('#legend .motif')].map(x => x.textContent).join(','),
    pastille: (() => { const e = document.querySelector('#legend .sw'), c = getComputedStyle(e); return c.width + '|' + c.marginLeft + '|' + getComputedStyle(e, '::after').content; })() };
});
console.log(`contexte : ${JSON.stringify(ctx)}`);
verifier(ctx.cats === 6 && ctx.motifs === 6, 'contexte : chaque catégorie de flux doit avoir son propre motif de trait');
verifier(ctx.pastille === '14px|0px|none', 'légende : les pastilles de couche gardent leur forme (pas le style des interrupteurs)');
verifier(ctx.echantillons >= 6 && ctx.legende.startsWith('plein,tirets,tirets longs,points'), 'contexte : échantillons de trait sur les filtres et dans la légende');
verifier(ctx.pastillesStatut === 0 && ctx.menuStatut === 2 && ctx.signes === 2, 'contexte : le statut passe par un menu, et par un signe sur le trait');
verifier(ctx.simulations === 3 && !ctx.barre, 'contexte : les simulations sont dans le menu « Simuler un flux »');
// Revue des flux : la démo n'a aucune date de revue, tout est à revoir sauf fermés et internes
await page.click('#menuAffichage > summary'); await page.click('#btnRevue');
const rv = await page.evaluate(() => { const r = AtlasAnalyse.revue(window.__arch.P, {}); return { attendu: r.a_revoir.length, total: r.total, titre: document.getElementById('titreAnalyse').textContent, genre: document.querySelector('#panel .ptier').textContent, lignes: document.querySelectorAll('#panel .anliste [data-anf]').length, traits: document.querySelectorAll('#svg path.edge.hi').length, menu: document.getElementById('menuAffichage').open }; });
verifier(rv.attendu > 0 && rv.titre === rv.attendu + ' flux à revoir' && rv.genre === 'Revue des flux' && rv.lignes === rv.attendu && rv.traits >= rv.attendu && !rv.menu, 'revue : « Flux à revoir » liste et allume les flux jamais revus');
await page.click('#panel .anliste [data-anf]');
verifier(await page.evaluate(() => document.getElementById('flRevu')?.textContent === 'jamais' && !document.getElementById('titreAnalyse')), 'revue : un flux de la liste ouvre sa fiche, avec « Dernière revue »');
// Calque de marques : ce que l'historique affiche pour comparer deux versions
await page.evaluate(() => window.__arch.marquer({ genre: 'Changements', titre: 'Version 1 → version 2', sous: 'cartes +1', cartes: { WAF: '+', ABSENTE: '~' }, flux: { 'WAF>WEB': '~', 'X>Y': '+' }, aide: 'aide', listes: [{ titre: 'Cartes ajoutées', lignes: [{ carte: 'WAF', signe: '+', texte: 'Pare-feu applicatif' }] }, { titre: 'Cartes supprimées', lignes: [{ signe: '−', texte: 'Ancien <b>serveur</b>' }] }, { titre: 'Vide', lignes: [] }] }));
const mq = await page.evaluate(() => ({ marques: [...document.querySelectorAll('#svg .nbadge.marque text')].map(t => t.textContent).join(''), listes: [...document.querySelectorAll('#panel .plab')].map(x => x.textContent), fixe: document.querySelector('#panel .anfixe')?.textContent, html: !!document.querySelector('#panel .anfixe b'), traits: document.querySelectorAll('#svg path.edge.hi').length, web: document.querySelector('#svg .node[data-id="WEB"]').classList.contains('dim') }));
verifier(mq.marques === '+' && mq.listes.join('|') === 'Cartes ajoutées · 1|Cartes supprimées · 1' && /Ancien <b>serveur<\/b>/.test(mq.fixe) && !mq.html && mq.traits === 1 && !mq.web, 'calque : marques sur le schéma, listes dans le panneau, identifiants inconnus ignorés, texte échappé');
await page.click('#panel [data-act="finanalyse"]');
verifier(await page.evaluate(() => !document.querySelector('#svg .nbadge.marque') && !document.getElementById('titreAnalyse')), 'calque : « Fermer » le retire');
// Simulation animée : un SVG autonome, sans script, qui rejoue la simulation en boucle
const anime = await page.evaluate(() => { const r = window.__arch.simulationAnimee('rejeu'), d = new DOMParser().parseFromString(r.txt, 'image/svg+xml');
  return { faute: !!d.querySelector('parsererror'), etapes: r.plan.etapes.length, duree: r.plan.duree, horloge: d.querySelectorAll('#atlasHorloge').length, poses: d.querySelectorAll('set').length, paquets: d.querySelectorAll('animateMotion').length, script: d.querySelectorAll('script').length, titre: (d.querySelector('title') || {}).textContent, desc: (d.querySelector('desc') || {}).textContent || '', textes: [...d.querySelectorAll('text')].filter(t => /étape \d sur 6/.test(t.textContent)).length, bouton: !document.getElementById('btnAnime').hidden, encore: !document.getElementById('titreAnalyse') }; });
verifier(!anime.faute && anime.etapes === 6 && anime.duree > 10 && anime.horloge === 1 && anime.poses > 30 && anime.paquets >= 4 && anime.script === 0 && /simulation animée/.test(anime.titre) && /^1\. /.test(anime.desc) && anime.textes === 6 && anime.bouton, 'simulation animée : SVG valide, horloge en boucle, ' + anime.paquets + ' paquets, texte de chaque étape, aucun script');
// Simulation en GIF : une image d'ouverture puis une par étape, en boucle, lisible par le navigateur ; la simulation en cours reprend
const gif = await page.evaluate(async () => { const r = await window.__arch.simulationGif('rejeu'), o = r.octets;
  // Lecture des blocs du GIF : on compte les images et on relève leurs délais.
  let i = 13 + (o[10] & 0x80 ? 3 * (2 << (o[10] & 7)) : 0), images = 0, boucle = false; const delais = [];
  const sauter = () => { while (o[i]) i += o[i] + 1; i++; };
  while (i < o.length && o[i] !== 0x3b) {
    if (o[i] === 0x21) { const l = o[i + 1]; if (l === 0xf9) delais.push(o[i + 4] | (o[i + 5] << 8)); if (l === 0xff && String.fromCharCode(...o.slice(i + 3, i + 14)) === 'NETSCAPE2.0') boucle = true; i += 2; sauter(); }
    else if (o[i] === 0x2c) { images++; i += 10 + (o[i + 9] & 0x80 ? 3 * (2 << (o[i + 9] & 7)) : 0); i++; sauter(); }
    else break; }
  const img = new Image(); img.src = URL.createObjectURL(new Blob([o], { type: 'image/gif' })); await img.decode();
  return { entete: String.fromCharCode(...o.slice(0, 6)), images, boucle, delais, fin: o[o.length - 1] === 0x3b, largeur: img.naturalWidth, w: r.w, h: r.h, etapes: r.plan.etapes.length, ko: o.length / 1024 }; });
verifier(gif.entete === 'GIF89a' && gif.fin && gif.boucle && gif.images === gif.etapes + 1 && gif.delais.length === gif.images && gif.delais.every(d => d >= 60) && gif.largeur === gif.w && gif.w <= 1280, 'simulation en GIF : ' + gif.images + ' images, en boucle, ' + gif.w + ' × ' + gif.h + ' px, ' + Math.round(gif.ko) + ' Ko');
// Mode exposé : le schéma seul, la barre pour choisir une simulation, Échap pour quitter
await page.click('#menuAffichage > summary'); await page.click('#btnExpose');
const expo1 = await page.evaluate(() => ({ corps: document.body.classList.contains('expose'), barre: !document.getElementById('exposeBarre').hidden, entete: getComputedStyle(document.getElementById('appbar')).display, panneau: getComputedStyle(document.getElementById('panelBox')).display, choix: document.querySelectorAll('#exposeSim option').length, focus: document.activeElement.id }));
verifier(expo1.corps && expo1.barre && expo1.entete === 'none' && expo1.panneau === 'none' && expo1.choix === 4 && expo1.focus === 'exposeSim', 'mode exposé : barres et Inspecteur masqués, liste des simulations au clavier');
await page.selectOption('#exposeSim', 'rejeu');
await page.waitForSelector('#lecteurSim:not([hidden])');
await page.keyboard.press('Escape');
verifier(await page.evaluate(() => !document.body.classList.contains('expose') && document.getElementById('exposeBarre').hidden && getComputedStyle(document.getElementById('appbar')).display !== 'none'), 'mode exposé : Échap le quitte, même depuis la liste');
await page.keyboard.press('Escape');
// Dossier : la page de garde est remplie à l'impression et n'apparaît qu'imprimée
const garde = await page.evaluate(() => { window.__arch.preparerDossier(); const g = document.getElementById('dossierGarde'); return { ecran: getComputedStyle(g).display, titre: g.querySelector('h1').textContent, chiffres: g.querySelectorAll('.gchiffres li').length, vues: g.querySelectorAll('ol li').length, exposees: g.querySelectorAll('tbody tr').length }; });
verifier(garde.ecran === 'none' && garde.titre.length > 3 && garde.chiffres === 6 && garde.vues >= 4 && garde.exposees > 0, 'dossier : page de garde avec chiffres, sommaire et cartes exposées, masquée à l’écran');
// MITRE ATT&CK : la simulation datée de la démo cite ses techniques
await page.evaluate(() => { const A = window.__arch; A.jouerScenario('rejeu'); A.actionSim('suiv'); });
const mitre = await page.evaluate(() => ({ puces: [...document.querySelectorAll('#simAttack a')].map(a => a.textContent + '|' + a.getAttribute('href') + '|' + a.rel), tactiques: [...document.querySelectorAll('#simTactiques li')].map(l => l.textContent), cur: document.querySelector('#simTactiques li[aria-current]')?.textContent || '', titre: document.querySelector('#simTactiques h3').textContent, liste: document.querySelectorAll('.sstep .smitre').length }));
verifier(mitre.puces.length === 1 && mitre.puces[0] === 'T1190 Exploit Public-Facing Application|https://attack.mitre.org/techniques/T1190/|noopener noreferrer' && mitre.tactiques.length === 3 && /^▸ Accès initial.*étapes 2, 6$/.test(mitre.cur) && /3 tactiques sur 14/.test(mitre.titre) && mitre.liste === 4, 'ATT&CK : techniques de l’étape, tactiques couvertes, tactique en cours marquée');
await page.evaluate(() => window.__arch.clearScenario());
verifier(await page.evaluate(() => { const A = window.__arch; A.jouerScenario('commande'); const r = !document.getElementById('simTactiques'); A.clearScenario(); return r; }), 'ATT&CK : rien pour une simulation sans technique');
// Règles pare-feu prêtes à coller
await page.click('#menuExport > summary'); await page.click('#btnConsignes');
verifier(await page.evaluate(() => /Aucun flux à ouvrir/.test(document.getElementById('cgEtat').textContent)), 'consignes : la démo n’a pas de flux prévu, la fenêtre le dit');
await page.check('#cgStatuts input[value="optionnel"]');
const cg1 = await page.evaluate(() => ({ ouvert: document.getElementById('dlgConsignes').open, texte: document.getElementById('cgTexte').value, etat: document.getElementById('cgEtat').textContent, formats: document.querySelectorAll('#cgFormat option').length }));
verifier(cg1.ouvert && cg1.formats === 4 && /^# Atlas — \d+ règles? à créer/.test(cg1.texte) && /add rule inet filter forward/.test(cg1.texte) && /1 règle/.test(cg1.etat), 'consignes : la fenêtre écrit en nftables les flux du statut coché');
await page.selectOption('#cgFormat', 'fortigate');
verifier(await page.evaluate(() => /config firewall policy/.test(document.getElementById('cgTexte').value) && localStorage.getItem('atlas.consignes') === 'fortigate'), 'consignes : changer de format réécrit le texte et s’en souvient');
await page.evaluate(() => document.querySelectorAll('#cgStatuts input:checked').forEach(c => c.click()));
verifier(await page.evaluate(() => document.getElementById('cgTexte').value === '' && /Cochez/.test(document.getElementById('cgEtat').textContent)), 'consignes : sans statut coché, rien à écrire');
await page.click('#cgFermer');
// Nouveautés : annonce au premier passage, liste dans le menu ⋯, puis plus de pastille
const nv0 = await page.evaluate(() => ({ annonce: !document.getElementById('nvToast').hidden, nb: document.getElementById('nbNouveautes').textContent, total: AtlasNouveautes.LISTE.length }));
verifier(nv0.annonce && Number(nv0.nb) === nv0.total, 'nouveautés : annonce et compteur au premier passage');
await page.click('#nvVoir');
const nv1 = await page.evaluate(() => ({ ouvert: document.getElementById('dlgNouveautes').open, lignes: document.querySelectorAll('#nvListe li').length, neuves: document.querySelectorAll('#nvListe .tag').length, vu: localStorage.getItem('atlas.nouveautes'), annonce: !document.getElementById('nvToast').hidden, pastille: !document.getElementById('nbNouveautes').hidden }));
verifier(nv1.ouvert && nv1.lignes === nv0.total && nv1.neuves === nv0.total && nv1.vu === await page.evaluate(() => AtlasNouveautes.LISTE[0].id) && !nv1.annonce && !nv1.pastille, 'nouveautés : « Voir » ouvre la liste et marque tout comme lu');
await page.keyboard.press('Escape');
// Analyses de sécurité : chemins d'attaque, panne, scores d'exposition
await page.evaluate(() => window.__arch.selectionnerNoeud('WAF'));
verifier(await page.evaluate(() => /\d+ \/ 100/.test(document.querySelector('#blocExpo .expo').textContent)), 'exposition : la fiche d’une carte donne son score');
await page.click('#panel [data-act="attaque"]');
const an1 = await page.evaluate(() => ({ titre: document.getElementById('titreAnalyse').textContent, lignes: document.querySelectorAll('#listeAnalyse li').length, pastilles: document.querySelectorAll('#svg .nbadge').length, eteintes: document.querySelectorAll('#svg .node.dim').length, traits: document.querySelectorAll('#svg path.edge.hi').length }));
verifier(an1.titre === 'Pare-feu applicatif' && an1.lignes === 7 && an1.pastilles === 8 && an1.eteintes > 0 && an1.traits >= 6, 'chemins d’attaque : cartes joignables listées et numérotées sur le schéma');
await page.click('#panel [data-act="panne-ici"]');
verifier(await page.evaluate(() => document.querySelector('#panel .ptier').textContent === 'Panne' && document.querySelector('#svg .nbadge.origine text').textContent === '✕'), 'panne : la même carte, vue comme une panne');
await page.keyboard.press('Escape');
verifier(await page.evaluate(() => !document.querySelector('#svg .nbadge') && !document.getElementById('titreAnalyse')), 'analyse : Échap la ferme');
await page.click('#menuAffichage > summary'); await page.click('#btnExpo');
verifier(await page.evaluate(() => document.querySelectorAll('#svg .nbadge.expo').length === AtlasAnalyse.exposition(window.__arch.P).cartes.length && document.getElementById('btnExpo').getAttribute('aria-checked') === 'true'), 'exposition : une pastille de score par carte notée');
await page.click('#menuAffichage > summary'); await page.click('#btnExpo');
await page.click('#btnFiltres');
await page.click('#btnStatut');
await page.click('#menuStatut [data-f="st:optionnel"]');
const filtre = await page.evaluate(() => ({ visibles: [...document.querySelectorAll('#svg path.edge')].filter(p => !p.classList.contains('hidden')).length, libelle: document.getElementById('libStatut').textContent, ouvert: document.getElementById('menuStatut').open, f: window.__arch.ST.filter }));
verifier(filtre.visibles === 1 && filtre.libelle === 'Statut : optionnel' && !filtre.ouvert && filtre.f === 'st:optionnel', 'contexte : filtrer par statut depuis le menu');
await page.click('#btnSimuler');
await page.click('#menuSim .sbtn[data-k="commande"]');
await page.waitForSelector('#panel .sstep');
verifier(!(await page.evaluate(() => document.getElementById('menuSim').open)), 'contexte : choisir une simulation referme le menu et la lance');
// Lecteur flottant : visible pendant la simulation, fermé avec elle
await page.waitForSelector('#lecteurSim:not([hidden])');
await page.click('#lecteurSim [data-s=play]');
await page.click('#lecteurSim [data-s=suiv]');
const lect = await page.evaluate(() => ({ titre: document.querySelector('#lecteurSim .ltexte b').textContent, role: document.getElementById('lecteurSim').getAttribute('role'), lecture: document.querySelector('#lecteurSim [data-s=play]').getAttribute('aria-label') }));
verifier(/étape \d sur \d/.test(lect.titre) && lect.role === 'region' && lect.lecture === 'Lecture', 'lecteur flottant : étape affichée, pause puis lecture');
await page.click('#lecteurSim [data-s=fermer]');
verifier((await page.isHidden('#lecteurSim')) && !(await page.$('#panel .sstep')), 'lecteur flottant : ✕ quitte la simulation');
await page.keyboard.press('Escape');
verifier(erreurs.length === 0, `contexte : erreurs JS : ${erreurs.join(' | ')}`);

// Canevas : zoom centré sur le curseur, déplacement de la vue, minicarte, export du schéma entier
const vb = () => page.evaluate(() => { const v = document.getElementById('svg').viewBox.baseVal; return { x: v.x, y: v.y, w: v.width, h: v.height }; });
const ecranDe = id => page.evaluate(i => { const r = document.querySelector(`#svg .node[data-id="${i}"] rect.box`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id);
const plein = await vb();
const repere = await page.evaluate(() => window.__arch.P.N[Math.floor(window.__arch.P.N.length / 2)].id);
verifier((await page.textContent('#zoomPct')) === '100 %' && (await page.isDisabled('#btnZoomMoins')) && (await page.isHidden('#minicarte')), 'canevas : 100 % au départ, pas de minicarte');
const avantZoom = await ecranDe(repere);
await page.mouse.move(avantZoom.x, avantZoom.y);
await page.keyboard.down('Control'); await page.mouse.wheel(0, -400); await page.keyboard.up('Control');
await page.waitForFunction(() => document.getElementById('zoomPct').textContent !== '100 %');
const zoome = await vb(), apresZoom = await ecranDe(repere);
verifier(zoome.w < plein.w * 0.6 && Math.abs(apresZoom.x - avantZoom.x) < 3 && Math.abs(apresZoom.y - avantZoom.y) < 3, 'canevas : Ctrl + molette zoome, le point sous le curseur ne bouge pas');
verifier(!(await page.isHidden('#minicarte')) && (await page.$$eval('#minicarte .mn', l => l.length)) === (await page.evaluate(() => window.__arch.P.N.length)), 'canevas : la minicarte apparaît avec une marque par carte');
await page.mouse.wheel(0, 120);
const defile = await vb();
verifier(defile.y > zoome.y && defile.w === zoome.w, 'canevas : la molette seule fait défiler la vue zoomée');
await page.mouse.click(5, 300);
await page.keyboard.down('Space');
await page.mouse.move(avantZoom.x, avantZoom.y); await page.mouse.down(); await page.mouse.move(avantZoom.x + 80, avantZoom.y, { steps: 4 }); await page.mouse.up();
await page.keyboard.up('Space');
const tire = await vb();
verifier(tire.x < defile.x && !(await page.evaluate(() => window.__arch.ST.sel)), 'canevas : espace + glisser déplace la vue, sans rien sélectionner');
await page.focus('#minicarte'); await page.keyboard.press('ArrowRight');
verifier((await vb()).x > tire.x, 'canevas : les flèches déplacent la vue depuis la minicarte');
const exporte = await page.evaluate(() => { const s = window.__arch.serialiser(document.getElementById('svg')); return { w: s.w, vue: document.getElementById('svg').viewBox.baseVal.width }; });
verifier(exporte.w === plein.w && Math.abs(exporte.vue - zoome.w) < 1, 'canevas : l’export garde le schéma entier, la vue zoomée est rendue');
await page.click('#btnZoomAjuster');
verifier((await vb()).w === plein.w && (await page.textContent('#zoomPct')) === '100 %' && (await page.isHidden('#minicarte')), 'canevas : « Ajuster » revient au schéma entier');
await page.click('#btnZoomPlus');
verifier((await page.textContent('#zoomPct')) === '125 %', 'canevas : bouton + par pas de 25 %');
await page.keyboard.press('0');
verifier(erreurs.length === 0, `canevas : erreurs JS : ${erreurs.join(' | ')}`);

// Import d'une matrice de flux par le bouton « Importer » : le projet s'affiche, se simule, puis se supprime.
erreurs.length = 0;
await page.goto('about:blank'); await page.goto(url);
await page.setInputFiles('#fImport', join(racine, 'tests/fixtures/matrice-exemple.xlsx'));
await page.waitForFunction(() => location.hash.startsWith('#matrice-exemple') && window.__arch && document.querySelector('#loaderr.info'));
const imp = await page.evaluate(async () => {
  const q = s => document.querySelectorAll(s).length, r = { noeuds: q('#svg .node'), flux: q('#svg path.edge'), scenarios: q('.sbtn[data-k]') };
  document.querySelector('.sbtn[data-k]').click(); await new Promise(f => setTimeout(f, 300)); r.simulation = !!document.querySelector('#panel .sstep'); window.__arch.clearScenario();
  window.__arch.choisirOnglet('merged'); window.__arch.choisirVue('phy'); r.serveurs = q('#archPhy .pnode');
  window.__arch.choisirOnglet('matrix'); r.matrice = document.getElementById('mxPre').textContent.includes('D04');
  r.supprimer = !document.getElementById('btnSuppr').hidden;
  window.__arch.choisirOnglet('flux');
  return r;
});
console.log(`import : ${JSON.stringify(imp)}`);
verifier(imp.noeuds === 9 && imp.flux === 11, 'import : schéma inattendu');
verifier(imp.scenarios === 4 && imp.simulation, 'import : simulations absentes');
verifier(imp.serveurs === 5 && imp.matrice && imp.supprimer, 'import : vue physique, matrice ou bouton Supprimer');
// Éditeur en local : un projet importé se modifie et s'enregistre dans le navigateur ; le projet de démonstration ne se modifie pas.
await page.click('#btnModifier');
await page.waitForSelector('#aideEdition:not([hidden])');
const mode = await page.evaluate(() => ({ etat: document.getElementById('etatEdition').textContent, outils: [...document.querySelectorAll('#railEdition [data-outil]')].map(e => e.dataset.outil + ':' + e.getAttribute('aria-pressed')).join(' '), principal: document.getElementById('btnQuitterEdition').classList.contains('pri') && !document.getElementById('btnEnregistrer').classList.contains('pri'), contexte: getComputedStyle(document.getElementById('menuFiltres')).display, aide: document.getElementById('aideEdition').textContent }));
console.log(`mode modification : ${JSON.stringify(mode)}`);
verifier(mode.etat === 'Mode modification' && mode.outils === 'selection:true main:false carte:false lien:false couche:null', 'mode modification : rail à cinq outils, Sélection choisie');
verifier(mode.principal && mode.contexte === 'none' && mode.aide.includes('Double-clic'), 'mode modification : Terminer en bouton principal, filtres masqués, barre d’aide');
// Raccourcis : C choisit l'outil Carte, Échap revient à la sélection, L choisit l'outil Lien
await page.keyboard.press('c');
verifier((await page.getAttribute('#btnAjoutNoeud', 'aria-pressed')) === 'true' && (await page.textContent('#aideEdition')).includes('poser la carte'), 'raccourci C : outil Carte et aide adaptée');
await page.keyboard.press('Escape');
verifier((await page.getAttribute('#btnOutilSelection', 'aria-pressed')) === 'true' && !!(await page.$('#btnQuitterEdition')), 'Échap : retour à l’outil Sélection, sans quitter le mode');
// Outil Lien : un clic sur la carte de départ, un clic sur la carte d'arrivée
const liens0 = await page.evaluate(() => document.querySelectorAll('#svg path.edge').length);
const [carteA, carteB] = await page.evaluate(() => { const P = window.__arch.P, lie = (a, b) => P.E.some(e => (e.s === a && e.t === b) || (e.s === b && e.t === a)); for (const a of P.N) for (const b of P.N) if (a.id !== b.id && !lie(a.id, b.id)) return [a.id, b.id]; });
await page.keyboard.press('l');
await page.click(`#svg .node[data-id="${carteA}"] rect.box`);
verifier(await page.evaluate(id => document.querySelector(`#svg .node[data-id="${id}"]`).classList.contains('source-lien') && !window.__arch.ST.sel, carteA), 'outil Lien : la carte de départ est marquée, pas sélectionnée');
await page.click(`#svg .node[data-id="${carteB}"] rect.box`);
await page.waitForSelector('#formFlux');
verifier((await page.evaluate(() => document.querySelectorAll('#svg path.edge').length)) === liens0 + 1 && (await page.textContent('#etatEdition')) === 'Brouillon · 1 modification', 'outil Lien : lien créé, brouillon à 1 modification');
await page.keyboard.press('Escape');
await page.keyboard.press('Control+z');
await page.waitForFunction(() => document.getElementById('etatEdition').textContent === 'Mode modification');
verifier((await page.evaluate(() => document.querySelectorAll('#svg path.edge').length)) === liens0, 'Ctrl Z annule la dernière modification');
// Sélection multiple : Maj + clic, déplacement du groupe, alignement, cadre, suppression
const pos = ids => page.evaluate(l => l.map(id => { const n = window.__arch.P.N.find(m => m.id === id); return { x: n.x, y: n.y, g: n.x - (n.w || 150) / 2 }; }), ids);
const boite = id => page.evaluate(i => { const r = document.querySelector(`#svg .node[data-id="${i}"] rect.box`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id);
await page.click(`#svg .node[data-id="${carteA}"] rect.box`);
await page.click(`#svg .node[data-id="${carteB}"] rect.box`, { modifiers: ['Shift'] });
const multi = await page.evaluate(() => ({ marques: document.querySelectorAll('#svg .node.multi').length, barre: !document.getElementById('barreMulti').hidden, nb: document.getElementById('nbMulti').textContent, titre: document.getElementById('titreMulti')?.textContent, repartir: document.querySelector('[data-multi=repartir]').disabled }));
console.log(`sélection multiple : ${JSON.stringify(multi)}`);
verifier(multi.marques === 2 && multi.barre && multi.nb === '2 cartes' && multi.titre === '2 cartes' && multi.repartir, 'sélection multiple : Maj + clic, barre flottante et Inspecteur « 2 cartes »');
const p0 = await pos([carteA, carteB]), prise = await boite(carteA);
await page.mouse.move(prise.x, prise.y); await page.mouse.down(); await page.mouse.move(prise.x + 30, prise.y + 20, { steps: 3 }); await page.mouse.move(prise.x + 64, prise.y + 40, { steps: 3 }); await page.mouse.up();
await page.waitForFunction(() => document.getElementById('etatEdition').textContent === 'Brouillon · 1 modification');
const p1 = await pos([carteA, carteB]);
verifier(p1[0].x > p0[0].x && p1[0].x - p0[0].x === p1[1].x - p0[1].x && p1[0].y - p0[0].y === p1[1].y - p0[1].y && p1[0].x % 8 === 0 && p1[0].y % 8 === 0, 'sélection multiple : le groupe se déplace ensemble, sur la grille de 8 px, en une seule modification');
verifier((await page.evaluate(() => document.querySelectorAll('#svg .node.multi').length)) === 2, 'sélection multiple : gardée après le déplacement');
await page.click('[data-multi=gauche]');
await page.waitForFunction(() => document.getElementById('etatEdition').textContent === 'Brouillon · 2 modifications');
const p2 = await pos([carteA, carteB]);
verifier(Math.abs(p2[0].g - p2[1].g) <= 4, 'sélection multiple : aligner à gauche');
await page.keyboard.press('Escape');
await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
await page.waitForFunction(() => document.getElementById('etatEdition').textContent === 'Mode modification');
verifier((await page.evaluate(() => document.querySelectorAll('#svg .node.multi').length === 0 && document.getElementById('barreMulti').hidden)) && !!(await page.$('#btnQuitterEdition')), 'sélection multiple : Échap la retire');
const zoneSvg = await page.evaluate(() => { scrollTo(0, 0); const r = document.getElementById('svg').getBoundingClientRect(); return { x0: r.left + 3, y0: r.top + 3, x1: r.right - 3, y1: r.bottom - 3 }; });
await page.mouse.move(zoneSvg.x0, zoneSvg.y0); await page.mouse.down(); await page.mouse.move((zoneSvg.x0 + zoneSvg.x1) / 2, (zoneSvg.y0 + zoneSvg.y1) / 2, { steps: 4 }); await page.mouse.move(zoneSvg.x1, zoneSvg.y1, { steps: 4 }); await page.mouse.up();
const tout = await page.evaluate(() => ({ multi: document.querySelectorAll('#svg .node.multi').length, n: window.__arch.P.N.length, repartir: document.querySelector('[data-multi=repartir]').disabled }));
verifier(tout.multi === tout.n && !tout.repartir, 'cadre de sélection : toutes les cartes prises, « Répartir » disponible');
await page.keyboard.press('Escape');
await page.click(`#svg .node[data-id="${carteA}"] rect.box`);
await page.click(`#svg .node[data-id="${carteB}"] rect.box`, { modifiers: ['Shift'] });
page.once('dialog', d => d.accept());
await page.keyboard.press('Delete');
await page.waitForFunction(n => window.__arch.P.N.length === n - 2, tout.n);
verifier((await page.textContent('#etatEdition')) === 'Brouillon · 1 modification', 'sélection multiple : Suppr retire le groupe en une modification');
await page.keyboard.press('Control+z');
await page.waitForFunction(() => document.getElementById('etatEdition').textContent === 'Mode modification');
// Poignées légendées : le texte s'affiche au survol
await page.hover(`#svg .poignee-lien[data-id="${carteA}"]`);
verifier((await page.textContent('#svg .legende-poignee text')) === 'Tirer vers une carte pour créer un lien', 'poignée de lien : légende au survol');
await page.mouse.move(5, 300);
verifier(!(await page.$('#svg .legende-poignee')), 'poignée : la légende disparaît quand on la quitte');

// Outil Couche, puis « Terminer » : trois choix
await page.keyboard.press('b');
await page.waitForFunction(() => document.getElementById('etatEdition').textContent === 'Brouillon · 1 modification');
await page.click('#btnQuitterEdition');
await page.waitForSelector('#dlgTerminer[open]');
verifier((await page.$$eval('#dlgTerminer button', l => l.map(b => b.id).join(' '))) === 'finAnnuler finAbandonner finEnregistrer', 'Terminer : continuer, abandonner ou enregistrer');
await page.click('#finAnnuler');
await page.waitForFunction(() => !document.getElementById('dlgTerminer'));
verifier( !!(await page.$('#btnQuitterEdition')), 'Terminer puis « Continuer » : on reste en modification');
await page.click('#btnQuitterEdition');
await page.click('#finAbandonner');
await page.waitForSelector('#btnModifier');
verifier((await page.evaluate(() => Object.keys(window.__arch.P.TIER).length === Object.keys(JSON.parse(localStorage.getItem('atlas.projets.v1'))[0].TIER).length && !document.body.classList.contains('edition'))), 'Terminer puis « Abandonner » : la couche ajoutée est retirée');
// Outil Carte : choisi au bouton, posé avec Entrée
await page.click('#btnModifier');
await page.click('#btnAjoutNoeud');
await page.keyboard.press('Enter');
await page.waitForSelector('#formNoeud');
// Édition sur place : un champ de l'Inspecteur s'enregistre dès qu'il change, sans bouton « Appliquer ».
const saisir = async (sel, valeur) => { await page.fill(sel, valeur); await page.locator(sel).evaluate(e => e.dispatchEvent(new Event('change', { bubbles: true }))); await page.waitForTimeout(80); };
await saisir('#formNoeud input[name=l]', 'Ajout local');
await page.waitForFunction(() => [...document.querySelectorAll('#svg .node .nl')].some(t => t.textContent === 'Ajout local'));
await page.click('#btnEnregistrer');
await page.waitForFunction(() => document.getElementById('etatEdition') && document.getElementById('etatEdition').textContent === 'Mode modification');
verifier(await page.evaluate(() => document.body.classList.contains('edition') && document.getElementById('btnEnregistrer').disabled), 'Enregistrer une version : on reste en modification, plus rien à enregistrer');
await page.click('#btnQuitterEdition');
await page.waitForSelector('#btnModifier');
const local = await page.evaluate(() => ({ garde: JSON.parse(localStorage.getItem('atlas.projets.v1'))[0].N.some(n => n.l === 'Ajout local'), brouillon: Object.keys(sessionStorage).filter(k => k.startsWith('atlas.brouillon.')).length }));
console.log(`éditeur local : ${JSON.stringify(local)}`);
verifier(local.garde && local.brouillon === 0, 'éditeur local : modification non enregistrée dans le navigateur');
await page.evaluate(() => { location.hash = 'demo'; });
await page.waitForFunction(() => location.hash.startsWith('#demo') && window.__arch && window.__arch.P.slug === 'demo');
verifier(!(await page.$('#btnModifier')), 'le projet de démonstration ne doit pas être modifiable');
await page.evaluate(() => { location.hash = 'matrice-exemple'; });
await page.waitForFunction(() => window.__arch && window.__arch.P.slug === 'matrice-exemple');

// Inventaire : un onglet, une ligne par équipement, filtre, lien vers la vue physique
await page.click('#tab-inv');
await page.waitForSelector('#invTable');
const invent = await page.evaluate(() => ({ lignes: document.querySelectorAll('#invTable tbody tr').length, serveurs: Object.keys(window.__arch.P.PHYS).length, adresse: location.hash, titre: document.querySelector('#invTable caption').textContent, entetes: document.querySelectorAll('#invTable thead th[scope=col]').length, simuler: document.getElementById('menuSim').hidden }));
console.log(`inventaire : ${JSON.stringify(invent)}`);
verifier(invent.lignes === invent.serveurs && invent.lignes === 5 && invent.entetes === 7 && invent.titre.startsWith('5 équipements dans 1 diagramme'), 'inventaire : une ligne par équipement');
verifier(invent.adresse.endsWith('/inventaire') && invent.simuler, 'inventaire : adresse de l’onglet, pas de simulation dans un tableau');
await page.fill('#q', 'labo');
verifier((await page.evaluate(() => [...document.querySelectorAll('#invTable tbody tr')].filter(t => !t.hidden).length)) === 1 && (await page.textContent('#invInfo')).startsWith('1 ligne sur 5'), 'inventaire : la recherche filtre les lignes');
await page.fill('#q', '');
const [telInv] = await Promise.all([page.waitForEvent('download'), page.click('#invCsv')]);
verifier(/^inventaire-matrice-exemple-.*\.csv$/.test(telInv.suggestedFilename()), 'inventaire : export CSV');
await page.click('#invTable tbody th a');
await page.waitForFunction(() => window.__arch.ST.tab === 'merged' && window.__arch.ST.av === 'phy' && window.__arch.ST.phys);
verifier(!!(await page.$('#archPhy .pnode.sel')), 'inventaire : le nom mène à l’équipement dans la vue physique');
await page.click('#tab-flux');

// Zoom dans une zone par double-clic, puis retour à la vue d'ensemble
await page.dblclick('#svg .node[data-id="Z_APP"]');
await page.waitForFunction(() => window.__arch && window.__arch.P._zone === 'Z_APP' && document.querySelector('#svg .node'));
const zoom = await page.evaluate(() => ({ noeuds: document.querySelectorAll('#svg .node').length, interne: [...document.querySelectorAll('#svg .node .nl')].some(t => t.textContent === 'Moteur de règles'), retour: !document.getElementById('filRetour').hidden && document.getElementById('nomZone').textContent === 'Z-APP', suppr: document.getElementById('btnSuppr').hidden }));
console.log(`zoom : ${JSON.stringify(zoom)}`);
verifier(zoom.noeuds > 3 && zoom.interne && zoom.retour && zoom.suppr, 'zoom : contenu ou boutons inattendus');
await page.click('#filRetour');
await page.waitForFunction(() => window.__arch && !window.__arch.P._parent && !document.getElementById('btnSuppr').hidden);
page.once('dialog', d => d.accept());
await page.click('#menuPlus > summary');
await page.click('#btnSuppr');
await page.waitForFunction(() => window.__arch && !window.PROJETS.some(p => p.slug === 'matrice-exemple'));
verifier(erreurs.length === 0, `import : erreurs JS : ${erreurs.join(' | ')}`);

// Modèle à remplir : téléchargé depuis la page, puis importé tel quel
erreurs.length = 0;
await page.goto('about:blank'); await page.goto(url);
await page.click('#menuPlus > summary');
const [telechargement] = await Promise.all([page.waitForEvent('download'), page.click('#btnModele')]);
const { readFileSync } = await import('node:fs');
const octetsModele = readFileSync(await telechargement.path());
verifier(telechargement.suggestedFilename() === 'modele-atlas.xlsx', 'modèle : nom du fichier');
await page.setInputFiles('#fImport', { name: 'modele-atlas.xlsx', mimeType: 'application/octet-stream', buffer: octetsModele });
await page.waitForFunction(() => location.hash.startsWith('#modele-atlas') && window.__arch && document.querySelector('#loaderr.info'));
const modele = await page.evaluate(() => {
  const A = window.__arch; A.choisirOnglet('merged'); A.choisirVue('phy');
  const q = s => document.querySelectorAll(s).length, id = nom => Object.keys(A.P.PHYS).find(k => A.P.PHYS[k].name === nom);
  // Baie : une façade par équipement, un bouton nommé par équipement, aucun câble tant que rien n'est choisi.
  const r = { equipements: q('#archPhy .pnode'), facades: q('#archPhy svg [data-eq]'), dessin: document.querySelector('#archPhy svg').getAttribute('aria-hidden'), sansChoix: q('#archPhy .cab'),
    noms: [...document.querySelectorAll('#archPhy .ph-dev')].map(b => b.getAttribute('aria-label')), enfonce: [...document.querySelectorAll('#archPhy .ph-dev')].every(b => b.getAttribute('aria-pressed') === 'false') };
  A.choisirPhys(id('SW-CORE')); r.selection = q('#archPhy .cab'); r.compteurs = document.getElementById('phCompteurs').textContent.replace(/\s+/g, ' '); r.position = document.getElementById('phPosition').textContent;
  r.switch = document.getElementById('panel').textContent.replace(/\s+/g, ' '); r.presse = document.querySelector('#archPhy .ph-dev.sel').getAttribute('aria-pressed');
  document.querySelector('#archPhy [data-cab=aucun]').click(); r.aucun = q('#archPhy .cab');
  document.querySelector('#archPhy [data-cab=tous]').click(); r.tous = q('#archPhy .cab'); r.cuivre = q('#archPhy .cab.cab-cuivre');
  document.querySelector('#archPhy [data-face=avant]').click(); r.avant = q('#archPhy .cab'); document.querySelector('#archPhy [data-face=cablage]').click(); document.querySelector('#archPhy [data-cab=selection]').click();
  A.choisirPhys(id('SRV-APP'));
  r.fiche = document.getElementById('panel').textContent.replace(/\s+/g, ' ');
  // Simulation : le flux rejoué allume son chemin de câbles et l'Inspecteur liste les sauts.
  A.choisirPhys(null); A.jouerScenario(Object.keys(A.P.SCN)[0]); r.simEtapes = A.P.SCN[Object.keys(A.P.SCN)[0]].steps.length;
  r.simAllumes = []; for (let i = 0; i < r.simEtapes; i++) { A.actionSim(i ? 'suiv' : 'pause'); r.simAllumes.push(q('#archPhy .cab.lit')); }
  r.simChemin = !!document.getElementById('phChemin'); r.simLed = q('#archPhy .led-actif'); A.clearScenario(); r.apresSim = q('#archPhy .cab.lit');
  // Liens déduits des flux : absents tant que des câbles relient les équipements ; ils apparaissent si l'on retire les câbles.
  A.choisirPhys(null); document.querySelector('#archPhy [data-cab=tous]').click(); r.deduitsAvecCables = q('#archPhy .cab-deduit');
  const P = A.P, garde = P.physLayout.liens; P.physLayout.liens = garde.filter(l => l.k !== 'cable');
  A.construirePhysique(); r.deduitsSansCables = q('#archPhy .cab-deduit'); r.cablesRestants = q('#archPhy .cab:not(.cab-deduit)'); r.legendeDeduit = !!document.getElementById('phLegDeduit');
  r.attendus = window.AtlasPhysique.liensDeduits(P).length; r.etatDeduit = document.getElementById('phEtat').textContent;
  const premier = window.AtlasPhysique.liensDeduits(P)[0]; A.choisirPhys(premier.a); r.ficheDeduit = (document.getElementById('phDeduits') || {}).textContent || '';
  document.querySelector('#archPhy [data-cab=selection]').click(); r.deduitsSelection = q('#archPhy .cab-deduit'); r.deduitsDeLui = window.AtlasPhysique.liensDeduits(P).filter(l => l.a === premier.a || l.b === premier.a).length;
  document.querySelector('#archPhy [data-cab=aucun]').click(); r.deduitsAucun = q('#archPhy .cab-deduit');
  P.physLayout.liens = garde; document.querySelector('#archPhy [data-cab=selection]').click(); A.choisirPhys(null);
  return r;
});
console.log(`modèle : ${JSON.stringify({ ...modele, fiche: modele.fiche.length, switch: modele.switch.length })}`);
verifier(modele.equipements === 5 && modele.facades === 5 && modele.dessin === 'true' && modele.sansChoix === 4 && modele.enfonce && modele.noms.includes('SW-CORE, Switch, U41'), 'baie : une façade et un bouton nommé par équipement, tous les câbles affichés d’emblée, le dessin est masqué aux lecteurs d’écran');
verifier(modele.selection === 4 && modele.aucun === 0 && modele.tous === 4 && modele.cuivre === 4 && modele.avant === 0 && modele.presse === 'true', 'baie : câbles de l’équipement choisi, tous, aucun ; pas de câble en face avant');
verifier(/Ports reliés ?4 ?Ports libres ?4/.test(modele.compteurs) && modele.position.includes('Baie A · U41 · 1U') && modele.switch.includes('Gi0/3') && modele.switch.includes('SRV-APP eth0') && modele.switch.includes('Cuivre'), 'baie : l’Inspecteur dit en texte la position, les compteurs et chaque câble');
verifier(/Ce qui tourne sur cet équipement · 2/.test(modele.fiche) && modele.fiche.includes('Z-ADM') && modele.fiche.includes('File de tâches') && modele.fiche.includes('SW-CORE Gi0/3'), 'modèle : la fiche dit ce qui tourne sur le serveur et où il est câblé');
verifier(modele.deduitsAvecCables === 0 && modele.attendus > 0 && modele.deduitsSansCables === modele.attendus && modele.cablesRestants === 0 && modele.legendeDeduit && /déduits? des flux, sans câble décrit/.test(modele.etatDeduit), `baie : sans câble décrit, les équipements dont les cartes échangent sont reliés par un lien déduit (${modele.deduitsSansCables})`);
verifier(/^Liens déduits des flux · \d/.test(modele.ficheDeduit) && modele.deduitsSelection === modele.deduitsDeLui && modele.deduitsDeLui > 0 && modele.deduitsAucun === 0, 'baie : la fiche d’un équipement liste ses liens déduits ; « Sélection » et « Aucun » les filtrent');
verifier(modele.simAllumes.some(n => n > 0) && modele.simChemin && modele.apresSim === 0, `baie : la simulation allume un chemin de câbles (${modele.simAllumes}) et l’éteint à la fin`);
page.once('dialog', d => d.accept());
await page.evaluate(() => window.__arch.choisirOnglet('flux'));
await page.click('#menuPlus > summary');
await page.click('#btnSuppr');
await page.waitForFunction(() => window.__arch && !window.PROJETS.some(p => p.slug === 'modele-atlas'));
verifier(erreurs.length === 0, `modèle : erreurs JS : ${erreurs.join(' | ')}`);

erreurs.length = 0;
await page.goto('about:blank'); await page.goto(`${url}#dependances`);
const deps = await page.evaluate(() => document.querySelectorAll('#viewDeps tbody tr').length);
console.log(`dependances : ${deps} lignes`);
verifier(deps > 0, 'vue transverse vide');
verifier(erreurs.length === 0, `vue transverse : erreurs JS : ${erreurs.join(' | ')}`);

// Synthèse : chiffres clés et graphiques en barres
// Modèle : libellé et échec d'un flux à une étape de simulation, appel interne, statut « repli », ancrage au code
await page.goto('about:blank'); await page.goto(url + '#demo/flux');
await page.waitForFunction(() => window.__arch && window.__arch.P.slug === 'demo');
const lot2 = await page.evaluate(() => {
  const A = window.__arch, P = A.P, cle = Object.keys(P.SCN)[0], sc = P.SCN[cle], k0 = sc.steps[0].e[0], k1 = sc.steps[1].e[0];
  const e0 = P.E.find(e => e.s + '>' + e.t === k0), e1 = P.E.find(e => e.s + '>' + e.t === k1), port0 = e0._l.textContent;
  sc.steps[0].l = { [k0]: 'demande « pending »' }; sc.steps[1].x = { [k1]: 'perdu' };
  A.jouerScenario(cle); A.actionSim('prec');
  const r = { port0, lib: e0._l.textContent, details1: (document.getElementById('simDetails') || {}).textContent || '', etape: (document.querySelector('#panel .psub') || {}).textContent };
  A.actionSim('suiv');
  r.echecTrait = e1._p.classList.contains('echec'); r.echecLib = e1._l.textContent; r.echecClasse = e1._l.classList.contains('echec'); r.details2 = (document.getElementById('simDetails') || {}).textContent || '';
  r.dash = getComputedStyle(e1._p).strokeDasharray; r.encore = e0._l.textContent;
  A.clearScenario(); r.apres = e0._l.textContent; r.apresEchec = e1._p.classList.contains('echec');
  delete sc.steps[0].l; delete sc.steps[1].x;
  return r;
});
verifier(lot2.lib === 'demande « pending »' && /demande « pending »/.test(lot2.details1) && lot2.apres === lot2.port0, 'simulation : le libellé de l’étape remplace le port, puis le port revient');
verifier(lot2.echecTrait && lot2.echecClasse && lot2.echecLib === '✕ perdu' && /^Flux perdu : /.test(lot2.details2.trim()) && /3px, 5px|3, 5/.test(lot2.dash) && !lot2.apresEchec, 'simulation : un flux perdu est barré, marqué « ✕ perdu » et annoncé dans la fiche de l’étape');
await page.evaluate(() => { const P = window.PROJETS.find(p => p.slug === 'demo'); const e = P.E[0]; e.interne = true; e.p = ''; P.E[1].statut = 'repli'; P.ref = { depot: 'https://github.com/exemple/boutique', commit: 'a1b2c3d4e5f6a7b8', branche: 'main' }; P.sources = ['Atelier', { t: 'Dossier', url: 'https://exemple.tg/dossier' }]; window.demarrerAtlas(); });
await page.waitForFunction(() => window.__arch && window.__arch.P.E[0].interne === true);
const lot2b = await page.evaluate(() => {
  const A = window.__arch, P = A.P, e = P.E[0], f = P.E[1];
  const r = { etiquette: e._l.textContent, signe: f._s ? f._s.querySelector('text').textContent : '', ancrage: (document.getElementById('ancrageCode') || {}).textContent || '', liens: [...document.querySelectorAll('#ancrageCode a, #sourcesDoc a')].map(a => a.getAttribute('href')) };
  document.querySelector(`.ehit[data-k="${e.s}>${e.t}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  r.fiche = (document.getElementById('flInterne') || {}).textContent || '';
  const lignes = []; P.matrix({ mrow: c => c.join('  '), mxSec: (t, x) => { lignes.push(...x.map(y => y.join(' '))); return ''; }, MXL: '-', MXB: '=' });
  r.dansMatrice = lignes.some(l => l.includes(String(A.P.N.find(n => n.id === e.s).l).slice(0, 17)) && l.includes(String(A.P.N.find(n => n.id === e.t).l).slice(0, 17)));
  return r;
});
verifier(lot2b.etiquette === 'appel interne' && /hors matrice/.test(lot2b.fiche) && !lot2b.dansMatrice && lot2b.signe === '↺', 'flux : un appel interne s’affiche sans port et sort de la matrice ; le statut « repli » a son signe');
verifier(/github\.com\/exemple\/boutique · main · commit a1b2c3d/.test(lot2b.ancrage) && lot2b.liens.join('|') === 'https://github.com/exemple/boutique|https://github.com/exemple/boutique/commit/a1b2c3d4e5f6a7b8|https://exemple.tg/dossier', 'fiche du diagramme : dépôt et commit décrits, sources cliquables');
await page.goto('about:blank'); await page.goto(url + '#demo/synthese');
await page.waitForSelector('#synCategories');
const syn = await page.evaluate(() => {
  const A = window.__arch, lignes = id => [...document.querySelectorAll('#' + id + ' tbody tr')].map(tr => ({ l: tr.querySelector('th').textContent, v: tr.querySelector('.v').textContent, w: parseFloat(tr.querySelector('.barre').style.width) }));
  return { tuiles: [...document.querySelectorAll('#synTuiles li')].map(li => li.textContent), couches: lignes('synCouches'), relies: lignes('synRelies'), ports: lignes('synPorts'), n: A.P.N.length, e: A.P.E.length,
    onglet: document.getElementById('tab-syn').getAttribute('aria-selected'), filtres: document.getElementById('controls').hidden, legende: document.querySelector('#synRelies caption').textContent };
});
verifier(syn.tuiles[0] === syn.n + 'cartes' && syn.tuiles[1] === syn.e + 'liens' && syn.onglet === 'true', `synthèse : chiffres clés ${syn.tuiles.slice(0, 2)}`);
verifier(syn.couches.reduce((t, l) => t + +l.v, 0) === syn.n && syn.relies[0].w === 100 && syn.relies.every((l, i) => !i || parseInt(l.v) <= parseInt(syn.relies[i - 1].v)) && syn.ports.length > 0 && syn.relies.length <= 8, 'synthèse : barres triées, la plus longue à 100 %, somme des couches égale au nombre de cartes');
if (process.env.ATLAS_CAPTURES) await page.screenshot({ path: process.env.ATLAS_CAPTURES + '/synthese.png', fullPage: true });
// Formats ouverts : CSV, draw.io, Mermaid
for (const [bouton, ext, debut] of [['btnCsv', 'csv', '"Source";"Destination"'], ['btnDrawio', 'drawio', '<?xml'], ['btnMermaid', 'mmd', '%% ']]) {
  await page.click('#menuExport > summary');
  const [fichier] = await Promise.all([page.waitForEvent('download'), page.click('#' + bouton)]);
  const contenu = readFileSync(await fichier.path(), 'utf8').replace(/^﻿/, '');
  verifier(new RegExp('^[a-z0-9-]+-\\d{4}-\\d\\d-\\d\\d\\.' + ext + '$').test(fichier.suggestedFilename()) && contenu.startsWith(debut), `export .${ext} : ${fichier.suggestedFilename()}`);
  await page.keyboard.press('Escape');
}
await page.click('#synRelies th button');
await page.waitForFunction(() => location.hash.includes('/flux') && window.__arch.ST.sel);
verifier(true, 'synthèse : le nom d’une carte ouvre sa fiche dans le schéma');

// Import d'un dessin : Mermaid puis draw.io
for (const [fichier, slug, noeuds, couches] of [['dessin-exemple.mmd', 'dessin-exemple', 6, 2], ['dessin-exemple.drawio', 'dessin-exemple', 3, 2]]) {
  await page.goto('about:blank'); await page.goto(url);
  await page.setInputFiles('#fImport', join(racine, 'tests/fixtures/' + fichier));
  await page.waitForFunction(g => location.hash.startsWith('#' + g) && window.__arch && document.querySelector('#loaderr.info'), slug);
  const d = await page.evaluate(() => ({ noeuds: document.querySelectorAll('#svg .node').length, couches: Object.keys(window.__arch.P.TIER).length, info: document.getElementById('loaderr').textContent }));
  verifier(d.noeuds === noeuds && d.couches === couches && d.info.includes('positions du dessin'), `import ${fichier} : ${JSON.stringify(d).slice(0, 120)}`);
  await page.evaluate(() => { localStorage.clear(); });
}

// Import d'une infrastructure : Docker Compose, Kubernetes, Nmap, Terraform
for (const [fichier, slug, noeuds, couches, note] of [['infra-compose.yml', 'infra-compose', 5, 3, '5 services lus'], ['infra-k8s.yaml', 'infra-k8s', 5, 3, '2 charges'], ['infra-scan.xml', 'infra-scan', 3, 2, 'Scanner'], ['infra-main.tf', 'infra-main', 6, 4, '7 blocs lus']]) {
  await page.goto('about:blank'); await page.goto(url);
  await page.setInputFiles('#fImport', join(racine, 'tests/fixtures/' + fichier));
  await page.waitForFunction(g => location.hash.startsWith('#' + g) && window.__arch && document.querySelector('#loaderr.info'), slug);
  const d = await page.evaluate(() => ({ noeuds: document.querySelectorAll('#svg .node').length, couches: Object.keys(window.__arch.P.TIER).length, info: document.getElementById('loaderr').textContent, secret: /NE-PAS-REPRENDRE/.test(JSON.stringify(window.__arch.P, (k, v) => k.startsWith('_') ? undefined : v)) }));
  verifier(d.noeuds === noeuds && d.couches === couches && d.info.includes(note) && !d.secret, `import ${fichier} : ${JSON.stringify(d).slice(0, 160)}`);
  await page.evaluate(() => { localStorage.clear(); });
}

// Thème sombre et lien d'évitement
await page.goto('about:blank'); await page.goto(url + '#demo/flux');
await page.reload();
await page.waitForFunction(() => window.__arch && document.querySelectorAll('#svg .node').length > 5);
await page.keyboard.press('Tab');
verifier((await page.evaluate(() => document.activeElement.id)) === 'btnEviter', 'accessibilité : le premier arrêt de tabulation est « Aller au contenu »');
await page.keyboard.press('Enter');
verifier((await page.evaluate(() => document.activeElement.id)) === 'viewFlux', 'accessibilité : « Aller au contenu » mène au schéma');
await page.click('#menuAffichage > summary');
await page.click('#btnThemeSombre');
const sombre = await page.evaluate(() => ({ classe: document.body.classList.contains('dark'), etat: document.getElementById('btnThemeSombre').getAttribute('aria-checked'), fond: getComputedStyle(document.body).backgroundColor, carte: getComputedStyle(document.querySelector('#panel')).backgroundColor, garde: localStorage.getItem('atlas.theme') }));
verifier(sombre.classe && sombre.etat === 'true' && sombre.fond === 'rgb(10, 17, 30)' && sombre.carte !== 'rgb(255, 255, 255)' && sombre.garde === 'sombre', 'thème sombre : la bascule du menu ⋯ assombrit l’éditeur et dit son état');
await page.reload();
await page.waitForFunction(() => window.__arch && document.body.classList.contains('dark'));
verifier(true, 'thème sombre : gardé après rechargement');
const sansNom = await page.evaluate(() => [...document.querySelectorAll('button,a[href],summary,input,select,[role=tab],[role=switch]')].filter(e => e.type !== 'file' && !((e.getAttribute('aria-label') || '') + (e.textContent || '').trim() + (e.title || '') + (e.placeholder || '')).trim() && !e.closest('label') && !(e.id && document.querySelector('label[for="' + e.id + '"]'))).map(e => e.outerHTML.slice(0, 80)));
verifier(sansNom.length === 0, 'accessibilité : contrôle sans nom : ' + sansNom.join(' | '));
await page.click('#menuAffichage > summary');
await page.click('#btnThemeSombre');
verifier(!(await page.evaluate(() => document.body.classList.contains('dark'))) && (await page.evaluate(() => localStorage.getItem('atlas.theme'))) === 'clair', 'thème clair : retour par la même bascule');

await navigateur.close();
console.log(echecs ? `\n${echecs} échec(s)` : `\n${slugs.length} projets + vue transverse : OK`);
process.exit(echecs ? 1 : 0);
